#!/usr/bin/env python3
"""
Comprehensive integration & invariant tests for MotionArena v2.0 S2:
  - benchmark/trace_normalizer.py
  - benchmark/openskill_scorer.py
  - benchmark/iq_health_scorer.py
  - benchmark/build_ssot_bundle.mjs
  - Generated artifacts: leaderboard.json, leaderboard_data.js,
    data/iq_health.json, js/ssot-bundle.js, data/replays/*.js

Run from repo root:
    python3 -m unittest benchmark/tests/test_scorer_and_iq.py
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
BENCH_DIR = REPO_ROOT / "benchmark"
DATA_DIR = REPO_ROOT / "data"
REPLAYS_DIR = DATA_DIR / "replays"
JS_DIR = REPO_ROOT / "js"
SCHEMAS_DIR = REPO_ROOT / "schemas"
TRACES_DIR = REPO_ROOT / "traces"
RUNS_MAGPIE_DIR = BENCH_DIR / "runs" / "live-20261226-magpie"

if str(BENCH_DIR) not in sys.path:
    sys.path.insert(0, str(BENCH_DIR))

import iq_health_scorer as iq_mod  # noqa: E402
import openskill_scorer as scorer  # noqa: E402
import trace_normalizer as norm  # noqa: E402

CONTRACT_PATH = SCHEMAS_DIR / "ssot.contract.v1.json"
SUITE_PATH = BENCH_DIR / "benchmark_suite.v1.json"
LEADERBOARD_JSON = BENCH_DIR / "leaderboard.json"
LEADERBOARD_JS = BENCH_DIR / "leaderboard_data.js"
IQ_JSON = DATA_DIR / "iq_health.json"
SSOT_BUNDLE_JS = JS_DIR / "ssot-bundle.js"
BUILD_BUNDLE_SCRIPT = BENCH_DIR / "build_ssot_bundle.mjs"

REQUIRED_NEW_TRACE_FILES = [
    "2026-12_ra2_chronodivide_ep02_live_82calls.jsonl",
    "ra2-gonghui-ai-20261226.jsonl",
    "ra2-chronodivide-20261226.jsonl",
    "pvz-4ai-20261226.jsonl",
    "pvz-blind-20261226.jsonl",
    "fc-tank-2ai-coop-20261226.jsonl",
    "fc-tank-coop-20261226.jsonl",
    "musket-brawl-20261226.jsonl",
    "nervous-cat-20261226.jsonl",
]

MANDATORY_PRIVACY_PATTERNS = [
    "/Users/",
    "/Volumes/",
    "harzva",
    "acct-primary",
    "sk-",
    "AIza",
    "Bearer ",
]


def _sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _load_contract_and_suite() -> tuple[dict[str, Any], dict[str, Any]]:
    contract = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))
    suite = json.loads(SUITE_PATH.read_text(encoding="utf-8"))
    return contract, suite


def _collect_forbidden_rules() -> tuple[list[str], list[str]]:
    contract, suite = _load_contract_and_suite()
    privacy = set(MANDATORY_PRIVACY_PATTERNS)
    privacy.update(
        contract.get("honesty_and_topology_invariants", {}).get(
            "privacy_redaction_forbidden_patterns", []
        )
    )
    nicks = set(
        contract.get("honesty_and_topology_invariants", {}).get("forbidden_nicknames", [])
    )
    nicks.update(suite.get("forbidden_model_nicknames", []))
    return sorted(privacy), sorted(nicks)


def _scan_text_violations(text: str, label: str, privacy: list[str], nicks: list[str]) -> list[str]:
    issues: list[str] = []
    unescaped = text.replace("\\/", "/")
    for pat in privacy:
        if pat in unescaped:
            issues.append(f"[PRIVACY:{label}] matched {pat!r}")
    for nick in nicks:
        if nick == "Opus 5.5":
            hits = re.findall(r"(?<!Claude )Opus 5\.5", unescaped)
            if hits:
                issues.append(f"[NICKNAME:{label}] standalone 'Opus 5.5' ({len(hits)}x)")
        elif nick in unescaped:
            issues.append(f"[NICKNAME:{label}] matched {nick!r}")
    return issues


def _assert_no_nan_or_inf(tc: unittest.TestCase, obj: Any, path: str = "$") -> None:
    if isinstance(obj, float):
        tc.assertFalse(math.isnan(obj), f"NaN at {path}")
        tc.assertFalse(math.isinf(obj), f"Inf at {path}")
    elif isinstance(obj, dict):
        for k, v in obj.items():
            _assert_no_nan_or_inf(tc, v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            _assert_no_nan_or_inf(tc, v, f"{path}[{i}]")


def _run_cmd(cmd: list[str], check: bool = True) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        cmd,
        cwd=str(REPO_ROOT),
        text=True,
        capture_output=True,
        check=check,
    )


def _call_eval_iq_state(
    *,
    current_score: float,
    baseline_scores: list[float],
    invalid_count: int,
    total_count: int,
    invalid_action_rate: float | None,
    baseline_p0: float,
    infra_spike: bool,
    version_shifted: bool,
    temp0_confirmed: bool,
    consecutive_windows: int,
) -> dict[str, Any]:
    """Call iq_health_scorer.evaluate_observation_state with exact keyword args."""
    return dict(
        iq_mod.evaluate_observation_state(
            score=current_score,
            baseline_scores=baseline_scores,
            invalid_action_k=invalid_count,
            invalid_action_n=total_count,
            invalid_action_rate=invalid_action_rate,
            baseline_invalid_rate=baseline_p0,
            infra_error_count=5 if infra_spike else 0,
            total_calls=total_count,
            fingerprint="fp-v2" if version_shifted else "fp-v1",
            baseline_fingerprint="fp-v1",
            temp0_confirmed=temp0_confirmed,
            consecutive_windows=consecutive_windows,
        )
    )


class TestDeterminismAcrossAllFourStages(unittest.TestCase):
    def test_bit_identical_determinism_two_consecutive_runs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tpath = Path(tmp)

            # 1. trace_normalizer.py
            n1, n2 = tpath / "norm1.json", tpath / "norm2.json"
            _run_cmd([sys.executable, str(BENCH_DIR / "trace_normalizer.py"), "--out", str(n1)])
            _run_cmd([sys.executable, str(BENCH_DIR / "trace_normalizer.py"), "--out", str(n2)])
            self.assertEqual(_sha256_file(n1), _sha256_file(n2), "trace_normalizer not deterministic")

            # 2. openskill_scorer.py
            l1_json, l1_js = tpath / "lb1.json", tpath / "lb1.js"
            l2_json, l2_js = tpath / "lb2.json", tpath / "lb2.js"
            scorer.score_benchmark(
                repo_root=REPO_ROOT,
                suite_path=SUITE_PATH,
                traces_dir=TRACES_DIR,
                extra_runs_dirs=[RUNS_MAGPIE_DIR] if RUNS_MAGPIE_DIR.exists() else [],
                out_json=l1_json,
                out_js=l1_js,
            )
            scorer.score_benchmark(
                repo_root=REPO_ROOT,
                suite_path=SUITE_PATH,
                traces_dir=TRACES_DIR,
                extra_runs_dirs=[RUNS_MAGPIE_DIR] if RUNS_MAGPIE_DIR.exists() else [],
                out_json=l2_json,
                out_js=l2_js,
            )
            self.assertEqual(_sha256_file(l1_json), _sha256_file(l2_json), "leaderboard.json not deterministic")
            self.assertEqual(_sha256_file(l1_js), _sha256_file(l2_js), "leaderboard_data.js not deterministic")

            # 3. iq_health_scorer.py
            i1, i2 = tpath / "iq1.json", tpath / "iq2.json"
            _run_cmd([sys.executable, str(BENCH_DIR / "iq_health_scorer.py"), "--out", str(i1)])
            _run_cmd([sys.executable, str(BENCH_DIR / "iq_health_scorer.py"), "--out", str(i2)])
            self.assertEqual(_sha256_file(i1), _sha256_file(i2), "iq_health.json not deterministic")

            # 4. build_ssot_bundle.mjs
            b1, r1 = tpath / "bundle1.js", tpath / "replays1"
            b2, r2 = tpath / "bundle2.js", tpath / "replays2"
            _run_cmd([
                "node",
                str(BUILD_BUNDLE_SCRIPT),
                "--leaderboard", str(l1_json),
                "--iq", str(i1),
                "--out-bundle", str(b1),
                "--out-replays", str(r1),
            ])
            _run_cmd([
                "node",
                str(BUILD_BUNDLE_SCRIPT),
                "--leaderboard", str(l2_json),
                "--iq", str(i2),
                "--out-bundle", str(b2),
                "--out-replays", str(r2),
            ])
            self.assertEqual(_sha256_file(b1), _sha256_file(b2), "ssot-bundle.js not deterministic")
            r1_files = sorted(p.name for p in r1.glob("*.js"))
            r2_files = sorted(p.name for p in r2.glob("*.js"))
            self.assertEqual(r1_files, r2_files, "replay shard file sets differ")
            for name in r1_files:
                self.assertEqual(
                    _sha256_file(r1 / name),
                    _sha256_file(r2 / name),
                    f"replay shard {name} not deterministic",
                )


class TestTraceIngestionUidAndSeparation(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.lb = json.loads(LEADERBOARD_JSON.read_text(encoding="utf-8"))
        cls.matches = cls.lb["matches"]

    def test_all_9_new_traces_and_live_magpie_ingested(self) -> None:
        trace_paths_str = " ".join(str(m.get("trace_path", "")) for m in self.matches)
        for fname in REQUIRED_NEW_TRACE_FILES:
            self.assertIn(
                fname,
                trace_paths_str,
                f"New real trace {fname} was NOT ingested into leaderboard.json",
            )
        self.assertIn(
            "live-20261226-magpie",
            trace_paths_str,
            "benchmark/runs/live-20261226-magpie traces were NOT ingested into leaderboard.json",
        )
        # Also confirm unique match_uid on every single match record
        uids = [m.get("match_uid") for m in self.matches]
        self.assertTrue(all(isinstance(u, str) and re.fullmatch(r"[0-9a-f]{16}", u) for u in uids))
        self.assertEqual(len(uids), len(set(uids)), "Duplicate match_uid values found in leaderboard.json")

    def test_filename_independent_match_uid_idempotency(self) -> None:
        src = TRACES_DIR / "nervous-cat-20261226.jsonl"
        self.assertTrue(src.exists())
        with tempfile.TemporaryDirectory() as tmp:
            tpath = Path(tmp)
            copy_a = tpath / "alpha_name.jsonl"
            copy_b = tpath / "completely_different_renamed_copy.jsonl"
            shutil.copy2(src, copy_a)
            shutil.copy2(src, copy_b)

            matches_a = norm.parse_new_trace_file(copy_a)
            matches_b = norm.parse_new_trace_file(copy_b)
            self.assertGreater(len(matches_a), 0)
            uids_a = [m["match_uid"] for m in matches_a]
            uids_b = [m["match_uid"] for m in matches_b]
            self.assertEqual(uids_a, uids_b, "match_uid must be independent of filename")

            # Passing both renamed copies into normalize_extra_traces must deduplicate them
            deduped = norm.normalize_extra_traces(
                repo_root=REPO_ROOT,
                extra_paths=[copy_a, copy_b],
                include_bench_runs=False,
            )
            deduped_uids = [m["match_uid"] for m in deduped if m["match_uid"] in uids_a]
            self.assertEqual(len(deduped_uids), len(set(deduped_uids)), "Duplicate copies were not deduplicated")
            self.assertEqual(sorted(deduped_uids), sorted(uids_a))

    def test_ra2_chronodivide_vs_gonghui_separation_and_hollow_point(self) -> None:
        ra2_cd = [
            m for m in self.matches
            if m.get("game_id") == "rts_ra2_wc3"
        ]
        ra2_gh = [
            m for m in self.matches
            if m.get("game_id") == "ra2_gonghui_webgl"
        ]
        self.assertGreater(len(ra2_cd), 0, "Expected rts_ra2_wc3 matches")
        self.assertGreater(len(ra2_gh), 0, "Expected ra2_gonghui_webgl matches")
        for m in ra2_cd:
            self.assertEqual(m.get("rule_semver"), "1.0.0")
        for m in ra2_gh:
            self.assertEqual(m.get("rule_semver"), "2.0.0")
            self.assertTrue(m.get("hollow_point"), "ra2_gonghui_webgl match must be tagged hollow_point=True")


class TestTopologyIsolationWeightsAndHonesty(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.suite = json.loads(SUITE_PATH.read_text(encoding="utf-8"))
        cls.lb = json.loads(LEADERBOARD_JSON.read_text(encoding="utf-8"))

    def _run_isolated_score(self, matches: list[dict[str, Any]]) -> dict[str, Any]:
        with tempfile.TemporaryDirectory() as tmp:
            tpath = Path(tmp)
            run_dir = tpath / "synthetic_run"
            run_dir.mkdir()
            for idx, m in enumerate(matches):
                tf = run_dir / f"{m['game_id']}_{idx:03d}.jsonl"
                header = {
                    "schema": "motionarena.bench_run.v1",
                    "event": "match_header",
                    "match_id": m["match_id"],
                    "run_id": f"syn-{idx:03d}",
                    "game_id": m["game_id"],
                    "topology": m["topology"],
                    "rule_semver": m.get("rule_semver", "1.0.0"),
                    "track": "cross-model",
                    "mode": "synthetic-test",
                    "seed": m.get("seed", 1000 + idx),
                    "timestamp": m.get("timestamp", f"2026-12-26T00:{idx // 60:02d}:{idx % 60:02d}Z"),
                    "participants": [p["model_id"] for p in m["participants"]],
                }
                result = {
                    "schema": "motionarena.bench_run.v1",
                    "event": "match_result",
                    "match_id": m["match_id"],
                    "run_id": f"syn-{idx:03d}",
                    "game_id": m["game_id"],
                    "topology": m["topology"],
                    "rule_semver": m.get("rule_semver", "1.0.0"),
                    "track": "cross-model",
                    "mode": "synthetic-test",
                    "seed": m.get("seed", 1000 + idx),
                    "timestamp": header["timestamp"],
                    "winner": m.get("winner", m["participants"][0]["model_id"]),
                    "participants": m["participants"],
                }
                lines = [header] + m.get("turns", []) + [result]
                tf.write_text(
                    "\n".join(json.dumps(x, ensure_ascii=False) for x in lines) + "\n",
                    encoding="utf-8",
                )
            out_json = tpath / "lb.json"
            out_js = tpath / "lb.js"
            return scorer.score_benchmark(
                repo_root=REPO_ROOT,
                suite_path=SUITE_PATH,
                traces_dir=TRACES_DIR,
                extra_runs_dirs=[run_dir],
                out_json=out_json,
                out_js=out_js,
                only_extra_runs=True,
            )

    def test_delta_n_eff_is_one_on_4ai_ffa_and_3v3_team(self) -> None:
        # 1x 4-AI FFA (pvz_survival)
        ffa = {
            "match_id": "syn_pvz_ffa_1",
            "game_id": "pvz_survival",
            "topology": "ffa_k",
            "participants": [
                {"model_id": "Qwen4-Max", "rank": 1, "raw_score": 100, "normalized_score": 90.0},
                {"model_id": "GLM-5.4", "rank": 2, "raw_score": 80, "normalized_score": 75.0},
                {"model_id": "Qwen4-35B", "rank": 3, "raw_score": 60, "normalized_score": 60.0},
                {"model_id": "DeepSeek-V4.1-Flash", "rank": 4, "raw_score": 40, "normalized_score": 45.0},
            ],
        }
        r1 = self._run_isolated_score([ffa])
        by_id1 = {r["model_id"]: r for r in r1["leaderboard"]}
        for mid in ("Qwen4-Max", "GLM-5.4", "Qwen4-35B", "DeepSeek-V4.1-Flash"):
            self.assertEqual(by_id1[mid]["n_eff"], 1, f"FFA delta N_eff != 1 for {mid}")
            self.assertEqual(by_id1[mid]["n_adv"], 1)

        # +1x 3v3 Team (nas_waky_musket_brawl) -> delta N_eff === 1 per model (total 2 for overlapping models)
        team = {
            "match_id": "syn_musket_3v3_1",
            "game_id": "nas_waky_musket_brawl",
            "topology": "team_kvk",
            "participants": [
                {"model_id": "Qwen4-Max", "team": "red", "rank": 1, "raw_score": 12, "normalized_score": 85.0},
                {"model_id": "GLM-5.4", "team": "red", "rank": 1, "raw_score": 10, "normalized_score": 85.0},
                {"model_id": "Qwen3.8-Max", "team": "red", "rank": 1, "raw_score": 9, "normalized_score": 85.0},
                {"model_id": "Qwen4-35B", "team": "blue", "rank": 2, "raw_score": 7, "normalized_score": 45.0},
                {"model_id": "DeepSeek-V4.1-Flash", "team": "blue", "rank": 2, "raw_score": 6, "normalized_score": 45.0},
                {"model_id": "Gemini-4-Neon", "team": "blue", "rank": 2, "raw_score": 5, "normalized_score": 45.0},
            ],
        }
        r2 = self._run_isolated_score([ffa, team])
        by_id2 = {r["model_id"]: r for r in r2["leaderboard"]}
        for mid in ("Qwen4-Max", "GLM-5.4", "Qwen4-35B", "DeepSeek-V4.1-Flash"):
            self.assertEqual(by_id2[mid]["n_eff"] - by_id1[mid]["n_eff"], 1, f"3v3 delta N_eff != 1 for {mid}")
        for mid in ("Qwen3.8-Max", "Gemini-4-Neon"):
            self.assertEqual(by_id2[mid]["n_eff"], 1, f"3v3 delta N_eff != 1 for {mid}")

    def test_20_solo_nervous_cat_matches_zero_track_a_pvp_change(self) -> None:
        base_pvp = [
            {
                "match_id": f"syn_base_1v1_{i}",
                "game_id": "qipashuo_debate",
                "topology": "1v1",
                "participants": [
                    {"model_id": "Qwen4-Max", "rank": 1, "raw_score": 60, "normalized_score": 78.0},
                    {"model_id": "GLM-5.4", "rank": 2, "raw_score": 40, "normalized_score": 42.0},
                ],
            }
            for i in range(3)
        ]
        solo_20 = [
            {
                "match_id": f"syn_nervous_cat_{i}",
                "game_id": "nervous_cat",
                "topology": "solo_env",
                "participants": [
                    {"model_id": "Qwen4-Max", "rank": 1, "raw_score": 10 + i, "normalized_score": 88.0},
                ],
            }
            for i in range(20)
        ]
        r_before = self._run_isolated_score(base_pvp)
        r_after = self._run_isolated_score(base_pvp + solo_20)
        b_row = {r["model_id"]: r for r in r_before["leaderboard"]}["Qwen4-Max"]
        a_row = {r["model_id"]: r for r in r_after["leaderboard"]}["Qwen4-Max"]

        self.assertEqual(a_row["elo"], b_row["elo"], "Solo matches changed Track A Elo!")
        self.assertEqual(a_row["glicko2_rating"], b_row["glicko2_rating"], "Solo matches changed Glicko-2 rating!")
        self.assertEqual(a_row["glicko2_rd"], b_row["glicko2_rd"], "Solo matches changed Glicko-2 RD!")
        self.assertEqual(a_row["n_adv"], b_row["n_adv"], "Solo matches incremented n_adv!")
        self.assertEqual(a_row["n_solo_coop"], b_row["n_solo_coop"] + 20)

    def test_coop_fc_tank_shares_score_and_zero_track_a_rd_change(self) -> None:
        base_pvp = [
            {
                "match_id": "syn_base_pvp_coop_check",
                "game_id": "qipashuo_debate",
                "topology": "1v1",
                "participants": [
                    {"model_id": "Qwen4-Max", "rank": 1, "raw_score": 55, "normalized_score": 70.0},
                    {"model_id": "Qwen4-35B", "rank": 2, "raw_score": 45, "normalized_score": 50.0},
                ],
            }
        ]
        coop_matches = [
            {
                "match_id": f"syn_fc_tank_coop_{i}",
                "game_id": "fc_tank_coop",
                "topology": "coop_pve",
                "participants": [
                    {"model_id": "Qwen4-Max", "team": "coop_alpha", "rank": 1, "raw_score": 2500, "normalized_score": 82.0},
                    {"model_id": "Qwen4-35B", "team": "coop_alpha", "rank": 2, "raw_score": 1200, "normalized_score": 54.0},
                ],
            }
            for i in range(4)
        ]
        r_before = self._run_isolated_score(base_pvp)
        r_after = self._run_isolated_score(base_pvp + coop_matches)
        b_map = {r["model_id"]: r for r in r_before["leaderboard"]}
        a_map = {r["model_id"]: r for r in r_after["leaderboard"]}
        for mid in ("Qwen4-Max", "Qwen4-35B"):
            self.assertEqual(a_map[mid]["elo"], b_map[mid]["elo"], f"Co-op changed Elo for {mid}")
            self.assertEqual(a_map[mid]["glicko2_rd"], b_map[mid]["glicko2_rd"], f"Co-op changed Glicko-2 RD for {mid}")
            self.assertEqual(a_map[mid]["n_adv"], b_map[mid]["n_adv"], f"Co-op incremented n_adv for {mid}")
            self.assertEqual(a_map[mid]["n_solo_coop"], 4)
        # Teammates must share team score on fc_tank_coop (never ranked against each other)
        coop_m = [m for m in r_after["matches"] if m["game_id"] == "fc_tank_coop"][0]
        ranks = {p["rank"] for p in coop_m["participants"]}
        scores = {p.get("normalized_score", p.get("score")) for p in coop_m["participants"]}
        self.assertEqual(len(ranks), 1, f"Co-op teammates were ranked against each other: {ranks}")
        self.assertEqual(len(scores), 1, f"Co-op teammates did not share team score: {scores}")

    def test_weight_caps_single_game_25pct_and_coop_10pct(self) -> None:
        # Test compute_capped_composite_score directly via water-filling weight cap invariant
        game_entries = [
            {"game_id": "magic_tower", "score": 100.0, "raw_weight": 0.70, "topology": "ffa_k"},
            {"game_id": "fc_tank_coop", "score": 100.0, "raw_weight": 0.30, "topology": "coop_pve"},
            {"game_id": "tentacle_wars", "score": 20.0, "raw_weight": 0.05, "topology": "ffa_k"},
            {"game_id": "doudizhu", "score": 20.0, "raw_weight": 0.05, "topology": "team_kvk"},
            {"game_id": "moonlit_werewolf", "score": 20.0, "raw_weight": 0.05, "topology": "team_kvk"},
        ]
        score_val, eff_weights = scorer.compute_capped_composite_score(
            game_entries,
            single_game_cap=0.25,
            coop_cap=0.10,
        )
        topologies = {e["game_id"]: e["topology"] for e in game_entries}
        for gid, w in eff_weights.items():
            self.assertLessEqual(w, 0.25 + 1e-6, f"Single-game weight cap exceeded for {gid}: {w}")
        coop_w = sum(w for gid, w in eff_weights.items() if topologies.get(gid) == "coop_pve")
        self.assertLessEqual(coop_w, 0.10 + 1e-6, f"Co-op weight cap exceeded: {coop_w}")
        # With caps (magic_tower<=0.25, fc_tank_coop<=0.10, remaining >=0.65 at score 20):
        # composite MUST be <= 0.25*100 + 0.10*100 + 0.65*20 = 48.0!
        self.assertLessEqual(score_val, 48.0 + 0.5, f"Uncapped composite detected: {score_val}")

    def test_unrated_folding_under_10_matches(self) -> None:
        self.assertEqual(scorer.classify_sample_band(0, 350.0, 0)["sample_band"], "UNRATED")
        self.assertTrue(scorer.classify_sample_band(0, 350.0, 0)["unrated_folded"])
        self.assertEqual(scorer.classify_sample_band(9, 50.0, 5)["sample_band"], "UNRATED")
        self.assertTrue(scorer.classify_sample_band(9, 50.0, 5)["unrated_folded"])
        self.assertEqual(scorer.classify_sample_band(10, 120.0, 4)["sample_band"], "PROVISIONAL")
        self.assertFalse(scorer.classify_sample_band(10, 120.0, 4)["unrated_folded"])
        self.assertTrue(scorer.classify_sample_band(10, 120.0, 2)["unrated_folded"])
        self.assertEqual(scorer.classify_sample_band(24, 50.0, 4)["sample_band"], "PROVISIONAL")
        self.assertEqual(scorer.classify_sample_band(25, 65.0, 4)["sample_band"], "VERIFIED")
        self.assertEqual(scorer.classify_sample_band(25, 66.0, 4)["sample_band"], "PROVISIONAL")

        for row in self.lb["leaderboard"]:
            if row["n_adv"] < 10:
                self.assertEqual(row["sample_band"], "UNRATED", row["model_id"])
                self.assertTrue(row["unrated_folded"], f"{row['model_id']} should be folded")
            if row["unrated_folded"]:
                self.assertTrue(
                    row["n_adv"] < 10 or row["dimensions_covered"] < 3,
                    f"Unexpected fold on {row['model_id']}",
                )
        # Top-8 podium (eligible non-folded rows) must never contain UNRATED
        podium = [r for r in self.lb["leaderboard"] if not r["unrated_folded"]][:8]
        for r in podium:
            self.assertNotEqual(r["sample_band"], "UNRATED")
            self.assertGreaterEqual(r["n_adv"], 10)

    def test_invalid_infra_excluded_vs_invalid_model_action_counted(self) -> None:
        # Classify status directly via trace_normalizer
        self.assertEqual(norm.classify_turn_status({"http_status": 429, "error": "rate_limit"}), "INVALID_INFRA")
        self.assertEqual(norm.classify_turn_status({"http_status": 503, "error": "upstream timeout"}), "INVALID_INFRA")
        self.assertEqual(norm.classify_turn_status({"error": "timeout"}), "INVALID_INFRA")
        self.assertEqual(norm.classify_turn_status({"http_status": 200, "valid": False, "error": "illegal move"}), "INVALID_MODEL_ACTION")

        # Integration check: INVALID_INFRA match must NOT change Elo or N_eff;
        # INVALID_MODEL_ACTION violation must count in illegal_action_rate & violation_rate.
        base_1v1 = {
            "match_id": "syn_status_base",
            "game_id": "qipashuo_debate",
            "topology": "1v1",
            "participants": [
                {"model_id": "Qwen4-Max", "rank": 1, "raw_score": 55, "normalized_score": 70.0, "violation_count": 0},
                {"model_id": "GLM-5.4", "rank": 2, "raw_score": 45, "normalized_score": 50.0, "violation_count": 0},
            ],
        }
        infra_match = {
            "match_id": "syn_status_infra",
            "game_id": "qipashuo_debate",
            "topology": "1v1",
            "participants": [
                {"model_id": "Qwen4-Max", "rank": 1, "raw_score": 50, "normalized_score": 50.0, "invalid_infra_count": 3, "status": "INVALID_INFRA"},
                {"model_id": "GLM-5.4", "rank": 2, "raw_score": 0, "normalized_score": 0.0, "invalid_infra_count": 3, "status": "INVALID_INFRA"},
            ],
        }
        action_err_match = {
            "match_id": "syn_status_action_err",
            "game_id": "qipashuo_debate",
            "topology": "1v1",
            "participants": [
                {"model_id": "Qwen4-Max", "rank": 1, "raw_score": 60, "normalized_score": 80.0, "invalid_action_count": 0, "violation_count": 0},
                {"model_id": "GLM-5.4", "rank": 2, "raw_score": 10, "normalized_score": 10.0, "invalid_action_count": 2, "violation_count": 2},
            ],
        }
        r_base = self._run_isolated_score([base_1v1])
        r_infra = self._run_isolated_score([base_1v1, infra_match])
        b_qwen = {r["model_id"]: r for r in r_base["leaderboard"]}["Qwen4-Max"]
        i_qwen = {r["model_id"]: r for r in r_infra["leaderboard"]}["Qwen4-Max"]
        self.assertEqual(i_qwen["elo"], b_qwen["elo"])
        self.assertEqual(i_qwen["n_eff"], b_qwen["n_eff"])

        r_act = self._run_isolated_score([base_1v1, action_err_match])
        a_glm = {r["model_id"]: r for r in r_act["leaderboard"]}["GLM-5.4"]
        self.assertGreater(a_glm["illegal_action_rate"], 0.0)
        self.assertLessEqual(a_glm["illegal_action_rate"], 1.0)
        self.assertGreaterEqual(a_glm["invalid_action_count"], 2)


class TestDualFailClosedPrivacyAndAliasGates(unittest.TestCase):
    def test_unknown_alias_fails_closed(self) -> None:
        with self.assertRaises(norm.AliasValidationError):
            norm.validate_model_alias("totally-fake-mystery-model-9000")

    def test_privacy_leak_fails_closed_normalizer_and_bundle_builder(self) -> None:
        for bad_sample in (
            "/Users/someone/secret.txt",
            "<LOCAL_STORAGE>",
            "account=harzva",
            "user=acct-primary",
            "key=sk-1234567890abcdef",
            "key=AIzaSyDummyKey12345",
            "Authorization: Bearer abc.def.ghi",
        ):
            with self.assertRaises(norm.PrivacyLeakError, msg=f"Did not reject {bad_sample}"):
                norm.verify_no_privacy_leaks({"cot": bad_sample})

        # Verify build_ssot_bundle.mjs also exits non-zero on privacy leak or forbidden nickname
        with tempfile.TemporaryDirectory() as tmp:
            tpath = Path(tmp)
            tainted_iq = tpath / "iq_tainted.json"
            out_b = tpath / "bundle.js"
            out_r = tpath / "replays"
            base_iq = json.loads(IQ_JSON.read_text(encoding="utf-8"))
            base_iq["alerts"] = [{"model_id": "Qwen4-Max", "message": "leak /Users/alice/key"}]
            tainted_iq.write_text(json.dumps(base_iq, ensure_ascii=False), encoding="utf-8")
            proc = _run_cmd([
                "node", str(BUILD_BUNDLE_SCRIPT),
                "--iq", str(tainted_iq),
                "--out-bundle", str(out_b),
                "--out-replays", str(out_r),
            ], check=False)
            self.assertNotEqual(proc.returncode, 0, "build_ssot_bundle.mjs must fail closed on privacy leak")
            self.assertFalse(out_b.exists(), "Tainted bundle must not be written")

            nick_iq = tpath / "iq_nick.json"
            base_iq["alerts"] = [{"model_id": "Qwen4-Max", "message": "DS快版 dropped"}]
            nick_iq.write_text(json.dumps(base_iq, ensure_ascii=False), encoding="utf-8")
            proc2 = _run_cmd([
                "node", str(BUILD_BUNDLE_SCRIPT),
                "--iq", str(nick_iq),
                "--out-bundle", str(out_b),
                "--out-replays", str(out_r),
            ], check=False)
            self.assertNotEqual(proc2.returncode, 0, "build_ssot_bundle.mjs must fail closed on forbidden nickname")

            # Size gate check
            proc3 = _run_cmd([
                "node", str(BUILD_BUNDLE_SCRIPT),
                "--out-bundle", str(out_b),
                "--out-replays", str(out_r),
                "--max-bytes", "1000",
            ], check=False)
            self.assertNotEqual(proc3.returncode, 0, "build_ssot_bundle.mjs must fail closed when exceeding --max-bytes")

    def test_all_generated_artifacts_zero_leaks_and_zero_forbidden_nicknames(self) -> None:
        privacy, nicks = _collect_forbidden_rules()
        targets = [LEADERBOARD_JSON, LEADERBOARD_JS, IQ_JSON, SSOT_BUNDLE_JS]
        shard_files = sorted(REPLAYS_DIR.glob("*.js"))
        self.assertGreater(len(shard_files), 0, "Expected replay shards in data/replays/")
        targets.extend(shard_files)

        all_issues: list[str] = []
        for p in targets:
            txt = p.read_text(encoding="utf-8")
            all_issues.extend(_scan_text_violations(txt, str(p.relative_to(REPO_ROOT)), privacy, nicks))
        self.assertEqual(all_issues, [], f"Leak/nickname violations found:\n" + "\n".join(all_issues[:30]))


class TestIqHealthFourStateMachine(unittest.TestCase):
    def test_1000_trial_binomial_noise_false_positive_rate_under_half_percent(self) -> None:
        rng = random.Random(20261226)
        p0 = 0.02
        n_calls = 40
        baseline_scores = [0.85 + rng.gauss(0.0, 0.025) for _ in range(30)]
        trials = 1000
        single_window_confirmed = 0
        two_window_false_positives = 0

        for _ in range(trials):
            # Window 1 (independent null draw)
            k1 = sum(1 for _ in range(n_calls) if rng.random() < p0)
            s1 = 0.85 + rng.gauss(0.0, 0.025)
            r1 = _call_eval_iq_state(
                current_score=s1,
                baseline_scores=baseline_scores,
                invalid_count=k1,
                total_count=n_calls,
                invalid_action_rate=k1 / n_calls,
                baseline_p0=p0,
                infra_spike=False,
                version_shifted=False,
                temp0_confirmed=False,
                consecutive_windows=1,
            )
            if r1["status"] == "CONFIRMED_DEGRADED":
                single_window_confirmed += 1

            # Window 2 (independent null draw; consecutive_windows=2 only if window 1 breached)
            w1_breached = bool(r1.get("breached") or r1["status"] in ("INFRA_OR_WATCH", "CONFIRMED_DEGRADED"))
            if w1_breached:
                k2 = sum(1 for _ in range(n_calls) if rng.random() < p0)
                s2 = 0.85 + rng.gauss(0.0, 0.025)
                r2 = _call_eval_iq_state(
                    current_score=s2,
                    baseline_scores=baseline_scores,
                    invalid_count=k2,
                    total_count=n_calls,
                    invalid_action_rate=k2 / n_calls,
                    baseline_p0=p0,
                    infra_spike=False,
                    version_shifted=False,
                    temp0_confirmed=False,
                    consecutive_windows=2,
                )
                if r2["status"] == "CONFIRMED_DEGRADED":
                    two_window_false_positives += 1

        self.assertEqual(
            single_window_confirmed,
            0,
            f"Unconfirmed single window must never trigger CONFIRMED_DEGRADED ({single_window_confirmed})",
        )
        fp_rate = two_window_false_positives / trials
        self.assertLess(
            fp_rate,
            0.005,
            f"CONFIRMED_DEGRADED 2-window false-positive rate {fp_rate:.4f} ({two_window_false_positives}/{trials}) >= 0.005",
        )

    def test_deterministic_degradation_triggers_confirmed_degraded_with_cot_diff(self) -> None:
        baseline_scores = [0.88] * 20
        res = _call_eval_iq_state(
            current_score=0.55,
            baseline_scores=baseline_scores,
            invalid_count=10,
            total_count=20,
            invalid_action_rate=0.50,
            baseline_p0=0.01,
            infra_spike=False,
            version_shifted=False,
            temp0_confirmed=True,
            consecutive_windows=2,
        )
        self.assertEqual(res["status"], "CONFIRMED_DEGRADED")

        # CoT diff builder must produce privacy-clean structured payload
        diff = iq_mod.build_cot_diff(
            canary_id="canary_magic_tower_01",
            baseline_date="2026-12-20",
            current_date="2026-12-26",
            baseline_score=0.88,
            current_score=0.55,
            baseline_action="open_door(3,4)",
            current_action="slay_monster(9,9)",
            baseline_cot="HP 320 > dmg 180; safe clear.",
            current_cot="Attack boss without key check /Users/leaked",
            reason_codes=["SCORE_DROP_MAD", "INVALID_RATE_BINOM"],
        )
        self.assertEqual(diff["canary_id"], "canary_magic_tower_01")
        self.assertAlmostEqual(diff["score_delta"], -0.33, places=2)
        self.assertNotIn("/Users/", json.dumps(diff, ensure_ascii=False))

    def test_version_shift_does_not_escalate_to_confirmed_degraded(self) -> None:
        baseline_scores = [0.88] * 20
        res = _call_eval_iq_state(
            current_score=0.52,
            baseline_scores=baseline_scores,
            invalid_count=8,
            total_count=20,
            invalid_action_rate=0.40,
            baseline_p0=0.01,
            infra_spike=False,
            version_shifted=True,
            temp0_confirmed=True,
            consecutive_windows=3,
        )
        self.assertEqual(res["status"], "VERSION_SHIFT")
        self.assertNotEqual(res["status"], "CONFIRMED_DEGRADED")

    def test_iq_health_json_schema_and_no_nans(self) -> None:
        contract, _ = _load_contract_and_suite()
        iq = json.loads(IQ_JSON.read_text(encoding="utf-8"))
        _assert_no_nan_or_inf(self, iq)
        spec = contract["global_namespaces"]["window.MA_IQ"]
        for key in spec["required_keys"]:
            self.assertIn(key, iq, f"iq_health.json missing required key {key}")
        self.assertIn(iq["overall_status"], spec["status_enum"])


class TestSsotBundleAndReplayShards(unittest.TestCase):
    def test_bundle_size_classic_js_frozen_and_all_shards_executable(self) -> None:
        contract, _ = _load_contract_and_suite()
        max_bytes = contract["global_namespaces"]["window.MA_SSOT"]["max_bytes"]
        raw = SSOT_BUNDLE_JS.read_bytes()
        self.assertLess(len(raw), max_bytes, f"ssot-bundle.js size {len(raw)} >= {max_bytes}")
        text = raw.decode("utf-8")
        self.assertIsNone(re.search(r"^\s*(import|export)\b", text, re.MULTILINE), "ESM syntax found in classic bundle")

        # Validate in Node vm context with mock window + execute every shard in replay_index
        node_check = r"""
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const repoRoot = process.argv[1];
const bundleCode = fs.readFileSync(path.join(repoRoot, 'js/ssot-bundle.js'), 'utf8');
const contract = JSON.parse(fs.readFileSync(path.join(repoRoot, 'schemas/ssot.contract.v1.json'), 'utf8'));
const ctx = { window: {} };
vm.runInNewContext(bundleCode, ctx);
const ssot = ctx.window.MA_SSOT;
const iq = ctx.window.MA_IQ;
if (!ssot || !iq) throw new Error('MA_SSOT or MA_IQ missing');
if (!Object.isFrozen(ssot)) throw new Error('MA_SSOT not frozen');
if (!Object.isFrozen(iq)) throw new Error('MA_IQ not frozen');
if (ssot.leaderboard.length > 0 && !Object.isFrozen(ssot.leaderboard[0])) throw new Error('MA_SSOT.leaderboard[0] not deep frozen');
if (ssot.replay_index.length > 0 && !Object.isFrozen(ssot.replay_index[0])) throw new Error('MA_SSOT.replay_index[0] not deep frozen');
for (const k of contract.global_namespaces['window.MA_SSOT'].required_keys) {
  if (!(k in ssot)) throw new Error('MA_SSOT missing key: ' + k);
}
for (const k of contract.global_namespaces['window.MA_IQ'].required_keys) {
  if (!(k in iq)) throw new Error('MA_IQ missing key: ' + k);
}
if (!contract.global_namespaces['window.MA_IQ'].status_enum.includes(iq.overall_status)) {
  throw new Error('Invalid overall_status: ' + iq.overall_status);
}
if (ssot.free_stack_status.kv_bindings !== 0) throw new Error('kv_bindings must be 0');
if (ssot.free_stack_status.budget_usd !== 0) throw new Error('budget_usd must be 0');

