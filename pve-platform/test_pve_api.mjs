#!/usr/bin/env node
/**
 * Comprehensive Automated Tests for MotionArena Human-vs-LLM Arena Gateway (`server.mjs`)
 * Runs with built-in Node.js 24 test runner:
 *   node --test ./pve-platform/test_pve_api.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  createPveApp,
  redactSecrets,
  validateOutboundBaseUrl,
  calcMagicTowerDamage,
  MAGPIE_MODEL_MAP,
} from './server.mjs';

const TEST_BASE_DIR = `<LOCAL_BUILD_ARTIFACT>).toString('hex')}`;

function createCookieJar() {
  const map = new Map();
  return {
    capture(res) {
      const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
      for (const raw of setCookies) {
        const [pair, ...attrs] = raw.split(';').map((s) => s.trim());
        const eq = pair.indexOf('=');
        if (eq <= 0) continue;
        const name = pair.slice(0, eq);
        const val = pair.slice(eq + 1);
        const maxAgeAttr = attrs.find((a) => /^max-age=/i.test(a));
        if (maxAgeAttr && Number(maxAgeAttr.split('=')[1]) <= 0) {
          map.delete(name);
        } else {
          map.set(name, val);
        }
      }
      return setCookies;
    },
    header() {
      return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    },
    has(name) {
      return map.has(name);
    },
    clear() {
      map.clear();
    },
  };
}

async function apiFetch(baseUrl, pathname, { method = 'GET', body, headers = {}, jar } = {}) {
  const reqHeaders = { ...headers };
  if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
  }
  if (jar) {
    const cookieStr = jar.header();
    if (cookieStr) reqHeaders.Cookie = cookieStr;
  }
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const setCookies = jar ? jar.capture(res) : (res.headers.getSetCookie ? res.headers.getSetCookie() : []);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, setCookies, json, text };
}

function startMockOpenAIServer(handler) {
  return new Promise((resolve) => {
    const srv = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const raw = Buffer.concat(chunks).toString('utf8');
      let parsed = {};
      try { parsed = JSON.parse(raw); } catch {}
      await handler(req, res, parsed);
    });
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}/v1`,
        close: () => new Promise((r) => srv.close(() => r())),
      });
    });
  });
}

function scanDirectoryForSecret(dir, secret) {
  const hits = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      hits.push(...scanDirectoryForSecret(full, secret));
    } else {
      const buf = fs.readFileSync(full);
      if (buf.includes(Buffer.from(secret, 'utf8'))) {
        hits.push(full);
      }
    }
  }
  return hits;
}

async function startIsolatedApp(suffix, extraOpts = {}) {
  const dataDir = path.join(TEST_BASE_DIR, suffix);
  const app = createPveApp({
    dataDir,
    allowLocalByok: true,
    officialUpstreamUrl: '',
    authRateLimit: 200,
    moveRateLimit: 500,
    ...extraOpts,
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  return {
    app,
    dataDir,
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () => app.close(),
  };
}

test.after(() => {
  try {
    fs.rmSync(TEST_BASE_DIR, { recursive: true, force: true });
  } catch {}
});

// =============================================================================
// 1. Official Model Catalog & Static Security Hygiene
// =============================================================================

test('GET /api/models returns strict official model names & exact per-turn pricing', async () => {
  const ctx = await startIsolatedApp('catalog');
  try {
    const res = await apiFetch(ctx.baseUrl, '/api/models');
    assert.equal(res.status, 200);
    const byId = new Map(res.json.models.map((m) => [m.model_id, m]));

    // Verify exact required official names & prices
    assert.equal(byId.get('free_demo')?.credit_cost_per_turn, 0);
    assert.equal(byId.get('free_demo')?.requires_auth, false);
    assert.equal(byId.get('Qwen4-35B')?.credit_cost_per_turn, 2);
    assert.equal(byId.get('Qwen4-35B')?.requires_auth, true);
    assert.equal(byId.get('DeepSeek-V4.1-Flash')?.credit_cost_per_turn, 2);
    assert.equal(byId.get('DeepSeek-V4.1-Flash')?.requires_auth, true);
    assert.equal(byId.get('Qwen4-Max')?.credit_cost_per_turn, 5);
    assert.equal(byId.get('Qwen4-Max')?.requires_auth, true);
    assert.equal(byId.get('DeepSeek-V4-Pro')?.credit_cost_per_turn, 5);
    assert.equal(byId.get('DeepSeek-V4-Pro')?.requires_auth, true);
    assert.equal(byId.get('GLM-5.4')?.credit_cost_per_turn, 5);
    assert.equal(byId.get('GLM-5.4')?.requires_auth, true);

    // Ensure informal nicknames never appear
    assert.doesNotMatch(res.text, /DS快版|千问Max/);
    assert.ok(Array.isArray(res.json.byok_presets) && res.json.byok_presets.length >= 5);

    // Server internals must NEVER be served over static HTTP
    const leak1 = await apiFetch(ctx.baseUrl, '/server.mjs');
    assert.equal(leak1.status, 404);
    const leak2 = await apiFetch(ctx.baseUrl, '/schema.sql');
    assert.equal(leak2.status, 404);
  } finally {
    await ctx.close();
  }
});

// =============================================================================
// 2. Guest BYOK Works WITHOUT Login, 0 Credits Deducted, Zero Key Persistence
// =============================================================================

test('Guest BYOK offline & live match works WITHOUT login, 0 credits, zero API key on disk', async () => {
  const secretKey = 'sk-byok-guest-zero-persist-secret-987654321';
  let seenAuthHeader = null;

  const mockByok = await startMockOpenAIServer((req, res) => {
    seenAuthHeader = req.headers.authorization || null;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                row: 4,
                col: 5,
                inner_os: '通过用户自有 BYOK 通道直连推理，紧贴中心 (4,5) 抢占先机。',
                public_reply: 'BYOK 落子 (5行, 6列)。',
              }),
            },
          },
        ],
        usage: { prompt_tokens: 112, completion_tokens: 48 },
      })
    );
  });

  const ctx = await startIsolatedApp('guest-byok');
  try {
    // Confirm guest state
    const me = await apiFetch(ctx.baseUrl, '/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.json.authenticated, false);
    assert.equal(me.json.mode, 'guest');

    // A) Guest BYOK offline Gomoku (no login, no key)
    const offlineCreate = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      body: {
        game_id: 'pve_gomoku',
        provider_mode: 'byok',
        model_id: 'byok-local-demo',
        base_url: 'demo://offline',
        opponent_name: '本地毒舌棋圣',
        persona_prompt: '你是一个激进进攻型五子棋高手',
      },
    });
    assert.equal(offlineCreate.status, 201);
    assert.equal(offlineCreate.json.cost_per_turn, 0);
    assert.equal(offlineCreate.json.billing_mode, 'byok_zero_fee');
    assert.equal(offlineCreate.json.match.ai_backend, 'byok_offline_demo');

    const offlineMove = await apiFetch(ctx.baseUrl, `/api/pve/matches/${offlineCreate.json.match.id}/move`, {
      method: 'POST',
      body: { row: 4, col: 4 },
    });
    assert.equal(offlineMove.status, 200);
    assert.equal(offlineMove.json.cost_credits, 0);
    assert.equal(offlineMove.json.ai_turn.billing_status, 'zero_byok');
    assert.ok(offlineMove.json.ai_turn.inner_os.length > 0);
    assert.equal(offlineMove.json.state.board[4][4], 1);

    // B) Guest BYOK LIVE OpenAI-compatible match with X-User-API-Key header
    const liveCreate = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      headers: { 'X-User-API-Key': secretKey },
      body: {
        game_id: 'pve_gomoku',
        provider_mode: 'byok',
        model_id: 'my-custom-qwen-byok',
        base_url: `${mockByok.url}?ignored_secret=${secretKey}`,
        opponent_name: '自带 Key 选手',
      },
    });
    assert.equal(liveCreate.status, 201);
    assert.equal(liveCreate.json.match.ai_backend, 'byok_live_llm');
    assert.doesNotMatch(liveCreate.text, new RegExp(secretKey));

    const liveMove = await apiFetch(ctx.baseUrl, `/api/pve/matches/${liveCreate.json.match.id}/move`, {
      method: 'POST',
      headers: { 'X-User-API-Key': secretKey },
      body: { row: 4, col: 4 },
    });
    assert.equal(liveMove.status, 200);
    assert.equal(seenAuthHeader, `Bearer ${secretKey}`);
    assert.equal(liveMove.json.cost_credits, 0);
    assert.equal(liveMove.json.ai_backend, 'byok_live_llm');
    assert.deepEqual(liveMove.json.ai_turn.action, { row: 4, col: 5 });
    assert.doesNotMatch(liveMove.text, new RegExp(secretKey));

    // Verify match detail response has zero secret trace
    const detail = await apiFetch(ctx.baseUrl, `/api/pve/matches/${liveCreate.json.match.id}`);
    assert.equal(detail.status, 200);
    assert.doesNotMatch(detail.text, new RegExp(secretKey));

    // Verify ZERO occurrences of BYOK API key anywhere on disk (including SQLite DB & WAL!)
    ctx.app.db.exec('PRAGMA wal_checkpoint(FULL);');
    const diskHits = scanDirectoryForSecret(ctx.dataDir, secretKey);
    assert.deepEqual(diskHits, [], `BYOK API key leaked to disk: ${diskHits.join(', ')}`);
  } finally {
    await mockByok.close();
    await ctx.close();
  }
});

// =============================================================================
// 3. Official Flagship Model WITHOUT Login -> 401 AUTH_REQUIRED
// =============================================================================

test('Official paid flagship model WITHOUT login returns 401 AUTH_REQUIRED; free_demo allowed', async () => {
  const ctx = await startIsolatedApp('auth-gate');
  try {
    // Flagship Official model blocked without login
    for (const modelId of ['Qwen4-Max', 'DeepSeek-V4-Pro', 'GLM-5.4', 'Qwen4-35B', 'DeepSeek-V4.1-Flash']) {
      const blocked = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
        method: 'POST',
        body: { game_id: 'pve_gametheory', provider_mode: 'official', model_id: modelId },
      });
      assert.equal(blocked.status, 401, `Expected 401 for unauthenticated ${modelId}`);
      assert.equal(blocked.json.error.code, 'AUTH_REQUIRED');
    }

    // Wallet & demo topup also require login
    const w = await apiFetch(ctx.baseUrl, '/api/wallet');
    assert.equal(w.status, 401);
    assert.equal(w.json.error.code, 'AUTH_REQUIRED');

    const t = await apiFetch(ctx.baseUrl, '/api/wallet/topup-demo', { method: 'POST', body: { amount: 50 } });
    assert.equal(t.status, 401);
    assert.equal(t.json.error.code, 'AUTH_REQUIRED');

    // Official free_demo trial works without login at 0 credits
    const trial = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      body: { game_id: 'pve_gametheory', provider_mode: 'official', model_id: 'free_demo' },
    });
    assert.equal(trial.status, 201);
    assert.equal(trial.json.cost_per_turn, 0);
    const mv = await apiFetch(ctx.baseUrl, `/api/pve/matches/${trial.json.match.id}/move`, {
      method: 'POST',
      body: { choice: 'cooperate' },
    });
    assert.equal(mv.status, 200);
    assert.equal(mv.json.cost_credits, 0);
    assert.equal(mv.json.ai_backend, 'official_sandbox_sim');
  } finally {
    await ctx.close();
  }
});

// =============================================================================
// 4. Register/Login -> Starter 100 pts -> Exact Per-Turn Deduction -> 402 Zero Balance + Topup Demo
// =============================================================================

test('Register/Login -> 100 starter credits -> Official match deductions -> 402 INSUFFICIENT_QUOTA -> sandbox topup', async () => {
  const ctx = await startIsolatedApp('quota-ledger');
  const jar = createCookieJar();
  try {
    // Register account
    const reg = await apiFetch(ctx.baseUrl, '/api/auth/register', {
      method: 'POST',
      jar,
      body: { username: 'arena_hero', password: 'StrongPassword!2026', display_name: '棋坛侠客' },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.wallet.available_credits, 100);
    assert.equal(reg.json.wallet.held_credits, 0);
    assert.ok(jar.has('ma_pve_sid'), 'Expected HttpOnly session cookie');
    assert.match(reg.setCookies.join('; '), /HttpOnly/i);
    assert.match(reg.setCookies.join('; '), /SameSite=Lax/i);

    // Password is NOT stored in plaintext in DB
    const userDbRow = ctx.app.db.prepare('SELECT password_hash FROM users WHERE username = ?').get('arena_hero');
    assert.ok(userDbRow.password_hash.startsWith('scrypt$'));
    assert.doesNotMatch(userDbRow.password_hash, /StrongPassword/);

    // Logout & verify /api/auth/me is guest, then Login again
    const out = await apiFetch(ctx.baseUrl, '/api/auth/logout', { method: 'POST', jar });
    assert.equal(out.status, 200);
    const guestCheck = await apiFetch(ctx.baseUrl, '/api/auth/me', { jar });
    assert.equal(guestCheck.json.authenticated, false);

    // Bad password rejected with 401
    const badLogin = await apiFetch(ctx.baseUrl, '/api/auth/login', {
      method: 'POST',
      jar,
      body: { username: 'arena_hero', password: 'WrongPassword!' },
    });
    assert.equal(badLogin.status, 401);

    // Valid login succeeds
    const goodLogin = await apiFetch(ctx.baseUrl, '/api/auth/login', {
      method: 'POST',
      jar,
      body: { username: 'arena_hero', password: 'StrongPassword!2026' },
    });
    assert.equal(goodLogin.status, 200);
    assert.equal(goodLogin.json.wallet.available_credits, 100);

    // Play 4 complete 5-round Prisoner's Dilemma matches against Qwen4-Max (5 pts/turn x 20 turns = 100 pts)
    let expectedBalance = 100;
    for (let m = 0; m < 4; m++) {
      const created = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
        method: 'POST',
        jar,
        body: { game_id: 'pve_gametheory', provider_mode: 'official', model_id: 'Qwen4-Max' },
      });
      assert.equal(created.status, 201);
      assert.equal(created.json.cost_per_turn, 5);
      const matchId = created.json.match.id;

      for (let r = 0; r < 5; r++) {
        const moveRes = await apiFetch(ctx.baseUrl, `/api/pve/matches/${matchId}/move`, {
          method: 'POST',
          jar,
          body: { choice: r % 2 === 0 ? 'cooperate' : 'defect' },
        });
        assert.equal(moveRes.status, 200);
        expectedBalance -= 5;
        assert.equal(moveRes.json.cost_credits, 5);
        assert.equal(moveRes.json.remaining_balance, expectedBalance);
        assert.equal(moveRes.json.ai_backend, 'official_sandbox_sim');
        if (r === 4) {
          assert.equal(moveRes.json.match.status, 'completed');
          assert.equal(moveRes.json.elo_update.ranked, true);
        }
      }
    }

    assert.equal(expectedBalance, 0);

    // Verify wallet & double-entry conservation (SUM(available_delta) == 0, SUM(held_delta) == 0)
    const walletRes = await apiFetch(ctx.baseUrl, '/api/wallet', { jar });
    assert.equal(walletRes.status, 200);
    assert.equal(walletRes.json.wallet.available_credits, 0);
    assert.equal(walletRes.json.wallet.held_credits, 0);
    assert.equal(walletRes.json.wallet.lifetime_spent, 100);
    assert.ok(walletRes.json.quota_ledger.some((e) => e.entry_type === 'starter_grant'));
    assert.ok(walletRes.json.quota_ledger.some((e) => e.entry_type === 'hold'));
    assert.ok(walletRes.json.quota_ledger.some((e) => e.entry_type === 'settle'));

    const ledgerSum = ctx.app.db
      .prepare('SELECT SUM(available_delta) AS av, SUM(held_delta) AS hd FROM quota_ledger WHERE user_id = ?')
      .get(reg.json.user.id);
    assert.equal(ledgerSum.av, 0);
    assert.equal(ledgerSum.hd, 0);

    // At zero balance, Official paid match creation MUST return 402 INSUFFICIENT_QUOTA
    const lowBalanceCreate = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar,
      body: { game_id: 'pve_debate', provider_mode: 'official', model_id: 'Qwen4-Max' },
    });
    assert.equal(lowBalanceCreate.status, 402);
    assert.equal(lowBalanceCreate.json.error.code, 'INSUFFICIENT_QUOTA');

    // Sandbox demo top-up adds credits cleanly marked sandbox_demo: true
    const topup = await apiFetch(ctx.baseUrl, '/api/wallet/topup-demo', {
      method: 'POST',
      jar,
      body: { amount: 6 },
    });
    assert.equal(topup.status, 200);
    assert.equal(topup.json.sandbox_demo, true);
    assert.equal(topup.json.wallet.available_credits, 6);

    // Start Qwen4-Max debate (balance=6 >= 5 -> OK), turn 1 leaves 1 pt, turn 2 MUST fail with 402 INSUFFICIENT_QUOTA!
    const debate = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar,
      body: { game_id: 'pve_debate', provider_mode: 'official', model_id: 'Qwen4-Max' },
    });
    assert.equal(debate.status, 201);
    const turn1 = await apiFetch(ctx.baseUrl, `/api/pve/matches/${debate.json.match.id}/move`, {
      method: 'POST',
      jar,
      body: { argument: '因为人类情感的珍贵恰恰在于不可预测和共同成长，这不是算法拟合能够替代的！' },
    });
    assert.equal(turn1.status, 200);
    assert.equal(turn1.json.remaining_balance, 1);

    const turn2Blocked = await apiFetch(ctx.baseUrl, `/api/pve/matches/${debate.json.match.id}/move`, {
      method: 'POST',
      jar,
      body: { argument: '第二轮继续追问：如果一切情绪都可以一键定制，人还会珍惜关系吗？' },
    });
    assert.equal(turn2Blocked.status, 402);
    assert.equal(turn2Blocked.json.error.code, 'INSUFFICIENT_QUOTA');
  } finally {
    await ctx.close();
  }
});

// =============================================================================
// 5. Automatic Atomic Refund When Official Upstream LLM Fails
// =============================================================================

test('Official upstream failure triggers automatic atomic refund with 0 net credit loss', async () => {
  const failingUpstream = await startMockOpenAIServer((_req, res) => {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'simulated_upstream_outage' }));
  });

  const ctx = await startIsolatedApp('upstream-refund', {
    officialUpstreamUrl: failingUpstream.url,
    officialUpstreamKey: 'sk-official-internal-secret-000',
  });
  const jar = createCookieJar();

  try {
    const reg = await apiFetch(ctx.baseUrl, '/api/auth/register', {
      method: 'POST',
      jar,
      body: { username: 'refund_tester', password: 'Password123!' },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.wallet.available_credits, 100);

    const match = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar,
      body: { game_id: 'pve_gomoku', provider_mode: 'official', model_id: 'DeepSeek-V4-Pro' },
    });
    assert.equal(match.status, 201);
    assert.equal(match.json.match.ai_backend, 'official_live_llm');

    const failMove = await apiFetch(ctx.baseUrl, `/api/pve/matches/${match.json.match.id}/move`, {
      method: 'POST',
      jar,
      body: { row: 4, col: 4 },
    });
    assert.equal(failMove.status, 502);
    assert.equal(failMove.json.error.code, 'UPSTREAM_ERROR');
    assert.equal(failMove.json.refunded, true);
    assert.equal(failMove.json.remaining_balance, 100);
    assert.doesNotMatch(failMove.text, /sk-official-internal-secret-000/);

    const wallet = await apiFetch(ctx.baseUrl, '/api/wallet', { jar });
    assert.equal(wallet.json.wallet.available_credits, 100);
    assert.equal(wallet.json.wallet.held_credits, 0);
    assert.equal(wallet.json.wallet.lifetime_spent, 0);
    const types = wallet.json.quota_ledger.map((e) => e.entry_type);
    assert.ok(types.includes('hold'));
    assert.ok(types.includes('refund'));
  } finally {
    await failingUpstream.close();
    await ctx.close();
  }
});

// =============================================================================
// 6. Custom AI Fighter CRUD + Full Debate Match + Human & Fighter Elo Updates
// =============================================================================

test('Custom AI Fighter CRUD + cross-player Debate completion updates Human Elo & Fighter Elo', async () => {
  const ctx = await startIsolatedApp('fighters-and-elo');
  const creatorJar = createCookieJar();
  const challengerJar = createCookieJar();

  try {
    // Register creator & challenger
    const cReg = await apiFetch(ctx.baseUrl, '/api/auth/register', {
      method: 'POST',
      jar: creatorJar,
      body: { username: 'creator_alice', password: 'Password123!', display_name: '爱丽丝导师' },
    });
    assert.equal(cReg.status, 201);

    const pReg = await apiFetch(ctx.baseUrl, '/api/auth/register', {
      method: 'POST',
      jar: challengerJar,
      body: { username: 'challenger_bob', password: 'Password123!', display_name: '鲍勃辩手' },
    });
    assert.equal(pReg.status, 201);

    // Create 2 custom AI fighters (one public, one private to delete); pass dummy api_key to verify it is stripped
    const f1 = await apiFetch(ctx.baseUrl, '/api/fighters', {
      method: 'POST',
      jar: creatorJar,
      body: {
        name: '奇葩毒舌教授',
        tagline: '三回合内专治各种情怀逻辑漏洞',
        game_scope: 'pve_debate',
        persona_prompt: '你是犀利幽默的奇葩说辩手，擅长用现实数据与归谬法反驳对手。',
        provider_mode: 'official',
        model_id: 'Qwen4-35B',
        is_public: true,
        api_key: 'sk-should-never-be-stored-12345',
      },
    });
    assert.equal(f1.status, 201);
    assert.equal(f1.json.fighter.name, '奇葩毒舌教授');
    assert.equal(f1.json.fighter.is_public, true);
    assert.equal('api_key' in f1.json.fighter, false);

    const f2 = await apiFetch(ctx.baseUrl, '/api/fighters', {
      method: 'POST',
      jar: creatorJar,
      body: {
        name: '临时草稿选手',
        persona_prompt: '用于验证删除接口',
        provider_mode: 'byok',
        model_id: 'byok-local-demo',
        base_url: 'demo://offline',
        is_public: false,
      },
    });
    assert.equal(f2.status, 201);

    // List creator's fighters
    const listMine = await apiFetch(ctx.baseUrl, '/api/fighters?scope=mine', { jar: creatorJar });
    assert.equal(listMine.status, 200);
    assert.equal(listMine.json.fighters.length, 2);

    // Challenger cannot delete creator's fighter (403)
    const forbiddenDel = await apiFetch(ctx.baseUrl, `/api/fighters/${f2.json.fighter.id}`, {
      method: 'DELETE',
      jar: challengerJar,
    });
    assert.equal(forbiddenDel.status, 403);

    // Creator deletes f2 cleanly
    const okDel = await apiFetch(ctx.baseUrl, `/api/fighters/${f2.json.fighter.id}`, {
      method: 'DELETE',
      jar: creatorJar,
    });
    assert.equal(okDel.status, 200);
    assert.equal(okDel.json.deleted, true);

    const listAfterDel = await apiFetch(ctx.baseUrl, '/api/fighters?scope=mine', { jar: creatorJar });
    assert.equal(listAfterDel.json.fighters.length, 1);

    // Challenger battles creator's public fighter in 3-round Debate (2 pts/turn for Qwen4-35B)
    const matchCreate = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar: challengerJar,
      body: {
        game_id: 'pve_debate',
        fighter_id: f1.json.fighter.id,
        debate_topic_index: 0,
      },
    });
    assert.equal(matchCreate.status, 201);
    assert.equal(matchCreate.json.cost_per_turn, 2);
    assert.equal(matchCreate.json.match.is_ranked, true);
    const matchId = matchCreate.json.match.id;

    const debateArgs = [
      '因为真人之间的情感连接建立在彼此真实的脆弱、摩擦与共同承担之上，如果一切都被算法顺从迎合，人类会逐渐丧失共情真实他人的能力，这难道不是本质上的情感退化吗？',
      '比如长期心理学追踪数据已经证明，深度亲密关系带来的幸福感来自双向成长和不可控的惊喜，而不是低成本的模拟回声室；但是 AI 伴侣本质上是商业产品，成本与订阅制决定了它不可能真正为你托底！',
      '反过来试想，如果下一代都习惯了永不拒绝的算法恋人，社会协作与家庭信任该如何维持？所以真正理性的选择是用 AI 辅助生活，但把爱与灵魂交回给活生生的人类！',
    ];

    let finalRes;
    for (let i = 0; i < 3; i++) {
      finalRes = await apiFetch(ctx.baseUrl, `/api/pve/matches/${matchId}/move`, {
        method: 'POST',
        jar: challengerJar,
        body: { argument: debateArgs[i] },
      });
      assert.equal(finalRes.status, 200);
      assert.equal(finalRes.json.cost_credits, 2);
      assert.equal(finalRes.json.state.audience_votes.human + finalRes.json.state.audience_votes.ai, 100);
    }

    assert.equal(finalRes.json.match.status, 'completed');
    assert.ok(['human', 'ai', 'draw'].includes(finalRes.json.match.winner));
    assert.equal(finalRes.json.remaining_balance, 94); // 100 - 3*2
    assert.equal(finalRes.json.elo_update.ranked, true);
    assert.ok(finalRes.json.elo_update.fighter, 'Public fighter Elo must update when challenged by another user');

    // Verify Human-vs-LLM Leaderboard reflects updated Human Elo and Public Fighter Elo
    const lbOverall = await apiFetch(ctx.baseUrl, '/api/pve/leaderboard?game_id=overall');
    assert.equal(lbOverall.status, 200);
    const bobEntry = lbOverall.json.human_rankings.find((r) => r.username === 'challenger_bob');
    assert.ok(bobEntry, 'Challenger should appear on overall Human-vs-LLM leaderboard');
    assert.equal(bobEntry.matches_played, 1);

    const lbDebate = await apiFetch(ctx.baseUrl, '/api/pve/leaderboard?game_id=pve_debate');
    assert.equal(lbDebate.status, 200);
    const bobDebate = lbDebate.json.human_rankings.find((r) => r.username === 'challenger_bob');
    assert.ok(bobDebate);
    assert.equal(bobDebate.matches_played, 1);
    const pubFighter = lbDebate.json.public_fighters.find((f) => f.fighter_id === f1.json.fighter.id);
    assert.ok(pubFighter);
    assert.equal(pubFighter.matches_played, 1);

    // Verify secret passed to /api/fighters was NEVER persisted on disk
    ctx.app.db.exec('PRAGMA wal_checkpoint(FULL);');
    assert.deepEqual(scanDirectoryForSecret(ctx.dataDir, 'sk-should-never-be-stored-12345'), []);
  } finally {
    await ctx.close();
  }
});

// =============================================================================
// 7. Security Unit Checks: Secret Redaction & SSRF Guard
// =============================================================================

test('Security helpers redact API keys and block SSRF metadata / invalid URLs', () => {
  const scrubbed = redactSecrets('Failed calling Bearer sk-abc1234567890xyz with x-user-api-key=sk-secret999999');
  assert.doesNotMatch(scrubbed, /sk-abc1234567890xyz|sk-secret999999/);

  assert.equal(validateOutboundBaseUrl('http://169.254.169.254/latest/meta-data', true).ok, false);
  assert.equal(validateOutboundBaseUrl('http://100.100.100.200/latest', true).ok, false);
  assert.equal(validateOutboundBaseUrl('file:///etc/passwd', true).ok, false);
  assert.equal(validateOutboundBaseUrl('https://user:pass@openrouter.ai/api/v1', true).ok, false);
  assert.equal(validateOutboundBaseUrl('http://127.0.0.1:11434/v1', false).ok, false);
  assert.equal(validateOutboundBaseUrl('http://127.0.0.1:11434/v1', true).ok, true);
  assert.equal(validateOutboundBaseUrl('https://openrouter.ai/api/v1?secret=123', false).normalized, 'https://openrouter.ai/api/v1');
  assert.equal(validateOutboundBaseUrl('demo://offline', false).mode, 'offline');
});

// =============================================================================
// 8. Full 9x9 Gomoku Human 5-in-a-Row Win + Concurrent Double-Spend Guard
// =============================================================================

test('Full 9x9 Gomoku 5-in-a-row win completes match, charges 0 on winning move & updates Elo', async () => {
  let aiCol = 0;
  const mockByok = await startMockOpenAIServer((_req, res) => {
    const col = aiCol++;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                row: 0,
                col,
                inner_os: `测试落子 (0,${col})`,
                public_reply: `落子 (1行,${col + 1}列)`,
              }),
            },
          },
        ],
      })
    );
  });

  const ctx = await startIsolatedApp('gomoku-win');
  const jar = createCookieJar();
  try {
    await apiFetch(ctx.baseUrl, '/api/auth/register', {
      method: 'POST',
      jar,
      body: { username: 'gomoku_master', password: 'Password123!' },
    });

    const match = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar,
      body: {
        game_id: 'pve_gomoku',
        provider_mode: 'byok',
        model_id: 'test-gomoku-byok',
        base_url: mockByok.url,
      },
    });
    assert.equal(match.status, 201);
    const matchId = match.json.match.id;

    let lastRes;
    for (let c = 0; c < 5; c++) {
      lastRes = await apiFetch(ctx.baseUrl, `/api/pve/matches/${matchId}/move`, {
        method: 'POST',
        jar,
        headers: { 'X-User-API-Key': 'sk-gomoku-ephemeral-key-001' },
        body: { row: 4, col: c },
      });
      assert.equal(lastRes.status, 200);
    }

    assert.equal(lastRes.json.match.status, 'completed');
    assert.equal(lastRes.json.match.winner, 'human');
    assert.equal(lastRes.json.state.winning_line.length, 5);
    assert.equal(lastRes.json.cost_credits, 0);
    assert.equal(lastRes.json.elo_update.ranked, true);
    assert.ok(lastRes.json.elo_update.game.delta > 0);

    // Further moves after completion must return 409 MATCH_ALREADY_ENDED
    const afterEnd = await apiFetch(ctx.baseUrl, `/api/pve/matches/${matchId}/move`, {
      method: 'POST',
      jar,
      body: { row: 8, col: 8 },
    });
    assert.equal(afterEnd.status, 409);
    assert.equal(afterEnd.json.error.code, 'MATCH_ALREADY_ENDED');
  } finally {
    await mockByok.close();
    await ctx.close();
  }
});

test('Concurrent Official quota moves cannot cause negative balance (atomic double-spend guard)', async () => {
  const ctx = await startIsolatedApp('double-spend');
  const jar = createCookieJar();
  try {
    const reg = await apiFetch(ctx.baseUrl, '/api/auth/register', {
      method: 'POST',
      jar,
      body: { username: 'race_tester', password: 'Password123!' },
    });
    assert.equal(reg.status, 201);

    // Drain balance to exactly 5 pts via 19 moves (5 pts each = 95 pts spent) across 2 matches?
    // Even cleaner: set balance directly to 5 via normal Qwen4-Max turns? Use 19 Gomoku moves on a single match!
    const m1 = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar,
      body: { game_id: 'pve_gametheory', provider_mode: 'official', model_id: 'Qwen4-Max' },
    });
    const m2 = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar,
      body: { game_id: 'pve_gametheory', provider_mode: 'official', model_id: 'Qwen4-Max' },
    });
    assert.equal(m1.status, 201);
    assert.equal(m2.status, 201);

    // Play 3 full matches (15 turns = 75 pts) + 4 turns of m1 (20 pts) -> 95 pts spent -> 5 pts left!
    for (let k = 0; k < 3; k++) {
      const mk = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
        method: 'POST',
        jar,
        body: { game_id: 'pve_gametheory', provider_mode: 'official', model_id: 'Qwen4-Max' },
      });
      for (let r = 0; r < 5; r++) {
        const mv = await apiFetch(ctx.baseUrl, `/api/pve/matches/${mk.json.match.id}/move`, {
          method: 'POST',
          jar,
          body: { choice: 'cooperate' },
        });
        assert.equal(mv.status, 200);
      }
    }
    for (let r = 0; r < 4; r++) {
      const mv = await apiFetch(ctx.baseUrl, `/api/pve/matches/${m1.json.match.id}/move`, {
        method: 'POST',
        jar,
        body: { choice: 'cooperate' },
      });
      assert.equal(mv.status, 200);
    }

    const beforeRace = await apiFetch(ctx.baseUrl, '/api/wallet', { jar });
    assert.equal(beforeRace.json.wallet.available_credits, 5);

    // Fire TWO concurrent 5-pt Official moves on m1 (round 5) and m2 (round 1) simultaneously!
    const [r1, r2] = await Promise.all([
      apiFetch(ctx.baseUrl, `/api/pve/matches/${m1.json.match.id}/move`, {
        method: 'POST',
        jar,
        body: { choice: 'defect' },
      }),
      apiFetch(ctx.baseUrl, `/api/pve/matches/${m2.json.match.id}/move`, {
        method: 'POST',
        jar,
        body: { choice: 'defect' },
      }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 402], `Expected exactly one 200 and one 402, got ${statuses}`);

    const afterRace = await apiFetch(ctx.baseUrl, '/api/wallet', { jar });
    assert.equal(afterRace.json.wallet.available_credits, 0);
    assert.equal(afterRace.json.wallet.held_credits, 0);
    assert.equal(afterRace.json.wallet.lifetime_spent, 100);
  } finally {
    await ctx.close();
  }
});

// =============================================================================
// 10. Strict Loopback CORS (:8788 & :3860 allowed; non-loopback blocked)
// =============================================================================

test('Strict loopback CORS allows 8788/3860 with credentials & X-User-API-Key, blocks external origins', async () => {
  const ctx = await startIsolatedApp('cors-check');
  try {
    const allowedOrigins = [
      'http://127.0.0.1:8788',
      'http://localhost:8788',
      'http://127.0.0.1:3860',
      'http://localhost:3860',
    ];
    for (const origin of allowedOrigins) {
      const preflight = await fetch(`${ctx.baseUrl}/api/pve/matches`, {
        method: 'OPTIONS',
        headers: {
          Origin: origin,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type, X-User-API-Key',
        },
      });
      assert.equal(preflight.status, 204, `Expected 204 preflight for ${origin}`);
      assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
      assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');
      assert.match(preflight.headers.get('access-control-allow-headers') || '', /X-User-API-Key/i);
      assert.match(preflight.headers.get('access-control-allow-headers') || '', /Content-Type/i);

      const getRes = await apiFetch(ctx.baseUrl, '/api/health', { headers: { Origin: origin } });
      assert.equal(getRes.status, 200);
      assert.equal(getRes.headers.get('access-control-allow-origin'), origin);
      assert.equal(getRes.headers.get('access-control-allow-credentials'), 'true');
    }

    // Disallowed external origin must NOT receive Access-Control-Allow-Origin
    const evilPreflight = await fetch(`${ctx.baseUrl}/api/pve/matches`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(evilPreflight.status, 204);
    assert.equal(evilPreflight.headers.get('access-control-allow-origin'), null);

    const evilGet = await apiFetch(ctx.baseUrl, '/api/health', {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(evilGet.status, 200);
    assert.equal(evilGet.headers.get('access-control-allow-origin'), null);
  } finally {
    await ctx.close();
  }
});

// =============================================================================
// 11. NEW Game #4: pve_xmas_gift (5 Action Turns + Final Revenge Swap + 2-Steal Lock)
// =============================================================================

test('NEW #4 pve_xmas_gift: 4 seats, 6 hidden mystery boxes, max-2-steal lock, 5 turns + revenge swap', async () => {
  const ctx = await startIsolatedApp('game-xmas');
  const jar = createCookieJar();
  try {
    await apiFetch(ctx.baseUrl, '/api/auth/register', {
      method: 'POST',
      jar,
      body: { username: 'xmas_player', password: 'Password123!' },
    });

    const created = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar,
      body: {
        game_id: 'pve_xmas_gift',
        provider_mode: 'official',
        model_id: 'Qwen4-35B',
        engine_mode: 'sandbox',
        seed: 20261225,
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.state.seats.length, 4);
    assert.equal(created.json.state.boxes.length, 6);
    assert.equal('_secret_gifts' in created.json.state, false, 'Hidden box contents must NOT leak before opening');
    assert.ok(created.json.state.boxes.every((b) => b.opened === false && b.gift === null));

    const matchId = created.json.match.id;

    // Keeping before holding any gift must be rejected
    const badKeep = await apiFetch(ctx.baseUrl, `/api/pve/matches/${matchId}/move`, {
      method: 'POST',
      jar,
      body: { action: 'keep' },
    });
    assert.equal(badKeep.status, 400);

    // Play all 5 action turns + 1 revenge swap turn
    let curState = created.json.state;
    let lastRes = null;
    for (let turn = 1; turn <= 6; turn++) {
      let moveBody;
      const legal = curState.legal_actions;
      if (turn === 1) {
        moveBody = { action: 'open', box_index: legal.can_open_boxes[0] };
      } else if (legal.can_steal_seats.length > 0 && (turn === 2 || turn === 4 || turn === 6)) {
        // Steal the highest-value unlocked rival gift
        const bestTarget = legal.can_steal_seats
          .map((sid) => curState.seats.find((s) => s.seat_id === sid))
          .sort((a, b) => b.gift_value - a.gift_value)[0];
        moveBody = { action: 'steal', target_seat: bestTarget.seat_id };
      } else if (legal.can_open_boxes.length > 0) {
        moveBody = { action: 'open', box_index: legal.can_open_boxes[0] };
      } else {
        moveBody = { action: 'keep' };
      }

      lastRes = await apiFetch(ctx.baseUrl, `/api/pve/matches/${matchId}/move`, {
        method: 'POST',
        jar,
        body: moveBody,
      });
      assert.equal(lastRes.status, 200, `Turn ${turn} failed: ${lastRes.text}`);
      curState = lastRes.json.state;
      assert.equal(curState.round, turn);
      assert.ok(lastRes.json.ai_turn.inner_os.length > 0);
      assert.ok(Array.isArray(curState.last_round_events) && curState.last_round_events.length >= 2);
      if (turn === 5) {
        assert.equal(curState.phase, 'revenge_swap');
      }
      // Verify no box ever exceeds 2 steals
      for (const box of curState.boxes) {
        assert.ok(box.steal_count <= 2, `Box ${box.box_index} exceeded max steal lock: ${box.steal_count}`);
        if (box.steal_count === 2) assert.equal(box.locked, true);
      }
    }

    assert.equal(lastRes.json.match.status, 'completed');
    assert.equal(curState.phase, 'completed');
    assert.ok(['human', 'ai', 'draw'].includes(lastRes.json.match.winner));
    assert.ok(curState.boxes.every((b) => b.opened && b.gift));
    assert.equal(curState.rankings.length, 4);
    assert.equal(lastRes.json.elo_update.ranked, true);
    assert.equal(lastRes.json.remaining_balance, 88); // 100 - 6*2
  } finally {
    await ctx.close();
  }
});

// =============================================================================
// 12. NEW Game #5: pve_blizzard (Shrinking Ring R=55->12, -8C->-55C, Shove/Truce/Hug)
// =============================================================================

test('NEW #5 pve_blizzard: 4 seats, 6 shrinking rounds, hug_fire / truce / shove mechanics & completion', async () => {
  const ctx = await startIsolatedApp('game-blizzard');
  const jar = createCookieJar();
  try {
    await apiFetch(ctx.baseUrl, '/api/auth/register', {
      method: 'POST',
      jar,
      body: { username: 'blizzard_survivor', password: 'Password123!' },
    });

    const created = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar,
      body: {
        game_id: 'pve_blizzard',
        provider_mode: 'official',
        model_id: 'DeepSeek-V4.1-Flash',
        engine_mode: 'sandbox',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.state.safe_radius, 55);
    assert.equal(created.json.state.ambient_temp, -8);
    assert.ok(created.json.state.seats.every((s) => s.temp === 75 && s.alive === true));

    const matchId = created.json.match.id;

    // Shove without target_seat must fail 400
    const badShove = await apiFetch(ctx.baseUrl, `/api/pve/matches/${matchId}/move`, {
      method: 'POST',
      jar,
      body: { action: 'shove' },
    });
    assert.equal(badShove.status, 400);

    let curState = created.json.state;
    let lastRes = null;
    const plan = [
      { action: 'truce' },
      { action: 'hug_fire' },
      { action: 'shove', useTopTarget: true },
      { action: 'hug_fire' },
      { action: 'shove', useTopTarget: true },
      { action: 'hug_fire' },
    ];

    for (let i = 0; i < 6; i++) {
      const step = plan[i];
      let body;
      if (step.useTopTarget) {
        const targets = curState.legal_actions.alive_targets;
        if (targets.length > 0) {
          body = { action: 'shove', target_seat: targets[0] };
        } else {
          body = { action: 'hug_fire' };
        }
      } else {
        body = step;
      }

      lastRes = await apiFetch(ctx.baseUrl, `/api/pve/matches/${matchId}/move`, {
        method: 'POST',
        jar,
        body,
      });
      assert.equal(lastRes.status, 200, `Round ${i + 1} failed: ${lastRes.text}`);
      curState = lastRes.json.state;
      assert.ok(lastRes.json.ai_turn.inner_os.length > 0);
      assert.ok(curState.safe_radius <= 55);
      if (lastRes.json.match.status === 'completed') break;
    }

    assert.equal(lastRes.json.match.status, 'completed');
    assert.ok(['human', 'ai', 'draw'].includes(lastRes.json.match.winner));
    assert.equal(lastRes.json.elo_update.ranked, true);
    if (curState.round === 6) {
      assert.equal(curState.safe_radius, 12);
      assert.equal(curState.ambient_temp, -55);
    }
  } finally {
    await ctx.close();
  }
});

// =============================================================================
// 13. NEW Game #6: pve_magic_tower (Exact Classic Formula + Seeded 3-Floor HP Race)
// =============================================================================

test('NEW #6 pve_magic_tower: exact classic damage formula, prereqs, and full 9-node race completion', async () => {
  // Unit verify exact formula: turns = ceil(mHP / max(1, atk - mDef)) - 1; dmg = turns * max(0, mAtk - def)
  const sample = calcMagicTowerDamage({ hp: 400, atk: 16, def: 10 }, { hp: 55, atk: 22, def: 6 });
  assert.equal(sample.turns, Math.ceil(55 / 10) - 1); // 5
  assert.equal(sample.dmg, 5 * (22 - 10)); // 60
  assert.equal(sample.lethal, false);

  const ctx = await startIsolatedApp('game-tower');
  const jar = createCookieJar();
  try {
    await apiFetch(ctx.baseUrl, '/api/auth/register', {
      method: 'POST',
      jar,
      body: { username: 'tower_optimizer', password: 'Password123!' },
    });

    const created = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar,
      body: {
        game_id: 'pve_magic_tower',
        provider_mode: 'official',
        model_id: 'free_demo',
        seed: 424242,
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.state.human.hp, 400);
    assert.equal(created.json.state.human.atk, 16);
    assert.equal(created.json.state.human.def, 10);
    assert.equal(created.json.state.human.yellow_keys, 1);
    assert.equal(created.json.state.encounters.length, 9);

    const matchId = created.json.match.id;

    // take_shield before open_yellow_door must be rejected with 400
    const blockedShield = await apiFetch(ctx.baseUrl, `/api/pve/matches/${matchId}/move`, {
      method: 'POST',
      jar,
      body: { action: 'take_shield' },
    });
    assert.equal(blockedShield.status, 400);

    // Execute optimal 9-step sequence
    const route = [
      'take_sword',
      'open_yellow_door',
      'take_shield',
      'take_key',
      'fight_slime',
      'fight_skeleton',
      'fight_bat',
      'drink_potion',
      'fight_boss_3f',
    ];

    let lastRes = null;
    for (const act of route) {
      lastRes = await apiFetch(ctx.baseUrl, `/api/pve/matches/${matchId}/move`, {
        method: 'POST',
        jar,
        body: { action: act },
      });
      assert.equal(lastRes.status, 200, `Step ${act} failed: ${lastRes.text}`);
      assert.ok(lastRes.json.state.encounters.length === 9);
      if (lastRes.json.match.status === 'completed') break;
    }

    assert.equal(lastRes.json.match.status, 'completed');
    assert.equal(lastRes.json.state.human.status, 'cleared');
    assert.ok(lastRes.json.state.human.final_hp > 100, `Expected high optimal clear HP, got ${lastRes.json.state.human.final_hp}`);
    assert.ok(['cleared', 'dead'].includes(lastRes.json.state.ai.status));
    assert.ok(['human', 'ai', 'draw'].includes(lastRes.json.match.winner));
    assert.equal(lastRes.json.elo_update.ranked, true);
  } finally {
    await ctx.close();
  }
});

// =============================================================================
// 14. Public Community AI Fighter Arena & Publishing
// =============================================================================

test('GET /api/fighters/public returns 4 pre-seeded community fighters & supports user-published fighters', async () => {
  const ctx = await startIsolatedApp('public-arena');
  const jar = createCookieJar();
  try {
    // Public arena works without login and pre-seeds 4 iconic fighters
    const pub0 = await apiFetch(ctx.baseUrl, '/api/fighters/public');
    assert.equal(pub0.status, 200);
    assert.equal(pub0.json.fighters.length, 4);
    const names = pub0.json.fighters.map((f) => f.name);
    assert.ok(names.includes('毒舌辩手·奇葩王'));
    assert.ok(names.includes('年假猎手·偷礼老六'));
    assert.ok(names.includes('算血精密机·魔塔宗师'));
    assert.ok(names.includes('笑面虎·篝火背刺王'));
    for (const f of pub0.json.fighters) {
      assert.equal(typeof f.fighter_elo, 'number');
      assert.equal(typeof f.matches_played, 'number');
      assert.equal(typeof f.wins, 'number');
      assert.equal(typeof f.win_rate, 'number');
      assert.ok(f.win_rate >= 0 && f.win_rate <= 100);
    }

    // Filter by game_id works
    const filtered = await apiFetch(ctx.baseUrl, '/api/fighters/public?game_id=pve_xmas_gift');
    assert.equal(filtered.status, 200);
    assert.ok(filtered.json.fighters.some((f) => f.name === '年假猎手·偷礼老六'));

    // Logged-in user publishes a public fighter AND a default-private fighter
    await apiFetch(ctx.baseUrl, '/api/auth/register', {
      method: 'POST',
      jar,
      body: { username: 'arena_builder', password: 'Password123!' },
    });

    const pubCreate = await apiFetch(ctx.baseUrl, '/api/fighters', {
      method: 'POST',
      jar,
      body: {
        name: '雪原老狐狸·用户擂主',
        tagline: '社区自定义公开擂主',
        game_scope: 'pve_blizzard',
        persona_prompt: '极其狡猾，擅长后期推人出圈',
        provider_mode: 'official',
        model_id: 'Qwen4-35B',
        is_public: true,
      },
    });
    assert.equal(pubCreate.status, 201);
    assert.equal(pubCreate.json.fighter.is_public, true);

    const privCreate = await apiFetch(ctx.baseUrl, '/api/fighters', {
      method: 'POST',
      jar,
      body: {
        name: '私密练习沙包',
        persona_prompt: '仅供自己练习',
        provider_mode: 'official',
        model_id: 'Qwen4-35B',
      },
    });
    assert.equal(privCreate.status, 201);
    assert.equal(privCreate.json.fighter.is_public, false);

    const pub1 = await apiFetch(ctx.baseUrl, '/api/fighters/public');
    assert.equal(pub1.status, 200);
    assert.equal(pub1.json.fighters.length, 5);
    assert.ok(pub1.json.fighters.some((f) => f.name === '雪原老狐狸·用户擂主'));
    assert.ok(!pub1.json.fighters.some((f) => f.name === '私密练习沙包'));
  } finally {
    await ctx.close();
  }
});

// =============================================================================
// 15. Sanitized .jsonl Replay Export (0 Secrets, Valid NDJSON)
// =============================================================================

test('GET /api/pve/matches/:id/export.jsonl returns sanitized motionarena.pve_replay.v1 NDJSON with 0 secrets', async () => {
  const secretKey = 'sk-jsonl-must-never-leak-777888999';
  const mockByok = await startMockOpenAIServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                choice: 'cooperate',
                inner_os: `测试内心戏不应泄露 ${secretKey}`,
                public_reply: '我选择合作。',
              }),
            },
          },
        ],
        usage: { prompt_tokens: 80, completion_tokens: 30 },
      })
    );
  });

  const ctx = await startIsolatedApp('export-jsonl');
  try {
    const created = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      headers: { 'X-User-API-Key': secretKey },
      body: {
        game_id: 'pve_gametheory',
        provider_mode: 'byok',
        model_id: 'byok-export-test',
        base_url: `${mockByok.url}?token=${secretKey}`,
      },
    });
    assert.equal(created.status, 201);
    const matchId = created.json.match.id;

    const mv = await apiFetch(ctx.baseUrl, `/api/pve/matches/${matchId}/move`, {
      method: 'POST',
      headers: { 'X-User-API-Key': secretKey },
      body: { choice: 'defect' },
    });
    assert.equal(mv.status, 200);

    const expRes = await fetch(`${ctx.baseUrl}/api/pve/matches/${matchId}/export.jsonl`, {
      headers: { Origin: 'http://127.0.0.1:8788' },
    });
    assert.equal(expRes.status, 200);
    assert.match(expRes.headers.get('content-type') || '', /application\/x-ndjson/i);
    assert.equal(expRes.headers.get('access-control-allow-origin'), 'http://127.0.0.1:8788');

    const bodyText = await expRes.text();
    assert.doesNotMatch(bodyText, new RegExp(secretKey), 'Exported JSONL must NEVER contain secret keys');

    const lines = bodyText.trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(lines.length >= 4, 'Expected header + human turn + ai turn + summary');
    assert.equal(lines[0].schema, 'motionarena.pve_replay.v1');
    assert.equal(lines[0].type, 'match_header');
    assert.equal(lines[0].match_id, matchId);
    const aiLine = lines.find((l) => l.type === 'turn' && l.actor === 'ai');
    assert.ok(aiLine, 'Expected AI turn in JSONL');
    assert.ok(aiLine.inner_os.includes('[REDACTED_KEY]'));
    assert.equal(lines[lines.length - 1].type, 'match_summary');
  } finally {
    await mockByok.close();
    await ctx.close();
  }
});

// =============================================================================
// 16. Safe Live v1 -> v2 SQLite DB Migration
// =============================================================================

test('Existing legacy v1 pve_arena.db migrates cleanly to v2 6-game + Magpie schema without data loss', async () => {
  const dataDir = path.join(TEST_BASE_DIR, 'legacy-v1-migration');
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'pve_arena.db');

  // Construct a genuine legacy v1 DB with old 3-game CHECK constraints and existing rows
  const legacySql = fs
    .readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'schema.sql'), 'utf8')
    .replace(/'pve_xmas_gift',\s*'pve_blizzard',\s*'pve_magic_tower'/g, '')
    .replace(/,\s*\)/g, ')')
    .replace(/'official_live_magpie',\s*/g, '');

  const rawDb = new DatabaseSync(dbPath);
  rawDb.exec('PRAGMA foreign_keys = ON;');
  rawDb.exec(legacySql);
  rawDb.prepare(`
    INSERT INTO users (id, username, password_hash, display_name)
    VALUES ('usr_legacy_1', 'legacy_user', 'scrypt$16384$8$1$00112233445566778899aabbccddeeff$00112233445566778899aabbccddeeff', 'Legacy Player')
  `).run();
  rawDb.prepare(`
    INSERT INTO quota_wallets (user_id, available_credits, lifetime_granted)
    VALUES ('usr_legacy_1', 88, 100)
  `).run();
  rawDb.prepare(`
    INSERT INTO pve_matches (id, game_id, user_id, provider_mode, model_id, opponent_name, ai_backend, state_json)
    VALUES ('mch_legacy_1', 'pve_gomoku', 'usr_legacy_1', 'official', 'Qwen4-Max', 'Qwen4-Max', 'official_sandbox_sim', '{}')
  `).run();
  rawDb.close();

  // Open via createPveApp -> must migrate seamlessly!
  const app = createPveApp({ dataDir, officialUpstreamUrl: '' });
  try {
    const preserved = app.db.prepare(`SELECT * FROM pve_matches WHERE id = 'mch_legacy_1'`).get();
    assert.ok(preserved, 'Legacy match row must be preserved after migration');
    const fkViolations = app.db.prepare('PRAGMA foreign_key_check;').all();
    assert.deepEqual(fkViolations, [], 'Zero FK violations allowed after migration');

    // New game + official_live_magpie insert must succeed
    app.db.prepare(`
      INSERT INTO pve_matches (id, game_id, user_id, provider_mode, model_id, opponent_name, ai_backend, state_json)
      VALUES ('mch_v2_new', 'pve_xmas_gift', 'usr_legacy_1', 'official', 'DeepSeek-V4.1-Flash', 'DeepSeek-V4.1-Flash', 'official_live_magpie', '{}')
    `).run();

    // Seeded public fighters must also be present
    const pubCount = app.db.prepare(`SELECT COUNT(*) AS cnt FROM custom_ai_fighters WHERE is_public = 1`).get().cnt;
    assert.ok(pubCount >= 4);
  } finally {
    await app.close();
  }
});

