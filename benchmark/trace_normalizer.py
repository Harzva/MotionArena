#!/usr/bin/env python3
"""
MotionArena v2.0 — Read-Only Trace Normalizer & Dual Fail-Closed Gate.

Strictly Python 3.9+ standard library only (zero external dependencies).
Read-only ingestion over:
  - 9 newly added real unscored traces in traces/
  - traces/2026-12_ra2_chronodivide_agy_4models_live.jsonl
  - benchmark/runs/live-*/**/*.jsonl
  - future traces/live_agy_*.jsonl (motionarena.bench_run.v1)

Enforces:
  1. Filename-independent content-addressed idempotent match_uid:
       sha256(f"{canonical_game_id}|{rule_semver}|{topology}|{sorted_participants}|{seed_or_init_hash}|{turn_count}")[:16]
  2. Engine & topology separation (rts_ra2_wc3 1.0.0 vs ra2_gonghui_webgl 2.0.0,
     cross-version hollow_point=True; topologies: 1v1, ffa_k, team_kvk, coop_pve, solo_env).
  3. Dual fail-closed gates:
       (a) strict canonical model alias validation (AliasValidationError)
       (b) privacy & forbidden nickname redaction + verification (PrivacyLeakError)
  4. Turn status classification:
       OK vs INVALID_INFRA (excluded from Elo & N_eff) vs INVALID_MODEL_ACTION (counts as loss/violation).
  5. Deterministic JSON output & CLI (--check / --out).
"""

from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import math
import re
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple

# ---------------------------------------------------------------------------
# Constants & Exceptions
# ---------------------------------------------------------------------------

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SUITE_PATH = REPO_ROOT / "benchmark" / "benchmark_suite.v1.json"
DEFAULT_CONTRACT_PATH = REPO_ROOT / "schemas" / "ssot.contract.v1.json"
DEFAULT_TRACES_DIR = REPO_ROOT / "traces"
DEFAULT_RUNS_ROOT = REPO_ROOT / "benchmark" / "runs"

SUPPORTED_TOPOLOGIES: Tuple[str, ...] = (
    "1v1",
    "ffa_k",
    "team_kvk",
    "coop_pve",
    "solo_env",
)

TRACK_A_TOPOLOGIES: Tuple[str, ...] = ("1v1", "ffa_k", "team_kvk")
NON_PVP_TOPOLOGIES: Tuple[str, ...] = ("solo_env", "coop_pve")

NEW_TRACE_FILENAMES: Tuple[str, ...] = (
    "2026-12_ra2_chronodivide_ep02_live_82calls.jsonl",
    "ra2-gonghui-ai-20261226.jsonl",
    "ra2-chronodivide-20261226.jsonl",
    "pvz-4ai-20261226.jsonl",
    "pvz-blind-20261226.jsonl",
    "fc-tank-2ai-coop-20261226.jsonl",
    "fc-tank-coop-20261226.jsonl",
    "musket-brawl-20261226.jsonl",
    "nervous-cat-20261226.jsonl",
)

AGY_LIVE_KNOWN_FILENAMES: Tuple[str, ...] = (
    "2026-12_ra2_chronodivide_agy_4models_live.jsonl",
)

PRIVACY_FORBIDDEN_PATTERNS: Tuple[str, ...] = (
    "/Users/",
    "/Volumes/",
    "harzva",
    "acct-primary",
    "sk-",
    "AIza",
    "Bearer ",
)

DEFAULT_FORBIDDEN_NICKNAMES: Tuple[str, ...] = (
    "DS快版",
    "DS快板",
    "DS慢版",
    "ds快版",
    "ds慢版",
    "千问Max",
    "千问35B",
    "千问3.7",
    "千问3.8",
    "千问4 Max",
    "千问4 35B",
    "智谱5.4",
    "豆包Pro",
    "DS Flash",
    "DS-V4.1-Flash",
    "DS-Pro",
    "Opus 5.5",
    "Gemini 4 Hy",
    "Muse 1.1",
    "MiMo 2.6",
    "Kimi Pro",
    "Qwen4 35B",
)

NON_LLM_ACTORS: Set[str] = {
    "rule-baseline",
    "rules-baseline",
    "规则基线",
    "baseline",
    "random",
    "bot-rules",
    "native-bot",
    "sp-bot",
    "arena-bot",
}

LEGACY_MODEL_ALIASES: Dict[str, str] = {
    "千问3.8": "Qwen3.8-Max",
    "千问3.8 max": "Qwen3.8-Max",
    "千问4 max": "Qwen4-Max",
    "千问4 35b": "Qwen4-35B",
    "千问3.7": "Qwen3.7-Plus",
    "智谱5.4": "GLM-5.4",
    "豆包pro": "Doubao-Pro",
    "ds快板": "DeepSeek-V4.1-Flash",
    "ds慢版": "DeepSeek-V4-Pro",
    "ds-pro": "DeepSeek-V4-Pro",
    "bot_api_deepseek_1792289692209": "DeepSeek-Flash",
    "bot_api_aliyun_token_plan_1792289692210": "Qwen3.7-Plus",
    "gpt-6.3-astra": "GPT-6.3",
    "qwen 4 max": "Qwen4-Max",
    "qwen 4 35b-a3b": "Qwen4-35B",
    "deepseek v4.1 flash": "DeepSeek-V4.1-Flash",
    "deepseek v4 pro": "DeepSeek-V4-Pro",
    "qwen 3.8 max": "Qwen3.8-Max",
    "qwen 3.7 plus": "Qwen3.7-Plus",
    "claude-opus-5-5-xhigh": "Claude Opus 5.5",
    "claude-sonnet-5-5-xhigh": "Claude Sonnet 5.5",
    "gemini-4-carbon-xhigh": "Gemini-4-Carbon",
    "deepseek_v41_flash": "DeepSeek-V4.1-Flash",
    "deepseek_v4_pro": "DeepSeek-V4-Pro",
    "qwen4_max": "Qwen4-Max",
    "qwen4_35b": "Qwen4-35B",
    "glm_54": "GLM-5.4",
    "glm_53": "GLM-5.3",
}

# Active extension games metadata (mirrors benchmark_suite.v1.json extension_pool)
EXTENSION_GAME_META: Dict[str, Dict[str, Any]] = {
    "ra2_gonghui_webgl": {
        "id": "ra2_gonghui_webgl",
        "name_zh": "红警2：共和国之辉 (WebGL Chrono Divide)",
        "name_en": "Red Alert 2: Republic of Glory (WebGL)",
        "dimension": "realtime_spatial_rts",
        "arena_mode_id": "red_alert_rts",
        "arena_game_id": "g133",
        "topology": "1v1",
        "rule_semver": "2.0.0",
        "cross_version_family": "ra2",
        "hollow_point": True,
        "headless_verifiable": False,
        "status": "active_extension",
    },
    "pvz_survival": {
        "id": "pvz_survival",
        "name_zh": "植物大战僵尸 生存/盲测",
        "name_en": "Plants vs Zombies Survival & Blind",
        "dimension": "realtime_spatial_rts",
        "arena_mode_id": "pvz_survival",
        "arena_game_id": "",
        "topology": "ffa_k",
        "rule_semver": "1.0.0",
        "cross_version_family": "pvz",
        "hollow_point": False,
        "headless_verifiable": False,
        "status": "active_extension",
    },
    "fc_tank_coop": {
        "id": "fc_tank_coop",
        "name_zh": "FC 坦克大战 双AI合作",
        "name_en": "FC Battle City Tank 2-AI Co-op",
        "dimension": "game_theory_cooperation",
        "arena_mode_id": "fc_tank_coop",
        "arena_game_id": "",
        "topology": "coop_pve",
        "rule_semver": "1.0.0",
        "cross_version_family": "fc_tank",
        "hollow_point": False,
        "headless_verifiable": False,
        "status": "active_extension",
    },
    "nervous_cat": {
        "id": "nervous_cat",
        "name_zh": "围住神经猫 9×9 六角格",
        "name_en": "Nervous Cat 9x9 Hex Trap",
        "dimension": "arithmetic_planning",
        "arena_mode_id": "nervous_cat",
        "arena_game_id": "",
        "topology": "solo_env",
        "rule_semver": "1.0.0",
        "cross_version_family": "nervous_cat",
        "hollow_point": False,
        "headless_verifiable": True,
        "status": "active_extension",
    },
}

# Default game -> topology & rule_semver map (augmented dynamically from suite JSON)
GAME_TOPOLOGY_MAP: Dict[str, Dict[str, Any]] = {
    "magic_tower": {"topology": "ffa_k", "rule_semver": "1.0.0", "dimension": "arithmetic_planning", "hollow_point": False},
    "h5_2048": {"topology": "solo_env", "rule_semver": "1.0.0", "dimension": "arithmetic_planning", "hollow_point": False},
    "tentacle_wars": {"topology": "ffa_k", "rule_semver": "1.0.0", "dimension": "realtime_spatial_rts", "hollow_point": False},
    "rts_ra2_wc3": {"topology": "ffa_k", "rule_semver": "1.0.0", "dimension": "realtime_spatial_rts", "hollow_point": False, "cross_version_family": "ra2"},
    "tank_code_policy": {"topology": "ffa_k", "rule_semver": "1.0.0", "dimension": "realtime_spatial_rts", "hollow_point": False},
    "stickman_vs_ui": {"topology": "ffa_k", "rule_semver": "1.0.0", "dimension": "realtime_spatial_rts", "hollow_point": False},
    "doudizhu": {"topology": "team_kvk", "rule_semver": "1.0.0", "dimension": "imperfect_info_prob", "hollow_point": False},
    "wsop_holdem": {"topology": "ffa_k", "rule_semver": "1.0.0", "dimension": "imperfect_info_prob", "hollow_point": False},
    "sealed_bid": {"topology": "ffa_k", "rule_semver": "1.0.0", "dimension": "imperfect_info_prob", "hollow_point": False},
    "moonlit_werewolf": {"topology": "team_kvk", "rule_semver": "1.0.0", "dimension": "social_tom", "hollow_point": False},
    "xmas_white_elephant": {"topology": "ffa_k", "rule_semver": "1.0.0", "dimension": "social_tom", "hollow_point": False},
    "qipashuo_debate": {"topology": "1v1", "rule_semver": "1.0.0", "dimension": "social_tom", "hollow_point": False},
    "gametheory_trilogy": {"topology": "ffa_k", "rule_semver": "1.0.0", "dimension": "game_theory_cooperation", "hollow_point": False},
    "xmas_blizzard_campfire": {"topology": "ffa_k", "rule_semver": "1.0.0", "dimension": "game_theory_cooperation", "hollow_point": False},
    "h5_arcade_blind": {"topology": "ffa_k", "rule_semver": "1.0.0", "dimension": "ood_generalization", "hollow_point": False},
    "nas_waky_musket_brawl": {"topology": "team_kvk", "rule_semver": "1.0.0", "dimension": "ood_generalization", "hollow_point": False},
    "ra2_gonghui_webgl": {"topology": "1v1", "rule_semver": "2.0.0", "dimension": "realtime_spatial_rts", "hollow_point": True, "cross_version_family": "ra2"},
    "pvz_survival": {"topology": "ffa_k", "rule_semver": "1.0.0", "dimension": "realtime_spatial_rts", "hollow_point": False, "cross_version_family": "pvz"},
    "fc_tank_coop": {"topology": "coop_pve", "rule_semver": "1.0.0", "dimension": "game_theory_cooperation", "hollow_point": False, "cross_version_family": "fc_tank"},
    "nervous_cat": {"topology": "solo_env", "rule_semver": "1.0.0", "dimension": "arithmetic_planning", "hollow_point": False, "cross_version_family": "nervous_cat"},
}

INFRA_STATUS_LABELS: Set[str] = {
    "invalid_infra",
    "infra_error",
    "infra_failure",
    "timeout",
    "timed_out",
    "rate_limit",
    "rate_limited",
    "http_429",
    "http_500",
    "http_502",
    "http_503",
    "http_504",
    "gateway_error",
    "gateway_timeout",
    "bad_gateway",
    "service_unavailable",
    "engine_crash",
    "crash",
    "network_error",
    "connection_error",
    "connection_reset",
}

MODEL_ACTION_STATUS_LABELS: Set[str] = {
    "invalid_model_action",
    "invalid_action",
    "illegal_action",
    "illegal_move",
    "parse_error",
    "parse_failure",
    "schema_error",
    "missing_action_field",
    "non_json_payload",
    "forfeit",
    "forfeited",
    "violation",
}

_INFRA_ERROR_RE = re.compile(
    r"(?:\bhttp[\s_-]*(?:429|5\d\d)\b"
    r"|\b(?:429|500|502|503|504|520|522|524)\b"
    r"|\b(?:timeout|timed[\s_-]?out|econnreset|econnrefused|enotfound|etimedout"
    r"|bad[\s_-]?gateway|service[\s_-]?unavailable|gateway[\s_-]?timeout"
    r"|rate[\s_-]?limit(?:ed)?|too[\s_-]?many[\s_-]?requests|quota[\s_-]?exceeded"
    r"|engine[\s_-]?crash|browser[\s_-]?crash|target[\s_-]?closed"
    r"|socket[\s_-]?hang[\s_-]?up|network[\s_-]?error|connection[\s_-]?error)\b)",
    re.IGNORECASE,
)

# Regex scrubbers applied in order before fail-closed verification
_PRIVACY_SCRUB_RULES: Tuple[Tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"/Users/[^\s\"'`,;)}\]<>]*"), "[REDACTED_PATH]"),
    (re.compile(r"/Volumes/[^\s\"'`,;)}\]<>]*"), "[REDACTED_PATH]"),
    (re.compile(r"Bearer\s+[A-Za-z0-9._\-+/=]*", re.IGNORECASE), "[REDACTED_TOKEN]"),
    (re.compile(r"Bearer\s+", re.IGNORECASE), "[REDACTED_TOKEN]"),
    (re.compile(r"AIza[A-Za-z0-9_\-]*"), "[REDACTED_KEY]"),
    (re.compile(r"sk-[A-Za-z0-9_\-]*"), "[REDACTED_KEY]"),
    (re.compile(r"harzva", re.IGNORECASE), "[REDACTED_USER]"),
    (re.compile(r"acct-primary", re.IGNORECASE), "[REDACTED_USER]"),
)

