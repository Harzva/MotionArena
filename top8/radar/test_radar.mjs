import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

import {
  HONESTY_THRESHOLDS,
  FORBIDDEN_NICKNAMES,
  isCanonicalModelName,
  glicko2EstimateRD,
  runGlicko2FromMatches,
  classifySampleTier,
  applySingleGameWeightCap,
  kendallTauB,
  runBootstrapConvergence,
  buildCalibratedCohort,
  buildRuleSemverHistory,
  evaluateHonestyReport,
} from "./honesty-gating.mjs";

import {
  STANDARD_TIERS,
  TIER_META,
  PARETO_VIEWS,
  computeCostTime2,
  computeParetoFrontier,
  buildThreeTierPoints,
  buildParetoSuite,
  buildRadarPayload,
} from "./pareto-engine.mjs";

import {
  CLOCK_DEFAULTS,
  createClockRegistry,
  getGlobalClockRegistry,
  createTacticalClock,
  runWithHardFuse,
  createRealtimeMicroClock,
  evaluateAbDrift,
  runHangInjectionSimulation,
  buildClockTelemetrySnapshot,
} from "./dual-clock.mjs";

import { createTop8Routes } from "./routes.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const LEADERBOARD_PATH = path.join(REPO_ROOT, "benchmark", "leaderboard.json");
const RADAR_DATA_PATH = path.join(__dirname, "radar_data.js");
const PREVIEW_HTML_PATH = path.join(__dirname, "preview.html");
const WIDGET_JS_PATH = path.join(REPO_ROOT, "js", "top8-radar-pareto.js");

const REQUIRED_FORBIDDEN_NICKNAMES = [
  "DS快版",
  "千问Max",
  "千问35B",
  "深求快版",
  "GLM5快",
];

const REQUIRED_CANONICAL_MODELS = [
  "Qwen4-Max",
  "Qwen4-35B",
  "DeepSeek-V4.1-Flash",
  "DeepSeek-V4-Pro",
  "GLM-5.4",
];

function loadLeaderboard() {
  return JSON.parse(fs.readFileSync(LEADERBOARD_PATH, "utf8"));
}

function createMockReq(method, targetUrl, body = null, extraHeaders = {}) {
  const chunks = [];
  if (body !== null && body !== undefined) {
    const raw = typeof body === "string" || Buffer.isBuffer(body)
      ? body
      : JSON.stringify(body);
    chunks.push(Buffer.isBuffer(raw) ? raw : Buffer.from(raw, "utf8"));
  }
  const req = Readable.from(chunks);
  req.method = method;
  req.url = targetUrl;
  req.headers = {
    host: "127.0.0.1:0",
    ...(chunks.length > 0
      ? {
          "content-type": "application/json",
          "content-length": String(chunks[0].length),
        }
      : {}),
    ...extraHeaders,
  };
  return req;
}

function createMockRes() {
  const headers = new Map();
  const chunks = [];
  return {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    setHeader(k, v) {
      headers.set(String(k).toLowerCase(), v);
    },
    getHeader(k) {
      return headers.get(String(k).toLowerCase());
    },
    writeHead(code, hdrs = {}) {
      this.statusCode = code;
      this.headersSent = true;
      for (const [k, v] of Object.entries(hdrs)) {
        this.setHeader(k, v);
      }
      return this;
    },
    write(chunk) {
      this.headersSent = true;
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8"));
      return true;
    },
    end(chunk) {
      if (chunk !== undefined && chunk !== null) {
        this.write(chunk);
      }
      this.headersSent = true;
      this.writableEnded = true;
      return this;
    },
    getBody() {
      return Buffer.concat(chunks).toString("utf8");
    },
    getJson() {
      const text = this.getBody();
      return text ? JSON.parse(text) : null;
    },
  };
}

