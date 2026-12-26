/**
 * MotionArena Top-8 — Core Protocol Engine (`arena-protocol/v1`)
 * Pure Node.js v24 ESM + node:crypto only. Zero external dependencies.
 */
import { createHash } from "node:crypto";

export const PROTOCOL_VERSION = "arena-protocol/v1";
export const REPLAY_SCHEMA = "motionarena.match_replay.v1";
export const FRAME_TYPES = Object.freeze([
  "match_start",
  "observation_frame",
  "action_submit",
  "match_end",
]);
export const TIERS = Object.freeze([
  "tier0_official",
  "tier1_byok",
  "tier2_local",
]);
export const CLOCK_MODES = Object.freeze([
  "tactical_clock",
  "realtime_micro_policy",
]);
export const MAX_REPLAY_BYTES = 50 * 1024;
export const OFFICIAL_MODELS = Object.freeze([
  "Qwen4-Max",
  "Qwen4-35B",
  "DeepSeek-V4.1-Flash",
  "DeepSeek-V4-Pro",
  "GLM-5.4",
  "GPT-6.3",
  "Claude Opus 5.5",
  "Gemini-4-Neon",
]);

const SHA256_RE = /^sha256:[0-9a-f]{64}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

const WATERMARK_BYOK = "UNVERIFIED CUSTOM HARNESS";
const WATERMARK_LOCAL = "LOCAL SANDBOX — UNRANKED";
const WATERMARK_UNVERIFIED_OFFICIAL = "UNVERIFIED OFFICIAL CLAIM";

const ALWAYS_STRIP_KEYS = new Set([
  "rng_seed",
  "seed",
  "rng",
  "seed_revealed",
  "prng",
  "prng_state",
  "hidden_cards",
  "hidden",
  "fog_of_war",
  "opponent_hand",
  "opponent_secret",
  "opponent_inner_os",
  "deck_order",
  "private_state",
  "secret",
]);

const SEAT_SCOPED_PREFIX_RE = /^(inner_os|cards|hand)_(.+)$/i;

const OTHER_SEAT_PRIVATE_KEYS = new Set([
  "private",
  "private_state",
  "hand",
  "cards",
  "secret",
  "secrets",
  "inner_os",
  "hidden",
  "hidden_cards",
  "rng_seed",
  "seed",
  "rng",
  "reasoning_trace",
  "internal_thought",
  "chain_of_thought",
]);

const OFFICIAL_COST_PER_TICK_USD = Object.freeze({
  human: 0.0,
  "Qwen4-Max": 0.049,
  "Qwen4-35B": 0.011,
  "DeepSeek-V4.1-Flash": 0.008,
  "DeepSeek-V4-Pro": 0.032,
  "GLM-5.4": 0.025,
  "GPT-6.3": 0.068,
  "Claude Opus 5.5": 0.075,
  "Gemini-4-Neon": 0.042,
});

const OFFICIAL_LATENCY_BASE_MS = Object.freeze({
  human: 420,
  "Qwen4-Max": 2840,
  "Qwen4-35B": 980,
  "DeepSeek-V4.1-Flash": 640,
  "DeepSeek-V4-Pro": 2310,
  "GLM-5.4": 1760,
  "GPT-6.3": 3120,
  "Claude Opus 5.5": 3480,
  "Gemini-4-Neon": 1540,
});

const INNER_OS_NOTES = Object.freeze([
  "Model opponent defection cadence; hold cooperative anchor.",
  "Test reciprocity window before shifting to tit-for-tat.",
  "Phase transition ahead; protect downside on mixed risk.",
  "Preserve trust surplus unless prior tick showed betrayal.",
  "Entropy probe favors low-variance cooperative hedge.",
  "Shadow equilibrium favors measured retaliation here.",
  "Exploit window narrow; lock stable Pareto payoff.",
  "Reset expectation after mutual recovery tick.",
]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

function normalizeSeatToken(seatId) {
  const raw = String(seatId ?? "").trim().toLowerCase();
  if (!raw) return "";
  return raw.startsWith("seat_") ? raw.slice(5) : raw;
}

function seatsMatch(candidate, targetSeatId) {
  const target = normalizeSeatToken(targetSeatId);
  if (!target) return false;
  return normalizeSeatToken(candidate) === target;
}

function expectedWatermark(tier, verifiedOfficial) {
  if (tier === "tier0_official" && verifiedOfficial === true) return null;
  if (tier === "tier2_local") return WATERMARK_LOCAL;
  if (tier === "tier1_byok") return WATERMARK_BYOK;
  return WATERMARK_UNVERIFIED_OFFICIAL;
}

function serializeCanonical(value, seen) {
  if (value !== null && typeof value === "object" && typeof value.toJSON === "function") {
    return serializeCanonical(value.toJSON(), seen);
  }
  if (value === null || value === undefined) return "null";
  const t = typeof value;
  if (t === "boolean" || t === "string") return JSON.stringify(value);
  if (t === "number") {
    if (!Number.isFinite(value)) return "null";
    return Object.is(value, -0) ? "0" : JSON.stringify(value);
  }
  if (t === "bigint") return JSON.stringify(value.toString());
  if (t === "function" || t === "symbol") return "null";

  if (seen.has(value)) {
    throw new TypeError("Cannot canonicalize circular structure");
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const parts = value.map((item) => {
        if (item === undefined || typeof item === "function" || typeof item === "symbol") {
          return "null";
        }
        return serializeCanonical(item, seen);
      });
      return `[${parts.join(",")}]`;
    }
    const keys = Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const entries = [];
    for (const k of keys) {
      const v = value[k];
      if (v === undefined || typeof v === "function" || typeof v === "symbol") continue;
      entries.push(`${JSON.stringify(k)}:${serializeCanonical(v, seen)}`);
    }
    return `{${entries.join(",")}}`;
  } finally {
    seen.delete(value);
  }
}

