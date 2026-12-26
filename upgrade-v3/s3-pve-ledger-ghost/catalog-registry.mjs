// MotionArena v3.0 — Unified PvE Catalog Registry (Zero-npm-dep Node ESM)
// Loads real on-disk metadata for:
//   1. 6 bespoke PvE games (tier_s, node_turn, pve_bespoke)
//   2. 9 BotStudio Node kernels (tier_s, node_turn, botstudio)
//   3. 10 Vault H5 games (tier_s, universal_h5, vault_nas)
//   4. waky-musket-brawl (tier_s, universal_h5, vault_nas)
//   5. C2 H5 Tier-B subset excluding quarantined h5-17 (tier_b, universal_h5, h5_c2)
// Every entry conforms to motionarena.game_manifest.v3 with ZERO OCR on paid PvE.

import fs from 'node:fs';
import path from 'node:path';

export const MANIFEST_SCHEMA = 'motionarena.game_manifest.v3';
export const QUARANTINED_GAME_IDS = Object.freeze(['h5-17']);
const QUARANTINED_SET = new Set(QUARANTINED_GAME_IDS);

const DEFAULT_BOTSTUDIO_INDEX = './botstudio-games/INDEX.json';
const DEFAULT_VAULT_CATALOG = './local-vault/catalog/vault_catalog.json';
const DEFAULT_C2_INDEX = './h5-games/INDEX.json';

