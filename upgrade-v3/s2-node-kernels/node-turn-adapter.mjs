// Unified Node Turn Adapter wrapping all 9 real BotStudio engines.
// Zero external dependencies (Node ESM stdlib only).

import { randomBytes } from 'node:crypto';
import { getBatchAAdapters } from './adapters/batch-a.mjs';
import { getBatchBAdapters } from './adapters/batch-b.mjs';
import {
  SPECTATOR_SEAT,
  assertNoSecretKeys,
  projectForSeat as projectViewForSeat,
  redactPathLeaks,
  sanitizePublicSummary,
  validateViewerSeat,
} from './project-for-seat.mjs';
import { ReplayV2Recorder, computeSeedCommitment } from './replay-v2.mjs';

export const GAME_IDS = Object.freeze([
  'caravan',
  'rails',
  'tycoon',
  'lantern-watch',
  'sealed-bid',
  'doudizhu',
  'mahjong',
  'zuma',
  'tank-code-as-policy',
]);

const DEFAULT_OFFICIAL_MODELS = Object.freeze([
  'Qwen4-Max',
  'DeepSeek-V4.1-Flash',
  'Gemini-4-Neon',
  'GLM-5.4',
  'Qwen4-35B',
  'DeepSeek-V4-Pro',
  'Qwen3.8-Max',
  'Claude Sonnet 5.5',
  'Gemini-4-Hydrogen',
  'Claude Opus 5.5',
]);

const DEFAULT_HARNESSES = Object.freeze(['react', 'direct', 'cot', 'plan']);

let _registryCache = null;

function getRegistry() {
  if (_registryCache) return _registryCache;
  const batchA = getBatchAAdapters();
  const batchB = getBatchBAdapters();
  const merged = {};
  for (const id of GAME_IDS) {
    const adapter = batchA[id] || batchB[id];
    if (!adapter) {
      throw new Error(`Missing real adapter for gameId "${id}"`);
    }
    merged[id] = adapter;
  }
  _registryCache = merged;
  return merged;
}

function deepCloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function coerceSeed(rawSeed) {
  if (rawSeed === undefined || rawSeed === null || rawSeed === '') {
    return randomBytes(4).readUInt32BE(0) || 20261226;
  }
  const n = Number(rawSeed);
  if (Number.isSafeInteger(n) && n >= 0) return n >>> 0 || 1;
  if (Number.isFinite(n)) return (Math.abs(Math.floor(n)) >>> 0) || 1;
  // Deterministic string seed hash (FNV-1a 32-bit)
  const s = String(rawSeed);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) || 1;
}

function normalizeTelemetry(raw, done) {
  const clamp01 = (v, fb = 0) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return fb;
    return Math.min(1, Math.max(0, Number(v.toFixed(4))));
  };
  const clamp100 = (v, fb = 0) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return fb;
    return Math.min(100, Math.max(0, Number(v.toFixed(2))));
  };
  const t = raw && typeof raw === 'object' ? raw : {};
  return {
    danger_index: clamp01(t.danger_index, 0),
    progress_pct: clamp100(t.progress_pct, done ? 100 : 0),
    score_norm: clamp01(t.score_norm, 0),
    terminal_state: Boolean(t.terminal_state || done),
    win_prob: clamp01(t.win_prob, 0.5),
  };
}

function sanitizeLegalActions(actions) {
  if (!Array.isArray(actions)) return [];
  return actions.map((item, idx) => ({
    action: item?.action !== undefined ? deepCloneJson(item.action) : item?.id,
    id: typeof item?.id === 'string' ? redactPathLeaks(item.id) : `a${idx}`,
    kind: typeof item?.kind === 'string' ? redactPathLeaks(item.kind) : (item?.type || 'act'),
    label: typeof item?.label === 'string' ? redactPathLeaks(item.label) : String(item?.id ?? idx),
  }));
}