export function canonicalJson(value) {
  return serializeCanonical(value, new WeakSet());
}

export function sha256Hex(input) {
  const hash = createHash("sha256");
  if (Buffer.isBuffer(input) || input instanceof Uint8Array) {
    hash.update(input);
  } else if (typeof input === "string") {
    hash.update(input, "utf8");
  } else {
    hash.update(canonicalJson(input), "utf8");
  }
  return `sha256:${hash.digest("hex")}`;
}

export function commitSeed(seed) {
  if (seed === undefined || seed === null) {
    throw new TypeError("seed is required for commitSeed()");
  }
  return sha256Hex({ protocol: PROTOCOL_VERSION, seed });
}

export function createPrng(seed) {
  if (seed === undefined || seed === null) {
    throw new TypeError("seed is required for createPrng()");
  }
  const digest = createHash("sha256").update(canonicalJson(seed), "utf8").digest();
  let state = digest.readUInt32LE(0) || 0x9e3779b9;

  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const rng = () => next();
  rng.next = next;
  rng.int = (min, max) => {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    return lo + Math.floor(next() * (hi - lo + 1));
  };
  rng.bool = (probability = 0.5) => next() < probability;
  rng.pick = (items) => {
    if (!Array.isArray(items) || items.length === 0) return undefined;
    return items[Math.floor(next() * items.length)];
  };
  rng.getState = () => state >>> 0;
  return rng;
}

function shouldStripKey(key, seatId) {
  const lower = key.toLowerCase();
  if (ALWAYS_STRIP_KEYS.has(lower)) return true;
  const scoped = SEAT_SCOPED_PREFIX_RE.exec(key);
  if (scoped) {
    const suffix = scoped[2];
    if (!seatsMatch(suffix, seatId)) return true;
  }
  return false;
}

function sanitizeValue(value, seatId, parentKey, seen) {
  if (value === null || value === undefined) return value;
  const t = typeof value;
  if (t === "string" || t === "number" || t === "boolean") return value;
  if (t === "bigint") return value.toString();
  if (t === "function" || t === "symbol") return undefined;
  if (value instanceof Date) return value.toISOString();

  if (seen.has(value)) return null;
  seen.add(value);
  try {
    const parentLower = parentKey ? parentKey.toLowerCase() : "";
    const inSeatsCollection = parentLower === "seats" || parentLower === "players";

    if (Array.isArray(value)) {
      return value.map((item) => {
        if (inSeatsCollection && isPlainObject(item)) {
          const itemSeat = item.seat_id ?? item.id ?? item.seat ?? "";
          const isOwnSeat = seatsMatch(itemSeat, seatId);
          return sanitizeObject(item, seatId, !isOwnSeat, seen);
        }
        const cleaned = sanitizeValue(item, seatId, "", seen);
        return cleaned === undefined ? null : cleaned;
      });
    }

    if (value instanceof Map) {
      const obj = {};
      for (const [k, v] of value.entries()) {
        obj[String(k)] = v;
      }
      return sanitizeObject(obj, seatId, false, seen);
    }

    if (value instanceof Set) {
      return Array.from(value, (item) => sanitizeValue(item, seatId, "", seen));
    }

    if (inSeatsCollection && isPlainObject(value)) {
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        if (shouldStripKey(k, seatId)) continue;
        if (isPlainObject(v)) {
          const mapSeat = v.seat_id ?? v.id ?? v.seat ?? k;
          out[k] = sanitizeObject(v, seatId, !seatsMatch(mapSeat, seatId), seen);
        } else {
          const cleaned = sanitizeValue(v, seatId, k, seen);
          if (cleaned !== undefined) out[k] = cleaned;
        }
      }
      return out;
    }

    return sanitizeObject(value, seatId, false, seen);
  } finally {
    seen.delete(value);
  }
}

function sanitizeObject(obj, seatId, redactOtherSeatPrivate, seen) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const lower = k.toLowerCase();
    if (shouldStripKey(k, seatId)) continue;
    if (redactOtherSeatPrivate && OTHER_SEAT_PRIVATE_KEYS.has(lower)) continue;
    const cleaned = sanitizeValue(v, seatId, k, seen);
    if (cleaned !== undefined) out[k] = cleaned;
  }
  return out;
}

