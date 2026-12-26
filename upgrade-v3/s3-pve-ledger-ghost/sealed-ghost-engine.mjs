/**
 * MotionArena v3 — Sealed-Seed Ghost PvE & L0->L2 Funnel Core
 * Module: upgrade-v3/s3-pve-ledger-ghost/sealed-ghost-engine.mjs
 * Zero external npm dependencies (Node.js v24 stdlib only: node:crypto, node:fs, node:path).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const L1_DAILY_CAP_USD = 20;
export const L1_PER_MIN_CAP_USD = 0.50;
export const HEARTBEAT_INTERVAL_MS = 5000;
export const MAX_DRIFT_MS = 1500;
export const DEFAULT_SEALED_POOL_SIZE = 64;
export const DEFAULT_SEALED_TTL_MS = 300_000;
export const DEFAULT_BYOK_MAX_WORKERS = 2;
export const DEFAULT_BYOK_MAX_QUEUE_SIZE = 32;
export const DEFAULT_PUBLIC_SEED = 20261226;
export const DEFAULT_QUANTUM_TICKS = 12;
export const DEFAULT_RULE_SEMVER = '1.0.0';
export const REPLAY_SCORE_TOLERANCE = 0.02;

export const OFFICIAL_GHOST_MODELS = Object.freeze([
  'Qwen4-Max',
  'Qwen4-35B',
  'DeepSeek-V4.1-Flash',
  'DeepSeek-V4-Pro',
  'GLM-5.4',
  'Qwen3.8-Max',
  'Gemini-4-Neon',
  'Claude Opus 5.5',
]);

export const FORBIDDEN_HIDDEN_KEYS = Object.freeze([
  'hand',
  'hands',
  'deck',
  'hole_cards',
  'private_bid',
  'opponent_hand',
  'secret',
  's_sealed',
  'seed_raw',
  'persona_prompt',
  'inner_os',
  'thought_summary',
  'api_key',
  'token',
  'cookie',
]);

const EXTENDED_FORBIDDEN_KEY_SET = new Set([
  ...FORBIDDEN_HIDDEN_KEYS,
  'raw_seed',
  'server_secret',
  'cookies',
  'apikey',
  'api-key',
  'x-user-api-key',
  'x_user_api_key',
  'auth_token',
  'access_token',
  'refresh_token',
  'bearer_token',
  'private_hand',
  'opponent_cards',
  'system_prompt',
  'chain_of_thought',
  'raw_reply',
]);

const QUARANTINED_GAME_IDS = new Set(['h5-17']);

const DEFAULT_TIER_S_GAMES = Object.freeze([
  // 6 bespoke PvE
  'pve_gomoku',
  'pve_gametheory',
  'pve_debate',
  'pve_xmas_gift',
  'pve_blizzard',
  'pve_magic_tower',
  // 9 BotStudio Node kernels
  'caravan',
  'rails',
  'tycoon',
  'lantern-watch',
  'mahjong',
  'sealed-bid',
  'doudizhu',
  'zuma',
  'tank-code-as-policy',
  // 10 Vault H5 games
  'wakr-ra2-gonghui',
  'p80-04-pvz',
  'p80-52-tank',
  'p80-02-bunengsi',
  'p80-59-shenjingmao',
  'p80-58-3dboxing',
  'p80-63-squishybird',
  'p431-cjmla',
  'p431-cutfruit',
  'p80-65-xiangqi',
  // 1 Musket Brawl
  'waky-musket-brawl',
]);

const GHOST_ROSTER = Object.freeze([
  { ghost_id: 'qwen4_max_anchor', model_id: 'Qwen4-Max', skill_bias: 0.14, volatility: 0.05 },
  { ghost_id: 'deepseek_v4_1_flash_anchor', model_id: 'DeepSeek-V4.1-Flash', skill_bias: 0.08, volatility: 0.07 },
  { ghost_id: 'glm_5_4_anchor', model_id: 'GLM-5.4', skill_bias: 0.10, volatility: 0.06 },
  { ghost_id: 'qwen4_35b_anchor', model_id: 'Qwen4-35B', skill_bias: 0.02, volatility: 0.08 },
  { ghost_id: 'deepseek_v4_pro_anchor', model_id: 'DeepSeek-V4-Pro', skill_bias: 0.13, volatility: 0.05 },
  { ghost_id: 'qwen3_8_max_anchor', model_id: 'Qwen3.8-Max', skill_bias: 0.07, volatility: 0.06 },
  { ghost_id: 'gemini_4_neon_anchor', model_id: 'Gemini-4-Neon', skill_bias: 0.15, volatility: 0.05 },
  { ghost_id: 'claude_opus_5_5_anchor', model_id: 'Claude Opus 5.5', skill_bias: 0.14, volatility: 0.04 },
]);

const PREWARM_GHOST_IDS = Object.freeze([
  'qwen4_max_anchor',
  'deepseek_v4_1_flash_anchor',
  'glm_5_4_anchor',
]);

const GHOST_BY_ID = new Map(GHOST_ROSTER.map((g) => [g.ghost_id, g]));
const MODEL_BY_LOWER = new Map(OFFICIAL_GHOST_MODELS.map((m) => [m.toLowerCase(), m]));
const PRIVATE_PATH_REGEX = /\/(?:Users|Volumes)\/[^\s"'<>]+/g;
const SECRET_TOKEN_REGEX = /\bsk-[a-zA-Z0-9_-]{8,}\b/g;
const HEX_64_REGEX = /^[0-9a-f]{64}$/i;
const SAFE_ID_REGEX = /^[a-zA-Z0-9._:-]{1,128}$/;
const SEMVER_REGEX = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/;
const NONCE_REGEX = /^[a-zA-Z0-9._-]{8,128}$/;

function clamp(num, min, max) {
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

function clampInt(num, min, max, fallback = min) {
  const n = Number(num);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function round4(num) {
  return Math.round(num * 10000) / 10000;
}

function round2(num) {
  return Math.round(num * 100) / 100;
}

function stripPrivatePaths(str) {
  return String(str ?? '').replace(PRIVATE_PATH_REGEX, '[redacted-path]');
}

function normalizeModelId(input) {
  const candidate = String(input ?? '').trim();
  if (!candidate) return OFFICIAL_GHOST_MODELS[0];
  const exact = MODEL_BY_LOWER.get(candidate.toLowerCase());
  return exact || OFFICIAL_GHOST_MODELS[0];
}

function normalizeGhostDescriptor(ghostId) {
  const raw = String(ghostId ?? '').trim();
  if (!raw) return GHOST_ROSTER[0];
  const known = GHOST_BY_ID.get(raw);
  if (known) return known;
  const h = fnv1a32(raw);
  const picked = GHOST_ROSTER[h % GHOST_ROSTER.length];
  return {
    ghost_id: raw.slice(0, 96),
    model_id: picked.model_id,
    skill_bias: picked.skill_bias,
    volatility: picked.volatility,
  };
}

function fnv1a32(input) {
  const str = String(input ?? '');
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function createMulberry32(seedInt) {
  let state = seedInt >>> 0;
  return function nextFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function timingSafeHexEqual(expectedHex, providedHex) {
  if (typeof expectedHex !== 'string' || typeof providedHex !== 'string') return false;
  if (!HEX_64_REGEX.test(expectedHex) || !HEX_64_REGEX.test(providedHex)) return false;
  const a = Buffer.from(expectedHex.toLowerCase(), 'hex');
  const b = Buffer.from(providedHex.toLowerCase(), 'hex');
  if (a.length !== b.length || a.length !== 32) return false;
  return crypto.timingSafeEqual(a, b);
}

function isForbiddenKey(key) {
  const norm = String(key ?? '').trim().toLowerCase();
  return EXTENDED_FORBIDDEN_KEY_SET.has(norm);
}

function sanitizeLabel(value, fallback = 'steady') {
  const raw = stripPrivatePaths(value)
    .replace(SECRET_TOKEN_REGEX, '[redacted-key]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
  if (!raw) return fallback;
  return raw.slice(0, 64);
}

function cloneSafePayload(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  const t = typeof value;
  if (t === 'string') return stripPrivatePaths(value);
  if (t === 'number') return Number.isFinite(value) ? value : 0;
  if (t === 'boolean') return value;
  if (t !== 'object') return undefined;
  if (seen.has(value)) return undefined;
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => cloneSafePayload(item, seen));
  }
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (isForbiddenKey(k)) continue;
    const cleaned = cloneSafePayload(v, seen);
    if (cleaned !== undefined) out[k] = cleaned;
  }
  return out;
}

function validateSafeId(value, fieldName) {
  const s = String(value ?? '').trim();
  if (!s || !SAFE_ID_REGEX.test(s)) {
    return {
      ok: false,
      error: {
        ok: false,
        status: 400,
        code: `invalid_${fieldName}`,
        message: `Field '${fieldName}' must be 1-128 chars of [a-zA-Z0-9._:-].`,
        solutions: [
          `Provide a non-empty alphanumeric '${fieldName}' value.`,
          'Use URL-safe IDs without spaces or filesystem paths.',
        ],
      },
    };
  }
  return { ok: true, value: s };
}

function buildPhaseLabel(progressPct, dangerIndex, terminalState, rng) {
  if (terminalState) return 'finished';
  if (dangerIndex >= 0.72) return 'high_pressure';
  if (progressPct < 15) return 'opening';
  if (progressPct < 45) return rng() > 0.5 ? 'tempo_probe' : 'positioning';
  if (progressPct < 78) return dangerIndex > 0.48 ? 'contested' : 'advantage';
  return 'endgame';
}

function generateDeterministicFrames({
  gameId,
  seed,
  ghostDesc,
  frameCount = 40,
  quantumTicks = DEFAULT_QUANTUM_TICKS,
}) {
  const seedKey = `${gameId}::${String(seed)}::${ghostDesc.ghost_id}`;
  const rng = createMulberry32(fnv1a32(seedKey));
  const frames = [];
  const total = clampInt(frameCount, 8, 600, 40);
  let score = clamp(0.18 + rng() * 0.14 + ghostDesc.skill_bias * 0.25, 0.05, 0.55);
  let winProb = clamp(0.46 + ghostDesc.skill_bias * 0.4 + (rng() - 0.5) * 0.12, 0.2, 0.78);
  const peakDangerAt = 0.45 + rng() * 0.35;

  for (let i = 0; i < total; i++) {
    const frac = total === 1 ? 1 : i / (total - 1);
    const tick = i * quantumTicks;
    const tVirtualMs = i * 200;
    const progressPct = round2(frac * 100);
    const wave = Math.sin(frac * Math.PI * 2 + rng() * 0.6) * ghostDesc.volatility;
    const bell = Math.exp(-Math.pow((frac - peakDangerAt) / 0.22, 2));
    const dangerIndex = round4(
      clamp(0.18 + bell * 0.56 + (rng() - 0.5) * 0.14, 0.04, 0.96),
    );
    const stepGain = (0.015 + rng() * 0.016) * (0.85 + ghostDesc.skill_bias);
    score = round4(clamp(score + stepGain + wave * 0.35, 0.02, 0.99));
    winProb = round4(
      clamp(winProb + (stepGain - dangerIndex * 0.018) * 0.9 + (rng() - 0.48) * 0.045, 0.05, 0.98),
    );
    const terminalState = i === total - 1;
    const label = sanitizeLabel(buildPhaseLabel(progressPct, dangerIndex, terminalState, rng));

    frames.push(
      Object.freeze({
        tick,
        t_virtual_ms: tVirtualMs,
        score_norm: score,
        progress_pct: progressPct,
        danger_index: dangerIndex,
        terminal_state: terminalState,
        win_prob: winProb,
        label,
      }),
    );
  }
  return Object.freeze(frames);
}

/**
 * Create a SHA-256 commitment string ("sha256:<hex>") for a raw sealed seed.
 * @param {string|Buffer} rawSeed
 * @returns {string}
 */