function assertParetoViewInvariants(viewObj, xKey, label) {
  assert.ok(viewObj && Array.isArray(viewObj.points), `${label}: points array missing`);
  assert.ok(Array.isArray(viewObj.frontier_ids), `${label}: frontier_ids missing`);
  assert.ok(Array.isArray(viewObj.frontier_points), `${label}: frontier_points missing`);
  assert.ok(
    Array.isArray(viewObj.excluded_missing_telemetry_ids),
    `${label}: excluded_missing_telemetry_ids missing`
  );

  const byId = new Map(viewObj.points.map((p) => [p.point_id, p]));
  const frontierSet = new Set(viewObj.frontier_ids);
  const excludedSet = new Set(viewObj.excluded_missing_telemetry_ids);

  const dominates = (a, b) => {
    const ax = a[xKey];
    const bx = b[xKey];
    const ay = a.elo;
    const by = b.elo;
    return ax <= bx && ay >= by && (ax < bx || ay > by);
  };

  assert.equal(
    viewObj.frontier_points.length,
    viewObj.frontier_ids.length,
    `${label}: frontier_points length mismatch`
  );
  assert.ok(viewObj.frontier_ids.length >= 1, `${label}: frontier must be non-empty`);

  for (const p of viewObj.points) {
    const xVal = p[xKey];
    const invalidX = xVal === null || xVal === undefined || !Number.isFinite(xVal) || xVal <= 0;

    if (invalidX) {
      assert.equal(p.pareto_optimal, false, `${label}: invalid x ${p.point_id} cannot be on frontier`);
      assert.equal(p.frontier_status, "missing_telemetry", `${label}: ${p.point_id} should be missing_telemetry`);
      assert.equal(frontierSet.has(p.point_id), false, `${label}: excluded id ${p.point_id} in frontier_ids`);
      assert.equal(excludedSet.has(p.point_id), true, `${label}: invalid x ${p.point_id} missing from excluded list`);
      continue;
    }

    if (frontierSet.has(p.point_id)) {
      assert.equal(p.pareto_optimal, true, `${label}: frontier point ${p.point_id} flag must be true`);
      for (const other of viewObj.points) {
        const ox = other[xKey];
        if (ox === null || ox === undefined || !Number.isFinite(ox) || ox <= 0) continue;
        assert.equal(
          dominates(other, p),
          false,
          `${label}: frontier point ${p.point_id} (${xVal}, ${p.elo}) is dominated by ${other.point_id} (${ox}, ${other.elo})`
        );
      }
    } else {
      assert.equal(p.pareto_optimal, false, `${label}: non-frontier point ${p.point_id} flag must be false`);
      const hasDominator = viewObj.frontier_ids.some((fid) => {
        const fp = byId.get(fid);
        return fp && dominates(fp, p);
      });
      assert.equal(
        hasDominator,
        true,
        `${label}: dominated non-frontier point ${p.point_id} (${xVal}, ${p.elo}) is not dominated by any frontier point`
      );
    }
  }
}

function isDarkOrMilitaryGreenColor(token) {
  const s = token.trim().toLowerCase();
  if (["darkgreen", "darkolivegreen", "olivedrab", "forestgreen", "seagreen", "darkslategray", "darkslategrey", "olive"].includes(s)) {
    return true;
  }
  const hexMatch = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/);
  if (hexMatch) {
    let hex = hexMatch[1];
    if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    // Catch dark/forest/military/olive greens explicitly
    if (s.startsWith("#2d6b50")) return true;
    const isGreenDominant = g > r * 1.15 && g > b * 1.15 && g >= 60 && g <= 160 && r <= 125 && b <= 115;
    const isOlive = r >= 70 && r <= 145 && g >= 75 && g <= 160 && b <= 75 && g >= r * 0.9 && g > b * 1.4;
    if (isGreenDominant || isOlive) return true;
  }
  const rgbMatch = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    const isGreenDominant = g > r * 1.15 && g > b * 1.15 && g >= 60 && g <= 160 && r <= 125 && b <= 115;
    const isOlive = r >= 70 && r <= 145 && g >= 75 && g <= 160 && b <= 75 && g >= r * 0.9 && g > b * 1.4;
    if (isGreenDominant || isOlive) return true;
  }
  return false;
}

