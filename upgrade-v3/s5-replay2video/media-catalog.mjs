/**
 * MotionArena M3 (s5-replay2video) — Sanitized Showcase Media Catalog & Safe Asset Resolver
 * Zero external npm dependencies (pure Node.js ESM stdlib).
 *
 * Strictly prevents leakage of /Users/, /Volumes/, /private/, file://, secrets, tokens,
 * cookies, and account names in every API response. Strictly defends against path traversal
 * and symlink escapes when resolving video/poster/contact-sheet assets.
 */

import fs from "node:fs";
import path from "node:path";

export const DEFAULT_VIDEOS_DIR = "./local-videos";
export const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

const FORBIDDEN_KEY_RE = /(?:^|_)(?:path|paths|dir|directory|filepath|fullpath|secret|secrets|token|tokens|cookie|cookies|api_key|apikey|password|passwd|credential|credentials|authorization|env|home|stack|account|accounts|email|session_id|local_file|source_file|output_file|wav_out|mp4_out|filename)(?:$|_)/i;
const SAFE_EXPLICIT_KEYS = new Set(["file_size_bytes", "audio_streams", "black_frames_detected"]);

function isForbiddenKey(key) {
  const snake = String(key).replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  return FORBIDDEN_KEY_RE.test(snake);
}

