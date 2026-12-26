/**
 * MotionArena Top-8 Core — HTTP Route Plugin (/api/top8/core/*)
 *
 * Exports:
 *   createTop8Routes(ctx) -> async (req, res, url) => boolean
 *     handler.attachUpgrade(server, opts)
 *     handler.gateway
 */

import {
  PROTOCOL_VERSION,
  simulateDeterministicMatch,
  verifyReplay,
  validateFrame,
} from './protocol.mjs';

import {
  getTrackRegistry,
  redactSecrets,
  auditZeroKeyCustody,
  verifyClientTelemetrySubmission,
} from './track-isolation.mjs';

import {
  WS_PATH,
  createByokGateway,
} from './byok-ws-gateway.mjs';

import {
  LOCKED_SCAFFOLD_COMMIT_SHA,
  generateScaffoldScript,
  getScaffoldMetadata,
  generateAgentBootstrapPrompt,
} from './byok-agent-scaffold.mjs';

const ROUTE_PREFIX = '/api/top8/core';
const MAX_BODY_BYTES = 256 * 1024;
const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

function resolveCorsOrigin(origin, allowedOrigins = []) {
  if (!origin) return null;
  if (LOCALHOST_ORIGIN_RE.test(origin)) return origin;
  if (Array.isArray(allowedOrigins) && allowedOrigins.includes(origin)) return origin;
  return null;
}

function buildCorsHeaders(req, allowedOrigins = []) {
  const origin = resolveCorsOrigin(req.headers?.origin, allowedOrigins);
  if (!origin) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Es256-Attestation, X-Client-Telemetry, X-Forged-Signature, X-Byok-Ticket, X-Connect-Code',
    'Access-Control-Expose-Headers': 'X-Scaffold-Commit-SHA, X-Content-SHA256',
  };
}

function sendJson(req, res, statusCode, payload, extraHeaders = {}, allowedOrigins = []) {
  const scrubbed = redactSecrets(payload).clean;
  const body = JSON.stringify(scrubbed);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    ...buildCorsHeaders(req, allowedOrigins),
    ...extraHeaders,
  });
  res.end(body);
  return true;
}

function sendText(req, res, statusCode, contentType, text, extraHeaders = {}, allowedOrigins = []) {
  const body = Buffer.from(String(text), 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': body.length,
    ...buildCorsHeaders(req, allowedOrigins),
    ...extraHeaders,
  });
  res.end(body);
  return true;
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const declaredLen = Number(req.headers?.['content-length'] || 0);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
      const err = new Error(`Request body exceeds ${maxBytes} bytes limit.`);
      err.statusCode = 413;
      err.code = 'PAYLOAD_TOO_LARGE';
      req.resume();
      return reject(err);
    }

    const chunks = [];
    let total = 0;
    let rejected = false;

    req.on('data', (chunk) => {
      if (rejected) return;
      total += chunk.length;
      if (total > maxBytes) {
        rejected = true;
        const err = new Error(`Request body exceeds ${maxBytes} bytes limit.`);
        err.statusCode = 413;
        err.code = 'PAYLOAD_TOO_LARGE';
        req.resume();
        return reject(err);
      }
      chunks.push(chunk);
    });

    req.on('error', (err) => {
      if (!rejected) {
        rejected = true;
        reject(err);
      }
    });

    req.on('end', () => {
      if (rejected) return;
      if (total === 0) return resolve({});
      const raw = Buffer.concat(chunks).toString('utf8');
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Request body must be valid JSON.');
        err.statusCode = 400;
        err.code = 'INVALID_JSON';
        reject(err);
      }
    });
  });
}

function queryParamsToObject(urlObj) {
  const out = {};
  for (const [k, v] of urlObj.searchParams.entries()) {
    out[k] = v;
  }
  return out;
}

