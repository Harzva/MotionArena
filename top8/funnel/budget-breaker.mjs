/**
 * MotionArena Top-8 S3 (`funnel`) — L1 Flash Gatekeeper Budget Breaker & Anonymous Blind Vote
 *
 * Pure Node.js ESM (zero external npm deps).
 * - Integer micro-USD accounting (`1 USD = 1_000_000 microUsd`) prevents floating-point drift
 *   and guarantees zero overspend under 1,000+ concurrent synchronous reservations.
 * - Hard caps: UTC daily cumulative (`$20.00`) AND rolling 60-second window (`$0.50`).
 * - When capped: NEVER returns HTTP 429 error walls and NEVER silently downgrades.
 *   Trips synchronously (<1ms) to graceful HTTP 200 L0 Ghost Policy Cache fallback with
 *   explicit `transition_signal`.
 * - Anonymous blind voting: salted SHA-256 voter hash (zero raw IP/PII stored), 20 votes/UTC day,
 *   strictly 0 points / 0 leaderboard weight / 0 Elo impact, blind labels `"Model A"` / `"Model B"` only.
 */

import crypto from 'node:crypto';

export const DEFAULT_DAILY_CAP_USD = 20.0;
export const DEFAULT_MINUTE_CAP_USD = 0.50;
export const DEFAULT_MAX_DAILY_VOTES = 20;

const MICRO_PER_USD = 1_000_000;
const MINUTE_WINDOW_MS = 60_000;

export const GATEKEEPER_MODELS = Object.freeze([
  Object.freeze({
    model_id: 'DeepSeek-V4.1-Flash',
    label: 'DeepSeek-V4.1-Flash',
    default_cost_usd: 0.004,
    default_cost_micro: 4_000,
    avg_ms_per_step: 420,
    tier: 'tier0_official',
    role: 'L1_flash_gatekeeper',
  }),
  Object.freeze({
    model_id: 'Qwen4-35B',
    label: 'Qwen4-35B',
    default_cost_usd: 0.003,
    default_cost_micro: 3_000,
    avg_ms_per_step: 360,
    tier: 'tier0_official',
    role: 'L1_flash_gatekeeper',
  }),
]);

const GATEKEEPER_MAP = new Map(GATEKEEPER_MODELS.map((m) => [m.model_id, m]));
const MIN_GATEKEEPER_COST_MICRO = Math.min(...GATEKEEPER_MODELS.map((m) => m.default_cost_micro));

const BLIND_MATCHUP_CATALOG = Object.freeze([
  Object.freeze({
    matchup_id: 'blind_matchup_01',
    game_id: 'gomoku_9x9',
    label: 'Blind Duel #01 · Gomoku 9×9 Endgame',
    choices: Object.freeze([
      Object.freeze({ id: 'A', label: 'Model A' }),
      Object.freeze({ id: 'B', label: 'Model B' }),
    ]),
  }),
  Object.freeze({
    matchup_id: 'blind_matchup_02',
    game_id: 'gametheory_trilogy',
    label: 'Blind Duel #02 · GameTheory Trilogy',
    choices: Object.freeze([
      Object.freeze({ id: 'A', label: 'Model A' }),
      Object.freeze({ id: 'B', label: 'Model B' }),
    ]),
  }),
  Object.freeze({
    matchup_id: 'blind_matchup_03',
    game_id: 'magic_tower',
    label: 'Blind Duel #03 · Magic Tower Tactical Floor',
    choices: Object.freeze([
      Object.freeze({ id: 'A', label: 'Model A' }),
      Object.freeze({ id: 'B', label: 'Model B' }),
    ]),
  }),
]);

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{2,64}$/;

function toMicro(usd) {
  return Math.round(usd * MICRO_PER_USD);
}

function microToUsd(micro) {
  return Number((micro / MICRO_PER_USD).toFixed(6));
}

function utcDayKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function msUntilNextUtcMidnight(ms) {
  const d = new Date(ms);
  const nextMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0);
  return Math.max(1_000, nextMidnight - ms);
}