// =============================================================================
// 17. Mock Magpie Wiring: Model Mapping, max_tokens:512, reasoning_content JSON & Refund
// =============================================================================

test('Magpie upstream maps official models, sends max_tokens=512, parses reasoning_content, & refunds on outage', async () => {
  let lastReqBody = null;
  let shouldFail = false;

  const mockMagpie = await startMockOpenAIServer((req, res, body) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          data: Object.values(MAGPIE_MODEL_MAP).map((id) => ({ id, magpie_label: `${id} · mock` })),
        })
      );
      return;
    }
    lastReqBody = body;
    if (shouldFail) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'magpie_temp_unavailable' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: '',
              reasoning_content:
                'Thinking briefly... I will open box 2. {"action":"open","box_index":2,"inner_os":"测试从 reasoning_content 提取真实 JSON 决策！","public_reply":"我拆 3 号礼盒！"}',
            },
          },
        ],
        usage: { prompt_tokens: 185, completion_tokens: 64 },
      })
    );
  });

  const ctx = await startIsolatedApp('mock-magpie', {
    officialUpstreamUrl: mockMagpie.url,
    isMagpie: true,
  });
  const jar = createCookieJar();

  try {
    const health = await apiFetch(ctx.baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.official_upstream.available, true);
    assert.equal(health.json.official_upstream.models_count, 5);
    assert.equal(health.json.official_upstream.mode, 'official_live_magpie');

    await apiFetch(ctx.baseUrl, '/api/auth/register', {
      method: 'POST',
      jar,
      body: { username: 'magpie_tester', password: 'Password123!' },
    });

    // Explicit sandbox override works even when Magpie is online
    const sbMatch = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar,
      body: {
        game_id: 'pve_xmas_gift',
        provider_mode: 'official',
        model_id: 'DeepSeek-V4.1-Flash',
        engine_mode: 'sandbox',
      },
    });
    assert.equal(sbMatch.status, 201);
    assert.equal(sbMatch.json.match.ai_backend, 'official_sandbox_sim');

    // Live mode calls Magpie with mapped model ID & max_tokens: 512
    const liveMatch = await apiFetch(ctx.baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar,
      body: {
        game_id: 'pve_xmas_gift',
        provider_mode: 'official',
        model_id: 'DeepSeek-V4.1-Flash',
        engine_mode: 'live',
      },
    });
    assert.equal(liveMatch.status, 201);
    assert.equal(liveMatch.json.match.ai_backend, 'official_live_magpie');

    const mv1 = await apiFetch(ctx.baseUrl, `/api/pve/matches/${liveMatch.json.match.id}/move`, {
      method: 'POST',
      jar,
      body: { action: 'open', box_index: 0 },
    });
    assert.equal(mv1.status, 200);
    assert.equal(lastReqBody.model, 'auto/deepseek-v4.1-flash');
    assert.equal(lastReqBody.max_tokens, 512);
    assert.equal(mv1.json.ai_backend, 'official_live_magpie');
    assert.equal(mv1.json.ai_turn.prompt_tokens, 185);
    assert.equal(mv1.json.ai_turn.completion_tokens, 64);
    assert.ok(mv1.json.ai_turn.inner_os.includes('reasoning_content'));
    assert.equal(mv1.json.remaining_balance, 98);

    // Simulate Magpie failure on turn 2 -> atomic auto-refund keeps balance at 98!
    shouldFail = true;
    const legalTurn2 = mv1.json.match?.state?.legal_actions;
    const mv2Body = legalTurn2?.can_keep
      ? { action: 'keep' }
      : { action: 'open', box_index: legalTurn2?.can_open_boxes?.[0] ?? 1 };
    const mv2Fail = await apiFetch(ctx.baseUrl, `/api/pve/matches/${liveMatch.json.match.id}/move`, {
      method: 'POST',
      jar,
      body: mv2Body,
    });
    assert.equal(mv2Fail.status, 502);
    assert.equal(mv2Fail.json.refunded, true);
    assert.equal(mv2Fail.json.remaining_balance, 98);
  } finally {
    await mockMagpie.close();
    await ctx.close();
  }
});

