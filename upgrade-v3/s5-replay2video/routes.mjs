/**
 * MotionArena M3 (s5-replay2video) — HTTP Route Plugin for /api/v3/media/*
 * Zero external npm dependencies (pure Node.js ESM stdlib).
 *
 * Contract: export function createV3Routes(ctx = {}) -> async (req, res, url) => boolean
 * Returns true if request pathname is handled under /api/v3/media/*, false otherwise.
 */

import fs from "node:fs";
import path from "node:path";
import { createL2Queue, evaluateTierGate, redactPrivateText } from "./l2-queue.mjs";
import {
  DEFAULT_VIDEOS_DIR,
  isValidSlug,
  loadCatalog,
  resolveMediaAsset,
  sanitizePublicValue,
  sanitizeString
} from "./media-catalog.mjs";

const PREFIX = "/api/v3/media";
const VERSION = "3.0.0";
const DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

const ENDPOINTS = Object.freeze([
  "GET /api/v3/media/health",
  "GET /api/v3/media/catalog",
  "POST /api/v3/media/card",
  "POST /api/v3/media/highlights",
  "POST /api/v3/media/lint-copy",
  "GET /api/v3/media/queue",
  "POST /api/v3/media/queue",
  "GET /api/v3/media/queue/:jobId",
  "POST /api/v3/media/queue/:jobId/qa",
  "DELETE /api/v3/media/queue/:jobId",
  "GET /api/v3/media/video/:slug",
  "GET /api/v3/media/poster/:slug",
  "GET /api/v3/media/contact-sheet/:slug",
  "GET /api/v3/media/cover-240/:slug"
]);

function applyCorsHeaders(req, res, corsOrigin) {
  const originHeader = typeof req?.headers?.origin === "string" ? req.headers.origin.trim() : "";
  const hostHeader = typeof req?.headers?.host === "string" ? req.headers.host.trim() : "";

  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Vary", "Origin");

  if (typeof corsOrigin === "string" && corsOrigin.trim()) {
    res.setHeader("Access-Control-Allow-Origin", corsOrigin.trim());
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Idempotency-Key, X-Client-Id");
    res.setHeader("Access-Control-Expose-Headers", "Retry-After, Content-Range, Accept-Ranges");
    return;
  }

  if (Array.isArray(corsOrigin) && originHeader && corsOrigin.includes(originHeader)) {
    res.setHeader("Access-Control-Allow-Origin", originHeader);
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Idempotency-Key, X-Client-Id");
    res.setHeader("Access-Control-Expose-Headers", "Retry-After, Content-Range, Accept-Ranges");
    return;
  }

  if (typeof corsOrigin === "function" && originHeader && corsOrigin(originHeader) === true) {
    res.setHeader("Access-Control-Allow-Origin", originHeader);
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Idempotency-Key, X-Client-Id");
    res.setHeader("Access-Control-Expose-Headers", "Retry-After, Content-Range, Accept-Ranges");
    return;
  }

  // Default: same-origin friendly (echo Origin only when it matches request Host).
  if (originHeader && hostHeader) {
    try {
      const originUrl = new URL(originHeader);
      if (originUrl.host === hostHeader) {
        res.setHeader("Access-Control-Allow-Origin", originHeader);
        res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, DELETE, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Idempotency-Key, X-Client-Id");
        res.setHeader("Access-Control-Expose-Headers", "Retry-After, Content-Range, Accept-Ranges");
      }
    } catch {
      // Malformed Origin header ignored safely.
    }
  }
}

function sendJson(req, res, statusCode, payload, opts = {}) {
  applyCorsHeaders(req, res, opts.corsOrigin);
  if (opts.headers && typeof opts.headers === "object") {
    for (const [k, v] of Object.entries(opts.headers)) {
      res.setHeader(k, v);
    }
  }
  const safePayload = sanitizePublicValue(payload, 0, {
    maxStringLen: opts.maxStringLen || 4096,
    allowKeys: opts.allowKeys
  });
  const body = JSON.stringify(safePayload);
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Length", Buffer.byteLength(body, "utf8"));
  res.end(body);
}

function sendSvg(req, res, statusCode, svgString, opts = {}) {
  applyCorsHeaders(req, res, opts.corsOrigin);
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Length", Buffer.byteLength(svgString, "utf8"));
  res.end(svgString);
}

function resolveUrl(req, url) {
  if (url && typeof url.pathname === "string") return url;
  const raw = typeof url === "string" ? url : (req?.url || "/");
  try {
    return new URL(raw, "http://127.0.0.1");
  } catch {
    return new URL("/", "http://127.0.0.1");
  }
}