// =========================================================================
// Gate 1: Glicko-2 RD<=65 ∧ N>=25 honesty gate
// =========================================================================
test("Gate 1: Glicko-2 RD<=65 && N>=25 boundaries, live data, and RD shrinkage", () => {
  assert.equal(HONESTY_THRESHOLDS.MAX_RD, 65);
  assert.equal(HONESTY_THRESHOLDS.MIN_MATCHES_CONFIRMED, 25);
  assert.equal(HONESTY_THRESHOLDS.MAX_SINGLE_GAME_WEIGHT, 0.25);
  assert.equal(HONESTY_THRESHOLDS.MIN_KENDALL_TAU, 0.92);
  assert.equal(HONESTY_THRESHOLDS.BOOTSTRAP_ITERATIONS, 1000);

  // Sample bucket and gate boundaries
  const cases = [
    { n: 9, rd: 64, bucket: "unranked", gate: false, status: "unranked", gray: true },
    { n: 10, rd: 64, bucket: "small_sample", gate: false, status: "small_sample", gray: true },
    { n: 24, rd: 64, bucket: "small_sample", gate: false, status: "small_sample", gray: true },
    { n: 25, rd: 64, bucket: "small_sample", gate: true, status: "confirmed", gray: false },
    { n: 25, rd: 65, bucket: "small_sample", gate: true, status: "confirmed", gray: false },
    { n: 25, rd: 66, bucket: "small_sample", gate: false, status: "small_sample", gray: true },
    { n: 29, rd: 65, bucket: "small_sample", gate: true, status: "confirmed", gray: false },
    { n: 30, rd: 65, bucket: "sufficient", gate: true, status: "confirmed", gray: false },
    { n: 30, rd: 66, bucket: "sufficient", gate: false, status: "small_sample", gray: true },
  ];
  for (const c of cases) {
    const res = classifySampleTier(c.n, c.rd);
    assert.equal(res.sample_bucket, c.bucket, `n=${c.n}, rd=${c.rd} bucket`);
    assert.equal(res.gate_passed, c.gate, `n=${c.n}, rd=${c.rd} gate_passed`);
    assert.equal(res.honesty_status, c.status, `n=${c.n}, rd=${c.rd} status`);
    assert.equal(res.gray_badge, c.gray, `n=${c.n}, rd=${c.rd} gray_badge`);
    assert.equal(res.matches_played, c.n);
    assert.equal(res.rd_estimate, c.rd);
    assert.ok(Array.isArray(res.gate_reasons));
    if (!c.gate) assert.ok(res.gate_reasons.length >= 1);
  }

  // glicko2EstimateRD prefers explicit rd, else maps sigma linearly clamped [30, 350]
  assert.equal(glicko2EstimateRD({ rd: 58.2, sigma: 8 }), 58.2);
  assert.equal(glicko2EstimateRD({ glicko2_rd: 61.5, sigma: 8 }), 61.5);
  assert.equal(glicko2EstimateRD({ sigma: 0 }), 30);
  assert.equal(glicko2EstimateRD({ sigma: 100 }), 350);
  const mapped = glicko2EstimateRD({ sigma: 5.519 });
  assert.ok(mapped > 200 && mapped < 260, `Expected linear sigma map ~231.8, got ${mapped}`);

  // Live leaderboard check: sparse live models must honestly report high RD and 0 confirmed
  const lb = loadLeaderboard();
  const report = evaluateHonestyReport(lb);
  assert.equal(report.schema, "motionarena.radar.honesty.v1");
  assert.equal(report.models.length, lb.leaderboard.length);
  assert.ok(report.summary.rd_unconverged_count > 0);
  assert.equal(report.summary.confirmed_count, 0, "Sparse live leaderboard has RD > 65 so 0 models pass gate");
  assert.ok(report.summary.headline_warning_zh && report.summary.headline_warning_zh.length > 10);
  assert.ok(Array.isArray(report.excluded_traces) && report.excluded_traces.length >= 2);

  // runGlicko2FromMatches genuinely shrinks RD <= 65 on dense calibrated cohort (default 80 matches/model >= 30)
  const cohort = buildCalibratedCohort({ numModels: 10, seed: 20261226 });
  const glickoOut = runGlicko2FromMatches(cohort.matchOutcomes, {
    tau: 0.5,
    rd0: 350,
    r0: 1500,
    ratingPeriodSize: 20,
  });
  const modelRecords = glickoOut instanceof Map
    ? [...glickoOut.values()]
    : Array.isArray(glickoOut)
      ? glickoOut
      : Object.values(glickoOut.ratings || glickoOut);
  assert.ok(modelRecords.length >= 10, "Glicko-2 should return >= 10 model ratings");
  for (const rec of modelRecords) {
    const rd = rec.rd ?? rec.glicko2_rd ?? rec.rd_estimate;
    assert.ok(Number.isFinite(rd), `Invalid RD: ${JSON.stringify(rec)}`);
    assert.ok(rd <= 65, `Dense 40-match Glicko-2 RD should shrink <= 65, got ${rd}`);
    assert.ok(rd < 350, "RD must shrink from initial 350");
  }
});

// =========================================================================
// Gate 2: Bootstrap 1000-iteration convergence & calibrated cohort tau>=0.92
// =========================================================================
test("Gate 2: Bootstrap 1000 iterations deterministic, sparse honest, calibrated tau>=0.92", () => {
  assert.equal(kendallTauB([1, 2, 3, 4], [1, 2, 3, 4]), 1);
  assert.equal(kendallTauB([1, 2, 3, 4], [4, 3, 2, 1]), -1);
  assert.equal(kendallTauB([1, 1, 1], [1, 1, 1]), 0);

  const lb = loadLeaderboard();
  const report1 = evaluateHonestyReport(lb, { iterations: 1000, seed: 20261226 });
  const report2 = evaluateHonestyReport(lb, { iterations: 1000, seed: 20261226 });
  assert.equal(report1.bootstrap.iterations, 1000);
  assert.equal(report1.bootstrap.mean_tau, report2.bootstrap.mean_tau, "Deterministic seed must match");
  assert.equal(report1.bootstrap.p05_tau, report2.bootstrap.p05_tau);
  assert.equal(report1.bootstrap.p95_tau, report2.bootstrap.p95_tau);
  assert.equal(
    report1.bootstrap.converged,
    false,
    `Live sparse leaderboard must honestly flag instability, got mean_tau=${report1.bootstrap.mean_tau}, p05=${report1.bootstrap.p05_tau}`
  );
  assert.ok(Array.isArray(report1.bootstrap.warnings) && report1.bootstrap.warnings.length >= 1);

  // Calibrated dense cohort (N >= 30 per model; default 80 matches/model) achieves Kendall's tau >= 0.92
  const cohort = buildCalibratedCohort({ numModels: 10, seed: 20261226 });
  assert.ok(cohort.entries.length >= 10);
  for (const e of cohort.entries) {
    assert.ok(e.matches_played >= 30, `Cohort model ${e.model_id} matches_played=${e.matches_played} < 30`);
  }
  const calBoot = runBootstrapConvergence(cohort.entries, {
    iterations: 1000,
    seed: 20261226,
    minTau: 0.92,
    matchOutcomes: cohort.matchOutcomes,
  });
  assert.equal(calBoot.iterations, 1000);
  assert.ok(
    calBoot.mean_tau >= 0.92,
    `Calibrated cohort mean Kendall tau must be >= 0.92, got ${calBoot.mean_tau}`
  );
  assert.equal(calBoot.converged_strict_mean, true);
  assert.equal(calBoot.converged, true);

  // Different seed still converges while changing exact RNG draw path
  const calBootAlt = runBootstrapConvergence(cohort.entries, {
    iterations: 1000,
    seed: 20261227,
    minTau: 0.92,
    matchOutcomes: cohort.matchOutcomes,
  });
  assert.ok(calBootAlt.mean_tau >= 0.92);
});

