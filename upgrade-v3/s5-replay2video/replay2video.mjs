#!/usr/bin/env node
/**
 * MotionArena M3 — Zero-Glue 60fps Video Compiler CLI & ESM Library
 *
 * Accepts ANY canonical `match_replay.v2.jsonl` OR legacy MotionArena JSONL trace
 * and compiles a crisp 1080×1920 60fps CFR BT.709 MP4 with ZERO per-game custom glue.
 *
 * Usage:
 *   node replay2video.mjs --input <jsonl> --out <mp4> --slug <id> \
 *     [--duration 16] [--voice 02-vivi] [--no-tts] \
 *     [--contact-sheet <png>] [--cover <png>] [--cover-240 <png>] \
 *     [--qa-json <json>] [--wav-out <wav>] [--narration-text <txt>] \
 *     [--replay-v2-out <jsonl>]
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  parseReplayJsonl,
  normalizeToReplayV2,
  serializeReplayV2,
  validateReplayV2
} from "./replay-v2-adapter.mjs";
import { detectTopHighlights, buildClipPlan } from "./highlight-detector.mjs";
import { computeSixAxes } from "./arena-power-card.mjs";
import {
  renderFramesAndEncodeMp4,
  renderCoverAnd240,
  renderContactSheet,
  extractQaFrames,
  probeMp4
} from "./frame-renderer.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FFMPEG_BIN = fs.existsSync("<LOCAL_BIN>")
  ? "<LOCAL_BIN>"
  : "ffmpeg";

const BANNED_VOICES = new Set(["03-yunzhou", "zh_male_yunzhou_jupiter_bigtts", "kore", "Kore"]);

function buildSilentStereoFallbackWav(outWavPath, durationSec) {
  fs.mkdirSync(path.dirname(path.resolve(outWavPath)), { recursive: true });
  // Subtle non-clipping procedural stereo click/ambient pulse bed so `--no-tts` still carries 1 valid 48kHz stereo track
  const res = spawnSync(FFMPEG_BIN, [
    "-hide_banner", "-y",
    "-f", "lavfi",
    "-i", `anullsrc=channel_layout=stereo:sample_rate=48000`,
    "-t", String(durationSec),
    "-c:a", "pcm_s16le",
    path.resolve(outWavPath)
  ], { encoding: "utf8" });
  if (res.status !== 0 || !fs.existsSync(outWavPath)) {
    throw new Error(`Failed to generate stereo fallback WAV: ${res.stderr}`);
  }
  return {
    wavPath: path.resolve(outWavPath),
    engine: "silent_fallback_no_tts",
    voice: null,
    atempo: 1.0,
    nativeSfxDuckDb: -28,
    integratedLufs: null,
    charCount: 0,
    narrationText: "",
    innerOsStatus: "skipped_no_tts",
    warnings: ["audio-mixer.mjs not used (--no-tts fallback)"]
  };
}

async function tryImportAudioMixer() {
  const p = path.join(__dirname, "audio-mixer.mjs");
  if (!fs.existsSync(p)) return null;
  try {
    return await import(pathToFileURL(p).href);
  } catch {
    return null;
  }
}

function buildDeepLink(meta) {
  const g = encodeURIComponent(String(meta.game_id || "arena"));
  const s = meta.seed !== undefined && meta.seed !== null ? `&seed=${encodeURIComponent(String(meta.seed))}` : "";
  return `?game=${g}${s}&ghost=1`;
}

/**
 * Compile any MotionArena replay JSONL into a 1080×1920 60fps CFR BT.709 MP4.
 */
