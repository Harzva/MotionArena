import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(TEST_DIR, '..');
const BIN_DIR = path.join(PKG_ROOT, 'bin');
const LIB_DIR = path.join(PKG_ROOT, 'lib');
const CLI_PATH = path.join(BIN_DIR, 'motionarena-radar.mjs');
const REDACT_PATH = path.join(LIB_DIR, 'redact.mjs');
const PKG_JSON_PATH = path.join(PKG_ROOT, 'package.json');

const VERIFIABLE_GAMES = [
  'magic_tower',
  'h5_2048',
  'tentacle_wars',
  'doudizhu',
  'wsop_holdem',
  'sealed_bid',
  'moonlit_werewolf',
  'xmas_white_elephant',
  'qipashuo_debate',
  'gametheory_trilogy',
  'xmas_blizzard_campfire',
];

const NON_VERIFIABLE_GAMES = [
  'rts_ra2_wc3',
  'tank_code_policy',
  'stickman_vs_ui',
  'h5_arcade_blind',
  'nas_waky_musket_brawl',
  'unknown_game_xyz',
];

// Dynamically constructed synthetic fixtures so no literal secret strings sit in source.
function buildSyntheticFixtures() {
  const bearerTok = ['Bea', 'rer ', 'syn_', 'test_', 'tok_9876543210'].join('');
  const skTok = ['s', 'k', '-', 'proj', 'TEST', '1234567890abcdef12345678'].join('');
  const skAntTok = ['s', 'k', '-', 'ant', '-', 'api03-', 'TEST1234567890abcdef'].join('');
  const aizaTok = ['AI', 'za', 'Sy', 'TestFakeKey1234567890abcdef12345'].join('');
  const ghpTok = ['gh', 'p_', 'TestFakeToken1234567890abcdef123456'].join('');
  const akiaTok = ['AK', 'IA', 'TESTFAKEKEY12345'].join('');
  const usersPath = '/' + ['Use', 'rs'].join('') + '/alice/secret';
  const volumesPath = '/' + ['Vol', 'umes'].join('') + '/SecretVol/foo';
  const homePath = '/' + ['ho', 'me'].join('') + '/bob/.config';
  const tildePath = '~/' + ['pri', 'vate'].join('');
  const acctA = ['har', 'zva'].join('');
  const acctB = ['haoze', 'hua'].join('');
  const queryKeyName = ['api', '_key'].join('');
  const querySecret = `${['https://example.invalid/v1?x=1&', queryKeyName, '='].join('')}${skTok}`;
  const sysPromptKey = ['system', '_prompt'].join('');
  const privPromptKey = ['private', '_prompt'].join('');
  const rawPromptKey = ['raw', '_prompt'].join('');
  const messagesKey = ['mess', 'ages'].join('');

  return {
    bearerTok,
    skTok,
    skAntTok,
    aizaTok,
    ghpTok,
    akiaTok,
    usersPath,
    volumesPath,
    homePath,
    tildePath,
    acctA,
    acctB,
    queryKeyName,
    querySecret,
    sysPromptKey,
    privPromptKey,
    rawPromptKey,
    messagesKey,
    allNeedleValues: [
      bearerTok,
      skTok,
      skAntTok,
      aizaTok,
      ghpTok,
      akiaTok,
      usersPath,
      volumesPath,
      homePath,
      tildePath,
      acctA,
      acctB,
      querySecret,
    ],
  };
}

function listMjsFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listMjsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.mjs')) {
      results.push(full);
    }
  }
  return results.sort();
}

function countLines(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  if (raw.length === 0) return 0;
  return raw.split('\n').length - (raw.endsWith('\n') ? 1 : 0);
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
}

function snapshotDir(dir) {
  const entries = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    entries.push(`${entry.isDirectory() ? 'D' : 'F'}:${entry.name}`);
  }
  return entries.sort();
}

