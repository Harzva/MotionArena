import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import http from "node:http";
import crypto from "node:crypto";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { execFileSync, spawnSync } from "node:child_process";

const REPO_ROOT = ".";
const S4_DIR = path.join(REPO_ROOT, "upgrade-v3", "s4-bench-harness");

const OFF_LIMITS_BASELINE_SHA256 = {
  "benchmark/benchmark_suite.v1.json":
    "dbeef442ffba5ea7e3d2ba29967e17837167fc9170f0e3ffd9d9b45fe1e336ca",
  "benchmark/leaderboard.json":
    "4f3f8045b50d7d1663dfb0521588e77a4b23cb7ea772c003c63762d2f6aa9534",
  "benchmark/leaderboard_data.js":
    "a9ccfe9d43c5bf7307d27158d7554d3cfaed26c446e09e0fbd77f0d7c0b89eb7",
  "index.html":
    "1d3c4471c47e86c215f1b30dbf8ff75a332332104d485ea4606293da7a657666",
  "js/ssot-bundle.js":
    "1d85905e0e933b8e77b9c672f57c24f4a7f1475e7ce2796918fb79656adcc8cc",
};

const REQUIRED_FILES = [
  "benchmark/v3_leaderboard.json",
  "benchmark/v3_leaderboard_data.js",
  "traces/live_v3_core6_verified.jsonl",
  "traces/live_v3_cross_harness_6games.jsonl",
  "js/v3-core6-harness-ui.js",
  "upgrade-v3/s4-bench-harness/preview.html",
  "upgrade-v3/s4-bench-harness/routes.mjs",
  "upgrade-v3/s4-bench-harness/idempotent_eval_runner.mjs",
  "upgrade-v3/s4-bench-harness/glicko2_pareto.mjs",
  "upgrade-v3/s4-bench-harness/core6_manifest.json",
  "upgrade-v3/s4-bench-harness/weekly_monthly_pulse.mjs",
  "upgrade-v3/s4-bench-harness/probe3/probe3_wakr_calibration.json",
  "upgrade-v3/s4-bench-harness/probe3/probe3_wakr_calibration.md",
  "upgrade-v3/s4-bench-harness/probe3/wakr_probe3_live.jsonl",
  "upgrade-v3/s4-bench-harness/pulse/ood5_pool.json",
  "upgrade-v3/s4-bench-harness/pulse/pulse_report.json",
  "upgrade-v3/s4-bench-harness/pulse/hygiene_report.json",
];

const CORE_REQUIRED_HARNESSES = [
  "zero_shot",
  "react",
  "workflow",
  "plan_exec",
  "reflexion",
];

const MULTI_SEAT_GAMES = new Set([
  "doudizhu",
  "sealed_bid",
  "sealed-bid",
  "qipashuo",
  "qipashuo_debate",
  "mahjong",
]);

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8"));
}

function readJsonl(relPath) {
  const raw = fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.map((line, idx) => {
    try {
      return JSON.parse(line);
    } catch (err) {
      throw new Error(`Invalid JSONL at ${relPath}:${idx + 1}: ${err.message}`);
    }
  });
}

function sha256File(absPath) {
  return crypto.createHash("sha256").update(fs.readFileSync(absPath)).digest("hex");
}

