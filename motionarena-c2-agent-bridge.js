/**
 * MotionArena Universal Construct 2 -> Standard Agent Protocol Bridge (`universal.v2.1` / `c2_compat_version: "v2.1"`)
 * Protocol: `motionarena.obs.v8` | Telemetry Schema: `motionarena.match_replay.v2`
 *
 * Backward-compatible upgrade of the legacy Construct 2 bridge (`construct2.v1`) adding full
 * `universal.v2.1` contract parity with zero per-game source rewrites:
 *   - Version tags: `bridge_version: "universal.v2.1"`, `c2_compat_version: "v2.1"`
 *   - LockstepClock: pause / resume / freeze / setLockstep / wait / stepFrames / getClock / getDriftMs
 *     (0ms wall-clock drift via rAF, setTimeout, setInterval, performance.now, Date.now interception)
 *   - Deterministic PRNG seed override: mulberry32 (`setSeed`, `?seed=`, `window.__MA_SEED__`, `data-seed`,
 *     optional `crypto.getRandomValues` override when `?agent=1` or `opts.crypto`)
 *   - AssetsPreloadBarrier: tracks Image, Audio, fetch, XHR, script, and C2 loading progress (`waitForAssetsReady`)
 *   - Unified 8-Tool Action Injector: click_norm, click_object, drag_norm, press_key, hold_keys, run_macro,
 *     restart_game, wait_ticks
 *   - Iso-APM defaults: `decision_quantum_ticks = 12` (200ms @ 60Hz, APM <= 5/s), `max_decision_steps = 180`
 *   - Telemetry Pulse emitter (NO OCR!): `getTelemetryPulse()` / `emitTelemetryPulse()` with canonical
 *     4-tuple `{ score_norm, progress_pct, danger_index, terminal_state }` + optional `win_prob`
 *   - Closure-C2 fallback: graceful duck-typed binding when Google Closure Compiler mangles
 *     `cr_getC2Runtime` or runtime properties (`running_layout`, `all_global_vars`, `types_by_index`,
 *     `layouts_by_index`, `doChangeLayout`)
 */