async function runCli(args, opts = {}) {
  const homeDir = opts.homeDir || fs.mkdtempSync(path.join(os.tmpdir(), 'ma-radar-home-'));
  const cwd = opts.cwd || fs.mkdtempSync(path.join(os.tmpdir(), 'ma-radar-cwd-'));
  const ownDirs = !opts.homeDir || !opts.cwd;
  const env = {
    PATH: process.env.PATH,
    HOME: homeDir,
    TMPDIR: os.tmpdir(),
    NO_COLOR: '1',
    ...(opts.env || {}),
  };

  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI_PATH, ...args], {
      cwd,
      env,
      timeout: opts.timeout || 15_000,
    });
    return {
      code: 0,
      stdout,
      stderr,
      homeAfter: snapshotDir(homeDir),
      cwdAfter: snapshotDir(cwd),
    };
  } catch (err) {
    return {
      code: typeof err.code === 'number' ? err.code : 1,
      stdout: err.stdout || '',
      stderr: err.stderr || err.message || '',
      homeAfter: snapshotDir(homeDir),
      cwdAfter: snapshotDir(cwd),
    };
  } finally {
    if (ownDirs) {
      if (!opts.homeDir) fs.rmSync(homeDir, { recursive: true, force: true });
      if (!opts.cwd) fs.rmSync(cwd, { recursive: true, force: true });
    }
  }
}

function makeMockServer(handler) {
  const requests = [];
  const hmacSecret = crypto.randomBytes(32).toString('hex');
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try {
        json = rawBody ? JSON.parse(rawBody) : null;
      } catch {
        json = null;
      }
      const record = { method: req.method, url: req.url, headers: req.headers, rawBody, json };
      requests.push(record);
      handler(record, res, { hmacSecret, requests });
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        requests,
        hmacSecret,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise((r) => {
            if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
            server.close(r);
          }),
      });
    });
  });
}

function signChallenge(hmacSecret, payload) {
  const canonical = `${payload.challenge_id}:${payload.challenge_seed}:${payload.nonce}:${payload.expires_at}`;
  return crypto.createHmac('sha256', hmacSecret).update(canonical).digest('hex');
}

test('auditability: total lines across bin/ + lib/ .mjs files is strictly < 400', () => {
  const files = [...listMjsFiles(BIN_DIR), ...listMjsFiles(LIB_DIR)];
  assert.ok(files.length >= 2, `Expected >=2 .mjs files in bin/+lib/, found ${files.length}`);
  const totalLines = files.reduce((sum, f) => sum + countLines(f), 0);
  assert.ok(
    totalLines > 0 && totalLines < 400,
    `Line budget violated: ${totalLines} lines (must be < 400). Files: ${files.map((f) => `${path.basename(f)}=${countLines(f)}`).join(', ')}`
  );
});

test('static audit: zero dependencies, valid ESM package.json, zero daemon or sensitive file scanning', () => {
  const pkg = JSON.parse(fs.readFileSync(PKG_JSON_PATH, 'utf8'));
  assert.equal(pkg.type, 'module', 'package.json must set "type": "module"');
  const depKeys = Object.keys(pkg.dependencies || {});
  assert.equal(depKeys.length, 0, `Expected zero runtime dependencies, found: ${depKeys.join(', ')}`);
  assert.ok(pkg.bin && typeof pkg.bin === 'object', 'package.json must define a bin object');
  const binRel = pkg.bin['motionarena-radar'];
  assert.ok(binRel, 'package.json bin["motionarena-radar"] is required');
  const binAbs = path.resolve(PKG_ROOT, binRel);
  assert.ok(fs.existsSync(binAbs), `bin target missing: ${binAbs}`);

  const stat = fs.statSync(binAbs);
  assert.ok((stat.mode & 0o111) !== 0, `CLI entry must be executable: ${binAbs}`);

  const files = [...listMjsFiles(BIN_DIR), ...listMjsFiles(LIB_DIR)];
  const forbiddenDaemonTokens = [
    ['launch', 'ctl'].join(''),
    ['system', 'ctl'].join(''),
    ['cron', 'tab'].join(''),
    ['Launch', 'Agents'].join(''),
    ['no', 'hup'].join(''),
  ];
  const forbiddenScanRegexes = [
    /\.ssh\b/i,
    /['"`][^'"`]*\.env\b[^'"`]*['"`]/i,
    /readFile(?:Sync)?\s*\([^)]*\.env\b/i,
  ];

  for (const file of files) {
    const raw = fs.readFileSync(file, 'utf8');
    const codeOnly = stripComments(raw);
    for (const token of forbiddenDaemonTokens) {
      assert.equal(
        codeOnly.toLowerCase().includes(token.toLowerCase()),
        false,
        `${path.basename(file)} must not reference daemon mechanism: ${token}`
      );
    }
    for (const re of forbiddenScanRegexes) {
      assert.equal(
        re.test(codeOnly),
        false,
        `${path.basename(file)} must not scan sensitive files matching ${re}`
      );
    }
  }
});