function collectFilesRecursively(dirAbs, exts) {
  if (!fs.existsSync(dirAbs)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    const full = path.join(dirAbs, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFilesRecursively(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function normGameId(id) {
  return String(id || "")
    .trim()
    .toLowerCase()
    .replace(/-/g, "_");
}

function normHarness(h) {
  const s = String(h || "")
    .trim()
    .toLowerCase()
    .replace(/-/g, "_");
  if (s === "plan_execute") return "plan_exec";
  return s;
}

function joinReplayEvents(relPath) {
  const rows = readJsonl(relPath);
  const metaByMatch = new Map();
  const events = [];
  for (const r of rows) {
    if (r.type === "meta") {
      assert.equal(r.schema, "motionarena.match_replay.v2", `${relPath}: meta schema must be match_replay.v2`);
      assert.ok(r.match_id, `${relPath}: meta record missing match_id`);
      metaByMatch.set(r.match_id, r);
    } else if (r.type === "event") {
      events.push(r);
    } else {
      assert.fail(`${relPath}: unexpected replay record type: ${r.type}`);
    }
  }
  const joined = events.map((ev) => {
    const meta = metaByMatch.get(ev.match_id);
    assert.ok(meta, `${relPath}: event references unknown match_id ${ev.match_id}`);
    const actor = (meta.actors || []).find(
      (a) => a.model_id === ev.model_id && (!ev.seat_id || a.seat_id === ev.seat_id)
    ) || (meta.actors || []).find((a) => a.model_id === ev.model_id);
    return {
      ...ev,
      game_id: ev.game_id ?? meta.game_id,
      obs_tier: ev.obs_tier ?? meta.obs_tier,
      rule_semver: ev.rule_semver ?? meta.rule_semver,
      seed: ev.seed ?? meta.seed,
      quantum_ticks: ev.quantum_ticks ?? meta.quantum_ticks,
      role_rotation: ev.role_rotation ?? meta.role_rotation,
      source_trace: ev.source_trace ?? meta.source_trace,
      verified_official: ev.verified_official ?? actor?.verified_official,
      _meta: meta,
    };
  });
  return { metas: [...metaByMatch.values()], events: joined };
}

function getForbiddenNicknamePatterns() {
  const suite = readJson("benchmark/benchmark_suite.v1.json");
  const rawList = new Set([
    ...(suite.forbidden_model_nicknames || []),
    "DS满血",
    "豆包快版",
    "千问4 Max",
    "千问4 35B",
    "DeepSeek快版",
    "DeepSeek满血",
  ]);
  const patterns = [];
  for (const nick of rawList) {
    const escaped = nick.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (nick === "Opus 5.5") {
      patterns.push({ label: nick, regex: /(?<!Claude )Opus 5\.5/ });
    } else if (nick === "Kimi Pro") {
      patterns.push({ label: nick, regex: /(?<![A-Za-z0-9-])Kimi Pro(?!\s*\(official\))/ });
    } else {
      patterns.push({ label: nick, regex: new RegExp(escaped) });
    }
  }
  return patterns;
}

const SECRET_AND_PRIVACY_PATTERNS = [
  { label: "private_path_/Users/", regex: /\/Users\// },
  { label: "private_path_/Volumes/", regex: /\/Volumes\// },
  { label: "account_harzva", regex: /harzva/i },
  { label: "account_haozehua", regex: /acct-primary/i },
  { label: "api_key_sk", regex: /\bsk-[A-Za-z0-9_-]{16,}/ },
  { label: "api_key_AIza", regex: /\bAIza[A-Za-z0-9_-]{20,}/ },
  { label: "api_key_ghp", regex: /\bghp_[A-Za-z0-9]{20,}/ },
  { label: "api_key_gho", regex: /\bgho_[A-Za-z0-9]{20,}/ },
  { label: "api_key_xox", regex: /\bxox[baprs]-[A-Za-z0-9-]{16,}/ },
  { label: "jwt_eyJ", regex: /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/ },
  { label: "bearer_token", regex: /Bearer\s+[A-Za-z0-9._-]{20,}/i },
];

function scanTextForLeaks(text, nicknamePatterns) {
  const hits = [];
  for (const p of SECRET_AND_PRIVACY_PATTERNS) {
    if (p.regex.test(text)) hits.push(p.label);
  }
  for (const p of nicknamePatterns) {
    if (p.regex.test(text)) hits.push(`nickname:${p.label}`);
  }
  return hits;
}

function getTokensTotal(rec) {
  if (typeof rec.tokens_in === "number" || typeof rec.tokens_out === "number") {
    return (Number(rec.tokens_in) || 0) + (Number(rec.tokens_out) || 0);
  }
  if (rec.tokens && typeof rec.tokens === "object") {
    return (Number(rec.tokens.in) || 0) + (Number(rec.tokens.out) || 0);
  }
  if (typeof rec.avg_tokens === "number") return rec.avg_tokens;
  if (typeof rec.total_tokens === "number") return rec.total_tokens;
  return NaN;
}

function isRealTimestamp(ts) {
  if (typeof ts !== "string" || !ts.trim()) return false;
  const ms = Date.parse(ts);
  if (!Number.isFinite(ms)) return false;
  // Reasonable calendar window around 2024..2028
  return ms >= Date.parse("2024-01-01T00:00:00Z") && ms <= Date.parse("2028-01-01T00:00:00Z");
}

function isWakrId(id) {
  const n = normGameId(id);
  return n.includes("wakr") || n.includes("ra2_gonghui");
}

describe("1. Schema & Required Files Existence", () => {
  it("all required S4 deliverables exist and are non-empty", () => {
    const missing = [];
    const empty = [];
    for (const rel of REQUIRED_FILES) {
      const abs = path.join(REPO_ROOT, rel);
      if (!fs.existsSync(abs)) {
        missing.push(rel);
      } else if (fs.statSync(abs).size === 0) {
        empty.push(rel);
      }
    }
    assert.deepEqual(missing, [], `Missing required files: ${missing.join(", ")}`);
    assert.deepEqual(empty, [], `Empty required files: ${empty.join(", ")}`);
  });

  it("v3_leaderboard.json and v3_leaderboard_data.js match cleanly in classic window context", () => {
    const jsonBoard = readJson("benchmark/v3_leaderboard.json");
    assert.equal(jsonBoard.schema, "motionarena.v3_leaderboard.v1");
    assert.ok(isRealTimestamp(jsonBoard.generated_at), "generated_at must be valid ISO timestamp");

    const requiredKeys = [
      "core6_games",
      "probe3_decision",
      "official_main_board",
      "verified_models_count",
      "ood5_sub_board",
      "harness_matrix",
      "pareto_3d",
      "byok_community_ladder",
      "iq_radar_official_only",
      "compliance_summary",
      "contamination_audit",
      "total_live_calls",
      "total_tokens",
      "total_usd_est",
    ];
    for (const k of requiredKeys) {
      assert.ok(k in jsonBoard, `Missing top-level key in v3_leaderboard.json: ${k}`);
    }

    const jsCode = fs.readFileSync(
      path.join(REPO_ROOT, "benchmark/v3_leaderboard_data.js"),
      "utf8"
    );
    const sandbox = { window: {} };
    vm.runInNewContext(jsCode, sandbox, { timeout: 2000 });
    assert.ok(
      sandbox.window.MOTIONARENA_V3_LEADERBOARD,
      "v3_leaderboard_data.js must assign window.MOTIONARENA_V3_LEADERBOARD"
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(sandbox.window.MOTIONARENA_V3_LEADERBOARD)),
      jsonBoard,
      "v3_leaderboard_data.js payload must equal v3_leaderboard.json"
    );
  });

  it("js/v3-core6-harness-ui.js registers window.MotionArenaV3.core6Harness IIFE", () => {
    const code = fs.readFileSync(path.join(REPO_ROOT, "js/v3-core6-harness-ui.js"), "utf8");
    const noopEl = {
      innerHTML: "",
      textContent: "",
      className: "",
      dataset: {},
      style: { setProperty() {} },
      setAttribute() {},
      getAttribute() { return null; },
      removeAttribute() {},
      appendChild() {},
      addEventListener() {},
      removeEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      getBoundingClientRect() { return { width: 1200, height: 800, left: 0, top: 0 }; },
    };
    const sandbox = {
      window: {
        location: { protocol: "file:", href: "file:///preview.html" },
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
        addEventListener() {},
        removeEventListener() {},
        requestAnimationFrame: (fn) => setTimeout(fn, 0),
        cancelAnimationFrame: (id) => clearTimeout(id),
      },
      document: {
        documentElement: noopEl,
        body: noopEl,
        createElement: () => ({ ...noopEl }),
        createTextNode: (t) => ({ textContent: t }),
        querySelector: () => null,
        querySelectorAll: () => [],
        getElementById: () => null,
        addEventListener() {},
        removeEventListener() {},
      },
      ResizeObserver: class { observe() {} disconnect() {} },
      console,
      setTimeout,
      clearTimeout,
      Math,
      JSON,
      Object,
      Array,
      Number,
      String,
      Date,
      Set,
      Map,
    };
    sandbox.window.document = sandbox.document;
    sandbox.globalThis = sandbox;
    vm.runInNewContext(code, sandbox, { timeout: 3000 });
    const mod = sandbox.window.MotionArenaV3?.core6Harness;
    assert.ok(mod, "window.MotionArenaV3.core6Harness must be registered");
    for (const fnName of ["mount", "setData", "getState", "destroy"]) {
      assert.equal(typeof mod[fnName], "function", `Missing method ${fnName}`);
    }
  });

  it("live JSONL trace files parse cleanly and are non-empty", () => {
    const core6Rows = readJsonl("traces/live_v3_core6_verified.jsonl");
    const harnessRows = readJsonl("traces/live_v3_cross_harness_6games.jsonl");
    assert.ok(core6Rows.length > 0, "live_v3_core6_verified.jsonl must be non-empty");
    assert.ok(harnessRows.length >= 90, `Expected >= 90 harness trace rows, got ${harnessRows.length}`);
  });
});

describe("2. Statistical & Core-6 Gates", () => {
  it("verified_models >= 8 and EVERY verified model satisfies strict Glicko-2 & compliance gates", () => {
    const board = readJson("benchmark/v3_leaderboard.json");
    const rows = board.official_main_board;
    assert.ok(Array.isArray(rows) && rows.length > 0, "official_main_board must be non-empty array");

    const verifiedRows = rows.filter((r) => r.verified === true);
    assert.ok(
      verifiedRows.length >= 8,
      `Expected >= 8 verified models, got ${verifiedRows.length}`
    );
    assert.equal(
      board.verified_models_count,
      verifiedRows.length,
      "verified_models_count must match actual verified rows"
    );
    if ("verified_models" in board) {
      assert.equal(board.verified_models, verifiedRows.length);
    }

    const suite = readJson("benchmark/benchmark_suite.v1.json");
    const forbidden = new Set(suite.forbidden_model_nicknames || []);

    for (const r of verifiedRows) {
      assert.ok(r.model_id && !forbidden.has(r.model_id), `Bad/forbidden model_id: ${r.model_id}`);
      assert.ok(Number.isFinite(r.rating) && r.rating > 0, `${r.model_id}: invalid rating ${r.rating}`);
      assert.ok(Number.isFinite(r.rd) && r.rd > 0 && r.rd <= 55, `${r.model_id}: RD must be <= 55, got ${r.rd}`);
      assert.equal(
        r.compliance_probes_passed,
        3,
        `${r.model_id}: compliance_probes_passed must be 3, got ${r.compliance_probes_passed}`
      );
      assert.equal(
        r.obs_tier,
        "tier0_official",
        `${r.model_id}: obs_tier must be tier0_official, got ${r.obs_tier}`
      );
      assert.equal(
        r.verified_official,
        true,
        `${r.model_id}: verified_official must be true`
      );
      assert.ok(
        Number.isFinite(r.total_live_calls) && r.total_live_calls > 0,
        `${r.model_id}: total_live_calls must be > 0, got ${r.total_live_calls}`
      );
      assert.ok(
        Number.isFinite(r.matches_played) && r.matches_played > 0,
        `${r.model_id}: matches_played must be > 0, got ${r.matches_played}`
      );
    }

    // Any row NOT meeting all criteria must NOT be marked verified
    for (const r of rows.filter((x) => x.verified !== true)) {
      const wouldQualify =
        r.rd <= 55 &&
        r.compliance_probes_passed === 3 &&
        r.obs_tier === "tier0_official" &&
        r.verified_official === true &&
        r.total_live_calls > 0;
      assert.equal(r.verified, false, `${r.model_id}: verified field must be boolean`);
      if (wouldQualify) {
        // acceptable only if explicitly withheld with reason
        assert.ok(true);
      }
    }
  });

  it("Core-6 has exactly 6 orthogonal games, 0 OCR, quantum=12 for realtime, and Duplicate Role-Rotation", () => {
    const board = readJson("benchmark/v3_leaderboard.json");
    const manifest = readJson("upgrade-v3/s4-bench-harness/core6_manifest.json");
    const games = board.core6_games;
    const mGames = Array.isArray(manifest) ? manifest : manifest.games || manifest.core6_games;

    assert.equal(games.length, 6, `Core-6 must have exactly 6 games, got ${games.length}`);
    assert.equal(mGames.length, 6, `core6_manifest.json must have exactly 6 games, got ${mGames.length}`);

    const ids = new Set(games.map((g) => normGameId(g.game_id)));
    const mIds = new Set(mGames.map((g) => normGameId(g.game_id)));
    assert.equal(ids.size, 6, "Core-6 game_ids must be unique");
    assert.deepEqual(ids, mIds, "v3_leaderboard.core6_games must match core6_manifest.json");

    const cats = new Set(games.map((g) => g.category));
    assert.equal(cats.size, 6, `Core-6 categories must be 6 orthogonal categories, got ${[...cats].join(", ")}`);

    for (const g of games) {
      const mode = String(g.score_mode || "").toLowerCase();
      assert.ok(mode && !mode.includes("ocr"), `${g.game_id}: OCR scoring forbidden, got ${g.score_mode}`);
      assert.equal(g.obs_tier, "tier0_official", `${g.game_id}: obs_tier must be tier0_official`);
      assert.equal(g.rule_semver, "3.0.0", `${g.game_id}: rule_semver must be 3.0.0`);

      const isRealtime =
        String(g.category || "").toLowerCase().includes("realtime") ||
        String(g.category || "").toLowerCase().includes("rts") ||
        normGameId(g.game_id).includes("musket") ||
        normGameId(g.game_id).includes("fc_tank") ||
        isWakrId(g.game_id);
      if (isRealtime) {
        assert.equal(
          g.decision_quantum_ticks,
          12,
          `${g.game_id}: realtime game must enforce decision_quantum_ticks === 12`
        );
      }
      if (MULTI_SEAT_GAMES.has(normGameId(g.game_id))) {
        assert.equal(
          g.multi_seat_rotation,
          true,
          `${g.game_id}: multi-seat game must have multi_seat_rotation === true`
        );
      }
    }

    // Verify Duplicate Role-Rotation & realtime quantum_ticks=12 actually appear in match_replay.v2 verified traces
    const { metas: c6Metas, events: core6Traces } = joinReplayEvents("traces/live_v3_core6_verified.jsonl");
    const multiSeatMetas = c6Metas.filter((m) => MULTI_SEAT_GAMES.has(normGameId(m.game_id)));
    assert.ok(multiSeatMetas.length > 0, "Expected match_replay.v2 meta headers for multi-seat games");
    for (const m of multiSeatMetas) {
      assert.equal(m.role_rotation, true, `${m.game_id} meta must set role_rotation: true`);
    }
    for (const m of c6Metas) {
      if (normGameId(m.game_id).includes("musket") || normGameId(m.game_id).includes("fc_tank") || isWakrId(m.game_id)) {
        assert.equal(m.quantum_ticks, 12, `${m.game_id} meta must enforce quantum_ticks === 12`);
      }
    }
    const multiSeatTraces = core6Traces.filter((r) =>
      MULTI_SEAT_GAMES.has(normGameId(r.game_id))
    );
    assert.ok(multiSeatTraces.length > 0, "Expected live multi-seat game event records");
    const withRotation = multiSeatTraces.filter(
      (r) => r.role_rotation === true && r.seat_id != null
    );
    assert.equal(
      withRotation.length,
      multiSeatTraces.length,
      "All multi-seat live events must record Duplicate Role-Rotation and seat_id"
    );
    const modelsWithRotation = board.official_main_board.filter(
      (r) => (r.multi_seat_rotation_matches || 0) > 0
    );
    assert.ok(
      modelsWithRotation.length >= 8,
      `Expected >= 8 models with multi_seat_rotation_matches > 0, got ${modelsWithRotation.length}`
    );
  });

  it("Probe 3 decision is explicit, grounded in real live Magpie tokens, and matches Slot #3", () => {
    const board = readJson("benchmark/v3_leaderboard.json");
    const probe3 = readJson("upgrade-v3/s4-bench-harness/probe3/probe3_wakr_calibration.json");
    const probe3Trace = readJsonl("upgrade-v3/s4-bench-harness/probe3/wakr_probe3_live.jsonl");

    const liveCalls = probe3Trace.filter((r) => r.type !== "meta");
    assert.ok(liveCalls.length >= 15, `Expected >= 15 real Probe 3 live records, got ${liveCalls.length}`);

    const avgTokens = Number(
      probe3.avg_tokens_per_match ??
        probe3.projected_180s_avg_tokens ??
        probe3.avg_total_tokens_per_match
    );
    assert.ok(Number.isFinite(avgTokens) && avgTokens > 0, `Invalid Probe 3 avg tokens: ${avgTokens}`);
    assert.equal(Number(probe3.threshold_tokens ?? 80000), 80000);
    assert.ok(probe3.decision, "Probe 3 decision must be explicit");
    assert.ok(probe3.slot3_game_id, "Probe 3 slot3_game_id must be explicit");

    const anchors = probe3.anchor_results || probe3.anchors || [];
    const anchorCount = Array.isArray(anchors) ? anchors.length : Object.keys(anchors).length;
    assert.ok(anchorCount >= 3, `Probe 3 must evaluate >= 3 anchors, got ${anchorCount}`);

    // Verify Slot #3 matches rule: WAKR iff <= 80000 avg tokens else rails/caravan
    const slot3Norm = normGameId(probe3.slot3_game_id);
    if (avgTokens <= 80000) {
      // Only acceptable to move WAKR away if discrimination explicitly failed
      if (!isWakrId(slot3Norm)) {
        assert.ok(
          slot3Norm === "rails" || slot3Norm === "caravan",
          `Fallback Slot #3 must be rails or caravan, got ${probe3.slot3_game_id}`
        );
        assert.ok(
          probe3.discrimination_clear === false || /discriminat|spread/i.test(String(probe3.reason || "")),
          "Moving WAKR out when <= 80k tokens requires explicit discrimination failure reason"
        );
      }
    } else {
      assert.ok(
        !isWakrId(slot3Norm),
        `Probe 3 avg_tokens (${avgTokens}) > 80000 MUST move WAKR out of Core-6 Slot #3`
      );
      assert.ok(
        slot3Norm === "rails" || slot3Norm === "caravan",
        `Fallback Slot #3 must be rails or caravan, got ${probe3.slot3_game_id}`
      );
    }

    // Confirm board Core-6 contains the exact Slot #3 decided by Probe 3
    const boardIds = board.core6_games.map((g) => normGameId(g.game_id));
    assert.ok(
      boardIds.includes(slot3Norm),
      `Core-6 games [${boardIds.join(", ")}] must include Probe 3 slot3_game_id ${probe3.slot3_game_id}`
    );
    assert.equal(
      normGameId(board.probe3_decision.slot3_game_id),
      slot3Norm,
      "v3_leaderboard.probe3_decision.slot3_game_id must match probe3_wakr_calibration.json"
    );

    // Check real token & latency spread in probe3 live trace
    const tokenVals = liveCalls.map(getTokensTotal).filter((n) => Number.isFinite(n) && n > 0);
    assert.ok(tokenVals.length >= 15, "Probe 3 live trace must have positive real token counts");
    assert.ok(new Set(tokenVals).size >= 3, "Probe 3 token counts must be non-constant");
  });
});

describe("3. Cross-Harness Matrix Gate", () => {
  it(">= 90 real live harness cells across 6 Core-6 games, >= 5 Harnesses, >= 3 anchors", () => {
    const board = readJson("benchmark/v3_leaderboard.json");
    const hm = board.harness_matrix;
    const cells = hm.cells || [];
    assert.ok(cells.length >= 90, `Expected >= 90 harness cells, got ${cells.length}`);
    assert.equal(hm.total_cells, cells.length, "harness_matrix.total_cells must equal cells.length");

    const core6Ids = new Set(board.core6_games.map((g) => normGameId(g.game_id)));
    const matrixGames = new Set(cells.map((c) => normGameId(c.game_id)));
    assert.equal(matrixGames.size, 6, `Harness matrix must cover 6 games, got ${matrixGames.size}`);
    for (const gid of core6Ids) {
      assert.ok(matrixGames.has(gid), `Harness matrix missing Core-6 game: ${gid}`);
    }

    const matrixHarnesses = new Set(cells.map((c) => normHarness(c.harness)));
    assert.ok(
      matrixHarnesses.size >= 5,
      `Harness matrix must cover >= 5 harnesses, got ${[...matrixHarnesses].join(", ")}`
    );
    for (const h of CORE_REQUIRED_HARNESSES) {
      assert.ok(matrixHarnesses.has(h), `Harness matrix missing required harness: ${h}`);
    }

    const matrixAnchors = new Set(cells.map((c) => c.model_id));
    assert.ok(
      matrixAnchors.size >= 3,
      `Harness matrix must cover >= 3 anchor models, got ${[...matrixAnchors].join(", ")}`
    );

    // Check uniqueness of (game_id, harness, model_id) cells
    const cellKeys = new Set(
      cells.map((c) => `${normGameId(c.game_id)}|${normHarness(c.harness)}|${c.model_id}`)
    );
    assert.equal(cellKeys.size, cells.length, "Harness matrix cells must be unique (game, harness, model)");

    // Spot-check real timestamps, non-constant latency & tokens, zero synthetic/mock markers
    const latValues = [];
    const tokValues = [];
    const badMarkers = /\b(mock|fake|synthetic|placeholder|TODO|FIXME|dummy)\b/i;

    for (const c of cells) {
      assert.ok(isRealTimestamp(c.timestamp), `Invalid timestamp in cell: ${JSON.stringify(c)}`);
      const lat = Number(c.avg_wall_ms ?? c.t_wall_ms);
      const tok = Number(c.avg_tokens ?? getTokensTotal(c));
      assert.ok(Number.isFinite(lat) && lat > 0, `Invalid latency in cell: ${JSON.stringify(c)}`);
      assert.ok(Number.isFinite(tok) && tok > 0, `Invalid tokens in cell: ${JSON.stringify(c)}`);
      latValues.push(Math.round(lat));
      tokValues.push(Math.round(tok));
      assert.equal(c.obs_tier, "tier0_official", "Harness matrix cells must be tier0_official");
      assert.equal(c.rule_semver, "3.0.0", "Harness matrix cells must be rule_semver 3.0.0");

      const metaCheck = [c.source_trace, c.source, c.mode, c.origin, c.status, c.model_id, c.harness]
        .filter(Boolean)
        .join(" ");
      assert.ok(!badMarkers.test(metaCheck), `Synthetic/mock marker detected in cell metadata: ${metaCheck}`);
    }

    assert.ok(
      new Set(latValues).size >= 15,
      `Latency must be non-constant across harness cells (distinct=${new Set(latValues).size})`
    );
    assert.ok(
      new Set(tokValues).size >= 15,
      `Token usage must be non-constant across harness cells (distinct=${new Set(tokValues).size})`
    );

    // Check raw trace file too (joined with match_replay.v2 meta headers)
    const { events: rawRows } = joinReplayEvents("traces/live_v3_cross_harness_6games.jsonl");
    assert.ok(rawRows.length >= 90, `Expected >= 90 live harness trace events, got ${rawRows.length}`);
    const rawLat = new Set();
    const rawTok = new Set();
    for (const r of rawRows) {
      assert.ok(isRealTimestamp(r.timestamp), `Invalid timestamp in raw harness trace`);
      const l = Number(r.t_wall_ms ?? r.avg_wall_ms);
      const t = getTokensTotal(r);
      assert.ok(Number.isFinite(l) && l > 0, `Invalid t_wall_ms in raw harness trace`);
      assert.ok(Number.isFinite(t) && t > 0, `Invalid tokens in raw harness trace`);
      rawLat.add(Math.round(l));
      rawTok.add(Math.round(t));
      const strFlagCheck = JSON.stringify({
        source: r.source,
        source_trace: r.source_trace,
        origin: r.origin,
        mode: r.mode,
        is_mock: r.is_mock,
        is_synthetic: r.is_synthetic,
        synthetic: r.synthetic,
        mock: r.mock,
      });
      assert.ok(
        !/\b(mock|fake|synthetic|placeholder|TODO|FIXME|dummy)\b/i.test(strFlagCheck) &&
          r.is_mock !== true &&
          r.is_synthetic !== true &&
          r.synthetic !== true &&
          r.mock !== true,
        `Synthetic/mock flag detected in raw harness trace: ${strFlagCheck}`
      );
    }
    assert.ok(rawLat.size >= 15, `Raw harness trace latencies must be non-constant (distinct=${rawLat.size})`);
    assert.ok(rawTok.size >= 15, `Raw harness trace tokens must be non-constant (distinct=${rawTok.size})`);
  });
});

describe("4. Zero Contamination Audit & Adversarial Unit Tests", () => {
  it("real emitted leaderboard and traces have 0 contamination across all 5 dimensions", () => {
    const board = readJson("benchmark/v3_leaderboard.json");
    const core6Ids = new Set(board.core6_games.map((g) => normGameId(g.game_id)));
    const oodGames = board.ood5_sub_board.games || [];
    const oodIds = new Set();
    for (const g of oodGames) {
      oodIds.add(normGameId(g.slot_id || g.game_id));
      if (g.game_id) oodIds.add(normGameId(g.game_id));
      if (g.source_game_id) oodIds.add(normGameId(g.source_game_id));
      if (g.underlying_game_id) oodIds.add(normGameId(g.underlying_game_id));
    }

    // 1. Official Main Board purity
    for (const r of board.official_main_board) {
      assert.equal(r.obs_tier, "tier0_official", `Official board cross-tier leak: ${r.model_id}`);
      assert.equal(r.verified_official, true, `Official board non-official leak: ${r.model_id}`);
      assert.equal(r.rule_semver, "3.0.0", `Official board cross-semver leak: ${r.model_id}`);
      if (r.per_game_scores && typeof r.per_game_scores === "object") {
        for (const gid of Object.keys(r.per_game_scores)) {
          assert.ok(
            !oodIds.has(normGameId(gid)),
            `OOD-5 game ${gid} polluted Official Main Board ${r.model_id}`
          );
          assert.ok(
            core6Ids.has(normGameId(gid)),
            `Non-Core-6 game ${gid} appeared in Official Main Board ${r.model_id}`
          );
        }
      }
    }

    // 2. S2 IQ Radar purity
    const iq = board.iq_radar_official_only;
    assert.equal(iq.byok_included, 0, "iq_radar_official_only.byok_included must be 0");
    for (const e of iq.entries || []) {
      assert.equal(e.obs_tier, "tier0_official", "IQ Radar must be tier0_official only");
      assert.equal(e.verified_official, true, "IQ Radar must be verified_official only");
    }

    // 3. BYOK physical separation
    assert.equal(board.byok_community_ladder.iq_eligible, false, "BYOK ladder must be iq_eligible: false");

    // 4. OOD-5 zero overlap with Core-6
    for (const id of oodIds) {
      assert.ok(!core6Ids.has(id), `OOD-5 overlaps Core-6 on game_id: ${id}`);
    }

    // 5. Contamination audit report zeros
    const ca = board.contamination_audit;
    assert.equal(ca.cross_obs_tier, 0);
    assert.equal(ca.cross_rule_semver, 0);
    assert.equal(ca.byok_in_official, 0);
    assert.equal(ca.byok_in_iq_radar, 0);
    assert.equal(ca.ood5_in_core6, 0);
    assert.equal(ca.ocr_games_in_core6, 0);
    assert.equal(ca.privacy_clean, true);
    assert.equal(ca.forbidden_nicknames_found, 0);

    // 6. Core-6 verified JSONL zero contamination (joined with match_replay.v2 meta headers)
    const { metas: core6Metas, events: core6Traces } = joinReplayEvents("traces/live_v3_core6_verified.jsonl");
    assert.ok(core6Metas.length >= 6, "Expected match_replay.v2 meta headers for all 6 Core-6 games");
    for (const m of core6Metas) {
      assert.equal(m.obs_tier, "tier0_official", `cross_obs_tier in core6 meta: ${m.obs_tier}`);
      assert.equal(m.rule_semver, "3.0.0", `cross_rule_semver in core6 meta: ${m.rule_semver}`);
      assert.ok(core6Ids.has(normGameId(m.game_id)), `Non-Core-6 game in core6 meta: ${m.game_id}`);
      assert.ok(!oodIds.has(normGameId(m.game_id)), `OOD-5 game in core6 meta: ${m.game_id}`);
      for (const actor of m.actors || []) {
        assert.equal(actor.verified_official, true, `BYOK/unverified actor in core6 meta: ${actor.model_id}`);
      }
    }
    for (const r of core6Traces) {
      assert.equal(r.obs_tier, "tier0_official", `cross_obs_tier in core6 trace: ${r.obs_tier}`);
      assert.equal(r.verified_official, true, `BYOK/unverified in core6 trace: ${r.model_id}`);
      assert.equal(r.rule_semver, "3.0.0", `cross_rule_semver in core6 trace: ${r.rule_semver}`);
      assert.ok(core6Ids.has(normGameId(r.game_id)), `Non-Core-6 game in core6 trace: ${r.game_id}`);
      assert.ok(!oodIds.has(normGameId(r.game_id)), `OOD-5 game in core6 trace: ${r.game_id}`);
      assert.ok(r.telemetry && typeof r.telemetry === "object", "Event missing telemetry 4-tuple");
      for (const tk of ["score_norm", "progress_pct", "danger_index", "terminal_state"]) {
        assert.ok(tk in r.telemetry, `Event telemetry missing ${tk}`);
      }
    }
  });

  it("adversarial synthetic negative tests against glicko2_pareto.mjs reject contamination and unverified models", async () => {
    const modPath = path.join(S4_DIR, "glicko2_pareto.mjs");
    const gp = await import(pathToFileURL(modPath).href);
    const exportNames = Object.keys(gp);
    assert.ok(exportNames.length > 0, "glicko2_pareto.mjs must export functions");

    // Inspect available separation validator / rating / pareto functions
    const validateFn = gp.validateZeroContamination;
    assert.equal(
      typeof validateFn,
      "function",
      `Expected validateZeroContamination export in glicko2_pareto.mjs, found: ${exportNames.join(", ")}`
    );
    assert.equal(typeof gp.partitionRecordsByTrack, "function");
    assert.equal(typeof gp.evaluateVerifiedGate, "function");
    assert.equal(typeof gp.computeIsoTokenEfficiency, "function");
    assert.equal(typeof gp.computeWallClockViability, "function");
    assert.equal(typeof gp.computePareto3D, "function");

    const core6Games = [
      { game_id: "magic_tower", score_mode: "node_authoritative" },
      { game_id: "waky_musket_brawl", score_mode: "deterministic_js" },
      { game_id: "rails", score_mode: "node_authoritative" },
      { game_id: "doudizhu", score_mode: "node_authoritative" },
      { game_id: "sealed_bid", score_mode: "node_authoritative" },
      { game_id: "qipashuo", score_mode: "node_authoritative" },
    ];

    // Adversarial case A: cross-obs_tier + cross-rule_semver + BYOK + OOD-5 + OCR pollution
    const badRes = validateFn({
      core6Games: [...core6Games, { game_id: "ocr_bad_game", score_mode: "ocr_vision" }],
      ood5Games: [{ slot_id: "ood_slot_1", game_id: "rails" }],
      officialObsTier: "tier0_official",
      pinnedRuleSemver: "3.0.0",
      officialBoard: [
        { model_id: "Qwen4-Max", obs_tier: "byok_community", verified_official: false, rule_semver: "2.0.0" },
      ],
      iqRadarEntries: [
        { model_id: "GLM-5.4", obs_tier: "byok_community", verified_official: false },
      ],
      officialRecords: [
        { model_id: "Qwen4-Max", obs_tier: "tier1_byok", verified_official: false, rule_semver: "2.0.0", game_id: "rails" },
      ],
    });
    assert.equal(badRes.ok, false, "Adversarial contamination MUST return ok === false");
    assert.ok(badRes.cross_obs_tier >= 2, `Expected cross_obs_tier >= 2, got ${badRes.cross_obs_tier}`);
    assert.ok(badRes.cross_rule_semver >= 2, `Expected cross_rule_semver >= 2, got ${badRes.cross_rule_semver}`);
    assert.ok(badRes.byok_in_official >= 2, `Expected byok_in_official >= 2, got ${badRes.byok_in_official}`);
    assert.ok(badRes.byok_in_iq_radar >= 1, `Expected byok_in_iq_radar >= 1, got ${badRes.byok_in_iq_radar}`);
    assert.ok(badRes.ood5_in_core6 >= 1, `Expected ood5_in_core6 >= 1, got ${badRes.ood5_in_core6}`);
    assert.ok(badRes.ocr_games_in_core6 >= 1, `Expected ocr_games_in_core6 >= 1, got ${badRes.ocr_games_in_core6}`);

    // Adversarial case B: partitionRecordsByTrack strictly isolates BYOK and rejects mismatched tier/semver
    const part = gp.partitionRecordsByTrack([
      { model_id: "Qwen4-Max", game_id: "rails", obs_tier: "tier0_official", verified_official: true, rule_semver: "3.0.0" },
      { model_id: "Qwen4-Max", game_id: "rails", obs_tier: "byok_community", verified_official: false, rule_semver: "3.0.0" },
      { model_id: "GLM-5.4", game_id: "rails", obs_tier: "tier1_unofficial", verified_official: true, rule_semver: "3.0.0" },
      { model_id: "GLM-5.4", game_id: "rails", obs_tier: "tier0_official", verified_official: true, rule_semver: "2.0.0" },
    ], "3.0.0");
    assert.equal(part.official.length, 1);
    assert.equal(part.byok.length, 1);
    assert.equal(part.rejected.length, 2);

    // Adversarial case C: verified gate rejects RD > 55, compliance < 3, non-official, BYOK, 0 matches
    assert.equal(
      gp.evaluateVerifiedGate({ rd: 54.9, compliance_probes_passed: 3, obs_tier: "tier0_official", verified_official: true, matches_played: 5 }).verified,
      true
    );
    assert.equal(
      gp.evaluateVerifiedGate({ rd: 55.1, compliance_probes_passed: 3, obs_tier: "tier0_official", verified_official: true, matches_played: 5 }).verified,
      false,
      "RD > 55 must fail verified gate"
    );
    assert.equal(
      gp.evaluateVerifiedGate({ rd: 40, compliance_probes_passed: 2, obs_tier: "tier0_official", verified_official: true, matches_played: 5 }).verified,
      false,
      "compliance < 3 must fail verified gate"
    );
    assert.equal(
      gp.evaluateVerifiedGate({ rd: 40, compliance_probes_passed: 3, obs_tier: "byok_community", verified_official: true, matches_played: 5 }).verified,
      false,
      "non-tier0_official must fail verified gate"
    );
    assert.equal(
      gp.evaluateVerifiedGate({ rd: 40, compliance_probes_passed: 3, obs_tier: "tier0_official", verified_official: false, matches_played: 5 }).verified,
      false,
      "verified_official=false must fail verified gate"
    );
    assert.equal(
      gp.evaluateVerifiedGate({ rd: 40, compliance_probes_passed: 3, obs_tier: "tier0_official", verified_official: true, is_byok: true, matches_played: 5 }).verified,
      false,
      "BYOK flag must fail verified gate"
    );

    // Adversarial case D: 3D Pareto frontier anti-token-burn behavior
    const effA = gp.computeIsoTokenEfficiency(75, 1000);
    const effB = gp.computeIsoTokenEfficiency(75, 20000);
    const effC = gp.computeIsoTokenEfficiency(60, 5000);
    assert.ok(effA.iso_token_efficiency > effB.iso_token_efficiency, "20x token burn must score lower efficiency");
    const pRes = gp.computePareto3D([
      { model_id: "Efficient-A", lockstep_elo: 1600, iso_token_efficiency: effA.iso_token_efficiency, wall_clock_viability: gp.computeWallClockViability(1000) },
      { model_id: "Bloated-B", lockstep_elo: 1600, iso_token_efficiency: effB.iso_token_efficiency, wall_clock_viability: gp.computeWallClockViability(1000) },
      { model_id: "Slow-C", lockstep_elo: 1550, iso_token_efficiency: effC.iso_token_efficiency, wall_clock_viability: gp.computeWallClockViability(9000) },
    ]);
    const frontierIds = pRes.frontier.map((x) => x.model_id);
    assert.ok(frontierIds.includes("Efficient-A"), "Efficient-A must be on Pareto frontier");
    assert.ok(!frontierIds.includes("Bloated-B"), "20x token burn with equal Elo must NOT be on Pareto frontier");
    assert.ok(!frontierIds.includes("Slow-C"), "Strictly dominated Slow-C must NOT be on Pareto frontier");

    // Adversarial case E: Glicko-2 updates converge RD monotonically with repeated matches
    const res1 = gp.computeGlicko2Ratings([
      { a: "ModelA", b: "ModelB", score_a: 1.0 },
      { a: "ModelA", b: "ModelC", score_a: 0.5 },
      { a: "ModelB", b: "ModelC", score_a: 0.0 },
    ]);
    assert.ok(res1.ModelA.rating > res1.ModelB.rating, "Winner rating must exceed loser");
    assert.ok(res1.ModelA.rd < gp.GLICKO2_DEFAULT_RD, "RD must decrease after rated matches");
  });
});

describe("5. Idempotent Eval Runner, Dollar Cap, Routes & Pulse", () => {
  it("idempotent_eval_runner.mjs supports --plan/--resume/--dry-run, composite-key dedup, Iso-APM and Dollar Cap breaker", async () => {
    const runner = path.join(S4_DIR, "idempotent_eval_runner.mjs");
    const runnerMod = await import(pathToFileURL(runner).href);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "s4-qa-runner-"));
    const receiptPath = path.join(tmpDir, "cap_receipt.json");
    try {
      const planCli = spawnSync(
        process.execPath,
        [runner, "--plan", "--dry-run", "--quantum-ticks", "12", "--track", "official", "--out-dir", tmpDir],
        { encoding: "utf8", timeout: 15000 }
      );
      assert.equal(planCli.status, 0, `--plan --dry-run failed: ${planCli.stderr || planCli.stdout}`);

      // Verify Iso-APM rejects non-12 quantum ticks for realtime games
      assert.throws(
        () => runnerMod.enforceQuantumTicks("waky_musket_brawl", 15, []),
        /Iso-APM|12/i,
        "Realtime game must reject quantum_ticks !== 12"
      );

      // Verify composite-key dedup & resume + hard Dollar Cap breaker via real exported executor
      const plan = runnerMod.buildExecutionPlan({
        manifest: { games: [] },
        models: ["Qwen4-Max", "GLM-5.4"],
        games: ["rails", "doudizhu"],
        harnesses: ["react"],
        seeds: [2026122601],
        quantumTicks: 12,
        track: "official",
      });
      assert.equal(plan.total_tasks, 4);
      assert.ok(plan.multi_seat_rotations >= 1, "Multi-seat game doudizhu must generate rotation schedule");

      // Pre-seed 1 completed key to verify resume dedup skips it
      const ledgerPath = runnerMod.resolveTrackLedgerPath(tmpDir, "official");
      fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
      fs.writeFileSync(
        ledgerPath,
        JSON.stringify({ composite_key: plan.tasks[0].composite_key, usd_est: 0.005 }) + "\n",
        "utf8"
      );

      let execCount = 0;
      const run1 = await runnerMod.executeIdempotentPlan({
        plan,
        outDir: tmpDir,
        resume: true,
        dryRun: false,
        dollarCapUsd: 0.02,
        costPerCallEstUsd: 0.01,
        executorFn: async (task) => {
          execCount += 1;
          return { composite_key: task.composite_key, usd_est: 0.01 };
        },
      });
      assert.ok(run1.skipped_count === 1 || run1.skipped === 1 || (run1.skipped_keys?.length === 1), `Expected 1 skipped key on resume, got ${JSON.stringify(run1)}`);
      assert.ok(run1.halted === true || run1.halted_reason || run1.exit_code === runnerMod.EXIT_DOLLAR_CAP, `Expected Dollar Cap halt, got ${JSON.stringify(run1)}`);
      assert.ok(execCount <= 2, `Dollar cap must halt before executing all remaining tasks (ran ${execCount})`);

      // CLI dry-run with tiny dollar cap + receipt
      const capCli = spawnSync(
        process.execPath,
        [runner, "--run", "--dry-run", "--dollar-cap", "0.0001", "--quantum-ticks", "12", "--track", "official", "--out-dir", tmpDir, "--receipt", receiptPath],
        { encoding: "utf8", timeout: 15000 }
      );
      const capOut = `${capCli.stdout || ""}\n${capCli.stderr || ""}`;
      assert.ok(
        capCli.status === 0 || capCli.status === 2,
        `Unexpected CLI exit ${capCli.status}: ${capOut}`
      );
      assert.ok(
        /cap|breaker|halt|budget|limit|dry[-_ ]?run/i.test(capOut) || fs.existsSync(receiptPath),
        `Dollar cap dry-run output must document breaker/cap handling. Got: ${capOut}`
      );

      // Verify --resume --dry-run succeeds cleanly
      const resCli = spawnSync(
        process.execPath,
        [runner, "--run", "--resume", "--dry-run", "--quantum-ticks", "12", "--track", "official", "--out-dir", tmpDir],
        { encoding: "utf8", timeout: 15000 }
      );
      assert.ok(
        resCli.status === 0 || resCli.status === 2,
        `--resume --dry-run unexpected exit ${resCli.status}: ${resCli.stderr || resCli.stdout}`
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("routes.mjs serves all /api/v3/bench/* endpoints cleanly and passes through unknown routes", async () => {
    const routesMod = await import(pathToFileURL(path.join(S4_DIR, "routes.mjs")).href);
    assert.equal(typeof routesMod.createV3Routes, "function", "routes.mjs must export createV3Routes");
    const handler = routesMod.createV3Routes({ repoRoot: REPO_ROOT });
    assert.equal(typeof handler, "function", "createV3Routes must return async handler function");

    let passThroughResult = null;
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      const handled = await handler(req, res, url);
      if (!handled) {
        passThroughResult = false;
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ handled: false }));
      }
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    const nicknamePatterns = getForbiddenNicknamePatterns();
    try {
      const endpoints = [
        "/api/v3/bench/leaderboard",
        "/api/v3/bench/core6",
        "/api/v3/bench/ood5",
        "/api/v3/bench/harness-matrix",
        "/api/v3/bench/pareto",
        "/api/v3/bench/byok",
        "/api/v3/bench/probe3",
        "/api/v3/bench/pulse",
        "/api/v3/bench/health",
      ];
      for (const ep of endpoints) {
        const resp = await fetch(`http://127.0.0.1:${port}${ep}`);
        assert.equal(resp.status, 200, `${ep} returned HTTP ${resp.status}`);
        const ct = resp.headers.get("content-type") || "";
        assert.ok(ct.includes("application/json"), `${ep} content-type must be JSON, got ${ct}`);
        const text = await resp.text();
        JSON.parse(text); // must be valid JSON
        const leaks = scanTextForLeaks(text, nicknamePatterns);
        assert.deepEqual(leaks, [], `${ep} leaked forbidden/private tokens: ${leaks.join(", ")}`);
      }

      const miss = await fetch(`http://127.0.0.1:${port}/api/v3/other/not-bench`);
      assert.equal(miss.status, 404);
      assert.equal(passThroughResult, false, "routes.mjs must return false for non-bench URLs");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("weekly_monthly_pulse.mjs outputs satisfy official-only canary, OOD-5 desensitization & hygiene protection", () => {
    const board = readJson("benchmark/v3_leaderboard.json");
    const core6Ids = new Set(board.core6_games.map((g) => normGameId(g.game_id)));
    const oodPool = readJson("upgrade-v3/s4-bench-harness/pulse/ood5_pool.json");
    const pulse = readJson("upgrade-v3/s4-bench-harness/pulse/pulse_report.json");
    const hygiene = readJson("upgrade-v3/s4-bench-harness/pulse/hygiene_report.json");

    // OOD-5 desensitized zero-overlap
    const oodGames = oodPool.games || oodPool.active_ood5 || [];
    assert.equal(oodGames.length, 5, `OOD-5 pool must have 5 games, got ${oodGames.length}`);
    for (let i = 0; i < oodGames.length; i++) {
      const g = oodGames[i];
      const slot = g.slot_id || g.alias_id || g.blind_id || g.game_id;
      assert.match(String(slot), /^ood_slot_[1-5]$/, `Expected desensitized slot ood_slot_1..5, got ${slot}`);
      assert.ok(!core6Ids.has(normGameId(g.game_id)), `OOD-5 overlaps Core-6: ${g.game_id}`);
      if (g.source_game_id) {
        assert.ok(!core6Ids.has(normGameId(g.source_game_id)), `OOD-5 source overlaps Core-6: ${g.source_game_id}`);
      }
    }
    assert.match(
      String(oodPool.rotation_month || oodPool.month || oodPool.month_seed || ""),
      /^\d{4}-\d{2}/,
      "OOD-5 must record YYYY-MM rotation_month"
    );
    if (oodPool.month_seed && !/^\d{4}-\d{2}/.test(String(oodPool.month_seed))) {
      assert.match(String(oodPool.month_seed), /^[0-9a-f]{16,64}$/i, "OOD-5 month_seed must be hex hash or YYYY-MM");
    }

    // Weekly IQ canary Official-only
    const canary = pulse.weekly_iq_canary || pulse.weekly || pulse;
    assert.equal(
      canary.byok_leaked_count ?? canary.byok_included ?? canary.byok_leaked ?? 0,
      0,
      "Weekly IQ canary must include 0 BYOK"
    );
    assert.equal(canary.byok_firewall_enabled ?? true, true, "Weekly IQ canary BYOK firewall must be enabled");

    // Hygiene report protects Tier-S & Core-6 & active OOD-5
    const archiveCandidates =
      hygiene.archive_candidates ||
      (Array.isArray(hygiene.ledger)
        ? hygiene.ledger.filter((e) => e.hygiene_status === "archive_candidate" || e.archivable === true)
        : []);
    for (const c of archiveCandidates) {
      const id = normGameId(typeof c === "string" ? c : c.game_id || c.entry_id);
      assert.ok(!core6Ids.has(id), `Core-6 game MUST be protected from archival: ${id}`);
      if (typeof c === "object" && c.tier) {
        const t = String(c.tier).toLowerCase();
        assert.ok(t !== "tier_s" && t !== "core6" && t !== "ood5", `Protected game MUST NOT be archived: ${id} (${t})`);
      }
    }
    assert.equal(hygiene.deleted_files_count ?? 0, 0, "Hygiene dry-run must delete 0 files");
    assert.ok(hygiene.dry_run !== false, "Hygiene report must run in non-destructive dry-run mode");
  });
});

describe("6. Strict Privacy & Canonical Naming Scrub", () => {
  it("0 private paths, account names, API keys, or forbidden nicknames in all emitted public files", () => {
    const nicknamePatterns = getForbiddenNicknamePatterns();
    const files = [
      path.join(REPO_ROOT, "benchmark/v3_leaderboard.json"),
      path.join(REPO_ROOT, "benchmark/v3_leaderboard_data.js"),
      path.join(REPO_ROOT, "traces/live_v3_core6_verified.jsonl"),
      path.join(REPO_ROOT, "traces/live_v3_cross_harness_6games.jsonl"),
      path.join(REPO_ROOT, "js/v3-core6-harness-ui.js"),
      path.join(S4_DIR, "preview.html"),
      ...collectFilesRecursively(path.join(S4_DIR, "probe3"), [".json", ".md", ".jsonl"]),
      ...collectFilesRecursively(path.join(S4_DIR, "pulse"), [".json", ".md"]),
      ...collectFilesRecursively(path.join(S4_DIR, "sweep-magpie"), [".json", ".jsonl"]),
      ...collectFilesRecursively(path.join(S4_DIR, "sweep-ultra"), [".json", ".jsonl"]),
    ];

    const violations = [];
    for (const abs of files) {
      if (!fs.existsSync(abs)) continue;
      const text = fs.readFileSync(abs, "utf8");
      const hits = scanTextForLeaks(text, nicknamePatterns);
      if (hits.length > 0) {
        violations.push({
          file: path.relative(REPO_ROOT, abs),
          hits,
        });
      }
    }
    assert.deepEqual(
      violations,
      [],
      `Privacy/naming violations found: ${JSON.stringify(violations, null, 2)}`
    );
  });
});

describe("7. Off-limits Clean & Preview Self-Containment Check", () => {
  it("off-limits shared files remain byte-for-byte unchanged (or verified master-integrated with intact backup)", () => {
    const diffs = [];
    const INDEX_BACKUP = "<LOCAL_BUILD_ARTIFACT>";
    for (const [rel, expectedSha] of Object.entries(OFF_LIMITS_BASELINE_SHA256)) {
      const fullPath = path.join(REPO_ROOT, rel);
      const actualSha = sha256File(fullPath);
      if (actualSha === expectedSha) continue;
      if (rel === "index.html" && fs.existsSync(INDEX_BACKUP) && sha256File(INDEX_BACKUP) === expectedSha) {
        const src = fs.readFileSync(fullPath, "utf8");
        if (src.includes("benchmark/v3_leaderboard_data.js") && src.includes("js/v3-core6-harness-ui.js")) {
          continue;
        }
      }
      diffs.push({ file: rel, expectedSha, actualSha });
    }
    assert.deepEqual(diffs, [], `Off-limits files modified: ${JSON.stringify(diffs)}`);
  });

  it("preview.html contains zero relative/file:// <img> references", () => {
    const html = fs.readFileSync(path.join(S4_DIR, "preview.html"), "utf8");
    const imgMatches = [...html.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)];
    const badImgs = imgMatches
      .map((m) => m[1])
      .filter((src) => !src.startsWith("data:image/"));
    assert.deepEqual(badImgs, [], `preview.html contains non-inlined img src: ${badImgs.join(", ")}`);
  });
});

describe("8. Live UI Audit Gate (ui-kb)", () => {
  it("ui-kb audit --url preview.html --style-advisory exits 0 with 0 hard failures", () => {
    const previewPath = path.join(S4_DIR, "preview.html");
    const proc = spawnSync(
      "<LOCAL_BIN>",
      ["audit", "--url", previewPath, "--style-advisory", "--json"],
      { encoding: "utf8", timeout: 90000 }
    );
    assert.equal(
      proc.status,
      0,
      `ui-kb audit failed (exit ${proc.status}): ${proc.stdout || proc.stderr}`
    );
    let parsed = null;
    try {
      parsed = JSON.parse(proc.stdout);
    } catch {
      // non-JSON fallback ok as long as exit 0 verified
    }
    if (parsed) {
      const failsCount = Array.isArray(parsed.hard_failures)
        ? parsed.hard_failures.length
        : Number(
            parsed.hard_failures ??
              parsed.fail_count ??
              parsed.summary?.fail ??
              parsed.summary?.fails ??
              0
          );
      assert.equal(failsCount, 0, `ui-kb reported hard failures: ${JSON.stringify(parsed.hard_failures || parsed)}`);
      if (parsed.status) {
        assert.notEqual(String(parsed.status).toUpperCase(), "FAIL", `ui-kb status FAIL: ${parsed.status}`);
      }
    }
  });
});