(function (root) {
  'use strict';
  if (!root || root.__MA_C2_BRIDGE_V21_LOADED__) return;
  root.__MA_C2_BRIDGE_V21_LOADED__ = true;

  const BRIDGE_VERSION = 'universal.v2.1';
  const C2_COMPAT_VERSION = 'v2.1';
  const SEMVER = '2.1.0';
  const PROTOCOL = 'motionarena.obs.v8';
  const TELEMETRY_SCHEMA = 'motionarena.match_replay.v2';
  const ALLOWED_SCORE_MODES = new Set([
    'deterministic_js',
    'deterministic_dom',
    'node_authoritative',
    'blind_entertainment'
  ]);

  const doc = root.document || null;
  const currentScript = doc ? doc.currentScript : null;
  const ds = (currentScript && currentScript.dataset) || {};
  const locSearch = (root.location && root.location.search) || '';
  const params = new URLSearchParams(locSearch);
  const manifest = (root.__MA_MANIFEST__ && typeof root.__MA_MANIFEST__ === 'object') ? root.__MA_MANIFEST__ : {};

  let isInIframe = false;
  try { isInIframe = Boolean(root.parent && root.parent !== root); } catch (_) { isInIframe = false; }

  const GAME_ID = ds.gameId || params.get('game') || manifest.game_id || '';
  const AGENT_MODE = params.get('agent') === '1' || isInIframe;
  const MUTED = params.get('muted') === '1' || params.get('agent') === '1';
  const AUTO_LOCKSTEP = params.get('lockstep') === '1';
  root.__MOTIONARENA_AGENT_MODE__ = AGENT_MODE;
  root.__MOTIONARENA_MUTED__ = MUTED;

  function parsePositiveInt(val, fallback, minVal, maxVal) {
    if (val === undefined || val === null || val === '') return fallback;
    const n = parseInt(String(val), 10);
    if (!Number.isFinite(n) || n < minVal) return fallback;
    return maxVal ? Math.min(maxVal, n) : n;
  }

  // Iso-APM Lockstep quantum defaults
  const quantumConfig = {
    decision_quantum_ticks: parsePositiveInt(
      params.get('decision_quantum_ticks') ?? params.get('quantum') ?? ds.quantumTicks ?? manifest.decision_quantum_ticks,
      12,
      1,
      600
    ),
    max_decision_steps: parsePositiveInt(
      params.get('max_decision_steps') ?? params.get('max_steps') ?? ds.maxDecisionSteps ?? manifest.max_decision_steps,
      180,
      1,
      10000
    )
  };

  // Prevent headless/iframe fullscreen permission rejections when Construct 2 buttons call requestFullscreen
  if (AGENT_MODE && root.Element && root.Element.prototype) {
    try {
      const noopPromise = () => Promise.resolve();
      if (root.Element.prototype.requestFullscreen) root.Element.prototype.requestFullscreen = noopPromise;
      if (root.Element.prototype.webkitRequestFullscreen) root.Element.prototype.webkitRequestFullscreen = noopPromise;
      if (root.screen && root.screen.orientation && root.screen.orientation.lock) {
        root.screen.orientation.lock = noopPromise;
      }
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // 1. Capture Native Timing & Random Primitives BEFORE Any Game Script Runs
  // ---------------------------------------------------------------------------
  const perfObj = root.performance || { now: () => Date.now() };
  const Native = root.__MA_NATIVE_TIMERS__ || {
    rAF: typeof root.requestAnimationFrame === 'function'
      ? root.requestAnimationFrame.bind(root)
      : (cb) => root.setTimeout(() => cb(perfObj.now()), 16),
    cAF: typeof root.cancelAnimationFrame === 'function'
      ? root.cancelAnimationFrame.bind(root)
      : (id) => root.clearTimeout(id),
    perfNow: perfObj.now.bind(perfObj),
    dateNow: Date.now.bind(Date),
    OrigDate: root.Date || Date,
    setTimeout: root.setTimeout.bind(root),
    clearTimeout: root.clearTimeout.bind(root),
    setInterval: root.setInterval.bind(root),
    clearInterval: root.clearInterval.bind(root),
    mathRandom: Math.random.bind(Math),
    fetch: typeof root.fetch === 'function' ? root.fetch.bind(root) : null,
    cryptoGetRandomValues: (root.crypto && typeof root.crypto.getRandomValues === 'function')
      ? root.crypto.getRandomValues.bind(root.crypto)
      : null
  };
  root.__MA_NATIVE_TIMERS__ = Native;

  // ---------------------------------------------------------------------------
  // 2. Deterministic PRNG Override (mulberry32 + optional crypto.getRandomValues)
  // ---------------------------------------------------------------------------
  function hashSeedToUint32(rawSeed) {
    if (typeof rawSeed === 'number' && Number.isFinite(rawSeed)) {
      return rawSeed >>> 0;
    }
    const s = String(rawSeed);
    if (/^-?\d+$/.test(s.trim())) {
      return parseInt(s.trim(), 10) >>> 0;
    }
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  function createMulberry32(seedInt) {
    let state = seedInt >>> 0;
    return function next() {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const prng = {
    seeded: false,
    seed: null,
    seed_int: null,
    seed_source: 'none',
    calls: 0,
    crypto_deterministic: false,
    crypto_calls: 0,
    nextFloat: null,
    nextCryptoFloat: null
  };

  function installPrngOverrides() {
    Math.random = function () {
      if (!prng.seeded || !prng.nextFloat) return Native.mathRandom();
      prng.calls += 1;
      return prng.nextFloat();
    };
    if (root.crypto && Native.cryptoGetRandomValues) {
      const wrappedGetRandomValues = function (typedArray) {
        if (!prng.seeded || !prng.crypto_deterministic || !prng.nextCryptoFloat) {
          return Native.cryptoGetRandomValues(typedArray);
        }
        if (!typedArray || typeof typedArray.length !== 'number' || !ArrayBuffer.isView(typedArray)) {
          throw new TypeError("Failed to execute 'getRandomValues' on 'Crypto': parameter 1 is not of type 'ArrayBufferView'.");
        }
        prng.crypto_calls += 1;
        const view = new Uint8Array(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
        for (let i = 0; i < view.length; i++) {
          view[i] = Math.floor(prng.nextCryptoFloat() * 256) & 0xff;
        }
        return typedArray;
      };
      try {
        root.crypto.getRandomValues = wrappedGetRandomValues;
      } catch (_) {
        try {
          Object.defineProperty(root.crypto, 'getRandomValues', {
            configurable: true,
            value: wrappedGetRandomValues
          });
        } catch (__) {}
      }
    }
  }

  function setSeed(rawSeed, opts = {}) {
    if (rawSeed === null || rawSeed === undefined || rawSeed === '') {
      throw new TypeError('setSeed requires a non-empty number or string seed');
    }
    const seedInt = hashSeedToUint32(rawSeed);
    prng.seeded = true;
    prng.seed = typeof rawSeed === 'number' && Number.isFinite(rawSeed) ? rawSeed : seedInt;
    prng.seed_int = seedInt;
    prng.seed_source = opts.source || 'api';
    prng.calls = 0;
    prng.crypto_calls = 0;
    prng.nextFloat = createMulberry32(seedInt);
    prng.nextCryptoFloat = createMulberry32((seedInt ^ 0x9e3779b9) >>> 0);
    const wantCrypto = typeof opts.crypto === 'boolean'
      ? opts.crypto
      : (AGENT_MODE || params.get('det_crypto') === '1');
    prng.crypto_deterministic = Boolean(wantCrypto && Native.cryptoGetRandomValues);
    root.__MA_SEED__ = prng.seed;
    return getSeedState();
  }

  function restoreRandom() {
    prng.seeded = false;
    prng.seed = null;
    prng.seed_int = null;
    prng.seed_source = 'none';
    prng.crypto_deterministic = false;
    prng.nextFloat = null;
    prng.nextCryptoFloat = null;
    Math.random = Native.mathRandom;
    return getSeedState();
  }

  function getSeedState() {
    return {
      seeded: prng.seeded,
      seed: prng.seed,
      seed_int: prng.seed_int,
      seed_source: prng.seed_source,
      calls: prng.calls,
      crypto_deterministic: prng.crypto_deterministic,
      crypto_calls: prng.crypto_calls,
      algorithm: 'mulberry32'
    };
  }

  installPrngOverrides();
  if (params.has('seed') && params.get('seed') !== '') {
    setSeed(params.get('seed'), { source: 'query' });
  } else if (root.__MA_SEED__ !== undefined && root.__MA_SEED__ !== null && root.__MA_SEED__ !== '') {
    setSeed(root.__MA_SEED__, { source: 'global' });
  } else if (ds.seed !== undefined && ds.seed !== '') {
    setSeed(ds.seed, { source: 'dataset' });
  } else if (AGENT_MODE) {
    setSeed(20261226, { source: 'agent_default' });
  }

  // ---------------------------------------------------------------------------
  // 3. Zero-Drift LockstepClock (Coherent Virtual Time Engine)
  // ---------------------------------------------------------------------------
  const initPerf = Native.perfNow();
  const clock = {
    enabled: false,
    paused: false,
    fps: 60,
    frameDtMs: 1000 / 60,
    virtualMs: initPerf,
    pausedAtVirtualMs: initPerf,
    pausedAtWallMs: initPerf,
    lastPauseDriftMs: 0,
    maxDriftMs: 0,
    epochOffset: Native.dateNow() - initPerf,
    frameCount: 0,
    nextRafId: 1,
    nextTimerId: 1,
    rafQueue: new Map(),
    timerQueue: new Map(),
    trackedAudioContexts: []
  };

  function syncWallToVirtual() {
    const p = Native.perfNow();
    clock.virtualMs = p;
    clock.pausedAtVirtualMs = p;
    clock.pausedAtWallMs = p;
    clock.epochOffset = Native.dateNow() - p;
  }

  function markPausedSnapshot() {
    clock.pausedAtVirtualMs = clock.virtualMs;
    clock.pausedAtWallMs = Native.perfNow();
  }

  function getDriftMs() {
    if (!clock.enabled || !clock.paused) return +clock.lastPauseDriftMs.toFixed(4);
    const drift = Math.abs(clock.virtualMs - clock.pausedAtVirtualMs);
    if (drift > clock.maxDriftMs) clock.maxDriftMs = drift;
    clock.lastPauseDriftMs = drift;
    return +drift.toFixed(4);
  }

  function setCssAndAudioPaused(pause) {
    try {
      if (doc && typeof doc.getAnimations === 'function') {
        for (const anim of doc.getAnimations()) {
          try { if (pause) anim.pause(); else anim.play(); } catch (_) {}
        }
      }
    } catch (_) {}
    for (const ctx of clock.trackedAudioContexts) {
      try {
        if (pause && ctx.state === 'running') ctx.suspend().catch(() => {});
        else if (!pause && !root.__MOTIONARENA_MUTED__ && ctx.state === 'suspended') ctx.resume().catch(() => {});
      } catch (_) {}
    }
  }

  function drainVirtualTimers(nowMs, maxCallbacks) {
    let executed = 0;
    while (executed < maxCallbacks) {
      let pickedId = null;
      let pickedEntry = null;
      for (const [id, entry] of clock.timerQueue.entries()) {
        if (entry.dueMs <= nowMs) {
          if (!pickedEntry || entry.dueMs < pickedEntry.dueMs) {
            pickedId = id;
            pickedEntry = entry;
          }
        }
      }
      if (!pickedEntry) break;
      if (pickedEntry.intervalMs !== null) {
        pickedEntry.dueMs = nowMs + Math.max(clock.frameDtMs, pickedEntry.intervalMs);
      } else {
        clock.timerQueue.delete(pickedId);
      }
      executed++;
      try {
        if (typeof pickedEntry.fn === 'function') {
          pickedEntry.fn.apply(root, pickedEntry.args);
        }
      } catch (_) {}
    }
  }

  function enableLockstep(pauseImmediately) {
    if (!clock.enabled) {
      syncWallToVirtual();
      clock.enabled = true;
    }
    clock.paused = Boolean(pauseImmediately);
    if (clock.paused) markPausedSnapshot();
    setCssAndAudioPaused(clock.paused);
    return getLockstepState();
  }

  function disableLockstep() {
    if (!clock.enabled) return getLockstepState();
    if (clock.paused) getDriftMs();
    clock.enabled = false;
    clock.paused = false;
    setCssAndAudioPaused(false);
    const pendingRafs = Array.from(clock.rafQueue.values());
    clock.rafQueue.clear();
    for (const cb of pendingRafs) {
      Native.rAF(cb);
    }
    const nowV = clock.virtualMs;
    const pendingTimers = Array.from(clock.timerQueue.values());
    clock.timerQueue.clear();
    for (const entry of pendingTimers) {
      const rem = Math.max(0, entry.dueMs - nowV);
      if (entry.intervalMs !== null) {
        Native.setInterval(entry.fn, Math.max(4, entry.intervalMs), ...entry.args);
      } else {
        Native.setTimeout(entry.fn, rem, ...entry.args);
      }
    }
    return getLockstepState();
  }

  async function stepFrames(n, onEachFrame) {
    const steps = Math.max(1, Math.min(240, Number(n) || 1));
    if (!clock.enabled) {
      for (let f = 0; f < steps; f++) {
        if (typeof onEachFrame === 'function') onEachFrame(f);
        await new Promise((resolve) => Native.rAF(resolve));
        clock.frameCount += 1;
      }
      return getLockstepState();
    }
    clock.paused = false;
    setCssAndAudioPaused(false);
    for (let f = 0; f < steps; f++) {
      if (typeof onEachFrame === 'function') {
        try { onEachFrame(f); } catch (_) {}
      }
      clock.virtualMs += clock.frameDtMs;
      clock.frameCount += 1;
      drainVirtualTimers(clock.virtualMs, 500);
      const batch = Array.from(clock.rafQueue.entries());
      clock.rafQueue.clear();
      for (const [, cb] of batch) {
        try { cb(clock.virtualMs); } catch (_) {}
      }
      if ((f & 3) === 3) {
        await new Promise((r) => Native.setTimeout(r, 0));
      }
    }
    clock.paused = true;
    markPausedSnapshot();
    setCssAndAudioPaused(true);
    return getLockstepState();
  }

  async function wait(msOrFrames) {
    const n = Math.max(0, Number(msOrFrames) || 0);
    if (clock.enabled) {
      const frames = Math.max(1, Math.round(n / clock.frameDtMs));
      return stepFrames(frames);
    }
    await new Promise((resolve) => Native.setTimeout(resolve, Math.min(10000, n)));
    return getLockstepState();
  }

  function getLockstepState() {
    const driftMs = getDriftMs();
    const wallPausedMs = (clock.enabled && clock.paused)
      ? +(Native.perfNow() - clock.pausedAtWallMs).toFixed(2)
      : 0;
    return {
      enabled: clock.enabled,
      paused: clock.paused,
      virtual_time_ms: +clock.virtualMs.toFixed(2),
      t_virtual_ms: +clock.virtualMs.toFixed(2),
      frame_count: clock.frameCount,
      tick: clock.frameCount,
      fps: clock.fps,
      queued_rafs: clock.rafQueue.size,
      queued_timers: clock.timerQueue.size,
      drift_ms: driftMs,
      max_drift_ms: +clock.maxDriftMs.toFixed(4),
      paused_at_virtual_ms: +clock.pausedAtVirtualMs.toFixed(2),
      wall_paused_ms: wallPausedMs
    };
  }

  // Install coherent clock overrides
  try {
    const origPerfNow = perfObj.now.bind(perfObj);
    perfObj.now = function () {
      return clock.enabled ? clock.virtualMs : origPerfNow();
    };
  } catch (_) {}

  try {
    const OrigDate = Native.OrigDate;
    function VirtualDate(...args) {
      if (!(this instanceof VirtualDate)) {
        return clock.enabled
          ? new OrigDate(Math.floor(clock.epochOffset + clock.virtualMs)).toString()
          : OrigDate();
      }
      if (args.length === 0 && clock.enabled) {
        return new OrigDate(Math.floor(clock.epochOffset + clock.virtualMs));
      }
      return new OrigDate(...args);
    }
    VirtualDate.prototype = OrigDate.prototype;
    VirtualDate.now = function () {
      return clock.enabled ? Math.floor(clock.epochOffset + clock.virtualMs) : Native.dateNow();
    };
    VirtualDate.parse = OrigDate.parse.bind(OrigDate);
    VirtualDate.UTC = OrigDate.UTC.bind(OrigDate);
    try { Object.setPrototypeOf(VirtualDate, OrigDate); } catch (_) {}
    root.Date = VirtualDate;
  } catch (_) {}

  root.requestAnimationFrame = function (cb) {
    if (!clock.enabled) return Native.rAF(cb);
    const id = clock.nextRafId++;
    clock.rafQueue.set(id, cb);
    return id;
  };
  root.cancelAnimationFrame = function (id) {
    if (clock.rafQueue.has(id)) clock.rafQueue.delete(id);
    Native.cAF(id);
  };
  root.setTimeout = function (fn, delay, ...args) {
    if (!clock.enabled) return Native.setTimeout(fn, delay, ...args);
    const id = 1000000 + (clock.nextTimerId++);
    clock.timerQueue.set(id, {
      fn,
      args,
      dueMs: clock.virtualMs + Math.max(0, Number(delay) || 0),
      intervalMs: null
    });
    return id;
  };
  root.clearTimeout = function (id) {
    if (clock.timerQueue.has(id)) { clock.timerQueue.delete(id); return; }
    Native.clearTimeout(id);
  };
  root.setInterval = function (fn, delay, ...args) {
    if (!clock.enabled) return Native.setInterval(fn, delay, ...args);
    const id = 2000000 + (clock.nextTimerId++);
    const iv = Math.max(clock.frameDtMs, Number(delay) || clock.frameDtMs);
    clock.timerQueue.set(id, {
      fn,
      args,
      dueMs: clock.virtualMs + iv,
      intervalMs: iv
    });
    return id;
  };
  root.clearInterval = function (id) {
    if (clock.timerQueue.has(id)) { clock.timerQueue.delete(id); return; }
    Native.clearInterval(id);
  };

  if (AUTO_LOCKSTEP) {
    enableLockstep(true);
  }

  // Optional audio mute in headless/agent eval mode so 60 games stay silent unless user unmutes
  if (MUTED) {
    try {
      const OrigAC = root.AudioContext || root.webkitAudioContext;
      if (OrigAC && !root.__MA_AUDIO_WRAPPED__) {
        root.__MA_AUDIO_WRAPPED__ = true;
        const origResume = OrigAC.prototype.resume;
        OrigAC.prototype.resume = function () {
          if (clock.trackedAudioContexts.indexOf(this) === -1) clock.trackedAudioContexts.push(this);
          if (root.__MOTIONARENA_MUTED__ !== false || clock.paused) return Promise.resolve();
          return origResume.apply(this, arguments);
        };
      }
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // 4. AssetsPreloadBarrier (Image / Audio / fetch / XHR / Script / C2 loader)
  // ---------------------------------------------------------------------------
  const barrier = {
    startedAtWallMs: Native.perfNow(),
    pending: { image: 0, audio: 0, fetch: 0, xhr: 0, script: 0 },
    loaded_total: 0,
    failed_total: 0,
    timed_out: false,
    nextToken: 1,
    activeTokens: new Map(),
    maxAssetWaitMs: 15000
  };

  function beginAsset(kind) {
    const tok = barrier.nextToken++;
    barrier.pending[kind] = (barrier.pending[kind] || 0) + 1;
    const timer = Native.setTimeout(() => endAsset(tok, false), barrier.maxAssetWaitMs);
    if (timer && typeof timer.unref === 'function') timer.unref();
    barrier.activeTokens.set(tok, { kind, timer });
    return tok;
  }

  function endAsset(tok, ok) {
    const rec = barrier.activeTokens.get(tok);
    if (!rec) return;
    barrier.activeTokens.delete(tok);
    try { Native.clearTimeout(rec.timer); } catch (_) {}
    barrier.pending[rec.kind] = Math.max(0, (barrier.pending[rec.kind] || 1) - 1);
    if (ok) barrier.loaded_total += 1;
    else barrier.failed_total += 1;
  }

  function getAssetsState() {
    const pendingObj = {
      image: barrier.pending.image,
      audio: barrier.pending.audio,
      fetch: barrier.pending.fetch,
      xhr: barrier.pending.xhr,
      script: barrier.pending.script
    };
    const pendingTotal = pendingObj.image + pendingObj.audio + pendingObj.fetch + pendingObj.xhr + pendingObj.script;
    const docState = (doc && doc.readyState) || 'complete';
    const ready = pendingTotal === 0 && docState !== 'loading';
    return {
      ready,
      pending_total: pendingTotal,
      pending: pendingObj,
      loaded_total: barrier.loaded_total,
      failed_total: barrier.failed_total,
      timed_out: barrier.timed_out,
      elapsed_ms: +(Native.perfNow() - barrier.startedAtWallMs).toFixed(2),
      document_ready_state: docState
    };
  }

  // Track Image constructor
  try {
    const OrigImage = root.Image;
    if (typeof OrigImage === 'function' && !root.__MA_IMG_WRAPPED__) {
      root.__MA_IMG_WRAPPED__ = true;
      function TrackedImage(...args) {
        const img = new OrigImage(...args);
        let tok = null;
        const done = (ok) => {
          if (tok !== null) {
            const t = tok; tok = null;
            endAsset(t, ok);
          }
        };
        if (typeof img.addEventListener === 'function') {
          img.addEventListener('load', () => done(true), { once: true });
          img.addEventListener('error', () => done(false), { once: true });
          img.addEventListener('abort', () => done(false), { once: true });
        }
        try {
          const protoDesc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(img), 'src');
          if (protoDesc && protoDesc.set && protoDesc.get) {
            Object.defineProperty(img, 'src', {
              configurable: true,
              get() { return protoDesc.get.call(this); },
              set(v) {
                if (v && tok === null) tok = beginAsset('image');
                return protoDesc.set.call(this, v);
              }
            });
          }
        } catch (_) {}
        return img;
      }
      TrackedImage.prototype = OrigImage.prototype;
      root.Image = TrackedImage;
    }
  } catch (_) {}

  // Track Audio constructor
  try {
    const OrigAudio = root.Audio;
    if (typeof OrigAudio === 'function' && !root.__MA_AUDIO_EL_WRAPPED__) {
      root.__MA_AUDIO_EL_WRAPPED__ = true;
      function TrackedAudio(src) {
        const el = src !== undefined ? new OrigAudio(src) : new OrigAudio();
        let tok = null;
        const done = (ok) => {
          if (tok !== null) {
            const t = tok; tok = null;
            endAsset(t, ok);
          }
        };
        if (src) tok = beginAsset('audio');
        if (typeof el.addEventListener === 'function') {
          el.addEventListener('canplaythrough', () => done(true), { once: true });
          el.addEventListener('loadeddata', () => done(true), { once: true });
          el.addEventListener('error', () => done(false), { once: true });
          el.addEventListener('abort', () => done(false), { once: true });
        }
        if (root.__MOTIONARENA_MUTED__) {
          try { el.muted = true; } catch (_) {}
        }
        return el;
      }
      TrackedAudio.prototype = OrigAudio.prototype;
      root.Audio = TrackedAudio;
    }
  } catch (_) {}

  // Track fetch
  try {
    if (Native.fetch && !root.__MA_FETCH_WRAPPED__) {
      root.__MA_FETCH_WRAPPED__ = true;
      root.fetch = function (...args) {
        const tok = beginAsset('fetch');
        let p;
        try {
          p = Native.fetch.apply(root, args);
        } catch (err) {
          endAsset(tok, false);
          throw err;
        }
        if (p && typeof p.then === 'function') {
          return p.then(
            (res) => { endAsset(tok, Boolean(res && res.ok !== false)); return res; },
            (err) => { endAsset(tok, false); throw err; }
          );
        }
        endAsset(tok, true);
        return p;
      };
    }
  } catch (_) {}

  // Track XMLHttpRequest
  try {
    const XHR = root.XMLHttpRequest;
    if (XHR && XHR.prototype && typeof XHR.prototype.send === 'function' && !root.__MA_XHR_WRAPPED__) {
      root.__MA_XHR_WRAPPED__ = true;
      const origSend = XHR.prototype.send;
      XHR.prototype.send = function (...args) {
        const tok = beginAsset('xhr');
        const done = (ok) => endAsset(tok, ok);
        if (typeof this.addEventListener === 'function') {
          this.addEventListener('load', () => done(true), { once: true });
          this.addEventListener('error', () => done(false), { once: true });
          this.addEventListener('abort', () => done(false), { once: true });
          this.addEventListener('timeout', () => done(false), { once: true });
        }
        try {
          return origSend.apply(this, args);
        } catch (err) {
          done(false);
          throw err;
        }
      };
    }
  } catch (_) {}

  function waitForAssetsReady(timeoutMs = 15000) {
    const cap = Math.max(50, Math.min(60000, Number(timeoutMs) || 15000));
    const startWall = Native.perfNow();
    return new Promise((resolve) => {
      let settled = false;
      const check = () => {
        if (settled) return;
        const st = getAssetsState();
        if (st.ready) {
          settled = true;
          barrier.timed_out = false;
          resolve(Object.assign({}, st, { waited_ms: +(Native.perfNow() - startWall).toFixed(2) }));
          return;
        }
        if (Native.perfNow() - startWall >= cap) {
          settled = true;
          barrier.timed_out = true;
          resolve(Object.assign({}, st, { timed_out: true, waited_ms: +(Native.perfNow() - startWall).toFixed(2) }));
          return;
        }
        Native.setTimeout(check, 25);
      };
      check();
    });
  }

  // Non-invasive Canvas fillText tap for HUD fallback in non-Text-plugin games
  const canvasTextLog = [];
  try {
    const Ctx2D = root.CanvasRenderingContext2D;
    if (Ctx2D && Ctx2D.prototype && typeof Ctx2D.prototype.fillText === 'function' && !root.__MA_FILLTEXT_WRAPPED__) {
      root.__MA_FILLTEXT_WRAPPED__ = true;
      const origFillText = Ctx2D.prototype.fillText;
      Ctx2D.prototype.fillText = function (text, x, y) {
        if (text !== undefined && text !== null && String(text).trim()) {
          const cw = (this.canvas && this.canvas.width) || 1;
          const ch = (this.canvas && this.canvas.height) || 1;
          canvasTextLog.push({
            text: String(text).trim().slice(0, 64),
            nx: +(Number(x) / cw).toFixed(3),
            ny: +(Number(y) / ch).toFixed(3),
            ts: Native.perfNow()
          });
          if (canvasTextLog.length > 48) canvasTextLog.shift();
        }
        return origFillText.apply(this, arguments);
      };
    }
  } catch (_) {}

  // ---------------------------------------------------------------------------
  // 5. Closure-C2 Runtime Probe & Graceful Fallback Binding
  // ---------------------------------------------------------------------------
  let registeredC2Fallback = null;

  function registerC2Fallback(adapter) {
    if (adapter !== null && typeof adapter !== 'object') {
      throw new TypeError('registerC2Fallback expects an object or null');
    }
    registeredC2Fallback = adapter;
    return getC2Probe();
  }

  function findC2Canvas() {
    if (!doc) return null;
    return doc.getElementById('c2canvas') || doc.querySelector('canvas');
  }

  function getRuntimeWithProbe() {
    let rt = null;
    let mode = 'none';
    if (registeredC2Fallback && typeof registeredC2Fallback.getRuntime === 'function') {
      try {
        const customRt = registeredC2Fallback.getRuntime();
        if (customRt && typeof customRt === 'object') {
          rt = customRt;
          mode = 'registered_fallback';
        }
      } catch (_) {}
    }
    if (!rt) {
      try {
        if (typeof root.cr_getC2Runtime === 'function') {
          const r = root.cr_getC2Runtime();
          if (r && typeof r === 'object') { rt = r; mode = 'cr_getC2Runtime'; }
        }
      } catch (_) {}
    }
    if (!rt) {
      const c = findC2Canvas();
      if (c && c.c2runtime && typeof c.c2runtime === 'object') {
        rt = c.c2runtime;
        mode = 'canvas_c2runtime';
      }
    }
    if (!rt && root.c2runtime && typeof root.c2runtime === 'object') {
      rt = root.c2runtime;
      mode = 'window_c2runtime';
    }
    // Closure-C2 fallback: duck-type scan window when cr_getC2Runtime is mangled/removed
    if (!rt) {
      const c = findC2Canvas();
      try {
        for (const k of Object.keys(root)) {
          if (k.startsWith('__MA_')) continue;
          let v;
          try { v = root[k]; } catch (_) { continue; }
          if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
          if (c && v.canvas === c) {
            rt = v;
            mode = 'closure_duck_canvas_scan';
            break;
          }
          if (Array.isArray(v.all_global_vars) && v.running_layout) {
            rt = v;
            mode = 'closure_duck_global_scan';
            break;
          }
        }
      } catch (_) {}
    }

    const closureMangled = Boolean(
      rt && (
        !Array.isArray(rt.all_global_vars) ||
        !Array.isArray(rt.types_by_index) ||
        !Array.isArray(rt.layouts_by_index) ||
        !rt.running_layout
      )
    );
    if (rt && closureMangled && mode === 'cr_getC2Runtime') {
      mode = 'closure_mangled_fallback';
    }
    return { rt, mode, closure_mangled: closureMangled };
  }

  function getRuntime() {
    return getRuntimeWithProbe().rt;
  }

  function bindRuntimeMembers(rt) {
    const bound = {
      running_layout: null,
      layouts_by_index: null,
      all_global_vars: null,
      types_by_index: null,
      bound_keys: {}
    };
    if (!rt || typeof rt !== 'object') return bound;

    if (rt.running_layout && typeof rt.running_layout === 'object' && typeof rt.running_layout.name === 'string') {
      bound.running_layout = rt.running_layout;
      bound.bound_keys.running_layout = 'running_layout';
    }
    if (Array.isArray(rt.layouts_by_index)) {
      bound.layouts_by_index = rt.layouts_by_index;
      bound.bound_keys.layouts_by_index = 'layouts_by_index';
    }
    if (Array.isArray(rt.all_global_vars)) {
      bound.all_global_vars = rt.all_global_vars;
      bound.bound_keys.all_global_vars = 'all_global_vars';
    } else if (Array.isArray(rt.global_vars)) {
      bound.all_global_vars = rt.global_vars;
      bound.bound_keys.all_global_vars = 'global_vars';
    } else if (Array.isArray(rt.vars_by_index)) {
      bound.all_global_vars = rt.vars_by_index;
      bound.bound_keys.all_global_vars = 'vars_by_index';
    }
    if (Array.isArray(rt.types_by_index)) {
      bound.types_by_index = rt.types_by_index;
      bound.bound_keys.types_by_index = 'types_by_index';
    }

    // Duck-type fallback scan ONLY for fields missing due to Closure Compiler mangling
    const needLayout = !bound.running_layout;
    const needLayouts = !bound.layouts_by_index;
    const needVars = !bound.all_global_vars;
    const needTypes = !bound.types_by_index;
    if (needLayout || needLayouts || needVars || needTypes) {
      let keys = [];
      try { keys = Object.keys(rt); } catch (_) { keys = []; }
      for (const k of keys) {
        let v;
        try { v = rt[k]; } catch (_) { continue; }
        if (!v || typeof v !== 'object') continue;
        if (needLayout && !bound.running_layout && !Array.isArray(v) && typeof v.name === 'string' && typeof v.width === 'number' && typeof v.height === 'number') {
          bound.running_layout = v;
          bound.bound_keys.running_layout = k;
        }
        if (!Array.isArray(v) || v.length === 0 || v.length > 500) continue;
        const first = v[0];
        if (!first || typeof first !== 'object') continue;
        if (needVars && !bound.all_global_vars && typeof first.name === 'string' && Object.prototype.hasOwnProperty.call(first, 'data')) {
          bound.all_global_vars = v;
          bound.bound_keys.all_global_vars = k;
        } else if (needTypes && !bound.types_by_index && Array.isArray(first.instances)) {
          bound.types_by_index = v;
          bound.bound_keys.types_by_index = k;
        } else if (needLayouts && !bound.layouts_by_index && typeof first.name === 'string' && typeof first.width === 'number' && typeof first.height === 'number') {
          bound.layouts_by_index = v;
          bound.bound_keys.layouts_by_index = k;
        }
      }
    }
    return bound;
  }

  function semanticTypeName(type) {
    if (!type) return 'unknown';
    if (type.__maSemanticName) return type.__maSemanticName;
    let name = '';
    try {
      const anims = type.animations;
      if (Array.isArray(anims) && anims.length) {
        for (const an of anims) {
          if (an && Array.isArray(an.frames) && an.frames.length && an.frames[0] && an.frames[0].texture_file) {
            const tf = String(an.frames[0].texture_file);
            const m = tf.match(/([^/\\]+?)(?:-sheet\d+)?\.(?:png|jpg|jpeg|webp)$/i);
            if (m && m[1]) { name = m[1]; break; }
          }
        }
      }
      if (!name && type.texture_file) {
        const m = String(type.texture_file).match(/([^/\\]+?)\.(?:png|jpg|jpeg|webp)$/i);
        if (m && m[1]) name = m[1];
      }
      if (!name && type.plugin && type.plugin.id) {
        name = `${type.plugin.id}_${type.name || type.index}`;
      }
    } catch (_) {}
    name = (name || type.name || `obj_${type.index}`).replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]/g, '_');
    try { type.__maSemanticName = name; } catch (_) {}
    return name;
  }

  function worldToNorm(rt, layoutObj, inst) {
    try {
      const layer = inst.layer;
      if (layer && typeof layer.layerToCanvas === 'function') {
        const cx = layer.layerToCanvas(inst.x, inst.y, true);
        const cy = layer.layerToCanvas(inst.x, inst.y, false);
        const w = Math.max(1, (rt && rt.width) || (rt && rt.canvas && rt.canvas.width) || 1);
        const h = Math.max(1, (rt && rt.height) || (rt && rt.canvas && rt.canvas.height) || 1);
        return {
          nx: +(cx / w).toFixed(4),
          ny: +(cy / h).toFixed(4),
          nw: +((inst.width || 0) / Math.max(1, (rt && rt.original_width) || w)).toFixed(4),
          nh: +((inst.height || 0) / Math.max(1, (rt && rt.original_height) || h)).toFixed(4)
        };
      }
    } catch (_) {}
    const lw = Math.max(1, (layoutObj && layoutObj.width) || (rt && rt.original_width) || 1920);
    const lh = Math.max(1, (layoutObj && layoutObj.height) || (rt && rt.original_height) || 1080);
    return {
      nx: +(Number(inst.x || 0) / lw).toFixed(4),
      ny: +(Number(inst.y || 0) / lh).toFixed(4),
      nw: +(Number(inst.width || 0) / lw).toFixed(4),
      nh: +(Number(inst.height || 0) / lh).toFixed(4)
    };
  }

  function extractGlobalVars(varList, rt) {
    const vars = {};
    if (registeredC2Fallback && typeof registeredC2Fallback.getVars === 'function') {
      try { Object.assign(vars, registeredC2Fallback.getVars(rt) || {}); } catch (_) {}
    }
    if (!Array.isArray(varList)) return vars;
    for (const v of varList) {
      if (!v || !v.name) continue;
      const val = v.data;
      if (typeof val === 'number' || typeof val === 'string' || typeof val === 'boolean') {
        vars[String(v.name)] = typeof val === 'number' && !Number.isInteger(val) ? +val.toFixed(3) : val;
      }
    }
    return vars;
  }

  function detectScoreFromVars(vars, hudTexts, rt) {
    if (registeredC2Fallback && typeof registeredC2Fallback.getScore === 'function') {
      try {
        const fbScore = registeredC2Fallback.getScore(rt);
        if (typeof fbScore === 'number' && Number.isFinite(fbScore)) {
          return { key: 'fallback_adapter', value: fbScore, mode: 'deterministic_js' };
        }
      } catch (_) {}
    }
    const keys = Object.keys(vars);
    for (const pat of [/^score$/i, /score/i, /^points?$/i, /coin|gold|money|cash/i, /^kills?$/i, /matches?$/i, /^level$/i, /^best|high/i]) {
      for (const k of keys) {
        if (pat.test(k) && typeof vars[k] === 'number') {
          return { key: k, value: vars[k], mode: 'deterministic_js' };
        }
      }
    }
    if (typeof root.score === 'number' && Number.isFinite(root.score)) {
      return { key: 'window.score', value: root.score, mode: 'deterministic_js' };
    }
    for (const h of hudTexts) {
      const m = String(h.text).match(/(?:score|pts|gold|coin|分|金币)[:\s：]*(\d+)/i);
      if (m) return { key: 'hud_text', value: Number(m[1]), mode: 'deterministic_dom' };
    }
    return { key: null, value: 0, mode: 'blind_entertainment' };
  }

  function isButtonLike(name) {
    return /(play|start|btn|button|retry|restart|again|next|ok|go|menu|level|resume|continue|pause|shop|buy|fire|shoot|jump|left|right|up|down)/i.test(name);
  }

  function getC2Probe() {
    const probe = getRuntimeWithProbe();
    const bound = bindRuntimeMembers(probe.rt);
    const vars = extractGlobalVars(bound.all_global_vars, probe.rt);
    const scoreInfo = detectScoreFromVars(vars, [], probe.rt);
    return {
      detected: Boolean(probe.rt || (registeredC2Fallback && typeof registeredC2Fallback.getScore === 'function')),
      mode: probe.mode,
      closure_mangled: probe.closure_mangled,
      runtime_bound: Boolean(probe.rt),
      bound_keys: bound.bound_keys,
      layout_name: (bound.running_layout && bound.running_layout.name) || null,
      layouts_count: Array.isArray(bound.layouts_by_index) ? bound.layouts_by_index.length : 0,
      vars_count: Object.keys(vars).length,
      has_score_var: scoreInfo.key !== null,
      score_var: scoreInfo.key
    };
  }

  // ---------------------------------------------------------------------------
  // 6. Telemetry Pulse Emitter (`motionarena.match_replay.v2`, NO OCR!)
  // ---------------------------------------------------------------------------
  let stepCounter = 0;
  let lastActionReceipt = null;
  let customTelemetryHook = typeof root.__MA_TELEMETRY_HOOK__ === 'function' ? root.__MA_TELEMETRY_HOOK__ : null;
  const pulseListeners = new Set();
  const pulseRingBuffer = [];
  const PULSE_RING_MAX = 512;

  function setTelemetryHook(fn) {
    if (fn !== null && typeof fn !== 'function') {
      throw new TypeError('setTelemetryHook expects a function or null');
    }
    customTelemetryHook = fn;
    root.__MA_TELEMETRY_HOOK__ = fn;
    return true;
  }

  function sanitizeScoreMode(rawMode, fallback) {
    if (typeof rawMode === 'string' && ALLOWED_SCORE_MODES.has(rawMode)) return rawMode;
    return fallback;
  }

  function buildTelemetryPulse(scoreInfo, layoutName, vars) {
    const gameOver = /game\s*_?\s*over|lose|fail|dead|retry/i.test(String(layoutName || ''));
    let custom = {};
    if (typeof customTelemetryHook === 'function') {
      try {
        const res = customTelemetryHook({
          engine: 'construct2',
          detectedScore: scoreInfo.value,
          scoreSource: scoreInfo.key || 'none',
          gameOver,
          layoutName,
          globalVars: vars,
          stepCounter,
          tick: clock.frameCount
        });
        if (res && typeof res === 'object') custom = res;
      } catch (_) {}
    }

    const scoreRaw = Number.isFinite(Number(custom.score_raw)) ? Number(custom.score_raw) : (Number(scoreInfo.value) || 0);
    const scoreMode = sanitizeScoreMode(custom.score_mode, sanitizeScoreMode(manifest.score_mode, scoreInfo.mode));
    const maxScoreHint = Number(manifest.max_score || root.__MA_MAX_SCORE__);
    const rawNorm = Number.isFinite(Number(custom.score_norm))
      ? Number(custom.score_norm)
      : (Number.isFinite(maxScoreHint) && maxScoreHint > 0
          ? scoreRaw / maxScoreHint
          : (scoreRaw <= 0 ? 0 : 1 - Math.exp(-scoreRaw / 1000)));
    const scoreNorm = +Math.max(0, Math.min(1, rawNorm)).toFixed(4);

    const terminalState = Boolean(
      typeof custom.terminal_state === 'boolean'
        ? custom.terminal_state
        : (gameOver || stepCounter >= quantumConfig.max_decision_steps)
    );
    const rawProg = Number.isFinite(Number(custom.progress_pct))
      ? Number(custom.progress_pct)
      : (terminalState ? 100 : (stepCounter / Math.max(1, quantumConfig.max_decision_steps)) * 100);
    const progressPct = +Math.max(0, Math.min(100, rawProg)).toFixed(2);

    const rawDanger = Number.isFinite(Number(custom.danger_index))
      ? Number(custom.danger_index)
      : (gameOver ? 1 : 0);
    const dangerIndex = +Math.max(0, Math.min(1, rawDanger)).toFixed(4);

    const winProb = (custom.win_prob !== undefined && custom.win_prob !== null && Number.isFinite(Number(custom.win_prob)))
      ? +Math.max(0, Math.min(1, Number(custom.win_prob))).toFixed(4)
      : null;

    return {
      score_norm: scoreNorm,
      progress_pct: progressPct,
      danger_index: dangerIndex,
      terminal_state: terminalState,
      win_prob: winProb,
      tick: clock.frameCount,
      t_virtual_ms: +clock.virtualMs.toFixed(2),
      score_raw: scoreRaw,
      score_mode: scoreMode
    };
  }

  function getTelemetryPulse() {
    const obs = getObservation({ captureFrame: false });
    return obs.telemetry;
  }

  function onTelemetryPulse(cb) {
    if (typeof cb !== 'function') throw new TypeError('onTelemetryPulse expects a callback function');
    pulseListeners.add(cb);
    return () => pulseListeners.delete(cb);
  }

  function getPulseHistory(limit) {
    const n = parsePositiveInt(limit, pulseRingBuffer.length, 1, PULSE_RING_MAX);
    return pulseRingBuffer.slice(-n);
  }

  function emitTelemetryPulse(opts = {}) {
    const pulse = opts && opts.pulse ? opts.pulse : getTelemetryPulse();
    pulseRingBuffer.push(pulse);
    if (pulseRingBuffer.length > PULSE_RING_MAX) pulseRingBuffer.shift();
    for (const cb of pulseListeners) {
      try { cb(pulse); } catch (_) {}
    }
    if ((opts.postMessage !== false) && isInIframe) {
      try {
        root.parent.postMessage({
          channel: 'motionarena:h5:telemetry',
          schema: TELEMETRY_SCHEMA,
          game_id: GAME_ID,
          pulse
        }, '*');
      } catch (_) {}
    }
    return pulse;
  }

  // ---------------------------------------------------------------------------
  // 7. Observation Builder (100% backward-compatible with construct2.v1 + v2.1)
  // ---------------------------------------------------------------------------
  function getObservation(opts = {}) {
    const probe = getRuntimeWithProbe();
    const rt = probe.rt;
    const bound = bindRuntimeMembers(rt);
    const canvas = findC2Canvas();
    const rect = canvas && typeof canvas.getBoundingClientRect === 'function'
      ? canvas.getBoundingClientRect()
      : { width: 0, height: 0 };

    if (!rt || !bound.running_layout) {
      const fbVars = extractGlobalVars(bound.all_global_vars, rt);
      const fbLayout = (registeredC2Fallback && typeof registeredC2Fallback.getLayout === 'function')
        ? registeredC2Fallback.getLayout(rt)
        : null;
      const fbScore = detectScoreFromVars(fbVars, [], rt);
      const pulse = buildTelemetryPulse(fbScore, fbLayout, fbVars);
      return {
        protocol: PROTOCOL,
        bridge: BRIDGE_VERSION,
        bridge_version: BRIDGE_VERSION,
        c2_compat_version: C2_COMPAT_VERSION,
        telemetry_schema: TELEMETRY_SCHEMA,
        game_id: GAME_ID,
        ready: Boolean(fbLayout),
        title: (doc && doc.title) || '',
        tick: stepCounter,
        layout_name: fbLayout,
        all_layouts: [],
        global_vars: fbVars,
        detected_score: fbScore.value,
        score_var: fbScore.key,
        score_mode: pulse.score_mode,
        telemetry: pulse,
        lockstep: getLockstepState(),
        seed: prng.seed,
        prng_seeded: prng.seeded,
        quantum_ticks: quantumConfig.decision_quantum_ticks,
        max_decision_steps: quantumConfig.max_decision_steps,
        assets_barrier: getAssetsState(),
        closure_mangled: probe.closure_mangled,
        c2_probe_mode: probe.mode,
        hud_texts: [],
        clickable_buttons: [],
        entities: [],
        canvas: { width: Math.round(rect.width || 0), height: Math.round(rect.height || 0) },
        last_action: lastActionReceipt
      };
    }

    const globalVars = extractGlobalVars(bound.all_global_vars, rt);
    const allLayouts = Array.isArray(bound.layouts_by_index)
      ? bound.layouts_by_index.map((l) => l && l.name).filter(Boolean)
      : [];
    const layoutName = bound.running_layout.name || '';
    const hudTexts = [];
    const clickableButtons = [];
    const entities = [];
    const maxEntities = Math.max(10, Math.min(120, Number(opts.maxEntities) || 48));

    if (Array.isArray(bound.types_by_index)) {
      for (const t of bound.types_by_index) {
        if (!t || !Array.isArray(t.instances) || t.instances.length === 0) continue;
        const sName = semanticTypeName(t);
        const btnFlag = isButtonLike(sName);
        for (const inst of t.instances) {
          if (!inst) continue;
          if (inst.visible === false || inst.opacity === 0) continue;
          if (inst.layer && inst.layer.visible === false) continue;

          const pos = worldToNorm(rt, bound.running_layout, inst);
          const inView = pos.nx >= -0.05 && pos.nx <= 1.05 && pos.ny >= -0.05 && pos.ny <= 1.05;
          if (!inView) continue;

          if (typeof inst.text === 'string' && inst.text.trim()) {
            hudTexts.push({ name: sName, text: inst.text.trim().slice(0, 64), nx: pos.nx, ny: pos.ny });
            continue;
          }

          if (btnFlag && clickableButtons.length < 24) {
            clickableButtons.push({
              name: sName,
              uid: inst.uid,
              nx: pos.nx,
              ny: pos.ny,
              nw: pos.nw,
              nh: pos.nh,
              anim: (inst.cur_animation && inst.cur_animation.name) || ''
            });
          }

          if (pos.nw >= 0.85 && pos.nh >= 0.85 && !btnFlag) continue;

          if (entities.length < maxEntities) {
            entities.push({
              name: sName,
              uid: inst.uid,
              nx: pos.nx,
              ny: pos.ny,
              nw: pos.nw,
              nh: pos.nh,
              angle_deg: Math.round(((inst.angle || 0) * 180) / Math.PI),
              clickable: btnFlag
            });
          }
        }
      }
    }

    if (hudTexts.length === 0 && canvasTextLog.length > 0) {
      const now = Native.perfNow();
      const seen = new Set();
      for (let i = canvasTextLog.length - 1; i >= 0 && hudTexts.length < 16; i--) {
        const it = canvasTextLog[i];
        if (now - it.ts > 2500) break;
        const k = `${it.text}@${it.nx},${it.ny}`;
        if (!seen.has(k)) {
          seen.add(k);
          hudTexts.push({ name: 'canvas_text', text: it.text, nx: it.nx, ny: it.ny });
        }
      }
    }

    const scoreInfo = detectScoreFromVars(globalVars, hudTexts, rt);
    const pulse = buildTelemetryPulse(scoreInfo, layoutName, globalVars);
    let frameJpegB64 = null;
    if (opts.captureFrame && canvas && canvas.width > 0 && canvas.height > 0 && doc) {
      try {
        const off = doc.createElement('canvas');
        const targetW = Math.min(640, canvas.width);
        const targetH = Math.max(1, Math.round((canvas.height / canvas.width) * targetW));
        off.width = targetW;
        off.height = targetH;
        const ctx = off.getContext('2d');
        ctx.drawImage(canvas, 0, 0, targetW, targetH);
        frameJpegB64 = off.toDataURL('image/jpeg', 0.72).split(',')[1];
      } catch (_) {}
    }

    return {
      protocol: PROTOCOL,
      bridge: BRIDGE_VERSION,
      bridge_version: BRIDGE_VERSION,
      c2_compat_version: C2_COMPAT_VERSION,
      telemetry_schema: TELEMETRY_SCHEMA,
      game_id: GAME_ID,
      ready: true,
      title: (doc && doc.title) || '',
      tick: stepCounter,
      runtime_time_sec: +(rt.kahanTime ? rt.kahanTime.sum : (rt.wallclocktime || 0)).toFixed(2),
      fps: Math.round(rt.fps || 60),
      layout_name: layoutName,
      all_layouts: allLayouts,
      global_vars: globalVars,
      detected_score: scoreInfo.value,
      score_var: scoreInfo.key,
      score_mode: pulse.score_mode,
      telemetry: pulse,
      lockstep: getLockstepState(),
      seed: prng.seed,
      prng_seeded: prng.seeded,
      quantum_ticks: quantumConfig.decision_quantum_ticks,
      max_decision_steps: quantumConfig.max_decision_steps,
      assets_barrier: getAssetsState(),
      closure_mangled: probe.closure_mangled,
      c2_probe_mode: probe.mode,
      hud_texts: hudTexts.slice(0, 20),
      clickable_buttons: clickableButtons,
      entities,
      canvas: {
        width: Math.round(rect.width || canvas.width || 0),
        height: Math.round(rect.height || canvas.height || 0),
        logical_w: rt.original_width || (canvas && canvas.width) || 0,
        logical_h: rt.original_height || (canvas && canvas.height) || 0
      },
      frame_jpeg_b64: frameJpegB64,
      last_action: lastActionReceipt
    };
  }

  // ---------------------------------------------------------------------------
  // 8. Unified 8-Tool Action Injector (Preserves C2 tools + adds hold_keys / run_macro)
  // ---------------------------------------------------------------------------
  function normToClient(nx, ny) {
    const canvas = findC2Canvas();
    if (!canvas) return { canvas: null, clientX: 0, clientY: 0, pageX: 0, pageY: 0 };
    const r = typeof canvas.getBoundingClientRect === 'function'
      ? canvas.getBoundingClientRect()
      : { left: 0, top: 0, width: canvas.width || 800, height: canvas.height || 600 };
    const clampedX = Math.max(0.005, Math.min(0.995, Number(nx) || 0.5));
    const clampedY = Math.max(0.005, Math.min(0.995, Number(ny) || 0.5));
    const clientX = r.left + r.width * clampedX;
    const clientY = r.top + r.height * clampedY;
    return {
      canvas,
      clientX,
      clientY,
      pageX: clientX + (root.scrollX || 0),
      pageY: clientY + (root.scrollY || 0)
    };
  }

  function firePointer(canvas, type, clientX, clientY, pageX, pageY) {
    if (!canvas || typeof canvas.dispatchEvent !== 'function') return;
    try {
      if (typeof root.MouseEvent === 'function') {
        const mEvt = new root.MouseEvent(type, {
          bubbles: true, cancelable: true, view: root,
          clientX, clientY, screenX: clientX, screenY: clientY, button: 0, buttons: type === 'mouseup' ? 0 : 1
        });
        canvas.dispatchEvent(mEvt);
        if (doc && (type === 'mousedown' || type === 'mouseup' || type === 'mousemove')) {
          doc.dispatchEvent(new root.MouseEvent(type, {
            bubbles: true, cancelable: true, view: root,
            clientX, clientY, button: 0, buttons: type === 'mouseup' ? 0 : 1
          }));
        }
      }
    } catch (_) {}

    const pMap = { mousedown: 'pointerdown', mousemove: 'pointermove', mouseup: 'pointerup' };
    if (pMap[type] && typeof root.PointerEvent === 'function') {
      try {
        canvas.dispatchEvent(new root.PointerEvent(pMap[type], {
          bubbles: true, cancelable: true, view: root,
          pointerId: 1, pointerType: 'touch', isPrimary: true,
          clientX, clientY, button: 0, buttons: type === 'mouseup' ? 0 : 1
        }));
      } catch (_) {}
    }
    const tMap = { mousedown: 'touchstart', mousemove: 'touchmove', mouseup: 'touchend' };
    if (tMap[type] && typeof root.Touch === 'function' && typeof root.TouchEvent === 'function') {
      try {
        const touch = new root.Touch({
          identifier: 1, target: canvas,
          clientX, clientY, pageX, pageY, screenX: clientX, screenY: clientY, radiusX: 4, radiusY: 4, force: 1
        });
        canvas.dispatchEvent(new root.TouchEvent(tMap[type], {
          bubbles: true, cancelable: true, view: root,
          touches: type === 'mouseup' ? [] : [touch],
          targetTouches: type === 'mouseup' ? [] : [touch],
          changedTouches: [touch]
        }));
      } catch (_) {}
    }
  }

  function sleepMs(ms) {
    if (clock.enabled) {
      const frames = Math.max(1, Math.round((Number(ms) || 0) / clock.frameDtMs));
      return stepFrames(frames);
    }
    return new Promise((resolve) => Native.setTimeout(resolve, Math.max(0, ms)));
  }

  function waitFrames(n) {
    const count = Math.max(1, Math.min(180, Number(n) || 6));
    if (clock.enabled) return stepFrames(count);
    const maxMs = Math.max(120, count * 28);
    return new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; Native.clearTimeout(timer); resolve(); } };
      const timer = Native.setTimeout(finish, maxMs);
      let left = count;
      function tick() {
        if (done) return;
        clock.frameCount += 1;
        if (--left <= 0) finish();
        else Native.rAF(tick);
      }
      Native.rAF(tick);
    });
  }

  const KEY_CODE_MAP = {
    ArrowLeft: 37, Left: 37, A: 65, KeyA: 65, a: 65,
    ArrowUp: 38, Up: 38, W: 87, KeyW: 87, w: 87,
    ArrowRight: 39, Right: 39, D: 68, KeyD: 68, d: 68,
    ArrowDown: 40, Down: 40, S: 83, KeyS: 83, s: 83,
    Space: 32, ' ': 32, space: 32, Enter: 13, enter: 13, Escape: 27, escape: 27
  };

  function makeKeyEvent(type, keyName) {
    const k = String(keyName || 'Space').trim();
    const kc = KEY_CODE_MAP[k] || KEY_CODE_MAP[k.toLowerCase()] || (k.length === 1 ? k.toUpperCase().charCodeAt(0) : 32);
    if (typeof root.KeyboardEvent !== 'function') return null;
    const ev = new root.KeyboardEvent(type, {
      key: /^space$/i.test(k) ? ' ' : k,
      code: k,
      keyCode: kc,
      which: kc,
      bubbles: true,
      cancelable: true
    });
    try { Object.defineProperty(ev, 'keyCode', { get: () => kc }); } catch (_) {}
    try { Object.defineProperty(ev, 'which', { get: () => kc }); } catch (_) {}
    return ev;
  }

  function dispatchKey(type, keyName) {
    const ev = makeKeyEvent(type, keyName);
    if (!ev) return;
    if (typeof root.dispatchEvent === 'function') root.dispatchEvent(ev);
    if (doc && typeof doc.dispatchEvent === 'function') doc.dispatchEvent(ev);
  }

  function parseToolCall(rawStr) {
    const raw = String(rawStr || '').trim();
    const openIdx = raw.indexOf('(');
    if (openIdx === -1) return { fn: raw.toLowerCase() || 'wait_ticks', argStr: '', args: [] };
    const fn = raw.slice(0, openIdx).trim().toLowerCase();
    const closeIdx = raw.lastIndexOf(')');
    const argStr = closeIdx > openIdx ? raw.slice(openIdx + 1, closeIdx).trim() : raw.slice(openIdx + 1).trim();
    if (!argStr) return { fn, argStr: '', args: [] };
    if (fn === 'run_macro') return { fn, argStr, args: [argStr] };
    // Split on top-level commas respecting quotes and brackets
    const args = [];
    let cur = '';
    let quote = null;
    let depth = 0;
    for (let i = 0; i < argStr.length; i++) {
      const ch = argStr[i];
      if (quote) {
        cur += ch;
        if (ch === quote && argStr[i - 1] !== '\\') quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        cur += ch;
      } else if (ch === '[' || ch === '{') {
        depth++;
        cur += ch;
      } else if (ch === ']' || ch === '}') {
        depth = Math.max(0, depth - 1);
        cur += ch;
      } else if (ch === ',' && depth === 0) {
        args.push(cur.trim().replace(/^['"]|['"]$/g, ''));
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) args.push(cur.trim().replace(/^['"]|['"]$/g, ''));
    return { fn, argStr, args };
  }

  async function executeTool(toolCallStr, thought = '') {
    stepCounter++;
    const raw = String(toolCallStr || '').trim();
    const parsed = parseToolCall(raw);
    const fn = parsed.fn;
    const args = parsed.args;

    const beforeObs = getObservation({ captureFrame: false });
    let ok = true;
    let detail = '';

    try {
      if (fn === 'click_norm') {
        const nx = parseFloat(args[0] ?? '0.5');
        const ny = parseFloat(args[1] ?? '0.5');
        const pt = normToClient(nx, ny);
        if (!pt.canvas) { ok = false; detail = 'No canvas element'; }
        else {
          firePointer(pt.canvas, 'mousemove', pt.clientX, pt.clientY, pt.pageX, pt.pageY);
          firePointer(pt.canvas, 'mousedown', pt.clientX, pt.clientY, pt.pageX, pt.pageY);
          if (registeredC2Fallback && typeof registeredC2Fallback.sendInput === 'function') {
            try { registeredC2Fallback.sendInput({ type: 'click_norm', nx, ny }); } catch (_) {}
          }
          await sleepMs(75);
          firePointer(pt.canvas, 'mouseup', pt.clientX, pt.clientY, pt.pageX, pt.pageY);
          firePointer(pt.canvas, 'click', pt.clientX, pt.clientY, pt.pageX, pt.pageY);
          await waitFrames(8);
          detail = `clicked (${(Number.isFinite(nx) ? nx : 0.5).toFixed(3)}, ${(Number.isFinite(ny) ? ny : 0.5).toFixed(3)})`;
        }
      } else if (fn === 'click_object') {
        const query = String(args[0] || 'play').toLowerCase();
        const pool = [...beforeObs.clickable_buttons, ...beforeObs.entities];
        const hit = pool.find((e) => e.name.toLowerCase() === query)
          || pool.find((e) => e.name.toLowerCase().includes(query))
          || beforeObs.clickable_buttons[0];
        if (!hit) {
          ok = false;
          detail = `Object "${query}" not found on layout ${beforeObs.layout_name}`;
        } else {
          const pt = normToClient(hit.nx, hit.ny);
          firePointer(pt.canvas, 'mousemove', pt.clientX, pt.clientY, pt.pageX, pt.pageY);
          firePointer(pt.canvas, 'mousedown', pt.clientX, pt.clientY, pt.pageX, pt.pageY);
          await sleepMs(80);
          firePointer(pt.canvas, 'mouseup', pt.clientX, pt.clientY, pt.pageX, pt.pageY);
          firePointer(pt.canvas, 'click', pt.clientX, pt.clientY, pt.pageX, pt.pageY);
          await waitFrames(10);
          detail = `clicked_object "${hit.name}" at (${hit.nx}, ${hit.ny})`;
        }
      } else if (fn === 'drag_norm') {
        const x1 = parseFloat(args[0] ?? '0.4'), y1 = parseFloat(args[1] ?? '0.5');
        const x2 = parseFloat(args[2] ?? '0.6'), y2 = parseFloat(args[3] ?? '0.5');
        const steps = Math.max(3, Math.min(20, parseInt(args[4] || '8', 10)));
        const p1 = normToClient(x1, y1);
        if (!p1.canvas) { ok = false; detail = 'No canvas element'; }
        else {
          firePointer(p1.canvas, 'mousedown', p1.clientX, p1.clientY, p1.pageX, p1.pageY);
          for (let i = 1; i <= steps; i++) {
            const u = i / steps;
            const pi = normToClient(x1 + (x2 - x1) * u, y1 + (y2 - y1) * u);
            await sleepMs(22);
            firePointer(pi.canvas, 'mousemove', pi.clientX, pi.clientY, pi.pageX, pi.pageY);
          }
          const p2 = normToClient(x2, y2);
          await sleepMs(25);
          firePointer(p2.canvas, 'mouseup', p2.clientX, p2.clientY, p2.pageX, p2.pageY);
          await waitFrames(8);
          detail = `dragged (${x1.toFixed(2)},${y1.toFixed(2)})->(${x2.toFixed(2)},${y2.toFixed(2)})`;
        }
      } else if (fn === 'press_key') {
        const keyName = args[0] || 'Space';
        const holdMs = Math.max(40, Math.min(1500, parseInt(args[1] || '180', 10)));
        dispatchKey('keydown', keyName);
        if (registeredC2Fallback && typeof registeredC2Fallback.sendInput === 'function') {
          try { registeredC2Fallback.sendInput({ type: 'press_key', key: keyName, holdMs }); } catch (_) {}
        }
        await sleepMs(holdMs);
        dispatchKey('keyup', keyName);
        await waitFrames(6);
        detail = `pressed ${keyName} for ${holdMs}ms`;
      } else if (fn === 'hold_keys') {
        const keys = String(args[0] || 'Space').split(/[+,|]/).map((k) => k.trim()).filter(Boolean);
        const frames = Math.max(1, Math.min(90, parseInt(args[1] || String(quantumConfig.decision_quantum_ticks), 10)));
        for (const k of keys) dispatchKey('keydown', k);
        await waitFrames(frames);
        for (const k of keys) dispatchKey('keyup', k);
        await waitFrames(3);
        detail = `held [${keys.join('+')}] for ${frames} frames`;
      } else if (fn === 'run_macro') {
        let jsonText = parsed.argStr;
        if ((jsonText.startsWith('"') && jsonText.endsWith('"')) || (jsonText.startsWith("'") && jsonText.endsWith("'"))) {
          try { jsonText = JSON.parse(jsonText); } catch (_) { jsonText = jsonText.slice(1, -1); }
        }
        const parsedSteps = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
        if (!Array.isArray(parsedSteps)) throw new Error('run_macro expects JSON array');
        const capped = parsedSteps.slice(0, 8);
        let totalF = 0;
        for (const st of capped) {
          const f = Math.max(1, Math.min(30, parseInt((st && (st.f || st.frames)) || 6, 10)));
          if (totalF + f > 90) break;
          totalF += f;
          if (st && Array.isArray(st.k) && st.k.length) {
            for (const k of st.k) dispatchKey('keydown', k);
            await waitFrames(f);
            for (const k of st.k) dispatchKey('keyup', k);
          } else if (st && typeof st.nx === 'number' && typeof st.ny === 'number') {
            const pt = normToClient(st.nx, st.ny);
            if (pt.canvas) {
              firePointer(pt.canvas, 'mousedown', pt.clientX, pt.clientY, pt.pageX, pt.pageY);
              await waitFrames(Math.max(2, f));
              firePointer(pt.canvas, 'mouseup', pt.clientX, pt.clientY, pt.pageX, pt.pageY);
              firePointer(pt.canvas, 'click', pt.clientX, pt.clientY, pt.pageX, pt.pageY);
            } else {
              await waitFrames(f);
            }
          } else {
            await waitFrames(f);
          }
        }
        detail = `executed macro (${capped.length} steps, ${totalF} frames)`;
      } else if (fn === 'restart_game' || fn === 'change_layout') {
        const probe = getRuntimeWithProbe();
        const rt = probe.rt;
        const bound = bindRuntimeMembers(rt);
        if (!rt && !(registeredC2Fallback && typeof registeredC2Fallback.restart === 'function')) {
          ok = false; detail = 'C2 runtime not ready';
        } else {
          const targetName = args[0] || '';
          let targetLayout = null;
          if (targetName && Array.isArray(bound.layouts_by_index)) {
            targetLayout = bound.layouts_by_index.find((l) => l && l.name && l.name.toLowerCase() === targetName.toLowerCase())
              || bound.layouts_by_index.find((l) => l && l.name && l.name.toLowerCase().includes(targetName.toLowerCase()));
          }
          if (!targetLayout) {
            targetLayout = bound.running_layout || (bound.layouts_by_index && bound.layouts_by_index[0]);
          }
          if (targetLayout && rt && typeof rt.doChangeLayout === 'function') {
            rt.doChangeLayout(targetLayout);
            await waitFrames(10);
            detail = `switched_layout -> ${targetLayout.name}`;
          } else if (registeredC2Fallback && typeof registeredC2Fallback.restart === 'function') {
            registeredC2Fallback.restart(rt);
            await waitFrames(10);
            detail = 'restarted via C2 fallback adapter';
          } else if (root.location && typeof root.location.reload === 'function') {
            root.location.reload();
            detail = 'reloaded_page';
          } else {
            detail = 'restart_game noop (no doChangeLayout or location.reload)';
          }
        }
      } else if (fn === 'wait_ticks') {
        const n = Math.max(1, Math.min(180, parseInt(args[0] || String(quantumConfig.decision_quantum_ticks), 10)));
        await waitFrames(n);
        detail = `waited ${n} ticks`;
      } else {
        ok = false;
        detail = `Unsupported tool: ${fn}`;
      }
    } catch (e) {
      ok = false;
      detail = `Exception: ${String((e && e.message) || e)}`;
    }

    const afterObs = getObservation({ captureFrame: false });
    const receipt = {
      ok,
      step: stepCounter,
      tool_call: raw,
      thought: String(thought || '').slice(0, 120),
      detail,
      layout_before: beforeObs.layout_name,
      layout_after: afterObs.layout_name,
      score_before: beforeObs.detected_score,
      score_after: afterObs.detected_score,
      score_delta: (afterObs.detected_score || 0) - (beforeObs.detected_score || 0),
      lockstep: afterObs.lockstep,
      telemetry: afterObs.telemetry,
      observation: afterObs
    };
    lastActionReceipt = { ok, step: stepCounter, tool_call: raw, detail };
    return receipt;
  }

  function getQuantumConfig() {
    const qMs = quantumConfig.decision_quantum_ticks * clock.frameDtMs;
    return {
      decision_quantum_ticks: quantumConfig.decision_quantum_ticks,
      max_decision_steps: quantumConfig.max_decision_steps,
      quantum_ms: +qMs.toFixed(2),
      max_aps: +(1000 / qMs).toFixed(2),
      max_apm: +(60 / (qMs / 1000)).toFixed(2),
      fps: clock.fps,
      steps_taken: stepCounter,
      steps_remaining: Math.max(0, quantumConfig.max_decision_steps - stepCounter)
    };
  }

  function setQuantumConfig(cfg = {}) {
    if (cfg.decision_quantum_ticks !== undefined) {
      quantumConfig.decision_quantum_ticks = parsePositiveInt(cfg.decision_quantum_ticks, quantumConfig.decision_quantum_ticks, 1, 600);
    }
    if (cfg.max_decision_steps !== undefined) {
      quantumConfig.max_decision_steps = parsePositiveInt(cfg.max_decision_steps, quantumConfig.max_decision_steps, 1, 10000);
    }
    bridgeApi.decision_quantum_ticks = quantumConfig.decision_quantum_ticks;
    bridgeApi.max_decision_steps = quantumConfig.max_decision_steps;
    return getQuantumConfig();
  }

  function isReady() {
    const probe = getRuntimeWithProbe();
    if (!probe.rt) {
      return Boolean(registeredC2Fallback && typeof registeredC2Fallback.getLayout === 'function' && registeredC2Fallback.getLayout(null));
    }
    const bound = bindRuntimeMembers(probe.rt);
    return Boolean(bound.running_layout);
  }

  // ---------------------------------------------------------------------------
  // 9. Public Bridge API (`window.MotionArenaH5Bridge`) + Aliases + PostMessage RPC
  // ---------------------------------------------------------------------------
  const bridgeApi = {
    version: SEMVER,
    bridge: BRIDGE_VERSION,
    bridge_version: BRIDGE_VERSION,
    c2_compat_version: C2_COMPAT_VERSION,
    protocol: PROTOCOL,
    telemetry_schema: TELEMETRY_SCHEMA,
    gameId: GAME_ID,
    decision_quantum_ticks: quantumConfig.decision_quantum_ticks,
    max_decision_steps: quantumConfig.max_decision_steps,

    // Legacy Construct 2 public APIs (100% preserved)
    isReady,
    getObservation,
    executeTool,
    setMuted(flag) {
      root.__MOTIONARENA_MUTED__ = Boolean(flag);
      for (const ctx of clock.trackedAudioContexts) {
        try {
          if (flag && ctx.state === 'running') ctx.suspend().catch(() => {});
          else if (!flag && !clock.paused && ctx.state === 'suspended') ctx.resume().catch(() => {});
        } catch (_) {}
      }
    },

    // LockstepClock APIs (`universal.v2.1`)
    setLockstep(enable, pauseNow = true) {
      return enable ? enableLockstep(pauseNow) : disableLockstep();
    },
    freeze() { return enableLockstep(true); },
    pause() { return enableLockstep(true); },
    resume() { return disableLockstep(); },
    wait,
    stepFrames,
    getLockstepState,
    getClock: getLockstepState,
    getDriftMs,

    // Direct 8-tool convenience wrappers
    click_norm: (nx, ny) => executeTool(`click_norm(${nx}, ${ny})`),
    click_object: (name) => executeTool(`click_object(${JSON.stringify(String(name || ''))})`),
    drag_norm: (x1, y1, x2, y2) => executeTool(`drag_norm(${x1}, ${y1}, ${x2}, ${y2})`),
    press_key: (key, holdMs) => executeTool(`press_key(${JSON.stringify(String(key || 'Space'))}, ${Number(holdMs) || 180})`),
    hold_keys: (keysCsv, frames) => executeTool(`hold_keys(${JSON.stringify(String(keysCsv || 'Space'))}, ${Number(frames) || quantumConfig.decision_quantum_ticks})`),
    run_macro: (steps) => executeTool(`run_macro(${typeof steps === 'string' ? steps : JSON.stringify(steps || [])})`),
    wait_ticks: (n) => executeTool(`wait_ticks(${Number(n) || quantumConfig.decision_quantum_ticks})`),
    restart_game: () => executeTool('restart_game()'),

    // PRNG APIs (`universal.v2.1`)
    setSeed,
    getSeedState,
    restoreRandom,
    nextRandom: () => Math.random(),

    // AssetsPreloadBarrier APIs (`universal.v2.1`)
    waitForAssetsReady,
    getAssetsState,

    // Iso-APM & Telemetry Pulse APIs (`universal.v2.1`)
    getQuantumConfig,
    setQuantumConfig,
    getTelemetryPulse,
    emitTelemetryPulse,
    setTelemetryHook,
    onTelemetryPulse,
    getPulseHistory,

    // Closure-C2 fallback APIs (`universal.v2.1`)
    getC2Probe,
    registerC2Fallback
  };

  root.MotionArenaH5Bridge = bridgeApi;
  root.__MA_BRIDGE_V21__ = bridgeApi;
  root.__MA_BRIDGE_V2__ = bridgeApi;
  root.__MA_BRIDGE__ = bridgeApi;

  if (typeof root.addEventListener === 'function') {
    root.addEventListener('message', async (ev) => {
      const msg = ev && ev.data;
      if (!msg || msg.channel !== 'motionarena:h5:req') return;
      const { reqId, method, args } = msg;
      try {
        let result = null;
        if (method === 'ping') {
          result = {
            ready: isReady(),
            title: (doc && doc.title) || '',
            bridge: BRIDGE_VERSION,
            bridge_version: BRIDGE_VERSION,
            c2_compat_version: C2_COMPAT_VERSION,
            lockstep: getLockstepState(),
            seed: getSeedState(),
            quantum: getQuantumConfig()
          };
        } else if (method === 'getObservation') result = getObservation(args || {});
        else if (method === 'executeTool') result = await executeTool(args.tool_call, args.thought);
        else if (method === 'setLockstep') result = bridgeApi.setLockstep(Boolean(args && args.enable), args ? args.pause !== false : true);
        else if (method === 'pause' || method === 'freeze') result = bridgeApi.pause();
        else if (method === 'resume') result = bridgeApi.resume();
        else if (method === 'getClock') result = getLockstepState();
        else if (method === 'getDriftMs') result = getDriftMs();
        else if (method === 'stepFrames') result = await stepFrames((args && args.frames) || quantumConfig.decision_quantum_ticks);
        else if (method === 'setSeed') result = setSeed(args && args.seed, args || {});
        else if (method === 'getSeedState') result = getSeedState();
        else if (method === 'waitForAssetsReady') result = await waitForAssetsReady(args && args.timeoutMs);
        else if (method === 'getAssetsState') result = getAssetsState();
        else if (method === 'getQuantumConfig') result = getQuantumConfig();
        else if (method === 'getTelemetryPulse') result = getTelemetryPulse();
        else if (method === 'emitTelemetryPulse') result = emitTelemetryPulse(args || {});
        else if (method === 'getPulseHistory') result = getPulseHistory(args && args.limit);
        else if (method === 'getC2Probe') result = getC2Probe();
        else throw new Error('Unknown bridge method: ' + method);
        ev.source && ev.source.postMessage({ channel: 'motionarena:h5:res', reqId, ok: true, result }, '*');
      } catch (e) {
        ev.source && ev.source.postMessage({ channel: 'motionarena:h5:res', reqId, ok: false, error: String((e && e.message) || e) }, '*');
      }
    });
  }

  // Notify parent automatically once Construct 2 runtime finishes booting (native timers, never frozen!)
  let announced = false;
  let bootTimeout = null;
  const bootPoller = Native.setInterval(() => {
    if (isReady()) {
      Native.clearInterval(bootPoller);
      if (bootTimeout !== null) {
        Native.clearTimeout(bootTimeout);
        bootTimeout = null;
      }
      if (!announced && isInIframe) {
        announced = true;
        try {
          root.parent.postMessage({
            channel: 'motionarena:h5:ready',
            bridge_version: BRIDGE_VERSION,
            c2_compat_version: C2_COMPAT_VERSION,
            observation: getObservation({ captureFrame: false })
          }, '*');
        } catch (_) {}
      }
    }
  }, 150);
  if (bootPoller && typeof bootPoller.unref === 'function') bootPoller.unref();
  bootTimeout = Native.setTimeout(() => Native.clearInterval(bootPoller), 25000);
  if (bootTimeout && typeof bootTimeout.unref === 'function') bootTimeout.unref();
})(typeof window !== 'undefined' ? window : globalThis);