function deriveBaseAndWsUrls(req, urlObj) {
  const proto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim() || (urlObj.protocol === 'https:' ? 'https' : 'http');
  const host = String(req.headers?.host || urlObj.host || '127.0.0.1:3860');
  const baseUrl = `${proto}://${host}`;
  const wsProto = proto === 'https' ? 'wss' : 'ws';
  const wsUrl = `${wsProto}://${host}${WS_PATH}`;
  return { baseUrl, wsUrl };
}

/**
 * Create the /api/top8/core/* async route handler plugin.
 */
export function createTop8Routes(ctx = {}) {
  const allowedOrigins = ctx.allowedOrigins || [];
  const gateway = ctx.gateway || createByokGateway(ctx.gatewayOptions || {});

  const handler = async (req, res, url) => {
    let urlObj;
    if (url instanceof URL) {
      urlObj = url;
    } else if (typeof url === 'string') {
      urlObj = new URL(url, `http://${req.headers?.host || '127.0.0.1'}`);
    } else {
      urlObj = new URL(req.url || '/', `http://${req.headers?.host || '127.0.0.1'}`);
    }

    const pathname = urlObj.pathname;
    if (pathname !== ROUTE_PREFIX && !pathname.startsWith(`${ROUTE_PREFIX}/`)) {
      return false;
    }

    const method = String(req.method || 'GET').toUpperCase();
    const reply = (status, data, extraHeaders = {}) =>
      sendJson(req, res, status, data, extraHeaders, allowedOrigins);

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        ...buildCorsHeaders(req, allowedOrigins),
        'Cache-Control': 'no-store',
      });
      res.end();
      return true;
    }

    try {
      // GET /api/top8/core/health
      if (pathname === `${ROUTE_PREFIX}/health`) {
        if (method !== 'GET') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
        return reply(200, {
          ok: true,
          slice: 'core',
          protocol: PROTOCOL_VERSION,
          node_version: process.version,
          custody_mode: 'zero_custody_client_local_only',
          ws_path: gateway.wsPath || WS_PATH,
          active_sessions: gateway.sessions.size,
          live_sockets: gateway.liveSockets.size,
          locked_scaffold_commit_sha: LOCKED_SCAFFOLD_COMMIT_SHA,
          timestamp: new Date().toISOString(),
        });
      }

      // GET /api/top8/core/tracks
      if (pathname === `${ROUTE_PREFIX}/tracks`) {
        if (method !== 'GET') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
        return reply(200, {
          ok: true,
          protocol: PROTOCOL_VERSION,
          tracks: getTrackRegistry(),
          iron_rule: 'cost_hud_allowed === true ONLY when tier === "tier0_official" && verified_official === true',
        });
      }

      // POST /api/top8/core/protocol/validate
      if (pathname === `${ROUTE_PREFIX}/protocol/validate`) {
        if (method !== 'POST') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
        const body = await readJsonBody(req);
        const frame = body && typeof body === 'object' && 'frame' in body ? body.frame : body;
        const custody = auditZeroKeyCustody(frame);
        const validation = validateFrame(frame);
        return reply(200, {
          ok: Boolean(validation.valid && custody.ok),
          protocol: PROTOCOL_VERSION,
          ...validation,
          zero_key_custody: custody,
        });
      }

      // POST /api/top8/core/protocol/replay
      if (pathname === `${ROUTE_PREFIX}/protocol/replay`) {
        if (method !== 'POST') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
        const body = await readJsonBody(req);
        const custody = auditZeroKeyCustody(body);
        if (!custody.ok) {
          return reply(400, {
            ok: false,
            error: 'ZERO_KEY_CUSTODY_VIOLATION',
            message: 'Secrets are forbidden in replay requests.',
            findings: custody.findings,
          });
        }

        if (body && typeof body === 'object' && (body.replay || body.schema === 'motionarena.match_replay.v1')) {
          const replayObj = body.replay || body;
          const result = verifyReplay(replayObj);
          return reply(200, {
            ok: Boolean(result.valid),
            mode: 'verify',
            ...result,
          });
        }

        const replay = simulateDeterministicMatch(body || {});
        const verification = verifyReplay(replay);
        return reply(200, {
          ok: Boolean(verification.valid),
          mode: 'simulate',
          replay,
          verification,
        });
      }

      // POST /api/top8/core/telemetry/verify
      if (pathname === `${ROUTE_PREFIX}/telemetry/verify`) {
        if (method !== 'POST') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
        const body = await readJsonBody(req);
        const telemetryOpts = ctx.telemetryOptions || (ctx.trustedPublicKey ? { trustedPublicKey: ctx.trustedPublicKey } : {});
        const result = verifyClientTelemetrySubmission(body, req.headers, telemetryOpts);
        if (!result || result.allowed !== true) {
          return reply(result?.status || 403, {
            ok: false,
            allowed: false,
            code: result?.code || 'FORGED_TELEMETRY_REJECTED',
            reason: result?.reason || 'Client telemetry or unverified ES256 attestation rejected.',
          });
        }
        return reply(200, {
          ok: true,
          ...result,
        });
      }

      // POST /api/top8/core/byok/session
      if (pathname === `${ROUTE_PREFIX}/byok/session`) {
        if (method !== 'POST') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
        const urlAudit = auditZeroKeyCustody({ url: req.url || '' });
        if (!urlAudit.ok) {
          return reply(400, {
            ok: false,
            error: 'ZERO_KEY_CUSTODY_VIOLATION',
            message: 'API keys or secrets must never appear in request URLs.',
            findings: urlAudit.findings,
          });
        }
        const body = await readJsonBody(req);
        const bodyAudit = auditZeroKeyCustody(body);
        if (!bodyAudit.ok) {
          return reply(400, {
            ok: false,
            error: 'ZERO_KEY_CUSTODY_VIOLATION',
            message: 'Zero-Key-Custody: 拒绝接收或托管任何 API Key / Token，请仅在本地保留密钥。',
            findings: bodyAudit.findings,
          });
        }
        const session = gateway.createSession(body);
        return reply(201, {
          ok: true,
          session,
          ...session,
        });
      }

      // POST /api/top8/core/byok/probe/3packet
      if (pathname === `${ROUTE_PREFIX}/byok/probe/3packet`) {
        if (method !== 'POST') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
        const body = await readJsonBody(req);
        const bodyAudit = auditZeroKeyCustody(body);
        if (!bodyAudit.ok) {
          return reply(400, {
            ok: false,
            error: 'ZERO_KEY_CUSTODY_VIOLATION',
            findings: bodyAudit.findings,
          });
        }
        const result = await gateway.runThreePacketProbe(body?.session_id || null, body || {});
        return reply(200, {
          ok: Boolean(result.passed),
          ...result,
        });
      }

      // POST /api/top8/core/byok/probe/k4
      if (pathname === `${ROUTE_PREFIX}/byok/probe/k4`) {
        if (method !== 'POST') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
        const body = await readJsonBody(req);
        const bodyAudit = auditZeroKeyCustody(body);
        if (!bodyAudit.ok) {
          return reply(400, {
            ok: false,
            error: 'ZERO_KEY_CUSTODY_VIOLATION',
            findings: bodyAudit.findings,
          });
        }
        const result = await gateway.runMultiTableBadgeProbe(body?.session_id || null, body || {});
        return reply(200, {
          ok: Boolean(result.passed),
          ...result,
        });
      }

      // GET /api/top8/core/scaffold
      if (pathname === `${ROUTE_PREFIX}/scaffold`) {
        if (method !== 'GET') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
        const queryObj = queryParamsToObject(urlObj);
        const queryAudit = auditZeroKeyCustody({ url: req.url || '', query: queryObj });
        if (!queryAudit.ok) {
          return reply(400, {
            ok: false,
            error: 'ZERO_KEY_CUSTODY_VIOLATION',
            message: 'Secrets are forbidden in scaffold query parameters.',
            findings: queryAudit.findings,
          });
        }
        const { baseUrl, wsUrl } = deriveBaseAndWsUrls(req, urlObj);
        const opts = {
          base_url: queryObj.base_url || baseUrl,
          ws_url: queryObj.ws_url || wsUrl,
          connect_code: queryObj.connect_code,
          agent_label: queryObj.agent_label,
          model_id: queryObj.model_id,
          tier: queryObj.tier,
          session_id: queryObj.session_id,
        };
        const meta = getScaffoldMetadata(opts);
        const script = generateScaffoldScript(opts);
        const headers = {
          'X-Scaffold-Commit-SHA': meta.commit_sha,
          'X-Content-SHA256': meta.content_sha256_hex,
        };
        const format = String(queryObj.format || '').toLowerCase();
        if (format === 'raw' || format === 'js' || format === 'mjs') {
          if (queryObj.download === '1') {
            headers['Content-Disposition'] = `attachment; filename="${meta.filename}"`;
          }
          return sendText(req, res, 200, 'application/javascript; charset=utf-8', script, headers, allowedOrigins);
        }
        return reply(200, { ok: true, ...meta, script }, headers);
      }

      // GET /api/top8/core/prompt
      if (pathname === `${ROUTE_PREFIX}/prompt`) {
        if (method !== 'GET') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
        const queryObj = queryParamsToObject(urlObj);
        const queryAudit = auditZeroKeyCustody({ url: req.url || '', query: queryObj });
        if (!queryAudit.ok) {
          return reply(400, {
            ok: false,
            error: 'ZERO_KEY_CUSTODY_VIOLATION',
            message: 'Secrets are forbidden in prompt query parameters.',
            findings: queryAudit.findings,
          });
        }
        const { baseUrl, wsUrl } = deriveBaseAndWsUrls(req, urlObj);
        const opts = {
          base_url: queryObj.base_url || baseUrl,
          ws_url: queryObj.ws_url || wsUrl,
          connect_code: queryObj.connect_code,
          agent_label: queryObj.agent_label,
          model_id: queryObj.model_id,
          tier: queryObj.tier,
          session_id: queryObj.session_id,
        };
        const meta = getScaffoldMetadata(opts);
        const prompt = generateAgentBootstrapPrompt(opts);
        const headers = {
          'X-Scaffold-Commit-SHA': meta.commit_sha,
          'X-Content-SHA256': meta.content_sha256_hex,
        };
        if (String(queryObj.format || '').toLowerCase() === 'raw') {
          return sendText(req, res, 200, 'text/plain; charset=utf-8', prompt, headers, allowedOrigins);
        }
        return reply(200, {
          ok: true,
          protocol: PROTOCOL_VERSION,
          commit_sha: meta.commit_sha,
          sha256: meta.sha256,
          content_sha256: meta.content_sha256_hex,
          daemon: false,
          zero_key_custody: true,
          line_count: meta.line_count,
          prompt,
        }, headers);
      }

      // GET /api/top8/core/byok/ws (plain HTTP must return 426 Upgrade Required)
      if (pathname === WS_PATH) {
        return reply(
          426,
          {
            ok: false,
            error: 'UPGRADE_REQUIRED',
            message: 'WebSocket upgrade required (Upgrade: websocket, Sec-WebSocket-Version: 13).',
            ws_path: WS_PATH,
            protocol: PROTOCOL_VERSION,
          },
          {
            Upgrade: 'websocket',
            'Sec-WebSocket-Version': '13',
          }
        );
      }

      return reply(404, {
        ok: false,
        error: 'NOT_FOUND',
        message: `Unknown core route: ${method} ${pathname}`,
      });
    } catch (err) {
      const status = err?.statusCode || 500;
      const code = err?.code || 'INTERNAL_ERROR';
      const safeMsg = redactSecrets(err?.message || String(err)).clean;
      return reply(status, {
        ok: false,
        error: code,
        message: safeMsg,
        ...(err?.findings ? { findings: err.findings } : {}),
      });
    }
  };

  handler.gateway = gateway;
  handler.attachUpgrade = (server, upgradeOpts = {}) => gateway.attachUpgrade(server, upgradeOpts);

  return handler;
}