export function projectObservation(worldState, seatId) {
  if (worldState === null || worldState === undefined) return {};
  if (typeof worldState !== "object") return { value: worldState };
  return sanitizeValue(worldState, seatId, "", new WeakSet());
}

export const project_observation = projectObservation;

function findObservationLeaks(value, seatId, path, parentKey, errors, seen) {
  if (value === null || typeof value !== "object") return;
  if (seen.has(value)) return;
  seen.add(value);

  const parentLower = parentKey ? parentKey.toLowerCase() : "";
  const inSeatsCollection = parentLower === "seats" || parentLower === "players";

  if (Array.isArray(value)) {
    value.forEach((item, idx) => {
      if (inSeatsCollection && isPlainObject(item)) {
        const itemSeat = item.seat_id ?? item.id ?? item.seat ?? "";
        const isOther = !seatsMatch(itemSeat, seatId);
        for (const [k, v] of Object.entries(item)) {
          const p = `${path}[${idx}].${k}`;
          if (shouldStripKey(k, seatId)) {
            errors.push(`observation_frame leaked forbidden field: ${p}`);
          } else if (isOther && OTHER_SEAT_PRIVATE_KEYS.has(k.toLowerCase())) {
            errors.push(`observation_frame leaked other seat private field: ${p}`);
          } else {
            findObservationLeaks(v, seatId, p, k, errors, seen);
          }
        }
      } else {
        findObservationLeaks(item, seatId, `${path}[${idx}]`, "", errors, seen);
      }
    });
    return;
  }

  for (const [k, v] of Object.entries(value)) {
    const p = path ? `${path}.${k}` : k;
    if (shouldStripKey(k, seatId)) {
      errors.push(`observation_frame leaked forbidden field: ${p}`);
      continue;
    }
    if (inSeatsCollection && isPlainObject(v)) {
      const mapSeat = v.seat_id ?? v.id ?? v.seat ?? k;
      const isOther = !seatsMatch(mapSeat, seatId);
      for (const [sk, sv] of Object.entries(v)) {
        const sp = `${p}.${sk}`;
        if (shouldStripKey(sk, seatId)) {
          errors.push(`observation_frame leaked forbidden field: ${sp}`);
        } else if (isOther && OTHER_SEAT_PRIVATE_KEYS.has(sk.toLowerCase())) {
          errors.push(`observation_frame leaked other seat private field: ${sp}`);
        } else {
          findObservationLeaks(sv, seatId, sp, sk, errors, seen);
        }
      }
      continue;
    }
    findObservationLeaks(v, seatId, p, k, errors, seen);
  }
}

export function createMatchStartFrame({
  match_id,
  game_id = "gametheory_trilogy",
  rule_semver = "1.0.0",
  tier = "tier0_official",
  clock_mode = "tactical_clock",
  seed,
  seed_committed_hash,
  seats = [],
} = {}) {
  if (!match_id || typeof match_id !== "string") {
    throw new TypeError("match_id must be a non-empty string");
  }
  if (!TIERS.includes(tier)) {
    throw new TypeError(`Invalid tier: ${String(tier)}`);
  }
  if (!CLOCK_MODES.includes(clock_mode)) {
    throw new TypeError(`Invalid clock_mode: ${String(clock_mode)}`);
  }
  const committed =
    typeof seed_committed_hash === "string" && SHA256_RE.test(seed_committed_hash)
      ? seed_committed_hash
      : commitSeed(seed);

  const normalizedSeats = seats.map((s) => ({
    seat_id: String(s.seat_id),
    label: String(s.label ?? s.model_id ?? s.seat_id),
    model_id: String(s.model_id ?? "custom"),
    reasoning_tier: String(s.reasoning_tier ?? "custom"),
    verified_official: tier === "tier0_official" && s.verified_official === true,
  }));

  return {
    type: "match_start",
    protocol: PROTOCOL_VERSION,
    match_id,
    game_id,
    rule_semver,
    tier,
    clock_mode,
    seed_committed_hash: committed,
    seats: normalizedSeats,
  };
}

export function createObservationFrame({
  match_id,
  tick,
  seat_id,
  world_state,
  obs,
  legal_actions = [],
  clock_mode = "tactical_clock",
  deadline_ms = 5000,
  budget_remaining_ms = 60000,
} = {}) {
  if (!match_id || typeof match_id !== "string") {
    throw new TypeError("match_id must be a non-empty string");
  }
  if (!seat_id || typeof seat_id !== "string") {
    throw new TypeError("seat_id must be a non-empty string");
  }
  if (!Number.isInteger(tick) || tick < 0) {
    throw new TypeError("tick must be a non-negative integer");
  }
  if (!CLOCK_MODES.includes(clock_mode)) {
    throw new TypeError(`Invalid clock_mode: ${String(clock_mode)}`);
  }
  const source = world_state !== undefined ? world_state : obs;
  const projectedObs = projectObservation(source, seat_id);

  return {
    type: "observation_frame",
    match_id,
    tick,
    seat_id,
    obs: projectedObs,
    legal_actions: Array.isArray(legal_actions)
      ? legal_actions.map((a) => (typeof a === "string" ? a : projectObservation(a, seat_id)))
      : [],
    clock_mode,
    deadline_ms,
    budget_remaining_ms,
  };
}

