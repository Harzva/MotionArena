#!/usr/bin/env node
/**
 * MotionArena M3 (s5-replay2video) — Zero-Glue 5-Game Batch Renderer
 *
 * Converts 5 REAL orthogonal traces from `./traces/`
 * (strictly READ-ONLY) into canonical `match_replay.v2.jsonl` files under
 * `replays/`, invokes the EXACT SAME `replay2video.mjs` CLI identically on all 5
 * (uniform flags only, ZERO per-game glue code), verifies every MP4 with
 * `ffprobe` + `blackdetect` + `loudnorm` + `copy-linter` + zero-glue scan, and
 * emits `gate_lint_report.json` + sanitized `batch_manifest.json`.
 */

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  parseReplayJsonl,
  normalizeToReplayV2,
  serializeReplayV2,
  validateReplayV2
} from "../replay-v2-adapter.mjs";
import { lintVideoCopy } from "../copy-linter.mjs";
import { measureLoudness } from "../audio-mixer.mjs";
import { detectTopHighlights } from "../highlight-detector.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SLICE_DIR = path.resolve(__dirname, "..");

const TRACES_DIR = "./traces";
const REPLAYS_DIR = path.join(SLICE_DIR, "replays");
const VIDEOS_DIR = "./local-videos";
const REPLAY2VIDEO_CLI = path.join(SLICE_DIR, "replay2video.mjs");

const EXPECTED_SANDISK_UUID = "D7B5671D-0661-4446-8AEF-08F7345F662B";
const MIN_FREE_GIB = 10;

const FFMPEG_BIN = fs.existsSync("<LOCAL_BIN>")
  ? "<LOCAL_BIN>"
  : "ffmpeg";
const FFPROBE_BIN = fs.existsSync("<LOCAL_BIN>")
  ? "<LOCAL_BIN>"
  : "ffprobe";

const BANNED_VOICES = new Set([
  "03-yunzhou",
  "zh_male_yunzhou_jupiter_bigtts",
  "kore",
  "Kore",
  "gemini-3.8-flash-tts"
]);

const COMPILER_FILES = [
  "replay2video.mjs",
  "replay-v2-adapter.mjs",
  "highlight-detector.mjs",
  "frame-renderer.mjs",
  "arena-power-card.mjs"
];

const FORBIDDEN_GLUE_PATTERNS = [
  { name: "magic_tower", re: /\bmagic[_-]?tower\b/i },
  { name: "doudizhu", re: /\bdoudizhu\b/i },
  { name: "gametheory", re: /\bgametheory\b/i },
  { name: "musket", re: /\bmusket[_-]?brawl\b/i },
  { name: "waky", re: /\bwaky\b/i },
  { name: "ra2", re: /\bra2[_-]?chronodivide\b|\bchronodivide\b/i },
  { name: "qipashuo", re: /\bqipashuo\b/i },
  { name: "werewolf", re: /\bwerewolf\b/i },
  { name: "fc_tank", re: /\bfc[_-]?tank\b|\bp80-52-tank\b/i }
];

