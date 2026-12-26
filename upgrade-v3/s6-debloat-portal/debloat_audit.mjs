#!/usr/bin/env node
/**
 * MotionArena M0-M4 Slice s6-debloat-portal
 * Deterministic, read-only audit generator (Node ESM stdlib only).
 *
 * Reads:
 *   - ../../index.html (STRICTLY READ-ONLY)
 *   - ../../botstudio-games/INDEX.json (STRICTLY READ-ONLY)
 *   - ../../js/xmas-white-elephant.js (STRICTLY READ-ONLY metadata check)
 *
 * Emits (inside upgrade-v3/s6-debloat-portal/):
 *   - index_pageerror_patch.json
 *   - raw_games_classification.json
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const INDEX_HTML_PATH = path.join(REPO_ROOT, 'index.html');
const BOTSTUDIO_INDEX_PATH = path.join(REPO_ROOT, 'botstudio-games', 'INDEX.json');
const XMAS_ADDON_PATH = path.join(REPO_ROOT, 'js', 'xmas-white-elephant.js');

const OUT_PATCH_PATH = path.join(__dirname, 'index_pageerror_patch.json');
const OUT_CLASS_PATH = path.join(__dirname, 'raw_games_classification.json');

const EXPECTED_BOTSTUDIO_KERNELS = {
  caravan: 'botstudio-games/caravan/engine.cjs',
  rails: 'botstudio-games/rails/engine.cjs',
  tycoon: 'botstudio-games/tycoon/engine.cjs',
  'lantern-watch': 'botstudio-games/lantern-watch/engine.cjs',
  mahjong: 'botstudio-games/shared-card-engine.cjs',
  'sealed-bid': 'botstudio-games/sealed-bid/engine.cjs',
  zuma: 'botstudio-games/zuma/adapter.cjs',
  doudizhu: 'botstudio-games/shared-card-engine.cjs',
  'tank-code-as-policy': 'botstudio-games/tank-code-as-policy/botstudio-tank-engine.cjs',
};

const TRUE_UNIQUE_IDS = new Map([
  ['g001', 'Bespoke city-purge horde defense branch (hordeMode: true) with breachable barricade, bosses, and rocket walls'],
  ['g038', 'Bespoke outdoor battle-royale mode (mode: outdoor_br) with rivers, bridges, smoke grenades, and extraction chopper'],
  ['g039', 'Bespoke 360-degree roguelite survivor mode (mode: vampire_survivor) with orbiting orbs and chain lightning'],
  ['g119', 'Bespoke soft-body petri-dish mitosis game (initBacteriaDevour / stepBacteriaDevourTick / drawBacteriaDevourWorld)'],
  ['g120', 'Bespoke Tentacle Wars 1:1 graph-conquest engine (initBacteriaTentacle / stepBacteriaTentacleTick / drawBacteriaTentacleWorld)'],
  ['g124', 'Bespoke Magic Tower 1-10F RPG engine (initMagicTower / stepMagicTowerTick / drawMagicTowerWorld)'],
  ['g127', 'Bespoke Red Alert 2 isometric RTS engine (initRedAlertRts / stepRedAlertTick / drawRedAlertWorld)'],
  ['g129', 'Bespoke Warcraft III melee RTS engine (initWarcraftRts / stepWarcraftTick / drawWarcraftWorld)'],
  ['g131', 'Bespoke Defilade modern cover/trench RTS engine (initDefiladeRts / stepDefiladeTick / drawDefiladeWorld; note secondary recordTrace bug)'],
  ['g207', 'Bespoke Qipashuo 100-seat debate stage engine (initQipashuoDebate / stepQipashuoDebate / drawQipashuoWorld)'],
]);

const PARENT_ENGINE_META = [
  { engine_id: 'tank', title_zh: '装甲坦克竞技场母引擎', title_en: 'Tank Arena Engine', mode: 'tank', representative_game_id: 'g002', category: 'realtime_spatial_rts' },
  { engine_id: 'snake', title_zh: '赛博光轮与贪吃蛇母引擎', title_en: 'Snake & Tron Engine', mode: 'snake', representative_game_id: 'g014', category: 'realtime_spatial_rts' },
  { engine_id: 'race', title_zh: '竞速跨栏与配速母引擎', title_en: 'Track & Gait Racing Engine', mode: 'race', representative_game_id: 'g026', category: 'realtime_spatial_rts' },
  { engine_id: 'survival', title_zh: '生存缩圈与细菌吞噬母引擎', title_en: 'Survival & Petri Engine', mode: 'survival', representative_game_id: 'g040', category: 'game_theory_cooperation' },
  { engine_id: 'war', title_zh: '领土争霸与 RTS 地图母引擎', title_en: 'War, RTS & Territory Engine', mode: 'war', representative_game_id: 'g052', category: 'realtime_spatial_rts' },
  { engine_id: 'board', title_zh: '连珠翻转与魔塔棋盘母引擎', title_en: 'Board & Tower Preset Engine', mode: 'board', representative_game_id: 'g064', category: 'arithmetic_planning' },
  { engine_id: 'gt', title_zh: '量化博弈与拍卖矩阵母引擎', title_en: 'Game Theory & Auction Engine', mode: 'gt', representative_game_id: 'g076', category: 'game_theory_cooperation' },
  { engine_id: 'poker', title_zh: '德州扑克与概率牌局母引擎', title_en: 'Poker & Card Probability Engine', mode: 'poker', representative_game_id: 'g088', category: 'imperfect_info_prob' },
  { engine_id: 'social', title_zh: '狼人杀与阵营推理母引擎', title_en: 'Social Deduction Engine', mode: 'social', representative_game_id: 'g098', category: 'social_tom' },
  { engine_id: 'arcade', title_zh: '经典街机与豆头乱斗母引擎', title_en: 'Arcade & Stickman Engine', mode: 'arcade', representative_game_id: 'g106', category: 'ood_generalization' },
];

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + needle.length;
  }
  return count;
}

function findLineRange(text, needle) {
  const idx = text.indexOf(needle);
  if (idx === -1) return { line_start: -1, line_end: -1 };
  const lineStart = text.slice(0, idx).split('\n').length;
  const lineEnd = lineStart + needle.split('\n').length - 1;
  return { line_start: lineStart, line_end: lineEnd };
}

function extractInlineScripts(html) {
  const scripts = [];
  const regex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  let idx = 0;
  while ((m = regex.exec(html)) !== null) {
    idx += 1;
    const attrs = m[1] || '';
    const body = m[2] || '';
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const typeMatch = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i);
    const scriptType = typeMatch ? typeMatch[1].toLowerCase() : 'text/javascript';
    if (scriptType === 'application/json' || scriptType === 'application/ld+json') continue;
    scripts.push({ index: idx, body });
  }
  return scripts;
}

function deriveVariantKey(engine, cfg, rawId) {
  if (cfg && typeof cfg === 'object') {
    if (cfg.preset) return String(cfg.preset);
    if (cfg.ra2Map) return `ra2_${cfg.ra2Map}`;
    if (cfg.wc3Map) return `wc3_${cfg.wc3Map}`;
    if (cfg.mode) return String(cfg.mode);
    if (cfg.variant) return String(cfg.variant);
    if (cfg.sub) return `${cfg.sub}_${cfg.size || 'std'}${cfg.gravity ? '_grav' : ''}${cfg.win ? `_w${cfg.win}` : ''}${cfg.blockers ? `_b${cfg.blockers}` : ''}`;
    if (cfg.map) return `${cfg.map}${cfg.ricochet ? '_ricochet' : ''}${cfg.hordeMode ? '_horde' : ''}${cfg.fastBuff ? '_buff' : ''}`;
    if (cfg.theme) return `${cfg.theme}${cfg.tpl ? `_${cfg.tpl}` : ''}`;
  }
  return `${engine}_${rawId}`;
}

function buildLaunchQuery(engine, cfg, rawId, variantKey) {
  const params = new URLSearchParams();
  params.set('engine', engine);
  params.set('mode', (cfg && cfg.mode) ? String(cfg.mode) : engine);
  params.set('variant', `${variantKey}__${rawId}`);
  params.set('game', rawId);
  return `?${params.toString()}`;
}

function buildPatchSpec(indexHtml, indexSha) {
  const rawPatches = [
    {
      id: 'draw-arena-h5-early-return',
      target: "      else if (eng === 'gt') drawGTWorld(size);\n      else drawArcadeWorld(size);",
      replacement: "      else if (eng === 'gt') drawGTWorld(size);\n      else if (eng === 'h5') { ctx.restore(); return; }\n      else drawArcadeWorld(size);",
      rationale: "Prevents all 60 external iframe H5 games (engine === 'h5') from falling through drawArena() into drawArcadeWorld(), where state.world.grid is undefined and triggers TypeError: Cannot read properties of undefined (reading '0') on every animation frame and ResizeObserver callback.",
    },
    {
      id: 'draw-arcade-world-grid-guard',
      target: "    function drawArcadeWorld(size) {\n      const cell = size / GRID_SIZE, { grid: g, coins, hazards, bombs, blasts, cfg } = state.world, now = performance.now();",
      replacement: "    function drawArcadeWorld(size) {\n      if (!state.world || !Array.isArray(state.world.grid) || !state.world.grid.length) return;\n      const cell = size / GRID_SIZE, { grid: g, coins, hazards, bombs, blasts, cfg } = state.world, now = performance.now();",
      rationale: "Defensive guard inside drawArcadeWorld() so direct calls with an uninitialized or grid-less state.world never throw TypeError: Cannot read properties of undefined (reading '0') when indexing g[r][c] at lines 20784, 20802, or 20809.",
    },
    {
      id: 'draw-tank-world-grid-guard',
      target: "    function drawTankWorld(size) {\n      const cell = size / GRID_SIZE, w = state.world, g = w.grid, cfg = w.cfg || {}, now = performance.now();",
      replacement: "    function drawTankWorld(size) {\n      if (!state.world || !Array.isArray(state.world.grid) || !state.world.grid.length) return;\n      const cell = size / GRID_SIZE, w = state.world, g = w.grid, cfg = w.cfg || {}, now = performance.now();",
      rationale: "Defensive guard inside drawTankWorld() preventing the same TypeError: Cannot read properties of undefined (reading '0') at line 19472 when g[r][c] is read on an uninitialized or grid-less state.world.",
    },
  ];

  let patchedHtml = indexHtml;
  const patches = rawPatches.map((p) => {
    const matchCount = countOccurrences(indexHtml, p.target);
    if (matchCount !== 1) {
      throw new Error(`Patch ${p.id} target matched ${matchCount} times in index.html (expected 1)`);
    }
    const range = findLineRange(indexHtml, p.target);
    patchedHtml = patchedHtml.replace(p.target, () => p.replacement);
    return {
      id: p.id,
      line_start: range.line_start,
      line_end: range.line_end,
      match_count: matchCount,
      target: p.target,
      replacement: p.replacement,
      rationale: p.rationale,
    };
  });

  const scripts = extractInlineScripts(patchedHtml);
  const syntaxChecks = scripts.map((s) => {
    new vm.Script(s.body, { filename: `patched-index-script-${s.index}.js` });
    return { script_index: s.index, compiled_ok: true };
  });

  const primary = patches[0];
  return {
    schema: 'motionarena.surgical_patch.v1',
    target_file: 'index.html',
    target_sha256: indexSha,
    error_message: "TypeError: Cannot read properties of undefined (reading '0')",
    reproduction_trigger: "Plain initial load renders default game g129 (warcraft_rts) with 0 pageerrors; clicking the H5 worldRibbon pill (button[data-eng=\"h5\"]) or selecting any of the 60 H5 external games (g147..g206 / h5-01..h5-60) immediately throws TypeError: Cannot read properties of undefined (reading '0') on every requestAnimationFrame tick and ResizeObserver callback. Calling drawTankWorld() with a grid-less state.world also throws the identical error at line 19472.",
    root_cause: "drawArena() (index.html:19221-19230) lacks an `else if (eng === 'h5')` branch, so all 60 external iframe H5 games (whose initH5External() creates state.world without a `grid` field) fall through to `drawArcadeWorld(size)`. Inside drawArcadeWorld() (lines 20761-20810), `g = state.world.grid` is `undefined`, and `g[r][c]` immediately throws TypeError: Cannot read properties of undefined (reading '0') at line 20802 (beanToonStyle stick_dojo/default branch), line 20784 (stick_screen), or line 20809 (non-beanToonStyle). drawTankWorld() (line 19472) shares the same missing `state.world.grid` guard.",
    line_start: primary.line_start,
    line_end: primary.line_end,
    stack_sites: [
      { function: 'drawArena', line: 19230, column: 12, detail: "Missing `else if (eng === 'h5')` falls through to drawArcadeWorld(size)" },
      { function: 'drawArcadeWorld', line: 20802, column: 16, detail: "Unchecked `g[r][c]` access with `g === undefined` during H5 game rendering" },
      { function: 'drawTankWorld', line: 19472, column: 21, detail: "Unchecked `g[r][c]` access if invoked on grid-less state.world" },
      { function: 'frame', line: 27369, column: 16, detail: "rAF caller invoking drawArena() continuously while H5 game is active" },
    ],
    patches,
    verification: {
      in_memory_apply_ok: true,
      inline_scripts_checked: syntaxChecks.length,
      inline_scripts_all_valid: syntaxChecks.every((x) => x.compiled_ok),
      disk_index_modified: false,
      note: 'Verified statically via Node vm.Script syntax compilation in-memory; Playwright route-interception before/after verification is recorded by QA harness.',
    },
    secondary_diagnostics: [
      {
        id: 'sec-kuhn-poker-second-card-undefined',
        severity: 'high',
        location: 'index.html:20212,20253',
        error_message: "TypeError: Cannot read properties of undefined (reading 'includes')",
        detail: "g089 (Kuhn Poker) deals 1 card per player; drawPokerWorld() unconditionally calls drawCardFace() with index [1], passing undefined into label.includes('♥').",
      },
      {
        id: 'sec-defilade-recordtrace-undefined',
        severity: 'high',
        location: 'index.html:17201',
        error_message: 'ReferenceError: recordTrace is not defined',
        detail: 'g131 and g132 (defilade_rts) call recordTrace(...) instead of pushTrace(...) inside stepDefiladeTick().',
      },
      {
        id: 'sec-chart-cdn-offline-unguarded',
        severity: 'medium',
        location: 'index.html:22790',
        error_message: 'ReferenceError: Chart is not defined',
        detail: 'renderMatrixView() calls `new Chart(...)` without checking `typeof Chart === "function"`, failing whenever external Chart.js CDN is blocked or offline (also breaks executeTick() on match completion and #btnRunAllGamesBatch).',
      },
      {
        id: 'sec-step-social-uninitialized-world',
        severity: 'low',
        location: 'index.html:4267',
        error_message: "TypeError: Cannot read properties of undefined (reading '1')",
        detail: 'stepSocial() accesses w.suspicion[q.id] without verifying state.world belongs to social engine when called manually out of lifecycle.',
      },
      {
        id: 'sec-draw-world-unguarded-iterables',
        severity: 'low',
        location: 'index.html:20363,20438,20632,20745',
        error_message: 'TypeError: rocks/muds/w.items is not iterable; reading flat',
        detail: 'drawSnakeWorld, drawRaceWorld, drawSurvivalWorld, and drawGTWorld lack defensive state.world guards when called directly without resetMatch().',
      },
      {
        id: 'sec-static-vault-catalog-404',
        severity: 'info',
        location: 'js/nas-vault-games.js',
        error_message: 'HTTP 404 /api/h5-vault/catalog.json',
        detail: 'Expected on plain static file servers lacking the :8788 proxy route; handled gracefully without throwing pageerror.',
      },
    ],
  };
}

function classifyRawGames(indexHtml, indexSha) {
  const match = indexHtml.match(/const\s+RAW_GAMES\s*=\s*(\[[\s\S]*?\n\s*\]);/);
  if (!match) throw new Error('Could not locate const RAW_GAMES = [...] in index.html');
  const rawRows = vm.runInNewContext(`(${match[1]})`, {}, { timeout: 2000 });
  if (!Array.isArray(rawRows)) throw new Error('RAW_GAMES did not evaluate to an array');

  const botstudioIndex = JSON.parse(fs.readFileSync(BOTSTUDIO_INDEX_PATH, 'utf8'));
  const botstudioMetaById = new Map((botstudioIndex.games || []).map((g) => [g.id, g]));

  // Verify all 9 expected kernels exist on disk.
  const botstudioKernelList = Object.entries(EXPECTED_BOTSTUDIO_KERNELS).map(([kernelId, relPath]) => {
    const absPath = path.join(REPO_ROOT, relPath);
    const gameJsonRel = `botstudio-games/${kernelId}/game.json`;
    const gameJsonAbs = path.join(REPO_ROOT, gameJsonRel);
    const meta = botstudioMetaById.get(kernelId) || {};
    return {
      kernel_id: kernelId,
      engine_file: relPath,
      engine_exists: fs.existsSync(absPath),
      game_json: fs.existsSync(gameJsonAbs) ? gameJsonRel : null,
      name_zh: meta.name || kernelId,
      name_en: meta.nameEn || kernelId,
    };
  });
  for (const k of botstudioKernelList) {
    if (!k.engine_exists) throw new Error(`Missing BotStudio kernel on disk: ${k.engine_file}`);
  }

  // Inspect standalone holiday/Christmas addon honestly.
  const standaloneAddons = [];
  if (fs.existsSync(XMAS_ADDON_PATH)) {
    const xmasSrc = fs.readFileSync(XMAS_ADDON_PATH, 'utf8');
    const modeMatch = xmasSrc.match(/const\s+XMAS_MODE\s*=\s*'([^']+)'/);
    const titleMatch = xmasSrc.match(/title:\s*'([^']*圣诞[^']*)'/);
    standaloneAddons.push({
      runtime_id: `g${String(rawRows.length + 1).padStart(3, '0')}`,
      source_file: 'js/xmas-white-elephant.js',
      engine: 'social',
      mode: modeMatch ? modeMatch[1] : 'xmas_white_elephant',
      title: titleMatch ? titleMatch[1] : '🎄 圣诞偷礼盲盒大战',
      classification: 'true_unique_addon',
      in_raw_games: false,
      note: 'Registered at runtime via defer addon script appending 1 entry to NATIVE_GAMES.',
    });
  }

  const parentEngineMap = new Map(
    PARENT_ENGINE_META.map((m) => [
      m.engine_id,
      {
        ...m,
        preset_count: 0,
        presets: [],
      },
    ])
  );

  const entries = rawRows.map(([engine, title, subtitle, cfg], idx) => {
    const num = String(idx + 1).padStart(3, '0');
    const rawId = `g${num}`;
    const safeCfg = cfg && typeof cfg === 'object' ? JSON.parse(JSON.stringify(cfg)) : {};
    const mode = safeCfg.mode ? String(safeCfg.mode) : engine;
    const variantKey = deriveVariantKey(engine, safeCfg, rawId);
    const launchQuery = buildLaunchQuery(engine, safeCfg, rawId, variantKey);

    let classification;
    let botstudioKernelId = null;
    let botstudioKernelFile = null;
    let parentEngineId = null;
    let presetId = null;
    let rationale = '';
    let tierHint = 'tier_d';
    let quarantined = false;

    if (engine === 'h5') {
      classification = 'h5_external_arcade';
      const h5Id = String(safeCfg.h5Id || `h5-${safeCfg.h5Num || idx}`);
      quarantined = h5Id === 'h5-17';
      tierHint = quarantined ? 'tier_d' : 'tier_b';
      rationale = quarantined
        ? 'External Construct 2 H5 game h5-17 quarantined due to known runtime crash/autoplay failure.'
        : 'External Construct 2 H5 iframe game routed to Tier-B Blind Arcade pool (not a native Canvas reskin).';
    } else if (safeCfg.botstudioGameId && EXPECTED_BOTSTUDIO_KERNELS[safeCfg.botstudioGameId]) {
      classification = 'botstudio_kernel_replaced';
      botstudioKernelId = safeCfg.botstudioGameId;
      botstudioKernelFile = EXPECTED_BOTSTUDIO_KERNELS[botstudioKernelId];
      tierHint = 'tier_s';
      rationale = `Replaced by authoritative BotStudio Node kernel (${botstudioKernelFile}).`;
    } else if (rawId === 'g093' && safeCfg.variant === 'doudizhu') {
      classification = 'botstudio_kernel_replaced';
      botstudioKernelId = 'doudizhu';
      botstudioKernelFile = EXPECTED_BOTSTUDIO_KERNELS.doudizhu;
      tierHint = 'tier_s';
      rationale = 'Replaced by authoritative BotStudio Node Doudizhu kernel (botstudio-games/shared-card-engine.cjs + doudizhu/game.json).';
    } else if (TRUE_UNIQUE_IDS.has(rawId)) {
      classification = 'true_unique';
      tierHint = 'tier_s';
      rationale = TRUE_UNIQUE_IDS.get(rawId);
    } else {
      classification = 'parent_engine_preset';
      parentEngineId = engine;
      presetId = `${engine}__${rawId}`;
      tierHint = 'tier_d_preset';
      rationale = `Parameter/map/theme variant folded under parent engine "${engine}" with full original config preserved.`;

      const pe = parentEngineMap.get(engine);
      if (!pe) {
        throw new Error(`Unexpected non-h5 engine family "${engine}" for ${rawId}`);
      }
      pe.presets.push({
        preset_id: presetId,
        raw_game_id: rawId,
        id: rawId,
        title,
        subtitle,
        engine_id: engine,
        mode,
        variant: variantKey,
        cfg: safeCfg,
        launch_query: launchQuery,
        category: pe.category,
      });
    }

    return {
      id: rawId,
      raw_game_id: rawId,
      index: idx,
      engine,
      title,
      subtitle,
      mode,
      variant: variantKey,
      cfg: safeCfg,
      launch_query: launchQuery,
      classification,
      tier_hint: tierHint,
      parent_engine_id: parentEngineId,
      preset_id: presetId,
      botstudio_kernel_id: botstudioKernelId,
      botstudio_kernel_file: botstudioKernelFile,
      quarantined,
      rationale,
    };
  });

  const parentEngines = [...parentEngineMap.values()].map((pe) => ({
    engine_id: pe.engine_id,
    title_zh: pe.title_zh,
    title_en: pe.title_en,
    mode: pe.mode,
    representative_game_id: pe.representative_game_id,
    preset_count: pe.presets.length,
    presets: pe.presets,
  }));

  if (parentEngines.length !== 10) {
    throw new Error(`Expected exactly 10 parent engines, got ${parentEngines.length}`);
  }
  for (const pe of parentEngines) {
    if (pe.preset_count === 0) {
      throw new Error(`Parent engine ${pe.engine_id} has 0 folded presets`);
    }
  }

  const countBy = (fn) => entries.filter(fn).length;
  const trueUniqueCount = countBy((e) => e.classification === 'true_unique');
  const botstudioCount = countBy((e) => e.classification === 'botstudio_kernel_replaced');
  const foldedPresetCount = countBy((e) => e.classification === 'parent_engine_preset');
  const h5Count = countBy((e) => e.classification === 'h5_external_arcade');

  if (botstudioCount !== 9) {
    throw new Error(`Expected exactly 9 botstudio_kernel_replaced entries, got ${botstudioCount}`);
  }
  if (trueUniqueCount + botstudioCount + foldedPresetCount + h5Count !== entries.length) {
    throw new Error('Classification partition sum mismatch');
  }

  return {
    schema: 'motionarena.raw_games_classification.v1',
    source_file: 'index.html',
    source_sha256: indexSha,
    counts: {
      raw_games_total: entries.length,
      non_h5_total: entries.length - h5Count,
      h5_external_total: h5Count,
      h5_quarantined: countBy((e) => e.quarantined),
      standalone_addons_total: standaloneAddons.length,
      native_games_runtime_total: entries.length + standaloneAddons.length,
      true_unique: trueUniqueCount,
      botstudio_kernel_replaced: botstudioCount,
      parent_engine_preset: foldedPresetCount,
      non_h5_folded_or_kernel_replaced: foldedPresetCount + botstudioCount,
      h5_external_arcade: h5Count,
      parent_engines_count: parentEngines.length,
    },
    accounting_note: 'index.html RAW_GAMES contains 207 entries total: 147 non-H5 native entries across 10 engine families (10 true_unique + 9 botstudio_kernel_replaced + 128 parent_engine_preset = 147; note 128 + 9 = 137 non-unique native slots) plus 60 external Construct 2 H5 entries (h5-01..h5-60, of which h5-17 is quarantined). At runtime, js/xmas-white-elephant.js appends 1 standalone addon (g208, xmas_white_elephant) for 208 NATIVE_GAMES total.',
    botstudio_kernels: botstudioKernelList,
    standalone_addons: standaloneAddons,
    parent_engines: parentEngines,
    entries,
  };
}

function assertNoPrivatePaths(jsonText, label) {
  const forbidden = ['/Users/', '/Volumes/', 'harzva', 'acct-primary'];
  for (const token of forbidden) {
    if (jsonText.includes(token)) {
      throw new Error(`Privacy check failed in ${label}: found forbidden token "${token}"`);
    }
  }
}

function main() {
  const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const indexSha = sha256Hex(indexHtml);

  const patchSpec = buildPatchSpec(indexHtml, indexSha);
  const classification = classifyRawGames(indexHtml, indexSha);

  const patchText = `${JSON.stringify(patchSpec, null, 2)}\n`;
  const classText = `${JSON.stringify(classification, null, 2)}\n`;

  assertNoPrivatePaths(patchText, 'index_pageerror_patch.json');
  assertNoPrivatePaths(classText, 'raw_games_classification.json');

  fs.writeFileSync(OUT_PATCH_PATH, patchText, 'utf8');
  fs.writeFileSync(OUT_CLASS_PATH, classText, 'utf8');

  console.log(JSON.stringify({
    ok: true,
    target_sha256: indexSha,
    patches: patchSpec.patches.map((p) => ({ id: p.id, line_start: p.line_start, line_end: p.line_end, match_count: p.match_count })),
    inline_scripts_checked: patchSpec.verification.inline_scripts_checked,
    counts: classification.counts,
    parent_engine_presets: classification.parent_engines.map((p) => ({ engine_id: p.engine_id, preset_count: p.preset_count })),
  }, null, 2));
}

main();