export function createSeedCommitment(rawSeed) {
  if (rawSeed === null || rawSeed === undefined || String(rawSeed).length === 0) {
    throw new TypeError('createSeedCommitment requires a non-empty rawSeed.');
  }
  const digest = crypto.createHash('sha256').update(rawSeed).digest('hex');
  return `sha256:${digest}`;
}

/**
 * Compute HMAC-SHA256(key = rawSeed, msg = bound payload).
 * Supports 4-tuple L2 binding `(user_id, match_id, rule_semver, nonce)` via:
 *   - computeSealedHmac(rawSeed, { userId, matchId, ruleSemver, nonce })
 *   - computeSealedHmac(rawSeed, matchId, { userId, ruleSemver, nonce })
 * And retains legacy 2-arg form computeSealedHmac(rawSeed, matchId).
 * @param {string|Buffer} rawSeed
 * @param {string|object} matchIdOrBinding
 * @param {object|null} [binding=null]
 * @returns {string} 64-char lowercase hex digest
 */
export function computeSealedHmac(rawSeed, matchIdOrBinding, binding = null) {
  if (rawSeed === null || rawSeed === undefined || String(rawSeed).length === 0) {
    throw new TypeError('computeSealedHmac requires a non-empty rawSeed.');
  }
  let msg;
  if (matchIdOrBinding && typeof matchIdOrBinding === 'object') {
    const b = matchIdOrBinding;
    const u = String(b.userId ?? b.user_id ?? '');
    const m = String(b.matchId ?? b.match_id ?? '');
    const r = String(b.ruleSemver ?? b.rule_semver ?? DEFAULT_RULE_SEMVER);
    const n = String(b.nonce ?? '');
    if (!u || !m || !r || !n) {
      throw new TypeError('computeSealedHmac binding requires userId, matchId, ruleSemver, and nonce.');
    }
    msg = `${u}|${m}|${r}|${n}`;
  } else if (binding && typeof binding === 'object') {
    const m = String(matchIdOrBinding ?? '');
    const u = String(binding.userId ?? binding.user_id ?? '');
    const r = String(binding.ruleSemver ?? binding.rule_semver ?? DEFAULT_RULE_SEMVER);
    const n = String(binding.nonce ?? '');
    if (!u || !m || !r || !n) {
      throw new TypeError('computeSealedHmac binding requires userId, matchId, ruleSemver, and nonce.');
    }
    msg = `${u}|${m}|${r}|${n}`;
  } else {
    msg = String(matchIdOrBinding ?? '');
    if (!msg) {
      throw new TypeError('computeSealedHmac requires a non-empty matchId.');
    }
  }
  return crypto.createHmac('sha256', rawSeed).update(msg).digest('hex');
}

function computeServerEnvelopeSig(serverSecret, { matchId, seedId, seedCommitment, userId, ruleSemver, nonce }) {
  const payload = `${userId}|${matchId}|${ruleSemver}|${nonce}|${seedId}|${seedCommitment}`;
  return crypto.createHmac('sha256', serverSecret).update(payload).digest('hex');
}

function timingSafeStringEqual(expected, provided) {
  if (typeof expected !== 'string' || typeof provided !== 'string') return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Validate strictly monotonic input_sequence (seq and/or tick strictly increasing,
 * no duplicates or regressions, optional t_virtual_ms non-decreasing).
 * @param {Array<object>} inputSequence
 */
export function validateInputSequence(inputSequence) {
  if (!Array.isArray(inputSequence) || inputSequence.length === 0) {
    return {
      ok: false,
      code: 'MISSING_INPUT_SEQUENCE',
      message: 'input_sequence must be a non-empty array of sequenced/timestamped player inputs.',
    };
  }
  if (inputSequence.length > 20_000) {
    return {
      ok: false,
      code: 'INPUT_SEQUENCE_TOO_LARGE',
      message: 'input_sequence exceeds maximum 20,000 events.',
    };
  }

  let prevSeq = -1;
  let prevTick = -1;
  let prevVirtualMs = -1;
  let requireSeq = false;
  let requireTick = false;
  const normalized = [];

  for (let i = 0; i < inputSequence.length; i += 1) {
    const raw = inputSequence[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {
        ok: false,
        code: 'INVALID_INPUT_EVENT',
        index: i,
        message: `input_sequence[${i}] must be a plain object.`,
      };
    }

    const rawSeq = raw.seq !== undefined ? raw.seq : raw.input_seq;
    const rawTick = raw.tick;
    const hasSeq = rawSeq !== undefined && rawSeq !== null;
    const hasTick = rawTick !== undefined && rawTick !== null;

    if (!hasSeq && !hasTick) {
      return {
        ok: false,
        code: 'INVALID_INPUT_EVENT',
        index: i,
        message: `input_sequence[${i}] must provide monotonic integer seq and/or tick.`,
      };
    }

    if (i === 0) {
      requireSeq = hasSeq;
      requireTick = hasTick;
    } else {
      if (requireSeq && !hasSeq) {
        return {
          ok: false,
          code: 'NON_MONOTONIC_INPUT_SEQUENCE',
          index: i,
          message: `input_sequence[${i}] omitted seq after earlier events provided seq.`,
        };
      }
      if (requireTick && !hasTick) {
        return {
          ok: false,
          code: 'NON_MONOTONIC_INPUT_SEQUENCE',
          index: i,
          message: `input_sequence[${i}] omitted tick after earlier events provided tick.`,
        };
      }
    }

    let seq = null;
    if (hasSeq) {
      const sNum = Number(rawSeq);
      if (!Number.isSafeInteger(sNum) || sNum < 0) {
        return {
          ok: false,
          code: 'INVALID_INPUT_EVENT',
          index: i,
          message: `input_sequence[${i}].seq must be a non-negative integer.`,
        };
      }
      if (sNum <= prevSeq) {
        return {
          ok: false,
          code: 'NON_MONOTONIC_INPUT_SEQUENCE',
          index: i,
          prev_seq: prevSeq,
          seq: sNum,
          message: `input_sequence[${i}].seq (${sNum}) must be strictly greater than previous seq (${prevSeq}).`,
        };
      }
      prevSeq = sNum;
      seq = sNum;
    }

    let tick = null;
    if (hasTick) {
      const tNum = Number(rawTick);
      if (!Number.isSafeInteger(tNum) || tNum < 0) {
        return {
          ok: false,
          code: 'INVALID_INPUT_EVENT',
          index: i,
          message: `input_sequence[${i}].tick must be a non-negative integer.`,
        };
      }
      if (tNum <= prevTick) {
        return {
          ok: false,
          code: 'NON_MONOTONIC_INPUT_SEQUENCE',
          index: i,
          prev_tick: prevTick,
          tick: tNum,
          message: `input_sequence[${i}].tick (${tNum}) must be strictly greater than previous tick (${prevTick}).`,
        };
      }
      prevTick = tNum;
      tick = tNum;
    }

    const rawVirt = raw.t_virtual_ms !== undefined ? raw.t_virtual_ms : raw.tVirtualMs;
    let tVirtualMs = null;
    if (rawVirt !== undefined && rawVirt !== null) {
      const vNum = Number(rawVirt);
      if (!Number.isFinite(vNum) || vNum < 0) {
        return {
          ok: false,
          code: 'INVALID_INPUT_EVENT',
          index: i,
          message: `input_sequence[${i}].t_virtual_ms must be a finite non-negative number.`,
        };
      }
      if (vNum < prevVirtualMs) {
        return {
          ok: false,
          code: 'NON_MONOTONIC_INPUT_SEQUENCE',
          index: i,
          prev_virtual_ms: prevVirtualMs,
          t_virtual_ms: vNum,
          message: `input_sequence[${i}].t_virtual_ms (${vNum}) regressed below previous (${prevVirtualMs}).`,
        };
      }
      prevVirtualMs = vNum;
      tVirtualMs = Math.trunc(vNum);
    }

    const action = sanitizeLabel(
      raw.action ?? raw.input ?? raw.move ?? raw.cmd ?? raw.type ?? 'step',
      'step',
    );
    const valueNum =
      raw.value !== undefined && Number.isFinite(Number(raw.value))
        ? round4(clamp(Number(raw.value), -1000, 1000))
        : 0;

    normalized.push({
      seq: seq !== null ? seq : i,
      tick: tick !== null ? tick : i * DEFAULT_QUANTUM_TICKS,
      t_virtual_ms: tVirtualMs,
      action,
      value: valueNum,
    });
  }

  return { ok: true, count: normalized.length, events: normalized };
}

/**
 * Deterministic server-side replay score recomputation from (seed, gameId, inputSequence, ruleSemver).
 * Never trusts client-claimed score_norm inside input events.
 * @param {string} seed
 * @param {string} gameId
 * @param {Array<object>} inputSequence
 * @param {string} [ruleSemver='1.0.0']
 */
export function recomputeScoreFromInputs(seed, gameId, inputSequence, ruleSemver = DEFAULT_RULE_SEMVER) {
  const cleanSeed = String(seed ?? '').trim();
  const cleanGame = String(gameId ?? '').trim();
  const cleanRule = String(ruleSemver ?? DEFAULT_RULE_SEMVER).trim();
  if (!cleanSeed || !cleanGame || !SEMVER_REGEX.test(cleanRule)) {
    return {
      ok: false,
      code: 'INVALID_REPLAY_ARGS',
      message: 'Valid seed, gameId, and semver ruleSemver are required for deterministic replay recompute.',
    };
  }
  const seqCheck = validateInputSequence(inputSequence);
  if (!seqCheck.ok) {
    return seqCheck;
  }

  const events = seqCheck.events;
  const rng = createMulberry32(fnv1a32(`${cleanGame}|${cleanRule}|${cleanSeed}`));
  let stateHash = fnv1a32(`init|${cleanGame}|${cleanRule}|${cleanSeed}`);
  let score = clamp(0.15 + rng() * 0.12, 0.05, 0.35);
  let momentum = 0;
  let prevTick = 0;

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    const tickDelta = Math.max(1, ev.tick - prevTick);
    prevTick = ev.tick;
    const actionHash = fnv1a32(`${ev.action}|${ev.seq}|${ev.tick}|${ev.value}`);
    stateHash = fnv1a32(`${stateHash}:${actionHash}:${tickDelta}`);
    const stepRoll = ((stateHash >>> 0) / 4294967296) * 0.6 + rng() * 0.4;
    const cadenceFactor = clamp(1 - Math.abs(tickDelta - DEFAULT_QUANTUM_TICKS) / 120, 0.45, 1.0);
    const delta = (stepRoll - 0.32) * 0.055 * cadenceFactor;
    momentum = clamp(momentum * 0.72 + delta, -0.04, 0.06);
    score = clamp(score + Math.max(-0.025, delta + momentum * 0.35), 0.01, 0.99);
  }

  const scoreNorm = round4(score);
  const replayDigest = `sha256:${crypto
    .createHash('sha256')
    .update(`${cleanGame}|${cleanRule}|${cleanSeed}|${events.length}|${stateHash}|${scoreNorm}`)
    .digest('hex')}`;

  return {
    ok: true,
    game_id: cleanGame,
    rule_semver: cleanRule,
    input_count: events.length,
    final_tick: events[events.length - 1].tick,
    final_seq: events[events.length - 1].seq,
    recomputed_score_norm: scoreNorm,
    replay_digest: replayDigest,
  };
}

