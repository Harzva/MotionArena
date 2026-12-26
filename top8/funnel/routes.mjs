/**
 * MotionArena Top-8 S3 (`funnel`) — HTTP Route Mount Plugin (`CONTRACT.md` §2.3)
 *
 * Exports `createTop8Routes(ctx = {})` returning `async (req, res, url) => boolean`.
 * Zero external npm deps (pure Node.js ESM). Zero stack-trace or secret leaks.
 *
 * Reserved prefix: `/api/top8/funnel/*`
 */

import { createGhostCache } from './ghost-cache.mjs';
import { createBudgetBreaker, GATEKEEPER_MODELS } from './budget-breaker.mjs';
import { createTicketEngine } from './ticket-engine.mjs';

const ROUTE_PREFIX = '/api/top8/funnel/';
const MAX_JSON_BODY_BYTES = 64 * 1024;
const IMMUTABLE_CACHE_CONTROL = 'public, max-age=86400, immutable';

const GATEKEEPER_DEFAULT_COST = new Map(
  GATEKEEPER_MODELS.map((m) => [m.model_id, m.default_cost_usd]),
);

const L3_BYOK_SPEC = Object.freeze({
  ok: true,
  layer: 'L3_byok_live',
  tier: 'tier1_byok',
  verified_official: false,
  cost_hud_allowed: false,
  total_cost_usd: null,
  watermark: 'UNVERIFIED CUSTOM HARNESS',
  zero_key_custody: true,
  browser_key_storage_allowed: false,
  server_key_persistence_allowed: false,
  connection_modes: Object.freeze(['outbound_websocket', 'local_cli_bridge']),
  header_only_pass_through: true,
  accepted_request_header: 'X-User-API-Key (pass-through only; scrubbed immediately, never stored)',
  onboarding_ref: '/api/top8/core/*',
  note: 'BYOK uses your own keys and harness. Platform never custodies API keys, never shows a verified cost HUD, and watermarks replays as UNVERIFIED CUSTOM HARNESS.',
});

const BASE_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
});

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    ...BASE_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
  return true;
}

function readJsonBody(req, maxBytes = MAX_JSON_BODY_BYTES) {
  return new Promise((resolve) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        finish({
          ok: false,
          status_code: 413,
          code: 'PAYLOAD_TOO_LARGE',
          error: `JSON request body exceeds ${maxBytes} bytes limit.`,
        });
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (raw.length === 0) {
        finish({ ok: true, data: {} });
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          finish({
            ok: false,
            status_code: 400,
            code: 'INVALID_JSON',
            error: 'JSON request body must be an object.',
          });
          return;
        }
        finish({ ok: true, data: parsed });
      } catch {
        finish({
          ok: false,
          status_code: 400,
          code: 'INVALID_JSON',
          error: 'Malformed JSON request body.',
        });
      }
    });

    req.on('error', () => {
      finish({
        ok: false,
        status_code: 400,
        code: 'INVALID_BODY_STREAM',
        error: 'Failed to read request body.',
      });
    });
  });
}

function deriveL1StructuredReply(body, reservation) {
  const gameId = typeof body.game_id === 'string' && body.game_id.length > 0
    ? body.game_id
    : 'gomoku_9x9';
  let suggestedAction = 'COOPERATE';
  if (gameId === 'gomoku_9x9') {
    suggestedAction = { row: 4, col: 5 };
  } else if (gameId === 'magic_tower') {
    suggestedAction = 'ATTACK';
  }
  return {
    game_id: gameId,
    gatekeeper_model_id: reservation.gatekeeper_model_id,
    gatekeeper_label: reservation.gatekeeper_label,
    action: suggestedAction,
    io_mode: 'structured_action_enum_only',
    free_text_io: false,
    tier: 'tier0_official',
  };
}

function parseSeedParam(rawSeed) {
  if (rawSeed === null || rawSeed === undefined || rawSeed === '') return undefined;
  const num = Number(rawSeed);
  return Number.isFinite(num) ? num : rawSeed;
}

