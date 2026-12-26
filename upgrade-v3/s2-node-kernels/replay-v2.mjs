import crypto from 'node:crypto';

export const REPLAY_V2_SCHEMA = 'motionarena.match_replay.v2';
export const DEFAULT_OFFICIAL_MODELS = Object.freeze([
  'Qwen4-Max',
  'DeepSeek-V4.1-Flash',
  'Gemini-4-Neon',
  'GLM-5.4',
]);

const PRIVATE_PATH_RE = /\/(?:Users|Volumes|home|private\/var)\/[^\s"'`,;)\]]+/g;
const MAX_ACTION_LEN = 200;
const MAX_THOUGHT_LEN = 280;
const FORBIDDEN_TELEMETRY_KEYS = new Set([
  'hands', 'otherHands', 'wall', 'deck', 'bottom', 'bottomCards', 'seed', 'rng', 'rngState', 'pending',
]);

function clamp(v, lo, hi, fallback = lo) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
}

function roundNum(v, decimals = 4) {
  const p = 10 ** decimals;
  return Math.round(v * p) / p;
}

export function sanitizeText(value, maxLen = MAX_THOUGHT_LEN) {
  if (value === null || value === undefined) return '';
  const str = String(value).replace(PRIVATE_PATH_RE, '[redacted-path]').trim();
  return str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str;
}

/**
 * Deterministic canonical JSON serialization with sorted keys.
 * Strips functions, symbols, and undefined object properties.
 */
