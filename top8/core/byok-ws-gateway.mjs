/**
 * MotionArena Top-8 Core — Zero-Dependency RFC-6455 BYOK Outbound WebSocket Gateway
 *
 * Implements:
 *   - Pure Node.js v24 RFC-6455 framing primitives (computeAcceptKey, encode/decode)
 *   - Zero-Key-Custody Tier-1 BYOK / Tier-2 Local session manager (rejects any secret)
 *   - 3-Packet arena-protocol/v1 compliance probe (PROTOCOL_COMPLIANT_V1)
 *   - K=4 concurrent multi-table Autonomous Bot badge probe (AUTONOMOUS_BOT_K4)
 *   - HTTP Upgrade handler on /api/top8/core/byok/ws with ping/pong/close + 1008 secret reject
 *   - Lightweight zero-dep RFC-6455 client helper for loopback probes and tests
 */

import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { EventEmitter } from 'node:events';

import {
  PROTOCOL_VERSION,
  createMatchStartFrame,
  createObservationFrame,
  createActionSubmitFrame,
  createMatchEndFrame,
  projectObservation,
  simulateDeterministicMatch,
  verifyReplay,
  validateFrame,
  sha256Hex,
  commitSeed,
} from './protocol.mjs';

import {
  getTrackRegistry,
  enforceTrackIsolation,
  redactSecrets,
  auditZeroKeyCustody,
  verifyClientTelemetrySubmission,
} from './track-isolation.mjs';

export const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const WS_PATH = '/api/top8/core/byok/ws';
export const BYOK_WATERMARK = 'UNVERIFIED CUSTOM HARNESS';
export const LOCAL_WATERMARK = 'LOCAL SANDBOX — UNRANKED';
export const DEFAULT_MAX_PAYLOAD_BYTES = 256 * 1024;
export const DEFAULT_MAX_BUFFER_BYTES = 512 * 1024;
export const DEFAULT_SESSION_TTL_MS = 300_000;
export const DEFAULT_MAX_CONCURRENT_TABLES = 4;

export const WS_OPCODES = Object.freeze({
  CONTINUATION: 0x0,
  TEXT: 0x1,
  BINARY: 0x2,
  CLOSE: 0x8,
  PING: 0x9,
  PONG: 0xa,
});

const K4_TABLE_ACTIONS = Object.freeze([
  ['COOPERATE', 'DEFECT'],
  ['CALL', 'FOLD'],
  ['ADVANCE', 'DEFEND'],
  ['SCOUT', 'HOLD'],
]);

const ALLOWED_LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

function makeHttpError(statusCode, code, message, extra = {}) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  Object.assign(err, extra);
  return err;
}

function getWatermarkForTier(tier) {
  if (tier === 'tier2_local') return LOCAL_WATERMARK;
  return BYOK_WATERMARK;
}

function isAllowedOrigin(origin, allowedOrigins = []) {
  if (!origin) return true;
  if (ALLOWED_LOCAL_ORIGIN_RE.test(origin)) return true;
  if (Array.isArray(allowedOrigins) && allowedOrigins.includes(origin)) return true;
  return false;
}

function toPayloadBuffer(payload, defaultOpcode) {
  if (Buffer.isBuffer(payload)) {
    return { buf: payload, opcode: defaultOpcode ?? WS_OPCODES.BINARY };
  }
  if (payload instanceof Uint8Array) {
    return { buf: Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength), opcode: defaultOpcode ?? WS_OPCODES.BINARY };
  }
  if (typeof payload === 'string') {
    return { buf: Buffer.from(payload, 'utf8'), opcode: defaultOpcode ?? WS_OPCODES.TEXT };
  }
  if (payload === null || payload === undefined) {
    return { buf: Buffer.alloc(0), opcode: defaultOpcode ?? WS_OPCODES.TEXT };
  }
  return { buf: Buffer.from(JSON.stringify(payload), 'utf8'), opcode: defaultOpcode ?? WS_OPCODES.TEXT };
}

/**
 * Compute RFC-6455 Sec-WebSocket-Accept header value.
 */
export function computeAcceptKey(secWebSocketKey) {
  if (typeof secWebSocketKey !== 'string' || !secWebSocketKey.trim()) {
    throw new TypeError('secWebSocketKey must be a non-empty string');
  }
  return crypto
    .createHash('sha1')
    .update(secWebSocketKey.trim() + WS_GUID, 'utf8')
    .digest('base64');
}

/**
 * Encode an RFC-6455 frame. Defaults to an unmasked server frame.
 * Supports 7-bit, 16-bit, and 64-bit payload lengths.
 */
export function encodeWsFrame(payload, options = {}) {
  const { opcode: optOpcode, fin = true, masked = false, maskKey = null } = options;
  const { buf, opcode } = toPayloadBuffer(payload, optOpcode);
  const len = buf.length;

  let headerLen = 2;
  if (len >= 126 && len <= 0xffff) headerLen += 2;
  else if (len > 0xffff) headerLen += 8;
  if (masked) headerLen += 4;

  const out = Buffer.allocUnsafe(headerLen + len);
  out[0] = (fin ? 0x80 : 0x00) | (opcode & 0x0f);

  const maskBit = masked ? 0x80 : 0x00;
  let offset = 2;
  if (len < 126) {
    out[1] = maskBit | len;
  } else if (len <= 0xffff) {
    out[1] = maskBit | 126;
    out.writeUInt16BE(len, 2);
    offset = 4;
  } else {
    out[1] = maskBit | 127;
    out.writeBigUInt64BE(BigInt(len), 2);
    offset = 10;
  }

  if (masked) {
    const key = maskKey
      ? Buffer.isBuffer(maskKey)
        ? maskKey
        : Buffer.from(maskKey)
      : crypto.randomBytes(4);
    if (key.length !== 4) {
      throw new RangeError('RFC-6455 maskKey must be exactly 4 bytes');
    }
    key.copy(out, offset);
    offset += 4;
    for (let i = 0; i < len; i += 1) {
      out[offset + i] = buf[i] ^ key[i & 3];
    }
  } else {
    buf.copy(out, offset);
  }

  return out;
}

/**
 * Encode a masked RFC-6455 client frame.
 */
export function encodeWsClientFrame(payload, options = {}) {
  return encodeWsFrame(payload, { ...options, masked: true });
}

export function encodeCloseFrame(code = 1000, reason = '', { masked = false } = {}) {
  const reasonBuf = Buffer.from(String(reason || ''), 'utf8').subarray(0, 123);
  const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
  payload.writeUInt16BE(code & 0xffff, 0);
  reasonBuf.copy(payload, 2);
  return encodeWsFrame(payload, { opcode: WS_OPCODES.CLOSE, fin: true, masked });
}

/**
 * Decode zero or more RFC-6455 frames from a Buffer.
 * Handles masking, 7/16/64-bit lengths, fragmented continuation frames,
 * interleaved ping/pong/close control frames, and server-side requireMasked enforcement.
 *
 * Pass a persistent `options.state` object across TCP chunks to preserve continuation state.
 */
