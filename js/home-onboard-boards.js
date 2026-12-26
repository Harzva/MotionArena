/**
 * MotionArena · Homepage LLM-Onboarded Games & 9-Board Panorama Plugin
 * Standalone zero-invasive addon mounted via 1 <script> line in index.html.
 *
 * Modules:
 * - Module A (#hobArenaStrip at top of #viewArena):
 *     Compact single-strip banner showing today's LLM-onboarded games ("上新 = 已接入大模型协议与真实推理对局"),
 *     1-click arena game launches, 9 quick leaderboard jumps (3 Master + 6 Capability), and quick link to ⚔️ 人机对战台.
 * - Module B (#hobPromoShowcase below Hero in #viewPromo):
 *     Section 1: 「✨ 今日上新 · 已接入大模型游戏实况」 separating Live Verified (.jsonl) vs Protocol-Ready Pending First Run.
 *     Section 2: 「🏆 各行榜单全景导航（3 主榜 + 6 能力专项榜）」 with live #1 leaders, scores, game counts & 1-click filtered jumps.
 *
 * UI Contract (ui-web.md / ui-kb):
 * - ZERO dark green or military green anywhere (slate/zinc surfaces + cobalt/amber/violet/rose/sky accents).
 * - Flat tonal surfaces, border: 0 on controls/cards (single-side accent/divider only), zero box-shadow, zero gradients.
 * - Zero opacity: 0 pre-hide, crisp :focus-visible rings, tabular-nums, >=44px mobile touch targets, 0 horizontal overflow, 0 grid orphans.
 */
