/**
 * Pure Node ESM Procedural 48kHz Stereo SFX & Harmonic Pulse Bed Synthesizer
 * MotionArena M3 (s5-replay2video)
 *
 * Generates crisp tactile UI/telemetry cues ("当当当" rhythm) and a subtle
 * non-fatiguing harmonic minimal pulse bed ducked underneath narration.
 * Enforces native game foreground SFX ducking <= -24 dB (default -28 dB).
 *
 * Zero external npm dependencies.
 */

import fs from 'node:fs';
import path from 'node:path';

export const SAMPLE_RATE = 48000;
export const CHANNELS = 2;
export const BIT_DEPTH = 16;
export const MAX_NATIVE_SFX_DB = -24;
export const DEFAULT_NATIVE_SFX_DB = -28;

export const SUPPORTED_CUES = Object.freeze([
  'tick',
  'bump',
  'bubble',
  'glint',
  'ding',
  'award',
  'whoosh',
]);

export function dbToLinear(db) {
  if (!Number.isFinite(db) || db <= -120) return 0;
  return Math.pow(10, db / 20);
}

/**
 * Strictly clamp native game foreground SFX level to <= -24 dB.
 * Prevents dual-track audio clash when narration is active.
 */
export function applyNativeSfxDuck(nativeSfxDb, opts = {}) {
  if (opts?.stripNative === true || nativeSfxDb === null || nativeSfxDb === -Infinity) {
    return -Infinity;
  }
  const n = Number(nativeSfxDb);
  if (!Number.isFinite(n)) {
    return DEFAULT_NATIVE_SFX_DB;
  }
  return Math.min(n, MAX_NATIVE_SFX_DB);
}

// Deterministic xorshift32 PRNG so renders are reproducible.
function makeRng(seed = 20261226) {
  let state = (seed >>> 0) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 0x100000000) * 2 - 1;
  };
}

function softLimit(x) {
  // Transparent soft knee limiter preventing digital clipping while staying punchy.
  if (Math.abs(x) <= 0.72) return x;
  return Math.tanh(x * 1.15) * 0.84;
}

function envAD(t, attackSec, totalSec, decayCurve = 4.5) {
  if (t < 0 || t >= totalSec) return 0;
  const att = attackSec > 0 ? Math.min(1, t / attackSec) : 1;
  const rel = Math.exp((-decayCurve * Math.max(0, t - attackSec)) / Math.max(0.001, totalSec - attackSec));
  const tail = t > totalSec - 0.008 ? Math.max(0, (totalSec - t) / 0.008) : 1;
  return att * rel * tail;
}

function stereoPanGains(pan = 0) {
  const p = Math.max(-1, Math.min(1, Number(pan) || 0));
  const theta = ((p + 1) * Math.PI) / 4;
  return { l: Math.cos(theta), r: Math.sin(theta) };
}

/**
 * Synthesize a single crisp 48kHz stereo cue buffer.
 */