function extractRawPathname(req, parsedUrl) {
  const raw = typeof req?.url === "string" ? req.url : (parsedUrl?.pathname || "/");
  const qIdx = raw.indexOf("?");
  const noQuery = qIdx >= 0 ? raw.slice(0, qIdx) : raw;
  // Handle full URLs if a caller passed http://host/api/...
  if (/^https?:\/\//i.test(noQuery)) {
    try {
      return new URL(noQuery).pathname;
    } catch {
      return parsedUrl?.pathname || "/";
    }
  }
  return noQuery;
}

function readBodyWithCap(req, maxBytes) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const declaredLen = Number(req?.headers?.["content-length"]);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
      req.resume?.();
      settled = true;
      resolve({
        ok: false,
        status: 413,
        code: "PAYLOAD_TOO_LARGE",
        message: `Request body exceeds ${maxBytes} byte limit.`
      });
      return;
    }

    req.on("data", (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.byteLength;
      if (total > maxBytes) {
        settled = true;
        chunks.length = 0;
        req.resume?.();
        resolve({
          ok: false,
          status: 413,
          code: "PAYLOAD_TOO_LARGE",
          message: `Request body exceeds ${maxBytes} byte limit.`
        });
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve({ ok: true, buffer: Buffer.concat(chunks) });
    });

    req.on("error", () => {
      if (settled) return;
      settled = true;
      resolve({
        ok: false,
        status: 400,
        code: "BODY_READ_ERROR",
        message: "Failed to read request body."
      });
    });
  });
}

async function readJsonBody(req, maxBytes, { allowEmpty = false } = {}) {
  const raw = await readBodyWithCap(req, maxBytes);
  if (!raw.ok) return raw;
  const text = raw.buffer.toString("utf8").trim();
  if (!text) {
    if (allowEmpty) return { ok: true, data: {} };
    return { ok: false, status: 400, code: "EMPTY_BODY", message: "Expected a JSON request body." };
  }
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object") {
      return { ok: false, status: 400, code: "INVALID_JSON", message: "JSON body must be an object or array." };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, status: 400, code: "INVALID_JSON", message: "Malformed JSON in request body." };
  }
}

async function tryImportSibling(specifier) {
  try {
    return await import(specifier);
  } catch {
    return null;
  }
}

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractClientIp(req) {
  const remote = req?.socket?.remoteAddress || req?.connection?.remoteAddress || "";
  return String(remote || "unknown").replace(/^::ffff:/, "");
}

function extractSlugFromRawAndDecoded(rawSubPath, prefix) {
  const rawSegment = rawSubPath.slice(prefix.length);
  if (!rawSegment || rawSegment.includes("/") || rawSegment.includes("\\") || rawSegment.includes("..")) {
    return { ok: false };
  }
  // Reject encoded slash/backslash/dot/null traversal attempts before decoding too.
  if (/%2f|%5c|%2e|%00/i.test(rawSegment)) {
    return { ok: false };
  }
  let decoded;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    return { ok: false };
  }
  if (!isValidSlug(decoded)) {
    return { ok: false };
  }
  return { ok: true, slug: decoded };
}

function parseByteRange(rangeHeader, fileSize) {
  if (typeof rangeHeader !== "string" || !rangeHeader.trim()) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return { invalid: true };
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return { invalid: true };

  let start;
  let end;
  if (!startStr && endStr) {
    const suffix = Number(endStr);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { invalid: true };
    start = Math.max(0, fileSize - suffix);
    end = fileSize - 1;
  } else if (startStr && !endStr) {
    start = Number(startStr);
    end = fileSize - 1;
  } else {
    start = Number(startStr);
    end = Number(endStr);
  }

  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end < start ||
    start >= fileSize
  ) {
    return { invalid: true };
  }

  return {
    invalid: false,
    start,
    end: Math.min(end, fileSize - 1)
  };
}

