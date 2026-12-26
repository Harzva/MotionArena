// MotionArena v3.0 — /api/v3/pve/* Route Plugin (Zero-npm-dep Node ESM)
// Implements CONTRACT_M0_M4.md §2.3:
//   export function createV3Routes(ctx = {}) -> async (req, res, url) => boolean
// Returns false immediately for any non-/api/v3/pve/* path so host server passes through.

import crypto from 'node:crypto';
import { createCatalogRegistry, sanitizePublicString } from './catalog-registry.mjs';
import { createEpochLedger, DEFAULT_LEASE_TTL_MS, EPOCH_STEP_MAX, EPOCH_STEP_MIN } from './epoch-ledger.mjs';
import {
  createSealedGhostEngine,
  HEARTBEAT_INTERVAL_MS,
  L1_DAILY_CAP_USD,
  L1_PER_MIN_CAP_USD,
  MAX_DRIFT_MS,
  OFFICIAL_GHOST_MODELS,
} from './sealed-ghost-engine.mjs';

const ROUTE_PREFIX = '/api/v3/pve';
const MAX_BODY_BYTES = 1024 * 1024; // 1 MiB

const LOCALHOST_ORIGIN_RE = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/;
const SECRET_VALUE_RE = /\b(?:sk-[A-Za-z0-9_-]{8,}|Bearer\s+[^\s"'`,;)}\]]+)/g;
const PRIVATE_PATH_RE = /\/(?:Users|Volumes)\/[^\s"'`,;)}\]]+/g;

const FORBIDDEN_RESPONSE_KEYS = new Set([
  'api_key',
  'apikey',
  'x-user-api-key',
  'x_user_api_key',
  'xuserapikey',
  'authorization',
  'cookie',
  'set-cookie',
  'password',
  'password_hash',
  's_sealed',
  'seed_raw',
  'vault_root',
  'abs_path',
  'filesystem_path',
  'server_secret',
  'serversecret',
  'admin_token',
  'admintoken',
]);

const FORBIDDEN_BYOK_BODY_KEYS = new Set([
  'api_key',
  'apikey',
  'apiKey',
  'x-user-api-key',
  'x_user_api_key',
  'xUserApiKey',
  'authorization',
  'Authorization',
  'cookie',
  'Cookie',
  'headers',
]);

const OFFICIAL_MODEL_SET = new Set(OFFICIAL_GHOST_MODELS);

function scrubText(value) {
  if (typeof value !== 'string') return value;
  return sanitizePublicString(
    value
      .replace(SECRET_VALUE_RE, '[redacted-secret]')
      .replace(PRIVATE_PATH_RE, '[redacted-path]')
  );
}

function scrubForResponse(value, depth = 0) {
  if (depth > 14) return null;
  if (typeof value === 'string') return scrubText(value);
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => scrubForResponse(item, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN_RESPONSE_KEYS.has(k.toLowerCase())) continue;
    out[k] = scrubForResponse(v, depth + 1);
  }
  return out;
}

function normalizeModelId(raw, fallback = 'Qwen4-Max', { allowCustom = false } = {}) {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  if (OFFICIAL_MODEL_SET.has(s)) return s;
  if (allowCustom) return scrubText(s).slice(0, 128) || fallback;
  return fallback;
}

function timingSafeSecretMatch(expected, candidate) {
  if (typeof expected !== 'string' || !expected || typeof candidate !== 'string' || !candidate) {
    return false;
  }
  const a = crypto.createHash('sha256').update(expected, 'utf8').digest();
  const b = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function extractAdminCandidate(req) {
  const xAdmin = req.headers?.['x-admin-token'];
  if (typeof xAdmin === 'string' && xAdmin.trim()) return xAdmin.trim();
  const auth = req.headers?.authorization;
  if (typeof auth === 'string') {
    const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (m && m[1]) return m[1].trim();
  }
  return '';
}

function safeDecodeSegment(seg) {
  try {
    return { ok: true, value: decodeURIComponent(seg) };
  } catch {
    return { ok: false, value: '' };
  }
}

function buildCorsHeaders(req, extraOrigins) {
  const origin = req.headers?.origin;
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  };
  if (typeof origin === 'string' && origin) {
    const allowed = LOCALHOST_ORIGIN_RE.test(origin) || (extraOrigins && extraOrigins.has(origin));
    if (allowed) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
      headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-User-API-Key, X-Admin-Token';
      headers['Access-Control-Max-Age'] = '600';
    }
  }
  return headers;
}

function sendJson(res, status, payload, corsHeaders) {
  const safePayload = scrubForResponse(payload);
  const body = JSON.stringify(safePayload);
  res.writeHead(status, {
    ...corsHeaders,
    'Content-Length': Buffer.byteLength(body, 'utf8'),
  });
  res.end(body);
}

function sendError(res, status, code, message, solutions, corsHeaders, extra = {}) {
  const safeSolutions = Array.isArray(solutions) && solutions.length > 0
    ? solutions
    : [
        'Check request parameters against the /api/v3/pve/* contract.',
        'Retry using L0 public-seed ghost mode ($0 LLM cost) while diagnosing.',
      ];
  sendJson(
    res,
    status,
    {
      ok: false,
      error: code,
      code,
      message,
      solutions: safeSolutions,
      ...extra,
    },
    corsHeaders
  );
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        finish({ ok: false, status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 1 MiB limit.' });
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      if (chunks.length === 0) {
        finish({ ok: true, body: {} });
        return;
      }
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        finish({ ok: true, body: {} });
        return;
      }
      try {
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          finish({ ok: false, status: 400, code: 'INVALID_JSON_OBJECT', message: 'Request body must be a JSON object.' });
          return;
        }
        finish({ ok: true, body: parsed });
      } catch {
        finish({ ok: false, status: 400, code: 'INVALID_JSON', message: 'Malformed JSON request body.' });
      }
    });

    req.on('error', () => {
      finish({ ok: false, status: 400, code: 'BODY_READ_ERROR', message: 'Failed to read request body.' });
    });
  });
}