// =========================================================================
// Gate 3: Single-game weight hard cap <= 0.25
// =========================================================================
test("Gate 3: Single-game weight hard cap <= 0.25 on live doudizhu and edge cases", () => {
  const lb = loadLeaderboard();
  const liveCap = applySingleGameWeightCap(lb.games, 0.25);
  assert.equal(liveCap.max_weight_cap, 0.25);
  assert.ok(liveCap.raw_weights.doudizhu > 0.25, `Expected live doudizhu raw > 0.25, got ${liveCap.raw_weights.doudizhu}`);
  assert.ok(liveCap.capped_weights.doudizhu <= 0.25 + 1e-12, `doudizhu capped=${liveCap.capped_weights.doudizhu}`);
  assert.ok(liveCap.capped_game_ids.includes("doudizhu"));
  assert.ok(liveCap.max_effective_weight <= 0.25 + 1e-12);
  assert.ok(Math.abs(liveCap.total_weight - 1.0) < 1e-5, `Expected liveCap total_weight ~1.0 (6-decimal rounded), got ${liveCap.total_weight}`);
  assert.ok(
    liveCap.unallocated_weight < 1e-5,
    `Expected liveCap unallocated_weight ~0 (6-decimal rounded), got ${liveCap.unallocated_weight}`
  );
  assert.ok(
    Math.abs(liveCap.total_weight + liveCap.unallocated_weight - 1.0) < 1e-5,
    `Expected liveCap total_weight + unallocated_weight ~1.0, got ${liveCap.total_weight} + ${liveCap.unallocated_weight}`
  );
  assert.equal(liveCap.invariant_ok, true);

  // Edge case: 1 game -> capped at 0.25, unallocated 0.75
  const oneGame = applySingleGameWeightCap([{ id: "solo", match_count: 20 }], 0.25);
  assert.equal(oneGame.capped_weights.solo, 0.25);
  assert.ok(Math.abs(oneGame.unallocated_weight - 0.75) < 1e-9);
  assert.ok(oneGame.max_effective_weight <= 0.25 + 1e-12);
  assert.equal(oneGame.invariant_ok, true);

  // Edge case: 2 games -> each 0.25, unallocated 0.50
  const twoGames = applySingleGameWeightCap([
    { id: "g1", match_count: 90 },
    { id: "g2", match_count: 10 },
  ], 0.25);
  assert.equal(twoGames.capped_weights.g1, 0.25);
  assert.equal(twoGames.capped_weights.g2, 0.25);
  assert.ok(Math.abs(twoGames.unallocated_weight - 0.50) < 1e-9);
  assert.equal(twoGames.invariant_ok, true);

  // Edge case: 4 equal games -> each 0.25, no cap overflow
  const fourEqual = applySingleGameWeightCap([
    { id: "a", match_count: 5 },
    { id: "b", match_count: 5 },
    { id: "c", match_count: 5 },
    { id: "d", match_count: 5 },
  ], 0.25);
  for (const k of ["a", "b", "c", "d"]) {
    assert.ok(Math.abs(fourEqual.capped_weights[k] - 0.25) < 1e-9);
  }
  assert.ok(Math.abs(fourEqual.total_weight - 1.0) < 1e-9);
  assert.equal(fourEqual.unallocated_weight, 0);
  assert.equal(fourEqual.invariant_ok, true);

  // Edge case: 10 skewed games -> heavy hitters capped <= 0.25, total === 1.0
  const tenSkewed = applySingleGameWeightCap([
    { id: "mega1", match_count: 500 },
    { id: "mega2", match_count: 200 },
    ...Array.from({ length: 8 }, (_, i) => ({ id: `tail${i}`, match_count: 10 })),
  ], 0.25);
  for (const w of Object.values(tenSkewed.capped_weights)) {
    assert.ok(w <= 0.25 + 1e-12, `Skewed game weight ${w} exceeded 0.25`);
  }
  assert.ok(tenSkewed.capped_game_ids.includes("mega1"));
  assert.ok(Math.abs(tenSkewed.total_weight - 1.0) < 1e-6);
  assert.equal(tenSkewed.unallocated_weight, 0);
  assert.equal(tenSkewed.invariant_ok, true);
});