export function synthesizeCue(name, opts = {}) {
  const cue = String(name || 'tick').toLowerCase();
  const sr = opts.sampleRate || SAMPLE_RATE;
  const gain = dbToLinear(opts.gainDb ?? -6);
  const pan = opts.pan ?? 0;
  const pitchMul = opts.pitchMul ?? 1.0;
  const { l: panL, r: panR } = stereoPanGains(pan);
  const rng = makeRng(opts.seed ?? 20261226);

  let durSec;
  switch (cue) {
    case 'tick': durSec = 0.038; break;
    case 'bump': durSec = 0.13; break;
    case 'bubble': durSec = 0.14; break;
    case 'glint': durSec = 0.28; break;
    case 'ding': durSec = 0.48; break;
    case 'award': durSec = 0.96; break;
    case 'whoosh': durSec = 0.34; break;
    default:
      throw new Error(`UNSUPPORTED_SFX_CUE: "${name}". Expected one of ${SUPPORTED_CUES.join(', ')}.`);
  }

  const len = Math.max(1, Math.round(durSec * sr));
  const left = new Float32Array(len);
  const right = new Float32Array(len);

  if (cue === 'tick') {
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const e = envAD(t, 0.0012, durSec, 6.2);
      const body =
        0.65 * Math.sin(2 * Math.PI * 1920 * pitchMul * t) +
        0.35 * Math.sin(2 * Math.PI * 3840 * pitchMul * t);
      const click = i < 48 ? (rng() * (1 - i / 48) * 0.22) : 0;
      const s = (body * e + click) * gain * 0.72;
      left[i] = s * panL;
      right[i] = s * panR;
    }
  } else if (cue === 'bump') {
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const freq = (66 + 165 * Math.exp(-t * 36)) * pitchMul;
      phase += (2 * Math.PI * freq) / sr;
      const e = envAD(t, 0.0025, durSec, 5.4);
      const thud = Math.sin(phase) * 0.86 + Math.sin(phase * 2.02) * 0.14;
      const transient = Math.sin(2 * Math.PI * 520 * pitchMul * t) * Math.exp(-t * 95) * 0.24;
      const s = (thud * e + transient) * gain * 0.85;
      left[i] = s * panL;
      right[i] = s * panR;
    }
  } else if (cue === 'bubble') {
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const u = t / durSec;
      const freq = (360 + 620 * Math.pow(u, 0.72)) * pitchMul;
      phase += (2 * Math.PI * freq) / sr;
      const e = Math.sin(Math.PI * Math.min(1, u)) * Math.exp(-u * 1.4);
      const s = (Math.sin(phase) * 0.82 + Math.sin(phase * 2) * 0.18) * e * gain * 0.7;
      left[i] = s * panL;
      right[i] = s * panR;
    }
  } else if (cue === 'glint') {
    const f1 = 1318.51 * pitchMul; // E6
    const f2 = 1975.53 * pitchMul; // B6
    const f3 = 2637.02 * pitchMul; // E7
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const e1 = envAD(t, 0.003, durSec, 4.2);
      const e2 = envAD(t - 0.025, 0.004, durSec - 0.025, 4.8);
      const sl =
        (Math.sin(2 * Math.PI * f1 * t) * 0.55 + Math.sin(2 * Math.PI * (f2 - 1.4) * t) * 0.30) * e1 +
        Math.sin(2 * Math.PI * f3 * t) * 0.22 * e2;
      const srVal =
        (Math.sin(2 * Math.PI * (f1 + 1.2) * t) * 0.55 + Math.sin(2 * Math.PI * f2 * t) * 0.30) * e1 +
        Math.sin(2 * Math.PI * (f3 + 1.8) * t) * 0.22 * e2;
      left[i] = sl * gain * 0.58 * panL;
      right[i] = srVal * gain * 0.58 * panR;
    }
  } else if (cue === 'ding') {
    const f = 880 * pitchMul; // A5 crisp tactile bell
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const eFund = envAD(t, 0.0018, durSec, 4.0);
      const eHarm = envAD(t, 0.0012, durSec, 7.2);
      const base = Math.sin(2 * Math.PI * f * t) * 0.62 * eFund;
      const h2 = Math.sin(2 * Math.PI * f * 1.5 * t) * 0.26 * eHarm;
      const h3 = Math.sin(2 * Math.PI * f * 2.0 * t) * 0.16 * eHarm;
      const h4 = Math.sin(2 * Math.PI * f * 3.01 * t) * 0.09 * envAD(t, 0.001, durSec * 0.4, 8.5);
      const s = (base + h2 + h3 + h4) * gain * 0.72;
      left[i] = s * panL;
      right[i] = s * panR;
    }
  } else if (cue === 'award') {
    // Crisp 3+1 ascending chime ("当当当!") for ARENA POWER card reveal
    const notes = [
      { freq: 523.25 * pitchMul, start: 0.0, len: 0.42, pan: -0.25 },  // C5
      { freq: 659.25 * pitchMul, start: 0.085, len: 0.45, pan: -0.05 }, // E5
      { freq: 783.99 * pitchMul, start: 0.17, len: 0.52, pan: 0.15 },   // G5
      { freq: 1046.50 * pitchMul, start: 0.27, len: 0.68, pan: 0.0 },   // C6
    ];
    for (const note of notes) {
      const startIdx = Math.round(note.start * sr);
      const nLen = Math.round(note.len * sr);
      const g = stereoPanGains(note.pan);
      for (let j = 0; j < nLen && startIdx + j < len; j++) {
        const t = j / sr;
        const e = envAD(t, 0.003, note.len, 3.6);
        const s =
          (Math.sin(2 * Math.PI * note.freq * t) * 0.66 +
            Math.sin(2 * Math.PI * note.freq * 2 * t) * 0.24 +
            Math.sin(2 * Math.PI * note.freq * 3 * t) * 0.10) *
          e *
          gain *
          0.42;
        left[startIdx + j] += s * g.l;
        right[startIdx + j] += s * g.r;
      }
    }
  } else if (cue === 'whoosh') {
    // Smooth stereo bandpass-swept noise swoosh
    let y1L = 0, y2L = 0, y1R = 0, y2R = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.pow(Math.sin(Math.PI * u), 1.35);
      const fc = 260 + 1350 * Math.sin(Math.PI * u);
      const alpha = Math.min(0.6, (2 * Math.PI * fc) / sr);
      const nL = rng();
      const nR = rng();
      y1L += alpha * (nL - y1L);
      y2L += (alpha * 0.45) * (y1L - y2L);
      y1R += alpha * (nR - y1R);
      y2R += (alpha * 0.45) * (y1R - y2R);
      const bpL = y1L - y2L;
      const bpR = y1R - y2R;
      const sweepPan = Math.sin((u - 0.5) * Math.PI) * 0.55 + pan * 0.35;
      const g = stereoPanGains(sweepPan);
      left[i] = bpL * env * gain * 0.78 * g.l;
      right[i] = bpR * env * gain * 0.78 * g.r;
    }
  }

  return { left, right, sampleRate: sr, durationSec: durSec };
}

