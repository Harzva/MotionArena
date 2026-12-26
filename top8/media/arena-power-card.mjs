#!/usr/bin/env node
/**
 * MotionArena Top-8 Slice S4 — De-Whaled 6-Axis ARENA POWER Card Calculator
 *
 * Strictly zero external npm dependencies (pure Node.js ESM).
 * Enforces the DE-WHALING invariant: ZERO total-cost, ZERO total-token,
 * ZERO pay-to-win, and ZERO API-spend-volume axes or headline badges.
 *
 * CLI usage:
 *   node top8/media/arena-power-card.mjs --emit-data
 *   node top8/media/arena-power-card.mjs --json
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, "..", "..");
const DEFAULT_LEADERBOARD_PATH = path.join(DEFAULT_REPO_ROOT, "benchmark", "leaderboard.json");
const DEFAULT_MEDIA_DATA_PATH = path.join(__dirname, "media_data.js");

const FORBIDDEN_AXIS_PATTERNS = [
  /total[_ -]?cost/i,
  /total[_ -]?spend/i,
  /total[_ -]?token/i,
  /spend[_ -]?volume/i,
  /budget[_ -]?volume/i,
  /api[_ -]?spend/i,
  /pay[_ -]?to[_ -]?win/i,
  /whale/i,
  /estimated[_ -]?cost[_ -]?usd$/i,
  /总花费/,
  /总费用/,
  /总消耗/,
  /总\s*token/i,
  /氪金/,
  /烧钱/,
  /充值/
];

const MODEL_ALIAS_MAP = new Map([
  ["千问max", "Qwen4-Max"],
  ["千问-max", "Qwen4-Max"],
  ["qwen4-max", "Qwen4-Max"],
  ["qwen-4-max", "Qwen4-Max"],
  ["qwen4max", "Qwen4-Max"],
  ["千问35b", "Qwen4-35B"],
  ["千问-35b", "Qwen4-35B"],
  ["qwen4-35b", "Qwen4-35B"],
  ["qwen4-35b-a3b", "Qwen4-35B"],
  ["ds快版", "DeepSeek-V4.1-Flash"],
  ["ds-flash", "DeepSeek-V4.1-Flash"],
  ["ds-v4.1-flash", "DeepSeek-V4.1-Flash"],
  ["deepseek-v4.1-flash", "DeepSeek-V4.1-Flash"],
  ["deepseek-v4-1-flash", "DeepSeek-V4.1-Flash"],
  ["deepseek-flash", "DeepSeek-Flash"],
  ["dspro", "DeepSeek-V4-Pro"],
  ["deepseek-v4-pro", "DeepSeek-V4-Pro"],
  ["deepseek-v3.2", "DeepSeek-V3.2"],
  ["gpt-6.3-astra", "GPT-6.3"],
  ["gpt6.3", "GPT-6.3"],
  ["gpt-6.3", "GPT-6.3"],
  ["claude-opus-5.5", "Claude Opus 5.5"],
  ["claude opus 5.5", "Claude Opus 5.5"],
  ["claude-4.6-sonnet", "Claude 4.6 Sonnet"],
  ["claude 4.6 sonnet", "Claude 4.6 Sonnet"],
  ["glm-5.4", "GLM-5.4"],
  ["glm5.4", "GLM-5.4"],
  ["智谱5.4", "GLM-5.4"],
  ["gemini-4-neon", "Gemini-4-Neon"],
  ["gemini-4-hydrogen", "Gemini-4-Hydrogen"],
  ["gemini-4-carbon", "Gemini-4-Carbon"],
  ["kimi-k3.1-pro", "Kimi-K3.1-Pro"],
  ["qwen3.7-plus", "Qwen3.7-Plus"],
  ["qwen3.8-max", "Qwen3.8-Max"],
  ["meta-muse-ember-1.1", "Meta-Muse-Ember-1.1"],
  ["mimo-v2.6-flash", "MiMo-v2.6-Flash"],
  ["doubao-pro", "Doubao-Pro"],
  ["step-5", "Step-5"],
  ["solar-pro-4", "Solar-Pro-4"],
  ["human", "Human"],
  ["人类", "Human"]
]);

export const POWER_AXES = Object.freeze([
  Object.freeze({
    key: "elo_skill",
    label_zh: "综合 Elo",
    label_en: "Composite Elo",
    weight: 0.24,
    unit_hint: "pct",
    description_zh: "融合保守评分 (μ - 3σ) 与实测 Elo 百分位，避免小样本虚高。"
  }),
  Object.freeze({
    key: "win_efficiency",
    label_zh: "单胜性价比",
    label_en: "Per-Win Efficiency",
    weight: 0.18,
    unit_hint: "pct",
    description_zh: "以单场单位成本归一化对数缩放计算胜率回报比，不含任何累积开销。"
  }),
  Object.freeze({
    key: "peak_latency",
    label_zh: "极限反应延迟",
    label_en: "Peak Reaction Latency",
    weight: 0.14,
    unit_hint: "pct",
    description_zh: "基于平均步时 (ms) 的反向百分位，响应越快得分越高；缺测显式标注。"
  }),
  Object.freeze({
    key: "comeback_rate",
    label_zh: "逆风翻盘率",
    label_en: "Underdog Comeback Rate",
    weight: 0.14,
    unit_hint: "pct",
    description_zh: "面对平均 Elo 高于自身的对手时的胜率百分位；无逆风样本显式标注。"
  }),
  Object.freeze({
    key: "giant_slayer",
    label_zh: "屠龙指数",
    label_en: "Giant Slayer Index",
    weight: 0.16,
    unit_hint: "pct",
    description_zh: "按单场平均 Elo 差加权统计真实以弱胜强爆冷表现，与出场次数解耦。"
  }),
  Object.freeze({
    key: "rule_compliance",
    label_zh: "规则合规 / 克星值",
    label_en: "Rule Compliance",
    weight: 0.14,
    unit_hint: "pct",
    description_zh: "综合零违规率、干净完赛率与对手覆盖多样性，评估稳定对抗纪律。"
  })
]);

function normalizeName(raw) {
  if (raw == null) return "";
  const str = String(raw).trim();
  if (!str) return "";
  const mapped = MODEL_ALIAS_MAP.get(str.toLowerCase());
  return mapped || str;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

/**
 * Mid-rank percentile in [0, 100].
 * Higher value => higher percentile unless invert === true.
 */
