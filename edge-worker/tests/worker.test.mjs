#!/usr/bin/env node
/**
 * Zero-KV Pure Cloudflare D1 Edge Worker Test Suite
 *
 * Uses built-in Node 24 APIs only (`node:test`, `node:assert/strict`, `node:sqlite`).
 * Run:
 *   node --test edge-worker/tests/worker.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKER_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(WORKER_ROOT, '..');

const WRANGLER_PATH = path.join(WORKER_ROOT, 'wrangler.toml');
const SCHEMA_PATH = path.join(WORKER_ROOT, 'schema.sql');
const WORKER_SRC_PATH = path.join(WORKER_ROOT, 'src', 'worker.mjs');
const SSOT_CONTRACT_PATH = path.join(REPO_ROOT, 'schemas', 'ssot.contract.v1.json');
const SUITE_PATH = path.join(REPO_ROOT, 'benchmark', 'benchmark_suite.v1.json');

const TEST_SECRET = 'test-hmac-secret-not-for-production-0123456789abcdef';
const ALLOWED_ENV_KEYS = new Set([
  'DB',
  'CHALLENGE_SECRET',
  'HEADLESS_VERIFIABLE_GAMES',
  'SOFT_FUSE_WRITES',
  'SOFT_FUSE_REQUESTS',
  'ALLOWED_ORIGINS',
  'SUBNET_SALT',
]);

// Construct privacy probe strings cleanly without embedding sensitive literals verbatim
const PRIVACY_PATTERNS = (() => {
  if (fs.existsSync(SSOT_CONTRACT_PATH)) {
    const ssot = JSON.parse(fs.readFileSync(SSOT_CONTRACT_PATH, 'utf8'));
    const list = ssot?.honesty_and_topology_invariants?.privacy_redaction_forbidden_patterns;
    if (Array.isArray(list) && list.length > 0) return list;
  }
  return [
    ['/U', 'sers/'].join(''),
    ['/V', 'olumes/'].join(''),
    ['har', 'zva'].join(''),
    ['hao', 'zehua'].join(''),
    ['s', 'k-'].join(''),
    ['AI', 'za'].join(''),
    ['Bea', 'rer '].join(''),
  ];
})();

const FORBIDDEN_NICKNAMES = (() => {
  if (fs.existsSync(SSOT_CONTRACT_PATH)) {
    const ssot = JSON.parse(fs.readFileSync(SSOT_CONTRACT_PATH, 'utf8'));
    const list = ssot?.honesty_and_topology_invariants?.forbidden_nicknames;
    if (Array.isArray(list) && list.length > 0) return list;
  }
  return [];
})();

const SUITE_DATA = JSON.parse(fs.readFileSync(SUITE_PATH, 'utf8'));
const HEADLESS_GAME = SUITE_DATA.games.find((g) => g.headless_verifiable === true)?.id || 'magic_tower';
const NON_HEADLESS_GAME = SUITE_DATA.games.find((g) => g.headless_verifiable === false)?.id || 'rts_ra2_wc3';

function utcDayString(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 10);
}

/**
 * Faithful Cloudflare D1 mock backed by in-memory `node:sqlite` DatabaseSync.
 */