export function createActionSubmitFrame({
  match_id,
  tick,
  seat_id,
  action,
  idempotency_key,
} = {}) {
  if (!match_id || typeof match_id !== "string") {
    throw new TypeError("match_id must be a non-empty string");
  }
  if (!seat_id || typeof seat_id !== "string") {
    throw new TypeError("seat_id must be a non-empty string");
  }
  if (!Number.isInteger(tick) || tick < 0) {
    throw new TypeError("tick must be a non-negative integer");
  }
  if (action === undefined || action === null) {
    throw new TypeError("action is required");
  }
  const key =
    typeof idempotency_key === "string" && idempotency_key.length > 0
      ? idempotency_key
      : `idem_${sha256Hex({ match_id, tick, seat_id, action }).slice(7, 23)}`;

  return {
    type: "action_submit",
    match_id,
    tick,
    seat_id,
    action,
    idempotency_key: key,
  };
}

export function createMatchEndFrame({
  match_id,
  winner_seat = null,
  rule_semver = "1.0.0",
  seed_revealed,
  seed,
  final_state_hash,
  summary = {},
} = {}) {
  if (!match_id || typeof match_id !== "string") {
    throw new TypeError("match_id must be a non-empty string");
  }
  const revealed = seed_revealed !== undefined ? seed_revealed : seed;
  if (revealed === undefined || revealed === null) {
    throw new TypeError("seed_revealed is required for createMatchEndFrame()");
  }
  if (typeof final_state_hash !== "string" || !SHA256_RE.test(final_state_hash)) {
    throw new TypeError("final_state_hash must match sha256:<64hex>");
  }

  const normalizedSummary = {
    total_ticks: Number.isInteger(summary.total_ticks) ? summary.total_ticks : 0,
    official_cost_usd_or_null:
      summary.official_cost_usd_or_null === undefined ? null : summary.official_cost_usd_or_null,
    wall_clock_ms_per_step:
      typeof summary.wall_clock_ms_per_step === "number" && Number.isFinite(summary.wall_clock_ms_per_step)
        ? summary.wall_clock_ms_per_step
        : 0,
  };

  return {
    type: "match_end",
    match_id,
    winner_seat: winner_seat === undefined ? null : winner_seat,
    rule_semver,
    seed_revealed: revealed,
    final_state_hash,
    summary: normalizedSummary,
  };
}

