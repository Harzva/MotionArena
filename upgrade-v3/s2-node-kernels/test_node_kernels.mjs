// Comprehensive S2 Node Kernels test suite (Node built-in test runner, zero external deps).
// Run: node --test ./upgrade-v3/s2-node-kernels/test_node_kernels.mjs

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import {
  GAME_IDS,
  createNodeTurnAdapter,
  getGameManifest,
  listGameManifests,
  sanitizeActionForPublicLog,
} from './node-turn-adapter.mjs';
import {
  FORBIDDEN_KEYS,
  SPECTATOR_SEAT,
  assertNoSecretKeys,
  projectForSeat,
  sanitizePublicSummary,
} from './project-for-seat.mjs';
import {
  REPLAY_V2_SCHEMA,
  ReplayV2Recorder,
  computeSeedCommitment,
  hashObservation,
  sanitizeText,
} from './replay-v2.mjs';
import { RoomManager } from './room-manager.mjs';
import { createV3Routes } from './routes.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const BOTSTUDIO_ROOT = path.join(REPO_ROOT, 'botstudio-games');

const EXPECTED_GAME_IDS = Object.freeze([
  'caravan',
  'rails',
  'tycoon',
  'lantern-watch',
  'sealed-bid',
  'doudizhu',
  'mahjong',
  'zuma',
  'tank-code-as-policy',
]);

const HIDDEN_INFO_GAMES = new Set([
  'caravan',
  'rails',
  'lantern-watch',
  'sealed-bid',
  'doudizhu',
  'mahjong',
]);

const BANNED_MODEL_LABELS = ['DS快版', '千问Max', '千问35B'];
const SHA256_RE = /^sha256:[0-9a-f]{64}$/;
const FIVE_MB = 5 * 1024 * 1024;
const TEST_SEED = 20261226;
const ALT_SEED = 987654;

const STRICT_FORBIDDEN_KEYS = new Set([
  ...FORBIDDEN_KEYS,
  'deck',
  'wall',
  'wallTiles',
  'drawPile',
  'undealt',
  'allHands',
  'hands',
  'otherHands',
  'secretTargets',
  'stormTarget',
  'stormTower',
  'stormSeat',
  'privatePurse',
  'purses',
  'secretContracts',
  'hiddenContracts',
  'contractDeck',
  'bidsBySeat',
  'pendingBids',
  'favors',
  'deployments',
  'claims',
  'claimQueue',
  'eventDeck',
  'seed',
  'rng',
  'rngState',
  'rawState',
  '_internal',
  'rawPhysics',
  'physicsBuffer',
]);

const BOTSTUDIO_BASELINE_SHA256 = Object.freeze({
  'INDEX.json': 'a50025d229760a6fba9d5b65064c04e5cc5c057691f0a4c7d0d1cf54e477d8de',
  'caravan/engine.cjs': 'd20fa7e06a33a5b54581bd549d82babdcfc20be8d612a2e21429d2a3f15d9d71',
  'caravan/game.json': '9b013aa2364952a68db71771affd4a189fd13122561a5381b091ccbc5c766b59',
  'caravan/map.cjs': '7467e31a5e3c1f9525b77c5ae795fc32f25741452fbf9724070f4e08038cd68d',
  'doudizhu/game.json': '8b50c65278a1be15b7a739380e9da7a83c84a7809a4fd3cca489329d3c61c58f',
  'lantern-watch/engine.cjs': '3aa7ce2faf903dd1803c77c0939fd505b3769f32dfe4d30476981c48fb448bbe',
  'lantern-watch/game.json': '8c6b2e4de21d9c551794f4505815d2035732b3125617ee96c075ae8278080d53',
  'mahjong/game.json': '06b396e2fd1441cf4c2f730cef9563cabc78de94c4ec17c95e0e4b1dcc586b10',
  'rails/engine.cjs': '3b17ed436d8fd939aa46b4bbc8a1c9840d6d6ee94854c845d9798c98329e4635',
  'rails/game.json': 'c66f5917ead336d0a79a48b609e8d0259df817a5bcde34c2fd2ff69376b056ec',
  'rails/map-data.cjs': '1c41b623624e8ed43b6cca09fd31c0b24a1557e31caa506c46f9e9150f9d9455',
  'rails/policy-baseline.cjs': 'e198cadb08ad6579f715febf65aed9547958e86cce6be4ddc5789ce6b4075aa2',
  'sealed-bid/engine.cjs': 'b7efd2f24d09b29b39bc0067d9bae6ea14dfa32de8ce5f83e78f16ae97acb440',
  'sealed-bid/game.json': 'c527dc3eb42e26186706ce1cbe18162b88f8b91c916b42c4ed67737b078b48c8',
  'shared-card-engine.cjs': '0930a9975a8216b3567fd86e67ed3fc0f96283b7c7efa53e237375650d73037a',
  'tank-code-as-policy/botstudio-tank-engine.cjs': '0d1a1a0d146802c63d665046e42088dbfe0f9fbbc250b6f4301138a31bc3e865',
  'tycoon/engine.cjs': '54b68a2f209a4c225af80887334fcb06c3d9c8318440210ab1797115a394853f',
  'tycoon/game.json': 'd7793ef4a498330341335573a9f71817f216c30870abc8b2ea5eb18ee47aec75',
  'tycoon/map-data.cjs': '5bb3f1e0ddbc5a8f217c008e03e6aec1bbd5e00b1f1eb38b6a4d8cc3b51ca923',
  'tycoon/policy-baseline.cjs': '8d673169dcf4212fac9182aaa835153e2688a9272e4f035c49d97a36c0498893',
  'zuma/adapter.cjs': 'a2e6b56297fe0e2d7a67e6ff8fd93fb1469bba526485cf424067a232ea73d7ae',
  'zuma/game.json': 'c4f26647a42bb6976ee43360890e9236c28a7bf633435aadbe343efed5a010bc',
  'zuma/upstream/game.json': '55975182c4157ed910e61a4b93d427dd51345078597dc08ef5f22b014ee5e05c',
  'zuma/upstream/server.cjs': 'f74d917762eda8b43cfdc1afed8c1b468b1ed7a114a6f8649cd8ad7e7b1a9364',
});

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function assertValidTelemetry(pulse, label) {
  assert.ok(pulse && typeof pulse === 'object', `${label}: telemetry must be object`);
  assert.equal(typeof pulse.score_norm, 'number', `${label}: score_norm must be number`);
  assert.ok(pulse.score_norm >= 0 && pulse.score_norm <= 1, `${label}: score_norm out of [0,1]: ${pulse.score_norm}`);
  assert.equal(typeof pulse.progress_pct, 'number', `${label}: progress_pct must be number`);
  assert.ok(pulse.progress_pct >= 0 && pulse.progress_pct <= 100, `${label}: progress_pct out of [0,100]: ${pulse.progress_pct}`);
  assert.equal(typeof pulse.danger_index, 'number', `${label}: danger_index must be number`);
  assert.ok(pulse.danger_index >= 0 && pulse.danger_index <= 1, `${label}: danger_index out of [0,1]: ${pulse.danger_index}`);
  assert.equal(typeof pulse.terminal_state, 'boolean', `${label}: terminal_state must be boolean`);
  if (pulse.win_prob !== undefined) {
    assert.equal(typeof pulse.win_prob, 'number', `${label}: win_prob must be number`);
    assert.ok(pulse.win_prob >= 0 && pulse.win_prob <= 1, `${label}: win_prob out of [0,1]: ${pulse.win_prob}`);
  }
}

function assertNoForbiddenRecursive(obj, label, { allowKeys = [] } = {}) {
  const allowed = new Set(allowKeys);
  const violations = [];

  function walk(node, keyPath, depth) {
    if (depth > 24 || node === null || node === undefined) return;
    if (typeof node === 'string') {
      if (node.includes('/Users/') || node.includes('/Volumes/')) {
        violations.push(`${keyPath}: path leak`);
      }
      return;
    }
    if (typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        walk(node[i], `${keyPath}[${i}]`, depth + 1);
      }
      return;
    }
    for (const key of Object.keys(node)) {
      const next = keyPath ? `${keyPath}.${key}` : key;
      if (!allowed.has(key) && (key.startsWith('_') || STRICT_FORBIDDEN_KEYS.has(key))) {
        violations.push(`${next}: forbidden key "${key}"`);
      }
      walk(node[key], next, depth + 1);
    }
  }

  walk(obj, '', 0);
  assert.deepEqual(violations, [], `${label}: secret/path violations: ${violations.join(', ')}`);
}

function assertNoPathOrBannedLabels(text, label) {
  assert.ok(!text.includes('/Users/'), `${label}: leaked /Users/ path`);
  assert.ok(!text.includes('/Volumes/'), `${label}: leaked /Volumes/ path`);
  assert.ok(!text.includes('getHiddenSecrets'), `${label}: leaked getHiddenSecrets identifier`);
  for (const banned of BANNED_MODEL_LABELS) {
    assert.ok(!text.includes(banned), `${label}: contains banned non-official model label "${banned}"`);
  }
}