function computePercentiles(entries, { invert = false } = {}) {
  const valid = entries.filter((e) => Number.isFinite(e.value));
  const result = new Map();
  if (valid.length === 0) return result;
  if (valid.length === 1) {
    result.set(valid[0].id, 50.0);
    return result;
  }
  const vals = valid.map((e) => (invert ? -e.value : e.value));
  const n = valid.length;
  for (let i = 0; i < n; i++) {
    let less = 0;
    let equal = 0;
    const v = vals[i];
    for (let j = 0; j < n; j++) {
      if (vals[j] < v) less++;
      else if (Math.abs(vals[j] - v) <= 1e-12) equal++;
    }
    const pct = ((less + 0.5 * (equal - 1)) / (n - 1)) * 100;
    result.set(valid[i].id, round1(clamp(pct, 0, 100)));
  }
  return result;
}

function loadLeaderboard(leaderboardPathOrObj) {
  if (leaderboardPathOrObj && typeof leaderboardPathOrObj === "object") {
    return leaderboardPathOrObj;
  }
  const resolved = leaderboardPathOrObj
    ? path.resolve(String(leaderboardPathOrObj))
    : DEFAULT_LEADERBOARD_PATH;
  const raw = fs.readFileSync(resolved, "utf8");
  return JSON.parse(raw);
}

