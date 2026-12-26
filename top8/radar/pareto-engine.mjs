import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const STANDARD_TIERS = Object.freeze([
  "fast_low",
  "balanced_high",
  "max_persistent",
]);

export const TIER_META = Object.freeze({
  fast_low: Object.freeze({
    id: "fast_low",
    label: "Fast/Low",
    label_zh: "极速 / 低思考",
    short_label: "Fast/Low",
    elo_delta: -68,
    cost_mult: 0.42,
    latency_mult: 0.48,
    description_zh:
      "压缩思考预算与输出长度以降低单步成本和时延，适合实时微操场景（单基线投影估算）。",
  }),
  balanced_high: Object.freeze({
    id: "balanced_high",
    label: "Balanced/High",
    label_zh: "均衡 / 高思考",
    short_label: "Balanced/High",
    elo_delta: 0,
    cost_mult: 1.0,
    latency_mult: 1.0,
    description_zh:
      "默认均衡基线档位，直接映射 leaderboard.json 实测 Elo、单局估算成本与平均时延。",
  }),
  max_persistent: Object.freeze({
    id: "max_persistent",
    label: "Max/Persistent",
    label_zh: "旗舰 / 持久",
    short_label: "Max/Persistent",
    elo_delta: 54,
    cost_mult: 2.35,
    latency_mult: 1.85,
    description_zh:
      "拉满推理预算与长程记忆持久化策略，追求高强度博弈上限（单基线投影估算）。",
  }),
});

export const PARETO_VIEWS = Object.freeze(["cost", "time", "cost_x_time2"]);

export const DEFAULT_FEATURED_MODELS = Object.freeze([
  "GPT-6.3",
  "Claude Opus 5.5",
  "Qwen4-Max",
  "Qwen4-35B",
  "DeepSeek-V4.1-Flash",
  "DeepSeek-V4-Pro",
  "GLM-5.4",
  "Gemini-4-Hydrogen",
]);

const VIEW_TO_X_KEY = Object.freeze({
  cost: "cost_usd",
  time: "latency_ms",
  cost_x_time2: "cost_x_time2",
});

const X_KEY_TO_VIEW = Object.freeze({
  cost_usd: "cost",
  latency_ms: "time",
  cost_x_time2: "cost_x_time2",
});

const DEFAULT_LEADERBOARD_PATH =
  "./benchmark/leaderboard.json";
const DEFAULT_BUNDLE_PATH =
  "./top8/radar/radar_data.js";
