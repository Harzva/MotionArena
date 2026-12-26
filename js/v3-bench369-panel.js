/* MotionArena Bench-369 Coverage & Wave-Scoring Panel (v3.1.0)
 * Pure classic IIFE, zero ES import/export, zero external dependencies.
 * Registers window.MotionArenaV3.bench369Panel
 * Palette: Codex Gray (light) + Carbon (dark) + forced-colors: active.
 * Zero dark/military/olive hues, zero emojis, zero hidden-until-JS pre-hide,
 * borderless controls, radius <= 8px, tabular-nums, no embedded search fields.
 */
(function (root) {
  'use strict';

  if (!root) return;
  root.MotionArenaV3 = root.MotionArenaV3 || {};

  var VERSION = '3.1.0';
  var STYLE_ID = 'ma-bench369-panel-style';
  var DRAWER_HOST_ID = 'ma-bench369-drawer-host';
  var FILTER_EVENT_NAME = 'ma:bench369-filter';
  var COPY_RESET_MS = 1800;

  var CANONICAL_DIMENSIONS = [
    { id: 'arithmetic_planning', label_zh: '算血规划与符号搜索', short_zh: '算血规划' },
    { id: 'realtime_spatial_micro', label_zh: '实时空间与微操控制', short_zh: '实时微操' },
    { id: 'spatial_network_planning', label_zh: '网络路由与空间布局', short_zh: '网络布局' },
    { id: 'imperfect_info_prob', label_zh: '不完全信息与概率博弈', short_zh: '概率博弈' },
    { id: 'social_tom_persuasion', label_zh: '社会心智与说服对抗', short_zh: '社会心智' },
    { id: 'ood_zero_shot_generalization', label_zh: '零样本泛化与盲测适应', short_zh: '零样本泛化' }
  ];

  var CANONICAL_WAVES = [
    { wave: 1, id: 'core_32', label: 'Wave 1 · Core-32', command: 'node benchmark/bench369_batch_runner.mjs --wave 1' },
    { wave: 2, id: 'tier_s_55', label: 'Wave 2 · Tier-S 55', command: 'node benchmark/bench369_batch_runner.mjs --wave 2' },
    { wave: 3, id: 'bench_100', label: 'Wave 3 · Bench-100', command: 'node benchmark/bench369_batch_runner.mjs --wave 3' },
    { wave: 4, id: 'full_369', label: 'Wave 4 · Full-369', command: 'node benchmark/bench369_batch_runner.mjs --wave 4' }
  ];

  var TIER_OPTIONS = [
    { id: 'all', label: '全部' },
    { id: 'tier_s', label: 'Tier-S' },
    { id: 'tier_b', label: 'Tier-B' },
    { id: 'tier_d', label: 'Tier-D 冷档' }
  ];

  var DIMENSION_META = Object.create(null);
  for (var di = 0; di < CANONICAL_DIMENSIONS.length; di++) {
    DIMENSION_META[CANONICAL_DIMENSIONS[di].id] = CANONICAL_DIMENSIONS[di];
  }

  var state = {
    mounted: false,
    drawerOpen: false,
    theme: 'auto', // 'auto' | 'light' | 'dark'
    compact: false,
    showDrawerButton: true,
    data: null,
    filter: {
      tier: 'all',
      dimension: null,
      wave: null,
      query: ''
    },
    copiedWave: null,
    copyFailedWave: null,
    copyTimer: null,
    liveNotice: '',
    container: null,
    drawerHost: null,
    lastTriggerEl: null,
    onFilterChange: null,
    boundContainer: null,
    boundKeyHandler: false,
    boundDrawerKey: null,
    drawerListenerHost: null
  };

  /* -------------------- Utilities -------------------- */

  function hasDom() {
    return typeof document !== 'undefined' && !!document.createElement;
  }

  function escapeHtml(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toNum(val, fallback) {
    if (val === null || val === undefined || val === '') return fallback;
    var n = Number(val);
    return isFinite(n) ? n : fallback;
  }

  function formatInt(val) {
    if (val === null || val === undefined || !isFinite(Number(val))) return '—';
    return String(Math.round(Number(val)));
  }

  function formatPct(num, den) {
    var n = toNum(num, 0);
    var d = toNum(den, 0);
    if (d <= 0) return '0%';
    var p = (n / d) * 100;
    if (p > 0 && p < 1) return '<1%';
    return Math.round(p) + '%';
  }

  function clampPct(num, den) {
    var n = toNum(num, 0);
    var d = toNum(den, 0);
    if (d <= 0 || n <= 0) return 0;
    var p = (n / d) * 100;
    if (p > 100) return 100;
    return Math.round(p * 10) / 10;
  }

  function sanitizeCliCommand(raw, waveNum) {
    var fallback = 'node benchmark/bench369_batch_runner.mjs --wave ' + waveNum;
    if (typeof raw !== 'string') return fallback;
    var trimmed = raw.trim();
    if (!trimmed) return fallback;
    // Enforce repo-relative safe CLI command (never expose absolute local paths)
    if (/^\s*\/|[A-Za-z]:\\/.test(trimmed) || /(?:file:\/\/|Users\/|Volumes\/)/i.test(trimmed)) {
      return fallback;
    }
    return trimmed;
  }

  function cloneFilter(f) {
    return {
      tier: f && f.tier ? String(f.tier) : 'all',
      dimension: f && f.dimension ? String(f.dimension) : null,
      wave: f && f.wave != null && f.wave !== '' ? normalizeWaveRef(f.wave) : null,
      query: f && f.query != null ? String(f.query) : ''
    };
  }

  function normalizeWaveRef(val) {
    if (val === null || val === undefined || val === '' || val === 'all') return null;
    if (typeof val === 'number' && isFinite(val)) return Math.round(val);
    var s = String(val).trim().toLowerCase();
    if (/^[1-4]$/.test(s)) return parseInt(s, 10);
    if (s === 'core_32' || s === 'wave_1' || s === 'wave1') return 1;
    if (s === 'tier_s_55' || s === 'wave_2' || s === 'wave2') return 2;
    if (s === 'bench_100' || s === 'wave_3' || s === 'wave3') return 3;
    if (s === 'full_369' || s === 'wave_4' || s === 'wave4') return 4;
    var m = s.match(/([1-4])/);
    return m ? parseInt(m[1], 10) : s;
  }

  function normalizeTierRef(val) {
    var s = String(val == null ? 'all' : val).trim().toLowerCase();
    if (s === 'tier_s' || s === 's') return 'tier_s';
    if (s === 'tier_b' || s === 'b') return 'tier_b';
    if (s === 'tier_d' || s === 'd' || s === 'cold') return 'tier_d';
    return 'all';
  }

  function normalizeTheme(val) {
    if (val === 'light' || val === 'dark' || val === 'auto') return val;
    return 'auto';
  }

  function countActiveFilters(f) {
    var n = 0;
    if (f.tier && f.tier !== 'all') n++;
    if (f.dimension) n++;
    if (f.wave != null) n++;
    if (f.query && f.query.trim()) n++;
    return n;
  }

  function filtersEqual(a, b) {
    return a.tier === b.tier &&
      a.dimension === b.dimension &&
      a.wave === b.wave &&
      a.query === b.query;
  }

  function getActiveData(explicitData) {
    if (explicitData !== undefined) return explicitData;
    if (state.data) return state.data;
    if (root.MotionArenaV3 && root.MotionArenaV3.bench369) {
      return root.MotionArenaV3.bench369;
    }
    return null;
  }

  /* -------------------- Crisp Monochrome SVG Icons -------------------- */

  function iconCopy() {
    return '<svg class="ma369-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/>' +
      '<path d="M10.5 5.5V3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"/>' +
      '</svg>';
  }

  function iconCheck() {
    return '<svg class="ma369-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3 8.5l3.2 3.2L13 4.8"/>' +
      '</svg>';
  }

  function iconClose() {
    return '<svg class="ma369-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M4 4l8 8M12 4l-8 8"/>' +
      '</svg>';
  }

  function iconDrawer() {
    return '<svg class="ma369-icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/>' +
      '<path d="M9.5 2.5v11"/>' +
      '</svg>';
  }

  function iconReset() {
    return '<svg class="ma369-icon" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2L3 6.5"/>' +
      '<path d="M3 3v3.5h3.5"/>' +
      '</svg>';
  }

  /* -------------------- Data Normalization -------------------- */

  function normalizeDimensions(raw) {
    var games = Array.isArray(raw.games_compact) ? raw.games_compact : null;
    var computed = Object.create(null);
    if (games) {
      for (var gi = 0; gi < games.length; gi++) {
        var g = games[gi];
        if (!g || typeof g !== 'object') continue;
        var gTier = String(g.tier || '').toLowerCase();
        if (gTier === 'tier_d') continue;
        var gd = String(g.dimension || g.dim || '').trim();
        if (!gd) continue;
        if (!computed[gd]) computed[gd] = { total: 0, tier_s: 0, tier_b: 0, scored: 0 };
        computed[gd].total++;
        if (gTier === 'tier_s') computed[gd].tier_s++;
        else if (gTier === 'tier_b') computed[gd].tier_b++;
        if (g.scored === true || (g.score != null && isFinite(Number(g.score)))) computed[gd].scored++;
      }
    }

    var rawDims = raw.dimensions;
    var byId = Object.create(null);
    var extraIds = [];

    if (Array.isArray(rawDims)) {
      for (var i = 0; i < rawDims.length; i++) {
        var item = rawDims[i];
        if (!item || typeof item !== 'object') continue;
        var id = String(item.id || item.dimension || item.key || '').trim();
        if (!id) continue;
        byId[id] = item;
        if (!DIMENSION_META[id]) extraIds.push(id);
      }
    } else if (rawDims && typeof rawDims === 'object') {
      var keys = Object.keys(rawDims);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        var val = rawDims[key];
        if (val && typeof val === 'object') {
          byId[key] = val;
        } else if (typeof val === 'number') {
          byId[key] = { id: key, total: val };
        }
        if (!DIMENSION_META[key]) extraIds.push(key);
      }
    }

    var orderedIds = [];
    for (var ci = 0; ci < CANONICAL_DIMENSIONS.length; ci++) {
      orderedIds.push(CANONICAL_DIMENSIONS[ci].id);
    }
    for (var ei = 0; ei < extraIds.length; ei++) {
      orderedIds.push(extraIds[ei]);
    }

    var out = [];
    var hasAnyDim = false;
    for (var oi = 0; oi < orderedIds.length; oi++) {
      var dimId = orderedIds[oi];
      var src = byId[dimId] || null;
      var comp = computed[dimId] || null;
      var meta = DIMENSION_META[dimId] || { id: dimId, label_zh: dimId, short_zh: dimId };
      var ts = src ? toNum(src.tier_s != null ? src.tier_s : src.tier_s_count, comp ? comp.tier_s : null) : (comp ? comp.tier_s : null);
      var tb = src ? toNum(src.tier_b != null ? src.tier_b : src.tier_b_count, comp ? comp.tier_b : null) : (comp ? comp.tier_b : null);
      var tot = src
        ? toNum(
            src.total != null ? src.total
              : (src.total_count != null ? src.total_count
                : (src.count != null ? src.count
                  : (src.playable_count != null ? src.playable_count
                    : (src.game_count != null ? src.game_count : null)))),
            (ts != null && tb != null) ? (ts + tb) : (comp ? comp.total : null)
          )
        : (comp ? comp.total : null);
      var sc = src
        ? toNum(src.scored_count != null ? src.scored_count : src.scored, comp ? comp.scored : 0)
        : (comp ? comp.scored : 0);
      if (tot != null) hasAnyDim = true;
      var labelZh = (src && (src.label_zh || src.name_zh || src.label || src.title_zh || src.name)) || meta.label_zh;
      var shortZh = (src && (src.short_zh || src.short_label_zh || src.short_label)) || meta.short_zh || labelZh;
      out.push({
        id: dimId,
        label_zh: String(labelZh),
        short_zh: String(shortZh),
        total: tot != null ? tot : 0,
        has_count: tot != null,
        tier_s: ts != null ? ts : 0,
        tier_b: tb != null ? tb : 0,
        has_split: ts != null || tb != null,
        scored_count: sc != null ? sc : 0
      });
    }

    return hasAnyDim || rawDims ? out : [];
  }

  function normalizeWaves(raw) {
    var rawWaves = raw.waves;
    var byWave = Object.create(null);

    if (Array.isArray(rawWaves)) {
      for (var i = 0; i < rawWaves.length; i++) {
        var w = rawWaves[i];
        if (!w || typeof w !== 'object') continue;
        var wn = normalizeWaveRef(w.wave != null ? w.wave : (w.index != null ? w.index : (w.number != null ? w.number : (w.id || w.key || (i + 1)))));
        if (wn != null) byWave[String(wn)] = w;
      }
    } else if (rawWaves && typeof rawWaves === 'object') {
      var keys = Object.keys(rawWaves);
      for (var k = 0; k < keys.length; k++) {
        var wk = normalizeWaveRef(keys[k]);
        if (wk != null) byWave[String(wk)] = rawWaves[keys[k]];
      }
    }

    var out = [];
    for (var ci = 0; ci < CANONICAL_WAVES.length; ci++) {
      var def = CANONICAL_WAVES[ci];
      var src = byWave[String(def.wave)] || null;
      var tot = src
        ? toNum(
            src.total != null ? src.total
              : (src.count != null ? src.count
                : (src.game_count != null ? src.game_count
                  : (src.target_count != null ? src.target_count
                    : (Array.isArray(src.game_ids) ? src.game_ids.length : null)))),
            null
          )
        : null;
      var sc = src
        ? toNum(src.scored_count != null ? src.scored_count : (src.scored != null ? src.scored : src.completed_count), 0)
        : 0;
      var label = (src && (src.label_zh || src.label || src.title_zh || src.title || src.name)) || def.label;
      var id = (src && (src.id || src.key)) || def.id;
      var cmd = sanitizeCliCommand(src && (src.command || src.cli_command || src.runner_command), def.wave);
      var rawStatus = src && src.status ? String(src.status).toLowerCase() : '';
      var customStatusLabel = src && typeof src.status_label_zh === 'string' ? src.status_label_zh.trim() : '';
      var statusSymbol = '[ ]';
      var statusText = customStatusLabel || '待运行';
      var statusKind = 'pending';
      if (tot != null && tot > 0 && sc >= tot) {
        statusSymbol = '[x]';
        statusText = customStatusLabel || '已完成';
        statusKind = 'done';
      } else if (sc > 0 || rawStatus === 'running' || rawStatus === 'in_progress' || rawStatus === 'partial') {
        statusSymbol = '[~]';
        statusText = customStatusLabel || '进行中';
        statusKind = 'partial';
      } else if (rawStatus === 'blocked' || rawStatus === 'error' || rawStatus === 'failed') {
        statusSymbol = '[!]';
        statusText = customStatusLabel || '阻塞';
        statusKind = 'error';
      } else if (!src) {
        statusSymbol = '[ ]';
        statusText = '待载入';
        statusKind = 'pending';
      }
      out.push({
        wave: def.wave,
        id: String(id),
        label: String(label),
        total: tot,
        scored_count: sc != null ? sc : 0,
        command: cmd,
        status_symbol: statusSymbol,
        status_text: statusText,
        status_kind: statusKind,
        game_ids: src && Array.isArray(src.game_ids) ? src.game_ids : null,
        has_data: !!src
      });
    }
    return out;
  }

  function normalizeData(raw) {
    if (!raw || typeof raw !== 'object') {
      return { hasData: false };
    }

    var totalsRaw = (raw.totals && typeof raw.totals === 'object') ? raw.totals : (raw.summary && typeof raw.summary === 'object' ? raw.summary : {});
    var peRaw = (raw.parent_engines_summary && typeof raw.parent_engines_summary === 'object') ? raw.parent_engines_summary : {};
    var tdRaw = (raw.tier_d_summary && typeof raw.tier_d_summary === 'object') ? raw.tier_d_summary : {};
    var provRaw = raw.provenance;

    var dims = normalizeDimensions(raw);
    var waves = normalizeWaves(raw);

    var dimSumTotal = 0;
    var dimSumS = 0;
    var dimSumB = 0;
    var dimSumScored = 0;
    var hasDimCounts = false;
    for (var i = 0; i < dims.length; i++) {
      if (dims[i].has_count) {
        hasDimCounts = true;
        dimSumTotal += dims[i].total;
      }
      dimSumS += dims[i].tier_s;
      dimSumB += dims[i].tier_b;
      dimSumScored += dims[i].scored_count;
    }

    var tierS = toNum(
      totalsRaw.tier_s != null ? totalsRaw.tier_s : (totalsRaw.tier_s_count != null ? totalsRaw.tier_s_count : totalsRaw.tierS),
      hasDimCounts && dimSumS > 0 ? dimSumS : null
    );
    var tierB = toNum(
      totalsRaw.tier_b != null ? totalsRaw.tier_b : (totalsRaw.tier_b_count != null ? totalsRaw.tier_b_count : totalsRaw.tierB),
      hasDimCounts && dimSumB > 0 ? dimSumB : null
    );
    var playableTotal = toNum(
      totalsRaw.playable_total != null ? totalsRaw.playable_total
        : (totalsRaw.unique_playable != null ? totalsRaw.unique_playable
          : (totalsRaw.total_playable != null ? totalsRaw.total_playable
            : (totalsRaw.playable != null ? totalsRaw.playable : totalsRaw.total))),
      (tierS != null && tierB != null) ? (tierS + tierB) : (hasDimCounts ? dimSumTotal : null)
    );
    var parentEngines = toNum(
      totalsRaw.parent_engines != null ? totalsRaw.parent_engines
        : (totalsRaw.parent_engines_count != null ? totalsRaw.parent_engines_count
          : (peRaw.count != null ? peRaw.count : peRaw.total)),
      null
    );
    var foldedPresets = toNum(
      totalsRaw.folded_presets != null ? totalsRaw.folded_presets
        : (totalsRaw.presets_total != null ? totalsRaw.presets_total
          : (totalsRaw.folded_variants != null ? totalsRaw.folded_variants
            : (peRaw.folded_presets_count != null ? peRaw.folded_presets_count
              : (peRaw.folded_presets != null ? peRaw.folded_presets
                : (peRaw.presets_count != null ? peRaw.presets_count : peRaw.total_presets))))),
      null
    );
    var tierD = toNum(
      totalsRaw.tier_d != null ? totalsRaw.tier_d
        : (totalsRaw.tier_d_count != null ? totalsRaw.tier_d_count
          : (totalsRaw.cold_archive != null ? totalsRaw.cold_archive
            : (tdRaw.total != null ? tdRaw.total : tdRaw.count))),
      null
    );
    var scoredTotal = toNum(
      totalsRaw.scored_total != null ? totalsRaw.scored_total
        : (totalsRaw.scored_count != null ? totalsRaw.scored_count : totalsRaw.scored),
      dimSumScored
    );
    var ocrInTierS = toNum(
      totalsRaw.ocr_in_tier_s != null ? totalsRaw.ocr_in_tier_s : totalsRaw.ocr_count_tier_s,
      null
    );
    var h517Quarantined = tdRaw.h5_17_quarantined === true || totalsRaw.h5_17_quarantined === true;
    var quarantinedCount = toNum(tdRaw.quarantined_count != null ? tdRaw.quarantined_count : tdRaw.runtime_crash_count, null);

    var fallbackUsed = false;
    var provLabel = '';
    var provDetail = '';
    if (typeof provRaw === 'string' && provRaw.trim()) {
      provLabel = provRaw.trim();
    } else if (provRaw && typeof provRaw === 'object') {
      if (Array.isArray(provRaw.fallback_used)) {
        fallbackUsed = provRaw.fallback_used.length > 0;
        if (fallbackUsed) provDetail = '回退源: ' + provRaw.fallback_used.join('、');
      } else if (provRaw.fallback_used === true || provRaw.is_fallback === true) {
        fallbackUsed = true;
      } else if (provRaw.fallback_used && typeof provRaw.fallback_used === 'object') {
        var fKeys = Object.keys(provRaw.fallback_used).filter(function (k) { return !!provRaw.fallback_used[k]; });
        fallbackUsed = fKeys.length > 0;
        if (fallbackUsed) provDetail = '回退源: ' + fKeys.join('、');
      }
      if (typeof provRaw.label_zh === 'string' && provRaw.label_zh.trim()) {
        provLabel = provRaw.label_zh.trim();
      } else if (typeof provRaw.label === 'string' && provRaw.label.trim()) {
        provLabel = provRaw.label.trim();
      }
      if (typeof provRaw.note === 'string' && provRaw.note.trim()) {
        provDetail = provDetail ? (provDetail + ' · ' + provRaw.note.trim()) : provRaw.note.trim();
      }
    }
    if (!provLabel) {
      if (scoredTotal > 0) {
        provLabel = '实测记录 · 已计 ' + formatInt(scoredTotal) + ' 款';
      } else if (fallbackUsed) {
        provLabel = '基线清单 · 待实测';
      } else {
        provLabel = '基准目录 · 待实测';
      }
    }

    var buckets = (raw.buckets && typeof raw.buckets === 'object') ? raw.buckets : null;
    var gamesCompact = Array.isArray(raw.games_compact) ? raw.games_compact : null;

    var hasAnyMetric = playableTotal != null || tierS != null || tierB != null || dims.length > 0 || waves.some(function (w) { return w.has_data; });

    return {
      hasData: hasAnyMetric,
      schema: raw.schema || '',
      version: raw.version || '',
      totals: {
        playable_total: playableTotal,
        tier_s: tierS,
        tier_b: tierB,
        tier_d: tierD,
        parent_engines: parentEngines,
        folded_presets: foldedPresets,
        scored_total: scoredTotal,
        ocr_in_tier_s: ocrInTierS
      },
      provenance: {
        label: provLabel,
        detail: provDetail,
        fallback_used: fallbackUsed
      },
      tier_d_summary: {
        total: tierD,
        quarantined_count: quarantinedCount,
        h5_17_quarantined: h517Quarantined
      },
      buckets: buckets,
      dimensions: dims,
      waves: waves,
      games_compact: gamesCompact,
      live_wave23_summary: (raw.live_wave23_summary && typeof raw.live_wave23_summary === 'object') ? raw.live_wave23_summary : null
    };
  }

  function computeMatchedCount(norm, filter) {
    if (!norm || !norm.hasData) return null;
    var f = filter || state.filter;
    var activeCount = countActiveFilters(f);

    if (f.tier === 'tier_d' && !f.dimension && f.wave == null && !(f.query && f.query.trim())) {
      return norm.totals.tier_d;
    }

    if (norm.games_compact && norm.games_compact.length > 0) {
      var waveGameSet = null;
      if (f.wave != null) {
        for (var wi = 0; wi < norm.waves.length; wi++) {
          if (norm.waves[wi].wave === f.wave && Array.isArray(norm.waves[wi].game_ids)) {
            waveGameSet = Object.create(null);
            for (var idIdx = 0; idIdx < norm.waves[wi].game_ids.length; idIdx++) {
              waveGameSet[String(norm.waves[wi].game_ids[idIdx])] = 1;
            }
            break;
          }
        }
      }
      var q = f.query ? f.query.trim().toLowerCase() : '';
      var matched = 0;
      for (var i = 0; i < norm.games_compact.length; i++) {
        var g = norm.games_compact[i];
        if (!g || typeof g !== 'object') continue;
        var gTier = String(g.tier || '').toLowerCase();
        var gId = String(g.game_id || g.id || '');
        if (f.tier !== 'all' && gTier !== f.tier) continue;
        if (f.tier === 'all' && gTier === 'tier_d') continue;
        if (f.dimension && String(g.dimension || g.dim || '') !== f.dimension) continue;
        if (f.wave != null) {
          if (waveGameSet) {
            if (!waveGameSet[gId]) continue;
          } else if (g.wave_min != null && isFinite(Number(g.wave_min))) {
            if (Number(g.wave_min) > f.wave) continue;
          } else if (Array.isArray(g.waves)) {
            if (g.waves.indexOf(f.wave) === -1 && g.waves.indexOf(String(f.wave)) === -1) continue;
          } else if (g.wave != null) {
            if (normalizeWaveRef(g.wave) !== f.wave) continue;
          }
        }
        if (q) {
          var hay = (
            gId + ' ' +
            (g.title_zh || g.title || '') + ' ' +
            (g.title_en || '') + ' ' +
            (g.genre || '') + ' ' +
            (g.source_pack || '') + ' ' +
            (g.dimension || '')
          ).toLowerCase();
          if (hay.indexOf(q) === -1) continue;
        }
        matched++;
      }
      return matched;
    }

    if (activeCount === 0) return norm.totals.playable_total;
    if (activeCount === 1) {
      if (f.tier === 'tier_s') return norm.totals.tier_s;
      if (f.tier === 'tier_b') return norm.totals.tier_b;
      if (f.tier === 'tier_d') return norm.totals.tier_d;
      if (f.dimension) {
        for (var di2 = 0; di2 < norm.dimensions.length; di2++) {
          if (norm.dimensions[di2].id === f.dimension) return norm.dimensions[di2].total;
        }
      }
      if (f.wave != null) {
        for (var wi2 = 0; wi2 < norm.waves.length; wi2++) {
          if (norm.waves[wi2].wave === f.wave) return norm.waves[wi2].total;
        }
      }
    }
    return null;
  }

  /* -------------------- Scoped Styles -------------------- */

  function buildStylesCss() {
    return [
      '/* MotionArena Bench-369 Panel (Codex Gray Light + Carbon Dark, Zero Green) */',
      '.ma369-scope {',
      '  --ma369-bg: #FFFFFF;',
      '  --ma369-surface: #F9F9F9;',
      '  --ma369-hover: #F3F3F3;',
      '  --ma369-selected: #EEEFEF;',
      '  --ma369-heading: #202123;',
      '  --ma369-body: #4E5052;',
      '  --ma369-muted: #646669;',
      '  --ma369-cta-bg: #191C1D;',
      '  --ma369-cta-hover: #343839;',
      '  --ma369-cta-ink: #FFFFFF;',
      '  --ma369-focus: #191C1D;',
      '  --ma369-rule: #E5E7EB;',
      '  --ma369-track: #E5E7EB;',
      '  --ma369-bar: #4B6378;',
      '  --ma369-bar-scored: #3A3F45;',
      '  --ma369-bar-active: #191C1D;',
      '  --ma369-danger: #A33131;',
      '  --ma369-danger-bg: #FBF1F1;',
      '  --ma369-scrim: rgba(11, 13, 16, 0.42);',
      '  --ma369-font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;',
      '  --ma369-font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;',
      '  font-family: var(--ma369-font-sans);',
      '  color: var(--ma369-body);',
      '  font-size: 13px;',
      '  line-height: 1.4;',
      '  box-sizing: border-box;',
      '  width: 100%;',
      '  min-width: 0;',
      '}',
      '.ma369-scope *, .ma369-scope *::before, .ma369-scope *::after {',
      '  box-sizing: border-box;',
      '}',
      /* Explicit dark mode selectors */
      '[data-theme="dark"] .ma369-scope,',
      '.dark .ma369-scope,',
      '.theme-dark .ma369-scope,',
      '.ma369-scope[data-theme="dark"],',
      '.ma369-scope.dark,',
      '.ma369-scope.theme-dark {',
      '  --ma369-bg: #0B0D10;',
      '  --ma369-surface: #14171C;',
      '  --ma369-hover: #1C2027;',
      '  --ma369-selected: #232832;',
      '  --ma369-heading: #F3F4F6;',
      '  --ma369-body: #C9CDD3;',
      '  --ma369-muted: #949BA6;',
      '  --ma369-cta-bg: #F3F4F6;',
      '  --ma369-cta-hover: #FFFFFF;',
      '  --ma369-cta-ink: #111315;',
      '  --ma369-focus: #93B4D1;',
      '  --ma369-rule: #252A33;',
      '  --ma369-track: #232832;',
      '  --ma369-bar: #7B96B0;',
      '  --ma369-bar-scored: #949BA6;',
      '  --ma369-bar-active: #F3F4F6;',
      '  --ma369-danger: #E07070;',
      '  --ma369-danger-bg: #2A1619;',
      '  --ma369-scrim: rgba(0, 0, 0, 0.58);',
      '}',
      /* Respect system dark preference unless explicit light override is set */
      '@media (prefers-color-scheme: dark) {',
      '  :root:not([data-theme="light"]):not(.light):not(.theme-light) .ma369-scope:not([data-theme="light"]):not(.light):not(.theme-light) {',
      '    --ma369-bg: #0B0D10;',
      '    --ma369-surface: #14171C;',
      '    --ma369-hover: #1C2027;',
      '    --ma369-selected: #232832;',
      '    --ma369-heading: #F3F4F6;',
      '    --ma369-body: #C9CDD3;',
      '    --ma369-muted: #949BA6;',
      '    --ma369-cta-bg: #F3F4F6;',
      '    --ma369-cta-hover: #FFFFFF;',
      '    --ma369-cta-ink: #111315;',
      '    --ma369-focus: #93B4D1;',
      '    --ma369-rule: #252A33;',
      '    --ma369-track: #232832;',
      '    --ma369-bar: #7B96B0;',
      '    --ma369-bar-scored: #949BA6;',
      '    --ma369-bar-active: #F3F4F6;',
      '    --ma369-danger: #E07070;',
      '    --ma369-danger-bg: #2A1619;',
      '    --ma369-scrim: rgba(0, 0, 0, 0.58);',
      '  }',
      '}',
      /* Explicit light override beats system dark */
      '[data-theme="light"] .ma369-scope,',
      '.light .ma369-scope,',
      '.theme-light .ma369-scope,',
      '.ma369-scope[data-theme="light"],',
      '.ma369-scope.light,',
      '.ma369-scope.theme-light {',
      '  --ma369-bg: #FFFFFF;',
      '  --ma369-surface: #F9F9F9;',
      '  --ma369-hover: #F3F3F3;',
      '  --ma369-selected: #EEEFEF;',
      '  --ma369-heading: #202123;',
      '  --ma369-body: #4E5052;',
      '  --ma369-muted: #646669;',
      '  --ma369-cta-bg: #191C1D;',
      '  --ma369-cta-hover: #343839;',
      '  --ma369-cta-ink: #FFFFFF;',
      '  --ma369-focus: #191C1D;',
      '  --ma369-rule: #E5E7EB;',
      '  --ma369-track: #E5E7EB;',
      '  --ma369-bar: #4B6378;',
      '  --ma369-bar-scored: #3A3F45;',
      '  --ma369-bar-active: #191C1D;',
      '  --ma369-danger: #A33131;',
      '  --ma369-danger-bg: #FBF1F1;',
      '  --ma369-scrim: rgba(11, 13, 16, 0.42);',
      '}',
      '.ma369-scope .ma369-num {',
      '  font-variant-numeric: tabular-nums;',
      '}',
      '.ma369-scope .ma369-icon {',
      '  display: inline-block;',
      '  flex-shrink: 0;',
      '  vertical-align: -2px;',
      '}',
      '.ma369-scope .ma369-sr {',
      '  position: absolute;',
      '  width: 1px;',
      '  height: 1px;',
      '  padding: 0;',
      '  margin: -1px;',
      '  overflow: hidden;',
      '  clip: rect(0, 0, 0, 0);',
      '  white-space: nowrap;',
      '  border: 0;',
      '}',
      /* Borderless controls & clear focus ring */
      '.ma369-scope button {',
      '  font-family: inherit;',
      '  font-size: inherit;',
      '  line-height: inherit;',
      '  color: inherit;',
      '  background: transparent;',
      '  border: 0;',
      '  box-shadow: none;',
      '  padding: 0;',
      '  margin: 0;',
      '  cursor: pointer;',
      '  text-align: left;',
      '  font-variant-numeric: tabular-nums;',
      '  border-radius: 6px;',
      '  transition: background-color 150ms cubic-bezier(0.2, 0.7, 0.3, 1), color 150ms cubic-bezier(0.2, 0.7, 0.3, 1);',
      '}',
      '.ma369-scope button:hover {',
      '  background: var(--ma369-hover);',
      '}',
      '.ma369-scope :focus-visible {',
      '  outline: 2px solid var(--ma369-focus);',
      '  outline-offset: 2px;',
      '}',
      '.ma369-scope button.ma369-cta {',
      '  background: var(--ma369-cta-bg);',
      '  color: var(--ma369-cta-ink);',
      '  font-weight: 600;',
      '  padding: 7px 14px;',
      '  border-radius: 6px;',
      '  text-align: center;',
      '  white-space: nowrap;',
      '}',
      '.ma369-scope button.ma369-cta:hover {',
      '  background: var(--ma369-cta-hover);',
      '}',
      /* Main inline surface */
      '.ma369-panel {',
      '  background: var(--ma369-surface);',
      '  border-radius: 8px;',
      '  padding: 10px 14px 12px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '  min-width: 0;',
      '}',
      /* KPI + Tier Strip */
      '.ma369-topbar {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px 16px;',
      '  padding-bottom: 8px;',
      '  border-bottom: 1px solid var(--ma369-rule);',
      '  min-width: 0;',
      '}',
      '.ma369-kpis {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: baseline;',
      '  gap: 4px 14px;',
      '  min-width: 0;',
      '}',
      '.ma369-kpi {',
      '  display: inline-flex;',
      '  align-items: baseline;',
      '  gap: 5px;',
      '  white-space: nowrap;',
      '}',
      '.ma369-kpi-val {',
      '  font-size: 16px;',
      '  font-weight: 700;',
      '  color: var(--ma369-heading);',
      '  letter-spacing: -0.02em;',
      '  font-variant-numeric: tabular-nums;',
      '}',
      '.ma369-kpi-lead .ma369-kpi-val {',
      '  font-size: 18px;',
      '}',
      '.ma369-kpi-lbl {',
      '  font-size: 12px;',
      '  color: var(--ma369-muted);',
      '}',
      '.ma369-kpi-sub {',
      '  font-size: 11px;',
      '  color: var(--ma369-muted);',
      '  font-variant-numeric: tabular-nums;',
      '}',
      '.ma369-prov {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  font-size: 11.5px;',
      '  color: var(--ma369-muted);',
      '  white-space: nowrap;',
      '}',
      '.ma369-prov-dot {',
      '  width: 6px;',
      '  height: 6px;',
      '  border-radius: 2px;',
      '  background: var(--ma369-bar);',
      '  display: inline-block;',
      '  flex-shrink: 0;',
      '}',
      '.ma369-controls-right {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  gap: 6px 8px;',
      '  min-width: 0;',
      '}',
      '.ma369-tier-strip {',
      '  display: inline-flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  gap: 4px;',
      '  background: var(--ma369-bg);',
      '  padding: 2px;',
      '  border-radius: 6px;',
      '  min-width: 0;',
      '}',
      '.ma369-tier-btn {',
      '  padding: 4px 10px;',
      '  min-height: 28px;',
      '  font-size: 12px;',
      '  font-weight: 500;',
      '  color: var(--ma369-muted);',
      '  border-radius: 4px;',
      '  white-space: nowrap;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 4px;',
      '}',
      '.ma369-tier-btn:hover {',
      '  color: var(--ma369-heading);',
      '  background: var(--ma369-hover);',
      '}',
      '.ma369-tier-btn[aria-pressed="true"] {',
      '  background: var(--ma369-selected);',
      '  color: var(--ma369-heading);',
      '  font-weight: 600;',
      '}',
      '.ma369-drawer-trigger {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  padding: 5px 9px;',
      '  min-height: 28px;',
      '  font-size: 12px;',
      '  font-weight: 500;',
      '  color: var(--ma369-heading);',
      '  border-radius: 6px;',
      '  white-space: nowrap;',
      '}',
      /* Active Filter Row */
      '.ma369-active-bar {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  gap: 6px 8px;',
      '  padding: 6px 10px;',
      '  background: var(--ma369-selected);',
      '  border-radius: 6px;',
      '  font-size: 12px;',
      '  color: var(--ma369-heading);',
      '}',
      '.ma369-active-label {',
      '  font-weight: 600;',
      '  white-space: nowrap;',
      '}',
      '.ma369-chip {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  padding: 3px 8px;',
      '  border-radius: 4px;',
      '  background: var(--ma369-bg);',
      '  color: var(--ma369-heading);',
      '  font-size: 12px;',
      '  min-height: 24px;',
      '}',
      '.ma369-chip:hover {',
      '  background: var(--ma369-hover);',
      '}',
      '.ma369-reset-btn {',
      '  margin-left: auto;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 4px;',
      '  padding: 3px 8px;',
      '  min-height: 26px;',
      '  font-size: 12px;',
      '  font-weight: 500;',
      '  color: var(--ma369-body);',
      '  border-radius: 4px;',
      '  white-space: nowrap;',
      '}',
      '.ma369-reset-btn:hover {',
      '  color: var(--ma369-heading);',
      '  background: var(--ma369-bg);',
      '}',
      /* Two-Column Compact Body */
      '.ma369-grid {',
      '  display: grid;',
      '  grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);',
      '  gap: 12px 20px;',
      '  align-items: start;',
      '  min-width: 0;',
      '}',
      '.ma369-drawer-body .ma369-grid {',
      '  grid-template-columns: minmax(0, 1fr);',
      '  gap: 18px;',
      '}',
      '.ma369-section {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 4px;',
      '  min-width: 0;',
      '}',
      '.ma369-section-head {',
      '  display: flex;',
      '  align-items: baseline;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  padding: 0 6px 4px;',
      '}',
      '.ma369-section-title {',
      '  margin: 0;',
      '  font-size: 12px;',
      '  font-weight: 600;',
      '  color: var(--ma369-heading);',
      '  letter-spacing: 0.01em;',
      '}',
      '.ma369-section-meta {',
      '  font-size: 11px;',
      '  color: var(--ma369-muted);',
      '  font-variant-numeric: tabular-nums;',
      '  white-space: nowrap;',
      '}',
      /* Dimension Rows */
      '.ma369-dim-list {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 2px;',
      '  min-width: 0;',
      '}',
      '.ma369-dim-row {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 10px;',
      '  width: 100%;',
      '  padding: 4px 6px;',
      '  min-height: 26px;',
      '  border-radius: 6px;',
      '  color: var(--ma369-body);',
      '  min-width: 0;',
      '}',
      '.ma369-dim-row:hover {',
      '  background: var(--ma369-hover);',
      '  color: var(--ma369-heading);',
      '}',
      '.ma369-dim-row[aria-pressed="true"] {',
      '  background: var(--ma369-selected);',
      '  color: var(--ma369-heading);',
      '  font-weight: 600;',
      '}',
      '.ma369-dim-label {',
      '  flex: 0 0 116px;',
      '  font-size: 12px;',
      '  white-space: nowrap;',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '  min-width: 0;',
      '}',
      '.ma369-drawer .ma369-dim-label {',
      '  flex: 0 0 148px;',
      '}',
      '.ma369-bar-track {',
      '  position: relative;',
      '  flex: 1 1 56px;',
      '  min-width: 44px;',
      '  height: 6px;',
      '  width: 100%;',
      '  background: var(--ma369-track);',
      '  border-radius: 3px;',
      '  overflow: hidden;',
      '}',
      '.ma369-bar-fill {',
      '  position: absolute;',
      '  left: 0;',
      '  top: 0;',
      '  bottom: 0;',
      '  background: var(--ma369-bar);',
      '  border-radius: 3px;',
      '}',
      '.ma369-dim-row[aria-pressed="true"] .ma369-bar-fill {',
      '  background: var(--ma369-bar-active);',
      '}',
      '.ma369-bar-scored {',
      '  position: absolute;',
      '  left: 0;',
      '  top: 0;',
      '  bottom: 0;',
      '  background: var(--ma369-bar-scored);',
      '  border-radius: 3px;',
      '}',
      '.ma369-dim-nums {',
      '  display: inline-flex;',
      '  align-items: baseline;',
      '  gap: 6px;',
      '  font-variant-numeric: tabular-nums;',
      '  white-space: nowrap;',
      '  font-size: 12px;',
      '}',
      '.ma369-dim-total {',
      '  font-weight: 600;',
      '  color: var(--ma369-heading);',
      '  min-width: 24px;',
      '  text-align: right;',
      '}',
      '.ma369-dim-split {',
      '  font-size: 11px;',
      '  color: var(--ma369-muted);',
      '}',
      /* Wave Rows */
      '.ma369-wave-list {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 3px;',
      '  min-width: 0;',
      '}',
      '.ma369-wave-row {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 3px;',
      '  padding: 4px 6px;',
      '  border-radius: 6px;',
      '  min-width: 0;',
      '}',
      '.ma369-wave-row[data-active="true"] {',
      '  background: var(--ma369-selected);',
      '}',
      '.ma369-wave-row:hover {',
      '  background: var(--ma369-hover);',
      '}',
      '.ma369-wave-row[data-active="true"]:hover {',
      '  background: var(--ma369-selected);',
      '}',
      '.ma369-wave-top {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  min-width: 0;',
      '}',
      '.ma369-wave-filter-btn {',
      '  flex: 1 1 auto;',
      '  min-width: 0;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  padding: 2px 4px;',
      '  min-height: 24px;',
      '  border-radius: 4px;',
      '}',
      '.ma369-wave-title {',
      '  font-size: 12px;',
      '  font-weight: 500;',
      '  color: var(--ma369-heading);',
      '  white-space: nowrap;',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '}',
      '.ma369-wave-filter-btn[aria-pressed="true"] .ma369-wave-title {',
      '  font-weight: 700;',
      '}',
      '.ma369-wave-stats {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  font-size: 11px;',
      '  color: var(--ma369-muted);',
      '  font-variant-numeric: tabular-nums;',
      '  white-space: nowrap;',
      '  flex-shrink: 0;',
      '}',
      '.ma369-wave-status {',
      '  font-family: var(--ma369-font-mono);',
      '  font-size: 11px;',
      '  color: var(--ma369-muted);',
      '}',
      '.ma369-wave-status[data-kind="error"] {',
      '  color: var(--ma369-danger);',
      '}',
      '.ma369-wave-status[data-kind="done"],',
      '.ma369-wave-status[data-kind="partial"] {',
      '  color: var(--ma369-heading);',
      '  font-weight: 600;',
      '}',
      '.ma369-wave-cli-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 6px;',
      '  padding: 0 4px;',
      '  min-width: 0;',
      '}',
      '.ma369-wave-cmd {',
      '  flex: 1 1 auto;',
      '  min-width: 0;',
      '  font-family: var(--ma369-font-mono);',
      '  font-size: 10.5px;',
      '  line-height: 1.35;',
      '  color: var(--ma369-muted);',
      '  background: var(--ma369-bg);',
      '  padding: 2px 6px;',
      '  border-radius: 4px;',
      '  white-space: nowrap;',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '}',
      '.ma369-drawer-body .ma369-wave-cmd {',
      '  white-space: normal;',
      '  overflow-wrap: anywhere;',
      '  font-size: 11px;',
      '  padding: 4px 8px;',
      '}',
      '.ma369-copy-btn {',
      '  flex: 0 0 auto;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 4px;',
      '  padding: 2px 8px;',
      '  min-height: 22px;',
      '  font-size: 11px;',
      '  font-weight: 500;',
      '  color: var(--ma369-heading);',
      '  background: var(--ma369-bg);',
      '  border-radius: 4px;',
      '  white-space: nowrap;',
      '}',
      '.ma369-copy-btn:hover {',
      '  background: var(--ma369-selected);',
      '}',
      '.ma369-copy-btn[data-copied="true"] {',
      '  background: var(--ma369-cta-bg);',
      '  color: var(--ma369-cta-ink);',
      '}',
      '.ma369-copy-btn[data-copy-error="true"] {',
      '  background: var(--ma369-danger-bg);',
      '  color: var(--ma369-danger);',
      '}',
      /* Empty state */
      '.ma369-empty {',
      '  padding: 18px 14px;',
      '  background: var(--ma369-surface);',
      '  border-radius: 8px;',
      '  color: var(--ma369-muted);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 4px;',
      '}',
      '.ma369-empty-title {',
      '  margin: 0;',
      '  font-size: 14px;',
      '  font-weight: 600;',
      '  color: var(--ma369-heading);',
      '}',
      '.ma369-empty-desc {',
      '  margin: 0;',
      '  font-size: 12px;',
      '  color: var(--ma369-muted);',
      '}',
      /* Drawer */
      '.ma369-drawer-backdrop {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 950;',
      '  background: var(--ma369-scrim);',
      '  display: flex;',
      '  justify-content: flex-end;',
      '}',
      '.ma369-drawer {',
      '  width: min(520px, 100vw);',
      '  max-width: 100%;',
      '  height: 100%;',
      '  background: var(--ma369-bg);',
      '  color: var(--ma369-body);',
      '  display: flex;',
      '  flex-direction: column;',
      '  border-left: 1px solid var(--ma369-rule);',
      '  overflow: hidden;',
      '  animation: ma369-slide-in 180ms cubic-bezier(0.2, 0.7, 0.3, 1);',
      '}',
      '@keyframes ma369-slide-in {',
      '  from { transform: translateX(24px); }',
      '  to { transform: translateX(0); }',
      '}',
      '.ma369-drawer-head {',
      '  display: flex;',
      '  align-items: flex-start;',
      '  justify-content: space-between;',
      '  gap: 12px;',
      '  padding: 16px 20px 12px;',
      '  border-bottom: 1px solid var(--ma369-rule);',
      '}',
      '.ma369-drawer-title {',
      '  margin: 0;',
      '  font-size: 16px;',
      '  font-weight: 700;',
      '  color: var(--ma369-heading);',
      '  letter-spacing: -0.015em;',
      '}',
      '.ma369-drawer-sub {',
      '  margin: 3px 0 0;',
      '  font-size: 12px;',
      '  color: var(--ma369-muted);',
      '}',
      '.ma369-close-btn {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  width: 32px;',
      '  height: 32px;',
      '  border-radius: 6px;',
      '  color: var(--ma369-heading);',
      '  flex-shrink: 0;',
      '}',
      '.ma369-drawer-body {',
      '  flex: 1 1 auto;',
      '  overflow-y: auto;',
      '  padding: 16px 20px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 16px;',
      '}',
      '.ma369-drawer-kpis {',
      '  display: grid;',
      '  grid-template-columns: repeat(3, minmax(0, 1fr));',
      '  gap: 10px 14px;',
      '  padding: 12px 14px;',
      '  background: var(--ma369-surface);',
      '  border-radius: 8px;',
      '}',
      '.ma369-drawer-kpi {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 2px;',
      '  min-width: 0;',
      '}',
      '.ma369-drawer-honesty {',
      '  background: var(--ma369-surface);',
      '  border-radius: 8px;',
      '  padding: 10px 14px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 4px;',
      '  font-size: 12px;',
      '  color: var(--ma369-body);',
      '}',
      '.ma369-drawer-honesty-danger {',
      '  color: var(--ma369-danger);',
      '  font-weight: 500;',
      '}',
      '.ma369-standings {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 4px;',
      '  padding: 10px 12px;',
      '  background: var(--ma369-bg);',
      '  border-radius: 6px;',
      '}',
      '.ma369-standings-list {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 2px;',
      '}',
      '.ma369-standings-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  padding: 3px 6px;',
      '  border-radius: 4px;',
      '  font-size: 12px;',
      '  font-variant-numeric: tabular-nums;',
      '}',
      '.ma369-standings-row:hover {',
      '  background: var(--ma369-hover);',
      '}',
      '.ma369-standings-left {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  min-width: 0;',
      '}',
      '.ma369-standings-rank {',
      '  font-weight: 700;',
      '  color: var(--ma369-heading);',
      '  min-width: 22px;',
      '}',
      '.ma369-standings-model {',
      '  font-weight: 600;',
      '  color: var(--ma369-heading);',
      '  white-space: nowrap;',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '}',
      '.ma369-standings-metrics {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 10px;',
      '  color: var(--ma369-muted);',
      '  white-space: nowrap;',
      '  font-size: 11px;',
      '}',
      '.ma369-standings-elo {',
      '  font-weight: 700;',
      '  color: var(--ma369-heading);',
      '}',
      '.ma369-standings-note {',
      '  font-size: 11px;',
      '  color: var(--ma369-muted);',
      '  padding: 2px 6px 0;',
      '}',
      '.ma369-drawer-foot {',
      '  padding: 12px 20px;',
      '  border-top: 1px solid var(--ma369-rule);',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  background: var(--ma369-bg);',
      '}',
      '.ma369-drawer-foot-meta {',
      '  font-size: 12px;',
      '  color: var(--ma369-muted);',
      '  font-variant-numeric: tabular-nums;',
      '}',
      /* Responsive */
      '@media (max-width: 960px) {',
      '  .ma369-grid {',
      '    grid-template-columns: minmax(0, 1fr);',
      '    gap: 12px;',
      '  }',
      '}',
      '@media (max-width: 767px) {',
      '  .ma369-panel {',
      '    padding: 10px;',
      '  }',
      '  .ma369-dim-row {',
      '    gap: 6px;',
      '    min-height: 44px;',
      '  }',
      '  .ma369-dim-label {',
      '    flex: 0 0 88px;',
      '  }',
      '  .ma369-wave-filter-btn, .ma369-drawer-trigger, .ma369-reset-btn, .ma369-chip, .ma369-close-btn {',
      '    min-height: 44px;',
      '    min-width: 44px;',
      '  }',
      '  .ma369-wave-cli-row {',
      '    flex-wrap: wrap;',
      '  }',
      '  .ma369-wave-cmd {',
      '    white-space: normal;',
      '    overflow-wrap: anywhere;',
      '    font-size: 10px;',
      '    width: 100%;',
      '  }',
      '  .ma369-copy-btn {',
      '    min-height: 44px;',
      '    min-width: 44px;',
      '    justify-content: center;',
      '    padding: 6px 12px;',
      '  }',
      '  .ma369-tier-btn {',
      '    min-height: 44px;',
      '    min-width: 44px;',
      '    justify-content: center;',
      '    padding: 6px 11px;',
      '  }',
      '  .ma369-drawer-kpis {',
      '    grid-template-columns: repeat(2, minmax(0, 1fr));',
      '  }',
      '}',
      '@media (prefers-reduced-motion: reduce) {',
      '  .ma369-scope *, .ma369-scope *::before, .ma369-scope *::after {',
      '    transition: none !important;',
      '    animation: none !important;',
      '  }',
      '}',
      '@media (forced-colors: active) {',
      '  .ma369-scope .ma369-bar-track {',
      '    outline: 1px solid CanvasText;',
      '  }',
      '  .ma369-scope .ma369-bar-fill,',
      '  .ma369-scope .ma369-bar-scored {',
      '    background: Highlight;',
      '  }',
      '  .ma369-scope button[aria-pressed="true"],',
      '  .ma369-scope .ma369-wave-row[data-active="true"] {',
      '    outline: 2px solid Highlight;',
      '    outline-offset: -2px;',
      '  }',
      '  .ma369-scope .ma369-drawer {',
      '    outline: 1px solid CanvasText;',
      '  }',
      '}'
    ].join('\n');
  }

  function injectStyles() {
    if (!hasDom() || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = buildStylesCss();
    document.head.appendChild(style);
  }

  /* -------------------- Pure HTML Rendering -------------------- */

  function renderTierStrip(filter) {
    var html = '<div class="ma369-tier-strip" role="group" aria-label="分层快捷筛选">';
    for (var i = 0; i < TIER_OPTIONS.length; i++) {
      var opt = TIER_OPTIONS[i];
      var active = filter.tier === opt.id;
      html += '<button type="button" class="ma369-tier-btn" data-ma369-action="tier" data-tier="' + escapeHtml(opt.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        escapeHtml(opt.label) + '</button>';
    }
    html += '</div>';
    return html;
  }

  function renderActiveFilterBar(norm, filter) {
    var activeCount = countActiveFilters(filter);
    if (activeCount <= 0) return '';

    var chips = [];
    if (filter.tier && filter.tier !== 'all') {
      var tLabel = filter.tier;
      for (var ti = 0; ti < TIER_OPTIONS.length; ti++) {
        if (TIER_OPTIONS[ti].id === filter.tier) tLabel = TIER_OPTIONS[ti].label;
      }
      chips.push(
        '<button type="button" class="ma369-chip" data-ma369-action="clear-key" data-key="tier" aria-label="移除分层筛选 ' + escapeHtml(tLabel) + '">' +
        '<span>分层: ' + escapeHtml(tLabel) + '</span><span aria-hidden="true">×</span></button>'
      );
    }
    if (filter.dimension) {
      var dLabel = DIMENSION_META[filter.dimension] ? DIMENSION_META[filter.dimension].short_zh : filter.dimension;
      for (var di2 = 0; di2 < norm.dimensions.length; di2++) {
        if (norm.dimensions[di2].id === filter.dimension) dLabel = norm.dimensions[di2].short_zh;
      }
      chips.push(
        '<button type="button" class="ma369-chip" data-ma369-action="clear-key" data-key="dimension" aria-label="移除维度筛选 ' + escapeHtml(dLabel) + '">' +
        '<span>维度: ' + escapeHtml(dLabel) + '</span><span aria-hidden="true">×</span></button>'
      );
    }
    if (filter.wave != null) {
      var wLabel = 'Wave ' + filter.wave;
      for (var wi = 0; wi < norm.waves.length; wi++) {
        if (norm.waves[wi].wave === filter.wave) wLabel = norm.waves[wi].label;
      }
      chips.push(
        '<button type="button" class="ma369-chip" data-ma369-action="clear-key" data-key="wave" aria-label="移除波次筛选 ' + escapeHtml(wLabel) + '">' +
        '<span>' + escapeHtml(wLabel) + '</span><span aria-hidden="true">×</span></button>'
      );
    }
    if (filter.query && filter.query.trim()) {
      chips.push(
        '<button type="button" class="ma369-chip" data-ma369-action="clear-key" data-key="query" aria-label="移除关键词筛选">' +
        '<span>关键词: ' + escapeHtml(filter.query.trim()) + '</span><span aria-hidden="true">×</span></button>'
      );
    }

    var matched = computeMatchedCount(norm, filter);
    var matchText = matched != null ? (' · 匹配 ' + formatInt(matched) + ' 款') : '';
    return '<div class="ma369-active-bar" role="status" aria-live="polite">' +
      '<span class="ma369-active-label">已筛选 (' + activeCount + ')' + escapeHtml(matchText) + '</span>' +
      chips.join('') +
      '<button type="button" class="ma369-reset-btn" data-ma369-action="reset">' +
      iconReset() + '<span>一键清除</span></button>' +
      '</div>';
  }

  function renderDimensionsSection(norm, filter, isDrawer) {
    var totalPlayable = norm.totals.playable_total || 0;
    if (totalPlayable <= 0) {
      for (var sumIdx = 0; sumIdx < norm.dimensions.length; sumIdx++) {
        totalPlayable += norm.dimensions[sumIdx].total;
      }
    }

    var html = '<section class="ma369-section" aria-label="六大认知维度覆盖">';
    html += '<div class="ma369-section-head">' +
      '<h3 class="ma369-section-title">6 认知维度覆盖</h3>' +
      '<span class="ma369-section-meta">点击筛选 · ' +
      (norm.totals.scored_total > 0 ? ('已测 ' + formatInt(norm.totals.scored_total)) : '待实测') +
      '</span></div>';

    if (!norm.dimensions || norm.dimensions.length === 0) {
      html += '<p class="ma369-empty-desc">暂无维度统计数据。</p></section>';
      return html;
    }

    html += '<div class="ma369-dim-list">';
    for (var i = 0; i < norm.dimensions.length; i++) {
      var d = norm.dimensions[i];
      var active = filter.dimension === d.id;
      var ratioPct = clampPct(d.total, totalPlayable);
      var scoredPct = d.scored_count > 0 && totalPlayable > 0 ? clampPct(d.scored_count, totalPlayable) : 0;
      var displayName = isDrawer ? d.label_zh : d.short_zh;
      var splitStr = d.has_split ? ('S ' + formatInt(d.tier_s) + ' · B ' + formatInt(d.tier_b)) : '—';
      var ariaDesc = d.label_zh + '，共 ' + formatInt(d.total) + ' 款，Tier-S ' + formatInt(d.tier_s) + '，Tier-B ' + formatInt(d.tier_b) + (d.scored_count > 0 ? ('，已测 ' + formatInt(d.scored_count)) : '，待实测');

      html += '<button type="button" class="ma369-dim-row" data-ma369-action="dimension" data-dimension="' + escapeHtml(d.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '" aria-label="' + escapeHtml(ariaDesc) + '" title="' + escapeHtml(d.label_zh + ' (' + formatPct(d.total, totalPlayable) + ')') + '">' +
        '<span class="ma369-dim-label">' + escapeHtml(displayName) + '</span>' +
        '<span class="ma369-bar-track" aria-hidden="true">' +
          '<span class="ma369-bar-fill" style="width:' + ratioPct + '%;"></span>' +
          (scoredPct > 0 ? '<span class="ma369-bar-scored" style="width:' + scoredPct + '%;"></span>' : '') +
        '</span>' +
        '<span class="ma369-dim-nums">' +
          '<span class="ma369-dim-total">' + (d.has_count ? formatInt(d.total) : '—') + '</span>' +
          '<span class="ma369-dim-split">' + escapeHtml(splitStr) + '</span>' +
        '</span>' +
      '</button>';
    }
    html += '</div></section>';
    return html;
  }

  function renderWavesSection(norm, filter, copiedWave, copyFailedWave) {
    var html = '<section class="ma369-section" aria-label="四波次跑分计划">';
    html += '<div class="ma369-section-head">' +
      '<h3 class="ma369-section-title">4 计分波次 · CLI</h3>' +
      '<span class="ma369-section-meta">点击波次筛选 / 一键复制</span>' +
      '</div>';
    html += '<div class="ma369-wave-list">';
    for (var i = 0; i < norm.waves.length; i++) {
      var w = norm.waves[i];
      var active = filter.wave === w.wave;
      var isCopied = copiedWave === w.wave;
      var isCopyErr = copyFailedWave === w.wave;
      var progressText = w.total != null ? (formatInt(w.scored_count) + '/' + formatInt(w.total)) : '—';
      var copyLabel = isCopied ? '已复制' : (isCopyErr ? '请手动复制' : '复制');

      html += '<div class="ma369-wave-row" data-active="' + (active ? 'true' : 'false') + '" data-wave="' + escapeHtml(w.wave) + '">' +
        '<div class="ma369-wave-top">' +
          '<button type="button" class="ma369-wave-filter-btn" data-ma369-action="wave" data-wave="' + escapeHtml(w.wave) + '" aria-pressed="' + (active ? 'true' : 'false') + '" aria-label="筛选 ' + escapeHtml(w.label) + '，进度 ' + escapeHtml(progressText) + '，状态 ' + escapeHtml(w.status_text) + '">' +
            '<span class="ma369-wave-title">' + escapeHtml(w.label) + '</span>' +
            '<span class="ma369-wave-stats">' +
              '<span>' + escapeHtml(progressText) + '</span>' +
              '<span class="ma369-wave-status" data-kind="' + escapeHtml(w.status_kind) + '">' + escapeHtml(w.status_symbol + ' ' + w.status_text) + '</span>' +
            '</span>' +
          '</button>' +
        '</div>' +
        '<div class="ma369-wave-cli-row">' +
          '<code class="ma369-wave-cmd" title="' + escapeHtml(w.command) + '">' + escapeHtml(w.command) + '</code>' +
          '<button type="button" class="ma369-copy-btn" data-ma369-action="copy-wave" data-wave="' + escapeHtml(w.wave) + '" data-cmd="' + escapeHtml(w.command) + '" data-copied="' + (isCopied ? 'true' : 'false') + '" data-copy-error="' + (isCopyErr ? 'true' : 'false') + '" aria-label="复制 ' + escapeHtml(w.label) + ' CLI 命令">' +
            (isCopied ? iconCheck() : iconCopy()) +
            '<span>' + escapeHtml(copyLabel) + '</span>' +
          '</button>' +
        '</div>' +
      '</div>';
    }
    html += '</div></section>';
    return html;
  }

  function renderEmptyHtml(theme) {
    var themeAttr = theme === 'light' || theme === 'dark' ? ' data-theme="' + theme + '"' : '';
    return '<div class="ma369-scope"' + themeAttr + ' data-ma369-empty="true">' +
      '<div class="ma369-empty" role="status">' +
        '<p class="ma369-empty-title">Bench-369 覆盖数据尚未载入</p>' +
        '<p class="ma369-empty-desc">等待 window.MotionArenaV3.bench369 就绪，或通过 setData() 传入清单后显示真实计数。</p>' +
      '</div>' +
    '</div>';
  }

  function renderStandingsSection(norm) {
    var s = norm && norm.live_wave23_summary;
    if (!s || !Array.isArray(s.standings_top) || s.standings_top.length === 0) return '';
    var meta = 'Wave 2 (' + formatInt(s.wave2_scored) + '/' + formatInt(s.wave2_total) + ') + Wave 3 (' +
      formatInt(s.wave3_scored) + '/' + formatInt(s.wave3_total) + ') · ' +
      formatInt(s.wave23_episodes) + ' 局实机';
    var html = '<section class="ma369-standings" aria-label="Wave 2+3 实测 Glicko-2 排位">';
    html += '<div class="ma369-section-head">' +
      '<h3 class="ma369-section-title">Wave 2+3 零 OCR 实机 Glicko-2 排位</h3>' +
      '<span class="ma369-section-meta">' + escapeHtml(meta) + '</span>' +
      '</div>';
    html += '<div class="ma369-standings-list">';
    for (var i = 0; i < s.standings_top.length; i++) {
      var row = s.standings_top[i];
      var eloText = row.elo != null && isFinite(Number(row.elo)) ? Number(row.elo).toFixed(1) : '—';
      var avgText = row.avg_score_norm != null && isFinite(Number(row.avg_score_norm)) ? Number(row.avg_score_norm).toFixed(2) : '—';
      html += '<div class="ma369-standings-row">' +
        '<span class="ma369-standings-left">' +
          '<span class="ma369-standings-rank">#' + formatInt(row.rank || (i + 1)) + '</span>' +
          '<span class="ma369-standings-model">' + escapeHtml(row.model_id || '—') + '</span>' +
        '</span>' +
        '<span class="ma369-standings-metrics">' +
          '<span class="ma369-standings-elo">Elo ' + escapeHtml(eloText) + '</span>' +
          '<span>均分 ' + escapeHtml(avgText) + '</span>' +
          '<span>首胜 ' + formatInt(row.wins) + '/' + formatInt(row.games_played) + '</span>' +
        '</span>' +
      '</div>';
    }
    html += '</div>';
    html += '<div class="ma369-standings-note">注：6 大官方 Gemini / Orchestrator 模型全量真机实测；Claude 5h 配额低于 25% 底线已自动保护暂停（零伪造分）。</div>';
    html += '</section>';
    return html;
  }

  function renderInlineHtml(rawData, opts) {
    opts = opts || {};
    var norm = normalizeData(rawData);
    var theme = normalizeTheme(opts.theme != null ? opts.theme : state.theme);
    var themeAttr = theme === 'light' || theme === 'dark' ? ' data-theme="' + theme + '"' : '';

    if (!norm.hasData) {
      return renderEmptyHtml(theme);
    }

    var filter = cloneFilter(opts.filter || state.filter);
    var copiedWave = opts.copiedWave !== undefined ? opts.copiedWave : state.copiedWave;
    var copyFailedWave = opts.copyFailedWave !== undefined ? opts.copyFailedWave : state.copyFailedWave;
    var showDrawerBtn = opts.showDrawerButton !== undefined ? !!opts.showDrawerButton : state.showDrawerButton;
    var t = norm.totals;

    var engineSub = t.folded_presets != null ? ('(' + formatInt(t.folded_presets) + ' 预设)') : '';
    var liveNotice = opts.liveNotice != null ? String(opts.liveNotice) : state.liveNotice;

    var html = '<div class="ma369-scope"' + themeAttr + ' data-ma369-panel="inline">';
    html += '<div class="ma369-panel" role="region" aria-label="Bench-369 全库覆盖与波次面板">';

    // Continuous KPI + Tier strip
    html += '<div class="ma369-topbar">';
    html += '<div class="ma369-kpis">';
    html += '<span class="ma369-kpi ma369-kpi-lead"><span class="ma369-kpi-val">' + formatInt(t.playable_total) + '</span><span class="ma369-kpi-lbl">可跑全库</span></span>';
    html += '<span class="ma369-kpi"><span class="ma369-kpi-val">' + formatInt(t.tier_s) + '</span><span class="ma369-kpi-lbl">Tier-S</span></span>';
    html += '<span class="ma369-kpi"><span class="ma369-kpi-val">' + formatInt(t.tier_b) + '</span><span class="ma369-kpi-lbl">Tier-B</span></span>';
    html += '<span class="ma369-kpi"><span class="ma369-kpi-val">' + formatInt(t.parent_engines) + '</span><span class="ma369-kpi-lbl">父引擎</span>' + (engineSub ? '<span class="ma369-kpi-sub">' + escapeHtml(engineSub) + '</span>' : '') + '</span>';
    html += '<span class="ma369-kpi"><span class="ma369-kpi-val">' + formatInt(t.tier_d) + '</span><span class="ma369-kpi-lbl">Tier-D 冷档</span></span>';
    html += '<span class="ma369-prov" title="' + escapeHtml(norm.provenance.detail || norm.provenance.label) + '"><span class="ma369-prov-dot" aria-hidden="true"></span><span>' + escapeHtml(norm.provenance.label) + '</span></span>';
    html += '</div>';

    html += '<div class="ma369-controls-right">';
    html += renderTierStrip(filter);
    if (showDrawerBtn) {
      html += '<button type="button" class="ma369-drawer-trigger" data-ma369-action="open-drawer" aria-label="展开 Bench-369 覆盖抽屉">' + iconDrawer() + '<span>详览抽屉</span></button>';
    }
    html += '</div>';
    html += '</div>';

    // Active filter chips bar
    html += renderActiveFilterBar(norm, filter);

    // 2-column compact breakdown
    html += '<div class="ma369-grid">';
    html += renderDimensionsSection(norm, filter, false);
    html += renderWavesSection(norm, filter, copiedWave, copyFailedWave);
    html += '</div>';

    // Live Wave 2+3 Glicko-2 standings strip (when real live results exist)
    html += renderStandingsSection(norm);

    // Screen reader live announcement region
    html += '<span class="ma369-sr" role="status" aria-live="polite">' + escapeHtml(liveNotice) + '</span>';

    html += '</div></div>';
    return html;
  }

  function renderDrawerHtml(rawData, opts) {
    opts = opts || {};
    var norm = normalizeData(rawData);
    var theme = normalizeTheme(opts.theme != null ? opts.theme : state.theme);
    var themeAttr = theme === 'light' || theme === 'dark' ? ' data-theme="' + theme + '"' : '';
    var filter = cloneFilter(opts.filter || state.filter);
    var copiedWave = opts.copiedWave !== undefined ? opts.copiedWave : state.copiedWave;
    var copyFailedWave = opts.copyFailedWave !== undefined ? opts.copyFailedWave : state.copyFailedWave;
    var matched = computeMatchedCount(norm, filter);

    var html = '<div class="ma369-scope"' + themeAttr + ' data-ma369-panel="drawer">';
    html += '<div class="ma369-drawer-backdrop" data-ma369-action="backdrop">';
    html += '<div class="ma369-drawer" role="dialog" aria-modal="true" aria-labelledby="ma369-drawer-title">';

    // Header
    html += '<div class="ma369-drawer-head">';
    html += '<div><h2 class="ma369-drawer-title" id="ma369-drawer-title">Bench-369 覆盖与波次详览</h2>';
    html += '<p class="ma369-drawer-sub">' + escapeHtml(norm.hasData ? norm.provenance.label : '尚未载入覆盖清单') + '</p></div>';
    html += '<button type="button" class="ma369-close-btn" data-ma369-action="close-drawer" aria-label="关闭覆盖抽屉">' + iconClose() + '</button>';
    html += '</div>';

    // Body
    html += '<div class="ma369-drawer-body">';
    if (!norm.hasData) {
      html += '<div class="ma369-empty" role="status">' +
        '<p class="ma369-empty-title">Bench-369 覆盖数据尚未载入</p>' +
        '<p class="ma369-empty-desc">等待 window.MotionArenaV3.bench369 或通过 setData() 传入清单。</p>' +
        '</div>';
    } else {
      var t = norm.totals;
      html += '<div class="ma369-drawer-kpis">';
      html += '<div class="ma369-drawer-kpi"><span class="ma369-kpi-val">' + formatInt(t.playable_total) + '</span><span class="ma369-kpi-lbl">可跑全库</span></div>';
      html += '<div class="ma369-drawer-kpi"><span class="ma369-kpi-val">' + formatInt(t.tier_s) + '</span><span class="ma369-kpi-lbl">Tier-S 核心</span></div>';
      html += '<div class="ma369-drawer-kpi"><span class="ma369-kpi-val">' + formatInt(t.tier_b) + '</span><span class="ma369-kpi-lbl">Tier-B 扩展</span></div>';
      html += '<div class="ma369-drawer-kpi"><span class="ma369-kpi-val">' + formatInt(t.parent_engines) + '</span><span class="ma369-kpi-lbl">父引擎 (' + formatInt(t.folded_presets) + ' 预设)</span></div>';
      html += '<div class="ma369-drawer-kpi"><span class="ma369-kpi-val">' + formatInt(t.tier_d) + '</span><span class="ma369-kpi-lbl">Tier-D 冷档</span></div>';
      html += '<div class="ma369-drawer-kpi"><span class="ma369-kpi-val">' + formatInt(t.scored_total) + '</span><span class="ma369-kpi-lbl">已实测计分</span></div>';
      html += '</div>';

      // Honesty / provenance block
      html += '<div class="ma369-drawer-honesty">';
      html += '<div><strong>数据来源：</strong>' + escapeHtml(norm.provenance.label) + (norm.provenance.detail ? (' · ' + escapeHtml(norm.provenance.detail)) : '') + '</div>';
      if (t.ocr_in_tier_s != null) {
        html += '<div><strong>Tier-S OCR 条目：</strong>' + formatInt(t.ocr_in_tier_s) + (t.ocr_in_tier_s === 0 ? ' (纯确定性评分)' : ' (需核查)') + '</div>';
      }
      if (norm.tier_d_summary.h5_17_quarantined) {
        html += '<div class="ma369-drawer-honesty-danger">隔离核验：h5-17 已严格隔离于 Tier-D 冷档，未进入可跑榜单。</div>';
      } else if (norm.tier_d_summary.quarantined_count != null && norm.tier_d_summary.quarantined_count > 0) {
        html += '<div class="ma369-drawer-honesty-danger">隔离条目：' + formatInt(norm.tier_d_summary.quarantined_count) + ' 款仅保留于 Tier-D 冷档。</div>';
      }
      html += '</div>';

      // Tier strip
      html += renderTierStrip(filter);
      html += renderActiveFilterBar(norm, filter);

      // Dimensions + Waves
      html += '<div class="ma369-grid">';
      html += renderDimensionsSection(norm, filter, true);
      html += renderWavesSection(norm, filter, copiedWave, copyFailedWave);
      html += '</div>';

      // Live Wave 2+3 Glicko-2 standings strip
      html += renderStandingsSection(norm);
    }
    html += '<span class="ma369-sr" role="status" aria-live="polite">' + escapeHtml(opts.liveNotice != null ? opts.liveNotice : state.liveNotice) + '</span>';
    html += '</div>';

    // Footer with single primary CTA
    html += '<div class="ma369-drawer-foot">';
    html += '<span class="ma369-drawer-foot-meta">' + (matched != null ? ('当前匹配 ' + formatInt(matched) + ' 款') : '按 Esc 或点击遮罩关闭') + '</span>';
    html += '<button type="button" class="ma369-cta" data-ma369-action="close-drawer">完成</button>';
    html += '</div>';

    html += '</div></div></div>';
    return html;
  }

  /* -------------------- Events & Clipboard -------------------- */

  function emitFilterChange(source) {
    var norm = normalizeData(getActiveData());
    var detail = {
      tier: state.filter.tier,
      dimension: state.filter.dimension,
      wave: state.filter.wave,
      query: state.filter.query,
      activeCount: countActiveFilters(state.filter),
      matchedCount: computeMatchedCount(norm, state.filter),
      source: source || 'panel'
    };
    if (typeof state.onFilterChange === 'function') {
      try { state.onFilterChange(detail); } catch (_) { /* keep UI alive */ }
    }
    if (typeof root.dispatchEvent === 'function' && typeof root.CustomEvent === 'function') {
      try {
        root.dispatchEvent(new root.CustomEvent(FILTER_EVENT_NAME, { detail: detail }));
      } catch (_) { /* ignore in restricted sandboxes */ }
    }
    return detail;
  }

  function fallbackExecCopy(text) {
    if (!hasDom() || !document.body) return false;
    var ta = null;
    try {
      ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      ta.style.width = '1px';
      ta.style.height = '1px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      var ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (_) {
      if (ta && ta.parentNode) {
        try { ta.parentNode.removeChild(ta); } catch (_2) { /* ignore */ }
      }
      return false;
    }
  }

  function setCopyFeedback(waveNum, ok, cmd) {
    if (state.copyTimer) {
      clearTimeout(state.copyTimer);
      state.copyTimer = null;
    }
    state.copiedWave = ok ? waveNum : null;
    state.copyFailedWave = ok ? null : waveNum;
    state.liveNotice = ok ? ('已复制 Wave ' + waveNum + ' 命令：' + cmd) : ('自动复制受限，请手动复制 Wave ' + waveNum + ' 命令');
    renderAll();
    state.copyTimer = setTimeout(function () {
      state.copiedWave = null;
      state.copyFailedWave = null;
      state.liveNotice = '';
      state.copyTimer = null;
      renderAll();
    }, COPY_RESET_MS);
  }

  function copyWaveCommand(waveNum, cmd) {
    var safeCmd = sanitizeCliCommand(cmd, waveNum);
    var nav = typeof navigator !== 'undefined' ? navigator : null;
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
      try {
        var p = nav.clipboard.writeText(safeCmd);
        if (p && typeof p.then === 'function') {
          p.then(function () {
            setCopyFeedback(waveNum, true, safeCmd);
          }, function () {
            var ok = fallbackExecCopy(safeCmd);
            setCopyFeedback(waveNum, ok, safeCmd);
          });
          return;
        }
      } catch (_) {
        // fall through to textarea fallback
      }
    }
    var okFallback = fallbackExecCopy(safeCmd);
    setCopyFeedback(waveNum, okFallback, safeCmd);
  }

  function handleActionClick(e) {
    var target = e.target;
    if (!target || typeof target.closest !== 'function') return;

    // Backdrop direct click closes drawer
    if (target.getAttribute && target.getAttribute('data-ma369-action') === 'backdrop') {
      api.close();
      return;
    }

    var btn = target.closest('[data-ma369-action]');
    if (!btn) return;
    var action = btn.getAttribute('data-ma369-action');

    if (action === 'backdrop') return;

    if (action === 'open-drawer') {
      api.open({ triggerEl: btn });
    } else if (action === 'close-drawer') {
      api.close();
    } else if (action === 'tier') {
      var nextTier = normalizeTierRef(btn.getAttribute('data-tier'));
      if (state.filter.tier === nextTier && nextTier !== 'all') {
        state.filter.tier = 'all';
      } else {
        state.filter.tier = nextTier;
      }
      renderAll();
      emitFilterChange('panel');
    } else if (action === 'dimension') {
      var dimId = btn.getAttribute('data-dimension') || null;
      state.filter.dimension = state.filter.dimension === dimId ? null : dimId;
      renderAll();
      emitFilterChange('panel');
    } else if (action === 'wave') {
      var wn = normalizeWaveRef(btn.getAttribute('data-wave'));
      state.filter.wave = state.filter.wave === wn ? null : wn;
      renderAll();
      emitFilterChange('panel');
    } else if (action === 'copy-wave') {
      var cw = normalizeWaveRef(btn.getAttribute('data-wave'));
      var cmd = btn.getAttribute('data-cmd') || '';
      copyWaveCommand(cw || 1, cmd);
    } else if (action === 'clear-key') {
      var key = btn.getAttribute('data-key');
      if (key === 'tier') state.filter.tier = 'all';
      else if (key === 'dimension') state.filter.dimension = null;
      else if (key === 'wave') state.filter.wave = null;
      else if (key === 'query') state.filter.query = '';
      renderAll();
      emitFilterChange('panel');
    } else if (action === 'reset') {
      state.filter = { tier: 'all', dimension: null, wave: null, query: '' };
      renderAll();
      emitFilterChange('reset');
    }
  }

  function handleGlobalKeydown(e) {
    if (!state.drawerOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      api.close();
      return;
    }
    if (e.key === 'Tab' && state.drawerHost) {
      var drawer = state.drawerHost.querySelector('.ma369-drawer');
      if (!drawer) return;
      var focusables = drawer.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
      if (!focusables || focusables.length === 0) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      var active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !drawer.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (active === last || !drawer.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    }
  }

  function bindGlobalKey() {
    if (!hasDom() || state.boundKeyHandler) return;
    state.boundKeyHandler = true;
    document.addEventListener('keydown', handleGlobalKeydown);
  }

  function renderInline() {
    if (!state.mounted || !state.container) return;
    var activeFocus = hasDom() && document.activeElement && state.container.contains(document.activeElement)
      ? {
          action: document.activeElement.getAttribute && document.activeElement.getAttribute('data-ma369-action'),
          tier: document.activeElement.getAttribute && document.activeElement.getAttribute('data-tier'),
          dim: document.activeElement.getAttribute && document.activeElement.getAttribute('data-dimension'),
          wave: document.activeElement.getAttribute && document.activeElement.getAttribute('data-wave'),
          key: document.activeElement.getAttribute && document.activeElement.getAttribute('data-key')
        }
      : null;

    state.container.innerHTML = renderInlineHtml(getActiveData(), {
      theme: state.theme,
      filter: state.filter,
      copiedWave: state.copiedWave,
      copyFailedWave: state.copyFailedWave,
      showDrawerButton: state.showDrawerButton,
      liveNotice: state.liveNotice
    });

    if (activeFocus && activeFocus.action) {
      var sel = '[data-ma369-action="' + activeFocus.action + '"]';
      if (activeFocus.tier) sel += '[data-tier="' + activeFocus.tier + '"]';
      if (activeFocus.dim) sel += '[data-dimension="' + activeFocus.dim + '"]';
      if (activeFocus.wave) sel += '[data-wave="' + activeFocus.wave + '"]';
      if (activeFocus.key) sel += '[data-key="' + activeFocus.key + '"]';
      var nextEl = state.container.querySelector(sel);
      if (nextEl && typeof nextEl.focus === 'function') {
        try { nextEl.focus(); } catch (_) { /* ignore */ }
      }
    }
  }

  function ensureDrawerHost() {
    if (!hasDom() || !document.body) return null;
    if (state.drawerHost && state.drawerHost.parentNode) return state.drawerHost;
    var existing = document.getElementById(DRAWER_HOST_ID);
    if (existing) {
      state.drawerHost = existing;
    } else {
      var el = document.createElement('div');
      el.id = DRAWER_HOST_ID;
      document.body.appendChild(el);
      state.drawerHost = el;
    }
    if (state.drawerListenerHost !== state.drawerHost) {
      state.drawerHost.addEventListener('click', handleActionClick);
      state.drawerListenerHost = state.drawerHost;
    }
    return state.drawerHost;
  }

  function renderDrawer() {
    if (!state.drawerOpen) {
      if (state.drawerHost && state.drawerHost.parentNode) {
        state.drawerHost.innerHTML = '';
      }
      return;
    }
    var host = ensureDrawerHost();
    if (!host) return;
    host.innerHTML = renderDrawerHtml(getActiveData(), {
      theme: state.theme,
      filter: state.filter,
      copiedWave: state.copiedWave,
      copyFailedWave: state.copyFailedWave,
      liveNotice: state.liveNotice
    });
  }

  function renderAll() {
    renderInline();
    if (state.drawerOpen) renderDrawer();
  }

  function resolveEl(el) {
    if (!el) return null;
    if (typeof el === 'string') {
      return hasDom() ? document.querySelector(el) : null;
    }
    return el;
  }

  /* -------------------- Public API -------------------- */

  var api = {
    version: VERSION,

    mount: function (el, opts) {
      opts = opts || {};
      var target = resolveEl(el);
      if (opts.data !== undefined) state.data = opts.data;
      if (opts.theme !== undefined) state.theme = normalizeTheme(opts.theme);
      if (opts.compact !== undefined) state.compact = !!opts.compact;
      if (opts.showDrawerButton !== undefined) state.showDrawerButton = !!opts.showDrawerButton;
      if (typeof opts.onFilterChange === 'function') state.onFilterChange = opts.onFilterChange;
      if (opts.filter && typeof opts.filter === 'object') {
        state.filter = cloneFilter({
          tier: opts.filter.tier !== undefined ? normalizeTierRef(opts.filter.tier) : state.filter.tier,
          dimension: opts.filter.dimension !== undefined ? (opts.filter.dimension || null) : state.filter.dimension,
          wave: opts.filter.wave !== undefined ? normalizeWaveRef(opts.filter.wave) : state.filter.wave,
          query: opts.filter.query !== undefined ? String(opts.filter.query || '') : state.filter.query
        });
      }

      if (!target) {
        return api;
      }

      injectStyles();
      bindGlobalKey();

      if (state.boundContainer && state.boundContainer !== target) {
        try { state.boundContainer.removeEventListener('click', handleActionClick); } catch (_) { /* ignore */ }
        state.boundContainer = null;
      }
      state.container = target;
      state.mounted = true;
      if (state.boundContainer !== target) {
        target.addEventListener('click', handleActionClick);
        state.boundContainer = target;
      }
      renderInline();
      return api;
    },

    unmount: function (el) {
      var target = el ? resolveEl(el) : state.container;
      if (state.copyTimer) {
        clearTimeout(state.copyTimer);
        state.copyTimer = null;
      }
      if (target && state.boundContainer === target) {
        try { target.removeEventListener('click', handleActionClick); } catch (_) { /* ignore */ }
        state.boundContainer = null;
      }
      if (target && target === state.container) {
        try { target.innerHTML = ''; } catch (_) { /* ignore */ }
        state.container = null;
        state.mounted = false;
      }
      if (state.drawerOpen) {
        api.close();
      }
      return true;
    },

    open: function (opts) {
      opts = opts || {};
      if (opts.data !== undefined) state.data = opts.data;
      if (opts.theme !== undefined) state.theme = normalizeTheme(opts.theme);
      if (typeof opts.onFilterChange === 'function') state.onFilterChange = opts.onFilterChange;
      if (!state.drawerOpen) {
        if (opts.triggerEl && typeof opts.triggerEl.focus === 'function') {
          state.lastTriggerEl = opts.triggerEl;
        } else if (hasDom() && document.activeElement) {
          state.lastTriggerEl = document.activeElement;
        }
      }
      injectStyles();
      bindGlobalKey();
      state.drawerOpen = true;
      renderDrawer();
      if (state.drawerHost) {
        var closeBtn = state.drawerHost.querySelector('[data-ma369-action="close-drawer"]');
        if (closeBtn && typeof closeBtn.focus === 'function') {
          try { closeBtn.focus(); } catch (_) { /* ignore */ }
        }
      }
      return true;
    },

    close: function () {
      var wasOpen = state.drawerOpen;
      state.drawerOpen = false;
      if (state.drawerHost) {
        try { state.drawerHost.innerHTML = ''; } catch (_) { /* ignore */ }
      }
      if (wasOpen && state.lastTriggerEl && typeof state.lastTriggerEl.focus === 'function') {
        try { state.lastTriggerEl.focus(); } catch (_) { /* ignore */ }
      }
      state.lastTriggerEl = null;
      return false;
    },

    toggle: function (opts) {
      if (state.drawerOpen) {
        return api.close();
      }
      return api.open(opts);
    },

    setData: function (data) {
      state.data = data;
      renderAll();
      return normalizeData(getActiveData()).totals;
    },

    setFilter: function (patch, opts) {
      opts = opts || {};
      var prev = cloneFilter(state.filter);
      if (!patch || patch.reset === true) {
        state.filter = { tier: 'all', dimension: null, wave: null, query: '' };
      } else {
        if (patch.tier !== undefined) state.filter.tier = normalizeTierRef(patch.tier);
        if (patch.dimension !== undefined) state.filter.dimension = patch.dimension ? String(patch.dimension) : null;
        if (patch.wave !== undefined) state.filter.wave = normalizeWaveRef(patch.wave);
        if (patch.query !== undefined) state.filter.query = patch.query == null ? '' : String(patch.query);
      }
      renderAll();
      var changed = !filtersEqual(prev, state.filter);
      if (opts.silent !== true && (changed || opts.emit === true)) {
        emitFilterChange('api');
      }
      return api.getState();
    },

    getState: function () {
      var activeData = getActiveData();
      return {
        version: VERSION,
        mounted: state.mounted,
        drawerOpen: state.drawerOpen,
        theme: state.theme,
        filter: cloneFilter(state.filter),
        activeFilterCount: countActiveFilters(state.filter),
        copiedWave: state.copiedWave,
        hasData: normalizeData(activeData).hasData
      };
    },

    renderToString: function (data, stateOverride) {
      var targetData = data !== undefined ? data : getActiveData();
      var ov = stateOverride && typeof stateOverride === 'object' ? stateOverride : {};
      var filterObj = ov.filter ? cloneFilter(ov.filter) : {
        tier: ov.tier !== undefined ? normalizeTierRef(ov.tier) : state.filter.tier,
        dimension: ov.dimension !== undefined ? (ov.dimension || null) : state.filter.dimension,
        wave: ov.wave !== undefined ? normalizeWaveRef(ov.wave) : state.filter.wave,
        query: ov.query !== undefined ? String(ov.query || '') : state.filter.query
      };
      return renderInlineHtml(targetData, {
        theme: ov.theme !== undefined ? ov.theme : state.theme,
        filter: filterObj,
        copiedWave: ov.copiedWave !== undefined ? ov.copiedWave : state.copiedWave,
        copyFailedWave: ov.copyFailedWave !== undefined ? ov.copyFailedWave : state.copyFailedWave,
        showDrawerButton: ov.showDrawerButton !== undefined ? ov.showDrawerButton : state.showDrawerButton,
        liveNotice: ov.liveNotice !== undefined ? ov.liveNotice : ''
      });
    }
  };

  root.MotionArenaV3.bench369Panel = api;
})(typeof window !== 'undefined' ? window : globalThis);
