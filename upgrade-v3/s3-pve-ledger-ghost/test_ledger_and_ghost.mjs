/**
 * MotionArena v3 — S3 Comprehensive Contract, Chaos & Security Test Suite
 * File: upgrade-v3/s3-pve-ledger-ghost/test_ledger_and_ghost.mjs
 *
 * Zero external npm dependencies (Node.js v24 stdlib only):
 *   node:test, node:assert/strict, node:http, node:vm, node:sqlite,
 *   node:crypto, node:fs, node:os, node:path
 *
 * Run:
 *   node --test ./upgrade-v3/s3-pve-ledger-ghost/test_ledger_and_ghost.mjs
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';

import {
  createEpochLedger,
  DEFAULT_LEASE_TTL_MS,
  EPOCH_STEP_MIN,
  EPOCH_STEP_MAX,
  EPOCH_INTERVAL_MS,
} from './epoch-ledger.mjs';
import {
  createSealedGhostEngine,
  assertNoHiddenStateLeak,
  createSeedCommitment,
  computeSealedHmac,
  validateInputSequence,
  recomputeScoreFromInputs,
  sanitizeScalarGhostFrame,
  checkL1Budget,
  DEFAULT_RULE_SEMVER,
  REPLAY_SCORE_TOLERANCE,
  FORBIDDEN_HIDDEN_KEYS,
  HEARTBEAT_INTERVAL_MS,
  MAX_DRIFT_MS,
  L1_DAILY_CAP_USD,
  L1_PER_MIN_CAP_USD,
  OFFICIAL_GHOST_MODELS,
} from './sealed-ghost-engine.mjs';
import { createCatalogRegistry, MANIFEST_SCHEMA, QUARANTINED_GAME_IDS } from './catalog-registry.mjs';
import { createV3Routes } from './routes.mjs';

const REPO_ROOT = '.';
const SCHEMA_SQL_PATH = path.join(REPO_ROOT, 'pve-platform', 'schema.sql');
const FRONTEND_JS_PATH = path.join(REPO_ROOT, 'js', 'v3-pve-ghost-arena.js');
const PREVIEW_HTML_PATH = path.join(REPO_ROOT, 'upgrade-v3', 's3-pve-ledger-ghost', 'preview.html');

const CANARY_API_KEY = 'sk-canary-never-leak-xyz987';
const FORBIDDEN_MODEL_ALIASES = ['DS快版', '千问Max', '千问35B'];
const PRIVATE_PATH_MARKERS = ['/Users/', '/Volumes/'];

const EXPECTED_BESPOKE_IDS = [
  'pve_gomoku',
  'pve_gametheory',
  'pve_debate',
  'pve_xmas_gift',
  'pve_blizzard',
  'pve_magic_tower',
];
const EXPECTED_NODE_IDS = [
  'caravan',
  'rails',
  'tycoon',
  'lantern-watch',
  'mahjong',
  'sealed-bid',
  'doudizhu',
  'zuma',
  'tank-code-as-policy',
];
const EXPECTED_VAULT_IDS = [
  'wakr-ra2-gonghui',
  'p80-04-pvz',
  'p80-52-tank',
  'p80-02-bunengsi',
  'p80-59-shenjingmao',
  'p80-58-3dboxing',
  'p80-63-squishybird',
  'p431-cjmla',
  'p431-cutfruit',
  'p80-65-xiangqi',
];
const EXPECTED_FEATURED_ID = 'waky-musket-brawl';

const EXACT_FORBIDDEN_KEYS_BRIEF = [
  'hand',
  'hands',
  'deck',
  'hole_cards',
  'private_bid',
  'opponent_hand',
  's_sealed',
  'seed_raw',
  'persona_prompt',
  'inner_os',
  'thought_summary',
  'api_key',
  'token',
  'cookie',
];

function makeTempDir(prefix = 'ma-s3-chaos-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupTempDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors on temp dirs
  }
}

function readDbFamilyBytes(dbPath) {
  const chunks = [];
  for (const suffix of ['', '-wal', '-shm']) {
    const p = `${dbPath}${suffix}`;
    if (fs.existsSync(p)) {
      chunks.push(fs.readFileSync(p));
    }
  }
  return Buffer.concat(chunks);
}

function assertCleanPublicText(text, label) {
  for (const marker of PRIVATE_PATH_MARKERS) {
    assert.equal(text.includes(marker), false, `${label} must not leak private path marker ${marker}`);
  }
  for (const alias of FORBIDDEN_MODEL_ALIASES) {
    assert.equal(text.includes(alias), false, `${label} must not use forbidden model alias ${alias}`);
  }
}

function assertNoDarkMilitaryGreenHex(sourceText, label) {
  const hexRe = /#([0-9a-fA-F]{3,8})\b/g;
  const offending = [];
  let match;
  while ((match = hexRe.exec(sourceText)) !== null) {
    const hex = match[1];
    if (![3, 4, 6, 8].includes(hex.length)) continue;
    let r;
    let g;
    let b;
    if (hex.length <= 4) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
    } else {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    }
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const lightness = (max + min) / 2;
    if (lightness < 0.58 && g > r + 10 && g > b + 5) {
      offending.push({ hex: `#${hex}`, r, g, b, lightness: Number(lightness.toFixed(3)) });
    }
  }
  assert.deepEqual(offending, [], `${label} must contain zero dark/military green hex literals`);
}

function startEphemeralServer(routeHandler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        const handled = await routeHandler(req, res, url);
        if (!handled) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ passthrough: true, path: url.pathname }));
        }
      } catch (err) {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: String(err?.message || err) }));
        }
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

async function httpJson(baseUrl, reqPath, { method = 'GET', body, headers = {}, rawBody } = {}) {
  const reqHeaders = { ...headers };
  let payload;
  if (rawBody !== undefined) {
    payload = rawBody;
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
  }
  const resp = await fetch(`${baseUrl}${reqPath}`, {
    method,
    headers: reqHeaders,
    body: payload,
  });
  const text = await resp.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: resp.status, headers: resp.headers, text, json };
}

function assertQuotaLedgerCheckRow(row) {
  const t = row.entry_type;
  const a = Number(row.available_delta);
  const h = Number(row.held_delta);
  assert.ok(Number(row.available_after) >= 0, `available_after must be >= 0 for ${t}`);
  assert.ok(Number(row.held_after) >= 0, `held_after must be >= 0 for ${t}`);
  if (t === 'hold') {
    assert.ok(a < 0 && h === -a, `hold CHECK violated: a=${a} h=${h}`);
  } else if (t === 'settle') {
    assert.ok(a === 0 && h < 0, `settle CHECK violated: a=${a} h=${h}`);
  } else if (t === 'debit') {
    assert.ok(a < 0 && h === 0, `debit CHECK violated: a=${a} h=${h}`);
  } else if (t === 'refund') {
    assert.ok(a > 0 && (h === -a || h === 0), `refund CHECK violated: a=${a} h=${h}`);
  } else {
    assert.equal(h, 0, `${t} CHECK violated: h=${h}`);
  }
}

// =============================================================================
// 1. Epoch Ledger Hardening (Real unmodified schema.sql SQLite WAL + JSON)
// =============================================================================
function registerLedgerSuite(adapterLabel, createFixture) {
  describe(`Epoch Ledger Hardening [${adapterLabel}]`, () => {
    test('constants, Session Ceiling Hold & quota_ledger CHECK constraints', async (t) => {
      assert.equal(DEFAULT_LEASE_TTL_MS, 120_000);
      assert.equal(EPOCH_STEP_MIN, 10);
      assert.equal(EPOCH_STEP_MAX, 15);
      assert.equal(EPOCH_INTERVAL_MS, 60_000);

      const fix = createFixture();
      t.after(() => fix.cleanup());
      const { ledger } = fix;

      const userId = 'usr_hold_01';
      const w1 = ledger.ensureUserWallet({ userId, starterCredits: 100 });
      assert.equal(w1.ok, true);
      assert.equal(w1.created, true);
      assert.equal(w1.wallet.available_credits, 100);
      assert.equal(w1.wallet.held_credits, 0);

      // Idempotent starter grant
      const w2 = ledger.ensureUserWallet({ userId, starterCredits: 500 });
      assert.equal(w2.ok, true);
      assert.equal(w2.idempotent_replay, true);
      assert.equal(w2.wallet.available_credits, 100);

      // Hold ceiling 60 credits
      const t0 = 1_766_000_000_000;
      const hold = ledger.holdCeiling({
        userId,
        matchId: 'mch_hold_01',
        gameId: 'waky-musket-brawl',
        modelId: 'Qwen4-Max',
        ceilingCredits: 60,
        maxSteps: 120,
        epochSteps: 12,
        ttlMs: DEFAULT_LEASE_TTL_MS,
        nowMs: t0,
      });
      assert.equal(hold.ok, true);
      assert.equal(hold.session.status, 'active');
      assert.equal(hold.session.held_credits, 60);
      assert.equal(hold.wallet.available_credits, 40);
      assert.equal(hold.wallet.held_credits, 60);
      assert.equal(hold.hold_entry.match_id, null);
      assert.equal(hold.hold_entry.v3_match_id, 'mch_hold_01');
      assertQuotaLedgerCheckRow(hold.hold_entry);

      // Idempotent hold replay does NOT double-hold
      const holdReplay = ledger.holdCeiling({
        userId,
        matchId: 'mch_hold_01',
        gameId: 'waky-musket-brawl',
        modelId: 'Qwen4-Max',
        ceilingCredits: 60,
        nowMs: t0 + 1000,
      });
      assert.equal(holdReplay.ok, true);
      assert.equal(holdReplay.idempotent_replay, true);
      assert.equal(ledger.getWallet(userId).available_credits, 40);
      assert.equal(ledger.getWallet(userId).held_credits, 60);

      // Second match demanding 50 credits fails cleanly with 402 + solutions before starting
      const blocked = ledger.holdCeiling({
        userId,
        matchId: 'mch_hold_02_over',
        gameId: 'pve_gomoku',
        modelId: 'Qwen4-Max',
        ceilingCredits: 50,
        nowMs: t0 + 2000,
      });
      assert.equal(blocked.ok, false);
      assert.equal(blocked.status, 402);
      assert.ok(Array.isArray(blocked.solutions) && blocked.solutions.length >= 2);

      // Already-held match continues settling cleanly with ZERO mid-match 402
      const ep0 = ledger.commitEpoch({
        matchId: 'mch_hold_01',
        epochSeq: 0,
        stepCount: 12,
        creditsToSettle: 25,
        durationMs: 12_000,
        nowMs: t0 + 12_000,
      });
      assert.equal(ep0.ok, true);
      const ep1 = ledger.commitEpoch({
        matchId: 'mch_hold_01',
        epochSeq: 1,
        stepCount: 12,
        creditsToSettle: 35,
        durationMs: 12_000,
        nowMs: t0 + 24_000,
      });
      assert.equal(ep1.ok, true);
      assert.equal(ledger.getSession('mch_hold_01').held_credits, 0);
      assert.equal(ledger.getSession('mch_hold_01').settled_credits, 60);

      const settled = ledger.settleMatch({ matchId: 'mch_hold_01', nowMs: t0 + 25_000 });
      assert.equal(settled.ok, true);
      assert.equal(settled.session.status, 'settled');

      const entries = ledger.getLedgerEntries(userId);
      assert.ok(entries.length >= 4);
      for (const row of entries) {
        assertQuotaLedgerCheckRow(row);
        assert.equal(row.match_id, null);
      }

      if (fix.verifyRawSqlite) {
        fix.verifyRawSqlite(userId);
      }

      const audit = ledger.auditConservation(userId);
      assert.equal(audit.ok, true);
      assert.equal(audit.orphan_holds, 0);
      assert.equal(audit.over_released_holds, 0);
      assert.equal(audit.ledger_error_pct, 0);
      assert.equal(audit.balance_diff, 0);
      assert.equal(audit.hold_diff, 0);
    });

    test('Epoch Idempotent Watermark (match_id:epoch_seq), duplicate replay & ceiling cap', async (t) => {
      const fix = createFixture();
      t.after(() => fix.cleanup());
      const { ledger } = fix;

      const userId = 'usr_epoch_01';
      const t0 = 1_766_000_100_000;
      ledger.ensureUserWallet({ userId, starterCredits: 100 });
      ledger.holdCeiling({
        userId,
        matchId: 'mch_ep_01',
        gameId: 'doudizhu',
        modelId: 'DeepSeek-V4-Pro',
        ceilingCredits: 30,
        maxSteps: 60,
        epochSteps: 12,
        nowMs: t0,
      });

      const first = ledger.commitEpoch({
        matchId: 'mch_ep_01',
        epochSeq: 1,
        stepCount: 12,
        creditsToSettle: 12,
        durationMs: 60_000,
        nowMs: t0 + 60_000,
      });
      assert.equal(first.ok, true);
      assert.equal(first.idempotent_replay, false);
      assert.equal(first.idempotency_key, 'mch_ep_01:1');

      // Duplicate commit with exact same match_id:epoch_seq and IDENTICAL payload -> idempotent replay
      const dup = ledger.commitEpoch({
        matchId: 'mch_ep_01',
        epochSeq: 1,
        stepCount: 12,
        creditsToSettle: 12,
        durationMs: 60_000,
        nowMs: t0 + 61_000,
      });
      assert.equal(dup.ok, true);
      assert.equal(dup.idempotent_replay, true);
      assert.equal(dup.duplicate_ignored, true);
      assert.equal(dup.extra_charged_credits, 0);
      assert.equal(ledger.getSession('mch_ep_01').settled_credits, 12);
      assert.equal(ledger.getSession('mch_ep_01').held_credits, 18);

      // Same match_id:epoch_seq with DIFFERENT payload -> REJECT 409 IDEMPOTENCY_PAYLOAD_CONFLICT
      const conflictCredits = ledger.commitEpoch({
        matchId: 'mch_ep_01',
        epochSeq: 1,
        stepCount: 12,
        creditsToSettle: 25,
        durationMs: 60_000,
        nowMs: t0 + 62_000,
      });
      assert.equal(conflictCredits.ok, false);
      assert.equal(conflictCredits.status, 409);
      assert.equal(conflictCredits.error, 'IDEMPOTENCY_PAYLOAD_CONFLICT');
      assert.equal(conflictCredits.code, 'IDEMPOTENCY_PAYLOAD_CONFLICT');
      assert.equal(ledger.getSession('mch_ep_01').settled_credits, 12);
      assert.equal(ledger.getSession('mch_ep_01').held_credits, 18);

      const conflictSteps = ledger.commitEpoch({
        matchId: 'mch_ep_01',
        epochSeq: 1,
        stepCount: 99,
        creditsToSettle: 12,
        durationMs: 60_000,
        nowMs: t0 + 63_000,
      });
      assert.equal(conflictSteps.ok, false);
      assert.equal(conflictSteps.status, 409);
      assert.equal(conflictSteps.error, 'IDEMPOTENCY_PAYLOAD_CONFLICT');

      const conflictMeta = ledger.commitEpoch({
        matchId: 'mch_ep_01',
        epochSeq: 1,
        stepCount: 12,
        creditsToSettle: 12,
        meta: { reason: 'tampered_reason' },
        nowMs: t0 + 64_000,
      });
      assert.equal(conflictMeta.ok, false);
      assert.equal(conflictMeta.status, 409);
      assert.equal(conflictMeta.error, 'IDEMPOTENCY_PAYLOAD_CONFLICT');

      // Exceeding remaining hold ceiling rejected cleanly
      const overCap = ledger.commitEpoch({
        matchId: 'mch_ep_01',
        epochSeq: 2,
        stepCount: 12,
        creditsToSettle: 19,
        durationMs: 60_000,
        nowMs: t0 + 65_000,
      });
      assert.equal(overCap.ok, false);
      assert.equal(overCap.status, 409);
      assert.equal(overCap.code, 'HOLD_CAP_EXCEEDED');
      assert.equal(ledger.getSession('mch_ep_01').settled_credits, 12);

      // Settle finalizes cleanly and refunds unconsumed 18 credits
      const settle = ledger.settleMatch({ matchId: 'mch_ep_01', nowMs: t0 + 70_000 });
      assert.equal(settle.ok, true);
      assert.equal(settle.session.held_credits, 0);
      assert.equal(settle.session.settled_credits, 12);
      assert.equal(settle.session.refunded_credits, 18);
      assert.equal(ledger.getWallet(userId).available_credits, 88);
      assert.equal(ledger.getWallet(userId).held_credits, 0);

      // Post-close duplicate epoch with IDENTICAL payload STILL returns idempotent cached receipt without charging
      const postCloseDup = ledger.commitEpoch({
        matchId: 'mch_ep_01',
        epochSeq: 1,
        stepCount: 12,
        creditsToSettle: 12,
        nowMs: t0 + 80_000,
      });
      assert.equal(postCloseDup.ok, true);
      assert.equal(postCloseDup.idempotent_replay, true);
      assert.equal(postCloseDup.extra_charged_credits, 0);

      // Post-close duplicate epoch with DIFFERENT payload -> 409 IDEMPOTENCY_PAYLOAD_CONFLICT
      const postCloseConflict = ledger.commitEpoch({
        matchId: 'mch_ep_01',
        epochSeq: 1,
        stepCount: 12,
        creditsToSettle: 9,
        nowMs: t0 + 81_000,
      });
      assert.equal(postCloseConflict.ok, false);
      assert.equal(postCloseConflict.status, 409);
      assert.equal(postCloseConflict.error, 'IDEMPOTENCY_PAYLOAD_CONFLICT');

      const audit = ledger.auditConservation(userId);
      assert.equal(audit.ok, true);
      assert.equal(audit.orphan_holds, 0);
      assert.equal(audit.ledger_error_pct, 0);
    });

    test('BLOCKER-1: Strict monotonic epoch_seq rejects out-of-order/regressive seq with 409 NON_MONOTONIC_EPOCH_SEQ', async (t) => {
      const fix = createFixture();
      t.after(() => fix.cleanup());
      const { ledger } = fix;

      const userId = 'usr_mono_01';
      const t0 = 1_766_000_150_000;
      ledger.ensureUserWallet({ userId, starterCredits: 100 });
      ledger.holdCeiling({
        userId,
        matchId: 'mch_mono_01',
        gameId: 'waky-musket-brawl',
        modelId: 'Qwen4-Max',
        ceilingCredits: 40,
        nowMs: t0,
      });

      // Commit epochSeq = 5 first
      const ep5 = ledger.commitEpoch({
        matchId: 'mch_mono_01',
        epochSeq: 5,
        stepCount: 12,
        creditsToSettle: 5,
        reason: 'batch_5',
        nowMs: t0 + 10_000,
      });
      assert.equal(ep5.ok, true);
      assert.match(ep5.payload_digest, /^sha256:[0-9a-f]{64}$/);
      assert.equal(ledger.getSession('mch_mono_01').last_epoch_seq, 5);

      // Out-of-order / regressive epochSeq = 2 MUST be rejected 409 NON_MONOTONIC_EPOCH_SEQ
      const ep2 = ledger.commitEpoch({
        matchId: 'mch_mono_01',
        epochSeq: 2,
        stepCount: 12,
        creditsToSettle: 5,
        nowMs: t0 + 11_000,
      });
      assert.equal(ep2.ok, false);
      assert.equal(ep2.status, 409);
      assert.equal(ep2.error, 'NON_MONOTONIC_EPOCH_SEQ');
      assert.equal(ep2.code, 'NON_MONOTONIC_EPOCH_SEQ');
      assert.equal(ledger.getSession('mch_mono_01').settled_credits, 5);
      assert.equal(ledger.getSession('mch_mono_01').held_credits, 35);
      assert.equal(ledger.getSession('mch_mono_01').last_epoch_seq, 5);

      // Regressive epochSeq = 0 also rejected
      const ep0 = ledger.commitEpoch({
        matchId: 'mch_mono_01',
        epochSeq: 0,
        stepCount: 10,
        creditsToSettle: 3,
        nowMs: t0 + 12_000,
      });
      assert.equal(ep0.ok, false);
      assert.equal(ep0.status, 409);
      assert.equal(ep0.error, 'NON_MONOTONIC_EPOCH_SEQ');

      // Re-calling epochSeq = 5 with identical payload -> idempotent replay
      const ep5Replay = ledger.commitEpoch({
        matchId: 'mch_mono_01',
        epochSeq: 5,
        stepCount: 12,
        creditsToSettle: 5,
        reason: 'batch_5',
        nowMs: t0 + 13_000,
      });
      assert.equal(ep5Replay.ok, true);
      assert.equal(ep5Replay.idempotent_replay, true);
      assert.equal(ep5Replay.extra_charged_credits, 0);

      // Re-calling epochSeq = 5 with DIFFERENT payload -> 409 IDEMPOTENCY_PAYLOAD_CONFLICT
      const ep5Conflict = ledger.commitEpoch({
        matchId: 'mch_mono_01',
        epochSeq: 5,
        stepCount: 99,
        creditsToSettle: 25,
        nowMs: t0 + 14_000,
      });
      assert.equal(ep5Conflict.ok, false);
      assert.equal(ep5Conflict.status, 409);
      assert.equal(ep5Conflict.error, 'IDEMPOTENCY_PAYLOAD_CONFLICT');

      // Strictly monotonic next epochSeq = 6 succeeds atomically
      const ep6 = ledger.commitEpoch({
        matchId: 'mch_mono_01',
        epochSeq: 6,
        stepCount: 12,
        creditsToSettle: 7,
        nowMs: t0 + 15_000,
      });
      assert.equal(ep6.ok, true);
      assert.equal(ledger.getSession('mch_mono_01').last_epoch_seq, 6);
      assert.equal(ledger.getSession('mch_mono_01').settled_credits, 12);
      assert.equal(ledger.getSession('mch_mono_01').held_credits, 28);

      const settle = ledger.settleMatch({ matchId: 'mch_mono_01', nowMs: t0 + 20_000 });
      assert.equal(settle.ok, true);
      const audit = ledger.auditConservation(userId);
      assert.equal(audit.ok, true);
      assert.equal(audit.orphan_holds, 0);
      assert.equal(audit.ledger_error_pct, 0);
    });

    test('BLOCKER-2: Monotonic fencing_epoch + persisted in_flight registry prevent premature reap unfreeze', async (t) => {
      const fix = createFixture();
      t.after(() => fix.cleanup());
      const { ledger } = fix;

      const userId = 'usr_fence_01';
      const t0 = 1_766_000_350_000;
      ledger.ensureUserWallet({ userId, starterCredits: 100 });

      const hold = ledger.holdCeiling({
        userId,
        matchId: 'mch_fence_01',
        gameId: 'mahjong',
        modelId: 'GLM-5.4',
        ceilingCredits: 40,
        ttlMs: DEFAULT_LEASE_TTL_MS,
        nowMs: t0,
      });
      assert.equal(hold.ok, true);
      assert.equal(hold.fencing_epoch, 1);
      assert.equal(hold.session.fencing_epoch, 1);

      // Commit epoch 0 with matching fencingEpoch = 1 -> succeeds
      const ep0 = ledger.commitEpoch({
        matchId: 'mch_fence_01',
        epochSeq: 0,
        stepCount: 12,
        creditsToSettle: 10,
        fencingEpoch: 1,
        nowMs: t0 + 5_000,
      });
      assert.equal(ep0.ok, true);
      assert.equal(ep0.fencing_epoch, 1);
      assert.equal(ledger.getSession('mch_fence_01').held_credits, 30);

      // Register persisted in-flight upstream LLM call before lease expires
      const inf1 = ledger.registerInFlight({
        matchId: 'mch_fence_01',
        requestId: 'req_llm_01',
        reservedCredits: 12,
        fencingEpoch: 1,
        nowMs: t0 + 10_000,
      });
      assert.equal(inf1.ok, true);
      assert.equal(inf1.pending_in_flight, 1);
      assert.equal(ledger.getInFlightRequests('mch_fence_01').length, 1);

      // Advance past 120s TTL -> reapExpiredLeases MUST increment fencing_epoch and REFUSE to unfreeze!
      const reap1 = ledger.reapExpiredLeases({ nowMs: t0 + 130_000 });
      assert.equal(reap1.ok, true);
      assert.equal(reap1.reaped_count, 0, 'Must not unfreeze while in_flight > 0');
      assert.equal(reap1.released_credits, 0, 'Must not release held credits while in_flight > 0');
      assert.equal(reap1.revoked_pending_reconcile_count, 1);
      assert.deepEqual(reap1.revoked_match_ids, ['mch_fence_01']);
      assert.deepEqual(reap1.pending_reconcile_match_ids, ['mch_fence_01']);

      const revokedSess = ledger.getSession('mch_fence_01');
      assert.equal(revokedSess.status, 'revoked_pending_reconcile');
      assert.equal(revokedSess.fencing_epoch, 2, 'fencing_epoch must increment from 1 -> 2 on revoke');
      assert.equal(revokedSess.held_credits, 30, 'Remaining 30 credits must remain held pending reconcile');
      assert.equal(revokedSess.pending_in_flight, 1);
      assert.equal(ledger.getWallet(userId).held_credits, 30);
      assert.equal(ledger.getWallet(userId).available_credits, 60);

      // Conservation holds cleanly even during revoked_pending_reconcile
      const midAudit = ledger.auditConservation(userId);
      assert.equal(midAudit.ok, true);
      assert.equal(midAudit.orphan_holds, 0);
      assert.equal(midAudit.ledger_error_pct, 0);

      // Stale worker writebacks with fencingEpoch = 1 MUST be rejected 409 STALE_FENCING_EPOCH
      const staleCommit = ledger.commitEpoch({
        matchId: 'mch_fence_01',
        epochSeq: 1,
        stepCount: 12,
        creditsToSettle: 5,
        fencingEpoch: 1,
        nowMs: t0 + 131_000,
      });
      assert.equal(staleCommit.ok, false);
      assert.equal(staleCommit.status, 409);
      assert.equal(staleCommit.error, 'STALE_FENCING_EPOCH');
      assert.equal(staleCommit.current_fencing_epoch, 2);

      const staleSettle = ledger.settleMatch({
        matchId: 'mch_fence_01',
        fencingEpoch: 1,
        nowMs: t0 + 131_500,
      });
      assert.equal(staleSettle.ok, false);
      assert.equal(staleSettle.status, 409);
      assert.equal(staleSettle.error, 'STALE_FENCING_EPOCH');

      const staleRegister = ledger.registerInFlight({
        matchId: 'mch_fence_01',
        requestId: 'req_llm_02',
        reservedCredits: 5,
        fencingEpoch: 1,
        nowMs: t0 + 132_000,
      });
      assert.equal(staleRegister.ok, false);
      assert.equal(staleRegister.status, 409);
      assert.equal(staleRegister.error, 'STALE_FENCING_EPOCH');

      // Even with current fencingEpoch = 2, settleMatch refuses to unfreeze while in_flight > 0
      const blockedSettle = ledger.settleMatch({
        matchId: 'mch_fence_01',
        fencingEpoch: 2,
        nowMs: t0 + 132_500,
      });
      assert.equal(blockedSettle.ok, false);
      assert.equal(blockedSettle.status, 409);
      assert.equal(blockedSettle.error, 'IN_FLIGHT_PENDING_RECONCILE');

      // Repeated reap before reconcile STILL refuses to unfreeze
      const reapStillPending = ledger.reapExpiredLeases({ nowMs: t0 + 133_000 });
      assert.equal(reapStillPending.reaped_count, 0);
      assert.equal(reapStillPending.released_credits, 0);
      assert.equal(ledger.getSession('mch_fence_01').held_credits, 30);

      // Reconcile the persisted in-flight request (actual cost = 8 credits)
      const rec = ledger.reconcileInFlight({
        matchId: 'mch_fence_01',
        requestId: 'req_llm_01',
        actualCredits: 8,
        status: 'settled',
        nowMs: t0 + 134_000,
      });
      assert.equal(rec.ok, true);
      assert.equal(rec.pending_in_flight, 0);
      assert.equal(rec.ready_for_unfreeze, true);
      assert.equal(rec.session.settled_credits, 18);
      assert.equal(rec.session.held_credits, 22);

      // Idempotent reconcile replay succeeds; conflicting reconcile fails 409
      const recDup = ledger.reconcileInFlight({
        matchId: 'mch_fence_01',
        requestId: 'req_llm_01',
        actualCredits: 8,
        status: 'settled',
        nowMs: t0 + 134_500,
      });
      assert.equal(recDup.ok, true);
      assert.equal(recDup.idempotent_replay, true);

      const recConflict = ledger.reconcileInFlight({
        matchId: 'mch_fence_01',
        requestId: 'req_llm_01',
        actualCredits: 15,
        status: 'settled',
        nowMs: t0 + 134_600,
      });
      assert.equal(recConflict.ok, false);
      assert.equal(recConflict.status, 409);
      assert.equal(recConflict.error, 'IDEMPOTENCY_PAYLOAD_CONFLICT');

      // Now pending_in_flight === 0 -> reapExpiredLeases cleanly unfreezes remaining 22 credits!
      const reap2 = ledger.reapExpiredLeases({ nowMs: t0 + 135_000 });
      assert.equal(reap2.ok, true);
      assert.equal(reap2.reaped_count, 1);
      assert.equal(reap2.released_credits, 22);
      assert.deepEqual(reap2.match_ids, ['mch_fence_01']);

      const finalSess = ledger.getSession('mch_fence_01');
      assert.equal(finalSess.status, 'expired_reaped');
      assert.equal(finalSess.fencing_epoch, 2);
      assert.equal(finalSess.settled_credits, 18);
      assert.equal(finalSess.refunded_credits, 22);
      assert.equal(finalSess.held_credits, 0);

      assert.equal(ledger.getWallet(userId).available_credits, 82);
      assert.equal(ledger.getWallet(userId).held_credits, 0);

      const finalAudit = ledger.auditConservation(userId);
      assert.equal(finalAudit.ok, true);
      assert.equal(finalAudit.orphan_holds, 0);
      assert.equal(finalAudit.over_released_holds, 0);
      assert.equal(finalAudit.ledger_error_pct, 0);
    });

    test('Double-tab concurrent play (single & dual handle Promise.all chaos): 0 negative balances, 0% error', async (t) => {
      const fix = createFixture();
      t.after(() => fix.cleanup());
      const second = fix.openSecondHandle ? fix.openSecondHandle() : null;
      if (second) t.after(() => second.close());
      const peerLedger = second || fix.ledger;
      const { ledger } = fix;

      const userId = 'usr_race_01';
      const t0 = 1_766_000_200_000;
      ledger.ensureUserWallet({ userId, starterCredits: 100 });

      // 20 competing tabs each trying to hold 20 credits against 100-credit wallet -> at most 5 succeed
      const holdPromises = Array.from({ length: 20 }, (_, i) => {
        const handle = i % 2 === 0 ? ledger : peerLedger;
        return Promise.resolve().then(() =>
          handle.holdCeiling({
            userId,
            matchId: `mch_race_${i}`,
            gameId: 'waky-musket-brawl',
            modelId: 'Qwen4-Max',
            ceilingCredits: 20,
            ttlMs: DEFAULT_LEASE_TTL_MS,
            nowMs: t0,
          }),
        );
      });
      const holdResults = await Promise.all(holdPromises);
      const winners = holdResults.filter((r) => r.ok);
      const losers = holdResults.filter((r) => !r.ok);
      assert.equal(winners.length, 5, 'Exactly 5 x 20 = 100 credits must be held');
      assert.equal(losers.length, 15);
      for (const l of losers) {
        assert.equal(l.status, 402);
      }
      assert.equal(ledger.getWallet(userId).available_credits, 0);
      assert.equal(ledger.getWallet(userId).held_credits, 100);

      // Concurrent duplicate epoch commits + competing settles on every winning session
      const epochTasks = [];
      for (const w of winners) {
        const matchId = w.session.match_id;
        for (let k = 0; k < 4; k++) {
          const handle = k % 2 === 0 ? ledger : peerLedger;
          epochTasks.push(
            Promise.resolve().then(() =>
              handle.commitEpoch({
                matchId,
                epochSeq: 0,
                stepCount: 12,
                creditsToSettle: 7,
                nowMs: t0 + 10_000,
              }),
            ),
          );
        }
      }
      const epochResults = await Promise.all(epochTasks);
      assert.ok(epochResults.every((r) => r.ok), 'Held sessions must never experience mid-match 402');
      for (const w of winners) {
        assert.equal(ledger.getSession(w.session.match_id).settled_credits, 7);
        assert.equal(ledger.getSession(w.session.match_id).held_credits, 13);
      }

      // Concurrent double-settle across both handles
      const settleResults = await Promise.all(
        winners.flatMap((w) => [
          Promise.resolve().then(() => ledger.settleMatch({ matchId: w.session.match_id, nowMs: t0 + 20_000 })),
          Promise.resolve().then(() => peerLedger.settleMatch({ matchId: w.session.match_id, nowMs: t0 + 20_000 })),
        ]),
      );
      assert.ok(settleResults.every((r) => r.ok));

      const finalWallet = ledger.getWallet(userId);
      assert.equal(finalWallet.available_credits, 65);
      assert.equal(finalWallet.held_credits, 0);
      assert.ok(finalWallet.available_credits >= 0);
      assert.ok(finalWallet.held_credits >= 0);

      const audit = ledger.auditConservation(userId);
      assert.equal(audit.ok, true);
      assert.equal(audit.orphan_holds, 0);
      assert.equal(audit.over_released_holds, 0);
      assert.equal(audit.ledger_error_pct, 0);
    });

    test('Abrupt disconnect + 120s TTL Lease Reaper preserves settled epochs & refunds remainder', async (t) => {
      const fix = createFixture();
      t.after(() => fix.cleanup());
      const { ledger } = fix;

      const userId = 'usr_reap_01';
      const t0 = 1_766_000_300_000;
      ledger.ensureUserWallet({ userId, starterCredits: 100 });

      // Stalled session with 1 settled epoch (14 credits) and 26 credits unconsumed
      ledger.holdCeiling({
        userId,
        matchId: 'mch_stalled',
        gameId: 'mahjong',
        modelId: 'GLM-5.4',
        ceilingCredits: 40,
        ttlMs: DEFAULT_LEASE_TTL_MS,
        nowMs: t0,
      });
      ledger.commitEpoch({
        matchId: 'mch_stalled',
        epochSeq: 0,
        stepCount: 15,
        creditsToSettle: 14,
        nowMs: t0 + 10_000,
      });
      // Lease was renewed to t0 + 10_000 + 120_000 = t0 + 130_000

      // Healthy session renewed later (should NOT be reaped at t0 + 135_000)
      ledger.holdCeiling({
        userId,
        matchId: 'mch_alive',
        gameId: 'caravan',
        modelId: 'Qwen4-35B',
        ceilingCredits: 30,
        ttlMs: DEFAULT_LEASE_TTL_MS,
        nowMs: t0,
      });
      ledger.renewLease({ matchId: 'mch_alive', ttlMs: DEFAULT_LEASE_TTL_MS, nowMs: t0 + 60_000 });

      // Before expiry: nothing reaped
      const earlyReap = ledger.reapExpiredLeases({ nowMs: t0 + 129_999 });
      assert.equal(earlyReap.reaped_count, 0);

      // At expiry: ONLY mch_stalled reaped, 14 settled kept, 26 refunded
      const reap = ledger.reapExpiredLeases({ nowMs: t0 + 135_000 });
      assert.equal(reap.ok, true);
      assert.equal(reap.reaped_count, 1);
      assert.equal(reap.released_credits, 26);
      assert.deepEqual(reap.match_ids, ['mch_stalled']);

      const stalledSession = ledger.getSession('mch_stalled');
      assert.equal(stalledSession.status, 'expired_reaped');
      assert.equal(stalledSession.settled_credits, 14);
      assert.equal(stalledSession.refunded_credits, 26);
      assert.equal(stalledSession.held_credits, 0);

      const aliveSession = ledger.getSession('mch_alive');
      assert.equal(aliveSession.status, 'active');
      assert.equal(aliveSession.held_credits, 30);

      assert.equal(ledger.getWallet(userId).available_credits, 56);
      assert.equal(ledger.getWallet(userId).held_credits, 30);

      // Late epoch commit on reaped session fails cleanly
      const lateEpoch = ledger.commitEpoch({
        matchId: 'mch_stalled',
        epochSeq: 1,
        stepCount: 10,
        creditsToSettle: 5,
        nowMs: t0 + 140_000,
      });
      assert.equal(lateEpoch.ok, false);
      assert.equal(lateEpoch.status, 409);

      const audit = ledger.auditConservation(userId);
      assert.equal(audit.ok, true);
      assert.equal(audit.orphan_holds, 0);
      assert.equal(audit.ledger_error_pct, 0);
    });

    test('Upstream 429 fault injection refunds unconsumed ceiling, preserves settled epochs, 0 orphan holds', async (t) => {
      const fix = createFixture();
      t.after(() => fix.cleanup());
      const { ledger } = fix;

      const userId = 'usr_429_01';
      const t0 = 1_766_000_400_000;
      ledger.ensureUserWallet({ userId, starterCredits: 80 });
      ledger.holdCeiling({
        userId,
        matchId: 'mch_429',
        gameId: 'pve_debate',
        modelId: 'DeepSeek-V4.1-Flash',
        ceilingCredits: 50,
        nowMs: t0,
      });
      ledger.commitEpoch({
        matchId: 'mch_429',
        epochSeq: 0,
        stepCount: 10,
        creditsToSettle: 11,
        nowMs: t0 + 5_000,
      });

      const fault = ledger.handleFault({
        matchId: 'mch_429',
        faultCode: 'upstream_429',
        retryable: true,
        nowMs: t0 + 8_000,
      });
      assert.equal(fault.ok, true);
      assert.equal(fault.session.status, 'faulted');
      assert.equal(fault.session.settled_credits, 11);
      assert.equal(fault.session.refunded_credits, 39);
      assert.equal(fault.session.held_credits, 0);

      // Repeat fault call is idempotent
      const faultDup = ledger.handleFault({
        matchId: 'mch_429',
        faultCode: 'upstream_429',
        retryable: true,
        nowMs: t0 + 9_000,
      });
      assert.equal(faultDup.ok, true);
      assert.equal(ledger.getWallet(userId).available_credits, 69);
      assert.equal(ledger.getWallet(userId).held_credits, 0);

      const audit = ledger.auditConservation(userId);
      assert.equal(audit.ok, true);
      assert.equal(audit.orphan_holds, 0);
      assert.equal(audit.ledger_error_pct, 0);
    });

    test('BYOK 0-credit session, secret/path scrubbing & close guard', async (t) => {
      const fix = createFixture();
      t.after(() => fix.cleanup());
      const { ledger } = fix;

      const userId = 'usr_byok_01';
      ledger.ensureUserWallet({ userId, starterCredits: 50 });

      const byokRejectNonZero = ledger.holdCeiling({
        userId,
        matchId: 'mch_byok_bad',
        gameId: 'pve_gomoku',
        modelId: 'Qwen4-Max',
        ceilingCredits: 5,
        providerMode: 'byok',
      });
      assert.equal(byokRejectNonZero.ok, false);

      const byokOk = ledger.holdCeiling({
        userId,
        matchId: 'mch_byok_ok',
        gameId: 'pve_gomoku',
        modelId: 'Qwen4-Max',
        ceilingCredits: 0,
        providerMode: 'byok',
      });
      assert.equal(byokOk.ok, true);
      assert.equal(byokOk.hold_entry, null);
      assert.equal(ledger.getWallet(userId).available_credits, 50);

      const ep = ledger.commitEpoch({
        matchId: 'mch_byok_ok',
        epochSeq: 0,
        stepCount: 12,
        creditsToSettle: 0,
        meta: {
          api_key: CANARY_API_KEY,
          note: `leak test ${CANARY_API_KEY} /Users/secret/file.txt /Volumes/Disk/x`,
        },
      });
      assert.equal(ep.ok, true);
      const serialized = JSON.stringify(ep);
      assert.equal(serialized.includes(CANARY_API_KEY), false);
      assertCleanPublicText(serialized, `ledger commitEpoch receipt [${adapterLabel}]`);

      ledger.settleMatch({ matchId: 'mch_byok_ok' });
      const audit = ledger.auditConservation(userId);
      assert.equal(audit.ok, true);
      assert.equal(audit.ledger_error_pct, 0);
    });
  });
}

registerLedgerSuite('sqlite-wal-real-schema', () => {
  const dir = makeTempDir('ma-s3-sqlite-');
  const dbPath = path.join(dir, 'arena_v3.sqlite');
  const schemaSql = fs.readFileSync(SCHEMA_SQL_PATH, 'utf8');

  // Initialize DB strictly from the REAL unmodified pve-platform/schema.sql first
  const bootstrapDb = new DatabaseSync(dbPath);
  bootstrapDb.exec('PRAGMA foreign_keys = ON;');
  bootstrapDb.exec('PRAGMA journal_mode = WAL;');
  bootstrapDb.exec('PRAGMA busy_timeout = 5000;');
  bootstrapDb.exec('PRAGMA synchronous = NORMAL;');
  bootstrapDb.exec(schemaSql);
  bootstrapDb.close();

  const ledger = createEpochLedger({ storage: 'sqlite', dbPath, schemaPath: SCHEMA_SQL_PATH });
  return {
    ledger,
    openSecondHandle: () => createEpochLedger({ storage: 'sqlite', dbPath, schemaPath: SCHEMA_SQL_PATH }),
    verifyRawSqlite(userId) {
      const checkDb = new DatabaseSync(dbPath, { readOnly: true });
      try {
        const mode = checkDb.prepare('PRAGMA journal_mode;').get();
        assert.equal(String(mode.journal_mode).toLowerCase(), 'wal');
        const rows = checkDb.prepare('SELECT * FROM quota_ledger WHERE user_id = ?').all(userId);
        assert.ok(rows.length >= 4);
        for (const row of rows) {
          assertQuotaLedgerCheckRow(row);
          assert.equal(row.match_id, null);
        }
        const badDb = new DatabaseSync(dbPath);
        try {
          // Prove real SQLite CHECK constraints reject invalid ledger/wallet rows
          assert.throws(() => {
            badDb.prepare(
              `INSERT INTO quota_ledger (id, user_id, entry_type, available_delta, held_delta, available_after, held_after, provider_mode, idempotency_key)
               VALUES ('bad_chk_1', ?, 'hold', -10, 5, 10, 5, 'official', 'bad_chk_key_1')`,
            ).run(userId);
          });
          assert.throws(() => {
            badDb.prepare('UPDATE quota_wallets SET available_credits = -1 WHERE user_id = ?').run(userId);
          });
        } finally {
          badDb.close();
        }
      } finally {
        checkDb.close();
      }
    },
    cleanup() {
      ledger.close();
      cleanupTempDir(dir);
    },
  };
});

registerLedgerSuite('json-atomic-file', () => {
  const dir = makeTempDir('ma-s3-json-');
  const jsonPath = path.join(dir, 'epoch_ledger.json');
  const ledger = createEpochLedger({ storage: 'json', jsonPath });
  return {
    ledger,
    openSecondHandle: () => createEpochLedger({ storage: 'json', jsonPath }),
    cleanup() {
      ledger.close();
      cleanupTempDir(dir);
    },
  };
});

describe('SQLite Legacy pve_v3_ledger.db In-Place Schema Migration', () => {
  test('Migrates pre-fix pve_v3_* tables cleanly to support fencing_epoch, payload_digest, revoked_pending_reconcile & pve_v3_in_flight', (t) => {
    const dir = makeTempDir('ma-s3-mig-');
    const dbPath = path.join(dir, 'legacy_v3.sqlite');
    t.after(() => cleanupTempDir(dir));

    const schemaSql = fs.readFileSync(SCHEMA_SQL_PATH, 'utf8');
    const legacyDb = new DatabaseSync(dbPath);
    legacyDb.exec('PRAGMA foreign_keys = ON;');
    legacyDb.exec('PRAGMA journal_mode = WAL;');
    legacyDb.exec(schemaSql);
    // Simulate pre-fix V3 tables without fencing_epoch, payload_digest, revoked_pending_reconcile, or pve_v3_in_flight
    legacyDb.exec(`
      CREATE TABLE pve_v3_sessions (
          match_id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          game_id TEXT NOT NULL,
          model_id TEXT NOT NULL,
          provider_mode TEXT NOT NULL CHECK (provider_mode IN ('official', 'byok')),
          status TEXT NOT NULL CHECK (status IN ('active', 'settled', 'faulted', 'expired_reaped')),
          ceiling_credits INTEGER NOT NULL CHECK (ceiling_credits >= 0),
          held_credits INTEGER NOT NULL CHECK (held_credits >= 0),
          settled_credits INTEGER NOT NULL DEFAULT 0,
          refunded_credits INTEGER NOT NULL DEFAULT 0,
          hold_ledger_id TEXT REFERENCES quota_ledger(id) ON DELETE RESTRICT,
          close_ledger_id TEXT REFERENCES quota_ledger(id) ON DELETE RESTRICT,
          max_steps INTEGER NOT NULL DEFAULT 180,
          epoch_steps INTEGER NOT NULL DEFAULT 12,
          last_epoch_seq INTEGER NOT NULL DEFAULT -1,
          total_steps INTEGER NOT NULL DEFAULT 0,
          ttl_ms INTEGER NOT NULL DEFAULT 120000,
          lease_expires_at INTEGER NOT NULL,
          fault_code TEXT,
          close_reason TEXT,
          created_at_ms INTEGER NOT NULL,
          updated_at_ms INTEGER NOT NULL,
          closed_at_ms INTEGER,
          version INTEGER NOT NULL DEFAULT 1,
          CHECK (held_credits + settled_credits + refunded_credits = ceiling_credits)
      );
      CREATE TABLE pve_v3_epoch_watermarks (
          idempotency_key TEXT PRIMARY KEY,
          match_id TEXT NOT NULL REFERENCES pve_v3_sessions(match_id) ON DELETE CASCADE,
          epoch_seq INTEGER NOT NULL,
          step_count INTEGER NOT NULL,
          credits_settled INTEGER NOT NULL,
          held_after_epoch INTEGER NOT NULL,
          settled_total_after INTEGER NOT NULL,
          duration_ms INTEGER NOT NULL DEFAULT 0,
          ledger_entry_id TEXT REFERENCES quota_ledger(id) ON DELETE RESTRICT,
          receipt_json TEXT NOT NULL,
          meta_json TEXT NOT NULL DEFAULT '{}',
          created_at_ms INTEGER NOT NULL,
          UNIQUE (match_id, epoch_seq)
      );
      CREATE TABLE pve_v3_leases (
          match_id TEXT PRIMARY KEY REFERENCES pve_v3_sessions(match_id) ON DELETE CASCADE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          status TEXT NOT NULL CHECK (status IN ('active', 'released', 'expired_reaped')),
          ttl_ms INTEGER NOT NULL,
          lease_expires_at INTEGER NOT NULL,
          last_renewed_at_ms INTEGER NOT NULL,
          reaped_at_ms INTEGER,
          created_at_ms INTEGER NOT NULL
      );
    `);
    legacyDb.close();

    // Open with upgraded createEpochLedger -> auto-migrates in place
    const ledger = createEpochLedger({ storage: 'sqlite', dbPath, schemaPath: SCHEMA_SQL_PATH });
    t.after(() => ledger.close());

    const t0 = 1_766_000_900_000;
    ledger.ensureUserWallet({ userId: 'usr_mig_1', starterCredits: 100 });
    const h = ledger.holdCeiling({
      userId: 'usr_mig_1',
      matchId: 'mch_mig_1',
      gameId: 'pve_gomoku',
      modelId: 'Qwen4-Max',
      ceilingCredits: 30,
      nowMs: t0,
    });
    assert.equal(h.ok, true);
    assert.equal(h.fencing_epoch, 1);

    const inf = ledger.registerInFlight({
      matchId: 'mch_mig_1',
      requestId: 'req_mig_1',
      reservedCredits: 10,
      fencingEpoch: 1,
      nowMs: t0 + 1000,
    });
    assert.equal(inf.ok, true);

    const reap1 = ledger.reapExpiredLeases({ nowMs: t0 + 130_000 });
    assert.equal(reap1.revoked_pending_reconcile_count, 1);
    assert.equal(ledger.getSession('mch_mig_1').status, 'revoked_pending_reconcile');
    assert.equal(ledger.getSession('mch_mig_1').fencing_epoch, 2);

    ledger.reconcileInFlight({ matchId: 'mch_mig_1', requestId: 'req_mig_1', actualCredits: 6, status: 'settled', nowMs: t0 + 131_000 });
    const reap2 = ledger.reapExpiredLeases({ nowMs: t0 + 132_000 });
    assert.equal(reap2.reaped_count, 1);
    assert.equal(reap2.released_credits, 24);
    assert.equal(ledger.auditConservation('usr_mig_1').ok, true);
  });
});

// =============================================================================
// 2. Sealed Ghost Engine
// =============================================================================
describe('Sealed Ghost Engine', () => {
  test('1,050 concurrent L0 Public-Seed Ghost trials: 0 LLM calls/tokens/$0, cold start < 2500ms', async () => {
    const engine = createSealedGhostEngine({ sealedPoolSize: 32, maxWorkers: 2, maxQueueSize: 8 });
    const preMeter = engine.getMetering();
    assert.ok(preMeter.cold_start_ms < 2500, `Cold start ${preMeter.cold_start_ms}ms must be < 2500ms`);

    const games = ['waky-musket-brawl', 'p80-04-pvz', 'pve_gomoku', 'doudizhu', 'p80-65-xiangqi'];
    const trials = await Promise.all(
      Array.from({ length: 1050 }, (_, i) =>
        Promise.resolve().then(() =>
          engine.startL0Trial({
            gameId: games[i % games.length],
            seed: 20261226,
            ghostId: 'qwen4_max_anchor',
            fromTick: 0,
            toTick: 120,
            maxFrames: 40,
          }),
        ),
      ),
    );

    assert.equal(trials.length, 1050);
    for (let i = 0; i < trials.length; i++) {
      assert.equal(trials[i].ok, true);
      assert.equal(trials[i].live_llm_calls, 0);
      assert.equal(trials[i].live_llm_tokens, 0);
      assert.equal(trials[i].live_llm_cost_usd, 0);
      assert.ok(trials[i].frames.length > 0);
      if (i % 50 === 0) assertNoHiddenStateLeak(trials[i]);
    }
    const meter = engine.getMetering();
    assert.equal(meter.l0_trials, 1050);
    assert.equal(meter.live_llm_calls, 0);
    assert.equal(meter.live_llm_tokens, 0);
    assert.equal(meter.live_llm_cost_usd, 0);
    assert.ok(meter.cold_start_ms < 2500);
    // Quarantined game excluded
    const bad = engine.startL0Trial({ gameId: 'h5-17' });
    assert.equal(bad.ok, false);
    assert.equal(bad.status, 404);
  });

  test('L1 Budget Guardrails return zero-429 graceful fallback recommendation', () => {
    assert.equal(L1_DAILY_CAP_USD, 20);
    assert.equal(L1_PER_MIN_CAP_USD, 0.5);

    const ok = checkL1Budget({ daily_spent_usd: 1.5, minute_spent_usd: 0.1 }, 0.05);
    assert.equal(ok.allowed, true);

    const minCap = checkL1Budget({ daily_spent_usd: 1.5, minute_spent_usd: 0.49 }, 0.05);
    assert.equal(minCap.allowed, false);
    assert.equal(minCap.status, 200);
    assert.equal(minCap.fallback_tier, 'l0');
    assert.equal(minCap.alternate_tier, 'l3_byok');

    const dayCap = checkL1Budget({ daily_spent_usd: 19.99, minute_spent_usd: 0.01 }, 0.05);
    assert.equal(dayCap.allowed, false);
    assert.equal(dayCap.status, 200);
    assert.equal(dayCap.fallback_tier, 'l0');
  });

  test('L2 Pre-Warmed Sealed Seed Pool: (user_id, match_id, rule_semver, nonce) binding, anti-leak, single-use, tamper, cross-match, wrong user, TTL, reveal', () => {
    const engine = createSealedGhostEngine({ sealedPoolSize: 16, sealedTtlMs: 30_000 });
    const t0 = 1_766_001_000_000;

    const poolBefore = engine.getPoolStatus(t0);
    assertNoHiddenStateLeak(poolBefore);
    assert.equal(poolBefore.available >= 1, true);

    const issued = engine.issueSealedSeed({
      matchId: 'mch_seal_A',
      userId: 'usr_A',
      gameId: 'waky-musket-brawl',
      ruleSemver: '1.2.0',
      ttlMs: 30_000,
      nowMs: t0,
    });
    assert.equal(issued.ok, true);
    assert.equal(issued.user_id, 'usr_A');
    assert.equal(issued.match_id, 'mch_seal_A');
    assert.equal(issued.rule_semver, '1.2.0');
    assert.match(issued.nonce, /^[0-9a-f]{32}$/);
    assert.deepEqual(issued.binding, {
      user_id: 'usr_A',
      match_id: 'mch_seal_A',
      rule_semver: '1.2.0',
      nonce: issued.nonce,
    });
    assert.match(issued.seed_commitment, /^sha256:[0-9a-f]{64}$/);
    assert.match(issued.hmac_token, /^[0-9a-f]{64}$/);
    assert.match(issued.server_sig, /^[0-9a-f]{64}$/);
    assert.equal('s_sealed' in issued, false);
    assert.equal('seed_raw' in issued, false);
    assert.equal('raw_seed' in issued, false);
    assertNoHiddenStateLeak(issued);

    // Wrong rule_semver fails 403 RULE_SEMVER_MISMATCH
    const badRule = engine.verifySealedSeedSubmission({
      matchId: 'mch_seal_A',
      userId: 'usr_A',
      seedId: issued.seed_id,
      hmacToken: issued.hmac_token,
      serverSig: issued.server_sig,
      ruleSemver: '2.0.0',
      nonce: issued.nonce,
      consume: true,
      nowMs: t0 + 1000,
    });
    assert.equal(badRule.ok, false);
    assert.equal(badRule.status, 403);
    assert.equal(badRule.error, 'RULE_SEMVER_MISMATCH');

    // Wrong / missing nonce fails 403 NONCE_MISMATCH
    const badNonce = engine.verifySealedSeedSubmission({
      matchId: 'mch_seal_A',
      userId: 'usr_A',
      seedId: issued.seed_id,
      hmacToken: issued.hmac_token,
      serverSig: issued.server_sig,
      ruleSemver: issued.rule_semver,
      nonce: 'deadbeefdeadbeefdeadbeefdeadbeef',
      consume: true,
      nowMs: t0 + 1000,
    });
    assert.equal(badNonce.ok, false);
    assert.equal(badNonce.status, 403);
    assert.equal(badNonce.error, 'NONCE_MISMATCH');

    const missingNonce = engine.verifySealedSeedSubmission({
      matchId: 'mch_seal_A',
      userId: 'usr_A',
      seedId: issued.seed_id,
      hmacToken: issued.hmac_token,
      serverSig: issued.server_sig,
      ruleSemver: issued.rule_semver,
      consume: true,
      nowMs: t0 + 1000,
    });
    assert.equal(missingNonce.ok, false);
    assert.equal(missingNonce.error, 'NONCE_MISMATCH');

    // Tampered HMAC fails (does not burn valid proof if we inspect)
    const badHmac = engine.verifySealedSeedSubmission({
      matchId: 'mch_seal_A',
      userId: 'usr_A',
      seedId: issued.seed_id,
      hmacToken: '0'.repeat(64),
      serverSig: issued.server_sig,
      ruleSemver: issued.rule_semver,
      nonce: issued.nonce,
      consume: true,
      nowMs: t0 + 1000,
    });
    assert.equal(badHmac.ok, false);

    // Tampered server_sig fails
    const badSig = engine.verifySealedSeedSubmission({
      matchId: 'mch_seal_A',
      userId: 'usr_A',
      seedId: issued.seed_id,
      hmacToken: issued.hmac_token,
      serverSig: 'f'.repeat(64),
      ruleSemver: issued.rule_semver,
      nonce: issued.nonce,
      consume: true,
      nowMs: t0 + 1000,
    });
    assert.equal(badSig.ok, false);

    // Cross-match reuse fails
    const crossMatch = engine.verifySealedSeedSubmission({
      matchId: 'mch_seal_B',
      userId: 'usr_A',
      seedId: issued.seed_id,
      hmacToken: issued.hmac_token,
      serverSig: issued.server_sig,
      ruleSemver: issued.rule_semver,
      nonce: issued.nonce,
      consume: true,
      nowMs: t0 + 1000,
    });
    assert.equal(crossMatch.ok, false);

    // Wrong user fails
    const wrongUser = engine.verifySealedSeedSubmission({
      matchId: 'mch_seal_A',
      userId: 'usr_B',
      seedId: issued.seed_id,
      hmacToken: issued.hmac_token,
      serverSig: issued.server_sig,
      ruleSemver: issued.rule_semver,
      nonce: issued.nonce,
      consume: true,
      nowMs: t0 + 1000,
    });
    assert.equal(wrongUser.ok, false);

    // Valid submission verifies strictly once
    const good = engine.verifySealedSeedSubmission({
      matchId: 'mch_seal_A',
      userId: 'usr_A',
      seedId: issued.seed_id,
      hmacToken: issued.hmac_token,
      serverSig: issued.server_sig,
      ruleSemver: issued.rule_semver,
      nonce: issued.nonce,
      consume: true,
      nowMs: t0 + 2000,
    });
    assert.equal(good.ok, true);
    assert.equal(good.rule_semver, '1.2.0');
    assert.equal(good.nonce, issued.nonce);
    assertNoHiddenStateLeak(good);

    // Replay / double-use fails
    const replay = engine.verifySealedSeedSubmission({
      matchId: 'mch_seal_A',
      userId: 'usr_A',
      seedId: issued.seed_id,
      hmacToken: issued.hmac_token,
      serverSig: issued.server_sig,
      ruleSemver: issued.rule_semver,
      nonce: issued.nonce,
      consume: true,
      nowMs: t0 + 3000,
    });
    assert.equal(replay.ok, false);

    // Post-completion reveal matches commitment & 4-tuple bound HMAC
    const fin = engine.finalizeSealedSeed({
      matchId: 'mch_seal_A',
      userId: 'usr_A',
      seedId: issued.seed_id,
      hmacToken: issued.hmac_token,
      serverSig: issued.server_sig,
      ruleSemver: issued.rule_semver,
      nonce: issued.nonce,
      reveal: true,
      nowMs: t0 + 3500,
    });
    assert.equal(fin.ok, true);
    assert.ok(typeof fin.seed_reveal === 'string' && fin.seed_reveal.length > 0);
    assert.equal(createSeedCommitment(fin.seed_reveal), issued.seed_commitment);
    assert.equal(
      computeSealedHmac(fin.seed_reveal, {
        userId: 'usr_A',
        matchId: 'mch_seal_A',
        ruleSemver: '1.2.0',
        nonce: issued.nonce,
      }),
      issued.hmac_token,
    );

    // TTL expiry fails
    const expiring = engine.issueSealedSeed({
      matchId: 'mch_seal_ttl',
      userId: 'usr_A',
      gameId: 'p80-04-pvz',
      ttlMs: 5_000,
      nowMs: t0,
    });
    assert.equal(expiring.rule_semver, DEFAULT_RULE_SEMVER);
    const expired = engine.verifySealedSeedSubmission({
      matchId: 'mch_seal_ttl',
      userId: 'usr_A',
      seedId: expiring.seed_id,
      hmacToken: expiring.hmac_token,
      serverSig: expiring.server_sig,
      ruleSemver: expiring.rule_semver,
      nonce: expiring.nonce,
      consume: true,
      nowMs: t0 + 5_001,
    });
    assert.equal(expired.ok, false);
  });

  test('BLOCKER-4: settleSession enforces (user_id, match_id, rule_semver, nonce), monotonic input_sequence, clean drift strikes===0 & deterministic replay recompute', () => {
    assert.equal(REPLAY_SCORE_TOLERANCE, 0.02);
    const engine = createSealedGhostEngine({ sealedPoolSize: 16 });
    const t0 = 1_766_001_500_000;

    const validInputs = [
      { seq: 1, tick: 12, t_virtual_ms: 200, action: 'aim_left', value: 1 },
      { seq: 2, tick: 24, t_virtual_ms: 400, action: 'fire', value: 2 },
      { seq: 3, tick: 36, t_virtual_ms: 600, action: 'reload', value: 0 },
      { seq: 4, tick: 48, t_virtual_ms: 800, action: 'fire', value: 3 },
      { seq: 5, tick: 60, t_virtual_ms: 1000, action: 'dodge', value: 1 },
    ];

    // 1. Clean run -> ranked_payout_eligible: true
    const sClean = engine.issueSealedSeed({
      matchId: 'mch_l2_clean',
      userId: 'usr_l2_1',
      gameId: 'waky-musket-brawl',
      ruleSemver: '1.1.0',
      nowMs: t0,
    });
    engine.registerRun({ matchId: 'mch_l2_clean', gameId: 'waky-musket-brawl', startWallMs: t0, startVirtualMs: 0 });
    const hbClean = engine.recordHeartbeat({
      matchId: 'mch_l2_clean',
      tWallMs: t0 + 5_100,
      tVirtualMs: 5_000,
      tick: 60,
      scoreNorm: 0.4,
      progressPct: 80,
    });
    assert.equal(hbClean.ok, true);

    const expectedReplay = recomputeScoreFromInputs(sClean.seed_commitment, 'waky-musket-brawl', validInputs, '1.1.0');
    assert.equal(expectedReplay.ok, true);

    // Non-monotonic input_sequence (duplicate seq) rejected BEFORE burning sealed seed!
    const nonMonoDupSeq = engine.settleSession({
      matchId: 'mch_l2_clean',
      userId: 'usr_l2_1',
      seedId: sClean.seed_id,
      hmacToken: sClean.hmac_token,
      serverSig: sClean.server_sig,
      ruleSemver: sClean.rule_semver,
      nonce: sClean.nonce,
      inputSequence: [
        { seq: 1, tick: 12, action: 'fire' },
        { seq: 1, tick: 24, action: 'fire' },
      ],
      scoreNorm: expectedReplay.recomputed_score_norm,
      nowMs: t0 + 6_000,
    });
    assert.equal(nonMonoDupSeq.ok, false);
    assert.equal(nonMonoDupSeq.status, 422);
    assert.equal(nonMonoDupSeq.ranked_payout_eligible, false);
    assert.equal(nonMonoDupSeq.rejection_reason, 'NON_MONOTONIC_INPUT_SEQUENCE');

    // Non-monotonic input_sequence (regressive tick) rejected
    const nonMonoRegTick = engine.settleSession({
      matchId: 'mch_l2_clean',
      userId: 'usr_l2_1',
      seedId: sClean.seed_id,
      hmacToken: sClean.hmac_token,
      serverSig: sClean.server_sig,
      ruleSemver: sClean.rule_semver,
      nonce: sClean.nonce,
      inputSequence: [
        { seq: 1, tick: 24, action: 'fire' },
        { seq: 2, tick: 12, action: 'fire' },
      ],
      scoreNorm: expectedReplay.recomputed_score_norm,
      nowMs: t0 + 6_100,
    });
    assert.equal(nonMonoRegTick.ok, false);
    assert.equal(nonMonoRegTick.status, 422);
    assert.equal(nonMonoRegTick.ranked_payout_eligible, false);
    assert.equal(nonMonoRegTick.rejection_reason, 'NON_MONOTONIC_INPUT_SEQUENCE');

    // Score tampering (claimed score deviates > 0.02 from server deterministic replay) rejected
    const spoofedScore = expectedReplay.recomputed_score_norm > 0.5 ? 0.05 : 0.98;
    const scoreMismatch = engine.settleSession({
      matchId: 'mch_l2_clean',
      userId: 'usr_l2_1',
      seedId: sClean.seed_id,
      hmacToken: sClean.hmac_token,
      serverSig: sClean.server_sig,
      ruleSemver: sClean.rule_semver,
      nonce: sClean.nonce,
      inputSequence: validInputs,
      scoreNorm: spoofedScore,
      nowMs: t0 + 6_200,
    });
    assert.equal(scoreMismatch.ok, false);
    assert.equal(scoreMismatch.status, 422);
    assert.equal(scoreMismatch.ranked_payout_eligible, false);
    assert.equal(scoreMismatch.rejection_reason, 'REPLAY_SCORE_MISMATCH');
    assert.equal(scoreMismatch.recomputed_score_norm, expectedReplay.recomputed_score_norm);

    // Honest settlement passes and consumes single-use seed
    const passSettle = engine.settleSession({
      matchId: 'mch_l2_clean',
      userId: 'usr_l2_1',
      seedId: sClean.seed_id,
      hmacToken: sClean.hmac_token,
      serverSig: sClean.server_sig,
      ruleSemver: sClean.rule_semver,
      nonce: sClean.nonce,
      inputSequence: validInputs,
      scoreNorm: expectedReplay.recomputed_score_norm,
      reveal: true,
      nowMs: t0 + 6_500,
    });
    assert.equal(passSettle.ok, true);
    assert.equal(passSettle.ranked_payout_eligible, true);
    assert.equal(passSettle.rejection_reason, null);
    assert.equal(passSettle.replay_verified, true);
    assert.equal(passSettle.strikes, 0);
    assert.equal(passSettle.recomputed_score_norm, expectedReplay.recomputed_score_norm);
    assert.equal(createSeedCommitment(passSettle.sealed_seed_finalization.seed_reveal), sClean.seed_commitment);

    // 2. Drift strike (strikes > 0) MUST reject ranked payout even with valid HMAC & valid replay score!
    const sDrift = engine.issueSealedSeed({
      matchId: 'mch_l2_drift',
      userId: 'usr_l2_1',
      gameId: 'waky-musket-brawl',
      ruleSemver: '1.1.0',
      nowMs: t0 + 10_000,
    });
    engine.registerRun({ matchId: 'mch_l2_drift', gameId: 'waky-musket-brawl', startWallMs: t0 + 10_000, startVirtualMs: 0 });
    const hbStrike = engine.recordHeartbeat({
      matchId: 'mch_l2_drift',
      tWallMs: t0 + 19_000, // Δwall=9000, Δvirt=5000 -> drift=4000ms > 1500ms
      tVirtualMs: 5_000,
      tick: 60,
      scoreNorm: 0.4,
      progressPct: 80,
    });
    assert.equal(hbStrike.flagged, true);
    assert.equal(hbStrike.strikes, 1);

    const driftReplay = recomputeScoreFromInputs(sDrift.seed_commitment, 'waky-musket-brawl', validInputs, '1.1.0');
    const driftReject = engine.settleSession({
      matchId: 'mch_l2_drift',
      userId: 'usr_l2_1',
      seedId: sDrift.seed_id,
      hmacToken: sDrift.hmac_token,
      serverSig: sDrift.server_sig,
      ruleSemver: sDrift.rule_semver,
      nonce: sDrift.nonce,
      inputSequence: validInputs,
      scoreNorm: driftReplay.recomputed_score_norm,
      nowMs: t0 + 20_000,
    });
    assert.equal(driftReject.ok, false);
    assert.equal(driftReject.status, 403);
    assert.equal(driftReject.ranked_payout_eligible, false);
    assert.equal(driftReject.rejection_reason, 'HEARTBEAT_DRIFT_STRIKE');
    assert.equal(driftReject.strikes, 1);

    // validateInputSequence directly validates valid vs invalid
    assert.equal(validateInputSequence(validInputs).ok, true);
    assert.equal(validateInputSequence([]).ok, false);
  });

  test('Scalar-Only Ghost Stream strips all 14 forbidden hidden-state keys recursively', () => {
    // 1. assertNoHiddenStateLeak detects every single forbidden key deeply nested
    for (const key of EXACT_FORBIDDEN_KEYS_BRIEF) {
      const deepPayload = { ok: true, frames: [{ nested: [{ [key]: 'secret-val' }] }] };
      assert.throws(() => assertNoHiddenStateLeak(deepPayload), `Should catch forbidden key '${key}'`);
    }
    assert.ok(EXACT_FORBIDDEN_KEYS_BRIEF.every((k) => FORBIDDEN_HIDDEN_KEYS.includes(k)));

    // 2. Map key leak detection
    const mapLeak = new Map([['token', 'abc']]);
    assert.throws(() => assertNoHiddenStateLeak({ container: mapLeak }));

    // 3. sanitizeScalarGhostFrame & inline JSONL replay import strip all toxic fields
    const toxicMeta = {
      type: 'meta',
      schema: 'motionarena.match_replay.v2',
      game_id: 'doudizhu',
      seed: 999111,
      s_sealed: 'deadbeef',
      seed_raw: 'raw-seed',
      actors: [{ seat_id: 'S0', model_id: 'Qwen4-Max', api_key: CANARY_API_KEY }],
    };
    const toxicEvent = {
      type: 'event',
      tick: 12,
      t_virtual_ms: 200,
      hand: ['3H', '4S'],
      hands: [['3H'], ['AD']],
      deck: ['KC'],
      hole_cards: ['2S'],
      private_bid: 99,
      opponent_hand: ['JH'],
      s_sealed: 'leaked',
      seed_raw: 'leaked',
      persona_prompt: 'system secret',
      inner_os: 'bluffing now',
      thought_summary: 'secret plan',
      api_key: CANARY_API_KEY,
      token: 'tok-123',
      cookie: 'sid=abc',
      telemetry: {
        score_norm: 0.72,
        progress_pct: 42.5,
        danger_index: 0.31,
        terminal_state: false,
        win_prob: 0.64,
        label: 'midgame',
        inner_os: 'nested secret',
      },
    };
    const directSanitized = sanitizeScalarGhostFrame(toxicEvent, 0);
    assert.deepEqual(
      Object.keys(directSanitized).sort(),
      ['danger_index', 'label', 'progress_pct', 'score_norm', 't_virtual_ms', 'terminal_state', 'tick', 'win_prob'],
    );
    assertNoHiddenStateLeak(directSanitized);

    const engine = createSealedGhostEngine({ sealedPoolSize: 8 });
    const loaded = engine.loadReplayJsonl(`${JSON.stringify(toxicMeta)}\n${JSON.stringify(toxicEvent)}\n`, {
      gameId: 'doudizhu',
      seed: 999111,
      ghostId: 'toxic_test_anchor',
    });
    assert.equal(loaded.ok, true);

    const stream = engine.getGhostStream({
      gameId: 'doudizhu',
      seed: 999111,
      ghostId: 'toxic_test_anchor',
    });
    assert.equal(stream.ok, true);
    assertNoHiddenStateLeak(stream);
    const dumped = JSON.stringify(stream);
    assert.equal(dumped.includes(CANARY_API_KEY), false);
    assert.equal(dumped.includes('bluffing now'), false);
    assert.equal(dumped.includes('secret plan'), false);
  });

  test('5s Heartbeat Anti-Slowdown: normal drift <=1500ms passes, slowdown/speedhack/backwards flagged', () => {
    assert.equal(HEARTBEAT_INTERVAL_MS, 5000);
    assert.equal(MAX_DRIFT_MS, 1500);

    const engine = createSealedGhostEngine({ sealedPoolSize: 8 });
    const wall0 = 1_766_002_000_000;
    engine.registerRun({ matchId: 'mch_hb_ok', gameId: 'waky-musket-brawl', startWallMs: wall0, startVirtualMs: 0 });

    // Exact boundary drift = 1500ms passes
    const hb1 = engine.recordHeartbeat({
      matchId: 'mch_hb_ok',
      tWallMs: wall0 + 6500,
      tVirtualMs: 5000,
      tick: 12,
      scoreNorm: 0.3,
      progressPct: 10,
    });
    assert.equal(hb1.ok, true);
    assert.equal(hb1.flagged, false);

    // Slowdown: Δt_wall - Δt_virtual = 2000 > 1500
    const hbSlow = engine.recordHeartbeat({
      matchId: 'mch_hb_ok',
      tWallMs: wall0 + 13_500,
      tVirtualMs: 10_000,
      tick: 24,
      scoreNorm: 0.4,
      progressPct: 20,
    });
    assert.equal(hbSlow.ok, false);
    assert.equal(hbSlow.flagged, true);
    assert.equal(hbSlow.flag, 'slowdown_suspected');
    assert.ok(hbSlow.flags.includes('slowdown_suspected'));

    // Speedhack on a clean run: Δt_virtual - Δt_wall = 3000 > 1500
    engine.registerRun({ matchId: 'mch_hb_fast', gameId: 'waky-musket-brawl', startWallMs: wall0, startVirtualMs: 0 });
    const hbFast = engine.recordHeartbeat({
      matchId: 'mch_hb_fast',
      tWallMs: wall0 + 5_000,
      tVirtualMs: 8_000,
      tick: 24,
      scoreNorm: 0.5,
      progressPct: 30,
    });
    assert.equal(hbFast.ok, false);
    assert.equal(hbFast.flagged, true);
    assert.equal(hbFast.flag, 'speedhack_suspected');
    assert.ok(hbFast.flags.includes('speedhack_suspected'));

    // Backwards tick on clean run
    const hbBack = engine.recordHeartbeat({
      matchId: 'mch_hb_ok',
      tWallMs: wall0 + 18_500,
      tVirtualMs: 17_000,
      tick: 6,
      scoreNorm: 0.55,
      progressPct: 35,
    });
    assert.equal(hbBack.ok, false);
    assert.equal(hbBack.flagged, true);
    assert.equal(hbBack.flag, 'non_monotonic_tick');
    assert.ok(hbBack.flags.includes('non_monotonic_tick'));

    // Invalid telemetry out of bounds
    const hbBadTel = engine.recordHeartbeat({
      matchId: 'mch_hb_ok',
      tWallMs: wall0 + 23_500,
      tVirtualMs: 22_000,
      tick: 48,
      scoreNorm: 1.5,
      progressPct: 120,
    });
    assert.equal(hbBadTel.ok, false);
    assert.equal(hbBadTel.flagged, true);
    assert.equal(hbBadTel.flag, 'invalid_telemetry');
    assert.ok(hbBadTel.flags.includes('invalid_telemetry'));
  });

  test('Bounded 1-2 Worker Async BYOK Replay Verifier: peak_concurrency <= 2, 429 saturation, verified_official: false', async () => {
    // Request maxWorkers: 8 -> MUST be clamped to <= 2
    const engine = createSealedGhostEngine({ sealedPoolSize: 8, maxWorkers: 8, maxQueueSize: 4 });
    let observedActive = 0;
    let observedPeak = 0;

    const slowVerifyFn = async () => {
      observedActive += 1;
      if (observedActive > observedPeak) observedPeak = observedActive;
      await new Promise((r) => setTimeout(r, 35));
      observedActive -= 1;
      return { valid: true, replay_score_norm: 0.77 };
    };

    const submissions = Array.from({ length: 12 }, (_, i) =>
      engine.enqueueReplayVerification({
        matchId: `mch_byok_flood_${i}`,
        gameId: 'waky-musket-brawl',
        replayEvents: [{ tick: 12, score_norm: 0.77 }],
        claimedScoreNorm: 0.77,
        track: 'official', // engine must force community_byok & verified_official: false
        verifyFn: slowVerifyFn,
      }),
    );

    const accepted = submissions.filter((s) => s.accepted);
    const rejected = submissions.filter((s) => !s.accepted);
    assert.ok(accepted.length >= 2 && accepted.length <= 6, `Accepted count=${accepted.length}`);
    assert.ok(rejected.length >= 6, `Expected queue saturation rejections, got ${rejected.length}`);
    for (const r of rejected) {
      assert.equal(r.status, 429);
      assert.equal(r.code, 'verifier_queue_full');
    }

    await engine.drainVerifier();
    assert.ok(observedPeak <= 2, `peak_concurrency must be <= 2, got ${observedPeak}`);

    const stats = engine.getVerifierStats();
    assert.ok(stats.max_workers <= 2);
    assert.ok(stats.peak_concurrency <= 2);
    assert.equal(stats.rejected, rejected.length);

    for (const a of accepted) {
      const job = await engine.waitForVerification(a.job_id);
      assert.equal(job.state, 'completed');
      assert.equal(job.verified_official, false);
      assert.equal(job.eligible_for_official_leaderboard, false);
      assert.equal(job.eligible_for_s2_iq_radar, false);
      assert.equal(job.track, 'community_byok');
      assertNoHiddenStateLeak(job);
    }

    // Reject payload attempting to smuggle an API key
    const smuggled = engine.enqueueReplayVerification({
      matchId: 'mch_byok_smuggle',
      gameId: 'waky-musket-brawl',
      replayEvents: [],
      api_key: CANARY_API_KEY,
    });
    assert.equal(smuggled.accepted, false);
    assert.equal(smuggled.status, 400);
  });
});

// =============================================================================
// 3. Routes HTTP Integration (ephemeral 127.0.0.1:0 + real SQLite WAL DB file)
// =============================================================================
describe('Routes HTTP Integration (/api/v3/pve/*)', () => {
  test('Full HTTP contract, pass-through, catalog, deeplink, L2 lifecycle, fault/reap, BYOK secrecy & leaks', async (t) => {
    const dir = makeTempDir('ma-s3-http-');
    const dbPath = path.join(dir, 'routes_v3.sqlite');
    const adminToken = 'adm-local-test-token-9988';
    const routes = createV3Routes({
      storage: 'sqlite',
      dbPath,
      schemaPath: SCHEMA_SQL_PATH,
      adminToken,
      sealedPoolSize: 24,
      maxWorkers: 2,
      maxQueueSize: 4,
    });
    const srv = await startEphemeralServer(routes);
    t.after(async () => {
      await srv.close();
      routes.close();
      cleanupTempDir(dir);
    });

    const allResponseTexts = [];
    async function callAndTrack(reqPath, opts) {
      const res = await httpJson(srv.baseUrl, reqPath, opts);
      allResponseTexts.push({ reqPath, text: res.text });
      assertCleanPublicText(res.text, `${opts?.method || 'GET'} ${reqPath}`);
      assert.equal(res.text.includes(CANARY_API_KEY), false, `Canary API key leaked in ${reqPath}`);
      return res;
    }

    // 1. Pass-through returns false on non-/api/v3/pve/ routes
    const pt1 = await httpJson(srv.baseUrl, '/api/v1/health');
    assert.equal(pt1.json.passthrough, true);
    const pt2 = await httpJson(srv.baseUrl, '/api/v3/pve2/other');
    assert.equal(pt2.json.passthrough, true);
    const pt3 = await httpJson(srv.baseUrl, '/');
    assert.equal(pt3.json.passthrough, true);

    // 2. Health & localhost CORS preflight
    const cors = await fetch(`${srv.baseUrl}/api/v3/pve/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://127.0.0.1:8788' },
    });
    assert.equal(cors.status, 204);
    assert.equal(cors.headers.get('access-control-allow-origin'), 'http://127.0.0.1:8788');

    const health = await callAndTrack('/api/v3/pve/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);

    // 3. Catalog invariants: >= 26 Tier-S, 0 paid OCR, h5-17 excluded
    const cat = await callAndTrack('/api/v3/pve/catalog');
    assert.equal(cat.status, 200);
    assert.equal(cat.json.schema, MANIFEST_SCHEMA);
    assert.ok(cat.json.tier_s_count >= 26, `Expected >=26 Tier-S, got ${cat.json.tier_s_count}`);
    assert.equal(cat.json.paid_ocr_count, 0);
    assert.ok(QUARANTINED_GAME_IDS.includes('h5-17'));
    assert.ok(cat.json.quarantined_excluded.includes('h5-17'));

    const ids = new Set(cat.json.games.map((g) => g.game_id));
    assert.equal(ids.has('h5-17'), false, 'h5-17 must be excluded from catalog');
    for (const id of [...EXPECTED_BESPOKE_IDS, ...EXPECTED_NODE_IDS, ...EXPECTED_VAULT_IDS, EXPECTED_FEATURED_ID]) {
      assert.equal(ids.has(id), true, `Catalog missing required Tier-S game '${id}'`);
    }
    const pvz = cat.json.games.find((g) => g.game_id === 'p80-04-pvz');
    assert.equal(pvz.score_mode, 'deterministic_dom');
    for (const g of cat.json.games) {
      if (g.paid_pve_allowed) {
        assert.notEqual(g.score_mode, 'ocr');
        assert.notEqual(g.score_mode, 'blind_entertainment');
        assert.equal(g.ocr_used, false);
      }
    }

    // Quarantined & Tier-B gates
    const qLink = await callAndTrack('/api/v3/pve/deeplink?game=h5-17');
    assert.equal(qLink.status, 404);
    assert.ok(Array.isArray(qLink.json.solutions) && qLink.json.solutions.length > 0);

    const tierBPaid = await callAndTrack('/api/v3/pve/session/start', {
      method: 'POST',
      body: { funnel_tier: 'l2', game_id: 'h5-01', user_id: 'usr_http_1', ensure_starter: true },
    });
    assert.equal(tierBPaid.status, 403);
    assert.equal(tierBPaid.json.code, 'PAID_PVE_NOT_ALLOWED');

    // 4. Deeplink waky-musket-brawl instant L0 bootstrap
    const dl = await callAndTrack(
      '/api/v3/pve/deeplink?game=waky-musket-brawl&seed=20261226&ghost=qwen4_max_anchor&tick=24',
    );
    assert.equal(dl.status, 200);
    assert.equal(dl.json.ok, true);
    assert.equal(dl.json.funnel_tier, 'l0');
    assert.equal(dl.json.live_llm_calls, 0);
    assert.equal(dl.json.live_llm_tokens, 0);
    assert.equal(dl.json.live_llm_cost_usd, 0);
    assert.ok(Array.isArray(dl.json.frames) && dl.json.frames.length > 0);
    assert.equal(dl.json.cursor.requested_tick, 24);
    assertNoHiddenStateLeak(dl.json);

    // Ghost stream scalar-only check
    const gs = await callAndTrack('/api/v3/pve/ghost/stream?game=doudizhu&seed=20261226&ghost=qwen4_max_anchor');
    assert.equal(gs.status, 200);
    assert.equal(gs.json.scalar_only, true);
    assert.equal(gs.json.hidden_state_exposed, false);
    assertNoHiddenStateLeak(gs.json);

    // 5. Full L2 HTTP lifecycle (start -> epoch -> dup epoch -> payload conflict -> monotonic reject -> heartbeat -> anti-cheat settle gates -> valid settle -> audit)
    const t0 = 1_766_010_000_000;
    const startRes = await callAndTrack('/api/v3/pve/session/start', {
      method: 'POST',
      headers: { 'X-User-API-Key': CANARY_API_KEY },
      body: {
        funnel_tier: 'l2',
        game_id: 'waky-musket-brawl',
        match_id: 'mch_http_l2',
        user_id: 'usr_http_l2',
        rule_semver: '1.0.0',
        ensure_starter: true,
        starter_credits: 100,
        ceiling_credits: 40,
        model_id: 'Qwen4-Max',
        start_wall_ms: t0,
        now_ms: t0,
      },
    });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.json.ok, true);
    assert.equal(startRes.json.fencing_epoch, 1);
    assert.equal(startRes.json.byok_key_persisted, false);
    assert.equal(startRes.json.wallet.available_credits, 60);
    assert.equal(startRes.json.wallet.held_credits, 40);
    const seedInfo = startRes.json.sealed_seed;
    assert.ok(
      seedInfo.seed_id &&
        seedInfo.seed_commitment &&
        seedInfo.hmac_token &&
        seedInfo.server_sig &&
        seedInfo.user_id === 'usr_http_l2' &&
        seedInfo.rule_semver === '1.0.0' &&
        seedInfo.nonce,
    );
    assert.equal('s_sealed' in seedInfo, false);
    assertNoHiddenStateLeak(startRes.json);

    const ep1 = await callAndTrack('/api/v3/pve/session/mch_http_l2/epoch', {
      method: 'POST',
      body: { epoch_seq: 1, step_count: 12, credits_to_settle: 15, duration_ms: 15_000, fencing_epoch: 1, now_ms: t0 + 15_000 },
    });
    assert.equal(ep1.status, 200);
    assert.equal(ep1.json.idempotent_replay, false);

    // Same key + same payload -> idempotent replay
    const ep1Dup = await callAndTrack('/api/v3/pve/session/mch_http_l2/epoch', {
      method: 'POST',
      body: { epoch_seq: 1, step_count: 12, credits_to_settle: 15, duration_ms: 15_000, fencing_epoch: 1, now_ms: t0 + 16_000 },
    });
    assert.equal(ep1Dup.status, 200);
    assert.equal(ep1Dup.json.idempotent_replay, true);
    assert.equal(ep1Dup.json.extra_charged_credits, 0);

    // Same key + DIFFERENT payload -> 409 IDEMPOTENCY_PAYLOAD_CONFLICT
    const ep1Conflict = await callAndTrack('/api/v3/pve/session/mch_http_l2/epoch', {
      method: 'POST',
      body: { epoch_seq: 1, step_count: 99, credits_to_settle: 25, now_ms: t0 + 16_500 },
    });
    assert.equal(ep1Conflict.status, 409);
    assert.equal(ep1Conflict.json.error, 'IDEMPOTENCY_PAYLOAD_CONFLICT');

    // Out-of-order regressive epoch_seq = 0 (< 1) -> 409 NON_MONOTONIC_EPOCH_SEQ
    const ep0Regress = await callAndTrack('/api/v3/pve/session/mch_http_l2/epoch', {
      method: 'POST',
      body: { epoch_seq: 0, step_count: 10, credits_to_settle: 5, now_ms: t0 + 17_000 },
    });
    assert.equal(ep0Regress.status, 409);
    assert.equal(ep0Regress.json.error, 'NON_MONOTONIC_EPOCH_SEQ');

    // Clean heartbeat
    const hbOk = await callAndTrack('/api/v3/pve/session/mch_http_l2/heartbeat', {
      method: 'POST',
      body: { t_wall_ms: t0 + 5_500, t_virtual_ms: 5_000, tick: 12, score_norm: 0.52, progress_pct: 25, now_ms: t0 + 20_000 },
    });
    assert.equal(hbOk.status, 200);
    assert.equal(hbOk.json.ok, true);
    assert.equal(hbOk.json.lease_renewed, true);

    const httpInputs = [
      { seq: 1, tick: 12, t_virtual_ms: 200, action: 'aim', value: 1 },
      { seq: 2, tick: 24, t_virtual_ms: 400, action: 'fire', value: 2 },
      { seq: 3, tick: 36, t_virtual_ms: 600, action: 'fire', value: 3 },
      { seq: 4, tick: 48, t_virtual_ms: 800, action: 'finish', value: 1 },
    ];
    const httpReplay = recomputeScoreFromInputs(
      seedInfo.seed_commitment,
      'waky-musket-brawl',
      httpInputs,
      seedInfo.rule_semver,
    );
    assert.equal(httpReplay.ok, true);

    // Tampered HMAC rejected without settling session
    const badSettle = await callAndTrack('/api/v3/pve/session/mch_http_l2/settle', {
      method: 'POST',
      body: {
        seed_id: seedInfo.seed_id,
        hmac_token: 'a'.repeat(64),
        server_sig: seedInfo.server_sig,
        rule_semver: seedInfo.rule_semver,
        nonce: seedInfo.nonce,
        input_sequence: httpInputs,
        score_norm: httpReplay.recomputed_score_norm,
        now_ms: t0 + 31_000,
      },
    });
    assert.equal(badSettle.status, 403);
    assert.equal(badSettle.json.ranked_payout_eligible, false);

    // Non-monotonic input_sequence rejected 422
    const badSeqSettle = await callAndTrack('/api/v3/pve/session/mch_http_l2/settle', {
      method: 'POST',
      body: {
        seed_id: seedInfo.seed_id,
        hmac_token: seedInfo.hmac_token,
        server_sig: seedInfo.server_sig,
        rule_semver: seedInfo.rule_semver,
        nonce: seedInfo.nonce,
        input_sequence: [
          { seq: 1, tick: 12, action: 'fire' },
          { seq: 1, tick: 24, action: 'fire' },
        ],
        score_norm: httpReplay.recomputed_score_norm,
        now_ms: t0 + 31_200,
      },
    });
    assert.equal(badSeqSettle.status, 422);
    assert.equal(badSeqSettle.json.ranked_payout_eligible, false);
    assert.equal(badSeqSettle.json.rejection_reason, 'NON_MONOTONIC_INPUT_SEQUENCE');

    // Score mismatch rejected 422
    const badScoreSettle = await callAndTrack('/api/v3/pve/session/mch_http_l2/settle', {
      method: 'POST',
      body: {
        seed_id: seedInfo.seed_id,
        hmac_token: seedInfo.hmac_token,
        server_sig: seedInfo.server_sig,
        rule_semver: seedInfo.rule_semver,
        nonce: seedInfo.nonce,
        input_sequence: httpInputs,
        score_norm: httpReplay.recomputed_score_norm > 0.5 ? 0.05 : 0.99,
        now_ms: t0 + 31_500,
      },
    });
    assert.equal(badScoreSettle.status, 422);
    assert.equal(badScoreSettle.json.ranked_payout_eligible, false);
    assert.equal(badScoreSettle.json.rejection_reason, 'REPLAY_SCORE_MISMATCH');

    // Valid settle succeeds, refunds 25 unconsumed credits, returns ranked_payout_eligible: true + 6-axis ARENA POWER + verified seed reveal
    const goodSettle = await callAndTrack('/api/v3/pve/session/mch_http_l2/settle', {
      method: 'POST',
      body: {
        seed_id: seedInfo.seed_id,
        hmac_token: seedInfo.hmac_token,
        server_sig: seedInfo.server_sig,
        rule_semver: seedInfo.rule_semver,
        nonce: seedInfo.nonce,
        input_sequence: httpInputs,
        score_norm: httpReplay.recomputed_score_norm,
        reveal_seed: true,
        now_ms: t0 + 32_000,
      },
    });
    assert.equal(goodSettle.status, 200);
    assert.equal(goodSettle.json.ok, true);
    assert.equal(goodSettle.json.ranked_payout_eligible, true);
    assert.equal(goodSettle.json.rejection_reason, null);
    assert.equal(goodSettle.json.replay_verification.verified, true);
    assert.equal(goodSettle.json.replay_verification.recomputed_score_norm, httpReplay.recomputed_score_norm);
    assert.equal(goodSettle.json.session.settled_credits, 15);
    assert.equal(goodSettle.json.session.refunded_credits, 25);
    assert.equal(goodSettle.json.session.held_credits, 0);
    assert.equal(goodSettle.json.arena_power.axes.length, 6);
    assert.equal(goodSettle.json.arena_power.server_cpu_cost_usd, 0);
    assert.equal(
      createSeedCommitment(goodSettle.json.sealed_seed_finalization.seed_reveal),
      seedInfo.seed_commitment,
    );

    // 5b. Separate L2 session with slowdown heartbeat strike (strikes > 0) MUST reject ranked payout 403 HEARTBEAT_DRIFT_STRIKE
    const driftStart = await callAndTrack('/api/v3/pve/session/start', {
      method: 'POST',
      body: {
        funnel_tier: 'l2',
        game_id: 'waky-musket-brawl',
        match_id: 'mch_http_l2_drift',
        user_id: 'usr_http_l2',
        ceiling_credits: 15,
        start_wall_ms: t0 + 33_000,
        now_ms: t0 + 33_000,
      },
    });
    assert.equal(driftStart.status, 200);
    const driftSeed = driftStart.json.sealed_seed;
    const hbSlow = await callAndTrack('/api/v3/pve/session/mch_http_l2_drift/heartbeat', {
      method: 'POST',
      body: { t_wall_ms: t0 + 47_000, t_virtual_ms: 10_000, tick: 24, score_norm: 0.58, progress_pct: 40, now_ms: t0 + 35_000 },
    });
    assert.equal(hbSlow.status, 200);
    assert.equal(hbSlow.json.ok, false);
    assert.equal(hbSlow.json.flagged, true);
    assert.equal(hbSlow.json.lease_renewed, false);

    const driftReplay = recomputeScoreFromInputs(
      driftSeed.seed_commitment,
      'waky-musket-brawl',
      httpInputs,
      driftSeed.rule_semver,
    );
    const driftSettle = await callAndTrack('/api/v3/pve/session/mch_http_l2_drift/settle', {
      method: 'POST',
      body: {
        seed_id: driftSeed.seed_id,
        hmac_token: driftSeed.hmac_token,
        server_sig: driftSeed.server_sig,
        rule_semver: driftSeed.rule_semver,
        nonce: driftSeed.nonce,
        input_sequence: httpInputs,
        score_norm: driftReplay.recomputed_score_norm,
        now_ms: t0 + 36_000,
      },
    });
    assert.equal(driftSettle.status, 403);
    assert.equal(driftSettle.json.ranked_payout_eligible, false);
    assert.equal(driftSettle.json.rejection_reason, 'HEARTBEAT_DRIFT_STRIKE');
    // Fault-close the disqualified session so zero holds remain before audit
    const driftFault = await callAndTrack('/api/v3/pve/session/mch_http_l2_drift/fault', {
      method: 'POST',
      body: { fault_code: 'drift_disqualified', now_ms: t0 + 37_000 },
    });
    assert.equal(driftFault.status, 200);

    const audit1 = await callAndTrack('/api/v3/pve/ledger/audit/usr_http_l2');
    assert.equal(audit1.status, 200);
    assert.equal(audit1.json.ok, true);
    assert.equal(audit1.json.orphan_holds, 0);
    assert.equal(audit1.json.ledger_error_pct, 0);

    // 6. Fault 429 & Reaper (with in-flight fencing) via HTTP (adminToken enforced)
    await callAndTrack('/api/v3/pve/session/start', {
      method: 'POST',
      body: {
        funnel_tier: 'l2',
        game_id: 'p80-04-pvz',
        match_id: 'mch_http_429',
        user_id: 'usr_http_l2',
        ceiling_credits: 20,
        now_ms: t0 + 40_000,
      },
    });
    const faultRes = await callAndTrack('/api/v3/pve/session/mch_http_429/fault', {
      method: 'POST',
      body: { fault_code: 'upstream_429', retryable: true, now_ms: t0 + 42_000 },
    });
    assert.equal(faultRes.status, 200);
    assert.equal(faultRes.json.session.status, 'faulted');
    assert.equal(faultRes.json.session.refunded_credits, 20);

    await callAndTrack('/api/v3/pve/session/start', {
      method: 'POST',
      body: {
        funnel_tier: 'l2',
        game_id: 'pve_gomoku',
        match_id: 'mch_http_reap',
        user_id: 'usr_http_l2',
        ceiling_credits: 25,
        ttl_ms: DEFAULT_LEASE_TTL_MS,
        now_ms: t0 + 50_000,
      },
    });

    // Register an in-flight request via HTTP before reap
    const infHttp = await callAndTrack('/api/v3/pve/session/mch_http_reap/in-flight', {
      method: 'POST',
      body: { request_id: 'req_http_1', reserved_credits: 10, fencing_epoch: 1, now_ms: t0 + 55_000 },
    });
    assert.equal(infHttp.status, 200);
    assert.equal(infHttp.json.pending_in_flight, 1);

    const unauthReap = await callAndTrack('/api/v3/pve/ledger/reap', {
      method: 'POST',
      body: { now_ms: t0 + 200_000 },
    });
    assert.equal(unauthReap.status, 401);

    // First reap revokes lease (fencing_epoch 1->2) and DOES NOT unfreeze while in-flight > 0
    const authReap1 = await callAndTrack('/api/v3/pve/ledger/reap', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { now_ms: t0 + 200_000 },
    });
    assert.equal(authReap1.status, 200);
    assert.equal(authReap1.json.reaped_count, 0);
    assert.equal(authReap1.json.released_credits, 0);
    assert.equal(authReap1.json.revoked_pending_reconcile_count, 1);

    // Stale worker epoch write with fencing_epoch: 1 rejected 409 STALE_FENCING_EPOCH
    const staleHttpEpoch = await callAndTrack('/api/v3/pve/session/mch_http_reap/epoch', {
      method: 'POST',
      body: { epoch_seq: 0, step_count: 10, credits_to_settle: 5, fencing_epoch: 1, now_ms: t0 + 201_000 },
    });
    assert.equal(staleHttpEpoch.status, 409);
    assert.equal(staleHttpEpoch.json.error, 'STALE_FENCING_EPOCH');

    // Reconcile in-flight request via HTTP (actual_credits: 7)
    const recHttp = await callAndTrack('/api/v3/pve/session/mch_http_reap/in-flight/reconcile', {
      method: 'POST',
      body: { request_id: 'req_http_1', actual_credits: 7, status: 'settled', now_ms: t0 + 202_000 },
    });
    assert.equal(recHttp.status, 200);
    assert.equal(recHttp.json.pending_in_flight, 0);

    // Second reap now cleanly unfreezes remaining 18 credits!
    const authReap = await callAndTrack('/api/v3/pve/ledger/reap', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { now_ms: t0 + 203_000 },
    });
    assert.equal(authReap.status, 200);
    assert.equal(authReap.json.reaped_count, 1);
    assert.equal(authReap.json.released_credits, 18);
    assert.deepEqual(authReap.json.match_ids, ['mch_http_reap']);

    const auditAll = await callAndTrack('/api/v3/pve/ledger/audit/all');
    assert.equal(auditAll.status, 200);
    assert.equal(auditAll.json.ok, true);
    assert.equal(auditAll.json.orphan_holds, 0);
    assert.equal(auditAll.json.ledger_error_pct, 0);

    // 7. BYOK X-User-API-Key secrecy across l3_byok + verify + DB bytes
    const byokStart = await callAndTrack('/api/v3/pve/session/start', {
      method: 'POST',
      headers: { 'X-User-API-Key': CANARY_API_KEY },
      body: {
        funnel_tier: 'l3_byok',
        game_id: 'waky-musket-brawl',
        match_id: 'mch_http_byok',
        user_id: 'usr_http_l2',
        model_id: 'Qwen4-Max',
        api_key: CANARY_API_KEY,
      },
    });
    assert.equal(byokStart.status, 200);
    assert.equal(byokStart.json.byok_key_persisted, false);
    assert.equal(byokStart.json.verified_official, false);

    const byokVerify = await callAndTrack('/api/v3/pve/byok/verify', {
      method: 'POST',
      headers: { 'X-User-API-Key': CANARY_API_KEY },
      body: {
        game_id: 'waky-musket-brawl',
        match_id: 'mch_http_byok',
        claimed_score_norm: 0.74,
        replay_events: [{ tick: 12, score_norm: 0.74, api_key: CANARY_API_KEY }],
        api_key: CANARY_API_KEY,
      },
    });
    assert.equal(byokVerify.status, 202);
    assert.equal(byokVerify.json.verified_official, false);
    assert.equal(byokVerify.json.track, 'community_byok');
    assert.equal(byokVerify.json.byok_key_persisted, false);

    await routes.ghostEngine.drainVerifier();
    const jobRes = await callAndTrack(`/api/v3/pve/byok/verify/${encodeURIComponent(byokVerify.json.job_id)}`);
    assert.equal(jobRes.status, 200);
    assert.equal(jobRes.json.job.verified_official, false);
    assert.equal(jobRes.json.job.track, 'community_byok');
    assertNoHiddenStateLeak(jobRes.json);

    // 8. 1 MiB+ payload cap returns 413
    const huge = await callAndTrack('/api/v3/pve/trial/l0', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      rawBody: `{"game_id":"waky-musket-brawl","pad":"${'x'.repeat(1024 * 1024 + 64)}"}`,
    });
    assert.equal(huge.status, 413);

    // 9. Funnel stats & raw DB binary canary scan
    const stats = await callAndTrack('/api/v3/pve/funnel/stats');
    assert.equal(stats.status, 200);
    assert.equal(stats.json.l0_cost_usd, 0);
    assert.ok(allResponseTexts.length >= 18);

    const dbBytes = readDbFamilyBytes(dbPath);
    assert.ok(dbBytes.length > 0);
    assert.equal(
      dbBytes.includes(Buffer.from(CANARY_API_KEY, 'utf8')),
      false,
      'Canary BYOK API key must NEVER appear in SQLite DB / WAL / SHM bytes',
    );
  });

  test('l0Only mode blocks paid L2 with 403 while L0 succeeds', async (t) => {
    const routes = createV3Routes({ l0Only: true, storage: 'json' });
    const srv = await startEphemeralServer(routes);
    t.after(async () => {
      await srv.close();
      routes.close();
    });

    const l0 = await httpJson(srv.baseUrl, '/api/v3/pve/trial/l0', {
      method: 'POST',
      body: { game_id: 'waky-musket-brawl' },
    });
    assert.equal(l0.status, 200);
    assert.equal(l0.json.live_llm_cost_usd, 0);

    const l2 = await httpJson(srv.baseUrl, '/api/v3/pve/session/start', {
      method: 'POST',
      body: { funnel_tier: 'l2', game_id: 'waky-musket-brawl', user_id: 'u1', ensure_starter: true },
    });
    assert.equal(l2.status, 403);
    assert.equal(l2.json.code, 'L0_ONLY_MODE');
  });
});

// =============================================================================
// 4. Frontend Static & Sandbox Smoke Check
// =============================================================================
describe('Frontend Static & node:vm Sandbox Checks', () => {
  test('js/v3-pve-ghost-arena.js loads in node:vm and exposes valid scalar/catalog API', () => {
    const jsCode = fs.readFileSync(FRONTEND_JS_PATH, 'utf8');
    const mockWindow = {
      location: { search: '?game=waky-musket-brawl&seed=20261226&ghost=qwen4_max_anchor&tick=24', href: 'file:///preview.html' },
      document: {
        head: { appendChild() {} },
        documentElement: { setAttribute() {} },
        getElementById: () => null,
        createElement: () => ({ id: '', textContent: '', setAttribute() {}, appendChild() {} }),
      },
      URLSearchParams,
      console,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      Math,
      Date,
      Object,
      Array,
      Number,
      String,
      Boolean,
      JSON,
      RegExp,
      Promise,
    };
    mockWindow.window = mockWindow;
    mockWindow.globalThis = mockWindow;

    const ctx = vm.createContext(mockWindow);
    vm.runInContext(jsCode, ctx, { filename: 'v3-pve-ghost-arena.js' });

    const api = mockWindow.MotionArenaV3?.pveGhost;
    assert.ok(api, 'window.MotionArenaV3.pveGhost must exist');
    for (const fnName of ['mount', 'getCatalog', 'getGameById', 'getCatalogSummary', 'buildDeepLink', 'parseDeepLink', 'createGhostTrajectory', 'evaluateHeartbeat', 'computeArenaPower', 'renderRadarSvg', 'injectStyles']) {
      assert.equal(typeof api[fnName], 'function', `Expected function ${fnName}`);
    }

    const summary = api.getCatalogSummary();
    assert.equal(summary.tier_s_count, 26);
    assert.equal(summary.paid_ocr_count, 0);
    assert.ok(summary.quarantined_excluded.includes('h5-17'));

    const allGames = api.getCatalog({ tab: 'all' });
    assert.equal(allGames.some((g) => g.game_id === 'h5-17'), false);
    assert.equal(allGames.some((g) => g.game_id === 'waky-musket-brawl'), true);

    const link = api.buildDeepLink({ game: 'waky-musket-brawl', seed: 20261226, ghost: 'qwen4_max_anchor', tick: 24 });
    assert.ok(link.includes('game=waky-musket-brawl'));
    assert.ok(link.includes('tick=24'));

    const traj = api.createGhostTrajectory('waky-musket-brawl', 20261226, 'qwen4_max_anchor', 24);
    assert.ok(traj && Array.isArray(traj.ghost_frames) && traj.ghost_frames.length >= 10);
    assert.ok(Array.isArray(traj.player_frames) && traj.player_frames.length >= 10);
    assertNoHiddenStateLeak(traj);

    const hbNormal = api.evaluateHeartbeat({ t_wall_ms: 0, t_virtual_ms: 0, tick: 0 }, { t_wall_ms: 5000, t_virtual_ms: 4800, tick: 12 });
    assert.equal(hbNormal.ok, true);
    const hbSlow = api.evaluateHeartbeat({ t_wall_ms: 0, t_virtual_ms: 0, tick: 0 }, { t_wall_ms: 8000, t_virtual_ms: 5000, tick: 12 });
    assert.equal(hbSlow.ok, false);

    const power = api.computeArenaPower({
      playerScoreNorm: 0.8,
      ghostScoreNorm: 0.72,
      playerDanger: 0.2,
      ghostDanger: 0.3,
      progressPct: 90,
      driftMs: 200,
      ledgerErrorPct: 0,
      ocrUsed: false,
    });
    assert.equal(Array.isArray(power) && power.length === 6, true);
    const svg = api.renderRadarSvg(power);
    assert.ok(svg.includes('<svg'));
    assertNoDarkMilitaryGreenHex(svg, 'renderRadarSvg output');
  });

  test('Static redline scans on js/v3-pve-ghost-arena.js and preview.html', () => {
    const jsCode = fs.readFileSync(FRONTEND_JS_PATH, 'utf8');
    const html = fs.readFileSync(PREVIEW_HTML_PATH, 'utf8');

    // 1. Zero dark/military green hex literals
    assertNoDarkMilitaryGreenHex(jsCode, 'js/v3-pve-ghost-arena.js');
    assertNoDarkMilitaryGreenHex(html, 'preview.html');

    // 2. Zero forbidden model aliases & private paths
    assertCleanPublicText(jsCode, 'js/v3-pve-ghost-arena.js');
    assertCleanPublicText(html, 'preview.html');

    // 3. Zero opacity: 0 pre-hide CSS rules on main content
    const opacityZeroRe = /opacity\s*:\s*0(?:\.0+)?\s*(?:;|}|!)/gi;
    assert.equal(opacityZeroRe.test(jsCode), false, 'js/v3-pve-ghost-arena.js must not have opacity: 0 pre-hide CSS rules');
    assert.equal(opacityZeroRe.test(html), false, 'preview.html must not have opacity: 0 pre-hide CSS rules');

    // 4. Zero external http(s):// img/script/link src/href in preview.html & no relative script src
    assert.equal(/<(?:img|script|link)\b[^>]*\b(?:src|href)\s*=\s*["']https?:\/\//i.test(html), false, 'preview.html must have zero external http(s) img/script/link refs');
    assert.equal(/<script\b[^>]*\bsrc\s*=/i.test(html), false, 'preview.html must be self-contained with zero external/relative script src');
    assert.equal(/<link\b[^>]*\bhref\s*=/i.test(html), false, 'preview.html must be self-contained with zero external/relative link href');

    // 5. All official ghost models listed are valid official names (no informal aliases)
    for (const model of OFFICIAL_GHOST_MODELS) {
      assertCleanPublicText(model, 'OFFICIAL_GHOST_MODELS');
    }

    // 6. Verify backend source files also have zero forbidden model aliases
    for (const f of ['epoch-ledger.mjs', 'sealed-ghost-engine.mjs', 'catalog-registry.mjs', 'routes.mjs']) {
      const src = fs.readFileSync(path.join(REPO_ROOT, 'upgrade-v3', 's3-pve-ledger-ghost', f), 'utf8');
      for (const alias of FORBIDDEN_MODEL_ALIASES) {
        assert.equal(src.includes(alias), false, `${f} must not contain forbidden model alias ${alias}`);
      }
    }
  });
});