export function assertDewhaledAxes(result) {
  if (!result || typeof result !== "object") {
    throw new Error("DEWHALE_CHECK_FAILED: result must be an object");
  }
  const axisDefs = Array.isArray(result.axis_defs) ? result.axis_defs : [];
  if (axisDefs.length !== 6) {
    throw new Error(`DEWHALE_CHECK_FAILED: expected exactly 6 axes, got ${axisDefs.length}`);
  }
  const checkText = (label, text) => {
    const str = String(text || "");
    for (const pat of FORBIDDEN_AXIS_PATTERNS) {
      if (pat.test(str)) {
        throw new Error(`DEWHALE_CHECK_FAILED: forbidden pattern ${pat} matched ${label}="${str}"`);
      }
    }
  };
  for (const ax of axisDefs) {
    checkText("axis.key", ax.key);
    checkText("axis.label_zh", ax.label_zh);
    checkText("axis.label_en", ax.label_en);
  }
  const cards = Array.isArray(result.cards) ? result.cards : [];
  for (const card of cards) {
    const keys = Object.keys(card.axes || {});
    if (keys.length !== 6) {
      throw new Error(`DEWHALE_CHECK_FAILED: card ${card.model_id} expected 6 axes, got ${keys.length}`);
    }
    for (const k of keys) {
      const a = card.axes[k];
      checkText(`card.${card.model_id}.axis.key`, a.key || k);
      checkText(`card.${card.model_id}.axis.label_zh`, a.label_zh);
      checkText(`card.${card.model_id}.axis.label_en`, a.label_en);
      if (a.has_data && (!Number.isFinite(a.score) || a.score < 0 || a.score > 100)) {
        throw new Error(`DEWHALE_CHECK_FAILED: card ${card.model_id} axis ${k} score out of [0,100]: ${a.score}`);
      }
    }
    for (const forbiddenField of ["total_estimated_cost_usd", "total_spend", "total_spend_usd", "total_tokens", "whale_badge"]) {
      if (Object.prototype.hasOwnProperty.call(card, forbiddenField)) {
        throw new Error(`DEWHALE_CHECK_FAILED: card ${card.model_id} exposes forbidden field ${forbiddenField}`);
      }
    }
  }
  return true;
}

function classifyArchetypeZh(axes) {
  const available = Object.values(axes).filter((a) => a.has_data && Number.isFinite(a.score));
  if (available.length === 0) return "待测新锐";
  const s = (k) => (axes[k] && axes[k].has_data ? axes[k].score : -1);
  const topAxis = available.slice().sort((a, b) => b.score - a.score)[0];

  if (s("elo_skill") >= 80 && s("win_efficiency") >= 65) return "六边形领跑";
  if (s("elo_skill") >= 80 && s("rule_compliance") >= 70) return "稳健王牌";
  if (s("giant_slayer") >= 75 && s("comeback_rate") >= 65) return "逆风屠龙手";
  if (s("win_efficiency") >= 80 && s("peak_latency") >= 65) return "极速精算师";
  if (s("win_efficiency") >= 80) return "高能效刺客";
  if (s("peak_latency") >= 80) return "闪电快枪手";
  if (s("rule_compliance") >= 85) return "铁律守护者";
  if (s("giant_slayer") >= 75) return "爆冷猎手";
  if (s("comeback_rate") >= 75) return "绝地翻盘王";
  switch (topAxis.key) {
    case "elo_skill": return "实力先锋";
    case "win_efficiency": return "精算能手";
    case "peak_latency": return "极速响应";
    case "comeback_rate": return "韧性斗士";
    case "giant_slayer": return "黑马挑战者";
    case "rule_compliance": return "合规标杆";
    default: return "均衡选手";
  }
}