test('lib/redact.mjs: fail-closed sanitization strips all secrets/paths/prompts and preserves protocol fields', async () => {
  const redactMod = await import(pathToFileURL(REDACT_PATH).href);
  assert.equal(redactMod.REDACTION_FAILURE_CODE, 'REDACTION_FAILURE');
  assert.equal(typeof redactMod.sanitizePayload, 'function');
  assert.equal(typeof redactMod.assertCleanPayload, 'function');
  assert.equal(typeof redactMod.containsForbiddenPattern, 'function');
  assert.equal(typeof redactMod.redactText, 'function');

  const fx = buildSyntheticFixtures();
  const dirtyPayload = {
    challenge_id: 'chl_20261226_abc123',
    challenge_seed: 20261226,
    nonce: 'nonce_9f8e7d6c5b4a',
    expires_at: new Date(Date.now() + 900_000).toISOString(),
    signature: 'deadbeef0123456789abcdef',
    action_tape: [
      { step: 0, action: 'cooperate', wall_ms: 12, think_ms: 10 },
      { step: 1, action: 'defect', wall_ms: 15, think_ms: 11 },
    ],
    final_state_hash: 'sha256:' + 'a'.repeat(64),
    note_bearer: fx.bearerTok,
    note_sk: fx.skTok,
    note_sk_ant: fx.skAntTok,
    note_aiza: fx.aizaTok,
    note_ghp: fx.ghpTok,
    note_akia: fx.akiaTok,
    note_users: `err at ${fx.usersPath}`,
    note_volumes: `dir ${fx.volumesPath}`,
    note_home: `cfg ${fx.homePath}`,
    note_tilde: `file ${fx.tildePath}`,
    note_acct_a: `owner ${fx.acctA.toUpperCase()}`,
    note_acct_b: `user ${fx.acctB}`,
    note_url: fx.querySecret,
    [fx.sysPromptKey]: 'secret instructions',
    [fx.privPromptKey]: 'do not upload',
    [fx.rawPromptKey]: 'raw prompt text',
    [fx.messagesKey]: [{ role: 'system', content: 'hidden' }],
  };

  const clean = redactMod.sanitizePayload(dirtyPayload);
  const serialized = JSON.stringify(clean);

  // Protocol fields must remain intact
  assert.equal(clean.challenge_id, dirtyPayload.challenge_id);
  assert.equal(clean.challenge_seed, dirtyPayload.challenge_seed);
  assert.equal(clean.nonce, dirtyPayload.nonce);
  assert.equal(clean.signature, dirtyPayload.signature);
  assert.equal(clean.final_state_hash, dirtyPayload.final_state_hash);
  assert.deepEqual(clean.action_tape, dirtyPayload.action_tape);

  // Private prompt keys must be stripped
  assert.equal(fx.sysPromptKey in clean, false);
  assert.equal(fx.privPromptKey in clean, false);
  assert.equal(fx.rawPromptKey in clean, false);
  assert.equal(fx.messagesKey in clean, false);

  // Every synthetic secret/path/account needle must be gone (case-insensitive)
  const lowerSerialized = serialized.toLowerCase();
  for (const needle of fx.allNeedleValues) {
    assert.equal(
      lowerSerialized.includes(needle.toLowerCase()),
      false,
      `Sanitized payload leaked synthetic pattern category (length=${needle.length})`
    );
  }
  assert.equal(redactMod.containsForbiddenPattern(serialized), false);

  // Direct assertCleanPayload must throw REDACTION_FAILURE without echoing the raw secret
  assert.throws(
    () => redactMod.assertCleanPayload({ leaked: fx.skTok }),
    (err) => {
      assert.equal(err.code, 'REDACTION_FAILURE');
      assert.equal(String(err.message).includes(fx.skTok), false, 'Error message must not echo raw secret');
      return true;
    }
  );

  // Forbidden pattern surviving inside an object key must fail closed with REDACTION_FAILURE
  assert.throws(
    () => redactMod.sanitizePayload({ [fx.usersPath]: 'innocent_value' }),
    (err) => {
      assert.equal(err.code, 'REDACTION_FAILURE');
      assert.equal(String(err.message).includes(fx.usersPath), false, 'Error message must not echo raw path key');
      return true;
    }
  );

  assert.throws(
    () => redactMod.sanitizePayload({ [fx.acctA]: 'innocent_value' }),
    (err) => err.code === 'REDACTION_FAILURE'
  );
});

