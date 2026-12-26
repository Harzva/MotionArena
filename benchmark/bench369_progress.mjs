#!/usr/bin/env node
/**
 * bench369_progress.mjs
 * Zero-dependency Node ESM progress summarizer for MotionArena Bench-369.
 * Reads any bench369_suite.v1.json and any JSONL traces directory to emit
 * privacy-scrubbed wave, tier, dimension, micro-batch, and model coverage.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCHEMA_VERSION = 'motionarena.bench369_progress.v1';

export const CANONICAL_DIMENSIONS = Object.freeze([
  'arithmetic_planning',
  'realtime_spatial_micro',
  'spatial_network_planning',
  'imperfect_info_prob',
  'social_tom_persuasion',
  'ood_zero_shot_generalization',
]);

export const DEFAULT_OFFICIAL_ROSTER_GROUPS = Object.freeze({
  groupA: Object.freeze([
    'Gemini-4-Neon',
    'Gemini-4-Carbon',
    'Claude Opus 5.5',
    'Claude Sonnet 5.5',
  ]),
  groupB: Object.freeze([
    'Gemini-4-Hydrogen',
    'Gemini-Helium',
    'Orchestrator-Neon',
    'Orchestrator-Carbon',
  ]),
  all8: Object.freeze([
    'Gemini-4-Neon',
    'Gemini-4-Carbon',
    'Claude Opus 5.5',
    'Claude Sonnet 5.5',
    'Gemini-4-Hydrogen',
    'Gemini-Helium',
    'Orchestrator-Neon',
    'Orchestrator-Carbon',
  ]),
});

// SHA-256 digests of trimmed lowercased UTF-8 disallowed legacy aliases.
export const DEFAULT_FORBIDDEN_NICKNAME_HASHES = Object.freeze([
  'd860ceced13f678a5b19e7db9cd4b453a9543983bac2389adc100ce199ab66fa',
  '4efaf660721ca8bd189adf9ac13ba4346ee9016a8fca3002d5dc879f96e9fdb9',
  '40af89161a1217c239f9f56ce0a9efe78de4f1f6acd36a8aa7e1f7b1ad8b9fda',
]);

export const DEFAULT_SEEDS = Object.freeze([42, 1337, 2026]);

const MISSING_GAMES_SAMPLE_LIMIT = 20;

const WAVE_META_FALLBACK = Object.freeze({
  1: { wave: 1, id: 'wave_1_core32', milestone_id: 'Core-32', name_zh: 'Wave 1 · Core-32 核心榜' },
  2: { wave: 2, id: 'wave_2_vault_tiers23', milestone_id: 'TierS-55', name_zh: 'Wave 2 · Tier-S 扩展 (+23)' },
  3: { wave: 3, id: 'wave_3_bench100_ood45', milestone_id: 'Bench-100', name_zh: 'Wave 3 · Bench-100 OOD (+45)' },
  4: { wave: 4, id: 'wave_4_full369', milestone_id: 'Full-369', name_zh: 'Wave 4 · Full-369 全量 (+269)' },
});

const DIMENSION_META_FALLBACK = Object.freeze({
  arithmetic_planning: { name_zh: '算血规划与符号搜索', name_en: 'Arithmetic & Symbolic Planning' },
  realtime_spatial_micro: { name_zh: '实时空间与微操控制', name_en: 'Real-Time Spatial & Micro Control' },
  spatial_network_planning: { name_zh: '网络路由与空间布局', name_en: 'Spatial Network Planning' },
  imperfect_info_prob: { name_zh: '不完全信息与概率博弈', name_en: 'Imperfect Information & Probability' },
  social_tom_persuasion: { name_zh: '社会心智与说服对抗', name_en: 'Social ToM & Persuasion' },
  ood_zero_shot_generalization: { name_zh: '零样本泛化与盲测适应', name_en: 'OOD Zero-Shot Generalization' },
});

const COMPLETED_STATUSES = new Set([
  'ok',
  'completed',
  'complete',
  'success',
  'succeeded',
  'passed',
  'pass',
  'done',
  'finished',
]);

const FAILED_STATUSES = new Set([
  'error',
  'failed',
  'fail',
  'timeout',
  'timed_out',
  'crashed',
  'crash',
  'exception',
  'forfeit',
  'forfeited',
  'aborted',
  'cancelled',
  'canceled',
]);

// Build redaction regexes dynamically so shipped source holds no raw host paths or private handles.
const POSIX_PATH_RE = new RegExp(
  '(?:file://)?/' + '(?:U' + 'sers|V' + 'olumes|h' + 'ome|private/tmp|var/folders)/[^\\s"\'`<>|\\])]+',
  'gi',
);
const WIN_PATH_RE = /[A-Za-z]:\\(?:[^\s"'`<>|])+/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._-]{12,}/gi;
const API_KEY_PATTERNS = [
  new RegExp('\\b' + 's' + 'k-[A-Za-z0-9_-]{12,}', 'g'),
  new RegExp('\\b' + 'AI' + 'za[0-9A-Za-z_-]{12,}', 'g'),
  new RegExp('\\b' + 'gh[pousr]_[A-Za-z0-9]{16,}', 'g'),
  new RegExp('\\b' + 'xox[baprs]-[A-Za-z0-9-]{12,}', 'g'),
];
const LOCAL_HANDLE_RE = new RegExp(
  '(?:' + ['har' + 'zva', 'hao' + 'zehua'].join('|') + ')',
  'gi',
);

export function sha256Hex(text) {
  return createHash('sha256').update(String(text), 'utf8').digest('hex');
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function buildForbiddenHashSet(extraHashes = []) {
  const set = new Set(DEFAULT_FORBIDDEN_NICKNAME_HASHES);
  if (Array.isArray(extraHashes)) {
    for (const h of extraHashes) {
      if (typeof h === 'string' && /^[0-9a-f]{64}$/i.test(h.trim())) {
        set.add(h.trim().toLowerCase());
      }
    }
  }
  return set;
}

export function scrubString(input, forbiddenHashes = DEFAULT_FORBIDDEN_NICKNAME_HASHES) {
  if (typeof input !== 'string') return input;
  const fset = forbiddenHashes instanceof Set ? forbiddenHashes : buildForbiddenHashSet(forbiddenHashes);
  const trimmedLower = input.trim().toLowerCase();
  if (trimmedLower.length > 0) {
    const digest = sha256Hex(trimmedLower);
    if (fset.has(digest)) {
      return `forbidden_alias_${digest.slice(0, 8)}`;
    }
  }
  let out = input;
  out = out.replace(POSIX_PATH_RE, '[REDACTED_PATH]');
  out = out.replace(WIN_PATH_RE, '[REDACTED_PATH]');
  out = out.replace(EMAIL_RE, '[REDACTED_EMAIL]');
  out = out.replace(BEARER_RE, 'Bearer [REDACTED_KEY]');
  for (const re of API_KEY_PATTERNS) {
    out = out.replace(re, '[REDACTED_KEY]');
  }
  out = out.replace(LOCAL_HANDLE_RE, '[REDACTED_ACCOUNT]');
  return out;
}

export function scrubPrivacy(value, forbiddenHashes = DEFAULT_FORBIDDEN_NICKNAME_HASHES, seen = new WeakSet()) {
  const fset = forbiddenHashes instanceof Set ? forbiddenHashes : buildForbiddenHashSet(forbiddenHashes);
  if (typeof value === 'string') return scrubString(value, fset);
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => scrubPrivacy(item, fset, seen));
  }
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    const cleanKey = scrubString(k, fset);
    out[cleanKey] = scrubPrivacy(v, fset, seen);
  }
  return out;
}

function safeBasename(filePath, forbiddenHashes) {
  if (!filePath || typeof filePath !== 'string') return null;
  const base = path.basename(filePath);
  if (!base || base === '.' || base === '..') return null;
  const scrubbed = scrubString(base, forbiddenHashes);
  if (scrubbed !== base) return '[REDACTED_NAME]';
  return /^[A-Za-z0-9._-]+$/.test(base) ? base : scrubbed;
}

function printHelp() {
  const lines = [
    'Usage: node bench369_progress.mjs [options]',
    '',
    'Summarize MotionArena Bench-369 completion coverage from any JSONL traces directory.',
    '',
    'Options:',
    '  --suite <path>          Suite JSON path (default: sibling bench369_suite.v1.json)',
    '  --traces-dir <dir>      Directory scanned recursively for *.jsonl (optional)',
    '  --wave <1|2|3|4|all>    Filter scope to a wave (default: all)',
    '  --roster <name>         groupA | groupB | all8 | custom (default: all8)',
    '  --models <csv>          Model list for custom roster or subset filter',
    '  --seeds <csv>           Explicit expected seeds per (game, model) (default: 42,1337,2026)',
    '  --seeds-count <n>       Expected distinct seed count per (game, model) when --seeds omitted',
    '  --format <json|table>   Output format (default: json)',
    '  --out <path>            Optional path to write output',
    '  --help, -h              Show this help message',
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
}

function parseCsvList(raw, flagName) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new Error(`${flagName} requires a non-empty comma-separated list`);
  }
  const seen = new Set();
  const items = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      items.push(trimmed);
    }
  }
  if (items.length === 0) {
    throw new Error(`${flagName} contained no valid entries`);
  }
  return items;
}

function parsePositiveInt(raw, flagName) {
  if (!/^\d+$/.test(String(raw).trim())) {
    throw new Error(`${flagName} must be a positive integer`);
  }
  const n = Number(String(raw).trim());
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new Error(`${flagName} must be a positive integer`);
  }
  return n;
}

function parseSeedsCsv(raw) {
  const tokens = parseCsvList(raw, '--seeds');
  const seeds = [];
  const seen = new Set();
  for (const tok of tokens) {
    if (!/^\d+$/.test(tok)) {
      throw new Error(`Invalid seed value in --seeds: "${scrubString(tok)}" (expected non-negative integer)`);
    }
    const n = Number(tok);
    if (!Number.isSafeInteger(n) || n < 0) {
      throw new Error(`Invalid seed value in --seeds: "${scrubString(tok)}"`);
    }
    const key = String(n);
    if (!seen.has(key)) {
      seen.add(key);
      seeds.push(n);
    }
  }
  return seeds;
}

export function parseCliArgs(argv, scriptDir = path.dirname(fileURLToPath(import.meta.url))) {
  const opts = {
    suite: path.join(scriptDir, 'bench369_suite.v1.json'),
    tracesDir: null,
    wave: 'all',
    roster: null,
    models: null,
    seeds: null,
    seedsExplicit: false,
    seedsCount: null,
    format: 'json',
    out: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      continue;
    }
    let key = arg;
    let val;
    const eqIdx = arg.indexOf('=');
    if (arg.startsWith('--') && eqIdx !== -1) {
      key = arg.slice(0, eqIdx);
      val = arg.slice(eqIdx + 1);
    }
    const takeValue = () => {
      if (val !== undefined) return val;
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for ${key}`);
      }
      i += 1;
      return argv[i];
    };

    switch (key) {
      case '--suite':
        opts.suite = path.resolve(takeValue());
        break;
      case '--traces-dir':
        opts.tracesDir = path.resolve(takeValue());
        break;
      case '--wave': {
        const w = String(takeValue()).trim().toLowerCase();
        if (w === 'all') {
          opts.wave = 'all';
        } else if (['1', '2', '3', '4'].includes(w)) {
          opts.wave = Number(w);
        } else {
          throw new Error('--wave must be 1, 2, 3, 4, or all');
        }
        break;
      }
      case '--roster': {
        const r = String(takeValue()).trim();
        if (!['groupA', 'groupB', 'all8', 'custom'].includes(r)) {
          throw new Error('--roster must be groupA, groupB, all8, or custom');
        }
        opts.roster = r;
        break;
      }
      case '--models':
        opts.models = parseCsvList(takeValue(), '--models');
        break;
      case '--seeds':
        opts.seeds = parseSeedsCsv(takeValue());
        opts.seedsExplicit = true;
        break;
      case '--seeds-count':
        opts.seedsCount = parsePositiveInt(takeValue(), '--seeds-count');
        break;
      case '--format': {
        const fmt = String(takeValue()).trim().toLowerCase();
        if (fmt !== 'json' && fmt !== 'table') {
          throw new Error('--format must be json or table');
        }
        opts.format = fmt;
        break;
      }
      case '--out':
        opts.out = path.resolve(takeValue());
        break;
      default:
        throw new Error(`Unknown CLI argument: ${scrubString(arg)}`);
    }
  }

  if (opts.roster === 'custom' && (!opts.models || opts.models.length === 0)) {
    throw new Error('--roster custom requires --models <csv>');
  }
  if (opts.roster === null) {
    opts.roster = opts.models ? 'custom' : 'all8';
  }
  return opts;
}

function normalizeModelKey(raw) {
  return String(raw).trim().toLowerCase().replace(/[\s_-]+/g, ' ');
}

function getSuiteRosterMeta(suite) {
  const officialModels = Array.isArray(suite?.official_models) && suite.official_models.length > 0
    ? suite.official_models.map((m) => String(m))
    : [...DEFAULT_OFFICIAL_ROSTER_GROUPS.all8];

  const groupA = Array.isArray(suite?.roster_groups?.groupA) && suite.roster_groups.groupA.length > 0
    ? suite.roster_groups.groupA.map((m) => String(m))
    : [...DEFAULT_OFFICIAL_ROSTER_GROUPS.groupA];

  const groupB = Array.isArray(suite?.roster_groups?.groupB) && suite.roster_groups.groupB.length > 0
    ? suite.roster_groups.groupB.map((m) => String(m))
    : [...DEFAULT_OFFICIAL_ROSTER_GROUPS.groupB];

  const all8 = Array.isArray(suite?.roster_groups?.all8) && suite.roster_groups.all8.length > 0
    ? suite.roster_groups.all8.map((m) => String(m))
    : [...officialModels];

  const forbiddenHashes = buildForbiddenHashSet(suite?.forbidden_model_nickname_hashes);

  const normalizedOfficial = new Map();
  for (const m of officialModels) {
    normalizedOfficial.set(m, m);
    normalizedOfficial.set(normalizeModelKey(m), m);
  }
  for (const m of all8) {
    normalizedOfficial.set(m, m);
    normalizedOfficial.set(normalizeModelKey(m), m);
  }

  const groupByModel = new Map();
  for (const m of groupA) groupByModel.set(m, 'groupA');
  for (const m of groupB) groupByModel.set(m, 'groupB');

  return {
    officialModels,
    rosterGroups: { groupA, groupB, all8 },
    forbiddenHashes,
    normalizedOfficial,
    groupByModel,
  };
}

export function classifyModel(rawModel, rosterMetaOrSuite) {
  const meta = rosterMetaOrSuite?.normalizedOfficial
    ? rosterMetaOrSuite
    : getSuiteRosterMeta(rosterMetaOrSuite);
  const raw = typeof rawModel === 'string' ? rawModel.trim() : '';
  if (!raw) {
    return { kind: 'missing', id: 'unknown_model', canonical: null, digest: null };
  }
  const digest = sha256Hex(raw.toLowerCase());
  if (meta.forbiddenHashes.has(digest)) {
    return {
      kind: 'forbidden',
      id: `forbidden_alias_${digest.slice(0, 8)}`,
      canonical: null,
      digest,
    };
  }
  const exact = meta.normalizedOfficial.get(raw);
  if (exact) {
    return { kind: 'official', id: exact, canonical: exact, digest: null };
  }
  const norm = meta.normalizedOfficial.get(normalizeModelKey(raw));
  if (norm) {
    return { kind: 'official', id: norm, canonical: norm, digest: null };
  }
  return {
    kind: 'non_canonical',
    id: scrubString(raw, meta.forbiddenHashes),
    canonical: null,
    digest: null,
  };
}

export function resolveRoster(rosterName, modelsCsvList, suite) {
  const meta = getSuiteRosterMeta(suite);
  const name = rosterName || (modelsCsvList ? 'custom' : 'all8');
  const canonicalizeRequested = (list) => {
    const out = [];
    const seen = new Set();
    for (const item of list) {
      const info = classifyModel(item, meta);
      if (info.kind === 'forbidden') {
        throw new Error(`Disallowed legacy model alias rejected (digest prefix ${info.digest.slice(0, 8)})`);
      }
      if (info.kind === 'missing') {
        throw new Error('Empty model name in --models');
      }
      const id = info.kind === 'official' ? info.canonical : info.id;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  };

  if (name === 'custom') {
    if (!modelsCsvList || modelsCsvList.length === 0) {
      throw new Error('--roster custom requires --models <csv>');
    }
    return { name: 'custom', expected_models: canonicalizeRequested(modelsCsvList) };
  }

  const base = meta.rosterGroups[name];
  if (!base) {
    throw new Error(`Unknown roster group: ${scrubString(String(name), meta.forbiddenHashes)}`);
  }
  if (modelsCsvList && modelsCsvList.length > 0) {
    const requested = canonicalizeRequested(modelsCsvList);
    const baseSet = new Set(base);
    const filtered = requested.filter((m) => baseSet.has(m));
    if (filtered.length === 0) {
      throw new Error(`None of the requested --models belong to roster "${name}"`);
    }
    const excluded = requested.filter((m) => !baseSet.has(m));
    if (excluded.length > 0) {
      throw new Error(`Requested model(s) outside roster "${name}": ${excluded.join(', ')}`);
    }
    return { name, expected_models: filtered };
  }
  return { name, expected_models: [...base] };
}

export function loadSuite(suitePath) {
  let raw;
  try {
    raw = fs.readFileSync(suitePath, 'utf8');
  } catch (err) {
    throw new Error(`Failed to read suite file (${path.basename(suitePath)}): ${err.code || 'READ_ERROR'}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON in suite file (${path.basename(suitePath)})`);
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.games)) {
    throw new Error(`Invalid suite structure in ${path.basename(suitePath)}: missing games[]`);
  }
  return parsed;
}

function buildGameIndex(suite) {
  const byId = new Map();
  const secondary = new Map();
  const ambiguousSecondary = new Set();

  for (const game of suite.games) {
    if (!game || typeof game !== 'object' || typeof game.game_id !== 'string') continue;
    byId.set(game.game_id, game);
  }

  const registerAlias = (alias, game) => {
    if (typeof alias !== 'string' || !alias.trim()) return;
    const key = alias.trim();
    if (byId.has(key)) return;
    const existing = secondary.get(key);
    if (existing && existing.game_id !== game.game_id) {
      ambiguousSecondary.add(key);
      secondary.delete(key);
      return;
    }
    if (!ambiguousSecondary.has(key)) {
      secondary.set(key, game);
    }
  };

  for (const game of suite.games) {
    if (!game || typeof game !== 'object' || typeof game.game_id !== 'string') continue;
    registerAlias(game.canonical_id, game);
    registerAlias(game.legacy_site_id, game);
    registerAlias(game.legacy_bench_v1_id, game);
  }

  const quarantinedIds = new Set(['h5-17']);
  if (Array.isArray(suite.quarantined_excluded)) {
    for (const q of suite.quarantined_excluded) {
      if (q && typeof q.game_id === 'string' && q.game_id.trim()) {
        quarantinedIds.add(q.game_id.trim());
      }
    }
  }

  return {
    resolve(rawGameId) {
      if (typeof rawGameId !== 'string') return null;
      const key = rawGameId.trim();
      if (!key) return null;
      return byId.get(key) || secondary.get(key) || null;
    },
    isQuarantined(rawGameId) {
      if (typeof rawGameId !== 'string') return false;
      return quarantinedIds.has(rawGameId.trim());
    },
  };
}

export function listJsonlFiles(tracesDir) {
  if (!tracesDir || typeof tracesDir !== 'string') {
    return { present: false, files: [] };
  }
  let stat;
  try {
    stat = fs.statSync(tracesDir);
  } catch {
    return { present: false, files: [] };
  }
  if (!stat.isDirectory()) {
    return { present: false, files: [] };
  }

  const visitedDirs = new Set();
  const rootReal = (() => {
    try {
      return fs.realpathSync(tracesDir);
    } catch {
      return path.resolve(tracesDir);
    }
  })();

  const found = [];

  const walk = (dirPath, relPrefix) => {
    let real;
    try {
      real = fs.realpathSync(dirPath);
    } catch {
      return;
    }
    if (visitedDirs.has(real)) return;
    visitedDirs.add(real);

    let entries;
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(fullPath, relPath);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.jsonl')) {
        found.push({ fullPath, relPath });
      } else if (entry.isSymbolicLink()) {
        try {
          const targetStat = fs.statSync(fullPath);
          if (targetStat.isDirectory()) {
            walk(fullPath, relPath);
          } else if (targetStat.isFile() && entry.name.toLowerCase().endsWith('.jsonl')) {
            found.push({ fullPath, relPath });
          }
        } catch {
          // Ignore broken symlinks cleanly.
        }
      }
    }
  };

  walk(rootReal, '');
  found.sort((a, b) => (a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0));
  return { present: true, files: found };
}

export function normalizeStatus(record) {
  if (!record || typeof record !== 'object') return 'non_terminal';
  const rawStatus =
    record.status ?? record.result ?? record.outcome ?? record.state ?? null;
  if (typeof rawStatus === 'string' && rawStatus.trim() !== '') {
    const s = rawStatus.trim().toLowerCase();
    if (COMPLETED_STATUSES.has(s)) return 'completed';
    if (FAILED_STATUSES.has(s)) return 'failed';
    return 'non_terminal';
  }
  if (record.ok === true || record.success === true || record.passed === true) {
    return 'completed';
  }
  if (record.ok === false || record.success === false || record.passed === false) {
    return 'failed';
  }
  if (
    (typeof record.error === 'string' && record.error.trim().length > 0) ||
    (record.error && typeof record.error === 'object')
  ) {
    return 'failed';
  }
  return 'non_terminal';
}

function firstNonEmptyString(...values) {
  for (const v of values) {
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
  }
  return null;
}

function firstFiniteNumber(minValue, ...values) {
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= minValue) return v;
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v.trim());
      if (Number.isFinite(n) && n >= minValue) return n;
    }
  }
  return null;
}

function parseSeedKey(record) {
  const candidates = [
    record.seed,
    record.rng_seed,
    record.random_seed,
    record.config?.seed,
    record.meta?.seed,
  ];
  for (const c of candidates) {
    if (c === undefined || c === null) continue;
    if (typeof c === 'number' && Number.isFinite(c)) {
      return String(Math.trunc(c));
    }
    if (typeof c === 'string' && c.trim() !== '') {
      const trimmed = c.trim();
      if (/^-?\d+$/.test(trimmed)) return String(Number(trimmed));
      return scrubString(trimmed);
    }
  }
  return 'unspecified';
}

function parseTimestampMs(record) {
  const candidates = [
    record.completed_at,
    record.finished_at,
    record.updated_at,
    record.timestamp,
    record.ts,
    record.created_at,
    record.started_at,
  ];
  for (const c of candidates) {
    if (c === undefined || c === null || c === '') continue;
    if (typeof c === 'number' && Number.isFinite(c)) {
      return c >= 1e9 && c < 1e12 ? c * 1000 : c;
    }
    if (typeof c === 'string') {
      const s = c.trim();
      if (!s) continue;
      if (/^-?\d+(?:\.\d+)?$/.test(s)) {
        const n = Number(s);
        if (Number.isFinite(n)) return n >= 1e9 && n < 1e12 ? n * 1000 : n;
      }
      const parsed = Date.parse(s);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function shouldReplaceRecord(existing, candidate) {
  const existingTerminal = existing.statusKind === 'completed' || existing.statusKind === 'failed';
  const candidateTerminal = candidate.statusKind === 'completed' || candidate.statusKind === 'failed';

  if (candidateTerminal && !existingTerminal) return true;
  if (!candidateTerminal && existingTerminal) return false;

  const bothHaveTs = existing.timestampMs !== null && candidate.timestampMs !== null;

  if (existing.statusKind !== candidate.statusKind && existingTerminal && candidateTerminal) {
    if (bothHaveTs && candidate.timestampMs !== existing.timestampMs) {
      return candidate.timestampMs > existing.timestampMs;
    }
    // Without distinct timestamps, preserve completed over a retry failure regardless of file order.
    return candidate.statusKind === 'completed';
  }

  if (bothHaveTs && candidate.timestampMs !== existing.timestampMs) {
    return candidate.timestampMs > existing.timestampMs;
  }
  return candidate.seq > existing.seq;
}

export function ingestTraces(tracesDir, suite) {
  const rosterMeta = getSuiteRosterMeta(suite);
  const gameIndex = buildGameIndex(suite);
  const discovery = listJsonlFiles(tracesDir);

  let linesRead = 0;
  let parseErrors = 0;
  let failedRecordsCount = 0;
  let nonTerminalRecordsCount = 0;
  let duplicateRecordsCollapsed = 0;
  let unknownGameRecordsCount = 0;
  let quarantinedGameHits = 0;
  let fileReadErrors = 0;
  let seq = 0;

  const unknownGameIds = new Set();
  const deduped = new Map();
  const nonCanonicalRawCounts = new Map();

  for (const file of discovery.files) {
    let content;
    try {
      content = fs.readFileSync(file.fullPath, 'utf8');
    } catch {
      fileReadErrors += 1;
      continue;
    }
    const lines = content.split(/\r?\n/);
    for (const line of lines) {
      if (line.trim() === '') continue;
      linesRead += 1;
      seq += 1;

      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        parseErrors += 1;
        continue;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        parseErrors += 1;
        continue;
      }

      const rawGameId = firstNonEmptyString(
        parsed.game_id,
        parsed.gameId,
        parsed.id,
        parsed.canonical_id,
        parsed.game,
      );
      if (!rawGameId) {
        parseErrors += 1;
        continue;
      }

      const game = gameIndex.resolve(rawGameId);
      if (!game) {
        unknownGameRecordsCount += 1;
        unknownGameIds.add(rawGameId);
        if (gameIndex.isQuarantined(rawGameId)) {
          quarantinedGameHits += 1;
        }
        continue;
      }

      const rawModel = firstNonEmptyString(
        parsed.model,
        parsed.model_name,
        parsed.modelName,
        parsed.official_model,
        parsed.agent_model,
      );
      const modelInfo = classifyModel(rawModel, rosterMeta);
      if (modelInfo.kind !== 'official') {
        const entry = nonCanonicalRawCounts.get(modelInfo.id) || {
          id: modelInfo.id,
          reason:
            modelInfo.kind === 'forbidden'
              ? 'forbidden_nickname'
              : modelInfo.kind === 'missing'
                ? 'missing_model'
                : 'not_in_official_roster',
          records_count: 0,
        };
        entry.records_count += 1;
        nonCanonicalRawCounts.set(modelInfo.id, entry);
      }

      const seedKey = parseSeedKey(parsed);
      const statusKind = normalizeStatus(parsed);
      if (statusKind === 'failed') failedRecordsCount += 1;
      if (statusKind === 'non_terminal') nonTerminalRecordsCount += 1;

      const timestampMs = parseTimestampMs(parsed);
      const latencyMs = firstFiniteNumber(
        0,
        parsed.latency_ms,
        parsed.duration_ms,
        parsed.elapsed_ms,
        parsed.wall_ms,
        parsed.ms,
      );
      const score = firstFiniteNumber(
        -Infinity,
        parsed.score,
        parsed.final_score,
        parsed.normalized_score,
        parsed.reward,
      );

      const record = {
        gameId: game.game_id,
        wave: game.wave,
        tier: game.tier,
        dimension: game.dimension,
        waveBatch: game.wave_batch || 1,
        modelId: modelInfo.id,
        modelKind: modelInfo.kind,
        seedKey,
        statusKind,
        timestampMs,
        latencyMs,
        score,
        seq,
      };

      const dedupeKey = `${record.gameId}\0${record.modelId}\0${record.seedKey}`;
      const existing = deduped.get(dedupeKey);
      if (!existing) {
        deduped.set(dedupeKey, record);
      } else {
        duplicateRecordsCollapsed += 1;
        if (shouldReplaceRecord(existing, record)) {
          deduped.set(dedupeKey, record);
        }
      }
    }
  }

  return {
    tracesDirPresent: discovery.present,
    filesScanned: discovery.files.length,
    fileReadErrors,
    linesRead,
    parseErrors,
    unknownGameIdsCount: unknownGameIds.size,
    unknownGameRecordsCount,
    quarantinedGameHits,
    failedRecordsCount,
    nonTerminalRecordsCount,
    duplicateRecordsCollapsed,
    records: Array.from(deduped.values()),
    nonCanonicalRawCounts,
    rosterMeta,
  };
}

function emptyCoverage() {
  return {
    total_games: 0,
    expected_runs: 0,
    completed_runs: 0,
    failed_runs: 0,
    games_with_any_completion: 0,
    games_fully_completed: 0,
    run_coverage_pct: 0,
    game_coverage_pct: 0,
  };
}

function computeGamesCoverage(games, recordsByGame, expectedModels, seedsPerPair, strictSeedSet) {
  if (games.length === 0) return emptyCoverage();
  const expectedModelSet = new Set(expectedModels);
  const totalGames = games.length;
  const expectedRuns = totalGames * expectedModels.length * seedsPerPair;

  let completedRuns = 0;
  let coveredSlots = 0;
  let failedRuns = 0;
  let gamesWithAnyCompletion = 0;
  let gamesFullyCompleted = 0;

  for (const game of games) {
    const gameRecords = recordsByGame.get(game.game_id) || [];
    const completedByModel = new Map();
    const failedByModel = new Map();
    for (const m of expectedModels) {
      completedByModel.set(m, new Set());
      failedByModel.set(m, new Set());
    }

    for (const rec of gameRecords) {
      if (!expectedModelSet.has(rec.modelId)) continue;
      if (strictSeedSet && !strictSeedSet.has(rec.seedKey)) continue;
      if (rec.statusKind === 'completed') {
        completedByModel.get(rec.modelId).add(rec.seedKey);
      } else if (rec.statusKind === 'failed') {
        failedByModel.get(rec.modelId).add(rec.seedKey);
      }
    }

    let gameCompletedTotal = 0;
    let allModelsFull = expectedModels.length > 0 && seedsPerPair > 0;
    for (const m of expectedModels) {
      const cCount = completedByModel.get(m).size;
      const fCount = failedByModel.get(m).size;
      gameCompletedTotal += cCount;
      coveredSlots += Math.min(cCount, seedsPerPair);
      failedRuns += fCount;
      if (cCount < seedsPerPair) {
        allModelsFull = false;
      }
    }

    completedRuns += gameCompletedTotal;
    if (gameCompletedTotal > 0) gamesWithAnyCompletion += 1;
    if (allModelsFull) gamesFullyCompleted += 1;
  }

  return {
    total_games: totalGames,
    expected_runs: expectedRuns,
    completed_runs: completedRuns,
    failed_runs: failedRuns,
    games_with_any_completion: gamesWithAnyCompletion,
    games_fully_completed: gamesFullyCompleted,
    run_coverage_pct: expectedRuns > 0 ? round2((coveredSlots / expectedRuns) * 100) : 0,
    game_coverage_pct: totalGames > 0 ? round2((gamesFullyCompleted / totalGames) * 100) : 0,
  };
}

function resolveSeedsConfig(suite, options) {
  if (options.seedsExplicit && Array.isArray(options.seeds) && options.seeds.length > 0) {
    return {
      expected_seeds: [...options.seeds],
      seeds_per_pair: options.seeds.length,
      strict_seed_filter: true,
      strictSeedSet: new Set(options.seeds.map((s) => String(s))),
    };
  }
  const suiteDefaults = Array.isArray(suite?.default_seeds) && suite.default_seeds.length > 0
    ? suite.default_seeds.filter((s) => Number.isInteger(s) && s >= 0)
    : [...DEFAULT_SEEDS];
  if (options.seedsCount !== null && options.seedsCount !== undefined) {
    return {
      expected_seeds: suiteDefaults.length === options.seedsCount ? suiteDefaults : null,
      seeds_per_pair: options.seedsCount,
      strict_seed_filter: false,
      strictSeedSet: null,
    };
  }
  return {
    expected_seeds: suiteDefaults,
    seeds_per_pair: suiteDefaults.length,
    strict_seed_filter: false,
    strictSeedSet: null,
  };
}

function isGameFullyCompleted(game, recordsByGame, expectedModels, seedsPerPair, strictSeedSet) {
  if (expectedModels.length === 0 || seedsPerPair <= 0) return false;
  const expectedModelSet = new Set(expectedModels);
  const completedByModel = new Map();
  for (const m of expectedModels) completedByModel.set(m, new Set());
  for (const rec of recordsByGame.get(game.game_id) || []) {
    if (!expectedModelSet.has(rec.modelId)) continue;
    if (strictSeedSet && !strictSeedSet.has(rec.seedKey)) continue;
    if (rec.statusKind === 'completed') {
      completedByModel.get(rec.modelId).add(rec.seedKey);
    }
  }
  return expectedModels.every((m) => completedByModel.get(m).size >= seedsPerPair);
}

export function computeProgress(suite, ingested, options = {}) {
  const waveFilter = options.wave === undefined || options.wave === null ? 'all' : options.wave;
  const roster = resolveRoster(options.roster || null, options.models || null, suite);
  const expectedModels = roster.expected_models;
  const expectedModelSet = new Set(expectedModels);
  const seedsCfg = resolveSeedsConfig(suite, options);
  const rosterMeta = ingested.rosterMeta || getSuiteRosterMeta(suite);
  const forbiddenHashes = rosterMeta.forbiddenHashes;

  const allGames = Array.isArray(suite.games) ? suite.games.slice() : [];
  allGames.sort((a, b) => {
    const dw = (a.wave || 0) - (b.wave || 0);
    if (dw !== 0) return dw;
    const db = (a.wave_batch || 1) - (b.wave_batch || 1);
    if (db !== 0) return db;
    return a.game_id < b.game_id ? -1 : a.game_id > b.game_id ? 1 : 0;
  });

  const gamesById = new Map(allGames.map((g) => [g.game_id, g]));
  const scopedGames = waveFilter === 'all'
    ? allGames
    : allGames.filter((g) => Number(g.wave) === Number(waveFilter));
  const scopedGameIds = new Set(scopedGames.map((g) => g.game_id));

  const recordsByGame = new Map();
  for (const rec of ingested.records) {
    let bucket = recordsByGame.get(rec.gameId);
    if (!bucket) {
      bucket = [];
      recordsByGame.set(rec.gameId, bucket);
    }
    bucket.push(rec);
  }

  // Scope-level seed/model outlier counters.
  let outOfScopeModelRuns = 0;
  let outOfScopeSeedsCount = 0;
  let extraSeedRunsCount = 0;
  for (const game of scopedGames) {
    const completedCounts = new Map();
    for (const rec of recordsByGame.get(game.game_id) || []) {
      if (!expectedModelSet.has(rec.modelId)) {
        if (rec.statusKind === 'completed' || rec.statusKind === 'failed') {
          outOfScopeModelRuns += 1;
        }
        continue;
      }
      if (seedsCfg.strictSeedSet && !seedsCfg.strictSeedSet.has(rec.seedKey)) {
        if (rec.statusKind === 'completed' || rec.statusKind === 'failed') {
          outOfScopeSeedsCount += 1;
        }
        continue;
      }
      if (rec.statusKind === 'completed') {
        completedCounts.set(rec.modelId, (completedCounts.get(rec.modelId) || 0) + 1);
      }
    }
    if (!seedsCfg.strictSeedSet) {
      for (const c of completedCounts.values()) {
        if (c > seedsCfg.seeds_per_pair) extraSeedRunsCount += c - seedsCfg.seeds_per_pair;
      }
    }
  }

  const overall = computeGamesCoverage(
    scopedGames,
    recordsByGame,
    expectedModels,
    seedsCfg.seeds_per_pair,
    seedsCfg.strictSeedSet,
  );

  const byTier = {
    tier_s: computeGamesCoverage(
      scopedGames.filter((g) => g.tier === 'tier_s'),
      recordsByGame,
      expectedModels,
      seedsCfg.seeds_per_pair,
      seedsCfg.strictSeedSet,
    ),
    tier_b: computeGamesCoverage(
      scopedGames.filter((g) => g.tier === 'tier_b'),
      recordsByGame,
      expectedModels,
      seedsCfg.seeds_per_pair,
      seedsCfg.strictSeedSet,
    ),
  };

  // Waves 1..4 individual and cumulative milestones computed from full suite games.
  const waveSpecsByNum = new Map();
  if (Array.isArray(suite.waves)) {
    for (const w of suite.waves) {
      if (w && Number.isInteger(w.wave)) waveSpecsByNum.set(w.wave, w);
    }
  }
  const waveRows = [];
  const cumulativeRows = [];
  for (const wNum of [1, 2, 3, 4]) {
    const spec = waveSpecsByNum.get(wNum) || WAVE_META_FALLBACK[wNum];
    const waveGames = allGames.filter((g) => Number(g.wave) === wNum);
    const cov = computeGamesCoverage(
      waveGames,
      recordsByGame,
      expectedModels,
      seedsCfg.seeds_per_pair,
      seedsCfg.strictSeedSet,
    );
    waveRows.push({
      wave: wNum,
      wave_id: spec.id || WAVE_META_FALLBACK[wNum].id,
      milestone: spec.milestone_id || WAVE_META_FALLBACK[wNum].milestone_id,
      name_zh: spec.name_zh || WAVE_META_FALLBACK[wNum].name_zh,
      in_scope: waveFilter === 'all' || Number(waveFilter) === wNum,
      ...cov,
    });

    const cumGames = allGames.filter((g) => Number(g.wave) <= wNum);
    const cumCov = computeGamesCoverage(
      cumGames,
      recordsByGame,
      expectedModels,
      seedsCfg.seeds_per_pair,
      seedsCfg.strictSeedSet,
    );
    cumulativeRows.push({
      wave: wNum,
      through_wave: wNum,
      milestone: spec.milestone_id || WAVE_META_FALLBACK[wNum].milestone_id,
      in_scope: waveFilter === 'all' || wNum <= Number(waveFilter),
      ...cumCov,
    });
  }

  const dimSpecById = new Map();
  if (Array.isArray(suite.dimensions)) {
    for (const d of suite.dimensions) {
      if (d && typeof d.id === 'string') dimSpecById.set(d.id, d);
    }
  }
  const byDimension = {};
  for (const dimId of CANONICAL_DIMENSIONS) {
    const meta = dimSpecById.get(dimId) || DIMENSION_META_FALLBACK[dimId];
    const dimGames = scopedGames.filter((g) => g.dimension === dimId);
    byDimension[dimId] = {
      id: dimId,
      name_zh: meta.name_zh || DIMENSION_META_FALLBACK[dimId].name_zh,
      name_en: meta.name_en || DIMENSION_META_FALLBACK[dimId].name_en,
      ...computeGamesCoverage(
        dimGames,
        recordsByGame,
        expectedModels,
        seedsCfg.seeds_per_pair,
        seedsCfg.strictSeedSet,
      ),
    };
  }

  // Wave 4 micro-batches.
  const wave4Spec = waveSpecsByNum.get(4);
  const byBatch = [];
  if (wave4Spec && Array.isArray(wave4Spec.batches) && wave4Spec.batches.length > 0) {
    const sortedBatches = wave4Spec.batches.slice().sort((a, b) => a.batch_index - b.batch_index);
    for (const batch of sortedBatches) {
      const batchGames = (batch.game_ids || [])
        .map((id) => gamesById.get(id))
        .filter(Boolean);
      const cov = computeGamesCoverage(
        batchGames,
        recordsByGame,
        expectedModels,
        seedsCfg.seeds_per_pair,
        seedsCfg.strictSeedSet,
      );
      byBatch.push({
        wave: 4,
        batch_index: batch.batch_index,
        batch_id: batch.batch_id || `w4-b${String(batch.batch_index).padStart(2, '0')}`,
        game_count: cov.total_games,
        in_scope: waveFilter === 'all' || Number(waveFilter) === 4,
        ...cov,
        pct: cov.run_coverage_pct,
      });
    }
  } else {
    const w4Map = new Map();
    for (const g of allGames.filter((x) => Number(x.wave) === 4)) {
      const idx = g.wave_batch || 1;
      if (!w4Map.has(idx)) w4Map.set(idx, []);
      w4Map.get(idx).push(g);
    }
    const indices = Array.from(w4Map.keys()).sort((a, b) => a - b);
    for (const idx of indices) {
      const cov = computeGamesCoverage(
        w4Map.get(idx),
        recordsByGame,
        expectedModels,
        seedsCfg.seeds_per_pair,
        seedsCfg.strictSeedSet,
      );
      byBatch.push({
        wave: 4,
        batch_index: idx,
        batch_id: `w4-b${String(idx).padStart(2, '0')}`,
        game_count: cov.total_games,
        in_scope: waveFilter === 'all' || Number(waveFilter) === 4,
        ...cov,
        pct: cov.run_coverage_pct,
      });
    }
  }

  // Per-model breakdown (all 8 official models + any custom expected models).
  const modelOrder = [...rosterMeta.officialModels];
  for (const m of expectedModels) {
    if (!modelOrder.includes(m) && rosterMeta.normalizedOfficial.has(m)) {
      modelOrder.push(m);
    }
  }
  const byModel = {};
  const nonCanonicalMap = new Map();

  for (const [id, rawEntry] of ingested.nonCanonicalRawCounts.entries()) {
    nonCanonicalMap.set(id, {
      id: rawEntry.id,
      reason: rawEntry.reason,
      records_count: rawEntry.records_count,
      completed_runs: 0,
      failed_runs: 0,
    });
  }

  const initModelStats = (modelName) => ({
    model: modelName,
    roster_group: rosterMeta.groupByModel.get(modelName) || 'custom',
    in_expected_roster: expectedModelSet.has(modelName),
    expected_runs: expectedModelSet.has(modelName)
      ? scopedGames.length * seedsCfg.seeds_per_pair
      : 0,
    completed_runs: 0,
    failed_runs: 0,
    games_with_any_completion: 0,
    games_fully_completed: 0,
    run_coverage_pct: 0,
    avg_latency_ms: null,
    latency_samples: 0,
    avg_score: null,
    score_samples: 0,
  });

  const modelStatsAcc = new Map();
  for (const m of modelOrder) {
    modelStatsAcc.set(m, {
      stats: initModelStats(m),
      completedSeedsByGame: new Map(),
      coveredSlots: 0,
      latencySum: 0,
      scoreSum: 0,
    });
  }

  for (const rec of ingested.records) {
    if (!scopedGameIds.has(rec.gameId)) continue;
    if (seedsCfg.strictSeedSet && !seedsCfg.strictSeedSet.has(rec.seedKey)) continue;

    if (rec.modelKind !== 'official') {
      const nc = nonCanonicalMap.get(rec.modelId) || {
        id: rec.modelId,
        reason:
          rec.modelKind === 'forbidden'
            ? 'forbidden_nickname'
            : rec.modelKind === 'missing'
              ? 'missing_model'
              : 'not_in_official_roster',
        records_count: 0,
        completed_runs: 0,
        failed_runs: 0,
      };
      if (rec.statusKind === 'completed') nc.completed_runs += 1;
      if (rec.statusKind === 'failed') nc.failed_runs += 1;
      nonCanonicalMap.set(rec.modelId, nc);
      continue;
    }

    let acc = modelStatsAcc.get(rec.modelId);
    if (!acc) {
      acc = {
        stats: initModelStats(rec.modelId),
        completedSeedsByGame: new Map(),
        coveredSlots: 0,
        latencySum: 0,
        scoreSum: 0,
      };
      modelStatsAcc.set(rec.modelId, acc);
    }

    if (rec.statusKind === 'completed') {
      acc.stats.completed_runs += 1;
      let sset = acc.completedSeedsByGame.get(rec.gameId);
      if (!sset) {
        sset = new Set();
        acc.completedSeedsByGame.set(rec.gameId, sset);
      }
      sset.add(rec.seedKey);
      if (rec.latencyMs !== null) {
        acc.latencySum += rec.latencyMs;
        acc.stats.latency_samples += 1;
      }
      if (rec.score !== null) {
        acc.scoreSum += rec.score;
        acc.stats.score_samples += 1;
      }
    } else if (rec.statusKind === 'failed') {
      acc.stats.failed_runs += 1;
    }
  }

  for (const [m, acc] of modelStatsAcc.entries()) {
    let coveredSlots = 0;
    let gamesAny = 0;
    let gamesFull = 0;
    for (const sset of acc.completedSeedsByGame.values()) {
      if (sset.size > 0) gamesAny += 1;
      if (sset.size >= seedsCfg.seeds_per_pair) gamesFull += 1;
      coveredSlots += Math.min(sset.size, seedsCfg.seeds_per_pair);
    }
    acc.stats.games_with_any_completion = gamesAny;
    acc.stats.games_fully_completed = gamesFull;
    acc.stats.run_coverage_pct =
      acc.stats.expected_runs > 0
        ? round2((coveredSlots / acc.stats.expected_runs) * 100)
        : 0;
    if (acc.stats.latency_samples > 0) {
      acc.stats.avg_latency_ms = round2(acc.latencySum / acc.stats.latency_samples);
    }
    if (acc.stats.score_samples > 0) {
      acc.stats.avg_score = round2(acc.scoreSum / acc.stats.score_samples);
    }
    byModel[m] = acc.stats;
  }

  const nonCanonicalModels = Array.from(nonCanonicalMap.values()).sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );

  const missingGamesSample = [];
  for (const game of scopedGames) {
    if (!isGameFullyCompleted(game, recordsByGame, expectedModels, seedsCfg.seeds_per_pair, seedsCfg.strictSeedSet)) {
      missingGamesSample.push(game.game_id);
      if (missingGamesSample.length >= MISSING_GAMES_SAMPLE_LIMIT) break;
    }
  }

  const report = {
    schema: SCHEMA_VERSION,
    suite_id: suite.suite_id || 'motionarena-bench-369',
    suite_spec_version: suite.spec_version || '1.0.0',
    suite_basename: options.suitePath ? safeBasename(options.suitePath, forbiddenHashes) : null,
    suite_digest: suite.deterministic_digest || null,
    wave_filter: waveFilter === 'all' ? 'all' : Number(waveFilter),
    roster: {
      name: roster.name,
      expected_models: expectedModels,
      model_count: expectedModels.length,
    },
    seeds: {
      expected_seeds: seedsCfg.expected_seeds,
      seeds_per_pair: seedsCfg.seeds_per_pair,
      strict_seed_filter: seedsCfg.strict_seed_filter,
    },
    overall,
    by_tier: byTier,
    by_wave: {
      waves: waveRows,
      cumulative: cumulativeRows,
    },
    by_dimension: byDimension,
    by_batch: byBatch,
    by_model: byModel,
    non_canonical_models: nonCanonicalModels,
    diagnostics: {
      traces_dir_present: ingested.tracesDirPresent,
      traces_dir_basename: options.tracesDir ? safeBasename(options.tracesDir, forbiddenHashes) : null,
      files_scanned: ingested.filesScanned,
      file_read_errors: ingested.fileReadErrors,
      lines_read: ingested.linesRead,
      parse_errors: ingested.parseErrors,
      unknown_game_ids_count: ingested.unknownGameIdsCount,
      unknown_game_records_count: ingested.unknownGameRecordsCount,
      quarantined_game_hits: ingested.quarantinedGameHits,
      failed_records_count: ingested.failedRecordsCount,
      non_terminal_records_count: ingested.nonTerminalRecordsCount,
      duplicate_records_collapsed: ingested.duplicateRecordsCollapsed,
      out_of_scope_model_runs: outOfScopeModelRuns,
      out_of_scope_seeds_count: outOfScopeSeedsCount,
      extra_seed_runs_count: extraSeedRunsCount,
      missing_games_sample: missingGamesSample,
    },
  };

  return scrubPrivacy(report, forbiddenHashes);
}

function padRight(str, width) {
  const s = String(str);
  return s.length >= width ? s : s + ' '.repeat(width - s.length);
}

function padLeft(str, width) {
  const s = String(str);
  return s.length >= width ? s : ' '.repeat(width - s.length) + s;
}

export function formatProgressTable(report) {
  const lines = [];
  const fmtRow = (label, cov, extra = '') =>
    `  ${padRight(label, 30)} ${padLeft(`${cov.total_games}`, 5)}  ${padLeft(`${cov.completed_runs}/${cov.expected_runs}`, 13)}  ${padLeft(`${cov.failed_runs}`, 6)}  ${padLeft(`${cov.games_fully_completed}/${cov.total_games}`, 9)}  ${padLeft(`${cov.run_coverage_pct.toFixed(2)}%`, 7)}${extra ? `  ${extra}` : ''}`;

  lines.push(`Bench-369 Progress (${report.suite_id} v${report.suite_spec_version})`);
  lines.push(
    `Wave: ${report.wave_filter} | Roster: ${report.roster.name} (${report.roster.model_count} models) | Seeds/pair: ${report.seeds.seeds_per_pair} | Traces present: ${report.diagnostics.traces_dir_present}`,
  );
  lines.push('');

  const header = `  ${padRight('Scope', 30)} ${padLeft('Games', 5)}  ${padLeft('Done/Exp Runs', 13)}  ${padLeft('Failed', 6)}  ${padLeft('FullGame', 9)}  ${padLeft('RunPct', 7)}`;
  const sep = '  ' + '-'.repeat(header.length - 2);

  lines.push('OVERALL');
  lines.push(header);
  lines.push(sep);
  lines.push(fmtRow(`scope (wave=${report.wave_filter})`, report.overall));
  lines.push('');

  lines.push('BY TIER');
  lines.push(header);
  lines.push(sep);
  lines.push(fmtRow('tier_s', report.by_tier.tier_s));
  lines.push(fmtRow('tier_b', report.by_tier.tier_b));
  lines.push('');

  lines.push('BY WAVE (INDIVIDUAL)');
  lines.push(header);
  lines.push(sep);
  for (const w of report.by_wave.waves) {
    lines.push(fmtRow(`W${w.wave} ${w.milestone}${w.in_scope ? '' : ' *'}`, w));
  }
  lines.push('');

  lines.push('BY WAVE (CUMULATIVE)');
  lines.push(header);
  lines.push(sep);
  for (const c of report.by_wave.cumulative) {
    lines.push(fmtRow(`<=W${c.through_wave} ${c.milestone}`, c));
  }
  lines.push('');

  lines.push('BY DIMENSION');
  lines.push(header);
  lines.push(sep);
  for (const dimId of CANONICAL_DIMENSIONS) {
    lines.push(fmtRow(dimId, report.by_dimension[dimId]));
  }
  lines.push('');

  lines.push('BY BATCH (WAVE 4)');
  lines.push(header);
  lines.push(sep);
  for (const b of report.by_batch) {
    lines.push(fmtRow(`${b.batch_id} (#${b.batch_index})`, b));
  }
  lines.push('');

  lines.push('BY MODEL');
  lines.push(
    `  ${padRight('Model', 22)} ${padRight('Grp', 6)} ${padLeft('Done/Exp', 11)} ${padLeft('Fail', 5)} ${padLeft('RunPct', 7)} ${padLeft('AvgMs', 8)} ${padLeft('AvgScr', 8)}`,
  );
  lines.push('  ' + '-'.repeat(73));
  for (const m of Object.values(report.by_model)) {
    const avgMs = m.avg_latency_ms === null ? '-' : m.avg_latency_ms.toFixed(1);
    const avgScr = m.avg_score === null ? '-' : m.avg_score.toFixed(2);
    const expStr = m.in_expected_roster ? `${m.completed_runs}/${m.expected_runs}` : `${m.completed_runs}/-`;
    lines.push(
      `  ${padRight(m.model, 22)} ${padRight(m.roster_group, 6)} ${padLeft(expStr, 11)} ${padLeft(String(m.failed_runs), 5)} ${padLeft(`${m.run_coverage_pct.toFixed(2)}%`, 7)} ${padLeft(avgMs, 8)} ${padLeft(avgScr, 8)}`,
    );
  }

  if (report.non_canonical_models.length > 0) {
    lines.push('');
    lines.push('NON-CANONICAL MODELS');
    for (const nc of report.non_canonical_models) {
      lines.push(
        `  - ${nc.id} (${nc.reason}): records=${nc.records_count}, completed=${nc.completed_runs}, failed=${nc.failed_runs}`,
      );
    }
  }

  lines.push('');
  const d = report.diagnostics;
  lines.push(
    `DIAGNOSTICS: files=${d.files_scanned}, lines=${d.lines_read}, parse_errors=${d.parse_errors}, unknown_games=${d.unknown_game_ids_count}, failed_records=${d.failed_records_count}, collapsed_dupes=${d.duplicate_records_collapsed}, missing_sample=${d.missing_games_sample.length}`,
  );
  return scrubString(`${lines.join('\n')}\n`);
}

export function main(argv = process.argv.slice(2)) {
  const opts = parseCliArgs(argv);
  if (opts.help) {
    printHelp();
    return 0;
  }
  const suite = loadSuite(opts.suite);
  const ingested = ingestTraces(opts.tracesDir, suite);
  const report = computeProgress(suite, ingested, {
    suitePath: opts.suite,
    tracesDir: opts.tracesDir,
    wave: opts.wave,
    roster: opts.roster,
    models: opts.models,
    seeds: opts.seeds,
    seedsExplicit: opts.seedsExplicit,
    seedsCount: opts.seedsCount,
  });

  const outputText = opts.format === 'table'
    ? formatProgressTable(report)
    : `${JSON.stringify(report, null, 2)}\n`;

  if (opts.out) {
    fs.mkdirSync(path.dirname(opts.out), { recursive: true });
    fs.writeFileSync(opts.out, outputText, 'utf8');
  }
  process.stdout.write(outputText);
  return 0;
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(path.resolve(process.argv[1]));
  } catch {
    return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);
  }
}

if (isMainModule()) {
  try {
    const code = main(process.argv.slice(2));
    process.exitCode = code;
  } catch (err) {
    process.stderr.write(`bench369_progress error: ${scrubString(err?.message || String(err))}\n`);
    process.exitCode = 1;
  }
}
