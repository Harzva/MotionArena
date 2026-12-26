/**
 * MotionArena M3 — Pure-String 6-Axis ARENA POWER SVG Card Generator
 *
 * Browser-safe AND Node ESM safe (zero `node:` imports).
 * Server CPU cost: $0 (renders deterministically client-side or offline).
 * Palette: Pure White `#FFFFFF` / Codex Gray `#F9F9F9` / Charcoal `#202123` / Slate Blue `#2563EB`.
 * Strictly de-whaled: ZERO total cost, ZERO total tokens, ZERO pay-to-win axes.
 * Strictly zero dark-blue AI Demo backgrounds and zero dark or military green.
 */

export const ARENA_POWER_AXES = Object.freeze([
  Object.freeze({ key: "stability", label_zh: "发挥稳定度", label_en: "Stability", weight: 0.18 }),
  Object.freeze({ key: "swing_impact", label_zh: "关键转折力", label_en: "Swing Impact", weight: 0.20 }),
  Object.freeze({ key: "response_speed", label_zh: "响应速度", label_en: "Response Speed", weight: 0.15 }),
  Object.freeze({ key: "comeback_resilience", label_zh: "逆风韧性", label_en: "Resilience", weight: 0.16 }),
  Object.freeze({ key: "peak_score", label_zh: "峰值表现", label_en: "Peak Score", weight: 0.16 }),
  Object.freeze({ key: "rule_compliance", label_zh: "规则合规度", label_en: "Compliance", weight: 0.15 })
]);

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function classifyArchetype(axes) {
  const byKey = new Map(axes.map((a) => [a.key, a.has_data ? a.score : -1]));
  const s = (k) => byKey.get(k) ?? -1;
  if (s("swing_impact") >= 78 && s("peak_score") >= 75) return "关键先生";
  if (s("comeback_resilience") >= 78 && s("stability") >= 68) return "逆风韧性王";
  if (s("response_speed") >= 80 && s("rule_compliance") >= 80) return "极速精准派";
  if (s("stability") >= 82 && s("rule_compliance") >= 85) return "稳健核心";
  if (s("swing_impact") >= 75) return "爆点制造机";
  if (s("response_speed") >= 80) return "闪电快手";
  if (s("rule_compliance") >= 88) return "零违规典范";
  if (s("peak_score") >= 80) return "高光领跑";
  return "均衡战力";
}

function stddev(nums) {
  if (!nums.length) return 0;
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  const variance = nums.reduce((a, v) => a + (v - mean) ** 2, 0) / nums.length;
  return Math.sqrt(variance);
}

/**
 * Compute strictly de-whaled 6-axis ARENA POWER metrics ($0 server CPU).
 * Accepts either:
 *   1. Canonical `match_replay.v2` object `{ meta, events }`
 *   2. Pre-aggregated stats object `{ model_id, elo, win_rate, avg_latency_ms, violation_rate, ... }`
 */