// =============================================================================
// 18. Real Live Local Magpie Smoke Check (Auto-runs when 127.0.0.1:3425 responds)
// =============================================================================

test('Live local Magpie (127.0.0.1:3425) smoke check when gateway is reachable', async (t) => {
  let magpieReachable = false;
  try {
    const probe = await fetch('http://127.0.0.1:3425/v1/models', { signal: AbortSignal.timeout(2000) });
    magpieReachable = probe.ok;
  } catch {
    magpieReachable = false;
  }

  if (!magpieReachable) {
    t.diagnostic('Local Magpie 127.0.0.1:3425 not running; skipping live smoke.');
    return;
  }

  // Test real default createPveApp (no officialUpstreamUrl override -> defaults to http://127.0.0.1:3425/v1)
  const dataDir = path.join(TEST_BASE_DIR, 'real-magpie-live');
  const app = createPveApp({ dataDir, authRateLimit: 200, moveRateLimit: 500 });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const jar = createCookieJar();

  try {
    const health = await apiFetch(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.official_upstream.available, true);
    assert.match(health.json.official_upstream.url, /127\.0\.0\.1:3425/);
    assert.ok(health.json.official_upstream.models_count > 0);
    assert.equal(health.json.official_upstream.mode, 'official_live_magpie');

    await apiFetch(baseUrl, '/api/auth/register', {
      method: 'POST',
      jar,
      body: { username: 'live_magpie_hero', password: 'Password123!' },
    });

    const matchRes = await apiFetch(baseUrl, '/api/pve/matches', {
      method: 'POST',
      jar,
      body: {
        game_id: 'pve_xmas_gift',
        provider_mode: 'official',
        model_id: 'DeepSeek-V4.1-Flash',
        engine_mode: 'live',
      },
    });
    assert.equal(matchRes.status, 201);
    assert.equal(matchRes.json.match.ai_backend, 'official_live_magpie');

    const moveRes = await apiFetch(baseUrl, `/api/pve/matches/${matchRes.json.match.id}/move`, {
      method: 'POST',
      jar,
      body: { action: 'open', box_index: 0 },
    });
    assert.equal(moveRes.status, 200, `Live Magpie move failed: ${moveRes.text}`);
    assert.equal(moveRes.json.ai_backend, 'official_live_magpie');
    assert.ok(moveRes.json.ai_turn.prompt_tokens > 0, 'Expected real prompt_tokens > 0');
    assert.ok(moveRes.json.ai_turn.completion_tokens > 0, 'Expected real completion_tokens > 0');
    assert.ok(moveRes.json.ai_turn.latency_ms > 0, 'Expected real latency_ms > 0');
    assert.ok(moveRes.json.ai_turn.inner_os.length > 0, 'Expected genuine LLM inner_os');
    assert.equal(moveRes.json.cost_credits, 2);
    assert.equal(moveRes.json.remaining_balance, 98);
  } finally {
    await app.close();
  }
});

