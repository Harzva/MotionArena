/**
 * MotionArena Top8 Radar — Dual-Clock Engine & Hard-Fuse Safety Guard
 *
 * Pure Node.js ESM (zero external npm dependencies).
 * Provides:
 * 1. Tracked timer & AbortSignal listener registry with zero-leak reporting
 * 2. Turn-based tactical chess-clock bank accountant (45s bank + 50ms grace)
 * 3. Hard-fuse promise executor (deadline + graceMs, swallows late rejections)
 * 4. Realtime fixed-timestep dual-rate micro-clock (60Hz physics / 1Hz policy)
 * 5. A/B drift guard (strict >15% abandon or >5% timeout reroute/halt)
 * 6. Deterministic 30% 60s hang-injection simulation harness
 * 7. JSON telemetry snapshot builder for radar payloads & REST routes
 */

export const CLOCK_DEFAULTS = Object.freeze({
  TACTICAL_BANK_MS: 45_000,
  HARD_GRACE_MS: 50,
  REALTIME_HZ: 60,
  MICRO_POLICY_HZ: 1,
  ABANDON_RATE_THRESHOLD: 0.15,
  TIMEOUT_RATE_THRESHOLD: 0.05,
});

const FLOAT_EPS = 1e-6;

function roundMs(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1000) / 1000;
}