// =========================================================================
// Gate 4: rule_semver hollow-dot history series
// =========================================================================
test("Gate 4: rule_semver hollow-dot history is chronological with >=2 change points", () => {
  const lb = loadLeaderboard();
  const series = buildRuleSemverHistory(lb);
  assert.ok(Array.isArray(series) && series.length >= 3, "History series should have >= 3 points");

  const hollowPoints = series.filter((pt) => pt.hollow_dot === true);
  assert.ok(hollowPoints.length >= 2, `Expected >= 2 hollow_dot rule change points, got ${hollowPoints.length}`);

  for (let i = 0; i < series.length; i++) {
    const pt = series[i];
    assert.ok(typeof pt.date === "string" && pt.date.length >= 8);
    assert.ok(typeof pt.rule_semver === "string" && /^\d+\.\d+\.\d+$/.test(pt.rule_semver));
    assert.equal(typeof pt.is_rule_change, "boolean");
    assert.equal(typeof pt.hollow_dot, "boolean");
    assert.equal(pt.hollow_dot, pt.is_rule_change, "hollow_dot must mirror is_rule_change");
    assert.ok(Number.isFinite(pt.elo_median));
    assert.ok(Number.isFinite(pt.top1_elo));
    assert.ok(["measured", "rule_marker"].includes(pt.data_origin));
    if (i > 0) {
      assert.ok(
        series[i - 1].date <= pt.date,
        `History dates out of order: ${series[i - 1].date} > ${pt.date}`
      );
    }
  }
});

// =========================================================================
// Gate 5: Pareto 3-tier engine across ALL 3 views (lb.leaderboard.length x 3 points)
// =========================================================================
test("Gate 5: Pareto 3-tier engine produces leaderboard x 3 points and exact dominance invariants on all 3 views", () => {
  assert.deepEqual([...STANDARD_TIERS], ["fast_low", "balanced_high", "max_persistent"]);
  assert.deepEqual([...PARETO_VIEWS], ["cost", "time", "cost_x_time2"]);
  for (const t of STANDARD_TIERS) {
    assert.ok(TIER_META[t], `Missing TIER_META for ${t}`);
  }

  // computeCostTime2 math and invalid guards
  assert.ok(Math.abs(computeCostTime2(0.05, 2000) - 0.2) < 1e-12);
  assert.equal(computeCostTime2(0, 2000), null);
  assert.equal(computeCostTime2(-0.01, 2000), null);
  assert.equal(computeCostTime2(0.05, 0), null);
  assert.equal(computeCostTime2(null, 2000), null);
  assert.equal(computeCostTime2(0.05, NaN), null);

  const lb = loadLeaderboard();
  const honesty = evaluateHonestyReport(lb);
  const points = buildThreeTierPoints(honesty, lb);
  assert.equal(points.length, lb.leaderboard.length * 3, `Expected ${lb.leaderboard.length * 3} points (${lb.leaderboard.length} x 3), got ${points.length}`);

  const suite = buildParetoSuite(lb, honesty);
  assert.equal(suite.models_matrix.length, lb.leaderboard.length);
  for (const row of suite.models_matrix) {
    assert.ok(Array.isArray(row.sparkline?.elo) && row.sparkline.elo.length === 3);
    assert.ok(row.tiers.fast_low && row.tiers.balanced_high && row.tiers.max_persistent);
  }

  assertParetoViewInvariants(suite.views.cost, "cost_usd", "view:cost");
  assertParetoViewInvariants(suite.views.time, "latency_ms", "view:time");
  assertParetoViewInvariants(suite.views.cost_x_time2, "cost_x_time2", "view:cost_x_time2");

  // Confirm cost === 0 models (e.g. DeepSeek-V3.2) are excluded from cost & cost_x_time2 frontiers
  assert.ok(
    suite.views.cost.excluded_missing_telemetry_ids.length >= 6,
    "Unmetered cost=0 models must be excluded from cost frontier"
  );
  assert.ok(
    suite.views.cost_x_time2.excluded_missing_telemetry_ids.length >= 6,
    "Unmetered cost=0 models must be excluded from cost_x_time2 frontier"
  );

  // Synthetic frontier sanity check (strict exclusion of cost===0)
  const synth = computeParetoFrontier([
    { point_id: "zero", cost_usd: 0, elo: 2500 },
    { point_id: "a", cost_usd: 1, elo: 1800 },
    { point_id: "b", cost_usd: 2, elo: 1900 },
    { point_id: "dom", cost_usd: 2, elo: 1700 },
  ], "cost_usd", "elo", { requirePositiveX: true });
  assert.deepEqual(synth.frontier_ids.sort(), ["a", "b"]);
  assert.deepEqual(synth.excluded_missing_telemetry_ids, ["zero"]);
});

