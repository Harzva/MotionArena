/**
 * Single-Track Audio Pipeline & Loudness Normalizer
 * MotionArena M3 (s5-replay2video)
 *
 * - Default TTS: ByteDance Doubao 3.0 (Seeduplex 1.2.6.1) via botstudio-ops CLI
 * - Allowed voices: 02-vivi, 01-xiaohe, 04-xiaotian (03-yunzhou PERMANENTLY BANNED)
 * - Speed invariant: strictly 1.0x native cadence (ZERO atempo > 1.05)
 * - Optional ElevenLabs v4 inner-OS hook (ONLY if ELEVENLABS_API_KEY env var is set)
 * - Native game SFX ducked strictly <= -24 dB (default -28 dB) or stripped completely
 * - Output: EXACTLY ONE 48kHz stereo track normalized via two-pass FFmpeg loudnorm
 *           targeting -16.0 LUFS (TP=-1.5 dBTP, LRA=11)
 *
 * Security: Never logs, prints, or persists any API key.
 * Zero external npm dependencies — Node ESM stdlib only.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import {
  CANONICAL_MODELS,
  resolveAllowedVoice,
  normalizeModelName,
  inspectModelName,
  sanitizeForSpeech,
  countCjkEquivalentChars,
  maxNarrationChars,
  validateNarrationLength,
  lintVideoCopy,
} from './copy-linter.mjs';
import {
  SAMPLE_RATE,
  CHANNELS,
  applyNativeSfxDuck,
  buildSfxTimelineFromHighlights,
  renderSfxTrackWav,
  SUPPORTED_CUES,
} from './sfx-synth.mjs';

const execFileAsync = promisify(execFile);

const BOTSTUDIO_OPS_BIN = '<LOCAL_BIN>';
const BOTSTUDIO_TTS_SCRIPT = '<LOCAL_BUILD_ARTIFACT>';
const FFMPEG_BIN = fs.existsSync('<LOCAL_BIN>') ? '<LOCAL_BIN>' : 'ffmpeg';
const FFPROBE_BIN = fs.existsSync('<LOCAL_BIN>') ? '<LOCAL_BIN>' : 'ffprobe';

const TARGET_LUFS = -16.0;
const TARGET_TP = -1.5;
const TARGET_LRA = 11.0;

function extractHighlightsArray(highlights) {
  if (Array.isArray(highlights)) return highlights;
  if (highlights && typeof highlights === 'object') {
    if (Array.isArray(highlights.highlights)) return highlights.highlights;
    if (Array.isArray(highlights.topHighlights)) return highlights.topHighlights;
    if (Array.isArray(highlights.windows)) return highlights.windows;
    if (Array.isArray(highlights.clips)) return highlights.clips;
  }
  return [];
}

function formatHonestActorLabel(actor) {
  const raw =
    typeof actor === 'string'
      ? actor
      : actor?.model_id || actor?.display_name || actor?.name || actor?.official_model || '';
  const cleaned = String(raw ?? '').trim();
  if (!cleaned) return '';

  // Strip provider prefix like "aliyun-token-plan/" without leaking slugs.
  const withoutProvider = cleaned.includes('/') ? cleaned.split('/').pop() : cleaned;
  // Never fabricate a V4.1 generation on legacy unversioned "deepseek-flash" / "deepseek-pro" records.
  if (/^deepseek[-\s]?(?:flash|pro)$/i.test(withoutProvider)) {
    return 'DeepSeek';
  }
  const info = inspectModelName(withoutProvider);
  if (info.status === 'canonical' || info.status === 'alias_variant') {
    return info.canonical;
  }
  if (/rule[-_\s]?baseline|规则基线|baseline/i.test(withoutProvider)) {
    return '规则基线';
  }
  if (/human|人类/i.test(withoutProvider)) {
    return '人类玩家';
  }
  if (info.status === 'alias_banned') {
    return info.canonical;
  }
  return withoutProvider.replace(/[_/\\]+/g, ' ').trim();
}

function humanizeGameTitle(meta) {
  const titleZh = String(meta?.title_zh || meta?.game_title_zh || meta?.game_title || '').trim();
  if (titleZh) {
    return titleZh.replace(/[\/\\_|]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }
  const gid = String(meta?.game_id || meta?.game || '').trim();
  if (!gid) return '这一局';
  const cleaned = gid
    .replace(/[_-]+/g, ' ')
    .replace(/\b(?:native|v\d+|live|real|pilot|ep\d+|verified|\d{8})\b/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || '这一局';
}

function pickHighlightMetric(highlights) {
  const list = extractHighlightsArray(highlights);
  if (!list.length) return null;
  const top = list[0] || {};
  const deltaWin = Math.abs(Number(top.delta_win_prob ?? top.win_prob_delta ?? top.swing ?? 0));
  const deltaScore = Math.abs(Number(top.delta_score_norm ?? top.score_delta ?? 0));
  const danger = Number(top.peak_danger ?? top.danger_index ?? 0);
  if (Number.isFinite(deltaWin) && deltaWin >= 0.08) {
    const pts = Math.round(deltaWin * 100);
    return { kind: 'win_swing', text: `胜率骤变${pts}个点` };
  }
  if (Number.isFinite(deltaScore) && deltaScore >= 0.12) {
    return { kind: 'score_swing', text: '局势瞬间翻盘' };
  }
  if (Number.isFinite(danger) && danger >= 0.7) {
    return { kind: 'danger', text: '绝境拉锯时刻' };
  }
  return { kind: 'highlight', text: `高光瞬间来袭` };
}

/**
 * Generate concise, audience-facing Chinese narration strictly derived from
 * replayV2 + highlights metadata (ZERO hardcoded game-id branches!).
 * Guaranteed <= maxNarrationChars(durationSec) so Doubao 3.0 speaks at 1.0x native speed.
 */