const SIGMA_TO_RD_SCALE = 350 / 8.333333;

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function roundMetric(value, decimals = 6) {
  if (!isFiniteNumber(value)) return null;
  if (value === 0) return 0;
  const abs = Math.abs(value);
  if (abs < Math.pow(10, -Math.max(decimals - 2, 2))) {
    return Number(value.toPrecision(6));
  }
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function getPointId(point, fallbackIndex = 0) {
  if (point && typeof point.point_id === "string" && point.point_id) {
    return point.point_id;
  }
  if (point && typeof point.model_id === "string" && point.model_id) {
    if (typeof point.tier === "string" && point.tier) {
      return `${point.model_id}::${point.tier}`;
    }
    return point.model_id;
  }
  return `point_${fallbackIndex}`;
}

/**
 * Computes Cost * Time^2 where Time is converted from milliseconds to seconds.
 * Returns null if either input is null, undefined, non-finite, or <= 0.
 */
export function computeCostTime2(costUsd, latencyMs) {
  if (!isFiniteNumber(costUsd) || !isFiniteNumber(latencyMs)) {
    return null;
  }
  if (costUsd <= 0 || latencyMs <= 0) {
    return null;
  }
  const seconds = latencyMs / 1000;
  const product = costUsd * seconds * seconds;
  return isFiniteNumber(product) && product > 0 ? product : null;
}

/**
 * Computes the strict non-dominated Pareto frontier minimizing xKey and maximizing yKey.
 * A dominates B iff A[xKey] <= B[xKey] && A[yKey] >= B[yKey] with at least one strict inequality.
 * Points with missing/null/NaN/non-positive xKey (when requirePositiveX=true) are excluded
 * from dominating valid points and marked frontier_status="missing_telemetry", pareto_optimal=false.
 */
export function computeParetoFrontier(
  points,
  xKey,
  yKey = "elo",
  { requirePositiveX = true, view = null } = {}
) {
  const safePoints = Array.isArray(points) ? points : [];
  const resolvedView = view || X_KEY_TO_VIEW[xKey] || xKey;
  const excludedMissingTelemetryIds = [];
  const validIndices = [];

  const cloned = safePoints.map((raw, idx) => {
    const pointId = getPointId(raw, idx);
    const xVal = raw ? raw[xKey] : undefined;
    const yVal = raw ? raw[yKey] : undefined;
    const hasValidX =
      isFiniteNumber(xVal) && (requirePositiveX ? xVal > 0 : true);
    const hasValidY = isFiniteNumber(yVal);

    if (hasValidX && hasValidY) {
      validIndices.push(idx);
      return {
        ...raw,
        point_id: pointId,
        pareto_optimal: false,
        frontier_status: "pending",
        dominated_by: [],
      };
    }

    excludedMissingTelemetryIds.push(pointId);
    const missingReasons = [];
    if (!isFiniteNumber(xVal)) {
      missingReasons.push(`${xKey}_missing`);
    } else if (requirePositiveX && xVal <= 0) {
      missingReasons.push(`${xKey}_non_positive`);
    }
    if (!hasValidY) {
      missingReasons.push(`${yKey}_missing`);
    }
    return {
      ...raw,
      point_id: pointId,
      pareto_optimal: false,
      frontier_status: "missing_telemetry",
      dominated_by: [],
      excluded_reason: missingReasons.join(","),
    };
  });

  const dominates = (a, b) =>
    a[xKey] <= b[xKey] &&
    a[yKey] >= b[yKey] &&
    (a[xKey] < b[xKey] || a[yKey] > b[yKey]);

  const frontierIndices = [];
  const allDominatorsByIdx = new Map();

  for (const idxB of validIndices) {
    const b = cloned[idxB];
    const dominators = [];
    for (const idxA of validIndices) {
      if (idxA === idxB) continue;
      if (dominates(cloned[idxA], b)) {
        dominators.push(idxA);
      }
    }
    allDominatorsByIdx.set(idxB, dominators);
    if (dominators.length === 0) {
      b.pareto_optimal = true;
      b.frontier_status = "frontier";
      frontierIndices.push(idxB);
    } else {
      b.pareto_optimal = false;
      b.frontier_status = "dominated";
    }
  }

  const frontierSet = new Set(frontierIndices);
  const frontierPoints = frontierIndices
    .map((idx) => cloned[idx])
    .sort((a, b) => {
      if (a[xKey] !== b[xKey]) return a[xKey] - b[xKey];
      if (a[yKey] !== b[yKey]) return b[yKey] - a[yKey];
      return a.point_id.localeCompare(b.point_id);
    });

  const dominatedByMap = {};
  for (const idxB of validIndices) {
    const b = cloned[idxB];
    if (b.pareto_optimal) continue;
    const rawDominators = allDominatorsByIdx.get(idxB) || [];
    const frontierDominators = rawDominators
      .filter((idxA) => frontierSet.has(idxA))
      .map((idxA) => cloned[idxA])
      .sort((a, bItem) => {
        if (bItem[yKey] !== a[yKey]) return bItem[yKey] - a[yKey];
        return a[xKey] - bItem[xKey];
      })
      .map((item) => item.point_id);

    b.dominated_by = frontierDominators;
    dominatedByMap[b.point_id] = frontierDominators;
  }

  const frontierIds = frontierPoints.map((p) => p.point_id);

  return {
    view: resolvedView,
    x_key: xKey,
    y_key: yKey,
    require_positive_x: Boolean(requirePositiveX),
    frontier_ids: frontierIds,
    frontier_points: frontierPoints,
    points: cloned,
    dominated_by: dominatedByMap,
    excluded_missing_telemetry_ids: excludedMissingTelemetryIds,
  };
}

function buildHonestyIndex(honestyReport) {
  const byId = new Map();
  const models = Array.isArray(honestyReport?.models) ? honestyReport.models : [];
  for (const item of models) {
    if (item && typeof item.model_id === "string") {
      byId.set(item.model_id, item);
    }
  }
  return byId;
}

function buildCrossHarnessIndex(rawLeaderboard) {
  const countByModel = new Map();
  for (const row of Array.isArray(rawLeaderboard?.cross_harness_leaderboard)
    ? rawLeaderboard.cross_harness_leaderboard
    : []) {
    const key = typeof row?.base_model === "string" ? row.base_model.trim() : "";
    if (!key) continue;
    countByModel.set(key, (countByModel.get(key) || 0) + 1);
  }

  const summaryByModel = new Map();
  for (const row of Array.isArray(rawLeaderboard?.cross_harness_by_model)
    ? rawLeaderboard.cross_harness_by_model
    : []) {
    const key = typeof row?.base_model === "string" ? row.base_model.trim() : "";
    if (!key) continue;
    summaryByModel.set(key, row);
  }

  return { countByModel, summaryByModel };
}

function fallbackHonestyForEntry(entry, thresholds) {
  const matchesPlayed = Number.isFinite(entry?.matches_played)
    ? entry.matches_played
    : 0;
  const rawRd = isFiniteNumber(entry?.rd)
    ? entry.rd
    : isFiniteNumber(entry?.glicko2_rd)
      ? entry.glicko2_rd
      : isFiniteNumber(entry?.sigma)
        ? Math.min(350, Math.max(30, entry.sigma * SIGMA_TO_RD_SCALE))
        : 350;
  const rdEstimate = roundMetric(rawRd, 1);
  const maxRd = thresholds?.MAX_RD ?? 65;
  const minMatches = thresholds?.MIN_MATCHES_CONFIRMED ?? 25;
  const unrankedMaxExclusive = thresholds?.UNRANKED_MAX_EXCLUSIVE ?? 10;
  const gatePassed = matchesPlayed >= minMatches && rdEstimate <= maxRd;

  let sampleBucket = "unranked";
  let sampleLabelZh = "未定级 <10";
  if (matchesPlayed >= minMatches) {
    sampleBucket = "sufficient";
    sampleLabelZh = gatePassed ? "已定级" : "样本充足 · RD未收敛";
  } else if (matchesPlayed >= unrankedMaxExclusive) {
    sampleBucket = "small_sample";
    sampleLabelZh = "小样本 10-29";
  }

  const honestyStatus = gatePassed
    ? "confirmed"
    : matchesPlayed < unrankedMaxExclusive
      ? "unranked"
      : "small_sample";

  return {
    matches_played: matchesPlayed,
    rd_estimate: rdEstimate,
    sample_bucket: sampleBucket,
    sample_label_zh: sampleLabelZh,
    gate_passed: gatePassed,
    honesty_status: honestyStatus,
    gray_badge: !gatePassed,
  };
}

/**
 * Expands every leaderboard model into 3 standardized reasoning/compute tiers:
 * fast_low (projected_tier), balanced_high (measured baseline), max_persistent (projected_tier).
 * Preserves exact official model names from rawLeaderboard.
 */
export function buildThreeTierPoints(honestyReport, rawLeaderboard) {
  const leaderboard = Array.isArray(rawLeaderboard?.leaderboard)
    ? rawLeaderboard.leaderboard
    : [];
  const honestyById = buildHonestyIndex(honestyReport);
  const thresholds = honestyReport?.thresholds || null;
  const { countByModel, summaryByModel } = buildCrossHarnessIndex(rawLeaderboard);

  const points = [];

  for (const entry of leaderboard) {
    if (!entry || typeof entry.model_id !== "string") continue;
    const modelId = entry.model_id;
    const displayName = entry.display_name || modelId;
    const provider = entry.provider || "Unknown";
    const baselineElo = isFiniteNumber(entry.elo) ? entry.elo : 1500;
    const rawCost = isFiniteNumber(entry.estimated_cost_usd)
      ? entry.estimated_cost_usd
      : isFiniteNumber(entry.estimated_cost_usd_per_match)
        ? entry.estimated_cost_usd_per_match
        : null;
    const rawLatency = isFiniteNumber(entry.avg_latency_ms)
      ? entry.avg_latency_ms
      : null;

    const honestyMeta =
      honestyById.get(modelId) || fallbackHonestyForEntry(entry, thresholds);
    const matchesPlayed = isFiniteNumber(honestyMeta.matches_played)
      ? honestyMeta.matches_played
      : isFiniteNumber(entry.matches_played)
        ? entry.matches_played
        : 0;
    const rdEstimate = isFiniteNumber(honestyMeta.rd_estimate)
      ? honestyMeta.rd_estimate
      : fallbackHonestyForEntry(entry, thresholds).rd_estimate;
    const gatePassed = Boolean(honestyMeta.gate_passed);
    const honestyStatus = honestyMeta.honesty_status || (gatePassed ? "confirmed" : "small_sample");
    const sampleBucket = honestyMeta.sample_bucket || (matchesPlayed < 10 ? "unranked" : matchesPlayed >= 25 ? "sufficient" : "small_sample");
    const sampleLabelZh = honestyMeta.sample_label_zh || (gatePassed ? "已定级" : matchesPlayed < 10 ? "未定级 <10" : "小样本 10-29");
    const grayBadge =
      typeof honestyMeta.gray_badge === "boolean"
        ? honestyMeta.gray_badge
        : !gatePassed;

    const crossHarnessEntry = summaryByModel.get(modelId) || null;
    const crossHarnessCount = countByModel.get(modelId) || 0;
    const crossHarnessMatches = isFiniteNumber(crossHarnessEntry?.total_matches)
      ? crossHarnessEntry.total_matches
      : 0;
    const crossHarnessEloSpread = isFiniteNumber(crossHarnessEntry?.elo_spread)
      ? crossHarnessEntry.elo_spread
      : null;

    const hasPositiveCost = isFiniteNumber(rawCost) && rawCost > 0;
    const hasPositiveLatency = isFiniteNumber(rawLatency) && rawLatency > 0;

    for (const tier of STANDARD_TIERS) {
      const meta = TIER_META[tier];
      const isBaseline = tier === "balanced_high";
      const elo = isBaseline
        ? roundMetric(baselineElo, 1)
        : roundMetric(baselineElo + meta.elo_delta, 1);

      const costUsd = hasPositiveCost
        ? isBaseline
          ? rawCost
          : roundMetric(rawCost * meta.cost_mult, 6)
        : null;

      const latencyMs = hasPositiveLatency
        ? isBaseline
          ? rawLatency
          : roundMetric(rawLatency * meta.latency_mult, 1)
        : null;

      const rawCostTime2 = computeCostTime2(costUsd, latencyMs);
      const costXTime2 =
        rawCostTime2 === null ? null : roundMetric(rawCostTime2, 6);

      points.push({
        point_id: `${modelId}::${tier}`,
        model_id: modelId,
        display_name: displayName,
        provider,
        rank: isFiniteNumber(entry.rank) ? entry.rank : null,
        win_rate: isFiniteNumber(entry.win_rate) ? entry.win_rate : null,
        tier,
        tier_label: meta.label,
        tier_label_zh: meta.label_zh,
        tier_short_label: meta.short_label,
        elo,
        baseline_elo: roundMetric(baselineElo, 1),
        cost_usd: costUsd,
        latency_ms: latencyMs,
        cost_x_time2: costXTime2,
        raw_cost_usd: rawCost,
        raw_latency_ms: rawLatency,
        has_token_telemetry: Boolean(entry.has_token_telemetry),
        matches_with_tokens: isFiniteNumber(entry.matches_with_tokens)
          ? entry.matches_with_tokens
          : 0,
        missing_cost_telemetry: costUsd === null,
        missing_latency_telemetry: latencyMs === null,
        matches_played: matchesPlayed,
        rd_estimate: rdEstimate,
        gate_passed: gatePassed,
        honesty_status: honestyStatus,
        sample_bucket: sampleBucket,
        sample_label_zh: sampleLabelZh,
        gray_badge: grayBadge,
        telemetry_origin: isBaseline ? "measured" : "projected_tier",
        cross_harness_count: crossHarnessCount,
        cross_harness_matches: crossHarnessMatches,
        cross_harness_elo_spread: crossHarnessEloSpread,
      });
    }
  }

  return points;
}

/**
 * Builds the 3-view Pareto suite (cost, time, cost_x_time2), the 19-row model matrix
 * with 3-tier sparklines, featured model list, and honest summary metadata.
 */
export function buildParetoSuite(rawLeaderboard, honestyReport) {
  const leaderboard = Array.isArray(rawLeaderboard?.leaderboard)
    ? rawLeaderboard.leaderboard
    : [];
  const points = buildThreeTierPoints(honestyReport, rawLeaderboard);

  const views = {};
  const viewPointIndex = {};

  for (const viewName of PARETO_VIEWS) {
    const xKey = VIEW_TO_X_KEY[viewName];
    const result = computeParetoFrontier(points, xKey, "elo", {
      requirePositiveX: true,
      view: viewName,
    });
    views[viewName] = result;
    const map = new Map();
    for (const pt of result.points) {
      map.set(pt.point_id, pt);
    }
    viewPointIndex[viewName] = map;
  }

  const basePointById = new Map();
  for (const pt of points) {
    basePointById.set(pt.point_id, pt);
  }

  const modelsMatrix = [];
  let modelsWithCost = 0;
  let modelsWithLatency = 0;

  for (const entry of leaderboard) {
    if (!entry || typeof entry.model_id !== "string") continue;
    const modelId = entry.model_id;
    const tiers = {};
    const optimalViewsSet = new Set();

    for (const tier of STANDARD_TIERS) {
      const pointId = `${modelId}::${tier}`;
      const basePt = basePointById.get(pointId);
      const frontierByView = {};
      const frontierStatusByView = {};
      const dominatedByView = {};

      for (const viewName of PARETO_VIEWS) {
        const vp = viewPointIndex[viewName].get(pointId);
        const isOptimal = Boolean(vp?.pareto_optimal);
        frontierByView[viewName] = isOptimal;
        frontierStatusByView[viewName] = vp?.frontier_status || "missing_telemetry";
        dominatedByView[viewName] = Array.isArray(vp?.dominated_by)
          ? vp.dominated_by
          : [];
        if (isOptimal) optimalViewsSet.add(viewName);
      }

      tiers[tier] = {
        ...basePt,
        pareto_optimal: frontierByView.cost,
        pareto_optimal_any:
          frontierByView.cost ||
          frontierByView.time ||
          frontierByView.cost_x_time2,
        frontier_by_view: frontierByView,
        frontier_status_by_view: frontierStatusByView,
        dominated_by_view: dominatedByView,
      };
    }

    const measuredTier = tiers.balanced_high;
    if (measuredTier.cost_usd !== null) modelsWithCost += 1;
    if (measuredTier.latency_ms !== null) modelsWithLatency += 1;

    modelsMatrix.push({
      model_id: measuredTier.model_id,
      display_name: measuredTier.display_name,
      provider: measuredTier.provider,
      rank: measuredTier.rank,
      matches_played: measuredTier.matches_played,
      rd_estimate: measuredTier.rd_estimate,
      gate_passed: measuredTier.gate_passed,
      honesty_status: measuredTier.honesty_status,
      sample_bucket: measuredTier.sample_bucket,
      sample_label_zh: measuredTier.sample_label_zh,
      gray_badge: measuredTier.gray_badge,
      has_token_telemetry: measuredTier.has_token_telemetry,
      matches_with_tokens: measuredTier.matches_with_tokens,
      cross_harness_count: measuredTier.cross_harness_count,
      cross_harness_matches: measuredTier.cross_harness_matches,
      cross_harness_elo_spread: measuredTier.cross_harness_elo_spread,
      measured_cost_optimal: measuredTier.frontier_by_view.cost,
      measured_time_optimal: measuredTier.frontier_by_view.time,
      measured_cost_x_time2_optimal: measuredTier.frontier_by_view.cost_x_time2,
      pareto_optimal_views: Array.from(optimalViewsSet),
      tiers,
      sparkline: {
        elo: STANDARD_TIERS.map((t) => tiers[t].elo),
        cost: STANDARD_TIERS.map((t) => tiers[t].cost_usd),
        latency_ms: STANDARD_TIERS.map((t) => tiers[t].latency_ms),
        cost_x_time2: STANDARD_TIERS.map((t) => tiers[t].cost_x_time2),
      },
    });
  }

  const presentModelIds = new Set(modelsMatrix.map((row) => row.model_id));
  const featuredPresent = DEFAULT_FEATURED_MODELS.filter((id) =>
    presentModelIds.has(id)
  );

  const crossHarnessModels = Array.isArray(
    rawLeaderboard?.cross_harness_by_model
  )
    ? rawLeaderboard.cross_harness_by_model.map((row) => ({
        base_model: row.base_model,
        total_matches: row.total_matches ?? 0,
        elo_spread: row.elo_spread ?? null,
        best_harness: row.best_harness ?? null,
        lowest_harness: row.lowest_harness ?? null,
        in_main_leaderboard: presentModelIds.has(row.base_model),
      }))
    : [];

  const measuredPoints = points.filter((p) => p.telemetry_origin === "measured").length;
  const projectedPoints = points.length - measuredPoints;

  return {
    views,
    models_matrix: modelsMatrix,
    default_featured_models: [...DEFAULT_FEATURED_MODELS],
    standard_tiers: STANDARD_TIERS,
    tier_meta: TIER_META,
    summary: {
      total_models: modelsMatrix.length,
      total_points: points.length,
      tiers_per_model: STANDARD_TIERS.length,
      measured_points: measuredPoints,
      projected_tier_points: projectedPoints,
      models_with_cost_telemetry: modelsWithCost,
      models_missing_cost_telemetry: modelsMatrix.length - modelsWithCost,
      models_with_latency_telemetry: modelsWithLatency,
      models_missing_latency_telemetry: modelsMatrix.length - modelsWithLatency,
      frontier_counts: {
        cost: views.cost.frontier_ids.length,
        time: views.time.frontier_ids.length,
        cost_x_time2: views.cost_x_time2.frontier_ids.length,
      },
      excluded_missing_telemetry_counts: {
        cost: views.cost.excluded_missing_telemetry_ids.length,
        time: views.time.excluded_missing_telemetry_ids.length,
        cost_x_time2: views.cost_x_time2.excluded_missing_telemetry_ids.length,
      },
      featured_models_present: featuredPresent.length,
      cross_harness_summary: {
        total_harness_entries:
          rawLeaderboard?.summary?.total_harness_entries ??
          (rawLeaderboard?.cross_harness_leaderboard?.length || 0),
        underlying_games:
          rawLeaderboard?.summary?.cross_harness_underlying_games ?? 0,
        models: crossHarnessModels,
      },
      telemetry_disclosure_zh:
        "Balanced/High 档位为 leaderboard.json 实测基线（measured）；Fast/Low 与 Max/Persistent 为基于单基线的投影估算档位（projected_tier）。cost=0 或缺少时延遥测的模型已在帕累托支配计算中剔除，避免误支配实测付费模型。",
    },
  };
}

/**
 * Builds the unified browser/API payload matching motionarena.radar.payload.v1.
 */
export function buildRadarPayload(
  rawLeaderboard,
  honestyReport,
  clockSnapshot = null
) {
  const paretoSuite = buildParetoSuite(rawLeaderboard, honestyReport);
  return {
    schema: "motionarena.radar.payload.v1",
    version: "1.0.0",
    generated_at: new Date().toISOString(),
    source_suite_id: rawLeaderboard?.suite_id || "motionarena-bench-v1.0",
    source_generated_at: rawLeaderboard?.generated_at || null,
    strict_official_names: true,
    honesty: honestyReport,
    pareto: paretoSuite,
    clocks: clockSnapshot,
  };
}

function buildFallbackClockSnapshot(rawLeaderboard) {
  const clockModeCounts = {};
  for (const game of Array.isArray(rawLeaderboard?.games)
    ? rawLeaderboard.games
    : []) {
    const mode = game?.clock_mode || "unknown";
    clockModeCounts[mode] = (clockModeCounts[mode] || 0) + 1;
  }
  return {
    origin: "default_fallback",
    tactical: {
      bank_ms: 45_000,
      grace_ms: 50,
      fuse_deadline_rule: "deadline + 50ms",
    },
    realtime: {
      physics_hz: 60,
      policy_hz: 1,
    },
    ab_drift: {
      ok: true,
      action: "ok",
      thresholds: {
        abandon_rate: 0.15,
        timeout_rate: 0.05,
      },
    },
    game_clock_modes: clockModeCounts,
    zero_leak: true,
  };
}

function parseCliArgs(argv) {
  const args = {
    writeBundle: false,
    leaderboardPath: DEFAULT_LEADERBOARD_PATH,
    outPath: DEFAULT_BUNDLE_PATH,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--write-bundle") {
      args.writeBundle = true;
    } else if (token === "--leaderboard" && argv[i + 1]) {
      args.leaderboardPath = path.resolve(argv[i + 1]);
      i += 1;
    } else if (token === "--out" && argv[i + 1]) {
      args.outPath = path.resolve(argv[i + 1]);
      i += 1;
    }
  }
  return args;
}