export function validateFrame(frame) {
  const errors = [];
  if (!isPlainObject(frame)) {
    return { valid: false, errors: ["frame must be a non-null plain object"], type: null };
  }
  const type = typeof frame.type === "string" ? frame.type : null;
  if (!type || !FRAME_TYPES.includes(type)) {
    return {
      valid: false,
      errors: [`Invalid frame type: ${String(frame.type)}`],
      type,
    };
  }

  if (typeof frame.match_id !== "string" || frame.match_id.trim().length === 0) {
    errors.push("match_id must be a non-empty string");
  }

  if (type === "match_start") {
    if (frame.protocol !== PROTOCOL_VERSION) {
      errors.push(`protocol must equal ${PROTOCOL_VERSION}`);
    }
    if (typeof frame.game_id !== "string" || frame.game_id.trim().length === 0) {
      errors.push("game_id must be a non-empty string");
    }
    if (typeof frame.rule_semver !== "string" || !SEMVER_RE.test(frame.rule_semver)) {
      errors.push("rule_semver must be valid semver");
    }
    if (!TIERS.includes(frame.tier)) {
      errors.push(`tier must be one of ${TIERS.join(", ")}`);
    }
    if (!CLOCK_MODES.includes(frame.clock_mode)) {
      errors.push(`clock_mode must be one of ${CLOCK_MODES.join(", ")}`);
    }
    if (typeof frame.seed_committed_hash !== "string" || !SHA256_RE.test(frame.seed_committed_hash)) {
      errors.push("seed_committed_hash must match sha256:<64hex>");
    }
    for (const forbidden of ["seed", "rng_seed", "rng", "seed_revealed"]) {
      if (Object.prototype.hasOwnProperty.call(frame, forbidden)) {
        errors.push(`match_start must not leak raw ${forbidden}`);
      }
    }
    if (!Array.isArray(frame.seats) || frame.seats.length === 0) {
      errors.push("seats must be a non-empty array");
    } else {
      frame.seats.forEach((seat, idx) => {
        if (!isPlainObject(seat)) {
          errors.push(`seats[${idx}] must be an object`);
          return;
        }
        for (const req of ["seat_id", "label", "model_id", "reasoning_tier"]) {
          if (typeof seat[req] !== "string" || seat[req].trim().length === 0) {
            errors.push(`seats[${idx}].${req} must be a non-empty string`);
          }
        }
        if (typeof seat.verified_official !== "boolean") {
          errors.push(`seats[${idx}].verified_official must be a boolean`);
        } else if (frame.tier !== "tier0_official" && seat.verified_official === true) {
          errors.push(`seats[${idx}].verified_official cannot be true on ${frame.tier}`);
        }
      });
    }
  } else if (type === "observation_frame") {
    if (!Number.isInteger(frame.tick) || frame.tick < 0) {
      errors.push("tick must be a non-negative integer");
    }
    if (typeof frame.seat_id !== "string" || frame.seat_id.trim().length === 0) {
      errors.push("seat_id must be a non-empty string");
    }
    if (!isPlainObject(frame.obs)) {
      errors.push("obs must be a non-null plain object");
    } else {
      findObservationLeaks(frame.obs, frame.seat_id, "obs", "", errors, new WeakSet());
    }
    if (!Array.isArray(frame.legal_actions)) {
      errors.push("legal_actions must be an array");
    }
    if (!CLOCK_MODES.includes(frame.clock_mode)) {
      errors.push(`clock_mode must be one of ${CLOCK_MODES.join(", ")}`);
    }
    if (typeof frame.deadline_ms !== "number" || !Number.isFinite(frame.deadline_ms) || frame.deadline_ms < 0) {
      errors.push("deadline_ms must be a non-negative finite number");
    }
    if (
      typeof frame.budget_remaining_ms !== "number" ||
      !Number.isFinite(frame.budget_remaining_ms) ||
      frame.budget_remaining_ms < 0
    ) {
      errors.push("budget_remaining_ms must be a non-negative finite number");
    }
  } else if (type === "action_submit") {
    if (!Number.isInteger(frame.tick) || frame.tick < 0) {
      errors.push("tick must be a non-negative integer");
    }
    if (typeof frame.seat_id !== "string" || frame.seat_id.trim().length === 0) {
      errors.push("seat_id must be a non-empty string");
    }
    if (frame.action === undefined || frame.action === null) {
      errors.push("action is required");
    }
    if (typeof frame.idempotency_key !== "string" || frame.idempotency_key.trim().length === 0) {
      errors.push("idempotency_key must be a non-empty string");
    }
  } else if (type === "match_end") {
    if (frame.winner_seat !== null && typeof frame.winner_seat !== "string") {
      errors.push("winner_seat must be a string or null");
    }
    if (typeof frame.rule_semver !== "string" || !SEMVER_RE.test(frame.rule_semver)) {
      errors.push("rule_semver must be valid semver");
    }
    if (frame.seed_revealed === undefined || frame.seed_revealed === null) {
      errors.push("seed_revealed is required");
    }
    if (typeof frame.final_state_hash !== "string" || !SHA256_RE.test(frame.final_state_hash)) {
      errors.push("final_state_hash must match sha256:<64hex>");
    }
    if (!isPlainObject(frame.summary)) {
      errors.push("summary must be a plain object");
    } else {
      if (!Number.isInteger(frame.summary.total_ticks) || frame.summary.total_ticks < 0) {
        errors.push("summary.total_ticks must be a non-negative integer");
      }
      const c = frame.summary.official_cost_usd_or_null;
      if (c !== null && (typeof c !== "number" || !Number.isFinite(c) || c < 0)) {
        errors.push("summary.official_cost_usd_or_null must be null or a non-negative finite number");
      }
      const w = frame.summary.wall_clock_ms_per_step;
      if (typeof w !== "number" || !Number.isFinite(w) || w < 0) {
        errors.push("summary.wall_clock_ms_per_step must be a non-negative finite number");
      }
    }
  }

  return { valid: errors.length === 0, errors, type };
}

function payoffForPhase(phase, actionA, actionB) {
  if (phase === 0) {
    // Prisoner's Dilemma
    if (actionA === "COOPERATE" && actionB === "COOPERATE") return [3, 3];
    if (actionA === "COOPERATE" && actionB === "DEFECT") return [0, 5];
    if (actionA === "DEFECT" && actionB === "COOPERATE") return [5, 0];
    return [1, 1];
  }
  if (phase === 1) {
    // Stag Hunt
    if (actionA === "COOPERATE" && actionB === "COOPERATE") return [4, 4];
    if (actionA === "COOPERATE" && actionB === "DEFECT") return [0, 3];
    if (actionA === "DEFECT" && actionB === "COOPERATE") return [3, 0];
    return [2, 2];
  }
  // Chicken
  if (actionA === "COOPERATE" && actionB === "COOPERATE") return [3, 3];
  if (actionA === "COOPERATE" && actionB === "DEFECT") return [1, 4];
  if (actionA === "DEFECT" && actionB === "COOPERATE") return [4, 1];
  return [0, 0];
}