export async function compileReplayToVideo(opts = {}) {
  const inputPath = opts.input || opts.inputPath;
  const outMp4Path = opts.out || opts.outMp4Path;
  const slug = String(opts.slug || (outMp4Path ? path.basename(outMp4Path, path.extname(outMp4Path)) : "replay"));
  const durationSec = Math.max(8, Math.min(35, Number(opts.duration ?? opts.durationSec ?? 16)));
  const voice = String(opts.voice || "02-vivi");
  const noTts = Boolean(opts.noTts ?? opts["no-tts"]);

  if (!inputPath) throw new Error("compileReplayToVideo: --input <jsonl> is required");
  if (!outMp4Path) throw new Error("compileReplayToVideo: --out <mp4> is required");
  if (BANNED_VOICES.has(voice) || /yunzhou/i.test(voice)) {
    throw new Error(`VOICE_BANNED: "${voice}" is permanently prohibited`);
  }

  const parsed = parseReplayJsonl(inputPath, { strict: false });
  const replayV2 = normalizeToReplayV2(parsed);
  const validation = validateReplayV2(replayV2);
  if (!validation.ok) {
    throw new Error(`INVALID_REPLAY_V2: ${validation.errors.join("; ")}`);
  }

  const replayV2Out = opts.replayV2Out || opts["replay-v2-out"] || null;
  if (replayV2Out) {
    fs.mkdirSync(path.dirname(path.resolve(replayV2Out)), { recursive: true });
    fs.writeFileSync(path.resolve(replayV2Out), serializeReplayV2(replayV2), "utf8");
  }

  const highlights = detectTopHighlights(replayV2, { topN: 3 });
  const clipPlan = buildClipPlan(replayV2, highlights, { durationSec, fps: 60 });
  const sixAxes = computeSixAxes(replayV2, {
    modelId: replayV2.meta.actors?.[0]?.model_id
  });

  // Prepare audio (single clean stereo 48kHz track, Doubao 3.0 1.0x when !noTts)
  const tmpAudioDir = fs.mkdtempSync(path.join(os.tmpdir(), "ma-aud-"));
  const requestedWav = opts.wavOut || opts["wav-out"] || null;
  const targetWavPath = requestedWav ? path.resolve(requestedWav) : path.join(tmpAudioDir, `${slug}.mix.wav`);
  let audioSummary;

  try {
    const audioMixer = await tryImportAudioMixer();
    if (audioMixer && typeof audioMixer.buildSingleTrackAudioMix === "function") {
      const narrationText = noTts
        ? ""
        : (opts.narrationText || opts["narration-text"] || (
            typeof audioMixer.buildNarrationScript === "function"
              ? audioMixer.buildNarrationScript(replayV2, highlights, durationSec)
              : ""
          ));
      audioSummary = await audioMixer.buildSingleTrackAudioMix({
        replayV2,
        highlights,
        clipPlan,
        sfxCues: clipPlan.sfx_cues,
        durationSec,
        voice,
        noTts,
        narrationText,
        outWav: targetWavPath,
        wavPath: targetWavPath,
        outWavPath: targetWavPath,
        includeBed: true
      });
    } else if (noTts) {
      audioSummary = buildSilentStereoFallbackWav(targetWavPath, durationSec);
    } else {
      throw new Error("audio-mixer.mjs not found; run with --no-tts for visual-only smoke test");
    }

    const mixAudioPath = audioSummary.aacPath && fs.existsSync(audioSummary.aacPath)
      ? audioSummary.aacPath
      : (audioSummary.wavPath && fs.existsSync(audioSummary.wavPath) ? audioSummary.wavPath : targetWavPath);

    // Render 60fps CFR BT.709 MP4 via direct rawvideo pipe
    const renderRes = await renderFramesAndEncodeMp4({
      replayV2,
      highlights,
      clipPlan,
      sixAxes,
      outMp4Path: path.resolve(outMp4Path),
      audioPath: mixAudioPath
    });

    // Optional Cover + 240px Mobile Feed Preview
    const coverPath = opts.cover || opts.coverPath || null;
    const cover240Path = opts.cover240 || opts["cover-240"] || opts.cover240Path || null;
    if (coverPath || cover240Path) {
      await renderCoverAnd240({
        replayV2,
        highlights,
        clipPlan,
        sixAxes,
        coverPath: coverPath ? path.resolve(coverPath) : null,
        cover240Path: cover240Path ? path.resolve(cover240Path) : null
      });
    }

    // Optional 3x2 Contact Sheet directly grabbed from encoded MP4
    const contactSheetPath = opts.contactSheet || opts["contact-sheet"] || opts.contactSheetPath || null;
    if (contactSheetPath) {
      const sheetLabels = ["01 HOOK", "02 H1", "03 PEAK", "04 H2", "05 H3", "06 POWER CARD"];
      await renderContactSheet({
        mp4Path: path.resolve(outMp4Path),
        timestampsS: clipPlan.contact_timestamps_s,
        outPath: path.resolve(contactSheetPath),
        title: `${replayV2.meta.title_zh} · ${replayV2.meta.replay_capture_mode}`,
        labels: sheetLabels
      });
    }

    const ffprobeSummary = probeMp4(outMp4Path);

    // Optional S-Tier 3-Frame QA Receipt JSON
    const qaJsonPath = opts.qaJson || opts["qa-json"] || opts.qaJsonPath || null;
    let qaFramePaths = [];
    let qaReceipt = null;
    if (qaJsonPath) {
      const qaDir = path.join(path.dirname(path.resolve(qaJsonPath)), "_qa_frames");
      qaFramePaths = extractQaFrames({
        mp4Path: path.resolve(outMp4Path),
        timestampsS: clipPlan.qa_timestamps_s,
        outDir: qaDir,
        slug
      });
      qaReceipt = {
        schema: "motionarena.qa_receipt.v3",
        slug,
        match_id: replayV2.meta.match_id,
        game_id: replayV2.meta.game_id,
        title_zh: replayV2.meta.title_zh,
        capture_mode: highlights.capture_mode,
        capture_mode_reason: highlights.capture_mode_reason,
        deep_link: buildDeepLink(replayV2.meta),
        zero_glue: true,
        glue_lines: 0,
        source_trace: replayV2.meta.source_trace,
        source_sha256: replayV2.meta.source_sha256,
        timestamps_s: clipPlan.qa_timestamps_s,
        frame_paths: qaFramePaths,
        highlights_count: highlights.highlights.length,
        top_swing: highlights.top_swing,
        ffprobe_summary: ffprobeSummary,
        audio_summary: {
          engine: audioSummary.engine || (noTts ? "no_tts" : "doubao"),
          voice: audioSummary.voice || (noTts ? null : voice),
          atempo: audioSummary.atempo ?? 1.0,
          native_sfx_duck_db: audioSummary.nativeSfxDuckDb ?? -28,
          integrated_lufs: audioSummary.integratedLufs ?? null,
          char_count: audioSummary.charCount ?? 0,
          narration_text: audioSummary.narrationText || "",
          inner_os_status: audioSummary.innerOsStatus || "skipped"
        },
        render_elapsed_ms: renderRes.elapsed_ms,
        created_at: new Date().toISOString()
      };
      fs.mkdirSync(path.dirname(path.resolve(qaJsonPath)), { recursive: true });
      fs.writeFileSync(path.resolve(qaJsonPath), JSON.stringify(qaReceipt, null, 2) + "\n", "utf8");
    }

    return {
      ok: true,
      slug,
      outPath: path.resolve(outMp4Path),
      replayV2Path: replayV2Out ? path.resolve(replayV2Out) : null,
      contactSheetPath: contactSheetPath ? path.resolve(contactSheetPath) : null,
      coverPath: coverPath ? path.resolve(coverPath) : null,
      cover240Path: cover240Path ? path.resolve(cover240Path) : null,
      wavPath: requestedWav ? path.resolve(requestedWav) : null,
      qaJsonPath: qaJsonPath ? path.resolve(qaJsonPath) : null,
      capture_mode: highlights.capture_mode,
      capture_mode_reason: highlights.capture_mode_reason,
      deep_link: buildDeepLink(replayV2.meta),
      ffprobe_summary: ffprobeSummary,
      audio_summary: audioSummary,
      render_elapsed_ms: renderRes.elapsed_ms,
      zero_glue: true,
      glue_lines: 0
    };
  } finally {
    if (!requestedWav) {
      fs.rmSync(tmpAudioDir, { recursive: true, force: true });
    }
  }
}

function parseCliArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const key = a.slice(2);
    if (key === "no-tts") {
      opts.noTts = true;
      continue;
    }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      opts[key] = next;
      i++;
    } else {
      opts[key] = true;
    }
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const opts = parseCliArgs(process.argv.slice(2));
  compileReplayToVideo(opts)
    .then((res) => {
      process.stdout.write(JSON.stringify(res, null, 2) + "\n");
    })
    .catch((err) => {
      process.stderr.write(`${err?.stack || err}\n`);
      process.exit(1);
    });
}