export function buildNarrationScript(replayV2 = {}, highlights = [], durationSec = 16) {
  const meta = replayV2?.meta || replayV2 || {};
  const events = Array.isArray(replayV2?.events) ? replayV2.events : [];
  const dur = Math.max(4, Number(durationSec) || 16);
  const budget = maxNarrationChars(dur);

  const rawActors = Array.isArray(meta.actors) ? meta.actors : [];
  const actorNames = [];
  for (const a of rawActors) {
    const label = formatHonestActorLabel(a);
    if (label && !actorNames.includes(label)) {
      actorNames.push(label);
    }
  }
  const llmActors = actorNames.filter((n) => n !== '规则基线' && n !== '人类玩家');
  const displayActors = llmActors.length > 0 ? llmActors : actorNames;

  const title = humanizeGameTitle(meta);
  const shortTitle = title.length > 10 ? title.slice(0, 10) : title;
  const metric = pickHighlightMetric(highlights);
  const swingText = metric ? metric.text : '局势瞬间反转';

  const hasWinner = String(meta?.winner || '').trim();
  const winnerLabel = hasWinner ? formatHonestActorLabel(hasWinner.replace(/\([^)]*\)/g, '').trim()) : '';
  const winnerClause =
    winnerLabel && !/farmers|landlord|draw|tie|none/i.test(winnerLabel) && winnerLabel.length <= 18
      ? `最终${winnerLabel}拿下胜局`
      : '你看谁笑到最后';

  const candidates = [];
  if (displayActors.length >= 2) {
    const a1 = displayActors[0];
    const a2 = displayActors[1];
    candidates.push(`看${a1}正面对决${a2}，${swingText}，${winnerClause}，点进来自己试一局。`);
    candidates.push(`${a1}对阵${a2}，${swingText}，你能比它更稳吗？`);
    candidates.push(`${a1}迎战${a2}，${swingText}，快来挑战同局。`);
    candidates.push(`${a1}对决${a2}，关键一招定胜负。`);
  } else if (displayActors.length === 1) {
    const a1 = displayActors[0];
    candidates.push(`${a1}实测${shortTitle}，${swingText}，${winnerClause}，你来试试同局。`);
    candidates.push(`${a1}闯关${shortTitle}，${swingText}，你能打破这个纪录吗？`);
    candidates.push(`${a1}出战，${swingText}，快来挑战。`);
  }

  // Always include concise universal fallbacks guaranteed to fit short budgets.
  const turnLabel = events.length > 0 ? `${events.length}步博弈` : '关键博弈';
  candidates.push(`${shortTitle}${turnLabel}，${swingText}，${winnerClause}，等你来挑战。`);
  candidates.push(`${shortTitle}高能局，${swingText}，你能赢过它吗？`);
  candidates.push(`${swingText}，你能赢过这一局吗？`);
  candidates.push(`关键反转来了，等你来战。`);

  for (const cand of candidates) {
    const clean = cand
      .replace(/[\/\\_|]+/g, ' ')
      .replace(/\?(?:game|seed|ghost)=[^\s]*/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    const lenCheck = validateNarrationLength(clean, dur);
    if (!lenCheck.ok) continue;
    const lint = lintVideoCopy({ narrationText: clean, durationSec: dur });
    if (lint.ok) {
      return clean;
    }
  }

  // Final hard-bounded fallback (always <= budget, zero dev notes, zero slashes/dots)
  const hardFallback = budget >= 14 ? '这一局反转拉满，你能赢过它吗？' : '关键反转，等你来战。';
  return hardFallback;
}