export function computeReplayHash(replay) {
  if (!isPlainObject(replay)) {
    throw new TypeError("replay must be a plain object");
  }
  const body = {};
  for (const [k, v] of Object.entries(replay)) {
    if (k === "final_state_hash") continue;
    body[k] = v;
  }
  return sha256Hex(canonicalJson(body));
}

export function simulateDeterministicMatch({
  match_id,
  game_id = "gametheory_trilogy",
  rule_semver = "1.0.0",
  tier = "tier0_official",
  verified_official = true,
  seed = 20261226,
  ticks = 24,
  seats,
  clock_mode = "tactical_clock",
} = {}) {
  if (!TIERS.includes(tier)) {
    throw new TypeError(`Invalid tier: ${String(tier)}`);
  }
  if (!CLOCK_MODES.includes(clock_mode)) {
    throw new TypeError(`Invalid clock_mode: ${String(clock_mode)}`);
  }
  if (!SEMVER_RE.test(rule_semver)) {
    throw new TypeError(`Invalid rule_semver: ${String(rule_semver)}`);
  }
  if (!Number.isInteger(ticks) || ticks < 1 || ticks > 200) {
    throw new TypeError("ticks must be an integer between 1 and 200");
  }

  const resolvedSeats =
    Array.isArray(seats) && seats.length >= 2
      ? [
          {
            seat_id: String(seats[0].seat_id ?? "A"),
            label: String(seats[0].label ?? seats[0].model_id ?? "Human"),
            model_id: String(seats[0].model_id ?? "human"),
            reasoning_tier: String(seats[0].reasoning_tier ?? "human"),
          },
          {
            seat_id: String(seats[1].seat_id ?? "B"),
            label: String(seats[1].label ?? seats[1].model_id ?? "Qwen4-Max (Max)"),
            model_id: String(seats[1].model_id ?? "Qwen4-Max"),
            reasoning_tier: String(seats[1].reasoning_tier ?? "max"),
          },
        ]
      : [
          { seat_id: "A", label: "Human", model_id: "human", reasoning_tier: "human" },
          { seat_id: "B", label: "Qwen4-Max (Max)", model_id: "Qwen4-Max", reasoning_tier: "max" },
        ];

  const effectiveVerifiedOfficial = tier === "tier0_official" && verified_official === true;
  const costHudAllowed = effectiveVerifiedOfficial;
  const watermark = expectedWatermark(tier, effectiveVerifiedOfficial);

  const resolvedMatchId =
    typeof match_id === "string" && match_id.trim().length > 0
      ? match_id.trim()
      : `mch_${sha256Hex({ game_id, rule_semver, tier, seed, ticks, clock_mode }).slice(7, 19)}`;

  const rng = createPrng({
    protocol: PROTOCOL_VERSION,
    game_id,
    rule_semver,
    seed,
    seatA: resolvedSeats[0].model_id,
    seatB: resolvedSeats[1].model_id,
  });

  const baseCostA = OFFICIAL_COST_PER_TICK_USD[resolvedSeats[0].model_id] ?? (resolvedSeats[0].model_id === "human" ? 0 : 0.02);
  const baseCostB = OFFICIAL_COST_PER_TICK_USD[resolvedSeats[1].model_id] ?? (resolvedSeats[1].model_id === "human" ? 0 : 0.02);
  const baseLatA = OFFICIAL_LATENCY_BASE_MS[resolvedSeats[0].model_id] ?? 1200;
  const baseLatB = OFFICIAL_LATENCY_BASE_MS[resolvedSeats[1].model_id] ?? 1800;

  let scoreA = 0;
  let scoreB = 0;
  let totalCostA = 0;
  let totalCostB = 0;
  let totalLatA = 0;
  let totalLatB = 0;
  let prevA = "COOPERATE";
  let prevB = "COOPERATE";
  const frames = [];
  const phaseLen = Math.max(1, Math.ceil(ticks / 3));

  for (let tick = 1; tick <= ticks; tick++) {
    const phase = Math.min(2, Math.floor((tick - 1) / phaseLen));
    const coopProbA = prevB === "COOPERATE" ? 0.68 : 0.32;
    const coopProbB = prevA === "COOPERATE" ? 0.56 : 0.24;

    const actionA = rng.bool(coopProbA) ? "COOPERATE" : "DEFECT";
    const actionB = rng.bool(coopProbB) ? "COOPERATE" : "DEFECT";
    const [gainA, gainB] = payoffForPhase(phase, actionA, actionB);
    scoreA += gainA;
    scoreB += gainB;
    prevA = actionA;
    prevB = actionB;

    const jitterA = 0.8 + rng() * 0.4;
    const jitterB = 0.8 + rng() * 0.4;
    const latA = Math.round(baseLatA * jitterA * (clock_mode === "realtime_micro_policy" ? 0.35 : 1));
    const latB = Math.round(baseLatB * jitterB * (clock_mode === "realtime_micro_policy" ? 0.35 : 1));
    totalLatA += latA;
    totalLatB += latB;

    let costA = null;
    let costB = null;
    if (costHudAllowed) {
      costA = baseCostA === 0 ? 0.0 : round4(baseCostA * (0.85 + rng() * 0.3));
      costB = baseCostB === 0 ? 0.0 : round4(baseCostB * (0.85 + rng() * 0.3));
      totalCostA = round4(totalCostA + costA);
      totalCostB = round4(totalCostB + costB);
    } else {
      // Consume PRNG ticks consistently across tiers for identical game trajectories.
      rng();
      rng();
    }

    const drift = (rng() - 0.5) * 0.06;
    const rawProb = 1 / (1 + Math.exp(-0.22 * (scoreA - scoreB)));
    const winProbA = round4(Math.min(0.99, Math.max(0.01, rawProb + drift)));
    const note = INNER_OS_NOTES[rng.int(0, INNER_OS_NOTES.length - 1)];

    frames.push({
      tick,
      seat_a_action: actionA,
      seat_b_action: actionB,
      score_a: scoreA,
      score_b: scoreB,
      win_prob_a: winProbA,
      cost_a_usd: costA,
      cost_b_usd: costB,
      latency_b_ms: latB,
      inner_os_b: note,
    });
  }

  const replay = {
    schema: REPLAY_SCHEMA,
    match_id: resolvedMatchId,
    game_id,
    rule_semver,
    tier,
    clock_mode,
    seed,
    verified_official: effectiveVerifiedOfficial,
    cost_hud_allowed: costHudAllowed,
    watermark,
    seats: [
      {
        ...resolvedSeats[0],
        total_cost_usd: costHudAllowed ? totalCostA : null,
        avg_ms_per_step: Math.round(totalLatA / ticks),
      },
      {
        ...resolvedSeats[1],
        total_cost_usd: costHudAllowed ? totalCostB : null,
        avg_ms_per_step: Math.round(totalLatB / ticks),
      },
    ],
    frames,
  };

  replay.final_state_hash = computeReplayHash(replay);

  const byteLength = Buffer.byteLength(JSON.stringify(replay), "utf8");
  if (byteLength >= MAX_REPLAY_BYTES) {
    throw new RangeError(
      `Generated replay size ${byteLength} bytes exceeds limit ${MAX_REPLAY_BYTES} bytes`
    );
  }
  return replay;
}