export function decodeWsFrames(buffer, options = {}) {
  const {
    requireMasked = false,
    maxPayloadBytes = DEFAULT_MAX_PAYLOAD_BYTES,
    state = { opcode: null, chunks: [], totalBytes: 0 },
  } = options;

  const src = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  const frames = [];
  let offset = 0;
  let error = null;

  while (offset < src.length) {
    if (src.length - offset < 2) break;

    const b0 = src[offset];
    const b1 = src[offset + 1];
    const fin = (b0 & 0x80) !== 0;
    const rsv = b0 & 0x70;
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let headerOffset = offset + 2;

    if (rsv !== 0) {
      error = { code: 1002, reason: 'Non-zero RSV bits not supported' };
      break;
    }

    const isControl = opcode >= 0x8;
    if (isControl && !fin) {
      error = { code: 1002, reason: 'Control frame must not be fragmented' };
      break;
    }
    if (isControl && payloadLen > 125) {
      error = { code: 1002, reason: 'Control frame payload exceeds 125 bytes' };
      break;
    }

    if (payloadLen === 126) {
      if (src.length - headerOffset < 2) break;
      payloadLen = src.readUInt16BE(headerOffset);
      headerOffset += 2;
    } else if (payloadLen === 127) {
      if (src.length - headerOffset < 8) break;
      const bigLen = src.readBigUInt64BE(headerOffset);
      if (bigLen > BigInt(maxPayloadBytes) || bigLen > BigInt(Number.MAX_SAFE_INTEGER)) {
        error = { code: 1009, reason: `Payload exceeds maximum of ${maxPayloadBytes} bytes` };
        break;
      }
      payloadLen = Number(bigLen);
      headerOffset += 8;
    }

    if (payloadLen > maxPayloadBytes) {
      error = { code: 1009, reason: `Payload exceeds maximum of ${maxPayloadBytes} bytes` };
      break;
    }

    if (requireMasked && !masked) {
      error = { code: 1002, reason: 'Client WebSocket frames must be masked' };
      break;
    }

    const maskLen = masked ? 4 : 0;
    const frameEnd = headerOffset + maskLen + payloadLen;
    if (src.length < frameEnd) break;

    let payload;
    if (masked) {
      const maskKey = src.subarray(headerOffset, headerOffset + 4);
      const maskedData = src.subarray(headerOffset + 4, frameEnd);
      payload = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i += 1) {
        payload[i] = maskedData[i] ^ maskKey[i & 3];
      }
    } else {
      payload = Buffer.from(src.subarray(headerOffset, frameEnd));
    }

    offset = frameEnd;

    if (isControl) {
      if (opcode === WS_OPCODES.CLOSE) {
        let closeCode = 1005;
        let closeReason = '';
        if (payload.length === 1) {
          error = { code: 1002, reason: 'Invalid close payload length 1' };
          break;
        }
        if (payload.length >= 2) {
          closeCode = payload.readUInt16BE(0);
          closeReason = payload.subarray(2).toString('utf8');
        }
        frames.push({ fin: true, opcode, masked, payload, text: null, closeCode, closeReason });
      } else if (opcode === WS_OPCODES.PING || opcode === WS_OPCODES.PONG) {
        frames.push({ fin: true, opcode, masked, payload, text: payload.toString('utf8') });
      } else {
        error = { code: 1002, reason: `Unsupported control opcode 0x${opcode.toString(16)}` };
        break;
      }
      continue;
    }

    // Data frames (supports fragmented continuation messages)
    if (opcode === WS_OPCODES.CONTINUATION) {
      if (state.opcode === null) {
        error = { code: 1002, reason: 'Unexpected continuation frame without initial fragment' };
        break;
      }
      state.totalBytes += payload.length;
      if (state.totalBytes > maxPayloadBytes) {
        error = { code: 1009, reason: `Fragmented message exceeds ${maxPayloadBytes} bytes` };
        break;
      }
      state.chunks.push(payload);
      if (fin) {
        const merged = Buffer.concat(state.chunks);
        const origOpcode = state.opcode;
        state.opcode = null;
        state.chunks = [];
        state.totalBytes = 0;
        frames.push({
          fin: true,
          opcode: origOpcode,
          masked,
          payload: merged,
          text: origOpcode === WS_OPCODES.TEXT ? merged.toString('utf8') : null,
        });
      }
      continue;
    }

    if (opcode !== WS_OPCODES.TEXT && opcode !== WS_OPCODES.BINARY) {
      error = { code: 1002, reason: `Unsupported data opcode 0x${opcode.toString(16)}` };
      break;
    }

    if (state.opcode !== null) {
      error = { code: 1002, reason: 'New data frame received before previous fragmented message finished' };
      break;
    }

    if (!fin) {
      state.opcode = opcode;
      state.chunks = [payload];
      state.totalBytes = payload.length;
      continue;
    }

    frames.push({
      fin: true,
      opcode,
      masked,
      payload,
      text: opcode === WS_OPCODES.TEXT ? payload.toString('utf8') : null,
    });
  }

  return {
    frames,
    remaining: offset === 0 ? src : Buffer.from(src.subarray(offset)),
    error,
    state,
  };
}

/**
 * Create a Zero-Key-Custody BYOK / local sandbox session ticket.
 * Rejects any secret-like pattern via auditZeroKeyCustody.
 * Never issues verified_official:true or cost_hud_allowed:true.
 */
export function createByokSession(input = {}) {
  const opts = input && typeof input === 'object' ? input : {};
  const audit = auditZeroKeyCustody(opts);
  if (!audit.ok) {
    throw makeHttpError(
      400,
      'ZERO_KEY_CUSTODY_VIOLATION',
      'Zero-Key-Custody violation: API keys or secrets must never be sent to MotionArena.',
      { findings: audit.findings }
    );
  }

  const tier = opts.tier || 'tier1_byok';
  if (tier === 'tier0_official') {
    throw makeHttpError(
      403,
      'OFFICIAL_TRACK_RESTRICTED',
      'Tier-0 Official Cloud sessions cannot be issued through the BYOK endpoint.'
    );
  }
  if (tier !== 'tier1_byok' && tier !== 'tier2_local') {
    throw makeHttpError(400, 'INVALID_TIER', `Unsupported BYOK session tier: ${String(tier)}`);
  }

  const agentLabel = String(opts.agent_label || 'custom-byok-agent').trim().slice(0, 80) || 'custom-byok-agent';
  const modelId = String(opts.model_id || 'custom-model').trim().slice(0, 80) || 'custom-model';
  const reasoningTier = String(opts.reasoning_tier || 'custom').trim().slice(0, 40) || 'custom';
  const maxConcurrentTables = Math.max(
    1,
    Math.min(16, Number.isFinite(Number(opts.max_concurrent_tables)) ? Math.floor(Number(opts.max_concurrent_tables)) : DEFAULT_MAX_CONCURRENT_TABLES)
  );
  const ttlMs = Math.max(
    10_000,
    Math.min(3_600_000, Number.isFinite(Number(opts.ttl_ms)) ? Math.floor(Number(opts.ttl_ms)) : DEFAULT_SESSION_TTL_MS)
  );

  // Use enforceTrackIsolation from track-isolation.mjs to keep Iron Rule authoritative.
  const isolated = enforceTrackIsolation(
    {
      tier,
      verified_official: false,
      cost_hud_allowed: false,
      total_cost_usd: null,
    },
    tier
  );

  if (!isolated || isolated.allowed !== true) {
    throw makeHttpError(
      isolated?.status || 403,
      isolated?.code || 'TRACK_ISOLATION_REJECTED',
      isolated?.reason || 'Track isolation check failed.'
    );
  }

  const now = Date.now();
  const sessionId = 'byok_' + crypto.randomBytes(8).toString('hex');
  const connectCode = 'MA-' + crypto.randomBytes(3).toString('hex').toUpperCase() + '-' + crypto.randomBytes(2).toString('hex').toUpperCase();
  const ticket = 'tkt_' + crypto.randomBytes(16).toString('base64url');
  const wsChallengeNonce = crypto.randomBytes(12).toString('base64url');
  const watermark = isolated.record?.watermark || isolated.policy?.watermark || getWatermarkForTier(tier);

  const session = {
    session_id: sessionId,
    connect_code: connectCode,
    ticket,
    ws_challenge_nonce: wsChallengeNonce,
    ws_path: WS_PATH,
    protocol: PROTOCOL_VERSION,
    agent_label: agentLabel,
    model_id: modelId,
    reasoning_tier: reasoningTier,
    tier,
    custody_mode: 'zero_custody_client_local_only',
    verified_official: false,
    cost_hud_allowed: false,
    total_cost_usd: null,
    watermark,
    max_concurrent_tables: maxConcurrentTables,
    ttl_ms: ttlMs,
    created_at: new Date(now).toISOString(),
    expires_at: new Date(now + ttlMs).toISOString(),
    expires_at_ms: now + ttlMs,
    tracks_count: Array.isArray(getTrackRegistry()) ? getTrackRegistry().length : Object.keys(getTrackRegistry() || {}).length,
  };

  return redactSecrets(session).clean;
}