/**
 * Subtle minimal harmonic pulse bed (clean warm chord progression + gentle arpeggio).
 * Non-fatiguing, zero muddy sub-bass rumble, ducked far below narration.
 */
export function buildHarmonicPulseBed(durationSec, opts = {}) {
  const sr = opts.sampleRate || SAMPLE_RATE;
  const dur = Math.max(0.5, Number(durationSec) || 16);
  const len = Math.round(dur * sr);
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const baseGain = dbToLinear(opts.gainDb ?? -24);
  const bpm = Number(opts.bpm || 116);
  const beatSec = 60 / bpm;

  // Clean airy progression: Cmaj9 -> Am9 -> Fmaj7 -> G6
  const chords = [
    [130.81, 196.00, 246.94, 293.66], // C3 G3 B3 D4
    [110.00, 164.81, 196.00, 246.94], // A2 E3 G3 B3
    [174.61, 220.00, 261.63, 329.63], // F3 A3 C4 E4
    [196.00, 246.94, 293.66, 329.63], // G3 B3 D4 E4
  ];
  const barSec = beatSec * 4;

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const barIdx = Math.floor(t / barSec) % chords.length;
    const chord = chords[barIdx];
    const barPos = (t % barSec) / barSec;

    // Gentle fade-in / fade-out envelope at clip boundaries
    const fadeIn = Math.min(1, t / 0.45);
    const fadeOut = Math.min(1, (dur - t) / 0.65);
    const masterEnv = fadeIn * fadeOut;

    // Smooth breathing pad (slight stereo detune for airy width)
    const padBreath = 0.72 + 0.28 * Math.sin(2 * Math.PI * (t / beatSec) * 0.5 - Math.PI / 2);
    let pL = 0;
    let pR = 0;
    for (let k = 0; k < chord.length; k++) {
      const f = chord[k];
      const w = k === 0 ? 0.34 : 0.22;
      pL += Math.sin(2 * Math.PI * (f - 0.18 * (k % 2)) * t) * w;
      pR += Math.sin(2 * Math.PI * (f + 0.18 * ((k + 1) % 2)) * t) * w;
    }

    // Minimal crystalline eighth-note pulse (non-intrusive upper harmonic)
    const stepDur = beatSec * 0.5;
    const stepIdx = Math.floor(t / stepDur);
    const stepT = t - stepIdx * stepDur;
    const arpFreq = chord[stepIdx % chord.length] * 2;
    const arpEnv = envAD(stepT, 0.008, stepDur, 5.2);
    const arp = Math.sin(2 * Math.PI * arpFreq * stepT) * arpEnv * 0.24;
    const arpPan = (stepIdx % 2 === 0) ? 0.36 : -0.36;
    const ag = stereoPanGains(arpPan);

    // Subtle soft bar-change swell
    const swell = 0.92 + 0.08 * Math.sin(Math.PI * barPos);

    left[i] = (pL * 0.42 * padBreath + arp * ag.l) * swell * masterEnv * baseGain;
    right[i] = (pR * 0.42 * padBreath + arp * ag.r) * swell * masterEnv * baseGain;
  }

  return { left, right, sampleRate: sr, durationSec: dur };
}