function buildDefaultActors(seats, customActors) {
  const bySeat = new Map();
  if (Array.isArray(customActors)) {
    for (const a of customActors) {
      if (a && typeof a.seat_id === 'string') {
        bySeat.set(a.seat_id, {
          harness: typeof a.harness === 'string' ? a.harness : 'react',
          kind: typeof a.kind === 'string' ? a.kind : 'llm',
          model_id: typeof a.model_id === 'string' ? redactPathLeaks(a.model_id) : DEFAULT_OFFICIAL_MODELS[0],
          seat_id: a.seat_id,
          verified_official: Boolean(a.verified_official ?? true),
        });
      }
    }
  }
  return seats.map((seatId, idx) => {
    if (bySeat.has(seatId)) return bySeat.get(seatId);
    return {
      harness: DEFAULT_HARNESSES[idx % DEFAULT_HARNESSES.length],
      kind: idx === 0 ? 'human_or_llm' : 'ai_baseline',
      model_id: DEFAULT_OFFICIAL_MODELS[idx % DEFAULT_OFFICIAL_MODELS.length],
      seat_id: seatId,
      verified_official: true,
    };
  });
}

function serializeActionLabel(action) {
  if (typeof action === 'string') return redactPathLeaks(action);
  if (action && typeof action === 'object') {
    if (typeof action.id === 'string') return redactPathLeaks(action.id);
    if (typeof action.type === 'string') {
      const rest = { ...action };
      delete rest.label;
      delete rest.labelEn;
      return redactPathLeaks(`${action.type}(${JSON.stringify(rest)})`);
    }
    return redactPathLeaks(JSON.stringify(action));
  }
  return String(action ?? '');
}

export function sanitizeActionForPublicLog(gameId, action, phaseBefore, eventType, eventLabel) {
  const rawStr = serializeActionLabel(action);
  const actionType = action && typeof action === 'object' ? String(action.type || '') : '';
  const lbl = typeof eventLabel === 'string' ? eventLabel : '';
  const phase = typeof phaseBefore === 'string' ? phaseBefore : '';

  if (gameId === 'sealed-bid') {
    const isBid = eventType === 'bid'
      || actionType === 'bid'
      || /^bid(?:_\d+|\b)/i.test(rawStr)
      || lbl.startsWith('出价');
    const isFavor = eventType === 'favor'
      || actionType === 'favor'
      || /\bfavor\b/i.test(rawStr);
    const inHiddenPhase = phase !== 'finished' && phase !== 'reveal' && phase !== 'resolved';
    if ((isBid || isFavor) && inHiddenPhase) {
      return 'bid_redacted';
    }
  }
  if (gameId === 'lantern-watch') {
    if (eventType === 'deploy' || phase === 'deploy' || /^d\d+$/.test(rawStr) || actionType === 'deploy') {
      return 'deploy(sealed)';
    }
    if (eventType === 'storm' || phase === 'storm' || /^s\d+$/.test(rawStr) || actionType === 'storm') {
      return 'action_hidden';
    }
  }
  if (gameId === 'caravan') {
    if (eventType === 'contract' || actionType === 'contract' || /\bcontract\b/i.test(rawStr) || lbl.includes('密契')) {
      return 'action_hidden';
    }
  }
  if (gameId === 'rails') {
    if (eventType === 'keep' || phase === 'draft' || phase === 'keep' || actionType === 'keep') {
      return 'keep(sealed)';
    }
  }
  if (gameId === 'mahjong') {
    if (lbl.includes('暗杠') || actionType === 'concealed-kong' || rawStr.includes('concealed-kong')) {
      return 'concealed-kong(sealed)';
    }
  }
  if (gameId === 'tank-code-as-policy') {
    if (phase !== 'finished' && phase !== 'resolved' && eventType !== 'batch_resolved') {
      return 'action_hidden';
    }
  }
  return rawStr;
}

function isSealedActionLabel(label) {
  return typeof label === 'string' && (
    label.endsWith('(sealed)')
    || label === 'bid_redacted'
    || label === 'action_hidden'
    || label.endsWith('_redacted')
  );
}

export function listGameManifests() {
  const registry = getRegistry();
  return GAME_IDS.map((id) => deepCloneJson(registry[id].manifest));
}

export function getGameManifest(gameId) {
  if (typeof gameId !== 'string' || !GAME_IDS.includes(gameId)) return null;
  const registry = getRegistry();
  return deepCloneJson(registry[gameId].manifest);
}