/**
 * Strictly project any raw frame or match_replay.v2 event onto the 8 allowlisted scalar fields.
 * Guarantees zero hidden state leakage (hands, deck, prompts, inner_os, secrets, paths).
 * @param {object} rawFrame
 * @param {number} [index=0]
 * @returns {Readonly<{tick:number,t_virtual_ms:number,score_norm:number,progress_pct:number,danger_index:number,terminal_state:boolean,win_prob:number,label:string}>}
 */
export function sanitizeScalarGhostFrame(rawFrame, index = 0) {
  const src = rawFrame && typeof rawFrame === 'object' ? rawFrame : {};
  const tel = src.telemetry && typeof src.telemetry === 'object' ? src.telemetry : {};

  const pickNum = (val, alt, fallback) => {
    const n1 = Number(val);
    if (val !== undefined && val !== null && Number.isFinite(n1)) return n1;
    const n2 = Number(alt);
    if (alt !== undefined && alt !== null && Number.isFinite(n2)) return n2;
    return fallback;
  };

  const idx = Number.isFinite(Number(index)) ? Math.max(0, Math.trunc(Number(index))) : 0;
  const tick = Math.max(0, Math.trunc(pickNum(src.tick, tel.tick, idx * DEFAULT_QUANTUM_TICKS)));
  const tVirtualMs = Math.max(
    0,
    Math.trunc(pickNum(src.t_virtual_ms, tel.t_virtual_ms, idx * 200)),
  );
  const scoreNorm = round4(clamp(pickNum(src.score_norm, tel.score_norm, 0), 0, 1));
  const progressPct = round2(clamp(pickNum(src.progress_pct, tel.progress_pct, 0), 0, 100));
  const dangerIndex = round4(clamp(pickNum(src.danger_index, tel.danger_index, 0), 0, 1));
  const winProb = round4(clamp(pickNum(src.win_prob, tel.win_prob, 0.5), 0, 1));
  const terminalState = Boolean(
    src.terminal_state !== undefined ? src.terminal_state : tel.terminal_state,
  );
  const rawLabel =
    src.label !== undefined
      ? src.label
      : tel.label !== undefined
        ? tel.label
        : terminalState
          ? 'finished'
          : 'tick';
  const label = sanitizeLabel(rawLabel, terminalState ? 'finished' : 'tick');

  return Object.freeze({
    tick,
    t_virtual_ms: tVirtualMs,
    score_norm: scoreNorm,
    progress_pct: progressPct,
    danger_index: dangerIndex,
    terminal_state: terminalState,
    win_prob: winProb,
    label,
  });
}

/**
 * Recursively scan any payload and throw if any forbidden hidden-state key is detected.
 * @param {any} payload
 * @param {string} [rootPath='$']
 */
export function assertNoHiddenStateLeak(payload, rootPath = '$') {
  const seen = new WeakSet();
  const walk = (node, loc) => {
    if (node === null || node === undefined || typeof node !== 'object') return;
    if (seen.has(node)) return;
    seen.add(node);

    if (node instanceof Map) {
      for (const [k, v] of node.entries()) {
        if (typeof k === 'string' && isForbiddenKey(k)) {
          const err = new Error(`Hidden state leak detected at ${loc}.${k}`);
          err.code = 'hidden_state_leak';
          err.leaked_key = k;
          err.leaked_path = `${loc}.${k}`;
          throw err;
        }
        walk(v, `${loc}[${String(k)}]`);
      }
      return;
    }

    if (node instanceof Set) {
      let i = 0;
      for (const v of node.values()) {
        walk(v, `${loc}[${i++}]`);
      }
      return;
    }

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        walk(node[i], `${loc}[${i}]`);
      }
      return;
    }

    for (const [k, v] of Object.entries(node)) {
      if (isForbiddenKey(k)) {
        const err = new Error(`Hidden state leak detected at ${loc}.${k}`);
        err.code = 'hidden_state_leak';
        err.leaked_key = k;
        err.leaked_path = `${loc}.${k}`;
        throw err;
      }
      walk(v, `${loc}.${k}`);
    }
  };
  walk(payload, rootPath);
  return true;
}

/**
 * Check L1 budget guardrails and return a clean zero-429 graceful fallback decision.
 * @param {object} [state={}]
 * @param {number} [estCostUsd=0]
 */
export function checkL1Budget(state = {}, estCostUsd = 0) {
  const cfg = state && typeof state === 'object' ? state : {};
  const dailyCap = Number.isFinite(Number(cfg.daily_cap_usd ?? cfg.dailyCapUsd))
    ? Math.max(0, Number(cfg.daily_cap_usd ?? cfg.dailyCapUsd))
    : L1_DAILY_CAP_USD;
  const perMinCap = Number.isFinite(Number(cfg.per_min_cap_usd ?? cfg.perMinCapUsd))
    ? Math.max(0, Number(cfg.per_min_cap_usd ?? cfg.perMinCapUsd))
    : L1_PER_MIN_CAP_USD;
  const dailySpent = Number.isFinite(Number(cfg.daily_spent_usd ?? cfg.dailySpentUsd))
    ? Math.max(0, Number(cfg.daily_spent_usd ?? cfg.dailySpentUsd))
    : 0;
  const minuteSpent = Number.isFinite(Number(cfg.minute_spent_usd ?? cfg.minuteSpentUsd))
    ? Math.max(0, Number(cfg.minute_spent_usd ?? cfg.minuteSpentUsd))
    : 0;
  const est = Number.isFinite(Number(estCostUsd)) ? Math.max(0, Number(estCostUsd)) : 0;

  const remainingDaily = round4(Math.max(0, dailyCap - dailySpent));
  const remainingMin = round4(Math.max(0, perMinCap - minuteSpent));

  if (dailySpent + est > dailyCap) {
    return {
      allowed: false,
      status: 200,
      http_code_policy: 'zero_429_graceful_fallback',
      reason: 'l1_daily_cap_reached',
      fallback_tier: 'l0',
      alternate_tier: 'l3_byok',
      daily_spent_usd: round4(dailySpent),
      minute_spent_usd: round4(minuteSpent),
      daily_cap_usd: round4(dailyCap),
      per_min_cap_usd: round4(perMinCap),
      remaining_daily_usd: remainingDaily,
      remaining_minute_usd: remainingMin,
      est_cost_usd: round4(est),
      message: 'Daily L1 budget cap reached; gracefully routing to L0 public-seed ghosts or L3 BYOK.',
      solutions: [
        'Continue immediately in L0 public-seed ghost mode ($0 live LLM cost).',
        'Switch to L3 BYOK using your own client-held key (never stored server-side).',
        'Retry L1 after the daily UTC budget window resets.',
      ],
    };
  }

  if (minuteSpent + est > perMinCap) {
    return {
      allowed: false,
      status: 200,
      http_code_policy: 'zero_429_graceful_fallback',
      reason: 'l1_per_min_cap_reached',
      fallback_tier: 'l0',
      alternate_tier: 'l3_byok',
      daily_spent_usd: round4(dailySpent),
      minute_spent_usd: round4(minuteSpent),
      daily_cap_usd: round4(dailyCap),
      per_min_cap_usd: round4(perMinCap),
      remaining_daily_usd: remainingDaily,
      remaining_minute_usd: remainingMin,
      est_cost_usd: round4(est),
      message: 'Per-minute L1 spend cap reached; gracefully routing to L0 public-seed ghosts or L3 BYOK.',
      solutions: [
        'Play L0 public-seed ghost trials immediately ($0 live LLM cost).',
        'Wait up to 60 seconds for the per-minute budget window to roll over.',
        'Switch to L3 BYOK for uninterrupted personal-key play.',
      ],
    };
  }

  return {
    allowed: true,
    status: 200,
    http_code_policy: 'zero_429_graceful_fallback',
    reason: 'within_budget',
    fallback_tier: null,
    alternate_tier: null,
    daily_spent_usd: round4(dailySpent),
    minute_spent_usd: round4(minuteSpent),
    daily_cap_usd: round4(dailyCap),
    per_min_cap_usd: round4(perMinCap),
    remaining_daily_usd: round4(Math.max(0, dailyCap - (dailySpent + est))),
    remaining_minute_usd: round4(Math.max(0, perMinCap - (minuteSpent + est))),
    est_cost_usd: round4(est),
    message: 'Within L1 daily and per-minute budget caps.',
    solutions: [],
  };
}

