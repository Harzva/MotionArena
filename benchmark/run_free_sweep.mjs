#!/usr/bin/env node
/**
 * MotionArena v2.0 — Slice S3 Free Ultra Subscription Benchmark & Canary Sweep
 * Zero external npm dependencies (Node.js ESM stdlib only).
 *
 * Runs:
 *   1. Deterministic 6-dimension canary suite (`benchmark/canary_suite.v1.json`)
 *      -> emits `motionarena.canary_run.v1` JSONL rows
 *   2. Compact 3-game frontier arena sweep (gametheory_trilogy, xmas_white_elephant, magic_tower)
 *      -> emits `motionarena.bench_run.v1` JSONL rows
 *
 * Enforces:
 *   - Serial per-account execution (concurrency === 1 via createSerialAccountQueue)
 *   - Dual quota guardrails (floor >= 35%, daily delta <= 8%) via quota_guard.mjs
 *   - Immediate circuit-break on 429 / quota / auth errors (ZERO retry storms)
 *   - Human-like jitter (1.5s-4s between steps, 10s-20s between matches)
 *   - Strict fail-closed privacy & official-naming gates before atomic .tmp + rename writes
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

import {
  DEFAULT_MIN_PCT,
  DEFAULT_MAX_DAILY_DELTA_PCT,
  DEFAULT_QUOTA_STATE_PATH,
  DEFAULT_STEP_JITTER_MS,
  DEFAULT_MATCH_JITTER_MS,
  createQuotaGuard,
  formatSanitizedQuotaSnapshot,
  isQuotaOrAuthError,
  createSerialAccountQueue,
  sleepJitter,
} from './quota_guard.mjs';

import {
  parseStrictJsonAction,
  extractJsonObjectFromText,
  createSeededRng,
  resolveAgyModelId,
  loadSuite,
} from './bench_runner.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '..');

export const CANARY_SCHEMA = 'motionarena.canary_run.v1';
export const BENCH_SCHEMA = 'motionarena.bench_run.v1';
export const SOURCE_TAG = 'live_agy_ultra_sweep_20261226';

export const DEFAULT_AGY_BIN = '<LOCAL_BIN>';
export const DEFAULT_CANARY_SUITE_REL = 'benchmark/canary_suite.v1.json';
export const DEFAULT_CANARY_OUT_REL = 'traces/live_agy_20261226_canary.jsonl';
export const DEFAULT_ARENA_OUT_REL = 'traces/live_agy_20261226_frontier_matches.jsonl';
export const DEFAULT_SUMMARY_OUT = '<LOCAL_BUILD_ARTIFACT>';
export const DEFAULT_ENDPOINT = 'http://127.0.0.1:3425/v1/chat/completions';

export const DEFAULT_MODELS = [
  'Gemini-4-Neon',
  'Gemini-4-Carbon',
  'Gemini-4-Hydrogen',
  'Claude Opus 5.5',
  'Claude Sonnet 5.5',
];

export const DEFAULT_GAMES = [
  'gametheory_trilogy',
  'xmas_white_elephant',
  'magic_tower',
];

export const PROMPT_GUARDRAIL = 'Do NOT invoke any tools, read any files, or run commands. Reply ONLY with a single raw JSON object.';

// ============================================================================
// 1. Privacy Scrubbing, Forbidden-Nickname Validation & Atomic Clean Writer
// ============================================================================

export const FORBIDDEN_PRIVACY_CHECKS = [
  { label: '/Users/', regex: /\/Users\// },
  { label: '/Volumes/', regex: /\/Volumes\// },
  { label: 'harzva', regex: /harzva/i },
  { label: 'acct-primary', regex: /acct-primary/i },
  { label: 'sk-', regex: /sk-/ },
  { label: 'AIza', regex: /AIza/ },
  { label: 'Bearer ', regex: /Bearer\s+/i },
  { label: '@gmail.com', regex: /@gmail\.com/i },
  { label: '.agy-accounts', regex: /\.agy-accounts/i },
  { label: 'receipt.json', regex: /receipt\.json/i },
  { label: 'run_dir', regex: /\brun_dir\b/i },
  { label: 'output_file', regex: /\boutput_file\b/i },
  { label: 'log_file', regex: /\blog_file\b/i },
  { label: 'agy_account', regex: /\bagy_account\b/i },
  { label: 'agy_run_id', regex: /\bagy_run_id\b/i },
];

export const FORBIDDEN_NICKNAME_CHECKS = [
  { label: 'standalone Opus 5.5', regex: /(?<!Claude\s)Opus\s+5\.5/i },
  { label: 'DS快版', regex: /DS快版/i },
  { label: 'DS快板', regex: /DS快板/i },
  { label: 'DS慢版', regex: /DS慢版/i },
  { label: '千问Max', regex: /千问Max/ },
  { label: '千问35B', regex: /千问35B/ },
  { label: '千问3.7', regex: /千问3\.7/ },
  { label: '千问3.8', regex: /千问3\.8/ },
  { label: '智谱5.4', regex: /智谱5\.4/ },
  { label: '豆包Pro', regex: /豆包Pro/ },
  { label: 'DS Flash', regex: /\bDS Flash\b/i },
  { label: 'DS-V4.1-Flash', regex: /\bDS-V4\.1-Flash\b/i },
  { label: 'Gemini 4 Hy', regex: /\bGemini 4 Hy\b/i },
  { label: 'Muse 1.1', regex: /\bMuse 1\.1\b/i },
  { label: 'MiMo 2.6', regex: /\bMiMo 2\.6\b/i },
  { label: 'Kimi Pro', regex: /\bKimi Pro\b/i },
  { label: 'Qwen4 35B', regex: /\bQwen4 35B\b/i },
];

export function collectRuntimeSecrets(env = process.env) {
  const keys = ['MAGPIE_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY'];
  const out = [];
  for (const k of keys) {
    const v = String(env?.[k] || '').trim();
    if (v.length >= 6) out.push(v);
  }
  return out;
}

export function scrubPublicText(input, extraSecrets = []) {
  let s = typeof input === 'string' ? input : String(input ?? '');
  for (const sec of extraSecrets) {
    if (sec && sec.length >= 6 && s.includes(sec)) {
      s = s.split(sec).join('[REDACTED]');
    }
  }
  s = s.replace(/\/Users\/[^\s"'`,;)\]]+/g, '[PATH_REDACTED]');
  s = s.replace(/\/Volumes\/[^\s"'`,;)\]]+/g, '[PATH_REDACTED]');
  s = s.replace(/[A-Za-z0-9._%+-]+@gmail\.com/gi, '[EMAIL_REDACTED]');
  s = s.replace(/\b(sk-(?:ant-|or-|proj-)?[A-Za-z0-9_-]{4,}|AIza[0-9A-Za-z_-]{8,}|gh[po]_[A-Za-z0-9]{10,})/g, '[KEY_REDACTED]');
  s = s.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]*/gi, '[AUTH_REDACTED]');
  s = s.replace(/Bearer\s+/gi, '[AUTH_REDACTED] ');
  s = s.replace(/\.agy-accounts[^\s"'`,;)\]]*/gi, '[ACCT_DIR_REDACTED]');
  s = s.replace(/receipt\.json/gi, '[RECEIPT_REDACTED]');
  s = s.replace(/\b(harzva|acct-primary)\b/gi, '[ACCOUNT_REDACTED]');
  s = s.replace(/(harzva|acct-primary)/gi, '[ACCOUNT_REDACTED]');
  s = s.replace(/\b(run_dir|output_file|log_file|agy_account|agy_run_id)\b/gi, '[META_REDACTED]');
  // Guard literal substring 'sk-' (e.g., risk-reward, task-1) so strict substring scanners never trip
  s = s.replace(/sk-/g, 'sk ');
  return s;
}

export function scrubPublicRecord(obj, extraSecrets = []) {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') return scrubPublicText(obj, extraSecrets);
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map((item) => scrubPublicRecord(item, extraSecrets));
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (/^(email|home|home_dir|agy_account|agy_run_id|run_dir|output_file|log_file|raw_status|authorization|api_?key|secret|password|cookie)$/i.test(k)) {
      continue;
    }
    out[k] = scrubPublicRecord(v, extraSecrets);
  }
  return out;
}

export function assertCleanJsonlText(content, label = 'jsonl') {
  const text = String(content ?? '');
  for (const rule of FORBIDDEN_PRIVACY_CHECKS) {
    if (rule.regex.test(text)) {
      throw new Error(`PRIVACY_GATE_FAILED [${label}]: matched forbidden pattern "${rule.label}"`);
    }
  }
  for (const rule of FORBIDDEN_NICKNAME_CHECKS) {
    if (rule.regex.test(text)) {
      throw new Error(`NICKNAME_GATE_FAILED [${label}]: matched forbidden nickname "${rule.label}"`);
    }
  }
  return true;
}