function parseAndValidateReplayV2(jsonl, gameId, { expectSeedOmitted = false } = {}) {
  assert.equal(typeof jsonl, 'string', `${gameId}: replay must be string`);
  const lines = jsonl.trim().split('\n').filter(Boolean);
  assert.ok(lines.length >= 2, `${gameId}: replay should have meta + >=1 event line, got ${lines.length}`);

  assertNoPathOrBannedLabels(jsonl, `${gameId} replay`);

  const meta = JSON.parse(lines[0]);
  assert.equal(meta.type, 'meta', `${gameId}: line 1 type must be "meta"`);
  assert.equal(meta.schema, REPLAY_V2_SCHEMA, `${gameId}: meta.schema mismatch`);
  assert.equal(meta.game_id, gameId, `${gameId}: meta.game_id mismatch`);
  assert.match(meta.seed_commitment, SHA256_RE, `${gameId}: invalid seed_commitment`);
  assert.equal(meta.quantum_ticks, 12, `${gameId}: quantum_ticks expected 12`);
  assert.ok(Array.isArray(meta.actors) && meta.actors.length > 0, `${gameId}: meta.actors must be non-empty array`);
  if (expectSeedOmitted) {
    assert.equal(Object.hasOwn(meta, 'seed'), false, `${gameId}: meta.seed must be omitted in default replay`);
  }

  const events = [];
  for (let i = 1; i < lines.length; i += 1) {
    const ev = JSON.parse(lines[i]);
    assert.equal(ev.type, 'event', `${gameId}: line ${i + 1} type must be "event"`);
    assert.equal(typeof ev.tick, 'number', `${gameId}: event.tick must be number`);
    assert.ok(ev.tick >= 0, `${gameId}: event.tick must be >= 0`);
    assert.equal(typeof ev.t_virtual_ms, 'number', `${gameId}: event.t_virtual_ms must be number`);
    assert.ok(ev.t_virtual_ms >= 0, `${gameId}: event.t_virtual_ms must be >= 0`);
    assert.equal(typeof ev.t_wall_ms, 'number', `${gameId}: event.t_wall_ms must be number`);
    assert.equal(typeof ev.seat_id, 'string', `${gameId}: event.seat_id must be string`);
    assert.match(ev.obs_hash, SHA256_RE, `${gameId}: event.obs_hash must be sha256:...`);
    assert.equal(typeof ev.action, 'string', `${gameId}: event.action must be string`);
    assert.ok(ev.tokens && typeof ev.tokens.in === 'number' && typeof ev.tokens.out === 'number', `${gameId}: event.tokens invalid`);
    assert.equal(typeof ev.thought_summary, 'string', `${gameId}: event.thought_summary must be string`);
    assertValidTelemetry(ev.telemetry, `${gameId} replay line ${i + 1}`);
    assertNoForbiddenRecursive(ev, `${gameId} replay event ${i}`);
    events.push(ev);
  }
  return { meta, events };
}

function assertSecretsAbsentFromView(gameId, seatId, view, secrets, phaseLabel) {
  const serialized = JSON.stringify(view);
  assertNoPathOrBannedLabels(serialized, `${gameId}@${seatId} (${phaseLabel})`);
  assertNoSecretKeys(view);
  assertNoForbiddenRecursive(view, `${gameId}@${seatId} (${phaseLabel})`);

  for (const secret of secrets) {
    if (secret === null || secret === undefined || secret === '') continue;
    const token = String(secret);
    // Avoid false positives on trivial single-character values; structured secrets
    // (cards like "♠K", tiles like "3万", contracts "a|b", "purse:S1:20", "deploy:S1:...", seeds >=1000)
    // are always checked directly.
    if (token.length < 2) continue;
    if (/^(purse|favor|deploy|stormTower|eventDeck):/.test(token)) {
      assert.ok(!serialized.includes(token), `${gameId}@${seatId} (${phaseLabel}) leaked structured secret "${token}"`);
      continue;
    }
    assert.ok(!serialized.includes(JSON.stringify(token)), `${gameId}@${seatId} (${phaseLabel}) leaked quoted secret ${JSON.stringify(token)}`);
  }
}

function httpRequest(baseUrl, method, urlPath, { body = null, rawBody = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(urlPath, baseUrl);
    const payload = rawBody !== null
      ? Buffer.from(rawBody)
      : (body !== null ? Buffer.from(JSON.stringify(body), 'utf8') : null);
    const reqHeaders = { ...headers };
    if (payload !== null && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    if (payload !== null && !reqHeaders['Content-Length']) {
      reqHeaders['Content-Length'] = String(payload.length);
    }

    const req = http.request({
      hostname: target.hostname,
      port: target.port,
      path: `${target.pathname}${target.search}`,
      method,
      headers: reqHeaders,
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        if ((res.headers['content-type'] || '').includes('application/json')) {
          try {
            json = JSON.parse(text);
          } catch {
            json = null;
          }
        }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });

    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

async function startTestServer(t, roomManagerOptions = {}) {
  const roomManager = new RoomManager(roomManagerOptions);
  const handleV3 = createV3Routes({ roomManager });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const handled = await handleV3(req, res, url);
    if (!handled) {
      const body = JSON.stringify({ passthrough: true, path: url.pathname });
      res.writeHead(404, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body, 'utf8'),
      });
      res.end(body);
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  t.after(async () => {
    roomManager.dispose();
    await new Promise((resolve) => server.close(resolve));
  });

  return { baseUrl, roomManager, handleV3 };
}

// ===========================================================================
// 1. Manifests, 9/9 Real Engines Loaded & Determinism
// ===========================================================================

test('1.1 game-manifests-node.json & batch manifest parity (exact 9 tier_s node_authoritative)', () => {
  assert.deepEqual([...GAME_IDS], [...EXPECTED_GAME_IDS]);

  const catalogPath = path.join(__dirname, 'game-manifests-node.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const batchA = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifests/batch-a.json'), 'utf8'));
  const batchB = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifests/batch-b.json'), 'utf8'));

  assert.equal(catalog.schema, 'motionarena.game_manifest_catalog.v3');
  assert.equal(catalog.count, 9);
  assert.equal(catalog.games.length, 9);
  assert.deepEqual(catalog.game_ids, [...EXPECTED_GAME_IDS]);

  const liveManifests = listGameManifests();
  assert.deepEqual(liveManifests, catalog.games);
  assert.deepEqual([...batchA, ...batchB], catalog.games);

  for (const gameId of EXPECTED_GAME_IDS) {
    const m = getGameManifest(gameId);
    assert.ok(m, `Missing manifest for ${gameId}`);
    assert.equal(m.schema, 'motionarena.game_manifest.v3');
    assert.equal(m.game_id, gameId);
    assert.equal(m.tier, 'tier_s');
    assert.equal(m.adapter_type, 'node_turn');
    assert.equal(m.source, 'botstudio');
    assert.equal(m.score_mode, 'node_authoritative', `${gameId} must NOT use OCR`);
    assert.equal(m.decision_quantum_ticks, 12);
    assert.ok(m.max_decision_steps >= 40, `${gameId} max_decision_steps too low`);
    assert.ok(m.gate_probes && typeof m.gate_probes === 'object');
    assert.equal(m.gate_probes.load_ok, true);
    assert.equal(m.gate_probes.clock_drift_ms, 0);
    assert.equal(m.gate_probes.prng_seeded, true);
    assert.equal(m.gate_probes.input_ok, true);
    assert.equal(m.gate_probes.telemetry_hook, true);
    assertNoPathOrBannedLabels(JSON.stringify(m), `manifest ${gameId}`);
  }
  assert.equal(getGameManifest('nonexistent-game'), null);
  assert.throws(() => createNodeTurnAdapter('nonexistent-game'), { code: 'UNKNOWN_GAME' });
});

test('1.2 All 9 real engines simulate 15+ steps (or to done), deterministic replay, valid telemetry & guards', () => {
  for (const gameId of EXPECTED_GAME_IDS) {
    const a1 = createNodeTurnAdapter(gameId);
    const a2 = createNodeTurnAdapter(gameId);
    const aOther = createNodeTurnAdapter(gameId);

    const init1 = a1.init(TEST_SEED);
    const init2 = a2.init(TEST_SEED);
    const initOther = aOther.init(ALT_SEED);

    assert.equal(init1.ok, true, `${gameId}: init failed`);
    assert.equal(Object.hasOwn(init1, 'seed'), false, `${gameId}: init must not leak raw seed`);
    assert.match(init1.seedCommitment, SHA256_RE, `${gameId}: invalid seedCommitment`);
    assert.equal(init1.seedCommitment, init2.seedCommitment, `${gameId}: same seed commitment mismatch`);
    assert.notEqual(init1.seedCommitment, initOther.seedCommitment, `${gameId}: distinct seeds collided`);
    assertValidTelemetry(init1.telemetry, `${gameId} init`);
    assert.deepEqual(a1.projectForSeat(init1.seats[0]), a2.projectForSeat(init2.seats[0]), `${gameId}: init view mismatch`);

    // Invalid seat & wrong-turn negative guards
    if (!init1.done) {
      const badSeatRes = a1.step('S99', { id: 'noop' });
      assert.equal(badSeatRes.ok, false);
      assert.equal(badSeatRes.code, 'INVALID_SEAT');

      const nonActive = init1.seats.find((s) => !init1.activeSeats.includes(s));
      if (nonActive) {
        const wrongTurnRes = a1.step(nonActive, { id: 'noop' });
        assert.equal(wrongTurnRes.ok, false);
        assert.equal(wrongTurnRes.code, 'NOT_SEAT_TURN');
      }

      const illegalRes = a1.step(init1.activeSeats[0], { id: '__definitely_illegal__' });
      assert.equal(illegalRes.ok, false);
      assert.equal(illegalRes.code, 'ILLEGAL_ACTION');
    }

    // Run >=15 deterministic steps (mix explicit step() using legalActions[0] and stepAi())
    let steps = 0;
    for (let i = 0; i < 20; i += 1) {
      if (a1.getMetaInfo().done) break;
      let r1;
      let r2;
      if (i % 5 === 0) {
        const seat = a1.getMetaInfo().activeSeats[0];
        const legal = a1.getLegalActions(seat);
        assert.ok(legal.length > 0, `${gameId}: active seat ${seat} has no legal actions at step ${i}`);
        r1 = a1.step(seat, legal[0].action);
        r2 = a2.step(seat, legal[0].action);
      } else {
        r1 = a1.stepAi();
        r2 = a2.stepAi();
      }
      assert.equal(r1.ok, true, `${gameId} step ${i}: ${r1.error}`);
      assert.equal(r2.ok, true, `${gameId} mirror step ${i}: ${r2.error}`);
      assertValidTelemetry(r1.telemetry, `${gameId} step ${i}`);
      assert.equal(r1.obsHash, r2.obsHash, `${gameId} step ${i}: obsHash diverged`);
      assert.equal(r1.tick, r2.tick, `${gameId} step ${i}: tick diverged`);
      assert.equal(r1.done, r2.done, `${gameId} step ${i}: done diverged`);
      assert.deepEqual(r1.telemetry, r2.telemetry, `${gameId} step ${i}: telemetry diverged`);
      assert.deepEqual(r1.summary.scores, r2.summary.scores, `${gameId} step ${i}: scores diverged`);
      steps += 1;
    }

    assert.ok(steps >= 15 || a1.getMetaInfo().done, `${gameId}: executed only ${steps} steps and not done`);
    assert.deepEqual(a1.projectForSeat(init1.seats[0]), a2.projectForSeat(init2.seats[0]), `${gameId}: final view diverged`);
    assert.deepEqual(a1.getSummary().scores, a2.getSummary().scores, `${gameId}: final seatScores diverged`);
    assert.ok(a1.estimateBytes() < FIVE_MB, `${gameId}: memory ${a1.estimateBytes()} >= 5MB`);

    if (a1.getMetaInfo().done) {
      const postDone = a1.stepAi();
      assert.equal(postDone.ok, false);
      assert.equal(postDone.code, 'MATCH_FINISHED');
    }

    // Mutating projected view must not mutate internal engine state
    const viewCopy = a1.projectForSeat(init1.seats[0]);
    const beforeMutate = JSON.stringify(a1.projectForSeat(init1.seats[0]));
    viewCopy.__tampered = 'bad';
    if (Array.isArray(viewCopy.players) && viewCopy.players[0]) {
      viewCopy.players[0].score = 999999;
    }
    assert.equal(JSON.stringify(a1.projectForSeat(init1.seats[0])), beforeMutate, `${gameId}: view mutation leaked back into session`);
  }
});

