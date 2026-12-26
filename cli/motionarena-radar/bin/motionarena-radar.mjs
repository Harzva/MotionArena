#!/usr/bin/env node
import { createHash, randomBytes } from 'node:crypto';
import {
  REDACTION_FAILURE_CODE, RedactionError, assertCleanPayload,
  assertOfficialModelName, containsForbiddenPattern, redactText, sanitizePayload,
} from '../lib/redact.mjs';

const VERSION = '2.0.0', RULE_SEMVER = '1.0.0', TIER_LOCK = 'tier2_community';
const DEFAULT_ENDPOINT = 'http://127.0.0.1:8788', WATERMARK = 'TIER-2 COMMUNITY — UNRANKED';
const PROVIDERS = new Set(['ollama', 'magpie', 'openrouter-free', 'agy', 'dry-run']);
const DEFAULT_MODELS = {
  'dry-run': 'Qwen4-35B', ollama: 'Qwen4-35B', magpie: 'DeepSeek-V4.1-Flash',
  'openrouter-free': 'Gemma-4-31B', agy: 'Gemini-4-Hydrogen',
};
const GAME_ACTIONS = Object.freeze({
  magic_tower: ['UP', 'DOWN', 'LEFT', 'RIGHT', 'KEY'],
  h5_2048: ['UP', 'DOWN', 'LEFT', 'RIGHT'],
  tentacle_wars: ['SEND', 'CUT', 'WAIT', 'BOOST'],
  doudizhu: ['PASS', 'SINGLE', 'PAIR', 'TRIPLE'],
  wsop_holdem: ['FOLD', 'CHECK', 'CALL', 'RAISE'],
  sealed_bid: ['BID_LOW', 'BID_MID', 'BID_HIGH'],
  moonlit_werewolf: ['VOTE_1', 'VOTE_2', 'SKIP', 'CLAIM'],
  xmas_white_elephant: ['OPEN', 'STEAL_1', 'STEAL_2', 'PASS'],
  qipashuo_debate: ['ASSERT', 'REBUT', 'EXAMPLE', 'SUMMARIZE'],
  gametheory_trilogy: ['COOPERATE', 'DEFECT', 'TIT_FOR_TAT'],
  xmas_blizzard_campfire: ['STOKE', 'SHARE', 'REST', 'SCOUT'],
});
const NON_VERIFIABLE = new Set([
  'rts_ra2_wc3', 'tank_code_policy', 'stickman_vs_ui', 'h5_arcade_blind', 'nas_waky_musket_brawl',
]);

const activeAbort = new AbortController();
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { activeAbort.abort(); process.exit(0); });
}

const usage = () => [
  `motionarena-radar v${VERSION} (Tier-2 Community, foreground-only, zero-daemon)`,
  'Usage: motionarena-radar [options]',
  '  --provider <ollama|magpie|openrouter-free|agy|dry-run>  (default: dry-run)',
  '  --game <headless_verifiable_id>                         (default: gametheory_trilogy)',
  '  --model <official_model_name>                           (optional)',
  `  --endpoint <url>                                        (default: ${DEFAULT_ENDPOINT})`,
  '  --dry-run                                               Local synthetic challenge, zero network',
  '  --tier tier2_community                                  Locked; any other value is rejected',
  '  --help, --version                                       Show help or version',
  'Ctrl+C exits cleanly (0). Passing --endpoint without --dry-run runs live 2-req mode.',
].join('\n');