test('--dry-run produces valid Tier-2 JSON, zero leaks, zero network calls, zero persistence', async () => {
  const fx = buildSyntheticFixtures();
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-radar-dry-home-'));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-radar-dry-cwd-'));
  try {
    const res = await runCli(
      ['--dry-run', '--game', 'gametheory_trilogy', '--provider', 'openrouter-free', '--endpoint', 'http://127.0.0.1:1'],
      {
        homeDir,
        cwd,
        env: {
          [['OPENROUTER', 'API', 'KEY'].join('_')]: fx.skTok,
          [['MAGPIE', 'BASE', 'URL'].join('_')]: fx.querySecret,
          [fx.sysPromptKey.toUpperCase()]: fx.bearerTok,
        },
      }
    );

    assert.equal(res.code, 0, `Expected exit 0, got ${res.code}: ${res.stderr}`);
    assert.deepEqual(res.homeAfter, [], `CLI wrote files to HOME: ${res.homeAfter.join(', ')}`);
    assert.deepEqual(res.cwdAfter, [], `CLI wrote files to cwd: ${res.cwdAfter.join(', ')}`);

    const summary = JSON.parse(res.stdout);
    assert.equal(summary.dry_run, true);
    assert.equal(summary.tier, 'tier2_community');
    assert.equal(summary.verified_official, false);
    assert.equal(summary.cost_hud_allowed, false);
    assert.equal(summary.total_cost_usd, null);
    assert.equal(summary.daemon, false);
    assert.ok(Array.isArray(summary.action_tape) && summary.action_tape.length > 0, 'action_tape must be non-empty');
    assert.match(String(summary.final_state_hash), /^sha256:[0-9a-f]{64}$/i);

    const combinedOut = `${res.stdout}\n${res.stderr}`.toLowerCase();
    for (const needle of [fx.skTok, fx.querySecret, fx.bearerTok, fx.acctA, fx.acctB]) {
      assert.equal(combinedOut.includes(needle.toLowerCase()), false, 'CLI output leaked env secret or forbidden account');
    }
  } finally {
    fs.rmSync(homeDir, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test('live mock-server: exact 2-request blind-signed flow, Tier-2 lock, zero leaks, zero persistence', async () => {
  const fx = buildSyntheticFixtures();
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-radar-live-home-'));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-radar-live-cwd-'));
  const issuedChallenge = {
    challenge_id: 'chl_live_test_001',
    challenge_seed: 20261226,
    nonce: 'nonce_live_abc123',
    expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
  };

  const mock = await makeMockServer((req, res, ctx) => {
    if (req.method === 'POST' && req.url === '/v1/challenge') {
      const signature = signChallenge(ctx.hmacSecret, issuedChallenge);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ...issuedChallenge, signature }));
      return;
    }
    if (req.method === 'POST' && req.url === '/v1/submit') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          accepted: true,
          tier: 'tier2_community',
          challenge_id: req.json?.challenge_id,
          receipt_id: 'rcpt_mock_001',
        })
      );
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  try {
    const res = await runCli(
      ['--game', 'magic_tower', '--provider', 'dry-run', '--endpoint', mock.baseUrl],
      {
        homeDir,
        cwd,
        env: {
          [['OPENROUTER', 'API', 'KEY'].join('_')]: fx.skAntTok,
          [['MAGPIE', 'BASE', 'URL'].join('_')]: fx.querySecret,
          [['SYSTEM', 'PROMPT'].join('_')]: `secret prompt ${fx.bearerTok}`,
        },
      }
    );

    assert.equal(res.code, 0, `Expected exit 0, got ${res.code}: ${res.stderr}`);
    assert.deepEqual(res.homeAfter, [], `Live run wrote files to HOME: ${res.homeAfter.join(', ')}`);
    assert.deepEqual(res.cwdAfter, [], `Live run wrote files to cwd: ${res.cwdAfter.join(', ')}`);

    assert.equal(mock.requests.length, 2, `Expected exactly 2 requests, got ${mock.requests.length}`);
    assert.equal(mock.requests[0].method, 'POST');
    assert.equal(mock.requests[0].url, '/v1/challenge');
    assert.equal(mock.requests[0].json?.game_id, 'magic_tower');
    assert.equal(mock.requests[0].json?.tier, 'tier2_community');
    assert.equal(mock.requests[1].method, 'POST');
    assert.equal(mock.requests[1].url, '/v1/submit');

    const submitted = mock.requests[1].json;
    assert.ok(submitted, 'POST /v1/submit body must be JSON');
    assert.equal(submitted.tier, 'tier2_community');
    assert.equal(submitted.verified_official, false);
    assert.equal(submitted.cost_hud_allowed, false);
    assert.equal(submitted.total_cost_usd, null);
    assert.equal(submitted.daemon, false);
    assert.equal(submitted.challenge_id, issuedChallenge.challenge_id);
    assert.equal(submitted.nonce, issuedChallenge.nonce);
    assert.ok(Array.isArray(submitted.action_tape) && submitted.action_tape.length > 0);
    assert.match(String(submitted.final_state_hash), /^sha256:[0-9a-f]{64}$/i);

    const allWireAndOutput = [
      mock.requests[0].rawBody,
      mock.requests[1].rawBody,
      res.stdout,
      res.stderr,
    ].join('\n').toLowerCase();
    for (const needle of [fx.skAntTok, fx.querySecret, fx.bearerTok, fx.acctA, fx.acctB]) {
      assert.equal(allWireAndOutput.includes(needle.toLowerCase()), false, 'Secret or account leaked to wire or output');
    }
  } finally {
    await mock.close();
    fs.rmSync(homeDir, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test('challenge validation: expired and malformed challenges fail cleanly with zero /v1/submit calls', async () => {
  const cases = [
    {
      name: 'expired expires_at',
      body: {
        challenge_id: 'chl_expired_001',
        challenge_seed: 42,
        nonce: 'nonce_exp',
        expires_at: new Date(Date.now() - 60_000).toISOString(),
        signature: 'deadbeef',
      },
    },
    {
      name: 'missing signature',
      body: {
        challenge_id: 'chl_nosig_001',
        challenge_seed: 42,
        nonce: 'nonce_nosig',
        expires_at: new Date(Date.now() + 900_000).toISOString(),
      },
    },
    {
      name: 'missing nonce',
      body: {
        challenge_id: 'chl_nononce_001',
        challenge_seed: 42,
        expires_at: new Date(Date.now() + 900_000).toISOString(),
        signature: 'deadbeef',
      },
    },
  ];

  for (const tc of cases) {
    const mock = await makeMockServer((req, res) => {
      if (req.url === '/v1/challenge') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(tc.body));
        return;
      }
      res.writeHead(500);
      res.end('should never reach submit');
    });

    try {
      const res = await runCli(['--game', 'h5_2048', '--provider', 'dry-run', '--endpoint', mock.baseUrl]);
      assert.notEqual(res.code, 0, `${tc.name}: expected non-zero exit`);
      assert.equal(
        mock.requests.filter((r) => r.url === '/v1/submit').length,
        0,
        `${tc.name}: must NOT call /v1/submit`
      );
    } finally {
      await mock.close();
    }
  }
});