export function canonicalJson(value) {
  if (value === null || value === undefined) return 'null';
  const t = typeof value;
  if (t === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  if (t === 'boolean') return value ? 'true' : 'false';
  if (t === 'string') return JSON.stringify(value);
  if (t === 'bigint') return JSON.stringify(value.toString());
  if (t !== 'object') return 'null';
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined && typeof value[k] !== 'function' && typeof value[k] !== 'symbol')
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

/**
 * Compute SHA-256 commitment for match seed so replays prove determinism
 * without necessarily revealing raw seed before sealing ends.
 */
export function computeSeedCommitment(seed, gameId, ruleSemver = '1.0.0') {
  const payload = `motionarena.seed.v2|${String(gameId || '')}|${String(ruleSemver || '1.0.0')}|${String(seed ?? '')}`;
  const digest = crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
  return `sha256:${digest}`;
}

/**
 * Compute canonical SHA-256 digest of a sanitized seat observation.
 */
export function hashObservation(sanitizedObs) {
  const payload = canonicalJson(sanitizedObs ?? null);
  const digest = crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
  return `sha256:${digest}`;
}

export function normalizeActionString(action) {
  if (typeof action === 'string') return sanitizeText(action, MAX_ACTION_LEN);
  if (action === null || action === undefined) return '';
  if (typeof action === 'number' || typeof action === 'boolean') return String(action);
  if (typeof action === 'object') {
    if (typeof action.action === 'string') return sanitizeText(action.action, MAX_ACTION_LEN);
    if (typeof action.id === 'string') return sanitizeText(action.id, MAX_ACTION_LEN);
    if (typeof action.label === 'string') return sanitizeText(action.label, MAX_ACTION_LEN);
    if (typeof action.type === 'string') return sanitizeText(action.type, MAX_ACTION_LEN);
    return sanitizeText(canonicalJson(action), MAX_ACTION_LEN);
  }
  return '';
}

function sanitizeTelemetry(telemetry = {}) {
  const src = telemetry && typeof telemetry === 'object' ? telemetry : {};
  const out = {
    score_norm: roundNum(clamp(src.score_norm, 0, 1, 0), 4),
    progress_pct: roundNum(clamp(src.progress_pct, 0, 100, 0), 2),
    danger_index: roundNum(clamp(src.danger_index, 0, 1, 0), 4),
    terminal_state: Boolean(src.terminal_state),
  };
  if (src.win_prob !== undefined && src.win_prob !== null && Number.isFinite(Number(src.win_prob))) {
    out.win_prob = roundNum(clamp(src.win_prob, 0, 1, 0.5), 4);
  }
  for (const key of FORBIDDEN_TELEMETRY_KEYS) {
    delete out[key];
  }
  return out;
}

function sanitizeActor(actor, idx) {
  const a = actor && typeof actor === 'object' ? actor : {};
  const seatId = sanitizeText(a.seat_id || a.seatId || `S${idx}`, 32) || `S${idx}`;
  const kind = sanitizeText(a.kind || 'baseline', 32) || 'baseline';
  const defaultModel = kind === 'llm'
    ? DEFAULT_OFFICIAL_MODELS[idx % DEFAULT_OFFICIAL_MODELS.length]
    : (kind === 'human' ? 'human' : 'rules-baseline');
  const modelId = sanitizeText(a.model_id || a.modelId || defaultModel, 64) || defaultModel;
  const harness = sanitizeText(a.harness || (kind === 'llm' ? 'react' : 'node_turn'), 48) || 'node_turn';
  return {
    seat_id: seatId,
    kind,
    model_id: modelId,
    harness,
    verified_official: Boolean(a.verified_official ?? a.verifiedOfficial ?? false),
  };
}

export function buildDefaultActors(seats = [], opts = {}) {
  const kind = opts.kind || 'llm';
  return seats.map((seatId, idx) => ({
    seat_id: seatId,
    kind,
    model_id: DEFAULT_OFFICIAL_MODELS[idx % DEFAULT_OFFICIAL_MODELS.length],
    harness: kind === 'llm' ? 'react' : 'node_turn',
    verified_official: false,
  }));
}

export class ReplayV2Recorder {
  constructor({
    matchId,
    gameId,
    ruleSemver = '1.0.0',
    obsTier = 'tier0_official',
    seed = 1,
    quantumTicks = 12,
    replayCaptureMode = 'deterministic_resim',
    actors = [],
    maxEvents = 600,
    maxBytes = 2 * 1024 * 1024,
    sealed = false,
  } = {}) {
    this.matchId = sanitizeText(matchId || `mch_${crypto.randomBytes(6).toString('hex')}`, 80);
    this.gameId = sanitizeText(gameId || 'unknown', 64);
    this.ruleSemver = sanitizeText(ruleSemver || '1.0.0', 32);
    this.obsTier = sanitizeText(obsTier || 'tier0_official', 32);
    this._seed = seed;
    this.seedCommitment = computeSeedCommitment(seed, this.gameId, this.ruleSemver);
    this.quantumTicks = Math.max(1, Math.trunc(Number(quantumTicks) || 12));
    this.replayCaptureMode = sanitizeText(replayCaptureMode || 'deterministic_resim', 48);
    this.actors = Array.isArray(actors) ? actors.map((a, i) => sanitizeActor(a, i)) : [];
    this.maxEvents = Math.max(1, Math.trunc(Number(maxEvents) || 600));
    this.maxBytes = Math.max(4096, Math.trunc(Number(maxBytes) || 2 * 1024 * 1024));
    this.sealed = Boolean(sealed);
    this.droppedEvents = 0;

    this._events = [];
    this._eventLines = [];
    this._eventLineBytes = [];
    this._revealMeta = [];
    this._eventsBytesTotal = 0;
  }

  _shouldIncludeSeed(opts = {}) {
    if (this.sealed) return opts.includeSeed === true;
    return opts.includeSeed !== false;
  }

  getMeta(opts = {}) {
    const meta = {
      type: 'meta',
      schema: REPLAY_V2_SCHEMA,
      match_id: this.matchId,
      game_id: this.gameId,
      rule_semver: this.ruleSemver,
      obs_tier: this.obsTier,
      seed_commitment: this.seedCommitment,
      quantum_ticks: this.quantumTicks,
      replay_capture_mode: this.replayCaptureMode,
      actors: this.actors.map((a) => ({ ...a })),
    };
    if (this._shouldIncludeSeed(opts)) {
      meta.seed = this._seed;
    }
    if (this.droppedEvents > 0) {
      meta.dropped_events = this.droppedEvents;
    }
    return meta;
  }

  _enforceCaps(metaBytes) {
    const budget = Math.max(0, this.maxBytes - metaBytes);
    while (
      this._events.length > this.maxEvents ||
      (this._events.length > 0 && this._totalEventSectionBytes() > budget)
    ) {
      this._events.shift();
      this._eventLines.shift();
      const removedBytes = this._eventLineBytes.shift() || 0;
      this._revealMeta.shift();
      this._eventsBytesTotal -= removedBytes;
      this.droppedEvents += 1;
    }
  }

  _totalEventSectionBytes() {
    if (this._events.length === 0) return 0;
    // Account for leading '\n' before each event line
    return this._eventsBytesTotal + this._events.length;
  }

  recordEvent({
    tick = 0,
    tVirtualMs = null,
    tWallMs = null,
    seatId = 'S0',
    obs = null,
    obsHash = null,
    action = '',
    tokens = null,
    thoughtSummary = '',
    telemetry = null,
    revealPolicy = null,
  } = {}) {
    const safeTick = Math.max(0, Math.trunc(Number(tick) || 0));
    const safeVirtualMs = tVirtualMs !== null && tVirtualMs !== undefined && Number.isFinite(Number(tVirtualMs))
      ? Math.max(0, Math.trunc(Number(tVirtualMs)))
      : Math.round(safeTick * (1000 / 60));
    const safeWallMs = tWallMs !== null && tWallMs !== undefined && Number.isFinite(Number(tWallMs))
      ? Math.max(0, Math.trunc(Number(tWallMs)))
      : 0;
    const safeObsHash = typeof obsHash === 'string' && /^sha256:[0-9a-f]{64}$/.test(obsHash)
      ? obsHash
      : hashObservation(obs);
    const inTokens = tokens && Number.isFinite(Number(tokens.in)) ? Math.max(0, Math.trunc(Number(tokens.in))) : 0;
    const outTokens = tokens && Number.isFinite(Number(tokens.out)) ? Math.max(0, Math.trunc(Number(tokens.out))) : 0;

    const record = {
      type: 'event',
      tick: safeTick,
      t_virtual_ms: safeVirtualMs,
      t_wall_ms: safeWallMs,
      seat_id: sanitizeText(seatId || 'S0', 32) || 'S0',
      obs_hash: safeObsHash,
      action: normalizeActionString(action),
      tokens: { in: inTokens, out: outTokens },
      thought_summary: sanitizeText(thoughtSummary, MAX_THOUGHT_LEN),
      telemetry: sanitizeTelemetry(telemetry),
    };

    const line = JSON.stringify(record);
    const lineBytes = Buffer.byteLength(line, 'utf8');

    this._events.push(record);
    this._eventLines.push(line);
    this._eventLineBytes.push(lineBytes);
    this._revealMeta.push(
      revealPolicy && typeof revealPolicy === 'object' && typeof revealPolicy.revealKey === 'string'
        ? {
            revealKey: revealPolicy.revealKey,
            revealed: false,
            revealedAction: revealPolicy.revealedAction ?? null,
            revealedThought: revealPolicy.revealedThought ?? null,
          }
        : null
    );
    this._eventsBytesTotal += lineBytes;

    const metaBytesWithSeed = Buffer.byteLength(JSON.stringify(this.getMeta({ includeSeed: !this.sealed })), 'utf8');
    this._enforceCaps(metaBytesWithSeed);

    return {
      ...record,
      tokens: { ...record.tokens },
      telemetry: { ...record.telemetry },
    };
  }

  revealByKey(revealKey) {
    if (typeof revealKey !== 'string' || !revealKey) return 0;
    let revealedCount = 0;
    for (let i = 0; i < this._events.length; i += 1) {
      const meta = this._revealMeta[i];
      if (!meta || meta.revealed || meta.revealKey !== revealKey) continue;
      const ev = this._events[i];
      if (meta.revealedAction !== undefined && meta.revealedAction !== null) {
        ev.action = normalizeActionString(meta.revealedAction);
      }
      if (meta.revealedThought !== undefined && meta.revealedThought !== null) {
        ev.thought_summary = sanitizeText(meta.revealedThought, MAX_THOUGHT_LEN);
      }
      const newLine = JSON.stringify(ev);
      const newBytes = Buffer.byteLength(newLine, 'utf8');
      const oldBytes = this._eventLineBytes[i] || 0;
      this._eventLines[i] = newLine;
      this._eventLineBytes[i] = newBytes;
      this._eventsBytesTotal += (newBytes - oldBytes);
      this._revealMeta[i] = { revealKey, revealed: true };
      revealedCount += 1;
    }
    if (revealedCount > 0) {
      const metaBytesWithSeed = Buffer.byteLength(JSON.stringify(this.getMeta({ includeSeed: !this.sealed })), 'utf8');
      this._enforceCaps(metaBytesWithSeed);
    }
    return revealedCount;
  }

  trimToBytes(targetMaxBytes) {
    const cap = Math.max(1024, Math.trunc(Number(targetMaxBytes) || this.maxBytes));
    const metaBytes = Buffer.byteLength(JSON.stringify(this.getMeta({ includeSeed: !this.sealed })), 'utf8');
    const prevMax = this.maxBytes;
    this.maxBytes = Math.min(this.maxBytes, cap);
    this._enforceCaps(metaBytes);
    this.maxBytes = prevMax;
    return this.estimateBytes();
  }

  toJsonl(opts = {}) {
    const metaLine = JSON.stringify(this.getMeta(opts));
    if (this._eventLines.length === 0) return metaLine;
    return `${metaLine}\n${this._eventLines.join('\n')}`;
  }

  estimateBytes(opts = {}) {
    const metaLineBytes = Buffer.byteLength(JSON.stringify(this.getMeta(opts)), 'utf8');
    return metaLineBytes + this._totalEventSectionBytes();
  }

  getEvents() {
    return this._events.map((ev) => ({
      ...ev,
      tokens: { ...ev.tokens },
      telemetry: { ...ev.telemetry },
    }));
  }

  getEventCount() {
    return this._events.length;
  }
}