let verifiedShards = 0;
for (const entry of ssot.replay_index) {
  const shardPath = path.join(repoRoot, entry.shard_path);
  if (!fs.existsSync(shardPath)) throw new Error('Missing shard: ' + entry.shard_path);
  const shardCode = fs.readFileSync(shardPath, 'utf8');
  let called = false;
  const sCtx = {
    window: {
      __onArenaReplay(uid, data) {
        if (uid !== entry.match_uid) throw new Error('UID mismatch: ' + uid + ' vs ' + entry.match_uid);
        if (!data || !Array.isArray(data.replay_timeline)) throw new Error('Invalid shard payload for ' + uid);
        if (data.game_id !== entry.game_id) throw new Error('game_id mismatch for ' + uid);
        called = true;
      }
    }
  };
  vm.runInNewContext(shardCode, sCtx);
  if (!called) throw new Error('__onArenaReplay not invoked for ' + entry.match_uid);
  verifiedShards++;
}
console.log(JSON.stringify({ ok: true, verifiedShards, replayIndex: ssot.replay_index.length, ghostFrames: ssot.ghost_ticker_frames.length }));
"""
        proc = _run_cmd(["node", "-e", node_check, str(REPO_ROOT)])
        summary = json.loads(proc.stdout.strip())
        self.assertTrue(summary["ok"])
        self.assertEqual(summary["verifiedShards"], summary["replayIndex"])
        self.assertGreater(summary["ghostFrames"], 0)


if __name__ == "__main__":
    unittest.main()
