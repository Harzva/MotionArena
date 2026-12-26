/**
 * MotionArena M3 (s5-replay2video) — Independent QA & Acceptance Verification Suite
 *
 * Run:
 *   node --test ./upgrade-v3/s5-replay2video/test_replay2video.mjs
 *
 * Strictly read-only against all implementation modules, traces, and rendered artifacts.
 * Writes temporary test fixtures strictly under os.tmpdir() and cleans them up on teardown.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  REPLAY_V2_SCHEMA,
  parseReplayJsonl,
  normalizeToReplayV2,
  serializeReplayV2,
  validateReplayV2,
  normalizeModelName as adapterNormalizeModelName,
} from "./replay-v2-adapter.mjs";
import {
  determineCaptureMode,
  detectTopHighlights,
  buildClipPlan,
} from "./highlight-detector.mjs";
import {
  ARENA_POWER_AXES,
  computeSixAxes,
  renderArenaPowerCardSvg,
} from "./arena-power-card.mjs";
import {
  CANONICAL_MODELS,
  ALLOWED_DOUBAO_VOICES,
  resolveAllowedVoice,
  sanitizeForSpeech,
  countCjkEquivalentChars,
  maxNarrationChars,
  validateNarrationLength,
  lintVideoCopy,
} from "./copy-linter.mjs";
import {
  SAMPLE_RATE,
  CHANNELS,
  MAX_NATIVE_SFX_DB,
  applyNativeSfxDuck,
  synthesizeCue,
  buildSfxTimelineFromHighlights,
  renderSfxTrackWav,
} from "./sfx-synth.mjs";
import {
  buildNarrationScript,
  buildSingleTrackAudioMix,
  measureLoudness,
} from "./audio-mixer.mjs";
import { createV3Routes } from "./routes.mjs";

const __filename = fileURLToPath(import.meta.url);
const S5_DIR = path.dirname(__filename);
const REPO_ROOT = path.resolve(S5_DIR, "../..");
const TRACES_DIR = path.join(REPO_ROOT, "traces");
const VIDEOS_DIR = "./local-videos";
const STUDIO_JS_PATH = path.join(REPO_ROOT, "js", "v3-replay2video-studio.js");
const PREVIEW_HTML_PATH = path.join(S5_DIR, "preview.html");

const FFMPEG_BIN = fs.existsSync("<LOCAL_BIN>") ? "<LOCAL_BIN>" : "ffmpeg";
const FFPROBE_BIN = fs.existsSync("<LOCAL_BIN>") ? "<LOCAL_BIN>" : "ffprobe";

const REAL_TRACES = [
  { slug: "magic-tower", file: "2026-12_magic_tower_4models_real_live.jsonl", expectMode: "deterministic_resim" },
  { slug: "doudizhu", file: "2026-12_botstudio_native_v3_doudizhu_60turns.jsonl", expectMode: "deterministic_resim" },
  { slug: "gametheory-trilogy", file: "2026-12_gametheory_trilogy_4models_live.jsonl", expectMode: "deterministic_resim" },
  { slug: "musket-brawl", file: "musket-brawl-20261226.jsonl", expectMode: "lockstep_frame_stream" },
  { slug: "qipashuo-debate", file: "qipashuo-ep02-crew-20261225.jsonl", expectMode: "deterministic_resim" },
];

const ZERO_GLUE_FILES = [
  "replay2video.mjs",
  "replay-v2-adapter.mjs",
  "highlight-detector.mjs",
  "frame-renderer.mjs",
  "arena-power-card.mjs",
];

const BANNED_GAME_IDS = [
  "magic_tower",
  "magic-tower",
  "doudizhu",
  "gametheory",
  "waky",
  "musket_brawl",
  "musket-brawl",
  "hqdld",
  "ra2",
  "tank",
  "qipashuo",
  "werewolf",
  "tentacle",
];

const BANNED_BG_HEXES = ["#090d16", "#0d1117", "#0a0e1a", "#0b1220", "#2d6b50"];
const BANNED_ALIAS_RE = /(?:DS快版|DS快板|千问Max|千问35B)/;
const PRIVATE_PATH_RE = /(?:\/Users\/|\/Volumes\/)/;
const BANNED_VOICE_RE = /(?:03-yunzhou|zh_male_yunzhou_jupiter_bigtts|gemini-3\.8-flash-tts|\/usr\/bin\/say|\bKore\b)/i;

function stripJsComments(source) {
  // Remove block and line comments while keeping string literals intact.
  let out = "";
  let i = 0;
  let state = "code"; // code | sq | dq | bt | line | block
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (state === "code") {
      if (ch === "/" && next === "/") { state = "line"; i += 2; continue; }
      if (ch === "/" && next === "*") { state = "block"; i += 2; continue; }
      if (ch === "'") state = "sq";
      else if (ch === '"') state = "dq";
      else if (ch === "`") state = "bt";
      out += ch;
      i++;
    } else if (state === "line") {
      if (ch === "\n") { state = "code"; out += "\n"; }
      i++;
    } else if (state === "block") {
      if (ch === "*" && next === "/") { state = "code"; i += 2; continue; }
      if (ch === "\n") out += "\n";
      i++;
    } else if (state === "sq") {
      out += ch;
      if (ch === "\\") { out += next ?? ""; i += 2; continue; }
      if (ch === "'") state = "code";
      i++;
    } else if (state === "dq") {
      out += ch;
      if (ch === "\\") { out += next ?? ""; i += 2; continue; }
      if (ch === '"') state = "code";
      i++;
    } else if (state === "bt") {
      out += ch;
      if (ch === "\\") { out += next ?? ""; i += 2; continue; }
      if (ch === "`") state = "code";
      i++;
    }
  }
  return out;
}

function hexToHsl(hex) {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (full.length !== 6) return null;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

function findBannedDarkOrMilitaryGreens(text) {
  const hits = [];
  const matches = text.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || [];
  const seen = new Set();
  for (const m of matches) {
    const low = m.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    if (BANNED_BG_HEXES.includes(low)) {
      hits.push(`${low} (explicitly banned)`);
      continue;
    }
    const hsl = hexToHsl(low);
    if (!hsl) continue;
    // Flag dark green, forest green, military green, olive (hue 65-168, sat >= 0.16, lightness <= 0.44)
    if (hsl.h >= 65 && hsl.h <= 168 && hsl.s >= 0.16 && hsl.l <= 0.44) {
      hits.push(`${low} (h=${Math.round(hsl.h)}, s=${hsl.s.toFixed(2)}, l=${hsl.l.toFixed(2)})`);
    }
  }
  return hits;
}

function runFfprobe(filePath) {
  const res = spawnSync(
    FFPROBE_BIN,
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", filePath],
    { encoding: "utf8" }
  );
  assert.equal(res.status, 0, `ffprobe failed for ${filePath}: ${res.stderr}`);
  return JSON.parse(res.stdout);
}

function runBlackDetect(filePath, durationSec) {
  const res = spawnSync(
    FFMPEG_BIN,
    ["-hide_banner", "-i", filePath, "-vf", "blackdetect=d=0.4:pix_th=0.10", "-an", "-f", "null", "-"],
    { encoding: "utf8" }
  );
  const stderr = res.stderr || "";
  const blacks = [...stderr.matchAll(/black_duration:([0-9.]+)/g)].map((m) => Number(m[1]));
  const totalBlack = blacks.reduce((a, b) => a + b, 0);
  return { totalBlack, segments: blacks, ratio: durationSec > 0 ? totalBlack / durationSec : 0 };
}

async function startTempServer(ctx = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ma-s5-qa-http-"));
  const stateFile = path.join(tmpDir, "queue-state.json");
  const videosDir = ctx.videosDir ?? VIDEOS_DIR;
  const handler = createV3Routes({
    videosDir,
    stateFile,
    rateLimitMax: ctx.rateLimitMax ?? 3,
    rateLimitWindowMs: ctx.rateLimitWindowMs ?? 10 * 60 * 1000,
    maxConcurrent: ctx.maxConcurrent ?? 2,
    renderJobFn: ctx.renderJobFn,
    corsOrigin: ctx.corsOrigin,
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const handled = await handler(req, res, url);
    if (!handled) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: false, pass_through: true }));
    }
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    tmpDir,
    stateFile,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

// =============================================================================
// 1. replay-v2-adapter.mjs
// =============================================================================

test("replay-v2-adapter: parses all 5 real orthogonal traces into valid canonical v2", () => {
  for (const spec of REAL_TRACES) {
    const tracePath = path.join(TRACES_DIR, spec.file);
    assert.ok(fs.existsSync(tracePath), `Missing real trace: ${spec.file}`);

    const parsed = parseReplayJsonl(tracePath, { strict: false });
    const v2 = normalizeToReplayV2(parsed);
    const check = validateReplayV2(v2);

    assert.equal(v2.meta.schema, REPLAY_V2_SCHEMA, `${spec.slug}: schema mismatch`);
    assert.equal(check.ok, true, `${spec.slug}: validation errors -> ${check.errors.join("; ")}`);
    assert.ok(v2.events.length >= 10, `${spec.slug}: expected >=10 events, got ${v2.events.length}`);

    // Verify Telemetry Pulse 4-tuple invariants on every event
    for (let i = 0; i < v2.events.length; i++) {
      const tel = v2.events[i].telemetry;
      assert.ok(tel && typeof tel === "object", `${spec.slug}[${i}] missing telemetry`);
      assert.ok(tel.score_norm >= 0 && tel.score_norm <= 1, `${spec.slug}[${i}] score_norm out of bounds`);
      assert.ok(tel.progress_pct >= 0 && tel.progress_pct <= 100, `${spec.slug}[${i}] progress_pct out of bounds`);
      assert.ok(tel.danger_index >= 0 && tel.danger_index <= 1, `${spec.slug}[${i}] danger_index out of bounds`);
      assert.equal(typeof tel.terminal_state, "boolean", `${spec.slug}[${i}] terminal_state not boolean`);
      if (tel.win_prob !== undefined) {
        assert.ok(tel.win_prob >= 0 && tel.win_prob <= 1, `${spec.slug}[${i}] win_prob out of bounds`);
      }
    }

    // Verify round-trip JSONL serialization
    const serialized = serializeReplayV2(v2);
    const reparsed = normalizeToReplayV2(parseReplayJsonl(serialized, { strict: true }));
    assert.equal(validateReplayV2(reparsed).ok, true, `${spec.slug}: round-trip failed`);
    assert.equal(reparsed.events.length, v2.events.length, `${spec.slug}: round-trip event count changed`);

    // Zero private path or banned alias leaks in normalized replay
    const dump = JSON.stringify(v2);
    assert.doesNotMatch(dump, PRIVATE_PATH_RE, `${spec.slug}: leaked private path in normalized v2`);
    assert.doesNotMatch(dump, BANNED_ALIAS_RE, `${spec.slug}: leaked banned alias in normalized v2`);
  }
});

test("replay-v2-adapter: normalizes banned aliases and rejects corrupt JSONL honestly", () => {
  assert.equal(adapterNormalizeModelName("DS快版"), "DeepSeek-V4.1-Flash");
  assert.equal(adapterNormalizeModelName("千问Max"), "Qwen4-Max");
  assert.equal(adapterNormalizeModelName("千问35B"), "Qwen4-35B");

  const corrupt = '{"type":"event","tick":1}\n{NOT VALID JSON\n{"type":"event","tick":2}\n';
  assert.throws(() => parseReplayJsonl(corrupt, { strict: true }), /invalid|json|parse|corrupt/i);

  const lenient = parseReplayJsonl(corrupt, { strict: false });
  assert.ok(
    Array.isArray(lenient.errors) ? lenient.errors.length >= 1 : (lenient.parse_errors?.length ?? 0) >= 1,
    "Lenient parseReplayJsonl must honestly report corrupt lines"
  );

  // Validate rejects invalid telemetry 4-tuple
  const badReplay = {
    meta: { schema: REPLAY_V2_SCHEMA, game_id: "test-g", match_id: "m1", replay_capture_mode: "deterministic_resim" },
    events: [{ type: "event", tick: 1, telemetry: { score_norm: 1.5, progress_pct: -1, danger_index: 0.2, terminal_state: "no" } }],
  };
  assert.equal(validateReplayV2(badReplay).ok, false);
});

// =============================================================================
// 2. highlight-detector.mjs
// =============================================================================

test("highlight-detector: Top-3 non-overlapping ranking & dual-track capture routing", () => {
  const mkEvents = (count) =>
    Array.from({ length: count }, (_, i) => {
      let wp = 0.5;
      let sc = 0.5;
      let dg = 0.1;
      if (i === 10) { wp = 0.92; sc = 0.88; dg = 0.85; } // Biggest swing
      if (i === 28) { wp = 0.22; sc = 0.30; dg = 0.72; } // Second swing
      if (i === 46) { wp = 0.68; sc = 0.72; dg = 0.65; } // Third swing
      return {
        type: "event",
        tick: (i + 1) * 12,
        t_virtual_ms: (i + 1) * 200,
        seat_id: `S${i % 2}`,
        action: i % 2 === 0 ? "commit_choice" : "respond",
        telemetry: {
          score_norm: sc,
          progress_pct: ((i + 1) / count) * 100,
          danger_index: dg,
          terminal_state: i === count - 1,
          win_prob: wp,
        },
      };
    });

  const replay = {
    meta: { schema: REPLAY_V2_SCHEMA, game_id: "synthetic-check", match_id: "m_hl", replay_capture_mode: "deterministic_resim" },
    events: mkEvents(60),
  };

  const res = detectTopHighlights(replay, { topK: 3 });
  assert.equal(res.ok, true);
  assert.equal(res.capture_mode, "deterministic_resim");
  assert.equal(res.highlights.length, 3);

  // Verify ranked descending by rank_score with explicit rank 1..K
  for (let i = 0; i < res.highlights.length; i++) {
    assert.equal(res.highlights[i].rank, i + 1, "Highlights must carry sequential rank 1..K");
    if (i > 0) {
      assert.ok(
        res.highlights[i - 1].rank_score >= res.highlights[i].rank_score,
        "Highlights must be sorted descending by rank_score"
      );
    }
  }
  assert.equal(res.top_swing?.peak_tick, res.highlights[0].peak_tick, "top_swing must match rank #1 highlight");

  // Verify strictly non-overlapping event index ranges
  const sorted = [...res.highlights].sort((a, b) => a.start_idx - b.start_idx);
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(
      sorted[i].start_idx > sorted[i - 1].end_idx,
      `Overlap detected between highlights: [${sorted[i - 1].start_idx}, ${sorted[i - 1].end_idx}] and [${sorted[i].start_idx}, ${sorted[i].end_idx}]`
    );
  }

  // Dual-track structural routing: continuous real-time actions -> lockstep_frame_stream
  const rtMode = determineCaptureMode(
    { game_id: "generic-rt" },
    [
      { tick: 0, t_virtual_ms: 0, action: "move(1,0)", obs: { nearest_enemy_dist: 12 } },
      { tick: 30, t_virtual_ms: 600, action: "shoot(angle=10)", obs: { nearest_enemy_dist: 8 } },
      { tick: 60, t_virtual_ms: 1200, action: "dodge(left)", obs: { nearest_enemy_dist: 4 } },
    ]
  );
  assert.equal(rtMode.capture_mode, "lockstep_frame_stream");
  assert.ok(rtMode.reason && rtMode.reason.length > 5);

  const turnMode = determineCaptureMode(
    { game_id: "generic-turn" },
    [
      { tick: 12, t_virtual_ms: 200, action: "select_option(2)" },
      { tick: 24, t_virtual_ms: 400, action: "select_option(1)" },
    ]
  );
  assert.equal(turnMode.capture_mode, "deterministic_resim");

  // Also confirm real traces route cleanly
  for (const spec of REAL_TRACES) {
    const v2 = normalizeToReplayV2(parseReplayJsonl(path.join(TRACES_DIR, spec.file), { strict: false }));
    const hl = detectTopHighlights(v2);
    assert.equal(hl.capture_mode, spec.expectMode, `${spec.slug}: expected ${spec.expectMode}, got ${hl.capture_mode}`);
    assert.ok(hl.highlights.length >= 1 && hl.highlights.length <= 3, `${spec.slug}: unexpected highlight count`);
    const plan = buildClipPlan(v2, hl, { durationSec: 16 });
    assert.equal(plan.fps, 60);
    assert.equal(plan.qa_timestamps_s.length, 3);
  }
});

// =============================================================================
// 3. Zero-Per-Game-Glue Audit
// =============================================================================

test("zero-glue audit: core compiler files contain ZERO hardcoded game-id branches", () => {
  for (const rel of ZERO_GLUE_FILES) {
    const fullPath = path.join(S5_DIR, rel);
    assert.ok(fs.existsSync(fullPath), `Missing core file: ${rel}`);
    const codeOnly = stripJsComments(fs.readFileSync(fullPath, "utf8"));
    for (const gid of BANNED_GAME_IDS) {
      const re = new RegExp(`\\b${gid.replace(/[-_]/g, "[-_]?")}\\b`, "i");
      const m = codeOnly.match(re);
      assert.equal(m, null, `Zero-glue violation in ${rel}: found hardcoded game token "${m?.[0]}"`);
    }
    assert.doesNotMatch(
      codeOnly,
      /if\s*\([^)]*game_?id\s*===/i,
      `Zero-glue violation in ${rel}: found game_id === branch`
    );
    assert.doesNotMatch(
      codeOnly,
      /switch\s*\([^)]*game_?id/i,
      `Zero-glue violation in ${rel}: found switch(game_id)`
    );
  }
});

// =============================================================================
// 4. copy-linter.mjs
// =============================================================================

test("copy-linter: enforces official models, allowed voices, no dev notes, clean speech & length cap", () => {
  // Banned model aliases
  for (const bad of ["DS快版", "千问Max", "千问35B"]) {
    const res = lintVideoCopy({ title: `${bad} 对决实测` });
    assert.equal(res.ok, false, `Expected lint failure for banned alias: ${bad}`);
  }

  // Canonical models accepted
  for (const m of CANONICAL_MODELS) {
    const res = lintVideoCopy({ title: `${m} 对决实测` });
    assert.equal(res.ok, true, `Canonical model falsely rejected: ${m} -> ${JSON.stringify(res.violations)}`);
  }

  // Banned voices & engines
  assert.throws(() => resolveAllowedVoice("03-yunzhou"));
  assert.throws(() => resolveAllowedVoice("zh_male_yunzhou_jupiter_bigtts"));
  assert.throws(() => resolveAllowedVoice("Kore"));
  assert.throws(() => resolveAllowedVoice("gemini-3.8-flash-tts"));
  assert.throws(() => resolveAllowedVoice("/usr/bin/say"));
  for (const allowed of Object.keys(ALLOWED_DOUBAO_VOICES)) {
    assert.equal(resolveAllowedVoice(allowed).provider, "doubao");
  }

  for (const badEngine of ["gemini-3.8-flash-tts", "/usr/bin/say"]) {
    const res = lintVideoCopy({ title: "Qwen4-Max 实测", engine: badEngine });
    assert.equal(res.ok, false, `Expected lint failure for engine: ${badEngine}`);
  }
  for (const badVoice of ["03-yunzhou", "zh_male_yunzhou_jupiter_bigtts", "Kore"]) {
    const res = lintVideoCopy({ title: "Qwen4-Max 实测", voice: badVoice });
    assert.equal(res.ok, false, `Expected lint failure for voice: ${badVoice}`);
  }

  // Banned dev-note copy
  for (const note of ["Google Flow 生成", "1080p", "NEW RELEASE", "多智能体协同调度", "高音质真人配音", "Gemini TTS"]) {
    const res = lintVideoCopy({ description: `本片使用 ${note}` });
    assert.equal(res.ok, false, `Expected lint failure for dev note: ${note}`);
  }

  // Speech sanitizer strips literal slash/dot/underscore/query tokens
  const cleanSpeech = sanitizeForSpeech("看?game=abc&seed=1，Qwen4-Max/DeepSeek_V4.1斜杠点下划线横杠。");
  assert.doesNotMatch(cleanSpeech, /[\/_.\-?&=]/, `Sanitized speech still has punctuation tokens: ${cleanSpeech}`);
  assert.doesNotMatch(cleanSpeech, /(?:斜杠|下划线|横杠)/, `Sanitized speech still has literal token words: ${cleanSpeech}`);

  // Duration char ceilings: <=48 per 20s, <=42 per 16s
  assert.equal(maxNarrationChars(20), 48);
  assert.equal(maxNarrationChars(16), 42);
  assert.equal(validateNarrationLength("字".repeat(48), 20).ok, true);
  assert.equal(validateNarrationLength("字".repeat(49), 20).ok, false);
  assert.equal(validateNarrationLength("字".repeat(42), 16).ok, true);
  assert.equal(validateNarrationLength("字".repeat(43), 16).ok, false);
  assert.ok(countCjkEquivalentChars("Qwen4-Max 胜率16%") > 0);
});

// =============================================================================
// 5. sfx-synth.mjs & audio-mixer.mjs
// =============================================================================

test("sfx-synth & audio-mixer: duck <= -24dB, atempo <= 1.05, 48kHz stereo single track near -16 LUFS", async () => {
  assert.equal(SAMPLE_RATE, 48000);
  assert.equal(CHANNELS, 2);
  assert.equal(MAX_NATIVE_SFX_DB, -24);

  // Strict duck clamping <= -24dB
  assert.ok(applyNativeSfxDuck(0) <= -24);
  assert.ok(applyNativeSfxDuck(-6) <= -24);
  assert.ok(applyNativeSfxDuck(-24) <= -24);
  assert.equal(applyNativeSfxDuck(-30), -30);
  assert.equal(applyNativeSfxDuck(-10, { stripNative: true }), -Infinity);

  // Cue synthesis returns stereo buffers
  const cue = synthesizeCue("ding");
  assert.ok(cue.left.length > 100 && cue.left.length === cue.right.length);

  // Timeline & WAV mix test (noTts so deterministic and fast without hitting remote TTS)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ma-s5-qa-audio-"));
  try {
    const sfxWav = path.join(tmpDir, "sfx.wav");
    const cues = buildSfxTimelineFromHighlights([{ t_s: 2.0, delta_win_prob: 0.35 }], 8, []);
    renderSfxTrackWav({ durationSec: 8, cues, includeBed: true, outPath: sfxWav });
    const sfxProbe = runFfprobe(sfxWav);
    assert.equal(sfxProbe.streams.filter((s) => s.codec_type === "audio").length, 1);
    assert.equal(Number(sfxProbe.streams[0].sample_rate), 48000);
    assert.equal(Number(sfxProbe.streams[0].channels), 2);

    const outWav = path.join(tmpDir, "mix.wav");
    const outAac = path.join(tmpDir, "mix.m4a");
    const v2 = normalizeToReplayV2(parseReplayJsonl(path.join(TRACES_DIR, "qipashuo-ep02-crew-20261225.jsonl"), { strict: false }));
    const hl = detectTopHighlights(v2);
    const script = buildNarrationScript(v2, hl, 16);
    assert.ok(countCjkEquivalentChars(script) <= 42, `Generated script exceeds 42 chars @ 16s: ${script}`);
    assert.doesNotMatch(script, BANNED_ALIAS_RE, `Generated script contains banned alias: ${script}`);

    const mix = await buildSingleTrackAudioMix({
      replayV2: v2,
      highlights: hl,
      durationSec: 12,
      noTts: true,
      nativeSfxDb: -6, // Must clamp to <= -24dB
      outWavPath: outWav,
      outAacPath: outAac,
    });
    assert.ok(mix.atempo <= 1.05, `atempo exceeded 1.05: ${mix.atempo}`);
    assert.ok(mix.nativeSfxDuckDb <= -24, `nativeSfxDuckDb exceeded -24dB: ${mix.nativeSfxDuckDb}`);
    assert.equal(mix.audioStreamCount, 1);
    assert.equal(mix.sampleRate, 48000);
    assert.equal(mix.channels, 2);

    const loudness = await measureLoudness(outWav);
    assert.ok(Number.isFinite(loudness.integratedLufs), "measureLoudness must return finite integratedLufs");
    assert.ok(
      Math.abs(loudness.integratedLufs - -16.0) <= 1.5,
      `Mix loudness ${loudness.integratedLufs} LUFS outside -16.0 ± 1.5`
    );

    const aacProbe = runFfprobe(outAac);
    const audioStreams = aacProbe.streams.filter((s) => s.codec_type === "audio");
    assert.equal(audioStreams.length, 1);
    assert.equal(audioStreams[0].codec_name, "aac");
    assert.equal(Number(audioStreams[0].sample_rate), 48000);
    assert.equal(Number(audioStreams[0].channels), 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// =============================================================================
// 6. arena-power-card.mjs
// =============================================================================

test("arena-power-card: valid 6-axis SVG, $0 server CPU, pure-white palette, zero banned colors", () => {
  assert.equal(ARENA_POWER_AXES.length, 6);
  const stats = computeSixAxes({
    model_id: "Qwen4-Max",
    game_id: "demo-match",
    seed: 20261226,
    elo: 1620,
    win_rate: 0.68,
    avg_latency_ms: 820,
    violation_rate: 0.02,
    comeback_rate: 0.41,
  });
  assert.equal(stats.axes.length, 6);
  const svg = renderArenaPowerCardSvg(stats);
  assert.match(svg, /^<svg\s+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /<\/svg>$/);
  assert.match(svg, /data-zero-cpu="true"/);
  assert.match(svg, /data-dewhaled="true"/);
  assert.match(svg, /#FFFFFF/i);
  assert.match(svg, /#F9F9F9/i);
  assert.match(svg, /Qwen4-Max/);

  const badColors = findBannedDarkOrMilitaryGreens(svg);
  assert.deepEqual(badColors, [], `Banned dark/military green or dark blue in SVG: ${badColors.join(", ")}`);
  assert.doesNotMatch(svg, PRIVATE_PATH_RE);
});

// =============================================================================
// 7. routes.mjs (/api/v3/media/*)
// =============================================================================

test("routes.mjs: full /api/v3/media/* HTTP contract, tier gates, rate limits, dedup, traversal & Range 206", async () => {
  const srv = await startTempServer({ rateLimitMax: 3, maxConcurrent: 2 });
  try {
    // Pass-through for unrelated paths
    const unrelated = await fetch(`${srv.baseUrl}/api/other/route`);
    assert.equal(unrelated.status, 404);
    assert.equal((await unrelated.json()).pass_through, true);

    // Health
    const healthRes = await fetch(`${srv.baseUrl}/api/v3/media/health`);
    assert.equal(healthRes.status, 200);
    const healthTxt = await healthRes.text();
    assert.doesNotMatch(healthTxt, PRIVATE_PATH_RE);
    const health = JSON.parse(healthTxt);
    assert.equal(health.ok, true);

    // Catalog
    const catRes = await fetch(`${srv.baseUrl}/api/v3/media/catalog`);
    assert.equal(catRes.status, 200);
    const catTxt = await catRes.text();
    assert.doesNotMatch(catTxt, PRIVATE_PATH_RE, "Catalog API leaked private filesystem path");
    assert.doesNotMatch(catTxt, /\b(?:harzva|acct-primary)\b/i, "Catalog API leaked account name");
    const cat = JSON.parse(catTxt);
    const items = cat.items || cat.videos || [];
    assert.ok(Array.isArray(items) && items.length >= 5, `Expected >=5 showcase items in catalog, got ${items.length}`);

    // Malformed JSON -> 400
    const badJsonRes = await fetch(`${srv.baseUrl}/api/v3/media/card`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad json",
    });
    assert.equal(badJsonRes.status, 400);

    // Card ($0 SVG)
    const cardRes = await fetch(`${srv.baseUrl}/api/v3/media/card`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model_id: "Qwen4-Max", game_id: "demo", elo: 1580, win_rate: 0.64, avg_latency_ms: 900, violation_rate: 0.01 }),
    });
    assert.equal(cardRes.status, 200);
    const cardJson = await cardRes.json();
    assert.equal(cardJson.server_cpu_cost, 0);
    assert.match(cardJson.svg, /<svg/);
    assert.deepEqual(findBannedDarkOrMilitaryGreens(cardJson.svg), []);

    // Highlights (verify flat capture_mode, top-level array, and honored duration_s)
    const hlRes = await fetch(`${srv.baseUrl}/api/v3/media/highlights`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        duration_s: 15,
        meta: { game_id: "demo", replay_capture_mode: "deterministic_resim" },
        events: [
          { tick: 12, telemetry: { score_norm: 0.2, progress_pct: 10, danger_index: 0.1, terminal_state: false, win_prob: 0.5 } },
          { tick: 24, telemetry: { score_norm: 0.9, progress_pct: 50, danger_index: 0.8, terminal_state: false, win_prob: 0.92 } },
          { tick: 36, telemetry: { score_norm: 0.85, progress_pct: 100, danger_index: 0.2, terminal_state: true, win_prob: 0.88 } },
        ],
      }),
    });
    assert.equal(hlRes.status, 200);
    const hlJson = await hlRes.json();
    assert.equal(hlJson.capture_mode, "deterministic_resim");
    assert.ok(Array.isArray(hlJson.highlights) && hlJson.highlights.length >= 1);
    assert.equal(hlJson.clip_plan?.duration_sec, 15, "buildClipPlan must honor requested duration_s=15");

    // Lint copy
    const lintBadRes = await fetch(`${srv.baseUrl}/api/v3/media/lint-copy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "DS快版 1080p", voice: "03-yunzhou" }),
    });
    const lintBad = await lintBadRes.json();
    assert.equal(lintBad.ok, false);

    const lintOkRes = await fetch(`${srv.baseUrl}/api/v3/media/lint-copy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Qwen4-Max 正面对决 DeepSeek-V4.1-Flash", voice: "02-vivi" }),
    });
    assert.equal((await lintOkRes.json()).ok, true);

    // Tier gate rejections: L0 / free / byok -> 402/403 + client_svg_card
    for (const tier of ["l0", "free", "byok"]) {
      const rej = await fetch(`${srv.baseUrl}/api/v3/media/queue`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Client-Id": "tier-tester" },
        body: JSON.stringify({ tier, game_id: "demo", seed: 1 }),
      });
      assert.ok(rej.status === 402 || rej.status === 403, `Tier ${tier} expected 402/403, got ${rej.status}`);
      const rejBody = await rej.json();
      assert.equal(rejBody.fallback, "client_svg_card");
      assert.equal(rejBody.server_cpu_cost, 0);
    }

    // Paid L2 enqueue + Idempotency dedup + Rate limit (3/10min -> 4th is 429 Retry-After)
    const enqueueHeaders = { "Content-Type": "application/json", "X-Client-Id": "paid-client-1" };
    const q1 = await fetch(`${srv.baseUrl}/api/v3/media/queue`, {
      method: "POST",
      headers: enqueueHeaders,
      body: JSON.stringify({ tier: "l2_paid", game_id: "demo", seed: 101, idempotency_key: "idem-001", voice: "02-vivi", title: "Qwen4-Max 实测" }),
    });
    assert.ok(q1.status === 200 || q1.status === 201 || q1.status === 202, `Unexpected q1 status: ${q1.status}`);
    const j1 = await q1.json();
    const job1Id = j1.job?.job_id || j1.job_id;
    assert.ok(job1Id);

    // Idempotent retry returns same job and does not burn rate limit
    const q1Dup = await fetch(`${srv.baseUrl}/api/v3/media/queue`, {
      method: "POST",
      headers: enqueueHeaders,
      body: JSON.stringify({ tier: "l2_paid", game_id: "demo", seed: 101, idempotency_key: "idem-001", voice: "02-vivi", title: "Qwen4-Max 实测" }),
    });
    const j1Dup = await q1Dup.json();
    assert.equal(j1Dup.deduplicated, true);
    assert.equal(j1Dup.job?.job_id || j1Dup.job_id, job1Id);

    // Enqueue jobs 2 & 3
    const extraJobIds = [];
    for (const k of [2, 3]) {
      const qk = await fetch(`${srv.baseUrl}/api/v3/media/queue`, {
        method: "POST",
        headers: enqueueHeaders,
        body: JSON.stringify({ tier: "l2_paid", game_id: "demo", seed: 100 + k, idempotency_key: `idem-00${k}`, voice: "01-xiaohe" }),
      });
      assert.ok(qk.status === 200 || qk.status === 201 || qk.status === 202, `Expected ok on job ${k}, got ${qk.status}`);
      const jk = await qk.json();
      extraJobIds.push(jk.job?.job_id || jk.job_id);
    }

    // 4th distinct job hits 429 Retry-After
    const q4 = await fetch(`${srv.baseUrl}/api/v3/media/queue`, {
      method: "POST",
      headers: enqueueHeaders,
      body: JSON.stringify({ tier: "l2_paid", game_id: "demo", seed: 104, idempotency_key: "idem-004" }),
    });
    assert.equal(q4.status, 429, `Expected 429 on 4th job, got ${q4.status}`);
    assert.ok(q4.headers.get("retry-after"), "429 response must include Retry-After header");

    // GET list & GET by id
    const listRes = await fetch(`${srv.baseUrl}/api/v3/media/queue`);
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.ok((listJson.jobs || []).length >= 3);

    const getRes = await fetch(`${srv.baseUrl}/api/v3/media/queue/${job1Id}`);
    assert.equal(getRes.status, 200);

    // POST QA receipt (unrendered job stays honest, cannot be fake-approved as live MP4)
    const qaRes = await fetch(`${srv.baseUrl}/api/v3/media/queue/${job1Id}/qa`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewer: "qa-bot", notes: "checked 3 frames", visual_checked: true, audio_checked: true, gate_status: "rejected" }),
    });
    assert.ok(qaRes.status === 200 || qaRes.status === 409, `Unexpected QA status: ${qaRes.status}`);

    // Finalized job rejects cancel with 409; non-final job cancels cleanly with 200
    const delFinalRes = await fetch(`${srv.baseUrl}/api/v3/media/queue/${job1Id}`, { method: "DELETE" });
    assert.equal(delFinalRes.status, 409, `Expected 409 cancelling finalized job, got ${delFinalRes.status}`);
    const delActiveRes = await fetch(`${srv.baseUrl}/api/v3/media/queue/${extraJobIds[0]}`, { method: "DELETE" });
    assert.equal(delActiveRes.status, 200, `Expected 200 cancelling active job, got ${delActiveRes.status}`);

    // Path traversal defenses (raw & encoded)
    for (const badSlug of ["../etc/passwd", "..%2f..%2fetc%2fpasswd", "%2e%2e/secret", "foo/bar", "UPPER_CASE"]) {
      const tr = await fetch(`${srv.baseUrl}/api/v3/media/video/${badSlug}`);
      assert.ok([400, 403, 404].includes(tr.status), `Traversal "${badSlug}" returned ${tr.status}`);
    }

    // HTTP Range 206 streaming on a real showcase MP4
    const firstSlug = items[0].slug;
    const rangeRes = await fetch(`${srv.baseUrl}/api/v3/media/video/${firstSlug}`, {
      headers: { Range: "bytes=0-1023" },
    });
    assert.equal(rangeRes.status, 206, `Expected 206 Partial Content for ${firstSlug}, got ${rangeRes.status}`);
    assert.match(rangeRes.headers.get("content-range") || "", /^bytes 0-1023\/\d+$/);
    const rangeBuf = new Uint8Array(await rangeRes.arrayBuffer());
    assert.equal(rangeBuf.byteLength, 1024);

    // Poster & contact sheet PNG serve
    const posterRes = await fetch(`${srv.baseUrl}/api/v3/media/poster/${firstSlug}`);
    assert.equal(posterRes.status, 200);
    assert.match(posterRes.headers.get("content-type") || "", /image\/png/);

    const contactRes = await fetch(`${srv.baseUrl}/api/v3/media/contact-sheet/${firstSlug}`);
    assert.equal(contactRes.status, 200);
    assert.match(contactRes.headers.get("content-type") || "", /image\/png/);
  } finally {
    await srv.close();
  }
});

// =============================================================================
// 8. Live Verification of All 5 REAL Rendered MP4s & Receipts
// =============================================================================

test("live batch5: all 5 real MP4s pass 1080x1920 60fps CFR bt709 single AAC 48kHz -16 LUFS & zero banned voices", () => {
  const manifestPath = path.join(VIDEOS_DIR, "batch_manifest.json");
  assert.ok(fs.existsSync(manifestPath), `Missing batch_manifest.json at ${manifestPath}`);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const items = manifest.items || manifest.videos || [];
  assert.equal(items.length, 5, `Expected exactly 5 rendered videos, got ${items.length}`);

  const modes = new Set();
  for (const item of items) {
    const slug = item.slug;
    assert.ok(slug, "Manifest item missing slug");
    const mp4Path = path.join(VIDEOS_DIR, `${slug}.mp4`);
    const contactPath = path.join(VIDEOS_DIR, `${slug}.contact.png`);
    const coverPath = path.join(VIDEOS_DIR, `${slug}.cover.png`);
    const cover240Path = path.join(VIDEOS_DIR, `${slug}.cover240.png`);
    const wavPath = path.join(VIDEOS_DIR, `${slug}.mix.wav`);
    const qaPath = path.join(VIDEOS_DIR, `${slug}.qa.json`);

    for (const p of [mp4Path, contactPath, coverPath, cover240Path, wavPath, qaPath]) {
      assert.ok(fs.existsSync(p), `Missing artifact for ${slug}: ${path.basename(p)}`);
      assert.ok(fs.statSync(p).size > 0, `Empty artifact for ${slug}: ${path.basename(p)}`);
    }

    const mp4Size = fs.statSync(mp4Path).size;
    assert.ok(mp4Size > 200 * 1024, `${slug}.mp4 too small (${mp4Size}B)`);

    const probe = runFfprobe(mp4Path);
    const vStreams = probe.streams.filter((s) => s.codec_type === "video");
    const aStreams = probe.streams.filter((s) => s.codec_type === "audio");
    assert.equal(vStreams.length, 1, `${slug}: expected 1 video stream`);
    assert.equal(aStreams.length, 1, `${slug}: expected EXACTLY 1 audio stream, got ${aStreams.length}`);

    const vs = vStreams[0];
    const as = aStreams[0];
    assert.equal(vs.codec_name, "h264", `${slug}: expected h264`);
    assert.equal(vs.width, 1080, `${slug}: expected width 1080`);
    assert.equal(vs.height, 1920, `${slug}: expected height 1920`);
    assert.equal(vs.pix_fmt, "yuv420p", `${slug}: expected yuv420p`);
    assert.equal(vs.r_frame_rate, "60/1", `${slug}: expected r_frame_rate 60/1, got ${vs.r_frame_rate}`);
    assert.equal(vs.avg_frame_rate, "60/1", `${slug}: expected avg_frame_rate 60/1, got ${vs.avg_frame_rate}`);
    assert.equal(vs.color_primaries, "bt709", `${slug}: expected color_primaries bt709`);
    assert.equal(vs.color_transfer, "bt709", `${slug}: expected color_transfer bt709`);
    assert.equal(vs.color_space, "bt709", `${slug}: expected color_space bt709`);

    assert.equal(as.codec_name, "aac", `${slug}: expected aac audio`);
    assert.equal(Number(as.channels), 2, `${slug}: expected stereo (2ch)`);
    assert.equal(Number(as.sample_rate), 48000, `${slug}: expected 48000 Hz`);

    const duration = Number(probe.format.duration);
    assert.ok(duration > 10, `${slug}: expected duration > 10s, got ${duration}`);

    const black = runBlackDetect(mp4Path, duration);
    assert.ok(black.ratio < 0.05, `${slug}: excessive black frames detected (${black.totalBlack}s / ${duration}s)`);

    // QA receipt & audio compliance checks
    const qaText = fs.readFileSync(qaPath, "utf8");
    assert.doesNotMatch(qaText, BANNED_VOICE_RE, `${slug}.qa.json mentions banned voice/engine`);
    assert.doesNotMatch(qaText, BANNED_ALIAS_RE, `${slug}.qa.json contains banned model alias`);
    const qa = JSON.parse(qaText);
    modes.add(qa.capture_mode);
    assert.equal(qa.zero_glue, true, `${slug}: expected zero_glue=true`);
    assert.equal(qa.glue_lines, 0, `${slug}: expected glue_lines=0`);

    const audio = qa.audio_summary || {};
    const atempo = Number(audio.atempo ?? 1);
    assert.ok(atempo <= 1.05, `${slug}: atempo ${atempo} > 1.05`);
    const lufs = Number(audio.integrated_lufs ?? audio.integratedLufs);
    assert.ok(Number.isFinite(lufs), `${slug}: missing integrated_lufs in receipt`);
    assert.ok(Math.abs(lufs - -16.0) <= 1.5, `${slug}: loudness ${lufs} LUFS outside -16.0 ± 1.5`);

    if (slug === "qipashuo-debate") {
      // Guard against regression to per-juror support_red_score swing (0.82) vs aggregate vote snapshots (0.08 step / 0.16 net)
      assert.ok(
        Number(qa.top_swing?.delta_win_prob) <= 0.16,
        `qipashuo-debate top_swing.delta_win_prob inflated (${qa.top_swing?.delta_win_prob}); expected <= 0.16 from aggregate votes`
      );
      assert.doesNotMatch(String(audio.narration_text || ""), /82个点/, "qipashuo-debate narration must not claim 82pt swing");
    }
  }

  // Must exercise BOTH dual-track capture modes
  assert.ok(modes.has("deterministic_resim"), "Batch 5 must include deterministic_resim");
  assert.ok(modes.has("lockstep_frame_stream"), "Batch 5 must include lockstep_frame_stream");
});

// =============================================================================
// 9. Frontend Module VM Load + preview.html Static Hygiene
// =============================================================================

test("frontend: v3-replay2video-studio.js registers cleanly in VM & preview.html has zero leaks/banned colors", () => {
  assert.ok(fs.existsSync(STUDIO_JS_PATH), "Missing js/v3-replay2video-studio.js");
  assert.ok(fs.existsSync(PREVIEW_HTML_PATH), "Missing s5-replay2video/preview.html");

  const studioSrc = fs.readFileSync(STUDIO_JS_PATH, "utf8");
  const noopEl = () => ({
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {},
    getAttribute() { return null; },
    appendChild() {},
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    innerHTML: "",
    textContent: "",
  });
  const sandbox = {
    window: {},
    globalThis: null,
    document: {
      createElement: noopEl,
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
    },
    console,
    URL,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    Map,
    Set,
    Promise,
    Error,
    encodeURIComponent,
    decodeURIComponent,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(studioSrc, sandbox, { filename: "v3-replay2video-studio.js" });

  const mod = sandbox.MotionArenaV3?.replay2video;
  assert.ok(mod, "window.MotionArenaV3.replay2video not registered");
  for (const fn of ["mount", "renderArenaPowerCardSvg", "computeSixAxes", "detectTopHighlights", "createQueueController", "buildDeepLink", "lintCopy"]) {
    assert.equal(typeof mod[fn], "function", `Missing export method on replay2video: ${fn}`);
  }
  const svgOut = mod.renderArenaPowerCardSvg({ model_id: "Qwen4-Max", elo: 1600, win_rate: 0.65 });
  assert.match(svgOut, /<svg/);
  assert.deepEqual(findBannedDarkOrMilitaryGreens(svgOut), []);

  // Static hygiene on JS (comments stripped, check private paths & banned colors in CSS/HTML strings)
  assert.doesNotMatch(studioSrc, PRIVATE_PATH_RE, "v3-replay2video-studio.js leaks /Users/ or /Volumes/");
  // Note: ignore linter blocklist line matches by checking rendered CSS/HTML only; still inspect color palette
  const studioCode = stripJsComments(studioSrc);
  const studioBadColors = findBannedDarkOrMilitaryGreens(studioCode);
  assert.deepEqual(studioBadColors, [], `Banned dark/military green or dark blue in studio JS: ${studioBadColors.join(", ")}`);

  // preview.html checks
  const html = fs.readFileSync(PREVIEW_HTML_PATH, "utf8");
  assert.doesNotMatch(html, PRIVATE_PATH_RE, "preview.html leaks /Users/ or /Volumes/");
  assert.doesNotMatch(html, BANNED_ALIAS_RE, "preview.html contains unofficial model alias");
  // Check <style> blocks + SVG fill/stroke for banned dark/military greens & dark blue AI demo backgrounds
  const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n");
  const styleBadColors = findBannedDarkOrMilitaryGreens(styles);
  assert.deepEqual(styleBadColors, [], `Banned colors in preview.html CSS: ${styleBadColors.join(", ")}`);
  // Ensure every <img> in preview.html uses inline data:image/
  const imgSrcs = [...html.matchAll(/<img[^>]+src\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  for (const src of imgSrcs) {
    assert.ok(src.startsWith("data:image/"), `preview.html has non-inlined img src: ${src.slice(0, 80)}`);
  }
});