export function computeSixAxes(replayOrStats, opts = {}) {
  const src = replayOrStats && typeof replayOrStats === "object" ? replayOrStats : {};
  const isReplay = src.meta && Array.isArray(src.events);

  if (!isReplay) {
    const modelId = String(opts.modelId || src.model_id || src.display_name || "Arena Player");
    const matchId = String(opts.matchId || src.match_id || "");
    const gameId = String(opts.gameId || src.game_id || "");
    const seed = src.seed ?? opts.seed ?? null;

    const hasElo = Number.isFinite(Number(src.elo));
    const hasWinRate = Number.isFinite(Number(src.win_rate));
    const hasLat = Number.isFinite(Number(src.avg_latency_ms)) && Number(src.avg_latency_ms) > 0;
    const hasViol = Number.isFinite(Number(src.violation_rate));
    const hasComeback = Number.isFinite(Number(src.comeback_rate));
    const hasSwing = Number.isFinite(Number(src.swing_impact));
    const hasPeak = Number.isFinite(Number(src.peak_score));

    const stability = hasElo
      ? round1(clamp(((Number(src.elo) - 1100) / 800) * 100, 10, 99))
      : (hasWinRate ? round1(clamp(Number(src.win_rate) * 100, 10, 99)) : null);
    const swing = hasSwing
      ? round1(clamp(Number(src.swing_impact), 0, 100))
      : (hasWinRate ? round1(clamp(42 + Number(src.win_rate) * 52, 15, 98)) : null);
    const speed = hasLat
      ? round1(clamp(100 - Math.log10(Math.max(120, Number(src.avg_latency_ms)) / 120) * 38, 12, 99))
      : null;
    const resilience = hasComeback
      ? round1(clamp(Number(src.comeback_rate) * (Number(src.comeback_rate) <= 1 ? 100 : 1), 0, 100))
      : (hasWinRate ? round1(clamp(38 + Number(src.win_rate) * 48, 15, 95)) : null);
    const peak = hasPeak
      ? round1(clamp(Number(src.peak_score) * (Number(src.peak_score) <= 1 ? 100 : 1), 0, 100))
      : (hasElo ? round1(clamp(((Number(src.elo) - 1050) / 820) * 100, 15, 99)) : null);
    const compliance = hasViol
      ? round1(clamp((1 - clamp(Number(src.violation_rate), 0, 1)) * 100, 0, 100))
      : null;

    const scores = {
      stability: [stability, hasElo ? `${Math.round(Number(src.elo))} Elo` : (hasWinRate ? `${Math.round(Number(src.win_rate) * 100)}%` : "暂无")],
      swing_impact: [swing, swing !== null ? `${swing}` : "暂无"],
      response_speed: [speed, hasLat ? `${Math.round(Number(src.avg_latency_ms))} ms` : "暂无"],
      comeback_resilience: [resilience, resilience !== null ? `${resilience}` : "暂无"],
      peak_score: [peak, peak !== null ? `${peak}` : "暂无"],
      rule_compliance: [compliance, hasViol ? `${((1 - Number(src.violation_rate)) * 100).toFixed(1)}%` : "暂无"]
    };

    const axes = ARENA_POWER_AXES.map((def) => {
      const [val, rawDisplay] = scores[def.key];
      return {
        key: def.key,
        label_zh: def.label_zh,
        label_en: def.label_en,
        score: val,
        has_data: val !== null,
        raw_display: rawDisplay
      };
    });

    let wSum = 0;
    let wTot = 0;
    for (let i = 0; i < ARENA_POWER_AXES.length; i++) {
      if (axes[i].has_data) {
        wSum += axes[i].score * ARENA_POWER_AXES[i].weight;
        wTot += ARENA_POWER_AXES[i].weight;
      }
    }
    const overallScore = wTot > 0 ? round1(clamp(wSum / wTot, 0, 100)) : 0;

    return {
      schema: "motionarena.arena_power_card.v3",
      model_id: modelId,
      match_id: matchId,
      game_id: gameId,
      seed,
      title_zh: String(opts.titleZh || src.title_zh || modelId),
      overall_score: overallScore,
      archetype_zh: classifyArchetype(axes),
      axes,
      dewhaled: true,
      server_cpu_cost: 0
    };
  }

  // Canonical match_replay.v2 path
  const { meta, events } = src;
  const targetModel = opts.modelId || meta.actors?.[0]?.model_id || events[0]?.model_id || "Arena Player";
  const allActors = Array.isArray(meta.actors) ? meta.actors : [];
  const focusActor = allActors.find((a) => a.model_id === targetModel) || allActors[0] || null;
  const focusEvents = events.filter((e) => e.model_id === targetModel);
  const sampleEvents = focusEvents.length >= 2 ? focusEvents : events;

  const scores = sampleEvents.map((e) => clamp(Number(e.telemetry?.score_norm ?? 0.5), 0, 1));
  const winProbs = events.map((e) => clamp(Number(e.telemetry?.win_prob ?? e.telemetry?.score_norm ?? 0.5), 0, 1));
  const dangers = sampleEvents.map((e) => clamp(Number(e.telemetry?.danger_index ?? 0.2), 0, 1));
  const latencies = sampleEvents.map((e) => Number(e.t_wall_ms)).filter((v) => Number.isFinite(v) && v > 0);

  let maxDeltaWp = 0;
  let minWp = 1;
  let recovered = false;
  for (let i = 0; i < winProbs.length; i++) {
    if (winProbs[i] < minWp) minWp = winProbs[i];
    if (i > 0) {
      const d = Math.abs(winProbs[i] - winProbs[i - 1]);
      if (d > maxDeltaWp) maxDeltaWp = d;
    }
  }
  const lastWp = winProbs[winProbs.length - 1] ?? 0.5;
  if (minWp < 0.42 && lastWp > minWp + 0.15) recovered = true;

  const sd = stddev(scores);
  const stabilityVal = round1(clamp((1 - sd * 1.65) * 100, 18, 97));
  const swingVal = round1(clamp(30 + Math.min(1, maxDeltaWp / 0.55) * 68, 22, 99));

  const avgLat = latencies.length > 0
    ? latencies.reduce((a, b) => a + b, 0) / latencies.length
    : (Number.isFinite(Number(focusActor?.avg_latency_ms)) ? Number(focusActor.avg_latency_ms) : null);
  const hasLat = avgLat !== null && avgLat > 0;
  const speedVal = hasLat
    ? round1(clamp(100 - Math.log10(Math.max(150, avgLat) / 150) * 34, 15, 98))
    : null;

  const avgDanger = dangers.length ? dangers.reduce((a, b) => a + b, 0) / dangers.length : 0.2;
  const recoveryBonus = recovered ? 28 : 0;
  const resilienceVal = round1(clamp(44 + (1 - avgDanger) * 28 + recoveryBonus + (lastWp - minWp) * 24, 18, 98));

  const peakScoreNorm = scores.length ? Math.max(...scores) : 0.5;
  const peakVal = round1(clamp(peakScoreNorm * 100, 15, 99));

  const totalActions = Math.max(1, sampleEvents.length);
  const violations = Number(focusActor?.violations ?? 0);
  const complianceRate = clamp(1 - violations / totalActions, 0, 1);
  const complianceVal = round1(complianceRate * 100);

  const axisValues = {
    stability: [stabilityVal, `σ=${sd.toFixed(2)}`],
    swing_impact: [swingVal, `Δ${(maxDeltaWp * 100).toFixed(1)}%`],
    response_speed: [speedVal, hasLat ? `${Math.round(avgLat)} ms` : "暂无"],
    comeback_resilience: [resilienceVal, `${Math.round(lastWp * 100)}%终`],
    peak_score: [peakVal, `${(peakScoreNorm * 100).toFixed(1)}`],
    rule_compliance: [complianceVal, `${(complianceRate * 100).toFixed(0)}%`]
  };

  const axes = ARENA_POWER_AXES.map((def) => {
    const [val, rawDisplay] = axisValues[def.key];
    return {
      key: def.key,
      label_zh: def.label_zh,
      label_en: def.label_en,
      score: val,
      has_data: val !== null,
      raw_display: rawDisplay
    };
  });

  let wSum = 0;
  let wTot = 0;
  for (let i = 0; i < ARENA_POWER_AXES.length; i++) {
    if (axes[i].has_data) {
      wSum += axes[i].score * ARENA_POWER_AXES[i].weight;
      wTot += ARENA_POWER_AXES[i].weight;
    }
  }
  const overallScore = wTot > 0 ? round1(clamp(wSum / wTot, 0, 100)) : 0;

  return {
    schema: "motionarena.arena_power_card.v3",
    model_id: String(targetModel),
    match_id: String(meta.match_id || ""),
    game_id: String(meta.game_id || ""),
    seed: meta.seed ?? null,
    title_zh: String(meta.title_zh || meta.game_id || "Arena Match"),
    capture_mode: meta.replay_capture_mode || "deterministic_resim",
    overall_score: overallScore,
    archetype_zh: classifyArchetype(axes),
    axes,
    dewhaled: true,
    server_cpu_cost: 0
  };
}

