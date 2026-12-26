#!/usr/bin/env node
/**
 * MotionArena v2.0 Zero-Dependency SSOT Bundle & Lazy Replay Shard Builder.
 *
 * Reads:
 *   - benchmark/leaderboard.json
 *   - data/iq_health.json
 *   - schemas/ssot.contract.v1.json
 *   - benchmark/benchmark_suite.v1.json
 *
 * Emits:
 *   - js/ssot-bundle.js              (classic non-module, file://-compatible, < 256,000 bytes, frozen window.MA_SSOT & window.MA_IQ)
 *   - data/replays/<match_uid>.js    (lazy JSONP shard: window.__onArenaReplay("<match_uid>", <json>);)
 *
 * Enforces fail-closed gates:
 *   - Required contract keys present in window.MA_SSOT and window.MA_IQ
 *   - Privacy redaction patterns (/Users/, /Volumes/, harzva, acct-primary, sk-, AIza, Bearer ) absent in bundle AND every shard
 *   - Forbidden model nicknames absent in bundle AND every shard (respecting (?<!Claude )Opus 5\.5)
 *   - Strict bundle byte limit (< 256,000 UTF-8 bytes)
 *   - Unique valid 16-hex match_uid per shard; prunes stale .js files in data/replays/
 *   - Byte-identical deterministic output (canonical key sort, zero wall-clock timestamps)
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..');

const MANDATORY_PRIVACY_PATTERNS = [
  '/Users/',
  '/Volumes/',
  'harzva',
  'acct-primary',
  'sk-',
  'AIza',
  'Bearer ',
];

const VALID_IQ_STATUSES = new Set([
  'HEALTHY',
  'VERSION_SHIFT',
  'INFRA_OR_WATCH',
  'CONFIRMED_DEGRADED',
]);

const DEFAULT_MAX_BYTES = 256000;
const MATCH_UID_RE = /^[0-9a-f]{16}$/;
const MAX_GHOST_TICKER_FRAMES = 16;

function parseArgs(argv) {
  const opts = {
    repoRoot: DEFAULT_REPO_ROOT,
    leaderboard: null,
    iq: null,
    contract: null,
    suite: null,
    outBundle: null,
    outReplays: null,
    maxBytes: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for argument: ${arg}`);
      }
      return argv[++i];
    };
    if (arg === '--repo-root') opts.repoRoot = path.resolve(next());
    else if (arg === '--leaderboard') opts.leaderboard = path.resolve(next());
    else if (arg === '--iq') opts.iq = path.resolve(next());
    else if (arg === '--contract') opts.contract = path.resolve(next());
    else if (arg === '--suite') opts.suite = path.resolve(next());
    else if (arg === '--out-bundle') opts.outBundle = path.resolve(next());
    else if (arg === '--out-replays') opts.outReplays = path.resolve(next());
    else if (arg === '--max-bytes') {
      const val = Number(next());
      if (!Number.isInteger(val) || val <= 0) {
        throw new Error(`Invalid --max-bytes value: ${val}`);
      }
      opts.maxBytes = val;
    } else if (arg === '--help' || arg === '-h') {
      process.stdout.write(
        'Usage: node benchmark/build_ssot_bundle.mjs [--repo-root DIR] [--leaderboard FILE] [--iq FILE] [--contract FILE] [--suite FILE] [--out-bundle FILE] [--out-replays DIR] [--max-bytes N]\n'
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  const r = opts.repoRoot;
  opts.leaderboard = opts.leaderboard || path.join(r, 'benchmark', 'leaderboard.json');
  opts.iq = opts.iq || path.join(r, 'data', 'iq_health.json');
  opts.contract = opts.contract || path.join(r, 'schemas', 'ssot.contract.v1.json');
  opts.suite = opts.suite || path.join(r, 'benchmark', 'benchmark_suite.v1.json');
  opts.outBundle = opts.outBundle || path.join(r, 'js', 'ssot-bundle.js');
  opts.outReplays = opts.outReplays || path.join(r, 'data', 'replays');
  return opts;
}

function readJson(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Required ${label} file not found: ${filePath}`);
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function sha256Hex(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function sortKeysDeep(value) {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new Error(`Non-finite numeric value detected during SSOT serialization: ${value}`);
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  const sorted = {};
  const keys = Object.keys(value).sort();
  for (const k of keys) {
    if (value[k] !== undefined) {
      sorted[k] = sortKeysDeep(value[k]);
    }
  }
  return sorted;
}

function safeJsonStringify(value) {
  return JSON.stringify(sortKeysDeep(value))
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
    .replace(/<\/script/gi, '<\\/script');
}

function deriveFallbackMatchUid(match) {
  const gameId = String(match.game_id || 'unknown');
  const ruleSemver = String(match.rule_semver || '1.0.0');
  const topology = String(match.topology || 'ffa_k');
  const participants = Array.isArray(match.participants)
    ? match.participants
        .map((p) => (typeof p === 'string' ? p : String(p.model_id || p.actor || '')))
        .filter(Boolean)
        .sort()
        .join(',')
    : '';
  const seedBase = String(match.seed ?? match.init_hash ?? match.timestamp ?? match.match_id ?? '');
  const subgame = String(match.subgame ?? match.match_id ?? match.arena_mode_id ?? '');
  const seed = subgame ? `${seedBase}#${subgame}` : seedBase;
  const turns = Array.isArray(match.replay_timeline)
    ? match.replay_timeline.length
    : Number(match.total_turns || 0);
  const canonical = `${gameId}|${ruleSemver}|${topology}|${participants}|${seed}|${turns}`;
  return sha256Hex(canonical).slice(0, 16);
}

function resolveParticipantModelId(p) {
  if (typeof p === 'string') return p;
  return String(p.model_id || p.actor || p.name || '');
}

function compactParticipant(p) {
  const out = {
    model_id: resolveParticipantModelId(p),
  };
  if (p.rank !== undefined) out.rank = p.rank;
  const score =
    p.normalized_score !== undefined
      ? p.normalized_score
      : p.score !== undefined
        ? p.score
        : p.raw_score;
  if (score !== undefined) {
    out.score = score;
  } else if (p.raw_score !== undefined) {
    out.raw_score = p.raw_score;
  }
  if (p.team !== undefined && p.team !== null && p.team !== '') out.team = p.team;
  if (p.faction !== undefined && p.faction !== null && p.faction !== '') out.faction = p.faction;
  if (p.invalid_infra_count) out.invalid_infra_count = p.invalid_infra_count;
  if (p.invalid_action_count) out.invalid_action_count = p.invalid_action_count;
  if (p.violation_count) out.violation_count = p.violation_count;
  return out;
}

function compactGameScoresMap(rawMap, opts) {
  const games = {};
  for (const gid of Object.keys(rawMap).sort()) {
    const g = rawMap[gid];
    if (!g) continue;
    if (opts.dropEmptyGames && !g.has_data && !(g.match_count > 0)) {
      continue;
    }
    const score = g.score ?? 0;
    const entry = {
      score,
      match_count: g.match_count ?? 0,
      wins: g.wins ?? 0,
      has_data: Boolean(g.has_data),
    };
    if (g.avg_score !== undefined && g.avg_score !== score) entry.avg_score = g.avg_score;
    if (g.best_score !== undefined && g.best_score !== score) entry.best_score = g.best_score;
    if (g.best_rank !== undefined) entry.best_rank = g.best_rank;
    if (g.avg_rank !== undefined) entry.avg_rank = g.avg_rank;
    if (opts.keepMatchIds && Array.isArray(g.match_ids) && g.match_ids.length > 0) {
      entry.match_ids = g.match_ids.slice().sort();
    }
    if (g.hollow_point !== undefined) entry.hollow_point = Boolean(g.hollow_point);
    if (g.rule_semver !== undefined) entry.rule_semver = g.rule_semver;
    if (g.topology !== undefined) entry.topology = g.topology;
    games[gid] = entry;
  }
  return games;
}

function compactLeaderboardRow(row, opts = { keepMatchIds: true, dropEmptyGames: true }) {
  const out = { ...row };
  if (row.dimension_scores && typeof row.dimension_scores === 'object') {
    const dims = {};
    for (const dimId of Object.keys(row.dimension_scores).sort()) {
      const d = row.dimension_scores[dimId] || {};
      dims[dimId] = {
        score: d.score ?? 0,
        match_count: d.match_count ?? 0,
        games_played: d.games_played ?? 0,
        total_games: d.total_games ?? 0,
        has_data: Boolean(d.has_data),
      };
    }
    out.dimension_scores = dims;
  }
  if (row.game_scores && typeof row.game_scores === 'object') {
    out.game_scores = compactGameScoresMap(row.game_scores, opts);
  }
  if (row.extension_game_scores && typeof row.extension_game_scores === 'object') {
    out.extension_game_scores = compactGameScoresMap(row.extension_game_scores, opts);
  }
  return out;
}

function compactGameMeta(g) {
  const out = {
    id: g.id,
    name_zh: g.name_zh,
    name_en: g.name_en,
    dimension: g.dimension,
    source: g.source,
    arena_mode_id: g.arena_mode_id,
    arena_game_id: g.arena_game_id,
    arena_native_playable: Boolean(g.arena_native_playable),
    clock_mode: g.clock_mode,
    topology: g.topology || 'ffa_k',
    rule_semver: g.rule_semver || '1.0.0',
    has_live_data: Boolean(g.has_live_data),
    match_count: g.match_count ?? 0,
    models_evaluated: g.models_evaluated ?? 0,
  };
  if (g.weight !== undefined) out.weight = g.weight;
  if (g.dimension_name_zh !== undefined) out.dimension_name_zh = g.dimension_name_zh;
  if (g.hollow_point !== undefined) out.hollow_point = Boolean(g.hollow_point);
  if (g.headless_verifiable !== undefined) out.headless_verifiable = Boolean(g.headless_verifiable);
  if (g.status !== undefined) out.status = g.status;
  return out;
}

function buildCompactIq(iq) {
  const out = {};
  for (const key of Object.keys(iq).sort()) {
    out[key] = iq[key];
  }
  return out;
}

function selectMaxTimestamp(lb, iq, matches) {
  const candidates = [];
  if (typeof lb.generated_at === 'string' && lb.generated_at) candidates.push(lb.generated_at);
  if (typeof iq.generated_at === 'string' && iq.generated_at) candidates.push(iq.generated_at);
  for (const m of matches) {
    if (typeof m.timestamp === 'string' && m.timestamp) candidates.push(m.timestamp);
  }
  if (candidates.length === 0) {
    return '1970-01-01T00:00:00Z';
  }
  candidates.sort();
  return candidates[candidates.length - 1];
}

function buildGhostTickerFrames(replayIndex, gamesById) {
  // Deterministically select diverse real matches (preferring distinct games first, then newest).
  const seenGames = new Set();
  const primary = [];
  const secondary = [];
  for (const item of replayIndex) {
    if (!seenGames.has(item.game_id)) {
      seenGames.add(item.game_id);
      primary.push(item);
    } else {
      secondary.push(item);
    }
  }
  const ordered = primary.concat(secondary).slice(0, MAX_GHOST_TICKER_FRAMES);
  return ordered.map((item, idx) => {
    const gMeta = gamesById.get(item.game_id);
    const topActors = (item.participants || [])
      .slice()
      .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999) || String(a.model_id).localeCompare(String(b.model_id)))
      .slice(0, 3)
      .map((p) => p.model_id);
    const headline = String(item.headline_zh || '').slice(0, 56);
    const gameLabel = gMeta ? gMeta.name_zh : item.game_id;
    return {
      frame_id: idx + 1,
      match_uid: item.match_uid,
      game_id: item.game_id,
      game_name_zh: gameLabel,
      rule_semver: item.rule_semver,
      topology: item.topology,
      hollow_point: Boolean(item.hollow_point),
      winner: item.winner || '',
      headline_zh: headline,
      top_actors: topActors,
      total_turns: item.total_turns ?? 0,
      timestamp: item.timestamp || '',
      tick_label_zh: item.winner ? `${gameLabel} · ${item.winner} 胜出` : gameLabel,
    };
  });
}

function collectForbiddenRules(contract, suite) {
  const privacySet = new Set(MANDATORY_PRIVACY_PATTERNS);
  const contractPrivacy =
    contract?.honesty_and_topology_invariants?.privacy_redaction_forbidden_patterns || [];
  for (const p of contractPrivacy) {
    if (typeof p === 'string' && p.length > 0) privacySet.add(p);
  }
  const nickSet = new Set();
  for (const n of contract?.honesty_and_topology_invariants?.forbidden_nicknames || []) {
    if (typeof n === 'string' && n.length > 0) nickSet.add(n);
  }
  for (const n of suite?.forbidden_model_nicknames || []) {
    if (typeof n === 'string' && n.length > 0) nickSet.add(n);
  }
  return {
    privacyPatterns: Array.from(privacySet).sort(),
    forbiddenNicknames: Array.from(nickSet).sort(),
  };
}

function scanTextForLeaks(text, label, rules) {
  const violations = [];
  const normalized = text.replace(/\\\//g, '/');
  for (const pat of rules.privacyPatterns) {
    if (normalized.includes(pat)) {
      const idx = normalized.indexOf(pat);
      const snippet = normalized.slice(Math.max(0, idx - 12), Math.min(normalized.length, idx + pat.length + 16));
      violations.push(`[PRIVACY:${label}] forbidden pattern ${JSON.stringify(pat)} near ${JSON.stringify(snippet)}`);
    }
  }
  for (const nick of rules.forbiddenNicknames) {
    if (nick === 'Opus 5.5') {
      const matches = normalized.match(/(?<!Claude )Opus 5\.5/g);
      if (matches && matches.length > 0) {
        violations.push(`[NICKNAME:${label}] standalone forbidden nickname "Opus 5.5" (${matches.length}x)`);
      }
    } else if (normalized.includes(nick)) {
      violations.push(`[NICKNAME:${label}] forbidden nickname ${JSON.stringify(nick)}`);
    }
  }
  return violations;
}

function validateRequiredKeys(obj, requiredKeys, namespaceName) {
  const missing = [];
  for (const k of requiredKeys) {
    if (!(k in obj) || obj[k] === undefined) {
      missing.push(k);
    }
  }
  if (missing.length > 0) {
    throw new Error(`${namespaceName} missing required contract keys: ${missing.join(', ')}`);
  }
}

function renderBundleScript(maSsot, maIq) {
  const ssotJson = safeJsonStringify(maSsot);
  const iqJson = safeJsonStringify(maIq);
  return [
    '/* Auto-generated by benchmark/build_ssot_bundle.mjs — DO NOT EDIT MANUALLY. */',
    '(function(r){',
    '"use strict";',
    'function f(o){if(o===null||typeof o!=="object"||Object.isFrozen(o))return o;Object.freeze(o);var k=Object.getOwnPropertyNames(o);for(var i=0;i<k.length;i++){var v=o[k[i]];if(v!==null&&typeof v==="object")f(v);}return o;}',
    `r.MA_SSOT=f(${ssotJson});`,
    `r.MA_IQ=f(${iqJson});`,
    '})(typeof window!=="undefined"?window:globalThis);',
    '',
  ].join('\n');
}