export function createTop8Routes(ctx = {}) {
  const nowFn = typeof ctx.nowFn === 'function' ? ctx.nowFn : undefined;

  const ghostCache = ctx.ghostCache || createGhostCache(ctx.ghostCacheOptions || {});
  const budgetBreaker = ctx.budgetBreaker || createBudgetBreaker({
    ...(ctx.budgetBreakerOptions || {}),
    ...(nowFn ? { nowFn } : {}),
    ...(ctx.dailyCapUsd !== undefined ? { dailyCapUsd: ctx.dailyCapUsd } : {}),
    ...(ctx.minuteCapUsd !== undefined ? { minuteCapUsd: ctx.minuteCapUsd } : {}),
    ...(ctx.maxDailyVotes !== undefined ? { maxDailyVotes: ctx.maxDailyVotes } : {}),
    ...(ctx.salt !== undefined ? { salt: ctx.salt } : {}),
  });
  const ticketEngine = ctx.ticketEngine || createTicketEngine({
    ...(ctx.ticketEngineOptions || {}),
    ...(nowFn ? { nowFn } : {}),
    ...(ctx.secret !== undefined ? { secret: ctx.secret } : {}),
  });

  function buildOverview() {
    const policy = ticketEngine.getPolicy();
    return {
      ok: true,
      slice: 'funnel',
      version: '1.0.0',
      ladder: [
        { layer: 'L0_ghost_cache', title: 'L0 · $0 CDN Ghost Policy Cache', cost_usd: 0, login_required: false },
        { layer: 'L1_flash_gatekeeper', title: 'L1 · Flash Gatekeeper ($20/day · $0.50/min)', cost_usd: 0.004, login_required: false },
        { layer: 'L2_ticket_vault', title: 'L2 · Anti-Sybil Challenge Ticket Vault', cost_usd: 0, login_required: true },
        { layer: 'L3_byok_live', title: 'L3 · BYOK Zero-Key-Custody', cost_usd: null, login_required: false },
      ],
      l0_endgames: ghostCache.listEndgames(),
      l0_stats: ghostCache.stats(),
      l1_budget: budgetBreaker.getStatus(),
      blind_votes: budgetBreaker.getBlindVoteTallies(),
      ticket_stats: ticketEngine.getStats(),
      policy,
      l3_byok_spec: L3_BYOK_SPEC,
    };
  }

  return async function handleTop8FunnelRoute(req, res, url) {
    const parsedUrl = url instanceof URL
      ? url
      : new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = parsedUrl.pathname;

    if (!pathname.startsWith(ROUTE_PREFIX)) {
      return false;
    }

    const method = (req.method || 'GET').toUpperCase();
    if (method === 'OPTIONS') {
      res.writeHead(204, BASE_HEADERS);
      res.end();
      return true;
    }

    try {
      const subPath = pathname.slice(ROUTE_PREFIX.length);

      // GET /api/top8/funnel/overview
      if (method === 'GET' && subPath === 'overview') {
        return sendJson(res, 200, buildOverview());
      }

      // GET /api/top8/funnel/l0/endgames
      if (method === 'GET' && subPath === 'l0/endgames') {
        return sendJson(
          res,
          200,
          {
            ok: true,
            serve_layer: 'L0_ghost_cache',
            cost_usd: 0,
            endgames: ghostCache.listEndgames(),
            stats: ghostCache.stats(),
          },
          { 'Cache-Control': IMMUTABLE_CACHE_CONTROL },
        );
      }

      // GET /api/top8/funnel/l0/endgame?game_id=...&seed=...
      if (method === 'GET' && subPath === 'l0/endgame') {
        const gameId = parsedUrl.searchParams.get('game_id') || 'gomoku_9x9';
        const seed = parseSeedParam(parsedUrl.searchParams.get('seed'));
        const endgame = ghostCache.getEndgame(gameId, seed);
        if (!endgame || endgame.ok === false) {
          return sendJson(res, 404, {
            ok: false,
            code: endgame?.code || 'UNKNOWN_GAME',
            error: endgame?.error || `Unknown endgame "${gameId}".`,
          });
        }
        return sendJson(res, 200, endgame, { 'Cache-Control': IMMUTABLE_CACHE_CONTROL });
      }

      // POST /api/top8/funnel/l0/step
      if (method === 'POST' && subPath === 'l0/step') {
        const parsed = await readJsonBody(req);
        if (!parsed.ok) return sendJson(res, parsed.status_code, parsed);
        const result = ghostCache.step(parsed.data);
        if (!result || result.ok === false) {
          const status = result?.code === 'UNKNOWN_GAME' || result?.code === 'UNKNOWN_NODE' ? 404 : 400;
          return sendJson(res, status, {
            ok: false,
            code: result?.code || 'ILLEGAL_ACTION',
            error: result?.error || 'Illegal move.',
            exited_ghost_tree: false,
          });
        }
        const headers = result.cache_hit ? { 'Cache-Control': IMMUTABLE_CACHE_CONTROL } : {};
        return sendJson(res, 200, result, headers);
      }

      // GET /api/top8/funnel/l0/replay?game_id=...&seed=...
      if (method === 'GET' && subPath === 'l0/replay') {
        const gameId = parsedUrl.searchParams.get('game_id') || 'gomoku_9x9';
        const seed = parseSeedParam(parsedUrl.searchParams.get('seed'));
        const replay = ghostCache.getReplaySnippet(gameId, seed);
        if (!replay || replay.ok === false) {
          return sendJson(res, 404, {
            ok: false,
            code: replay?.code || 'UNKNOWN_GAME',
            error: replay?.error || `Unknown replay "${gameId}".`,
          });
        }
        return sendJson(res, 200, replay, { 'Cache-Control': IMMUTABLE_CACHE_CONTROL });
      }

      // GET /api/top8/funnel/l1/status
      if (method === 'GET' && subPath === 'l1/status') {
        return sendJson(res, 200, {
          ok: true,
          serve_layer: 'L1_flash_gatekeeper',
          ...budgetBreaker.getStatus(),
        });
      }

      // POST /api/top8/funnel/l1/step
      if (method === 'POST' && subPath === 'l1/step') {
        const parsed = await readJsonBody(req);
        if (!parsed.ok) return sendJson(res, parsed.status_code, parsed);
        const body = parsed.data;

        const modelId = typeof body.model_id === 'string' && GATEKEEPER_DEFAULT_COST.has(body.model_id)
          ? body.model_id
          : GATEKEEPER_MODELS[0].model_id;
        const minModelCost = GATEKEEPER_DEFAULT_COST.get(modelId);
        const reqCost = Number(body.estimated_cost_usd);
        // Never allow untrusted HTTP callers to under-declare cost below model floor.
        const estimatedCostUsd = Number.isFinite(reqCost) && reqCost >= minModelCost
          ? reqCost
          : minModelCost;

        const reservation = budgetBreaker.reserveOrFallback({
          model_id: modelId,
          estimated_cost_usd: estimatedCostUsd,
          game_id: typeof body.game_id === 'string' ? body.game_id : 'gomoku_9x9',
          session_id: typeof body.session_id === 'string' ? body.session_id : undefined,
        });

        if (!reservation.allowed) {
          // ALWAYS HTTP 200 on graceful cap fallback — ZERO 429 error walls!
          const gameId = typeof body.game_id === 'string' && body.game_id.length > 0
            ? body.game_id
            : 'gomoku_9x9';
          return sendJson(res, 200, {
            ok: true,
            ...reservation,
            status_code: 200,
            error_wall_429: false,
            silent_fallback: false,
            l0_redirect: {
              game_id: gameId,
              endpoint: `/api/top8/funnel/l0/endgame?game_id=${encodeURIComponent(gameId)}`,
              cost_usd: 0,
            },
          });
        }

        const reply = deriveL1StructuredReply(body, reservation);
        return sendJson(res, 200, {
          ok: true,
          ...reservation,
          status_code: 200,
          error_wall_429: false,
          silent_fallback: false,
          reply,
        });
      }

      // GET /api/top8/funnel/l1/simulate-fallback?mode=minute|daily
      if (method === 'GET' && subPath === 'l1/simulate-fallback') {
        const mode = parsedUrl.searchParams.get('mode') === 'daily' ? 'daily' : 'minute';
        return sendJson(res, 200, budgetBreaker.buildSimulatedFallback(mode));
      }

      // GET /api/top8/funnel/votes/status?voter_key=...&matchup_id=...
      if (method === 'GET' && subPath === 'votes/status') {
        const voterKey = parsedUrl.searchParams.get('voter_key') || req.socket?.remoteAddress || 'anonymous';
        const matchupId = parsedUrl.searchParams.get('matchup_id') || undefined;
        const tallies = budgetBreaker.getBlindVoteTallies(matchupId);
        if (matchupId && !tallies) {
          return sendJson(res, 400, { ok: false, code: 'INVALID_MATCHUP', error: 'Invalid matchup_id format.' });
        }
        return sendJson(res, 200, {
          ok: true,
          ...budgetBreaker.getBlindVoteStatus(voterKey),
          matchups: Array.isArray(tallies) ? tallies : [tallies],
        });
      }

      // POST /api/top8/funnel/votes
      if (method === 'POST' && subPath === 'votes') {
        const parsed = await readJsonBody(req);
        if (!parsed.ok) return sendJson(res, parsed.status_code, parsed);
        const body = parsed.data;
        const voterKey = typeof body.voter_key === 'string' && body.voter_key.trim().length > 0
          ? body.voter_key
          : (req.socket?.remoteAddress || 'anonymous');
        const result = budgetBreaker.castBlindVote({
          voter_key: voterKey,
          matchup_id: body.matchup_id,
          choice_id: body.choice_id,
        });
        return sendJson(res, result.status_code || 200, result);
      }

      // POST /api/top8/funnel/tickets/issue
      if (method === 'POST' && subPath === 'tickets/issue') {
        const parsed = await readJsonBody(req);
        if (!parsed.ok) return sendJson(res, parsed.status_code, parsed);
        const result = ticketEngine.issueTicket(parsed.data);
        return sendJson(res, result.status_code || (result.ok ? 200 : 400), result);
      }

      // POST /api/top8/funnel/tickets/redeem
      if (method === 'POST' && subPath === 'tickets/redeem') {
        const parsed = await readJsonBody(req);
        if (!parsed.ok) return sendJson(res, parsed.status_code, parsed);
        const result = ticketEngine.redeemStructuredAction(parsed.data);
        return sendJson(res, result.status_code || (result.ok ? 200 : 400), result);
      }

      // POST /api/top8/funnel/tickets/transfer
      if (method === 'POST' && subPath === 'tickets/transfer') {
        const parsed = await readJsonBody(req);
        if (!parsed.ok) return sendJson(res, parsed.status_code, parsed);
        const result = ticketEngine.attemptTransfer(parsed.data);
        return sendJson(res, 403, result);
      }

      // GET /api/top8/funnel/tickets/vault?account_id=...
      if (method === 'GET' && subPath === 'tickets/vault') {
        const accountId = parsedUrl.searchParams.get('account_id') || '';
        const result = ticketEngine.listVault(accountId);
        return sendJson(res, result.status_code || (result.ok ? 200 : 400), result);
      }

      // GET /api/top8/funnel/policy
      if (method === 'GET' && subPath === 'policy') {
        const policy = ticketEngine.getPolicy();
        return sendJson(res, 200, {
          ok: true,
          ...policy,
          policy,
          stats: ticketEngine.getStats(),
        });
      }

      // GET /api/top8/funnel/l3/byok-spec
      if (method === 'GET' && subPath === 'l3/byok-spec') {
        return sendJson(res, 200, L3_BYOK_SPEC);
      }

      return sendJson(res, 404, {
        ok: false,
        code: 'ROUTE_NOT_FOUND',
        error: `Unknown funnel route: ${method} ${pathname}`,
      });
    } catch {
      return sendJson(res, 500, {
        ok: false,
        code: 'INTERNAL_ERROR',
        error: 'Request failed safely.',
      });
    }
  };
}
