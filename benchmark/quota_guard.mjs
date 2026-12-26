/**
 * MotionArena v2.0 — Zero-Dependency Dual-Threshold Quota Guard (ESM)
 *
 * Enforces:
 *   1. Remaining pool floor: min(weekly_pct, 5h_pct) >= minPct (default 35%).
 *   2. Daily delta ceiling: max(0, baseWeekly - curWeekly, base5h - cur5h) <= maxDailyDeltaPct (default 8%).
 *   3. Immediate circuit breaker on 429/401/403/quota/auth errors (zero retry storms).
 *   4. Per-account serial execution queue (concurrency === 1 mutex).
 *   5. Strict repo-escape refusal: quota state files MUST NEVER live inside ..
 *   6. Privacy-clean numeric-only snapshots (no email, no home path, no raw_status, no account username).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PUBLIC_REPO_ROOT = '.';

export const DEFAULT_MIN_PCT = 35;
export const DEFAULT_MAX_DAILY_DELTA_PCT = 8;
export const DEFAULT_QUOTA_STATE_PATH = '<LOCAL_BUILD_ARTIFACT>';
export const DEFAULT_AGY_BIN = '<LOCAL_BIN>';
export const DEFAULT_STEP_JITTER_MS = Object.freeze([1500, 4000]);
export const DEFAULT_MATCH_JITTER_MS = Object.freeze([10000, 20000]);

const DEFAULT_PROBE_TIMEOUT_MS = 60000;
const DEFAULT_BREAKER_TTL_MS = 6 * 3600 * 1000;
const STATE_SCHEMA = 'motionarena.quota_state.v1';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function toFinitePct(value) {
  if (value === null || value === undefined || typeof value === 'boolean' || value === '') {
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, n));
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function resolvePathWithExistingRealAncestor(inputPath) {
  const abs = path.resolve(String(inputPath || ''));
  const tail = [];
  let cursor = abs;
  while (true) {
    if (fs.existsSync(cursor)) {
      try {
        const real = fs.realpathSync(cursor);
        return tail.length ? path.join(real, ...tail.reverse()) : real;
      } catch {
        return abs;
      }
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) return abs;
    tail.push(path.basename(cursor));
    cursor = parent;
  }
}

function assertStatePathOutsideRepo(statePath) {
  if (typeof statePath !== 'string' || !statePath.trim()) {
    throw new Error('Quota statePath must be a non-empty string.');
  }
  const resolvedTarget = resolvePathWithExistingRealAncestor(statePath);
  const resolvedRepo = resolvePathWithExistingRealAncestor(PUBLIC_REPO_ROOT);
  const rel = path.relative(resolvedRepo, resolvedTarget);
  if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) {
    throw new Error(
      `Refusing to persist quota state inside public repository (${PUBLIC_REPO_ROOT}). Choose an external path.`,
    );
  }
  // Also guard literal resolved paths in case of unmounted/virtual path spellings.
  const absTarget = path.resolve(statePath);
  const absRepo = path.resolve(PUBLIC_REPO_ROOT);
  const relAbs = path.relative(absRepo, absTarget);
  if (relAbs === '' || (!relAbs.startsWith('..') && !path.isAbsolute(relAbs))) {
    throw new Error(
      `Refusing to persist quota state inside public repository (${PUBLIC_REPO_ROOT}). Choose an external path.`,
    );
  }
  return absTarget;
}

function createEmptyState() {
  return {
    schema: STATE_SCHEMA,
    updated_at: null,
    baselines: {},
    breakers: {},
  };
}

function normalizeStateShape(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyState();
  }
  return {
    ...raw,
    schema: typeof raw.schema === 'string' && raw.schema ? raw.schema : STATE_SCHEMA,
    updated_at: raw.updated_at ?? null,
    baselines: raw.baselines && typeof raw.baselines === 'object' && !Array.isArray(raw.baselines)
      ? raw.baselines
      : {},
    breakers: raw.breakers && typeof raw.breakers === 'object' && !Array.isArray(raw.breakers)
      ? raw.breakers
      : {},
  };
}

function extractJsonObject(text) {
  const s = String(text ?? '').trim();
  if (!s) throw new Error('Empty output from agy-subagent accounts --json');
  try {
    return JSON.parse(s);
  } catch {
    const start = s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(s.slice(start, end + 1));
    }
    throw new Error('Failed to parse JSON from agy-subagent accounts output');
  }
}

function poolFieldNames(family) {
  return family === 'gemini'
    ? { weekly: 'gemini_weekly_pct', fiveHour: 'gemini_5h_pct' }
    : { weekly: 'claude_weekly_pct', fiveHour: 'claude_5h_pct' };
}

function isBreakerActive(state, account, family, dateKey, nowMs) {
  const breakers = state?.breakers;
  if (!breakers || typeof breakers !== 'object') return null;
  const key = `${account}:${family}`;
  const entry = breakers[key];
  if (!entry || entry.active !== true) return null;
  if (Number.isFinite(entry.expires_at) && nowMs >= entry.expires_at) {
    return null;
  }
  if (entry.dateKey && entry.dateKey !== dateKey && !Number.isFinite(entry.expires_at)) {
    return null;
  }
  return entry;
}

// ---------------------------------------------------------------------------
// Exported API
// ---------------------------------------------------------------------------

/**
 * Map a model identifier (display name or CLI slug) to its quota pool family.
 * @param {string} modelId
 * @returns {'gemini' | 'claude_gpt'}
 */