/**
 * Derive a deterministic, peak-aligned SFX cue timeline from highlight windows.
 * Creates tactile "当当当" pacing aligned to intros, swings, counters, and end-card.
 */
export function buildSfxTimelineFromHighlights(highlights = [], durationSec = 16, events = []) {
  const dur = Math.max(2, Number(durationSec) || 16);
  const cues = [];

  // Opening lock-on glint & subtle tick
  cues.push({ timeSec: 0.08, cue: 'glint', gainDb: -10, pan: 0, pitchMul: 1.0 });
  cues.push({ timeSec: 0.34, cue: 'tick', gainDb: -13, pan: -0.15, pitchMul: 1.05 });

  // End-card reveal reserved at last ~2.2s
  const endCardStart = Math.max(dur * 0.68, dur - 2.4);
  const bodySpan = Math.max(1.5, endCardStart - 0.6);

  const hs = Array.isArray(highlights) ? highlights.slice(0, 3) : [];
  if (hs.length > 0) {
    // Spread Top-3 highlight windows cleanly across the body timeline
    const totalEvents = Array.isArray(events) ? events.length : 0;
    const minTick = totalEvents ? Number(events[0]?.tick ?? 0) : 0;
    const maxTick = totalEvents ? Number(events[totalEvents - 1]?.tick ?? minTick + 1) : 1;
    const tickSpan = Math.max(1, maxTick - minTick);

    for (let i = 0; i < hs.length; i++) {
      const h = hs[i] || {};
      let tSec;
      if (Number.isFinite(Number(h.video_time_s))) {
        tSec = Number(h.video_time_s);
      } else if (Number.isFinite(Number(h.start_s)) && Number(h.start_s) > 0 && Number(h.start_s) < dur) {
        tSec = Number(h.start_s);
      } else if (totalEvents > 0 && Number.isFinite(Number(h.peak_tick ?? h.tick))) {
        const u = Math.max(0, Math.min(1, (Number(h.peak_tick ?? h.tick) - minTick) / tickSpan));
        tSec = 0.8 + u * (bodySpan - 0.6);
      } else {
        tSec = 0.9 + ((i + 0.5) / hs.length) * (bodySpan - 0.6);
      }
      tSec = Math.max(0.55, Math.min(endCardStart - 0.35, tSec));

      cues.push({ timeSec: Number((tSec - 0.18).toFixed(3)), cue: 'whoosh', gainDb: -14, pan: i % 2 === 0 ? -0.2 : 0.2, pitchMul: 0.95 + i * 0.08 });
      cues.push({ timeSec: Number(tSec.toFixed(3)), cue: i === 0 ? 'ding' : 'bubble', gainDb: -8.5, pan: 0, pitchMul: 1.0 + i * 0.06 });
      cues.push({ timeSec: Number((tSec + 0.14).toFixed(3)), cue: 'bump', gainDb: -11, pan: 0, pitchMul: 1.0 });
      cues.push({ timeSec: Number((tSec + 0.26).toFixed(3)), cue: 'tick', gainDb: -13.5, pan: 0.18, pitchMul: 1.1 });
    }
  } else {
    // Generic evenly-paced rhythm ticks when no highlight list is supplied
    const count = Math.max(3, Math.floor(bodySpan / 2.6));
    for (let i = 0; i < count; i++) {
      const tSec = 0.85 + ((i + 0.5) / count) * (bodySpan - 0.5);
      cues.push({ timeSec: Number(tSec.toFixed(3)), cue: i % 2 === 0 ? 'tick' : 'bubble', gainDb: -12, pan: i % 2 === 0 ? -0.15 : 0.15, pitchMul: 1.0 });
    }
  }

  // Subtle counter-flip tactile tick cadence ("当当当")
  const flipCount = Math.min(8, Math.max(3, Math.floor(bodySpan / 1.45)));
  for (let k = 0; k < flipCount; k++) {
    const tSec = 0.75 + (k / flipCount) * (bodySpan - 0.35);
    const tooClose = cues.some((c) => Math.abs(c.timeSec - tSec) < 0.22);
    if (!tooClose) {
      cues.push({ timeSec: Number(tSec.toFixed(3)), cue: 'tick', gainDb: -16, pan: (k % 2 === 0 ? -0.2 : 0.2), pitchMul: 0.96 + (k % 3) * 0.06 });
    }
  }

  // Closing 6-axis ARENA POWER reveal
  cues.push({ timeSec: Number(Math.max(0.5, endCardStart - 0.14).toFixed(3)), cue: 'whoosh', gainDb: -12.5, pan: 0, pitchMul: 1.05 });
  cues.push({ timeSec: Number(endCardStart.toFixed(3)), cue: 'award', gainDb: -8, pan: 0, pitchMul: 1.0 });

  return cues
    .filter((c) => c.timeSec >= 0 && c.timeSec < dur - 0.05)
    .sort((a, b) => a.timeSec - b.timeSec);
}

