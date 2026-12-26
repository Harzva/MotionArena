// MotionArena v3 Server Route Plugin for /api/v3/node-arena/*
// Zero external dependencies (Node ESM stdlib only).

import { redactPathLeaks } from './project-for-seat.mjs';
import { RoomManager } from './room-manager.mjs';

const PREFIX = '/api/v3/node-arena';
const MAX_BODY_BYTES = 1 * 1024 * 1024; // 1MB strict body limit
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

function baseHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extra,
  };
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, baseHeaders({
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    'Content-Type': 'application/json; charset=utf-8',
    ...extraHeaders,
  }));
  res.end(body);
}

function sendError(res, statusCode, code, message, extraHeaders = {}) {
  const safeMessage = redactPathLeaks(String(message || 'Request failed'));
  const closeHeader = statusCode === 413 ? { Connection: 'close' } : {};
  const payload = code === 'INVALID_SEAT'
    ? { code, error: 'INVALID_SEAT', message: safeMessage, ok: false }
    : { code, error: safeMessage, ok: false };
  sendJson(res, statusCode, payload, { ...closeHeader, ...extraHeaders });
}

function safeFilenameToken(val, fallback) {
  const cleaned = String(val || fallback).replace(/[^a-zA-Z0-9._-]/g, '');
  return cleaned.slice(0, 64) || fallback;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        chunks.length = 0;
        const err = new Error('Request body exceeds 1MB limit');
        err.code = 'BODY_TOO_LARGE';
        // Let the response handler write a clean 413 JSON response before closing.
        req.resume();
        fail(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('error', (err) => {
      fail(err);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (total === 0) {
        resolve({});
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const parsed = text.trim() ? JSON.parse(text) : {};
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('JSON body must be an object');
          err.code = 'BAD_JSON';
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Malformed JSON body');
        err.code = 'BAD_JSON';
        reject(err);
      }
    });
  });
}

function mapDomainErrorStatus(err) {
  if (!err || !err.code) return 500;
  if (err.code === 'BODY_TOO_LARGE' || err.code === 'ROOM_MEMORY_LIMIT') return 413;
  if (err.code === 'ROOM_BUSY') return 409;
  if (err.code === 'UNKNOWN_GAME') return 404;
  if (err.code === 'BAD_JSON' || err.code === 'INVALID_STEPS' || err.code === 'INVALID_SEAT' || err.code === 'ILLEGAL_ACTION') {
    return 400;
  }
  return 500;
}

