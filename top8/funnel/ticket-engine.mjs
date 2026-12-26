/**
 * MotionArena Top-8 S3 (`funnel`) — Anti-Sybil Challenge Ticket Engine
 *
 * Pure Node.js ESM (zero external npm deps).
 * Hard policy boundaries:
 * - NO prediction market, NO betting/wagers/odds, NO merch store.
 * - NO transferable/resellable tickets.
 * - NO free-text I/O channel (`io_mode: "structured_action_enum_only"`).
 * - 4-part anti-Sybil issuance gate:
 *     1. high_reputation_oauth (github/google/orcid, verified, age >= 30d, rep >= 0.70, !flagged)
 *     2. gatekeeper_defeated (DeepSeek-V4.1-Flash or Qwen4-35B, >= 6 valid structured moves)
 *     3. action_entropy_check (Shannon entropy >= 1.2 bits AND >= 3 distinct actions)
 *     4. timing_variance_check (median >= 120ms, stddev >= 80ms, cv >= 0.15)
 * - Tickets are HMAC-SHA256 signed and strictly bound to hashed `account_id`.
 */

import crypto from 'node:crypto';

export const FORBIDDEN_FREE_TEXT_KEYS = Object.freeze([
  'prompt',
  'message',
  'messages',
  'system_prompt',
  'free_text',
  'text',
  'comment',
  'instructions',
  'raw_input',
  'note',
  'chat',
  'content',
  'query',
]);

export const FORBIDDEN_POLICY_KEYS = Object.freeze([
  'bet',
  'wager',
  'odds',
  'market',
  'merch',
  'store',
  'price_usd',
  'transfer_to',
]);

const FORBIDDEN_FREE_TEXT_SET = new Set(FORBIDDEN_FREE_TEXT_KEYS);
const FORBIDDEN_POLICY_SET = new Set(FORBIDDEN_POLICY_KEYS);
const DANGEROUS_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const ALLOWED_GAME_ENUMS = Object.freeze({
  gametheory_trilogy: Object.freeze(['COOPERATE', 'DEFECT', 'PUNISH', 'MATCH', 'SIGNAL']),
  magic_tower: Object.freeze(['MOVE_N', 'MOVE_E', 'MOVE_S', 'MOVE_W', 'USE_KEY', 'ATTACK', 'DRINK_POTION']),
});

export const ALLOWED_STRUCTURED_ACTIONS = Object.freeze([
  'COOPERATE',
  'DEFECT',
  'PUNISH',
  'MATCH',
  'SIGNAL',
  'MOVE_N',
  'MOVE_E',
  'MOVE_S',
  'MOVE_W',
  'USE_KEY',
  'ATTACK',
  'DRINK_POTION',
]);

const ALLOWED_ACTION_SET = new Set(ALLOWED_STRUCTURED_ACTIONS);

export const OFFICIAL_ELIGIBLE_MODELS = Object.freeze([
  'Qwen4-Max',
  'DeepSeek-V4-Pro',
  'Claude Opus 5.5',
  'GPT-6.3',
  'Gemini-4-Neon',
]);

export const GATEKEEPER_MODEL_IDS = Object.freeze([
  'DeepSeek-V4.1-Flash',
  'Qwen4-35B',
]);

const ALLOWED_OAUTH_PROVIDERS = new Set(['github', 'google', 'orcid']);

const THRESHOLDS = Object.freeze({
  min_oauth_age_days: 30,
  min_reputation_score: 0.70,
  min_moves: 6,
  min_entropy_bits: 1.2,
  min_distinct_actions: 3,
  min_median_ms: 120,
  min_stddev_ms: 80,
  min_cv: 0.15,
});