function streamMediaAsset(req, res, asset, { corsOrigin, supportRange = false, method = "GET" } = {}) {
  applyCorsHeaders(req, res, corsOrigin);
  res.setHeader("Content-Type", asset.contentType);
  res.setHeader("Cache-Control", "public, max-age=300");
  if (supportRange) {
    res.setHeader("Accept-Ranges", "bytes");
  }

  if (supportRange && req?.headers?.range) {
    const range = parseByteRange(req.headers.range, asset.size);
    if (range?.invalid) {
      res.statusCode = 416;
      res.setHeader("Content-Range", `bytes */${asset.size}`);
      res.setHeader("Content-Length", "0");
      res.end();
      return;
    }
    if (range) {
      const chunkLen = range.end - range.start + 1;
      res.statusCode = 206;
      res.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${asset.size}`);
      res.setHeader("Content-Length", String(chunkLen));
      if (method === "HEAD") {
        res.end();
        return;
      }
      const stream = fs.createReadStream(asset.filePath, { start: range.start, end: range.end });
      stream.on("error", () => {
        if (!res.headersSent) {
          res.statusCode = 500;
          res.end();
        } else {
          res.destroy();
        }
      });
      res.on("close", () => stream.destroy());
      stream.pipe(res);
      return;
    }
  }

  res.statusCode = 200;
  res.setHeader("Content-Length", String(asset.size));
  if (method === "HEAD") {
    res.end();
    return;
  }
  const stream = fs.createReadStream(asset.filePath);
  stream.on("error", () => {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.end();
    } else {
      res.destroy();
    }
  });
  res.on("close", () => stream.destroy());
  stream.pipe(res);
}

/**
 * Built-in $0-server-CPU 6-axis Codex Gray SVG fallback used ONLY when
 * ./arena-power-card.mjs is not yet present on disk.
 * Strictly pure-white #FFFFFF / Codex Gray #F9F9F9 / Charcoal #202123.
 */
function buildFallbackPowerCard(body = {}) {
  const modelId = sanitizeString(body.model_id || body.model || "Arena Model", 64) || "Arena Model";
  const matchId = sanitizeString(body.match_id || "", 64) || null;
  const archetype = sanitizeString(body.archetype_zh || "Six-Axis Snapshot", 32);

  const axisDefs = [
    { key: "elo_skill", label: "综合 Elo", score: 72 },
    { key: "win_efficiency", label: "单胜性价比", score: 76 },
    { key: "peak_latency", label: "极限延迟", score: 68 },
    { key: "comeback_rate", label: "逆风翻盘", score: 64 },
    { key: "giant_slayer", label: "屠龙指数", score: 70 },
    { key: "rule_compliance", label: "规则合规", score: 92 }
  ];

  const inputAxes = body.axes && typeof body.axes === "object" ? body.axes : {};
  const axes = axisDefs.map((def) => {
    const rawVal = inputAxes[def.key];
    const num = typeof rawVal === "object" && rawVal ? Number(rawVal.score) : Number(rawVal);
    const hasCustom = Number.isFinite(num);
    const clamped = hasCustom ? Math.max(0, Math.min(100, Math.round(num * 10) / 10)) : def.score;
    return {
      key: def.key,
      label_zh: def.label,
      score: clamped,
      has_data: hasCustom
    };
  });

  const cx = 220;
  const cy = 228;
  const maxR = 112;
  const angles = axes.map((_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / 6);
  const pt = (r, idx) => [
    Math.round((cx + r * Math.cos(angles[idx])) * 10) / 10,
    Math.round((cy + r * Math.sin(angles[idx])) * 10) / 10
  ];
  const poly = (rFn) => angles.map((_, i) => pt(rFn(i), i).join(",")).join(" ");

  const rings = [0.25, 0.5, 0.75, 1]
    .map((f) => `<polygon points="${poly(() => maxR * f)}" fill="none" stroke="#E2E4E7" stroke-width="1"/>`)
    .join("");
  const spokes = angles
    .map((_, i) => {
      const [x, y] = pt(maxR, i);
      return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#E2E4E7" stroke-width="1"/>`;
    })
    .join("");
  const dataPoly = poly((i) => (axes[i].score / 100) * maxR);
  const dots = axes
    .map((a, i) => {
      const [x, y] = pt((a.score / 100) * maxR, i);
      return `<circle cx="${x}" cy="${y}" r="4" fill="#191C1D"/>`;
    })
    .join("");
  const labels = axes
    .map((a, i) => {
      const [x, y] = pt(maxR + 30, i);
      return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif" font-size="12" fill="#4E5052">${escapeXml(a.label_zh)} ${a.score}</text>`;
    })
    .join("");

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="440" viewBox="0 0 440 440" role="img" aria-label="ARENA POWER ${escapeXml(modelId)}">`,
    `<rect width="440" height="440" rx="16" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="1.5"/>`,
    `<rect x="20" y="20" width="400" height="64" rx="10" fill="#F9F9F9"/>`,
    `<text x="36" y="46" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif" font-size="11" font-weight="600" letter-spacing="1.2" fill="#646669">ARENA POWER · $0 SVG</text>`,
    `<text x="36" y="70" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif" font-size="20" font-weight="700" fill="#202123">${escapeXml(modelId)}</text>`,
    `<text x="404" y="68" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif" font-size="12" fill="#646669">${escapeXml(archetype)}</text>`,
    rings,
    spokes,
    `<polygon points="${dataPoly}" fill="#191C1D" fill-opacity="0.12" stroke="#191C1D" stroke-width="2"/>`,
    dots,
    labels,
    `<text x="220" y="410" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif" font-size="11" fill="#646669">MotionArena · Zero Server CPU · Six-Axis Power Card${matchId ? ` · ${escapeXml(matchId)}` : ""}</text>`,
    `</svg>`
  ].join("");

  return {
    generator: "builtin_fallback",
    model_id: modelId,
    axes,
    svg
  };
}

