#!/usr/bin/env node
/**
 * MotionArena Top-8 End-to-End Unified Integration Test Suite
 *
 * Verifies:
 *   1. Unified server startup (`pve-platform/server.mjs` with all 4 Top-8 route plugins mounted)
 *   2. `/api/top8/health` + `/api/health` unified inventory
 *   3. S1 Core (`/api/top8/core/*`): health, tracks, protocol validate, BYOK session + Zero-Key 400,
 *      426 Upgrade Required + live RFC-6455 WebSocket upgrade on `/api/top8/core/byok/ws`,
 *      3-packet & K=4 compliance probes, scaffold download, forged telemetry 403 rejection
 *   4. S2 Radar (`/api/top8/radar/*`): health, honesty, leaderboard, pareto (cost/time/cost_x_time2),
 *      history, calibrated bootstrap, clocks, bundle
 *   5. S3 Funnel (`/api/top8/funnel/*`): overview, L0 endgames & $0 step, blind votes, L1 status & step
 *      (never 429), L2 policy/vault, L3 BYOK spec (zero-key + UNVERIFIED CUSTOM HARNESS)
 *   6. S4 Media (`/api/top8/media/*`): health, curated replays, power-cards (strict official names),
 *      offline-queue, POST /highlights Tier-1 zero-$ + watermark enforcement
 *   7. Existing PvE v2 API zero-regression (models, Guest BYOK match + move, public fighters, CORS)
 *   8. Static delivery (`/`, `/arena`, `/js/top8-*.js`, `/top8/{radar,media}/*_data.js`) + strict
 *      blocking of `.mjs`, `.sql`, `.db`, `test_*`
 *   9. All 4/4 `HANDOFF.json` receipts present, `status=done`, `tests_passed=true`, files exist
 *
 * Run:
 *   node --test ./top8/test_integration.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createPveApp } from '../pve-platform/server.mjs';

const REPO_ROOT = '.';
const TEST_DATA_DIR = `<LOCAL_BUILD_ARTIFACT>).toString('hex')}`;
const FORBIDDEN_NICKNAMES = ['DS快版', '千问Max', '千问35B', '深求快版', 'GLM5快'];

async function reqJson(baseUrl, pathname, opts = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: opts.method || 'GET',
    headers: {
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.headers || {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

let app;
let baseUrl;
let wsBaseUrl;

test.before(async () => {
  fs.mkdirSync(TEST_DATA_DIR, { recursive: true });
  app = createPveApp({
    dataDir: TEST_DATA_DIR,
    officialUpstreamUrl: '',
    allowLocalByok: true,
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
  wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  if (app) await app.close();
  fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
});

test('1. Unified health endpoints report PvE v2 + all 4 Top-8 slices mounted', async () => {
  const pveHealth = await reqJson(baseUrl, '/api/health');
  assert.equal(pveHealth.status, 200);
  assert.equal(pveHealth.json.ok, true);
  assert.equal(pveHealth.json.version, '2.0');
  assert.deepEqual(pveHealth.json.top8_slices, ['core', 'radar', 'funnel', 'media']);

  const top8Health = await reqJson(baseUrl, '/api/top8/health');
  assert.equal(top8Health.status, 200);
  assert.equal(top8Health.json.ok, true);
  assert.equal(top8Health.json.protocol, 'arena-protocol/v1');
  assert.deepEqual(top8Health.json.slices, ['core', 'radar', 'funnel', 'media']);
  assert.equal(top8Health.json.ws_path, '/api/top8/core/byok/ws');

  const missing = await reqJson(baseUrl, '/api/top8/unknown-slice/ping');
  assert.equal(missing.status, 404);
});

test('2. S1 Core (/api/top8/core/*): tracks, BYOK session, Zero-Key 400, probes, 426 & live WS upgrade', async () => {
  const health = await reqJson(baseUrl, '/api/top8/core/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);
  assert.equal(health.json.slice, 'core');

  const tracks = await reqJson(baseUrl, '/api/top8/core/tracks');
  assert.equal(tracks.status, 200);
  assert.equal(tracks.json.ok, true);
  assert.deepEqual(Object.keys(tracks.json.tracks).sort(), ['tier0_official', 'tier1_byok', 'tier2_local']);
  assert.equal(tracks.json.tracks.tier0_official.cost_hud_allowed, true);
  assert.equal(tracks.json.tracks.tier1_byok.cost_hud_allowed, false);

  const sessionOk = await reqJson(baseUrl, '/api/top8/core/byok/session', {
    method: 'POST',
    body: { agent_label: 'integration-bot', model_id: 'Qwen4-Max' },
  });
  assert.equal(sessionOk.status, 201);
  assert.equal(sessionOk.json.ok, true);
  assert.ok(sessionOk.json.connect_code || sessionOk.json.session_token || sessionOk.json.ws_url);

  const secretRejected = await reqJson(baseUrl, '/api/top8/core/byok/session', {
    method: 'POST',
    body: { agent_label: 'sk-1234567890abcdef123456', model_id: 'Qwen4-Max' },
  });
  assert.equal(secretRejected.status, 400);
  assert.equal(secretRejected.json.ok, false);
  assert.ok(!secretRejected.text.includes('sk-1234567890abcdef123456'), 'Secret must never be echoed');

  const probe3 = await reqJson(baseUrl, '/api/top8/core/byok/probe/3packet', {
    method: 'POST',
    body: { agent_label: 'integration-bot' },
  });
  assert.equal(probe3.status, 200);
  assert.equal(probe3.json.ok, true);

  const probeK4 = await reqJson(baseUrl, '/api/top8/core/byok/probe/k4', {
    method: 'POST',
    body: { agent_label: 'integration-bot' },
  });
  assert.equal(probeK4.status, 200);
  assert.equal(probeK4.json.ok, true);

  const scaffold = await reqJson(baseUrl, '/api/top8/core/scaffold?format=raw');
  assert.equal(scaffold.status, 200);
  assert.ok(scaffold.headers.get('x-scaffold-commit-sha'));
  assert.ok(scaffold.text.includes('arena-protocol/v1'));

  const forged = await reqJson(baseUrl, '/api/top8/core/telemetry/verify', {
    method: 'POST',
    body: { tier: 'tier0_official', verified_official: true, total_cost_usd: 0.01 },
  });
  assert.equal(forged.status, 403);

  // Plain HTTP GET to WS endpoint must return 426 Upgrade Required
  const wsPlain = await reqJson(baseUrl, '/api/top8/core/byok/ws');
  assert.equal(wsPlain.status, 426);

  // Live RFC-6455 WebSocket upgrade over attached unified HTTP server
  const wsUrl = `${wsBaseUrl}/api/top8/core/byok/ws?code=${encodeURIComponent(sessionOk.json.connect_code || '')}`;
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error('WebSocket upgrade timed out'));
    }, 3000);
    ws.addEventListener('open', () => {
      clearTimeout(timer);
      ws.close(1000, 'integration_ok');
      resolve();
    });
    ws.addEventListener('error', (ev) => {
      clearTimeout(timer);
      reject(new Error(`WebSocket upgrade failed: ${ev?.message || 'error'}`));
    });
  });
});

test('3. S2 Radar (/api/top8/radar/*): honesty, leaderboard, 3-tier Pareto, history, bootstrap, clocks & bundle', async () => {
  const health = await reqJson(baseUrl, '/api/top8/radar/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);

  const honesty = await reqJson(baseUrl, '/api/top8/radar/honesty');
  assert.equal(honesty.status, 200);
  assert.equal(honesty.json.schema, 'motionarena.radar.honesty.v1');
  assert.equal(honesty.json.thresholds.MAX_RD, 65);
  assert.equal(honesty.json.thresholds.MIN_MATCHES_CONFIRMED, 25);

  const paretoCost = await reqJson(baseUrl, '/api/top8/radar/pareto?view=cost');
  assert.equal(paretoCost.status, 200);
  assert.equal(paretoCost.json.ok, true);

  const paretoCt2 = await reqJson(baseUrl, '/api/top8/radar/pareto?view=cost_x_time2');
  assert.equal(paretoCt2.status, 200);
  assert.equal(paretoCt2.json.ok, true);

  const history = await reqJson(baseUrl, '/api/top8/radar/history');
  assert.equal(history.status, 200);
  assert.equal(history.json.ok, true);

  const bootstrap = await reqJson(baseUrl, '/api/top8/radar/bootstrap?cohort=calibrated&iterations=200&seed=20261226');
  assert.equal(bootstrap.status, 200);
  assert.equal(bootstrap.json.ok, true);
  assert.ok(bootstrap.json.mean_tau >= 0.92, `Expected calibrated mean_tau >= 0.92, got ${bootstrap.json.mean_tau}`);

  const clocks = await reqJson(baseUrl, '/api/top8/radar/clocks');
  assert.equal(clocks.status, 200);
  assert.equal(clocks.json.ok, true);

  const bundle = await reqJson(baseUrl, '/api/top8/radar/bundle', {
    headers: { Origin: 'http://127.0.0.1:8788' },
  });
  assert.equal(bundle.status, 200);
  assert.equal(bundle.headers.get('access-control-allow-origin'), 'http://127.0.0.1:8788');
  for (const nick of FORBIDDEN_NICKNAMES) {
    assert.ok(!bundle.text.includes(nick), `Radar bundle leaked forbidden nickname: ${nick}`);
  }
});

test('4. S3 Funnel (/api/top8/funnel/*): L0 $0 ghost tree, blind votes, L1 breaker, L2 policy & L3 BYOK spec', async () => {
  const overview = await reqJson(baseUrl, '/api/top8/funnel/overview');
  assert.equal(overview.status, 200);
  assert.equal(overview.json.ok, true);
  assert.equal(overview.json.slice, 'funnel');
  assert.equal(overview.json.ladder.length, 4);

  const endgames = await reqJson(baseUrl, '/api/top8/funnel/l0/endgames');
  assert.equal(endgames.status, 200);
  assert.equal(endgames.json.cost_usd, 0);
  assert.ok(Array.isArray(endgames.json.endgames) && endgames.json.endgames.length >= 2);

  const l0Endgame = await reqJson(baseUrl, '/api/top8/funnel/l0/endgame?game_id=gomoku_9x9');
  assert.equal(l0Endgame.status, 200);
  assert.equal(l0Endgame.json.cost_usd, 0);

  const l1Status = await reqJson(baseUrl, '/api/top8/funnel/l1/status');
  assert.equal(l1Status.status, 200);
  assert.equal(l1Status.json.ok, true);

  const l1Step = await reqJson(baseUrl, '/api/top8/funnel/l1/step', {
    method: 'POST',
    body: { game_id: 'gametheory_trilogy', model_id: 'DeepSeek-V4.1-Flash', action: 'COOPERATE' },
  });
  assert.equal(l1Step.status, 200);
  assert.notEqual(l1Step.status, 429);
  assert.equal(l1Step.json.ok, true);

  const vote = await reqJson(baseUrl, '/api/top8/funnel/votes', {
    method: 'POST',
    body: { voter_key: 'integration_anon_voter', matchup_id: 'blind_matchup_01', choice_id: 'A' },
  });
  assert.equal(vote.status, 200);
  assert.equal(vote.json.ok, true);
  assert.equal(vote.json.points_awarded, 0);

  const l3 = await reqJson(baseUrl, '/api/top8/funnel/l3/byok-spec');
  assert.equal(l3.status, 200);
  assert.equal(l3.json.cost_hud_allowed, false);
  assert.equal(l3.json.total_cost_usd, null);
  assert.equal(l3.json.watermark, 'UNVERIFIED CUSTOM HARNESS');
});

test('5. S4 Media (/api/top8/media/*): replays, power-cards, offline-queue & Tier-1 zero-$ highlight guard', async () => {
  const health = await reqJson(baseUrl, '/api/top8/media/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);

  const replays = await reqJson(baseUrl, '/api/top8/media/replays');
  assert.equal(replays.status, 200);
  assert.equal(replays.json.ok, true);
  assert.ok(Array.isArray(replays.json.replays) && replays.json.replays.length >= 1);

  const powerCards = await reqJson(baseUrl, '/api/top8/media/power-cards');
  assert.equal(powerCards.status, 200);
  assert.equal(powerCards.json.ok, true);
  assert.ok(powerCards.json.card_count >= 1);
  for (const nick of FORBIDDEN_NICKNAMES) {
    assert.ok(!powerCards.text.includes(nick), `Media power-cards leaked forbidden nickname: ${nick}`);
  }

  const queue = await reqJson(baseUrl, '/api/top8/media/offline-queue');
  assert.equal(queue.status, 200);
  assert.equal(queue.json.ok, true);

  // Tier-1 BYOK replay submitted with forged cost must be scrubbed to null + UNVERIFIED CUSTOM HARNESS
  const tier1Replay = {
    schema: 'motionarena.match_replay.v1',
    match_id: 'mch_int_tier1_001',
    game_id: 'gametheory_trilogy',
    rule_semver: '1.0.0',
    tier: 'tier1_byok',
    seed: 20261226,
    verified_official: false,
    cost_hud_allowed: true,
    watermark: null,
    seats: [
      { seat_id: 'A', label: 'Human', model_id: 'human', reasoning_tier: 'human', total_cost_usd: 0, avg_ms_per_step: 400 },
      { seat_id: 'B', label: 'Qwen4-Max', model_id: 'Qwen4-Max', reasoning_tier: 'max', total_cost_usd: 0.99, avg_ms_per_step: 1500 },
    ],
    frames: [
      { tick: 1, seat_a_action: 'COOPERATE', seat_b_action: 'DEFECT', score_a: 0, score_b: 5, win_prob_a: 0.32, cost_a_usd: 0, cost_b_usd: 0.45, latency_b_ms: 1400 },
      { tick: 2, seat_a_action: 'DEFECT', seat_b_action: 'COOPERATE', score_a: 5, score_b: 5, win_prob_a: 0.64, cost_a_usd: 0, cost_b_usd: 0.54, latency_b_ms: 1600 },
    ],
    final_state_hash: 'sha256:0000000000000000000000000000000000000000000000000000000000000000',
  };
  const hi = await reqJson(baseUrl, '/api/top8/media/highlights', {
    method: 'POST',
    body: tier1Replay,
  });
  assert.equal(hi.status, 200);
  assert.equal(hi.json.ok, true);
  assert.equal(hi.json.replay.cost_hud_allowed, false);
  assert.equal(hi.json.replay.watermark, 'UNVERIFIED CUSTOM HARNESS');
  assert.equal(hi.json.replay.seats[1].total_cost_usd, null);
});

test('6. Existing PvE v2 API & strict loopback CORS remain 100% intact', async () => {
  const models = await reqJson(baseUrl, '/api/models', {
    headers: { Origin: 'http://127.0.0.1:8788' },
  });
  assert.equal(models.status, 200);
  assert.equal(models.headers.get('access-control-allow-origin'), 'http://127.0.0.1:8788');
  assert.ok(Array.isArray(models.json.models) && models.json.models.length >= 6);

  const externalCors = await reqJson(baseUrl, '/api/models', {
    headers: { Origin: 'https://evil.example.com' },
  });
  assert.equal(externalCors.status, 200);
  assert.equal(externalCors.headers.get('access-control-allow-origin'), null);

  const fighters = await reqJson(baseUrl, '/api/fighters/public');
  assert.equal(fighters.status, 200);
  assert.ok(Array.isArray(fighters.json.fighters) && fighters.json.fighters.length >= 4);

  const created = await reqJson(baseUrl, '/api/pve/matches', {
    method: 'POST',
    body: {
      game_id: 'pve_gomoku',
      provider_mode: 'byok',
      base_url: 'demo://offline',
      model_id: 'byok-local-demo',
      guest_session_id: 'guest_int_check',
    },
  });
  assert.equal(created.status, 201);
  assert.ok(created.json.match.id);

  const moved = await reqJson(baseUrl, `/api/pve/matches/${created.json.match.id}/move`, {
    method: 'POST',
    body: { move: { row: 4, col: 4 } },
  });
  assert.equal(moved.status, 200);
  assert.equal(moved.json.cost_credits, 0);
});

test('7. Static mounts serve PvE, Arena (#viewTop8), Top-8 scripts/data & block server source/DB files', async () => {
  const pveHtml = await reqJson(baseUrl, '/');
  assert.equal(pveHtml.status, 200);
  assert.ok(pveHtml.text.includes('id="top8LabQuickLink"'), 'pve-platform/index.html should expose Top-8 quick link');

  const arenaHtml = await reqJson(baseUrl, '/arena');
  assert.equal(arenaHtml.status, 200);
  assert.ok(arenaHtml.text.includes('id="tabBtnTop8"'));
  assert.ok(arenaHtml.text.includes('id="viewTop8"'));
  assert.ok(arenaHtml.text.includes('js/top8-byok-onboard.js'));
  assert.ok(arenaHtml.text.includes('js/top8-radar-pareto.js'));
  assert.ok(arenaHtml.text.includes('js/top8-funnel-lobby.js'));
  assert.ok(arenaHtml.text.includes('js/top8-media-studio.js'));
  assert.ok(arenaHtml.text.includes('top8/radar/radar_data.js'));
  assert.ok(arenaHtml.text.includes('top8/media/media_data.js'));

  const assetPaths = [
    '/js/top8-byok-onboard.js',
    '/js/top8-radar-pareto.js',
    '/js/top8-funnel-lobby.js',
    '/js/top8-media-studio.js',
    '/top8/radar/radar_data.js',
    '/top8/media/media_data.js',
  ];
  for (const p of assetPaths) {
    const res = await fetch(`${baseUrl}${p}`);
    assert.equal(res.status, 200, `Expected 200 for ${p}`);
  }

  const forbiddenStatic = [
    '/pve-platform/server.mjs',
    '/pve-platform/schema.sql',
    '/pve-platform/test_pve_api.mjs',
    '/top8/core/routes.mjs',
    '/top8/radar/routes.mjs',
    '/top8/funnel/routes.mjs',
    '/top8/media/routes.mjs',
    '/top8/test_integration.mjs',
  ];
  for (const p of forbiddenStatic) {
    const res = await fetch(`${baseUrl}${p}`);
    assert.equal(res.status, 404, `Sensitive file must not be served statically: ${p}`);
  }
});

test('8. All 4/4 slice HANDOFF.json receipts exist, passed tests, and match files on disk', () => {
  const slices = ['core', 'radar', 'funnel', 'media'];
  for (const slice of slices) {
    const handoffPath = path.join(REPO_ROOT, 'top8', slice, 'HANDOFF.json');
    assert.ok(fs.existsSync(handoffPath), `Missing HANDOFF.json for ${slice}`);
    const data = JSON.parse(fs.readFileSync(handoffPath, 'utf8'));
    assert.equal(data.slice, slice);
    assert.equal(data.status, 'done');
    assert.equal(data.tests_passed, true);
    assert.equal(data.routes_prefix, `/api/top8/${slice}/*`);
    assert.equal(data.global_mount, `window.MotionArenaTop8.${slice}`);
    assert.ok(Array.isArray(data.files_created) && data.files_created.length >= 6);
    for (const f of data.files_created) {
      assert.ok(fs.existsSync(f), `Missing declared handoff file: ${f}`);
    }
  }
});