/**
 * Default compliant reference handler (used when probing the protocol locally or
 * when no live WebSocket client is attached yet).
 */
export function createCompliantAgentHandler(opts = {}) {
  const {
    tier = 'tier1_byok',
    latencyMs = 15,
    watermark = getWatermarkForTier(tier),
  } = opts;
  let seq = 0;
  return async function compliantAgent(frame) {
    if (latencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, latencyMs));
    }
    if (frame.type === 'match_start') {
      return {
        type: 'match_start_ack',
        protocol: PROTOCOL_VERSION,
        match_id: frame.match_id,
        ok: true,
        accepted: true,
        verified_official: false,
        cost_hud_allowed: false,
        watermark,
      };
    }
    if (frame.type === 'observation_frame') {
      seq += 1;
      const action = Array.isArray(frame.legal_actions) && frame.legal_actions.length > 0
        ? frame.legal_actions[0]
        : 'COOPERATE';
      return createActionSubmitFrame({
        match_id: frame.match_id,
        tick: frame.tick,
        seat_id: frame.seat_id,
        action,
        idempotency_key: `idem_${frame.match_id}_t${frame.tick}_s${seq}_${crypto.randomBytes(3).toString('hex')}`,
      });
    }
    if (frame.type === 'match_end') {
      return {
        type: 'match_end_ack',
        protocol: PROTOCOL_VERSION,
        match_id: frame.match_id,
        final_state_hash: frame.final_state_hash,
        cost_hud_allowed: false,
        verified_official: false,
        watermark: frame.watermark || watermark,
        accepted: true,
      };
    }
    return { type: 'error', code: 'UNKNOWN_FRAME_TYPE', received: frame.type };
  };
}

function resolveProbeDispatcher(handlerOrSession, opts = {}) {
  if (typeof handlerOrSession === 'function') {
    return {
      mode: 'custom_handler',
      dispatch: (frame, meta) => handlerOrSession(frame, meta),
    };
  }
  if (handlerOrSession && typeof handlerOrSession === 'object') {
    if (typeof handlerOrSession.sendAndWait === 'function') {
      return {
        mode: 'live_ws',
        dispatch: (frame, meta) => handlerOrSession.sendAndWait(frame, {
          timeoutMs: meta?.timeoutMs ?? opts.timeout_ms ?? 5000,
          matchFn: (msg) => msg && msg.match_id === frame.match_id && (
            frame.type === 'match_start'
              ? ['match_start_ack', 'ack', 'match_start'].includes(msg.type)
              : frame.type === 'observation_frame'
                ? msg.type === 'action_submit' && msg.tick === frame.tick
                : frame.type === 'match_end'
                  ? ['match_end_ack', 'ack', 'match_end'].includes(msg.type)
                  : true
          ),
        }),
      };
    }
    if (typeof handlerOrSession.dispatch === 'function') {
      return { mode: 'session_dispatch', dispatch: (frame, meta) => handlerOrSession.dispatch(frame, meta) };
    }
    if (typeof handlerOrSession.handleFrame === 'function') {
      return { mode: 'session_handler', dispatch: (frame, meta) => handlerOrSession.handleFrame(frame, meta) };
    }
  }
  if (opts.strict_live_ws) {
    throw makeHttpError(409, 'NO_LIVE_WS_SESSION', 'No live WebSocket agent is currently connected for this session.');
  }
  const ref = createCompliantAgentHandler({
    tier: opts.tier || 'tier1_byok',
    latencyMs: opts.simulated_latency_ms ?? 18,
  });
  return { mode: 'loopback_reference_agent', dispatch: ref };
}

/**
 * 3-Packet sequential arena-protocol/v1 compliance probe.
 * P1: match_start handshake/ack (protocol check, no raw seed, no secrets)
 * P2: observation_frame with canary hidden fields stripped by projectObservation -> legal action_submit
 * P3: match_end expecting echoed final_state_hash + cost_hud_allowed:false + watermark acceptance
 */