/**
 * Write Float32 stereo arrays to a standard 48kHz stereo 16-bit PCM WAV file.
 */
export function writeWavStereo16(outPath, left, right, sampleRate = SAMPLE_RATE) {
  const numSamples = Math.min(left.length, right.length);
  const blockAlign = CHANNELS * (BIT_DEPTH / 8);
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;
  const buf = Buffer.allocUnsafe(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20);  // PCM format
  buf.writeUInt16LE(CHANNELS, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(blockAlign, 32);
  buf.writeUInt16LE(BIT_DEPTH, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, softLimit(left[i])));
    const r = Math.max(-1, Math.min(1, softLimit(right[i])));
    buf.writeInt16LE(Math.round(l * 32767), offset);
    buf.writeInt16LE(Math.round(r * 32767), offset + 2);
    offset += 4;
  }

  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, buf);
  return { outPath: path.resolve(outPath), numSamples, bytes: buf.length };
}

function duckGainAtTime(tSec, narrationRanges, duckDb = -7.5) {
  if (!Array.isArray(narrationRanges) || narrationRanges.length === 0) return 1.0;
  const target = dbToLinear(duckDb);
  const ramp = 0.08;
  let minGain = 1.0;
  for (const range of narrationRanges) {
    const s = Number(range.startSec ?? range[0] ?? 0);
    const e = Number(range.endSec ?? range[1] ?? 0);
    if (e <= s) continue;
    if (tSec >= s && tSec <= e) {
      return target;
    }
    if (tSec >= s - ramp && tSec < s) {
      const u = (tSec - (s - ramp)) / ramp;
      minGain = Math.min(minGain, 1.0 + (target - 1.0) * u);
    } else if (tSec > e && tSec <= e + ramp) {
      const u = (tSec - e) / ramp;
      minGain = Math.min(minGain, target + (1.0 - target) * u);
    }
  }
  return minGain;
}