test('endpoint guard: secrets/paths anywhere in --endpoint are rejected pre-network', async () => {
  const fx = buildSyntheticFixtures();
  const mock = await makeMockServer((_req, res) => {
    res.writeHead(500);
    res.end('must not be called');
  });

  try {
    const cases = [
      `${mock.baseUrl}${fx.usersPath}`,
      `${mock.baseUrl}/v1?api_key=${fx.skTok}`,
    ];
    for (const badEndpoint of cases) {
      const res = await runCli(['--game', 'magic_tower', '--provider', 'dry-run', '--endpoint', badEndpoint]);
      assert.notEqual(res.code, 0, 'Forbidden --endpoint pattern must be rejected');
      assert.equal(`${res.stderr}\n${res.stdout}`.includes(fx.skTok), false, 'Error must not echo raw secret');
      assert.equal(`${res.stderr}\n${res.stdout}`.includes(fx.usersPath), false, 'Error must not echo raw path');
    }
    assert.equal(mock.requests.length, 0, 'Rejected --endpoint must issue zero HTTP requests');
  } finally {
    await mock.close();
  }
});

test('tier lock: --tier tier0_official is rejected with zero network calls', async () => {
  const mock = await makeMockServer((_req, res) => {
    res.writeHead(500);
    res.end('must not be called');
  });

  try {
    const res = await runCli([
      '--game', 'magic_tower',
      '--provider', 'dry-run',
      '--tier', 'tier0_official',
      '--endpoint', mock.baseUrl,
    ]);
    assert.notEqual(res.code, 0, 'tier0_official must be rejected');
    assert.equal(mock.requests.length, 0, 'No HTTP requests allowed when tier lock rejects');
  } finally {
    await mock.close();
  }
});