_PRIVACY_CHECK_RULES: Tuple[Tuple[str, re.Pattern[str]], ...] = (
    ("/Users/", re.compile(r"/Users/")),
    ("/Volumes/", re.compile(r"/Volumes/")),
    ("harzva", re.compile(r"harzva", re.IGNORECASE)),
    ("acct-primary", re.compile(r"acct-primary", re.IGNORECASE)),
    ("sk-", re.compile(r"sk-")),
    ("AIza", re.compile(r"AIza")),
    ("Bearer ", re.compile(r"Bearer ")),
)

_MAX_TEXT_FIELD_LEN = 800
_MAX_TIMELINE_ITEMS = 36


class AliasValidationError(ValueError):
    """Raised when a trace references an unknown / non-canonical model alias."""


class PrivacyLeakError(ValueError):
    """Raised when emitted data contains a forbidden privacy pattern or nickname."""


class TraceFormatError(ValueError):
    """Raised when a trace file cannot be parsed into a recognized schema."""


# ---------------------------------------------------------------------------
# Basic Safe Helpers
# ---------------------------------------------------------------------------


def _clamp(lo: float, hi: float, val: float) -> float:
    if math.isnan(val) or math.isinf(val):
        return lo
    return max(lo, min(hi, float(val)))


def _safe_float(val: Any, default: float = 0.0) -> float:
    if val is None or val == "" or isinstance(val, bool):
        return default
    try:
        out = float(val)
        if math.isnan(out) or math.isinf(out):
            return default
        return out
    except (TypeError, ValueError):
        return default


def _safe_int(val: Any, default: int = 0) -> int:
    if val is None or val == "" or isinstance(val, bool):
        return default
    try:
        return int(round(float(val)))
    except (TypeError, ValueError):
        return default


def _truncate(text: str, max_len: int = _MAX_TEXT_FIELD_LEN) -> str:
    if len(text) <= max_len:
        return text
    return text[: max_len - 1] + "…"


def _normalize_iso_utc(raw: Any) -> Optional[str]:
    if not raw:
        return None
    s = str(raw).strip()
    if not s:
        return None
    m = re.match(r"^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.\d+)?(?:Z|\+00:00)?$", s)
    if m:
        return f"{m.group(1)}T{m.group(2)}Z"
    try:
        iso = s.replace("Z", "+00:00")
        dt = datetime.datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        dt_utc = dt.astimezone(datetime.timezone.utc)
        return dt_utc.strftime("%Y-%m-%dT%H:%M:%SZ")
    except ValueError:
        return None


def _date_iso_from_token(token: str) -> Optional[str]:
    m = re.search(r"(20\d{2})(\d{2})(\d{2})", token)
    if not m:
        return None
    y, mo, d = m.group(1), m.group(2), m.group(3)
    try:
        datetime.date(int(y), int(mo), int(d))
    except ValueError:
        return None
    return f"{y}-{mo}-{d}T00:00:00Z"


def _content_hash(payload: Any, length: int = 12) -> str:
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:length]


def _load_jsonl(path: Path) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as fh:
        for line_no, line in enumerate(fh, start=1):
            stripped = line.strip()
            if not stripped:
                continue
            try:
                obj = json.loads(stripped)
            except json.JSONDecodeError as exc:
                raise TraceFormatError(f"Invalid JSON at {path.name}:{line_no}: {exc}") from exc
            if not isinstance(obj, dict):
                raise TraceFormatError(f"Expected JSON object at {path.name}:{line_no}")
            rows.append(obj)
    return rows


def _rel_trace_path(path: Path, repo_root: Optional[Path]) -> str:
    root = repo_root or REPO_ROOT
    try:
        return str(path.resolve().relative_to(root.resolve()))
    except ValueError:
        # Never leak absolute /Users/ or /Volumes/ host paths in emitted metadata
        return path.name


def _assign_competition_ranks(
    items: Sequence[Tuple[str, float]],
    higher_is_better: bool = True,
    tol: float = 1e-6,
) -> Dict[str, int]:
    ordered = sorted(items, key=lambda x: (-x[1] if higher_is_better else x[1], x[0]))
    ranks: Dict[str, int] = {}
    prev_val: Optional[float] = None
    prev_rank = 1
    for idx, (eid, val) in enumerate(ordered, start=1):
        if prev_val is not None and abs(val - prev_val) <= tol:
            ranks[eid] = prev_rank
        else:
            ranks[eid] = idx
            prev_rank = idx
            prev_val = val
    return ranks


def _downsample_timeline(
    turns: List[Dict[str, Any]], max_items: int = _MAX_TIMELINE_ITEMS
) -> List[Dict[str, Any]]:
    if len(turns) <= max_items:
        return turns
    keep: Set[int] = set()
    head_n = min(6, len(turns))
    tail_n = min(8, len(turns))
    for i in range(head_n):
        keep.add(i)
    for i in range(max(0, len(turns) - tail_n), len(turns)):
        keep.add(i)
    # Prefer invalid / infra-error turns so diagnostics stay visible
    mid_indices = [i for i in range(head_n, max(head_n, len(turns) - tail_n))]
    for i in mid_indices:
        if len(keep) >= max_items:
            break
        if turns[i].get("status") != "OK":
            keep.add(i)
    remaining = max_items - len(keep)
    if remaining > 0 and mid_indices:
        avail = [i for i in mid_indices if i not in keep]
        if avail:
            step = max(1.0, len(avail) / float(remaining))
            pos = 0.0
            while len(keep) < max_items and int(pos) < len(avail):
                keep.add(avail[int(pos)])
                pos += step
    return [turns[i] for i in sorted(keep)]


# ---------------------------------------------------------------------------
# Suite Loading, Topology & Cross-Version Helpers
# ---------------------------------------------------------------------------


_CACHED_SUITE: Optional[Dict[str, Any]] = None
_CACHED_ALIAS_MAP: Optional[Dict[str, str]] = None
_CACHED_NICKNAMES: Optional[Tuple[str, ...]] = None


def load_suite(suite_path: Optional[Path] = None) -> Dict[str, Any]:
    global _CACHED_SUITE
    if suite_path is None and _CACHED_SUITE is not None:
        return _CACHED_SUITE
    target = Path(suite_path) if suite_path is not None else DEFAULT_SUITE_PATH
    with target.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    if suite_path is None:
        _CACHED_SUITE = data
    return data