// =========================================================================
// Gate 6: Official model name hygiene & CSS color redline
// =========================================================================
test("Gate 6: Official model names only, zero forbidden nicknames, zero dark/forest green", () => {
  assert.ok(Array.isArray(FORBIDDEN_NICKNAMES) && FORBIDDEN_NICKNAMES.length >= 4);
  for (const bad of REQUIRED_FORBIDDEN_NICKNAMES) {
    assert.equal(isCanonicalModelName(bad), false, `Nickname ${bad} must be rejected`);
  }
  for (const good of REQUIRED_CANONICAL_MODELS) {
    assert.equal(isCanonicalModelName(good), true, `Canonical name ${good} must be accepted`);
  }

  const lb = loadLeaderboard();
  const honesty = evaluateHonestyReport(lb);
  for (const m of honesty.models) {
    assert.equal(
      isCanonicalModelName(m.model_id),
      true,
      `Non-canonical model_id in honesty report: ${m.model_id}`
    );
  }

  const filesToScanStrict = [
    path.join(__dirname, "pareto-engine.mjs"),
    path.join(__dirname, "dual-clock.mjs"),
    path.join(__dirname, "routes.mjs"),
    RADAR_DATA_PATH,
    PREVIEW_HTML_PATH,
    WIDGET_JS_PATH,
  ];
  for (const fp of filesToScanStrict) {
    const content = fs.readFileSync(fp, "utf8");
    for (const bad of REQUIRED_FORBIDDEN_NICKNAMES) {
      assert.equal(
        content.includes(bad),
        false,
        `Forbidden nickname "${bad}" found in ${fp}`
      );
    }
  }

  // In honesty-gating.mjs, allow forbidden nicknames strictly inside the FORBIDDEN_NICKNAMES denylist literal
  const honestySrc = fs.readFileSync(path.join(__dirname, "honesty-gating.mjs"), "utf8");
  const strippedHonesty = honestySrc.replace(
    /export\s+const\s+FORBIDDEN_NICKNAMES\s*=[\s\S]*?;\s*\n/,
    ""
  );
  for (const bad of REQUIRED_FORBIDDEN_NICKNAMES) {
    assert.equal(
      strippedHonesty.includes(bad),
      false,
      `Forbidden nickname "${bad}" leaked outside FORBIDDEN_NICKNAMES in honesty-gating.mjs`
    );
  }

  // Canonical names must be present in radar_data.js
  const radarDataText = fs.readFileSync(RADAR_DATA_PATH, "utf8");
  for (const good of REQUIRED_CANONICAL_MODELS) {
    assert.equal(
      radarDataText.includes(good),
      true,
      `Canonical model "${good}" missing from radar_data.js`
    );
  }

  // CSS/Canvas color redline: no dark/forest/military green or olive in preview.html or js/top8-radar-pareto.js
  const uiFiles = [PREVIEW_HTML_PATH, WIDGET_JS_PATH];
  const colorRegex = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)|\b(?:darkgreen|darkolivegreen|olivedrab|forestgreen|seagreen|darkslategray|darkslategrey|olive)\b/gi;
  for (const fp of uiFiles) {
    const text = fs.readFileSync(fp, "utf8");
    const matches = text.match(colorRegex) || [];
    const offenders = matches.filter((m) => isDarkOrMilitaryGreenColor(m));
    assert.deepEqual(
      offenders,
      [],
      `Forbidden dark/forest/military green or olive color(s) found in ${fp}: ${offenders.join(", ")}`
    );
  }
});

