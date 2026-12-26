/**
 * MotionArena-Bench v1.0 · Real-Time Benchmark Leaderboard Plugin
 * Standalone zero-invasive addon mounted via 2 <script> lines in index.html.
 *
 * Design & Accessibility Contract:
 * - Zero dark green / military green anywhere (slate/zinc surfaces + cobalt/amber/violet/rose/cyan accents).
 * - Never convey status/deltas by color alone (symbols/arrows/text + tabular-nums everywhere).
 * - Flat tonal surfaces, zero nested borders, zero decorative shadows/gradients, zero opacity:0 pre-hide.
 * - Crisp :focus-visible focus rings, prefers-reduced-motion: reduce, forced-colors: active support.
 * - Interactive SVG Radar (6-axis) & Pareto Scatter with synchronous ResizeObserver layout.
 * - Non-modal right-side Inspector Drawer (Esc closes, Tab focus trap & focus restore, zero background lock).
 */
(function () {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__MOTION_ARENA_LEADERBOARD_LOADED__) return;
  window.__MOTION_ARENA_LEADERBOARD_LOADED__ = true;

  // ---------------------------------------------------------------------------
  // 1. Canonical Constants & Accessible Palette (ZERO Dark/Military Green)
  // ---------------------------------------------------------------------------
  const SERIES_PALETTE = [
    { stroke: '#60a5fa', fill: 'rgba(96, 165, 250, 0.16)', ink: '#93c5fd', dash: '' },       // Cobalt Blue
    { stroke: '#fbbf24', fill: 'rgba(251, 191, 36, 0.15)', ink: '#fde68a', dash: '6 3' },    // Amber Gold
    { stroke: '#a78bfa', fill: 'rgba(167, 139, 250, 0.16)', ink: '#c4b5fd', dash: '2 3' },   // Violet
    { stroke: '#fb7185', fill: 'rgba(251, 113, 133, 0.15)', ink: '#fda4af', dash: '9 3 2 3' }, // Rose Coral
    { stroke: '#38bdf8', fill: 'rgba(56, 189, 248, 0.15)', ink: '#7dd3fc', dash: '' },       // Sky Cyan
    { stroke: '#fb923c', fill: 'rgba(251, 146, 60, 0.15)', ink: '#fdba74', dash: '4 3' },    // Warm Tangerine
    { stroke: '#818cf8', fill: 'rgba(129, 140, 248, 0.15)', ink: '#a5b4fc', dash: '6 2' },   // Indigo
    { stroke: '#e879f9', fill: 'rgba(232, 121, 249, 0.14)', ink: '#f0abfc', dash: '3 2' }    // Orchid
  ];

  const DEFAULT_DIMENSIONS = [
    { id: 'arithmetic_planning', shortZh: '精确算力', nameZh: '精确算力与长程规划', desc: '魔塔精算 / 益智规划 / 临界决策' },
    { id: 'realtime_spatial_rts', shortZh: '实时空间', nameZh: '实时空间与策略微操', desc: '红警 / 魔兽 / 细菌触手 / 坦克代码策略' },
    { id: 'imperfect_info_prob', shortZh: '概率博弈', nameZh: '不完全信息与概率博弈', desc: '复式斗地主 / WSOP德州 / 暗标拍卖' },
    { id: 'social_tom', shortZh: '社交心智', nameZh: '社交推理与心理理论', desc: '狼人杀 / 奇葩说 / 圣诞白象偷礼' },
    { id: 'game_theory_cooperation', shortZh: '合作背刺', nameZh: '博弈论与合作背刺', desc: '囚徒困境三部曲 / 暴风雪篝火求生' },
    { id: 'ood_generalization', shortZh: '盲测泛化', nameZh: '零样本泛化与盲测池', desc: 'H5 盲测街机 / 新接入外部小游戏' }
  ];

  const MODE_ALIASES = {
    magic_tower: ['g124', 'magic_tower'],
    h5_2048: ['g193', 'h5-47'],
    tentacle_wars: ['g120', 'bacteria_tentacle', 'tentacle_wars'],
    bacteria_tentacle: ['g120', 'bacteria_tentacle'],
    rts_ra2_wc3: ['g133', 'red_alert_rts', 'warcraft_rts'],
    red_alert_rts: ['g133', 'red_alert_rts'],
    red_alert_h5: ['g133', 'red_alert_rts'],
    warcraft_rts: ['warcraft_rts'],
    tank_code_policy: ['g146', 'tank-code-as-policy', 'tank_code_policy'],
    stickman_vs_ui: ['g112', 'stick_screen', 'stickman_vs_ui'],
    doudizhu: ['g093', 'doudizhu'],
    botstudio_doudizhu_duplicate: ['g093', 'doudizhu'],
    wsop_holdem: ['g088', 'holdem', 'wsop_holdem'],
    sealed_bid: ['g144', 'sealed-bid', 'auction1'],
    mahjong: ['mahjong'],
    moonlit_werewolf: ['g098', 'moonlit_werewolf'],
    werewolf_space: ['g099', 'werewolf_space'],
    xmas_white_elephant: ['g208', 'xmas_white_elephant'],
    qipashuo_debate: ['g207', 'qipashuo_debate'],
    gametheory_trilogy: ['g076', 'ipd', 'gametheory_trilogy'],
    xmas_blizzard_campfire: ['g041', 'blizzard', 'xmas_blizzard_campfire'],
    outdoor_br: ['outdoor_br'],
    h5_arcade_blind: ['g155', 'h5-09', 'h5_external'],
    nas_waky_musket_brawl: ['g148', 'h5-02', 'h5_external']
  };

  // ---------------------------------------------------------------------------
  // 2. Internal State
  // ---------------------------------------------------------------------------
  const lbState = {
    raw: null,
    normalized: null,
    sourceLabel: '等待加载数据...',
    liveFetched: false,
    loading: false,
    error: null,
    track: 'cross-model',       // 'cross-model' | 'cross-harness'
    dimensionFilter: 'all',     // 'all' | dimension.id
    sortKey: 'rank',            // 'rank' | 'name' | 'elo' | 'conservative_rating' | 'normalized_score' | 'win_rate' | 'violation_rate' | 'avg_latency_ms' | 'estimated_cost_usd' | 'matches_played'
    sortDir: 'asc',             // 'asc' | 'desc'
    selectedModels: [],         // up to 4 model_ids for radar chart
    radarHoverDim: null,        // hovered/focused dimension id
    radarFocusModel: null,      // spotlighted model_id in legend
    paretoX: 'cost',            // 'cost' | 'tokens'
    paretoY: 'elo',             // 'elo' | 'score'
    paretoHoverId: null,        // hovered/focused model_id in pareto
    panel4Tab: 'matrix',        // 'matrix' | 'matches'
    matrixDimFilter: 'all',     // 'all' | dimension.id
    selectionNotice: '',
    drawer: {
      open: false,
      matchIds: [],
      activeMatchId: null,
      actorFilter: 'all',
      osOnly: false,
      triggerEl: null
    },
    mounted: false,
    initialHashIsLeaderboard: false,
    onloadCompleted: false
  };

  let resizeObserver = null;
  let lastRadarWidth = 0;
  let lastParetoWidth = 0;

  // ---------------------------------------------------------------------------
  // 3. Formatting & Escaping Utilities
  // ---------------------------------------------------------------------------
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function numOrNull(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  const fmtInt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const fmtDec1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmtDec2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function formatInt(v) {
    const n = numOrNull(v);
    return n === null ? '—' : fmtInt.format(Math.round(n));
  }

  function formatDec1(v) {
    const n = numOrNull(v);
    return n === null ? '—' : fmtDec1.format(n);
  }

  function formatPct(v) {
    const n = numOrNull(v);
    if (n === null) return '—';
    const pct = n <= 1.0001 && n >= 0 ? n * 100 : n;
    return fmtDec1.format(pct) + '%';
  }

  function formatCost(v) {
    const n = numOrNull(v);
    if (n === null) return '—';
    if (n === 0) return '$0.0000';
    if (n < 0.001) return '$' + n.toFixed(5);
    if (n < 0.1) return '$' + n.toFixed(4);
    return '$' + n.toFixed(3);
  }

  function formatLatency(v) {
    const n = numOrNull(v);
    if (n === null || n <= 0) return '—';
    if (n >= 10000) return (n / 1000).toFixed(1) + ' s';
    return fmtInt.format(Math.round(n)) + ' ms';
  }

  function colorForModel(modelId, idxFallback) {
    const list = (lbState.normalized && lbState.normalized.crossModel) || [];
    const idx = list.findIndex((m) => m.model_id === modelId || m.display_name === modelId);
    const i = idx >= 0 ? idx : (idxFallback || 0);
    return SERIES_PALETTE[i % SERIES_PALETTE.length];
  }

  function getDimensionList() {
    if (lbState.normalized && lbState.normalized.dimensions.length) {
      return lbState.normalized.dimensions;
    }
    return DEFAULT_DIMENSIONS;
  }

  function getDimensionLabel(dimId) {
    const d = getDimensionList().find((x) => x.id === dimId);
    return d ? d.shortZh : (dimId || '综合');
  }

  // ---------------------------------------------------------------------------
  // 4. Schema-Resilient Data Normalizer
  // ---------------------------------------------------------------------------
  function normalizeData(raw) {
    if (!raw || typeof raw !== 'object') return null;

    // 4a. Dimensions catalog
    const rawDims = Array.isArray(raw.dimensions)
      ? raw.dimensions
      : (raw.dimensions && typeof raw.dimensions === 'object'
          ? Object.entries(raw.dimensions).map(([id, v]) => Object.assign({ id }, typeof v === 'object' ? v : { name_zh: String(v) }))
          : []);
    const dimensions = DEFAULT_DIMENSIONS.map((def) => {
      const found = rawDims.find((d) => d && (d.id === def.id || d.key === def.id));
      if (!found) return def;
      return {
        id: def.id,
        shortZh: found.short_label_zh || found.short_zh || found.shortZh || def.shortZh,
        nameZh: found.name_zh || found.nameZh || found.name || def.nameZh,
        desc: found.description_zh || found.description || found.desc || def.desc
      };
    });
    rawDims.forEach((d) => {
      if (d && d.id && !dimensions.some((x) => x.id === d.id)) {
        dimensions.push({
          id: d.id,
          shortZh: d.short_label_zh || d.short_zh || d.shortZh || (d.name_zh || d.id).slice(0, 4),
          nameZh: d.name_zh || d.nameZh || d.id,
          desc: d.description_zh || d.description || ''
        });
      }
    });

    // 4b. Games catalog
    const rawGames = Array.isArray(raw.games)
      ? raw.games
      : (Array.isArray(raw.suite_games)
          ? raw.suite_games
          : (raw.games && typeof raw.games === 'object'
              ? Object.entries(raw.games).map(([id, v]) => Object.assign({ id }, v))
              : []));

    const gamesById = new Map();
    rawGames.forEach((g) => {
      if (!g) return;
      const id = g.id || g.game_id;
      if (!id) return;
      gamesById.set(id, {
        id,
        name_zh: g.name_zh || g.nameZh || g.title || id,
        name_en: g.name_en || g.nameEn || id,
        dimension: g.dimension || 'ood_generalization',
        arena_game_id: g.arena_game_id || g.arenaGameId || null,
        arena_mode_id: g.arena_mode_id || g.arenaModeId || id,
        clock_mode: g.clock_mode || '',
        player_count: g.player_count || null,
        match_count: numOrNull(g.match_count) || 0
      });
    });

    // 4c. Matches array
    const rawMatches = Array.isArray(raw.matches) ? raw.matches : [];
    const matches = rawMatches.map((m, idx) => {
      const matchId = m.match_id || m.id || `match_${idx + 1}`;
      const gameId = m.game_id || m.game || 'unknown_game';
      const gameInfo = gamesById.get(gameId);
      const participants = Array.isArray(m.participants)
        ? m.participants.map((p, pIdx) => ({
            model_id: p.model_id || p.display_name || p.model || p.harness || `P${pIdx + 1}`,
            display_name: p.display_name || p.model_id || p.model || p.harness || `P${pIdx + 1}`,
            harness: p.harness || null,
            rank: numOrNull(p.rank) ?? (pIdx + 1),
            raw_score: numOrNull(p.raw_score ?? p.score),
            normalized_score: numOrNull(p.normalized_score ?? p.norm_score),
            tokens: numOrNull(p.tokens ?? p.total_tokens) ?? 0,
            latency_ms: numOrNull(p.latency_ms ?? p.avg_latency_ms),
            violations: numOrNull(p.violations ?? p.violation_count) ?? 0,
            estimated_cost_usd: numOrNull(p.estimated_cost_usd ?? p.cost_usd),
            role: p.role || ''
          })).sort((a, b) => (a.rank || 99) - (b.rank || 99))
        : [];

      const timelineRaw = Array.isArray(m.replay_timeline)
        ? m.replay_timeline
        : (Array.isArray(m.timeline) ? m.timeline : (Array.isArray(m.turns) ? m.turns : []));
      const replay_timeline = timelineRaw.map((t, tIdx) => ({
        turn: t.turn ?? t.step ?? t.round ?? (tIdx + 1),
        actor: t.actor || t.model_id || t.model || 'Agent',
        action: typeof t.action === 'string'
          ? t.action
          : (t.action && typeof t.action === 'object' ? (t.action.label || t.action.type || JSON.stringify(t.action)) : (t.tool_call || '—')),
        inner_os: t.inner_os || t.thought || t.private_monologue || t.reasoning || '',
        public_speech: t.public_speech || t.speech || '',
        state_summary: t.state_summary || t.summary || t.phase || '',
        tokens: numOrNull(t.tokens),
        latency_ms: numOrNull(t.latency_ms),
        violation: Boolean(t.violation || t.forfeited || t.valid === false)
      }));

      const totalTokens = numOrNull(m.total_tokens ?? m.tokens) ??
        participants.reduce((s, p) => s + (p.tokens || 0), 0);
      const latencies = participants.map((p) => p.latency_ms).filter((x) => x !== null && x > 0);
      const avgLatency = numOrNull(m.avg_latency_ms ?? m.latency_ms) ??
        (latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : null);
      const winner = m.winner || (participants[0] ? participants[0].display_name : '—');

      if (!gamesById.has(gameId)) {
        gamesById.set(gameId, {
          id: gameId,
          name_zh: m.game_name_zh || m.game_title || gameId,
          name_en: gameId,
          dimension: m.dimension || 'ood_generalization',
          arena_mode_id: m.arena_mode_id || gameId,
          clock_mode: '',
          player_count: participants.length || null,
          match_count: 0
        });
      }
      const gEntry = gamesById.get(gameId);
      gEntry.match_count = (gEntry.match_count || 0) + 1;

      return {
        match_id: matchId,
        game_id: gameId,
        game_name_zh: m.game_name_zh || (gameInfo && gameInfo.name_zh) || gameId,
        dimension: m.dimension || (gameInfo && gameInfo.dimension) || 'ood_generalization',
        arena_game_id: m.arena_game_id || (gameInfo && gameInfo.arena_game_id) || null,
        arena_mode_id: m.arena_mode_id || (gameInfo && gameInfo.arena_mode_id) || gameId,
        trace_path: m.trace_path || m.source_trace || '',
        seed: m.seed ?? null,
        timestamp: m.timestamp || '',
        track: m.track || 'cross-model',
        winner,
        headline_zh: m.headline_zh || '',
        total_tokens: totalTokens,
        avg_latency_ms: avgLatency,
        participants,
        replay_timeline
      };
    });

    const matchesById = new Map();
    matches.forEach((m) => matchesById.set(m.match_id, m));

    // 4d. Cross-model leaderboard rows
    const rawCrossModel = Array.isArray(raw.cross_model_leaderboard)
      ? raw.cross_model_leaderboard
      : (Array.isArray(raw.leaderboard) ? raw.leaderboard : (Array.isArray(raw.models) ? raw.models : []));

    const crossModel = rawCrossModel.map((row, idx) => {
      const modelId = row.model_id || row.id || row.display_name || `model_${idx + 1}`;
      const displayName = row.display_name || row.name || modelId;
      const mu = numOrNull(row.mu) ?? 25.0;
      const sigma = numOrNull(row.sigma) ?? 8.333;
      const elo = numOrNull(row.elo) ?? (1500 + (mu - 25.0) * 40);
      const conservative = numOrNull(row.conservative_rating ?? row.conservative) ?? (mu - 3 * sigma);
      const normScore = numOrNull(row.normalized_score ?? row.avg_score) ?? 0;
      const matchesPlayed = numOrNull(row.matches_played ?? row.matches) ?? 0;
      const wins = numOrNull(row.wins) ?? 0;
      const winRate = numOrNull(row.win_rate) ?? (matchesPlayed > 0 ? wins / matchesPlayed : 0);
      const violationRate = numOrNull(row.violation_rate) ?? 0;
      const avgTokens = numOrNull(row.avg_tokens_per_match ?? row.avg_tokens) ?? 0;
      const totalTokens = numOrNull(row.total_tokens) ?? Math.round(avgTokens * matchesPlayed);
      const hasTokenTelemetry = row.has_token_telemetry !== undefined ? Boolean(row.has_token_telemetry) : (totalTokens > 0 || avgTokens > 0);
      const avgLatency = numOrNull(row.avg_latency_ms ?? row.latency_ms);
      const costPerMatch = hasTokenTelemetry
        ? (numOrNull(row.estimated_cost_usd_per_match ?? row.cost_per_match_usd ?? row.estimated_cost_usd) ?? 0)
        : null;
      const totalCost = hasTokenTelemetry
        ? (numOrNull(row.total_estimated_cost_usd ?? row.estimated_cost_usd) ?? ((costPerMatch || 0) * matchesPlayed))
        : null;

      // Dimension scores normalization
      const dimScores = {};
      const rawDimObj = row.dimension_scores || {};
      dimensions.forEach((d) => {
        const entry = rawDimObj[d.id];
        if (entry && typeof entry === 'object') {
          const sc = numOrNull(entry.score ?? entry.normalized_score ?? entry.avg_score);
          const mc = numOrNull(entry.match_count ?? entry.matches ?? entry.count) ?? (sc !== null ? 1 : 0);
          dimScores[d.id] = {
            score: sc,
            match_count: mc,
            has_data: entry.has_data !== undefined ? Boolean(entry.has_data && sc !== null) : (sc !== null && mc > 0)
          };
        } else {
          const sc = numOrNull(entry);
          dimScores[d.id] = {
            score: sc,
            match_count: sc !== null ? 1 : 0,
            has_data: sc !== null
          };
        }
      });

      // Game scores normalization (strictly honor has_data so untested games show — instead of 0.0)
      const gameScores = {};
      const rawGameObj = row.game_scores || {};
      Object.entries(rawGameObj).forEach(([gid, gv]) => {
        if (!gv) return;
        if (typeof gv === 'object') {
          const mc = numOrNull(gv.match_count ?? gv.matches) ?? 0;
          const matchIds = Array.isArray(gv.match_ids)
            ? gv.match_ids
            : (gv.match_id ? [gv.match_id] : []);
          const hasData = gv.has_data !== undefined ? Boolean(gv.has_data) : (mc > 0 || matchIds.length > 0);
          if (!hasData) return;
          const score = numOrNull(gv.avg_score ?? gv.score ?? gv.normalized_score ?? gv.best_score);
          if (score === null) return;
          const bestRank = numOrNull(gv.best_rank);
          const avgRank = numOrNull(gv.avg_rank);
          const explicitRank = numOrNull(gv.rank);
          gameScores[gid] = {
            score,
            best_score: numOrNull(gv.best_score ?? score),
            rank: (explicitRank && explicitRank > 0) ? explicitRank : ((bestRank && bestRank > 0) ? bestRank : ((avgRank && avgRank > 0) ? Math.round(avgRank) : null)),
            wins: numOrNull(gv.wins) ?? 0,
            matches: mc || matchIds.length,
            match_ids: matchIds
          };
        } else {
          const score = numOrNull(gv);
          if (score !== null) {
            gameScores[gid] = { score, best_score: score, rank: null, wins: 0, matches: 1, match_ids: [] };
          }
        }
      });

      // Backfill match_ids from matches[] if missing
      matches.forEach((m) => {
        if (m.track && m.track !== 'cross-model') return;
        const p = m.participants.find((x) => x.model_id === modelId || x.display_name === displayName);
        if (!p) return;
        if (!gameScores[m.game_id]) {
          gameScores[m.game_id] = {
            score: p.normalized_score,
            best_score: p.normalized_score,
            rank: p.rank,
            wins: p.rank === 1 ? 1 : 0,
            matches: 1,
            match_ids: [m.match_id]
          };
        } else if (!gameScores[m.game_id].match_ids.includes(m.match_id)) {
          gameScores[m.game_id].match_ids.push(m.match_id);
        }
      });

      return {
        rank: numOrNull(row.rank) ?? (idx + 1),
        model_id: modelId,
        display_name: displayName,
        elo,
        mu,
        sigma,
        conservative_rating: conservative,
        normalized_score: normScore,
        matches_played: matchesPlayed,
        wins,
        win_rate: winRate,
        violation_rate: violationRate,
        avg_tokens_per_match: hasTokenTelemetry ? avgTokens : null,
        total_tokens: totalTokens,
        has_token_telemetry: hasTokenTelemetry,
        avg_latency_ms: avgLatency,
        estimated_cost_usd: costPerMatch,
        total_cost_usd: totalCost,
        pareto_optimal: Boolean(row.pareto_optimal),
        dimension_scores: dimScores,
        game_scores: gameScores
      };
    });

    // Compute per-game relative rank across models for clean matrix badges
    const allGames = Array.from(gamesById.values());
    allGames.forEach((g) => {
      const scored = crossModel
        .map((m) => ({ m, gs: m.game_scores[g.id] }))
        .filter((x) => x.gs && x.gs.score !== null)
        .sort((a, b) => b.gs.score - a.gs.score);
      scored.forEach((item, rIdx) => {
        if (item.gs.rank === null || item.gs.rank === undefined) {
          item.gs.rank = rIdx + 1;
        }
        item.gs.matrix_rank = rIdx + 1;
      });
    });

    // Order games: games with actual data first, grouped by dimension order
    const dimOrder = new Map(dimensions.map((d, i) => [d.id, i]));
    allGames.sort((a, b) => {
      const aHas = crossModel.some((m) => m.game_scores[a.id] && m.game_scores[a.id].score !== null) ? 0 : 1;
      const bHas = crossModel.some((m) => m.game_scores[b.id] && m.game_scores[b.id].score !== null) ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      const da = dimOrder.has(a.dimension) ? dimOrder.get(a.dimension) : 99;
      const db = dimOrder.has(b.dimension) ? dimOrder.get(b.dimension) : 99;
      if (da !== db) return da - db;
      return a.id.localeCompare(b.id);
    });

    // 4e. Cross-harness leaderboard rows (Track B)
    const rawCrossHarness = Array.isArray(raw.cross_harness_leaderboard)
      ? raw.cross_harness_leaderboard
      : (Array.isArray(raw.harness_leaderboard) ? raw.harness_leaderboard : []);

    const crossHarness = rawCrossHarness.map((row, idx) => {
      const harnessName = row.harness_display_name || row.harness || row.harness_id || row.display_name || `harness_${idx + 1}`;
      const baseModel = row.base_model || row.model_id || row.model || '';
      const id = row.entry_id || row.id || (baseModel ? `${baseModel}::${row.harness || harnessName}` : harnessName);
      const displayName = row.display_name || (baseModel ? `${baseModel} · ${harnessName}` : harnessName);
      const mu = numOrNull(row.mu) ?? 25.0;
      const sigma = numOrNull(row.sigma) ?? 8.333;
      const elo = numOrNull(row.elo ?? row.ffa_elo) ?? (1500 + (mu - 25.0) * 40);
      const conservative = numOrNull(row.conservative_rating) ?? (mu - 3 * sigma);
      const matchesPlayed = numOrNull(row.matches_played ?? row.matches ?? row.games_played) ?? 0;
      const wins = numOrNull(row.wins) ?? 0;
      const winRate = numOrNull(row.win_rate ?? row.ffa_win_rate) ?? (matchesPlayed > 0 ? wins / matchesPlayed : 0);
      const normScore = numOrNull(row.normalized_score) ?? Math.min(100, Math.max(0, Math.round((elo - 1200) / 8 * 10) / 10));
      const violationRate = numOrNull(row.violation_rate ?? row.error_rate) ?? 0;
      const avgLatency = numOrNull(row.avg_latency_ms ?? row.latency_ms);
      const avgTokens = numOrNull(row.avg_tokens_per_match ?? row.avg_tokens);
      const hasTokenTelemetry = row.has_token_telemetry !== undefined ? Boolean(row.has_token_telemetry) : (avgTokens !== null && avgTokens > 0);
      const costPerMatch = hasTokenTelemetry ? (numOrNull(row.estimated_cost_usd_per_match ?? row.estimated_cost_usd) ?? 0) : null;

      return {
        rank: numOrNull(row.rank) ?? (idx + 1),
        model_id: id,
        display_name: displayName,
        harness: harnessName,
        base_model: baseModel,
        elo,
        mu,
        sigma,
        conservative_rating: conservative,
        normalized_score: normScore,
        matches_played: matchesPlayed,
        wins,
        win_rate: winRate,
        ffa_win_rate: numOrNull(row.ffa_win_rate),
        duel_win_rate: numOrNull(row.duel_win_rate),
        self_kills: numOrNull(row.self_kills),
        violation_rate: violationRate,
        avg_tokens_per_match: hasTokenTelemetry ? avgTokens : null,
        has_token_telemetry: hasTokenTelemetry,
        avg_latency_ms: avgLatency,
        estimated_cost_usd: costPerMatch,
        pareto_optimal: Boolean(row.pareto_optimal),
        game_id: row.game_id || 'tank_code_policy',
        match_id: row.match_id || null,
        trace_path: row.trace_path || 'traces/2026-12_botstudio_harness_tank_150matches_real.jsonl',
        notes: row.notes || ''
      };
    });

    const summary = raw.summary && typeof raw.summary === 'object' ? raw.summary : {};
    const ratingEngineObj = raw.rating_engine && typeof raw.rating_engine === 'object' ? raw.rating_engine : null;
    const engineLabel = ratingEngineObj
      ? `OpenSkill Plackett-Luce (${ratingEngineObj.backend || ratingEngineObj.algorithm || 'TrueSkill'})`
      : (typeof raw.scoring_engine === 'string' ? raw.scoring_engine : 'OpenSkill Plackett-Luce');

    const meta = {
      schema_version: raw.schema_version || raw.leaderboard_schema_version || '1.0',
      generated_at: raw.generated_at || raw.timestamp || '',
      scoring_engine: engineLabel,
      total_matches: numOrNull(summary.total_matches ?? raw.total_matches) ?? matches.length,
      cross_model_matches: numOrNull(summary.cross_model_matches) ?? matches.filter((m) => m.track === 'cross-model').length,
      cross_harness_underlying_games: numOrNull(summary.cross_harness_underlying_games) ?? 0,
      total_traces: numOrNull(raw.total_traces ?? raw.trace_files_parsed) ?? new Set(matches.map((m) => m.trace_path).filter(Boolean)).size,
      suite_game_count: numOrNull(summary.total_core_games) ?? allGames.length,
      games_with_live_data: numOrNull(summary.games_with_live_data) ?? allGames.filter((g) => crossModel.some((m) => m.game_scores[g.id])).length,
      covered_dimensions: numOrNull(summary.dimensions_covered) ?? dimensions.filter((d) => crossModel.some((m) => m.dimension_scores[d.id] && m.dimension_scores[d.id].has_data)).length,
      default_radar_models: Array.isArray(raw.default_radar_models) ? raw.default_radar_models.slice(0, 4) : []
    };

    return {
      meta,
      dimensions,
      games: allGames,
      crossModel,
      crossHarness,
      crossHarnessByModel: Array.isArray(raw.cross_harness_by_model) ? raw.cross_harness_by_model : [],
      matches,
      matchesById
    };
  }

  function pickDefaultSelectedModels(crossModel, preferred) {
    if (!crossModel || !crossModel.length) return [];
    const validIds = new Set(crossModel.map((m) => m.model_id));
    if (Array.isArray(preferred) && preferred.length) {
      const fromPreferred = preferred.filter((id) => validIds.has(id)).slice(0, 4);
      if (fromPreferred.length) return fromPreferred;
    }
    // Prefer top models that also have good dimension coverage, up to 4
    const scored = crossModel.map((m, idx) => {
      const covered = Object.values(m.dimension_scores || {}).filter((d) => d && d.has_data).length;
      return { id: m.model_id, covered, idx, elo: m.elo };
    });
    scored.sort((a, b) => {
      if ((b.covered >= 3 ? 1 : 0) !== (a.covered >= 3 ? 1 : 0)) return (b.covered >= 3 ? 1 : 0) - (a.covered >= 3 ? 1 : 0);
      if (b.covered !== a.covered && (a.covered <= 1 || b.covered <= 1)) return b.covered - a.covered;
      return b.elo - a.elo;
    });
    return scored.slice(0, Math.min(4, scored.length)).map((x) => x.id);
  }

  // ---------------------------------------------------------------------------
  // 5. Pareto Frontier Math (Minimize X, Maximize Y)
  // ---------------------------------------------------------------------------
  function computeParetoFrontier(points) {
    // points: [{ id, x, y, ... }]
    // A point is Pareto optimal if no other point has (o.x <= p.x && o.y >= p.y) with at least one strict inequality.
    const valid = points.filter((p) => isFiniteNum(p.x) && isFiniteNum(p.y));
    const optimalIds = new Set();
    valid.forEach((p) => {
      const dominated = valid.some((o) =>
        o.id !== p.id &&
        o.x <= p.x + 1e-12 &&
        o.y >= p.y - 1e-12 &&
        (o.x < p.x - 1e-12 || o.y > p.y + 1e-12)
      );
      if (!dominated) optimalIds.add(p.id);
    });
    const frontierLine = valid
      .filter((p) => optimalIds.has(p.id))
      .sort((a, b) => a.x - b.x || b.y - a.y);
    return { optimalIds, frontierLine };
  }

  // ---------------------------------------------------------------------------
  // 6. Scoped Clean Stylesheet (ZERO dark/military green, ZERO nested borders,
  //    ZERO decorative shadows/gradients, >=44px mobile touch targets)
  // ---------------------------------------------------------------------------
  function injectStyles() {
    if (document.getElementById('motionarena-leaderboard-styles')) return;
    const style = document.createElement('style');
    style.id = 'motionarena-leaderboard-styles';
    style.textContent = `
      #viewLeaderboard,
      #lbInspectorDrawer {
        --lb-bg: #0a0a0c;
        --lb-surface: #121318;
        --lb-surface-2: #181a22;
        --lb-surface-3: #212430;
        --lb-selected: #262c3d;
        --lb-divider: rgba(255, 255, 255, 0.09);
        --lb-text: #f4f4f5;
        --lb-text-2: #c2c7d4;
        --lb-muted: #939aa9;
        --lb-cobalt: #60a5fa;
        --lb-cobalt-bg: rgba(96, 165, 250, 0.14);
        --lb-amber: #fbbf24;
        --lb-amber-bg: rgba(251, 191, 36, 0.15);
        --lb-violet: #a78bfa;
        --lb-violet-bg: rgba(167, 139, 250, 0.15);
        --lb-rose: #fb7185;
        --lb-rose-bg: rgba(251, 113, 133, 0.15);
        --lb-cyan: #38bdf8;
        --lb-cyan-bg: rgba(56, 189, 248, 0.14);
        --lb-cta-bg: #f4f4f5;
        --lb-cta-ink: #09090b;
        color: var(--lb-text);
        font-variant-numeric: tabular-nums;
      }

      #viewLeaderboard *,
      #lbInspectorDrawer * {
        box-sizing: border-box;
      }

      #viewLeaderboard .lb-num,
      #lbInspectorDrawer .lb-num {
        font-variant-numeric: tabular-nums;
        font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      }

      /* Focus rings (WCAG 2.1 AA >= 3:1) */
      #tabBtnLeaderboard:focus-visible,
      #viewLeaderboard button:focus-visible,
      #viewLeaderboard [tabindex]:focus-visible,
      #viewLeaderboard a:focus-visible,
      #lbInspectorDrawer button:focus-visible,
      #lbInspectorDrawer [tabindex]:focus-visible,
      #lbInspectorDrawer a:focus-visible {
        outline: 2px solid #60a5fa !important;
        outline-offset: 2px !important;
      }

      /* Root vertical rhythm */
      #viewLeaderboard {
        display: block;
        width: 100%;
        max-width: 100%;
        padding: 4px 0 36px;
      }
      #viewLeaderboard.hidden {
        display: none;
      }

      .lb-stack {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      /* Flat tonal panel (zero 4-side borders, zero drop-shadow, zero gradient) */
      .lb-panel {
        background: var(--lb-surface);
        border-radius: 12px;
        border: 0;
        box-shadow: none;
        padding: 16px 18px;
        max-width: 100%;
      }

      .lb-panel-head {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        padding-bottom: 12px;
        border-bottom: 1px solid var(--lb-divider);
        margin-bottom: 14px;
      }

      .lb-panel-title {
        font-size: 15px;
        font-weight: 800;
        color: var(--lb-text);
        letter-spacing: -0.01em;
        margin: 0;
        line-height: 1.3;
      }

      .lb-panel-sub {
        font-size: 12px;
        color: var(--lb-muted);
        margin: 3px 0 0;
        line-height: 1.45;
      }

      /* Top Hero Bar */
      .lb-hero {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 14px 18px;
        background: var(--lb-surface);
        border-radius: 12px;
        border-bottom: 1px solid var(--lb-divider);
      }

      .lb-hero-title {
        font-size: 19px;
        font-weight: 900;
        letter-spacing: -0.02em;
        color: var(--lb-text);
        margin: 0;
        line-height: 1.25;
      }

      .lb-hero-meta {
        font-size: 12px;
        color: var(--lb-muted);
        margin-top: 4px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
      }

      .lb-meta-tag {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 8px;
        border-radius: 6px;
        background: var(--lb-surface-2);
        color: var(--lb-text-2);
        font-size: 11px;
        font-weight: 600;
      }

      /* Frameless control bars (border: 0, box-shadow: none) */
      .lb-control-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        max-width: 100%;
      }

      .lb-segmented {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px;
        padding: 4px;
        border-radius: 8px;
        background: var(--lb-surface-2);
        max-width: 100%;
      }

      .lb-btn {
        appearance: none;
        border: 0;
        box-shadow: none;
        background: var(--lb-surface-2);
        color: var(--lb-text-2);
        font-size: 12px;
        font-weight: 600;
        line-height: 1.25;
        padding: 7px 12px;
        border-radius: 7px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        text-decoration: none;
        transition: background-color 140ms ease, color 140ms ease;
      }

      .lb-btn:hover {
        background: var(--lb-surface-3);
        color: var(--lb-text);
      }

      .lb-btn:active {
        transform: none;
        filter: none;
      }

      .lb-btn-primary {
        background: var(--lb-cta-bg);
        color: var(--lb-cta-ink);
        font-weight: 800;
      }

      .lb-btn-primary:hover {
        background: #ffffff;
        color: #09090b;
      }

      .lb-seg-btn {
        appearance: none;
        border: 0;
        box-shadow: none;
        background: transparent;
        color: var(--lb-muted);
        font-size: 12px;
        font-weight: 600;
        line-height: 1.25;
        padding: 6px 11px;
        border-radius: 6px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        transition: background-color 140ms ease, color 140ms ease;
      }

      .lb-seg-btn:hover {
        background: var(--lb-surface-3);
        color: var(--lb-text);
      }

      .lb-seg-btn[aria-pressed="true"],
      .lb-seg-btn.is-active {
        background: var(--lb-cta-bg);
        color: var(--lb-cta-ink);
        font-weight: 800;
      }

      .lb-chip {
        appearance: none;
        border: 0;
        box-shadow: none;
        background: var(--lb-surface-2);
        color: var(--lb-text-2);
        font-size: 12px;
        font-weight: 600;
        line-height: 1.25;
        padding: 6px 11px;
        border-radius: 7px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        transition: background-color 140ms ease, color 140ms ease;
      }

      .lb-chip:hover {
        background: var(--lb-surface-3);
        color: var(--lb-text);
      }

      .lb-chip[aria-pressed="true"],
      .lb-chip.is-active {
        background: var(--lb-cobalt-bg);
        color: #dbeafe;
        border-bottom: 2px solid var(--lb-cobalt);
      }

      /* 4-KPI Strip (4 cols desktop, 2x2 mobile/tablet -> ZERO orphan rows) */
      .lb-kpi-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
        align-items: start;
      }

      .lb-kpi-card {
        background: var(--lb-surface);
        border-radius: 10px;
        border: 0;
        box-shadow: none;
        padding: 12px 14px;
        min-width: 0;
      }

      .lb-kpi-label {
        font-size: 11px;
        font-weight: 600;
        color: var(--lb-muted);
        line-height: 1.3;
      }

      .lb-kpi-value {
        font-size: 20px;
        font-weight: 900;
        color: var(--lb-text);
        margin-top: 4px;
        line-height: 1.2;
        overflow-wrap: anywhere;
      }

      .lb-kpi-sub {
        font-size: 11px;
        color: var(--lb-text-2);
        margin-top: 4px;
        line-height: 1.35;
      }

      /* Tables */
      .lb-table-scroll {
        width: 100%;
        max-width: 100%;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
      }

      .lb-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12.5px;
        text-align: left;
      }

      .lb-table thead th {
        background: var(--lb-surface-2);
        color: var(--lb-muted);
        font-weight: 700;
        font-size: 11.5px;
        padding: 0;
        border-bottom: 1px solid var(--lb-divider);
        white-space: nowrap;
        vertical-align: middle;
      }

      .lb-sort-btn {
        appearance: none;
        border: 0;
        box-shadow: none;
        background: transparent;
        color: inherit;
        font: inherit;
        font-weight: 700;
        padding: 10px 10px;
        width: 100%;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        text-align: left;
      }

      .lb-sort-btn.is-right {
        justify-content: flex-end;
        text-align: right;
      }

      .lb-sort-btn:hover {
        color: var(--lb-text);
        background: var(--lb-surface-3);
      }

      .lb-sort-btn.is-sorted {
        color: var(--lb-cobalt);
      }

      .lb-table tbody tr {
        border-bottom: 1px solid var(--lb-divider);
        transition: background-color 120ms ease;
      }

      .lb-table tbody tr:hover {
        background: rgba(255, 255, 255, 0.035);
      }

      .lb-table tbody tr.is-pinned {
        background: rgba(96, 165, 250, 0.06);
      }

      .lb-table tbody td {
        padding: 10px 10px;
        vertical-align: middle;
        white-space: nowrap;
      }

      .lb-td-right {
        text-align: right;
      }

      .lb-td-center {
        text-align: center;
      }

      /* Custom frameless radar checkbox button */
      .lb-check-btn {
        appearance: none;
        border: 0;
        box-shadow: none;
        width: 28px;
        height: 28px;
        border-radius: 6px;
        background: var(--lb-surface-2);
        color: var(--lb-muted);
        font-size: 13px;
        font-weight: 800;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: background-color 120ms ease, color 120ms ease;
      }

      .lb-check-btn:hover {
        background: var(--lb-surface-3);
        color: var(--lb-text);
      }

      .lb-check-btn[aria-checked="true"] {
        background: var(--lb-cobalt-bg);
        color: #dbeafe;
      }

      .lb-model-btn {
        appearance: none;
        border: 0;
        box-shadow: none;
        background: transparent;
        color: var(--lb-text);
        font-size: 13px;
        font-weight: 700;
        padding: 4px 6px;
        margin: -4px -6px;
        border-radius: 6px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        text-align: left;
      }

      .lb-model-btn:hover {
        background: var(--lb-surface-3);
        color: #ffffff;
      }

      .lb-dot {
        width: 9px;
        height: 9px;
        border-radius: 9999px;
        flex-shrink: 0;
        display: inline-block;
      }

      .lb-badge {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 2px 7px;
        border-radius: 5px;
        font-size: 10.5px;
        font-weight: 700;
        line-height: 1.3;
        white-space: nowrap;
      }

      .lb-badge-amber { background: var(--lb-amber-bg); color: #fde68a; }
      .lb-badge-cobalt { background: var(--lb-cobalt-bg); color: #bfdbfe; }
      .lb-badge-violet { background: var(--lb-violet-bg); color: #ddd6fe; }
      .lb-badge-rose { background: var(--lb-rose-bg); color: #fecdd3; }
      .lb-badge-cyan { background: var(--lb-cyan-bg); color: #bae6fd; }
      .lb-badge-neutral { background: var(--lb-surface-2); color: var(--lb-text-2); }

      .lb-subtext {
        display: block;
        font-size: 10.5px;
        color: var(--lb-muted);
        margin-top: 2px;
      }

      .lb-bar-track {
        width: 68px;
        height: 5px;
        border-radius: 9999px;
        background: var(--lb-surface-3);
        display: inline-block;
        vertical-align: middle;
        margin-left: 7px;
        overflow: hidden;
      }

      .lb-bar-fill {
        height: 100%;
        border-radius: 9999px;
        background: var(--lb-cobalt);
        display: block;
      }

      /* 2-Column Analytical Charts Row (Radar + Pareto -> 2 items = 0 orphans) */
      .lb-charts-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 16px;
        align-items: start;
      }

      .lb-chart-readout {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 12px;
        border-radius: 8px;
        background: var(--lb-surface-2);
        font-size: 12px;
        color: var(--lb-text-2);
        margin-bottom: 10px;
        min-height: 36px;
      }

      .lb-chart-stage {
        position: relative;
        width: 100%;
        max-width: 100%;
      }

      .lb-chart-svg {
        display: block;
        width: 100%;
        max-width: 100%;
        height: auto;
        overflow: visible;
        user-select: none;
      }

      .lb-legend-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        margin-top: 10px;
      }

      .lb-legend-btn {
        appearance: none;
        border: 0;
        box-shadow: none;
        background: var(--lb-surface-2);
        color: var(--lb-text-2);
        font-size: 11.5px;
        font-weight: 600;
        padding: 5px 9px;
        border-radius: 6px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .lb-legend-btn:hover,
      .lb-legend-btn.is-spotlight {
        background: var(--lb-selected);
        color: var(--lb-text);
      }

      .lb-tooltip {
        position: absolute;
        pointer-events: none;
        z-index: 20;
        background: #1a1d27;
        color: var(--lb-text);
        border-left: 3px solid var(--lb-cobalt);
        border-radius: 8px;
        padding: 8px 10px;
        font-size: 11.5px;
        line-height: 1.45;
        max-width: 240px;
        display: none;
      }

      .lb-tooltip.is-visible {
        display: block;
      }

      /* Panel 4: Matrix cells */
      .lb-matrix-th {
        min-width: 98px;
        padding: 8px 8px !important;
        text-align: center !important;
        vertical-align: bottom !important;
      }

      .lb-matrix-game-name {
        display: block;
        color: var(--lb-text);
        font-size: 11.5px;
        font-weight: 700;
        white-space: normal;
        line-height: 1.25;
        margin-top: 3px;
      }

      .lb-matrix-cell-btn {
        appearance: none;
        border: 0;
        box-shadow: none;
        width: 100%;
        min-width: 78px;
        padding: 7px 6px;
        border-radius: 7px;
        background: var(--lb-surface-2);
        color: var(--lb-text);
        cursor: pointer;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        transition: background-color 120ms ease;
      }

      .lb-matrix-cell-btn:hover {
        background: var(--lb-selected);
      }

      .lb-matrix-cell-btn.is-rank1 {
        background: rgba(251, 191, 36, 0.16);
      }

      .lb-matrix-cell-btn.is-rank1:hover {
        background: rgba(251, 191, 36, 0.25);
      }

      .lb-matrix-cell-btn.is-rank2 {
        background: rgba(96, 165, 250, 0.15);
      }

      .lb-matrix-cell-btn.is-rank2:hover {
        background: rgba(96, 165, 250, 0.24);
      }

      .lb-matrix-cell-btn.is-rank3 {
        background: rgba(167, 139, 250, 0.13);
      }

      .lb-matrix-empty {
        color: var(--lb-muted);
        font-size: 12px;
        text-align: center;
        display: block;
        padding: 6px 4px;
      }

      .lb-sticky-col {
        position: sticky;
        left: 0;
        z-index: 2;
        background: var(--lb-surface);
      }

      .lb-table thead th.lb-sticky-col {
        z-index: 3;
        background: var(--lb-surface-2);
      }

      .lb-table tbody tr:hover td.lb-sticky-col {
        background: #191b22;
      }

      /* Non-Modal Right-Side Inspector Drawer (Zero background lock) */
      #lbInspectorDrawer {
        position: fixed;
        top: 0;
        right: 0;
        bottom: 0;
        width: min(540px, 100vw);
        z-index: 60;
        background: #101217;
        border-left: 1px solid rgba(255, 255, 255, 0.14);
        display: flex;
        flex-direction: column;
        transform: translateX(0);
        transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
      }

      #lbInspectorDrawer[hidden] {
        display: none;
      }

      .lb-drawer-head {
        padding: 14px 16px;
        border-bottom: 1px solid var(--lb-divider);
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
        background: #141720;
        flex-shrink: 0;
      }

      .lb-drawer-body {
        flex: 1;
        overflow-y: auto;
        padding: 14px 16px 24px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .lb-drawer-meta-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      .lb-meta-cell {
        background: var(--lb-surface-2);
        border-radius: 8px;
        padding: 8px 10px;
        min-width: 0;
      }

      .lb-meta-k {
        font-size: 10.5px;
        color: var(--lb-muted);
      }

      .lb-meta-v {
        font-size: 12.5px;
        font-weight: 700;
        color: var(--lb-text);
        margin-top: 2px;
        overflow-wrap: anywhere;
      }

      .lb-turn-card {
        background: var(--lb-surface-2);
        border-radius: 9px;
        padding: 10px 12px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .lb-os-bubble {
        background: rgba(167, 139, 250, 0.11);
        border-left: 3px solid var(--lb-violet);
        border-radius: 0 7px 7px 0;
        padding: 8px 10px;
        font-size: 12px;
        line-height: 1.5;
        color: #ede9fe;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }

      .lb-speech-bubble {
        background: rgba(96, 165, 250, 0.1);
        border-left: 3px solid var(--lb-cobalt);
        border-radius: 0 7px 7px 0;
        padding: 7px 10px;
        font-size: 12px;
        line-height: 1.45;
        color: #e0f2fe;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }

      .lb-notice {
        padding: 8px 12px;
        border-radius: 8px;
        background: var(--lb-amber-bg);
        color: #fde68a;
        font-size: 12px;
        font-weight: 600;
      }

      .lb-empty-state {
        padding: 28px 18px;
        text-align: center;
        background: var(--lb-surface-2);
        border-radius: 10px;
        color: var(--lb-text-2);
        font-size: 13px;
        line-height: 1.6;
      }

      /* Responsive Breakpoints */
      @media (max-width: 1024px) {
        .lb-charts-grid {
          grid-template-columns: 1fr;
        }
        .lb-kpi-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }

      @media (max-width: 640px) {
        .lb-panel {
          padding: 12px 12px;
        }
        .lb-hero {
          padding: 12px;
        }
        .lb-hero-title {
          font-size: 16px;
        }
        .lb-drawer-meta-grid {
          grid-template-columns: 1fr;
        }
      }

      .lb-select {
        appearance: none;
        border: 0;
        box-shadow: none;
        background: var(--lb-surface-2);
        color: var(--lb-text);
        font-size: 12px;
        font-weight: 600;
        padding: 6px 26px 6px 10px;
        border-radius: 7px;
        cursor: pointer;
        max-width: 100%;
      }

      /* Mobile touch target enforcement (>= 44px on <= 480px) */
      @media (max-width: 480px) {
        #tabBtnLeaderboard,
        #viewLeaderboard .lb-btn,
        #viewLeaderboard .lb-seg-btn,
        #viewLeaderboard .lb-chip,
        #viewLeaderboard .lb-check-btn,
        #viewLeaderboard .lb-sort-btn,
        #viewLeaderboard .lb-legend-btn,
        #viewLeaderboard .lb-matrix-cell-btn,
        #viewLeaderboard .lb-model-btn,
        #lbInspectorDrawer button {
          min-height: 44px;
          min-width: 44px;
        }
        #viewLeaderboard .lb-kpi-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }
        #viewLeaderboard .lb-kpi-value {
          font-size: 17px;
        }
      }

      /* Reduced Motion */
      @media (prefers-reduced-motion: reduce) {
        #viewLeaderboard *,
        #lbInspectorDrawer,
        #lbInspectorDrawer * {
          transition: none !important;
          animation: none !important;
        }
      }

      /* Forced Colors / High Contrast Mode */
      @media (forced-colors: active) {
        .lb-panel,
        .lb-kpi-card,
        #lbInspectorDrawer,
        .lb-btn,
        .lb-seg-btn,
        .lb-chip,
        .lb-matrix-cell-btn {
          border: 1px solid CanvasText !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  // ---------------------------------------------------------------------------
  // 7. Data Loading (HTTP fetch + file:// window fallback, zero blank screen)
  // ---------------------------------------------------------------------------
  function applyRawPayload(raw, sourceLabel) {
    const normalized = normalizeData(raw);
    if (!normalized) return false;
    lbState.raw = raw;
    lbState.normalized = normalized;
    lbState.sourceLabel = sourceLabel;
    lbState.error = null;

    // Preserve valid selected models or pick default_radar_models / top 4
    const validIds = new Set(normalized.crossModel.map((m) => m.model_id));
    const kept = lbState.selectedModels.filter((id) => validIds.has(id));
    lbState.selectedModels = kept.length ? kept : pickDefaultSelectedModels(normalized.crossModel, normalized.meta.default_radar_models);
    return true;
  }

  async function loadLeaderboardData(forceFetch) {
    lbState.loading = true;
    // 1. Instant zero-blank fallback from embedded script (works under file:// AND http://)
    if (window.MOTION_ARENA_LEADERBOARD_DATA && (!lbState.normalized || !forceFetch)) {
      const isFile = window.location.protocol === 'file:';
      applyRawPayload(
        window.MOTION_ARENA_LEADERBOARD_DATA,
        isFile ? '离线快照 (benchmark/leaderboard_data.js · file://)' : '内置快照 (benchmark/leaderboard_data.js)'
      );
      renderLeaderboardView();
    }

    // 2. Live HTTP fetch of benchmark/leaderboard.json
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      try {
        const res = await fetch(`benchmark/leaderboard.json?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          lbState.liveFetched = true;
          if (applyRawPayload(json, '实时数据 (benchmark/leaderboard.json)')) {
            lbState.loading = false;
            renderLeaderboardView();
            return true;
          }
        }
      } catch (_) {
        // Keep embedded snapshot if available
      }
    }

    lbState.loading = false;
    if (!lbState.normalized) {
      lbState.error = '尚未检测到 benchmark/leaderboard.json 或 window.MOTION_ARENA_LEADERBOARD_DATA。请运行 python3 benchmark/openskill_scorer.py 生成最新榜单数据。';
    }
    renderLeaderboardView();
    return Boolean(lbState.normalized);
  }

  // ---------------------------------------------------------------------------
  // 8. Jump-to-MotionArena Game Integration
  // ---------------------------------------------------------------------------
  function resolveNativeGameIndex(arenaGameId, arenaModeId, gameId, gameNameZh) {
    if (typeof NATIVE_GAMES === 'undefined' || !Array.isArray(NATIVE_GAMES)) return -1;
    const candidates = [];
    if (arenaGameId) candidates.push(String(arenaGameId));
    if (arenaModeId) candidates.push(String(arenaModeId));
    if (gameId) candidates.push(String(gameId));
    if (arenaModeId && MODE_ALIASES[arenaModeId]) candidates.push(...MODE_ALIASES[arenaModeId]);
    if (gameId && MODE_ALIASES[gameId]) candidates.push(...MODE_ALIASES[gameId]);

    // Follow benchmark_suite.v1.json arena_jump_resolution_order:
    // 1. g.id === arena_game_id, 2. g.cfg.mode === arena_mode_id, 3. g.cfg.botstudioGameId, 4. g.cfg.h5Id
    for (const key of candidates) {
      const low = key.toLowerCase();
      let idx = NATIVE_GAMES.findIndex((g) => g && (String(g.id || '').toLowerCase() === low || String(g.num || '').toLowerCase() === low));
      if (idx >= 0) return idx;
      idx = NATIVE_GAMES.findIndex((g) => g && g.cfg && String(g.cfg.mode || '').toLowerCase() === low);
      if (idx >= 0) return idx;
      idx = NATIVE_GAMES.findIndex((g) => g && g.cfg && String(g.cfg.botstudioGameId || '').toLowerCase() === low);
      if (idx >= 0) return idx;
      idx = NATIVE_GAMES.findIndex((g) => g && g.cfg && String(g.cfg.h5Id || '').toLowerCase() === low);
      if (idx >= 0) return idx;
      idx = NATIVE_GAMES.findIndex((g) => g && g.cfg && String(g.cfg.variant || '').toLowerCase() === low);
      if (idx >= 0) return idx;
    }

    // Specific semantic fallbacks
    const combined = `${arenaModeId || ''} ${gameId || ''} ${gameNameZh || ''}`.toLowerCase();
    if (combined.includes('doudizhu') || combined.includes('斗地主')) {
      const i = NATIVE_GAMES.findIndex((g) => g && ((g.cfg && g.cfg.variant === 'doudizhu') || (g.title && g.title.includes('斗地主'))));
      if (i >= 0) return i;
    }
    if (combined.includes('holdem') || combined.includes('德州')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.engine === 'poker' && g.cfg && g.cfg.variant === 'holdem');
      if (i >= 0) return i;
    }
    if (combined.includes('werewolf_space') || combined.includes('太空狼人杀')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.engine === 'social' && g.title && g.title.includes('太空狼人杀'));
      if (i >= 0) return i;
    }
    if (combined.includes('werewolf') || combined.includes('狼人杀')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.engine === 'social' && g.title && g.title.includes('暗月狼人杀'));
      if (i >= 0) return i;
    }
    if (combined.includes('blizzard') || combined.includes('暴风雪') || combined.includes('篝火')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.cfg && g.cfg.mode === 'blizzard');
      if (i >= 0) return i;
    }
    if (combined.includes('white_elephant') || combined.includes('圣诞') || combined.includes('偷礼')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.cfg && g.cfg.mode === 'xmas_white_elephant');
      if (i >= 0) return i;
    }
    if (combined.includes('gametheory') || combined.includes('囚徒') || combined.includes('ipd')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.cfg && g.cfg.mode === 'ipd');
      if (i >= 0) return i;
    }
    if (combined.includes('h5') || combined.includes('街机') || combined.includes('2048')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.cfg && g.cfg.mode === 'h5_external');
      if (i >= 0) return i;
    }
    if (combined.includes('tank') || combined.includes('坦克')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.engine === 'tank');
      if (i >= 0) return i;
    }
    return 0;
  }

  function jumpToMotionArenaGame(match) {
    closeInspectorDrawer(false);

    const arenaGameId = match ? match.arena_game_id : null;
    const modeId = match ? match.arena_mode_id : '';
    const gameId = match ? match.game_id : '';
    const gameZh = match ? match.game_name_zh : '';

    // Switch tab to arena cleanly
    if (typeof window.switchTab === 'function') {
      window.switchTab('arena');
    }

    // Special addon entry for Xmas White Elephant
    if (
      (modeId === 'xmas_white_elephant' || gameId === 'xmas_white_elephant') &&
      window.MotionArena &&
      typeof window.MotionArena.openXmasWhiteElephant === 'function'
    ) {
      window.MotionArena.openXmasWhiteElephant();
      if (typeof window.showToast === 'function') {
        window.showToast(`▶ 已切入 MotionArena 实机重演：${gameZh || '圣诞偷礼盲盒大战'}`);
      }
      return { ok: true, mode: 'xmas_white_elephant' };
    }

    const idx = resolveNativeGameIndex(arenaGameId, modeId, gameId, gameZh);
    if (idx >= 0) {
      if (typeof window.selectGameFromMatrix === 'function') {
        window.selectGameFromMatrix(idx, true);
      } else if (typeof state !== 'undefined') {
        state.gameIdx = idx;
        if (typeof window.stopLoop === 'function') window.stopLoop();
        if (typeof window.resetMatch === 'function') window.resetMatch(false);
        if (typeof window.startLoop === 'function') window.startLoop();
      }
      const chosen = (typeof NATIVE_GAMES !== 'undefined' && NATIVE_GAMES[idx]) ? NATIVE_GAMES[idx] : null;
      if (typeof window.showToast === 'function') {
        window.showToast(`▶ 已切入 MotionArena 实机重演：${chosen ? chosen.title : (gameZh || gameId)}`);
      }
      return { ok: true, gameIdx: idx, title: chosen ? chosen.title : gameZh };
    }
    return { ok: false };
  }

  // ---------------------------------------------------------------------------
  // 9. Panel 1 · Table Sorting & Filtering Logic
  // ---------------------------------------------------------------------------
  function getActiveTableRows() {
    const data = lbState.normalized;
    if (!data) return [];

    if (lbState.track === 'cross-harness') {
      const rows = data.crossHarness.map((r) => Object.assign({}, r, { active_score: r.normalized_score }));
      return sortTableRows(rows);
    }

    const dim = lbState.dimensionFilter;
    const rows = data.crossModel.map((m) => {
      const ds = dim !== 'all' ? (m.dimension_scores[dim] || { score: null, match_count: 0, has_data: false }) : null;
      return Object.assign({}, m, {
        active_score: dim === 'all' ? m.normalized_score : (ds && ds.has_data ? ds.score : null),
        active_dim_matches: dim === 'all' ? m.matches_played : (ds ? ds.match_count : 0),
        active_dim_has_data: dim === 'all' ? true : Boolean(ds && ds.has_data)
      });
    });

    return sortTableRows(rows);
  }

  function sortTableRows(rows) {
    const key = lbState.sortKey;
    const dir = lbState.sortDir === 'asc' ? 1 : -1;
    const copy = rows.slice();

    copy.sort((a, b) => {
      // When filtering by a single dimension, always push models without data in that dimension to the bottom
      if (lbState.track === 'cross-model' && lbState.dimensionFilter !== 'all') {
        if (a.active_dim_has_data !== b.active_dim_has_data) {
          return a.active_dim_has_data ? -1 : 1;
        }
      }

      if (key === 'name') {
        return a.display_name.localeCompare(b.display_name, 'zh-CN') * dir;
      }

      let va;
      let vb;
      if (key === 'normalized_score') {
        va = a.active_score;
        vb = b.active_score;
      } else {
        va = a[key];
        vb = b[key];
      }

      const na = numOrNull(va);
      const nb = numOrNull(vb);
      if (na === null && nb === null) return 0;
      if (na === null) return 1;
      if (nb === null) return -1;
      if (na !== nb) return (na - nb) * dir;
      return (b.elo || 0) - (a.elo || 0);
    });
    return copy;
  }

  function toggleSort(key) {
    if (lbState.sortKey === key) {
      lbState.sortDir = lbState.sortDir === 'desc' ? 'asc' : 'desc';
    } else {
      lbState.sortKey = key;
      // Lower is better for rank, violation_rate, avg_latency_ms, estimated_cost_usd
      const ascDefaults = new Set(['rank', 'name', 'violation_rate', 'avg_latency_ms', 'estimated_cost_usd']);
      lbState.sortDir = ascDefaults.has(key) ? 'asc' : 'desc';
    }
    renderPanel1Table();
  }

  function toggleModelRadarSelection(modelId) {
    const idx = lbState.selectedModels.indexOf(modelId);
    lbState.selectionNotice = '';
    if (idx >= 0) {
      if (lbState.selectedModels.length <= 1) {
        lbState.selectionNotice = '至少保留 1 个模型用于 6 维雷达图展示。';
      } else {
        lbState.selectedModels.splice(idx, 1);
      }
    } else {
      if (lbState.selectedModels.length >= 4) {
        lbState.selectionNotice = '雷达图最多同时对比 4 个模型，请先取消勾选 1 个已选模型。';
      } else {
        lbState.selectedModels.push(modelId);
      }
    }
    renderPanel1Table();
    renderPanel2Radar();
  }

  // ---------------------------------------------------------------------------
  // 10. Panel 2 · Interactive 6-Axis Radar SVG (Sync ResizeObserver)
  // ---------------------------------------------------------------------------
  function buildRadarSVG(containerWidth) {
    const data = lbState.normalized;
    if (!data) return '';
    const dims = data.dimensions.slice(0, 6);
    const models = lbState.selectedModels
      .map((id) => data.crossModel.find((m) => m.model_id === id))
      .filter(Boolean);

    const w = Math.max(290, Math.min(560, Math.round(containerWidth || 440)));
    const compact = w < 380;
    const h = compact ? 300 : 336;
    const cx = w / 2;
    const cy = h / 2 + 4;
    const maxR = Math.min(w * (compact ? 0.28 : 0.31), h * 0.34);
    const levels = [25, 50, 75, 100];

    function pt(axisIdx, val0to100) {
      const angle = (-Math.PI / 2) + (axisIdx * 2 * Math.PI) / dims.length;
      const r = (Math.max(0, Math.min(100, val0to100)) / 100) * maxR;
      return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r, angle };
    }

    const parts = [];
    parts.push(`<svg class="lb-chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="6 维认知能力雷达图：${esc(models.map((m) => m.display_name).join(' vs '))}">`);

    // Concentric hex rings
    levels.forEach((lv) => {
      const poly = dims.map((_, i) => {
        const p = pt(i, lv);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }).join(' ');
      parts.push(`<polygon points="${poly}" fill="none" stroke="rgba(255,255,255,${lv === 100 ? '0.16' : '0.08'})" stroke-width="${lv === 100 ? '1.2' : '1'}" />`);
      const tickP = pt(0, lv);
      parts.push(`<text x="${(tickP.x + 4).toFixed(1)}" y="${(tickP.y + 3).toFixed(1)}" fill="#7f8798" font-size="9.5" font-family="JetBrains Mono, monospace">${lv}</text>`);
    });

    // Axis spokes & labels
    dims.forEach((d, i) => {
      const outer = pt(i, 100);
      const isHovered = lbState.radarHoverDim === d.id;
      parts.push(`<line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${outer.x.toFixed(1)}" y2="${outer.y.toFixed(1)}" stroke="${isHovered ? '#60a5fa' : 'rgba(255,255,255,0.12)'}" stroke-width="${isHovered ? '1.8' : '1'}" />`);

      const labelR = maxR + (compact ? 26 : 34);
      const lx = cx + Math.cos(outer.angle) * labelR;
      const ly = cy + Math.sin(outer.angle) * labelR;
      let anchor = 'middle';
      if (Math.cos(outer.angle) > 0.25) anchor = 'start';
      else if (Math.cos(outer.angle) < -0.25) anchor = 'end';

      // Top selected model score on this axis
      const leadModel = (lbState.radarFocusModel && models.find((m) => m.model_id === lbState.radarFocusModel)) || models[0];
      const leadEntry = leadModel && leadModel.dimension_scores[d.id];
      const valText = leadEntry && leadEntry.has_data ? formatDec1(leadEntry.score) : '待测';

      parts.push(`<g class="lb-radar-axis-hit" data-dim="${esc(d.id)}" tabindex="0" role="button" aria-label="${esc(d.nameZh)}：${esc(valText)}" style="cursor:pointer">`);
      parts.push(`<text x="${lx.toFixed(1)}" y="${(ly - 2).toFixed(1)}" text-anchor="${anchor}" fill="${isHovered ? '#ffffff' : '#d4d8e3'}" font-size="${compact ? '10.5' : '11.5'}" font-weight="${isHovered ? '800' : '700'}">${esc(d.shortZh)}</text>`);
      parts.push(`<text x="${lx.toFixed(1)}" y="${(ly + 12).toFixed(1)}" text-anchor="${anchor}" fill="${isHovered ? '#93c5fd' : '#939aa9'}" font-size="10" font-family="JetBrains Mono, monospace">${esc(valText)}</text>`);
      parts.push(`</g>`);
    });

    // Model polygons
    models.forEach((m, mIdx) => {
      const pal = colorForModel(m.model_id, mIdx);
      const dimmed = lbState.radarFocusModel && lbState.radarFocusModel !== m.model_id;
      const pts = dims.map((d, i) => {
        const entry = m.dimension_scores[d.id];
        const v = entry && entry.has_data && isFiniteNum(entry.score) ? entry.score : 0;
        return Object.assign(pt(i, v), { hasData: Boolean(entry && entry.has_data), val: entry ? entry.score : null, dimId: d.id });
      });
      const polyStr = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      parts.push(`<polygon points="${polyStr}" fill="${pal.fill}" fill-opacity="${dimmed ? '0.25' : '1'}" stroke="${pal.stroke}" stroke-opacity="${dimmed ? '0.32' : '0.95'}" stroke-width="${dimmed ? '1.3' : '2.2'}" ${pal.dash ? `stroke-dasharray="${pal.dash}"` : ''} stroke-linejoin="round" />`);

      pts.forEach((p) => {
        const activeAxis = lbState.radarHoverDim === p.dimId;
        const r = activeAxis ? 5 : (p.hasData ? 3.5 : 2.5);
        parts.push(`<circle class="lb-radar-dot" data-dim="${esc(p.dimId)}" data-model="${esc(m.model_id)}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${p.hasData ? pal.stroke : '#181a22'}" stroke="${pal.stroke}" stroke-width="${p.hasData ? '1.5' : '1.2'}" fill-opacity="${dimmed ? '0.35' : '1'}" style="cursor:pointer" />`);
      });
    });

    parts.push(`</svg>`);
    return parts.join('');
  }

  function renderRadarReadout() {
    const el = document.getElementById('lbRadarReadout');
    const data = lbState.normalized;
    if (!el || !data) return;
    const models = lbState.selectedModels
      .map((id) => data.crossModel.find((m) => m.model_id === id))
      .filter(Boolean);

    if (lbState.radarHoverDim) {
      const dim = data.dimensions.find((d) => d.id === lbState.radarHoverDim);
      const items = models.map((m, i) => {
        const pal = colorForModel(m.model_id, i);
        const entry = m.dimension_scores[lbState.radarHoverDim];
        const txt = entry && entry.has_data ? `${formatDec1(entry.score)} (${entry.match_count}局)` : '— 待测';
        return `<span class="inline-flex items-center gap-1"><span class="lb-dot" style="background:${pal.stroke}"></span><strong style="color:#f4f4f5">${esc(m.display_name)}</strong> <span class="lb-num" style="color:${pal.ink}">${esc(txt)}</span></span>`;
      }).join(' ');
      el.innerHTML = `<span style="font-weight:700;color:#f4f4f5">${esc(dim ? dim.nameZh : lbState.radarHoverDim)}</span><span style="display:flex;flex-wrap:wrap;gap:10px">${items}</span>`;
    } else {
      el.innerHTML = `<span>已对比 <strong style="color:#f4f4f5">${models.length}</strong> 个模型 · 悬停或键盘聚焦任意维度轴查看各模型精确数值</span><span class="lb-num" style="color:var(--lb-muted)">刻度 0–100</span>`;
    }
  }

  function renderPanel2Radar() {
    const stage = document.getElementById('lbRadarStage');
    const legend = document.getElementById('lbRadarLegend');
    const data = lbState.normalized;
    if (!stage || !data) return;

    const w = stage.clientWidth || 440;
    lastRadarWidth = w;
    stage.innerHTML = buildRadarSVG(w) + `<div id="lbRadarTooltip" class="lb-tooltip" role="status" aria-live="polite"></div>`;
    renderRadarReadout();

    // Legend
    if (legend) {
      const models = lbState.selectedModels
        .map((id) => data.crossModel.find((m) => m.model_id === id))
        .filter(Boolean);
      legend.innerHTML = models.map((m, i) => {
        const pal = colorForModel(m.model_id, i);
        const active = lbState.radarFocusModel === m.model_id;
        return `<button type="button" class="lb-legend-btn ${active ? 'is-spotlight' : ''}" data-radar-legend="${esc(m.model_id)}" aria-pressed="${active ? 'true' : 'false'}">
          <span class="lb-dot" style="background:${pal.stroke}"></span>
          <span>${esc(m.display_name)}</span>
          <span class="lb-num" style="color:${pal.ink}">${formatDec1(m.normalized_score)}</span>
        </button>`;
      }).join('') + `<button type="button" class="lb-btn" id="lbBtnResetRadarTop4" style="font-size:11px;padding:5px 9px">↺ 重置 Top 4</button>`;

      legend.querySelectorAll('[data-radar-legend]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mid = btn.dataset.radarLegend;
          lbState.radarFocusModel = lbState.radarFocusModel === mid ? null : mid;
          renderPanel2Radar();
        });
      });
      const resetBtn = document.getElementById('lbBtnResetRadarTop4');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          lbState.selectedModels = pickDefaultSelectedModels(data.crossModel, data.meta.default_radar_models);
          lbState.radarFocusModel = null;
          lbState.selectionNotice = '';
          renderPanel1Table();
          renderPanel2Radar();
        });
      }
    }

    // Bind hover & keyboard focus on radar axes/dots (NEVER steal keyboard focus on hover!)
    const showAxisTip = (dimId, clientX, clientY) => {
      lbState.radarHoverDim = dimId;
      renderRadarReadout();
      const tip = document.getElementById('lbRadarTooltip');
      if (!tip) return;
      const dim = data.dimensions.find((d) => d.id === dimId);
      const models = lbState.selectedModels
        .map((id) => data.crossModel.find((m) => m.model_id === id))
        .filter(Boolean);
      tip.innerHTML = `<div style="font-weight:800;margin-bottom:4px;color:#fff">${esc(dim ? dim.nameZh : dimId)}</div>` +
        models.map((m, i) => {
          const pal = colorForModel(m.model_id, i);
          const e = m.dimension_scores[dimId];
          const scoreStr = e && e.has_data ? `${formatDec1(e.score)} 分 · ${e.match_count} 局` : '— 待测';
          return `<div style="display:flex;justify-content:space-between;gap:10px;margin-top:2px">
            <span style="display:inline-flex;align-items:center;gap:5px"><span class="lb-dot" style="background:${pal.stroke}"></span>${esc(m.display_name)}</span>
            <span class="lb-num" style="color:${pal.ink}">${esc(scoreStr)}</span>
          </div>`;
        }).join('');
      tip.classList.add('is-visible');
      const rect = stage.getBoundingClientRect();
      if (clientX != null && clientY != null) {
        const left = Math.max(6, Math.min(rect.width - 230, clientX - rect.left + 12));
        const top = Math.max(6, Math.min(rect.height - 110, clientY - rect.top - 16));
        tip.style.left = `${left}px`;
        tip.style.top = `${top}px`;
      } else {
        tip.style.left = '8px';
        tip.style.top = '8px';
      }
    };

    const clearAxisTip = () => {
      lbState.radarHoverDim = null;
      renderRadarReadout();
      const tip = document.getElementById('lbRadarTooltip');
      if (tip) tip.classList.remove('is-visible');
    };

    stage.querySelectorAll('.lb-radar-axis-hit, .lb-radar-dot').forEach((el) => {
      el.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse' && e.movementX === 0 && e.movementY === 0 && document.activeElement !== document.body) {
          // Still update tooltip without touching focus
        }
        showAxisTip(el.dataset.dim, e.clientX, e.clientY);
      });
      el.addEventListener('pointerleave', clearAxisTip);
      el.addEventListener('focus', () => showAxisTip(el.dataset.dim, null, null));
      el.addEventListener('blur', clearAxisTip);
      el.addEventListener('click', () => {
        lbState.dimensionFilter = lbState.dimensionFilter === el.dataset.dim ? 'all' : el.dataset.dim;
        renderPanel1Controls();
        renderPanel1Table();
      });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          lbState.dimensionFilter = lbState.dimensionFilter === el.dataset.dim ? 'all' : el.dataset.dim;
          renderPanel1Controls();
          renderPanel1Table();
        }
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 11. Panel 3 · Interactive Cost/Token vs Elo/Score Pareto Scatter SVG
  // ---------------------------------------------------------------------------
  function getParetoPoints() {
    const data = lbState.normalized;
    if (!data) return { points: [], omittedNoTelemetry: 0 };
    const source = lbState.track === 'cross-harness' && data.crossHarness.length ? data.crossHarness : data.crossModel;
    let omittedNoTelemetry = 0;
    const points = [];
    source.forEach((m, idx) => {
      const xRaw = lbState.paretoX === 'tokens' ? numOrNull(m.avg_tokens_per_match) : numOrNull(m.estimated_cost_usd);
      if (m.has_token_telemetry === false || xRaw === null || xRaw <= 0) {
        omittedNoTelemetry++;
        return;
      }
      const y = lbState.paretoY === 'score' ? (numOrNull(m.normalized_score) ?? 0) : (numOrNull(m.elo) ?? 1500);
      points.push({
        id: m.model_id,
        name: m.display_name,
        x: xRaw,
        y,
        elo: m.elo,
        score: m.normalized_score,
        cost: m.estimated_cost_usd,
        tokens: m.avg_tokens_per_match,
        matches: m.matches_played,
        pal: colorForModel(m.model_id, idx),
        modelRef: m
      });
    });
    return { points, omittedNoTelemetry };
  }

  function buildParetoSVG(containerWidth) {
    const { points: pts } = getParetoPoints();
    if (!pts.length) {
      return { html: `<div class="lb-empty-state">当前赛道暂无含 Token/成本遥测的散点数据</div>`, meta: null };
    }

    const { optimalIds, frontierLine } = computeParetoFrontier(pts);
    const w = Math.max(290, Math.min(580, Math.round(containerWidth || 440)));
    const compact = w < 380;
    const h = compact ? 316 : 368;
    const padL = compact ? 48 : 56;
    const padR = 22;
    const padT = 28;
    const padB = 42;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    let minX = Math.min(...xs);
    let maxX = Math.max(...xs);
    let minY = Math.min(...ys);
    let maxY = Math.max(...ys);

    if (maxX - minX < 1e-9) { minX = Math.max(0.0001, minX * 0.8); maxX = minX + (lbState.paretoX === 'tokens' ? 1000 : 0.01); }
    if (maxY - minY < 1e-9) { minY = minY - 10; maxY = maxY + 10; }
    // Use logarithmic X scale when dynamic range > 6x so dense low-cost clusters spread cleanly
    const useLogX = minX > 0 && (maxX / minX) > 6;
    const tx = (v) => (useLogX ? Math.log10(Math.max(1e-6, v)) : v);
    let tMinX = tx(minX);
    let tMaxX = tx(maxX);
    const txPad = (tMaxX - tMinX) * 0.14;
    tMinX = useLogX ? (tMinX - txPad * 0.8) : Math.max(0, tMinX - txPad * 0.6);
    tMaxX = tMaxX + txPad * 1.1;

    const yPad = (maxY - minY) * 0.16;
    minY = lbState.paretoY === 'score' ? Math.max(0, minY - yPad) : (minY - yPad);
    maxY = lbState.paretoY === 'score' ? Math.min(100, maxY + yPad) : (maxY + yPad);

    const sx = (v) => padL + ((tx(v) - tMinX) / (tMaxX - tMinX || 1)) * plotW;
    const sy = (v) => padT + plotH - ((v - minY) / (maxY - minY || 1)) * plotH;

    const parts = [];
    const xLabel = lbState.paretoX === 'tokens'
      ? `平均 Token / 局${useLogX ? ' (对数刻度 · 越低越省 ←)' : ' (越低越省 ←)'}`
      : `单局估算成本 USD${useLogX ? ' (对数刻度 · 越低越省 ←)' : ' (越低越省 ←)'}`;
    const yLabel = lbState.paretoY === 'score' ? '归一化得分 (越高越强 ↑)' : 'TrueSkill Elo (越高越强 ↑)';

    parts.push(`<svg class="lb-chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="成本-性价比帕累托前沿散点图：${esc(xLabel)} vs ${esc(yLabel)}">`);

    // Optimal corner hint text (tracked as obstacle by exact label solver)
    parts.push(`<text class="lb-pareto-hint" x="${padL + 6}" y="${padT + 12}" fill="#fbbf24" font-size="10" font-weight="700">↖ 帕累托最优方向 (低开销 · 高战力)</text>`);

    // Grid lines (4 horizontal, 4 vertical)
    for (let i = 0; i <= 4; i++) {
      const yv = minY + ((maxY - minY) * i) / 4;
      const py = sy(yv);
      parts.push(`<line x1="${padL}" y1="${py.toFixed(1)}" x2="${w - padR}" y2="${py.toFixed(1)}" stroke="rgba(255,255,255,0.08)" stroke-width="1" />`);
      parts.push(`<text x="${padL - 8}" y="${(py + 3.5).toFixed(1)}" text-anchor="end" fill="#8b92a3" font-size="10" font-family="JetBrains Mono, monospace">${Math.round(yv)}</text>`);

      const tv = tMinX + ((tMaxX - tMinX) * i) / 4;
      const xv = useLogX ? Math.pow(10, tv) : tv;
      const px = padL + (i / 4) * plotW;
      parts.push(`<line x1="${px.toFixed(1)}" y1="${padT}" x2="${px.toFixed(1)}" y2="${padT + plotH}" stroke="rgba(255,255,255,0.06)" stroke-width="1" />`);
      const xTxt = lbState.paretoX === 'tokens'
        ? (xv >= 1000 ? `${(xv / 1000).toFixed(1)}k` : Math.round(xv))
        : (xv < 0.01 ? `$${xv.toFixed(4)}` : `$${xv.toFixed(3)}`);
      parts.push(`<text x="${px.toFixed(1)}" y="${(padT + plotH + 16).toFixed(1)}" text-anchor="middle" fill="#8b92a3" font-size="9.5" font-family="JetBrains Mono, monospace">${xTxt}</text>`);
    }

    // Axes lines & labels
    parts.push(`<line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="rgba(255,255,255,0.2)" stroke-width="1.2" />`);
    parts.push(`<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="rgba(255,255,255,0.2)" stroke-width="1.2" />`);
    parts.push(`<text x="${(padL + plotW / 2).toFixed(1)}" y="${h - 6}" text-anchor="middle" fill="#b4b9c6" font-size="11" font-weight="600">${esc(xLabel)}</text>`);

    // Pareto Frontier curve
    if (frontierLine.length >= 2) {
      const lineStr = frontierLine.map((p) => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
      parts.push(`<polyline points="${lineStr}" fill="none" stroke="#fbbf24" stroke-width="2" stroke-dasharray="6 4" stroke-linecap="round" stroke-linejoin="round" />`);
    }

    // Leader lines layer (populated synchronously by exact DOM getBBox() solver)
    parts.push(`<g class="lb-pareto-leaders"></g>`);

    const orderedPts = pts.slice().sort((a, b) =>
      (lbState.paretoHoverId === b.id ? 1 : 0) - (lbState.paretoHoverId === a.id ? 1 : 0) ||
      (optimalIds.has(b.id) ? 1 : 0) - (optimalIds.has(a.id) ? 1 : 0) ||
      b.y - a.y
    );

    const pointCoords = [];
    orderedPts.forEach((p) => {
      const px = sx(p.x);
      const py = sy(p.y);
      const isOpt = optimalIds.has(p.id);
      const isHover = lbState.paretoHoverId === p.id;
      const dimmed = lbState.paretoHoverId && !isHover;
      const shortName = p.name.length > 17 ? p.name.slice(0, 16) + '…' : p.name;
      const labelText = (isOpt ? '★ ' : '') + shortName;
      const outerR = isOpt ? (isHover ? 12 : 9.5) : (isHover ? 7 : 5.5);

      pointCoords.push({ id: p.id, px, py, outerR, isOpt, isHover, dimmed });

      parts.push(`<g class="lb-pareto-dot" data-model="${esc(p.id)}" tabindex="0" role="button" aria-label="${esc(p.name)}：${isOpt ? '帕累托最优，' : ''}Elo ${formatDec1(p.elo)}，成本 ${formatCost(p.cost)}" style="cursor:pointer">`);
      if (isOpt) {
        parts.push(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${isHover ? 12 : 9.5}" fill="rgba(251,191,36,0.16)" stroke="#fbbf24" stroke-width="1.4" opacity="${dimmed ? '0.35' : '1'}" />`);
      }
      parts.push(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${isHover ? 7 : 5.5}" fill="${p.pal.stroke}" stroke="${isOpt ? '#fbbf24' : '#0a0a0c'}" stroke-width="1.8" opacity="${dimmed ? '0.35' : '1'}" />`);
      parts.push(`<text class="lb-pareto-label" data-model="${esc(p.id)}" x="${(px + outerR + 6).toFixed(1)}" y="${(py + 3).toFixed(1)}" text-anchor="start" fill="${isOpt ? '#fef3c7' : '#d4d8e3'}" font-size="${compact ? '9.5' : '10.5'}" font-weight="${isOpt || isHover ? '800' : '600'}" opacity="${dimmed ? '0.35' : '1'}">${esc(labelText)}</text>`);
      parts.push(`</g>`);
    });

    parts.push(`</svg>`);
    return {
      html: parts.join(''),
      meta: {
        bounds: { x1: padL + 3, x2: w - padR - 2, y1: padT + 2, y2: padT + plotH - 2 },
        pointCoords,
        frontierCoords: frontierLine.map((p) => ({ x: sx(p.x), y: sy(p.y) }))
      }
    };
  }

  function boxesOverlap(a, b, pad) {
    return !(a.x2 + pad < b.x1 || a.x1 - pad > b.x2 || a.y2 + pad < b.y1 || a.y1 - pad > b.y2);
  }

  function segIntersectsBox(ax, ay, bx, by, box) {
    // Quick sampling check along polyline segment to discourage placing labels right over frontier curve
    const steps = 10;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      if (x >= box.x1 - 2 && x <= box.x2 + 2 && y >= box.y1 - 2 && y <= box.y2 + 2) return true;
    }
    return false;
  }

  function layoutParetoLabelsExact(svg, meta) {
    if (!svg || !meta) return;
    const { bounds, pointCoords, frontierCoords } = meta;
    const leadersGroup = svg.querySelector('.lb-pareto-leaders');
    const ns = 'http://www.w3.org/2000/svg';

    // 1. Collect exact exclusion boxes for EVERY dot (outer halo + safety pad) and top-left hint text
    const dotObstacles = pointCoords.map((c) => ({
      id: c.id,
      x1: c.px - c.outerR - 4.5,
      x2: c.px + c.outerR + 4.5,
      y1: c.py - c.outerR - 4.5,
      y2: c.py + c.outerR + 4.5
    }));

    const placedBoxes = [];
    const hintEl = svg.querySelector('.lb-pareto-hint');
    if (hintEl && typeof hintEl.getBBox === 'function') {
      try {
        const hb = hintEl.getBBox();
        if (hb.width > 0 && hb.height > 0) {
          placedBoxes.push({ x1: hb.x - 4, x2: hb.x + hb.width + 6, y1: hb.y - 3, y2: hb.y + hb.height + 4 });
        }
      } catch (_) {}
    }

    // 2. Place each label in priority order (hovered -> Pareto optimal -> rest) with STRICT 0 dot & 0 label collisions
    const labelEls = new Map();
    svg.querySelectorAll('.lb-pareto-label').forEach((el) => labelEls.set(el.dataset.model, el));

    const angles = [0, 22, -22, 180, 158, -158, 45, -45, 135, -135, 72, -72, 108, -108, 90, -90];
    const radii = [0, 16, 28, 44, 64, 88, 114, 142];

    pointCoords.forEach((pt) => {
      const textEl = labelEls.get(pt.id);
      if (!textEl || typeof textEl.getBBox !== 'function') return;

      let tw = 80;
      let th = 12;
      let ascent = 9.5;
      try {
        const bb = textEl.getBBox();
        if (bb.width > 0 && bb.height > 0) {
          tw = bb.width;
          th = bb.height;
          ascent = Math.max(7, Number(textEl.getAttribute('y')) - bb.y);
        }
      } catch (_) {}

      let best = null;

      for (const extraR of radii) {
        const r = pt.outerR + 6.5 + extraR;
        for (const deg of angles) {
          const rad = (deg * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          let anchor = 'start';
          let lx = pt.px + cos * r;
          let ly = pt.py + sin * r + (th * 0.35);

          if (cos < -0.25) {
            anchor = 'end';
          } else if (Math.abs(cos) <= 0.25) {
            anchor = 'middle';
            if (sin < 0) ly = pt.py - r - 2;
            else ly = pt.py + r + ascent;
          }

          const x1 = anchor === 'start' ? lx : (anchor === 'end' ? lx - tw : lx - tw / 2);
          const x2 = x1 + tw;
          const y1 = ly - ascent;
          const y2 = y1 + th;
          const box = { x1, x2, y1, y2 };

          // Must stay strictly inside plot bounds
          if (x1 < bounds.x1 || x2 > bounds.x2 || y1 < bounds.y1 || y2 > bounds.y2) continue;

          // STRICT 0-collision gate against EVERY dot (including own dot!) and EVERY placed label/hint
          let collided = false;
          for (let i = 0; i < dotObstacles.length; i++) {
            if (boxesOverlap(box, dotObstacles[i], 1.5)) { collided = true; break; }
          }
          if (collided) continue;
          for (let i = 0; i < placedBoxes.length; i++) {
            if (boxesOverlap(box, placedBoxes[i], 3.5)) { collided = true; break; }
          }
          if (collided) continue;

          // Soft preference: minimal distance from dot, avoid crossing frontier curve, prefer clean left/right horizontal slots
          let frontierPenalty = 0;
          for (let i = 0; i < frontierCoords.length - 1; i++) {
            if (segIntersectsBox(frontierCoords[i].x, frontierCoords[i].y, frontierCoords[i + 1].x, frontierCoords[i + 1].y, box)) {
              frontierPenalty += 38;
            }
          }
          const nearX = Math.max(x1, Math.min(pt.px, x2));
          const nearY = Math.max(y1, Math.min(pt.py, y2));
          const edgeDist = Math.hypot(nearX - pt.px, nearY - pt.py);
          const score = edgeDist + frontierPenalty + (anchor === 'middle' ? 6 : 0);

          if (!best || score < best.score) {
            best = { lx, ly, anchor, box, nearX, nearY, edgeDist, score };
          }
        }
        // Early exit once we find a clean close-range slot with zero frontier crossing
        if (best && best.score < pt.outerR + 24) break;
      }

      if (best) {
        textEl.setAttribute('x', best.lx.toFixed(1));
        textEl.setAttribute('y', best.ly.toFixed(1));
        textEl.setAttribute('text-anchor', best.anchor);
        textEl.style.display = '';
        // Re-measure actual rendered box for subsequent labels
        let finalBox = best.box;
        try {
          const rb = textEl.getBBox();
          if (rb.width > 0 && rb.height > 0) {
            finalBox = { x1: rb.x, x2: rb.x + rb.width, y1: rb.y, y2: rb.y + rb.height };
          }
        } catch (_) {}
        placedBoxes.push(finalBox);

        // Draw delicate leader line when label is nudged away from its dot
        if (leadersGroup && best.edgeDist > pt.outerR + 10) {
          const dx = best.nearX - pt.px;
          const dy = best.nearY - pt.py;
          const d = Math.hypot(dx, dy) || 1;
          const startX = pt.px + (dx / d) * (pt.outerR + 1.5);
          const startY = pt.py + (dy / d) * (pt.outerR + 1.5);
          const endX = best.nearX - (dx / d) * 3;
          const endY = best.nearY - (dy / d) * 3;
          const line = document.createElementNS(ns, 'line');
          line.setAttribute('x1', startX.toFixed(1));
          line.setAttribute('y1', startY.toFixed(1));
          line.setAttribute('x2', endX.toFixed(1));
          line.setAttribute('y2', endY.toFixed(1));
          line.setAttribute('stroke', pt.isOpt ? 'rgba(251,191,36,0.45)' : 'rgba(180,185,198,0.34)');
          line.setAttribute('stroke-width', '0.9');
          line.setAttribute('stroke-dasharray', '2 2');
          if (pt.dimmed) line.setAttribute('opacity', '0.25');
          leadersGroup.appendChild(line);
        }
      } else {
        // Ultra-crowded narrow screen fallback: hide overlapping non-hovered label (hover/focus tooltip still shows full readout)
        textEl.style.display = 'none';
      }
    });
  }

  function renderParetoReadout() {
    const el = document.getElementById('lbParetoReadout');
    if (!el) return;
    const { points: pts, omittedNoTelemetry } = getParetoPoints();
    const { optimalIds } = computeParetoFrontier(pts);
    const hovered = lbState.paretoHoverId ? pts.find((p) => p.id === lbState.paretoHoverId) : null;

    if (hovered) {
      const opt = optimalIds.has(hovered.id);
      el.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px"><span class="lb-dot" style="background:${hovered.pal.stroke}"></span><strong style="color:#fff">${esc(hovered.name)}</strong> ${opt ? '<span class="lb-badge lb-badge-amber">★ 帕累托最优</span>' : '<span class="lb-badge lb-badge-neutral">· 非前沿</span>'}</span>
        <span class="lb-num" style="color:var(--lb-text-2)">Elo ${formatDec1(hovered.elo)} · 得分 ${formatDec1(hovered.score)} · 成本 ${formatCost(hovered.cost)} · ${formatInt(hovered.tokens)} tok</span>`;
    } else {
      const omitNote = omittedNoTelemetry > 0 ? `（另有 ${omittedNoTelemetry} 款历史局无 Token 遥测未绘）` : '';
      el.innerHTML = `<span>帕累托前沿 <strong style="color:#fde68a">★ ${optimalIds.size}</strong> / ${pts.length} 遥测模型${omitNote}</span><span class="lb-num" style="color:var(--lb-muted)">${lbState.paretoX === 'tokens' ? 'X=Token' : 'X=USD'} · ${lbState.paretoY === 'score' ? 'Y=得分' : 'Y=Elo'}</span>`;
    }
  }

  function renderPanel3Pareto() {
    const stage = document.getElementById('lbParetoStage');
    if (!stage || !lbState.normalized) return;
    const w = stage.clientWidth || 440;
    lastParetoWidth = w;
    const built = buildParetoSVG(w);
    stage.innerHTML = built.html + `<div id="lbParetoTooltip" class="lb-tooltip" role="status" aria-live="polite"></div>`;
    const svg = stage.querySelector('svg');
    if (svg && built.meta) {
      layoutParetoLabelsExact(svg, built.meta);
    }
    renderParetoReadout();

    const { points: pts } = getParetoPoints();
    const { optimalIds } = computeParetoFrontier(pts);

    const showTip = (mid, clientX, clientY) => {
      lbState.paretoHoverId = mid;
      renderParetoReadout();
      const tip = document.getElementById('lbParetoTooltip');
      const p = pts.find((x) => x.id === mid);
      if (!tip || !p) return;
      const opt = optimalIds.has(p.id);
      tip.innerHTML = `<div style="font-weight:800;color:#fff;margin-bottom:3px">${esc(p.name)}</div>
        <div style="margin-bottom:4px">${opt ? '<span class="lb-badge lb-badge-amber">★ 帕累托最优前沿</span>' : '<span class="lb-badge lb-badge-neutral">非前沿对照点</span>'}</div>
        <div class="lb-num" style="display:grid;grid-template-columns:auto auto;gap:2px 10px;color:#d4d8e3">
          <span>TrueSkill Elo</span><span style="text-align:right;color:#fff">${formatDec1(p.elo)}</span>
          <span>归一化得分</span><span style="text-align:right;color:#93c5fd">${formatDec1(p.score)}</span>
          <span>单局成本</span><span style="text-align:right;color:#fde68a">${formatCost(p.cost)}</span>
          <span>平均 Token</span><span style="text-align:right">${formatInt(p.tokens)}</span>
        </div>
        <div style="margin-top:4px;font-size:10.5px;color:#93c5fd">点击查看该模型实机回放 →</div>`;
      tip.classList.add('is-visible');
      const rect = stage.getBoundingClientRect();
      if (clientX != null && clientY != null) {
        const left = Math.max(6, Math.min(rect.width - 230, clientX - rect.left + 12));
        const top = Math.max(6, Math.min(rect.height - 130, clientY - rect.top - 20));
        tip.style.left = `${left}px`;
        tip.style.top = `${top}px`;
      } else {
        tip.style.left = '8px';
        tip.style.top = '8px';
      }
    };

    const clearTip = () => {
      lbState.paretoHoverId = null;
      renderParetoReadout();
      const tip = document.getElementById('lbParetoTooltip');
      if (tip) tip.classList.remove('is-visible');
    };

    stage.querySelectorAll('.lb-pareto-dot').forEach((el) => {
      const mid = el.dataset.model;
      el.addEventListener('pointerenter', (e) => showTip(mid, e.clientX, e.clientY));
      el.addEventListener('pointerleave', clearTip);
      el.addEventListener('focus', () => showTip(mid, null, null));
      el.addEventListener('blur', clearTip);
      el.addEventListener('click', () => openDrawerForModel(mid, el));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openDrawerForModel(mid, el);
        }
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 12. Panel 4 · Per-Game Score Matrix & Match List
  // ---------------------------------------------------------------------------
  function renderPanel4() {
    const body = document.getElementById('lbPanel4Body');
    const data = lbState.normalized;
    if (!body || !data) return;

    // Update Panel 4 view switcher button states
    const btnMatrix = document.getElementById('lbBtnP4Matrix');
    const btnMatches = document.getElementById('lbBtnP4Matches');
    if (btnMatrix) {
      btnMatrix.setAttribute('aria-pressed', lbState.panel4Tab === 'matrix' ? 'true' : 'false');
      btnMatrix.classList.toggle('is-active', lbState.panel4Tab === 'matrix');
    }
    if (btnMatches) {
      btnMatches.setAttribute('aria-pressed', lbState.panel4Tab === 'matches' ? 'true' : 'false');
      btnMatches.classList.toggle('is-active', lbState.panel4Tab === 'matches');
    }

    if (lbState.panel4Tab === 'matches') {
      renderPanel4MatchesList(body, data);
      return;
    }

    const filteredGames = data.games.filter((g) => lbState.matrixDimFilter === 'all' || g.dimension === lbState.matrixDimFilter);
    const models = data.crossModel;

    if (!filteredGames.length || !models.length) {
      body.innerHTML = `<div class="lb-empty-state">该筛选条件下暂无分游戏成绩数据。</div>`;
      return;
    }

    const headerCells = filteredGames.map((g) => {
      const dimShort = getDimensionLabel(g.dimension);
      return `<th class="lb-matrix-th" scope="col" title="${esc(g.name_zh)} (${esc(g.id)})">
        <span class="lb-badge lb-badge-neutral" style="font-size:10px">${esc(dimShort)}</span>
        <span class="lb-matrix-game-name">${esc(g.name_zh)}</span>
      </th>`;
    }).join('');

    const rowsHtml = models.map((m, mIdx) => {
      const pal = colorForModel(m.model_id, mIdx);
      const cells = filteredGames.map((g) => {
        const gs = m.game_scores[g.id];
        if (!gs || gs.score === null) {
          return `<td class="lb-td-center"><span class="lb-matrix-empty" title="该模型尚无此游戏实测对局">—</span></td>`;
        }
        const rankNum = gs.matrix_rank || gs.rank;
        const rankCls = rankNum === 1 ? 'is-rank1' : (rankNum === 2 ? 'is-rank2' : (rankNum === 3 ? 'is-rank3' : ''));
        const rankBadge = rankNum === 1 ? '🥇 #1' : (rankNum === 2 ? '🥈 #2' : (rankNum === 3 ? '🥉 #3' : (rankNum ? `#${rankNum}` : '·')));
        const badgeCls = rankNum === 1 ? 'lb-badge-amber' : (rankNum === 2 ? 'lb-badge-cobalt' : (rankNum === 3 ? 'lb-badge-violet' : 'lb-badge-neutral'));
        const matchIdsAttr = esc((gs.match_ids || []).join(','));
        return `<td class="lb-td-center" style="padding:6px 5px">
          <button type="button" class="lb-matrix-cell-btn ${rankCls}"
            data-matrix-model="${esc(m.model_id)}"
            data-matrix-game="${esc(g.id)}"
            data-matrix-matches="${matchIdsAttr}"
            aria-label="${esc(m.display_name)} 在 ${esc(g.name_zh)} 得分 ${formatDec1(gs.score)}，排名 ${rankBadge}，点击打开实机回放与思维链">
            <span class="lb-num" style="font-size:13.5px;font-weight:800;color:#fff">${formatDec1(gs.score)}</span>
            <span class="lb-badge ${badgeCls}" style="font-size:10px;padding:1px 5px">${rankBadge}</span>
          </button>
        </td>`;
      }).join('');

      return `<tr>
        <td class="lb-sticky-col" style="padding:8px 12px;min-width:156px">
          <button type="button" class="lb-model-btn" data-open-model-drawer="${esc(m.model_id)}">
            <span class="lb-dot" style="background:${pal.stroke}"></span>
            <span>${esc(m.display_name)}</span>
          </button>
        </td>
        ${cells}
      </tr>`;
    }).join('');

    body.innerHTML = `<div class="lb-table-scroll">
      <table class="lb-table" aria-label="模型 × 核心基准游戏成绩矩阵">
        <thead>
          <tr>
            <th class="lb-sticky-col" scope="col" style="padding:10px 12px;min-width:156px">模型 / 基准游戏</th>
            ${headerCells}
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>`;

    body.querySelectorAll('.lb-matrix-cell-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modelId = btn.dataset.matrixModel;
        const gameId = btn.dataset.matrixGame;
        const explicitIds = (btn.dataset.matrixMatches || '').split(',').filter(Boolean);
        openDrawerForCell(modelId, gameId, explicitIds, btn);
      });
    });

    body.querySelectorAll('[data-open-model-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => openDrawerForModel(btn.dataset.openModelDrawer, btn));
    });
  }

  function renderPanel4MatchesList(body, data) {
    const filtered = data.matches.filter((m) => lbState.matrixDimFilter === 'all' || m.dimension === lbState.matrixDimFilter);
    if (!filtered.length) {
      body.innerHTML = `<div class="lb-empty-state">当前维度下暂无实测对局日志。</div>`;
      return;
    }

    const rowsHtml = filtered.map((m) => {
      const osCount = m.replay_timeline.filter((t) => t.inner_os && t.inner_os.trim()).length;
      const partsSummary = m.participants.slice(0, 4).map((p) => `#${p.rank || '?'} ${p.display_name}`).join(' · ');
      return `<tr>
        <td>
          <div style="font-weight:700;color:#fff">${esc(m.game_name_zh)}</div>
          <span class="lb-subtext">${esc(getDimensionLabel(m.dimension))} · ${esc(m.track)}</span>
        </td>
        <td><span class="lb-badge lb-badge-amber">🏆 ${esc(m.winner)}</span></td>
        <td style="white-space:normal;max-width:280px;color:var(--lb-text-2);font-size:11.5px">${esc(partsSummary || '—')}</td>
        <td class="lb-td-right lb-num">${m.replay_timeline.length} 步${osCount ? ` · 💭${osCount}` : ''}</td>
        <td class="lb-td-right lb-num">${formatInt(m.total_tokens)}</td>
        <td class="lb-td-right lb-num">${formatLatency(m.avg_latency_ms)}</td>
        <td class="lb-td-right">
          <button type="button" class="lb-btn" data-open-match-id="${esc(m.match_id)}" style="background:var(--lb-cobalt-bg);color:#dbeafe">▶ 查看回放</button>
        </td>
      </tr>`;
    }).join('');

    body.innerHTML = `<div class="lb-table-scroll">
      <table class="lb-table" aria-label="已收录实测对局列表">
        <thead>
          <tr>
            <th scope="col" style="padding:10px">基准游戏</th>
            <th scope="col" style="padding:10px">胜者 / 榜首</th>
            <th scope="col" style="padding:10px">参赛模型排名</th>
            <th scope="col" class="lb-td-right" style="padding:10px">回放步数</th>
            <th scope="col" class="lb-td-right" style="padding:10px">总 Token</th>
            <th scope="col" class="lb-td-right" style="padding:10px">平均延迟</th>
            <th scope="col" class="lb-td-right" style="padding:10px">实机与 CoT</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>`;

    body.querySelectorAll('[data-open-match-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openInspectorDrawer([btn.dataset.openMatchId], btn.dataset.openMatchId, 'all', btn);
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 13. Non-Modal Right-Side Inspector Drawer (Replay + CoT OS + Jump CTA)
  // ---------------------------------------------------------------------------
  function openDrawerForCell(modelId, gameId, explicitIds, triggerEl) {
    const data = lbState.normalized;
    if (!data) return;
    let ids = (explicitIds || []).filter((id) => data.matchesById.has(id));
    if (!ids.length) {
      ids = data.matches
        .filter((m) => m.game_id === gameId && m.participants.some((p) => p.model_id === modelId || p.display_name === modelId))
        .map((m) => m.match_id);
    }
    if (!ids.length) {
      ids = data.matches.filter((m) => m.game_id === gameId).map((m) => m.match_id);
    }
    if (!ids.length) {
      // Synthetic fallback descriptor if match details not emitted for this cell
      const g = data.games.find((x) => x.id === gameId);
      openInspectorDrawer([], null, modelId, triggerEl, {
        match_id: `${gameId}__${modelId}`,
        game_id: gameId,
        game_name_zh: g ? g.name_zh : gameId,
        dimension: g ? g.dimension : 'ood_generalization',
        arena_mode_id: g ? g.arena_mode_id : gameId,
        trace_path: '未关联到详细回合日志',
        seed: null,
        track: 'cross-model',
        winner: modelId,
        total_tokens: 0,
        avg_latency_ms: null,
        participants: [],
        replay_timeline: []
      });
      return;
    }
    openInspectorDrawer(ids, ids[0], 'all', triggerEl);
  }

  function openDrawerForModel(modelId, triggerEl) {
    const data = lbState.normalized;
    if (!data) return;
    // Direct Track-B harness match link
    const hRow = data.crossHarness.find((h) => h.model_id === modelId);
    if (hRow && hRow.match_id && data.matchesById.has(hRow.match_id)) {
      openInspectorDrawer([hRow.match_id], hRow.match_id, 'all', triggerEl);
      return;
    }
    const ids = data.matches
      .filter((m) => m.participants.some((p) => p.model_id === modelId || p.display_name === modelId || p.harness === modelId))
      .map((m) => m.match_id);
    if (!ids.length && data.matches.length) {
      openInspectorDrawer([data.matches[0].match_id], data.matches[0].match_id, 'all', triggerEl);
      return;
    }
    // Prefer a match that actually has replay timeline turns with inner_os
    const best = ids.find((id) => {
      const m = data.matchesById.get(id);
      return m && m.replay_timeline && m.replay_timeline.some((t) => t.inner_os && t.inner_os.trim());
    }) || ids.find((id) => {
      const m = data.matchesById.get(id);
      return m && m.replay_timeline && m.replay_timeline.length > 0;
    }) || ids[0];
    openInspectorDrawer(ids, best, 'all', triggerEl);
  }

  function openInspectorDrawer(matchIds, activeMatchId, actorFilter, triggerEl, fallbackMatch) {
    const drawer = document.getElementById('lbInspectorDrawer');
    if (!drawer) return;

    lbState.drawer.open = true;
    lbState.drawer.matchIds = matchIds || [];
    lbState.drawer.activeMatchId = activeMatchId || (matchIds && matchIds[0]) || null;
    lbState.drawer.actorFilter = actorFilter || 'all';
    lbState.drawer.osOnly = false;
    lbState.drawer.triggerEl = triggerEl || document.activeElement;
    lbState.drawer.fallbackMatch = fallbackMatch || null;

    drawer.hidden = false;
    renderInspectorDrawer();

    // Move focus cleanly to drawer close button (zero background scroll lock!)
    const closeBtn = document.getElementById('lbDrawerCloseBtn');
    if (closeBtn) {
      setTimeout(() => closeBtn.focus(), 10);
    }
  }

  function closeInspectorDrawer(restoreFocus = true) {
    const drawer = document.getElementById('lbInspectorDrawer');
    if (!drawer || !lbState.drawer.open) return;
    lbState.drawer.open = false;
    drawer.hidden = true;
    const trig = lbState.drawer.triggerEl;
    lbState.drawer.triggerEl = null;
    if (restoreFocus && trig && typeof trig.focus === 'function' && document.contains(trig)) {
      trig.focus();
    }
  }

  function getDrawerFocusables(drawer) {
    return Array.from(drawer.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      .filter((el) => el.offsetParent !== null);
  }

  function handleDrawerKeydown(e) {
    if (!lbState.drawer.open) return;
    const drawer = document.getElementById('lbInspectorDrawer');
    if (!drawer) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeInspectorDrawer(true);
      return;
    }

    if (e.key === 'Tab') {
      const focusables = getDrawerFocusables(drawer);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !drawer.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last || !drawer.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    }
  }

  function renderInspectorDrawer() {
    const drawer = document.getElementById('lbInspectorDrawer');
    const data = lbState.normalized;
    if (!drawer || !lbState.drawer.open) return;

    const match = (data && lbState.drawer.activeMatchId && data.matchesById.get(lbState.drawer.activeMatchId)) || lbState.drawer.fallbackMatch;
    if (!match) {
      drawer.innerHTML = `<div class="lb-drawer-head">
        <div><h2 id="lbDrawerTitle" class="lb-panel-title">实机回放与思维链检查器</h2></div>
        <button type="button" id="lbDrawerCloseBtn" class="lb-btn" aria-label="关闭抽屉">✕ 关闭</button>
      </div>
      <div class="lb-drawer-body"><div class="lb-empty-state">未找到该对局的详细记录。</div></div>`;
      const cb = document.getElementById('lbDrawerCloseBtn');
      if (cb) cb.addEventListener('click', () => closeInspectorDrawer(true));
      return;
    }

    const actors = [];
    const actorSeen = new Set();
    match.participants.forEach((p) => {
      const key = p.display_name || p.model_id;
      if (key && !actorSeen.has(key)) { actorSeen.add(key); actors.push(key); }
    });
    match.replay_timeline.forEach((t) => {
      if (t.actor && !actorSeen.has(t.actor)) { actorSeen.add(t.actor); actors.push(t.actor); }
    });

    const turns = match.replay_timeline.filter((t) => {
      if (lbState.drawer.actorFilter !== 'all' && t.actor !== lbState.drawer.actorFilter) return false;
      if (lbState.drawer.osOnly && !(t.inner_os && t.inner_os.trim())) return false;
      return true;
    });

    const totalOsCount = match.replay_timeline.filter((t) => t.inner_os && t.inner_os.trim()).length;

    const matchSwitchHtml = lbState.drawer.matchIds.length > 4
      ? `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <label for="lbDrawerMatchSelect" style="font-size:11.5px;color:var(--lb-muted);font-weight:600">切换同组对局 (${lbState.drawer.matchIds.length})：</label>
          <select id="lbDrawerMatchSelect" class="lb-select lb-num" aria-label="切换同组对局">
            ${lbState.drawer.matchIds.map((id, i) => {
              const mm = data && data.matchesById.get(id);
              const lbl = mm ? `#${i + 1} · ${mm.game_name_zh}${mm.seed ? ` (seed ${mm.seed})` : ''}` : `对局 #${i + 1}`;
              return `<option value="${esc(id)}" ${id === match.match_id ? 'selected' : ''}>${esc(lbl)}</option>`;
            }).join('')}
          </select>
        </div>`
      : (lbState.drawer.matchIds.length > 1
          ? `<div class="lb-control-bar" role="group" aria-label="切换同单元格多场对局">
              <span style="font-size:11px;color:var(--lb-muted)">切换对局 (${lbState.drawer.matchIds.length})：</span>
              ${lbState.drawer.matchIds.map((id, i) => {
                const active = id === match.match_id;
                const mm = data && data.matchesById.get(id);
                const lbl = mm && mm.seed ? `#${i + 1} (seed ${mm.seed})` : `对局 #${i + 1}`;
                return `<button type="button" class="lb-chip ${active ? 'is-active' : ''}" data-drawer-switch-match="${esc(id)}" aria-pressed="${active ? 'true' : 'false'}">${esc(lbl)}</button>`;
              }).join('')}
            </div>`
          : '');

    const participantsHtml = match.participants.length
      ? `<div style="display:flex;flex-wrap:wrap;gap:6px">
          ${match.participants.map((p, idx) => {
            const pal = colorForModel(p.model_id, idx);
            const rBadge = p.rank === 1 ? '🥇' : (p.rank === 2 ? '🥈' : (p.rank === 3 ? '🥉' : `#${p.rank}`));
            return `<div style="background:var(--lb-surface-2);border-radius:7px;padding:6px 9px;font-size:11.5px;display:inline-flex;align-items:center;gap:6px">
              <span class="lb-dot" style="background:${pal.stroke}"></span>
              <span style="font-weight:700;color:#fff">${rBadge} ${esc(p.display_name)}</span>
              ${p.role ? `<span class="lb-badge lb-badge-neutral">${esc(p.role)}</span>` : ''}
              <span class="lb-num" style="color:${pal.ink}">${p.normalized_score !== null ? formatDec1(p.normalized_score) + '分' : (p.raw_score !== null ? formatDec1(p.raw_score) : '—')}</span>
              ${p.violations > 0 ? `<span class="lb-badge lb-badge-rose">▲ ${p.violations} 违规</span>` : ''}
            </div>`;
          }).join('')}
        </div>`
      : '';

    const actorFilterHtml = `<div class="lb-control-bar" role="group" aria-label="按模型筛选回放回合">
      <button type="button" class="lb-chip ${lbState.drawer.actorFilter === 'all' ? 'is-active' : ''}" data-drawer-actor="all" aria-pressed="${lbState.drawer.actorFilter === 'all' ? 'true' : 'false'}">全部模型 (${match.replay_timeline.length})</button>
      ${actors.map((a) => {
        const active = lbState.drawer.actorFilter === a;
        const cnt = match.replay_timeline.filter((t) => t.actor === a).length;
        return `<button type="button" class="lb-chip ${active ? 'is-active' : ''}" data-drawer-actor="${esc(a)}" aria-pressed="${active ? 'true' : 'false'}">${esc(a)} (${cnt})</button>`;
      }).join('')}
      <button type="button" class="lb-chip ${lbState.drawer.osOnly ? 'is-active' : ''}" id="lbDrawerOsToggle" aria-pressed="${lbState.drawer.osOnly ? 'true' : 'false'}">💭 仅看思维链/内心OS (${totalOsCount})</button>
    </div>`;

    const turnsHtml = turns.length
      ? turns.map((t, idx) => {
          const pal = colorForModel(t.actor, idx);
          return `<article class="lb-turn-card">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px">
              <div style="display:inline-flex;align-items:center;gap:6px">
                <span class="lb-badge lb-badge-neutral lb-num">T${esc(t.turn)}</span>
                <span class="lb-dot" style="background:${pal.stroke}"></span>
                <strong style="font-size:12.5px;color:#fff">${esc(t.actor)}</strong>
                ${t.violation ? '<span class="lb-badge lb-badge-rose">▲ 违规/重判</span>' : ''}
              </div>
              <div class="lb-num" style="font-size:11px;color:var(--lb-muted)">
                ${t.tokens !== null ? `${formatInt(t.tokens)} tok` : ''}${t.tokens !== null && t.latency_ms !== null ? ' · ' : ''}${t.latency_ms !== null ? formatLatency(t.latency_ms) : ''}
              </div>
            </div>
            <div style="font-size:12px;color:var(--lb-text-2);display:flex;flex-wrap:wrap;align-items:center;gap:6px">
              <span class="lb-badge lb-badge-cobalt">动作</span>
              <span class="lb-num" style="color:#e4e7f0;overflow-wrap:anywhere">${esc(t.action)}</span>
            </div>
            ${t.state_summary ? `<div style="font-size:11.5px;color:var(--lb-muted);line-height:1.45">${esc(t.state_summary)}</div>` : ''}
            ${t.public_speech ? `<div class="lb-speech-bubble"><span style="font-size:10.5px;font-weight:700;color:#93c5fd;display:block;margin-bottom:2px">🗣️ 公开表态</span>${esc(t.public_speech)}</div>` : ''}
            ${t.inner_os ? `<div class="lb-os-bubble"><span style="font-size:10.5px;font-weight:700;color:#c4b5fd;display:block;margin-bottom:2px">💭 思维链 / 真实内心 OS</span>${esc(t.inner_os)}</div>` : ''}
          </article>`;
        }).join('')
      : `<div class="lb-empty-state">当前筛选条件下暂无可展示的回合记录${lbState.drawer.osOnly ? '（可关闭「仅看思维链/内心OS」查看全部动作步）' : ''}。</div>`;

    drawer.innerHTML = `
      <div class="lb-drawer-head">
        <div style="min-width:0">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:4px">
            <span class="lb-badge lb-badge-cobalt">${esc(getDimensionLabel(match.dimension))}</span>
            <span class="lb-badge lb-badge-neutral">${esc(match.track === 'cross-harness' ? 'Track B · 跨框架' : 'Track A · 跨模型')}</span>
          </div>
          <h2 id="lbDrawerTitle" class="lb-panel-title">${esc(match.game_name_zh)}</h2>
          <p class="lb-panel-sub lb-num">${esc(match.match_id)}</p>
        </div>
        <button type="button" id="lbDrawerCloseBtn" class="lb-btn" aria-label="关闭实机回放抽屉">✕ 关闭</button>
      </div>

      <div class="lb-drawer-body">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
          <button type="button" id="lbDrawerJumpArenaBtn" class="lb-btn lb-btn-primary" style="flex:1;padding:10px 14px;font-size:13px">
            ▶ 跳入 MotionArena 实机重演
          </button>
          ${match.trace_path ? `<button type="button" id="lbDrawerCopyTraceBtn" class="lb-btn" title="复制原始 JSONL 日志路径">📋 复制日志路径</button>` : ''}
        </div>

        ${match.headline_zh ? `<div style="background:var(--lb-cobalt-bg);border-left:3px solid var(--lb-cobalt);border-radius:0 7px 7px 0;padding:8px 10px;font-size:12px;color:#e0f2fe;line-height:1.45">${esc(match.headline_zh)}</div>` : ''}

        ${matchSwitchHtml}

        <div class="lb-drawer-meta-grid" aria-label="对局元数据">
          <div class="lb-meta-cell">
            <div class="lb-meta-k">基准游戏 (Game)</div>
            <div class="lb-meta-v">${esc(match.game_name_zh)} <span class="lb-num" style="color:var(--lb-muted);font-weight:500">(${esc(match.game_id)})</span></div>
          </div>
          <div class="lb-meta-cell">
            <div class="lb-meta-k">随机种子 (Seed)</div>
            <div class="lb-meta-v lb-num">${match.seed !== null && match.seed !== undefined && match.seed !== '' ? esc(match.seed) : '实测原生局'}</div>
          </div>
          <div class="lb-meta-cell">
            <div class="lb-meta-k">胜者 / 榜首 (Winner)</div>
            <div class="lb-meta-v" style="color:#fde68a">🏆 ${esc(match.winner)}</div>
          </div>
          <div class="lb-meta-cell">
            <div class="lb-meta-k">总 Token / 平均延迟</div>
            <div class="lb-meta-v lb-num">${formatInt(match.total_tokens)} tok · ${formatLatency(match.avg_latency_ms)}</div>
          </div>
          <div class="lb-meta-cell" style="grid-column: 1 / -1">
            <div class="lb-meta-k">原始推理日志 (Trace Path)</div>
            <div class="lb-meta-v lb-num" style="font-size:11.5px;color:#bfdbfe">${esc(match.trace_path || '—')}</div>
          </div>
        </div>

        ${participantsHtml}

        <div style="border-top:1px solid var(--lb-divider);padding-top:12px;display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <h3 style="margin:0;font-size:13px;font-weight:800;color:#fff">实机回放时间轴 &amp; 思维链 / 内心 OS</h3>
            <span class="lb-num" style="font-size:11px;color:var(--lb-muted)">展示 ${turns.length} / ${match.replay_timeline.length} 步</span>
          </div>
          ${actorFilterHtml}
          <div style="display:flex;flex-direction:column;gap:8px">${turnsHtml}</div>
        </div>
      </div>
    `;

    // Bind drawer controls
    const closeBtn = document.getElementById('lbDrawerCloseBtn');
    if (closeBtn) closeBtn.addEventListener('click', () => closeInspectorDrawer(true));

    const jumpBtn = document.getElementById('lbDrawerJumpArenaBtn');
    if (jumpBtn) jumpBtn.addEventListener('click', () => jumpToMotionArenaGame(match));

    const copyBtn = document.getElementById('lbDrawerCopyTraceBtn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        if (typeof window.copyText === 'function') {
          window.copyText(match.trace_path, `📋 已复制日志路径：${match.trace_path}`);
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(match.trace_path).catch(() => {});
        }
      });
    }

    drawer.querySelectorAll('[data-drawer-switch-match]').forEach((btn) => {
      btn.addEventListener('click', () => {
        lbState.drawer.activeMatchId = btn.dataset.drawerSwitchMatch;
        lbState.drawer.actorFilter = 'all';
        renderInspectorDrawer();
      });
    });

    const matchSelect = document.getElementById('lbDrawerMatchSelect');
    if (matchSelect) {
      matchSelect.addEventListener('change', () => {
        lbState.drawer.activeMatchId = matchSelect.value;
        lbState.drawer.actorFilter = 'all';
        renderInspectorDrawer();
      });
    }

    drawer.querySelectorAll('[data-drawer-actor]').forEach((btn) => {
      btn.addEventListener('click', () => {
        lbState.drawer.actorFilter = btn.dataset.drawerActor;
        renderInspectorDrawer();
      });
    });

    const osToggle = document.getElementById('lbDrawerOsToggle');
    if (osToggle) {
      osToggle.addEventListener('click', () => {
        lbState.drawer.osOnly = !lbState.drawer.osOnly;
        renderInspectorDrawer();
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 14. Full View Renderers (Hero + KPIs + Panel 1/2/3/4)
  // ---------------------------------------------------------------------------
  function renderPanel1Controls() {
    const dimBar = document.getElementById('lbDimFilterBar');
    if (!dimBar || !lbState.normalized) return;

    if (lbState.track === 'cross-harness') {
      dimBar.innerHTML = `<span class="lb-meta-tag">Track B 跨框架榜：锁定同一基座模型，纯测 ReAct / Plan-Execute / Reflexion / Workflow / Zero-Shot 脚手架增益</span>`;
      return;
    }

    const dims = lbState.normalized.dimensions;
    const isAll = lbState.dimensionFilter === 'all';
    dimBar.innerHTML = `
      <button type="button" class="lb-chip ${isAll ? 'is-active' : ''}" data-dim-filter="all" aria-pressed="${isAll ? 'true' : 'false'}">全部综合 (6维)</button>
      ${dims.map((d) => {
        const active = lbState.dimensionFilter === d.id;
        return `<button type="button" class="lb-chip ${active ? 'is-active' : ''}" data-dim-filter="${esc(d.id)}" aria-pressed="${active ? 'true' : 'false'}" title="${esc(d.desc)}">${esc(d.shortZh)}</button>`;
      }).join('')}
      ${!isAll ? `<span class="lb-badge lb-badge-cobalt">已筛选：${esc(getDimensionLabel(lbState.dimensionFilter))}</span>` : ''}
    `;

    dimBar.querySelectorAll('[data-dim-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        lbState.dimensionFilter = btn.dataset.dimFilter;
        if (lbState.dimensionFilter !== 'all') {
          lbState.sortKey = 'normalized_score';
          lbState.sortDir = 'desc';
        } else {
          lbState.sortKey = 'elo';
          lbState.sortDir = 'desc';
        }
        renderPanel1Controls();
        renderPanel1Table();
      });
    });
  }

  function renderPanel1Table() {
    const wrap = document.getElementById('lbMainTableWrap');
    const noticeBox = document.getElementById('lbSelectionNotice');
    if (!wrap || !lbState.normalized) return;

    if (noticeBox) {
      if (lbState.selectionNotice) {
        noticeBox.innerHTML = `<div class="lb-notice" role="status">${esc(lbState.selectionNotice)}</div>`;
      } else {
        noticeBox.innerHTML = '';
      }
    }

    const rows = getActiveTableRows();
    if (!rows.length) {
      wrap.innerHTML = `<div class="lb-empty-state">当前赛道暂无榜单记录。</div>`;
      return;
    }

    const isCrossModel = lbState.track === 'cross-model';
    const dimActive = isCrossModel && lbState.dimensionFilter !== 'all';
    const scoreColTitle = dimActive ? `${getDimensionLabel(lbState.dimensionFilter)}分` : '归一化得分';

    const sortArrow = (key) => {
      if (lbState.sortKey !== key) return '<span style="opacity:0.45">↕</span>';
      return lbState.sortDir === 'asc' ? '<span>↑</span>' : '<span>↓</span>';
    };

    const thSort = (key, label, right) => {
      const sorted = lbState.sortKey === key;
      const ariaSort = sorted ? (lbState.sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
      return `<th scope="col" aria-sort="${ariaSort}">
        <button type="button" class="lb-sort-btn ${right ? 'is-right' : ''} ${sorted ? 'is-sorted' : ''}" data-sort-key="${key}">
          <span>${esc(label)}</span>${sortArrow(key)}
        </button>
      </th>`;
    };

    const bodyRows = rows.map((r, idx) => {
      const displayRank = idx + 1;
      const pal = colorForModel(r.model_id, idx);
      const pinned = isCrossModel && lbState.selectedModels.includes(r.model_id);
      const rankHtml = displayRank === 1
        ? '<span class="lb-badge lb-badge-amber">🥇 #1</span>'
        : (displayRank === 2
            ? '<span class="lb-badge lb-badge-cobalt">🥈 #2</span>'
            : (displayRank === 3
                ? '<span class="lb-badge lb-badge-violet">🥉 #3</span>'
                : `<span class="lb-num" style="color:var(--lb-muted)">#${displayRank}</span>`));

      const violPct = r.violation_rate <= 1.0001 ? r.violation_rate * 100 : r.violation_rate;
      const violHtml = violPct > 0.05
        ? `<span class="lb-badge lb-badge-rose lb-num">▲ ${fmtDec1.format(violPct)}%</span>`
        : `<span class="lb-badge lb-badge-cyan lb-num">✓ 0.0%</span>`;

      const scoreVal = r.active_score;
      const scoreHtml = scoreVal !== null
        ? `<span class="lb-num" style="font-weight:700;color:#fff">${formatDec1(scoreVal)}</span><span class="lb-bar-track" aria-hidden="true"><span class="lb-bar-fill" style="width:${Math.max(2, Math.min(100, scoreVal))}%;background:${pal.stroke}"></span></span>`
        : `<span class="lb-num" style="color:var(--lb-muted)" title="该维度尚无实测对局">—</span>`;

      return `<tr class="${pinned ? 'is-pinned' : ''}">
        ${isCrossModel ? `<td class="lb-td-center" style="width:48px">
          <button type="button" class="lb-check-btn" role="checkbox" aria-checked="${pinned ? 'true' : 'false'}" aria-label="选择 ${esc(r.display_name)} 参与 6 维雷达图对比" data-toggle-radar="${esc(r.model_id)}">
            ${pinned ? '✓' : '＋'}
          </button>
        </td>` : ''}
        <td class="lb-td-center">${rankHtml}</td>
        <td>
          <button type="button" class="lb-model-btn" data-open-model-drawer="${esc(r.model_id)}">
            <span class="lb-dot" style="background:${pal.stroke}"></span>
            <span>${esc(r.display_name)}</span>
          </button>
          ${r.pareto_optimal ? ' <span class="lb-badge lb-badge-amber" title="帕累托最优前沿">★ 最优</span>' : ''}
          ${!isCrossModel && r.base_model ? `<span class="lb-subtext">基座：${esc(r.base_model)}</span>` : ''}
        </td>
        <td class="lb-td-right">
          <span class="lb-num" style="font-weight:800;color:#fff">${formatDec1(r.elo)}</span>
          <span class="lb-subtext lb-num">μ ${formatDec1(r.mu)} ± ${formatDec1(r.sigma)}</span>
        </td>
        <td class="lb-td-right lb-num" style="color:#bfdbfe;font-weight:700">${formatDec1(r.conservative_rating)}</td>
        <td class="lb-td-right">${scoreHtml}</td>
        <td class="lb-td-right">
          <span class="lb-num" style="color:#fff;font-weight:700">${formatPct(r.win_rate)}</span>
          <span class="lb-subtext lb-num">${formatInt(r.wins)}胜 / ${formatInt(r.matches_played)}局</span>
        </td>
        <td class="lb-td-right">${violHtml}</td>
        <td class="lb-td-right lb-num" style="color:var(--lb-text-2)">${formatLatency(r.avg_latency_ms)}</td>
        <td class="lb-td-right">
          ${r.has_token_telemetry !== false && r.estimated_cost_usd !== null
            ? `<span class="lb-num" style="color:#fde68a;font-weight:600">${formatCost(r.estimated_cost_usd)}</span><span class="lb-subtext lb-num">${formatInt(r.avg_tokens_per_match)} tok/局</span>`
            : `<span class="lb-num" style="color:var(--lb-muted)" title="该模型所涉历史日志未记录 Token 遥测">—</span><span class="lb-subtext">无 Token 遥测</span>`}
        </td>
        <td class="lb-td-right">
          <button type="button" class="lb-btn lb-num" data-open-model-drawer="${esc(r.model_id)}" style="padding:5px 9px;font-size:11.5px" title="点击打开该模型的实机回放与思维链">
            ${formatInt(dimActive ? r.active_dim_matches : r.matches_played)} 局 →
          </button>
        </td>
      </tr>`;
    }).join('');

    wrap.innerHTML = `<div class="lb-table-scroll">
      <table class="lb-table" aria-label="${isCrossModel ? 'Track A 跨模型综合天梯总榜' : 'Track B 跨框架天梯总榜'}">
        <thead>
          <tr>
            ${isCrossModel ? `<th scope="col" class="lb-td-center" style="padding:10px 6px;width:54px">雷达 (${lbState.selectedModels.length}/4)</th>` : ''}
            ${thSort('rank', '排名', false)}
            ${thSort('name', isCrossModel ? '模型' : '框架 / 基座', false)}
            ${thSort('elo', 'TrueSkill Elo (μ±σ)', true)}
            ${thSort('conservative_rating', '保守分 μ-3σ', true)}
            ${thSort('normalized_score', scoreColTitle, true)}
            ${thSort('win_rate', '胜率', true)}
            ${thSort('violation_rate', '违规率', true)}
            ${thSort('avg_latency_ms', '平均延迟', true)}
            ${thSort('estimated_cost_usd', '单局成本', true)}
            ${thSort('matches_played', '对局数', true)}
          </tr>
        </thead>
        <tbody>${bodyRows}</tbody>
      </table>
    </div>`;

    wrap.querySelectorAll('[data-sort-key]').forEach((btn) => {
      btn.addEventListener('click', () => toggleSort(btn.dataset.sortKey));
    });
    wrap.querySelectorAll('[data-toggle-radar]').forEach((btn) => {
      btn.addEventListener('click', () => toggleModelRadarSelection(btn.dataset.toggleRadar));
    });
    wrap.querySelectorAll('[data-open-model-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => openDrawerForModel(btn.dataset.openModelDrawer, btn));
    });
  }

  function renderLeaderboardView() {
    const view = document.getElementById('viewLeaderboard');
    if (!view) return;

    const data = lbState.normalized;
    if (!data) {
      view.innerHTML = `<div class="lb-panel">
        <div class="lb-empty-state">
          <div style="font-size:16px;font-weight:800;color:#fff;margin-bottom:6px">🏆 MotionArena-Bench v1.0 榜单数据加载中</div>
          <div>${esc(lbState.error || '正在读取 benchmark/leaderboard.json ...')}</div>
          <div style="margin-top:12px">
            <button type="button" id="lbBtnRetryLoad" class="lb-btn lb-btn-primary">↻ 重新加载榜单数据</button>
          </div>
        </div>
      </div>`;
      const retry = document.getElementById('lbBtnRetryLoad');
      if (retry) retry.addEventListener('click', () => loadLeaderboardData(true));
      return;
    }

    const activeList = lbState.track === 'cross-harness' && data.crossHarness.length ? data.crossHarness : data.crossModel;
    const top1 = activeList[0] || null;
    const paretoBest = data.crossModel.find((m) => m.pareto_optimal) || top1;
    const paretoCount = data.crossModel.filter((m) => m.pareto_optimal).length;

    view.innerHTML = `<div class="lb-stack">
      <!-- Top Executive Header -->
      <div class="lb-hero">
        <div style="min-width:0">
          <h1 class="lb-hero-title">🏆 MotionArena-Bench v1.0 · 真实博弈综合榜单</h1>
          <div class="lb-hero-meta">
            <span class="lb-meta-tag">${esc(lbState.sourceLabel)}</span>
            <span class="lb-meta-tag lb-num">算法：${esc(data.meta.scoring_engine)}</span>
            ${data.meta.generated_at ? `<span class="lb-meta-tag lb-num">更新：${esc(String(data.meta.generated_at).replace('T', ' ').slice(0, 19))}</span>` : ''}
          </div>
        </div>
        <div class="lb-control-bar" role="toolbar" aria-label="榜单操作与赛道切换">
          <div class="lb-segmented" role="group" aria-label="评测赛道切换">
            <button type="button" id="lbTrackModelBtn" class="lb-seg-btn ${lbState.track === 'cross-model' ? 'is-active' : ''}" aria-pressed="${lbState.track === 'cross-model' ? 'true' : 'false'}">Track A · 跨模型榜 (${data.crossModel.length})</button>
            <button type="button" id="lbTrackHarnessBtn" class="lb-seg-btn ${lbState.track === 'cross-harness' ? 'is-active' : ''}" aria-pressed="${lbState.track === 'cross-harness' ? 'true' : 'false'}">Track B · 跨框架榜 (${data.crossHarness.length})</button>
          </div>
          <button type="button" id="lbBtnRefresh" class="lb-btn">↻ 刷新</button>
          <button type="button" id="lbBtnExportJson" class="lb-btn">📥 导出 JSON</button>
        </div>
      </div>

      <!-- 4 KPI Cards (4-col desktop / 2x2 mobile -> 0 orphans) -->
      <div class="lb-kpi-grid" aria-label="核心评测总览指标">
        <div class="lb-kpi-card">
          <div class="lb-kpi-label">${lbState.track === 'cross-harness' ? 'Track B 榜首框架' : 'Track A 榜首模型'}</div>
          <div class="lb-kpi-value" style="color:#fde68a">${top1 ? esc(top1.display_name) : '—'}</div>
          <div class="lb-kpi-sub lb-num">${top1 ? `🥇 Elo ${formatDec1(top1.elo)} · μ-3σ ${formatDec1(top1.conservative_rating)}` : '暂无数据'}</div>
        </div>
        <div class="lb-kpi-card">
          <div class="lb-kpi-label">已收录实测对局 / 日志</div>
          <div class="lb-kpi-value lb-num">${formatInt(data.meta.total_matches)} <span style="font-size:13px;font-weight:600;color:var(--lb-muted)">场归档</span></div>
          <div class="lb-kpi-sub lb-num">${formatInt(data.meta.cross_model_matches)} 跨模型 + ${formatInt(data.meta.cross_harness_underlying_games || 150)} 跨框架实局 · 0 伪造</div>
        </div>
        <div class="lb-kpi-card">
          <div class="lb-kpi-label">帕累托性价比前沿</div>
          <div class="lb-kpi-value" style="color:#93c5fd">${paretoBest ? esc(paretoBest.display_name) : '—'}</div>
          <div class="lb-kpi-sub lb-num">★ 共 ${paretoCount} 个前沿点 · ${paretoBest && paretoBest.estimated_cost_usd !== null ? formatCost(paretoBest.estimated_cost_usd) + '/局' : '—'}</div>
        </div>
        <div class="lb-kpi-card">
          <div class="lb-kpi-label">6 维能力与基准游戏池</div>
          <div class="lb-kpi-value lb-num">${data.meta.covered_dimensions} / ${data.dimensions.length} <span style="font-size:13px;font-weight:600;color:var(--lb-muted)">维已实测</span></div>
          <div class="lb-kpi-sub lb-num">${data.meta.games_with_live_data} / ${data.meta.suite_game_count} 核心游戏有实测 · 100% 可回放</div>
        </div>
      </div>

      <!-- Panel 1 · 综合天梯总榜 Table -->
      <section class="lb-panel" aria-labelledby="lbPanel1Title">
        <div class="lb-panel-head">
          <div>
            <h2 id="lbPanel1Title" class="lb-panel-title">Panel 1 · 综合天梯总榜 (${lbState.track === 'cross-harness' ? 'Track B 跨框架榜' : 'Track A 跨模型榜'})</h2>
            <p class="lb-panel-sub">点击表头排序，勾选最多 4 个模型联动 6 维雷达图对比；点击任意模型或对局数直达实机回放与思维链抽屉。</p>
          </div>
        </div>
        <div id="lbDimFilterBar" class="lb-control-bar" role="group" aria-label="按认知维度筛选榜单" style="margin-bottom:12px"></div>
        <div id="lbSelectionNotice" style="margin-bottom:8px"></div>
        <div id="lbMainTableWrap"></div>
      </section>

      <!-- Panel 2 & Panel 3 · 6-Axis Radar + Pareto Scatter (2-col grid -> 0 orphans) -->
      <div class="lb-charts-grid">
        <section class="lb-panel" aria-labelledby="lbPanel2Title">
          <div class="lb-panel-head">
            <div>
              <h2 id="lbPanel2Title" class="lb-panel-title">Panel 2 · 6 维能力雷达图</h2>
              <p class="lb-panel-sub">精确算力 · 实时空间 · 概率博弈 · 社交心智 · 合作背刺 · 盲测泛化（悬停或聚焦轴标签查看精确数值）</p>
            </div>
          </div>
          <div id="lbRadarReadout" class="lb-chart-readout"></div>
          <div id="lbRadarStage" class="lb-chart-stage"></div>
          <div id="lbRadarLegend" class="lb-legend-bar" role="group" aria-label="雷达图模型图例"></div>
        </section>

        <section class="lb-panel" aria-labelledby="lbPanel3Title">
          <div class="lb-panel-head">
            <div>
              <h2 id="lbPanel3Title" class="lb-panel-title">Panel 3 · 成本-性价比帕累托前沿</h2>
              <p class="lb-panel-sub">动态切换 X/Y 轴指标，★ 虚线标出帕累托最优前沿；点击任意模型点查看实机回放。</p>
            </div>
            <div class="lb-control-bar" role="toolbar" aria-label="帕累托坐标轴切换">
              <div class="lb-segmented" role="group" aria-label="X 轴指标">
                <button type="button" id="lbParetoXCost" class="lb-seg-btn ${lbState.paretoX === 'cost' ? 'is-active' : ''}" aria-pressed="${lbState.paretoX === 'cost' ? 'true' : 'false'}">X: 成本 USD</button>
                <button type="button" id="lbParetoXTok" class="lb-seg-btn ${lbState.paretoX === 'tokens' ? 'is-active' : ''}" aria-pressed="${lbState.paretoX === 'tokens' ? 'true' : 'false'}">X: 平均 Token</button>
              </div>
              <div class="lb-segmented" role="group" aria-label="Y 轴指标">
                <button type="button" id="lbParetoYElo" class="lb-seg-btn ${lbState.paretoY === 'elo' ? 'is-active' : ''}" aria-pressed="${lbState.paretoY === 'elo' ? 'true' : 'false'}">Y: Elo</button>
                <button type="button" id="lbParetoYScore" class="lb-seg-btn ${lbState.paretoY === 'score' ? 'is-active' : ''}" aria-pressed="${lbState.paretoY === 'score' ? 'true' : 'false'}">Y: 归一化分</button>
              </div>
            </div>
          </div>
          <div id="lbParetoReadout" class="lb-chart-readout"></div>
          <div id="lbParetoStage" class="lb-chart-stage"></div>
        </section>
      </div>

      <!-- Panel 4 · Per-Game Score Matrix & Replay Inspector Entry -->
      <section class="lb-panel" aria-labelledby="lbPanel4Title">
        <div class="lb-panel-head">
          <div>
            <h2 id="lbPanel4Title" class="lb-panel-title">Panel 4 · 分游戏成绩矩阵 &amp; 实机回放直达</h2>
            <p class="lb-panel-sub">点击任意游戏得分单元格或对局行，在右侧非模态抽屉查看完整回合时间轴、真实思维链 / 内心 OS，并一键跳入 MotionArena 实机重演。</p>
          </div>
          <div class="lb-control-bar" role="toolbar" aria-label="成绩矩阵视图切换">
            <div class="lb-segmented" role="group" aria-label="矩阵与对局列表切换">
              <button type="button" id="lbBtnP4Matrix" class="lb-seg-btn ${lbState.panel4Tab === 'matrix' ? 'is-active' : ''}" aria-pressed="${lbState.panel4Tab === 'matrix' ? 'true' : 'false'}">⊞ 分游戏矩阵</button>
              <button type="button" id="lbBtnP4Matches" class="lb-seg-btn ${lbState.panel4Tab === 'matches' ? 'is-active' : ''}" aria-pressed="${lbState.panel4Tab === 'matches' ? 'true' : 'false'}">🎬 实测对局列表 (${data.matches.length})</button>
            </div>
          </div>
        </div>
        <div id="lbMatrixDimBar" class="lb-control-bar" role="group" aria-label="按维度筛选核心游戏" style="margin-bottom:12px">
          <button type="button" class="lb-chip ${lbState.matrixDimFilter === 'all' ? 'is-active' : ''}" data-matrix-dim="all" aria-pressed="${lbState.matrixDimFilter === 'all' ? 'true' : 'false'}">全部游戏 (${data.games.length})</button>
          ${data.dimensions.map((d) => {
            const active = lbState.matrixDimFilter === d.id;
            const cnt = data.games.filter((g) => g.dimension === d.id).length;
            return `<button type="button" class="lb-chip ${active ? 'is-active' : ''}" data-matrix-dim="${esc(d.id)}" aria-pressed="${active ? 'true' : 'false'}">${esc(d.shortZh)} (${cnt})</button>`;
          }).join('')}
        </div>
        <div id="lbPanel4Body"></div>
      </section>
    </div>`;

    // Bind top toolbar controls
    const btnTrackA = document.getElementById('lbTrackModelBtn');
    const btnTrackB = document.getElementById('lbTrackHarnessBtn');
    if (btnTrackA) {
      btnTrackA.addEventListener('click', () => {
        lbState.track = 'cross-model';
        lbState.sortKey = 'rank';
        lbState.sortDir = 'asc';
        renderLeaderboardView();
      });
    }
    if (btnTrackB) {
      btnTrackB.addEventListener('click', () => {
        lbState.track = 'cross-harness';
        lbState.sortKey = 'rank';
        lbState.sortDir = 'asc';
        renderLeaderboardView();
      });
    }

    const btnRefresh = document.getElementById('lbBtnRefresh');
    if (btnRefresh) {
      btnRefresh.addEventListener('click', () => {
        loadLeaderboardData(true);
        if (typeof window.showToast === 'function') window.showToast('↻ 已刷新 MotionArena-Bench 实时榜单');
      });
    }

    const btnExport = document.getElementById('lbBtnExportJson');
    if (btnExport) {
      btnExport.addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(lbState.raw || lbState.normalized, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'motionarena-leaderboard-v1.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (typeof window.showToast === 'function') window.showToast('📥 已导出 motionarena-leaderboard-v1.json');
      });
    }

    // Bind Pareto axis controls
    const bindPareto = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', fn);
    };
    bindPareto('lbParetoXCost', () => { lbState.paretoX = 'cost'; syncParetoButtons(); renderPanel3Pareto(); });
    bindPareto('lbParetoXTok', () => { lbState.paretoX = 'tokens'; syncParetoButtons(); renderPanel3Pareto(); });
    bindPareto('lbParetoYElo', () => { lbState.paretoY = 'elo'; syncParetoButtons(); renderPanel3Pareto(); });
    bindPareto('lbParetoYScore', () => { lbState.paretoY = 'score'; syncParetoButtons(); renderPanel3Pareto(); });

    // Bind Panel 4 controls
    const btnP4Matrix = document.getElementById('lbBtnP4Matrix');
    const btnP4Matches = document.getElementById('lbBtnP4Matches');
    if (btnP4Matrix) btnP4Matrix.addEventListener('click', () => { lbState.panel4Tab = 'matrix'; renderPanel4(); });
    if (btnP4Matches) btnP4Matches.addEventListener('click', () => { lbState.panel4Tab = 'matches'; renderPanel4(); });

    view.querySelectorAll('[data-matrix-dim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        lbState.matrixDimFilter = btn.dataset.matrixDim;
        view.querySelectorAll('[data-matrix-dim]').forEach((b) => {
          const on = b.dataset.matrixDim === lbState.matrixDimFilter;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        renderPanel4();
      });
    });

    renderPanel1Controls();
    renderPanel1Table();
    renderPanel2Radar();
    renderPanel3Pareto();
    renderPanel4();
    attachChartResizeObserver();
  }

  function syncParetoButtons() {
    const map = [
      ['lbParetoXCost', lbState.paretoX === 'cost'],
      ['lbParetoXTok', lbState.paretoX === 'tokens'],
      ['lbParetoYElo', lbState.paretoY === 'elo'],
      ['lbParetoYScore', lbState.paretoY === 'score']
    ];
    map.forEach(([id, on]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function attachChartResizeObserver() {
    if (typeof ResizeObserver === 'undefined') return;
    if (resizeObserver) resizeObserver.disconnect();
    const radarEl = document.getElementById('lbRadarStage');
    const paretoEl = document.getElementById('lbParetoStage');
    if (!radarEl && !paretoEl) return;

    resizeObserver = new ResizeObserver(() => {
      if (typeof state !== 'undefined' && state.activeTab !== 'leaderboard') return;
      if (radarEl && Math.abs(radarEl.clientWidth - lastRadarWidth) >= 4 && radarEl.clientWidth > 0) {
        renderPanel2Radar();
      }
      if (paretoEl && Math.abs(paretoEl.clientWidth - lastParetoWidth) >= 4 && paretoEl.clientWidth > 0) {
        renderPanel3Pareto();
      }
    });
    if (radarEl) resizeObserver.observe(radarEl);
    if (paretoEl) resizeObserver.observe(paretoEl);
  }

  // ---------------------------------------------------------------------------
  // 15. DOM Mounting, Tab Integration & Hash Routing
  // ---------------------------------------------------------------------------
  function mountPluginDOM() {
    if (lbState.mounted) return;
    lbState.mounted = true;

    injectStyles();

    // 1. Inject 🏆 榜单 tab button into top header nav[role="tablist"]
    const nav = document.querySelector('header nav[role="tablist"]') || document.querySelector('header nav');
    if (nav && !document.getElementById('tabBtnLeaderboard')) {
      const btn = document.createElement('button');
      btn.id = 'tabBtnLeaderboard';
      btn.type = 'button';
      btn.dataset.tab = 'leaderboard';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', 'false');
      btn.setAttribute('aria-controls', 'viewLeaderboard');
      btn.className = 'tab-btn px-2.5 sm:px-3 py-1 text-xs font-medium rounded-md transition-all text-zinc-400 hover:text-zinc-100 border border-transparent whitespace-nowrap';
      btn.textContent = '🏆 榜单';
      btn.addEventListener('click', (e) => {
        e.stopImmediatePropagation();
        if (typeof window.switchTab === 'function') window.switchTab('leaderboard');
      });

      const arenaBtn = document.getElementById('tabBtnArena');
      if (arenaBtn && arenaBtn.parentNode === nav) {
        arenaBtn.insertAdjacentElement('afterend', btn);
      } else {
        nav.appendChild(btn);
      }
    }

    // 2. Inject <section id="viewLeaderboard"> inside <main>
    const main = document.querySelector('main');
    if (main && !document.getElementById('viewLeaderboard')) {
      const sec = document.createElement('section');
      sec.id = 'viewLeaderboard';
      sec.className = 'hidden';
      sec.setAttribute('aria-label', 'MotionArena-Bench v1.0 综合榜单');
      main.appendChild(sec);
    }

    // 3. Inject Non-Modal Right-Side Inspector Drawer on document.body (outside <main>)
    if (!document.getElementById('lbInspectorDrawer')) {
      const aside = document.createElement('aside');
      aside.id = 'lbInspectorDrawer';
      aside.setAttribute('role', 'dialog');
      aside.setAttribute('aria-modal', 'false');
      aside.setAttribute('aria-labelledby', 'lbDrawerTitle');
      aside.hidden = true;
      document.body.appendChild(aside);
    }

    // 4. Global keydown listener for Drawer Esc + Tab focus trap
    document.addEventListener('keydown', handleDrawerKeydown, true);

    // 5. Wrap global switchTab cleanly
    wrapSwitchTab();

    // 6. Hash routing listener
    window.addEventListener('hashchange', () => {
      if (isLeaderboardHash()) {
        if (typeof window.switchTab === 'function') window.switchTab('leaderboard');
      }
    });
  }

  function isLeaderboardHash() {
    const h = (window.location.hash || '').toLowerCase();
    return h === '#leaderboard' || h === '#bench' || h === '#bench-v1';
  }

  function wrapSwitchTab() {
    if (typeof window.switchTab !== 'function' || window.switchTab.__lbWrapped) return;
    const origSwitchTab = window.switchTab;

    const wrapped = function (tab) {
      // Intercept index.html's window.onload default switchTab('arena') when initial URL hash targets #leaderboard
      if (lbState.initialHashIsLeaderboard && !lbState.onloadCompleted && tab === 'arena') {
        tab = 'leaderboard';
      }

      const lbView = document.getElementById('viewLeaderboard');
      if (tab === 'leaderboard') {
        const alreadyActive = typeof state !== 'undefined' && state.activeTab === 'leaderboard' && lbView && !lbView.classList.contains('hidden');
        if (typeof state !== 'undefined') state.activeTab = 'leaderboard';
        ['promo', 'arena', 'matrix', 'adapter', 'directory', 'agent', 'wemedia'].forEach((t) => {
          const el = document.getElementById('view' + t.charAt(0).toUpperCase() + t.slice(1));
          if (el) el.classList.add('hidden');
        });
        if (lbView) lbView.classList.remove('hidden');

        document.querySelectorAll('.tab-btn').forEach((b) => {
          const isMe = b.dataset.tab === 'leaderboard';
          b.className = isMe
            ? 'tab-btn px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition-all bg-zinc-100 text-zinc-950 whitespace-nowrap'
            : 'tab-btn px-2.5 sm:px-3 py-1 text-xs font-medium rounded-md transition-all text-zinc-400 hover:text-zinc-100 border border-transparent whitespace-nowrap';
          b.setAttribute('aria-selected', isMe ? 'true' : 'false');
        });

        try {
          if (!isLeaderboardHash() && window.history && window.history.replaceState) {
            window.history.replaceState(null, '', '#leaderboard');
          }
        } catch (_) {}

        if (!lbState.normalized || (!lbState.liveFetched && (window.location.protocol === 'http:' || window.location.protocol === 'https:'))) {
          loadLeaderboardData(false);
        } else if (!alreadyActive || !lbView.innerHTML.trim()) {
          renderLeaderboardView();
        }
        return;
      }

      // Leaving leaderboard tab
      if (lbView) lbView.classList.add('hidden');
      closeInspectorDrawer(false);
      origSwitchTab(tab);

      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.setAttribute('aria-selected', b.dataset.tab === tab ? 'true' : 'false');
      });

      try {
        if (lbState.onloadCompleted && isLeaderboardHash() && window.history && window.history.replaceState) {
          window.history.replaceState(null, '', tab === 'arena' ? window.location.pathname + window.location.search : `#${tab}`);
        }
      } catch (_) {}
    };

    wrapped.__lbWrapped = true;
    window.switchTab = wrapped;
    try {
      if (typeof switchTab === 'function') {
        // eslint-disable-next-line no-global-assign
        switchTab = wrapped;
      }
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // 16. Public Helper API & Bootstrap
  // ---------------------------------------------------------------------------
  window.MotionArenaLeaderboard = {
    version: '1.0.0',
    open() {
      if (typeof window.switchTab === 'function') window.switchTab('leaderboard');
    },
    refresh() {
      return loadLeaderboardData(true);
    },
    navigateTo(opts = {}) {
      const track = opts.track === 'cross-harness' ? 'cross-harness' : 'cross-model';
      const dim = typeof opts.dimension === 'string' && opts.dimension ? opts.dimension : 'all';
      lbState.track = track;
      lbState.dimensionFilter = track === 'cross-model' ? dim : 'all';
      lbState.sortKey = (track === 'cross-model' && lbState.dimensionFilter !== 'all') ? 'normalized_score' : 'elo';
      lbState.sortDir = 'desc';
      if (typeof window.switchTab === 'function') window.switchTab('leaderboard');
      renderLeaderboardView();
      if (opts.focus === 'pareto') {
        setTimeout(() => {
          const el = document.getElementById('lbPanel3Title');
          if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      } else if (opts.focus === 'radar') {
        setTimeout(() => {
          const el = document.getElementById('lbPanel2Title');
          if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      }
      return this.getState();
    },
    jumpToGame(gameMeta) {
      return jumpToMotionArenaGame(gameMeta || {});
    },
    openGameMatches(gameId, triggerEl) {
      const data = lbState.normalized;
      if (!data) return false;
      const matched = data.matches.filter((m) => m.game_id === gameId);
      if (!matched.length) return false;
      if (typeof window.switchTab === 'function') window.switchTab('leaderboard');
      openInspectorDrawer(matched.map((m) => m.match_id), matched[0].match_id, 'all', triggerEl || null, matched[0]);
      return true;
    },
    openMatch(matchId) {
      if (typeof window.switchTab === 'function') window.switchTab('leaderboard');
      openInspectorDrawer([matchId], matchId, 'all', null);
    },
    closeDrawer() {
      closeInspectorDrawer(false);
    },
    getState() {
      return {
        track: lbState.track,
        dimensionFilter: lbState.dimensionFilter,
        selectedModels: lbState.selectedModels.slice(),
        drawerOpen: lbState.drawer.open,
        modelsCount: lbState.normalized ? lbState.normalized.crossModel.length : 0,
        harnessCount: lbState.normalized ? lbState.normalized.crossHarness.length : 0,
        matchesCount: lbState.normalized ? lbState.normalized.matches.length : 0
      };
    }
  };

  function bootstrap() {
    lbState.initialHashIsLeaderboard = isLeaderboardHash();
    if (document.readyState === 'complete') {
      lbState.onloadCompleted = true;
    }
    mountPluginDOM();
    if (window.MOTION_ARENA_LEADERBOARD_DATA && !lbState.normalized) {
      applyRawPayload(
        window.MOTION_ARENA_LEADERBOARD_DATA,
        window.location.protocol === 'file:' ? '离线快照 (benchmark/leaderboard_data.js · file://)' : '内置快照 (benchmark/leaderboard_data.js)'
      );
    }
    if (lbState.initialHashIsLeaderboard) {
      if (typeof window.switchTab === 'function') {
        window.switchTab('leaderboard');
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }

  window.addEventListener('load', () => {
    mountPluginDOM();
    wrapSwitchTab();
    if (lbState.initialHashIsLeaderboard || isLeaderboardHash()) {
      if (typeof window.switchTab === 'function') window.switchTab('leaderboard');
    }
    setTimeout(() => {
      lbState.onloadCompleted = true;
    }, 60);
  });
})();