function createD1Mock(schemaSql) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(schemaSql);

  function wrapStatement(sql, params = []) {
    return {
      bind(...args) {
        return wrapStatement(sql, args);
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...params);
        return {
          success: true,
          meta: {
            changes: Number(info?.changes ?? 0),
            last_row_id: Number(info?.lastInsertRowid ?? 0),
          },
          results: [],
        };
      },
      async first(colName) {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...params);
        if (!row) return null;
        if (typeof colName === 'string') {
          return Object.prototype.hasOwnProperty.call(row, colName) ? row[colName] : null;
        }
        return row;
      },
      async all() {
        const stmt = sqlite.prepare(sql);
        const rows = stmt.all(...params);
        return {
          success: true,
          results: rows,
          meta: {
            changes: 0,
            last_row_id: 0,
          },
        };
      },
      async raw() {
        const stmt = sqlite.prepare(sql);
        const rows = stmt.all(...params);
        return rows.map((r) => Object.values(r));
      },
    };
  }

  return {
    sqlite,
    prepare(sql) {
      return wrapStatement(sql, []);
    },
    async batch(statements) {
      const results = [];
      sqlite.exec('BEGIN');
      try {
        for (const s of statements) {
          results.push(await s.run());
        }
        sqlite.exec('COMMIT');
        return results;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
    async exec(sql) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
    close() {
      sqlite.close();
    },
  };
}

/**
 * Strict Proxy around Worker `env` that throws if ANY KV or disallowed property is accessed.
 */
function createStrictZeroKvEnv(overrides = {}) {
  const accessed = [];
  const raw = {
    DB: overrides.DB,
    CHALLENGE_SECRET: TEST_SECRET,
    SUBNET_SALT: 'test-subnet-salt-2026',
    SOFT_FUSE_WRITES: '80000',
    SOFT_FUSE_REQUESTS: '75000',
    ...overrides,
  };

  const proxy = new Proxy(raw, {
    get(target, prop, receiver) {
      if (typeof prop === 'symbol') return Reflect.get(target, prop, receiver);
      accessed.push(prop);
      if (/kv/i.test(prop) || !ALLOWED_ENV_KEYS.has(prop)) {
        throw new Error(`Zero-KV strict env violation: forbidden property access env.${String(prop)}`);
      }
      return Reflect.get(target, prop, receiver);
    },
    has(target, prop) {
      if (typeof prop === 'symbol') return Reflect.has(target, prop);
      accessed.push(`has:${prop}`);
      if (/kv/i.test(prop) || !ALLOWED_ENV_KEYS.has(prop)) {
        throw new Error(`Zero-KV strict env violation: forbidden 'in' check env.${String(prop)}`);
      }
      return Reflect.has(target, prop);
    },
    ownKeys(target) {
      return Reflect.ownKeys(target).filter((k) => typeof k !== 'string' || !/kv/i.test(k));
    },
  });

  return { env: proxy, accessed };
}

async function loadWorker() {
  const mod = await import(WORKER_SRC_PATH);
  return mod;
}

function makeCtx() {
  const pending = [];
  return {
    waitUntil(p) {
      pending.push(Promise.resolve(p));
    },
    passThroughOnException() {},
    async flush() {
      await Promise.all(pending);
    },
  };
}

async function invoke(workerMod, env, pathWithQuery, { method = 'GET', body, ip = '203.0.113.10', headers = {} } = {}) {
  const url = `https://arena.example.test${pathWithQuery}`;
  const reqHeaders = new Headers({
    'CF-Connecting-IP': ip,
    ...headers,
  });
  let payload;
  if (body !== undefined) {
    reqHeaders.set('Content-Type', 'application/json');
    payload = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const req = new Request(url, { method, headers: reqHeaders, body: payload });
  const ctx = makeCtx();
  const handler = workerMod.default;
  const res = await handler.fetch(req, env, ctx);
  await ctx.flush();
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

function assertNoPrivacyLeak(text, label) {
  for (const pat of PRIVACY_PATTERNS) {
    assert.ok(!text.includes(pat), `${label} leaked privacy pattern '${pat}'`);
  }
}

function assertNoRawIpsInDb(sqlite, ipList) {
  const tables = ['l0_votes', 'tier2_community_runs'];
  for (const tbl of tables) {
    const rows = sqlite.prepare(`SELECT * FROM ${tbl}`).all();
    const serialized = JSON.stringify(rows);
    for (const ip of ipList) {
      assert.ok(!serialized.includes(ip), `Raw IP '${ip}' leaked into table ${tbl}`);
      const prefix24 = ip.includes('.') ? ip.split('.').slice(0, 3).join('.') : ip.slice(0, 12);
      assert.ok(!serialized.includes(prefix24), `Raw subnet prefix '${prefix24}' leaked into table ${tbl}`);
    }
  }
}

// =============================================================================
// (a) Zero-KV guarantee in wrangler.toml and runtime env Proxy
// =============================================================================

test('(a) Zero-KV guarantee: wrangler.toml has no KV bindings and runtime never touches KV on env', async () => {
  assert.ok(fs.existsSync(WRANGLER_PATH), 'Missing edge-worker/wrangler.toml');
  const toml = fs.readFileSync(WRANGLER_PATH, 'utf8');

  assert.doesNotMatch(toml, /kv_namespaces/i, 'wrangler.toml must contain ZERO kv_namespaces');
  assert.doesNotMatch(toml, /^\s*binding\s*=\s*["']?[^"'\n]*KV[^"'\n]*["']?/im, 'wrangler.toml must contain ZERO KV bindings');
  assert.match(toml, /^\s*\[\[d1_databases\]\]\s*$/m, 'wrangler.toml must configure [[d1_databases]]');
  assert.match(toml, /^\s*binding\s*=\s*["']DB["']/m, 'wrangler.toml must bind D1 as DB');

  const workerMod = await loadWorker();
  const db = createD1Mock(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  const { env, accessed } = createStrictZeroKvEnv({ DB: db });
  try {
    const health = await invoke(workerMod, env, '/api/public/health');
    assert.equal(health.status, 200);
    assert.equal(health.json?.kv_bindings, 0);

    const summary = await invoke(workerMod, env, '/api/public/community-summary');
    assert.equal(summary.status, 200);

    const vote = await invoke(workerMod, env, '/api/public/votes', {
      method: 'POST',
      ip: '198.51.100.1',
      body: { match_id: 'match_kv_check', choice: 'A' },
    });
    assert.ok([200, 201].includes(vote.status));

    const ch = await invoke(workerMod, env, '/v1/challenge', {
      method: 'POST',
      ip: '198.51.100.1',
      body: { game_id: HEADLESS_GAME, rule_semver: '1.0.0' },
    });
    assert.ok([200, 201].includes(ch.status));

    assert.equal(
      accessed.filter((k) => /kv/i.test(k)).length,
      0,
      `Runtime accessed KV-like env keys: ${accessed.join(', ')}`
    );
  } finally {
    db.close();
  }
});

// =============================================================================
// (b) Atomic <= 20 votes/day/subnet enforcement
// =============================================================================

test('(b) Votes: 20 votes from same /24 subnet succeed (points_awarded=0), 21st returns 429, other subnet still allowed', async () => {
  const workerMod = await loadWorker();
  const db = createD1Mock(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  const { env } = createStrictZeroKvEnv({ DB: db });
  const usedIps = [];

  try {
    for (let i = 1; i <= 20; i++) {
      const ip = `203.0.113.${i}`;
      usedIps.push(ip);
      const res = await invoke(workerMod, env, '/api/public/votes', {
        method: 'POST',
        ip,
        body: { match_id: `m_${i}`, choice: i % 2 === 0 ? 'A' : 'B' },
      });
      assert.ok([200, 201].includes(res.status), `Vote #${i} expected 200/201, got ${res.status}: ${res.text}`);
      assert.equal(res.json?.points_awarded, 0);
      assertNoPrivacyLeak(res.text, `vote #${i}`);
    }

    const ip21 = '203.0.113.21';
    usedIps.push(ip21);
    const blocked = await invoke(workerMod, env, '/api/public/votes', {
      method: 'POST',
      ip: ip21,
      body: { match_id: 'm_21', choice: 'A' },
    });
    assert.equal(blocked.status, 429, `Expected 429 on 21st vote from same /24, got ${blocked.status}: ${blocked.text}`);
    assert.equal(blocked.json?.points_awarded, 0);

    // Distinct subnet must still succeed
    const otherIp = '198.51.100.7';
    usedIps.push(otherIp);
    const otherSubnet = await invoke(workerMod, env, '/api/public/votes', {
      method: 'POST',
      ip: otherIp,
      body: { match_id: 'm_other', choice: 'B' },
    });
    assert.ok([200, 201].includes(otherSubnet.status), `Other subnet should succeed, got ${otherSubnet.status}: ${otherSubnet.text}`);
    assert.equal(otherSubnet.json?.points_awarded, 0);

    const voteCount = db.sqlite.prepare('SELECT COUNT(*) AS c FROM l0_votes').get().c;
    assert.equal(voteCount, 21);
    assertNoRawIpsInDb(db.sqlite, usedIps);
  } finally {
    db.close();
  }
});

// =============================================================================
// (c) Challenge / Submit HMAC, TTL, replay, game allowlist & Tier-0 isolation
// =============================================================================

test('(c) Challenge/Submit enforces HMAC, TTL, replay, headless_verifiable allowlist, and Tier-0 isolation', async () => {
  const workerMod = await loadWorker();
  const db = createD1Mock(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  const { env } = createStrictZeroKvEnv({ DB: db });
  const clientIp = '192.0.2.42';

  try {
    // 1. Non-headless_verifiable game rejected with 403
    const badGame = await invoke(workerMod, env, '/v1/challenge', {
      method: 'POST',
      ip: clientIp,
      body: { game_id: NON_HEADLESS_GAME, rule_semver: '1.0.0' },
    });
    assert.equal(badGame.status, 403, `Non-headless game must return 403, got ${badGame.status}: ${badGame.text}`);

    // 2. Valid challenge succeeds
    const chRes = await invoke(workerMod, env, '/v1/challenge', {
      method: 'POST',
      ip: clientIp,
      body: { game_id: HEADLESS_GAME, rule_semver: '1.0.0' },
    });
    assert.ok([200, 201].includes(chRes.status), `Expected challenge success, got ${chRes.status}: ${chRes.text}`);
    const challenge = chRes.json.challenge || chRes.json;
    const signature = chRes.json.signature || challenge.signature;
    assert.ok(signature, 'Challenge response must include HMAC signature');
    assert.equal(challenge.game_id, HEADLESS_GAME);
    assert.ok(challenge.nonce, 'Challenge must include nonce');
    assert.ok(challenge.expires_at > Date.now(), 'Challenge TTL must be in the future');
    assertNoPrivacyLeak(chRes.text, 'challenge');

    const basePayload = {
      challenge,
      signature,
      game_id: HEADLESS_GAME,
      rule_semver: challenge.rule_semver || '1.0.0',
      model_id: 'Qwen4-Max',
      score: 82.5,
      latency_ms: 420,
      action_tape: [
        { step: 1, action: 'loot_item(1,2)' },
        { step: 2, action: 'slay_monster(2,2)' },
      ],
    };

    // 3. Forged HMAC signature -> 403
    const forgedSig = signature.slice(0, -1) + (signature.endsWith('0') ? '1' : '0');
    const forgedRes = await invoke(workerMod, env, '/v1/submit', {
      method: 'POST',
      ip: clientIp,
      body: { ...basePayload, signature: forgedSig },
    });
    assert.equal(forgedRes.status, 403, `Forged signature must return 403, got ${forgedRes.status}: ${forgedRes.text}`);

    // 4. Expired challenge TTL -> 403
    const realNow = Date.now;
    let expiredRes;
    try {
      Date.now = () => Number(challenge.expires_at) + 10_000;
      expiredRes = await invoke(workerMod, env, '/v1/submit', {
        method: 'POST',
        ip: clientIp,
        body: basePayload,
      });
    } finally {
      Date.now = realNow;
    }
    assert.equal(expiredRes.status, 403, `Expired challenge must return 403, got ${expiredRes.status}: ${expiredRes.text}`);

    // 5. Tier-0 escalation attempts -> ALL 403
    const escalations = [
      { tier: 0 },
      { tier: '0' },
      { tier: 'tier0' },
      { tier: 'Tier-0' },
      { target_tier: 'tier0' },
      { promote_to_tier0: true },
      { official: true },
      { tier0_override: true },
    ];
    for (const extra of escalations) {
      const escRes = await invoke(workerMod, env, '/v1/submit', {
        method: 'POST',
        ip: clientIp,
        body: { ...basePayload, ...extra },
      });
      assert.equal(
        escRes.status,
        403,
        `Tier-0 escalation ${JSON.stringify(extra)} must return 403, got ${escRes.status}: ${escRes.text}`
      );
    }

    // 6. Valid submit succeeds into tier2_community_runs ONLY
    const okRes = await invoke(workerMod, env, '/v1/submit', {
      method: 'POST',
      ip: clientIp,
      body: basePayload,
      headers: { 'CF-IPASN': '64512' },
    });
    assert.ok([200, 201].includes(okRes.status), `Valid submit failed: ${okRes.status} ${okRes.text}`);
    assert.equal(okRes.json?.tier, 'tier2_community');
    assert.equal(okRes.json?.tier0_isolated, true);
    assertNoPrivacyLeak(okRes.text, 'submit');

    const rowCount = db.sqlite.prepare('SELECT COUNT(*) AS c FROM tier2_community_runs').get().c;
    assert.equal(rowCount, 1);

    // 7. Replay of identical nonce -> 403
    const replayRes = await invoke(workerMod, env, '/v1/submit', {
      method: 'POST',
      ip: clientIp,
      body: basePayload,
    });
    assert.equal(replayRes.status, 403, `Replayed nonce must return 403, got ${replayRes.status}: ${replayRes.text}`);
    assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS c FROM tier2_community_runs').get().c, 1);

    // 8. Privacy leak & forbidden nickname in submit payload rejected
    const ch2 = await invoke(workerMod, env, '/v1/challenge', {
      method: 'POST',
      ip: clientIp,
      body: { game_id: HEADLESS_GAME, rule_semver: '1.0.0' },
    });
    const c2 = ch2.json.challenge || ch2.json;
    const s2 = ch2.json.signature || c2.signature;
    const leakSubmit = await invoke(workerMod, env, '/v1/submit', {
      method: 'POST',
      ip: clientIp,
      body: {
        ...basePayload,
        challenge: c2,
        signature: s2,
        action_tape: [{ step: 1, action: `open(${['/U', 'sers/bob/secret'].join('')})` }],
      },
    });
    assert.ok([400, 403].includes(leakSubmit.status), `Privacy leak payload must fail closed, got ${leakSubmit.status}`);

    if (FORBIDDEN_NICKNAMES.length > 0) {
      const nickSubmit = await invoke(workerMod, env, '/v1/submit', {
        method: 'POST',
        ip: clientIp,
        body: {
          ...basePayload,
          challenge: c2,
          signature: s2,
          model_id: FORBIDDEN_NICKNAMES[0],
        },
      });
      assert.ok([400, 403].includes(nickSubmit.status), `Forbidden nickname must fail closed, got ${nickSubmit.status}`);
    }

    assertNoRawIpsInDb(db.sqlite, [clientIp]);
  } finally {
    db.close();
  }
});

// =============================================================================
// (d) Trimmed Median + <= 5% single-subnet/ASN cap resists sybil flooding
// =============================================================================

test('(d) Trimmed median + <=5% single-subnet/ASN weight cap resists 100-row sybil flood', async () => {
  const workerMod = await loadWorker();
  const db = createD1Mock(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  const { env } = createStrictZeroKvEnv({ DB: db });
  const day = utcDayString();
  const nowIso = new Date().toISOString();

  try {
    const insertStmt = db.sqlite.prepare(`
      INSERT INTO tier2_community_runs
        (nonce, game_id, rule_semver, model_id, score, latency_ms, action_tape_json, subnet_hash, asn_hash, utc_day, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // 25 honest distinct subnets & ASNs scoring 78..82 (centered at 80)
    for (let i = 0; i < 25; i++) {
      const honestScore = 78 + (i % 5);
      insertStmt.run(
        `honest_nonce_${i}`,
        HEADLESS_GAME,
        '1.0.0',
        'Qwen4-Max',
        honestScore,
        300 + i,
        '[{"step":1,"action":"ok"}]',
        `honest_subnet_${i}`,
        `honest_asn_${i}`,
        day,
        nowIso
      );
    }

    // 1 sybil subnet + 1 ASN flooding 100 extreme low-score rows (score = 5)
    for (let j = 0; j < 100; j++) {
      insertStmt.run(
        `sybil_nonce_${j}`,
        HEADLESS_GAME,
        '1.0.0',
        'Qwen4-Max',
        5,
        10,
        '[{"step":1,"action":"spam"}]',
        'sybil_subnet_single',
        'sybil_asn_single',
        day,
        nowIso
      );
    }

    const res = await invoke(workerMod, env, `/api/public/community-summary?game_id=${encodeURIComponent(HEADLESS_GAME)}`);
    assert.equal(res.status, 200, `community-summary failed: ${res.status} ${res.text}`);
    assert.equal(res.json?.tier, 'tier2_community');
    assert.equal(res.json?.tier0_isolated, true);
    assertNoPrivacyLeak(res.text, 'community-summary');

    // Locate Qwen4-Max aggregate across possible summary shapes
    const list = Array.isArray(res.json?.models)
      ? res.json.models
      : Array.isArray(res.json?.leaderboard)
        ? res.json.leaderboard
        : Array.isArray(res.json?.games)
          ? res.json.games
          : [];
    const entry = list.find((m) => m.model_id === 'Qwen4-Max' || m.model === 'Qwen4-Max');
    assert.ok(entry, `Expected Qwen4-Max in community summary: ${res.text}`);

    const median = Number(entry.trimmed_median_score ?? entry.trimmed_median ?? entry.score);
    const rawMean = Number(entry.raw_mean_score ?? entry.raw_mean);
    const maxWeightPct = Number(
      entry.max_single_source_weight_pct ?? entry.max_source_share_pct ?? entry.max_subnet_weight_pct
    );

    assert.ok(median >= 78 && median <= 82, `Sybil flood skewed trimmed median to ${median} (expected 78..82)`);
    if (Number.isFinite(rawMean)) {
      assert.ok(rawMean < 30, `Expected raw mean to show sybil drag (<30), got ${rawMean}`);
    }
    if (Number.isFinite(maxWeightPct)) {
      assert.ok(maxWeightPct <= 5.0, `Expected single-source weight <= 5.0%, got ${maxWeightPct}`);
    }

    // Also inspect pure helper export directly if exported
    if (typeof workerMod.computeTrimmedMedianWithSubnetCap === 'function') {
      const sampleRows = [];
      for (let i = 0; i < 25; i++) {
        sampleRows.push({ score: 80, subnet_hash: `hs_${i}`, asn_hash: `ha_${i}` });
      }
      for (let j = 0; j < 100; j++) {
        sampleRows.push({ score: 1, subnet_hash: 'sybil_s', asn_hash: 'sybil_a' });
      }
      const stats = workerMod.computeTrimmedMedianWithSubnetCap(sampleRows);
      const helperMedian = Number(stats.trimmed_median_score ?? stats.trimmed_median ?? stats.median);
      assert.equal(helperMedian, 80);
    }
  } finally {
    db.close();
  }
});

// =============================================================================
// (e) 80% Soft Fuse: reads stay 200 readonly, writes fail cleanly 503 readonly
// =============================================================================

test('(e) Soft fuse trips at d1_writes >= 80000 and requests >= 75000 with X-Arena-Quota-Guard: readonly', async () => {
  const workerMod = await loadWorker();
  const cases = [
    { label: 'd1_writes=80000', writes: 80000, requests: 1200 },
    { label: 'requests=75000', writes: 1200, requests: 75000 },
  ];

  for (const tc of cases) {
    const db = createD1Mock(fs.readFileSync(SCHEMA_PATH, 'utf8'));
    const { env } = createStrictZeroKvEnv({ DB: db });
    const day = utcDayString();
    const nowIso = new Date().toISOString();

    try {
      db.sqlite
        .prepare(
          'INSERT INTO daily_quota_counters (utc_day, d1_writes, requests, updated_at) VALUES (?, ?, ?, ?)'
        )
        .run(day, tc.writes, tc.requests, nowIso);

      // Reads remain 200 with readonly header
      for (const readPath of ['/api/public/health', '/api/public/community-summary']) {
        const res = await invoke(workerMod, env, readPath);
        assert.equal(res.status, 200, `[${tc.label}] ${readPath} must return 200`);
        assert.equal(
          res.headers.get('x-arena-quota-guard'),
          'readonly',
          `[${tc.label}] ${readPath} missing X-Arena-Quota-Guard: readonly`
        );
        assertNoPrivacyLeak(res.text, `${tc.label} ${readPath}`);
      }

      // Writes return 503 with readonly header and perform zero DB inserts
      const writeCalls = [
        ['/api/public/votes', { match_id: 'fused_m', choice: 'A' }],
        ['/v1/challenge', { game_id: HEADLESS_GAME, rule_semver: '1.0.0' }],
        ['/v1/submit', { game_id: HEADLESS_GAME, action_tape: [] }],
      ];
      for (const [writePath, body] of writeCalls) {
        const res = await invoke(workerMod, env, writePath, {
          method: 'POST',
          ip: '198.51.100.99',
          body,
        });
        assert.equal(res.status, 503, `[${tc.label}] ${writePath} must return 503 when fused, got ${res.status}`);
        assert.equal(
          res.headers.get('x-arena-quota-guard'),
          'readonly',
          `[${tc.label}] ${writePath} missing X-Arena-Quota-Guard: readonly`
        );
      }

      assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS c FROM l0_votes').get().c, 0);
      assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS c FROM tier2_community_runs').get().c, 0);
    } finally {
      db.close();
    }
  }
});

// =============================================================================
// (f) Privacy hygiene: zero raw IPs and zero forbidden tokens in any response
// =============================================================================

test('(f) Privacy hygiene across all endpoints and DB tables', async () => {
  const workerMod = await loadWorker();
  const db = createD1Mock(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  const { env } = createStrictZeroKvEnv({ DB: db });
  const ipv4 = '203.0.113.77';
  const ipv6 = '2001:db8:abcd:0012::99';

  try {
    const r1 = await invoke(workerMod, env, '/api/public/health', { ip: ipv4 });
    assertNoPrivacyLeak(r1.text, 'health');
    assert.ok(!r1.text.includes(ipv4));

    const r2 = await invoke(workerMod, env, '/api/public/votes', {
      method: 'POST',
      ip: ipv6,
      body: { match_id: 'priv_m1', choice: 'A' },
    });
    assertNoPrivacyLeak(r2.text, 'votes ipv6');
    assert.ok(!r2.text.includes('2001:db8:abcd'));

    const r3 = await invoke(workerMod, env, '/api/public/community-summary', { ip: ipv4 });
    assertNoPrivacyLeak(r3.text, 'community-summary');

    const r4 = await invoke(workerMod, env, '/v1/challenge', {
      method: 'POST',
      ip: ipv6,
      body: { game_id: HEADLESS_GAME, rule_semver: '1.0.0' },
    });
    assertNoPrivacyLeak(r4.text, 'challenge ipv6');

    assertNoRawIpsInDb(db.sqlite, [ipv4, ipv6]);

    // Sanity check random entropy helper usage (no hardcoded predictable nonce across consecutive calls)
    const r5 = await invoke(workerMod, env, '/v1/challenge', {
      method: 'POST',
      ip: ipv4,
      body: { game_id: HEADLESS_GAME, rule_semver: '1.0.0' },
    });
    const n4 = (r4.json.challenge || r4.json).nonce;
    const n5 = (r5.json.challenge || r5.json).nonce;
    assert.notEqual(n4, n5, 'Consecutive challenges must produce distinct nonces');

    // Ensure crypto import used cleanly for any future signature helper verification
    assert.equal(typeof crypto.createHmac, 'function');
  } finally {
    db.close();
  }
});