// =========================================================================
// Gate 7: Dual-Clock (45s chess clock, 60Hz/1Hz, A/B drift, 30% 60s hang fuse)
// =========================================================================
test("Gate 7: Dual-Clock accounting, 60Hz/1Hz ratio, A/B drift triage, and 30% 60s hang fuse", async () => {
  assert.equal(CLOCK_DEFAULTS.TACTICAL_BANK_MS, 45_000);
  assert.equal(CLOCK_DEFAULTS.HARD_GRACE_MS, 50);
  assert.equal(CLOCK_DEFAULTS.REALTIME_HZ, 60);
  assert.equal(CLOCK_DEFAULTS.MICRO_POLICY_HZ, 1);

  // Tactical 45s chess clock accounting with deterministic fake clock
  let fakeNow = 1_000_000;
  const tac = createTacticalClock({
    bankMs: 45_000,
    graceMs: 50,
    perMoveCapMs: 45_000,
    seats: ["A", "B"],
    now: () => fakeNow,
  });
  assert.equal(tac.getRemainingMs("A"), 45_000);
  assert.equal(tac.getRemainingMs("B"), 45_000);
  tac.startTurn("A");
  fakeNow += 12_500;
  assert.equal(tac.getRemainingMs("A"), 32_500);
  assert.equal(tac.getRemainingMs("B"), 45_000);
  assert.equal(tac.isExpired("A"), false);
  tac.stopTurn("A");
  fakeNow += 50_000; // B hasn't started yet; A is paused
  assert.equal(tac.getRemainingMs("A"), 32_500);
  tac.startTurn("A");
  fakeNow += 32_600;
  assert.equal(tac.isExpired("A"), true);
  assert.equal(tac.getRemainingMs("A"), 0);
  tac.resetSeat("A");
  assert.equal(tac.getRemainingMs("A"), 45_000);

  // Realtime 60Hz + 1Hz accumulator ratio
  let physicsCount = 0;
  let policyCount = 0;
  const rt = createRealtimeMicroClock({
    physicsHz: 60,
    policyHz: 1,
    onPhysicsTick: () => { physicsCount += 1; },
    onPolicyTick: () => { policyCount += 1; },
  });
  const stepRes = rt.step(1000);
  assert.ok(stepRes.physics_ticks_run >= 59 && stepRes.physics_ticks_run <= 60, `Expected ~60 physics ticks, got ${stepRes.physics_ticks_run}`);
  assert.equal(stepRes.policy_ticks_run, 1, `Expected 1 policy tick, got ${stepRes.policy_ticks_run}`);
  assert.equal(physicsCount, stepRes.physics_ticks_run);
  assert.equal(policyCount, 1);
  rt.stop();

  // A/B drift auto-triage (strict > 0.15 abandon, > 0.05 timeout)
  const okDrift = evaluateAbDrift(
    { name: "A", total_matches: 100, abandoned_matches: 15, timed_out_matches: 5 },
    { name: "B", total_matches: 100, abandoned_matches: 2, timed_out_matches: 1 }
  );
  assert.equal(okDrift.action, "ok", "Exact boundary 0.15 / 0.05 must NOT breach strict >");
  assert.equal(okDrift.ok, true);

  const rerouteA = evaluateAbDrift(
    { name: "A", total_matches: 100, abandoned_matches: 16, timed_out_matches: 1 },
    { name: "B", total_matches: 100, abandoned_matches: 2, timed_out_matches: 1 }
  );
  assert.equal(rerouteA.action, "reroute_from_A");
  assert.equal(rerouteA.recommended_variant, "B");

  const rerouteB = evaluateAbDrift(
    { name: "A", total_matches: 100, abandoned_matches: 1, timed_out_matches: 1 },
    { name: "B", total_matches: 100, abandoned_matches: 1, timed_out_matches: 6 }
  );
  assert.equal(rerouteB.action, "reroute_from_B");
  assert.equal(rerouteB.recommended_variant, "A");

  const haltBoth = evaluateAbDrift(
    { name: "A", total_matches: 100, abandoned_matches: 20, timed_out_matches: 1 },
    { name: "B", total_matches: 100, abandoned_matches: 1, timed_out_matches: 10 }
  );
  assert.equal(haltBoth.action, "halt_both");

  // 30% 60s hang fault injection through runWithHardFuse
  const fuseDeadlineTarget = 80 + 50;
  const tTimer0 = performance.now();
  const baselineTimerP = new Promise((resolve) => {
    setTimeout(() => resolve(performance.now() - tTimer0), fuseDeadlineTarget);
  });
  const [baselineTimerMs, sim] = await Promise.all([
    baselineTimerP,
    runHangInjectionSimulation({
      totalCalls: 20,
      hangRatio: 0.3,
      hangMs: 60_000,
      stepBudgetMs: 80,
      graceMs: 50,
      seed: 20261226,
    }),
  ]);
  const fuseOverheadVsOsTimerMs = Math.max(0, sim.max_fuse_elapsed_ms - baselineTimerMs);
  assert.equal(sim.total_calls, 20);
  assert.equal(sim.hang_count, 6);
  assert.equal(sim.healthy_count, 14);
  assert.equal(sim.fused_count, 6);
  assert.equal(sim.fuse_deadline_ms, 130);
  assert.ok(
    sim.max_fuse_elapsed_ms < 2000,
    `60s hang must fuse far below 60s, got ${sim.max_fuse_elapsed_ms}ms`
  );
  assert.ok(
    fuseOverheadVsOsTimerMs <= 40,
    `Fuse overhead vs concurrent OS setTimeout(${fuseDeadlineTarget}) must be <= 40ms, got ${fuseOverheadVsOsTimerMs.toFixed(3)}ms (sim max=${sim.max_fuse_elapsed_ms}ms, raw timer=${baselineTimerMs.toFixed(3)}ms, overshoot=${sim.max_fuse_overshoot_ms}ms)`
  );
  assert.equal(sim.zero_leak, true);
  assert.equal(sim.leak_report.active_timers, 0);
  assert.equal(sim.leak_report.active_abort_listeners, 0);

  // Direct hard-fuse smoke + global registry cleanliness
  const reg = createClockRegistry();
  const okFuse = await runWithHardFuse(async () => 42, { timeoutMs: 80, graceMs: 50, registry: reg });
  assert.equal(okFuse.ok, true);
  assert.equal(okFuse.value, 42);
  assert.equal(reg.getLeakReport().zero_leak, true);
  assert.equal(getGlobalClockRegistry().getLeakReport().zero_leak, true);

  const snap = buildClockTelemetrySnapshot(loadLeaderboard());
  assert.equal(snap.zero_leak, true);
});