/**
 * Create MotionArena v3 Media HTTP Route Plugin (/api/v3/media/*).
 * @param {object} [ctx]
 * @returns {Promise<boolean> | function(req, res, url): Promise<boolean>}
 */
export function createV3Routes(ctx = {}) {
  const videosDir = path.resolve(ctx.videosDir || DEFAULT_VIDEOS_DIR);
  const maxBodyBytes = Number.isFinite(ctx.maxBodyBytes) && ctx.maxBodyBytes > 0
    ? Math.floor(ctx.maxBodyBytes)
    : DEFAULT_MAX_BODY_BYTES;
  const corsOrigin = ctx.corsOrigin;

  const queue = createL2Queue({
    videosDir,
    stateFile: ctx.stateFile,
    rateLimitMax: ctx.rateLimitMax,
    rateLimitWindowMs: ctx.rateLimitWindowMs,
    maxConcurrent: ctx.maxConcurrent,
    maxJobsRetained: ctx.maxJobsRetained,
    renderJobFn: ctx.renderJobFn,
    nowFn: ctx.nowFn
  });

  return async function handleV3MediaRoute(req, res, url) {
    const parsedUrl = resolveUrl(req, url);
    const pathname = parsedUrl.pathname || "/";
    const rawPathname = extractRawPathname(req, parsedUrl);

    const isMediaPath =
      pathname === PREFIX ||
      pathname.startsWith(`${PREFIX}/`) ||
      rawPathname === PREFIX ||
      rawPathname.startsWith(`${PREFIX}/`);
    if (!isMediaPath) {
      return false;
    }

    const method = String(req?.method || "GET").toUpperCase();
    if (method === "OPTIONS") {
      applyCorsHeaders(req, res, corsOrigin);
      res.statusCode = 204;
      res.end();
      return true;
    }

    // Immediately reject path traversal encoded or literal segments under /api/v3/media/*.
    if (
      rawPathname.includes("..") ||
      rawPathname.includes("\\") ||
      /%2e%2e|%2f|%5c|%00/i.test(rawPathname)
    ) {
      sendJson(req, res, 400, {
        ok: false,
        error: "INVALID_PATH",
        message: "Path traversal segments are not allowed."
      }, { corsOrigin });
      return true;
    }

    const subPath = pathname.slice(PREFIX.length) || "/";
    const rawSubPath = rawPathname.startsWith(PREFIX)
      ? (rawPathname.slice(PREFIX.length) || "/")
      : subPath;

    try {
      // GET /api/v3/media/health
      if (subPath === "/health") {
        if (method !== "GET") {
          sendJson(req, res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["GET"] }, { corsOrigin });
          return true;
        }
        const [hlMod, cardMod, lintMod, adapterMod] = await Promise.all([
          tryImportSibling("./highlight-detector.mjs"),
          tryImportSibling("./arena-power-card.mjs"),
          tryImportSibling("./copy-linter.mjs"),
          tryImportSibling("./replay-v2-adapter.mjs")
        ]);
        const catalog = loadCatalog(videosDir, { normalizeModelName: lintMod?.normalizeModelName });
        sendJson(req, res, 200, {
          ok: true,
          slice: "s5-replay2video",
          version: VERSION,
          max_body_bytes: maxBodyBytes,
          endpoints: ENDPOINTS,
          modules: {
            highlight_detector: Boolean(hlMod),
            arena_power_card: Boolean(cardMod),
            copy_linter: Boolean(lintMod),
            replay_v2_adapter: Boolean(adapterMod)
          },
          catalog_ready: catalog.source_ready,
          catalog_count: catalog.count,
          queue_summary: queue.summary()
        }, { corsOrigin });
        return true;
      }

      // GET /api/v3/media/catalog
      if (subPath === "/catalog" || subPath === "/catalog/") {
        if (method !== "GET") {
          sendJson(req, res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["GET"] }, { corsOrigin });
          return true;
        }
        const lintMod = await tryImportSibling("./copy-linter.mjs");
        const catalog = loadCatalog(videosDir, { normalizeModelName: lintMod?.normalizeModelName });
        sendJson(req, res, 200, catalog, { corsOrigin });
        return true;
      }

      // POST /api/v3/media/card  ($0-server-CPU client-side SVG 6-axis ARENA POWER card)
      if (subPath === "/card") {
        if (method !== "POST") {
          sendJson(req, res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["POST"] }, { corsOrigin });
          return true;
        }
        const bodyRes = await readJsonBody(req, maxBodyBytes, { allowEmpty: true });
        if (!bodyRes.ok) {
          sendJson(req, res, bodyRes.status, { ok: false, error: bodyRes.code, message: bodyRes.message }, { corsOrigin });
          return true;
        }
        const body = bodyRes.data;
        const cardMod = await tryImportSibling("./arena-power-card.mjs");
        let generator = "builtin_fallback";
        let axes = null;
        let svg = null;
        let modelId = sanitizeString(body.model_id || body.model || "Arena Model", 64) || "Arena Model";

        if (cardMod && typeof cardMod.renderArenaPowerCardSvg === "function") {
          try {
            let computed = null;
            if (typeof cardMod.computeSixAxes === "function") {
              computed = cardMod.computeSixAxes(body.card || body);
              axes = computed?.axes || computed || null;
              if (computed?.model_id) modelId = sanitizeString(computed.model_id, 64);
            }
            const rendered = cardMod.renderArenaPowerCardSvg(
              computed || body.card || body,
              { theme: body.theme === "dark" ? "dark" : "light", width: body.width, height: body.height }
            );
            if (typeof rendered === "string" && rendered.includes("<svg")) {
              svg = rendered;
              generator = "arena-power-card.mjs";
            } else if (rendered && typeof rendered.svg === "string" && rendered.svg.includes("<svg")) {
              svg = rendered.svg;
              axes = axes || rendered.axes || null;
              generator = "arena-power-card.mjs";
            }
          } catch {
            // Fall through cleanly to zero-cost builtin SVG fallback.
          }
        }

        if (!svg) {
          const fb = buildFallbackPowerCard(body);
          generator = fb.generator;
          axes = fb.axes;
          svg = fb.svg;
          modelId = fb.model_id;
        }

        const wantRawSvg = parsedUrl.searchParams.get("format") === "svg"
          || String(req?.headers?.accept || "").includes("image/svg+xml");
        if (wantRawSvg) {
          sendSvg(req, res, 200, svg, { corsOrigin });
          return true;
        }

        const safeFileSlug = modelId.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "arena-card";
        sendJson(req, res, 200, {
          ok: true,
          server_cpu_cost: 0,
          tier_requirement: "none_free_l0",
          generator,
          model_id: modelId,
          filename: `${safeFileSlug}-arena-power.svg`,
          axes: sanitizePublicValue(axes),
          svg_spec: {
            width: 440,
            height: 440,
            axis_count: 6,
            palette: "codex-gray-light",
            mime_type: "image/svg+xml"
          },
          svg
        }, {
          corsOrigin,
          maxStringLen: 256 * 1024,
          allowKeys: new Set(["filename", "svg"])
        });
        return true;
      }

      // POST /api/v3/media/highlights
      if (subPath === "/highlights") {
        if (method !== "POST") {
          sendJson(req, res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["POST"] }, { corsOrigin });
          return true;
        }
        const bodyRes = await readJsonBody(req, maxBodyBytes);
        if (!bodyRes.ok) {
          sendJson(req, res, bodyRes.status, { ok: false, error: bodyRes.code, message: bodyRes.message }, { corsOrigin });
          return true;
        }
        const hlMod = await tryImportSibling("./highlight-detector.mjs");
        if (!hlMod || typeof hlMod.detectTopHighlights !== "function") {
          sendJson(req, res, 503, {
            ok: false,
            error: "MODULE_UNAVAILABLE",
            message: "highlight-detector.mjs is not currently available."
          }, { corsOrigin });
          return true;
        }
        const adapterMod = await tryImportSibling("./replay-v2-adapter.mjs");
        const body = bodyRes.data;
        let replayV2 = null;

        if (typeof body.jsonl === "string" && adapterMod?.parseReplayJsonl) {
          replayV2 = adapterMod.parseReplayJsonl(body.jsonl);
        } else if (body.replay && typeof body.replay === "object") {
          replayV2 = adapterMod?.normalizeToReplayV2 ? adapterMod.normalizeToReplayV2(body.replay) : body.replay;
        } else {
          replayV2 = adapterMod?.normalizeToReplayV2 ? adapterMod.normalizeToReplayV2(body) : body;
        }

        const events = Array.isArray(replayV2?.events) ? replayV2.events : [];
        if (events.length === 0) {
          sendJson(req, res, 400, {
            ok: false,
            error: "MISSING_EVENTS",
            message: "Submitted match_replay.v2 payload must contain a non-empty events array (or jsonl string)."
          }, { corsOrigin });
          return true;
        }

        const requestedTopN = Number.isInteger(body.top_k ?? body.top_n)
          ? Math.max(1, Math.min(5, body.top_k ?? body.top_n))
          : 3;
        const requestedDurationSec = Number.isFinite(Number(body.duration_s ?? body.durationSec))
          && Number(body.duration_s ?? body.durationSec) > 0
          ? Number(body.duration_s ?? body.durationSec)
          : 15;

        const hlResult = hlMod.detectTopHighlights(replayV2, {
          topN: requestedTopN,
          durationSec: requestedDurationSec
        });
        const captureInfo = typeof hlMod.determineCaptureMode === "function"
          ? hlMod.determineCaptureMode(replayV2.meta || body.meta || {}, events)
          : { capture_mode: hlResult?.capture_mode || "deterministic_resim", reason: hlResult?.reason || "default" };
        const flatCaptureMode = typeof captureInfo === "string"
          ? captureInfo
          : (captureInfo?.capture_mode || captureInfo?.mode || hlResult?.capture_mode || "deterministic_resim");
        const flatHighlights = Array.isArray(hlResult)
          ? hlResult
          : (Array.isArray(hlResult?.highlights) ? hlResult.highlights : []);
        const clipPlan = typeof hlMod.buildClipPlan === "function"
          ? hlMod.buildClipPlan(replayV2, hlResult, { durationSec: requestedDurationSec })
          : null;

        sendJson(req, res, 200, {
          ok: true,
          capture_mode: flatCaptureMode,
          capture_mode_reason: sanitizeString(captureInfo?.reason || hlResult?.reason || "", 240) || null,
          capture_mode_meta: sanitizePublicValue(captureInfo?.signals ? { signals: captureInfo.signals } : null),
          highlights: sanitizePublicValue(flatHighlights),
          top_swing: sanitizePublicValue(hlResult?.top_swing ?? null),
          min_separation: Number.isFinite(hlResult?.min_separation) ? hlResult.min_separation : null,
          telemetry_series: sanitizePublicValue(hlResult?.telemetry_series ?? []),
          match_id: sanitizeString(hlResult?.match_id || replayV2?.meta?.match_id || "unknown", 80),
          game_id: sanitizeString(hlResult?.game_id || replayV2?.meta?.game_id || "unknown", 80),
          ...(clipPlan ? { clip_plan: sanitizePublicValue(clipPlan) } : {}),
          event_count: events.length
        }, { corsOrigin });
        return true;
      }

      // POST /api/v3/media/lint-copy
      if (subPath === "/lint-copy") {
        if (method !== "POST") {
          sendJson(req, res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["POST"] }, { corsOrigin });
          return true;
        }
        const bodyRes = await readJsonBody(req, maxBodyBytes);
        if (!bodyRes.ok) {
          sendJson(req, res, bodyRes.status, { ok: false, error: bodyRes.code, message: bodyRes.message }, { corsOrigin });
          return true;
        }
        const lintMod = await tryImportSibling("./copy-linter.mjs");
        if (!lintMod || typeof lintMod.lintVideoCopy !== "function") {
          sendJson(req, res, 503, {
            ok: false,
            error: "MODULE_UNAVAILABLE",
            message: "copy-linter.mjs is not currently available."
          }, { corsOrigin });
          return true;
        }
        const body = bodyRes.data;
        const lintPayload = {
          ...body,
          title: body.title ?? body.title_zh,
          narration: body.narration ?? body.narration_text ?? body.text,
          narrationText: body.narrationText ?? body.narration_text ?? body.text,
          durationSec: body.durationSec ?? body.duration_s ?? 15
        };
        const lintResult = lintMod.lintVideoCopy(lintPayload);
        const durationS = Number.isFinite(Number(lintPayload.durationSec))
          ? Number(lintPayload.durationSec)
          : 15;
        const textForLen = typeof lintPayload.narrationText === "string"
          ? lintPayload.narrationText
          : "";
        const lengthCheck = textForLen && typeof lintMod.validateNarrationLength === "function"
          ? lintMod.validateNarrationLength(textForLen, durationS)
          : null;

        sendJson(req, res, 200, {
          ...sanitizePublicValue(lintResult),
          ...(lengthCheck ? { length_check: sanitizePublicValue(lengthCheck) } : {})
        }, { corsOrigin });
        return true;
      }

      // GET/POST /api/v3/media/queue
      if (subPath === "/queue" || subPath === "/queue/") {
        if (method === "GET") {
          const result = queue.list({
            status: parsedUrl.searchParams.get("status") || "",
            limit: parsedUrl.searchParams.get("limit")
          });
          sendJson(req, res, 200, { ok: true, ...result }, { corsOrigin });
          return true;
        }
        if (method === "POST") {
          const bodyRes = await readJsonBody(req, maxBodyBytes);
          if (!bodyRes.ok) {
            sendJson(req, res, bodyRes.status, { ok: false, error: bodyRes.code, message: bodyRes.message }, { corsOrigin });
            return true;
          }
          const body = bodyRes.data;
          if (Array.isArray(body)) {
            sendJson(req, res, 400, { ok: false, error: "INVALID_PAYLOAD", message: "Request body must be a JSON object." }, { corsOrigin });
            return true;
          }

          // Evaluate tier gate FIRST so l0/free/byok always receive 402/403 client_svg_card guidance.
          const tierGatePre = evaluateTierGate(body);
          if (!tierGatePre.allowed) {
            sendJson(req, res, tierGatePre.status, {
              ok: false,
              error: tierGatePre.code,
              message: tierGatePre.message,
              tier: tierGatePre.tier,
              fallback: tierGatePre.fallback,
              server_cpu_cost: tierGatePre.server_cpu_cost,
              card_endpoint: tierGatePre.card_endpoint
            }, { corsOrigin });
            return true;
          }

          // Pre-enqueue copy compliance check when copy fields exist and copy-linter is installed.
          if (body.narration_text || body.narration || body.narrationText || body.title_zh || body.title || body.voice || body.engine) {
            const lintMod = await tryImportSibling("./copy-linter.mjs");
            if (lintMod && typeof lintMod.lintVideoCopy === "function") {
              const lintRes = lintMod.lintVideoCopy({
                title: body.title ?? body.title_zh ?? "",
                narration: body.narration ?? body.narration_text ?? "",
                narrationText: body.narrationText ?? body.narration_text ?? body.narration ?? "",
                voice: body.voice || "",
                engine: body.engine || "",
                durationSec: body.durationSec ?? body.duration_s ?? 15
              });
              if (lintRes && lintRes.ok === false) {
                sendJson(req, res, 400, {
                  ok: false,
                  error: "COPY_LINT_FAILED",
                  message: "Submission failed copy/voice compliance check before enqueueing.",
                  violations: sanitizePublicValue(lintRes.violations || []),
                  warnings: sanitizePublicValue(lintRes.warnings || [])
                }, { corsOrigin });
                return true;
              }
            }
          }

          const result = queue.enqueue(body, {
            ip: extractClientIp(req),
            clientId: req?.headers?.["x-client-id"] || body.client_id || "",
            idempotencyKey: req?.headers?.["idempotency-key"] ?? body.idempotency_key
          });

          if (!result.ok) {
            const headers = {};
            if (result.status === 429 && Number.isFinite(result.retry_after_s)) {
              headers["Retry-After"] = String(result.retry_after_s);
            }
            sendJson(req, res, result.status, {
              ok: false,
              error: result.code,
              message: result.message,
              ...(result.tier ? { tier: result.tier } : {}),
              ...(result.fallback ? { fallback: result.fallback } : {}),
              ...(result.server_cpu_cost !== undefined ? { server_cpu_cost: result.server_cpu_cost } : {}),
              ...(result.card_endpoint ? { card_endpoint: result.card_endpoint } : {}),
              ...(result.retry_after_s !== undefined ? { retry_after_s: result.retry_after_s } : {}),
              ...(result.limit !== undefined ? { limit: result.limit } : {}),
              ...(result.window_s !== undefined ? { window_s: result.window_s } : {})
            }, { corsOrigin, headers });
            return true;
          }

          sendJson(req, res, result.status, {
            ok: true,
            deduplicated: result.deduplicated,
            job: result.job
          }, { corsOrigin });
          return true;
        }
        sendJson(req, res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["GET", "POST"] }, { corsOrigin });
        return true;
      }

      // /api/v3/media/queue/:jobId/qa and /api/v3/media/queue/:jobId
      if (subPath.startsWith("/queue/")) {
        const restRaw = rawSubPath.slice("/queue/".length);
        if (/%2f|%5c|%2e|%00/i.test(restRaw)) {
          sendJson(req, res, 400, { ok: false, error: "INVALID_JOB_ID", message: "Invalid job_id." }, { corsOrigin });
          return true;
        }
        const rest = subPath.slice("/queue/".length);
        const qaMatch = /^([^/]+)\/qa\/?$/.exec(rest);
        if (qaMatch) {
          if (method !== "POST") {
            sendJson(req, res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["POST"] }, { corsOrigin });
            return true;
          }
          let jobId;
          try {
            jobId = decodeURIComponent(qaMatch[1]);
          } catch {
            sendJson(req, res, 400, { ok: false, error: "INVALID_JOB_ID", message: "Invalid job_id." }, { corsOrigin });
            return true;
          }
          const bodyRes = await readJsonBody(req, maxBodyBytes);
          if (!bodyRes.ok) {
            sendJson(req, res, bodyRes.status, { ok: false, error: bodyRes.code, message: bodyRes.message }, { corsOrigin });
            return true;
          }
          const qaRes = queue.recordQa(jobId, bodyRes.data);
          if (!qaRes.ok) {
            sendJson(req, res, qaRes.status, { ok: false, error: qaRes.code, message: qaRes.message }, { corsOrigin });
            return true;
          }
          sendJson(req, res, qaRes.status, {
            ok: true,
            ...(qaRes.warning ? { warning: qaRes.warning } : {}),
            job: qaRes.job
          }, { corsOrigin });
          return true;
        }

        if (rest.includes("/")) {
          sendJson(req, res, 404, { ok: false, error: "NOT_FOUND", message: "Unknown queue endpoint." }, { corsOrigin });
          return true;
        }

        let jobId;
        try {
          jobId = decodeURIComponent(rest);
        } catch {
          sendJson(req, res, 400, { ok: false, error: "INVALID_JOB_ID", message: "Invalid job_id." }, { corsOrigin });
          return true;
        }

        if (method === "GET") {
          const job = queue.get(jobId);
          if (!job) {
            sendJson(req, res, 404, { ok: false, error: "JOB_NOT_FOUND", message: "Queue job not found." }, { corsOrigin });
            return true;
          }
          sendJson(req, res, 200, { ok: true, job }, { corsOrigin });
          return true;
        }
        if (method === "DELETE") {
          const delRes = queue.cancel(jobId);
          if (!delRes.ok) {
            sendJson(req, res, delRes.status, { ok: false, error: delRes.code, message: delRes.message }, { corsOrigin });
            return true;
          }
          sendJson(req, res, delRes.status, {
            ok: true,
            ...(delRes.already_cancelled ? { already_cancelled: true } : {}),
            job: delRes.job
          }, { corsOrigin });
          return true;
        }
        sendJson(req, res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["GET", "DELETE"] }, { corsOrigin });
        return true;
      }

      // GET/HEAD /api/v3/media/video/:slug  (HTTP Range 206 streaming)
      if (rawSubPath.startsWith("/video/") || subPath.startsWith("/video/")) {
        if (method !== "GET" && method !== "HEAD") {
          sendJson(req, res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["GET", "HEAD"] }, { corsOrigin });
          return true;
        }
        const slugCheck = extractSlugFromRawAndDecoded(rawSubPath, "/video/");
        if (!slugCheck.ok) {
          sendJson(req, res, 400, { ok: false, error: "INVALID_SLUG", message: "Slug must match ^[a-z0-9][a-z0-9_-]{0,63}$." }, { corsOrigin });
          return true;
        }
        const asset = resolveMediaAsset(videosDir, slugCheck.slug, "video");
        if (!asset.ok) {
          sendJson(req, res, asset.status, { ok: false, error: asset.code, message: asset.message }, { corsOrigin });
          return true;
        }
        streamMediaAsset(req, res, asset, { corsOrigin, supportRange: true, method });
        return true;
      }

      // GET/HEAD /api/v3/media/poster/:slug | /contact-sheet/:slug | /cover-240/:slug
      for (const [routePrefix, assetKind] of [
        ["/poster/", "poster"],
        ["/contact-sheet/", "contact-sheet"],
        ["/cover-240/", "cover-240"]
      ]) {
        if (rawSubPath.startsWith(routePrefix) || subPath.startsWith(routePrefix)) {
          if (method !== "GET" && method !== "HEAD") {
            sendJson(req, res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", allowed: ["GET", "HEAD"] }, { corsOrigin });
            return true;
          }
          const slugCheck = extractSlugFromRawAndDecoded(rawSubPath, routePrefix);
          if (!slugCheck.ok) {
            sendJson(req, res, 400, { ok: false, error: "INVALID_SLUG", message: "Slug must match ^[a-z0-9][a-z0-9_-]{0,63}$." }, { corsOrigin });
            return true;
          }
          const asset = resolveMediaAsset(videosDir, slugCheck.slug, assetKind);
          if (!asset.ok) {
            sendJson(req, res, asset.status, { ok: false, error: asset.code, message: asset.message }, { corsOrigin });
            return true;
          }
          streamMediaAsset(req, res, asset, { corsOrigin, supportRange: false, method });
          return true;
        }
      }

      sendJson(req, res, 404, {
        ok: false,
        error: "NOT_FOUND",
        message: "Unknown /api/v3/media endpoint.",
        endpoints: ENDPOINTS
      }, { corsOrigin });
      return true;
    } catch (err) {
      const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
      const code = typeof err?.code === "string" && /^[A-Z0-9_]{2,48}$/.test(err.code)
        ? err.code
        : "INTERNAL_ERROR";
      sendJson(req, res, status, {
        ok: false,
        error: code,
        message: redactPrivateText(err?.message || "Unexpected error in media route handler.", 240)
      }, { corsOrigin });
      return true;
    }
  };
}