// ===========================================================================
// 2. Replay v2 JSONL Verification & Sealing
// ===========================================================================

test('2.1 All 9 engines emit valid Replay v2 JSONL with zero path/secret leaks', () => {
  for (const gameId of EXPECTED_GAME_IDS) {
    const adapter = createNodeTurnAdapter(gameId);
    const init = adapter.init(TEST_SEED);
    for (let i = 0; i < 20; i += 1) {
      if (adapter.getMetaInfo().done) break;
      const res = adapter.stepAi();
      assert.equal(res.ok, true, `${gameId}: stepAi failed at ${i}: ${res.error}`);
    }

    const expectSeedOmitted = HIDDEN_INFO_GAMES.has(gameId);
    const jsonl = adapter.exportReplayV2();
    const { meta, events } = parseAndValidateReplayV2(jsonl, gameId, { expectSeedOmitted });
    assert.ok(events.length >= 1, `${gameId}: expected >= 1 replay event`);
    assert.equal(meta.seed_commitment, init.seedCommitment);
    assert.equal(meta.seed_commitment, computeSeedCommitment(TEST_SEED, gameId, meta.rule_semver));

    if (gameId === 'lantern-watch') {
      for (const ev of events) {
        assert.ok(!/^d\d+$/.test(ev.action), `lantern-watch replay leaked deploy plan action id: ${ev.action}`);
        if (ev.action === 'deploy(sealed)') {
          assert.ok(!/[北东南西]塔/.test(ev.thought_summary), `lantern-watch deploy thought leaked tower name: ${ev.thought_summary}`);
          assert.ok(!ev.thought_summary.includes('罩'), `lantern-watch deploy thought leaked lamp placement: ${ev.thought_summary}`);
        }
      }
      assert.ok(events.some((ev) => ev.action === 'deploy(sealed)'), 'lantern-watch replay should record deploy(sealed)');
    }

    if (gameId === 'rails') {
      const hasKeep = events.some((ev) => ev.action === 'keep(sealed)');
      assert.ok(hasKeep, 'rails replay should record keep(sealed) during initial draft');
      for (const ev of events) {
        if (ev.action === 'keep(sealed)') {
          assert.ok(!ev.thought_summary.includes('—'), `rails keep replay leaked ticket endpoints: ${ev.thought_summary}`);
        }
      }
    }

    if (gameId === 'mahjong') {
      for (const ev of events) {
        if (ev.action.includes('concealed-kong')) {
          assert.equal(ev.action, 'concealed-kong(sealed)', 'mahjong concealed-kong must be sealed in replay');
        }
      }
    }

    // Explicit includeSeed: true works only when caller asks
    const withSeedJsonl = adapter.exportReplayV2({ includeSeed: true });
    const withSeedMeta = JSON.parse(withSeedJsonl.split('\n')[0]);
    assert.equal(withSeedMeta.seed, TEST_SEED);
  }
});

test('2.2 ReplayV2Recorder enforces ring cap, maxBytes, sealed seed omission, and path redaction', () => {
  const obsA = { b: 2, a: 1 };
  const obsB = { a: 1, b: 2 };
  assert.equal(hashObservation(obsA), hashObservation(obsB), 'hashObservation must be key-order independent');
  assert.equal(sanitizeText('see /Users/alice/secret.txt and /Volumes/Disk/x.json'), 'see [redacted-path] and [redacted-path]');

  const rec = new ReplayV2Recorder({
    matchId: 'mch_cap_test',
    gameId: 'doudizhu',
    seed: 424242,
    sealed: true,
    maxEvents: 50,
    maxBytes: 4096,
    actors: [{ seat_id: 'S0', kind: 'llm', model_id: 'Qwen4-Max', harness: 'react' }],
  });

  for (let i = 0; i < 60; i += 1) {
    rec.recordEvent({
      tick: (i + 1) * 12,
      seatId: `S${i % 3}`,
      obs: { step: i },
      action: `play(${i}) from <LOCAL_HOME>`,
      thoughtSummary: `推理步骤 ${i} <LOCAL_STORAGE>`,
      telemetry: { score_norm: 0.5, progress_pct: i, danger_index: 0.2, terminal_state: false },
    });
  }

  assert.ok(rec.getEventCount() <= 50, `Expected <= 50 events, got ${rec.getEventCount()}`);
  assert.ok(rec.estimateBytes() <= 4096, `Expected <= 4096 bytes, got ${rec.estimateBytes()}`);
  const text = rec.toJsonl();
  assertNoPathOrBannedLabels(text, 'ReplayV2Recorder cap test');
  const meta = JSON.parse(text.split('\n')[0]);
  assert.equal(Object.hasOwn(meta, 'seed'), false);
  assert.ok(meta.dropped_events > 0);

  const beforeTrim = rec.estimateBytes();
  rec.trimToBytes(1500);
  assert.ok(rec.estimateBytes() <= 1500 || rec.getEventCount() === 0);
  assert.ok(rec.estimateBytes() <= beforeTrim);

  // sanitizePublicSummary defense-in-depth check
  const dirtySummary = {
    phase: 'play',
    round: 2,
    maxRounds: 10,
    seed: 123456,
    hands: [[1, 2, 3]],
    stormTarget: 'north',
    publicLog: ['loaded /Users/alice/secret.json'],
    scores: { S0: 3, S1: 1 },
  };
  const cleanSummary = sanitizePublicSummary('mahjong', dirtySummary);
  assertNoSecretKeys(cleanSummary);
  assertNoPathOrBannedLabels(JSON.stringify(cleanSummary), 'sanitizePublicSummary');
  assert.equal(Object.hasOwn(cleanSummary, 'seed'), false);
  assert.equal(Object.hasOwn(cleanSummary, 'hands'), false);
  assert.equal(Object.hasOwn(cleanSummary, 'stormTarget'), false);
});

// ===========================================================================
// 3. Strict Anti-Fog Zero-Leak Tests (ALL 6 Hidden-Info + 3 Tactical Games)
// ===========================================================================

test('3.1 Mahjong anti-fog: own hand visible, opponent counts only, wall numeric, concealed-kong masked', () => {
  const adapter = createNodeTurnAdapter('mahjong');
  const init = adapter.init(TEST_SEED);

  for (let step = 0; step < 25; step += 1) {
    const meta = adapter.getMetaInfo();
    if (meta.done) break;
    const views = Object.fromEntries(meta.seats.map((s) => [s, adapter.projectForSeat(s)]));

    for (const seat of meta.seats) {
      const v = views[seat];
      assertSecretsAbsentFromView('mahjong', seat, v, adapter.getHiddenSecrets(seat), `step=${step}`);
      assert.equal(typeof v.wallRemaining, 'number', 'mahjong wallRemaining must be numeric');
      assert.ok(v.wallRemaining >= 0);
      assert.equal(Array.isArray(v.wall), false, 'mahjong wall array must never exist');

      if (v.pending !== null && v.pending !== undefined) {
        const pKeys = Object.keys(v.pending).sort();
        assert.ok(pKeys.every((k) => ['botId', 'from', 'fromSeat', 'seatId', 'tile'].includes(k)),
          `mahjong public pending tile contains unexpected keys: ${pKeys.join(',')}`);
      }
      const own = v.players.find((p) => p.botId === seat || p.seatId === seat);
      assert.ok(own && Array.isArray(own.hand) && own.hand.length >= 1, `${seat} must see own hand`);
      for (const p of v.players) {
        const pid = p.botId || p.seatId;
        if (pid !== seat) {
          assert.equal(Object.hasOwn(p, 'hand'), false, `${seat} must NOT see ${pid} hand`);
          assert.equal(typeof p.handCount, 'number', `${seat} should see ${pid} handCount`);
        }
      }
    }
    assert.ok(adapter.stepAi().ok);
  }

  // Direct concealed-kong masking check via projectForSeat
  const syntheticSession = {
    gameId: 'mahjong',
    seats: ['S0', 'S1', 'S2', 'S3'],
    done: false,
    tick: 24,
    stepIndex: 2,
    state: {
      wall: [90, 91, 92],
      seed: 777777,
      claims: [{ seat: 2, actions: [{ type: 'hu', label: 'SECRET_CLAIM' }] }],
    },
    getRawViewForSeat(seatId) {
      const isS0 = seatId === 'S0';
      return {
        game: 'mahjong',
        turn: 2,
        phase: 'discard',
        currentBotId: 'S1',
        wallRemaining: 69,
        discards: [],
        pending: null,
        result: null,
        players: [
          {
            botId: 'S0',
            count: 10,
            role: 'east',
            ...(isS0 ? { hand: ['1万', '2万', '3万'] } : {}),
            melds: [{ type: 'concealed-kong', cards: isS0 ? ['9条', '9条', '9条', '9条'] : ['■', '■', '■', '■'] }],
          },
          {
            botId: 'S1',
            count: 13,
            role: 'south',
            ...(!isS0 ? { hand: ['5筒', '6筒'] } : {}),
            melds: [],
          },
          { botId: 'S2', count: 13, role: 'west', melds: [] },
          { botId: 'S3', count: 13, role: 'north', melds: [] },
        ],
      };
    },
  };
  const vS0 = projectForSeat('mahjong', syntheticSession, 'S0');
  const vS1 = projectForSeat('mahjong', syntheticSession, 'S1');
  assert.deepEqual(vS0.players[0].melds[0].cards, ['9条', '9条', '9条', '9条']);
  assert.deepEqual(vS1.players[0].melds[0].cards, ['■', '■', '■', '■']);
  assert.ok(!JSON.stringify(vS1).includes('9条'), 'S1 must NOT see S0 concealed-kong tile identity');
  assert.ok(!JSON.stringify(vS1).includes('SECRET_CLAIM'), 'S1 must NOT see raw claims');
  assertNoSecretKeys(vS1);
});

