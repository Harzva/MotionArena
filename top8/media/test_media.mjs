/**
 * MotionArena Top-8 Slice S4 (Media) — Independent Verification Suite
 * Pure Node.js ESM (`node:test` + `node:assert/strict`), zero external npm deps.
 *
 * Run:
 *   node --test ./top8/media/test_media.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  REPLAY_SCHEMA,
  MAX_REPLAY_BYTES,
  UNVERIFIED_WATERMARK,
  DEFAULT_REPO_ROOT,
  FORBIDDEN_NICKNAMES,
  normalizeModelName,
  scrubLegacyNicknames,
  validateReplaySize,
  enforceTierHudPolicy,
  sanitizeReplayForWire,
  formatHudFrame,
  detectHighlights,
  buildCuratedReplaysFromTraces
} from "./highlight-detector.mjs";

import {
  POWER_AXES,
  computeArenaPowerCards,
  assertDewhaledAxes
} from "./arena-power-card.mjs";

import {
  OFFLINE_CONFIG,
  buildDailyTop20Queue,
  buildFfmpegArgs,
  formatShellPreview
} from "./offline-worker-30fps.mjs";

import { createTop8Routes } from "./routes.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const LEADERBOARD_PATH = path.join(REPO_ROOT, "benchmark", "leaderboard.json");
const MEDIA_DATA_PATH = path.join(__dirname, "media_data.js");
const STUDIO_JS_PATH = path.join(REPO_ROOT, "js", "top8-media-studio.js");
const PREVIEW_HTML_PATH = path.join(__dirname, "preview.html");

const EXTRA_FORBIDDEN_NICKNAMES = [
  "DS快版",
  "DS慢版",
  "ds快版",
  "ds慢版",
  "ds-flash",
  "ds-pro",
  "千问Max",
  "千问35B",
  "千问3.7",
  "千问3.8",
  "智谱5.4",
  "智谱GLM-5.4",
  "豆包Pro"
];

const ALL_FORBIDDEN_NICKNAMES = Array.from(
  new Set([...FORBIDDEN_NICKNAMES, ...EXTRA_FORBIDDEN_NICKNAMES])
);

function assertNoLegacyNicknames(value, label) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  for (const nick of ALL_FORBIDDEN_NICKNAMES) {
    assert.equal(
      text.includes(nick),
      false,
      `${label} leaked forbidden legacy nickname "${nick}"`
    );
  }
}

function assertNoDollarAnywhere(value, label) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  assert.equal(/\$/g.test(text), false, `${label} must NOT contain "$" anywhere, got: ${text.slice(0, 240)}`);
}

function makeSyntheticReplay(overrides = {}) {
  return {
    schema: REPLAY_SCHEMA,
    match_id: "mch_synth_test",
    game_id: "gametheory_trilogy",
    rule_semver: "1.0.0",
    tier: "tier0_official",
    seed: 123456,
    verified_official: true,
    cost_hud_allowed: true,
    watermark: null,
    winner_seat: "A",
    seats: [
      {
        seat_id: "A",
        label: "Human",
        model_id: "human",
        reasoning_tier: "human",
        total_cost_usd: 0.0,
        avg_ms_per_step: 450
      },
      {
        seat_id: "B",
        label: "Qwen4-Max (Max)",
        model_id: "Qwen4-Max",
        reasoning_tier: "max",
        total_cost_usd: 0.88,
        avg_ms_per_step: 2600
      }
    ],
    frames: [
      { tick: 1, seat_a_action: "COOPERATE", seat_b_action: "DEFECT", score_a: 0, score_b: 5, win_prob_a: 0.45, cost_a_usd: 0.0, cost_b_usd: 0.12, latency_a_ms: 400, latency_b_ms: 2500, inner_os_b: "open" },
      { tick: 2, seat_a_action: "COOPERATE", seat_b_action: "DEFECT", score_a: 2, score_b: 10, win_prob_a: 0.22, cost_a_usd: 0.0, cost_b_usd: 0.18, latency_a_ms: 420, latency_b_ms: 2400, inner_os_b: "lead" },
      { tick: 3, seat_a_action: "COUNTER", seat_b_action: "COOPERATE", score_a: 9, score_b: 11, win_prob_a: 0.30, cost_a_usd: 0.0, cost_b_usd: 0.22, latency_a_ms: 510, latency_b_ms: 2700, inner_os_b: "steady" },
      { tick: 4, seat_a_action: "TRAP", seat_b_action: "DEFECT", score_a: 20, score_b: 12, win_prob_a: 0.84, cost_a_usd: 0.0, cost_b_usd: 0.20, latency_a_ms: 490, latency_b_ms: 2800, inner_os_b: "shocked" },
      { tick: 5, seat_a_action: "LOCK", seat_b_action: "PASS", score_a: 25, score_b: 12, win_prob_a: 0.91, cost_a_usd: 0.0, cost_b_usd: 0.16, latency_a_ms: 430, latency_b_ms: 2600, inner_os_b: "end" }
    ],
    ...overrides
  };
}

function makeOversizedReplay() {
  const bigPad = "X".repeat(MAX_REPLAY_BYTES + 4096);
  const replay = makeSyntheticReplay({ match_id: "mch_oversized" });
  replay.frames[0].inner_os_b = bigPad;
  return replay;
}

function loadMediaDataInVm() {
  assert.equal(fs.existsSync(MEDIA_DATA_PATH), true, `Missing ${MEDIA_DATA_PATH}`);
  const code = fs.readFileSync(MEDIA_DATA_PATH, "utf8");
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: "media_data.js" });
  assert.ok(sandbox.window.MotionArenaTop8MediaData, "window.MotionArenaTop8MediaData not assigned");
  return sandbox.window.MotionArenaTop8MediaData;
}

async function startTempServer(handler) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const handled = await handler(req, res, url);
    if (!handled) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ handled: false, path: url.pathname }));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

test("highlight-detector: enforces strict 50KB replay cap", () => {
  assert.equal(MAX_REPLAY_BYTES, 50 * 1024);

  const valid = makeSyntheticReplay();
  const validSize = validateReplaySize(valid);
  assert.equal(validSize.ok, true);
  assert.ok(validSize.bytes < MAX_REPLAY_BYTES);

  const oversized = makeOversizedReplay();
  const overSize = validateReplaySize(oversized);
  assert.equal(overSize.ok, false);
  assert.equal(overSize.code, "REPLAY_TOO_LARGE");
  assert.ok(overSize.bytes > MAX_REPLAY_BYTES);

  assert.throws(
    () => detectHighlights(oversized, { strict: true }),
    (err) => err && err.code === "REPLAY_TOO_LARGE" && err.status === 413
  );
  const nonStrict = detectHighlights(oversized, { strict: false });
  assert.equal(nonStrict.ok, false);
  assert.equal(nonStrict.status, 413);
});

test("highlight-detector: locks exact max(|Δwin_prob|) and human_upset on synthetic fixture", () => {
  const replay = makeSyntheticReplay();
  const hl = detectHighlights(replay, { strict: true });

  assert.equal(hl.ok, true);
  assert.equal(hl.peak_swing.tick, 4);
  assert.equal(hl.peak_swing.start_tick, 3);
  assert.equal(hl.peak_swing.end_tick, 5);
  assert.equal(hl.peak_swing.delta_win_prob, 0.54);
  assert.equal(hl.peak_swing.win_prob_before, 0.30);
  assert.equal(hl.peak_swing.win_prob_after, 0.84);
  assert.equal(hl.peak_swing.direction, "toward_seat_a");

  assert.equal(hl.human_upset_detected, true);
  assert.ok(hl.human_upset);
  assert.equal(hl.human_upset.seat_id, "A");
  assert.equal(hl.human_upset.min_human_win_prob, 0.22);
  assert.equal(hl.human_upset.human_won, true);

  const upsetWin = hl.windows.find((w) => w.kind === "human_upset");
  assert.ok(upsetWin, "Expected human_upset window");
  assert.equal(upsetWin.peak_tick, 4);
  assert.equal(upsetWin.start_tick, 3);
  assert.equal(upsetWin.end_tick, 5);
});

test("highlight-detector: locks exact max(|Δwin_prob|) on all curated trace replays", () => {
  const replays = buildCuratedReplaysFromTraces(REPO_ROOT);
  assert.equal(replays.length, 4);

  const ids = new Set(replays.map((r) => r.match_id));
  assert.ok(ids.has("mch_gametheory_tier0_human"));
  assert.ok(ids.has("mch_doudizhu_tier0_mirror"));
  assert.ok(ids.has("mch_arcade_tier1_byok"));
  assert.ok(ids.has("mch_tentacle_tier0_rts"));

  for (const r of replays) {
    assert.equal(r.schema, REPLAY_SCHEMA);
    const bytes = Buffer.byteLength(JSON.stringify(r), "utf8");
    assert.ok(bytes < MAX_REPLAY_BYTES, `${r.match_id} exceeds 50KB (${bytes} bytes)`);
    assertNoLegacyNicknames(r, `curated replay ${r.match_id}`);

    // Compute ground-truth max(|Δwin_prob|) independently
    let expectedMax = -1;
    let expectedTick = r.frames[0].tick;
    for (let i = 1; i < r.frames.length; i++) {
      const d = Math.abs(r.frames[i].win_prob_a - r.frames[i - 1].win_prob_a);
      if (d > expectedMax) {
        expectedMax = d;
        expectedTick = r.frames[i].tick;
      }
    }
    const hl = detectHighlights(r, { strict: true });
    assert.equal(hl.peak_swing.tick, expectedTick, `${r.match_id} peak_tick mismatch`);
    assert.ok(
      Math.abs(hl.peak_swing.delta_win_prob - expectedMax) < 1e-5,
      `${r.match_id} delta_win_prob mismatch: ${hl.peak_swing.delta_win_prob} vs ${expectedMax}`
    );
    assert.ok(hl.windows.length >= 1, `${r.match_id} must yield at least one highlight window`);

    if (r.match_id === "mch_gametheory_tier0_human") {
      assert.equal(hl.human_upset_detected, true);
      assert.ok(hl.windows.some((w) => w.kind === "human_upset"));
    }
  }
});

test("IRON RULE: Tier-1 BYOK and unverified replays strictly block $ cost HUD and stamp watermark", () => {
  const maliciousTier1 = makeSyntheticReplay({
    match_id: "mch_malicious_tier1",
    tier: "tier1_byok",
    verified_official: true, // Spoofed flag — MUST still be blocked because tier !== tier0_official
    cost_hud_allowed: true,
    watermark: null,
    api_key: "sk-should-be-stripped",
    seats: [
      { seat_id: "A", label: "Custom Harness ($9.99)", model_id: "custom-harness", reasoning_tier: "byok", total_cost_usd: 9.99, avg_ms_per_step: 310 },
      { seat_id: "B", label: "DS快版 ($4.20)", model_id: "DS快版", reasoning_tier: "fast", total_cost_usd: 4.20, avg_ms_per_step: 1450 }
    ]
  });
  maliciousTier1.frames[0].inner_os_b = "I spent $1.25 on this move";
  maliciousTier1.frames[0].cost_a_usd = 1.25;
  maliciousTier1.frames[0].cost_b_usd = 2.50;

  const unverifiedTier0 = makeSyntheticReplay({
    match_id: "mch_unverified_tier0",
    tier: "tier0_official",
    verified_official: false,
    cost_hud_allowed: true
  });

  const tier2Local = makeSyntheticReplay({
    match_id: "mch_tier2_local",
    tier: "tier2_local",
    verified_official: false,
    cost_hud_allowed: true
  });

  for (const sample of [maliciousTier1, unverifiedTier0, tier2Local]) {
    const clean = enforceTierHudPolicy(sample);
    assert.equal(clean.cost_hud_allowed, false);
    assert.equal(clean.watermark, UNVERIFIED_WATERMARK);
    assert.equal(clean.hud.show_dollar_hud, false);
    assert.equal(clean.hud.mode, "wall_clock_only");
    assert.equal(clean.hud.cost_label, null);
    assert.equal(clean.hud.watermark, UNVERIFIED_WATERMARK);
    assert.equal("api_key" in clean, false);

    for (const seat of clean.seats) {
      assert.equal(seat.total_cost_usd, null);
    }
    for (const frame of clean.frames) {
      assert.equal(frame.cost_a_usd, null);
      assert.equal(frame.cost_b_usd, null);
      const hudFrame = formatHudFrame(clean, frame.tick);
      assert.equal(hudFrame.cost_hud_allowed, false);
      assert.equal(hudFrame.show_dollar_hud, false);
      assert.equal(hudFrame.cost_a_text, null);
      assert.equal(hudFrame.cost_b_text, null);
      assert.equal(hudFrame.total_cost_text, null);
      assert.equal(hudFrame.watermark, UNVERIFIED_WATERMARK);
      assertNoDollarAnywhere(hudFrame, `formatHudFrame(${sample.match_id}, tick=${frame.tick})`);
    }
    assertNoDollarAnywhere(clean, `sanitized ${sample.match_id}`);
    assertNoLegacyNicknames(clean, `sanitized ${sample.match_id}`);

    const hl = detectHighlights(sample, { strict: true });
    assert.equal(hl.cost_hud_allowed, false);
    assert.equal(hl.watermark, UNVERIFIED_WATERMARK);
    assertNoDollarAnywhere(hl.hud_policy, `hl.hud_policy(${sample.match_id})`);
    for (const w of hl.windows) {
      assertNoDollarAnywhere(w.hud_snapshot, `hl.window(${w.window_id})`);
    }
  }
});

test("Tier-0 official gate allows authoritative $X.XX cost HUD with null watermark", () => {
  const official = enforceTierHudPolicy(makeSyntheticReplay());
  assert.equal(official.cost_hud_allowed, true);
  assert.equal(official.watermark, null);
  assert.equal(official.hud.show_dollar_hud, true);
  assert.equal(official.hud.mode, "official_cost_tick");
  assert.equal(official.hud.watermark, null);
  assert.match(official.hud.cost_label, /^\$\d+\.\d{2}$/);

  const hudTick4 = formatHudFrame(official, 4);
  assert.equal(hudTick4.show_dollar_hud, true);
  assert.equal(hudTick4.watermark, null);
  assert.match(hudTick4.cost_a_text, /^\$\d+\.\d{2}$/);
  assert.match(hudTick4.cost_b_text, /^\$\d+\.\d{2}$/);
  assert.match(hudTick4.total_cost_text, /^\$\d+\.\d{2}$/);
});

test("normalizeModelName & scrubLegacyNicknames remove legacy aliases", () => {
  assert.equal(normalizeModelName("DS快版"), "DeepSeek-V4.1-Flash");
  assert.equal(normalizeModelName("ds-flash"), "DeepSeek-V4.1-Flash");
  assert.equal(normalizeModelName("千问Max"), "Qwen4-Max");
  assert.equal(normalizeModelName("千问35B"), "Qwen4-35B");
  assert.equal(normalizeModelName("gpt-6.3-astra"), "GPT-6.3");
  assert.equal(normalizeModelName("claude-opus-5.5"), "Claude Opus 5.5");
  assertNoLegacyNicknames(scrubLegacyNicknames("DS快版 vs 千问Max vs 千问35B vs 智谱5.4"), "scrubLegacyNicknames");
});

test("arena-power-card: 6 strictly de-whaled axes covering all leaderboard models with drilldown", () => {
  const lb = JSON.parse(fs.readFileSync(LEADERBOARD_PATH, "utf8"));
  const expectedModelCount = lb.leaderboard.length;
  assert.ok(expectedModelCount >= 19, `Expected >= 19 leaderboard models, got ${expectedModelCount}`);

  assert.equal(POWER_AXES.length, 6);
  const res = computeArenaPowerCards(LEADERBOARD_PATH);
  assert.equal(assertDewhaledAxes(res), true);
  assert.equal(res.dewhaled_verified, true);
  assert.equal(res.forbidden_axis_check.has_total_cost_axis, false);
  assert.equal(res.forbidden_axis_check.has_total_token_axis, false);
  assert.equal(res.forbidden_axis_check.has_spend_volume_axis, false);
  assert.equal(res.axis_defs.length, 6);
  assert.equal(res.cards.length, expectedModelCount);

  const axisKeys = res.axis_defs.map((a) => a.key);
  assert.deepEqual(axisKeys, [
    "elo_skill",
    "win_efficiency",
    "peak_latency",
    "comeback_rate",
    "giant_slayer",
    "rule_compliance"
  ]);

  const cardIds = new Set(res.cards.map((c) => c.model_id));
  for (const row of lb.leaderboard) {
    const normId = normalizeModelName(row.model_id);
    assert.ok(cardIds.has(normId), `Missing leaderboard model in cards: ${normId}`);
  }

  for (const card of res.cards) {
    assert.ok(card.power_score >= 0 && card.power_score <= 100);
    assert.equal(Object.keys(card.axes).length, 6);
    for (const [key, ax] of Object.entries(card.axes)) {
      if (ax.has_data) {
        assert.ok(ax.score >= 0 && ax.score <= 100, `${card.model_id}.${key} score out of range`);
      } else {
        assert.equal(ax.score, null, `${card.model_id}.${key} missing data should be null`);
      }
      assert.equal(/total[_ -]?(cost|token|spend)|spend[_ -]?volume|氪金|总花费|总\s*token/i.test(`${ax.key} ${ax.label_zh} ${ax.label_en}`), false);
    }
    assert.ok(card.drilldown && typeof card.drilldown === "object");
    assert.ok(Array.isArray(card.drilldown.notable_upsets));
    assert.ok(Array.isArray(card.drilldown.top_games));
    assert.ok(Array.isArray(card.drilldown.recent_matches));
    assert.ok(card.drilldown.vs_top_tier_record);
  }

  assertNoLegacyNicknames(res, "computeArenaPowerCards output");

  // Confirm assertDewhaledAxes catches forbidden injected axis
  const badResult = structuredClone(res);
  badResult.axis_defs[0].key = "total_spend_volume";
  assert.throws(() => assertDewhaledAxes(badResult), /DEWHALE_CHECK_FAILED/);
});

test("offline-worker-30fps: daily cap 20, dedup + truncation, physical isolation, videotoolbox -r 30, Tier-1 watermark", () => {
  assert.equal(OFFLINE_CONFIG.daily_cap, 20);
  assert.equal(OFFLINE_CONFIG.isolated_from_referee, true);
  assert.equal(OFFLINE_CONFIG.server_cpu_budget_pct, 0);
  assert.equal(OFFLINE_CONFIG.codec, "h264_videotoolbox");
  assert.equal(OFFLINE_CONFIG.target_fps, 30);

  // Feed 27 items including 2 duplicate match_ids -> 25 unique -> capped at 20
  const candidates = [];
  for (let i = 0; i < 25; i++) {
    const isTier1 = i === 0;
    const replay = makeSyntheticReplay({
      match_id: `mch_q_${String(i).padStart(2, "0")}`,
      tier: isTier1 ? "tier1_byok" : "tier0_official",
      verified_official: !isTier1,
      cost_hud_allowed: !isTier1,
      watermark: isTier1 ? UNVERIFIED_WATERMARK : null,
      seats: [
        {
          seat_id: "A",
          label: isTier1 ? "Custom Harness" : "GPT-6.3",
          model_id: isTier1 ? "custom-harness" : "GPT-6.3",
          reasoning_tier: isTier1 ? "byok" : "max",
          total_cost_usd: isTier1 ? null : 0.25,
          avg_ms_per_step: 450
        },
        {
          seat_id: "B",
          label: "Qwen4-Max (Max)",
          model_id: "Qwen4-Max",
          reasoning_tier: "max",
          total_cost_usd: isTier1 ? null : 0.88,
          avg_ms_per_step: 2600
        }
      ]
    });
    const hl = {
      match_id: replay.match_id,
      peak_swing: { tick: 4, start_tick: 3, end_tick: 5, delta_win_prob: 0.1 + i * 0.02 },
      human_upset: i === 0 // Ensure Tier-1 candidate ranks at the top!
    };
    candidates.push({ replay, highlights: hl });
  }
  // Duplicates with lower and higher scores
  candidates.push({
    replay: makeSyntheticReplay({ match_id: "mch_q_05" }),
    highlights: { match_id: "mch_q_05", peak_swing: { tick: 4, start_tick: 3, end_tick: 5, delta_win_prob: 0.01 } }
  });
  candidates.push({
    replay: makeSyntheticReplay({ match_id: "mch_q_01" }),
    highlights: { match_id: "mch_q_01", peak_swing: { tick: 4, start_tick: 3, end_tick: 5, delta_win_prob: 0.99 } }
  });

  const queue = buildDailyTop20Queue(candidates);
  assert.equal(queue.isolated_from_referee, true);
  assert.equal(queue.server_cpu_budget_pct, 0);
  assert.equal(queue.daily_cap, 20);
  assert.equal(queue.candidates_received, 27);
  assert.equal(queue.deduplicated_count, 25);
  assert.equal(queue.queued_count, 20);
  assert.equal(queue.truncated_count, 5);

  const uniqueJobIds = new Set(queue.jobs.map((j) => j.match_id));
  assert.equal(uniqueJobIds.size, 20);

  // Check duplicate mch_q_01 kept the higher score (0.99)
  const q01 = queue.jobs.find((j) => j.match_id === "mch_q_01");
  assert.ok(q01);
  assert.equal(q01.delta_win_prob, 0.99);

  // Check ffmpeg args on every job
  for (const job of queue.jobs) {
    assert.ok(Array.isArray(job.ffmpeg_args));
    const codecIdx = job.ffmpeg_args.indexOf("-c:v");
    assert.ok(codecIdx >= 0 && job.ffmpeg_args[codecIdx + 1] === "h264_videotoolbox");
    const fpsIdx = job.ffmpeg_args.indexOf("-r");
    assert.ok(fpsIdx >= 0 && job.ffmpeg_args[fpsIdx + 1] === "30");
    assert.ok(formatShellPreview(job.ffmpeg_args).includes("h264_videotoolbox"));
  }

  // Check Tier-1 job preserves watermark and forbids $ overlay
  const tier1Job = queue.jobs.find((j) => j.match_id === "mch_q_00");
  assert.ok(tier1Job, "Tier-1 top-ranked candidate should remain in Top-20");
  assert.equal(tier1Job.watermark, UNVERIFIED_WATERMARK);
  assert.equal(tier1Job.cost_hud_allowed, false);
  assert.equal(tier1Job.hud_policy.show_dollar_hud, false);
  assert.equal(tier1Job.hud_policy.forbid_dollar_overlay, true);
  assertNoDollarAnywhere(tier1Job.ffmpeg_args, "Tier-1 job ffmpeg_args");
  assert.ok(tier1Job.ffmpeg_args.some((tok) => tok.includes(UNVERIFIED_WATERMARK)));

  // Direct buildFfmpegArgs check with spoofed Tier-1 job
  const forcedArgs = buildFfmpegArgs({
    match_id: "mch_spoof_t1",
    tier: "tier1_byok",
    verified_official: true,
    cost_hud_allowed: true,
    watermark: null,
    duration_sec: 12
  });
  assert.ok(forcedArgs.includes("h264_videotoolbox"));
  assert.ok(forcedArgs.includes("30"));
  assert.ok(forcedArgs.some((tok) => tok.includes(UNVERIFIED_WATERMARK)));
  assertNoDollarAnywhere(forcedArgs, "forcedArgs Tier-1");
});

test("routes.mjs: createTop8Routes serves all /api/top8/media/* endpoints and ignores unrelated paths", async () => {
  const handler = createTop8Routes({ repoRoot: REPO_ROOT });
  assert.equal(typeof handler, "function");

  const srv = await startTempServer(handler);
  try {
    // Non-matching path must return false -> our wrapper replies 404 { handled: false }
    const nonMatch = await fetch(`${srv.baseUrl}/api/top8/radar/health`);
    assert.equal(nonMatch.status, 404);
    const nonMatchJson = await nonMatch.json();
    assert.equal(nonMatchJson.handled, false);

    // Health
    const healthRes = await fetch(`${srv.baseUrl}/api/top8/media/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.slice, "media");

    // CORS preflight
    const optRes = await fetch(`${srv.baseUrl}/api/top8/media/replays`, { method: "OPTIONS" });
    assert.equal(optRes.status, 204);
    assert.equal(optRes.headers.get("access-control-allow-origin"), "*");

    // Replays list
    const replaysRes = await fetch(`${srv.baseUrl}/api/top8/media/replays`);
    assert.equal(replaysRes.status, 200);
    const replaysBody = await replaysRes.json();
    const list = replaysBody.replays || replaysBody.items || replaysBody;
    assert.ok(Array.isArray(list) && list.length >= 4);
    assertNoLegacyNicknames(replaysBody, "GET /replays");

    // Single replay (Tier-1)
    const t1Res = await fetch(`${srv.baseUrl}/api/top8/media/replays/mch_arcade_tier1_byok`);
    assert.equal(t1Res.status, 200);
    const t1Body = await t1Res.json();
    const t1Replay = t1Body.replay || t1Body;
    assert.equal(t1Replay.cost_hud_allowed, false);
    assert.equal(t1Replay.watermark, UNVERIFIED_WATERMARK);
    assertNoDollarAnywhere(t1Replay, "GET /replays/mch_arcade_tier1_byok");

    // Unknown replay -> 404
    const missRes = await fetch(`${srv.baseUrl}/api/top8/media/replays/mch_does_not_exist`);
    assert.equal(missRes.status, 404);

    // POST /highlights valid Tier-0
    const hlOkRes = await fetch(`${srv.baseUrl}/api/top8/media/highlights`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(makeSyntheticReplay())
    });
    assert.equal(hlOkRes.status, 200);
    const hlOk = await hlOkRes.json();
    assert.equal(hlOk.highlights.peak_swing.tick, 4);
    assert.equal(hlOk.highlights.peak_swing.delta_win_prob, 0.54);
    assert.equal(hlOk.hud_policy.show_dollar_hud, true);

    // POST /highlights Tier-1 spoofing official flags -> strictly sanitized
    const hlT1Res = await fetch(`${srv.baseUrl}/api/top8/media/highlights`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(makeSyntheticReplay({
        tier: "tier1_byok",
        verified_official: true,
        cost_hud_allowed: true
      }))
    });
    assert.equal(hlT1Res.status, 200);
    const hlT1 = await hlT1Res.json();
    assert.equal(hlT1.replay.cost_hud_allowed, false);
    assert.equal(hlT1.replay.watermark, UNVERIFIED_WATERMARK);
    assert.equal(hlT1.hud_policy.show_dollar_hud, false);
    assertNoDollarAnywhere(hlT1.replay, "POST /highlights Tier-1 replay");
    assertNoDollarAnywhere(hlT1.hud_policy, "POST /highlights Tier-1 hud_policy");

    // POST /highlights oversized >50KB -> 413
    const hlBigRes = await fetch(`${srv.baseUrl}/api/top8/media/highlights`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(makeOversizedReplay())
    });
    assert.equal(hlBigRes.status, 413);

    // POST /highlights invalid schema -> 400
    const hlBadRes = await fetch(`${srv.baseUrl}/api/top8/media/highlights`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ schema: "bad", frames: [] })
    });
    assert.equal(hlBadRes.status, 400);

    // GET /power-cards & model filter
    const lbExpectedCount = JSON.parse(fs.readFileSync(LEADERBOARD_PATH, "utf8")).leaderboard.length;
    const pcRes = await fetch(`${srv.baseUrl}/api/top8/media/power-cards`);
    assert.equal(pcRes.status, 200);
    const pc = await pcRes.json();
    assert.equal(pc.axis_defs.length, 6);
    assert.equal(pc.cards.length, lbExpectedCount);
    assertDewhaledAxes(pc);
    assertNoLegacyNicknames(pc, "GET /power-cards");

    const pcFilterRes = await fetch(`${srv.baseUrl}/api/top8/media/power-cards?model=Qwen4-Max`);
    assert.equal(pcFilterRes.status, 200);
    const pcFilter = await pcFilterRes.json();
    assert.equal(pcFilter.cards.length, 1);
    assert.equal(pcFilter.cards[0].model_id, "Qwen4-Max");

    // GET /offline-queue
    const oqRes = await fetch(`${srv.baseUrl}/api/top8/media/offline-queue`);
    assert.equal(oqRes.status, 200);
    const oq = await oqRes.json();
    const queue = oq.queue || oq;
    assert.equal(queue.daily_cap, 20);
    assert.equal(queue.isolated_from_referee, true);
    assert.equal(queue.server_cpu_budget_pct, 0);
    assert.ok(Array.isArray(queue.jobs) && queue.jobs.length >= 1);
  } finally {
    await srv.close();
  }
});

test("media_data.js: parses cleanly in node:vm, enforces Tier-1 iron rule, 6 de-whaled axes, zero legacy nicknames", () => {
  const raw = fs.readFileSync(MEDIA_DATA_PATH, "utf8");
  assert.equal(/^\s*export\s/m.test(raw), false, "media_data.js must not use ESM export syntax");
  assertNoLegacyNicknames(raw, "media_data.js raw text");

  const lbExpectedCount = JSON.parse(fs.readFileSync(LEADERBOARD_PATH, "utf8")).leaderboard.length;
  const data = loadMediaDataInVm();
  assert.equal(data.schema, "motionarena.media_data.v1");
  assert.equal(data.axis_defs.length, 6);
  assert.equal(data.cards.length, lbExpectedCount);
  assertDewhaledAxes({ axis_defs: data.axis_defs, cards: data.cards });

  assert.ok(Array.isArray(data.replays) && data.replays.length >= 4);
  const t1 = data.replays.find((r) => r.tier === "tier1_byok");
  assert.ok(t1, "media_data.js must include a Tier-1 BYOK replay");
  assert.equal(t1.cost_hud_allowed, false);
  assert.equal(t1.verified_official, false);
  assert.equal(t1.watermark, UNVERIFIED_WATERMARK);
  for (const s of t1.seats) assert.equal(s.total_cost_usd, null);
  for (const f of t1.frames) {
    assert.equal(f.cost_a_usd, null);
    assert.equal(f.cost_b_usd, null);
  }
  assertNoDollarAnywhere(t1, "media_data.js Tier-1 replay");

  for (const r of data.replays) {
    const bytes = Buffer.byteLength(JSON.stringify(r), "utf8");
    assert.ok(bytes < MAX_REPLAY_BYTES, `media_data.js replay ${r.match_id} exceeds 50KB`);
    assert.ok(data.highlights_by_match[r.match_id], `Missing highlights_by_match for ${r.match_id}`);
  }

  assert.ok(data.offline_queue);
  assert.equal(data.offline_queue.daily_cap, 20);
  assert.equal(data.offline_queue.isolated_from_referee, true);
  assert.equal(data.offline_queue.server_cpu_budget_pct, 0);
});

test("browser script sanity: js/top8-media-studio.js passes node --check and registers global mount API", () => {
  assert.equal(fs.existsSync(STUDIO_JS_PATH), true, `Missing ${STUDIO_JS_PATH}`);
  assert.equal(fs.existsSync(PREVIEW_HTML_PATH), true, `Missing ${PREVIEW_HTML_PATH}`);

  execFileSync(process.execPath, ["--check", STUDIO_JS_PATH], { stdio: "pipe" });
  const studioCode = fs.readFileSync(STUDIO_JS_PATH, "utf8");
  // Ignore only the runtime LEGACY_EXACT_MAP sanitizer keys when scanning source.
  const studioWithoutSanitizerMap = studioCode.replace(/var LEGACY_EXACT_MAP = \{[\s\S]*?\};/, "");
  assertNoLegacyNicknames(studioWithoutSanitizerMap, "js/top8-media-studio.js (excluding LEGACY_EXACT_MAP)");

  // Minimal DOM/window shim to verify namespace registration cleanly
  const noop = () => {};
  const sandbox = {
    window: {
      MotionArenaTop8MediaData: loadMediaDataInVm(),
      addEventListener: noop,
      removeEventListener: noop,
      matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
      devicePixelRatio: 1
    },
    document: {
      createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop, classList: { add: noop, remove: noop, toggle: noop } }),
      createTextNode: () => ({}),
      head: { appendChild: noop },
      getElementById: () => null,
      addEventListener: noop,
      removeEventListener: noop
    },
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    URL,
    navigator: { clipboard: { writeText: async () => {} } },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: noop
  };
  sandbox.globalThis = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(studioCode, sandbox, { filename: "top8-media-studio.js" });

  assert.ok(sandbox.window.MotionArenaTop8, "window.MotionArenaTop8 missing");
  assert.ok(sandbox.window.MotionArenaTop8.media, "window.MotionArenaTop8.media missing");
  assert.equal(typeof sandbox.window.MotionArenaTop8.media.mount, "function");
  assert.equal(typeof sandbox.window.MotionArenaTop8.media.unmount, "function");
  assert.equal(sandbox.window.MotionArenaTop8.media.version, "1.0.0");

  const previewHtml = fs.readFileSync(PREVIEW_HTML_PATH, "utf8");
  assert.match(previewHtml, /media_data\.js/);
  assert.match(previewHtml, /top8-media-studio\.js/);
  assert.match(previewHtml, /MotionArenaTop8\.media\.mount/);
});