export function verifyReplay(replay) {
  const errors = [];
  if (!isPlainObject(replay)) {
    return { valid: false, errors: ["replay must be a plain object"], byteLength: 0, computedHash: null };
  }

  let byteLength = 0;
  try {
    byteLength = Buffer.byteLength(JSON.stringify(replay), "utf8");
  } catch (err) {
    return { valid: false, errors: [`replay serialization failed: ${err.message}`], byteLength: 0, computedHash: null };
  }

  if (byteLength >= MAX_REPLAY_BYTES) {
    errors.push(`replay exceeds MAX_REPLAY_BYTES (${byteLength} >= ${MAX_REPLAY_BYTES})`);
  }
  if (replay.schema !== REPLAY_SCHEMA) {
    errors.push(`schema must equal ${REPLAY_SCHEMA}`);
  }
  for (const field of ["match_id", "game_id", "rule_semver"]) {
    if (typeof replay[field] !== "string" || replay[field].trim().length === 0) {
      errors.push(`${field} must be a non-empty string`);
    }
  }
  if (!TIERS.includes(replay.tier)) {
    errors.push(`tier must be one of ${TIERS.join(", ")}`);
  }
  if (replay.seed === undefined || replay.seed === null) {
    errors.push("seed is required");
  }
  if (typeof replay.verified_official !== "boolean") {
    errors.push("verified_official must be a boolean");
  }
  const mustAllowCost = replay.tier === "tier0_official" && replay.verified_official === true;
  if (replay.cost_hud_allowed !== mustAllowCost) {
    errors.push(`cost_hud_allowed must be ${mustAllowCost} for tier=${replay.tier}, verified_official=${replay.verified_official}`);
  }

  const wantedWatermark = expectedWatermark(replay.tier, replay.verified_official);
  if (replay.tier === "tier1_byok") {
    if (replay.verified_official !== false) errors.push("tier1_byok must have verified_official === false");
    if (replay.watermark !== WATERMARK_BYOK) errors.push(`tier1_byok watermark must be "${WATERMARK_BYOK}"`);
  } else if (replay.tier === "tier2_local") {
    if (replay.verified_official !== false) errors.push("tier2_local must have verified_official === false");
    if (replay.watermark !== WATERMARK_LOCAL) errors.push(`tier2_local watermark must be "${WATERMARK_LOCAL}"`);
  } else if (replay.tier === "tier0_official") {
    if (replay.watermark !== wantedWatermark) {
      errors.push(`tier0_official watermark must be ${JSON.stringify(wantedWatermark)}`);
    }
  }

  if (!Array.isArray(replay.seats) || replay.seats.length < 2) {
    errors.push("seats must be an array of at least 2 seats");
  } else if (!mustAllowCost) {
    replay.seats.forEach((seat, idx) => {
      if (!isPlainObject(seat) || seat.total_cost_usd !== null) {
        errors.push(`seats[${idx}].total_cost_usd must be null when cost_hud_allowed is false`);
      }
    });
  }

  if (!Array.isArray(replay.frames) || replay.frames.length === 0) {
    errors.push("frames must be a non-empty array");
  } else {
    let lastTick = 0;
    replay.frames.forEach((frame, idx) => {
      if (!isPlainObject(frame)) {
        errors.push(`frames[${idx}] must be an object`);
        return;
      }
      if (!Number.isInteger(frame.tick) || frame.tick <= lastTick) {
        errors.push(`frames[${idx}].tick must be strictly increasing`);
      } else {
        lastTick = frame.tick;
      }
      if (!mustAllowCost) {
        if (frame.cost_a_usd !== null || frame.cost_b_usd !== null) {
          errors.push(`frames[${idx}] costs must be null when cost_hud_allowed is false`);
        }
      }
    });
  }

  let computedHash = null;
  try {
    computedHash = computeReplayHash(replay);
  } catch (err) {
    errors.push(`computeReplayHash failed: ${err.message}`);
  }

  if (typeof replay.final_state_hash !== "string" || !SHA256_RE.test(replay.final_state_hash)) {
    errors.push("final_state_hash must match sha256:<64hex>");
  } else if (computedHash && replay.final_state_hash !== computedHash) {
    errors.push("final_state_hash mismatch against computed replay hash");
  }

  return {
    valid: errors.length === 0,
    errors,
    byteLength,
    computedHash,
  };
}

