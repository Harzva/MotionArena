#!/usr/bin/env python3
"""
Unit and integration tests for MotionArena-Bench v1.0 OpenSkill / Plackett-Luce Scorer.

Run from repo root:
    python3 -m unittest benchmark/test_scorer.py
"""

from __future__ import annotations

import json
import math
import re
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
BENCH_DIR = REPO_ROOT / "benchmark"
if str(BENCH_DIR) not in sys.path:
    sys.path.insert(0, str(BENCH_DIR))

import openskill_scorer as scorer  # noqa: E402


def _assert_no_nan_or_inf(tc: unittest.TestCase, obj: Any, path: str = "$") -> None:
    if isinstance(obj, float):
        tc.assertFalse(math.isnan(obj), f"NaN found at {path}")
        tc.assertFalse(math.isinf(obj), f"Inf found at {path}")
    elif isinstance(obj, dict):
        for k, v in obj.items():
            _assert_no_nan_or_inf(tc, v, f"{path}.{k}")
    elif isinstance(obj, list):
        for idx, v in enumerate(obj):
            _assert_no_nan_or_inf(tc, v, f"{path}[{idx}]")


class TestPlackettLuceMath(unittest.TestCase):
    def setUp(self) -> None:
        self.pl = scorer.PurePlackettLuce()

    def test_1v1_win_raises_mu_and_lowers_sigma(self) -> None:
        a = self.pl.rating()
        b = self.pl.rating()
        res = self.pl.rate([[a], [b]], ranks=[1, 2])
        a_new, b_new = res[0][0], res[1][0]

        self.assertGreater(a_new.mu, a.mu)
        self.assertLess(b_new.mu, b.mu)
        self.assertLess(a_new.sigma, a.sigma)
        self.assertLess(b_new.sigma, b.sigma)
        # Symmetry for equal priors
        self.assertAlmostEqual(a_new.mu - 25.0, 25.0 - b_new.mu, places=6)
        self.assertAlmostEqual(a_new.sigma, b_new.sigma, places=6)
        # Elo & conservative rating formulas
        self.assertEqual(a_new.elo, round(1500.0 + (a_new.mu - 25.0) * 40.0, 1))
        self.assertAlmostEqual(a_new.conservative, a_new.mu - 3.0 * a_new.sigma, places=9)

    def test_multiplayer_4p_ranking_order(self) -> None:
        players = [[self.pl.rating()] for _ in range(4)]
        res = self.pl.rate(players, ranks=[1, 2, 3, 4])
        mus = [t[0].mu for t in res]
        sigmas = [t[0].sigma for t in res]

        self.assertGreater(mus[0], mus[1])
        self.assertGreater(mus[1], mus[2])
        self.assertGreater(mus[2], mus[3])
        # Zero-sum mean conservation for equal initial sigmas
        self.assertAlmostEqual(sum(mus) / 4.0, 25.0, places=5)
        for s in sigmas:
            self.assertLess(s, scorer.DEFAULT_SIGMA)

    def test_ties_equal_and_unequal_skill(self) -> None:
        # Equal skill 2-way tie: mu unchanged, sigma still shrinks
        a = self.pl.rating(25.0, scorer.DEFAULT_SIGMA)
        b = self.pl.rating(25.0, scorer.DEFAULT_SIGMA)
        res = self.pl.rate([[a], [b]], ranks=[1, 1])
        self.assertAlmostEqual(res[0][0].mu, 25.0, places=6)
        self.assertAlmostEqual(res[1][0].mu, 25.0, places=6)
        self.assertLess(res[0][0].sigma, a.sigma)
        self.assertLess(res[1][0].sigma, b.sigma)

        # Unequal skill tie: favorite drops, underdog gains (zero-sum)
        strong = self.pl.rating(32.0, 6.0)
        weak = self.pl.rating(18.0, 6.0)
        res2 = self.pl.rate([[strong], [weak]], ranks=[1, 1])
        self.assertLess(res2[0][0].mu, strong.mu)
        self.assertGreater(res2[1][0].mu, weak.mu)
        self.assertAlmostEqual(
            res2[0][0].mu + res2[1][0].mu, strong.mu + weak.mu, places=6
        )

        # Partial ties in 4-player matches: [1, 1, 3, 4], [1, 2, 2, 4], [1, 2, 3, 3], [1, 1, 3, 3], [1, 1, 1, 1]
        for tie_ranks in ([1, 1, 3, 4], [1, 2, 2, 4], [1, 2, 3, 3], [1, 1, 3, 3], [1, 1, 1, 1]):
            p4 = [[self.pl.rating()] for _ in range(4)]
            res4 = self.pl.rate(p4, ranks=tie_ranks)
            mus4 = [t[0].mu for t in res4]
            self.assertAlmostEqual(sum(mus4) / 4.0, 25.0, places=5, msg=f"Zero-sum failed for {tie_ranks}")
            for i in range(4):
                for j in range(i + 1, 4):
                    if tie_ranks[i] == tie_ranks[j]:
                        self.assertAlmostEqual(mus4[i], mus4[j], places=6, msg=f"Tie eq failed for {tie_ranks}")
                    elif tie_ranks[i] < tie_ranks[j]:
                        self.assertGreater(mus4[i], mus4[j], msg=f"Monotonicity failed for {tie_ranks}")

    def test_balanced_asymmetric_1v2_team_rating(self) -> None:
        landlord = self.pl.rating()
        f1 = self.pl.rating()
        f2 = self.pl.rating()
        res = self.pl.rate(
            [[landlord], [f1, f2]],
            ranks=[1, 2],
            weights=[[1.0], [0.5, 0.5]],
        )
        ll_new = res[0][0]
        f1_new, f2_new = res[1][0], res[1][1]
        self.assertGreater(ll_new.mu, landlord.mu)
        self.assertLess(f1_new.mu, f1.mu)
        self.assertAlmostEqual(f1_new.mu, f2_new.mu, places=6)
        self.assertLess(ll_new.sigma, landlord.sigma)
        self.assertLess(f1_new.sigma, f1.sigma)

    def test_extreme_mu_stability(self) -> None:
        titan = self.pl.rating(90.0, 2.0)
        novice = self.pl.rating(-40.0, 8.0)
        res = self.pl.rate([[titan], [novice]], ranks=[2, 1])  # huge upset
        for team in res:
            for r in team:
                self.assertFalse(math.isnan(r.mu))
                self.assertFalse(math.isinf(r.mu))
                self.assertGreater(r.sigma, 0.0)


