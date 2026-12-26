/*!
 * MotionArena v3 — PvE Epoch Ledger & Sealed-Seed Ghost Arena UI
 * File: js/v3-pve-ghost-arena.js (mirror parity with upgrade-v3/s3-pve-ledger-ghost/preview.html)
 * Classic IIFE, file:// safe, zero build step, zero external dependencies.
 * Registers window.MotionArenaV3.pveGhost
 * Palette: Codex Gray light default + high-contrast Carbon dark mode + forced-colors: active.
 * Color redline: zero dark green, military green, olive, sage, or teal-green hex literals.
 */
(function (root) {
  'use strict';

  var VERSION = '3.0.0';
  var STYLE_ID = 'ma-v3-pve-ghost-styles';
  var LEASE_TTL_SECONDS = 120;
  var HEARTBEAT_MAX_DRIFT_MS = 1500;
  var DEFAULT_MAX_STEPS = 120;
  var L1_DAILY_CAP_USD = 20;
  var L1_PER_MIN_CAP_USD = 0.5;
  var QUARANTINED_EXCLUDED = Object.freeze(['h5-17']);

  var OFFICIAL_MODELS = Object.freeze([
    'Qwen4-Max',
    'Qwen4-35B',
    'DeepSeek-V4.1-Flash',
    'DeepSeek-V4-Pro',
    'GLM-5.4',
    'Qwen3.8-Max',
    'Gemini-4-Neon',
    'Claude Opus 5.5'
  ]);

  var GHOST_ANCHORS = Object.freeze([
    { id: 'qwen4_max_anchor', model: 'Qwen4-Max', label: 'Qwen4-Max 锚点', skill: 0.84, tempo: 0.92, risk: 0.24 },
    { id: 'deepseek_v4_pro_anchor', model: 'DeepSeek-V4-Pro', label: 'DeepSeek-V4-Pro 锚点', skill: 0.82, tempo: 0.86, risk: 0.28 },
    { id: 'claude_opus_55_anchor', model: 'Claude Opus 5.5', label: 'Claude Opus 5.5 锚点', skill: 0.86, tempo: 0.88, risk: 0.22 },
    { id: 'gemini_4_neon_anchor', model: 'Gemini-4-Neon', label: 'Gemini-4-Neon 锚点', skill: 0.80, tempo: 0.94, risk: 0.30 },
    { id: 'glm_54_anchor', model: 'GLM-5.4', label: 'GLM-5.4 锚点', skill: 0.77, tempo: 0.85, risk: 0.32 },
    { id: 'qwen38_max_anchor', model: 'Qwen3.8-Max', label: 'Qwen3.8-Max 锚点', skill: 0.75, tempo: 0.83, risk: 0.35 },
    { id: 'deepseek_v41_flash_anchor', model: 'DeepSeek-V4.1-Flash', label: 'DeepSeek-V4.1-Flash 锚点', skill: 0.73, tempo: 0.96, risk: 0.37 },
    { id: 'qwen4_35b_anchor', model: 'Qwen4-35B', label: 'Qwen4-35B 锚点', skill: 0.69, tempo: 0.90, risk: 0.40 }
  ]);

  // 26 Tier-S real playable games (6 bespoke + 9 BotStudio Node + 10 Vault + waky-musket-brawl)
  // plus 8 sample Tier-B C2 games (h5-17 strictly quarantined & excluded).
  var RAW_CATALOG = [
    // 6 bespoke PvE games (pve_bespoke)
    { game_id: 'pve_gomoku', title_zh: '五子棋 9×9', title_en: 'Gomoku 9x9', genre: '棋类博弈', tier: 'tier_s', adapter_type: 'node_turn', source: 'pve_bespoke', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 81 },
    { game_id: 'pve_gametheory', title_zh: '囚徒困境', title_en: 'Prisoners Dilemma', genre: '博弈策略', tier: 'tier_s', adapter_type: 'node_turn', source: 'pve_bespoke', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 60 },
    { game_id: 'pve_debate', title_zh: '奇葩说', title_en: 'Debate Arena', genre: '逻辑辩论', tier: 'tier_s', adapter_type: 'node_turn', source: 'pve_bespoke', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 40 },
    { game_id: 'pve_xmas_gift', title_zh: '圣诞偷礼盲盒', title_en: 'White Elephant Gift', genre: '社交博弈', tier: 'tier_s', adapter_type: 'node_turn', source: 'pve_bespoke', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 48 },
    { game_id: 'pve_blizzard', title_zh: '暴风雪求生', title_en: 'Blizzard Campfire', genre: '生存调度', tier: 'tier_s', adapter_type: 'node_turn', source: 'pve_bespoke', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 90 },
    { game_id: 'pve_magic_tower', title_zh: '经典魔塔', title_en: 'Magic Tower Speedrun', genre: '策略闯关', tier: 'tier_s', adapter_type: 'node_turn', source: 'pve_bespoke', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 120 },

    // 9 BotStudio Node kernels (botstudio)
    { game_id: 'caravan', title_zh: '驿路通商', title_en: 'Caravan Routes', genre: '经营规划', tier: 'tier_s', adapter_type: 'node_turn', source: 'botstudio', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 96 },
    { game_id: 'rails', title_zh: '铁道计划', title_en: 'Rails', genre: '网络规划', tier: 'tier_s', adapter_type: 'node_turn', source: 'botstudio', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 100 },
    { game_id: 'tycoon', title_zh: '大富翁', title_en: 'Tycoon', genre: '经济博弈', tier: 'tier_s', adapter_type: 'node_turn', source: 'botstudio', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 120 },
    { game_id: 'lantern-watch', title_zh: '灯塔守夜', title_en: 'Lantern Watch', genre: '暗选推理', tier: 'tier_s', adapter_type: 'node_turn', source: 'botstudio', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 72 },
    { game_id: 'mahjong', title_zh: '麻将', title_en: 'Mahjong', genre: '牌类博弈', tier: 'tier_s', adapter_type: 'node_turn', source: 'botstudio', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 120 },
    { game_id: 'sealed-bid', title_zh: '暗标拍卖会', title_en: 'Sealed-Bid Auction', genre: '拍卖博弈', tier: 'tier_s', adapter_type: 'node_turn', source: 'botstudio', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 64 },
    { game_id: 'doudizhu', title_zh: '斗地主', title_en: 'Doudizhu', genre: '牌类博弈', tier: 'tier_s', adapter_type: 'node_turn', source: 'botstudio', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 90 },
    { game_id: 'zuma', title_zh: '祖玛·遗迹弹珠', title_en: 'Zuma', genre: '物理消除', tier: 'tier_s', adapter_type: 'node_turn', source: 'botstudio', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 6, max_steps: 120 },
    { game_id: 'tank-code-as-policy', title_zh: 'BotStudio 弹射坦克', title_en: 'Ricochet Tank Arena', genre: '物理策略', tier: 'tier_s', adapter_type: 'node_turn', source: 'botstudio', score_mode: 'node_authoritative', pve_mode: 'turn_based_authoritative', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 6, max_steps: 120 },

    // 10 Vault H5 games (vault_nas)
    { game_id: 'wakr-ra2-gonghui', title_zh: '红色警戒2 · 共和国之辉', title_en: 'Red Alert 2 Web', genre: '即时战略', tier: 'tier_s', adapter_type: 'universal_h5', source: 'vault_nas', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 12, max_steps: 120 },
    { game_id: 'p80-04-pvz', title_zh: '植物大战僵尸 18关', title_en: 'Plants vs Zombies JS', genre: '策略塔防', tier: 'tier_s', adapter_type: 'universal_h5', source: 'vault_nas', score_mode: 'deterministic_dom', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 12, max_steps: 120 },
    { game_id: 'p80-52-tank', title_zh: '经典 FC 坦克大战', title_en: 'Battle City 1P/2P', genre: '经典街机', tier: 'tier_s', adapter_type: 'universal_h5', source: 'vault_nas', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 12, max_steps: 120 },
    { game_id: 'p80-02-bunengsi', title_zh: '一个都不能死', title_en: 'No One Dies', genre: '极限反应', tier: 'tier_s', adapter_type: 'universal_h5', source: 'vault_nas', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 6, max_steps: 120 },
    { game_id: 'p80-59-shenjingmao', title_zh: '围住神经猫', title_en: 'Catch the Crazy Cat', genre: '策略博弈', tier: 'tier_s', adapter_type: 'universal_h5', source: 'vault_nas', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 80 },
    { game_id: 'p80-58-3dboxing', title_zh: '3D拳王拳击', title_en: '3D Boxing Arena', genre: '格斗动作', tier: 'tier_s', adapter_type: 'universal_h5', source: 'vault_nas', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 8, max_steps: 120 },
    { game_id: 'p80-63-squishybird', title_zh: '压扁像素小鸟', title_en: 'Squishy Bird', genre: '经典街机', tier: 'tier_s', adapter_type: 'universal_h5', source: 'vault_nas', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 6, max_steps: 120 },
    { game_id: 'p431-cjmla', title_zh: '超级马里奥 H5', title_en: 'Super Mario HTML5', genre: '经典闯关', tier: 'tier_s', adapter_type: 'universal_h5', source: 'vault_nas', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 10, max_steps: 120 },
    { game_id: 'p431-cutfruit', title_zh: '切水果 纯净版', title_en: 'Fruit Ninja HTML5', genre: '体感休闲', tier: 'tier_s', adapter_type: 'universal_h5', source: 'vault_nas', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 8, max_steps: 120 },
    { game_id: 'p80-65-xiangqi', title_zh: '中国象棋 AI对战', title_en: 'Chinese Chess Xiangqi', genre: '棋类博弈', tier: 'tier_s', adapter_type: 'universal_h5', source: 'vault_nas', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 1, max_steps: 100 },

    // Featured flagship H5 showcase (counts toward 26 Tier-S!)
    { game_id: 'waky-musket-brawl', title_zh: '火枪大乱斗', title_en: 'Musket Brawl', genre: '射击竞技', tier: 'tier_s', adapter_type: 'universal_h5', source: 'vault_nas', featured: true, score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: true, ocr_used: false, quantum_ticks: 12, max_steps: 120 },

    // Sample Tier-B C2 games (free L0 only; h5-17 excluded & quarantined)
    { game_id: 'h5-01', title_zh: '僵尸鸭猎手', title_en: 'Duck Hunter', genre: '射击动作', tier: 'tier_b', adapter_type: 'universal_h5', source: 'h5_c2', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: false, ocr_used: false, quantum_ticks: 12, max_steps: 100 },
    { game_id: 'h5-02', title_zh: '斯瓦特大战僵尸', title_en: 'SWAT VS ZOMBIES', genre: '射击动作', tier: 'tier_b', adapter_type: 'universal_h5', source: 'h5_c2', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: false, ocr_used: false, quantum_ticks: 12, max_steps: 100 },
    { game_id: 'h5-03', title_zh: '坦克大战', title_en: 'Tank Wars', genre: '射击动作', tier: 'tier_b', adapter_type: 'universal_h5', source: 'h5_c2', score_mode: 'blind_entertainment', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: false, ocr_used: false, quantum_ticks: 12, max_steps: 100 },
    { game_id: 'h5-04', title_zh: '木乃伊糖果', title_en: 'Mummy Candies', genre: '三消休闲', tier: 'tier_b', adapter_type: 'universal_h5', source: 'h5_c2', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: false, ocr_used: false, quantum_ticks: 12, max_steps: 90 },
    { game_id: 'h5-05', title_zh: '万圣节记忆', title_en: 'Halloween Memory', genre: '益智解谜', tier: 'tier_b', adapter_type: 'universal_h5', source: 'h5_c2', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: false, ocr_used: false, quantum_ticks: 12, max_steps: 80 },
    { game_id: 'h5-06', title_zh: '毁灭僵尸', title_en: 'Zombie Buster', genre: '射击动作', tier: 'tier_b', adapter_type: 'universal_h5', source: 'h5_c2', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: false, ocr_used: false, quantum_ticks: 12, max_steps: 100 },
    { game_id: 'h5-07', title_zh: '粘猴手机游戏', title_en: 'Stick Monkey', genre: '经典街机', tier: 'tier_b', adapter_type: 'universal_h5', source: 'h5_c2', score_mode: 'deterministic_js', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: false, ocr_used: false, quantum_ticks: 12, max_steps: 90 },
    { game_id: 'h5-08', title_zh: '水暖工', title_en: 'Plumber', genre: '益智解谜', tier: 'tier_b', adapter_type: 'universal_h5', source: 'h5_c2', score_mode: 'blind_entertainment', pve_mode: 'same_seed_ghost_score_attack', paid_pve_allowed: false, ocr_used: false, quantum_ticks: 12, max_steps: 80 }
  ];

  var FILTER_TABS = Object.freeze([
    { id: 'all', label: '全部' },
    { id: 'node_turn', label: '回合真核' },
    { id: 'vault_nas', label: 'Vault H5' },
    { id: 'featured', label: '火枪大乱斗' },
    { id: 'tier_b', label: '盲测 B' }
  ]);

  var FUNNEL_STEPS = Object.freeze([
    { id: 'l0', short: 'L0', tabLabel: '公开种子', title: 'L0 公开种子 $0', sub: '缓存幽灵 $0' },
    { id: 'l1', short: 'L1', tabLabel: '日限额', title: 'L1 日限额 $20', sub: '$20/日 · $0.50/分' },
    { id: 'l2', short: 'L2', tabLabel: '密封种子', title: 'L2 密封种子挑战', sub: 'HMAC 防作弊' },
    { id: 'l3', short: 'L3', tabLabel: 'BYOK', title: 'L3 自备密钥 BYOK', sub: '仅驻留内存' }
  ]);

  var CATALOG = Object.freeze(RAW_CATALOG.map(function (g) {
    return Object.freeze(Object.assign({}, g));
  }));

  function clamp(val, min, max) {
    if (!isFinite(val)) return min;
    return val < min ? min : (val > max ? max : val);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function hashString(str) {
    var h = 2166136261 >>> 0;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pseudoSha256Hex(input) {
    // Deterministic local preview digest (zero secret storage; real server uses node:crypto sha256/HMAC).
    var parts = [];
    var base = String(input || '');
    for (var i = 0; i < 8; i++) {
      var h = hashString(base + ':lane:' + i + ':v3');
      parts.push(('00000000' + h.toString(16)).slice(-8));
    }
    return parts.join('');
  }

  function sanitizeCatalogEntry(entry) {
    if (!entry || !entry.game_id) return null;
    if (QUARANTINED_EXCLUDED.indexOf(entry.game_id) >= 0) return null;
    var source = entry.source || 'vault_nas';
    var adapter = entry.adapter_type || (source === 'pve_bespoke' || source === 'botstudio' ? 'node_turn' : 'universal_h5');
    return {
      game_id: String(entry.game_id),
      title_zh: String(entry.title_zh || entry.title || entry.game_id),
      title_en: String(entry.title_en || ''),
      genre: String(entry.genre || entry.genre_zh || '确定性'),
      tier: String(entry.tier || 'tier_s'),
      adapter_type: String(adapter),
      source: String(source),
      featured: Boolean(entry.featured || entry.game_id === 'waky-musket-brawl'),
      score_mode: String(entry.score_mode || (adapter === 'node_turn' ? 'node_authoritative' : 'deterministic_js')),
      pve_mode: String(entry.pve_mode || (adapter === 'node_turn' ? 'turn_based_authoritative' : 'same_seed_ghost_score_attack')),
      paid_pve_allowed: Boolean(entry.paid_pve_allowed),
      ocr_used: false,
      quantum_ticks: Math.max(1, Number(entry.quantum_ticks || 12)),
      max_steps: Math.max(24, Number(entry.max_steps || DEFAULT_MAX_STEPS))
    };
  }

  function getCatalog(filters, sourceList) {
    var list = Array.isArray(sourceList) ? sourceList : CATALOG;
    var opts = filters || {};
    var tab = String(opts.tab || 'all');
    var q = String(opts.q || '').trim().toLowerCase();
    var tier = opts.tier ? String(opts.tier) : '';
    var source = opts.source ? String(opts.source) : '';
    var paidOnly = Boolean(opts.paidOnly);

    return list.filter(function (g) {
      if (QUARANTINED_EXCLUDED.indexOf(g.game_id) >= 0) return false;
      if (tier && g.tier !== tier) return false;
      if (source && g.source !== source) return false;
      if (paidOnly && !g.paid_pve_allowed) return false;
      if (tab === 'node_turn' && g.adapter_type !== 'node_turn') return false;
      if (tab === 'vault_nas' && !(g.source === 'vault_nas' && !g.featured)) return false;
      if (tab === 'featured' && !g.featured && g.game_id !== 'waky-musket-brawl') return false;
      if (tab === 'tier_b' && g.tier !== 'tier_b') return false;
      if (q) {
        var hay = (g.game_id + ' ' + g.title_zh + ' ' + g.title_en + ' ' + g.genre + ' ' + g.score_mode).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    }).map(function (g) {
      return Object.assign({}, g);
    });
  }

  function getGameById(id, sourceList) {
    var list = Array.isArray(sourceList) ? sourceList : CATALOG;
    var key = String(id || '');
    for (var i = 0; i < list.length; i++) {
      if (list[i].game_id === key) return Object.assign({}, list[i]);
    }
    return null;
  }

  function getCatalogSummary(sourceList) {
    var list = Array.isArray(sourceList) ? sourceList : CATALOG;
    var s = {
      total_count: 0,
      tier_s_count: 0,
      bespoke_count: 0,
      node_count: 0,
      vault_count: 0,
      featured_musket_count: 0,
      tier_b_sample_count: 0,
      paid_ocr_count: 0,
      quarantined_excluded: QUARANTINED_EXCLUDED.slice()
    };
    list.forEach(function (g) {
      if (QUARANTINED_EXCLUDED.indexOf(g.game_id) >= 0) return;
      s.total_count += 1;
      if (g.tier === 'tier_s') s.tier_s_count += 1;
      if (g.source === 'pve_bespoke') s.bespoke_count += 1;
      if (g.source === 'botstudio') s.node_count += 1;
      if (g.source === 'vault_nas' && !g.featured && g.game_id !== 'waky-musket-brawl') s.vault_count += 1;
      if (g.game_id === 'waky-musket-brawl') s.featured_musket_count += 1;
      if (g.tier === 'tier_b') s.tier_b_sample_count += 1;
      if (g.paid_pve_allowed && (g.ocr_used || g.score_mode === 'ocr' || g.score_mode === 'blind_entertainment')) {
        s.paid_ocr_count += 1;
      }
    });
    return s;
  }

  function getGhostAnchor(ghostId) {
    var id = String(ghostId || '');
    for (var i = 0; i < GHOST_ANCHORS.length; i++) {
      if (GHOST_ANCHORS[i].id === id) return GHOST_ANCHORS[i];
    }
    return GHOST_ANCHORS[0];
  }

  function buildDeepLink(opts) {
    var o = opts || {};
    var game = encodeURIComponent(String(o.game || 'waky-musket-brawl'));
    var seedNum = parseInt(o.seed, 10);
    var seed = encodeURIComponent(String(isFinite(seedNum) ? seedNum : 20261226));
    var ghost = encodeURIComponent(String(o.ghost || GHOST_ANCHORS[0].id));
    var tickNum = parseInt(o.tick, 10);
    var tick = encodeURIComponent(String(isFinite(tickNum) && tickNum >= 0 ? tickNum : 0));
    var qs = '?game=' + game + '&seed=' + seed + '&ghost=' + ghost + '&tick=' + tick;
    if (o.base && typeof o.base === 'string' && /^https?:\/\//i.test(o.base)) {
      return o.base.split('?')[0] + qs;
    }
    return qs;
  }

  function parseDeepLink(search) {
    var out = { game: 'waky-musket-brawl', seed: 20261226, ghost: GHOST_ANCHORS[0].id, tick: 24 };
    var raw = String(search || '').replace(/^\?/, '');
    if (!raw) return out;
    raw.split('&').forEach(function (pair) {
      if (!pair) return;
      var eq = pair.indexOf('=');
      var k = decodeURIComponent(eq >= 0 ? pair.slice(0, eq) : pair);
      var v = decodeURIComponent(eq >= 0 ? pair.slice(eq + 1) : '');
      if (k === 'game' && v && QUARANTINED_EXCLUDED.indexOf(v) < 0) out.game = v;
      if (k === 'seed' && isFinite(parseInt(v, 10))) out.seed = parseInt(v, 10);
      if (k === 'ghost' && v) out.ghost = v;
      if (k === 'tick' && isFinite(parseInt(v, 10)) && parseInt(v, 10) >= 0) out.tick = parseInt(v, 10);
    });
    return out;
  }

  // Strictly scalar-only trajectory generator (ZERO hidden cards, hands, deck, prompts, or secrets).
  function createGhostTrajectory(gameId, seed, ghostId, maxSteps) {
    var steps = clamp(Number(maxSteps || DEFAULT_MAX_STEPS), 20, 240);
    var anchor = getGhostAnchor(ghostId);
    var rngGhost = mulberry32(hashString(String(gameId) + ':' + String(seed) + ':' + anchor.id + ':ghost'));
    var rngPlayer = mulberry32(hashString(String(gameId) + ':' + String(seed) + ':player:v3'));

    var ghostFrames = [];
    var playerFrames = [];
    var gScore = 0.08;
    var pScore = 0.09;
    var gDanger = 0.14;
    var pDanger = 0.16;

    for (var i = 0; i <= steps; i++) {
      var progress = Number(((i / steps) * 100).toFixed(1));
      var phase = i / steps;
      var wave = Math.sin(phase * Math.PI * 3.1 + (seed % 7)) * 0.025;
      var gStep = (0.0048 + anchor.skill * 0.0034 + (rngGhost() - 0.42) * 0.016) * (0.85 + phase * 0.35);
      var pStep = (0.0046 + 0.81 * 0.0036 + (rngPlayer() - 0.40) * 0.022 + wave * 0.35);
      gScore = i === 0 ? 0.08 : clamp(gScore + gStep * (steps > 80 ? 0.82 : 1.0), 0.02, 0.99);
      pScore = i === 0 ? 0.09 : clamp(pScore + pStep * (steps > 80 ? 0.84 : 1.0), 0.02, 0.99);
      gDanger = clamp(gDanger + (rngGhost() - 0.49) * 0.09 + (phase > 0.65 ? 0.006 : 0), 0.05, 0.92);
      pDanger = clamp(pDanger + (rngPlayer() - 0.49) * 0.11 + (phase > 0.60 ? 0.008 : 0), 0.05, 0.94);

      var gWin = clamp(0.50 + (gScore - pScore) * 1.45 - (gDanger - pDanger) * 0.25, 0.04, 0.96);
      var pWin = clamp(1 - gWin, 0.04, 0.96);
      var terminal = i === steps;

      ghostFrames.push({
        tick: i,
        t_virtual_ms: i * 500,
        score_norm: Number(gScore.toFixed(3)),
        progress_pct: progress,
        danger_index: Number(gDanger.toFixed(3)),
        terminal_state: terminal,
        win_prob: Number(gWin.toFixed(3))
      });
      playerFrames.push({
        tick: i,
        t_virtual_ms: i * 500,
        score_norm: Number(pScore.toFixed(3)),
        progress_pct: progress,
        danger_index: Number(pDanger.toFixed(3)),
        terminal_state: terminal,
        win_prob: Number(pWin.toFixed(3))
      });
    }

    return {
      game_id: String(gameId),
      seed: Number(seed) || 20261226,
      ghost_id: anchor.id,
      ghost_model: anchor.model,
      steps: steps,
      ghost_frames: ghostFrames,
      player_frames: playerFrames
    };
  }

  function extractGhostMilestones(traj) {
    if (!traj || !Array.isArray(traj.player_frames) || !Array.isArray(traj.ghost_frames) || traj.steps <= 0) return [];
    var pf = traj.player_frames;
    var gf = traj.ghost_frames;
    var n = Math.min(pf.length, gf.length) - 1;
    if (n <= 1) return [{ tick: 0, label: '开局 T0', kind: 'start' }];

    var swapTick = -1;
    var prevSign = pf[0].score_norm - gf[0].score_norm;
    var maxDangerTick = Math.min(n, Math.max(1, Math.round(n * 0.6)));
    var maxDangerVal = -1;
    var maxGapTick = Math.min(n, Math.max(1, Math.round(n * 0.4)));
    var maxGapVal = -1;

    for (var i = 1; i <= n; i++) {
      var diff = pf[i].score_norm - gf[i].score_norm;
      if (swapTick === -1 && i >= 3 && ((prevSign <= 0 && diff > 0.015) || (prevSign >= 0 && diff < -0.015))) {
        swapTick = i;
      }
      if (pf[i].danger_index > maxDangerVal) {
        maxDangerVal = pf[i].danger_index;
        maxDangerTick = i;
      }
      if (Math.abs(diff) > maxGapVal) {
        maxGapVal = Math.abs(diff);
        maxGapTick = i;
      }
      prevSign = diff;
    }

    var out = [{ tick: 0, label: '开局 T0', kind: 'start' }];
    var seen = { 0: true };
    function pushUnique(tk, lbl, kind) {
      if (tk < 0 || tk > n || seen[tk]) return;
      seen[tk] = true;
      out.push({ tick: tk, label: lbl + ' T' + tk, kind: kind });
    }
    if (swapTick > 0) pushUnique(swapTick, '首次易主', 'swap');
    else pushUnique(maxGapTick, '最大分差', 'gap');
    pushUnique(maxDangerTick, '最高危点', 'danger');
    pushUnique(n, '终局结算', 'end');
    out.sort(function (a, b) { return a.tick - b.tick; });
    return out;
  }

  function describeGhostTickInsight(traj, tick, game) {
    var idx = clamp(Number(tick || 0), 0, traj.steps);
    var p = traj.player_frames[idx] || traj.player_frames[0];
    var g = traj.ghost_frames[idx] || traj.ghost_frames[0];
    var prevP = traj.player_frames[Math.max(0, idx - 1)] || p;
    var prevG = traj.ghost_frames[Math.max(0, idx - 1)] || g;
    var diff = p.score_norm - g.score_norm;
    var gSlope = g.score_norm - prevG.score_norm;
    var pSlope = p.score_norm - prevP.score_norm;

    var stance = '均衡推进';
    if (p.terminal_state) {
      stance = diff >= 0 ? '终局锁定领先优势' : '终局幽灵反超收官';
    } else if (g.danger_index >= 0.65 || p.danger_index >= 0.65) {
      stance = g.danger_index < p.danger_index ? '高危窗口 · 幽灵保守避险稳分' : '高危博弈 · 双方极限承压';
    } else if (gSlope > pSlope + 0.008) {
      stance = '幽灵提速追击 · 单步效率走高';
    } else if (pSlope > gSlope + 0.008) {
      stance = '玩家节奏压制 · 扩大标量分差';
    } else if (idx <= 3) {
      stance = '开局同种子起跑 · 建立初始态势';
    }

    var diffStr = (diff >= 0 ? '+' : '−') + Math.abs(diff).toFixed(3);
    var leadText = diff >= 0.005 ? ('玩家领先 ' + diffStr) : (diff <= -0.005 ? ('幽灵领先 ' + diffStr) : '双方胶着 0.000');
    return {
      diff: diff,
      diffStr: diffStr,
      leadTone: diff >= 0.005 ? 'info' : (diff <= -0.005 ? 'warn' : 'normal'),
      leadText: leadText,
      stance: stance,
      summary: traj.ghost_model + ' · T' + idx + '（' + (game ? game.title_zh : traj.game_id) + '）· ' + stance + ' · danger ' + p.danger_index.toFixed(3) + ' · 玩家胜率 ' + Math.round(p.win_prob * 100) + '%'
    };
  }

  function evaluateHeartbeat(prev, next) {
    if (!next || !isFinite(next.t_wall_ms) || !isFinite(next.t_virtual_ms) || !isFinite(next.tick)) {
      return { ok: false, code: 'invalid_telemetry', drift_ms: 0, label: '异常遥测' };
    }
    if (prev && (next.tick < prev.tick || next.t_virtual_ms < prev.t_virtual_ms)) {
      return { ok: false, code: 'non_monotonic_tick', drift_ms: 0, label: 'Tick 回退告警' };
    }
    var dWall = prev ? (next.t_wall_ms - prev.t_wall_ms) : 0;
    var dVirt = prev ? (next.t_virtual_ms - prev.t_virtual_ms) : 0;
    var drift = Math.round(dWall - dVirt);
    if (drift > HEARTBEAT_MAX_DRIFT_MS) {
      return { ok: false, code: 'slowdown_suspected', drift_ms: drift, label: '慢放告警' };
    }
    if (drift < -HEARTBEAT_MAX_DRIFT_MS) {
      return { ok: false, code: 'speedhack_suspected', drift_ms: drift, label: '加速告警' };
    }
    return { ok: true, code: 'healthy', drift_ms: drift, label: '心跳正常' };
  }

  function computeArenaPower(metrics) {
    var m = metrics || {};
    var pScore = clamp(Number(m.playerScoreNorm || 0.5), 0, 1);
    var gScore = clamp(Number(m.ghostScoreNorm || 0.5), 0, 1);
    var pDanger = clamp(Number(m.playerDanger || 0.3), 0, 1);
    var gDanger = clamp(Number(m.ghostDanger || 0.3), 0, 1);
    var progress = clamp(Number(m.progressPct || 0), 0, 100) / 100;
    var driftAbs = Math.abs(Number(m.driftMs || 0));
    var ledgerErr = Math.abs(Number(m.ledgerErrorPct || 0));
    var ocrFree = m.ocrUsed ? 0 : 1;

    var pFair = clamp(Math.round((1 - Math.min(1, driftAbs / 3200) * 0.55 - Math.min(0.4, ledgerErr * 10)) * 96 * ocrFree), 18, 99);
    var gFair = 96;

    return [
      { key: 'strategy', label: '策略控制', player: Math.round(clamp(50 + pScore * 47, 20, 99)), ghost: Math.round(clamp(50 + gScore * 47, 20, 99)) },
      { key: 'efficiency', label: '步效回报', player: Math.round(clamp(44 + (pScore - gScore + 0.5) * 48, 20, 99)), ghost: Math.round(clamp(48 + gScore * 44, 20, 99)) },
      { key: 'stability', label: '节奏稳定', player: Math.round(clamp(92 - Math.min(48, driftAbs / 60), 22, 99)), ghost: 90 },
      { key: 'tempo', label: '推进速度', player: Math.round(clamp(52 + progress * 40 + (pScore * 6), 22, 99)), ghost: Math.round(clamp(54 + progress * 38 + (gScore * 4), 22, 99)) },
      { key: 'risk', label: '抗压生存', player: Math.round(clamp(95 - pDanger * 55, 22, 99)), ghost: Math.round(clamp(95 - gDanger * 55, 22, 99)) },
      { key: 'fairness', label: '公平确定', player: pFair, ghost: gFair }
    ];
  }

  function renderRadarSvg(axes, opts) {
    var list = Array.isArray(axes) && axes.length === 6 ? axes : computeArenaPower();
    var o = opts || {};
    var isDark = o.theme === 'dark';
    var w = 340;
    var h = 236;
    var cx = w / 2;
    var cy = h / 2 + 2;
    var rMax = 72;
    var gridColor = isDark ? '#2D3239' : '#E2E5E9';
    var labelColor = isDark ? '#D0D3D6' : '#4E5052';
    var playerStroke = isDark ? '#F2F3F5' : '#191C1D';
    var playerFill = isDark ? 'rgba(242, 243, 245, 0.16)' : 'rgba(25, 28, 29, 0.12)';
    var ghostStroke = isDark ? '#6CA0CC' : '#2B5B84';
    var ghostFill = isDark ? 'rgba(108, 160, 204, 0.14)' : 'rgba(43, 91, 132, 0.10)';

    function point(idx, ratio) {
      var angle = (-Math.PI / 2) + (idx * (Math.PI * 2 / 6));
      return [
        (cx + Math.cos(angle) * rMax * ratio).toFixed(1),
        (cy + Math.sin(angle) * rMax * ratio).toFixed(1)
      ];
    }

    var rings = [0.25, 0.5, 0.75, 1].map(function (lvl) {
      var pts = [];
      for (var i = 0; i < 6; i++) pts.push(point(i, lvl).join(','));
      return '<polygon points="' + pts.join(' ') + '" fill="none" stroke="' + gridColor + '" stroke-width="1"/>';
    }).join('');

    var spokes = list.map(function (axis, i) {
      var p = point(i, 1);
      var lp = point(i, 1.26);
      var xNum = parseFloat(lp[0]);
      var anchor = Math.abs(xNum - cx) < 12 ? 'middle' : (xNum > cx ? 'start' : 'end');
      var lx = Math.abs(xNum - cx) < 12 ? cx.toFixed(1) : (xNum > cx ? (xNum + 4).toFixed(1) : (xNum - 4).toFixed(1));
      var ly = parseFloat(lp[1]).toFixed(1);
      return (
        '<line x1="' + cx + '" y1="' + cy + '" x2="' + p[0] + '" y2="' + p[1] + '" stroke="' + gridColor + '" stroke-width="1"/>' +
        '<text x="' + lx + '" y="' + ly + '" fill="' + labelColor + '" font-size="11.5" font-weight="500" text-anchor="' + anchor + '" dominant-baseline="middle">' +
        escapeHtml(axis.label) + '</text>'
      );
    }).join('');

    var gPts = list.map(function (a, i) { return point(i, clamp(a.ghost, 0, 100) / 100).join(','); }).join(' ');
    var pPts = list.map(function (a, i) { return point(i, clamp(a.player, 0, 100) / 100).join(','); }).join(' ');
    var pDots = list.map(function (a, i) {
      var pt = point(i, clamp(a.player, 0, 100) / 100);
      return '<circle cx="' + pt[0] + '" cy="' + pt[1] + '" r="2.8" fill="' + playerStroke + '"/>';
    }).join('');

    return (
      '<svg class="ma-radar-svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="ARENA POWER 六维战力雷达图">' +
      rings +
      spokes +
      '<polygon points="' + gPts + '" fill="' + ghostFill + '" stroke="' + ghostStroke + '" stroke-width="1.6" stroke-dasharray="4 3"/>' +
      '<polygon points="' + pPts + '" fill="' + playerFill + '" stroke="' + playerStroke + '" stroke-width="2"/>' +
      pDots +
      '</svg>'
    );
  }

  function injectStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      '.ma-v3-pve, .ma-v3-pve *, .ma-v3-pve *::before, .ma-v3-pve *::after { box-sizing: border-box; }',
      '.ma-v3-pve {',
      '  --bg-page: #FFFFFF;',
      '  --bg-surface: #F9F9F9;',
      '  --bg-hover: #F3F3F3;',
      '  --bg-selected: #EEEFEF;',
      '  --bg-track: #ECECED;',
      '  --ink-heading: #202123;',
      '  --ink-body: #4E5052;',
      '  --ink-secondary: #646669;',
      '  --primary-bg: #191C1D;',
      '  --primary-hover: #343839;',
      '  --primary-ink: #FFFFFF;',
      '  --ghost-accent: #2B5B84;',
      '  --ghost-soft: #EBF1F6;',
      '  --slate-muted: #6B7280;',
      '  --amber: #9A5B13;',
      '  --amber-soft: #F8F0E5;',
      '  --danger: #A33131;',
      '  --danger-soft: #F9ECEC;',
      '  --hairline: #E3E5E8;',
      '  --focus-ring: #202123;',
      '  --canvas-bg: #FFFFFF;',
      '  --canvas-grid: #EAEDF0;',
      '  --canvas-axis: #646669;',
      '  --mono: "SF Mono", ui-monospace, Menlo, Consolas, monospace;',
      '  --sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;',
      '  min-height: 100vh;',
      '  background: var(--bg-page);',
      '  color: var(--ink-body);',
      '  font-family: var(--sans);',
      '  font-size: 13px;',
      '  line-height: 1.48;',
      '  margin: 0;',
      '  padding: 0;',
      '}',
      '.ma-v3-pve[data-theme="dark"], html[data-theme="dark"] .ma-v3-pve:not([data-theme="light"]) {',
      '  --bg-page: #111315;',
      '  --bg-surface: #181B1F;',
      '  --bg-hover: #22262B;',
      '  --bg-selected: #2A2F36;',
      '  --bg-track: #262B31;',
      '  --ink-heading: #F2F3F5;',
      '  --ink-body: #D0D3D6;',
      '  --ink-secondary: #9DA3AA;',
      '  --primary-bg: #F2F3F5;',
      '  --primary-hover: #D9DCE0;',
      '  --primary-ink: #111315;',
      '  --ghost-accent: #6CA0CC;',
      '  --ghost-soft: #1B2834;',
      '  --slate-muted: #9DA3AA;',
      '  --amber: #E0A458;',
      '  --amber-soft: #2D2418;',
      '  --danger: #E07070;',
      '  --danger-soft: #2F1D1E;',
      '  --hairline: #2C3138;',
      '  --focus-ring: #F2F3F5;',
      '  --canvas-bg: #15181C;',
      '  --canvas-grid: #252A30;',
      '  --canvas-axis: #9DA3AA;',
      '}',
      '.ma-shell { max-width: 1440px; margin: 0 auto; padding: 12px 18px 28px; }',
      '.ma-num { font-variant-numeric: tabular-nums; }',
      '.ma-mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }',
      '.ma-btn {',
      '  appearance: none;',
      '  border: 0;',
      '  box-shadow: none;',
      '  background: transparent;',
      '  color: var(--ink-body);',
      '  font-family: inherit;',
      '  font-size: 12.5px;',
      '  font-weight: 500;',
      '  line-height: 1.2;',
      '  padding: 7px 11px;',
      '  border-radius: 6px;',
      '  cursor: pointer;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  gap: 5px;',
      '  white-space: nowrap;',
      '  transition: background-color 140ms ease, color 140ms ease;',
      '}',
      '.ma-btn:hover { background: var(--bg-hover); color: var(--ink-heading); }',
      '.ma-btn:focus-visible, .ma-input:focus-visible, .ma-select:focus-visible, .ma-tab:focus-visible, .ma-game-item:focus-visible {',
      '  outline: 2px solid var(--focus-ring);',
      '  outline-offset: 2px;',
      '}',
      '.ma-btn-primary { background: var(--primary-bg); color: var(--primary-ink); font-weight: 600; }',
      '.ma-btn-primary:hover { background: var(--primary-hover); color: var(--primary-ink); }',
      '.ma-btn-quiet { background: var(--bg-surface); color: var(--ink-body); }',
      '.ma-btn-quiet:hover { background: var(--bg-selected); color: var(--ink-heading); }',
      '.ma-btn-warn { color: var(--amber); }',
      '.ma-btn-warn:hover { background: var(--amber-soft); color: var(--amber); }',
      '.ma-btn-danger { color: var(--danger); }',
      '.ma-btn-danger:hover { background: var(--danger-soft); color: var(--danger); }',
      '.ma-btn-active { background: var(--bg-selected); color: var(--ink-heading); font-weight: 600; }',
      '.ma-header {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 12px;',
      '  min-height: 46px;',
      '  padding-bottom: 10px;',
      '  flex-wrap: wrap;',
      '}',
      '.ma-brand { display: flex; align-items: baseline; gap: 10px; min-width: 0; flex-wrap: wrap; }',
      '.ma-title { margin: 0; font-size: 18px; font-weight: 650; color: var(--ink-heading); letter-spacing: -0.02em; }',
      '.ma-subtitle { font-size: 12px; color: var(--ink-secondary); }',
      '.ma-header-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }',
      '.ma-source-tag {',
      '  font-size: 11.5px;',
      '  font-weight: 500;',
      '  padding: 4px 8px;',
      '  border-radius: 5px;',
      '  background: var(--bg-surface);',
      '  color: var(--ink-secondary);',
      '}',
      '.ma-source-tag[data-mode="live"] { background: var(--ghost-soft); color: var(--ghost-accent); }',
      '.ma-mobile-drawer-btn { display: none; }',
      '.ma-kpi-strip {',
      '  display: grid;',
      '  grid-template-columns: repeat(4, minmax(0, 1fr));',
      '  gap: 12px;',
      '  background: var(--bg-surface);',
      '  border-radius: 8px;',
      '  padding: 10px 16px;',
      '  margin-bottom: 14px;',
      '}',
      '.ma-kpi { min-width: 0; }',
      '.ma-kpi-label { font-size: 11.5px; color: var(--ink-secondary); }',
      '.ma-kpi-val { font-size: 18px; font-weight: 650; color: var(--ink-heading); line-height: 1.25; margin-top: 2px; }',
      '.ma-kpi-note { font-size: 11px; color: var(--ink-secondary); }',
      '.ma-layout {',
      '  display: grid;',
      '  grid-template-columns: 274px minmax(0, 1fr);',
      '  gap: 16px;',
      '  align-items: start;',
      '}',
      '.ma-sidebar {',
      '  position: sticky;',
      '  top: 12px;',
      '  align-self: start;',
      '  background: var(--bg-surface);',
      '  border-radius: 8px;',
      '  padding: 12px;',
      '  min-width: 0;',
      '}',
      '.ma-field-label { display: block; font-size: 11.5px; font-weight: 600; color: var(--ink-heading); margin-bottom: 5px; }',
      '.ma-input {',
      '  width: 100%;',
      '  background: var(--bg-page);',
      '  color: var(--ink-heading);',
      '  border: 1px solid var(--hairline);',
      '  border-radius: 6px;',
      '  padding: 7px 10px;',
      '  font-family: inherit;',
      '  font-size: 12.5px;',
      '  line-height: 1.3;',
      '}',
      '.ma-select {',
      '  width: 100%;',
      '  background: var(--bg-page);',
      '  color: var(--ink-heading);',
      '  border: 0;',
      '  box-shadow: none;',
      '  border-radius: 6px;',
      '  padding: 7px 10px;',
      '  font-family: inherit;',
      '  font-size: 12.5px;',
      '  line-height: 1.3;',
      '  cursor: pointer;',
      '}',
      '.ma-select:hover { background: var(--bg-hover); }',
      '.ma-panel .ma-input { border: 0; background: var(--bg-page); }',
      '.ma-input::placeholder { color: var(--ink-secondary); }',
      '.ma-filter-group { display: flex; flex-wrap: wrap; gap: 3px; margin: 10px 0 8px; }',
      '.ma-filter-btn {',
      '  appearance: none;',
      '  border: 0;',
      '  box-shadow: none;',
      '  background: transparent;',
      '  color: var(--ink-secondary);',
      '  font-family: inherit;',
      '  font-size: 12px;',
      '  font-weight: 500;',
      '  padding: 5px 8px;',
      '  border-radius: 5px;',
      '  cursor: pointer;',
      '}',
      '.ma-filter-btn:hover { background: var(--bg-hover); color: var(--ink-heading); }',
      '.ma-filter-btn[aria-pressed="true"] { background: var(--bg-selected); color: var(--ink-heading); font-weight: 600; }',
      '.ma-filter-meta {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 6px;',
      '  font-size: 11.5px;',
      '  color: var(--ink-secondary);',
      '  margin-bottom: 8px;',
      '}',
      '.ma-game-list {',
      '  list-style: none;',
      '  margin: 0;',
      '  padding: 0 2px 12px 0;',
      '  max-height: calc(100vh - 280px);',
      '  overflow-y: auto;',
      '  scroll-padding-bottom: 12px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 2px;',
      '}',
      '.ma-game-list-wrap { position: relative; }',
      '.ma-game-item {',
      '  width: 100%;',
      '  text-align: left;',
      '  appearance: none;',
      '  border: 0;',
      '  box-shadow: none;',
      '  background: transparent;',
      '  color: var(--ink-body);',
      '  font-family: inherit;',
      '  padding: 7px 9px;',
      '  border-radius: 6px;',
      '  cursor: pointer;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '}',
      '.ma-game-item:hover { background: var(--bg-hover); color: var(--ink-heading); }',
      '.ma-game-item[aria-current="true"] { background: var(--bg-selected); color: var(--ink-heading); font-weight: 600; }',
      '.ma-game-title-wrap { min-width: 0; overflow: hidden; }',
      '.ma-game-name { display: block; font-size: 12.5px; color: inherit; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.ma-game-sub { display: block; font-size: 11px; color: var(--ink-secondary); font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.ma-game-tier { font-size: 11px; color: var(--ink-secondary); flex-shrink: 0; }',
      '.ma-game-tier[data-tier="tier_s"] { color: var(--ghost-accent); font-weight: 600; }',
      '.ma-quarantine-note { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--hairline); font-size: 11px; color: var(--ink-secondary); line-height: 1.4; }',
      '.ma-main { min-width: 0; display: flex; flex-direction: column; gap: 14px; }',
      '.ma-panel { background: var(--bg-surface); border-radius: 8px; padding: 14px 16px; min-width: 0; }',
      '.ma-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }',
      '.ma-panel-title { margin: 0; font-size: 14px; font-weight: 650; color: var(--ink-heading); }',
      '.ma-game-head-bar { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 2px 2px 4px; }',
      '.ma-active-game-title { margin: 0; font-size: 17px; font-weight: 650; color: var(--ink-heading); }',
      '.ma-active-meta { display: flex; flex-wrap: wrap; gap: 10px; font-size: 12px; color: var(--ink-secondary); margin-top: 2px; }',
      '.ma-deeplink-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; max-width: 100%; }',
      '.ma-deeplink-code { font-size: 11.5px; color: var(--ink-secondary); background: var(--bg-surface); padding: 6px 9px; border-radius: 5px; max-width: 100%; overflow-wrap: anywhere; }',
      '.ma-legend { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--ink-secondary); }',
      '.ma-legend-item { display: inline-flex; align-items: center; gap: 6px; }',
      '.ma-swatch-player { width: 14px; height: 2px; background: var(--ink-heading); display: inline-block; }',
      '.ma-swatch-ghost { width: 14px; height: 0; border-top: 2px dashed var(--ghost-accent); display: inline-block; }',
      '.ma-status-pill { font-size: 11.5px; font-weight: 600; padding: 3px 8px; border-radius: 5px; background: var(--bg-selected); color: var(--ink-heading); }',
      '.ma-status-pill[data-tone="warn"] { background: var(--amber-soft); color: var(--amber); }',
      '.ma-status-pill[data-tone="danger"] { background: var(--danger-soft); color: var(--danger); }',
      '.ma-status-pill[data-tone="info"] { background: var(--ghost-soft); color: var(--ghost-accent); }',
      '.ma-canvas-wrap { position: relative; width: 100%; height: 210px; border-radius: 6px; background: var(--canvas-bg); overflow: hidden; cursor: ew-resize; }',
      '.ma-canvas-wrap canvas { display: block; width: 100%; height: 100%; }',
      /* Non-blocking Spectator HUD Telemetry Strip & AI Ghost Timeline Scrubber */
      '.ma-hud-strip {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  flex-wrap: wrap;',
      '  padding: 7px 10px;',
      '  margin-bottom: 8px;',
      '  border-radius: 6px;',
      '  background: var(--bg-page);',
      '  font-size: 11.5px;',
      '}',
      '.ma-hud-group { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; }',
      '.ma-hud-chip {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 4px;',
      '  padding: 2px 7px;',
      '  border-radius: 4px;',
      '  background: var(--bg-surface);',
      '  color: var(--ink-body);',
      '  font-weight: 500;',
      '  white-space: nowrap;',
      '}',
      '.ma-hud-chip strong { color: var(--ink-heading); font-weight: 650; }',
      '.ma-hud-chip[data-tone="info"] { background: var(--ghost-soft); color: var(--ghost-accent); }',
      '.ma-hud-chip[data-tone="warn"] { background: var(--amber-soft); color: var(--amber); }',
      '.ma-hud-chip[data-tone="danger"] { background: var(--danger-soft); color: var(--danger); }',
      '.ma-hud-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--ghost-accent); display: inline-block; flex-shrink: 0; }',
      '.ma-hud-dot[data-state="paused"] { background: var(--slate-muted); }',
      '.ma-scrubber-box {',
      '  margin-top: 8px;',
      '  padding: 8px 10px;',
      '  border-radius: 6px;',
      '  background: var(--bg-page);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 6px;',
      '}',
      '.ma-scrubber-row { display: flex; align-items: center; gap: 10px; }',
      '.ma-scrubber {',
      '  flex: 1 1 auto;',
      '  width: 100%;',
      '  height: 20px;',
      '  margin: 0;',
      '  border: 0;',
      '  background: transparent;',
      '  accent-color: var(--ghost-accent);',
      '  cursor: pointer;',
      '}',
      '.ma-scrubber:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; border-radius: 4px; }',
      '.ma-milestone-row { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }',
      '.ma-milestone-btn {',
      '  appearance: none;',
      '  border: 0;',
      '  box-shadow: none;',
      '  background: var(--bg-surface);',
      '  color: var(--ink-secondary);',
      '  font-family: inherit;',
      '  font-size: 11px;',
      '  font-weight: 500;',
      '  padding: 3px 7px;',
      '  border-radius: 4px;',
      '  cursor: pointer;',
      '}',
      '.ma-milestone-btn:hover { background: var(--bg-hover); color: var(--ink-heading); }',
      '.ma-milestone-btn[aria-pressed="true"] { background: var(--ghost-soft); color: var(--ghost-accent); font-weight: 650; }',
      '.ma-milestone-btn:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }',
      '.ma-thought-line {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  flex-wrap: wrap;',
      '  font-size: 11.5px;',
      '  color: var(--ink-body);',
      '  padding-top: 4px;',
      '  border-top: 1px solid var(--hairline);',
      '}',
      '.ma-shortcut-sheet {',
      '  margin-top: 8px;',
      '  padding: 7px 10px;',
      '  border-radius: 6px;',
      '  background: var(--bg-page);',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 10px;',
      '  flex-wrap: wrap;',
      '  font-size: 11.5px;',
      '  color: var(--ink-secondary);',
      '}',
      '.ma-shortcut-item { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }',
      '.ma-kbd {',
      '  display: inline-block;',
      '  padding: 1px 5px;',
      '  border-radius: 4px;',
      '  background: var(--bg-selected);',
      '  color: var(--ink-heading);',
      '  font-family: var(--mono);',
      '  font-size: 10.5px;',
      '  font-weight: 600;',
      '}',
      '.ma-canvas-caption { margin: 6px 2px 0; font-size: 11px; color: var(--ink-secondary); text-align: right; line-height: 1.4; }',
      '.ma-telemetry-grid {',
      '  display: grid;',
      '  grid-template-columns: repeat(6, minmax(0, 1fr));',
      '  gap: 8px;',
      '  margin-top: 10px;',
      '  padding: 9px 10px;',
      '  border-radius: 6px;',
      '  background: var(--bg-page);',
      '}',
      '.ma-tele-cell { min-width: 0; }',
      '.ma-tele-k { font-size: 11px; color: var(--ink-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.ma-tele-v { font-size: 13.5px; font-weight: 650; color: var(--ink-heading); margin-top: 1px; }',
      '.ma-tele-v[data-tone="warn"] { color: var(--amber); }',
      '.ma-tele-v[data-tone="danger"] { color: var(--danger); }',
      '.ma-controls-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 10px; }',
      '.ma-controls-inline { margin-top: 0; }',
      '.ma-ledger-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 9px; }',
      '.ma-progress-track { width: 100%; height: 8px; border-radius: 4px; background: var(--bg-track); overflow: hidden; display: flex; }',
      '.ma-seg-settled { background: var(--ink-heading); height: 100%; }',
      '.ma-seg-held { background: var(--ghost-accent); height: 100%; }',
      '.ma-ledger-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-top: 9px; }',
      '.ma-inline-msg { font-size: 12px; color: var(--ink-secondary); margin: 0; overflow-wrap: anywhere; }',
      '.ma-inline-msg[data-tone="warn"] { color: var(--amber); }',
      '.ma-inline-msg[data-tone="danger"] { color: var(--danger); }',
      '.ma-split-grid { display: grid; grid-template-columns: minmax(0, 1.24fr) minmax(0, 1fr); gap: 14px; align-items: start; }',
      '.ma-tablist { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; background: var(--bg-page); padding: 4px; border-radius: 7px; margin-bottom: 12px; }',
      '.ma-tab {',
      '  position: relative;',
      '  appearance: none;',
      '  border: 0;',
      '  box-shadow: none;',
      '  background: transparent;',
      '  color: var(--ink-secondary);',
      '  font-family: inherit;',
      '  text-align: left;',
      '  padding: 8px 9px;',
      '  border-radius: 5px;',
      '  cursor: pointer;',
      '  min-width: 0;',
      '}',
      '.ma-tab:hover { background: var(--bg-hover); color: var(--ink-heading); }',
      '.ma-tab[aria-selected="true"] { background: var(--bg-selected); color: var(--ink-heading); }',
      '.ma-tab[aria-selected="true"]::after {',
      '  content: "";',
      '  position: absolute;',
      '  left: 9px;',
      '  right: 9px;',
      '  bottom: 2px;',
      '  height: 2px;',
      '  background: var(--ink-heading);',
      '}',
      '.ma-tab-title { display: block; font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.ma-tab-sub { display: block; font-size: 11px; color: var(--ink-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.ma-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 10px 0; }',
      '.ma-form-full { grid-column: 1 / -1; }',
      '.ma-kv-list { margin: 8px 0 10px; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; }',
      '.ma-kv-row { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; font-size: 12.5px; padding: 4px 0; border-bottom: 1px solid var(--hairline); }',
      '.ma-kv-row:last-child { border-bottom: 0; }',
      '.ma-kv-k { color: var(--ink-secondary); flex-shrink: 0; }',
      '.ma-kv-v { color: var(--ink-heading); font-weight: 500; text-align: right; min-width: 0; overflow-wrap: anywhere; }',
      '.ma-kv-ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }',
      '.ma-radar-layout { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }',
      '.ma-radar-svg { width: 256px; max-width: 100%; height: auto; display: block; flex-shrink: 0; }',
      '.ma-radar-table { flex: 1 1 160px; min-width: 0; display: flex; flex-direction: column; gap: 6px; }',
      '.ma-radar-row { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 8px; align-items: baseline; font-size: 12px; }',
      '.ma-radar-axis-name { color: var(--ink-body); }',
      '.ma-radar-axis-p { color: var(--ink-heading); font-weight: 650; }',
      '.ma-radar-axis-g { color: var(--ghost-accent); font-weight: 500; }',
      '.ma-table-wrap { width: 100%; overflow-x: auto; }',
      '.ma-table { width: 100%; border-collapse: collapse; font-size: 12px; min-width: 520px; }',
      '.ma-table th { text-align: left; font-weight: 600; color: var(--ink-secondary); padding: 6px 8px; border-bottom: 1px solid var(--hairline); white-space: nowrap; }',
      '.ma-table td { padding: 7px 8px; border-bottom: 1px solid var(--hairline); color: var(--ink-body); vertical-align: top; }',
      '.ma-table tr:last-child td { border-bottom: 0; }',
      '.ma-empty { padding: 14px 8px; text-align: center; color: var(--ink-secondary); font-size: 12.5px; }',
      '.ma-footnote { font-size: 11.5px; color: var(--ink-secondary); padding: 4px 2px 0; line-height: 1.5; overflow-wrap: anywhere; }',
      '.ma-toast { margin-top: 8px; padding: 7px 10px; border-radius: 6px; background: var(--bg-page); color: var(--ink-heading); font-size: 12px; overflow-wrap: anywhere; }',
      '.ma-toast[data-tone="warn"] { background: var(--amber-soft); color: var(--amber); }',
      '.ma-toast[data-tone="danger"] { background: var(--danger-soft); color: var(--danger); }',
      '@media (max-width: 1080px) {',
      '  .ma-split-grid { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-telemetry-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }',
      '}',
      '@media (max-width: 820px) {',
      '  .ma-shell { padding: 10px 12px 24px; }',
      '  .ma-layout { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-sidebar { position: static; display: none; }',
      '  .ma-sidebar[data-open="true"] { display: block; }',
      '  .ma-mobile-drawer-btn { display: inline-flex; }',
      '  .ma-kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 10px 12px; }',
      '  .ma-ledger-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
      '  .ma-tablist { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
      '  .ma-form-grid { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-brand { gap: 4px; }',
      '  .ma-title { font-size: 16px; }',
      '}',
      '@media (max-width: 768px) {',
      '  .ma-btn, .ma-filter-btn, .ma-tab, .ma-game-item, .ma-milestone-btn { min-height: 44px; min-width: 44px; }',
      '  .ma-input, .ma-select { font-size: 16px; min-height: 44px; }',
      '}',
      '@media (max-width: 640px) {',
      '  .ma-canvas-caption { text-align: left; }',
      '  .ma-table-wrap { overflow-x: visible; }',
      '  .ma-table { min-width: 0; display: block; }',
      '  .ma-table thead { display: none; }',
      '  .ma-table tbody { display: flex; flex-direction: column; gap: 0; }',
      '  .ma-table tr {',
      '    display: grid;',
      '    grid-template-columns: auto minmax(0, 1fr) auto;',
      '    grid-template-areas: "time kind delta" "key key result";',
      '    gap: 3px 8px;',
      '    padding: 8px 2px;',
      '    border-bottom: 1px solid var(--hairline);',
      '  }',
      '  .ma-table tr:last-child { border-bottom: 0; }',
      '  .ma-table td { border-bottom: 0; padding: 0; min-width: 0; overflow-wrap: anywhere; }',
      '  .ma-table td[data-col="time"] { grid-area: time; color: var(--ink-secondary); font-size: 11px; }',
      '  .ma-table td[data-col="kind"] { grid-area: kind; font-weight: 600; color: var(--ink-heading); font-size: 12px; }',
      '  .ma-table td[data-col="delta"] { grid-area: delta; text-align: right; font-weight: 500; color: var(--ink-heading); font-size: 11.5px; }',
      '  .ma-table td[data-col="key"] { grid-area: key; color: var(--ink-secondary); font-size: 11px; }',
      '  .ma-table td[data-col="result"] { grid-area: result; text-align: right; color: var(--ink-body); font-size: 11.5px; white-space: nowrap; }',
      '}',
      '@media (max-width: 460px) {',
      '  .ma-telemetry-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
      '  .ma-canvas-wrap { height: 180px; }',
      '  .ma-kpi-val { font-size: 16px; }',
      '  .ma-radar-svg { width: 100%; max-width: 300px; margin: 0 auto; }',
      '}',
      '@media (prefers-reduced-motion: reduce) {',
      '  .ma-v3-pve * { transition: none !important; animation: none !important; }',
      '}',
      '@media (forced-colors: active) {',
      '  .ma-btn-primary, .ma-tab[aria-selected="true"], .ma-game-item[aria-current="true"], .ma-filter-btn[aria-pressed="true"] { outline: 2px solid Highlight; outline-offset: -2px; }',
      '  .ma-panel, .ma-sidebar, .ma-kpi-strip { border: 1px solid CanvasText; }',
      '  .ma-canvas-wrap { border: 1px solid CanvasText; }',
      '}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function createInitialState(opts) {
    var parsed = parseDeepLink((typeof window !== 'undefined' && window.location) ? window.location.search : '');
    var initialGameId = (opts && opts.game) || parsed.game || 'waky-musket-brawl';
    if (!getGameById(initialGameId, CATALOG)) initialGameId = 'waky-musket-brawl';
    var game = getGameById(initialGameId, CATALOG);
    var seed = (opts && opts.seed) || parsed.seed || 20261226;
    var ghostId = (opts && opts.ghost) || parsed.ghost || GHOST_ANCHORS[0].id;
    var traj = createGhostTrajectory(game.game_id, seed, ghostId, game.max_steps);
    var initialTick = clamp(Number((opts && opts.tick != null) ? opts.tick : parsed.tick), 0, traj.steps);

    return {
      theme: (opts && opts.theme === 'dark') ? 'dark' : 'light',
      apiMode: 'offline', // 'offline' | 'live'
      apiBase: (opts && typeof opts.apiBase === 'string') ? opts.apiBase.replace(/\/$/, '') : '',
      drawerOpen: false,
      catalog: CATALOG.map(function (g) { return Object.assign({}, g); }),
      filterTab: 'all',
      searchQuery: '',
      selectedGameId: game.game_id,
      seed: Number(seed),
      ghostId: getGhostAnchor(ghostId).id,
      trajectory: traj,
      tick: initialTick,
      playing: false,
      playbackSpeed: 1,
      liveFps: 60,
      shortcutsOpen: false,
      settled: false,
      heartbeat: { ok: true, code: 'healthy', drift_ms: 120, label: '心跳正常', strikes: 0 },
      lastWallMs: 0,
      funnelTier: 'l0',
      l0Trials: 1050,
      l1DailyUsedUsd: 3.40,
      l1MinUsedUsd: 0.08,
      sealedPoolReady: 64,
      sealedMatchToken: null,
      ledger: {
        userId: 'usr_demo_preview',
        matchId: 'mch_' + game.game_id.replace(/[^a-z0-9]/gi, '').slice(0, 8) + '_' + String(seed).slice(-4),
        grantTotal: 500,
        available: 440,
        held: 60,
        settledTotal: 0,
        sessionCeiling: 60,
        sessionSettled: 0,
        refunded: 0,
        epochSeq: 0,
        leaseSeconds: LEASE_TTL_SECONDS,
        status: 'active', // 'active' | 'settled' | 'rolled_back' | 'expired_reaped'
        orphanHolds: 0,
        errorPct: 0,
        seenKeys: {},
        lastNote: '会话上限已冻结 60 积分，杜绝局中 402 爆房。',
        lastTone: 'normal'
      },
      radarSnapshot: null,
      byokModel: OFFICIAL_MODELS[0],
      byokStatus: '尚未提交内存密钥校验。',
      byokTone: 'normal',
      copyToast: '',
      runSeq: 1,
      logs: [
        { time: '#1 T+0s', kind: '冻结', key: 'ceiling_hold:init', result: '已冻结上限', delta: '-60 可用 / +60 冻结' },
        { time: '#1 T+5s', kind: '心跳', key: 'tick:' + initialTick, result: '正常 (+120ms)', delta: '0' }
      ]
    };
  }

  function formatTimeStamp(tick, runSeq) {
    return '#' + (runSeq || 1) + ' T+' + Math.round(tick * 0.5) + 's';
  }

  function computeLedgerErrorPct(ledger) {
    var totalAccounted = Number((ledger.available + ledger.held + ledger.settledTotal).toFixed(4));
    var diff = Math.abs(totalAccounted - ledger.grantTotal);
    return ledger.grantTotal > 0 ? Number(((diff / ledger.grantTotal) * 100).toFixed(2)) : 0;
  }

  function drawArenaCanvas(canvas, state) {
    if (!canvas || typeof canvas.getContext !== 'function') return;
    var wrap = canvas.parentElement;
    var rect = wrap && typeof wrap.getBoundingClientRect === 'function'
      ? wrap.getBoundingClientRect()
      : { width: 640, height: 204 };
    var cssW = Math.max(200, Math.round(rect.width || 640));
    var cssH = Math.max(150, Math.round(rect.height || 204));
    var dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? Math.min(2, window.devicePixelRatio) : 1;

    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var isDark = state.theme === 'dark';
    var bg = isDark ? '#15181C' : '#FFFFFF';
    var grid = isDark ? '#252A30' : '#EAEDF0';
    var axis = isDark ? '#9DA3AA' : '#646669';
    var playerColor = isDark ? '#F2F3F5' : '#191C1D';
    var ghostColor = isDark ? '#6CA0CC' : '#2B5B84';
    var ghostFill = isDark ? 'rgba(108, 160, 204, 0.12)' : 'rgba(43, 91, 132, 0.08)';
    var warnColor = isDark ? '#E0A458' : '#9A5B13';
    var dangerColor = isDark ? '#E07070' : '#A33131';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cssW, cssH);

    var padL = 42;
    var padR = 16;
    var padT = 16;
    var padB = 26;
    var plotW = Math.max(40, cssW - padL - padR);
    var plotH = Math.max(40, cssH - padT - padB);

    var traj = state.trajectory;
    var maxTick = traj.steps;
    var curTick = clamp(state.tick, 0, maxTick);

    function xAt(tick) { return padL + (tick / maxTick) * plotW; }
    function yAt(score) { return padT + (1 - clamp(score, 0, 1)) * plotH; }

    // Grid lines
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.font = '11px "SF Mono", ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = axis;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    [0, 0.25, 0.5, 0.75, 1].forEach(function (val) {
      var y = Math.round(yAt(val)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(cssW - padR, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(2), padL - 6, y);
    });

    // Bottom X tick labels
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (r) {
      var t = Math.round(maxTick * r);
      var x = xAt(t);
      if (r === 0) ctx.textAlign = 'left';
      else if (r === 1) ctx.textAlign = 'right';
      else ctx.textAlign = 'center';
      ctx.fillText('T' + t, x, padT + plotH + 8);
    });

    // Danger bars along bottom edge of plot
    var barStep = Math.max(1, Math.ceil(maxTick / 48));
    for (var d = 0; d <= curTick; d += barStep) {
      var df = traj.player_frames[d];
      if (!df) continue;
      var bx = xAt(d);
      var bh = Math.max(2, df.danger_index * 16);
      ctx.fillStyle = df.danger_index > 0.65 ? dangerColor : (df.danger_index > 0.45 ? warnColor : grid);
      ctx.globalAlpha = df.danger_index > 0.45 ? 0.45 : 0.7;
      ctx.fillRect(bx, padT + plotH - bh, Math.max(2, (plotW / (maxTick / barStep)) - 1), bh);
    }
    ctx.globalAlpha = 1;

    // Ghost full reference faint curve
    ctx.beginPath();
    traj.ghost_frames.forEach(function (f, i) {
      if (i === 0) ctx.moveTo(xAt(f.tick), yAt(f.score_norm));
      else ctx.lineTo(xAt(f.tick), yAt(f.score_norm));
    });
    ctx.strokeStyle = isDark ? 'rgba(108, 160, 204, 0.30)' : 'rgba(43, 91, 132, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Differential lead/lag band between player and ghost up to curTick
    if (curTick >= 1) {
      for (var bi = 0; bi < curTick; bi++) {
        var p0 = traj.player_frames[bi];
        var p1 = traj.player_frames[bi + 1];
        var g0 = traj.ghost_frames[bi];
        var g1 = traj.ghost_frames[bi + 1];
        if (!p0 || !p1 || !g0 || !g1) continue;
        var lead = ((p0.score_norm + p1.score_norm) - (g0.score_norm + g1.score_norm)) >= 0;
        ctx.beginPath();
        ctx.moveTo(xAt(p0.tick), yAt(p0.score_norm));
        ctx.lineTo(xAt(p1.tick), yAt(p1.score_norm));
        ctx.lineTo(xAt(g1.tick), yAt(g1.score_norm));
        ctx.lineTo(xAt(g0.tick), yAt(g0.score_norm));
        ctx.closePath();
        ctx.fillStyle = lead
          ? (isDark ? 'rgba(108, 160, 204, 0.14)' : 'rgba(43, 91, 132, 0.09)')
          : (isDark ? 'rgba(224, 164, 88, 0.15)' : 'rgba(154, 91, 19, 0.10)');
        ctx.fill();
      }
    }

    // Ghost dashed line up to curTick
    ctx.beginPath();
    for (var g2 = 0; g2 <= curTick; g2++) {
      var gf2 = traj.ghost_frames[g2];
      if (g2 === 0) ctx.moveTo(xAt(gf2.tick), yAt(gf2.score_norm));
      else ctx.lineTo(xAt(gf2.tick), yAt(gf2.score_norm));
    }
    ctx.strokeStyle = ghostColor;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Player solid line up to curTick
    ctx.beginPath();
    for (var pi = 0; pi <= curTick; pi++) {
      var pf = traj.player_frames[pi];
      if (pi === 0) ctx.moveTo(xAt(pf.tick), yAt(pf.score_norm));
      else ctx.lineTo(xAt(pf.tick), yAt(pf.score_norm));
    }
    ctx.strokeStyle = playerColor;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Milestone inflection diamonds along track
    var milestones = extractGhostMilestones(traj);
    for (var mi = 0; mi < milestones.length; mi++) {
      var ms = milestones[mi];
      if (ms.kind === 'start' || ms.kind === 'end') continue;
      var mf = traj.player_frames[ms.tick];
      if (!mf) continue;
      var mx = xAt(ms.tick);
      var my = yAt(mf.score_norm);
      ctx.save();
      ctx.fillStyle = ms.kind === 'danger' ? dangerColor : warnColor;
      ctx.globalAlpha = ms.tick <= curTick ? 0.92 : 0.42;
      ctx.beginPath();
      ctx.moveTo(mx, my - 4.5);
      ctx.lineTo(mx + 4.5, my);
      ctx.lineTo(mx, my + 4.5);
      ctx.lineTo(mx - 4.5, my);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Current cursor vertical line
    var cx = Math.round(xAt(curTick)) + 0.5;
    ctx.strokeStyle = state.heartbeat.ok ? grid : (state.heartbeat.code === 'slowdown_suspected' ? warnColor : dangerColor);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, padT);
    ctx.lineTo(cx, padT + plotH);
    ctx.stroke();

    // Endpoint markers
    var pNow = traj.player_frames[curTick];
    var gNow = traj.ghost_frames[curTick];
    if (gNow) {
      ctx.beginPath();
      ctx.arc(cx, yAt(gNow.score_norm), 3.6, 0, Math.PI * 2);
      ctx.fillStyle = ghostColor;
      ctx.fill();
    }
    if (pNow) {
      ctx.beginPath();
      ctx.arc(cx, yAt(pNow.score_norm), 4.2, 0, Math.PI * 2);
      ctx.fillStyle = playerColor;
      ctx.fill();
    }

    // Inline endpoint label (never clipped)
    if (pNow && gNow) {
      var onLeft = cx > cssW - 140;
      ctx.font = '11px "SF Mono", ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = onLeft ? 'right' : 'left';
      ctx.textBaseline = 'middle';
      var lx = onLeft ? cx - 9 : cx + 9;
      ctx.fillStyle = playerColor;
      ctx.fillText('玩家 ' + pNow.score_norm.toFixed(2), lx, clamp(yAt(pNow.score_norm) - 8, padT + 8, padT + plotH - 22));
      ctx.fillStyle = ghostColor;
      ctx.fillText('幽灵 ' + gNow.score_norm.toFixed(2), lx, clamp(yAt(gNow.score_norm) + 10, padT + 20, padT + plotH - 8));
    }
  }

  function mount(container, options) {
    if (!container || typeof document === 'undefined') {
      return null;
    }
    injectStyles();
    var opts = options || {};
    var state = createInitialState(opts);
    var memByokKey = ''; // Closure-only memory! NEVER written to localStorage/sessionStorage/cookie/URL/DOM!
    var rafId = null;
    var playTimer = null;
    var leaseTimer = null;
    var resizeObserver = null;
    var destroyed = false;

    container.classList.add('ma-v3-pve');
    container.setAttribute('data-theme', state.theme);
    if (opts.standalone && typeof document.documentElement !== 'undefined') {
      document.documentElement.setAttribute('data-theme', state.theme);
    }

    function currentGame() {
      return getGameById(state.selectedGameId, state.catalog) || state.catalog[0];
    }

    function currentFrames() {
      var idx = clamp(state.tick, 0, state.trajectory.steps);
      return {
        player: state.trajectory.player_frames[idx] || state.trajectory.player_frames[0],
        ghost: state.trajectory.ghost_frames[idx] || state.trajectory.ghost_frames[0]
      };
    }

    function addLog(kind, key, result, delta) {
      state.logs.unshift({
        time: formatTimeStamp(state.tick, state.runSeq),
        kind: kind,
        key: key,
        result: result,
        delta: delta
      });
      if (state.logs.length > 12) state.logs.length = 12;
    }

    function stopTimers() {
      if (playTimer) {
        clearInterval(playTimer);
        playTimer = null;
      }
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      state.playing = false;
    }

    function scheduleRedraw() {
      var canvas = container.querySelector('#maGhostCanvas');
      if (canvas) drawArenaCanvas(canvas, state);
    }

    function selectGame(gameId, resetTick) {
      var found = getGameById(gameId, state.catalog);
      if (!found) return;
      stopTimers();
      state.selectedGameId = found.game_id;
      state.runSeq += 1;
      state.trajectory = createGhostTrajectory(found.game_id, state.seed, state.ghostId, found.max_steps);
      state.tick = resetTick === false ? clamp(state.tick, 0, state.trajectory.steps) : Math.min(24, state.trajectory.steps);
      state.settled = false;
      state.radarSnapshot = null;
      state.heartbeat = { ok: true, code: 'healthy', drift_ms: 110, label: '心跳正常', strikes: 0 };
      state.sealedMatchToken = null;
      state.drawerOpen = false;
      if (!found.paid_pve_allowed && state.funnelTier === 'l2') {
        state.funnelTier = 'l0';
      }
      resetLedgerForGame(found);
      render();
    }

    function resetLedgerForGame(game) {
      var ceil = game.paid_pve_allowed ? 60 : 0;
      var holdNow = game.paid_pve_allowed ? 60 : 0;
      state.ledger = {
        userId: 'usr_demo_preview',
        matchId: 'mch_' + game.game_id.replace(/[^a-z0-9]/gi, '').slice(0, 8) + '_' + String(state.seed).slice(-4),
        grantTotal: 500,
        available: 500 - holdNow,
        held: holdNow,
        settledTotal: 0,
        sessionCeiling: ceil,
        sessionSettled: 0,
        refunded: 0,
        epochSeq: 0,
        leaseSeconds: LEASE_TTL_SECONDS,
        status: game.paid_pve_allowed ? 'active' : 'free_l0',
        orphanHolds: 0,
        errorPct: 0,
        seenKeys: {},
        lastNote: game.paid_pve_allowed
          ? '会话上限已冻结 60 积分，杜绝局中 402 爆房。'
          : 'Tier-B 仅限免费 L0 娱乐幽灵赛（不扣积分、不含付费 OCR）。',
        lastTone: 'normal'
      };
      addLog(game.paid_pve_allowed ? '冻结' : 'L0', 'switch:' + game.game_id, game.paid_pve_allowed ? '上限冻结 60' : '零成本免费局', game.paid_pve_allowed ? '-60 / +60' : '0');
    }

    function stepBy(delta) {
      var nextTick = clamp(state.tick + delta, 0, state.trajectory.steps);
      if (nextTick === state.tick) {
        if (delta > 0) stopTimers();
        render();
        return;
      }
      var prevTick = state.tick;
      state.tick = nextTick;
      var frames = currentFrames();
      var prev = { t_wall_ms: state.lastWallMs || 0, t_virtual_ms: prevTick * 500, tick: prevTick };
      var next = { t_wall_ms: (state.lastWallMs || 0) + Math.max(120, Math.round(520 / Math.max(1, state.playbackSpeed))), t_virtual_ms: state.tick * 500, tick: state.tick };
      state.lastWallMs = next.t_wall_ms;
      if (delta > 0) {
        var hb = evaluateHeartbeat(prev, next);
        state.heartbeat = {
          ok: hb.ok,
          code: hb.code,
          drift_ms: hb.drift_ms,
          label: hb.label,
          strikes: hb.ok ? state.heartbeat.strikes : state.heartbeat.strikes + 1
        };
      }
      if (frames.player.terminal_state) {
        stopTimers();
      }
      if (delta > 0 && state.apiMode === 'live' && state.ledger.matchId && state.tick % 10 === 0) {
        callApi('POST', '/api/v3/pve/session/' + encodeURIComponent(state.ledger.matchId) + '/heartbeat', {
          t_wall_ms: next.t_wall_ms,
          t_virtual_ms: next.t_virtual_ms,
          tick: state.tick,
          score_norm: frames.player.score_norm,
          progress_pct: frames.player.progress_pct
        }).catch(function () {});
      }
      render();
    }

    function stepOnce() {
      stepBy(1);
    }

    function scrubToTick(targetTick) {
      stopTimers();
      state.tick = clamp(Math.round(Number(targetTick || 0)), 0, state.trajectory.steps);
      render();
    }

    function cycleSpeed(explicitSpeed) {
      var speeds = [1, 2, 4];
      if (explicitSpeed && speeds.indexOf(explicitSpeed) >= 0) {
        state.playbackSpeed = explicitSpeed;
      } else {
        var idx = speeds.indexOf(state.playbackSpeed);
        state.playbackSpeed = speeds[(idx + 1) % speeds.length];
      }
      if (state.playing) {
        stopTimers();
        togglePlay();
      } else {
        render();
      }
    }

    function togglePlay() {
      if (state.playing) {
        stopTimers();
        render();
        return;
      }
      if (state.tick >= state.trajectory.steps) {
        state.tick = 0;
        state.settled = false;
        state.radarSnapshot = null;
      }
      state.playing = true;
      var reduced = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var baseMs = reduced ? 420 : Math.max(55, Math.round(220 / Math.max(1, state.playbackSpeed)));
      state.liveFps = reduced ? 24 : 60;
      playTimer = setInterval(function () {
        if (destroyed) {
          stopTimers();
          return;
        }
        stepOnce();
      }, baseMs);
      render();
    }

    function simulateSlowdownAlert() {
      stopTimers();
      var prev = { t_wall_ms: 5000, t_virtual_ms: 5000, tick: Math.max(0, state.tick - 1) };
      var next = { t_wall_ms: 7650, t_virtual_ms: 5200, tick: state.tick };
      var hb = evaluateHeartbeat(prev, next);
      state.heartbeat = {
        ok: false,
        code: hb.code,
        drift_ms: hb.drift_ms,
        label: hb.label,
        strikes: state.heartbeat.strikes + 1
      };
      addLog('反作弊', 'heartbeat:drift', '慢放告警 (+' + hb.drift_ms + 'ms > 1500ms)', '标记异常');
      render();
    }

    function settleAndGenerateCard() {
      stopTimers();
      var game = currentGame();
      var frames = currentFrames();
      var lg = state.ledger;

      if (lg.status === 'active' && lg.held > 0) {
        var remaining = lg.held;
        lg.available += remaining;
        lg.held = 0;
        lg.refunded += remaining;
        lg.status = 'settled';
        lg.orphanHolds = 0;
        lg.errorPct = computeLedgerErrorPct(lg);
        lg.lastNote = '结算完成：已结算 ' + lg.sessionSettled + ' 积分，未消耗上限 ' + remaining + ' 积分已原路退回（0 孤立冻结）。';
        lg.lastTone = 'normal';
        addLog('结算', lg.matchId + ':settle', '已退回未消耗', '+' + remaining + ' 可用');
      }

      state.settled = true;
      state.radarSnapshot = computeArenaPower({
        playerScoreNorm: frames.player.score_norm,
        ghostScoreNorm: frames.ghost.score_norm,
        playerDanger: frames.player.danger_index,
        ghostDanger: frames.ghost.danger_index,
        progressPct: frames.player.progress_pct,
        driftMs: state.heartbeat.drift_ms,
        ledgerErrorPct: lg.errorPct,
        ocrUsed: game.ocr_used
      });
      if (state.apiMode === 'live' && lg.matchId) {
        callApi('POST', '/api/v3/pve/session/' + encodeURIComponent(lg.matchId) + '/settle', {
          reason: 'completed'
        }).catch(function () {});
      }
      render();
    }

    function resetArena() {
      stopTimers();
      var game = currentGame();
      state.runSeq += 1;
      state.trajectory = createGhostTrajectory(game.game_id, state.seed, state.ghostId, game.max_steps);
      state.tick = 0;
      state.settled = false;
      state.radarSnapshot = null;
      state.lastWallMs = 0;
      state.heartbeat = { ok: true, code: 'healthy', drift_ms: 0, label: '心跳正常', strikes: 0 };
      resetLedgerForGame(game);
      render();
    }

    function commitEpoch(duplicate) {
      var lg = state.ledger;
      if (lg.status !== 'active') {
        lg.lastNote = '当前会话非活跃态（' + lg.status + '），请先重开会话后再提交 Epoch 水位。';
        lg.lastTone = 'warn';
        render();
        return;
      }
      var targetSeq = duplicate ? Math.max(1, lg.epochSeq) : (lg.epochSeq + 1);
      var key = lg.matchId + ':' + targetSeq;
      if (lg.seenKeys[key]) {
        lg.lastNote = '幂等重放命中 (' + key + ')：idempotent_replay=true，不重复扣费。';
        lg.lastTone = 'normal';
        addLog('幂等', key, '重放命中 · 0 扣费', '0');
        render();
        return;
      }
      var charge = 12;
      if (charge > lg.held) {
        charge = lg.held;
      }
      if (charge <= 0) {
        lg.lastNote = '已达会话冻结上限，不再超扣积分（防爆房保护生效）。';
        lg.lastTone = 'warn';
        render();
        return;
      }
      lg.seenKeys[key] = true;
      lg.epochSeq = targetSeq;
      lg.held -= charge;
      lg.settledTotal += charge;
      lg.sessionSettled += charge;
      lg.leaseSeconds = LEASE_TTL_SECONDS;
      lg.errorPct = computeLedgerErrorPct(lg);
      lg.lastNote = 'Epoch 水位已提交 (' + key + ')，从冻结池核销 ' + charge + ' 积分，租约续期至 120s。';
      lg.lastTone = 'normal';
      addLog('水位', key, '核销成功 · 租约续期', '-' + charge + ' 冻结 / +' + charge + ' 已结');
      render();
    }

    function simulate429Rollback() {
      var lg = state.ledger;
      if (lg.status !== 'active' && lg.held === 0) {
        lg.lastNote = '无待释放冻结额，已保持 0 孤立冻结。';
        lg.lastTone = 'normal';
        render();
        return;
      }
      var refund = lg.held;
      lg.available += refund;
      lg.held = 0;
      lg.refunded += refund;
      lg.status = 'rolled_back';
      lg.orphanHolds = 0;
      lg.errorPct = computeLedgerErrorPct(lg);
      lg.lastNote = '上游 429 触发安全回滚：已结算 ' + lg.sessionSettled + ' 积分保留，未消耗 ' + refund + ' 积分全额退回，0 孤立冻结。';
      lg.lastTone = 'warn';
      addLog('429回滚', lg.matchId + ':fault', '安全退款 · 0 孤立冻结', '+' + refund + ' 可用');
      render();
    }

    function runLeaseReap() {
      var lg = state.ledger;
      if (lg.status !== 'active') {
        lg.leaseSeconds = 0;
        lg.lastNote = '租约回收扫描完成：当前无超时活跃会话（0 孤立冻结）。';
        lg.lastTone = 'normal';
        addLog('租约', 'reaper:scan', '0 笔待回收', '0');
        render();
        return;
      }
      var refund = lg.held;
      lg.available += refund;
      lg.held = 0;
      lg.refunded += refund;
      lg.leaseSeconds = 0;
      lg.status = 'expired_reaped';
      lg.orphanHolds = 0;
      lg.errorPct = computeLedgerErrorPct(lg);
      lg.lastNote = '120s TTL 租约回收触发：会话过期释放未消耗上限 ' + refund + ' 积分，账本误差 0.00%。';
      lg.lastTone = 'warn';
      addLog('租约', lg.matchId + ':reap', '过期回收已释放', '+' + refund + ' 可用');
      render();
    }

    function issueSealedChallenge() {
      var game = currentGame();
      if (!game.paid_pve_allowed) {
        state.copyToast = '拦截：Tier-B / 盲测游戏禁止进入 L2 付费密封赛（仅限 L0 免费体验）。';
        render();
        return;
      }
      var nonce = String(Date.now()).slice(-6);
      var commitment = 'sha256:' + pseudoSha256Hex(game.game_id + ':' + state.ledger.matchId + ':' + nonce);
      var hmacToken = pseudoSha256Hex(state.ledger.matchId + ':hmac:' + nonce).slice(0, 32);
      state.sealedPoolReady = Math.max(1, state.sealedPoolReady - 1);
      state.sealedMatchToken = {
        seed_id: 'seal_' + nonce,
        seed_commitment: commitment,
        hmac_token: hmacToken,
        expires_in_s: 300
      };
      addLog('密封', state.sealedMatchToken.seed_id, '已签发 HMAC（原种子隐藏）', '池余 ' + state.sealedPoolReady);
      state.copyToast = '已签发一次性 HMAC 承诺，原始种子在结算前严格保密。';
      render();
    }

    function launchL0Trial() {
      var game = currentGame();
      state.l0Trials += 1;
      state.trajectory = createGhostTrajectory(game.game_id, state.seed, state.ghostId, game.max_steps);
      state.tick = 0;
      state.settled = false;
      state.radarSnapshot = null;
      addLog('L0试玩', game.game_id + ':' + state.seed, '实时 LLM 调用 $0.00', '$0.00');
      state.copyToast = 'L0 公开种子幽灵局已就绪（实时 LLM 成本 $0.00）。';
      togglePlay();
    }

    function callApi(method, path, body, extraHeaders) {
      var headers = Object.assign({ 'Content-Type': 'application/json' }, extraHeaders || {});
      return fetch(state.apiBase + path, {
        method: method,
        headers: headers,
        body: body ? JSON.stringify(body) : undefined
      }).then(function (r) {
        return r.json().then(function (data) {
          return { status: r.status, ok: r.ok, data: data };
        });
      });
    }

    function probeLiveApi() {
      if (opts.enableApi === false) return;
      if (typeof window === 'undefined' || !window.location) return;
      if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;
      if (typeof fetch !== 'function') return;

      callApi('GET', '/api/v3/pve/health').then(function (res) {
        if (!res.ok || destroyed) return;
        state.apiMode = 'live';
        return callApi('GET', '/api/v3/pve/catalog').then(function (catRes) {
          if (!catRes.ok || destroyed) return;
          var rawList = (catRes.data && (catRes.data.games || catRes.data.items)) || [];
          var clean = rawList.map(sanitizeCatalogEntry).filter(Boolean);
          if (clean.length >= 26) {
            state.catalog = clean;
          }
          render();
        });
      }).catch(function () {
        // Stay gracefully on honest offline preview mode.
      });
    }

    function copyText(text, successMsg) {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          state.copyToast = successMsg;
          render();
        }).catch(function () {
          state.copyToast = '复制预览链接：' + text;
          render();
        });
      } else {
        state.copyToast = '当前直链：' + text;
        render();
      }
    }

    function render() {
      if (destroyed) return;
      var game = currentGame();
      var summary = getCatalogSummary(state.catalog);
      var filtered = getCatalog({ tab: state.filterTab, q: state.searchQuery }, state.catalog);
      var frames = currentFrames();
      var deepLink = buildDeepLink({
        game: game.game_id,
        seed: state.seed,
        ghost: state.ghostId,
        tick: state.tick
      });
      var lg = state.ledger;
      var settledPct = lg.sessionCeiling > 0 ? clamp((lg.sessionSettled / lg.sessionCeiling) * 100, 0, 100) : 0;
      var heldPct = lg.sessionCeiling > 0 ? clamp((lg.held / lg.sessionCeiling) * 100, 0, 100) : 0;
      var radarAxes = state.radarSnapshot || computeArenaPower({
        playerScoreNorm: frames.player.score_norm,
        ghostScoreNorm: frames.ghost.score_norm,
        playerDanger: frames.player.danger_index,
        ghostDanger: frames.ghost.danger_index,
        progressPct: frames.player.progress_pct,
        driftMs: state.heartbeat.drift_ms,
        ledgerErrorPct: lg.errorPct,
        ocrUsed: game.ocr_used
      });
      var hbTone = state.heartbeat.ok ? 'normal' : (state.heartbeat.code === 'slowdown_suspected' ? 'warn' : 'danger');
      var isFiltered = state.filterTab !== 'all' || state.searchQuery.trim() !== '';

      var activeSearch = container.querySelector('#maCatalogSearch');
      var restoreSearchFocus = typeof document !== 'undefined' && document.activeElement === activeSearch;
      var caretStart = restoreSearchFocus && activeSearch ? activeSearch.selectionStart : null;

      var funnelHtml = '';
      if (state.funnelTier === 'l0') {
        funnelHtml =
          '<p class="ma-inline-msg">公开种子缓存幽灵，无需调用在线模型，支持千级并发零成本试玩。</p>' +
          '<div class="ma-form-grid">' +
          '<div><label class="ma-field-label" for="maGhostSelect">幽灵锚点（官方命名）</label>' +
          '<select class="ma-select" id="maGhostSelect">' +
          GHOST_ANCHORS.map(function (a) {
            return '<option value="' + escapeHtml(a.id) + '"' + (a.id === state.ghostId ? ' selected' : '') + '>' + escapeHtml(a.label) + '</option>';
          }).join('') +
          '</select></div>' +
          '<div><label class="ma-field-label" for="maSeedInput">公开种子 Seed</label>' +
          '<input class="ma-input ma-mono" id="maSeedInput" type="number" value="' + escapeHtml(state.seed) + '" aria-label="公开种子 Seed"></div>' +
          '</div>' +
          '<ul class="ma-kv-list">' +
          '<li class="ma-kv-row"><span class="ma-kv-k">在线 LLM 实时成本</span><span class="ma-kv-v ma-num">$0.00</span></li>' +
          '<li class="ma-kv-row"><span class="ma-kv-k">累计并发缓存试玩</span><span class="ma-kv-v ma-num">' + state.l0Trials.toLocaleString('en-US') + ' 局</span></li>' +
          '</ul>' +
          '<div class="ma-controls-row"><button type="button" class="ma-btn ma-btn-primary" id="maBtnStartL0">启动 L0 零成本试玩</button></div>';
      } else if (state.funnelTier === 'l1') {
        var dayPct = Math.round((state.l1DailyUsedUsd / L1_DAILY_CAP_USD) * 100);
        var minPct = Math.round((state.l1MinUsedUsd / L1_PER_MIN_CAP_USD) * 100);
        funnelHtml =
          '<p class="ma-inline-msg">全局硬护栏防止并发打爆配额；触顶自动无感降级回 L0 幽灵缓存或引导 L3 自备密钥，零 429 报错。</p>' +
          '<ul class="ma-kv-list">' +
          '<li class="ma-kv-row"><span class="ma-kv-k">日预算上限</span><span class="ma-kv-v ma-num">$' + state.l1DailyUsedUsd.toFixed(2) + ' / $' + L1_DAILY_CAP_USD.toFixed(2) + ' (' + dayPct + '%)</span></li>' +
          '<li class="ma-kv-row"><span class="ma-kv-k">分钟流速上限</span><span class="ma-kv-v ma-num">$' + state.l1MinUsedUsd.toFixed(2) + ' / $' + L1_PER_MIN_CAP_USD.toFixed(2) + ' (' + minPct + '%)</span></li>' +
          '<li class="ma-kv-row"><span class="ma-kv-k">触顶降级策略</span><span class="ma-kv-v">自动切回 L0 / 提示切 L3 BYOK</span></li>' +
          '</ul>' +
          '<div class="ma-progress-track" aria-label="日预算使用率"><div class="ma-seg-held" style="width:' + dayPct + '%"></div></div>' +
          '<div class="ma-controls-row"><button type="button" class="ma-btn ma-btn-quiet" id="maBtnGoL0">返回 L0 零成本体验</button></div>';
      } else if (state.funnelTier === 'l2') {
        var tok = state.sealedMatchToken;
        funnelHtml =
          '<p class="ma-inline-msg">' +
          (game.paid_pve_allowed
            ? '预热密封种子池签发一次性 HMAC 承诺，对局结束前绝对不泄露原始种子 S_sealed。'
            : '当前选中 Tier-B 盲测游戏：付费 L2 门禁已拦截（仅允许确定性 Tier-S 进入）。') +
          '</p>' +
          '<ul class="ma-kv-list">' +
          '<li class="ma-kv-row"><span class="ma-kv-k">预热密封池余量</span><span class="ma-kv-v ma-num">' + state.sealedPoolReady + ' 枚</span></li>' +
          '<li class="ma-kv-row"><span class="ma-kv-k">种子承诺</span><span class="ma-kv-v ma-mono ma-kv-ellipsis" title="' + escapeHtml(tok ? tok.seed_commitment : '') + '">' + escapeHtml(tok ? tok.seed_commitment : '待签发') + '</span></li>' +
          '<li class="ma-kv-row"><span class="ma-kv-k">HMAC 一次性凭证</span><span class="ma-kv-v ma-mono ma-kv-ellipsis" title="' + escapeHtml(tok ? tok.hmac_token : '') + '">' + escapeHtml(tok ? tok.hmac_token : '原始种子已隐藏') + '</span></li>' +
          '</ul>' +
          '<div class="ma-controls-row">' +
          '<button type="button" class="ma-btn ma-btn-primary" id="maBtnIssueSeal"' + (game.paid_pve_allowed ? '' : ' aria-disabled="true"') + '>申请密封种子挑战</button>' +
          '</div>';
      } else {
        funnelHtml =
          '<p class="ma-inline-msg">仅驻留当前标签页内存，不写入浏览器存储、Cookie 或后端数据库；切离或刷新即清空。验算轨固定标记为 <span class="ma-mono">verified_official: false</span>，不计入官方榜。</p>' +
          '<div class="ma-form-grid">' +
          '<div><label class="ma-field-label" for="maByokModel">目标模型（官方命名）</label>' +
          '<select class="ma-select" id="maByokModel">' +
          OFFICIAL_MODELS.map(function (m) {
            return '<option value="' + escapeHtml(m) + '"' + (m === state.byokModel ? ' selected' : '') + '>' + escapeHtml(m) + '</option>';
          }).join('') +
          '</select></div>' +
          '<div><label class="ma-field-label" for="maByokKeyInput">自备密钥（仅内存）</label>' +
          '<input class="ma-input ma-mono" id="maByokKeyInput" type="password" autocomplete="off" spellcheck="false" data-byok-memory="true" value="" placeholder="' + (memByokKey ? '已在内存暂存（' + memByokKey.length + ' 字符）' : '输入密钥（仅驻留内存）') + '"></div>' +
          '</div>' +
          '<div class="ma-controls-row">' +
          '<button type="button" class="ma-btn ma-btn-primary" id="maBtnVerifyByok">提交异步验算队列</button>' +
          '<button type="button" class="ma-btn ma-btn-quiet" id="maBtnClearByok">清空内存密钥</button>' +
          '</div>' +
          '<p class="ma-inline-msg" data-tone="' + escapeHtml(state.byokTone) + '">' + escapeHtml(state.byokStatus) + '</p>';
      }

      var modeTagText = state.apiMode === 'live' ? '实时接口' : '本地预览数据';
      var milestones = extractGhostMilestones(state.trajectory);
      var tickInsight = describeGhostTickInsight(state.trajectory, state.tick, game);

      container.innerHTML =
        '<div class="ma-shell">' +
          '<header class="ma-header">' +
            '<div class="ma-brand">' +
              '<h1 class="ma-title">MotionArena · PvE 账本与幽灵赛</h1>' +
              '<span class="ma-subtitle">Epoch 守恒 · 同种子密封幽灵 · 零 OCR 评分</span>' +
            '</div>' +
            '<div class="ma-header-actions">' +
              '<button type="button" class="ma-btn ma-btn-quiet ma-mobile-drawer-btn" id="maBtnDrawer" aria-expanded="' + (state.drawerOpen ? 'true' : 'false') + '">游戏目录 (' + summary.tier_s_count + ')</button>' +
              '<span class="ma-source-tag" data-mode="' + state.apiMode + '">' + modeTagText + '</span>' +
              '<button type="button" class="ma-btn ma-btn-quiet" id="maBtnTheme" aria-label="切换浅色或深色主题">' + (state.theme === 'dark' ? '浅色' : '深色') + '</button>' +
            '</div>' +
          '</header>' +

          '<section class="ma-kpi-strip" aria-label="核心门禁指标">' +
            '<div class="ma-kpi"><div class="ma-kpi-label">Tier-S 确定性游戏</div><div class="ma-kpi-val ma-num">' + summary.tier_s_count + ' 款</div><div class="ma-kpi-note">' + summary.bespoke_count + ' 定制 · ' + summary.node_count + ' 内核 · ' + summary.vault_count + ' Vault · ' + summary.featured_musket_count + ' 火枪</div></div>' +
            '<div class="ma-kpi"><div class="ma-kpi-label">付费 PvE OCR 占比</div><div class="ma-kpi-val ma-num">' + summary.paid_ocr_count + '%</div><div class="ma-kpi-note">全部采用确定性 JS/DOM 或真核</div></div>' +
            '<div class="ma-kpi"><div class="ma-kpi-label">L0 实时调用成本</div><div class="ma-kpi-val ma-num">$0.00</div><div class="ma-kpi-note">公开种子缓存 · 千级并发零费用</div></div>' +
            '<div class="ma-kpi"><div class="ma-kpi-label">账本守恒误差</div><div class="ma-kpi-val ma-num">' + lg.errorPct.toFixed(2) + '%</div><div class="ma-kpi-note">' + lg.orphanHolds + ' 孤立冻结 · 120s 租约保护</div></div>' +
          '</section>' +

          '<div class="ma-layout">' +
            '<aside class="ma-sidebar" id="maSidebar" data-open="' + (state.drawerOpen ? 'true' : 'false') + '" aria-label="游戏目录与筛选">' +
              '<label class="ma-field-label" for="maCatalogSearch">检索目录</label>' +
              '<input class="ma-input" id="maCatalogSearch" type="search" value="' + escapeHtml(state.searchQuery) + '" placeholder="搜索名称、ID 或类型">' +
              '<div class="ma-filter-group" role="group" aria-label="来源分类">' +
                FILTER_TABS.map(function (t) {
                  return '<button type="button" class="ma-filter-btn" data-filter-tab="' + t.id + '" aria-pressed="' + (state.filterTab === t.id ? 'true' : 'false') + '">' + escapeHtml(t.label) + '</button>';
                }).join('') +
              '</div>' +
              '<div class="ma-filter-meta">' +
                '<span class="ma-num">已显示 ' + filtered.length + ' / ' + summary.total_count + (isFiltered ? '（已筛选）' : '') + '</span>' +
                (isFiltered ? '<button type="button" class="ma-btn" id="maBtnClearFilter">清除筛选</button>' : '') +
              '</div>' +
              (filtered.length === 0
                ? '<div class="ma-empty">无匹配游戏，请更换关键词或清除筛选。</div>'
                : '<div class="ma-game-list-wrap"><ul class="ma-game-list" role="listbox" aria-label="可选游戏列表">' +
                  filtered.map(function (g) {
                    var active = g.game_id === state.selectedGameId;
                    var badge = g.tier === 'tier_s' ? (g.adapter_type === 'node_turn' ? 'S·真核' : 'S·H5') : 'B·L0';
                    return '<li><button type="button" class="ma-game-item" data-game-id="' + escapeHtml(g.game_id) + '" aria-current="' + (active ? 'true' : 'false') + '">' +
                      '<span class="ma-game-title-wrap"><span class="ma-game-name">' + escapeHtml(g.title_zh) + '</span>' +
                      '<span class="ma-game-sub ma-mono">' + escapeHtml(g.game_id) + ' · ' + escapeHtml(g.score_mode) + '</span></span>' +
                      '<span class="ma-game-tier" data-tier="' + escapeHtml(g.tier) + '">' + badge + '</span>' +
                      '</button></li>';
                  }).join('') +
                  '</ul></div>') +
              '<p class="ma-quarantine-note">已隔离排除：<span class="ma-mono">h5-17</span>（已知崩溃 Tier-D，禁止进入付费或公开幽灵赛）。</p>' +
            '</aside>' +

            '<main class="ma-main">' +
              '<div class="ma-game-head-bar">' +
                '<div>' +
                  '<h2 class="ma-active-game-title">' + escapeHtml(game.title_zh) + '</h2>' +
                  '<div class="ma-active-meta">' +
                    '<span class="ma-mono">' + escapeHtml(game.game_id) + '</span>' +
                    '<span>' + escapeHtml(game.genre) + '</span>' +
                    '<span>' + (game.tier === 'tier_s' ? 'Tier-S 确定性' : 'Tier-B 仅限 L0') + '</span>' +
                    '<span>0% OCR</span>' +
                  '</div>' +
                '</div>' +
                '<div class="ma-deeplink-row">' +
                  '<code class="ma-deeplink-code ma-mono" id="maDeepLinkText">' + escapeHtml(deepLink) + '</code>' +
                  '<button type="button" class="ma-btn ma-btn-quiet" id="maBtnCopyLink">复制直链</button>' +
                '</div>' +
              '</div>' +

              '<section class="ma-panel" aria-label="同种子幽灵竞速与遥测脉冲">' +
                '<div class="ma-panel-head">' +
                  '<h3 class="ma-panel-title">同种子幽灵竞速 · <span class="ma-mono">Tick ' + state.tick + ' / ' + state.trajectory.steps + '</span></h3>' +
                  '<div class="ma-legend">' +
                    '<span class="ma-legend-item"><span class="ma-swatch-player"></span>玩家曲线</span>' +
                    '<span class="ma-legend-item"><span class="ma-swatch-ghost"></span>' + escapeHtml(state.trajectory.ghost_model) + ' 幽灵</span>' +
                    '<span class="ma-status-pill" data-tone="' + hbTone + '">' + escapeHtml(state.heartbeat.label) + ' (' + (state.heartbeat.drift_ms >= 0 ? '+' : '') + state.heartbeat.drift_ms + 'ms)</span>' +
                  '</div>' +
                '</div>' +
                '<div class="ma-hud-strip" aria-label="实时观战遥测条">' +
                  '<div class="ma-hud-group ma-num">' +
                    '<span class="ma-hud-chip"><span class="ma-hud-dot" data-state="' + (state.playing ? 'live' : 'paused') + '"></span><strong>' + (state.playing ? (state.liveFps + ' fps') : '就绪') + '</strong> · ' + state.playbackSpeed + '×</span>' +
                    '<span class="ma-hud-chip" data-tone="' + tickInsight.leadTone + '">得分差 <strong>' + escapeHtml(tickInsight.leadText) + '</strong></span>' +
                    '<span class="ma-hud-chip ma-mono">Seed <strong>#' + escapeHtml(state.seed) + '</strong></span>' +
                    '<span class="ma-hud-chip">锚点 <strong>' + escapeHtml(state.trajectory.ghost_model) + '</strong></span>' +
                  '</div>' +
                  '<div class="ma-hud-group">' +
                    '<button type="button" class="ma-btn ma-btn-quiet" id="maBtnSpeed" aria-label="切换回放倍速">' + state.playbackSpeed + '× 倍速</button>' +
                    '<button type="button" class="ma-btn ma-btn-quiet" id="maBtnShortcuts" aria-expanded="' + (state.shortcutsOpen ? 'true' : 'false') + '">⌨ 快捷键</button>' +
                  '</div>' +
                '</div>' +
                '<div class="ma-canvas-wrap" id="maCanvasWrap"><canvas id="maGhostCanvas" aria-label="玩家与幽灵双轨标量得分曲线，可点击拖动定位时间轴"></canvas></div>' +
                '<div class="ma-scrubber-box" aria-label="AI 幽灵决策时间轴定位器">' +
                  '<div class="ma-scrubber-row">' +
                    '<span class="ma-mono" style="font-size:11px;color:var(--ink-secondary);flex-shrink:0;">T' + state.tick + '/' + state.trajectory.steps + '</span>' +
                    '<input type="range" class="ma-scrubber" id="maGhostScrubber" min="0" max="' + state.trajectory.steps + '" value="' + state.tick + '" aria-label="拖动定位 AI 幽灵回放帧">' +
                    '<span class="ma-mono" style="font-size:11px;color:var(--ink-secondary);flex-shrink:0;">' + (state.tick * 0.5).toFixed(1) + 's</span>' +
                  '</div>' +
                  '<div class="ma-milestone-row" role="group" aria-label="关键转折节点跳转">' +
                    milestones.map(function (ms) {
                      var activeMs = Math.abs(state.tick - ms.tick) <= 1;
                      return '<button type="button" class="ma-milestone-btn ma-num" data-jump-tick="' + ms.tick + '" aria-pressed="' + (activeMs ? 'true' : 'false') + '">' + escapeHtml(ms.label) + '</button>';
                    }).join('') +
                  '</div>' +
                  '<div class="ma-thought-line">' +
                    '<span><strong style="color:var(--ink-heading);">幽灵态势研判：</strong>' + escapeHtml(tickInsight.summary) + '</span>' +
                    '<span class="ma-mono" style="color:var(--ink-secondary);">纯标量公开流 · 0 暗牌泄露</span>' +
                  '</div>' +
                '</div>' +
                '<div class="ma-telemetry-grid" aria-label="Telemetry Pulse 遥测读数">' +
                  '<div class="ma-tele-cell"><div class="ma-tele-k">score_norm</div><div class="ma-tele-v ma-num">' + frames.player.score_norm.toFixed(3) + '</div></div>' +
                  '<div class="ma-tele-cell"><div class="ma-tele-k">progress_pct</div><div class="ma-tele-v ma-num">' + frames.player.progress_pct.toFixed(1) + '%</div></div>' +
                  '<div class="ma-tele-cell"><div class="ma-tele-k">danger_index</div><div class="ma-tele-v ma-num" data-tone="' + (frames.player.danger_index > 0.65 ? 'danger' : (frames.player.danger_index > 0.45 ? 'warn' : 'normal')) + '">' + frames.player.danger_index.toFixed(3) + '</div></div>' +
                  '<div class="ma-tele-cell"><div class="ma-tele-k">terminal_state</div><div class="ma-tele-v ma-mono">' + (frames.player.terminal_state ? 'true' : 'false') + '</div></div>' +
                  '<div class="ma-tele-cell"><div class="ma-tele-k">win_prob</div><div class="ma-tele-v ma-num">' + Math.round(frames.player.win_prob * 100) + '%</div></div>' +
                  '<div class="ma-tele-cell"><div class="ma-tele-k">心跳漂移 ≤1500ms</div><div class="ma-tele-v ma-num" data-tone="' + hbTone + '">' + (state.heartbeat.drift_ms >= 0 ? '+' : '') + state.heartbeat.drift_ms + 'ms</div></div>' +
                '</div>' +
                '<div class="ma-controls-row">' +
                  '<button type="button" class="ma-btn ma-btn-primary" id="maBtnPlay">' + (state.playing ? '暂停' : '开始/继续') + '</button>' +
                  '<button type="button" class="ma-btn ma-btn-quiet" id="maBtnStep">单步推进</button>' +
                  '<button type="button" class="ma-btn ma-btn-warn" id="maBtnSlowdown">模拟慢放告警</button>' +
                  '<button type="button" class="ma-btn ma-btn-quiet" id="maBtnSettle">结算并生成战力卡</button>' +
                  '<button type="button" class="ma-btn" id="maBtnReset">重置</button>' +
                '</div>' +
                (state.shortcutsOpen
                  ? '<div class="ma-shortcut-sheet" id="maShortcutSheet" role="region" aria-label="快捷键速查">' +
                    '<span class="ma-shortcut-item"><kbd class="ma-kbd">Space</kbd> 播放/暂停</span>' +
                    '<span class="ma-shortcut-item"><kbd class="ma-kbd">←</kbd><kbd class="ma-kbd">→</kbd> 单步帧</span>' +
                    '<span class="ma-shortcut-item"><kbd class="ma-kbd">Shift+←/→</kbd> ±10帧</span>' +
                    '<span class="ma-shortcut-item"><kbd class="ma-kbd">1</kbd><kbd class="ma-kbd">2</kbd><kbd class="ma-kbd">4</kbd> 倍速</span>' +
                    '<span class="ma-shortcut-item"><kbd class="ma-kbd">S</kbd> 结算战力卡</span>' +
                    '<span class="ma-shortcut-item"><kbd class="ma-kbd">R</kbd> 重置</span>' +
                    '<span class="ma-shortcut-item"><kbd class="ma-kbd">D</kbd> 深浅主题</span>' +
                    '<span class="ma-shortcut-item"><kbd class="ma-kbd">?</kbd> 收起速查</span>' +
                    '</div>'
                  : '') +
                (state.copyToast ? '<div class="ma-toast" role="status" data-tone="' + (state.copyToast.indexOf('拦截') >= 0 ? 'warn' : 'normal') + '">' + escapeHtml(state.copyToast) + '</div>' : '') +
              '</section>' +

              '<section class="ma-panel" aria-label="Epoch 账本守恒控制条">' +
                '<div class="ma-panel-head">' +
                  '<h3 class="ma-panel-title">Epoch 账本守恒 · <span class="ma-mono">' + escapeHtml(lg.matchId) + ':' + lg.epochSeq + '</span></h3>' +
                  '<div class="ma-legend">' +
                    '<span class="ma-status-pill">' + lg.errorPct.toFixed(2) + '% 差错</span>' +
                    '<span class="ma-status-pill" data-tone="' + (lg.leaseSeconds <= 20 && lg.status === 'active' ? 'warn' : 'normal') + '">TTL ' + lg.leaseSeconds + 's</span>' +
                  '</div>' +
                '</div>' +
                '<div class="ma-ledger-stats">' +
                  '<div class="ma-kpi"><div class="ma-kpi-label">会话上限冻结</div><div class="ma-kpi-val ma-num">' + lg.sessionCeiling + '</div></div>' +
                  '<div class="ma-kpi"><div class="ma-kpi-label">当前冻结额</div><div class="ma-kpi-val ma-num">' + lg.held + '</div></div>' +
                  '<div class="ma-kpi"><div class="ma-kpi-label">已结算积分</div><div class="ma-kpi-val ma-num">' + lg.sessionSettled + '</div></div>' +
                  '<div class="ma-kpi"><div class="ma-kpi-label">未消耗退款预览</div><div class="ma-kpi-val ma-num">' + (lg.status === 'active' ? lg.held : lg.refunded) + '</div></div>' +
                '</div>' +
                '<div class="ma-progress-track" aria-label="积分核销与冻结比例">' +
                  '<div class="ma-seg-settled" style="width:' + settledPct.toFixed(1) + '%"></div>' +
                  '<div class="ma-seg-held" style="width:' + heldPct.toFixed(1) + '%"></div>' +
                '</div>' +
                '<div class="ma-ledger-foot">' +
                  '<div class="ma-controls-row ma-controls-inline">' +
                    '<button type="button" class="ma-btn ma-btn-quiet" id="maBtnEpochCommit">Epoch 水位提交</button>' +
                    '<button type="button" class="ma-btn ma-btn-quiet" id="maBtnEpochDup">重复水位测试</button>' +
                    '<button type="button" class="ma-btn ma-btn-danger" id="maBtnFault429">429 异常回滚</button>' +
                    '<button type="button" class="ma-btn ma-btn-warn" id="maBtnReapLease">租约回收</button>' +
                  '</div>' +
                  '<p class="ma-inline-msg" data-tone="' + lg.lastTone + '">' + escapeHtml(lg.lastNote) + '</p>' +
                '</div>' +
              '</section>' +

              '<div class="ma-split-grid">' +
                '<section class="ma-panel" aria-label="L0 至 L3 转化漏斗">' +
                  '<div class="ma-panel-head">' +
                    '<h3 class="ma-panel-title">L0 → L1 → L2 → L3 转化漏斗</h3>' +
                    '<span class="ma-kpi-note">零 429 · 仅驻留内存密钥</span>' +
                  '</div>' +
                  '<div class="ma-tablist" role="tablist" aria-label="体验层级切换">' +
                    FUNNEL_STEPS.map(function (st) {
                      return '<button type="button" role="tab" class="ma-tab" data-funnel-tab="' + st.id + '" aria-selected="' + (state.funnelTier === st.id ? 'true' : 'false') + '">' +
                        '<span class="ma-tab-title">' + escapeHtml(st.short) + ' · ' + escapeHtml(st.tabLabel) + '</span>' +
                        '<span class="ma-tab-sub">' + escapeHtml(st.sub) + '</span>' +
                        '</button>';
                    }).join('') +
                  '</div>' +
                  '<div role="tabpanel">' + funnelHtml + '</div>' +
                '</section>' +

                '<section class="ma-panel" id="maRadarCard" aria-label="ARENA POWER 六维战力卡">' +
                  '<div class="ma-panel-head">' +
                    '<h3 class="ma-panel-title">ARENA POWER 六维战力卡</h3>' +
                    '<span class="ma-status-pill" data-tone="' + (state.settled ? 'info' : 'normal') + '">' + (state.settled ? '已结算快照' : '实时轨迹预估') + '</span>' +
                  '</div>' +
                  '<div class="ma-radar-layout">' +
                    renderRadarSvg(radarAxes, { theme: state.theme }) +
                    '<div class="ma-radar-table">' +
                      radarAxes.map(function (a) {
                        return '<div class="ma-radar-row"><span class="ma-radar-axis-name">' + escapeHtml(a.label) + '</span>' +
                          '<span class="ma-radar-axis-p ma-num">' + a.player + '</span>' +
                          '<span class="ma-radar-axis-g ma-num">' + a.ghost + '</span></div>';
                      }).join('') +
                      '<div class="ma-footnote">客户端本地 SVG 渲染 · $0 服务端算力<br>实线：玩家 · 虚线：' + escapeHtml(state.trajectory.ghost_model) + '</div>' +
                    '</div>' +
                  '</div>' +
                '</section>' +
              '</div>' +

              '<section class="ma-panel" aria-label="审计事件与幂等回执">' +
                '<div class="ma-panel-head">' +
                  '<h3 class="ma-panel-title">审计与回执流水</h3>' +
                  '<span class="ma-kpi-note">最近 ' + state.logs.length + ' 条</span>' +
                '</div>' +
                '<div class="ma-table-wrap">' +
                  '<table class="ma-table">' +
                    '<thead><tr><th>时间</th><th>类型</th><th>幂等键 / 参数</th><th>结果</th><th>金额变动</th></tr></thead>' +
                    '<tbody>' +
                      state.logs.map(function (row) {
                        return '<tr><td class="ma-mono" data-col="time">' + escapeHtml(row.time) + '</td><td data-col="kind">' + escapeHtml(row.kind) + '</td><td class="ma-mono" data-col="key">' + escapeHtml(row.key) + '</td><td data-col="result">' + escapeHtml(row.result) + '</td><td class="ma-num" data-col="delta">' + escapeHtml(row.delta) + '</td></tr>';
                      }).join('') +
                    '</tbody>' +
                  '</table>' +
                '</div>' +
              '</section>' +

              '<p class="ma-footnote">数据状态：' + modeTagText + '。严禁在前端持久化任何密钥、令牌或原始密封种子；本页面仅消费标量公开流，零暗牌泄露。</p>' +
            '</main>' +
          '</div>' +
        '</div>';

      bindEvents();
      scheduleRedraw();

      if (restoreSearchFocus) {
        var nextSearch = container.querySelector('#maCatalogSearch');
        if (nextSearch) {
          nextSearch.focus();
          if (caretStart != null && typeof nextSearch.setSelectionRange === 'function') {
            nextSearch.setSelectionRange(caretStart, caretStart);
          }
        }
      }
    }

    function bindEvents() {
      var btnTheme = container.querySelector('#maBtnTheme');
      if (btnTheme) {
        btnTheme.addEventListener('click', function () {
          state.theme = state.theme === 'dark' ? 'light' : 'dark';
          container.setAttribute('data-theme', state.theme);
          if (opts.standalone && typeof document.documentElement !== 'undefined') {
            document.documentElement.setAttribute('data-theme', state.theme);
          }
          render();
        });
      }

      var btnDrawer = container.querySelector('#maBtnDrawer');
      if (btnDrawer) {
        btnDrawer.addEventListener('click', function () {
          state.drawerOpen = !state.drawerOpen;
          render();
        });
      }

      var search = container.querySelector('#maCatalogSearch');
      if (search) {
        search.addEventListener('input', function (e) {
          state.searchQuery = e.target.value || '';
          render();
        });
      }

      var clearBtn = container.querySelector('#maBtnClearFilter');
      if (clearBtn) {
        clearBtn.addEventListener('click', function () {
          state.filterTab = 'all';
          state.searchQuery = '';
          render();
        });
      }

      var filterBtns = container.querySelectorAll('[data-filter-tab]');
      Array.prototype.forEach.call(filterBtns, function (btn) {
        btn.addEventListener('click', function () {
          state.filterTab = btn.getAttribute('data-filter-tab') || 'all';
          render();
        });
      });

      var gameBtns = container.querySelectorAll('[data-game-id]');
      Array.prototype.forEach.call(gameBtns, function (btn) {
        btn.addEventListener('click', function () {
          selectGame(btn.getAttribute('data-game-id'));
        });
      });

      var funnelBtns = container.querySelectorAll('[data-funnel-tab]');
      Array.prototype.forEach.call(funnelBtns, function (btn) {
        btn.addEventListener('click', function () {
          var nextTier = btn.getAttribute('data-funnel-tab') || 'l0';
          if (state.funnelTier === 'l3' && nextTier !== 'l3') {
            memByokKey = ''; // Clear memory key when navigating away from L3 tab!
          }
          state.funnelTier = nextTier;
          render();
        });
      });

      var copyBtn = container.querySelector('#maBtnCopyLink');
      if (copyBtn) {
        copyBtn.addEventListener('click', function () {
          var link = buildDeepLink({ game: state.selectedGameId, seed: state.seed, ghost: state.ghostId, tick: state.tick });
          copyText(link, '已复制深链接参数：' + link);
        });
      }

      var btnPlay = container.querySelector('#maBtnPlay');
      if (btnPlay) btnPlay.addEventListener('click', togglePlay);
      var btnStep = container.querySelector('#maBtnStep');
      if (btnStep) btnStep.addEventListener('click', stepOnce);
      var btnSlow = container.querySelector('#maBtnSlowdown');
      if (btnSlow) btnSlow.addEventListener('click', simulateSlowdownAlert);
      var btnSettle = container.querySelector('#maBtnSettle');
      if (btnSettle) btnSettle.addEventListener('click', settleAndGenerateCard);
      var btnReset = container.querySelector('#maBtnReset');
      if (btnReset) btnReset.addEventListener('click', resetArena);

      var btnSpeed = container.querySelector('#maBtnSpeed');
      if (btnSpeed) btnSpeed.addEventListener('click', function () { cycleSpeed(); });

      var btnShortcuts = container.querySelector('#maBtnShortcuts');
      if (btnShortcuts) {
        btnShortcuts.addEventListener('click', function () {
          state.shortcutsOpen = !state.shortcutsOpen;
          render();
        });
      }

      var scrubber = container.querySelector('#maGhostScrubber');
      if (scrubber) {
        scrubber.addEventListener('input', function (e) {
          scrubToTick(e.target.value);
        });
      }

      var msBtns = container.querySelectorAll('[data-jump-tick]');
      Array.prototype.forEach.call(msBtns, function (btn) {
        btn.addEventListener('click', function () {
          scrubToTick(btn.getAttribute('data-jump-tick'));
        });
      });

      var ghostCanvas = container.querySelector('#maGhostCanvas');
      if (ghostCanvas) {
        ghostCanvas.addEventListener('click', function (ev) {
          var rect = ghostCanvas.getBoundingClientRect();
          var padL = 42;
          var padR = 16;
          var plotW = Math.max(40, rect.width - padL - padR);
          var ratio = clamp((ev.clientX - rect.left - padL) / plotW, 0, 1);
          scrubToTick(Math.round(ratio * state.trajectory.steps));
        });
      }

      var btnEpoch = container.querySelector('#maBtnEpochCommit');
      if (btnEpoch) btnEpoch.addEventListener('click', function () { commitEpoch(false); });
      var btnEpochDup = container.querySelector('#maBtnEpochDup');
      if (btnEpochDup) btnEpochDup.addEventListener('click', function () { commitEpoch(true); });
      var btn429 = container.querySelector('#maBtnFault429');
      if (btn429) btn429.addEventListener('click', simulate429Rollback);
      var btnReap = container.querySelector('#maBtnReapLease');
      if (btnReap) btnReap.addEventListener('click', runLeaseReap);

      var ghostSel = container.querySelector('#maGhostSelect');
      if (ghostSel) {
        ghostSel.addEventListener('change', function (e) {
          state.ghostId = e.target.value;
          var g = currentGame();
          state.trajectory = createGhostTrajectory(g.game_id, state.seed, state.ghostId, g.max_steps);
          state.tick = clamp(state.tick, 0, state.trajectory.steps);
          render();
        });
      }

      var seedInput = container.querySelector('#maSeedInput');
      if (seedInput) {
        seedInput.addEventListener('change', function (e) {
          var v = parseInt(e.target.value, 10);
          state.seed = isFinite(v) ? v : 20261226;
          var g = currentGame();
          state.trajectory = createGhostTrajectory(g.game_id, state.seed, state.ghostId, g.max_steps);
          state.tick = clamp(state.tick, 0, state.trajectory.steps);
          render();
        });
      }

      var btnL0 = container.querySelector('#maBtnStartL0');
      if (btnL0) btnL0.addEventListener('click', launchL0Trial);
      var btnGoL0 = container.querySelector('#maBtnGoL0');
      if (btnGoL0) btnGoL0.addEventListener('click', function () { state.funnelTier = 'l0'; render(); });
      var btnSeal = container.querySelector('#maBtnIssueSeal');
      if (btnSeal) btnSeal.addEventListener('click', issueSealedChallenge);

      var byokModel = container.querySelector('#maByokModel');
      if (byokModel) {
        byokModel.addEventListener('change', function (e) {
          state.byokModel = e.target.value;
        });
      }
      var byokInput = container.querySelector('#maByokKeyInput');
      if (byokInput) {
        byokInput.addEventListener('input', function (e) {
          memByokKey = String(e.target.value || '');
        });
      }
      var btnByokClear = container.querySelector('#maBtnClearByok');
      if (btnByokClear) {
        btnByokClear.addEventListener('click', function () {
          memByokKey = '';
          state.byokStatus = '已立即清空内存密钥（零存储残留）。';
          state.byokTone = 'normal';
          render();
        });
      }
      var btnByokVerify = container.querySelector('#maBtnVerifyByok');
      if (btnByokVerify) {
        btnByokVerify.addEventListener('click', function () {
          if (!memByokKey.trim()) {
            state.byokStatus = '请先在输入框中填写密钥（仅驻留内存，不落盘）。';
            state.byokTone = 'warn';
            render();
            return;
          }
          if (state.apiMode === 'live') {
            var keyToSend = memByokKey;
            callApi('POST', '/api/v3/pve/byok/verify', {
              match_id: state.ledger.matchId,
              game_id: state.selectedGameId,
              model_id: state.byokModel,
              track: 'byok'
            }, { 'X-User-API-Key': keyToSend }).then(function (res) {
              state.byokStatus = res.ok
                ? '已提交受限异步验算队列（≤2 Worker，verified_official: false，仅计社区轨）。'
                : '队列繁忙或拒绝（HTTP ' + res.status + '），密钥未持久化。';
              state.byokTone = res.ok ? 'normal' : 'warn';
              addLog('BYOK', state.byokModel, res.ok ? '异步验算已入队' : '队列拒绝', '非官方轨');
              render();
            }).catch(function () {
              state.byokStatus = '验算接口不可达，密钥仍仅驻留当前内存。';
              state.byokTone = 'warn';
              render();
            });
          } else {
            state.byokStatus = '本地预览校验通过：' + state.byokModel + '（仅内存驻留，verified_official: false，不计入官方榜）。';
            state.byokTone = 'normal';
            addLog('BYOK', state.byokModel, '内存校验通过（本地预览）', '非官方轨');
            render();
          }
        });
      }

      var wrap = container.querySelector('#maCanvasWrap');
      if (wrap && typeof ResizeObserver === 'function') {
        if (resizeObserver) resizeObserver.disconnect();
        resizeObserver = new ResizeObserver(function () {
          // Synchronous redraw prevents flicker or blank frames during resize/capture.
          scheduleRedraw();
        });
        resizeObserver.observe(wrap);
      }
    }

    function onWindowResize() {
      scheduleRedraw();
    }

    function onKeyDown(ev) {
      if (destroyed || !container || !container.isConnected) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var tag = ev.target && ev.target.tagName ? String(ev.target.tagName).toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (ev.target && ev.target.isContentEditable)) return;
      if (ev.code === 'Space') {
        ev.preventDefault();
        togglePlay();
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        stepBy(ev.shiftKey ? 10 : 1);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        stepBy(ev.shiftKey ? -10 : -1);
      } else if (ev.key === '1' || ev.key === '2' || ev.key === '4') {
        cycleSpeed(Number(ev.key));
      } else if (ev.key === 's' || ev.key === 'S') {
        settleAndGenerateCard();
      } else if (ev.key === 'r' || ev.key === 'R') {
        resetArena();
      } else if (ev.key === 'd' || ev.key === 'D') {
        state.theme = state.theme === 'dark' ? 'light' : 'dark';
        container.setAttribute('data-theme', state.theme);
        if (opts.standalone && typeof document.documentElement !== 'undefined') {
          document.documentElement.setAttribute('data-theme', state.theme);
        }
        render();
      } else if (ev.key === '?') {
        state.shortcutsOpen = !state.shortcutsOpen;
        render();
      }
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', onWindowResize);
      window.addEventListener('keydown', onKeyDown);
    }

    leaseTimer = setInterval(function () {
      if (destroyed) return;
      if (state.ledger.status === 'active' && state.ledger.leaseSeconds > 0) {
        state.ledger.leaseSeconds -= 1;
        var pills = container.querySelectorAll('.ma-status-pill');
        Array.prototype.forEach.call(pills, function (el) {
          if (el.textContent && el.textContent.indexOf('TTL ') === 0) {
            el.textContent = 'TTL ' + state.ledger.leaseSeconds + 's';
            el.setAttribute('data-tone', state.ledger.leaseSeconds <= 20 ? 'warn' : 'normal');
          }
        });
      }
    }, 1000);

    render();
    probeLiveApi();

    return {
      getState: function () {
        return {
          theme: state.theme,
          apiMode: state.apiMode,
          selectedGameId: state.selectedGameId,
          tick: state.tick,
          funnelTier: state.funnelTier,
          ledger: Object.assign({}, state.ledger, { seenKeys: undefined })
        };
      },
      selectGame: selectGame,
      setTheme: function (theme) {
        state.theme = theme === 'dark' ? 'dark' : 'light';
        container.setAttribute('data-theme', state.theme);
        if (opts.standalone && typeof document.documentElement !== 'undefined') {
          document.documentElement.setAttribute('data-theme', state.theme);
        }
        render();
      },
      unmount: function () {
        destroyed = true;
        stopTimers();
        memByokKey = '';
        if (leaseTimer) { clearInterval(leaseTimer); leaseTimer = null; }
        if (resizeObserver) { resizeObserver.disconnect(); resizeObserver = null; }
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
          window.removeEventListener('resize', onWindowResize);
          window.removeEventListener('keydown', onKeyDown);
        }
        container.innerHTML = '';
      }
    };
  }

  var api = {
    version: VERSION,
    CATALOG: CATALOG,
    MODELS: OFFICIAL_MODELS,
    GHOST_ANCHORS: GHOST_ANCHORS,
    QUARANTINED_EXCLUDED: QUARANTINED_EXCLUDED,
    getCatalog: getCatalog,
    getGameById: getGameById,
    getCatalogSummary: getCatalogSummary,
    buildDeepLink: buildDeepLink,
    parseDeepLink: parseDeepLink,
    createGhostTrajectory: createGhostTrajectory,
    evaluateHeartbeat: evaluateHeartbeat,
    computeArenaPower: computeArenaPower,
    renderRadarSvg: renderRadarSvg,
    injectStyles: injectStyles,
    mount: mount
  };

  if (root) {
    root.MotionArenaV3 = root.MotionArenaV3 || {};
    root.MotionArenaV3.pveGhost = api;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