function formatUtcDay(nowMs) {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * Create a Sealed-Seed Ghost PvE & M3 L0->L2 Funnel Engine instance.
 * @param {object} [options={}]
 */
export function createSealedGhostEngine(options = {}) {
  const coldStartBegin = performance.now();

  const poolTargetSize = clampInt(
    options.sealedPoolSize ?? options.poolSize ?? DEFAULT_SEALED_POOL_SIZE,
    1,
    4096,
    DEFAULT_SEALED_POOL_SIZE,
  );
  const poolLowWatermark = clampInt(
    options.sealedPoolLowWatermark ?? Math.max(4, Math.floor(poolTargetSize / 4)),
    0,
    poolTargetSize,
    Math.max(4, Math.floor(poolTargetSize / 4)),
  );
  const defaultTtlMs = clampInt(
    options.sealedTtlMs ?? DEFAULT_SEALED_TTL_MS,
    1000,
    86_400_000,
    DEFAULT_SEALED_TTL_MS,
  );
  const maxCacheEntries = clampInt(options.maxCacheEntries ?? 512, 32, 8192, 512);
  const maxWorkers = clampInt(
    options.maxWorkers ?? DEFAULT_BYOK_MAX_WORKERS,
    1,
    2,
    DEFAULT_BYOK_MAX_WORKERS,
  );
  const maxQueueSize = clampInt(
    options.maxQueueSize ?? DEFAULT_BYOK_MAX_QUEUE_SIZE,
    1,
    512,
    DEFAULT_BYOK_MAX_QUEUE_SIZE,
  );
  const l1DailyCapUsd = Number.isFinite(Number(options.l1DailyCapUsd))
    ? Math.max(0, Number(options.l1DailyCapUsd))
    : L1_DAILY_CAP_USD;
  const l1PerMinCapUsd = Number.isFinite(Number(options.l1PerMinCapUsd))
    ? Math.max(0, Number(options.l1PerMinCapUsd))
    : L1_PER_MIN_CAP_USD;

  // Ephemeral CSPRNG secret if host does not inject one; never serialized or returned.
  const serverSecret =
    typeof options.serverSecret === 'string' && options.serverSecret.length >= 16
      ? options.serverSecret
      : crypto.randomBytes(32).toString('hex');

  const publicSeed =
    options.publicSeed !== undefined && String(options.publicSeed).trim() !== ''
      ? options.publicSeed
      : DEFAULT_PUBLIC_SEED;
  const catalogGames = Array.isArray(options.catalogGames) && options.catalogGames.length > 0
    ? options.catalogGames.map((g) => (typeof g === 'string' ? g : g?.game_id || g?.id)).filter(Boolean)
    : DEFAULT_TIER_S_GAMES;

  // ---------------------------------------------------------------------------
  // 1. L0 Public-Seed Ghost Cache (immutable, zero LLM)
  // ---------------------------------------------------------------------------
  const ghostCache = new Map();
  const pinnedKeys = new Set();
  const metering = {
    l0_trials: 0,
    live_llm_calls: 0,
    live_llm_tokens: 0,
    live_llm_cost_usd: 0,
    cold_start_ms: 0,
    cache_hits: 0,
    cache_misses: 0,
  };

  function cacheKey(gameId, seed, ghostId) {
    return `${String(gameId)}::${String(seed)}::${String(ghostId)}`;
  }

  function insertCacheEntry(entry, pinned = false) {
    const key = cacheKey(entry.game_id, entry.seed, entry.ghost_id);
    if (!ghostCache.has(key) && ghostCache.size >= maxCacheEntries) {
      for (const existingKey of ghostCache.keys()) {
        if (!pinnedKeys.has(existingKey)) {
          ghostCache.delete(existingKey);
          break;
        }
      }
    }
    ghostCache.set(key, Object.freeze(entry));
    if (pinned) pinnedKeys.add(key);
    return ghostCache.get(key);
  }

  function parseReplayJsonl(filePathOrText, overrides = {}) {
    let rawText = '';
    let loadedFromDisk = false;
    if (typeof filePathOrText === 'string' && !filePathOrText.includes('\n')) {
      try {
        const resolved = path.resolve(filePathOrText);
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          rawText = fs.readFileSync(resolved, 'utf8');
          loadedFromDisk = true;
        } else {
          rawText = filePathOrText;
        }
      } catch {
        rawText = filePathOrText;
      }
    } else {
      rawText = String(filePathOrText ?? '');
    }

    const lines = rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    let meta = {};
    const frames = [];
    for (const line of lines) {
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        continue;
      }
      if (!parsed || typeof parsed !== 'object') continue;
      if (parsed.type === 'meta' && parsed.schema === 'motionarena.match_replay.v2') {
        meta = parsed;
        continue;
      }
      if (parsed.type === 'meta' && !parsed.telemetry) {
        meta = parsed;
        continue;
      }
      if (parsed.type === 'event' || parsed.telemetry || parsed.score_norm !== undefined || parsed.tick !== undefined) {
        frames.push(sanitizeScalarGhostFrame(parsed, frames.length));
      }
    }

    if (frames.length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'empty_replay_stream',
        message: 'No valid replay event records found in JSONL stream.',
        solutions: [
          'Provide a valid match_replay.v2.jsonl file with at least one event line.',
          'Use pre-warmed deterministic public-seed ghosts for immediate L0 play.',
        ],
      };
    }

    const actor = Array.isArray(meta.actors) && meta.actors[0] ? meta.actors[0] : {};
    const gameId = String(overrides.gameId || meta.game_id || meta.game || 'waky-musket-brawl').trim();
    if (QUARANTINED_GAME_IDS.has(gameId)) {
      return {
        ok: false,
        status: 404,
        code: 'game_quarantined',
        message: `Game '${gameId}' is quarantined and cannot be loaded into the L0 cache.`,
        solutions: ['Select an active Tier-S or Tier-B game from the catalog.'],
      };
    }
    const seed = overrides.seed !== undefined ? overrides.seed : (meta.seed ?? publicSeed);
    const modelId = normalizeModelId(overrides.modelId || actor.model_id || meta.model);
    const ghostId = String(
      overrides.ghostId || `${modelId.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_anchor`,
    ).trim();

    const entry = insertCacheEntry(
      {
        game_id: gameId,
        seed: String(seed),
        ghost_id: ghostId,
        model_id: modelId,
        source_type: loadedFromDisk ? 'replay_v2_jsonl_file' : 'replay_v2_jsonl_inline',
        quantum_ticks: clampInt(meta.quantum_ticks, 1, 240, DEFAULT_QUANTUM_TICKS),
        frames: Object.freeze(frames),
      },
      true,
    );

    return {
      ok: true,
      game_id: entry.game_id,
      seed: entry.seed,
      ghost_id: entry.ghost_id,
      model_id: entry.model_id,
      source_type: entry.source_type,
      frame_count: entry.frames.length,
    };
  }

  // Pre-warm all catalog games with primary anchor ghosts (zero LLM, < 5ms).
  for (const rawGameId of catalogGames) {
    const gameId = String(rawGameId ?? '').trim();
    if (!gameId || QUARANTINED_GAME_IDS.has(gameId)) continue;
    for (const ghostId of PREWARM_GHOST_IDS) {
      const desc = normalizeGhostDescriptor(ghostId);
      const frames = generateDeterministicFrames({
        gameId,
        seed: publicSeed,
        ghostDesc: desc,
        frameCount: 40,
        quantumTicks: DEFAULT_QUANTUM_TICKS,
      });
      insertCacheEntry(
        {
          game_id: gameId,
          seed: String(publicSeed),
          ghost_id: desc.ghost_id,
          model_id: desc.model_id,
          source_type: 'deterministic_prng_prewarmed',
          quantum_ticks: DEFAULT_QUANTUM_TICKS,
          frames,
        },
        true,
      );
    }
  }

  if (Array.isArray(options.preloadReplays)) {
    for (const item of options.preloadReplays) {
      if (typeof item === 'string') {
        parseReplayJsonl(item);
      } else if (item && typeof item === 'object' && (item.filePath || item.jsonl)) {
        parseReplayJsonl(item.filePath || item.jsonl, item);
      }
    }
  }

  function resolveGhostEntry(gameId, seed = publicSeed, ghostId = 'qwen4_max_anchor') {
    const cleanGame = String(gameId ?? '').trim();
    if (!cleanGame || !SAFE_ID_REGEX.test(cleanGame)) {
      return {
        ok: false,
        status: 400,
        code: 'invalid_game_id',
        message: 'A valid gameId is required.',
        solutions: ['Pass a valid game_id from /api/v3/pve/catalog.'],
      };
    }
    if (QUARANTINED_GAME_IDS.has(cleanGame)) {
      return {
        ok: false,
        status: 404,
        code: 'game_quarantined',
        message: `Game '${cleanGame}' is quarantined (Tier-D) and excluded from PvE ghost play.`,
        solutions: [
          'Choose one of the 26 Tier-S games or active Tier-B games.',
          'Query /api/v3/pve/catalog for playable titles.',
        ],
      };
    }

    const cleanSeed = String(seed !== undefined && seed !== null && String(seed).trim() !== '' ? seed : publicSeed).trim();
    const desc = normalizeGhostDescriptor(ghostId);
    const key = cacheKey(cleanGame, cleanSeed, desc.ghost_id);
    const cached = ghostCache.get(key);
    if (cached) {
      metering.cache_hits += 1;
      return { ok: true, cache_hit: true, entry: cached };
    }

    metering.cache_misses += 1;
    const frames = generateDeterministicFrames({
      gameId: cleanGame,
      seed: cleanSeed,
      ghostDesc: desc,
      frameCount: 40,
      quantumTicks: DEFAULT_QUANTUM_TICKS,
    });
    const entry = insertCacheEntry(
      {
        game_id: cleanGame,
        seed: cleanSeed,
        ghost_id: desc.ghost_id,
        model_id: desc.model_id,
        source_type: 'deterministic_prng_memoized',
        quantum_ticks: DEFAULT_QUANTUM_TICKS,
        frames,
      },
      false,
    );
    return { ok: true, cache_hit: false, entry };
  }

  function getMetering() {
    return {
      l0_trials: metering.l0_trials,
      live_llm_calls: 0,
      live_llm_tokens: 0,
      live_llm_cost_usd: 0,
      cold_start_ms: metering.cold_start_ms,
      cache_entries: ghostCache.size,
      prewarmed_entries: pinnedKeys.size,
      cache_hits: metering.cache_hits,
      cache_misses: metering.cache_misses,
    };
  }

  function getGhostStream({
    gameId,
    seed = publicSeed,
    ghostId = 'qwen4_max_anchor',
    fromTick = 0,
    toTick = null,
    maxFrames = 600,
    countTrial = false,
  } = {}) {
    const resolved = resolveGhostEntry(gameId, seed, ghostId);
    if (!resolved.ok) {
      return { ...resolved, frames: [] };
    }
    if (countTrial) {
      metering.l0_trials += 1;
    }

    const { entry, cache_hit } = resolved;
    const from = Number.isFinite(Number(fromTick)) ? Math.max(0, Number(fromTick)) : 0;
    const hasTo = toTick !== null && toTick !== undefined && Number.isFinite(Number(toTick));
    const to = hasTo ? Number(toTick) : null;
    const limit = clampInt(maxFrames, 1, 600, 600);

    const sliced = [];
    for (let i = 0; i < entry.frames.length; i++) {
      const raw = entry.frames[i];
      if (raw.tick < from) continue;
      if (to !== null && raw.tick > to) break;
      sliced.push(sanitizeScalarGhostFrame(raw, i));
      if (sliced.length >= limit) break;
    }

    const payload = {
      ok: true,
      game_id: entry.game_id,
      seed: entry.seed,
      ghost_id: entry.ghost_id,
      model_id: entry.model_id,
      source_type: entry.source_type,
      cache_hit,
      quantum_ticks: entry.quantum_ticks,
      from_tick: from,
      to_tick: to,
      total_frames: entry.frames.length,
      returned_frames: sliced.length,
      frames: sliced,
      metering: getMetering(),
    };
    assertNoHiddenStateLeak(payload);
    return payload;
  }

  function startL0Trial({
    gameId,
    seed = publicSeed,
    ghostId = 'qwen4_max_anchor',
    fromTick = 0,
    toTick = null,
    maxFrames = 600,
  } = {}) {
    const stream = getGhostStream({
      gameId,
      seed,
      ghostId,
      fromTick,
      toTick,
      maxFrames,
      countTrial: true,
    });
    if (!stream.ok) return stream;
    return {
      ...stream,
      trial_id: `l0_${crypto.randomBytes(6).toString('hex')}`,
      funnel_tier: 'l0',
      live_llm_calls: 0,
      live_llm_tokens: 0,
      live_llm_cost_usd: 0,
    };
  }

  function listCatalogGhosts({ gameId = null } = {}) {
    const cleanGame = gameId ? String(gameId).trim() : null;
    const out = [];
    for (const entry of ghostCache.values()) {
      if (cleanGame && entry.game_id !== cleanGame) continue;
      out.push({
        game_id: entry.game_id,
        seed: entry.seed,
        ghost_id: entry.ghost_id,
        model_id: entry.model_id,
        source_type: entry.source_type,
        frame_count: entry.frames.length,
      });
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // 2. L1 Budget Guardrail Tracker (graceful zero-429 fallback)
  // ---------------------------------------------------------------------------
  const l1Ledger = {
    utc_day: formatUtcDay(Date.now()),
    daily_spent_usd: 0,
    events: [],
  };

  function pruneL1Window(nowMs) {
    const today = formatUtcDay(nowMs);
    if (l1Ledger.utc_day !== today) {
      l1Ledger.utc_day = today;
      l1Ledger.daily_spent_usd = 0;
    }
    const cutoff = nowMs - 60_000;
    while (l1Ledger.events.length > 0 && l1Ledger.events[0].at <= cutoff) {
      l1Ledger.events.shift();
    }
  }

  function getL1BudgetState(nowMs = Date.now()) {
    pruneL1Window(nowMs);
    let minuteSpent = 0;
    for (const ev of l1Ledger.events) minuteSpent += ev.cost_usd;
    return {
      utc_day: l1Ledger.utc_day,
      daily_spent_usd: round4(l1Ledger.daily_spent_usd),
      minute_spent_usd: round4(minuteSpent),
      daily_cap_usd: round4(l1DailyCapUsd),
      per_min_cap_usd: round4(l1PerMinCapUsd),
    };
  }

  function instanceCheckL1Budget(stateOrEstCost, maybeEstCost) {
    if (typeof stateOrEstCost === 'number' || stateOrEstCost === undefined) {
      return checkL1Budget(getL1BudgetState(), stateOrEstCost ?? 0);
    }
    return checkL1Budget(stateOrEstCost, maybeEstCost ?? 0);
  }

  function recordL1Spend(costUsd, nowMs = Date.now()) {
    const cost = Number(costUsd);
    if (!Number.isFinite(cost) || cost <= 0) {
      return { ok: false, code: 'invalid_cost', state: getL1BudgetState(nowMs) };
    }
    const state = getL1BudgetState(nowMs);
    const gate = checkL1Budget(state, cost);
    if (!gate.allowed) {
      return { ok: false, ...gate };
    }
    l1Ledger.daily_spent_usd += cost;
    l1Ledger.events.push({ at: nowMs, cost_usd: cost });
    return { ok: true, state: getL1BudgetState(nowMs) };
  }

  // ---------------------------------------------------------------------------
  // 3. L2 Pre-Warmed Sealed Seed Pool (CSPRNG + HMAC + timingSafeEqual)
  // ---------------------------------------------------------------------------
  const availablePool = [];
  const issuedSeeds = new Map(); // seed_id -> internal record (contains s_sealed privately)
  const matchToSeedId = new Map(); // match_id -> seed_id
  const poolCounters = {
    replenished_total: 0,
    consumed_total: 0,
    expired_total: 0,
    finalized_total: 0,
  };

  function createPoolEntry() {
    const rawSeedHex = crypto.randomBytes(32).toString('hex');
    const seedId = `ssd_${crypto.randomBytes(8).toString('hex')}`;
    const seedCommitment = createSeedCommitment(rawSeedHex);
    poolCounters.replenished_total += 1;
    return {
      seed_id: seedId,
      s_sealed: rawSeedHex,
      seed_commitment: seedCommitment,
      created_at: Date.now(),
    };
  }

  function replenishPool(target = poolTargetSize) {
    let added = 0;
    while (availablePool.length < target) {
      availablePool.push(createPoolEntry());
      added += 1;
    }
    return added;
  }

  // Pre-warm at startup
  replenishPool(poolTargetSize);

  function getPoolStatus(nowMs = Date.now()) {
    let activeCount = 0;
    for (const rec of issuedSeeds.values()) {
      if (!rec.consumed && !rec.expired) {
        if (nowMs > rec.expires_at) {
          rec.expired = true;
          poolCounters.expired_total += 1;
        } else {
          activeCount += 1;
        }
      }
    }
    return {
      available: availablePool.length,
      target_size: poolTargetSize,
      low_watermark: poolLowWatermark,
      issued_active: activeCount,
      consumed_total: poolCounters.consumed_total,
      expired_total: poolCounters.expired_total,
      finalized_total: poolCounters.finalized_total,
      replenished_total: poolCounters.replenished_total,
      pool_healthy: availablePool.length >= Math.min(poolLowWatermark, poolTargetSize),
    };
  }

  function issueSealedSeed({
    matchId,
    userId,
    gameId,
    ruleSemver,
    rule_semver,
    nonce,
    ttlMs = defaultTtlMs,
    nowMs = Date.now(),
  } = {}) {
    const mCheck = validateSafeId(matchId, 'matchId');
    if (!mCheck.ok) return mCheck.error;
    const uCheck = validateSafeId(userId, 'userId');
    if (!uCheck.ok) return uCheck.error;
    const gCheck = validateSafeId(gameId, 'gameId');
    if (!gCheck.ok) return gCheck.error;
    const cleanRuleSemver = String(ruleSemver ?? rule_semver ?? DEFAULT_RULE_SEMVER).trim();
    if (!SEMVER_REGEX.test(cleanRuleSemver)) {
      return {
        ok: false,
        status: 400,
        error: 'INVALID_RULE_SEMVER',
        code: 'invalid_rule_semver',
        message: 'Field rule_semver must follow semantic versioning (e.g. "1.0.0").',
        solutions: ['Pass a valid semver string such as "1.0.0" or omit rule_semver to use the default.'],
      };
    }
    const cleanNonce =
      nonce !== undefined && nonce !== null && String(nonce).trim() !== ''
        ? String(nonce).trim()
        : crypto.randomBytes(16).toString('hex');
    if (!NONCE_REGEX.test(cleanNonce)) {
      return {
        ok: false,
        status: 400,
        error: 'INVALID_NONCE',
        code: 'invalid_nonce',
        message: 'Field nonce must be 8-128 chars of [a-zA-Z0-9._-].',
        solutions: ['Omit nonce to auto-generate a 128-bit cryptographic nonce, or supply a valid nonce string.'],
      };
    }
    if (QUARANTINED_GAME_IDS.has(gCheck.value)) {
      return {
        ok: false,
        status: 404,
        error: 'GAME_QUARANTINED',
        code: 'game_quarantined',
        message: `Game '${gCheck.value}' is quarantined and cannot issue sealed seeds.`,
        solutions: ['Select an active Tier-S game eligible for L2 sealed-seed play.'],
      };
    }

    if (matchToSeedId.has(mCheck.value)) {
      return {
        ok: false,
        status: 409,
        error: 'MATCH_ALREADY_HAS_SEALED_SEED',
        code: 'match_already_has_sealed_seed',
        message: 'A sealed seed has already been issued for this matchId.',
        solutions: [
          'Generate a new unique matchId for a fresh match.',
          'Reuse the originally issued seed_id, nonce, rule_semver, and hmac_token for submission.',
        ],
      };
    }

    if (availablePool.length === 0) {
      replenishPool(poolTargetSize);
    }
    const entry = availablePool.pop();
    if (availablePool.length < poolLowWatermark) {
      replenishPool(poolTargetSize);
    }

    const boundedTtl = clampInt(ttlMs, 1000, 86_400_000, defaultTtlMs);
    const expiresAt = nowMs + boundedTtl;
    const hmacToken = computeSealedHmac(entry.s_sealed, {
      userId: uCheck.value,
      matchId: mCheck.value,
      ruleSemver: cleanRuleSemver,
      nonce: cleanNonce,
    });
    const serverSig = computeServerEnvelopeSig(serverSecret, {
      matchId: mCheck.value,
      seedId: entry.seed_id,
      seedCommitment: entry.seed_commitment,
      userId: uCheck.value,
      ruleSemver: cleanRuleSemver,
      nonce: cleanNonce,
    });

    const record = {
      seed_id: entry.seed_id,
      s_sealed: entry.s_sealed,
      seed_commitment: entry.seed_commitment,
      hmac_token: hmacToken,
      server_sig: serverSig,
      match_id: mCheck.value,
      user_id: uCheck.value,
      game_id: gCheck.value,
      rule_semver: cleanRuleSemver,
      nonce: cleanNonce,
      issued_at: nowMs,
      expires_at: expiresAt,
      consumed: false,
      consumed_at: null,
      expired: false,
      finalized: false,
      finalized_at: null,
    };

    issuedSeeds.set(record.seed_id, record);
    matchToSeedId.set(record.match_id, record.seed_id);

    // Strictly omit raw S_sealed during active play while binding (user_id, match_id, rule_semver, nonce).
    const response = {
      ok: true,
      seed_id: record.seed_id,
      seed_commitment: record.seed_commitment,
      hmac_token: record.hmac_token,
      server_sig: record.server_sig,
      expires_at: record.expires_at,
      match_id: record.match_id,
      user_id: record.user_id,
      game_id: record.game_id,
      rule_semver: record.rule_semver,
      nonce: record.nonce,
      binding: {
        user_id: record.user_id,
        match_id: record.match_id,
        rule_semver: record.rule_semver,
        nonce: record.nonce,
      },
      ttl_ms: boundedTtl,
    };
    assertNoHiddenStateLeak(response);
    return response;
  }

  function hasSealedSeed(matchId) {
    return matchToSeedId.has(String(matchId ?? '').trim());
  }

  function getSealedSeedMetadata(matchId) {
    const sid = matchToSeedId.get(String(matchId ?? '').trim());
    if (!sid) return null;
    const record = issuedSeeds.get(sid);
    if (!record) return null;
    const meta = {
      seed_id: record.seed_id,
      seed_commitment: record.seed_commitment,
      match_id: record.match_id,
      user_id: record.user_id,
      game_id: record.game_id,
      rule_semver: record.rule_semver,
      nonce: record.nonce,
      issued_at: record.issued_at,
      expires_at: record.expires_at,
      consumed: record.consumed,
      finalized: record.finalized,
    };
    assertNoHiddenStateLeak(meta);
    return meta;
  }

  function verifySealedSeedSubmission({
    matchId,
    userId,
    seedId,
    hmacToken,
    serverSig,
    ruleSemver,
    rule_semver,
    nonce,
    consume = true,
    nowMs = Date.now(),
  } = {}) {
    const cleanSeedId = String(seedId ?? '').trim();
    const record = issuedSeeds.get(cleanSeedId);
    if (!record) {
      return {
        ok: false,
        valid: false,
        status: 404,
        error: 'UNKNOWN_SEED_ID',
        code: 'unknown_seed_id',
        message: 'Sealed seed ID was not found.',
        solutions: ['Start a new L2 match to obtain a valid sealed seed commitment and HMAC token.'],
      };
    }

    if (record.consumed) {
      return {
        ok: false,
        valid: false,
        status: 409,
        error: 'SEED_ALREADY_CONSUMED',
        code: 'seed_already_consumed',
        message: 'This sealed seed submission has already been consumed (replay rejected).',
        solutions: ['Each sealed seed is strictly single-use; start a new L2 match for a fresh seed.'],
      };
    }

    if (record.expired || nowMs > record.expires_at) {
      if (!record.expired) {
        record.expired = true;
        poolCounters.expired_total += 1;
      }
      return {
        ok: false,
        valid: false,
        status: 410,
        error: 'SEED_EXPIRED',
        code: 'seed_expired',
        message: 'Sealed seed envelope has expired.',
        solutions: ['Start a new L2 match and submit before expires_at.'],
      };
    }

    if (String(matchId ?? '') !== record.match_id) {
      return {
        ok: false,
        valid: false,
        status: 403,
        error: 'CROSS_MATCH_MISMATCH',
        code: 'cross_match_mismatch',
        message: 'Sealed seed does not belong to this matchId.',
        solutions: ['Submit the seed_id paired with the matchId that issued it.'],
      };
    }

    if (String(userId ?? '') !== record.user_id) {
      return {
        ok: false,
        valid: false,
        status: 403,
        error: 'USER_MISMATCH',
        code: 'user_mismatch',
        message: 'Sealed seed is bound to a different userId.',
        solutions: ['Authenticate as the match owner before submitting.'],
      };
    }

    const suppliedRuleSemver = String(ruleSemver ?? rule_semver ?? '').trim();
    if (!suppliedRuleSemver || suppliedRuleSemver !== record.rule_semver) {
      return {
        ok: false,
        valid: false,
        status: 403,
        error: 'RULE_SEMVER_MISMATCH',
        code: 'rule_semver_mismatch',
        message: 'Sealed seed rule_semver binding mismatch or missing.',
        solutions: ['Submit the exact rule_semver issued with the sealed seed envelope.'],
      };
    }

    const suppliedNonce = String(nonce ?? '').trim();
    if (!suppliedNonce || !timingSafeStringEqual(record.nonce, suppliedNonce)) {
      return {
        ok: false,
        valid: false,
        status: 403,
        error: 'NONCE_MISMATCH',
        code: 'nonce_mismatch',
        message: 'Sealed seed cryptographic nonce binding mismatch or missing.',
        solutions: ['Submit the exact nonce returned by issueSealedSeed().'],
      };
    }

    const expectedHmac = computeSealedHmac(record.s_sealed, {
      userId: record.user_id,
      matchId: record.match_id,
      ruleSemver: record.rule_semver,
      nonce: record.nonce,
    });
    if (!timingSafeHexEqual(expectedHmac, hmacToken)) {
      return {
        ok: false,
        valid: false,
        status: 403,
        error: 'INVALID_HMAC_TOKEN',
        code: 'invalid_hmac_token',
        message: 'HMAC token verification failed.',
        solutions: ['Submit the unmodified hmac_token issued at match start.'],
      };
    }

    const expectedServerSig = computeServerEnvelopeSig(serverSecret, {
      matchId: record.match_id,
      seedId: record.seed_id,
      seedCommitment: record.seed_commitment,
      userId: record.user_id,
      ruleSemver: record.rule_semver,
      nonce: record.nonce,
    });
    if (!timingSafeHexEqual(expectedServerSig, serverSig)) {
      return {
        ok: false,
        valid: false,
        status: 403,
        error: 'INVALID_SERVER_SIG',
        code: 'invalid_server_sig',
        message: 'Server envelope signature verification failed.',
        solutions: ['Submit the unmodified server_sig issued with the sealed seed envelope.'],
      };
    }

    if (consume) {
      record.consumed = true;
      record.consumed_at = nowMs;
      poolCounters.consumed_total += 1;
    }

    const response = {
      ok: true,
      valid: true,
      consumed: record.consumed,
      seed_id: record.seed_id,
      seed_commitment: record.seed_commitment,
      match_id: record.match_id,
      user_id: record.user_id,
      game_id: record.game_id,
      rule_semver: record.rule_semver,
      nonce: record.nonce,
      verified_at: nowMs,
    };
    assertNoHiddenStateLeak(response);
    return response;
  }

  function finalizeSealedSeed({
    matchId,
    userId,
    seedId,
    hmacToken,
    serverSig,
    ruleSemver,
    rule_semver,
    nonce,
    reveal = false,
    nowMs = Date.now(),
  } = {}) {
    const cleanSeedId = String(seedId ?? matchToSeedId.get(String(matchId ?? '')) ?? '').trim();
    const record = issuedSeeds.get(cleanSeedId);
    if (!record) {
      return {
        ok: false,
        status: 404,
        error: 'UNKNOWN_SEED_ID',
        code: 'unknown_seed_id',
        message: 'Sealed seed ID not found for finalization.',
        solutions: ['Verify matchId and seedId before settling.'],
      };
    }
    if (String(matchId ?? '') !== record.match_id) {
      return {
        ok: false,
        status: 403,
        error: 'CROSS_MATCH_MISMATCH',
        code: 'cross_match_mismatch',
        message: 'Sealed seed does not belong to this matchId.',
        solutions: ['Finalize using the exact matchId tied to this seed.'],
      };
    }
    if (String(userId ?? '') !== record.user_id) {
      return {
        ok: false,
        status: 403,
        error: 'USER_MISMATCH',
        code: 'user_mismatch',
        message: 'Sealed seed is bound to a different userId.',
        solutions: ['Finalize as the match owner.'],
      };
    }

    const suppliedRuleSemver = ruleSemver ?? rule_semver;
    if (!record.consumed) {
      const check = verifySealedSeedSubmission({
        matchId,
        userId,
        seedId: cleanSeedId,
        hmacToken,
        serverSig,
        ruleSemver: suppliedRuleSemver,
        nonce,
        consume: true,
        nowMs,
      });
      if (!check.ok) return check;
    } else if (reveal) {
      const expectedHmac = computeSealedHmac(record.s_sealed, {
        userId: record.user_id,
        matchId: record.match_id,
        ruleSemver: record.rule_semver,
        nonce: record.nonce,
      });
      const expectedSig = computeServerEnvelopeSig(serverSecret, {
        matchId: record.match_id,
        seedId: record.seed_id,
        seedCommitment: record.seed_commitment,
        userId: record.user_id,
        ruleSemver: record.rule_semver,
        nonce: record.nonce,
      });
      if (
        (hmacToken !== undefined && !timingSafeHexEqual(expectedHmac, hmacToken)) ||
        (serverSig !== undefined && !timingSafeHexEqual(expectedSig, serverSig)) ||
        (suppliedRuleSemver !== undefined && String(suppliedRuleSemver) !== record.rule_semver) ||
        (nonce !== undefined && !timingSafeStringEqual(record.nonce, String(nonce)))
      ) {
        return {
          ok: false,
          status: 403,
          error: 'INVALID_REVEAL_PROOF',
          code: 'invalid_reveal_proof',
          message: 'Seed proof mismatch on reveal request.',
          solutions: ['Provide the valid hmac_token, server_sig, rule_semver, and nonce issued for this match.'],
        };
      }
    }

    if (!record.finalized) {
      record.finalized = true;
      record.finalized_at = nowMs;
      poolCounters.finalized_total += 1;
    }

    const out = {
      ok: true,
      finalized: true,
      seed_id: record.seed_id,
      seed_commitment: record.seed_commitment,
      match_id: record.match_id,
      user_id: record.user_id,
      game_id: record.game_id,
      rule_semver: record.rule_semver,
      nonce: record.nonce,
      finalized_at: record.finalized_at,
    };
    if (reveal) {
      out.seed_reveal = record.s_sealed;
      out.commitment_verified = createSeedCommitment(record.s_sealed) === record.seed_commitment;
    }
    assertNoHiddenStateLeak(out);
    return out;
  }

  /**
   * Full L2 paid ranked settlement verification:
   *  1. Verify (user_id, match_id, rule_semver, nonce) + HMAC + server_sig binding.
   *  2. Verify clean cumulative heartbeat drift (strikes === 0).
   *  3. Verify strictly monotonic input_sequence (seq/tick strictly increasing).
   *  4. Recompute deterministic score server-side via recomputeScoreFromInputs and
   *     confirm |recomputed_score_norm - claimed_score_norm| <= tolerance (0.02).
   *  5. Only then consume the single-use sealed seed and grant ranked_payout_eligible: true.
   */
  function settleSession({
    matchId,
    userId,
    seedId,
    hmacToken,
    serverSig,
    ruleSemver,
    rule_semver,
    nonce,
    inputSequence,
    input_sequence,
    scoreNorm,
    score_norm,
    tolerance = REPLAY_SCORE_TOLERANCE,
    consume = true,
    reveal = false,
    nowMs = Date.now(),
  } = {}) {
    const effSeedId = String(seedId ?? matchToSeedId.get(String(matchId ?? '')) ?? '').trim();
    const effRuleSemver = ruleSemver ?? rule_semver;
    const effInputSequence = inputSequence !== undefined ? inputSequence : input_sequence;
    const rawScore = scoreNorm !== undefined ? scoreNorm : score_norm;
    const effTolerance =
      Number.isFinite(Number(tolerance)) && Number(tolerance) >= 0 ? Number(tolerance) : REPLAY_SCORE_TOLERANCE;

    // 1. Verify (user_id, match_id, rule_semver, nonce) + HMAC + server_sig WITHOUT consuming yet
    const preVerify = verifySealedSeedSubmission({
      matchId,
      userId,
      seedId: effSeedId,
      hmacToken,
      serverSig,
      ruleSemver: effRuleSemver,
      nonce,
      consume: false,
      nowMs,
    });
    if (!preVerify.ok) {
      const rej = preVerify.error || preVerify.code || 'SEALED_SEED_VERIFICATION_FAILED';
      return {
        ok: false,
        status: preVerify.status || 403,
        error: rej,
        code: preVerify.code || rej,
        ranked_payout_eligible: false,
        rejection_reason: rej,
        message: preVerify.message || 'Sealed seed binding verification failed.',
        solutions: preVerify.solutions || [
          'Submit the exact (user_id, match_id, rule_semver, nonce, hmac_token, server_sig) issued at session start.',
        ],
      };
    }

    // 2. Verify clean cumulative heartbeat drift (strikes === 0)
    const runStatus = getRunStatus(preVerify.match_id);
    if (runStatus && runStatus.strikes > 0) {
      return {
        ok: false,
        status: 403,
        error: 'HEARTBEAT_DRIFT_STRIKE',
        code: 'HEARTBEAT_DRIFT_STRIKE',
        ranked_payout_eligible: false,
        rejection_reason: 'HEARTBEAT_DRIFT_STRIKE',
        match_id: preVerify.match_id,
        strikes: runStatus.strikes,
        flags: runStatus.flags,
        message: `Ranked settlement rejected: session accumulated ${runStatus.strikes} heartbeat drift/anti-cheat strike(s) (${runStatus.flags.join(', ')}).`,
        solutions: [
          'Play at normal 1x wall/virtual pacing (|Δt_wall - Δt_virtual| <= 1500ms) with zero strikes.',
          'Start a fresh L2 match for ranked eligibility.',
        ],
      };
    }

    // 3. Verify strictly monotonic input_sequence
    const seqCheck = validateInputSequence(effInputSequence);
    if (!seqCheck.ok) {
      return {
        ok: false,
        status: 422,
        error: seqCheck.code,
        code: seqCheck.code,
        ranked_payout_eligible: false,
        rejection_reason: seqCheck.code,
        match_id: preVerify.match_id,
        details: seqCheck,
        message: seqCheck.message,
        solutions: [
          'Submit a non-empty input_sequence with strictly increasing seq and/or tick values (no duplicates or regressions).',
        ],
      };
    }

    // 4. Server-side deterministic replay recompute
    const record = issuedSeeds.get(preVerify.seed_id);
    const recompute = recomputeScoreFromInputs(
      record.seed_commitment,
      record.game_id,
      effInputSequence,
      record.rule_semver,
    );
    if (!recompute.ok) {
      return {
        ok: false,
        status: 422,
        error: recompute.code,
        code: recompute.code,
        ranked_payout_eligible: false,
        rejection_reason: recompute.code,
        match_id: preVerify.match_id,
        message: recompute.message,
        solutions: ['Ensure seed, game_id, rule_semver, and input_sequence are valid and replayable.'],
      };
    }

    const claimed = Number(rawScore);
    if (rawScore === undefined || rawScore === null || !Number.isFinite(claimed) || claimed < 0 || claimed > 1) {
      return {
        ok: false,
        status: 400,
        error: 'INVALID_CLAIMED_SCORE',
        code: 'INVALID_CLAIMED_SCORE',
        ranked_payout_eligible: false,
        rejection_reason: 'INVALID_CLAIMED_SCORE',
        match_id: preVerify.match_id,
        recomputed_score_norm: recompute.recomputed_score_norm,
        message: 'score_norm must be a finite number in [0, 1] for L2 ranked settlement.',
        solutions: ['Submit the match score_norm in [0, 1] matching the deterministic replay output.'],
      };
    }

    const claimedRounded = round4(claimed);
    const scoreDelta = round4(Math.abs(recompute.recomputed_score_norm - claimedRounded));
    if (scoreDelta > effTolerance) {
      return {
        ok: false,
        status: 422,
        error: 'REPLAY_SCORE_MISMATCH',
        code: 'REPLAY_SCORE_MISMATCH',
        ranked_payout_eligible: false,
        rejection_reason: 'REPLAY_SCORE_MISMATCH',
        match_id: preVerify.match_id,
        claimed_score_norm: claimedRounded,
        recomputed_score_norm: recompute.recomputed_score_norm,
        score_delta: scoreDelta,
        tolerance: effTolerance,
        replay_digest: recompute.replay_digest,
        message: `Claimed score_norm (${claimedRounded}) deviates from server replay recompute (${recompute.recomputed_score_norm}) by ${scoreDelta} (> ${effTolerance}).`,
        solutions: [
          'Do not submit client-modified score_norm values.',
          'Ensure client replay logic matches rule_semver and submits the complete monotonic input_sequence.',
        ],
      };
    }

    // 5. All gates passed -> optionally consume single-use sealed seed & reveal
    if (consume) {
      const consumedCheck = verifySealedSeedSubmission({
        matchId: record.match_id,
        userId: record.user_id,
        seedId: record.seed_id,
        hmacToken,
        serverSig,
        ruleSemver: record.rule_semver,
        nonce: record.nonce,
        consume: true,
        nowMs,
      });
      if (!consumedCheck.ok) {
        const rej = consumedCheck.error || consumedCheck.code || 'SEALED_SEED_CONSUME_FAILED';
        return {
          ok: false,
          status: consumedCheck.status || 409,
          error: rej,
          code: consumedCheck.code || rej,
          ranked_payout_eligible: false,
          rejection_reason: rej,
          message: consumedCheck.message,
          solutions: consumedCheck.solutions || [],
        };
      }
    }

    let finalization = null;
    if (reveal && consume) {
      const fin = finalizeSealedSeed({
        matchId: record.match_id,
        userId: record.user_id,
        seedId: record.seed_id,
        hmacToken,
        serverSig,
        ruleSemver: record.rule_semver,
        nonce: record.nonce,
        reveal: true,
        nowMs,
      });
      if (fin.ok) finalization = fin;
    }

    const out = {
      ok: true,
      ranked_payout_eligible: true,
      rejection_reason: null,
      match_id: record.match_id,
      user_id: record.user_id,
      game_id: record.game_id,
      seed_id: record.seed_id,
      seed_commitment: record.seed_commitment,
      rule_semver: record.rule_semver,
      nonce: record.nonce,
      strikes: runStatus ? runStatus.strikes : 0,
      heartbeat_count: runStatus ? runStatus.heartbeat_count : 0,
      claimed_score_norm: claimedRounded,
      recomputed_score_norm: recompute.recomputed_score_norm,
      score_delta: scoreDelta,
      tolerance: effTolerance,
      input_count: recompute.input_count,
      replay_verified: true,
      replay_digest: recompute.replay_digest,
      consumed: Boolean(record.consumed),
      verified_at: nowMs,
      ...(finalization ? { sealed_seed_finalization: finalization } : {}),
    };
    assertNoHiddenStateLeak(out);
    return out;
  }

  // ---------------------------------------------------------------------------
  // 4. 5s Heartbeat Anti-Slowdown / Anti-Speedhack Monitor
  // ---------------------------------------------------------------------------
  const activeRuns = new Map();

  function registerRun({
    matchId,
    gameId,
    startWallMs = Date.now(),
    startVirtualMs = 0,
  } = {}) {
    const mCheck = validateSafeId(matchId, 'matchId');
    if (!mCheck.ok) return mCheck.error;
    const gCheck = validateSafeId(gameId, 'gameId');
    if (!gCheck.ok) return gCheck.error;

    const wall = Number(startWallMs);
    const virt = Number(startVirtualMs);
    if (!Number.isFinite(wall) || wall < 0 || !Number.isFinite(virt) || virt < 0) {
      return {
        ok: false,
        status: 400,
        code: 'invalid_start_clock',
        message: 'startWallMs and startVirtualMs must be finite non-negative numbers.',
        solutions: ['Pass numeric epoch milliseconds for startWallMs and 0 for startVirtualMs.'],
      };
    }

    const run = {
      match_id: mCheck.value,
      game_id: gCheck.value,
      start_wall_ms: wall,
      start_virtual_ms: virt,
      last_wall_ms: wall,
      last_virtual_ms: virt,
      last_tick: 0,
      last_score_norm: 0,
      last_progress_pct: 0,
      heartbeat_count: 0,
      strikes: 0,
      flags_history: [],
    };
    activeRuns.set(run.match_id, run);

    return {
      ok: true,
      match_id: run.match_id,
      game_id: run.game_id,
      start_wall_ms: run.start_wall_ms,
      start_virtual_ms: run.start_virtual_ms,
      heartbeat_interval_ms: HEARTBEAT_INTERVAL_MS,
      max_drift_ms: MAX_DRIFT_MS,
    };
  }

  function recordHeartbeat({
    matchId,
    tWallMs = Date.now(),
    tVirtualMs,
    tick,
    scoreNorm,
    progressPct,
  } = {}) {
    const run = activeRuns.get(String(matchId ?? ''));
    if (!run) {
      return {
        ok: false,
        flagged: true,
        status: 404,
        code: 'run_not_registered',
        flags: ['run_not_registered'],
        strikes: 0,
        message: 'Match run must be registered before sending heartbeats.',
        solutions: ['Call registerRun({ matchId, gameId, startWallMs, startVirtualMs }) first.'],
      };
    }

    const flags = [];
    const wallNum = Number(tWallMs);
    const virtNum = Number(tVirtualMs);
    const tickNum = Number(tick);
    const hasScore = scoreNorm !== undefined && scoreNorm !== null;
    const hasProg = progressPct !== undefined && progressPct !== null;
    const scoreNum = hasScore ? Number(scoreNorm) : run.last_score_norm;
    const progNum = hasProg ? Number(progressPct) : run.last_progress_pct;

    const invalidTelemetry =
      !Number.isFinite(wallNum) ||
      wallNum < 0 ||
      !Number.isFinite(virtNum) ||
      virtNum < 0 ||
      !Number.isFinite(tickNum) ||
      tickNum < 0 ||
      !Number.isFinite(scoreNum) ||
      scoreNum < 0 ||
      scoreNum > 1 ||
      !Number.isFinite(progNum) ||
      progNum < 0 ||
      progNum > 100 ||
      wallNum < run.last_wall_ms;

    if (invalidTelemetry) {
      flags.push('invalid_telemetry');
    }

    if (!invalidTelemetry && (tickNum < run.last_tick || virtNum < run.last_virtual_ms)) {
      flags.push('non_monotonic_tick');
    }

    let deltaWall = null;
    let deltaVirtual = null;
    let driftMs = null;
    let stepWall = null;
    let stepVirtual = null;

    if (!invalidTelemetry) {
      deltaWall = wallNum - run.start_wall_ms;
      deltaVirtual = virtNum - run.start_virtual_ms;
      driftMs = deltaWall - deltaVirtual;
      stepWall = wallNum - run.last_wall_ms;
      stepVirtual = virtNum - run.last_virtual_ms;

      if (driftMs > MAX_DRIFT_MS) {
        flags.push('slowdown_suspected');
      } else if (driftMs < -MAX_DRIFT_MS) {
        flags.push('speedhack_suspected');
      }
    }

    run.heartbeat_count += 1;
    const flagged = flags.length > 0;
    if (flagged) {
      run.strikes += 1;
      for (const f of flags) {
        if (!run.flags_history.includes(f)) run.flags_history.push(f);
      }
    }

    // Do not lower watermarks when invalid or backwards telemetry arrives.
    if (!flags.includes('invalid_telemetry') && !flags.includes('non_monotonic_tick')) {
      run.last_wall_ms = wallNum;
      run.last_virtual_ms = virtNum;
      run.last_tick = Math.trunc(tickNum);
      run.last_score_norm = round4(scoreNum);
      run.last_progress_pct = round2(progNum);
    }

    return {
      ok: !flagged,
      flagged,
      match_id: run.match_id,
      flag: flags[0] || null,
      flags,
      strikes: run.strikes,
      heartbeat_count: run.heartbeat_count,
      heartbeat_interval_ms: HEARTBEAT_INTERVAL_MS,
      max_drift_ms: MAX_DRIFT_MS,
      delta_wall_ms: deltaWall,
      delta_virtual_ms: deltaVirtual,
      drift_ms: driftMs,
      step_wall_ms: stepWall,
      step_virtual_ms: stepVirtual,
      tick: invalidTelemetry ? run.last_tick : Math.trunc(tickNum),
      score_norm: invalidTelemetry ? run.last_score_norm : round4(scoreNum),
      progress_pct: invalidTelemetry ? run.last_progress_pct : round2(progNum),
    };
  }

  function getRunStatus(matchId) {
    const run = activeRuns.get(String(matchId ?? ''));
    if (!run) return null;
    return {
      ok: run.strikes === 0,
      match_id: run.match_id,
      game_id: run.game_id,
      last_tick: run.last_tick,
      last_score_norm: run.last_score_norm,
      last_progress_pct: run.last_progress_pct,
      heartbeat_count: run.heartbeat_count,
      strikes: run.strikes,
      flags: [...run.flags_history],
    };
  }

  // ---------------------------------------------------------------------------
  // 5. Bounded 1–2 Worker Async BYOK Replay Verifier (DoS-safe, non-official)
  // ---------------------------------------------------------------------------
  const verifierQueue = [];
  const verifierJobs = new Map();
  const jobWaiters = new Map();
  const verifierStats = {
    in_flight: 0,
    peak_concurrency: 0,
    completed: 0,
    rejected: 0,
    failed: 0,
    accepted_total: 0,
  };

  function buildPublicJobSnapshot(job) {
    const out = {
      job_id: job.job_id,
      match_id: job.match_id,
      game_id: job.game_id,
      seed_id: job.seed_id,
      track: 'community_byok',
      verified_official: false,
      eligible_for_official_leaderboard: false,
      eligible_for_s2_iq_radar: false,
      state: job.state,
      replay_event_count: job.replay_event_count,
      claimed_score_norm: job.claimed_score_norm,
      replayed_score_norm: job.replayed_score_norm,
      score_match: job.score_match,
      enqueued_at: job.enqueued_at,
      started_at: job.started_at,
      finished_at: job.finished_at,
      error_code: job.error_code,
    };
    assertNoHiddenStateLeak(out);
    return out;
  }

  function resolveWaiters(jobId, snapshot) {
    const list = jobWaiters.get(jobId);
    if (!list) return;
    jobWaiters.delete(jobId);
    for (const resolve of list) {
      resolve(snapshot);
    }
  }

  function defaultVerifyReplay(job) {
    return new Promise((resolve) => {
      setImmediate(() => {
        const events = job.sanitized_events;
        if (events.length === 0) {
          resolve({ ok: false, replayed_score_norm: 0, score_match: false, error_code: 'empty_replay_events' });
          return;
        }
        let prevTick = -1;
        for (const ev of events) {
          if (ev.tick < prevTick) {
            resolve({ ok: false, replayed_score_norm: ev.score_norm, score_match: false, error_code: 'non_monotonic_replay' });
            return;
          }
          prevTick = ev.tick;
        }
        const finalScore = events[events.length - 1].score_norm;
        const matchOk =
          job.claimed_score_norm === null ||
          Math.abs(finalScore - job.claimed_score_norm) <= 0.02;
        resolve({
          ok: matchOk,
          replayed_score_norm: finalScore,
          score_match: matchOk,
          error_code: matchOk ? null : 'claimed_score_mismatch',
        });
      });
    });
  }

  function pumpVerifier() {
    while (verifierStats.in_flight < maxWorkers && verifierQueue.length > 0) {
      const task = verifierQueue.shift();
      const job = task.job;
      job.state = 'in_flight';
      job.started_at = Date.now();
      verifierStats.in_flight += 1;
      if (verifierStats.in_flight > verifierStats.peak_concurrency) {
        verifierStats.peak_concurrency = verifierStats.in_flight;
      }

      const runner = typeof task.verifyFn === 'function'
        ? Promise.resolve().then(() =>
            task.verifyFn({
              job_id: job.job_id,
              match_id: job.match_id,
              game_id: job.game_id,
              seed_id: job.seed_id,
              replay_events: job.sanitized_events,
              claimed_score_norm: job.claimed_score_norm,
              track: 'community_byok',
              verified_official: false,
            }),
          )
        : defaultVerifyReplay(job);

      runner
        .then((res) => {
          const r = res && typeof res === 'object' ? res : {};
          const replayed = Number.isFinite(Number(r.replayed_score_norm))
            ? round4(clamp(Number(r.replayed_score_norm), 0, 1))
            : job.sanitized_events.length > 0
              ? job.sanitized_events[job.sanitized_events.length - 1].score_norm
              : 0;
          const ok = r.ok !== undefined ? Boolean(r.ok) : true;
          job.replayed_score_norm = replayed;
          job.score_match = r.score_match !== undefined ? Boolean(r.score_match) : ok;
          job.error_code = ok ? null : sanitizeLabel(r.error_code || 'verification_failed', 'verification_failed');
          job.state = ok ? 'completed' : 'rejected';
          if (ok) verifierStats.completed += 1;
          else verifierStats.rejected += 1;
        })
        .catch(() => {
          job.state = 'failed';
          job.score_match = false;
          job.error_code = 'verifier_exception';
          verifierStats.failed += 1;
        })
        .finally(() => {
          job.finished_at = Date.now();
          // Free raw event memory promptly once finalized while keeping scalar summary.
          job.sanitized_events = [];
          verifierStats.in_flight -= 1;
          resolveWaiters(job.job_id, buildPublicJobSnapshot(job));
          pumpVerifier();
        });
    }
  }

  function hasApiKeyField(payload) {
    if (!payload || typeof payload !== 'object') return false;
    const forbiddenKeyNames = ['api_key', 'apiKey', 'x-user-api-key', 'x_user_api_key', 'xUserApiKey'];
    for (const k of forbiddenKeyNames) {
      if (Object.prototype.hasOwnProperty.call(payload, k) && payload[k] !== undefined && payload[k] !== null && String(payload[k]) !== '') {
        return true;
      }
    }
    if (payload.headers && typeof payload.headers === 'object') {
      for (const hk of Object.keys(payload.headers)) {
        if (hk.toLowerCase() === 'x-user-api-key' || hk.toLowerCase() === 'api-key' || hk.toLowerCase() === 'api_key') {
          const hv = payload.headers[hk];
          if (hv !== undefined && hv !== null && String(hv) !== '') return true;
        }
      }
    }
    return false;
  }

  function enqueueReplayVerification(payload = {}) {
    if (hasApiKeyField(payload)) {
      verifierStats.rejected += 1;
      return {
        accepted: false,
        status: 400,
        code: 'api_key_forbidden_in_verifier_payload',
        message: 'API keys are strictly forbidden inside BYOK verifier payloads.',
        solutions: [
          'Keep your API key strictly client-side in memory; never submit it to the verifier.',
          'Submit only match metadata and sanitized scalar replay events.',
        ],
      };
    }

    const mCheck = validateSafeId(payload.matchId, 'matchId');
    if (!mCheck.ok) {
      verifierStats.rejected += 1;
      return { accepted: false, ...mCheck.error };
    }
    const gCheck = validateSafeId(payload.gameId, 'gameId');
    if (!gCheck.ok) {
      verifierStats.rejected += 1;
      return { accepted: false, ...gCheck.error };
    }
    if (QUARANTINED_GAME_IDS.has(gCheck.value)) {
      verifierStats.rejected += 1;
      return {
        accepted: false,
        status: 404,
        code: 'game_quarantined',
        message: `Game '${gCheck.value}' is quarantined and not eligible for replay verification.`,
        solutions: ['Submit replays for active catalog games only.'],
      };
    }

    // Enforce bounded queue size for DoS protection.
    if (verifierQueue.length >= maxQueueSize) {
      verifierStats.rejected += 1;
      return {
        accepted: false,
        status: 429,
        code: 'verifier_queue_full',
        retry_after_ms: 1000,
        queue_depth: verifierQueue.length,
        max_queue_size: maxQueueSize,
        in_flight: verifierStats.in_flight,
        max_workers: maxWorkers,
        message: 'BYOK replay verifier queue is currently saturated.',
        solutions: [
          'Wait briefly and retry verification after queued jobs drain.',
          'Play L0 public-seed ghost trials while waiting ($0 LLM cost).',
        ],
      };
    }

    const rawEvents = Array.isArray(payload.replayEvents) ? payload.replayEvents : [];
    const sanitizedEvents = rawEvents
      .slice(0, 1200)
      .map((ev, idx) => sanitizeScalarGhostFrame(cloneSafePayload(ev), idx));

    const hasClaimed =
      payload.claimedScoreNorm !== undefined &&
      payload.claimedScoreNorm !== null &&
      Number.isFinite(Number(payload.claimedScoreNorm));
    const claimedScoreNorm = hasClaimed
      ? round4(clamp(Number(payload.claimedScoreNorm), 0, 1))
      : null;

    const jobId = `byok_${crypto.randomBytes(6).toString('hex')}`;
    const job = {
      job_id: jobId,
      match_id: mCheck.value,
      game_id: gCheck.value,
      seed_id: payload.seedId ? sanitizeLabel(payload.seedId, '') : null,
      replay_event_count: sanitizedEvents.length,
      sanitized_events: sanitizedEvents,
      claimed_score_norm: claimedScoreNorm,
      replayed_score_norm: null,
      score_match: null,
      state: 'queued',
      enqueued_at: Date.now(),
      started_at: null,
      finished_at: null,
      error_code: null,
    };

    verifierJobs.set(jobId, job);
    verifierQueue.push({ job, verifyFn: typeof payload.verifyFn === 'function' ? payload.verifyFn : null });
    verifierStats.accepted_total += 1;
    pumpVerifier();

    const response = {
      accepted: true,
      status: 202,
      job_id: job.job_id,
      match_id: job.match_id,
      game_id: job.game_id,
      track: 'community_byok',
      verified_official: false,
      eligible_for_official_leaderboard: false,
      eligible_for_s2_iq_radar: false,
      state: job.state,
      queue_position: job.state === 'queued' ? verifierQueue.length : 0,
      queued: verifierQueue.length,
      in_flight: verifierStats.in_flight,
      peak_concurrency: verifierStats.peak_concurrency,
      max_workers: maxWorkers,
      max_queue_size: maxQueueSize,
    };
    assertNoHiddenStateLeak(response);
    return response;
  }

  function getVerificationJob(jobId) {
    const job = verifierJobs.get(String(jobId ?? ''));
    if (!job) return null;
    return buildPublicJobSnapshot(job);
  }

  function waitForVerification(jobId) {
    const job = verifierJobs.get(String(jobId ?? ''));
    if (!job) return Promise.resolve(null);
    if (job.state === 'completed' || job.state === 'rejected' || job.state === 'failed') {
      return Promise.resolve(buildPublicJobSnapshot(job));
    }
    return new Promise((resolve) => {
      const list = jobWaiters.get(job.job_id) || [];
      list.push(resolve);
      jobWaiters.set(job.job_id, list);
    });
  }

  function drainVerifier() {
    const pending = [];
    for (const job of verifierJobs.values()) {
      if (job.state === 'queued' || job.state === 'in_flight') {
        pending.push(waitForVerification(job.job_id));
      }
    }
    return Promise.all(pending);
  }

  function getVerifierStats() {
    return {
      max_workers: maxWorkers,
      max_queue_size: maxQueueSize,
      in_flight: verifierStats.in_flight,
      peak_concurrency: verifierStats.peak_concurrency,
      queued: verifierQueue.length,
      completed: verifierStats.completed,
      rejected: verifierStats.rejected,
      failed: verifierStats.failed,
      accepted_total: verifierStats.accepted_total,
      track: 'community_byok',
      verified_official: false,
    };
  }

  function getFunnelStats(nowMs = Date.now()) {
    return {
      l0: getMetering(),
      l1: getL1BudgetState(nowMs),
      l2_pool: getPoolStatus(nowMs),
      l3_byok_verifier: getVerifierStats(),
      official_models: OFFICIAL_GHOST_MODELS,
    };
  }

  metering.cold_start_ms = round2(performance.now() - coldStartBegin);

  return {
    // Constants
    L1_DAILY_CAP_USD: l1DailyCapUsd,
    L1_PER_MIN_CAP_USD: l1PerMinCapUsd,
    HEARTBEAT_INTERVAL_MS,
    MAX_DRIFT_MS,
    // L0 Public-Seed Ghost Cache
    startL0Trial,
    getGhostStream,
    loadReplayJsonl: parseReplayJsonl,
    listCatalogGhosts,
    getMetering,
    // L1 Budget Guardrails
    checkL1Budget: instanceCheckL1Budget,
    getL1BudgetState,
    recordL1Spend,
    // L2 Pre-Warmed Sealed Seed Pool
    issueSealedSeed,
    hasSealedSeed,
    getSealedSeedMetadata,
    verifySealedSeedSubmission,
    finalizeSealedSeed,
    settleSession,
    validateInputSequence,
    recomputeScoreFromInputs,
    getPoolStatus,
    replenishPool,
    // 5s Heartbeat Anti-Slowdown / Anti-Speedhack
    registerRun,
    recordHeartbeat,
    getRunStatus,
    // Bounded 1–2 Worker Async BYOK Replay Verifier
    enqueueReplayVerification,
    getVerificationJob,
    waitForVerification,
    drainVerifier,
    getVerifierStats,
    // Combined funnel snapshot
    getFunnelStats,
  };
}