const PRIVATE_STRING_PATTERNS = [
  /\/Users\/[^\s"'`),;]+/g,
  /\/Volumes\/[^\s"'`),;]+/g,
  /\/private\/[^\s"'`),;]+/g,
  /\/home\/[^\s"'`),;]+/g,
  /file:\/\/[^\s"'`),;]+/gi,
  /\bsk-[A-Za-z0-9_-]{12,}/g,
  /\bAIza[A-Za-z0-9_-]{16,}/g,
  /Bearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
  /\b(?:harzva|acct-primary)\b/gi
];

const MODEL_ALIAS_NORMALIZER = new Map([
  ["ds快版", "DeepSeek-V4.1-Flash"],
  ["ds快板", "DeepSeek-V4.1-Flash"],
  ["千问max", "Qwen4-Max"],
  ["千问-max", "Qwen4-Max"],
  ["千问35b", "Qwen4-35B"],
  ["千问-35b", "Qwen4-35B"],
  ["qwen4-max", "Qwen4-Max"],
  ["qwen4-35b", "Qwen4-35B"],
  ["deepseek-v4.1-flash", "DeepSeek-V4.1-Flash"],
  ["deepseek-v4-pro", "DeepSeek-V4-Pro"],
  ["glm-5.4", "GLM-5.4"],
  ["qwen3.8-max", "Qwen3.8-Max"],
  ["gemini-4-neon", "Gemini-4-Neon"],
  ["gemini-4-carbon", "Gemini-4-Carbon"],
  ["gemini-4-hydrogen", "Gemini-4-Hydrogen"],
  ["claude opus 5.5", "Claude Opus 5.5"],
  ["claude-opus-5.5", "Claude Opus 5.5"],
  ["claude sonnet 5.5", "Claude Sonnet 5.5"],
  ["claude-sonnet-5.5", "Claude Sonnet 5.5"],
  ["gpt-6.3", "GPT-6.3"],
  ["gpt-6.3-astra", "GPT-6.3"]
]);

const ASSET_SPECS = Object.freeze({
  video: Object.freeze({
    candidates: (slug) => [`${slug}.mp4`],
    contentType: "video/mp4"
  }),
  poster: Object.freeze({
    candidates: (slug) => [`${slug}.cover.png`, `${slug}.poster.png`],
    contentType: "image/png"
  }),
  "contact-sheet": Object.freeze({
    candidates: (slug) => [`${slug}.contact.png`, `${slug}.contact-sheet.png`],
    contentType: "image/png"
  }),
  "cover-240": Object.freeze({
    candidates: (slug) => [`${slug}.cover240.png`, `${slug}.cover-240.png`],
    contentType: "image/png"
  })
});

export function isValidSlug(slug) {
  if (typeof slug !== "string") return false;
  if (!SAFE_SLUG_RE.test(slug)) return false;
  if (slug.includes("..") || slug.includes("/") || slug.includes("\\") || slug.includes("\0")) {
    return false;
  }
  return true;
}

export function sanitizeString(value, maxLen = 512) {
  if (value == null) return "";
  let s = String(value);
  for (const pat of PRIVATE_STRING_PATTERNS) {
    s = s.replace(pat, "");
  }
  s = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (s.length > maxLen) s = s.slice(0, maxLen);
  return s;
}

function normalizeModelLabel(name, externalNormalizer) {
  const cleaned = sanitizeString(name, 80);
  if (!cleaned) return "";
  if (typeof externalNormalizer === "function") {
    const res = externalNormalizer(cleaned);
    if (typeof res === "string" && res.trim()) return sanitizeString(res, 80);
  }
  return MODEL_ALIAS_NORMALIZER.get(cleaned.toLowerCase()) || cleaned;
}

export function sanitizePublicValue(input, depth = 0, opts = {}) {
  const maxStringLen = Number.isFinite(opts.maxStringLen) && opts.maxStringLen > 0
    ? opts.maxStringLen
    : 512;
  const allowKeys = opts.allowKeys instanceof Set ? opts.allowKeys : null;
  if (depth > 8) return null;
  if (input === null || input === undefined) return null;
  if (typeof input === "boolean") return input;
  if (typeof input === "number") {
    return Number.isFinite(input) ? input : null;
  }
  if (typeof input === "string") {
    return sanitizeString(input, maxStringLen);
  }
  if (Array.isArray(input)) {
    return input.slice(0, 64).map((v) => sanitizePublicValue(v, depth + 1, opts));
  }
  if (typeof input === "object") {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      const topAllowed = depth === 0 && allowKeys && allowKeys.has(k);
      if (!topAllowed && !SAFE_EXPLICIT_KEYS.has(k) && isForbiddenKey(k)) continue;
      out[k] = sanitizePublicValue(v, depth + 1, opts);
    }
    return out;
  }
  return null;
}

function sanitizeDeepLink(raw, gameId, seed) {
  if (typeof raw === "string") {
    const s = sanitizeString(raw, 240);
    if (/^\?[A-Za-z0-9._~%&=-]{1,240}$/.test(s)) return s;
    if (/^\/[A-Za-z0-9._~%/?&=-]{1,240}$/.test(s) && !s.includes("..")) return s;
  }
  const safeGame = typeof gameId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(gameId.trim())
    ? gameId.trim()
    : "showcase";
  const safeSeed = (typeof seed === "number" && Number.isFinite(seed))
    ? String(Math.floor(seed))
    : (typeof seed === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(seed.trim()) ? seed.trim() : "0");
  return `?game=${encodeURIComponent(safeGame)}&seed=${encodeURIComponent(safeSeed)}&ghost=1`;
}

function basenameSafe(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const base = path.posix.basename(raw.replace(/\\/g, "/"));
  if (!base || base === "." || base === "..") return null;
  const cleaned = sanitizeString(base, 128);
  return /^[A-Za-z0-9._-]{1,128}$/.test(cleaned) ? cleaned : null;
}

function extractFfprobeSummary(raw) {
  const src = raw?.ffprobe_summary || raw?.ffprobe || null;
  if (!src || typeof src !== "object") return null;
  return {
    codec_name: sanitizeString(src.codec_name || src.video_codec || "h264", 24),
    pix_fmt: sanitizeString(src.pix_fmt || "yuv420p", 24),
    width: Number.isFinite(Number(src.width)) ? Number(src.width) : null,
    height: Number.isFinite(Number(src.height)) ? Number(src.height) : null,
    r_frame_rate: sanitizeString(src.r_frame_rate || "", 24) || null,
    avg_frame_rate: sanitizeString(src.avg_frame_rate || "", 24) || null,
    color_primaries: sanitizeString(src.color_primaries || "", 24) || null,
    color_transfer: sanitizeString(src.color_transfer || "", 24) || null,
    color_space: sanitizeString(src.color_space || "", 24) || null,
    duration_s: Number.isFinite(Number(src.duration_s ?? src.duration))
      ? Math.round(Number(src.duration_s ?? src.duration) * 1000) / 1000
      : null,
    audio_streams: Number.isFinite(Number(src.audio_streams ?? src.audio_stream_count))
      ? Number(src.audio_streams ?? src.audio_stream_count)
      : null,
    audio_codec: sanitizeString(src.audio_codec || "", 24) || null,
    audio_channels: Number.isFinite(Number(src.audio_channels)) ? Number(src.audio_channels) : null,
    audio_sample_rate: Number.isFinite(Number(src.audio_sample_rate ?? src.sample_rate))
      ? Number(src.audio_sample_rate ?? src.sample_rate)
      : null,
    black_frames_detected: typeof src.black_frames_detected === "boolean"
      ? src.black_frames_detected
      : null
  };
}

function extractAudioQa(raw) {
  const src = raw?.audio_qa || raw?.audio || null;
  if (!src || typeof src !== "object") return null;
  return {
    engine: sanitizeString(src.engine || "doubao-3.0", 48),
    voice: sanitizeString(src.voice || "", 48) || null,
    atempo: Number.isFinite(Number(src.atempo)) ? Number(src.atempo) : null,
    integrated_lufs: Number.isFinite(Number(src.integrated_lufs ?? src.integratedLufs))
      ? Math.round(Number(src.integrated_lufs ?? src.integratedLufs) * 100) / 100
      : null,
    native_sfx_duck_db: Number.isFinite(Number(src.native_sfx_duck_db ?? src.nativeSfxDuckDb))
      ? Number(src.native_sfx_duck_db ?? src.nativeSfxDuckDb)
      : null,
    char_count: Number.isFinite(Number(src.char_count ?? src.charCount))
      ? Number(src.char_count ?? src.charCount)
      : null,
    inner_os_status: sanitizeString(src.inner_os_status ?? src.innerOsStatus ?? "", 48) || null
  };
}

function extractQaState(raw) {
  const src = raw?.qa_receipt || raw?.qa_state || raw?.qa || null;
  if (!src || typeof src !== "object") {
    return {
      gate_status: "pending",
      timestamps_s: [],
      visual_checked: false,
      audio_checked: false,
      reviewer: null,
      notes: "",
      zero_glue: null,
      glue_lines: null
    };
  }
  const ts = Array.isArray(src.timestamps_s)
    ? src.timestamps_s.map(Number).filter(Number.isFinite).slice(0, 3)
    : [];
  const rawGate = sanitizeString(src.gate_status || src.status || "pending", 24).toLowerCase();
  const gateStatus = ["pending", "approved", "rejected", "pass", "passed", "failed"].includes(rawGate)
    ? (rawGate === "pass" || rawGate === "passed" ? "approved" : rawGate)
    : "pending";
  return {
    gate_status: gateStatus,
    timestamps_s: ts,
    visual_checked: Boolean(src.visual_checked),
    audio_checked: Boolean(src.audio_checked),
    reviewer: src.reviewer ? sanitizeString(src.reviewer, 64) : null,
    notes: src.notes ? sanitizeString(src.notes, 320) : "",
    zero_glue: typeof src.zero_glue === "boolean" ? src.zero_glue : null,
    glue_lines: Number.isFinite(Number(src.glue_lines)) ? Number(src.glue_lines) : null
  };
}

export function resolveMediaAsset(videosDir = DEFAULT_VIDEOS_DIR, slug, kind) {
  if (!isValidSlug(slug)) {
    return { ok: false, status: 400, code: "INVALID_SLUG", message: "Invalid media slug." };
  }
  const spec = ASSET_SPECS[kind];
  if (!spec) {
    return { ok: false, status: 400, code: "INVALID_ASSET_KIND", message: "Unsupported asset kind." };
  }

  let realRoot;
  try {
    realRoot = fs.realpathSync(path.resolve(videosDir));
  } catch {
    return { ok: false, status: 404, code: "MEDIA_DIR_UNAVAILABLE", message: "Media directory not available." };
  }

  for (const candidateName of spec.candidates(slug)) {
    const joined = path.join(realRoot, candidateName);
    let realTarget;
    try {
      realTarget = fs.realpathSync(joined);
    } catch {
      continue;
    }
    const prefixWithSep = realRoot.endsWith(path.sep) ? realRoot : `${realRoot}${path.sep}`;
    if (realTarget !== joined && !realTarget.startsWith(prefixWithSep)) {
      return { ok: false, status: 403, code: "PATH_TRAVERSAL_BLOCKED", message: "Access denied." };
    }
    if (!realTarget.startsWith(prefixWithSep)) {
      return { ok: false, status: 403, code: "PATH_TRAVERSAL_BLOCKED", message: "Access denied." };
    }
    try {
      const st = fs.statSync(realTarget);
      if (st.isFile() && st.size > 0) {
        return {
          ok: true,
          filePath: realTarget,
          contentType: spec.contentType,
          size: st.size,
          mtimeMs: st.mtimeMs
        };
      }
    } catch {
      continue;
    }
  }

  return { ok: false, status: 404, code: "ASSET_NOT_FOUND", message: "Requested media asset was not found." };
}

function sanitizeCatalogItem(raw, videosDir, opts = {}) {
  if (!raw || typeof raw !== "object") return null;
  const slugCandidate = String(raw.slug || raw.id || "").trim().toLowerCase();
  if (!isValidSlug(slugCandidate)) return null;

  const gameId = sanitizeString(raw.game_id || "", 64) || null;
  const seed = (typeof raw.seed === "number" && Number.isFinite(raw.seed))
    ? Math.floor(raw.seed)
    : (typeof raw.seed === "string" ? sanitizeString(raw.seed, 32) : null);

  const captureModeRaw = sanitizeString(raw.capture_mode || raw.replay_capture_mode || "", 32);
  const captureMode = captureModeRaw === "lockstep_frame_stream" ? "lockstep_frame_stream" : "deterministic_resim";

  const rawModels = Array.isArray(raw.models)
    ? raw.models
    : (Array.isArray(raw.matchup) ? raw.matchup : []);
  const models = rawModels
    .slice(0, 12)
    .map((m) => normalizeModelLabel(typeof m === "object" && m ? (m.model_id || m.display_name || m.name) : m, opts.normalizeModelName))
    .filter(Boolean);

  const videoRes = resolveMediaAsset(videosDir, slugCandidate, "video");
  const posterRes = resolveMediaAsset(videosDir, slugCandidate, "poster");
  const contactRes = resolveMediaAsset(videosDir, slugCandidate, "contact-sheet");
  const cover240Res = resolveMediaAsset(videosDir, slugCandidate, "cover-240");

  const ffprobe = extractFfprobeSummary(raw);
  const audioQa = extractAudioQa(raw);
  const qaState = extractQaState(raw);
  const highlights = Array.isArray(raw.highlights)
    ? raw.highlights.slice(0, 3).map((h) => sanitizePublicValue(h))
    : [];

  return {
    slug: slugCandidate,
    title_zh: sanitizeString(raw.title_zh || raw.title || slugCandidate, 120),
    title_en: sanitizeString(raw.title_en || "", 120) || null,
    game_id: gameId,
    game_class: sanitizeString(raw.game_class || raw.archetype_zh || "", 64) || null,
    archetype_zh: sanitizeString(raw.archetype_zh || raw.game_class || "", 64) || null,
    capture_mode: captureMode,
    deep_link: sanitizeDeepLink(raw.deep_link, gameId || slugCandidate, seed ?? 0),
    seed,
    models,
    duration_s: ffprobe?.duration_s ?? (Number.isFinite(Number(raw.duration_s)) ? Number(raw.duration_s) : null),
    fps: Number.isFinite(Number(raw.fps)) ? Number(raw.fps) : (ffprobe?.r_frame_rate === "60/1" ? 60 : null),
    width: ffprobe?.width ?? (Number.isFinite(Number(raw.width)) ? Number(raw.width) : 1080),
    height: ffprobe?.height ?? (Number.isFinite(Number(raw.height)) ? Number(raw.height) : 1920),
    color_space: ffprobe?.color_space || sanitizeString(raw.color_space || "bt709", 24),
    audio_spec: sanitizeString(raw.audio_spec || "single_stereo_aac_-16lufs", 48),
    file_size_bytes: videoRes.ok ? videoRes.size : (Number.isFinite(Number(raw.file_size_bytes)) ? Number(raw.file_size_bytes) : null),
    ffprobe,
    audio_qa: audioQa,
    qa_state: qaState,
    highlights,
    source_trace_name: basenameSafe(raw.source_trace_name || raw.source_trace || ""),
    source_sha256: typeof raw.source_sha256 === "string" && /^[a-f0-9]{16,64}$/i.test(raw.source_sha256.trim())
      ? raw.source_sha256.trim().toLowerCase()
      : null,
    video_url: `/api/v3/media/video/${slugCandidate}`,
    poster_url: `/api/v3/media/poster/${slugCandidate}`,
    contact_sheet_url: `/api/v3/media/contact-sheet/${slugCandidate}`,
    cover_240_url: `/api/v3/media/cover-240/${slugCandidate}`,
    available: {
      video: videoRes.ok,
      poster: posterRes.ok,
      contact_sheet: contactRes.ok,
      cover_240: cover240Res.ok
    }
  };
}

export function loadCatalog(videosDir = DEFAULT_VIDEOS_DIR, opts = {}) {
  const resolvedDir = path.resolve(videosDir);
  const manifestPath = path.join(resolvedDir, "batch_manifest.json");

  let raw;
  try {
    if (!fs.existsSync(manifestPath)) {
      return {
        ok: true,
        schema: "motionarena.media_catalog.v3",
        source_ready: false,
        count: 0,
        items: [],
        generated_at: null,
        message: "Showcase batch manifest has not been generated yet."
      };
    }
    raw = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch {
    return {
      ok: true,
      schema: "motionarena.media_catalog.v3",
      source_ready: false,
      count: 0,
      items: [],
      generated_at: null,
      message: "Showcase batch manifest could not be parsed."
    };
  }

  const listRaw = Array.isArray(raw)
    ? raw
    : (Array.isArray(raw?.items)
      ? raw.items
      : (Array.isArray(raw?.videos)
        ? raw.videos
        : (Array.isArray(raw?.entries)
          ? raw.entries
          : (Array.isArray(raw?.batch) ? raw.batch : []))));

  const items = [];
  for (const entry of listRaw) {
    const sanitized = sanitizeCatalogItem(entry, resolvedDir, opts);
    if (sanitized) items.push(sanitized);
  }

  const gateLintSummary = raw?.gate_lint_summary || raw?.gate_summary || null;

  return {
    ok: true,
    schema: "motionarena.media_catalog.v3",
    source_ready: items.length > 0,
    generated_at: raw?.generated_at ? sanitizeString(raw.generated_at, 64) : null,
    count: items.length,
    zero_glue: typeof raw?.zero_glue === "boolean" ? raw.zero_glue : null,
    ...(gateLintSummary && typeof gateLintSummary === "object"
      ? { gate_lint_summary: sanitizePublicValue(gateLintSummary) }
      : {}),
    items
  };
}