class TestParetoAndCanonicalization(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.suite = json.loads((BENCH_DIR / "benchmark_suite.v1.json").read_text(encoding="utf-8"))
        cls.canon = scorer.ModelCanonicalizer(cls.suite)

    def test_pareto_frontier_calculation(self) -> None:
        points = [
            {"model_id": "A_cheap_low", "estimated_cost_usd": 0.01, "elo": 1500, "has_token_telemetry": True},
            {"model_id": "B_mid_high", "estimated_cost_usd": 0.02, "elo": 1800, "has_token_telemetry": True},
            {"model_id": "C_dominated", "estimated_cost_usd": 0.03, "elo": 1750, "has_token_telemetry": True},
            {"model_id": "D_pricy_top", "estimated_cost_usd": 0.08, "elo": 2000, "has_token_telemetry": True},
            {"model_id": "E_dominated_tie", "estimated_cost_usd": 0.02, "elo": 1700, "has_token_telemetry": True},
            # Missing telemetry should NOT falsely dominate real token-logged entries
            {"model_id": "F_no_tel", "estimated_cost_usd": 0.0, "elo": 1650, "has_token_telemetry": False},
        ]
        frontier = scorer.compute_pareto_frontier(points)
        self.assertEqual(frontier, ["A_cheap_low", "B_mid_high", "D_pricy_top"])

    def test_canonical_model_normalization(self) -> None:
        cases = {
            "DS快版": "DeepSeek-V4.1-Flash",
            "DS-V4.1-Flash": "DeepSeek-V4.1-Flash",
            "aliyun-token-plan/deepseek-v4.1-flash": "DeepSeek-V4.1-Flash",
            "千问Max": "Qwen4-Max",
            "Qwen 4 Max": "Qwen4-Max",
            "aliyun-token-plan/qwen4-max": "Qwen4-Max",
            "千问35B": "Qwen4-35B",
            "openrouter/qwen/qwen4-35b-a3b": "Qwen4-35B",
            "GPT-6.3 Astra": "GPT-6.3",
            "openrouter/openai/gpt-6.3-astra": "GPT-6.3",
            "Opus 5.5": "Claude Opus 5.5",
            "Gemini 4 Hy": "Gemini-4-Hydrogen",
            "Kimi Pro (Moonshot)": "Kimi-K3.1-Pro",
            "GLM-5.4 (Zhipu)": "GLM-5.4",
            "千问3.8": "Qwen3.8-Max",
            "DS-Pro": "DeepSeek-V4-Pro",
        }
        for raw, expected in cases.items():
            self.assertEqual(self.canon.canonicalize(raw), expected, f"Failed for {raw}")

        self.assertTrue(self.canon.is_non_llm("rule-baseline"))
        self.assertTrue(self.canon.is_non_llm("规则基线"))
        self.assertFalse(self.canon.is_non_llm("Qwen4-Max"))

    def test_sanitize_text_preserves_claude_opus(self) -> None:
        raw = "DS快版 联合 千问Max 围攻 千问35B，最后 Claude Opus 5.5 与 Opus 5.5 同台竞技"
        cleaned = self.canon.sanitize_text(raw)
        self.assertNotIn("DS快版", cleaned)
        self.assertNotIn("千问Max", cleaned)
        self.assertNotIn("千问35B", cleaned)
        self.assertNotIn("Claude Claude Opus 5.5", cleaned)
        self.assertIn("DeepSeek-V4.1-Flash", cleaned)
        self.assertIn("Qwen4-Max", cleaned)
        self.assertIn("Qwen4-35B", cleaned)
        self.assertEqual(cleaned.count("Claude Opus 5.5"), 2)


class TestExtraRunsBenchRunV1Adapter(unittest.TestCase):
    def test_extra_runs_ingestion_isolated(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tpath = Path(tmp)
            run_dir = tpath / "run_smoke"
            run_dir.mkdir()
            trace_file = run_dir / "gametheory_trilogy__seed_101.jsonl"
            lines = [
                {
                    "schema": "motionarena.bench_run.v1",
                    "event": "match_header",
                    "match_id": "smoke_gt_101",
                    "run_id": "smoke-001",
                    "game_id": "gametheory_trilogy",
                    "game_name_zh": "博弈论三部曲",
                    "dimension": "game_theory_cooperation",
                    "arena_mode_id": "ipd",
                    "track": "cross-model",
                    "mode": "mock-smoke",
                    "seed": 101,
                    "timestamp": "2026-12-26T00:00:00Z",
                    "participants": ["千问Max", "DS快版"],
                },
                {
                    "schema": "motionarena.bench_run.v1",
                    "event": "turn",
                    "match_id": "smoke_gt_101",
                    "game_id": "gametheory_trilogy",
                    "seed": 101,
                    "turn": 1,
                    "actor": "千问Max",
                    "model_id": "千问Max",
                    "action": "COOPERATE",
                    "inner_os": "先合作试探 DS快版",
                    "state_summary": "R1 +3",
                    "valid": True,
                    "tokens": 420,
                    "latency_ms": 620,
                },
                {
                    "schema": "motionarena.bench_run.v1",
                    "event": "match_result",
                    "match_id": "smoke_gt_101",
                    "run_id": "smoke-001",
                    "game_id": "gametheory_trilogy",
                    "track": "cross-model",
                    "mode": "mock-smoke",
                    "seed": 101,
                    "timestamp": "2026-12-26T00:00:02Z",
                    "winner": "千问Max",
                    "participants": [
                        {
                            "model_id": "千问Max",
                            "rank": 1,
                            "raw_score": 48,
                            "normalized_score": 92.0,
                            "prompt_tokens": 350,
                            "completion_tokens": 70,
                            "tokens": 420,
                            "avg_latency_ms": 620,
                            "violation_count": 0,
                        },
                        {
                            "model_id": "DS快版",
                            "rank": 2,
                            "raw_score": 31,
                            "normalized_score": 64.0,
                            "prompt_tokens": 300,
                            "completion_tokens": 60,
                            "tokens": 360,
                            "avg_latency_ms": 480,
                            "violation_count": 1,
                        },
                    ],
                },
            ]
            trace_file.write_text(
                "\n".join(json.dumps(x, ensure_ascii=False) for x in lines) + "\n",
                encoding="utf-8",
            )

            out_json = tpath / "leaderboard.json"
            out_js = tpath / "leaderboard_data.js"
            payload = scorer.score_benchmark(
                repo_root=REPO_ROOT,
                suite_path=BENCH_DIR / "benchmark_suite.v1.json",
                traces_dir=REPO_ROOT / "traces",
                extra_runs_dirs=[run_dir],
                out_json=out_json,
                out_js=out_js,
                only_extra_runs=True,
            )

            self.assertTrue(out_json.exists())
            self.assertTrue(out_js.exists())
            self.assertEqual(len(payload["leaderboard"]), 2)
            self.assertEqual(payload["leaderboard"][0]["model_id"], "Qwen4-Max")
            self.assertEqual(payload["leaderboard"][1]["model_id"], "DeepSeek-V4.1-Flash")
            self.assertGreater(payload["leaderboard"][0]["elo"], payload["leaderboard"][1]["elo"])
            js_text = out_js.read_text(encoding="utf-8")
            self.assertIn("window.MOTION_ARENA_LEADERBOARD_DATA =", js_text)
            self.assertNotIn("千问Max", js_text)
            self.assertNotIn("DS快版", js_text)


class TestRealGeneratedLeaderboard(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.suite = json.loads((BENCH_DIR / "benchmark_suite.v1.json").read_text(encoding="utf-8"))
        cls.json_path = BENCH_DIR / "leaderboard.json"
        cls.js_path = BENCH_DIR / "leaderboard_data.js"
        cls.raw_json = cls.json_path.read_text(encoding="utf-8")
        cls.data = json.loads(cls.raw_json)

    def test_zero_nans_and_valid_schema(self) -> None:
        _assert_no_nan_or_inf(self, self.data)
        self.assertEqual(self.data["schema_version"], "1.0")
        self.assertEqual(self.data["suite_id"], "motionarena-bench-v1.0")
        self.assertGreaterEqual(len(self.data["leaderboard"]), 10)
        self.assertEqual(len(self.data["dimensions"]), 6)
        self.assertEqual(len(self.data["games"]), 16)
        self.assertEqual(len(self.data["cross_harness_leaderboard"]), 15)
        self.assertGreaterEqual(len(self.data["matches"]), 50)

    def test_zero_forbidden_nicknames_anywhere(self) -> None:
        for nick in self.suite["forbidden_model_nicknames"]:
            if nick == "Opus 5.5":
                bad = re.findall(r"(?<!Claude )Opus 5\.5", self.raw_json)
                self.assertEqual(len(bad), 0, f"Standalone forbidden nickname {nick!r} found")
            else:
                self.assertNotIn(nick, self.raw_json, f"Forbidden nickname {nick!r} found in leaderboard.json")

        for extra in ("千问3.8", "DS-Pro", "千问4 Max", "千问4 35B"):
            self.assertNotIn(extra, self.raw_json, f"Raw nickname {extra!r} found in leaderboard.json")

    def test_excluded_non_live_traces_not_mixed(self) -> None:
        trace_paths = {m["trace_path"] for m in self.data["matches"]}
        for ex in self.suite["excluded_non_live_traces"]:
            self.assertNotIn(ex["path"], trace_paths)

    def test_every_model_has_6_dimensions_and_16_games_and_valid_match_links(self) -> None:
        dim_ids = {d["id"] for d in self.suite["dimensions"]}
        game_ids = {g["id"] for g in self.suite["games"]}
        match_ids = {m["match_id"] for m in self.data["matches"]}

        for row in self.data["leaderboard"]:
            self.assertEqual(set(row["dimension_scores"].keys()), dim_ids)
            self.assertEqual(set(row["game_scores"].keys()), game_ids)
            self.assertGreaterEqual(row["normalized_score"], 0.0)
            self.assertLessEqual(row["normalized_score"], 100.0)
            self.assertGreaterEqual(row["win_rate"], 0.0)
            self.assertLessEqual(row["win_rate"], 1.0)
            self.assertGreaterEqual(row["violation_rate"], 0.0)
            self.assertLessEqual(row["violation_rate"], 1.0)
            for gid, gs in row["game_scores"].items():
                for mid in gs["match_ids"]:
                    self.assertIn(mid, match_ids, f"Broken match_id {mid} in {row['model_id']}.{gid}")

        # Core 4 models should have broad coverage across dimensions
        by_id = {r["model_id"]: r for r in self.data["leaderboard"]}
        self.assertEqual(by_id["Qwen4-Max"]["dimensions_covered"], 6)
        self.assertEqual(by_id["Qwen4-35B"]["dimensions_covered"], 6)
        self.assertEqual(by_id["GLM-5.4"]["dimensions_covered"], 6)
        self.assertGreaterEqual(by_id["DeepSeek-V4.1-Flash"]["dimensions_covered"], 5)

    def test_track_b_cross_harness_real_data(self) -> None:
        ch = self.data["cross_harness_leaderboard"]
        self.assertEqual(len(ch), 15)
        self.assertEqual(ch[0]["base_model"], "DeepSeek-Flash")
        self.assertEqual(ch[0]["harness"], "react")
        self.assertAlmostEqual(ch[0]["elo"], 1980.0, places=1)
        self.assertTrue(any(e["pareto_optimal"] for e in ch))
        self.assertEqual(len(self.data["cross_harness_by_model"]), 3)
        self.assertEqual(len(self.data["cross_harness_by_paradigm"]), 5)

    def test_offline_js_bundle_matches_json(self) -> None:
        js_raw = self.js_path.read_text(encoding="utf-8")
        prefix = "window.MOTION_ARENA_LEADERBOARD_DATA = "
        idx = js_raw.find(prefix)
        self.assertGreaterEqual(idx, 0)
        body = js_raw[idx + len(prefix) :].strip()
        self.assertTrue(body.endswith(";"))
        parsed = json.loads(body[:-1])
        self.assertEqual(parsed["summary"], self.data["summary"])
        self.assertEqual(len(parsed["leaderboard"]), len(self.data["leaderboard"]))
        self.assertEqual(len(parsed["matches"]), len(self.data["matches"]))


if __name__ == "__main__":
    unittest.main()