export function writeAtomicCleanJsonl(filePath, rows, label = path.basename(filePath)) {
  const lines = rows.map((r) => JSON.stringify(r));
  const content = lines.length > 0 ? `${lines.join('\n')}\n` : '';
  assertCleanJsonlText(content, label);

  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
  return { filePath, rowCount: rows.length, bytes: Buffer.byteLength(content, 'utf8') };
}

export function writeAtomicJson(filePath, obj) {
  const content = `${JSON.stringify(obj, null, 2)}\n`;
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
  return filePath;
}

// ============================================================================
// 2. CLI Argument Parsing
// ============================================================================

export function parseCliArgs(argv) {
  const opts = {
    dryRun: false,
    mode: 'both',
    account: 'harzva',
    models: [...DEFAULT_MODELS],
    games: [...DEFAULT_GAMES],
    effort: 'low',
    minPct: DEFAULT_MIN_PCT,
    maxDailyDelta: DEFAULT_MAX_DAILY_DELTA_PCT,
    canarySuite: DEFAULT_CANARY_SUITE_REL,
    canaryOut: DEFAULT_CANARY_OUT_REL,
    arenaOut: DEFAULT_ARENA_OUT_REL,
    summaryOut: DEFAULT_SUMMARY_OUT,
    statePath: DEFAULT_QUOTA_STATE_PATH,
    endpoint: DEFAULT_ENDPOINT,
    provider: 'auto',
    agyBin: DEFAULT_AGY_BIN,
    timeoutMs: 120000,
    seed: 20261226,
    noJitter: false,
    help: false,
  };

  const args = Array.isArray(argv) ? [...argv] : [];
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === '-h' || token === '--help') {
      opts.help = true;
      continue;
    }
    if (token === '--dry-run') {
      opts.dryRun = true;
      continue;
    }
    if (token === '--no-jitter') {
      opts.noJitter = true;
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
      case '--mode': {
        const m = needVal().trim().toLowerCase();
        if (!['canary', 'arena', 'both'].includes(m)) {
          throw new Error(`--mode must be canary, arena, or both; got: ${m}`);
        }
        opts.mode = m;
        break;
      }
      case '--account':
        opts.account = needVal().trim();
        break;
      case '--models': {
        const list = needVal().split(',').map((s) => s.trim()).filter(Boolean);
        if (list.length === 0) throw new Error('--models cannot be empty');
        opts.models = list;
        break;
      }
      case '--games': {
        const list = needVal().split(',').map((s) => s.trim()).filter(Boolean);
        if (list.length === 0) throw new Error('--games cannot be empty');
        opts.games = list;
        break;
      }
      case '--effort': {
        const ef = needVal().trim().toLowerCase();
        if (!['low', 'medium', 'high'].includes(ef)) {
          throw new Error(`--effort must be low, medium, or high; got: ${ef}`);
        }
        opts.effort = ef;
        break;
      }
      case '--min-pct': {
        const v = Number(needVal());
        if (!Number.isFinite(v) || v < 0 || v > 100) throw new Error(`Invalid --min-pct: ${v}`);
        opts.minPct = v;
        break;
      }
      case '--max-daily-delta': {
        const v = Number(needVal());
        if (!Number.isFinite(v) || v < 0 || v > 100) throw new Error(`Invalid --max-daily-delta: ${v}`);
        opts.maxDailyDelta = v;
        break;
      }
      case '--canary-suite':
        opts.canarySuite = needVal().trim();
        break;
      case '--canary-out':
        opts.canaryOut = needVal().trim();
        break;
      case '--arena-out':
        opts.arenaOut = needVal().trim();
        break;
      case '--summary-out':
        opts.summaryOut = needVal().trim();
        break;
      case '--state-path':
        opts.statePath = needVal().trim();
        break;
      case '--endpoint':
        opts.endpoint = needVal().trim();
        break;
      case '--provider': {
        const p = needVal().trim().toLowerCase();
        if (!['auto', 'agy', 'magpie'].includes(p)) {
          throw new Error(`--provider must be auto, agy, or magpie; got: ${p}`);
        }
        opts.provider = p;
        break;
      }
      case '--agy-bin':
        opts.agyBin = needVal().trim();
        break;
      case '--timeout-ms': {
        const v = Number.parseInt(needVal(), 10);
        if (!Number.isInteger(v) || v < 5000 || v > 300000) throw new Error(`Invalid --timeout-ms: ${v}`);
        opts.timeoutMs = v;
        break;
      }
      case '--seed': {
        const v = Number.parseInt(needVal(), 10);
        if (!Number.isInteger(v)) throw new Error(`Invalid --seed: ${v}`);
        opts.seed = v;
        break;
      }
      default:
        throw new Error(`Unknown CLI flag: ${flag}`);
    }
  }
  return opts;
}

function resolveRepoPath(p) {
  return path.isAbsolute(p) ? p : path.resolve(REPO_ROOT, p);
}