const ISSUE_ALLOWED_KEYS = Object.freeze(['account_id', 'game_id', 'oauth', 'match_proof']);
const OAUTH_ALLOWED_KEYS = new Set(['verified', 'provider', 'account_age_days', 'reputation_score', 'flagged']);
const MATCH_PROOF_ALLOWED_KEYS = new Set([
  'match_id',
  'game_id',
  'defeated_gatekeeper',
  'gatekeeper_model_id',
  'moves',
  'deltas_ms',
  'timestamps_ms',
]);
const REDEEM_ALLOWED_KEYS = Object.freeze(['ticket_id', 'account_id', 'game_id', 'action', 'tick', 'idempotency_key']);
const DEFAULT_TICKET_TTL_MS = 24 * 60 * 60 * 1_000;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Recursively scan payload for forbidden free-text keys, forbidden betting/merch keys,
 * and prototype pollution keys. Free-text keys are checked first across the entire tree.
 */
function scanForbiddenKeys(value, depth = 0, path = '') {
  if (depth > 8 || value === null || typeof value !== 'object') return null;

  let policyHit = null;

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = scanForbiddenKeys(value[i], depth + 1, `${path}[${i}]`);
      if (hit) {
        if (hit.code === 'FREE_TEXT_FORBIDDEN') return hit;
        if (!policyHit) policyHit = hit;
      }
    }
    return policyHit;
  }

  for (const key of Object.keys(value)) {
    const lower = key.toLowerCase();
    const fieldPath = path ? `${path}.${key}` : key;
    if (DANGEROUS_PROTO_KEYS.has(lower) || FORBIDDEN_FREE_TEXT_SET.has(lower)) {
      return {
        ok: false,
        status_code: 400,
        code: 'FREE_TEXT_FORBIDDEN',
        field: fieldPath,
        error: `Forbidden free-text or unsafe field "${fieldPath}". Only structured enum actions and numeric board coordinates are accepted.`,
      };
    }
    if (FORBIDDEN_POLICY_SET.has(lower) && !policyHit) {
      policyHit = {
        ok: false,
        status_code: 400,
        code: 'POLICY_FORBIDDEN',
        field: fieldPath,
        error: `Policy violation on field "${fieldPath}". MotionArena forbids prediction markets, betting/wagers, merch stores, and ticket transfers.`,
      };
    }
    const nested = scanForbiddenKeys(value[key], depth + 1, fieldPath);
    if (nested) {
      if (nested.code === 'FREE_TEXT_FORBIDDEN') return nested;
      if (!policyHit) policyHit = nested;
    }
  }

  return policyHit;
}

export function validateStructuredOnly(payload, allowedKeys = []) {
  if (!isPlainObject(payload)) {
    return {
      ok: false,
      status_code: 400,
      code: 'FREE_TEXT_FORBIDDEN',
      error: 'Request body must be a structured JSON object with allowlisted fields only.',
    };
  }

  const forbidden = scanForbiddenKeys(payload);
  if (forbidden) return forbidden;

  const allowedSet = new Set(allowedKeys);
  for (const key of Object.keys(payload)) {
    if (!allowedSet.has(key)) {
      return {
        ok: false,
        status_code: 400,
        code: 'FREE_TEXT_FORBIDDEN',
        field: key,
        error: `Unexpected extra field "${key}". Arbitrary/free-text fields are strictly rejected.`,
      };
    }
  }

  return { ok: true };
}