function formatMs(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "暂无延迟遥测";
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s/步`;
  return `${Math.round(ms)} ms/步`;
}

function formatWinCostRatio(winRate, costPerMatch, wins) {
  if (!Number.isFinite(costPerMatch) || costPerMatch <= 0) return "暂无单位成本";
  if (!wins || winRate <= 0) return `0 胜 · $${costPerMatch.toFixed(4)}/局`;
  const ratio = winRate / Math.log1p(costPerMatch * 100);
  return `${ratio.toFixed(2)} 效 · $${costPerMatch.toFixed(4)}/局`;
}

export function computeArenaPowerCards(leaderboardPathOrObj = DEFAULT_LEADERBOARD_PATH) {
  const data = loadLeaderboard(leaderboardPathOrObj);
  const rows = Array.isArray(data.leaderboard) ? data.leaderboard : [];
  const matches = Array.isArray(data.matches) ? data.matches : [];

  const canonicalRows = rows.map((row) => {
    const modelId = normalizeName(row.model_id || row.display_name);
    const displayName = normalizeName(row.display_name || row.model_id);
    return { ...row, model_id: modelId, display_name: displayName };
  });

  const eloByModel = new Map();
  for (const r of canonicalRows) {
    eloByModel.set(r.model_id, Number.isFinite(r.elo) ? r.elo : 1500);
  }

  const topTierIds = new Set(
    canonicalRows
      .slice()
      .sort((a, b) => (b.conservative_rating ?? -999) - (a.conservative_rating ?? -999))
      .slice(0, 5)
      .map((r) => r.model_id)
  );

  // Per-model match telemetry derived strictly from cross-model matches
  const matchStats = new Map();
  for (const r of canonicalRows) {
    matchStats.set(r.model_id, {
      cross_matches: 0,
      clean_matches: 0,
      underdog_matches: 0,
      underdog_wins: 0,
      eligible_upset_matches: 0,
      upset_matches: 0,
      upset_pair_count: 0,
      upset_gap_sum: 0,
      opponents: new Set(),
      top_tier_wins: 0,
      top_tier_losses: 0,
      notable_upsets: [],
      recent_matches: []
    });
  }

  const crossMatches = matches
    .filter((m) => m && m.track === "cross-model")
    .slice()
    .sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")));

  for (const match of crossMatches) {
    const participants = Array.isArray(match.participants) ? match.participants : [];
    if (participants.length < 2) continue;
    const normParticipants = participants.map((p) => ({
      ...p,
      model_id: normalizeName(p.model_id || p.display_name),
      display_name: normalizeName(p.display_name || p.model_id)
    }));

    for (const p of normParticipants) {
      const s = matchStats.get(p.model_id);
      if (!s) continue;
      s.cross_matches++;
      if ((p.violations || 0) === 0) s.clean_matches++;

      const myElo = eloByModel.get(p.model_id) ?? 1500;
      const opps = normParticipants.filter((o) => o.model_id !== p.model_id);
      for (const o of opps) s.opponents.add(o.model_id);

      const won = Boolean(p.won) || Number(p.rank) === 1;
      const oppElos = opps.map((o) => eloByModel.get(o.model_id) ?? 1500);
      const avgOppElo = oppElos.length
        ? oppElos.reduce((acc, v) => acc + v, 0) / oppElos.length
        : myElo;

      const strongerOpps = opps.filter((o) => (eloByModel.get(o.model_id) ?? 1500) > myElo);
      if (avgOppElo > myElo) {
        s.underdog_matches++;
        if (won) s.underdog_wins++;
      }

      if (strongerOpps.length > 0) {
        s.eligible_upset_matches++;
        const beatenStronger = strongerOpps.filter((o) => {
          const oppRank = Number(o.rank || 99);
          const myRank = Number(p.rank || 1);
          return won && (oppRank > myRank || !o.won);
        });
        if (beatenStronger.length > 0) {
          s.upset_matches++;
          let bestVictim = beatenStronger[0];
          let bestGap = (eloByModel.get(bestVictim.model_id) ?? 1500) - myElo;
          for (const v of beatenStronger) {
            const gap = (eloByModel.get(v.model_id) ?? 1500) - myElo;
            s.upset_pair_count++;
            s.upset_gap_sum += gap;
            if (gap > bestGap) {
              bestGap = gap;
              bestVictim = v;
            }
          }
          s.notable_upsets.push({
            match_id: match.match_id,
            game_id: match.game_id,
            game_name_zh: match.game_name_zh || match.game_id,
            opponent: bestVictim.model_id,
            elo_gap: round1(bestGap),
            timestamp: match.timestamp || null,
            headline_zh: match.headline_zh || `${p.model_id} 击败更高 Elo 对手 ${bestVictim.model_id}`
          });
        }
      }

      const facedTopTier = opps.some((o) => topTierIds.has(o.model_id));
      if (facedTopTier) {
        if (won) s.top_tier_wins++;
        else s.top_tier_losses++;
      }

      if (s.recent_matches.length < 5) {
        s.recent_matches.push({
          match_id: match.match_id,
          game_id: match.game_id,
          game_name_zh: match.game_name_zh || match.game_id,
          won,
          rank: Number(p.rank || 0),
          violations: Number(p.violations || 0),
          latency_ms: Number.isFinite(p.latency_ms) && p.latency_ms > 0 ? round1(p.latency_ms) : null,
          timestamp: match.timestamp || null
        });
      }
    }
  }

  let maxUniqueOpponents = 1;
  for (const s of matchStats.values()) {
    if (s.opponents.size > maxUniqueOpponents) maxUniqueOpponents = s.opponents.size;
  }

  // Raw axis inputs per model (strictly de-whaled, volume-neutral ratios)
  const crPct = computePercentiles(
    canonicalRows.map((r) => ({ id: r.model_id, value: Number(r.conservative_rating ?? 0) }))
  );
  const rawEloPct = computePercentiles(
    canonicalRows.map((r) => ({ id: r.model_id, value: Number(r.elo ?? 1500) }))
  );
  const eloCompositeRaw = canonicalRows.map((r) => ({
    id: r.model_id,
    value: 0.65 * (crPct.get(r.model_id) ?? 50) + 0.35 * (rawEloPct.get(r.model_id) ?? 50)
  }));
  const eloPct = computePercentiles(eloCompositeRaw);

  const winEffRaw = canonicalRows.map((r) => {
    const costPerMatch = Number(r.estimated_cost_usd_per_match ?? 0);
    const hasCost = Number.isFinite(costPerMatch) && costPerMatch > 0 && r.has_token_telemetry !== false;
    if (!hasCost) return { id: r.model_id, value: NaN, costPerMatch: null };
    const winRate = clamp(Number(r.win_rate ?? 0), 0, 1);
    const wins = Number(r.wins ?? 0);
    const ratio = wins > 0 && winRate > 0 ? winRate / Math.log1p(costPerMatch * 100) : 0;
    return { id: r.model_id, value: ratio, costPerMatch };
  });
  const winEffPct = computePercentiles(winEffRaw);

  const latencyPct = computePercentiles(
    canonicalRows.map((r) => {
      const lat = Number(r.avg_latency_ms ?? 0);
      return { id: r.model_id, value: Number.isFinite(lat) && lat > 0 ? lat : NaN };
    }),
    { invert: true }
  );

  const comebackRaw = canonicalRows.map((r) => {
    const s = matchStats.get(r.model_id);
    if (!s || s.underdog_matches <= 0) return { id: r.model_id, value: NaN };
    return { id: r.model_id, value: s.underdog_wins / s.underdog_matches };
  });
  const comebackPct = computePercentiles(comebackRaw);

  const giantSlayerRaw = canonicalRows.map((r) => {
    const s = matchStats.get(r.model_id);
    if (!s || s.eligible_upset_matches <= 0) return { id: r.model_id, value: NaN };
    // Volume-neutral: mean Elo-gap earned per eligible stronger-opponent match
    return { id: r.model_id, value: s.upset_gap_sum / s.eligible_upset_matches };
  });
  const giantSlayerPct = computePercentiles(giantSlayerRaw);

  const complianceRaw = canonicalRows.map((r) => {
    const s = matchStats.get(r.model_id);
    const cleanRate = 1 - clamp(Number(r.violation_rate ?? 0), 0, 1);
    const cleanMatchRate = s && s.cross_matches > 0 ? s.clean_matches / s.cross_matches : cleanRate;
    const diversity = s ? s.opponents.size / maxUniqueOpponents : 0;
    return {
      id: r.model_id,
      value: 0.65 * cleanRate + 0.15 * cleanMatchRate + 0.2 * diversity
    };
  });
  const compliancePct = computePercentiles(complianceRaw);

  const makeAxis = (def, scoreVal, rawDisplay, hasData, basisZh) => {
    const val = hasData && Number.isFinite(scoreVal) ? scoreVal : null;
    return {
      key: def.key,
      label_zh: def.label_zh,
      label_en: def.label_en,
      score: val,
      percentile: val,
      raw_display: rawDisplay,
      has_data: hasData && val !== null,
      basis_zh: basisZh
    };
  };

  const gameNameMap = new Map(
    (Array.isArray(data.games) ? data.games : []).map((g) => [g.id, g.name_zh || g.name_en || g.id])
  );

  const cards = canonicalRows.map((r) => {
    const s = matchStats.get(r.model_id);
    const costPerMatch = Number(r.estimated_cost_usd_per_match ?? 0);
    const hasWinEff = Number.isFinite(costPerMatch) && costPerMatch > 0 && r.has_token_telemetry !== false;
    const hasLatency = Number.isFinite(r.avg_latency_ms) && r.avg_latency_ms > 0;
    const hasComeback = Boolean(s && s.underdog_matches > 0);
    const hasGiant = Boolean(s && s.eligible_upset_matches > 0);

    const axes = {
      elo_skill: makeAxis(
        POWER_AXES[0],
        eloPct.get(r.model_id) ?? 50,
        `${round1(Number(r.elo ?? 1500))} Elo · CR ${Number(r.conservative_rating ?? 0).toFixed(2)}`,
        true,
        `基于 leaderboard 保守评分 (${Number(r.conservative_rating ?? 0).toFixed(2)}) 65% + Elo (${round1(Number(r.elo ?? 1500))}) 35% 百分位。`
      ),
      win_efficiency: makeAxis(
        POWER_AXES[1],
        hasWinEff ? (winEffPct.get(r.model_id) ?? 0) : null,
        formatWinCostRatio(Number(r.win_rate ?? 0), hasWinEff ? costPerMatch : null, Number(r.wins ?? 0)),
        hasWinEff,
        hasWinEff
          ? "胜率 ÷ ln(1 + 单场成本×100) 的单位效价比百分位，不计累积开销。"
          : "缺少单场成本遥测，已显式标注为暂无数据。"
      ),
      peak_latency: makeAxis(
        POWER_AXES[2],
        hasLatency ? (latencyPct.get(r.model_id) ?? 0) : null,
        formatMs(Number(r.avg_latency_ms ?? 0)),
        hasLatency,
        hasLatency
          ? `平均单步耗时 ${Math.round(Number(r.avg_latency_ms))} ms 的反向百分位（越快越高）。`
          : "暂无延迟遥测数据，已显式标注。"
      ),
      comeback_rate: makeAxis(
        POWER_AXES[3],
        hasComeback ? (comebackPct.get(r.model_id) ?? 0) : null,
        hasComeback
          ? `${s.underdog_wins}/${s.underdog_matches} (${((s.underdog_wins / s.underdog_matches) * 100).toFixed(1)}%)`
          : "暂无逆风场次",
        hasComeback,
        hasComeback
          ? `在对手平均 Elo 高于自身的 ${s.underdog_matches} 场跨模型对局中赢下 ${s.underdog_wins} 场。`
          : "当前无对手平均 Elo 高于自身的场次（榜首常见）。"
      ),
      giant_slayer: makeAxis(
        POWER_AXES[4],
        hasGiant ? (giantSlayerPct.get(r.model_id) ?? 0) : null,
        hasGiant
          ? `${s.upset_pair_count} 次爆冷 · 场均 +${(s.upset_gap_sum / s.eligible_upset_matches).toFixed(1)} Elo`
          : "暂无更高 Elo 对手",
        hasGiant,
        hasGiant
          ? `在 ${s.eligible_upset_matches} 场面对更高 Elo 对手的对局中累计 ${s.upset_pair_count} 次以弱胜强，按场均分差归一化。`
          : "未遭遇严格高于自身 Elo 的对手，显式标注暂无数据。"
      ),
      rule_compliance: makeAxis(
        POWER_AXES[5],
        compliancePct.get(r.model_id) ?? 0,
        `${((1 - clamp(Number(r.violation_rate ?? 0), 0, 1)) * 100).toFixed(1)}% 合规 · ${s ? s.opponents.size : 0} 对手`,
        true,
        `合规率 ${((1 - clamp(Number(r.violation_rate ?? 0), 0, 1)) * 100).toFixed(1)}% (65%) + 干净完赛率 (15%) + 对手覆盖多样性 ${s ? s.opponents.size : 0}/${maxUniqueOpponents} (20%)。`
      )
    };

    let weightedSum = 0;
    let weightTotal = 0;
    let axesWithData = 0;
    for (const def of POWER_AXES) {
      const ax = axes[def.key];
      if (ax.has_data && Number.isFinite(ax.score)) {
        weightedSum += ax.score * def.weight;
        weightTotal += def.weight;
        axesWithData++;
      }
    }
    const powerScore = weightTotal > 0 ? round1(clamp(weightedSum / weightTotal, 0, 100)) : 0;

    const topGames = Object.entries(r.game_scores || {})
      .filter(([, g]) => g && g.has_data && g.match_count > 0)
      .sort((a, b) => (b[1].score ?? 0) - (a[1].score ?? 0))
      .slice(0, 4)
      .map(([gameId, g]) => ({
        game_id: gameId,
        game_name_zh: gameNameMap.get(gameId) || gameId,
        score: round1(Number(g.score ?? 0)),
        match_count: Number(g.match_count ?? 0),
        wins: Number(g.wins ?? 0)
      }));

    const notableUpsets = s
      ? s.notable_upsets.slice().sort((a, b) => b.elo_gap - a.elo_gap).slice(0, 4)
      : [];

    const cleanMatchPct = s && s.cross_matches > 0
      ? round1((s.clean_matches / s.cross_matches) * 100)
      : round1((1 - clamp(Number(r.violation_rate ?? 0), 0, 1)) * 100);

    return {
      model_id: r.model_id,
      display_name: r.display_name,
      provider: String(r.provider || "Unknown"),
      benchmark_rank: Number(r.rank || 0),
      rank: 0,
      elo: round1(Number(r.elo ?? 1500)),
      conservative_rating: Math.round(Number(r.conservative_rating ?? 0) * 1000) / 1000,
      win_rate: Math.round(clamp(Number(r.win_rate ?? 0), 0, 1) * 10000) / 10000,
      matches_played: Number(r.matches_played ?? 0),
      wins: Number(r.wins ?? 0),
      violation_rate: Math.round(clamp(Number(r.violation_rate ?? 0), 0, 1) * 10000) / 10000,
      avg_latency_ms: hasLatency ? round1(Number(r.avg_latency_ms)) : null,
      pareto_optimal: Boolean(r.pareto_optimal),
      dimensions_covered: Number(r.dimensions_covered ?? 0),
      axes_with_data: axesWithData,
      power_score: powerScore,
      archetype_zh: classifyArchetypeZh(axes),
      axes,
      drilldown: {
        notable_upsets: notableUpsets,
        top_games: topGames,
        recent_matches: s ? s.recent_matches : [],
        clean_match_pct: cleanMatchPct,
        vs_top_tier_record: s
          ? {
              wins: s.top_tier_wins,
              losses: s.top_tier_losses,
              total: s.top_tier_wins + s.top_tier_losses,
              display: `${s.top_tier_wins}胜-${s.top_tier_losses}负`
            }
          : { wins: 0, losses: 0, total: 0, display: "0胜-0负" }
      }
    };
  });

  cards.sort((a, b) => {
    if (b.power_score !== a.power_score) return b.power_score - a.power_score;
    if (b.conservative_rating !== a.conservative_rating) return b.conservative_rating - a.conservative_rating;
    return a.model_id.localeCompare(b.model_id);
  });
  cards.forEach((c, idx) => {
    c.rank = idx + 1;
  });

  const result = {
    schema: "motionarena.arena_power.v1",
    generated_at: new Date().toISOString(),
    source_suite_id: data.suite_id || "motionarena-bench-v1.0",
    source_generated_at: data.generated_at || null,
    dewhaled_verified: true,
    forbidden_axis_check: {
      has_total_cost_axis: false,
      has_total_token_axis: false,
      has_spend_volume_axis: false
    },
    axis_defs: POWER_AXES.map((a) => ({ ...a })),
    cards
  };

  assertDewhaledAxes(result);
  return result;
}

export async function emitMediaDataBundle(opts = {}) {
  const repoRoot = opts.repoRoot ? path.resolve(opts.repoRoot) : DEFAULT_REPO_ROOT;
  const leaderboardPath = opts.leaderboardPath
    ? path.resolve(opts.leaderboardPath)
    : path.join(repoRoot, "benchmark", "leaderboard.json");
  const outPath = opts.outPath ? path.resolve(opts.outPath) : DEFAULT_MEDIA_DATA_PATH;

  const highlightModUrl = pathToFileURL(path.join(__dirname, "highlight-detector.mjs")).href;
  const offlineModUrl = pathToFileURL(path.join(__dirname, "offline-worker-30fps.mjs")).href;
  const highlightMod = await import(highlightModUrl);
  const offlineMod = await import(offlineModUrl);

  const power = computeArenaPowerCards(leaderboardPath);
  const rawReplays = highlightMod.buildCuratedReplaysFromTraces(repoRoot);
  const replays = rawReplays.map((r) => {
    const clean = highlightMod.sanitizeReplayForWire(r);
    const size = Buffer.byteLength(JSON.stringify(clean), "utf8");
    if (size >= 50 * 1024) {
      throw new Error(`MEDIA_DATA_ERROR: replay ${clean.match_id} exceeds 50KB (${size} bytes)`);
    }
    return clean;
  });

  const highlightsByMatch = {};
  const queueInputs = [];
  for (const replay of replays) {
    const hl = highlightMod.detectHighlights(replay, { strict: true });
    highlightsByMatch[replay.match_id] = hl;
    queueInputs.push({ replay, highlights: hl });
  }

  const offlineQueue = offlineMod.buildDailyTop20Queue(queueInputs, {
    daily_cap: offlineMod.OFFLINE_CONFIG.daily_cap
  });

  const payload = {
    schema: "motionarena.media_data.v1",
    generated_at: new Date().toISOString(),
    source: {
      suite_id: power.source_suite_id,
      leaderboard_generated_at: power.source_generated_at,
      dewhaled_verified: power.dewhaled_verified,
      replay_count: replays.length,
      card_count: power.cards.length,
      offline_queue_count: offlineQueue.queued_count
    },
    forbidden_axis_check: power.forbidden_axis_check,
    axis_defs: power.axis_defs,
    cards: power.cards,
    replays,
    highlights_by_match: highlightsByMatch,
    offline_queue: offlineQueue
  };

  const payloadJson = JSON.stringify(payload);
  for (const legacy of ["DS快版", "千问Max", "千问35B"]) {
    if (payloadJson.includes(legacy)) {
      throw new Error(`MEDIA_DATA_ERROR: forbidden legacy nickname found in payload: ${legacy}`);
    }
  }

  const banner = [
    "/* AUTO-GENERATED by top8/media/arena-power-card.mjs --emit-data */",
    "/* Browser-safe vanilla script (file:// & http:// compatible, zero ESM exports). */",
    `(function () {`,
    `  "use strict";`,
    `  window.MotionArenaTop8MediaData = ${payloadJson};`,
    `})();`,
    ""
  ].join("\n");

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, banner, "utf8");
  return { outPath, bytes: Buffer.byteLength(banner, "utf8"), payload };
}

async function runCli() {
  const args = process.argv.slice(2);
  if (args.includes("--emit-data")) {
    const outIdx = args.indexOf("--out");
    const outPath = outIdx >= 0 && args[outIdx + 1] ? args[outIdx + 1] : DEFAULT_MEDIA_DATA_PATH;
    const res = await emitMediaDataBundle({ outPath });
    process.stdout.write(
      JSON.stringify(
        {
          ok: true,
          out_path: res.outPath,
          bytes: res.bytes,
          cards: res.payload.cards.length,
          replays: res.payload.replays.length,
          queued_jobs: res.payload.offline_queue.queued_count,
          dewhaled_verified: res.payload.source.dewhaled_verified
        },
        null,
        2
      ) + "\n"
    );
    return;
  }

  const cardResult = computeArenaPowerCards(DEFAULT_LEADERBOARD_PATH);
  process.stdout.write(JSON.stringify(cardResult, null, 2) + "\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runCli().catch((err) => {
    process.stderr.write(`${err?.stack || err}\n`);
    process.exit(1);
  });
}