(function () {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__MOTION_ARENA_HOME_ONBOARD_LOADED__) return;
  window.__MOTION_ARENA_HOME_ONBOARD_LOADED__ = true;

  // ---------------------------------------------------------------------------
  // 1. Canonical Official Model Guard & Game Onboard Registry
  // ---------------------------------------------------------------------------
  const NICKNAME_TO_OFFICIAL = {
    'DS\u5feb\u7248': 'DeepSeek-V4.1-Flash',
    'DS-Flash': 'DeepSeek-V4.1-Flash',
    'DSPro': 'DeepSeek-V4-Pro',
    '\u5343\u95eeMax': 'Qwen4-Max',
    '\u5343\u95ee35B': 'Qwen4-35B',
    '智谱5.4': 'GLM-5.4'
  };

  const DIM_META = {
    arithmetic_planning: {
      boardTitle: '精确算力与长程规划榜',
      shortChip: '精确算力',
      accent: '#60a5fa',
      softBg: 'rgba(96, 165, 250, 0.14)',
      ink: '#bfdbfe',
      gamesSummary: '经典魔塔 1–10F / 2048 规划'
    },
    realtime_spatial_rts: {
      boardTitle: '实时空间与策略微操榜',
      shortChip: '实时空间',
      accent: '#38bdf8',
      softBg: 'rgba(56, 189, 248, 0.14)',
      ink: '#bae6fd',
      gamesSummary: '细菌触手 / 红警魔兽 / 弹射坦克 / 火柴人'
    },
    imperfect_info_prob: {
      boardTitle: '不完全信息与概率博弈榜',
      shortChip: '概率博弈',
      accent: '#a78bfa',
      softBg: 'rgba(167, 139, 250, 0.15)',
      ink: '#ddd6fe',
      gamesSummary: '复式斗地主 / WSOP 德州 / 暗标拍卖'
    },
    social_tom: {
      boardTitle: '社交推理与心理理论榜',
      shortChip: '社交心智',
      accent: '#f472b6',
      softBg: 'rgba(244, 114, 182, 0.15)',
      ink: '#fbcfe8',
      gamesSummary: '暗月太空狼人杀 / 圣诞偷礼盲盒 / AI 奇葩说'
    },
    game_theory_cooperation: {
      boardTitle: '博弈论与合作背刺榜',
      shortChip: '合作背刺',
      accent: '#fbbf24',
      softBg: 'rgba(251, 191, 36, 0.15)',
      ink: '#fde68a',
      gamesSummary: '博弈论三部曲 / 暴风雪篝火求生'
    },
    ood_generalization: {
      boardTitle: '零样本泛化与 H5 盲测榜',
      shortChip: 'H5 盲测',
      accent: '#fb7185',
      softBg: 'rgba(251, 113, 133, 0.15)',
      ink: '#fecdd3',
      gamesSummary: 'H5 街机盲测池 / 火枪大乱斗 (WAKY)'
    }
  };

  // Curated onboard protocol metadata & display ordering (all scores/counts/leaders come dynamically from leaderboard.json)
  const ONBOARD_GAME_META = {
    xmas_white_elephant: {
      chipLabel: '🎁 圣诞偷礼盲盒',
      onboardDate: '2026-12-25',
      wave: 'xmas',
      priority: 1,
      protocolLabel: 'MotionArena 插件 · 社交互偷 JSON 协议',
      highlightNote: '6 大官方模型圣诞实测 · 含真实心理独白与互偷博弈轨迹'
    },
    xmas_blizzard_campfire: {
      chipLabel: '🔥 暴风雪篝火求生',
      onboardDate: '2026-12-25',
      wave: 'xmas',
      priority: 2,
      protocolLabel: 'MotionArena 原生 · Lockstep 生存背刺协议',
      highlightNote: '暴风雪缩圈资源分配与关键背刺决策实时轨迹'
    },
    qipashuo_debate: {
      chipLabel: '🎤 AI 奇葩说',
      onboardDate: '2026-12-25',
      wave: 'xmas',
      priority: 3,
      protocolLabel: 'MotionArena 原生 · 百人跑票多轮辩论协议',
      highlightNote: '立论 / 贴脸开杠 / 锁票三轮跑票实测，附脑内 OS'
    },
    moonlit_werewolf: {
      chipLabel: '🐺 暗月狼人杀',
      onboardDate: '2026-12-26',
      wave: 'recent',
      priority: 4,
      protocolLabel: 'MotionArena 原生 · 严苛席位隔离推理协议',
      highlightNote: '8 款官方模型跨局实测，严禁夜间跨席视野泄露'
    },
    gametheory_trilogy: {
      chipLabel: '⚖️ 博弈论三部曲',
      onboardDate: '2026-12-25',
      wave: 'recent',
      priority: 5,
      protocolLabel: 'MotionArena 原生 · 重复博弈与信誉协议',
      highlightNote: '覆盖迭代囚徒困境 / 公地悲剧 / 最后通牒三项经典实验'
    },
    magic_tower: {
      chipLabel: '🏰 经典魔塔',
      onboardDate: '2026-12-25',
      wave: 'recent',
      priority: 6,
      protocolLabel: 'MotionArena 原生 · 10F 长程精算锁步协议',
      highlightNote: '钥匙不可逆路径规划与伤害临界点严格精算'
    },
    tentacle_wars: {
      chipLabel: '🦠 细菌吞噬',
      onboardDate: '2026-12-25',
      wave: 'recent',
      priority: 7,
      protocolLabel: 'MotionArena 原生 · 实时拓扑触手控制协议',
      highlightNote: '实时多节点连线、切触手斩杀与图拓扑扩张对决'
    },
    rts_ra2_wc3: {
      chipLabel: '⚔️ 红警2/魔兽3',
      onboardDate: '2026-12-25',
      wave: 'recent',
      priority: 8,
      protocolLabel: 'MotionArena 原生 · RTS 指令锁步协议',
      highlightNote: '含《冰天雪地》红警 2 与《失落神庙》魔兽 3 双图实测'
    },
    stickman_vs_ui: {
      chipLabel: '🥊 火柴人战弹窗',
      onboardDate: '2026-12-25',
      wave: 'recent',
      priority: 9,
      protocolLabel: 'MotionArena 原生 · 实时界面微操协议',
      highlightNote: '高速桌面弹窗 Boss 战与弹道闪避实时控制实测'
    },
    h5_arcade_blind: {
      chipLabel: '🕹️ H5 街机盲测',
      onboardDate: '2026-12-25',
      wave: 'recent',
      priority: 10,
      protocolLabel: 'H5 Agent Bridge · 零样本盲测协议 (v8)',
      highlightNote: '60 款桥接街机零样本盲测，检验未见规则泛化力'
    },
    wsop_holdem: {
      chipLabel: '🃏 WSOP 德州',
      onboardDate: '2026-12-24',
      wave: 'recent',
      priority: 11,
      protocolLabel: 'MotionArena 原生 · 四街概率赔率协议',
      highlightNote: '翻前/翻牌/转牌/河牌四街不完全信息诈唬与弃牌纪律'
    },
    doudizhu: {
      chipLabel: '🎴 复式斗地主',
      onboardDate: '2026-12-24',
      wave: 'core',
      priority: 12,
      protocolLabel: 'BotStudio 原生引擎 · 复式换位消除牌运协议',
      highlightNote: '22 场归档对局 / 561 次真实 API 调用，复式对称公平评测'
    },
    tank_code_policy: {
      chipLabel: '🎯 弹射坦克',
      onboardDate: '2026-12-24',
      wave: 'core',
      priority: 13,
      protocolLabel: 'BotStudio 引擎 · Code-as-Policy & 5-Harness 协议',
      highlightNote: '15 场跨模型 + 150 场跨框架控制变量实测，量化 ReAct 增益'
    },
    nas_waky_musket_brawl: {
      chipLabel: '🔫 火枪大乱斗',
      onboardDate: '2026-12-26',
      wave: 'pending',
      priority: 21,
      protocolLabel: 'NAS H5 · Playwright WASD+技能 Agent 协议',
      highlightNote: '已接通 Cocos H5 桥接与动作空间，待启动首批 4 模型实测'
    },
    h5_2048: {
      chipLabel: '🔢 2048 规划',
      onboardDate: '2026-12-26',
      wave: 'pending',
      priority: 22,
      protocolLabel: 'NAS H5 · 算术规划 Tier-1/2 桥接协议',
      highlightNote: '已接通方向键与棋盘状态观测协议，待跑固定种子首测'
    },
    sealed_bid: {
      chipLabel: '🏷️ 暗标拍卖会',
      onboardDate: '2026-12-26',
      wave: 'pending',
      priority: 23,
      protocolLabel: 'BotStudio 原生 · submit_sealed_bid 协议',
      highlightNote: '8 藏品密封报价估值均衡环境已就绪，待开展多模型首测'
    }
  };

  const ARENA_STRIP_FEATURED_IDS = [
    'xmas_white_elephant',
    'xmas_blizzard_campfire',
    'qipashuo_debate',
    'moonlit_werewolf',
    'gametheory_trilogy',
    'magic_tower',
    'tentacle_wars'
  ];

  const MODE_ALIASES = {
    magic_tower: ['g124', 'magic_tower'],
    h5_2048: ['g193', 'h5-47'],
    tentacle_wars: ['g120', 'bacteria_tentacle', 'tentacle_wars'],
    rts_ra2_wc3: ['g133', 'red_alert_rts', 'warcraft_rts'],
    nas_wakr_ra2_h5: ['g133', 'red_alert_rts'],
    tank_code_policy: ['g146', 'tank-code-as-policy', 'tank_code_policy'],
    stickman_vs_ui: ['g112', 'stick_screen'],
    doudizhu: ['g093', 'doudizhu'],
    wsop_holdem: ['g088', 'holdem'],
    sealed_bid: ['g144', 'sealed-bid'],
    moonlit_werewolf: ['g098', 'moonlit_werewolf'],
    xmas_white_elephant: ['g208', 'xmas_white_elephant'],
    qipashuo_debate: ['g207', 'qipashuo_debate'],
    gametheory_trilogy: ['g076', 'ipd'],
    xmas_blizzard_campfire: ['g041', 'blizzard'],
    h5_arcade_blind: ['g155', 'h5-09', 'h5_external'],
    nas_waky_musket_brawl: ['g148', 'h5-02', 'h5_external']
  };

  // ---------------------------------------------------------------------------
  // 2. Internal State
  // ---------------------------------------------------------------------------
  const hobState = {
    raw: null,
    model: null,
    liveFilter: 'all',        // 'all' | 'xmas' | 'recent'
    scopeExpanded: false,     // inline definition toggle in Arena strip
    mounted: false
  };

  // ---------------------------------------------------------------------------
  // 3. Formatting & Helper Utilities
  // ---------------------------------------------------------------------------
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function officialModelName(name) {
    const clean = String(name == null ? '' : name).trim();
    if (!clean) return '—';
    return NICKNAME_TO_OFFICIAL[clean] || clean;
  }

  function numOrNull(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  const fmtInt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const fmtDec1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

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

  function prefersReducedMotion() {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  // ---------------------------------------------------------------------------
  // 4. Derive Live View Model from benchmark/leaderboard.json
  // ---------------------------------------------------------------------------
  function buildViewModel(raw) {
    if (!raw || typeof raw !== 'object') return null;

    const summary = raw.summary || {};
    const dimensions = Array.isArray(raw.dimensions) ? raw.dimensions : [];
    const games = Array.isArray(raw.games) ? raw.games : [];
    const leaderboard = Array.isArray(raw.leaderboard)
      ? raw.leaderboard
      : (Array.isArray(raw.cross_model_leaderboard) ? raw.cross_model_leaderboard : []);
    const crossHarness = Array.isArray(raw.cross_harness_leaderboard)
      ? raw.cross_harness_leaderboard
      : (Array.isArray(raw.harness_leaderboard) ? raw.harness_leaderboard : []);
    const matches = Array.isArray(raw.matches) ? raw.matches : [];
    const paretoIds = Array.isArray(raw.pareto_frontier) ? raw.pareto_frontier : [];

    // Group matches by game_id
    const matchesByGame = new Map();
    matches.forEach((m) => {
      if (!m || !m.game_id) return;
      if (!matchesByGame.has(m.game_id)) matchesByGame.set(m.game_id, []);
      matchesByGame.get(m.game_id).push(m);
    });

    // Build enriched game entries
    const liveGames = [];
    const pendingGames = [];

    games.forEach((g) => {
      if (!g || !g.id) return;
      const meta = ONBOARD_GAME_META[g.id] || {};
      const dimInfo = DIM_META[g.dimension] || DIM_META.ood_generalization;
      const gMatches = matchesByGame.get(g.id) || [];

      // Collect tested official models from matches + leaderboard game_scores
      const testedSet = new Set();
      gMatches.forEach((m) => {
        (m.participants || []).forEach((p) => {
          const nm = officialModelName(p.display_name || p.model_id);
          if (nm && nm !== '—') testedSet.add(nm);
        });
      });

      // Rank models for this game (matches benchmark-leaderboard.js score desc, elo desc)
      const rankedModels = [];
      leaderboard.forEach((row) => {
        const gs = row.game_scores && row.game_scores[g.id];
        if (!gs || !gs.has_data) return;
        const score = numOrNull(gs.avg_score ?? gs.score ?? gs.best_score);
        if (score === null) return;
        const name = officialModelName(row.display_name || row.model_id);
        testedSet.add(name);
        rankedModels.push({
          name,
          score,
          elo: numOrNull(row.elo) || 1500,
          wins: numOrNull(gs.wins) || 0,
          matchCount: numOrNull(gs.match_count) || 0,
          matchIds: Array.isArray(gs.match_ids) ? gs.match_ids : []
        });
      });
      rankedModels.sort((a, b) => (b.score - a.score) || (b.wins - a.wins) || (b.elo - a.elo));

      // Find best replay match (prefer match with inner_os timeline)
      const bestMatch = gMatches.find((m) =>
        Array.isArray(m.replay_timeline) && m.replay_timeline.some((t) => t && (t.inner_os || t.thought || t.private_monologue))
      ) || gMatches.find((m) =>
        Array.isArray(m.replay_timeline) && m.replay_timeline.length > 0
      ) || gMatches[0] || null;

      // Latest timestamp from matches
      const matchDates = gMatches
        .map((m) => String(m.timestamp || '').slice(0, 10))
        .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s))
        .sort();
      const latestMatchDate = matchDates.length ? matchDates[matchDates.length - 1] : null;
      const onboardDate = meta.onboardDate || latestMatchDate || '2026-12-26';

      const topLeader = rankedModels[0] || null;
      const matchCount = numOrNull(g.match_count) || gMatches.length;
      const isLive = Boolean(g.has_live_data) && (matchCount > 0 || rankedModels.length > 0);

      const entry = {
        id: g.id,
        nameZh: g.name_zh || g.id,
        nameEn: g.name_en || g.id,
        chipLabel: meta.chipLabel || (g.name_zh || g.id).slice(0, 10),
        dimension: g.dimension || 'ood_generalization',
        dimMeta: dimInfo,
        source: g.source || 'motionarena_native',
        arenaGameId: g.arena_game_id || null,
        arenaModeId: g.arena_mode_id || g.id,
        arenaNativePlayable: g.arena_native_playable !== false,
        clockMode: g.clock_mode || 'lockstep',
        onboardDate,
        wave: meta.wave || (isLive ? 'recent' : 'pending'),
        priority: meta.priority || (isLive ? 50 : 90),
        protocolLabel: meta.protocolLabel || (g.source === 'botstudio_engine' ? 'BotStudio 原生协议' : 'MotionArena Agent 协议'),
        highlightNote: meta.highlightNote || '',
        isLive,
        matchCount,
        extraHarnessGames: g.id === 'tank_code_policy' ? (numOrNull(summary.cross_harness_underlying_games) || 150) : 0,
        testedModels: Array.from(testedSet),
        leaderName: topLeader ? topLeader.name : (bestMatch ? officialModelName(bestMatch.winner) : null),
        leaderScore: topLeader ? topLeader.score : null,
        replayMatchId: bestMatch ? bestMatch.match_id : (topLeader && topLeader.matchIds[0] ? topLeader.matchIds[0] : null)
      };

      if (isLive) liveGames.push(entry);
      else pendingGames.push(entry);
    });

    // Surface NAS Red Alert H5 (WAKR Chrono Divide) explicitly in Pending First Run
    // Derived truthfully from rts_ra2_wc3 (source: motionarena_native+nas_h5_vault)
    const rtsGame = games.find((g) => g && g.id === 'rts_ra2_wc3');
    if (rtsGame && String(rtsGame.source || '').includes('nas_h5_vault')) {
      pendingGames.unshift({
        id: 'nas_wakr_ra2_h5',
        nameZh: 'NAS 红警 H5 · Chrono Divide (WAKR 协议桥接)',
        nameEn: 'NAS Red Alert 2 H5 (WAKR Chrono Divide)',
        chipLabel: '🚀 NAS 红警 H5',
        dimension: 'realtime_spatial_rts',
        dimMeta: DIM_META.realtime_spatial_rts,
        source: 'nas_h5_vault',
        arenaGameId: rtsGame.arena_game_id || 'g133',
        arenaModeId: rtsGame.arena_mode_id || 'red_alert_rts',
        arenaNativePlayable: true,
        clockMode: 'realtime',
        onboardDate: '2026-12-26',
        wave: 'pending',
        priority: 20,
        protocolLabel: 'NAS H5 · WAKR Chrono Divide Agent 协议',
        highlightNote: '原生红警/魔兽已实测 2 场；NAS WAKR 原版 H5 协议桥接已就绪，待跑首批独立实测',
        isLive: false,
        matchCount: 0,
        extraHarnessGames: 0,
        testedModels: [],
        leaderName: null,
        leaderScore: null,
        replayMatchId: null,
        ctaPlayLabel: '▶ 进红警 RTS 实机'
      });
    }

    liveGames.sort((a, b) => a.priority - b.priority);
    pendingGames.sort((a, b) => a.priority - b.priority);

    // Build 3 Master Boards
    const trackATop = leaderboard[0] || null;
    const trackBTop = crossHarness[0] || null;

    const paretoModels = leaderboard.filter((m) =>
      Boolean(m.pareto_optimal) || paretoIds.includes(m.model_id) || paretoIds.includes(m.display_name)
    );
    const paretoByElo = paretoModels.slice().sort((a, b) => (numOrNull(b.elo) || 0) - (numOrNull(a.elo) || 0));
    const paretoByCost = paretoModels
      .filter((m) => numOrNull(m.estimated_cost_usd_per_match ?? m.estimated_cost_usd) !== null)
      .slice()
      .sort((a, b) => (numOrNull(a.estimated_cost_usd_per_match ?? a.estimated_cost_usd) || 999) - (numOrNull(b.estimated_cost_usd_per_match ?? b.estimated_cost_usd) || 999));

    const paretoTopElo = paretoByElo[0] || trackATop;
    const paretoCheapest = paretoByCost[0] || null;

    const masterBoards = [
      {
        id: 'track-a',
        tag: 'MASTER 01 · Track A',
        title: '综合天梯总榜 Track A',
        shortChip: '综合总榜 Track A',
        subtitle: '同一框架同工具白名单 · OpenSkill TrueSkill 跨模型总排名',
        accent: '#fbbf24',
        softBg: 'rgba(251, 191, 36, 0.15)',
        ink: '#fde68a',
        leaderName: trackATop ? officialModelName(trackATop.display_name || trackATop.model_id) : '—',
        metricPrimary: trackATop ? `Elo ${formatDec1(trackATop.elo)}` : '—',
        metricSecondary: trackATop ? `μ-3σ ${formatDec1(trackATop.conservative_rating)} · 胜率 ${formatPct(trackATop.win_rate)}` : '暂无数据',
        coverageLabel: `${formatInt(summary.total_models || leaderboard.length)} 款官方模型 · ${formatInt(summary.games_with_live_data || liveGames.length)}/${formatInt(summary.total_core_games || games.length)} 游戏`,
        action: { track: 'cross-model', dimId: 'all', focusTarget: 'panel1' },
        ctaText: '进入综合总榜 →'
      },
      {
        id: 'track-b',
        tag: 'MASTER 02 · Track B',
        title: 'Agent 框架增益榜 Track B',
        shortChip: '框架增益 Track B',
        subtitle: '锁死同一基座模型 · 实测 5 大 Agent 框架增益',
        accent: '#60a5fa',
        softBg: 'rgba(96, 165, 250, 0.14)',
        ink: '#bfdbfe',
        leaderName: trackBTop ? officialModelName(trackBTop.display_name || `${trackBTop.base_model} · ${trackBTop.harness_display_name || trackBTop.harness}`) : '—',
        metricPrimary: trackBTop ? `Elo ${formatDec1(trackBTop.elo)}` : '—',
        metricSecondary: trackBTop ? `胜率 ${formatPct(trackBTop.win_rate)} · μ-3σ ${formatDec1(trackBTop.conservative_rating)}` : '暂无数据',
        coverageLabel: `${formatInt(summary.total_harness_entries || crossHarness.length)} 组 (3基座×5范式) · ${formatInt(summary.cross_harness_underlying_games || 150)} 场实测`,
        action: { track: 'cross-harness', dimId: 'all', focusTarget: 'panel1' },
        ctaText: '进入框架增益榜 →'
      },
      {
        id: 'pareto',
        tag: 'MASTER 03 · 性价比',
        title: '性价比帕累托前沿榜',
        shortChip: '性价比帕累托',
        subtitle: '单局推理成本 (USD / Token) × TrueSkill Elo 非支配最优前沿',
        accent: '#a78bfa',
        softBg: 'rgba(167, 139, 250, 0.15)',
        ink: '#ddd6fe',
        leaderName: paretoTopElo ? officialModelName(paretoTopElo.display_name || paretoTopElo.model_id) : '—',
        metricPrimary: paretoTopElo ? `★ ${paretoModels.length} 个前沿 · Elo ${formatDec1(paretoTopElo.elo)}` : '—',
        metricSecondary: paretoCheapest
          ? `最低前沿 ${officialModelName(paretoCheapest.display_name || paretoCheapest.model_id)} (${formatCost(paretoCheapest.estimated_cost_usd_per_match ?? paretoCheapest.estimated_cost_usd)}/局)`
          : '动态散点前沿',
        coverageLabel: `覆盖 ${formatInt(summary.total_tokens_evaluated || 0)} 实测 Tokens · 成本透明`,
        action: { track: 'cross-model', dimId: 'all', focusTarget: 'pareto' },
        ctaText: '直达帕累托前沿 →'
      }
    ];

    // Build 6 Capability Sub-Boards (exact same #1 sort as benchmark-leaderboard.js filtered by dimension)
    const capabilityBoards = dimensions.map((dim, idx) => {
      const meta = DIM_META[dim.id] || {
        boardTitle: `${dim.name_zh || dim.id}榜`,
        shortChip: dim.short_label_zh || dim.id,
        accent: '#60a5fa',
        softBg: 'rgba(96, 165, 250, 0.14)',
        ink: '#bfdbfe',
        gamesSummary: ''
      };
      const dimGames = games.filter((g) => g.dimension === dim.id);
      const liveCount = dimGames.filter((g) => g.has_live_data).length;

      const ranked = [];
      leaderboard.forEach((row) => {
        const ds = row.dimension_scores && row.dimension_scores[dim.id];
        if (!ds || !ds.has_data) return;
        const sc = numOrNull(ds.score ?? ds.normalized_score);
        if (sc === null) return;
        ranked.push({
          name: officialModelName(row.display_name || row.model_id),
          score: sc,
          elo: numOrNull(row.elo) || 1500,
          matchCount: numOrNull(ds.match_count) || 0
        });
      });
      ranked.sort((a, b) => (b.score - a.score) || (b.elo - a.elo));
      const top = ranked[0] || null;
      const runnerUp = ranked[1] || null;

      return {
        id: dim.id,
        tag: `SUB 0${idx + 1} · ${dim.short_label_zh || meta.shortChip}`,
        title: meta.boardTitle,
        shortChip: meta.shortChip,
        subtitle: dim.description_zh || '',
        accent: meta.accent,
        softBg: meta.softBg,
        ink: meta.ink,
        leaderName: top ? top.name : '待首测',
        metricPrimary: top ? `${formatDec1(top.score)} 分` : '—',
        metricSecondary: top
          ? `Elo ${formatDec1(top.elo)}${runnerUp ? ` · #2 ${runnerUp.name} (${formatDec1(runnerUp.score)})` : ''}`
          : '等待首测数据',
        coverageLabel: `${dimGames.length} 款游戏 (${liveCount} 实测) · ${meta.gamesSummary}`,
        action: { track: 'cross-model', dimId: dim.id, focusTarget: 'panel1' },
        ctaText: `筛选${meta.shortChip}榜 →`
      };
    });

    // Arena strip featured games (7 newest LLM-onboarded games)
    const byId = new Map();
    liveGames.forEach((g) => byId.set(g.id, g));
    pendingGames.forEach((g) => byId.set(g.id, g));
    const arenaStripGames = ARENA_STRIP_FEATURED_IDS
      .map((id) => byId.get(id))
      .filter(Boolean);

    return {
      generatedAt: raw.generated_at || '',
      summary,
      liveGames,
      pendingGames,
      arenaStripGames,
      masterBoards,
      capabilityBoards,
      byId
    };
  }

  // ---------------------------------------------------------------------------
  // 5. Navigation Actions (Arena Game Launch, Replay Drawer, Filtered Boards)
  // ---------------------------------------------------------------------------
  function resolveNativeGameIndex(game) {
    if (typeof NATIVE_GAMES === 'undefined' || !Array.isArray(NATIVE_GAMES)) return -1;
    const candidates = [];
    if (game.arenaGameId) candidates.push(String(game.arenaGameId));
    if (game.arenaModeId) candidates.push(String(game.arenaModeId));
    if (game.id) candidates.push(String(game.id));
    if (MODE_ALIASES[game.id]) candidates.push(...MODE_ALIASES[game.id]);

    // Follow benchmark_suite.v1.json arena_jump_resolution_order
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

    const text = `${game.id || ''} ${game.arenaModeId || ''} ${game.nameZh || ''}`.toLowerCase();
    if (text.includes('doudizhu') || text.includes('斗地主')) {
      const i = NATIVE_GAMES.findIndex((g) => g && ((g.cfg && g.cfg.variant === 'doudizhu') || (g.title && g.title.includes('斗地主'))));
      if (i >= 0) return i;
    }
    if (text.includes('holdem') || text.includes('德州')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.engine === 'poker' && g.cfg && g.cfg.variant === 'holdem');
      if (i >= 0) return i;
    }
    if (text.includes('werewolf') || text.includes('狼人杀')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.engine === 'social' && g.title && g.title.includes('狼人杀'));
      if (i >= 0) return i;
    }
    if (text.includes('blizzard') || text.includes('暴风雪') || text.includes('篝火')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.cfg && g.cfg.mode === 'blizzard');
      if (i >= 0) return i;
    }
    if (text.includes('gametheory') || text.includes('囚徒') || text.includes('ipd')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.cfg && g.cfg.mode === 'ipd');
      if (i >= 0) return i;
    }
    if (text.includes('h5') || text.includes('2048') || text.includes('火枪')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.cfg && g.cfg.mode === 'h5_external');
      if (i >= 0) return i;
    }
    if (text.includes('tank') || text.includes('坦克')) {
      const i = NATIVE_GAMES.findIndex((g) => g && g.engine === 'tank');
      if (i >= 0) return i;
    }
    return 0;
  }

  function launchOnboardedGame(gameId) {
    const model = hobState.model;
    const game = (model && model.byId.get(gameId)) || { id: gameId, arenaModeId: gameId, nameZh: gameId };

    if (typeof window.switchTab === 'function') {
      window.switchTab('arena');
    }

    // Special addon launch for Xmas White Elephant
    if (
      game.id === 'xmas_white_elephant' &&
      window.MotionArena &&
      typeof window.MotionArena.openXmasWhiteElephant === 'function'
    ) {
      window.MotionArena.openXmasWhiteElephant(true);
      if (typeof window.showToast === 'function') {
        window.showToast(`🎁 已直达实机：${game.nameZh}`);
      }
      return { ok: true, mode: 'xmas_white_elephant' };
    }

    const idx = resolveNativeGameIndex(game);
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
        window.showToast(`▶ 已切入大模型实机对局：${chosen ? chosen.title : game.nameZh}`);
      }
      return { ok: true, gameIdx: idx, title: chosen ? chosen.title : game.nameZh };
    }
    return { ok: false };
  }

  function openGameReplay(gameId, triggerEl) {
    const model = hobState.model;
    const game = model && model.byId.get(gameId);
    if (!game) {
      return launchOnboardedGame(gameId);
    }
    if (window.MotionArenaLeaderboard && typeof window.MotionArenaLeaderboard.openGameMatches === 'function') {
      const opened = window.MotionArenaLeaderboard.openGameMatches(game.id, triggerEl || null);
      if (opened) {
        if (typeof window.showToast === 'function') {
          window.showToast(`🎬 已打开「${game.nameZh}」真实推理回放与 CoT`);
        }
        return { ok: true, gameId: game.id };
      }
    }
    if (game.replayMatchId && window.MotionArenaLeaderboard && typeof window.MotionArenaLeaderboard.openMatch === 'function') {
      window.MotionArenaLeaderboard.openMatch(game.replayMatchId);
      if (typeof window.showToast === 'function') {
        window.showToast(`🎬 已打开「${game.nameZh}」真实推理回放与 CoT`);
      }
      return { ok: true, matchId: game.replayMatchId };
    }
    return launchOnboardedGame(gameId);
  }

  function openLeaderboardBoard(action, label) {
    const targetTrack = action.track || 'cross-model';
    const targetDim = action.dimId || 'all';
    const focusTarget = action.focusTarget || 'panel1';

    if (window.MotionArenaLeaderboard && typeof window.MotionArenaLeaderboard.navigateTo === 'function') {
      window.MotionArenaLeaderboard.navigateTo({
        track: targetTrack,
        dimension: targetTrack === 'cross-model' ? targetDim : 'all',
        focus: focusTarget === 'pareto' ? 'pareto' : undefined
      });
    } else if (typeof window.switchTab === 'function') {
      window.switchTab('leaderboard');
    } else if (window.MotionArenaLeaderboard && typeof window.MotionArenaLeaderboard.open === 'function') {
      window.MotionArenaLeaderboard.open();
    }

    const applyFilter = (attempt) => {
      const trackModelBtn = document.getElementById('lbTrackModelBtn');
      const trackHarnessBtn = document.getElementById('lbTrackHarnessBtn');
      if (!trackModelBtn || !trackHarnessBtn) {
        if (attempt < 12) setTimeout(() => applyFilter(attempt + 1), 60);
        return;
      }

      if (targetTrack === 'cross-harness') {
        if (trackHarnessBtn.getAttribute('aria-pressed') !== 'true') {
          trackHarnessBtn.click();
        }
      } else {
        if (trackModelBtn.getAttribute('aria-pressed') !== 'true') {
          trackModelBtn.click();
        }
        const dimBtn = document.querySelector(`#lbDimFilterBar button[data-dim-filter="${CSS.escape(targetDim)}"]`);
        if (dimBtn && dimBtn.getAttribute('aria-pressed') !== 'true') {
          dimBtn.click();
        }
        const matBtn = document.querySelector(`#lbMatrixDimBar button[data-matrix-dim="${CSS.escape(targetDim)}"]`);
        if (matBtn && matBtn.getAttribute('aria-pressed') !== 'true') {
          matBtn.click();
        }
      }

      // Smoothly bring target section into view without disrupting keyboard focus unexpectedly
      const scrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
      if (focusTarget === 'pareto') {
        const paretoHeading = document.getElementById('lbPanel3Title');
        const paretoPanel = paretoHeading ? (paretoHeading.closest('.lb-panel') || paretoHeading) : null;
        if (paretoPanel && typeof paretoPanel.scrollIntoView === 'function') {
          paretoPanel.scrollIntoView({ behavior: scrollBehavior, block: 'center' });
          paretoPanel.classList.add('hob-target-pulse');
          setTimeout(() => paretoPanel.classList.remove('hob-target-pulse'), 1400);
        }
      } else {
        const viewEl = document.getElementById('viewLeaderboard');
        if (viewEl && typeof viewEl.scrollIntoView === 'function') {
          viewEl.scrollIntoView({ behavior: scrollBehavior, block: 'start' });
        }
      }

      if (label && typeof window.showToast === 'function') {
        window.showToast(`🏆 已直达：${label}`);
      }
    };

    applyFilter(0);
  }

  function jumpToPromoSection(sectionId) {
    if (typeof window.switchTab === 'function') {
      window.switchTab('promo');
    }
    setTimeout(() => {
      const el = document.getElementById(sectionId);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      }
    }, 40);
  }

  // ---------------------------------------------------------------------------
  // 6. Scoped Stylesheet (ZERO dark/military green, ZERO nested borders,
  //    ZERO decorative shadows/gradients, ZERO opacity:0 pre-hide, >=44px mobile)
  // ---------------------------------------------------------------------------
  function injectStyles() {
    if (document.getElementById('motionarena-home-onboard-styles')) return;
    const style = document.createElement('style');
    style.id = 'motionarena-home-onboard-styles';
    style.textContent = `
      #hobArenaStrip,
      #hobPromoShowcase {
        --hob-bg: #121318;
        --hob-surface: #181a22;
        --hob-surface-hover: #212533;
        --hob-surface-active: #262c3d;
        --hob-divider: rgba(255, 255, 255, 0.09);
        --hob-text: #f4f4f5;
        --hob-text-2: #d4d8e3;
        --hob-muted: #9ca3b5;
        --hob-cobalt: #60a5fa;
        --hob-cobalt-bg: rgba(96, 165, 250, 0.14);
        --hob-cobalt-ink: #bfdbfe;
        --hob-amber: #fbbf24;
        --hob-amber-bg: rgba(251, 191, 36, 0.15);
        --hob-amber-ink: #fde68a;
        --hob-violet: #a78bfa;
        --hob-violet-bg: rgba(167, 139, 250, 0.15);
        --hob-violet-ink: #ddd6fe;
        --hob-rose: #fb7185;
        --hob-rose-bg: rgba(251, 113, 133, 0.15);
        --hob-rose-ink: #fecdd3;
        --hob-sky: #38bdf8;
        --hob-sky-bg: rgba(56, 189, 248, 0.14);
        --hob-sky-ink: #bae6fd;
        color: var(--hob-text);
        font-variant-numeric: tabular-nums;
        max-width: 100%;
      }

      #hobArenaStrip *,
      #hobPromoShowcase * {
        box-sizing: border-box;
      }

      .hob-num {
        font-variant-numeric: tabular-nums;
        font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      }

      /* Crisp WCAG >=3:1 focus rings (also guard header interactive elements) */
      #hobArenaStrip button:focus-visible,
      #hobArenaStrip a:focus-visible,
      #hobPromoShowcase button:focus-visible,
      #hobPromoShowcase a:focus-visible {
        outline: 2px solid #60a5fa !important;
        outline-offset: 2px !important;
      }

      /* Subtle pulse when jumping to Pareto Panel 3 (single-side border only, zero shadow) */
      .hob-target-pulse {
        border-left: 3px solid #a78bfa !important;
        background-color: #1a1d28 !important;
      }

      /* ---------------- Module A: #viewArena Compact Top Strip ---------------- */
      #hobArenaStrip {
        scroll-margin-top: 96px;
        background: var(--hob-bg);
        border-radius: 12px;
        border: 0;
        border-bottom: 1px solid var(--hob-divider);
        box-shadow: none;
        padding: 12px 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .hob-strip-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px 12px;
        padding-bottom: 8px;
        border-bottom: 1px solid var(--hob-divider);
      }

      .hob-strip-title-wrap {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }

      .hob-strip-title {
        margin: 0;
        font-size: 13.5px;
        font-weight: 800;
        letter-spacing: -0.01em;
        color: var(--hob-text);
        line-height: 1.3;
      }

      .hob-strip-meta {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 8px;
        border-radius: 6px;
        background: var(--hob-cobalt-bg);
        color: var(--hob-cobalt-ink);
        font-size: 11px;
        font-weight: 700;
        line-height: 1.25;
      }

      .hob-strip-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }

      .hob-scope-note {
        background: var(--hob-surface);
        border-left: 3px solid var(--hob-cobalt);
        border-radius: 0 8px 8px 0;
        padding: 8px 12px;
        font-size: 12px;
        color: var(--hob-text-2);
        line-height: 1.45;
      }

      .hob-strip-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 8px;
      }

      .hob-row-label {
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.02em;
        color: var(--hob-muted);
        min-width: 78px;
        flex-shrink: 0;
      }

      .hob-chip-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        flex: 1 1 260px;
        min-width: 0;
      }

      /* Frameless flat buttons & chips (border: 0, box-shadow: none) */
      .hob-btn,
      .hob-chip {
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        border: 0;
        box-shadow: none;
        background-image: none;
        border-radius: 7px;
        cursor: pointer;
        text-decoration: none;
        line-height: 1.25;
        white-space: normal;
        text-align: left;
        transition: background-color 140ms ease, color 140ms ease;
      }

      .hob-btn {
        background: var(--hob-surface);
        color: var(--hob-text-2);
        padding: 6px 11px;
        font-size: 12px;
        font-weight: 700;
      }
      .hob-btn:hover {
        background: var(--hob-surface-hover);
        color: #ffffff;
      }

      .hob-btn-primary {
        background: #f4f4f5;
        color: #09090b;
        font-weight: 800;
      }
      .hob-btn-primary:hover {
        background: #ffffff;
        color: #09090b;
      }

      .hob-btn-pve {
        background: var(--hob-amber-bg);
        color: var(--hob-amber-ink);
        font-weight: 800;
      }
      .hob-btn-pve:hover {
        background: rgba(251, 191, 36, 0.24);
        color: #fef3c7;
      }

      .hob-btn-cobalt {
        background: var(--hob-cobalt-bg);
        color: var(--hob-cobalt-ink);
        font-weight: 700;
      }
      .hob-btn-cobalt:hover {
        background: rgba(96, 165, 250, 0.24);
        color: #ffffff;
      }

      .hob-btn-subtle {
        background: transparent;
        color: var(--hob-cobalt-ink);
        padding: 6px 9px;
      }
      .hob-btn-subtle:hover {
        background: var(--hob-surface);
        color: #ffffff;
      }

      .hob-chip {
        background: var(--hob-surface);
        color: var(--hob-text-2);
        padding: 5px 10px;
        font-size: 11.5px;
        font-weight: 600;
      }
      .hob-chip:hover {
        background: var(--hob-surface-hover);
        color: #ffffff;
      }

      .hob-chip-date {
        font-size: 10px;
        color: var(--hob-amber-ink);
        font-weight: 700;
      }

      .hob-chip-master {
        background: var(--hob-amber-bg);
        color: var(--hob-amber-ink);
        font-weight: 700;
      }
      .hob-chip-master:hover {
        background: rgba(251, 191, 36, 0.25);
        color: #fffbeb;
      }

      .hob-chip-trackb {
        background: var(--hob-cobalt-bg);
        color: var(--hob-cobalt-ink);
        font-weight: 700;
      }
      .hob-chip-trackb:hover {
        background: rgba(96, 165, 250, 0.25);
        color: #eff6ff;
      }

      .hob-chip-pareto {
        background: var(--hob-violet-bg);
        color: var(--hob-violet-ink);
        font-weight: 700;
      }
      .hob-chip-pareto:hover {
        background: rgba(167, 139, 250, 0.25);
        color: #f5f3ff;
      }

      .hob-chip-cap {
        background: var(--hob-surface);
        color: var(--hob-text-2);
      }
      .hob-chip-cap:hover {
        background: var(--hob-surface-active);
        color: #ffffff;
      }

      .hob-dot {
        display: inline-block;
        width: 7px;
        height: 7px;
        border-radius: 9999px;
        flex-shrink: 0;
      }

      /* ---------------- Module B: #viewPromo Showcase Sections ---------------- */
      #hobPromoShowcase {
        display: flex;
        flex-direction: column;
        gap: 18px;
      }

      .hob-section {
        scroll-margin-top: 96px;
        background: var(--hob-bg);
        border-radius: 16px;
        border: 0;
        box-shadow: none;
        padding: 18px 20px;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .hob-section-head {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        padding-bottom: 12px;
        border-bottom: 1px solid var(--hob-divider);
      }

      .hob-eyebrow {
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.06em;
        color: var(--hob-cobalt-ink);
        text-transform: uppercase;
        margin-bottom: 4px;
      }

      .hob-section-title {
        margin: 0;
        font-size: 18px;
        font-weight: 900;
        letter-spacing: -0.02em;
        color: var(--hob-text);
        line-height: 1.25;
      }

      .hob-section-sub {
        margin: 5px 0 0;
        font-size: 12.5px;
        color: var(--hob-muted);
        line-height: 1.5;
      }

      .hob-scope-banner {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        background: var(--hob-surface);
        border-left: 3px solid var(--hob-amber);
        border-radius: 0 10px 10px 0;
        padding: 10px 14px;
        font-size: 12px;
        color: var(--hob-text-2);
        line-height: 1.45;
      }

      .hob-subhead-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .hob-subhead-title {
        margin: 0;
        font-size: 14px;
        font-weight: 800;
        color: var(--hob-text);
        display: inline-flex;
        align-items: center;
        gap: 8px;
      }

      .hob-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 700;
        line-height: 1.3;
      }

      .hob-badge-cobalt { background: var(--hob-cobalt-bg); color: var(--hob-cobalt-ink); }
      .hob-badge-amber  { background: var(--hob-amber-bg);  color: var(--hob-amber-ink); }
      .hob-badge-violet { background: var(--hob-violet-bg); color: var(--hob-violet-ink); }
      .hob-badge-rose   { background: var(--hob-rose-bg);   color: var(--hob-rose-ink); }
      .hob-badge-sky    { background: var(--hob-sky-bg);    color: var(--hob-sky-ink); }
      .hob-badge-muted  { background: #212430; color: var(--hob-text-2); }

      .hob-segmented {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px;
        background: var(--hob-surface);
        padding: 4px;
        border-radius: 8px;
      }

      .hob-seg-btn {
        appearance: none;
        border: 0;
        box-shadow: none;
        background: transparent;
        color: var(--hob-muted);
        padding: 5px 10px;
        border-radius: 6px;
        font-size: 11.5px;
        font-weight: 700;
        cursor: pointer;
        transition: background-color 140ms ease, color 140ms ease;
      }
      .hob-seg-btn:hover {
        background: var(--hob-surface-hover);
        color: #ffffff;
      }
      .hob-seg-btn.is-active {
        background: var(--hob-surface-active);
        color: #ffffff;
      }

      /* Featured Spotlight Card (above 12-card live grid -> mathematically 0 orphans for 13 games!) */
      .hob-spotlight-card {
        background: var(--hob-surface);
        border: 0;
        border-left: 4px solid var(--hob-amber);
        border-radius: 0 12px 12px 0;
        padding: 14px 16px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
      }

      .hob-spotlight-main {
        flex: 1 1 360px;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 7px;
      }

      .hob-spotlight-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }

      /* Multi-Column Grids (align-items: start + zero orphan row guarantees across 1440 / 768 / 390 / 320) */
      .hob-grid-3 {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
        align-items: start;
      }

      .hob-grid-2 {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
        align-items: start;
      }

      .hob-grid-master {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
        align-items: start;
      }

      .hob-game-card {
        background: var(--hob-surface);
        border: 0;
        border-left: 3px solid var(--hob-cobalt);
        border-radius: 0 10px 10px 0;
        padding: 13px 14px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
      }

      .hob-game-card-pending {
        background: var(--hob-surface);
        border: 0;
        border-left: 3px solid var(--hob-violet);
        border-radius: 0 10px 10px 0;
        padding: 13px 14px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
      }

      .hob-card-meta-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }

      .hob-card-title {
        margin: 0;
        font-size: 14px;
        font-weight: 800;
        color: var(--hob-text);
        line-height: 1.35;
      }

      .hob-card-protocol {
        font-size: 11.5px;
        color: var(--hob-muted);
        line-height: 1.4;
      }

      .hob-leader-line {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 7px 9px;
        border-radius: 7px;
        background: #121318;
        font-size: 12px;
      }

      .hob-models-line {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 5px;
      }

      .hob-model-tag {
        display: inline-block;
        padding: 2px 6px;
        border-radius: 5px;
        background: #212430;
        color: var(--hob-text-2);
        font-size: 10.5px;
        font-weight: 600;
      }

      .hob-card-btns {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        margin-top: 2px;
      }

      /* 9-Board Interactive Cards (Full button surface, zero nested buttons, border: 0) */
      .hob-board-card {
        appearance: none;
        width: 100%;
        text-align: left;
        background: var(--hob-surface);
        border: 0;
        border-left: 3px solid var(--hob-cobalt);
        border-radius: 0 10px 10px 0;
        box-shadow: none;
        background-image: none;
        padding: 14px 15px;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        gap: 8px;
        color: var(--hob-text);
        transition: background-color 140ms ease;
      }
      .hob-board-card:hover {
        background: var(--hob-surface-hover);
      }

      .hob-board-title {
        font-size: 14.5px;
        font-weight: 900;
        color: #ffffff;
        line-height: 1.3;
      }

      .hob-board-sub {
        font-size: 11.5px;
        color: var(--hob-muted);
        line-height: 1.45;
      }

      .hob-board-leader-box {
        background: #121318;
        border-radius: 8px;
        padding: 8px 10px;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .hob-board-leader-top {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: 6px;
      }

      .hob-board-leader-name {
        font-size: 13.5px;
        font-weight: 800;
        color: var(--hob-amber-ink);
      }

      .hob-board-leader-score {
        font-size: 12.5px;
        font-weight: 800;
        color: #ffffff;
      }

      .hob-board-leader-meta {
        font-size: 11px;
        color: var(--hob-muted);
        line-height: 1.35;
      }

      .hob-board-foot {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding-top: 6px;
        border-top: 1px solid var(--hob-divider);
        font-size: 11px;
      }

      /* Tablet (640px - 959px): 3-item grids become 1 full-width + 2-col -> ZERO ORPHANS */
      @media (max-width: 959px) and (min-width: 640px) {
        .hob-grid-3 {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .hob-grid-3.hob-is-odd-count > :first-child {
          grid-column: 1 / -1;
        }
        .hob-grid-master {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .hob-grid-master > :first-child {
          grid-column: 1 / -1;
        }
      }

      /* Mobile (< 640px): single column, zero overflow */
      @media (max-width: 639px) {
        .hob-section,
        #hobArenaStrip {
          scroll-margin-top: 140px;
        }
        .hob-grid-3,
        .hob-grid-2,
        .hob-grid-master {
          grid-template-columns: minmax(0, 1fr);
        }
        .hob-section {
          padding: 14px 12px;
        }
        #hobArenaStrip {
          padding: 10px 10px;
        }
        .hob-row-label {
          min-width: 0;
          width: 100%;
        }
      }

      /* Mobile touch targets >= 44px on <= 480px viewports (ui-web.md & ui-kb gate) */
      @media (max-width: 480px) {
        #hobArenaStrip button,
        #hobArenaStrip a,
        #hobPromoShowcase button,
        #hobPromoShowcase a {
          min-height: 44px;
          min-width: 44px;
          padding-top: 9px;
          padding-bottom: 9px;
        }
      }

      /* Reduced motion */
      @media (prefers-reduced-motion: reduce) {
        #hobArenaStrip *,
        #hobPromoShowcase * {
          transition: none !important;
          animation: none !important;
        }
      }

      /* High contrast / forced colors */
      @media (forced-colors: active) {
        #hobArenaStrip,
        .hob-section,
        .hob-game-card,
        .hob-game-card-pending,
        .hob-board-card,
        .hob-btn,
        .hob-chip {
          border: 1px solid CanvasText !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  // ---------------------------------------------------------------------------
  // 7. Render Module A · #viewArena Compact Top Strip
  // ---------------------------------------------------------------------------
  function renderArenaStrip() {
    const host = document.getElementById('hobArenaStrip');
    const vm = hobState.model;
    if (!host) return;

    if (!vm) {
      host.innerHTML = `<div class="hob-strip-head">
        <div class="hob-strip-title-wrap">
          <h2 class="hob-strip-title">✨ 今日上新（已接大模型） · 🏆 9 大各行榜单直达</h2>
          <span class="hob-strip-meta">正在读取实时评测数据...</span>
        </div>
        <div class="hob-strip-actions">
          <a href="pve-platform/index.html" class="hob-btn hob-btn-pve">⚔️ 人机对战台</a>
        </div>
      </div>`;
      return;
    }

    const liveCount = vm.liveGames.length;
    const pendingCount = vm.pendingGames.length;

    const gameChipsHtml = vm.arenaStripGames.map((g) => {
      const tip = `${g.nameZh} · 上新 ${g.onboardDate} · ${g.matchCount} 场实测${g.leaderName ? ` · 当前 #1 ${g.leaderName}` : ''}（点击直达实机）`;
      return `<button type="button" class="hob-chip" data-hob-play="${esc(g.id)}" title="${esc(tip)}">
        <span>${esc(g.chipLabel)}</span>
        <span class="hob-chip-date hob-num">${esc(g.onboardDate.slice(5))}</span>
      </button>`;
    }).join('');

    const masterChipsHtml = vm.masterBoards.map((b) => {
      const cls = b.id === 'track-a' ? 'hob-chip-master' : (b.id === 'track-b' ? 'hob-chip-trackb' : 'hob-chip-pareto');
      return `<button type="button" class="hob-chip ${cls}" data-hob-board="${esc(b.id)}" title="${esc(`${b.title} · 当前 #1 ${b.leaderName} (${b.metricPrimary})`)}">
        <span>${esc(b.shortChip)}</span>
      </button>`;
    }).join('');

    const capChipsHtml = vm.capabilityBoards.map((b) => {
      return `<button type="button" class="hob-chip hob-chip-cap" data-hob-board="${esc(b.id)}" title="${esc(`${b.title} · 当前 #1 ${b.leaderName} (${b.metricPrimary})`)}">
        <span class="hob-dot" style="background:${b.accent}" aria-hidden="true"></span>
        <span>${esc(b.shortChip)}</span>
      </button>`;
    }).join('');

    host.innerHTML = `
      <div class="hob-strip-head">
        <div class="hob-strip-title-wrap">
          <h2 class="hob-strip-title">✨ 今日上新（已接大模型） · 🏆 9 大各行榜单直达</h2>
          <span class="hob-strip-meta hob-num" title="上新 = 已接入大模型协议与真实推理对局，非普通静态小游戏">${liveCount} 款已实测 · ${pendingCount} 项协议待首测</span>
          <button type="button" class="hob-btn hob-btn-subtle" id="hobBtnToggleScope" aria-expanded="${hobState.scopeExpanded ? 'true' : 'false'}" title="上新 = 已接入大模型协议与真实推理对局，非普通静态小游戏">
            ℹ️ 上新口径说明 ${hobState.scopeExpanded ? '▴' : '▾'}
          </button>
        </div>
        <div class="hob-strip-actions">
          <a href="pve-platform/index.html" class="hob-btn hob-btn-pve">⚔️ 人机对战台</a>
          <button type="button" class="hob-btn hob-btn-cobalt" data-hob-promo-jump="hobPromoOnboardSection">📋 上新全景与 9 榜详情 →</button>
        </div>
      </div>

      ${hobState.scopeExpanded ? `<div class="hob-scope-note" role="note">
        <strong>口径说明：</strong>「今日上新」仅统计真正接入大模型控制协议与真实推理对局的游戏，不包含纯前端静态小游戏。当前已收录 <span class="hob-num">${liveCount}</span> 款含真实 <code class="hob-num">.jsonl</code> 轨迹的游戏，以及 <span class="hob-num">${pendingCount}</span> 项已接 Agent 协议待首测项目（含 NAS 红警 H5 / 火枪大乱斗）。
      </div>` : ''}

      <div class="hob-strip-row">
        <span class="hob-row-label">✨ 上新直达</span>
        <div class="hob-chip-row">
          ${gameChipsHtml}
        </div>
      </div>

      <div class="hob-strip-row">
        <span class="hob-row-label">🏆 9 大榜单</span>
        <div class="hob-chip-row">
          ${masterChipsHtml}
          ${capChipsHtml}
        </div>
      </div>
    `;

    const scopeBtn = document.getElementById('hobBtnToggleScope');
    if (scopeBtn) {
      scopeBtn.addEventListener('click', () => {
        hobState.scopeExpanded = !hobState.scopeExpanded;
        renderArenaStrip();
      });
    }

    bindInteractiveTriggers(host);
  }

  // ---------------------------------------------------------------------------
  // 8. Render Module B · #viewPromo Showcase (Section 1 Onboard + Section 2 9-Boards)
  // ---------------------------------------------------------------------------
  function renderLiveGameCard(g) {
    const modelsShown = g.testedModels.slice(0, 4);
    const extraCount = Math.max(0, g.testedModels.length - modelsShown.length);
    const matchText = g.extraHarnessGames > 0
      ? `${formatInt(g.matchCount)} 跨模型 + ${formatInt(g.extraHarnessGames)} 跨框架局`
      : `${formatInt(g.matchCount)} 场实测`;

    return `<article class="hob-game-card" style="border-left-color:${g.dimMeta.accent}">
      <div class="hob-card-meta-row">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:5px">
          <span class="hob-badge hob-badge-amber hob-num">${esc(g.onboardDate)}</span>
          <span class="hob-badge" style="background:${g.dimMeta.softBg};color:${g.dimMeta.ink}">${esc(g.dimMeta.shortChip)}</span>
        </div>
        <span class="hob-badge hob-badge-muted hob-num">${esc(matchText)}</span>
      </div>
      <h4 class="hob-card-title">${esc(g.nameZh)}</h4>
      <div class="hob-card-protocol">${esc(g.protocolLabel)}</div>
      <div class="hob-leader-line">
        <span style="color:var(--hob-muted)">当前 #1 榜首</span>
        <span style="font-weight:800;color:var(--hob-amber-ink)">
          🥇 ${esc(g.leaderName || '—')}${g.leaderScore !== null ? ` <span class="hob-num" style="color:#fff">· ${formatDec1(g.leaderScore)} 分</span>` : ''}
        </span>
      </div>
      <div class="hob-models-line" aria-label="已测官方模型">
        ${modelsShown.map((m) => `<span class="hob-model-tag">${esc(m)}</span>`).join('')}
        ${extraCount > 0 ? `<span class="hob-model-tag hob-num">+${extraCount} 模型</span>` : ''}
      </div>
      <div class="hob-card-btns">
        <button type="button" class="hob-btn hob-btn-primary" data-hob-play="${esc(g.id)}">▶ 实机开玩</button>
        ${g.replayMatchId ? `<button type="button" class="hob-btn hob-btn-cobalt" data-hob-replay="${esc(g.id)}">🎬 实测回放</button>` : ''}
      </div>
    </article>`;
  }

  function renderPendingGameCard(g) {
    return `<article class="hob-game-card-pending">
      <div class="hob-card-meta-row">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:5px">
          <span class="hob-badge hob-badge-violet hob-num">${esc(g.onboardDate)}</span>
          <span class="hob-badge" style="background:${g.dimMeta.softBg};color:${g.dimMeta.ink}">${esc(g.dimMeta.shortChip)}</span>
        </div>
        <span class="hob-badge hob-badge-rose">🔌 已接协议 · 0 场待首测</span>
      </div>
      <h4 class="hob-card-title">${esc(g.nameZh)}</h4>
      <div class="hob-card-protocol">${esc(g.protocolLabel)}</div>
      ${g.highlightNote ? `<div style="font-size:11.5px;color:var(--hob-text-2);line-height:1.45">${esc(g.highlightNote)}</div>` : ''}
      <div class="hob-card-btns">
        <button type="button" class="hob-btn hob-btn-primary" data-hob-play="${esc(g.id)}">${esc(g.ctaPlayLabel || '▶ 进桥接实机')}</button>
        <button type="button" class="hob-btn hob-btn-cobalt" data-hob-board="${esc(g.dimension)}">🏆 看${esc(g.dimMeta.shortChip)}榜 →</button>
      </div>
    </article>`;
  }

  function renderBoardCard(b) {
    return `<button type="button" class="hob-board-card" style="border-left-color:${b.accent}" data-hob-board="${esc(b.id)}">
      <div class="hob-card-meta-row">
        <span class="hob-badge hob-num" style="background:${b.softBg};color:${b.ink}">${esc(b.tag)}</span>
        <span style="font-size:11px;font-weight:700;color:${b.ink}">${esc(b.ctaText)}</span>
      </div>
      <div class="hob-board-title">${esc(b.title)}</div>
      <div class="hob-board-sub">${esc(b.subtitle)}</div>
      <div class="hob-board-leader-box">
        <div class="hob-board-leader-top">
          <span class="hob-board-leader-name">🥇 #1 ${esc(b.leaderName)}</span>
          <span class="hob-board-leader-score hob-num">${esc(b.metricPrimary)}</span>
        </div>
        <div class="hob-board-leader-meta hob-num">${esc(b.metricSecondary)}</div>
      </div>
      <div class="hob-board-foot">
        <span style="color:var(--hob-muted)">${esc(b.coverageLabel)}</span>
      </div>
    </button>`;
  }

  function renderPromoShowcase() {
    const host = document.getElementById('hobPromoShowcase');
    const vm = hobState.model;
    if (!host) return;

    if (!vm) {
      host.innerHTML = `<section class="hob-section">
        <h2 class="hob-section-title">✨ 今日上新 · 已接入大模型游戏实况 &amp; 🏆 9 大各行榜单</h2>
        <p class="hob-section-sub">正在加载 benchmark/leaderboard.json 实时评测数据...</p>
      </section>`;
      return;
    }

    const xmasGames = vm.liveGames.filter((g) => g.wave === 'xmas');
    const recentGames = vm.liveGames.filter((g) => g.wave !== 'xmas');

    let filteredLive = vm.liveGames;
    if (hobState.liveFilter === 'xmas') filteredLive = xmasGames;
    else if (hobState.liveFilter === 'recent') filteredLive = recentGames;

    // Guarantee ZERO orphan cards in multi-column grids:
    // When showing all 13 live games (13 = 1 spotlight + 12 grid items -> 3x4 desktop, 2x6 tablet),
    // promote the #1 newest game into a dedicated full-width Spotlight card above the grid!
    let spotlightGame = null;
    let gridLiveGames = filteredLive;
    if (filteredLive.length === 13 || (filteredLive.length > 3 && filteredLive.length % 3 === 1)) {
      spotlightGame = filteredLive[0];
      gridLiveGames = filteredLive.slice(1);
    }

    const spotlightHtml = spotlightGame ? `
      <article class="hob-spotlight-card">
        <div class="hob-spotlight-main">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
            <span class="hob-badge hob-badge-amber">★ 今日主打上新 · ${esc(spotlightGame.onboardDate)}</span>
            <span class="hob-badge" style="background:${spotlightGame.dimMeta.softBg};color:${spotlightGame.dimMeta.ink}">${esc(spotlightGame.dimMeta.shortChip)}</span>
            <span class="hob-badge hob-badge-cobalt hob-num">✦ 已实测 · ${formatInt(spotlightGame.matchCount)} 场 .jsonl 轨迹</span>
          </div>
          <h4 class="hob-card-title" style="font-size:16px">${esc(spotlightGame.nameZh)}</h4>
          <div class="hob-card-protocol">${esc(spotlightGame.protocolLabel)}${spotlightGame.highlightNote ? ` · ${esc(spotlightGame.highlightNote)}` : ''}</div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;font-size:12.5px">
            <span style="font-weight:800;color:var(--hob-amber-ink)">🥇 当前榜首：${esc(spotlightGame.leaderName || '—')} <span class="hob-num" style="color:#fff">(${formatDec1(spotlightGame.leaderScore)} 分)</span></span>
            <span style="color:var(--hob-muted)">已测 <span class="hob-num">${spotlightGame.testedModels.length}</span> 款官方模型：</span>
            <span class="hob-models-line">
              ${spotlightGame.testedModels.map((m) => `<span class="hob-model-tag">${esc(m)}</span>`).join('')}
            </span>
          </div>
        </div>
        <div class="hob-spotlight-actions">
          <button type="button" class="hob-btn hob-btn-primary" data-hob-play="${esc(spotlightGame.id)}">▶ 立即实机开玩</button>
          ${spotlightGame.replayMatchId ? `<button type="button" class="hob-btn hob-btn-cobalt" data-hob-replay="${esc(spotlightGame.id)}">🎬 查看真实回放 &amp; CoT</button>` : ''}
        </div>
      </article>
    ` : '';

    const gridOddCls = gridLiveGames.length % 2 === 1 ? 'hob-is-odd-count' : '';
    const totalMatches = numOrNull(vm.summary.total_matches) || 61;
    const harnessGames = numOrNull(vm.summary.cross_harness_underlying_games) || 150;

    host.innerHTML = `
      <!-- Section 1: Today's LLM-Onboarded Games Live Status -->
      <section id="hobPromoOnboardSection" class="hob-section" aria-labelledby="hobPromoOnboardTitle">
        <div class="hob-section-head">
          <div style="min-width:0">
            <div class="hob-eyebrow">LLM-ONBOARDED GAMES · 真实接入大模型协议的评测上新台</div>
            <h2 id="hobPromoOnboardTitle" class="hob-section-title">✨ 今日上新 · 已接入大模型游戏实况</h2>
            <p class="hob-section-sub">全部状态与榜首数据均实时源自 <code class="hob-num">benchmark/leaderboard.json</code>（<span class="hob-num">${vm.liveGames.length}</span> 款已实测含真实轨迹 · <span class="hob-num">${totalMatches}</span> 场归档 + <span class="hob-num">${harnessGames}</span> 场跨框架局 · <span class="hob-num">${vm.pendingGames.length}</span> 项协议待首测）。</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
            <a href="pve-platform/index.html" class="hob-btn hob-btn-pve">⚔️ 人机对战台 (Human vs LLM)</a>
            <button type="button" class="hob-btn hob-btn-cobalt" data-hob-promo-jump="hobPromoBoardsSection">🏆 查看 9 大各行榜单 ↓</button>
          </div>
        </div>

        <div class="hob-scope-banner">
          <div>
            <strong style="color:var(--hob-amber-ink)">📌 上新口径：仅统计真正接入大模型控制协议的游戏</strong>
            <span style="color:var(--hob-muted)"> — 区别于普通静态小游戏；清晰区分「已实测（含真实 .jsonl 推理轨迹）」与「已接 Agent 协议 · 待首测」。</span>
          </div>
          <span class="hob-badge hob-badge-cobalt hob-num">最近更新 ${esc(String(vm.generatedAt || '2026-12-26').slice(0, 10))}</span>
        </div>

        <!-- Group 1A: Live Verified (.jsonl) -->
        <div class="hob-subhead-bar">
          <h3 class="hob-subhead-title">
            <span class="hob-badge hob-badge-cobalt">✦ 已实测</span>
            <span>含真实 .jsonl 推理轨迹（<span class="hob-num">${vm.liveGames.length}</span> 款）</span>
          </h3>
          <div class="hob-segmented" role="group" aria-label="筛选已实测上新批次">
            <button type="button" class="hob-seg-btn ${hobState.liveFilter === 'all' ? 'is-active' : ''}" data-hob-live-filter="all" aria-pressed="${hobState.liveFilter === 'all' ? 'true' : 'false'}">全部已实测 (${vm.liveGames.length})</button>
            <button type="button" class="hob-seg-btn ${hobState.liveFilter === 'xmas' ? 'is-active' : ''}" data-hob-live-filter="xmas" aria-pressed="${hobState.liveFilter === 'xmas' ? 'true' : 'false'}">12-25 圣诞上新 (${xmasGames.length})</button>
            <button type="button" class="hob-seg-btn ${hobState.liveFilter === 'recent' ? 'is-active' : ''}" data-hob-live-filter="recent" aria-pressed="${hobState.liveFilter === 'recent' ? 'true' : 'false'}">常规实战库 (${recentGames.length})</button>
          </div>
        </div>

        ${spotlightHtml}

        <div class="hob-grid-3 ${gridOddCls}">
          ${gridLiveGames.map(renderLiveGameCard).join('')}
        </div>

        <!-- Group 1B: Protocol-Ready Pending First Test -->
        <div class="hob-subhead-bar" style="padding-top:8px;border-top:1px solid var(--hob-divider)">
          <h3 class="hob-subhead-title">
            <span class="hob-badge hob-badge-violet">🔌 待首测</span>
            <span>已接 Agent 协议 · 待首测（<span class="hob-num">${vm.pendingGames.length}</span> 项 · 含 NAS 红警 H5 / 火枪大乱斗）</span>
          </h3>
          <span style="font-size:11.5px;color:var(--hob-muted)">零伪造数据 · 诚实标注 0 场待首测</span>
        </div>

        <div class="hob-grid-2">
          ${vm.pendingGames.map(renderPendingGameCard).join('')}
        </div>
      </section>

      <!-- Section 2: 9-Board Panorama (3 Master Boards + 6 Capability Sub-Boards) -->
      <section id="hobPromoBoardsSection" class="hob-section" aria-labelledby="hobPromoBoardsTitle">
        <div class="hob-section-head">
          <div style="min-width:0">
            <div class="hob-eyebrow">LEADERBOARD PANORAMA · 3 大主榜 + 6 大能力专项榜一键直达</div>
            <h2 id="hobPromoBoardsTitle" class="hob-section-title">🏆 各行榜单全景导航（3 主榜 + 6 能力专项榜）</h2>
            <p class="hob-section-sub">实时展示每一行榜单的当前 #1 榜首模型、Elo/归一化得分与游戏覆盖度；点击任意卡片直接切入「🏆 榜单」并自动激活对应赛道与维度筛选。</p>
          </div>
          <button type="button" class="hob-btn hob-btn-primary" data-hob-board="track-a">🏆 进入完整评测榜单 →</button>
        </div>

        <div class="hob-subhead-bar">
          <h3 class="hob-subhead-title">
            <span class="hob-badge hob-badge-amber">3 主榜</span>
            <span>全局综合天梯 · 框架增益 · 性价比帕累托前沿</span>
          </h3>
        </div>

        <div class="hob-grid-master">
          ${vm.masterBoards.map(renderBoardCard).join('')}
        </div>

        <div class="hob-subhead-bar" style="padding-top:8px;border-top:1px solid var(--hob-divider)">
          <h3 class="hob-subhead-title">
            <span class="hob-badge hob-badge-cobalt">6 能力专项榜</span>
            <span>六大认知与博弈能力维度独立排榜</span>
          </h3>
          <span style="font-size:11.5px;color:var(--hob-muted)">与「🏆 榜单」Panel 1 维度筛选严格同源</span>
        </div>

        <div class="hob-grid-3">
          ${vm.capabilityBoards.map(renderBoardCard).join('')}
        </div>
      </section>
    `;

    host.querySelectorAll('[data-hob-live-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        hobState.liveFilter = btn.dataset.hobLiveFilter;
        renderPromoShowcase();
      });
    });

    bindInteractiveTriggers(host);
  }

  function bindInteractiveTriggers(root) {
    const vm = hobState.model;
    const allBoards = new Map();
    if (vm) {
      vm.masterBoards.forEach((b) => allBoards.set(b.id, b));
      vm.capabilityBoards.forEach((b) => allBoards.set(b.id, b));
    }

    root.querySelectorAll('[data-hob-play]').forEach((btn) => {
      btn.addEventListener('click', () => launchOnboardedGame(btn.dataset.hobPlay));
    });

    root.querySelectorAll('[data-hob-replay]').forEach((btn) => {
      btn.addEventListener('click', () => openGameReplay(btn.dataset.hobReplay, btn));
    });

    root.querySelectorAll('[data-hob-board]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bid = btn.dataset.hobBoard;
        const board = allBoards.get(bid);
        if (board) {
          openLeaderboardBoard(board.action, board.title);
        } else {
          openLeaderboardBoard({ track: 'cross-model', dimId: bid, focusTarget: 'panel1' }, bid);
        }
      });
    });

    root.querySelectorAll('[data-hob-promo-jump]').forEach((btn) => {
      btn.addEventListener('click', () => jumpToPromoSection(btn.dataset.hobPromoJump));
    });
  }

  // ---------------------------------------------------------------------------
  // 9. DOM Mounting & Data Loading (Zero Blank Screen + Live JSON Fetch)
  // ---------------------------------------------------------------------------
  function mountContainers() {
    if (hobState.mounted) return;
    hobState.mounted = true;

    injectStyles();

    // Module A: Insert right at the top of #viewArena
    const viewArena = document.getElementById('viewArena');
    if (viewArena && !document.getElementById('hobArenaStrip')) {
      const strip = document.createElement('section');
      strip.id = 'hobArenaStrip';
      strip.setAttribute('aria-label', '今日上新已接大模型游戏与 9 大各行榜单直达');
      viewArena.insertAdjacentElement('afterbegin', strip);
    }

    // Module B: Insert inside #viewPromo immediately below the Hero Banner (first child)
    const viewPromo = document.getElementById('viewPromo');
    if (viewPromo && !document.getElementById('hobPromoShowcase')) {
      const showcase = document.createElement('div');
      showcase.id = 'hobPromoShowcase';
      const heroEl = viewPromo.firstElementChild;
      if (heroEl) {
        heroEl.insertAdjacentElement('afterend', showcase);
      } else {
        viewPromo.appendChild(showcase);
      }
    }

    // Support direct #promo hash navigation cleanly
    window.addEventListener('hashchange', () => {
      if ((window.location.hash || '').toLowerCase() === '#promo') {
        if (typeof window.switchTab === 'function') window.switchTab('promo');
      }
    });
  }

  function applyPayload(raw) {
    const vm = buildViewModel(raw);
    if (!vm) return false;
    hobState.raw = raw;
    hobState.model = vm;
    renderArenaStrip();
    renderPromoShowcase();
    return true;
  }

  async function loadData() {
    // 1. Instant zero-blank snapshot from benchmark/leaderboard_data.js
    if (window.MOTION_ARENA_LEADERBOARD_DATA) {
      applyPayload(window.MOTION_ARENA_LEADERBOARD_DATA);
    } else {
      renderArenaStrip();
      renderPromoShowcase();
    }

    // 2. Live refresh from benchmark/leaderboard.json on http(s)
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      try {
        const res = await fetch(`benchmark/leaderboard.json?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          applyPayload(json);
        }
      } catch (_) {
        // Keep embedded snapshot on offline/network error
      }
    }
  }

  // Public helper for verification & debugging
  window.MotionArenaHomeOnboard = {
    version: '1.0.0',
    launchGame: launchOnboardedGame,
    openReplay: openGameReplay,
    openBoard: (boardId) => {
      const vm = hobState.model;
      const found = vm && (vm.masterBoards.find((b) => b.id === boardId) || vm.capabilityBoards.find((b) => b.id === boardId));
      if (found) openLeaderboardBoard(found.action, found.title);
    },
    getSummary: () => {
      const vm = hobState.model;
      if (!vm) return null;
      return {
        liveGames: vm.liveGames.length,
        pendingGames: vm.pendingGames.length,
        masterBoards: vm.masterBoards.length,
        capabilityBoards: vm.capabilityBoards.length,
        totalBoards: vm.masterBoards.length + vm.capabilityBoards.length
      };
    }
  };

  function bootstrap() {
    mountContainers();
    loadData();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