export function validateStructuredAction(action, gameId) {
  if (typeof action === 'string') {
    if (!ALLOWED_ACTION_SET.has(action)) {
      return {
        ok: false,
        code: 'INVALID_ACTION',
        error: `Action "${action.slice(0, 32)}" is not in the structured action enum allowlist.`,
      };
    }
    if (gameId === 'gomoku_9x9') {
      return {
        ok: false,
        code: 'INVALID_ACTION',
        error: 'Gomoku 9x9 requires integer coordinates { row: 0..8, col: 0..8 }.',
      };
    }
    if (gameId && ALLOWED_GAME_ENUMS[gameId] && !ALLOWED_GAME_ENUMS[gameId].includes(action)) {
      return {
        ok: false,
        code: 'INVALID_ACTION',
        error: `Action "${action}" is not allowed for game "${gameId}".`,
      };
    }
    return { ok: true, normalized: action, key: action };
  }

  if (isPlainObject(action)) {
    const keys = Object.keys(action);
    if (keys.length !== 2 || !Object.hasOwn(action, 'row') || !Object.hasOwn(action, 'col')) {
      return {
        ok: false,
        code: 'FREE_TEXT_FORBIDDEN',
        error: 'Coordinate action objects must contain strictly { row, col } integers only.',
      };
    }
    const { row, col } = action;
    if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || row > 8 || col < 0 || col > 8) {
      return {
        ok: false,
        code: 'INVALID_ACTION',
        error: 'Gomoku coordinate action requires integer row and col within 0..8.',
      };
    }
    if (gameId && gameId !== 'gomoku_9x9') {
      return {
        ok: false,
        code: 'INVALID_ACTION',
        error: `Coordinate action {row,col} is only valid for gomoku_9x9, not "${gameId}".`,
      };
    }
    return { ok: true, normalized: { row, col }, key: `r${row}c${col}` };
  }

  return {
    ok: false,
    code: 'INVALID_ACTION',
    error: 'Action must be an allowlisted enum string or { row: 0..8, col: 0..8 } object.',
  };
}

