/* MotionArena v3 · Tiered Game Catalog Portal (Classic IIFE, local-file safe, zero build step)
 * Registers window.MotionArenaV3.tieredCatalog
 * Strict Codex Gray palette (light default + carbon dark + forced-colors), borderless controls,
 * single visible search bar, align-items:start grids, no green hues, immediate initial visibility.
 */
(function (root) {
  'use strict';

  if (!root) return;
  root.MotionArenaV3 = root.MotionArenaV3 || {};

  var VERSION = '3.1.0';
  var STYLE_ID = 'ma-v3-tiered-catalog-style';
  var LEDGER_PAGE_SIZE = 60;
  var TIER_B_PAGE_SIZE = 24;

  var TIER_B_BUCKET_LABELS = {
    all: '全部来源',
    vault_tier_b_110: 'Vault 实装',
    overflow_84: '溢出储备',
    c2_arcade_59: 'H5 街机 C2',
    rescued_61: '垫片救援'
  };

  var DIMENSION_SHORT_LABELS = {
    arithmetic_planning: '算血规划',
    realtime_spatial_micro: '实时微操',
    spatial_network_planning: '空间布局',
    imperfect_info_prob: '概率博弈',
    social_tom_persuasion: '社会心智',
    ood_zero_shot_generalization: '盲测泛化'
  };

  var SOURCE_LABELS = {
    all: '全部来源',
    botstudio: 'BotStudio 内核',
    pve_bespoke: 'PvE 定制',
    vault_nas: 'Vault 实装',
    native_parent: '原生母引擎',
    h5_c2: 'H5 街机 C2',
    nas_offline: 'NAS 离线',
    nas_audited: 'NAS 已审'
  };

  var ADAPTER_LABELS = {
    node_turn: 'Node 回合',
    universal_h5: 'Universal H5',
    native_js: 'Native JS',
    c2_bridge: 'C2 Bridge'
  };

  var SCORE_MODE_LABELS = {
    node_authoritative: 'Node 权威裁定',
    deterministic_js: '确定性 JS',
    deterministic_dom: '确定性 DOM',
    blind_entertainment: '盲测娱乐'
  };

  var PVE_MODE_LABELS = {
    turn_based_authoritative: '回合权威 PvE',
    same_seed_ghost_score_attack: '同种幽灵竞速',
    none: '无 PvE'
  };

  var REASON_LABELS = {
    all: '全部原因',
    folded_reskin_preset: '已折叠换皮',
    runtime_crash_quarantined: '运行崩溃隔离',
    external_cdn_blocked: '外链 CDN 阻塞',
    low_video_roi_d_tier: 'NAS D-Tier',
    php_only_missing_html: 'PHP 缺入口',
    server_required: '需独立后端',
    encrypted_blocked: '加密包阻塞',
    non_game: '非游戏/演示',
    other: '其他归档'
  };

  function getSourceLabel(src, tier) {
    if (tier === 'tier_b' && src === 'vault_nas') return 'NAS 离线已审';
    if (tier === 'tier_d' && src === 'vault_nas') return 'NAS 审计归档';
    return SOURCE_LABELS[src] || src || '—';
  }

  var GENRE_ACCENTS = {
    botstudio: '#2563EB',
    pve_bespoke: '#2563EB',
    vault_nas: '#475569',
    native_parent: '#334155',
    h5_c2: '#475569',
    nas_offline: '#64748B',
    nas_audited: '#64748B',
    quarantine: '#B91C1C'
  };

  var CURATED_FEATURED_IDS = [
    'pve_magic_tower',
    'pve_debate',
    'botstudio-doudizhu',
    'botstudio-caravan',
    'wakr-ra2-gonghui',
    'waky-musket-brawl'
  ];

  // Internal runtime state (one mounted instance at a time; safe without DOM)
  var state = {
    mounted: false,
    embedded: false,
    data: null,
    theme: 'light',
    activeTier: 'all', // 'all' | 'tier_s' | 'engines' | 'tier_b' | 'tier_d'
    sourceFilter: 'all',
    tierBFilter: 'all',
    tierBPage: 1,
    dimensionFilter: null,
    waveFilter: null,
    tierSExpanded: false,
    enginesOpen: false,
    ledgerReason: 'all',
    ledgerPage: 1,
    ledgerShowAll: false,
    ledgerOpen: false,
    tierBOpen: false,
    philosophyOpen: false,
    search: '',
    selectedPresets: {}, // engine_id -> preset_id
    expandedEngines: {}, // engine_id -> boolean
    lastFocusedBeforeDrawer: null,
    recordDrawerGameId: null,
    recordDrawerStage: 'all', // 'all' | 'finals' | 'group_a' | 'group_b'
    lastFocusedBeforeRecordDrawer: null,
    liveRecordsOverride: null,
    highlightEngineId: null,
    sheetPayload: null,
    toastTimer: null,
    container: null,
    options: {}
  };

  function getActiveData() {
    if (state.data) return state.data;
    if (root.MotionArenaV3 && root.MotionArenaV3.tieredCatalogData) {
      return root.MotionArenaV3.tieredCatalogData;
    }
    return null;
  }

  function getLiveRecordsStore() {
    if (state.liveRecordsOverride && typeof state.liveRecordsOverride === 'object') {
      return state.liveRecordsOverride;
    }
    if (state.options && state.options.liveRecords && typeof state.options.liveRecords === 'object') {
      return state.options.liveRecords;
    }
    if (root.MotionArenaV3 && root.MotionArenaV3.tierSLiveRecords && typeof root.MotionArenaV3.tierSLiveRecords === 'object') {
      return root.MotionArenaV3.tierSLiveRecords;
    }
    if (root.MotionArenaV3 && root.MotionArenaV3.bench369LiveRecords && typeof root.MotionArenaV3.bench369LiveRecords === 'object') {
      return root.MotionArenaV3.bench369LiveRecords;
    }
    return null;
  }

  function lookupGameInStore(store, gameId) {
    if (!store || !gameId) return null;
    if (store.games && typeof store.games === 'object' && !Array.isArray(store.games) && store.games[gameId]) {
      return store.games[gameId];
    }
    if (store.by_game_id && typeof store.by_game_id === 'object' && store.by_game_id[gameId]) {
      return store.by_game_id[gameId];
    }
    if (Array.isArray(store.records)) {
      for (var i = 0; i < store.records.length; i++) {
        if (store.records[i] && store.records[i].game_id === gameId) {
          return store.records[i];
        }
      }
    }
    return null;
  }

  function normalizePodiumList(list, defaultGroup) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var row = list[i];
      if (!row || typeof row !== 'object') continue;
      var modelId = String(row.model_id || row.model || row.name || '').trim();
      if (!modelId) continue;
      var scoreNorm = row.score_norm != null && !isNaN(Number(row.score_norm)) ? Number(row.score_norm) : null;
      var rawScore = row.score != null && !isNaN(Number(row.score)) ? Number(row.score) : null;
      var latencyMs = row.avg_latency_ms != null && !isNaN(Number(row.avg_latency_ms))
        ? Number(row.avg_latency_ms)
        : (row.latency_ms != null && !isNaN(Number(row.latency_ms)) ? Number(row.latency_ms) : null);
      var rankNum = row.rank != null && !isNaN(Number(row.rank)) ? Number(row.rank) : (i + 1);
      out.push({
        rank: rankNum,
        model_id: modelId,
        group: String(row.group || defaultGroup || ''),
        score: rawScore,
        score_norm: scoreNorm,
        avg_latency_ms: latencyMs,
        tokens_in: row.tokens_in != null && !isNaN(Number(row.tokens_in)) ? Number(row.tokens_in) : null,
        tokens_out: row.tokens_out != null && !isNaN(Number(row.tokens_out)) ? Number(row.tokens_out) : null,
        valid_actions: row.valid_actions != null && !isNaN(Number(row.valid_actions)) ? Number(row.valid_actions) : null,
        total_turns: row.total_turns != null && !isNaN(Number(row.total_turns)) ? Number(row.total_turns) : null,
        thought_excerpt: String(row.thought_excerpt || row.thought_summary || '').trim()
      });
    }
    out.sort(function (a, b) {
      if (a.rank !== b.rank) return a.rank - b.rank;
      var sa = a.score_norm != null ? a.score_norm : -1;
      var sb = b.score_norm != null ? b.score_norm : -1;
      return sb - sa;
    });
    return out;
  }

  function normalizeLiveRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var groupA = normalizePodiumList(raw.group_a_podium, 'group_a');
    var groupB = normalizePodiumList(raw.group_b_podium, 'group_b');
    var expandedGemini6 = normalizePodiumList(raw.expanded_gemini6_podium, 'expanded_gemini6');
    var oodAll8 = normalizePodiumList(raw.ood_all8_podium, 'ood');
    var cfRaw = raw.cross_finals;
    var crossFinals = null;
    if (cfRaw) {
      var cfList = Array.isArray(cfRaw) ? cfRaw : (Array.isArray(cfRaw.podium) ? cfRaw.podium : []);
      var cfPodium = normalizePodiumList(cfList, 'finals');
      if (cfPodium.length > 0) {
        var cfChamp = !Array.isArray(cfRaw) && cfRaw.champion
          ? String(typeof cfRaw.champion === 'object' ? (cfRaw.champion.model_id || '') : cfRaw.champion).trim()
          : cfPodium[0].model_id;
        var cfScore = !Array.isArray(cfRaw) && cfRaw.champion_score_norm != null && !isNaN(Number(cfRaw.champion_score_norm))
          ? Number(cfRaw.champion_score_norm)
          : cfPodium[0].score_norm;
        crossFinals = {
          champion: cfChamp || cfPodium[0].model_id,
          champion_score_norm: cfScore,
          seed: !Array.isArray(cfRaw) && cfRaw.seed != null ? cfRaw.seed : null,
          podium: cfPodium
        };
      }
    }

    var magpie = null;
    var mcRaw = raw.magpie_champions;
    if (mcRaw && typeof mcRaw === 'object') {
      var mcPodium = normalizePodiumList(Array.isArray(mcRaw) ? mcRaw : mcRaw.podium, 'magpie');
      var mcFinals = normalizePodiumList(Array.isArray(mcRaw) ? [] : (mcRaw.finals_podium || (mcRaw.finals && mcRaw.finals.podium)), 'magpie_finals');
      var mcExpanded = normalizePodiumList(Array.isArray(mcRaw) ? [] : mcRaw.expanded_podium, 'magpie_expanded');
      var mcOod = normalizePodiumList(Array.isArray(mcRaw) ? [] : mcRaw.ood_podium, 'magpie_ood');
      var mcPrimary = mcPodium.length > 0 ? mcPodium : (mcExpanded.length > 0 ? mcExpanded : mcOod);
      if (mcFinals.length > 0 || mcPrimary.length > 0) {
        var mcChamp = !Array.isArray(mcRaw) && mcRaw.champion
          ? String(mcRaw.champion).trim()
          : (mcFinals[0] ? mcFinals[0].model_id : (mcPrimary[0] ? mcPrimary[0].model_id : ''));
        var mcScore = !Array.isArray(mcRaw) && mcRaw.champion_score_norm != null && !isNaN(Number(mcRaw.champion_score_norm))
          ? Number(mcRaw.champion_score_norm)
          : (mcFinals[0] ? mcFinals[0].score_norm : (mcPrimary[0] ? mcPrimary[0].score_norm : null));
        magpie = {
          champion: mcChamp,
          championScore: mcScore,
          modelsTestedCount: !Array.isArray(mcRaw) && mcRaw.models_tested_count != null ? Number(mcRaw.models_tested_count) : mcPrimary.length,
          liveMatchesCount: !Array.isArray(mcRaw) && mcRaw.live_matches_count != null ? Number(mcRaw.live_matches_count) : 0,
          liveCallsCount: !Array.isArray(mcRaw) && mcRaw.live_calls_count != null ? Number(mcRaw.live_calls_count) : 0,
          finalsSeed: !Array.isArray(mcRaw) && mcRaw.finals && mcRaw.finals.seed != null ? mcRaw.finals.seed : null,
          finalsPodium: mcFinals,
          podium: mcPrimary
        };
      }
    }

    var multiseed = null;
    var msRaw = raw.multiseed || raw.seed_consistency;
    if (msRaw && typeof msRaw === 'object') {
      var seedsCount = msRaw.seeds_count != null ? Number(msRaw.seeds_count) : (Array.isArray(msRaw.seeds) ? msRaw.seeds.length : 0);
      if (seedsCount >= 2) {
        multiseed = {
          seedsCount: seedsCount,
          modelsWithMultiseed: msRaw.models_with_multiseed != null ? Number(msRaw.models_with_multiseed) : 0,
          scoreStddev: msRaw.score_stddev != null && !isNaN(Number(msRaw.score_stddev)) ? Number(msRaw.score_stddev) : null,
          seedConsistency: msRaw.seed_consistency != null && !isNaN(Number(msRaw.seed_consistency)) ? Number(msRaw.seed_consistency) : null
        };
      }
    }

    var champRaw = raw.overall_champion;
    var overallChampion = '';
    if (typeof champRaw === 'string') {
      overallChampion = champRaw.trim();
    } else if (champRaw && typeof champRaw === 'object') {
      overallChampion = String(champRaw.model_id || champRaw.name || '').trim();
    }
    if (!overallChampion) {
      if (crossFinals && crossFinals.champion) overallChampion = crossFinals.champion;
      else if (groupA.length > 0) overallChampion = groupA[0].model_id;
      else if (groupB.length > 0) overallChampion = groupB[0].model_id;
      else if (expandedGemini6.length > 0) overallChampion = expandedGemini6[0].model_id;
      else if (oodAll8.length > 0) overallChampion = oodAll8[0].model_id;
      else if (magpie && magpie.champion) overallChampion = magpie.champion;
    }

    var champScore = raw.overall_champion_score != null && !isNaN(Number(raw.overall_champion_score))
      ? Number(raw.overall_champion_score)
      : (crossFinals && crossFinals.champion_score_norm != null
        ? crossFinals.champion_score_norm
        : (groupA.length > 0 && groupA[0].score_norm != null
          ? groupA[0].score_norm
          : (groupB.length > 0 && groupB[0].score_norm != null
            ? groupB[0].score_norm
            : (expandedGemini6.length > 0 && expandedGemini6[0].score_norm != null
              ? expandedGemini6[0].score_norm
              : (oodAll8.length > 0 && oodAll8[0].score_norm != null
                ? oodAll8[0].score_norm
                : (magpie ? magpie.championScore : null))))));

    var uniqueModels = Object.create(null);
    var allEntries = groupA.concat(
      groupB,
      crossFinals ? crossFinals.podium : [],
      expandedGemini6,
      oodAll8,
      magpie ? magpie.podium.concat(magpie.finalsPodium) : []
    );
    for (var i = 0; i < allEntries.length; i++) {
      uniqueModels[allEntries[i].model_id] = 1;
    }
    var derivedModelsCount = Object.keys(uniqueModels).length;
    var modelsCount = raw.models_tested_count != null && !isNaN(Number(raw.models_tested_count)) && Number(raw.models_tested_count) > 0
      ? Number(raw.models_tested_count)
      : derivedModelsCount;

    var hasFinals = !!(crossFinals && crossFinals.podium.length > 0);
    var hasGroupB = groupB.length > 0;
    var hasGroupA = groupA.length > 0;
    var hasExpanded = expandedGemini6.length > 0;
    var hasOod = oodAll8.length > 0;
    var hasMagpie = !!(magpie && (magpie.podium.length > 0 || magpie.finalsPodium.length > 0));
    if (!hasGroupA && !hasGroupB && !hasFinals && !hasExpanded && !hasOod && !hasMagpie && !overallChampion) return null;

    var stage = String(raw.stage || (hasFinals ? 'final' : (hasGroupB ? 'wave2' : (hasExpanded ? 'wave2_expanded' : (hasOod ? 'ood' : 'wave1')))));
    return {
      game_id: String(raw.game_id || ''),
      title_zh: String(raw.title_zh || ''),
      tier: String(raw.tier || 'tier_s'),
      source: String(raw.source || ''),
      verified_live: raw.verified_live !== false,
      stage: stage,
      overallChampion: overallChampion,
      overallChampionScore: champScore,
      modelsTestedCount: modelsCount,
      liveMatchesCount: raw.live_matches_count != null && !isNaN(Number(raw.live_matches_count))
        ? Number(raw.live_matches_count)
        : ((hasGroupA ? 1 : 0) + (hasGroupB ? 1 : 0) + (hasFinals ? 1 : 0) + (hasExpanded ? 1 : 0) + (hasOod ? 1 : 0)),
      liveCallsCount: raw.live_calls_count != null && !isNaN(Number(raw.live_calls_count))
        ? Number(raw.live_calls_count)
        : 0,
      groupA: groupA,
      groupB: groupB,
      crossFinals: crossFinals,
      expandedGemini6: expandedGemini6,
      oodAll8: oodAll8,
      magpie: magpie,
      multiseed: multiseed
    };
  }

  function getLiveRecordForGame(gameId) {
    if (!gameId) return null;
    var store = getLiveRecordsStore();
    var raw = lookupGameInStore(store, gameId);
    if (!raw && root.MotionArenaV3 && root.MotionArenaV3.bench369LiveRecords && root.MotionArenaV3.bench369LiveRecords !== store) {
      raw = lookupGameInStore(root.MotionArenaV3.bench369LiveRecords, gameId);
    }
    return raw ? normalizeLiveRecord(raw) : null;
  }

  function formatScoreNorm(val, decimals) {
    if (val == null || isNaN(Number(val))) return '—';
    var n = Number(val);
    var d = typeof decimals === 'number' ? decimals : 2;
    return n.toFixed(d);
  }

  function formatLatencyMs(val) {
    if (val == null || isNaN(Number(val)) || Number(val) <= 0) return '—';
    return Math.round(Number(val)) + ' ms';
  }

  function buildLiveCoverageSummary(rec) {
    if (!rec) return null;
    var hasFinals = !!(rec.crossFinals && rec.crossFinals.podium.length > 0);
    var hasGroupA = rec.groupA.length > 0;
    var hasGroupB = rec.groupB.length > 0;
    var hasExpanded = rec.expandedGemini6 && rec.expandedGemini6.length > 0;
    var hasOod = rec.oodAll8 && rec.oodAll8.length > 0;
    var hasMagpie = !!(rec.magpie && (rec.magpie.podium.length > 0 || rec.magpie.finalsPodium.length > 0));
    var mCount = rec.modelsTestedCount || (rec.groupA.length + rec.groupB.length) || 4;
    if (hasFinals) {
      return {
        champion: rec.overallChampion,
        coverageText: mCount + '模 · 交叉决赛已验',
        stageCode: 'finals',
        stageLabel: '交叉决赛已验'
      };
    }
    if (hasGroupA && hasGroupB) {
      return {
        champion: rec.overallChampion,
        coverageText: mCount + '模 · A/B双组已验',
        stageCode: 'wave2',
        stageLabel: hasMagpie ? 'A/B + 跨生态已验' : 'A/B 双组已验'
      };
    }
    if (hasExpanded) {
      return {
        champion: rec.overallChampion,
        coverageText: mCount + '模 · ' + (hasMagpie ? '扩展双轨已验' : 'Gemini6已验'),
        stageCode: 'expanded',
        stageLabel: hasMagpie ? '扩展双轨已验' : 'Gemini 6模已验'
      };
    }
    if (hasGroupB && !hasGroupA) {
      var bCnt = rec.groupB.length || mCount;
      return {
        champion: rec.overallChampion,
        coverageText: hasMagpie ? (mCount + '模 · B组+跨生态') : ('B组' + bCnt + '强已验'),
        stageCode: 'wave2_b',
        stageLabel: hasMagpie ? 'B组 + 跨生态已验' : ('B组' + bCnt + '强已验')
      };
    }
    if (hasOod) {
      return {
        champion: rec.overallChampion,
        coverageText: mCount + '模 · OOD盲测已验',
        stageCode: 'ood',
        stageLabel: 'OOD 盲测已验'
      };
    }
    if (hasMagpie && !hasGroupA) {
      return {
        champion: rec.overallChampion,
        coverageText: mCount + '模 · 跨生态已验',
        stageCode: 'magpie',
        stageLabel: '跨生态已验'
      };
    }
    var aCnt = rec.groupA.length || mCount;
    return {
      champion: rec.overallChampion,
      coverageText: hasMagpie ? (mCount + '模 · A组+跨生态') : ('A组' + aCnt + '强已验'),
      stageCode: 'wave1',
      stageLabel: hasMagpie ? 'A组 + 跨生态已验' : ('A组' + aCnt + '强已验')
    };
  }

  function buildGlobalLiveSweepNote() {
    var store = getLiveRecordsStore();
    var b369 = (root.MotionArenaV3 && root.MotionArenaV3.bench369LiveRecords && root.MotionArenaV3.bench369LiveRecords.summary)
      ? root.MotionArenaV3.bench369LiveRecords.summary
      : null;
    if (b369 && Number(b369.bench100_scored || 0) > 0) {
      var bScored = Number(b369.bench100_scored || 0);
      var bTot = Number(b369.bench100_total || 100);
      var tCov = Number(b369.tier_s_covered || 0);
      var tTot = Number(b369.tier_s_total || 55);
      return 'Bench-100 实测 · ' + bScored + '/' + bTot + ' 已验（Tier-S ' + tCov + '/' + tTot + '）';
    }
    if (!store || !store.summary) return '';
    var s = store.summary;
    var covS = s.tier_s_covered != null ? Number(s.tier_s_covered) : 0;
    var d = getActiveData();
    var totS = s.tier_s_total != null ? Number(s.tier_s_total) : (d && Array.isArray(d.tier_s) ? d.tier_s.length : 55);
    if (covS <= 0) return '';
    var cf = s.cross_finals_covered != null ? Number(s.cross_finals_covered) : 0;
    var mc = s.models_tested_count != null ? Number(s.models_tested_count) : 4;
    if (cf > 0 && cf >= covS) {
      return 'AGY ' + mc + '模实测 · ' + cf + '/' + totS + ' 交叉决赛已验';
    }
    if (cf > 0) {
      return 'AGY ' + mc + '模实测 · ' + covS + '/' + totS + ' 已验（' + cf + ' 决赛）';
    }
    return 'AGY ' + mc + '模实测 · ' + covS + '/' + totS + ' 已验';
  }

  function escapeHtml(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeAttr(val) {
    return escapeHtml(val);
  }

  function normalizeText(val) {
    return String(val == null ? '' : val).toLowerCase().trim();
  }

  function utf8ToBase64(str) {
    try {
      if (typeof root.btoa === 'function') {
        var bytes = encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, function (_, p1) {
          return String.fromCharCode(parseInt(p1, 16));
        });
        return root.btoa(bytes);
      }
    } catch (_) {
      // ignore
    }
    try {
      if (typeof Buffer !== 'undefined') {
        return Buffer.from(str, 'utf8').toString('base64');
      }
    } catch (_) {
      // ignore
    }
    return '';
  }

  function truncateWordBoundary(str, maxLen) {
    var s = String(str || '').trim();
    if (s.length <= maxLen) return s;
    var cut = s.slice(0, maxLen);
    var lastSpace = cut.lastIndexOf(' ');
    if (lastSpace > Math.floor(maxLen * 0.55)) {
      cut = cut.slice(0, lastSpace);
    }
    return cut.replace(/[\s,·•—–-]+$/, '') + '…';
  }

  function makeFallbackSvgDataUri(item, kind) {
    var srcKey = (item && (item.source || kind)) || 'native_parent';
    var accent = GENRE_ACCENTS[srcKey] || '#475569';
    var id = String((item && (item.game_id || item.engine_id || item.id)) || 'game');
    var title = String((item && (item.title_zh || item.title || item.title_en || id)) || 'Game');
    var sub = String((item && (item.title_en || item.adapter_type || item.source || 'MotionArena')) || 'MotionArena');
    var badge = srcKey === 'botstudio'
      ? 'NODE KERNEL'
      : srcKey === 'pve_bespoke'
        ? 'PVE ARENA'
        : srcKey === 'vault_nas'
          ? 'VAULT H5'
          : srcKey === 'h5_c2'
            ? 'C2 ARCADE'
            : 'ENGINE';

    var safeTitleText = title.length > 15 ? title.slice(0, 14) + '…' : title;
    var titleFontSize = safeTitleText.length <= 8 ? 20 : safeTitleText.length <= 11 ? 17 : 15;
    var safeTitle = escapeHtml(safeTitleText);
    var safeSub = escapeHtml(truncateWordBoundary(sub, 36));
    var safeCode = escapeHtml(id.slice(0, 22).toUpperCase());

    // Pick a deterministic monochrome geometric motif placed strictly inside top-right zone (220..302 x 18..90)
    var h = 0;
    for (var i = 0; i < id.length; i++) {
      h = ((h << 5) - h + id.charCodeAt(i)) | 0;
    }
    var variant = Math.abs(h) % 5;
    var motif = '';
    if (variant === 0) {
      // Compact isometric board grid
      motif =
        '<g stroke="#CBD5E1" stroke-width="1.4" fill="none">' +
        '<rect x="208" y="34" width="84" height="84" rx="8" fill="#FFFFFF" stroke="#E2E8F0"/>' +
        '<line x1="236" y1="34" x2="236" y2="118"/><line x1="264" y1="34" x2="264" y2="118"/>' +
        '<line x1="208" y1="62" x2="292" y2="62"/><line x1="208" y1="90" x2="292" y2="90"/>' +
        '<circle cx="222" cy="48" r="7" fill="' + accent + '" stroke="none"/>' +
        '<circle cx="250" cy="76" r="7" fill="#334155" stroke="none"/>' +
        '<circle cx="278" cy="104" r="7" fill="#94A3B8" stroke="none"/>' +
        '</g>';
    } else if (variant === 1) {
      // Compact card fan / imperfect info motif
      motif =
        '<g stroke="#CBD5E1" stroke-width="1.6">' +
        '<rect x="208" y="46" width="44" height="62" rx="6" fill="#FFFFFF" transform="rotate(-12 230 77)"/>' +
        '<rect x="228" y="40" width="44" height="62" rx="6" fill="#F8FAFC" transform="rotate(0 250 71)"/>' +
        '<rect x="248" y="46" width="44" height="62" rx="6" fill="#FFFFFF" stroke="' + accent + '" transform="rotate(12 270 77)"/>' +
        '<circle cx="250" cy="71" r="6" fill="' + accent + '" stroke="none"/>' +
        '</g>';
    } else if (variant === 2) {
      // Compact trajectory / physics arc
      motif =
        '<g fill="none">' +
        '<path d="M196 112 Q242 26 296 92" stroke="' + accent + '" stroke-width="2.8" stroke-dasharray="5 4"/>' +
        '<rect x="196" y="112" width="102" height="5" rx="2" fill="#CBD5E1"/>' +
        '<rect x="242" y="76" width="8" height="36" rx="2" fill="#94A3B8"/>' +
        '<circle cx="196" cy="112" r="5.5" fill="#191C1D"/>' +
        '<circle cx="296" cy="92" r="7.5" fill="' + accent + '"/>' +
        '</g>';
    } else if (variant === 3) {
      // Compact radar / strategy rings
      motif =
        '<g fill="none" stroke="#CBD5E1" stroke-width="1.4">' +
        '<circle cx="250" cy="76" r="42" fill="#FFFFFF" stroke="#E2E8F0"/>' +
        '<circle cx="250" cy="76" r="28"/>' +
        '<circle cx="250" cy="76" r="14"/>' +
        '<line x1="208" y1="76" x2="292" y2="76"/>' +
        '<line x1="250" y1="34" x2="250" y2="118"/>' +
        '<line x1="250" y1="76" x2="278" y2="48" stroke="' + accent + '" stroke-width="2.4"/>' +
        '<circle cx="268" cy="58" r="4.5" fill="' + accent + '" stroke="none"/>' +
        '</g>';
    } else {
      // Compact modular stepped arena
      motif =
        '<g>' +
        '<rect x="206" y="88" width="24" height="28" rx="4" fill="#E2E8F0"/>' +
        '<rect x="238" y="66" width="24" height="50" rx="4" fill="#CBD5E1"/>' +
        '<rect x="270" y="42" width="24" height="74" rx="4" fill="' + accent + '"/>' +
        '<line x1="202" y1="120" x2="298" y2="120" stroke="#94A3B8" stroke-width="1.8"/>' +
        '</g>';
    }

    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" width="320" height="200">' +
      '<rect width="320" height="200" fill="#F4F4F5"/>' +
      '<rect x="0" y="0" width="320" height="4" fill="' + accent + '"/>' +
      '<g opacity="0.5" stroke="#E5E7EB" stroke-width="1">' +
      '<line x1="0" y1="40" x2="320" y2="40"/><line x1="0" y1="80" x2="320" y2="80"/>' +
      '<line x1="0" y1="120" x2="320" y2="120"/><line x1="0" y1="160" x2="320" y2="160"/>' +
      '</g>' +
      '<g transform="translate(88 -6) scale(0.72)">' + motif + '</g>' +
      '<text x="18" y="114" font-family="system-ui,-apple-system,PingFang SC,sans-serif" font-size="' + titleFontSize + '" font-weight="700" fill="#202123">' + safeTitle + '</text>' +
      '<text x="18" y="136" font-family="system-ui,-apple-system,sans-serif" font-size="11.5" fill="#505254">' + safeSub + '</text>' +
      '<line x1="18" y1="156" x2="302" y2="156" stroke="#D1D5DB" stroke-width="1"/>' +
      '<text x="18" y="177" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="9.5" fill="#646669">' + safeCode + '</text>' +
      '<text x="302" y="177" text-anchor="end" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="9.5" font-weight="600" fill="' + accent + '" letter-spacing="0.05em">' + badge + '</text>' +
      '</svg>';

    var b64 = utf8ToBase64(svg);
    return b64 ? 'data:image/svg+xml;base64,' + b64 : '';
  }

  var TIER_S_THUMB_IDS = {
    pve_gomoku: 1, pve_gametheory: 1, pve_debate: 1, pve_xmas_gift: 1, pve_blizzard: 1, pve_magic_tower: 1,
    'botstudio-caravan': 1, 'botstudio-rails': 1, 'botstudio-tycoon': 1, 'botstudio-lantern-watch': 1,
    'botstudio-mahjong': 1, 'botstudio-sealed-bid': 1, 'botstudio-doudizhu': 1, 'botstudio-zuma': 1,
    'botstudio-tank-code-as-policy': 1, 'wakr-ra2-gonghui': 1, 'p80-04-pvz': 1, 'p80-52-tank': 1,
    'p80-02-bunengsi': 1, 'p80-59-shenjingmao': 1, 'p80-58-3dboxing': 1, 'p80-63-squishybird': 1,
    'p431-cjmla': 1, 'p431-cutfruit': 1, 'p80-65-xiangqi': 1, 'waky-musket-brawl': 1,
    'native-tentacle-wars': 1, 'native-red-alert-rts': 1, 'native-warcraft-rts': 1,
    'native-outdoor-br': 1, 'native-vampire-survivor': 1, 'native-urban-purge': 1
  };

  function isHttpOrigin() {
    return typeof root.location !== 'undefined' && root.location &&
      (root.location.protocol === 'http:' || root.location.protocol === 'https:');
  }

  function resolveThumbSrc(item, kind) {
    if (item && typeof item.thumb_data_uri === 'string' && item.thumb_data_uri.indexOf('data:image/') === 0) {
      return item.thumb_data_uri;
    }
    if (item && typeof item.thumb_url === 'string' && item.thumb_url.indexOf('data:image/') === 0) {
      return item.thumb_url;
    }
    if (isHttpOrigin() && item) {
      if (typeof item.thumb_url === 'string' && item.thumb_url) {
        var cleanUrl = item.thumb_url.replace(/^\/+/, '');
        if (/^assets\/thumbs\//.test(cleanUrl)) {
          return cleanUrl.indexOf('?') >= 0 ? cleanUrl : (cleanUrl + '?v=20261227s7');
        }
        if (/^(assets\/|h5-games\/)/.test(cleanUrl)) {
          return cleanUrl;
        }
      }
      var gid = getEntryId(item);
      if (gid && TIER_S_THUMB_IDS[gid]) {
        return 'assets/thumbs/' + encodeURIComponent(gid) + '.webp?v=20261227s7';
      }
      if (gid && /^h5-\d{2}$/.test(gid)) {
        return 'h5-games/thumbs/' + gid + '.jpg';
      }
    }
    return makeFallbackSvgDataUri(item, kind);
  }

  function normalizeEnginePreset(engine, preset) {
    var engineId = engine.engine_id || engine.id || '';
    var presetId = preset.preset_id || preset.id || preset.raw_game_id || '';
    var rawGameId = preset.raw_game_id || preset.game_id || preset.id || presetId;
    var mode = preset.mode || engine.mode || '';
    var variant = preset.variant != null ? String(preset.variant) : '';
    var launchQuery = preset.launch_query || (
      mode
        ? ('?mode=' + encodeURIComponent(mode) + (variant ? '&variant=' + encodeURIComponent(variant) : ''))
        : ('?variant=' + encodeURIComponent(rawGameId))
    );
    return {
      engine_id: engineId,
      engine_title_zh: engine.title_zh || engine.title || engineId,
      preset_id: presetId,
      raw_game_id: rawGameId,
      title: preset.title || preset.title_zh || preset.name || rawGameId,
      mode: mode,
      variant: variant,
      category: preset.category || engine.category || '',
      launch_query: launchQuery,
      launch_url: preset.launch_url || ('index.html' + launchQuery)
    };
  }

  function getAllReachableVariantsInternal(data) {
    if (!data || !Array.isArray(data.parent_engines)) return [];
    var out = [];
    for (var i = 0; i < data.parent_engines.length; i++) {
      var eng = data.parent_engines[i];
      var presets = Array.isArray(eng.presets) ? eng.presets : [];
      for (var j = 0; j < presets.length; j++) {
        out.push(normalizeEnginePreset(eng, presets[j]));
      }
    }
    return out;
  }

  function normalizeLedgerReasonKey(entry) {
    var raw = String((entry && (entry.archive_reason || entry.reason_code || entry.reason_category || entry.reason || entry.category)) || 'other').toLowerCase();
    if (raw === 'folded_reskin_preset' || raw.indexOf('fold') >= 0 || raw.indexOf('reskin') >= 0 || entry.parent_engine_id) {
      return 'folded_reskin_preset';
    }
    if (raw === 'runtime_crash_quarantined' || raw.indexOf('crash') >= 0 || raw.indexOf('quarantin') >= 0 || String(entry.raw_game_id || entry.game_id || entry.archive_id || '') === 'h5-17') {
      return 'runtime_crash_quarantined';
    }
    if (raw === 'external_cdn_blocked' || raw.indexOf('cdn') >= 0 || raw.indexOf('external') >= 0) {
      return 'external_cdn_blocked';
    }
    if (raw === 'php_only_missing_html' || raw.indexOf('php') >= 0) {
      return 'php_only_missing_html';
    }
    if (raw === 'server_required' || raw.indexOf('server') >= 0 || raw.indexOf('backend') >= 0) {
      return 'server_required';
    }
    if (raw === 'encrypted_blocked' || raw.indexOf('encrypt') >= 0 || raw.indexOf('zip') >= 0) {
      return 'encrypted_blocked';
    }
    if (raw === 'non_game_demo' || raw === 'non_game_entry' || raw.indexOf('non_game') >= 0 || raw.indexOf('non-game') >= 0 || raw.indexOf('quiz') >= 0) {
      return 'non_game';
    }
    if (raw === 'low_video_roi_d_tier' || raw.indexOf('d_tier') >= 0 || raw.indexOf('d-tier') >= 0 || raw.indexOf('nas') >= 0) {
      return 'low_video_roi_d_tier';
    }
    return 'other';
  }

  function getEntryId(entry) {
    return String((entry && (entry.game_id || entry.raw_game_id || entry.archive_id || entry.id)) || '');
  }

  function getEntryTitle(entry) {
    return String((entry && (entry.title_zh || entry.title || entry.name || entry.title_en || getEntryId(entry))) || '');
  }

  function getEntryTitleEn(entry) {
    return String((entry && (entry.title_en || entry.en_title || '')) || '');
  }

  function getActions(item) {
    var a = (item && item.actions) || {};
    var id = getEntryId(item);
    var entry = (item && item.entry_url) || ('index.html?game=' + encodeURIComponent(id));
    return {
      play_url: a.play_url || entry,
      ai_url: a.ai_url || (entry + (entry.indexOf('?') >= 0 ? '&' : '?') + 'agent=1'),
      ghost_pve_url: a.ghost_pve_url || ('pve-platform/index.html?game=' + encodeURIComponent(id)),
      bench_url: a.bench_url || ('index.html#bench:' + encodeURIComponent(id)),
      video_url: a.video_url || ('index.html#video:' + encodeURIComponent(id))
    };
  }

  function matchesSearch(haystackParts, q) {
    if (!q) return true;
    var needle = normalizeText(q);
    if (!needle) return true;
    for (var i = 0; i < haystackParts.length; i++) {
      if (normalizeText(haystackParts[i]).indexOf(needle) >= 0) return true;
    }
    return false;
  }

  function buildSummary(data) {
    var s = (data && data.summary) || {};
    var tierS = Array.isArray(data && data.tier_s) ? data.tier_s : [];
    var tierB = Array.isArray(data && data.tier_b) ? data.tier_b : [];
    var tierD = Array.isArray(data && data.tier_d) ? data.tier_d : [];
    var engines = Array.isArray(data && data.parent_engines) ? data.parent_engines : [];
    var folded = getAllReachableVariantsInternal(data);
    var ocrCount = 0;
    for (var i = 0; i < tierS.length; i++) {
      if (String(tierS[i].score_mode || '').toLowerCase().indexOf('ocr') >= 0) ocrCount++;
    }
    return {
      tier_s: tierS.length,
      tier_b: tierB.length,
      tier_d: tierD.length,
      parent_engines: engines.length,
      folded_variants: folded.length,
      botstudio_kernels: s.botstudio_kernels != null ? s.botstudio_kernels : 0,
      vault_games: s.vault_games != null ? s.vault_games : 0,
      c2_games: s.c2_games != null ? s.c2_games : 0,
      pve_bespoke: s.pve_bespoke != null ? s.pve_bespoke : 0,
      nas_archived: s.nas_archived != null ? s.nas_archived : 0,
      ocr_in_tier_s: ocrCount,
      reskin_bloat_pct: 0
    };
  }

  function initSelectedPresets(data) {
    if (!data || !Array.isArray(data.parent_engines)) return;
    for (var i = 0; i < data.parent_engines.length; i++) {
      var eng = data.parent_engines[i];
      var eid = eng.engine_id || eng.id;
      if (!eid) continue;
      if (!state.selectedPresets[eid] && Array.isArray(eng.presets) && eng.presets.length > 0) {
        var first = normalizeEnginePreset(eng, eng.presets[0]);
        state.selectedPresets[eid] = first.preset_id;
      }
    }
  }

  function injectStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '/* MotionArena v3 Tiered Catalog — Codex Gray, Borderless Minimalism, Zero Green */',
      '.ma-portal-root {',
      '  --ma-bg: #FFFFFF;',
      '  --ma-surface: #F9F9F9;',
      '  --ma-surface-2: #F4F4F5;',
      '  --ma-hover: #F3F3F3;',
      '  --ma-selected: #EEEFEF;',
      '  --ma-hairline: #E5E7EB;',
      '  --ma-heading: #202123;',
      '  --ma-body: #4E5052;',
      '  --ma-muted: #646669;',
      '  --ma-cta-bg: #191C1D;',
      '  --ma-cta-hover: #343839;',
      '  --ma-cta-ink: #FFFFFF;',
      '  --ma-focus: #191C1D;',
      '  --ma-blue-ink: #1D4ED8;',
      '  --ma-blue-bg: #EFF6FF;',
      '  --ma-amber-ink: #B45309;',
      '  --ma-amber-bg: #FEF3C7;',
      '  --ma-red-ink: #B91C1C;',
      '  --ma-red-bg: #FEE2E2;',
      '  --ma-slate-ink: #475569;',
      '  --ma-slate-bg: #F1F5F9;',
      '  --ma-bar-fill: #202123;',
      '  --ma-bar-muted: #87898B;',
      '  --ma-bar-track: #EEEFEF;',
      '  --ma-font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;',
      '  --ma-font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;',
      '  font-family: var(--ma-font-sans);',
      '  background: var(--ma-bg);',
      '  color: var(--ma-body);',
      '  min-height: 100vh;',
      '  width: 100%;',
      '  box-sizing: border-box;',
      '  line-height: 1.45;',
      '  -webkit-font-smoothing: antialiased;',
      '  overflow-x: clip;',
      '}',
      '.ma-portal-root *, .ma-portal-root *::before, .ma-portal-root *::after { box-sizing: border-box; }',
      '.ma-portal-root[data-theme="dark"] {',
      '  --ma-bg: #111315;',
      '  --ma-surface: #181B1F;',
      '  --ma-surface-2: #1E2228;',
      '  --ma-hover: #22262D;',
      '  --ma-selected: #282D35;',
      '  --ma-hairline: #2C313A;',
      '  --ma-heading: #F3F4F6;',
      '  --ma-body: #D1D5DB;',
      '  --ma-muted: #9CA3AF;',
      '  --ma-cta-bg: #F3F4F6;',
      '  --ma-cta-hover: #FFFFFF;',
      '  --ma-cta-ink: #111315;',
      '  --ma-focus: #93C5FD;',
      '  --ma-blue-ink: #93C5FD;',
      '  --ma-blue-bg: rgba(37, 99, 235, 0.22);',
      '  --ma-amber-ink: #FCD34D;',
      '  --ma-amber-bg: rgba(180, 83, 9, 0.24);',
      '  --ma-red-ink: #FCA5A5;',
      '  --ma-red-bg: rgba(185, 28, 28, 0.24);',
      '  --ma-slate-ink: #CBD5E1;',
      '  --ma-slate-bg: rgba(148, 163, 184, 0.16);',
      '  --ma-bar-fill: #F3F4F6;',
      '  --ma-bar-muted: #6C747D;',
      '  --ma-bar-track: #22262D;',
      '}',
      '.ma-portal-root .ma-tabular { font-variant-numeric: tabular-nums; }',
      '.ma-portal-root :focus-visible {',
      '  outline: 2px solid var(--ma-focus);',
      '  outline-offset: 2px;',
      '}',
      '.ma-portal-root button {',
      '  font-family: inherit;',
      '  border: 0;',
      '  box-shadow: none;',
      '  background: transparent;',
      '  color: inherit;',
      '  cursor: pointer;',
      '  transition: background-color 140ms cubic-bezier(0.2, 0.7, 0.3, 1), color 140ms cubic-bezier(0.2, 0.7, 0.3, 1);',
      '}',
      '.ma-portal-root button:hover { background: var(--ma-hover); }',
      '.ma-portal-root button.ma-btn-primary {',
      '  background: var(--ma-cta-bg);',
      '  color: var(--ma-cta-ink);',
      '  font-weight: 600;',
      '}',
      '.ma-portal-root button.ma-btn-primary:hover { background: var(--ma-cta-hover); }',
      '.ma-portal-root .ma-sr-only {',
      '  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;',
      '  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;',
      '}',
      /* App Shell: sticky sidebar + main */
      '.ma-shell {',
      '  display: grid;',
      '  grid-template-columns: 224px minmax(0, 1fr);',
      '  align-items: start;',
      '  min-height: 100vh;',
      '}',
      '.ma-sidebar {',
      '  position: sticky;',
      '  top: 0;',
      '  align-self: start;',
      '  min-height: 100vh;',
      '  background: var(--ma-surface);',
      '  padding: 18px 12px 16px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 18px;',
      '}',
      '.ma-brand {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 9px;',
      '  padding: 4px 10px;',
      '  color: var(--ma-heading);',
      '  text-decoration: none;',
      '}',
      '.ma-brand-name { font-size: 14px; font-weight: 700; letter-spacing: -0.015em; }',
      '.ma-brand-ver { font-family: var(--ma-font-mono); font-size: 11px; color: var(--ma-muted); margin-left: 2px; }',
      '.ma-nav { display: flex; flex-direction: column; gap: 2px; }',
      '.ma-nav-item {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  width: 100%;',
      '  padding: 8px 10px;',
      '  border-radius: 7px;',
      '  font-size: 13px;',
      '  font-weight: 500;',
      '  color: var(--ma-body);',
      '  text-align: left;',
      '}',
      '.ma-nav-item[aria-current="page"] {',
      '  background: var(--ma-selected);',
      '  color: var(--ma-heading);',
      '  font-weight: 600;',
      '}',
      '.ma-nav-count { font-family: var(--ma-font-mono); font-size: 11.5px; color: var(--ma-muted); }',
      '.ma-sidebar-divider { height: 1px; background: var(--ma-hairline); margin: 0 10px; }',
      '.ma-sidebar-meta { padding: 0 10px; display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--ma-muted); }',
      '.ma-sidebar-meta-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }',
      '.ma-sidebar-meta-val { font-family: var(--ma-font-mono); color: var(--ma-heading); font-weight: 600; font-size: 11.5px; }',
      '.ma-sidebar-foot { margin-top: auto; display: flex; flex-direction: column; gap: 4px; padding-top: 12px; }',
      '.ma-theme-btn {',
      '  display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 7px;',
      '  font-size: 12.5px; font-weight: 500; color: var(--ma-body); width: 100%; text-align: left;',
      '}',
      /* Main Column */
      '.ma-main { min-width: 0; display: flex; flex-direction: column; }',
      '.ma-topbar {',
      '  position: sticky;',
      '  top: 0;',
      '  z-index: 20;',
      '  background: var(--ma-bg);',
      '  border-bottom: 1px solid var(--ma-hairline);',
      '  padding: 10px 24px;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 12px;',
      '}',
      '.ma-search-wrap {',
      '  flex: 1 1 auto;',
      '  max-width: 520px;',
      '  min-width: 0;',
      '  position: relative;',
      '  display: flex;',
      '  align-items: center;',
      '  background: var(--ma-surface);',
      '  border-radius: 8px;',
      '  border: 1px solid var(--ma-hairline);',
      '  padding: 0 10px;',
      '  height: 36px;',
      '}',
      '.ma-search-wrap:focus-within { border-color: var(--ma-focus); }',
      '.ma-search-icon { color: var(--ma-muted); flex: 0 0 auto; margin-right: 7px; display: flex; }',
      '.ma-search-input {',
      '  flex: 1 1 auto;',
      '  min-width: 0;',
      '  width: 100%;',
      '  height: 100%;',
      '  border: 0;',
      '  background: transparent;',
      '  color: var(--ma-heading);',
      '  font-family: inherit;',
      '  font-size: 13px;',
      '  outline: none;',
      '}',
      '.ma-search-input::placeholder { color: var(--ma-muted); }',
      '.ma-search-clear {',
      '  flex: 0 0 auto;',
      '  padding: 3px 6px;',
      '  border-radius: 4px;',
      '  font-size: 12px;',
      '  color: var(--ma-muted);',
      '}',
      '.ma-search-stat {',
      '  flex: 0 0 auto;',
      '  font-family: var(--ma-font-mono);',
      '  font-size: 11px;',
      '  color: var(--ma-muted);',
      '  margin-left: 6px;',
      '  white-space: nowrap;',
      '}',
      '.ma-topbar-actions { display: flex; align-items: center; gap: 6px; margin-left: auto; flex: 0 0 auto; }',
      '.ma-topbar-btn {',
      '  padding: 7px 10px;',
      '  border-radius: 7px;',
      '  font-size: 12.5px;',
      '  font-weight: 500;',
      '  color: var(--ma-heading);',
      '  white-space: nowrap;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '}',
      '.ma-topbar-btn-soft { background: var(--ma-surface); }',
      '.ma-mobile-theme-btn { display: none; }',
      '.ma-mobile-nav { display: none; }',
      /* Content container */
      '.ma-content { padding: 18px 24px 56px; display: flex; flex-direction: column; gap: 28px; min-width: 0; }',
      /* Compact Hero + Single continuous metric bar */
      '.ma-hero {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 14px 24px;',
      '}',
      '.ma-hero-copy { min-width: 0; flex: 1 1 320px; }',
      '.ma-h1 { margin: 0; font-size: 21px; font-weight: 700; letter-spacing: -0.02em; color: var(--ma-heading); line-height: 1.25; }',
      '.ma-hero-sub { margin: 4px 0 0; font-size: 13px; color: var(--ma-muted); }',
      '.ma-summary-bar {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: stretch;',
      '  background: var(--ma-surface);',
      '  border-radius: 9px;',
      '  padding: 4px;',
      '  gap: 2px;',
      '}',
      '.ma-metric-btn {',
      '  display: flex;',
      '  flex-direction: column;',
      '  align-items: flex-start;',
      '  justify-content: center;',
      '  padding: 7px 13px;',
      '  border-radius: 6px;',
      '  text-align: left;',
      '  min-width: 88px;',
      '}',
      '.ma-metric-val { font-size: 16px; font-weight: 700; color: var(--ma-heading); line-height: 1.2; font-variant-numeric: tabular-nums; }',
      '.ma-metric-lbl { font-size: 11px; color: var(--ma-muted); margin-top: 2px; white-space: nowrap; }',
      /* Search cross-tier hit strip */
      '.ma-search-hits {',
      '  background: var(--ma-surface);',
      '  border-radius: 8px;',
      '  padding: 10px 14px;',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px 16px;',
      '  font-size: 12.5px;',
      '  color: var(--ma-body);',
      '}',
      '.ma-search-hits-links { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }',
      '.ma-inline-link { padding: 4px 8px; border-radius: 6px; font-size: 12px; font-weight: 500; color: var(--ma-heading); background: var(--ma-selected); }',
      /* Section Header */
      '.ma-section { display: flex; flex-direction: column; gap: 12px; min-width: 0; }',
      '.ma-section-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px 16px; }',
      '.ma-h2 { margin: 0; font-size: 16px; font-weight: 700; color: var(--ma-heading); letter-spacing: -0.01em; display: inline-flex; align-items: center; gap: 8px; }',
      '.ma-section-note { font-size: 12.5px; color: var(--ma-muted); }',
      /* Continuous borderless filter strip */
      '.ma-filter-strip {',
      '  display: inline-flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  background: var(--ma-surface);',
      '  border-radius: 8px;',
      '  padding: 3px;',
      '  gap: 2px;',
      '  max-width: 100%;',
      '}',
      '.ma-tab-btn {',
      '  padding: 5px 10px;',
      '  border-radius: 6px;',
      '  font-size: 12px;',
      '  font-weight: 500;',
      '  color: var(--ma-muted);',
      '  white-space: nowrap;',
      '}',
      '.ma-tab-btn[aria-pressed="true"] {',
      '  background: var(--ma-selected);',
      '  color: var(--ma-heading);',
      '  font-weight: 600;',
      '}',
      /* Badges (status ONLY, zero green!) */
      '.ma-badge {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  padding: 2px 6px;',
      '  border-radius: 4px;',
      '  font-size: 10.5px;',
      '  font-weight: 600;',
      '  line-height: 1.35;',
      '  white-space: nowrap;',
      '}',
      '.ma-badge-blue { background: var(--ma-blue-bg); color: var(--ma-blue-ink); }',
      '.ma-badge-amber { background: var(--ma-amber-bg); color: var(--ma-amber-ink); }',
      '.ma-badge-red { background: var(--ma-red-bg); color: var(--ma-red-ink); }',
      '.ma-badge-slate { background: var(--ma-slate-bg); color: var(--ma-slate-ink); }',
      /* Tier-S Flagship Grid (align-items: start; zero orphans via lead span classes) */
      '.ma-tier-s-grid {',
      '  display: grid;',
      '  grid-template-columns: repeat(3, minmax(0, 1fr));',
      '  gap: 16px;',
      '  align-items: start;',
      '}',
      '.ma-card {',
      '  background: var(--ma-bg);',
      '  border-bottom: 1px solid var(--ma-hairline);',
      '  padding-bottom: 12px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 9px;',
      '  min-width: 0;',
      '  align-self: start;',
      '}',
      '.ma-card-thumb-wrap {',
      '  position: relative;',
      '  width: 100%;',
      '  aspect-ratio: 16 / 10;',
      '  background: var(--ma-surface-2);',
      '  border-radius: 8px;',
      '  overflow: hidden;',
      '}',
      '.ma-card-thumb {',
      '  width: 100%;',
      '  height: 100%;',
      '  object-fit: cover;',
      '  display: block;',
      '}',
      '.ma-card-thumb-badge {',
      '  position: absolute;',
      '  top: 10px;',
      '  left: 10px;',
      '  padding: 3px 7px;',
      '  border-radius: 5px;',
      '  font-size: 10.5px;',
      '  font-weight: 600;',
      '}',
      '.ma-card-thumb-badge.ma-badge-blue { background: #1D4ED8; color: #FFFFFF; }',
      '.ma-card-thumb-badge.ma-badge-amber { background: #B45309; color: #FFFFFF; }',
      '.ma-card-thumb-badge.ma-badge-red { background: #B91C1C; color: #FFFFFF; }',
      '.ma-card-thumb-badge.ma-badge-slate { background: #191C1D; color: #FFFFFF; }',
      '.ma-portal-root[data-theme="dark"] .ma-card-thumb-badge.ma-badge-blue { background: #1E40AF; color: #FFFFFF; }',
      '.ma-portal-root[data-theme="dark"] .ma-card-thumb-badge.ma-badge-amber { background: #92400E; color: #FFFFFF; }',
      '.ma-portal-root[data-theme="dark"] .ma-card-thumb-badge.ma-badge-red { background: #991B1B; color: #FFFFFF; }',
      '.ma-portal-root[data-theme="dark"] .ma-card-thumb-badge.ma-badge-slate { background: #181B1F; color: #F3F4F6; }',
      '.ma-portal-root[data-theme="dark"] .ma-card-thumb[data-thumb-kind="svg"] { filter: invert(0.89) hue-rotate(180deg) contrast(0.96); }',
      '.ma-card-head { display: flex; flex-direction: column; gap: 2px; min-width: 0; }',
      '.ma-card-title-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; }',
      '.ma-card-title {',
      '  margin: 0;',
      '  font-size: 14.5px;',
      '  font-weight: 650;',
      '  color: var(--ma-heading);',
      '  letter-spacing: -0.01em;',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '  white-space: nowrap;',
      '}',
      '.ma-card-ver { font-family: var(--ma-font-mono); font-size: 10.5px; color: var(--ma-muted); flex: 0 0 auto; }',
      '.ma-card-en {',
      '  font-size: 12px;',
      '  color: var(--ma-muted);',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '  white-space: nowrap;',
      '}',
      '.ma-card-meta {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  gap: 4px 8px;',
      '  font-size: 11.5px;',
      '  color: var(--ma-muted);',
      '}',
      '.ma-card-meta-dot { color: var(--ma-hairline); }',
      '.ma-card-actions {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  gap: 4px;',
      '  margin-top: 2px;',
      '}',
      '.ma-act-btn {',
      '  padding: 5px 8px;',
      '  border-radius: 6px;',
      '  font-size: 11.5px;',
      '  font-weight: 500;',
      '  color: var(--ma-body);',
      '  white-space: nowrap;',
      '  min-height: 28px;',
      '}',
      '.ma-act-btn.ma-btn-primary { padding: 5px 10px; }',
      /* Featured wide card for zero last-row orphan cards */
      '.ma-card.ma-span-3 {',
      '  grid-column: 1 / -1;',
      '  display: grid;',
      '  grid-template-columns: minmax(220px, 340px) minmax(0, 1fr);',
      '  gap: 18px;',
      '  align-items: center;',
      '  background: var(--ma-surface);',
      '  border-radius: 10px;',
      '  padding: 14px;',
      '  border-bottom: 0;',
      '}',
      '.ma-card.ma-span-3 .ma-card-body { display: flex; flex-direction: column; gap: 10px; min-width: 0; }',
      '.ma-card.ma-span-3 .ma-card-title { font-size: 17px; white-space: normal; }',
      '.ma-card.ma-span-2 {',
      '  grid-column: span 2;',
      '  display: grid;',
      '  grid-template-columns: minmax(300px, 50%) minmax(0, 1fr);',
      '  gap: 20px;',
      '  align-items: center;',
      '  background: var(--ma-surface);',
      '  border-radius: 10px;',
      '  padding: 16px;',
      '  border-bottom: 0;',
      '}',
      '.ma-card.ma-span-2 .ma-card-body { display: flex; flex-direction: column; gap: 9px; min-width: 0; }',
      '.ma-card-body { display: flex; flex-direction: column; gap: 8px; min-width: 0; }',
      '.ma-card-note { font-size: 12px; color: var(--ma-body); margin: 0; }',
      /* 10 Parent Engines Grid */
      '.ma-engines-grid {',
      '  display: grid;',
      '  grid-template-columns: repeat(2, minmax(0, 1fr));',
      '  gap: 14px;',
      '  align-items: start;',
      '}',
      '.ma-engine-card {',
      '  background: var(--ma-surface);',
      '  border-radius: 10px;',
      '  padding: 14px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '  min-width: 0;',
      '  align-self: start;',
      '}',
      '.ma-engine-card.ma-engine-highlight {',
      '  outline: 2px solid var(--ma-blue-ink);',
      '  outline-offset: -2px;',
      '}',
      '.ma-engine-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; min-width: 0; }',
      '.ma-engine-title-wrap { display: flex; align-items: center; gap: 9px; min-width: 0; }',
      '.ma-engine-icon { width: 30px; height: 30px; border-radius: 7px; background: var(--ma-selected); color: var(--ma-heading); display: flex; align-items: center; justify-content: center; flex: 0 0 auto; font-family: var(--ma-font-mono); font-size: 12px; font-weight: 700; }',
      '.ma-engine-title { margin: 0; font-size: 14px; font-weight: 650; color: var(--ma-heading); }',
      '.ma-engine-sub { font-size: 11.5px; color: var(--ma-muted); }',
      '.ma-engine-picker-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }',
      '.ma-engine-label { font-size: 12px; font-weight: 500; color: var(--ma-muted); white-space: nowrap; }',
      '.ma-engine-select {',
      '  flex: 1 1 180px;',
      '  min-width: 0;',
      '  height: 36px;',
      '  padding: 0 10px;',
      '  border-radius: 7px;',
      '  border: 0;',
      '  box-shadow: none;',
      '  background: var(--ma-bg);',
      '  color: var(--ma-heading);',
      '  font-family: inherit;',
      '  font-size: 12.5px;',
      '  cursor: pointer;',
      '}',
      '.ma-engine-select:hover { background: var(--ma-hover); }',
      '.ma-engine-readout {',
      '  background: var(--ma-bg);',
      '  border-radius: 7px;',
      '  padding: 9px 11px;',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '}',
      '.ma-engine-readout-meta { min-width: 0; flex: 1 1 180px; }',
      '.ma-engine-variant-name { font-size: 12.5px; font-weight: 600; color: var(--ma-heading); }',
      '.ma-engine-query { font-family: var(--ma-font-mono); font-size: 11px; color: var(--ma-muted); word-break: break-all; margin-top: 2px; }',
      '.ma-engine-chips-toggle { font-size: 12px; font-weight: 500; color: var(--ma-muted); padding: 4px 8px; border-radius: 6px; align-self: flex-start; }',
      '.ma-preset-chips { display: flex; flex-wrap: wrap; gap: 5px; }',
      '.ma-preset-chip {',
      '  padding: 4px 8px;',
      '  border-radius: 5px;',
      '  font-size: 11.5px;',
      '  color: var(--ma-body);',
      '  background: var(--ma-bg);',
      '  max-width: 100%;',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '  white-space: nowrap;',
      '}',
      '.ma-preset-chip[aria-pressed="true"] {',
      '  background: var(--ma-cta-bg);',
      '  color: var(--ma-cta-ink);',
      '  font-weight: 600;',
      '}',
      /* Collapsible Tier-B Blind Arcade */
      '.ma-tier-b-details {',
      '  background: var(--ma-surface);',
      '  border-radius: 10px;',
      '  padding: 14px 16px;',
      '}',
      '.ma-tier-b-summary {',
      '  list-style: none;',
      '  cursor: pointer;',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px 16px;',
      '  font-weight: 650;',
      '  color: var(--ma-heading);',
      '  font-size: 14.5px;',
      '}',
      '.ma-tier-b-summary::-webkit-details-marker { display: none; }',
      '.ma-tier-b-body { margin-top: 14px; display: flex; flex-direction: column; gap: 12px; }',
      '.ma-tier-b-grid {',
      '  display: grid;',
      '  grid-template-columns: repeat(4, minmax(0, 1fr));',
      '  gap: 12px;',
      '  align-items: start;',
      '}',
      '.ma-b-card {',
      '  background: var(--ma-bg);',
      '  border-radius: 8px;',
      '  overflow: hidden;',
      '  display: flex;',
      '  flex-direction: column;',
      '  min-width: 0;',
      '}',
      '.ma-b-thumb { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; display: block; background: var(--ma-surface-2); }',
      '.ma-b-body { padding: 8px 9px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }',
      '.ma-b-title { font-size: 12.5px; font-weight: 600; color: var(--ma-heading); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.ma-b-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; }',
      '.ma-b-src { font-family: var(--ma-font-mono); font-size: 10.5px; color: var(--ma-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.ma-b-launch { padding: 3px 7px; border-radius: 5px; font-size: 11px; font-weight: 600; background: var(--ma-selected); color: var(--ma-heading); white-space: nowrap; }',
      /* Tier-D Audit Ledger Drawer */
      '.ma-drawer-backdrop {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 60;',
      '  background: rgba(17, 19, 21, 0.36);',
      '  display: flex;',
      '  justify-content: flex-end;',
      '}',
      '.ma-drawer-backdrop[hidden] { display: none; }',
      '.ma-drawer {',
      '  width: min(880px, 100vw);',
      '  height: 100vh;',
      '  background: var(--ma-bg);',
      '  border-left: 1px solid var(--ma-hairline);',
      '  display: flex;',
      '  flex-direction: column;',
      '  min-width: 0;',
      '}',
      '.ma-drawer-head {',
      '  padding: 14px 20px;',
      '  border-bottom: 1px solid var(--ma-hairline);',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 12px;',
      '  background: var(--ma-surface);',
      '}',
      '.ma-drawer-title { margin: 0; font-size: 15.5px; font-weight: 700; color: var(--ma-heading); }',
      '.ma-drawer-sub { font-size: 12px; color: var(--ma-muted); margin-top: 2px; }',
      '.ma-drawer-filters { padding: 10px 20px; border-bottom: 1px solid var(--ma-hairline); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }',
      '.ma-drawer-scroll { flex: 1 1 auto; overflow: auto; padding: 0 20px 20px; }',
      '.ma-ledger-table { width: 100%; border-collapse: collapse; font-size: 12px; }',
      '.ma-ledger-table th {',
      '  position: sticky; top: 0; z-index: 2;',
      '  background: var(--ma-bg);',
      '  text-align: left;',
      '  padding: 10px 8px;',
      '  font-size: 11px;',
      '  font-weight: 600;',
      '  color: var(--ma-muted);',
      '  border-bottom: 1px solid var(--ma-hairline);',
      '  white-space: nowrap;',
      '}',
      '.ma-ledger-table td { padding: 8px 8px; border-bottom: 1px solid var(--ma-hairline); vertical-align: middle; color: var(--ma-body); }',
      '.ma-ledger-id { font-family: var(--ma-font-mono); font-size: 11px; color: var(--ma-muted); word-break: break-all; }',
      '.ma-ledger-name { font-weight: 500; color: var(--ma-heading); }',
      '.ma-jump-btn { padding: 4px 8px; border-radius: 5px; font-size: 11.5px; font-weight: 600; color: var(--ma-blue-ink); background: var(--ma-blue-bg); white-space: nowrap; }',
      '.ma-jump-btn:hover { background: var(--ma-selected); color: var(--ma-heading); }',
      '.ma-drawer-foot {',
      '  padding: 10px 20px;',
      '  border-top: 1px solid var(--ma-hairline);',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  background: var(--ma-surface);',
      '  font-size: 12px;',
      '  color: var(--ma-muted);',
      '}',
      '.ma-pager { display: flex; align-items: center; gap: 6px; }',
      '.ma-pager-btn { padding: 5px 9px; border-radius: 6px; font-size: 12px; color: var(--ma-heading); background: var(--ma-bg); }',
      '.ma-pager-btn:disabled { color: var(--ma-muted); cursor: default; }',
      /* Non-blocking Action Sheet / Toast */
      '.ma-sheet {',
      '  position: fixed;',
      '  right: 18px;',
      '  bottom: 18px;',
      '  z-index: 70;',
      '  width: min(400px, calc(100vw - 24px));',
      '  background: var(--ma-surface);',
      '  border: 1px solid var(--ma-hairline);',
      '  border-radius: 10px;',
      '  padding: 14px 16px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 9px;',
      '  color: var(--ma-body);',
      '}',
      '.ma-sheet[hidden] { display: none; }',
      '.ma-sheet-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }',
      '.ma-sheet-title { font-size: 13.5px; font-weight: 700; color: var(--ma-heading); margin: 0; }',
      '.ma-sheet-url { font-family: var(--ma-font-mono); font-size: 11px; color: var(--ma-heading); background: var(--ma-bg); padding: 7px 9px; border-radius: 6px; word-break: break-all; }',
      '.ma-sheet-note { font-size: 12px; color: var(--ma-muted); margin: 0; }',
      '.ma-sheet-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }',
      '.ma-empty { padding: 28px 16px; text-align: center; background: var(--ma-surface); border-radius: 9px; color: var(--ma-muted); font-size: 13px; }',
      /* Architecture Philosophy Collapsible Section (Codex Gray, zero green, zero bloat) */
      '.ma-arch-body { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 14px; background: var(--ma-bg); border-top: 1px solid var(--ma-hairline); }',
      '.ma-arch-lead { margin: 0; font-size: 13px; color: var(--ma-body); line-height: 1.6; }',
      '.ma-arch-lead strong { color: var(--ma-heading); }',
      '.ma-arch-layers { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; align-items: start; }',
      '.ma-arch-card { background: var(--ma-surface); border-radius: 8px; padding: 12px 14px; display: flex; flex-direction: column; gap: 5px; min-width: 0; }',
      '.ma-arch-kicker { font-family: var(--ma-font-mono); font-size: 11px; color: var(--ma-muted); }',
      '.ma-arch-title { margin: 0; font-size: 13.5px; font-weight: 700; color: var(--ma-heading); }',
      '.ma-arch-desc { margin: 0; font-size: 12px; color: var(--ma-body); line-height: 1.55; }',
      '.ma-arch-flow { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; align-items: start; }',
      '.ma-arch-step { background: var(--ma-surface); border-radius: 6px; padding: 10px 12px; display: flex; flex-direction: column; gap: 3px; min-width: 0; }',
      '.ma-arch-step-num { font-family: var(--ma-font-mono); font-size: 11px; font-weight: 700; color: var(--ma-heading); }',
      '.ma-arch-step-txt { font-size: 11.5px; color: var(--ma-body); line-height: 1.45; }',
      '.ma-arch-modes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; align-items: start; }',
      '.ma-arch-mode { background: var(--ma-surface); border-radius: 6px; padding: 10px 12px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }',
      '.ma-arch-code { font-family: var(--ma-font-mono); font-size: 11px; color: var(--ma-heading); background: var(--ma-bg); padding: 4px 7px; border-radius: 4px; word-break: break-word; }',
      '.ma-arch-axis { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; align-items: start; }',
      '@media (max-width: 900px) {',
      '  .ma-arch-layers, .ma-arch-modes, .ma-arch-axis { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-arch-flow { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
      '}',
      '@media (max-width: 560px) {',
      '  .ma-arch-flow { grid-template-columns: minmax(0, 1fr); }',
      '}',
      '.ma-footer-note { font-size: 11.5px; color: var(--ma-muted); padding-top: 8px; border-top: 1px solid var(--ma-hairline); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 16px; }',
      /* Embedded Editorial Gallery Mode (used inside main #viewArena without duplicate chrome) */
      '.ma-portal-root.ma-portal-embedded { min-height: 0; background: transparent; }',
      '.ma-portal-embedded .ma-content { padding: 0 0 36px; gap: 24px; }',
      '.ma-embedded-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; }',
      '.ma-portal-embedded .ma-search-wrap { flex: 0 1 340px; max-width: 340px; border: 0; border-radius: 6px; height: 36px; background: var(--ma-surface); }',
      '.ma-portal-embedded .ma-search-wrap:focus-within { outline: 2px solid var(--ma-focus); outline-offset: 1px; }',
      '.ma-portal-embedded .ma-filter-strip { border-radius: 6px; padding: 3px; }',
      '.ma-portal-embedded .ma-tab-btn { font-weight: 500; border-radius: 5px; }',
      '.ma-portal-embedded .ma-h2 { font-size: 15px; font-weight: 500; }',
      '.ma-portal-embedded .ma-tier-s-grid { gap: 22px 18px; }',
      '.ma-portal-embedded .ma-card { background: transparent; border-bottom: 0; padding-bottom: 4px; gap: 10px; }',
      '.ma-portal-embedded .ma-card-thumb-wrap { border-radius: 8px; background: var(--ma-surface); border: 1px solid var(--ma-hairline); }',
      '.ma-portal-embedded .ma-card-thumb { transition: transform 220ms cubic-bezier(0.2, 0.7, 0.3, 1); }',
      '.ma-portal-embedded .ma-card:hover .ma-card-thumb { transform: scale(1.018); }',
      '.ma-portal-embedded .ma-card-thumb-badge { display: none; }',
      '.ma-portal-embedded .ma-card-title { font-size: 14.5px; font-weight: 500; }',
      '.ma-portal-embedded .ma-card-actions { gap: 6px; margin-top: 2px; }',
      '.ma-portal-embedded .ma-act-btn { border-radius: 6px; font-weight: 500; padding: 5px 10px; background: var(--ma-surface); color: var(--ma-heading); }',
      '.ma-portal-embedded .ma-act-btn:hover { background: var(--ma-hover); }',
      '.ma-portal-embedded .ma-act-btn.ma-btn-primary { background: var(--ma-cta-bg); color: var(--ma-cta-ink); font-weight: 500; }',
      '.ma-portal-embedded .ma-act-btn.ma-btn-primary:hover { background: var(--ma-cta-hover); }',
      '.ma-portal-embedded .ma-tier-b-details { border-radius: 8px; padding: 13px 16px; }',
      '.ma-portal-embedded .ma-tier-b-summary { font-size: 14px; font-weight: 500; }',
      '.ma-tier-s-more-row { display: flex; align-items: center; justify-content: center; padding-top: 8px; }',
      '.ma-tier-s-more-btn { padding: 8px 18px; border-radius: 6px; background: var(--ma-surface); color: var(--ma-heading); font-size: 13px; font-weight: 500; min-height: 36px; }',
      '.ma-tier-s-more-btn:hover { background: var(--ma-hover); }',
      '.ma-tierb-pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; padding-top: 8px; border-top: 1px solid var(--ma-hairline); font-size: 12px; color: var(--ma-muted); }',
      '.ma-bench-trigger-btn { padding: 6px 11px; border-radius: 6px; background: var(--ma-surface); color: var(--ma-heading); font-size: 12.5px; font-weight: 500; white-space: nowrap; min-height: 36px; display: inline-flex; align-items: center; gap: 6px; }',
      '.ma-bench-trigger-btn:hover { background: var(--ma-hover); }',
      '.ma-bench-filter-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; padding: 8px 12px; border-radius: 6px; background: var(--ma-surface); font-size: 12.5px; color: var(--ma-heading); }',
      /* Live Match Record Strip (Codex Gray light #F9F9F9 / dark #181B1F, borderless, radius 6px) */
      '.ma-live-strip {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 6px 10px;',
      '  padding: 6px 9px;',
      '  border-radius: 6px;',
      '  border: 0;',
      '  box-shadow: none;',
      '  background: var(--ma-surface);',
      '  font-size: 11.5px;',
      '  font-weight: 500;',
      '  line-height: 1.35;',
      '  color: var(--ma-body);',
      '  min-width: 0;',
      '}',
      '.ma-card.ma-span-3 .ma-live-strip, .ma-card.ma-span-2 .ma-live-strip { background: var(--ma-bg); }',
      '.ma-live-strip-main {',
      '  display: inline-flex;',
      '  align-items: baseline;',
      '  gap: 5px;',
      '  min-width: 0;',
      '  overflow: hidden;',
      '}',
      '.ma-live-strip-label { color: var(--ma-muted); font-weight: 500; flex: 0 0 auto; }',
      '.ma-live-strip-champ {',
      '  color: var(--ma-heading);',
      '  font-weight: 500;',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '  white-space: nowrap;',
      '}',
      '.ma-live-strip-cov {',
      '  color: var(--ma-muted);',
      '  font-weight: 500;',
      '  flex: 0 0 auto;',
      '  white-space: nowrap;',
      '}',
      '.ma-b-live-strip {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 6px;',
      '  padding: 4px 6px;',
      '  border-radius: 5px;',
      '  background: var(--ma-surface);',
      '  font-size: 11px;',
      '  font-weight: 500;',
      '  color: var(--ma-muted);',
      '  min-width: 0;',
      '}',
      '.ma-b-live-champ { color: var(--ma-heading); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }',
      '.ma-b-rec-btn { padding: 2px 6px; border-radius: 4px; font-size: 11px; font-weight: 500; color: var(--ma-heading); background: var(--ma-selected); flex: 0 0 auto; }',
      /* Non-blocking Per-Game Live Match Record Drawer / Inspector Sheet */
      '.ma-rec-backdrop {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 65;',
      '  background: rgba(17, 19, 21, 0.28);',
      '  display: flex;',
      '  justify-content: flex-end;',
      '}',
      '.ma-rec-backdrop[hidden] { display: none; }',
      '.ma-rec-drawer {',
      '  width: min(580px, 100vw);',
      '  height: 100vh;',
      '  background: var(--ma-bg);',
      '  border-left: 1px solid var(--ma-hairline);',
      '  display: flex;',
      '  flex-direction: column;',
      '  min-width: 0;',
      '}',
      '.ma-rec-head {',
      '  padding: 14px 20px;',
      '  border-bottom: 1px solid var(--ma-hairline);',
      '  background: var(--ma-surface);',
      '  display: flex;',
      '  align-items: flex-start;',
      '  justify-content: space-between;',
      '  gap: 12px;',
      '}',
      '.ma-rec-head-copy { min-width: 0; flex: 1 1 auto; }',
      '.ma-rec-eyebrow { font-family: var(--ma-font-mono); font-size: 11px; color: var(--ma-muted); margin-bottom: 2px; word-break: break-all; }',
      '.ma-rec-title { margin: 0; font-size: 16px; font-weight: 600; color: var(--ma-heading); letter-spacing: -0.015em; line-height: 1.3; }',
      '.ma-rec-en { font-size: 12px; color: var(--ma-muted); margin-top: 2px; }',
      '.ma-rec-close-btn { padding: 6px 10px; border-radius: 6px; font-size: 12px; font-weight: 500; color: var(--ma-heading); background: var(--ma-selected); white-space: nowrap; flex: 0 0 auto; min-height: 32px; }',
      '.ma-rec-close-btn:hover { background: var(--ma-hover); }',
      '.ma-rec-scroll {',
      '  flex: 1 1 auto;',
      '  overflow-y: auto;',
      '  padding: 16px 20px 20px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 16px;',
      '}',
      '.ma-rec-summary {',
      '  display: grid;',
      '  grid-template-columns: repeat(3, minmax(0, 1fr));',
      '  gap: 10px 14px;',
      '  background: var(--ma-surface);',
      '  border-radius: 8px;',
      '  padding: 12px 14px;',
      '}',
      '.ma-rec-stat { display: flex; flex-direction: column; gap: 2px; min-width: 0; }',
      '.ma-rec-stat-k { font-size: 11px; color: var(--ma-muted); font-weight: 500; }',
      '.ma-rec-stat-v { font-size: 13.5px; font-weight: 600; color: var(--ma-heading); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.ma-rec-stat-sub { font-size: 11px; color: var(--ma-muted); }',
      '.ma-rec-stage-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }',
      '.ma-rec-stage-sec { display: flex; flex-direction: column; gap: 8px; }',
      '.ma-rec-stage-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding-bottom: 6px; border-bottom: 1px solid var(--ma-hairline); }',
      '.ma-rec-stage-title { margin: 0; font-size: 13.5px; font-weight: 600; color: var(--ma-heading); }',
      '.ma-rec-stage-meta { font-size: 11.5px; color: var(--ma-muted); }',
      '.ma-rec-list { display: flex; flex-direction: column; gap: 6px; }',
      '.ma-rec-row {',
      '  padding: 9px 10px;',
      '  border-radius: 6px;',
      '  background: var(--ma-bg);',
      '  border-bottom: 1px solid var(--ma-hairline);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 5px;',
      '}',
      '.ma-rec-row.is-champ { background: var(--ma-surface); border-bottom: 0; }',
      '.ma-rec-row-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }',
      '.ma-rec-row-left { display: inline-flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 180px; }',
      '.ma-rec-rank {',
      '  display: inline-flex; align-items: center; justify-content: center;',
      '  min-width: 24px; height: 20px; padding: 0 5px;',
      '  border-radius: 4px;',
      '  font-family: var(--ma-font-mono); font-size: 11px; font-weight: 600;',
      '  background: var(--ma-selected); color: var(--ma-body); flex: 0 0 auto;',
      '}',
      '.ma-rec-rank.is-first { background: var(--ma-cta-bg); color: var(--ma-cta-ink); }',
      '.ma-rec-model { font-size: 13px; font-weight: 600; color: var(--ma-heading); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.ma-rec-grp { font-size: 11px; font-weight: 500; color: var(--ma-muted); background: var(--ma-selected); padding: 1px 6px; border-radius: 4px; flex: 0 0 auto; }',
      '.ma-rec-row-right { display: inline-flex; align-items: baseline; gap: 10px; flex: 0 0 auto; font-size: 12px; }',
      '.ma-rec-score { font-weight: 600; color: var(--ma-heading); }',
      '.ma-rec-score-denom { font-size: 11px; color: var(--ma-muted); font-weight: 400; margin-left: 2px; }',
      '.ma-rec-lat { font-family: var(--ma-font-mono); font-size: 11.5px; color: var(--ma-muted); }',
      '.ma-rec-turns { font-family: var(--ma-font-mono); font-size: 11px; color: var(--ma-muted); }',
      '.ma-rec-bar-track { width: 100%; height: 3px; border-radius: 2px; background: var(--ma-bar-track); overflow: hidden; }',
      '.ma-rec-bar-fill { display: block; height: 100%; border-radius: 2px; background: var(--ma-bar-muted); }',
      '.ma-rec-bar-fill.is-first { background: var(--ma-bar-fill); }',
      '.ma-rec-thought { margin: 2px 0 0; font-size: 12px; line-height: 1.5; color: var(--ma-body); word-break: break-word; }',
      '.ma-rec-thought-lbl { color: var(--ma-muted); font-weight: 500; }',
      '.ma-rec-pending-note { padding: 10px 12px; border-radius: 6px; background: var(--ma-surface); font-size: 12px; color: var(--ma-muted); }',
      '.ma-rec-foot {',
      '  padding: 12px 20px;',
      '  border-top: 1px solid var(--ma-hairline);',
      '  background: var(--ma-surface);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 8px;',
      '}',
      '.ma-rec-foot-label { font-size: 11.5px; font-weight: 500; color: var(--ma-muted); }',
      '.ma-rec-foot-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }',
      '.ma-rec-foot-actions .ma-act-btn { background: var(--ma-bg); color: var(--ma-heading); }',
      '.ma-rec-foot-actions .ma-act-btn:hover { background: var(--ma-hover); }',
      '.ma-rec-foot-actions .ma-act-btn.ma-btn-primary { background: var(--ma-cta-bg); color: var(--ma-cta-ink); }',
      '.ma-rec-foot-actions .ma-act-btn.ma-btn-primary:hover { background: var(--ma-cta-hover); }',
      '@media (max-width: 767px) {',
      '  .ma-portal-embedded .ma-search-wrap { flex: 1 1 100%; max-width: none; }',
      '  .ma-tier-s-more-btn { min-height: 44px; width: 100%; }',
      '  .ma-bench-trigger-btn { min-height: 44px; padding: 8px 12px; }',
      '  .ma-rec-head, .ma-rec-scroll, .ma-rec-foot { padding-left: 14px; padding-right: 14px; }',
      '  .ma-rec-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
      '  .ma-rec-stat:first-child { grid-column: 1 / -1; }',
      '  .ma-rec-close-btn { min-height: 44px; min-width: 44px; display: inline-flex; align-items: center; justify-content: center; }',
      '  .ma-b-rec-btn { min-height: 44px; min-width: 44px; display: inline-flex; align-items: center; justify-content: center; padding: 6px 10px; }',
      '}',
      /* Responsive */
      '@media (max-width: 1180px) {',
      '  .ma-tier-s-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
      '  .ma-card.ma-span-3 { grid-column: 1 / -1; }',
      '  .ma-card.ma-span-2 { grid-column: auto; display: flex; flex-direction: column; align-items: stretch; background: var(--ma-bg); border-radius: 0; padding: 0 0 12px; border-bottom: 1px solid var(--ma-hairline); }',
      '  .ma-tier-b-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }',
      '}',
      '@media (max-width: 1023px) {',
      '  .ma-shell { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-sidebar { display: none; }',
      '  .ma-mobile-theme-btn { display: inline-flex; }',
      '  .ma-topbar { padding: 10px 14px; flex-wrap: wrap; gap: 8px; }',
      '  .ma-search-wrap { order: 2; flex: 1 1 100%; max-width: none; }',
      '  .ma-topbar-actions { order: 1; width: 100%; justify-content: space-between; margin-left: 0; }',
      '  .ma-mobile-nav { display: flex; flex-wrap: wrap; gap: 4px; padding: 6px 14px; background: var(--ma-surface); border-bottom: 1px solid var(--ma-hairline); }',
      '  .ma-mobile-nav .ma-nav-item { width: auto; flex: 0 0 auto; white-space: nowrap; padding: 8px 10px; min-height: 44px; font-size: 12px; gap: 5px; }',
      '  .ma-content { padding: 14px 14px 56px; gap: 22px; }',
      '}',
      '@media (max-width: 767px) {',
      '  .ma-tier-s-grid { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-card.ma-span-3, .ma-card.ma-span-2 { grid-column: auto; display: flex; flex-direction: column; align-items: stretch; padding: 10px; }',
      '  .ma-engines-grid { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-tier-b-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
      '  .ma-summary-bar { width: 100%; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px; }',
      '  .ma-metric-btn { min-width: 0; min-height: 48px; padding: 8px 10px; }',
      '  .ma-metric-btn:last-child { grid-column: 1 / -1; flex-direction: row; align-items: baseline; justify-content: space-between; gap: 8px; }',
      '  .ma-topbar-btn { min-height: 44px; min-width: 44px; justify-content: center; }',
      '  .ma-tab-btn { min-height: 44px; padding: 8px 11px; display: inline-flex; align-items: center; }',
      '  .ma-sheet { left: 0; right: 0; bottom: 0; width: 100vw; border-radius: 14px 14px 0 0; }',
      '  .ma-act-btn { min-height: 44px; min-width: 44px; padding: 8px 10px; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; }',
      '  .ma-b-launch { min-height: 44px; min-width: 44px; padding: 6px 10px; }',
      '  .ma-preset-chip { min-height: 44px; min-width: 44px; padding: 6px 10px; }',
      '  .ma-engine-chips-toggle, .ma-inline-link, .ma-pager-btn, .ma-jump-btn, .ma-search-clear { min-height: 44px; min-width: 44px; display: inline-flex; align-items: center; justify-content: center; }',
      '  .ma-engine-chips-toggle { justify-content: flex-start; padding: 8px 10px; }',
      '  .ma-drawer-head, .ma-drawer-filters, .ma-drawer-scroll, .ma-drawer-foot { padding-left: 12px; padding-right: 12px; }',
      '}',
      '@media (max-width: 390px) {',
      '  .ma-tier-b-grid { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-topbar { padding: 8px 10px; }',
      '  .ma-mobile-nav { padding: 6px 10px; }',
      '  .ma-mobile-nav .ma-nav-item { padding: 7px 8px; font-size: 12px; }',
      '  .ma-content { padding: 12px 10px 64px; }',
      '  .ma-topbar-btn { padding: 6px 10px; font-size: 12px; }',
      '  .ma-card-title { white-space: normal; }',
      '  .ma-live-strip { flex-wrap: wrap; }',
      '}',
      '@media (prefers-reduced-motion: reduce) {',
      '  .ma-portal-root, .ma-portal-root * { transition-duration: 0.001ms !important; animation-duration: 0.001ms !important; scroll-behavior: auto !important; }',
      '}',
      '@media (forced-colors: active) {',
      '  .ma-portal-root { background: Canvas; color: CanvasText; }',
      '  .ma-portal-root button, .ma-portal-root select, .ma-search-wrap { border: 1px solid ButtonText; }',
      '  .ma-portal-root :focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }',
      '  .ma-portal-root button[aria-pressed="true"], .ma-portal-root .ma-nav-item[aria-current="page"] { background: Highlight; color: HighlightText; }',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function logoSvg() {
    return '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">' +
      '<rect x="1.5" y="1.5" width="17" height="17" rx="4" stroke="currentColor" stroke-width="1.6"/>' +
      '<rect x="5" y="5" width="4.2" height="10" rx="1" fill="currentColor"/>' +
      '<rect x="10.8" y="8" width="4.2" height="7" rx="1" fill="currentColor" opacity="0.65"/>' +
      '</svg>';
  }

  function searchIconSvg() {
    return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
      '<circle cx="7" cy="7" r="4.8" stroke="currentColor" stroke-width="1.5"/>' +
      '<line x1="10.6" y1="10.6" x2="14" y2="14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
      '</svg>';
  }

  function computeFilteredData(data) {
    var q = state.search;
    var tierSAll = Array.isArray(data.tier_s) ? data.tier_s : [];
    var tierBAll = Array.isArray(data.tier_b) ? data.tier_b : [];
    var tierDAll = Array.isArray(data.tier_d) ? data.tier_d : [];
    var enginesAll = Array.isArray(data.parent_engines) ? data.parent_engines : [];

    var tierSBySearch = tierSAll.filter(function (g) {
      return matchesSearch([
        getEntryId(g), getEntryTitle(g), getEntryTitleEn(g),
        g.source, g.adapter_type, g.score_mode, g.pve_mode, g.genre, g.category, g.subtitle, g.summary_zh, g.gate_note_zh
      ], q);
    });

    var tierSFiltered = tierSBySearch.filter(function (g) {
      if (state.sourceFilter !== 'all' && String(g.source || '') !== state.sourceFilter) return false;
      if (state.dimensionFilter && String(g.dimension || '') !== state.dimensionFilter) return false;
      if (state.waveFilter != null && Number(g.wave_min || 4) > Number(state.waveFilter)) return false;
      return true;
    });

    var enginesFiltered = [];
    var matchedPresetsTotal = 0;
    for (var i = 0; i < enginesAll.length; i++) {
      var eng = enginesAll[i];
      var presetsRaw = Array.isArray(eng.presets) ? eng.presets : [];
      var engHits = matchesSearch([eng.engine_id, eng.title_zh, eng.title_en, eng.mode, eng.category], q);
      var presetNorms = presetsRaw.map(function (p) { return normalizeEnginePreset(eng, p); });
      var presetHits = q
        ? presetNorms.filter(function (p) {
            return matchesSearch([p.preset_id, p.raw_game_id, p.title, p.mode, p.variant, p.category, p.launch_query], q);
          })
        : presetNorms;
      if (!q || engHits || presetHits.length > 0) {
        matchedPresetsTotal += q ? presetHits.length : presetNorms.length;
        enginesFiltered.push({
          engine: eng,
          allPresets: presetNorms,
          matchingPresets: q && !engHits ? presetHits : presetNorms,
          hitCount: presetHits.length
        });
      }
    }

    var tierBBySearch = tierBAll.filter(function (g) {
      return matchesSearch([
        getEntryId(g), getEntryTitle(g), getEntryTitleEn(g),
        g.source, g.category, g.genre, g.adapter_type
      ], q);
    });

    var tierBFiltered = tierBBySearch.filter(function (g) {
      var bucketKey = String(g.bucket_id || g.source || g.category || 'h5_c2');
      if (state.tierBFilter !== 'all' && bucketKey !== state.tierBFilter && String(g.source || g.category || '') !== state.tierBFilter) return false;
      if (state.dimensionFilter && String(g.dimension || '') !== state.dimensionFilter) return false;
      if (state.waveFilter != null && Number(g.wave_min || 4) > Number(state.waveFilter)) return false;
      return true;
    });

    var tierDBySearch = tierDAll.filter(function (g) {
      return matchesSearch([
        getEntryId(g), g.raw_game_id, g.archive_id, g.nas_canonical_id, getEntryTitle(g), getEntryTitleEn(g),
        g.source, g.source_pack, g.reason, g.reason_code, g.archive_reason, g.archive_label_zh, g.reason_category,
        g.parent_engine_id, g.preset_id, g.note, g.detail_zh
      ], q);
    });

    var reasonCounts = { all: tierDBySearch.length };
    for (var d = 0; d < tierDBySearch.length; d++) {
      var rk = normalizeLedgerReasonKey(tierDBySearch[d]);
      reasonCounts[rk] = (reasonCounts[rk] || 0) + 1;
    }

    var tierDFiltered = tierDBySearch.filter(function (g) {
      if (state.ledgerReason === 'all') return true;
      return normalizeLedgerReasonKey(g) === state.ledgerReason;
    });

    return {
      tierSAll: tierSAll,
      tierSBySearch: tierSBySearch,
      tierSFiltered: tierSFiltered,
      enginesFiltered: enginesFiltered,
      matchedPresetsTotal: matchedPresetsTotal,
      tierBAll: tierBAll,
      tierBBySearch: tierBBySearch,
      tierBFiltered: tierBFiltered,
      tierDAll: tierDAll,
      tierDBySearch: tierDBySearch,
      tierDFiltered: tierDFiltered,
      reasonCounts: reasonCounts
    };
  }

  function renderTierSCard(g, spanClass) {
    var id = getEntryId(g);
    var titleZh = getEntryTitle(g);
    var titleEn = getEntryTitleEn(g);
    var src = String(g.source || 'native_parent');
    var srcLabel = SOURCE_LABELS[src] || src;
    var adapter = ADAPTER_LABELS[g.adapter_type] || g.adapter_type || 'JS';
    var pve = PVE_MODE_LABELS[g.pve_mode] || g.pve_mode || '无 PvE';
    var score = SCORE_MODE_LABELS[g.score_mode] || g.score_mode || '确定性';
    var ver = g.rule_semver ? ('v' + g.rule_semver) : 'v1.0.0';
    var actions = getActions(g);
    var thumbSrc = resolveThumbSrc(g, src);
    var thumbKind = thumbSrc.indexOf('data:image/svg+xml') === 0 ? 'svg' : 'raster';

    var gs = String(g.gate_status || '');
    var badgeHtml = '';
    if (gs === 'pending_s1_ingest') {
      badgeHtml = '<span class="ma-badge ma-badge-amber ma-card-thumb-badge">待 S1 入仓</span>';
    } else if (gs === 'pending_s1_fix') {
      badgeHtml = '<span class="ma-badge ma-badge-amber ma-card-thumb-badge">待 S1 修复</span>';
    } else if (gs === 'pending_s2_adapter') {
      badgeHtml = '<span class="ma-badge ma-badge-amber ma-card-thumb-badge">待 S2 接入</span>';
    } else if (gs === 'native_pending_gate') {
      badgeHtml = '<span class="ma-badge ma-badge-slate ma-card-thumb-badge">待门禁核验</span>';
    } else if (gs === 'verified_pve_server') {
      badgeHtml = '<span class="ma-badge ma-badge-blue ma-card-thumb-badge">PvE 已验</span>';
    } else if (gs === 'verified_v2_probe') {
      badgeHtml = '<span class="ma-badge ma-badge-blue ma-card-thumb-badge">v2 探针已验</span>';
    } else if (src === 'botstudio') {
      badgeHtml = '<span class="ma-badge ma-badge-blue ma-card-thumb-badge">Node 权威</span>';
    } else if (src === 'vault_nas') {
      badgeHtml = '<span class="ma-badge ma-badge-slate ma-card-thumb-badge">Vault 实装</span>';
    }

    var isWide = spanClass === 'ma-span-3' || spanClass === 'ma-span-2';
    var noteText = g.summary_zh || g.subtitle || g.summary || g.gate_note_zh || g.gate_note || '';
    var liveRec = getLiveRecordForGame(id);
    var liveStripHtml = '';
    if (liveRec && liveRec.overallChampion) {
      var cov = buildLiveCoverageSummary(liveRec);
      liveStripHtml =
        '<div class="ma-live-strip ma-tabular" data-live-verified="true" data-live-stage="' + escapeAttr(cov.stageCode) + '">' +
          '<span class="ma-live-strip-main">' +
            '<span class="ma-live-strip-label">实测冠军</span> ' +
            '<span class="ma-live-strip-champ" title="' + escapeAttr(cov.champion) + '">' + escapeHtml(cov.champion) + '</span>' +
          '</span>' +
          '<span class="ma-sr-only"> · </span>' +
          '<span class="ma-live-strip-cov">' + escapeHtml(cov.coverageText) + '</span>' +
        '</div>';
    }

    var bodyInner =
      '<div class="ma-card-head">' +
        '<div class="ma-card-title-row">' +
          '<h3 class="ma-card-title" title="' + escapeAttr(titleZh) + '">' + escapeHtml(titleZh) + '</h3>' +
          '<span class="ma-card-ver ma-tabular">' + escapeHtml(ver) + '</span>' +
        '</div>' +
        (titleEn ? '<div class="ma-card-en" title="' + escapeAttr(titleEn) + '">' + escapeHtml(titleEn) + '</div>' : '') +
      '</div>' +
      (isWide && noteText ? '<p class="ma-card-note">' + escapeHtml(noteText) + '</p>' : '') +
      '<div class="ma-card-meta">' +
        '<span>' + escapeHtml(srcLabel) + '</span>' +
        '<span class="ma-card-meta-dot" aria-hidden="true">·</span>' +
        '<span>' + escapeHtml(adapter) + '</span>' +
        '<span class="ma-card-meta-dot" aria-hidden="true">·</span>' +
        '<span>' + escapeHtml(pve) + '</span>' +
        '<span class="ma-card-meta-dot" aria-hidden="true">·</span>' +
        '<span>' + escapeHtml(score) + '</span>' +
      '</div>' +
      liveStripHtml +
      '<div class="ma-card-actions" role="group" aria-label="' + escapeAttr(titleZh) + ' 操作">' +
        (state.embedded
          ? '<button type="button" class="ma-act-btn ma-btn-primary" data-ma-action="launch" data-game-id="' + escapeAttr(id) + '" data-kind="play" data-url="' + escapeAttr(actions.play_url) + '" data-label="进入实机">进入实机</button>' +
            '<button type="button" class="ma-act-btn" data-ma-action="launch" data-game-id="' + escapeAttr(id) + '" data-kind="ai" data-url="' + escapeAttr(actions.ai_url) + '" data-label="AI 观战">AI 观战</button>' +
            '<button type="button" class="ma-act-btn" data-ma-action="open-live-record" data-game-id="' + escapeAttr(id) + '" aria-label="' + escapeAttr(titleZh) + ' 实测战绩榜">战绩榜</button>'
          : '<button type="button" class="ma-act-btn ma-btn-primary" data-ma-action="launch" data-game-id="' + escapeAttr(id) + '" data-kind="play" data-url="' + escapeAttr(actions.play_url) + '" data-label="直玩 Play">直玩 Play</button>' +
            '<button type="button" class="ma-act-btn" data-ma-action="launch" data-game-id="' + escapeAttr(id) + '" data-kind="ai" data-url="' + escapeAttr(actions.ai_url) + '" data-label="AI 观战">AI</button>' +
            (liveRec ? '<button type="button" class="ma-act-btn" data-ma-action="open-live-record" data-game-id="' + escapeAttr(id) + '" aria-label="' + escapeAttr(titleZh) + ' 实测战绩榜">战绩榜</button>' : '') +
            '<button type="button" class="ma-act-btn" data-ma-action="launch" data-game-id="' + escapeAttr(id) + '" data-kind="ghost_pve" data-url="' + escapeAttr(actions.ghost_pve_url) + '" data-label="幽灵 PvE">幽灵 PvE</button>' +
            '<button type="button" class="ma-act-btn" data-ma-action="launch" data-game-id="' + escapeAttr(id) + '" data-kind="bench" data-url="' + escapeAttr(actions.bench_url) + '" data-label="评测 Bench">评测 Bench</button>' +
            '<button type="button" class="ma-act-btn" data-ma-action="launch" data-game-id="' + escapeAttr(id) + '" data-kind="video" data-url="' + escapeAttr(actions.video_url) + '" data-label="视频 Video">视频 Video</button>') +
      '</div>';

    return '<article class="ma-card ' + (spanClass || '') + '" data-game-id="' + escapeAttr(id) + '">' +
      '<div class="ma-card-thumb-wrap">' +
        '<img class="ma-card-thumb" data-thumb-kind="' + thumbKind + '" src="' + escapeAttr(thumbSrc) + '" alt="' + escapeAttr(titleZh) + '" decoding="sync">' +
        badgeHtml +
      '</div>' +
      '<div class="ma-card-body">' + bodyInner + '</div>' +
    '</article>';
  }

  function renderEngineCard(item, idx) {
    var eng = item.engine;
    var eid = eng.engine_id || eng.id;
    var presets = item.allPresets;
    var visibleChips = item.matchingPresets;
    var selectedId = state.selectedPresets[eid] || (presets[0] && presets[0].preset_id) || '';
    var selected = presets.filter(function (p) { return p.preset_id === selectedId; })[0] || presets[0] || null;
    var expanded = !!state.expandedEngines[eid] || (!!state.search && item.hitCount > 0 && item.hitCount < presets.length);
    var highlighted = state.highlightEngineId === eid;
    var selectDomId = 'ma-preset-sel-' + eid.replace(/[^a-zA-Z0-9_-]/g, '_');

    var optionsHtml = presets.map(function (p) {
      var sel = selected && p.preset_id === selected.preset_id ? ' selected' : '';
      return '<option value="' + escapeAttr(p.preset_id) + '"' + sel + '>' +
        escapeHtml(p.title + ' (' + p.raw_game_id + ')') +
      '</option>';
    }).join('');

    var chipsHtml = expanded
      ? '<div class="ma-preset-chips" role="group" aria-label="' + escapeAttr((eng.title_zh || eid) + ' 全部预设') + '">' +
        visibleChips.map(function (p) {
          var isSel = selected && p.preset_id === selected.preset_id;
          return '<button type="button" class="ma-preset-chip" data-ma-action="select-preset" data-engine-id="' + escapeAttr(eid) + '" data-preset-id="' + escapeAttr(p.preset_id) + '" aria-pressed="' + (isSel ? 'true' : 'false') + '" title="' + escapeAttr(p.raw_game_id + ' · ' + p.launch_query) + '">' +
            escapeHtml(p.title) +
          '</button>';
        }).join('') +
        '</div>'
      : '';

    var readoutHtml = selected
      ? '<div class="ma-engine-readout">' +
          '<div class="ma-engine-readout-meta">' +
            '<div class="ma-engine-variant-name">' + escapeHtml(selected.title) + ' <span class="ma-card-ver">' + escapeHtml(selected.raw_game_id) + '</span></div>' +
            '<div class="ma-engine-query">' + escapeHtml(selected.launch_query) + '</div>' +
          '</div>' +
          '<button type="button" class="ma-act-btn ma-btn-primary" data-ma-action="launch" data-game-id="' + escapeAttr(selected.raw_game_id) + '" data-kind="preset" data-url="' + escapeAttr(selected.launch_url) + '" data-label="启动预设">启动预设</button>' +
        '</div>'
      : '<div class="ma-engine-readout"><span class="ma-section-note">暂无可用预设</span></div>';

    return '<article class="ma-engine-card' + (highlighted ? ' ma-engine-highlight' : '') + '" id="ma-engine-' + escapeAttr(eid) + '" data-engine-id="' + escapeAttr(eid) + '">' +
      '<div class="ma-engine-head">' +
        '<div class="ma-engine-title-wrap">' +
          '<div class="ma-engine-icon ma-tabular" aria-hidden="true">' + escapeHtml(String(idx + 1).padStart(2, '0')) + '</div>' +
          '<div>' +
            '<h3 class="ma-engine-title">' + escapeHtml(eng.title_zh || eng.title || eid) + '</h3>' +
            '<div class="ma-engine-sub">' + escapeHtml((eng.title_en || '') + (eng.mode ? ' · mode=' + eng.mode : '')) + '</div>' +
          '</div>' +
        '</div>' +
        '<span class="ma-badge ma-badge-slate ma-tabular">' + presets.length + ' 预设</span>' +
      '</div>' +
      '<div class="ma-engine-picker-row">' +
        '<label class="ma-engine-label" for="' + escapeAttr(selectDomId) + '">选择变体</label>' +
        '<select id="' + escapeAttr(selectDomId) + '" class="ma-engine-select" data-ma-select-engine="' + escapeAttr(eid) + '">' +
          optionsHtml +
        '</select>' +
      '</div>' +
      readoutHtml +
      '<button type="button" class="ma-engine-chips-toggle" data-ma-action="toggle-engine-chips" data-engine-id="' + escapeAttr(eid) + '" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
        (expanded ? '收起预设列表' : ('展开全部 ' + presets.length + ' 个预设')) +
      '</button>' +
      chipsHtml +
    '</article>';
  }

  function renderTierBCard(g) {
    var id = getEntryId(g);
    var title = getEntryTitle(g);
    var src = String(g.source || g.category || 'h5_c2');
    var srcLabel = getSourceLabel(src, 'tier_b');
    var url = (g.actions && g.actions.play_url) || g.entry_url || ('h5-games/' + encodeURIComponent(id) + '/index.html');
    var thumbSrc = resolveThumbSrc(g, src);
    var liveRec = getLiveRecordForGame(id);
    var bLiveHtml = (liveRec && liveRec.overallChampion)
      ? '<div class="ma-b-live-strip ma-tabular">' +
          '<span class="ma-b-live-champ" title="实测冠军 ' + escapeAttr(liveRec.overallChampion) + '">冠军 ' + escapeHtml(liveRec.overallChampion) + '</span>' +
          '<button type="button" class="ma-b-rec-btn" data-ma-action="open-live-record" data-game-id="' + escapeAttr(id) + '">战绩</button>' +
        '</div>'
      : '';

    return '<article class="ma-b-card" data-tier-b-id="' + escapeAttr(id) + '">' +
      '<img class="ma-b-thumb" src="' + escapeAttr(thumbSrc) + '" alt="' + escapeAttr(title) + '" decoding="sync">' +
      '<div class="ma-b-body">' +
        '<div class="ma-b-title" title="' + escapeAttr(title) + '">' + escapeHtml(title) + '</div>' +
        bLiveHtml +
        '<div class="ma-b-foot">' +
          '<span class="ma-b-src">' + escapeHtml(id + ' · ' + srcLabel) + '</span>' +
          '<button type="button" class="ma-b-launch" data-ma-action="launch" data-game-id="' + escapeAttr(id) + '" data-kind="blind_10s" data-url="' + escapeAttr(url) + '" data-label="10s 盲测">10s 盲测</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderLedgerDrawer(filtered) {
    var allD = filtered.tierDAll;
    var bySearch = filtered.tierDBySearch;
    var rows = filtered.tierDFiltered;
    var totalPages = Math.max(1, Math.ceil(rows.length / LEDGER_PAGE_SIZE));
    if (state.ledgerPage > totalPages) state.ledgerPage = totalPages;
    if (state.ledgerPage < 1) state.ledgerPage = 1;

    var startIdx = state.ledgerShowAll ? 0 : (state.ledgerPage - 1) * LEDGER_PAGE_SIZE;
    var endIdx = state.ledgerShowAll ? rows.length : Math.min(rows.length, startIdx + LEDGER_PAGE_SIZE);
    var slice = rows.slice(startIdx, endIdx);

    var reasonOrder = ['all', 'folded_reskin_preset', 'runtime_crash_quarantined', 'external_cdn_blocked', 'low_video_roi_d_tier', 'non_game', 'php_only_missing_html', 'server_required', 'encrypted_blocked', 'other'];
    var tabsHtml = reasonOrder.filter(function (k) {
      return k === 'all' || (filtered.reasonCounts[k] && filtered.reasonCounts[k] > 0);
    }).map(function (k) {
      var cnt = filtered.reasonCounts[k] || 0;
      return '<button type="button" class="ma-tab-btn ma-tabular" data-ma-action="ledger-reason" data-reason="' + escapeAttr(k) + '" aria-pressed="' + (state.ledgerReason === k ? 'true' : 'false') + '">' +
        escapeHtml(REASON_LABELS[k] || k) + ' ' + cnt +
      '</button>';
    }).join('');

    var rowsHtml = slice.length > 0
      ? slice.map(function (entry) {
          var id = entry.raw_game_id || entry.nas_canonical_id || getEntryId(entry);
          var name = getEntryTitle(entry);
          var rk = normalizeLedgerReasonKey(entry);
          var badgeCls = rk === 'runtime_crash_quarantined'
            ? 'ma-badge-red'
            : rk === 'folded_reskin_preset'
              ? 'ma-badge-blue'
              : rk === 'encrypted_blocked' || rk === 'php_only_missing_html' || rk === 'server_required'
                ? 'ma-badge-amber'
                : 'ma-badge-slate';
          var label = entry.archive_label_zh || REASON_LABELS[rk] || '已归档';
          var src = getSourceLabel(entry.source, 'tier_d') + (entry.source_pack ? ' · ' + entry.source_pack : '');
          var engId = entry.parent_engine_id || '';
          var presetId = entry.preset_id || entry.raw_game_id || id;
          var actionCell = engId
            ? '<button type="button" class="ma-jump-btn" data-ma-action="jump-engine-preset" data-engine-id="' + escapeAttr(engId) + '" data-preset-id="' + escapeAttr(presetId) + '">跳转母引擎预设 →</button>'
            : '<span class="ma-section-note">' + escapeHtml(entry.disposition || (rk === 'runtime_crash_quarantined' ? '已隔离封存' : '只读归档')) + '</span>';

          return '<tr data-ledger-id="' + escapeAttr(id) + '" title="' + escapeAttr(entry.detail_zh || '') + '">' +
            '<td class="ma-ledger-id">' + escapeHtml(id) + '</td>' +
            '<td class="ma-ledger-name">' + escapeHtml(name) + '</td>' +
            '<td><span class="ma-badge ' + badgeCls + '">' + escapeHtml(label) + '</span></td>' +
            '<td>' + escapeHtml(src) + '</td>' +
            '<td>' + actionCell + '</td>' +
          '</tr>';
        }).join('')
      : '<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--ma-muted)">当前筛选条件下无匹配记录</td></tr>';

    return '<div class="ma-drawer-backdrop" id="maLedgerDrawer" role="dialog" aria-modal="true" aria-labelledby="maLedgerTitle" data-total-count="' + allD.length + '"' + (state.ledgerOpen ? '' : ' hidden') + '>' +
      '<div class="ma-drawer">' +
        '<div class="ma-drawer-head">' +
          '<div>' +
            '<h2 id="maLedgerTitle" class="ma-drawer-title">Tier-D 冷库审计台账</h2>' +
            '<div class="ma-drawer-sub ma-tabular">总归档 ' + allD.length + ' 条 · 当前匹配 ' + bySearch.length + ' 条（折叠换皮可直达母引擎预设）</div>' +
          '</div>' +
          '<button type="button" class="ma-topbar-btn ma-topbar-btn-soft" data-ma-action="close-ledger" aria-label="关闭冷库审计台账">关闭 Esc</button>' +
        '</div>' +
        '<div class="ma-drawer-filters">' +
          '<div class="ma-filter-strip" role="group" aria-label="归档原因筛选">' + tabsHtml + '</div>' +
          '<button type="button" class="ma-tab-btn" data-ma-action="ledger-toggle-all" aria-pressed="' + (state.ledgerShowAll ? 'true' : 'false') + '">' +
            (state.ledgerShowAll ? '恢复分页' : ('显示全部 ' + rows.length)) +
          '</button>' +
        '</div>' +
        '<div class="ma-drawer-scroll">' +
          '<table class="ma-ledger-table">' +
            '<thead><tr><th>编号 ID</th><th>名称</th><th>原因分类</th><th>来源</th><th>处置 / 关联</th></tr></thead>' +
            '<tbody>' + rowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +
        '<div class="ma-drawer-foot">' +
          '<span class="ma-tabular">显示 ' + (rows.length ? (startIdx + 1) : 0) + '–' + endIdx + ' / ' + rows.length + ' 条</span>' +
          (state.ledgerShowAll
            ? '<span>已展开全部匹配项</span>'
            : '<div class="ma-pager">' +
                '<button type="button" class="ma-pager-btn" data-ma-action="ledger-page" data-page="' + (state.ledgerPage - 1) + '"' + (state.ledgerPage <= 1 ? ' disabled' : '') + '>上一页</button>' +
                '<span class="ma-tabular">' + state.ledgerPage + ' / ' + totalPages + '</span>' +
                '<button type="button" class="ma-pager-btn" data-ma-action="ledger-page" data-page="' + (state.ledgerPage + 1) + '"' + (state.ledgerPage >= totalPages ? ' disabled' : '') + '>下一页</button>' +
              '</div>') +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function findGameItemById(data, gameId) {
    if (!data || !gameId) return null;
    var pools = [data.tier_s || [], data.tier_b || [], data.tier_d || []];
    for (var p = 0; p < pools.length; p++) {
      for (var i = 0; i < pools[p].length; i++) {
        if (getEntryId(pools[p][i]) === gameId) return pools[p][i];
      }
    }
    return null;
  }

  function renderPodiumSection(title, metaText, rows, showGroupTag) {
    if (!rows || rows.length === 0) return '';
    var itemsHtml = rows.map(function (entry, idx) {
      var rankNum = entry.rank || (idx + 1);
      var isFirst = rankNum === 1;
      var scoreNormVal = entry.score_norm != null ? Math.max(0, Math.min(100, entry.score_norm)) : 0;
      var barPct = entry.score_norm != null ? Math.max(4, Math.min(100, scoreNormVal)) : 0;
      var rawTitle = entry.score != null ? ('原始分 ' + entry.score) : '';
      var groupText = '';
      if (showGroupTag && entry.group) {
        groupText = entry.group === 'group_a' ? 'A组' : (entry.group === 'group_b' ? 'B组' : entry.group);
      }
      var turnsText = (entry.valid_actions != null && entry.total_turns != null && entry.total_turns > 0)
        ? (entry.valid_actions + '/' + entry.total_turns + ' 步')
        : '';
      var thoughtText = entry.thought_excerpt
        ? truncateWordBoundary(entry.thought_excerpt, 180)
        : '';

      return '<div class="ma-rec-row' + (isFirst ? ' is-champ' : '') + '">' +
        '<div class="ma-rec-row-top">' +
          '<div class="ma-rec-row-left">' +
            '<span class="ma-rec-rank ma-tabular' + (isFirst ? ' is-first' : '') + '">#' + rankNum + '</span>' +
            '<span class="ma-rec-model" title="' + escapeAttr(entry.model_id) + '">' + escapeHtml(entry.model_id) + '</span>' +
            (groupText ? '<span class="ma-rec-grp">' + escapeHtml(groupText) + '</span>' : '') +
          '</div>' +
          '<div class="ma-rec-row-right ma-tabular">' +
            '<span class="ma-rec-score" title="' + escapeAttr(rawTitle) + '">' + escapeHtml(formatScoreNorm(entry.score_norm, 2)) + '<span class="ma-rec-score-denom">/100</span></span>' +
            '<span class="ma-rec-lat">' + escapeHtml(formatLatencyMs(entry.avg_latency_ms)) + '</span>' +
            (turnsText ? '<span class="ma-rec-turns">' + escapeHtml(turnsText) + '</span>' : '') +
          '</div>' +
        '</div>' +
        (entry.score_norm != null
          ? '<div class="ma-rec-bar-track" aria-hidden="true"><span class="ma-rec-bar-fill' + (isFirst ? ' is-first' : '') + '" style="width:' + barPct.toFixed(1) + '%"></span></div>'
          : '') +
        (thoughtText
          ? '<p class="ma-rec-thought"><span class="ma-rec-thought-lbl">决策摘录：</span>' + escapeHtml(thoughtText) + '</p>'
          : '') +
      '</div>';
    }).join('');

    return '<section class="ma-rec-stage-sec">' +
      '<div class="ma-rec-stage-head">' +
        '<h3 class="ma-rec-stage-title">' + escapeHtml(title) + '</h3>' +
        (metaText ? '<span class="ma-rec-stage-meta ma-tabular">' + escapeHtml(metaText) + '</span>' : '') +
      '</div>' +
      '<div class="ma-rec-list">' + itemsHtml + '</div>' +
    '</section>';
  }

  function renderLiveRecordDrawer(data) {
    var gid = state.recordDrawerGameId;
    if (!gid) {
      return '<div class="ma-rec-backdrop" id="maLiveRecordDrawer" role="dialog" aria-modal="false" aria-labelledby="maLiveRecordTitle" hidden></div>';
    }

    var item = findGameItemById(data, gid) || { game_id: gid, title_zh: gid };
    var titleZh = getEntryTitle(item) || gid;
    var titleEn = getEntryTitleEn(item);
    var src = String(item.source || 'native_parent');
    var srcLabel = getSourceLabel(src, item.tier || 'tier_s');
    var scoreMode = SCORE_MODE_LABELS[item.score_mode] || item.score_mode || '确定性裁定';
    var actions = getActions(item);
    var rec = getLiveRecordForGame(gid);

    var hasFinals = !!(rec && rec.crossFinals && rec.crossFinals.podium.length > 0);
    var hasGroupA = !!(rec && rec.groupA.length > 0);
    var hasGroupB = !!(rec && rec.groupB.length > 0);
    var hasExpanded = !!(rec && rec.expandedGemini6 && rec.expandedGemini6.length > 0);
    var hasOod = !!(rec && rec.oodAll8 && rec.oodAll8.length > 0);
    var hasMagpie = !!(rec && rec.magpie && (rec.magpie.podium.length > 0 || rec.magpie.finalsPodium.length > 0));

    var activeStage = state.recordDrawerStage || 'all';
    if (activeStage === 'finals' && !hasFinals) activeStage = 'all';
    if (activeStage === 'group_b' && !hasGroupB) activeStage = 'all';
    if (activeStage === 'group_a' && !hasGroupA) activeStage = 'all';
    if (activeStage === 'expanded' && !hasExpanded) activeStage = 'all';
    if (activeStage === 'ood' && !hasOod) activeStage = 'all';
    if (activeStage === 'magpie' && !hasMagpie) activeStage = 'all';

    var bodyHtml = '';
    if (!rec) {
      bodyHtml =
        '<div class="ma-rec-pending-note">' +
          '当前处于离线预览或尚未载入该项目的实时对战记录。您仍可直接通过下方快捷入口启动实机、AI 观战、幽灵 PvE、评测榜或视频工坊。' +
        '</div>';
    } else {
      var cov = buildLiveCoverageSummary(rec);
      var champScoreText = rec.overallChampionScore != null ? (formatScoreNorm(rec.overallChampionScore, 2) + ' / 100') : '已实测核验';
      var callsText = rec.liveCallsCount > 0 ? (rec.liveMatchesCount + ' 场 · ' + rec.liveCallsCount + ' 次调用') : (rec.liveMatchesCount + ' 场实测');
      var thirdSubText = '真实决策轨迹已验';
      if (rec.multiseed && rec.multiseed.seedsCount >= 2) {
        var msParts = [rec.multiseed.seedsCount + ' 种子'];
        if (rec.multiseed.seedConsistency != null) msParts.push('稳健 ' + rec.multiseed.seedConsistency.toFixed(1));
        if (rec.multiseed.scoreStddev != null) msParts.push('σ ' + rec.multiseed.scoreStddev.toFixed(1));
        thirdSubText = msParts.join(' · ');
      }

      var stageTabs = [{ id: 'all', label: '全部赛段' }];
      if (hasFinals) stageTabs.push({ id: 'finals', label: '交叉决赛' });
      if (hasGroupA) stageTabs.push({ id: 'group_a', label: 'A组4强' });
      if (hasGroupB) stageTabs.push({ id: 'group_b', label: 'B组4强' });
      if (hasExpanded) stageTabs.push({ id: 'expanded', label: 'Gemini6模' });
      if (hasOod) stageTabs.push({ id: 'ood', label: 'OOD盲测' });
      if (hasMagpie) stageTabs.push({ id: 'magpie', label: '跨生态榜' });

      var stageBarHtml = stageTabs.length > 1
        ? '<div class="ma-rec-stage-bar">' +
            '<div class="ma-filter-strip" role="group" aria-label="赛段筛选">' +
              stageTabs.map(function (t) {
                return '<button type="button" class="ma-tab-btn" data-ma-action="record-stage" data-stage="' + escapeAttr(t.id) + '" aria-pressed="' + (activeStage === t.id ? 'true' : 'false') + '">' +
                  escapeHtml(t.label) +
                '</button>';
              }).join('') +
            '</div>' +
          '</div>'
        : '';

      var sectionsHtml = '';
      if (hasFinals && (activeStage === 'all' || activeStage === 'finals')) {
        var cfMeta = 'Top 2 A vs Top 2 B' + (rec.crossFinals.seed != null ? (' · Seed ' + rec.crossFinals.seed) : '');
        sectionsHtml += renderPodiumSection('交叉决赛 Top-4 总决榜', cfMeta, rec.crossFinals.podium, true);
      }
      if (hasGroupA && (activeStage === 'all' || activeStage === 'group_a')) {
        sectionsHtml += renderPodiumSection('A 组 4 强真实排名', rec.groupA.length + ' 模型实测', rec.groupA, false);
      }
      if (hasGroupB && (activeStage === 'all' || activeStage === 'group_b')) {
        sectionsHtml += renderPodiumSection('B 组 4 强真实排名', rec.groupB.length + ' 模型实测', rec.groupB, false);
      }
      if (hasExpanded && (activeStage === 'all' || activeStage === 'expanded')) {
        sectionsHtml += renderPodiumSection('Gemini 6 模型扩展实测榜', rec.expandedGemini6.length + ' 模型实测', rec.expandedGemini6, false);
      }
      if (hasOod && (activeStage === 'all' || activeStage === 'ood')) {
        sectionsHtml += renderPodiumSection('OOD 零样本盲测排名', rec.oodAll8.length + ' 模型实测', rec.oodAll8, false);
      }
      if (hasMagpie && (activeStage === 'all' || activeStage === 'magpie')) {
        if (rec.magpie.finalsPodium.length > 0) {
          var mfMeta = 'Magpie 交叉决赛' + (rec.magpie.finalsSeed != null ? (' · Seed ' + rec.magpie.finalsSeed) : '');
          sectionsHtml += renderPodiumSection('跨生态决赛 Top-4（Magpie）', mfMeta, rec.magpie.finalsPodium, false);
        }
        if (rec.magpie.podium.length > 0) {
          var mMeta = (rec.magpie.modelsTestedCount || rec.magpie.podium.length) + ' 跨生态模型 · 零 AGY 配额';
          sectionsHtml += renderPodiumSection('跨生态模型实测榜（Qwen / DeepSeek / GLM）', mMeta, rec.magpie.podium, false);
        }
      }
      if ((hasGroupA || hasGroupB) && !hasExpanded && !hasOod) {
        if (!hasGroupA && hasGroupB && !hasFinals) {
          sectionsHtml += '<div class="ma-rec-pending-note">当前已载入 B 组 4 强真实对战数据；A 组 4 强与交叉决赛总榜将在后续汇总完成后自动呈现。</div>';
        } else if (hasGroupA && hasGroupB && !hasFinals) {
          sectionsHtml += '<div class="ma-rec-pending-note">当前已载入 A/B 双组真实对战数据；交叉决赛 Top-4 总决榜将在决赛完成后自动呈现。</div>';
        } else if (hasGroupA && !hasGroupB && !hasFinals) {
          sectionsHtml += '<div class="ma-rec-pending-note">当前已载入 A 组 4 强真实对战数据；B 组 4 强与交叉决赛总榜将在 Wave 2 汇总完成后自动呈现。</div>';
        }
      }

      bodyHtml =
        '<div class="ma-rec-summary ma-tabular">' +
          '<div class="ma-rec-stat">' +
            '<span class="ma-rec-stat-k">实测冠军</span>' +
            '<span class="ma-rec-stat-v" title="' + escapeAttr(rec.overallChampion) + '">' + escapeHtml(rec.overallChampion) + '</span>' +
            '<span class="ma-rec-stat-sub">' + escapeHtml(champScoreText) + '</span>' +
          '</div>' +
          '<div class="ma-rec-stat">' +
            '<span class="ma-rec-stat-k">参测覆盖</span>' +
            '<span class="ma-rec-stat-v">' + escapeHtml(rec.modelsTestedCount + ' 模型') + '</span>' +
            '<span class="ma-rec-stat-sub">' + escapeHtml(cov.stageLabel) + '</span>' +
          '</div>' +
          '<div class="ma-rec-stat">' +
            '<span class="ma-rec-stat-k">实测规模</span>' +
            '<span class="ma-rec-stat-v">' + escapeHtml(callsText) + '</span>' +
            '<span class="ma-rec-stat-sub">' + escapeHtml(thirdSubText) + '</span>' +
          '</div>' +
        '</div>' +
        stageBarHtml +
        sectionsHtml;
    }

    return '<div class="ma-rec-backdrop" id="maLiveRecordDrawer" role="dialog" aria-modal="false" aria-labelledby="maLiveRecordTitle" data-record-game-id="' + escapeAttr(gid) + '">' +
      '<div class="ma-rec-drawer">' +
        '<div class="ma-rec-head">' +
          '<div class="ma-rec-head-copy">' +
            '<div class="ma-rec-eyebrow">' + escapeHtml(gid + ' · ' + srcLabel + ' · ' + scoreMode) + '</div>' +
            '<h2 id="maLiveRecordTitle" class="ma-rec-title">' + escapeHtml(titleZh) + ' · AI 实测战绩榜</h2>' +
            (titleEn ? '<div class="ma-rec-en">' + escapeHtml(titleEn) + '</div>' : '') +
          '</div>' +
          '<button type="button" class="ma-rec-close-btn" data-ma-action="close-live-record" aria-label="关闭战绩抽屉">关闭 Esc</button>' +
        '</div>' +
        '<div class="ma-rec-scroll">' + bodyHtml + '</div>' +
        '<div class="ma-rec-foot">' +
          '<div class="ma-rec-foot-label">快捷入口</div>' +
          '<div class="ma-rec-foot-actions" role="group" aria-label="' + escapeAttr(titleZh) + ' 快捷启动">' +
            '<button type="button" class="ma-act-btn ma-btn-primary" data-ma-action="drawer-launch" data-game-id="' + escapeAttr(gid) + '" data-kind="play" data-url="' + escapeAttr(actions.play_url) + '" data-label="直玩 Play">直玩 Play</button>' +
            '<button type="button" class="ma-act-btn" data-ma-action="drawer-launch" data-game-id="' + escapeAttr(gid) + '" data-kind="ai" data-url="' + escapeAttr(actions.ai_url) + '" data-label="AI 观战">AI 观战</button>' +
            '<button type="button" class="ma-act-btn" data-ma-action="drawer-launch" data-game-id="' + escapeAttr(gid) + '" data-kind="ghost_pve" data-url="' + escapeAttr(actions.ghost_pve_url) + '" data-label="幽灵 PvE">幽灵 PvE</button>' +
            '<button type="button" class="ma-act-btn" data-ma-action="drawer-launch" data-game-id="' + escapeAttr(gid) + '" data-kind="bench" data-url="' + escapeAttr(actions.bench_url) + '" data-label="评测 Bench">评测 Bench</button>' +
            '<button type="button" class="ma-act-btn" data-ma-action="drawer-launch" data-game-id="' + escapeAttr(gid) + '" data-kind="video" data-url="' + escapeAttr(actions.video_url) + '" data-label="视频 Video">视频 Video</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderActionSheet() {
    var p = state.sheetPayload;
    if (!p) {
      return '<aside class="ma-sheet" id="maActionSheet" role="status" aria-live="polite" hidden></aside>';
    }
    var isStandaloneFile = typeof root.location !== 'undefined' && root.location && root.location.protocol === 'file:';
    var note = p.note || (isStandaloneFile
      ? '离线单文件预览模式：已生成启动路径，请在本地服务启动后直接访问或复制地址。'
      : '已就绪：点击复制启动地址或打开对应视图。');

    return '<aside class="ma-sheet" id="maActionSheet" role="status" aria-live="polite">' +
      '<div class="ma-sheet-head">' +
        '<div>' +
          '<p class="ma-sheet-title">' + escapeHtml(p.label + ' · ' + p.title) + '</p>' +
          '<div class="ma-section-note">' + escapeHtml(p.gameId) + '</div>' +
        '</div>' +
        '<button type="button" class="ma-search-clear" data-ma-action="close-sheet" aria-label="关闭提示">✕</button>' +
      '</div>' +
      '<div class="ma-sheet-url">' + escapeHtml(p.url) + '</div>' +
      '<p class="ma-sheet-note">' + escapeHtml(note) + '</p>' +
      '<div class="ma-sheet-actions">' +
        '<button type="button" class="ma-act-btn ma-btn-primary" data-ma-action="copy-sheet-url" data-url="' + escapeAttr(p.url) + '">复制启动地址</button>' +
        (!isStandaloneFile
          ? '<a class="ma-act-btn" style="text-decoration:none;display:inline-flex;align-items:center;" href="' + escapeAttr(p.url) + '" target="_blank" rel="noopener noreferrer">新窗口打开</a>'
          : '') +
        '<button type="button" class="ma-act-btn" data-ma-action="close-sheet">收起</button>' +
      '</div>' +
    '</aside>';
  }

  function renderFull() {
    if (!state.container || typeof document === 'undefined') return;
    var data = getActiveData();
    if (!data) {
      state.container.innerHTML = '<div class="ma-portal-root" data-theme="' + state.theme + '"><div class="ma-empty">未检测到分层目录数据（tieredCatalogData）。</div></div>';
      return;
    }

    initSelectedPresets(data);
    var summary = buildSummary(data);
    var f = computeFilteredData(data);

    // Preserve active search focus & caret across re-renders
    var prevActive = document.activeElement;
    var wasSearchFocused = prevActive && prevActive.id === 'maGlobalSearchInput';
    var selStart = wasSearchFocused && typeof prevActive.selectionStart === 'number' ? prevActive.selectionStart : null;
    var selEnd = wasSearchFocused && typeof prevActive.selectionEnd === 'number' ? prevActive.selectionEnd : null;

    // Build Tier-S source filter strip
    var srcCounts = { all: f.tierSBySearch.length };
    for (var si = 0; si < f.tierSBySearch.length; si++) {
      var sk = String(f.tierSBySearch[si].source || 'native_parent');
      srcCounts[sk] = (srcCounts[sk] || 0) + 1;
    }
    var srcOrder = ['all', 'pve_bespoke', 'botstudio', 'vault_nas', 'native_parent'];
    var srcTabsHtml = srcOrder.filter(function (k) {
      return k === 'all' || srcCounts[k] > 0;
    }).map(function (k) {
      return '<button type="button" class="ma-tab-btn ma-tabular" data-ma-action="source-filter" data-source="' + escapeAttr(k) + '" aria-pressed="' + (state.sourceFilter === k ? 'true' : 'false') + '">' +
        escapeHtml(SOURCE_LABELS[k] || k) + ' ' + (srcCounts[k] || 0) +
      '</button>';
    }).join('');

    // Build Tier-S cards with embedded 6-card default cap (diverse curated 6 across PvE/Node/Vault, auto-bypassed on search/filter)
    var hasActiveFilterOrSearch = !!String(state.search || '').trim() || state.sourceFilter !== 'all' || !!state.dimensionFilter || state.waveFilter != null;
    var shouldCapTierS = state.embedded && !state.tierSExpanded && !hasActiveFilterOrSearch && state.activeTier === 'all' && f.tierSFiltered.length > 6;
    var visibleTierS = f.tierSFiltered;
    if (shouldCapTierS) {
      var byId = Object.create(null);
      for (var ci = 0; ci < f.tierSFiltered.length; ci++) {
        byId[getEntryId(f.tierSFiltered[ci])] = f.tierSFiltered[ci];
      }
      var curated = [];
      var used = Object.create(null);
      for (var cj = 0; cj < CURATED_FEATURED_IDS.length; cj++) {
        var cid = CURATED_FEATURED_IDS[cj];
        if (byId[cid]) {
          curated.push(byId[cid]);
          used[cid] = true;
        }
      }
      for (var ck = 0; ck < f.tierSFiltered.length && curated.length < 6; ck++) {
        var gidCk = getEntryId(f.tierSFiltered[ck]);
        if (!used[gidCk]) curated.push(f.tierSFiltered[ck]);
      }
      visibleTierS = curated;
    }
    var nS = visibleTierS.length;
    var tierSCardsHtml = '';
    if (nS === 0) {
      tierSCardsHtml = '<div class="ma-empty">未找到匹配的 Tier-S 旗舰游戏。</div>';
    } else {
      var mod3 = nS % 3;
      var firstSpan = '';
      if (nS >= 4 && mod3 === 1) firstSpan = 'ma-span-3';
      else if (nS >= 5 && mod3 === 2) firstSpan = 'ma-span-2';
      var moreRowHtml = '';
      if (state.embedded && !hasActiveFilterOrSearch && state.activeTier === 'all' && f.tierSFiltered.length > 6) {
        moreRowHtml = '<div class="ma-tier-s-more-row">' +
          '<button type="button" class="ma-tier-s-more-btn ma-tabular" data-ma-action="toggle-tier-s-expand" aria-expanded="' + (state.tierSExpanded ? 'true' : 'false') + '">' +
            (state.tierSExpanded ? '收起至精选 6 款' : ('展开全部 ' + f.tierSFiltered.length + ' 款 Tier-S 旗舰')) +
          '</button>' +
        '</div>';
      }
      tierSCardsHtml = '<div class="ma-tier-s-grid">' +
        visibleTierS.map(function (g, idx) {
          return renderTierSCard(g, idx === 0 ? firstSpan : '');
        }).join('') +
      '</div>' + moreRowHtml;
    }

    // Build Tier-B filter strip (grouped by bucket_id when present, fallback to source)
    var bCounts = { all: f.tierBBySearch.length };
    for (var bi = 0; bi < f.tierBBySearch.length; bi++) {
      var bk = String(f.tierBBySearch[bi].bucket_id || f.tierBBySearch[bi].source || f.tierBBySearch[bi].category || 'h5_c2');
      bCounts[bk] = (bCounts[bk] || 0) + 1;
    }
    var bKeys = Object.keys(bCounts);
    var bTabsHtml = bKeys.length > 2
      ? '<div class="ma-filter-strip" role="group" aria-label="盲测馆来源筛选">' +
          bKeys.map(function (k) {
            var lbl = TIER_B_BUCKET_LABELS[k] || (k === 'all' ? '全部来源' : getSourceLabel(k, 'tier_b'));
            return '<button type="button" class="ma-tab-btn ma-tabular" data-ma-action="tierb-filter" data-source="' + escapeAttr(k) + '" aria-pressed="' + (state.tierBFilter === k ? 'true' : 'false') + '">' +
              escapeHtml(lbl) + ' ' + bCounts[k] +
            '</button>';
          }).join('') +
        '</div>'
      : '';

    var navItems = [
      { id: 'all', label: '全部总览', count: summary.tier_s + summary.parent_engines },
      { id: 'tier_s', label: '旗舰核心 Tier-S', count: summary.tier_s },
      { id: 'engines', label: '母引擎预设', count: summary.parent_engines },
      { id: 'tier_b', label: '10s 盲测馆', count: summary.tier_b },
      { id: 'tier_d', label: '冷库台账 Tier-D', count: summary.tier_d }
    ];

    function buildNavHtml() {
      return navItems.map(function (n) {
        var current = (n.id === 'tier_d' && state.ledgerOpen) || (!state.ledgerOpen && state.activeTier === n.id);
        return '<button type="button" class="ma-nav-item" data-ma-action="nav" data-tier="' + escapeAttr(n.id) + '" aria-current="' + (current ? 'page' : 'false') + '">' +
          '<span>' + escapeHtml(n.label) + '</span>' +
          '<span class="ma-nav-count ma-tabular">' + n.count + '</span>' +
        '</button>';
      }).join('');
    }

    var searchHitBanner = state.search
      ? '<div class="ma-search-hits">' +
          '<div class="ma-tabular">检索 “<strong>' + escapeHtml(state.search) + '</strong>”：Tier-S <strong>' + f.tierSBySearch.length + '</strong> · 母引擎预设 <strong>' + f.matchedPresetsTotal + '</strong> · Tier-B <strong>' + f.tierBBySearch.length + '</strong> · Tier-D <strong>' + f.tierDBySearch.length + '</strong></div>' +
          '<div class="ma-search-hits-links">' +
            (f.tierBBySearch.length > 0 ? '<button type="button" class="ma-inline-link" data-ma-action="expand-tierb">展开盲测命中</button>' : '') +
            (f.tierDBySearch.length > 0 ? '<button type="button" class="ma-inline-link" data-ma-action="open-ledger">查看冷库命中</button>' : '') +
            '<button type="button" class="ma-inline-link" data-ma-action="clear-search">清空检索</button>' +
          '</div>' +
        '</div>'
      : '';

    var showTierS = state.activeTier === 'all' || state.activeTier === 'tier_s';
    var showEngines = state.activeTier === 'all' || state.activeTier === 'engines';
    var showTierB = state.activeTier === 'all' || state.activeTier === 'tier_b';

    var tierBShouldOpen = state.tierBOpen || state.activeTier === 'tier_b' || (!!state.search && f.tierBBySearch.length > 0 && f.tierSBySearch.length === 0 && f.matchedPresetsTotal === 0);
    var enginesShouldOpen = state.enginesOpen || state.activeTier === 'engines' || !!state.highlightEngineId || (!!String(state.search || '').trim() && f.enginesFiltered.length > 0);

    var themeLabel = state.theme === 'dark' ? '切回浅色' : '切换深色';
    var totalHits = f.tierSBySearch.length + f.matchedPresetsTotal + f.tierBBySearch.length + f.tierDBySearch.length;

    var enginesSectionHtml = '';
    if (showEngines) {
      var enginesGridHtml = f.enginesFiltered.length > 0
        ? '<div class="ma-engines-grid">' + f.enginesFiltered.map(renderEngineCard).join('') + '</div>'
        : '<div class="ma-empty">未找到匹配的母引擎或预设变体。</div>';
      if (state.embedded && state.activeTier === 'all') {
        enginesSectionHtml =
          '<section class="ma-section" id="maEnginesSection" aria-labelledby="maEnginesHeading">' +
            '<details class="ma-tier-b-details" id="maEnginesDetails"' + (enginesShouldOpen ? ' open' : '') + '>' +
              '<summary class="ma-tier-b-summary" id="maEnginesHeading">' +
                '<span>10 大母引擎预设工坊 <span class="ma-nav-count ma-tabular">(' + f.enginesFiltered.length + ' 引擎 · ' + f.matchedPresetsTotal + ' 预设)</span></span>' +
                '<span class="ma-section-note">' + (enginesShouldOpen ? '点击收起' : '点击展开参数化变体预设') + '</span>' +
              '</summary>' +
              '<div class="ma-tier-b-body">' + enginesGridHtml + '</div>' +
            '</details>' +
          '</section>';
      } else {
        enginesSectionHtml =
          '<section class="ma-section" id="maEnginesSection" aria-labelledby="maEnginesHeading">' +
            '<div class="ma-section-head">' +
              '<h2 id="maEnginesHeading" class="ma-h2">10 大母引擎预设工坊 <span class="ma-nav-count ma-tabular">' + f.enginesFiltered.length + ' 引擎 · ' + f.matchedPresetsTotal + ' 预设</span></h2>' +
              '<span class="ma-section-note">选变体即更新参数化启动串，原 RAW_GAMES 全量可玩</span>' +
            '</div>' +
            enginesGridHtml +
          '</section>';
      }
    }

    var liveSweepNote = buildGlobalLiveSweepNote();
    var tierSSectionHtml = showTierS
      ? '<section class="ma-section" id="maTierSSection" aria-labelledby="maTierSHeading">' +
          '<div class="ma-section-head">' +
            '<h2 id="maTierSHeading" class="ma-h2">Tier-S 旗舰核心 <span class="ma-nav-count ma-tabular">' + f.tierSFiltered.length + (liveSweepNote ? (' · ' + escapeHtml(liveSweepNote)) : '') + '</span></h2>' +
            '<div class="ma-filter-strip" role="group" aria-label="来源筛选">' + srcTabsHtml + '</div>' +
          '</div>' +
          tierSCardsHtml +
        '</section>'
      : '';

    var tierBTotalPages = Math.max(1, Math.ceil(f.tierBFiltered.length / TIER_B_PAGE_SIZE));
    if (state.tierBPage > tierBTotalPages) state.tierBPage = tierBTotalPages;
    if (state.tierBPage < 1) state.tierBPage = 1;
    var tierBStartIdx = (state.tierBPage - 1) * TIER_B_PAGE_SIZE;
    var tierBEndIdx = Math.min(f.tierBFiltered.length, tierBStartIdx + TIER_B_PAGE_SIZE);
    var tierBPageSlice = tierBShouldOpen ? f.tierBFiltered.slice(tierBStartIdx, tierBEndIdx) : [];

    var tierBPagerHtml = f.tierBFiltered.length > TIER_B_PAGE_SIZE
      ? '<div class="ma-tierb-pager">' +
          '<span class="ma-tabular">显示 ' + (tierBStartIdx + 1) + '–' + tierBEndIdx + ' / ' + f.tierBFiltered.length + ' 款（每页 ' + TIER_B_PAGE_SIZE + ' 款按需加载）</span>' +
          '<div class="ma-pager">' +
            '<button type="button" class="ma-pager-btn" data-ma-action="tierb-page" data-page="' + (state.tierBPage - 1) + '"' + (state.tierBPage <= 1 ? ' disabled' : '') + '>上一页</button>' +
            '<span class="ma-tabular">' + state.tierBPage + ' / ' + tierBTotalPages + '</span>' +
            '<button type="button" class="ma-pager-btn" data-ma-action="tierb-page" data-page="' + (state.tierBPage + 1) + '"' + (state.tierBPage >= tierBTotalPages ? ' disabled' : '') + '>下一页</button>' +
          '</div>' +
        '</div>'
      : '';

    var tierBSectionHtml = showTierB
      ? '<section class="ma-section" id="maTierBSection" aria-labelledby="maTierBHeading">' +
          '<details class="ma-tier-b-details" id="maTierBDetails"' + (tierBShouldOpen ? ' open' : '') + '>' +
            '<summary class="ma-tier-b-summary" id="maTierBHeading">' +
              '<span>10s 盲测馆 / Blind Arcade · Tier-B <span class="ma-nav-count ma-tabular">(' + f.tierBFiltered.length + ' 款，默认收起)</span></span>' +
              '<span class="ma-section-note">' + (tierBShouldOpen ? '点击收起' : '点击展开 10s 零样本街机池') + '</span>' +
            '</summary>' +
            (tierBShouldOpen
              ? '<div class="ma-tier-b-body">' +
                  bTabsHtml +
                  (tierBPageSlice.length > 0
                    ? '<div class="ma-tier-b-grid">' + tierBPageSlice.map(renderTierBCard).join('') + '</div>' + tierBPagerHtml
                    : '<div class="ma-empty">当前筛选下无 Tier-B 条目。</div>') +
                '</div>'
              : '') +
          '</details>' +
        '</section>'
      : '';

    var totalPlayable = (summary.tier_s || 0) + (summary.tier_b || 0);
    var h5TotalCount = Math.max(0, totalPlayable - 21);
    var philosophySectionHtml =
      '<section class="ma-section" id="maPhilosophySection" aria-labelledby="maPhilosophyHeading">' +
        '<details class="ma-tier-b-details" id="maPhilosophyDetails"' + (state.philosophyOpen ? ' open' : '') + '>' +
          '<summary class="ma-tier-b-summary" id="maPhilosophyHeading">' +
            '<span>架构思想 · 为什么 ' + totalPlayable + ' 款游戏 ≠ ' + totalPlayable + ' 个工具 <span class="ma-nav-count ma-tabular">(题库 / 统一手柄 / 4 套考场底座)</span></span>' +
            '<span class="ma-section-note">' + (state.philosophyOpen ? '点击收起' : '点击展开核心原理') + '</span>' +
          '</summary>' +
          (state.philosophyOpen
            ? '<div class="ma-arch-body">' +
                '<p class="ma-arch-lead"><strong>核心原则：游戏是题库，工具是统一手柄，Harness 是考场底座与智能体脚手架。</strong> 就像人类换 357 款游戏依然只用同一套键盘与鼠标，模型无需背诵 357 套专属工具——新游戏零改造成本入库，工具面恒定极简，分数彼此可比。</p>' +
                '<div class="ma-arch-layers">' +
                  '<div class="ma-arch-card">' +
                    '<span class="ma-arch-kicker">LAYER 1 · ENVIRONMENT</span>' +
                    '<h3 class="ma-arch-title">游戏 = 题库（' + totalPlayable + ' 道考卷）</h3>' +
                    '<p class="ma-arch-desc">覆盖算血规划、实时微操、空间布局、概率博弈、社会心智与零样本泛化 6 大维度。只负责出题与客观裁定，不向模型注入自定义工具。</p>' +
                  '</div>' +
                  '<div class="ma-arch-card">' +
                    '<span class="ma-arch-kicker">LAYER 2 · ACTION PROTOCOL</span>' +
                    '<h3 class="ma-arch-title">工具 = 统一手柄（恒定 1~6 原语）</h3>' +
                    '<p class="ma-arch-desc">全部 ' + h5TotalCount + ' 款 H5 复用同一套 6 个键鼠原语；15 款 Node/PvE 回合核仅需返回 1 个合法 action_id。即使扩到 1,000 款游戏，工具面也不膨胀。</p>' +
                  '</div>' +
                  '<div class="ma-arch-card">' +
                    '<span class="ma-arch-kicker">LAYER 3 · EVAL &amp; AGENT HARNESS</span>' +
                    '<h3 class="ma-arch-title">Harness = 4 套考场底座 + 双轴变量</h3>' +
                    '<p class="ma-arch-desc">Node、PvE、Native 60Hz 与 Universal H5 四套底座充当模型的眼睛与双手；测模型时锁死同一脚手架，测脚手架时锁死同一模型。</p>' +
                  '</div>' +
                '</div>' +
                '<div class="ma-arch-flow" aria-label="4步零OCR真机控制闭环">' +
                  '<div class="ma-arch-step"><span class="ma-arch-step-num">01 · 零 OCR 读题</span><span class="ma-arch-step-txt">暂停游戏时钟，直接从 DOM / 引擎桥提取关卡、分数、按钮相对坐标 (nx, ny) 与实体状态 JSON。</span></div>' +
                  '<div class="ma-arch-step"><span class="ma-arch-step-num">02 · 模型交答题卡</span><span class="ma-arch-step-txt">模型隔离于浏览器之外，仅审阅题面 JSON 并输出严格极简动作 JSON（禁止调壳或读文件）。</span></div>' +
                  '<div class="ma-arch-step"><span class="ma-arch-step-num">03 · 真机注入执行</span><span class="ma-arch-step-txt">Harness 校验合法性后恢复时钟，通过引擎原生桥或 Playwright 真实键鼠事件替模型操作。</span></div>' +
                  '<div class="ma-arch-step"><span class="ma-arch-step-num">04 · 物理演进记分</span><span class="ma-arch-step-txt">真实推进游戏物理帧，采集 score_delta、像素进度指纹与存活状态，全量写入开源 JSONL 日志。</span></div>' +
                '</div>' +
                '<div class="ma-arch-modes">' +
                  '<div class="ma-arch-mode">' +
                    '<span class="ma-arch-kicker">通用 H5 / 街机 / Vault（' + h5TotalCount + ' 款 · 94%）</span>' +
                    '<code class="ma-arch-code">click_object · click_norm · drag_norm · press_key · hold_keys · wait_ticks</code>' +
                  '</div>' +
                  '<div class="ma-arch-mode">' +
                    '<span class="ma-arch-kicker">Node 真核 &amp; PvE 回合（15 款）</span>' +
                    '<code class="ma-arch-code">legal_actions 菜单选单 -&gt; {"action_id": "a0", "reason": "..."}</code>' +
                  '</div>' +
                  '<div class="ma-arch-mode">' +
                    '<span class="ma-arch-kicker">原生 60Hz 竞技母引擎（6 款）</span>' +
                    '<code class="ma-arch-code">宏观策略步进 / Code-as-Policy 策略函数毫秒级托管</code>' +
                  '</div>' +
                '</div>' +
                '<div class="ma-arch-axis">' +
                  '<div class="ma-arch-mode">' +
                    '<span class="ma-arch-kicker">实验轴 A · 测模型能力（Bench-369）</span>' +
                    '<span class="ma-arch-desc">强制锁死同一 Agent Harness + 同一工具白名单 + 同一随机种子，仅替换大模型，纯粹检验推理与规划上限。</span>' +
                  '</div>' +
                  '<div class="ma-arch-mode">' +
                    '<span class="ma-arch-kicker">实验轴 B · 测智能体框架（Cross-Harness）</span>' +
                    '<span class="ma-arch-desc">强制锁死同一模型基座 + 同一考题种子，仅替换脚手架（ReAct / Plan-Exec / Reflexion / Code-as-Policy），量化工程增益。</span>' +
                  '</div>' +
                '</div>' +
              '</div>'
            : '') +
        '</details>' +
      '</section>';

    var benchFilterBannerHtml = (state.dimensionFilter || state.waveFilter != null)
      ? '<div class="ma-bench-filter-bar">' +
          '<span class="ma-tabular">Bench-369 筛选生效：' +
            (state.dimensionFilter ? ('维度 <strong>' + escapeHtml(DIMENSION_SHORT_LABELS[state.dimensionFilter] || state.dimensionFilter) + '</strong>') : '') +
            (state.dimensionFilter && state.waveFilter != null ? ' · ' : '') +
            (state.waveFilter != null ? ('<strong>Wave ' + escapeHtml(state.waveFilter) + '</strong>') : '') +
            '（命中 Tier-S ' + f.tierSFiltered.length + ' · Tier-B ' + f.tierBFiltered.length + '）' +
          '</span>' +
          '<button type="button" class="ma-inline-link" data-ma-action="clear-bench-filter">清除 Bench-369 筛选</button>' +
        '</div>'
      : '';

    var searchPlaceholder = '搜 ' + summary.tier_s + ' 款旗舰、' + summary.parent_engines + ' 母引擎、' + summary.tier_b + ' 盲测或冷库… (/)';
    var searchBoxHtml =
      '<div class="ma-search-wrap">' +
        '<span class="ma-search-icon">' + searchIconSvg() + '</span>' +
        '<label for="maGlobalSearchInput" class="ma-sr-only">全局搜索游戏、母引擎、预设变体与冷库台账</label>' +
        '<input id="maGlobalSearchInput" class="ma-search-input" type="search" value="' + escapeAttr(state.search) + '" placeholder="' + escapeAttr(searchPlaceholder) + '" autocomplete="off">' +
        (state.search ? '<span class="ma-search-stat ma-tabular">' + totalHits + ' 项</span><button type="button" class="ma-search-clear" data-ma-action="clear-search" aria-label="清空搜索">✕</button>' : '') +
      '</div>';

    var hasBench369Drawer = !!(root.MotionArenaV3 && root.MotionArenaV3.bench369Panel && typeof root.MotionArenaV3.bench369Panel.open === 'function');
    var bench369TriggerHtml = hasBench369Drawer
      ? '<button type="button" class="ma-bench-trigger-btn ma-tabular" data-ma-action="open-bench369-drawer" aria-label="打开 Bench-369 覆盖与波次抽屉">Bench-369 覆盖 · ' + (summary.tier_s + summary.tier_b) + '</button>'
      : '';

    var html = '';
    if (state.embedded) {
      var embeddedTierTabs = [
        { id: 'all', label: '精选总览', count: summary.tier_s },
        { id: 'engines', label: '母引擎预设', count: summary.parent_engines },
        { id: 'tier_b', label: '盲测馆', count: summary.tier_b },
        { id: 'tier_d', label: '冷库台账', count: summary.tier_d }
      ].map(function (t) {
        var pressed = (t.id === 'tier_d' && state.ledgerOpen) || (!state.ledgerOpen && state.activeTier === t.id);
        return '<button type="button" class="ma-tab-btn ma-tabular" data-ma-action="nav" data-tier="' + escapeAttr(t.id) + '" aria-pressed="' + (pressed ? 'true' : 'false') + '">' +
          escapeHtml(t.label) + ' ' + t.count +
        '</button>';
      }).join('');

      html =
        '<div class="ma-portal-root ma-portal-embedded" data-theme="' + escapeAttr(state.theme) + '">' +
          '<div class="ma-content">' +
            '<div class="ma-embedded-bar">' +
              '<div class="ma-filter-strip" role="group" aria-label="分层视图切换">' + embeddedTierTabs + '</div>' +
              bench369TriggerHtml +
              searchBoxHtml +
            '</div>' +
            benchFilterBannerHtml +
            searchHitBanner +
            tierSSectionHtml +
            enginesSectionHtml +
            tierBSectionHtml +
            philosophySectionHtml +
            '<footer class="ma-footer-note">' +
              '<span>MotionArena v3.1 · 零 OCR 确定性博弈评测基准（共 ' + (summary.tier_s + summary.tier_b) + ' 款可跑）</span>' +
              '<span class="ma-tabular">Tier-S ' + summary.tier_s + ' · 母引擎 ' + summary.parent_engines + ' (' + summary.folded_variants + ' 预设) · Tier-B ' + summary.tier_b + ' · Tier-D ' + summary.tier_d + '</span>' +
            '</footer>' +
          '</div>' +
          renderLedgerDrawer(f) +
          renderLiveRecordDrawer(data) +
          renderActionSheet() +
        '</div>';
    } else {
      html =
        '<div class="ma-portal-root" data-theme="' + escapeAttr(state.theme) + '">' +
          '<div class="ma-shell">' +
            '<aside class="ma-sidebar" aria-label="分层导航">' +
              '<div class="ma-brand">' + logoSvg() + '<div><span class="ma-brand-name">MotionArena</span><span class="ma-brand-ver">v3</span></div></div>' +
              '<nav class="ma-nav" aria-label="主导航">' + buildNavHtml() + '</nav>' +
              '<div class="ma-sidebar-divider"></div>' +
              '<div class="ma-sidebar-meta" aria-label="质量口径">' +
                '<div class="ma-sidebar-meta-row"><span>Tier-S OCR</span><span class="ma-sidebar-meta-val ma-tabular">' + summary.ocr_in_tier_s + '%</span></div>' +
                '<div class="ma-sidebar-meta-row"><span>首页换皮冗余</span><span class="ma-sidebar-meta-val ma-tabular">0%</span></div>' +
                '<div class="ma-sidebar-meta-row"><span>可达折叠变体</span><span class="ma-sidebar-meta-val ma-tabular">' + summary.folded_variants + '</span></div>' +
                '<div class="ma-sidebar-meta-row"><span>崩溃隔离</span><span class="ma-sidebar-meta-val">h5-17</span></div>' +
              '</div>' +
              '<div class="ma-sidebar-foot">' +
                '<button type="button" class="ma-theme-btn" data-ma-action="toggle-theme" aria-label="' + escapeAttr(themeLabel) + '">' +
                  '<span>' + escapeHtml(themeLabel) + '</span>' +
                '</button>' +
              '</div>' +
            '</aside>' +
            '<div class="ma-main">' +
              '<header class="ma-topbar">' +
                searchBoxHtml +
                '<div class="ma-topbar-actions">' +
                  '<button type="button" class="ma-topbar-btn ma-topbar-btn-soft ma-tabular" data-ma-action="open-ledger">冷库台账 ' + summary.tier_d + '</button>' +
                  '<button type="button" class="ma-topbar-btn ma-topbar-btn-soft ma-mobile-theme-btn" data-ma-action="toggle-theme">' + escapeHtml(state.theme === 'dark' ? '浅色' : '深色') + '</button>' +
                '</div>' +
              '</header>' +
              '<nav class="ma-mobile-nav" aria-label="移动端分层导航">' + buildNavHtml() + '</nav>' +
              '<main class="ma-content">' +
                '<section class="ma-hero" aria-label="总览指标">' +
                  '<div class="ma-hero-copy">' +
                    '<h1 class="ma-h1">分层游戏资产总台</h1>' +
                    '<p class="ma-hero-sub">旗舰核心零 OCR、首页零换皮冗余；全部折叠变体均由母引擎预设 100% 直达。</p>' +
                  '</div>' +
                  '<div class="ma-summary-bar" role="group" aria-label="分层统计摘要">' +
                    '<button type="button" class="ma-metric-btn" data-ma-action="nav" data-tier="tier_s"><span class="ma-metric-val">' + summary.tier_s + '</span><span class="ma-metric-lbl">Tier-S 旗舰</span></button>' +
                    '<button type="button" class="ma-metric-btn" data-ma-action="nav" data-tier="engines"><span class="ma-metric-val">' + summary.parent_engines + ' / ' + summary.folded_variants + '</span><span class="ma-metric-lbl">母引擎 / 预设</span></button>' +
                    '<button type="button" class="ma-metric-btn" data-ma-action="nav" data-tier="tier_b"><span class="ma-metric-val">' + summary.tier_b + '</span><span class="ma-metric-lbl">Tier-B 盲测</span></button>' +
                    '<button type="button" class="ma-metric-btn" data-ma-action="open-ledger"><span class="ma-metric-val">' + summary.tier_d + '</span><span class="ma-metric-lbl">Tier-D 冷库</span></button>' +
                    '<button type="button" class="ma-metric-btn" data-ma-action="nav" data-tier="tier_s"><span class="ma-metric-val">' + summary.ocr_in_tier_s + '%</span><span class="ma-metric-lbl">OCR / 0% 换皮</span></button>' +
                  '</div>' +
                '</section>' +
                searchHitBanner +
                tierSSectionHtml +
                enginesSectionHtml +
                tierBSectionHtml +
                '<footer class="ma-footer-note">' +
                  '<span>MotionArena v3 分层目录 · Codex Gray · 单一检索入口 · 零绿无框</span>' +
                  '<span class="ma-tabular">Tier-S ' + summary.tier_s + ' · 母引擎 ' + summary.parent_engines + ' (' + summary.folded_variants + ' 预设) · Tier-B ' + summary.tier_b + ' · Tier-D ' + summary.tier_d + '</span>' +
                '</footer>' +
              '</main>' +
            '</div>' +
          '</div>' +
          renderLedgerDrawer(f) +
          renderLiveRecordDrawer(data) +
          renderActionSheet() +
        '</div>';
    }

    state.container.innerHTML = html;

    var detailsEl = state.container.querySelector('#maTierBDetails');
    if (detailsEl) {
      detailsEl.addEventListener('toggle', function () {
        var nextOpen = !!detailsEl.open;
        if (nextOpen !== state.tierBOpen) {
          state.tierBOpen = nextOpen;
          renderFull();
        }
      });
    }
    var enginesDetailsEl = state.container.querySelector('#maEnginesDetails');
    if (enginesDetailsEl) {
      enginesDetailsEl.addEventListener('toggle', function () {
        state.enginesOpen = !!enginesDetailsEl.open;
      });
    }
    var philDetailsEl = state.container.querySelector('#maPhilosophyDetails');
    if (philDetailsEl) {
      philDetailsEl.addEventListener('toggle', function () {
        var nextOpen = !!philDetailsEl.open;
        if (nextOpen !== state.philosophyOpen) {
          state.philosophyOpen = nextOpen;
          renderFull();
        }
      });
    }

    if (wasSearchFocused) {
      var input = state.container.querySelector('#maGlobalSearchInput');
      if (input) {
        input.focus();
        try {
          if (selStart != null && selEnd != null) input.setSelectionRange(selStart, selEnd);
        } catch (_) {
          // ignore
        }
      }
    }
  }

  function showSheet(payload) {
    state.sheetPayload = payload;
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    renderSheetOnly();
  }

  function renderSheetOnly() {
    if (!state.container) return;
    var rootEl = state.container.querySelector('.ma-portal-root');
    if (!rootEl) return;
    var existing = rootEl.querySelector('#maActionSheet');
    var wrapper = document.createElement('div');
    wrapper.innerHTML = renderActionSheet();
    var nextEl = wrapper.firstElementChild;
    if (existing && nextEl) {
      existing.parentNode.replaceChild(nextEl, existing);
    } else if (nextEl) {
      rootEl.appendChild(nextEl);
    }
  }

  function copyText(text) {
    if (root.navigator && root.navigator.clipboard && typeof root.navigator.clipboard.writeText === 'function') {
      return root.navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(ta);
      return Promise.resolve(!!ok);
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  function findGameTitleById(id) {
    var data = getActiveData();
    if (!data) return id;
    var all = [].concat(data.tier_s || [], data.tier_b || [], data.tier_d || []);
    for (var i = 0; i < all.length; i++) {
      if (getEntryId(all[i]) === id) return getEntryTitle(all[i]) || id;
    }
    var vars = getAllReachableVariantsInternal(data);
    for (var j = 0; j < vars.length; j++) {
      if (vars[j].raw_game_id === id || vars[j].preset_id === id) return vars[j].title || id;
    }
    return id;
  }

  function bindEvents(container) {
    if (container.__maV3Bound) return;
    container.__maV3Bound = true;

    container.addEventListener('input', function (e) {
      var target = e.target;
      if (target && target.id === 'maGlobalSearchInput') {
        state.search = target.value || '';
        state.ledgerPage = 1;
        state.tierBPage = 1;
        renderFull();
      }
    });

    container.addEventListener('change', function (e) {
      var target = e.target;
      if (target && target.getAttribute && target.getAttribute('data-ma-select-engine')) {
        var engId = target.getAttribute('data-ma-select-engine');
        var presetId = target.value;
        api.selectEnginePreset(engId, presetId);
      }
    });

    container.addEventListener('click', function (e) {
      var target = e.target;
      // Close drawer if clicking backdrop outside drawer panel
      if (target && target.id === 'maLedgerDrawer') {
        api.openLedger(false);
        return;
      }
      if (target && target.id === 'maLiveRecordDrawer') {
        api.closeLiveRecord();
        return;
      }
      var btn = target && target.closest ? target.closest('[data-ma-action]') : null;
      if (!btn) return;
      var action = btn.getAttribute('data-ma-action');

      if (action === 'nav') {
        var tier = btn.getAttribute('data-tier');
        if (tier === 'tier_d') {
          api.openLedger(true);
        } else {
          state.ledgerOpen = false;
          api.setTier(tier);
        }
      } else if (action === 'toggle-theme') {
        api.toggleTheme();
      } else if (action === 'open-ledger') {
        api.openLedger(true);
      } else if (action === 'close-ledger') {
        api.openLedger(false);
      } else if (action === 'open-live-record') {
        var rgid = btn.getAttribute('data-game-id');
        if (rgid) api.openLiveRecord(rgid);
      } else if (action === 'close-live-record') {
        api.closeLiveRecord();
      } else if (action === 'record-stage') {
        var nextStage = btn.getAttribute('data-stage') || 'all';
        state.recordDrawerStage = nextStage;
        renderFull();
      } else if (action === 'drawer-launch') {
        var dgid = btn.getAttribute('data-game-id') || '';
        var dkind = btn.getAttribute('data-kind') || 'play';
        var dlbl = btn.getAttribute('data-label') || '启动';
        var durl = btn.getAttribute('data-url') || ('index.html?game=' + encodeURIComponent(dgid));
        api.closeLiveRecord();
        if ((dkind === 'play' || dkind === 'ai') && state.container) {
          var safeSelectorId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(dgid) : dgid.replace(/["\\]/g, '\\$&');
          var cardBtn = state.container.querySelector('[data-ma-action="launch"][data-game-id="' + safeSelectorId + '"][data-kind="' + dkind + '"]');
          if (cardBtn && typeof cardBtn.click === 'function') {
            cardBtn.click();
            return;
          }
        }
        showSheet({
          gameId: dgid,
          title: findGameTitleById(dgid),
          label: dlbl,
          url: durl
        });
      } else if (action === 'clear-search') {
        api.setSearch('');
        var sInput = container.querySelector('#maGlobalSearchInput');
        if (sInput) sInput.focus();
      } else if (action === 'expand-tierb') {
        state.tierBOpen = true;
        renderFull();
        var tbEl = container.querySelector('#maTierBSection');
        if (tbEl && tbEl.scrollIntoView) tbEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (action === 'toggle-tier-s-expand') {
        state.tierSExpanded = !state.tierSExpanded;
        renderFull();
      } else if (action === 'source-filter') {
        state.sourceFilter = btn.getAttribute('data-source') || 'all';
        renderFull();
      } else if (action === 'tierb-filter') {
        state.tierBFilter = btn.getAttribute('data-source') || 'all';
        state.tierBPage = 1;
        renderFull();
      } else if (action === 'tierb-page') {
        var nextBp = parseInt(btn.getAttribute('data-page'), 10);
        if (!isNaN(nextBp)) {
          state.tierBPage = nextBp;
          renderFull();
          var tbSec = container.querySelector('#maTierBSection');
          if (tbSec && tbSec.scrollIntoView) tbSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } else if (action === 'open-bench369-drawer') {
        if (root.MotionArenaV3 && root.MotionArenaV3.bench369Panel && typeof root.MotionArenaV3.bench369Panel.open === 'function') {
          root.MotionArenaV3.bench369Panel.open({
            data: root.MotionArenaV3.bench369,
            theme: state.theme,
            triggerEl: btn,
            onFilterChange: function (flt) {
              api.setBenchFilter(flt);
            }
          });
        }
      } else if (action === 'clear-bench-filter') {
        api.setBenchFilter({ tier: 'all', dimension: null, wave: null });
        if (root.MotionArenaV3 && root.MotionArenaV3.bench369Panel && typeof root.MotionArenaV3.bench369Panel.setFilter === 'function') {
          try { root.MotionArenaV3.bench369Panel.setFilter({ reset: true }, { silent: true }); } catch (_) {}
        }
      } else if (action === 'ledger-reason') {
        state.ledgerReason = btn.getAttribute('data-reason') || 'all';
        state.ledgerPage = 1;
        renderFull();
      } else if (action === 'ledger-page') {
        var nextP = parseInt(btn.getAttribute('data-page'), 10);
        if (!isNaN(nextP)) {
          state.ledgerPage = nextP;
          renderFull();
          var sc = container.querySelector('.ma-drawer-scroll');
          if (sc) sc.scrollTop = 0;
        }
      } else if (action === 'ledger-toggle-all') {
        state.ledgerShowAll = !state.ledgerShowAll;
        renderFull();
      } else if (action === 'toggle-engine-chips') {
        var eid = btn.getAttribute('data-engine-id');
        if (eid) {
          state.expandedEngines[eid] = !state.expandedEngines[eid];
          renderFull();
        }
      } else if (action === 'select-preset') {
        var se = btn.getAttribute('data-engine-id');
        var sp = btn.getAttribute('data-preset-id');
        if (se && sp) api.selectEnginePreset(se, sp);
      } else if (action === 'jump-engine-preset') {
        var je = btn.getAttribute('data-engine-id');
        var jp = btn.getAttribute('data-preset-id');
        if (je && jp) {
          state.ledgerOpen = false;
          state.activeTier = 'all';
          state.search = '';
          state.expandedEngines[je] = true;
          state.highlightEngineId = je;
          api.selectEnginePreset(je, jp);
          var card = container.querySelector('#ma-engine-' + (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(je) : je));
          if (card && card.scrollIntoView) {
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          var selEl = card && card.querySelector('.ma-engine-select');
          if (selEl) selEl.focus();
          showSheet({
            gameId: jp,
            title: findGameTitleById(jp),
            label: '已跳转母引擎预设',
            url: (api.getAllReachableVariants().filter(function (v) { return v.engine_id === je && (v.preset_id === jp || v.raw_game_id === jp); })[0] || {}).launch_url || ('index.html?variant=' + encodeURIComponent(jp)),
            note: '母引擎 ' + je + ' 已选中变体 ' + jp + '。'
          });
        }
      } else if (action === 'launch') {
        var gid = btn.getAttribute('data-game-id') || '';
        var lbl = btn.getAttribute('data-label') || '启动';
        var url = btn.getAttribute('data-url') || ('index.html?game=' + encodeURIComponent(gid));
        showSheet({
          gameId: gid,
          title: findGameTitleById(gid),
          label: lbl,
          url: url
        });
      } else if (action === 'copy-sheet-url') {
        var u = btn.getAttribute('data-url') || '';
        copyText(u).then(function (ok) {
          if (state.sheetPayload) {
            state.sheetPayload.note = ok ? '已复制启动地址到剪贴板。' : '当前浏览器环境限制自动复制，请手动选择上方路径复制。';
            renderSheetOnly();
          }
        });
      } else if (action === 'close-sheet') {
        state.sheetPayload = null;
        renderSheetOnly();
      }
    });

    if (typeof document !== 'undefined' && !root.__maV3KeyBound) {
      root.__maV3KeyBound = true;
      document.addEventListener('keydown', function (e) {
        if (!state.mounted) return;
        if (e.key === 'Escape') {
          if (state.recordDrawerGameId) {
            e.preventDefault();
            api.closeLiveRecord();
          } else if (state.ledgerOpen) {
            e.preventDefault();
            api.openLedger(false);
          } else if (state.sheetPayload) {
            state.sheetPayload = null;
            renderSheetOnly();
          }
        } else if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
          var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
          if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
            var inputEl = state.container && state.container.querySelector('#maGlobalSearchInput');
            if (inputEl) {
              e.preventDefault();
              inputEl.focus();
            }
          }
        }
      });
    }
  }

  var api = {
    version: VERSION,

    mount: function (container, options) {
      options = options || {};
      var targetEl = typeof container === 'string'
        ? (typeof document !== 'undefined' ? document.querySelector(container) : null)
        : container;

      state.options = options;
      if (options.data) {
        state.data = options.data;
      } else if (!state.data && root.MotionArenaV3 && root.MotionArenaV3.tieredCatalogData) {
        state.data = root.MotionArenaV3.tieredCatalogData;
      }
      if (options.theme === 'dark' || options.theme === 'light') {
        state.theme = options.theme;
      }
      if (options.activeTier) {
        state.activeTier = options.activeTier;
      }
      state.embedded = !!options.embedded;
      initSelectedPresets(getActiveData());

      if (!targetEl) {
        return { mounted: false, summary: api.getSummary() };
      }

      injectStyles();
      state.container = targetEl;
      state.mounted = true;
      bindEvents(targetEl);
      renderFull();
      return api;
    },

    getState: function () {
      var presetsCopy = {};
      var keys = Object.keys(state.selectedPresets);
      for (var i = 0; i < keys.length; i++) presetsCopy[keys[i]] = state.selectedPresets[keys[i]];
      return {
        version: VERSION,
        mounted: state.mounted,
        theme: state.theme,
        activeTier: state.activeTier,
        sourceFilter: state.sourceFilter,
        tierBFilter: state.tierBFilter,
        tierBOpen: state.tierBOpen,
        ledgerOpen: state.ledgerOpen,
        recordDrawerGameId: state.recordDrawerGameId,
        recordDrawerStage: state.recordDrawerStage,
        ledgerReason: state.ledgerReason,
        ledgerPage: state.ledgerPage,
        search: state.search,
        selectedPresets: presetsCopy,
        highlightEngineId: state.highlightEngineId
      };
    },

    setTier: function (tier) {
      var allowed = { all: 1, tier_s: 1, engines: 1, tier_b: 1, tier_d: 1 };
      var next = allowed[tier] ? tier : 'all';
      if (next === 'tier_d') {
        api.openLedger(true);
        return api.getState();
      }
      state.activeTier = next;
      if (next === 'tier_b') state.tierBOpen = true;
      if (state.mounted) {
        renderFull();
        if (next === 'engines' && state.container) {
          var el = state.container.querySelector('#maEnginesSection');
          if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (next === 'tier_b' && state.container) {
          var tb = state.container.querySelector('#maTierBSection');
          if (tb && tb.scrollIntoView) tb.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
      return api.getState();
    },

    setSearch: function (q) {
      state.search = String(q == null ? '' : q);
      state.ledgerPage = 1;
      state.tierBPage = 1;
      if (state.mounted) renderFull();
      return api.getState();
    },

    setBenchFilter: function (flt) {
      flt = flt || {};
      state.dimensionFilter = flt.dimension ? String(flt.dimension) : null;
      state.waveFilter = flt.wave != null && flt.wave !== '' ? Number(flt.wave) : null;
      state.tierBPage = 1;
      if (flt.tier === 'tier_d') {
        api.openLedger(true);
        return api.getState();
      }
      if (flt.tier === 'tier_s' || flt.tier === 'tier_b' || flt.tier === 'all') {
        state.ledgerOpen = false;
        state.activeTier = flt.tier;
        if (flt.tier === 'tier_b') state.tierBOpen = true;
      }
      if (state.dimensionFilter || state.waveFilter != null) {
        state.tierSExpanded = true;
      }
      if (state.mounted) renderFull();
      return api.getState();
    },

    selectEnginePreset: function (engineId, presetId) {
      var data = getActiveData();
      if (!data || !Array.isArray(data.parent_engines)) return null;
      var matched = null;
      for (var i = 0; i < data.parent_engines.length; i++) {
        var eng = data.parent_engines[i];
        var eid = eng.engine_id || eng.id;
        if (eid !== engineId) continue;
        var presets = Array.isArray(eng.presets) ? eng.presets : [];
        for (var j = 0; j < presets.length; j++) {
          var np = normalizeEnginePreset(eng, presets[j]);
          if (np.preset_id === presetId || np.raw_game_id === presetId) {
            matched = np;
            state.selectedPresets[engineId] = np.preset_id;
            break;
          }
        }
        break;
      }
      if (state.mounted) renderFull();
      return matched;
    },

    toggleTheme: function (mode) {
      if (mode === 'light' || mode === 'dark') {
        state.theme = mode;
      } else {
        state.theme = state.theme === 'dark' ? 'light' : 'dark';
      }
      if (state.mounted) {
        var rootEl = state.container && state.container.querySelector('.ma-portal-root');
        if (rootEl) rootEl.setAttribute('data-theme', state.theme);
        renderFull();
      }
      return state.theme;
    },

    openLedger: function (open) {
      var next = typeof open === 'boolean' ? open : !state.ledgerOpen;
      if (next && !state.ledgerOpen && typeof document !== 'undefined') {
        state.lastFocusedBeforeDrawer = document.activeElement;
      }
      if (next) state.recordDrawerGameId = null;
      state.ledgerOpen = next;
      if (state.mounted) {
        renderFull();
        if (next && state.container) {
          var closeBtn = state.container.querySelector('[data-ma-action="close-ledger"]');
          if (closeBtn && closeBtn.focus) closeBtn.focus();
        } else if (!next && state.lastFocusedBeforeDrawer && typeof state.lastFocusedBeforeDrawer.focus === 'function') {
          try { state.lastFocusedBeforeDrawer.focus(); } catch (_) { /* ignore */ }
          state.lastFocusedBeforeDrawer = null;
        }
      }
      return state.ledgerOpen;
    },

    openLiveRecord: function (gameId) {
      if (!gameId) {
        return api.closeLiveRecord();
      }
      if (!state.recordDrawerGameId && typeof document !== 'undefined') {
        state.lastFocusedBeforeRecordDrawer = document.activeElement;
      }
      state.ledgerOpen = false;
      state.recordDrawerGameId = String(gameId);
      state.recordDrawerStage = 'all';
      if (state.mounted) {
        renderFull();
        if (state.container) {
          var closeBtn = state.container.querySelector('[data-ma-action="close-live-record"]');
          if (closeBtn && closeBtn.focus) closeBtn.focus();
        }
      }
      return state.recordDrawerGameId;
    },

    closeLiveRecord: function () {
      var wasOpen = !!state.recordDrawerGameId;
      state.recordDrawerGameId = null;
      if (state.mounted && wasOpen) {
        renderFull();
        if (state.lastFocusedBeforeRecordDrawer && typeof state.lastFocusedBeforeRecordDrawer.focus === 'function') {
          try { state.lastFocusedBeforeRecordDrawer.focus(); } catch (_) { /* ignore */ }
        }
      }
      state.lastFocusedBeforeRecordDrawer = null;
      return false;
    },

    setLiveRecords: function (records) {
      state.liveRecordsOverride = records && typeof records === 'object' ? records : null;
      if (state.mounted) renderFull();
      return !!getLiveRecordsStore();
    },

    getLiveRecord: function (gameId) {
      return getLiveRecordForGame(gameId);
    },

    getSummary: function () {
      return buildSummary(getActiveData());
    },

    getAllReachableVariants: function () {
      return getAllReachableVariantsInternal(getActiveData());
    }
  };

  root.MotionArenaV3.tieredCatalog = api;
})(typeof window !== 'undefined' ? window : globalThis);
