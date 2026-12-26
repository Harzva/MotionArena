/**
 * MotionArena Top-8 · Slice S4 (Media)
 * HTTP Route Plugin for /api/top8/media/*
 * Zero external npm dependencies (pure Node.js ESM).
 */

import path from "node:path";
import {
  DEFAULT_REPO_ROOT,
  MAX_REPLAY_BYTES,
  buildCuratedReplaysFromTraces,
  detectHighlights,
  normalizeModelName,
  sanitizeReplayForWire,
  validateReplaySize
} from "./highlight-detector.mjs";

const PREFIX = "/api/top8/media";
const VERSION = "1.0.0";
const ENDPOINTS = Object.freeze([
  "GET /api/top8/media/health",
  "GET /api/top8/media/replays",
  "GET /api/top8/media/replays/:matchId",
  "POST /api/top8/media/highlights",
  "GET /api/top8/media/power-cards",
  "GET /api/top8/media/offline-queue"
]);

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Length", Buffer.byteLength(body, "utf8"));
  res.end(body);
}

function resolveUrl(req, url) {
  if (url && typeof url.pathname === "string") {
    return url;
  }
  const raw = typeof url === "string" ? url : (req?.url || "/");
  try {
    return new URL(raw, "http://127.0.0.1");
  } catch {
    return new URL("/", "http://127.0.0.1");
  }
}

function readBodyWithCap(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;

    const declaredLen = Number(req.headers?.["content-length"]);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
      // Drain safely without buffering oversized body into memory.
      req.resume();
      const err = new Error(`Request body (${declaredLen} bytes) exceeds hard cap (${maxBytes} bytes).`);
      err.code = "REPLAY_TOO_LARGE";
      err.status = 413;
      err.bytes = declaredLen;
      err.max_bytes = maxBytes;
      resolve({ ok: false, error: err });
      return;
    }

    req.on("data", (chunk) => {
      if (aborted) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.byteLength;
      if (total > maxBytes) {
        aborted = true;
        chunks.length = 0;
        req.resume();
        const err = new Error(`Request body (${total}+ bytes) exceeds hard cap (${maxBytes} bytes).`);
        err.code = "REPLAY_TOO_LARGE";
        err.status = 413;
        err.bytes = total;
        err.max_bytes = maxBytes;
        resolve({ ok: false, error: err });
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      if (aborted) return;
      resolve({ ok: true, buffer: Buffer.concat(chunks) });
    });

    req.on("error", (err) => {
      if (aborted) return;
      reject(err);
    });
  });
}

async function tryImportSibling(specifier) {
  try {
    return await import(specifier);
  } catch (err) {
    return { __missing: true, message: err?.message || "Module unavailable" };
  }
}

function buildReplaySummary(replay, highlights) {
  const byteSize = Buffer.byteLength(JSON.stringify(replay), "utf8");
  return {
    match_id: replay.match_id,
    game_id: replay.game_id,
    game_name_zh: replay.game_name_zh || replay.game_id,
    title_zh: replay.title_zh || replay.match_id,
    clock_mode: replay.clock_mode || "tactical_clock",
    rule_semver: replay.rule_semver,
    tier: replay.tier,
    seed: replay.seed,
    verified_official: replay.verified_official,
    cost_hud_allowed: replay.cost_hud_allowed,
    watermark: replay.watermark,
    winner_seat: replay.winner_seat ?? null,
    frame_count: replay.frames.length,
    byte_size: byteSize,
    seats: replay.seats,
    hud: replay.hud,
    peak_swing: highlights.peak_swing,
    human_upset_detected: highlights.human_upset_detected,
    duration_sec: highlights.duration_sec,
    source_trace: replay.source_trace || null
  };
}

/**
 * Create MotionArena Top-8 S4 Media HTTP route handler.
 * Per CONTRACT.md 2.3: returns async (req, res, url) => boolean.
 */