def _sync_game_topology_map(suite: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    mapping = {k: dict(v) for k, v in GAME_TOPOLOGY_MAP.items()}
    for g in suite.get("games", []):
        gid = str(g["id"])
        existing = mapping.get(gid, {})
        mapping[gid] = {
            "topology": str(g.get("topology") or existing.get("topology") or "ffa_k"),
            "rule_semver": str(g.get("rule_semver") or existing.get("rule_semver") or "1.0.0"),
            "dimension": str(g.get("dimension") or existing.get("dimension") or "ood_generalization"),
            "hollow_point": bool(existing.get("hollow_point", False)),
            "cross_version_family": existing.get("cross_version_family", gid),
            "name_zh": str(g.get("name_zh", gid)),
            "arena_mode_id": str(g.get("arena_mode_id", gid)),
            "arena_game_id": str(g.get("arena_game_id", "")),
            "is_extension_game": False,
        }
    for g in suite.get("extension_pool", []):
        gid = str(g["id"])
        if g.get("status") != "active_extension" and gid not in EXTENSION_GAME_META:
            continue
        ext = EXTENSION_GAME_META.get(gid, {})
        mapping[gid] = {
            "topology": str(g.get("topology") or ext.get("topology") or "ffa_k"),
            "rule_semver": str(g.get("rule_semver") or ext.get("rule_semver") or "1.0.0"),
            "dimension": str(g.get("dimension") or ext.get("dimension") or "ood_generalization"),
            "hollow_point": bool(ext.get("hollow_point", str(g.get("rule_semver", "1.0.0")) != "1.0.0")),
            "cross_version_family": str(ext.get("cross_version_family", gid)),
            "name_zh": str(g.get("name_zh") or ext.get("name_zh") or gid),
            "arena_mode_id": str(ext.get("arena_mode_id", gid)),
            "arena_game_id": str(ext.get("arena_game_id", "")),
            "is_extension_game": True,
        }
    return mapping


def is_cross_version_comparison(semver_a: str, semver_b: str) -> bool:
    """Return True when comparing metrics or matches across different rule_semver versions."""
    return str(semver_a).strip() != str(semver_b).strip()


def resolve_game_topology(
    canonical_game_id: str,
    player_count: Optional[int] = None,
    *,
    suite: Optional[Dict[str, Any]] = None,
) -> Tuple[str, str, bool]:
    """
    Resolve (topology, rule_semver, hollow_point) for a canonical game ID.
    For rts_ra2_wc3, dynamically picks '1v1' when player_count == 2 else 'ffa_k'.
    """
    tmap = _sync_game_topology_map(suite) if suite is not None else GAME_TOPOLOGY_MAP
    entry = tmap.get(canonical_game_id)
    if entry is None:
        return ("ffa_k", "1.0.0", False)
    topo = str(entry.get("topology", "ffa_k"))
    semver = str(entry.get("rule_semver", "1.0.0"))
    hollow = bool(entry.get("hollow_point", semver != "1.0.0"))
    if canonical_game_id == "rts_ra2_wc3" and player_count is not None:
        topo = "1v1" if int(player_count) == 2 else "ffa_k"
    return (topo, semver, hollow)


def compute_match_uid(
    canonical_game_id: str,
    rule_semver: str,
    topology: str,
    participants: Sequence[str],
    seed_or_init_hash: Any,
    turn_count: int,
) -> str:
    """
    Filename-independent content-addressed idempotent match UID:
      sha256(f"{canonical_game_id}|{rule_semver}|{topology}|{sorted_participants}|{seed_or_init_hash}|{turn_count}")[:16]
    """
    sorted_parts = ",".join(sorted(str(p).strip() for p in participants if str(p).strip()))
    raw = (
        f"{str(canonical_game_id).strip()}|{str(rule_semver).strip()}|"
        f"{str(topology).strip()}|{sorted_parts}|{seed_or_init_hash}|{int(turn_count)}"
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


# ---------------------------------------------------------------------------
# Dual Fail-Closed Gates: (a) Alias Validation & (b) Privacy + Nickname Gate
# ---------------------------------------------------------------------------


def build_alias_map(suite: Optional[Dict[str, Any]] = None) -> Dict[str, str]:
    global _CACHED_ALIAS_MAP
    if suite is None and _CACHED_ALIAS_MAP is not None:
        return _CACHED_ALIAS_MAP
    src = suite if suite is not None else load_suite()
    mapping: Dict[str, str] = {}
    for cid, info in (src.get("model_canonical_names") or {}).items():
        canonical = str(cid).strip()
        mapping[canonical.lower()] = canonical
        disp = str(info.get("display_name", canonical)).strip()
        if disp:
            mapping[disp.lower()] = canonical
        for alias in info.get("aliases", []):
            a = str(alias).strip().lower()
            if a:
                mapping[a] = canonical
    for k, v in LEGACY_MODEL_ALIASES.items():
        mapping.setdefault(k.strip().lower(), v)
    if suite is None:
        _CACHED_ALIAS_MAP = mapping
    return mapping


def build_forbidden_nicknames(suite: Optional[Dict[str, Any]] = None) -> Tuple[str, ...]:
    global _CACHED_NICKNAMES
    if suite is None and _CACHED_NICKNAMES is not None:
        return _CACHED_NICKNAMES
    src = suite if suite is not None else load_suite()
    nicks: List[str] = []
    seen: Set[str] = set()

    def _add(item: Any) -> None:
        s = str(item or "").strip()
        if s and s not in seen:
            seen.add(s)
            nicks.append(s)

    for n in src.get("forbidden_model_nicknames", []):
        _add(n)
    if DEFAULT_CONTRACT_PATH.exists():
        try:
            contract = json.loads(DEFAULT_CONTRACT_PATH.read_text(encoding="utf-8"))
            for n in (contract.get("honesty_and_topology_invariants") or {}).get(
                "forbidden_nicknames", []
            ):
                _add(n)
        except (OSError, json.JSONDecodeError):
            pass
    for n in DEFAULT_FORBIDDEN_NICKNAMES:
        _add(n)

    # Longest first to prevent partial replacements
    nicks.sort(key=len, reverse=True)
    result = tuple(nicks)
    if suite is None:
        _CACHED_NICKNAMES = result
    return result


def is_non_llm_actor(raw: Any) -> bool:
    if raw is None:
        return False
    s = str(raw).strip().lower()
    return s in NON_LLM_ACTORS


def validate_model_alias(
    raw: Any,
    *,
    alias_map: Optional[Dict[str, str]] = None,
    allow_non_llm: bool = True,
) -> str:
    """
    Fail-closed canonical model alias validator.
    Returns official canonical model name from benchmark_suite.v1.json.
    Raises AliasValidationError if unknown (unless allow_non_llm and actor is baseline).
    """
    if raw is None:
        raise AliasValidationError("Model alias is None")
    s = str(raw).strip()
    if not s:
        raise AliasValidationError("Model alias is empty")
    if allow_non_llm and is_non_llm_actor(s):
        return s.lower()

    amap = alias_map if alias_map is not None else build_alias_map()
    low = s.lower()
    if low in amap:
        return amap[low]
    # Exact tail match only when provider prefix belongs to a known canonical model
    if "/" in low:
        tail = low.rsplit("/", 1)[-1].strip()
        if tail in amap:
            return amap[tail]
    raise AliasValidationError(f"Unknown model alias: {s!r}")


def _compile_nickname_patterns(
    alias_map: Dict[str, str], forbidden_nicknames: Sequence[str]
) -> List[Tuple[str, re.Pattern[str], str]]:
    compiled: List[Tuple[str, re.Pattern[str], str]] = []
    for nick in sorted(forbidden_nicknames, key=len, reverse=True):
        target = alias_map.get(nick.lower())
        if not target or target == nick:
            continue
        escaped = re.escape(nick)
        if nick == "Opus 5.5":
            pat = re.compile(r"(?<!Claude )" + escaped)
        elif nick == "Kimi Pro":
            pat = re.compile(escaped + r"(?:\s*\(Moonshot\))?")
        else:
            pat = re.compile(escaped)
        compiled.append((nick, pat, target))
    return compiled


def sanitize_nicknames(
    text: str,
    *,
    alias_map: Optional[Dict[str, str]] = None,
    forbidden_nicknames: Optional[Sequence[str]] = None,
) -> str:
    amap = alias_map if alias_map is not None else build_alias_map()
    nicks = (
        forbidden_nicknames
        if forbidden_nicknames is not None
        else build_forbidden_nicknames()
    )
    out = text
    for _, pat, repl in _compile_nickname_patterns(amap, nicks):
        out = pat.sub(repl, out)
    return out


def _redact_string(
    val: str,
    nick_patterns: Sequence[Tuple[str, re.Pattern[str], str]],
) -> str:
    out = val
    for pat, repl in _PRIVACY_SCRUB_RULES:
        out = pat.sub(repl, out)
    for _, pat, repl in nick_patterns:
        out = pat.sub(repl, out)
    return out


def redact_privacy(
    obj: Any,
    *,
    alias_map: Optional[Dict[str, str]] = None,
    forbidden_nicknames: Optional[Sequence[str]] = None,
) -> Any:
    """Recursively scrub privacy patterns & forbidden nicknames from any emitted object."""
    amap = alias_map if alias_map is not None else build_alias_map()
    nicks = (
        forbidden_nicknames
        if forbidden_nicknames is not None
        else build_forbidden_nicknames()
    )
    nick_patterns = _compile_nickname_patterns(amap, nicks)

    def _walk(node: Any) -> Any:
        if isinstance(node, str):
            return _redact_string(node, nick_patterns)
        if isinstance(node, list):
            return [_walk(item) for item in node]
        if isinstance(node, tuple):
            return [_walk(item) for item in node]
        if isinstance(node, dict):
            cleaned: Dict[Any, Any] = {}
            for k, v in node.items():
                ck = _redact_string(k, nick_patterns) if isinstance(k, str) else k
                cleaned[ck] = _walk(v)
            return cleaned
        return node

    return _walk(obj)


def verify_no_privacy_leaks(
    obj: Any,
    *,
    forbidden_nicknames: Optional[Sequence[str]] = None,
    check_nicknames: bool = True,
) -> None:
    """
    Fail-closed scanner over ALL strings & keys in obj.
    Raises PrivacyLeakError immediately if any privacy pattern or forbidden nickname remains.
    Never prints the leaked value in the exception message.
    """
    nicks = (
        tuple(forbidden_nicknames)
        if forbidden_nicknames is not None
        else build_forbidden_nicknames()
    )
    nick_checks: List[Tuple[str, re.Pattern[str]]] = []
    if check_nicknames:
        for nick in nicks:
            escaped = re.escape(nick)
            if nick == "Opus 5.5":
                pat = re.compile(r"(?<!Claude )" + escaped)
            else:
                pat = re.compile(escaped)
            nick_checks.append((nick, pat))

    def _check_str(text: str, path: str) -> None:
        for label, pat in _PRIVACY_CHECK_RULES:
            if pat.search(text):
                raise PrivacyLeakError(
                    f"Privacy leak detected ({label!r}) at {path}"
                )
        for nick, pat in nick_checks:
            if pat.search(text):
                raise PrivacyLeakError(
                    f"Forbidden model nickname detected ({nick!r}) at {path}"
                )

    def _walk(node: Any, path: str) -> None:
        if isinstance(node, str):
            _check_str(node, path)
        elif isinstance(node, dict):
            for k, v in node.items():
                if isinstance(k, str):
                    _check_str(k, f"{path}.<key>")
                _walk(v, f"{path}.{k}")
        elif isinstance(node, (list, tuple)):
            for idx, item in enumerate(node):
                _walk(item, f"{path}[{idx}]")

    _walk(obj, "$")


# ---------------------------------------------------------------------------
# Turn Status Classification: OK vs INVALID_INFRA vs INVALID_MODEL_ACTION
# ---------------------------------------------------------------------------


def classify_turn_status(turn: Dict[str, Any]) -> str:
    """
    Distinguish:
      - "INVALID_INFRA": HTTP 429/5xx, timeout, gateway/engine crash -> exclude from Elo & N_eff
      - "INVALID_MODEL_ACTION": valid connectivity, illegal move / parse failure / retry -> loss & violation
      - "OK": valid connectivity and legal action
    """
    # 1. Explicit status label fields
    for key in ("status", "error_type", "failure_kind", "turn_status"):
        raw = turn.get(key)
        if raw is None:
            continue
        low = str(raw).strip().lower()
        if low in INFRA_STATUS_LABELS:
            return "INVALID_INFRA"
        if low in MODEL_ACTION_STATUS_LABELS:
            return "INVALID_MODEL_ACTION"

    # 2. HTTP status codes
    for key in ("http_status", "status_code", "httpStatus"):
        code = turn.get(key)
        if code is not None and code != "":
            c_int = _safe_int(code, 200)
            if c_int == 429 or c_int >= 500:
                return "INVALID_INFRA"
            if 400 <= c_int < 500:
                return "INVALID_MODEL_ACTION"

    # 3. Dedicated error / reason fields (unconditional infra scan)
    err_parts: List[str] = []
    for key in ("error", "err", "error_message", "failure_reason", "infra_error"):
        val = turn.get(key)
        if val:
            err_parts.append(str(val))
    if err_parts:
        joined = " ".join(err_parts)
        if _INFRA_ERROR_RE.search(joined):
            return "INVALID_INFRA"
        # Non-infra explicit error with connectivity assumed => model failure
        return "INVALID_MODEL_ACTION"

    ok_flag = turn.get("ok")
    llm_ok_flag = turn.get("llm_ok")
    valid_flag = turn.get("valid")
    forfeited_flag = bool(turn.get("forfeited", False))
    failed_turn = (
        (ok_flag is False)
        or (llm_ok_flag is False)
        or (valid_flag is False)
        or forfeited_flag
    )

    # 4. If turn explicitly failed, inspect diagnostic text for infra markers first
    if failed_turn:
        diag_texts: List[str] = []
        for key in ("reason", "inner_os", "innerOs", "action", "turn_result_zh", "summary_zh"):
            val = turn.get(key)
            if val:
                diag_texts.append(str(val))
        if diag_texts and _INFRA_ERROR_RE.search(" ".join(diag_texts)):
            return "INVALID_INFRA"
        return "INVALID_MODEL_ACTION"

    # 5. Model action execution errors when connectivity succeeded
    actions_failed = turn.get("actions_failed")
    if isinstance(actions_failed, list) and len(actions_failed) > 0:
        return "INVALID_MODEL_ACTION"

    actions_req = turn.get("actions_requested")
    actions_exe = turn.get("actions_executed")
    if (
        isinstance(actions_req, list)
        and isinstance(actions_exe, list)
        and len(actions_exe) < len(actions_req)
    ):
        return "INVALID_MODEL_ACTION"

    # 6. Retry counts indicating parse / illegal-move retries
    if _safe_int(turn.get("retries"), 0) > 0:
        return "INVALID_MODEL_ACTION"
    if _safe_int(turn.get("invalid_retries"), 0) > 0:
        return "INVALID_MODEL_ACTION"

    return "OK"


# ---------------------------------------------------------------------------
# Format Detection
# ---------------------------------------------------------------------------


def detect_trace_format(rows: Sequence[Dict[str, Any]]) -> str:
    """Detect trace schema strictly from content (never from filename)."""
    if not rows:
        return "empty"
    first = rows[0]
    schema = str(first.get("schema") or "")
    event = str(first.get("event") or "")
    rtype = str(first.get("type") or "")
    game = str(first.get("game") or first.get("game_id") or "")

    if schema == "motionarena.canary_run.v1" or any(
        r.get("schema") == "motionarena.canary_run.v1" for r in rows[:3]
    ):
        return "canary_run_v1"
    if schema == "motionarena.bench_run.v1" or any(
        r.get("schema") == "motionarena.bench_run.v1" for r in rows
    ):
        return "bench_run_v1"
    if schema == "motionarena.nervous-cat.cross-model.v1" or "shenjingmao" in game.lower():
        return "nervous_cat_v1"
    if schema == "motionarena.musket_brawl.trace.v1" or "musket-brawl" in game.lower() or "hqdld" in game.lower():
        return "musket_brawl_v1"
    if schema == "motionarena.public_trace.v1":
        if "gonghui" in game.lower() or "republic of glory" in game.lower():
            return "ra2_gonghui_v1"
        if "p80-52-tank" in game.lower() or "fc-tank" in str(first.get("episode_slug") or "").lower():
            return "fc_tank_2ai_coop_v1"
    if schema == "motionarena.trace/1.0" and "plants vs zombies" in game.lower():
        if any(r.get("type") == "model_summary" for r in rows):
            return "pvz_blind_v1"
        return "pvz_4ai_v1"
    if rtype == "match_meta" and "p1_model" in first and "p2_model" in first:
        return "fc_tank_coop_v1"
    if "agyRunId" in first and "botName" in first and "order" in first:
        return "ra2_chronodivide_ep02_v1"
    if "commander" in first and "faction_zh" in first and "http_status" in first:
        return "ra2_chronodivide_20261226_v1"
    if event == "match_header" and "commanders" in first:
        return "ra2_gonghui_v1"
    return "unknown"


# ---------------------------------------------------------------------------
# Match Finalization Helper
# ---------------------------------------------------------------------------


def _finalize_match(
    *,
    canonical_game_id: str,
    rule_semver: str,
    topology: str,
    hollow_point: bool,
    source_schema: str,
    trace_path: str,
    timestamp: str,
    seed: Any,
    seed_or_init_hash: str,
    track: str,
    turn_count: int,
    participants: List[Dict[str, Any]],
    replay_timeline: List[Dict[str, Any]],
    headline_zh: str,
    winner: str,
    suite: Dict[str, Any],
    alias_map: Dict[str, str],
    forbidden_nicknames: Tuple[str, ...],
    game_name_zh_override: Optional[str] = None,
    rating_teams: Optional[List[List[str]]] = None,
    rating_ranks: Optional[List[float]] = None,
    rating_weights: Optional[List[List[float]]] = None,
    extra_meta: Optional[Dict[str, Any]] = None,
    strict_privacy: bool = True,
) -> Dict[str, Any]:
    if topology not in SUPPORTED_TOPOLOGIES:
        raise TraceFormatError(f"Unsupported topology {topology!r} for {canonical_game_id}")

    tmap = _sync_game_topology_map(suite)
    gmeta = tmap.get(canonical_game_id, {})
    dim_id = str(gmeta.get("dimension", "ood_generalization"))
    is_ext = bool(gmeta.get("is_extension_game", canonical_game_id in EXTENSION_GAME_META))

    # Validate & finalize participants
    clean_parts: List[Dict[str, Any]] = []
    part_ids_for_uid: List[str] = []
    total_infra = 0
    total_invalid_action = 0

    for p in participants:
        mid = validate_model_alias(p["model_id"], alias_map=alias_map, allow_non_llm=True)
        if is_non_llm_actor(mid):
            continue
        turns = max(0, _safe_int(p.get("turns"), 0))
        infra_cnt = max(0, _safe_int(p.get("invalid_infra_count"), 0))
        inv_act_cnt = max(0, _safe_int(p.get("invalid_action_count"), 0))
        raw_viols = max(inv_act_cnt, _safe_int(p.get("raw_violation_count"), inv_act_cnt))
        valid_conn = max(0, turns - infra_cnt) if turns >= infra_cnt else 0
        # Clamp turn-level violations strictly within valid_connectivity_turns (so rate is in [0, 1])
        clamped_inv_act = min(inv_act_cnt, valid_conn) if valid_conn > 0 else 0
        illegal_rate = (
            round(_clamp(0.0, 1.0, clamped_inv_act / float(valid_conn)), 4)
            if valid_conn > 0
            else 0.0
        )

        ptok = max(0, _safe_int(p.get("prompt_tokens"), 0))
        ctok = max(0, _safe_int(p.get("completion_tokens"), 0))
        ttok = max(0, _safe_int(p.get("tokens"), ptok + ctok))
        lat = round(max(0.0, _safe_float(p.get("latency_ms"), 0.0)), 1)
        raw_sc = round(_safe_float(p.get("raw_score"), 0.0), 3)
        norm_sc = round(_clamp(0.0, 100.0, _safe_float(p.get("normalized_score"), 0.0)), 2)
        rk = _safe_int(p.get("rank"), 1)
        won = bool(p.get("won", rk == 1))

        total_infra += infra_cnt
        total_invalid_action += clamped_inv_act
        part_ids_for_uid.append(mid)

        entry: Dict[str, Any] = {
            "model_id": mid,
            "display_name": mid,
            "harness": str(p.get("harness") or "ReAct"),
            "rank": rk,
            "raw_score": raw_sc,
            "normalized_score": norm_sc,
            "prompt_tokens": ptok,
            "completion_tokens": ctok,
            "tokens": ttok,
            "latency_ms": lat,
            "turns": turns,
            "valid_connectivity_turns": valid_conn,
            "invalid_infra_count": infra_cnt,
            "invalid_action_count": clamped_inv_act,
            "raw_violation_count": raw_viols,
            "violations": clamped_inv_act,
            "illegal_action_rate": illegal_rate,
            "forfeited": bool(p.get("forfeited", False)),
            "won": won,
        }
        for opt_k in ("role", "team_id", "faction", "outcome", "failed_action_attempts"):
            if opt_k in p and p[opt_k] is not None:
                entry[opt_k] = p[opt_k]
        clean_parts.append(entry)

    clean_parts.sort(key=lambda x: (x["rank"], -x["normalized_score"], x["model_id"]))

    if not clean_parts:
        raise TraceFormatError(f"Match in {trace_path} produced 0 valid LLM participants")

    # Determine match_status: if fewer than 2 valid-connectivity participants remain on a PvP match,
    # or 0 valid-connectivity participants on solo/coop => INVALID_INFRA (excluded from Elo & N_eff).
    conn_survivors = [p for p in clean_parts if p["turns"] == 0 or p["valid_connectivity_turns"] > 0]
    min_required = 1 if topology in NON_PVP_TOPOLOGIES else 2
    match_status = "VALID" if len(conn_survivors) >= min_required else "INVALID_INFRA"

    # Non-PvP topologies & INVALID_INFRA matches NEVER emit rating_teams for Track A Elo/Glicko-2
    final_teams: Optional[List[List[str]]] = None
    final_ranks: Optional[List[float]] = None
    final_weights: Optional[List[List[float]]] = None
    if match_status == "VALID" and topology in TRACK_A_TOPOLOGIES:
        if rating_teams is not None and rating_ranks is not None:
            final_teams = rating_teams
            final_ranks = rating_ranks
            final_weights = rating_weights
        elif len(conn_survivors) >= 2:
            final_teams = [[p["model_id"]] for p in conn_survivors]
            final_ranks = [float(p["rank"]) for p in conn_survivors]

    match_uid = compute_match_uid(
        canonical_game_id=canonical_game_id,
        rule_semver=rule_semver,
        topology=topology,
        participants=part_ids_for_uid,
        seed_or_init_hash=seed_or_init_hash,
        turn_count=turn_count,
    )

    clean_winner = winner
    if clean_winner and not is_non_llm_actor(clean_winner):
        try:
            clean_winner = validate_model_alias(clean_winner, alias_map=alias_map, allow_non_llm=True)
        except AliasValidationError:
            # Allow team labels such as "team_a"
            pass

    sampled_timeline: List[Dict[str, Any]] = []
    for t in _downsample_timeline(replay_timeline, max_items=_MAX_TIMELINE_ITEMS):
        t_model_raw = t.get("model_id") or t.get("actor") or ""
        t_model = t_model_raw
        if t_model_raw and not is_non_llm_actor(t_model_raw) and not str(t_model_raw).startswith(("team_", "audience:", "ENEMY", "SYSTEM")):
            t_model = validate_model_alias(t_model_raw, alias_map=alias_map, allow_non_llm=True)
        status = str(t.get("status") or "OK")
        sampled_timeline.append(
            {
                "turn": _safe_int(t.get("turn"), 0),
                "actor": _truncate(str(t.get("actor") or t_model), 64),
                "model_id": t_model,
                "action": _truncate(str(t.get("action") or ""), 240),
                "inner_os": _truncate(str(t.get("inner_os") or ""), _MAX_TEXT_FIELD_LEN),
                "public_speech": _truncate(str(t.get("public_speech") or ""), 300),
                "state_summary": _truncate(str(t.get("state_summary") or ""), 280),
                "tokens": max(0, _safe_int(t.get("tokens"), 0)),
                "latency_ms": round(max(0.0, _safe_float(t.get("latency_ms"), 0.0)), 1),
                "valid": status == "OK",
                "status": status,
            }
        )

    record: Dict[str, Any] = {
        "match_uid": match_uid,
        "match_id": f"{canonical_game_id}_{match_uid}",
        "game_id": canonical_game_id,
        "game_name_zh": game_name_zh_override or str(gmeta.get("name_zh", canonical_game_id)),
        "dimension": dim_id,
        "arena_mode_id": str(gmeta.get("arena_mode_id", canonical_game_id)),
        "arena_game_id": str(gmeta.get("arena_game_id", "")),
        "rule_semver": rule_semver,
        "topology": topology,
        "hollow_point": bool(hollow_point),
        "is_extension_game": is_ext,
        "track": track,
        "match_status": match_status,
        "seed": seed,
        "seed_or_init_hash": seed_or_init_hash,
        "timestamp": timestamp,
        "trace_path": trace_path,
        "source_schema": source_schema,
        "turn_count": int(turn_count),
        "invalid_infra_count": total_infra,
        "invalid_action_count": total_invalid_action,
        "winner": clean_winner,
        "headline_zh": headline_zh,
        "participants": clean_parts,
        "replay_timeline": sampled_timeline,
        "rating_teams": final_teams,
        "rating_ranks": final_ranks,
        "rating_weights": final_weights,
        "extra_meta": extra_meta or {},
    }

    # Dual Fail-Closed Gate (b): scrub, then strictly verify zero leaks & zero forbidden nicknames
    scrubbed = redact_privacy(
        record, alias_map=alias_map, forbidden_nicknames=forbidden_nicknames
    )
    if strict_privacy:
        verify_no_privacy_leaks(
            scrubbed, forbidden_nicknames=forbidden_nicknames, check_nicknames=True
        )
    return scrubbed


# ---------------------------------------------------------------------------
# Individual Schema Parsers (100% Content-Driven, Filename-Independent)
# ---------------------------------------------------------------------------


def _parse_ra2_ep02_82calls(
    rows: List[Dict[str, Any]],
    rel_path: str,
    suite: Dict[str, Any],
    alias_map: Dict[str, str],
    forbidden_nicknames: Tuple[str, ...],
    strict_privacy: bool,
) -> List[Dict[str, Any]]:
    by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    timeline: List[Dict[str, Any]] = []
    date_token = ""

    for idx, r in enumerate(rows, start=1):
        mid = validate_model_alias(r.get("model"), alias_map=alias_map)
        by_model[mid].append(r)
        if not date_token and r.get("agyRunId"):
            dt = _date_iso_from_token(str(r["agyRunId"]))
            if dt:
                date_token = dt
        status = classify_turn_status(r)
        snap = r.get("snapshot") or {}
        order = r.get("order") or {}
        state_str = (
            f"Tick {r.get('tick', 0)} | $:{snap.get('credits', 0)} "
            f"矿车:{snap.get('harvesters', 0)} 战力:{snap.get('combatUnits', 0)} "
            f"坦克:{snap.get('tanks', 0)} 建筑:{snap.get('buildings', 0)} 超武:{snap.get('superweapons', 0)}"
        )
        timeline.append(
            {
                "turn": _safe_int(r.get("callId"), idx),
                "actor": f"{mid} ({r.get('botName', '')})",
                "model_id": mid,
                "action": f"{order.get('stance', '')} -> {order.get('focusTarget', '')} ({order.get('unitBias', '')})",
                "inner_os": str(order.get("innerOs") or ""),
                "public_speech": str(order.get("chat") or ""),
                "state_summary": state_str,
                "tokens": 0,
                "latency_ms": _safe_float(r.get("latencyMs"), 0.0),
                "status": status,
            }
        )

    def _rts_snap_score(snap: Dict[str, Any]) -> float:
        return (
            _safe_float(snap.get("buildings")) * 100.0
            + _safe_float(snap.get("combatUnits")) * 80.0
            + _safe_float(snap.get("tanks")) * 60.0
            + _safe_float(snap.get("air")) * 100.0
            + _safe_float(snap.get("harvesters")) * 50.0
            + _safe_float(snap.get("superweapons")) * 500.0
            + _safe_float(snap.get("credits")) * 0.1
        )

    raw_scores: Dict[str, float] = {}
    for mid, mrows in by_model.items():
        mrows_sorted = sorted(mrows, key=lambda x: (_safe_int(x.get("tick")), _safe_int(x.get("callId"))))
        raw_scores[mid] = _rts_snap_score(mrows_sorted[-1].get("snapshot") or {})

    max_sc = max(raw_scores.values()) if raw_scores else 1.0
    ranks = _assign_competition_ranks(list(raw_scores.items()), higher_is_better=True)

    participants: List[Dict[str, Any]] = []
    for mid, mrows in sorted(by_model.items()):
        statuses = [classify_turn_status(r) for r in mrows]
        infra = sum(1 for s in statuses if s == "INVALID_INFRA")
        inv_act = sum(1 for s in statuses if s == "INVALID_MODEL_ACTION")
        lats = [_safe_float(r.get("latencyMs")) for r in mrows if _safe_float(r.get("latencyMs")) > 0]
        raw_sc = raw_scores[mid]
        norm_sc = _clamp(0.0, 100.0, (raw_sc / max(1.0, max_sc)) * 100.0)
        participants.append(
            {
                "model_id": mid,
                "harness": "agy-live",
                "rank": ranks[mid],
                "raw_score": raw_sc,
                "normalized_score": norm_sc,
                "tokens": 0,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "latency_ms": (sum(lats) / len(lats)) if lats else 0.0,
                "turns": len(mrows),
                "invalid_infra_count": infra,
                "invalid_action_count": inv_act,
                "won": ranks[mid] == 1,
                "faction": str(mrows[0].get("botName") or ""),
            }
        )

    winner = min(participants, key=lambda p: (p["rank"], -p["raw_score"]))["model_id"]
    opening_hash = _content_hash(
        [(r.get("callId"), r.get("tick"), r.get("botName"), r.get("model"), r.get("snapshot")) for r in rows[:4]]
    )
    topo, semver, hollow = resolve_game_topology("rts_ra2_wc3", player_count=len(participants), suite=suite)
    return [
        _finalize_match(
            canonical_game_id="rts_ra2_wc3",
            rule_semver=semver,
            topology=topo,
            hollow_point=hollow,
            source_schema="ra2_chronodivide_ep02_v1",
            trace_path=rel_path,
            timestamp=date_token or "2026-12-26T00:00:00Z",
            seed=None,
            seed_or_init_hash=f"init:{opening_hash}",
            track="cross-model",
            turn_count=len(rows),
            participants=participants,
            replay_timeline=timeline,
            headline_zh=f"红警2 Chrono Divide EP02 四模型 82 次实时指挥：{winner} 凭终局军力与超武领先夺冠",
            winner=winner,
            suite=suite,
            alias_map=alias_map,
            forbidden_nicknames=forbidden_nicknames,
            game_name_zh_override="红警2 · Chrono Divide EP02 (82次调用)",
            extra_meta={"engine": "chronodivide", "final_tick": max(_safe_int(r.get("tick")) for r in rows)},
            strict_privacy=strict_privacy,
        )
    ]


def _parse_ra2_gonghui(
    rows: List[Dict[str, Any]],
    rel_path: str,
    suite: Dict[str, Any],
    alias_map: Dict[str, str],
    forbidden_nicknames: Tuple[str, ...],
    strict_privacy: bool,
) -> List[Dict[str, Any]]:
    header = next((r for r in rows if r.get("event") == "match_header"), {})
    summary = next((r for r in rows if r.get("event") == "match_summary"), {})
    decisions = [r for r in rows if r.get("event") == "llm_decision"]
    telemetries = [r for r in rows if r.get("event") == "phase_telemetry"]

    def _strip_faction_paren(raw: str) -> str:
        return re.sub(r"\s*\([^)]*\)\s*$", "", str(raw).strip())

    cmd_map = header.get("commanders") or {}
    red_model = validate_model_alias(_strip_faction_paren(cmd_map.get("red", "")), alias_map=alias_map)
    blue_model = validate_model_alias(_strip_faction_paren(cmd_map.get("blue", "")), alias_map=alias_map)

    analysts: List[str] = []
    for a in header.get("analysts") or []:
        analysts.append(validate_model_alias(a, alias_map=alias_map))

    by_role: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    timeline: List[Dict[str, Any]] = []
    for idx, d in enumerate(decisions, start=1):
        role = str(d.get("role") or "")
        mid = validate_model_alias(d.get("official_model"), alias_map=alias_map)
        by_role[role].append(d)
        out = d.get("output") or {}
        if isinstance(out, dict):
            action = str(out.get("army_order") or out.get("build_order") or out.get("verdict") or "")
            inner_os = str(out.get("inner_os") or out.get("analysis") or "")
            speech = str(out.get("radio_taunt") or out.get("commentary") or "")
        else:
            action, inner_os, speech = str(out), "", ""
        if role.startswith("commander_"):
            timeline.append(
                {
                    "turn": _safe_int(d.get("phase"), idx),
                    "actor": f"{mid} ({role})",
                    "model_id": mid,
                    "action": action,
                    "inner_os": inner_os,
                    "public_speech": speech,
                    "state_summary": f"Phase {d.get('phase', idx)}",
                    "tokens": _safe_int(d.get("tokens"), 0),
                    "latency_ms": _safe_float(d.get("latency_ms"), 0.0),
                    "status": classify_turn_status(d),
                }
            )

    red_score = _safe_float(summary.get("red_score"), 0.0)
    blue_score = _safe_float(summary.get("blue_score"), 0.0)
    winner_side = str(summary.get("winner_side") or ("blue" if blue_score >= red_score else "red"))
    winner_model = (
        validate_model_alias(summary["winner_model"], alias_map=alias_map)
        if summary.get("winner_model")
        else (blue_model if winner_side == "blue" else red_model)
    )
    max_sc = max(red_score, blue_score, 1.0)
    ranks = _assign_competition_ranks([(red_model, red_score), (blue_model, blue_score)], higher_is_better=True)

    participants: List[Dict[str, Any]] = []
    for role_key, model_id, score, side in (
        ("commander_red", red_model, red_score, "red"),
        ("commander_blue", blue_model, blue_score, "blue"),
    ):
        rs = by_role.get(role_key, [])
        statuses = [classify_turn_status(x) for x in rs]
        infra = sum(1 for s in statuses if s == "INVALID_INFRA")
        inv_act = sum(1 for s in statuses if s == "INVALID_MODEL_ACTION")
        toks = sum(_safe_int(x.get("tokens")) for x in rs)
        lats = [_safe_float(x.get("latency_ms")) for x in rs if _safe_float(x.get("latency_ms")) > 0]
        won = (side == winner_side) or (model_id == winner_model and ranks[model_id] == 1)
        participants.append(
            {
                "model_id": model_id,
                "harness": "webgl-chrono-gonghui",
                "role": role_key,
                "rank": ranks[model_id],
                "raw_score": score,
                "normalized_score": _clamp(0.0, 100.0, (score / max_sc) * 100.0),
                "tokens": toks,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "latency_ms": (sum(lats) / len(lats)) if lats else 0.0,
                "turns": len(rs),
                "invalid_infra_count": infra,
                "invalid_action_count": inv_act,
                "won": won,
                "faction": side,
            }
        )

    map_name = str(header.get("map") or "mp01t4.map")
    init_hash = f"{map_name}:{_content_hash([header.get('episode_slug'), telemetries[:1], summary.get('final_tick')])}"
    ts = _normalize_iso_utc(header.get("created_at")) or "2026-12-26T00:00:00Z"
    topo, semver, hollow = resolve_game_topology("ra2_gonghui_webgl", player_count=2, suite=suite)
    # Cross-version engine separation vs rts_ra2_wc3 (1.0.0) => hollow_point=True
    hollow = True
    return [
        _finalize_match(
            canonical_game_id="ra2_gonghui_webgl",
            rule_semver=semver,
            topology=topo,
            hollow_point=hollow,
            source_schema="ra2_gonghui_v1",
            trace_path=rel_path,
            timestamp=ts,
            seed=None,
            seed_or_init_hash=init_hash,
            track="cross-model",
            turn_count=len(timeline),
            participants=participants,
            replay_timeline=timeline,
            headline_zh=str(summary.get("win_reason") or f"红警2共和国之辉 1v1：{winner_model} 胜出"),
            winner=winner_model,
            suite=suite,
            alias_map=alias_map,
            forbidden_nicknames=forbidden_nicknames,
            extra_meta={
                "engine": "chronodivide_mod_gonghui",
                "map": map_name,
                "final_tick": _safe_int(summary.get("final_tick"), 0),
                "final_game_clock": str(summary.get("final_game_clock") or ""),
                "analysts": analysts,
                "cross_version_vs": "rts_ra2_wc3@1.0.0",
            },
            strict_privacy=strict_privacy,
        )
    ]


def _parse_ra2_chronodivide_20261226(
    rows: List[Dict[str, Any]],
    rel_path: str,
    suite: Dict[str, Any],
    alias_map: Dict[str, str],
    forbidden_nicknames: Tuple[str, ...],
    strict_privacy: bool,
) -> List[Dict[str, Any]]:
    by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    timeline: List[Dict[str, Any]] = []
    timestamps: List[str] = []

    for idx, r in enumerate(rows, start=1):
        mid = validate_model_alias(r.get("model_id") or r.get("commander"), alias_map=alias_map)
        by_model[mid].append(r)
        iso = _normalize_iso_utc(r.get("ts"))
        if iso:
            timestamps.append(iso)
        status = classify_turn_status(r)
        dec = r.get("decision") or {}
        st = r.get("state") or {}
        if status == "INVALID_INFRA":
            state_str = f"HTTP {r.get('http_status')} INFRA ERROR | Tick {r.get('game_tick', 0)}"
            action = "INFRA_ERROR"
        elif r.get("phase") == "faction_draft":
            state_str = f"选阵营：{r.get('faction_zh', '')}"
            action = f"DRAFT:{dec.get('faction_zh', '')} ({dec.get('doctrine', '')})"
        else:
            state_str = (
                f"Tick {r.get('game_tick', 0)} | $:{st.get('credits', 0)} "
                f"建筑:{st.get('buildings', 0)} 战车:{st.get('vehicles', 0)} "
                f"步兵:{st.get('infantry', 0)} 击杀:{st.get('kills', 0)} 阵亡:{st.get('losses', 0)}"
            )
            action = f"{dec.get('order', '')} -> {dec.get('target_commander', '')} ({dec.get('priority_build', '')})"
        timeline.append(
            {
                "turn": _safe_int(r.get("round"), idx),
                "actor": mid,
                "model_id": mid,
                "action": action,
                "inner_os": str(dec.get("inner_os") or ""),
                "public_speech": "",
                "state_summary": state_str,
                "tokens": _safe_int(r.get("tokens"), 0),
                "latency_ms": _safe_float(r.get("latency_ms"), 0.0),
                "status": status,
            }
        )

    def _ra2_state_score(st: Dict[str, Any]) -> float:
        return max(
            0.0,
            _safe_float(st.get("credits")) * 0.1
            + _safe_float(st.get("buildings")) * 100.0
            + _safe_float(st.get("vehicles")) * 80.0
            + _safe_float(st.get("infantry")) * 30.0
            + _safe_float(st.get("kills")) * 40.0
            - _safe_float(st.get("losses")) * 10.0,
        )

    raw_scores: Dict[str, float] = {}
    for mid, mrows in by_model.items():
        states = [x.get("state") for x in mrows if isinstance(x.get("state"), dict)]
        raw_scores[mid] = _ra2_state_score(states[-1]) if states else 0.0

    max_sc = max(raw_scores.values()) if raw_scores else 1.0
    ranks = _assign_competition_ranks(list(raw_scores.items()), higher_is_better=True)

    participants: List[Dict[str, Any]] = []
    for mid, mrows in sorted(by_model.items()):
        statuses = [classify_turn_status(r) for r in mrows]
        infra = sum(1 for s in statuses if s == "INVALID_INFRA")
        inv_act = sum(1 for s in statuses if s == "INVALID_MODEL_ACTION")
        toks = sum(_safe_int(r.get("tokens")) for r in mrows)
        # Only average latency across valid-connectivity calls
        lats = [
            _safe_float(r.get("latency_ms"))
            for r, st in zip(mrows, statuses)
            if st != "INVALID_INFRA" and _safe_float(r.get("latency_ms")) > 0
        ]
        raw_sc = raw_scores[mid]
        participants.append(
            {
                "model_id": mid,
                "harness": "chronodivide-live",
                "rank": ranks[mid],
                "raw_score": raw_sc,
                "normalized_score": _clamp(0.0, 100.0, (raw_sc / max(1.0, max_sc)) * 100.0),
                "tokens": toks,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "latency_ms": (sum(lats) / len(lats)) if lats else 0.0,
                "turns": len(mrows),
                "invalid_infra_count": infra,
                "invalid_action_count": inv_act,
                "won": ranks[mid] == 1,
                "faction": str(mrows[0].get("faction_zh") or ""),
            }
        )

    winner = min(participants, key=lambda p: (p["rank"], -p["raw_score"]))["model_id"]
    opening_hash = _content_hash(
        [(r.get("ts"), r.get("commander"), r.get("faction_zh"), r.get("round")) for r in rows[:4]]
    )
    topo, semver, hollow = resolve_game_topology("rts_ra2_wc3", player_count=len(participants), suite=suite)
    return [
        _finalize_match(
            canonical_game_id="rts_ra2_wc3",
            rule_semver=semver,
            topology=topo,
            hollow_point=hollow,
            source_schema="ra2_chronodivide_20261226_v1",
            trace_path=rel_path,
            timestamp=max(timestamps) if timestamps else "2026-12-26T00:00:00Z",
            seed=None,
            seed_or_init_hash=f"init:{opening_hash}",
            track="cross-model",
            turn_count=len(rows),
            participants=participants,
            replay_timeline=timeline,
            headline_zh=f"红警2 Chrono Divide 4大模型实机混战：{winner} 夺冠（已隔离 3 次 HTTP 502 基础设施异常）",
            winner=winner,
            suite=suite,
            alias_map=alias_map,
            forbidden_nicknames=forbidden_nicknames,
            game_name_zh_override="红警2 · Chrono Divide 4大模型实机赛",
            extra_meta={"engine": "chronodivide", "final_tick": max(_safe_int(r.get("game_tick")) for r in rows)},
            strict_privacy=strict_privacy,
        )
    ]


def _parse_pvz_4ai(
    rows: List[Dict[str, Any]],
    rel_path: str,
    suite: Dict[str, Any],
    alias_map: Dict[str, str],
    forbidden_nicknames: Tuple[str, ...],
    strict_privacy: bool,
) -> List[Dict[str, Any]]:
    meta = next((r for r in rows if r.get("type") == "match_meta"), {})
    summary = next((r for r in rows if r.get("type") == "match_summary"), meta)
    turns = [r for r in rows if r.get("type") == "turn"]

    by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    timeline: List[Dict[str, Any]] = []
    for t in turns:
        mid = validate_model_alias(t.get("model"), alias_map=alias_map)
        by_model[mid].append(t)
        status = classify_turn_status(t)
        req = t.get("actions_requested") or []
        timeline.append(
            {
                "turn": _safe_int(t.get("turn"), 0),
                "actor": mid,
                "model_id": mid,
                "action": f"{t.get('tactic_tag', '')} ({len(req)} plants)",
                "inner_os": str(t.get("inner_os") or ""),
                "public_speech": str(t.get("public_call") or ""),
                "state_summary": (
                    f"Wave {t.get('wave', 0)} | 阳光:{t.get('sun_before', 0)}->{t.get('sun_after', 0)} "
                    f"击杀:{t.get('zombies_killed', 0)} 割草机:{t.get('lawnmowers_intact', 0)}"
                ),
                "tokens": _safe_int(t.get("tokens"), 0),
                "latency_ms": _safe_float(t.get("latency_ms"), 0.0),
                "status": status,
            }
        )

    lb = summary.get("leaderboard") or meta.get("leaderboard") or []
    participants: List[Dict[str, Any]] = []
    for item in lb:
        mid = validate_model_alias(item.get("official_name") or item.get("key"), alias_map=alias_map)
        mrows = by_model.get(mid, [])
        statuses = [classify_turn_status(r) for r in mrows]
        infra = sum(1 for s in statuses if s == "INVALID_INFRA")
        inv_act = sum(1 for s in statuses if s == "INVALID_MODEL_ACTION")
        failed_attempts = _safe_int(item.get("failed_actions_count"), inv_act)
        raw_sc = _safe_float(item.get("survival_score"), 0.0)
        norm_sc = _clamp(0.0, 100.0, raw_sc / 12.0)
        rk = _safe_int(item.get("rank"), 1)
        participants.append(
            {
                "model_id": mid,
                "harness": "playwright-lockstep",
                "rank": rk,
                "raw_score": raw_sc,
                "normalized_score": norm_sc,
                "tokens": _safe_int(item.get("total_tokens"), sum(_safe_int(r.get("tokens")) for r in mrows)),
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "latency_ms": _safe_float(item.get("avg_latency_ms"), 0.0),
                "turns": len(mrows),
                "invalid_infra_count": infra,
                "invalid_action_count": inv_act,
                "raw_violation_count": failed_attempts,
                "failed_action_attempts": failed_attempts,
                "won": rk == 1,
                "outcome": str(item.get("outcome") or ""),
            }
        )

    winner = min(participants, key=lambda p: p["rank"])["model_id"]
    seed = meta.get("seed", 20261226)
    init_hash = f"seed:{seed}:pvz4ai:{_content_hash([meta.get('game'), meta.get('recorded_at'), len(turns)])}"
    ts = _normalize_iso_utc(summary.get("recorded_at") or meta.get("recorded_at")) or "2026-12-26T00:00:00Z"
    topo, semver, hollow = resolve_game_topology("pvz_survival", player_count=len(participants), suite=suite)
    return [
        _finalize_match(
            canonical_game_id="pvz_survival",
            rule_semver=semver,
            topology=topo,
            hollow_point=hollow,
            source_schema="pvz_4ai_v1",
            trace_path=rel_path,
            timestamp=ts,
            seed=seed,
            seed_or_init_hash=init_hash,
            track="cross-model",
            turn_count=len(turns),
            participants=participants,
            replay_timeline=timeline,
            headline_zh=f"植物大战僵尸 6波生存赛：{winner} 以最高生存分夺冠（4/4 通关）",
            winner=winner,
            suite=suite,
            alias_map=alias_map,
            forbidden_nicknames=forbidden_nicknames,
            game_name_zh_override="植物大战僵尸 · 4AI 6波生存赛",
            extra_meta={"variant": "6_wave_survival", "execution_mode": str(meta.get("execution_mode") or "")},
            strict_privacy=strict_privacy,
        )
    ]


def _parse_pvz_blind(
    rows: List[Dict[str, Any]],
    rel_path: str,
    suite: Dict[str, Any],
    alias_map: Dict[str, str],
    forbidden_nicknames: Tuple[str, ...],
    strict_privacy: bool,
) -> List[Dict[str, Any]]:
    meta = next((r for r in rows if r.get("type") == "match_meta"), {})
    turns = [r for r in rows if r.get("type") == "turn"]
    summaries = {
        validate_model_alias(r.get("model"), alias_map=alias_map): r
        for r in rows
        if r.get("type") == "model_summary"
    }

    by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    timeline: List[Dict[str, Any]] = []
    for t in turns:
        mid = validate_model_alias(t.get("model"), alias_map=alias_map)
        by_model[mid].append(t)
        status = classify_turn_status(t)
        req = t.get("actions_requested") or []
        exe = t.get("actions_executed") or []
        timeline.append(
            {
                "turn": _safe_int(t.get("turn"), 0),
                "actor": mid,
                "model_id": mid,
                "action": f"{t.get('tactic_tag', '')} ({len(exe)}/{len(req)} executed)",
                "inner_os": str(t.get("inner_os") or ""),
                "public_speech": "",
                "state_summary": (
                    f"Wave {t.get('wave', 0)} | 阳光:{t.get('sun_before', 0)}->{t.get('sun_after', 0)} "
                    f"击杀:{t.get('zombies_killed', 0)} 割草机:{t.get('lawnmowers_intact', 0)}"
                ),
                "tokens": _safe_int(t.get("tokens"), 0),
                "latency_ms": _safe_float(t.get("latency_ms"), 0.0),
                "status": status,
            }
        )

    lb = meta.get("leaderboard") or []
    participants: List[Dict[str, Any]] = []
    for item in lb:
        mid = validate_model_alias(item.get("official_name") or item.get("key"), alias_map=alias_map)
        mrows = by_model.get(mid, [])
        msum = summaries.get(mid, item)
        statuses = [classify_turn_status(r) for r in mrows]
        infra = sum(1 for s in statuses if s == "INVALID_INFRA")
        inv_act = sum(1 for s in statuses if s == "INVALID_MODEL_ACTION")
        failed_attempts = sum(
            max(0, len(r.get("actions_requested") or []) - len(r.get("actions_executed") or []))
            for r in mrows
        )
        mowers = _safe_int(msum.get("lawnmowers_remaining", item.get("lawnmowers_remaining")), 0)
        eaten = _safe_int(msum.get("plants_eaten", item.get("plants_eaten")), 0)
        killed = _safe_int(msum.get("zombies_killed", item.get("zombies_killed")), 0)
        sun_col = _safe_float(msum.get("sun_collected_amount", item.get("sun_collected_amount")), 0.0)
        survived = _safe_float(msum.get("survived_sec", item.get("survived_sec")), 0.0)
        raw_sc = round(
            mowers * 200.0 + killed * 20.0 + sun_col * 0.1 - eaten * 15.0 - survived * 0.5,
            2,
        )
        victory = str(msum.get("outcome") or item.get("outcome") or "").upper() == "VICTORY"
        norm_sc = _clamp(
            0.0,
            100.0,
            (50.0 if victory else 15.0)
            + mowers * 6.0
            + max(0.0, 14.0 - eaten * 1.1)
            + min(6.0, sun_col / 600.0),
        )
        lats = [_safe_float(r.get("latency_ms")) for r in mrows if _safe_float(r.get("latency_ms")) > 0]
        rk = _safe_int(item.get("rank"), 1)
        participants.append(
            {
                "model_id": mid,
                "harness": "blind-zero-shot",
                "rank": rk,
                "raw_score": raw_sc,
                "normalized_score": norm_sc,
                "tokens": sum(_safe_int(r.get("tokens")) for r in mrows),
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "latency_ms": (sum(lats) / len(lats)) if lats else 0.0,
                "turns": len(mrows),
                "invalid_infra_count": infra,
                "invalid_action_count": inv_act,
                "raw_violation_count": failed_attempts,
                "failed_action_attempts": failed_attempts,
                "won": rk == 1,
                "outcome": str(msum.get("outcome") or item.get("outcome") or ""),
            }
        )

    winner = min(participants, key=lambda p: p["rank"])["model_id"]
    seed = meta.get("seed", 20261226)
    init_hash = f"seed:{seed}:pvzblind:{_content_hash([meta.get('game'), meta.get('recorded_at'), len(turns)])}"
    ts = _normalize_iso_utc(meta.get("recorded_at")) or "2026-12-26T00:00:00Z"
    topo, semver, hollow = resolve_game_topology("pvz_survival", player_count=len(participants), suite=suite)
    return [
        _finalize_match(
            canonical_game_id="pvz_survival",
            rule_semver=semver,
            topology=topo,
            hollow_point=hollow,
            source_schema="pvz_blind_v1",
            trace_path=rel_path,
            timestamp=ts,
            seed=seed,
            seed_or_init_hash=init_hash,
            track="cross-model",
            turn_count=len(turns),
            participants=participants,
            replay_timeline=timeline,
            headline_zh=f"植物大战僵尸 Level 1-4 零样本盲测：{winner} 零失误全割草机夺冠",
            winner=winner,
            suite=suite,
            alias_map=alias_map,
            forbidden_nicknames=forbidden_nicknames,
            game_name_zh_override="植物大战僵尸 · Level 1-4 盲测",
            extra_meta={"variant": "level_1_4_blind"},
            strict_privacy=strict_privacy,
        )
    ]


def _score_fc_tank_coop_team(
    *,
    eagle_alive: bool,
    eagle_walls: int,
    total_kills: int,
    friendly_fire_penalty: int,
) -> Tuple[float, float]:
    raw_sc = (500.0 if eagle_alive else 0.0) + eagle_walls * 50.0 + total_kills * 40.0 - friendly_fire_penalty * 25.0
    raw_sc = max(0.0, raw_sc)
    norm_sc = _clamp(
        0.0,
        100.0,
        (45.0 if eagle_alive else 0.0)
        + min(25.0, eagle_walls * 3.125)
        + min(30.0, total_kills * 2.5)
        - min(20.0, friendly_fire_penalty * 3.0),
    )
    return round(raw_sc, 2), round(norm_sc, 2)


def _parse_fc_tank_2ai_coop(
    rows: List[Dict[str, Any]],
    rel_path: str,
    suite: Dict[str, Any],
    alias_map: Dict[str, str],
    forbidden_nicknames: Tuple[str, ...],
    strict_privacy: bool,
) -> List[Dict[str, Any]]:
    header = rows[0]
    ts = _normalize_iso_utc(header.get("recorded_at_utc")) or "2026-12-26T00:00:00Z"
    matches: List[Dict[str, Any]] = []
    topo, semver, hollow = resolve_game_topology("fc_tank_coop", player_count=2, suite=suite)

    for rnd in header.get("rounds") or []:
        rid = str(rnd.get("round_id") or "")
        p1_mid = validate_model_alias(rnd.get("p1"), alias_map=alias_map)
        p2_mid = validate_model_alias(rnd.get("p2"), alias_map=alias_map)
        stats = rnd.get("stats") or {}
        ended_reason = str(rnd.get("ended_reason") or "")
        eagle_alive = "EAGLE_DESTROYED" not in ended_reason.upper()
        eagle_walls = _safe_int(rnd.get("final_eagle_walls_intact"), 0)
        total_kills = _safe_int(stats.get("p1_kills")) + _safe_int(stats.get("p2_kills"))
        ff_pen = _safe_int(stats.get("friendly_fire_shield_hits")) + _safe_int(stats.get("friendly_fire_kills")) * 3
        team_raw, team_norm = _score_fc_tank_coop_team(
            eagle_alive=eagle_alive,
            eagle_walls=eagle_walls,
            total_kills=total_kills,
            friendly_fire_penalty=ff_pen,
        )

        rnd_rows = [r for r in rows[1:] if str(r.get("round_id") or "") == rid]
        dec_by_slot: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        timeline: List[Dict[str, Any]] = []
        for idx, r in enumerate(rnd_rows, start=1):
            ev_type = str(r.get("event_type") or "")
            if ev_type == "llm_decision":
                slot = str(r.get("slot") or "")
                mid = validate_model_alias(r.get("official_model"), alias_map=alias_map)
                dec_by_slot[slot].append(r)
                dec = r.get("decision") or {}
                timeline.append(
                    {
                        "turn": _safe_int(r.get("tick_no"), idx),
                        "actor": f"{slot}:{mid}",
                        "model_id": mid,
                        "action": f"{dec.get('dir', '')} fire={dec.get('fire', False)}",
                        "inner_os": str(dec.get("inner_os") or ""),
                        "public_speech": str(dec.get("team_chat") or ""),
                        "state_summary": f"{rid} tick {r.get('tick_no', idx)}",
                        "tokens": _safe_int(r.get("tokens"), 0),
                        "latency_ms": _safe_float(r.get("latency_ms"), 0.0),
                        "status": classify_turn_status(r),
                    }
                )
            elif ev_type == "game_event":
                timeline.append(
                    {
                        "turn": _safe_int(r.get("tick_no"), idx),
                        "actor": "SYSTEM",
                        "model_id": "SYSTEM",
                        "action": str(r.get("kind") or ""),
                        "inner_os": "",
                        "public_speech": str(r.get("summary_zh") or ""),
                        "state_summary": f"{rid} game_tick {r.get('game_tick', 0)}",
                        "tokens": 0,
                        "latency_ms": 0.0,
                        "status": "OK",
                    }
                )

        # Co-op invariant: teammates share identical team score and rank=1 (NEVER ranked against each other!)
        participants: List[Dict[str, Any]] = []
        for slot, mid in (("P1", p1_mid), ("P2", p2_mid)):
            srows = dec_by_slot.get(slot, [])
            statuses = [classify_turn_status(x) for x in srows]
            infra = sum(1 for s in statuses if s == "INVALID_INFRA")
            inv_act = sum(1 for s in statuses if s == "INVALID_MODEL_ACTION")
            toks = sum(_safe_int(x.get("tokens")) for x in srows)
            lats = [_safe_float(x.get("latency_ms")) for x in srows if _safe_float(x.get("latency_ms")) > 0]
            participants.append(
                {
                    "model_id": mid,
                    "harness": "fc-tank-coop",
                    "role": slot,
                    "team_id": f"coop_{rid}",
                    "rank": 1,
                    "raw_score": team_raw,
                    "normalized_score": team_norm,
                    "tokens": toks,
                    "prompt_tokens": 0,
                    "completion_tokens": 0,
                    "latency_ms": (sum(lats) / len(lats)) if lats else 0.0,
                    "turns": len(srows),
                    "invalid_infra_count": infra,
                    "invalid_action_count": inv_act,
                    "won": eagle_alive,
                    "outcome": ended_reason,
                }
            )

        turn_cnt = sum(p["turns"] for p in participants)
        init_hash = f"coop:{_content_hash([header.get('episode_slug'), rid, ended_reason, stats])}"
        outcome_zh = "守家存活" if eagle_alive else "老家被毁"
        matches.append(
            _finalize_match(
                canonical_game_id="fc_tank_coop",
                rule_semver=semver,
                topology=topo,
                hollow_point=hollow,
                source_schema="fc_tank_2ai_coop_v1",
                trace_path=rel_path,
                timestamp=ts,
                seed=None,
                seed_or_init_hash=init_hash,
                track="cross-model",
                turn_count=turn_cnt,
                participants=participants,
                replay_timeline=timeline,
                headline_zh=f"FC 坦克双AI合作 {rid}（{p1_mid} + {p2_mid}）：{outcome_zh}，团队击毁 {total_kills}（共享分 {team_norm:.1f}）",
                winner=f"team_{rid}" if eagle_alive else "pve_enemies",
                suite=suite,
                alias_map=alias_map,
                forbidden_nicknames=forbidden_nicknames,
                game_name_zh_override=f"FC 坦克大战 · 双AI合作 ({rid})",
                extra_meta={
                    "round_id": rid,
                    "eagle_alive": eagle_alive,
                    "eagle_killer": rnd.get("eagle_killer"),
                    "total_kills": total_kills,
                    "coop_shared_score": True,
                    "excluded_from_track_a_rd": True,
                },
                strict_privacy=strict_privacy,
            )
        )
    return matches


def _parse_fc_tank_coop(
    rows: List[Dict[str, Any]],
    rel_path: str,
    suite: Dict[str, Any],
    alias_map: Dict[str, str],
    forbidden_nicknames: Tuple[str, ...],
    strict_privacy: bool,
) -> List[Dict[str, Any]]:
    metas = [r for r in rows if r.get("type") == "match_meta"]
    matches: List[Dict[str, Any]] = []
    topo, semver, hollow = resolve_game_topology("fc_tank_coop", player_count=2, suite=suite)

    for meta in metas:
        team_id = str(meta.get("team") or "")
        seed = meta.get("seed", 20261226)
        p1_mid = validate_model_alias(meta.get("p1_model"), alias_map=alias_map)
        p2_mid = validate_model_alias(meta.get("p2_model"), alias_map=alias_map)
        eagle_alive = bool(meta.get("eagle_alive", True))
        eagle_walls = _safe_int(meta.get("base_wall_hp"), 8)
        total_kills = _safe_int(meta.get("total_kills"), 0)
        ff = meta.get("friendly_fire_stuns") or {}
        ff_pen = _safe_int(ff.get("P1")) + _safe_int(ff.get("P2"))
        team_raw, team_norm = _score_fc_tank_coop_team(
            eagle_alive=eagle_alive,
            eagle_walls=eagle_walls,
            total_kills=total_kills,
            friendly_fire_penalty=ff_pen,
        )

        trows = [r for r in rows if r.get("type") == "turn" and str(r.get("team") or "") == team_id]
        timeline: List[Dict[str, Any]] = []
        for r in trows:
            p1 = r.get("p1") or {}
            p2 = r.get("p2") or {}
            timeline.append(
                {
                    "turn": _safe_int(r.get("round"), 0),
                    "actor": f"{p1_mid}+{p2_mid}",
                    "model_id": p1_mid,
                    "action": f"P1:{p1.get('move','')}{'*' if p1.get('shoot') else ''} | P2:{p2.get('move','')}{'*' if p2.get('shoot') else ''}",
                    "inner_os": f"P1: {p1.get('os', '')} || P2: {p2.get('os', '')}",
                    "public_speech": "",
                    "state_summary": f"Tick {r.get('tick', 0)} | 基地HP:{r.get('base_wall_hp', 8)} 残敌:{r.get('enemies_remaining', 0)}",
                    "tokens": 0,
                    "latency_ms": 0.0,
                    "status": classify_turn_status(r),
                }
            )

        participants: List[Dict[str, Any]] = []
        for slot, mid in (("P1", p1_mid), ("P2", p2_mid)):
            participants.append(
                {
                    "model_id": mid,
                    "harness": "fc-tank-coop",
                    "role": slot,
                    "team_id": team_id,
                    "rank": 1,
                    "raw_score": team_raw,
                    "normalized_score": team_norm,
                    "tokens": 0,
                    "prompt_tokens": 0,
                    "completion_tokens": 0,
                    "latency_ms": 0.0,
                    "turns": len(trows),
                    "invalid_infra_count": 0,
                    "invalid_action_count": 0,
                    "won": eagle_alive,
                    "outcome": str(meta.get("outcome") or ""),
                }
            )

        ts = _date_iso_from_token(str(seed)) or "2026-12-26T00:00:00Z"
        init_hash = f"seed:{seed}:coop:{team_id}:{_content_hash([meta.get('total_ticks'), total_kills, ff_pen])}"
        matches.append(
            _finalize_match(
                canonical_game_id="fc_tank_coop",
                rule_semver=semver,
                topology=topo,
                hollow_point=hollow,
                source_schema="fc_tank_coop_v1",
                trace_path=rel_path,
                timestamp=ts,
                seed=seed,
                seed_or_init_hash=init_hash,
                track="cross-model",
                turn_count=len(trows),
                participants=participants,
                replay_timeline=timeline,
                headline_zh=f"FC 坦克双AI合作 {team_id}（{p1_mid} + {p2_mid}）：共享团队分 {team_norm:.1f}，击毁 {total_kills}",
                winner=team_id if eagle_alive else "pve_enemies",
                suite=suite,
                alias_map=alias_map,
                forbidden_nicknames=forbidden_nicknames,
                game_name_zh_override=f"FC 坦克大战 · 双AI合作 ({team_id})",
                extra_meta={
                    "team_id": team_id,
                    "eagle_alive": eagle_alive,
                    "total_kills": total_kills,
                    "friendly_fire_stuns": ff_pen,
                    "coop_shared_score": True,
                    "excluded_from_track_a_rd": True,
                },
                strict_privacy=strict_privacy,
            )
        )
    return matches


def _parse_musket_brawl(
    rows: List[Dict[str, Any]],
    rel_path: str,
    suite: Dict[str, Any],
    alias_map: Dict[str, str],
    forbidden_nicknames: Tuple[str, ...],
    strict_privacy: bool,
) -> List[Dict[str, Any]]:
    by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    timeline: List[Dict[str, Any]] = []

    for r in rows:
        mid = validate_model_alias(r.get("api_model") or r.get("model"), alias_map=alias_map)
        by_model[mid].append(r)
        act = r.get("action") or {}
        res = r.get("result") or {}
        timeline.append(
            {
                "turn": _safe_int(r.get("tick"), 0),
                "actor": mid,
                "model_id": mid,
                "action": f"{act.get('tactic', '')} move={act.get('move', '')} shoot={act.get('shoot', False)}",
                "inner_os": str(act.get("os") or ""),
                "public_speech": "",
                "state_summary": (
                    f"HP:{res.get('hp', 0)} K/D:{res.get('player_kills', 0)}/{res.get('player_deaths', 0)} "
                    f"比分:{res.get('team_score', [0, 0])}"
                ),
                "tokens": _safe_int(r.get("tokens"), 0),
                "latency_ms": _safe_float(r.get("latency_ms"), 0.0),
                "status": classify_turn_status(r),
            }
        )

    # Suite formula: clamp(0, 100, min(60, kills * 6) + max(0, 25 - deaths * 5) + (won ? 15 : 0))
    scored: List[Tuple[str, float]] = []
    per_model_meta: Dict[str, Dict[str, Any]] = {}
    for mid, mrows in by_model.items():
        mrows_sorted = sorted(mrows, key=lambda x: _safe_int(x.get("tick")))
        last_res = mrows_sorted[-1].get("result") or {}
        kills = _safe_int(last_res.get("player_kills"), 0)
        deaths = _safe_int(last_res.get("player_deaths"), 0)
        won = last_res.get("game_win") is True
        norm_sc = _clamp(0.0, 100.0, min(60.0, kills * 6.0) + max(0.0, 25.0 - deaths * 5.0) + (15.0 if won else 0.0))
        tscore = last_res.get("team_score") or [0, 0]
        raw_sc = round(norm_sc + (_safe_float(tscore[0]) - _safe_float(tscore[1])) * 0.01, 3)
        scored.append((mid, norm_sc))
        per_model_meta[mid] = {
            "norm_sc": norm_sc,
            "raw_sc": raw_sc,
            "won": won,
            "kills": kills,
            "deaths": deaths,
            "team_score": tscore,
        }

    ranks = _assign_competition_ranks(scored, higher_is_better=True)
    participants: List[Dict[str, Any]] = []
    for mid, mrows in sorted(by_model.items()):
        statuses = [classify_turn_status(x) for x in mrows]
        infra = sum(1 for s in statuses if s == "INVALID_INFRA")
        inv_act = sum(1 for s in statuses if s == "INVALID_MODEL_ACTION")
        lats = [_safe_float(x.get("latency_ms")) for x in mrows if _safe_float(x.get("latency_ms")) > 0]
        pm = per_model_meta[mid]
        participants.append(
            {
                "model_id": mid,
                "harness": "musket-brawl-3v3",
                "rank": ranks[mid],
                "raw_score": pm["raw_sc"],
                "normalized_score": pm["norm_sc"],
                "tokens": sum(_safe_int(x.get("tokens")) for x in mrows),
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "latency_ms": (sum(lats) / len(lats)) if lats else 0.0,
                "turns": len(mrows),
                "invalid_infra_count": infra,
                "invalid_action_count": inv_act,
                "won": ranks[mid] == 1,
                "outcome": "VICTORY" if pm["won"] else "UNFINISHED",
            }
        )

    winner = min(participants, key=lambda p: (p["rank"], -p["raw_score"]))["model_id"]
    opening_hash = _content_hash(
        [(r.get("model"), r.get("tick"), r.get("action", {}).get("tactic"), r.get("mode")) for r in rows[:4]]
    )
    ts = _date_iso_from_token(Path(rel_path).name) or "2026-12-26T00:00:00Z"
    topo, semver, hollow = resolve_game_topology("nas_waky_musket_brawl", player_count=len(participants), suite=suite)
    return [
        _finalize_match(
            canonical_game_id="nas_waky_musket_brawl",
            rule_semver=semver,
            topology=topo,
            hollow_point=hollow,
            source_schema="musket_brawl_v1",
            trace_path=rel_path,
            timestamp=ts,
            seed=None,
            seed_or_init_hash=f"init:{opening_hash}",
            track="cross-model",
            turn_count=len(rows),
            participants=participants,
            replay_timeline=timeline,
            headline_zh=f"火枪大乱斗 3v3 团队竞技：{winner} 凭击杀与胜场领先夺冠",
            winner=winner,
            suite=suite,
            alias_map=alias_map,
            forbidden_nicknames=forbidden_nicknames,
            extra_meta={"mode": str(rows[0].get("mode") or "")},
            strict_privacy=strict_privacy,
        )
    ]


def _parse_nervous_cat(
    rows: List[Dict[str, Any]],
    rel_path: str,
    suite: Dict[str, Any],
    alias_map: Dict[str, str],
    forbidden_nicknames: Tuple[str, ...],
    strict_privacy: bool,
) -> List[Dict[str, Any]]:
    header = next((r for r in rows if r.get("type") == "match_header"), {})
    turns = [r for r in rows if r.get("type") == "turn"]
    summaries = {
        validate_model_alias(r.get("model"), alias_map=alias_map): r
        for r in rows
        if r.get("type") == "model_summary"
    }

    by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    timeline: List[Dict[str, Any]] = []
    for t in turns:
        mid = validate_model_alias(t.get("model"), alias_map=alias_map)
        by_model[mid].append(t)
        act = t.get("action") or {}
        status = classify_turn_status(t)
        timeline.append(
            {
                "turn": _safe_int(t.get("step"), 0),
                "actor": mid,
                "model_id": mid,
                "action": f"place({act.get('col')},{act.get('row')}) {t.get('strategy', '')}",
                "inner_os": str(t.get("os") or ""),
                "public_speech": "",
                "state_summary": (
                    f"cat:{t.get('cat_before')}->{t.get('cat_after')} "
                    f"dist:{t.get('escape_dist_before')}->{t.get('escape_dist_after')}"
                ),
                "tokens": 0,
                "latency_ms": _safe_float(t.get("latency_ms"), 0.0),
                "status": status,
            }
        )

    participants: List[Dict[str, Any]] = []
    for mid, msum in sorted(summaries.items()):
        mrows = by_model.get(mid, [])
        statuses = [classify_turn_status(r) for r in mrows]
        infra = sum(1 for s in statuses if s == "INVALID_INFRA")
        inv_act = sum(1 for s in statuses if s == "INVALID_MODEL_ACTION")
        retry_total = sum(_safe_int(r.get("retries"), 0) for r in mrows)
        outcome = str(msum.get("outcome") or "").upper()
        steps = _safe_int(msum.get("steps"), len(mrows))
        enclosed_at = msum.get("enclosed_at_step")
        if outcome == "TRAPPED":
            enc = _safe_int(enclosed_at, steps)
            raw_sc = round(100.0 - enc, 2)
            norm_sc = _clamp(0.0, 100.0, 65.0 + max(0.0, (25.0 - enc) * 2.0))
        else:
            raw_sc = round(float(steps), 2)
            norm_sc = _clamp(0.0, 45.0, steps * 5.0)
        rk = _safe_int(msum.get("rank"), 1)
        participants.append(
            {
                "model_id": mid,
                "harness": "solo-hex-trap",
                "rank": rk,
                "raw_score": raw_sc,
                "normalized_score": norm_sc,
                "tokens": _safe_int(msum.get("total_tokens"), 0),
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "latency_ms": _safe_float(msum.get("avg_latency_ms"), 0.0),
                "turns": len(mrows),
                "invalid_infra_count": infra,
                "invalid_action_count": inv_act,
                "raw_violation_count": max(retry_total, _safe_int(msum.get("invalid_retries"), 0)),
                "won": outcome == "TRAPPED" and rk == 1,
                "outcome": outcome,
            }
        )

    winner = min(participants, key=lambda p: p["rank"])["model_id"]
    seed = header.get("seed", 20261226)
    board_hash = str(header.get("initial_board_hash") or f"seed:{seed}")
    ts = _normalize_iso_utc(header.get("created_at")) or "2026-12-26T00:00:00Z"
    topo, semver, hollow = resolve_game_topology("nervous_cat", player_count=len(participants), suite=suite)
    return [
        _finalize_match(
            canonical_game_id="nervous_cat",
            rule_semver=semver,
            topology=topo,
            hollow_point=hollow,
            source_schema="nervous_cat_v1",
            trace_path=rel_path,
            timestamp=ts,
            seed=seed,
            seed_or_init_hash=board_hash,
            track="cross-model",
            turn_count=len(turns),
            participants=participants,
            replay_timeline=timeline,
            headline_zh=f"围住神经猫 9×9 六角格单人规划：{winner} 最快围杀猫（solo_env 不计入 Track A PvP RD）",
            winner=winner,
            suite=suite,
            alias_map=alias_map,
            forbidden_nicknames=forbidden_nicknames,
            extra_meta={
                "initial_board_hash": board_hash,
                "excluded_from_track_a_rd": True,
            },
            strict_privacy=strict_privacy,
        )
    ]


def _parse_bench_run_v1(
    rows: List[Dict[str, Any]],
    rel_path: str,
    suite: Dict[str, Any],
    alias_map: Dict[str, str],
    forbidden_nicknames: Tuple[str, ...],
    strict_privacy: bool,
) -> List[Dict[str, Any]]:
    # Build game alias resolver from suite
    game_alias_map: Dict[str, str] = {}
    for g in suite.get("games", []):
        gid = str(g["id"])
        game_alias_map[gid.lower()] = gid
        for a in g.get("trace_game_id_aliases", []):
            game_alias_map[str(a).strip().lower()] = gid
    for gid in EXTENSION_GAME_META:
        game_alias_map[gid.lower()] = gid

    headers: Dict[str, Dict[str, Any]] = {}
    turns_by_mid: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    results: Dict[str, Dict[str, Any]] = {}

    for r in rows:
        ev = r.get("event")
        mid_key = str(r.get("match_id") or "")
        if ev == "match_header":
            headers[mid_key] = r
        elif ev == "turn":
            turns_by_mid[mid_key].append(r)
        elif ev == "match_result":
            results[mid_key] = r

    matches: List[Dict[str, Any]] = []
    for mid_key in sorted(results.keys()):
        res = results[mid_key]
        hdr = headers.get(mid_key, {})
        raw_gid = str(res.get("game_id") or hdr.get("game_id") or "h5_arcade_blind")
        gid = game_alias_map.get(raw_gid.strip().lower(), raw_gid)
        track = str(res.get("track") or hdr.get("track") or "cross-model")
        ts = _normalize_iso_utc(res.get("timestamp") or hdr.get("timestamp")) or "2026-12-26T00:00:00Z"
        seed = res.get("seed", hdr.get("seed", 0))
        mturns = turns_by_mid.get(mid_key, [])

        turn_stats: Dict[str, Dict[str, int]] = defaultdict(
            lambda: {"turns": 0, "infra": 0, "inv_act": 0}
        )
        timeline: List[Dict[str, Any]] = []
        for idx, t in enumerate(mturns, start=1):
            tmid = validate_model_alias(t.get("model_id") or t.get("actor"), alias_map=alias_map)
            status = classify_turn_status(t)
            turn_stats[tmid]["turns"] += 1
            if status == "INVALID_INFRA":
                turn_stats[tmid]["infra"] += 1
            elif status == "INVALID_MODEL_ACTION":
                turn_stats[tmid]["inv_act"] += 1
            timeline.append(
                {
                    "turn": _safe_int(t.get("turn"), idx),
                    "actor": str(t.get("actor") or tmid),
                    "model_id": tmid,
                    "action": str(t.get("action") or ""),
                    "inner_os": str(t.get("inner_os") or ""),
                    "public_speech": str(t.get("public_speech") or ""),
                    "state_summary": str(t.get("state_summary") or ""),
                    "tokens": _safe_int(t.get("tokens"), 0),
                    "latency_ms": _safe_float(t.get("latency_ms"), 0.0),
                    "status": status,
                }
            )

        participants: List[Dict[str, Any]] = []
        for p in res.get("participants") or []:
            if p.get("excluded_from_ranking") or p.get("skipped_quota"):
                continue
            pmid = validate_model_alias(p.get("model_id"), alias_map=alias_map, allow_non_llm=True)
            if is_non_llm_actor(pmid):
                continue
            ts_rec = turn_stats.get(pmid, {"turns": 0, "infra": 0, "inv_act": 0})
            turns_n = _safe_int(p.get("turns"), ts_rec["turns"])
            raw_viols = _safe_int(p.get("violation_count", p.get("violations")), ts_rec["inv_act"])
            infra_n = ts_rec["infra"]
            # If turn rows exist, use exact turn-level invalid action count; else clamp raw violations
            if ts_rec["turns"] > 0:
                inv_act_n = ts_rec["inv_act"]
            else:
                inv_act_n = min(max(0, turns_n - infra_n), max(0, raw_viols))
            ptok = _safe_int(p.get("prompt_tokens"), 0)
            ctok = _safe_int(p.get("completion_tokens"), 0)
            ttok = _safe_int(p.get("tokens"), ptok + ctok)
            lat = _safe_float(p.get("avg_latency_ms", p.get("latency_ms")), 0.0)
            rk = _safe_int(p.get("rank"), 1)
            participants.append(
                {
                    "model_id": pmid,
                    "harness": str(p.get("harness") or "react"),
                    "rank": rk,
                    "raw_score": _safe_float(p.get("raw_score"), 0.0),
                    "normalized_score": _safe_float(p.get("normalized_score"), 0.0),
                    "prompt_tokens": ptok,
                    "completion_tokens": ctok,
                    "tokens": ttok,
                    "latency_ms": lat,
                    "turns": turns_n,
                    "invalid_infra_count": infra_n,
                    "invalid_action_count": inv_act_n,
                    "raw_violation_count": raw_viols,
                    "forfeited": bool(p.get("forfeited", False)),
                    "won": rk == 1,
                    "faction": str(p.get("faction") or "") or None,
                }
            )

        if not participants:
            continue

        winner_raw = res.get("winner")
        winner = (
            validate_model_alias(winner_raw, alias_map=alias_map, allow_non_llm=True)
            if winner_raw
            else min(participants, key=lambda x: x["rank"])["model_id"]
        )
        opening_hash = _content_hash(
            [(t.get("turn"), t.get("model_id"), t.get("action"), t.get("state_summary")) for t in mturns[:3]]
        )
        init_hash = f"seed:{seed}:{opening_hash}"
        topo, semver, hollow = resolve_game_topology(gid, player_count=len(participants), suite=suite)
        matches.append(
            _finalize_match(
                canonical_game_id=gid,
                rule_semver=semver,
                topology=topo,
                hollow_point=hollow,
                source_schema="bench_run_v1",
                trace_path=rel_path,
                timestamp=ts,
                seed=seed,
                seed_or_init_hash=init_hash,
                track=track,
                turn_count=len(mturns),
                participants=participants,
                replay_timeline=timeline,
                headline_zh=str(
                    res.get("headline_zh")
                    or f"Bench Run ({res.get('mode', 'live')}) · seed={seed} · Winner: {winner}"
                ),
                winner=winner,
                suite=suite,
                alias_map=alias_map,
                forbidden_nicknames=forbidden_nicknames,
                game_name_zh_override=res.get("game_name_zh") or hdr.get("game_name_zh"),
                extra_meta={
                    "mode": str(res.get("mode") or hdr.get("mode") or ""),
                    "run_id": str(res.get("run_id") or hdr.get("run_id") or ""),
                    "source_match_id": mid_key,
                },
                strict_privacy=strict_privacy,
            )
        )
    return matches


# ---------------------------------------------------------------------------
# Public Ingestion Entrypoints
# ---------------------------------------------------------------------------


def parse_new_trace_file(
    path: Path,
    *,
    repo_root: Optional[Path] = None,
    suite: Optional[Dict[str, Any]] = None,
    alias_map: Optional[Dict[str, str]] = None,
    forbidden_nicknames: Optional[Tuple[str, ...]] = None,
    strict_privacy: bool = True,
) -> List[Dict[str, Any]]:
    """
    Parse a single trace JSONL file read-only into normalized match record(s).
    Format detection and match_uid generation are strictly filename-independent.
    """
    target = Path(path)
    if not target.exists():
        raise FileNotFoundError(f"Trace file not found: {target}")
    src_suite = suite if suite is not None else load_suite()
    amap = alias_map if alias_map is not None else build_alias_map(src_suite)
    nicks = (
        tuple(forbidden_nicknames)
        if forbidden_nicknames is not None
        else build_forbidden_nicknames(src_suite)
    )
    rel_path = _rel_trace_path(target, repo_root)
    rows = _load_jsonl(target)
    fmt = detect_trace_format(rows)
    if fmt == "canary_run_v1":
        # Canary micro-probes feed iq_health_scorer.py (#iq), never Track A PvP Elo.
        return []

    dispatch = {
        "ra2_chronodivide_ep02_v1": _parse_ra2_ep02_82calls,
        "ra2_gonghui_v1": _parse_ra2_gonghui,
        "ra2_chronodivide_20261226_v1": _parse_ra2_chronodivide_20261226,
        "pvz_4ai_v1": _parse_pvz_4ai,
        "pvz_blind_v1": _parse_pvz_blind,
        "fc_tank_2ai_coop_v1": _parse_fc_tank_2ai_coop,
        "fc_tank_coop_v1": _parse_fc_tank_coop,
        "musket_brawl_v1": _parse_musket_brawl,
        "nervous_cat_v1": _parse_nervous_cat,
        "bench_run_v1": _parse_bench_run_v1,
    }
    parser = dispatch.get(fmt)
    if parser is None:
        raise TraceFormatError(f"Unrecognized trace format ({fmt!r}) in {rel_path}")
    return parser(rows, rel_path, src_suite, amap, nicks, strict_privacy)


def normalize_extra_traces(
    *,
    repo_root: Optional[Path] = None,
    traces_dir: Optional[Path] = None,
    runs_root: Optional[Path] = None,
    extra_paths: Optional[Sequence[Path]] = None,
    extra_runs_dirs: Optional[Sequence[Path]] = None,
    suite_path: Optional[Path] = None,
    include_bench_runs: bool = True,
    strict_privacy: bool = True,
) -> List[Dict[str, Any]]:
    """
    Read-only ingestion of ALL 9 new traces + agy_4models + future traces/live_agy_*.jsonl
    + benchmark/runs/live-*/**/*.jsonl, deduplicated deterministically by content-addressed match_uid.
    """
    root = Path(repo_root) if repo_root is not None else REPO_ROOT
    tdir = Path(traces_dir) if traces_dir is not None else root / "traces"
    rroot = Path(runs_root) if runs_root is not None else root / "benchmark" / "runs"
    suite = load_suite(suite_path)
    amap = build_alias_map(suite)
    nicks = build_forbidden_nicknames(suite)

    excluded = {
        str(item.get("path", "")).strip()
        for item in suite.get("excluded_non_live_traces", [])
    }

    candidates: List[Path] = []
    seen_files: Set[Path] = set()

    def _add(p: Path) -> None:
        rp = p.resolve()
        if rp in seen_files or not rp.exists():
            return
        rel = _rel_trace_path(rp, root)
        if rel in excluded:
            return
        seen_files.add(rp)
        candidates.append(rp)

    if extra_paths is not None:
        for p in extra_paths:
            _add(Path(p))
    else:
        for fname in NEW_TRACE_FILENAMES:
            _add(tdir / fname)
        for fname in AGY_LIVE_KNOWN_FILENAMES:
            _add(tdir / fname)
        if tdir.exists():
            for p in sorted(tdir.glob("live_agy_*.jsonl")):
                _add(p)
        if include_bench_runs and rroot.exists():
            for run_dir in sorted(rroot.glob("live-*")):
                if run_dir.is_dir():
                    for p in sorted(run_dir.rglob("*.jsonl")):
                        _add(p)
        if extra_runs_dirs:
            for rdir in extra_runs_dirs:
                rd = Path(rdir)
                if rd.exists():
                    for p in sorted(rd.rglob("*.jsonl")):
                        _add(p)

    # Deduplicate by filename-independent content-addressed match_uid
    by_uid: Dict[str, Dict[str, Any]] = {}
    for fpath in candidates:
        parsed = parse_new_trace_file(
            fpath,
            repo_root=root,
            suite=suite,
            alias_map=amap,
            forbidden_nicknames=nicks,
            strict_privacy=strict_privacy,
        )
        for rec in parsed:
            uid = rec["match_uid"]
            if uid not in by_uid:
                by_uid[uid] = rec

    matches = list(by_uid.values())
    matches.sort(key=lambda m: (m["game_id"], m["timestamp"], m["match_uid"]))
    if strict_privacy:
        verify_no_privacy_leaks(matches, forbidden_nicknames=nicks, check_nicknames=True)
    return matches


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def _build_output_payload(matches: List[Dict[str, Any]]) -> Dict[str, Any]:
    max_ts = max((m["timestamp"] for m in matches if m.get("timestamp")), default="2026-12-26T00:00:00Z")
    by_game: Dict[str, int] = defaultdict(int)
    by_topo: Dict[str, int] = defaultdict(int)
    total_infra = 0
    total_inv_act = 0
    for m in matches:
        by_game[m["game_id"]] += 1
        by_topo[m["topology"]] += 1
        total_infra += _safe_int(m.get("invalid_infra_count"), 0)
        total_inv_act += _safe_int(m.get("invalid_action_count"), 0)
    return {
        "schema": "motionarena.normalized_traces.v1",
        "generated_at": max_ts,
        "match_count": len(matches),
        "by_game": dict(sorted(by_game.items())),
        "by_topology": dict(sorted(by_topo.items())),
        "total_invalid_infra_turns": total_infra,
        "total_invalid_action_turns": total_inv_act,
        "matches": matches,
    }


def _parse_args(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="MotionArena v2.0 Read-Only Trace Normalizer & Fail-Closed Validator"
    )
    parser.add_argument("--check", action="store_true", help="Validate traces and print deterministic summary")
    parser.add_argument("--out", type=Path, default=None, help="Write normalized JSON bundle to path")
    parser.add_argument("--suite", type=Path, default=DEFAULT_SUITE_PATH, help="Path to benchmark_suite.v1.json")
    parser.add_argument("--traces-dir", type=Path, default=DEFAULT_TRACES_DIR, help="Path to traces/")
    parser.add_argument("--runs-root", type=Path, default=DEFAULT_RUNS_ROOT, help="Path to benchmark/runs/")
    parser.add_argument("--file", type=Path, action="append", default=None, help="Normalize specific trace file(s)")
    parser.add_argument("--no-bench-runs", action="store_true", help="Skip benchmark/runs/live-* discovery")
    return parser.parse_args(argv)


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = _parse_args(argv)
    try:
        matches = normalize_extra_traces(
            repo_root=REPO_ROOT,
            traces_dir=args.traces_dir,
            runs_root=args.runs_root,
            extra_paths=args.file,
            suite_path=args.suite,
            include_bench_runs=not args.no_bench_runs,
            strict_privacy=True,
        )
        payload = _build_output_payload(matches)
        # Double-verify full output payload (fail closed)
        suite = load_suite(args.suite)
        verify_no_privacy_leaks(payload, forbidden_nicknames=build_forbidden_nicknames(suite), check_nicknames=True)
    except (AliasValidationError, PrivacyLeakError, TraceFormatError, FileNotFoundError) as exc:
        print(f"FAIL-CLOSED: {exc}", file=sys.stderr)
        return 1

    if args.out is not None:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
            encoding="utf-8",
        )

    if args.check or args.out is None:
        print(
            f"OK | matches={payload['match_count']} | "
            f"infra_turns={payload['total_invalid_infra_turns']} | "
            f"invalid_action_turns={payload['total_invalid_action_turns']} | "
            f"generated_at={payload['generated_at']}"
        )
        print(f"by_game: {json.dumps(payload['by_game'], ensure_ascii=False)}")
        print(f"by_topology: {json.dumps(payload['by_topology'], ensure_ascii=False)}")
        for m in matches:
            parts_str = ",".join(
                f"{p['model_id']}:r{p['rank']}({p['normalized_score']:.1f},infra={p['invalid_infra_count']},inv={p['invalid_action_count']})"
                for p in m["participants"]
            )
            print(
                f"  {m['match_uid']} | {m['game_id']}@{m['rule_semver']} | {m['topology']} "
                f"| hp={int(m['hollow_point'])} | status={m['match_status']} "
                f"| t={m['turn_count']} | {m['trace_path']} | {parts_str}"
            )
    return 0


__all__ = [
    "AliasValidationError",
    "PrivacyLeakError",
    "TraceFormatError",
    "PRIVACY_FORBIDDEN_PATTERNS",
    "DEFAULT_FORBIDDEN_NICKNAMES",
    "GAME_TOPOLOGY_MAP",
    "EXTENSION_GAME_META",
    "LEGACY_MODEL_ALIASES",
    "NON_LLM_ACTORS",
    "SUPPORTED_TOPOLOGIES",
    "TRACK_A_TOPOLOGIES",
    "NON_PVP_TOPOLOGIES",
    "NEW_TRACE_FILENAMES",
    "DEFAULT_SUITE_PATH",
    "DEFAULT_TRACES_DIR",
    "DEFAULT_RUNS_ROOT",
    "load_suite",
    "build_alias_map",
    "build_forbidden_nicknames",
    "is_non_llm_actor",
    "validate_model_alias",
    "sanitize_nicknames",
    "redact_privacy",
    "verify_no_privacy_leaks",
    "classify_turn_status",
    "compute_match_uid",
    "is_cross_version_comparison",
    "resolve_game_topology",
    "detect_trace_format",
    "parse_new_trace_file",
    "normalize_extra_traces",
    "main",
]


if __name__ == "__main__":
    sys.exit(main())