/**
 * Generate a pure standalone SVG string for the 6-axis ARENA POWER card.
 * Pure white `#FFFFFF` / Codex Gray `#F9F9F9` palette — zero dark blue, zero dark/military green.
 */
export function renderArenaPowerCardSvg(cardInput, opts = {}) {
  const card = cardInput?.axes && Array.isArray(cardInput.axes) ? cardInput : computeSixAxes(cardInput, opts);
  const width = Number.isFinite(opts.width) ? Math.max(360, Math.round(opts.width)) : 720;
  const height = Number.isFinite(opts.height) ? Math.max(420, Math.round(opts.height)) : 840;

  const cx = width / 2;
  const cy = Math.round(height * 0.49);
  const radius = Math.round(Math.min(width, height) * 0.27);
  const levels = [0.25, 0.5, 0.75, 1.0];
  const axes = card.axes.slice(0, 6);

  const pt = (idx, frac) => {
    const angle = (-Math.PI / 2) + (idx * 2 * Math.PI) / 6;
    return [cx + Math.cos(angle) * radius * frac, cy + Math.sin(angle) * radius * frac];
  };

  const ringPolys = levels.map((lv, li) => {
    const pts = axes.map((_, i) => pt(i, lv).map((v) => v.toFixed(1)).join(",")).join(" ");
    const fill = li === levels.length - 1 ? "#F9F9F9" : "none";
    const stroke = li === levels.length - 1 ? "#D1D5DB" : "#E5E7EB";
    return `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${li === levels.length - 1 ? 1.6 : 1}"/>`;
  }).join("");

  const spokes = axes.map((_, i) => {
    const [x, y] = pt(i, 1);
    return `<line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#E5E7EB" stroke-width="1"/>`;
  }).join("");

  const dataPts = axes.map((a, i) => {
    const frac = a.has_data && Number.isFinite(a.score) ? clamp(a.score / 100, 0.06, 1) : 0.1;
    return pt(i, frac);
  });
  const dataPoly = dataPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

  const vertexDots = dataPts.map(([x, y], i) => {
    const a = axes[i];
    const fill = a.has_data ? "#2563EB" : "#9CA3AF";
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="${fill}" stroke="#FFFFFF" stroke-width="2.5"/>`;
  }).join("");

  const axisLabels = axes.map((a, i) => {
    const angle = (-Math.PI / 2) + (i * 2 * Math.PI) / 6;
    const lx = cx + Math.cos(angle) * (radius + 54);
    const ly = cy + Math.sin(angle) * (radius + 46);
    const anchor = Math.abs(Math.cos(angle)) < 0.2 ? "middle" : (Math.cos(angle) > 0 ? "start" : "end");
    const scoreStr = a.has_data ? `${a.score.toFixed(0)}` : "N/A";
    return [
      `<text x="${lx.toFixed(1)}" y="${(ly - 8).toFixed(1)}" text-anchor="${anchor}" font-family="-apple-system, 'PingFang SC', 'Hiragino Sans GB', sans-serif" font-size="16" font-weight="600" fill="#202123">${escapeXml(a.label_zh)}</text>`,
      `<text x="${lx.toFixed(1)}" y="${(ly + 14).toFixed(1)}" text-anchor="${anchor}" font-family="ui-monospace, Menlo, monospace" font-size="15" font-weight="700" fill="#2563EB">${escapeXml(scoreStr)}</text>`,
      `<text x="${lx.toFixed(1)}" y="${(ly + 32).toFixed(1)}" text-anchor="${anchor}" font-family="ui-monospace, Menlo, monospace" font-size="12" fill="#646669">${escapeXml(a.raw_display || "")}</text>`
    ].join("");
  }).join("");

  const deepLink = card.game_id
    ? `?game=${card.game_id}${card.seed !== null && card.seed !== undefined ? `&seed=${card.seed}` : ""}&ghost=1`
    : "?ghost=1";

  const fontMain = "-apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Helvetica Neue', sans-serif";
  const fontMono = "ui-monospace, SFMono-Regular, Menlo, monospace";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="ARENA POWER ${escapeXml(card.model_id)}" data-schema="motionarena.arena_power_card.v3" data-zero-cpu="true" data-dewhaled="true">`,
    `<rect x="0" y="0" width="${width}" height="${height}" rx="28" fill="#FFFFFF"/>`,
    `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="27" fill="none" stroke="#E5E7EB" stroke-width="2"/>`,
    `<rect x="32" y="28" width="${width - 64}" height="120" rx="20" fill="#F9F9F9" stroke="#E5E7EB" stroke-width="1"/>`,
    `<text x="58" y="64" font-family="${fontMono}" font-size="13" font-weight="700" letter-spacing="1.6" fill="#646669">MOTIONARENA · ARENA POWER</text>`,
    `<text x="58" y="106" font-family="${fontMain}" font-size="30" font-weight="700" fill="#202123">${escapeXml(card.model_id)}</text>`,
    `<text x="58" y="132" font-family="${fontMain}" font-size="15" fill="#4E5052">${escapeXml(card.title_zh || card.game_id || "Match Summary")}</text>`,
    `<rect x="${width - 178}" y="48" width="120" height="78" rx="16" fill="#191C1D"/>`,
    `<text x="${width - 118}" y="94" text-anchor="middle" font-family="${fontMono}" font-size="36" font-weight="700" fill="#FFFFFF">${escapeXml(card.overall_score.toFixed(1))}</text>`,
    `<text x="${width - 118}" y="114" text-anchor="middle" font-family="${fontMain}" font-size="12" fill="#E5E7EB">${escapeXml(card.archetype_zh)}</text>`,
    `<g>`,
    ringPolys,
    spokes,
    `<polygon points="${dataPoly}" fill="#2563EB" fill-opacity="0.14" stroke="#2563EB" stroke-width="3" stroke-linejoin="round"/>`,
    vertexDots,
    axisLabels,
    `</g>`,
    `<rect x="32" y="${height - 156}" width="${width - 64}" height="124" rx="20" fill="#F9F9F9" stroke="#E5E7EB" stroke-width="1"/>`,
    axes.map((a, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const bx = 56 + col * ((width - 112) / 3);
      const by = height - 126 + row * 46;
      return `<text x="${bx.toFixed(1)}" y="${by.toFixed(1)}" font-family="${fontMain}" font-size="13" fill="#646669">${escapeXml(a.label_zh)}</text>` +
             `<text x="${bx.toFixed(1)}" y="${(by + 20).toFixed(1)}" font-family="${fontMono}" font-size="16" font-weight="700" fill="#202123">${a.has_data ? escapeXml(a.score.toFixed(1)) : "N/A"}</text>`;
    }).join(""),
    `<line x1="56" y1="${height - 46}" x2="${width - 56}" y2="${height - 46}" stroke="#E5E7EB" stroke-width="1"/>`,
    `<text x="56" y="${height - 22}" font-family="${fontMono}" font-size="12" fill="#646669">${escapeXml(deepLink)}</text>`,
    `<text x="${width - 56}" y="${height - 22}" text-anchor="end" font-family="${fontMono}" font-size="12" fill="#646669">$0 CPU · DE-WHALED</text>`,
    `</svg>`
  ].join("");
}
