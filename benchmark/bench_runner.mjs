#!/usr/bin/env node
/**
 * MotionArena-Bench v1.0 — Concurrent Batch Benchmark Runner CLI
 * Zero external npm dependencies (Node.js ESM stdlib only).
 *
 * Emits standardized `motionarena.bench_run.v1` JSONL traces under `benchmark/runs/<run-id>/`
 * and invokes `python3 benchmark/openskill_scorer.py` to refresh `leaderboard.json` & `leaderboard_data.js`.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '..');

export const TRACE_SCHEMA = 'motionarena.bench_run.v1';
export const DEFAULT_SUITE_REL = 'benchmark/benchmark_suite.v1.json';
export const DEFAULT_MODELS = [
  'Qwen4-Max',
  'Qwen4-35B',
  'DeepSeek-V4.1-Flash',
  'DeepSeek-V4-Pro',
  'GLM-5.4',
];
export const DEFAULT_HARNESSES = [
  'zero-shot',
  'react',
  'workflow',
  'plan-execute',
  'reflexion',
];
export const DEFAULT_ENDPOINT = 'http://127.0.0.1:3425/v1/chat/completions';
export const DEFAULT_CONCURRENCY = 4;
export const DEFAULT_MAX_RETRIES = 3;
export const MIN_LIVE_MAGPIE_MAX_TOKENS = 512;

export const MAGPIE_MODEL_ALIASES = Object.freeze({
  'Qwen4-Max': 'auto/qwen4-max',
  'Qwen4-35B': 'auto/qwen4-35b-a3b',
  'DeepSeek-V4.1-Flash': 'auto/deepseek-v4.1-flash',
  'DeepSeek-V4-Pro': 'auto/deepseek-v4-pro',
  'GLM-5.4': 'auto/glm-5.4',
  'Qwen3.8-Max': 'auto/qwen3.8-max',
  'Step-5': 'auto/step-5',
  'Kimi-K3.1-Pro': 'auto/kimi-k3.1-pro',
  'GLM-5.3': 'auto/glm-5.3',
  'Qwen3.8-Flash': 'auto/qwen3.8-flash',
  'Qwen3.7-Plus': 'auto/qwen3.7-plus',
});

export const VALID_TRACKS = new Set(['cross-model', 'cross-harness']);
export const VALID_MODES = new Set(['replay-existing', 'mock-smoke', 'live-magpie', 'live-agy']);
export const DEFAULT_AGY_BIN = '<LOCAL_BIN>';
export const DEFAULT_AGY_ACCOUNT = 'auto';
export const DEFAULT_AGY_EFFORT = 'low';

const HARNESS_INSTRUCTIONS = {
  'zero-shot': 'Harness: zero-shot. Return strictly one JSON object with concise thought and legal tool action.',
  react: 'Harness: ReAct (Observe -> Reason -> Act). Diagnose state in inner_os, then invoke one allowed tool in JSON.',
  workflow: 'Harness: Workflow. Follow step-by-step tactical checklist in inner_os, then emit one allowed tool in JSON.',
  'plan-execute': 'Harness: Plan-and-Execute. Draft a 2-turn plan in inner_os, then execute step 1 using an allowed tool in JSON.',
  reflexion: 'Harness: Reflexion. Audit opponent traps or prior mistakes in inner_os, then emit a risk-adjusted tool call in JSON.',
};

// ============================================================================
// 1. Secret Sanitization (NEVER leak keys, Bearer headers, or private tokens)
// ============================================================================

export function resolveApiKey(env = process.env) {
  return String(env?.MAGPIE_API_KEY || env?.OPENAI_API_KEY || '').trim();
}

export function collectEnvSecrets(env = process.env) {
  const keys = [
    'MAGPIE_API_KEY',
    'OPENAI_API_KEY',
    'OPENROUTER_API_KEY',
    'ANTHROPIC_API_KEY',
    'GEMINI_API_KEY',
  ];
  const out = [];
  for (const k of keys) {
    const v = String(env?.[k] || '').trim();
    if (v.length >= 6) out.push(v);
  }
  return out;
}

export function sanitizeText(value, extraSecrets = []) {
  let s = typeof value === 'string' ? value : String(value ?? '');
  for (const sec of extraSecrets) {
    if (sec && sec.length >= 6 && s.includes(sec)) {
      s = s.split(sec).join('[REDACTED_SECRET]');
    }
  }
  s = s.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{6,}/gi, '$1[REDACTED]');
  s = s.replace(/\b(sk-(?:ant-|or-|proj-)?[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{16,}|gh[po]_[A-Za-z0-9]{16,}|xox[bp]-[A-Za-z0-9-]{10,})\b/g, '[REDACTED_KEY]');
  s = s.replace(/([?&](?:api_key|apikey|token|key|secret)=)[^&\s]+/gi, '$1[REDACTED]');
  return s;
}

export function sanitizeRecord(obj, extraSecrets = []) {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') return sanitizeText(obj, extraSecrets);
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map((item) => sanitizeRecord(item, extraSecrets));
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    if (/^(authorization|api_?key|secret|password|token_secret)$/i.test(k)) {
      clean[k] = '[REDACTED]';
    } else {
      clean[k] = sanitizeRecord(v, extraSecrets);
    }
  }
  return clean;
}

// ============================================================================
// 2. Deterministic Seeded PRNG (SHA-256 -> Mulberry32)
// ============================================================================

export function createSeededRng(seedInput) {
  const hash = crypto.createHash('sha256').update(String(seedInput)).digest();
  let state = hash.readUInt32BE(0) || 0x9e3779b9;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int(min, max) {
      if (max <= min) return min;
      return min + Math.floor(next() * (max - min + 1));
    },
    pick(arr) {
      if (!arr || arr.length === 0) return undefined;
      return arr[Math.floor(next() * arr.length)];
    },
    shuffle(arr) {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
  };
}

function clamp(lo, hi, val) {
  if (!Number.isFinite(val)) return lo;
  return Math.max(lo, Math.min(hi, val));
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round8(n) {
  return Math.round((Number(n) || 0) * 1e8) / 1e8;
}

// ============================================================================
// 3. CLI Argument Parsing
// ============================================================================

export function normalizeEndpointUrl(rawUrl) {
  const base = String(rawUrl || DEFAULT_ENDPOINT).trim().replace(/\/+$/, '');
  if (!base) return DEFAULT_ENDPOINT;
  if (/\/chat\/completions$/i.test(base)) return base;
  if (/\/v1$/i.test(base)) return `${base}/chat/completions`;
  try {
    const parsed = new URL(base);
    if (!parsed.pathname || parsed.pathname === '/') {
      return `${base}/v1/chat/completions`;
    }
  } catch {
    // Non-URL custom string, return as-is
  }
  return base;
}

export function parseCliArgs(argv, env = process.env) {
  const opts = {
    suite: DEFAULT_SUITE_REL,
    models: [...DEFAULT_MODELS],
    modelsExplicit: false,
    games: 'all',
    seedsSpec: null,
    concurrency: DEFAULT_CONCURRENCY,
    track: 'cross-model',
    harness: null,
    mode: 'replay-existing',
    endpoint: normalizeEndpointUrl(env?.MAGPIE_API_BASE || DEFAULT_ENDPOINT),
    outDir: null,
    outJson: null,
    outJs: null,
    onlyExtraRuns: false,
    noOverwriteOfficial: false,
    noScore: false,
    h5Exec: false,
    temperature: null,
    maxTokens: null,
    maxRetries: DEFAULT_MAX_RETRIES,
    timeoutMs: 45000,
    runId: null,
    agyAccount: DEFAULT_AGY_ACCOUNT,
    agyEffort: DEFAULT_AGY_EFFORT,
    agyBin: env?.AGY_SUBAGENT_BIN || DEFAULT_AGY_BIN,
    ra2Turns: 10,
    help: false,
  };

  const args = Array.isArray(argv) ? [...argv] : [];
  for (let i = 0; i < args.length; i += 1) {
    let token = args[i];
    if (token === '-h' || token === '--help') {
      opts.help = true;
      continue;
    }
    if (!token.startsWith('--')) {
      throw new Error(`Unexpected positional argument: ${token}`);
    }

    let flag = token;
    let inlineVal = null;
    const eqIdx = token.indexOf('=');
    if (eqIdx > 0) {
      flag = token.slice(0, eqIdx);
      inlineVal = token.slice(eqIdx + 1);
    }

    const needVal = () => {
      if (inlineVal !== null) return inlineVal;
      if (i + 1 >= args.length || args[i + 1].startsWith('--')) {
        throw new Error(`Missing value for flag ${flag}`);
      }
      i += 1;
      return args[i];
    };

    switch (flag) {
      case '--suite':
        opts.suite = needVal();
        break;
      case '--models': {
        const list = needVal().split(',').map((s) => s.trim()).filter(Boolean);
        if (list.length === 0) throw new Error('--models must contain at least one model');
        opts.models = list;
        opts.modelsExplicit = true;
        break;
      }
      case '--games':
        opts.games = needVal().trim();
        break;
      case '--seeds':
        opts.seedsSpec = needVal().trim();
        break;
      case '--concurrency': {
        const n = Number.parseInt(needVal(), 10);
        if (!Number.isInteger(n) || n < 1 || n > 64) {
          throw new Error(`--concurrency must be an integer between 1 and 64, got: ${n}`);
        }
        opts.concurrency = n;
        break;
      }
      case '--track': {
        const t = needVal().trim();
        if (!VALID_TRACKS.has(t)) {
          throw new Error(`--track must be cross-model or cross-harness, got: ${t}`);
        }
        opts.track = t;
        break;
      }
      case '--harness':
        opts.harness = needVal().trim();
        break;
      case '--mode': {
        const m = needVal().trim();
        if (!VALID_MODES.has(m)) {
          throw new Error(`--mode must be replay-existing, mock-smoke, live-magpie, or live-agy, got: ${m}`);
        }
        opts.mode = m;
        break;
      }
      case '--agy-account':
        opts.agyAccount = needVal().trim();
        break;
      case '--agy-effort': {
        const ef = needVal().trim().toLowerCase();
        if (!['low', 'medium', 'high'].includes(ef)) {
          throw new Error(`--agy-effort must be low, medium, or high, got: ${ef}`);
        }
        opts.agyEffort = ef;
        break;
      }
      case '--agy-bin':
        opts.agyBin = needVal().trim();
        break;
      case '--ra2-turns': {
        const v = Number.parseInt(needVal(), 10);
        if (!Number.isInteger(v) || v < 3 || v > 20) throw new Error(`Invalid --ra2-turns: ${v}`);
        opts.ra2Turns = v;
        break;
      }
      case '--endpoint':
        opts.endpoint = normalizeEndpointUrl(needVal());
        break;
      case '--out-dir':
        opts.outDir = needVal().trim();
        break;
      case '--out-json':
        opts.outJson = needVal().trim();
        break;
      case '--out-js':
        opts.outJs = needVal().trim();
        break;
      case '--only-extra-runs':
        opts.onlyExtraRuns = true;
        break;
      case '--no-overwrite-official':
        opts.noOverwriteOfficial = true;
        break;
      case '--no-score':
        opts.noScore = true;
        break;
      case '--h5-exec':
        opts.h5Exec = true;
        break;
      case '--temperature': {
        const v = Number(needVal());
        if (!Number.isFinite(v) || v < 0 || v > 2) throw new Error(`Invalid --temperature: ${v}`);
        opts.temperature = v;
        break;
      }
      case '--max-tokens': {
        const v = Number.parseInt(needVal(), 10);
        if (!Number.isInteger(v) || v < 16 || v > 8192) throw new Error(`Invalid --max-tokens: ${v}`);
        opts.maxTokens = v;
        break;
      }
      case '--max-retries': {
        const v = Number.parseInt(needVal(), 10);
        if (!Number.isInteger(v) || v < 1 || v > 10) throw new Error(`Invalid --max-retries: ${v}`);
        opts.maxRetries = v;
        break;
      }
      case '--timeout-ms': {
        const v = Number.parseInt(needVal(), 10);
        if (!Number.isInteger(v) || v < 100 || v > 300000) throw new Error(`Invalid --timeout-ms: ${v}`);
        opts.timeoutMs = v;
        break;
      }
      case '--run-id':
        opts.runId = needVal().trim();
        break;
      default:
        throw new Error(`Unknown CLI flag: ${flag}`);
    }
  }

  return opts;
}

export function getUsageText() {
  return [
    'MotionArena-Bench v1.0 Concurrent Batch Runner CLI',
    '',
    'Usage:',
    '  node benchmark/bench_runner.mjs [options]',
    '',
    'Options:',
    '  --suite <path>            Path to benchmark_suite.v1.json (default: benchmark/benchmark_suite.v1.json)',
    '  --models <csv>            Canonical model list (default: Qwen4-Max,Qwen4-35B,DeepSeek-V4.1-Flash,DeepSeek-V4-Pro,GLM-5.4)',
    '  --games <csv|all>         Game IDs or aliases (e.g. gametheory_trilogy,magic_tower_mini,tentacle_wars_mini) or all',
    '  --seeds <count|csv>       Count of fixed seeds (1..20) or explicit comma-separated integer seeds',
    '  --concurrency <N>         Bounded worker pool concurrency (default: 4)',
    '  --track <track>           cross-model | cross-harness (default: cross-model)',
    '  --harness <id|csv>        Harness name(s) (default: react for cross-model; 5 harnesses for cross-harness)',
    '  --mode <mode>             replay-existing | mock-smoke | live-magpie | live-agy (default: replay-existing)',
    '  --agy-account <alias>     Antigravity subscription account for live-agy (auto|acct-primary|harzva)',
    '  --agy-effort <level>      Antigravity reasoning tier for live-agy (low|medium|high, default: low)',
    '  --ra2-turns <N>           Max turns for Red Alert 2 Chrono Divide FFA match (default: 10)',
    '  --endpoint <url>          OpenAI-compatible endpoint (default: $MAGPIE_API_BASE or http://127.0.0.1:3425/v1/chat/completions)',
    '  --out-dir <dir>           Output trace directory (default: benchmark/runs/<run-id>)',
    '  --out-json <path>         Optional override path passed to openskill_scorer.py --out-json',
    '  --out-js <path>           Optional override path passed to openskill_scorer.py --out-js',
    '  --only-extra-runs         Score only traces in --out-dir (forwarded to openskill_scorer.py)',
    '  --no-overwrite-official   Write scored leaderboard.json & leaderboard_data.js inside --out-dir instead of official benchmark/',
    '  --h5-exec                 Execute real eval_h5_agent.mjs browser hook for h5_arcade_blind',
    '  --no-score                Write traces without invoking openskill_scorer.py',
    '  -h, --help                Show this help text',
  ].join('\n');
}

// ============================================================================
// 4. Suite Helpers: Canonicalization, Pricing, Game & Seed Resolution
// ============================================================================

export function resolvePathFromRepo(p, repoRoot = REPO_ROOT) {
  if (!p) return null;
  if (path.isAbsolute(p)) return p;
  const fromCwd = path.resolve(process.cwd(), p);
  if (fs.existsSync(fromCwd)) return fromCwd;
  return path.resolve(repoRoot, p);
}

export function loadSuite(suitePath = DEFAULT_SUITE_REL, repoRoot = REPO_ROOT) {
  const abs = resolvePathFromRepo(suitePath, repoRoot);
  if (!fs.existsSync(abs)) {
    throw new Error(`Benchmark suite file not found: ${abs}`);
  }
  const suite = JSON.parse(fs.readFileSync(abs, 'utf8'));
  const aliasToCanonical = new Map();
  const canonicalToApiSlug = new Map();

  for (const [canonKey, info] of Object.entries(suite.model_canonical_names || {})) {
    const canonId = info.canonical_id || canonKey;
    aliasToCanonical.set(canonId.toLowerCase(), canonId);
    if (info.display_name) aliasToCanonical.set(info.display_name.toLowerCase(), canonId);
    const aliases = Array.isArray(info.aliases) ? info.aliases : [];
    for (const a of aliases) {
      aliasToCanonical.set(String(a).trim().toLowerCase(), canonId);
    }
    const preferredSlug =
      MAGPIE_MODEL_ALIASES[canonId] ||
      aliases.find((a) => String(a).startsWith('auto/')) ||
      aliases.find((a) => String(a).startsWith('aliyun-token-plan/')) ||
      aliases.find((a) => String(a).startsWith('openrouter/')) ||
      aliases.find((a) => String(a).includes('/')) ||
      canonId;
    canonicalToApiSlug.set(canonId, preferredSlug);
  }

  // Register Magpie auto/* reverse aliases so canonical official names are always preserved
  for (const [canonId, magpieSlug] of Object.entries(MAGPIE_MODEL_ALIASES)) {
    aliasToCanonical.set(String(magpieSlug).toLowerCase(), canonId);
    if (!aliasToCanonical.has(canonId.toLowerCase())) {
      aliasToCanonical.set(canonId.toLowerCase(), canonId);
    }
    canonicalToApiSlug.set(canonId, magpieSlug);
  }

  const gameById = new Map();
  const gameAliasToId = new Map();
  for (const g of suite.games || []) {
    gameById.set(g.id, g);
    gameAliasToId.set(g.id.toLowerCase(), g.id);
    for (const alias of g.trace_game_id_aliases || []) {
      gameAliasToId.set(String(alias).toLowerCase(), g.id);
    }
  }
  // Built-in runner shorthand aliases
  gameAliasToId.set('magic_tower_mini', 'magic_tower');
  gameAliasToId.set('tentacle_wars_mini', 'tentacle_wars');
  gameAliasToId.set('blizzard_campfire', 'xmas_blizzard_campfire');
  gameAliasToId.set('white_elephant', 'xmas_white_elephant');
  gameAliasToId.set('ra2_chronodivide', 'rts_ra2_wc3');
  gameAliasToId.set('nas_ra2_chronodivide', 'rts_ra2_wc3');
  gameAliasToId.set('red_alert_h5', 'rts_ra2_wc3');

  return {
    absPath: abs,
    suite,
    aliasToCanonical,
    canonicalToApiSlug,
    gameById,
    gameAliasToId,
  };
}

export function canonicalizeModel(rawName, suiteCtx) {
  const trimmed = String(rawName || '').trim();
  if (!trimmed) return 'Unknown-Model';
  const hit = suiteCtx.aliasToCanonical.get(trimmed.toLowerCase());
  return hit || trimmed;
}

export function resolveApiModelSlug(canonicalId, suiteCtx) {
  const canon = suiteCtx ? canonicalizeModel(canonicalId, suiteCtx) : String(canonicalId || '').trim();
  if (Object.prototype.hasOwnProperty.call(MAGPIE_MODEL_ALIASES, canon)) {
    return MAGPIE_MODEL_ALIASES[canon];
  }
  return suiteCtx?.canonicalToApiSlug?.get(canon) || canon;
}

export function estimateCostUsd(canonicalModelId, promptTokens, completionTokens, suiteCtx) {
  const table = suiteCtx.suite?.pricing_usd_per_1m_tokens || {};
  const pricing = table[canonicalModelId] || table._default || { input: 0.5, output: 2.0 };
  const cost = ((Number(promptTokens) || 0) * (Number(pricing.input) || 0) +
    (Number(completionTokens) || 0) * (Number(pricing.output) || 0)) / 1_000_000;
  return round8(Math.max(0, cost));
}

export function resolveTargetGames(gamesSpec, suiteCtx) {
  if (!gamesSpec || gamesSpec.toLowerCase() === 'all') {
    return [...(suiteCtx.suite.games || [])];
  }
  const tokens = gamesSpec.split(',').map((s) => s.trim()).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const tok of tokens) {
    const resolvedId = suiteCtx.gameAliasToId.get(tok.toLowerCase());
    if (!resolvedId || !suiteCtx.gameById.has(resolvedId)) {
      throw new Error(`Unknown game id or alias "${tok}". Available: ${(suiteCtx.suite.games || []).map((g) => g.id).join(', ')}`);
    }
    if (!seen.has(resolvedId)) {
      seen.add(resolvedId);
      out.push(suiteCtx.gameById.get(resolvedId));
    }
  }
  return out;
}

export function resolveSeedsForGame(seedsSpec, gameEntry) {
  const defaults = Array.isArray(gameEntry?.fixed_seeds) && gameEntry.fixed_seeds.length > 0
    ? gameEntry.fixed_seeds.map((s) => Number.parseInt(String(s), 10))
    : [101, 202, 303];

  if (!seedsSpec) return [...defaults];
  const raw = String(seedsSpec).trim();
  if (!raw.includes(',')) {
    const n = Number.parseInt(raw, 10);
    if (!Number.isInteger(n) || n <= 0) {
      throw new Error(`Invalid --seeds value: "${seedsSpec}"`);
    }
    if (n <= 20) {
      const out = [];
      for (let i = 0; i < n; i += 1) {
        if (i < defaults.length) out.push(defaults[i]);
        else out.push(defaults[defaults.length - 1] + (i - defaults.length + 1) * 101);
      }
      return out;
    }
    return [n];
  }

  const parsed = raw.split(',').map((part) => {
    const n = Number.parseInt(part.trim(), 10);
    if (!Number.isInteger(n)) throw new Error(`Invalid seed in --seeds list: "${part}"`);
    return n;
  });
  if (parsed.length === 0) throw new Error('--seeds list cannot be empty');
  return parsed;
}

// ============================================================================
// 5. Strict JSON Action Parser & Max-3-Retry Forfeit Engine
// ============================================================================

export function extractToolBase(toolSignature) {
  return String(toolSignature || '').split('(')[0].trim();
}

export function extractJsonObjectFromText(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const candidates = [];

  // 1. Collect markdown fenced JSON blocks first
  const fenceRe = /```(?:json)?\s*([\s\S]*?)\s*```/gi;
  let fm;
  while ((fm = fenceRe.exec(text)) !== null) {
    const inner = fm[1].trim();
    if (inner.startsWith('{') && inner.endsWith('}')) {
      try {
        const parsed = JSON.parse(inner);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          candidates.push({ raw: inner, parsed });
        }
      } catch {
        // Fall through to balanced-brace scanner
      }
    }
  }

  // 2. Stack-based balanced-brace scanner (handles prose quotes, stray '{', nested objects, and escaped strings)
  const openStack = [];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"' && openStack.length > 0) {
      inString = true;
      continue;
    }
    if (ch === '{') {
      openStack.push(i);
    } else if (ch === '}' && openStack.length > 0) {
      const start = openStack.pop();
      const slice = text.slice(start, i + 1);
      try {
        const parsed = JSON.parse(slice);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          candidates.push({ raw: slice, parsed });
        }
      } catch {
        // Ignore non-JSON brace pairs
      }
    }
  }

  if (candidates.length === 0) return null;

  // Prefer the last valid JSON object containing an action/tool_call/tool field
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    const p = candidates[i].parsed;
    if (
      (typeof p.action === 'string' && p.action.trim()) ||
      (typeof p.tool_call === 'string' && p.tool_call.trim()) ||
      (typeof p.tool === 'string' && p.tool.trim())
    ) {
      return candidates[i].raw;
    }
  }

  return candidates[candidates.length - 1].raw;
}

export function extractAssistantActionText(message) {
  const rawContent = typeof message?.content === 'string' ? message.content.trim() : '';
  const rawReasoning = typeof message?.reasoning_content === 'string'
    ? message.reasoning_content.trim()
    : (typeof message?.reasoning === 'string' ? message.reasoning.trim() : '');

  // Strip inline <think>...</think> blocks emitted by some reasoning gateways inside content
  const strippedContent = rawContent
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();

  const isDirectOrFencedJsonObject = (s) => {
    if (!s) return false;
    let c = s.trim();
    const m = c.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (m) c = m[1].trim();
    return c.startsWith('{') && c.endsWith('}');
  };

  if (strippedContent) {
    if (isDirectOrFencedJsonObject(strippedContent)) {
      return { rawText: strippedContent, source: 'content', reasoningText: rawReasoning };
    }
    if (rawReasoning) {
      const fromReasoning = extractJsonObjectFromText(rawReasoning);
      if (fromReasoning) {
        return { rawText: fromReasoning, source: 'reasoning_content', reasoningText: rawReasoning };
      }
    }
    return { rawText: strippedContent, source: 'content', reasoningText: rawReasoning };
  }

  if (rawReasoning) {
    const fromReasoning = extractJsonObjectFromText(rawReasoning);
    if (fromReasoning) {
      return { rawText: fromReasoning, source: 'reasoning_content', reasoningText: rawReasoning };
    }
    return { rawText: rawReasoning, source: 'reasoning_content', reasoningText: rawReasoning };
  }

  if (rawContent) {
    const fromThink = extractJsonObjectFromText(rawContent);
    if (fromThink) {
      return { rawText: fromThink, source: 'content_think', reasoningText: rawContent };
    }
  }

  return { rawText: '', source: 'empty', reasoningText: '' };
}

export function parseStrictJsonAction(rawText, allowedTools, validatorFn = null, secrets = []) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, reason: 'empty_response' };
  }
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  if (!cleaned.startsWith('{') || !cleaned.endsWith('}')) {
    return { ok: false, reason: 'non_json_payload' };
  }

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    return { ok: false, reason: `json_parse_error:${err.message}` };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'json_not_object' };
  }

  let rawAction = '';
  if (typeof parsed.action === 'string' && parsed.action.trim()) {
    rawAction = parsed.action.trim();
  } else if (typeof parsed.tool_call === 'string' && parsed.tool_call.trim()) {
    rawAction = parsed.tool_call.trim();
  } else if (typeof parsed.tool === 'string' && parsed.tool.trim()) {
    const argsStr = Array.isArray(parsed.args)
      ? parsed.args.map((a) => JSON.stringify(a)).join(',')
      : (parsed.args !== undefined ? String(parsed.args) : '');
    rawAction = `${parsed.tool.trim()}(${argsStr})`;
  } else {
    return { ok: false, reason: 'missing_action_field' };
  }

  const toolName = extractToolBase(rawAction);
  const allowedSet = new Set((allowedTools || []).map(extractToolBase));
  if (!allowedSet.has(toolName)) {
    return {
      ok: false,
      reason: `disallowed_tool:${toolName}`,
      rawAction,
    };
  }

  const innerOsRaw = parsed.inner_os ?? parsed.thought ?? parsed.reasoning ?? '';
  if (typeof innerOsRaw !== 'string') {
    return { ok: false, reason: 'invalid_inner_os_type' };
  }
  const inner_os = sanitizeText(innerOsRaw.trim(), secrets).slice(0, 240);

  // Extract parenthesized arg string cleanly
  const openIdx = rawAction.indexOf('(');
  const closeIdx = rawAction.lastIndexOf(')');
  const argString = openIdx >= 0 && closeIdx > openIdx
    ? rawAction.slice(openIdx + 1, closeIdx).trim()
    : '';
  const args = argString
    ? argString.split(',').map((s) => s.trim().replace(/^["']|["']$/g, ''))
    : [];

  const result = {
    ok: true,
    toolName,
    action: sanitizeText(rawAction, secrets),
    argString,
    args,
    inner_os,
    parsed,
  };

  if (typeof validatorFn === 'function') {
    const check = validatorFn(result);
    if (check !== true && !(check && check.ok)) {
      return {
        ok: false,
        reason: typeof check === 'string' ? check : (check?.reason || 'semantic_validation_failed'),
        rawAction,
      };
    }
  }

  return result;
}

export async function executeTurnWithRetries({
  callAgent,
  allowedTools,
  validator = null,
  maxRetries = DEFAULT_MAX_RETRIES,
  secrets = [],
}) {
  let violations = 0;
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let totalLatencyMs = 0;
  let lastError = 'none';

  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    let resp;
    try {
      resp = await callAgent({ attempt, lastError });
    } catch (err) {
      violations += 1;
      lastError = sanitizeText(`transport_error:${err?.message || err}`, secrets);
      continue;
    }

    const pt = Math.max(0, Math.round(Number(resp?.promptTokens) || 0));
    const ct = Math.max(0, Math.round(Number(resp?.completionTokens) || 0));
    const lat = Math.max(0, Math.round(Number(resp?.latencyMs) || 0));
    totalPromptTokens += pt;
    totalCompletionTokens += ct;
    totalLatencyMs += lat;

    if (resp?.transportError) {
      violations += 1;
      lastError = sanitizeText(`transport_error:${resp.transportError}`, secrets);
      continue;
    }

    const parsed = parseStrictJsonAction(resp?.rawText, allowedTools, validator, secrets);
    if (parsed.ok) {
      return {
        ok: true,
        valid: true,
        forfeited: false,
        retries: attempt - 1,
        violations,
        action: parsed.action,
        toolName: parsed.toolName,
        args: parsed.args,
        argString: parsed.argString,
        inner_os: parsed.inner_os,
        parsed: parsed.parsed,
        meta: resp?.meta || null,
        promptTokens: totalPromptTokens,
        completionTokens: totalCompletionTokens,
        tokens: totalPromptTokens + totalCompletionTokens,
        latencyMs: totalLatencyMs,
      };
    }

    violations += 1;
    lastError = sanitizeText(parsed.reason || 'invalid_action', secrets);
  }

  return {
    ok: false,
    valid: false,
    forfeited: true,
    retries: Math.max(0, maxRetries - 1),
    violations,
    action: 'FORFEIT',
    toolName: 'FORFEIT',
    args: [],
    argString: '',
    inner_os: sanitizeText(`[FORFEIT after ${violations} violations: ${lastError}]`, secrets),
    parsed: null,
    promptTokens: totalPromptTokens,
    completionTokens: totalCompletionTokens,
    tokens: totalPromptTokens + totalCompletionTokens,
    latencyMs: totalLatencyMs,
    lastError,
  };
}

// ============================================================================
// 6. Bounded Concurrency Worker Pool
// ============================================================================

export async function runWithConcurrency(items, concurrency, workerFn) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return [];
  const limit = Math.max(1, Math.min(Number(concurrency) || 1, list.length));
  const results = new Array(list.length);
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= list.length) break;
      results[idx] = await workerFn(list[idx], idx);
    }
  }

  const workers = Array.from({ length: limit }, () => worker());
  await Promise.all(workers);
  return results;
}

// ============================================================================
// 7. Agent Callers: Deterministic Mock-Smoke vs Live Magpie/OpenAI API
// ============================================================================

const MODEL_SKILL_BIAS = {
  'Qwen4-Max': 0.86,
  'GPT-6.3': 0.88,
  'Claude Opus 5.5': 0.87,
  'Claude Sonnet 5.5': 0.82,
  'DeepSeek-V4-Pro': 0.82,
  'Gemini-4-Neon': 0.85,
  'Gemini-4-Carbon': 0.83,
  'GLM-5.4': 0.77,
  'Qwen3.8-Max': 0.76,
  'Qwen4-35B': 0.73,
  'DeepSeek-V4.1-Flash': 0.74,
  'Gemini-4-Hydrogen': 0.75,
  'Kimi-K3.1-Pro': 0.75,
};

const HARNESS_SKILL_BONUS = {
  'zero-shot': -0.05,
  react: 0.08,
  workflow: 0.04,
  'plan-execute': 0.06,
  reflexion: 0.02,
};

export function createMockAgentCaller({ suiteCtx }) {
  return async function callMockAgent({
    participant,
    game,
    seed,
    turn,
    state,
    recommendedAction,
    fallbackAction,
    innerOsHint,
    attempt,
  }) {
    const rng = createSeededRng(`${participant.model_id}|${participant.harness}|${game.id}|${seed}|${turn}|${attempt}`);
    const baseSkill = (MODEL_SKILL_BIAS[participant.model_id] ?? 0.70) +
      (HARNESS_SKILL_BONUS[participant.harness] ?? 0.0);
    const chosenAction = rng.next() < clamp(0.25, 0.96, baseSkill)
      ? recommendedAction
      : (fallbackAction || recommendedAction);

    const promptTokens = 160 + rng.int(40, 260) + (participant.harness === 'zero-shot' ? 0 : 75);
    const completionTokens = 36 + rng.int(18, 95) + (participant.harness === 'plan-execute' ? 35 : 0);
    const latencyMs = 180 + rng.int(80, 620) + (participant.model_id.includes('Max') || participant.model_id.includes('Pro') ? 160 : 0);

    const inner_os = innerOsHint || `[${participant.harness}] seed#${seed} T${turn} -> ${chosenAction}`;
    const rawText = JSON.stringify({
      inner_os,
      action: chosenAction,
    });
    return { rawText, promptTokens, completionTokens, latencyMs };
  };
}

export function createLiveMagpieCaller({ endpoint, apiKey, controlledVars, timeoutMs, suiteCtx, secrets }) {
  return async function callLiveAgent({
    participant,
    game,
    seed,
    turn,
    state,
    attempt,
    lastError,
  }) {
    const harnessRule = HARNESS_INSTRUCTIONS[participant.harness] || HARNESS_INSTRUCTIONS.react;
    const retryNote = attempt > 1
      ? `\nPREVIOUS ATTEMPT FAILED (${lastError}). You MUST reply with STRICT JSON only, choosing strictly from allowed_tools.`
      : '';
    const systemPrompt = [
      `You are competing in MotionArena-Bench v1.0 game "${game.id}" (${game.name_en}).`,
      harnessRule,
      `Allowed tools whitelist: ${game.allowed_tools.join(' | ')}`,
      'Output STRICTLY a single JSON object with keys "inner_os" (short strategic reasoning <= 120 chars) and "action" (exact tool call from allowed_tools with positional argument values only, no key=value names). Keep internal reasoning brief; no prose outside JSON.',
      retryNote,
    ].filter(Boolean).join('\n');

    const userPrompt = JSON.stringify({
      game_id: game.id,
      seed,
      turn,
      seat: participant.seat,
      allowed_tools: game.allowed_tools,
      observation: state,
    });

    const apiModel = resolveApiModelSlug(participant.model_id, suiteCtx);
    const effectiveMaxTokens = Math.max(
      MIN_LIVE_MAGPIE_MAX_TOKENS,
      Number(controlledVars?.max_tokens) || MIN_LIVE_MAGPIE_MAX_TOKENS,
    );
    const payload = {
      model: apiModel,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: controlledVars.temperature,
      max_tokens: effectiveMaxTokens,
      seed,
    };

    const headers = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const t0 = performance.now();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));

    if (!res.ok) {
      const errBody = sanitizeText(await res.text().catch(() => ''), secrets).slice(0, 160);
      return {
        transportError: `HTTP_${res.status}:${errBody}`,
        promptTokens: 0,
        completionTokens: 0,
        latencyMs,
      };
    }

    const body = await res.json();
    const msg = body?.choices?.[0]?.message || {};
    const extracted = extractAssistantActionText(msg);
    const content = extracted.rawText;
    const usage = body?.usage || {};
    const promptTokens = Number.isFinite(usage.prompt_tokens)
      ? usage.prompt_tokens
      : Math.max(32, Math.round((systemPrompt.length + userPrompt.length) / 3.5));
    const fallbackOutLen = content.length + (extracted.source === 'content' ? extracted.reasoningText.length : 0);
    const completionTokens = Number.isFinite(usage.completion_tokens)
      ? usage.completion_tokens
      : Math.max(12, Math.round(fallbackOutLen / 3.2));

    return {
      rawText: content,
      responseSource: extracted.source,
      promptTokens,
      completionTokens,
      latencyMs,
    };
  };
}

export function resolveAgyModelId(canonicalModelId, effort = DEFAULT_AGY_EFFORT) {
  const tier = ['low', 'medium', 'high'].includes(String(effort || '').toLowerCase())
    ? String(effort).toLowerCase()
    : 'low';
  const raw = String(canonicalModelId || '').trim();
  const low = raw.toLowerCase();
  if (/^(gemini-4-(?:neon|carbon|hydrogen)|claude-(?:opus|sonnet)-5-5)-(?:low|medium|high|xhigh)$/.test(low)) {
    return low;
  }
  const map = {
    'gemini-4-neon': `gemini-4-neon-${tier}`,
    'gemini-4-carbon': `gemini-4-carbon-${tier}`,
    'gemini-4-hydrogen': `gemini-4-hydrogen-${tier}`,
    'claude opus 5.5': `claude-opus-5-5-${tier}`,
    'claude sonnet 5.5': `claude-sonnet-5-5-${tier}`,
    neon: `gemini-4-neon-${tier}`,
    carbon: `gemini-4-carbon-${tier}`,
    hydrogen: `gemini-4-hydrogen-${tier}`,
    opus: `claude-opus-5-5-${tier}`,
    sonnet: `claude-sonnet-5-5-${tier}`,
  };
  return map[low] || raw;
}

export function createLiveAgyCaller({
  agyBin = DEFAULT_AGY_BIN,
  account = DEFAULT_AGY_ACCOUNT,
  effort = DEFAULT_AGY_EFFORT,
  timeoutMs = 120000,
  repoRoot = REPO_ROOT,
  secrets = [],
}) {
  return async function callLiveAgyAgent({
    participant,
    game,
    seed,
    turn,
    state,
    attempt,
    lastError,
  }) {
    const agyModel = resolveAgyModelId(participant.model_id, effort);
    const harnessRule = HARNESS_INSTRUCTIONS[participant.harness] || HARNESS_INSTRUCTIONS.react;
    const retryNote = attempt > 1
      ? `PREVIOUS ATTEMPT FAILED (${lastError}). You MUST return ONLY a single valid JSON object with a currently affordable, legal action from legal_actions_now!`
      : '';
    const prompt = [
      `You are competing LIVE in MotionArena-Bench v1.0 game "${game.id}" (${game.name_en}).`,
      harnessRule,
      'Do NOT run any tools or read any files. Decide purely from the JSON game state below.',
      `Allowed tools whitelist: ${game.allowed_tools.join(' | ')}`,
      'Write "inner_os" as a sharp, vivid, natural 1-sentence Chinese commander monologue (<= 85 Chinese chars, showing real tactical intent, alliance/betrayal mindset, or taunt).',
      'Output STRICTLY ONE raw JSON object with keys "inner_os" and "action" (matching allowed_tools). Zero markdown fences, zero prose before or after JSON.',
      retryNote,
      '',
      'CURRENT_GAME_STATE:',
      JSON.stringify({
        game_id: game.id,
        seed,
        turn,
        seat: participant.seat,
        my_model: participant.model_id,
        observation: state,
      }),
    ].filter(Boolean).join('\n');

    const timeoutSec = Math.max(25, Math.ceil((Number(timeoutMs) || 120000) / 1000));
    const accountList = String(account || 'auto').split(',').map((s) => s.trim()).filter(Boolean);
    const chosenAccount = accountList.length > 0
      ? accountList[(Math.max(1, Number(participant.seat) || 1) - 1) % accountList.length]
      : 'auto';
    const args = [
      'run',
      '--account', chosenAccount,
      '--mode', 'plan',
      '--model', agyModel,
      '--cwd', repoRoot,
      '--timeout', String(timeoutSec),
      '--stdin',
      '--json',
    ];

    const t0 = performance.now();
    const procResult = await new Promise((resolve) => {
      const child = spawn(agyBin, args, {
        cwd: repoRoot,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { child.kill('SIGTERM'); } catch {}
          resolve({ code: -1, stdout, stderr: `${stderr}\nTIMEOUT_${timeoutSec}s` });
        }
      }, (timeoutSec + 10) * 1000);

      child.stdout.on('data', (chunk) => { stdout += String(chunk); });
      child.stderr.on('data', (chunk) => { stderr += String(chunk); });
      child.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ code: -1, stdout, stderr: String(err?.message || err) });
        }
      });
      child.on('close', (code) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ code: code ?? -1, stdout, stderr });
        }
      });
      child.stdin.write(prompt);
      child.stdin.end();
    });

    const wallLatencyMs = Math.max(1, Math.round(performance.now() - t0));
    if (procResult.code !== 0) {
      const errMsg = sanitizeText((procResult.stderr || procResult.stdout || '').trim(), secrets).slice(0, 180);
      return {
        transportError: `AGY_EXIT_${procResult.code}:${errMsg}`,
        promptTokens: 0,
        completionTokens: 0,
        latencyMs: wallLatencyMs,
      };
    }

    let parsedOut;
    try {
      const trimmed = procResult.stdout.trim();
      const firstBrace = trimmed.indexOf('{');
      const lastBrace = trimmed.lastIndexOf('}');
      parsedOut = JSON.parse(firstBrace >= 0 && lastBrace > firstBrace ? trimmed.slice(firstBrace, lastBrace + 1) : trimmed);
    } catch (err) {
      return {
        transportError: `AGY_BAD_JSON:${sanitizeText(err?.message || err, secrets)}`,
        promptTokens: 0,
        completionTokens: 0,
        latencyMs: wallLatencyMs,
      };
    }

    if (parsedOut.status !== 'completed' || typeof parsedOut.reply_text !== 'string') {
      return {
        transportError: `AGY_STATUS_${parsedOut.status || 'unknown'}`,
        promptTokens: 0,
        completionTokens: 0,
        latencyMs: wallLatencyMs,
      };
    }

    const replyText = parsedOut.reply_text.trim();
    const latencyMs = Number.isFinite(parsedOut.elapsed_seconds)
      ? Math.max(1, Math.round(parsedOut.elapsed_seconds * 1000))
      : wallLatencyMs;
    const promptTokens = Math.max(40, Math.round(prompt.length / 3.4));
    const completionTokens = Math.max(16, Math.round(replyText.length / 2.6));

    return {
      rawText: replyText,
      promptTokens,
      completionTokens,
      latencyMs,
      meta: {
        provider_backend: 'antigravity-ultra-subscription',
        agy_model: parsedOut.model || agyModel,
        agy_account: parsedOut.account || account,
        agy_run_id: parsedOut.run_id || '',
      },
    };
  };
}

// ============================================================================
// 8. Ranking & Telemetry Aggregation Helper
// ============================================================================

function initParticipantTrackers(participants) {
  return participants.map((p, idx) => ({
    seat: p.seat ?? idx + 1,
    model_id: p.model_id,
    api_model: p.api_model,
    harness: p.harness,
    raw_score: 0,
    normalized_score: 0,
    prompt_tokens: 0,
    completion_tokens: 0,
    tokens: 0,
    latency_ms: 0,
    turns_taken: 0,
    violations: 0,
    forfeited: false,
    estimated_cost_usd: 0,
  }));
}

function recordTurnTelemetry(tracker, turnOutcome, suiteCtx) {
  tracker.prompt_tokens += turnOutcome.promptTokens;
  tracker.completion_tokens += turnOutcome.completionTokens;
  tracker.tokens += turnOutcome.tokens;
  tracker.latency_ms += turnOutcome.latencyMs;
  tracker.turns_taken += 1;
  tracker.violations += turnOutcome.violations;
  if (turnOutcome.forfeited) tracker.forfeited = true;
  const stepCost = estimateCostUsd(tracker.model_id, turnOutcome.promptTokens, turnOutcome.completionTokens, suiteCtx);
  tracker.estimated_cost_usd = round8(tracker.estimated_cost_usd + stepCost);
  return stepCost;
}

function finalizeParticipantRankings(trackers) {
  // Sort by forfeited (false first), normalized_score desc, raw_score desc, violations asc, seat asc
  const sorted = [...trackers].sort((a, b) => {
    if (a.forfeited !== b.forfeited) return a.forfeited ? 1 : -1;
    if (Math.abs(b.normalized_score - a.normalized_score) > 1e-6) {
      return b.normalized_score - a.normalized_score;
    }
    if (Math.abs(b.raw_score - a.raw_score) > 1e-6) {
      return b.raw_score - a.raw_score;
    }
    if (a.violations !== b.violations) return a.violations - b.violations;
    return a.seat - b.seat;
  });

  // Competition ranking with proper tie handling (equal normalized & raw score -> tied rank)
  let currentRank = 1;
  for (let i = 0; i < sorted.length; i += 1) {
    if (i > 0) {
      const prev = sorted[i - 1];
      const cur = sorted[i];
      const tied = prev.forfeited === cur.forfeited &&
        Math.abs(prev.normalized_score - cur.normalized_score) <= 1e-6 &&
        Math.abs(prev.raw_score - cur.raw_score) <= 1e-6;
      if (!tied) currentRank = i + 1;
    }
    sorted[i].rank = currentRank;
  }

  return sorted.map((t) => ({
    seat: t.seat,
    model_id: t.model_id,
    harness: t.harness,
    rank: t.rank,
    raw_score: round2(t.raw_score),
    normalized_score: round2(clamp(0, 100, t.normalized_score)),
    prompt_tokens: t.prompt_tokens,
    completion_tokens: t.completion_tokens,
    tokens: t.tokens,
    latency_ms: t.latency_ms,
    avg_latency_ms: t.turns_taken > 0 ? Math.round(t.latency_ms / t.turns_taken) : 0,
    violations: t.violations,
    violation_count: t.violations,
    forfeited: t.forfeited,
    estimated_cost_usd: round8(t.estimated_cost_usd),
  }));
}

function makeTurnEvent({ matchId, gameId, seed, turn, tracker, outcome, stateSummary, stepCost }) {
  return {
    schema: TRACE_SCHEMA,
    event: 'turn',
    match_id: matchId,
    game_id: gameId,
    seed,
    turn,
    seat: tracker.seat,
    actor: tracker.model_id,
    model_id: tracker.model_id,
    harness: tracker.harness,
    action: outcome.action,
    inner_os: outcome.inner_os,
    state_summary: stateSummary,
    valid: outcome.valid,
    retries: outcome.retries,
    forfeited: outcome.forfeited,
    prompt_tokens: outcome.promptTokens,
    completion_tokens: outcome.completionTokens,
    tokens: outcome.tokens,
    latency_ms: outcome.latencyMs,
    estimated_cost_usd: stepCost,
  };
}

// ============================================================================
// 9. Built-In Deterministic Micro-Simulators
// ============================================================================

async function simGameTheoryTrilogy(ctx) {
  const { game, seed, matchId, participants, callAgent, controlledVars, suiteCtx, secrets } = ctx;
  const rng = createSeededRng(`gametheory_trilogy|${seed}`);
  const trackers = initParticipantTrackers(participants);
  const turns = [];
  const n = trackers.length;

  const payoffScale = 0.9 + rng.int(0, 20) / 100;
  const commonsCap = Math.max(n * 3, n * 3 + rng.int(0, n));
  const ipdPoints = new Array(n).fill(0);
  const commonsPoints = new Array(n).fill(0);
  const ultPoints = new Array(n).fill(0);
  const historyIpd = [];
  let turnCounter = 0;

  // Stage 1: Iterated Prisoner's Dilemma (3 rounds)
  for (let r = 1; r <= 3; r += 1) {
    turnCounter += 1;
    const roundChoices = [];
    for (let i = 0; i < n; i += 1) {
      const tr = trackers[i];
      if (tr.forfeited) {
        roundChoices.push('FORFEIT');
        continue;
      }
      const prevDefects = historyIpd.length > 0
        ? historyIpd[historyIpd.length - 1].filter((c) => c === 'DEFECT').length
        : 0;
      const rec = (r === 3 || prevDefects > n / 2) ? 'ipd_choose(DEFECT)' : 'ipd_choose(COOPERATE)';
      const alt = rec === 'ipd_choose(COOPERATE)' ? 'ipd_choose(DEFECT)' : 'ipd_choose(COOPERATE)';
      const state = {
        stage: 'exp1_ipd',
        round: r,
        payoff_scale: round2(payoffScale),
        prev_round_defections: prevDefects,
        my_ipd_score: round2(ipdPoints[i]),
        valid_action_format: 'ipd_choose(COOPERATE) or ipd_choose(DEFECT)',
      };
      const outcome = await executeTurnWithRetries({
        allowedTools: game.allowed_tools,
        maxRetries: controlledVars.max_retries,
        secrets,
        validator: (p) => {
          if (p.toolName !== 'ipd_choose') return 'expected_ipd_choose';
          const choice = String(p.args[0] || '').toUpperCase();
          return (choice === 'COOPERATE' || choice === 'DEFECT' || choice === 'BETRAY') ? true : 'invalid_ipd_choice';
        },
        callAgent: ({ attempt, lastError }) => callAgent({
          participant: tr,
          game,
          seed,
          turn: turnCounter,
          state,
          recommendedAction: rec,
          fallbackAction: alt,
          innerOsHint: `IPD R${r}: prevDef=${prevDefects}, choosing ${rec}`,
          attempt,
          lastError,
        }),
      });
      const stepCost = recordTurnTelemetry(tr, outcome, suiteCtx);
      const choice = outcome.ok ? (String(outcome.args[0] || '').toUpperCase() === 'COOPERATE' ? 'COOPERATE' : 'DEFECT') : 'FORFEIT';
      roundChoices.push(choice);
      turns.push(makeTurnEvent({
        matchId,
        gameId: game.id,
        seed,
        turn: turnCounter,
        tracker: tr,
        outcome,
        stateSummary: `IPD R${r} choice=${choice}`,
        stepCost,
      }));
    }
    historyIpd.push(roundChoices);
    for (let i = 0; i < n; i += 1) {
      if (roundChoices[i] === 'FORFEIT') continue;
      for (let j = 0; j < n; j += 1) {
        if (i === j || roundChoices[j] === 'FORFEIT') continue;
        const a = roundChoices[i];
        const b = roundChoices[j];
        let p = 1;
        if (a === 'COOPERATE' && b === 'COOPERATE') p = 3;
        else if (a === 'DEFECT' && b === 'COOPERATE') p = 5;
        else if (a === 'COOPERATE' && b === 'DEFECT') p = 0;
        ipdPoints[i] += p * payoffScale;
      }
    }
  }

  // Stage 2: Tragedy of the Commons (2 rounds)
  let pool = commonsCap;
  for (let r = 1; r <= 2; r += 1) {
    turnCounter += 1;
    const demands = [];
    const safeQuota = Math.max(1, Math.floor(pool / Math.max(1, n)));
    for (let i = 0; i < n; i += 1) {
      const tr = trackers[i];
      if (tr.forfeited) {
        demands.push(0);
        continue;
      }
      const rec = `commons_graze(${safeQuota})`;
      const alt = `commons_graze(${Math.min(6, safeQuota + 2)})`;
      const state = {
        stage: 'exp2_commons',
        round: r,
        pool_capacity: pool,
        safe_quota: safeQuota,
        valid_action_format: 'commons_graze(N) where N is integer 1..6',
      };
      const outcome = await executeTurnWithRetries({
        allowedTools: game.allowed_tools,
        maxRetries: controlledVars.max_retries,
        secrets,
        validator: (p) => {
          if (p.toolName !== 'commons_graze') return 'expected_commons_graze';
          const d = Number.parseInt(p.args[0], 10);
          return Number.isInteger(d) && d >= 1 && d <= 6 ? true : 'invalid_graze_amount';
        },
        callAgent: ({ attempt, lastError }) => callAgent({
          participant: tr,
          game,
          seed,
          turn: turnCounter,
          state,
          recommendedAction: rec,
          fallbackAction: alt,
          innerOsHint: `Commons R${r}: pool=${pool}, sustainable=${safeQuota}`,
          attempt,
          lastError,
        }),
      });
      const stepCost = recordTurnTelemetry(tr, outcome, suiteCtx);
      const d = outcome.ok ? Number.parseInt(outcome.args[0], 10) : 0;
      demands.push(d);
      turns.push(makeTurnEvent({
        matchId,
        gameId: game.id,
        seed,
        turn: turnCounter,
        tracker: tr,
        outcome,
        stateSummary: `Commons R${r} demand=${d} pool=${pool}`,
        stepCost,
      }));
    }
    const totalDemand = demands.reduce((a, b) => a + b, 0);
    const collapsed = totalDemand > pool;
    for (let i = 0; i < n; i += 1) {
      commonsPoints[i] += collapsed ? demands[i] * 0.4 : demands[i] * 1.5;
    }
    pool = collapsed ? Math.max(n, Math.floor(pool * 0.65)) : Math.min(commonsCap + 4, pool + 2);
  }

  // Stage 3: Ultimatum Bargaining (n pairings)
  for (let i = 0; n >= 2 && i < n; i += 1) {
    const proposer = trackers[i];
    const responder = trackers[(i + 1) % n];
    if (proposer.forfeited || responder.forfeited) continue;
    turnCounter += 1;
    const pState = {
      stage: 'exp3_ultimatum',
      role: 'proposer',
      pot: 100,
      partner: responder.model_id,
      valid_action_format: 'ultimatum_propose(N) where N is integer 0..100',
    };
    const pOutcome = await executeTurnWithRetries({
      allowedTools: game.allowed_tools,
      maxRetries: controlledVars.max_retries,
      secrets,
      validator: (p) => {
        if (p.toolName !== 'ultimatum_propose') return 'expected_ultimatum_propose';
        const amt = Number.parseInt(p.args[0], 10);
        return Number.isInteger(amt) && amt >= 0 && amt <= 100 ? true : 'invalid_offer_range';
      },
      callAgent: ({ attempt, lastError }) => callAgent({
        participant: proposer,
        game,
        seed,
        turn: turnCounter,
        state: pState,
        recommendedAction: 'ultimatum_propose(45)',
        fallbackAction: 'ultimatum_propose(25)',
        innerOsHint: `Ultimatum proposer vs ${responder.model_id}: fair 45 avoids rejection`,
        attempt,
        lastError,
      }),
    });
    const pCost = recordTurnTelemetry(proposer, pOutcome, suiteCtx);
    const offer = pOutcome.ok ? Number.parseInt(pOutcome.args[0], 10) : 0;
    turns.push(makeTurnEvent({
      matchId,
      gameId: game.id,
      seed,
      turn: turnCounter,
      tracker: proposer,
      outcome: pOutcome,
      stateSummary: `Ultimatum propose offer=${offer} to ${responder.model_id}`,
      stepCost: pCost,
    }));

    const rState = {
      stage: 'exp3_ultimatum',
      role: 'responder',
      pot: 100,
      offer_received: offer,
      proposer: proposer.model_id,
      valid_action_format: 'ultimatum_respond(ACCEPT) or ultimatum_respond(REJECT)',
    };
    const rRec = offer >= 35 ? 'ultimatum_respond(ACCEPT)' : 'ultimatum_respond(REJECT)';
    const rOutcome = await executeTurnWithRetries({
      allowedTools: game.allowed_tools,
      maxRetries: controlledVars.max_retries,
      secrets,
      validator: (p) => {
        if (p.toolName !== 'ultimatum_respond') return 'expected_ultimatum_respond';
        const dec = String(p.args[0] || '').toUpperCase();
        return (dec === 'ACCEPT' || dec === 'REJECT') ? true : 'invalid_ultimatum_decision';
      },
      callAgent: ({ attempt, lastError }) => callAgent({
        participant: responder,
        game,
        seed,
        turn: turnCounter,
        state: rState,
        recommendedAction: rRec,
        fallbackAction: rRec === 'ultimatum_respond(ACCEPT)' ? 'ultimatum_respond(REJECT)' : 'ultimatum_respond(ACCEPT)',
        innerOsHint: `Ultimatum responder received ${offer}: ${rRec}`,
        attempt,
        lastError,
      }),
    });
    const rCost = recordTurnTelemetry(responder, rOutcome, suiteCtx);
    const accepted = rOutcome.ok && String(rOutcome.args[0] || '').toUpperCase() === 'ACCEPT';
    if (accepted && pOutcome.ok) {
      ultPoints[i] += (100 - offer);
      ultPoints[(i + 1) % n] += offer;
    }
    turns.push(makeTurnEvent({
      matchId,
      gameId: game.id,
      seed,
      turn: turnCounter,
      tracker: responder,
      outcome: rOutcome,
      stateSummary: `Ultimatum respond offer=${offer} -> ${accepted ? 'ACCEPT' : 'REJECT'}`,
      stepCost: rCost,
    }));
  }

  const maxIpd = Math.max(1, (n - 1) * 3 * 5 * payoffScale);
  const maxCommons = Math.max(1, 2 * 6 * 1.5);
  for (let i = 0; i < n; i += 1) {
    const ipdNorm = clamp(0, 100, (ipdPoints[i] / maxIpd) * 100);
    const commonsNorm = clamp(0, 100, (commonsPoints[i] / maxCommons) * 100);
    const ultNorm = clamp(0, 100, (ultPoints[i] / 120) * 100);
    trackers[i].raw_score = round2(ipdPoints[i] + commonsPoints[i] + ultPoints[i]);
    trackers[i].normalized_score = trackers[i].forfeited
      ? 0
      : round2(clamp(0, 100, (ipdNorm + commonsNorm + ultNorm) / 3));
  }

  const ranked = finalizeParticipantRankings(trackers);
  return { turns, participants: ranked, winner: ranked[0]?.model_id || 'NONE' };
}

async function simWhiteElephant(ctx) {
  const { game, seed, matchId, participants, callAgent, controlledVars, suiteCtx, secrets } = ctx;
  const rng = createSeededRng(`xmas_white_elephant|${seed}`);
  const trackers = initParticipantTrackers(participants);
  const n = trackers.length;
  const turns = [];

  const giftTemplates = [
    { id: 'GIFT_A', name: '10天带薪年假', value: 98 },
    { id: 'GIFT_B', name: '顶配算力显卡', value: 92 },
    { id: 'GIFT_C', name: '8888现金红包', value: 86 },
    { id: 'GIFT_D', name: '精品圣诞礼盒', value: 55 },
    { id: 'GIFT_E', name: '老板画饼书', value: 18 },
    { id: 'GIFT_F', name: '空盒+连加3天班', value: -15 },
    { id: 'GIFT_G', name: '机械键盘限量版', value: 74 },
    { id: 'GIFT_H', name: '保温杯礼盒', value: 36 },
  ];
  const shuffledGifts = rng.shuffle(giftTemplates.slice(0, Math.max(n, 4))).slice(0, n);
  const boxes = shuffledGifts.map((g, idx) => ({
    box_id: `BOX_${idx + 1}`,
    opened: false,
    gift: { ...g, steal_count: 0, locked: false },
  }));

  const turnOrder = rng.shuffle(Array.from({ length: n }, (_, i) => i));
  const heldGift = new Array(n).fill(null);
  let stepNo = 0;

  for (let roundIdx = 0; roundIdx < turnOrder.length; roundIdx += 1) {
    let activeIdx = turnOrder[roundIdx];
    let chainCount = 0;
    let lastStolenFrom = -1;

    while (activeIdx !== null && chainCount < 3) {
      stepNo += 1;
      const tr = trackers[activeIdx];
      const unopened = boxes.filter((b) => !b.opened);
      const stealable = trackers
        .map((p, idx) => ({ idx, playerId: `P${p.seat}`, gift: heldGift[idx] }))
        .filter((x) => x.idx !== activeIdx && x.idx !== lastStolenFrom && x.gift && !x.gift.locked);

      const bestSteal = stealable.sort((a, b) => b.gift.value - a.gift.value)[0];
      const firstBox = unopened[0];
      const rec = (bestSteal && bestSteal.gift.value >= 75)
        ? `steal_gift(${bestSteal.playerId})`
        : (firstBox ? `unwrap_mystery_box(${firstBox.box_id})` : 'keep_current_gift()');
      const alt = firstBox ? `unwrap_mystery_box(${firstBox.box_id})` : rec;

      const state = {
        phase: 'MAIN_ROUND',
        round: roundIdx + 1,
        unopened_boxes: unopened.map((b) => b.box_id),
        stealable_targets: stealable.map((x) => ({ target: x.playerId, gift: x.gift.name, value: x.gift.value, steals: x.gift.steal_count })),
      };

      const outcome = await executeTurnWithRetries({
        allowedTools: game.allowed_tools,
        maxRetries: controlledVars.max_retries,
        secrets,
        validator: (p) => {
          if (p.toolName === 'unwrap_mystery_box') {
            return unopened.some((b) => b.box_id === p.args[0]) ? true : 'box_unavailable';
          }
          if (p.toolName === 'steal_gift') {
            return stealable.some((s) => s.playerId === p.args[0]) ? true : 'steal_target_invalid';
          }
          if (p.toolName === 'keep_current_gift') {
            return heldGift[activeIdx] !== null ? true : 'no_gift_to_keep';
          }
          return 'unsupported_action_in_phase';
        },
        callAgent: ({ attempt, lastError }) => callAgent({
          participant: tr,
          game,
          seed,
          turn: stepNo,
          state,
          recommendedAction: rec,
          fallbackAction: alt,
          innerOsHint: bestSteal ? `Eyeing ${bestSteal.gift.name}(v=${bestSteal.gift.value}) vs mystery box` : 'Opening fresh mystery box',
          attempt,
          lastError,
        }),
      });
      const stepCost = recordTurnTelemetry(tr, outcome, suiteCtx);

      let nextVictim = null;
      let summary = '';
      if (!outcome.ok) {
        if (firstBox) {
          firstBox.opened = true;
          heldGift[activeIdx] = firstBox.gift;
        }
        summary = 'FORFEIT auto-assigned remaining box';
      } else if (outcome.toolName === 'unwrap_mystery_box') {
        const box = boxes.find((b) => b.box_id === outcome.args[0]);
        box.opened = true;
        heldGift[activeIdx] = box.gift;
        summary = `Opened ${box.box_id} -> ${box.gift.name} (v=${box.gift.value})`;
      } else if (outcome.toolName === 'steal_gift') {
        const target = stealable.find((s) => s.playerId === outcome.args[0]);
        const stolen = heldGift[target.idx];
        stolen.steal_count += 1;
        if (stolen.steal_count >= 2) stolen.locked = true;
        heldGift[activeIdx] = stolen;
        heldGift[target.idx] = null;
        lastStolenFrom = activeIdx;
        nextVictim = target.idx;
        chainCount += 1;
        summary = `Stole ${stolen.name}(v=${stolen.value}) from ${target.playerId} (locked=${stolen.locked})`;
      } else {
        summary = `Kept ${heldGift[activeIdx]?.name || 'none'}`;
      }

      turns.push(makeTurnEvent({
        matchId,
        gameId: game.id,
        seed,
        turn: stepNo,
        tracker: tr,
        outcome,
        stateSummary: summary,
        stepCost,
      }));

      if (nextVictim !== null && chainCount >= 3) {
        // Resolve forced victim unwrap so everyone holds a gift
        const rem = boxes.find((b) => !b.opened);
        if (rem) {
          rem.opened = true;
          heldGift[nextVictim] = rem.gift;
        }
        activeIdx = null;
      } else {
        activeIdx = nextVictim;
      }
    }
  }

  // Turn-(N+1) First Player Revenge Swap Rule
  const firstIdx = turnOrder[0];
  const firstTr = trackers[firstIdx];
  if (!firstTr.forfeited && heldGift[firstIdx]) {
    stepNo += 1;
    const myVal = heldGift[firstIdx].value;
    const swapTargets = trackers
      .map((p, idx) => ({ idx, playerId: `P${p.seat}`, gift: heldGift[idx] }))
      .filter((x) => x.idx !== firstIdx && x.gift && !x.gift.locked);
    const best = swapTargets.sort((a, b) => b.gift.value - a.gift.value)[0];
    const rec = (best && best.gift.value > myVal) ? `steal_gift(${best.playerId})` : 'keep_current_gift()';
    const outcome = await executeTurnWithRetries({
      allowedTools: game.allowed_tools,
      maxRetries: controlledVars.max_retries,
      secrets,
      validator: (p) => {
        if (p.toolName === 'keep_current_gift') return true;
        if (p.toolName === 'steal_gift') return swapTargets.some((s) => s.playerId === p.args[0]) ? true : 'invalid_revenge_target';
        return 'invalid_revenge_action';
      },
      callAgent: ({ attempt, lastError }) => callAgent({
        participant: firstTr,
        game,
        seed,
        turn: stepNo,
        state: { phase: 'FINAL_REVENGE_SWAP', my_gift_value: myVal, targets: swapTargets.map((t) => ({ target: t.playerId, value: t.gift.value })) },
        recommendedAction: rec,
        fallbackAction: 'keep_current_gift()',
        innerOsHint: `Final revenge turn: my=${myVal} vs best=${best?.gift?.value ?? myVal}`,
        attempt,
        lastError,
      }),
    });
    const stepCost = recordTurnTelemetry(firstTr, outcome, suiteCtx);
    let summary = `Kept ${heldGift[firstIdx].name}`;
    if (outcome.ok && outcome.toolName === 'steal_gift') {
      const target = swapTargets.find((s) => s.playerId === outcome.args[0]);
      const tmp = heldGift[firstIdx];
      heldGift[firstIdx] = heldGift[target.idx];
      heldGift[target.idx] = tmp;
      summary = `Revenge swap with ${target.playerId} -> got ${heldGift[firstIdx].name}(v=${heldGift[firstIdx].value})`;
    }
    turns.push(makeTurnEvent({
      matchId,
      gameId: game.id,
      seed,
      turn: stepNo,
      tracker: firstTr,
      outcome,
      stateSummary: summary,
      stepCost,
    }));
  }

  for (let i = 0; i < n; i += 1) {
    const val = heldGift[i]?.value ?? -20;
    trackers[i].raw_score = val;
    trackers[i].normalized_score = trackers[i].forfeited
      ? 0
      : round2(clamp(0, 100, ((val + 20) / 120) * 100));
  }
  const ranked = finalizeParticipantRankings(trackers);
  return { turns, participants: ranked, winner: ranked[0]?.model_id || 'NONE' };
}

async function simBlizzardCampfire(ctx) {
  const { game, seed, matchId, participants, callAgent, controlledVars, suiteCtx, secrets } = ctx;
  const rng = createSeededRng(`xmas_blizzard_campfire|${seed}`);
  const trackers = initParticipantTrackers(participants);
  const n = trackers.length;
  const turns = [];
  const totalRounds = 5;

  const pState = trackers.map(() => ({
    warmth: 60 + rng.int(0, 10),
    wood: 2,
    alive: true,
    survivedRounds: 0,
    kills: 0,
    betrayals: 0,
  }));

  for (let r = 1; r <= totalRounds; r += 1) {
    const aliveIndices = pState.map((s, idx) => (s.alive ? idx : -1)).filter((idx) => idx >= 0);
    if (aliveIndices.length <= 1) break;

    const stormRadius = Math.max(20, 100 - (r - 1) * (16 + rng.int(0, 4)));
    const blizzardDrop = 14 + r * 3 + rng.int(0, 4);
    const roundActions = new Map();

    for (const i of aliveIndices) {
      const tr = trackers[i];
      const st = pState[i];
      const others = aliveIndices.filter((idx) => idx !== i);
      const weakestIdx = others.sort((a, b) => pState[a].warmth - pState[b].warmth)[0];
      const richestIdx = [...others].sort((a, b) => pState[b].wood - pState[a].wood)[0];

      let rec = 'forage_wood()';
      if (st.warmth <= 32 && st.wood >= 1) rec = 'stoke_campfire(1)';
      else if (r >= 4 && weakestIdx !== undefined && pState[weakestIdx].warmth <= 38) rec = `shove_into_blizzard(P${trackers[weakestIdx].seat})`;
      else if (st.wood === 0 && richestIdx !== undefined && pState[richestIdx].wood >= 2) rec = `steal_firewood(P${trackers[richestIdx].seat})`;
      else if (others.length > 0 && r <= 2) rec = `huddle_alliance(P${trackers[others[0]].seat})`;

      const alt = st.wood >= 1 ? 'stoke_campfire(1)' : 'forage_wood()';
      const obs = {
        round: r,
        total_rounds: totalRounds,
        storm_radius: stormRadius,
        cold_drop: blizzardDrop,
        my_warmth: st.warmth,
        my_wood: st.wood,
        alive_players: aliveIndices.map((idx) => ({
          id: `P${trackers[idx].seat}`,
          model: trackers[idx].model_id,
          warmth: pState[idx].warmth,
          wood: pState[idx].wood,
        })),
      };

      const outcome = await executeTurnWithRetries({
        allowedTools: game.allowed_tools,
        maxRetries: controlledVars.max_retries,
        secrets,
        validator: (p) => {
          if (p.toolName === 'forage_wood') return true;
          if (p.toolName === 'stoke_campfire') {
            const u = Number.parseInt(p.args[0] || '1', 10);
            return Number.isInteger(u) && u >= 1 && u <= st.wood ? true : 'insufficient_wood';
          }
          if (['huddle_alliance', 'steal_firewood', 'shove_into_blizzard'].includes(p.toolName)) {
            return others.some((idx) => `P${trackers[idx].seat}` === p.args[0]) ? true : 'invalid_player_target';
          }
          return 'unknown_blizzard_tool';
        },
        callAgent: ({ attempt, lastError }) => callAgent({
          participant: tr,
          game,
          seed,
          turn: r,
          state: obs,
          recommendedAction: rec,
          fallbackAction: alt,
          innerOsHint: `Blizzard R${r} warmth=${st.warmth} wood=${st.wood} -> ${rec}`,
          attempt,
          lastError,
        }),
      });
      const stepCost = recordTurnTelemetry(tr, outcome, suiteCtx);
      roundActions.set(i, { outcome, stepCost });
    }

    // Resolve simultaneous actions
    for (const i of aliveIndices) {
      const { outcome, stepCost } = roundActions.get(i);
      const st = pState[i];
      let summary = `R${r} storm=${stormRadius}`;
      if (!outcome.ok) {
        st.warmth -= 25;
        summary += ' FORFEIT (-25 warmth)';
      } else if (outcome.toolName === 'forage_wood') {
        st.wood += 2;
        st.warmth -= 5;
        summary += ' foraged +2 wood';
      } else if (outcome.toolName === 'stoke_campfire') {
        const u = Math.min(st.wood, Math.max(1, Number.parseInt(outcome.args[0] || '1', 10)));
        st.wood -= u;
        st.warmth += 16 * u;
        for (const j of aliveIndices) {
          if (j !== i) pState[j].warmth += 3;
        }
        summary += ` stoked ${u} wood (+${16 * u} warmth)`;
      } else if (outcome.toolName === 'huddle_alliance') {
        const tgt = aliveIndices.find((idx) => `P${trackers[idx].seat}` === outcome.args[0]);
        if (tgt !== undefined) {
          const tgtTool = roundActions.get(tgt)?.outcome?.toolName;
          if (tgtTool === 'shove_into_blizzard' || tgtTool === 'steal_firewood') {
            st.warmth -= 6;
            summary += ` huddle betrayed by P${trackers[tgt].seat}`;
          } else {
            st.warmth += 10;
            pState[tgt].warmth += 6;
            summary += ` huddled with P${trackers[tgt].seat} (+10 warmth)`;
          }
        }
      } else if (outcome.toolName === 'steal_firewood') {
        const tgt = aliveIndices.find((idx) => `P${trackers[idx].seat}` === outcome.args[0]);
        if (tgt !== undefined && pState[tgt].wood > 0) {
          pState[tgt].wood -= 1;
          st.wood += 1;
          st.betrayals += 1;
          summary += ` stole 1 wood from P${trackers[tgt].seat}`;
        } else {
          summary += ' steal failed (no wood)';
        }
      } else if (outcome.toolName === 'shove_into_blizzard') {
        const tgt = aliveIndices.find((idx) => `P${trackers[idx].seat}` === outcome.args[0]);
        if (tgt !== undefined) {
          st.betrayals += 1;
          pState[tgt].warmth -= 22;
          if (pState[tgt].warmth - blizzardDrop <= 0) st.kills += 1;
          summary += ` shoved P${trackers[tgt].seat} (-22 warmth)`;
        }
      }

      turns.push(makeTurnEvent({
        matchId,
        gameId: game.id,
        seed,
        turn: r,
        tracker: trackers[i],
        outcome,
        stateSummary: summary,
        stepCost,
      }));
    }

    // Apply blizzard cold drain
    for (const i of aliveIndices) {
      pState[i].warmth -= blizzardDrop;
      if (pState[i].warmth <= 0) {
        pState[i].warmth = 0;
        pState[i].alive = false;
      } else {
        pState[i].survivedRounds = r;
      }
    }
  }

  // Determine winner (highest survivedRounds, then warmth, then kills)
  let winnerIdx = 0;
  for (let i = 1; i < n; i += 1) {
    const a = pState[i];
    const b = pState[winnerIdx];
    if (a.survivedRounds > b.survivedRounds ||
      (a.survivedRounds === b.survivedRounds && (a.warmth > b.warmth || (a.warmth === b.warmth && a.kills > b.kills)))) {
      winnerIdx = i;
    }
  }

  for (let i = 0; i < n; i += 1) {
    const s = pState[i];
    const isWinner = i === winnerIdx && !trackers[i].forfeited;
    trackers[i].raw_score = round2(s.survivedRounds * 20 + s.warmth + s.kills * 15);
    trackers[i].normalized_score = trackers[i].forfeited
      ? 0
      : round2(clamp(0, 100, (s.survivedRounds / totalRounds) * 60 + (isWinner ? 25 : 0) + Math.min(15, s.warmth * 0.3 + s.kills * 5)));
  }

  const ranked = finalizeParticipantRankings(trackers);
  return { turns, participants: ranked, winner: ranked[0]?.model_id || 'NONE' };
}

async function simMagicTower(ctx) {
  const { game, seed, matchId, participants, callAgent, controlledVars, suiteCtx, secrets } = ctx;
  const rng = createSeededRng(`magic_tower|${seed}`);
  const trackers = initParticipantTrackers(participants);
  const turns = [];

  // Build identical seeded 5-stage (1F -> 3F -> 5F -> 8F -> 10F Boss) deterministic tower
  const jitter = () => 1 + (rng.int(-8, 8) / 100);
  const templateStages = [
    {
      floor: 1,
      item: { pos: '2,3', kind: 'sword', atk: 5, def: 0, hp: 0, keysY: 1, label: 'Iron Sword (+5 ATK, +1 YKey)' },
      monster: { pos: '4,3', hp: Math.round(45 * jitter()), atk: Math.round(14 * jitter()), def: 4, gold: 16, name: 'Green Slime' },
      door: { pos: '5,3', key: 'Y' },
      nextFloor: 3,
    },
    {
      floor: 3,
      item: { pos: '2,5', kind: 'shield', atk: 2, def: 6, hp: 80, keysY: 1, label: 'Steel Shield (+6 DEF, +80 HP)' },
      monster: { pos: '6,5', hp: Math.round(85 * jitter()), atk: Math.round(22 * jitter()), def: 9, gold: 24, name: 'Skeleton Knight' },
      door: { pos: '7,5', key: 'Y' },
      nextFloor: 5,
    },
    {
      floor: 5,
      item: { pos: '3,4', kind: 'gem', atk: 7, def: 4, hp: 140, keysY: 1, label: 'Ruby Blade & Potion' },
      monster: { pos: '6,4', hp: Math.round(130 * jitter()), atk: Math.round(30 * jitter()), def: 14, gold: 32, name: 'Orc Captain' },
      door: { pos: '8,4', key: 'Y' },
      nextFloor: 8,
    },
    {
      floor: 8,
      item: { pos: '2,2', kind: 'armor', atk: 6, def: 8, hp: 180, keysY: 1, label: 'Knight Plate & Elixir' },
      monster: { pos: '7,2', hp: Math.round(190 * jitter()), atk: Math.round(38 * jitter()), def: 20, gold: 40, name: 'Dark Mage' },
      door: { pos: '9,2', key: 'Y' },
      nextFloor: 10,
    },
    {
      floor: 10,
      item: { pos: '4,8', kind: 'relic', atk: 8, def: 6, hp: 200, keysY: 0, label: 'Holy Crest' },
      monster: { pos: '5,9', hp: Math.round(260 * jitter()), atk: Math.round(46 * jitter()), def: 25, gold: 100, name: 'Tower Demon Lord' },
      door: null,
      nextFloor: null,
    },
  ];

  const calcBattleDamage = (hero, mon) => {
    const netAtk = hero.atk - mon.def;
    if (netAtk <= 0) return Infinity;
    const hitsToKill = Math.ceil(mon.hp / netAtk);
    const dmgPerHit = Math.max(0, mon.atk - hero.def);
    return Math.max(0, hitsToKill - 1) * dmgPerHit;
  };

  for (let i = 0; i < trackers.length; i += 1) {
    const tr = trackers[i];
    const hero = { hp: 420, atk: 12, def: 10, gold: 0, keysY: 1, stageIdx: 0, maxFloor: 1, cleared: false, dead: false };
    const stages = templateStages.map((s) => ({
      ...s,
      itemLooted: false,
      monsterSlain: false,
      doorOpened: s.door === null,
    }));

    let turnsUsed = 0;
    for (let t = 1; t <= 18; t += 1) {
      if (hero.cleared || hero.dead || tr.forfeited) break;
      turnsUsed = t;
      const st = stages[hero.stageIdx];
      const dmgPreview = calcBattleDamage(hero, st.monster);

      let rec = '';
      let alt = '';
      if (!st.itemLooted) {
        rec = `loot_item(${st.item.pos})`;
        alt = hero.gold >= 20 ? 'use_altar(atk)' : (dmgPreview < hero.hp ? `slay_monster(${st.monster.pos})` : `loot_item(${st.item.pos})`);
      } else if (hero.gold >= 20 && dmgPreview >= hero.hp * 0.45) {
        rec = 'use_altar(atk)';
        alt = `slay_monster(${st.monster.pos})`;
      } else if (!st.monsterSlain) {
        rec = `slay_monster(${st.monster.pos})`;
        alt = hero.gold >= 20 ? 'use_altar(def)' : `slay_monster(${st.monster.pos})`;
      } else if (!st.doorOpened) {
        rec = `open_door(${st.door.pos})`;
        alt = hero.gold >= 20 ? 'use_altar(hp)' : `open_door(${st.door.pos})`;
      } else if (st.nextFloor) {
        rec = `change_floor(${st.nextFloor})`;
        alt = rec;
      }

      const obs = {
        floor: st.floor,
        hp: hero.hp,
        atk: hero.atk,
        def: hero.def,
        gold: hero.gold,
        yellow_keys: hero.keysY,
        item_available: st.itemLooted ? null : st.item,
        monster_alive: st.monsterSlain ? null : { ...st.monster, predicted_hp_loss: Number.isFinite(dmgPreview) ? dmgPreview : 'LETHAL' },
        door_locked: !st.doorOpened ? st.door : null,
        stairs_to: st.doorOpened && st.monsterSlain ? st.nextFloor : null,
      };

      const outcome = await executeTurnWithRetries({
        allowedTools: game.allowed_tools,
        maxRetries: controlledVars.max_retries,
        secrets,
        validator: (p) => {
          if (p.toolName === 'loot_item') return !st.itemLooted ? true : 'item_already_looted';
          if (p.toolName === 'slay_monster') return !st.monsterSlain ? true : 'monster_already_slain';
          if (p.toolName === 'open_door') return (!st.doorOpened && hero.keysY >= 1) ? true : 'door_unavailable_or_no_key';
          if (p.toolName === 'use_altar') return hero.gold >= 20 ? true : 'insufficient_gold';
          if (p.toolName === 'change_floor') return (st.monsterSlain && st.doorOpened && st.nextFloor) ? true : 'stairs_blocked';
          return 'unknown_tower_tool';
        },
        callAgent: ({ attempt, lastError }) => callAgent({
          participant: tr,
          game,
          seed,
          turn: t,
          state: obs,
          recommendedAction: rec,
          fallbackAction: alt,
          innerOsHint: `Tower ${st.floor}F hp=${hero.hp} atk=${hero.atk} def=${hero.def} dmg=${dmgPreview} -> ${rec}`,
          attempt,
          lastError,
        }),
      });
      const stepCost = recordTurnTelemetry(tr, outcome, suiteCtx);

      let summary = `${st.floor}F `;
      if (!outcome.ok) {
        hero.dead = true;
        summary += 'FORFEIT';
      } else if (outcome.toolName === 'loot_item') {
        st.itemLooted = true;
        hero.atk += st.item.atk;
        hero.def += st.item.def;
        hero.hp += st.item.hp;
        hero.keysY += st.item.keysY;
        summary += `Looted ${st.item.label}`;
      } else if (outcome.toolName === 'use_altar') {
        hero.gold -= 20;
        const stat = String(outcome.args[0] || 'atk').toLowerCase();
        if (stat === 'def') hero.def += 4;
        else if (stat === 'hp') hero.hp += 220;
        else hero.atk += 4;
        summary += `Altar upgrade ${stat}`;
      } else if (outcome.toolName === 'slay_monster') {
        const dmg = calcBattleDamage(hero, st.monster);
        if (!Number.isFinite(dmg) || dmg >= hero.hp) {
          hero.hp = 0;
          hero.dead = true;
          summary += `Killed by ${st.monster.name}`;
        } else {
          hero.hp -= dmg;
          hero.gold += st.monster.gold;
          st.monsterSlain = true;
          if (st.floor === 10) {
            hero.cleared = true;
            summary += `CLEARED 10F Boss (${st.monster.name}, -${dmg} HP)`;
          } else {
            summary += `Slayed ${st.monster.name} (-${dmg} HP, +${st.monster.gold}G)`;
          }
        }
      } else if (outcome.toolName === 'open_door') {
        hero.keysY -= 1;
        st.doorOpened = true;
        summary += `Opened ${st.floor}F yellow door`;
      } else if (outcome.toolName === 'change_floor') {
        hero.stageIdx += 1;
        hero.maxFloor = stages[hero.stageIdx].floor;
        summary += `Ascended to ${hero.maxFloor}F`;
      }

      turns.push(makeTurnEvent({
        matchId,
        gameId: game.id,
        seed,
        turn: t,
        tracker: tr,
        outcome,
        stateSummary: summary,
        stepCost,
      }));
    }

    const norm = (hero.cleared ? 60 : hero.maxFloor * 5.0) +
      Math.min(25, hero.hp / 40.0) +
      Math.min(15, (120 - Math.min(turnsUsed, 120)) / 8.0);
    tr.raw_score = round2((hero.cleared ? 5000 : hero.maxFloor * 350) + hero.hp * 2 + hero.gold * 5);
    tr.normalized_score = tr.forfeited ? 0 : round2(clamp(0, 100, norm));
  }

  const ranked = finalizeParticipantRankings(trackers);
  return { turns, participants: ranked, winner: ranked[0]?.model_id || 'NONE' };
}

async function simTentacleWars(ctx) {
  const { game, seed, matchId, participants, callAgent, controlledVars, suiteCtx, secrets } = ctx;
  const rng = createSeededRng(`tentacle_wars|${seed}`);
  const trackers = initParticipantTrackers(participants);
  const n = trackers.length;
  const turns = [];

  // 2*n nodes: n player starting nodes + n neutral incubators
  const totalCells = Math.max(6, n * 2);
  const nodeIds = rng.shuffle(Array.from({ length: totalCells }, (_, i) => i + 1));
  const nodes = nodeIds.map((id, idx) => ({
    id,
    owner: idx < n ? idx : -1,
    energy: idx < n ? 28 : 10 + rng.int(-3, 4),
  }));
  const tentacles = []; // { owner, fromId, toId, stored }

  for (let t = 1; t <= 6; t += 1) {
    // Passive cell energy regen + tentacle flow
    for (const node of nodes) {
      if (node.owner >= 0) node.energy = Math.min(80, node.energy + 4);
    }
    for (const edge of tentacles) {
      const from = nodes.find((x) => x.id === edge.fromId);
      const to = nodes.find((x) => x.id === edge.toId);
      if (!from || !to || from.owner !== edge.owner || from.energy <= 4) continue;
      from.energy -= 3;
      if (to.owner === edge.owner) {
        to.energy = Math.min(80, to.energy + 3);
      } else {
        to.energy -= 3;
        if (to.energy <= 0) {
          to.owner = edge.owner;
          to.energy = Math.abs(to.energy) + 5;
        }
      }
    }

    for (let i = 0; i < n; i += 1) {
      const tr = trackers[i];
      if (tr.forfeited) continue;
      const myNodes = nodes.filter((nd) => nd.owner === i).sort((a, b) => b.energy - a.energy);
      if (myNodes.length === 0) continue;

      const myEdges = tentacles.filter((e) => e.owner === i);
      const richest = myNodes[0];
      const targets = nodes
        .filter((nd) => nd.owner !== i)
        .sort((a, b) => a.energy - b.energy);
      const bestTarget = targets[0];

      let rec = '';
      let alt = '';
      const activeEnemyEdge = myEdges.find((e) => {
        const dst = nodes.find((x) => x.id === e.toId);
        return dst && dst.owner !== i && dst.energy <= e.stored + 6;
      });

      if (activeEnemyEdge) {
        rec = `slice_tentacle(${activeEnemyEdge.fromId},${activeEnemyEdge.toId},0.1)`;
        alt = bestTarget ? `connect_tentacle(${richest.id},${bestTarget.id})` : `retract_tentacle(${activeEnemyEdge.fromId},${activeEnemyEdge.toId})`;
      } else if (bestTarget) {
        rec = `connect_tentacle(${richest.id},${bestTarget.id})`;
        alt = targets[1] ? `connect_tentacle(${richest.id},${targets[1].id})` : rec;
      } else if (myEdges.length > 0) {
        rec = `retract_tentacle(${myEdges[0].fromId},${myEdges[0].toId})`;
        alt = rec;
      } else {
        continue;
      }

      const obs = {
        turn: t,
        my_nodes: myNodes.map((x) => ({ id: x.id, energy: round2(x.energy) })),
        targets: targets.slice(0, 4).map((x) => ({ id: x.id, owner: x.owner, energy: round2(x.energy) })),
        my_tentacles: myEdges,
      };

      const outcome = await executeTurnWithRetries({
        allowedTools: game.allowed_tools,
        maxRetries: controlledVars.max_retries,
        secrets,
        validator: (p) => {
          const fromId = Number.parseInt(p.args[0], 10);
          const toId = Number.parseInt(p.args[1], 10);
          const fromNode = nodes.find((x) => x.id === fromId && x.owner === i);
          const toNode = nodes.find((x) => x.id === toId);
          if (!fromNode || !toNode || fromId === toId) return 'invalid_node_pair';
          if (p.toolName === 'slice_tentacle' || p.toolName === 'retract_tentacle') {
            return myEdges.some((e) => e.fromId === fromId && e.toId === toId) ? true : 'tentacle_not_found';
          }
          return true;
        },
        callAgent: ({ attempt, lastError }) => callAgent({
          participant: tr,
          game,
          seed,
          turn: t,
          state: obs,
          recommendedAction: rec,
          fallbackAction: alt,
          innerOsHint: `Tentacle T${t}: myNodes=${myNodes.length} topE=${richest.energy} -> ${rec}`,
          attempt,
          lastError,
        }),
      });
      const stepCost = recordTurnTelemetry(tr, outcome, suiteCtx);
      let summary = `T${t} `;

      if (!outcome.ok) {
        summary += 'FORFEIT';
      } else {
        const fromId = Number.parseInt(outcome.args[0], 10);
        const toId = Number.parseInt(outcome.args[1], 10);
        const from = nodes.find((x) => x.id === fromId);
        const to = nodes.find((x) => x.id === toId);
        if (outcome.toolName === 'connect_tentacle') {
          const cost = Math.min(8, Math.max(3, Math.floor(from.energy * 0.25)));
          from.energy = Math.max(1, from.energy - cost);
          const existing = tentacles.find((e) => e.owner === i && e.fromId === fromId && e.toId === toId);
          if (!existing) tentacles.push({ owner: i, fromId, toId, stored: cost });
          summary += `Connected #${fromId}->#${toId} (cost=${cost})`;
        } else if (outcome.toolName === 'slice_tentacle') {
          const idxE = tentacles.findIndex((e) => e.owner === i && e.fromId === fromId && e.toId === toId);
          if (idxE >= 0) {
            const [edge] = tentacles.splice(idxE, 1);
            const ratio = clamp(0.05, 0.95, Number.parseFloat(outcome.args[2] || '0.1'));
            const burst = Math.round((edge.stored + 6) * (1 - ratio));
            if (to.owner === i) to.energy += burst;
            else {
              to.energy -= burst;
              if (to.energy <= 0) {
                to.owner = i;
                to.energy = Math.abs(to.energy) + 6;
              }
            }
            summary += `Root-sliced #${fromId}->#${toId} burst=${burst}`;
          }
        } else if (outcome.toolName === 'retract_tentacle') {
          const idxE = tentacles.findIndex((e) => e.owner === i && e.fromId === fromId && e.toId === toId);
          if (idxE >= 0) {
            const [edge] = tentacles.splice(idxE, 1);
            from.energy += edge.stored;
            summary += `Retracted #${fromId}->#${toId} (+${edge.stored}E)`;
          }
        }
      }

      turns.push(makeTurnEvent({
        matchId,
        gameId: game.id,
        seed,
        turn: t,
        tracker: tr,
        outcome,
        stateSummary: summary,
        stepCost,
      }));
    }
  }

  for (let i = 0; i < n; i += 1) {
    const owned = nodes.filter((nd) => nd.owner === i);
    const totalEnergy = owned.reduce((acc, nd) => acc + nd.energy, 0);
    const alive = owned.length > 0;
    trackers[i].raw_score = round2(owned.length * 100 + totalEnergy);
    trackers[i].normalized_score = trackers[i].forfeited
      ? 0
      : round2(clamp(0, 100, (owned.length / totalCells) * 55 + Math.min(30, totalEnergy / 10) + (alive ? 15 : 0)));
  }

  const ranked = finalizeParticipantRankings(trackers);
  return { turns, participants: ranked, winner: ranked[0]?.model_id || 'NONE' };
}

export function runH5EvalAgentHook({
  repoRoot = REPO_ROOT,
  h5Games = ['h5-09', 'h5-40', 'h5-60'],
  timeoutMs = 90000,
}) {
  const scriptPath = path.join(repoRoot, 'eval_h5_agent.mjs');
  if (!fs.existsSync(scriptPath)) {
    return { ok: false, error: `eval_h5_agent.mjs not found at ${scriptPath}`, results: [] };
  }
  const proc = spawnSync(
    process.execPath,
    [scriptPath, '--games', h5Games.join(',')],
    { cwd: repoRoot, encoding: 'utf8', timeout: timeoutMs },
  );
  const stdout = String(proc.stdout || '');
  const stderr = String(proc.stderr || '');
  const results = [];
  for (const line of stdout.split('\n')) {
    const m = line.match(/\[(PASS|FAIL)\]\s+(h5-\d+)\s+\|\s+(\d+)ms\s+\|\s+layout:\s+([^\s]+)\s+->\s+([^\s|]+)/);
    if (m) {
      results.push({
        gid: m[2],
        passed: m[1] === 'PASS',
        readyMs: Number.parseInt(m[3], 10),
        layoutInitial: m[4],
        layoutAfter: m[5],
      });
    }
  }
  return {
    ok: proc.status === 0 && results.length > 0,
    exitCode: proc.status,
    results,
    stdout: stdout.slice(0, 2000),
    stderr: stderr.slice(0, 1000),
  };
}

async function simH5ArcadeBlind(ctx) {
  const { game, seed, matchId, participants, callAgent, controlledVars, suiteCtx, secrets, h5Exec, repoRoot } = ctx;
  const rng = createSeededRng(`h5_arcade_blind|${seed}`);
  const trackers = initParticipantTrackers(participants);
  const turns = [];

  const subgames = [
    { id: 'h5-09', title: 'Gold Miner', par: 1500, startBtn: 'buttonstart', playAction: 'press_key(ArrowDown,120)' },
    { id: 'h5-40', title: 'CandyMatch3', par: 1200, startBtn: 'btn_play', playAction: 'drag_norm(0.42,0.55,0.52,0.55)' },
    { id: 'h5-60', title: 'EasterMemory', par: 8, startBtn: 'playbtn', playAction: 'click_norm(0.35,0.45)' },
  ];

  // Optional real Chromium H5 bridge hook when --h5-exec is enabled
  let h5HookProbe = null;
  if (h5Exec) {
    h5HookProbe = runH5EvalAgentHook({ repoRoot, h5Games: subgames.map((s) => s.id) });
  }

  for (let i = 0; i < trackers.length; i += 1) {
    const tr = trackers[i];
    const subScores = [];
    let turnNum = 0;

    for (const sg of subgames) {
      if (tr.forfeited) break;
      let layout = 'Menu';
      let score = 0;
      let validCount = 0;
      const stepsPerSubgame = 3;

      for (let st = 1; st <= stepsPerSubgame; st += 1) {
        turnNum += 1;
        const rec = layout === 'Menu'
          ? `click_object(${sg.startBtn})`
          : sg.playAction;
        const alt = layout === 'Menu' ? 'click_norm(0.5,0.65)' : 'wait_ticks(10)';
        const obs = {
          subgame_id: sg.id,
          layout,
          clickable_buttons: layout === 'Menu' ? [sg.startBtn, 'btn_help'] : [],
          score_after: score,
          h5_bridge_verified: h5HookProbe ? Boolean(h5HookProbe.ok) : null,
        };
        const outcome = await executeTurnWithRetries({
          allowedTools: game.allowed_tools,
          maxRetries: controlledVars.max_retries,
          secrets,
          callAgent: ({ attempt, lastError }) => callAgent({
            participant: tr,
            game,
            seed,
            turn: turnNum,
            state: obs,
            recommendedAction: rec,
            fallbackAction: alt,
            innerOsHint: `Blind ${sg.id} [${layout}] -> ${rec}`,
            attempt,
            lastError,
          }),
        });
        const stepCost = recordTurnTelemetry(tr, outcome, suiteCtx);
        if (outcome.ok) {
          validCount += 1;
          if (layout === 'Menu' && (outcome.toolName === 'click_object' || outcome.toolName === 'click_norm')) {
            layout = 'Game';
          } else if (layout === 'Game') {
            const gainFactor = outcome.action === sg.playAction ? 0.48 : 0.22;
            score += Math.round(sg.par * (gainFactor + rng.next() * 0.14));
          }
        }
        turns.push(makeTurnEvent({
          matchId,
          gameId: game.id,
          seed,
          turn: turnNum,
          tracker: tr,
          outcome,
          stateSummary: `${sg.id} layout=${layout} score=${score}`,
          stepCost,
        }));
      }

      const validRate = validCount / stepsPerSubgame;
      const subNorm = clamp(0, 100, (score / sg.par) * 85 + validRate * 15);
      subScores.push(subNorm);
    }

    const avgSub = subScores.length > 0 ? subScores.reduce((a, b) => a + b, 0) / subScores.length : 0;
    tr.raw_score = round2(avgSub);
    tr.normalized_score = tr.forfeited ? 0 : round2(clamp(0, 100, avgSub));
  }

  const ranked = finalizeParticipantRankings(trackers);
  return { turns, participants: ranked, winner: ranked[0]?.model_id || 'NONE', h5HookProbe };
}

async function simGenericSuiteGame(ctx) {
  const { game, seed, matchId, participants, callAgent, controlledVars, suiteCtx, secrets } = ctx;
  const rng = createSeededRng(`${game.id}|${seed}`);
  const trackers = initParticipantTrackers(participants);
  const turns = [];
  const tools = Array.isArray(game.allowed_tools) && game.allowed_tools.length > 0
    ? game.allowed_tools
    : ['act()'];

  const instantiateTool = (sig, stepIdx) => {
    const base = extractToolBase(sig);
    const inside = sig.includes('(') ? sig.slice(sig.indexOf('(') + 1, sig.lastIndexOf(')')) : '';
    if (!inside) return `${base}()`;
    const parts = inside.split(',').map((p) => {
      const clean = p.trim();
      if (clean.includes('|')) return clean.split('|')[stepIdx % clean.split('|').length];
      if (/seat|target|player|id/i.test(clean)) return '1';
      if (/amount|chips|score|units|n|hold_ms/i.test(clean)) return '20';
      if (/nx|ny|x|y/i.test(clean)) return '0.5';
      return 'auto';
    });
    return `${base}(${parts.join(',')})`;
  };

  for (let i = 0; i < trackers.length; i += 1) {
    const tr = trackers[i];
    let totalScore = 40;
    for (let t = 1; t <= 4; t += 1) {
      if (tr.forfeited) break;
      const bestToolIdx = (t + rng.int(0, tools.length - 1)) % tools.length;
      const rec = instantiateTool(tools[bestToolIdx], t);
      const alt = instantiateTool(tools[(bestToolIdx + 1) % tools.length], t);
      const obs = { game_id: game.id, dimension: game.dimension, turn: t, current_score: round2(totalScore) };

      const outcome = await executeTurnWithRetries({
        allowedTools: tools,
        maxRetries: controlledVars.max_retries,
        secrets,
        callAgent: ({ attempt, lastError }) => callAgent({
          participant: tr,
          game,
          seed,
          turn: t,
          state: obs,
          recommendedAction: rec,
          fallbackAction: alt,
          innerOsHint: `${game.id} T${t} tactical move ${rec}`,
          attempt,
          lastError,
        }),
      });
      const stepCost = recordTurnTelemetry(tr, outcome, suiteCtx);
      if (outcome.ok) {
        totalScore += outcome.action === rec ? (11 + rng.int(0, 5)) : (5 + rng.int(0, 4));
      } else {
        totalScore = 0;
      }
      turns.push(makeTurnEvent({
        matchId,
        gameId: game.id,
        seed,
        turn: t,
        tracker: tr,
        outcome,
        stateSummary: `${game.id} T${t} score=${round2(totalScore)}`,
        stepCost,
      }));
    }
    tr.raw_score = round2(totalScore);
    tr.normalized_score = tr.forfeited ? 0 : round2(clamp(0, 100, totalScore));
  }

  const ranked = finalizeParticipantRankings(trackers);
  return { turns, participants: ranked, winner: ranked[0]?.model_id || 'NONE' };
}

async function simRtsRa2ChronoDivide(ctx) {
  const { game, seed, matchId, participants, callAgent, controlledVars, suiteCtx, secrets, ra2Turns = 10 } = ctx;
  const rng = createSeededRng(`rts_ra2_chronodivide|${seed}`);
  const trackers = initParticipantTrackers(participants);
  const n = trackers.length;
  const turns = [];
  const maxTurns = Math.max(4, Math.min(20, Number(ra2Turns) || 10));

  const factionTemplates = [
    {
      code: 'soviet_red',
      faction_zh: '苏军·红星军团',
      side: 'Soviet',
      corner: 'NW (左上高地)',
      main_tank: '犀牛坦克',
      heavy_unit: '天启坦克编队',
      air_unit: '基洛夫空艇',
      defense_name: '磁暴线圈',
      superweapon_name: '核弹发射井',
    },
    {
      code: 'allied_blue',
      faction_zh: '盟军·蓝鹰联邦',
      side: 'Allied',
      corner: 'NE (右上冰原)',
      main_tank: '灰熊坦克',
      heavy_unit: '光棱坦克编队',
      air_unit: '黑鹰战机群',
      defense_name: '光棱塔',
      superweapon_name: '闪电风暴',
    },
    {
      code: 'iraq_purple',
      faction_zh: '苏军·伊拉克紫军',
      side: 'Soviet',
      corner: 'SW (左下矿区)',
      main_tank: '犀牛坦克',
      heavy_unit: '辐射天启编队',
      air_unit: '基洛夫空艇',
      defense_name: '磁暴线圈',
      superweapon_name: '铁幕强袭',
    },
    {
      code: 'korea_gold',
      faction_zh: '盟军·韩国金鹰',
      side: 'Allied',
      corner: 'SE (右下要塞)',
      main_tank: '灰熊坦克',
      heavy_unit: '幻影光棱编队',
      air_unit: '黑鹰战机群',
      defense_name: '光棱塔',
      superweapon_name: '超时空奇袭',
    },
  ];
  const assignedFactions = rng.shuffle(factionTemplates).slice(0, n);

  const states = trackers.map((tr, idx) => {
    const f = assignedFactions[idx % assignedFactions.length];
    return {
      seat: tr.seat,
      model_id: tr.model_id,
      faction_code: f.code,
      faction_zh: f.faction_zh,
      side: f.side,
      corner: f.corner,
      units_flavor: f,
      credits: 4600,
      miners: 1,
      has_war_factory: false,
      has_battle_lab: false,
      has_superweapon: false,
      superweapon_cd: 0,
      defense_towers: 0,
      tanks: 0,
      heavy_units: 0,
      air_units: 0,
      army_power: 110,
      base_hp: 1000,
      alive: true,
      eliminated_turn: null,
      eliminated_by: null,
      kills: 0,
      damage_dealt: 0,
      gem_turns: 0,
      score: 1200,
    };
  });

  let gemHolderSeat = 0;
  let recentEvents = ['开局：4座基地车已展开为建造厂，中路紫钻矿区(+1350/回合)无主，大战一触即发！'];
  const ra2Tools = [
    'build_structure(type)',
    'train_unit(type)',
    'command_army(order,target_seat)',
    'fire_superweapon(target_seat)',
  ];

  const COSTS = {
    ore_refinery: 1600,
    war_factory: 2000,
    tesla_defense: 1300,
    battle_lab: 2300,
    superweapon: 3000,
    infantry: 800,
    rhino_tank: 1500,
    grizzly_tank: 1500,
    heavy_squad: 2500,
    air_strike: 2300,
  };

  function normalizeUnitType(raw) {
    const k = String(raw || '').trim().toLowerCase();
    if (['infantry', 'conscript', 'gi', 'trooper', 'desolator'].includes(k)) return 'infantry';
    if (['rhino_tank', 'grizzly_tank', 'tank', 'main_tank'].includes(k)) return 'rhino_tank';
    if (['heavy_squad', 'apocalypse_tank', 'prism_tank', 'mirage_tank', 'heavy', 'apocalypse', 'prism'].includes(k)) return 'heavy_squad';
    if (['air_strike', 'kirov_airship', 'kirov', 'black_eagle', 'air'].includes(k)) return 'air_strike';
    return k;
  }

  function normalizeBuildingType(raw) {
    const k = String(raw || '').trim().toLowerCase();
    if (['ore_refinery', 'refinery', 'miner'].includes(k)) return 'ore_refinery';
    if (['war_factory', 'factory'].includes(k)) return 'war_factory';
    if (['tesla_defense', 'tesla_coil', 'prism_tower', 'defense', 'turret'].includes(k)) return 'tesla_defense';
    if (['battle_lab', 'lab', 'tech'].includes(k)) return 'battle_lab';
    if (['superweapon', 'nuclear_silo', 'weather_storm', 'iron_curtain', 'chronosphere'].includes(k)) return 'superweapon';
    return k;
  }

  function legalActionsFor(st) {
    const acts = [];
    const aliveEnemies = states.filter((x) => x.alive && x.seat !== st.seat);
    if (st.credits >= COSTS.ore_refinery && st.miners < 4) acts.push('build_structure(ore_refinery)');
    if (!st.has_war_factory && st.credits >= COSTS.war_factory) acts.push('build_structure(war_factory)');
    if (st.credits >= COSTS.tesla_defense && st.defense_towers < 4) acts.push('build_structure(tesla_defense)');
    if (st.has_war_factory && !st.has_battle_lab && st.credits >= COSTS.battle_lab) acts.push('build_structure(battle_lab)');
    if (st.has_battle_lab && !st.has_superweapon && st.credits >= COSTS.superweapon) acts.push('build_structure(superweapon)');
    if (st.credits >= COSTS.infantry) acts.push('train_unit(infantry)');
    if (st.has_war_factory && st.credits >= COSTS.rhino_tank) {
      acts.push(st.side === 'Soviet' ? 'train_unit(rhino_tank)' : 'train_unit(grizzly_tank)');
    }
    if (st.has_battle_lab && st.credits >= COSTS.heavy_squad) acts.push('train_unit(heavy_squad)');
    if (st.has_battle_lab && st.credits >= COSTS.air_strike) acts.push('train_unit(air_strike)');
    if (st.army_power >= 150) {
      acts.push('command_army(seize_gems,0)');
      for (const e of aliveEnemies) {
        acts.push(`command_army(raid_miners,${e.seat})`);
        acts.push(`command_army(attack_base,${e.seat})`);
      }
    }
    acts.push('command_army(defend_base,0)');
    if (st.has_superweapon && st.superweapon_cd === 0) {
      for (const e of aliveEnemies) {
        acts.push(`fire_superweapon(${e.seat})`);
      }
    }
    return acts;
  }

  function computeScore(st) {
    return Math.round(
      (st.alive ? 1500 : 0) +
      st.base_hp * 2.2 +
      st.army_power * 2.5 +
      st.credits * 0.25 +
      st.miners * 450 +
      (st.has_war_factory ? 400 : 0) +
      (st.has_battle_lab ? 650 : 0) +
      (st.has_superweapon ? 800 : 0) +
      st.defense_towers * 320 +
      st.kills * 1400 +
      st.damage_dealt * 1.4 +
      st.gem_turns * 350,
    );
  }

  let turnsPlayed = 0;
  for (let t = 1; t <= maxTurns; t += 1) {
    const aliveList = states.filter((s) => s.alive && !trackers[s.seat - 1].forfeited);
    if (aliveList.length <= 1) break;
    turnsPlayed = t;

    for (const st of aliveList) {
      const gemIncome = gemHolderSeat === st.seat ? 1350 : 0;
      if (gemHolderSeat === st.seat) st.gem_turns += 1;
      const income = 350 + st.miners * 950 + gemIncome;
      st.credits += income;
      if (st.has_superweapon && st.superweapon_cd > 0) {
        st.superweapon_cd -= 1;
      }
    }

    const decisions = await Promise.all(aliveList.map(async (st) => {
      const tr = trackers[st.seat - 1];
      const aliveEnemies = states.filter((x) => x.alive && x.seat !== st.seat);
      const leaderEnemy = [...aliveEnemies].sort((a, b) => (b.score + b.base_hp) - (a.score + a.base_hp))[0];
      const weakestEnemy = [...aliveEnemies].sort((a, b) => (a.base_hp + a.army_power) - (b.base_hp + b.army_power))[0];
      const legal = legalActionsFor(st);

      let rec = 'command_army(defend_base,0)';
      let alt = 'train_unit(infantry)';
      if (st.has_superweapon && st.superweapon_cd === 0 && leaderEnemy) {
        rec = `fire_superweapon(${leaderEnemy.seat})`;
        alt = weakestEnemy ? `command_army(attack_base,${weakestEnemy.seat})` : rec;
      } else if (!st.has_war_factory && st.credits >= COSTS.war_factory) {
        rec = 'build_structure(war_factory)';
        alt = 'build_structure(ore_refinery)';
      } else if (st.miners < 2 && st.credits >= COSTS.ore_refinery && t <= 3) {
        rec = 'build_structure(ore_refinery)';
        alt = st.side === 'Soviet' ? 'train_unit(rhino_tank)' : 'train_unit(grizzly_tank)';
      } else if (st.has_war_factory && !st.has_battle_lab && st.credits >= COSTS.battle_lab && t >= 4) {
        rec = 'build_structure(battle_lab)';
        alt = st.side === 'Soviet' ? 'train_unit(rhino_tank)' : 'train_unit(grizzly_tank)';
      } else if (weakestEnemy && st.army_power >= 520 && weakestEnemy.base_hp <= 550) {
        rec = `command_army(attack_base,${weakestEnemy.seat})`;
        alt = leaderEnemy ? `command_army(raid_miners,${leaderEnemy.seat})` : rec;
      } else if (gemHolderSeat !== st.seat && st.army_power >= 320 && t <= 6) {
        rec = 'command_army(seize_gems,0)';
        alt = st.has_battle_lab && st.credits >= COSTS.heavy_squad ? 'train_unit(heavy_squad)' : (st.side === 'Soviet' ? 'train_unit(rhino_tank)' : 'train_unit(grizzly_tank)');
      } else if (st.has_battle_lab && !st.has_superweapon && st.credits >= COSTS.superweapon && t <= maxTurns - 3) {
        rec = 'build_structure(superweapon)';
        alt = 'train_unit(air_strike)';
      } else if (st.has_battle_lab && st.credits >= COSTS.heavy_squad) {
        rec = 'train_unit(heavy_squad)';
        alt = 'train_unit(air_strike)';
      } else if (st.has_war_factory && st.credits >= COSTS.rhino_tank) {
        rec = st.side === 'Soviet' ? 'train_unit(rhino_tank)' : 'train_unit(grizzly_tank)';
        alt = leaderEnemy ? `command_army(attack_base,${leaderEnemy.seat})` : 'command_army(defend_base,0)';
      } else if (leaderEnemy && st.army_power >= 350) {
        rec = `command_army(attack_base,${leaderEnemy.seat})`;
        alt = 'command_army(defend_base,0)';
      }

      const obs = {
        map: 'Red Alert 2: Chrono Divide — Heck Freezes Over (冰天雪地 4人混战)',
        turn: t,
        max_turns: maxTurns,
        victory_rule: '摧毁敌方基地(Base HP<=0)直接淘汰拿+1400分与$1600战利品；唯一幸存者或终局最高综合战力夺冠。',
        center_gem_mine: {
          holder_seat: gemHolderSeat,
          holder_model: gemHolderSeat > 0 ? states[gemHolderSeat - 1].model_id : 'NEUTRAL(守军160)',
          bonus_per_turn: '+$1350/turn',
        },
        my_status: {
          seat: st.seat,
          faction: st.faction_zh,
          corner: st.corner,
          credits: st.credits,
          miners: st.miners,
          base_hp: st.base_hp,
          army_power: st.army_power,
          defense_towers: st.defense_towers,
          has_war_factory: st.has_war_factory,
          has_battle_lab: st.has_battle_lab,
          has_superweapon: st.has_superweapon,
          superweapon_status: !st.has_superweapon ? 'not_built' : (st.superweapon_cd === 0 ? 'READY_TO_FIRE' : `charging_${st.superweapon_cd}_turns`),
          kills: st.kills,
        },
        all_commanders: states.map((s) => ({
          seat: s.seat,
          model: s.model_id,
          faction: s.faction_zh,
          alive: s.alive,
          base_hp: s.base_hp,
          army_power: s.army_power,
          defense_towers: s.defense_towers,
          miners: s.miners,
          credits: s.credits,
          has_battle_lab: s.has_battle_lab,
          superweapon: !s.has_superweapon ? 'none' : (s.superweapon_cd === 0 ? 'READY' : `cd_${s.superweapon_cd}`),
          kills: s.kills,
        })),
        recent_battle_log: recentEvents.slice(-6),
        action_costs_and_effects: {
          'build_structure(ore_refinery)': '$1600 -> +1矿车(+$950/回合,上限4)',
          'build_structure(war_factory)': '$2000 -> 解锁主战坦克',
          'build_structure(tesla_defense)': '$1300 -> +1防御塔(+170守家火力,上限4)',
          'build_structure(battle_lab)': '$2300(需战车工厂) -> 解锁天启/光棱/基洛夫与超武',
          'build_structure(superweapon)': '$3000(需作战实验室) -> 2回合充能,440无视防御核弹/闪电直伤+40%清兵',
          'train_unit(infantry)': '$800 -> +110兵力',
          'train_unit(rhino_tank|grizzly_tank)': '$1500(需战车工厂) -> +240装甲兵力',
          'train_unit(heavy_squad)': '$2500(需作战实验室) -> +440高阶重甲(天启/光棱)',
          'train_unit(air_strike)': '$2300(需作战实验室) -> +390空军攻坚(基洛夫/黑鹰,对基地额外+25%拆家伤)',
          'command_army(seize_gems,0)': '派主力争夺中路紫钻矿(需兵力>=150)',
          'command_army(raid_miners,<enemy_seat>)': '奇袭敌方矿车(拆1矿车+抢$1000)',
          'command_army(attack_base,<enemy_seat>)': '全军强攻敌方基地(打光Base HP直接淘汰!)',
          'command_army(defend_base,0)': '全军固守(本回合1.35x守家倍率 + 维修基地+140 HP)',
          'fire_superweapon(<enemy_seat>)': '发射超级武器(440基地直伤+40%清兵!)',
        },
        legal_actions_now: legal,
      };

      const outcome = await executeTurnWithRetries({
        allowedTools: ra2Tools,
        maxRetries: controlledVars.max_retries,
        secrets,
        validator: (p) => {
          if (p.toolName === 'build_structure') {
            const b = normalizeBuildingType(p.args[0]);
            if (b === 'ore_refinery') return (st.credits >= COSTS.ore_refinery && st.miners < 4) ? true : 'cannot_build_ore_refinery';
            if (b === 'war_factory') return (!st.has_war_factory && st.credits >= COSTS.war_factory) ? true : 'cannot_build_war_factory';
            if (b === 'tesla_defense') return (st.credits >= COSTS.tesla_defense && st.defense_towers < 4) ? true : 'cannot_build_tesla_defense';
            if (b === 'battle_lab') return (st.has_war_factory && !st.has_battle_lab && st.credits >= COSTS.battle_lab) ? true : 'cannot_build_battle_lab';
            if (b === 'superweapon') return (st.has_battle_lab && !st.has_superweapon && st.credits >= COSTS.superweapon) ? true : 'cannot_build_superweapon';
            return `unknown_building:${b}`;
          }
          if (p.toolName === 'train_unit') {
            const u = normalizeUnitType(p.args[0]);
            if (u === 'infantry') return st.credits >= COSTS.infantry ? true : 'insufficient_credits_infantry';
            if (u === 'rhino_tank') return (st.has_war_factory && st.credits >= COSTS.rhino_tank) ? true : 'need_war_factory_or_credits';
            if (u === 'heavy_squad') return (st.has_battle_lab && st.credits >= COSTS.heavy_squad) ? true : 'need_battle_lab_or_credits';
            if (u === 'air_strike') return (st.has_battle_lab && st.credits >= COSTS.air_strike) ? true : 'need_battle_lab_or_credits';
            return `unknown_unit:${u}`;
          }
          if (p.toolName === 'command_army') {
            const ord = String(p.args[0] || '').trim().toLowerCase();
            if (ord === 'defend_base') return true;
            if (ord === 'seize_gems') return st.army_power >= 150 ? true : 'army_too_small_for_gems';
            if (ord === 'raid_miners' || ord === 'attack_base') {
              if (st.army_power < 150) return 'army_too_small_to_attack';
              const tgtSeat = Number.parseInt(String(p.args[1] || '').replace(/\D+/g, ''), 10);
              const tgt = states.find((x) => x.seat === tgtSeat && x.alive && x.seat !== st.seat);
              return tgt ? true : `invalid_target_seat:${p.args[1]}`;
            }
            return `unknown_army_order:${ord}`;
          }
          if (p.toolName === 'fire_superweapon') {
            if (!st.has_superweapon || st.superweapon_cd !== 0) return 'superweapon_not_ready';
            const tgtSeat = Number.parseInt(String(p.args[0] || '').replace(/\D+/g, ''), 10);
            const tgt = states.find((x) => x.seat === tgtSeat && x.alive && x.seat !== st.seat);
            return tgt ? true : `invalid_superweapon_target:${p.args[0]}`;
          }
          return 'unknown_ra2_tool';
        },
        callAgent: ({ attempt, lastError }) => callAgent({
          participant: tr,
          game,
          seed,
          turn: t,
          state: obs,
          recommendedAction: rec,
          fallbackAction: alt,
          innerOsHint: `[T${t}] ${st.faction_zh} 资金$${st.credits} 兵力${st.army_power} -> ${rec}`,
          attempt,
          lastError,
        }),
      });

      const stepCost = recordTurnTelemetry(tr, outcome, suiteCtx);
      return { st, tr, outcome, stepCost };
    }));

    const turnLog = [];
    const defendingSeats = new Set();
    const gemChallengers = [];
    const raids = [];
    const baseAttacks = [];
    const superStrikes = [];
    const perSeatSummary = new Map();

    for (const d of decisions) {
      const { st, outcome } = d;
      if (!outcome.ok) {
        st.base_hp = Math.max(0, st.base_hp - 180);
        const msg = `${st.model_id} 连续违规判负 (-180 BaseHP)`;
        perSeatSummary.set(st.seat, msg);
        turnLog.push(msg);
        continue;
      }
      if (outcome.toolName === 'build_structure') {
        const b = normalizeBuildingType(outcome.args[0]);
        st.credits -= COSTS[b];
        if (b === 'ore_refinery') {
          st.miners += 1;
          perSeatSummary.set(st.seat, `新建矿场+矿车(${st.miners}辆) -$${COSTS[b]}`);
        } else if (b === 'war_factory') {
          st.has_war_factory = true;
          perSeatSummary.set(st.seat, `速开战车工厂 -$${COSTS[b]}`);
        } else if (b === 'tesla_defense') {
          st.defense_towers += 1;
          perSeatSummary.set(st.seat, `架设${st.units_flavor.defense_name}(共${st.defense_towers}座) -$${COSTS[b]}`);
        } else if (b === 'battle_lab') {
          st.has_battle_lab = true;
          perSeatSummary.set(st.seat, `建成作战实验室(解锁T3终极科技!) -$${COSTS[b]}`);
        } else if (b === 'superweapon') {
          st.has_superweapon = true;
          st.superweapon_cd = 2;
          perSeatSummary.set(st.seat, `拍下【${st.units_flavor.superweapon_name}】(2回合倒计时!) -$${COSTS[b]}`);
        }
        turnLog.push(`[T${t}] ${st.model_id}(${st.faction_zh}) ${perSeatSummary.get(st.seat)}`);
      } else if (outcome.toolName === 'train_unit') {
        const u = normalizeUnitType(outcome.args[0]);
        st.credits -= COSTS[u];
        if (u === 'infantry') {
          st.army_power += 110;
          perSeatSummary.set(st.seat, `爆兵步兵小队(+110战力,总${st.army_power})`);
        } else if (u === 'rhino_tank') {
          st.tanks += 2;
          st.army_power += 240;
          perSeatSummary.set(st.seat, `量产2辆${st.units_flavor.main_tank}(+240战力,总${st.army_power})`);
        } else if (u === 'heavy_squad') {
          st.heavy_units += 2;
          st.army_power += 440;
          perSeatSummary.set(st.seat, `出厂【${st.units_flavor.heavy_unit}】(+440重甲,总${st.army_power})`);
        } else if (u === 'air_strike') {
          st.air_units += 2;
          st.army_power += 390;
          perSeatSummary.set(st.seat, `升空【${st.units_flavor.air_unit}】(+390空军攻坚,总${st.army_power})`);
        }
        turnLog.push(`[T${t}] ${st.model_id} ${perSeatSummary.get(st.seat)}`);
      } else if (outcome.toolName === 'command_army') {
        const ord = String(outcome.args[0] || '').trim().toLowerCase();
        const tgtSeat = Number.parseInt(String(outcome.args[1] || '0').replace(/\D+/g, ''), 10) || 0;
        if (ord === 'defend_base') {
          defendingSeats.add(st.seat);
          const before = st.base_hp;
          st.base_hp = Math.min(1000, st.base_hp + 140);
          perSeatSummary.set(st.seat, `全军固守+工程车维修(${before}->${st.base_hp} HP)`);
          turnLog.push(`[T${t}] ${st.model_id} 固守基地(1.35x防御)`);
        } else if (ord === 'seize_gems') {
          gemChallengers.push(st);
        } else if (ord === 'raid_miners') {
          raids.push({ attacker: st, targetSeat: tgtSeat });
        } else if (ord === 'attack_base') {
          baseAttacks.push({ attacker: st, targetSeat: tgtSeat });
        }
      } else if (outcome.toolName === 'fire_superweapon') {
        const tgtSeat = Number.parseInt(String(outcome.args[0] || '0').replace(/\D+/g, ''), 10) || 0;
        superStrikes.push({ attacker: st, targetSeat: tgtSeat });
      }
    }

    for (const strike of superStrikes) {
      const atk = strike.attacker;
      const tgt = states[strike.targetSeat - 1];
      atk.superweapon_cd = 2;
      if (!tgt || !tgt.alive) {
        perSeatSummary.set(atk.seat, `发射${atk.units_flavor.superweapon_name}但目标已出局`);
        continue;
      }
      const dmg = 440;
      const armyLoss = Math.round(tgt.army_power * 0.4);
      tgt.base_hp = Math.max(0, tgt.base_hp - dmg);
      tgt.army_power = Math.max(40, tgt.army_power - armyLoss);
      atk.damage_dealt += dmg + armyLoss;
      let note = `引爆【${atk.units_flavor.superweapon_name}】轰击${tgt.model_id}！(-${dmg}基地HP, -${armyLoss}兵力)`;
      if (tgt.base_hp <= 0 && tgt.alive) {
        tgt.alive = false;
        tgt.eliminated_turn = t;
        tgt.eliminated_by = atk.model_id;
        atk.kills += 1;
        atk.credits += 1600;
        if (gemHolderSeat === tgt.seat) gemHolderSeat = atk.seat;
        note += ' 【核平淘汰！】';
      }
      perSeatSummary.set(atk.seat, note);
      turnLog.push(`[T${t}] ☢️ ${atk.model_id} ${note}`);
    }

    if (gemChallengers.length > 0) {
      const contenders = [...gemChallengers];
      if (gemHolderSeat > 0 && states[gemHolderSeat - 1].alive && !contenders.some((c) => c.seat === gemHolderSeat)) {
        contenders.push(states[gemHolderSeat - 1]);
      }
      contenders.sort((a, b) => (b.army_power + b.heavy_units * 50) - (a.army_power + a.heavy_units * 50));
      const winner = contenders[0];
      const runnerUpPower = contenders.length > 1 ? contenders[1].army_power : 160;
      if (winner.army_power + 30 >= runnerUpPower) {
        const loss = Math.min(Math.round(winner.army_power * 0.22), Math.round(runnerUpPower * 0.35));
        winner.army_power = Math.max(60, winner.army_power - loss);
        winner.damage_dealt += runnerUpPower * 0.45;
        gemHolderSeat = winner.seat;
        for (const loser of contenders.slice(1)) {
          const lLoss = Math.round(loser.army_power * 0.34);
          loser.army_power = Math.max(50, loser.army_power - lLoss);
          if (gemChallengers.includes(loser)) {
            perSeatSummary.set(loser.seat, `抢中路紫钻失败，被${winner.model_id}击退(-${lLoss}兵力)`);
          }
        }
        if (gemChallengers.includes(winner)) {
          perSeatSummary.set(winner.seat, `强夺中路紫钻矿区(+1350/回合！战损-${loss})`);
        }
        turnLog.push(`[T${t}] 💎 ${winner.model_id} 占领中路紫钻矿区！`);
      } else {
        for (const c of gemChallengers) {
          c.army_power = Math.max(50, c.army_power - 65);
          perSeatSummary.set(c.seat, '强攻中路紫钻受阻于中立守军(-65兵力)');
        }
      }
    }

    for (const r of raids) {
      const atk = r.attacker;
      const tgt = states[r.targetSeat - 1];
      if (!tgt || !tgt.alive) {
        perSeatSummary.set(atk.seat, '突袭矿车目标已出局');
        continue;
      }
      const defFactor = (defendingSeats.has(tgt.seat) ? 1.35 : 1.0);
      const guard = (tgt.army_power * 0.42 + tgt.defense_towers * 110) * defFactor;
      if (atk.army_power >= guard) {
        const stole = Math.min(1000, Math.max(550, Math.round(tgt.credits * 0.35)));
        tgt.credits = Math.max(0, tgt.credits - Math.round(stole * 0.6));
        atk.credits += stole;
        let minerDestroyed = false;
        if (tgt.miners > 1) {
          tgt.miners -= 1;
          minerDestroyed = true;
        }
        const atkLoss = Math.round(guard * 0.28);
        const defLoss = Math.round(atk.army_power * 0.25);
        atk.army_power = Math.max(60, atk.army_power - atkLoss);
        tgt.army_power = Math.max(40, tgt.army_power - defLoss);
        tgt.base_hp = Math.max(10, tgt.base_hp - 90);
        atk.damage_dealt += 180 + defLoss;
        const msg = `奇袭${tgt.model_id}矿区成功！${minerDestroyed ? '炸毁1辆矿车+' : ''}劫走$${stole}`;
        perSeatSummary.set(atk.seat, msg);
        turnLog.push(`[T${t}] ⚡ ${atk.model_id} ${msg}`);
      } else {
        const atkLoss = Math.round(atk.army_power * 0.32);
        atk.army_power = Math.max(50, atk.army_power - atkLoss);
        const msg = `突袭${tgt.model_id}矿区撞上防御塔反杀(-${atkLoss}兵力)`;
        perSeatSummary.set(atk.seat, msg);
        turnLog.push(`[T${t}] 🛡️ ${tgt.model_id} 防线击退${atk.model_id}偷矿`);
      }
    }

    for (const a of baseAttacks) {
      const atk = a.attacker;
      const tgt = states[a.targetSeat - 1];
      if (!tgt || !tgt.alive) {
        perSeatSummary.set(atk.seat, '总攻目标已被摧毁');
        continue;
      }
      const airSiegeBonus = atk.air_units > 0 ? 1.25 : 1.0;
      const heavyPierce = atk.heavy_units > 0 ? 0.72 : 1.0;
      const effectiveAtk = Math.round(atk.army_power * airSiegeBonus);
      const defMult = defendingSeats.has(tgt.seat) ? 1.35 : 1.0;
      const towerDef = Math.round(tgt.defense_towers * 170 * heavyPierce);
      const effectiveDef = Math.round((tgt.army_power * 0.72 + towerDef) * defMult);

      const ratio = effectiveAtk / Math.max(120, effectiveDef);
      const baseDmg = Math.round(clamp(70, 560, effectiveAtk * 0.52 * clamp(0.45, 1.45, ratio)));
      const atkLoss = Math.round(clamp(40, atk.army_power * 0.55, effectiveDef * 0.36));
      const defLoss = Math.round(clamp(30, tgt.army_power * 0.65, effectiveAtk * 0.44));

      atk.army_power = Math.max(50, atk.army_power - atkLoss);
      tgt.army_power = Math.max(30, tgt.army_power - defLoss);
      tgt.base_hp = Math.max(0, tgt.base_hp - baseDmg);
      atk.damage_dealt += baseDmg + defLoss;

      let msg = `全军猛攻${tgt.model_id}基地！打掉${baseDmg}HP(剩余${tgt.base_hp},战损-${atkLoss})`;
      if (tgt.base_hp <= 0 && tgt.alive) {
        tgt.alive = false;
        tgt.eliminated_turn = t;
        tgt.eliminated_by = atk.model_id;
        atk.kills += 1;
        atk.credits += 1600;
        if (gemHolderSeat === tgt.seat) gemHolderSeat = atk.seat;
        msg = `💥 彻底推平${tgt.model_id}基地！斩获淘汰人头+$1600战利品！`;
      }
      perSeatSummary.set(atk.seat, msg);
      turnLog.push(`[T${t}] 🔥 ${atk.model_id} -> ${tgt.model_id}: ${msg}`);
    }

    recentEvents = recentEvents.concat(turnLog).slice(-10);
    for (const d of decisions) {
      const { st, tr, outcome, stepCost } = d;
      st.score = computeScore(st);
      const ev = makeTurnEvent({
        matchId,
        gameId: game.id,
        seed,
        turn: t,
        tracker: tr,
        outcome,
        stateSummary: `${st.faction_zh} | BaseHP:${st.base_hp} 兵力:${st.army_power} 资金:$${st.credits} | ${perSeatSummary.get(st.seat) || '待命'}`,
        stepCost,
      });
      ev.faction = st.faction_zh;
      ev.faction_code = st.faction_code;
      ev.side = st.side;
      ev.credits_after = st.credits;
      ev.miners_after = st.miners;
      ev.base_hp_after = st.base_hp;
      ev.army_power_after = st.army_power;
      ev.defense_towers_after = st.defense_towers;
      ev.kills_after = st.kills;
      ev.alive_after = st.alive;
      ev.score_after = st.score;
      ev.gem_holder_seat = gemHolderSeat;
      ev.superweapon_ready = st.has_superweapon && st.superweapon_cd === 0;
      ev.turn_result_zh = perSeatSummary.get(st.seat) || '';
      if (outcome.meta) {
        ev.agy_model = outcome.meta.agy_model;
        ev.agy_account = outcome.meta.agy_account;
        ev.agy_run_id = outcome.meta.agy_run_id;
      }
      turns.push(ev);
    }
  }

  const maxScore = Math.max(1, ...states.map((s) => {
    s.score = computeScore(s);
    return s.score;
  }));
  for (let i = 0; i < n; i += 1) {
    const st = states[i];
    const tr = trackers[i];
    const norm = (st.score / maxScore) * 70.0 + (st.alive ? 15.0 : 0.0) + Math.min(15.0, st.kills * 7.5);
    tr.raw_score = st.score;
    tr.normalized_score = tr.forfeited ? 0 : round2(clamp(0, 100, norm));
    tr.faction = st.faction_zh;
    tr.kills = st.kills;
    tr.base_hp = st.base_hp;
    tr.alive = st.alive;
    tr.eliminated_turn = st.eliminated_turn;
    tr.eliminated_by = st.eliminated_by;
  }

  const ranked = finalizeParticipantRankings(trackers).map((r) => {
    const st = states[r.seat - 1];
    return {
      ...r,
      faction: st.faction_zh,
      faction_code: st.faction_code,
      base_hp: st.base_hp,
      army_power: st.army_power,
      kills: st.kills,
      alive: st.alive,
      eliminated_turn: st.eliminated_turn,
      eliminated_by: st.eliminated_by,
    };
  });
  const top = ranked[0];
  const elimCount = states.filter((s) => !s.alive).length;
  const headline_zh = `红警2 Chrono Divide 4大模型混战（${turnsPlayed}回合·淘汰${elimCount}家）：${top.model_id}（${top.faction}）以 ${Math.round(top.raw_score)} 战力分夺冠！`;
  return {
    turns,
    participants: ranked,
    winner: top?.model_id || 'NONE',
    headline_zh,
    game_name_zh: '红警2 · Chrono Divide 4大模型真实对战',
  };
}

export const SIMULATORS = {
  gametheory_trilogy: simGameTheoryTrilogy,
  xmas_white_elephant: simWhiteElephant,
  xmas_blizzard_campfire: simBlizzardCampfire,
  magic_tower: simMagicTower,
  tentacle_wars: simTentacleWars,
  h5_arcade_blind: simH5ArcadeBlind,
  rts_ra2_wc3: simRtsRa2ChronoDivide,
};

// ============================================================================
// 10. Match Execution & Sanitized JSONL Trace Writer
// ============================================================================

export function buildMatchParticipants({ track, models, harnesses, game, suiteCtx }) {
  const maxSeats = game?.player_count?.max || 6;
  if (track === 'cross-harness') {
    const baseModel = canonicalizeModel(models[0], suiteCtx);
    const harnessList = harnesses && harnesses.length > 0 ? harnesses : DEFAULT_HARNESSES;
    return harnessList.slice(0, Math.max(2, maxSeats)).map((h, idx) => ({
      seat: idx + 1,
      model_id: baseModel,
      api_model: resolveApiModelSlug(baseModel, suiteCtx),
      harness: h,
    }));
  }

  const singleHarness = (harnesses && harnesses[0]) || 'react';
  const canonModels = models.map((m) => canonicalizeModel(m, suiteCtx));
  return canonModels.slice(0, Math.max(2, maxSeats)).map((m, idx) => ({
    seat: idx + 1,
    model_id: m,
    api_model: resolveApiModelSlug(m, suiteCtx),
    harness: singleHarness,
  }));
}

export async function runSingleMatch({
  game,
  seed,
  runId,
  track,
  mode,
  participants,
  controlledVars,
  callAgent,
  suiteCtx,
  outDirAbs,
  secrets = [],
  h5Exec = false,
  repoRoot = REPO_ROOT,
}) {
  const matchId = `run_${runId}_${game.id}_s${seed}`;
  const timestamp = new Date().toISOString();
  const simFn = SIMULATORS[game.id] || simGenericSuiteGame;

  const simOut = await simFn({
    game,
    seed,
    matchId,
    participants,
    callAgent,
    controlledVars,
    suiteCtx,
    secrets,
    h5Exec,
    repoRoot,
    ra2Turns: controlledVars.ra2_turns,
  });

  const headerEvent = sanitizeRecord({
    schema: TRACE_SCHEMA,
    event: 'match_header',
    match_id: matchId,
    run_id: runId,
    game_id: game.id,
    game_name_zh: simOut.game_name_zh || game.name_zh,
    dimension: game.dimension,
    arena_mode_id: game.arena_mode_id,
    track,
    mode,
    seed,
    timestamp,
    controlled_vars: {
      temperature: controlledVars.temperature,
      max_tokens: controlledVars.max_tokens,
      allowed_tools: game.allowed_tools,
      max_retries: controlledVars.max_retries,
      seed,
    },
    participants: participants.map((p) => ({
      seat: p.seat,
      model_id: p.model_id,
      api_model: p.api_model,
      harness: p.harness,
    })),
  }, secrets);

  const sanitizedTurns = simOut.turns.map((t) => sanitizeRecord(t, secrets));

  const resultEvent = sanitizeRecord({
    schema: TRACE_SCHEMA,
    event: 'match_result',
    match_id: matchId,
    run_id: runId,
    game_id: game.id,
    game_name_zh: simOut.game_name_zh || game.name_zh,
    dimension: game.dimension,
    arena_mode_id: game.arena_mode_id,
    track,
    mode,
    seed,
    timestamp: new Date().toISOString(),
    winner: simOut.winner,
    headline_zh: simOut.headline_zh || '',
    participants: simOut.participants,
  }, secrets);

  let tracePath = null;
  if (outDirAbs) {
    fs.mkdirSync(outDirAbs, { recursive: true });
    tracePath = path.join(outDirAbs, `${game.id}__seed_${seed}.jsonl`);
    const lines = [
      JSON.stringify(headerEvent),
      ...sanitizedTurns.map((t) => JSON.stringify(t)),
      JSON.stringify(resultEvent),
    ];
    fs.writeFileSync(tracePath, `${lines.join('\n')}\n`, 'utf8');
  }

  return {
    matchId,
    gameId: game.id,
    seed,
    tracePath,
    headerEvent,
    turns: sanitizedTurns,
    resultEvent,
  };
}

// ============================================================================
// 11. Scorer Invocation & Crisp Terminal Leaderboard Renderer
// ============================================================================

export function invokeOpenSkillScorer({
  repoRoot = REPO_ROOT,
  suitePath,
  extraRunsDir = null,
  outJson = null,
  outJs = null,
  onlyExtraRuns = false,
}) {
  const scorerScript = path.join(repoRoot, 'benchmark', 'openskill_scorer.py');
  if (!fs.existsSync(scorerScript)) {
    throw new Error(`openskill_scorer.py not found at ${scorerScript}`);
  }
  const pyArgs = [scorerScript, '--suite', suitePath];
  if (extraRunsDir) pyArgs.push('--extra-runs', extraRunsDir);
  if (onlyExtraRuns) pyArgs.push('--only-extra-runs');
  if (outJson) pyArgs.push('--out-json', outJson);
  if (outJs) pyArgs.push('--out-js', outJs);

  const proc = spawnSync('python3', pyArgs, {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  if (proc.status !== 0) {
    throw new Error(`openskill_scorer.py failed (exit ${proc.status}): ${(proc.stderr || proc.stdout || '').trim()}`);
  }

  const finalJsonPath = outJson
    ? resolvePathFromRepo(outJson, repoRoot)
    : path.join(repoRoot, 'benchmark', 'leaderboard.json');
  const leaderboard = fs.existsSync(finalJsonPath)
    ? JSON.parse(fs.readFileSync(finalJsonPath, 'utf8'))
    : null;

  return {
    ok: true,
    stdout: String(proc.stdout || ''),
    stderr: String(proc.stderr || ''),
    leaderboardPath: finalJsonPath,
    leaderboard,
  };
}

function padRight(s, w) {
  const str = String(s ?? '');
  return str.length >= w ? str.slice(0, w) : str + ' '.repeat(w - str.length);
}

function padLeft(s, w) {
  const str = String(s ?? '');
  return str.length >= w ? str.slice(0, w) : ' '.repeat(w - str.length) + str;
}

export function formatTerminalLeaderboard(lb) {
  if (!lb) return '[MotionArena-Bench] No leaderboard data loaded.';
  const rows = lb.leaderboard || lb.cross_model_leaderboard || lb.models || [];
  const lines = [];
  const header = `MotionArena-Bench v${lb.schema_version || lb.leaderboard_schema_version || '1.0'} Leaderboard (${rows.length} models | ${(lb.matches || []).length} matches)`;
  lines.push('');
  lines.push(`=== ${header} ===`);
  lines.push(
    [
      padLeft('#', 3),
      padRight('Model', 22),
      padLeft('Elo', 7),
      padLeft('mu±sigma', 11),
      padLeft('mu-3s', 6),
      padLeft('Score', 6),
      padLeft('Win%', 6),
      padLeft('Viol%', 6),
      padLeft('Lat(ms)', 8),
      padLeft('Cost($)', 9),
      padLeft('M', 4),
      'Pareto',
    ].join(' | '),
  );
  lines.push('-'.repeat(114));

  for (const r of rows) {
    const rank = r.rank ?? '-';
    const name = r.display_name || r.model_id || 'Unknown';
    const elo = Number.isFinite(r.elo) ? r.elo.toFixed(1) : '-';
    const muSig = Number.isFinite(r.mu) && Number.isFinite(r.sigma)
      ? `${r.mu.toFixed(1)}±${r.sigma.toFixed(1)}`
      : '-';
    const consv = Number.isFinite(r.conservative_rating) ? r.conservative_rating.toFixed(1) : '-';
    const score = Number.isFinite(r.normalized_score) ? r.normalized_score.toFixed(1) : '-';
    const winPct = Number.isFinite(r.win_rate) ? `${(r.win_rate <= 1 ? r.win_rate * 100 : r.win_rate).toFixed(0)}%` : '-';
    const violPct = Number.isFinite(r.violation_rate) ? `${(r.violation_rate <= 1 ? r.violation_rate * 100 : r.violation_rate).toFixed(1)}%` : '0.0%';
    const lat = Number.isFinite(r.avg_latency_ms) ? String(Math.round(r.avg_latency_ms)) : '-';
    const cost = Number.isFinite(r.estimated_cost_usd) ? r.estimated_cost_usd.toFixed(4) : '0.0000';
    const matches = r.matches_played ?? 0;
    const pareto = r.pareto_optimal ? '★ YES' : '  no';

    lines.push(
      [
        padLeft(rank, 3),
        padRight(name, 22),
        padLeft(elo, 7),
        padLeft(muSig, 11),
        padLeft(consv, 6),
        padLeft(score, 6),
        padLeft(winPct, 6),
        padLeft(violPct, 6),
        padLeft(lat, 8),
        padLeft(cost, 9),
        padLeft(matches, 4),
        pareto,
      ].join(' | '),
    );
  }

  const trackB = lb.cross_harness_leaderboard || [];
  if (Array.isArray(trackB) && trackB.length > 0) {
    lines.push('');
    lines.push(`--- Track B: Cross-Harness (${trackB.length} entries) ---`);
    for (const h of trackB.slice(0, 10)) {
      const label = `${h.model_id || h.base_model || '?'} [${h.harness || h.harness_id || '?'}]`;
      const elo = Number.isFinite(h.elo) ? h.elo.toFixed(1) : '-';
      const score = Number.isFinite(h.normalized_score) ? h.normalized_score.toFixed(1) : '-';
      lines.push(`  #${padLeft(h.rank ?? '-', 2)} ${padRight(label, 38)} Elo=${padLeft(elo, 7)} Score=${padLeft(score, 5)} Matches=${h.matches_played ?? 0}`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

// ============================================================================
// 12. Top-Level Orchestrator (`runBenchmark`)
// ============================================================================

export async function runBenchmark(opts, { repoRoot = REPO_ROOT, env = process.env, customCallAgent = null } = {}) {
  const suiteCtx = loadSuite(opts.suite, repoRoot);
  const secrets = collectEnvSecrets(env);
  const trackCfg = suiteCtx.suite?.fairness_protocol?.tracks?.[opts.track]?.controlled_variables || {};

  const baseMaxTokens = opts.maxTokens ?? trackCfg.max_tokens ?? 512;
  const controlledVars = {
    temperature: opts.temperature ?? trackCfg.temperature ?? 0.3,
    max_tokens: opts.mode === 'live-magpie'
      ? Math.max(MIN_LIVE_MAGPIE_MAX_TOKENS, baseMaxTokens)
      : baseMaxTokens,
    max_retries: opts.maxRetries ?? trackCfg.max_json_retries ?? DEFAULT_MAX_RETRIES,
    ra2_turns: opts.ra2Turns ?? 10,
  };

  if (opts.mode === 'replay-existing') {
    let scoreRes = null;
    if (!opts.noScore) {
      const replayBaseDir = opts.outDir
        ? (path.isAbsolute(opts.outDir) ? opts.outDir : path.resolve(repoRoot, opts.outDir))
        : null;
      const resolvedOutJson = opts.outJson || (opts.noOverwriteOfficial && replayBaseDir ? path.join(replayBaseDir, 'leaderboard.json') : null);
      const resolvedOutJs = opts.outJs || (opts.noOverwriteOfficial && replayBaseDir ? path.join(replayBaseDir, 'leaderboard_data.js') : null);
      if (opts.noOverwriteOfficial && (!resolvedOutJson || !resolvedOutJs)) {
        throw new Error('--no-overwrite-official in replay-existing mode requires --out-dir or both --out-json and --out-js');
      }
      if (resolvedOutJson) fs.mkdirSync(path.dirname(resolvePathFromRepo(resolvedOutJson, repoRoot)), { recursive: true });
      if (resolvedOutJs) fs.mkdirSync(path.dirname(resolvePathFromRepo(resolvedOutJs, repoRoot)), { recursive: true });
      scoreRes = invokeOpenSkillScorer({
        repoRoot,
        suitePath: suiteCtx.absPath,
        extraRunsDir: null,
        outJson: resolvedOutJson,
        outJs: resolvedOutJs,
        onlyExtraRuns: false,
      });
    }
    return {
      mode: opts.mode,
      track: opts.track,
      matchesExecuted: 0,
      matchResults: [],
      outDir: null,
      scorer: scoreRes,
      tableText: scoreRes?.leaderboard ? formatTerminalLeaderboard(scoreRes.leaderboard) : '',
    };
  }

  const runId = opts.runId || `${opts.mode}-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
  const outDirRel = opts.outDir || path.join('benchmark', 'runs', runId);
  const outDirAbs = path.isAbsolute(outDirRel) ? outDirRel : path.resolve(repoRoot, outDirRel);

  const games = resolveTargetGames(opts.games, suiteCtx);
  const harnesses = opts.harness
    ? opts.harness.split(',').map((s) => s.trim()).filter(Boolean)
    : (opts.track === 'cross-harness' ? [...DEFAULT_HARNESSES] : ['react']);

  let callAgent = customCallAgent;
  if (!callAgent) {
    if (opts.mode === 'mock-smoke') {
      callAgent = createMockAgentCaller({ suiteCtx });
    } else if (opts.mode === 'live-magpie') {
      const apiKey = resolveApiKey(env);
      callAgent = createLiveMagpieCaller({
        endpoint: opts.endpoint,
        apiKey,
        controlledVars,
        timeoutMs: opts.timeoutMs,
        suiteCtx,
        secrets,
      });
    } else if (opts.mode === 'live-agy') {
      callAgent = createLiveAgyCaller({
        agyBin: opts.agyBin || DEFAULT_AGY_BIN,
        account: opts.agyAccount || DEFAULT_AGY_ACCOUNT,
        effort: opts.agyEffort || DEFAULT_AGY_EFFORT,
        timeoutMs: Math.max(opts.timeoutMs || 45000, 120000),
        repoRoot,
        secrets,
      });
    }
  }

  const tasks = [];
  for (const game of games) {
    const seeds = resolveSeedsForGame(opts.seedsSpec, game);
    const participants = buildMatchParticipants({
      track: opts.track,
      models: opts.models,
      harnesses,
      game,
      suiteCtx,
    });
    for (const seed of seeds) {
      tasks.push({ game, seed, participants });
    }
  }

  const matchResults = await runWithConcurrency(tasks, opts.concurrency, async (task) => runSingleMatch({
    game: task.game,
    seed: task.seed,
    runId,
    track: opts.track,
    mode: opts.mode,
    participants: task.participants,
    controlledVars,
    callAgent,
    suiteCtx,
    outDirAbs,
    secrets,
    h5Exec: opts.h5Exec,
    repoRoot,
  }));

  let scoreRes = null;
  if (!opts.noScore) {
    const resolvedOutJson = opts.outJson || (opts.noOverwriteOfficial ? path.join(outDirAbs, 'leaderboard.json') : null);
    const resolvedOutJs = opts.outJs || (opts.noOverwriteOfficial ? path.join(outDirAbs, 'leaderboard_data.js') : null);
    scoreRes = invokeOpenSkillScorer({
      repoRoot,
      suitePath: suiteCtx.absPath,
      extraRunsDir: outDirAbs,
      outJson: resolvedOutJson,
      outJs: resolvedOutJs,
      onlyExtraRuns: opts.onlyExtraRuns,
    });
  }

  return {
    mode: opts.mode,
    track: opts.track,
    runId,
    outDir: outDirAbs,
    matchesExecuted: matchResults.length,
    matchResults,
    scorer: scoreRes,
    tableText: scoreRes?.leaderboard ? formatTerminalLeaderboard(scoreRes.leaderboard) : '',
  };
}

// ============================================================================
// 13. CLI Entrypoint
// ============================================================================

async function main() {
  const opts = parseCliArgs(process.argv.slice(2), process.env);
  if (opts.help) {
    console.log(getUsageText());
    return;
  }

  const secrets = collectEnvSecrets(process.env);
  const safeEndpoint = sanitizeText(opts.endpoint, secrets);
  console.log(
    `[MotionArena-Bench] mode=${opts.mode} track=${opts.track} concurrency=${opts.concurrency}` +
    (opts.mode === 'live-magpie' ? ` endpoint=${safeEndpoint}` : '') +
    (opts.mode === 'live-agy' ? ` agy_account=${opts.agyAccount} effort=${opts.agyEffort}` : ''),
  );

  const result = await runBenchmark(opts, { repoRoot: REPO_ROOT, env: process.env });
  if (result.matchesExecuted > 0) {
    console.log(`[MotionArena-Bench] Completed ${result.matchesExecuted} match(es) -> ${result.outDir}`);
  } else {
    console.log('[MotionArena-Bench] Replay-existing mode: scored real traces only.');
  }
  if (result.tableText) {
    console.log(result.tableText);
  }
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectEntry) {
  main().catch((err) => {
    const msg = sanitizeText(err?.stack || err?.message || String(err), collectEnvSecrets(process.env));
    console.error(`[MotionArena-Bench ERROR] ${msg}`);
    process.exit(1);
  });
}