const PRIVATE_PATH_RE = /\/(?:Users|Volumes)\/[^\s"'`,;)}\]]+/g;

export function sanitizePublicString(value) {
  if (typeof value !== 'string') return value;
  return value.replace(PRIVATE_PATH_RE, '[redacted-path]');
}

export function sanitizePublicValue(value, depth = 0) {
  if (depth > 12) return null;
  if (typeof value === 'string') return sanitizePublicString(value);
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => sanitizePublicValue(item, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    const lower = k.toLowerCase();
    if (lower === 'vault_root' || lower === 'abs_path' || lower === 'filesystem_path') continue;
    out[k] = sanitizePublicValue(v, depth + 1);
  }
  return out;
}

function safeReadJson(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function normalizeRelativeUrl(raw, fallback) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return fallback;
  if (s.includes('/Users/') || s.includes('/Volumes/') || s.includes('..')) return fallback;
  if (s.startsWith('http://') || s.startsWith('https://')) return fallback;
  return s.startsWith('/') ? s : `/${s.replace(/^\.?\//, '')}`;
}

function makeManifest(fields) {
  const tier = fields.tier;
  const scoreMode = fields.score_mode;
  const paidAllowed =
    tier === 'tier_s' &&
    fields.paid_pve_allowed === true &&
    scoreMode !== 'ocr' &&
    scoreMode !== 'blind_entertainment';

  return {
    schema: MANIFEST_SCHEMA,
    game_id: String(fields.game_id),
    title_zh: sanitizePublicString(String(fields.title_zh || fields.game_id)),
    title_en: sanitizePublicString(String(fields.title_en || fields.game_id)),
    tier,
    rule_semver: String(fields.rule_semver || '1.0.0'),
    adapter_type: fields.adapter_type,
    source: fields.source,
    decision_quantum_ticks: Number.isFinite(fields.decision_quantum_ticks) ? fields.decision_quantum_ticks : 12,
    max_decision_steps: Number.isFinite(fields.max_decision_steps) ? fields.max_decision_steps : 180,
    score_mode: scoreMode,
    replay_capture_mode: fields.replay_capture_mode || (fields.adapter_type === 'node_turn' ? 'deterministic_resim' : 'lockstep_frame_stream'),
    pve_mode: fields.pve_mode,
    paid_pve_allowed: paidAllowed,
    ocr_used: false,
    entry_url: normalizeRelativeUrl(fields.entry_url, `/play/${encodeURIComponent(fields.game_id)}`),
    thumb_url: normalizeRelativeUrl(fields.thumb_url, `/thumbs/${encodeURIComponent(fields.game_id)}.jpg`),
    gate_probes: {
      load_ok: true,
      clock_drift_ms: 0,
      prng_seeded: true,
      input_ok: true,
      telemetry_hook: true,
      ...(fields.gate_probes || {}),
    },
    icon: sanitizePublicString(String(fields.icon || '')),
    genre: sanitizePublicString(String(fields.genre || 'general')),
    summary: sanitizePublicString(String(fields.summary || '')),
    score_label: sanitizePublicString(String(fields.score_label || '得分')),
    seats: fields.seats || null,
    coop_coep: Boolean(fields.coop_coep),
  };
}

// 1. 6 bespoke PvE games (pve-platform authoritative Node kernels)
const BESPOKE_PVE_GAMES = [
  {
    game_id: 'pve_gomoku',
    title_zh: '五子棋 9×9',
    title_en: 'Gomoku 9x9',
    icon: '⚫',
    genre: '棋类博弈',
    summary: '9×9 棋盘先行五子连珠，服务端权威判定落子与胜负。',
    score_label: '胜负/手数',
    decision_quantum_ticks: 1,
    max_decision_steps: 81,
    seats: { min: 2, max: 2 },
  },
  {
    game_id: 'pve_gametheory',
    title_zh: '囚徒困境',
    title_en: "Prisoner's Dilemma",
    icon: '⚖️',
    genre: '策略博弈',
    summary: '5 回合合作与背叛博弈，收益矩阵确定性结算。',
    score_label: '总收益',
    decision_quantum_ticks: 1,
    max_decision_steps: 5,
    seats: { min: 2, max: 2 },
  },
  {
    game_id: 'pve_debate',
    title_zh: '奇葩说辩论',
    title_en: 'Structured Debate',
    icon: '🎙️',
    genre: '语言对抗',
    summary: '3 回合交锋辩论，按逻辑结构与论点交锋评分结算。',
    score_label: '辩论分',
    decision_quantum_ticks: 1,
    max_decision_steps: 3,
    seats: { min: 2, max: 2 },
  },
  {
    game_id: 'pve_xmas_gift',
    title_zh: '圣诞偷礼盲盒',
    title_en: 'Christmas Gift Steal',
    icon: '🎄',
    genre: '多人博弈',
    summary: '4 席位圣诞盲盒拆抢战，权威隐藏信息与价值结算。',
    score_label: '礼盒价值',
    decision_quantum_ticks: 1,
    max_decision_steps: 24,
    seats: { min: 4, max: 4 },
  },
  {
    game_id: 'pve_blizzard',
    title_zh: '暴风雪求生',
    title_en: 'Blizzard Campfire Survival',
    icon: '❄️',
    genre: '生存博弈',
    summary: '4 席位缩圈篝火求生，体温衰减与盟友背刺权威结算。',
    score_label: '存活/体温',
    decision_quantum_ticks: 1,
    max_decision_steps: 24,
    seats: { min: 4, max: 4 },
  },
  {
    game_id: 'pve_magic_tower',
    title_zh: '经典魔塔',
    title_en: 'Magic Tower Speedrun',
    icon: '🏰',
    genre: '策略闯关',
    summary: '确定性种子 3 层魔塔算血竞速，攻防公式精确结算。',
    score_label: '剩余生命',
    decision_quantum_ticks: 1,
    max_decision_steps: 60,
    seats: { min: 1, max: 2 },
  },
];

// 2. Fallback metadata for 9 BotStudio Node kernels
const FALLBACK_BOTSTUDIO_GAMES = [
  { id: 'caravan', name: '驿路通商', nameEn: 'Caravan Routes', summary: '3–5 家商队铺设线路，季节货票翻倍计价。', seats: { min: 3, max: 5 } },
  { id: 'rails', name: '铁道计划', nameEn: 'Rails', summary: '回合制铁路网络规划与运力结算。', seats: { min: 2, max: 4 } },
  { id: 'tycoon', name: '大富翁', nameEn: 'Tycoon', summary: '地产经营与现金流博弈，确定性骰子与规则结算。', seats: { min: 2, max: 4 } },
  { id: 'lantern-watch', name: '灯塔守夜', nameEn: 'Lantern Watch', summary: '每轮公开 3 座候选塔布防，抵御风暴落点。', seats: { min: 3, max: 6 } },
  { id: 'mahjong', name: '麻将', nameEn: 'Mahjong', summary: '136 张标准牌局，权威牌堆与番型结算。', seats: { min: 4, max: 4 } },
  { id: 'sealed-bid', name: '暗标拍卖会', nameEn: 'Sealed-Bid Auction', summary: '8 件藏品暗标竞拍，私有预算与门类加成结算。', seats: { min: 2, max: 6 } },
  { id: 'doudizhu', name: '斗地主', nameEn: 'Doudizhu', summary: '3 人经典斗地主，炸弹翻倍与地主农民确定性结算。', seats: { min: 3, max: 3 } },
  { id: 'zuma', name: '祖玛·遗迹弹珠', nameEn: 'Zuma', summary: '单人遗迹弹珠消消乐，确定性轨迹与连击计分。', seats: { min: 1, max: 1 } },
  { id: 'tank-code-as-policy', name: 'BotStudio 弹射坦克', nameEn: 'BotStudio Ricochet Tank Arena', summary: '60fps 确定性弹射物理引擎与策略对抗底座。', seats: { min: 2, max: 10 } },
];

const BOTSTUDIO_DEFAULT_SUMMARIES = {
  rails: '回合制铁路网络规划与运力确定性结算。',
  tycoon: '地产投资与现金流博弈，确定性规则引擎结算。',
  zuma: '遗迹弹珠轨迹消除，确定性连击与得分结算。',
};

// 3. Fallback metadata for 10 Vault H5 games
const FALLBACK_VAULT_GAMES = [
  { id: 'wakr-ra2-gonghui', title: '红色警戒2 · 共和国之辉', en_title: 'Red Alert 2 Web (Chrono Divide)', genre: '即时战略', vault_url: '/vault/wakr-ra2-gonghui/index.html', score_label: '资金/战力', icon: '🚀', coop_coep: true },
  { id: 'p80-04-pvz', title: '植物大战僵尸 18关', en_title: 'Plants vs Zombies JS', genre: '策略塔防', vault_url: '/vault/p80-04-pvz/index.html', score_label: '阳光', icon: '🌻' },
  { id: 'p80-52-tank', title: '经典 FC 坦克大战', en_title: 'Battle City 1P/2P', genre: '经典街机', vault_url: '/vault/p80-52-tank/index.html', score_label: '击毁/关', icon: '🛡️' },
  { id: 'p80-02-bunengsi', title: '一个都不能死', en_title: 'No One Dies', genre: '极限反应', vault_url: '/vault/p80-02-bunengsi/index.html', score_label: '秒数', icon: '🏃' },
  { id: 'p80-59-shenjingmao', title: '围住神经猫', en_title: 'Catch the Crazy Cat', genre: '策略博弈', vault_url: '/vault/p80-59-shenjingmao/index.html', score_label: '步数', icon: '🐱' },
  { id: 'p80-58-3dboxing', title: '3D拳王拳击', en_title: '3D Boxing Arena', genre: '格斗动作', vault_url: '/vault/p80-58-3dboxing/index.html', score_label: '连击/回合', icon: '🥊' },
  { id: 'p80-63-squishybird', title: '压扁像素小鸟', en_title: 'Squishy Bird', genre: '经典街机', vault_url: '/vault/p80-63-squishybird/index.htm', score_label: '拍扁数', icon: '🐦' },
  { id: 'p431-cjmla', title: '超级马里奥 H5', en_title: 'Super Mario HTML5', genre: '经典闯关', vault_url: '/vault/p431-cjmla/index.html', score_label: '金币/进度', icon: '🍄' },
  { id: 'p431-cutfruit', title: '切水果 纯净版', en_title: 'Fruit Ninja HTML5', genre: '体感休闲', vault_url: '/vault/p431-cutfruit/index.html', score_label: '连切分', icon: '🍉' },
  { id: 'p80-65-xiangqi', title: '中国象棋 AI对战', en_title: 'Chinese Chess Xiangqi', genre: '棋类博弈', vault_url: '/vault/p80-65-xiangqi/index.html', score_label: '胜负/回合', icon: '♟️' },
];

// 4. Featured Tier-S Vault H5 addition
const WAKY_MUSKET_BRAWL = {
  game_id: 'waky-musket-brawl',
  title_zh: '火枪大乱斗',
  title_en: 'Musket Brawl',
  tier: 'tier_s',
  rule_semver: '1.0.0',
  adapter_type: 'universal_h5',
  source: 'vault_nas',
  decision_quantum_ticks: 12,
  max_decision_steps: 180,
  score_mode: 'deterministic_js',
  replay_capture_mode: 'lockstep_frame_stream',
  pve_mode: 'same_seed_ghost_score_attack',
  paid_pve_allowed: true,
  ocr_used: false,
  entry_url: '/vault/waky-musket-brawl/index.html',
  thumb_url: '/vault-thumbs/waky-musket-brawl.jpg',
  icon: '🎯',
  genre: '射击对抗',
  summary: '同种子幽灵竞速火枪对抗，确定性 JS 计分与零 OCR 判定。',
  score_label: '击杀/得分',
  gate_probes: { load_ok: true, clock_drift_ms: 0, prng_seeded: true, input_ok: true, telemetry_hook: true },
};

// 5. Minimal fallback for C2 H5 Tier-B subset (never includes quarantined h5-17)
const FALLBACK_C2_GAMES = [
  { id: 'h5-01', zh_title: '僵尸鸭猎手', en_title: 'Duck Hunter', genre_zh: '射击动作', icon: '🎯', entry: 'h5-games/h5-01/index.html', thumb: 'h5-games/thumbs/h5-01.jpg', global_vars_declared: ['Score'] },
  { id: 'h5-07', zh_title: '粘猴手机游戏', en_title: 'Stick Monkey', genre_zh: '经典街机', icon: '🕹️', entry: 'h5-games/h5-07/index.html', thumb: 'h5-games/thumbs/h5-07.jpg', global_vars_declared: ['Score'] },
  { id: 'h5-10', zh_title: '逃亡', en_title: 'VikingEscape', genre_zh: '竞速跑酷', icon: '🏎️', entry: 'h5-games/h5-10/index.html', thumb: 'h5-games/thumbs/h5-10.jpg', global_vars_declared: ['Score'] },
];

export function createCatalogRegistry(options = {}) {
  const botstudioIndexPath = options.botstudioIndexPath || DEFAULT_BOTSTUDIO_INDEX;
  const vaultCatalogPath = options.vaultCatalogPath || DEFAULT_VAULT_CATALOG;
  const c2IndexPath = options.c2IndexPath || DEFAULT_C2_INDEX;

  const manifests = [];
  const byId = new Map();
  const sourcesLoaded = {
    pve_bespoke: 'embedded',
    botstudio: 'embedded_fallback',
    vault_nas: 'embedded_fallback',
    h5_c2: 'embedded_fallback',
  };

  function addEntry(raw) {
    if (!raw || !raw.game_id) return;
    if (QUARANTINED_SET.has(raw.game_id)) return;
    if (byId.has(raw.game_id)) return;
    const manifest = makeManifest(raw);
    manifests.push(manifest);
    byId.set(manifest.game_id, manifest);
  }

  // 1) 6 bespoke PvE games
  for (const g of BESPOKE_PVE_GAMES) {
    addEntry({
      ...g,
      tier: 'tier_s',
      adapter_type: 'node_turn',
      source: 'pve_bespoke',
      score_mode: 'node_authoritative',
      replay_capture_mode: 'deterministic_resim',
      pve_mode: 'turn_based_authoritative',
      paid_pve_allowed: true,
      entry_url: `/pve-platform/index.html?game=${encodeURIComponent(g.game_id)}`,
      thumb_url: `/pve-platform/thumbs/${encodeURIComponent(g.game_id)}.jpg`,
    });
  }

  // 2) 9 BotStudio Node kernels
  const botstudioData = safeReadJson(botstudioIndexPath);
  const botstudioGames = Array.isArray(botstudioData?.games) && botstudioData.games.length > 0
    ? botstudioData.games
    : FALLBACK_BOTSTUDIO_GAMES;
  if (Array.isArray(botstudioData?.games) && botstudioData.games.length > 0) {
    sourcesLoaded.botstudio = 'disk';
  }
  const allowedBotstudioFallback = new Map(FALLBACK_BOTSTUDIO_GAMES.map((g) => [g.id, g]));
  for (const g of botstudioGames) {
    const id = String(g?.id || '').trim();
    if (!id) continue;
    const fb = allowedBotstudioFallback.get(id);
    const titleEn = g.nameEn && g.nameEn.toLowerCase() !== 'zuma' ? g.nameEn : (fb?.nameEn || g.nameEn || id);
    addEntry({
      game_id: id,
      title_zh: g.name || fb?.name || id,
      title_en: titleEn,
      tier: 'tier_s',
      adapter_type: 'node_turn',
      source: 'botstudio',
      decision_quantum_ticks: id === 'tank-code-as-policy' ? 4 : 1,
      max_decision_steps: id === 'tank-code-as-policy' ? 240 : 120,
      score_mode: 'node_authoritative',
      replay_capture_mode: 'deterministic_resim',
      pve_mode: 'turn_based_authoritative',
      paid_pve_allowed: true,
      entry_url: `/botstudio-games/${encodeURIComponent(id)}/index.html`,
      thumb_url: `/botstudio-games/thumbs/${encodeURIComponent(id)}.jpg`,
      icon: id === 'tank-code-as-policy' ? '🛡️' : '♟️',
      genre: '策略对抗',
      summary: (g.summary && String(g.summary).trim()) || BOTSTUDIO_DEFAULT_SUMMARIES[id] || fb?.summary || '',
      score_label: '局分/胜负',
      seats: g.seats || fb?.seats || null,
    });
  }
  // Ensure all 9 canonical BotStudio kernels exist even if disk index is partial
  for (const fb of FALLBACK_BOTSTUDIO_GAMES) {
    if (!byId.has(fb.id)) {
      addEntry({
        game_id: fb.id,
        title_zh: fb.name,
        title_en: fb.nameEn,
        tier: 'tier_s',
        adapter_type: 'node_turn',
        source: 'botstudio',
        decision_quantum_ticks: fb.id === 'tank-code-as-policy' ? 4 : 1,
        max_decision_steps: fb.id === 'tank-code-as-policy' ? 240 : 120,
        score_mode: 'node_authoritative',
        replay_capture_mode: 'deterministic_resim',
        pve_mode: 'turn_based_authoritative',
        paid_pve_allowed: true,
        entry_url: `/botstudio-games/${encodeURIComponent(fb.id)}/index.html`,
        thumb_url: `/botstudio-games/thumbs/${encodeURIComponent(fb.id)}.jpg`,
        icon: fb.id === 'tank-code-as-policy' ? '🛡️' : '♟️',
        genre: '策略对抗',
        summary: fb.summary,
        score_label: '局分/胜负',
        seats: fb.seats,
      });
    }
  }

  // 3) 10 Vault H5 games
  const vaultData = safeReadJson(vaultCatalogPath);
  const vaultGames = Array.isArray(vaultData?.games) && vaultData.games.length > 0
    ? vaultData.games
    : FALLBACK_VAULT_GAMES;
  if (Array.isArray(vaultData?.games) && vaultData.games.length > 0) {
    sourcesLoaded.vault_nas = 'disk';
  }
  for (const g of vaultGames) {
    const id = String(g?.id || '').trim();
    if (!id || QUARANTINED_SET.has(id)) continue;
    const isTierB = String(g?.tier || '').toLowerCase() === 'tier_b';
    addEntry({
      game_id: id,
      title_zh: g.title || g.title_zh || id,
      title_en: g.en_title || g.title_en || id,
      tier: isTierB ? 'tier_b' : 'tier_s',
      adapter_type: 'universal_h5',
      source: 'vault_nas',
      decision_quantum_ticks: 12,
      max_decision_steps: 180,
      score_mode: id === 'p80-04-pvz' ? 'deterministic_dom' : 'deterministic_js',
      replay_capture_mode: 'lockstep_frame_stream',
      pve_mode: 'same_seed_ghost_score_attack',
      paid_pve_allowed: !isTierB,
      entry_url: g.vault_url || `/vault/${encodeURIComponent(id)}/index.html`,
      thumb_url: `/vault-thumbs/${encodeURIComponent(id)}.jpg`,
      icon: g.icon || '🎮',
      genre: g.genre || '经典 H5',
      summary: g.subtitle || g.summary || '',
      score_label: g.score_label || '得分',
      coop_coep: Boolean(g.coop_coep),
    });
  }

  // 4) waky-musket-brawl (火枪大乱斗 / Musket Brawl) — guaranteed Tier-S Vault entry
  addEntry(WAKY_MUSKET_BRAWL);

  // 5) C2 H5 Tier-B subset — strictly EXCLUDE quarantined h5-17
  const c2Data = safeReadJson(c2IndexPath);
  const c2Games = Array.isArray(c2Data?.games) && c2Data.games.length > 0
    ? c2Data.games
    : FALLBACK_C2_GAMES;
  if (Array.isArray(c2Data?.games) && c2Data.games.length > 0) {
    sourcesLoaded.h5_c2 = 'disk';
  }
  for (const g of c2Games) {
    const id = String(g?.id || '').trim();
    if (!id || QUARANTINED_SET.has(id)) continue;
    const declaredVars = Array.isArray(g.global_vars_declared) ? g.global_vars_declared : [];
    const hasScore = declaredVars.includes('Score');
    addEntry({
      game_id: id,
      title_zh: g.zh_title || g.title_zh || id,
      title_en: g.en_title || g.title_en || id,
      tier: 'tier_b',
      adapter_type: 'universal_h5',
      source: 'h5_c2',
      decision_quantum_ticks: 12,
      max_decision_steps: 180,
      score_mode: hasScore ? 'deterministic_js' : 'blind_entertainment',
      replay_capture_mode: 'lockstep_frame_stream',
      pve_mode: 'same_seed_ghost_score_attack',
      paid_pve_allowed: false,
      entry_url: g.entry ? `/${String(g.entry).replace(/^\.?\//, '')}` : `/h5-games/${encodeURIComponent(id)}/index.html`,
      thumb_url: g.thumb ? `/${String(g.thumb).replace(/^\.?\//, '')}` : `/h5-games/thumbs/${encodeURIComponent(id)}.jpg`,
      icon: g.icon || '🕹️',
      genre: g.genre_zh || g.genre || '休闲 H5',
      summary: hasScore
        ? 'Tier-B 免费公开种子试玩（含 JS Score 变量），不开放付费 PvE。'
        : 'Tier-B 免费盲测娱乐（无标准 Score 变量），不开放付费 PvE。',
      score_label: hasScore ? 'Score' : '盲测',
      gate_probes: {
        load_ok: true,
        clock_drift_ms: 0,
        prng_seeded: false,
        input_ok: true,
        telemetry_hook: hasScore,
      },
    });
  }

  function computeSummary(list = manifests) {
    let tierSCount = 0;
    let tierBCount = 0;
    let paidOcrCount = 0;
    let paidCount = 0;
    const bySource = {};
    for (const m of list) {
      if (m.tier === 'tier_s') tierSCount += 1;
      else if (m.tier === 'tier_b') tierBCount += 1;
      if (m.paid_pve_allowed) {
        paidCount += 1;
        if (m.ocr_used || m.score_mode === 'ocr' || m.score_mode === 'blind_entertainment') {
          paidOcrCount += 1;
        }
      }
      bySource[m.source] = (bySource[m.source] || 0) + 1;
    }
    return {
      total_count: list.length,
      tier_s_count: tierSCount,
      tier_b_count: tierBCount,
      paid_pve_count: paidCount,
      paid_ocr_count: paidOcrCount,
      quarantined_excluded: [...QUARANTINED_GAME_IDS],
      by_source: bySource,
      sources_loaded: { ...sourcesLoaded },
    };
  }

  function listGames(filters = {}) {
    const tierFilter = filters.tier ? String(filters.tier).trim().toLowerCase() : '';
    const sourceFilter = filters.source ? String(filters.source).trim().toLowerCase() : '';
    const pveModeFilter = filters.pve_mode ? String(filters.pve_mode).trim().toLowerCase() : '';
    const paidOnly =
      filters.paid_only === true ||
      filters.paid_only === '1' ||
      filters.paid_only === 'true';
    const q = filters.q ? String(filters.q).trim().toLowerCase() : '';

    return manifests
      .filter((m) => {
        if (tierFilter && tierFilter !== 'all' && m.tier !== tierFilter) return false;
        if (sourceFilter && sourceFilter !== 'all' && m.source !== sourceFilter) return false;
        if (pveModeFilter && pveModeFilter !== 'all' && m.pve_mode !== pveModeFilter) return false;
        if (paidOnly && !m.paid_pve_allowed) return false;
        if (q) {
          const hay = `${m.game_id} ${m.title_zh} ${m.title_en} ${m.genre} ${m.source} ${m.summary}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((m) => sanitizePublicValue(m));
  }

  function getGame(gameId) {
    const id = String(gameId || '').trim();
    if (!id || QUARANTINED_SET.has(id)) return null;
    const found = byId.get(id);
    return found ? sanitizePublicValue(found) : null;
  }

  function isQuarantined(gameId) {
    return QUARANTINED_SET.has(String(gameId || '').trim());
  }

  const allSummary = computeSummary(manifests);

  return {
    schema: MANIFEST_SCHEMA,
    listGames,
    getGame,
    isQuarantined,
    getSummary: () => sanitizePublicValue(allSummary),
    getQuarantined: () => [...QUARANTINED_GAME_IDS],
    getAllGames: () => manifests.map((m) => sanitizePublicValue(m)),
  };
}
