#!/usr/bin/env node
/**
 * MotionArena Top-8 Slice S4 — Offline 30fps Video Render Queue Worker
 *
 * Physically isolated from the live referee server (`isolated_from_referee: true`,
 * `server_cpu_budget_pct: 0`). Reads curated replay files / highlight results and
 * produces a deterministic daily Top-20 9:16 30fps `h264_videotoolbox` queue
 * manifest with safe argument arrays (never shell-interpolated).
 *
 * CLI usage:
 *   node top8/media/offline-worker-30fps.mjs --dry-run
 *   node top8/media/offline-worker-30fps.mjs --dry-run --replays path/to/replays.json --cap 20
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, "..", "..");

export const OFFLINE_CONFIG = Object.freeze({
  daily_cap: 20,
  target_fps: 30,
  width: 1080,
  height: 1920,
  aspect: "9:16",
  codec: "h264_videotoolbox",
  pix_fmt: "yuv420p",
  ffmpeg_bin: "<LOCAL_BIN>",
  output_root: "<LOCAL_BUILD_ARTIFACT>",
  isolated_from_referee: true,
  server_cpu_budget_pct: 0,
  default_clip_duration_sec: 15,
  bitrate: "6000k",
  watermark_tier1: "UNVERIFIED CUSTOM HARNESS"
});

function sanitizeFileSegment(raw, fallback = "match") {
  const cleaned = String(raw || fallback)
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/\.{2,}/g, "_");
  return cleaned || fallback;
}

function shellQuote(token) {
  const s = String(token);
  if (/^[A-Za-z0-9_./:=+-]+$/.test(s)) return s;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

export function formatShellPreview(args) {
  if (!Array.isArray(args)) return "";
  return args.map(shellQuote).join(" ");
}

function isOfficialTier(replay) {
  if (!replay || typeof replay !== "object") return false;
  return (
    replay.tier === "tier0_official" &&
    replay.verified_official === true &&
    replay.cost_hud_allowed !== false
  );
}

function buildHudPolicyForJob(official) {
  if (official) {
    return {
      mode: "official_cost_tick",
      show_dollar_hud: true,
      forbid_dollar_overlay: false,
      cost_label: "$X.XX",
      watermark: null
    };
  }
  return {
    mode: "wall_clock_only",
    show_dollar_hud: false,
    forbid_dollar_overlay: true,
    cost_label: null,
    watermark: OFFLINE_CONFIG.watermark_tier1
  };
}

function inferPeakFromReplay(replay) {
  const frames = Array.isArray(replay?.frames) ? replay.frames : [];
  let maxDelta = 0;
  let peakTick = frames[0]?.tick ?? 1;
  for (let i = 1; i < frames.length; i++) {
    const prev = Number(frames[i - 1]?.win_prob_a);
    const curr = Number(frames[i]?.win_prob_a);
    if (!Number.isFinite(prev) || !Number.isFinite(curr)) continue;
    const d = Math.abs(curr - prev);
    if (d > maxDelta) {
      maxDelta = d;
      peakTick = Number(frames[i]?.tick ?? i + 1);
    }
  }
  const firstTick = Number(frames[0]?.tick ?? 1);
  const lastTick = Number(frames[frames.length - 1]?.tick ?? Math.max(firstTick, 1));
  const startTick = Math.max(firstTick, peakTick - 2);
  const endTick = Math.min(lastTick, peakTick + 2);

  const seats = Array.isArray(replay?.seats) ? replay.seats : [];
  const hasHuman = seats.some((s) => /human|人类/i.test(`${s?.model_id || ""} ${s?.label || ""}`));
  const humanUpset = hasHuman && maxDelta >= 0.25;

  return {
    peak_tick: peakTick,
    start_tick: startTick,
    end_tick: endTick,
    delta_win_prob: Math.round(maxDelta * 10000) / 10000,
    human_upset: humanUpset,
    duration_sec: OFFLINE_CONFIG.default_clip_duration_sec
  };
}

function normalizeCandidate(item) {
  if (!item || typeof item !== "object") return null;

  // Accept either { replay, highlights }, bare highlight result, or bare replay
  const replay = item.replay && typeof item.replay === "object" ? item.replay : item;
  const hl = item.highlights && typeof item.highlights === "object" ? item.highlights : item;

  const matchId = String(hl.match_id || replay.match_id || "").trim();
  if (!matchId) return null;

  const inferred = inferPeakFromReplay(replay);
  const peak = hl.peak_swing && typeof hl.peak_swing === "object" ? hl.peak_swing : null;
  const windows = Array.isArray(hl.windows) ? hl.windows : [];
  const humanUpsetWindow = windows.find((w) => w && w.kind === "human_upset");

  const deltaWinProb = Number.isFinite(Number(peak?.delta_win_prob))
    ? Number(peak.delta_win_prob)
    : Number.isFinite(Number(hl.delta_win_prob))
      ? Number(hl.delta_win_prob)
      : inferred.delta_win_prob;

  const humanUpset = Boolean(
    humanUpsetWindow ||
    hl.human_upset === true ||
    item.human_upset === true ||
    inferred.human_upset
  );

  const bonus = humanUpset ? 0.35 : 0;
  const score = Math.round((deltaWinProb + bonus) * 10000) / 10000;

  const peakTick = Number(peak?.tick ?? hl.peak_tick ?? inferred.peak_tick);
  const startTick = Number(peak?.start_tick ?? hl.start_tick ?? inferred.start_tick);
  const endTick = Number(peak?.end_tick ?? hl.end_tick ?? inferred.end_tick);
  const durationSec = Math.max(
    4,
    Math.min(
      60,
      Number(hl.export_clip_hint?.duration_sec ?? hl.duration_sec ?? inferred.duration_sec)
    )
  );

  const tier = String(replay.tier || hl.tier || "tier1_byok");
  const verifiedOfficial = Boolean(
    replay.verified_official === true &&
    replay.cost_hud_allowed !== false &&
    tier === "tier0_official"
  );
  const official = isOfficialTier({
    tier,
    verified_official: verifiedOfficial,
    cost_hud_allowed: replay.cost_hud_allowed
  });

  const seats = Array.isArray(replay.seats) ? replay.seats : [];
  const seatALabel = seats[0]?.label || seats[0]?.model_id || "Seat A";
  const seatBLabel = seats[1]?.label || seats[1]?.model_id || "Seat B";
  const title = item.title || hl.title || `${seatALabel} vs ${seatBLabel}`;

  return {
    match_id: matchId,
    game_id: String(replay.game_id || hl.game_id || "unknown"),
    title,
    tier,
    verified_official: official,
    cost_hud_allowed: official,
    delta_win_prob: Math.round(deltaWinProb * 10000) / 10000,
    human_upset: humanUpset,
    score,
    peak_tick: peakTick,
    start_tick: startTick,
    end_tick: endTick,
    duration_sec: durationSec,
    input_path: item.input_path || null,
    audio_path: item.audio_path || null,
    watermark: official ? null : OFFLINE_CONFIG.watermark_tier1,
    hud_policy: buildHudPolicyForJob(official)
  };
}

export function buildFfmpegArgs(job, opts = {}) {
  if (!job || typeof job !== "object") {
    throw new Error("buildFfmpegArgs: job object is required");
  }
  const width = Number(opts.width ?? OFFLINE_CONFIG.width);
  const height = Number(opts.height ?? OFFLINE_CONFIG.height);
  const fps = Number(opts.target_fps ?? OFFLINE_CONFIG.target_fps);
  const codec = String(opts.codec ?? OFFLINE_CONFIG.codec);
  const pixFmt = String(opts.pix_fmt ?? OFFLINE_CONFIG.pix_fmt);
  const bitrate = String(opts.bitrate ?? OFFLINE_CONFIG.bitrate);
  const outputRoot = path.resolve(String(opts.output_root ?? OFFLINE_CONFIG.output_root));
  const safeId = sanitizeFileSegment(job.match_id || "clip");

  const inputPath = opts.inputPath || job.input_path || path.join(outputRoot, "frames", safeId, "frame_%06d.png");
  const isImageSeq = /%0?\d*d\.(png|jpe?g|webp)$/i.test(String(inputPath));
  const outputPath = opts.outputPath || job.output_path || path.join(outputRoot, "renders", `${safeId}_9x16_30fps.mp4`);
  const audioPath = opts.audioPath || job.audio_path || null;
  const durationSec = Math.max(1, Math.min(120, Number(job.duration_sec ?? OFFLINE_CONFIG.default_clip_duration_sec)));

  const official = isOfficialTier({
    tier: job.tier,
    verified_official: job.verified_official,
    cost_hud_allowed: job.cost_hud_allowed
  });
  const watermarkText = official ? null : (job.watermark || OFFLINE_CONFIG.watermark_tier1);

  const args = ["-hide_banner", "-y"];
  if (isImageSeq) {
    args.push("-framerate", String(fps));
  }
  args.push("-i", String(inputPath));

  if (audioPath) {
    args.push("-i", String(audioPath));
  }

  const vf = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=#111315,format=${pixFmt}`;
  args.push("-vf", vf);

  args.push("-c:v", codec);
  args.push("-b:v", bitrate);
  args.push("-pix_fmt", pixFmt);
  args.push("-r", String(fps));
  args.push("-t", String(durationSec));

  if (audioPath) {
    // Single clean stereo AAC stream; never double-track mix
    args.push("-map", "0:v:0", "-map", "1:a:0", "-c:a", "aac", "-ac", "2", "-b:a", "192k", "-shortest");
  } else {
    args.push("-an");
  }

  args.push("-movflags", "+faststart");
  if (watermarkText) {
    args.push("-metadata", `comment=watermark:${watermarkText};forbid_dollar_hud:true`);
  } else {
    args.push("-metadata", `comment=tier:tier0_official;match_id:${safeId}`);
  }
  args.push(String(outputPath));
  return args;
}

export function buildDailyTop20Queue(replaysOrHighlights, opts = {}) {
  const inputList = Array.isArray(replaysOrHighlights) ? replaysOrHighlights : [];
  const requestedCap = Number(opts.daily_cap ?? opts.cap ?? OFFLINE_CONFIG.daily_cap);
  const dailyCap = Number.isFinite(requestedCap) && requestedCap > 0
    ? Math.min(Math.floor(requestedCap), 100)
    : OFFLINE_CONFIG.daily_cap;
  const outputRoot = path.resolve(String(opts.output_root ?? OFFLINE_CONFIG.output_root));
  const dateBucket = String(opts.date_bucket || new Date().toISOString().slice(0, 10));

  const deduped = new Map();
  for (const rawItem of inputList) {
    const candidate = normalizeCandidate(rawItem);
    if (!candidate) continue;
    const prev = deduped.get(candidate.match_id);
    if (!prev || candidate.score > prev.score) {
      deduped.set(candidate.match_id, candidate);
    }
  }

  const sorted = Array.from(deduped.values()).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.delta_win_prob !== a.delta_win_prob) return b.delta_win_prob - a.delta_win_prob;
    return a.match_id.localeCompare(b.match_id);
  });

  const selected = sorted.slice(0, dailyCap);
  const jobs = selected.map((c, idx) => {
    const safeId = sanitizeFileSegment(c.match_id);
    const outputPath = path.join(outputRoot, dateBucket, `${String(idx + 1).padStart(2, "0")}_${safeId}_9x16_30fps.mp4`);
    const jobBase = {
      priority: idx + 1,
      match_id: c.match_id,
      game_id: c.game_id,
      title: c.title,
      score: c.score,
      delta_win_prob: c.delta_win_prob,
      human_upset: c.human_upset,
      start_tick: c.start_tick,
      end_tick: c.end_tick,
      peak_tick: c.peak_tick,
      duration_sec: c.duration_sec,
      tier: c.tier,
      verified_official: c.verified_official,
      cost_hud_allowed: c.cost_hud_allowed,
      watermark: c.watermark,
      hud_policy: c.hud_policy,
      input_path: c.input_path || path.join(outputRoot, "frames", safeId, "frame_%06d.png"),
      audio_path: c.audio_path || null,
      output_path: outputPath,
      isolated_from_referee: true,
      server_cpu_budget_pct: 0
    };
    const ffmpegArgs = buildFfmpegArgs(jobBase, {
      output_root: outputRoot,
      outputPath
    });
    return {
      ...jobBase,
      ffmpeg_bin: OFFLINE_CONFIG.ffmpeg_bin,
      ffmpeg_args: ffmpegArgs,
      ffmpeg_cmd: `${shellQuote(OFFLINE_CONFIG.ffmpeg_bin)} ${formatShellPreview(ffmpegArgs)}`
    };
  });

  return {
    schema: "motionarena.offline_queue.v1",
    generated_at: new Date().toISOString(),
    date_bucket: dateBucket,
    isolated_from_referee: true,
    server_cpu_budget_pct: 0,
    daily_cap: dailyCap,
    candidates_received: inputList.length,
    deduplicated_count: sorted.length,
    truncated_count: Math.max(0, sorted.length - selected.length),
    queued_count: jobs.length,
    config: {
      ...OFFLINE_CONFIG,
      daily_cap: dailyCap,
      output_root: outputRoot
    },
    jobs
  };
}

async function runCli() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const capIdx = args.indexOf("--cap");
  const cap = capIdx >= 0 && args[capIdx + 1] ? Number(args[capIdx + 1]) : OFFLINE_CONFIG.daily_cap;
  const replaysIdx = args.indexOf("--replays");
  const replaysPath = replaysIdx >= 0 && args[replaysIdx + 1] ? path.resolve(args[replaysIdx + 1]) : null;

  let inputs = [];
  if (replaysPath && fs.existsSync(replaysPath)) {
    const parsed = JSON.parse(fs.readFileSync(replaysPath, "utf8"));
    inputs = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.replays) ? parsed.replays : [parsed]);
  } else {
    const highlightPath = path.join(__dirname, "highlight-detector.mjs");
    if (fs.existsSync(highlightPath)) {
      const mod = await import(pathToFileURL(highlightPath).href);
      const replays = mod.buildCuratedReplaysFromTraces(DEFAULT_REPO_ROOT);
      inputs = replays.map((r) => ({
        replay: mod.sanitizeReplayForWire(r),
        highlights: mod.detectHighlights(r, { strict: true })
      }));
    }
  }

  const queue = buildDailyTop20Queue(inputs, { daily_cap: cap });
  const output = {
    mode: dryRun ? "dry_run" : "manifest_only",
    executed_ffmpeg: false,
    ...queue
  };
  process.stdout.write(JSON.stringify(output, null, 2) + "\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runCli().catch((err) => {
    process.stderr.write(`${err?.stack || err}\n`);
    process.exit(1);
  });
}
