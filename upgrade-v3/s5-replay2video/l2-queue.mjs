/**
 * MotionArena M3 (s5-replay2video) — Rate-Limited Paid L2 15s MP4 Export Queue
 * Zero external npm dependencies (pure Node.js ESM stdlib).
 *
 * Tier Gate:
 *   - "l0" | "free" | "byok" (and any non-paid tier without certified_win + ticket_id)
 *     are rejected with HTTP 402/403 and guided to $0-server-CPU client SVG card export.
 *   - ONLY tier === "l2_paid" OR (certified_win === true && valid ticket_id) are accepted.
 *
 * Rate Limit:
 *   - Default 3 jobs per 10 minutes per client (sliding window, HTTP 429 + Retry-After).
 *   - Global concurrent render cap (default 2).
 *   - Idempotency key deduplication scoped per client (does not double-charge rate limit).
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const QUEUE_DEFAULTS = Object.freeze({
  duration_s: 15,
  fps: 60,
  color_space: "bt709",
  audio_spec: "single_stereo_aac_-16lufs",
  rate_limit_max: 3,
  rate_limit_window_ms: 10 * 60 * 1000,
  max_concurrent: 2,
  max_jobs_retained: 500
});

export const JOB_STATUSES = Object.freeze([
  "queued",
  "rendering",
  "qa_pending",
  "approved",
  "rejected",
  "failed",
  "cancelled"
]);

const FINAL_STATUSES = new Set(["approved", "rejected", "failed", "cancelled"]);
const QA_ALLOWED_GATE_STATUSES = new Set(["pending", "approved", "rejected"]);
const ALLOWED_CAPTURE_MODES = new Set(["deterministic_resim", "lockstep_frame_stream"]);
const SAFE_JOB_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{2,80}$/;
const SAFE_TICKET_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{3,63}$/;
const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const SAFE_IDEM_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

const BANNED_VOICE_PATTERNS = [
  /03-yunzhou/i,
  /zh_male_yunzhou_jupiter_bigtts/i,
  /gemini-3\.8-flash-tts/i,
  /\bkore\b/i,
  /\/usr\/bin\/say/i
];

const PRIVATE_PATH_PATTERNS = [
  /\/Users\/[^\s"'`),;]+/g,
  /\/Volumes\/[^\s"'`),;]+/g,
  /\/private\/[^\s"'`),;]+/g,
  /file:\/\/[^\s"'`),;]+/gi,
  /\bsk-[A-Za-z0-9_-]{12,}/g,
  /\bAIza[A-Za-z0-9_-]{16,}/g,
  /Bearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
  /\b(?:harzva|acct-primary)\b/gi
];

export function redactPrivateText(value, maxLen = 500) {
  if (value == null) return "";
  let text = String(value).replace(/\r\n/g, "\n");
  for (const re of PRIVATE_PATH_PATTERNS) {
    text = text.replace(re, "[redacted]");
  }
  text = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (text.length > maxLen) {
    text = text.slice(0, maxLen);
  }
  return text;
}

export function isSafeJobId(jobId) {
  return typeof jobId === "string" && SAFE_JOB_ID_RE.test(jobId) && !jobId.includes("..");
}

function sanitizeClientKey(raw) {
  const cleaned = String(raw || "anonymous")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.:_-]/g, "_")
    .slice(0, 96);
  return cleaned || "anonymous";
}

function sanitizeDeepLink(raw, gameId, seed) {
  if (typeof raw === "string" && raw.trim()) {
    const trimmed = raw.trim();
    if (/^\?[A-Za-z0-9._~%&=-]{1,240}$/.test(trimmed)) {
      return trimmed;
    }
    if (/^\/[A-Za-z0-9._~%/?&=-]{1,240}$/.test(trimmed) && !trimmed.includes("..")) {
      return trimmed;
    }
  }
  const safeGame = typeof gameId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(gameId.trim())
    ? gameId.trim()
    : "unknown";
  const safeSeed = (typeof seed === "number" && Number.isFinite(seed))
    ? String(Math.floor(seed))
    : (typeof seed === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(seed.trim()) ? seed.trim() : "0");
  return `?game=${encodeURIComponent(safeGame)}&seed=${encodeURIComponent(safeSeed)}&ghost=1`;
}

function buildDefaultQaReceipt(durationS) {
  const d = Number.isFinite(durationS) && durationS > 0 ? durationS : QUEUE_DEFAULTS.duration_s;
  return {
    schema: "motionarena.qa_receipt.v1",
    timestamps_s: [
      Math.round(d * 0.12 * 10) / 10,
      Math.round(d * 0.5 * 10) / 10,
      Math.round(d * 0.88 * 10) / 10
    ],
    visual_checked: false,
    audio_checked: false,
    reviewer: null,
    notes: "",
    gate_status: "pending",
    updated_at: null
  };
}

function makePublicJob(job) {
  return {
    job_id: job.job_id,
    status: job.status,
    tier: job.tier,
    certified_win: Boolean(job.certified_win),
    ticket_id_hash: job.ticket_id_hash || null,
    duration_s: job.duration_s,
    fps: job.fps,
    color_space: job.color_space,
    audio_spec: job.audio_spec,
    capture_mode: job.capture_mode,
    deep_link: job.deep_link,
    game_id: job.game_id || null,
    match_id: job.match_id || null,
    seed: job.seed ?? null,
    slug: job.slug || null,
    title_zh: job.title_zh || null,
    voice: job.voice || null,
    worker_mode: job.worker_mode || "awaiting_render_worker",
    artifact_verified: Boolean(job.artifact_verified),
    video_url: job.artifact_verified && job.video_url ? job.video_url : null,
    poster_url: job.artifact_verified && job.poster_url ? job.poster_url : null,
    contact_sheet_url: job.artifact_verified && job.contact_sheet_url ? job.contact_sheet_url : null,
    error_code: job.error_code || null,
    error_message: job.error_message || null,
    qa_receipt: {
      schema: job.qa_receipt?.schema || "motionarena.qa_receipt.v1",
      timestamps_s: Array.isArray(job.qa_receipt?.timestamps_s)
        ? job.qa_receipt.timestamps_s.slice(0, 3)
        : buildDefaultQaReceipt(job.duration_s).timestamps_s,
      visual_checked: Boolean(job.qa_receipt?.visual_checked),
      audio_checked: Boolean(job.qa_receipt?.audio_checked),
      reviewer: job.qa_receipt?.reviewer || null,
      notes: job.qa_receipt?.notes || "",
      gate_status: job.qa_receipt?.gate_status || "pending",
      updated_at: job.qa_receipt?.updated_at || null
    },
    created_at: job.created_at,
    updated_at: job.updated_at,
    started_at: job.started_at || null,
    finished_at: job.finished_at || null
  };
}

function hashTicketId(ticketId) {
  return crypto.createHash("sha256").update(String(ticketId)).digest("hex").slice(0, 12);
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpName = `${path.basename(filePath)}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  const serialized = JSON.stringify(data, null, 2);
  fs.writeFileSync(tmpPath, serialized, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function isExistingNonEmptyFile(filePath) {
  if (typeof filePath !== "string" || !filePath.trim()) return false;
  try {
    const st = fs.statSync(filePath);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

export function evaluateTierGate(payload = {}) {
  const rawTier = typeof payload.tier === "string" ? payload.tier.trim().toLowerCase() : "";
  const certifiedWin = payload.certified_win === true;
  const ticketId = typeof payload.ticket_id === "string" ? payload.ticket_id.trim() : "";

  if (rawTier === "l2_paid") {
    return {
      allowed: true,
      tier: "l2_paid",
      certified_win: certifiedWin,
      ticket_id: ticketId && SAFE_TICKET_RE.test(ticketId) ? ticketId : null
    };
  }

  if (certifiedWin) {
    if (SAFE_TICKET_RE.test(ticketId)) {
      return {
        allowed: true,
        tier: rawTier === "l2_paid" ? "l2_paid" : "certified_win",
        certified_win: true,
        ticket_id: ticketId
      };
    }
    return {
      allowed: false,
      status: 403,
      code: "MISSING_CERTIFIED_TICKET",
      tier: rawTier || "free",
      fallback: "client_svg_card",
      server_cpu_cost: 0,
      card_endpoint: "/api/v3/media/card",
      message: "certified_win requires a valid ticket_id. Use client-side SVG ARENA POWER card export ($0 server CPU) instead."
    };
  }

  const resolvedTier = rawTier || "free";
  const status = resolvedTier === "byok" ? 403 : 402;
  return {
    allowed: false,
    status,
    code: resolvedTier === "byok" ? "BYOK_USES_CLIENT_SVG_CARD" : "PAID_TIER_REQUIRED",
    tier: resolvedTier,
    fallback: "client_svg_card",
    server_cpu_cost: 0,
    card_endpoint: "/api/v3/media/card",
    message: `Tier "${resolvedTier}" cannot enqueue server-side 15s 60fps MP4 renders. Use POST /api/v3/media/card for instant $0-server-CPU SVG ARENA POWER card export, or submit tier="l2_paid" (or certified_win=true with a valid ticket_id).`
  };
}

export function createL2Queue(ctx = {}) {
  const rateLimitMax = Number.isInteger(ctx.rateLimitMax) && ctx.rateLimitMax > 0
    ? ctx.rateLimitMax
    : QUEUE_DEFAULTS.rate_limit_max;
  const rateLimitWindowMs = Number.isFinite(ctx.rateLimitWindowMs) && ctx.rateLimitWindowMs > 0
    ? Math.floor(ctx.rateLimitWindowMs)
    : QUEUE_DEFAULTS.rate_limit_window_ms;
  const maxConcurrent = Number.isInteger(ctx.maxConcurrent) && ctx.maxConcurrent > 0
    ? ctx.maxConcurrent
    : QUEUE_DEFAULTS.max_concurrent;
  const maxJobsRetained = Number.isInteger(ctx.maxJobsRetained) && ctx.maxJobsRetained >= 10
    ? ctx.maxJobsRetained
    : QUEUE_DEFAULTS.max_jobs_retained;
  const nowFn = typeof ctx.nowFn === "function" ? ctx.nowFn : () => Date.now();
  const stateFile = typeof ctx.stateFile === "string" && ctx.stateFile.trim()
    ? path.resolve(ctx.stateFile)
    : null;
  const renderJobFn = typeof ctx.renderJobFn === "function" ? ctx.renderJobFn : null;
  const videosDir = typeof ctx.videosDir === "string" && ctx.videosDir.trim()
    ? path.resolve(ctx.videosDir)
    : null;

  /** @type {Map<string, object>} */
  const jobs = new Map();
  /** @type {Map<string, string>} scopedIdemKey -> job_id */
  const idempotencyIndex = new Map();
  /** @type {Map<string, number[]>} clientKey -> epoch ms timestamps */
  const rateBuckets = new Map();
  /** @type {Map<string, AbortController>} */
  const abortControllers = new Map();

  let activeRenders = 0;

  function loadState() {
    if (!stateFile) return;
    try {
      if (!fs.existsSync(stateFile)) return;
      const raw = JSON.parse(fs.readFileSync(stateFile, "utf8"));
      if (Array.isArray(raw?.jobs)) {
        for (const item of raw.jobs) {
          if (!item || !isSafeJobId(item.job_id)) continue;
          const hydrated = {
            ...item,
            // Honest restart recovery: in-flight jobs without active workers become queued/failed
            status: item.status === "rendering" ? "queued" : item.status
          };
          jobs.set(hydrated.job_id, hydrated);
        }
      }
      if (raw?.idempotency && typeof raw.idempotency === "object") {
        for (const [k, jobId] of Object.entries(raw.idempotency)) {
          if (typeof jobId === "string" && jobs.has(jobId)) {
            idempotencyIndex.set(k, jobId);
          }
        }
      }
      if (raw?.rate_buckets && typeof raw.rate_buckets === "object") {
        const now = nowFn();
        for (const [clientKey, tsList] of Object.entries(raw.rate_buckets)) {
          if (!Array.isArray(tsList)) continue;
          const fresh = tsList.filter((t) => Number.isFinite(t) && t > now - rateLimitWindowMs);
          if (fresh.length > 0) rateBuckets.set(clientKey, fresh);
        }
      }
    } catch {
      // Corrupt state file must never crash startup; keep clean in-memory state.
    }
  }

  function persistState() {
    if (!stateFile) return;
    const now = nowFn();
    const rateObj = {};
    for (const [clientKey, tsList] of rateBuckets.entries()) {
      const fresh = tsList.filter((t) => t > now - rateLimitWindowMs);
      if (fresh.length > 0) rateObj[clientKey] = fresh;
    }
    const idemObj = {};
    for (const [k, v] of idempotencyIndex.entries()) {
      if (jobs.has(v)) idemObj[k] = v;
    }
    writeJsonAtomic(stateFile, {
      schema: "motionarena.l2_queue_state.v1",
      updated_at: new Date(now).toISOString(),
      jobs: Array.from(jobs.values()),
      idempotency: idemObj,
      rate_buckets: rateObj
    });
  }

  function pruneOldJobsIfNeeded() {
    if (jobs.size <= maxJobsRetained) return;
    const candidates = Array.from(jobs.values())
      .filter((j) => FINAL_STATUSES.has(j.status))
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    for (const c of candidates) {
      if (jobs.size <= maxJobsRetained) break;
      jobs.delete(c.job_id);
      if (c.scoped_idem_key) idempotencyIndex.delete(c.scoped_idem_key);
    }
  }

  function getRateBucket(clientKey, now) {
    const existing = rateBuckets.get(clientKey) || [];
    const fresh = existing.filter((t) => t > now - rateLimitWindowMs);
    if (fresh.length > 0) rateBuckets.set(clientKey, fresh);
    else rateBuckets.delete(clientKey);
    return fresh;
  }

  function summary() {
    const counts = {
      queued: 0,
      rendering: 0,
      qa_pending: 0,
      approved: 0,
      rejected: 0,
      failed: 0,
      cancelled: 0
    };
    for (const j of jobs.values()) {
      if (Object.prototype.hasOwnProperty.call(counts, j.status)) {
        counts[j.status]++;
      }
    }
    return {
      total_jobs: jobs.size,
      ...counts,
      active_renders: activeRenders,
      max_concurrent: maxConcurrent,
      worker_attached: Boolean(renderJobFn),
      rate_limit: {
        max_jobs: rateLimitMax,
        window_s: Math.round(rateLimitWindowMs / 1000)
      }
    };
  }

  function pumpQueue() {
    if (!renderJobFn) return;
    while (activeRenders < maxConcurrent) {
      const next = Array.from(jobs.values()).find((j) => j.status === "queued");
      if (!next) break;
      runRenderJob(next);
    }
  }

  function verifyArtifactInResult(result, slug) {
    const mp4Path = result?.mp4Path || result?.outputPath || null;
    if (mp4Path && isExistingNonEmptyFile(mp4Path)) {
      const resolvedSlug = typeof result?.slug === "string" && SAFE_SLUG_RE.test(result.slug)
        ? result.slug
        : (slug && SAFE_SLUG_RE.test(slug) ? slug : null);
      if (!resolvedSlug) return { verified: false };
      const posterPath = result?.posterPath || (videosDir ? path.join(videosDir, `${resolvedSlug}.cover.png`) : null);
      const contactPath = result?.contactSheetPath || (videosDir ? path.join(videosDir, `${resolvedSlug}.contact.png`) : null);
      return {
        verified: true,
        slug: resolvedSlug,
        video_url: `/api/v3/media/video/${resolvedSlug}`,
        poster_url: posterPath && isExistingNonEmptyFile(posterPath) ? `/api/v3/media/poster/${resolvedSlug}` : null,
        contact_sheet_url: contactPath && isExistingNonEmptyFile(contactPath) ? `/api/v3/media/contact-sheet/${resolvedSlug}` : null
      };
    }
    return { verified: false };
  }

  function runRenderJob(job) {
    activeRenders++;
    const startedIso = new Date(nowFn()).toISOString();
    job.status = "rendering";
    job.started_at = startedIso;
    job.updated_at = startedIso;
    job.worker_mode = "local_render_worker";
    const controller = new AbortController();
    abortControllers.set(job.job_id, controller);
    persistState();

    Promise.resolve()
      .then(() => renderJobFn(makePublicJob(job), { signal: controller.signal }))
      .then((result) => {
        if (controller.signal.aborted || job.status === "cancelled") {
          job.status = "cancelled";
          job.finished_at = new Date(nowFn()).toISOString();
          job.updated_at = job.finished_at;
          return;
        }
        const artifact = verifyArtifactInResult(result, job.slug);
        const tsIso = new Date(nowFn()).toISOString();
        if (!artifact.verified) {
          // Never fake a completed MP4 path that does not exist on disk.
          job.status = "failed";
          job.artifact_verified = false;
          job.video_url = null;
          job.poster_url = null;
          job.contact_sheet_url = null;
          job.error_code = "ARTIFACT_MISSING";
          job.error_message = "Render worker returned without a verified non-empty MP4 file.";
          job.finished_at = tsIso;
          job.updated_at = tsIso;
          return;
        }
        job.artifact_verified = true;
        job.slug = artifact.slug;
        job.video_url = artifact.video_url;
        job.poster_url = artifact.poster_url;
        job.contact_sheet_url = artifact.contact_sheet_url;
        job.status = "qa_pending";
        job.finished_at = tsIso;
        job.updated_at = tsIso;
      })
      .catch((err) => {
        const tsIso = new Date(nowFn()).toISOString();
        if (controller.signal.aborted || job.status === "cancelled") {
          job.status = "cancelled";
        } else {
          job.status = "failed";
          job.error_code = typeof err?.code === "string" && /^[A-Z0-9_]{2,48}$/.test(err.code)
            ? err.code
            : "RENDER_FAILED";
          job.error_message = redactPrivateText(err?.message || "Render job failed.", 240);
        }
        job.finished_at = tsIso;
        job.updated_at = tsIso;
      })
      .finally(() => {
        abortControllers.delete(job.job_id);
        activeRenders = Math.max(0, activeRenders - 1);
        persistState();
        pumpQueue();
      });
  }

  function enqueue(payload = {}, clientCtx = {}) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return { ok: false, status: 400, code: "INVALID_PAYLOAD", message: "Request body must be a JSON object." };
    }

    const tierCheck = evaluateTierGate(payload);
    if (!tierCheck.allowed) {
      return {
        ok: false,
        status: tierCheck.status,
        code: tierCheck.code,
        tier: tierCheck.tier,
        fallback: tierCheck.fallback,
        server_cpu_cost: tierCheck.server_cpu_cost,
        card_endpoint: tierCheck.card_endpoint,
        message: tierCheck.message
      };
    }

    const rawIdem = clientCtx.idempotencyKey ?? payload.idempotency_key ?? "";
    const idemKey = typeof rawIdem === "string" ? rawIdem.trim() : "";
    if (rawIdem !== "" && rawIdem != null && (!idemKey || !SAFE_IDEM_RE.test(idemKey))) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_IDEMPOTENCY_KEY",
        message: "idempotency_key must match ^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$."
      };
    }

    const clientKey = sanitizeClientKey(clientCtx.clientId || payload.client_id || clientCtx.ip || "anonymous");
    const scopedIdemKey = idemKey ? `${clientKey}::${idemKey}` : null;

    if (scopedIdemKey && idempotencyIndex.has(scopedIdemKey)) {
      const existingId = idempotencyIndex.get(scopedIdemKey);
      const existing = jobs.get(existingId);
      if (existing) {
        return {
          ok: true,
          status: 200,
          deduplicated: true,
          job: makePublicJob(existing)
        };
      }
      idempotencyIndex.delete(scopedIdemKey);
    }

    const rawVoice = typeof payload.voice === "string" ? payload.voice.trim() : "";
    if (rawVoice) {
      for (const pat of BANNED_VOICE_PATTERNS) {
        if (pat.test(rawVoice)) {
          return {
            ok: false,
            status: 400,
            code: "BANNED_VOICE",
            message: "Requested voice/engine is disallowed. Use allowed Doubao 3.0 voices (02-vivi, 01-xiaohe, 04-xiaotian)."
          };
        }
      }
    }

    if (payload.duration_s !== undefined && payload.duration_s !== null) {
      const dur = Number(payload.duration_s);
      if (!Number.isFinite(dur) || dur !== QUEUE_DEFAULTS.duration_s) {
        return {
          ok: false,
          status: 400,
          code: "INVALID_DURATION",
          message: `Paid L2 queue jobs strictly render duration_s=${QUEUE_DEFAULTS.duration_s} (60fps CFR bt709).`
        };
      }
    }

    let safeSlug = null;
    if (payload.slug !== undefined && payload.slug !== null && String(payload.slug).trim() !== "") {
      const candidate = String(payload.slug).trim();
      if (!SAFE_SLUG_RE.test(candidate)) {
        return {
          ok: false,
          status: 400,
          code: "INVALID_SLUG",
          message: "slug must match ^[a-z0-9][a-z0-9_-]{0,63}$."
        };
      }
      safeSlug = candidate;
    }

    const rawCaptureMode = typeof payload.capture_mode === "string" ? payload.capture_mode.trim() : "";
    const captureMode = ALLOWED_CAPTURE_MODES.has(rawCaptureMode)
      ? rawCaptureMode
      : "deterministic_resim";

    const now = nowFn();
    const bucket = getRateBucket(clientKey, now);
    if (bucket.length >= rateLimitMax) {
      const oldest = bucket[0];
      const retryAfterMs = Math.max(1000, oldest + rateLimitWindowMs - now);
      const retryAfterS = Math.ceil(retryAfterMs / 1000);
      return {
        ok: false,
        status: 429,
        code: "RATE_LIMIT_EXCEEDED",
        retry_after_s: retryAfterS,
        limit: rateLimitMax,
        window_s: Math.round(rateLimitWindowMs / 1000),
        fallback: "client_svg_card",
        server_cpu_cost: 0,
        card_endpoint: "/api/v3/media/card",
        message: `Rate limit exceeded (${rateLimitMax} jobs per ${Math.round(rateLimitWindowMs / 60000)} min). Retry after ${retryAfterS}s, or use POST /api/v3/media/card ($0 server CPU).`
      };
    }

    bucket.push(now);
    rateBuckets.set(clientKey, bucket);

    const jobId = `l2_${crypto.randomBytes(8).toString("hex")}`;
    const gameId = typeof payload.game_id === "string" ? redactPrivateText(payload.game_id, 64) : null;
    const matchId = typeof payload.match_id === "string" ? redactPrivateText(payload.match_id, 80) : null;
    const seed = (typeof payload.seed === "number" && Number.isFinite(payload.seed))
      ? Math.floor(payload.seed)
      : (typeof payload.seed === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(payload.seed.trim()) ? payload.seed.trim() : null);
    const createdIso = new Date(now).toISOString();

    const job = {
      job_id: jobId,
      status: "queued",
      tier: tierCheck.tier,
      certified_win: tierCheck.certified_win,
      ticket_id_hash: tierCheck.ticket_id ? hashTicketId(tierCheck.ticket_id) : null,
      scoped_idem_key: scopedIdemKey,
      duration_s: QUEUE_DEFAULTS.duration_s,
      fps: QUEUE_DEFAULTS.fps,
      color_space: QUEUE_DEFAULTS.color_space,
      audio_spec: QUEUE_DEFAULTS.audio_spec,
      capture_mode: captureMode,
      deep_link: sanitizeDeepLink(payload.deep_link, gameId || "match", seed ?? 0),
      game_id: gameId,
      match_id: matchId,
      seed,
      slug: safeSlug,
      title_zh: typeof payload.title_zh === "string" ? redactPrivateText(payload.title_zh, 120) : null,
      voice: rawVoice ? redactPrivateText(rawVoice, 48) : "02-vivi",
      worker_mode: renderJobFn ? "local_render_worker" : "awaiting_render_worker",
      artifact_verified: false,
      video_url: null,
      poster_url: null,
      contact_sheet_url: null,
      error_code: null,
      error_message: null,
      qa_receipt: buildDefaultQaReceipt(QUEUE_DEFAULTS.duration_s),
      created_at: createdIso,
      updated_at: createdIso,
      started_at: null,
      finished_at: null
    };

    jobs.set(jobId, job);
    if (scopedIdemKey) idempotencyIndex.set(scopedIdemKey, jobId);
    pruneOldJobsIfNeeded();
    persistState();
    pumpQueue();

    return {
      ok: true,
      status: 202,
      deduplicated: false,
      job: makePublicJob(job)
    };
  }

  function list(opts = {}) {
    const statusFilter = typeof opts.status === "string" ? opts.status.trim().toLowerCase() : "";
    const limitRaw = Number(opts.limit);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(200, Math.floor(limitRaw))
      : 100;

    let items = Array.from(jobs.values());
    if (statusFilter && JOB_STATUSES.includes(statusFilter)) {
      items = items.filter((j) => j.status === statusFilter);
    }
    items.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    return {
      summary: summary(),
      jobs: items.slice(0, limit).map(makePublicJob)
    };
  }

  function get(jobId) {
    if (!isSafeJobId(jobId)) return null;
    const job = jobs.get(jobId);
    return job ? makePublicJob(job) : null;
  }

  function recordQa(jobId, payload = {}) {
    if (!isSafeJobId(jobId)) {
      return { ok: false, status: 400, code: "INVALID_JOB_ID", message: "Invalid job_id format." };
    }
    const job = jobs.get(jobId);
    if (!job) {
      return { ok: false, status: 404, code: "JOB_NOT_FOUND", message: "Queue job not found." };
    }
    if (job.status === "cancelled" || job.status === "failed") {
      return {
        ok: false,
        status: 409,
        code: "JOB_NOT_REVIEWABLE",
        message: `Cannot record QA on job in terminal status "${job.status}".`
      };
    }

    const rawGate = typeof payload.gate_status === "string" ? payload.gate_status.trim().toLowerCase() : "pending";
    if (!QA_ALLOWED_GATE_STATUSES.has(rawGate)) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_GATE_STATUS",
        message: 'gate_status must be one of "pending", "approved", or "rejected".'
      };
    }

    const rawTs = Array.isArray(payload.timestamps_s)
      ? payload.timestamps_s
      : (job.qa_receipt?.timestamps_s || buildDefaultQaReceipt(job.duration_s).timestamps_s);

    const timestamps = rawTs.map((item) => {
      if (typeof item === "number") return item;
      if (typeof item === "string" && item.trim() !== "") return Number(item);
      return NaN;
    });

    if (
      timestamps.length !== 3 ||
      timestamps.some((t) => !Number.isFinite(t) || t < 0 || t > job.duration_s)
    ) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_QA_TIMESTAMPS",
        message: `qa_receipt.timestamps_s must contain exactly 3 timestamps within [0, ${job.duration_s}].`
      };
    }

    const visualChecked = payload.visual_checked !== undefined
      ? Boolean(payload.visual_checked)
      : Boolean(job.qa_receipt?.visual_checked);
    const audioChecked = payload.audio_checked !== undefined
      ? Boolean(payload.audio_checked)
      : Boolean(job.qa_receipt?.audio_checked);

    if (rawGate === "approved" && (!visualChecked || !audioChecked)) {
      return {
        ok: false,
        status: 400,
        code: "QA_INCOMPLETE",
        message: "Approving S-Tier QA requires both visual_checked=true and audio_checked=true across all 3 timestamps."
      };
    }

    const nowIso = new Date(nowFn()).toISOString();
    job.qa_receipt = {
      schema: "motionarena.qa_receipt.v1",
      timestamps_s: timestamps.map((t) => Math.round(t * 100) / 100),
      visual_checked: visualChecked,
      audio_checked: audioChecked,
      reviewer: typeof payload.reviewer === "string" && payload.reviewer.trim()
        ? redactPrivateText(payload.reviewer, 64)
        : (job.qa_receipt?.reviewer || null),
      notes: payload.notes !== undefined
        ? redactPrivateText(payload.notes, 400)
        : (job.qa_receipt?.notes || ""),
      gate_status: rawGate,
      updated_at: nowIso
    };

    let warning = null;
    if (rawGate === "rejected") {
      job.status = "rejected";
    } else if (rawGate === "approved") {
      if (job.artifact_verified && (job.status === "qa_pending" || job.status === "rejected" || job.status === "approved")) {
        job.status = "approved";
      } else {
        // Stay honest: never mark an unrendered job as having a completed approved MP4 artifact.
        warning = "QA receipt recorded; job status remains unchanged until a verified MP4 artifact is rendered.";
      }
    }
    job.updated_at = nowIso;
    persistState();

    return {
      ok: true,
      status: 200,
      ...(warning ? { warning } : {}),
      job: makePublicJob(job)
    };
  }

  function cancel(jobId) {
    if (!isSafeJobId(jobId)) {
      return { ok: false, status: 400, code: "INVALID_JOB_ID", message: "Invalid job_id format." };
    }
    const job = jobs.get(jobId);
    if (!job) {
      return { ok: false, status: 404, code: "JOB_NOT_FOUND", message: "Queue job not found." };
    }
    if (job.status === "cancelled") {
      return { ok: true, status: 200, already_cancelled: true, job: makePublicJob(job) };
    }
    if (job.status === "approved" || job.status === "rejected" || job.status === "failed") {
      return {
        ok: false,
        status: 409,
        code: "JOB_ALREADY_FINAL",
        message: `Cannot cancel job already in terminal status "${job.status}".`
      };
    }

    const controller = abortControllers.get(jobId);
    if (controller) {
      controller.abort();
    }
    const nowIso = new Date(nowFn()).toISOString();
    job.status = "cancelled";
    job.finished_at = nowIso;
    job.updated_at = nowIso;
    persistState();

    return { ok: true, status: 200, job: makePublicJob(job) };
  }

  loadState();
  pumpQueue();

  return {
    enqueue,
    list,
    get,
    recordQa,
    cancel,
    summary
  };
}