function buildSectionByteBreakdown(maSsot, maIq) {
  const out = {};
  for (const key of Object.keys(maSsot).sort()) {
    out[`MA_SSOT.${key}`] = Buffer.byteLength(safeJsonStringify(maSsot[key]), 'utf8');
  }
  out['MA_IQ'] = Buffer.byteLength(safeJsonStringify(maIq), 'utf8');
  return out;
}

function buildSsotBundle(opts) {
  const lb = readJson(opts.leaderboard, 'leaderboard');
  const iq = readJson(opts.iq, 'iq_health');
  const contract = readJson(opts.contract, 'ssot.contract.v1');
  const suite = readJson(opts.suite, 'benchmark_suite.v1');

  const maxBytes =
    opts.maxBytes ??
    contract?.global_namespaces?.['window.MA_SSOT']?.max_bytes ??
    DEFAULT_MAX_BYTES;
  const rules = collectForbiddenRules(contract, suite);

  // Validate IQ payload required keys and status enum early.
  const iqRequiredKeys =
    contract?.global_namespaces?.['window.MA_IQ']?.required_keys || [
      'schema_version',
      'generated_at',
      'overall_status',
      'canary_suite_version',
      'models',
      'daily_matrix',
      'alerts',
    ];
  validateRequiredKeys(iq, iqRequiredKeys, 'window.MA_IQ');
  if (!VALID_IQ_STATUSES.has(iq.overall_status)) {
    throw new Error(`Invalid window.MA_IQ.overall_status: ${JSON.stringify(iq.overall_status)}`);
  }

  const rawMatches = Array.isArray(lb.matches) ? lb.matches : [];
  const gamesById = new Map();
  const gamesCompact = (Array.isArray(lb.games) ? lb.games : [])
    .map(compactGameMeta)
    .sort((a, b) => a.id.localeCompare(b.id));
  for (const g of gamesCompact) gamesById.set(g.id, g);

  const extensionGamesCompact = (Array.isArray(lb.extension_games) ? lb.extension_games : [])
    .map(compactGameMeta)
    .sort((a, b) => a.id.localeCompare(b.id));
  for (const g of extensionGamesCompact) gamesById.set(g.id, g);

  // Assign/validate match_uid and prepare replay index + lazy shards.
  const seenUids = new Map();
  const shardPayloads = [];
  const replayIndex = [];

  for (const m of rawMatches) {
    const uid =
      typeof m.match_uid === 'string' && MATCH_UID_RE.test(m.match_uid)
        ? m.match_uid
        : m.match_uid !== undefined
          ? (() => {
              throw new Error(`Invalid match_uid format ${JSON.stringify(m.match_uid)} for match ${m.match_id}`);
            })()
          : deriveFallbackMatchUid(m);

    if (seenUids.has(uid)) {
      throw new Error(
        `Duplicate match_uid collision ${uid} between ${seenUids.get(uid)} and ${m.match_id}`
      );
    }
    seenUids.set(uid, m.match_id);

    const gMeta = gamesById.get(m.game_id);
    const ruleSemver = String(m.rule_semver || gMeta?.rule_semver || '1.0.0');
    const topology = String(m.topology || gMeta?.topology || 'ffa_k');
    const hollowPoint = Boolean(m.hollow_point ?? gMeta?.hollow_point ?? false);
    const timeline = Array.isArray(m.replay_timeline) ? m.replay_timeline : [];
    const participants = Array.isArray(m.participants) ? m.participants : [];
    const hasCot = timeline.some(
      (t) =>
        t &&
        typeof t === 'object' &&
        ((typeof t.inner_os === 'string' && t.inner_os.trim().length > 0) ||
          (typeof t.cot === 'string' && t.cot.trim().length > 0))
    );

    const shardObj = {
      match_uid: uid,
      match_id: m.match_id || uid,
      game_id: m.game_id,
      game_name_zh: m.game_name_zh || gMeta?.name_zh || m.game_id,
      game_name_en: m.game_name_en || gMeta?.name_en || m.game_id,
      dimension: m.dimension || gMeta?.dimension || '',
      dimension_name_zh: m.dimension_name_zh || '',
      arena_mode_id: m.arena_mode_id || gMeta?.arena_mode_id || '',
      arena_game_id: m.arena_game_id || gMeta?.arena_game_id || '',
      rule_semver: ruleSemver,
      topology,
      hollow_point: hollowPoint,
      timestamp: m.timestamp || '',
      seed: m.seed ?? null,
      track: m.track || 'cross-model',
      winner: m.winner || '',
      headline_zh: m.headline_zh || '',
      total_tokens: m.total_tokens ?? 0,
      avg_latency_ms: m.avg_latency_ms ?? 0,
      total_turns: m.total_turns ?? timeline.length,
      participants,
      replay_timeline: timeline,
    };

    const shardContent = `window.__onArenaReplay(${JSON.stringify(uid)}, ${safeJsonStringify(shardObj)});\n`;
    shardPayloads.push({ uid, content: shardContent });

    replayIndex.push({
      match_uid: uid,
      match_id: m.match_id || uid,
      game_id: m.game_id,
      rule_semver: ruleSemver,
      topology,
      hollow_point: hollowPoint,
      track: m.track || 'cross-model',
      timestamp: m.timestamp || '',
      winner: m.winner || '',
      headline_zh: String(m.headline_zh || '').slice(0, 64),
      total_turns: m.total_turns ?? timeline.length,
      has_cot: hasCot,
      participants: participants.map(compactParticipant),
      shard_path: `data/replays/${uid}.js`,
    });
  }

  replayIndex.sort((a, b) => {
    const tCmp = String(b.timestamp || '').localeCompare(String(a.timestamp || ''));
    if (tCmp !== 0) return tCmp;
    const gCmp = String(a.game_id || '').localeCompare(String(b.game_id || ''));
    if (gCmp !== 0) return gCmp;
    return String(a.match_uid).localeCompare(String(b.match_uid));
  });
  shardPayloads.sort((a, b) => a.uid.localeCompare(b.uid));

  const ghostTickerFrames = buildGhostTickerFrames(replayIndex, gamesById);
  const generatedAt = selectMaxTimestamp(lb, iq, rawMatches);

  const rawLbRows = Array.isArray(lb.leaderboard) ? lb.leaderboard : [];
  const ratedModelsCount = rawLbRows.filter((r) => !r.unrated_folded && r.sample_band !== 'UNRATED').length;
  const unratedModelsCount = rawLbRows.length - ratedModelsCount;

  const summary = {
    ...(lb.summary && typeof lb.summary === 'object' ? lb.summary : {}),
    total_replay_shards: shardPayloads.length,
    extension_games_count: extensionGamesCompact.length,
    active_models_count: rawLbRows.length,
    rated_models_count: ratedModelsCount,
    unrated_models_count: unratedModelsCount,
  };

  const freeStackStatus = {
    kv_bindings: 0,
    kv_writes: 0,
    origin_mode: 'static-snapshot',
    tier2_enabled: false,
    budget_usd: 0,
    offline_file_compatible: true,
    worker_polling_req_per_min: 0,
    replay_shard_strategy: 'jsonp-lazy',
  };

  const maIq = buildCompactIq(iq);

  const buildMaSsot = (rowOpts) => {
    const obj = {
      schema_version: contract.version || '2.0.0',
      leaderboard_schema_version: lb.schema_version || '1.0',
      generated_at: generatedAt,
      rule_semver: lb.rule_semver || suite.version || '1.0.0',
      rating_engine: lb.rating_engine || {},
      summary,
      dimensions: Array.isArray(lb.dimensions) ? lb.dimensions : [],
      games: gamesCompact,
      extension_games: extensionGamesCompact,
      default_radar_models: Array.isArray(lb.default_radar_models) ? lb.default_radar_models : [],
      leaderboard: rawLbRows.map((row) => compactLeaderboardRow(row, rowOpts)),
      cross_harness_leaderboard: Array.isArray(lb.cross_harness_leaderboard)
        ? lb.cross_harness_leaderboard
        : [],
      cross_harness_by_model: lb.cross_harness_by_model || {},
      cross_harness_by_paradigm: lb.cross_harness_by_paradigm || {},
      cross_harness_pareto_frontier: Array.isArray(lb.cross_harness_pareto_frontier)
        ? lb.cross_harness_pareto_frontier
        : [],
      pareto_frontier: Array.isArray(lb.pareto_frontier) ? lb.pareto_frontier : [],
      replay_index: replayIndex,
      ghost_ticker_frames: ghostTickerFrames,
      free_stack_status: freeStackStatus,
    };
    return obj;
  };

  // Start with full rich played game_scores (keeping match_ids); drop match_ids only if close to cap.
  let rowOpts = { keepMatchIds: true, dropEmptyGames: true };
  let maSsot = buildMaSsot(rowOpts);
  let bundleContent = renderBundleScript(maSsot, maIq);
  let bundleBytes = Buffer.byteLength(bundleContent, 'utf8');

  if (bundleBytes > 180000) {
    const trimmedOpts = { keepMatchIds: false, dropEmptyGames: true };
    const trimmedSsot = buildMaSsot(trimmedOpts);
    const trimmedContent = renderBundleScript(trimmedSsot, maIq);
    const trimmedBytes = Buffer.byteLength(trimmedContent, 'utf8');
    if (trimmedBytes < bundleBytes) {
      rowOpts = trimmedOpts;
      maSsot = trimmedSsot;
      bundleContent = trimmedContent;
      bundleBytes = trimmedBytes;
    }
  }

  // Validate required contract keys for window.MA_SSOT.
  const ssotRequiredKeys =
    contract?.global_namespaces?.['window.MA_SSOT']?.required_keys || [
      'schema_version',
      'generated_at',
      'rule_semver',
      'summary',
      'dimensions',
      'games',
      'leaderboard',
      'cross_harness_leaderboard',
      'pareto_frontier',
      'replay_index',
      'ghost_ticker_frames',
      'free_stack_status',
    ];
  validateRequiredKeys(maSsot, ssotRequiredKeys, 'window.MA_SSOT');

  // Strict Fail-Closed Size Gate.
  const breakdown = buildSectionByteBreakdown(maSsot, maIq);
  if (bundleBytes >= maxBytes) {
    console.error(
      JSON.stringify(
        {
          error: 'SSOT_BUNDLE_SIZE_EXCEEDED',
          bundle_bytes: bundleBytes,
          max_bytes: maxBytes,
          section_bytes: breakdown,
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  // Fail-Closed Privacy & Nickname Gate across bundle AND every single shard BEFORE writing.
  const allViolations = [];
  allViolations.push(...scanTextForLeaks(bundleContent, 'js/ssot-bundle.js', rules));
  for (const s of shardPayloads) {
    allViolations.push(...scanTextForLeaks(s.content, `data/replays/${s.uid}.js`, rules));
  }
  if (allViolations.length > 0) {
    console.error(
      JSON.stringify(
        {
          error: 'PRIVACY_OR_NICKNAME_LEAK_DETECTED',
          violation_count: allViolations.length,
          violations: allViolations.slice(0, 50),
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  // Write outputs atomically / cleanly only after ALL gates pass.
  fs.mkdirSync(path.dirname(opts.outBundle), { recursive: true });
  fs.writeFileSync(opts.outBundle, bundleContent, 'utf8');

  fs.mkdirSync(opts.outReplays, { recursive: true });
  const keepFiles = new Set(shardPayloads.map((s) => `${s.uid}.js`));
  let prunedShards = 0;
  for (const entry of fs.readdirSync(opts.outReplays)) {
    if (entry.endsWith('.js') && !keepFiles.has(entry)) {
      fs.unlinkSync(path.join(opts.outReplays, entry));
      prunedShards++;
    }
  }
  let totalShardBytes = 0;
  for (const s of shardPayloads) {
    const outPath = path.join(opts.outReplays, `${s.uid}.js`);
    fs.writeFileSync(outPath, s.content, 'utf8');
    totalShardBytes += Buffer.byteLength(s.content, 'utf8');
  }

  const report = {
    status: 'ok',
    bundle_path: opts.outBundle,
    bundle_bytes: bundleBytes,
    max_bytes: maxBytes,
    headroom_bytes: maxBytes - bundleBytes,
    bundle_sha256: sha256Hex(bundleContent),
    kept_game_score_match_ids: rowOpts.keepMatchIds,
    replays_dir: opts.outReplays,
    shard_count: shardPayloads.length,
    pruned_shards: prunedShards,
    total_shard_bytes: totalShardBytes,
    replay_index_count: replayIndex.length,
    ghost_ticker_count: ghostTickerFrames.length,
    iq_overall_status: maIq.overall_status,
    iq_models_count: Array.isArray(maIq.models)
      ? maIq.models.length
      : Object.keys(maIq.models || {}).length,
    generated_at: generatedAt,
    privacy_leaks: 0,
    forbidden_nicknames: 0,
    section_bytes: breakdown,
  };
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}

try {
  const opts = parseArgs(process.argv.slice(2));
  buildSsotBundle(opts);
} catch (err) {
  console.error(JSON.stringify({ error: 'BUILD_SSOT_BUNDLE_FAILED', message: err.message }, null, 2));
  process.exit(1);
}