/**
 * Render a full-duration 48kHz stereo 16-bit PCM SFX (+ optional harmonic pulse bed) WAV.
 * Automatically ducks bed & cues smoothly underneath active narration ranges.
 */
export function renderSfxTrackWav({
  durationSec = 16,
  cues = [],
  includeBed = true,
  bedGainDb = -24,
  narrationRanges = [],
  speechCueDuckDb = -6.0,
  speechBedDuckDb = -8.5,
  outPath,
}) {
  if (!outPath) throw new Error('renderSfxTrackWav: outPath is required');
  const dur = Math.max(0.5, Number(durationSec) || 16);
  const len = Math.round(dur * SAMPLE_RATE);
  const left = new Float32Array(len);
  const right = new Float32Array(len);

  if (includeBed) {
    const bed = buildHarmonicPulseBed(dur, { sampleRate: SAMPLE_RATE, gainDb: bedGainDb });
    for (let i = 0; i < len && i < bed.left.length; i++) {
      const duck = duckGainAtTime(i / SAMPLE_RATE, narrationRanges, speechBedDuckDb);
      left[i] += bed.left[i] * duck;
      right[i] += bed.right[i] * duck;
    }
  }

  let maxCueGainDb = -Infinity;
  const cueCache = new Map();
  let placedCount = 0;

  for (let idx = 0; idx < cues.length; idx++) {
    const item = cues[idx];
    if (!item || !item.cue) continue;
    const tSec = Number(item.timeSec ?? 0);
    if (!Number.isFinite(tSec) || tSec < 0 || tSec >= dur) continue;
    const cueGainDb = Number.isFinite(Number(item.gainDb)) ? Number(item.gainDb) : -10;
    const pitchMul = Number.isFinite(Number(item.pitchMul)) ? Number(item.pitchMul) : 1.0;
    const pan = Number.isFinite(Number(item.pan)) ? Number(item.pan) : 0;
    if (cueGainDb > maxCueGainDb) maxCueGainDb = cueGainDb;

    const cacheKey = `${item.cue}:${cueGainDb.toFixed(1)}:${pitchMul.toFixed(2)}:${pan.toFixed(2)}`;
    let buf = cueCache.get(cacheKey);
    if (!buf) {
      buf = synthesizeCue(item.cue, { gainDb: cueGainDb, pitchMul, pan, seed: 20261226 + idx * 17 });
      cueCache.set(cacheKey, buf);
    }
    const startIdx = Math.round(tSec * SAMPLE_RATE);
    const cueDuck = duckGainAtTime(tSec, narrationRanges, speechCueDuckDb);
    for (let j = 0; j < buf.left.length && startIdx + j < len; j++) {
      left[startIdx + j] += buf.left[j] * cueDuck;
      right[startIdx + j] += buf.right[j] * cueDuck;
    }
    placedCount++;
  }

  let peak = 0;
  for (let i = 0; i < len; i++) {
    const a = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (a > peak) peak = a;
  }
  const peakDbfs = peak > 1e-8 ? Number((20 * Math.log10(peak)).toFixed(2)) : -120;

  const written = writeWavStereo16(outPath, left, right, SAMPLE_RATE);
  return {
    wavPath: written.outPath,
    durationSec: dur,
    sampleRate: SAMPLE_RATE,
    channels: CHANNELS,
    cueCount: placedCount,
    bedIncluded: Boolean(includeBed),
    peakDbfs,
    maxCueGainDb: Number.isFinite(maxCueGainDb) ? maxCueGainDb : null,
  };
}
