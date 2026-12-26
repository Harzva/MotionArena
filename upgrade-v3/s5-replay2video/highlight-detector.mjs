/**
 * MotionArena M3 — Zero-Glue Telemetry Pulse Highlight Detector & Dual-Track Router
 *
 * Extracts Top-3 non-overlapping highlight windows purely from `match_replay.v2`
 * Telemetry Pulse transitions (`|Δwin_prob|`, `|Δscore_norm|`, `danger_index` spike).
 * Routes capture mode honestly between `deterministic_resim` and `lockstep_frame_stream`.
 *
 * Zero external npm dependencies, zero per-game custom glue, browser-safe ESM.
 */

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function roundNum(v, decimals = 4) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

/**
 * Dual-track capture mode router based strictly on replay metadata & structural telemetry signals.
 * Never branches on hardcoded game IDs.
 */
export function determineCaptureMode(meta = {}, events = []) {
  const m = meta && typeof meta === "object" ? meta : {};
  if (m.replay_capture_mode === "deterministic_resim" || m.replay_capture_mode === "lockstep_frame_stream") {
    return {
      capture_mode: m.replay_capture_mode,
      reason: m.capture_mode_reason || `Declared explicitly by match metadata (${m.replay_capture_mode}).`,
      signals: {
        declared: true,
        source: "meta.replay_capture_mode"
      }
    };
  }

  const evList = Array.isArray(events) ? events : [];
  let maxTickJump = 0;
  let realtimeMsGaps = 0;
  let continuousActionCount = 0;
  let spatialHintCount = 0;

  for (let i = 0; i < evList.length; i++) {
    const ev = evList[i];
    if (!ev) continue;
    if (i > 0) {
      const jump = Math.abs(Number(ev.tick || 0) - Number(evList[i - 1]?.tick || 0));
      if (jump > maxTickJump) maxTickJump = jump;
      const msGap = Math.abs(Number(ev.t_virtual_ms || 0) - Number(evList[i - 1]?.t_virtual_ms || 0));
      if (msGap >= 500) realtimeMsGaps++;
    }
    const act = String(ev.action || "").toLowerCase();
    if (/\b(move|shoot|dodge|grenade|steer|throttle|build_order|army_order)\b/.test(act)) {
      continuousActionCount++;
    }
    if (ev.obs && typeof ev.obs === "object" && ("pos" in ev.obs || "vel" in ev.obs || "nearest_enemy_dist" in ev.obs)) {
      spatialHintCount++;
    }
  }

  const isStream =
    m.realtime === true ||
    m.has_continuous_physics === true ||
    spatialHintCount > 0 ||
    continuousActionCount >= 3 ||
    (maxTickJump >= 20 && realtimeMsGaps >= 2);

  if (isStream) {
    return {
      capture_mode: "lockstep_frame_stream",
      reason: "Continuous real-time actions or multi-frame engine ticks require lockstep frame streaming.",
      signals: {
        declared: false,
        max_tick_jump: maxTickJump,
        realtime_ms_gaps: realtimeMsGaps,
        continuous_action_count: continuousActionCount,
        spatial_hint_count: spatialHintCount
      }
    };
  }

  return {
    capture_mode: "deterministic_resim",
    reason: "Seeded discrete event transitions support exact deterministic resimulation.",
    signals: {
      declared: false,
      max_tick_jump: maxTickJump,
      realtime_ms_gaps: realtimeMsGaps,
      continuous_action_count: continuousActionCount,
      spatial_hint_count: spatialHintCount
    }
  };
}

/**
 * Extract Top-N non-overlapping Telemetry Pulse highlight windows.
 * Ranked by weighted `|Δwin_prob|`, `|Δscore_norm|`, and `danger_index` spike.
 */