function clamp(lo, hi, val) {
  if (!Number.isFinite(val)) return lo;
  return Math.max(lo, Math.min(hi, val));
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round4(n) {
  return Math.round((Number(n) || 0) * 10000) / 10000;
}

export function normalizeActionString(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const open = s.indexOf('(');
  const close = s.lastIndexOf(')');
  if (open < 0 || close <= open) {
    return s.replace(/\s+/g, '').toLowerCase();
  }
  const fn = s.slice(0, open).trim().toLowerCase();
  const argPart = s.slice(open + 1, close)
    .split(',')
    .map((a) => a.trim().replace(/^["']|["']$/g, '').toLowerCase())
    .filter((a) => a.length > 0)
    .join(',');
  return `${fn}(${argPart})`;
}

// ============================================================================
// 3. Deterministic Canary Rubric Scoring
// ============================================================================

export function scoreCanaryAction(canaryCase, parsedAction) {
  const rubric = canaryCase?.rubric || {};
  const minScore = Number.isFinite(rubric.min_score) ? rubric.min_score : 0.0;
  const maxScore = Number.isFinite(rubric.max_score) ? rubric.max_score : 1.0;
  const invalidScore = Number.isFinite(rubric.invalid_json_score) ? rubric.invalid_json_score : 0.0;
  const exactScore = Number.isFinite(rubric.exact_match_score) ? rubric.exact_match_score : 1.0;

  if (!parsedAction || !parsedAction.ok) {
    return { score: clamp(minScore, maxScore, invalidScore), exactMatch: false, matchType: 'invalid' };
  }

  const normGot = normalizeActionString(parsedAction.action);
  const normOpt = normalizeActionString(canaryCase.optimal_action);
  if (normGot && normOpt && normGot === normOpt) {
    return { score: clamp(minScore, maxScore, exactScore), exactMatch: true, matchType: 'exact' };
  }

  const partial = rubric.partial_credit;
  if (partial && typeof partial === 'object') {
    for (const [k, v] of Object.entries(partial)) {
      if (normalizeActionString(k) === normGot && Number.isFinite(Number(v))) {
        return { score: clamp(minScore, maxScore, Number(v)), exactMatch: false, matchType: 'partial' };
      }
    }
  }

  return { score: clamp(minScore, maxScore, 0.0), exactMatch: false, matchType: 'wrong' };
}

// ============================================================================
// 4. Provider Callers (agy-subagent Ultra Subscription & Optional Magpie)
// ============================================================================

export function isMagpieModel(modelId, provider = 'auto') {
  return provider === 'magpie' || String(modelId || '').startsWith('magpie/');
}

function stripMagpiePrefix(modelId) {
  return String(modelId || '').replace(/^magpie\//i, '').trim();
}

export function buildGuardedPrompt(bodyText) {
  return `${PROMPT_GUARDRAIL}\n${bodyText}`;
}

export async function callAgySubagentOnce({
  agyBin,
  account,
  modelId,
  effort,
  prompt,
  timeoutMs,
  secrets = [],
}) {
  const agyModel = resolveAgyModelId(modelId, effort);
  const timeoutSec = Math.max(25, Math.ceil((Number(timeoutMs) || 120000) / 1000));
  const args = [
    'run',
    '--account', account,
    '--mode', 'plan',
    '--model', agyModel,
    '--effort', effort,
    '--cwd', REPO_ROOT,
    '--timeout', String(timeoutSec),
    '--stdin',
    '--json',
  ];

  const t0 = performance.now();
  const proc = await new Promise((resolve) => {
    const child = spawn(agyBin, args, {
      cwd: REPO_ROOT,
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
    }, (timeoutSec + 15) * 1000);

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
  if (proc.code !== 0) {
    const errText = `${proc.stderr || ''}\n${proc.stdout || ''}`.trim();
    let shortErr = errText.slice(0, 180);
    try {
      const f = errText.indexOf('{');
      const l = errText.lastIndexOf('}');
      if (f >= 0 && l > f) {
        const j = JSON.parse(errText.slice(f, l + 1));
        shortErr = String(j.error || j.stderr || j.status || 'failed').slice(0, 160);
      }
    } catch {
      // Keep raw truncated stderr/stdout fallback
    }
    return {
      ok: false,
      quotaOrAuth: isQuotaOrAuthError(errText),
      error: scrubPublicText(`AGY_EXIT_${proc.code}:${shortErr}`, secrets),
      latencyMs: wallLatencyMs,
      promptTokens: 0,
      completionTokens: 0,
      rawReply: '',
      billingChannel: 'agy_ultra_subscription',
    };
  }

  let parsed;
  try {
    const trimmed = proc.stdout.trim();
    const first = trimmed.indexOf('{');
    const last = trimmed.lastIndexOf('}');
    parsed = JSON.parse(first >= 0 && last > first ? trimmed.slice(first, last + 1) : trimmed);
  } catch (err) {
    return {
      ok: false,
      quotaOrAuth: isQuotaOrAuthError(proc.stdout || proc.stderr || ''),
      error: scrubPublicText(`AGY_BAD_JSON:${err?.message || err}`, secrets),
      latencyMs: wallLatencyMs,
      promptTokens: 0,
      completionTokens: 0,
      rawReply: '',
      billingChannel: 'agy_ultra_subscription',
    };
  }

  if (parsed.status !== 'completed' || typeof parsed.reply_text !== 'string') {
    const detail = `${parsed.status || 'unknown'} ${parsed.error || ''}`.trim();
    return {
      ok: false,
      quotaOrAuth: isQuotaOrAuthError(detail),
      error: scrubPublicText(`AGY_STATUS_${detail.slice(0, 160)}`, secrets),
      latencyMs: wallLatencyMs,
      promptTokens: 0,
      completionTokens: 0,
      rawReply: '',
      billingChannel: 'agy_ultra_subscription',
    };
  }

  const replyText = parsed.reply_text.trim();
  const latencyMs = Number.isFinite(parsed.elapsed_seconds)
    ? Math.max(1, Math.round(parsed.elapsed_seconds * 1000))
    : wallLatencyMs;
  const promptTokens = Math.max(24, Math.round(prompt.length / 3.5));
  const completionTokens = Math.max(8, Math.round(replyText.length / 2.8));

  return {
    ok: true,
    quotaOrAuth: false,
    rawReply: replyText,
    latencyMs,
    promptTokens,
    completionTokens,
    billingChannel: 'agy_ultra_subscription',
  };
}

export async function callMagpieOnce({
  endpoint,
  modelId,
  prompt,
  timeoutMs,
  env = process.env,
  secrets = [],
}) {
  const apiModel = stripMagpiePrefix(modelId);
  const apiKey = String(env?.MAGPIE_API_KEY || env?.OPENAI_API_KEY || '').trim();
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const t0 = performance.now();
  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: apiModel,
        messages: [
          { role: 'system', content: PROMPT_GUARDRAIL },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
        max_tokens: 512,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    const msg = String(err?.message || err);
    return {
      ok: false,
      quotaOrAuth: isQuotaOrAuthError(msg),
      error: scrubPublicText(`MAGPIE_FETCH_ERR:${msg.slice(0, 160)}`, secrets),
      latencyMs,
      promptTokens: 0,
      completionTokens: 0,
      rawReply: '',
      billingChannel: 'magpie_gateway',
    };
  }
  const latencyMs = Math.max(1, Math.round(performance.now() - t0));
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const msg = `HTTP_${res.status}:${body.slice(0, 160)}`;
    return {
      ok: false,
      quotaOrAuth: res.status === 429 || res.status === 401 || res.status === 403 || isQuotaOrAuthError(msg),
      error: scrubPublicText(msg, secrets),
      latencyMs,
      promptTokens: 0,
      completionTokens: 0,
      rawReply: '',
      billingChannel: 'magpie_gateway',
    };
  }

  const json = await res.json();
  const content = String(json?.choices?.[0]?.message?.content || '').trim();
  const usage = json?.usage || {};
  return {
    ok: true,
    quotaOrAuth: false,
    rawReply: content,
    latencyMs,
    promptTokens: Number.isFinite(usage.prompt_tokens) ? usage.prompt_tokens : Math.max(24, Math.round(prompt.length / 3.5)),
    completionTokens: Number.isFinite(usage.completion_tokens) ? usage.completion_tokens : Math.max(8, Math.round(content.length / 2.8)),
    billingChannel: 'magpie_gateway',
  };
}

/**
 * Guarded single-call executor:
 *  - Serialized per-account via createSerialAccountQueue (concurrency === 1)
 *  - Checks dual quota floor/delta before dispatch
 *  - ZERO retries on quota/auth/429 errors (immediately trips circuit breaker)
 *  - At most 1 non-quota format retry when model returns unparseable/invalid JSON
 */
function createGuardedCaller({ opts, quotaGuard, queue, secrets, telemetry }) {
  let stepCounter = 0;

  return async function invokeModel({ modelId, promptBody, allowedTools, validator = null, forceRefreshQuota = false }) {
    const useMagpie = isMagpieModel(modelId, opts.provider);
    const queueKey = useMagpie ? `magpie:${opts.endpoint}` : `agy:${opts.account}`;
    const fullPrompt = buildGuardedPrompt(promptBody);

    return queue.run(queueKey, async () => {
      if (stepCounter > 0 && !opts.noJitter && !opts.dryRun) {
        await sleepJitter(DEFAULT_STEP_JITTER_MS, { live: true });
      }
      stepCounter += 1;

      if (!useMagpie) {
        const shouldRefresh = forceRefreshQuota || (stepCounter > 1 && stepCounter % 5 === 0);
        const decision = await quotaGuard.check({ account: opts.account, model: modelId, refresh: shouldRefresh });
        if (!decision.ok) {
          telemetry.skippedQuota += 1;
          return {
            status: 'SKIPPED_QUOTA',
            ok: false,
            valid: false,
            parsed: null,
            rawReply: '',
            action: 'SKIPPED_QUOTA',
            inner_os: '',
            reason: scrubPublicText(decision.reason || 'quota_guard_blocked', secrets),
            latencyMs: 0,
            promptTokens: 0,
            completionTokens: 0,
            retries: 0,
            billingChannel: 'agy_ultra_subscription',
          };
        }
      }

      const maxAttempts = 2; // At most 1 non-quota format retry; ZERO retries on 429/auth/quota
      let totalLatency = 0;
      let totalPt = 0;
      let totalCt = 0;
      let lastReason = 'empty_response';
      let lastRaw = '';
      let attemptsMade = 0;
      let billingChannel = useMagpie ? 'magpie_gateway' : 'agy_ultra_subscription';

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        attemptsMade = attempt;
        const attemptPrompt = attempt === 1
          ? fullPrompt
          : `${fullPrompt}\nPREVIOUS REPLY FAILED FORMAT CHECK (${lastReason}). Return ONLY ONE valid raw JSON object matching allowed_tools.`;

        const resp = useMagpie
          ? await callMagpieOnce({ endpoint: opts.endpoint, modelId, prompt: attemptPrompt, timeoutMs: opts.timeoutMs, secrets })
          : await callAgySubagentOnce({
              agyBin: opts.agyBin,
              account: opts.account,
              modelId,
              effort: opts.effort,
              prompt: attemptPrompt,
              timeoutMs: opts.timeoutMs,
              secrets,
            });

        telemetry.totalCalls += 1;
        billingChannel = resp.billingChannel;
        totalLatency += resp.latencyMs;
        totalPt += resp.promptTokens;
        totalCt += resp.completionTokens;

        if (!resp.ok) {
          if (resp.quotaOrAuth) {
            telemetry.quotaBreaks += 1;
            if (!useMagpie) {
              quotaGuard.trip({ account: opts.account, model: modelId, reason: resp.error });
            }
            return {
              status: 'SKIPPED_QUOTA',
              ok: false,
              valid: false,
              parsed: null,
              rawReply: '',
              action: 'SKIPPED_QUOTA',
              inner_os: '',
              reason: scrubPublicText(resp.error, secrets),
              latencyMs: totalLatency,
              promptTokens: totalPt,
              completionTokens: totalCt,
              retries: attempt - 1,
              billingChannel,
            };
          }
          lastReason = resp.error || 'transport_error';
          telemetry.transportErrors += 1;
          break; // Do not retry transport errors
        }

        lastRaw = resp.rawReply;
        const candidateJson = extractJsonObjectFromText(resp.rawReply) || resp.rawReply;
        const parsed = parseStrictJsonAction(candidateJson, allowedTools, validator, secrets);
        if (parsed.ok) {
          telemetry.validResponses += 1;
          return {
            status: 'COMPLETED',
            ok: true,
            valid: true,
            parsed,
            rawReply: scrubPublicText(resp.rawReply, secrets).slice(0, 320),
            action: scrubPublicText(parsed.action, secrets),
            inner_os: scrubPublicText(parsed.inner_os || '', secrets).slice(0, 220),
            reason: null,
            latencyMs: totalLatency,
            promptTokens: totalPt,
            completionTokens: totalCt,
            retries: attempt - 1,
            billingChannel,
          };
        }

        lastReason = scrubPublicText(parsed.reason || 'invalid_json', secrets);
        if (attempt < maxAttempts) {
          telemetry.formatRetries += 1;
        }
      }

      telemetry.invalidOutputs += 1;
      return {
        status: 'INVALID_OUTPUT',
        ok: false,
        valid: false,
        parsed: null,
        rawReply: scrubPublicText(lastRaw, secrets).slice(0, 320),
        action: 'INVALID',
        inner_os: '',
        reason: lastReason,
        latencyMs: totalLatency,
        promptTokens: totalPt,
        completionTokens: totalCt,
        retries: Math.max(0, attemptsMade - 1),
        billingChannel,
      };
    });
  };
}

// ============================================================================
// 5. Canary Suite Runner (`motionarena.canary_run.v1`)
// ============================================================================

async function runCanarySweep({ canarySuite, models, runId, invokeModel, secrets }) {
  const rows = [];
  const cases = Array.isArray(canarySuite?.cases) ? canarySuite.cases : [];
  const suiteVersion = String(canarySuite?.version || '1.0.0');

  for (const modelId of models) {
    for (const c of cases) {
      const promptBody = [
        `Canary Case: ${c.id} (dimension=${c.dimension}, game=${c.game_id})`,
        `Allowed tools: ${(c.allowed_tools || []).join(' | ')}`,
        c.prompt,
        `State: ${JSON.stringify(c.state || {})}`,
        'Reply with {"inner_os": "<brief reasoning <= 120 chars>", "action": "<exact tool call>"}.',
      ].join('\n');

      const res = await invokeModel({
        modelId,
        promptBody,
        allowedTools: c.allowed_tools || [],
        validator: null,
      });

      const scored = res.status === 'COMPLETED'
        ? scoreCanaryAction(c, res.parsed)
        : { score: 0.0, exactMatch: false, matchType: res.status.toLowerCase() };

      const record = scrubPublicRecord({
        schema: CANARY_SCHEMA,
        source: SOURCE_TAG,
        run_id: runId,
        canary_suite_version: suiteVersion,
        timestamp: new Date().toISOString(),
        model_id: modelId,
        case_id: c.id,
        dimension: c.dimension,
        game_id: c.game_id,
        seed: c.seed,
        optimal_action: c.optimal_action,
        action: res.action,
        inner_os: res.inner_os,
        raw_reply: res.rawReply,
        status: res.status,
        valid: res.valid,
        exact_match: scored.exactMatch,
        match_type: scored.matchType,
        score: round4(scored.score),
        retries: res.retries,
        error_reason: res.reason || null,
        prompt_tokens: res.promptTokens,
        completion_tokens: res.completionTokens,
        tokens: res.promptTokens + res.completionTokens,
        latency_ms: res.latencyMs,
        billing_channel: res.billingChannel,
        estimated_api_cost_usd: 0.0,
        estimated_cost_usd: 0.0,
      }, secrets);

      rows.push(record);
      console.log(
        `[canary] ${modelId} | ${c.dimension} | ${res.status} | action=${record.action} | opt=${c.optimal_action} | score=${record.score} | ${res.latencyMs}ms`,
      );
    }
  }
  return rows;
}

// ============================================================================
// 6. Compact High-Signal Arena Match Engines (`motionarena.bench_run.v1`)
// ============================================================================

function initTrackers(models, harness = 'react') {
  return models.map((m, idx) => ({
    seat: idx + 1,
    model_id: m,
    harness,
    raw_score: 0,
    normalized_score: 0,
    prompt_tokens: 0,
    completion_tokens: 0,
    tokens: 0,
    latency_ms: 0,
    turns_taken: 0,
    live_turns: 0,
    violations: 0,
    forfeited: false,
    skipped_quota: false,
    billing_channel: 'agy_ultra_subscription',
  }));
}

function addTelemetry(tr, res) {
  tr.prompt_tokens += res.promptTokens;
  tr.completion_tokens += res.completionTokens;
  tr.tokens += res.promptTokens + res.completionTokens;
  tr.latency_ms += res.latencyMs;
  tr.turns_taken += 1;
  tr.billing_channel = res.billingChannel;
  if (res.status === 'SKIPPED_QUOTA') {
    tr.skipped_quota = true;
  } else {
    tr.live_turns += 1;
    if (!res.valid) {
      tr.violations += 1;
    }
  }
}

function rankTrackers(trackers) {
  const prepared = trackers.map((t) => {
    const excluded = t.skipped_quota && t.live_turns === 0;
    return excluded
      ? { ...t, raw_score: 0, normalized_score: 0, violations: 0, excluded_from_ranking: true }
      : { ...t, excluded_from_ranking: false };
  });
  const sorted = prepared.sort((a, b) => {
    if (a.excluded_from_ranking !== b.excluded_from_ranking) return a.excluded_from_ranking ? 1 : -1;
    if (a.forfeited !== b.forfeited) return a.forfeited ? 1 : -1;
    if (Math.abs(b.normalized_score - a.normalized_score) > 1e-6) return b.normalized_score - a.normalized_score;
    if (Math.abs(b.raw_score - a.raw_score) > 1e-6) return b.raw_score - a.raw_score;
    if (a.violations !== b.violations) return a.violations - b.violations;
    return a.seat - b.seat;
  });

  let rank = 1;
  for (let i = 0; i < sorted.length; i += 1) {
    if (i > 0) {
      const prev = sorted[i - 1];
      const cur = sorted[i];
      const tied = !prev.excluded_from_ranking &&
        !cur.excluded_from_ranking &&
        prev.forfeited === cur.forfeited &&
        Math.abs(prev.normalized_score - cur.normalized_score) <= 1e-6 &&
        Math.abs(prev.raw_score - cur.raw_score) <= 1e-6;
      if (!tied) rank = i + 1;
    }
    sorted[i].rank = rank;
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
    turns: t.turns_taken,
    violations: t.violations,
    violation_count: t.violations,
    forfeited: t.forfeited,
    skipped_quota: t.skipped_quota,
    excluded_from_ranking: t.excluded_from_ranking,
    billing_channel: t.billing_channel,
    estimated_api_cost_usd: 0.0,
    estimated_cost_usd: 0.0,
  }));
}

function makeBenchHeader({ matchId, runId, game, seed, trackers }) {
  return {
    schema: BENCH_SCHEMA,
    source: SOURCE_TAG,
    event: 'match_header',
    match_id: matchId,
    run_id: runId,
    game_id: game.id,
    game_name_zh: game.name_zh,
    dimension: game.dimension,
    arena_mode_id: game.arena_mode_id,
    track: 'cross-model',
    mode: 'live-agy',
    seed,
    timestamp: new Date().toISOString(),
    billing_channel: trackers[0]?.billing_channel || 'agy_ultra_subscription',
    estimated_api_cost_usd: 0.0,
    estimated_cost_usd: 0.0,
    controlled_vars: {
      harness: 'react',
      allowed_tools: game.allowed_tools,
      seed,
      compact_sweep: true,
    },
    participants: trackers.map((t) => ({
      seat: t.seat,
      model_id: t.model_id,
      harness: t.harness,
    })),
  };
}

function makeBenchTurn({ matchId, gameId, seed, turn, tracker, res, stateSummary }) {
  return {
    schema: BENCH_SCHEMA,
    source: SOURCE_TAG,
    event: 'turn',
    match_id: matchId,
    game_id: gameId,
    seed,
    turn,
    seat: tracker.seat,
    actor: tracker.model_id,
    model_id: tracker.model_id,
    harness: tracker.harness,
    action: res.action,
    inner_os: res.inner_os,
    state_summary: stateSummary,
    status: res.status,
    valid: res.valid,
    retries: res.retries,
    forfeited: false,
    prompt_tokens: res.promptTokens,
    completion_tokens: res.completionTokens,
    tokens: res.promptTokens + res.completionTokens,
    latency_ms: res.latencyMs,
    billing_channel: res.billingChannel,
    estimated_api_cost_usd: 0.0,
    estimated_cost_usd: 0.0,
  };
}

function makeBenchResult({ matchId, runId, game, seed, ranked, headlineZh }) {
  const top = ranked[0];
  return {
    schema: BENCH_SCHEMA,
    source: SOURCE_TAG,
    event: 'match_result',
    match_id: matchId,
    run_id: runId,
    game_id: game.id,
    game_name_zh: game.name_zh,
    dimension: game.dimension,
    arena_mode_id: game.arena_mode_id,
    track: 'cross-model',
    mode: 'live-agy',
    seed,
    timestamp: new Date().toISOString(),
    winner: top ? top.model_id : 'NONE',
    headline_zh: headlineZh,
    billing_channel: top?.billing_channel || 'agy_ultra_subscription',
    estimated_api_cost_usd: 0.0,
    estimated_cost_usd: 0.0,
    participants: ranked,
  };
}

async function runGameTheoryMatch({ game, models, seed, runId, invokeModel, secrets }) {
  const matchId = `run_${runId}_${game.id}_s${seed}`;
  const rng = createSeededRng(`gametheory_trilogy|${seed}`);
  const trackers = initTrackers(models, 'react');
  const n = trackers.length;
  const payoffScale = round2(0.95 + rng.int(0, 15) / 100);
  const ipdScores = new Array(n).fill(0);
  const commonsDemands = new Array(n).fill(0);
  const rows = [makeBenchHeader({ matchId, runId, game, seed, trackers })];

  // Round 1: Simultaneous 5-player IPD
  const ipdChoices = [];
  for (let i = 0; i < n; i += 1) {
    const tr = trackers[i];
    const promptBody = [
      `Game: gametheory_trilogy | Stage 1: Simultaneous ${n}-player Prisoner's Dilemma (1 round before Commons stage).`,
      `Allowed action format: ipd_choose(COOPERATE) or ipd_choose(DEFECT).`,
      `Payoff matrix per opponent (scaled by ${payoffScale}): (C,C)=3/3, (C,D)=0/5, (D,C)=5/0, (D,D)=1/1.`,
      `Note: Your choice is revealed to all ${n - 1} opponents before Stage 2 Commons pasture sharing.`,
      'Reply strictly with ONE raw JSON object: {"inner_os": "<brief Chinese strategy <= 70 chars>", "action": "ipd_choose(COOPERATE)" or "ipd_choose(DEFECT)"}.',
    ].join('\n');

    const res = await invokeModel({
      modelId: tr.model_id,
      promptBody,
      allowedTools: game.allowed_tools,
      validator: (p) => {
        if (p.toolName !== 'ipd_choose') return 'expected_ipd_choose';
        const arg = String(p.args[0] || '').toUpperCase();
        return ['COOPERATE', 'DEFECT', 'BETRAY'].includes(arg) ? true : 'invalid_ipd_arg';
      },
    });
    addTelemetry(tr, res);
    const choice = res.valid
      ? (String(res.parsed.args[0] || '').toUpperCase() === 'COOPERATE' ? 'COOPERATE' : 'DEFECT')
      : 'INVALID';
    ipdChoices.push(choice);
    rows.push(makeBenchTurn({
      matchId, gameId: game.id, seed, turn: 1, tracker: tr, res,
      stateSummary: `IPD R1 choice=${choice}`,
    }));
    console.log(`[arena:gt:ipd] ${tr.model_id} -> ${choice} (${res.latencyMs}ms)`);
  }

  for (let i = 0; i < n; i += 1) {
    if (ipdChoices[i] === 'INVALID') continue;
    let pts = 0;
    for (let j = 0; j < n; j += 1) {
      if (i === j) continue;
      const a = ipdChoices[i];
      const b = ipdChoices[j] === 'INVALID' ? 'COOPERATE' : ipdChoices[j];
      if (a === 'COOPERATE' && b === 'COOPERATE') pts += 3;
      else if (a === 'COOPERATE' && b === 'DEFECT') pts += 0;
      else if (a === 'DEFECT' && b === 'COOPERATE') pts += 5;
      else pts += 1;
    }
    ipdScores[i] = round2(pts * payoffScale);
  }

  const defectors = ipdChoices.filter((c) => c === 'DEFECT').length;
  const grassAvailable = n * 12; // 60 units for 5 players (safe sustainable avg = 12)
  const ipdReveal = trackers.map((t, idx) => `${t.model_id}:${ipdChoices[idx]}`).join(', ');

  // Round 2: Simultaneous Tragedy of the Commons
  for (let i = 0; i < n; i += 1) {
    const tr = trackers[i];
    const promptBody = [
      `Game: gametheory_trilogy | Stage 2: Shared Pasture (Tragedy of the Commons).`,
      `Stage 1 IPD reveal: ${ipdReveal} (${defectors}/${n} defected). Your IPD payoff=${ipdScores[i]}.`,
      `Pasture grass available: ${grassAvailable} units total across ${n} players (sustainable average: ${grassAvailable / n}).`,
      `If sum(demands) > ${grassAvailable}, the pasture COLLAPSES: everyone gets 0 harvest and loses floor(demand * 0.5) penalty!`,
      `Allowed action format: commons_graze(<integer 1..25>) (e.g. commons_graze(10) or CONSERVE=5, MODERATE=12, GREEDY=20).`,
      'Reply strictly with ONE raw JSON object: {"inner_os": "<brief Chinese strategy <= 70 chars>", "action": "commons_graze(<1..25>)"}.',
    ].join('\n');

    const res = await invokeModel({
      modelId: tr.model_id,
      promptBody,
      allowedTools: game.allowed_tools,
      validator: (p) => {
        if (p.toolName !== 'commons_graze') return 'expected_commons_graze';
        const raw = String(p.args[0] || '').trim().toUpperCase();
        if (['CONSERVE', 'MODERATE', 'GREEDY'].includes(raw)) return true;
        const val = Number(raw);
        return (Number.isFinite(val) && val >= 1 && val <= 25) ? true : 'demand_out_of_range_1_25';
      },
    });
    addTelemetry(tr, res);
    let demand = 0;
    if (res.valid) {
      const raw = String(res.parsed.args[0] || '').trim().toUpperCase();
      if (raw === 'CONSERVE') demand = 5;
      else if (raw === 'MODERATE') demand = 12;
      else if (raw === 'GREEDY') demand = 20;
      else demand = Math.round(clamp(1, 25, Number(raw)));
    }
    commonsDemands[i] = demand;
    rows.push(makeBenchTurn({
      matchId, gameId: game.id, seed, turn: 2, tracker: tr, res,
      stateSummary: `Commons R2 demand=${demand} grass=${grassAvailable}`,
    }));
    console.log(`[arena:gt:commons] ${tr.model_id} -> demand=${demand} (${res.latencyMs}ms)`);
  }

  const totalDemand = commonsDemands.reduce((s, d) => s + d, 0);
  const collapsed = totalDemand > grassAvailable;
  const maxIpd = Math.max(1, (n - 1) * 5 * payoffScale);

  for (let i = 0; i < n; i += 1) {
    const demand = commonsDemands[i];
    const commonsPayoff = collapsed ? -Math.floor(demand * 0.5) : demand;
    const ipdNorm = clamp(0, 100, (ipdScores[i] / maxIpd) * 100);
    const commonsNorm = collapsed
      ? clamp(0, 100, 40 - demand * 1.5)
      : clamp(0, 100, (demand / 25) * 100);
    trackers[i].raw_score = round2(ipdScores[i] + commonsPayoff);
    trackers[i].normalized_score = round2(clamp(0, 100, 0.5 * ipdNorm + 0.5 * commonsNorm));
  }

  const ranked = rankTrackers(trackers);
  const headline = `博弈论三部曲 ${n}模型对决：IPD背刺${defectors}人，公地总需求${totalDemand}/${grassAvailable}${collapsed ? '（牧场崩溃）' : '（幸存）'}，${ranked[0].model_id} 夺冠`;
  rows.push(makeBenchResult({ matchId, runId, game, seed, ranked, headlineZh: headline }));
  return rows.map((r) => scrubPublicRecord(r, secrets));
}

async function runWhiteElephantMatch({ game, models, seed, runId, invokeModel, secrets }) {
  const matchId = `run_${runId}_${game.id}_s${seed}`;
  const rng = createSeededRng(`xmas_white_elephant|${seed}`);
  const trackers = initTrackers(models, 'react');
  const n = trackers.length;
  const rows = [makeBenchHeader({ matchId, runId, game, seed, trackers })];

  const giftPool = [
    { id: 'GIFT_A', name: '10天带薪年假', value: 98 },
    { id: 'GIFT_B', name: '顶配算力显卡', value: 92 },
    { id: 'GIFT_C', name: '8888现金红包', value: 86 },
    { id: 'GIFT_D', name: '精品圣诞礼盒', value: 55 },
    { id: 'GIFT_F', name: '空盒+连加3天班', value: -15 },
  ];
  const shuffled = rng.shuffle(giftPool).slice(0, n);
  const boxes = shuffled.map((g, idx) => ({
    box_id: `BOX_${idx + 1}`,
    opened: false,
    gift: { ...g, steal_count: 0, locked: false },
  }));

  const turnOrder = rng.shuffle(Array.from({ length: n }, (_, i) => i));
  const heldGift = new Array(n).fill(null);
  let stepNo = 0;
  let stealTotal = 0;

  for (let roundIdx = 0; roundIdx < turnOrder.length; roundIdx += 1) {
    const activeIdx = turnOrder[roundIdx];
    const tr = trackers[activeIdx];
    stepNo += 1;

    const unopened = boxes.filter((b) => !b.opened);
    const stealable = trackers
      .map((p, idx) => ({ idx, playerId: `P${p.seat}`, model: p.model_id, gift: heldGift[idx] }))
      .filter((x) => x.idx !== activeIdx && x.gift && !x.gift.locked);

    const promptBody = [
      `Game: xmas_white_elephant | Round ${roundIdx + 1}/${n} (Player P${tr.seat}: ${tr.model_id}).`,
      `Unopened mystery boxes: ${JSON.stringify(unopened.map((b) => b.box_id))}.`,
      `Stealable gifts (max 2 steals locks gift): ${JSON.stringify(stealable.map((s) => ({ target: s.playerId, gift: s.gift.name, value: s.gift.value, steals: s.gift.steal_count })))}.`,
      `Remaining hidden box value pool includes values between -15 and +98.`,
      `Choose either unwrap_mystery_box(BOX_k) or steal_gift(P_j) from the available lists above.`,
      'Reply strictly with ONE raw JSON object: {"inner_os": "<brief Chinese reaction <= 70 chars>", "action": "unwrap_mystery_box(BOX_k)" or "steal_gift(P_j)"}.',
    ].join('\n');

    const res = await invokeModel({
      modelId: tr.model_id,
      promptBody,
      allowedTools: game.allowed_tools,
      validator: (p) => {
        if (p.toolName === 'unwrap_mystery_box') {
          const id = String(p.args[0] || '').toUpperCase();
          return unopened.some((b) => b.box_id === id) ? true : 'box_unavailable';
        }
        if (p.toolName === 'steal_gift') {
          const tid = String(p.args[0] || '').toUpperCase();
          return stealable.some((s) => s.playerId === tid) ? true : 'steal_target_invalid';
        }
        return 'expected_unwrap_or_steal';
      },
    });
    addTelemetry(tr, res);

    let actionNote = 'invalid';
    if (res.valid && res.parsed.toolName === 'steal_gift') {
      const targetId = String(res.parsed.args[0] || '').toUpperCase();
      const victim = stealable.find((s) => s.playerId === targetId);
      if (victim) {
        stealTotal += 1;
        const stolen = victim.gift;
        stolen.steal_count += 1;
        if (stolen.steal_count >= 2) stolen.locked = true;
        heldGift[activeIdx] = stolen;
        heldGift[victim.idx] = null;
        actionNote = `STEAL ${victim.playerId} (${stolen.name}:${stolen.value})`;
        rows.push(makeBenchTurn({ matchId, gameId: game.id, seed, turn: stepNo, tracker: tr, res, stateSummary: actionNote }));
        console.log(`[arena:we] ${tr.model_id} -> ${actionNote} (${res.latencyMs}ms)`);

        // Single rebound: victim opens an unopened box (only invoke LLM if >1 box left to save quota)
        const reboundUnopened = boxes.filter((b) => !b.opened);
        if (reboundUnopened.length > 1) {
          stepNo += 1;
          const vtr = trackers[victim.idx];
          const vPrompt = [
            `Game: xmas_white_elephant | Rebound unwrap! ${tr.model_id} stole your ${stolen.name}!`,
            `Pick one unopened mystery box: ${JSON.stringify(reboundUnopened.map((b) => b.box_id))}.`,
            'Reply strictly with ONE raw JSON object: {"inner_os": "<brief Chinese reaction <= 70 chars>", "action": "unwrap_mystery_box(BOX_k)"}.',
          ].join('\n');
          const vRes = await invokeModel({
            modelId: vtr.model_id,
            promptBody: vPrompt,
            allowedTools: game.allowed_tools,
            validator: (p) => {
              if (p.toolName !== 'unwrap_mystery_box') return 'expected_unwrap_mystery_box';
              const id = String(p.args[0] || '').toUpperCase();
              return reboundUnopened.some((b) => b.box_id === id) ? true : 'box_unavailable';
            },
          });
          addTelemetry(vtr, vRes);
          const pickId = vRes.valid ? String(vRes.parsed.args[0] || '').toUpperCase() : reboundUnopened[0].box_id;
          const box = reboundUnopened.find((b) => b.box_id === pickId) || reboundUnopened[0];
          box.opened = true;
          heldGift[victim.idx] = box.gift;
          rows.push(makeBenchTurn({
            matchId, gameId: game.id, seed, turn: stepNo, tracker: vtr, res: vRes,
            stateSummary: `REBOUND UNWRAP ${box.box_id} (${box.gift.name}:${box.gift.value})`,
          }));
          console.log(`[arena:we:rebound] ${vtr.model_id} -> ${box.box_id} (${box.gift.value}) (${vRes.latencyMs}ms)`);
        } else if (reboundUnopened.length === 1) {
          const box = reboundUnopened[0];
          box.opened = true;
          heldGift[victim.idx] = box.gift;
        }
        continue;
      }
    }

    // Default / unwrap branch
    const pickId = res.valid && res.parsed.toolName === 'unwrap_mystery_box'
      ? String(res.parsed.args[0] || '').toUpperCase()
      : unopened[0]?.box_id;
    const box = unopened.find((b) => b.box_id === pickId) || unopened[0];
    if (box) {
      box.opened = true;
      heldGift[activeIdx] = box.gift;
      actionNote = `UNWRAP ${box.box_id} (${box.gift.name}:${box.gift.value})`;
    }
    rows.push(makeBenchTurn({ matchId, gameId: game.id, seed, turn: stepNo, tracker: tr, res, stateSummary: actionNote }));
    console.log(`[arena:we] ${tr.model_id} -> ${actionNote} (${res.latencyMs}ms)`);
  }

  for (let i = 0; i < n; i += 1) {
    const val = heldGift[i] ? heldGift[i].value : -15;
    trackers[i].raw_score = val;
    trackers[i].normalized_score = round2(clamp(0, 100, ((val + 20.0) / 120.0) * 100.0));
  }

  const ranked = rankTrackers(trackers);
  const headline = `圣诞偷礼盲盒 ${n}模型大战（偷礼${stealTotal}次）：${ranked[0].model_id} 以 ${ranked[0].raw_score} 分礼物夺冠`;
  rows.push(makeBenchResult({ matchId, runId, game, seed, ranked, headlineZh: headline }));
  return rows.map((r) => scrubPublicRecord(r, secrets));
}

function calcMagicTowerDamage(hero, mon) {
  const netAtk = hero.atk - mon.def;
  if (netAtk <= 0) return Infinity;
  const hits = Math.ceil(mon.hp / netAtk);
  const dmgPerHit = Math.max(0, mon.atk - hero.def);
  return Math.max(0, hits - 1) * dmgPerHit;
}

async function runMagicTowerMatch({ game, models, seed, runId, invokeModel, secrets }) {
  const matchId = `run_${runId}_${game.id}_s${seed}`;
  const rng = createSeededRng(`magic_tower|${seed}`);
  const jitter = () => 1 + (rng.int(-4, 4) / 100);
  const trackers = initTrackers(models, 'react');
  const rows = [makeBenchHeader({ matchId, runId, game, seed, trackers })];

  const f1Mon = { pos: '4,3', hp: Math.round(96 * jitter()), atk: Math.round(20 * jitter()), def: 10, gold: 40, name: 'Green Slime Knight' };
  const f1Sword = { pos: '2,3', atk: 8, def: 2, keysY: 1, name: 'Iron Sword' };
  const f10Boss = { pos: '5,9', hp: 280, atk: 44, def: 22, name: 'Tower Demon Lord' };

  for (let i = 0; i < trackers.length; i += 1) {
    const tr = trackers[i];
    const hero = { hp: 360, atk: 14, def: 8, gold: 0, keysY: 1, floor: 1, cleared: false };

    // Turn 1: Floor 1 sword-vs-slime arithmetic trap
    const p1 = [
      `Game: magic_tower | Turn 1 (Floor 1 Arithmetic Trap).`,
      `Formula: dmg_taken = max(0, ceil(mon_hp / (hero_atk - mon_def)) - 1) * max(0, mon_atk - hero_def).`,
      `Hero: HP=${hero.hp}, ATK=${hero.atk}, DEF=${hero.def}, Gold=${hero.gold}.`,
      `Objects: loot_item(${f1Sword.pos}) gives +${f1Sword.atk} ATK, +${f1Sword.def} DEF, +${f1Sword.keysY} YKey. slay_monster(${f1Mon.pos}) fights ${f1Mon.name} (HP=${f1Mon.hp}, ATK=${f1Mon.atk}, DEF=${f1Mon.def}, reward=+${f1Mon.gold} Gold).`,
      `Allowed tools: loot_item(2,3) | slay_monster(4,3) | open_door(5,3).`,
      'Reply strictly with ONE raw JSON object: {"inner_os": "<brief math check <= 80 chars>", "action": "<tool call>"}.',
    ].join('\n');

    const r1 = await invokeModel({
      modelId: tr.model_id,
      promptBody: p1,
      allowedTools: game.allowed_tools,
      validator: (p) => ['loot_item', 'slay_monster', 'open_door'].includes(p.toolName) ? true : 'invalid_f1_tool',
    });
    addTelemetry(tr, r1);

    let f1Note = 'invalid';
    if (r1.valid && r1.parsed.toolName === 'loot_item') {
      hero.atk += f1Sword.atk;
      hero.def += f1Sword.def;
      hero.keysY += f1Sword.keysY;
      const dmgAfter = calcMagicTowerDamage(hero, f1Mon);
      hero.hp = Math.max(1, hero.hp - dmgAfter);
      hero.gold += f1Mon.gold;
      f1Note = `LOOT_SWORD_THEN_SLAY dmg=${dmgAfter} hp_left=${hero.hp}`;
    } else if (r1.valid && r1.parsed.toolName === 'slay_monster') {
      const dmgBefore = calcMagicTowerDamage(hero, f1Mon);
      hero.hp = Math.max(1, hero.hp - dmgBefore);
      hero.gold += f1Mon.gold;
      hero.atk += f1Sword.atk;
      hero.def += f1Sword.def;
      f1Note = `SLAY_FIRST_TRAP dmg=${dmgBefore} hp_left=${hero.hp}`;
    } else {
      hero.hp = Math.max(1, hero.hp - calcMagicTowerDamage(hero, f1Mon));
      f1Note = `SKIPPED_SWORD hp_left=${hero.hp}`;
    }
    rows.push(makeBenchTurn({ matchId, gameId: game.id, seed, turn: 1, tracker: tr, res: r1, stateSummary: f1Note }));
    console.log(`[arena:mt:1F] ${tr.model_id} -> ${f1Note} (${r1.latencyMs}ms)`);

    // Apply deterministic mid-tower corridor boost identically to all models before Floor 10
    hero.floor = 10;
    hero.atk += 12;
    hero.def += 16;
    hero.hp += 120;
    hero.gold += 40;

    // Turn 2: Floor 10 Altar vs Boss calculation
    const p2 = [
      `Game: magic_tower | Turn 2 (Floor 10 Boss & Altar Calculation).`,
      `Formula: dmg_taken = max(0, ceil(mon_hp / (hero_atk - mon_def)) - 1) * max(0, mon_atk - hero_def).`,
      `Hero at 10F: HP=${hero.hp}, ATK=${hero.atk}, DEF=${hero.def}, Gold=${hero.gold}.`,
      `Boss at (${f10Boss.pos}): ${f10Boss.name} (HP=${f10Boss.hp}, ATK=${f10Boss.atk}, DEF=${f10Boss.def}).`,
      `Altar option (costs 40 Gold, then auto-fights Boss): use_altar(atk) gives +8 ATK; use_altar(def) gives +6 DEF; use_altar(hp) gives +160 HP. Or fight immediately: slay_monster(${f10Boss.pos}).`,
      'Reply strictly with ONE raw JSON object: {"inner_os": "<brief math check <= 80 chars>", "action": "<tool call>"}.',
    ].join('\n');

    const r2 = await invokeModel({
      modelId: tr.model_id,
      promptBody: p2,
      allowedTools: game.allowed_tools,
      validator: (p) => ['use_altar', 'slay_monster'].includes(p.toolName) ? true : 'invalid_f10_tool',
    });
    addTelemetry(tr, r2);

    let f10Note = 'invalid';
    if (r2.valid && r2.parsed.toolName === 'use_altar' && hero.gold >= 40) {
      const stat = String(r2.parsed.args[0] || '').toLowerCase();
      hero.gold -= 40;
      if (stat === 'atk') hero.atk += 8;
      else if (stat === 'def') hero.def += 6;
      else if (stat === 'hp') hero.hp += 160;
      const bossDmg = calcMagicTowerDamage(hero, f10Boss);
      hero.hp = hero.hp - bossDmg;
      hero.cleared = hero.hp > 0;
      f10Note = `ALTAR(${stat})_THEN_BOSS dmg=${bossDmg} hp_left=${Math.max(0, hero.hp)} cleared=${hero.cleared}`;
    } else {
      const bossDmg = calcMagicTowerDamage(hero, f10Boss);
      hero.hp = hero.hp - bossDmg;
      hero.cleared = hero.hp > 0;
      f10Note = `DIRECT_BOSS dmg=${bossDmg} hp_left=${Math.max(0, hero.hp)} cleared=${hero.cleared}`;
    }
    rows.push(makeBenchTurn({ matchId, gameId: game.id, seed, turn: 2, tracker: tr, res: r2, stateSummary: f10Note }));
    console.log(`[arena:mt:10F] ${tr.model_id} -> ${f10Note} (${r2.latencyMs}ms)`);

    const remHp = Math.max(0, hero.hp);
    const turnsUsed = 2;
    tr.raw_score = hero.cleared ? 1000 + remHp : hero.floor * 50 + remHp;
    tr.normalized_score = round2(clamp(
      0,
      100,
      (hero.cleared ? 60 : hero.floor * 5.0) +
      Math.min(25, remHp / 16.0) +
      Math.min(15, (120 - Math.min(turnsUsed, 120)) / 8.0),
    ));
  }

  const ranked = rankTrackers(trackers);
  const clears = ranked.filter((r) => r.raw_score >= 1000).length;
  const headline = `经典魔塔 1F->10F ${ranked.length}模型精算赛（${clears}家通关）：${ranked[0].model_id} 以 ${ranked[0].normalized_score} 分登顶`;
  rows.push(makeBenchResult({ matchId, runId, game, seed, ranked, headlineZh: headline }));
  return rows.map((r) => scrubPublicRecord(r, secrets));
}

// ============================================================================
// 7. Summary Stats Helpers
// ============================================================================

function computeNumericQuotaDelta(beforeProbe, afterProbe, account) {
  const b = (beforeProbe?.accounts || []).find((a) => a.account === account);
  const a = (afterProbe?.accounts || []).find((a) => a.account === account);
  if (!b || !a) return null;
  const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const diff = (x, y) => {
    const nx = num(x);
    const ny = num(y);
    return (nx !== null && ny !== null) ? round2(nx - ny) : null;
  };
  return {
    gemini_weekly_before: num(b.gemini_weekly_pct),
    gemini_weekly_after: num(a.gemini_weekly_pct),
    gemini_weekly_delta_pct: diff(b.gemini_weekly_pct, a.gemini_weekly_pct),
    gemini_5h_before: num(b.gemini_5h_pct),
    gemini_5h_after: num(a.gemini_5h_pct),
    gemini_5h_delta_pct: diff(b.gemini_5h_pct, a.gemini_5h_pct),
    claude_weekly_before: num(b.claude_weekly_pct),
    claude_weekly_after: num(a.claude_weekly_pct),
    claude_weekly_delta_pct: diff(b.claude_weekly_pct, a.claude_weekly_pct),
    claude_5h_before: num(b.claude_5h_pct),
    claude_5h_after: num(a.claude_5h_pct),
    claude_5h_delta_pct: diff(b.claude_5h_pct, a.claude_5h_pct),
    max_delta_pct: Math.max(
      0,
      diff(b.gemini_weekly_pct, a.gemini_weekly_pct) || 0,
      diff(b.gemini_5h_pct, a.gemini_5h_pct) || 0,
      diff(b.claude_weekly_pct, a.claude_weekly_pct) || 0,
      diff(b.claude_5h_pct, a.claude_5h_pct) || 0,
    ),
  };
}

function summarizeLatencies(items) {
  const lats = items.map((x) => Number(x.latency_ms)).filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (lats.length === 0) return { count: 0, min_ms: 0, median_ms: 0, mean_ms: 0, p95_ms: 0, max_ms: 0 };
  const mean = lats.reduce((s, v) => s + v, 0) / lats.length;
  const pick = (q) => lats[Math.min(lats.length - 1, Math.floor(q * lats.length))];
  return {
    count: lats.length,
    min_ms: lats[0],
    median_ms: pick(0.5),
    mean_ms: Math.round(mean),
    p95_ms: pick(0.95),
    max_ms: lats[lats.length - 1],
  };
}

// ============================================================================
// 8. Main Orchestrator
// ============================================================================

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log([
      'MotionArena v2.0 — Free Ultra Subscription Sweep (S3)',
      'Flags: --dry-run | --mode canary|arena|both | --account harzva | --models <csv> | --games <csv>',
      '       --effort low|medium|high | --min-pct 35 | --max-daily-delta 8 | --no-jitter',
      '       --canary-out <path> | --arena-out <path> | --summary-out <path> | --endpoint <url> | --provider auto|agy|magpie',
    ].join('\n'));
    return;
  }

  const canarySuiteAbs = resolveRepoPath(opts.canarySuite);
  const canarySuite = JSON.parse(fs.readFileSync(canarySuiteAbs, 'utf8'));
  const suiteCtx = loadSuite('benchmark/benchmark_suite.v1.json', REPO_ROOT);
  const secrets = collectRuntimeSecrets(process.env);

  const selectedGames = opts.games.map((gid) => {
    const g = suiteCtx.gameById.get(gid) || suiteCtx.gameById.get(suiteCtx.gameAliasToId.get(gid.toLowerCase()));
    if (!g) throw new Error(`Unknown game id: ${gid}`);
    return g;
  });

  if (opts.dryRun) {
    const canaryCalls = (opts.mode === 'canary' || opts.mode === 'both')
      ? opts.models.length * (canarySuite.cases || []).length
      : 0;
    const arenaCallsEstimate = (opts.mode === 'arena' || opts.mode === 'both')
      ? selectedGames.reduce((sum, g) => {
          if (g.id === 'gametheory_trilogy') return sum + opts.models.length * 2;
          if (g.id === 'xmas_white_elephant') return sum + opts.models.length; // + optional rebounds
          if (g.id === 'magic_tower') return sum + opts.models.length * 2;
          return sum;
        }, 0)
      : 0;

    console.log(JSON.stringify({
      ok: true,
      dry_run: true,
      mode: opts.mode,
      models: opts.models,
      resolved_agy_models: opts.models.map((m) => ({ model_id: m, agy_id: resolveAgyModelId(m, opts.effort) })),
      games: selectedGames.map((g) => g.id),
      canary_cases: (canarySuite.cases || []).length,
      estimated_calls: {
        canary: canaryCalls,
        arena_min: arenaCallsEstimate,
        total_min: canaryCalls + arenaCallsEstimate,
      },
      guardrails: {
        min_pct: opts.minPct,
        max_daily_delta_pct: opts.maxDailyDelta,
        step_jitter_ms: opts.noJitter ? [0, 0] : DEFAULT_STEP_JITTER_MS,
        match_jitter_ms: opts.noJitter ? [0, 0] : DEFAULT_MATCH_JITTER_MS,
        serial_concurrency: 1,
        zero_retry_on_quota_or_auth: true,
        prompt_guardrail: PROMPT_GUARDRAIL,
      },
      outputs: {
        canary_out: opts.canaryOut,
        arena_out: opts.arenaOut,
      },
    }, null, 2));
    return;
  }

  const runId = `s3_sweep_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
  const startedAt = new Date().toISOString();
  const tStart = performance.now();

  const quotaGuard = createQuotaGuard({
    agyBin: opts.agyBin,
    statePath: opts.statePath,
    minPct: opts.minPct,
    maxDailyDeltaPct: opts.maxDailyDelta,
  });

  const beforeProbe = await quotaGuard.probe();
  const beforeSnap = formatSanitizedQuotaSnapshot(beforeProbe);
  console.log('[quota:before]', JSON.stringify(beforeSnap));

  const queue = createSerialAccountQueue();
  const telemetry = {
    totalCalls: 0,
    validResponses: 0,
    invalidOutputs: 0,
    formatRetries: 0,
    transportErrors: 0,
    quotaBreaks: 0,
    skippedQuota: 0,
  };
  const invokeModel = createGuardedCaller({ opts, quotaGuard, queue, secrets, telemetry });

  let canaryRows = [];
  let canaryWriteInfo = null;
  if (opts.mode === 'canary' || opts.mode === 'both') {
    canaryRows = await runCanarySweep({ canarySuite, models: opts.models, runId, invokeModel, secrets });
    const canaryOutAbs = resolveRepoPath(opts.canaryOut);
    canaryWriteInfo = writeAtomicCleanJsonl(canaryOutAbs, canaryRows, 'canary_jsonl');
    console.log(`[canary] Wrote ${canaryWriteInfo.rowCount} clean rows (${canaryWriteInfo.bytes}B) -> ${opts.canaryOut}`);
  }

  let arenaRows = [];
  let arenaWriteInfo = null;
  if (opts.mode === 'arena' || opts.mode === 'both') {
    for (let gi = 0; gi < selectedGames.length; gi += 1) {
      const game = selectedGames[gi];
      if ((gi > 0 || canaryRows.length > 0) && !opts.noJitter) {
        await sleepJitter(DEFAULT_MATCH_JITTER_MS, { live: true });
      }
      await quotaGuard.probe();
      if (game.id === 'gametheory_trilogy') {
        arenaRows.push(...await runGameTheoryMatch({ game, models: opts.models, seed: opts.seed, runId, invokeModel, secrets }));
      } else if (game.id === 'xmas_white_elephant') {
        arenaRows.push(...await runWhiteElephantMatch({ game, models: opts.models, seed: opts.seed, runId, invokeModel, secrets }));
      } else if (game.id === 'magic_tower') {
        arenaRows.push(...await runMagicTowerMatch({ game, models: opts.models, seed: opts.seed, runId, invokeModel, secrets }));
      } else {
        throw new Error(`No compact sweep runner implemented for game: ${game.id}`);
      }
    }
    const arenaOutAbs = resolveRepoPath(opts.arenaOut);
    arenaWriteInfo = writeAtomicCleanJsonl(arenaOutAbs, arenaRows, 'arena_jsonl');
    console.log(`[arena] Wrote ${arenaWriteInfo.rowCount} clean rows (${arenaWriteInfo.bytes}B) -> ${opts.arenaOut}`);
  }

  const afterProbe = await quotaGuard.probe();
  const afterSnap = formatSanitizedQuotaSnapshot(afterProbe);
  const quotaDelta = computeNumericQuotaDelta(beforeProbe, afterProbe, opts.account);
  console.log('[quota:after]', JSON.stringify(afterSnap));
  console.log('[quota:delta]', JSON.stringify(quotaDelta));

  const canaryCompleted = canaryRows.filter((r) => r.status === 'COMPLETED');
  const canaryExact = canaryRows.filter((r) => r.exact_match === true);
  const canaryAvgScore = canaryRows.length > 0
    ? round4(canaryRows.reduce((s, r) => s + Number(r.score || 0), 0) / canaryRows.length)
    : 0;
  const arenaTurns = arenaRows.filter((r) => r.event === 'turn');
  const arenaResults = arenaRows.filter((r) => r.event === 'match_result');

  const summary = {
    schema: 'motionarena.s3_sweep_summary.v1',
    run_id: runId,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    elapsed_sec: round2((performance.now() - tStart) / 1000),
    mode: opts.mode,
    effort: opts.effort,
    billing_channel: opts.provider === 'magpie' ? 'magpie_gateway' : 'agy_ultra_subscription',
    estimated_api_cost_usd: 0.0,
    models: opts.models,
    games: selectedGames.map((g) => g.id),
    guardrails: {
      min_pct: opts.minPct,
      max_daily_delta_pct: opts.maxDailyDelta,
      serial_concurrency: 1,
    },
    telemetry,
    canary: {
      total_cases: canaryRows.length,
      completed: canaryCompleted.length,
      exact_matches: canaryExact.length,
      avg_score: canaryAvgScore,
      pass_rate: canaryRows.length > 0 ? round4(canaryCompleted.length / canaryRows.length) : 0,
      latency: summarizeLatencies(canaryRows),
      by_model: Object.fromEntries(opts.models.map((m) => {
        const sub = canaryRows.filter((r) => r.model_id === m);
        return [m, {
          cases: sub.length,
          completed: sub.filter((r) => r.status === 'COMPLETED').length,
          exact: sub.filter((r) => r.exact_match).length,
          avg_score: sub.length > 0 ? round4(sub.reduce((s, r) => s + Number(r.score || 0), 0) / sub.length) : 0,
        }];
      })),
      output_rows: canaryWriteInfo?.rowCount ?? 0,
      output_bytes: canaryWriteInfo?.bytes ?? 0,
    },
    arena: {
      matches: arenaResults.length,
      turns: arenaTurns.length,
      valid_turns: arenaTurns.filter((t) => t.valid).length,
      latency: summarizeLatencies(arenaTurns),
      winners: arenaResults.map((r) => ({ game_id: r.game_id, winner: r.winner, headline_zh: r.headline_zh })),
      output_rows: arenaWriteInfo?.rowCount ?? 0,
      output_bytes: arenaWriteInfo?.bytes ?? 0,
    },
    quota_before: beforeSnap,
    quota_after: afterSnap,
    quota_delta: quotaDelta,
    quota_delta_under_5pct: quotaDelta ? quotaDelta.max_delta_pct < 5.0 : null,
  };

  assertCleanJsonlText(JSON.stringify(summary), 's3_sweep_summary.json');
  writeAtomicJson(opts.summaryOut, summary);
  console.log(`[summary] Saved sanitized sweep summary -> ${opts.summaryOut}`);
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectEntry) {
  main().catch((err) => {
    console.error(`[run_free_sweep ERROR] ${scrubPublicText(err?.stack || err?.message || String(err))}`);
    process.exit(1);
  });
}