export function createNodeTurnAdapter(gameId) {
  if (typeof gameId !== 'string' || !GAME_IDS.includes(gameId)) {
    const err = new Error(`Unknown gameId "${String(gameId)}"`);
    err.code = 'UNKNOWN_GAME';
    throw err;
  }

  const registry = getRegistry();
  const baseAdapter = registry[gameId];
  const manifest = deepCloneJson(baseAdapter.manifest);
  const ruleSemver = manifest.rule_semver || '1.0.0';
  const quantumTicks = Number(manifest.decision_quantum_ticks || 12);

  let _session = null;
  let _seedInternal = null;
  let _seedCommitment = null;
  let _matchId = null;
  let _recorder = null;
  let _actors = [];
  let _defaultViewerSeat = 'S0';
  let _initialized = false;

  function requireSession() {
    if (!_initialized || !_session) {
      const err = new Error(`Adapter for "${gameId}" has not been initialized`);
      err.code = 'ADAPTER_NOT_INITIALIZED';
      throw err;
    }
    return _session;
  }

  function resolveSeat(seatId) {
    const s = requireSession();
    if (typeof seatId === 'string' && s.seats.includes(seatId)) return seatId;
    const active = s.getActiveSeats();
    if (active.length > 0 && s.seats.includes(active[0])) return active[0];
    return s.seats[0] || 'S0';
  }

  function getProjectedView(seatId, opts = {}) {
    const s = requireSession();
    const resolved = seatId === undefined || seatId === null
      ? _defaultViewerSeat
      : validateViewerSeat(s.seats, seatId);
    return projectViewForSeat(gameId, s, resolved, opts);
  }

  function getSafeTelemetry(seatId) {
    const s = requireSession();
    if (seatId === SPECTATOR_SEAT) {
      const scores = typeof s.getSeatScores === 'function' ? s.getSeatScores() : {};
      const scoreVals = Object.values(scores).filter((v) => typeof v === 'number' && Number.isFinite(v));
      const maxScore = scoreVals.length ? Math.max(...scoreVals) : 0;
      let progressPct = s.done ? 100 : 0;
      if (!s.done && typeof s.getTelemetryPulse === 'function' && s.seats.length > 0) {
        const p = s.getTelemetryPulse(s.seats[0]);
        if (p && typeof p.progress_pct === 'number' && Number.isFinite(p.progress_pct)) {
          progressPct = p.progress_pct;
        }
      }
      const seatCount = Math.max(1, s.seats.length);
      const winners = typeof s.getWinners === 'function' ? s.getWinners() : [];
      return normalizeTelemetry({
        danger_index: 0,
        progress_pct: progressPct,
        score_norm: maxScore > 0 ? Math.min(1, maxScore / Math.max(20, maxScore)) : 0,
        terminal_state: Boolean(s.done),
        win_prob: s.done ? (winners.length > 0 ? winners.length / seatCount : 0) : (1 / seatCount),
      }, Boolean(s.done));
    }
    const target = seatId === undefined || seatId === null
      ? resolveSeat()
      : validateViewerSeat(s.seats, seatId);
    const pulse = typeof s.getTelemetryPulse === 'function' ? s.getTelemetryPulse(target) : {};
    return normalizeTelemetry(pulse, Boolean(s.done));
  }

  function getSafeLegalActions(seatId) {
    const s = requireSession();
    if (s.done) return [];
    if (seatId === SPECTATOR_SEAT) return [];
    const target = seatId === undefined || seatId === null
      ? resolveSeat()
      : validateViewerSeat(s.seats, seatId);
    const active = s.getActiveSeats();
    if (active.length > 0 && !active.includes(target)) return [];
    return sanitizeLegalActions(s.getLegalActions(target));
  }

  function getSafeSummary() {
    const s = requireSession();
    return sanitizePublicSummary(gameId, s.getSummary());
  }

function isSealedAction(gameId, action, phaseBefore, eventType, eventLabel) {
  return isSealedActionLabel(sanitizeActionForPublicLog(gameId, action, phaseBefore, eventType, eventLabel));
}

function recordEventHelper({ recorder, gameId, seatId, action, phaseBefore, eventType, eventLabel, obsForSeat, telemetry, meta = {}, tickValue, revealKey = null }) {
  if (!recorder) return null;
  const safeObs = obsForSeat?.obs_hash_source || obsForSeat;
  const rawActionLabel = serializeActionLabel(action);
  const publicAction = sanitizeActionForPublicLog(gameId, action, phaseBefore, eventType, eventLabel);
  const sealed = isSealedActionLabel(publicAction);
  const thought = typeof meta.thoughtSummary === 'string'
    ? redactPathLeaks(meta.thoughtSummary).slice(0, 240)
    : '';
  const safeThought = sealed && meta.mode === 'ai'
    ? `基准策略为 ${seatId} 执行私密动作 ${publicAction}`
    : (sealed ? '' : thought);
  const revealPolicy = sealed && revealKey
    ? {
        revealKey,
        revealedAction: rawActionLabel,
        revealedThought: meta.mode === 'ai'
          ? `基准策略为 ${seatId} 选择 ${rawActionLabel}`
          : '',
      }
    : null;
  const tokens = meta.tokens && typeof meta.tokens === 'object'
    ? {
        in: Math.max(0, Math.floor(Number(meta.tokens.in) || 0)),
        out: Math.max(0, Math.floor(Number(meta.tokens.out) || 0)),
      }
    : { in: 0, out: 0 };
  return recorder.recordEvent({
    action: publicAction,
    obs: safeObs,
    revealPolicy,
    seatId,
    tVirtualMs: Math.round((tickValue / 60) * 1000),
    tWallMs: Date.now(),
    telemetry,
    thoughtSummary: safeThought,
    tick: tickValue,
    tokens,
  });
}

  return {
    gameId,
    manifest,

    init(seed, opts = {}) {
      const coerced = coerceSeed(seed);
      const sessionOpts = {};
      if (Array.isArray(opts.seats) && opts.seats.length > 0) {
        sessionOpts.seats = [...opts.seats];
      }
      if (opts.seatCount !== undefined && opts.seatCount !== null) {
        const min = Number(manifest.min_seats || 1);
        const max = Number(manifest.max_seats || 10);
        const parsed = Math.floor(Number(opts.seatCount));
        if (Number.isFinite(parsed)) {
          sessionOpts.seatCount = Math.min(max, Math.max(min, parsed));
        }
      }
      if (opts.dealer !== undefined) sessionOpts.dealer = opts.dealer;

      _session = baseAdapter.createSession(coerced, sessionOpts);
      _seedInternal = coerced;
      _seedCommitment = computeSeedCommitment(coerced, gameId, ruleSemver);
      _matchId = typeof opts.matchId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(opts.matchId)
        ? opts.matchId
        : `mch_${gameId}_r${randomBytes(6).toString('hex')}`;
      _defaultViewerSeat = opts.viewerSeat !== undefined && opts.viewerSeat !== null
        ? validateViewerSeat(_session.seats, opts.viewerSeat)
        : (_session.seats[0] || 'S0');
      _actors = buildDefaultActors(_session.seats, opts.actors);
      _recorder = new ReplayV2Recorder({
        actors: _actors,
        gameId,
        matchId: _matchId,
        maxBytes: Number(opts.maxReplayBytes) > 0 ? Number(opts.maxReplayBytes) : 2 * 1024 * 1024,
        maxEvents: Number(opts.maxReplayEvents) > 0 ? Number(opts.maxReplayEvents) : 600,
        obsTier: typeof opts.obsTier === 'string' ? opts.obsTier : 'tier0_official',
        quantumTicks,
        replayCaptureMode: manifest.replay_capture_mode || 'deterministic_resim',
        ruleSemver,
        sealed: Boolean(manifest.hidden_info),
        seed: _seedInternal,
      });
      _initialized = true;

      const view = getProjectedView(_defaultViewerSeat, { revealOnDone: opts.revealOnDone });
      const activeSeats = _session.getActiveSeats();
      const telemetry = getSafeTelemetry(_defaultViewerSeat);

      return {
        activeSeats: [...activeSeats],
        done: Boolean(_session.done),
        gameId,
        legalActions: getSafeLegalActions(_defaultViewerSeat),
        matchId: _matchId,
        ok: true,
        ruleSemver,
        seats: [..._session.seats],
        seedCommitment: _seedCommitment,
        stepIndex: Number(_session.stepIndex || 0),
        summary: getSafeSummary(),
        telemetry,
        tick: Number(_session.tick || 0),
        view,
      };
    },

    step(seatId, action, meta = {}) {
      const s = requireSession();
      const viewerSeat = meta.viewerSeat !== undefined && meta.viewerSeat !== null
        ? validateViewerSeat(s.seats, meta.viewerSeat)
        : _defaultViewerSeat;

      if (s.done) {
        return {
          activeSeats: [],
          appliedAction: null,
          code: 'MATCH_FINISHED',
          done: true,
          error: '对局已结束',
          events: [],
          legalActions: [],
          ok: false,
          stepIndex: Number(s.stepIndex || 0),
          summary: getSafeSummary(),
          telemetry: getSafeTelemetry(viewerSeat),
          tick: Number(s.tick || 0),
          view: getProjectedView(viewerSeat, { revealOnDone: meta.revealOnDone }),
        };
      }

      const activeBefore = s.getActiveSeats();
      const actingSeat = seatId !== undefined && seatId !== null && seatId !== ''
        ? String(seatId)
        : (activeBefore[0] || s.seats[0]);

      if (!s.seats.includes(actingSeat)) {
        return {
          activeSeats: [...activeBefore],
          appliedAction: null,
          code: 'INVALID_SEAT',
          done: Boolean(s.done),
          error: 'INVALID_SEAT',
          message: `未知席位: ${redactPathLeaks(actingSeat)}`,
          events: [],
          legalActions: getSafeLegalActions(viewerSeat),
          ok: false,
          stepIndex: Number(s.stepIndex || 0),
          summary: getSafeSummary(),
          telemetry: getSafeTelemetry(viewerSeat),
          tick: Number(s.tick || 0),
          view: getProjectedView(viewerSeat, { revealOnDone: meta.revealOnDone }),
        };
      }

      if (activeBefore.length > 0 && !activeBefore.includes(actingSeat)) {
        return {
          activeSeats: [...activeBefore],
          appliedAction: null,
          code: 'NOT_SEAT_TURN',
          done: Boolean(s.done),
          error: `当前行动席位为 ${activeBefore.join(', ')}，并非 ${actingSeat}`,
          events: [],
          legalActions: getSafeLegalActions(viewerSeat),
          ok: false,
          stepIndex: Number(s.stepIndex || 0),
          summary: getSafeSummary(),
          telemetry: getSafeTelemetry(viewerSeat),
          tick: Number(s.tick || 0),
          view: getProjectedView(viewerSeat, { revealOnDone: meta.revealOnDone }),
        };
      }

      // Compute acting seat sanitized view BEFORE step for causal obs_hash
      const obsBefore = getProjectedView(actingSeat, { revealOnDone: false });
      const phaseBefore = obsBefore.phase;
      const lotBefore = gameId === 'sealed-bid' ? Number(s.state?.lotIndex ?? 0) : null;
      const roundBefore = Number(s.state?.round ?? obsBefore.round ?? 1);

      let result;
      try {
        result = s.step(actingSeat, action);
      } catch (err) {
        return {
          activeSeats: [...s.getActiveSeats()],
          appliedAction: null,
          code: err?.code || 'ILLEGAL_ACTION',
          done: Boolean(s.done),
          error: redactPathLeaks(err?.message || '动作执行失败'),
          events: [],
          legalActions: getSafeLegalActions(viewerSeat),
          ok: false,
          stepIndex: Number(s.stepIndex || 0),
          summary: getSafeSummary(),
          telemetry: getSafeTelemetry(viewerSeat),
          tick: Number(s.tick || 0),
          view: getProjectedView(viewerSeat, { revealOnDone: meta.revealOnDone }),
        };
      }

      if (!result || !result.ok) {
        return {
          activeSeats: [...s.getActiveSeats()],
          appliedAction: null,
          code: 'ILLEGAL_ACTION',
          done: Boolean(s.done),
          error: redactPathLeaks(result?.error || '动作不合法'),
          events: [],
          legalActions: getSafeLegalActions(viewerSeat),
          ok: false,
          stepIndex: Number(s.stepIndex || 0),
          summary: getSafeSummary(),
          telemetry: getSafeTelemetry(viewerSeat),
          tick: Number(s.tick || 0),
          view: getProjectedView(viewerSeat, { revealOnDone: meta.revealOnDone }),
        };
      }

      const tickNow = Number(s.tick || 0);
      const primaryEvent = Array.isArray(result.events) && result.events[0] ? result.events[0] : {};
      const stepTelemetry = getSafeTelemetry(actingSeat);

      let revealKey = null;
      if (gameId === 'sealed-bid') {
        revealKey = `sealed-bid:lot:${lotBefore}`;
      } else if (gameId === 'lantern-watch' && (primaryEvent.type === 'storm' || phaseBefore === 'storm')) {
        revealKey = `lantern-watch:storm:${roundBefore}`;
      } else if (gameId === 'caravan' && primaryEvent.type === 'contract') {
        revealKey = 'caravan:match_done';
      } else if (gameId === 'tank-code-as-policy') {
        revealKey = `tank:round:${roundBefore}`;
      }

      const recorded = recordEventHelper({
        action: result.appliedAction ?? action,
        eventLabel: primaryEvent.label,
        eventType: primaryEvent.type,
        gameId,
        meta,
        obsForSeat: obsBefore,
        phaseBefore,
        recorder: _recorder,
        revealKey,
        seatId: actingSeat,
        telemetry: stepTelemetry,
        tickValue: tickNow,
      });

      // Reveal deferred redacted actions ONLY once their round/lot/match has resolved!
      let roundResolvedNow = false;
      if (gameId === 'sealed-bid' && (Boolean(s.done) || Number(s.state?.lotIndex ?? 0) > lotBefore)) {
        _recorder.revealByKey(`sealed-bid:lot:${lotBefore}`);
        roundResolvedNow = true;
      } else if (
        gameId === 'lantern-watch'
        && (primaryEvent.type === 'storm' || phaseBefore === 'storm')
        && (Boolean(s.done) || Number(s.state?.round ?? 1) > roundBefore || Number(s.state?.lastRound?.round ?? -1) === roundBefore)
      ) {
        _recorder.revealByKey(`lantern-watch:storm:${roundBefore}`);
        roundResolvedNow = true;
      } else if (gameId === 'caravan' && Boolean(s.done)) {
        _recorder.revealByKey('caravan:match_done');
        roundResolvedNow = true;
      } else if (gameId === 'tank-code-as-policy' && (Boolean(primaryEvent.batchResolved) || Boolean(s.done))) {
        _recorder.revealByKey(`tank:round:${roundBefore}`);
        roundResolvedNow = true;
      }

      const view = getProjectedView(viewerSeat, { revealOnDone: meta.revealOnDone });
      const activeAfter = s.getActiveSeats();
      const safeEvents = Array.isArray(result.events)
        ? result.events.map((ev) => deepCloneJson(JSON.parse(JSON.stringify(ev, (_, v) => (typeof v === 'string' ? redactPathLeaks(v) : v)))))
        : [];
      const sanitizedPublicAction = sanitizeActionForPublicLog(gameId, result.appliedAction ?? action, phaseBefore, primaryEvent.type, primaryEvent.label);
      const sealedStep = isSealedActionLabel(sanitizedPublicAction) && !roundResolvedNow;
      const safeAppliedAction = sealedStep && viewerSeat !== actingSeat
        ? sanitizedPublicAction
        : (result.appliedAction !== undefined ? deepCloneJson(result.appliedAction) : null);
      assertNoSecretKeys(view);

      return {
        activeSeats: [...activeAfter],
        appliedAction: safeAppliedAction,
        done: Boolean(s.done),
        events: safeEvents,
        legalActions: getSafeLegalActions(viewerSeat),
        obsHash: recorded?.obs_hash || null,
        ok: true,
        stepIndex: Number(s.stepIndex || 0),
        summary: getSafeSummary(),
        telemetry: getSafeTelemetry(viewerSeat),
        tick: tickNow,
        view,
      };
    },

    stepAi(seatId, meta = {}) {
      const s = requireSession();
      if (s.done) {
        return this.step(seatId, null, meta);
      }
      const active = s.getActiveSeats();
      const targetSeat = seatId && active.includes(seatId) ? seatId : (active[0] || s.seats[0]);
      const chosen = s.chooseDefaultAction(targetSeat);
      if (chosen === null || chosen === undefined) {
        const viewerSeat = meta.viewerSeat !== undefined && meta.viewerSeat !== null
          ? validateViewerSeat(s.seats, meta.viewerSeat)
          : _defaultViewerSeat;
        return {
          activeSeats: [...active],
          appliedAction: null,
          code: 'NO_LEGAL_ACTION',
          done: Boolean(s.done),
          error: '当前无可执行的默认动作',
          events: [],
          legalActions: [],
          ok: false,
          stepIndex: Number(s.stepIndex || 0),
          summary: getSafeSummary(),
          telemetry: getSafeTelemetry(viewerSeat),
          tick: Number(s.tick || 0),
          view: getProjectedView(viewerSeat, { revealOnDone: meta.revealOnDone }),
        };
      }
      const currentPhase = _session.getSummary()?.phase || '';
      const aiActionLabel = sanitizeActionForPublicLog(gameId, chosen, currentPhase, '', '');
      const aiThought = typeof meta.thoughtSummary === 'string' && meta.thoughtSummary.trim()
        ? meta.thoughtSummary
        : `基准策略为 ${targetSeat} 选择 ${aiActionLabel}`;
      return this.step(targetSeat, chosen, { ...meta, mode: meta.mode || 'ai', thoughtSummary: aiThought });
    },

    getLegalActions(seatId) {
      return getSafeLegalActions(seatId);
    },

    projectForSeat(seatId, opts = {}) {
      return getProjectedView(seatId, opts);
    },

    getTelemetryPulse(seatId) {
      return getSafeTelemetry(seatId);
    },

    exportReplayV2(opts = {}) {
      requireSession();
      const includeSeed = opts.includeSeed !== undefined
        ? Boolean(opts.includeSeed)
        : !manifest.hidden_info;
      return _recorder.toJsonl({ includeSeed });
    },

    getReplayTail(count = 10) {
      requireSession();
      const events = typeof _recorder.getEvents === 'function' ? _recorder.getEvents() : [];
      const n = Math.min(50, Math.max(0, Math.floor(Number(count) || 10)));
      return events.slice(-n);
    },

    getReplayEventCount() {
      if (!_recorder) return 0;
      if (typeof _recorder.getEventCount === 'function') return _recorder.getEventCount();
      if (typeof _recorder.getEvents === 'function') return _recorder.getEvents().length;
      return 0;
    },

    getSummary() {
      return getSafeSummary();
    },

    getMetaInfo() {
      requireSession();
      return {
        activeSeats: [..._session.getActiveSeats()],
        defaultViewerSeat: _defaultViewerSeat,
        done: Boolean(_session.done),
        gameId,
        matchId: _matchId,
        ruleSemver,
        seats: [..._session.seats],
        seedCommitment: _seedCommitment,
        stepIndex: Number(_session.stepIndex || 0),
        tick: Number(_session.tick || 0),
      };
    },

    estimateBytes() {
      if (!_session) return 0;
      let stateBytes = 0;
      try {
        stateBytes = Buffer.byteLength(JSON.stringify(_session.state ?? {}), 'utf8');
      } catch {
        stateBytes = 0;
      }
      const replayBytes = _recorder && typeof _recorder.estimateBytes === 'function'
        ? Number(_recorder.estimateBytes() || 0)
        : 0;
      return stateBytes + replayBytes;
    },

    trimReplayToFit(maxBytes) {
      if (!_recorder) return false;
      const stateBytes = _session
        ? Buffer.byteLength(JSON.stringify(_session.state ?? {}), 'utf8')
        : 0;
      const targetReplayBytes = Math.max(4096, Math.floor(maxBytes - stateBytes - 4096));
      if (typeof _recorder.trimToBytes === 'function') {
        const before = _recorder.estimateBytes();
        _recorder.trimToBytes(targetReplayBytes);
        return _recorder.estimateBytes() < before;
      }
      return false;
    },

    // INTERNAL test helper ONLY — NEVER expose via HTTP routes!
    getHiddenSecrets(seatId) {
      const s = requireSession();
      if (typeof s.getHiddenSecrets !== 'function') return [];
      return s.getHiddenSecrets(resolveSeat(seatId));
    },
  };
}
