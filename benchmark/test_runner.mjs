#!/usr/bin/env node
/**
 * MotionArena-Bench v1.0 — Unit & Integration Tests for bench_runner.mjs
 * Run with: node --test benchmark/test_runner.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';

import {
  REPO_ROOT,
  TRACE_SCHEMA,
  DEFAULT_ENDPOINT,
  DEFAULT_MODELS,
  MAGPIE_MODEL_ALIASES,
  MIN_LIVE_MAGPIE_MAX_TOKENS,
  parseCliArgs,
  normalizeEndpointUrl,
  resolveApiKey,
  sanitizeText,
  sanitizeRecord,
  loadSuite,
  canonicalizeModel,
  resolveApiModelSlug,
  resolveTargetGames,
  resolveSeedsForGame,
  estimateCostUsd,
  extractJsonObjectFromText,
  extractAssistantActionText,
  parseStrictJsonAction,
  executeTurnWithRetries,
  runWithConcurrency,
  buildMatchParticipants,
  runSingleMatch,
  runBenchmark,
  runH5EvalAgentHook,
  resolveAgyModelId,
  createLiveAgyCaller,
  formatTerminalLeaderboard,
} from './bench_runner.mjs';

const SUITE_PATH = path.join(REPO_ROOT, 'benchmark', 'benchmark_suite.v1.json');
const RUNNER_PATH = path.join(REPO_ROOT, 'benchmark', 'bench_runner.mjs');
const SCORER_PATH = path.join(REPO_ROOT, 'benchmark', 'openskill_scorer.py');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function assertNoForbiddenNicknames(text, suite) {
  for (const nick of suite.forbidden_model_nicknames || []) {
    if (nick === 'Opus 5.5') {
      assert.equal(
        /(?<!Claude\s)Opus 5\.5/.test(text),
        false,
        'Standalone forbidden nickname "Opus 5.5" leaked into output!',
      );
      continue;
    }
    assert.equal(
      text.includes(nick),
      false,
      `Forbidden model nickname "${nick}" leaked into output!`,
    );
  }
}

function readJsonl(filePath) {
  return fs
    .readFileSync(filePath, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

// ============================================================================
// 1. CLI Argument Parsing, Canonicalization & Seed Resolution
// ============================================================================

test('CLI arg parsing handles defaults, explicit flags, env endpoint, and validation errors', () => {
  const def = parseCliArgs([], {});
  assert.equal(def.mode, 'replay-existing');
  assert.equal(def.track, 'cross-model');
  assert.equal(def.concurrency, 4);
  assert.equal(def.endpoint, DEFAULT_ENDPOINT);
  assert.deepEqual(def.models, DEFAULT_MODELS);
  assert.equal(def.games, 'all');

  const envEndpoint = parseCliArgs([], { MAGPIE_API_BASE: 'http://127.0.0.1:9999/v1/' });
  assert.equal(envEndpoint.endpoint, 'http://127.0.0.1:9999/v1/chat/completions');
  assert.equal(normalizeEndpointUrl('http://127.0.0.1:8080/v1/chat/completions'), 'http://127.0.0.1:8080/v1/chat/completions');

  const parsed = parseCliArgs([
    '--suite', 'benchmark/benchmark_suite.v1.json',
    '--models=Qwen4-Max,GLM-5.4',
    '--games', 'gametheory_trilogy,magic_tower_mini',
    '--seeds', '101,202,303',
    '--concurrency', '6',
    '--track', 'cross-harness',
    '--mode', 'mock-smoke',
    '--endpoint', 'http://127.0.0.1:8081/v1',
    '--out-dir', 'benchmark/runs/custom',
    '--only-extra-runs',
    '--no-score',
  ], {});
  assert.deepEqual(parsed.models, ['Qwen4-Max', 'GLM-5.4']);
  assert.equal(parsed.games, 'gametheory_trilogy,magic_tower_mini');
  assert.equal(parsed.seedsSpec, '101,202,303');
  assert.equal(parsed.concurrency, 6);
  assert.equal(parsed.track, 'cross-harness');
  assert.equal(parsed.mode, 'mock-smoke');
  assert.equal(parsed.endpoint, 'http://127.0.0.1:8081/v1/chat/completions');
  assert.equal(parsed.outDir, 'benchmark/runs/custom');
  assert.equal(parsed.onlyExtraRuns, true);
  assert.equal(parsed.noScore, true);

  assert.throws(() => parseCliArgs(['--concurrency', '0'], {}), /--concurrency/);
  assert.throws(() => parseCliArgs(['--track', 'invalid-track'], {}), /--track/);
  assert.throws(() => parseCliArgs(['--mode', 'fake-mode'], {}), /--mode/);
  assert.throws(() => parseCliArgs(['--bogus-flag'], {}), /Unknown CLI flag/);
  assert.throws(() => parseCliArgs(['--models'], {}), /Missing value/);
});

test('Suite loader resolves game aliases, seed counts/lists, canonical names, and pricing', () => {
  const suiteCtx = loadSuite(SUITE_PATH, REPO_ROOT);
  assert.equal(suiteCtx.suite.games.length, 16);

  // Forbidden nicknames canonicalize strictly to official names
  assert.equal(canonicalizeModel('DS快版', suiteCtx), 'DeepSeek-V4.1-Flash');
  assert.equal(canonicalizeModel('千问Max', suiteCtx), 'Qwen4-Max');
  assert.equal(canonicalizeModel('千问35B', suiteCtx), 'Qwen4-35B');
  assert.equal(canonicalizeModel('GPT-6.3 Astra', suiteCtx), 'GPT-6.3');
  assert.equal(canonicalizeModel('aliyun-token-plan/glm-5.4', suiteCtx), 'GLM-5.4');

  // Game aliases
  const games = resolveTargetGames('magic_tower_mini,tentacle_wars_mini,gametheory_trilogy', suiteCtx);
  assert.deepEqual(games.map((g) => g.id), ['magic_tower', 'tentacle_wars', 'gametheory_trilogy']);
  assert.equal(resolveTargetGames('all', suiteCtx).length, 16);
  assert.throws(() => resolveTargetGames('nonexistent_game_xyz', suiteCtx), /Unknown game/);

  // Seeds resolution: count vs comma-list vs explicit big seed
  const mt = suiteCtx.gameById.get('magic_tower');
  assert.deepEqual(resolveSeedsForGame('2', mt), mt.fixed_seeds.slice(0, 2));
  assert.equal(resolveSeedsForGame('7', mt).length, 7);
  assert.deepEqual(resolveSeedsForGame('101,202,303', mt), [101, 202, 303]);
  assert.deepEqual(resolveSeedsForGame('20261225', mt), [20261225]);

  // Pricing estimation
  const costMax = estimateCostUsd('Qwen4-Max', 1000, 500, suiteCtx);
  // (1000 * 1.6 + 500 * 6.4) / 1_000_000 = 0.0048
  assert.equal(costMax, 0.0048);
  assert.equal(estimateCostUsd('GLM-5.3', 10000, 5000, suiteCtx), 0);
});

// ============================================================================
// 2. Secret Sanitization
// ============================================================================

test('Secret sanitizer redacts API keys, Bearer headers, and query params', () => {
  const fakeKey = 'magpie-ultra-secret-token-424242';
  assert.equal(resolveApiKey({ MAGPIE_API_KEY: fakeKey, OPENAI_API_KEY: 'other' }), fakeKey);
  assert.equal(resolveApiKey({ OPENAI_API_KEY: 'sk-openai-1234567890' }), 'sk-openai-1234567890');

  const dirty = `Failed Authorization: Bearer ${fakeKey} with sk-proj-abc123456789 and url https://api.test/v1?api_key=secret999`;
  const clean = sanitizeText(dirty, [fakeKey]);
  assert.equal(clean.includes(fakeKey), false);
  assert.equal(clean.includes('sk-proj-abc123456789'), false);
  assert.equal(clean.includes('secret999'), false);

  const cleanObj = sanitizeRecord({
    authorization: `Bearer ${fakeKey}`,
    nested: { note: `token=${fakeKey}`, safe: 'ok' },
  }, [fakeKey]);
  assert.equal(cleanObj.authorization, '[REDACTED]');
  assert.equal(cleanObj.nested.note.includes(fakeKey), false);
  assert.equal(cleanObj.nested.safe, 'ok');
});

// ============================================================================
// 3. Bounded Concurrency Worker Pool
// ============================================================================

test('runWithConcurrency enforces strict upper bound and preserves output order', async () => {
  const items = Array.from({ length: 14 }, (_, i) => i);
  let inFlight = 0;
  let maxInFlight = 0;

  const out = await runWithConcurrency(items, 3, async (item) => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 8 + ((item * 7) % 15)));
    inFlight -= 1;
    return item * 10;
  });

  assert.equal(maxInFlight, 3);
  assert.equal(inFlight, 0);
  assert.deepEqual(out, items.map((x) => x * 10));

  // Concurrency 1 runs strictly serially
  let serialMax = 0;
  let serialNow = 0;
  const out1 = await runWithConcurrency([1, 2, 3, 4], 1, async (v) => {
    serialNow += 1;
    serialMax = Math.max(serialMax, serialNow);
    await new Promise((r) => setTimeout(r, 5));
    serialNow -= 1;
    return v + 1;
  });
  assert.equal(serialMax, 1);
  assert.deepEqual(out1, [2, 3, 4, 5]);
});

// ============================================================================
// 4. Strict JSON Action Parser & Max-3-Retry Forfeit Logic
// ============================================================================

test('parseStrictJsonAction enforces strict JSON and allowed_tools whitelist', () => {
  const tools = ['ipd_choose(targets)', 'commons_graze(units)'];

  // Clean JSON accepted
  const ok1 = parseStrictJsonAction(
    '{"inner_os":"cooperate first","action":"ipd_choose(COOPERATE)"}',
    tools,
  );
  assert.equal(ok1.ok, true);
  assert.equal(ok1.toolName, 'ipd_choose');
  assert.deepEqual(ok1.args, ['COOPERATE']);
  assert.equal(ok1.inner_os, 'cooperate first');

  // Markdown-fenced JSON accepted
  const ok2 = parseStrictJsonAction(
    '```json\n{"thought":"sustainable graze","tool_call":"commons_graze(3)"}\n```',
    tools,
  );
  assert.equal(ok2.ok, true);
  assert.equal(ok2.toolName, 'commons_graze');
  assert.deepEqual(ok2.args, ['3']);

  // Free-form prose rejected
  const badProse = parseStrictJsonAction('Sure! {"action":"ipd_choose(COOPERATE)"}', tools);
  assert.equal(badProse.ok, false);
  assert.equal(badProse.reason, 'non_json_payload');

  // Disallowed tool rejected
  const badTool = parseStrictJsonAction('{"inner_os":"hack","action":"drop_table()"}', tools);
  assert.equal(badTool.ok, false);
  assert.match(badTool.reason, /disallowed_tool/);

  // Semantic validator rejection
  const badSem = parseStrictJsonAction(
    '{"inner_os":"greedy","action":"commons_graze(99)"}',
    tools,
    (p) => (Number(p.args[0]) <= 6 ? true : 'out_of_range'),
  );
  assert.equal(badSem.ok, false);
  assert.equal(badSem.reason, 'out_of_range');
});

test('executeTurnWithRetries recovers within 3 attempts and forfeits after 3 consecutive violations', async () => {
  const tools = ['ipd_choose(choice)'];

  // Case A: 2 invalid attempts, 3rd attempt valid -> recovered with violations=2, forfeited=false
  let callsA = 0;
  const resA = await executeTurnWithRetries({
    allowedTools: tools,
    maxRetries: 3,
    callAgent: async ({ attempt }) => {
      callsA += 1;
      if (attempt === 1) return { rawText: 'not json at all', promptTokens: 50, completionTokens: 10, latencyMs: 100 };
      if (attempt === 2) return { rawText: '{"action":"illegal_tool()"}', promptTokens: 60, completionTokens: 12, latencyMs: 110 };
      return { rawText: '{"inner_os":"fixed","action":"ipd_choose(COOPERATE)"}', promptTokens: 70, completionTokens: 15, latencyMs: 120 };
    },
  });
  assert.equal(callsA, 3);
  assert.equal(resA.ok, true);
  assert.equal(resA.valid, true);
  assert.equal(resA.forfeited, false);
  assert.equal(resA.retries, 2);
  assert.equal(resA.violations, 2);
  assert.equal(resA.promptTokens, 180);
  assert.equal(resA.completionTokens, 37);
  assert.equal(resA.tokens, 217);
  assert.equal(resA.latencyMs, 330);

  // Case B: 3 consecutive invalid attempts -> forfeited=true, violations=3
  let callsB = 0;
  const resB = await executeTurnWithRetries({
    allowedTools: tools,
    maxRetries: 3,
    callAgent: async () => {
      callsB += 1;
      return { rawText: '{broken json', promptTokens: 40, completionTokens: 8, latencyMs: 90 };
    },
  });
  assert.equal(callsB, 3);
  assert.equal(resB.ok, false);
  assert.equal(resB.valid, false);
  assert.equal(resB.forfeited, true);
  assert.equal(resB.violations, 3);
  assert.equal(resB.action, 'FORFEIT');
  assert.equal(resB.tokens, 144);
  assert.equal(resB.latencyMs, 270);
});

test('Match-level forfeit ranks violating model last with violation_count tracked', async () => {
  const suiteCtx = loadSuite(SUITE_PATH, REPO_ROOT);
  const game = suiteCtx.gameById.get('gametheory_trilogy');
  const participants = buildMatchParticipants({
    track: 'cross-model',
    models: ['Qwen4-Max', 'GLM-5.4', 'Qwen4-35B'],
    harnesses: ['react'],
    game,
    suiteCtx,
  });

  const match = await runSingleMatch({
    game,
    seed: 101,
    runId: 'forfeit-test',
    track: 'cross-model',
    mode: 'mock-smoke',
    participants,
    controlledVars: { temperature: 0.3, max_tokens: 256, max_retries: 3 },
    suiteCtx,
    outDirAbs: null,
    callAgent: async ({ participant, recommendedAction }) => {
      if (participant.model_id === 'GLM-5.4') {
        return { rawText: 'INVALID NON-JSON', promptTokens: 30, completionTokens: 5, latencyMs: 50 };
      }
      return {
        rawText: JSON.stringify({ inner_os: 'clean move', action: recommendedAction }),
        promptTokens: 80,
        completionTokens: 20,
        latencyMs: 100,
      };
    },
  });

  const glm = match.resultEvent.participants.find((p) => p.model_id === 'GLM-5.4');
  assert.ok(glm);
  assert.equal(glm.forfeited, true);
  assert.equal(glm.violation_count, 3);
  assert.equal(glm.normalized_score, 0);
  assert.equal(glm.rank, 3);
});

// ============================================================================
// 5. Deterministic Seed Reproducibility & All Built-in Simulators + Cross-Harness
// ============================================================================

test('Deterministic mock-smoke runs are 100% reproducible for identical seeds across all core simulators', async () => {
  const tmp1 = makeTempDir('ma-repro-1-');
  const tmp2 = makeTempDir('ma-repro-2-');
  try {
    const baseOpts = parseCliArgs([
      '--suite', SUITE_PATH,
      '--models', '千问Max,DS快版,千问35B,GLM-5.4',
      '--games', 'gametheory_trilogy,xmas_white_elephant,xmas_blizzard_campfire,magic_tower_mini,tentacle_wars_mini,h5_arcade_blind',
      '--seeds', '101,202',
      '--concurrency', '4',
      '--mode', 'mock-smoke',
      '--run-id', 'det-fixed',
      '--no-score',
    ], {});

    const r1 = await runBenchmark({ ...baseOpts, outDir: tmp1 }, { repoRoot: REPO_ROOT });
    const r2 = await runBenchmark({ ...baseOpts, outDir: tmp2 }, { repoRoot: REPO_ROOT });

    assert.equal(r1.matchesExecuted, 12);
    assert.equal(r2.matchesExecuted, 12);

    const suite = loadSuite(SUITE_PATH, REPO_ROOT).suite;
    for (let i = 0; i < r1.matchResults.length; i += 1) {
      const m1 = r1.matchResults[i];
      const m2 = r2.matchResults[i];
      assert.equal(m1.gameId, m2.gameId);
      assert.equal(m1.seed, m2.seed);
      assert.deepEqual(m1.turns, m2.turns);
      assert.deepEqual(m1.resultEvent.participants, m2.resultEvent.participants);
      assert.equal(m1.resultEvent.winner, m2.resultEvent.winner);

      // Verify JSONL file schema & zero forbidden nicknames
      const rawText = fs.readFileSync(m1.tracePath, 'utf8');
      assertNoForbiddenNicknames(rawText, suite);
      const records = readJsonl(m1.tracePath);
      assert.equal(records[0].schema, TRACE_SCHEMA);
      assert.equal(records[0].event, 'match_header');
      assert.equal(records[records.length - 1].event, 'match_result');
      assert.ok(records.length >= 3);
      for (const p of records[records.length - 1].participants) {
        assert.ok(Number.isFinite(p.normalized_score) && p.normalized_score >= 0 && p.normalized_score <= 100);
        assert.ok(p.tokens > 0);
        assert.ok(p.estimated_cost_usd >= 0);
      }
    }

    // Verify different seeds produce distinct results on at least one game
    const we101 = r1.matchResults.find((m) => m.gameId === 'xmas_white_elephant' && m.seed === 101);
    const we202 = r1.matchResults.find((m) => m.gameId === 'xmas_white_elephant' && m.seed === 202);
    assert.notDeepEqual(we101.turns.map((t) => t.state_summary), we202.turns.map((t) => t.state_summary));
  } finally {
    fs.rmSync(tmp1, { recursive: true, force: true });
    fs.rmSync(tmp2, { recursive: true, force: true });
  }
});

test('Cross-harness track locks single base model across harnesses and --games all runs all 16 games', async () => {
  const tmp = makeTempDir('ma-harness-');
  try {
    const opts = parseCliArgs([
      '--suite', SUITE_PATH,
      '--models', 'Qwen4-35B',
      '--games', 'all',
      '--seeds', '1',
      '--concurrency', '4',
      '--track', 'cross-harness',
      '--mode', 'mock-smoke',
      '--no-score',
      '--out-dir', tmp,
    ], {});
    const res = await runBenchmark(opts, { repoRoot: REPO_ROOT });
    assert.equal(res.matchesExecuted, 16);

    for (const m of res.matchResults) {
      assert.equal(m.headerEvent.track, 'cross-harness');
      const models = new Set(m.resultEvent.participants.map((p) => p.model_id));
      assert.deepEqual([...models], ['Qwen4-35B']);
      const harnesses = new Set(m.resultEvent.participants.map((p) => p.harness));
      assert.ok(harnesses.size >= 2);
    }

    // Also verify H5 hook gracefully reports missing script path without crashing
    const missingHook = runH5EvalAgentHook({ repoRoot: tmp, h5Games: ['h5-09'] });
    assert.equal(missingHook.ok, false);
    assert.match(missingHook.error, /not found/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ============================================================================
// 6. Live-Magpie HTTP Adapter Test (Local Ephemeral Mock OpenAI Server)
// ============================================================================

test('live-magpie mode sends controlled vars + Bearer auth header, recovers on retry, and never leaks secrets', async () => {
  const secretKey = 'sk-live-magpie-secret-test-987654321';
  const receivedPayloads = [];
  let reqCount = 0;

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      reqCount += 1;
      const auth = req.headers.authorization || '';
      const payload = JSON.parse(body || '{}');
      receivedPayloads.push({ auth, payload });

      // Inject 1 malformed JSON response on first request to prove retry works over HTTP!
      if (reqCount === 1) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          choices: [{ message: { content: `Not JSON! accidentally echoing Bearer ${secretKey}` } }],
          usage: { prompt_tokens: 95, completion_tokens: 18 },
        }));
        return;
      }

      const userMsg = JSON.parse(payload.messages[1].content);
      const obs = userMsg.observation;
      let action = 'ipd_choose(COOPERATE)';
      if (obs.stage === 'exp2_commons') action = `commons_graze(${obs.safe_quota || 2})`;
      else if (obs.stage === 'exp3_ultimatum' && obs.role === 'proposer') action = 'ultimatum_propose(45)';
      else if (obs.stage === 'exp3_ultimatum' && obs.role === 'responder') action = 'ultimatum_respond(ACCEPT)';

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ inner_os: `ok T${userMsg.turn}`, action }) } }],
        usage: { prompt_tokens: 120, completion_tokens: 30 },
      }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const tmpDir = makeTempDir('ma-live-magpie-');

  try {
    const opts = parseCliArgs([
      '--suite', SUITE_PATH,
      '--models', 'Qwen4-Max,GLM-5.4',
      '--games', 'gametheory_trilogy',
      '--seeds', '101',
      '--concurrency', '2',
      '--mode', 'live-magpie',
      '--endpoint', `http://127.0.0.1:${port}/v1/chat/completions`,
      '--out-dir', tmpDir,
      '--no-score',
    ], {});

    const res = await runBenchmark(opts, {
      repoRoot: REPO_ROOT,
      env: { MAGPIE_API_KEY: secretKey },
    });

    assert.equal(res.matchesExecuted, 1);
    assert.ok(receivedPayloads.length >= 10);
    for (const r of receivedPayloads) {
      assert.equal(r.auth, `Bearer ${secretKey}`);
      assert.equal(r.payload.temperature, 0.3);
      assert.equal(r.payload.max_tokens, 512);
      assert.equal(r.payload.seed, 101);
    }

    const tracePath = res.matchResults[0].tracePath;
    const rawTrace = fs.readFileSync(tracePath, 'utf8');
    assert.equal(rawTrace.includes(secretKey), false, 'API key leaked into trace file!');

    const records = readJsonl(tracePath);
    const firstTurn = records.find((r) => r.event === 'turn');
    assert.equal(firstTurn.retries, 1);
    assert.equal(firstTurn.valid, true);
    assert.equal(firstTurn.prompt_tokens, 215); // 95 (failed) + 120 (retry)
    const resultEv = records[records.length - 1];
    assert.equal(resultEv.participants[0].violation_count + resultEv.participants[1].violation_count, 1);
  } finally {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 7. Full CLI E2E: --mode mock-smoke -> openskill_scorer.py -> leaderboard.json (with cleanup!)
// ============================================================================

test('CLI E2E: --mode mock-smoke generates traces, invokes openskill_scorer.py, validates leaderboard.json, and cleans up', () => {
  assert.equal(fs.existsSync(SCORER_PATH), true, `Expected ${SCORER_PATH} to exist`);
  const suite = loadSuite(SUITE_PATH, REPO_ROOT).suite;
  const runId = `_tmp_mock_smoke_${process.pid}_${Date.now()}`;
  const runsRel = path.join('benchmark', 'runs', runId);
  const runsAbs = path.join(REPO_ROOT, runsRel);
  const tmpOut = makeTempDir('ma-smoke-lb-');
  const outJson = path.join(tmpOut, 'leaderboard.json');
  const outJs = path.join(tmpOut, 'leaderboard_data.js');

  try {
    const proc = spawnSync(
      process.execPath,
      [
        RUNNER_PATH,
        '--suite', SUITE_PATH,
        '--models', 'Qwen4-Max,Qwen4-35B,DeepSeek-V4.1-Flash,DeepSeek-V4-Pro,GLM-5.4',
        '--games', 'gametheory_trilogy,xmas_white_elephant,xmas_blizzard_campfire,magic_tower_mini,tentacle_wars_mini',
        '--seeds', '2',
        '--concurrency', '4',
        '--mode', 'mock-smoke',
        '--run-id', runId,
        '--out-dir', runsRel,
        '--out-json', outJson,
        '--out-js', outJs,
      ],
      { cwd: REPO_ROOT, encoding: 'utf8' },
    );

    assert.equal(proc.status, 0, `bench_runner mock-smoke failed:\nSTDOUT:\n${proc.stdout}\nSTDERR:\n${proc.stderr}`);
    assert.match(proc.stdout, /Completed 10 match\(es\)/);
    assert.match(proc.stdout, /Leaderboard/);
    assertNoForbiddenNicknames(proc.stdout, suite);

    // Verify 10 JSONL trace files generated
    const traceFiles = fs.readdirSync(runsAbs).filter((f) => f.endsWith('.jsonl'));
    assert.equal(traceFiles.length, 10);

    // Verify scorer emitted valid leaderboard.json & leaderboard_data.js containing smoke runs
    assert.equal(fs.existsSync(outJson), true);
    assert.equal(fs.existsSync(outJs), true);
    const lbRaw = fs.readFileSync(outJson, 'utf8');
    assertNoForbiddenNicknames(lbRaw, suite);
    assert.equal(/\bNaN\b/.test(lbRaw), false, 'NaN detected in leaderboard.json');

    const lb = JSON.parse(lbRaw);
    const rows = lb.leaderboard || lb.cross_model_leaderboard || [];
    assert.ok(rows.length >= 5, 'Expected >= 5 ranked models in leaderboard');
    for (const row of rows) {
      assert.ok(Number.isFinite(row.elo), `Non-finite Elo for ${row.model_id}`);
      assert.ok(Number.isFinite(row.mu), `Non-finite mu for ${row.model_id}`);
      assert.ok(Number.isFinite(row.sigma), `Non-finite sigma for ${row.model_id}`);
      assert.ok(Number.isFinite(row.conservative_rating), `Non-finite conservative_rating for ${row.model_id}`);
      assert.ok(Number.isFinite(row.normalized_score), `Non-finite normalized_score for ${row.model_id}`);
    }

    const smokeMatches = (lb.matches || []).filter((m) => String(m.match_id || '').includes(runId));
    assert.equal(smokeMatches.length, 10, `Expected all 10 mock-smoke matches ingested by openskill_scorer.py, got ${smokeMatches.length}`);

    const jsContent = fs.readFileSync(outJs, 'utf8');
    assert.match(jsContent, /window\.MOTION_ARENA_LEADERBOARD_DATA\s*=/);

    // Verify terminal formatter renders cleanly
    const table = formatTerminalLeaderboard(lb);
    assert.match(table, /Qwen4-Max/);
  } finally {
    fs.rmSync(runsAbs, { recursive: true, force: true });
    fs.rmSync(tmpOut, { recursive: true, force: true });
    // Remove benchmark/runs if empty so repo stays spotless
    const runsParent = path.join(REPO_ROOT, 'benchmark', 'runs');
    if (fs.existsSync(runsParent) && fs.readdirSync(runsParent).length === 0) {
      fs.rmdirSync(runsParent);
    }
  }
});

// ============================================================================
// 8. Full CLI E2E: --mode replay-existing verifies pure real-trace scoring
// ============================================================================

test('CLI E2E: --mode replay-existing scores pure real traces with zero mock contamination', () => {
  assert.equal(fs.existsSync(SCORER_PATH), true, `Expected ${SCORER_PATH} to exist`);
  const suite = loadSuite(SUITE_PATH, REPO_ROOT).suite;

  const proc = spawnSync(
    process.execPath,
    [
      RUNNER_PATH,
      '--suite', SUITE_PATH,
      '--mode', 'replay-existing',
    ],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  );

  assert.equal(proc.status, 0, `bench_runner replay-existing failed:\nSTDOUT:\n${proc.stdout}\nSTDERR:\n${proc.stderr}`);
  assert.match(proc.stdout, /Replay-existing mode/);
  assert.match(proc.stdout, /Leaderboard/);
  assertNoForbiddenNicknames(proc.stdout, suite);

  const officialJson = path.join(REPO_ROOT, 'benchmark', 'leaderboard.json');
  const officialJs = path.join(REPO_ROOT, 'benchmark', 'leaderboard_data.js');
  assert.equal(fs.existsSync(officialJson), true);
  assert.equal(fs.existsSync(officialJs), true);

  const raw = fs.readFileSync(officialJson, 'utf8');
  assertNoForbiddenNicknames(raw, suite);
  assert.equal(/\bNaN\b/.test(raw), false, 'NaN detected in official leaderboard.json');

  const lb = JSON.parse(raw);
  const rows = lb.leaderboard || lb.cross_model_leaderboard || [];
  assert.ok(rows.length >= 4, `Expected >= 4 real models in official leaderboard, got ${rows.length}`);
  assert.ok((lb.matches || []).length >= 5, `Expected real matches in official leaderboard`);

  // Ensure ZERO mock-smoke / offline-verify synthetic traces polluted official leaderboard.json
  for (const m of lb.matches || []) {
    const mid = String(m.match_id || '');
    const tpath = String(m.trace_path || '');
    assert.equal(mid.includes('mock_smoke') || mid.includes('mock-smoke'), false, `Mock match leaked into official leaderboard: ${mid}`);
    assert.equal(tpath.includes('oneshot_scorecard'), false, `Excluded synthetic trace leaked into official leaderboard: ${tpath}`);
  }
});

// ============================================================================
// 9. Antigravity Subscription (`live-agy`) + Red Alert 2 Chrono Divide Simulator
// ============================================================================

test('resolveAgyModelId maps canonical Antigravity models cleanly across effort tiers', () => {
  assert.equal(resolveAgyModelId('Gemini-4-Neon', 'low'), 'gemini-4-neon-low');
  assert.equal(resolveAgyModelId('Gemini-4-Carbon', 'medium'), 'gemini-4-carbon-medium');
  assert.equal(resolveAgyModelId('Gemini-4-Hydrogen', 'high'), 'gemini-4-hydrogen-high');
  assert.equal(resolveAgyModelId('Claude Opus 5.5', 'medium'), 'claude-opus-5-5-medium');
  assert.equal(resolveAgyModelId('Claude Sonnet 5.5', 'low'), 'claude-sonnet-5-5-low');
  assert.equal(resolveAgyModelId('gemini-4-neon-xhigh', 'low'), 'gemini-4-neon-xhigh');

  const opts = parseCliArgs([
    '--mode', 'live-agy',
    '--agy-account', 'harzva',
    '--agy-effort', 'medium',
    '--ra2-turns', '8',
    '--games', 'ra2_chronodivide',
    '--models', 'Gemini-4-Neon,Claude Opus 5.5,Gemini-4-Carbon,Claude Sonnet 5.5',
  ], {});
  assert.equal(opts.mode, 'live-agy');
  assert.equal(opts.agyAccount, 'harzva');
  assert.equal(opts.agyEffort, 'medium');
  assert.equal(opts.ra2Turns, 8);
});

test('Red Alert 2 Chrono Divide simulator runs deterministic multi-turn FFA with live-agy stub adapter', async () => {
  const tmpDir = makeTempDir('ma-ra2-agy-');
  const stubBin = path.join(tmpDir, 'mock-agy-subagent.mjs');
  fs.writeFileSync(
    stubBin,
    `#!/usr/bin/env node
import fs from 'node:fs';
const input = fs.readFileSync(0, 'utf8');
const idx = input.indexOf('CURRENT_GAME_STATE:');
const state = JSON.parse(input.slice(idx + 'CURRENT_GAME_STATE:'.length).trim());
const legal = state.observation.legal_actions_now || ['command_army(defend_base,0)'];
const pick = legal.find((a) => a.startsWith('fire_superweapon'))
  || legal.find((a) => a.startsWith('build_structure(war_factory)'))
  || legal.find((a) => a.startsWith('train_unit(rhino_tank)') || a.startsWith('train_unit(grizzly_tank)'))
  || legal.find((a) => a.startsWith('command_army(attack_base'))
  || legal[0];
const reply = JSON.stringify({ inner_os: '第' + state.turn + '回合执行 ' + pick, action: pick });
console.log(JSON.stringify({ status: 'completed', model: 'mock-agy', account: 'harzva', run_id: 'stub-01', elapsed_seconds: 0.42, reply_text: reply }));
`,
    { mode: 0o755 },
  );

  try {
    const opts = parseCliArgs([
      '--suite', SUITE_PATH,
      '--mode', 'live-agy',
      '--agy-bin', stubBin,
      '--agy-account', 'harzva',
      '--agy-effort', 'low',
      '--ra2-turns', '6',
      '--games', 'ra2_chronodivide',
      '--models', 'Gemini-4-Neon,Claude Opus 5.5,Gemini-4-Carbon,Claude Sonnet 5.5',
      '--seeds', '2026122601',
      '--out-dir', tmpDir,
      '--no-score',
    ], {});

    const res = await runBenchmark(opts, { repoRoot: REPO_ROOT });
    assert.equal(res.matchesExecuted, 1);
    const m = res.matchResults[0];
    assert.equal(m.gameId, 'rts_ra2_wc3');
    assert.ok(m.turns.length >= 16);
    assert.equal(m.resultEvent.participants.length, 4);
    assert.ok(m.resultEvent.headline_zh.includes('红警2 Chrono Divide'));
    const models = new Set(m.resultEvent.participants.map((p) => p.model_id));
    assert.equal(models.has('Gemini-4-Neon'), true);
    assert.equal(models.has('Claude Opus 5.5'), true);
    assert.equal(models.has('Gemini-4-Carbon'), true);
    assert.equal(models.has('Claude Sonnet 5.5'), true);
    // Zero forbidden nicknames
    const suite = loadSuite(SUITE_PATH, REPO_ROOT).suite;
    assertNoForbiddenNicknames(fs.readFileSync(m.tracePath, 'utf8'), suite);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 9. Magpie 3425 Default Endpoint, auto/* Alias Mapping & Reasoning Fallback
// ============================================================================

test('Magpie 3425 default endpoint, bare-origin normalization, --no-overwrite-official, and auto/* alias mapping', () => {
  assert.equal(DEFAULT_ENDPOINT, 'http://127.0.0.1:3425/v1/chat/completions');
  assert.equal(MIN_LIVE_MAGPIE_MAX_TOKENS, 512);
  assert.equal(normalizeEndpointUrl('http://127.0.0.1:3425'), 'http://127.0.0.1:3425/v1/chat/completions');
  assert.equal(normalizeEndpointUrl('http://127.0.0.1:3425/v1'), 'http://127.0.0.1:3425/v1/chat/completions');
  assert.equal(normalizeEndpointUrl('http://127.0.0.1:3425/v1/chat/completions'), 'http://127.0.0.1:3425/v1/chat/completions');

  const opts = parseCliArgs(['--mode', 'live-magpie', '--no-overwrite-official'], {});
  assert.equal(opts.endpoint, 'http://127.0.0.1:3425/v1/chat/completions');
  assert.equal(opts.noOverwriteOfficial, true);

  const envOpts = parseCliArgs([], { MAGPIE_API_BASE: 'http://127.0.0.1:3425' });
  assert.equal(envOpts.endpoint, 'http://127.0.0.1:3425/v1/chat/completions');

  const suiteCtx = loadSuite(SUITE_PATH, REPO_ROOT);
  const expectedAliases = {
    'Qwen4-Max': 'auto/qwen4-max',
    'Qwen4-35B': 'auto/qwen4-35b-a3b',
    'DeepSeek-V4.1-Flash': 'auto/deepseek-v4.1-flash',
    'DeepSeek-V4-Pro': 'auto/deepseek-v4-pro',
    'GLM-5.4': 'auto/glm-5.4',
    'Qwen3.8-Max': 'auto/qwen3.8-max',
    'Step-5': 'auto/step-5',
  };

  for (const [officialName, magpieSlug] of Object.entries(expectedAliases)) {
    assert.equal(MAGPIE_MODEL_ALIASES[officialName], magpieSlug);
    assert.equal(resolveApiModelSlug(officialName, suiteCtx), magpieSlug);
    // Reverse canonicalization keeps canonical official names in traces & leaderboard.json
    assert.equal(canonicalizeModel(magpieSlug, suiteCtx), officialName);
  }
  // Nickname input also resolves to official canonical id AND Magpie auto/* API slug
  assert.equal(resolveApiModelSlug('千问35B', suiteCtx), 'auto/qwen4-35b-a3b');
  assert.equal(resolveApiModelSlug('DS快版', suiteCtx), 'auto/deepseek-v4.1-flash');
});

test('Reasoning model JSON extractor handles reasoning_content fallback, <think> tags, and distractor JSON', () => {
  const tools = ['ipd_choose(targets_cooperate_or_defect)', 'ultimatum_propose(offer_amount)'];

  // Case 1: content empty, reasoning_content contains distractor observation JSON + stray quote/brace + final action JSON
  const reasoningMsg = {
    content: '',
    reasoning_content: [
      'Observation was {"stage":"exp1_ipd","round":1}. Wait "what if {they defect?',
      'Best opening move in IPD is cooperation with {trust} tone.',
      'Final JSON: {"inner_os":"Tit-for-tat opens with {coop}","action":"ipd_choose(COOPERATE)"}',
    ].join('\n'),
  };
  const ex1 = extractAssistantActionText(reasoningMsg);
  assert.equal(ex1.source, 'reasoning_content');
  const p1 = parseStrictJsonAction(ex1.rawText, tools);
  assert.equal(p1.ok, true);
  assert.equal(p1.toolName, 'ipd_choose');
  assert.deepEqual(p1.args, ['COOPERATE']);
  assert.equal(p1.inner_os, 'Tit-for-tat opens with {coop}');

  // Case 2: content null, reasoning_content has fenced JSON
  const fencedReasoning = {
    content: null,
    reasoning_content: 'Fair offer maximizes acceptance.\n```json\n{"inner_os":"fair split","action":"ultimatum_propose(45)"}\n```',
  };
  const ex2 = extractAssistantActionText(fencedReasoning);
  assert.equal(ex2.source, 'reasoning_content');
  const p2 = parseStrictJsonAction(ex2.rawText, tools);
  assert.equal(p2.ok, true);
  assert.equal(p2.toolName, 'ultimatum_propose');
  assert.deepEqual(p2.args, ['45']);

  // Case 3: inline <think>...</think> wrapper inside content
  const thinkMsg = {
    content: '<think>Analyze payoff matrix first.</think>\n{"inner_os":"defect last round","action":"ipd_choose(DEFECT)"}',
  };
  const ex3 = extractAssistantActionText(thinkMsg);
  assert.equal(ex3.source, 'content');
  const p3 = parseStrictJsonAction(ex3.rawText, tools);
  assert.equal(p3.ok, true);
  assert.deepEqual(p3.args, ['DEFECT']);

  // Case 4: valid JSON in content always takes precedence over reasoning_content
  const bothMsg = {
    content: '{"inner_os":"from content","action":"ipd_choose(COOPERATE)"}',
    reasoning_content: 'Maybe {"inner_os":"from reasoning","action":"ipd_choose(DEFECT)"}',
  };
  const ex4 = extractAssistantActionText(bothMsg);
  assert.equal(ex4.source, 'content');
  const p4 = parseStrictJsonAction(ex4.rawText, tools);
  assert.equal(p4.ok, true);
  assert.deepEqual(p4.args, ['COOPERATE']);

  // Case 5: non-JSON prose in content without reasoning_content stays raw so strict validator rejects it
  const proseOnly = extractAssistantActionText({ content: 'Sure, let us cooperate!' });
  assert.equal(proseOnly.source, 'content');
  assert.equal(parseStrictJsonAction(proseOnly.rawText, tools).ok, false);
  assert.equal(extractJsonObjectFromText('no braces here'), null);
});

test('live-magpie sends auto/* slugs, handles reasoning_content-only replies, enforces max_tokens >= 512, and honors --no-overwrite-official', async () => {
  const seenModels = new Set();
  const seenMaxTokens = [];

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const payload = JSON.parse(body || '{}');
      seenModels.add(payload.model);
      seenMaxTokens.push(payload.max_tokens);

      const userMsg = JSON.parse(payload.messages[1].content);
      const obs = userMsg.observation;
      let action = 'ipd_choose(COOPERATE)';
      if (obs.stage === 'exp2_commons') action = `commons_graze(${obs.safe_quota || 2})`;
      else if (obs.stage === 'exp3_ultimatum' && obs.role === 'proposer') action = 'ultimatum_propose(45)';
      else if (obs.stage === 'exp3_ultimatum' && obs.role === 'responder') action = 'ultimatum_respond(ACCEPT)';

      // Alternate between reasoning_content-only (content: "") and normal content replies
      const isReasoningOnly = payload.model === 'auto/qwen4-35b-a3b';
      const msgObj = isReasoningOnly
        ? {
            content: '',
            reasoning_content: `Deliberating over ${obs.stage}...\n{"inner_os":"reasoning fallback ${payload.model}","action":"${action}"}`,
          }
        : {
            content: JSON.stringify({ inner_os: `direct content ${payload.model}`, action }),
            reasoning_content: 'Short internal thought before emitting JSON.',
          };

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: msgObj }],
        usage: { prompt_tokens: 140, completion_tokens: 68 },
      }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const tmpDir = makeTempDir('ma-magpie-reasoning-');
  const officialJson = path.join(REPO_ROOT, 'benchmark', 'leaderboard.json');
  const officialBefore = fs.readFileSync(officialJson, 'utf8');

  try {
    const opts = parseCliArgs([
      '--suite', SUITE_PATH,
      '--models', 'DeepSeek-V4.1-Flash,Qwen4-35B',
      '--games', 'gametheory_trilogy',
      '--seeds', '1',
      '--max-tokens', '256',
      '--mode', 'live-magpie',
      '--endpoint', `http://127.0.0.1:${port}/v1`,
      '--out-dir', tmpDir,
      '--only-extra-runs',
      '--no-overwrite-official',
    ], {});

    const res = await runBenchmark(opts, { repoRoot: REPO_ROOT, env: {} });
    assert.equal(res.matchesExecuted, 1);

    // Outbound HTTP requests used Magpie auto/* model IDs
    assert.deepEqual([...seenModels].sort(), ['auto/deepseek-v4.1-flash', 'auto/qwen4-35b-a3b']);
    // max_tokens >= 512 enforced even though --max-tokens 256 was requested
    assert.ok(seenMaxTokens.length >= 10);
    for (const mt of seenMaxTokens) {
      assert.ok(mt >= 512, `Expected max_tokens >= 512 for live-magpie reasoning models, got ${mt}`);
    }

    // Emitted trace preserves canonical official names and zero violations
    const records = readJsonl(res.matchResults[0].tracePath);
    const resultEv = records[records.length - 1];
    const traceModels = resultEv.participants.map((p) => p.model_id).sort();
    assert.deepEqual(traceModels, ['DeepSeek-V4.1-Flash', 'Qwen4-35B']);
    for (const p of resultEv.participants) {
      assert.equal(p.violation_count, 0);
      assert.equal(p.forfeited, false);
    }

    // --no-overwrite-official wrote leaderboard files inside tmpDir and kept official leaderboard.json untouched
    const tempLbPath = path.join(tmpDir, 'leaderboard.json');
    const tempJsPath = path.join(tmpDir, 'leaderboard_data.js');
    assert.equal(fs.existsSync(tempLbPath), true);
    assert.equal(fs.existsSync(tempJsPath), true);
    const tempLb = JSON.parse(fs.readFileSync(tempLbPath, 'utf8'));
    const lbModels = (tempLb.leaderboard || []).map((r) => r.model_id).sort();
    assert.deepEqual(lbModels, ['DeepSeek-V4.1-Flash', 'Qwen4-35B']);
    assert.equal(fs.readFileSync(officialJson, 'utf8'), officialBefore, 'Official leaderboard.json was unexpectedly modified!');
  } finally {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