function getAudioDurationSec(audioPath) {
  const res = spawnSync(
    FFPROBE_BIN,
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', audioPath],
    { encoding: 'utf8' }
  );
  if (res.status !== 0) return 0;
  const val = Number.parseFloat(String(res.stdout || '').trim());
  return Number.isFinite(val) ? Number(val.toFixed(3)) : 0;
}

function probeAudioStreams(mediaPath) {
  const res = spawnSync(
    FFPROBE_BIN,
    [
      '-v', 'error',
      '-select_streams', 'a',
      '-show_entries', 'stream=codec_name,sample_rate,channels,duration',
      '-of', 'json',
      mediaPath,
    ],
    { encoding: 'utf8' }
  );
  if (res.status !== 0) {
    throw new Error(`ffprobe failed for ${mediaPath}: ${res.stderr}`);
  }
  const parsed = JSON.parse(res.stdout || '{}');
  return Array.isArray(parsed.streams) ? parsed.streams : [];
}

/**
 * Parse FFmpeg loudnorm JSON output block from stderr.
 */
function parseLoudnormJson(stderrText) {
  const s = String(stderrText || '');
  const end = s.lastIndexOf('}');
  if (end < 0) {
    throw new Error(`LOUDNORM_JSON_MISSING: Could not find JSON output in ffmpeg stderr.`);
  }
  const start = s.lastIndexOf('{', end);
  if (start < 0) {
    throw new Error(`LOUDNORM_JSON_MALFORMED: Missing opening brace in ffmpeg stderr.`);
  }
  const data = JSON.parse(s.slice(start, end + 1));
  const input_i = Number.parseFloat(data.input_i);
  const input_tp = Number.parseFloat(data.input_tp);
  const input_lra = Number.parseFloat(data.input_lra);
  const input_thresh = Number.parseFloat(data.input_thresh);
  const target_offset = Number.parseFloat(data.target_offset);
  return {
    input_i: Number.isFinite(input_i) ? input_i : -70,
    input_tp: Number.isFinite(input_tp) ? input_tp : -70,
    input_lra: Number.isFinite(input_lra) ? input_lra : 0,
    input_thresh: Number.isFinite(input_thresh) ? input_thresh : -70,
    target_offset: Number.isFinite(target_offset) ? target_offset : 0,
    integratedLufs: Number.isFinite(input_i) ? Number(input_i.toFixed(2)) : -70,
    truePeakDb: Number.isFinite(input_tp) ? Number(input_tp.toFixed(2)) : -70,
    truePeakDbtp: Number.isFinite(input_tp) ? Number(input_tp.toFixed(2)) : -70,
    lra: Number.isFinite(input_lra) ? Number(input_lra.toFixed(2)) : 0,
  };
}