export function detectTopHighlights(replayV2, opts = {}) {
  const meta = replayV2?.meta && typeof replayV2.meta === "object" ? replayV2.meta : {};
  const events = Array.isArray(replayV2)
    ? replayV2
    : Array.isArray(replayV2?.events)
      ? replayV2.events
      : [];

  if (events.length === 0) {
    const modeInfo = determineCaptureMode(meta, []);
    return {
      ok: false,
      error: "NO_EVENTS",
      match_id: meta.match_id || "unknown",
      game_id: meta.game_id || "unknown",
      ...modeInfo,
      highlights: [],
      top_swing: null,
      total_events: 0,
      telemetry_series: []
    };
  }

  const topN = Number.isFinite(opts.topN) && opts.topN >= 1 ? Math.floor(opts.topN) : 3;
  const radius = Number.isFinite(opts.windowRadius) && opts.windowRadius >= 0
    ? Math.floor(opts.windowRadius)
    : Math.max(1, Math.min(3, Math.floor(events.length / 18)));

  const captureInfo = determineCaptureMode(meta, events);

  const telemetrySeries = events.map((ev, idx) => {
    const tel = ev.telemetry || {};
    const scoreNorm = clamp(Number(tel.score_norm ?? 0.5), 0, 1);
    const progressPct = clamp(Number(tel.progress_pct ?? (((idx + 1) / events.length) * 100)), 0, 100);
    const dangerIndex = clamp(Number(tel.danger_index ?? 0.15), 0, 1);
    const winProb = clamp(Number(tel.win_prob ?? scoreNorm), 0, 1);
    return {
      idx,
      tick: Number(ev.tick ?? idx + 1),
      t_virtual_ms: Number(ev.t_virtual_ms ?? idx * 200),
      seat_id: String(ev.seat_id || "S0"),
      model_id: String(ev.model_id || "unknown"),
      score_norm: roundNum(scoreNorm, 4),
      progress_pct: roundNum(progressPct, 1),
      danger_index: roundNum(dangerIndex, 4),
      win_prob: roundNum(winProb, 4),
      terminal_state: Boolean(tel.terminal_state)
    };
  });

  // Compute transition pulse scores for every event
  const candidates = [];
  for (let i = 0; i < telemetrySeries.length; i++) {
    const curr = telemetrySeries[i];
    const prev = i > 0 ? telemetrySeries[i - 1] : curr;
    const ev = events[i];

    const signedDeltaWp = curr.win_prob - prev.win_prob;
    const absDeltaWp = Math.abs(signedDeltaWp);
    const absDeltaScore = Math.abs(curr.score_norm - prev.score_norm);
    const dangerRise = Math.max(0, curr.danger_index - prev.danger_index);
    const dangerSpike = clamp(dangerRise * 0.65 + curr.danger_index * 0.35, 0, 1);
    const terminalBonus = curr.terminal_state && i === telemetrySeries.length - 1 ? 0.08 : 0;

    // Emphasize real turning points over flat opening step
    const firstStepPenalty = i === 0 && events.length > 2 ? 0.25 : 0;
    const rankScore = roundNum(
      clamp(absDeltaWp * 0.55 + absDeltaScore * 0.25 + dangerSpike * 0.20 + terminalBonus - firstStepPenalty, 0, 2),
      4
    );

    let kind = "win_prob_swing";
    let labelZh = "胜率关键转折";
    if (curr.terminal_state && i === telemetrySeries.length - 1 && absDeltaWp < 0.08) {
      kind = "terminal_climax";
      labelZh = "终局定胜瞬间";
    } else if (dangerSpike >= 0.45 && dangerSpike * 0.25 >= absDeltaWp * 0.55) {
      kind = "danger_spike";
      labelZh = "高压危机时刻";
    } else if (absDeltaScore > absDeltaWp * 1.15 && absDeltaScore >= 0.15) {
      kind = "score_surge";
      labelZh = "分差剧烈拉开";
    } else if (signedDeltaWp >= 0) {
      kind = "win_prob_swing";
      labelZh = "胜率大幅拉升";
    } else {
      kind = "win_prob_swing";
      labelZh = "胜率骤降反转";
    }

    candidates.push({
      peak_idx: i,
      peak_tick: curr.tick,
      start_idx: Math.max(0, i - radius),
      end_idx: Math.min(events.length - 1, i + radius),
      start_tick: telemetrySeries[Math.max(0, i - radius)].tick,
      end_tick: telemetrySeries[Math.min(events.length - 1, i + radius)].tick,
      delta_win_prob: roundNum(absDeltaWp, 4),
      signed_delta_win_prob: roundNum(signedDeltaWp, 4),
      delta_score_norm: roundNum(absDeltaScore, 4),
      danger_index: roundNum(curr.danger_index, 4),
      danger_spike: roundNum(dangerSpike, 4),
      rank_score: rankScore,
      kind,
      label_zh: labelZh,
      seat_id: curr.seat_id,
      model_id: curr.model_id,
      action: String(ev.action || "step"),
      thought_summary: String(ev.thought_summary || ev.action || ""),
      telemetry: {
        score_norm: curr.score_norm,
        progress_pct: curr.progress_pct,
        danger_index: curr.danger_index,
        terminal_state: curr.terminal_state,
        win_prob: curr.win_prob
      }
    });
  }

  // Detect whether trace has real score/win_prob movement; if completely flat (no scoreboard field),
  // fall back honestly to real reasoning-effort spikes (tokens / wall latency) spread across the match.
  const maxAnyPulse = candidates.reduce((m, c) => Math.max(m, c.delta_win_prob, c.delta_score_norm), 0);
  if (maxAnyPulse < 0.02 && events.length >= 6) {
    const maxTok = Math.max(1, ...events.map((e) => (Number(e.tokens?.in || 0) + Number(e.tokens?.out || 0))));
    const maxLat = Math.max(1, ...events.map((e) => Number(e.t_wall_ms || 0)));
    for (let i = 0; i < candidates.length; i++) {
      const ev = events[i];
      const tokEffort = (Number(ev.tokens?.in || 0) + Number(ev.tokens?.out || 0)) / maxTok;
      const latEffort = Number(ev.t_wall_ms || 0) / maxLat;
      const effort = clamp(tokEffort * 0.65 + latEffort * 0.35, 0, 1);
      const isEnd = i === events.length - 1;
      candidates[i].rank_score = roundNum(effort * 0.85 + (isEnd ? 0.25 : 0) - (i === 0 ? 0.25 : 0), 4);
      candidates[i].kind = isEnd ? "terminal_climax" : "effort_peak";
      candidates[i].label_zh = isEnd ? "终局定胜瞬间" : "高算力关键回合";
    }
  }

  candidates.sort((a, b) => b.rank_score - a.rank_score || b.delta_win_prob - a.delta_win_prob || a.peak_idx - b.peak_idx);

  // Deduplicate / avoid overlapping windows; strictly disjoint start_idx..end_idx
  const selected = [];
  const minSeparation = Math.max(1, Math.min(radius + 1, Math.floor(events.length / Math.max(1, topN + 1))));
  const overlaps = (a, b) => !(a.end_idx < b.start_idx || b.end_idx < a.start_idx);

  for (const c of candidates) {
    if (selected.length >= topN) break;
    if (selected.some((s) => overlaps(s, c))) continue;
    selected.push({ ...c });
  }

  // If aggressive radius prevented finding topN disjoint windows on a short replay, fill strictly non-overlapping singletons
  if (selected.length < Math.min(topN, events.length)) {
    const usedPeak = new Set(selected.map((s) => s.peak_idx));
    for (const c of candidates) {
      if (selected.length >= Math.min(topN, events.length)) break;
      if (usedPeak.has(c.peak_idx)) continue;
      if (selected.some((s) => Math.abs(s.peak_idx - c.peak_idx) < 1)) continue;
      if (selected.some((s) => c.peak_idx >= s.start_idx && c.peak_idx <= s.end_idx)) continue;
      const tight = {
        ...c,
        start_idx: c.peak_idx,
        end_idx: c.peak_idx,
        start_tick: c.peak_tick,
        end_tick: c.peak_tick
      };
      // Clamp neighbor window if needed so windows stay strictly disjoint
      if (!selected.some((s) => overlaps(s, tight))) {
        selected.push(tight);
        usedPeak.add(c.peak_idx);
      }
    }
  }

  // Keep ranked descending by rank_score with explicit rank 1..K
  selected.sort((a, b) => b.rank_score - a.rank_score || b.delta_win_prob - a.delta_win_prob);
  const highlights = selected.map((h, i) => ({
    rank: i + 1,
    id: `${meta.match_id || "mch"}_hl_${i + 1}_t${h.peak_tick}`,
    ...h
  }));

  // Compute global max swing for banner display
  const topSwing = highlights.length > 0
    ? {
        peak_tick: highlights[0].peak_tick,
        delta_win_prob: highlights[0].delta_win_prob,
        signed_delta_win_prob: highlights[0].signed_delta_win_prob,
        delta_score_norm: highlights[0].delta_score_norm,
        danger_index: highlights[0].danger_index,
        kind: highlights[0].kind,
        label_zh: highlights[0].label_zh
      }
    : null;

  return {
    ok: true,
    match_id: meta.match_id || "unknown",
    game_id: meta.game_id || "unknown",
    ...captureInfo,
    min_separation: minSeparation,
    highlights,
    top_swing: topSwing,
    total_events: events.length,
    telemetry_series: telemetrySeries
  };
}