const FORBIDDEN_COLOR_PATTERNS = [
  { name: "dark_blue_090d16", re: /#090d16\b/i },
  { name: "dark_blue_0d1117", re: /#0d1117\b/i },
  { name: "military_green_2d6b50", re: /#2d6b50\b/i }
];

const BANNED_ALIAS_RE = /(?:DS快版|DS快板|千问Max|千问35B)/;

// Declarative batch input table — 5 truly orthogonal real traces (voices rotate allowed set only).
const BATCH_INPUTS = [
  {
    slug: "magic-tower",
    source_trace: "2026-12_magic_tower_4models_real_live.jsonl",
    title_zh: "魔塔十层：四大模型精确算术规划实测",
    title_en: "Magic Tower 10F: Exact Arithmetic Planning",
    game_class: "exact_arithmetic_planning",
    archetype_zh: "精确算术规划",
    voice: "02-vivi",
    duration_s: 16
  },
  {
    slug: "doudizhu",
    source_trace: "2026-12_botstudio_native_v3_doudizhu_60turns.jsonl",
    title_zh: "斗地主60手：不完全信息博弈实战",
    title_en: "DouDiZhu 60 Turns: Imperfect-Info Card Game",
    game_class: "imperfect_info_card",
    archetype_zh: "不完全信息牌类",
    voice: "01-xiaohe",
    duration_s: 16
  },
  {
    slug: "gametheory-trilogy",
    source_trace: "2026-12_gametheory_trilogy_4models_live.jsonl",
    title_zh: "博弈论三部曲：四大模型背刺与共赢",
    title_en: "Game Theory Trilogy: Cooperation & Betrayal",
    game_class: "multiparty_economics_gametheory",
    archetype_zh: "多方经济博弈论",
    voice: "04-xiaotian",
    duration_s: 16
  },
  {
    slug: "musket-brawl",
    source_trace: "musket-brawl-20261226.jsonl",
    title_zh: "火枪大乱斗：四大模型实时动作微操",
    title_en: "Musket Brawl: Real-Time Action Micro",
    game_class: "realtime_action_micro",
    archetype_zh: "实时动作微操",
    voice: "02-vivi",
    duration_s: 16
  },
  {
    slug: "qipashuo-debate",
    source_trace: "qipashuo-ep02-crew-20261225.jsonl",
    title_zh: "读心术辩论局：DeepSeek反超16票现场",
    title_en: "Mind-Reading Debate: 16-Vote Persuasion Swing",
    game_class: "persuasion_social_deduction",
    archetype_zh: "语言说服社交博弈",
    voice: "01-xiaohe",
    duration_s: 16
  }
];

function verifySandiskStorage() {
  const info = execFileSync("diskutil", ["info", "<LOCAL_STORAGE>"], { encoding: "utf8" });
  const mounted = /Mounted:\s+Yes/.test(info);
  const apfs = /File System Personality:\s+APFS/.test(info);
  const uuidMatch = info.match(/Volume UUID:\s+([0-9A-F-]+)/i);
  const uuid = uuidMatch ? uuidMatch[1].toUpperCase() : null;
  if (!mounted || !apfs || uuid !== EXPECTED_SANDISK_UUID) {
    throw new Error(`SanDisk verification failed: mounted=${mounted} apfs=${apfs} uuid=${uuid}`);
  }
  const dfOut = execFileSync("df", ["-k", "<LOCAL_STORAGE>"], { encoding: "utf8" });
  const lines = dfOut.trim().split(/\r?\n/);
  const parts = (lines[1] || "").trim().split(/\s+/);
  const availKiB = Number(parts[3] || 0);
  const availGiB = availKiB / (1024 * 1024);
  if (availGiB < MIN_FREE_GIB) {
    throw new Error(`SanDisk free space too low: ${availGiB.toFixed(2)} GiB < ${MIN_FREE_GIB} GiB`);
  }
  return { uuid, fs: "APFS", mounted: true, avail_gib: Math.round(availGiB * 100) / 100 };
}

function sha256Hex(filePath) {
  const buf = fs.readFileSync(filePath);
  return createHash("sha256").update(buf).digest("hex");
}

function runStrictFfprobe(mp4Path) {
  const raw = execFileSync(FFPROBE_BIN, [
    "-v", "error",
    "-show_format",
    "-show_streams",
    "-print_format", "json",
    mp4Path
  ], { encoding: "utf8" });
  const parsed = JSON.parse(raw);
  const vStreams = (parsed.streams || []).filter((s) => s.codec_type === "video");
  const aStreams = (parsed.streams || []).filter((s) => s.codec_type === "audio");
  const v = vStreams[0] || {};
  const a = aStreams[0] || {};
  const stat = fs.statSync(mp4Path);
  const durationS = Number(parsed.format?.duration ?? v.duration ?? 0);

  const summary = {
    codec_name: v.codec_name || null,
    pix_fmt: v.pix_fmt || null,
    width: Number(v.width || 0),
    height: Number(v.height || 0),
    r_frame_rate: v.r_frame_rate || null,
    avg_frame_rate: v.avg_frame_rate || null,
    color_primaries: v.color_primaries || null,
    color_transfer: v.color_transfer || null,
    color_space: v.color_space || null,
    color_range: v.color_range || null,
    duration_s: Math.round(durationS * 1000) / 1000,
    file_size_bytes: stat.size,
    video_streams: vStreams.length,
    audio_streams: aStreams.length,
    audio_codec: a.codec_name || null,
    audio_channels: Number(a.channels || 0),
    audio_sample_rate: Number(a.sample_rate || 0)
  };

  const checks = {
    codec_h264: summary.codec_name === "h264",
    pix_fmt_yuv420p: summary.pix_fmt === "yuv420p",
    resolution_1080x1920: summary.width === 1080 && summary.height === 1920,
    cfr_60: summary.r_frame_rate === "60/1" && summary.avg_frame_rate === "60/1",
    bt709_primaries: summary.color_primaries === "bt709",
    bt709_transfer: summary.color_transfer === "bt709",
    bt709_space: summary.color_space === "bt709",
    single_audio_stream: summary.audio_streams === 1,
    audio_aac_stereo_48k:
      summary.audio_codec === "aac" &&
      summary.audio_channels === 2 &&
      summary.audio_sample_rate === 48000,
    duration_gt_10s: summary.duration_s > 10.0,
    size_gt_200kb: summary.file_size_bytes > 200 * 1024
  };

  const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
  return { summary, checks, ok: failed.length === 0, failed };
}

function runBlackDetect(mp4Path) {
  const res = spawnSync(FFMPEG_BIN, [
    "-hide_banner",
    "-i", mp4Path,
    "-vf", "blackdetect=d=0.1:pix_th=0.10",
    "-an",
    "-f", "null",
    "-"
  ], { encoding: "utf8" });
  const stderr = String(res.stderr || "");
  const matches = stderr.match(/black_start:[\d.]+\s+black_end:[\d.]+\s+black_duration:[\d.]+/g) || [];
  return {
    ok: res.status === 0 && matches.length === 0,
    exit_code: res.status,
    black_segments: matches,
    black_frames_detected: matches.length > 0
  };
}

function scanZeroGlueAndColors() {
  const glueHits = [];
  const colorHits = [];
  for (const name of COMPILER_FILES) {
    const filePath = path.join(SLICE_DIR, name);
    const content = fs.readFileSync(filePath, "utf8");
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const p of FORBIDDEN_GLUE_PATTERNS) {
        if (p.re.test(line)) {
          glueHits.push({ file: name, line: i + 1, pattern: p.name });
        }
      }
      for (const p of FORBIDDEN_COLOR_PATTERNS) {
        if (p.re.test(line)) {
          colorHits.push({ file: name, line: i + 1, pattern: p.name });
        }
      }
    }
  }
  return {
    scanned_files: COMPILER_FILES,
    glue_lines: glueHits.length,
    glue_hits: glueHits,
    forbidden_color_hits: colorHits,
    zero_glue: glueHits.length === 0,
    color_clean: colorHits.length === 0
  };
}

function buildDeepLink(meta) {
  const g = encodeURIComponent(String(meta.game_id || "arena"));
  const s = meta.seed !== undefined && meta.seed !== null
    ? `&seed=${encodeURIComponent(String(meta.seed))}`
    : "";
  return `?game=${g}${s}&ghost=1`;
}

function sanitizeDisplayModels(actors) {
  const seen = new Set();
  const out = [];
  for (const a of actors || []) {
    const id = String(a.model_id || a.display_name || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function buildCommandArgs(entry, paths) {
  // IDENTICAL uniform CLI flags across all 5 games — zero per-game branches!
  return [
    REPLAY2VIDEO_CLI,
    "--input", paths.replayV2,
    "--out", paths.mp4,
    "--slug", entry.slug,
    "--duration", String(entry.duration_s),
    "--voice", entry.voice,
    "--contact-sheet", paths.contact,
    "--cover", paths.cover,
    "--cover-240", paths.cover240,
    "--wav-out", paths.wav,
    "--qa-json", paths.qaJson
  ];
}

async function main() {
  const storage = verifySandiskStorage();
  console.log(`[storage] SanDisk verified: ${storage.fs} uuid=${storage.uuid} avail=${storage.avail_gib}GiB`);

  fs.mkdirSync(REPLAYS_DIR, { recursive: true });
  fs.mkdirSync(VIDEOS_DIR, { recursive: true });

  const zeroGlueAudit = scanZeroGlueAndColors();
  console.log(`[audit] zero_glue=${zeroGlueAudit.zero_glue} (glue_lines=${zeroGlueAudit.glue_lines}) color_clean=${zeroGlueAudit.color_clean}`);
  if (!zeroGlueAudit.zero_glue || !zeroGlueAudit.color_clean) {
    throw new Error(`Compiler audit failed: ${JSON.stringify(zeroGlueAudit)}`);
  }

  const rerenderArg = process.argv.find((a) => a.startsWith("--rerender="));
  const rerenderSet = rerenderArg
    ? new Set(rerenderArg.slice("--rerender=".length).split(",").map((s) => s.trim()).filter(Boolean))
    : null;

  const manifestItems = [];
  const localArtifacts = {};
  const gateEntries = [];
  let totalElapsedMs = 0;

  for (const entry of BATCH_INPUTS) {
    if (BANNED_VOICES.has(entry.voice) || /yunzhou/i.test(entry.voice)) {
      throw new Error(`VOICE_BANNED in batch config: ${entry.voice}`);
    }

    const sourcePath = path.join(TRACES_DIR, entry.source_trace);
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Missing real source trace: ${sourcePath}`);
    }
    const sourceSha = sha256Hex(sourcePath);

    const paths = {
      replayV2: path.join(REPLAYS_DIR, `${entry.slug}.match_replay.v2.jsonl`),
      mp4: path.join(VIDEOS_DIR, `${entry.slug}.mp4`),
      contact: path.join(VIDEOS_DIR, `${entry.slug}.contact.png`),
      cover: path.join(VIDEOS_DIR, `${entry.slug}.cover.png`),
      cover240: path.join(VIDEOS_DIR, `${entry.slug}.cover240.png`),
      wav: path.join(VIDEOS_DIR, `${entry.slug}.mix.wav`),
      qaJson: path.join(VIDEOS_DIR, `${entry.slug}.qa.json`)
    };

    // 1. Convert REAL trace to canonical match_replay.v2.jsonl (READ-ONLY on traces/)
    const parsed = parseReplayJsonl(sourcePath, { strict: false });
    const replayV2 = normalizeToReplayV2(parsed);
    replayV2.meta.source_trace = path.basename(sourcePath);
    replayV2.meta.source_sha256 = sourceSha;
    const valid = validateReplayV2(replayV2);
    if (!valid.ok) {
      throw new Error(`Replay v2 validation failed for ${entry.slug}: ${valid.errors.join("; ")}`);
    }
    fs.writeFileSync(paths.replayV2, serializeReplayV2(replayV2), "utf8");

    const hlRes = detectTopHighlights(replayV2, { topN: 3 });

    // 2. Invoke replay2video.mjs identically on every replay (uniform CLI flags only!)
    const shouldRender = !rerenderSet || rerenderSet.has(entry.slug) || !fs.existsSync(paths.mp4) || !fs.existsSync(paths.qaJson);
    let elapsedMs = 0;
    let cliResult = {};
    if (shouldRender) {
      const cliArgs = buildCommandArgs(entry, paths);
      console.log(`\n[render] ${entry.slug} | mode=${hlRes.capture_mode} | voice=${entry.voice} | dur=${entry.duration_s}s`);
      const t0 = Date.now();
      const run = spawnSync(process.execPath, cliArgs, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
      elapsedMs = Date.now() - t0;
      totalElapsedMs += elapsedMs;

      if (run.status !== 0) {
        console.error(run.stderr || run.stdout);
        throw new Error(`replay2video.mjs failed for ${entry.slug} (exit ${run.status})`);
      }
      cliResult = JSON.parse(run.stdout.trim());
    } else {
      console.log(`\n[reuse]  ${entry.slug} | verifying existing MP4 & QA receipt`);
      const existingQa = JSON.parse(fs.readFileSync(paths.qaJson, "utf8"));
      cliResult = { render_elapsed_ms: existingQa.render_elapsed_ms || 0 };
    }

    // 3. Independent ffprobe + blackdetect + loudness checks
    const probe = runStrictFfprobe(paths.mp4);
    const black = runBlackDetect(paths.mp4);
    const wavLoudness = await measureLoudness(paths.wav);
    const mp4Loudness = await measureLoudness(paths.mp4);

    const qaRaw = JSON.parse(fs.readFileSync(paths.qaJson, "utf8"));
    const audioSum = qaRaw.audio_summary || {};
    const voiceUsed = audioSum.voice || entry.voice;
    const atempoUsed = Number(audioSum.atempo ?? 1.0);
    const narrationText = String(audioSum.narration_text || "");
    const models = sanitizeDisplayModels(replayV2.meta.actors);

    const copyLint = lintVideoCopy({
      title: entry.title_zh,
      narrationText,
      modelIds: models,
      engine: audioSum.engine || "doubao",
      voice: voiceUsed,
      durationSec: entry.duration_s
    });

    const aliasInPublic = BANNED_ALIAS_RE.test([
      entry.title_zh,
      entry.title_en,
      narrationText,
      ...models
    ].join(" "));

    const lufsToCheck = Number.isFinite(mp4Loudness.integratedLufs)
      ? mp4Loudness.integratedLufs
      : (Number.isFinite(wavLoudness.integratedLufs) ? wavLoudness.integratedLufs : Number(audioSum.integrated_lufs));

    const gateChecks = {
      ffprobe_ok: probe.ok,
      blackdetect_clean: black.ok,
      loudness_within_1_5lu: Number.isFinite(lufsToCheck) && Math.abs(lufsToCheck - (-16.0)) <= 1.5,
      atempo_le_1_05: atempoUsed <= 1.05,
      voice_not_banned: !BANNED_VOICES.has(voiceUsed) && !/yunzhou/i.test(voiceUsed),
      copy_lint_ok: copyLint.ok,
      zero_banned_alias: !aliasInPublic,
      outputs_present: [paths.mp4, paths.contact, paths.cover, paths.cover240, paths.wav, paths.qaJson].every((p) => fs.existsSync(p) && fs.statSync(p).size > 0)
    };
    const gateFailed = Object.entries(gateChecks).filter(([, ok]) => !ok).map(([k]) => k);

    console.log(
      `[check] ${entry.slug}: ${probe.summary.width}x${probe.summary.height} ` +
      `${probe.summary.r_frame_rate}/${probe.summary.avg_frame_rate} ` +
      `${probe.summary.color_space} ${probe.summary.file_size_bytes}B ` +
      `dur=${probe.summary.duration_s}s lufs=${lufsToCheck} atempo=${atempoUsed} ` +
      `black=${black.black_frames_detected} lint=${copyLint.ok} wall=${(elapsedMs / 1000).toFixed(1)}s`
    );
    if (gateFailed.length > 0) {
      console.error(`[FAIL] ${entry.slug} failed gates:`, gateFailed, { probeFailed: probe.failed, copyViolations: copyLint.violations, black });
    }

    gateEntries.push({
      slug: entry.slug,
      ok: gateFailed.length === 0,
      failed_gates: gateFailed,
      checks: gateChecks,
      ffprobe_checks: probe.checks,
      ffprobe_failed: probe.failed,
      blackdetect: black,
      loudness_mp4_lufs: mp4Loudness.integratedLufs,
      loudness_wav_lufs: wavLoudness.integratedLufs,
      true_peak_mp4_dbtp: mp4Loudness.truePeakDbtp,
      target_lufs: -16.0,
      tolerance_lu: 1.5,
      atempo: atempoUsed,
      voice: voiceUsed,
      engine: audioSum.engine || "doubao-seeduplex-3.0",
      narration_char_count: Number(audioSum.char_count || 0),
      narration_text: narrationText,
      copy_lint: {
        ok: copyLint.ok,
        violations: copyLint.violations || [],
        warnings: copyLint.warnings || []
      },
      banned_alias_found: aliasInPublic,
      wall_elapsed_ms: elapsedMs,
      render_elapsed_ms: Number(cliResult.render_elapsed_ms || 0)
    });

    const sanitizedHighlights = (hlRes.highlights || []).slice(0, 3).map((h) => ({
      rank: h.rank,
      tick: h.tick,
      t_virtual_ms: h.t_virtual_ms,
      delta_win_prob: h.delta_win_prob ?? null,
      delta_score_norm: h.delta_score_norm ?? null,
      danger_index: h.danger_index ?? null,
      score: h.score ?? null,
      label: h.label || null,
      seat_id: h.seat_id || null
    }));

    // Sanitized public item — ZERO /Users/ or /Volumes/ paths anywhere!
    manifestItems.push({
      slug: entry.slug,
      title_zh: entry.title_zh,
      title_en: entry.title_en,
      game_id: replayV2.meta.game_id,
      game_class: entry.game_class,
      archetype_zh: entry.archetype_zh,
      seed: replayV2.meta.seed,
      capture_mode: hlRes.capture_mode,
      capture_mode_reason: hlRes.capture_mode_reason,
      deep_link: buildDeepLink(replayV2.meta),
      models,
      matchup: models,
      duration_s: probe.summary.duration_s,
      fps: 60,
      width: probe.summary.width,
      height: probe.summary.height,
      voice: voiceUsed,
      source_trace_name: path.basename(sourcePath),
      source_sha256: sourceSha,
      events_count: replayV2.events.length,
      telemetry_provenance: valid.stats?.telemetry_provenance || "derived_from_trace_fields",
      top_swing: hlRes.top_swing ?? null,
      highlights: sanitizedHighlights,
      ffprobe: {
        ...probe.summary,
        black_frames_detected: black.black_frames_detected
      },
      audio_qa: {
        engine: audioSum.engine || "doubao-seeduplex-3.0",
        voice: voiceUsed,
        atempo: atempoUsed,
        integrated_lufs: lufsToCheck,
        wav_lufs: wavLoudness.integratedLufs,
        mp4_lufs: mp4Loudness.integratedLufs,
        true_peak_dbtp: mp4Loudness.truePeakDbtp,
        native_sfx_duck_db: audioSum.native_sfx_duck_db ?? -28,
        char_count: Number(audioSum.char_count || 0),
        narration_text: narrationText,
        inner_os_status: audioSum.inner_os_status || "skipped_no_key"
      },
      qa_receipt: {
        gate_status: "pending",
        timestamps_s: qaRaw.timestamps_s || [],
        visual_checked: false,
        audio_checked: false,
        reviewer: null,
        notes: "Automated ffprobe, blackdetect, loudnorm, and copy-lint completed; awaiting independent S-Tier visual & audio review.",
        zero_glue: true,
        glue_lines: 0
      },
      qa_state: "pending",
      zero_glue: true,
      glue_lines: 0,
      created_at: new Date().toISOString()
    });

    // Basename-only local artifact references (kept strictly separate from public `items`)
    localArtifacts[entry.slug] = {
      mp4: `${entry.slug}.mp4`,
      cover: `${entry.slug}.cover.png`,
      cover240: `${entry.slug}.cover240.png`,
      contact: `${entry.slug}.contact.png`,
      wav: `${entry.slug}.mix.wav`,
      qa_json: `${entry.slug}.qa.json`,
      replay_v2: `${entry.slug}.match_replay.v2.jsonl`
    };
  }

  const allOk = gateEntries.every((g) => g.ok) && zeroGlueAudit.zero_glue && zeroGlueAudit.color_clean;
  const dualTrackCounts = {
    deterministic_resim: manifestItems.filter((i) => i.capture_mode === "deterministic_resim").length,
    lockstep_frame_stream: manifestItems.filter((i) => i.capture_mode === "lockstep_frame_stream").length
  };

  const gateReport = {
    schema: "motionarena.gate_lint_report.v3",
    generated_at: new Date().toISOString(),
    ok: allOk,
    total_videos: gateEntries.length,
    passed_videos: gateEntries.filter((g) => g.ok).length,
    dual_track_coverage: dualTrackCounts,
    zero_glue_audit: zeroGlueAudit,
    entries: gateEntries,
    total_wall_elapsed_ms: totalElapsedMs
  };
  fs.writeFileSync(
    path.join(VIDEOS_DIR, "gate_lint_report.json"),
    JSON.stringify(gateReport, null, 2) + "\n",
    "utf8"
  );

  // Verify zero private paths leak inside serialized `items`
  const itemsJson = JSON.stringify(manifestItems);
  if (/\/Users\/|\/Volumes\/|file:\/\//i.test(itemsJson)) {
    throw new Error("SECURITY_FAIL: Private path leaked inside batch_manifest.json items!");
  }

  const batchManifest = {
    schema: "motionarena.batch_manifest.v3",
    generated_at: new Date().toISOString(),
    pipeline: "s5-replay2video",
    compiler_cli: "replay2video.mjs",
    uniform_flags: ["--input", "--out", "--slug", "--duration", "--voice", "--contact-sheet", "--cover", "--cover-240", "--wav-out", "--qa-json"],
    zero_glue: true,
    glue_lines: 0,
    dual_track_coverage: dualTrackCounts,
    gates_passed: allOk,
    items: manifestItems,
    local_artifacts: localArtifacts
  };
  fs.writeFileSync(
    path.join(VIDEOS_DIR, "batch_manifest.json"),
    JSON.stringify(batchManifest, null, 2) + "\n",
    "utf8"
  );

  console.log(`\n[done] batch=${manifestItems.length} allOk=${allOk} dual_track=${JSON.stringify(dualTrackCounts)} total_wall=${(totalElapsedMs / 1000).toFixed(1)}s`);
  if (!allOk) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err?.stack || err);
  process.exit(1);
});