export function computeShannonEntropy(keys) {
  if (!Array.isArray(keys) || keys.length === 0) {
    return { entropy_bits: 0, distinct_actions: 0, move_count: 0 };
  }
  const counts = new Map();
  for (const k of keys) {
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const n = keys.length;
  let entropy = 0;
  for (const c of counts.values()) {
    const p = c / n;
    if (p > 0) entropy -= p * Math.log2(p);
  }
  return {
    entropy_bits: Number(entropy.toFixed(4)),
    distinct_actions: counts.size,
    move_count: n,
  };
}

export function computeTimingStats(deltasMs) {
  if (!Array.isArray(deltasMs) || deltasMs.length === 0) {
    return { count: 0, median_ms: 0, mean_ms: 0, stddev_ms: 0, cv: 0 };
  }
  const sorted = [...deltasMs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
  const mean = sorted.reduce((acc, v) => acc + v, 0) / sorted.length;
  const variance = sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / sorted.length;
  const stddev = Math.sqrt(variance);
  const cv = mean > 0 ? stddev / mean : 0;

  return {
    count: sorted.length,
    median_ms: Number(median.toFixed(2)),
    mean_ms: Number(mean.toFixed(2)),
    stddev_ms: Number(stddev.toFixed(2)),
    cv: Number(cv.toFixed(4)),
  };
}

function extractDeltasMs(matchProof) {
  if (Array.isArray(matchProof.deltas_ms)) {
    const valid = [];
    for (const v of matchProof.deltas_ms) {
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: 'deltas_ms entries must be non-negative numbers.' };
      valid.push(v);
    }
    return { ok: true, deltas: valid };
  }
  if (Array.isArray(matchProof.timestamps_ms)) {
    if (matchProof.timestamps_ms.length < 2) {
      return { ok: false, error: 'timestamps_ms must include at least 2 timestamps.' };
    }
    const deltas = [];
    for (let i = 0; i < matchProof.timestamps_ms.length; i += 1) {
      if (!Number.isFinite(matchProof.timestamps_ms[i])) {
        return { ok: false, error: 'timestamps_ms entries must be finite numbers.' };
      }
      if (i > 0) {
        const diff = matchProof.timestamps_ms[i] - matchProof.timestamps_ms[i - 1];
        if (diff < 0) return { ok: false, error: 'timestamps_ms must be monotonically non-decreasing.' };
        deltas.push(diff);
      }
    }
    return { ok: true, deltas };
  }
  return { ok: false, error: 'Missing match_proof.deltas_ms or match_proof.timestamps_ms for timing variance check.' };
}

export function createTicketEngine(opts = {}) {
  const nowFn = typeof opts.nowFn === 'function' ? opts.nowFn : () => Date.now();
  const secret = typeof opts.secret === 'string' && opts.secret.length > 0
    ? opts.secret
    : crypto.randomBytes(32).toString('hex');
  const ttlMs = Number.isFinite(opts.ticketTtlMs) && opts.ticketTtlMs > 0
    ? opts.ticketTtlMs
    : DEFAULT_TICKET_TTL_MS;

  const tickets = new Map(); // ticket_id -> internal ticket record
  const ticketsByAccount = new Map(); // account_hash -> [ticket_id]
  const redemptions = [];

  let issuedCount = 0;
  let redeemedCount = 0;
  const rejectedCounts = {
    FREE_TEXT_FORBIDDEN: 0,
    POLICY_FORBIDDEN: 0,
    LOW_ACTION_ENTROPY: 0,
    LOW_TIMING_VARIANCE: 0,
    SUBHUMAN_LATENCY: 0,
    OAUTH_REPUTATION_FAILED: 0,
    GATEKEEPER_NOT_DEFEATED: 0,
    TRANSFER_BLOCKED: 0,
    INVALID_ACTION: 0,
  };

  function recordRejection(code) {
    if (Object.hasOwn(rejectedCounts, code)) {
      rejectedCounts[code] += 1;
    }
  }

  function hashAccount(accountId) {
    return `acct_${crypto
      .createHmac('sha256', secret)
      .update(`account:${accountId.trim()}`)
      .digest('hex')
      .slice(0, 24)}`;
  }

  function signTicketFields(record) {
    const canonical = [
      record.ticket_id,
      record.account_hash,
      record.tier,
      record.io_mode,
      record.expires_at,
      record.gatekeeper_model_id,
      record.match_id,
    ].join('|');
    return crypto.createHmac('sha256', secret).update(canonical).digest('hex');
  }

  function verifySignature(record) {
    const expected = Buffer.from(signTicketFields(record), 'hex');
    const providedHex = typeof record.signature === 'string'
      ? record.signature.replace(/^hmac-sha256:/, '')
      : '';
    if (!/^[a-f0-9]{64}$/i.test(providedHex)) return false;
    const provided = Buffer.from(providedHex, 'hex');
    return expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
  }

  function clonePublicTicket(record) {
    return {
      ticket_id: record.ticket_id,
      account_hash: record.account_hash,
      transferable: false,
      resellable: false,
      free_text_io: false,
      io_mode: 'structured_action_enum_only',
      tier: 'tier0_official',
      eligible_models: [...OFFICIAL_ELIGIBLE_MODELS],
      uses_remaining: record.uses_remaining,
      max_uses: record.max_uses,
      game_id: record.game_id,
      match_id: record.match_id,
      gatekeeper_model_id: record.gatekeeper_model_id,
      issued_at: record.issued_at,
      expires_at: record.expires_at,
      signature: record.signature,
      anti_sybil_metrics: structuredClone(record.anti_sybil_metrics),
    };
  }

  function issueTicket(payload) {
    // 1. Strict structured-only gate FIRST (free-text / policy / unknown keys).
    const topCheck = validateStructuredOnly(payload, ISSUE_ALLOWED_KEYS);
    if (!topCheck.ok) {
      recordRejection(topCheck.code);
      return topCheck;
    }

    const accountId = payload.account_id;
    if (typeof accountId !== 'string' || accountId.trim().length < 2 || accountId.length > 256) {
      recordRejection('OAUTH_REPUTATION_FAILED');
      return {
        ok: false,
        status_code: 400,
        code: 'OAUTH_REPUTATION_FAILED',
        gate: 'high_reputation_oauth',
        error: 'Valid account_id is required to bind a non-transferable challenge ticket.',
      };
    }

    // Validate nested allowlists strictly.
    if (isPlainObject(payload.oauth)) {
      for (const k of Object.keys(payload.oauth)) {
        if (!OAUTH_ALLOWED_KEYS.has(k)) {
          recordRejection('FREE_TEXT_FORBIDDEN');
          return {
            ok: false,
            status_code: 400,
            code: 'FREE_TEXT_FORBIDDEN',
            field: `oauth.${k}`,
            error: `Unexpected extra field "oauth.${k}".`,
          };
        }
      }
    }
    if (isPlainObject(payload.match_proof)) {
      for (const k of Object.keys(payload.match_proof)) {
        if (!MATCH_PROOF_ALLOWED_KEYS.has(k)) {
          recordRejection('FREE_TEXT_FORBIDDEN');
          return {
            ok: false,
            status_code: 400,
            code: 'FREE_TEXT_FORBIDDEN',
            field: `match_proof.${k}`,
            error: `Unexpected extra field "match_proof.${k}".`,
          };
        }
      }
    }

    // Gate 1: High-reputation OAuth
    const oauth = payload.oauth;
    const provider = typeof oauth?.provider === 'string' ? oauth.provider.toLowerCase() : '';
    const ageDays = Number(oauth?.account_age_days);
    const repScore = Number(oauth?.reputation_score);
    const oauthPassed = Boolean(
      isPlainObject(oauth)
      && oauth.verified === true
      && ALLOWED_OAUTH_PROVIDERS.has(provider)
      && Number.isFinite(ageDays) && ageDays >= THRESHOLDS.min_oauth_age_days
      && Number.isFinite(repScore) && repScore >= THRESHOLDS.min_reputation_score
      && !oauth.flagged,
    );
    if (!oauthPassed) {
      recordRejection('OAUTH_REPUTATION_FAILED');
      return {
        ok: false,
        status_code: 403,
        code: 'OAUTH_REPUTATION_FAILED',
        gate: 'high_reputation_oauth',
        error: 'Requires verified github/google/orcid OAuth, account_age_days >= 30, reputation_score >= 0.70, and unflagged status.',
        thresholds: {
          providers: [...ALLOWED_OAUTH_PROVIDERS],
          min_oauth_age_days: THRESHOLDS.min_oauth_age_days,
          min_reputation_score: THRESHOLDS.min_reputation_score,
        },
      };
    }

    // Gate 2: L1 Flash Gatekeeper defeated
    const matchProof = payload.match_proof;
    const effectiveGameId = typeof payload.game_id === 'string' && payload.game_id.length > 0
      ? payload.game_id
      : (typeof matchProof?.game_id === 'string' ? matchProof.game_id : null);
    const gkModelId = matchProof?.gatekeeper_model_id;
    const matchId = typeof matchProof?.match_id === 'string' ? matchProof.match_id.trim() : '';
    const moves = Array.isArray(matchProof?.moves) ? matchProof.moves : [];

    const gatekeeperPassed = Boolean(
      isPlainObject(matchProof)
      && matchProof.defeated_gatekeeper === true
      && GATEKEEPER_MODEL_IDS.includes(gkModelId)
      && matchId.length > 0 && matchId.length <= 128
      && moves.length >= THRESHOLDS.min_moves,
    );
    if (!gatekeeperPassed) {
      recordRejection('GATEKEEPER_NOT_DEFEATED');
      return {
        ok: false,
        status_code: 403,
        code: 'GATEKEEPER_NOT_DEFEATED',
        gate: 'gatekeeper_defeated',
        error: 'Must defeat an official L1 Flash Gatekeeper (DeepSeek-V4.1-Flash or Qwen4-35B) with >= 6 valid structured moves and non-empty match_id.',
      };
    }

    // Validate every move strictly against allowed structured action enums / {row,col}.
    const actionKeys = [];
    for (let i = 0; i < moves.length; i += 1) {
      const check = validateStructuredAction(moves[i], effectiveGameId);
      if (!check.ok) {
        const rejectionCode = check.code === 'FREE_TEXT_FORBIDDEN' ? 'FREE_TEXT_FORBIDDEN' : 'INVALID_ACTION';
        recordRejection(rejectionCode);
        return {
          ok: false,
          status_code: 400,
          code: rejectionCode,
          gate: 'gatekeeper_defeated',
          move_index: i,
          error: check.error,
        };
      }
      actionKeys.push(check.key);
    }

    // Gate 3: Action Shannon entropy check
    const entropyStats = computeShannonEntropy(actionKeys);
    if (
      entropyStats.entropy_bits < THRESHOLDS.min_entropy_bits
      || entropyStats.distinct_actions < THRESHOLDS.min_distinct_actions
    ) {
      recordRejection('LOW_ACTION_ENTROPY');
      return {
        ok: false,
        status_code: 403,
        code: 'LOW_ACTION_ENTROPY',
        gate: 'action_entropy_check',
        error: `Action sequence rejected as repetitive/macro pattern (entropy ${entropyStats.entropy_bits} < ${THRESHOLDS.min_entropy_bits} bits or distinct actions ${entropyStats.distinct_actions} < ${THRESHOLDS.min_distinct_actions}).`,
        metrics: {
          ...entropyStats,
          threshold_bits: THRESHOLDS.min_entropy_bits,
          min_distinct_actions: THRESHOLDS.min_distinct_actions,
        },
      };
    }

    // Gate 4: Timing variance & human latency check
    const deltasRes = extractDeltasMs(matchProof);
    if (!deltasRes.ok || deltasRes.deltas.length < 3) {
      recordRejection('LOW_TIMING_VARIANCE');
      return {
        ok: false,
        status_code: 403,
        code: 'LOW_TIMING_VARIANCE',
        gate: 'timing_variance_check',
        error: deltasRes.ok ? 'At least 3 inter-move timing deltas are required.' : deltasRes.error,
      };
    }

    const timingStats = computeTimingStats(deltasRes.deltas);
    if (timingStats.median_ms < THRESHOLDS.min_median_ms) {
      recordRejection('SUBHUMAN_LATENCY');
      return {
        ok: false,
        status_code: 403,
        code: 'SUBHUMAN_LATENCY',
        gate: 'timing_variance_check',
        error: `Inter-move median latency (${timingStats.median_ms}ms) is below human threshold (${THRESHOLDS.min_median_ms}ms).`,
        metrics: {
          ...timingStats,
          min_median_ms: THRESHOLDS.min_median_ms,
        },
      };
    }
    if (timingStats.stddev_ms < THRESHOLDS.min_stddev_ms || timingStats.cv < THRESHOLDS.min_cv) {
      recordRejection('LOW_TIMING_VARIANCE');
      return {
        ok: false,
        status_code: 403,
        code: 'LOW_TIMING_VARIANCE',
        gate: 'timing_variance_check',
        error: `Fixed-interval timing pattern rejected (stddev ${timingStats.stddev_ms}ms < ${THRESHOLDS.min_stddev_ms}ms or cv ${timingStats.cv} < ${THRESHOLDS.min_cv}).`,
        metrics: {
          ...timingStats,
          min_stddev_ms: THRESHOLDS.min_stddev_ms,
          min_cv: THRESHOLDS.min_cv,
        },
      };
    }

    // All 4 anti-Sybil gates passed -> issue HMAC-SHA256 signed non-transferable ticket.
    const nowMs = nowFn();
    const accountHash = hashAccount(accountId);
    const ticketId = `tkt_${crypto.randomBytes(9).toString('hex')}`;
    const issuedAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + ttlMs).toISOString();

    const record = {
      ticket_id: ticketId,
      account_hash: accountHash,
      transferable: false,
      resellable: false,
      free_text_io: false,
      io_mode: 'structured_action_enum_only',
      tier: 'tier0_official',
      eligible_models: [...OFFICIAL_ELIGIBLE_MODELS],
      uses_remaining: 1,
      max_uses: 1,
      game_id: effectiveGameId || 'any_official_arena',
      match_id: matchId,
      gatekeeper_model_id: gkModelId,
      issued_at: issuedAt,
      expires_at: expiresAt,
      expires_ms: nowMs + ttlMs,
      anti_sybil_metrics: {
        high_reputation_oauth: {
          passed: true,
          provider,
          account_age_days: ageDays,
          reputation_score: repScore,
        },
        gatekeeper_defeated: {
          passed: true,
          gatekeeper_model_id: gkModelId,
          move_count: moves.length,
          match_id: matchId,
        },
        action_entropy_check: {
          passed: true,
          entropy_bits: entropyStats.entropy_bits,
          threshold_bits: THRESHOLDS.min_entropy_bits,
          distinct_actions: entropyStats.distinct_actions,
        },
        timing_variance_check: {
          passed: true,
          ...timingStats,
          min_median_ms: THRESHOLDS.min_median_ms,
          min_stddev_ms: THRESHOLDS.min_stddev_ms,
          min_cv: THRESHOLDS.min_cv,
        },
      },
      signature: '',
    };
    record.signature = `hmac-sha256:${signTicketFields(record)}`;

    tickets.set(ticketId, record);
    if (!ticketsByAccount.has(accountHash)) ticketsByAccount.set(accountHash, []);
    ticketsByAccount.get(accountHash).push(ticketId);
    issuedCount += 1;

    return {
      ok: true,
      status_code: 200,
      ticket: clonePublicTicket(record),
    };
  }

  function redeemStructuredAction(payload) {
    const check = validateStructuredOnly(payload, REDEEM_ALLOWED_KEYS);
    if (!check.ok) {
      recordRejection(check.code);
      return check;
    }

    const { ticket_id, account_id, game_id, action, tick, idempotency_key } = payload;
    if (typeof ticket_id !== 'string' || !tickets.has(ticket_id)) {
      return {
        ok: false,
        status_code: 404,
        code: 'TICKET_NOT_FOUND',
        error: 'Challenge ticket not found.',
      };
    }

    const record = tickets.get(ticket_id);
    if (!verifySignature(record)) {
      return {
        ok: false,
        status_code: 403,
        code: 'INVALID_SIGNATURE',
        error: 'Ticket integrity signature verification failed.',
      };
    }

    if (typeof account_id !== 'string' || hashAccount(account_id) !== record.account_hash) {
      recordRejection('TRANSFER_BLOCKED');
      return {
        ok: false,
        status_code: 403,
        code: 'TICKET_NON_TRANSFERABLE',
        transferable: false,
        resellable: false,
        error: 'Ticket is bound to a different account and cannot be transferred or shared.',
      };
    }

    const nowMs = nowFn();
    if (nowMs > record.expires_ms) {
      return {
        ok: false,
        status_code: 403,
        code: 'TICKET_EXPIRED',
        error: 'Challenge ticket has expired.',
      };
    }

    if (record.uses_remaining <= 0) {
      return {
        ok: false,
        status_code: 403,
        code: 'TICKET_EXHAUSTED',
        error: 'Challenge ticket has already been redeemed.',
      };
    }

    if (tick !== undefined && (!Number.isInteger(tick) || tick < 0)) {
      recordRejection('INVALID_ACTION');
      return {
        ok: false,
        status_code: 400,
        code: 'INVALID_ACTION',
        error: 'tick must be a non-negative integer when provided.',
      };
    }

    if (idempotency_key !== undefined && (typeof idempotency_key !== 'string' || idempotency_key.length > 128)) {
      recordRejection('INVALID_ACTION');
      return {
        ok: false,
        status_code: 400,
        code: 'INVALID_ACTION',
        error: 'idempotency_key must be a short string (<= 128 chars).',
      };
    }

    const actionCheck = validateStructuredAction(action, game_id);
    if (!actionCheck.ok) {
      const code = actionCheck.code === 'FREE_TEXT_FORBIDDEN' ? 'FREE_TEXT_FORBIDDEN' : 'INVALID_ACTION';
      recordRejection(code);
      return {
        ok: false,
        status_code: 400,
        code,
        error: actionCheck.error,
      };
    }

    record.uses_remaining -= 1;
    redeemedCount += 1;
    const redeemedAt = new Date(nowMs).toISOString();
    const receiptHash = crypto
      .createHash('sha256')
      .update(`${record.ticket_id}|${actionCheck.key}|${redeemedAt}`)
      .digest('hex');

    if (redemptions.length >= 2_000) redemptions.shift();
    redemptions.push({
      ticket_id: record.ticket_id,
      action_key: actionCheck.key,
      game_id: game_id || record.game_id,
      redeemed_at: redeemedAt,
    });

    return {
      ok: true,
      status_code: 200,
      ticket_id: record.ticket_id,
      account_hash: record.account_hash,
      game_id: game_id || record.game_id,
      redeemed_action: actionCheck.normalized,
      io_mode: 'structured_action_enum_only',
      free_text_io: false,
      transferable: false,
      tier: 'tier0_official',
      uses_remaining: record.uses_remaining,
      redeemed_at: redeemedAt,
      receipt_hash: `sha256:${receiptHash}`,
    };
  }

  function attemptTransfer() {
    recordRejection('TRANSFER_BLOCKED');
    return {
      ok: false,
      status_code: 403,
      code: 'TICKET_NON_TRANSFERABLE',
      transferable: false,
      resellable: false,
      error: 'Challenge tickets are strictly non-transferable and non-resellable.',
    };
  }

  function listVault(accountId) {
    if (typeof accountId !== 'string' || accountId.trim().length < 2) {
      return {
        ok: false,
        status_code: 400,
        code: 'INVALID_ACCOUNT',
        error: 'account_id query parameter is required.',
      };
    }
    const accountHash = hashAccount(accountId);
    const ids = ticketsByAccount.get(accountHash) || [];
    const list = [];
    for (const id of ids) {
      const rec = tickets.get(id);
      if (rec) list.push(clonePublicTicket(rec));
    }
    return {
      ok: true,
      status_code: 200,
      account_hash: accountHash,
      transferable: false,
      free_text_io: false,
      tickets: list,
      count: list.length,
    };
  }

  function getPolicy() {
    return {
      prediction_market: false,
      betting: false,
      merch_store: false,
      free_text_io: false,
      transferable: false,
      resellable: false,
      zero_key_custody: true,
      l3_byok_watermark: 'UNVERIFIED CUSTOM HARNESS',
      eligible_models: [...OFFICIAL_ELIGIBLE_MODELS],
      gatekeeper_models: [...GATEKEEPER_MODEL_IDS],
      anti_sybil_gates: {
        high_reputation_oauth: {
          providers: [...ALLOWED_OAUTH_PROVIDERS],
          min_age_days: THRESHOLDS.min_oauth_age_days,
          min_reputation_score: THRESHOLDS.min_reputation_score,
        },
        gatekeeper_defeated: {
          models: [...GATEKEEPER_MODEL_IDS],
          min_moves: THRESHOLDS.min_moves,
        },
        action_entropy_check: {
          min_entropy_bits: THRESHOLDS.min_entropy_bits,
          min_distinct_actions: THRESHOLDS.min_distinct_actions,
        },
        timing_variance_check: {
          min_median_ms: THRESHOLDS.min_median_ms,
          min_stddev_ms: THRESHOLDS.min_stddev_ms,
          min_cv: THRESHOLDS.min_cv,
        },
      },
    };
  }

  function getStats() {
    return {
      issued: issuedCount,
      redeemed: redeemedCount,
      active_tickets: Array.from(tickets.values()).filter((t) => t.uses_remaining > 0).length,
      rejected: { ...rejectedCounts },
    };
  }

  return {
    validateStructuredOnly,
    validateStructuredAction,
    issueTicket,
    redeemStructuredAction,
    attemptTransfer,
    listVault,
    getPolicy,
    getStats,
  };
}