test('3.2 Doudizhu anti-fog: pre-bid bottom hidden, own hand visible, opponent counts only, post-bid bottom revealed', () => {
  const adapter = createNodeTurnAdapter('doudizhu');
  adapter.init(TEST_SEED);

  let sawPreBid = false;
  let sawPostBid = false;

  for (let step = 0; step < 30; step += 1) {
    const meta = adapter.getMetaInfo();
    if (meta.done) break;
    for (const seat of meta.seats) {
      const v = adapter.projectForSeat(seat);
      assertSecretsAbsentFromView('doudizhu', seat, v, adapter.getHiddenSecrets(seat), `step=${step}`);
      const own = v.players.find((p) => (p.botId || p.seatId) === seat);
      assert.ok(own && Array.isArray(own.hand), `${seat} must see own hand`);
      for (const p of v.players) {
        const pid = p.botId || p.seatId;
        if (pid !== seat) {
          assert.equal(Object.hasOwn(p, 'hand'), false, `${seat} must NOT see ${pid} hand`);
          assert.equal(typeof p.handCount, 'number');
        }
      }

      if (v.phase === 'bid') {
        sawPreBid = true;
        assert.deepEqual(v.bottom, [], 'doudizhu bottom must be empty before bidding resolves');
        assert.equal(v.bottomCount, 3, 'doudizhu bottomCount must be 3');
      } else if (v.phase === 'play') {
        sawPostBid = true;
        assert.equal(v.bottom.length, 3, 'doudizhu bottom must reveal 3 cards after landlord chosen');
      }
    }
    assert.ok(adapter.stepAi().ok);
  }
  assert.equal(sawPreBid, true, 'expected to observe bid phase');
  assert.equal(sawPostBid, true, 'expected to observe play phase');
});

test('3.3 Sealed-Bid anti-fog: own purse/favor visible, opponents hidden, upcoming lots hidden, telemetry non-leaking', () => {
  const adapter = createNodeTurnAdapter('sealed-bid');
  adapter.init(TEST_SEED);

  let sawBidAwarded = false;
  let sawAuctionOpen = false;
  const pursesBySeat = new Map();

  for (let step = 0; step < 40; step += 1) {
    const meta = adapter.getMetaInfo();
    if (meta.done) break;

    for (const seat of meta.seats) {
      const v = adapter.projectForSeat(seat);
      assertSecretsAbsentFromView('sealed-bid', seat, v, adapter.getHiddenSecrets(seat), `step=${step}`);
      const own = v.players.find((p) => (p.botId || p.seatId) === seat);
      assert.equal(typeof own.purse, 'number', `${seat} must see own purse`);
      assert.equal(typeof own.remaining, 'number', `${seat} must see own remaining`);
      assert.equal(typeof own.favor, 'string', `${seat} must see own favor`);
      if (step === 0) pursesBySeat.set(seat, own.purse);

      for (const p of v.players) {
        const pid = p.botId || p.seatId;
        if (pid !== seat) {
          assert.equal(Object.hasOwn(p, 'purse'), false, `${seat} must NOT see ${pid} purse`);
          assert.equal(Object.hasOwn(p, 'remaining'), false, `${seat} must NOT see ${pid} remaining`);
          assert.equal(Object.hasOwn(p, 'favor'), false, `${seat} must NOT see ${pid} favor`);
          assert.equal(Object.hasOwn(p, 'favorLabel'), false, `${seat} must NOT see ${pid} favorLabel`);
          assert.equal(Object.hasOwn(p, 'value'), false, `${seat} must NOT see ${pid} value`);
          assert.equal(typeof p.hasBid, 'boolean', `${seat} should see ${pid} hasBid flag`);
        }
      }

      if (v.phase === 'auction') sawAuctionOpen = true;
      if (Array.isArray(v.awards) && v.awards.length > 0) sawBidAwarded = true;
    }

    // Telemetry check at start: no spent silver yet, so telemetry must NOT encode different private purses
    if (step === 0) {
      const t0 = adapter.getTelemetryPulse('S0');
      const t1 = adapter.getTelemetryPulse('S1');
      assert.equal(t0.danger_index, t1.danger_index, 'sealed-bid initial danger_index must not leak private purse');
    }

    assert.ok(adapter.stepAi().ok);
  }
  assert.equal(sawAuctionOpen, true);
  assert.equal(sawBidAwarded, true);
  assert.ok(pursesBySeat.size >= 2);
});

test('3.4 Lantern-Watch anti-fog: own lamps visible, opponent lamps hidden, stormTarget watcher-only', () => {
  const adapter = createNodeTurnAdapter('lantern-watch');
  adapter.init(TEST_SEED);

  let sawDeployedState = false;
  let sawPostRound = false;

  for (let step = 0; step < 30; step += 1) {
    const meta = adapter.getMetaInfo();
    if (meta.done) break;
    for (const seat of meta.seats) {
      const v = adapter.projectForSeat(seat);
      assertSecretsAbsentFromView('lantern-watch', seat, v, adapter.getHiddenSecrets(seat), `step=${step}`);
      assert.equal(v.candidates.length, 3, 'lantern-watch exposes 3 public candidate towers');
      assert.equal(Object.hasOwn(v, 'stormTower'), false);
      assert.equal(Object.hasOwn(v, 'stormTarget'), false);
      if (v.lastRound) {
        assert.equal(Object.hasOwn(v.lastRound, 'stormTower'), false, 'lastRound must rename stormTower');
        sawPostRound = true;
      }

      for (const p of v.players) {
        const pid = p.botId || p.seatId;
        if (pid === seat && p.deployed) {
          sawDeployedState = true;
          assert.ok(Array.isArray(p.lamps), `${seat} must see own deployed lamps`);
        }
        if (pid !== seat) {
          assert.ok(p.lamps === null || !Object.hasOwn(p, 'lamps'), `${seat} must NOT see ${pid} lamps`);
        }
      }
    }
    assert.ok(adapter.stepAi().ok);
  }
  assert.equal(sawDeployedState, true);
  assert.equal(sawPostRound, true);

  // Synthetic watcher-only pending stormTarget check
  const synthSession = {
    gameId: 'lantern-watch',
    seats: ['S0', 'S1', 'S2'],
    done: false,
    tick: 12,
    stepIndex: 1,
    state: { seed: 999999 },
    getRawViewForSeat(seatId) {
      return {
        game: 'lantern-watch',
        round: 1,
        rounds: 3,
        phase: 'storm',
        watchmanBotId: 'S0',
        currentBotId: 'S0',
        candidates: [0, 1, 2],
        towers: [
          { id: 'north', label: '北塔', needed: 2 },
          { id: 'east', label: '东塔', needed: 2 },
          { id: 'south', label: '南塔', needed: 1 },
        ],
        lampsAvailable: 2,
        stormTarget: 'SECRET_TOWER_EAST',
        players: [
          { botId: 'S0', score: 0, isWatchman: true, deployed: false, lamps: null },
          { botId: 'S1', score: 0, isWatchman: false, deployed: true, lamps: seatId === 'S1' ? [1, 1, 0, 0] : null },
          { botId: 'S2', score: 0, isWatchman: false, deployed: true, lamps: seatId === 'S2' ? [0, 1, 1, 0] : null },
        ],
        lastRound: null,
        result: null,
      };
    },
  };
  const watcherView = projectForSeat('lantern-watch', synthSession, 'S0');
  const defenderView = projectForSeat('lantern-watch', synthSession, 'S1');
  assert.equal(watcherView.self.chosenTarget, 'SECRET_TOWER_EAST', 'watcher must see own stormTarget as self.chosenTarget');
  assert.ok(!JSON.stringify(defenderView).includes('SECRET_TOWER_EAST'), 'non-watcher must NOT see stormTarget');
  assert.equal(Object.hasOwn(watcherView, 'stormTarget'), false, 'raw stormTarget key must never remain');
  assertNoSecretKeys(watcherView);
  assertNoSecretKeys(defenderView);
});

test('3.5 Caravan anti-fog: own hand/contracts visible, opponent secret contracts & deck absent', () => {
  const adapter = createNodeTurnAdapter('caravan');
  adapter.init(TEST_SEED);

  for (let step = 0; step < 20; step += 1) {
    const meta = adapter.getMetaInfo();
    if (meta.done) break;
    const v0 = adapter.projectForSeat('S0');
    const v1 = adapter.projectForSeat('S1');
    const s0Own = v0.players.find((p) => (p.botId || p.seatId) === 'S0');
    assert.ok(Array.isArray(s0Own.hand), 'S0 must see own hand');
    assert.ok(Array.isArray(s0Own.contracts) && s0Own.contracts.length >= 1, 'S0 must see own contracts');

    for (const c of s0Own.contracts) {
      const cid = typeof c === 'string' ? c : (c && c.id);
      if (cid) {
        assert.ok(!JSON.stringify(v1).includes(cid), `S1 leaked S0 secret contract "${cid}"`);
      }
    }

    for (const seat of meta.seats) {
      const v = adapter.projectForSeat(seat);
      assertSecretsAbsentFromView('caravan', seat, v, adapter.getHiddenSecrets(seat), `step=${step}`);
      for (const p of v.players) {
        const pid = p.botId || p.seatId;
        if (pid !== seat) {
          assert.equal(Object.hasOwn(p, 'hand'), false, `${seat} must NOT see ${pid} hand`);
          assert.equal(Object.hasOwn(p, 'contracts'), false, `${seat} must NOT see ${pid} contracts`);
          assert.equal(typeof p.handCount, 'number');
          assert.equal(typeof p.contractCount, 'number');
        }
      }
    }
    assert.ok(adapter.stepAi().ok);
  }
});