export function detectModelFamily(modelId) {
  const s = String(modelId || '').trim().toLowerCase();
  if (!s) return 'claude_gpt';
  if (/(?:claude|opus|sonnet|haiku|gpt|openai|chatgpt|\bo[134](?:-|$))/.test(s)) {
    return 'claude_gpt';
  }
  if (/(?:gemini|neon|carbon|hydrogen|gemma)/.test(s)) {
    return 'gemini';
  }
  // Conservative default: route unknown identifiers to the tighter pool.
  return 'claude_gpt';
}

/**
 * Return min(weekly_pct, 5h_pct) for an account row and pool family.
 * Returns null if either quota value is missing/invalid so guards fail closed.
 * @param {object} accountRow
 * @param {'gemini' | 'claude_gpt'} family
 * @returns {number | null}
 */
export function getPoolRemainingPct(accountRow, family) {
  if (!accountRow || typeof accountRow !== 'object') return null;
  const { weekly, fiveHour } = poolFieldNames(family);
  const w = toFinitePct(accountRow[weekly]);
  const h = toFinitePct(accountRow[fiveHour]);
  if (w === null || h === null) return null;
  return Math.min(w, h);
}

/**
 * Probe Antigravity account quotas via `agy-subagent accounts --json`.
 * Supports injected `execFn` (sync or async returning JSON string or parsed object).
 */
export async function probeAccounts({
  agyBin = DEFAULT_AGY_BIN,
  timeoutMs = DEFAULT_PROBE_TIMEOUT_MS,
  execFn = null,
} = {}) {
  let raw;
  if (typeof execFn === 'function') {
    raw = await execFn(agyBin, ['accounts', '--json'], { timeout: timeoutMs });
  } else {
    const { stdout } = await execFileAsync(agyBin, ['accounts', '--json'], {
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      encoding: 'utf8',
    });
    raw = stdout;
  }

  const parsed = typeof raw === 'string'
    ? extractJsonObject(raw)
    : (raw && typeof raw === 'object' ? raw : null);

  if (!parsed || !Array.isArray(parsed.accounts)) {
    throw new Error('Invalid probe result: expected object with accounts array');
  }

  return {
    default_account: typeof parsed.default_account === 'string' ? parsed.default_account : null,
    accounts: parsed.accounts,
  };
}

/**
 * Load quota state JSON from an external path (returns empty default if missing).
 */
export function loadQuotaState(statePath = DEFAULT_QUOTA_STATE_PATH) {
  const target = assertStatePathOutsideRepo(statePath);
  if (!fs.existsSync(target)) {
    return createEmptyState();
  }
  const content = fs.readFileSync(target, 'utf8');
  if (!content.trim()) {
    return createEmptyState();
  }
  return normalizeStateShape(JSON.parse(content));
}