/**
 * Measure EBU R128 loudness of an audio or video file using FFmpeg loudnorm.
 * Returns a Promise resolving to measured LUFS / true peak / LRA values.
 */
export async function measureLoudness(audioPath) {
  if (!audioPath || !fs.existsSync(audioPath)) {
    throw new Error(`MEASURE_LOUDNESS_MISSING_FILE: ${audioPath}`);
  }
  const filter = `loudnorm=I=${TARGET_LUFS}:TP=${TARGET_TP}:LRA=${TARGET_LRA}:print_format=json`;
  const { stderr } = await execFileAsync(
    FFMPEG_BIN,
    ['-hide_banner', '-nostats', '-i', path.resolve(audioPath), '-af', filter, '-f', 'null', '-'],
    { maxBuffer: 4 * 1024 * 1024 }
  );
  return parseLoudnormJson(stderr);
}

/**
 * Synthesize narration using ByteDance Doubao 3.0 (Seeduplex 1.2.6.1) via botstudio-ops.
 * Strictly 1.0x natural cadence (atempo = 1.0). Never prints or leaks any API key.
 */
export async function synthesizeDoubaoTts({ text, voice = '02-vivi', outPath, rawOutPath } = {}) {
  const voiceSpec = resolveAllowedVoice(voice);
  if (!outPath) throw new Error('synthesizeDoubaoTts: outPath is required');

  const speechText = sanitizeForSpeech(text);
  if (!speechText) {
    throw new Error('synthesizeDoubaoTts: text became empty after sanitizeForSpeech()');
  }

  const resolvedOut = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-doubao-'));
  const txtFile = path.join(tmpDir, 'script.txt');
  fs.writeFileSync(txtFile, speechText, 'utf8');

  try {
    let cmd;
    let args;
    if (fs.existsSync(BOTSTUDIO_OPS_BIN)) {
      cmd = BOTSTUDIO_OPS_BIN;
      args = ['tts', '--engine', 'doubao', '--voice', voiceSpec.voiceId, '--text-file', txtFile, '--out', resolvedOut];
    } else if (fs.existsSync(BOTSTUDIO_TTS_SCRIPT)) {
      cmd = process.execPath;
      args = [BOTSTUDIO_TTS_SCRIPT, '--engine', 'doubao', '--voice', voiceSpec.voiceId, '--text-file', txtFile, '--out', resolvedOut];
    } else {
      throw new Error('DOUBAO_CLI_MISSING: Neither botstudio-ops nor botstudio_tts.cjs found.');
    }
    if (rawOutPath) {
      args.push('--raw-out', path.resolve(rawOutPath));
    }

    const { stdout, stderr } = await execFileAsync(cmd, args, {
      env: { ...process.env, NODE_USE_ENV_PROXY: '1' },
      timeout: 60000,
      maxBuffer: 2 * 1024 * 1024,
    });

    let receipt = null;
    const lines = String(stdout || '').trim().split('\n').filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        const parsed = JSON.parse(lines[i]);
        if (parsed && parsed.ok) {
          receipt = parsed;
          break;
        }
      } catch (_) {}
    }

    if (!fs.existsSync(resolvedOut) || fs.statSync(resolvedOut).size < 1024) {
      throw new Error(`DOUBAO_TTS_OUTPUT_INVALID: Missing or empty WAV output. ${String(stderr || '').slice(0, 200)}`);
    }

    const durationSec = receipt?.durationSec || getAudioDurationSec(resolvedOut);
    return {
      ok: true,
      wavPath: resolvedOut,
      engine: 'doubao-seeduplex-3.0',
      model: '1.2.6.1',
      voice: voiceSpec.id,
      voiceId: voiceSpec.voiceId,
      voiceName: voiceSpec.name,
      durationSec,
      speechText,
      atempo: 1.0,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Optional ElevenLabs v4 inner-OS voice hook.
 * Strictly gated by ELEVENLABS_API_KEY env var — honestly returns "skipped_no_key"
 * when absent and never fabricates output. Never prints or persists the API key.
 */
export async function synthesizeElevenLabsInnerOs({ text, outPath, voiceId } = {}) {
  const apiKey = String(process.env.ELEVENLABS_API_KEY || '').trim();
  if (!apiKey) {
    return { status: 'skipped_no_key', wavPath: null, durationSec: 0 };
  }
  const cleanText = sanitizeForSpeech(text);
  if (!cleanText) {
    return { status: 'skipped_empty', wavPath: null, durationSec: 0 };
  }
  if (!outPath) {
    return { status: 'error', reason: 'missing_out_path', wavPath: null, durationSec: 0 };
  }
  const targetVoice = String(voiceId || process.env.ELEVENLABS_INNER_OS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM').trim();
  const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(targetVoice)}?output_format=mp3_44100_128`;
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: cleanText,
        model_id: 'eleven_v4',
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!resp.ok) {
      return { status: 'error', reason: `http_${resp.status}`, wavPath: null, durationSec: 0 };
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    const tmpMp3 = `${outPath}.el.tmp.mp3`;
    fs.writeFileSync(tmpMp3, buf);
    try {
      await execFileAsync(FFMPEG_BIN, [
        '-y', '-v', 'error', '-i', tmpMp3,
        '-ar', String(SAMPLE_RATE), '-ac', String(CHANNELS), '-c:a', 'pcm_s16le', outPath,
      ]);
    } finally {
      fs.rmSync(tmpMp3, { force: true });
    }
    return { status: 'ok', wavPath: path.resolve(outPath), durationSec: getAudioDurationSec(outPath) };
  } catch (err) {
    // Scrub key defensively before returning any message.
    const msg = String(err instanceof Error ? err.message : err).split(apiKey).join('[REDACTED]');
    return { status: 'error', reason: msg.slice(0, 120), wavPath: null, durationSec: 0 };
  }
}

function normalizeSfxCues(sfxCues, highlights, durationSec, events) {
  if (!Array.isArray(sfxCues) || sfxCues.length === 0) {
    return buildSfxTimelineFromHighlights(highlights, durationSec, events);
  }
  const normalized = [];
  for (const item of sfxCues) {
    if (!item || typeof item !== 'object') continue;
    const rawKind = String(item.cue || item.kind || item.name || 'tick').toLowerCase();
    const cue = SUPPORTED_CUES.includes(rawKind) ? rawKind : 'tick';
    const timeSec = Number(item.timeSec ?? item.t_s ?? item.t ?? 0);
    if (!Number.isFinite(timeSec) || timeSec < 0 || timeSec >= durationSec) continue;

    let gainDb = -10;
    if (Number.isFinite(Number(item.gainDb))) {
      gainDb = Number(item.gainDb);
    } else if (item.gain !== undefined && Number.isFinite(Number(item.gain))) {
      const g = Number(item.gain);
      if (g <= 0) gainDb = g;
      else gainDb = Math.max(-36, Math.min(-3, 20 * Math.log10(g)));
    }
    normalized.push({
      timeSec: Number(timeSec.toFixed(3)),
      cue,
      gainDb: Number(gainDb.toFixed(2)),
      pan: Number.isFinite(Number(item.pan)) ? Number(item.pan) : 0,
      pitchMul: Number.isFinite(Number(item.pitchMul)) ? Number(item.pitchMul) : 1.0,
    });
  }
  return normalized.length > 0 ? normalized.sort((a, b) => a.timeSec - b.timeSec) : buildSfxTimelineFromHighlights(highlights, durationSec, events);
}

/**
 * Build a complete single-track 48kHz stereo mix normalized to -16.0 LUFS.
 *
 * Accepts aliases matching both compiler-core-dev and standalone callers:
 * - outWavPath / outWav / wavPath
 * - outAacPath / outAac / aacPath
 * - nativeSfxDb / nativeSfxDuckDb
 * - sfxCues ([{ t_s, kind, gain }] or [{ timeSec, cue, gainDb, pan, pitchMul }])
 */
export async function buildSingleTrackAudioMix(opts = {}) {
  const {
    replayV2 = {},
    highlights = [],
    sfxCues = opts.cues ?? null,
    durationSec: rawDuration = 16,
    voice = '02-vivi',
    noTts = false,
    narrationText: explicitNarration = undefined,
    nativeSfxPath = null,
    stripNativeSfx = false,
    innerOsText = '',
    includeBed = true,
  } = opts;

  const durationSec = Math.max(2, Number(rawDuration) || 16);
  const resolvedOutWav = path.resolve(
    opts.outWavPath || opts.outWav || opts.wavPath || path.join(os.tmpdir(), `ma-mix-${Date.now()}.wav`)
  );
  const requestedAac = opts.outAacPath || opts.outAac || opts.aacPath || null;
  const resolvedOutAac = requestedAac ? path.resolve(requestedAac) : null;

  fs.mkdirSync(path.dirname(resolvedOutWav), { recursive: true });
  if (resolvedOutAac) fs.mkdirSync(path.dirname(resolvedOutAac), { recursive: true });

  const warnings = [];
  const rawNativeDb = opts.nativeSfxDuckDb ?? opts.nativeSfxDb;
  const hasNativeSfx = Boolean(nativeSfxPath && fs.existsSync(nativeSfxPath) && !stripNativeSfx);
  const nativeSfxDuckDb = hasNativeSfx
    ? applyNativeSfxDuck(rawNativeDb, { stripNative: stripNativeSfx })
    : applyNativeSfxDuck(rawNativeDb ?? (stripNativeSfx ? -Infinity : -28), { stripNative: stripNativeSfx });

  if (!stripNativeSfx && rawNativeDb !== undefined && Number(rawNativeDb) > -24) {
    warnings.push(`nativeSfxDuckDb clamped from ${rawNativeDb} dB to ${nativeSfxDuckDb} dB (max -24 dB).`);
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-audio-mix-'));

  try {
    // 1. Prepare and lint narration script.
    let narrationText = '';
    let speechText = '';
    let charCount = 0;
    let voiceSpec = null;
    let ttsResult = null;
    let narrationStartSec = 0.35;
    let narrationRanges = [];

    if (!noTts) {
      voiceSpec = resolveAllowedVoice(voice);
      narrationText =
        typeof explicitNarration === 'string' && explicitNarration.trim()
          ? explicitNarration.trim()
          : buildNarrationScript(replayV2, highlights, durationSec);

      const lint = lintVideoCopy({
        narrationText,
        voice: voiceSpec.id,
        durationSec,
      });
      if (!lint.ok) {
        const msg = lint.violations.map((v) => `[${v.code}] ${v.message}`).join('; ');
        throw new Error(`COPY_LINT_FAILED: ${msg}`);
      }
      if (lint.warnings.length > 0) {
        for (const w of lint.warnings) {
          warnings.push(`[${w.code}] ${w.message}`);
        }
      }

      speechText = sanitizeForSpeech(narrationText);
      const lenCheck = validateNarrationLength(narrationText, durationSec);
      charCount = lenCheck.charCount;

      const rawNarrationWav = path.join(workDir, 'narration.wav');
      ttsResult = await synthesizeDoubaoTts({
        text: speechText,
        voice: voiceSpec.id,
        outPath: rawNarrationWav,
      });

      // Strictly preserve 1.0x speed — never apply atempo > 1.05!
      if (ttsResult.durationSec > durationSec - 0.1) {
        throw new Error(
          `NARRATION_EXCEEDS_DURATION_AT_1X: Doubao 1.0x WAV is ${ttsResult.durationSec}s > ${durationSec}s clip. Shorten script instead of applying atempo.`
        );
      }
      if (narrationStartSec + ttsResult.durationSec > durationSec - 0.25) {
        narrationStartSec = Math.max(0.08, Number((durationSec - ttsResult.durationSec - 0.2).toFixed(3)));
      }
      narrationRanges.push({
        startSec: narrationStartSec,
        endSec: Number((narrationStartSec + ttsResult.durationSec).toFixed(3)),
      });
    }

    // 2. Optional ElevenLabs v4 inner-OS hook (honestly reports skipped_no_key if absent).
    const innerOsWav = path.join(workDir, 'inner_os.wav');
    const innerOsResult = await synthesizeElevenLabsInnerOs({
      text: innerOsText,
      outPath: innerOsWav,
    });
    const innerOsStatus = innerOsResult.status;

    // 3. Generate peak-aligned 48kHz stereo SFX + subtle harmonic minimal pulse bed.
    const events = Array.isArray(replayV2?.events) ? replayV2.events : [];
    const cues = normalizeSfxCues(sfxCues, highlights, durationSec, events);
    const sfxWavPath = path.join(workDir, 'sfx_bed.wav');
    const sfxRender = renderSfxTrackWav({
      durationSec,
      cues,
      includeBed,
      bedGainDb: noTts ? -18 : -24,
      narrationRanges,
      speechCueDuckDb: -6.5,
      speechBedDuckDb: -8.5,
      outPath: sfxWavPath,
    });

    // 4. Assemble FFmpeg filtergraph -> premix WAV.
    const inputs = ['-i', sfxWavPath];
    const filterParts = [];
    const mixLabels = [];

    filterParts.push(`[0:a]aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${durationSec},asetpts=PTS-STARTPTS[sfx]`);
    mixLabels.push('[sfx]');

    let inputIdx = 1;
    if (ttsResult && ttsResult.wavPath) {
      inputs.push('-i', ttsResult.wavPath);
      const delayMs = Math.max(0, Math.round(narrationStartSec * 1000));
      filterParts.push(
        `[${inputIdx}:a]aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,adelay=${delayMs}|${delayMs},apad=whole_dur=${durationSec},atrim=0:${durationSec},asetpts=PTS-STARTPTS[vox]`
      );
      mixLabels.push('[vox]');
      inputIdx++;
    }

    if (hasNativeSfx && Number.isFinite(nativeSfxDuckDb)) {
      inputs.push('-i', path.resolve(nativeSfxPath));
      filterParts.push(
        `[${inputIdx}:a]aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${nativeSfxDuckDb}dB,apad=whole_dur=${durationSec},atrim=0:${durationSec},asetpts=PTS-STARTPTS[native]`
      );
      mixLabels.push('[native]');
      inputIdx++;
    }

    if (innerOsResult.status === 'ok' && innerOsResult.wavPath) {
      inputs.push('-i', innerOsResult.wavPath);
      const innerStartMs = Math.round(Math.min(durationSec - 1.5, Math.max(0.5, (narrationRanges[0]?.endSec ?? 2.0) + 0.25)) * 1000);
      filterParts.push(
        `[${inputIdx}:a]aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,volume=-3dB,adelay=${innerStartMs}|${innerStartMs},apad=whole_dur=${durationSec},atrim=0:${durationSec},asetpts=PTS-STARTPTS[inner]`
      );
      mixLabels.push('[inner]');
      inputIdx++;
    }

    if (mixLabels.length === 1) {
      filterParts.push(`${mixLabels[0]}anull[premix]`);
    } else {
      // normalize=0 preserves exact relative dB headroom (narration stays foreground!).
      filterParts.push(
        `${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=longest:dropout_transition=0:normalize=0,atrim=0:${durationSec},asetpts=PTS-STARTPTS[premix]`
      );
    }

    const premixWav = path.join(workDir, 'premix.wav');
    await execFileAsync(
      FFMPEG_BIN,
      [
        '-y', '-v', 'error',
        ...inputs,
        '-filter_complex', filterParts.join(';'),
        '-map', '[premix]',
        '-ar', String(SAMPLE_RATE),
        '-ac', String(CHANNELS),
        '-c:a', 'pcm_s16le',
        premixWav,
      ],
      { maxBuffer: 4 * 1024 * 1024 }
    );

    // 5. Two-pass FFmpeg loudnorm strictly targeting -16.0 LUFS, TP=-1.5, LRA=11.
    const pass1 = await measureLoudness(premixWav);
    const loudnormPass2 = [
      `loudnorm=I=${TARGET_LUFS}:TP=${TARGET_TP}:LRA=${TARGET_LRA}`,
      `measured_I=${pass1.input_i}`,
      `measured_TP=${pass1.input_tp}`,
      `measured_LRA=${pass1.input_lra}`,
      `measured_thresh=${pass1.input_thresh}`,
      `offset=${pass1.target_offset}`,
      'linear=true',
      'print_format=json',
    ].join(':');

    await execFileAsync(
      FFMPEG_BIN,
      [
        '-y', '-v', 'error',
        '-i', premixWav,
        '-af', `${loudnormPass2},aresample=${SAMPLE_RATE},apad=whole_dur=${durationSec},atrim=0:${durationSec},asetpts=PTS-STARTPTS`,
        '-ar', String(SAMPLE_RATE),
        '-ac', String(CHANNELS),
        '-c:a', 'pcm_s16le',
        resolvedOutWav,
      ],
      { maxBuffer: 4 * 1024 * 1024 }
    );

    // 6. Optional single-track stereo 48kHz AAC output.
    if (resolvedOutAac) {
      const aacArgs = [
        '-y', '-v', 'error',
        '-i', resolvedOutWav,
        '-map', '0:a:0',
        '-ar', String(SAMPLE_RATE),
        '-ac', String(CHANNELS),
        '-c:a', 'aac',
        '-b:a', '192k',
      ];
      if (/\.(?:m4a|mp4)$/i.test(resolvedOutAac)) {
        aacArgs.push('-movflags', '+faststart');
      }
      aacArgs.push(resolvedOutAac);
      await execFileAsync(FFMPEG_BIN, aacArgs, { maxBuffer: 4 * 1024 * 1024 });
    }

    // 7. Real post-mix measurements & single-stream verification.
    const measured = await measureLoudness(resolvedOutWav);
    const wavStreams = probeAudioStreams(resolvedOutWav);
    if (wavStreams.length !== 1 || Number(wavStreams[0].channels) !== 2 || Number(wavStreams[0].sample_rate) !== SAMPLE_RATE) {
      throw new Error(`AUDIO_INVARIANT_FAILED: Expected 1 stereo 48kHz stream, got ${JSON.stringify(wavStreams)}`);
    }

    if (resolvedOutAac) {
      const aacStreams = probeAudioStreams(resolvedOutAac);
      if (aacStreams.length !== 1 || Number(aacStreams[0].channels) !== 2 || Number(aacStreams[0].sample_rate) !== SAMPLE_RATE) {
        throw new Error(`AAC_INVARIANT_FAILED: Expected 1 stereo 48kHz AAC stream, got ${JSON.stringify(aacStreams)}`);
      }
    }

    if (Math.abs(measured.integratedLufs - TARGET_LUFS) > 1.5) {
      warnings.push(`Measured integrated LUFS ${measured.integratedLufs} differs from target ${TARGET_LUFS} by > 1.5 LU.`);
    }

    return {
      wavPath: resolvedOutWav,
      aacPath: resolvedOutAac,
      engine: noTts ? 'sfx-only' : ttsResult.engine,
      model: noTts ? null : ttsResult.model,
      voice: noTts ? null : ttsResult.voice,
      voiceId: noTts ? null : ttsResult.voiceId,
      atempo: 1.0,
      nativeSfxDuckDb: Number.isFinite(nativeSfxDuckDb) ? nativeSfxDuckDb : -Infinity,
      integratedLufs: measured.integratedLufs,
      truePeakDb: measured.truePeakDb,
      truePeakDbtp: measured.truePeakDbtp,
      lra: measured.lra,
      charCount,
      narrationText,
      speechText,
      narrationDurationSec: ttsResult ? ttsResult.durationSec : 0,
      durationSec,
      innerOsStatus,
      inner_os: innerOsStatus,
      audioStreamCount: wavStreams.length,
      sampleRate: SAMPLE_RATE,
      channels: CHANNELS,
      sfxCueCount: sfxRender.cueCount,
      warnings,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

export {
  resolveAllowedVoice,
  normalizeModelName,
  sanitizeForSpeech,
  countCjkEquivalentChars,
  maxNarrationChars,
  validateNarrationLength,
  lintVideoCopy,
  applyNativeSfxDuck,
};