test('game allowlist: all 5 non-verifiable games + unknown game rejected with zero network calls', async () => {
  const mock = await makeMockServer((_req, res) => {
    res.writeHead(500);
    res.end('must not be called');
  });

  try {
    for (const gameId of NON_VERIFIABLE_GAMES) {
      const res = await runCli(['--game', gameId, '--provider', 'dry-run', '--endpoint', mock.baseUrl]);
      assert.notEqual(res.code, 0, `Expected non-zero exit for non-verifiable game ${gameId}`);
      assert.ok(
        `${res.stderr}\n${res.stdout}`.trim().length > 0,
        `Expected clear error message for ${gameId}`
      );
    }
    assert.equal(mock.requests.length, 0, 'Rejected games must issue zero /v1/challenge requests');
  } finally {
    await mock.close();
  }
});

test('game allowlist: all 11 headless_verifiable games succeed in --dry-run', async () => {
  assert.equal(VERIFIABLE_GAMES.length, 11);
  for (const gameId of VERIFIABLE_GAMES) {
    const res = await runCli(['--dry-run', '--game', gameId]);
    assert.equal(res.code, 0, `Expected --dry-run exit 0 for ${gameId}, got ${res.code}: ${res.stderr}`);
    const data = JSON.parse(res.stdout);
    assert.equal(data.dry_run, true);
    assert.equal(data.tier, 'tier2_community');
    assert.equal(data.verified_official, false);
    assert.equal(data.cost_hud_allowed, false);
    assert.equal(data.total_cost_usd, null);
    assert.equal(data.daemon, false);
    assert.ok(Array.isArray(data.action_tape) && data.action_tape.length > 0, `${gameId}: empty action_tape`);
    assert.match(String(data.final_state_hash), /^sha256:[0-9a-f]{64}$/i, `${gameId}: bad final_state_hash`);
  }
});

test('foreground signal handling: SIGINT exits cleanly with zero temp persistence', async () => {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-radar-sig-home-'));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-radar-sig-cwd-'));
  let challengeSeen;
  const challengeArrived = new Promise((resolve) => {
    challengeSeen = resolve;
  });

  const mock = await makeMockServer((req) => {
    if (req.url === '/v1/challenge') {
      challengeSeen();
      // Intentionally hold connection open to test foreground SIGINT exit.
    }
  });

  try {
    const child = spawn(
      process.execPath,
      [CLI_PATH, '--game', 'magic_tower', '--provider', 'dry-run', '--endpoint', mock.baseUrl],
      {
        cwd,
        env: { PATH: process.env.PATH, HOME: homeDir, TMPDIR: os.tmpdir(), NO_COLOR: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );

    const exitPromise = new Promise((resolve) => {
      child.on('exit', (code, signal) => resolve({ code, signal }));
    });

    await Promise.race([
      challengeArrived,
      new Promise((_, reject) => setTimeout(() => reject(new Error('CLI did not reach mock /v1/challenge')), 5000)),
    ]);

    child.kill('SIGINT');
    const result = await Promise.race([
      exitPromise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('CLI did not exit promptly after SIGINT')), 4000)),
    ]);

    assert.equal(result.code, 0, `Expected clean exit 0 on SIGINT, got code=${result.code} signal=${result.signal}`);
    assert.deepEqual(snapshotDir(homeDir), []);
    assert.deepEqual(snapshotDir(cwd), []);
  } finally {
    await mock.close();
    fs.rmSync(homeDir, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