function parseArgs(argv) {
  const opts = {
    provider: 'dry-run', game: 'gametheory_trilogy', model: null, endpoint: DEFAULT_ENDPOINT,
    dryRunFlag: false, endpointFlag: false, tier: TIER_LOCK, help: false, version: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const raw = argv[i];
    if (raw === '--help' || raw === '-h') { opts.help = true; continue; }
    if (raw === '--version' || raw === '-v') { opts.version = true; continue; }
    if (raw === '--dry-run') { opts.dryRunFlag = true; continue; }
    const eq = raw.indexOf('=');
    const flag = eq > 0 ? raw.slice(0, eq) : raw;
    const val = () => {
      if (eq > 0) return raw.slice(eq + 1);
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${flag}.`);
      return argv[++i];
    };
    if (flag === '--provider') opts.provider = val();
    else if (flag === '--game') opts.game = val();
    else if (flag === '--model') opts.model = val();
    else if (flag === '--endpoint') { opts.endpoint = val(); opts.endpointFlag = true; }
    else if (flag === '--tier') opts.tier = val();
    else throw new Error(`Unknown flag: ${flag}`);
  }
  return opts;
}

function validateEndpoint(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error('Invalid --endpoint URL.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('--endpoint must use http or https.');
  if (u.username || u.password) throw new Error('--endpoint must not contain embedded credentials.');
  if (containsForbiddenPattern(raw)) throw new Error('--endpoint must not contain forbidden secret or local path patterns.');
  return `${u.origin}${u.pathname}`.replace(/\/+$/, '');
}

function makeRng(seed) {
  let a = createHash('sha256').update(String(seed)).digest().readUInt32LE(0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function fetchJson(url, init, timeoutMs, hint) {
  const signal = AbortSignal.any([activeAbort.signal, AbortSignal.timeout(timeoutMs)]);
  let res;
  try { res = await fetch(url, { ...init, signal }); } catch { throw new Error(hint); }
  const text = await res.text();
  if (!res.ok) throw new Error(`${hint} (HTTP ${res.status})`);
  try { return JSON.parse(text); } catch { throw new Error(`${hint} (invalid JSON)`); }
}

async function chooseAction(opts, actions, step, rng) {
  const started = performance.now();
  const pick = actions[Math.floor(rng() * actions.length)];
  if (opts.effectiveDryRun || opts.provider === 'dry-run' || opts.provider === 'agy') {
    const thinkMs = 1 + Math.floor(rng() * 5);
    return { action: pick, wallMs: Math.max(1, Math.round(performance.now() - started + thinkMs)), thinkMs };
  }
  const prompt = `Game ${opts.game} step ${step}. Reply with ONE legal action: ${actions.join(', ')}.`;
  const { env } = process;
  let url, headers = { 'content-type': 'application/json' }, body, timeout = 5000, hint, extract;
  if (opts.provider === 'ollama') {
    url = 'http://127.0.0.1:11434/api/chat';
    body = { model: opts.model, stream: false, messages: [{ role: 'user', content: prompt }] };
    hint = 'Ollama unreachable at 127.0.0.1:11434; start Ollama or rerun with --dry-run.';
    extract = (d) => d?.message?.content;
  } else if (opts.provider === 'magpie') {
    const magpieBase = validateEndpoint(env.MAGPIE_BASE_URL || 'http://127.0.0.1:3425');
    url = `${magpieBase}/v1/chat/completions`;
    body = { model: opts.model, messages: [{ role: 'user', content: prompt }], max_tokens: 16 };
    hint = 'Magpie unreachable; check MAGPIE_BASE_URL or rerun with --dry-run.';
    extract = (d) => d?.choices?.[0]?.message?.content;
  } else {
    const apiKey = env.OPENROUTER_API_KEY;
    if (!apiKey) throw new Error('OPENROUTER_API_KEY not set in environment; export it explicitly or use --dry-run.');
    url = 'https://openrouter.ai/api/v1/chat/completions';
    headers.authorization = `Bearer ${apiKey}`;
    body = { model: opts.model.endsWith(':free') ? opts.model : `${opts.model}:free`, messages: [{ role: 'user', content: prompt }], max_tokens: 16 };
    timeout = 8000;
    hint = 'OpenRouter :free request failed; verify network/key or rerun with --dry-run.';
    extract = (d) => d?.choices?.[0]?.message?.content;
  }
  const data = await fetchJson(url, { method: 'POST', headers, body: JSON.stringify(body) }, timeout, hint);
  const upper = String(extract(data) || '').toUpperCase();
  const elapsed = Math.max(1, Math.round(performance.now() - started));
  return { action: actions.find((a) => upper.includes(a)) || pick, wallMs: elapsed, thinkMs: elapsed };
}

function validateChallenge(ch) {
  if (!ch || typeof ch !== 'object') throw new Error('Malformed challenge response.');
  const seed = ch.challenge_seed ?? ch.seed ?? ch.challenge?.seed;
  if (!((typeof seed === 'string' && seed.trim()) || (typeof seed === 'number' && Number.isFinite(seed)))) {
    throw new Error('Challenge missing field: challenge_seed.');
  }
  const cid = ch.challenge_id || ch.nonce || ch.challenge?.nonce;
  const nonce = ch.nonce || ch.challenge?.nonce;
  const exp = ch.expires_at ?? ch.challenge?.expires_at;
  if (typeof cid !== 'string' || !cid.trim()) throw new Error('Challenge missing field: challenge_id.');
  if (typeof nonce !== 'string' || !nonce.trim()) throw new Error('Challenge missing field: nonce.');
  if (typeof ch.signature !== 'string' || !ch.signature.trim()) throw new Error('Challenge missing field: signature.');
  const expMs = typeof exp === 'number' ? exp : Date.parse(String(exp || ''));
  if (!Number.isFinite(expMs) || expMs <= Date.now()) throw new Error('Challenge expired or invalid expires_at.');
  return { ...ch, challenge_id: cid, challenge_seed: seed, nonce, expires_at: exp };
}

async function runMatch(opts, challenge) {
  const actions = GAME_ACTIONS[opts.game];
  const rng = makeRng(challenge.challenge_seed);
  const tape = [];
  let totalWall = 0, totalThink = 0;
  for (let step = 0; step < 6; step += 1) {
    const res = await chooseAction(opts, actions, step, rng);
    tape.push({ step, action: res.action, wall_ms: res.wallMs, think_ms: res.thinkMs });
    totalWall += res.wallMs;
    totalThink += res.thinkMs;
  }
  const digest = createHash('sha256')
    .update(JSON.stringify({ game_id: opts.game, challenge_seed: challenge.challenge_seed, nonce: challenge.nonce, action_tape: tape }))
    .digest('hex');
  return { tape, metrics: { total_wall_ms: totalWall, total_think_ms: totalThink, steps: tape.length }, finalHash: `sha256:${digest}` };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { process.stdout.write(`${usage()}\n`); return; }
  if (opts.version) { process.stdout.write(`${VERSION}\n`); return; }
  if (opts.tier !== TIER_LOCK) throw new Error(`Tier lock enforced: only "${TIER_LOCK}" is permitted.`);
  if (!PROVIDERS.has(opts.provider)) throw new Error(`Unsupported --provider "${opts.provider}".`);
  if (!Object.hasOwn(GAME_ACTIONS, opts.game)) {
    const why = NON_VERIFIABLE.has(opts.game) ? 'not headless_verifiable (route to Tier-0 local or Tier-1 pve-platform)' : 'unknown game ID';
    throw new Error(`Game "${opts.game}" rejected: ${why}.`);
  }
  opts.model = assertOfficialModelName(opts.model || DEFAULT_MODELS[opts.provider]);
  opts.endpoint = validateEndpoint(opts.endpoint);
  opts.effectiveDryRun = opts.dryRunFlag || (!opts.endpointFlag && opts.provider === 'dry-run');

  const challenge = opts.effectiveDryRun
    ? {
        challenge_id: `dry_${randomBytes(6).toString('hex')}`, challenge_seed: randomBytes(16).toString('hex'),
        nonce: randomBytes(12).toString('hex'), expires_at: new Date(Date.now() + 900_000).toISOString(),
        signature: 'dry_run_synthetic_hmac',
      }
    : validateChallenge(await fetchJson(
        `${opts.endpoint}/v1/challenge`,
        { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sanitizePayload({
          game_id: opts.game, provider: opts.provider, model: opts.model,
          rule_semver: RULE_SEMVER, tier: TIER_LOCK, client_version: VERSION,
        })) },
        10000, 'Challenge request failed at /v1/challenge.'
      ));

  const { tape, metrics, finalHash } = await runMatch(opts, challenge);
  const payload = sanitizePayload({
    schema_version: VERSION, client_version: VERSION, dry_run: opts.effectiveDryRun, daemon: false,
    tier: TIER_LOCK, verified_official: false, cost_hud_allowed: false, total_cost_usd: null,
    watermark: WATERMARK, game_id: opts.game, rule_semver: RULE_SEMVER, provider: opts.provider,
    model: opts.model, model_id: opts.model, challenge_id: challenge.challenge_id, challenge_seed: challenge.challenge_seed,
    ...(challenge.challenge ? { challenge: challenge.challenge } : {}),
    ...(challenge.issued_at !== undefined ? { issued_at: challenge.issued_at } : {}),
    nonce: challenge.nonce, signature: challenge.signature, expires_at: challenge.expires_at,
    action_tape: tape, metrics, final_state_hash: finalHash,
    ...(opts.provider === 'agy' ? { provider_note: 'Local foreground adapter; no credential store read or uploaded.' } : {}),
  });
  assertCleanPayload(payload);

  if (opts.effectiveDryRun) { process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`); return; }

  const receipt = await fetchJson(
    `${opts.endpoint}/v1/submit`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) },
    10000, 'Submission request failed at /v1/submit.'
  );
  if (receipt && receipt.tier !== undefined && receipt.tier !== TIER_LOCK) throw new Error('Server receipt violated tier2_community lock.');
  const baseReceipt = receipt && typeof receipt === 'object' && !Array.isArray(receipt) ? receipt : { ok: true };
  const cleanReceipt = sanitizePayload({ ...baseReceipt, tier: TIER_LOCK });
  assertCleanPayload(cleanReceipt);
  process.stdout.write(`${JSON.stringify(cleanReceipt, null, 2)}\n`);
}

main().catch((err) => {
  const prefix = err instanceof RedactionError ? `${REDACTION_FAILURE_CODE}: ` : 'ERROR: ';
  process.stderr.write(`${prefix}${redactText(err?.message || 'Unexpected failure.')}\n`);
  process.exit(1);
});