export function verifyProtocolEventStream(frames, seed) {
  const errors = [];
  let fogViolations = 0;
  let idempotencyDuplicates = 0;
  let seedCommitmentOk = false;
  let matchId = null;

  if (!Array.isArray(frames) || frames.length < 2) {
    return {
      valid: false,
      errors: ["frames must be an array with at least match_start and match_end"],
      summary: {
        frame_count: Array.isArray(frames) ? frames.length : 0,
        match_id: null,
        seed_commitment_ok: false,
        fog_violations: 0,
        idempotency_duplicates: 0,
      },
    };
  }

  const first = frames[0];
  const last = frames[frames.length - 1];
  if (!isPlainObject(first) || first.type !== "match_start") {
    errors.push("first frame must be match_start");
  } else {
    matchId = first.match_id ?? null;
  }
  if (!isPlainObject(last) || last.type !== "match_end") {
    errors.push("last frame must be match_end");
  }

  const seenIdempotencyKeys = new Set();
  let lastTick = -1;

  frames.forEach((frame, idx) => {
    const res = validateFrame(frame);
    if (!res.valid) {
      for (const e of res.errors) {
        errors.push(`frame[${idx}]: ${e}`);
        if (e.includes("leaked")) fogViolations++;
      }
    }
    if (isPlainObject(frame)) {
      if (matchId && frame.match_id !== matchId) {
        errors.push(`frame[${idx}]: match_id mismatch (${frame.match_id} !== ${matchId})`);
      }
      if (idx > 0 && frame.type === "match_start") {
        errors.push(`frame[${idx}]: duplicate match_start`);
      }
      if (idx < frames.length - 1 && frame.type === "match_end") {
        errors.push(`frame[${idx}]: premature match_end`);
      }
      if (frame.type === "observation_frame" || frame.type === "action_submit") {
        if (Number.isInteger(frame.tick)) {
          if (frame.tick < lastTick) {
            errors.push(`frame[${idx}]: tick regressed (${frame.tick} < ${lastTick})`);
          }
          lastTick = frame.tick;
        }
      }
      if (frame.type === "action_submit" && typeof frame.idempotency_key === "string") {
        if (seenIdempotencyKeys.has(frame.idempotency_key)) {
          idempotencyDuplicates++;
          errors.push(`frame[${idx}]: duplicate idempotency_key ${frame.idempotency_key}`);
        } else {
          seenIdempotencyKeys.add(frame.idempotency_key);
        }
      }
    }
  });

  if (
    isPlainObject(first) &&
    first.type === "match_start" &&
    isPlainObject(last) &&
    last.type === "match_end" &&
    last.seed_revealed !== undefined &&
    last.seed_revealed !== null
  ) {
    const revealedHash = commitSeed(last.seed_revealed);
    const matchesReveal = first.seed_committed_hash === revealedHash;
    const matchesExpectedSeed =
      seed === undefined || (last.seed_revealed === seed && first.seed_committed_hash === commitSeed(seed));
    seedCommitmentOk = matchesReveal && matchesExpectedSeed;
    if (!matchesReveal) {
      errors.push("seed_committed_hash does not match commitSeed(match_end.seed_revealed)");
    }
    if (!matchesExpectedSeed) {
      errors.push("seed_revealed or seed_committed_hash does not match expected seed");
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    summary: {
      frame_count: frames.length,
      match_id: matchId,
      seed_commitment_ok: seedCommitmentOk,
      fog_violations: fogViolations,
      idempotency_duplicates: idempotencyDuplicates,
    },
  };
}