function resolveGatekeeperModel(modelId) {
  if (typeof modelId === 'string' && GATEKEEPER_MAP.has(modelId)) {
    return GATEKEEPER_MAP.get(modelId);
  }
  return GATEKEEPER_MODELS[0]; // DeepSeek-V4.1-Flash ($0.004/turn)
}

function sanitizeMatchupId(matchupId) {
  if (matchupId === undefined || matchupId === null || matchupId === '') {
    return BLIND_MATCHUP_CATALOG[0].matchup_id;
  }
  if (typeof matchupId !== 'string') return null;
  const trimmed = matchupId.trim();
  return SAFE_ID_RE.test(trimmed) ? trimmed : null;
}

export function createBudgetBreaker(opts = {}) {
  const nowFn = typeof opts.nowFn === 'function' ? opts.nowFn : () => Date.now();
  const dailyCapUsd = Number.isFinite(opts.dailyCapUsd) && opts.dailyCapUsd >= 0
    ? opts.dailyCapUsd
    : DEFAULT_DAILY_CAP_USD;
  const minuteCapUsd = Number.isFinite(opts.minuteCapUsd) && opts.minuteCapUsd >= 0
    ? opts.minuteCapUsd
    : DEFAULT_MINUTE_CAP_USD;
  const maxDailyVotes = Number.isInteger(opts.maxDailyVotes) && opts.maxDailyVotes > 0
    ? opts.maxDailyVotes
    : DEFAULT_MAX_DAILY_VOTES;
  const allowPreviewTrip = opts.allowPreviewTrip === true;
  const salt = typeof opts.salt === 'string' && opts.salt.length > 0
    ? opts.salt
    : crypto.randomBytes(24).toString('hex');

  const dailyCapMicro = toMicro(dailyCapUsd);
  const minuteCapMicro = toMicro(minuteCapUsd);

  let currentDay = utcDayKey(nowFn());
  let dailySpentMicro = 0;
  let minuteEntries = []; // [{ ts, micro, reservation_id }]
  let minuteSpentMicro = 0;
  let previewTripMode = null; // only writable when allowPreviewTrip === true

  let totalL1Allowed = 0;
  let totalL0Fallbacks = 0;
  let totalL0FallbacksDailyCap = 0;
  let totalL0FallbacksMinuteCap = 0;
  let seqCounter = 0;

  // Bounded reservation ledger for reconcile(); oldest evicted after day rollover.
  const reservations = new Map();

  // Anonymous blind vote state: ONLY salted SHA-256 voter hashes stored (zero raw voter keys / IPs).
  let voteDay = currentDay;
  const voterCountsToday = new Map(); // voterHash -> integer count
  const matchupTallies = new Map();
  for (const m of BLIND_MATCHUP_CATALOG) {
    matchupTallies.set(m.matchup_id, {
      matchup_id: m.matchup_id,
      game_id: m.game_id,
      label: m.label,
      A: 0,
      B: 0,
    });
  }

  function hashVoter(rawVoterKey) {
    const normalized = typeof rawVoterKey === 'string' && rawVoterKey.trim().length > 0
      ? rawVoterKey.trim()
      : 'anonymous';
    return crypto
      .createHash('sha256')
      .update(`${salt}:blind_voter:${normalized}`)
      .digest('hex');
  }

  function syncClock(nowMs) {
    const day = utcDayKey(nowMs);
    if (day !== currentDay) {
      currentDay = day;
      dailySpentMicro = 0;
      reservations.clear();
    }
    if (day !== voteDay) {
      voteDay = day;
      voterCountsToday.clear();
    }
    const cutoff = nowMs - MINUTE_WINDOW_MS;
    if (minuteEntries.length > 0) {
      let dropIdx = 0;
      while (dropIdx < minuteEntries.length && minuteEntries[dropIdx].ts <= cutoff) {
        minuteSpentMicro -= minuteEntries[dropIdx].micro;
        dropIdx += 1;
      }
      if (dropIdx > 0) {
        minuteEntries = minuteEntries.slice(dropIdx);
      }
      if (minuteSpentMicro < 0) minuteSpentMicro = 0;
    }
    return day;
  }

  function computeBreakerState(requestedCostMicro = MIN_GATEKEEPER_COST_MICRO) {
    if (previewTripMode === 'daily') return 'OPEN_DAILY_CAP';
    if (previewTripMode === 'minute') return 'OPEN_MINUTE_CAP';
    if (dailySpentMicro + requestedCostMicro > dailyCapMicro) return 'OPEN_DAILY_CAP';
    if (minuteSpentMicro + requestedCostMicro > minuteCapMicro) return 'OPEN_MINUTE_CAP';
    return 'CLOSED';
  }

  function computeMinuteRetryAfterMs(nowMs, neededMicro) {
    let freed = 0;
    for (const entry of minuteEntries) {
      freed += entry.micro;
      if (minuteSpentMicro - freed + neededMicro <= minuteCapMicro) {
        return Math.max(100, entry.ts + MINUTE_WINDOW_MS - nowMs);
      }
    }
    return MINUTE_WINDOW_MS;
  }

  function buildSnapshot(nowMs, day) {
    const dailyRemainingMicro = Math.max(0, dailyCapMicro - dailySpentMicro);
    const minuteRemainingMicro = Math.max(0, minuteCapMicro - minuteSpentMicro);
    const breakerState = computeBreakerState(MIN_GATEKEEPER_COST_MICRO);
    return {
      utc_day: day,
      daily_cap_usd: microToUsd(dailyCapMicro),
      daily_spent_usd: microToUsd(dailySpentMicro),
      daily_remaining_usd: microToUsd(dailyRemainingMicro),
      minute_cap_usd: microToUsd(minuteCapMicro),
      minute_spent_usd: microToUsd(minuteSpentMicro),
      minute_remaining_usd: microToUsd(minuteRemainingMicro),
      breaker_state: breakerState,
      total_l1_allowed: totalL1Allowed,
      total_l0_fallbacks: totalL0Fallbacks,
      total_l0_fallbacks_daily_cap: totalL0FallbacksDailyCap,
      total_l0_fallbacks_minute_cap: totalL0FallbacksMinuteCap,
      gatekeeper_models: GATEKEEPER_MODELS.map((m) => ({
        model_id: m.model_id,
        label: m.label,
        default_cost_usd: m.default_cost_usd,
        avg_ms_per_step: m.avg_ms_per_step,
        tier: m.tier,
      })),
    };
  }

  /**
   * Synchronous atomic check-and-reserve. Zero await points -> impossible to overspend
   * under 1,000+ concurrent Node.js HTTP requests.
   */
  function reserveOrFallback(input = {}) {
    const nowMs = nowFn();
    const day = syncClock(nowMs);
    const model = resolveGatekeeperModel(input.model_id);
    const rawEst = Number(input.estimated_cost_usd);
    const costMicro = Number.isFinite(rawEst) && rawEst > 0
      ? toMicro(rawEst)
      : model.default_cost_micro;

    const breakerState = computeBreakerState(costMicro);

    if (breakerState !== 'CLOSED') {
      totalL0Fallbacks += 1;
      let reason;
      let retryAfterMs;
      if (breakerState === 'OPEN_DAILY_CAP') {
        totalL0FallbacksDailyCap += 1;
        reason = `Daily L1 Flash Gatekeeper budget cap ($${dailyCapUsd.toFixed(2)}/day) reached; gracefully routed to $0 L0 Ghost Policy Cache.`;
        retryAfterMs = msUntilNextUtcMidnight(nowMs);
      } else {
        totalL0FallbacksMinuteCap += 1;
        reason = `Rolling 60s L1 Flash Gatekeeper cap ($${minuteCapUsd.toFixed(2)}/min) reached; gracefully routed to $0 L0 Ghost Policy Cache.`;
        retryAfterMs = computeMinuteRetryAfterMs(nowMs, costMicro);
      }

      const snapshot = buildSnapshot(nowMs, day);
      snapshot.breaker_state = breakerState;

      return {
        allowed: false,
        reservation_id: null,
        served_by: 'L0_ghost_cache',
        gatekeeper_model_id: model.model_id,
        gatekeeper_label: model.label,
        reserved_cost_usd: 0,
        fallback_to_l0: true,
        status_code: 200,
        error_wall_429: false,
        silent_fallback: false,
        breaker_state: breakerState,
        reason,
        retry_after_ms: retryAfterMs,
        transition_signal: {
          event: 'budget_breaker_fallback_l0',
          from_layer: 'L1_flash_gatekeeper',
          to_layer: 'L0_ghost_cache',
          silent_fallback: false,
          breaker_state: breakerState,
          reason,
        },
        budget_snapshot: snapshot,
      };
    }

    // Reserve atomically right now before returning.
    seqCounter += 1;
    const reservationId = `res_${day.replaceAll('-', '')}_${seqCounter}_${crypto.randomBytes(4).toString('hex')}`;
    dailySpentMicro += costMicro;
    minuteSpentMicro += costMicro;
    const minuteEntry = { ts: nowMs, micro: costMicro, reservation_id: reservationId };
    minuteEntries.push(minuteEntry);
    totalL1Allowed += 1;

    // Keep reservation ledger bounded to avoid unbounded memory growth on huge floods.
    if (reservations.size >= 5_000) {
      const oldestKey = reservations.keys().next().value;
      if (oldestKey !== undefined) reservations.delete(oldestKey);
    }
    reservations.set(reservationId, {
      reservation_id: reservationId,
      day,
      ts: nowMs,
      reservedMicro: costMicro,
      actualMicro: costMicro,
      minuteEntry,
      reconciled: false,
      model_id: model.model_id,
    });

    return {
      allowed: true,
      reservation_id: reservationId,
      served_by: 'L1_flash_gatekeeper',
      gatekeeper_model_id: model.model_id,
      gatekeeper_label: model.label,
      reserved_cost_usd: microToUsd(costMicro),
      fallback_to_l0: false,
      status_code: 200,
      error_wall_429: false,
      silent_fallback: false,
      breaker_state: 'CLOSED',
      budget_snapshot: buildSnapshot(nowMs, day),
    };
  }

  /**
   * Reconcile a prior reservation with actual provider cost, safely clamped so spend
   * never goes negative or exceeds the daily/minute hard caps.
   */
  function reconcile(reservationId, actualCostUsd) {
    const nowMs = nowFn();
    const day = syncClock(nowMs);
    const res = reservations.get(reservationId);
    if (!res) {
      return { ok: false, code: 'RESERVATION_NOT_FOUND', budget_snapshot: buildSnapshot(nowMs, day) };
    }

    const rawActual = Number(actualCostUsd);
    const requestedMicro = Number.isFinite(rawActual) && rawActual > 0 ? toMicro(rawActual) : 0;

    if (res.day !== day) {
      res.reconciled = true;
      return {
        ok: true,
        reservation_id: reservationId,
        previous_cost_usd: microToUsd(res.actualMicro),
        reconciled_cost_usd: microToUsd(res.actualMicro),
        budget_snapshot: buildSnapshot(nowMs, day),
      };
    }

    const baseDailyWithoutThis = Math.max(0, dailySpentMicro - res.actualMicro);
    const maxDailyAllowed = Math.max(0, dailyCapMicro - baseDailyWithoutThis);

    const entryIdx = minuteEntries.indexOf(res.minuteEntry);
    const inMinuteWindow = entryIdx !== -1;
    let maxMinuteAllowed = Number.MAX_SAFE_INTEGER;
    if (inMinuteWindow) {
      const baseMinuteWithoutThis = Math.max(0, minuteSpentMicro - res.minuteEntry.micro);
      maxMinuteAllowed = Math.max(0, minuteCapMicro - baseMinuteWithoutThis);
    }

    const clampedMicro = Math.max(0, Math.min(requestedMicro, maxDailyAllowed, maxMinuteAllowed));
    const prevMicro = res.actualMicro;
    dailySpentMicro = baseDailyWithoutThis + clampedMicro;
    res.actualMicro = clampedMicro;
    res.reconciled = true;

    if (inMinuteWindow) {
      const baseMinuteWithoutThis = Math.max(0, minuteSpentMicro - res.minuteEntry.micro);
      res.minuteEntry.micro = clampedMicro;
      minuteSpentMicro = baseMinuteWithoutThis + clampedMicro;
    }

    return {
      ok: true,
      reservation_id: reservationId,
      previous_cost_usd: microToUsd(prevMicro),
      reconciled_cost_usd: microToUsd(clampedMicro),
      budget_snapshot: buildSnapshot(nowMs, day),
    };
  }

  /**
   * Read-only simulation payload for UI preview. NEVER mutates real global budget state!
   */
  function buildSimulatedFallback(mode = 'minute') {
    const nowMs = nowFn();
    const day = syncClock(nowMs);
    const normalizedMode = mode === 'daily' ? 'daily' : 'minute';
    const breakerState = normalizedMode === 'daily' ? 'OPEN_DAILY_CAP' : 'OPEN_MINUTE_CAP';
    const reason = normalizedMode === 'daily'
      ? `Simulated preview: Daily L1 Flash Gatekeeper cap ($${dailyCapUsd.toFixed(2)}/day) hit. Real budget untouched.`
      : `Simulated preview: Rolling 60s L1 Flash Gatekeeper cap ($${minuteCapUsd.toFixed(2)}/min) hit. Real budget untouched.`;
    const retryAfterMs = normalizedMode === 'daily' ? msUntilNextUtcMidnight(nowMs) : MINUTE_WINDOW_MS;

    return {
      ok: true,
      simulated: true,
      mutated_real_budget: false,
      allowed: false,
      served_by: 'L0_ghost_cache',
      gatekeeper_model_id: GATEKEEPER_MODELS[0].model_id,
      gatekeeper_label: GATEKEEPER_MODELS[0].label,
      reserved_cost_usd: 0,
      fallback_to_l0: true,
      status_code: 200,
      error_wall_429: false,
      silent_fallback: false,
      breaker_state: breakerState,
      reason,
      retry_after_ms: retryAfterMs,
      transition_signal: {
        event: 'budget_breaker_fallback_l0',
        from_layer: 'L1_flash_gatekeeper',
        to_layer: 'L0_ghost_cache',
        silent_fallback: false,
        breaker_state: breakerState,
        simulated: true,
        reason,
      },
      budget_snapshot: {
        ...buildSnapshot(nowMs, day),
        simulated_daily_spent_usd: normalizedMode === 'daily' ? microToUsd(dailyCapMicro) : microToUsd(dailySpentMicro),
        simulated_minute_spent_usd: normalizedMode === 'minute' ? microToUsd(minuteCapMicro) : microToUsd(minuteSpentMicro),
        simulated_breaker_state: breakerState,
      },
    };
  }

  /**
   * Optional test-only trip helper (disabled by default in production).
   */
  function forceTripForPreview(mode = null) {
    if (!allowPreviewTrip) {
      return { ok: false, code: 'PREVIEW_TRIP_DISABLED', error: 'allowPreviewTrip is false in production mode.' };
    }
    if (mode === 'daily' || mode === 'minute') {
      previewTripMode = mode;
    } else {
      previewTripMode = null;
    }
    const nowMs = nowFn();
    return { ok: true, preview_trip_mode: previewTripMode, budget_snapshot: buildSnapshot(nowMs, syncClock(nowMs)) };
  }

  function getStatus() {
    const nowMs = nowFn();
    return buildSnapshot(nowMs, syncClock(nowMs));
  }

  function formatTally(record) {
    const total = record.A + record.B;
    const pctA = total > 0 ? Number(((record.A / total) * 100).toFixed(1)) : 0;
    const pctB = total > 0 ? Number(((record.B / total) * 100).toFixed(1)) : 0;
    return {
      matchup_id: record.matchup_id,
      game_id: record.game_id,
      label: record.label,
      A: record.A,
      B: record.B,
      total,
      pct_a: pctA,
      pct_b: pctB,
      points_awarded: 0,
      leaderboard_weight: 0,
      affects_elo: false,
      blind_models_revealed: false,
      choices: [
        { id: 'A', label: 'Model A', votes: record.A, pct: pctA },
        { id: 'B', label: 'Model B', votes: record.B, pct: pctB },
      ],
    };
  }

  function getBlindVoteTallies(matchupId) {
    if (matchupId !== undefined && matchupId !== null && matchupId !== '') {
      const safeId = sanitizeMatchupId(matchupId);
      if (!safeId) return null;
      const existing = matchupTallies.get(safeId);
      if (!existing) {
        return formatTally({
          matchup_id: safeId,
          game_id: 'unknown',
          label: `Blind Duel · ${safeId}`,
          A: 0,
          B: 0,
        });
      }
      return formatTally(existing);
    }
    return Array.from(matchupTallies.values(), formatTally);
  }

  function getBlindVoteStatus(voterKey) {
    const nowMs = nowFn();
    const day = syncClock(nowMs);
    const voterHash = hashVoter(voterKey);
    const used = voterCountsToday.get(voterHash) || 0;
    return {
      utc_day: day,
      voter_hash: `v_${voterHash.slice(0, 16)}`,
      votes_used_today: used,
      remaining_votes: Math.max(0, maxDailyVotes - used),
      max_daily_votes: maxDailyVotes,
      points_awarded: 0,
      leaderboard_weight: 0,
      affects_elo: false,
      blind_models_revealed: false,
      pii_stored: false,
    };
  }

  function castBlindVote({ voter_key, matchup_id, choice_id } = {}) {
    const nowMs = nowFn();
    const day = syncClock(nowMs);
    const safeMatchupId = sanitizeMatchupId(matchup_id);
    if (!safeMatchupId) {
      return {
        ok: false,
        status_code: 400,
        code: 'INVALID_MATCHUP',
        error: 'Invalid matchup_id format.',
        points_awarded: 0,
        leaderboard_weight: 0,
        affects_elo: false,
        blind_models_revealed: false,
      };
    }

    if (choice_id !== 'A' && choice_id !== 'B') {
      return {
        ok: false,
        status_code: 400,
        code: 'INVALID_CHOICE',
        error: 'Blind vote choice_id must be strictly "A" ("Model A") or "B" ("Model B").',
        points_awarded: 0,
        leaderboard_weight: 0,
        affects_elo: false,
        blind_models_revealed: false,
      };
    }

    const voterHash = hashVoter(voter_key);
    const currentCount = voterCountsToday.get(voterHash) || 0;

    if (currentCount >= maxDailyVotes) {
      return {
        ok: false,
        status_code: 200,
        code: 'DAILY_VOTE_LIMIT_REACHED',
        error: `Daily anonymous blind vote limit reached (${maxDailyVotes}/day). Resets at 00:00 UTC.`,
        utc_day: day,
        voter_hash: `v_${voterHash.slice(0, 16)}`,
        votes_used_today: currentCount,
        remaining_votes: 0,
        max_daily_votes: maxDailyVotes,
        points_awarded: 0,
        leaderboard_weight: 0,
        affects_elo: false,
        blind_models_revealed: false,
      };
    }

    const nextCount = currentCount + 1;
    voterCountsToday.set(voterHash, nextCount);

    let record = matchupTallies.get(safeMatchupId);
    if (!record) {
      record = {
        matchup_id: safeMatchupId,
        game_id: 'custom',
        label: `Blind Duel · ${safeMatchupId}`,
        A: 0,
        B: 0,
      };
      matchupTallies.set(safeMatchupId, record);
    }
    record[choice_id] += 1;

    const voteId = `bv_${day.replaceAll('-', '')}_${crypto.randomBytes(6).toString('hex')}`;
    return {
      ok: true,
      status_code: 200,
      vote_id: voteId,
      utc_day: day,
      voter_hash: `v_${voterHash.slice(0, 16)}`,
      matchup_id: safeMatchupId,
      choice_id,
      choice_label: choice_id === 'A' ? 'Model A' : 'Model B',
      votes_used_today: nextCount,
      remaining_votes: Math.max(0, maxDailyVotes - nextCount),
      max_daily_votes: maxDailyVotes,
      points_awarded: 0,
      leaderboard_weight: 0,
      affects_elo: false,
      blind_models_revealed: false,
      pii_stored: false,
      tally: formatTally(record),
    };
  }

  return {
    reserveOrFallback,
    reconcile,
    buildSimulatedFallback,
    forceTripForPreview,
    getStatus,
    castBlindVote,
    getBlindVoteStatus,
    getBlindVoteTallies,
  };
}
