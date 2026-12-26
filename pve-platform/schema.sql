-- =============================================================================
-- MotionArena Human-vs-LLM Arena Platform (人机对战平台)
-- Canonical Relational Schema — Dual-Track Billing (Official Quota + BYOK)
--
-- Compatibility:
--   * SQLite 3.24+ (tested on SQLite 3.51 / Node.js 24 node:sqlite)
--   * PostgreSQL 14+ (pure ANSI DDL, zero forward FK references, standard
--     ON CONFLICT DO NOTHING, no dialect-only PRAGMA statements inside DDL)
--
-- Recommended SQLite connection-open PRAGMAs (apply in application code):
--   PRAGMA foreign_keys = ON;
--   PRAGMA journal_mode = WAL;
--   PRAGMA busy_timeout = 5000;
--   PRAGMA synchronous = NORMAL;
--
-- Recommended PostgreSQL production optimizations:
--   * Optional: alter *_json TEXT columns to JSONB if deep JSON indexing needed.
--   * Use SELECT ... FOR UPDATE on quota_wallets during pre-auth hold/settle.
--
-- Security Invariant (Zero-Knowledge BYOK):
--   NO table in this schema contains a column for plaintext or encrypted user
--   BYOK API keys. In v1, user BYOK keys exist strictly in browser memory and
--   transit per-request via the X-User-API-Key header, never persisted to disk.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. users — Registered Platform Accounts (Required for Track 1 Official Quota,
--    Optional for Track 2 Guest BYOK)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 2. sessions — Server-Side Session Store (SHA-256 Token Hash Only)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 3. model_catalog — Official Managed Model Pricing & Tier Registry (SSOT)
--    Strictly uses official model names (no informal abbreviations).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS model_catalog (
    model_id              TEXT PRIMARY KEY,
    display_name          TEXT NOT NULL,
    provider_group        TEXT NOT NULL,
    tier                  TEXT NOT NULL
                          CHECK (tier IN ('free_demo', 'standard', 'flagship')),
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

-- -----------------------------------------------------------------------------
-- 4. quota_wallets — Atomic Credit Balance & Pre-Auth Hold State per User
--    DB-level CHECK constraints make negative balances mathematically impossible.
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 5. custom_ai_fighters — User-Crafted AI Opponents (Persona Prompt + Config)
--    Zero API key columns: BYOK secrets never touch server storage.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS custom_ai_fighters (
    id              TEXT PRIMARY KEY,
    owner_user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name            TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
    tagline         TEXT NOT NULL DEFAULT '' CHECK (length(tagline) <= 140),
    game_scope      TEXT NOT NULL DEFAULT 'all'
                    CHECK (game_scope IN (
                        'all',
                        'pve_gomoku',
                        'pve_gametheory',
                        'pve_debate',
                        'pve_xmas_gift',
                        'pve_blizzard',
                        'pve_magic_tower'
                    )),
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

-- -----------------------------------------------------------------------------
-- 6. pve_matches — Human-vs-LLM Match Sessions (Supports Logged-In & Guest)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pve_matches (
    id                      TEXT PRIMARY KEY,
    game_id                 TEXT NOT NULL
                            CHECK (game_id IN (
                                'pve_gomoku',
                                'pve_gametheory',
                                'pve_debate',
                                'pve_xmas_gift',
                                'pve_blizzard',
                                'pve_magic_tower'
                            )),
    user_id                 TEXT REFERENCES users(id) ON DELETE SET NULL,
    guest_session_id        TEXT,
    provider_mode           TEXT NOT NULL CHECK (provider_mode IN ('official', 'byok')),
    model_id                TEXT NOT NULL CHECK (length(model_id) BETWEEN 1 AND 128),
    base_url_redacted       TEXT NOT NULL DEFAULT '',
    fighter_id              TEXT REFERENCES custom_ai_fighters(id) ON DELETE SET NULL,
    opponent_name           TEXT NOT NULL CHECK (length(opponent_name) BETWEEN 1 AND 80),
    persona_prompt_snapshot TEXT NOT NULL DEFAULT '',
    ai_backend              TEXT NOT NULL DEFAULT 'official_sandbox_sim'
                            CHECK (ai_backend IN (
                                'official_live_llm',
                                'official_live_magpie',
                                'official_sandbox_sim',
                                'byok_live_llm',
                                'byok_offline_demo'
                            )),
    is_ranked               INTEGER NOT NULL DEFAULT 0 CHECK (is_ranked IN (0, 1)),
    status                  TEXT NOT NULL DEFAULT 'active'
                            CHECK (status IN ('active', 'completed', 'abandoned', 'error')),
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

-- -----------------------------------------------------------------------------
-- 7. pve_turns — Turn-by-Turn Moves, AI Inner OS, Cost Receipts & Replay Frames
-- -----------------------------------------------------------------------------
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
                        CHECK (billing_status IN (
                            'none', 'zero_byok', 'zero_demo', 'held', 'settled', 'refunded'
                        )),
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (match_id, turn_number, actor)
);

-- -----------------------------------------------------------------------------
-- 8. quota_ledger — Immutable Double-Entry Audit Log for Every Credit Movement
--    Enforces conservation between available_credits and held_credits via CHECK.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quota_ledger (
    id               TEXT PRIMARY KEY,
    user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    match_id         TEXT REFERENCES pve_matches(id) ON DELETE SET NULL,
    turn_id          TEXT REFERENCES pve_turns(id) ON DELETE SET NULL,
    entry_type       TEXT NOT NULL CHECK (entry_type IN (
                         'starter_grant',
                         'daily_refill',
                         'topup_demo',
                         'topup_paid',
                         'subscription_grant',
                         'hold',
                         'settle',
                         'debit',
                         'refund',
                         'admin_adjust'
                     )),
    available_delta  INTEGER NOT NULL,
    held_delta       INTEGER NOT NULL DEFAULT 0,
    available_after  INTEGER NOT NULL CHECK (available_after >= 0),
    held_after       INTEGER NOT NULL CHECK (held_after >= 0),
    model_id         TEXT,
    provider_mode    TEXT NOT NULL DEFAULT 'official'
                     CHECK (provider_mode IN ('official', 'byok', 'system')),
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

-- -----------------------------------------------------------------------------
-- 9. human_elo_ratings — Persistent Human-vs-LLM Skill Rating per Game + Overall
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS human_elo_ratings (
    user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game_id          TEXT NOT NULL
                     CHECK (game_id IN (
                         'overall',
                         'pve_gomoku',
                         'pve_gametheory',
                         'pve_debate',
                         'pve_xmas_gift',
                         'pve_blizzard',
                         'pve_magic_tower'
                     )),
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

-- =============================================================================
-- Performance & Uniqueness Indexes
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_sessions_user_id
    ON sessions (user_id);

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
    ON sessions (expires_at);

CREATE INDEX IF NOT EXISTS idx_custom_fighters_owner
    ON custom_ai_fighters (owner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_custom_fighters_public_elo
    ON custom_ai_fighters (game_scope, elo_rating DESC)
    WHERE is_public = 1;

CREATE INDEX IF NOT EXISTS idx_pve_matches_user_created
    ON pve_matches (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pve_matches_guest_created
    ON pve_matches (guest_session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pve_matches_fighter
    ON pve_matches (fighter_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pve_turns_match_turn
    ON pve_turns (match_id, turn_number ASC);

CREATE INDEX IF NOT EXISTS idx_quota_ledger_user_created
    ON quota_ledger (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_quota_ledger_match_id
    ON quota_ledger (match_id);

CREATE INDEX IF NOT EXISTS idx_quota_ledger_open_holds
    ON quota_ledger (hold_expires_at)
    WHERE entry_type = 'hold';

CREATE INDEX IF NOT EXISTS idx_human_elo_leaderboard
    ON human_elo_ratings (game_id, elo_rating DESC, wins DESC);

-- =============================================================================
-- Read-Only Public Views (Zero Auth / Zero Secret Exposure)
-- Uses portable DROP VIEW IF EXISTS + CREATE VIEW for SQLite & PostgreSQL parity.
-- =============================================================================
DROP VIEW IF EXISTS v_pve_human_leaderboard;
CREATE VIEW v_pve_human_leaderboard AS
SELECT
    r.game_id,
    u.id            AS user_id,
    u.username,
    u.display_name,
    r.elo_rating,
    r.peak_elo,
    r.matches_played,
    r.wins,
    r.losses,
    r.draws,
    r.win_streak,
    r.best_win_streak,
    r.updated_at
FROM human_elo_ratings r
JOIN users u ON u.id = r.user_id
WHERE u.status = 'active';

DROP VIEW IF EXISTS v_public_ai_fighters;
CREATE VIEW v_public_ai_fighters AS
SELECT
    f.id            AS fighter_id,
    f.id            AS id,
    f.name,
    f.tagline,
    f.game_scope,
    f.persona_prompt,
    f.provider_mode,
    f.model_id,
    f.temperature,
    f.elo_rating,
    f.elo_rating    AS fighter_elo,
    f.matches_played,
    f.wins,
    f.losses,
    f.draws,
    CASE
        WHEN f.matches_played > 0 THEN ROUND(100.0 * f.wins / f.matches_played, 1)
        ELSE 0.0
    END             AS win_rate,
    f.share_slug,
    u.username      AS creator_username,
    u.display_name  AS creator_display_name,
    f.created_at
FROM custom_ai_fighters f
JOIN users u ON u.id = f.owner_user_id
WHERE f.is_public = 1 AND u.status = 'active';