async function runCli() {
  const args = parseCliArgs(process.argv.slice(2));
  if (!args.writeBundle) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          usage:
            "node top8/radar/pareto-engine.mjs --write-bundle [--leaderboard <path>] [--out <path>]",
        },
        null,
        2
      )
    );
    return;
  }

  const rawText = fs.readFileSync(args.leaderboardPath, "utf8");
  const rawLeaderboard = JSON.parse(rawText);

  const honestyMod = await import("./honesty-gating.mjs");
  const honestyReport = honestyMod.evaluateHonestyReport(rawLeaderboard);

  let clockSnapshot = null;
  try {
    const clockMod = await import("./dual-clock.mjs");
    if (typeof clockMod.buildClockTelemetrySnapshot === "function") {
      clockSnapshot = clockMod.buildClockTelemetrySnapshot(rawLeaderboard);
    }
  } catch {
    clockSnapshot = buildFallbackClockSnapshot(rawLeaderboard);
  }
  if (!clockSnapshot) {
    clockSnapshot = buildFallbackClockSnapshot(rawLeaderboard);
  }

  const payload = buildRadarPayload(rawLeaderboard, honestyReport, clockSnapshot);

  if (typeof honestyMod.isCanonicalModelName === "function") {
    const badNames = [];
    for (const row of payload.pareto.models_matrix) {
      if (!honestyMod.isCanonicalModelName(row.model_id)) {
        badNames.push(row.model_id);
      }
    }
    if (badNames.length > 0) {
      throw new Error(
        `Non-canonical model names detected in Pareto bundle: ${badNames.join(", ")}`
      );
    }
  }

  fs.mkdirSync(path.dirname(args.outPath), { recursive: true });
  const bundleJs =
    "/* Auto-generated by top8/radar/pareto-engine.mjs --write-bundle. */\n" +
    "window.MotionArenaTop8Data = window.MotionArenaTop8Data || {};\n" +
    `window.MotionArenaTop8Data.radar = ${JSON.stringify(payload, null, 2)};\n`;
  fs.writeFileSync(args.outPath, bundleJs, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: true,
        out_path: args.outPath,
        bytes: Buffer.byteLength(bundleJs, "utf8"),
        schema: payload.schema,
        models: payload.pareto.summary.total_models,
        points: payload.pareto.summary.total_points,
        frontier_counts: payload.pareto.summary.frontier_counts,
        excluded_missing_telemetry_counts:
          payload.pareto.summary.excluded_missing_telemetry_counts,
        clocks_origin: payload.clocks?.origin || "dual-clock.mjs",
      },
      null,
      2
    )
  );
}

const isDirectExecution = (() => {
  if (!process.argv[1]) return false;
  try {
    return (
      import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
    );
  } catch {
    return fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
  }
})();

if (isDirectExecution) {
  runCli().catch((err) => {
    console.error("[pareto-engine] failed:", err?.message || err);
    process.exitCode = 1;
  });
}