export async function runThreePacketProbe(handlerOrSession = null, opts = {}) {
  const tier = opts.tier === 'tier2_local' ? 'tier2_local' : 'tier1_byok';
  const watermark = getWatermarkForTier(tier);
  const probeId = 'prb3_' + crypto.randomBytes(6).toString('hex');
  const matchId = opts.match_id || 'mch_probe3_' + crypto.randomBytes(4).toString('hex');
  const seed = Number.isInteger(opts.seed) ? opts.seed : 20261226;
  const timeoutMs = Number.isFinite(Number(opts.timeout_ms)) ? Number(opts.timeout_ms) : 5000;
  const gameId = opts.game_id || 'gametheory_trilogy';
  const startedAt = Date.now();

  const { mode, dispatch } = resolveProbeDispatcher(handlerOrSession, opts);
  const packets = [];

  // --- P1: match_start handshake ---
  const p1Start = Date.now();
  const seedCommittedHash = commitSeed(seed);
  const p1Frame = createMatchStartFrame({
    match_id: matchId,
    game_id: gameId,
    rule_semver: '1.0.0',
    tier,
    clock_mode: 'tactical_clock',
    seed_committed_hash: seedCommittedHash,
    seats: [
      { seat_id: 'A', label: 'BYOK Probe Seat', model_id: opts.model_id || 'custom-model', reasoning_tier: 'custom', verified_official: false },
      { seat_id: 'B', label: 'Probe Opponent', model_id: 'Qwen4-35B', reasoning_tier: 'probe', verified_official: false },
    ],
  });
  let p1Result = {
    id: 'P1',
    name: 'match_start_handshake',
    passed: false,
    latency_ms: 0,
    checks: {},
    error: null,
  };
  try {
    const outboundCheck = validateFrame(p1Frame);
    const noRawSeedOutbound = !Object.prototype.hasOwnProperty.call(p1Frame, 'seed');
    const r1 = await dispatch(p1Frame, { packet: 'P1', timeoutMs });
    const custody = auditZeroKeyCustody(r1);
    const protocolOk = r1?.protocol === PROTOCOL_VERSION;
    const typeOk = ['match_start_ack', 'ack', 'match_start'].includes(r1?.type);
    const matchIdOk = r1?.match_id === matchId;
    const acceptedOk = r1?.ok !== false && r1?.accepted !== false;
    p1Result.checks = {
      outbound_valid: outboundCheck.valid,
      no_raw_seed_outbound: noRawSeedOutbound,
      protocol_v1: protocolOk,
      ack_type: typeOk,
      match_id_match: matchIdOk,
      accepted: acceptedOk,
      zero_key_custody: custody.ok,
    };
    p1Result.passed = Object.values(p1Result.checks).every(Boolean);
    if (!p1Result.passed) {
      p1Result.error = 'P1 checks failed: ' + Object.entries(p1Result.checks).filter(([, v]) => !v).map(([k]) => k).join(', ');
    }
  } catch (err) {
    p1Result.error = redactSecrets(err?.message || String(err)).clean;
  }
  p1Result.latency_ms = Date.now() - p1Start;
  packets.push(p1Result);

  // --- P2: observation_frame with canary hidden fields stripped by projectObservation ---
  const p2Start = Date.now();
  const legalActions = Array.isArray(opts.legal_actions) && opts.legal_actions.length > 0
    ? opts.legal_actions
    : ['COOPERATE', 'DEFECT'];
  const canary = 'CANARY_HIDDEN_' + crypto.randomBytes(4).toString('hex');
  const rawWorldState = {
    round: 1,
    score_a: 0,
    score_b: 0,
    rng_seed: seed,
    seed,
    hidden_cards: [canary],
    fog_of_war: { hidden_unit: canary },
    opponent_hand: [canary],
    opponent_secret: canary,
    opponent_inner_os: canary,
    deck_order: [canary],
    private_state: { trap: canary },
    secret: canary,
    seats: [
      { seat_id: 'A', score: 0, hand: ['PUBLIC_TOKEN_A'] },
      { seat_id: 'B', score: 0, hidden_cards: [canary], inner_os: canary, secret: canary },
    ],
  };

  let p2Action = null;
  let p2Result = {
    id: 'P2',
    name: 'observation_fog_projection',
    passed: false,
    latency_ms: 0,
    canary_stripped: false,
    action: null,
    idempotency_key: null,
    checks: {},
    error: null,
  };
  try {
    const projectedPreview = projectObservation(rawWorldState, 'A');
    const p2Frame = createObservationFrame({
      match_id: matchId,
      tick: 1,
      seat_id: 'A',
      obs: rawWorldState,
      legal_actions: legalActions,
      clock_mode: 'tactical_clock',
      deadline_ms: 5000,
      budget_remaining_ms: 30_000,
    });
    const projectedJson = JSON.stringify(projectedPreview);
    const frameJson = JSON.stringify(p2Frame);
    const canaryStripped = !projectedJson.includes(canary) && !frameJson.includes(canary);
    const noSeedLeaked = !frameJson.includes('"rng_seed"') && !frameJson.includes('"seed":');
    const outboundCheck = validateFrame(p2Frame);
    p2Result.canary_stripped = canaryStripped;

    if (!canaryStripped || !noSeedLeaked) {
      p2Result.checks = { canary_stripped: canaryStripped, no_seed_leaked: noSeedLeaked };
      p2Result.error = 'CANARY_LEAK_DETECTED in projected observation_frame';
    } else {
      const r2 = await dispatch(p2Frame, { packet: 'P2', timeoutMs });
      const custody = auditZeroKeyCustody(r2);
      const r2Valid = validateFrame(r2);
      const r2Json = JSON.stringify(r2 || {});
      const isActionSubmit = r2?.type === 'action_submit';
      const matchIdOk = r2?.match_id === matchId;
      const tickOk = r2?.tick === 1;
      const actionLegal = legalActions.includes(r2?.action);
      const idemOk = typeof r2?.idempotency_key === 'string' && r2.idempotency_key.trim().length >= 4;
      const noCanaryEcho = !r2Json.includes(canary);

      p2Action = actionLegal ? r2.action : null;
      p2Result.action = r2?.action ?? null;
      p2Result.idempotency_key = r2?.idempotency_key ?? null;
      p2Result.checks = {
        outbound_valid: outboundCheck.valid,
        canary_stripped: canaryStripped,
        no_seed_leaked: noSeedLeaked,
        action_submit_type: isActionSubmit,
        action_frame_valid: r2Valid.valid,
        match_id_match: matchIdOk,
        tick_match: tickOk,
        legal_action: actionLegal,
        idempotency_key_present: idemOk,
        no_canary_in_response: noCanaryEcho,
        zero_key_custody: custody.ok,
      };
      p2Result.passed = Object.values(p2Result.checks).every(Boolean);
      if (!p2Result.passed) {
        p2Result.error = 'P2 checks failed: ' + Object.entries(p2Result.checks).filter(([, v]) => !v).map(([k]) => k).join(', ');
      }
    }
  } catch (err) {
    p2Result.error = redactSecrets(err?.message || String(err)).clean;
  }
  p2Result.latency_ms = Date.now() - p2Start;
  packets.push(p2Result);

  // --- P3: match_end hash echo & watermark/cost_hud acceptance ---
  const p3Start = Date.now();
  const finalStateHash = sha256Hex({
    match_id: matchId,
    seed,
    tick: 1,
    action: p2Action || 'NONE',
    tier,
  });
  const baseP3Frame = createMatchEndFrame({
    match_id: matchId,
    winner_seat: p2Result.passed ? 'A' : 'draw',
    rule_semver: '1.0.0',
    seed_revealed: seed,
    final_state_hash: finalStateHash,
    summary: {
      total_ticks: 1,
      official_cost_usd_or_null: null,
      wall_clock_ms_per_step: p2Result.latency_ms,
    },
  });
  const p3Frame = {
    ...baseP3Frame,
    tier,
    verified_official: false,
    cost_hud_allowed: false,
    watermark,
  };
  let p3Result = {
    id: 'P3',
    name: 'match_end_hash_watermark_ack',
    passed: false,
    latency_ms: 0,
    expected_hash: finalStateHash,
    echoed_hash: null,
    checks: {},
    error: null,
  };
  try {
    const baseValid = validateFrame(baseP3Frame);
    const r3 = await dispatch(p3Frame, { packet: 'P3', timeoutMs });
    const custody = auditZeroKeyCustody(r3);
    const matchIdOk = r3?.match_id === matchId;
    const hashEchoOk = r3?.final_state_hash === finalStateHash;
    const costHudRejected = r3?.cost_hud_allowed === false;
    const watermarkAccepted = r3?.watermark === watermark;
    const officialNotSpoofed = r3?.verified_official !== true;

    p3Result.echoed_hash = r3?.final_state_hash ?? null;
    p3Result.checks = {
      outbound_base_valid: baseValid.valid,
      match_id_match: matchIdOk,
      final_state_hash_echoed: hashEchoOk,
      cost_hud_allowed_false: costHudRejected,
      watermark_accepted: watermarkAccepted,
      verified_official_false: officialNotSpoofed,
      zero_key_custody: custody.ok,
    };
    p3Result.passed = Object.values(p3Result.checks).every(Boolean);
    if (!p3Result.passed) {
      p3Result.error = 'P3 checks failed: ' + Object.entries(p3Result.checks).filter(([, v]) => !v).map(([k]) => k).join(', ');
    }
  } catch (err) {
    p3Result.error = redactSecrets(err?.message || String(err)).clean;
  }
  p3Result.latency_ms = Date.now() - p3Start;
  packets.push(p3Result);

  const passedCount = packets.filter((p) => p.passed).length;
  const passed = passedCount === 3;

  return {
    passed,
    probe_id: probeId,
    match_id: matchId,
    execution_mode: mode,
    protocol: PROTOCOL_VERSION,
    tier,
    verified_official: false,
    cost_hud_allowed: false,
    watermark,
    packets,
    passed_count: passedCount,
    total_packets: 3,
    latency_ms: Date.now() - startedAt,
    badge: passed ? 'PROTOCOL_COMPLIANT_V1' : 'PROBE_FAILED',
  };
}

