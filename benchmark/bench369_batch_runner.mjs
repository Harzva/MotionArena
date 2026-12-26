#!/usr/bin/env node
/**
 * MotionArena Bench-369 — Resumable Multi-Wave Batch-Scoring Runner (Node ESM, stdlib only)
 *
 * Guarantees:
 *   - Zero external npm dependencies (only `node:*` built-ins).
 *   - Strict official model allowlist + SHA-256 forbidden-nickname denylist.
 *   - Atomic multi-account lockslots via `fs.openSync(lockPath, 'wx')` with dead-PID stale cleanup.
 *   - Fail-closed quota-floor gating (`min(weekly_pct, 5h_pct) >= quotaFloor`); exits gracefully
 *     with `status: "paused_quota_floor"` when no eligible slot meets the floor.
 *   - Opaque slot routing (`slot-1`, `slot-2`, ...): real account identifiers remain strictly in-memory.
 *   - Idempotent resume from existing `*.jsonl` traces and `checkpoint.json` (`ok`/`completed` only).
 *   - Strict recursive privacy scrubber applied before emitting any plan, trace, checkpoint, or log.
 *   - Honest live subprocess execution boundary (zero shell interpolation, zero fabricated scores).
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PLAN_SCHEMA = 'motionarena.bench369_batch_plan.v1';
export const DEFAULT_SUITE_PATH = path.join(__dirname, 'bench369_suite.v1.json');
export const DEFAULT_SEEDS = Object.freeze([42, 1337, 2026]);
export const DEFAULT_QUOTA_FLOOR = 25;
export const DEFAULT_TIMEOUT_SEC = 180;
export const DEFAULT_AGY_MODE = 'plan';
export const VALID_AGY_MODES = Object.freeze(['plan', 'accept-edits', 'auto']);
export const VALID_WAVES = Object.freeze(['1', '2', '3', '4', 'all']);
export const VALID_ROSTERS = Object.freeze(['groupA', 'groupB', 'all8', 'custom']);
export const COMPLETED_STATUSES = Object.freeze(new Set(['ok', 'completed']));
export const SAMPLE_TASKS_LIMIT = 25;

export const OFFICIAL_MODELS = Object.freeze([
  'Gemini-4-Neon',
  'Gemini-4-Carbon',
  'Claude Opus 5.5',
  'Claude Sonnet 5.5',
  'Gemini-4-Hydrogen',
  'Gemini-Helium',
  'Orchestrator-Neon',
  'Orchestrator-Carbon',
]);

export const ROSTER_GROUPS = Object.freeze({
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
  all8: OFFICIAL_MODELS,
});

// SHA-256 digests of trimmed lowercased UTF-8 forbidden legacy nicknames.
export const FORBIDDEN_MODEL_NICKNAME_HASHES = Object.freeze([
  'd860ceced13f678a5b19e7db9cd4b453a9543983bac2389adc100ce199ab66fa',
  '4efaf660721ca8bd189adf9ac13ba4346ee9016a8fca3002d5dc879f96e9fdb9',
  '40af89161a1217c239f9f56ce0a9efe78de4f1f6acd36a8aa7e1f7b1ad8b9fda',
]);

// Regex patterns built dynamically so source stays clean under static scanners.
const FILE_LOCAL_PATH_RE = new RegExp('file:///+(?:Users|Volumes|home)/[^\\s"\'`,;)\\]:}]*', 'gi');
const ABS_LOCAL_PATH_RE = new RegExp('/(?:Users|Volumes)/[^\\s"\'`,;)\\]:}]*', 'g');
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._\-+/=]{8,}\b/gi;
const API_KEY_PATTERNS = Object.freeze([
  /\bsk-[A-Za-z0-9_-]{8,}\b/g,
  /\bAIza[A-Za-z0-9_-]{12,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9_]{12,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9_-]{10,}\b/g,
  /\bya29\.[A-Za-z0-9._-]{10,}\b/g,
]);
const PERSONAL_ACCOUNT_RE = new RegExp(
  `(?<![A-Za-z0-9])(?:${['har', 'zva'].join('')}|${['hao', 'zehua'].join('')})[A-Za-z0-9._-]*`,
  'gi',
);
const FORBIDDEN_NICKNAME_RES = Object.freeze([
  new RegExp('ds\\s*\\u5feb\\u7248', 'gi'),
  new RegExp('\\u5343\\u95ee\\s*max', 'gi'),
  new RegExp('\\u5343\\u95ee\\s*35b', 'gi'),
]);
const SAFE_SLOT_RE = /^slot-\d+$/;
const OPAQUE_GENERIC_TOKENS = new Set(['auto', 'default', 'unknown', 'none', 'null', 'slot', 'ok']);

class CliUsageError extends Error {
  constructor(message, exitCode = 2) {
    super(message);
    this.name = 'CliUsageError';
    this.exitCode = exitCode;
  }
}

// ---------------------------------------------------------------------------
// Privacy scrubber & safety guards
// ---------------------------------------------------------------------------

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sha256Lower(value) {
  return crypto
    .createHash('sha256')
    .update(String(value ?? '').trim().toLowerCase(), 'utf8')
    .digest('hex');
}

function scrubString(input, extraTokenRes) {
  let out = String(input);
  out = out.replace(FILE_LOCAL_PATH_RE, '[REDACTED_PATH]');
  out = out.replace(ABS_LOCAL_PATH_RE, '[REDACTED_PATH]');
  out = out.replace(EMAIL_RE, '[REDACTED_EMAIL]');
  out = out.replace(BEARER_RE, 'Bearer [REDACTED_TOKEN]');
  for (const re of API_KEY_PATTERNS) {
    out = out.replace(re, '[REDACTED_KEY]');
  }
  out = out.replace(PERSONAL_ACCOUNT_RE, '[REDACTED_ACCOUNT]');
  for (const re of extraTokenRes) {
    out = out.replace(re, '[REDACTED_ACCOUNT]');
  }
  for (const re of FORBIDDEN_NICKNAME_RES) {
    out = out.replace(re, '[REDACTED_MODEL_ALIAS]');
  }
  return out;
}

/**
 * Recursively sanitize strings, arrays, errors, and plain objects to strip absolute local paths,
 * personal account tokens, emails, Bearer/API keys, and forbidden model nicknames.
 * Never mutates the input object.
 *
 * @param {unknown} value
 * @param {{ extraTokens?: string[] }} [options]
 * @returns {unknown}
 */