// =========================================================================
// Gate 8: routes.mjs API handler verification
// =========================================================================
test("Gate 8: createTop8Routes serves all radar endpoints, handles 400/404, passes through non-radar", async () => {
  const lb = loadLeaderboard();
  const handler = createTop8Routes({ leaderboard: lb });

  const call = async (method, urlPath, body = null) => {
    const req = createMockReq(method, urlPath, body);
    const res = createMockRes();
    const handled = await handler(req, res, new URL(`http://127.0.0.1:0${urlPath}`));
    return { handled, res };
  };

  // Non-radar route passes through
  const nonRadar = await call("GET", "/api/top8/core/health");
  assert.equal(nonRadar.handled, false);

  // Unknown radar route returns 404, handled=true
  const notFound = await call("GET", "/api/top8/radar/does-not-exist");
  assert.equal(notFound.handled, true);
  assert.equal(notFound.res.statusCode, 404);
  assert.equal(notFound.res.getJson().error, "NOT_FOUND");

  // OPTIONS preflight
  const opt = await call("OPTIONS", "/api/top8/radar/health");
  assert.equal(opt.handled, true);
  assert.equal(opt.res.statusCode, 204);

  // GET endpoints
  const health = await call("GET", "/api/top8/radar/health");
  assert.equal(health.handled, true);
  assert.equal(health.res.statusCode, 200);
  assert.equal(health.res.getJson().ok, true);
  assert.equal(health.res.getJson().slice, "radar");
  assert.equal(health.res.getHeader("cache-control"), "no-store");

  const honesty = await call("GET", "/api/top8/radar/honesty?max_rd=65&min_matches=25&max_game_weight=0.25");
  assert.equal(honesty.handled, true);
  assert.equal(honesty.res.statusCode, 200);
  assert.equal(honesty.res.getJson().schema, "motionarena.radar.honesty.v1");

  const leaderboard = await call("GET", "/api/top8/radar/leaderboard?include_unranked=1&include_small_sample=1&tier=all");
  assert.equal(leaderboard.handled, true);
  assert.equal(leaderboard.res.statusCode, 200);
  assert.ok(leaderboard.res.getBody().includes("Qwen4-Max"));

  const pareto = await call("GET", "/api/top8/radar/pareto?view=cost_x_time2&tier=all");
  assert.equal(pareto.handled, true);
  assert.equal(pareto.res.statusCode, 200);

  const history = await call("GET", "/api/top8/radar/history");
  assert.equal(history.handled, true);
  assert.equal(history.res.statusCode, 200);

  const bootstrap = await call("GET", "/api/top8/radar/bootstrap?iterations=1000&seed=20261226&cohort=calibrated");
  assert.equal(bootstrap.handled, true);
  assert.equal(bootstrap.res.statusCode, 200);
  assert.ok(JSON.stringify(bootstrap.res.getJson()).match(/0\.9[2-9]|1\.0/));

  const clocks = await call("GET", "/api/top8/radar/clocks");
  assert.equal(clocks.handled, true);
  assert.equal(clocks.res.statusCode, 200);
  assert.equal(clocks.res.getJson().zero_leak, true);

  // POST /clocks/ab-check valid
  const abValid = await call("POST", "/api/top8/radar/clocks/ab-check", {
    variantA: { name: "A", total_matches: 100, abandoned_matches: 18, timed_out_matches: 2 },
    variantB: { name: "B", total_matches: 100, abandoned_matches: 2, timed_out_matches: 1 },
  });
  assert.equal(abValid.handled, true);
  assert.equal(abValid.res.statusCode, 200);
  assert.equal(abValid.res.getJson().action, "reroute_from_A");

  // POST /clocks/ab-check invalid JSON -> 400
  const abBadJson = await call("POST", "/api/top8/radar/clocks/ab-check", "{bad-json");
  assert.equal(abBadJson.handled, true);
  assert.equal(abBadJson.res.statusCode, 400);

  // POST /clocks/ab-check missing variants -> 400
  const abMissing = await call("POST", "/api/top8/radar/clocks/ab-check", { variantA: {} });
  assert.equal(abMissing.handled, true);
  assert.equal(abMissing.res.statusCode, 400);

  // GET /bundle
  const bundle = await call("GET", "/api/top8/radar/bundle");
  assert.equal(bundle.handled, true);
  assert.equal(bundle.res.statusCode, 200);
  assert.equal(bundle.res.getJson().schema, "motionarena.radar.payload.v1");
});

// =========================================================================
// Gate 9: radar_data.js offline bundle & preview.html no opacity:0 pre-hide
// =========================================================================
test("Gate 9: radar_data.js offline bundle executes cleanly in node:vm and preview.html has no opacity:0 pre-hide", () => {
  const code = fs.readFileSync(RADAR_DATA_PATH, "utf8");
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: "radar_data.js" });

  const payload = sandbox.window?.MotionArenaTop8Data?.radar;
  assert.ok(payload, "window.MotionArenaTop8Data.radar missing after executing radar_data.js");
  assert.equal(payload.schema, "motionarena.radar.payload.v1");
  assert.equal(payload.strict_official_names, true);
  assert.ok(payload.honesty && payload.honesty.schema === "motionarena.radar.honesty.v1");
  assert.ok(payload.pareto && payload.pareto.views);
  assert.ok(payload.clocks && payload.clocks.zero_leak === true);
  assertParetoViewInvariants(payload.pareto.views.cost, "cost_usd", "bundle:cost");
  assertParetoViewInvariants(payload.pareto.views.time, "latency_ms", "bundle:time");
  assertParetoViewInvariants(payload.pareto.views.cost_x_time2, "cost_x_time2", "bundle:cost_x_time2");

  // preview.html must not contain opacity: 0 pre-hide CSS
  const html = fs.readFileSync(PREVIEW_HTML_PATH, "utf8");
  assert.equal(
    /opacity\s*:\s*0(?:\s*[;}]|$)/i.test(html),
    false,
    "preview.html must not pre-hide content with opacity: 0"
  );
});