function nowHighRes() {
  if (typeof globalThis.performance?.now === "function") {
    return globalThis.performance.now();
  }
  return Date.now();
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeNonNegativeMs(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function normalizePositiveNumber(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

/**
 * Tracks active timers and AbortSignal listeners for deterministic leak checks.
 */
export function createClockRegistry() {
  const activeTimers = new Map();
  const activeListeners = new Map();
  let totalTimersCreated = 0;
  let totalTimersCleared = 0;
  let totalListenersAdded = 0;
  let totalListenersRemoved = 0;
  let nextTokenId = 1;

  function markTimerCleared(token) {
    const entry = activeTimers.get(token);
    if (!entry) return null;
    activeTimers.delete(token);
    totalTimersCleared += 1;
    return entry;
  }

  function setTimeoutTracked(fn, delayMs, opts = {}) {
    if (typeof fn !== "function") {
      throw new TypeError("setTimeout callback must be a function");
    }
    const token = nextTokenId++;
    const safeDelay = normalizeNonNegativeMs(delayMs, 0);
    const id = globalThis.setTimeout(() => {
      markTimerCleared(token);
      fn();
    }, safeDelay);
    if (opts?.unref && typeof id?.unref === "function") {
      id.unref();
    }
    activeTimers.set(token, { id, kind: "timeout" });
    totalTimersCreated += 1;
    return token;
  }

  function clearTimeoutTracked(token) {
    if (token == null) return false;
    const entry = markTimerCleared(token);
    if (!entry) return false;
    globalThis.clearTimeout(entry.id);
    return true;
  }

  function setIntervalTracked(fn, delayMs, opts = {}) {
    if (typeof fn !== "function") {
      throw new TypeError("setInterval callback must be a function");
    }
    const token = nextTokenId++;
    const safeDelay = Math.max(1, normalizeNonNegativeMs(delayMs, 16));
    const id = globalThis.setInterval(() => {
      fn();
    }, safeDelay);
    if (opts?.unref && typeof id?.unref === "function") {
      id.unref();
    }
    activeTimers.set(token, { id, kind: "interval" });
    totalTimersCreated += 1;
    return token;
  }

  function clearIntervalTracked(token) {
    if (token == null) return false;
    const entry = markTimerCleared(token);
    if (!entry) return false;
    globalThis.clearInterval(entry.id);
    return true;
  }

  function addAbortListener(signal, handler, opts = {}) {
    if (!signal || typeof signal.addEventListener !== "function") {
      return null;
    }
    if (typeof handler !== "function") {
      throw new TypeError("abort listener must be a function");
    }
    const token = nextTokenId++;
    const once = Boolean(opts?.once);
    const wrapped = (event) => {
      if (once && activeListeners.has(token)) {
        activeListeners.delete(token);
        totalListenersRemoved += 1;
      }
      handler(event);
    };
    signal.addEventListener("abort", wrapped, once ? { once: true } : undefined);
    activeListeners.set(token, { signal, wrapped });
    totalListenersAdded += 1;
    return token;
  }

  function removeAbortListener(token) {
    if (token == null) return false;
    const entry = activeListeners.get(token);
    if (!entry) return false;
    activeListeners.delete(token);
    if (typeof entry.signal?.removeEventListener === "function") {
      entry.signal.removeEventListener("abort", entry.wrapped);
    }
    totalListenersRemoved += 1;
    return true;
  }

  function disposeAll() {
    for (const [token, entry] of [...activeTimers.entries()]) {
      activeTimers.delete(token);
      totalTimersCleared += 1;
      if (entry.kind === "interval") {
        globalThis.clearInterval(entry.id);
      } else {
        globalThis.clearTimeout(entry.id);
      }
    }
    for (const [token, entry] of [...activeListeners.entries()]) {
      activeListeners.delete(token);
      totalListenersRemoved += 1;
      if (typeof entry.signal?.removeEventListener === "function") {
        entry.signal.removeEventListener("abort", entry.wrapped);
      }
    }
  }

  function getLeakReport() {
    const activeTimersCount = activeTimers.size;
    const activeListenersCount = activeListeners.size;
    return {
      active_timers: activeTimersCount,
      active_abort_listeners: activeListenersCount,
      total_timers_created: totalTimersCreated,
      total_timers_cleared: totalTimersCleared,
      total_listeners_added: totalListenersAdded,
      total_listeners_removed: totalListenersRemoved,
      zero_leak: activeTimersCount === 0 && activeListenersCount === 0,
    };
  }

  return {
    setTimeout: setTimeoutTracked,
    clearTimeout: clearTimeoutTracked,
    setInterval: setIntervalTracked,
    clearInterval: clearIntervalTracked,
    addAbortListener,
    removeAbortListener,
    disposeAll,
    getLeakReport,
  };
}

let globalClockRegistry = null;

export function getGlobalClockRegistry() {
  if (!globalClockRegistry) {
    globalClockRegistry = createClockRegistry();
  }
  return globalClockRegistry;
}

/**
 * Full chess-clock bank accountant for turn-based tactical matches.
 */
export function createTacticalClock({
  bankMs = CLOCK_DEFAULTS.TACTICAL_BANK_MS,
  graceMs = CLOCK_DEFAULTS.HARD_GRACE_MS,
  perMoveCapMs = CLOCK_DEFAULTS.TACTICAL_BANK_MS,
  seats = ["A", "B"],
  now = () => Date.now(),
} = {}) {
  const safeBankMs = normalizeNonNegativeMs(bankMs, CLOCK_DEFAULTS.TACTICAL_BANK_MS);
  const safeGraceMs = normalizeNonNegativeMs(graceMs, CLOCK_DEFAULTS.HARD_GRACE_MS);
  const safePerMoveCapMs = normalizeNonNegativeMs(perMoveCapMs, safeBankMs);
  const seatIds = Array.isArray(seats) && seats.length > 0 ? [...new Set(seats.map(String))] : ["A", "B"];

  const stateBySeat = new Map();
  for (const rawId of seatIds) {
    const seatId = String(rawId);
    stateBySeat.set(seatId, {
      seatId,
      remainingMs: safeBankMs,
      turnStartedAt: null,
      turnBudgetMs: 0,
      turnsTaken: 0,
      totalSpentMs: 0,
      lastMoveMs: 0,
      bankExpired: false,
      lastTurnTimedOut: false,
    });
  }

  function requireSeat(seatId) {
    const key = String(seatId);
    const seat = stateBySeat.get(key);
    if (!seat) {
      throw new Error(`Unknown tactical clock seat: ${key}`);
    }
    return seat;
  }

  function getElapsedOnActiveTurn(seat) {
    if (seat.turnStartedAt === null) return 0;
    return Math.max(0, now() - seat.turnStartedAt);
  }

  function getRemainingMs(seatId) {
    const seat = requireSeat(seatId);
    if (seat.turnStartedAt === null) return roundMs(seat.remainingMs);
    return roundMs(Math.max(0, seat.remainingMs - getElapsedOnActiveTurn(seat)));
  }

  function getDeadlineMs(seatId) {
    const seat = requireSeat(seatId);
    if (seat.turnStartedAt === null) return null;
    return roundMs(seat.turnStartedAt + seat.turnBudgetMs);
  }

  function isExpired(seatId) {
    const seat = requireSeat(seatId);
    if (seat.bankExpired || seat.remainingMs <= 0) return true;
    if (seat.turnStartedAt !== null) {
      return getElapsedOnActiveTurn(seat) >= seat.turnBudgetMs;
    }
    return false;
  }

  function startTurn(seatId) {
    const seat = requireSeat(seatId);
    if (seat.turnStartedAt === null) {
      seat.turnStartedAt = now();
      seat.turnBudgetMs = Math.min(seat.remainingMs, safePerMoveCapMs);
    }
    const deadlineMs = seat.turnStartedAt + seat.turnBudgetMs;
    return {
      seat_id: seat.seatId,
      started_at_ms: roundMs(seat.turnStartedAt),
      remaining_ms: getRemainingMs(seat.seatId),
      turn_budget_ms: roundMs(seat.turnBudgetMs),
      deadline_ms: roundMs(deadlineMs),
      hard_fuse_deadline_ms: roundMs(deadlineMs + safeGraceMs),
      grace_ms: safeGraceMs,
      expired: isExpired(seat.seatId),
    };
  }

  function stopTurn(seatId) {
    const seat = requireSeat(seatId);
    if (seat.turnStartedAt === null) {
      return {
        seat_id: seat.seatId,
        elapsed_ms: 0,
        remaining_ms: roundMs(seat.remainingMs),
        expired: seat.bankExpired || seat.remainingMs <= 0,
        timed_out_turn: false,
        exceeded_hard_fuse: false,
        total_spent_ms: roundMs(seat.totalSpentMs),
        turns_taken: seat.turnsTaken,
      };
    }

    const elapsedMs = getElapsedOnActiveTurn(seat);
    const turnBudgetMs = seat.turnBudgetMs;
    const timedOutTurn = elapsedMs > turnBudgetMs;
    const exceededHardFuse = elapsedMs >= turnBudgetMs + safeGraceMs;

    seat.remainingMs = Math.max(0, seat.remainingMs - elapsedMs);
    seat.totalSpentMs += elapsedMs;
    seat.lastMoveMs = elapsedMs;
    seat.turnsTaken += 1;
    seat.bankExpired = seat.remainingMs <= 0;
    seat.lastTurnTimedOut = timedOutTurn;
    seat.turnStartedAt = null;
    seat.turnBudgetMs = 0;

    return {
      seat_id: seat.seatId,
      elapsed_ms: roundMs(elapsedMs),
      remaining_ms: roundMs(seat.remainingMs),
      expired: seat.bankExpired,
      timed_out_turn: timedOutTurn,
      exceeded_hard_fuse: exceededHardFuse,
      total_spent_ms: roundMs(seat.totalSpentMs),
      turns_taken: seat.turnsTaken,
    };
  }

  function resetSeat(seatId) {
    const seat = requireSeat(seatId);
    seat.remainingMs = safeBankMs;
    seat.turnStartedAt = null;
    seat.turnBudgetMs = 0;
    seat.turnsTaken = 0;
    seat.totalSpentMs = 0;
    seat.lastMoveMs = 0;
    seat.bankExpired = false;
    seat.lastTurnTimedOut = false;
    return {
      seat_id: seat.seatId,
      remaining_ms: roundMs(seat.remainingMs),
      running: false,
      expired: false,
      turns_taken: 0,
      total_spent_ms: 0,
      last_move_ms: 0,
    };
  }

  function snapshot() {
    const seatsOut = {};
    const activeSeats = [];
    for (const [seatId, seat] of stateBySeat.entries()) {
      const running = seat.turnStartedAt !== null;
      if (running) activeSeats.push(seatId);
      const deadlineMs = running ? seat.turnStartedAt + seat.turnBudgetMs : null;
      seatsOut[seatId] = {
        seat_id: seatId,
        running,
        bank_ms: safeBankMs,
        grace_ms: safeGraceMs,
        per_move_cap_ms: safePerMoveCapMs,
        remaining_ms: getRemainingMs(seatId),
        turn_budget_ms: running ? roundMs(seat.turnBudgetMs) : null,
        deadline_ms: deadlineMs === null ? null : roundMs(deadlineMs),
        hard_fuse_deadline_ms: deadlineMs === null ? null : roundMs(deadlineMs + safeGraceMs),
        expired: isExpired(seatId),
        bank_expired: seat.bankExpired || seat.remainingMs <= 0,
        last_turn_timed_out: seat.lastTurnTimedOut,
        turns_taken: seat.turnsTaken,
        total_spent_ms: roundMs(seat.totalSpentMs),
        last_move_ms: roundMs(seat.lastMoveMs),
      };
    }
    return {
      clock_mode: "turn_tactical",
      bank_ms: safeBankMs,
      grace_ms: safeGraceMs,
      per_move_cap_ms: safePerMoveCapMs,
      active_seats: activeSeats,
      seats: seatsOut,
    };
  }

  return {
    startTurn,
    stopTurn,
    getRemainingMs,
    getDeadlineMs,
    isExpired,
    resetSeat,
    snapshot,
  };
}

/**
 * Executes fn(internalSignal) under a single tracked setTimeout fuse at timeoutMs + graceMs.
 * Guarantees timer & abort-listener cleanup and swallows late rejections on orphaned promises.
 */
export async function runWithHardFuse(
  fn,
  {
    timeoutMs = CLOCK_DEFAULTS.TACTICAL_BANK_MS,
    graceMs = CLOCK_DEFAULTS.HARD_GRACE_MS,
    signal = null,
    label = "step",
    registry = getGlobalClockRegistry(),
  } = {},
) {
  if (typeof fn !== "function") {
    throw new TypeError("runWithHardFuse requires a function");
  }
  const safeTimeoutMs = normalizeNonNegativeMs(timeoutMs, CLOCK_DEFAULTS.TACTICAL_BANK_MS);
  const safeGraceMs = normalizeNonNegativeMs(graceMs, CLOCK_DEFAULTS.HARD_GRACE_MS);
  const fuseDeadlineMs = safeTimeoutMs + safeGraceMs;
  const startMs = nowHighRes();

  if (signal?.aborted) {
    return {
      ok: false,
      timed_out: false,
      aborted: true,
      reason: "ABORTED",
      elapsed_ms: roundMs(Math.max(0, nowHighRes() - startMs)),
      budget_ms: safeTimeoutMs,
      grace_ms: safeGraceMs,
      fuse_deadline_ms: fuseDeadlineMs,
      label,
    };
  }

  const internalController = new AbortController();
  let fuseTimerToken = null;
  let abortListenerToken = null;
  let settled = false;
  let resolveResult = null;

  const cleanup = () => {
    if (fuseTimerToken !== null) {
      registry.clearTimeout(fuseTimerToken);
      fuseTimerToken = null;
    }
    if (abortListenerToken !== null) {
      registry.removeAbortListener(abortListenerToken);
      abortListenerToken = null;
    }
  };

  const settleOnce = (payload) => {
    if (settled) return;
    settled = true;
    cleanup();
    resolveResult(payload);
  };

  const abortInternalSafely = (reason) => {
    if (internalController.signal.aborted) return;
    try {
      internalController.abort(reason);
    } catch {
      // Never let a misbehaving downstream abort listener bypass fuse settlement.
    }
  };

  const resultPromise = new Promise((resolve) => {
    resolveResult = resolve;
  });

  try {
    if (signal) {
      abortListenerToken = registry.addAbortListener(
        signal,
        () => {
          abortInternalSafely(signal.reason ?? new Error("ABORTED"));
          settleOnce({
            ok: false,
            timed_out: false,
            aborted: true,
            reason: "ABORTED",
            elapsed_ms: roundMs(Math.max(0, nowHighRes() - startMs)),
            budget_ms: safeTimeoutMs,
            grace_ms: safeGraceMs,
            fuse_deadline_ms: fuseDeadlineMs,
            label,
          });
        },
        { once: true },
      );
    }

    fuseTimerToken = registry.setTimeout(() => {
      abortInternalSafely(new Error(`HARD_FUSE_DEADLINE: ${label} exceeded ${fuseDeadlineMs}ms`));
      settleOnce({
        ok: false,
        timed_out: true,
        reason: "HARD_FUSE_DEADLINE",
        elapsed_ms: roundMs(Math.max(0, nowHighRes() - startMs)),
        budget_ms: safeTimeoutMs,
        grace_ms: safeGraceMs,
        fuse_deadline_ms: fuseDeadlineMs,
        label,
      });
    }, fuseDeadlineMs);

    let callResult;
    try {
      callResult = fn(internalController.signal);
    } catch (err) {
      settleOnce({
        ok: false,
        timed_out: false,
        reason: "STEP_ERROR",
        error: err?.message || String(err),
        elapsed_ms: roundMs(Math.max(0, nowHighRes() - startMs)),
        label,
      });
      return await resultPromise;
    }

    Promise.resolve(callResult).then(
      (value) => {
        settleOnce({
          ok: true,
          timed_out: false,
          value,
          elapsed_ms: roundMs(Math.max(0, nowHighRes() - startMs)),
          budget_ms: safeTimeoutMs,
          grace_ms: safeGraceMs,
          label,
        });
      },
      (err) => {
        // Attached unconditionally so orphaned late rejections never trigger unhandledRejection.
        settleOnce({
          ok: false,
          timed_out: false,
          reason: "STEP_ERROR",
          error: err?.message || String(err),
          elapsed_ms: roundMs(Math.max(0, nowHighRes() - startMs)),
          label,
        });
      },
    );

    return await resultPromise;
  } finally {
    cleanup();
  }
}

/**
 * Fixed-timestep accumulator dual-rate clock (default 60Hz physics / 1Hz policy).
 */
export function createRealtimeMicroClock({
  physicsHz = CLOCK_DEFAULTS.REALTIME_HZ,
  policyHz = CLOCK_DEFAULTS.MICRO_POLICY_HZ,
  onPhysicsTick = () => {},
  onPolicyTick = () => {},
  maxSubsteps = 120,
  now = () => nowHighRes(),
  registry = getGlobalClockRegistry(),
} = {}) {
  const safePhysicsHz = normalizePositiveNumber(physicsHz, CLOCK_DEFAULTS.REALTIME_HZ);
  const safePolicyHz = normalizePositiveNumber(policyHz, CLOCK_DEFAULTS.MICRO_POLICY_HZ);
  const safeMaxSubsteps = Math.max(1, Math.floor(normalizePositiveNumber(maxSubsteps, 120)));

  const physicsStepMs = 1000 / safePhysicsHz;
  const policyStepMs = 1000 / safePolicyHz;

  let physicsAccumulatorMs = 0;
  let policyAccumulatorMs = 0;
  let totalPhysicsTicks = 0;
  let totalPolicyTicks = 0;
  let totalDroppedSubsteps = 0;
  let simTimeMs = 0;
  let running = false;
  let timerToken = null;
  let lastWallMs = null;

  function step(dtMs) {
    const safeDt = Number(dtMs);
    if (!Number.isFinite(safeDt) || safeDt <= 0) {
      return {
        physics_ticks_run: 0,
        policy_ticks_run: 0,
        total_physics_ticks: totalPhysicsTicks,
        total_policy_ticks: totalPolicyTicks,
        dropped_substeps: 0,
      };
    }

    physicsAccumulatorMs += safeDt;
    policyAccumulatorMs += safeDt;
    simTimeMs += safeDt;

    const rawPhysicsSteps = Math.floor((physicsAccumulatorMs + FLOAT_EPS) / physicsStepMs);
    const physicsTicksRun = Math.min(rawPhysicsSteps, safeMaxSubsteps);
    const stepDropped = Math.max(0, rawPhysicsSteps - physicsTicksRun);
    if (rawPhysicsSteps > 0) {
      physicsAccumulatorMs = Math.max(0, physicsAccumulatorMs - rawPhysicsSteps * physicsStepMs);
    }
    totalDroppedSubsteps += stepDropped;

    for (let i = 0; i < physicsTicksRun; i += 1) {
      totalPhysicsTicks += 1;
      onPhysicsTick({
        tick: totalPhysicsTicks,
        dt_ms: physicsStepMs,
        sim_time_ms: roundMs(simTimeMs),
      });
    }

    const rawPolicySteps = Math.floor((policyAccumulatorMs + FLOAT_EPS) / policyStepMs);
    const policyCap = Math.max(safeMaxSubsteps, Math.ceil((safeMaxSubsteps * physicsStepMs) / policyStepMs));
    const policyTicksRun = Math.min(rawPolicySteps, policyCap);
    if (rawPolicySteps > 0) {
      policyAccumulatorMs = Math.max(0, policyAccumulatorMs - rawPolicySteps * policyStepMs);
    }

    for (let i = 0; i < policyTicksRun; i += 1) {
      totalPolicyTicks += 1;
      onPolicyTick({
        tick: totalPolicyTicks,
        dt_ms: policyStepMs,
        sim_time_ms: roundMs(simTimeMs),
      });
    }

    return {
      physics_ticks_run: physicsTicksRun,
      policy_ticks_run: policyTicksRun,
      total_physics_ticks: totalPhysicsTicks,
      total_policy_ticks: totalPolicyTicks,
      dropped_substeps: stepDropped,
    };
  }

  function start({ unref = false } = {}) {
    if (running) return snapshot();
    running = true;
    lastWallMs = now();
    const intervalMs = Math.max(4, Math.floor(physicsStepMs));
    timerToken = registry.setInterval(
      () => {
        const currentMs = now();
        const dt = Math.max(0, currentMs - (lastWallMs ?? currentMs));
        lastWallMs = currentMs;
        step(dt);
      },
      intervalMs,
      { unref },
    );
    return snapshot();
  }

  function stop() {
    if (timerToken !== null) {
      registry.clearInterval(timerToken);
      timerToken = null;
    }
    running = false;
    lastWallMs = null;
    return snapshot();
  }

  function snapshot() {
    return {
      clock_mode: "realtime_micro",
      physics_hz: safePhysicsHz,
      policy_hz: safePolicyHz,
      physics_step_ms: roundMs(physicsStepMs),
      policy_step_ms: roundMs(policyStepMs),
      max_substeps: safeMaxSubsteps,
      running,
      total_physics_ticks: totalPhysicsTicks,
      total_policy_ticks: totalPolicyTicks,
      dropped_substeps: totalDroppedSubsteps,
      physics_accumulator_ms: roundMs(physicsAccumulatorMs),
      policy_accumulator_ms: roundMs(policyAccumulatorMs),
      sim_time_ms: roundMs(simTimeMs),
    };
  }

  return {
    physicsStepMs,
    policyStepMs,
    step,
    start,
    stop,
    snapshot,
  };
}

function evaluateDriftVariant(raw, fallbackName, abandonThreshold, timeoutThreshold) {
  const name = String(raw?.name ?? fallbackName);
  const totalMatches = Math.max(0, Math.floor(Number(raw?.total_matches ?? 0) || 0));
  const abandonedMatches = Math.max(0, Math.floor(Number(raw?.abandoned_matches ?? 0) || 0));
  const timedOutMatches = Math.max(0, Math.floor(Number(raw?.timed_out_matches ?? 0) || 0));

  const abandonRate = totalMatches > 0 ? abandonedMatches / totalMatches : 0;
  const timeoutRate = totalMatches > 0 ? timedOutMatches / totalMatches : 0;
  const breachedAbandon = abandonRate > abandonThreshold;
  const breachedTimeout = timeoutRate > timeoutThreshold;

  return {
    name,
    total_matches: totalMatches,
    abandoned_matches: abandonedMatches,
    timed_out_matches: timedOutMatches,
    abandon_rate: abandonRate,
    timeout_rate: timeoutRate,
    breached_abandon: breachedAbandon,
    breached_timeout: breachedTimeout,
    breached: breachedAbandon || breachedTimeout,
  };
}

/**
 * Evaluates A/B operational drift with strict inequality thresholds (>15% abandon, >5% timeout).
 */
export function evaluateAbDrift(
  variantA,
  variantB,
  {
    abandonThreshold = CLOCK_DEFAULTS.ABANDON_RATE_THRESHOLD,
    timeoutThreshold = CLOCK_DEFAULTS.TIMEOUT_RATE_THRESHOLD,
  } = {},
) {
  const safeAbandonThreshold = normalizeNonNegativeMs(
    abandonThreshold,
    CLOCK_DEFAULTS.ABANDON_RATE_THRESHOLD,
  );
  const safeTimeoutThreshold = normalizeNonNegativeMs(
    timeoutThreshold,
    CLOCK_DEFAULTS.TIMEOUT_RATE_THRESHOLD,
  );

  const evalA = evaluateDriftVariant(variantA, "A", safeAbandonThreshold, safeTimeoutThreshold);
  const evalB = evaluateDriftVariant(variantB, "B", safeAbandonThreshold, safeTimeoutThreshold);

  const reasons = [];
  for (const [label, v] of [
    ["A", evalA],
    ["B", evalB],
  ]) {
    if (v.breached_abandon) {
      reasons.push(
        `Variant ${label} (${v.name}) abandon_rate ${(v.abandon_rate * 100).toFixed(2)}% > ${(safeAbandonThreshold * 100).toFixed(2)}%`,
      );
    }
    if (v.breached_timeout) {
      reasons.push(
        `Variant ${label} (${v.name}) timeout_rate ${(v.timeout_rate * 100).toFixed(2)}% > ${(safeTimeoutThreshold * 100).toFixed(2)}%`,
      );
    }
  }

  let action = "ok";
  let ok = true;
  let recommendedVariant = "both";
  let trafficSplit = { A: 0.5, B: 0.5 };

  if (evalA.breached && evalB.breached) {
    action = "halt_both";
    ok = false;
    recommendedVariant = null;
    trafficSplit = { A: 0, B: 0 };
  } else if (evalA.breached) {
    action = "reroute_from_A";
    ok = false;
    recommendedVariant = evalB.name;
    trafficSplit = { A: 0, B: 1 };
  } else if (evalB.breached) {
    action = "reroute_from_B";
    ok = false;
    recommendedVariant = evalA.name;
    trafficSplit = { A: 1, B: 0 };
  }

  return {
    ok,
    action,
    recommended_variant: recommendedVariant,
    traffic_split: trafficSplit,
    thresholds: {
      abandon_rate: safeAbandonThreshold,
      timeout_rate: safeTimeoutThreshold,
    },
    variants: {
      A: evalA,
      B: evalB,
    },
    reasons,
  };
}

/**
 * Deterministic simulation injecting 30% 60s upstream hangs through runWithHardFuse
 * using an isolated registry so zero timers or abort listeners leak.
 */
export async function runHangInjectionSimulation({
  totalCalls = 20,
  hangRatio = 0.3,
  hangMs = 60_000,
  stepBudgetMs = 80,
  graceMs = CLOCK_DEFAULTS.HARD_GRACE_MS,
  seed = 20261226,
} = {}) {
  const safeTotalCalls = Math.max(1, Math.floor(normalizePositiveNumber(totalCalls, 20)));
  const safeHangRatio = Math.min(1, Math.max(0, Number.isFinite(Number(hangRatio)) ? Number(hangRatio) : 0.3));
  const safeHangMs = normalizeNonNegativeMs(hangMs, 60_000);
  const safeStepBudgetMs = normalizeNonNegativeMs(stepBudgetMs, 80);
  const safeGraceMs = normalizeNonNegativeMs(graceMs, CLOCK_DEFAULTS.HARD_GRACE_MS);
  const fuseDeadlineMs = safeStepBudgetMs + safeGraceMs;

  const rng = mulberry32(seed);
  const simRegistry = createClockRegistry();
  const hangCount = Math.round(safeTotalCalls * safeHangRatio);
  const healthyCount = safeTotalCalls - hangCount;

  const plan = [];
  for (let i = 0; i < safeTotalCalls; i += 1) {
    plan.push(i < hangCount);
  }
  for (let i = plan.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = plan[i];
    plan[i] = plan[j];
    plan[j] = tmp;
  }

  const maxHealthyMs = Math.max(2, Math.min(35, Math.floor(safeStepBudgetMs * 0.45)));
  const minHealthyMs = Math.min(5, maxHealthyMs);

  const runSimulatedUpstream = (isHang, index) => {
    const delayMs = isHang
      ? safeHangMs
      : minHealthyMs + Math.floor(rng() * Math.max(1, maxHealthyMs - minHealthyMs + 1));

    return runWithHardFuse(
      (abortSignal) =>
        new Promise((resolve) => {
          let finished = false;
          let timerToken = null;
          let abortToken = null;

          const finish = (value) => {
            if (finished) return;
            finished = true;
            if (timerToken !== null) {
              simRegistry.clearTimeout(timerToken);
              timerToken = null;
            }
            if (abortToken !== null) {
              simRegistry.removeAbortListener(abortToken);
              abortToken = null;
            }
            resolve(value);
          };

          timerToken = simRegistry.setTimeout(
            () => {
              finish({ call_index: index, is_hang: isHang, delay_ms: delayMs });
            },
            delayMs,
            { unref: isHang },
          );

          abortToken = simRegistry.addAbortListener(
            abortSignal,
            () => {
              finish({ call_index: index, is_hang: isHang, aborted_upstream: true });
            },
            { once: true },
          );
        }),
      {
        timeoutMs: safeStepBudgetMs,
        graceMs: safeGraceMs,
        label: isHang ? `hang_call_${index}` : `healthy_call_${index}`,
        registry: simRegistry,
      },
    );
  };

  const results = await Promise.all(plan.map((isHang, idx) => runSimulatedUpstream(isHang, idx)));

  const fuseElapsedList = [];
  let fusedCount = 0;
  for (let i = 0; i < results.length; i += 1) {
    if (results[i].timed_out) {
      fusedCount += 1;
      fuseElapsedList.push(results[i].elapsed_ms);
    }
  }

  const minFuseElapsedMs = fuseElapsedList.length > 0 ? Math.min(...fuseElapsedList) : null;
  const maxFuseElapsedMs = fuseElapsedList.length > 0 ? Math.max(...fuseElapsedList) : null;
  const maxFuseOvershootMs =
    maxFuseElapsedMs !== null ? roundMs(Math.max(0, maxFuseElapsedMs - fuseDeadlineMs)) : 0;
  const allFusedWithinTolerance = fusedCount === hangCount && maxFuseOvershootMs <= 50;
  const leakReport = simRegistry.getLeakReport();

  return {
    total_calls: safeTotalCalls,
    hang_count: hangCount,
    healthy_count: healthyCount,
    fused_count: fusedCount,
    min_fuse_elapsed_ms: minFuseElapsedMs,
    max_fuse_elapsed_ms: maxFuseElapsedMs,
    max_fuse_overshoot_ms: maxFuseOvershootMs,
    fuse_deadline_ms: fuseDeadlineMs,
    all_fused_within_tolerance: allFusedWithinTolerance,
    leak_report: leakReport,
    zero_leak: leakReport.zero_leak,
  };
}

/**
 * Builds a clean JSON telemetry snapshot summarizing dual-clock specs, game clock modes,
 * A/B drift guard policy, and registry leak status.
 */
export function buildClockTelemetrySnapshot(rawLeaderboard = null) {
  const byMode = {};
  let totalGames = 0;
  let totalMatches = 0;

  if (Array.isArray(rawLeaderboard?.games)) {
    for (const game of rawLeaderboard.games) {
      const mode = String(game?.clock_mode || "unspecified");
      const matchCount = Math.max(0, Number(game?.match_count ?? 0) || 0);
      if (!byMode[mode]) {
        byMode[mode] = {
          game_count: 0,
          live_game_count: 0,
          match_count: 0,
          game_ids: [],
        };
      }
      byMode[mode].game_count += 1;
      if (matchCount > 0 || game?.has_live_data) {
        byMode[mode].live_game_count += 1;
      }
      byMode[mode].match_count += matchCount;
      if (game?.id) byMode[mode].game_ids.push(String(game.id));
      totalGames += 1;
      totalMatches += matchCount;
    }
  }

  const gamesByClockMode = Object.fromEntries(
    Object.entries(byMode).map(([mode, info]) => [mode, info.game_count]),
  );

  const baselineDrift = evaluateAbDrift(
    { name: "variant_A", total_matches: 0, abandoned_matches: 0, timed_out_matches: 0 },
    { name: "variant_B", total_matches: 0, abandoned_matches: 0, timed_out_matches: 0 },
    {
      abandonThreshold: CLOCK_DEFAULTS.ABANDON_RATE_THRESHOLD,
      timeoutThreshold: CLOCK_DEFAULTS.TIMEOUT_RATE_THRESHOLD,
    },
  );

  const leakReport = getGlobalClockRegistry().getLeakReport();

  return {
    schema: "motionarena.radar.clocks.v1",
    generated_at: new Date().toISOString(),
    defaults: CLOCK_DEFAULTS,
    tactical: {
      clock_mode: "turn_tactical",
      bank_ms: CLOCK_DEFAULTS.TACTICAL_BANK_MS,
      per_move_cap_ms: CLOCK_DEFAULTS.TACTICAL_BANK_MS,
      grace_ms: CLOCK_DEFAULTS.HARD_GRACE_MS,
      hard_fuse_deadline_ms: CLOCK_DEFAULTS.TACTICAL_BANK_MS + CLOCK_DEFAULTS.HARD_GRACE_MS,
      description_zh: "45s 棋钟总包 + deadline+50ms 硬熔断 + 零定时器/监听器泄漏",
    },
    realtime: {
      clock_mode: "realtime_micro",
      physics_hz: CLOCK_DEFAULTS.REALTIME_HZ,
      policy_hz: CLOCK_DEFAULTS.MICRO_POLICY_HZ,
      physics_step_ms: roundMs(1000 / CLOCK_DEFAULTS.REALTIME_HZ),
      policy_step_ms: roundMs(1000 / CLOCK_DEFAULTS.MICRO_POLICY_HZ),
      max_substeps: 120,
      description_zh: "60Hz 固定步长物理 / 1Hz 策略微时钟双速率解耦",
    },
    ab_drift: {
      ...baselineDrift,
      status: "awaiting_live_ab_traffic",
      policy_zh: "弃局率 > 15% 或超时率 > 5% 自动分流 / 双熔断停流",
    },
    games_by_clock_mode: gamesByClockMode,
    games_summary: {
      total_games: totalGames,
      total_matches: totalMatches,
      by_mode: byMode,
    },
    global_leak_report: leakReport,
    zero_leak: leakReport.zero_leak,
  };
}