export function createV3Routes(ctx = {}) {
  const roomManager = ctx.roomManager || new RoomManager(ctx.roomManagerOptions || {});

  return async function handleV3NodeArena(req, res, url) {
    const parsedUrl = url instanceof URL
      ? url
      : new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = parsedUrl.pathname;

    if (pathname !== PREFIX && !pathname.startsWith(`${PREFIX}/`)) {
      return false;
    }

    const method = String(req.method || 'GET').toUpperCase();
    if (method === 'OPTIONS') {
      res.writeHead(204, baseHeaders());
      res.end();
      return true;
    }

    const subPath = pathname.slice(PREFIX.length);

    try {
      // GET /api/v3/node-arena/games
      if (subPath === '/games') {
        if (method !== 'GET') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed', { Allow: 'GET, OPTIONS' });
          return true;
        }
        const games = roomManager.listGames();
        sendJson(res, 200, { count: games.length, games, ok: true });
        return true;
      }

      // GET /api/v3/node-arena/games/:gameId
      const singleGameMatch = /^\/games\/([^/]+)$/.exec(subPath);
      if (singleGameMatch) {
        if (method !== 'GET') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed', { Allow: 'GET, OPTIONS' });
          return true;
        }
        const gameId = decodeURIComponent(singleGameMatch[1]);
        if (!SAFE_ID_RE.test(gameId)) {
          sendError(res, 400, 'INVALID_GAME_ID', 'Invalid game id');
          return true;
        }
        const manifest = roomManager.getGame(gameId);
        if (!manifest) {
          sendError(res, 404, 'UNKNOWN_GAME', `Game "${gameId}" not found`);
          return true;
        }
        sendJson(res, 200, { game: manifest, ok: true });
        return true;
      }

      // POST /api/v3/node-arena/sweep
      if (subPath === '/sweep') {
        if (method !== 'POST') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed', { Allow: 'POST, OPTIONS' });
          return true;
        }
        const evicted = roomManager.sweepExpired();
        sendJson(res, 200, { evicted, evictedCount: evicted.length, ok: true, stats: roomManager.getStats() });
        return true;
      }

      // GET | POST /api/v3/node-arena/rooms
      if (subPath === '/rooms') {
        if (method === 'GET') {
          const rooms = roomManager.listRooms();
          sendJson(res, 200, { count: rooms.length, ok: true, rooms, stats: roomManager.getStats() });
          return true;
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const gameId = body.game_id ?? body.gameId;
          if (typeof gameId !== 'string' || !gameId) {
            sendError(res, 400, 'INVALID_GAME_ID', 'game_id is required');
            return true;
          }
          const created = roomManager.createRoom({
            actors: body.actors,
            gameId,
            seatCount: body.seat_count ?? body.seatCount,
            seats: body.seats,
            seed: body.seed,
            ttlMs: body.ttl_ms ?? body.ttlMs,
            viewerSeat: body.viewer_seat ?? body.viewerSeat,
          });
          sendJson(res, 201, created);
          return true;
        }
        sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed', { Allow: 'GET, POST, OPTIONS' });
        return true;
      }

      // /api/v3/node-arena/rooms/:roomId/step
      const stepMatch = /^\/rooms\/([^/]+)\/step$/.exec(subPath);
      if (stepMatch) {
        if (method !== 'POST') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed', { Allow: 'POST, OPTIONS' });
          return true;
        }
        const roomId = decodeURIComponent(stepMatch[1]);
        if (!SAFE_ID_RE.test(roomId)) {
          sendError(res, 400, 'INVALID_ROOM_ID', 'Invalid room id');
          return true;
        }
        const body = await readJsonBody(req);
        const result = roomManager.stepRoom(roomId, {
          action: body.action,
          mode: body.mode,
          seatId: body.seat_id ?? body.seatId,
          thoughtSummary: body.thought_summary ?? body.thoughtSummary,
          viewerSeat: body.viewer_seat ?? body.viewerSeat,
        });
        if (!result) {
          sendError(res, 404, 'ROOM_NOT_FOUND', `Room "${roomId}" not found or expired`);
          return true;
        }
        const status = result.ok ? 200 : (result.code === 'ROOM_BUSY' ? 409 : 400);
        sendJson(res, status, result);
        return true;
      }

      // /api/v3/node-arena/rooms/:roomId/auto
      const autoMatch = /^\/rooms\/([^/]+)\/auto$/.exec(subPath);
      if (autoMatch) {
        if (method !== 'POST') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed', { Allow: 'POST, OPTIONS' });
          return true;
        }
        const roomId = decodeURIComponent(autoMatch[1]);
        if (!SAFE_ID_RE.test(roomId)) {
          sendError(res, 400, 'INVALID_ROOM_ID', 'Invalid room id');
          return true;
        }
        const body = await readJsonBody(req);
        const result = roomManager.autoStepRoom(roomId, {
          steps: body.steps ?? 1,
          viewerSeat: body.viewer_seat ?? body.viewerSeat,
        });
        if (!result) {
          sendError(res, 404, 'ROOM_NOT_FOUND', `Room "${roomId}" not found or expired`);
          return true;
        }
        const status = result.ok ? 200 : (result.code === 'ROOM_BUSY' ? 409 : 400);
        sendJson(res, status, result);
        return true;
      }

      // /api/v3/node-arena/rooms/:roomId/replay
      const replayMatch = /^\/rooms\/([^/]+)\/replay$/.exec(subPath);
      if (replayMatch) {
        if (method !== 'GET') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed', { Allow: 'GET, OPTIONS' });
          return true;
        }
        const roomId = decodeURIComponent(replayMatch[1]);
        if (!SAFE_ID_RE.test(roomId)) {
          sendError(res, 400, 'INVALID_ROOM_ID', 'Invalid room id');
          return true;
        }
        const seat = parsedUrl.searchParams.has('seat')
          ? parsedUrl.searchParams.get('seat')
          : undefined;
        const meta = roomManager.getRoomView(roomId, seat);
        if (!meta) {
          sendError(res, 404, 'ROOM_NOT_FOUND', `Room "${roomId}" not found or expired`);
          return true;
        }
        const jsonl = roomManager.exportReplay(roomId, { includeSeed: false });
        const safeGame = safeFilenameToken(meta.gameId, 'game');
        const safeRoom = safeFilenameToken(roomId, 'room');
        res.writeHead(200, baseHeaders({
          'Content-Disposition': `attachment; filename="${safeGame}-${safeRoom}.v2.jsonl"`,
          'Content-Length': Buffer.byteLength(jsonl, 'utf8'),
          'Content-Type': 'application/x-ndjson; charset=utf-8',
        }));
        res.end(jsonl);
        return true;
      }

      // GET | DELETE /api/v3/node-arena/rooms/:roomId
      const roomMatch = /^\/rooms\/([^/]+)$/.exec(subPath);
      if (roomMatch) {
        const roomId = decodeURIComponent(roomMatch[1]);
        if (!SAFE_ID_RE.test(roomId)) {
          sendError(res, 400, 'INVALID_ROOM_ID', 'Invalid room id');
          return true;
        }
        if (method === 'GET') {
          const seat = parsedUrl.searchParams.has('seat')
            ? parsedUrl.searchParams.get('seat')
            : undefined;
          const viewPayload = roomManager.getRoomView(roomId, seat);
          if (!viewPayload) {
            sendError(res, 404, 'ROOM_NOT_FOUND', `Room "${roomId}" not found or expired`);
            return true;
          }
          sendJson(res, 200, viewPayload);
          return true;
        }
        if (method === 'DELETE') {
          const deleted = roomManager.deleteRoom(roomId);
          if (!deleted) {
            sendError(res, 404, 'ROOM_NOT_FOUND', `Room "${roomId}" not found`);
            return true;
          }
          sendJson(res, 200, { deleted: true, ok: true, roomId });
          return true;
        }
        sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed', { Allow: 'GET, DELETE, OPTIONS' });
        return true;
      }

      sendError(res, 404, 'NOT_FOUND', 'Unknown node-arena endpoint');
      return true;
    } catch (err) {
      const status = mapDomainErrorStatus(err);
      const code = typeof err?.code === 'string' ? err.code : 'INTERNAL_ERROR';
      const msg = status === 500
        ? 'Internal server error'
        : redactPathLeaks(err?.message || 'Request failed');
      sendError(res, status, code, msg);
      return true;
    }
  };
}
