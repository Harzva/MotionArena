/**
 * MotionArena v3 — M0 Epoch Ledger Hardening (Zero-Dependency Node ESM)
 *
 * Dual-adapter double-entry credit ledger supporting:
 *   - SQLite WAL (`node:sqlite` DatabaseSync) compatible with unmodified
 *     `pve-platform/schema.sql` via additive `pve_v3_*` extension tables.
 *   - Atomic JSON file/memory adapter (`storage: "json"`).
 *
 * Conservation invariants guaranteed on every mutation:
 *   - wallet.available_credits >= 0 AND wallet.held_credits >= 0
 *   - session.held_credits + session.settled_credits + session.refunded_credits === session.ceiling_credits
 *   - wallet.available_credits + wallet.held_credits + sum_settled_or_debit === sum_grants
 *   - wallet.held_credits === sum_open_holds
 *   - orphan_holds === 0 after settle / fault / lease reap
 *   - ledger_error_pct === 0
 *
 * Security & privacy:
 *   - Non-legacy v3 match IDs always write `quota_ledger.match_id = NULL` and store
 *     `v3_match_id` inside `metadata_json`, preserving FK integrity against unmodified
 *     `pve-platform/schema.sql`.
 *   - No secrets, API keys, tokens, cookies, password hashes, or private filesystem
 *     paths are returned in receipts or errors.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_SCHEMA_PATH = path.resolve(__dirname, '../../pve-platform/schema.sql');

export const DEFAULT_LEASE_TTL_MS = 120_000;
export const EPOCH_STEP_MIN = 10;
export const EPOCH_STEP_MAX = 15;
export const EPOCH_INTERVAL_MS = 60_000;

const DEFAULT_STARTER_CREDITS = 100;
const DEFAULT_MAX_STEPS = 180;
const DEFAULT_EPOCH_STEPS = 12;
const DEFAULT_DAILY_REFILL_QUOTA = 20;
const MAX_BUSY_RETRIES = 12;
const LOCK_STALE_MS = 15_000;

const VALID_PLAN_TIERS = new Set(['free', 'starter', 'pro', 'arena_pass', 'enterprise']);
const VALID_PROVIDER_MODES = new Set(['official', 'byok']);
const VALID_LEDGER_PROVIDER_MODES = new Set(['official', 'byok', 'system']);
const VALID_IN_FLIGHT_TERMINAL_STATUSES = new Set(['settled', 'failed', 'cancelled']);
const VALID_ENTRY_TYPES = new Set([
  'starter_grant',
  'daily_refill',
  'topup_demo',
  'topup_paid',
  'subscription_grant',
  'hold',
  'settle',
  'debit',
  'refund',
  'admin_adjust',
]);
const GRANT_ENTRY_TYPES = new Set([
  'starter_grant',
  'daily_refill',
  'topup_demo',
  'topup_paid',
  'subscription_grant',
  'admin_adjust',
]);
const SENSITIVE_KEY_RE = /(api[_-]?key|x-user-api-key|secret|token|cookie|authorization|password)/i;
const PRIVATE_PATH_RE = /\/(?:Users|Volumes)\/[^\s"'`,;)]+/g;
const SECRET_VALUE_RE = /\bsk-[A-Za-z0-9_-]{8,}\b/g;

const CANONICAL_CORE_DDL = `
CREATE TABLE IF NOT EXISTS users (
    id              TEXT PRIMARY KEY,
    username        TEXT NOT NULL UNIQUE CHECK (length(username) BETWEEN 2 AND 32),
    email           TEXT UNIQUE,
    password_hash   TEXT NOT NULL CHECK (length(password_hash) >= 32),
    display_name    TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 48),
    avatar_seed     TEXT NOT NULL DEFAULT '',
    role            TEXT NOT NULL DEFAULT 'player'
                    CHECK (role IN ('player', 'creator', 'admin')),
    status          TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active', 'suspended', 'deleted')),
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sessions (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash      TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
    ip_hash         TEXT NOT NULL DEFAULT '',
    user_agent      TEXT NOT NULL DEFAULT '',
    expires_at      TIMESTAMP NOT NULL,
    revoked_at      TIMESTAMP,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS model_catalog (
    model_id              TEXT PRIMARY KEY,
    display_name          TEXT NOT NULL,
    provider_group        TEXT NOT NULL,
    tier                  TEXT NOT NULL CHECK (tier IN ('free_demo', 'standard', 'flagship')),
    credit_cost_per_turn  INTEGER NOT NULL CHECK (credit_cost_per_turn >= 0),
    requires_auth         INTEGER NOT NULL DEFAULT 1 CHECK (requires_auth IN (0, 1)),
    max_output_tokens     INTEGER NOT NULL DEFAULT 256 CHECK (max_output_tokens > 0),
    base_elo              INTEGER NOT NULL DEFAULT 1200 CHECK (base_elo >= 100),
    is_active             INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO model_catalog (
    model_id, display_name, provider_group, tier,
    credit_cost_per_turn, requires_auth, max_output_tokens, base_elo, is_active
) VALUES
    ('free_demo',           'Official Sandbox Trial', 'sandbox',  'free_demo', 0, 0, 256, 1100, 1),
    ('Qwen4-35B',           'Qwen4-35B',              'qwen',     'standard',  2, 1, 256, 1380, 1),
    ('DeepSeek-V4.1-Flash', 'DeepSeek-V4.1-Flash',    'deepseek', 'standard',  2, 1, 256, 1410, 1),
    ('Qwen4-Max',           'Qwen4-Max',              'qwen',     'flagship',  5, 1, 384, 1620, 1),
    ('DeepSeek-V4-Pro',     'DeepSeek-V4-Pro',        'deepseek', 'flagship',  5, 1, 384, 1640, 1),
    ('GLM-5.4',             'GLM-5.4',                'glm',      'flagship',  5, 1, 384, 1560, 1)
ON CONFLICT (model_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS quota_wallets (
    user_id                  TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    plan_tier                TEXT NOT NULL DEFAULT 'free'
                             CHECK (plan_tier IN ('free', 'starter', 'pro', 'arena_pass', 'enterprise')),
    available_credits        INTEGER NOT NULL DEFAULT 0 CHECK (available_credits >= 0),
    held_credits             INTEGER NOT NULL DEFAULT 0 CHECK (held_credits >= 0),
    lifetime_granted         INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_granted >= 0),
    lifetime_spent           INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_spent >= 0),
    daily_free_refill_quota  INTEGER NOT NULL DEFAULT 20 CHECK (daily_free_refill_quota >= 0),
    last_daily_refill_date   TEXT,
    version                  INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
    updated_at               TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS custom_ai_fighters (
    id              TEXT PRIMARY KEY,
    owner_user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name            TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
    tagline         TEXT NOT NULL DEFAULT '' CHECK (length(tagline) <= 140),
    game_scope      TEXT NOT NULL DEFAULT 'all'
                    CHECK (game_scope IN ('all','pve_gomoku','pve_gametheory','pve_debate','pve_xmas_gift','pve_blizzard','pve_magic_tower')),
    persona_prompt  TEXT NOT NULL CHECK (length(persona_prompt) BETWEEN 1 AND 1600),
    provider_mode   TEXT NOT NULL CHECK (provider_mode IN ('official', 'byok')),
    model_id        TEXT NOT NULL CHECK (length(model_id) BETWEEN 1 AND 128),
    base_url        TEXT NOT NULL DEFAULT '',
    temperature     REAL NOT NULL DEFAULT 0.4 CHECK (temperature >= 0.0 AND temperature <= 1.5),
    is_public       INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1)),
    share_slug      TEXT UNIQUE,
    elo_rating      INTEGER NOT NULL DEFAULT 1200 CHECK (elo_rating >= 100),
    matches_played  INTEGER NOT NULL DEFAULT 0 CHECK (matches_played >= 0),
    wins            INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
    losses          INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
    draws           INTEGER NOT NULL DEFAULT 0 CHECK (draws >= 0),
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS pve_matches (
    id                      TEXT PRIMARY KEY,
    game_id                 TEXT NOT NULL CHECK (game_id IN ('pve_gomoku','pve_gametheory','pve_debate','pve_xmas_gift','pve_blizzard','pve_magic_tower')),
    user_id                 TEXT REFERENCES users(id) ON DELETE SET NULL,
    guest_session_id        TEXT,
    provider_mode           TEXT NOT NULL CHECK (provider_mode IN ('official', 'byok')),
    model_id                TEXT NOT NULL CHECK (length(model_id) BETWEEN 1 AND 128),
    base_url_redacted       TEXT NOT NULL DEFAULT '',
    fighter_id              TEXT REFERENCES custom_ai_fighters(id) ON DELETE SET NULL,
    opponent_name           TEXT NOT NULL CHECK (length(opponent_name) BETWEEN 1 AND 80),
    persona_prompt_snapshot TEXT NOT NULL DEFAULT '',
    ai_backend              TEXT NOT NULL DEFAULT 'official_sandbox_sim'
                            CHECK (ai_backend IN ('official_live_llm','official_live_magpie','official_sandbox_sim','byok_live_llm','byok_offline_demo')),
    is_ranked               INTEGER NOT NULL DEFAULT 0 CHECK (is_ranked IN (0, 1)),
    status                  TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned', 'error')),
    winner                  TEXT CHECK (winner IN ('human', 'ai', 'draw')),
    human_score             REAL NOT NULL DEFAULT 0,
    ai_score                REAL NOT NULL DEFAULT 0,
    turn_count              INTEGER NOT NULL DEFAULT 0 CHECK (turn_count >= 0),
    total_credits_charged   INTEGER NOT NULL DEFAULT 0 CHECK (total_credits_charged >= 0),
    human_elo_before        INTEGER,
    human_elo_after         INTEGER,
    human_elo_delta         INTEGER,
    fighter_elo_before      INTEGER,
    fighter_elo_after       INTEGER,
    state_json              TEXT NOT NULL DEFAULT '{}',
    share_slug              TEXT UNIQUE,
    replay_schema_version   TEXT NOT NULL DEFAULT 'motionarena.pve_replay.v1',
    created_at              TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at            TIMESTAMP,
    CHECK (user_id IS NOT NULL OR guest_session_id IS NOT NULL),
    CHECK (total_credits_charged = 0 OR user_id IS NOT NULL),
    CHECK (is_ranked = 0 OR user_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS pve_turns (
    id                  TEXT PRIMARY KEY,
    match_id            TEXT NOT NULL REFERENCES pve_matches(id) ON DELETE CASCADE,
    turn_number         INTEGER NOT NULL CHECK (turn_number >= 1),
    actor               TEXT NOT NULL CHECK (actor IN ('human', 'ai', 'system')),
    action_json         TEXT NOT NULL,
    inner_os            TEXT NOT NULL DEFAULT '',
    public_reply        TEXT NOT NULL DEFAULT '',
    state_summary_json  TEXT NOT NULL DEFAULT '{}',
    provider_mode       TEXT NOT NULL CHECK (provider_mode IN ('official', 'byok', 'human')),
    ai_backend          TEXT NOT NULL DEFAULT 'human',
    cost_credits        INTEGER NOT NULL DEFAULT 0 CHECK (cost_credits >= 0),
    prompt_tokens       INTEGER NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
    completion_tokens   INTEGER NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
    latency_ms          INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
    billing_status      TEXT NOT NULL DEFAULT 'none'
                        CHECK (billing_status IN ('none', 'zero_byok', 'zero_demo', 'held', 'settled', 'refunded')),
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (match_id, turn_number, actor)
);

CREATE TABLE IF NOT EXISTS quota_ledger (
    id               TEXT PRIMARY KEY,
    user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    match_id         TEXT REFERENCES pve_matches(id) ON DELETE SET NULL,
    turn_id          TEXT REFERENCES pve_turns(id) ON DELETE SET NULL,
    entry_type       TEXT NOT NULL CHECK (entry_type IN (
                         'starter_grant','daily_refill','topup_demo','topup_paid','subscription_grant',
                         'hold','settle','debit','refund','admin_adjust'
                     )),
    available_delta  INTEGER NOT NULL,
    held_delta       INTEGER NOT NULL DEFAULT 0,
    available_after  INTEGER NOT NULL CHECK (available_after >= 0),
    held_after       INTEGER NOT NULL CHECK (held_after >= 0),
    model_id         TEXT,
    provider_mode    TEXT NOT NULL DEFAULT 'official' CHECK (provider_mode IN ('official', 'byok', 'system')),
    is_sandbox_demo  INTEGER NOT NULL DEFAULT 0 CHECK (is_sandbox_demo IN (0, 1)),
    idempotency_key  TEXT NOT NULL UNIQUE,
    hold_ref_id      TEXT REFERENCES quota_ledger(id) ON DELETE RESTRICT,
    hold_expires_at  TIMESTAMP,
    note             TEXT NOT NULL DEFAULT '',
    metadata_json    TEXT NOT NULL DEFAULT '{}',
    created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (
        (entry_type = 'hold'   AND available_delta < 0 AND held_delta = -available_delta) OR
        (entry_type = 'settle' AND available_delta = 0 AND held_delta < 0) OR
        (entry_type = 'debit'  AND available_delta < 0 AND held_delta = 0) OR
        (entry_type = 'refund' AND available_delta > 0 AND (held_delta = -available_delta OR held_delta = 0)) OR
        (entry_type IN ('starter_grant', 'daily_refill', 'topup_demo', 'topup_paid', 'subscription_grant', 'admin_adjust') AND held_delta = 0)
    )
);

CREATE TABLE IF NOT EXISTS human_elo_ratings (
    user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game_id          TEXT NOT NULL CHECK (game_id IN ('overall','pve_gomoku','pve_gametheory','pve_debate','pve_xmas_gift','pve_blizzard','pve_magic_tower')),
    elo_rating       INTEGER NOT NULL DEFAULT 1200 CHECK (elo_rating >= 100),
    peak_elo         INTEGER NOT NULL DEFAULT 1200 CHECK (peak_elo >= 100),
    matches_played   INTEGER NOT NULL DEFAULT 0 CHECK (matches_played >= 0),
    wins             INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
    losses           INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
    draws            INTEGER NOT NULL DEFAULT 0 CHECK (draws >= 0),
    win_streak       INTEGER NOT NULL DEFAULT 0 CHECK (win_streak >= 0),
    best_win_streak  INTEGER NOT NULL DEFAULT 0 CHECK (best_win_streak >= 0),
    last_match_id    TEXT REFERENCES pve_matches(id) ON DELETE SET NULL,
    updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, game_id)
);
`;

const V3_EXTENSION_DDL = `
CREATE TABLE IF NOT EXISTS pve_v3_sessions (
    match_id          TEXT PRIMARY KEY,
    user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game_id           TEXT NOT NULL,
    model_id          TEXT NOT NULL CHECK (length(model_id) BETWEEN 1 AND 128),
    provider_mode     TEXT NOT NULL CHECK (provider_mode IN ('official', 'byok')),
    status            TEXT NOT NULL CHECK (status IN ('active', 'revoked_pending_reconcile', 'settled', 'faulted', 'expired_reaped')),
    ceiling_credits   INTEGER NOT NULL CHECK (ceiling_credits >= 0),
    held_credits      INTEGER NOT NULL CHECK (held_credits >= 0),
    settled_credits   INTEGER NOT NULL DEFAULT 0 CHECK (settled_credits >= 0),
    refunded_credits  INTEGER NOT NULL DEFAULT 0 CHECK (refunded_credits >= 0),
    hold_ledger_id    TEXT REFERENCES quota_ledger(id) ON DELETE RESTRICT,
    close_ledger_id   TEXT REFERENCES quota_ledger(id) ON DELETE RESTRICT,
    max_steps         INTEGER NOT NULL DEFAULT 180 CHECK (max_steps >= 1),
    epoch_steps       INTEGER NOT NULL DEFAULT 12 CHECK (epoch_steps >= 1),
    last_epoch_seq    INTEGER NOT NULL DEFAULT -1,
    total_steps       INTEGER NOT NULL DEFAULT 0 CHECK (total_steps >= 0),
    fencing_epoch     INTEGER NOT NULL DEFAULT 1 CHECK (fencing_epoch >= 1),
    ttl_ms            INTEGER NOT NULL DEFAULT 120000 CHECK (ttl_ms > 0),
    lease_expires_at  INTEGER NOT NULL,
    fault_code        TEXT,
    close_reason      TEXT,
    created_at_ms     INTEGER NOT NULL,
    updated_at_ms     INTEGER NOT NULL,
    closed_at_ms      INTEGER,
    version           INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
    CHECK (held_credits + settled_credits + refunded_credits = ceiling_credits)
);

CREATE TABLE IF NOT EXISTS pve_v3_epoch_watermarks (
    idempotency_key      TEXT PRIMARY KEY,
    match_id             TEXT NOT NULL REFERENCES pve_v3_sessions(match_id) ON DELETE CASCADE,
    epoch_seq            INTEGER NOT NULL CHECK (epoch_seq >= 0),
    step_count           INTEGER NOT NULL CHECK (step_count >= 0),
    credits_settled      INTEGER NOT NULL CHECK (credits_settled >= 0),
    held_after_epoch     INTEGER NOT NULL CHECK (held_after_epoch >= 0),
    settled_total_after  INTEGER NOT NULL CHECK (settled_total_after >= 0),
    duration_ms          INTEGER NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    payload_digest       TEXT NOT NULL DEFAULT '',
    ledger_entry_id      TEXT REFERENCES quota_ledger(id) ON DELETE RESTRICT,
    receipt_json         TEXT NOT NULL,
    meta_json            TEXT NOT NULL DEFAULT '{}',
    created_at_ms        INTEGER NOT NULL,
    UNIQUE (match_id, epoch_seq)
);

CREATE TABLE IF NOT EXISTS pve_v3_leases (
    match_id            TEXT PRIMARY KEY REFERENCES pve_v3_sessions(match_id) ON DELETE CASCADE,
    user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status              TEXT NOT NULL CHECK (status IN ('active', 'revoked_pending_reconcile', 'released', 'expired_reaped')),
    fencing_epoch       INTEGER NOT NULL DEFAULT 1 CHECK (fencing_epoch >= 1),
    ttl_ms              INTEGER NOT NULL CHECK (ttl_ms > 0),
    lease_expires_at    INTEGER NOT NULL,
    last_renewed_at_ms  INTEGER NOT NULL,
    reaped_at_ms        INTEGER,
    created_at_ms       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS pve_v3_in_flight (
    id               TEXT PRIMARY KEY,
    match_id         TEXT NOT NULL REFERENCES pve_v3_sessions(match_id) ON DELETE CASCADE,
    request_id       TEXT NOT NULL,
    fencing_epoch    INTEGER NOT NULL CHECK (fencing_epoch >= 1),
    reserved_credits INTEGER NOT NULL DEFAULT 0 CHECK (reserved_credits >= 0),
    actual_credits   INTEGER CHECK (actual_credits IS NULL OR actual_credits >= 0),
    status           TEXT NOT NULL CHECK (status IN ('pending', 'settled', 'failed', 'cancelled')),
    ledger_entry_id  TEXT REFERENCES quota_ledger(id) ON DELETE RESTRICT,
    meta_json        TEXT NOT NULL DEFAULT '{}',
    created_at_ms    INTEGER NOT NULL,
    reconciled_at_ms INTEGER,
    UNIQUE (match_id, request_id)
);

CREATE INDEX IF NOT EXISTS idx_pve_v3_sessions_user_status
    ON pve_v3_sessions (user_id, status);

CREATE INDEX IF NOT EXISTS idx_pve_v3_sessions_active_lease
    ON pve_v3_sessions (lease_expires_at)
    WHERE status IN ('active', 'revoked_pending_reconcile');

CREATE INDEX IF NOT EXISTS idx_pve_v3_leases_active_expiry
    ON pve_v3_leases (lease_expires_at)
    WHERE status IN ('active', 'revoked_pending_reconcile');

CREATE INDEX IF NOT EXISTS idx_pve_v3_watermarks_match
    ON pve_v3_epoch_watermarks (match_id, epoch_seq ASC);

CREATE INDEX IF NOT EXISTS idx_pve_v3_in_flight_match_status
    ON pve_v3_in_flight (match_id, status);
`;

const SLEEP_BUFFER = new Int32Array(new SharedArrayBuffer(4));
let jsonTmpSeq = 0;

function sleepSync(ms) {
  if (ms > 0) {
    Atomics.wait(SLEEP_BUFFER, 0, 0, ms);
  }
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input)).digest('hex');
}

function canonicalJson(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

function computeEpochPayloadDigest({ matchId, epochSeq, creditsToSettle, stepCount, reason, meta }) {
  const cleanMeta = meta && typeof meta === 'object' && !Array.isArray(meta) ? scrubValue(meta) : {};
  const cleanReason = scrubString(reason ?? cleanMeta.reason ?? '', 128);
  const payload = {
    match_id: String(matchId),
    epoch_seq: Number(epochSeq),
    credits_to_settle: Number(creditsToSettle),
    step_count: Number(stepCount),
    reason: cleanReason,
    metadata: cleanMeta,
  };
  return `sha256:${sha256Hex(canonicalJson(payload))}`;
}

function toSqlTimestamp(ms) {
  return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
}

function scrubString(value, maxLen = 256) {
  const s = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(PRIVATE_PATH_RE, '[redacted-path]')
    .replace(SECRET_VALUE_RE, '[redacted-key]')
    .trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function scrubValue(value, depth = 0) {
  if (depth > 6) return '[truncated]';
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') return scrubString(value, 512);
  if (Array.isArray(value)) {
    return value.slice(0, 64).map((item) => scrubValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) continue;
      out[scrubString(k, 80)] = scrubValue(v, depth + 1);
    }
    return out;
  }
  return scrubString(String(value), 256);
}

function safeJsonParse(raw, fallback = {}) {
  if (raw == null || raw === '') return fallback;
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function deepClone(value) {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  return JSON.parse(JSON.stringify(value));
}

function normalizeNowMs(nowMs) {
  if (nowMs === undefined || nowMs === null) return Date.now();
  const n = Number(nowMs);
  if (!Number.isFinite(n) || n < 0) return Date.now();
  return Math.floor(n);
}

function normalizeNonNegInt(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

function normalizePosInt(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

function normalizeId(raw, maxLen = 128) {
  const s = String(raw ?? '').trim();
  if (!s || s.length > maxLen) return null;
  if (/[\u0000-\u001f\u007f]/.test(s)) return null;
  return s;
}

function sanitizeUsername(raw, fallbackUserId) {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_\u4e00-\u9fa5.-]/g, '_');
  if (cleaned.length >= 2 && cleaned.length <= 32) return cleaned;
  const base = String(fallbackUserId ?? 'player')
    .replace(/[^a-zA-Z0-9_.-]/g, '_')
    .slice(0, 22);
  const suffix = sha256Hex(fallbackUserId).slice(0, 6);
  const candidate = `${base}_${suffix}`;
  return candidate.length >= 2 ? candidate.slice(0, 32) : `p_${suffix}`;
}

function uniquifyUsername(base, userId, attempt = 0) {
  const suffix = attempt === 0 ? '' : `_${sha256Hex(`${userId}:${attempt}`).slice(0, 5)}`;
  const maxBase = 32 - suffix.length;
  return `${base.slice(0, Math.max(2, maxBase))}${suffix}`.slice(0, 32);
}

function sanitizeDisplayName(raw, fallback) {
  const cleaned = scrubString(raw ?? fallback ?? 'Player', 48);
  return cleaned.length >= 1 ? cleaned : 'Player';
}

function fail(status, code, message, solutions, extra = {}) {
  return {
    ok: false,
    status,
    error: code,
    code,
    message: scrubString(message, 400),
    solutions: solutions.map((s) => scrubString(s, 240)),
    ...extra,
  };
}

function isSqliteBusy(err) {
  const msg = String(err?.message || '');
  const code = String(err?.errcode ?? err?.code ?? '');
  return (
    msg.includes('SQLITE_BUSY') ||
    msg.includes('SQLITE_LOCKED') ||
    msg.includes('database is locked') ||
    code === '5' ||
    code === '6' ||
    code === 'SQLITE_BUSY'
  );
}

function validateLedgerCheck(entry) {
  const { entry_type: t, available_delta: a, held_delta: h, available_after: aa, held_after: ha, provider_mode: pm } = entry;
  if (!VALID_ENTRY_TYPES.has(t)) throw new Error(`Invalid ledger entry_type: ${t}`);
  if (!VALID_LEDGER_PROVIDER_MODES.has(pm)) throw new Error(`Invalid ledger provider_mode: ${pm}`);
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(h)) throw new Error('Ledger deltas must be safe integers');
  if (!Number.isSafeInteger(aa) || aa < 0 || !Number.isSafeInteger(ha) || ha < 0) {
    throw new Error('Ledger post-balances must be non-negative integers');
  }
  const ok =
    (t === 'hold' && a < 0 && h === -a) ||
    (t === 'settle' && a === 0 && h < 0) ||
    (t === 'debit' && a < 0 && h === 0) ||
    (t === 'refund' && a > 0 && (h === -a || h === 0)) ||
    (GRANT_ENTRY_TYPES.has(t) && h === 0);
  if (!ok) {
    throw new Error(`quota_ledger CHECK failed for entry_type=${t} available_delta=${a} held_delta=${h}`);
  }
}

function formatWallet(row) {
  if (!row) return null;
  return {
    user_id: row.user_id,
    plan_tier: row.plan_tier,
    available_credits: Number(row.available_credits),
    held_credits: Number(row.held_credits),
    lifetime_granted: Number(row.lifetime_granted),
    lifetime_spent: Number(row.lifetime_spent),
    daily_free_refill_quota: Number(row.daily_free_refill_quota),
    last_daily_refill_date: row.last_daily_refill_date ?? null,
    version: Number(row.version),
    updated_at: row.updated_at,
  };
}

function formatLedgerEntry(row) {
  if (!row) return null;
  const metadata = scrubValue(safeJsonParse(row.metadata_json, {}));
  return {
    id: row.id,
    user_id: row.user_id,
    match_id: row.match_id ?? null,
    v3_match_id: metadata.v3_match_id ?? null,
    turn_id: row.turn_id ?? null,
    entry_type: row.entry_type,
    available_delta: Number(row.available_delta),
    held_delta: Number(row.held_delta),
    available_after: Number(row.available_after),
    held_after: Number(row.held_after),
    model_id: row.model_id ?? null,
    provider_mode: row.provider_mode,
    is_sandbox_demo: Boolean(row.is_sandbox_demo),
    idempotency_key: row.idempotency_key,
    hold_ref_id: row.hold_ref_id ?? null,
    hold_expires_at: row.hold_expires_at ?? null,
    note: scrubString(row.note ?? '', 256),
    metadata,
    created_at: row.created_at,
  };
}

function formatSession(row, epochCount = 0, pendingInFlight = 0) {
  if (!row) return null;
  return {
    match_id: row.match_id,
    user_id: row.user_id,
    game_id: row.game_id,
    model_id: row.model_id,
    provider_mode: row.provider_mode,
    status: row.status,
    ceiling_credits: Number(row.ceiling_credits),
    held_credits: Number(row.held_credits),
    settled_credits: Number(row.settled_credits),
    refunded_credits: Number(row.refunded_credits),
    hold_ledger_id: row.hold_ledger_id ?? null,
    close_ledger_id: row.close_ledger_id ?? null,
    max_steps: Number(row.max_steps),
    epoch_steps: Number(row.epoch_steps),
    last_epoch_seq: Number(row.last_epoch_seq),
    total_steps: Number(row.total_steps),
    epoch_count: Number(epochCount),
    fencing_epoch: Number(row.fencing_epoch ?? 1),
    pending_in_flight: Number(pendingInFlight),
    ttl_ms: Number(row.ttl_ms),
    lease_expires_at: Number(row.lease_expires_at),
    fault_code: row.fault_code ?? null,
    close_reason: row.close_reason ?? null,
    created_at_ms: Number(row.created_at_ms),
    updated_at_ms: Number(row.updated_at_ms),
    closed_at_ms: row.closed_at_ms === null || row.closed_at_ms === undefined ? null : Number(row.closed_at_ms),
    version: Number(row.version),
  };
}

function formatInFlight(row) {
  if (!row) return null;
  return {
    id: row.id,
    match_id: row.match_id,
    request_id: row.request_id,
    fencing_epoch: Number(row.fencing_epoch ?? 1),
    reserved_credits: Number(row.reserved_credits ?? 0),
    actual_credits:
      row.actual_credits === null || row.actual_credits === undefined ? null : Number(row.actual_credits),
    status: row.status,
    ledger_entry_id: row.ledger_entry_id ?? null,
    metadata: scrubValue(safeJsonParse(row.meta_json ?? row.meta, {})),
    created_at_ms: Number(row.created_at_ms),
    reconciled_at_ms:
      row.reconciled_at_ms === null || row.reconciled_at_ms === undefined ? null : Number(row.reconciled_at_ms),
  };
}

function computeUserConservation({ userId, wallet, ledgerRows, sessions, nowMs }) {
  if (!wallet) {
    return fail(
      404,
      'WALLET_NOT_FOUND',
      `No wallet found for user ${userId}.`,
      [
        'Call ensureUserWallet({ userId }) to initialize the account wallet before auditing.',
        'Verify the userId matches an existing platform account.',
      ],
      {
        user_id: userId,
        checked_users: 0,
        orphan_holds: 0,
        over_released_holds: 0,
        balance_diff: 0,
        hold_diff: 0,
        ledger_error_pct: 0,
      }
    );
  }

  let sumGrants = 0;
  let sumSettled = 0;
  let sumDebits = 0;
  let sumDirectRefunds = 0;
  let sumRefunds = 0;

  const holdTotals = new Map();
  const holdReleased = new Map();
  const holdV3Match = new Map();

  for (const row of ledgerRows) {
    const t = row.entry_type;
    const availDelta = Number(row.available_delta);
    const heldDelta = Number(row.held_delta);
    const meta = safeJsonParse(row.metadata_json, {});

    if (GRANT_ENTRY_TYPES.has(t)) {
      sumGrants += availDelta;
    } else if (t === 'hold') {
      const amount = -availDelta;
      holdTotals.set(row.id, amount);
      holdReleased.set(row.id, 0);
      if (meta.v3_match_id) holdV3Match.set(row.id, String(meta.v3_match_id));
    } else if (t === 'settle') {
      sumSettled += -heldDelta;
      if (row.hold_ref_id) {
        holdReleased.set(row.hold_ref_id, (holdReleased.get(row.hold_ref_id) || 0) + -heldDelta);
      }
    } else if (t === 'debit') {
      sumDebits += -availDelta;
    } else if (t === 'refund') {
      sumRefunds += availDelta;
      if (heldDelta < 0) {
        if (row.hold_ref_id) {
          holdReleased.set(row.hold_ref_id, (holdReleased.get(row.hold_ref_id) || 0) + -heldDelta);
        }
      } else {
        sumDirectRefunds += availDelta;
      }
    }
  }

  const sessionById = new Map();
  let activeSessions = 0;
  let revokedPendingSessions = 0;
  let expiredActiveSessions = 0;
  let activeSessionHeldSum = 0;
  let sessionConservationOk = true;

  for (const s of sessions) {
    sessionById.set(s.match_id, s);
    const c = Number(s.ceiling_credits);
    const h = Number(s.held_credits);
    const st = Number(s.settled_credits);
    const rf = Number(s.refunded_credits);
    if (h + st + rf !== c || h < 0 || st < 0 || rf < 0) {
      sessionConservationOk = false;
    }
    if (s.status === 'active') {
      activeSessions += 1;
      activeSessionHeldSum += h;
      if (Number(s.lease_expires_at) <= nowMs) {
        expiredActiveSessions += 1;
      }
    } else if (s.status === 'revoked_pending_reconcile') {
      revokedPendingSessions += 1;
      activeSessionHeldSum += h;
    } else if (h !== 0) {
      sessionConservationOk = false;
    }
  }

  let sumOpenHolds = 0;
  let orphanHolds = 0;
  let overReleasedHolds = 0;

  for (const [holdId, original] of holdTotals.entries()) {
    const released = holdReleased.get(holdId) || 0;
    const remaining = original - released;
    if (remaining < 0) {
      overReleasedHolds += 1;
    } else if (remaining > 0) {
      sumOpenHolds += remaining;
      const v3MatchId = holdV3Match.get(holdId);
      if (v3MatchId) {
        const s = sessionById.get(v3MatchId);
        const isOpenStatus = s && (s.status === 'active' || s.status === 'revoked_pending_reconcile');
        if (!isOpenStatus || Number(s.held_credits) !== remaining) {
          orphanHolds += 1;
        }
      }
    }
  }

  // Also flag non-active sessions that somehow still point at open held credits
  if (activeSessionHeldSum > sumOpenHolds) {
    sessionConservationOk = false;
  }

  const available = Number(wallet.available_credits);
  const held = Number(wallet.held_credits);
  const sumSettledOrDebit = sumSettled + sumDebits - sumDirectRefunds;
  const balanceDiff = Math.abs(available + held + sumSettledOrDebit - sumGrants);
  const holdDiff = Math.abs(held - sumOpenHolds);
  const totalDiff = balanceDiff + holdDiff;
  const denom = Math.max(1, Math.abs(sumGrants));
  const ledgerErrorPct = totalDiff === 0 ? 0 : Number(((totalDiff / denom) * 100).toFixed(6));
  const walletCheckOk = available >= 0 && held >= 0;

  const ok =
    totalDiff === 0 &&
    orphanHolds === 0 &&
    overReleasedHolds === 0 &&
    sessionConservationOk &&
    walletCheckOk;

  return {
    ok,
    checked_users: 1,
    user_id: userId,
    available_credits: available,
    held_credits: held,
    lifetime_granted: Number(wallet.lifetime_granted),
    lifetime_spent: Number(wallet.lifetime_spent),
    sum_grants: sumGrants,
    sum_settled: sumSettled,
    sum_debits: sumDebits,
    sum_settled_or_debit: sumSettledOrDebit,
    sum_refunds: sumRefunds,
    sum_open_holds: sumOpenHolds,
    active_sessions: activeSessions,
    revoked_pending_reconcile_sessions: revokedPendingSessions,
    expired_active_sessions: expiredActiveSessions,
    orphan_holds: orphanHolds,
    over_released_holds: overReleasedHolds,
    session_conservation_ok: sessionConservationOk,
    wallet_check_ok: walletCheckOk,
    balance_diff: balanceDiff,
    hold_diff: holdDiff,
    ledger_error_pct: ledgerErrorPct,
  };
}

function loadCanonicalSchemaSql(schemaPath) {
  const candidates = [];
  if (schemaPath) candidates.push(schemaPath);
  candidates.push(DEFAULT_SCHEMA_PATH);
  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate)) {
        return fs.readFileSync(candidate, 'utf8');
      }
    } catch {
      // fall through to inline canonical DDL
    }
  }
  return CANONICAL_CORE_DDL;
}

function emptyJsonState() {
  return {
    schema: 'motionarena.epoch_ledger_json.v2',
    users: {},
    wallets: {},
    ledger: [],
    sessions: {},
    watermarks: {},
    leases: {},
    in_flight: {},
  };
}

export function createEpochLedger(options = {}) {
  const storage = options.storage === 'json' ? 'json' : 'sqlite';
  const defaultLeaseTtlMs = normalizePosInt(options.defaultLeaseTtlMs) ?? DEFAULT_LEASE_TTL_MS;
  const defaultStarterCredits = normalizeNonNegInt(options.starterCredits) ?? DEFAULT_STARTER_CREDITS;
  let closed = false;

  function assertOpen() {
    if (closed) throw new Error('Epoch ledger is closed');
  }

  // =========================================================================
  // SQLite WAL Adapter
  // =========================================================================
  if (storage === 'sqlite') {
    const ownsDb = !options.db;
    const dbPath = options.dbPath ?? ':memory:';
    if (ownsDb && dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
    }
    const db = options.db || new DatabaseSync(dbPath);
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('PRAGMA synchronous = NORMAL;');

    function runImmediateTx(fn) {
      let lastErr;
      for (let attempt = 0; attempt <= MAX_BUSY_RETRIES; attempt += 1) {
        let inTx = false;
        try {
          db.exec('BEGIN IMMEDIATE;');
          inTx = true;
          const result = fn();
          if (result && typeof result === 'object' && result.ok === false) {
            db.exec('ROLLBACK;');
            inTx = false;
            return result;
          }
          db.exec('COMMIT;');
          inTx = false;
          return result;
        } catch (err) {
          if (inTx) {
            try { db.exec('ROLLBACK;'); } catch { /* ignore rollback error */ }
          }
          if (isSqliteBusy(err) && attempt < MAX_BUSY_RETRIES) {
            lastErr = err;
            sleepSync(5 + Math.min(80, attempt * 6) + crypto.randomInt(0, 8));
            continue;
          }
          throw err;
        }
      }
      throw lastErr;
    }

    // Bootstrap unmodified schema.sql only if core tables are absent, then apply v3 extensions.
    runImmediateTx(() => {
      const hasCore = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'quota_ledger'")
        .get();
      if (!hasCore) {
        const schemaSql = loadCanonicalSchemaSql(options.schemaPath);
        db.exec(schemaSql);
      }
      db.exec(V3_EXTENSION_DDL);
    });

    // Safe idempotent migration for pre-existing pve_v3_* tables lacking fencing_epoch / payload_digest / revoked_pending_reconcile.
    (function migrateLegacyV3Schema() {
      const wmCols = db.prepare('PRAGMA table_info(pve_v3_epoch_watermarks)').all().map((c) => c.name);
      if (!wmCols.includes('payload_digest')) {
        runImmediateTx(() => {
          db.exec("ALTER TABLE pve_v3_epoch_watermarks ADD COLUMN payload_digest TEXT NOT NULL DEFAULT '';");
        });
      }

      const sessSqlRow = db
        .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'pve_v3_sessions'")
        .get();
      const leaseSqlRow = db
        .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'pve_v3_leases'")
        .get();
      const sessCols = db.prepare('PRAGMA table_info(pve_v3_sessions)').all().map((c) => c.name);
      const leaseCols = db.prepare('PRAGMA table_info(pve_v3_leases)').all().map((c) => c.name);

      const needSessRebuild =
        !sessCols.includes('fencing_epoch') ||
        !String(sessSqlRow?.sql || '').includes('revoked_pending_reconcile');
      const needLeaseRebuild =
        !leaseCols.includes('fencing_epoch') ||
        !String(leaseSqlRow?.sql || '').includes('revoked_pending_reconcile');

      if (needSessRebuild || needLeaseRebuild) {
        db.exec('PRAGMA foreign_keys = OFF;');
        try {
          runImmediateTx(() => {
            if (needSessRebuild) {
              const fencingExpr = sessCols.includes('fencing_epoch') ? 'COALESCE(fencing_epoch, 1)' : '1';
              db.exec(`
                CREATE TABLE pve_v3_sessions__mig (
                    match_id          TEXT PRIMARY KEY,
                    user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    game_id           TEXT NOT NULL,
                    model_id          TEXT NOT NULL CHECK (length(model_id) BETWEEN 1 AND 128),
                    provider_mode     TEXT NOT NULL CHECK (provider_mode IN ('official', 'byok')),
                    status            TEXT NOT NULL CHECK (status IN ('active', 'revoked_pending_reconcile', 'settled', 'faulted', 'expired_reaped')),
                    ceiling_credits   INTEGER NOT NULL CHECK (ceiling_credits >= 0),
                    held_credits      INTEGER NOT NULL CHECK (held_credits >= 0),
                    settled_credits   INTEGER NOT NULL DEFAULT 0 CHECK (settled_credits >= 0),
                    refunded_credits  INTEGER NOT NULL DEFAULT 0 CHECK (refunded_credits >= 0),
                    hold_ledger_id    TEXT REFERENCES quota_ledger(id) ON DELETE RESTRICT,
                    close_ledger_id   TEXT REFERENCES quota_ledger(id) ON DELETE RESTRICT,
                    max_steps         INTEGER NOT NULL DEFAULT 180 CHECK (max_steps >= 1),
                    epoch_steps       INTEGER NOT NULL DEFAULT 12 CHECK (epoch_steps >= 1),
                    last_epoch_seq    INTEGER NOT NULL DEFAULT -1,
                    total_steps       INTEGER NOT NULL DEFAULT 0 CHECK (total_steps >= 0),
                    fencing_epoch     INTEGER NOT NULL DEFAULT 1 CHECK (fencing_epoch >= 1),
                    ttl_ms            INTEGER NOT NULL DEFAULT 120000 CHECK (ttl_ms > 0),
                    lease_expires_at  INTEGER NOT NULL,
                    fault_code        TEXT,
                    close_reason      TEXT,
                    created_at_ms     INTEGER NOT NULL,
                    updated_at_ms     INTEGER NOT NULL,
                    closed_at_ms      INTEGER,
                    version           INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
                    CHECK (held_credits + settled_credits + refunded_credits = ceiling_credits)
                );
                INSERT INTO pve_v3_sessions__mig (
                    match_id, user_id, game_id, model_id, provider_mode, status,
                    ceiling_credits, held_credits, settled_credits, refunded_credits,
                    hold_ledger_id, close_ledger_id, max_steps, epoch_steps,
                    last_epoch_seq, total_steps, fencing_epoch, ttl_ms, lease_expires_at,
                    fault_code, close_reason, created_at_ms, updated_at_ms, closed_at_ms, version
                )
                SELECT
                    match_id, user_id, game_id, model_id, provider_mode, status,
                    ceiling_credits, held_credits, settled_credits, refunded_credits,
                    hold_ledger_id, close_ledger_id, max_steps, epoch_steps,
                    last_epoch_seq, total_steps, ${fencingExpr}, ttl_ms, lease_expires_at,
                    fault_code, close_reason, created_at_ms, updated_at_ms, closed_at_ms, version
                FROM pve_v3_sessions;
                DROP TABLE pve_v3_sessions;
                ALTER TABLE pve_v3_sessions__mig RENAME TO pve_v3_sessions;
              `);
            }
            if (needLeaseRebuild) {
              const fencingExpr = leaseCols.includes('fencing_epoch') ? 'COALESCE(fencing_epoch, 1)' : '1';
              db.exec(`
                CREATE TABLE pve_v3_leases__mig (
                    match_id            TEXT PRIMARY KEY REFERENCES pve_v3_sessions(match_id) ON DELETE CASCADE,
                    user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    status              TEXT NOT NULL CHECK (status IN ('active', 'revoked_pending_reconcile', 'released', 'expired_reaped')),
                    fencing_epoch       INTEGER NOT NULL DEFAULT 1 CHECK (fencing_epoch >= 1),
                    ttl_ms              INTEGER NOT NULL CHECK (ttl_ms > 0),
                    lease_expires_at    INTEGER NOT NULL,
                    last_renewed_at_ms  INTEGER NOT NULL,
                    reaped_at_ms        INTEGER,
                    created_at_ms       INTEGER NOT NULL
                );
                INSERT INTO pve_v3_leases__mig (
                    match_id, user_id, status, fencing_epoch, ttl_ms,
                    lease_expires_at, last_renewed_at_ms, reaped_at_ms, created_at_ms
                )
                SELECT
                    match_id, user_id, status, ${fencingExpr}, ttl_ms,
                    lease_expires_at, last_renewed_at_ms, reaped_at_ms, created_at_ms
                FROM pve_v3_leases;
                DROP TABLE pve_v3_leases;
                ALTER TABLE pve_v3_leases__mig RENAME TO pve_v3_leases;
              `);
            }
            db.exec(`
              CREATE INDEX IF NOT EXISTS idx_pve_v3_sessions_user_status
                  ON pve_v3_sessions (user_id, status);
              DROP INDEX IF EXISTS idx_pve_v3_sessions_active_lease;
              CREATE INDEX IF NOT EXISTS idx_pve_v3_sessions_active_lease
                  ON pve_v3_sessions (lease_expires_at)
                  WHERE status IN ('active', 'revoked_pending_reconcile');
              DROP INDEX IF EXISTS idx_pve_v3_leases_active_expiry;
              CREATE INDEX IF NOT EXISTS idx_pve_v3_leases_active_expiry
                  ON pve_v3_leases (lease_expires_at)
                  WHERE status IN ('active', 'revoked_pending_reconcile');
            `);
          });
        } finally {
          db.exec('PRAGMA foreign_keys = ON;');
        }
      }
    })();

    function getWalletRaw(userId) {
      return db.prepare('SELECT * FROM quota_wallets WHERE user_id = ?').get(userId) || null;
    }

    function getSessionRaw(matchId) {
      return db.prepare('SELECT * FROM pve_v3_sessions WHERE match_id = ?').get(matchId) || null;
    }

    function countEpochs(matchId) {
      const row = db
        .prepare('SELECT COUNT(*) AS cnt FROM pve_v3_epoch_watermarks WHERE match_id = ?')
        .get(matchId);
      return Number(row?.cnt || 0);
    }

    function countPendingInFlight(matchId) {
      const row = db
        .prepare("SELECT COUNT(*) AS cnt FROM pve_v3_in_flight WHERE match_id = ? AND status = 'pending'")
        .get(matchId);
      return Number(row?.cnt || 0);
    }

    function getInFlightRaw(matchId, requestId) {
      return db
        .prepare('SELECT * FROM pve_v3_in_flight WHERE match_id = ? AND request_id = ?')
        .get(matchId, requestId) || null;
    }

    function getLedgerRowById(id) {
      if (!id) return null;
      return db.prepare('SELECT * FROM quota_ledger WHERE id = ?').get(id) || null;
    }

    function getLedgerRowByKey(key) {
      if (!key) return null;
      return db.prepare('SELECT * FROM quota_ledger WHERE idempotency_key = ?').get(key) || null;
    }

    function insertLedgerRow(entry) {
      validateLedgerCheck(entry);
      db.prepare(`
        INSERT INTO quota_ledger (
          id, user_id, match_id, turn_id, entry_type,
          available_delta, held_delta, available_after, held_after,
          model_id, provider_mode, is_sandbox_demo,
          idempotency_key, hold_ref_id, hold_expires_at, note, metadata_json
        ) VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        entry.id,
        entry.user_id,
        entry.entry_type,
        entry.available_delta,
        entry.held_delta,
        entry.available_after,
        entry.held_after,
        entry.model_id ?? null,
        entry.provider_mode,
        entry.is_sandbox_demo ? 1 : 0,
        entry.idempotency_key,
        entry.hold_ref_id ?? null,
        entry.hold_expires_at ?? null,
        scrubString(entry.note ?? '', 256),
        JSON.stringify(scrubValue(entry.metadata ?? {}))
      );
      return getLedgerRowById(entry.id);
    }

    function ensureUserWallet(params = {}) {
      assertOpen();
      const userId = normalizeId(params.userId, 128);
      if (!userId) {
        return fail(400, 'VALIDATION_ERROR', 'userId is required.', [
          'Provide a non-empty string userId (max 128 chars).',
        ]);
      }
      const planTier = params.planTier ?? 'free';
      if (!VALID_PLAN_TIERS.has(planTier)) {
        return fail(400, 'VALIDATION_ERROR', `Invalid planTier: ${scrubString(planTier, 32)}.`, [
          'Use one of: free, starter, pro, arena_pass, enterprise.',
        ]);
      }
      const starterCredits =
        params.starterCredits === undefined
          ? defaultStarterCredits
          : normalizeNonNegInt(params.starterCredits);
      if (starterCredits === null) {
        return fail(400, 'VALIDATION_ERROR', 'starterCredits must be a non-negative integer.', [
          'Pass a safe integer >= 0 for starterCredits, or omit it to use the default.',
        ]);
      }
      const isSandboxDemo = params.isSandboxDemo ? 1 : 0;
      const baseUsername = sanitizeUsername(params.username, userId);
      const displayName = sanitizeDisplayName(params.displayName, baseUsername);

      return runImmediateTx(() => {
        let userRow = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
        if (!userRow) {
          const passwordSentinel = sha256Hex(`v3_managed_no_login:${userId}`);
          const avatarSeed = sha256Hex(userId).slice(0, 12);
          let chosenUsername = baseUsername;
          for (let attempt = 0; attempt < 20; attempt += 1) {
            const exists = db
              .prepare('SELECT id FROM users WHERE username = ?')
              .get(chosenUsername);
            if (!exists) break;
            chosenUsername = uniquifyUsername(baseUsername, userId, attempt + 1);
          }
          db.prepare(`
            INSERT INTO users (id, username, email, password_hash, display_name, avatar_seed, role, status)
            VALUES (?, ?, NULL, ?, ?, ?, 'player', 'active')
          `).run(userId, chosenUsername, passwordSentinel, displayName, avatarSeed);
          userRow = { id: userId };
        }

        const existingWallet = getWalletRaw(userId);
        const starterKey = `starter:${userId}`;
        if (existingWallet) {
          return {
            ok: true,
            created: false,
            idempotent_replay: true,
            wallet: formatWallet(existingWallet),
            grant_entry: formatLedgerEntry(getLedgerRowByKey(starterKey)),
          };
        }

        db.prepare(`
          INSERT INTO quota_wallets (
            user_id, plan_tier, available_credits, held_credits,
            lifetime_granted, lifetime_spent, daily_free_refill_quota, version
          ) VALUES (?, ?, ?, 0, ?, 0, ?, 1)
        `).run(userId, planTier, starterCredits, starterCredits, DEFAULT_DAILY_REFILL_QUOTA);

        let grantRow = null;
        if (starterCredits > 0) {
          const existingGrant = getLedgerRowByKey(starterKey);
          if (existingGrant) {
            grantRow = existingGrant;
          } else {
            grantRow = insertLedgerRow({
              id: `ldg_${crypto.randomUUID()}`,
              user_id: userId,
              entry_type: 'starter_grant',
              available_delta: starterCredits,
              held_delta: 0,
              available_after: starterCredits,
              held_after: 0,
              model_id: null,
              provider_mode: 'system',
              is_sandbox_demo: isSandboxDemo,
              idempotency_key: starterKey,
              hold_ref_id: null,
              hold_expires_at: null,
              note: 'starter_wallet_grant',
              metadata: { source: 'ensure_user_wallet', plan_tier: planTier },
            });
          }
        }

        return {
          ok: true,
          created: true,
          idempotent_replay: false,
          wallet: formatWallet(getWalletRaw(userId)),
          grant_entry: formatLedgerEntry(grantRow),
        };
      });
    }

    function holdCeiling(params = {}) {
      assertOpen();
      const userId = normalizeId(params.userId, 128);
      const matchId = normalizeId(params.matchId, 128);
      const gameId = normalizeId(params.gameId ?? 'pve_gomoku', 96);
      const modelId = normalizeId(params.modelId ?? 'Qwen4-35B', 128);
      const providerMode = params.providerMode ?? 'official';
      const ceilingCredits = normalizeNonNegInt(params.ceilingCredits);
      const maxSteps = normalizePosInt(params.maxSteps ?? DEFAULT_MAX_STEPS);
      const epochSteps = normalizePosInt(params.epochSteps ?? DEFAULT_EPOCH_STEPS);
      const ttlMs = normalizePosInt(params.ttlMs ?? defaultLeaseTtlMs);
      const nowMs = normalizeNowMs(params.nowMs);

      if (!userId || !matchId || !gameId || !modelId) {
        return fail(400, 'VALIDATION_ERROR', 'userId, matchId, gameId, and modelId are required.', [
          'Provide valid non-empty identifiers for userId, matchId, gameId, and modelId.',
        ]);
      }
      if (!VALID_PROVIDER_MODES.has(providerMode)) {
        return fail(400, 'VALIDATION_ERROR', 'providerMode must be "official" or "byok".', [
          'Pass providerMode: "official" for managed quota or "byok" for zero-credit user keys.',
        ]);
      }
      if (ceilingCredits === null) {
        return fail(400, 'VALIDATION_ERROR', 'ceilingCredits must be a non-negative safe integer.', [
          'Pass a safe integer >= 0 for ceilingCredits.',
        ]);
      }
      if (!maxSteps || !epochSteps || !ttlMs) {
        return fail(400, 'VALIDATION_ERROR', 'maxSteps, epochSteps, and ttlMs must be positive integers.', [
          'Use defaults (maxSteps=180, epochSteps=12, ttlMs=120000) or pass valid positive integers.',
        ]);
      }
      if (providerMode === 'byok' && ceilingCredits !== 0) {
        return fail(400, 'BYOK_MUST_BE_ZERO_CREDITS', 'BYOK sessions cannot hold platform credits.', [
          'Set ceilingCredits: 0 when providerMode is "byok".',
          'Switch providerMode to "official" to reserve managed platform quota.',
        ]);
      }

      return runImmediateTx(() => {
        const existing = getSessionRaw(matchId);
        if (existing) {
          if (
            existing.user_id === userId &&
            Number(existing.ceiling_credits) === ceilingCredits &&
            existing.provider_mode === providerMode
          ) {
            return {
              ok: true,
              idempotent_replay: true,
              fencing_epoch: Number(existing.fencing_epoch ?? 1),
              session: formatSession(existing, countEpochs(matchId), countPendingInFlight(matchId)),
              hold_entry: formatLedgerEntry(getLedgerRowById(existing.hold_ledger_id)),
              wallet: formatWallet(getWalletRaw(userId)),
            };
          }
          return fail(
            409,
            'MATCH_ID_CONFLICT',
            `Match ID ${matchId} already exists with different parameters.`,
            [
              'Generate a fresh unique matchId for a new session.',
              'Query getSession(matchId) to inspect the existing session.',
            ],
            { match_id: matchId }
          );
        }

        const walletRow = getWalletRaw(userId);
        if (!walletRow) {
          return fail(
            404,
            'WALLET_NOT_FOUND',
            'User wallet does not exist yet.',
            [
              'Call ensureUserWallet({ userId }) to initialize a wallet before starting a match.',
              'Start a free L0 public-seed ghost trial requiring zero wallet credits.',
            ],
            { user_id: userId }
          );
        }

        const available = Number(walletRow.available_credits);
        const held = Number(walletRow.held_credits);
        if (ceilingCredits > available) {
          return fail(
            402,
            'INSUFFICIENT_CREDITS',
            `Insufficient available credits for session ceiling hold (${ceilingCredits} required, ${available} available).`,
            [
              'Top up or grant additional credits to cover the session ceiling.',
              'Play L0 public-seed ghost mode ($0 credits) without placing a hold.',
              'Switch to Track 2 BYOK (providerMode: "byok") or pick a lower-cost model (Qwen4-35B / DeepSeek-V4.1-Flash).',
            ],
            {
              user_id: userId,
              match_id: matchId,
              required_credits: ceilingCredits,
              available_credits: available,
              held_credits: held,
              shortfall_credits: ceilingCredits - available,
            }
          );
        }

        const leaseExpiresAt = nowMs + ttlMs;
        let holdRow = null;
        let updatedWallet = walletRow;

        if (ceilingCredits > 0) {
          const upd = db
            .prepare(`
              UPDATE quota_wallets
              SET available_credits = available_credits - ?,
                  held_credits = held_credits + ?,
                  version = version + 1,
                  updated_at = CURRENT_TIMESTAMP
              WHERE user_id = ? AND available_credits >= ? AND version = ?
            `)
            .run(ceilingCredits, ceilingCredits, userId, ceilingCredits, Number(walletRow.version));
          if (upd.changes !== 1) {
            return fail(
              409,
              'WALLET_VERSION_CONFLICT',
              'Wallet balance changed concurrently during ceiling hold.',
              [
                'Retry holdCeiling with the same matchId (safe idempotency).',
                'Check current available credits via getWallet(userId).',
              ]
            );
          }
          updatedWallet = getWalletRaw(userId);
          holdRow = insertLedgerRow({
            id: `ldg_${crypto.randomUUID()}`,
            user_id: userId,
            entry_type: 'hold',
            available_delta: -ceilingCredits,
            held_delta: ceilingCredits,
            available_after: Number(updatedWallet.available_credits),
            held_after: Number(updatedWallet.held_credits),
            model_id: modelId,
            provider_mode: providerMode,
            is_sandbox_demo: 0,
            idempotency_key: `v3_hold:${matchId}`,
            hold_ref_id: null,
            hold_expires_at: toSqlTimestamp(leaseExpiresAt),
            note: 'v3_session_ceiling_hold',
            metadata: {
              v3_match_id: matchId,
              game_id: gameId,
              ceiling_credits: ceilingCredits,
              max_steps: maxSteps,
              epoch_steps: epochSteps,
              lease_expires_at_ms: leaseExpiresAt,
            },
          });
        }

        db.prepare(`
          INSERT INTO pve_v3_sessions (
            match_id, user_id, game_id, model_id, provider_mode, status,
            ceiling_credits, held_credits, settled_credits, refunded_credits,
            hold_ledger_id, close_ledger_id, max_steps, epoch_steps,
            last_epoch_seq, total_steps, fencing_epoch, ttl_ms, lease_expires_at,
            created_at_ms, updated_at_ms, version
          ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, 0, 0, ?, NULL, ?, ?, -1, 0, 1, ?, ?, ?, ?, 1)
        `).run(
          matchId,
          userId,
          gameId,
          modelId,
          providerMode,
          ceilingCredits,
          ceilingCredits,
          holdRow ? holdRow.id : null,
          maxSteps,
          epochSteps,
          ttlMs,
          leaseExpiresAt,
          nowMs,
          nowMs
        );

        db.prepare(`
          INSERT INTO pve_v3_leases (
            match_id, user_id, status, fencing_epoch, ttl_ms, lease_expires_at, last_renewed_at_ms, reaped_at_ms, created_at_ms
          ) VALUES (?, ?, 'active', 1, ?, ?, ?, NULL, ?)
        `).run(matchId, userId, ttlMs, leaseExpiresAt, nowMs, nowMs);

        return {
          ok: true,
          idempotent_replay: false,
          fencing_epoch: 1,
          session: formatSession(getSessionRaw(matchId), 0, 0),
          hold_entry: formatLedgerEntry(holdRow),
          wallet: formatWallet(updatedWallet),
        };
      });
    }

    function commitEpoch(params = {}) {
      assertOpen();
      const matchId = normalizeId(params.matchId, 128);
      const epochSeq = normalizeNonNegInt(params.epochSeq);
      const stepCount = normalizeNonNegInt(params.stepCount ?? 0);
      const creditsToSettle = normalizeNonNegInt(params.creditsToSettle ?? 0);
      const durationMsRaw = Number(params.durationMs ?? 0);
      const durationMs = Number.isFinite(durationMsRaw) && durationMsRaw >= 0 ? Math.floor(durationMsRaw) : null;
      const ttlOverride = params.ttlMs === undefined || params.ttlMs === null ? null : normalizePosInt(params.ttlMs);
      const rawFencingEpoch = params.fencingEpoch ?? params.fencing_epoch;
      const hasFencingEpoch = rawFencingEpoch !== undefined && rawFencingEpoch !== null;
      const fencingEpoch = hasFencingEpoch ? normalizePosInt(rawFencingEpoch) : null;
      const nowMs = normalizeNowMs(params.nowMs);
      const rawMeta = params.meta !== undefined ? params.meta : params.metadata;
      const cleanMeta = scrubValue(rawMeta ?? {});
      const reason = scrubString(params.reason ?? cleanMeta?.reason ?? '', 128);

      if (!matchId || epochSeq === null) {
        return fail(400, 'VALIDATION_ERROR', 'matchId and non-negative integer epochSeq are required.', [
          'Provide matchId and epochSeq >= 0.',
        ]);
      }
      if (stepCount === null || creditsToSettle === null || durationMs === null) {
        return fail(400, 'VALIDATION_ERROR', 'stepCount, creditsToSettle, and durationMs must be non-negative.', [
          'Provide non-negative integers for stepCount and creditsToSettle, and durationMs >= 0.',
        ]);
      }
      if (params.ttlMs !== undefined && params.ttlMs !== null && !ttlOverride) {
        return fail(400, 'VALIDATION_ERROR', 'ttlMs must be a positive integer when provided.', [
          'Omit ttlMs to reuse the session TTL or provide a positive integer in milliseconds.',
        ]);
      }
      if (hasFencingEpoch && fencingEpoch === null) {
        return fail(400, 'VALIDATION_ERROR', 'fencingEpoch must be a positive integer when provided.', [
          'Pass the positive integer fencing_epoch issued by holdCeiling or omit it.',
        ]);
      }

      const idempotencyKey = `${matchId}:${epochSeq}`;
      const payloadDigest = computeEpochPayloadDigest({
        matchId,
        epochSeq,
        creditsToSettle,
        stepCount,
        reason,
        meta: cleanMeta,
      });

      return runImmediateTx(() => {
        const sessionRow = getSessionRaw(matchId);
        if (hasFencingEpoch && sessionRow) {
          const currentFencingEpoch = Number(sessionRow.fencing_epoch ?? 1);
          if (fencingEpoch < currentFencingEpoch || fencingEpoch !== currentFencingEpoch) {
            return fail(
              409,
              'STALE_FENCING_EPOCH',
              `Stale fencing_epoch (${fencingEpoch}); current session fencing_epoch is ${currentFencingEpoch}.`,
              [
                'Abort stale worker writeback; this lease has been fenced/revoked.',
                'Reconcile any persisted in-flight requests via reconcileInFlight() instead of committing epochs.',
              ],
              {
                match_id: matchId,
                epoch_seq: epochSeq,
                provided_fencing_epoch: fencingEpoch,
                current_fencing_epoch: currentFencingEpoch,
              }
            );
          }
        }

        const cached = db
          .prepare('SELECT * FROM pve_v3_epoch_watermarks WHERE idempotency_key = ?')
          .get(idempotencyKey);
        if (cached) {
          const storedMeta = safeJsonParse(cached.meta_json, {});
          const storedDigest =
            cached.payload_digest && String(cached.payload_digest).length > 0
              ? String(cached.payload_digest)
              : computeEpochPayloadDigest({
                  matchId: cached.match_id,
                  epochSeq: Number(cached.epoch_seq),
                  creditsToSettle: Number(cached.credits_settled),
                  stepCount: Number(cached.step_count),
                  reason: storedMeta?.reason ?? '',
                  meta: storedMeta,
                });
          if (storedDigest !== payloadDigest) {
            return fail(
              409,
              'IDEMPOTENCY_PAYLOAD_CONFLICT',
              `Idempotency key ${idempotencyKey} was already committed with a different payload digest.`,
              [
                'Retry with the exact original (creditsToSettle, stepCount, meta/reason) payload for idempotent replay.',
                'Use a strictly greater epochSeq (> last_epoch_seq) for new settlement deltas.',
              ],
              {
                match_id: matchId,
                epoch_seq: epochSeq,
                idempotency_key: idempotencyKey,
                expected_payload_digest: storedDigest,
                received_payload_digest: payloadDigest,
              }
            );
          }
          const original = safeJsonParse(cached.receipt_json, {});
          return {
            ...original,
            ok: true,
            idempotent_replay: true,
            duplicate_ignored: true,
            extra_charged_credits: 0,
            payload_digest: storedDigest,
          };
        }

        if (!sessionRow) {
          return fail(404, 'SESSION_NOT_FOUND', `Session ${matchId} not found.`, [
            'Call holdCeiling to start the session before committing epochs.',
            'Verify the matchId matches an active v3 session.',
          ], { match_id: matchId });
        }
        if (sessionRow.status === 'revoked_pending_reconcile') {
          return fail(
            409,
            'STALE_FENCING_EPOCH',
            `Session ${matchId} lease was revoked (fencing_epoch=${Number(sessionRow.fencing_epoch ?? 1)}) pending in-flight reconciliation.`,
            [
              'Do not commit new epochs after lease revocation.',
              'Reconcile persisted in-flight requests via reconcileInFlight() and run reapExpiredLeases().',
            ],
            {
              match_id: matchId,
              session_status: sessionRow.status,
              current_fencing_epoch: Number(sessionRow.fencing_epoch ?? 1),
            }
          );
        }
        if (sessionRow.status !== 'active') {
          return fail(
            409,
            'SESSION_NOT_ACTIVE',
            `Session ${matchId} is already closed (${sessionRow.status}).`,
            [
              'Do not commit new epochs to a settled, faulted, or reaped session.',
              'Start a new session via holdCeiling if play continues.',
            ],
            { match_id: matchId, session_status: sessionRow.status }
          );
        }
        if (Number(sessionRow.lease_expires_at) <= nowMs) {
          return fail(
            409,
            'LEASE_EXPIRED',
            `Session ${matchId} lease has expired and is awaiting reaper release.`,
            [
              'Run reapExpiredLeases() to revoke the stale lease and release unconsumed holds cleanly.',
              'Start a new session via holdCeiling to continue playing.',
            ],
            { match_id: matchId, lease_expires_at: Number(sessionRow.lease_expires_at), now_ms: nowMs }
          );
        }

        const lastEpochSeq = Number(sessionRow.last_epoch_seq);
        if (epochSeq <= lastEpochSeq) {
          return fail(
            409,
            'NON_MONOTONIC_EPOCH_SEQ',
            `epoch_seq (${epochSeq}) must strictly increase past last_epoch_seq (${lastEpochSeq}).`,
            [
              `Submit a new epoch with epochSeq > ${lastEpochSeq}.`,
              'To replay an already committed epoch, reuse the exact committed epochSeq and identical payload.',
            ],
            {
              match_id: matchId,
              epoch_seq: epochSeq,
              last_epoch_seq: lastEpochSeq,
            }
          );
        }

        const remainingHeld = Number(sessionRow.held_credits);
        if (creditsToSettle > remainingHeld) {
          return fail(
            409,
            'HOLD_CAP_EXCEEDED',
            `Cannot settle ${creditsToSettle} credits; only ${remainingHeld} remain held in ceiling.`,
            [
              'Cap epoch settlement to <= remaining_held_credits.',
              'Call settleMatch() to close the current match and start a fresh session with a higher ceiling.',
            ],
            {
              match_id: matchId,
              epoch_seq: epochSeq,
              requested_credits: creditsToSettle,
              remaining_held_credits: remainingHeld,
              ceiling_credits: Number(sessionRow.ceiling_credits),
            }
          );
        }

        let settleRow = null;
        let updatedWallet = getWalletRaw(sessionRow.user_id);
        if (creditsToSettle > 0) {
          if (!updatedWallet || Number(updatedWallet.held_credits) < creditsToSettle) {
            return fail(
              409,
              'HELD_BALANCE_INSUFFICIENT',
              'Wallet held balance is insufficient to settle this epoch.',
              [
                'Run auditConservation(userId) to inspect held balance state.',
                'Call handleFault({ matchId }) to safely close and release the session.',
              ],
              { match_id: matchId }
            );
          }
          const upd = db
            .prepare(`
              UPDATE quota_wallets
              SET held_credits = held_credits - ?,
                  lifetime_spent = lifetime_spent + ?,
                  version = version + 1,
                  updated_at = CURRENT_TIMESTAMP
              WHERE user_id = ? AND held_credits >= ? AND version = ?
            `)
            .run(
              creditsToSettle,
              creditsToSettle,
              sessionRow.user_id,
              creditsToSettle,
              Number(updatedWallet.version)
            );
          if (upd.changes !== 1) {
            return fail(
              409,
              'WALLET_VERSION_CONFLICT',
              'Wallet changed concurrently during epoch settlement.',
              ['Retry commitEpoch with the same matchId and epochSeq (idempotent).']
            );
          }
          updatedWallet = getWalletRaw(sessionRow.user_id);
          settleRow = insertLedgerRow({
            id: `ldg_${crypto.randomUUID()}`,
            user_id: sessionRow.user_id,
            entry_type: 'settle',
            available_delta: 0,
            held_delta: -creditsToSettle,
            available_after: Number(updatedWallet.available_credits),
            held_after: Number(updatedWallet.held_credits),
            model_id: sessionRow.model_id,
            provider_mode: sessionRow.provider_mode,
            is_sandbox_demo: 0,
            idempotency_key: idempotencyKey,
            hold_ref_id: sessionRow.hold_ledger_id,
            hold_expires_at: null,
            note: reason || 'v3_epoch_settle',
            metadata: {
              ...(typeof cleanMeta === 'object' && cleanMeta ? cleanMeta : {}),
              v3_match_id: matchId,
              epoch_seq: epochSeq,
              step_count: stepCount,
              duration_ms: durationMs,
              payload_digest: payloadDigest,
              fencing_epoch: Number(sessionRow.fencing_epoch ?? 1),
            },
          });
        }

        const effectiveTtlMs = ttlOverride ?? Number(sessionRow.ttl_ms);
        const nextLeaseExpiresAt = nowMs + effectiveTtlMs;
        const nextHeldCredits = remainingHeld - creditsToSettle;
        const nextSettledTotal = Number(sessionRow.settled_credits) + creditsToSettle;
        const nextTotalSteps = Number(sessionRow.total_steps) + stepCount;
        const nextLastEpochSeq = epochSeq;
        const currentFencingEpoch = Number(sessionRow.fencing_epoch ?? 1);

        const sessUpd = db.prepare(`
          UPDATE pve_v3_sessions
          SET held_credits = ?,
              settled_credits = ?,
              total_steps = ?,
              last_epoch_seq = ?,
              ttl_ms = ?,
              lease_expires_at = ?,
              updated_at_ms = ?,
              version = version + 1
          WHERE match_id = ? AND status = 'active' AND fencing_epoch = ? AND version = ?
        `).run(
          nextHeldCredits,
          nextSettledTotal,
          nextTotalSteps,
          nextLastEpochSeq,
          effectiveTtlMs,
          nextLeaseExpiresAt,
          nowMs,
          matchId,
          currentFencingEpoch,
          Number(sessionRow.version)
        );
        if (sessUpd.changes !== 1) {
          return fail(
            409,
            'SESSION_VERSION_CONFLICT',
            'Session state changed concurrently during epoch settlement.',
            ['Retry commitEpoch with the same matchId and epochSeq (idempotent).'],
            { match_id: matchId, epoch_seq: epochSeq }
          );
        }

        db.prepare(`
          UPDATE pve_v3_leases
          SET ttl_ms = ?,
              lease_expires_at = ?,
              last_renewed_at_ms = ?
          WHERE match_id = ? AND status = 'active' AND fencing_epoch = ?
        `).run(effectiveTtlMs, nextLeaseExpiresAt, nowMs, matchId, currentFencingEpoch);

        const nextEpochCount = countEpochs(matchId) + 1;
        const pendingInFlight = countPendingInFlight(matchId);
        const updatedSession = formatSession(getSessionRaw(matchId), nextEpochCount, pendingInFlight);
        const receipt = {
          ok: true,
          idempotent_replay: false,
          duplicate_ignored: false,
          extra_charged_credits: creditsToSettle,
          idempotency_key: idempotencyKey,
          payload_digest: payloadDigest,
          fencing_epoch: currentFencingEpoch,
          match_id: matchId,
          user_id: sessionRow.user_id,
          epoch_seq: epochSeq,
          step_count: stepCount,
          total_steps: nextTotalSteps,
          credits_settled: creditsToSettle,
          settled_total: nextSettledTotal,
          remaining_held_credits: nextHeldCredits,
          ceiling_credits: Number(sessionRow.ceiling_credits),
          duration_ms: durationMs,
          lease_expires_at: nextLeaseExpiresAt,
          ledger_entry: formatLedgerEntry(settleRow),
          wallet: formatWallet(updatedWallet),
          session: updatedSession,
        };

        const storedMetaObj =
          typeof cleanMeta === 'object' && cleanMeta && !Array.isArray(cleanMeta)
            ? (reason && cleanMeta.reason === undefined ? { ...cleanMeta, reason } : cleanMeta)
            : (reason ? { reason } : {});

        db.prepare(`
          INSERT INTO pve_v3_epoch_watermarks (
            idempotency_key, match_id, epoch_seq, step_count, credits_settled,
            held_after_epoch, settled_total_after, duration_ms, payload_digest,
            ledger_entry_id, receipt_json, meta_json, created_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          idempotencyKey,
          matchId,
          epochSeq,
          stepCount,
          creditsToSettle,
          nextHeldCredits,
          nextSettledTotal,
          durationMs,
          payloadDigest,
          settleRow ? settleRow.id : null,
          JSON.stringify(receipt),
          JSON.stringify(storedMetaObj),
          nowMs
        );

        return receipt;
      });
    }

    function renewLease(params = {}) {
      assertOpen();
      const matchId = normalizeId(params.matchId, 128);
      const ttlMs = normalizePosInt(params.ttlMs ?? defaultLeaseTtlMs);
      const rawFencingEpoch = params.fencingEpoch ?? params.fencing_epoch;
      const hasFencingEpoch = rawFencingEpoch !== undefined && rawFencingEpoch !== null;
      const fencingEpoch = hasFencingEpoch ? normalizePosInt(rawFencingEpoch) : null;
      const nowMs = normalizeNowMs(params.nowMs);
      if (!matchId || !ttlMs) {
        return fail(400, 'VALIDATION_ERROR', 'matchId and positive ttlMs are required.', [
          'Provide matchId and ttlMs > 0 (default 120000 ms).',
        ]);
      }
      if (hasFencingEpoch && fencingEpoch === null) {
        return fail(400, 'VALIDATION_ERROR', 'fencingEpoch must be a positive integer when provided.', [
          'Pass the current fencing_epoch or omit it.',
        ]);
      }

      return runImmediateTx(() => {
        const sessionRow = getSessionRaw(matchId);
        if (!sessionRow) {
          return fail(404, 'SESSION_NOT_FOUND', `Session ${matchId} not found.`, [
            'Start a session with holdCeiling before renewing its lease.',
          ], { match_id: matchId });
        }
        const currentFencingEpoch = Number(sessionRow.fencing_epoch ?? 1);
        if (hasFencingEpoch && fencingEpoch !== currentFencingEpoch) {
          return fail(
            409,
            'STALE_FENCING_EPOCH',
            `Cannot renew lease with stale fencing_epoch (${fencingEpoch}); current is ${currentFencingEpoch}.`,
            ['Abort stale worker; lease has already been revoked or superseded.'],
            { match_id: matchId, provided_fencing_epoch: fencingEpoch, current_fencing_epoch: currentFencingEpoch }
          );
        }
        if (sessionRow.status === 'revoked_pending_reconcile') {
          return fail(
            409,
            'STALE_FENCING_EPOCH',
            `Cannot renew revoked lease (${sessionRow.status}).`,
            ['Reconcile in-flight requests and open a new session instead.'],
            { match_id: matchId, session_status: sessionRow.status, current_fencing_epoch: currentFencingEpoch }
          );
        }
        if (sessionRow.status !== 'active') {
          return fail(
            409,
            'SESSION_NOT_ACTIVE',
            `Cannot renew lease on closed session (${sessionRow.status}).`,
            ['Start a new session with holdCeiling instead of renewing a closed one.'],
            { match_id: matchId, session_status: sessionRow.status }
          );
        }
        const nextExpiry = nowMs + ttlMs;
        db.prepare(`
          UPDATE pve_v3_sessions
          SET ttl_ms = ?, lease_expires_at = ?, updated_at_ms = ?, version = version + 1
          WHERE match_id = ? AND status = 'active'
        `).run(ttlMs, nextExpiry, nowMs, matchId);
        db.prepare(`
          UPDATE pve_v3_leases
          SET ttl_ms = ?, lease_expires_at = ?, last_renewed_at_ms = ?
          WHERE match_id = ? AND status = 'active'
        `).run(ttlMs, nextExpiry, nowMs, matchId);
        return {
          ok: true,
          match_id: matchId,
          status: 'active',
          fencing_epoch: currentFencingEpoch,
          ttl_ms: ttlMs,
          lease_expires_at: nextExpiry,
          session: formatSession(getSessionRaw(matchId), countEpochs(matchId), countPendingInFlight(matchId)),
        };
      });
    }

    function registerInFlight(params = {}) {
      assertOpen();
      const matchId = normalizeId(params.matchId ?? params.match_id, 128);
      const requestId = normalizeId(params.requestId ?? params.request_id, 128);
      const reservedCredits = normalizeNonNegInt(params.reservedCredits ?? params.reserved_credits ?? 0);
      const rawFencingEpoch = params.fencingEpoch ?? params.fencing_epoch;
      const hasFencingEpoch = rawFencingEpoch !== undefined && rawFencingEpoch !== null;
      const fencingEpoch = hasFencingEpoch ? normalizePosInt(rawFencingEpoch) : null;
      const nowMs = normalizeNowMs(params.nowMs ?? params.now_ms);
      const cleanMeta = scrubValue(params.meta ?? params.metadata ?? {});

      if (!matchId || !requestId) {
        return fail(400, 'VALIDATION_ERROR', 'matchId and requestId are required.', [
          'Provide non-empty matchId and requestId.',
        ]);
      }
      if (reservedCredits === null) {
        return fail(400, 'VALIDATION_ERROR', 'reservedCredits must be a non-negative integer.', [
          'Pass a non-negative integer for reservedCredits (default 0).',
        ]);
      }
      if (hasFencingEpoch && fencingEpoch === null) {
        return fail(400, 'VALIDATION_ERROR', 'fencingEpoch must be a positive integer when provided.', [
          'Pass the current positive integer fencing_epoch.',
        ]);
      }

      return runImmediateTx(() => {
        const sessionRow = getSessionRaw(matchId);
        if (!sessionRow) {
          return fail(404, 'SESSION_NOT_FOUND', `Session ${matchId} not found.`, [
            'Start a session with holdCeiling before registering in-flight requests.',
          ], { match_id: matchId });
        }
        const currentFencingEpoch = Number(sessionRow.fencing_epoch ?? 1);
        if (hasFencingEpoch && fencingEpoch !== currentFencingEpoch) {
          return fail(
            409,
            'STALE_FENCING_EPOCH',
            `Cannot register in-flight request with stale fencing_epoch (${fencingEpoch}); current is ${currentFencingEpoch}.`,
            ['Abort stale worker dispatch; this lease has already been revoked.'],
            {
              match_id: matchId,
              request_id: requestId,
              provided_fencing_epoch: fencingEpoch,
              current_fencing_epoch: currentFencingEpoch,
            }
          );
        }

        const existing = getInFlightRaw(matchId, requestId);
        if (existing) {
          if (Number(existing.reserved_credits) === reservedCredits) {
            const pending = countPendingInFlight(matchId);
            return {
              ok: true,
              idempotent_replay: true,
              match_id: matchId,
              request_id: requestId,
              fencing_epoch: Number(existing.fencing_epoch),
              pending_in_flight: pending,
              in_flight: formatInFlight(existing),
              session: formatSession(sessionRow, countEpochs(matchId), pending),
            };
          }
          return fail(
            409,
            'IDEMPOTENCY_PAYLOAD_CONFLICT',
            `In-flight request ${requestId} already exists with different reservedCredits.`,
            ['Reuse identical reservedCredits for idempotent retries or pick a fresh requestId.'],
            { match_id: matchId, request_id: requestId }
          );
        }

        if (sessionRow.status === 'revoked_pending_reconcile') {
          return fail(
            409,
            'STALE_FENCING_EPOCH',
            `Session ${matchId} lease is revoked pending reconciliation; new in-flight requests are rejected.`,
            ['Reconcile existing in-flight requests via reconcileInFlight() instead of starting new ones.'],
            { match_id: matchId, session_status: sessionRow.status, current_fencing_epoch: currentFencingEpoch }
          );
        }
        if (sessionRow.status !== 'active') {
          return fail(
            409,
            'SESSION_NOT_ACTIVE',
            `Cannot register in-flight request on closed session (${sessionRow.status}).`,
            ['Start a new session via holdCeiling.'],
            { match_id: matchId, session_status: sessionRow.status }
          );
        }
        if (reservedCredits > Number(sessionRow.held_credits)) {
          return fail(
            409,
            'HOLD_CAP_EXCEEDED',
            `reservedCredits (${reservedCredits}) exceeds remaining held credits (${sessionRow.held_credits}).`,
            ['Reserve <= remaining held credits or settle and open a higher-ceiling session.'],
            { match_id: matchId, request_id: requestId, remaining_held_credits: Number(sessionRow.held_credits) }
          );
        }

        const id = `inf_${crypto.randomUUID()}`;
        db.prepare(`
          INSERT INTO pve_v3_in_flight (
            id, match_id, request_id, fencing_epoch, reserved_credits,
            actual_credits, status, ledger_entry_id, meta_json, created_at_ms, reconciled_at_ms
          ) VALUES (?, ?, ?, ?, ?, NULL, 'pending', NULL, ?, ?, NULL)
        `).run(id, matchId, requestId, currentFencingEpoch, reservedCredits, JSON.stringify(cleanMeta ?? {}), nowMs);

        const row = getInFlightRaw(matchId, requestId);
        const pending = countPendingInFlight(matchId);
        return {
          ok: true,
          idempotent_replay: false,
          match_id: matchId,
          request_id: requestId,
          fencing_epoch: currentFencingEpoch,
          reserved_credits: reservedCredits,
          status: 'pending',
          pending_in_flight: pending,
          in_flight: formatInFlight(row),
          session: formatSession(getSessionRaw(matchId), countEpochs(matchId), pending),
        };
      });
    }

    function reconcileInFlight(params = {}) {
      assertOpen();
      const matchId = normalizeId(params.matchId ?? params.match_id, 128);
      const requestId = normalizeId(params.requestId ?? params.request_id, 128);
      const targetStatus = String(params.status ?? 'settled').trim().toLowerCase();
      const rawActual = params.actualCredits ?? params.actual_credits;
      const defaultActual = targetStatus === 'settled' ? 0 : 0;
      const actualCredits = rawActual === undefined || rawActual === null
        ? defaultActual
        : normalizeNonNegInt(rawActual);
      const nowMs = normalizeNowMs(params.nowMs ?? params.now_ms);

      if (!matchId || !requestId) {
        return fail(400, 'VALIDATION_ERROR', 'matchId and requestId are required.', [
          'Provide valid matchId and requestId to reconcile.',
        ]);
      }
      if (!VALID_IN_FLIGHT_TERMINAL_STATUSES.has(targetStatus)) {
        return fail(400, 'VALIDATION_ERROR', `Invalid in-flight reconciliation status: ${scrubString(targetStatus, 32)}.`, [
          'Use one of: "settled", "failed", or "cancelled".',
        ]);
      }
      if (actualCredits === null) {
        return fail(400, 'VALIDATION_ERROR', 'actualCredits must be a non-negative integer.', [
          'Pass a non-negative integer for actualCredits (0 when failed/cancelled).',
        ]);
      }

      return runImmediateTx(() => {
        const sessionRow = getSessionRaw(matchId);
        if (!sessionRow) {
          return fail(404, 'SESSION_NOT_FOUND', `Session ${matchId} not found.`, [
            'Verify matchId before reconciling in-flight requests.',
          ], { match_id: matchId });
        }
        const infRow = getInFlightRaw(matchId, requestId);
        if (!infRow) {
          return fail(404, 'IN_FLIGHT_NOT_FOUND', `In-flight request ${requestId} not found for match ${matchId}.`, [
            'Verify requestId was previously persisted via registerInFlight().',
          ], { match_id: matchId, request_id: requestId });
        }

        if (infRow.status !== 'pending') {
          if (infRow.status === targetStatus && Number(infRow.actual_credits ?? 0) === actualCredits) {
            const pending = countPendingInFlight(matchId);
            return {
              ok: true,
              idempotent_replay: true,
              match_id: matchId,
              request_id: requestId,
              status: infRow.status,
              actual_credits: Number(infRow.actual_credits ?? 0),
              pending_in_flight: pending,
              in_flight: formatInFlight(infRow),
              ledger_entry: formatLedgerEntry(getLedgerRowById(infRow.ledger_entry_id)),
              wallet: formatWallet(getWalletRaw(sessionRow.user_id)),
              session: formatSession(sessionRow, countEpochs(matchId), pending),
            };
          }
          return fail(
            409,
            'IDEMPOTENCY_PAYLOAD_CONFLICT',
            `In-flight request ${requestId} was already reconciled with different status/credits.`,
            ['Reuse identical (status, actualCredits) when retrying reconciliation.'],
            {
              match_id: matchId,
              request_id: requestId,
              existing_status: infRow.status,
              existing_actual_credits: Number(infRow.actual_credits ?? 0),
            }
          );
        }

        if (sessionRow.status !== 'active' && sessionRow.status !== 'revoked_pending_reconcile') {
          return fail(
            409,
            'SESSION_NOT_ACTIVE',
            `Cannot reconcile in-flight request on terminal session (${sessionRow.status}).`,
            ['Inspect session state via getSession(matchId).'],
            { match_id: matchId, session_status: sessionRow.status }
          );
        }

        const creditsToCharge = targetStatus === 'settled' ? actualCredits : actualCredits;
        const remainingHeld = Number(sessionRow.held_credits);
        if (creditsToCharge > remainingHeld) {
          return fail(
            409,
            'HOLD_CAP_EXCEEDED',
            `actualCredits (${creditsToCharge}) exceeds remaining held credits (${remainingHeld}).`,
            ['Cap actualCredits to <= remaining held credits.'],
            { match_id: matchId, request_id: requestId, remaining_held_credits: remainingHeld }
          );
        }

        let settleRow = null;
        let walletRow = getWalletRaw(sessionRow.user_id);
        if (creditsToCharge > 0) {
          if (!walletRow || Number(walletRow.held_credits) < creditsToCharge) {
            return fail(409, 'HELD_BALANCE_INSUFFICIENT', 'Wallet held balance insufficient for in-flight settlement.', [
              'Run auditConservation(userId) to inspect held balance state.',
            ], { match_id: matchId });
          }
          const upd = db
            .prepare(`
              UPDATE quota_wallets
              SET held_credits = held_credits - ?,
                  lifetime_spent = lifetime_spent + ?,
                  version = version + 1,
                  updated_at = CURRENT_TIMESTAMP
              WHERE user_id = ? AND held_credits >= ? AND version = ?
            `)
            .run(creditsToCharge, creditsToCharge, sessionRow.user_id, creditsToCharge, Number(walletRow.version));
          if (upd.changes !== 1) {
            return fail(409, 'WALLET_VERSION_CONFLICT', 'Wallet changed concurrently during in-flight reconciliation.', [
              'Retry reconcileInFlight with the same matchId and requestId (idempotent).',
            ]);
          }
          walletRow = getWalletRaw(sessionRow.user_id);
          settleRow = insertLedgerRow({
            id: `ldg_${crypto.randomUUID()}`,
            user_id: sessionRow.user_id,
            entry_type: 'settle',
            available_delta: 0,
            held_delta: -creditsToCharge,
            available_after: Number(walletRow.available_credits),
            held_after: Number(walletRow.held_credits),
            model_id: sessionRow.model_id,
            provider_mode: sessionRow.provider_mode,
            is_sandbox_demo: 0,
            idempotency_key: `v3_inflight_settle:${matchId}:${requestId}`,
            hold_ref_id: sessionRow.hold_ledger_id,
            hold_expires_at: null,
            note: 'v3_in_flight_reconcile_settle',
            metadata: {
              v3_match_id: matchId,
              request_id: requestId,
              in_flight_status: targetStatus,
              fencing_epoch: Number(sessionRow.fencing_epoch ?? 1),
            },
          });

          db.prepare(`
            UPDATE pve_v3_sessions
            SET held_credits = held_credits - ?,
                settled_credits = settled_credits + ?,
                updated_at_ms = ?,
                version = version + 1
            WHERE match_id = ? AND status IN ('active', 'revoked_pending_reconcile')
          `).run(creditsToCharge, creditsToCharge, nowMs, matchId);
        }

        db.prepare(`
          UPDATE pve_v3_in_flight
          SET status = ?,
              actual_credits = ?,
              ledger_entry_id = ?,
              reconciled_at_ms = ?
          WHERE match_id = ? AND request_id = ? AND status = 'pending'
        `).run(targetStatus, creditsToCharge, settleRow ? settleRow.id : null, nowMs, matchId, requestId);

        const pending = countPendingInFlight(matchId);
        const updatedSession = getSessionRaw(matchId);
        return {
          ok: true,
          idempotent_replay: false,
          match_id: matchId,
          request_id: requestId,
          status: targetStatus,
          actual_credits: creditsToCharge,
          pending_in_flight: pending,
          ready_for_unfreeze: updatedSession.status === 'revoked_pending_reconcile' && pending === 0,
          in_flight: formatInFlight(getInFlightRaw(matchId, requestId)),
          ledger_entry: formatLedgerEntry(settleRow),
          wallet: formatWallet(walletRow),
          session: formatSession(updatedSession, countEpochs(matchId), pending),
        };
      });
    }

    function getInFlightRequests(matchId) {
      assertOpen();
      const id = normalizeId(matchId, 128);
      if (!id) return [];
      const rows = db
        .prepare('SELECT * FROM pve_v3_in_flight WHERE match_id = ? ORDER BY created_at_ms ASC, id ASC')
        .all(id);
      return rows.map(formatInFlight);
    }

    function closeSessionWithRelease({ matchId, targetStatus, finalConsumedCredits = null, fencingEpoch = null, faultCode = null, reason, idempotencyPrefix, nowMs }) {
      return runImmediateTx(() => {
        const sessionRow = getSessionRaw(matchId);
        if (!sessionRow) {
          return fail(404, 'SESSION_NOT_FOUND', `Session ${matchId} not found.`, [
            'Verify matchId exists via getSession(matchId).',
          ], { match_id: matchId });
        }

        const currentFencingEpoch = Number(sessionRow.fencing_epoch ?? 1);
        if (fencingEpoch !== null && fencingEpoch !== currentFencingEpoch) {
          return fail(
            409,
            'STALE_FENCING_EPOCH',
            `Stale fencing_epoch (${fencingEpoch}); current session fencing_epoch is ${currentFencingEpoch}.`,
            [
              'Abort stale worker settlement; this lease has already been revoked.',
              'Reconcile persisted in-flight requests and allow the reaper to release remaining balance.',
            ],
            {
              match_id: matchId,
              provided_fencing_epoch: fencingEpoch,
              current_fencing_epoch: currentFencingEpoch,
            }
          );
        }

        const pendingInFlight = countPendingInFlight(matchId);
        if (sessionRow.status !== 'active' && sessionRow.status !== 'revoked_pending_reconcile') {
          return {
            ok: true,
            idempotent_replay: true,
            match_id: matchId,
            user_id: sessionRow.user_id,
            status: sessionRow.status,
            fencing_epoch: currentFencingEpoch,
            ceiling_credits: Number(sessionRow.ceiling_credits),
            settled_credits: Number(sessionRow.settled_credits),
            refunded_credits: Number(sessionRow.refunded_credits),
            held_credits: Number(sessionRow.held_credits),
            fault_code: sessionRow.fault_code ?? null,
            close_reason: sessionRow.close_reason ?? null,
            final_settle_entry: null,
            refund_entry: formatLedgerEntry(getLedgerRowById(sessionRow.close_ledger_id)),
            wallet: formatWallet(getWalletRaw(sessionRow.user_id)),
            session: formatSession(sessionRow, countEpochs(matchId), pendingInFlight),
          };
        }

        if (pendingInFlight > 0) {
          return fail(
            409,
            'IN_FLIGHT_PENDING_RECONCILE',
            `Cannot unfreeze/close session ${matchId} while ${pendingInFlight} persisted in-flight request(s) remain unreconciled.`,
            [
              'Reconcile every pending request via reconcileInFlight({ matchId, requestId, actualCredits, status }) first.',
              'Run reapExpiredLeases() after pending_in_flight reaches 0 to release remaining held credits.',
            ],
            {
              match_id: matchId,
              pending_in_flight: pendingInFlight,
              held_credits: Number(sessionRow.held_credits),
              fencing_epoch: currentFencingEpoch,
            }
          );
        }

        const ceiling = Number(sessionRow.ceiling_credits);
        const alreadySettled = Number(sessionRow.settled_credits);
        const remainingHeld = Number(sessionRow.held_credits);
        let deltaSettle = 0;

        if (finalConsumedCredits !== null) {
          if (finalConsumedCredits > ceiling) {
            return fail(
              409,
              'HOLD_CAP_EXCEEDED',
              `finalConsumedCredits (${finalConsumedCredits}) exceeds session ceiling (${ceiling}).`,
              [
                'Set finalConsumedCredits <= ceiling_credits.',
                'Pass finalConsumedCredits: null to settle only already-committed epochs and refund the rest.',
              ],
              { match_id: matchId, ceiling_credits: ceiling, requested_credits: finalConsumedCredits }
            );
          }
          if (finalConsumedCredits < alreadySettled) {
            return fail(
              409,
              'BELOW_SETTLED_EPOCHS',
              `finalConsumedCredits (${finalConsumedCredits}) is below already-settled epochs (${alreadySettled}).`,
              [
                'Pass finalConsumedCredits >= settled_credits or null to keep committed epochs intact.',
              ],
              { match_id: matchId, already_settled: alreadySettled, requested_credits: finalConsumedCredits }
            );
          }
          deltaSettle = finalConsumedCredits - alreadySettled;
        }

        const refundAmount = remainingHeld - deltaSettle;
        let walletRow = getWalletRaw(sessionRow.user_id);
        let finalSettleRow = null;
        let refundRow = null;

        if (deltaSettle > 0) {
          const upd = db
            .prepare(`
              UPDATE quota_wallets
              SET held_credits = held_credits - ?,
                  lifetime_spent = lifetime_spent + ?,
                  version = version + 1,
                  updated_at = CURRENT_TIMESTAMP
              WHERE user_id = ? AND held_credits >= ? AND version = ?
            `)
            .run(deltaSettle, deltaSettle, sessionRow.user_id, deltaSettle, Number(walletRow.version));
          if (upd.changes !== 1) {
            return fail(409, 'WALLET_VERSION_CONFLICT', 'Wallet changed concurrently during final settle.', [
              'Retry settleMatch with the same matchId (idempotent).',
            ]);
          }
          walletRow = getWalletRaw(sessionRow.user_id);
          finalSettleRow = insertLedgerRow({
            id: `ldg_${crypto.randomUUID()}`,
            user_id: sessionRow.user_id,
            entry_type: 'settle',
            available_delta: 0,
            held_delta: -deltaSettle,
            available_after: Number(walletRow.available_credits),
            held_after: Number(walletRow.held_credits),
            model_id: sessionRow.model_id,
            provider_mode: sessionRow.provider_mode,
            is_sandbox_demo: 0,
            idempotency_key: `v3_final_settle:${matchId}`,
            hold_ref_id: sessionRow.hold_ledger_id,
            hold_expires_at: null,
            note: 'v3_final_match_settle',
            metadata: { v3_match_id: matchId, reason },
          });
        }

        if (refundAmount > 0) {
          const upd = db
            .prepare(`
              UPDATE quota_wallets
              SET held_credits = held_credits - ?,
                  available_credits = available_credits + ?,
                  version = version + 1,
                  updated_at = CURRENT_TIMESTAMP
              WHERE user_id = ? AND held_credits >= ? AND version = ?
            `)
            .run(refundAmount, refundAmount, sessionRow.user_id, refundAmount, Number(walletRow.version));
          if (upd.changes !== 1) {
            return fail(409, 'WALLET_VERSION_CONFLICT', 'Wallet changed concurrently during ceiling refund.', [
              'Retry the close call with the same matchId (idempotent).',
            ]);
          }
          walletRow = getWalletRaw(sessionRow.user_id);
          refundRow = insertLedgerRow({
            id: `ldg_${crypto.randomUUID()}`,
            user_id: sessionRow.user_id,
            entry_type: 'refund',
            available_delta: refundAmount,
            held_delta: -refundAmount,
            available_after: Number(walletRow.available_credits),
            held_after: Number(walletRow.held_credits),
            model_id: sessionRow.model_id,
            provider_mode: sessionRow.provider_mode,
            is_sandbox_demo: 0,
            idempotency_key: `${idempotencyPrefix}:${matchId}`,
            hold_ref_id: sessionRow.hold_ledger_id,
            hold_expires_at: null,
            note: reason,
            metadata: {
              v3_match_id: matchId,
              reason,
              ...(faultCode ? { fault_code: faultCode } : {}),
            },
          });
        }

        const nextSettled = alreadySettled + deltaSettle;
        const nextRefunded = Number(sessionRow.refunded_credits) + refundAmount;
        const closeLedgerId = refundRow ? refundRow.id : (finalSettleRow ? finalSettleRow.id : null);

        db.prepare(`
          UPDATE pve_v3_sessions
          SET status = ?,
              held_credits = 0,
              settled_credits = ?,
              refunded_credits = ?,
              close_ledger_id = ?,
              fault_code = ?,
              close_reason = ?,
              updated_at_ms = ?,
              closed_at_ms = ?,
              version = version + 1
          WHERE match_id = ? AND status IN ('active', 'revoked_pending_reconcile')
        `).run(
          targetStatus,
          nextSettled,
          nextRefunded,
          closeLedgerId,
          faultCode,
          reason,
          nowMs,
          nowMs,
          matchId
        );

        const leaseStatus = targetStatus === 'expired_reaped' ? 'expired_reaped' : 'released';
        db.prepare(`
          UPDATE pve_v3_leases
          SET status = ?,
              reaped_at_ms = ?
          WHERE match_id = ? AND status IN ('active', 'revoked_pending_reconcile')
        `).run(leaseStatus, targetStatus === 'expired_reaped' ? nowMs : null, matchId);

        const updatedSession = formatSession(getSessionRaw(matchId), countEpochs(matchId), 0);
        return {
          ok: true,
          idempotent_replay: false,
          match_id: matchId,
          user_id: sessionRow.user_id,
          status: targetStatus,
          fencing_epoch: currentFencingEpoch,
          ceiling_credits: ceiling,
          settled_credits: nextSettled,
          refunded_credits: nextRefunded,
          held_credits: 0,
          fault_code: faultCode,
          close_reason: reason,
          final_settle_entry: formatLedgerEntry(finalSettleRow),
          refund_entry: formatLedgerEntry(refundRow),
          wallet: formatWallet(walletRow),
          session: updatedSession,
        };
      });
    }

    function settleMatch(params = {}) {
      assertOpen();
      const matchId = normalizeId(params.matchId, 128);
      if (!matchId) {
        return fail(400, 'VALIDATION_ERROR', 'matchId is required.', ['Provide a valid matchId.']);
      }
      let finalConsumedCredits = null;
      if (params.finalConsumedCredits !== null && params.finalConsumedCredits !== undefined) {
        finalConsumedCredits = normalizeNonNegInt(params.finalConsumedCredits);
        if (finalConsumedCredits === null) {
          return fail(400, 'VALIDATION_ERROR', 'finalConsumedCredits must be null or a non-negative integer.', [
            'Pass null to settle committed epochs and refund the remainder, or a safe integer >= 0.',
          ]);
        }
      }
      const rawFencingEpoch = params.fencingEpoch ?? params.fencing_epoch;
      let fencingEpoch = null;
      if (rawFencingEpoch !== undefined && rawFencingEpoch !== null) {
        fencingEpoch = normalizePosInt(rawFencingEpoch);
        if (fencingEpoch === null) {
          return fail(400, 'VALIDATION_ERROR', 'fencingEpoch must be a positive integer when provided.', [
            'Pass the current positive integer fencing_epoch or omit it.',
          ]);
        }
      }
      const reason = scrubString(params.reason ?? 'completed', 80) || 'completed';
      const nowMs = normalizeNowMs(params.nowMs);
      return closeSessionWithRelease({
        matchId,
        targetStatus: 'settled',
        finalConsumedCredits,
        fencingEpoch,
        faultCode: null,
        reason,
        idempotencyPrefix: 'v3_close_refund',
        nowMs,
      });
    }

    function handleFault(params = {}) {
      assertOpen();
      const matchId = normalizeId(params.matchId, 128);
      if (!matchId) {
        return fail(400, 'VALIDATION_ERROR', 'matchId is required.', ['Provide a valid matchId.']);
      }
      const rawFencingEpoch = params.fencingEpoch ?? params.fencing_epoch;
      let fencingEpoch = null;
      if (rawFencingEpoch !== undefined && rawFencingEpoch !== null) {
        fencingEpoch = normalizePosInt(rawFencingEpoch);
        if (fencingEpoch === null) {
          return fail(400, 'VALIDATION_ERROR', 'fencingEpoch must be a positive integer when provided.', [
            'Pass the current positive integer fencing_epoch or omit it.',
          ]);
        }
      }
      const faultCode = scrubString(params.faultCode ?? 'upstream_429', 64) || 'upstream_429';
      const retryable = Boolean(params.retryable);
      const nowMs = normalizeNowMs(params.nowMs);
      const reason = retryable ? 'fault_retryable_released' : 'fault_released';
      const result = closeSessionWithRelease({
        matchId,
        targetStatus: 'faulted',
        finalConsumedCredits: null,
        fencingEpoch,
        faultCode,
        reason,
        idempotencyPrefix: 'v3_fault_refund',
        nowMs,
      });
      if (!result.ok) return result;
      return {
        ...result,
        retryable,
        solutions: [
          'Unconsumed credits were refunded cleanly; committed epochs remain intact.',
          'Retry with a new matchId once upstream recovers.',
          'Fall back to L0 public-seed ghost mode ($0) or BYOK while rate-limited.',
        ],
      };
    }

    function reapExpiredLeases(params = {}) {
      assertOpen();
      const nowMs = normalizeNowMs(params.nowMs);
      const rawLimit = params.limit === undefined ? 200 : Number(params.limit);
      const limit = Number.isInteger(rawLimit) ? Math.max(1, Math.min(1000, rawLimit)) : 200;

      return runImmediateTx(() => {
        const expired = db
          .prepare(`
            SELECT * FROM pve_v3_sessions
            WHERE (status = 'active' AND lease_expires_at <= ?)
               OR status = 'revoked_pending_reconcile'
            ORDER BY lease_expires_at ASC
            LIMIT ?
          `)
          .all(nowMs, limit);

        const matchIds = [];
        const revokedMatchIds = [];
        const pendingReconcileMatchIds = [];
        let releasedCredits = 0;

        for (const s of expired) {
          const currentFencingEpoch = Number(s.fencing_epoch ?? 1);
          const nextFencingEpoch = s.status === 'active' ? currentFencingEpoch + 1 : currentFencingEpoch;
          const pendingInFlight = countPendingInFlight(s.match_id);

          if (pendingInFlight > 0) {
            if (s.status === 'active') {
              db.prepare(`
                UPDATE pve_v3_sessions
                SET status = 'revoked_pending_reconcile',
                    fencing_epoch = ?,
                    updated_at_ms = ?,
                    version = version + 1
                WHERE match_id = ? AND status = 'active'
              `).run(nextFencingEpoch, nowMs, s.match_id);

              db.prepare(`
                UPDATE pve_v3_leases
                SET status = 'revoked_pending_reconcile',
                    fencing_epoch = ?
                WHERE match_id = ? AND status = 'active'
              `).run(nextFencingEpoch, s.match_id);

              revokedMatchIds.push(s.match_id);
            }
            pendingReconcileMatchIds.push(s.match_id);
            continue;
          }

          // pending_in_flight === 0: safe to settle/unfreeze remaining held balance now
          const remaining = Number(s.held_credits);
          let closeLedgerId = null;
          if (remaining > 0) {
            const walletRow = getWalletRaw(s.user_id);
            if (!walletRow || Number(walletRow.held_credits) < remaining) {
              continue;
            }
            const upd = db
              .prepare(`
                UPDATE quota_wallets
                SET held_credits = held_credits - ?,
                    available_credits = available_credits + ?,
                    version = version + 1,
                    updated_at = CURRENT_TIMESTAMP
                WHERE user_id = ? AND held_credits >= ? AND version = ?
              `)
              .run(remaining, remaining, s.user_id, remaining, Number(walletRow.version));
            if (upd.changes !== 1) continue;
            const updatedWallet = getWalletRaw(s.user_id);
            const refundRow = insertLedgerRow({
              id: `ldg_${crypto.randomUUID()}`,
              user_id: s.user_id,
              entry_type: 'refund',
              available_delta: remaining,
              held_delta: -remaining,
              available_after: Number(updatedWallet.available_credits),
              held_after: Number(updatedWallet.held_credits),
              model_id: s.model_id,
              provider_mode: s.provider_mode,
              is_sandbox_demo: 0,
              idempotency_key: `v3_reap_refund:${s.match_id}`,
              hold_ref_id: s.hold_ledger_id,
              hold_expires_at: null,
              note: 'lease_expired_reaped',
              metadata: {
                v3_match_id: s.match_id,
                reason: 'lease_expired_reaped',
                fencing_epoch: nextFencingEpoch,
                lease_expires_at_ms: Number(s.lease_expires_at),
                reaped_at_ms: nowMs,
              },
            });
            closeLedgerId = refundRow.id;
            releasedCredits += remaining;
          }

          db.prepare(`
            UPDATE pve_v3_sessions
            SET status = 'expired_reaped',
                fencing_epoch = ?,
                held_credits = 0,
                refunded_credits = refunded_credits + ?,
                close_ledger_id = ?,
                close_reason = 'lease_expired_reaped',
                updated_at_ms = ?,
                closed_at_ms = ?,
                version = version + 1
            WHERE match_id = ? AND status IN ('active', 'revoked_pending_reconcile')
          `).run(nextFencingEpoch, remaining, closeLedgerId, nowMs, nowMs, s.match_id);

          db.prepare(`
            UPDATE pve_v3_leases
            SET status = 'expired_reaped',
                fencing_epoch = ?,
                reaped_at_ms = ?
            WHERE match_id = ? AND status IN ('active', 'revoked_pending_reconcile')
          `).run(nextFencingEpoch, nowMs, s.match_id);

          matchIds.push(s.match_id);
        }

        return {
          ok: true,
          reaped_count: matchIds.length,
          released_credits: releasedCredits,
          match_ids: matchIds,
          revoked_pending_reconcile_count: pendingReconcileMatchIds.length,
          revoked_match_ids: revokedMatchIds,
          pending_reconcile_match_ids: pendingReconcileMatchIds,
          now_ms: nowMs,
        };
      });
    }

    function getWallet(userId) {
      assertOpen();
      const id = normalizeId(userId, 128);
      if (!id) return null;
      return formatWallet(getWalletRaw(id));
    }

    function getSession(matchId) {
      assertOpen();
      const id = normalizeId(matchId, 128);
      if (!id) return null;
      const row = getSessionRaw(id);
      return row ? formatSession(row, countEpochs(id), countPendingInFlight(id)) : null;
    }

    function getLedgerEntries(userId, opts = {}) {
      assertOpen();
      const id = normalizeId(userId, 128);
      if (!id) return [];
      const limit = Number.isInteger(opts.limit) ? Math.max(1, Math.min(1000, opts.limit)) : 100;
      const offset = Number.isInteger(opts.offset) && opts.offset >= 0 ? opts.offset : 0;
      const rows = db
        .prepare('SELECT * FROM quota_ledger WHERE user_id = ? ORDER BY rowid ASC')
        .all(id);
      const formatted = rows
        .map(formatLedgerEntry)
        .filter((e) => (!opts.entryType || e.entry_type === opts.entryType))
        .filter((e) => (!opts.matchId || e.v3_match_id === opts.matchId || e.match_id === opts.matchId));
      return formatted.slice(offset, offset + limit);
    }

    function auditConservation(userId) {
      assertOpen();
      const nowMs = Date.now();
      if (userId !== undefined && userId !== null && String(userId).trim() !== '') {
        const id = normalizeId(userId, 128);
        const wallet = getWalletRaw(id);
        const ledgerRows = db.prepare('SELECT * FROM quota_ledger WHERE user_id = ?').all(id);
        const sessions = db.prepare('SELECT * FROM pve_v3_sessions WHERE user_id = ?').all(id);
        return computeUserConservation({ userId: id, wallet, ledgerRows, sessions, nowMs });
      }

      const allWallets = db.prepare('SELECT * FROM quota_wallets ORDER BY user_id ASC').all();
      const users = allWallets.map((w) => {
        const ledgerRows = db.prepare('SELECT * FROM quota_ledger WHERE user_id = ?').all(w.user_id);
        const sessions = db.prepare('SELECT * FROM pve_v3_sessions WHERE user_id = ?').all(w.user_id);
        return computeUserConservation({ userId: w.user_id, wallet: w, ledgerRows, sessions, nowMs });
      });

      const totals = users.reduce(
        (acc, u) => ({
          total_available_credits: acc.total_available_credits + u.available_credits,
          total_held_credits: acc.total_held_credits + u.held_credits,
          sum_grants: acc.sum_grants + u.sum_grants,
          sum_settled_or_debit: acc.sum_settled_or_debit + u.sum_settled_or_debit,
          sum_open_holds: acc.sum_open_holds + u.sum_open_holds,
          orphan_holds: acc.orphan_holds + u.orphan_holds,
          over_released_holds: acc.over_released_holds + u.over_released_holds,
          expired_active_sessions: acc.expired_active_sessions + u.expired_active_sessions,
          balance_diff: acc.balance_diff + u.balance_diff,
          hold_diff: acc.hold_diff + u.hold_diff,
        }),
        {
          total_available_credits: 0,
          total_held_credits: 0,
          sum_grants: 0,
          sum_settled_or_debit: 0,
          sum_open_holds: 0,
          orphan_holds: 0,
          over_released_holds: 0,
          expired_active_sessions: 0,
          balance_diff: 0,
          hold_diff: 0,
        }
      );

      const totalDiff = totals.balance_diff + totals.hold_diff;
      const denom = Math.max(1, Math.abs(totals.sum_grants));
      const ledgerErrorPct = totalDiff === 0 ? 0 : Number(((totalDiff / denom) * 100).toFixed(6));
      const ok = users.every((u) => u.ok);

      return {
        ok,
        checked_users: users.length,
        ...totals,
        ledger_error_pct: ledgerErrorPct,
        users,
      };
    }

    function close() {
      if (closed) return;
      closed = true;
      if (ownsDb) {
        db.close();
      }
    }

    return {
      storage: 'sqlite',
      ensureUserWallet,
      holdCeiling,
      commitEpoch,
      renewLease,
      registerInFlight,
      reconcileInFlight,
      getInFlightRequests,
      settleMatch,
      handleFault,
      reapExpiredLeases,
      getWallet,
      getSession,
      getLedgerEntries,
      auditConservation,
      close,
    };
  }

  // =========================================================================
  // Pure Atomic JSON Adapter (memory or fsync+rename file store)
  // =========================================================================
  const jsonPath = options.jsonPath ?? (options.dbPath && options.dbPath !== ':memory:' ? options.dbPath : null);
  const lockPath = jsonPath ? `${jsonPath}.lock` : null;
  let memoryState = null;

  if (jsonPath) {
    fs.mkdirSync(path.dirname(path.resolve(jsonPath)), { recursive: true });
    if (!fs.existsSync(jsonPath)) {
      writeJsonAtomic(jsonPath, emptyJsonState());
    }
  } else {
    memoryState = emptyJsonState();
  }

  function writeJsonAtomic(targetPath, data) {
    jsonTmpSeq += 1;
    const tmpPath = `${targetPath}.tmp.${process.pid}.${jsonTmpSeq}.${crypto.randomBytes(4).toString('hex')}`;
    const payload = JSON.stringify(data, null, 2);
    const fd = fs.openSync(tmpPath, 'w', 0o600);
    try {
      fs.writeFileSync(fd, payload, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, targetPath);
  }

  function readJsonState() {
    if (!jsonPath) return memoryState;
    const raw = fs.readFileSync(jsonPath, 'utf8');
    const parsed = JSON.parse(raw);
    const sessions = parsed.sessions || {};
    for (const s of Object.values(sessions)) {
      if (s && s.fencing_epoch === undefined) s.fencing_epoch = 1;
    }
    const leases = parsed.leases || {};
    for (const l of Object.values(leases)) {
      if (l && l.fencing_epoch === undefined) l.fencing_epoch = 1;
    }
    return {
      schema: 'motionarena.epoch_ledger_json.v2',
      users: parsed.users || {},
      wallets: parsed.wallets || {},
      ledger: Array.isArray(parsed.ledger) ? parsed.ledger : [],
      sessions,
      watermarks: parsed.watermarks || {},
      leases,
      in_flight: parsed.in_flight || {},
    };
  }

  function withJsonLock(write, fn) {
    if (!jsonPath) {
      if (!write) return fn(memoryState);
      const draft = deepClone(memoryState);
      const result = fn(draft);
      if (!(result && typeof result === 'object' && result.ok === false)) {
        memoryState = draft;
      }
      return result;
    }
    const deadline = Date.now() + 5000;
    let acquired = false;
    while (!acquired) {
      try {
        const fd = fs.openSync(lockPath, 'wx', 0o600);
        fs.writeFileSync(fd, `${process.pid}:${Date.now()}`, 'utf8');
        fs.closeSync(fd);
        acquired = true;
      } catch (err) {
        if (err?.code !== 'EEXIST') throw err;
        try {
          const stat = fs.statSync(lockPath);
          if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
            fs.unlinkSync(lockPath);
            continue;
          }
        } catch {
          continue;
        }
        if (Date.now() > deadline) {
          throw new Error('Timed out waiting for JSON ledger lock');
        }
        sleepSync(5 + crypto.randomInt(0, 8));
      }
    }
    try {
      const state = readJsonState();
      const result = fn(state);
      if (write && !(result && typeof result === 'object' && result.ok === false)) {
        writeJsonAtomic(jsonPath, state);
      }
      return result;
    } finally {
      try { fs.unlinkSync(lockPath); } catch { /* ignore */ }
    }
  }

  function pushJsonLedger(state, entry) {
    if (state.ledger.some((r) => r.idempotency_key === entry.idempotency_key)) {
      throw new Error(`Duplicate idempotency_key: ${entry.idempotency_key}`);
    }
    validateLedgerCheck(entry);
    const stored = {
      id: entry.id,
      user_id: entry.user_id,
      match_id: null,
      turn_id: null,
      entry_type: entry.entry_type,
      available_delta: entry.available_delta,
      held_delta: entry.held_delta,
      available_after: entry.available_after,
      held_after: entry.held_after,
      model_id: entry.model_id ?? null,
      provider_mode: entry.provider_mode,
      is_sandbox_demo: entry.is_sandbox_demo ? 1 : 0,
      idempotency_key: entry.idempotency_key,
      hold_ref_id: entry.hold_ref_id ?? null,
      hold_expires_at: entry.hold_expires_at ?? null,
      note: scrubString(entry.note ?? '', 256),
      metadata_json: JSON.stringify(scrubValue(entry.metadata ?? {})),
      created_at: toSqlTimestamp(Date.now()),
    };
    state.ledger.push(stored);
    return stored;
  }

  function findLedgerById(state, id) {
    if (!id) return null;
    return state.ledger.find((r) => r.id === id) || null;
  }

  function findLedgerByKey(state, key) {
    if (!key) return null;
    return state.ledger.find((r) => r.idempotency_key === key) || null;
  }

  function countJsonEpochs(state, matchId) {
    let cnt = 0;
    for (const w of Object.values(state.watermarks)) {
      if (w.match_id === matchId) cnt += 1;
    }
    return cnt;
  }

  function jsonInFlightKey(matchId, requestId) {
    return `${matchId}:${requestId}`;
  }

  function countJsonPendingInFlight(state, matchId) {
    let cnt = 0;
    for (const inf of Object.values(state.in_flight || {})) {
      if (inf.match_id === matchId && inf.status === 'pending') cnt += 1;
    }
    return cnt;
  }

  function ensureUserWallet(params = {}) {
    assertOpen();
    const userId = normalizeId(params.userId, 128);
    if (!userId) {
      return fail(400, 'VALIDATION_ERROR', 'userId is required.', [
        'Provide a non-empty string userId (max 128 chars).',
      ]);
    }
    const planTier = params.planTier ?? 'free';
    if (!VALID_PLAN_TIERS.has(planTier)) {
      return fail(400, 'VALIDATION_ERROR', `Invalid planTier: ${scrubString(planTier, 32)}.`, [
        'Use one of: free, starter, pro, arena_pass, enterprise.',
      ]);
    }
    const starterCredits =
      params.starterCredits === undefined
        ? defaultStarterCredits
        : normalizeNonNegInt(params.starterCredits);
    if (starterCredits === null) {
      return fail(400, 'VALIDATION_ERROR', 'starterCredits must be a non-negative integer.', [
        'Pass a safe integer >= 0 for starterCredits.',
      ]);
    }
    const isSandboxDemo = params.isSandboxDemo ? 1 : 0;
    const baseUsername = sanitizeUsername(params.username, userId);
    const displayName = sanitizeDisplayName(params.displayName, baseUsername);

    return withJsonLock(true, (state) => {
      if (!state.users[userId]) {
        const taken = new Set(Object.values(state.users).map((u) => u.username));
        let chosen = baseUsername;
        for (let attempt = 0; attempt < 20 && taken.has(chosen); attempt += 1) {
          chosen = uniquifyUsername(baseUsername, userId, attempt + 1);
        }
        state.users[userId] = {
          id: userId,
          username: chosen,
          display_name: displayName,
          role: 'player',
          status: 'active',
          created_at: toSqlTimestamp(Date.now()),
        };
      }
      const starterKey = `starter:${userId}`;
      if (state.wallets[userId]) {
        return {
          ok: true,
          created: false,
          idempotent_replay: true,
          wallet: formatWallet(state.wallets[userId]),
          grant_entry: formatLedgerEntry(findLedgerByKey(state, starterKey)),
        };
      }
      const wallet = {
        user_id: userId,
        plan_tier: planTier,
        available_credits: starterCredits,
        held_credits: 0,
        lifetime_granted: starterCredits,
        lifetime_spent: 0,
        daily_free_refill_quota: DEFAULT_DAILY_REFILL_QUOTA,
        last_daily_refill_date: null,
        version: 1,
        updated_at: toSqlTimestamp(Date.now()),
      };
      state.wallets[userId] = wallet;
      let grantRow = null;
      if (starterCredits > 0) {
        grantRow = findLedgerByKey(state, starterKey) || pushJsonLedger(state, {
          id: `ldg_${crypto.randomUUID()}`,
          user_id: userId,
          entry_type: 'starter_grant',
          available_delta: starterCredits,
          held_delta: 0,
          available_after: starterCredits,
          held_after: 0,
          model_id: null,
          provider_mode: 'system',
          is_sandbox_demo: isSandboxDemo,
          idempotency_key: starterKey,
          hold_ref_id: null,
          hold_expires_at: null,
          note: 'starter_wallet_grant',
          metadata: { source: 'ensure_user_wallet', plan_tier: planTier },
        });
      }
      return {
        ok: true,
        created: true,
        idempotent_replay: false,
        wallet: formatWallet(wallet),
        grant_entry: formatLedgerEntry(grantRow),
      };
    });
  }

  function holdCeiling(params = {}) {
    assertOpen();
    const userId = normalizeId(params.userId, 128);
    const matchId = normalizeId(params.matchId, 128);
    const gameId = normalizeId(params.gameId ?? 'pve_gomoku', 96);
    const modelId = normalizeId(params.modelId ?? 'Qwen4-35B', 128);
    const providerMode = params.providerMode ?? 'official';
    const ceilingCredits = normalizeNonNegInt(params.ceilingCredits);
    const maxSteps = normalizePosInt(params.maxSteps ?? DEFAULT_MAX_STEPS);
    const epochSteps = normalizePosInt(params.epochSteps ?? DEFAULT_EPOCH_STEPS);
    const ttlMs = normalizePosInt(params.ttlMs ?? defaultLeaseTtlMs);
    const nowMs = normalizeNowMs(params.nowMs);

    if (!userId || !matchId || !gameId || !modelId) {
      return fail(400, 'VALIDATION_ERROR', 'userId, matchId, gameId, and modelId are required.', [
        'Provide valid non-empty identifiers for userId, matchId, gameId, and modelId.',
      ]);
    }
    if (!VALID_PROVIDER_MODES.has(providerMode)) {
      return fail(400, 'VALIDATION_ERROR', 'providerMode must be "official" or "byok".', [
        'Pass providerMode: "official" or "byok".',
      ]);
    }
    if (ceilingCredits === null || !maxSteps || !epochSteps || !ttlMs) {
      return fail(400, 'VALIDATION_ERROR', 'Invalid ceilingCredits, maxSteps, epochSteps, or ttlMs.', [
        'Ensure ceilingCredits >= 0 and maxSteps, epochSteps, ttlMs >= 1.',
      ]);
    }
    if (providerMode === 'byok' && ceilingCredits !== 0) {
      return fail(400, 'BYOK_MUST_BE_ZERO_CREDITS', 'BYOK sessions cannot hold platform credits.', [
        'Set ceilingCredits: 0 when providerMode is "byok".',
        'Switch providerMode to "official" to reserve managed platform quota.',
      ]);
    }

    return withJsonLock(true, (state) => {
      const existing = state.sessions[matchId];
      if (existing) {
        if (
          existing.user_id === userId &&
          existing.ceiling_credits === ceilingCredits &&
          existing.provider_mode === providerMode
        ) {
          return {
            ok: true,
            idempotent_replay: true,
            fencing_epoch: Number(existing.fencing_epoch ?? 1),
            session: formatSession(existing, countJsonEpochs(state, matchId), countJsonPendingInFlight(state, matchId)),
            hold_entry: formatLedgerEntry(findLedgerById(state, existing.hold_ledger_id)),
            wallet: formatWallet(state.wallets[userId]),
          };
        }
        return fail(409, 'MATCH_ID_CONFLICT', `Match ID ${matchId} already exists with different parameters.`, [
          'Generate a fresh unique matchId for a new session.',
          'Query getSession(matchId) to inspect the existing session.',
        ], { match_id: matchId });
      }
      const wallet = state.wallets[userId];
      if (!wallet) {
        return fail(404, 'WALLET_NOT_FOUND', 'User wallet does not exist yet.', [
          'Call ensureUserWallet({ userId }) first.',
          'Start a free L0 public-seed ghost trial requiring zero wallet credits.',
        ], { user_id: userId });
      }
      if (ceilingCredits > wallet.available_credits) {
        return fail(
          402,
          'INSUFFICIENT_CREDITS',
          `Insufficient available credits for session ceiling hold (${ceilingCredits} required, ${wallet.available_credits} available).`,
          [
            'Top up or grant additional credits to cover the session ceiling.',
            'Play L0 public-seed ghost mode ($0 credits).',
            'Switch to Track 2 BYOK or select a lower-cost model.',
          ],
          {
            user_id: userId,
            match_id: matchId,
            required_credits: ceilingCredits,
            available_credits: wallet.available_credits,
            held_credits: wallet.held_credits,
            shortfall_credits: ceilingCredits - wallet.available_credits,
          }
        );
      }

      const leaseExpiresAt = nowMs + ttlMs;
      let holdRow = null;
      if (ceilingCredits > 0) {
        wallet.available_credits -= ceilingCredits;
        wallet.held_credits += ceilingCredits;
        wallet.version += 1;
        wallet.updated_at = toSqlTimestamp(nowMs);
        holdRow = pushJsonLedger(state, {
          id: `ldg_${crypto.randomUUID()}`,
          user_id: userId,
          entry_type: 'hold',
          available_delta: -ceilingCredits,
          held_delta: ceilingCredits,
          available_after: wallet.available_credits,
          held_after: wallet.held_credits,
          model_id: modelId,
          provider_mode: providerMode,
          is_sandbox_demo: 0,
          idempotency_key: `v3_hold:${matchId}`,
          hold_ref_id: null,
          hold_expires_at: toSqlTimestamp(leaseExpiresAt),
          note: 'v3_session_ceiling_hold',
          metadata: {
            v3_match_id: matchId,
            game_id: gameId,
            ceiling_credits: ceilingCredits,
            max_steps: maxSteps,
            epoch_steps: epochSteps,
            lease_expires_at_ms: leaseExpiresAt,
          },
        });
      }

      const session = {
        match_id: matchId,
        user_id: userId,
        game_id: gameId,
        model_id: modelId,
        provider_mode: providerMode,
        status: 'active',
        ceiling_credits: ceilingCredits,
        held_credits: ceilingCredits,
        settled_credits: 0,
        refunded_credits: 0,
        hold_ledger_id: holdRow ? holdRow.id : null,
        close_ledger_id: null,
        max_steps: maxSteps,
        epoch_steps: epochSteps,
        last_epoch_seq: -1,
        total_steps: 0,
        fencing_epoch: 1,
        ttl_ms: ttlMs,
        lease_expires_at: leaseExpiresAt,
        fault_code: null,
        close_reason: null,
        created_at_ms: nowMs,
        updated_at_ms: nowMs,
        closed_at_ms: null,
        version: 1,
      };
      state.sessions[matchId] = session;
      state.leases[matchId] = {
        match_id: matchId,
        user_id: userId,
        status: 'active',
        fencing_epoch: 1,
        ttl_ms: ttlMs,
        lease_expires_at: leaseExpiresAt,
        last_renewed_at_ms: nowMs,
        reaped_at_ms: null,
        created_at_ms: nowMs,
      };

      return {
        ok: true,
        idempotent_replay: false,
        fencing_epoch: 1,
        session: formatSession(session, 0, 0),
        hold_entry: formatLedgerEntry(holdRow),
        wallet: formatWallet(wallet),
      };
    });
  }

  function commitEpoch(params = {}) {
    assertOpen();
    const matchId = normalizeId(params.matchId, 128);
    const epochSeq = normalizeNonNegInt(params.epochSeq);
    const stepCount = normalizeNonNegInt(params.stepCount ?? 0);
    const creditsToSettle = normalizeNonNegInt(params.creditsToSettle ?? 0);
    const durationMsRaw = Number(params.durationMs ?? 0);
    const durationMs = Number.isFinite(durationMsRaw) && durationMsRaw >= 0 ? Math.floor(durationMsRaw) : null;
    const ttlOverride = params.ttlMs === undefined || params.ttlMs === null ? null : normalizePosInt(params.ttlMs);
    const rawFencingEpoch = params.fencingEpoch ?? params.fencing_epoch;
    const hasFencingEpoch = rawFencingEpoch !== undefined && rawFencingEpoch !== null;
    const fencingEpoch = hasFencingEpoch ? normalizePosInt(rawFencingEpoch) : null;
    const nowMs = normalizeNowMs(params.nowMs);
    const rawMeta = params.meta !== undefined ? params.meta : params.metadata;
    const cleanMeta = scrubValue(rawMeta ?? {});
    const reason = scrubString(params.reason ?? cleanMeta?.reason ?? '', 128);

    if (!matchId || epochSeq === null || stepCount === null || creditsToSettle === null || durationMs === null) {
      return fail(400, 'VALIDATION_ERROR', 'Invalid commitEpoch parameters.', [
        'Provide matchId, epochSeq >= 0, stepCount >= 0, creditsToSettle >= 0, and durationMs >= 0.',
      ]);
    }
    if (params.ttlMs !== undefined && params.ttlMs !== null && !ttlOverride) {
      return fail(400, 'VALIDATION_ERROR', 'ttlMs must be a positive integer when provided.', [
        'Omit ttlMs to reuse session TTL or pass a positive integer.',
      ]);
    }
    if (hasFencingEpoch && fencingEpoch === null) {
      return fail(400, 'VALIDATION_ERROR', 'fencingEpoch must be a positive integer when provided.', [
        'Pass the positive integer fencing_epoch issued by holdCeiling or omit it.',
      ]);
    }

    const idempotencyKey = `${matchId}:${epochSeq}`;
    const payloadDigest = computeEpochPayloadDigest({
      matchId,
      epochSeq,
      creditsToSettle,
      stepCount,
      reason,
      meta: cleanMeta,
    });

    return withJsonLock(true, (state) => {
      const session = state.sessions[matchId];
      if (hasFencingEpoch && session) {
        const currentFencingEpoch = Number(session.fencing_epoch ?? 1);
        if (fencingEpoch < currentFencingEpoch || fencingEpoch !== currentFencingEpoch) {
          return fail(
            409,
            'STALE_FENCING_EPOCH',
            `Stale fencing_epoch (${fencingEpoch}); current session fencing_epoch is ${currentFencingEpoch}.`,
            [
              'Abort stale worker writeback; this lease has been fenced/revoked.',
              'Reconcile any persisted in-flight requests via reconcileInFlight() instead of committing epochs.',
            ],
            {
              match_id: matchId,
              epoch_seq: epochSeq,
              provided_fencing_epoch: fencingEpoch,
              current_fencing_epoch: currentFencingEpoch,
            }
          );
        }
      }

      const cached = state.watermarks[idempotencyKey];
      if (cached) {
        const storedMeta = cached.meta ?? {};
        const storedDigest =
          cached.payload_digest && String(cached.payload_digest).length > 0
            ? String(cached.payload_digest)
            : computeEpochPayloadDigest({
                matchId: cached.match_id,
                epochSeq: Number(cached.epoch_seq),
                creditsToSettle: Number(cached.credits_settled),
                stepCount: Number(cached.step_count),
                reason: storedMeta?.reason ?? '',
                meta: storedMeta,
              });
        if (storedDigest !== payloadDigest) {
          return fail(
            409,
            'IDEMPOTENCY_PAYLOAD_CONFLICT',
            `Idempotency key ${idempotencyKey} was already committed with a different payload digest.`,
            [
              'Retry with the exact original (creditsToSettle, stepCount, meta/reason) payload for idempotent replay.',
              'Use a strictly greater epochSeq (> last_epoch_seq) for new settlement deltas.',
            ],
            {
              match_id: matchId,
              epoch_seq: epochSeq,
              idempotency_key: idempotencyKey,
              expected_payload_digest: storedDigest,
              received_payload_digest: payloadDigest,
            }
          );
        }
        return {
          ...deepClone(cached.receipt),
          ok: true,
          idempotent_replay: true,
          duplicate_ignored: true,
          extra_charged_credits: 0,
          payload_digest: storedDigest,
        };
      }

      if (!session) {
        return fail(404, 'SESSION_NOT_FOUND', `Session ${matchId} not found.`, [
          'Call holdCeiling before committing epochs.',
        ], { match_id: matchId });
      }
      if (session.status === 'revoked_pending_reconcile') {
        return fail(
          409,
          'STALE_FENCING_EPOCH',
          `Session ${matchId} lease was revoked (fencing_epoch=${Number(session.fencing_epoch ?? 1)}) pending in-flight reconciliation.`,
          [
            'Do not commit new epochs after lease revocation.',
            'Reconcile persisted in-flight requests via reconcileInFlight() and run reapExpiredLeases().',
          ],
          {
            match_id: matchId,
            session_status: session.status,
            current_fencing_epoch: Number(session.fencing_epoch ?? 1),
          }
        );
      }
      if (session.status !== 'active') {
        return fail(409, 'SESSION_NOT_ACTIVE', `Session ${matchId} is already closed (${session.status}).`, [
          'Start a new session via holdCeiling if play continues.',
        ], { match_id: matchId, session_status: session.status });
      }
      if (session.lease_expires_at <= nowMs) {
        return fail(409, 'LEASE_EXPIRED', `Session ${matchId} lease has expired.`, [
          'Run reapExpiredLeases() and start a new session via holdCeiling.',
        ], { match_id: matchId, lease_expires_at: session.lease_expires_at, now_ms: nowMs });
      }
      const lastEpochSeq = Number(session.last_epoch_seq);
      if (epochSeq <= lastEpochSeq) {
        return fail(
          409,
          'NON_MONOTONIC_EPOCH_SEQ',
          `epoch_seq (${epochSeq}) must strictly increase past last_epoch_seq (${lastEpochSeq}).`,
          [
            `Submit a new epoch with epochSeq > ${lastEpochSeq}.`,
            'To replay an already committed epoch, reuse the exact committed epochSeq and identical payload.',
          ],
          {
            match_id: matchId,
            epoch_seq: epochSeq,
            last_epoch_seq: lastEpochSeq,
          }
        );
      }
      if (creditsToSettle > session.held_credits) {
        return fail(
          409,
          'HOLD_CAP_EXCEEDED',
          `Cannot settle ${creditsToSettle} credits; only ${session.held_credits} remain held in ceiling.`,
          [
            'Cap epoch settlement to <= remaining_held_credits.',
            'Call settleMatch() and open a fresh session with a higher ceiling.',
          ],
          {
            match_id: matchId,
            epoch_seq: epochSeq,
            requested_credits: creditsToSettle,
            remaining_held_credits: session.held_credits,
            ceiling_credits: session.ceiling_credits,
          }
        );
      }

      const wallet = state.wallets[session.user_id];
      const currentFencingEpoch = Number(session.fencing_epoch ?? 1);
      let settleRow = null;
      if (creditsToSettle > 0) {
        if (!wallet || wallet.held_credits < creditsToSettle) {
          return fail(409, 'HELD_BALANCE_INSUFFICIENT', 'Wallet held balance is insufficient.', [
            'Run auditConservation(userId) and handleFault({ matchId }).',
          ], { match_id: matchId });
        }
        wallet.held_credits -= creditsToSettle;
        wallet.lifetime_spent += creditsToSettle;
        wallet.version += 1;
        wallet.updated_at = toSqlTimestamp(nowMs);
        settleRow = pushJsonLedger(state, {
          id: `ldg_${crypto.randomUUID()}`,
          user_id: session.user_id,
          entry_type: 'settle',
          available_delta: 0,
          held_delta: -creditsToSettle,
          available_after: wallet.available_credits,
          held_after: wallet.held_credits,
          model_id: session.model_id,
          provider_mode: session.provider_mode,
          is_sandbox_demo: 0,
          idempotency_key: idempotencyKey,
          hold_ref_id: session.hold_ledger_id,
          hold_expires_at: null,
          note: reason || 'v3_epoch_settle',
          metadata: {
            ...(typeof cleanMeta === 'object' && cleanMeta ? cleanMeta : {}),
            v3_match_id: matchId,
            epoch_seq: epochSeq,
            step_count: stepCount,
            duration_ms: durationMs,
            payload_digest: payloadDigest,
            fencing_epoch: currentFencingEpoch,
          },
        });
      }

      const effectiveTtlMs = ttlOverride ?? session.ttl_ms;
      session.held_credits -= creditsToSettle;
      session.settled_credits += creditsToSettle;
      session.total_steps += stepCount;
      session.last_epoch_seq = epochSeq;
      session.ttl_ms = effectiveTtlMs;
      session.lease_expires_at = nowMs + effectiveTtlMs;
      session.updated_at_ms = nowMs;
      session.version += 1;
      if (state.leases[matchId]) {
        state.leases[matchId].ttl_ms = effectiveTtlMs;
        state.leases[matchId].lease_expires_at = session.lease_expires_at;
        state.leases[matchId].last_renewed_at_ms = nowMs;
      }

      const nextEpochCount = countJsonEpochs(state, matchId) + 1;
      const pendingInFlight = countJsonPendingInFlight(state, matchId);
      const receipt = {
        ok: true,
        idempotent_replay: false,
        duplicate_ignored: false,
        extra_charged_credits: creditsToSettle,
        idempotency_key: idempotencyKey,
        payload_digest: payloadDigest,
        fencing_epoch: currentFencingEpoch,
        match_id: matchId,
        user_id: session.user_id,
        epoch_seq: epochSeq,
        step_count: stepCount,
        total_steps: session.total_steps,
        credits_settled: creditsToSettle,
        settled_total: session.settled_credits,
        remaining_held_credits: session.held_credits,
        ceiling_credits: session.ceiling_credits,
        duration_ms: durationMs,
        lease_expires_at: session.lease_expires_at,
        ledger_entry: formatLedgerEntry(settleRow),
        wallet: formatWallet(wallet),
        session: formatSession(session, nextEpochCount, pendingInFlight),
      };

      const storedMetaObj =
        typeof cleanMeta === 'object' && cleanMeta && !Array.isArray(cleanMeta)
          ? (reason && cleanMeta.reason === undefined ? { ...cleanMeta, reason } : cleanMeta)
          : (reason ? { reason } : {});

      state.watermarks[idempotencyKey] = {
        idempotency_key: idempotencyKey,
        match_id: matchId,
        epoch_seq: epochSeq,
        step_count: stepCount,
        credits_settled: creditsToSettle,
        held_after_epoch: session.held_credits,
        settled_total_after: session.settled_credits,
        duration_ms: durationMs,
        payload_digest: payloadDigest,
        ledger_entry_id: settleRow ? settleRow.id : null,
        receipt: deepClone(receipt),
        meta: storedMetaObj,
        created_at_ms: nowMs,
      };
      return receipt;
    });
  }

  function renewLease(params = {}) {
    assertOpen();
    const matchId = normalizeId(params.matchId, 128);
    const ttlMs = normalizePosInt(params.ttlMs ?? defaultLeaseTtlMs);
    const rawFencingEpoch = params.fencingEpoch ?? params.fencing_epoch;
    const hasFencingEpoch = rawFencingEpoch !== undefined && rawFencingEpoch !== null;
    const fencingEpoch = hasFencingEpoch ? normalizePosInt(rawFencingEpoch) : null;
    const nowMs = normalizeNowMs(params.nowMs);
    if (!matchId || !ttlMs) {
      return fail(400, 'VALIDATION_ERROR', 'matchId and positive ttlMs are required.', [
        'Provide matchId and ttlMs > 0 (default 120000 ms).',
      ]);
    }
    if (hasFencingEpoch && fencingEpoch === null) {
      return fail(400, 'VALIDATION_ERROR', 'fencingEpoch must be a positive integer when provided.', [
        'Pass the current positive integer fencing_epoch or omit it.',
      ]);
    }
    return withJsonLock(true, (state) => {
      const session = state.sessions[matchId];
      if (!session) {
        return fail(404, 'SESSION_NOT_FOUND', `Session ${matchId} not found.`, [
          'Start a session with holdCeiling first.',
        ], { match_id: matchId });
      }
      const currentFencingEpoch = Number(session.fencing_epoch ?? 1);
      if (hasFencingEpoch && fencingEpoch !== currentFencingEpoch) {
        return fail(
          409,
          'STALE_FENCING_EPOCH',
          `Cannot renew lease with stale fencing_epoch (${fencingEpoch}); current is ${currentFencingEpoch}.`,
          ['Abort stale worker; lease has already been revoked or superseded.'],
          { match_id: matchId, provided_fencing_epoch: fencingEpoch, current_fencing_epoch: currentFencingEpoch }
        );
      }
      if (session.status === 'revoked_pending_reconcile') {
        return fail(409, 'STALE_FENCING_EPOCH', `Cannot renew revoked lease (${session.status}).`, [
          'Reconcile in-flight requests and open a new session instead.',
        ], { match_id: matchId, session_status: session.status, current_fencing_epoch: currentFencingEpoch });
      }
      if (session.status !== 'active') {
        return fail(409, 'SESSION_NOT_ACTIVE', `Cannot renew lease on closed session (${session.status}).`, [
          'Start a new session with holdCeiling instead.',
        ], { match_id: matchId, session_status: session.status });
      }
      session.ttl_ms = ttlMs;
      session.lease_expires_at = nowMs + ttlMs;
      session.updated_at_ms = nowMs;
      session.version += 1;
      if (state.leases[matchId]) {
        state.leases[matchId].ttl_ms = ttlMs;
        state.leases[matchId].lease_expires_at = session.lease_expires_at;
        state.leases[matchId].last_renewed_at_ms = nowMs;
      }
      return {
        ok: true,
        match_id: matchId,
        status: 'active',
        fencing_epoch: currentFencingEpoch,
        ttl_ms: ttlMs,
        lease_expires_at: session.lease_expires_at,
        session: formatSession(session, countJsonEpochs(state, matchId), countJsonPendingInFlight(state, matchId)),
      };
    });
  }

  function registerInFlight(params = {}) {
    assertOpen();
    const matchId = normalizeId(params.matchId ?? params.match_id, 128);
    const requestId = normalizeId(params.requestId ?? params.request_id, 128);
    const reservedCredits = normalizeNonNegInt(params.reservedCredits ?? params.reserved_credits ?? 0);
    const rawFencingEpoch = params.fencingEpoch ?? params.fencing_epoch;
    const hasFencingEpoch = rawFencingEpoch !== undefined && rawFencingEpoch !== null;
    const fencingEpoch = hasFencingEpoch ? normalizePosInt(rawFencingEpoch) : null;
    const nowMs = normalizeNowMs(params.nowMs ?? params.now_ms);
    const cleanMeta = scrubValue(params.meta ?? params.metadata ?? {});

    if (!matchId || !requestId) {
      return fail(400, 'VALIDATION_ERROR', 'matchId and requestId are required.', [
        'Provide non-empty matchId and requestId.',
      ]);
    }
    if (reservedCredits === null) {
      return fail(400, 'VALIDATION_ERROR', 'reservedCredits must be a non-negative integer.', [
        'Pass a non-negative integer for reservedCredits (default 0).',
      ]);
    }
    if (hasFencingEpoch && fencingEpoch === null) {
      return fail(400, 'VALIDATION_ERROR', 'fencingEpoch must be a positive integer when provided.', [
        'Pass the current positive integer fencing_epoch.',
      ]);
    }

    return withJsonLock(true, (state) => {
      if (!state.in_flight) state.in_flight = {};
      const session = state.sessions[matchId];
      if (!session) {
        return fail(404, 'SESSION_NOT_FOUND', `Session ${matchId} not found.`, [
          'Start a session with holdCeiling before registering in-flight requests.',
        ], { match_id: matchId });
      }
      const currentFencingEpoch = Number(session.fencing_epoch ?? 1);
      if (hasFencingEpoch && fencingEpoch !== currentFencingEpoch) {
        return fail(
          409,
          'STALE_FENCING_EPOCH',
          `Cannot register in-flight request with stale fencing_epoch (${fencingEpoch}); current is ${currentFencingEpoch}.`,
          ['Abort stale worker dispatch; this lease has already been revoked.'],
          {
            match_id: matchId,
            request_id: requestId,
            provided_fencing_epoch: fencingEpoch,
            current_fencing_epoch: currentFencingEpoch,
          }
        );
      }

      const key = jsonInFlightKey(matchId, requestId);
      const existing = state.in_flight[key];
      if (existing) {
        if (Number(existing.reserved_credits) === reservedCredits) {
          const pending = countJsonPendingInFlight(state, matchId);
          return {
            ok: true,
            idempotent_replay: true,
            match_id: matchId,
            request_id: requestId,
            fencing_epoch: Number(existing.fencing_epoch),
            pending_in_flight: pending,
            in_flight: formatInFlight(existing),
            session: formatSession(session, countJsonEpochs(state, matchId), pending),
          };
        }
        return fail(
          409,
          'IDEMPOTENCY_PAYLOAD_CONFLICT',
          `In-flight request ${requestId} already exists with different reservedCredits.`,
          ['Reuse identical reservedCredits for idempotent retries or pick a fresh requestId.'],
          { match_id: matchId, request_id: requestId }
        );
      }

      if (session.status === 'revoked_pending_reconcile') {
        return fail(
          409,
          'STALE_FENCING_EPOCH',
          `Session ${matchId} lease is revoked pending reconciliation; new in-flight requests are rejected.`,
          ['Reconcile existing in-flight requests via reconcileInFlight() instead of starting new ones.'],
          { match_id: matchId, session_status: session.status, current_fencing_epoch: currentFencingEpoch }
        );
      }
      if (session.status !== 'active') {
        return fail(
          409,
          'SESSION_NOT_ACTIVE',
          `Cannot register in-flight request on closed session (${session.status}).`,
          ['Start a new session via holdCeiling.'],
          { match_id: matchId, session_status: session.status }
        );
      }
      if (reservedCredits > session.held_credits) {
        return fail(
          409,
          'HOLD_CAP_EXCEEDED',
          `reservedCredits (${reservedCredits}) exceeds remaining held credits (${session.held_credits}).`,
          ['Reserve <= remaining held credits or settle and open a higher-ceiling session.'],
          { match_id: matchId, request_id: requestId, remaining_held_credits: session.held_credits }
        );
      }

      const row = {
        id: `inf_${crypto.randomUUID()}`,
        match_id: matchId,
        request_id: requestId,
        fencing_epoch: currentFencingEpoch,
        reserved_credits: reservedCredits,
        actual_credits: null,
        status: 'pending',
        ledger_entry_id: null,
        meta_json: JSON.stringify(cleanMeta ?? {}),
        created_at_ms: nowMs,
        reconciled_at_ms: null,
      };
      state.in_flight[key] = row;
      const pending = countJsonPendingInFlight(state, matchId);
      return {
        ok: true,
        idempotent_replay: false,
        match_id: matchId,
        request_id: requestId,
        fencing_epoch: currentFencingEpoch,
        reserved_credits: reservedCredits,
        status: 'pending',
        pending_in_flight: pending,
        in_flight: formatInFlight(row),
        session: formatSession(session, countJsonEpochs(state, matchId), pending),
      };
    });
  }

  function reconcileInFlight(params = {}) {
    assertOpen();
    const matchId = normalizeId(params.matchId ?? params.match_id, 128);
    const requestId = normalizeId(params.requestId ?? params.request_id, 128);
    const targetStatus = String(params.status ?? 'settled').trim().toLowerCase();
    const rawActual = params.actualCredits ?? params.actual_credits;
    const actualCredits = rawActual === undefined || rawActual === null ? 0 : normalizeNonNegInt(rawActual);
    const nowMs = normalizeNowMs(params.nowMs ?? params.now_ms);

    if (!matchId || !requestId) {
      return fail(400, 'VALIDATION_ERROR', 'matchId and requestId are required.', [
        'Provide valid matchId and requestId to reconcile.',
      ]);
    }
    if (!VALID_IN_FLIGHT_TERMINAL_STATUSES.has(targetStatus)) {
      return fail(400, 'VALIDATION_ERROR', `Invalid in-flight reconciliation status: ${scrubString(targetStatus, 32)}.`, [
        'Use one of: "settled", "failed", or "cancelled".',
      ]);
    }
    if (actualCredits === null) {
      return fail(400, 'VALIDATION_ERROR', 'actualCredits must be a non-negative integer.', [
        'Pass a non-negative integer for actualCredits (0 when failed/cancelled).',
      ]);
    }

    return withJsonLock(true, (state) => {
      if (!state.in_flight) state.in_flight = {};
      const session = state.sessions[matchId];
      if (!session) {
        return fail(404, 'SESSION_NOT_FOUND', `Session ${matchId} not found.`, [
          'Verify matchId before reconciling in-flight requests.',
        ], { match_id: matchId });
      }
      const key = jsonInFlightKey(matchId, requestId);
      const infRow = state.in_flight[key];
      if (!infRow) {
        return fail(404, 'IN_FLIGHT_NOT_FOUND', `In-flight request ${requestId} not found for match ${matchId}.`, [
          'Verify requestId was previously persisted via registerInFlight().',
        ], { match_id: matchId, request_id: requestId });
      }

      if (infRow.status !== 'pending') {
        if (infRow.status === targetStatus && Number(infRow.actual_credits ?? 0) === actualCredits) {
          const pending = countJsonPendingInFlight(state, matchId);
          return {
            ok: true,
            idempotent_replay: true,
            match_id: matchId,
            request_id: requestId,
            status: infRow.status,
            actual_credits: Number(infRow.actual_credits ?? 0),
            pending_in_flight: pending,
            in_flight: formatInFlight(infRow),
            ledger_entry: formatLedgerEntry(findLedgerById(state, infRow.ledger_entry_id)),
            wallet: formatWallet(state.wallets[session.user_id]),
            session: formatSession(session, countJsonEpochs(state, matchId), pending),
          };
        }
        return fail(
          409,
          'IDEMPOTENCY_PAYLOAD_CONFLICT',
          `In-flight request ${requestId} was already reconciled with different status/credits.`,
          ['Reuse identical (status, actualCredits) when retrying reconciliation.'],
          {
            match_id: matchId,
            request_id: requestId,
            existing_status: infRow.status,
            existing_actual_credits: Number(infRow.actual_credits ?? 0),
          }
        );
      }

      if (session.status !== 'active' && session.status !== 'revoked_pending_reconcile') {
        return fail(
          409,
          'SESSION_NOT_ACTIVE',
          `Cannot reconcile in-flight request on terminal session (${session.status}).`,
          ['Inspect session state via getSession(matchId).'],
          { match_id: matchId, session_status: session.status }
        );
      }

      if (actualCredits > session.held_credits) {
        return fail(
          409,
          'HOLD_CAP_EXCEEDED',
          `actualCredits (${actualCredits}) exceeds remaining held credits (${session.held_credits}).`,
          ['Cap actualCredits to <= remaining held credits.'],
          { match_id: matchId, request_id: requestId, remaining_held_credits: session.held_credits }
        );
      }

      const wallet = state.wallets[session.user_id];
      let settleRow = null;
      if (actualCredits > 0) {
        if (!wallet || wallet.held_credits < actualCredits) {
          return fail(409, 'HELD_BALANCE_INSUFFICIENT', 'Wallet held balance insufficient for in-flight settlement.', [
            'Run auditConservation(userId) to inspect held balance state.',
          ], { match_id: matchId });
        }
        wallet.held_credits -= actualCredits;
        wallet.lifetime_spent += actualCredits;
        wallet.version += 1;
        wallet.updated_at = toSqlTimestamp(nowMs);
        settleRow = pushJsonLedger(state, {
          id: `ldg_${crypto.randomUUID()}`,
          user_id: session.user_id,
          entry_type: 'settle',
          available_delta: 0,
          held_delta: -actualCredits,
          available_after: wallet.available_credits,
          held_after: wallet.held_credits,
          model_id: session.model_id,
          provider_mode: session.provider_mode,
          is_sandbox_demo: 0,
          idempotency_key: `v3_inflight_settle:${matchId}:${requestId}`,
          hold_ref_id: session.hold_ledger_id,
          hold_expires_at: null,
          note: 'v3_in_flight_reconcile_settle',
          metadata: {
            v3_match_id: matchId,
            request_id: requestId,
            in_flight_status: targetStatus,
            fencing_epoch: Number(session.fencing_epoch ?? 1),
          },
        });
        session.held_credits -= actualCredits;
        session.settled_credits += actualCredits;
        session.updated_at_ms = nowMs;
        session.version += 1;
      }

      infRow.status = targetStatus;
      infRow.actual_credits = actualCredits;
      infRow.ledger_entry_id = settleRow ? settleRow.id : null;
      infRow.reconciled_at_ms = nowMs;

      const pending = countJsonPendingInFlight(state, matchId);
      return {
        ok: true,
        idempotent_replay: false,
        match_id: matchId,
        request_id: requestId,
        status: targetStatus,
        actual_credits: actualCredits,
        pending_in_flight: pending,
        ready_for_unfreeze: session.status === 'revoked_pending_reconcile' && pending === 0,
        in_flight: formatInFlight(infRow),
        ledger_entry: formatLedgerEntry(settleRow),
        wallet: formatWallet(wallet),
        session: formatSession(session, countJsonEpochs(state, matchId), pending),
      };
    });
  }

  function getInFlightRequests(matchId) {
    assertOpen();
    const id = normalizeId(matchId, 128);
    if (!id) return [];
    return withJsonLock(false, (state) =>
      Object.values(state.in_flight || {})
        .filter((r) => r.match_id === id)
        .sort((a, b) => a.created_at_ms - b.created_at_ms)
        .map(formatInFlight)
    );
  }

  function closeJsonSession({ matchId, targetStatus, finalConsumedCredits = null, fencingEpoch = null, faultCode = null, reason, idempotencyPrefix, nowMs }) {
    return withJsonLock(true, (state) => {
      const session = state.sessions[matchId];
      if (!session) {
        return fail(404, 'SESSION_NOT_FOUND', `Session ${matchId} not found.`, [
          'Verify matchId exists via getSession(matchId).',
        ], { match_id: matchId });
      }
      const currentFencingEpoch = Number(session.fencing_epoch ?? 1);
      if (fencingEpoch !== null && fencingEpoch !== currentFencingEpoch) {
        return fail(
          409,
          'STALE_FENCING_EPOCH',
          `Stale fencing_epoch (${fencingEpoch}); current session fencing_epoch is ${currentFencingEpoch}.`,
          [
            'Abort stale worker settlement; this lease has already been revoked.',
            'Reconcile persisted in-flight requests and allow the reaper to release remaining balance.',
          ],
          {
            match_id: matchId,
            provided_fencing_epoch: fencingEpoch,
            current_fencing_epoch: currentFencingEpoch,
          }
        );
      }

      const pendingInFlight = countJsonPendingInFlight(state, matchId);
      if (session.status !== 'active' && session.status !== 'revoked_pending_reconcile') {
        return {
          ok: true,
          idempotent_replay: true,
          match_id: matchId,
          user_id: session.user_id,
          status: session.status,
          fencing_epoch: currentFencingEpoch,
          ceiling_credits: session.ceiling_credits,
          settled_credits: session.settled_credits,
          refunded_credits: session.refunded_credits,
          held_credits: session.held_credits,
          fault_code: session.fault_code ?? null,
          close_reason: session.close_reason ?? null,
          final_settle_entry: null,
          refund_entry: formatLedgerEntry(findLedgerById(state, session.close_ledger_id)),
          wallet: formatWallet(state.wallets[session.user_id]),
          session: formatSession(session, countJsonEpochs(state, matchId), pendingInFlight),
        };
      }

      if (pendingInFlight > 0) {
        return fail(
          409,
          'IN_FLIGHT_PENDING_RECONCILE',
          `Cannot unfreeze/close session ${matchId} while ${pendingInFlight} persisted in-flight request(s) remain unreconciled.`,
          [
            'Reconcile every pending request via reconcileInFlight({ matchId, requestId, actualCredits, status }) first.',
            'Run reapExpiredLeases() after pending_in_flight reaches 0 to release remaining held credits.',
          ],
          {
            match_id: matchId,
            pending_in_flight: pendingInFlight,
            held_credits: session.held_credits,
            fencing_epoch: currentFencingEpoch,
          }
        );
      }

      let deltaSettle = 0;
      if (finalConsumedCredits !== null) {
        if (finalConsumedCredits > session.ceiling_credits) {
          return fail(
            409,
            'HOLD_CAP_EXCEEDED',
            `finalConsumedCredits (${finalConsumedCredits}) exceeds session ceiling (${session.ceiling_credits}).`,
            ['Set finalConsumedCredits <= ceiling_credits or pass null.'],
            { match_id: matchId, ceiling_credits: session.ceiling_credits, requested_credits: finalConsumedCredits }
          );
        }
        if (finalConsumedCredits < session.settled_credits) {
          return fail(
            409,
            'BELOW_SETTLED_EPOCHS',
            `finalConsumedCredits (${finalConsumedCredits}) is below already-settled epochs (${session.settled_credits}).`,
            ['Pass finalConsumedCredits >= settled_credits or null.'],
            { match_id: matchId, already_settled: session.settled_credits, requested_credits: finalConsumedCredits }
          );
        }
        deltaSettle = finalConsumedCredits - session.settled_credits;
      }

      const refundAmount = session.held_credits - deltaSettle;
      const wallet = state.wallets[session.user_id];
      let finalSettleRow = null;
      let refundRow = null;

      if (deltaSettle > 0) {
        wallet.held_credits -= deltaSettle;
        wallet.lifetime_spent += deltaSettle;
        wallet.version += 1;
        wallet.updated_at = toSqlTimestamp(nowMs);
        finalSettleRow = pushJsonLedger(state, {
          id: `ldg_${crypto.randomUUID()}`,
          user_id: session.user_id,
          entry_type: 'settle',
          available_delta: 0,
          held_delta: -deltaSettle,
          available_after: wallet.available_credits,
          held_after: wallet.held_credits,
          model_id: session.model_id,
          provider_mode: session.provider_mode,
          is_sandbox_demo: 0,
          idempotency_key: `v3_final_settle:${matchId}`,
          hold_ref_id: session.hold_ledger_id,
          hold_expires_at: null,
          note: 'v3_final_match_settle',
          metadata: { v3_match_id: matchId, reason },
        });
      }

      if (refundAmount > 0) {
        wallet.held_credits -= refundAmount;
        wallet.available_credits += refundAmount;
        wallet.version += 1;
        wallet.updated_at = toSqlTimestamp(nowMs);
        refundRow = pushJsonLedger(state, {
          id: `ldg_${crypto.randomUUID()}`,
          user_id: session.user_id,
          entry_type: 'refund',
          available_delta: refundAmount,
          held_delta: -refundAmount,
          available_after: wallet.available_credits,
          held_after: wallet.held_credits,
          model_id: session.model_id,
          provider_mode: session.provider_mode,
          is_sandbox_demo: 0,
          idempotency_key: `${idempotencyPrefix}:${matchId}`,
          hold_ref_id: session.hold_ledger_id,
          hold_expires_at: null,
          note: reason,
          metadata: {
            v3_match_id: matchId,
            reason,
            ...(faultCode ? { fault_code: faultCode } : {}),
          },
        });
      }

      session.status = targetStatus;
      session.held_credits = 0;
      session.settled_credits += deltaSettle;
      session.refunded_credits += refundAmount;
      session.close_ledger_id = refundRow ? refundRow.id : (finalSettleRow ? finalSettleRow.id : null);
      session.fault_code = faultCode;
      session.close_reason = reason;
      session.updated_at_ms = nowMs;
      session.closed_at_ms = nowMs;
      session.version += 1;
      if (state.leases[matchId]) {
        state.leases[matchId].status = targetStatus === 'expired_reaped' ? 'expired_reaped' : 'released';
        state.leases[matchId].reaped_at_ms = targetStatus === 'expired_reaped' ? nowMs : null;
      }

      return {
        ok: true,
        idempotent_replay: false,
        match_id: matchId,
        user_id: session.user_id,
        status: targetStatus,
        fencing_epoch: currentFencingEpoch,
        ceiling_credits: session.ceiling_credits,
        settled_credits: session.settled_credits,
        refunded_credits: session.refunded_credits,
        held_credits: 0,
        fault_code: faultCode,
        close_reason: reason,
        final_settle_entry: formatLedgerEntry(finalSettleRow),
        refund_entry: formatLedgerEntry(refundRow),
        wallet: formatWallet(wallet),
        session: formatSession(session, countJsonEpochs(state, matchId), 0),
      };
    });
  }

  function settleMatch(params = {}) {
    assertOpen();
    const matchId = normalizeId(params.matchId, 128);
    if (!matchId) {
      return fail(400, 'VALIDATION_ERROR', 'matchId is required.', ['Provide a valid matchId.']);
    }
    let finalConsumedCredits = null;
    if (params.finalConsumedCredits !== null && params.finalConsumedCredits !== undefined) {
      finalConsumedCredits = normalizeNonNegInt(params.finalConsumedCredits);
      if (finalConsumedCredits === null) {
        return fail(400, 'VALIDATION_ERROR', 'finalConsumedCredits must be null or a non-negative integer.', [
          'Pass null or a safe integer >= 0.',
        ]);
      }
    }
    const rawFencingEpoch = params.fencingEpoch ?? params.fencing_epoch;
    let fencingEpoch = null;
    if (rawFencingEpoch !== undefined && rawFencingEpoch !== null) {
      fencingEpoch = normalizePosInt(rawFencingEpoch);
      if (fencingEpoch === null) {
        return fail(400, 'VALIDATION_ERROR', 'fencingEpoch must be a positive integer when provided.', [
          'Pass the current positive integer fencing_epoch or omit it.',
        ]);
      }
    }
    const reason = scrubString(params.reason ?? 'completed', 80) || 'completed';
    const nowMs = normalizeNowMs(params.nowMs);
    return closeJsonSession({
      matchId,
      targetStatus: 'settled',
      finalConsumedCredits,
      fencingEpoch,
      faultCode: null,
      reason,
      idempotencyPrefix: 'v3_close_refund',
      nowMs,
    });
  }

  function handleFault(params = {}) {
    assertOpen();
    const matchId = normalizeId(params.matchId, 128);
    if (!matchId) {
      return fail(400, 'VALIDATION_ERROR', 'matchId is required.', ['Provide a valid matchId.']);
    }
    const rawFencingEpoch = params.fencingEpoch ?? params.fencing_epoch;
    let fencingEpoch = null;
    if (rawFencingEpoch !== undefined && rawFencingEpoch !== null) {
      fencingEpoch = normalizePosInt(rawFencingEpoch);
      if (fencingEpoch === null) {
        return fail(400, 'VALIDATION_ERROR', 'fencingEpoch must be a positive integer when provided.', [
          'Pass the current positive integer fencing_epoch or omit it.',
        ]);
      }
    }
    const faultCode = scrubString(params.faultCode ?? 'upstream_429', 64) || 'upstream_429';
    const retryable = Boolean(params.retryable);
    const nowMs = normalizeNowMs(params.nowMs);
    const result = closeJsonSession({
      matchId,
      targetStatus: 'faulted',
      finalConsumedCredits: null,
      fencingEpoch,
      faultCode,
      reason: retryable ? 'fault_retryable_released' : 'fault_released',
      idempotencyPrefix: 'v3_fault_refund',
      nowMs,
    });
    if (!result.ok) return result;
    return {
      ...result,
      retryable,
      solutions: [
        'Unconsumed credits were refunded cleanly; committed epochs remain intact.',
        'Retry with a new matchId once upstream recovers.',
        'Fall back to L0 public-seed ghost mode ($0) or BYOK while rate-limited.',
      ],
    };
  }

  function reapExpiredLeases(params = {}) {
    assertOpen();
    const nowMs = normalizeNowMs(params.nowMs);
    const rawLimit = params.limit === undefined ? 200 : Number(params.limit);
    const limit = Number.isInteger(rawLimit) ? Math.max(1, Math.min(1000, rawLimit)) : 200;

    return withJsonLock(true, (state) => {
      const expired = Object.values(state.sessions)
        .filter((s) => (s.status === 'active' && s.lease_expires_at <= nowMs) || s.status === 'revoked_pending_reconcile')
        .sort((a, b) => a.lease_expires_at - b.lease_expires_at)
        .slice(0, limit);

      const matchIds = [];
      const revokedMatchIds = [];
      const pendingReconcileMatchIds = [];
      let releasedCredits = 0;

      for (const s of expired) {
        const currentFencingEpoch = Number(s.fencing_epoch ?? 1);
        const nextFencingEpoch = s.status === 'active' ? currentFencingEpoch + 1 : currentFencingEpoch;
        const pendingInFlight = countJsonPendingInFlight(state, s.match_id);

        if (pendingInFlight > 0) {
          if (s.status === 'active') {
            s.status = 'revoked_pending_reconcile';
            s.fencing_epoch = nextFencingEpoch;
            s.updated_at_ms = nowMs;
            s.version += 1;
            if (state.leases[s.match_id]) {
              state.leases[s.match_id].status = 'revoked_pending_reconcile';
              state.leases[s.match_id].fencing_epoch = nextFencingEpoch;
            }
            revokedMatchIds.push(s.match_id);
          }
          pendingReconcileMatchIds.push(s.match_id);
          continue;
        }

        const remaining = s.held_credits;
        let closeLedgerId = null;
        if (remaining > 0) {
          const wallet = state.wallets[s.user_id];
          if (!wallet || wallet.held_credits < remaining) continue;
          wallet.held_credits -= remaining;
          wallet.available_credits += remaining;
          wallet.version += 1;
          wallet.updated_at = toSqlTimestamp(nowMs);
          const refundRow = pushJsonLedger(state, {
            id: `ldg_${crypto.randomUUID()}`,
            user_id: s.user_id,
            entry_type: 'refund',
            available_delta: remaining,
            held_delta: -remaining,
            available_after: wallet.available_credits,
            held_after: wallet.held_credits,
            model_id: s.model_id,
            provider_mode: s.provider_mode,
            is_sandbox_demo: 0,
            idempotency_key: `v3_reap_refund:${s.match_id}`,
            hold_ref_id: s.hold_ledger_id,
            hold_expires_at: null,
            note: 'lease_expired_reaped',
            metadata: {
              v3_match_id: s.match_id,
              reason: 'lease_expired_reaped',
              fencing_epoch: nextFencingEpoch,
              lease_expires_at_ms: s.lease_expires_at,
              reaped_at_ms: nowMs,
            },
          });
          closeLedgerId = refundRow.id;
          releasedCredits += remaining;
        }
        s.status = 'expired_reaped';
        s.fencing_epoch = nextFencingEpoch;
        s.held_credits = 0;
        s.refunded_credits += remaining;
        s.close_ledger_id = closeLedgerId;
        s.close_reason = 'lease_expired_reaped';
        s.updated_at_ms = nowMs;
        s.closed_at_ms = nowMs;
        s.version += 1;
        if (state.leases[s.match_id]) {
          state.leases[s.match_id].status = 'expired_reaped';
          state.leases[s.match_id].fencing_epoch = nextFencingEpoch;
          state.leases[s.match_id].reaped_at_ms = nowMs;
        }
        matchIds.push(s.match_id);
      }

      return {
        ok: true,
        reaped_count: matchIds.length,
        released_credits: releasedCredits,
        match_ids: matchIds,
        revoked_pending_reconcile_count: pendingReconcileMatchIds.length,
        revoked_match_ids: revokedMatchIds,
        pending_reconcile_match_ids: pendingReconcileMatchIds,
        now_ms: nowMs,
      };
    });
  }

  function getWallet(userId) {
    assertOpen();
    const id = normalizeId(userId, 128);
    if (!id) return null;
    return withJsonLock(false, (state) => formatWallet(state.wallets[id] || null));
  }

  function getSession(matchId) {
    assertOpen();
    const id = normalizeId(matchId, 128);
    if (!id) return null;
    return withJsonLock(false, (state) => {
      const s = state.sessions[id];
      return s ? formatSession(s, countJsonEpochs(state, id), countJsonPendingInFlight(state, id)) : null;
    });
  }

  function getLedgerEntries(userId, opts = {}) {
    assertOpen();
    const id = normalizeId(userId, 128);
    if (!id) return [];
    const limit = Number.isInteger(opts.limit) ? Math.max(1, Math.min(1000, opts.limit)) : 100;
    const offset = Number.isInteger(opts.offset) && opts.offset >= 0 ? opts.offset : 0;
    return withJsonLock(false, (state) =>
      state.ledger
        .filter((r) => r.user_id === id)
        .map(formatLedgerEntry)
        .filter((e) => (!opts.entryType || e.entry_type === opts.entryType))
        .filter((e) => (!opts.matchId || e.v3_match_id === opts.matchId || e.match_id === opts.matchId))
        .slice(offset, offset + limit)
    );
  }

  function auditConservation(userId) {
    assertOpen();
    const nowMs = Date.now();
    return withJsonLock(false, (state) => {
      if (userId !== undefined && userId !== null && String(userId).trim() !== '') {
        const id = normalizeId(userId, 128);
        return computeUserConservation({
          userId: id,
          wallet: state.wallets[id] || null,
          ledgerRows: state.ledger.filter((r) => r.user_id === id),
          sessions: Object.values(state.sessions).filter((s) => s.user_id === id),
          nowMs,
        });
      }
      const userIds = Object.keys(state.wallets).sort();
      const users = userIds.map((id) =>
        computeUserConservation({
          userId: id,
          wallet: state.wallets[id],
          ledgerRows: state.ledger.filter((r) => r.user_id === id),
          sessions: Object.values(state.sessions).filter((s) => s.user_id === id),
          nowMs,
        })
      );
      const totals = users.reduce(
        (acc, u) => ({
          total_available_credits: acc.total_available_credits + u.available_credits,
          total_held_credits: acc.total_held_credits + u.held_credits,
          sum_grants: acc.sum_grants + u.sum_grants,
          sum_settled_or_debit: acc.sum_settled_or_debit + u.sum_settled_or_debit,
          sum_open_holds: acc.sum_open_holds + u.sum_open_holds,
          orphan_holds: acc.orphan_holds + u.orphan_holds,
          over_released_holds: acc.over_released_holds + u.over_released_holds,
          expired_active_sessions: acc.expired_active_sessions + u.expired_active_sessions,
          balance_diff: acc.balance_diff + u.balance_diff,
          hold_diff: acc.hold_diff + u.hold_diff,
        }),
        {
          total_available_credits: 0,
          total_held_credits: 0,
          sum_grants: 0,
          sum_settled_or_debit: 0,
          sum_open_holds: 0,
          orphan_holds: 0,
          over_released_holds: 0,
          expired_active_sessions: 0,
          balance_diff: 0,
          hold_diff: 0,
        }
      );
      const totalDiff = totals.balance_diff + totals.hold_diff;
      const denom = Math.max(1, Math.abs(totals.sum_grants));
      const ledgerErrorPct = totalDiff === 0 ? 0 : Number(((totalDiff / denom) * 100).toFixed(6));
      return {
        ok: users.every((u) => u.ok),
        checked_users: users.length,
        ...totals,
        ledger_error_pct: ledgerErrorPct,
        users,
      };
    });
  }

  function close() {
    closed = true;
  }

  return {
    storage: 'json',
    ensureUserWallet,
    holdCeiling,
    commitEpoch,
    renewLease,
    registerInFlight,
    reconcileInFlight,
    getInFlightRequests,
    settleMatch,
    handleFault,
    reapExpiredLeases,
    getWallet,
    getSession,
    getLedgerEntries,
    auditConservation,
    close,
  };
}
