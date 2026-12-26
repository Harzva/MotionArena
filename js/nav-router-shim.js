(function () {
  'use strict';

  var ROOT = typeof window !== 'undefined'
    ? window
    : (typeof globalThis !== 'undefined' ? globalThis : this);
  var DOC = typeof document !== 'undefined'
    ? document
    : (ROOT && ROOT.document ? ROOT.document : null);

  var MA = ROOT.MotionArena = ROOT.MotionArena || {};

  // ---------------------------------------------------------------------------
  // Constants matching schemas/ssot.contract.v1.json
  // ---------------------------------------------------------------------------
  var HUB_ORDER = ['arena', 'leaderboard', 'connect', 'studio'];
  var HUBS = {
    arena: {
      id: 'arena',
      hash: '#arena',
      label: '擂台',
      slotId: 'maSlotArena',
      defaultLegacyView: 'viewArena',
      defaultLegacyTab: 'arena'
    },
    leaderboard: {
      id: 'leaderboard',
      hash: '#leaderboard',
      label: '天梯',
      slotId: 'maSlotLeaderboard',
      defaultLegacyView: 'viewMatrix',
      defaultLegacyTab: 'matrix'
    },
    connect: {
      id: 'connect',
      hash: '#connect',
      label: '接入',
      slotId: 'maSlotConnect',
      defaultLegacyView: 'viewAdapter',
      defaultLegacyTab: 'adapter'
    },
    studio: {
      id: 'studio',
      hash: '#studio',
      label: '工坊',
      slotId: 'maSlotStudio',
      defaultLegacyView: 'viewWemedia',
      defaultLegacyTab: 'wemedia'
    }
  };

  var LEGACY_TABS = ['promo', 'arena', 'matrix', 'top8', 'adapter', 'directory', 'agent', 'wemedia'];
  var LEGACY_TAB_BTN_IDS = {
    tabBtnPromo: 'promo',
    tabBtnArena: 'arena',
    tabBtnMatrix: 'matrix',
    tabBtnTop8: 'top8',
    tabBtnAdapter: 'adapter',
    tabBtnAgent: 'agent',
    tabBtnWemedia: 'wemedia',
    tabBtnDirectory: 'directory'
  };
  var TOP8_SLICES = ['core', 'radar', 'funnel', 'media'];
  var TOP8_SLICE_ALIASES = {
    core: 'core',
    byok: 'core',
    radar: 'radar',
    pareto: 'radar',
    iq: 'radar',
    funnel: 'funnel',
    lobby: 'funnel',
    media: 'media',
    highlights: 'media'
  };
  var TOP8_SLICE_TO_HUB = {
    core: 'connect',
    radar: 'leaderboard',
    funnel: 'arena',
    media: 'studio'
  };

  var THEME_STORAGE_KEY = 'ma_theme_v2';
  var STORAGE_PROBE_KEY = '__ma_storage_probe__';
  var TICKER_INTERVAL_MS = 5000;
  var TICKER_VISIBLE_HUBS = { arena: true, leaderboard: true };

  var IQ_STATUS_MAP = {
    HEALTHY: {
      label: 'IQ 正常',
      aria: '模型智商健康状态：正常，点击查看 IQ 矩阵'
    },
    VERSION_SHIFT: {
      label: '版本漂移',
      aria: '模型智商健康状态：检测到版本漂移，点击查看 IQ 矩阵'
    },
    INFRA_OR_WATCH: {
      label: '观测中',
      aria: '模型智商健康状态：波动或基础设施观测中，点击查看 IQ 矩阵'
    },
    CONFIRMED_DEGRADED: {
      label: '确认降智',
      aria: '模型智商健康状态：确认降智告警，点击查看 IQ 矩阵'
    },
    LOADING: {
      label: 'IQ 待检',
      aria: '模型智商健康状态待检，点击查看 IQ 矩阵'
    }
  };

  // ---------------------------------------------------------------------------
  // Small utility helpers (zero external deps, safe in Node VM)
  // ---------------------------------------------------------------------------
  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function cloneParams(params) {
    var out = {};
    if (!params || typeof params !== 'object') return out;
    var keys = Object.keys(params);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
        out[k] = String(params[k]);
      }
    }
    return out;
  }

  function parseQueryString(qs) {
    var out = {};
    if (!qs) return out;
    var clean = String(qs).replace(/^\?+/, '');
    if (!clean) return out;
    var pairs = clean.split('&');
    for (var i = 0; i < pairs.length; i++) {
      var pair = pairs[i];
      if (!pair) continue;
      var eq = pair.indexOf('=');
      var rawKey = eq >= 0 ? pair.slice(0, eq) : pair;
      var rawVal = eq >= 0 ? pair.slice(eq + 1) : '';
      var key;
      var val;
      try {
        key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
        val = decodeURIComponent(rawVal.replace(/\+/g, ' '));
      } catch (_) {
        key = rawKey;
        val = rawVal;
      }
      if (key) out[key] = val;
    }
    return out;
  }

  function serializeParams(params) {
    var keys = Object.keys(params || {});
    var parts = [];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = params[k];
      if (v === undefined || v === null || v === '') continue;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
    }
    return parts.join('&');
  }

  function buildHash(hubId, params) {
    var hub = HUBS[hubId] || HUBS.arena;
    var qs = serializeParams(params);
    return qs ? (hub.hash + '?' + qs) : hub.hash;
  }

  function normalizeTop8Slice(rawSlice) {
    if (!rawSlice) return null;
    var key = String(rawSlice).trim().toLowerCase();
    return hasOwn(TOP8_SLICE_ALIASES, key) ? TOP8_SLICE_ALIASES[key] : null;
  }

  function dispatchWindowEvent(name, detail) {
    if (!ROOT || typeof ROOT.dispatchEvent !== 'function') return;
    try {
      var CE = typeof ROOT.CustomEvent === 'function'
        ? ROOT.CustomEvent
        : (typeof CustomEvent === 'function' ? CustomEvent : null);
      if (CE) {
        ROOT.dispatchEvent(new CE(name, { detail: detail }));
      }
    } catch (_) {
      // Ignore synthetic event errors in stripped environments.
    }
  }

  function getSearchParam(key) {
    try {
      var loc = ROOT && ROOT.location;
      if (!loc) return '';
      if (loc.search) {
        var sp = parseQueryString(loc.search);
        if (hasOwn(sp, key)) return sp[key];
      }
      if (loc.hash) {
        var h = String(loc.hash);
        var qIdx = h.indexOf('?');
        if (qIdx >= 0) {
          var hp = parseQueryString(h.slice(qIdx + 1));
          if (hasOwn(hp, key)) return hp[key];
        }
      }
    } catch (_) {}
    return '';
  }

  function paramsEqual(a, b) {
    var ka = Object.keys(a || {});
    var kb = Object.keys(b || {});
    if (ka.length !== kb.length) return false;
    for (var i = 0; i < ka.length; i++) {
      var k = ka[i];
      if (!hasOwn(b, k) || String(a[k]) !== String(b[k])) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // 1. safeStorage (localStorage wrapper with seamless in-memory Map fallback)
  // ---------------------------------------------------------------------------
  var memoryStore = typeof Map === 'function' ? new Map() : {
    _data: Object.create(null),
    get: function (k) { return hasOwn(this._data, k) ? this._data[k] : undefined; },
    set: function (k, v) { this._data[k] = v; },
    delete: function (k) { delete this._data[k]; }
  };
  var storageBackend = null;
  var storagePersistent = false;
  var storageProbed = false;

  function probeStorage() {
    if (storageProbed) return storagePersistent;
    storageProbed = true;
    try {
      var ls = ROOT && ROOT.localStorage;
      if (!ls || typeof ls.getItem !== 'function' || typeof ls.setItem !== 'function' || typeof ls.removeItem !== 'function') {
        storageBackend = null;
        storagePersistent = false;
        return false;
      }
      ls.setItem(STORAGE_PROBE_KEY, '1');
      var check = ls.getItem(STORAGE_PROBE_KEY);
      ls.removeItem(STORAGE_PROBE_KEY);
      if (check !== '1') {
        storageBackend = null;
        storagePersistent = false;
        return false;
      }
      storageBackend = ls;
      storagePersistent = true;
      return true;
    } catch (_) {
      storageBackend = null;
      storagePersistent = false;
      return false;
    }
  }

  function degradeToMemory() {
    storageBackend = null;
    storagePersistent = false;
    storageProbed = true;
  }

  var safeStorage = {
    getItem: function (key) {
      var k = String(key);
      if (probeStorage() && storageBackend) {
        try {
          var v = storageBackend.getItem(k);
          return v === undefined ? null : v;
        } catch (_) {
          degradeToMemory();
        }
      }
      var mv = memoryStore.get(k);
      return mv === undefined ? null : mv;
    },
    setItem: function (key, value) {
      var k = String(key);
      var v = String(value);
      if (probeStorage() && storageBackend) {
        try {
          storageBackend.setItem(k, v);
          return;
        } catch (_) {
          degradeToMemory();
        }
      }
      memoryStore.set(k, v);
    },
    removeItem: function (key) {
      var k = String(key);
      if (probeStorage() && storageBackend) {
        try {
          storageBackend.removeItem(k);
          return;
        } catch (_) {
          degradeToMemory();
        }
      }
      memoryStore.delete(k);
    },
    isPersistent: function () {
      return probeStorage();
    }
  };

  // Run initial probe immediately so isPersistent() reflects environment state.
  probeStorage();

  // ---------------------------------------------------------------------------
  // 2. Route resolution & Nav state
  // ---------------------------------------------------------------------------
  function resolveLegacy(rawHashOrTab) {
    var fallback = {
      hub: 'arena',
      hash: '#arena',
      params: {},
      legacyTab: 'arena',
      top8Slice: null
    };

    if (rawHashOrTab === null || rawHashOrTab === undefined) {
      return fallback;
    }

    var raw = String(rawHashOrTab).trim();
    if (!raw) {
      return fallback;
    }

    // Preserve exact tab button ID lookup (e.g. tabBtnMatrix -> matrix)
    var buttonTab = hasOwn(LEGACY_TAB_BTN_IDS, raw) ? LEGACY_TAB_BTN_IDS[raw] : null;
    var working = buttonTab || raw;

    // Strip leading hash character(s)
    working = working.replace(/^#+/, '');
    if (!working) {
      return fallback;
    }

    var qIdx = working.indexOf('?');
    var pathPart = qIdx >= 0 ? working.slice(0, qIdx) : working;
    var queryParams = qIdx >= 0 ? parseQueryString(working.slice(qIdx + 1)) : {};

    var key = pathPart.trim().replace(/^\/+|\/+$/g, '').toLowerCase();
    // Handle nested tabBtn* case-insensitively just in case
    if (key.indexOf('tabbtn') === 0) {
      var btnKeys = Object.keys(LEGACY_TAB_BTN_IDS);
      for (var bi = 0; bi < btnKeys.length; bi++) {
        if (btnKeys[bi].toLowerCase() === key) {
          key = LEGACY_TAB_BTN_IDS[btnKeys[bi]];
          break;
        }
      }
    }

    var hub = null;
    var legacyTab = null;
    var top8Slice = null;
    var baseParams = {};

    // Arena hub
    if (key === 'home' || key === 'promo') {
      hub = 'arena';
      legacyTab = 'promo';
    } else if (key === 'arena' || key === 'battle') {
      hub = 'arena';
      legacyTab = 'arena';
    } else if (key === 'top8/funnel' || key === 'top8-funnel') {
      hub = 'arena';
      legacyTab = 'top8';
      top8Slice = 'funnel';
      baseParams.slice = 'funnel';

    // Leaderboard hub
    } else if (key === 'matrix' || key === 'ladder' || key === 'leaderboard' || key === 'benchmark') {
      hub = 'leaderboard';
      var reqMode = queryParams.mode ? String(queryParams.mode).toLowerCase() : '';
      if (reqMode === 'radar') {
        legacyTab = 'top8';
        top8Slice = 'radar';
      } else {
        legacyTab = 'matrix';
        baseParams.mode = 'stage';
      }
    } else if (key === 'top8') {
      var qSlice = normalizeTop8Slice(queryParams.slice);
      if (qSlice && qSlice !== 'radar') {
        hub = TOP8_SLICE_TO_HUB[qSlice];
        legacyTab = 'top8';
        top8Slice = qSlice;
        baseParams.slice = qSlice;
      } else {
        hub = 'leaderboard';
        legacyTab = 'top8';
        top8Slice = 'radar';
        baseParams.mode = 'radar';
      }
    } else if (key === 'top8/radar' || key === 'top8-radar') {
      hub = 'leaderboard';
      legacyTab = 'top8';
      top8Slice = 'radar';
      baseParams.mode = 'radar';
      baseParams.tab = 'pareto';
    } else if (key === 'iq') {
      hub = 'leaderboard';
      legacyTab = 'top8';
      top8Slice = 'radar';
      baseParams.mode = 'radar';
      baseParams.tab = 'iq';

    // Connect hub
    } else if (key === 'adapter' || key === 'bench' || key === 'connect') {
      hub = 'connect';
      legacyTab = 'adapter';
    } else if (key === 'agent' || key === 'prompts') {
      hub = 'connect';
      legacyTab = 'agent';
    } else if (key === 'top8/core' || key === 'top8-byok') {
      hub = 'connect';
      legacyTab = 'top8';
      top8Slice = 'core';
      baseParams.slice = 'core';

    // Studio hub
    } else if (key === 'studio' || key === 'hub' || key === 'wemedia') {
      hub = 'studio';
      legacyTab = 'wemedia';
    } else if (key === 'directory' || key === 'repos' || key === 'opensource') {
      hub = 'studio';
      legacyTab = 'directory';
    } else if (key === 'top8/media' || key === 'top8-media') {
      hub = 'studio';
      legacyTab = 'top8';
      top8Slice = 'media';
      baseParams.slice = 'media';

    // Generic #top8/<slice> or #top8-<slice> normalization
    } else if (key.indexOf('top8/') === 0 || key.indexOf('top8-') === 0) {
      var rawSlice = key.slice(5).split(/[/?#]/)[0];
      var normSlice = normalizeTop8Slice(rawSlice) || 'radar';
      hub = TOP8_SLICE_TO_HUB[normSlice] || 'leaderboard';
      legacyTab = 'top8';
      top8Slice = normSlice;
      if (normSlice === 'radar') {
        baseParams.mode = 'radar';
      } else {
        baseParams.slice = normSlice;
      }
    } else {
      return fallback;
    }

    var mergedParams = cloneParams(baseParams);
    var qKeys = Object.keys(queryParams);
    for (var qi = 0; qi < qKeys.length; qi++) {
      var qk = qKeys[qi];
      if (queryParams[qk] !== undefined && queryParams[qk] !== null && queryParams[qk] !== '') {
        mergedParams[qk] = String(queryParams[qk]);
      }
    }

    return {
      hub: hub,
      hash: buildHash(hub, mergedParams),
      params: mergedParams,
      legacyTab: legacyTab,
      top8Slice: top8Slice
    };
  }

  function makePublicState(internal) {
    var hubMeta = HUBS[internal.hub] || HUBS.arena;
    return {
      hub: hubMeta.id,
      hash: internal.hash,
      label: hubMeta.label,
      slotId: hubMeta.slotId,
      defaultLegacyView: hubMeta.defaultLegacyView,
      params: cloneParams(internal.params),
      legacyTab: internal.legacyTab,
      top8Slice: internal.top8Slice || null
    };
  }

  var state = {
    hub: 'arena',
    hash: '#arena',
    params: {},
    legacyTab: 'arena',
    top8Slice: null
  };

  var listeners = [];
  var lifecycles = [];
  var origSwitchTab = null;
  var switchTabWrapped = false;
  var inTransition = false;
  var inOrigSwitchTab = false;
  var initialized = false;

  function findLifecycleSlot(hubId) {
    if (!DOC || typeof DOC.getElementById !== 'function') return null;
    var meta = HUBS[hubId];
    return meta ? DOC.getElementById(meta.slotId) : null;
  }

  function registerLifecycle(id, lifecycle) {
    if (!id || !lifecycle || typeof lifecycle !== 'object') {
      return function () {};
    }
    var key = String(id);
    var targetHub = hasOwn(HUBS, lifecycle.hub)
      ? lifecycle.hub
      : (hasOwn(HUBS, key) ? key : null);
    var entry = {
      id: key,
      hub: targetHub,
      mount: typeof lifecycle.mount === 'function' ? lifecycle.mount : null,
      unmount: typeof lifecycle.unmount === 'function' ? lifecycle.unmount : null
    };

    var replaced = false;
    for (var i = 0; i < lifecycles.length; i++) {
      if (lifecycles[i].id === key) {
        lifecycles[i] = entry;
        replaced = true;
        break;
      }
    }
    if (!replaced) lifecycles.push(entry);

    return function unregister() {
      for (var j = lifecycles.length - 1; j >= 0; j--) {
        if (lifecycles[j] === entry) {
          lifecycles.splice(j, 1);
        }
      }
    };
  }

  function runLifecycles(phase, hubId, prevState, nextState) {
    var slot = findLifecycleSlot(hubId);
    var snapshot = phase === 'unmount' ? prevState : nextState;
    for (var i = 0; i < lifecycles.length; i++) {
      var item = lifecycles[i];
      if (!item || (item.hub !== hubId && item.id !== hubId)) continue;
      var fn = phase === 'unmount' ? item.unmount : item.mount;
      if (typeof fn !== 'function') continue;
      try {
        fn(slot, snapshot);
      } catch (_) {
        // Keep router resilient if a view module throws during mount/unmount.
      }
    }
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return function () {};
    listeners.push(fn);
    return function unsubscribe() {
      var idx = listeners.indexOf(fn);
      if (idx >= 0) listeners.splice(idx, 1);
    };
  }

  function notifyListeners(nextState, prevState) {
    var list = listeners.slice();
    for (var i = 0; i < list.length; i++) {
      try {
        list[i](nextState, prevState);
      } catch (_) {
        // Isolate listener failures.
      }
    }
  }

  function isRadarV2Present() {
    if (ROOT && ROOT.MotionArenaV2 && ROOT.MotionArenaV2.leaderboard) {
      return true;
    }
    if (ROOT && (ROOT.MotionArenaLeaderboardUnified || ROOT.MotionArenaIqRadar)) {
      return true;
    }
    if (MA && (MA.LeaderboardUnified || MA.IqRadar || MA.leaderboardUnified || MA.iqRadar)) {
      return true;
    }
    if (DOC && typeof DOC.getElementById === 'function') {
      var slot = DOC.getElementById('maSlotLeaderboard');
      if (slot && slot.children && slot.children.length > 0) {
        return true;
      }
    }
    return false;
  }

  var activeV2MountedHub = null;

  function resolveV2ApiBase() {
    try {
      if (ROOT && ROOT.location && /^https?:$/.test(String(ROOT.location.protocol || ''))) {
        return String(ROOT.location.origin || '').replace(/\/+$/, '');
      }
    } catch (_) {}
    return '';
  }

  function getV2Widget(hubId) {
    var v2 = ROOT && ROOT.MotionArenaV2;
    if (!v2 || typeof v2 !== 'object') return null;
    if (hubId === 'leaderboard' && v2.leaderboard && typeof v2.leaderboard.mount === 'function') return v2.leaderboard;
    if (hubId === 'connect' && v2.connect && typeof v2.connect.mount === 'function') return v2.connect;
    if (hubId === 'studio' && v2.studio && typeof v2.studio.mount === 'function') return v2.studio;
    return null;
  }

  function hideSupersededLegacyViews(hubId) {
    if (!DOC || typeof DOC.getElementById !== 'function') return;
    var map = {
      leaderboard: ['viewMatrix', 'viewLeaderboard', 'viewTop8'],
      connect: ['viewAdapter', 'viewAgent', 'viewTop8'],
      studio: ['viewWemedia', 'viewDirectory', 'viewTop8'],
      arena: ['viewLeaderboard']
    };
    var ids = map[hubId] || [];
    for (var i = 0; i < ids.length; i++) {
      var el = DOC.getElementById(ids[i]);
      if (el && el.classList && typeof el.classList.add === 'function') {
        el.classList.add('hidden');
      }
    }
  }

  function syncV2WidgetMount(nextInternal, hubChanged) {
    if (!DOC || typeof DOC.getElementById !== 'function') return;
    if (activeV2MountedHub && (hubChanged || activeV2MountedHub !== nextInternal.hub)) {
      var prevWidget = getV2Widget(activeV2MountedHub);
      if (prevWidget && typeof prevWidget.unmount === 'function') {
        try { prevWidget.unmount(); } catch (_) {}
      }
      activeV2MountedHub = null;
    }

    var hubId = nextInternal.hub;
    var widget = getV2Widget(hubId);
    if (!widget) {
      if (hubId === 'arena') hideSupersededLegacyViews('arena');
      return;
    }

    var slot = findLifecycleSlot(hubId);
    if (!slot) return;
    if (slot.classList && typeof slot.classList.remove === 'function') {
      slot.classList.remove('hidden');
    }

    var mode = (nextInternal.params && nextInternal.params.mode) || (nextInternal.params && nextInternal.params.tab === 'iq' ? 'radar' : 'stage');
    var tab = (nextInternal.params && nextInternal.params.tab) || (hubId === 'studio' ? 'media' : (mode === 'radar' ? 'pareto' : 'standings'));
    var mountOpts = {
      mode: mode,
      tab: tab,
      theme: currentTheme,
      apiBase: resolveV2ApiBase()
    };

    try {
      if (activeV2MountedHub === hubId && slot.children && slot.children.length > 0) {
        if (typeof widget.setMode === 'function' && hubId === 'leaderboard') {
          widget.setMode(mode);
        }
        if (typeof widget.setTab === 'function') {
          widget.setTab(tab);
        }
      } else {
        widget.mount(slot, mountOpts);
        activeV2MountedHub = hubId;
      }
      if (slot.children && slot.children.length > 0) {
        hideSupersededLegacyViews(hubId);
      }
    } catch (_) {}
  }

  function syncPrimaryNavDOM(hubId) {
    if (!DOC || typeof DOC.getElementById !== 'function') return;
    var nav = DOC.getElementById('maPrimaryNav');
    if (!nav || typeof nav.querySelectorAll !== 'function') return;
    var buttons = nav.querySelectorAll('[data-ma-hub]');
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      var isActive = btn.getAttribute('data-ma-hub') === hubId;
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      btn.setAttribute('tabindex', isActive ? '0' : '-1');
      if (isActive) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
      if (btn.classList && typeof btn.classList.toggle === 'function') {
        btn.classList.toggle('is-active', isActive);
      }
    }
  }

  function syncMountSlotsDOM(hubId) {
    if (!DOC || typeof DOC.getElementById !== 'function') return;
    for (var i = 0; i < HUB_ORDER.length; i++) {
      var id = HUB_ORDER[i];
      var slot = DOC.getElementById(HUBS[id].slotId);
      if (!slot) continue;
      var active = id === hubId;
      if (slot.classList && typeof slot.classList.toggle === 'function') {
        slot.classList.toggle('hidden', !active);
      }
      slot.setAttribute('data-active', active ? 'true' : 'false');
    }
  }

  function syncLegacyViewsFallback(legacyTab) {
    if (!DOC || typeof DOC.getElementById !== 'function') return;
    for (var i = 0; i < LEGACY_TABS.length; i++) {
      var t = LEGACY_TABS[i];
      var viewId = 'view' + t.charAt(0).toUpperCase() + t.slice(1);
      var el = DOC.getElementById(viewId);
      if (el && el.classList && typeof el.classList.toggle === 'function') {
        el.classList.toggle('hidden', t !== legacyTab);
      }
    }
    var host = ROOT && ROOT.MotionArenaTop8Host;
    if (host) {
      try {
        if (legacyTab === 'top8' && typeof host.activate === 'function') {
          host.activate();
        } else if (legacyTab !== 'top8' && typeof host.deactivate === 'function') {
          host.deactivate();
        }
      } catch (_) {}
    }
  }

  function updateBrowserHash(targetHash, replace) {
    if (!ROOT || !targetHash) return;
    var loc = ROOT.location;
    var hist = ROOT.history;
    try {
      if (loc && String(loc.hash || '') === targetHash) return;
      if (hist) {
        if (replace && typeof hist.replaceState === 'function') {
          hist.replaceState(null, '', targetHash);
          return;
        }
        if (!replace && typeof hist.pushState === 'function') {
          hist.pushState(null, '', targetHash);
          return;
        }
      }
      if (loc) {
        loc.hash = targetHash;
      }
    } catch (_) {
      try {
        if (loc) loc.hash = targetHash;
      } catch (__) {}
    }
  }

  function shouldActivateTop8Host(resolved, rawRoute) {
    if (resolved.legacyTab !== 'top8') return false;
    var rawLower = typeof rawRoute === 'string' ? rawRoute.trim().toLowerCase() : '';
    var explicitTop8Route = rawLower.indexOf('#top8') === 0 ||
      rawLower.indexOf('top8/') === 0 ||
      rawLower.indexOf('top8-') === 0 ||
      rawLower === 'top8' ||
      rawLower === 'tabbtntop8';
    if (explicitTop8Route) return true;
    if (resolved.hub !== 'leaderboard') return true;
    return !isRadarV2Present();
  }

  function applyLegacyView(resolved, rawRoute, canonicalHash) {
    var wantTop8 = shouldActivateTop8Host(resolved, rawRoute);
    var effectiveLegacyTab = resolved.legacyTab;
    if (resolved.legacyTab === 'top8' && !wantTop8 && resolved.hub === 'leaderboard') {
      effectiveLegacyTab = 'matrix';
    }

    var host = ROOT && ROOT.MotionArenaTop8Host;
    var targetSlice = TOP8_SLICES.indexOf(resolved.top8Slice) >= 0 ? resolved.top8Slice : 'radar';

    if (wantTop8 && host && typeof host.switchSlice === 'function') {
      try {
        host.switchSlice(targetSlice);
      } catch (_) {}
    }

    if (typeof origSwitchTab === 'function' && !inOrigSwitchTab) {
      inOrigSwitchTab = true;
      try {
        origSwitchTab(effectiveLegacyTab);
      } catch (_) {
        syncLegacyViewsFallback(effectiveLegacyTab);
      } finally {
        inOrigSwitchTab = false;
      }
    } else {
      syncLegacyViewsFallback(effectiveLegacyTab);
    }

    if (wantTop8 && canonicalHash) {
      // Keep canonical v2 hash intact if MotionArenaTop8Host.switchSlice rewrote it.
      updateBrowserHash(canonicalHash, true);
    }
  }

  function go(route, opts) {
    var options = opts && typeof opts === 'object' ? opts : {};
    var routeInput = route;

    if (route && typeof route === 'object') {
      var hubKey = route.hub && hasOwn(HUBS, route.hub) ? route.hub : 'arena';
      var objParams = cloneParams(route.params);
      routeInput = buildHash(hubKey, objParams);
    }

    var resolved = resolveLegacy(routeInput);
    if (options.params && typeof options.params === 'object') {
      var extraKeys = Object.keys(options.params);
      for (var i = 0; i < extraKeys.length; i++) {
        var ek = extraKeys[i];
        var ev = options.params[ek];
        if (ev === null || ev === undefined || ev === '') {
          delete resolved.params[ek];
        } else {
          resolved.params[ek] = String(ev);
        }
      }
      if (resolved.hub === 'leaderboard' && resolved.params.mode === 'radar') {
        resolved.legacyTab = 'top8';
        resolved.top8Slice = 'radar';
      } else if (resolved.hub === 'leaderboard' && resolved.params.mode === 'stage' && !resolved.top8Slice) {
        resolved.legacyTab = 'matrix';
      }
      resolved.hash = buildHash(resolved.hub, resolved.params);
    }

    var hubChanged = state.hub !== resolved.hub;
    var hashChanged = state.hash !== resolved.hash;
    var legacyChanged = state.legacyTab !== resolved.legacyTab || state.top8Slice !== resolved.top8Slice;
    var paramsChanged = !paramsEqual(state.params, resolved.params);
    var changed = hubChanged || hashChanged || legacyChanged || paramsChanged;

    if (initialized && !changed && !options.force) {
      return makePublicState(state);
    }

    if (inTransition) {
      return makePublicState(state);
    }

    var prevState = makePublicState(state);
    var nextInternal = {
      hub: resolved.hub,
      hash: resolved.hash,
      params: cloneParams(resolved.params),
      legacyTab: resolved.legacyTab,
      top8Slice: resolved.top8Slice || null
    };
    var nextState = makePublicState(nextInternal);

    inTransition = true;
    try {
      if (initialized && hubChanged) {
        runLifecycles('unmount', prevState.hub, prevState, nextState);
      }

      state = nextInternal;

      if (!options.fromHashChange) {
        updateBrowserHash(nextInternal.hash, Boolean(options.replace));
      }

      syncPrimaryNavDOM(nextInternal.hub);
      syncMountSlotsDOM(nextInternal.hub);

      if (!options.skipLegacySync) {
        applyLegacyView(nextInternal, routeInput, nextInternal.hash);
      }

      syncV2WidgetMount(nextInternal, hubChanged);
      updateTickerVisibilityAndState();

      if (hubChanged || !initialized) {
        runLifecycles('mount', nextInternal.hub, prevState, nextState);
      }

      initialized = true;
    } finally {
      inTransition = false;
    }

    if (!options.silent) {
      notifyListeners(nextState, prevState);
      dispatchWindowEvent('motionarena:navchange', {
        prev: prevState,
        next: nextState,
        hubChanged: hubChanged
      });
    }

    return makePublicState(state);
  }

  function getState() {
    return makePublicState(state);
  }

  function wrapSwitchTabOnce() {
    if (!ROOT || typeof ROOT.switchTab !== 'function') return;
    if (switchTabWrapped || ROOT.switchTab.__maWrapped) return;
    origSwitchTab = ROOT.switchTab;
    var wrapped = function (tab) {
      if (inOrigSwitchTab) {
        return undefined;
      }
      if (inTransition) {
        inOrigSwitchTab = true;
        try {
          return origSwitchTab.apply(this, arguments);
        } finally {
          inOrigSwitchTab = false;
        }
      }
      return go(tab, { replace: false });
    };
    wrapped.__maWrapped = true;
    ROOT.switchTab = wrapped;
    switchTabWrapped = true;
  }

  // ---------------------------------------------------------------------------
  // 3. Header #iq Health Pulse Pill (#maHeaderIqPill)
  // ---------------------------------------------------------------------------
  function resolveIqPayload(explicitPayload) {
    var payload = explicitPayload && typeof explicitPayload === 'object'
      ? explicitPayload
      : (ROOT && ROOT.MA_IQ && typeof ROOT.MA_IQ === 'object' ? ROOT.MA_IQ : null);
    if (!payload) return { status: 'LOADING', alertCount: 0 };
    var rawStatus = String(payload.overall_status || '').trim().toUpperCase();
    var status = hasOwn(IQ_STATUS_MAP, rawStatus) ? rawStatus : 'LOADING';
    var alertCount = Array.isArray(payload.alerts) ? payload.alerts.length : 0;
    return { status: status, alertCount: alertCount };
  }

  function refreshIqPill(explicitPayload) {
    if (!DOC || typeof DOC.getElementById !== 'function') return;
    var pill = DOC.getElementById('maHeaderIqPill');
    if (!pill) return;
    var info = resolveIqPayload(explicitPayload);
    var meta = IQ_STATUS_MAP[info.status] || IQ_STATUS_MAP.LOADING;
    var aria = meta.aria;
    if (info.alertCount > 0 && (info.status === 'CONFIRMED_DEGRADED' || info.status === 'INFRA_OR_WATCH' || info.status === 'VERSION_SHIFT')) {
      aria = aria.replace('，点击', '（' + info.alertCount + ' 项告警），点击');
    }
    pill.setAttribute('data-iq-status', info.status);
    pill.setAttribute('aria-label', aria);
    pill.setAttribute('title', aria);
    var textEl = typeof pill.querySelector === 'function' ? pill.querySelector('.ma-iq-text') : null;
    if (textEl) {
      textEl.textContent = meta.label;
    } else {
      pill.textContent = meta.label;
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Theme Toggle (#maThemeToggleBtn) & window.MotionArena.Theme
  // ---------------------------------------------------------------------------
  var currentTheme = 'light';
  var syncingTop8Theme = false;

  function detectInitialTheme() {
    var qTheme = String(getSearchParam('theme') || '').trim().toLowerCase();
    if (qTheme === 'dark' || qTheme === 'light') {
      return qTheme;
    }
    var saved = String(safeStorage.getItem(THEME_STORAGE_KEY) || '').trim().toLowerCase();
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
    return 'light';
  }

  function applyTheme(nextTheme, opts) {
    var options = opts && typeof opts === 'object' ? opts : {};
    var normalized = nextTheme === 'dark' ? 'dark' : 'light';
    currentTheme = normalized;

    if (options.persist !== false) {
      safeStorage.setItem(THEME_STORAGE_KEY, normalized);
    }

    if (DOC && DOC.documentElement) {
      DOC.documentElement.setAttribute('data-theme', normalized);
      if (DOC.documentElement.classList && typeof DOC.documentElement.classList.toggle === 'function') {
        DOC.documentElement.classList.toggle('dark', normalized === 'dark');
      }
    }

    if (DOC && typeof DOC.getElementById === 'function') {
      var btn = DOC.getElementById('maThemeToggleBtn');
      if (btn) {
        var isDark = normalized === 'dark';
        btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
        btn.setAttribute('aria-label', isDark ? '切换到浅色 Codex 主题' : '切换到深色 Carbon 主题');
        btn.setAttribute('title', isDark ? '切换到浅色模式' : '切换到深色模式');
        btn.textContent = isDark ? '浅色' : '深色';
      }
    }

    var host = ROOT && ROOT.MotionArenaTop8Host;
    if (host && typeof host.setTheme === 'function' && !syncingTop8Theme) {
      syncingTop8Theme = true;
      try {
        host.setTheme(normalized);
      } catch (_) {
      } finally {
        syncingTop8Theme = false;
      }
    }

    if (!options.silent) {
      dispatchWindowEvent('motionarena:themechange', { theme: normalized });
    }
    return normalized;
  }

  var Theme = {
    get: function () {
      return currentTheme;
    },
    set: function (nextTheme, opts) {
      return applyTheme(nextTheme, opts);
    },
    toggle: function () {
      return applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
    }
  };

  // ---------------------------------------------------------------------------
  // 5. Lightweight Ghost Ticker (#maGhostTicker) — 0 req/min, pauses when hidden
  // ---------------------------------------------------------------------------
  var tickerIndex = 0;
  var tickerTimer = null;
  var reducedMotionQuery = null;

  function getTickerFrames() {
    var ssot = ROOT && ROOT.MA_SSOT;
    if (!ssot || !Array.isArray(ssot.ghost_ticker_frames)) return [];
    return ssot.ghost_ticker_frames;
  }

  function isReducedMotion() {
    try {
      if (!reducedMotionQuery && ROOT && typeof ROOT.matchMedia === 'function') {
        reducedMotionQuery = ROOT.matchMedia('(prefers-reduced-motion: reduce)');
      }
      return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
    } catch (_) {
      return false;
    }
  }

  function stopTickerTimer() {
    if (tickerTimer !== null) {
      clearInterval(tickerTimer);
      tickerTimer = null;
    }
  }

  function extractTickerParts(frame) {
    if (typeof frame === 'string') {
      return { text: frame, meta: '' };
    }
    if (!frame || typeof frame !== 'object') {
      return { text: '', meta: '' };
    }
    var text = frame.tick_label_zh ||
      frame.headline_zh ||
      frame.text ||
      frame.title ||
      frame.headline ||
      frame.summary ||
      frame.label ||
      '';
    if (!text) {
      var pieces = [];
      if (frame.game_name_zh) pieces.push(String(frame.game_name_zh));
      else if (frame.game) pieces.push(String(frame.game));
      if (frame.winner) pieces.push(String(frame.winner) + ' 胜出');
      else if (frame.matchup) pieces.push(String(frame.matchup));
      else if (frame.message) pieces.push(String(frame.message));
      text = pieces.join(' · ');
    }
    var meta = frame.meta || frame.badge || frame.delta || frame.score || frame.tag || '';
    if (!meta) {
      var metaParts = [];
      if (frame.topology) metaParts.push(String(frame.topology));
      if (frame.total_turns !== undefined && frame.total_turns !== null && frame.total_turns !== '') {
        metaParts.push(String(frame.total_turns) + 'T');
      }
      if (frame.rule_semver) metaParts.push('v' + String(frame.rule_semver).replace(/^v/i, ''));
      meta = metaParts.length ? metaParts.join(' · ') : (frame.timestamp || '');
    }
    return {
      text: String(text || ''),
      meta: String(meta || '')
    };
  }

  function renderTickerFrame(idx) {
    if (!DOC || typeof DOC.getElementById !== 'function') return;
    var frames = getTickerFrames();
    if (!frames.length) return;
    var safeIdx = ((idx % frames.length) + frames.length) % frames.length;
    var parts = extractTickerParts(frames[safeIdx]);
    var textEl = DOC.getElementById('maGhostTickerText');
    var metaEl = DOC.getElementById('maGhostTickerMeta');
    if (textEl) textEl.textContent = parts.text;
    if (metaEl) metaEl.textContent = parts.meta;
  }

  function updateTickerVisibilityAndState() {
    if (!DOC || typeof DOC.getElementById !== 'function') {
      stopTickerTimer();
      return;
    }
    var bar = DOC.getElementById('maGhostTicker');
    var frames = getTickerFrames();
    var hasFrames = frames.length > 0;
    var showOnHub = Boolean(hasOwn(TICKER_VISIBLE_HUBS, state.hub));
    var shouldShow = hasFrames && showOnHub;

    if (bar) {
      bar.setAttribute('data-empty', hasFrames ? 'false' : 'true');
      if (bar.classList && typeof bar.classList.toggle === 'function') {
        bar.classList.toggle('hidden', !shouldShow);
      }
    }

    stopTickerTimer();
    if (!shouldShow) return;

    if (isReducedMotion()) {
      tickerIndex = 0;
      renderTickerFrame(0);
      return;
    }

    if (tickerIndex >= frames.length) tickerIndex = 0;
    renderTickerFrame(tickerIndex);

    if (frames.length > 1 && !DOC.hidden) {
      tickerTimer = setInterval(function () {
        if (DOC.hidden) {
          stopTickerTimer();
          return;
        }
        var currentFrames = getTickerFrames();
        if (currentFrames.length <= 1 || !hasOwn(TICKER_VISIBLE_HUBS, state.hub) || isReducedMotion()) {
          stopTickerTimer();
          return;
        }
        tickerIndex = (tickerIndex + 1) % currentFrames.length;
        renderTickerFrame(tickerIndex);
      }, TICKER_INTERVAL_MS);
    }
  }

  // ---------------------------------------------------------------------------
  // 6. DOM event wiring & boot
  // ---------------------------------------------------------------------------
  var domBound = false;

  function bindDomEvents() {
    if (domBound || !DOC || typeof DOC.getElementById !== 'function') return;
    domBound = true;

    // Primary 4-hub navigation click + keyboard arrows
    var nav = DOC.getElementById('maPrimaryNav');
    if (nav && typeof nav.addEventListener === 'function') {
      nav.addEventListener('click', function (ev) {
        var btn = ev.target && typeof ev.target.closest === 'function'
          ? ev.target.closest('[data-ma-hub]')
          : null;
        if (!btn) return;
        if (typeof ev.preventDefault === 'function') ev.preventDefault();
        var hubId = btn.getAttribute('data-ma-hub');
        var href = btn.getAttribute('data-href') || ('#' + hubId);
        go(href, { replace: false });
      });

      nav.addEventListener('keydown', function (ev) {
        var key = ev.key;
        if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;
        var btn = ev.target && typeof ev.target.closest === 'function'
          ? ev.target.closest('[data-ma-hub]')
          : null;
        if (!btn) return;
        var buttons = nav.querySelectorAll('[data-ma-hub]');
        var idx = -1;
        for (var i = 0; i < buttons.length; i++) {
          if (buttons[i] === btn) {
            idx = i;
            break;
          }
        }
        if (idx < 0 || !buttons.length) return;
        var nextIdx = idx;
        if (key === 'ArrowRight') nextIdx = (idx + 1) % buttons.length;
        else if (key === 'ArrowLeft') nextIdx = (idx - 1 + buttons.length) % buttons.length;
        else if (key === 'Home') nextIdx = 0;
        else if (key === 'End') nextIdx = buttons.length - 1;
        if (typeof ev.preventDefault === 'function') ev.preventDefault();
        var target = buttons[nextIdx];
        var nextHub = target.getAttribute('data-ma-hub');
        var nextHref = target.getAttribute('data-href') || ('#' + nextHub);
        go(nextHref, { replace: false });
        if (typeof target.focus === 'function') target.focus();
      });
    }

    // Header IQ health pulse pill click
    var iqPill = DOC.getElementById('maHeaderIqPill');
    if (iqPill && typeof iqPill.addEventListener === 'function') {
      iqPill.addEventListener('click', function (ev) {
        if (typeof ev.preventDefault === 'function') ev.preventDefault();
        go('#leaderboard?mode=radar&tab=iq', { replace: false });
      });
    }

    // Theme toggle button click
    var themeBtn = DOC.getElementById('maThemeToggleBtn');
    if (themeBtn && typeof themeBtn.addEventListener === 'function') {
      themeBtn.addEventListener('click', function () {
        Theme.toggle();
      });
    }

    // Capturing proxy for hidden .legacy-nav-shim buttons (tabBtnPromo..tabBtnDirectory)
    if (typeof DOC.addEventListener === 'function') {
      DOC.addEventListener('click', function (ev) {
        if (inTransition) return;
        var target = ev.target && typeof ev.target.closest === 'function'
          ? ev.target.closest('.legacy-nav-shim [data-tab], .legacy-nav-shim .tab-btn')
          : null;
        if (!target) return;
        var legacyTab = target.getAttribute('data-tab') || target.id;
        if (legacyTab) {
          if (typeof ev.stopImmediatePropagation === 'function') {
            ev.stopImmediatePropagation();
          }
          go(legacyTab, { replace: false });
        }
      }, true);

      DOC.addEventListener('visibilitychange', function () {
        if (DOC.hidden) {
          stopTickerTimer();
        } else {
          updateTickerVisibilityAndState();
        }
      });
    }

    if (ROOT && typeof ROOT.addEventListener === 'function') {
      ROOT.addEventListener('hashchange', function () {
        if (inTransition) return;
        var rawHash = ROOT.location ? String(ROOT.location.hash || '') : '';
        go(rawHash || '#arena', { fromHashChange: true, replace: true });
      });

      ROOT.addEventListener('motionarena:iq-updated', function (ev) {
        refreshIqPill(ev && ev.detail);
      });

      ROOT.addEventListener('motionarena:ssot-updated', function () {
        tickerIndex = 0;
        updateTickerVisibilityAndState();
      });
    }

    try {
      if (ROOT && typeof ROOT.matchMedia === 'function') {
        reducedMotionQuery = ROOT.matchMedia('(prefers-reduced-motion: reduce)');
        if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
          reducedMotionQuery.addEventListener('change', updateTickerVisibilityAndState);
        } else if (reducedMotionQuery && typeof reducedMotionQuery.addListener === 'function') {
          reducedMotionQuery.addListener(updateTickerVisibilityAndState);
        }
      }
    } catch (_) {}
  }

  function resolveInitialRoute() {
    var loc = ROOT && ROOT.location;
    if (!loc) return '#arena';
    var h = String(loc.hash || '').trim();
    if (h && h !== '#') return h;

    var qTab = String(getSearchParam('tab') || '').trim().toLowerCase();
    var qSlice = normalizeTop8Slice(getSearchParam('slice'));
    if (qTab === 'top8') {
      return qSlice ? ('#top8/' + qSlice) : '#top8';
    }
    if (qSlice) {
      return '#top8/' + qSlice;
    }
    if (qTab) {
      return qTab;
    }
    if (String(getSearchParam('home') || '') === '1') {
      return '#promo';
    }
    return '#arena';
  }

  function init() {
    wrapSwitchTabOnce();
    applyTheme(detectInitialTheme(), { persist: false, silent: true });
    bindDomEvents();
    refreshIqPill();
    var initialRoute = resolveInitialRoute();
    go(initialRoute, { replace: true, fromHashChange: false });
    if (ROOT && typeof ROOT.setTimeout === 'function') {
      ROOT.setTimeout(function () {
        if (state && state.hub) {
          syncV2WidgetMount(state, false);
          refreshIqPill();
        }
      }, 60);
    }
  }

  // Expose public APIs
  MA.safeStorage = safeStorage;
  MA.Theme = Theme;
  MA.Nav = {
    go: go,
    getState: getState,
    onChange: onChange,
    resolveLegacy: resolveLegacy,
    registerLifecycle: registerLifecycle
  };

  if (DOC) {
    if (DOC.readyState === 'loading' && typeof DOC.addEventListener === 'function') {
      DOC.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
      init();
    }
  } else {
    // Pure Node VM initialization (no DOM)
    applyTheme(detectInitialTheme(), { persist: false, silent: true });
    go(resolveInitialRoute(), { replace: true, skipLegacySync: true, silent: true });
  }
})();