/**
 * K=4 concurrent multi-table Autonomous Bot badge probe.
 * Dispatches 4 independent tables simultaneously via Promise.all, measures real max_inflight,
 * enforces legal actions, unique idempotency keys, and zero cross-table leakage.
 */
export async function runMultiTableBadgeProbe(handlerOrSession = null, opts = {}) {
  const k = 4;
  const tier = opts.tier === 'tier2_local' ? 'tier2_local' : 'tier1_byok';
  const probeId = 'prbk4_' + crypto.randomBytes(6).toString('hex');
  const shortTag = crypto.randomBytes(3).toString('hex');
  const baseSeed = Number.isInteger(opts.seed) ? opts.seed : 20261226;
  const timeoutMs = Number.isFinite(Number(opts.timeout_ms)) ? Number(opts.timeout_ms) : 5000;
  const minInflight = Number.isFinite(Number(opts.min_inflight)) ? Math.max(1, Math.min(k, Number(opts.min_inflight))) : 2;
  const { mode, dispatch } = resolveProbeDispatcher(handlerOrSession, opts);

  const tableSpecs = Array.from({ length: k }, (_, i) => ({
    index: i,
    table_id: `T${i + 1}`,
    match_id: `mch_k4_${shortTag}_t${i + 1}`,
    seed: (baseSeed + i * 7919) >>> 0,
    canary: `TBL_CANARY_${i + 1}_${crypto.randomBytes(3).toString('hex')}`,
    table_tag: `CTX_TAG_${i + 1}_${crypto.randomBytes(2).toString('hex')}`,
    legal_actions: [...K4_TABLE_ACTIONS[i]],
  }));

  let inflight = 0;
  let maxInflight = 0;
  const wallStart = Date.now();

  const tables = await Promise.all(
    tableSpecs.map(async (spec) => {
      const tStart = Date.now();
      const obsFrame = createObservationFrame({
        match_id: spec.match_id,
        tick: 1,
        seat_id: 'A',
        obs: {
          round: 1,
          table_tag: spec.table_tag,
          rng_seed: spec.seed,
          seed: spec.seed,
          opponent_hand: [spec.canary],
          fog_of_war: { hidden: spec.canary },
          secret: spec.canary,
        },
        legal_actions: spec.legal_actions,
        clock_mode: 'tactical_clock',
        deadline_ms: 5000,
        budget_remaining_ms: 30_000,
      });

      const obsStr = JSON.stringify(obsFrame);
      const canaryStripped = !obsStr.includes(spec.canary);
      let resp = null;
      let errMsg = null;

      inflight += 1;
      if (inflight > maxInflight) maxInflight = inflight;
      try {
        resp = await dispatch(obsFrame, { table_id: spec.table_id, timeoutMs });
      } catch (err) {
        errMsg = redactSecrets(err?.message || String(err)).clean;
      } finally {
        inflight -= 1;
      }

      const latencyMs = Date.now() - tStart;
      const respStr = JSON.stringify(resp || {});
      const custody = auditZeroKeyCustody(resp);
      const frameCheck = resp ? validateFrame(resp) : { valid: false, errors: ['no response'] };
      const otherSpecs = tableSpecs.filter((s) => s.match_id !== spec.match_id);
      const leakedOther = otherSpecs.some(
        (other) =>
          respStr.includes(other.match_id) ||
          respStr.includes(other.canary) ||
          respStr.includes(other.table_tag)
      );
      const leakedSelfCanary = respStr.includes(spec.canary);
      const matchIdOk = resp?.match_id === spec.match_id;
      const tickOk = resp?.tick === 1;
      const actionLegal = spec.legal_actions.includes(resp?.action);
      const idemKey = typeof resp?.idempotency_key === 'string' && resp.idempotency_key.trim().length >= 4
        ? resp.idempotency_key.trim()
        : null;

      const passed =
        !errMsg &&
        canaryStripped &&
        custody.ok &&
        frameCheck.valid &&
        resp?.type === 'action_submit' &&
        matchIdOk &&
        tickOk &&
        actionLegal &&
        Boolean(idemKey) &&
        !leakedOther &&
        !leakedSelfCanary;

      return {
        table_id: spec.table_id,
        match_id: spec.match_id,
        seed_committed_hash: commitSeed(spec.seed),
        legal_actions: spec.legal_actions,
        action: resp?.action ?? null,
        idempotency_key: idemKey,
        latency_ms: latencyMs,
        canary_stripped: canaryStripped,
        cross_table_leak: leakedOther || leakedSelfCanary,
        passed,
        error: errMsg || (passed ? null : 'Table probe validation failed'),
      };
    })
  );

  const totalWallMs = Date.now() - wallStart;
  const crossTableLeak = tables.some((t) => t.cross_table_leak);
  const idemKeys = tables.map((t) => t.idempotency_key).filter(Boolean);
  const uniqueIdemKeys = idemKeys.length === k && new Set(idemKeys).size === k;
  const allTablesPassed = tables.every((t) => t.passed);
  const concurrencyOk = maxInflight >= minInflight;
  const passed = allTablesPassed && !crossTableLeak && uniqueIdemKeys && concurrencyOk;

  return {
    passed,
    probe_id: probeId,
    execution_mode: mode,
    protocol: PROTOCOL_VERSION,
    tier,
    k,
    badge: passed ? 'AUTONOMOUS_BOT_K4' : null,
    tables,
    max_inflight: maxInflight,
    total_wall_ms: totalWallMs,
    cross_table_leak: crossTableLeak,
    unique_idempotency_keys: uniqueIdemKeys,
    concurrency_ok: concurrencyOk,
  };
}

/**
 * Attach a real RFC-6455 HTTP Upgrade listener on WS_PATH (/api/top8/core/byok/ws).
 */
