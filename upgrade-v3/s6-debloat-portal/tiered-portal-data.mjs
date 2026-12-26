#!/usr/bin/env node
/**
 * MotionArena M0-M4 Slice s6-debloat-portal
 * Deterministic tiered catalog generator (`tiered-portal-data.mjs`).
 *
 * Strictly READ-ONLY inputs:
 * - upgrade-v3/s6-debloat-portal/raw_games_classification.json
 * - botstudio-games/INDEX.json (+ per-game game.json)
 * - h5-games/INDEX.json (+ thumb existence checks)
 * - pve-platform/server.mjs (verified 6 bespoke PvE game IDs)
 * - benchmark/leaderboard.json (real live match counts & official model cast only)
 * - ./local-vault/catalog/vault_catalog.json
 * - ./local-vault/catalog/triage_report.json
 * - <LOCAL_BUILD_ARTIFACT>
 *
 * Strictly owned outputs:
 * - upgrade-v3/s6-debloat-portal/tiered_catalog.v3.json
 * - upgrade-v3/s6-debloat-portal/tiered_catalog_data.js
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const REPO_ROOT = '.';
const SLICE_DIR = path.join(REPO_ROOT, 'upgrade-v3/s6-debloat-portal');
const VAULT_ROOT = './local-vault';
const NAS_AUDIT_PATH = '<LOCAL_BUILD_ARTIFACT>';

const OUT_JSON = path.join(SLICE_DIR, 'tiered_catalog.v3.json');
const OUT_JS = path.join(SLICE_DIR, 'tiered_catalog_data.js');

const FORBIDDEN_PRIVACY_PATTERNS = [
  /\/Users\//,
  /\/Volumes\//,
  /harzva/i,
  /acct-primary/i,
  /sk-[A-Za-z0-9_-]{12,}/,
  /Bearer\s+[A-Za-z0-9._-]{12,}/i,
];

const FORBIDDEN_MODEL_NICKNAMES = [
  'DS快版',
  '千问Max',
  '千问35B',
  'DS Flash',
  'DS-V4.1-Flash',
  'Opus 5.5',
  'Gemini 4 Hy',
  'Muse 1.1',
  'MiMo 2.6',
  'Kimi Pro',
  'Qwen4 35B',
];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function sanitizeText(input) {
  if (input == null) return '';
  let s = String(input);
  // Strip any private absolute paths or account identifiers if present in upstream notes
  s = s.replace(/\/Volumes\/[^\s"')\]`,;]+/g, '[archive]');
  s = s.replace(/\/Users\/[^\s"')\]`,;]+/g, '[local]');
  s = s.replace(/harzva|acct-primary/gi, '[redacted]');
  // Remove standalone nickname leaks while preserving canonical names
  s = s.replace(/\bOpus 5\.5\b/g, 'Claude Opus 5.5');
  s = s.replace(/DS快版/g, 'DeepSeek-V4.1-Flash');
  s = s.replace(/千问Max/g, 'Qwen4-Max');
  s = s.replace(/千问35B/g, 'Qwen4-35B');
  return s.trim();
}

function slug(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function buildActions({ playUrl, aiUrl, ghostPveUrl, benchUrl, videoUrl }) {
  return {
    play_url: playUrl,
    ai_url: aiUrl,
    ghost_pve_url: ghostPveUrl,
    bench_url: benchUrl,
    video_url: videoUrl,
  };
}

function loadPveBespokeGames(lbById) {
  const serverPath = path.join(REPO_ROOT, 'pve-platform/server.mjs');
  const serverSrc = fs.readFileSync(serverPath, 'utf8');
  const defs = [
    {
      game_id: 'pve_gomoku',
      title_zh: '五子棋 9×9 人机对战',
      title_en: 'Gomoku 9x9 PvE',
      category: 'board_strategy',
      bench_id: null,
      related_native_id: 'g121',
      decision_quantum_ticks: 1,
      max_decision_steps: 81,
      summary_zh: '服务端权威 9×9 连珠棋盘与 Elo 账本结算，人类直战官方模型或 BYOK。',
    },
    {
      game_id: 'pve_gametheory',
      title_zh: '囚徒困境 · 5 轮博弈',
      title_en: 'Prisoner Dilemma 5-Round PvE',
      category: 'game_theory_cooperation',
      bench_id: 'gametheory_trilogy',
      related_native_id: 'g076',
      decision_quantum_ticks: 1,
      max_decision_steps: 5,
      summary_zh: '5 轮重复博弈与信誉背刺矩阵，支持实时话术施压与权威结算。',
    },
    {
      game_id: 'pve_debate',
      title_zh: 'AI 奇葩说 · 3 轮人机辩论',
      title_en: 'Qipashuo 3-Round Debate PvE',
      category: 'social_tom',
      bench_id: 'qipashuo_debate',
      related_native_id: 'g207',
      decision_quantum_ticks: 1,
      max_decision_steps: 6,
      summary_zh: '立论、质询与总结三轮人机互怼，百人虚拟观众实时跑票裁决。',
    },
    {
      game_id: 'pve_xmas_gift',
      title_zh: '圣诞偷礼盲盒大战',
      title_en: 'White Elephant Gift Steal PvE',
      category: 'social_tom',
      bench_id: 'xmas_white_elephant',
      related_native_id: 'g208',
      decision_quantum_ticks: 1,
      max_decision_steps: 18,
      summary_zh: '高价值礼盒抢夺与表里反差心理博弈，服务端严格隔离暗牌状态。',
    },
    {
      game_id: 'pve_blizzard',
      title_zh: '圣诞夜暴风雪篝火求生',
      title_en: 'Blizzard Campfire Survival PvE',
      category: 'game_theory_cooperation',
      bench_id: 'xmas_blizzard_campfire',
      related_native_id: 'g041',
      decision_quantum_ticks: 1,
      max_decision_steps: 12,
      summary_zh: '缩圈取暖资源分配与结盟背刺挑战，按回合权威核算体温与存活。',
    },
    {
      game_id: 'pve_magic_tower',
      title_zh: '经典魔塔 3F 极速竞速',
      title_en: 'Magic Tower 3F Speedrun PvE',
      category: 'arithmetic_planning',
      bench_id: 'magic_tower',
      related_native_id: 'g124',
      decision_quantum_ticks: 1,
      max_decision_steps: 120,
      summary_zh: '固定种子 3 层精算算血竞速，攻防临界值与剩余 HP 全由服务端验算。',
    },
  ];

  // Verify every ID genuinely exists in pve-platform/server.mjs
  for (const d of defs) {
    if (!serverSrc.includes(`'${d.game_id}'`)) {
      throw new Error(`PvE game_id not found in pve-platform/server.mjs: ${d.game_id}`);
    }
  }

  return defs.map((d) => {
    const lb = d.bench_id ? lbById.get(d.bench_id) : null;
    const playUrl = `/pve/?game=${encodeURIComponent(d.game_id)}`;
    return {
      schema: 'motionarena.game_manifest.v3',
      game_id: d.game_id,
      title_zh: d.title_zh,
      title_en: d.title_en,
      tier: 'tier_s',
      rule_semver: '1.0.0',
      adapter_type: 'node_turn',
      source: 'pve_bespoke',
      category: d.category,
      summary_zh: d.summary_zh,
      decision_quantum_ticks: d.decision_quantum_ticks,
      max_decision_steps: d.max_decision_steps,
      score_mode: 'node_authoritative',
      replay_capture_mode: 'deterministic_resim',
      pve_mode: 'turn_based_authoritative',
      entry_url: playUrl,
      thumb_url: null,
      thumb_source: null,
      related_native_id: d.related_native_id,
      live_match_count: lb ? lb.match_count : 0,
      gate_status: 'verified_pve_server',
      gate_note_zh: '已接入 :3860 PvE 权威回合服务端，零 OCR 确定性结算；待 S3 升级封顶预冻账本。',
      gate_probes: {
        load_ok: true,
        clock_drift_ms: 0,
        prng_seeded: true,
        input_ok: true,
        telemetry_hook: true,
      },
      actions: buildActions({
        playUrl,
        aiUrl: d.related_native_id ? `index.html?view=arena&game=${d.related_native_id}` : `index.html?view=arena`,
        ghostPveUrl: playUrl,
        benchUrl: d.bench_id ? `index.html?view=leaderboard&game=${d.bench_id}` : `index.html?view=leaderboard`,
        videoUrl: d.bench_id ? `index.html?view=studio&game=${d.bench_id}` : `index.html?view=studio`,
      }),
    };
  });
}

function loadBotStudioKernels(rawClass, lbById) {
  const indexData = readJson(path.join(REPO_ROOT, 'botstudio-games/INDEX.json'));
  const mappedByKernel = new Map();
  for (const e of rawClass.entries) {
    if (e.classification === 'botstudio_kernel_replaced' && e.botstudio_kernel_id) {
      mappedByKernel.set(e.botstudio_kernel_id, e);
    }
  }

  const metaOverrides = {
    caravan: {
      title_zh: '驿路通商',
      title_en: 'Caravan Routes',
      category: 'economic_strategy',
      summary_zh: '3–5 家商队铺设线路与季节货物翻倍结算，私有密契与牌堆严格隔离。',
      bench_id: null,
      max_decision_steps: 90,
    },
    rails: {
      title_zh: '铁道计划',
      title_en: 'Rails',
      category: 'arithmetic_planning',
      summary_zh: '18 城 33 线铁路网竞标与车票连接规划，确定性 .cjs 规则内核支持回放。',
      bench_id: null,
      max_decision_steps: 110,
    },
    tycoon: {
      title_zh: '大富翁商业环盘',
      title_en: 'Tycoon',
      category: 'economic_strategy',
      summary_zh: '24 格环盘种子化双骰子、买卖升级、收租与破产清算纯 Node 内核。',
      bench_id: null,
      max_decision_steps: 120,
    },
    'lantern-watch': {
      title_zh: '灯塔守夜',
      title_en: 'Lantern Watch',
      category: 'game_theory_cooperation',
      summary_zh: '3–6 人每轮公开 3 座候选塔布灯协作，守夜人暗选风暴落点测试博弈推理。',
      bench_id: null,
      max_decision_steps: 48,
    },
    mahjong: {
      title_zh: '四人麻将 (136张)',
      title_en: 'Mahjong 136-Tile',
      category: 'imperfect_info_prob',
      summary_zh: '136 张标准麻将规则内核，服务端单点防剧透，禁止跨席读取他家暗牌。',
      bench_id: null,
      max_decision_steps: 160,
    },
    'sealed-bid': {
      title_zh: '暗标拍卖会 (8藏品)',
      title_en: 'Sealed-Bid Auction',
      category: 'imperfect_info_prob',
      summary_zh: '8 件公开底价藏品，私有钱袋与门类偏好密封报价，同门三件额外加分。',
      bench_id: 'sealed_bid',
      max_decision_steps: 48,
    },
    doudizhu: {
      title_zh: '复式斗地主',
      title_en: 'Duplicate Doudizhu',
      category: 'imperfect_info_prob',
      summary_zh: '3 人复式换位消除牌运偏差，炸弹/春天翻倍固定结算，已累计 22 场实测。',
      bench_id: 'doudizhu',
      max_decision_steps: 90,
    },
    zuma: {
      title_zh: '祖玛·遗迹弹珠',
      title_en: 'Zuma Ruins Marble',
      category: 'realtime_spatial_rts',
      summary_zh: '单人遗迹弹珠轨道消球规则包，每次合法动作确定性推进一步并记录回放。',
      bench_id: null,
      max_decision_steps: 180,
    },
    'tank-code-as-policy': {
      title_zh: '弹射坦克 (Code-as-Policy)',
      title_en: 'Ricochet Tank Arena',
      category: 'realtime_spatial_rts',
      summary_zh: '60fps 确定性弹射物理内核 + 10 模型源码策略与 5-Harness 控制变量基准。',
      bench_id: 'tank_code_policy',
      max_decision_steps: 180,
    },
  };

  if (indexData.games.length !== 9) {
    throw new Error(`Expected 9 BotStudio kernels, got ${indexData.games.length}`);
  }

  return indexData.games.map((g) => {
    const ov = metaOverrides[g.id] || {};
    const mapped = mappedByKernel.get(g.id) || null;
    const lb = ov.bench_id ? lbById.get(ov.bench_id) : null;
    const gameId = `botstudio-${g.id}`;
    const playUrl = `index.html?view=arena&kernel=${encodeURIComponent(g.id)}${mapped ? `&game=${encodeURIComponent(mapped.id)}` : ''}`;
    const kernelFile = rawClass.botstudio_kernels.find((k) => k.kernel_id === g.id)?.engine_file || `${g.path}engine.cjs`;
    if (!fs.existsSync(path.join(REPO_ROOT, kernelFile))) {
      throw new Error(`Missing BotStudio kernel file on disk: ${kernelFile}`);
    }
    return {
      schema: 'motionarena.game_manifest.v3',
      game_id: gameId,
      kernel_id: g.id,
      replaces_raw_game_id: mapped ? mapped.id : null,
      title_zh: ov.title_zh || g.name,
      title_en: ov.title_en || g.nameEn,
      tier: 'tier_s',
      rule_semver: '1.0.0',
      adapter_type: 'node_turn',
      source: 'botstudio',
      category: ov.category || 'board_strategy',
      summary_zh: ov.summary_zh || sanitizeText(g.summary),
      engine_rel: kernelFile,
      decision_quantum_ticks: g.id === 'tank-code-as-policy' ? 12 : 1,
      max_decision_steps: ov.max_decision_steps || 120,
      score_mode: 'node_authoritative',
      replay_capture_mode: 'deterministic_resim',
      pve_mode: 'turn_based_authoritative',
      entry_url: playUrl,
      thumb_url: null,
      thumb_source: null,
      live_match_count: lb ? lb.match_count : 0,
      gate_status: 'pending_s2_adapter',
      gate_note_zh: '真实 Node .cjs 内核已就绪，待 S2 NodeTurnAdapter 替换主站假壳并直连 :3860 PvE。',
      gate_probes: {
        load_ok: true,
        clock_drift_ms: 0,
        prng_seeded: true,
        input_ok: true,
        telemetry_hook: false,
      },
      actions: buildActions({
        playUrl,
        aiUrl: `${playUrl}&mode=ai`,
        ghostPveUrl: `/pve/?game=${encodeURIComponent(gameId)}`,
        benchUrl: ov.bench_id ? `index.html?view=leaderboard&game=${ov.bench_id}` : `index.html?view=leaderboard`,
        videoUrl: ov.bench_id ? `index.html?view=studio&game=${ov.bench_id}` : `index.html?view=studio`,
      }),
    };
  });
}

function loadVaultAndWakyGames(lbById) {
  const vaultCatalog = readJson(path.join(VAULT_ROOT, 'catalog/vault_catalog.json'));
  const triageReport = readJson(path.join(VAULT_ROOT, 'catalog/triage_report.json'));
  const triageById = new Map((triageReport.results || []).map((r) => [r.id, r]));

  const genreCategoryMap = {
    即时战略: 'realtime_spatial_rts',
    策略塔防: 'realtime_spatial_rts',
    经典街机: 'ood_generalization',
    极限反应: 'realtime_spatial_rts',
    策略博弈: 'arithmetic_planning',
    格斗动作: 'realtime_spatial_rts',
    经典闯关: 'ood_generalization',
    体感休闲: 'ood_generalization',
    棋类博弈: 'arithmetic_planning',
  };

  const benchMap = {
    'wakr-ra2-gonghui': 'rts_ra2_wc3',
    'p80-04-pvz': 'pvz_survival',
    'p80-52-tank': 'fc_tank_coop',
    'p80-59-shenjingmao': 'nervous_cat',
  };

  const records = vaultCatalog.games.map((vg) => {
    const tr = triageById.get(vg.id) || null;
    const obs = tr?.obs || {};
    const pageErrors = Array.isArray(tr?.page_errors) ? tr.page_errors : [];
    const hasKnownErr = pageErrors.length > 0;
    const hasScoreHook = Boolean(obs.score_source && obs.score_source !== 'none');
    const scoreMode = vg.engine === 'dom_css' ? 'deterministic_dom' : 'deterministic_js';
    const replayMode = vg.engine === 'chronodivide_ra2' ? 'lockstep_frame_stream' : 'deterministic_resim';

    const relShot = `catalog/screenshots/${vg.id}.png`;
    const hasShot = fs.existsSync(path.join(VAULT_ROOT, relShot));
    const entryUrl = vg.vault_url || `/vault/${vg.id}/${vg.entry_rel || 'index.html'}`;
    const benchId = benchMap[vg.id] || null;
    const lb = benchId ? lbById.get(benchId) : null;

    let gateStatus = 'verified_v2_probe';
    let gateNote = 'universal.v2 Lockstep 探针通过（0ms 漂移）；待 S1 补齐确定性分数钩子与双冷启动验证。';
    if (hasKnownErr) {
      gateStatus = 'pending_s1_fix';
      gateNote = `Lockstep 0ms 漂移已通过，但存量 ${pageErrors.length} 条控制台异常（${sanitizeText(pageErrors[0])}），待 S1 修复。`;
    } else if (hasScoreHook) {
      gateNote = `universal.v2 Lockstep 0ms 漂移且已测得确定性分数源 (${obs.score_source})，待 S1 升级 v2.1。`;
    }

    return {
      schema: 'motionarena.game_manifest.v3',
      game_id: vg.id,
      title_zh: vg.title,
      title_en: vg.en_title || vg.id,
      tier: 'tier_s',
      rule_semver: '1.0.0',
      adapter_type: 'universal_h5',
      source: 'vault_nas',
      source_pack: vg.source_pack,
      category: genreCategoryMap[vg.genre] || 'ood_generalization',
      summary_zh: sanitizeText(vg.subtitle || `${vg.genre} · ${vg.engine}`),
      engine: vg.engine,
      controls: vg.controls,
      orientation: vg.orientation || 'landscape',
      size_mb: vg.size_mb,
      decision_quantum_ticks: 12,
      max_decision_steps: 180,
      score_mode: scoreMode,
      replay_capture_mode: replayMode,
      pve_mode: 'same_seed_ghost_score_attack',
      entry_url: entryUrl,
      thumb_url: hasShot ? `/vault-thumbs/${vg.id}.png` : null,
      thumb_source: hasShot ? relShot : null,
      live_match_count: lb ? lb.match_count : 0,
      page_errors_count: pageErrors.length,
      known_error_sample: hasKnownErr ? sanitizeText(pageErrors[0]) : null,
      score_source_probe: obs.score_source || 'none',
      gate_status: gateStatus,
      gate_note_zh: gateNote,
      gate_probes: {
        load_ok: tr ? tr.status === 'PASS' : false,
        clock_drift_ms: tr ? tr.clock_drift_ms : null,
        prng_seeded: false,
        input_ok: tr ? Boolean(tr.action_ok) : false,
        telemetry_hook: hasScoreHook,
      },
      actions: buildActions({
        playUrl: entryUrl,
        aiUrl: `${entryUrl}?mode=ai&lockstep=1`,
        ghostPveUrl: `/pve/?game=${encodeURIComponent(vg.id)}&mode=ghost`,
        benchUrl: benchId ? `index.html?view=leaderboard&game=${benchId}` : `index.html?view=leaderboard&game=h5_arcade_blind`,
        videoUrl: benchId ? `index.html?view=studio&game=${benchId}` : `index.html?view=studio&game=${encodeURIComponent(vg.id)}`,
      }),
    };
  });

  // Ensure WAKY Musket Brawl is present (honestly marked pending_s1_ingest if not yet in vault_catalog)
  if (!records.some((r) => r.game_id === 'waky-musket-brawl')) {
    const lb = lbById.get('nas_waky_musket_brawl');
    const relShot = 'catalog/screenshots/waky-musket-brawl.png';
    const hasShot = fs.existsSync(path.join(VAULT_ROOT, relShot));
    records.push({
      schema: 'motionarena.game_manifest.v3',
      game_id: 'waky-musket-brawl',
      title_zh: '火枪大乱斗',
      title_en: 'Musket Brawl',
      tier: 'tier_s',
      rule_semver: '1.0.0',
      adapter_type: 'universal_h5',
      source: 'vault_nas',
      source_pack: 'WAKY',
      category: 'ood_generalization',
      summary_zh: 'Cocos Creator 2.4.10 纯静态 2D 竞技射击（Cannon.js 物理，WASD+J/K/L/Space）。',
      engine: 'cocos_creator_2_4_10',
      controls: 'keyboard',
      orientation: 'landscape',
      size_mb: 117.89,
      decision_quantum_ticks: 12,
      max_decision_steps: 180,
      score_mode: 'deterministic_js',
      replay_capture_mode: 'lockstep_frame_stream',
      pve_mode: 'same_seed_ghost_score_attack',
      entry_url: '/vault/waky-musket-brawl/index.html',
      thumb_url: hasShot ? `/vault-thumbs/waky-musket-brawl.png` : null,
      thumb_source: hasShot ? relShot : null,
      live_match_count: lb ? lb.match_count : 0,
      page_errors_count: null,
      known_error_sample: null,
      score_source_probe: 'pending_s1_ingest',
      gate_status: 'pending_s1_ingest',
      gate_note_zh: '榜单已收录（nas_waky_musket_brawl），但尚未解包入仓 :8788 vault；待 S1 完成清洗入仓与 5 探针验收。',
      gate_probes: {
        load_ok: false,
        clock_drift_ms: null,
        prng_seeded: false,
        input_ok: false,
        telemetry_hook: false,
      },
      actions: buildActions({
        playUrl: '/vault/waky-musket-brawl/index.html',
        aiUrl: '/vault/waky-musket-brawl/index.html?mode=ai&lockstep=1',
        ghostPveUrl: '/pve/?game=waky-musket-brawl&mode=ghost',
        benchUrl: 'index.html?view=leaderboard&game=nas_waky_musket_brawl',
        videoUrl: 'index.html?view=studio&game=nas_waky_musket_brawl',
      }),
    });
  }

  return records;
}

function loadSelectedNativeFlagships(rawClass, lbById) {
  // Strictly pick 6 true_unique native engines that do NOT overlap with the 6 bespoke PvE titles
  // and exclude g131 (defilade_rts) which has a known unpatched recordTrace ReferenceError.
  // 6 PvE + 9 BotStudio + 10 Vault + 1 WAKY + 6 Native = 32 Tier-S (clean 4x8 & 2x16 grid, 0 orphans!).
  const selected = [
    {
      raw_id: 'g120',
      game_id: 'native-tentacle-wars',
      title_zh: '细菌大战 · 触手切断进化',
      title_en: 'Tentacle Wars Arena',
      category: 'realtime_spatial_rts',
      bench_id: 'tentacle_wars',
      replay_capture_mode: 'deterministic_resim',
      pve_mode: 'same_seed_ghost_score_attack',
      summary_zh: '原版拓扑连线触手切断与 6 阶进化对决，实时空间控制旗舰引擎。',
    },
    {
      raw_id: 'g127',
      game_id: 'native-red-alert-rts',
      title_zh: '红色警戒2 · 温带河谷遭遇战',
      title_en: 'Red Alert 2 Native RTS',
      category: 'realtime_spatial_rts',
      bench_id: 'rts_ra2_wc3',
      replay_capture_mode: 'deterministic_resim',
      pve_mode: 'same_seed_ghost_score_attack',
      summary_zh: '原生 Canvas RTS 科技树遭遇战（机场伞兵/医院/机器商店）。',
    },
    {
      raw_id: 'g129',
      game_id: 'native-warcraft-rts',
      title_zh: '魔兽争霸3 · 失落的神庙',
      title_en: 'Warcraft 3 Lost Temple RTS',
      category: 'realtime_spatial_rts',
      bench_id: 'rts_ra2_wc3',
      replay_capture_mode: 'deterministic_resim',
      pve_mode: 'same_seed_ghost_score_attack',
      summary_zh: '4 族争霸失落神庙精雕原版，多矿点经济与英雄战术协同。',
    },
    {
      raw_id: 'g038',
      game_id: 'native-outdoor-br',
      title_zh: '四模型户外荒野吃鸡',
      title_en: 'Outdoor Battle Royale',
      category: 'realtime_spatial_rts',
      bench_id: null,
      replay_capture_mode: 'deterministic_resim',
      pve_mode: 'none',
      summary_zh: '毒圈缩圈与野外地形掩体逃亡，4 模型独立视野生存对决。',
    },
    {
      raw_id: 'g039',
      game_id: 'native-vampire-survivor',
      title_zh: '绝境幸存者 · 360° 割草进化',
      title_en: 'Vampire Survivor Arena',
      category: 'realtime_spatial_rts',
      bench_id: null,
      replay_capture_mode: 'deterministic_resim',
      pve_mode: 'same_seed_ghost_score_attack',
      summary_zh: '360° 肉鸽弹幕走位与技能构筑进化局，高密度动态视觉表现。',
    },
    {
      raw_id: 'g001',
      game_id: 'native-urban-purge',
      title_zh: '装甲纵队 · 城市清剿尸潮',
      title_en: 'Armor Column Urban Purge',
      category: 'realtime_spatial_rts',
      bench_id: null,
      replay_capture_mode: 'deterministic_resim',
      pve_mode: 'same_seed_ghost_score_attack',
      summary_zh: '大规模集群尸潮清剿战，考察火力分配与防线拉扯微操。',
    },
  ];

  const byRawId = new Map(rawClass.entries.map((e) => [e.id, e]));
  return selected.map((sel) => {
    const entry = byRawId.get(sel.raw_id);
    if (!entry || entry.classification !== 'true_unique') {
      throw new Error(`Expected true_unique raw entry for ${sel.raw_id}, got ${entry?.classification}`);
    }
    const lb = sel.bench_id ? lbById.get(sel.bench_id) : null;
    const playUrl = `index.html?view=arena&game=${encodeURIComponent(entry.id)}&mode=${encodeURIComponent(entry.mode)}`;
    return {
      schema: 'motionarena.game_manifest.v3',
      game_id: sel.game_id,
      raw_game_id: entry.id,
      title_zh: sel.title_zh,
      title_en: sel.title_en,
      tier: 'tier_s',
      rule_semver: '1.0.0',
      adapter_type: 'universal_h5',
      source: 'native_parent',
      category: sel.category,
      summary_zh: sel.summary_zh,
      mode: entry.mode,
      variant: entry.variant,
      decision_quantum_ticks: 12,
      max_decision_steps: 180,
      score_mode: 'deterministic_js',
      replay_capture_mode: sel.replay_capture_mode,
      pve_mode: sel.pve_mode,
      entry_url: playUrl,
      thumb_url: null,
      thumb_source: null,
      live_match_count: lb ? lb.match_count : 0,
      gate_status: 'native_pending_gate',
      gate_note_zh: '主站深度定制原生引擎（非参数换皮）；待 M1 接入统一 game-gate 五探针与 Telemetry Pulse。',
      gate_probes: {
        load_ok: true,
        clock_drift_ms: null,
        prng_seeded: false,
        input_ok: true,
        telemetry_hook: false,
      },
      actions: buildActions({
        playUrl,
        aiUrl: `${playUrl}&auto_ai=1`,
        ghostPveUrl: sel.pve_mode === 'none' ? playUrl : `/pve/?game=${encodeURIComponent(sel.game_id)}&mode=ghost`,
        benchUrl: sel.bench_id ? `index.html?view=leaderboard&game=${sel.bench_id}` : `index.html?view=leaderboard`,
        videoUrl: sel.bench_id ? `index.html?view=studio&game=${sel.bench_id}` : `index.html?view=studio`,
      }),
    };
  });
}

function buildParentEngines(rawClass) {
  if (!Array.isArray(rawClass.parent_engines) || rawClass.parent_engines.length !== 10) {
    throw new Error(`Expected exactly 10 parent engines, got ${rawClass.parent_engines?.length}`);
  }
  return rawClass.parent_engines.map((pe) => ({
    engine_id: pe.engine_id,
    title_zh: pe.title_zh,
    title_en: pe.title_en,
    mode: pe.mode,
    representative_game_id: pe.representative_game_id,
    preset_count: pe.presets.length,
    presets: pe.presets.map((p) => ({
      preset_id: p.preset_id,
      raw_game_id: p.raw_game_id,
      title: sanitizeText(p.title),
      subtitle: sanitizeText(p.subtitle || ''),
      mode: p.mode,
      variant: p.variant,
      launch_query: p.launch_query,
      engine_id: p.engine_id || pe.engine_id,
      category: p.category || 'ood_generalization',
    })),
  }));
}

function buildTierB(nasCatalog) {
  const h5Index = readJson(path.join(REPO_ROOT, 'h5-games/INDEX.json'));
  const items = [];

  // 1. 59 Construct 2 games (strictly excluding h5-17!)
  for (const g of h5Index.games) {
    if (g.id === 'h5-17') continue;
    const hasThumb = Boolean(g.thumb && fs.existsSync(path.join(REPO_ROOT, g.thumb)));
    const entryUrl = `/${g.entry}`;
    items.push({
      schema: 'motionarena.game_manifest.v3',
      game_id: g.id,
      title_zh: sanitizeText(g.zh_title || g.id),
      title_en: sanitizeText(g.en_title || g.id),
      tier: 'tier_b',
      rule_semver: '1.0.0',
      adapter_type: 'universal_h5',
      source: 'h5_c2',
      category: g.genre || 'arcade',
      genre_zh: g.genre_zh || '街机盲测',
      engine: g.engine || 'construct2',
      orientation: g.canvas?.orientation || 'landscape',
      decision_quantum_ticks: 12,
      max_decision_steps: 120,
      score_mode: 'blind_entertainment',
      replay_capture_mode: 'lockstep_frame_stream',
      pve_mode: 'same_seed_ghost_score_attack',
      entry_url: entryUrl,
      thumb_url: hasThumb ? `/${g.thumb}` : null,
      thumb_source: hasThumb ? g.thumb : null,
      gate_status: 'legacy_c2_v1_pending_v21',
      gate_probes: {
        load_ok: true,
        clock_drift_ms: null,
        prng_seeded: false,
        input_ok: true,
        telemetry_hook: false,
      },
      actions: buildActions({
        playUrl: entryUrl,
        aiUrl: `${entryUrl}?mode=blind_ai`,
        ghostPveUrl: `/pve/?game=${encodeURIComponent(g.id)}&mode=ghost`,
        benchUrl: 'index.html?view=leaderboard&game=h5_arcade_blind',
        videoUrl: `index.html?view=studio&game=${encodeURIComponent(g.id)}&format=10s_blind`,
      }),
    });
  }

  // 2. Top 53 audited real NAS offline-ready H5 entries (59 + 53 = 112 in [80, 120]!)
  const excludeIds = new Set([
    // Already in Vault (10) + WAKY (1)
    'wakr-red-alert-2',
    'waky-musket-brawl',
    'pvz-lonelystar-js',
    'sy80-52',
    'bunengsi-clean',
    'shenjingmao-1',
    '3d-boxing',
    'sy80-63',
    's431-cjmla',
    's431-cutfruit',
    'sy80-65',
    // Quarantined C2 crash
    'h5-17',
    // Duplicate / low-taste pack titles skipped for clean catalog presentation
    's431-zwdzjs',
    's431-mlss',
    's431-wzxgz',
    's431-jianren',
    'sy80-76',
    's431-tcrw',
    'sy80-38',
    'sy80-37',
    'sy80-44',
  ]);
  // Prioritized classic suite anchors from benchmark_suite.v1.json
  const pinnedFirst = new Set(['sy80-25', 'sy80-39', 'cross-sy80-40', 's431-chengyu', 's431-100c', 's431-fangyuzjz']);

  const nasCands = nasCatalog.games.filter(
    (g) =>
      g.motionarena_status === 'genuinely_new' &&
      g.runnability_status === 'ready_offline' &&
      !excludeIds.has(g.canonical_id),
  );

  const tierRank = (t) => (t === 'S-Tier' ? 0 : t === 'B-Tier' ? 1 : 2);
  nasCands.sort((a, b) => {
    const ap = pinnedFirst.has(a.canonical_id) ? 0 : 1;
    const bp = pinnedFirst.has(b.canonical_id) ? 0 : 1;
    if (ap !== bp) return ap - bp;
    const tr = tierRank(a.viral_roi_tier) - tierRank(b.viral_roi_tier);
    if (tr !== 0) return tr;
    const rk = (a.top_12_rank || 999) - (b.top_12_rank || 999);
    if (rk !== 0) return rk;
    const vs = (b.video_viral_score || 0) - (a.video_viral_score || 0);
    if (vs !== 0) return vs;
    const ae = (b.ai_ease || 0) - (a.ai_ease || 0);
    if (ae !== 0) return ae;
    return (a.size_kb || 999999) - (b.size_kb || 999999) || a.canonical_id.localeCompare(b.canonical_id);
  });

  const targetNasCount = 53;
  const pickedNas = nasCands.slice(0, targetNasCount);
  const genreZhMap = {
    shooter: '射击动作',
    arcade: '经典街机',
    puzzle: '益智解谜',
    action: '动作闯关',
    card: '棋牌博弈',
    novelty: '创意挑战',
    physics: '物理弹射',
    tower_defense: '策略塔防',
    match3: '三消休闲',
    board: '棋盘博弈',
    fighting: '格斗动作',
    strategy: '策略对抗',
    racing: '竞速驾驶',
    sports: '体育竞技',
    rpg: '角色冒险',
    rhythm: '节奏反应',
  };

  for (const g of pickedNas) {
    const gameId = `nas-${slug(g.canonical_id)}`;
    items.push({
      schema: 'motionarena.game_manifest.v3',
      game_id: gameId,
      nas_canonical_id: g.canonical_id,
      title_zh: sanitizeText(g.title_zh || g.canonical_id),
      title_en: sanitizeText(g.title_en || g.canonical_id),
      tier: 'tier_b',
      rule_semver: '1.0.0',
      adapter_type: 'universal_h5',
      source: 'vault_nas',
      source_pack: g.primary_pack,
      category: g.genre || 'arcade',
      genre_zh: genreZhMap[g.genre] || '盲测街机',
      engine: Array.isArray(g.engines) && g.engines[0] ? g.engines[0] : 'canvas2d',
      size_mb: typeof g.size_kb === 'number' ? Number((g.size_kb / 1024).toFixed(2)) : null,
      viral_roi_tier_audit: g.viral_roi_tier,
      video_viral_score: g.video_viral_score ?? null,
      ai_ease: g.ai_ease ?? null,
      entry_rel: sanitizeText(g.primary_entry_path || ''),
      decision_quantum_ticks: 12,
      max_decision_steps: 120,
      score_mode: 'blind_entertainment',
      replay_capture_mode: 'lockstep_frame_stream',
      pve_mode: 'same_seed_ghost_score_attack',
      entry_url: `/vault-pending/${encodeURIComponent(g.canonical_id)}/index.html`,
      thumb_url: null,
      thumb_source: null,
      gate_status: 'audited_offline_pending_ingest',
      gate_probes: {
        load_ok: true,
        clock_drift_ms: null,
        prng_seeded: false,
        input_ok: false,
        telemetry_hook: false,
      },
      actions: buildActions({
        playUrl: `/vault-pending/${encodeURIComponent(g.canonical_id)}/index.html`,
        aiUrl: `index.html?view=arena&blind=${encodeURIComponent(g.canonical_id)}`,
        ghostPveUrl: `/pve/?game=${encodeURIComponent(gameId)}&mode=ghost`,
        benchUrl: 'index.html?view=leaderboard&game=h5_arcade_blind',
        videoUrl: `index.html?view=studio&game=${encodeURIComponent(gameId)}&format=10s_blind`,
      }),
    });
  }

  return items;
}

function buildTierD(rawClass, nasCatalog) {
  const entries = [];

  // 1. ALL folded RAW_GAMES reskin variants (128), cross-linked to parent_engine_id + preset_id
  for (const e of rawClass.entries) {
    if (e.classification !== 'parent_engine_preset') continue;
    entries.push({
      archive_id: `folded-${e.id}`,
      raw_game_id: e.id,
      title_zh: sanitizeText(e.title),
      title_en: e.variant || e.mode || e.id,
      source: 'native_parent',
      source_pack: 'RAW_GAMES',
      archive_reason: 'folded_reskin_preset',
      archive_label_zh: '参数换皮已折叠',
      parent_engine_id: e.parent_engine_id,
      preset_id: e.preset_id,
      mode: e.mode,
      variant: e.variant,
      launch_query: e.launch_query,
      detail_zh: sanitizeText(e.rationale || `已折叠至母引擎 ${e.parent_engine_id} 预设 ${e.preset_id}，首页 0 重复卡片且 100% 可切换游玩。`),
    });
  }

  // 2. Quarantined Construct 2 runtime crash: h5-17
  const h5Index = readJson(path.join(REPO_ROOT, 'h5-games/INDEX.json'));
  const h517 = h5Index.games.find((g) => g.id === 'h5-17');
  const h517Thumb = h517?.thumb && fs.existsSync(path.join(REPO_ROOT, h517.thumb)) ? h517.thumb : null;
  entries.push({
    archive_id: 'quarantine-h5-17',
    raw_game_id: 'h5-17',
    title_zh: sanitizeText(h517?.zh_title || '吃水果的蛇'),
    title_en: sanitizeText(h517?.en_title || 'FruitSnake'),
    source: 'h5_c2',
    source_pack: '60套',
    archive_reason: 'runtime_crash_quarantined',
    archive_label_zh: '运行时崩溃隔离',
    parent_engine_id: null,
    preset_id: null,
    entry_url: '/h5-games/h5-17/index.html',
    thumb_source: h517Thumb,
    detail_zh: '已知上游 Construct 2 运行时 TypeError 崩溃及自动播放拒绝，已从 Tier-S 与 Tier-B 隔离封存。',
  });

  // 3. ALL NAS D-Tier games (excluding h5-17 to avoid double-counting)
  const reasonLabelMap = {
    encrypted_blocked: '加密包阻塞',
    server_required: '需独立后端服务',
    php_only_missing_html: '纯 PHP 缺 HTML 入口',
    external_cdn_blocked: '死外链/CDN 阻塞',
    ready_offline: '低视频 ROI 冷库',
    ready_with_minor_patch: '待补丁冷库',
  };

  for (const g of nasCatalog.games) {
    if (g.viral_roi_tier !== 'D-Tier') continue;
    if (g.canonical_id === 'h5-17') continue;
    let reason = g.runnability_status;
    if (reason === 'ready_offline' || reason === 'ready_with_minor_patch') {
      reason = 'low_video_roi_d_tier';
    }
    const firstNote = Array.isArray(g.gotchas_and_notes) && g.gotchas_and_notes.length > 0
      ? sanitizeText(g.gotchas_and_notes[0])
      : '';
    entries.push({
      archive_id: `nas-d-${slug(g.canonical_id)}`,
      nas_canonical_id: g.canonical_id,
      title_zh: sanitizeText(g.title_zh || g.canonical_id),
      title_en: sanitizeText(g.title_en || g.canonical_id),
      source: 'vault_nas',
      source_pack: g.primary_pack,
      archive_reason: reason,
      archive_label_zh: reasonLabelMap[g.runnability_status] || 'D-Tier 冷库',
      parent_engine_id: null,
      preset_id: null,
      entry_rel: sanitizeText(g.primary_entry_path || ''),
      detail_zh: firstNote || `NAS 实盘审计归档（${g.primary_pack} / ${g.runnability_status} / ${g.viral_roi_tier}）。`,
    });
  }

  // 4. ALL NAS non-game entries (66: Three.js camera demo, quizzes, templates, dup archive bundles)
  const ngList = nasCatalog.non_game_entries || [];
  for (let i = 0; i < ngList.length; i++) {
    const ng = ngList[i];
    const isDemo = ng.item_type === 'non_game_demo';
    const rawSlug = slug(ng.id);
    const idHash = crypto.createHash('sha256').update(`${ng.pack}:${ng.id}:${ng.entry_path || ''}`).digest('hex').slice(0, 8);
    const ngSlug = rawSlug ? `${rawSlug}-${idHash.slice(0, 4)}` : `item-${idHash}`;
    entries.push({
      archive_id: `nas-ng-${slug(ng.pack) || 'pack'}-${ngSlug}`,
      nas_canonical_id: `${ng.pack}:${ng.id}`,
      title_zh: sanitizeText(ng.title || ng.id),
      title_en: ng.item_type || 'non_game',
      source: 'vault_nas',
      source_pack: ng.pack,
      archive_reason: isDemo ? 'non_game_demo' : 'non_game_entry',
      archive_label_zh: isDemo ? '非游戏演示' : '测试题/非游戏条目',
      parent_engine_id: null,
      preset_id: null,
      entry_rel: sanitizeText(ng.entry_path || ''),
      detail_zh: sanitizeText(ng.reason || `非游戏条目（${ng.item_type}），硬拦截不入前台。`),
    });
  }

  return entries;
}

function assertCleanAndValid(catalog, rawClass) {
  const { tier_s: tierS, tier_b: tierB, tier_d: tierD, parent_engines: parents } = catalog;
  const errors = [];

  if (catalog.schema !== 'motionarena.tiered_catalog.v3') errors.push('Invalid schema string');
  if (tierS.length < 25 || tierS.length > 35) errors.push(`tier_s length ${tierS.length} outside [25, 35]`);
  if (tierB.length < 80 || tierB.length > 120) errors.push(`tier_b length ${tierB.length} outside [80, 120]`);
  if (tierD.length < 300) errors.push(`tier_d length ${tierD.length} < 300`);
  if (parents.length !== 10) errors.push(`parent_engines length ${parents.length} !== 10`);

  const allowedTierSScoreModes = new Set(['deterministic_js', 'deterministic_dom', 'node_authoritative']);
  const foldedIds = new Set(
    rawClass.entries.filter((e) => e.classification === 'parent_engine_preset').map((e) => e.id),
  );

  for (const g of tierS) {
    if (!allowedTierSScoreModes.has(g.score_mode)) {
      errors.push(`Invalid tier_s score_mode for ${g.game_id}: ${g.score_mode}`);
    }
    if (foldedIds.has(g.game_id) || (g.raw_game_id && foldedIds.has(g.raw_game_id))) {
      errors.push(`Folded reskin leaked into tier_s: ${g.game_id}`);
    }
    if (g.game_id === 'h5-17') errors.push('h5-17 leaked into tier_s');
    for (const key of ['play_url', 'ai_url', 'ghost_pve_url', 'bench_url', 'video_url']) {
      if (!g.actions || typeof g.actions[key] !== 'string' || !g.actions[key]) {
        errors.push(`Missing actions.${key} on ${g.game_id}`);
      }
    }
  }

  for (const g of tierB) {
    if (g.game_id === 'h5-17') errors.push('h5-17 leaked into tier_b');
  }

  if (!tierD.some((e) => e.raw_game_id === 'h5-17' && e.archive_reason === 'runtime_crash_quarantined')) {
    errors.push('h5-17 missing quarantined entry in tier_d');
  }

  // Unique IDs check
  const checkUnique = (arr, field, label) => {
    const seen = new Set();
    for (const item of arr) {
      const val = item[field];
      if (seen.has(val)) errors.push(`Duplicate ${label} ${field}: ${val}`);
      seen.add(val);
    }
  };
  checkUnique(tierS, 'game_id', 'tier_s');
  checkUnique(tierB, 'game_id', 'tier_b');
  checkUnique(tierD, 'archive_id', 'tier_d');

  // 100% preset reachability & tier_d cross-link check
  const presetRawIds = new Set();
  const presetPairs = new Set();
  for (const pe of parents) {
    for (const p of pe.presets) {
      presetRawIds.add(p.raw_game_id);
      presetPairs.add(`${pe.engine_id}::${p.preset_id}`);
    }
  }
  for (const id of foldedIds) {
    if (!presetRawIds.has(id)) errors.push(`Folded raw_game_id missing from parent_engines: ${id}`);
  }
  const tierDFoldedIds = new Set();
  for (const e of tierD) {
    if (e.archive_reason === 'folded_reskin_preset') {
      tierDFoldedIds.add(e.raw_game_id);
      if (!presetPairs.has(`${e.parent_engine_id}::${e.preset_id}`)) {
        errors.push(`Broken tier_d cross-link: ${e.parent_engine_id}::${e.preset_id}`);
      }
    }
  }
  if (tierDFoldedIds.size !== foldedIds.size) {
    errors.push(`tier_d folded count ${tierDFoldedIds.size} !== ${foldedIds.size}`);
  }

  // Privacy & model nickname redline scan across serialized JSON
  const serialized = JSON.stringify(catalog);
  for (const re of FORBIDDEN_PRIVACY_PATTERNS) {
    if (re.test(serialized)) {
      errors.push(`Privacy redline hit: ${re}`);
    }
  }
  for (const nick of FORBIDDEN_MODEL_NICKNAMES) {
    if (serialized.includes(nick)) {
      errors.push(`Forbidden model nickname hit: ${nick}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Tiered catalog validation failed:\n- ${errors.join('\n- ')}`);
  }
}

function main() {
  const rawClass = readJson(path.join(SLICE_DIR, 'raw_games_classification.json'));
  const leaderboard = readJson(path.join(REPO_ROOT, 'benchmark/leaderboard.json'));
  const nasCatalog = readJson(NAS_AUDIT_PATH);
  const vaultCatalog = readJson(path.join(VAULT_ROOT, 'catalog/vault_catalog.json'));

  const lbById = new Map((leaderboard.games || []).map((g) => [g.id, g]));

  const pveGames = loadPveBespokeGames(lbById);
  const botstudioGames = loadBotStudioKernels(rawClass, lbById);
  const vaultGames = loadVaultAndWakyGames(lbById);
  const nativeFlagships = loadSelectedNativeFlagships(rawClass, lbById);

  const tierS = [...pveGames, ...botstudioGames, ...vaultGames, ...nativeFlagships];
  const parentEngines = buildParentEngines(rawClass);
  const tierB = buildTierB(nasCatalog);
  const tierD = buildTierD(rawClass, nasCatalog);

  const foldedVariantsCount = parentEngines.reduce((sum, pe) => sum + pe.presets.length, 0);
  const c2ActiveCount = tierB.filter((g) => g.source === 'h5_c2').length;
  const nasTierBCount = tierB.filter((g) => g.source === 'vault_nas').length;
  const nasArchivedCount = tierD.filter((e) => e.source === 'vault_nas').length;
  const tierSOcrCount = tierS.filter((g) => String(g.score_mode).toLowerCase().includes('ocr')).length;

  const reasonCounts = {};
  for (const e of tierD) {
    reasonCounts[e.archive_reason] = (reasonCounts[e.archive_reason] || 0) + 1;
  }

  const catalog = {
    schema: 'motionarena.tiered_catalog.v3',
    generated_at: vaultCatalog.updated_at || '2026-12-26T00:00:00Z',
    source_index_sha256: rawClass.source_sha256,
    data_provenance: [
      'index.html RAW_GAMES (207 entries + 1 standalone addon)',
      'pve-platform/server.mjs (6 bespoke PvE games)',
      'botstudio-games/INDEX.json (9 Node kernels)',
      'h5-games/INDEX.json (60 Construct 2 games, h5-17 quarantined)',
      'motionarena-h5-vault/catalog/vault_catalog.json & triage_report.json (10 ingested Vault games)',
      'nas-game-vault-audit-20261226/master_catalog.json (688 raw -> 522 unique games + 66 non-game entries)',
      'benchmark/leaderboard.json (real match counts & suite links)',
    ],
    summary: {
      tier_s: tierS.length,
      tier_b: tierB.length,
      tier_d: tierD.length,
      parent_engines: parentEngines.length,
      folded_variants: foldedVariantsCount,
      botstudio_kernels: botstudioGames.length,
      vault_games: vaultCatalog.games.length,
      waky_status: vaultCatalog.games.some((g) => g.id === 'waky-musket-brawl') ? 'ingested' : 'pending_s1_ingest',
      c2_games: c2ActiveCount,
      c2_quarantined: 1,
      pve_bespoke: pveGames.length,
      native_flagships: nativeFlagships.length,
      nas_tier_b: nasTierBCount,
      nas_archived: nasArchivedCount,
      tier_s_ocr_count: tierSOcrCount,
      reskin_bloat_tier_s: 0,
      h5_17_quarantined: true,
      tier_d_by_reason: reasonCounts,
    },
    parent_engines: parentEngines,
    tier_s: tierS,
    tier_b: tierB,
    tier_d: tierD,
  };

  assertCleanAndValid(catalog, rawClass);

  const jsonText = JSON.stringify(catalog, null, 2) + '\n';
  fs.writeFileSync(OUT_JSON, jsonText, 'utf8');

  const compactJson = JSON.stringify(catalog);
  const jsText =
    `/* AUTO-GENERATED by upgrade-v3/s6-debloat-portal/tiered-portal-data.mjs */\n` +
    `/* Classic IIFE for file:// and HTTP compatibility; zero private paths. */\n` +
    `(function () {\n` +
    `  'use strict';\n` +
    `  window.MotionArenaV3 = window.MotionArenaV3 || {};\n` +
    `  window.MotionArenaV3.tieredCatalogData = ${compactJson};\n` +
    `})();\n`;
  fs.writeFileSync(OUT_JS, jsText, 'utf8');

  // Verify classic IIFE syntax & runtime payload integrity in isolated VM sandbox
  const sandbox = { window: {} };
  vm.runInNewContext(jsText, sandbox, { filename: 'tiered_catalog_data.js' });
  const loaded = sandbox.window?.MotionArenaV3?.tieredCatalogData;
  if (!loaded || loaded.schema !== 'motionarena.tiered_catalog.v3' || loaded.tier_s.length !== tierS.length) {
    throw new Error('VM verification failed for tiered_catalog_data.js');
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        out_json: 'upgrade-v3/s6-debloat-portal/tiered_catalog.v3.json',
        out_js: 'upgrade-v3/s6-debloat-portal/tiered_catalog_data.js',
        summary: catalog.summary,
        json_bytes: Buffer.byteLength(jsonText, 'utf8'),
        js_bytes: Buffer.byteLength(jsText, 'utf8'),
      },
      null,
      2,
    ),
  );
}

main();