function stripByokKeys(obj, depth = 0) {
  if (depth > 10 || obj === null || obj === undefined || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map((item) => stripByokKeys(item, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (FORBIDDEN_BYOK_BODY_KEYS.has(k) || FORBIDDEN_BYOK_BODY_KEYS.has(k.toLowerCase())) continue;
    out[k] = stripByokKeys(v, depth + 1);
  }
  return out;
}

function parseFiniteNumber(raw, fallback = null) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function computeArenaPowerPayload({ session, runStatus, scoreNorm, accuracyOverride, durationMs }) {
  const maxSteps = Math.max(1, Number(session?.max_steps || 180));
  const totalSteps = Math.max(0, Number(session?.total_steps || 0));
  const ceiling = Math.max(1, Number(session?.ceiling_credits || 1));
  const settled = Math.max(0, Number(session?.settled_credits || 0));
  const strikes = Math.max(0, Number(runStatus?.strikes || 0));
  const hbCount = Math.max(0, Number(runStatus?.heartbeat_count || 0));

  const effScoreNorm = scoreNorm !== null && scoreNorm !== undefined
    ? clamp(Number(scoreNorm), 0, 1)
    : (runStatus?.last_score_norm !== undefined ? clamp(Number(runStatus.last_score_norm), 0, 1) : 0.68);
  const accuracy = accuracyOverride !== null && accuracyOverride !== undefined
    ? clamp(Math.round(Number(accuracyOverride)), 0, 100)
    : Math.round(effScoreNorm * 100);

  const progressRatio = clamp(totalSteps / Math.min(maxSteps, 60), 0.15, 1);
  const speedBase = durationMs && durationMs > 0
    ? clamp(Math.round(100 - Math.min(60, durationMs / 6000)), 35, 98)
    : Math.round(62 + progressRatio * 28);
  const efficiency = session?.provider_mode === 'byok'
    ? 96
    : clamp(Math.round((1 - (settled / ceiling) * 0.45) * 100), 30, 99);
  const resilience = clamp(Math.round(70 + effScoreNorm * 22 - strikes * 12), 20, 99);
  const consistency = clamp(Math.round(68 + Math.min(hbCount, 6) * 4 - strikes * 15), 20, 98);
  const antiCheat = clamp(Math.round(100 - strikes * 25), 0, 100);

  const axes = [
    { key: 'accuracy', label: '准确度', value: accuracy },
    { key: 'speed', label: '节奏速度', value: speedBase },
    { key: 'efficiency', label: '成本效率', value: efficiency },
    { key: 'resilience', label: '抗压韧性', value: resilience },
    { key: 'consistency', label: '稳定发挥', value: consistency },
    { key: 'integrity', label: '公平校验', value: antiCheat },
  ];
  const overall = Math.round(axes.reduce((sum, a) => sum + a.value, 0) / axes.length);

  return {
    schema: 'motionarena.arena_power.v1',
    overall_score: overall,
    axes,
    server_cpu_cost_usd: 0,
    client_rendered: true,
    computed_at: new Date().toISOString(),
  };
}

function parseUrlSafe(req, urlArg) {
  if (urlArg instanceof URL) return urlArg;
  const raw = typeof urlArg === 'string' && urlArg ? urlArg : (req?.url || '/');
  try {
    return new URL(raw, 'http://127.0.0.1');
  } catch {
    return new URL('/', 'http://127.0.0.1');
  }
}

export function createV3Routes(ctx = {}) {
  const startedAtMs = Date.now();
  const extraOrigins = ctx.allowedOrigins ? new Set(ctx.allowedOrigins) : null;
  const l0Only = Boolean(ctx.l0Only);
  const autoProvisionWallet = Boolean(ctx.autoProvisionWallet);
  const adminToken = typeof ctx.adminToken === 'string' && ctx.adminToken.trim()
    ? ctx.adminToken.trim()
    : null;

  const catalog = ctx.catalog || createCatalogRegistry(ctx.catalogOptions || {});
  const tierSIds = catalog.listGames({ tier: 'tier_s' }).map((g) => g.game_id);

  const ownsLedger = !ctx.ledger;
  const ledger = ctx.ledger || createEpochLedger({
    storage: ctx.storage === 'json' ? 'json' : 'sqlite',
    dbPath: ctx.dbPath ?? ':memory:',
    jsonPath: ctx.jsonPath,
    schemaPath: ctx.schemaPath,
    defaultLeaseTtlMs: ctx.defaultLeaseTtlMs ?? DEFAULT_LEASE_TTL_MS,
    starterCredits: ctx.starterCredits ?? 100,
  });

  const ghostEngine = ctx.ghostEngine || createSealedGhostEngine({
    serverSecret: ctx.serverSecret,
    sealedPoolSize: ctx.sealedPoolSize,
    sealedTtlMs: ctx.sealedTtlMs,
    maxWorkers: ctx.maxWorkers,
    maxQueueSize: ctx.maxQueueSize,
    l1DailyCapUsd: ctx.l1DailyCapUsd,
    l1PerMinCapUsd: ctx.l1PerMinCapUsd,
    catalogGames: tierSIds,
  });

  function resolveCatalogGame(gameId, res, corsHeaders) {
    const cleanId = String(gameId || '').trim();
    if (!cleanId) {
      sendError(
        res,
        400,
        'MISSING_GAME_ID',
        'A game identifier is required.',
        [
          'Pass game=<game_id> (query) or game_id in the JSON body.',
          'Call GET /api/v3/pve/catalog to list all available game IDs.',
        ],
        corsHeaders
      );
      return null;
    }
    if (catalog.isQuarantined(cleanId)) {
      sendError(
        res,
        404,
        'GAME_QUARANTINED',
        `Game '${cleanId}' is quarantined (Tier-D) and excluded from playable PvE.`,
        [
          'Choose one of the 26 verified Tier-S games from GET /api/v3/pve/catalog?tier=tier_s.',
          'Try waky-musket-brawl or pve_gomoku for instant L0 play.',
        ],
        corsHeaders,
        { game_id: cleanId, quarantined: true }
      );
      return null;
    }
    const game = catalog.getGame(cleanId);
    if (!game) {
      sendError(
        res,
        404,
        'GAME_NOT_FOUND',
        `Game '${cleanId}' was not found in the v3 catalog.`,
        [
          'Call GET /api/v3/pve/catalog to inspect valid game IDs.',
          'Check spelling or switch to a featured Tier-S game such as waky-musket-brawl.',
        ],
        corsHeaders,
        { game_id: cleanId }
      );
      return null;
    }
    return game;
  }

  async function handler(req, res, urlArg) {
    const url = parseUrlSafe(req, urlArg);
    const pathname = url.pathname || '/';

    if (pathname !== ROUTE_PREFIX && !pathname.startsWith(`${ROUTE_PREFIX}/`)) {
      return false;
    }

    const corsHeaders = buildCorsHeaders(req, extraOrigins);
    const method = String(req.method || 'GET').toUpperCase();

    if (method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return true;
    }

    const subPath = pathname.slice(ROUTE_PREFIX.length) || '/';

    try {
      // -----------------------------------------------------------------------
      // GET /api/v3/pve/health
      // -----------------------------------------------------------------------
      if (subPath === '/health') {
        if (method !== 'GET') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for /health.', ['Send GET /api/v3/pve/health.'], corsHeaders);
          return true;
        }
        sendJson(
          res,
          200,
          {
            ok: true,
            service: 'motionarena-v3-pve',
            schema: 'motionarena.pve_v3_health.v1',
            storage: ledger.storage || 'sqlite',
            l0_only: l0Only,
            uptime_ms: Date.now() - startedAtMs,
            constants: {
              lease_ttl_ms: DEFAULT_LEASE_TTL_MS,
              epoch_step_min: EPOCH_STEP_MIN,
              epoch_step_max: EPOCH_STEP_MAX,
              heartbeat_interval_ms: HEARTBEAT_INTERVAL_MS,
              max_drift_ms: MAX_DRIFT_MS,
              l1_daily_cap_usd: L1_DAILY_CAP_USD,
              l1_per_min_cap_usd: L1_PER_MIN_CAP_USD,
            },
            catalog: catalog.getSummary(),
            l0_metering: ghostEngine.getMetering(),
            sealed_pool: ghostEngine.getPoolStatus(),
            verifier: ghostEngine.getVerifierStats(),
          },
          corsHeaders
        );
        return true;
      }

      // -----------------------------------------------------------------------
      // GET /api/v3/pve/catalog
      // -----------------------------------------------------------------------
      if (subPath === '/catalog') {
        if (method !== 'GET') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for /catalog.', ['Send GET /api/v3/pve/catalog.'], corsHeaders);
          return true;
        }
        const games = catalog.listGames({
          tier: url.searchParams.get('tier'),
          source: url.searchParams.get('source'),
          pve_mode: url.searchParams.get('pve_mode'),
          paid_only: url.searchParams.get('paid_only'),
          q: url.searchParams.get('q'),
        });
        const fullSummary = catalog.getSummary();
        sendJson(
          res,
          200,
          {
            ok: true,
            schema: catalog.schema,
            count: games.length,
            summary: {
              ...fullSummary,
              filtered_count: games.length,
              paid_ocr_count: 0,
              quarantined_excluded: catalog.getQuarantined(),
            },
            tier_s_count: fullSummary.tier_s_count,
            tier_b_count: fullSummary.tier_b_count,
            paid_ocr_count: 0,
            quarantined_excluded: catalog.getQuarantined(),
            games,
          },
          corsHeaders
        );
        return true;
      }

      // -----------------------------------------------------------------------
      // GET /api/v3/pve/deeplink
      // -----------------------------------------------------------------------
      if (subPath === '/deeplink') {
        if (method !== 'GET') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for /deeplink.', ['Send GET /api/v3/pve/deeplink?game=...'], corsHeaders);
          return true;
        }
        const gameId = url.searchParams.get('game') || url.searchParams.get('game_id');
        const game = resolveCatalogGame(gameId, res, corsHeaders);
        if (!game) return true;

        const seed = url.searchParams.get('seed') || '20261226';
        const ghostId = url.searchParams.get('ghost') || 'qwen4_max_anchor';
        const requestedTick = Math.max(0, Math.floor(parseFiniteNumber(url.searchParams.get('tick'), 0)));
        const windowFrom = Math.max(0, requestedTick - 24);
        const windowTo = requestedTick + 120;

        const trial = ghostEngine.startL0Trial({
          gameId: game.game_id,
          seed,
          ghostId,
          fromTick: windowFrom,
          toTick: windowTo,
          maxFrames: 180,
        });
        if (!trial.ok) {
          sendError(
            res,
            trial.status || 404,
            trial.code || 'DEEPLINK_FAILED',
            trial.message || 'Unable to bootstrap L0 deeplink stream.',
            trial.solutions,
            corsHeaders
          );
          return true;
        }

        const frames = Array.isArray(trial.frames) ? trial.frames : [];
        let cursorIndex = 0;
        let minDist = Number.POSITIVE_INFINITY;
        for (let i = 0; i < frames.length; i += 1) {
          const dist = Math.abs(Number(frames[i].tick) - requestedTick);
          if (dist < minDist) {
            minDist = dist;
            cursorIndex = i;
          }
        }
        const cursorFrame = frames.length > 0 ? frames[cursorIndex] : null;
        const encGame = encodeURIComponent(game.game_id);
        const encSeed = encodeURIComponent(String(seed));
        const encGhost = encodeURIComponent(String(ghostId));

        sendJson(
          res,
          200,
          {
            ok: true,
            schema: 'motionarena.pve_deeplink.v3',
            game,
            funnel_tier: 'l0',
            trial_id: trial.trial_id,
            seed: String(seed),
            ghost_id: trial.ghost_id,
            model_id: trial.model_id,
            live_llm_calls: 0,
            live_llm_tokens: 0,
            live_llm_cost_usd: 0,
            cursor: {
              requested_tick: requestedTick,
              frame_index: cursorIndex,
              frame: cursorFrame,
              window_from_tick: windowFrom,
              window_to_tick: windowTo,
            },
            returned_frames: frames.length,
            total_frames: trial.total_frames,
            frames,
            conversion_links: {
              l0: `/api/v3/pve/deeplink?game=${encGame}&seed=${encSeed}&ghost=${encGhost}&tick=${requestedTick}`,
              l1: `/api/v3/pve/session/start?funnel_tier=l1&game=${encGame}&seed=${encSeed}`,
              l2: game.paid_pve_allowed
                ? `/api/v3/pve/session/start?funnel_tier=l2&game=${encGame}`
                : null,
              l3_byok: `/api/v3/pve/session/start?funnel_tier=l3_byok&game=${encGame}`,
            },
            metering: trial.metering,
          },
          corsHeaders
        );
        return true;
      }

      // -----------------------------------------------------------------------
      // POST /api/v3/pve/trial/l0
      // -----------------------------------------------------------------------
      if (subPath === '/trial/l0') {
        if (method !== 'POST') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for /trial/l0.', ['Send POST /api/v3/pve/trial/l0 with JSON { game_id }.'], corsHeaders);
          return true;
        }
        const parsed = await readJsonBody(req);
        if (!parsed.ok) {
          sendError(res, parsed.status, parsed.code, parsed.message, ['Send a valid JSON object under 1 MiB.'], corsHeaders);
          return true;
        }
        const body = stripByokKeys(parsed.body);
        const game = resolveCatalogGame(body.game_id ?? body.gameId ?? body.game, res, corsHeaders);
        if (!game) return true;

        const trial = ghostEngine.startL0Trial({
          gameId: game.game_id,
          seed: body.seed ?? '20261226',
          ghostId: body.ghost_id ?? body.ghostId ?? body.ghost ?? 'qwen4_max_anchor',
          fromTick: parseFiniteNumber(body.from_tick ?? body.fromTick, 0),
          toTick: parseFiniteNumber(body.to_tick ?? body.toTick, null),
          maxFrames: parseFiniteNumber(body.max_frames ?? body.maxFrames, 600),
        });
        if (!trial.ok) {
          sendError(res, trial.status || 400, trial.code || 'L0_TRIAL_FAILED', trial.message || 'L0 trial failed.', trial.solutions, corsHeaders);
          return true;
        }
        sendJson(
          res,
          200,
          {
            ...trial,
            game,
            live_llm_calls: 0,
            live_llm_tokens: 0,
            live_llm_cost_usd: 0,
          },
          corsHeaders
        );
        return true;
      }

      // -----------------------------------------------------------------------
      // GET /api/v3/pve/ghost/stream
      // -----------------------------------------------------------------------
      if (subPath === '/ghost/stream') {
        if (method !== 'GET') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for /ghost/stream.', ['Send GET /api/v3/pve/ghost/stream?game=...'], corsHeaders);
          return true;
        }
        const gameId = url.searchParams.get('game') || url.searchParams.get('game_id');
        const game = resolveCatalogGame(gameId, res, corsHeaders);
        if (!game) return true;

        const stream = ghostEngine.getGhostStream({
          gameId: game.game_id,
          seed: url.searchParams.get('seed') || '20261226',
          ghostId: url.searchParams.get('ghost') || url.searchParams.get('ghost_id') || 'qwen4_max_anchor',
          fromTick: parseFiniteNumber(url.searchParams.get('from_tick'), 0),
          toTick: parseFiniteNumber(url.searchParams.get('to_tick'), null),
          maxFrames: parseFiniteNumber(url.searchParams.get('max_frames'), 600),
        });
        if (!stream.ok) {
          sendError(res, stream.status || 404, stream.code || 'GHOST_STREAM_ERROR', stream.message || 'Ghost stream unavailable.', stream.solutions, corsHeaders);
          return true;
        }
        sendJson(
          res,
          200,
          {
            ...stream,
            scalar_only: true,
            hidden_state_exposed: false,
          },
          corsHeaders
        );
        return true;
      }

      // -----------------------------------------------------------------------
      // POST /api/v3/pve/session/start
      // -----------------------------------------------------------------------
      if (subPath === '/session/start') {
        if (method !== 'POST') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for /session/start.', ['Send POST /api/v3/pve/session/start.'], corsHeaders);
          return true;
        }
        const parsed = await readJsonBody(req);
        if (!parsed.ok) {
          sendError(res, parsed.status, parsed.code, parsed.message, ['Send a valid JSON object under 1 MiB.'], corsHeaders);
          return true;
        }
        // Zero-knowledge BYOK: never read, persist, log, or forward X-User-API-Key or body key fields.
        const body = stripByokKeys(parsed.body);
        const funnelTier = String(body.funnel_tier ?? body.funnelTier ?? 'l0').trim().toLowerCase();
        if (!['l0', 'l1', 'l2', 'l3_byok'].includes(funnelTier)) {
          sendError(
            res,
            400,
            'INVALID_FUNNEL_TIER',
            `Unsupported funnel_tier '${scrubText(funnelTier)}'.`,
            ['Use one of: "l0", "l1", "l2", or "l3_byok".'],
            corsHeaders
          );
          return true;
        }

        const game = resolveCatalogGame(body.game_id ?? body.gameId ?? body.game, res, corsHeaders);
        if (!game) return true;

        const nowMs = parseFiniteNumber(body.now_ms ?? body.nowMs, Date.now());
        const matchId = String(body.match_id ?? body.matchId ?? `mch_${crypto.randomBytes(6).toString('hex')}`).trim();
        const modelId = normalizeModelId(body.model_id ?? body.modelId, 'Qwen4-Max', { allowCustom: funnelTier === 'l3_byok' });
        const startWallMs = parseFiniteNumber(body.start_wall_ms ?? body.startWallMs, nowMs);
        const startVirtualMs = parseFiniteNumber(body.start_virtual_ms ?? body.startVirtualMs, 0);

        if (funnelTier === 'l0') {
          const trial = ghostEngine.startL0Trial({
            gameId: game.game_id,
            seed: body.seed ?? '20261226',
            ghostId: body.ghost_id ?? body.ghostId ?? 'qwen4_max_anchor',
            fromTick: 0,
            toTick: 120,
            maxFrames: 120,
          });
          ghostEngine.registerRun({ matchId, gameId: game.game_id, startWallMs, startVirtualMs });
          sendJson(
            res,
            200,
            {
              ok: true,
              funnel_tier: 'l0',
              match_id: matchId,
              game,
              model_id: trial.model_id || modelId,
              cost_credits: 0,
              live_llm_calls: 0,
              live_llm_tokens: 0,
              live_llm_cost_usd: 0,
              byok_key_persisted: false,
              trial,
            },
            corsHeaders
          );
          return true;
        }

        if (funnelTier === 'l1') {
          const estCostUsd = Math.max(0, parseFiniteNumber(body.est_cost_usd ?? body.estCostUsd, 0.01));
          const gate = ghostEngine.checkL1Budget(estCostUsd);
          if (!gate.allowed) {
            // Graceful zero-429 fallback recommendation to L0 or L3 BYOK.
            sendJson(
              res,
              200,
              {
                ok: false,
                code: gate.code || 'L1_BUDGET_CAPPED',
                funnel_tier: 'l1',
                fallback_recommended: true,
                fallback_tier: gate.fallback_tier || 'l0',
                budget: gate,
                game,
                solutions: gate.solutions || [
                  'Switch immediately to unlimited L0 public-seed ghost mode ($0 LLM cost).',
                  'Use Track 2 L3 BYOK with your own API key (zero platform fee).',
                  'Upgrade to L2 credit-backed sealed-seed play.',
                ],
              },
              corsHeaders
            );
            return true;
          }
          if (body.record_spend === true && estCostUsd > 0) {
            ghostEngine.recordL1Spend(estCostUsd, nowMs);
          }
          ghostEngine.registerRun({ matchId, gameId: game.game_id, startWallMs, startVirtualMs });
          sendJson(
            res,
            200,
            {
              ok: true,
              funnel_tier: 'l1',
              match_id: matchId,
              game,
              model_id: modelId,
              cost_credits: 0,
              budget: ghostEngine.getL1BudgetState(nowMs),
              byok_key_persisted: false,
              caps: { daily_usd: L1_DAILY_CAP_USD, per_min_usd: L1_PER_MIN_CAP_USD },
            },
            corsHeaders
          );
          return true;
        }

        if (funnelTier === 'l3_byok') {
          const userId = String(body.user_id ?? body.userId ?? '').trim();
          let ledgerSession = null;
          let wallet = null;
          if (userId) {
            if (body.ensure_starter === true || autoProvisionWallet) {
              ledger.ensureUserWallet({
                userId,
                username: body.username,
                displayName: body.display_name ?? body.displayName,
                starterCredits: body.starter_credits ?? body.starterCredits,
                planTier: body.plan_tier ?? body.planTier,
              });
            }
            const existingWallet = ledger.getWallet(userId);
            if (existingWallet) {
              const hold = ledger.holdCeiling({
                userId,
                matchId,
                gameId: game.game_id,
                modelId,
                ceilingCredits: 0,
                maxSteps: parseFiniteNumber(body.max_steps ?? body.maxSteps, game.max_decision_steps || 180),
                epochSteps: parseFiniteNumber(body.epoch_steps ?? body.epochSteps, 12),
                ttlMs: parseFiniteNumber(body.ttl_ms ?? body.ttlMs, DEFAULT_LEASE_TTL_MS),
                providerMode: 'byok',
                nowMs,
              });
              if (hold.ok) {
                ledgerSession = hold.session;
                wallet = hold.wallet;
              }
            }
          }
          ghostEngine.registerRun({ matchId, gameId: game.game_id, startWallMs, startVirtualMs });
          sendJson(
            res,
            200,
            {
              ok: true,
              funnel_tier: 'l3_byok',
              track: 'community_byok',
              verified_official: false,
              match_id: matchId,
              game,
              model_id: modelId,
              cost_credits: 0,
              byok_key_persisted: false,
              session: ledgerSession,
              wallet,
            },
            corsHeaders
          );
          return true;
        }

        // L2 — paid credit-backed sealed-seed session
        if (l0Only) {
          sendError(
            res,
            403,
            'L0_ONLY_MODE',
            'This node is configured in L0-only public trial mode; paid L2 sessions are disabled.',
            [
              'Launch an unlimited L0 public-seed ghost trial ($0 LLM cost).',
              'Bring your own key with funnel_tier: "l3_byok".',
            ],
            corsHeaders
          );
          return true;
        }

        // IRON RULE: OCR-free gate for paid L2 PvE
        if (
          !game.paid_pve_allowed ||
          game.ocr_used ||
          game.score_mode === 'ocr' ||
          game.score_mode === 'blind_entertainment'
        ) {
          sendError(
            res,
            403,
            'PAID_PVE_NOT_ALLOWED',
            `Game '${game.game_id}' is not eligible for paid L2 PvE (score_mode: ${game.score_mode}).`,
            [
              'Play this title for free under funnel_tier: "l0" (public-seed ghost trial).',
              'Switch to a Tier-S deterministic game (e.g., waky-musket-brawl, p80-04-pvz, pve_gomoku) for paid L2 play.',
            ],
            corsHeaders,
            { game_id: game.game_id, tier: game.tier, score_mode: game.score_mode, ocr_used: Boolean(game.ocr_used) }
          );
          return true;
        }

        const userId = String(body.user_id ?? body.userId ?? '').trim();
        if (!userId) {
          sendError(
            res,
            400,
            'USER_ID_REQUIRED',
            'user_id is required to start an L2 paid sealed-seed session.',
            [
              'Provide user_id in the request body (with an initialized wallet or ensure_starter: true).',
              'Use funnel_tier: "l0" or "l3_byok" for anonymous zero-credit play.',
            ],
            corsHeaders
          );
          return true;
        }

        if (body.ensure_starter === true || autoProvisionWallet) {
          ledger.ensureUserWallet({
            userId,
            username: body.username,
            displayName: body.display_name ?? body.displayName,
            starterCredits: body.starter_credits ?? body.starterCredits,
            planTier: body.plan_tier ?? body.planTier,
          });
        }

        const ceilingCredits = Math.floor(parseFiniteNumber(body.ceiling_credits ?? body.ceilingCredits, 20));
        const maxSteps = Math.floor(parseFiniteNumber(body.max_steps ?? body.maxSteps, game.max_decision_steps || 180));
        const epochSteps = Math.floor(parseFiniteNumber(body.epoch_steps ?? body.epochSteps, 12));
        const ttlMs = Math.floor(parseFiniteNumber(body.ttl_ms ?? body.ttlMs, DEFAULT_LEASE_TTL_MS));

        const hold = ledger.holdCeiling({
          userId,
          matchId,
          gameId: game.game_id,
          modelId,
          ceilingCredits,
          maxSteps,
          epochSteps,
          ttlMs,
          providerMode: 'official',
          nowMs,
        });
        if (!hold.ok) {
          sendError(
            res,
            hold.status || 400,
            hold.code || 'HOLD_FAILED',
            hold.message || 'Failed to place session ceiling hold.',
            hold.solutions,
            corsHeaders,
            {
              ...(hold.required_credits !== undefined ? { required_credits: hold.required_credits } : {}),
              ...(hold.available_credits !== undefined ? { available_credits: hold.available_credits } : {}),
              ...(hold.shortfall_credits !== undefined ? { shortfall_credits: hold.shortfall_credits } : {}),
            }
          );
          return true;
        }

        let sealedSeed = null;
        if (!hold.idempotent_replay) {
          const issued = ghostEngine.issueSealedSeed({
            matchId,
            userId,
            gameId: game.game_id,
            ruleSemver: body.rule_semver ?? body.ruleSemver,
            nonce: body.nonce,
            ttlMs: parseFiniteNumber(body.sealed_ttl_ms ?? body.sealedTtlMs, 300_000),
            nowMs,
          });
          if (!issued.ok) {
            // Rollback hold immediately so zero orphan holds are ever left behind.
            ledger.handleFault({ matchId, faultCode: 'sealed_seed_issue_failed', retryable: true, nowMs });
            sendError(
              res,
              issued.status || 500,
              issued.error || issued.code || 'SEALED_SEED_FAILED',
              issued.message || 'Failed to issue sealed seed; ceiling hold rolled back.',
              issued.solutions,
              corsHeaders
            );
            return true;
          }
          sealedSeed = issued;
          ghostEngine.registerRun({ matchId, gameId: game.game_id, startWallMs, startVirtualMs });
        }

        sendJson(
          res,
          200,
          {
            ok: true,
            funnel_tier: 'l2',
            match_id: matchId,
            fencing_epoch: hold.fencing_epoch ?? hold.session?.fencing_epoch ?? 1,
            idempotent_replay: Boolean(hold.idempotent_replay),
            game,
            model_id: modelId,
            byok_key_persisted: false,
            session: hold.session,
            hold_entry: hold.hold_entry,
            wallet: hold.wallet,
            sealed_seed: sealedSeed,
          },
          corsHeaders
        );
        return true;
      }

      // -----------------------------------------------------------------------
      // POST /api/v3/pve/session/:id/in-flight(/reconcile)?
      // -----------------------------------------------------------------------
      const inFlightMatch = /^\/session\/([^/]+)\/in-flight(?:\/(reconcile))?$/.exec(subPath);
      if (inFlightMatch) {
        const decoded = safeDecodeSegment(inFlightMatch[1]);
        if (!decoded.ok || !decoded.value) {
          sendError(res, 400, 'INVALID_SESSION_ID', 'Malformed session ID.', ['Pass a URL-encoded valid match ID.'], corsHeaders);
          return true;
        }
        const matchId = decoded.value;
        const isReconcile = inFlightMatch[2] === 'reconcile';
        if (method !== 'POST') {
          sendError(
            res,
            405,
            'METHOD_NOT_ALLOWED',
            `Use POST for /session/:id/in-flight${isReconcile ? '/reconcile' : ''}.`,
            [`Send POST /api/v3/pve/session/${encodeURIComponent(matchId)}/in-flight${isReconcile ? '/reconcile' : ''}.`],
            corsHeaders
          );
          return true;
        }
        const parsed = await readJsonBody(req);
        if (!parsed.ok) {
          sendError(res, parsed.status, parsed.code, parsed.message, ['Send a valid JSON object under 1 MiB.'], corsHeaders);
          return true;
        }
        const body = stripByokKeys(parsed.body);
        const nowMs = parseFiniteNumber(body.now_ms ?? body.nowMs, Date.now());
        const result = isReconcile
          ? ledger.reconcileInFlight({
              matchId,
              requestId: body.request_id ?? body.requestId,
              actualCredits: body.actual_credits ?? body.actualCredits,
              status: body.status ?? 'settled',
              nowMs,
            })
          : ledger.registerInFlight({
              matchId,
              requestId: body.request_id ?? body.requestId,
              reservedCredits: body.reserved_credits ?? body.reservedCredits ?? 0,
              fencingEpoch: body.fencing_epoch ?? body.fencingEpoch,
              meta: (body.meta ?? body.metadata) && typeof (body.meta ?? body.metadata) === 'object'
                ? stripByokKeys(body.meta ?? body.metadata)
                : {},
              nowMs,
            });
        if (!result.ok) {
          sendError(res, result.status || 400, result.error || result.code || 'IN_FLIGHT_FAILED', result.message, result.solutions, corsHeaders, {
            ...(result.current_fencing_epoch !== undefined ? { current_fencing_epoch: result.current_fencing_epoch } : {}),
            ...(result.provided_fencing_epoch !== undefined ? { provided_fencing_epoch: result.provided_fencing_epoch } : {}),
          });
          return true;
        }
        sendJson(res, 200, result, corsHeaders);
        return true;
      }

      // -----------------------------------------------------------------------
      // POST /api/v3/pve/session/:id/(epoch|heartbeat|settle|fault)
      // -----------------------------------------------------------------------
      const sessionMatch = /^\/session\/([^/]+)\/(epoch|heartbeat|settle|fault)$/.exec(subPath);
      if (sessionMatch) {
        const decoded = safeDecodeSegment(sessionMatch[1]);
        if (!decoded.ok || !decoded.value) {
          sendError(res, 400, 'INVALID_SESSION_ID', 'Malformed session ID.', ['Pass a URL-encoded valid match ID.'], corsHeaders);
          return true;
        }
        const matchId = decoded.value;
        const action = sessionMatch[2];
        if (method !== 'POST') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', `Use POST for /session/:id/${action}.`, [`Send POST /api/v3/pve/session/${encodeURIComponent(matchId)}/${action}.`], corsHeaders);
          return true;
        }
        const parsed = await readJsonBody(req);
        if (!parsed.ok) {
          sendError(res, parsed.status, parsed.code, parsed.message, ['Send a valid JSON object under 1 MiB.'], corsHeaders);
          return true;
        }
        const body = stripByokKeys(parsed.body);
        const nowMs = parseFiniteNumber(body.now_ms ?? body.nowMs, Date.now());

        if (action === 'epoch') {
          const rawMeta = body.meta !== undefined ? body.meta : body.metadata;
          const result = ledger.commitEpoch({
            matchId,
            epochSeq: body.epoch_seq ?? body.epochSeq,
            stepCount: body.step_count ?? body.stepCount ?? 0,
            creditsToSettle: body.credits_to_settle ?? body.creditsToSettle ?? 0,
            durationMs: body.duration_ms ?? body.durationMs ?? 0,
            ttlMs: body.ttl_ms ?? body.ttlMs,
            fencingEpoch: body.fencing_epoch ?? body.fencingEpoch,
            reason: body.reason,
            meta: rawMeta && typeof rawMeta === 'object' ? stripByokKeys(rawMeta) : {},
            nowMs,
          });
          if (!result.ok) {
            sendError(
              res,
              result.status || 400,
              result.error || result.code || 'EPOCH_FAILED',
              result.message || 'Epoch commit failed.',
              result.solutions,
              corsHeaders,
              {
                ...(result.last_epoch_seq !== undefined ? { last_epoch_seq: result.last_epoch_seq } : {}),
                ...(result.epoch_seq !== undefined ? { epoch_seq: result.epoch_seq } : {}),
                ...(result.expected_payload_digest ? { expected_payload_digest: result.expected_payload_digest } : {}),
                ...(result.received_payload_digest ? { received_payload_digest: result.received_payload_digest } : {}),
                ...(result.current_fencing_epoch !== undefined ? { current_fencing_epoch: result.current_fencing_epoch } : {}),
                ...(result.provided_fencing_epoch !== undefined ? { provided_fencing_epoch: result.provided_fencing_epoch } : {}),
              }
            );
            return true;
          }
          sendJson(res, 200, result, corsHeaders);
          return true;
        }

        if (action === 'heartbeat') {
          const hb = ghostEngine.recordHeartbeat({
            matchId,
            tWallMs: parseFiniteNumber(body.t_wall_ms ?? body.tWallMs, nowMs),
            tVirtualMs: parseFiniteNumber(body.t_virtual_ms ?? body.tVirtualMs, NaN),
            tick: parseFiniteNumber(body.tick, NaN),
            scoreNorm: body.score_norm ?? body.scoreNorm,
            progressPct: body.progress_pct ?? body.progressPct,
          });
          if (hb.status === 404) {
            sendError(res, 404, hb.code || 'RUN_NOT_REGISTERED', hb.message || 'Match run not registered.', hb.solutions, corsHeaders);
            return true;
          }
          let leaseRenewed = false;
          let leaseExpiresAt = null;
          if (hb.ok && body.renew_lease !== false) {
            const existing = ledger.getSession(matchId);
            if (existing && existing.status === 'active') {
              const renewed = ledger.renewLease({
                matchId,
                ttlMs: parseFiniteNumber(body.ttl_ms ?? body.ttlMs, DEFAULT_LEASE_TTL_MS),
                fencingEpoch: body.fencing_epoch ?? body.fencingEpoch,
                nowMs,
              });
              if (renewed.ok) {
                leaseRenewed = true;
                leaseExpiresAt = renewed.lease_expires_at;
              }
            }
          }
          sendJson(
            res,
            200,
            {
              ...hb,
              lease_renewed: leaseRenewed,
              ...(leaseExpiresAt !== null ? { lease_expires_at: leaseExpiresAt } : {}),
              ...(hb.flagged
                ? {
                    solutions: [
                      'Restore normal 1x wall/virtual clock pacing (|Δt_wall - Δt_virtual| <= 1500ms).',
                      'Ensure tick and t_virtual_ms strictly advance monotonically.',
                      'Reset and restart the match if tab suspension caused extreme drift.',
                    ],
                  }
                : {}),
            },
            corsHeaders
          );
          return true;
        }

        if (action === 'settle') {
          const seedId = body.seed_id ?? body.seedId;
          const hmacToken = body.hmac_token ?? body.hmacToken;
          const serverSig = body.server_sig ?? body.serverSig;
          const ruleSemver = body.rule_semver ?? body.ruleSemver;
          const nonce = body.nonce;
          const inputSequence = body.input_sequence ?? body.inputSequence;
          const scoreNormRaw = body.score_norm ?? body.scoreNorm;
          const fencingEpoch = body.fencing_epoch ?? body.fencingEpoch;
          const hasSeedProof =
            seedId !== undefined ||
            hmacToken !== undefined ||
            serverSig !== undefined ||
            nonce !== undefined ||
            inputSequence !== undefined;
          const isL2Sealed = ghostEngine.hasSealedSeed(matchId) || hasSeedProof;

          const existingSession = ledger.getSession(matchId);
          const proofUserId = String(body.user_id ?? body.userId ?? existingSession?.user_id ?? '').trim();
          const finalConsumed = body.final_consumed_credits ?? body.finalConsumedCredits ?? null;

          if (isL2Sealed) {
            if (!existingSession) {
              sendError(
                res,
                404,
                'SESSION_NOT_FOUND',
                `Session ${matchId} not found.`,
                ['Verify matchId exists before settling.'],
                corsHeaders,
                { ranked_payout_eligible: false, rejection_reason: 'SESSION_NOT_FOUND' }
              );
              return true;
            }
            if (fencingEpoch !== undefined && fencingEpoch !== null) {
              const feNum = Number(fencingEpoch);
              if (!Number.isSafeInteger(feNum) || feNum < 1) {
                sendError(
                  res,
                  400,
                  'VALIDATION_ERROR',
                  'fencing_epoch must be a positive integer.',
                  ['Provide the current positive integer fencing_epoch.'],
                  corsHeaders,
                  { ranked_payout_eligible: false, rejection_reason: 'VALIDATION_ERROR' }
                );
                return true;
              }
              if (feNum !== Number(existingSession.fencing_epoch ?? 1)) {
                sendError(
                  res,
                  409,
                  'STALE_FENCING_EPOCH',
                  `Stale fencing_epoch (${feNum}); current is ${Number(existingSession.fencing_epoch ?? 1)}.`,
                  ['Abort stale settlement writeback; lease has been revoked.'],
                  corsHeaders,
                  {
                    ranked_payout_eligible: false,
                    rejection_reason: 'STALE_FENCING_EPOCH',
                    provided_fencing_epoch: feNum,
                    current_fencing_epoch: Number(existingSession.fencing_epoch ?? 1),
                  }
                );
                return true;
              }
            }
            if (Number(existingSession.pending_in_flight ?? 0) > 0) {
              sendError(
                res,
                409,
                'IN_FLIGHT_PENDING_RECONCILE',
                `Cannot settle session ${matchId} while ${existingSession.pending_in_flight} in-flight request(s) remain unreconciled.`,
                ['Reconcile all persisted in-flight requests before settling.'],
                corsHeaders,
                {
                  ranked_payout_eligible: false,
                  rejection_reason: 'IN_FLIGHT_PENDING_RECONCILE',
                  pending_in_flight: existingSession.pending_in_flight,
                }
              );
              return true;
            }
            if (finalConsumed !== null && (existingSession.status === 'active' || existingSession.status === 'revoked_pending_reconcile')) {
              const fc = Number(finalConsumed);
              if (!Number.isInteger(fc) || fc < 0 || fc > Number(existingSession.ceiling_credits) || fc < Number(existingSession.settled_credits)) {
                sendError(
                  res,
                  409,
                  'INVALID_FINAL_CONSUMED_CREDITS',
                  'final_consumed_credits must be an integer within [settled_credits, ceiling_credits].',
                  ['Pass null to settle committed epochs and refund the remainder, or provide a valid credit total within bounds.'],
                  corsHeaders,
                  { ranked_payout_eligible: false, rejection_reason: 'INVALID_FINAL_CONSUMED_CREDITS' }
                );
                return true;
              }
            }

            // Full L2 anti-cheat & server deterministic replay verification (dry-run before ledger close)
            const l2DryRun = ghostEngine.settleSession({
              matchId,
              userId: proofUserId,
              seedId,
              hmacToken,
              serverSig,
              ruleSemver,
              nonce,
              inputSequence,
              scoreNorm: scoreNormRaw,
              consume: false,
              reveal: false,
              nowMs,
            });
            if (!l2DryRun.ok) {
              sendError(
                res,
                l2DryRun.status || 403,
                l2DryRun.error || l2DryRun.code || 'L2_SETTLE_REJECTED',
                l2DryRun.message || 'L2 ranked settlement verification failed.',
                l2DryRun.solutions,
                corsHeaders,
                {
                  ranked_payout_eligible: false,
                  rejection_reason: l2DryRun.rejection_reason || l2DryRun.error || l2DryRun.code,
                  ...(l2DryRun.strikes !== undefined ? { strikes: l2DryRun.strikes, flags: l2DryRun.flags } : {}),
                  ...(l2DryRun.recomputed_score_norm !== undefined
                    ? {
                        recomputed_score_norm: l2DryRun.recomputed_score_norm,
                        claimed_score_norm: l2DryRun.claimed_score_norm,
                        score_delta: l2DryRun.score_delta,
                        tolerance: l2DryRun.tolerance,
                      }
                    : {}),
                  ...(l2DryRun.details ? { details: l2DryRun.details } : {}),
                }
              );
              return true;
            }

            const settle = ledger.settleMatch({
              matchId,
              finalConsumedCredits: finalConsumed,
              fencingEpoch,
              reason: body.reason || 'completed',
              nowMs,
            });
            if (!settle.ok) {
              sendError(
                res,
                settle.status || 400,
                settle.error || settle.code || 'SETTLE_FAILED',
                settle.message || 'Session settlement failed.',
                settle.solutions,
                corsHeaders,
                {
                  ranked_payout_eligible: false,
                  rejection_reason: settle.error || settle.code || 'SETTLE_FAILED',
                }
              );
              return true;
            }

            const l2Final = ghostEngine.settleSession({
              matchId,
              userId: proofUserId,
              seedId,
              hmacToken,
              serverSig,
              ruleSemver,
              nonce,
              inputSequence,
              scoreNorm: scoreNormRaw,
              consume: true,
              reveal: body.reveal_seed === true || body.revealSeed === true,
              nowMs,
            });
            if (!l2Final.ok) {
              sendError(
                res,
                l2Final.status || 409,
                l2Final.error || l2Final.code || 'SEED_CONSUME_FAILED',
                l2Final.message || 'Failed to finalize sealed seed.',
                l2Final.solutions,
                corsHeaders,
                { ranked_payout_eligible: false, rejection_reason: l2Final.rejection_reason || l2Final.error }
              );
              return true;
            }

            const runStatus = ghostEngine.getRunStatus(matchId);
            const arenaPower = computeArenaPowerPayload({
              session: settle.session,
              runStatus,
              scoreNorm: l2Final.recomputed_score_norm,
              accuracyOverride: parseFiniteNumber(body.accuracy, null),
              durationMs: parseFiniteNumber(body.duration_ms ?? body.durationMs, null),
            });

            sendJson(
              res,
              200,
              {
                ...settle,
                ranked_payout_eligible: true,
                rejection_reason: null,
                replay_verification: {
                  verified: true,
                  rule_semver: l2Final.rule_semver,
                  nonce: l2Final.nonce,
                  strikes: l2Final.strikes,
                  claimed_score_norm: l2Final.claimed_score_norm,
                  recomputed_score_norm: l2Final.recomputed_score_norm,
                  score_delta: l2Final.score_delta,
                  tolerance: l2Final.tolerance,
                  input_count: l2Final.input_count,
                  replay_digest: l2Final.replay_digest,
                },
                arena_power: arenaPower,
                ...(l2Final.sealed_seed_finalization ? { sealed_seed_finalization: l2Final.sealed_seed_finalization } : {}),
              },
              corsHeaders
            );
            return true;
          }

          // Non-sealed ledger session (e.g. L3 BYOK credit-only close)
          const settle = ledger.settleMatch({
            matchId,
            finalConsumedCredits: finalConsumed,
            fencingEpoch,
            reason: body.reason || 'completed',
            nowMs,
          });
          if (!settle.ok) {
            sendError(
              res,
              settle.status || 400,
              settle.error || settle.code || 'SETTLE_FAILED',
              settle.message || 'Session settlement failed.',
              settle.solutions,
              corsHeaders,
              {
                ranked_payout_eligible: false,
                rejection_reason: settle.error || settle.code || 'SETTLE_FAILED',
              }
            );
            return true;
          }

          const runStatus = ghostEngine.getRunStatus(matchId);
          const arenaPower = computeArenaPowerPayload({
            session: settle.session,
            runStatus,
            scoreNorm: parseFiniteNumber(scoreNormRaw, null),
            accuracyOverride: parseFiniteNumber(body.accuracy, null),
            durationMs: parseFiniteNumber(body.duration_ms ?? body.durationMs, null),
          });

          sendJson(
            res,
            200,
            {
              ...settle,
              ranked_payout_eligible: false,
              rejection_reason: 'NON_SEALED_SESSION',
              arena_power: arenaPower,
            },
            corsHeaders
          );
          return true;
        }

        // fault
        const fault = ledger.handleFault({
          matchId,
          fencingEpoch: body.fencing_epoch ?? body.fencingEpoch,
          faultCode: body.fault_code ?? body.faultCode ?? 'upstream_429',
          retryable: Boolean(body.retryable),
          nowMs,
        });
        if (!fault.ok) {
          sendError(res, fault.status || 400, fault.error || fault.code || 'FAULT_ROLLBACK_FAILED', fault.message || 'Fault rollback failed.', fault.solutions, corsHeaders);
          return true;
        }
        sendJson(res, 200, fault, corsHeaders);
        return true;
      }

      // -----------------------------------------------------------------------
      // POST /api/v3/pve/ledger/reap
      // -----------------------------------------------------------------------
      if (subPath === '/ledger/reap') {
        if (method !== 'POST') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for /ledger/reap.', ['Send POST /api/v3/pve/ledger/reap.'], corsHeaders);
          return true;
        }
        if (adminToken) {
          const candidate = extractAdminCandidate(req);
          if (!timingSafeSecretMatch(adminToken, candidate)) {
            sendError(
              res,
              401,
              'ADMIN_AUTH_REQUIRED',
              'Valid admin bearer token is required to invoke the lease reaper.',
              [
                'Supply Authorization: Bearer <adminToken> or X-Admin-Token header.',
                'Leave ctx.adminToken unset in isolated local test harnesses.',
              ],
              corsHeaders
            );
            return true;
          }
        }
        const parsed = await readJsonBody(req);
        if (!parsed.ok) {
          sendError(res, parsed.status, parsed.code, parsed.message, ['Send a valid JSON object or empty body.'], corsHeaders);
          return true;
        }
        const body = stripByokKeys(parsed.body);
        const result = ledger.reapExpiredLeases({
          nowMs: parseFiniteNumber(body.now_ms ?? body.nowMs, Date.now()),
          limit: parseFiniteNumber(body.limit, 200),
        });
        sendJson(res, 200, result, corsHeaders);
        return true;
      }

      // -----------------------------------------------------------------------
      // GET /api/v3/pve/ledger/wallet/:userId
      // -----------------------------------------------------------------------
      const walletMatch = /^\/ledger\/wallet\/([^/]+)$/.exec(subPath);
      if (walletMatch) {
        if (method !== 'GET') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for /ledger/wallet/:userId.', ['Send GET /api/v3/pve/ledger/wallet/<userId>.'], corsHeaders);
          return true;
        }
        const decoded = safeDecodeSegment(walletMatch[1]);
        if (!decoded.ok || !decoded.value) {
          sendError(res, 400, 'INVALID_USER_ID', 'Malformed user ID.', ['Pass a valid URL-encoded userId.'], corsHeaders);
          return true;
        }
        const wallet = ledger.getWallet(decoded.value);
        if (!wallet) {
          sendError(
            res,
            404,
            'WALLET_NOT_FOUND',
            `Wallet for user '${decoded.value}' was not found.`,
            [
              'Start an L2 session with ensure_starter: true to provision a starter wallet.',
              'Use unlimited L0 public-seed ghost mode without needing a wallet.',
            ],
            corsHeaders
          );
          return true;
        }
        sendJson(res, 200, { ok: true, wallet }, corsHeaders);
        return true;
      }

      // -----------------------------------------------------------------------
      // GET /api/v3/pve/ledger/audit/:userId
      // -----------------------------------------------------------------------
      const auditMatch = /^\/ledger\/audit\/([^/]+)$/.exec(subPath);
      if (auditMatch) {
        if (method !== 'GET') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for /ledger/audit/:userId.', ['Send GET /api/v3/pve/ledger/audit/<userId>.'], corsHeaders);
          return true;
        }
        const decoded = safeDecodeSegment(auditMatch[1]);
        if (!decoded.ok || !decoded.value) {
          sendError(res, 400, 'INVALID_USER_ID', 'Malformed user ID.', ['Pass a valid URL-encoded userId or "all".'], corsHeaders);
          return true;
        }
        const isGlobal = decoded.value === 'all' || url.searchParams.get('all') === '1';
        const audit = isGlobal ? ledger.auditConservation() : ledger.auditConservation(decoded.value);
        const limit = Math.max(1, Math.min(200, Math.floor(parseFiniteNumber(url.searchParams.get('limit'), 50))));
        const entries = isGlobal ? undefined : ledger.getLedgerEntries(decoded.value, { limit });
        sendJson(
          res,
          200,
          {
            ok: audit.ok,
            audit,
            ledger_error_pct: audit.ledger_error_pct,
            orphan_holds: audit.orphan_holds,
            ...(entries !== undefined ? { entries } : {}),
          },
          corsHeaders
        );
        return true;
      }

      // -----------------------------------------------------------------------
      // POST /api/v3/pve/byok/verify
      // -----------------------------------------------------------------------
      if (subPath === '/byok/verify') {
        if (method !== 'POST') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for /byok/verify.', ['Send POST /api/v3/pve/byok/verify.'], corsHeaders);
          return true;
        }
        const parsed = await readJsonBody(req);
        if (!parsed.ok) {
          sendError(res, parsed.status, parsed.code, parsed.message, ['Send a valid JSON object under 1 MiB.'], corsHeaders);
          return true;
        }
        // Strictly ignore X-User-API-Key header and strip any key fields from body BEFORE queue/engine!
        const clean = stripByokKeys(parsed.body);
        const game = resolveCatalogGame(clean.game_id ?? clean.gameId ?? clean.game, res, corsHeaders);
        if (!game) return true;

        const matchId = String(clean.match_id ?? clean.matchId ?? `byok_mch_${crypto.randomBytes(6).toString('hex')}`).trim();
        const replayEvents = Array.isArray(clean.replay_events ?? clean.replayEvents)
          ? (clean.replay_events ?? clean.replayEvents)
          : [];

        const enqueued = ghostEngine.enqueueReplayVerification({
          matchId,
          gameId: game.game_id,
          seedId: clean.seed_id ?? clean.seedId ?? undefined,
          hmacToken: clean.hmac_token ?? clean.hmacToken ?? undefined,
          replayEvents,
          claimedScoreNorm: clean.claimed_score_norm ?? clean.claimedScoreNorm,
          track: 'community_byok',
        });
        if (!enqueued.accepted) {
          sendError(
            res,
            enqueued.status || 429,
            enqueued.code || 'VERIFIER_REJECTED',
            enqueued.message || 'BYOK verification request rejected.',
            enqueued.solutions,
            corsHeaders,
            {
              byok_key_persisted: false,
              ...(enqueued.retry_after_ms !== undefined ? { retry_after_ms: enqueued.retry_after_ms } : {}),
            }
          );
          return true;
        }
        sendJson(
          res,
          202,
          {
            ok: true,
            ...enqueued,
            byok_key_persisted: false,
            verified_official: false,
            track: 'community_byok',
          },
          corsHeaders
        );
        return true;
      }

      // -----------------------------------------------------------------------
      // GET /api/v3/pve/byok/verify/:jobId
      // -----------------------------------------------------------------------
      const verifyJobMatch = /^\/byok\/verify\/([^/]+)$/.exec(subPath);
      if (verifyJobMatch) {
        if (method !== 'GET') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for /byok/verify/:jobId.', ['Send GET /api/v3/pve/byok/verify/<jobId>.'], corsHeaders);
          return true;
        }
        const decoded = safeDecodeSegment(verifyJobMatch[1]);
        if (!decoded.ok || !decoded.value) {
          sendError(res, 400, 'INVALID_JOB_ID', 'Malformed verification job ID.', ['Pass a valid jobId returned by POST /api/v3/pve/byok/verify.'], corsHeaders);
          return true;
        }
        const job = ghostEngine.getVerificationJob(decoded.value);
        if (!job) {
          sendError(
            res,
            404,
            'VERIFICATION_JOB_NOT_FOUND',
            `BYOK verification job '${decoded.value}' was not found.`,
            ['Confirm job_id from POST /api/v3/pve/byok/verify response.', 'Submit a fresh verification job if the server restarted.'],
            corsHeaders
          );
          return true;
        }
        sendJson(res, 200, { ok: true, job, byok_key_persisted: false }, corsHeaders);
        return true;
      }

      // -----------------------------------------------------------------------
      // GET /api/v3/pve/funnel/stats
      // -----------------------------------------------------------------------
      if (subPath === '/funnel/stats') {
        if (method !== 'GET') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for /funnel/stats.', ['Send GET /api/v3/pve/funnel/stats.'], corsHeaders);
          return true;
        }
        const stats = ghostEngine.getFunnelStats();
        const catSummary = catalog.getSummary();
        sendJson(
          res,
          200,
          {
            ok: true,
            schema: 'motionarena.pve_funnel_stats.v3',
            ...stats,
            l0_cost_usd: 0,
            l1_caps: {
              daily_usd: L1_DAILY_CAP_USD,
              per_min_usd: L1_PER_MIN_CAP_USD,
            },
            official_models: OFFICIAL_GHOST_MODELS,
            catalog_summary: catSummary,
            ledger_storage: ledger.storage || 'sqlite',
            l0_only: l0Only,
          },
          corsHeaders
        );
        return true;
      }

      // Unknown sub-route under /api/v3/pve/*
      sendError(
        res,
        404,
        'ROUTE_NOT_FOUND',
        `Unknown endpoint '${method} ${ROUTE_PREFIX}${subPath}'.`,
        [
          'Call GET /api/v3/pve/health or GET /api/v3/pve/catalog to inspect active endpoints.',
          'Check method (GET vs POST) and URL path spelling.',
        ],
        corsHeaders
      );
      return true;
    } catch (err) {
      sendError(
        res,
        500,
        'INTERNAL_PVE_V3_ERROR',
        scrubText(err?.message || 'Unexpected internal error in v3 PvE route handler.'),
        [
          'Check server health via GET /api/v3/pve/health.',
          'Run POST /api/v3/pve/ledger/reap if a session hold appears stuck.',
          'Retry in L0 public-seed ghost mode ($0 LLM cost) while investigating.',
        ],
        corsHeaders
      );
      return true;
    }
  }

  handler.catalog = catalog;
  handler.ledger = ledger;
  handler.ghostEngine = ghostEngine;
  handler.close = () => {
    if (ownsLedger) ledger.close();
  };

  return handler;
}