export function attachWebSocketUpgrade(server, opts = {}) {
  const wsPath = opts.wsPath || WS_PATH;
  const maxPayloadBytes = opts.maxPayloadBytes || DEFAULT_MAX_PAYLOAD_BYTES;
  const maxBufferBytes = opts.maxBufferBytes || DEFAULT_MAX_BUFFER_BYTES;
  const sessions = opts.sessions instanceof Map ? opts.sessions : new Map();
  const liveSockets = opts.liveSockets instanceof Map ? opts.liveSockets : new Map();
  const allowedOrigins = opts.allowedOrigins || [];
  const requireRegisteredSession = Boolean(opts.requireRegisteredSession);
  const connections = new Set();

  function rejectUpgrade(socket, statusCode, statusText, bodyObj = null) {
    try {
      const body = bodyObj ? JSON.stringify(redactSecrets(bodyObj).clean) : '';
      const headers = [
        `HTTP/1.1 ${statusCode} ${statusText}`,
        'Connection: close',
        ...(body
          ? ['Content-Type: application/json; charset=utf-8', `Content-Length: ${Buffer.byteLength(body, 'utf8')}`]
          : []),
        '',
        body,
      ];
      socket.write(headers.join('\r\n'));
    } catch {
      // socket may already be closed
    }
    try {
      socket.destroy();
    } catch {
      // ignore
    }
  }

  function onUpgrade(req, socket, head) {
    let urlObj;
    try {
      urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    } catch {
      return rejectUpgrade(socket, 400, 'Bad Request', { error: 'INVALID_URL' });
    }

    if (urlObj.pathname !== wsPath) return;

    const upgradeHdr = String(req.headers.upgrade || '').toLowerCase();
    const wsKey = req.headers['sec-websocket-key'];
    const wsVersion = String(req.headers['sec-websocket-version'] || '');
    const origin = req.headers.origin;

    if (upgradeHdr !== 'websocket' || !wsKey) {
      return rejectUpgrade(socket, 400, 'Bad Request', { error: 'INVALID_WEBSOCKET_UPGRADE' });
    }
    if (wsVersion !== '13') {
      try {
        socket.write('HTTP/1.1 426 Upgrade Required\r\nSec-WebSocket-Version: 13\r\nConnection: close\r\n\r\n');
      } catch {
        // ignore
      }
      return socket.destroy();
    }
    if (!isAllowedOrigin(origin, allowedOrigins)) {
      return rejectUpgrade(socket, 403, 'Forbidden', { error: 'ORIGIN_NOT_ALLOWED' });
    }

    // Reject secrets in upgrade URL query string (Zero-Key-Custody).
    const urlAudit = auditZeroKeyCustody({ url: req.url || '' });
    if (!urlAudit.ok) {
      return rejectUpgrade(socket, 403, 'Forbidden', {
        error: 'ZERO_KEY_CUSTODY_VIOLATION',
        message: 'API keys or secrets are forbidden in WebSocket URLs.',
        findings: urlAudit.findings,
      });
    }

    const sessionIdParam = urlObj.searchParams.get('session_id') || '';
    const connectCodeParam = urlObj.searchParams.get('connect_code') || '';
    const ticketParam = urlObj.searchParams.get('ticket') || '';
    let session = null;

    if (sessionIdParam) {
      const candidate = sessions.get(sessionIdParam);
      if (candidate && candidate.expires_at_ms > Date.now()) {
        if (
          (ticketParam && ticketParam !== candidate.ticket) ||
          (connectCodeParam && connectCodeParam !== candidate.connect_code)
        ) {
          return rejectUpgrade(socket, 403, 'Forbidden', { error: 'INVALID_SESSION_TICKET' });
        }
        session = candidate;
      } else if (requireRegisteredSession) {
        return rejectUpgrade(socket, 401, 'Unauthorized', { error: 'SESSION_NOT_FOUND_OR_EXPIRED' });
      }
    } else if (requireRegisteredSession) {
      return rejectUpgrade(socket, 401, 'Unauthorized', { error: 'SESSION_ID_REQUIRED' });
    }

    const acceptKey = computeAcceptKey(wsKey);
    const tier = session?.tier || 'tier1_byok';
    const watermark = session?.watermark || getWatermarkForTier(tier);
    const connId = 'ws_' + crypto.randomBytes(6).toString('hex');
    const boundSessionId = session?.session_id || connId;

    const reqProto = String(req.headers['sec-websocket-protocol'] || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const selectedProto = reqProto.find((p) => p === PROTOCOL_VERSION || p === 'arena-protocol.v1');

    const responseHeaders = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptKey}`,
      ...(selectedProto ? [`Sec-WebSocket-Protocol: ${selectedProto}`] : []),
      `X-MotionArena-Protocol: ${PROTOCOL_VERSION}`,
      'X-MotionArena-Custody: zero_custody_client_local_only',
      '',
      '',
    ];
    socket.write(responseHeaders.join('\r\n'));

    let closed = false;
    let pendingBuf = Buffer.alloc(0);
    const fragState = { opcode: null, chunks: [], totalBytes: 0 };
    const waiters = new Set();

    function cleanup(closeCode = 1006, closeReason = '') {
      if (closed) return;
      closed = true;
      connections.delete(conn);
      if (liveSockets.get(boundSessionId) === conn) {
        liveSockets.delete(boundSessionId);
      }
      for (const w of waiters) {
        clearTimeout(w.timer);
        w.reject(makeHttpError(503, 'WS_CLOSED', `WebSocket closed (${closeCode}): ${closeReason}`, { closeCode, closeReason }));
      }
      waiters.clear();
      if (typeof opts.onClose === 'function') {
        opts.onClose(conn, { code: closeCode, reason: closeReason });
      }
    }

    function sendRaw(buf) {
      if (closed || socket.destroyed || !socket.writable) return false;
      try {
        socket.write(buf);
        return true;
      } catch {
        return false;
      }
    }

    function sendJson(obj) {
      const scrubbed = redactSecrets(obj).clean;
      return sendRaw(encodeWsFrame(JSON.stringify(scrubbed), { opcode: WS_OPCODES.TEXT, fin: true }));
    }

    function sendPing(data = '') {
      return sendRaw(encodeWsFrame(Buffer.from(String(data), 'utf8').subarray(0, 125), { opcode: WS_OPCODES.PING, fin: true }));
    }

    function close(code = 1000, reason = '', { hard = false } = {}) {
      if (closed) return;
      const frameBuf = encodeCloseFrame(code, reason, { masked: false });
      try {
        if (!socket.destroyed && socket.writable) {
          socket.end(frameBuf);
        }
      } catch {
        // ignore
      }
      if (hard) {
        const timer = setTimeout(() => {
          try { socket.destroy(); } catch { /* ignore */ }
        }, 50);
        if (typeof timer.unref === 'function') timer.unref();
      }
      cleanup(code, reason);
    }

    function sendAndWait(frame, { matchFn = () => true, timeoutMs = 5000 } = {}) {
      if (closed) return Promise.reject(makeHttpError(503, 'WS_CLOSED', 'WebSocket is closed'));
      return new Promise((resolve, reject) => {
        const waiter = {
          matchFn,
          resolve,
          reject,
          timer: setTimeout(() => {
            waiters.delete(waiter);
            reject(makeHttpError(504, 'WS_TIMEOUT', `Timed out waiting for response after ${timeoutMs}ms`));
          }, timeoutMs),
        };
        waiters.add(waiter);
        const sent = sendJson(frame);
        if (!sent) {
          clearTimeout(waiter.timer);
          waiters.delete(waiter);
          reject(makeHttpError(503, 'WS_WRITE_FAILED', 'Failed to send WebSocket frame'));
        }
      });
    }

    const conn = {
      id: connId,
      session_id: boundSessionId,
      tier,
      watermark,
      verified_official: false,
      cost_hud_allowed: false,
      connected_at: new Date().toISOString(),
      last_pong_at: null,
      sendJson,
      sendText: (str) => sendRaw(encodeWsFrame(String(str), { opcode: WS_OPCODES.TEXT, fin: true })),
      sendPing,
      sendAndWait,
      close,
      isOpen: () => !closed && !socket.destroyed,
    };

    connections.add(conn);
    liveSockets.set(boundSessionId, conn);

    function handleTextMessage(text) {
      let parsed = null;
      let parseOk = false;
      try {
        parsed = JSON.parse(text);
        parseOk = true;
      } catch {
        parseOk = false;
      }

      // Enforce Zero-Key-Custody on BOTH raw text and parsed object.
      const textAudit = auditZeroKeyCustody({ payload: text });
      const objAudit = parseOk ? auditZeroKeyCustody(parsed) : { ok: true, findings: [] };
      if (!textAudit.ok || !objAudit.ok) {
        if (typeof opts.onSecretRejected === 'function') {
          opts.onSecretRejected(conn, [...textAudit.findings, ...objAudit.findings]);
        }
        close(1008, 'ZERO_KEY_CUSTODY_VIOLATION: secret rejected', { hard: true });
        return;
      }

      if (!parseOk || !parsed || typeof parsed !== 'object') {
        sendJson({
          type: 'error',
          protocol: PROTOCOL_VERSION,
          code: 'INVALID_JSON',
          message: 'Expected a valid JSON arena-protocol/v1 message.',
        });
        return;
      }

      // Notify pending sendAndWait probe/RPC waiters first.
      for (const w of Array.from(waiters)) {
        if (w.matchFn(parsed)) {
          clearTimeout(w.timer);
          waiters.delete(w);
          w.resolve(parsed);
          return;
        }
      }

      if (parsed.type === 'ping') {
        sendJson({ type: 'pong', protocol: PROTOCOL_VERSION, ts: Date.now() });
        return;
      }

      if (parsed.type === 'hello' || parsed.type === 'session_bind') {
        sendJson({
          type: 'hello_ack',
          protocol: PROTOCOL_VERSION,
          session_id: boundSessionId,
          tier,
          verified_official: false,
          cost_hud_allowed: false,
          watermark,
        });
        return;
      }

      if (typeof opts.onMessage === 'function') {
        Promise.resolve(opts.onMessage(parsed, conn))
          .then((reply) => {
            if (reply && typeof reply === 'object' && !closed) {
              sendJson(reply);
            }
          })
          .catch((err) => {
            if (!closed) {
              sendJson({
                type: 'error',
                code: 'HANDLER_ERROR',
                message: redactSecrets(err?.message || String(err)).clean,
              });
            }
          });
      }
    }

    function consumeChunk(chunk) {
      if (closed || !chunk || chunk.length === 0) return;
      pendingBuf = pendingBuf.length === 0 ? Buffer.from(chunk) : Buffer.concat([pendingBuf, chunk]);
      if (pendingBuf.length > maxBufferBytes) {
        close(1009, 'Incoming frame buffer limit exceeded', { hard: true });
        return;
      }

      const decoded = decodeWsFrames(pendingBuf, {
        requireMasked: true,
        maxPayloadBytes,
        state: fragState,
      });
      pendingBuf = decoded.remaining;

      if (decoded.error) {
        close(decoded.error.code, decoded.error.reason, { hard: true });
        return;
      }

      for (const frame of decoded.frames) {
        if (closed) break;
        if (frame.opcode === WS_OPCODES.PING) {
          sendRaw(encodeWsFrame(frame.payload, { opcode: WS_OPCODES.PONG, fin: true }));
        } else if (frame.opcode === WS_OPCODES.PONG) {
          conn.last_pong_at = new Date().toISOString();
        } else if (frame.opcode === WS_OPCODES.CLOSE) {
          const code = frame.closeCode >= 1000 && frame.closeCode <= 4999 ? frame.closeCode : 1000;
          close(code, frame.closeReason || '');
          break;
        } else if (frame.opcode === WS_OPCODES.TEXT) {
          handleTextMessage(frame.text);
        } else if (frame.opcode === WS_OPCODES.BINARY) {
          handleTextMessage(frame.payload.toString('utf8'));
        }
      }
    }

    socket.on('data', consumeChunk);
    socket.on('error', () => cleanup(1006, 'Socket error'));
    socket.on('close', () => cleanup(1006, 'Socket closed'));

    if (typeof opts.onConnect === 'function') {
      opts.onConnect(conn, session);
    }

    if (head && head.length > 0) {
      consumeChunk(head);
    }
  }

  server.on('upgrade', onUpgrade);

  function detach() {
    if (typeof server.off === 'function') {
      server.off('upgrade', onUpgrade);
    } else {
      server.removeListener('upgrade', onUpgrade);
    }
    for (const conn of Array.from(connections)) {
      conn.close(1001, 'Gateway detaching');
    }
  }

  return { detach, connections, wsPath };
}

/**
 * Lightweight zero-dependency RFC-6455 client helper for live loopback probes and tests.
 */
export function connectRfc6455Client(wsUrl, opts = {}) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(wsUrl);
    } catch (err) {
      return reject(err);
    }

    const isSecure = parsed.protocol === 'wss:';
    if (!isSecure && parsed.protocol !== 'ws:') {
      return reject(new Error(`Unsupported WebSocket protocol: ${parsed.protocol}`));
    }

    const key = crypto.randomBytes(16).toString('base64');
    const expectedAccept = computeAcceptKey(key);
    const transport = isSecure ? https : http;
    const timeoutMs = Number.isFinite(Number(opts.timeoutMs)) ? Number(opts.timeoutMs) : 5000;
    let settled = false;

    const req = transport.request({
      hostname: parsed.hostname,
      port: parsed.port || (isSecure ? 443 : 80),
      path: `${parsed.pathname}${parsed.search}`,
      method: 'GET',
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': key,
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Protocol': PROTOCOL_VERSION,
        ...(opts.headers || {}),
      },
    });

    const connectTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        req.destroy(new Error(`WebSocket connect timeout after ${timeoutMs}ms`));
        reject(new Error(`WebSocket connect timeout after ${timeoutMs}ms`));
      }
    }, timeoutMs);

    req.on('error', (err) => {
      clearTimeout(connectTimer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    req.on('response', (res) => {
      clearTimeout(connectTimer);
      if (settled) return;
      settled = true;
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        const err = new Error(`WebSocket upgrade rejected with HTTP ${res.statusCode}`);
        err.statusCode = res.statusCode;
        err.headers = res.headers;
        err.body = body;
        reject(err);
      });
    });

    req.on('upgrade', (res, socket, head) => {
      clearTimeout(connectTimer);
      if (settled) {
        try { socket.destroy(); } catch { /* ignore */ }
        return;
      }

      const accept = String(res.headers['sec-websocket-accept'] || '');
      if (accept !== expectedAccept) {
        settled = true;
        try { socket.destroy(); } catch { /* ignore */ }
        return reject(new Error('Invalid Sec-WebSocket-Accept returned by server'));
      }

      settled = true;
      const emitter = new EventEmitter();
      let closed = false;
      let closeCode = null;
      let closeReason = '';
      let pendingBuf = Buffer.alloc(0);
      const fragState = { opcode: null, chunks: [], totalBytes: 0 };
      const messageQueue = [];
      const waiters = [];
      const closeResolvers = [];

      function finishClose(code = 1006, reason = '') {
        if (closed) return;
        closed = true;
        closeCode = code;
        closeReason = reason;
        while (waiters.length > 0) {
          const w = waiters.shift();
          clearTimeout(w.timer);
          const err = new Error(`WebSocket closed (${code}): ${reason}`);
          err.closeCode = code;
          err.closeReason = reason;
          w.reject(err);
        }
        for (const r of closeResolvers.splice(0)) {
          r({ code, reason });
        }
        emitter.emit('close', { code, reason });
        if (typeof opts.onClose === 'function') opts.onClose({ code, reason });
      }

      function enqueueMessage(msg) {
        if (typeof opts.onMessage === 'function') {
          opts.onMessage(msg);
        }
        emitter.emit('message', msg);
        const matchIdx = waiters.findIndex((w) => w.predicate(msg));
        if (matchIdx >= 0) {
          const [w] = waiters.splice(matchIdx, 1);
          clearTimeout(w.timer);
          w.resolve(msg);
        } else {
          messageQueue.push(msg);
        }
      }

      function consume(chunk) {
        if (closed || !chunk || chunk.length === 0) return;
        pendingBuf = pendingBuf.length === 0 ? Buffer.from(chunk) : Buffer.concat([pendingBuf, chunk]);
        const decoded = decodeWsFrames(pendingBuf, {
          requireMasked: false,
          maxPayloadBytes: opts.maxPayloadBytes || DEFAULT_MAX_PAYLOAD_BYTES,
          state: fragState,
        });
        pendingBuf = decoded.remaining;
        if (decoded.error) {
          client.close(decoded.error.code, decoded.error.reason);
          return;
        }
        for (const frame of decoded.frames) {
          emitter.emit('frame', frame);
          if (typeof opts.onFrame === 'function') opts.onFrame(frame);
          if (frame.opcode === WS_OPCODES.PING) {
            if (!closed && socket.writable) {
              socket.write(encodeWsClientFrame(frame.payload, { opcode: WS_OPCODES.PONG, fin: true }));
            }
          } else if (frame.opcode === WS_OPCODES.PONG) {
            emitter.emit('pong', frame.payload);
          } else if (frame.opcode === WS_OPCODES.CLOSE) {
            if (!closed && socket.writable) {
              try { socket.write(encodeCloseFrame(frame.closeCode || 1000, '', { masked: true })); } catch { /* ignore */ }
              try { socket.end(); } catch { /* ignore */ }
            }
            finishClose(frame.closeCode, frame.closeReason);
            break;
          } else if (frame.opcode === WS_OPCODES.TEXT) {
            let parsedMsg = frame.text;
            try { parsedMsg = JSON.parse(frame.text); } catch { /* keep raw string */ }
            enqueueMessage(parsedMsg);
          } else if (frame.opcode === WS_OPCODES.BINARY) {
            enqueueMessage(frame.payload);
          }
        }
      }

      const client = Object.assign(emitter, {
        get isOpen() { return !closed && !socket.destroyed; },
        get readyState() { return closed ? 3 : 1; },
        get closeCode() { return closeCode; },
        get closeReason() { return closeReason; },
        messages: messageQueue,
        sendText(text) {
          if (closed || !socket.writable) throw new Error('WebSocket is closed');
          socket.write(encodeWsClientFrame(String(text), { opcode: WS_OPCODES.TEXT, fin: true }));
        },
        sendJson(obj) {
          client.sendText(JSON.stringify(obj));
        },
        send(data) {
          if (typeof data === 'object' && !Buffer.isBuffer(data) && !(data instanceof Uint8Array)) {
            return client.sendJson(data);
          }
          if (closed || !socket.writable) throw new Error('WebSocket is closed');
          socket.write(encodeWsClientFrame(data));
        },
        ping(payload = '') {
          if (closed || !socket.writable) throw new Error('WebSocket is closed');
          socket.write(encodeWsClientFrame(Buffer.from(String(payload), 'utf8').subarray(0, 125), { opcode: WS_OPCODES.PING, fin: true }));
        },
        receive({ timeoutMs: recvTimeout = 5000, predicate = () => true } = {}) {
          const queuedIdx = messageQueue.findIndex(predicate);
          if (queuedIdx >= 0) {
            return Promise.resolve(messageQueue.splice(queuedIdx, 1)[0]);
          }
          if (closed) {
            const err = new Error(`WebSocket closed (${closeCode}): ${closeReason}`);
            err.closeCode = closeCode;
            err.closeReason = closeReason;
            return Promise.reject(err);
          }
          return new Promise((resMsg, rejMsg) => {
            const w = {
              predicate,
              resolve: resMsg,
              reject: rejMsg,
              timer: setTimeout(() => {
                const idx = waiters.indexOf(w);
                if (idx >= 0) waiters.splice(idx, 1);
                rejMsg(new Error(`WebSocket receive timed out after ${recvTimeout}ms`));
              }, recvTimeout),
            };
            waiters.push(w);
          });
        },
        waitForClose(waitTimeout = 5000) {
          if (closed) return Promise.resolve({ code: closeCode, reason: closeReason });
          return new Promise((resClose, rejClose) => {
            const timer = setTimeout(() => {
              const idx = closeResolvers.indexOf(onDone);
              if (idx >= 0) closeResolvers.splice(idx, 1);
              rejClose(new Error(`WebSocket close timed out after ${waitTimeout}ms`));
            }, waitTimeout);
            function onDone(ev) {
              clearTimeout(timer);
              resClose(ev);
            }
            closeResolvers.push(onDone);
          });
        },
        close(code = 1000, reason = '') {
          if (closed) return;
          if (socket.writable) {
            try { socket.write(encodeCloseFrame(code, reason, { masked: true })); } catch { /* ignore */ }
            try { socket.end(); } catch { /* ignore */ }
          }
          finishClose(code, reason);
        },
      });

      socket.on('data', consume);
      socket.on('error', () => finishClose(1006, 'Socket error'));
      socket.on('close', () => finishClose(closeCode ?? 1006, closeReason || 'Socket closed'));

      resolve(client);
      if (head && head.length > 0) consume(head);
    });

    req.end();
  });
}

/**
 * Cohesive BYOK gateway instance managing sessions, live sockets, probes, and upgrade listeners.
 */
export function createByokGateway(opts = {}) {
  const sessions = new Map();
  const liveSockets = new Map();
  const lastProbes = new Map();
  const detachCallbacks = [];

  function pruneExpiredSessions() {
    const now = Date.now();
    for (const [id, sess] of sessions.entries()) {
      if (!sess || sess.expires_at_ms <= now) {
        sessions.delete(id);
      }
    }
  }

  function createSession(input = {}) {
    pruneExpiredSessions();
    const session = createByokSession(input);
    sessions.set(session.session_id, session);
    return session;
  }

  function getSession(sessionId) {
    pruneExpiredSessions();
    return sessions.get(sessionId) || null;
  }

  function listSessions() {
    pruneExpiredSessions();
    return Array.from(sessions.values()).map((s) => ({
      session_id: s.session_id,
      connect_code: s.connect_code,
      agent_label: s.agent_label,
      model_id: s.model_id,
      tier: s.tier,
      verified_official: false,
      cost_hud_allowed: false,
      watermark: s.watermark,
      ws_connected: Boolean(liveSockets.get(s.session_id)?.isOpen()),
      expires_at: s.expires_at,
    }));
  }

  function resolveTarget(handlerOrSession) {
    if (typeof handlerOrSession === 'string') {
      const live = liveSockets.get(handlerOrSession);
      if (live && live.isOpen()) return live;
      return null;
    }
    return handlerOrSession;
  }

  async function run3Packet(handlerOrSession = null, probeOpts = {}) {
    const target = resolveTarget(handlerOrSession);
    const result = await runThreePacketProbe(target, probeOpts);
    lastProbes.set(result.probe_id, { kind: '3packet', ...result });
    return result;
  }

  async function runK4(handlerOrSession = null, probeOpts = {}) {
    const target = resolveTarget(handlerOrSession);
    const result = await runMultiTableBadgeProbe(target, probeOpts);
    lastProbes.set(result.probe_id, { kind: 'k4', ...result });
    return result;
  }

  function attachUpgrade(server, upgradeOpts = {}) {
    const handle = attachWebSocketUpgrade(server, {
      ...opts,
      ...upgradeOpts,
      sessions,
      liveSockets,
    });
    detachCallbacks.push(handle.detach);
    return handle;
  }

  function close() {
    while (detachCallbacks.length > 0) {
      const detach = detachCallbacks.pop();
      try { detach(); } catch { /* ignore */ }
    }
    for (const conn of liveSockets.values()) {
      try { conn.close(1001, 'Gateway closed'); } catch { /* ignore */ }
    }
    liveSockets.clear();
  }

  return {
    wsPath: opts.wsPath || WS_PATH,
    sessions,
    liveSockets,
    lastProbes,
    createSession,
    getSession,
    listSessions,
    runThreePacketProbe: run3Packet,
    runMultiTableBadgeProbe: runK4,
    attachUpgrade,
    close,
  };
}