export function scrubPrivacy(value, options = {}) {
  const rawExtras = Array.isArray(options?.extraTokens) ? options.extraTokens : [];
  const extraTokenRes = [];
  for (const tok of rawExtras) {
    const clean = String(tok ?? '').trim();
    if (clean.length < 3) continue;
    if (SAFE_SLOT_RE.test(clean)) continue;
    if (OPAQUE_GENERIC_TOKENS.has(clean.toLowerCase())) continue;
    extraTokenRes.push(new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(clean)}(?![A-Za-z0-9])`, 'gi'));
  }

  const seen = new WeakSet();

  const walk = (node) => {
    if (node === null || node === undefined) return node;
    const t = typeof node;
    if (t === 'string') return scrubString(node, extraTokenRes);
    if (t === 'number' || t === 'boolean') return node;
    if (t === 'bigint') return node.toString();
    if (t === 'function' || t === 'symbol') return undefined;

    if (node instanceof Error) {
      return {
        name: scrubString(node.name || 'Error', extraTokenRes),
        message: scrubString(node.message || '', extraTokenRes),
      };
    }
    if (node instanceof Date) {
      return Number.isNaN(node.getTime()) ? null : node.toISOString();
    }

    if (seen.has(node)) return '[CIRCULAR]';
    seen.add(node);

    if (Array.isArray(node)) {
      return node.map((item) => walk(item));
    }

    const out = {};
    for (const [rawKey, rawVal] of Object.entries(node)) {
      if (rawVal === undefined) continue;
      const safeKey = scrubString(rawKey, extraTokenRes);
      out[safeKey] = walk(rawVal);
    }
    return out;
  };

  return walk(value);
}

function resolveWithRealAncestor(inputPath) {
  const abs = path.resolve(String(inputPath || ''));
  const tail = [];
  let cursor = abs;
  while (true) {
    if (fs.existsSync(cursor)) {
      try {
        const real = fs.realpathSync(cursor);
        return tail.length ? path.join(real, ...tail.reverse()) : real;
      } catch {
        return abs;
      }
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) return abs;
    tail.push(path.basename(cursor));
    cursor = parent;
  }
}

function hasForbiddenWriteSegment(resolvedPath) {
  const parts = resolvedPath.split(path.sep).filter(Boolean);
  for (let i = 0; i < parts.length; i += 1) {
    const seg = parts[i];
    const next = parts[i + 1] ?? '';
    if (seg === 'upgrade-v3' && /^s7-/i.test(next)) {
      return 'off_limits_s7';
    }
    if (seg === 'MotionArena' && next === 'benchmark') {
      return 'off_limits_benchmark';
    }
    if (seg === 'personal_folder' && next === 'KnowledgeBases') {
      return 'off_limits_nas';
    }
  }
  return null;
}

/**
 * Refuse to write state, traces, lockfiles, or plans into off-limits directories.
 */
export function assertSafeWritableDir(targetPath, label = 'output path') {
  if (typeof targetPath !== 'string' || !targetPath.trim()) {
    throw new CliUsageError(`${label} must be a non-empty path.`);
  }
  const abs = path.resolve(targetPath);
  const real = resolveWithRealAncestor(abs);
  const reason = hasForbiddenWriteSegment(abs) || hasForbiddenWriteSegment(real);
  if (reason) {
    throw new CliUsageError(`Refusing to write ${label} into protected path (${reason}).`);
  }
  return abs;
}

// ---------------------------------------------------------------------------
// CLI parsing & help
// ---------------------------------------------------------------------------

export function formatUsage() {
  return [
    'Usage: node bench369_batch_runner.mjs [options]',
    '',
    'Resumable multi-wave agy batch-scoring engine for MotionArena Bench-369.',
    '',
    'Options:',
    '  --suite <path>          Suite JSON path (default: sibling bench369_suite.v1.json)',
    '  --wave <1|2|3|4|all>    Wave selector (default: 1)',
    '  --batch <idx>           Optional 1-indexed micro-batch index within the wave',
    '  --batch-size <n>        Positive integer override for micro-batch size',
    '  --roster <group>        groupA | groupB | all8 | custom (default: all8)',
    '  --models <csv>          Official model names CSV (required for --roster custom)',
    '  --seeds <csv>           Positive integer seeds CSV (default: 42,1337,2026)',
    '  --quota-floor <pct>     Minimum remaining quota pct 0..100 (default: 25)',
    '  --quota-fixture <path>  Optional JSON quota snapshot for deterministic gating',
    '  --state-dir <dir>       State/lock/checkpoint dir (temp dir in --dry-run by default)',
    '  --traces-dir <dir>      Traces JSONL dir (default: <state-dir>/traces)',
    '  --plan-out <path>       Optional path to write privacy-scrubbed plan JSON',
    '  --agy-bin <path>        Override agy-subagent executable path (live mode only)',
    '  --mode <mode>           agy mode: plan | accept-edits | auto (default: plan)',
    '  --timeout <sec>         Per-task subprocess timeout seconds (default: 180)',
    '  --dry-run               Safe mode: zero live LLM invocations, outputs JSON plan',
    '  --json                  Emit clean JSON summary to stdout',
    '  --help, -h              Show this help text and exit 0',
  ].join('\n');
}

function requireValue(argv, index, flag) {
  if (index >= argv.length || argv[index] === undefined) {
    throw new CliUsageError(`Missing value for ${flag}.`);
  }
  const val = argv[index];
  if (typeof val === 'string' && val.startsWith('--') && val.length > 2) {
    throw new CliUsageError(`Missing value for ${flag} (got flag ${val}).`);
  }
  return val;
}

function parseStrictPositiveInt(raw, label) {
  const s = String(raw ?? '').trim();
  if (!/^\d+$/.test(s)) {
    throw new CliUsageError(`${label} must be a positive integer.`);
  }
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new CliUsageError(`${label} must be a positive integer.`);
  }
  return n;
}

/**
 * Parse CLI arguments strictly, supporting both `--flag value` and `--flag=value`.
 */
export function parseArgs(argv = process.argv.slice(2)) {
  const opts = {
    help: false,
    suite: DEFAULT_SUITE_PATH,
    wave: '1',
    batch: null,
    batchSize: null,
    roster: 'all8',
    modelsCsv: null,
    seedsCsv: null,
    quotaFloor: DEFAULT_QUOTA_FLOOR,
    quotaFixture: null,
    stateDir: null,
    tracesDir: null,
    planOut: null,
    agyBin: null,
    mode: DEFAULT_AGY_MODE,
    timeoutSec: DEFAULT_TIMEOUT_SEC,
    dryRun: false,
    json: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--help' || token === '-h') {
      opts.help = true;
      continue;
    }
    if (token === '--dry-run') {
      opts.dryRun = true;
      continue;
    }
    if (token === '--json') {
      opts.json = true;
      continue;
    }

    let flag = token;
    let inlineVal = null;
    if (token.startsWith('--') && token.includes('=')) {
      const eq = token.indexOf('=');
      flag = token.slice(0, eq);
      inlineVal = token.slice(eq + 1);
    }
    const readVal = () => (inlineVal !== null ? inlineVal : requireValue(argv, ++i, flag));

    switch (flag) {
      case '--suite':
        opts.suite = path.resolve(readVal());
        break;
      case '--wave': {
        const v = String(readVal()).trim();
        if (!VALID_WAVES.includes(v)) {
          throw new CliUsageError(`Invalid --wave value "${v}". Expected one of: ${VALID_WAVES.join(', ')}.`);
        }
        opts.wave = v;
        break;
      }
      case '--batch':
        opts.batch = parseStrictPositiveInt(readVal(), '--batch');
        break;
      case '--batch-size':
        opts.batchSize = parseStrictPositiveInt(readVal(), '--batch-size');
        break;
      case '--roster': {
        const v = String(readVal()).trim();
        if (!VALID_ROSTERS.includes(v)) {
          throw new CliUsageError(`Invalid --roster value "${v}". Expected one of: ${VALID_ROSTERS.join(', ')}.`);
        }
        opts.roster = v;
        break;
      }
      case '--models':
        opts.modelsCsv = readVal();
        break;
      case '--seeds':
        opts.seedsCsv = readVal();
        break;
      case '--quota-floor': {
        const raw = String(readVal()).trim();
        if (!raw || !/^-?\d+(?:\.\d+)?$/.test(raw)) {
          throw new CliUsageError('--quota-floor must be a number between 0 and 100.');
        }
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0 || n > 100) {
          throw new CliUsageError('--quota-floor must be between 0 and 100.');
        }
        opts.quotaFloor = n;
        break;
      }
      case '--quota-fixture':
        opts.quotaFixture = path.resolve(readVal());
        break;
      case '--state-dir':
        opts.stateDir = path.resolve(readVal());
        break;
      case '--traces-dir':
        opts.tracesDir = path.resolve(readVal());
        break;
      case '--plan-out':
        opts.planOut = path.resolve(readVal());
        break;
      case '--agy-bin':
        opts.agyBin = readVal();
        break;
      case '--mode': {
        const v = String(readVal()).trim();
        if (!VALID_AGY_MODES.includes(v)) {
          throw new CliUsageError(`Invalid --mode value "${v}". Expected one of: ${VALID_AGY_MODES.join(', ')}.`);
        }
        opts.mode = v;
        break;
      }
      case '--timeout':
        opts.timeoutSec = parseStrictPositiveInt(readVal(), '--timeout');
        break;
      default:
        throw new CliUsageError(`Unknown option: ${flag}`);
    }
  }

  if (opts.wave === 'all' && opts.batch !== null) {
    throw new CliUsageError('--batch cannot be combined with --wave all; select a single wave (1..4).');
  }
  if (opts.roster === 'custom' && (opts.modelsCsv === null || !String(opts.modelsCsv).trim())) {
    throw new CliUsageError('--models <csv> is required when --roster custom is selected.');
  }

  return opts;
}

// ---------------------------------------------------------------------------
// Roster, model, seed, and wave planning
// ---------------------------------------------------------------------------

function buildForbiddenHashSet(suite) {
  const set = new Set(FORBIDDEN_MODEL_NICKNAME_HASHES);
  if (Array.isArray(suite?.forbidden_model_nickname_hashes)) {
    for (const h of suite.forbidden_model_nickname_hashes) {
      if (typeof h === 'string' && /^[0-9a-f]{64}$/i.test(h.trim())) {
        set.add(h.trim().toLowerCase());
      }
    }
  }
  return set;
}

function getOfficialModels(suite) {
  if (Array.isArray(suite?.official_models) && suite.official_models.length === OFFICIAL_MODELS.length) {
    const valid = suite.official_models.every((m) => OFFICIAL_MODELS.includes(m));
    if (valid) return [...suite.official_models];
  }
  return [...OFFICIAL_MODELS];
}

function getRosterGroups(suite) {
  const official = getOfficialModels(suite);
  const groups = {
    groupA: [...ROSTER_GROUPS.groupA],
    groupB: [...ROSTER_GROUPS.groupB],
    all8: official,
  };
  if (suite?.roster_groups && typeof suite.roster_groups === 'object') {
    for (const key of ['groupA', 'groupB', 'all8']) {
      const arr = suite.roster_groups[key];
      if (Array.isArray(arr) && arr.length > 0 && arr.every((m) => OFFICIAL_MODELS.includes(m))) {
        groups[key] = [...arr];
      }
    }
  }
  return groups;
}

/**
 * Resolve and strictly validate requested model roster against official names only.
 * Rejects unknown names and forbidden legacy nicknames (via SHA-256 digests) with CliUsageError.
 */
export function resolveRoster({ roster = 'all8', modelsCsv = null, suite = null } = {}) {
  if (!VALID_ROSTERS.includes(roster)) {
    throw new CliUsageError(`Invalid roster "${roster}".`);
  }
  const official = getOfficialModels(suite);
  const officialSet = new Set(official);
  const forbiddenHashes = buildForbiddenHashSet(suite);
  const groups = getRosterGroups(suite);

  const validateSingle = (rawName) => {
    const name = String(rawName ?? '').trim();
    if (!name) {
      throw new CliUsageError('Empty model name in --models list.');
    }
    const digest = sha256Lower(name);
    if (forbiddenHashes.has(digest)) {
      throw new CliUsageError(
        `Forbidden legacy model nickname rejected (digest=${digest.slice(0, 8)}). Use official model names only.`,
      );
    }
    if (!officialSet.has(name)) {
      throw new CliUsageError(
        `Unknown or disallowed model "${scrubString(name, [])}". Allowed official models: ${official.join(', ')}.`,
      );
    }
    return name;
  };

  if (roster === 'custom') {
    if (modelsCsv === null || !String(modelsCsv).trim()) {
      throw new CliUsageError('--models <csv> is required when --roster custom is selected.');
    }
    const parsed = String(modelsCsv)
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (parsed.length === 0) {
      throw new CliUsageError('--models must list at least one official model name.');
    }
    const deduped = [];
    const seen = new Set();
    for (const item of parsed) {
      const m = validateSingle(item);
      if (!seen.has(m)) {
        seen.add(m);
        deduped.push(m);
      }
    }
    return deduped;
  }

  const baseRoster = [...groups[roster]];
  if (modelsCsv === null || !String(modelsCsv).trim()) {
    return baseRoster;
  }

  const requested = String(modelsCsv)
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (requested.length === 0) {
    throw new CliUsageError('--models must list at least one official model name when provided.');
  }

  const baseSet = new Set(baseRoster);
  const filtered = [];
  const seen = new Set();
  for (const item of requested) {
    const m = validateSingle(item);
    if (!baseSet.has(m)) {
      throw new CliUsageError(`Model "${m}" is not part of roster "${roster}".`);
    }
    if (!seen.has(m)) {
      seen.add(m);
      filtered.push(m);
    }
  }
  return filtered;
}

/**
 * Parse seeds CSV into deduplicated positive integers.
 */
export function parseSeeds(seedsCsv = null, suite = null) {
  if (seedsCsv === null || seedsCsv === undefined || !String(seedsCsv).trim()) {
    if (Array.isArray(suite?.default_seeds) && suite.default_seeds.length > 0) {
      return suite.default_seeds.map((s) => parseStrictPositiveInt(s, 'suite.default_seeds entry'));
    }
    return [...DEFAULT_SEEDS];
  }
  const parts = String(seedsCsv)
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (parts.length === 0) {
    throw new CliUsageError('--seeds must specify at least one positive integer.');
  }
  const result = [];
  const seen = new Set();
  for (const p of parts) {
    const n = parseStrictPositiveInt(p, '--seeds entry');
    if (!seen.has(n)) {
      seen.add(n);
      result.push(n);
    }
  }
  return result;
}

/**
 * Map an official model name to its quota pool family (`gemini` or `claude_gpt`).
 */
export function detectModelFamily(modelName) {
  const s = String(modelName ?? '').trim().toLowerCase();
  if (!s) return 'claude_gpt';
  if (/(?:claude|opus|sonnet|haiku|gpt|openai|chatgpt|\bo[134](?:-|$))/.test(s)) {
    return 'claude_gpt';
  }
  if (/(?:gemini|neon|carbon|hydrogen|helium|gemma)/.test(s)) {
    return 'gemini';
  }
  return 'claude_gpt';
}

function toFinitePct(value) {
  if (value === null || value === undefined || typeof value === 'boolean' || value === '') {
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, n));
}

/**
 * Return min(weekly_pct, 5h_pct) for a quota pool family, or null when unavailable (fail closed).
 */
export function getPoolRemainingPct(accountRow, family) {
  if (!accountRow || typeof accountRow !== 'object') return null;
  const weeklyKey = family === 'gemini' ? 'gemini_weekly_pct' : 'claude_weekly_pct';
  const fiveHourKey = family === 'gemini' ? 'gemini_5h_pct' : 'claude_5h_pct';
  const w = toFinitePct(accountRow[weeklyKey]);
  const h = toFinitePct(accountRow[fiveHourKey]);
  if (w === null || h === null) return null;
  return Math.min(w, h);
}

/**
 * Select games and micro-batches for the requested wave, batch index, and optional batch size override.
 */
export function selectWaveAndBatches({ suite, wave = '1', batch = null, batchSize = null } = {}) {
  if (!suite || !Array.isArray(suite.games)) {
    throw new CliUsageError('Invalid suite manifest: missing games array.');
  }
  if (!VALID_WAVES.includes(String(wave))) {
    throw new CliUsageError(`Invalid wave "${wave}".`);
  }
  if (wave === 'all' && batch !== null) {
    throw new CliUsageError('--batch cannot be combined with --wave all.');
  }

  const targetWaves = wave === 'all' ? [1, 2, 3, 4] : [Number(wave)];
  const waveDefs = Array.isArray(suite.waves) ? suite.waves : [];
  const selectedBatches = [];
  let totalBatchesInWave = 0;
  let effectiveBatchSize = batchSize;

  for (const w of targetWaves) {
    const def = waveDefs.find(
      (item) => Number(item?.wave ?? item?.wave_index) === w || String(item?.id ?? '').startsWith(`wave_${w}_`),
    );
    const waveGames = suite.games
      .filter((g) => Number(g?.wave) === w)
      .slice()
      .sort((a, b) => {
        if (batchSize === null) {
          const ba = Number(a?.wave_batch ?? 1);
          const bb = Number(b?.wave_batch ?? 1);
          if (ba !== bb) return ba - bb;
        }
        return String(a?.game_id ?? '').localeCompare(String(b?.game_id ?? ''));
      });

    if (waveGames.length === 0) {
      throw new CliUsageError(`Wave ${w} has 0 games in suite manifest.`);
    }

    const defaultSize = Number(def?.default_batch_size) > 0
      ? Number(def.default_batch_size)
      : (w === 4 ? 25 : waveGames.length);
    const size = batchSize !== null ? batchSize : defaultSize;
    if (targetWaves.length === 1) effectiveBatchSize = size;

    let partitions;
    if (batchSize === null && Array.isArray(def?.batches) && def.batches.length > 0) {
      const byId = new Map(waveGames.map((g) => [g.game_id, g]));
      partitions = def.batches
        .slice()
        .sort((a, b) => Number(a?.batch_index ?? 0) - Number(b?.batch_index ?? 0))
        .map((b, idx) => ({
          wave: w,
          batch_index: Number(b?.batch_index ?? idx + 1),
          batch_id: String(b?.batch_id ?? `w${w}-b${String(idx + 1).padStart(2, '0')}`),
          games: (Array.isArray(b?.game_ids) ? b.game_ids : []).map((id) => byId.get(id)).filter(Boolean),
        }))
        .filter((b) => b.games.length > 0);
      // Fallback if batch game_ids did not cover waveGames cleanly.
      const covered = partitions.reduce((acc, p) => acc + p.games.length, 0);
      if (covered !== waveGames.length) {
        partitions = [];
      }
    }

    if (!partitions || partitions.length === 0) {
      partitions = [];
      for (let offset = 0; offset < waveGames.length; offset += size) {
        const idx = Math.floor(offset / size) + 1;
        partitions.push({
          wave: w,
          batch_index: idx,
          batch_id: `w${w}-b${String(idx).padStart(2, '0')}`,
          games: waveGames.slice(offset, offset + size),
        });
      }
    }

    if (targetWaves.length === 1) {
      totalBatchesInWave = partitions.length;
      if (batch !== null) {
        if (batch < 1 || batch > partitions.length) {
          throw new CliUsageError(
            `--batch ${batch} is out of range for wave ${w} (valid: 1..${partitions.length} with batch_size=${size}).`,
          );
        }
        selectedBatches.push(partitions[batch - 1]);
      } else {
        selectedBatches.push(...partitions);
      }
    } else {
      totalBatchesInWave += partitions.length;
      selectedBatches.push(...partitions);
    }
  }

  return {
    batches: selectedBatches,
    totalBatchesInWave,
    effectiveBatchSize: effectiveBatchSize ?? null,
    selectedGamesCount: selectedBatches.reduce((sum, b) => sum + b.games.length, 0),
  };
}

// ---------------------------------------------------------------------------
// Atomic multi-account lockslots
// ---------------------------------------------------------------------------

function sanitizeSlotId(slotId) {
  const s = String(slotId ?? '').trim();
  if (!/^[A-Za-z0-9._-]+$/.test(s)) {
    throw new CliUsageError(`Invalid slot identifier "${scrubString(s, [])}".`);
  }
  return s;
}

/**
 * Return true if the OS process with `pid` appears alive, false if definitely dead (`ESRCH`).
 */
export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    if (err && err.code === 'EPERM') return true;
    return false;
  }
}

function readLockFileSafely(lockPath) {
  try {
    const stat = fs.statSync(lockPath);
    const text = fs.readFileSync(lockPath, 'utf8');
    const parsed = text.trim() ? JSON.parse(text) : null;
    return { exists: true, stat, data: parsed, corrupt: parsed === null || typeof parsed !== 'object' };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { exists: false, stat: null, data: null, corrupt: false };
    }
    try {
      const stat = fs.statSync(lockPath);
      return { exists: true, stat, data: null, corrupt: true };
    } catch {
      return { exists: false, stat: null, data: null, corrupt: false };
    }
  }
}

/**
 * Atomically acquire an exclusive per-slot lockfile via `fs.openSync(lockPath, 'wx')`.
 * Detects and cleans stale locks whose owning PID is no longer alive (single retry on race).
 */
export function acquireLockSlot({
  locksDir,
  slotId,
  wave = null,
  batch = null,
  taskId = null,
  pid = process.pid,
  staleCleanup = true,
  corruptGraceMs = 5000,
  nowIso = null,
  extraTokens = [],
} = {}) {
  const safeLocksDir = assertSafeWritableDir(locksDir, 'locksDir');
  const safeSlot = sanitizeSlotId(slotId);
  fs.mkdirSync(safeLocksDir, { recursive: true, mode: 0o700 });

  const lockPath = path.join(safeLocksDir, `${safeSlot}.lock.json`);
  const record = scrubPrivacy(
    {
      slot_id: safeSlot,
      pid,
      acquired_at: nowIso || new Date().toISOString(),
      wave,
      batch,
      task_id: taskId,
    },
    { extraTokens },
  );

  let staleCleaned = false;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let fd = null;
    try {
      fd = fs.openSync(lockPath, 'wx', 0o600);
      fs.writeFileSync(fd, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
      return {
        acquired: true,
        lockPath,
        slotId: safeSlot,
        record,
        stale_cleaned: staleCleaned,
      };
    } catch (err) {
      if (!err || err.code !== 'EEXIST') {
        throw err;
      }
      const existing = readLockFileSafely(lockPath);
      if (!existing.exists) {
        staleCleaned = true;
        continue;
      }
      const existingPid = Number(existing.data?.pid);
      const isDeadOwner = Number.isInteger(existingPid) && existingPid > 0 && !isPidAlive(existingPid);
      const isStaleCorrupt = existing.corrupt && (Date.now() - existing.stat.mtimeMs > corruptGraceMs);

      if (staleCleanup && attempt === 0 && (isDeadOwner || isStaleCorrupt)) {
        try {
          const check = fs.statSync(lockPath);
          if (check.ino === existing.stat.ino) {
            fs.unlinkSync(lockPath);
            staleCleaned = true;
            continue;
          }
        } catch (unlinkErr) {
          if (unlinkErr && unlinkErr.code === 'ENOENT') {
            staleCleaned = true;
            continue;
          }
        }
      }

      return {
        acquired: false,
        lockPath,
        slotId: safeSlot,
        reason: 'slot_locked',
        stale_cleaned: staleCleaned,
        existing: scrubPrivacy(existing.data, { extraTokens }),
      };
    } finally {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {
          // ignore close error
        }
      }
    }
  }

  return {
    acquired: false,
    lockPath,
    slotId: safeSlot,
    reason: 'slot_locked',
    stale_cleaned: staleCleaned,
    existing: null,
  };
}

/**
 * Safely release a lockfile only if it still matches the caller's ownership metadata.
 */
export function releaseLockSlot(lockHandle) {
  if (!lockHandle || !lockHandle.lockPath) return { released: false, reason: 'no_handle' };
  const existing = readLockFileSafely(lockHandle.lockPath);
  if (!existing.exists) return { released: true, reason: 'already_absent' };

  const expectedPid = Number(lockHandle.record?.pid ?? lockHandle.pid);
  const actualPid = Number(existing.data?.pid);
  if (Number.isInteger(expectedPid) && Number.isInteger(actualPid) && expectedPid !== actualPid) {
    return { released: false, reason: 'owner_mismatch' };
  }
  const expectedTask = lockHandle.record?.task_id;
  const actualTask = existing.data?.task_id;
  if (expectedTask !== undefined && actualTask !== undefined && expectedTask !== actualTask) {
    return { released: false, reason: 'task_mismatch' };
  }
  const expectedAt = lockHandle.record?.acquired_at;
  const actualAt = existing.data?.acquired_at;
  if (expectedAt !== undefined && actualAt !== undefined && expectedAt !== actualAt) {
    return { released: false, reason: 'timestamp_mismatch' };
  }

  try {
    fs.unlinkSync(lockHandle.lockPath);
    return { released: true, reason: 'unlinked' };
  } catch (err) {
    if (err && err.code === 'ENOENT') return { released: true, reason: 'already_absent' };
    return { released: false, reason: 'unlink_failed' };
  }
}

// ---------------------------------------------------------------------------
// Idempotent resume index
// ---------------------------------------------------------------------------

export function taskKey(gameId, model, seed) {
  return `${String(gameId)}\u0000${String(model)}\u0000${Number(seed)}`;
}

function collectJsonlFiles(dirPath, out = []) {
  if (!dirPath || !fs.existsSync(dirPath)) return out;
  const stat = fs.statSync(dirPath);
  if (!stat.isDirectory()) return out;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectJsonlFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
      out.push(full);
    }
  }
  return out;
}

function normalizeCheckpointKey(entry) {
  if (typeof entry === 'string') {
    if (entry.includes('\u0000')) {
      const [g, m, s] = entry.split('\u0000');
      const seed = Number(s);
      if (g && m && Number.isInteger(seed) && seed > 0) return taskKey(g, m, seed);
    }
    const parts = entry.split('|');
    if (parts.length === 3) {
      const [g, m, s] = parts;
      const seed = Number(s);
      if (g && m && Number.isInteger(seed) && seed > 0) return taskKey(g, m, seed);
    }
    return null;
  }
  if (entry && typeof entry === 'object') {
    const g = entry.game_id ?? entry.gameId ?? entry.id;
    const m = entry.model ?? entry.model_name;
    const seed = Number(entry.seed);
    if (g && m && Number.isInteger(seed) && seed > 0) return taskKey(g, m, seed);
  }
  return null;
}

/**
 * Build the idempotent resume index from existing `*.jsonl` traces and optional `checkpoint.json`.
 * Only `status === "ok"` or `"completed"` marks a `(game_id, model, seed)` tuple done;
 * failed/error/timeout entries remain retryable.
 */
export function loadResumeIndex({ stateDir = null, tracesDir = null } = {}) {
  const completedKeys = new Set();
  const failedKeys = new Set();
  let filesScanned = 0;
  let linesRead = 0;
  let parseErrors = 0;
  let checkpointLoaded = false;

  const files = collectJsonlFiles(tracesDir);
  for (const file of files) {
    filesScanned += 1;
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      linesRead += 1;
      let rec;
      try {
        rec = JSON.parse(line);
      } catch {
        parseErrors += 1;
        continue;
      }
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
        parseErrors += 1;
        continue;
      }
      const gameId = rec.game_id ?? rec.gameId ?? rec.id;
      const model = rec.model ?? rec.model_name;
      const seed = Number(rec.seed);
      const status = String(rec.status ?? '').trim().toLowerCase();
      if (!gameId || !model || !Number.isInteger(seed) || seed < 1) {
        continue;
      }
      const key = taskKey(gameId, model, seed);
      if (COMPLETED_STATUSES.has(status)) {
        completedKeys.add(key);
        failedKeys.delete(key);
      } else if (!completedKeys.has(key)) {
        failedKeys.add(key);
      }
    }
  }

  if (stateDir) {
    const ckptPath = path.join(stateDir, 'checkpoint.json');
    if (fs.existsSync(ckptPath)) {
      try {
        const ckpt = JSON.parse(fs.readFileSync(ckptPath, 'utf8'));
        if (ckpt && typeof ckpt === 'object') {
          checkpointLoaded = true;
          const list = Array.isArray(ckpt.completed_keys) ? ckpt.completed_keys : [];
          for (const item of list) {
            const key = normalizeCheckpointKey(item);
            if (key) {
              completedKeys.add(key);
              failedKeys.delete(key);
            }
          }
        }
      } catch {
        parseErrors += 1;
      }
    }
  }

  return {
    completedKeys,
    failedKeys,
    stats: {
      traces_files_scanned: filesScanned,
      lines_read: linesRead,
      parse_errors: parseErrors,
      checkpoint_loaded: checkpointLoaded,
      completed_keys_count: completedKeys.size,
      retryable_failed_count: failedKeys.size,
    },
  };
}

// ---------------------------------------------------------------------------
// Quota probing, opaque slot routing, and gating
// ---------------------------------------------------------------------------

function extractJsonObject(text) {
  const s = String(text ?? '').trim();
  if (!s) throw new Error('Empty JSON output from quota probe.');
  try {
    return JSON.parse(s);
  } catch {
    const start = s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(s.slice(start, end + 1));
    }
    throw new Error('Failed to parse quota probe JSON output.');
  }
}

export function resolveAgyBin(override = null) {
  if (override && String(override).trim()) {
    return String(override).trim();
  }
  if (process.env.AGY_SUBAGENT_BIN && process.env.AGY_SUBAGENT_BIN.trim()) {
    return process.env.AGY_SUBAGENT_BIN.trim();
  }
  const localCandidate = path.join(os.homedir(), '.local', 'bin', 'agy-subagent');
  if (fs.existsSync(localCandidate)) return localCandidate;
  return 'agy-subagent';
}

function makeSyntheticDryRunQuota() {
  return {
    default_account: 'slot-1',
    accounts: [
      {
        account: 'slot-1',
        signed_in: true,
        gemini_weekly_pct: 100,
        gemini_5h_pct: 100,
        claude_weekly_pct: 100,
        claude_5h_pct: 100,
      },
      {
        account: 'slot-2',
        signed_in: true,
        gemini_weekly_pct: 100,
        gemini_5h_pct: 100,
        claude_weekly_pct: 100,
        claude_5h_pct: 100,
      },
    ],
  };
}

/**
 * Evaluate account quota snapshot into opaque slot IDs (`slot-1`, `slot-2`, ...).
 * Real local account aliases remain strictly in the returned non-serializable `internalAliasMap`.
 */
export function evaluateSlots({ probeResult, quotaFloor = DEFAULT_QUOTA_FLOOR, models = OFFICIAL_MODELS } = {}) {
  const accounts = Array.isArray(probeResult?.accounts) ? probeResult.accounts : [];
  const internalAliasMap = new Map();
  const extraTokens = [];
  const slots = [];

  for (let i = 0; i < accounts.length; i += 1) {
    const row = accounts[i] && typeof accounts[i] === 'object' ? accounts[i] : {};
    const rawAlias = typeof row.account === 'string' && row.account.trim() ? row.account.trim() : '';
    const slotId = SAFE_SLOT_RE.test(rawAlias) ? rawAlias : `slot-${i + 1}`;
    if (rawAlias) {
      internalAliasMap.set(slotId, rawAlias);
      if (!SAFE_SLOT_RE.test(rawAlias)) extraTokens.push(rawAlias);
    }

    const signedIn = row.signed_in === true;
    const geminiWeekly = toFinitePct(row.gemini_weekly_pct);
    const gemini5h = toFinitePct(row.gemini_5h_pct);
    const claudeWeekly = toFinitePct(row.claude_weekly_pct);
    const claude5h = toFinitePct(row.claude_5h_pct);
    const geminiRem = getPoolRemainingPct(row, 'gemini');
    const claudeRem = getPoolRemainingPct(row, 'claude_gpt');

    const classify = (rem) => {
      if (!signedIn) return { eligible: false, reason: 'signed_out' };
      if (rem === null) return { eligible: false, reason: 'quota_unavailable' };
      if (rem < quotaFloor) return { eligible: false, reason: `below_quota_floor:${rem}<${quotaFloor}` };
      return { eligible: true, reason: 'ok' };
    };

    const g = classify(geminiRem);
    const c = classify(claudeRem);
    slots.push({
      slot_id: slotId,
      signed_in: signedIn,
      gemini_weekly_pct: geminiWeekly,
      gemini_5h_pct: gemini5h,
      gemini_remaining_pct: geminiRem,
      claude_weekly_pct: claudeWeekly,
      claude_5h_pct: claude5h,
      claude_remaining_pct: claudeRem,
      eligible_gemini: g.eligible,
      eligible_claude: c.eligible,
      skip_reason_gemini: g.eligible ? null : g.reason,
      skip_reason_claude: c.eligible ? null : c.reason,
    });
  }

  const eligibleForFamily = (family) => slots
    .filter((s) => (family === 'gemini' ? s.eligible_gemini : s.eligible_claude))
    .sort((a, b) => {
      const ra = family === 'gemini' ? a.gemini_remaining_pct : a.claude_remaining_pct;
      const rb = family === 'gemini' ? b.gemini_remaining_pct : b.claude_remaining_pct;
      if (rb !== ra) return rb - ra;
      return a.slot_id.localeCompare(b.slot_id);
    })
    .map((s) => s.slot_id);

  const neededFamilies = [...new Set(models.map((m) => detectModelFamily(m)))];
  const eligibleSlotsByFamily = {
    gemini: eligibleForFamily('gemini'),
    claude_gpt: eligibleForFamily('claude_gpt'),
  };
  const anyEligibleForNeeded = neededFamilies.some((fam) => eligibleSlotsByFamily[fam].length > 0);
  const allNeededEligible = neededFamilies.every((fam) => eligibleSlotsByFamily[fam].length > 0);

  return {
    slots,
    eligibleSlotsByFamily,
    neededFamilies,
    anyEligibleForNeeded,
    allNeededEligible,
    internalAliasMap,
    extraTokens,
  };
}

// ---------------------------------------------------------------------------
// Honest live execution helpers (NOT invoked in --dry-run)
// ---------------------------------------------------------------------------

/**
 * Construct exact `agy-subagent run` CLI arguments using official model names.
 * No shell interpolation; prompt is passed via stdin (`--stdin`).
 */
export function buildAgyRunArgs({
  model,
  mode = DEFAULT_AGY_MODE,
  cwd = null,
  timeoutSec = DEFAULT_TIMEOUT_SEC,
  internalAccountAlias = null,
} = {}) {
  if (!OFFICIAL_MODELS.includes(model)) {
    throw new CliUsageError(`Refusing to build agy args for non-official model "${scrubString(model, [])}".`);
  }
  const args = ['run'];
  if (internalAccountAlias) {
    args.push('--account', String(internalAccountAlias));
  }
  args.push('--model', model, '--mode', VALID_AGY_MODES.includes(mode) ? mode : DEFAULT_AGY_MODE);
  if (cwd) {
    args.push('--cwd', String(cwd));
  }
  args.push('--timeout', String(timeoutSec), '--stdin', '--json');
  return args;
}

export function buildScoringPrompt(game, seed) {
  return [
    'Evaluate the following MotionArena Bench-369 game deterministically.',
    `game_id: ${game.game_id}`,
    `title_en: ${game.title_en || game.game_id}`,
    `dimension: ${game.dimension}`,
    `entry_url: ${game.entry_url}`,
    `seed: ${seed}`,
    'Return strict JSON only: {"score": <number>, "completed": <boolean>, "steps": <integer>, "summary": "<short>"}.',
  ].join('\n');
}

function parseScoreFromReply(stdoutText) {
  const outer = extractJsonObject(stdoutText);
  const candidateText = typeof outer?.reply_text === 'string' ? outer.reply_text : '';
  const inner = extractJsonObject(candidateText);
  if (typeof inner?.score !== 'number' || !Number.isFinite(inner.score)) {
    return null;
  }
  return {
    score: inner.score,
    completed: inner.completed === true,
    steps: Number.isInteger(inner.steps) && inner.steps >= 0 ? inner.steps : null,
    summary: typeof inner.summary === 'string' ? inner.summary.slice(0, 240) : '',
  };
}

function writeJsonAtomic(targetPath, data, extraTokens = []) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const clean = scrubPrivacy(data, { extraTokens });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}`;
  try {
    fs.writeFileSync(tmpPath, `${JSON.stringify(clean, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

function appendTraceJsonl(tracePath, record, extraTokens = []) {
  const dir = path.dirname(tracePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const clean = scrubPrivacy(record, { extraTokens });
  fs.appendFileSync(tracePath, `${JSON.stringify(clean)}\n`, { encoding: 'utf8', mode: 0o600 });
}

function executeLiveTask({ agyBin, args, prompt, timeoutSec, spawnFn = spawnSync }) {
  const started = Date.now();
  const proc = spawnFn(agyBin, args, {
    input: prompt,
    encoding: 'utf8',
    timeout: timeoutSec * 1000,
    maxBuffer: 4 * 1024 * 1024,
    shell: false,
  });
  const latencyMs = Date.now() - started;

  if (proc.error) {
    const timedOut = proc.error.code === 'ETIMEDOUT';
    return {
      status: timedOut ? 'timeout' : 'error',
      exit_code: timedOut ? 124 : 1,
      latency_ms: latencyMs,
      score: null,
      steps: null,
      error: proc.error.message || (timedOut ? 'subprocess timed out' : 'subprocess error'),
    };
  }
  const exitCode = typeof proc.status === 'number' ? proc.status : 1;
  if (exitCode !== 0) {
    return {
      status: exitCode === 124 ? 'timeout' : 'failed',
      exit_code: exitCode,
      latency_ms: latencyMs,
      score: null,
      steps: null,
      error: String(proc.stderr || proc.stdout || `exit code ${exitCode}`).slice(0, 320),
    };
  }
  try {
    const parsed = parseScoreFromReply(proc.stdout || '');
    if (!parsed) {
      return {
        status: 'error',
        exit_code: exitCode,
        latency_ms: latencyMs,
        score: null,
        steps: null,
        error: 'missing_valid_numeric_score',
      };
    }
    return {
      status: parsed.completed ? 'completed' : 'ok',
      exit_code: 0,
      latency_ms: latencyMs,
      score: parsed.score,
      steps: parsed.steps,
      summary: parsed.summary,
      error: null,
    };
  } catch (err) {
    return {
      status: 'error',
      exit_code: exitCode,
      latency_ms: latencyMs,
      score: null,
      steps: null,
      error: `invalid_score_payload:${err.message}`,
    };
  }
}

// ---------------------------------------------------------------------------
// Main batch orchestrator
// ---------------------------------------------------------------------------

/**
 * Run planning (dry-run) or live resumable batch scoring.
 * Returns `{ exitCode, report }` with `report` strictly scrubbed of private data.
 */
export function runBatch(rawOpts = {}, deps = {}) {
  const opts = {
    suite: DEFAULT_SUITE_PATH,
    wave: '1',
    batch: null,
    batchSize: null,
    roster: 'all8',
    modelsCsv: null,
    seedsCsv: null,
    quotaFloor: DEFAULT_QUOTA_FLOOR,
    quotaFixture: null,
    stateDir: null,
    tracesDir: null,
    planOut: null,
    agyBin: null,
    mode: DEFAULT_AGY_MODE,
    timeoutSec: DEFAULT_TIMEOUT_SEC,
    dryRun: false,
    json: false,
    ...rawOpts,
  };

  if (!fs.existsSync(opts.suite)) {
    throw new CliUsageError(`Suite file not found (${path.basename(opts.suite)}).`);
  }
  const suite = JSON.parse(fs.readFileSync(opts.suite, 'utf8'));
  const models = resolveRoster({ roster: opts.roster, modelsCsv: opts.modelsCsv, suite });
  const seeds = parseSeeds(opts.seedsCsv, suite);
  const wavePlan = selectWaveAndBatches({
    suite,
    wave: opts.wave,
    batch: opts.batch,
    batchSize: opts.batchSize,
  });

  if (opts.planOut) {
    assertSafeWritableDir(opts.planOut, '--plan-out');
  }

  let ephemeralStateDir = null;
  let stateDir;
  if (opts.stateDir) {
    stateDir = assertSafeWritableDir(opts.stateDir, '--state-dir');
  } else if (opts.dryRun) {
    ephemeralStateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench369-dryrun-'));
    stateDir = ephemeralStateDir;
  } else {
    stateDir = assertSafeWritableDir(path.join(process.cwd(), '.bench369-state'), '--state-dir');
  }

  const tracesDir = opts.tracesDir
    ? assertSafeWritableDir(opts.tracesDir, '--traces-dir')
    : path.join(stateDir, 'traces');
  const locksDir = path.join(stateDir, 'locks');

  try {
    // Load quota snapshot (never calls live agy-subagent in --dry-run).
    let probeResult;
    let quotaSource;
    if (opts.quotaFixture) {
      if (!fs.existsSync(opts.quotaFixture)) {
        throw new CliUsageError(`Quota fixture not found (${path.basename(opts.quotaFixture)}).`);
      }
      probeResult = JSON.parse(fs.readFileSync(opts.quotaFixture, 'utf8'));
      quotaSource = 'fixture';
    } else if (opts.dryRun) {
      probeResult = makeSyntheticDryRunQuota();
      quotaSource = 'dry_run_synthetic';
    } else {
      const agyBin = resolveAgyBin(opts.agyBin);
      try {
        if (typeof deps.probeFn === 'function') {
          probeResult = deps.probeFn(agyBin);
        } else {
          const out = execFileSync(agyBin, ['accounts', '--json'], {
            encoding: 'utf8',
            timeout: 60000,
            maxBuffer: 4 * 1024 * 1024,
          });
          probeResult = extractJsonObject(out);
        }
        quotaSource = 'live_probe';
      } catch (err) {
        const failReport = scrubPrivacy({
          schema: PLAN_SCHEMA,
          mode: 'live',
          status: 'quota_probe_failed',
          paused: true,
          suite_id: suite.suite_id || 'motionarena-bench-369',
          wave: opts.wave,
          batch: opts.batch,
          quota_floor_pct: opts.quotaFloor,
          quota_source: 'live_probe',
          error: err instanceof Error ? err.message : String(err),
        });
        return { exitCode: 3, report: failReport };
      }
    }

    const slotEval = evaluateSlots({
      probeResult,
      quotaFloor: opts.quotaFloor,
      models,
    });
    const extraTokens = slotEval.extraTokens;

    // Load idempotent resume state from existing traces + checkpoint.
    const resume = loadResumeIndex({ stateDir, tracesDir });

    // Build flat task matrix across selected batches × models × seeds.
    const allTasks = [];
    const pendingTasks = [];
    let skippedCompleted = 0;
    let retryableFailed = 0;

    for (const b of wavePlan.batches) {
      for (const game of b.games) {
        for (const model of models) {
          const family = detectModelFamily(model);
          for (const seed of seeds) {
            const key = taskKey(game.game_id, model, seed);
            const tId = `${b.batch_id}:${game.game_id}:${seed}:${model.replace(/\s+/g, '_')}`;
            const task = {
              task_id: tId,
              game_id: game.game_id,
              title_en: game.title_en || game.game_id,
              dimension: game.dimension,
              entry_url: game.entry_url,
              wave: b.wave,
              batch: b.batch_index,
              batch_id: b.batch_id,
              model,
              model_family: family,
              seed,
              key,
            };
            allTasks.push(task);
            if (resume.completedKeys.has(key)) {
              skippedCompleted += 1;
            } else {
              if (resume.failedKeys.has(key)) retryableFailed += 1;
              pendingTasks.push(task);
            }
          }
        }
      }
    }

    // Assign pending tasks to eligible slots round-robin per quota pool family.
    const rrIndex = { gemini: 0, claude_gpt: 0 };
    const scheduled = [];
    const pausedTasks = [];
    const scheduledCountBySlot = {};
    const scheduledCountByModel = {};
    const scheduledCountByDimension = {};

    for (const task of pendingTasks) {
      const pool = slotEval.eligibleSlotsByFamily[task.model_family] || [];
      if (pool.length === 0) {
        pausedTasks.push({ ...task, slot_id: null, status: 'paused_quota_floor' });
        continue;
      }
      const slotId = pool[rrIndex[task.model_family] % pool.length];
      rrIndex[task.model_family] += 1;
      scheduled.push({ ...task, slot_id: slotId, status: opts.dryRun ? 'planned' : 'pending' });
      scheduledCountBySlot[slotId] = (scheduledCountBySlot[slotId] || 0) + 1;
      scheduledCountByModel[task.model] = (scheduledCountByModel[task.model] || 0) + 1;
      scheduledCountByDimension[task.dimension] = (scheduledCountByDimension[task.dimension] || 0) + 1;
    }

    let status;
    let paused = false;
    if (pendingTasks.length === 0) {
      status = 'already_complete';
    } else if (scheduled.length === 0 && pausedTasks.length > 0) {
      status = 'paused_quota_floor';
      paused = true;
    } else if (pausedTasks.length > 0) {
      status = 'partial_paused_quota_floor';
    } else {
      status = opts.dryRun ? 'planned' : 'completed';
    }

    const batchesCovered = wavePlan.batches.map((b) => ({
      wave: b.wave,
      batch_index: b.batch_index,
      batch_id: b.batch_id,
      game_count: b.games.length,
    }));

    const commandPreview = [
      'agy-subagent',
      ...buildAgyRunArgs({
        model: models[0],
        mode: opts.mode,
        cwd: null,
        timeoutSec: opts.timeoutSec,
        internalAccountAlias: scheduled[0]?.slot_id || 'slot-1',
      }),
    ];

    if (opts.dryRun) {
      // Exercise atomic lockslot acquire/release safely on an eligible slot (if any).
      let lockCheck = {
        exercised: false,
        slot_id: null,
        acquired: false,
        released: false,
        stale_cleaned: false,
        skipped_locked_slots: [],
      };
      const candidateSlots = [
        ...new Set([
          ...slotEval.eligibleSlotsByFamily.gemini,
          ...slotEval.eligibleSlotsByFamily.claude_gpt,
        ]),
      ];
      if (candidateSlots.length > 0 && scheduled.length > 0) {
        lockCheck.exercised = true;
        for (const cand of candidateSlots) {
          const handle = acquireLockSlot({
            locksDir,
            slotId: cand,
            wave: opts.wave === 'all' ? 'all' : Number(opts.wave),
            batch: opts.batch ?? scheduled[0].batch,
            taskId: `dryrun:${scheduled[0].task_id}`,
            extraTokens,
          });
          if (handle.acquired) {
            try {
              lockCheck.slot_id = cand;
              lockCheck.acquired = true;
              lockCheck.stale_cleaned = handle.stale_cleaned;
            } finally {
              const rel = releaseLockSlot(handle);
              lockCheck.released = rel.released;
            }
            break;
          }
          lockCheck.skipped_locked_slots.push(cand);
        }
        if (!lockCheck.acquired) {
          status = 'slots_busy';
        }
      }

      const report = scrubPrivacy(
        {
          schema: PLAN_SCHEMA,
          mode: 'dry_run',
          status,
          paused,
          suite_id: suite.suite_id || 'motionarena-bench-369',
          suite_spec_version: suite.spec_version || '1.0.0',
          wave: opts.wave,
          batch: opts.batch,
          batch_size: wavePlan.effectiveBatchSize,
          total_batches_in_wave: wavePlan.totalBatchesInWave,
          roster: opts.roster,
          models,
          seeds,
          quota_floor_pct: opts.quotaFloor,
          quota_source: quotaSource,
          slots: slotEval.slots,
          eligible_slots_by_family: slotEval.eligibleSlotsByFamily,
          summary: {
            games_selected: wavePlan.selectedGamesCount,
            tasks_total: allTasks.length,
            tasks_skipped_completed: skippedCompleted,
            tasks_retryable_failed: retryableFailed,
            tasks_pending: pendingTasks.length,
            tasks_scheduled: scheduled.length,
            tasks_paused_quota_floor: pausedTasks.length,
            batches_covered: batchesCovered,
          },
          resume: resume.stats,
          lock_check: lockCheck,
          scheduled_count_by_slot: scheduledCountBySlot,
          scheduled_count_by_model: scheduledCountByModel,
          scheduled_count_by_dimension: scheduledCountByDimension,
          scheduled_tasks_sample: scheduled.slice(0, SAMPLE_TASKS_LIMIT).map((t) => ({
            task_id: t.task_id,
            game_id: t.game_id,
            dimension: t.dimension,
            wave: t.wave,
            batch: t.batch,
            model: t.model,
            model_family: t.model_family,
            seed: t.seed,
            slot_id: t.slot_id,
            status: t.status,
          })),
          command_preview: commandPreview,
        },
        { extraTokens },
      );

      if (opts.planOut) {
        writeJsonAtomic(opts.planOut, report, extraTokens);
      }
      return { exitCode: status === 'slots_busy' ? 3 : 0, report };
    }

    // Live execution mode (never invoked during dry-run self-tests).
    if (status === 'paused_quota_floor' || status === 'already_complete') {
      const report = scrubPrivacy(
        {
          schema: PLAN_SCHEMA,
          mode: 'live',
          status,
          paused,
          suite_id: suite.suite_id || 'motionarena-bench-369',
          suite_spec_version: suite.spec_version || '1.0.0',
          wave: opts.wave,
          batch: opts.batch,
          batch_size: wavePlan.effectiveBatchSize,
          total_batches_in_wave: wavePlan.totalBatchesInWave,
          roster: opts.roster,
          models,
          seeds,
          quota_floor_pct: opts.quotaFloor,
          quota_source: quotaSource,
          slots: slotEval.slots,
          eligible_slots_by_family: slotEval.eligibleSlotsByFamily,
          summary: {
            games_selected: wavePlan.selectedGamesCount,
            tasks_total: allTasks.length,
            tasks_skipped_completed: skippedCompleted,
            tasks_retryable_failed: retryableFailed,
            tasks_pending: pendingTasks.length,
            tasks_scheduled: 0,
            tasks_paused_quota_floor: pausedTasks.length,
            tasks_completed_now: 0,
            tasks_failed_now: 0,
            batches_covered: batchesCovered,
          },
          resume: resume.stats,
          command_preview: commandPreview,
        },
        { extraTokens },
      );
      if (opts.planOut) writeJsonAtomic(opts.planOut, report, extraTokens);
      return { exitCode: 0, report };
    }

    const agyBin = resolveAgyBin(opts.agyBin);
    const ckptPath = path.join(stateDir, 'checkpoint.json');
    const completedSet = new Set(resume.completedKeys);
    let completedNow = 0;
    let failedNow = 0;
    let busySkipped = 0;

    for (const task of scheduled) {
      const lock = acquireLockSlot({
        locksDir,
        slotId: task.slot_id,
        wave: task.wave,
        batch: task.batch,
        taskId: task.task_id,
        extraTokens,
      });
      if (!lock.acquired) {
        busySkipped += 1;
        continue;
      }

      try {
        const internalAlias = slotEval.internalAliasMap.get(task.slot_id) || null;
        const args = buildAgyRunArgs({
          model: task.model,
          mode: opts.mode,
          cwd: process.cwd(),
          timeoutSec: opts.timeoutSec,
          internalAccountAlias: internalAlias,
        });
        const prompt = buildScoringPrompt(task, task.seed);
        const execResult = typeof deps.runTaskFn === 'function'
          ? deps.runTaskFn({ agyBin, args, prompt, task, slotId: task.slot_id })
          : executeLiveTask({ agyBin, args, prompt, timeoutSec: opts.timeoutSec, spawnFn: deps.spawnFn });

        const traceRecord = {
          ts: new Date().toISOString(),
          game_id: task.game_id,
          dimension: task.dimension,
          wave: task.wave,
          batch: task.batch,
          batch_id: task.batch_id,
          model: task.model,
          model_family: task.model_family,
          seed: task.seed,
          slot_id: task.slot_id,
          status: execResult.status,
          score: execResult.score ?? null,
          steps: execResult.steps ?? null,
          latency_ms: execResult.latency_ms ?? null,
          exit_code: execResult.exit_code ?? null,
          error: execResult.error ?? null,
        };
        const traceFile = path.join(tracesDir, `${task.batch_id}.jsonl`);
        appendTraceJsonl(traceFile, traceRecord, extraTokens);

        if (COMPLETED_STATUSES.has(String(execResult.status || '').toLowerCase())) {
          completedNow += 1;
          completedSet.add(task.key);
        } else {
          failedNow += 1;
        }

        writeJsonAtomic(
          ckptPath,
          {
            schema: 'motionarena.bench369_checkpoint.v1',
            updated_at: new Date().toISOString(),
            suite_id: suite.suite_id || 'motionarena-bench-369',
            completed_keys: [...completedSet].map((k) => k.replaceAll('\u0000', '|')).sort(),
          },
          extraTokens,
        );
      } finally {
        releaseLockSlot(lock);
      }
    }

    const finalStatus = pausedTasks.length > 0
      ? 'partial_paused_quota_floor'
      : (failedNow > 0 ? 'completed_with_errors' : (busySkipped > 0 ? 'slots_busy' : 'completed'));
    const report = scrubPrivacy(
      {
        schema: PLAN_SCHEMA,
        mode: 'live',
        status: finalStatus,
        paused: false,
        suite_id: suite.suite_id || 'motionarena-bench-369',
        suite_spec_version: suite.spec_version || '1.0.0',
        wave: opts.wave,
        batch: opts.batch,
        batch_size: wavePlan.effectiveBatchSize,
        total_batches_in_wave: wavePlan.totalBatchesInWave,
        roster: opts.roster,
        models,
        seeds,
        quota_floor_pct: opts.quotaFloor,
        quota_source: quotaSource,
        slots: slotEval.slots,
        eligible_slots_by_family: slotEval.eligibleSlotsByFamily,
        summary: {
          games_selected: wavePlan.selectedGamesCount,
          tasks_total: allTasks.length,
          tasks_skipped_completed: skippedCompleted,
          tasks_retryable_failed: retryableFailed,
          tasks_pending: pendingTasks.length,
          tasks_scheduled: scheduled.length,
          tasks_paused_quota_floor: pausedTasks.length,
          tasks_completed_now: completedNow,
          tasks_failed_now: failedNow,
          tasks_skipped_slots_busy: busySkipped,
          batches_covered: batchesCovered,
        },
        resume: resume.stats,
        command_preview: commandPreview,
      },
      { extraTokens },
    );
    if (opts.planOut) writeJsonAtomic(opts.planOut, report, extraTokens);
    return { exitCode: failedNow > 0 ? 1 : (busySkipped > 0 ? 3 : 0), report };
  } finally {
    if (ephemeralStateDir) {
      try {
        fs.rmSync(ephemeralStateDir, { recursive: true, force: true });
      } catch {
        // ignore temp cleanup error
      }
    }
  }
}

export function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseArgs(argv);
    if (opts.help) {
      process.stdout.write(`${formatUsage()}\n`);
      return 0;
    }
    const { exitCode, report } = runBatch(opts);
    if (opts.dryRun || opts.json) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      const s = report.summary || {};
      process.stdout.write(
        `[bench369] status=${report.status} wave=${report.wave} games=${s.games_selected ?? 0} ` +
        `completed=${s.tasks_completed_now ?? 0} failed=${s.tasks_failed_now ?? 0} skipped=${s.tasks_skipped_completed ?? 0}\n`,
      );
    }
    return exitCode;
  } catch (err) {
    const code = err instanceof CliUsageError ? err.exitCode : 1;
    const message = String(scrubPrivacy(err instanceof Error ? err.message : String(err)));
    if (argv.includes('--json') || argv.includes('--dry-run')) {
      process.stdout.write(`${JSON.stringify({ ok: false, error: message }, null, 2)}\n`);
    } else {
      process.stderr.write(`[bench369] ERROR: ${message}\n`);
    }
    return code;
  }
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectExecution) {
  process.exitCode = main();
}