/**
 * Build single-master-clock timeline plan (60fps CFR) + peak-aligned SFX cues + 3 S-Tier QA timestamps.
 */
export function buildClipPlan(replayV2, highlightsResult, opts = {}) {
  const fps = Number.isFinite(opts.fps) && opts.fps > 0 ? Math.round(opts.fps) : 60;
  const durationSec = clamp(Number(opts.durationSec ?? 16), 8, 35);
  const totalFrames = Math.round(durationSec * fps);
  const hlRes = highlightsResult?.ok ? highlightsResult : detectTopHighlights(replayV2, opts);
  const events = Array.isArray(replayV2?.events) ? replayV2.events : [];
  const totalEvents = Math.max(1, events.length);

  // Order active chapters chronologically for smooth viewer narrative while displaying rank badge
  const chronologicalHighlights = [...(hlRes.highlights || [])].sort((a, b) => a.peak_idx - b.peak_idx);
  const hlCount = Math.max(1, chronologicalHighlights.length);

  // Budget: ~11% Intro Hook, ~66% Highlights, ~23% Closing ARENA POWER Card
  const introFrames = Math.round(totalFrames * 0.11);
  const endCardFrames = Math.round(totalFrames * 0.23);
  const hlBudget = totalFrames - introFrames - endCardFrames;
  const perHlFrames = Math.floor(hlBudget / hlCount);

  const segments = [];
  let cursorFrame = 0;

  segments.push({
    id: "intro",
    kind: "intro",
    label_zh: "对局开场",
    start_frame: 0,
    end_frame: introFrames - 1,
    duration_frames: introFrames,
    start_s: 0,
    end_s: roundNum(introFrames / fps, 3),
    event_start_idx: 0,
    event_end_idx: Math.max(0, Math.min(totalEvents - 1, Math.floor(totalEvents * 0.12))),
    peak_idx: 0,
    highlight_rank: null
  });
  cursorFrame = introFrames;

  for (let i = 0; i < chronologicalHighlights.length; i++) {
    const h = chronologicalHighlights[i];
    const frames = i === chronologicalHighlights.length - 1 ? (introFrames + hlBudget - cursorFrame) : perHlFrames;
    const peakLocalRatio = 0.56;
    const peakFrame = cursorFrame + Math.round(frames * peakLocalRatio);
    segments.push({
      id: `hl_${h.rank}`,
      kind: "highlight",
      label_zh: `高光 ${h.rank} · ${h.label_zh}`,
      start_frame: cursorFrame,
      end_frame: cursorFrame + frames - 1,
      duration_frames: frames,
      start_s: roundNum(cursorFrame / fps, 3),
      end_s: roundNum((cursorFrame + frames) / fps, 3),
      peak_frame: peakFrame,
      peak_s: roundNum(peakFrame / fps, 3),
      event_start_idx: Math.max(0, h.start_idx),
      event_end_idx: Math.min(totalEvents - 1, h.end_idx),
      peak_idx: clamp(h.peak_idx, 0, totalEvents - 1),
      highlight_rank: h.rank,
      highlight: h
    });
    cursorFrame += frames;
  }

  // Fallback if somehow 0 highlights
  if (chronologicalHighlights.length === 0) {
    segments.push({
      id: "hl_1",
      kind: "highlight",
      label_zh: "全场回放",
      start_frame: cursorFrame,
      end_frame: introFrames + hlBudget - 1,
      duration_frames: hlBudget,
      start_s: roundNum(cursorFrame / fps, 3),
      end_s: roundNum((introFrames + hlBudget) / fps, 3),
      peak_frame: cursorFrame + Math.round(hlBudget * 0.55),
      peak_s: roundNum((cursorFrame + Math.round(hlBudget * 0.55)) / fps, 3),
      event_start_idx: 0,
      event_end_idx: totalEvents - 1,
      peak_idx: Math.floor(totalEvents / 2),
      highlight_rank: 1,
      highlight: null
    });
    cursorFrame = introFrames + hlBudget;
  }

  const remainingEndFrames = totalFrames - cursorFrame;
  segments.push({
    id: "end_card",
    kind: "end_card",
    label_zh: "ARENA POWER 战力卡",
    start_frame: cursorFrame,
    end_frame: totalFrames - 1,
    duration_frames: remainingEndFrames,
    start_s: roundNum(cursorFrame / fps, 3),
    end_s: roundNum(totalFrames / fps, 3),
    event_start_idx: totalEvents - 1,
    event_end_idx: totalEvents - 1,
    peak_idx: totalEvents - 1,
    highlight_rank: null
  });

  // Peak-aligned crisp UI SFX cues (tactile "当当当" rhythm synced to exact frame clock)
  const sfxCues = [
    { t_s: 0.08, kind: "glint", gain: 0.55 },
    { t_s: 0.35, kind: "tick", gain: 0.38 },
    { t_s: 0.65, kind: "bubble", gain: 0.45 }
  ];
  for (const seg of segments) {
    if (seg.kind === "highlight") {
      sfxCues.push({ t_s: roundNum(seg.start_s + 0.02, 3), kind: "whoosh", gain: 0.42 });
      sfxCues.push({ t_s: roundNum(seg.start_s + 0.35, 3), kind: "tick", gain: 0.32 });
      sfxCues.push({ t_s: roundNum(seg.peak_s, 3), kind: seg.highlight_rank === 1 ? "award" : "ding", gain: seg.highlight_rank === 1 ? 0.68 : 0.56 });
      sfxCues.push({ t_s: roundNum(Math.min(seg.end_s - 0.15, seg.peak_s + 0.28), 3), kind: "bump", gain: 0.36 });
    } else if (seg.kind === "end_card") {
      sfxCues.push({ t_s: roundNum(seg.start_s + 0.04, 3), kind: "whoosh", gain: 0.48 });
      sfxCues.push({ t_s: roundNum(seg.start_s + 0.45, 3), kind: "glint", gain: 0.58 });
      sfxCues.push({ t_s: roundNum(seg.start_s + 0.95, 3), kind: "award", gain: 0.60 });
    }
  }
  sfxCues.sort((a, b) => a.t_s - b.t_s);

  // S-Tier 3-Frame QA timestamps: Hook, Peak Primary Highlight, End Card
  const primarySeg = segments.find((s) => s.kind === "highlight" && s.highlight_rank === 1)
    || segments.find((s) => s.kind === "highlight")
    || segments[0];
  const endSeg = segments[segments.length - 1];
  const qaTimestampsS = [
    roundNum(segments[0].start_s + (segments[0].end_s - segments[0].start_s) * 0.58, 2),
    roundNum(primarySeg.peak_s !== undefined ? primarySeg.peak_s + 0.15 : (primarySeg.start_s + primarySeg.end_s) * 0.5, 2),
    roundNum(endSeg.start_s + (endSeg.end_s - endSeg.start_s) * 0.62, 2)
  ].map((t) => clamp(t, 0.2, Math.max(0.4, durationSec - 0.2)));

  // 6 contact-sheet timestamps spanning full arc
  const contactTimestampsS = [];
  for (let i = 0; i < 6; i++) {
    const frac = 0.06 + (i / 5) * 0.84;
    contactTimestampsS.push(roundNum(clamp(frac * durationSec, 0.15, durationSec - 0.15), 2));
  }
  // Snap slot 2 to primary peak for honest inspection
  if (primarySeg.peak_s !== undefined) {
    contactTimestampsS[2] = roundNum(clamp(primarySeg.peak_s + 0.08, 0.2, durationSec - 0.2), 2);
    contactTimestampsS.sort((a, b) => a - b);
  }

  return {
    fps,
    duration_sec: durationSec,
    total_frames: totalFrames,
    capture_mode: hlRes.capture_mode,
    capture_mode_reason: hlRes.capture_mode_reason,
    segments,
    sfx_cues: sfxCues,
    qa_timestamps_s: qaTimestampsS,
    contact_timestamps_s: contactTimestampsS
  };
}