test('3.6 Rails anti-fog: private tickets/hands & active-seat-only draft offer', () => {
  const adapter = createNodeTurnAdapter('rails');
  adapter.init(TEST_SEED);

  let sawDraftIsolation = false;
  for (let step = 0; step < 20; step += 1) {
    const meta = adapter.getMetaInfo();
    if (meta.done) break;
    const active = meta.activeSeats[0];
    for (const seat of meta.seats) {
      const v = adapter.projectForSeat(seat);
      assertSecretsAbsentFromView('rails', seat, v, adapter.getHiddenSecrets(seat), `step=${step}`);
      if (v.phase === 'draft' || v.phase === 'keep') {
        if (seat === active && Array.isArray(v.offer) && v.offer.length > 0) {
          sawDraftIsolation = true;
        } else if (seat !== active) {
          assert.ok(v.offer === null || v.offer === undefined || (Array.isArray(v.offer) && v.offer.length === 0),
            `rails ${seat} must NOT see ${active}'s draft offer`);
        }
      }
      for (const p of v.players) {
        const pid = p.botId || p.seatId;
        if (pid !== seat) {
          assert.equal(Object.hasOwn(p, 'hand'), false, `rails ${seat} must NOT see ${pid} hand`);
          assert.equal(Object.hasOwn(p, 'tickets'), false, `rails ${seat} must NOT see ${pid} tickets`);
        }
      }
    }
    assert.ok(adapter.stepAi().ok);
  }
  assert.equal(sawDraftIsolation, true, 'expected to verify rails draft offer isolation');
});

test('3.7 Public tactical games (tycoon, zuma, tank-code-as-policy) strip internals & tank pending sealed orders', () => {
  for (const gameId of ['tycoon', 'zuma', 'tank-code-as-policy']) {
    const adapter = createNodeTurnAdapter(gameId);
    const init = adapter.init(TEST_SEED);
    const v = adapter.projectForSeat(init.seats[0]);
    assertSecretsAbsentFromView(gameId, init.seats[0], v, adapter.getHiddenSecrets(init.seats[0]), 'init');
    assert.equal(Object.hasOwn(v, 'seed'), false);
    assert.equal(Object.hasOwn(v, 'rngState'), false);
    assert.equal(Object.hasOwn(v, 'rawState'), false);
  }

  // Tank sealed simultaneous submission check: S0 submits while S1 has NOT submitted yet
  const tank = createNodeTurnAdapter('tank-code-as-policy');
  tank.init(TEST_SEED);
  const s0Legal = tank.getLegalActions('S0');
  assert.ok(s0Legal.length > 0);
  const step0 = tank.step('S0', s0Legal[0].action, { viewerSeat: 'S1' });
  assert.equal(step0.ok, true);
  assert.equal(Object.hasOwn(step0.view, 'pending'), false, 'tank must not expose pending sealed orders');
  assertNoSecretKeys(step0.view);
  assertNoForbiddenRecursive(step0.view, 'tank mid-batch S1 view');
  // Explicit tank-only recursive check for `pending` key anywhere in view
  assert.ok(!/"pending"\s*:/.test(JSON.stringify(step0.view)), 'tank view must not contain nested pending key');
});