export function createTop8Routes(ctx = {}) {
  const repoRoot = path.resolve(ctx.repoRoot || DEFAULT_REPO_ROOT);
  const leaderboardPath = ctx.leaderboardPath
    ? path.resolve(ctx.leaderboardPath)
    : path.join(repoRoot, "benchmark", "leaderboard.json");
  const maxReplayBytes = Number.isFinite(ctx.maxReplayBytes) && ctx.maxReplayBytes > 0
    ? Math.min(ctx.maxReplayBytes, MAX_REPLAY_BYTES)
    : MAX_REPLAY_BYTES;

  let cachedReplays = null;
  let cachedPowerCards = null;

  function getCuratedReplays() {
    if (Array.isArray(ctx.replays)) {
      return ctx.replays.map((r) => sanitizeReplayForWire(r));
    }
    if (!cachedReplays) {
      cachedReplays = buildCuratedReplaysFromTraces(repoRoot).map((r) => sanitizeReplayForWire(r));
    }
    return cachedReplays;
  }

  return async function handleMediaRoute(req, res, url) {
    const parsedUrl = resolveUrl(req, url);
    const pathname = parsedUrl.pathname || "/";

    if (pathname !== PREFIX && !pathname.startsWith(`${PREFIX}/`)) {
      return false;
    }

    const method = String(req?.method || "GET").toUpperCase();
    if (method === "OPTIONS") {
      setCorsHeaders(res);
      res.statusCode = 204;
      res.end();
      return true;
    }

    const subPath = pathname.slice(PREFIX.length) || "/";

    try {
      // GET /api/top8/media/health
      if (subPath === "/health") {
        if (method !== "GET") {
          sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["GET"] });
          return true;
        }
        const [powerMod, offlineMod] = await Promise.all([
          tryImportSibling("./arena-power-card.mjs"),
          tryImportSibling("./offline-worker-30fps.mjs")
        ]);
        sendJson(res, 200, {
          ok: true,
          slice: "media",
          version: VERSION,
          max_replay_bytes: maxReplayBytes,
          endpoints: ENDPOINTS,
          modules: {
            highlight_detector: true,
            arena_power_card: !powerMod.__missing,
            offline_worker_30fps: !offlineMod.__missing
          }
        });
        return true;
      }

      // GET /api/top8/media/replays
      if (subPath === "/replays" || subPath === "/replays/") {
        if (method !== "GET") {
          sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["GET"] });
          return true;
        }
        const replays = getCuratedReplays();
        const summaries = replays.map((r) => {
          const hl = detectHighlights(r, { strict: true, maxBytes: maxReplayBytes });
          return buildReplaySummary(r, hl);
        });
        sendJson(res, 200, {
          ok: true,
          count: summaries.length,
          max_replay_bytes: maxReplayBytes,
          replays: summaries
        });
        return true;
      }

      // GET /api/top8/media/replays/:matchId
      if (subPath.startsWith("/replays/")) {
        if (method !== "GET") {
          sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["GET"] });
          return true;
        }
        const matchId = decodeURIComponent(subPath.slice("/replays/".length)).replace(/\/+$/, "");
        if (!matchId || matchId.includes("/") || matchId.includes("..")) {
          sendJson(res, 400, { ok: false, error: "INVALID_MATCH_ID" });
          return true;
        }
        const replays = getCuratedReplays();
        const replay = replays.find((r) => r.match_id === matchId);
        if (!replay) {
          sendJson(res, 404, { ok: false, error: "REPLAY_NOT_FOUND", match_id: matchId });
          return true;
        }
        const safeReplay = sanitizeReplayForWire(replay);
        const highlights = detectHighlights(safeReplay, { strict: true, maxBytes: maxReplayBytes });
        sendJson(res, 200, {
          ok: true,
          replay: safeReplay,
          highlights,
          hud_policy: safeReplay.hud,
          byte_size: Buffer.byteLength(JSON.stringify(safeReplay), "utf8")
        });
        return true;
      }

      // POST /api/top8/media/highlights
      if (subPath === "/highlights") {
        if (method !== "POST") {
          sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["POST"] });
          return true;
        }
        const bodyResult = await readBodyWithCap(req, maxReplayBytes);
        if (!bodyResult.ok) {
          sendJson(res, 413, {
            ok: false,
            error: "REPLAY_TOO_LARGE",
            message: bodyResult.error.message,
            bytes: bodyResult.error.bytes,
            max_bytes: maxReplayBytes
          });
          return true;
        }
        const rawText = bodyResult.buffer.toString("utf8").trim();
        if (!rawText) {
          sendJson(res, 400, { ok: false, error: "EMPTY_BODY", message: "Expected JSON match_replay.json body." });
          return true;
        }

        let parsed;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          sendJson(res, 400, { ok: false, error: "INVALID_JSON", message: "Request body is not valid JSON." });
          return true;
        }

        // Accept either raw match_replay.json directly or { replay: {...} } wrapper.
        const candidate = parsed && typeof parsed === "object" && parsed.replay && !parsed.schema
          ? parsed.replay
          : parsed;

        const sizeCheck = validateReplaySize(bodyResult.buffer, { maxBytes: maxReplayBytes });
        if (!sizeCheck.ok) {
          sendJson(res, 413, {
            ok: false,
            error: "REPLAY_TOO_LARGE",
            message: sizeCheck.reason,
            bytes: sizeCheck.bytes,
            max_bytes: sizeCheck.max_bytes
          });
          return true;
        }

        const safeReplay = sanitizeReplayForWire(candidate);
        const highlights = detectHighlights(candidate, {
          strict: true,
          maxBytes: maxReplayBytes,
          rawBytes: bodyResult.buffer
        });

        sendJson(res, 200, {
          ok: true,
          replay: safeReplay,
          highlights,
          hud_policy: safeReplay.hud
        });
        return true;
      }

      // GET /api/top8/media/power-cards
      if (subPath === "/power-cards") {
        if (method !== "GET") {
          sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["GET"] });
          return true;
        }
        const powerMod = await tryImportSibling("./arena-power-card.mjs");
        if (powerMod.__missing || typeof powerMod.computeArenaPowerCards !== "function") {
          sendJson(res, 503, {
            ok: false,
            error: "MODULE_UNAVAILABLE",
            module: "arena-power-card.mjs",
            message: powerMod.message || "computeArenaPowerCards export missing"
          });
          return true;
        }
        if (!cachedPowerCards || ctx.disableCache) {
          cachedPowerCards = powerMod.computeArenaPowerCards(leaderboardPath);
        }
        const modelQuery = parsedUrl.searchParams.get("model");
        if (modelQuery && modelQuery.trim()) {
          const needleRaw = modelQuery.trim().toLowerCase();
          const needleNorm = normalizeModelName(modelQuery.trim()).toLowerCase();
          const filtered = cachedPowerCards.cards.filter((c) => {
            const id = String(c.model_id || "").toLowerCase();
            const name = String(c.display_name || "").toLowerCase();
            return id === needleNorm || name === needleNorm || id.includes(needleRaw) || name.includes(needleRaw);
          });
          sendJson(res, 200, {
            ok: true,
            ...cachedPowerCards,
            filter_model: modelQuery.trim(),
            card_count: filtered.length,
            cards: filtered
          });
          return true;
        }
        sendJson(res, 200, {
          ok: true,
          ...cachedPowerCards,
          card_count: cachedPowerCards.cards.length
        });
        return true;
      }

      // GET /api/top8/media/offline-queue
      if (subPath === "/offline-queue") {
        if (method !== "GET") {
          sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["GET"] });
          return true;
        }
        const offlineMod = await tryImportSibling("./offline-worker-30fps.mjs");
        if (offlineMod.__missing || typeof offlineMod.buildDailyTop20Queue !== "function") {
          sendJson(res, 503, {
            ok: false,
            error: "MODULE_UNAVAILABLE",
            module: "offline-worker-30fps.mjs",
            message: offlineMod.message || "buildDailyTop20Queue export missing"
          });
          return true;
        }
        const replays = getCuratedReplays();
        const items = replays.map((r) => ({
          replay: r,
          highlights: detectHighlights(r, { strict: true, maxBytes: maxReplayBytes })
        }));
        const capParam = parsedUrl.searchParams.get("cap");
        const opts = {};
        if (capParam !== null && capParam.trim() !== "") {
          const parsedCap = Number(capParam);
          if (Number.isFinite(parsedCap) && parsedCap >= 1) {
            opts.daily_cap = Math.min(20, Math.floor(parsedCap));
          }
        }
        const queue = offlineMod.buildDailyTop20Queue(items, opts);
        sendJson(res, 200, {
          ok: true,
          ...queue,
          config: offlineMod.OFFLINE_CONFIG || null
        });
        return true;
      }

      sendJson(res, 404, {
        ok: false,
        error: "NOT_FOUND",
        path: pathname,
        endpoints: ENDPOINTS
      });
      return true;
    } catch (err) {
      const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
      sendJson(res, status, {
        ok: false,
        error: err?.code || "INTERNAL_ERROR",
        message: err?.message || "Unexpected error in media route handler.",
        ...(err?.bytes !== undefined ? { bytes: err.bytes, max_bytes: err.max_bytes } : {})
      });
      return true;
    }
  };
}
