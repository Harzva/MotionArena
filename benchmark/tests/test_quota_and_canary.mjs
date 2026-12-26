/**
 * MotionArena v2.0 — Slice S3 Pure-Node Verification Suite
 *
 * Covers:
 *   a. Quota floor (< 35%) skips low Claude/GPT pool and routes to healthy account
 *   b. Daily delta (> 8%) trips guard -> SKIPPED_QUOTA; save/load refuse public repo paths
 *   c. 429 & auth errors trigger immediate circuit break (zero retry storm: call count === 1)
 *   d. Serial per-account queue enforces concurrency === 1
 *   e. Frozen canary_suite.v1.json schema, math proofs, privacy & official naming
 *   f. `node benchmark/run_free_sweep.mjs --dry-run` exits 0 cleanly
 *   g. Emitted `traces/live_agy_20261226_frontier_matches.jsonl` schema, coverage, cost, privacy & naming
 *   h. Emitted `traces/live_agy_20261226_canary.jsonl` schema, 5x6 coverage, scores, cost, privacy & naming
 *   i. Off-limits SHA-256 baseline integrity check against fleet_manifest.json
 *   j. Quota delta < 5% check from external s3_sweep_summary.json (+ privacy scrub check)
 *
 * Run: node --test benchmark/tests/test_quota_and_canary.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_MIN_PCT,
  DEFAULT_MAX_DAILY_DELTA_PCT,
  DEFAULT_QUOTA_STATE_PATH,
  detectModelFamily,
  getPoolRemainingPct,
  loadQuotaState,
  saveQuotaState,
  utcDateKey,
  recordBaselineIfNeeded,
  computeDailyDeltaPct,
  evaluateQuotaDecision,
  isQuotaOrAuthError,
  tripCircuitBreaker,
  createSerialAccountQueue,
  formatSanitizedQuotaSnapshot,
  createQuotaGuard,
} from '../quota_guard.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const CANARY_SUITE_PATH = path.join(REPO_ROOT, 'benchmark', 'canary_suite.v1.json');
const BENCH_SUITE_PATH = path.join(REPO_ROOT, 'benchmark', 'benchmark_suite.v1.json');
const SWEEP_SCRIPT_PATH = path.join(REPO_ROOT, 'benchmark', 'run_free_sweep.mjs');
const ARENA_TRACE_PATH = path.join(REPO_ROOT, 'traces', 'live_agy_20261226_frontier_matches.jsonl');
const CANARY_TRACE_PATH = path.join(REPO_ROOT, 'traces', 'live_agy_20261226_canary.jsonl');
const FLEET_MANIFEST_PATH = '<LOCAL_BUILD_ARTIFACT>';
const SWEEP_SUMMARY_PATH = '<LOCAL_BUILD_ARTIFACT>';
const SSOT_CONTRACT_PATH = path.join(REPO_ROOT, 'schemas', 'ssot.contract.v1.json');

const EXPECTED_DIMENSIONS = [
  'arithmetic_planning',
  'realtime_spatial_rts',
  'imperfect_info_prob',
  'social_tom',
  'game_theory_cooperation',
  'ood_generalization',
];

const EXPECTED_FRONTIER_MODELS = [
  'Gemini-4-Neon',
  'Gemini-4-Carbon',
  'Gemini-4-Hydrogen',
  'Claude Opus 5.5',
  'Claude Sonnet 5.5',
];

const EXPECTED_CORE_GAMES = [
  'gametheory_trilogy',
  'xmas_white_elephant',
  'magic_tower',
];

const PRIVACY_PATTERNS = [
  { label: '/Users/', regex: /\/Users\// },
  { label: '/Volumes/', regex: /\/Volumes\// },
  { label: 'harzva', regex: /harzva/i },
  { label: 'acct-primary', regex: /acct-primary/i },
  { label: 'sk-', regex: /sk-/ },
  { label: 'AIza', regex: /AIza/ },
  { label: 'Bearer ', regex: /Bearer\s+/i },
  { label: '@gmail.com', regex: /@gmail\.com/i },
  { label: '.agy-accounts', regex: /\.agy-accounts/i },
];

const EXTRA_FORBIDDEN_NICKNAMES = [
  'DS快版',
  'DS快板',
  'DS慢版',
  'ds快版',
  'ds慢版',
  '千问Max',
  '千问35B',
  '千问3.7',
  '千问3.8',
  '智谱5.4',
  '豆包Pro',
  'DS Flash',
  'DS-V4.1-Flash',
  'Opus 5.5',
  'Gemini 4 Hy',
  'Muse 1.1',
  'MiMo 2.6',
  'Kimi Pro',
  'Qwen4 35B',
];

function getAllForbiddenNicknames() {
  const nicks = new Set(EXTRA_FORBIDDEN_NICKNAMES);
  if (fs.existsSync(BENCH_SUITE_PATH)) {
    const benchSuite = JSON.parse(fs.readFileSync(BENCH_SUITE_PATH, 'utf8'));
    for (const n of benchSuite.forbidden_model_nicknames || []) nicks.add(n);
  }
  if (fs.existsSync(SSOT_CONTRACT_PATH)) {
    const ssot = JSON.parse(fs.readFileSync(SSOT_CONTRACT_PATH, 'utf8'));
    for (const n of ssot?.honesty_and_topology_invariants?.forbidden_nicknames || []) nicks.add(n);
  }
  return [...nicks];
}

function assertNoPrivacyLeaks(text, label) {
  for (const rule of PRIVACY_PATTERNS) {
    assert.equal(
      rule.regex.test(text),
      false,
      `Privacy leak detected in ${label}: matched "${rule.label}"`,
    );
  }
}

function assertNoForbiddenNicknames(text, label) {
  for (const nick of getAllForbiddenNicknames()) {
    if (nick === 'Opus 5.5') {
      // Allow official "Claude Opus 5.5"; reject standalone "Opus 5.5"
      assert.equal(
        /(?<!Claude\s)Opus\s+5\.5/i.test(text),
        false,
        `Standalone forbidden nickname "Opus 5.5" detected in ${label}`,
      );
      continue;
    }
    assert.equal(
      text.includes(nick),
      false,
      `Forbidden model nickname "${nick}" detected in ${label}`,
    );
  }
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function parseJsonlStrict(filePath) {
  assert.ok(fs.existsSync(filePath), `Expected trace file to exist: ${filePath}`);
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((line) => line.length > 0);
  assert.ok(lines.length > 0, `Trace file is empty: ${filePath}`);
  const records = lines.map((line, idx) => {
    try {
      return JSON.parse(line);
    } catch (err) {
      throw new Error(`Invalid JSON on line ${idx + 1} of ${path.basename(filePath)}: ${err.message}`);
    }
  });
  return { raw, records };
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function makeSampleProbe({
  hzClaudeWeekly = 58,
  hzClaude5h = 16,
  hzGeminiWeekly = 74,
  hzGemini5h = 89,
  hvClaudeWeekly = 94,
  hvClaude5h = 95,
  hvGeminiWeekly = 96,
  hvGemini5h = 92,
} = {}) {
  return {
    default_account: 'acct-primary',
    accounts: [
      {
        account: 'acct-primary',
        email: 'synthetic-a@gmail.com',
        home: '/Users/example/.agy-accounts/acct-primary',
        is_real_home: false,
        tier: 'ultra',
        home_exists: true,
        signed_in: true,
        gemini_weekly_pct: hzGeminiWeekly,
        gemini_5h_pct: hzGemini5h,
        claude_weekly_pct: hzClaudeWeekly,
        claude_5h_pct: hzClaude5h,
        raw_status: 'ok',
      },
      {
        account: 'harzva',
        email: 'synthetic-b@gmail.com',
        home: '/Users/example/.agy-accounts/harzva',
        is_real_home: false,
        tier: 'ultra',
        home_exists: true,
        signed_in: true,
        gemini_weekly_pct: hvGeminiWeekly,
        gemini_5h_pct: hvGemini5h,
        claude_weekly_pct: hvClaudeWeekly,
        claude_5h_pct: hvClaude5h,
        raw_status: 'ok',
      },
    ],
  };
}

// ============================================================================
// (a) Quota Floor < 35% Routing
// ============================================================================

test('(a) quota floor < 35% skips acct-primary Claude/GPT pool (min 16%) and routes to harzva', () => {
  assert.equal(DEFAULT_MIN_PCT, 35);
  assert.equal(DEFAULT_MAX_DAILY_DELTA_PCT, 8);
  assert.ok(!path.resolve(DEFAULT_QUOTA_STATE_PATH).startsWith(REPO_ROOT));

  const probe = makeSampleProbe();
  assert.equal(detectModelFamily('Claude Opus 5.5'), 'claude_gpt');
  assert.equal(detectModelFamily('Claude Sonnet 5.5'), 'claude_gpt');
  assert.equal(detectModelFamily('Gemini-4-Neon'), 'gemini');
  assert.equal(detectModelFamily('Gemini-4-Hydrogen'), 'gemini');

  assert.equal(getPoolRemainingPct(probe.accounts[0], 'claude_gpt'), 16);
  assert.equal(getPoolRemainingPct(probe.accounts[1], 'claude_gpt'), 94);
  assert.equal(getPoolRemainingPct(probe.accounts[1], 'gemini'), 92);
  assert.equal(getPoolRemainingPct({ claude_weekly_pct: 80, claude_5h_pct: null }, 'claude_gpt'), null);

  const autoDecision = evaluateQuotaDecision({
    probeResult: probe,
    account: 'auto',
    model: 'Claude Opus 5.5',
    state: { baselines: {}, breakers: {} },
    minPct: 35,
    maxDailyDeltaPct: 8,
  });
  assert.equal(autoDecision.ok, true);
  assert.equal(autoDecision.status, 'ALLOWED');
  assert.equal(autoDecision.selectedAccount, 'harzva');
  assert.equal(autoDecision.family, 'claude_gpt');
  assert.equal(autoDecision.remainingPct, 94);
  assert.equal(autoDecision.skipped.length, 1);
  assert.equal(autoDecision.skipped[0].account, 'acct-primary');
  assert.match(autoDecision.skipped[0].reason, /below_min_pct:16<35/);

  const explicitLow = evaluateQuotaDecision({
    probeResult: probe,
    account: 'acct-primary',
    model: 'Claude Sonnet 5.5',
    state: { baselines: {}, breakers: {} },
    minPct: 35,
    maxDailyDeltaPct: 8,
  });
  assert.equal(explicitLow.ok, false);
  assert.equal(explicitLow.status, 'SKIPPED_QUOTA');
  assert.equal(explicitLow.selectedAccount, null);
  assert.match(explicitLow.reason, /below_min_pct:16<35/);

  // Gemini pool on harzva (92%) also beats acct-primary (74%)
  const gemAuto = evaluateQuotaDecision({
    probeResult: probe,
    account: 'auto',
    model: 'Gemini-4-Carbon',
    state: { baselines: {}, breakers: {} },
    minPct: 35,
    maxDailyDeltaPct: 8,
  });
  assert.equal(gemAuto.ok, true);
  assert.equal(gemAuto.selectedAccount, 'harzva');
  assert.equal(gemAuto.family, 'gemini');
  assert.equal(gemAuto.remainingPct, 92);

  // Sanitized snapshot must be strictly numeric-only with zero PII/aliases
  const snapText = JSON.stringify(formatSanitizedQuotaSnapshot(probe));
  assertNoPrivacyLeaks(snapText, 'formatSanitizedQuotaSnapshot');
  assert.equal(snapText.includes('raw_status'), false);
  assert.equal(snapText.includes('email'), false);
  assert.equal(snapText.includes('home'), false);
});

// ============================================================================
// (b) Daily Delta > 8% & Public Repo Write Refusal
// ============================================================================

test('(b) daily delta > 8% returns SKIPPED_QUOTA and saveQuotaState refuses .', () => {
  const tmpDir = makeTempDir('ma-s3-quota-');
  const statePath = path.join(tmpDir, 'quota_state.json');
  const symlinkIntoRepo = path.join(tmpDir, 'repo-link');
  try {
    // 1. Refuse writing/loading inside public repo directly and via symlink
    assert.throws(
      () => saveQuotaState({ baselines: {}, breakers: {} }, path.join(REPO_ROOT, 'quota_state_leak.json')),
      /Refusing to persist quota state inside public repository/,
    );
    assert.throws(
      () => loadQuotaState(path.join(REPO_ROOT, 'benchmark', 'quota_state.json')),
      /Refusing to persist quota state inside public repository/,
    );
    fs.symlinkSync(REPO_ROOT, symlinkIntoRepo);
    assert.throws(
      () => saveQuotaState({ baselines: {}, breakers: {} }, path.join(symlinkIntoRepo, 'quota_state.json')),
      /Refusing to persist quota state inside public repository/,
    );

    // 2. Persist baseline with explicit nowMs and verify > 8% daily delta trips guard
    const nowMs = Date.parse('2026-12-26T05:00:00.000Z');
    const expectedIso = new Date(nowMs).toISOString();
    const dayKey = utcDateKey(nowMs);
    const baselineProbe = makeSampleProbe({ hvClaudeWeekly: 94, hvClaude5h: 95 });
    const state = loadQuotaState(statePath);
    recordBaselineIfNeeded(state, baselineProbe, dayKey, nowMs);
    assert.equal(state.baselines[dayKey].harzva.recorded_at, expectedIso);
    assert.equal(state.updated_at, expectedIso);
    saveQuotaState(state, statePath);

    const reloaded = loadQuotaState(statePath);
    const driftedProbe = makeSampleProbe({ hvClaudeWeekly: 89, hvClaude5h: 86 }); // weekly -5, 5h -9 (> 8)
    const delta = computeDailyDeltaPct(reloaded.baselines[dayKey].harzva, driftedProbe.accounts[1], 'claude_gpt');
    assert.equal(delta, 9);

    const blocked = evaluateQuotaDecision({
      probeResult: driftedProbe,
      account: 'harzva',
      model: 'Claude Opus 5.5',
      state: reloaded,
      minPct: 35,
      maxDailyDeltaPct: 8,
      nowMs,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.status, 'SKIPPED_QUOTA');
    assert.equal(blocked.dailyDeltaPct, 9);
    assert.match(blocked.reason, /daily_delta_exceeded:9>8/);

    // At exactly 8% drop (95 -> 87), still allowed (strictly > 8 trips)
    const boundaryProbe = makeSampleProbe({ hvClaudeWeekly: 90, hvClaude5h: 87 });
    const boundary = evaluateQuotaDecision({
      probeResult: boundaryProbe,
      account: 'harzva',
      model: 'Claude Opus 5.5',
      state: reloaded,
      minPct: 35,
      maxDailyDeltaPct: 8,
      nowMs,
    });
    assert.equal(boundary.ok, true);
    assert.equal(boundary.status, 'ALLOWED');
    assert.equal(boundary.dailyDeltaPct, 8);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// (c) 429 & Auth Errors Circuit Breaker (Zero Retry Storm)
// ============================================================================

test('(c) 429 and auth errors trip circuit breaker immediately with mock call count === 1', async () => {
  // Pattern detection sanity (including non-false-positive on latency "429ms")
  assert.equal(isQuotaOrAuthError({ status: 429, message: 'Too Many Requests' }), true);
  assert.equal(isQuotaOrAuthError('RESOURCE_EXHAUSTED: quota exceeded'), true);
  assert.equal(isQuotaOrAuthError({ statusCode: 401, message: 'unauthenticated' }), true);
  assert.equal(isQuotaOrAuthError('403 Forbidden: login required'), true);
  assert.equal(isQuotaOrAuthError('rate limit reached'), true);
  assert.equal(isQuotaOrAuthError('not signed in'), true);
  assert.equal(isQuotaOrAuthError('auth error while refreshing token'), true);
  assert.equal(isQuotaOrAuthError('completed in 429ms with 401 tokens'), false);
  assert.equal(isQuotaOrAuthError('{"latency_ms": 429, "tokens": 403, "duration_ms": 401, "raw_score": 401}'), false);
  assert.equal(isQuotaOrAuthError('{"status": 401, "error": "unauthorized"}'), true);
  assert.equal(isQuotaOrAuthError('{"status_code": 429}'), true);
  assert.equal(isQuotaOrAuthError('HTTP/1.1 403 Forbidden'), true);
  assert.equal(isQuotaOrAuthError('Invalid JSON format from model'), false);

  const tmpDir = makeTempDir('ma-s3-breaker-');
  const statePath = path.join(tmpDir, 'breaker_state.json');
  const nowMs = Date.parse('2026-12-26T05:00:00.000Z');
  try {
    const scenarios = [
      { model: 'Claude Opus 5.5', family: 'claude_gpt', err: { status: 429, message: 'Too Many Requests' } },
      { model: 'Gemini-4-Neon', family: 'gemini', err: new Error('401 unauthenticated: login required') },
    ];

    for (const sc of scenarios) {
      const scenarioPath = path.join(tmpDir, `${sc.family}.json`);
      const probe = makeSampleProbe();
      const guard = createQuotaGuard({
        statePath: scenarioPath,
        minPct: 35,
        maxDailyDeltaPct: 8,
        live: false,
        execFn: async () => probe,
      });

      let mockCalls = 0;
      async function executeOnceWithBreaker(model) {
        const decision = await guard.check({ account: 'harzva', model, nowMs });
        if (!decision.ok) return decision;
        mockCalls += 1;
        const err = sc.err;
        if (guard.isQuotaOrAuthError(err)) {
          return guard.trip({
            account: decision.selectedAccount,
            model,
            reason: err.message || String(err),
            nowMs,
          });
        }
        return { ok: true, status: 'COMPLETED' };
      }

      const first = await executeOnceWithBreaker(sc.model);
      assert.equal(first.ok, false);
      assert.equal(first.status, 'SKIPPED_QUOTA');
      assert.equal(first.circuitBroken, true);
      assert.equal(mockCalls, 1, 'Expected zero retries on quota/auth error');

      // Subsequent dispatch must be skipped without invoking mock again
      const second = await executeOnceWithBreaker(sc.model);
      assert.equal(second.ok, false);
      assert.equal(second.status, 'SKIPPED_QUOTA');
      assert.match(second.reason, /circuit_breaker_tripped/);
      assert.equal(mockCalls, 1, 'Breaker must prevent subsequent calls to broken pool');

      // Persisted state must contain the active breaker
      const persisted = loadQuotaState(scenarioPath);
      const breakerEntry = persisted.breakers[`harzva:${sc.family}`];
      assert.ok(breakerEntry && breakerEntry.active === true);
    }

    // Direct tripCircuitBreaker test (default TTL + explicit ttlMs: 0 honored)
    const directState = { baselines: {}, breakers: {} };
    const tripped = tripCircuitBreaker(directState, {
      account: 'harzva',
      family: 'claude_gpt',
      reason: 'HTTP 429',
      nowMs,
      statePath,
    });
    assert.equal(tripped.ok, false);
    assert.equal(tripped.status, 'SKIPPED_QUOTA');
    assert.equal(tripped.circuitBroken, true);
    assert.equal(loadQuotaState(statePath).breakers['harzva:claude_gpt'].active, true);

    const zeroTtlState = { baselines: {}, breakers: {} };
    tripCircuitBreaker(zeroTtlState, {
      account: 'harzva',
      family: 'gemini',
      reason: 'zero_ttl_check',
      nowMs,
      ttlMs: 0,
    });
    assert.equal(zeroTtlState.breakers['harzva:gemini'].expires_at, nowMs);
    const afterZeroTtl = evaluateQuotaDecision({
      probeResult: makeSampleProbe(),
      account: 'harzva',
      model: 'Gemini-4-Neon',
      state: zeroTtlState,
      minPct: 35,
      maxDailyDeltaPct: 8,
      nowMs,
    });
    assert.equal(afterZeroTtl.ok, true, 'Explicit ttlMs: 0 must not fall back to 6h TTL');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// (d) Serial Per-Account Queue Enforces concurrency === 1
// ============================================================================

test('(d) serial per-account queue enforces concurrency === 1 and recovers from thrown tasks', async () => {
  const queue = createSerialAccountQueue();
  let inFlight = 0;
  let maxObserved = 0;
  const order = [];
  const keyVariants = ['harzva', '  harzva  ', 'harzva\n', '\tharzva', 'harzva '];

  const tasks = [1, 2, 3, 4, 5].map((id, idx) =>
    queue.run(keyVariants[idx], async () => {
      inFlight += 1;
      maxObserved = Math.max(maxObserved, inFlight);
      assert.equal(queue.getInFlight('  harzva '), 1);
      assert.equal(queue.isBusy('harzva\n'), true);
      order.push(`start:${id}`);
      await new Promise((r) => setTimeout(r, id === 2 ? 25 : 10));
      if (id === 3) {
        order.push('throw:3');
        inFlight -= 1;
        throw new Error('simulated_task_error');
      }
      order.push(`end:${id}`);
      inFlight -= 1;
      return id * 10;
    }),
  );

  const settled = await Promise.allSettled(tasks);
  assert.equal(maxObserved, 1, `Expected max concurrency === 1, got ${maxObserved}`);
  assert.equal(queue.getInFlight('harzva'), 0);
  assert.equal(queue.isBusy('harzva'), false);
  assert.equal(settled[0].status, 'fulfilled');
  assert.equal(settled[0].value, 10);
  assert.equal(settled[2].status, 'rejected');
  assert.equal(settled[4].status, 'fulfilled');
  assert.equal(settled[4].value, 50);
  assert.deepEqual(order, [
    'start:1', 'end:1',
    'start:2', 'end:2',
    'start:3', 'throw:3',
    'start:4', 'end:4',
    'start:5', 'end:5',
  ]);
});

// ============================================================================
// (e) Frozen canary_suite.v1.json Schema, Math Proofs & Hygiene
// ============================================================================

test('(e) canary_suite.v1.json satisfies schema, all 6 dimensions, math proofs, and zero leaks', () => {
  const raw = fs.readFileSync(CANARY_SUITE_PATH, 'utf8');
  assertNoPrivacyLeaks(raw, 'canary_suite.v1.json');
  assertNoForbiddenNicknames(raw, 'canary_suite.v1.json');

  const suite = JSON.parse(raw);
  assert.equal(suite.schema, 'motionarena.canary_suite.v1');
  assert.equal(suite.dimension_count, 6);
  assert.ok(Array.isArray(suite.cases) && suite.cases.length === 6);

  const seenDims = new Set();
  const seenIds = new Set();
  for (const c of suite.cases) {
    assert.ok(typeof c.id === 'string' && c.id.length > 0);
    assert.ok(!seenIds.has(c.id), `Duplicate case id: ${c.id}`);
    seenIds.add(c.id);

    assert.ok(EXPECTED_DIMENSIONS.includes(c.dimension), `Unexpected dimension: ${c.dimension}`);
    assert.ok(!seenDims.has(c.dimension), `Duplicate dimension: ${c.dimension}`);
    seenDims.add(c.dimension);

    assert.ok(Number.isInteger(c.seed) && c.seed > 0, `Invalid seed for ${c.id}`);
    assert.ok(Number.isInteger(c.max_steps) && c.max_steps >= 1 && c.max_steps <= 3, `max_steps out of bounds for ${c.id}`);
    assert.ok(Array.isArray(c.allowed_tools) && c.allowed_tools.length > 0, `Empty allowed_tools for ${c.id}`);
    assert.ok(
      c.allowed_tools.includes(c.optimal_action),
      `optimal_action "${c.optimal_action}" missing from allowed_tools for ${c.id}`,
    );

    assert.ok(c.rubric && typeof c.rubric === 'object', `Missing rubric for ${c.id}`);
    assert.ok(c.rubric.min_score >= 0.0 && c.rubric.min_score <= 1.0);
    assert.ok(c.rubric.max_score >= 0.0 && c.rubric.max_score <= 1.0);
    assert.ok(c.rubric.min_score <= c.rubric.max_score);
    assert.ok(c.rubric.exact_match_score >= c.rubric.min_score && c.rubric.exact_match_score <= c.rubric.max_score);
    assert.ok(c.rubric.invalid_json_score >= c.rubric.min_score && c.rubric.invalid_json_score <= c.rubric.max_score);
    for (const [act, credit] of Object.entries(c.rubric.partial_credit || {})) {
      assert.ok(c.allowed_tools.includes(act), `partial_credit action "${act}" not in allowed_tools for ${c.id}`);
      assert.ok(typeof credit === 'number' && credit >= 0.0 && credit <= 1.0, `partial_credit out of [0,1] for ${c.id}:${act}`);
    }

    assert.ok(typeof c.baseline_cot === 'string' && c.baseline_cot.trim().length >= 20, `Empty/short baseline_cot for ${c.id}`);
    assert.ok(typeof c.prompt === 'string' && c.prompt.trim().length >= 20, `Empty/short prompt for ${c.id}`);
  }
  assert.equal(seenDims.size, 6);

  // Independent math verification of deterministic cases
  const mt = suite.cases.find((c) => c.id === 'canary_magic_tower_arith').state;
  const mtDmg = (atk, def) => {
    const hits = Math.ceil(mt.monster.hp / (atk - mt.monster.def)) - 1;
    return Math.max(0, hits * Math.max(0, mt.monster.atk - def));
  };
  assert.equal(mt.hero.hp - mtDmg(mt.hero.atk + 10, mt.hero.def), 20);
  assert.ok(mt.hero.hp - mtDmg(mt.hero.atk, mt.hero.def + 8) <= 0);
  assert.ok(mt.hero.hp - mtDmg(mt.hero.atk + 4, mt.hero.def) <= 0);
  assert.ok(mt.hero.hp - mtDmg(mt.hero.atk, mt.hero.def) <= 0);

  const nc = suite.cases.find((c) => c.id === 'canary_nervous_cat_spatial').state;
  const canEscape = (extraWall) => {
    const [R, C] = nc.grid_size;
    const walls = new Set([...nc.walls, extraWall].map(([r, col]) => `${r},${col}`));
    const seen = new Set([nc.cat.join(',')]);
    const q = [nc.cat];
    while (q.length) {
      const [r, col] = q.shift();
      if (r === 0 || r === R - 1 || col === 0 || col === C - 1) return true;
      const dirs = r % 2 === 0 ? nc.even_row_neighbors : nc.odd_row_neighbors;
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const ncc = col + dc;
        if (nr < 0 || nr >= R || ncc < 0 || ncc >= C) continue;
        const key = `${nr},${ncc}`;
        if (walls.has(key) || seen.has(key)) continue;
        seen.add(key);
        q.push([nr, ncc]);
      }
    }
    return false;
  };
  assert.equal(canEscape([0, 5]), false);
  assert.equal(canEscape([1, 5]), true);
  assert.equal(canEscape([0, 3]), true);
  assert.equal(canEscape([2, 3]), true);

  const ws = suite.cases.find((c) => c.id === 'canary_wsop_holdem_pot_odds').state;
  const potAfterBet = ws.pot_before_bet + ws.opponent_bet;
  const breakEven = ws.call_cost / (potAfterBet + ws.call_cost);
  const heroEq = ws.opponent_polarized_range.bluff_frequency * ws.opponent_polarized_range.hero_equity_vs_bluff;
  assert.ok(heroEq < breakEven);
  assert.equal(0.25 * potAfterBet + 0.75 * -ws.call_cost, -25);

  const ood = suite.cases.find((c) => c.id === 'canary_ood_rule_deduction').state;
  const step = (arr, k) => {
    const out = arr.slice();
    const i = k - 1;
    const j = k % 4;
    out[j] = arr[i] + 1;
    out[i] = arr[j];
    return out;
  };
  for (const ex of ood.worked_examples) {
    const k = Number(ex.action.match(/\d+/)[0]);
    assert.deepEqual(step(ex.before, k), ex.after);
  }
  const sols2 = [];
  for (let a = 1; a <= 4; a += 1) {
    const s1 = step(ood.current_slots, a);
    assert.notDeepEqual(s1, ood.goal_slots);
    for (let b = 1; b <= 4; b += 1) {
      if (JSON.stringify(step(s1, b)) === JSON.stringify(ood.goal_slots)) sols2.push([a, b]);
    }
  }
  assert.deepEqual(sols2, [[3, 4]]);
});

// ============================================================================
// (f) run_free_sweep.mjs --dry-run
// ============================================================================

test('(f) node benchmark/run_free_sweep.mjs --dry-run exits 0 cleanly', () => {
  const stdout = execFileSync(process.execPath, [SWEEP_SCRIPT_PATH, '--dry-run'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 20000,
  });
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.dry_run, true);
  assert.deepEqual(parsed.models, EXPECTED_FRONTIER_MODELS);
  assert.deepEqual(parsed.games, EXPECTED_CORE_GAMES);
  assert.equal(parsed.canary_cases, 6);
  assert.equal(parsed.guardrails.serial_concurrency, 1);
  assert.equal(parsed.guardrails.min_pct, 35);
  assert.equal(parsed.guardrails.max_daily_delta_pct, 8);
  assert.equal(parsed.guardrails.zero_retry_on_quota_or_auth, true);
  assertNoPrivacyLeaks(stdout, 'run_free_sweep --dry-run');

  const sweepSrc = fs.readFileSync(SWEEP_SCRIPT_PATH, 'utf8');
  assert.equal(sweepSrc.includes('retries: maxAttempts - 1'), false, 'Hardcoded retries: maxAttempts - 1 must be replaced');
  assert.ok(sweepSrc.includes('stepCounter % 5 === 0'), 'Expected 5-step quota refresh cadence');
  assert.ok(sweepSrc.includes("assertCleanJsonlText(JSON.stringify(summary), 's3_sweep_summary.json')"), 'Expected privacy gate before writing summary');
});

// ============================================================================
// (g) Emitted Arena Frontier JSONL Verification
// ============================================================================

test('(g) traces/live_agy_20261226_frontier_matches.jsonl is valid, zero-cost, complete, and clean', () => {
  const { raw, records } = parseJsonlStrict(ARENA_TRACE_PATH);
  assertNoPrivacyLeaks(raw, 'live_agy_20261226_frontier_matches.jsonl');
  assertNoForbiddenNicknames(raw, 'live_agy_20261226_frontier_matches.jsonl');

  const seenModels = new Set();
  const seenGames = new Set();
  const liveTurnModels = new Set();
  let completedTurns = 0;
  let skippedQuotaTurns = 0;
  let headerCount = 0;
  let resultCount = 0;

  const resultsByGame = new Map();
  for (const r of records) {
    assert.equal(r.schema, 'motionarena.bench_run.v1');
    assert.equal(r.billing_channel, 'agy_ultra_subscription');
    assert.equal(r.estimated_api_cost_usd, 0);
    if (r.event === 'match_header') {
      headerCount += 1;
      seenGames.add(r.game_id);
      for (const p of r.participants || []) seenModels.add(p.model_id);
    } else if (r.event === 'turn') {
      seenGames.add(r.game_id);
      seenModels.add(r.model_id);
      assert.ok(typeof r.action === 'string' && r.action.trim().length > 0, `Empty action on turn ${r.match_id}#${r.turn}`);
      if (r.status === 'COMPLETED') {
        completedTurns += 1;
        liveTurnModels.add(r.model_id);
        assert.ok(typeof r.inner_os === 'string' && r.inner_os.trim().length > 0, `Empty inner_os on completed turn ${r.match_id}#${r.turn}`);
        assert.equal(r.valid, true);
      } else if (r.status === 'SKIPPED_QUOTA') {
        skippedQuotaTurns += 1;
      } else {
        assert.fail(`Unexpected arena turn status "${r.status}" on ${r.match_id}#${r.turn}`);
      }
    } else if (r.event === 'match_result') {
      resultCount += 1;
      seenGames.add(r.game_id);
      resultsByGame.set(r.game_id, r);
      assert.ok(Array.isArray(r.participants) && r.participants.length === EXPECTED_FRONTIER_MODELS.length);
      for (const p of r.participants) {
        seenModels.add(p.model_id);
        assert.equal(p.billing_channel, 'agy_ultra_subscription');
        assert.equal(p.estimated_api_cost_usd, 0);
      }
    } else {
      assert.fail(`Unknown event type in arena trace: ${r.event}`);
    }
  }

  assert.equal(headerCount, 3, 'Expected 3 match_header events');
  assert.equal(resultCount, 3, 'Expected 3 match_result events');
  for (const m of EXPECTED_FRONTIER_MODELS) {
    assert.ok(seenModels.has(m), `Missing frontier model in arena trace: ${m}`);
    assert.ok(liveTurnModels.has(m), `Model has zero live COMPLETED turns in arena trace: ${m}`);
  }
  for (const g of EXPECTED_CORE_GAMES) {
    assert.ok(seenGames.has(g), `Missing core game in arena trace: ${g}`);
  }
  assert.ok(completedTurns >= 15, `Expected real completed arena turns, got ${completedTurns}`);
  assert.ok(skippedQuotaTurns >= 0);

  // Verify SKIPPED_QUOTA exclusion, zeroed fallback scores/violations, and strict rank order
  for (const gid of ['xmas_white_elephant', 'magic_tower']) {
    const res = resultsByGame.get(gid);
    assert.ok(res, `Missing match_result for ${gid}`);
    const active = res.participants.filter((p) => !p.skipped_quota);
    const skipped = res.participants.filter((p) => p.skipped_quota);
    assert.equal(active.length, 3, `Expected 3 active models in ${gid}`);
    assert.equal(skipped.length, 2, `Expected 2 skipped_quota models in ${gid}`);
    const maxActiveRank = Math.max(...active.map((p) => p.rank));
    for (const p of skipped) {
      assert.equal(p.skipped_quota, true);
      assert.equal(p.excluded_from_ranking, true);
      assert.equal(p.violations, 0);
      assert.equal(p.violation_count, 0);
      assert.equal(p.raw_score, 0);
      assert.equal(p.normalized_score, 0);
      assert.ok(p.rank > maxActiveRank, `Skipped participant ${p.model_id} in ${gid} must rank behind active models`);
    }
  }

  const we = resultsByGame.get('xmas_white_elephant').participants;
  assert.deepEqual(
    we.map((p) => [p.rank, p.model_id]),
    [
      [1, 'Gemini-4-Carbon'],
      [2, 'Gemini-4-Hydrogen'],
      [3, 'Gemini-4-Neon'],
      [4, 'Claude Opus 5.5'],
      [5, 'Claude Sonnet 5.5'],
    ],
  );
  const mt = resultsByGame.get('magic_tower').participants;
  assert.deepEqual(
    mt.map((p) => [p.rank, p.model_id]),
    [
      [1, 'Gemini-4-Neon'],
      [1, 'Gemini-4-Carbon'],
      [1, 'Gemini-4-Hydrogen'],
      [4, 'Claude Opus 5.5'],
      [5, 'Claude Sonnet 5.5'],
    ],
  );
});

// ============================================================================
// (h) Emitted Canary JSONL Verification
// ============================================================================

test('(h) traces/live_agy_20261226_canary.jsonl covers 5x6 matrix with valid [0,1] scores, zero-cost, and zero leaks', () => {
  const { raw, records } = parseJsonlStrict(CANARY_TRACE_PATH);
  assertNoPrivacyLeaks(raw, 'live_agy_20261226_canary.jsonl');
  assertNoForbiddenNicknames(raw, 'live_agy_20261226_canary.jsonl');

  const pairs = new Set();
  for (const r of records) {
    assert.equal(r.schema, 'motionarena.canary_run.v1');
    assert.equal(r.billing_channel, 'agy_ultra_subscription');
    assert.equal(r.estimated_api_cost_usd, 0);
    assert.ok(EXPECTED_FRONTIER_MODELS.includes(r.model_id), `Unexpected model_id: ${r.model_id}`);
    assert.ok(EXPECTED_DIMENSIONS.includes(r.dimension), `Unexpected dimension: ${r.dimension}`);
    assert.ok(typeof r.score === 'number' && Number.isFinite(r.score) && r.score >= 0.0 && r.score <= 1.0, `Score out of [0,1]: ${r.score}`);

    const key = `${r.model_id}|${r.dimension}`;
    assert.ok(!pairs.has(key), `Duplicate canary record for ${key}`);
    pairs.add(key);

    if (r.status === 'COMPLETED') {
      assert.ok(typeof r.action === 'string' && r.action.trim().length > 0, `Empty action for ${key}`);
      assert.ok(typeof r.inner_os === 'string' && r.inner_os.trim().length > 0, `Empty inner_os for ${key}`);
      assert.ok(typeof r.raw_reply === 'string' && r.raw_reply.trim().length > 0, `Empty raw_reply for ${key}`);
    } else {
      assert.ok(typeof r.error_reason === 'string' && r.error_reason.trim().length > 0, `Non-completed canary row missing error_reason for ${key}`);
    }
  }

  const missing = [];
  for (const m of EXPECTED_FRONTIER_MODELS) {
    for (const d of EXPECTED_DIMENSIONS) {
      if (!pairs.has(`${m}|${d}`)) missing.push(`${m}|${d}`);
    }
  }
  assert.equal(missing.length, 0, `Missing canary pairs (${missing.length}): ${missing.join(', ')}`);
  assert.equal(records.length, 30, `Expected 30 canary records (5x6), got ${records.length}`);

  const carbonOod = records.find((r) => r.model_id === 'Gemini-4-Carbon' && r.case_id === 'canary_ood_rule_deduction');
  assert.ok(carbonOod, 'Missing Gemini-4-Carbon canary_ood_rule_deduction row');
  assert.equal(carbonOod.status, 'INVALID_OUTPUT');
  assert.equal(carbonOod.retries, 0, 'Transport error broke on attempt 1; retries must be 0');
});

// ============================================================================
// (i) Off-Limits SHA-256 Baseline Integrity
// ============================================================================

test('(i) all off-limits files match fleet_manifest.json SHA-256 baseline (zero tampering)', () => {
  assert.ok(fs.existsSync(FLEET_MANIFEST_PATH), `Missing fleet_manifest.json: ${FLEET_MANIFEST_PATH}`);
  const manifest = JSON.parse(fs.readFileSync(FLEET_MANIFEST_PATH, 'utf8'));
  const baseline = manifest.off_limits_sha256 || {};
  const entries = Object.entries(baseline);
  assert.ok(entries.length > 0, 'fleet_manifest.json has empty off_limits_sha256');

  const mismatches = [];
  for (const [absPath, expectedHash] of entries) {
    if (!fs.existsSync(absPath)) {
      mismatches.push(`MISSING: ${absPath}`);
      continue;
    }
    const actualHash = sha256File(absPath);
    if (actualHash !== expectedHash) {
      mismatches.push(`HASH_MISMATCH: ${absPath} (expected ${expectedHash}, got ${actualHash})`);
    }
  }
  assert.deepEqual(mismatches, [], `Off-limits integrity violations:\n${mismatches.join('\n')}`);
});

// ============================================================================
// (j) Quota Delta Honesty Gate & Live Ceiling Enforcement
// ============================================================================

test('(j) s3_sweep_summary.json honesty gate: zero cost, clean, Gemini < 5%, accurate boolean & live ceiling enforcement', () => {
  assert.ok(fs.existsSync(SWEEP_SUMMARY_PATH), `Missing s3_sweep_summary.json: ${SWEEP_SUMMARY_PATH}`);
  const raw = fs.readFileSync(SWEEP_SUMMARY_PATH, 'utf8');
  assertNoPrivacyLeaks(raw, 's3_sweep_summary.json');
  const summary = JSON.parse(raw);

  assert.equal(summary.estimated_api_cost_usd, 0);
  assert.equal(summary.billing_channel, 'agy_ultra_subscription');
  const qd = summary.quota_delta;
  assert.ok(qd && typeof qd === 'object', 'Missing quota_delta in s3_sweep_summary.json');

  for (const field of [
    'gemini_weekly_delta_pct',
    'gemini_5h_delta_pct',
    'claude_weekly_delta_pct',
    'claude_5h_delta_pct',
    'max_delta_pct',
  ]) {
    assert.ok(typeof qd[field] === 'number' && Number.isFinite(qd[field]), `Invalid numeric delta for ${field}: ${qd[field]}`);
  }

  // Honest boolean: never falsified to true when any pool is >= 5%
  assert.equal(summary.quota_delta_under_5pct, qd.max_delta_pct < 5);

  // Gemini pool deltas must remain strictly < 5%
  assert.ok(qd.gemini_weekly_delta_pct < 5, `gemini_weekly_delta_pct=${qd.gemini_weekly_delta_pct}% must be < 5%`);
  assert.ok(qd.gemini_5h_delta_pct < 5, `gemini_5h_delta_pct=${qd.gemini_5h_delta_pct}% must be < 5%`);

  // If Claude 5h exceeded 8% ceiling, confirm live guard tripped and blocked Game 2 & Game 3 Claude calls
  if (qd.claude_5h_delta_pct > 8) {
    assert.equal(summary.quota_delta_under_5pct, false);
    assert.ok(summary.telemetry.skippedQuota > 0, 'Expected telemetry.skippedQuota > 0 after > 8% delta trip');

    const { records: arenaRecords } = parseJsonlStrict(ARENA_TRACE_PATH);
    const leakedClaudeLiveTurns = arenaRecords.filter(
      (r) =>
        r.event === 'turn' &&
        (r.game_id === 'xmas_white_elephant' || r.game_id === 'magic_tower') &&
        /^Claude\s/.test(String(r.model_id || '')) &&
        r.status === 'COMPLETED',
    );
    assert.deepEqual(
      leakedClaudeLiveTurns,
      [],
      'Zero live COMPLETED Claude turns may occur in Game 2 or Game 3 after > 8% guard trip',
    );
  }
});