test('3.8 Zero-private-info spectator mode across ALL 9 games (projectForSeat + HTTP ?seat=spectator)', async (t) => {
  const { baseUrl } = await startTestServer(t);

  // Direct projectForSeat spectator check (both 3-arg and 2-arg forms) on synthetic hidden state
  const synthHidden = {
    gameId: 'lantern-watch',
    seats: ['S0', 'S1', 'S2'],
    done: false,
    tick: 12,
    stepIndex: 1,
    state: { seed: 999999 },
    getRawViewForSeat() {
      return {
        game: 'lantern-watch',
        round: 1,
        rounds: 3,
        phase: 'storm',
        watchmanBotId: 'S0',
        currentBotId: 'S0',
        candidates: [{ id: 'north', label: '北塔', needed: 2, tower: 0 }],
        towers: [{ id: 'north', index: 0, label: '北塔', isCandidate: true }],
        lampsAvailable: 2,
        stormTarget: 'SECRET_STORM_TARGET',
        storm_target: 'SECRET_STORM_TARGET_SNAKE',
        hidden_cards: ['♠A', '♥K'],
        private_bids: { S0: 9 },
        players: [
          { botId: 'S0', score: 0, isWatchman: true, deployed: true, lamps: [{ tower: 0, count: 2 }] },
          { botId: 'S1', score: 0, isWatchman: false, deployed: true, lamps: [{ tower: 1, count: 2 }] },
          { botId: 'S2', score: 0, isWatchman: false, deployed: false, lamps: null },
        ],
        lastRound: null,
        result: null,
      };
    },
  };
  for (const specView of [
    projectForSeat('lantern-watch', synthHidden, SPECTATOR_SEAT),
    projectForSeat(synthHidden, SPECTATOR_SEAT),
  ]) {
    assert.equal(specView.viewerSeat, 'spectator');
    assert.equal(specView.self, null);
    assert.equal(specView.viewerIsWatchman, false);
    assert.equal(specView.antiFog.spectator, true);
    assert.deepEqual(specView.antiFog.hiddenSeatsProtected, ['S0', 'S1', 'S2']);
    for (const p of specView.players) {
      assert.equal(p.isSelf, false);
      assert.equal(Object.hasOwn(p, 'lamps'), false);
    }
    const serialized = JSON.stringify(specView);
    assert.ok(!serialized.includes('SECRET_STORM_TARGET'));
    assert.ok(!serialized.includes('♠A'));
    assertNoSecretKeys(specView);
  }
  assert.throws(() => projectForSeat('lantern-watch', synthHidden, 'S999'), { code: 'INVALID_SEAT' });

  // HTTP ?seat=spectator across ALL 9 games
  const PRIVATE_PLAYER_FIELDS = [
    'hand',
    'purse',
    'remaining',
    'favor',
    'favorLabel',
    'favorLabelEn',
    'value',
    'pendingBid',
    'contracts',
    'tickets',
    'lamps',
    'hidden_cards',
    'private_bids',
    'storm_target',
  ];

  for (const gameId of EXPECTED_GAME_IDS) {
    const createRes = await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/rooms', {
      body: { game_id: gameId, seed: TEST_SEED, viewer_seat: 'S0' },
    });
    assert.equal(createRes.status, 201, `${gameId}: create failed`);
    const roomId = createRes.json.roomId;

    // Collect every seat's private cards/contracts/purses/tickets BEFORE checking spectator
    const privateTokens = new Set();
    if (gameId === 'doudizhu') {
      for (const s of createRes.json.seats) {
        const sv = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${roomId}?seat=${s}`);
        assert.equal(sv.status, 200);
        assert.equal(sv.json.view.self.hand.length, 17, `doudizhu ${s} should hold 17 cards`);
        for (const card of sv.json.view.self.hand) privateTokens.add(card);
      }
      assert.equal(privateTokens.size, 51, 'expected 51 unique private cards across S0/S1/S2');
    } else if (gameId === 'caravan') {
      for (const s of createRes.json.seats) {
        const sv = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${roomId}?seat=${s}`);
        for (const ct of sv.json.view.self.contracts) {
          if (ct && ct.id) privateTokens.add(ct.id);
        }
      }
    }

    const specRes = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${roomId}?seat=spectator`);
    assert.equal(specRes.status, 200, `${gameId}: GET ?seat=spectator failed: ${specRes.text}`);
    assert.equal(specRes.json.viewerSeat, 'spectator', `${gameId}: viewerSeat must be spectator`);
    assert.equal(specRes.json.view.viewerSeat, 'spectator', `${gameId}: view.viewerSeat must be spectator`);
    assert.equal(specRes.json.view.self, null, `${gameId}: spectator view.self must be null (no hand array)`);
    assert.deepEqual(specRes.json.legalActions, [], `${gameId}: spectator legalActions must be empty`);
    assert.equal(specRes.json.view.antiFog.spectator, true);
    assertValidTelemetry(specRes.json.telemetry, `${gameId} spectator telemetry`);
    assertNoSecretKeys(specRes.json.view);
    assertNoForbiddenRecursive(specRes.json.view, `${gameId} spectator view`);
    assertNoPathOrBannedLabels(specRes.text, `${gameId} spectator HTTP`);

    if (HIDDEN_INFO_GAMES.has(gameId)) {
      assert.deepEqual(specRes.json.view.antiFog.hiddenSeatsProtected, specRes.json.seats);
      assert.equal(Object.hasOwn(specRes.json.view, 'offer'), false, `${gameId}: spectator must not see draft offer`);
      for (const p of specRes.json.view.players) {
        assert.equal(p.isSelf, false, `${gameId}: spectator player ${p.seatId} isSelf must be false`);
        for (const field of PRIVATE_PLAYER_FIELDS) {
          assert.equal(Object.hasOwn(p, field), false, `${gameId}: spectator leaked ${p.seatId}.${field}`);
        }
      }
    }

    if (gameId === 'doudizhu') {
      assert.deepEqual(specRes.json.view.bottom, [], 'doudizhu spectator pre-bid bottom must be empty');
      assert.equal(specRes.json.view.bottomCount, 3);
      for (const p of specRes.json.view.players) {
        assert.equal(p.handCount, 17, 'doudizhu spectator should see public card count 17');
      }
      for (const card of privateTokens) {
        assert.ok(!specRes.text.includes(JSON.stringify(card)), `doudizhu spectator leaked private card ${card}`);
      }
    }
    if (gameId === 'caravan') {
      for (const cid of privateTokens) {
        assert.ok(!specRes.text.includes(JSON.stringify(cid)), `caravan spectator leaked contract ${cid}`);
      }
    }

    // Also verify creating a room directly with viewer_seat: 'spectator'
    if (gameId === 'doudizhu') {
      const specRoom = await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/rooms', {
        body: { game_id: 'doudizhu', seed: TEST_SEED, viewer_seat: 'spectator' },
      });
      assert.equal(specRoom.status, 201);
      assert.equal(specRoom.json.viewerSeat, 'spectator');
      assert.equal(specRoom.json.view.self, null);
      assert.deepEqual(specRoom.json.legalActions, []);
    }
  }
});

test('3.9 Unknown/invalid seat IDs rejected explicitly with HTTP 400 INVALID_SEAT (no S0 fallback)', async (t) => {
  const { baseUrl } = await startTestServer(t);

  const created = await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/rooms', {
    body: { game_id: 'doudizhu', seed: TEST_SEED, viewer_seat: 'S0' },
  });
  assert.equal(created.status, 201);
  const roomId = created.json.roomId;

  // GET room?seat=S999 / empty / invalid strings -> 400 INVALID_SEAT
  for (const badQuery of ['seat=S999', 'seat=', 'seat=admin', 'seat=SPECTATOR', 'seat=__proto__']) {
    const res = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${roomId}?${badQuery}`);
    assert.equal(res.status, 400, `Expected 400 for ?${badQuery}, got ${res.status}: ${res.text}`);
    assert.equal(res.json.ok, false);
    assert.equal(res.json.code, 'INVALID_SEAT');
    assert.equal(res.json.error, 'INVALID_SEAT');
    assert.equal(Object.hasOwn(res.json, 'view'), false, `400 response for ?${badQuery} must not include view`);
  }

  // POST /rooms with invalid viewer_seat -> 400 INVALID_SEAT and does NOT allocate a room
  const beforeRooms = await httpRequest(baseUrl, 'GET', '/api/v3/node-arena/rooms');
  const badCreate = await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/rooms', {
    body: { game_id: 'doudizhu', seed: TEST_SEED, viewer_seat: 'S999' },
  });
  assert.equal(badCreate.status, 400);
  assert.equal(badCreate.json.code, 'INVALID_SEAT');
  assert.equal(badCreate.json.error, 'INVALID_SEAT');
  const afterRooms = await httpRequest(baseUrl, 'GET', '/api/v3/node-arena/rooms');
  assert.equal(afterRooms.json.count, beforeRooms.json.count, 'failed createRoom must not leak room entry');

  // POST /step with invalid viewer_seat or acting as spectator -> 400 INVALID_SEAT
  const badStepViewer = await httpRequest(baseUrl, 'POST', `/api/v3/node-arena/rooms/${roomId}/step`, {
    body: { seat_id: 'S0', action: created.json.legalActions[0].action, viewer_seat: 'S999' },
  });
  assert.equal(badStepViewer.status, 400);
  assert.equal(badStepViewer.json.code, 'INVALID_SEAT');
  assert.equal(badStepViewer.json.error, 'INVALID_SEAT');

  const badStepSpectator = await httpRequest(baseUrl, 'POST', `/api/v3/node-arena/rooms/${roomId}/step`, {
    body: { seat_id: 'spectator', action: created.json.legalActions[0].action, viewer_seat: 'spectator' },
  });
  assert.equal(badStepSpectator.status, 400);
  assert.equal(badStepSpectator.json.code, 'INVALID_SEAT');
  assert.equal(badStepSpectator.json.error, 'INVALID_SEAT');

  // POST /auto with invalid viewer_seat -> 400 INVALID_SEAT
  const badAuto = await httpRequest(baseUrl, 'POST', `/api/v3/node-arena/rooms/${roomId}/auto`, {
    body: { steps: 1, viewer_seat: 'S999' },
  });
  assert.equal(badAuto.status, 400);
  assert.equal(badAuto.json.code, 'INVALID_SEAT');
  assert.equal(badAuto.json.error, 'INVALID_SEAT');

  // GET /replay?seat=S999 -> 400 INVALID_SEAT
  const badReplaySeat = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${roomId}/replay?seat=S999`);
  assert.equal(badReplaySeat.status, 400);
  assert.equal(badReplaySeat.json.code, 'INVALID_SEAT');
  assert.equal(badReplaySeat.json.error, 'INVALID_SEAT');
});

test('3.10 Sealed-Bid & hidden-action redaction in replayTail and /replay until round resolves', async (t) => {
  // Direct unit checks for sanitizeActionForPublicLog across hidden-action games
  assert.equal(
    sanitizeActionForPublicLog('sealed-bid', { id: 'bid_6', type: 'bid', amount: 6 }, 'auction', 'bid', '出价 6'),
    'bid_redacted'
  );
  assert.equal(
    sanitizeActionForPublicLog('sealed-bid', 'bid_12', 'auction', '', ''),
    'bid_redacted'
  );
  assert.equal(
    sanitizeActionForPublicLog('sealed-bid', { id: 'pass', type: 'pass' }, 'auction', 'pass', '放弃'),
    'pass'
  );
  assert.equal(
    sanitizeActionForPublicLog('lantern-watch', { id: 's1', type: 'storm', tower: 1 }, 'storm', 'storm', '风暴落在东塔'),
    'action_hidden'
  );
  assert.equal(
    sanitizeActionForPublicLog('lantern-watch', { id: 'd3', type: 'deploy' }, 'deploy', 'deploy', '2 盏罩北塔'),
    'deploy(sealed)'
  );
  assert.equal(
    sanitizeActionForPublicLog('caravan', { id: 'a7', type: 'contract' }, 'play', 'contract', '加接了 1 张密契'),
    'action_hidden'
  );

  const { baseUrl } = await startTestServer(t);

  // 1) Sealed-bid: S0 bids bid_6 mid-round -> redacted in replayTail & /replay until lot 0 resolves!
  const sbCreate = await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/rooms', {
    body: { game_id: 'sealed-bid', seed: TEST_SEED, viewer_seat: 'S0' },
  });
  assert.equal(sbCreate.status, 201);
  const sbRoomId = sbCreate.json.roomId;
  assert.equal(sbCreate.json.activeSeats[0], 'S0');

  const bid6Step = await httpRequest(baseUrl, 'POST', `/api/v3/node-arena/rooms/${sbRoomId}/step`, {
    body: {
      seat_id: 'S0',
      action: { id: 'bid_6', type: 'bid', amount: 6 },
      thought_summary: 'secret bid_6 for jade favor',
      viewer_seat: 'S1',
    },
  });
  assert.equal(bid6Step.status, 200, `sealed-bid S0 bid_6 failed: ${bid6Step.text}`);
  assert.equal(bid6Step.json.appliedAction, 'bid_redacted', 'step response to S1 must redact S0 bid');
  assert.equal(bid6Step.json.replayTail[0].action, 'bid_redacted');
  assert.ok(!JSON.stringify(bid6Step.json.replayTail).includes('bid_6'));
  assert.ok(!JSON.stringify(bid6Step.json.replayTail).includes('jade'));

  // Mid-round GET room?seat=S1 & ?seat=spectator & /replay MUST NOT leak bid_6!
  const s1Mid = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${sbRoomId}?seat=S1`);
  assert.equal(s1Mid.status, 200);
  assert.equal(s1Mid.json.replayTail.length, 1);
  assert.equal(s1Mid.json.replayTail[0].seat_id, 'S0');
  assert.equal(s1Mid.json.replayTail[0].action, 'bid_redacted');
  assert.ok(!JSON.stringify(s1Mid.json.replayTail).includes('bid_6'), 'GET ?seat=S1 replayTail leaked bid_6 before reveal!');
  assert.ok(!JSON.stringify(s1Mid.json.summary.publicLog).includes('出价 6'), 'GET ?seat=S1 publicLog leaked 出价 6 before reveal!');

  const specMid = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${sbRoomId}?seat=spectator`);
  assert.equal(specMid.status, 200);
  assert.equal(specMid.json.view.self, null);
  assert.deepEqual(specMid.json.legalActions, []);
  assert.equal(specMid.json.replayTail[0].action, 'bid_redacted');
  assert.ok(!JSON.stringify(specMid.json.replayTail).includes('bid_6'));

  const replayMid = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${sbRoomId}/replay`);
  assert.equal(replayMid.status, 200);
  assert.ok(!replayMid.text.includes('bid_6'), 'GET /replay leaked bid_6 before round reveal!');
  assert.ok(!replayMid.text.includes('jade'), 'GET /replay leaked private thought before round reveal!');
  const parsedMid = parseAndValidateReplayV2(replayMid.text, 'sealed-bid', { expectSeedOmitted: true });
  assert.equal(parsedMid.events[0].action, 'bid_redacted');

  // Now S1 and S2 pass -> lot 0 resolves! Exact bid_6 is revealed ONLY AFTER round resolves.
  const s1Pass = await httpRequest(baseUrl, 'POST', `/api/v3/node-arena/rooms/${sbRoomId}/step`, {
    body: { seat_id: 'S1', action: 'pass', viewer_seat: 'S1' },
  });
  assert.equal(s1Pass.status, 200);
  // Still mid-round (S2 has not acted yet) -> STILL redacted!
  assert.equal(s1Pass.json.replayTail[0].action, 'bid_redacted');

  const s2Pass = await httpRequest(baseUrl, 'POST', `/api/v3/node-arena/rooms/${sbRoomId}/step`, {
    body: { seat_id: 'S2', action: 'pass', viewer_seat: 'S1' },
  });
  assert.equal(s2Pass.status, 200);
  assert.equal(s2Pass.json.view.awards.length, 1, 'lot 0 should now be resolved/awarded');
  assert.equal(s2Pass.json.replayTail[0].action, 'bid_6', 'resolved lot 0 bid should now be revealed in replayTail');
  assert.ok(!s2Pass.json.replayTail[0].thought_summary.includes('jade'), 'private manual thought must remain redacted');

  const replayAfter = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${sbRoomId}/replay`);
  assert.equal(replayAfter.status, 200);
  const parsedAfter = parseAndValidateReplayV2(replayAfter.text, 'sealed-bid', { expectSeedOmitted: true });
  assert.equal(parsedAfter.events[0].action, 'bid_6', 'resolved lot 0 bid should now be revealed in /replay');

  // Lot 1 begins: active seat bids bid_4 mid-round -> lot 0 stays bid_6, lot 1 is bid_redacted!
  const lot1Active = s2Pass.json.activeSeats[0];
  const lot1Bid = await httpRequest(baseUrl, 'POST', `/api/v3/node-arena/rooms/${sbRoomId}/step`, {
    body: { seat_id: lot1Active, action: { id: 'bid_4', type: 'bid', amount: 4 }, viewer_seat: 'spectator' },
  });
  assert.equal(lot1Bid.status, 200);
  assert.equal(lot1Bid.json.replayTail[0].action, 'bid_6');
  assert.equal(lot1Bid.json.replayTail[lot1Bid.json.replayTail.length - 1].action, 'bid_redacted');
  const replayLot1Mid = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${sbRoomId}/replay`);
  assert.ok(!replayLot1Mid.text.includes('bid_4'), 'active lot 1 bid_4 must stay redacted until lot 1 resolves');

  // 2) Tank simultaneous sealed orders: mid-batch redacted, post-batch revealed
  const tankCreate = await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/rooms', {
    body: { game_id: 'tank-code-as-policy', seed: TEST_SEED, viewer_seat: 'S0' },
  });
  assert.equal(tankCreate.status, 201);
  const tankRoomId = tankCreate.json.roomId;
  const s0Order = tankCreate.json.legalActions[0].action;
  const tankStep0 = await httpRequest(baseUrl, 'POST', `/api/v3/node-arena/rooms/${tankRoomId}/step`, {
    body: { seat_id: 'S0', action: s0Order, viewer_seat: 'S1' },
  });
  assert.equal(tankStep0.status, 200);
  assert.equal(tankStep0.json.appliedAction, 'action_hidden');
  assert.equal(tankStep0.json.replayTail[0].action, 'action_hidden');
  const tankReplayMid = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${tankRoomId}/replay`);
  assert.ok(!tankReplayMid.text.includes(s0Order), 'tank mid-batch /replay must not leak S0 sealed order');

  const tankS1View = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${tankRoomId}?seat=S1`);
  const s1Order = tankS1View.json.legalActions[0].action;
  const tankStep1 = await httpRequest(baseUrl, 'POST', `/api/v3/node-arena/rooms/${tankRoomId}/step`, {
    body: { seat_id: 'S1', action: s1Order, viewer_seat: 'S1' },
  });
  assert.equal(tankStep1.status, 200);
  assert.equal(tankStep1.json.replayTail[0].action, s0Order, 'tank S0 order should reveal once batch resolves');

  // 3) Caravan private contract action redacted in replayTail & /replay while match is active
  const carCreate = await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/rooms', {
    body: { game_id: 'caravan', seed: TEST_SEED, viewer_seat: 'S0' },
  });
  assert.equal(carCreate.status, 201);
  const contractAct = carCreate.json.legalActions.find((a) => a.kind === 'contract' || a.action?.type === 'contract');
  assert.ok(contractAct, 'caravan initial legal actions should include drawing a private contract');
  const carStep = await httpRequest(baseUrl, 'POST', `/api/v3/node-arena/rooms/${carCreate.json.roomId}/step`, {
    body: { seat_id: 'S0', action: contractAct.action, thought_summary: 'secret contract route', viewer_seat: 'S1' },
  });
  assert.equal(carStep.status, 200);
  assert.equal(carStep.json.replayTail[0].action, 'action_hidden');
  assert.ok(!carStep.json.replayTail[0].thought_summary.includes('secret contract'));
  const carReplay = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${carCreate.json.roomId}/replay`);
  assert.equal(parseAndValidateReplayV2(carReplay.text, 'caravan', { expectSeedOmitted: true }).events[0].action, 'action_hidden');
});

// ===========================================================================
// 4. TTL Eviction, LRU Cap & <5MB/room Memory Bound
// ===========================================================================

test('4.1 RoomManager TTL eviction, LRU maxRooms cap, sweep timer disposal & autoStep bounds', () => {
  let fakeNow = 1_700_000_000_000;
  const rm = new RoomManager({
    ttlMs: 60_000,
    maxRooms: 3,
    sweepIntervalMs: 60_000,
    nowFn: () => fakeNow,
  });

  const r1 = rm.createRoom({ gameId: 'doudizhu', seed: 101 });
  fakeNow += 1000;
  const r2 = rm.createRoom({ gameId: 'zuma', seed: 102 });
  fakeNow += 1000;
  const r3 = rm.createRoom({ gameId: 'tycoon', seed: 103 });
  assert.equal(rm.getStats().count, 3);

  // Touch r1 so r2 becomes the least-recently-used room
  fakeNow += 1000;
  assert.ok(rm.getRoom(r1.roomId));

  // Creating r4 must evict r2 (LRU), keeping r1 and r3
  fakeNow += 1000;
  const r4 = rm.createRoom({ gameId: 'mahjong', seed: 104 });
  assert.equal(rm.getStats().count, 3);
  assert.equal(rm.getRoom(r2.roomId), null, 'LRU room r2 should be evicted');
  assert.ok(rm.getRoom(r1.roomId), 'recently touched r1 should survive');
  assert.ok(rm.getRoom(r3.roomId), 'r3 should survive');
  assert.ok(rm.getRoom(r4.roomId), 'r4 should exist');

  // autoStepRoom invalid steps check & clamping check
  assert.throws(() => rm.autoStepRoom(r1.roomId, { steps: 'bad' }), { code: 'INVALID_STEPS' });
  const autoRes = rm.autoStepRoom(r1.roomId, { steps: 3 });
  assert.equal(autoRes.ok, true);
  assert.ok(autoRes.stepsExecuted >= 1 && autoRes.stepsExecuted <= 3);

  // Advance clock past TTL of r3 and r4 (not r1? wait r1 was touched before r4, so all expire after +61s)
  fakeNow += 61_000;
  assert.equal(rm.getRoom(r1.roomId), null, 'expired room must return null on getRoom()');
  assert.equal(rm.getRoomView(r3.roomId), null, 'expired room must return null on getRoomView()');
  const evicted = rm.sweepExpired();
  assert.ok(evicted.includes(r4.roomId), 'sweepExpired should evict remaining expired room r4');
  assert.equal(rm.getStats().count, 0);
  assert.ok(rm.getStats().evictedCount >= 4);

  rm.dispose();
});

test('4.2 Strict <5MB/room across all 9 active rooms + replay stress + tight maxBytesPerRoom enforcement', (t) => {
  const rm = new RoomManager({ maxRooms: 16, maxBytesPerRoom: FIVE_MB });
  const sizes = {};

  for (const gameId of EXPECTED_GAME_IDS) {
    const room = rm.createRoom({ gameId, seed: TEST_SEED });
    const auto = rm.autoStepRoom(room.roomId, { steps: 20 });
    assert.equal(auto.ok, true);
    assert.ok(auto.byteSize < FIVE_MB, `${gameId} byteSize ${auto.byteSize} >= 5MB`);
    sizes[gameId] = auto.byteSize;
  }
  t.diagnostic(`room_bytes_after_20_steps=${JSON.stringify(sizes)}`);

  const stats = rm.getStats();
  assert.equal(stats.count, 9);
  assert.ok(stats.totalBytes < 9 * FIVE_MB);
  rm.dispose();

  // Stress test long replay on largest game state (10-seat tank) with strict cap
  const tightCap = 128 * 1024;
  const rmTight = new RoomManager({ maxBytesPerRoom: tightCap });
  const big = rmTight.createRoom({ gameId: 'tank-code-as-policy', seed: ALT_SEED, seatCount: 6 });
  for (let i = 0; i < 4; i += 1) {
    const r = rmTight.autoStepRoom(big.roomId, { steps: 10 });
    assert.ok(r.byteSize < tightCap, `byteSize ${r.byteSize} exceeded tight cap ${tightCap}`);
    if (r.done) break;
  }
  rmTight.dispose();

  // Tight 16KB cap on 10-seat tank must throw ROOM_MEMORY_LIMIT once physics state grows past cap
  const tinyCap = 16 * 1024;
  const rmTiny = new RoomManager({ maxBytesPerRoom: tinyCap });
  let hitLimit = false;
  try {
    const tinyRoom = rmTiny.createRoom({ gameId: 'tank-code-as-policy', seed: TEST_SEED, seatCount: 10 });
    for (let i = 0; i < 6; i += 1) {
      rmTiny.autoStepRoom(tinyRoom.roomId, { steps: 10 });
    }
  } catch (err) {
    assert.equal(err.code, 'ROOM_MEMORY_LIMIT');
    hitLimit = true;
  } finally {
    rmTiny.dispose();
  }
  assert.equal(hitLimit, true, 'expected ROOM_MEMORY_LIMIT when 10-seat tank state exceeds 16KB cap');

  // Verify measured sizes are strictly well under 5MB (sanity: <512KB each)
  for (const [gameId, bytes] of Object.entries(sizes)) {
    assert.ok(bytes > 0 && bytes < 512 * 1024, `Unexpected room byteSize for ${gameId}: ${bytes}`);
  }
});

// ===========================================================================
// 5. HTTP Routes End-to-End (/api/v3/node-arena/*)
// ===========================================================================

test('5.1 HTTP routes E2E: CRUD, cross-seat zero-leak, step, auto, replay v2, sweep, errors & passthrough', async (t) => {
  let fakeNow = 1_800_000_000_000;
  const { baseUrl } = await startTestServer(t, {
    ttlMs: 30_000,
    nowFn: () => fakeNow,
  });

  // Pass-through for unrelated routes
  const other = await httpRequest(baseUrl, 'GET', '/api/v3/pve/health');
  assert.equal(other.status, 404);
  assert.equal(other.json.passthrough, true);

  // OPTIONS preflight
  const opt = await httpRequest(baseUrl, 'OPTIONS', '/api/v3/node-arena/games');
  assert.equal(opt.status, 204);
  assert.equal(opt.headers['x-content-type-options'], 'nosniff');

  // GET /games
  const gamesRes = await httpRequest(baseUrl, 'GET', '/api/v3/node-arena/games');
  assert.equal(gamesRes.status, 200);
  assert.equal(gamesRes.json.count, 9);
  assert.equal(gamesRes.json.games.every((g) => g.score_mode === 'node_authoritative'), true);
  assertNoPathOrBannedLabels(gamesRes.text, 'GET /games');

  // GET /games/:id + 404 unknown + 405 wrong method
  const singleRes = await httpRequest(baseUrl, 'GET', '/api/v3/node-arena/games/doudizhu');
  assert.equal(singleRes.status, 200);
  assert.equal(singleRes.json.game.game_id, 'doudizhu');
  assert.equal((await httpRequest(baseUrl, 'GET', '/api/v3/node-arena/games/nope')).status, 404);
  assert.equal((await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/games')).status, 405);

  // Create & verify cross-seat anti-fog over HTTP for all 6 hidden-info games + tank
  for (const gameId of ['mahjong', 'doudizhu', 'sealed-bid', 'lantern-watch', 'caravan', 'rails', 'tank-code-as-policy']) {
    const createRes = await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/rooms', {
      body: { game_id: gameId, seed: TEST_SEED, viewer_seat: 'S0' },
    });
    assert.equal(createRes.status, 201, `${gameId} create status`);
    assertNoPathOrBannedLabels(createRes.text, `POST /rooms ${gameId}`);
    assertNoForbiddenRecursive(createRes.json.view, `POST /rooms ${gameId} view`);
    const roomId = createRes.json.roomId;

    const v0Res = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${roomId}?seat=S0`);
    const v1Res = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${roomId}?seat=S1`);
    assert.equal(v0Res.status, 200);
    assert.equal(v1Res.status, 200);
    assertNoPathOrBannedLabels(v0Res.text, `GET room S0 ${gameId}`);
    assertNoPathOrBannedLabels(v1Res.text, `GET room S1 ${gameId}`);
    assertNoForbiddenRecursive(v0Res.json.view, `GET room S0 ${gameId} view`);
    assertNoForbiddenRecursive(v1Res.json.view, `GET room S1 ${gameId} view`);

    // Cross-seat check for private own hand/contracts/purse/favor
    if (gameId === 'mahjong' || gameId === 'doudizhu' || gameId === 'caravan' || gameId === 'rails') {
      const s0InS1 = v1Res.json.view.players.find((p) => (p.botId || p.seatId) === 'S0');
      assert.equal(Object.hasOwn(s0InS1, 'hand'), false, `HTTP ${gameId}: S1 leaked S0 hand`);
      if (gameId === 'caravan') {
        assert.equal(Object.hasOwn(s0InS1, 'contracts'), false, 'HTTP caravan: S1 leaked S0 contracts');
      }
      if (gameId === 'rails') {
        assert.equal(Object.hasOwn(s0InS1, 'tickets'), false, 'HTTP rails: S1 leaked S0 tickets');
      }
    }
    if (gameId === 'tank-code-as-policy') {
      assert.ok(!/"pending"\s*:/.test(JSON.stringify(v0Res.json.view)), 'HTTP tank: nested pending key leaked');
      assert.ok(!/"pending"\s*:/.test(JSON.stringify(v1Res.json.view)), 'HTTP tank: nested pending key leaked');
    }
    if (gameId === 'sealed-bid') {
      const s0InS0 = v0Res.json.view.players.find((p) => (p.botId || p.seatId) === 'S0');
      const s0InS1 = v1Res.json.view.players.find((p) => (p.botId || p.seatId) === 'S0');
      assert.equal(typeof s0InS0.purse, 'number', 'HTTP sealed-bid: S0 must see own purse');
      assert.equal(typeof s0InS0.favor, 'string', 'HTTP sealed-bid: S0 must see own favor');
      assert.equal(Object.hasOwn(s0InS1, 'purse'), false, 'HTTP sealed-bid: S1 leaked S0 purse');
      assert.equal(Object.hasOwn(s0InS1, 'favor'), false, 'HTTP sealed-bid: S1 leaked S0 favor');
      assert.equal(typeof s0InS1.hasBid, 'boolean', 'HTTP sealed-bid: S1 should see hasBid boolean');
    }

    // Step 1 action via POST /step
    const activeSeat = v0Res.json.activeSeats[0];
    const seatViewForAct = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${roomId}?seat=${activeSeat}`);
    const legal = seatViewForAct.json.legalActions;
    assert.ok(legal.length > 0, `HTTP ${gameId}: expected legal actions`);
    const stepRes = await httpRequest(baseUrl, 'POST', `/api/v3/node-arena/rooms/${roomId}/step`, {
      body: { seat_id: activeSeat, action: legal[0].action, viewer_seat: 'S0' },
    });
    assert.equal(stepRes.status, 200, `HTTP ${gameId} step failed: ${stepRes.text}`);
    assertNoPathOrBannedLabels(stepRes.text, `POST /step ${gameId}`);
    assertNoForbiddenRecursive(stepRes.json.view, `POST /step ${gameId} view`);

    // Auto 4 steps via POST /auto
    const autoRes = await httpRequest(baseUrl, 'POST', `/api/v3/node-arena/rooms/${roomId}/auto`, {
      body: { steps: 4, viewer_seat: 'S0' },
    });
    assert.equal(autoRes.status, 200, `HTTP ${gameId} auto failed: ${autoRes.text}`);
    assertNoPathOrBannedLabels(autoRes.text, `POST /auto ${gameId}`);
    assertNoForbiddenRecursive(autoRes.json.view, `POST /auto ${gameId} view`);

    // GET /replay
    const replayRes = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${roomId}/replay`);
    assert.equal(replayRes.status, 200);
    assert.match(replayRes.headers['content-type'] || '', /application\/x-ndjson/);
    assert.match(replayRes.headers['content-disposition'] || '', /attachment; filename=/);
    parseAndValidateReplayV2(replayRes.text, gameId, { expectSeedOmitted: true });

    // DELETE /rooms/:id -> subsequent GET returns 404
    const delRes = await httpRequest(baseUrl, 'DELETE', `/api/v3/node-arena/rooms/${roomId}`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.json.deleted, true);
    const afterDel = await httpRequest(baseUrl, 'GET', `/api/v3/node-arena/rooms/${roomId}`);
    assert.equal(afterDel.status, 404);
  }

  // Sweep expired rooms over HTTP
  const expRoom = await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/rooms', {
    body: { game_id: 'zuma', seed: 55 },
  });
  assert.equal(expRoom.status, 201);
  fakeNow += 31_000;
  const sweepRes = await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/sweep');
  assert.equal(sweepRes.status, 200);
  assert.ok(sweepRes.json.evicted.includes(expRoom.json.roomId));

  // Error handling checks: 400 bad JSON, 400 missing game_id, 404 unknown room, 413 >1MB body
  assert.equal((await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/rooms', { rawBody: '{bad json' })).status, 400);
  assert.equal((await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/rooms', { body: {} })).status, 400);
  assert.equal((await httpRequest(baseUrl, 'GET', '/api/v3/node-arena/rooms/rm_doesnotexist')).status, 404);
  assert.equal((await httpRequest(baseUrl, 'GET', '/api/v3/node-arena/rooms/bad!id')).status, 400);

  const bigBody = JSON.stringify({ game_id: 'zuma', pad: 'x'.repeat(1024 * 1024 + 512) });
  const bigRes = await httpRequest(baseUrl, 'POST', '/api/v3/node-arena/rooms', { rawBody: bigBody });
  assert.equal(bigRes.status, 413);
  assert.equal(bigRes.json.code, 'BODY_TOO_LARGE');
});

// ===========================================================================
// 6. Frontend Classic IIFE Contract Check (vm sandbox)
// ===========================================================================

test('6.1 js/v3-node-arena.js loads cleanly in vm sandbox & registers window.MotionArenaV3.nodeArena', () => {
  const scriptPath = path.join(REPO_ROOT, 'js/v3-node-arena.js');
  const code = fs.readFileSync(scriptPath, 'utf8');

  assertNoPathOrBannedLabels(code, 'js/v3-node-arena.js');

  const store = new Map();
  const makeElem = () => ({
    style: {},
    dataset: {},
    children: [],
    className: '',
    textContent: '',
    innerHTML: '',
    attributes: new Map(),
    setAttribute(k, v) { this.attributes.set(k, String(v)); },
    getAttribute(k) { return this.attributes.get(k) ?? null; },
    removeAttribute(k) { this.attributes.delete(k); },
    appendChild(c) { this.children.push(c); return c; },
    removeChild() {},
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    getBoundingClientRect() { return { width: 800, height: 600, top: 0, left: 0 }; },
    getContext() {
      return {
        save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {},
        beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {},
        stroke() {}, fillText() {}, setLineDash() {}, scale() {}, translate() {}, rotate() {},
        measureText() { return { width: 10 }; },
      };
    },
  });

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Array,
    Object,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    Promise,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (cb) => setTimeout(cb, 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    fetch: async () => ({ ok: false, status: 503, json: async () => ({}) }),
    location: { protocol: 'http:', origin: 'http://127.0.0.1:3892', href: 'http://127.0.0.1:3892/preview.html' },
    document: {
      head: makeElem(),
      body: makeElem(),
      documentElement: makeElem(),
      createElement: () => makeElem(),
      createTextNode: (t) => ({ textContent: String(t) }),
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
      removeEventListener() {},
    },
    navigator: { userAgent: 'node-vm' },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  const ctx = vm.createContext(sandbox);
  new vm.Script(code, { filename: 'v3-node-arena.js' }).runInContext(ctx);

  const api = sandbox.MotionArenaV3 && sandbox.MotionArenaV3.nodeArena;
  assert.ok(api, 'window.MotionArenaV3.nodeArena must be registered');
  for (const fn of ['mount', 'unmount', 'listGames', 'openGame', 'getState']) {
    assert.equal(typeof api[fn], 'function', `nodeArena.${fn} must be a function`);
  }
  const initialState = api.getState();
  assert.ok(initialState && typeof initialState === 'object');
});

// ===========================================================================
// 7. Zero Corruption Check (botstudio-games/** unmodified)
// ===========================================================================

test('7.1 botstudio-games/INDEX.json and all 23 engine/manifest files are readable and bit-for-bit unmodified', () => {
  const index = JSON.parse(fs.readFileSync(path.join(BOTSTUDIO_ROOT, 'INDEX.json'), 'utf8'));
  assert.equal(index.count, 9);
  assert.equal(index.games.length, 9);

  for (const [relPath, expectedSha] of Object.entries(BOTSTUDIO_BASELINE_SHA256)) {
    const fullPath = path.join(BOTSTUDIO_ROOT, relPath);
    assert.equal(fs.existsSync(fullPath), true, `Missing ${relPath}`);
    const actualSha = sha256File(fullPath);
    assert.equal(actualSha, expectedSha, `SHA-256 mismatch on ${relPath}!`);
  }
});