/**
 * Atomically persist quota state JSON via tmp + rename.
 * THROWS if statePath resolves inside ..
 */
export function saveQuotaState(state, statePath = DEFAULT_QUOTA_STATE_PATH) {
  const target = assertStatePathOutsideRepo(statePath);
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  const normalized = normalizeStateShape(state);
  const payload = `${JSON.stringify(normalized, null, 2)}\n`;
  const tmpPath = `${target}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}`;
  try {
    fs.writeFileSync(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, target);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup failure; rethrow original error.
    }
    throw err;
  }
  return target;
}

/**
 * Return UTC YYYY-MM-DD key for daily quota baselines.
 */
export function utcDateKey(nowMs = Date.now()) {
  const d = new Date(nowMs);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid timestamp for utcDateKey: ${nowMs}`);
  }
  return d.toISOString().slice(0, 10);
}

/**
 * Freeze the first observed daily quota baseline per account (numeric fields only).
 * Does not lock an entry for a signed-out account whose fields are all null.
 */
export function recordBaselineIfNeeded(state, probeResult, dateKey = utcDateKey(), nowMs = Date.now()) {
  if (!state || typeof state !== 'object') {
    throw new Error('state must be a mutable object');
  }
  if (!state.baselines || typeof state.baselines !== 'object') {
    state.baselines = {};
  }
  if (!state.baselines[dateKey] || typeof state.baselines[dateKey] !== 'object') {
    state.baselines[dateKey] = {};
  }
  const day = state.baselines[dateKey];
  const accounts = Array.isArray(probeResult?.accounts) ? probeResult.accounts : [];
  const recordedAt = new Date(Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now()).toISOString();
  let changed = false;

  for (const row of accounts) {
    if (!row || typeof row.account !== 'string' || !row.account) continue;
    if (day[row.account]) continue;

    const entry = {
      gemini_weekly_pct: toFinitePct(row.gemini_weekly_pct),
      gemini_5h_pct: toFinitePct(row.gemini_5h_pct),
      claude_weekly_pct: toFinitePct(row.claude_weekly_pct),
      claude_5h_pct: toFinitePct(row.claude_5h_pct),
      recorded_at: recordedAt,
    };
    const hasAnyNumeric =
      entry.gemini_weekly_pct !== null ||
      entry.gemini_5h_pct !== null ||
      entry.claude_weekly_pct !== null ||
      entry.claude_5h_pct !== null;
    if (!hasAnyNumeric) continue;

    day[row.account] = entry;
    changed = true;
  }

  if (changed) {
    state.updated_at = recordedAt;
  }
  return day;
}

/**
 * Compute daily drop in percentage points:
 *   max(0, baselineWeekly - currentWeekly, baseline5h - current5h)
 */
export function computeDailyDeltaPct(baselineEntry, currentEntry, family) {
  if (!baselineEntry || !currentEntry) return 0;
  const { weekly, fiveHour } = poolFieldNames(family);
  const bw = toFinitePct(baselineEntry[weekly]);
  const cw = toFinitePct(currentEntry[weekly]);
  const bh = toFinitePct(baselineEntry[fiveHour]);
  const ch = toFinitePct(currentEntry[fiveHour]);

  const dw = bw !== null && cw !== null ? bw - cw : 0;
  const dh = bh !== null && ch !== null ? bh - ch : 0;
  return round2(Math.max(0, dw, dh));
}

/**
 * Evaluate whether a call for `(account, model)` is allowed under both thresholds
 * (floor `>= minPct`, daily delta `<= maxDailyDeltaPct`), sign-in status, and circuit breakers.
 */
export function evaluateQuotaDecision({
  probeResult,
  account = 'auto',
  model = '',
  state = null,
  minPct = DEFAULT_MIN_PCT,
  maxDailyDeltaPct = DEFAULT_MAX_DAILY_DELTA_PCT,
  nowMs = Date.now(),
} = {}) {
  const family = detectModelFamily(model);
  const dateKey = utcDateKey(nowMs);
  const baselineDay = state?.baselines?.[dateKey] || null;
  const accounts = Array.isArray(probeResult?.accounts) ? probeResult.accounts : [];
  const requested = String(account || 'auto').trim();

  const inspectRow = (row) => {
    const alias = typeof row?.account === 'string' && row.account ? row.account : 'unknown';
    const remainingPct = getPoolRemainingPct(row, family);
    const dailyDeltaPct = computeDailyDeltaPct(baselineDay?.[alias], row, family);

    if (!row || row.signed_in !== true) {
      return { eligible: false, account: alias, remainingPct, dailyDeltaPct, reason: 'signed_out' };
    }
    const breaker = isBreakerActive(state, alias, family, dateKey, nowMs);
    if (breaker) {
      return {
        eligible: false,
        account: alias,
        remainingPct,
        dailyDeltaPct,
        reason: `circuit_breaker_tripped:${breaker.reason || 'tripped'}`,
      };
    }
    if (remainingPct === null) {
      return { eligible: false, account: alias, remainingPct: null, dailyDeltaPct, reason: 'quota_unavailable' };
    }
    if (remainingPct < minPct) {
      return {
        eligible: false,
        account: alias,
        remainingPct,
        dailyDeltaPct,
        reason: `below_min_pct:${remainingPct}<${minPct}`,
      };
    }
    if (dailyDeltaPct > maxDailyDeltaPct) {
      return {
        eligible: false,
        account: alias,
        remainingPct,
        dailyDeltaPct,
        reason: `daily_delta_exceeded:${dailyDeltaPct}>${maxDailyDeltaPct}`,
      };
    }
    return { eligible: true, account: alias, remainingPct, dailyDeltaPct, reason: 'ok' };
  };

  if (requested === 'auto' || requested === '') {
    const eligible = [];
    const skipped = [];
    for (const row of accounts) {
      const verdict = inspectRow(row);
      if (verdict.eligible) {
        eligible.push(verdict);
      } else {
        skipped.push({
          account: verdict.account,
          remainingPct: verdict.remainingPct,
          dailyDeltaPct: verdict.dailyDeltaPct,
          reason: verdict.reason,
        });
      }
    }

    if (eligible.length === 0) {
      return {
        ok: false,
        status: 'SKIPPED_QUOTA',
        selectedAccount: null,
        family,
        remainingPct: skipped[0]?.remainingPct ?? null,
        dailyDeltaPct: skipped[0]?.dailyDeltaPct ?? 0,
        reason: skipped.length
          ? skipped.map((s) => `${s.account}:${s.reason}`).join('; ')
          : 'no_accounts_available',
        skipped,
      };
    }

    eligible.sort((a, b) => {
      if (b.remainingPct !== a.remainingPct) return b.remainingPct - a.remainingPct;
      if (a.dailyDeltaPct !== b.dailyDeltaPct) return a.dailyDeltaPct - b.dailyDeltaPct;
      if (probeResult?.default_account === a.account) return -1;
      if (probeResult?.default_account === b.account) return 1;
      return a.account.localeCompare(b.account);
    });

    const best = eligible[0];
    return {
      ok: true,
      status: 'ALLOWED',
      selectedAccount: best.account,
      family,
      remainingPct: best.remainingPct,
      dailyDeltaPct: best.dailyDeltaPct,
      reason: 'ok',
      skipped,
    };
  }

  const targetRow = accounts.find((r) => r?.account === requested);
  if (!targetRow) {
    const skipEntry = {
      account: requested,
      remainingPct: null,
      dailyDeltaPct: 0,
      reason: 'account_not_found',
    };
    return {
      ok: false,
      status: 'SKIPPED_QUOTA',
      selectedAccount: null,
      family,
      remainingPct: null,
      dailyDeltaPct: 0,
      reason: 'account_not_found',
      skipped: [skipEntry],
    };
  }

  const verdict = inspectRow(targetRow);
  if (!verdict.eligible) {
    return {
      ok: false,
      status: 'SKIPPED_QUOTA',
      selectedAccount: null,
      family,
      remainingPct: verdict.remainingPct,
      dailyDeltaPct: verdict.dailyDeltaPct,
      reason: verdict.reason,
      skipped: [{
        account: verdict.account,
        remainingPct: verdict.remainingPct,
        dailyDeltaPct: verdict.dailyDeltaPct,
        reason: verdict.reason,
      }],
    };
  }

  return {
    ok: true,
    status: 'ALLOWED',
    selectedAccount: verdict.account,
    family,
    remainingPct: verdict.remainingPct,
    dailyDeltaPct: verdict.dailyDeltaPct,
    reason: 'ok',
    skipped: [],
  };
}

/**
 * Detect HTTP/API/CLI quota exhaustion, rate-limiting, or auth errors that must
 * immediately trip the circuit breaker with zero retries.
 */
export function isQuotaOrAuthError(errOrResult) {
  if (!errOrResult) return false;

  if (typeof errOrResult === 'object') {
    for (const codeKey of ['status', 'statusCode', 'httpStatus']) {
      const code = Number(errOrResult[codeKey]);
      if (code === 429 || code === 401 || code === 403) {
        return true;
      }
    }
  }

  const parts = [];
  if (typeof errOrResult === 'string') {
    parts.push(errOrResult);
  } else if (typeof errOrResult === 'object') {
    for (const key of ['code', 'name', 'message', 'reason', 'error', 'stderr', 'stdout', 'statusText']) {
      const v = errOrResult[key];
      if (v === undefined || v === null) continue;
      if (typeof v === 'string') {
        parts.push(v);
      } else if (typeof v === 'object') {
        try {
          parts.push(JSON.stringify(v));
        } catch {
          parts.push(String(v));
        }
      } else {
        parts.push(String(v));
      }
    }
  } else {
    parts.push(String(errOrResult));
  }

  const text = parts.join(' ');
  if (!text.trim()) return false;

  const scrubbed = text
    .replace(
      /"?(?:[a-z0-9_]*(?:_ms|_sec|_secs|_seconds?|_tokens?|_bytes?|_id|_count|_cnt|_pct|_score|_hp|_atk|_def|_cost|_idx)|latency|duration|elapsed|timeout|ttl|time|delay|jitter|tokens?|bytes?|size|count|score|seed|port|line|row|col|offset|index|id|turn|step|rank|hp|atk|def|gold|chips|metric|value|num|len|length)"?\s*[:=]\s*(?:429|401|403)\b/gi,
      ' ',
    )
    .replace(
      /\b(?:429|401|403)\s*(?:ms|s|sec|seconds?|min|minutes?|tokens?|bytes?|kb|mb|gb|chars?|pts?|points?|hp|chips)\b/gi,
      ' ',
    );
  const statusRe = /(?:http(?:\/[\d.]+)?|status(?:[_\s-]?code)?|error(?:[_\s-]?code)?|code)["']?\s*[:=\s]\s*(?:429|401|403)\b|^\s*(?:429|401|403)\s*$|(?<![:\w=])(?:429|401|403)\b/i;
  if (statusRe.test(scrubbed)) return true;

  const patternRe = new RegExp(
    [
      'RESOURCE_EXHAUSTED',
      'rate[\\s_-]?limit',
      'too many requests',
      'quota[\\s_-]?exceeded',
      'unauthenticated',
      'not signed in',
      'auth(?:entication|orization)?[\\s_-]?error',
      'login required',
      'invalid[\\s_-]?api[\\s_-]?key',
      'token[\\s_-]?expired',
      'unauthorized',
    ].join('|'),
    'i',
  );
  return patternRe.test(text);
}

/**
 * Trip the circuit breaker for `(account, family)` and persist state if `statePath` is provided.
 */
export function tripCircuitBreaker(
  state,
  {
    account = 'unknown',
    family = 'claude_gpt',
    reason = 'quota_or_auth_error',
    nowMs = Date.now(),
    statePath = null,
    ttlMs = DEFAULT_BREAKER_TTL_MS,
  } = {},
) {
  if (!state || typeof state !== 'object') {
    throw new Error('state must be a mutable object');
  }
  if (!state.breakers || typeof state.breakers !== 'object') {
    state.breakers = {};
  }

  const cleanAccount = String(account || 'unknown').trim() || 'unknown';
  const cleanFamily = family === 'gemini' ? 'gemini' : 'claude_gpt';
  const cleanReason = String(reason || 'quota_or_auth_error').slice(0, 240);
  const key = `${cleanAccount}:${cleanFamily}`;

  const parsedTtlMs = (ttlMs === null || ttlMs === undefined || typeof ttlMs === 'boolean' || ttlMs === '')
    ? DEFAULT_BREAKER_TTL_MS
    : Number(ttlMs);
  const effectiveTtlMs = Number.isFinite(parsedTtlMs) && parsedTtlMs >= 0
    ? parsedTtlMs
    : DEFAULT_BREAKER_TTL_MS;

  state.breakers[key] = {
    active: true,
    account: cleanAccount,
    family: cleanFamily,
    reason: cleanReason,
    dateKey: utcDateKey(nowMs),
    tripped_at: new Date(nowMs).toISOString(),
    expires_at: nowMs + effectiveTtlMs,
  };
  state.updated_at = new Date(nowMs).toISOString();

  if (typeof statePath === 'string' && statePath.trim()) {
    saveQuotaState(state, statePath);
  }

  return {
    ok: false,
    status: 'SKIPPED_QUOTA',
    circuitBroken: true,
    reason: cleanReason,
  };
}

/**
 * Compute an integer jitter duration in milliseconds from `[minMs, maxMs]` inclusive.
 */
export function computeJitterMs(rangeMs = DEFAULT_STEP_JITTER_MS, rng = Math.random) {
  const arr = Array.isArray(rangeMs) ? rangeMs : [rangeMs, rangeMs];
  const lo = Math.max(0, Math.floor(Number(arr[0]) || 0));
  const hi = Math.max(lo, Math.floor(Number(arr[1] ?? lo) || lo));
  if (hi <= lo) return lo;
  const rRaw = typeof rng === 'function' ? Number(rng()) : Math.random();
  const r = Number.isFinite(rRaw) ? Math.max(0, Math.min(0.999999999999, rRaw)) : 0;
  return lo + Math.floor(r * (hi - lo + 1));
}

/**
 * Sleep for a jittered interval when `live` is true. Returns actual ms slept (0 when skipped).
 */
export async function sleepJitter(
  rangeMs = DEFAULT_STEP_JITTER_MS,
  { live = true, rng = Math.random, sleepFn = null } = {},
) {
  if (!live) return 0;
  const ms = computeJitterMs(rangeMs, rng);
  if (ms <= 0) return 0;
  if (typeof sleepFn === 'function') {
    await sleepFn(ms);
  } else {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
  return ms;
}

/**
 * Create a per-account FIFO promise-chain mutex enforcing concurrency === 1 per account.
 */
export function createSerialAccountQueue() {
  const tails = new Map();
  const inFlight = new Map();

  return {
    async run(accountKey, fn) {
      if (typeof fn !== 'function') {
        throw new TypeError('createSerialAccountQueue().run expects a function');
      }
      const key = String(accountKey ?? '').trim() || 'default';
      const prev = tails.get(key) || Promise.resolve();
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      const nextTail = prev.then(() => gate, () => gate);
      tails.set(key, nextTail);

      await prev;
      inFlight.set(key, (inFlight.get(key) || 0) + 1);
      try {
        return await fn();
      } finally {
        const nextCount = Math.max(0, (inFlight.get(key) || 1) - 1);
        if (nextCount === 0) {
          inFlight.delete(key);
        } else {
          inFlight.set(key, nextCount);
        }
        release();
        if (tails.get(key) === nextTail) {
          tails.delete(key);
        }
      }
    },
    getInFlight(accountKey) {
      return inFlight.get(String(accountKey ?? '').trim() || 'default') || 0;
    },
    isBusy(accountKey) {
      return (inFlight.get(String(accountKey ?? '').trim() || 'default') || 0) > 0;
    },
  };
}

/**
 * Build a strictly numeric-only summary with ZERO email, ZERO home path,
 * ZERO raw_status, and ZERO account username/alias strings.
 */
export function formatSanitizedQuotaSnapshot(probeResult) {
  const accounts = Array.isArray(probeResult?.accounts) ? probeResult.accounts : [];
  const pools = accounts.map((row, idx) => ({
    slot: `account_${idx + 1}`,
    signed_in: Boolean(row?.signed_in),
    gemini_weekly_pct: toFinitePct(row?.gemini_weekly_pct),
    gemini_5h_pct: toFinitePct(row?.gemini_5h_pct),
    gemini_remaining_pct: getPoolRemainingPct(row, 'gemini'),
    claude_weekly_pct: toFinitePct(row?.claude_weekly_pct),
    claude_5h_pct: toFinitePct(row?.claude_5h_pct),
    claude_remaining_pct: getPoolRemainingPct(row, 'claude_gpt'),
  }));

  return {
    captured_at: new Date().toISOString(),
    account_count: pools.length,
    signed_in_count: pools.filter((p) => p.signed_in).length,
    pools,
  };
}

/**
 * Stateful convenience wrapper combining probing, external state persistence,
 * dual-threshold checks, circuit breaking, jitter helpers, and serial execution.
 */
export function createQuotaGuard({
  agyBin = DEFAULT_AGY_BIN,
  statePath = DEFAULT_QUOTA_STATE_PATH,
  minPct = DEFAULT_MIN_PCT,
  maxDailyDeltaPct = DEFAULT_MAX_DAILY_DELTA_PCT,
  timeoutMs = DEFAULT_PROBE_TIMEOUT_MS,
  execFn = null,
  rng = Math.random,
  sleepFn = null,
  live = true,
} = {}) {
  const safeStatePath = assertStatePathOutsideRepo(statePath);
  const state = loadQuotaState(safeStatePath);
  const queue = createSerialAccountQueue();
  let lastProbe = null;

  return {
    async probe({ nowMs = Date.now(), recordBaseline = true } = {}) {
      const result = await probeAccounts({ agyBin, timeoutMs, execFn });
      lastProbe = result;
      if (recordBaseline) {
        recordBaselineIfNeeded(state, result, utcDateKey(nowMs), nowMs);
        saveQuotaState(state, safeStatePath);
      }
      return result;
    },

    evaluate({ account = 'auto', model = '', probeResult = lastProbe, nowMs = Date.now() } = {}) {
      return evaluateQuotaDecision({
        probeResult,
        account,
        model,
        state,
        minPct,
        maxDailyDeltaPct,
        nowMs,
      });
    },

    async check({ account = 'auto', model = '', nowMs = Date.now(), refresh = false } = {}) {
      if (!lastProbe || refresh) {
        await this.probe({ nowMs, recordBaseline: true });
      }
      return this.evaluate({ account, model, probeResult: lastProbe, nowMs });
    },

    trip({ account = 'unknown', model = '', family = null, reason = 'quota_or_auth_error', nowMs = Date.now() } = {}) {
      const resolvedFamily = family || detectModelFamily(model);
      return tripCircuitBreaker(state, {
        account,
        family: resolvedFamily,
        reason,
        nowMs,
        statePath: safeStatePath,
      });
    },

    isQuotaOrAuthError,

    runSerial(accountKey, fn) {
      return queue.run(accountKey, fn);
    },

    sleepStep(rangeMs = DEFAULT_STEP_JITTER_MS) {
      return sleepJitter(rangeMs, { live, rng, sleepFn });
    },

    sleepMatch(rangeMs = DEFAULT_MATCH_JITTER_MS) {
      return sleepJitter(rangeMs, { live, rng, sleepFn });
    },

    snapshot(probeResult = lastProbe) {
      return formatSanitizedQuotaSnapshot(probeResult);
    },

    saveState() {
      return saveQuotaState(state, safeStatePath);
    },

    getState() {
      return JSON.parse(JSON.stringify(state));
    },

    getLastProbe() {
      return lastProbe;
    },

    getConfig() {
      return {
        minPct,
        maxDailyDeltaPct,
        statePath: safeStatePath,
        live,
      };
    },
  };
}
