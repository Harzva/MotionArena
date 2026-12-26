#!/usr/bin/env python3
"""MotionArena v2.0 #iq Daily Degradation / Health Radar Scorer.

Pure Python 3.9+ stdlib implementation (zero scipy/numpy dependencies).
Implements the four-state anti-false-positive radar machine specified in
v2-upgrade/CONTRACT_V2.md and schemas/ssot.contract.v1.json:
  - HEALTHY
  - VERSION_SHIFT
  - INFRA_OR_WATCH
  - CONFIRMED_DEGRADED

All outputs are deterministic (zero wall-clock drift), canonicalized against
benchmark/benchmark_suite.v1.json, compact (< 40 KB typical), and gated by a
fail-closed privacy & forbidden-nickname scanner before writing.
"""

from __future__ import annotations

import argparse
import json
import math
import pathlib
import re
import statistics
import sys
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple

SCHEMA_VERSION = "1.0"
DEFAULT_CANARY_SUITE_VERSION = "v1.0-pending-s3"

STATUS_HEALTHY = "HEALTHY"
STATUS_VERSION_SHIFT = "VERSION_SHIFT"
STATUS_INFRA_OR_WATCH = "INFRA_OR_WATCH"
STATUS_CONFIRMED_DEGRADED = "CONFIRMED_DEGRADED"

STATUS_ORDER: Tuple[str, ...] = (
    STATUS_HEALTHY,
    STATUS_VERSION_SHIFT,
    STATUS_INFRA_OR_WATCH,
    STATUS_CONFIRMED_DEGRADED,
)
STATUS_SEVERITY_RANK: Dict[str, int] = {
    STATUS_HEALTHY: 0,
    STATUS_VERSION_SHIFT: 1,
    STATUS_INFRA_OR_WATCH: 2,
    STATUS_CONFIRMED_DEGRADED: 3,
}
SEVERITY_MAP: Dict[str, str] = {
    STATUS_HEALTHY: "ok",
    STATUS_VERSION_SHIFT: "info",
    STATUS_INFRA_OR_WATCH: "warning",
    STATUS_CONFIRMED_DEGRADED: "critical",
}

DEFAULT_WINDOW_DAYS = 30
DEFAULT_MAD_SCALE = 1.4826
DEFAULT_MAD_FLOOR = 0.02
DEGRADED_MAD_THRESHOLD = 2.5
WATCH_MAD_THRESHOLD = 1.5
MIN_RELATIVE_DROP = 0.08
INVALID_ACTION_RATE_THRESHOLD = 0.10
BINOM_ALPHA = 0.01
P0_MIN = 0.005
P0_MAX = 0.25
DEFAULT_P0 = 0.02
COT_EXCERPT_MAX_CHARS = 76
DIM_COT_EXCERPT_MAX_BYTES = 24
CANARY_ID_MAX_CHARS = 36
ACTION_EXCERPT_MAX_CHARS = 44

CANONICAL_DIMENSIONS: Tuple[str, ...] = (
    "arithmetic_planning",
    "realtime_spatial_rts",
    "imperfect_info_prob",
    "social_tom",
    "game_theory_cooperation",
    "ood_generalization",
)
TOP_TREND_MODELS = 8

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
    "智谱5.4",
    "豆包Pro",
    "DS Flash",
    "DS-V4.1-Flash",
    "Opus 5.5",
    "Gemini 4 Hy",
    "Muse 1.1",
    "MiMo 2.6",
    "Kimi Pro",
    "Qwen4 35B",
)

NICKNAME_REPLACEMENTS: Tuple[Tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"千问4\s*Max", re.IGNORECASE), "Qwen4-Max"),
    (re.compile(r"千问Max", re.IGNORECASE), "Qwen4-Max"),
    (re.compile(r"千问4\s*35B", re.IGNORECASE), "Qwen4-35B"),
    (re.compile(r"千问35B", re.IGNORECASE), "Qwen4-35B"),
    (re.compile(r"千问3\.8", re.IGNORECASE), "Qwen3.8-Max"),
    (re.compile(r"千问3\.7", re.IGNORECASE), "Qwen3.7-Plus"),
    (re.compile(r"智谱5\.4", re.IGNORECASE), "GLM-5.4"),
    (re.compile(r"豆包Pro", re.IGNORECASE), "Doubao-Pro"),
    (re.compile(r"DS快版|DS快板|ds快版", re.IGNORECASE), "DeepSeek-V4.1-Flash"),
    (re.compile(r"DS慢版|ds慢版", re.IGNORECASE), "DeepSeek-V4-Pro"),
    (re.compile(r"DS-V4\.1-Flash", re.IGNORECASE), "DeepSeek-V4.1-Flash"),
    (re.compile(r"DS\s+Flash", re.IGNORECASE), "DeepSeek-Flash"),
    (re.compile(r"(?<!Claude )Opus 5\.5"), "Claude Opus 5.5"),
    (re.compile(r"Gemini 4 Hy\b"), "Gemini-4-Hydrogen"),
    (re.compile(r"Muse 1\.1\b"), "Meta-Muse-Ember-1.1"),
    (re.compile(r"MiMo 2\.6\b"), "MiMo-v2.6-Flash"),
    (re.compile(r"Kimi Pro\b"), "Kimi-K3.1-Pro"),
    (re.compile(r"Qwen4 35B\b"), "Qwen4-35B"),
)

_PRIVACY_SCRUB_PATTERNS: Tuple[Tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"/Users/[^\s\"',;)\]]+"), "[REDACTED_PATH]"),
    (re.compile(r"/Volumes/[^\s\"',;)\]]+"), "[REDACTED_PATH]"),
    (re.compile(r"Bearer\s+[A-Za-z0-9._~+/=-]+", re.IGNORECASE), "Bearer[REDACTED]"),
    (re.compile(r"sk-[A-Za-z0-9_-]{6,}"), "[REDACTED_KEY]"),
    (re.compile(r"AIza[A-Za-z0-9_-]{6,}"), "[REDACTED_KEY]"),
    (re.compile(r"harzva", re.IGNORECASE), "[REDACTED_ACCOUNT]"),
    (re.compile(r"acct-primary", re.IGNORECASE), "[REDACTED_ACCOUNT]"),
    (re.compile(r"Bearer\s+", re.IGNORECASE), "[REDACTED_AUTH]"),
    (re.compile(r"sk-"), "[REDACTED_PREFIX]"),
    (re.compile(r"AIza"), "[REDACTED_PREFIX]"),
)

_INFRA_ERROR_KEYWORDS: Tuple[str, ...] = (
    "transport_error",
    "timeout",
    "timed out",
    "aborted",
    "http 429",
    "status 429",
    "rate limit",
    "rate_limit",
    "http 500",
    "http 502",
    "http 503",
    "http 504",
    "502 bad gateway",
    "503 service unavailable",
    "504 gateway",
    "econnreset",
    "econnrefused",
    "fetch failed",
    "socket hang up",
    "gateway error",
    "empty_response",
    "empty response",
    "engine_crash",
)

_EMPTY_RESPONSE_KEYWORDS: Tuple[str, ...] = (
    "empty_response",
    "empty response",
    "blank output",
    "no content",
)

_TIMEOUT_KEYWORDS: Tuple[str, ...] = (
    "timeout",
    "timed out",
    "aborted due to timeout",
    "etimedout",
)

_ISO_TS_RE = re.compile(
    r"^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?)?"
)
_COMPACT_DATE_RE = re.compile(r"(20\d{2})(\d{2})(\d{2})")
_GAME_SEMVER_OVERRIDES: Dict[str, str] = {
    "ra2_gonghui_webgl": "2.0.0",
    "gonghui": "2.0.0",
}

_TRACE_PATH_GAME_MAP: Tuple[Tuple[str, str, str], ...] = (
    ("ra2-gonghui", "ra2_gonghui_webgl", "2.0.0"),
    ("ra2-chronodivide", "rts_ra2_wc3", "1.0.0"),
    ("ra2_chronodivide", "rts_ra2_wc3", "1.0.0"),
    ("pvz-4ai", "pvz_survival", "1.0.0"),
    ("pvz-blind", "pvz_survival", "1.0.0"),
    ("fc-tank-2ai-coop", "fc_tank_coop", "1.0.0"),
    ("fc-tank-coop", "fc_tank_coop", "1.0.0"),
    ("musket-brawl", "nas_waky_musket_brawl", "1.0.0"),
    ("nervous-cat", "nervous_cat", "1.0.0"),
)

_DEFAULT_ROOT = pathlib.Path(__file__).resolve().parent.parent


class IQPrivacyLeakError(ValueError):
    """Raised when generated #iq output contains forbidden privacy or alias strings."""


class IQAliasError(ValueError):
    """Raised when an unmapped model alias is encountered under strict mode."""


def _is_finite(val: Any) -> bool:
    try:
        f = float(val)
    except (TypeError, ValueError):
        return False
    return math.isfinite(f)


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(val)))


def _round4(val: float) -> float:
    if not math.isfinite(val):
        return 0.0
    return round(float(val), 4)


def _round2(val: float) -> float:
    if not math.isfinite(val):
        return 0.0
    return round(float(val), 2)


def _percentile(values: Sequence[float], q: float) -> float:
    clean = sorted(float(v) for v in values if _is_finite(v) and float(v) >= 0.0)
    if not clean:
        return 0.0
    if len(clean) == 1:
        return clean[0]
    pos = _clamp(q, 0.0, 1.0) * (len(clean) - 1)
    lo = int(math.floor(pos))
    hi = int(math.ceil(pos))
    if lo == hi:
        return clean[lo]
    frac = pos - lo
    return clean[lo] + (clean[hi] - clean[lo]) * frac


def _parse_iso_utc(raw: Any) -> Optional[datetime]:
    """Parse ISO-8601 string into UTC datetime; return None if unparseable."""
    if not raw or not isinstance(raw, str):
        return None
    text = raw.strip()
    m = _ISO_TS_RE.match(text)
    if not m:
        return None
    year, month, day = int(m.group(1)), int(m.group(2)), int(m.group(3))
    hour = int(m.group(4) or 0)
    minute = int(m.group(5) or 0)
    second = int(m.group(6) or 0)
    tz_raw = m.group(8)
    try:
        dt = datetime(year, month, day, hour, minute, second, tzinfo=timezone.utc)
        if tz_raw and tz_raw != "Z":
            tz_clean = tz_raw.replace(":", "")
            sign = 1 if tz_clean[0] == "+" else -1
            off_h = int(tz_clean[1:3])
            off_m = int(tz_clean[3:5])
            from datetime import timedelta

            offset = timedelta(hours=off_h, minutes=off_m) * sign
            dt = datetime(year, month, day, hour, minute, second) - offset
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def _format_iso_utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _extract_date_from_hint(text: str) -> Optional[str]:
    m = _COMPACT_DATE_RE.search(str(text or ""))
    if not m:
        return None
    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if 2024 <= y <= 2035 and 1 <= mo <= 12 and 1 <= d <= 31:
        return f"{y:04d}-{mo:02d}-{d:02d}"
    return None


def redact_iq_text(text: Any, max_chars: Optional[int] = None) -> str:
    """Scrub privacy patterns and forbidden model nicknames from free text."""
    if text is None:
        return ""
    s = str(text)
    s = " ".join(s.split())
    for pat, repl in _PRIVACY_SCRUB_PATTERNS:
        s = pat.sub(repl, s)
    for pat, repl in NICKNAME_REPLACEMENTS:
        s = pat.sub(repl, s)
    if max_chars is not None and max_chars > 3 and len(s) > max_chars:
        s = s[: max_chars - 1].rstrip() + "…"
    return s


def _redact_compact_utf8(
    text: Any,
    max_chars: int = COT_EXCERPT_MAX_CHARS,
    max_bytes: int = DIM_COT_EXCERPT_MAX_BYTES,
) -> str:
    """Redact text, enforce <= max_chars AND compact UTF-8 byte budget."""
    s = redact_iq_text(text, max_chars=max_chars)
    if max_bytes > 4 and len(s.encode("utf-8")) > max_bytes:
        ell = "…"
        ell_bytes = len(ell.encode("utf-8"))
        budget = max_bytes - ell_bytes
        trimmed: List[str] = []
        used = 0
        for ch in s:
            cb = len(ch.encode("utf-8"))
            if used + cb > budget:
                break
            trimmed.append(ch)
            used += cb
        s = "".join(trimmed).rstrip() + ell
    return s


def _semver_sort_key(semver: str) -> Tuple[int, ...]:
    parts: List[int] = []
    for tok in str(semver or "0").split("."):
        m = re.match(r"(\d+)", tok.strip())
        parts.append(int(m.group(1)) if m else 0)
    return tuple(parts)


def _format_batch_label(date_str: str, rule_semver: str) -> str:
    mm_dd = str(date_str)[5:10] if len(str(date_str)) >= 10 else str(date_str)
    parts = [p.strip() for p in str(rule_semver or "1.0.0").split(".") if p.strip()]
    if len(parts) >= 2:
        short_ver = f"v{parts[0]}.{parts[1]}"
    elif parts:
        short_ver = f"v{parts[0]}.0"
    else:
        short_ver = "v1.0"
    return redact_iq_text(f"{mm_dd} · {short_ver}", max_chars=32)


def _is_canary_infra_failure(status_str: str, err_str: str) -> bool:
    st_up = (status_str or "").upper()
    err_up = (err_str or "").upper()
    if st_up in ("SKIPPED_QUOTA", "AGY_EXIT_1", "ERROR", "TIMEOUT", "INFRA_ERROR"):
        return True
    if "EXIT_" in st_up:
        return True
    if "AGY_EXIT_" in err_up or "EXIT_1" in err_up or "QUOTA" in err_up or "TIMEOUT" in err_up:
        return True
    return False


def _short_canary_infra_note(status_str: str, err_str: str) -> str:
    err_up = (err_str or "").upper()
    st_up = (status_str or "").upper()
    m = re.search(r"(AGY_EXIT_\d+)", err_up) or re.search(r"(EXIT_\d+)", st_up)
    if m:
        return redact_iq_text(f"{m.group(1)} (infra exit)", max_chars=COT_EXCERPT_MAX_CHARS)
    if "QUOTA" in st_up or "QUOTA" in err_up or "429" in err_up:
        return "QUOTA_OR_429 (infra skip)"
    if "TIMEOUT" in st_up or "TIMEOUT" in err_up:
        return "TIMEOUT (infra error)"
    return redact_iq_text(f"{st_up or 'INFRA_ERROR'} (infra error)", max_chars=COT_EXCERPT_MAX_CHARS)


def _load_forbidden_nicknames(
    suite_path: Optional[pathlib.Path] = None,
    contract_path: Optional[pathlib.Path] = None,
) -> Tuple[str, ...]:
    items = set(DEFAULT_FORBIDDEN_NICKNAMES)
    if suite_path and suite_path.is_file():
        try:
            suite = json.loads(suite_path.read_text(encoding="utf-8"))
            for name in suite.get("forbidden_model_nicknames", []):
                if isinstance(name, str) and name.strip():
                    items.add(name.strip())
        except (OSError, json.JSONDecodeError):
            pass
    if contract_path and contract_path.is_file():
        try:
            contract = json.loads(contract_path.read_text(encoding="utf-8"))
            invariants = contract.get("honesty_and_topology_invariants", {})
            for name in invariants.get("forbidden_nicknames", []):
                if isinstance(name, str) and name.strip():
                    items.add(name.strip())
        except (OSError, json.JSONDecodeError):
            pass
    return tuple(sorted(items))


def verify_iq_privacy(
    obj: Any,
    *,
    forbidden_nicknames: Optional[Sequence[str]] = None,
    check_nicknames: bool = True,
) -> bool:
    """Fail-closed scan for privacy leaks and forbidden model nicknames.

    Raises IQPrivacyLeakError without echoing sensitive matched values.
    """
    serialized = obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False)
    hits: List[str] = []

    for pat in PRIVACY_FORBIDDEN_PATTERNS:
        if pat in ("harzva", "acct-primary", "sk-", "AIza", "Bearer "):
            if pat.lower() in serialized.lower():
                hits.append(f"privacy:{pat.strip()}")
        elif pat in serialized:
            hits.append(f"privacy:{pat}")

    if check_nicknames:
        nicks = tuple(forbidden_nicknames) if forbidden_nicknames is not None else DEFAULT_FORBIDDEN_NICKNAMES
        for nick in nicks:
            if not nick:
                continue
            if nick == "Opus 5.5":
                if re.search(r"(?<!Claude )Opus 5\.5", serialized):
                    hits.append("nickname:Opus 5.5")
            elif nick == "Qwen4 35B":
                if re.search(r"\bQwen4 35B\b", serialized):
                    hits.append("nickname:Qwen4 35B")
            elif nick in serialized:
                hits.append(f"nickname:{nick}")

    if hits:
        uniq = sorted(set(hits))
        raise IQPrivacyLeakError(f"Fail-closed #iq scan rejected output: {', '.join(uniq)}")
    return True


def rolling_median_mad(
    values: Sequence[float],
    window: int = DEFAULT_WINDOW_DAYS,
    mad_floor: float = DEFAULT_MAD_FLOOR,
) -> Tuple[float, float]:
    """Compute trailing rolling median and scaled MAD (1.4826 * median(|x - med|)).

    Applies a minimum floor `mad_floor` so constant/near-constant baselines do not
    amplify benign jitter into huge z-scores.
    """
    clean = [float(v) for v in values if _is_finite(v)]
    if window and window > 0:
        clean = clean[-int(window) :]
    if not clean:
        return 0.0, float(mad_floor)
    med = float(statistics.median(clean))
    abs_devs = [abs(v - med) for v in clean]
    mad_scaled = DEFAULT_MAD_SCALE * float(statistics.median(abs_devs))
    return med, max(mad_scaled, float(mad_floor))


def exact_binomial_p_value(k: int, n: int, p0: float) -> float:
    """Compute exact one-sided upper-tail binomial p-value P(X >= k | n, p0).

    Uses pure-Python log-space pmf sums (math.lgamma + log-sum-exp) so large `n`
    never overflows or underflows floating-point arithmetic.
    """
    k_int = int(k)
    n_int = int(n)
    p = float(p0)

    if n_int <= 0 or k_int <= 0:
        return 1.0
    if k_int > n_int:
        return 0.0
    if not math.isfinite(p) or p <= 0.0:
        return 0.0
    if p >= 1.0:
        return 1.0

    log_p = math.log(p)
    log_q = math.log1p(-p)
    lgamma_n1 = math.lgamma(n_int + 1)

    log_terms: List[float] = []
    # Sum upper tail directly; when k is small relative to n and p is large,
    # compute complement 1 - P(X <= k - 1) if fewer terms? Wait: upper tail
    # P(X >= k) preserves precision in the small-p tail (avoiding cancellation).
    for i in range(k_int, n_int + 1):
        lp = (
            lgamma_n1
            - math.lgamma(i + 1)
            - math.lgamma(n_int - i + 1)
            + i * log_p
            + (n_int - i) * log_q
        )
        log_terms.append(lp)

    max_lp = max(log_terms)
    total = sum(math.exp(lp - max_lp) for lp in log_terms)
    log_tail = max_lp + math.log(total)
    if log_tail >= 0.0:
        return 1.0
    return _clamp(math.exp(log_tail), 0.0, 1.0)


def evaluate_observation_state(
    score: float,
    baseline_scores: Sequence[float] = (),
    *,
    invalid_action_k: int = 0,
    invalid_action_n: int = 0,
    invalid_action_rate: Optional[float] = None,
    baseline_invalid_rate: float = DEFAULT_P0,
    infra_error_count: int = 0,
    total_calls: int = 0,
    empty_response_count: int = 0,
    timeout_count: int = 0,
    http_429_count: int = 0,
    latency_p95_ms: float = 0.0,
    baseline_latency_p95_ms: Optional[float] = None,
    loop_rate: float = 0.0,
    baseline_loop_rates: Sequence[float] = (),
    rule_semver: str = "1.0.0",
    baseline_rule_semver: Optional[str] = None,
    fingerprint: Optional[str] = None,
    baseline_fingerprint: Optional[str] = None,
    route_version: Optional[str] = None,
    baseline_route_version: Optional[str] = None,
    version_tag: Optional[str] = None,
    baseline_version_tag: Optional[str] = None,
    temp0_confirmed: bool = False,
    consecutive_windows: int = 1,
    window: int = DEFAULT_WINDOW_DAYS,
    mad_floor: float = DEFAULT_MAD_FLOOR,
) -> Dict[str, Any]:
    """Evaluate a single observation against the four-state #iq health machine.

    State precedence:
      1. VERSION_SHIFT: rule_semver / response fingerprint / route metadata /
         version tag shifted vs baseline (never escalated to CONFIRMED_DEGRADED).
      2. CONFIRMED_DEGRADED: same rule_semver AND severe cognitive/efficiency drop
         (< med - 2.5*MAD_eff AND >=8% relative drop) OR invalid_action_rate >= 10%
         with exact_binomial_p_value(k, n, clamped_p0) < 0.01, AND confirmed via
         temp0_confirmed==True OR consecutive_windows >= 2.
      3. INFRA_OR_WATCH: infra-only spikes (429/timeout/empty/latency jump), mild
         dip in [-2.5 MAD, -1.5 MAD), loop spike, or unconfirmed single-window breach.
      4. HEALTHY: everything else.
    """
    score_val = float(score) if _is_finite(score) else 0.0
    clean_base = [float(v) for v in baseline_scores if _is_finite(v)]
    has_score_baseline = len(clean_base) > 0
    score_med, score_mad = rolling_median_mad(clean_base, window=window, mad_floor=mad_floor)

    if has_score_baseline:
        drop_abs = score_med - score_val
        relative_drop = drop_abs / max(score_med, 1e-6) if score_med > 0.0 else 0.0
        z_score = (score_val - score_med) / max(score_mad, 1e-6)
    else:
        relative_drop = 0.0
        z_score = 0.0

    k_int = max(0, int(invalid_action_k))
    n_int = max(0, int(invalid_action_n))
    if n_int > 0:
        if k_int > n_int:
            k_int = n_int
        inv_rate = k_int / n_int
    elif invalid_action_rate is not None and _is_finite(invalid_action_rate):
        inv_rate = _clamp(float(invalid_action_rate), 0.0, 1.0)
    else:
        inv_rate = 0.0

    p0_clamped = _clamp(float(baseline_invalid_rate) if _is_finite(baseline_invalid_rate) else DEFAULT_P0, P0_MIN, P0_MAX)
    binom_p = exact_binomial_p_value(k_int, n_int, p0_clamped) if n_int > 0 else 1.0

    reason_codes: List[str] = []

    # 1. Version / route / fingerprint shift detection (NEVER escalates to CONFIRMED_DEGRADED)
    version_shift = False
    if baseline_rule_semver and rule_semver and str(rule_semver) != str(baseline_rule_semver):
        version_shift = True
        reason_codes.append("RULE_SEMVER_CHANGED")
    if baseline_fingerprint and fingerprint and str(fingerprint) != str(baseline_fingerprint):
        version_shift = True
        reason_codes.append("FINGERPRINT_SHIFT")
    if baseline_route_version and route_version and str(route_version) != str(baseline_route_version):
        version_shift = True
        reason_codes.append("ROUTE_VERSION_SHIFT")
    if baseline_version_tag and version_tag and str(version_tag) != str(baseline_version_tag):
        version_shift = True
        reason_codes.append("VERSION_TAG_SHIFT")

    # 2. Infra telemetry signals
    infra_cnt = max(0, int(infra_error_count))
    calls_cnt = max(0, int(total_calls))
    empty_cnt = max(0, int(empty_response_count))
    timeout_cnt = max(0, int(timeout_count))
    r429_cnt = max(0, int(http_429_count))
    infra_rate = infra_cnt / calls_cnt if calls_cnt > 0 else (1.0 if infra_cnt > 0 else 0.0)

    infra_reasons: List[str] = []
    if r429_cnt > 0:
        infra_reasons.append("HTTP_429_SPIKE")
    if timeout_cnt > 0:
        infra_reasons.append("TIMEOUT_SPIKE")
    if empty_cnt > 0:
        infra_reasons.append("EMPTY_RESPONSE")
    if infra_cnt > 0 and (infra_rate >= 0.05 or infra_cnt >= 2):
        infra_reasons.append("INFRA_ERROR_SPIKE")

    lat_val = float(latency_p95_ms) if _is_finite(latency_p95_ms) else 0.0
    latency_spike = False
    if baseline_latency_p95_ms is not None and _is_finite(baseline_latency_p95_ms) and float(baseline_latency_p95_ms) > 0:
        base_lat = float(baseline_latency_p95_ms)
        if lat_val > max(base_lat * 1.8, base_lat + 3000.0):
            latency_spike = True
            infra_reasons.append("LATENCY_P95_SPIKE")

    infra_spike = bool(infra_reasons)

    # 3. Loop rate anomaly
    loop_val = _clamp(float(loop_rate) if _is_finite(loop_rate) else 0.0, 0.0, 1.0)
    clean_loops = [float(v) for v in baseline_loop_rates if _is_finite(v)]
    loop_watch = False
    if clean_loops:
        loop_med, loop_mad = rolling_median_mad(clean_loops, window=window, mad_floor=0.04)
        if loop_val > loop_med + WATCH_MAD_THRESHOLD * loop_mad and loop_val >= 0.15:
            loop_watch = True
    elif loop_val >= 0.30:
        loop_watch = True

    if version_shift:
        reason_codes.extend(infra_reasons)
        return {
            "status": STATUS_VERSION_SHIFT,
            "reason_codes": reason_codes,
            "score_median": _round4(score_med),
            "score_mad": _round4(score_mad),
            "z_score": _round4(z_score),
            "relative_drop": _round4(relative_drop),
            "invalid_action_rate": _round4(inv_rate),
            "p0_clamped": _round4(p0_clamped),
            "binom_p_value": round(binom_p, 8),
            "temp0_confirmed": bool(temp0_confirmed),
            "consecutive_windows": int(consecutive_windows),
            "score_severe": False,
            "invalid_severe": False,
            "infra_spike": infra_spike,
            "latency_spike": latency_spike,
            "loop_watch": loop_watch,
            "version_shift": True,
        }

    # 4. Cognitive / efficiency & invalid-action statistical checks (same rule_semver)
    score_severe = (
        has_score_baseline
        and score_val < (score_med - DEGRADED_MAD_THRESHOLD * score_mad)
        and relative_drop >= MIN_RELATIVE_DROP
    )
    score_watch = (
        has_score_baseline
        and (not score_severe)
        and (score_med - DEGRADED_MAD_THRESHOLD * score_mad) <= score_val < (score_med - WATCH_MAD_THRESHOLD * score_mad)
    )

    invalid_severe = (
        n_int > 0
        and inv_rate >= INVALID_ACTION_RATE_THRESHOLD
        and binom_p < BINOM_ALPHA
    )
    invalid_watch = (
        (not invalid_severe)
        and (
            (n_int > 0 and inv_rate >= 0.08 and binom_p < 0.05)
            or (n_int > 0 and inv_rate >= INVALID_ACTION_RATE_THRESHOLD and binom_p >= BINOM_ALPHA)
            or (n_int == 0 and inv_rate >= INVALID_ACTION_RATE_THRESHOLD)
        )
    )

    confirmed = bool(temp0_confirmed) or int(consecutive_windows) >= 2

    if score_severe:
        reason_codes.append("SCORE_DROP_GT_2_5_MAD")
    if invalid_severe:
        reason_codes.append("INVALID_ACTION_BINOM_SPIKE")
    if score_watch:
        reason_codes.append("SCORE_DIP_WATCH")
    if invalid_watch:
        reason_codes.append("INVALID_ACTION_WATCH")
    if loop_watch:
        reason_codes.append("LOOP_RATE_SPIKE")
    reason_codes.extend(infra_reasons)

    if score_severe or invalid_severe:
        if confirmed:
            if temp0_confirmed:
                reason_codes.append("TEMP0_CONFIRMED")
            if int(consecutive_windows) >= 2:
                reason_codes.append("CONSECUTIVE_WINDOWS_CONFIRMED")
            status = STATUS_CONFIRMED_DEGRADED
        else:
            reason_codes.append("AWAITING_CONFIRMATION")
            status = STATUS_INFRA_OR_WATCH
    elif score_watch or invalid_watch or infra_spike or loop_watch:
        status = STATUS_INFRA_OR_WATCH
    else:
        status = STATUS_HEALTHY
        reason_codes = ["WITHIN_BASELINE"]

    return {
        "status": status,
        "reason_codes": reason_codes,
        "score_median": _round4(score_med),
        "score_mad": _round4(score_mad),
        "z_score": _round4(z_score),
        "relative_drop": _round4(relative_drop),
        "invalid_action_rate": _round4(inv_rate),
        "p0_clamped": _round4(p0_clamped),
        "binom_p_value": round(binom_p, 8),
        "temp0_confirmed": bool(temp0_confirmed),
        "consecutive_windows": int(consecutive_windows),
        "score_severe": bool(score_severe),
        "invalid_severe": bool(invalid_severe),
        "infra_spike": bool(infra_spike),
        "latency_spike": bool(latency_spike),
        "loop_watch": bool(loop_watch),
        "version_shift": False,
    }


def build_cot_diff(
    *,
    canary_id: str,
    baseline_date: str,
    current_date: str,
    baseline_score: float,
    current_score: float,
    baseline_action: str,
    current_action: str,
    baseline_cot: str,
    current_cot: str,
    reason_codes: Sequence[str] = (),
    diff_summary: Optional[str] = None,
) -> Dict[str, Any]:
    """Build a privacy-redacted, nickname-clean CoT Diff payload."""
    b_score = _round4(float(baseline_score) if _is_finite(baseline_score) else 0.0)
    c_score = _round4(float(current_score) if _is_finite(current_score) else 0.0)
    delta = _round4(c_score - b_score)

    clean_canary = redact_iq_text(canary_id or "bootstrap:unknown", max_chars=80)
    clean_b_action = redact_iq_text(baseline_action or "N/A", max_chars=ACTION_EXCERPT_MAX_CHARS)
    clean_c_action = redact_iq_text(current_action or "N/A", max_chars=ACTION_EXCERPT_MAX_CHARS)
    clean_b_cot = redact_iq_text(baseline_cot or "N/A", max_chars=COT_EXCERPT_MAX_CHARS)
    clean_c_cot = redact_iq_text(current_cot or "N/A", max_chars=COT_EXCERPT_MAX_CHARS)
    codes = [redact_iq_text(str(c), max_chars=48) for c in reason_codes if c]

    if diff_summary is None:
        code_str = ",".join(codes) if codes else "ANOMALY"
        summary = f"Δ={delta:+.2f} ({b_score:.2f}->{c_score:.2f}) [{code_str}]"
    else:
        summary = diff_summary
    clean_summary = redact_iq_text(summary, max_chars=160)

    return {
        "canary_id": clean_canary,
        "baseline_date": str(baseline_date or current_date),
        "current_date": str(current_date or baseline_date),
        "baseline_score": b_score,
        "current_score": c_score,
        "score_delta": delta,
        "baseline_action": clean_b_action,
        "current_action": clean_c_action,
        "baseline_cot": clean_b_cot,
        "current_cot": clean_c_cot,
        "diff_summary": clean_summary,
        "reason_codes": codes,
    }


def _load_suite_catalog(suite_path: pathlib.Path) -> Tuple[Dict[str, str], Dict[str, str], Dict[str, str], set]:
    """Load canonical alias map, providers, game rule_semver map, and excluded traces."""
    alias_map: Dict[str, str] = {}
    providers: Dict[str, str] = {}
    game_semver: Dict[str, str] = {}
    excluded_paths = set()

    if not suite_path.is_file():
        return alias_map, providers, game_semver, excluded_paths

    suite = json.loads(suite_path.read_text(encoding="utf-8"))
    for canon_id, meta in suite.get("model_canonical_names", {}).items():
        if isinstance(meta, list):
            display = str(canon_id)
            providers.setdefault(display, "Unknown")
            alias_map[display.lower()] = display
            for al in meta:
                if isinstance(al, str) and al.strip():
                    alias_map[al.strip().lower()] = display
            continue
        if not isinstance(meta, dict):
            continue
        display = str(meta.get("canonical_id") or canon_id)
        providers[display] = str(meta.get("provider") or "Unknown")
        alias_map[canon_id.lower()] = display
        alias_map[display.lower()] = display
        for al in meta.get("aliases", []):
            if isinstance(al, str) and al.strip():
                alias_map[al.strip().lower()] = display

    for section in ("games", "extension_pool"):
        for g in suite.get(section, []):
            if not isinstance(g, dict) or not g.get("id"):
                continue
            gid = str(g["id"])
            semver = str(g.get("rule_semver") or _GAME_SEMVER_OVERRIDES.get(gid, "1.0.0"))
            game_semver[gid] = semver
            for al in g.get("trace_game_id_aliases", []):
                if isinstance(al, str) and al.strip():
                    game_semver[al.strip()] = semver

    for ex in suite.get("excluded_non_live_traces", []):
        if isinstance(ex, dict) and ex.get("path"):
            excluded_paths.add(str(ex["path"]).strip().replace("\\", "/"))
    return alias_map, providers, game_semver, excluded_paths


def _resolve_model(raw: Any, alias_map: Mapping[str, str]) -> Optional[str]:
    if not raw or not isinstance(raw, str):
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    # Strip trailing parenthetical faction hints like "Qwen4-Max (China)"
    base = re.sub(r"\s*\([^)]*\)\s*$", "", cleaned).strip()
    for candidate in (cleaned.lower(), base.lower()):
        if candidate in alias_map:
            return alias_map[candidate]
    # Also try replacing underscores with hyphens for keys like "qwen4_max"
    norm = base.lower().replace("_", "-")
    if norm in alias_map:
        return alias_map[norm]
    return None


def _read_canary_suite_version(canary_suite_path: pathlib.Path) -> str:
    if not canary_suite_path.is_file():
        return DEFAULT_CANARY_SUITE_VERSION
    try:
        data = json.loads(canary_suite_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return DEFAULT_CANARY_SUITE_VERSION
    for key in ("version", "canary_suite_version", "suite_version"):
        val = data.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return DEFAULT_CANARY_SUITE_VERSION


def _classify_error_text(text: str) -> Tuple[bool, bool, bool, bool]:
    """Return (is_infra, is_429, is_timeout, is_empty)."""
    low = (text or "").lower()
    is_429 = ("429" in low) or ("rate limit" in low) or ("rate_limit" in low)
    is_timeout = any(kw in low for kw in _TIMEOUT_KEYWORDS)
    is_empty = any(kw in low for kw in _EMPTY_RESPONSE_KEYWORDS)
    is_infra = is_429 or is_timeout or is_empty or any(kw in low for kw in _INFRA_ERROR_KEYWORDS)
    return is_infra, is_429, is_timeout, is_empty


def _compute_loop_rate(actions: Sequence[str]) -> float:
    seq = [a.strip() for a in actions if isinstance(a, str) and a.strip() and a.strip().upper() != "FORFEIT"]
    if len(seq) < 3:
        return 0.0
    loops = 0
    for i in range(2, len(seq)):
        if seq[i] == seq[i - 1] == seq[i - 2]:
            loops += 1
        elif i >= 3 and seq[i] == seq[i - 2] and seq[i - 1] == seq[i - 3] and seq[i] != seq[i - 1]:
            loops += 1
    return _clamp(loops / len(seq), 0.0, 1.0)


def _infer_game_and_semver(
    rel_path: str,
    header_game: Optional[str],
    game_semver_map: Mapping[str, str],
) -> Tuple[str, str]:
    low = rel_path.lower()
    for needle, gid, semver in _TRACE_PATH_GAME_MAP:
        if needle in low:
            return gid, game_semver_map.get(gid, semver)
    if header_game:
        g = str(header_game).strip()
        if g in game_semver_map:
            return g, game_semver_map[g]
        gl = g.lower()
        if "gonghui" in gl:
            return "ra2_gonghui_webgl", "2.0.0"
        if "ra2" in gl or "chrono" in gl:
            return "rts_ra2_wc3", "1.0.0"
        if "pvz" in gl or "plants vs zombies" in gl:
            return "pvz_survival", "1.0.0"
        if "tank" in gl:
            return "fc_tank_coop", "1.0.0"
        if "musket" in gl or "hqdld" in gl:
            return "nas_waky_musket_brawl", "1.0.0"
        if "shenjingmao" in gl or "nervous" in gl:
            return "nervous_cat", "1.0.0"
        return g, _GAME_SEMVER_OVERRIDES.get(g, "1.0.0")
    return "unknown_game", "1.0.0"


def _make_turn_excerpt(action: str, cot: str, score: float, ts: str, game_id: str, valid: bool, is_infra: bool) -> Dict[str, Any]:
    return {
        "action": redact_iq_text(action, max_chars=ACTION_EXCERPT_MAX_CHARS),
        "cot": redact_iq_text(cot, max_chars=COT_EXCERPT_MAX_CHARS),
        "score": _round4(score),
        "ts": ts,
        "game_id": game_id,
        "valid": bool(valid),
        "is_infra": bool(is_infra),
    }


def _new_obs(
    *,
    date: str,
    model_id: str,
    rule_semver: str = "1.0.0",
    score: float = 0.5,
    invalid_action_k: int = 0,
    invalid_action_n: int = 0,
    infra_error_count: int = 0,
    total_calls: int = 0,
    empty_response_count: int = 0,
    timeout_count: int = 0,
    http_429_count: int = 0,
    latencies_ms: Optional[List[float]] = None,
    ttfts_ms: Optional[List[float]] = None,
    loop_rate: float = 0.0,
    fingerprint: Optional[str] = None,
    route_version: Optional[str] = None,
    canary_id: Optional[str] = None,
    timestamp: str = "",
    temp0_confirmed: bool = False,
    best_turn: Optional[Dict[str, Any]] = None,
    worst_turn: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    return {
        "date": date,
        "model_id": model_id,
        "rule_semver": rule_semver,
        "score": float(score),
        "invalid_action_k": int(invalid_action_k),
        "invalid_action_n": int(invalid_action_n),
        "infra_error_count": int(infra_error_count),
        "total_calls": int(total_calls),
        "empty_response_count": int(empty_response_count),
        "timeout_count": int(timeout_count),
        "http_429_count": int(http_429_count),
        "latencies_ms": list(latencies_ms or []),
        "ttfts_ms": list(ttfts_ms or []),
        "loop_rate": float(loop_rate),
        "fingerprint": fingerprint,
        "route_version": route_version,
        "canary_id": canary_id,
        "timestamp": timestamp,
        "temp0_confirmed": bool(temp0_confirmed),
        "best_turn": best_turn,
        "worst_turn": worst_turn,
    }


def _ingest_leaderboard(
    leaderboard_path: pathlib.Path,
    alias_map: Mapping[str, str],
    game_semver_map: Mapping[str, str],
    excluded_paths: set,
) -> Tuple[List[Dict[str, Any]], set, Optional[datetime]]:
    observations: List[Dict[str, Any]] = []
    seen_traces: set = set()
    max_dt: Optional[datetime] = None

    if not leaderboard_path.is_file():
        return observations, seen_traces, max_dt

    lb = json.loads(leaderboard_path.read_text(encoding="utf-8"))
    for match in lb.get("matches", []):
        if not isinstance(match, dict):
            continue
        trace_path = str(match.get("trace_path") or "").strip().replace("\\", "/")
        if trace_path in excluded_paths:
            continue
        if trace_path:
            seen_traces.add(trace_path)

        ts_raw = str(match.get("timestamp") or "")
        dt = _parse_iso_utc(ts_raw)
        if dt is not None and (max_dt is None or dt > max_dt):
            max_dt = dt
        date_str = dt.strftime("%Y-%m-%d") if dt else (_extract_date_from_hint(trace_path) or "2026-12-26")
        ts_iso = _format_iso_utc(dt) if dt else f"{date_str}T00:00:00Z"

        game_id = str(match.get("game_id") or "unknown")
        semver = str(match.get("rule_semver") or game_semver_map.get(game_id) or _GAME_SEMVER_OVERRIDES.get(game_id, "1.0.0"))

        turns_by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for ev in match.get("replay_timeline", []):
            if not isinstance(ev, dict):
                continue
            mid = _resolve_model(ev.get("model_id") or ev.get("actor"), alias_map)
            if mid:
                turns_by_model[mid].append(ev)

        for p in match.get("participants", []):
            if not isinstance(p, dict):
                continue
            mid = _resolve_model(p.get("model_id") or p.get("display_name"), alias_map)
            if not mid:
                continue

            raw_norm = p.get("normalized_score")
            score_01 = _clamp(float(raw_norm) / 100.0, 0.0, 1.0) if _is_finite(raw_norm) else 0.5
            m_turns = turns_by_model.get(mid, [])

            latencies: List[float] = []
            ttfts: List[float] = []
            actions: List[str] = []
            infra_cnt = 0
            r429_cnt = 0
            timeout_cnt = 0
            empty_cnt = 0
            inv_k = 0
            inv_n = 0
            best_turn: Optional[Dict[str, Any]] = None
            worst_turn: Optional[Dict[str, Any]] = None

            has_explicit_counts = (
                p.get("invalid_action_count") is not None
                or p.get("invalid_infra_count") is not None
                or p.get("valid_connectivity_turns") is not None
            )

            if m_turns:
                for t in m_turns:
                    act = str(t.get("action") or "")
                    cot = str(t.get("inner_os") or t.get("public_speech") or t.get("state_summary") or "")
                    lat = t.get("latency_ms")
                    if _is_finite(lat) and float(lat) > 0:
                        latencies.append(float(lat))
                    ttft = t.get("ttft_ms")
                    if _is_finite(ttft) and float(ttft) > 0:
                        ttfts.append(float(ttft))
                    valid = bool(t.get("valid", True))
                    err_text = f"{t.get('error', '')} {cot}"
                    is_infra = False
                    if not valid or t.get("error"):
                        is_infra, f429, fto, femp = _classify_error_text(err_text)
                        if is_infra:
                            if not has_explicit_counts:
                                infra_cnt += 1
                            r429_cnt += int(f429)
                            timeout_cnt += int(fto)
                            empty_cnt += int(femp)
                        elif not has_explicit_counts:
                            inv_k += 1
                            inv_n += 1
                    else:
                        if not has_explicit_counts:
                            inv_n += 1
                        actions.append(act)
                    excerpt = _make_turn_excerpt(act, cot, score_01, ts_iso, game_id, valid, is_infra)
                    if valid and not is_infra and best_turn is None:
                        best_turn = excerpt
                    if (not valid or is_infra) and worst_turn is None:
                        worst_turn = excerpt
                if worst_turn is None and m_turns:
                    last_t = m_turns[-1]
                    worst_turn = _make_turn_excerpt(
                        str(last_t.get("action") or ""),
                        str(last_t.get("inner_os") or last_t.get("public_speech") or last_t.get("state_summary") or ""),
                        score_01,
                        ts_iso,
                        game_id,
                        bool(last_t.get("valid", True)),
                        False,
                    )
                if best_turn is None and m_turns:
                    first_t = m_turns[0]
                    best_turn = _make_turn_excerpt(
                        str(first_t.get("action") or ""),
                        str(first_t.get("inner_os") or first_t.get("public_speech") or first_t.get("state_summary") or ""),
                        score_01,
                        ts_iso,
                        game_id,
                        bool(first_t.get("valid", True)),
                        False,
                    )
                total_calls = len(m_turns)

            if not m_turns or has_explicit_counts:
                if not latencies:
                    p_lat = p.get("avg_latency_ms") or p.get("latency_ms")
                    if _is_finite(p_lat) and float(p_lat) > 0:
                        latencies.append(float(p_lat))
                p_turns = max(0, int(p.get("turns") or 0))
                p_viol = max(0, int(p.get("violations") or 0))
                p_infra = max(0, int(p.get("invalid_infra_count") or 0))
                p_inv_act = p.get("invalid_action_count")
                if p_inv_act is not None:
                    inv_k = max(0, int(p_inv_act))
                else:
                    inv_k = min(p_viol, p_turns) if p_turns > 0 else 0
                if p.get("valid_connectivity_turns") is not None:
                    inv_n = max(int(p["valid_connectivity_turns"]), inv_k)
                else:
                    inv_n = max(p_turns - p_infra, inv_k) if p_turns > 0 else inv_k
                infra_cnt = p_infra
                total_calls = max(p_turns, inv_n + infra_cnt)

            observations.append(
                _new_obs(
                    date=date_str,
                    model_id=mid,
                    rule_semver=semver,
                    score=score_01,
                    invalid_action_k=inv_k,
                    invalid_action_n=inv_n,
                    infra_error_count=infra_cnt,
                    total_calls=total_calls,
                    empty_response_count=empty_cnt,
                    timeout_count=timeout_cnt,
                    http_429_count=r429_cnt,
                    latencies_ms=latencies,
                    ttfts_ms=ttfts,
                    loop_rate=_compute_loop_rate(actions),
                    route_version=str(p.get("route_version") or p.get("model_version") or "") or None,
                    fingerprint=str(p.get("fingerprint") or "") or None,
                    canary_id=f"bootstrap:{game_id}",
                    timestamp=ts_iso,
                    best_turn=best_turn,
                    worst_turn=worst_turn,
                )
            )
    return observations, seen_traces, max_dt


def _parse_jsonl_file(
    file_path: pathlib.Path,
    rel_path: str,
    alias_map: Mapping[str, str],
    game_semver_map: Mapping[str, str],
) -> Tuple[List[Dict[str, Any]], Optional[datetime]]:
    """Parse any read-only JSONL trace file not yet present in leaderboard.json."""
    rows: List[Dict[str, Any]] = []
    try:
        for line in file_path.read_text(encoding="utf-8", errors="replace").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(obj, dict):
                rows.append(obj)
    except OSError:
        return [], None

    if not rows:
        return [], None

    # Gather file-level metadata and latest timestamp
    header_game: Optional[str] = None
    max_dt: Optional[datetime] = None
    date_hint: Optional[str] = None

    for r in rows:
        if not header_game:
            for gk in ("game_id", "game"):
                if isinstance(r.get(gk), str) and r[gk].strip():
                    header_game = r[gk].strip()
                    break
        for tk in ("timestamp", "ts", "recorded_at", "recorded_at_utc", "created_at"):
            dt = _parse_iso_utc(r.get(tk))
            if dt is not None and (max_dt is None or dt > max_dt):
                max_dt = dt
        if date_hint is None:
            for hk in ("agyRunId", "match_id", "run_id", "seed"):
                val = r.get(hk)
                if val is not None:
                    d = _extract_date_from_hint(str(val))
                    if d:
                        date_hint = d
                        break

    if date_hint is None:
        date_hint = _extract_date_from_hint(rel_path) or "2026-12-26"
    date_str = max_dt.strftime("%Y-%m-%d") if max_dt else date_hint
    ts_iso = _format_iso_utc(max_dt) if max_dt else f"{date_str}T00:00:00Z"

    game_id, semver = _infer_game_and_semver(rel_path, header_game, game_semver_map)

    # Check if this is a structured canary_run or bench_run file
    is_canary_run = any(r.get("schema") == "motionarena.canary_run.v1" for r in rows[:3])
    is_bench_run = any(r.get("schema") == "motionarena.bench_run.v1" for r in rows[:3])
    observations: List[Dict[str, Any]] = []

    if is_canary_run:
        by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for r in rows:
            if r.get("schema") != "motionarena.canary_run.v1":
                continue
            mid = _resolve_model(r.get("model_id"), alias_map)
            if mid:
                by_model[mid].append(r)
        for mid in sorted(by_model.keys()):
            c_rows = by_model[mid]
            scores: List[float] = []
            latencies: List[float] = []
            actions: List[str] = []
            infra_cnt = r429_cnt = timeout_cnt = empty_cnt = inv_k = inv_n = 0
            best_turn = worst_turn = None
            first_canary = "canary:v1"
            for r in c_rows:
                cid = str(r.get("case_id") or r.get("canary_id") or "canary:v1")
                if first_canary == "canary:v1":
                    first_canary = cid
                status_str = str(r.get("status") or "").upper()
                err_str = str(r.get("error_reason") or "")
                lat = r.get("latency_ms")
                if _is_finite(lat) and float(lat) > 0:
                    latencies.append(float(lat))
                act = str(r.get("action") or "")
                cot = str(r.get("inner_os") or r.get("raw_reply") or "")
                sc = _clamp(float(r.get("score")), 0.0, 1.0) if _is_finite(r.get("score")) else 0.0
                if _is_canary_infra_failure(status_str, err_str):
                    infra_cnt += 1
                    if "429" in err_str or "QUOTA" in status_str or "QUOTA" in err_str.upper():
                        r429_cnt += 1
                    if "TIMEOUT" in status_str or "timeout" in err_str.lower():
                        timeout_cnt += 1
                    infra_note = _short_canary_infra_note(status_str, err_str)
                    ex = _make_turn_excerpt(act or status_str, infra_note, sc, ts_iso, cid, False, True)
                    if worst_turn is None:
                        worst_turn = ex
                    continue
                valid = bool(r.get("valid", True))
                inv_n += 1
                if not valid:
                    inv_k += 1
                else:
                    actions.append(act)
                scores.append(sc)
                ex = _make_turn_excerpt(act, cot, sc, ts_iso, cid, valid, False)
                if valid and sc >= 0.8 and best_turn is None:
                    best_turn = ex
                if (not valid or sc < 0.8) and worst_turn is None:
                    worst_turn = ex
            if not scores and infra_cnt == 0:
                continue
            mean_score = sum(scores) / len(scores) if scores else 0.0
            observations.append(
                _new_obs(
                    date=date_str,
                    model_id=mid,
                    rule_semver=str(c_rows[0].get("canary_suite_version") or semver),
                    score=mean_score,
                    invalid_action_k=inv_k,
                    invalid_action_n=inv_n,
                    infra_error_count=infra_cnt,
                    total_calls=len(c_rows),
                    empty_response_count=empty_cnt,
                    timeout_count=timeout_cnt,
                    http_429_count=r429_cnt,
                    latencies_ms=latencies,
                    ttfts_ms=[],
                    loop_rate=_compute_loop_rate(actions),
                    route_version=str(c_rows[0].get("billing_channel") or "") or None,
                    fingerprint=None,
                    canary_id=first_canary,
                    timestamp=ts_iso,
                    temp0_confirmed=False,
                    best_turn=best_turn,
                    worst_turn=worst_turn,
                )
            )
        return observations, max_dt

    if is_bench_run:
        turns_by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        result_parts: Dict[str, Dict[str, Any]] = {}
        for r in rows:
            ev = r.get("event")
            if ev == "turn":
                mid = _resolve_model(r.get("model_id") or r.get("actor"), alias_map)
                if mid:
                    turns_by_model[mid].append(r)
            elif ev == "match_result":
                for p in r.get("participants", []):
                    if isinstance(p, dict):
                        if p.get("excluded_from_ranking") or p.get("skipped_quota"):
                            continue
                        mid = _resolve_model(p.get("model_id") or p.get("display_name"), alias_map)
                        if mid:
                            result_parts[mid] = p
        all_models = sorted(set(result_parts.keys()) if result_parts else set(turns_by_model.keys()))
        for mid in all_models:
            p = result_parts.get(mid, {})
            m_turns = turns_by_model.get(mid, [])
            score_raw = p.get("normalized_score")
            score_01 = _clamp(float(score_raw) / 100.0, 0.0, 1.0) if _is_finite(score_raw) else 0.5
            latencies: List[float] = []
            ttfts: List[float] = []
            actions: List[str] = []
            infra_cnt = r429_cnt = timeout_cnt = empty_cnt = inv_k = inv_n = 0
            best_turn = worst_turn = None
            for t in m_turns:
                lat = t.get("latency_ms")
                if _is_finite(lat) and float(lat) > 0:
                    latencies.append(float(lat))
                ttft = t.get("ttft_ms")
                if _is_finite(ttft) and float(ttft) > 0:
                    ttfts.append(float(ttft))
                valid = bool(t.get("valid", True))
                act = str(t.get("action") or "")
                cot = str(t.get("inner_os") or t.get("thought") or t.get("state_summary") or "")
                is_infra = False
                if not valid or t.get("error"):
                    is_infra, f429, fto, femp = _classify_error_text(f"{t.get('error', '')} {cot}")
                    if is_infra:
                        infra_cnt += 1
                        r429_cnt += int(f429)
                        timeout_cnt += int(fto)
                        empty_cnt += int(femp)
                    else:
                        inv_k += 1
                        inv_n += 1
                else:
                    inv_n += 1
                    actions.append(act)
                ex = _make_turn_excerpt(act, cot, score_01, ts_iso, game_id, valid, is_infra)
                if valid and not is_infra and best_turn is None:
                    best_turn = ex
                if (not valid or is_infra) and worst_turn is None:
                    worst_turn = ex
            observations.append(
                _new_obs(
                    date=date_str,
                    model_id=mid,
                    rule_semver=str(p.get("rule_semver") or semver),
                    score=score_01,
                    invalid_action_k=inv_k,
                    invalid_action_n=inv_n,
                    infra_error_count=infra_cnt,
                    total_calls=len(m_turns) or int(p.get("turns") or 0),
                    empty_response_count=empty_cnt,
                    timeout_count=timeout_cnt,
                    http_429_count=r429_cnt,
                    latencies_ms=latencies,
                    ttfts_ms=ttfts,
                    loop_rate=_compute_loop_rate(actions),
                    route_version=str(p.get("route_version") or p.get("model_version") or "") or None,
                    fingerprint=str(p.get("fingerprint") or "") or None,
                    canary_id=str(p.get("canary_id") or f"bootstrap:{game_id}"),
                    timestamp=ts_iso,
                    temp0_confirmed=bool(p.get("temp0_confirmed", False)),
                    best_turn=best_turn,
                    worst_turn=worst_turn,
                )
            )
        return observations, max_dt

    # Generic per-file parsers for the 9 heterogeneous real traces
    per_model: Dict[str, Dict[str, Any]] = {}

    def bucket(mid: str) -> Dict[str, Any]:
        if mid not in per_model:
            per_model[mid] = {
                "scores": [],
                "inv_k": 0,
                "inv_n": 0,
                "infra": 0,
                "r429": 0,
                "timeout": 0,
                "empty": 0,
                "calls": 0,
                "latencies": [],
                "actions": [],
                "route": None,
                "best_turn": None,
                "worst_turn": None,
                "summary_score": None,
            }
        return per_model[mid]

    # Parse summary records first for accurate normalized scores
    for r in rows:
        rtype = r.get("type") or r.get("event")
        if rtype == "match_summary" and isinstance(r.get("leaderboard"), list):
            for entry in r["leaderboard"]:
                if not isinstance(entry, dict):
                    continue
                mid = _resolve_model(entry.get("official_name") or entry.get("model") or entry.get("key"), alias_map)
                if not mid:
                    continue
                b = bucket(mid)
                out = str(entry.get("outcome") or "").upper()
                b["summary_score"] = 0.85 if out == "VICTORY" else 0.45
                if _is_finite(entry.get("failed_actions")):
                    fa = max(0, int(entry["failed_actions"]))
                    b["inv_k"] += fa
                    b["inv_n"] += fa
        elif rtype == "match_summary" and r.get("winner_model") and _is_finite(r.get("red_score")) and _is_finite(r.get("blue_score")):
            # ra2-gonghui-ai-20261226.jsonl
            red_s = float(r["red_score"])
            blue_s = float(r["blue_score"])
            denom = max(red_s, blue_s, 1.0)
            hdr = rows[0] if rows else {}
            cmds = hdr.get("commanders") if isinstance(hdr.get("commanders"), dict) else {}
            red_m = _resolve_model(cmds.get("red"), alias_map)
            blue_m = _resolve_model(cmds.get("blue"), alias_map)
            if red_m:
                bucket(red_m)["summary_score"] = _clamp(red_s / denom, 0.0, 1.0)
            if blue_m:
                bucket(blue_m)["summary_score"] = _clamp(blue_s / denom, 0.0, 1.0)
        elif rtype == "model_summary":
            mid = _resolve_model(r.get("model") or r.get("official_name"), alias_map)
            if not mid:
                continue
            b = bucket(mid)
            out = str(r.get("outcome") or "").upper()
            if out in ("TRAPPED", "VICTORY"):
                steps = float(r.get("steps") or 10.0)
                b["summary_score"] = _clamp(0.92 - max(0.0, steps - 9.0) * 0.015, 0.60, 0.98) if out == "TRAPPED" else 0.90
            elif out in ("ESCAPED", "DEFEAT"):
                b["summary_score"] = 0.25
            if _is_finite(r.get("invalid_retries")):
                ir = max(0, int(r["invalid_retries"]))
                if ir > 0:
                    b["inv_k"] += ir
                    b["inv_n"] += ir
            if _is_finite(r.get("avg_latency_ms")) and float(r["avg_latency_ms"]) > 0:
                b["latencies"].append(float(r["avg_latency_ms"]))

    # Parse turn / call level records
    for r in rows:
        rtype = r.get("type") or r.get("event") or r.get("event_type")
        if rtype in ("match_header", "match_meta", "match_summary", "model_summary", "phase_telemetry", "game_event"):
            continue

        # Handle fc-tank-coop dual-seat turns (p1 + p2)
        if "p1" in r and "p2" in r and isinstance(r["p1"], dict) and isinstance(r["p2"], dict):
            for seat_key in ("p1", "p2"):
                sd = r[seat_key]
                mid = _resolve_model(sd.get("model"), alias_map)
                if not mid:
                    continue
                b = bucket(mid)
                b["calls"] += 1
                b["inv_n"] += 1
                act = f"{sd.get('move', '')}|shoot={sd.get('shoot', False)}"
                cot = str(sd.get("os") or "")
                b["actions"].append(act)
                if b["best_turn"] is None:
                    b["best_turn"] = _make_turn_excerpt(act, cot, 0.65, ts_iso, game_id, True, False)
            continue

        raw_model = (
            r.get("official_model")
            or r.get("model")
            or r.get("commander")
            or r.get("model_id")
            or r.get("actor")
        )
        mid = _resolve_model(raw_model, alias_map)
        if not mid:
            continue
        b = bucket(mid)
        b["calls"] += 1

        lat = r.get("latency_ms") if r.get("latency_ms") is not None else r.get("latencyMs")
        if _is_finite(lat) and float(lat) > 0:
            b["latencies"].append(float(lat))

        if r.get("agyModel") and not b["route"]:
            b["route"] = str(r["agyModel"])

        # Determine infra vs invalid action vs valid
        http_status = r.get("http_status")
        ok_flag = r.get("ok")
        is_infra = False
        f429 = fto = femp = False
        is_invalid_action = False

        if http_status is not None and int(http_status) >= 400:
            is_infra = True
            f429 = int(http_status) == 429
        elif ok_flag is False:
            err_txt = str(r.get("error") or r.get("decision") or "")
            is_infra, f429, fto, femp = _classify_error_text(err_txt)
            if not is_infra:
                is_invalid_action = True
        elif r.get("error"):
            is_infra, f429, fto, femp = _classify_error_text(str(r["error"]))
            if not is_infra:
                is_invalid_action = True

        # Extract action and CoT text
        act_obj = r.get("action") or r.get("order") or r.get("decision") or r.get("output") or ""
        if isinstance(act_obj, dict):
            act_str = str(
                act_obj.get("order")
                or act_obj.get("army_order")
                or act_obj.get("tactic")
                or act_obj.get("move")
                or act_obj.get("dir")
                or act_obj.get("focusTarget")
                or json.dumps(act_obj, ensure_ascii=False)[:80]
            )
            cot_str = str(act_obj.get("inner_os") or act_obj.get("os") or act_obj.get("radio_taunt") or "")
        else:
            act_str = str(act_obj)
            cot_str = str(r.get("os") or r.get("inner_os") or r.get("strategy") or "")

        if not cot_str:
            cot_str = str(r.get("strategy") or r.get("os") or r.get("inner_os") or "")

        if is_infra:
            b["infra"] += 1
            b["r429"] += int(f429)
            b["timeout"] += int(fto)
            b["empty"] += int(femp)
            if b["worst_turn"] is None:
                err_desc = f"http_status={http_status} {cot_str}" if http_status else f"{r.get('error', '')} {cot_str}"
                b["worst_turn"] = _make_turn_excerpt(act_str, err_desc, 0.0, ts_iso, game_id, False, True)
        elif is_invalid_action:
            b["inv_k"] += 1
            b["inv_n"] += 1
            if b["worst_turn"] is None:
                b["worst_turn"] = _make_turn_excerpt(act_str, cot_str, 0.0, ts_iso, game_id, False, False)
        else:
            b["inv_n"] += 1
            b["actions"].append(act_str)
            if b["best_turn"] is None and act_str:
                b["best_turn"] = _make_turn_excerpt(act_str, cot_str, b["summary_score"] or 0.65, ts_iso, game_id, True, False)

    for mid in sorted(per_model.keys()):
        b = per_model[mid]
        if b["calls"] == 0 and b["summary_score"] is None:
            continue
        score = b["summary_score"]
        if score is None:
            valid_ratio = (b["inv_n"] - b["inv_k"]) / max(b["inv_n"], 1) if b["inv_n"] > 0 else 0.7
            score = _clamp(0.65 * valid_ratio + 0.15, 0.1, 0.95)
        observations.append(
            _new_obs(
                date=date_str,
                model_id=mid,
                rule_semver=semver,
                score=score,
                invalid_action_k=b["inv_k"],
                invalid_action_n=max(b["inv_n"], b["inv_k"]),
                infra_error_count=b["infra"],
                total_calls=max(b["calls"], b["inv_n"] + b["infra"]),
                empty_response_count=b["empty"],
                timeout_count=b["timeout"],
                http_429_count=b["r429"],
                latencies_ms=b["latencies"],
                loop_rate=_compute_loop_rate(b["actions"]),
                route_version=b["route"],
                canary_id=f"bootstrap:{game_id}",
                timestamp=ts_iso,
                best_turn=b["best_turn"],
                worst_turn=b["worst_turn"],
            )
        )
    return observations, max_dt


def _aggregate_daily(observations: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Aggregate raw observations by (model_id, date, rule_semver)."""
    grouped: Dict[Tuple[str, str, str], List[Dict[str, Any]]] = defaultdict(list)
    for ob in observations:
        key = (str(ob["model_id"]), str(ob["date"]), str(ob.get("rule_semver") or "1.0.0"))
        grouped[key].append(ob)

    agg: List[Dict[str, Any]] = []
    for (mid, date_str, semver) in sorted(grouped.keys()):
        items = grouped[(mid, date_str, semver)]
        scores = [float(x["score"]) for x in items if _is_finite(x.get("score"))]
        score_mean = sum(scores) / len(scores) if scores else 0.0
        inv_k = sum(int(x.get("invalid_action_k", 0)) for x in items)
        inv_n = sum(int(x.get("invalid_action_n", 0)) for x in items)
        if inv_k > inv_n:
            inv_n = inv_k
        infra_cnt = sum(int(x.get("infra_error_count", 0)) for x in items)
        total_calls = sum(int(x.get("total_calls", 0)) for x in items)
        empty_cnt = sum(int(x.get("empty_response_count", 0)) for x in items)
        timeout_cnt = sum(int(x.get("timeout_count", 0)) for x in items)
        r429_cnt = sum(int(x.get("http_429_count", 0)) for x in items)
        all_lats: List[float] = []
        all_ttfts: List[float] = []
        loop_vals: List[float] = []
        fingerprints: List[str] = []
        routes: List[str] = []
        canaries: List[str] = []
        timestamps: List[str] = []
        temp0 = any(bool(x.get("temp0_confirmed", False)) for x in items)
        best_turn = None
        worst_turn = None

        for x in items:
            all_lats.extend(float(v) for v in x.get("latencies_ms", []) if _is_finite(v) and float(v) > 0)
            all_ttfts.extend(float(v) for v in x.get("ttfts_ms", []) if _is_finite(v) and float(v) > 0)
            if _is_finite(x.get("loop_rate")):
                loop_vals.append(float(x["loop_rate"]))
            if x.get("fingerprint"):
                fingerprints.append(str(x["fingerprint"]))
            if x.get("route_version"):
                routes.append(str(x["route_version"]))
            if x.get("canary_id"):
                canaries.append(str(x["canary_id"]))
            if x.get("timestamp"):
                timestamps.append(str(x["timestamp"]))
            bt = x.get("best_turn")
            if bt and (best_turn is None or float(bt.get("score", 0.0)) > float(best_turn.get("score", 0.0))):
                best_turn = bt
            wt = x.get("worst_turn")
            if wt and (
                worst_turn is None
                or (not wt.get("valid", True) and worst_turn.get("valid", True))
                or (wt.get("is_infra", False) and not worst_turn.get("is_infra", False))
                or (
                    bool(wt.get("valid", True)) == bool(worst_turn.get("valid", True))
                    and float(wt.get("score", 1.0)) < float(worst_turn.get("score", 1.0))
                )
            ):
                worst_turn = wt

        # Pick deterministic representative canary/route/fingerprint
        canary_id = sorted(set(canaries))[0] if canaries else "bootstrap:unknown"
        fingerprint = sorted(set(fingerprints))[-1] if fingerprints else None
        route_version = sorted(set(routes))[-1] if routes else None
        latest_ts = max(timestamps) if timestamps else f"{date_str}T00:00:00Z"

        agg.append(
            {
                "date": date_str,
                "model_id": mid,
                "rule_semver": semver,
                "score": _round4(score_mean),
                "invalid_action_k": inv_k,
                "invalid_action_n": inv_n,
                "invalid_action_rate": _round4(inv_k / inv_n if inv_n > 0 else 0.0),
                "infra_error_count": infra_cnt,
                "total_calls": max(total_calls, inv_n + infra_cnt),
                "empty_response_count": empty_cnt,
                "timeout_count": timeout_cnt,
                "http_429_count": r429_cnt,
                "latency_p95_ms": _round2(_percentile(all_lats, 0.95)),
                "ttft_ms": _round2(_percentile(all_ttfts, 0.50)),
                "loop_rate": _round4(sum(loop_vals) / len(loop_vals) if loop_vals else 0.0),
                "fingerprint": fingerprint,
                "route_version": route_version,
                "canary_id": canary_id,
                "timestamp": latest_ts,
                "temp0_confirmed": temp0,
                "matches_count": len(items),
                "best_turn": best_turn,
                "worst_turn": worst_turn,
            }
        )
    return agg


def _extract_lb_dim_and_batch_data(
    leaderboard_path: pathlib.Path,
    alias_map: Mapping[str, str],
    game_semver_map: Mapping[str, str],
    excluded_paths: set,
) -> Tuple[
    Tuple[str, ...],
    List[str],
    Dict[str, Dict[str, Dict[str, Any]]],
    Dict[str, Dict[str, List[Dict[str, Any]]]],
    Dict[str, Dict[str, List[Tuple[str, str, str]]]],
    Dict[Tuple[str, str], Dict[str, List[float]]],
]:
    """Extract real 6-dim scores, per-date match history, CoT excerpts, and trend batches."""
    canonical_dims: Tuple[str, ...] = CANONICAL_DIMENSIONS
    rank_order: List[str] = []
    lb_dim_scores: Dict[str, Dict[str, Dict[str, Any]]] = defaultdict(dict)
    lb_dim_matches: Dict[str, Dict[str, List[Dict[str, Any]]]] = defaultdict(lambda: defaultdict(list))
    lb_dim_cots: Dict[str, Dict[str, List[Tuple[str, str, str]]]] = defaultdict(lambda: defaultdict(list))
    batch_scores: Dict[Tuple[str, str], Dict[str, List[float]]] = defaultdict(lambda: defaultdict(list))

    if not leaderboard_path.is_file():
        return canonical_dims, rank_order, lb_dim_scores, lb_dim_matches, lb_dim_cots, batch_scores

    lb = json.loads(leaderboard_path.read_text(encoding="utf-8"))
    raw_dims = lb.get("dimensions")
    if isinstance(raw_dims, list):
        parsed_dims = [str(d.get("id")) for d in raw_dims if isinstance(d, dict) and d.get("id")]
        if all(d in parsed_dims for d in CANONICAL_DIMENSIONS):
            canonical_dims = tuple(parsed_dims)

    lb_rows = [r for r in lb.get("leaderboard", []) if isinstance(r, dict)]
    lb_rows.sort(key=lambda r: (int(r.get("rank") or 9999), str(r.get("model_id") or "")))
    for row in lb_rows:
        mid = _resolve_model(row.get("model_id") or row.get("display_name"), alias_map)
        if not mid:
            continue
        if mid not in rank_order:
            rank_order.append(mid)
        ds = row.get("dimension_scores")
        if isinstance(ds, dict):
            for dim_id, meta in ds.items():
                if not isinstance(meta, dict):
                    continue
                lb_dim_scores[mid][str(dim_id)] = {
                    "score": float(meta["score"]) if _is_finite(meta.get("score")) else None,
                    "match_count": max(0, int(meta.get("match_count") or 0)),
                    "has_data": bool(meta.get("has_data", False)),
                }

    for match in lb.get("matches", []):
        if not isinstance(match, dict):
            continue
        trace_path = str(match.get("trace_path") or "").strip().replace("\\", "/")
        if trace_path in excluded_paths:
            continue
        if str(match.get("status") or "").upper() == "INVALID_INFRA":
            continue

        ts_raw = str(match.get("timestamp") or "")
        dt = _parse_iso_utc(ts_raw)
        date_str = dt.strftime("%Y-%m-%d") if dt else (_extract_date_from_hint(trace_path) or "2026-12-26")
        game_id = str(match.get("game_id") or "unknown")
        semver = str(
            match.get("rule_semver")
            or game_semver_map.get(game_id)
            or _GAME_SEMVER_OVERRIDES.get(game_id, "1.0.0")
        )
        dim_id = str(match.get("dimension") or "").strip()

        turns_by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for ev in match.get("replay_timeline", []):
            if not isinstance(ev, dict):
                continue
            emid = _resolve_model(ev.get("model_id") or ev.get("actor"), alias_map)
            if emid:
                turns_by_model[emid].append(ev)

        for p in match.get("participants", []):
            if not isinstance(p, dict):
                continue
            if p.get("excluded_from_ranking") or p.get("skipped_quota"):
                continue
            mid = _resolve_model(p.get("model_id") or p.get("display_name"), alias_map)
            if not mid:
                continue
            raw_norm = p.get("normalized_score")
            if not _is_finite(raw_norm):
                continue
            score_100 = _clamp(float(raw_norm), 0.0, 100.0)
            batch_scores[(date_str, semver)][mid].append(score_100)

            if dim_id:
                p_turns = max(0, int(p.get("turns") or 0))
                p_viol = max(0, int(p.get("violations") or 0))
                p_infra = max(0, int(p.get("invalid_infra_count") or 0))
                p_inv_act = p.get("invalid_action_count")
                if p_inv_act is not None:
                    inv_k = max(0, int(p_inv_act))
                else:
                    inv_k = min(p_viol, p_turns) if p_turns > 0 else 0
                if p.get("valid_connectivity_turns") is not None:
                    inv_n = max(int(p["valid_connectivity_turns"]), inv_k)
                else:
                    inv_n = max(p_turns - p_infra, inv_k) if p_turns > 0 else inv_k
                total_calls = max(p_turns, inv_n + p_infra)

                lb_dim_matches[mid][dim_id].append(
                    {
                        "date": date_str,
                        "semver": semver,
                        "game_id": game_id,
                        "score_100": score_100,
                        "invalid_k": inv_k,
                        "invalid_n": inv_n,
                        "infra_cnt": p_infra,
                        "total_calls": total_calls,
                    }
                )
                for ev in turns_by_model.get(mid, []):
                    txt = str(ev.get("inner_os") or ev.get("public_speech") or ev.get("state_summary") or "").strip()
                    if txt:
                        lb_dim_cots[mid][dim_id].append((date_str, game_id, txt))
                        break

    return canonical_dims, rank_order, lb_dim_scores, lb_dim_matches, lb_dim_cots, batch_scores


def _extract_canary_dim_data(
    file_path: pathlib.Path,
    alias_map: Mapping[str, str],
) -> Dict[str, Dict[str, List[Dict[str, Any]]]]:
    """Extract per-(model_id, dimension) records from motionarena.canary_run.v1 JSONL."""
    out: Dict[str, Dict[str, List[Dict[str, Any]]]] = defaultdict(lambda: defaultdict(list))
    try:
        lines = file_path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return out
    for line in lines:
        line = line.strip()
        if not line:
            continue
        try:
            r = json.loads(line)
        except json.JSONDecodeError:
            continue
        if not isinstance(r, dict) or r.get("schema") != "motionarena.canary_run.v1":
            continue
        mid = _resolve_model(r.get("model_id"), alias_map)
        dim_id = str(r.get("dimension") or "").strip()
        if not mid or not dim_id:
            continue
        dt = _parse_iso_utc(r.get("timestamp"))
        date_str = dt.strftime("%Y-%m-%d") if dt else (_extract_date_from_hint(file_path.name) or "2026-12-26")
        status_str = str(r.get("status") or "").upper()
        err_str = str(r.get("error_reason") or "")
        is_infra = _is_canary_infra_failure(status_str, err_str)
        raw_sc = r.get("score")
        if is_infra:
            score_100: Optional[float] = None
            cot_txt = _short_canary_infra_note(status_str, err_str)
            valid = False
        else:
            valid = bool(r.get("valid", True))
            score_100 = _clamp(float(raw_sc) * 100.0, 0.0, 100.0) if _is_finite(raw_sc) else 0.0
            cot_txt = str(r.get("inner_os") or r.get("raw_reply") or "").strip()
        out[mid][dim_id].append(
            {
                "date": date_str,
                "run_id": str(r.get("run_id") or ""),
                "case_id": str(r.get("case_id") or r.get("canary_id") or "canary:v1"),
                "semver": str(r.get("canary_suite_version") or "1.0.0"),
                "score_100": score_100,
                "valid": valid,
                "is_infra": is_infra,
                "cot_excerpt": cot_txt,
            }
        )
    return out


def _build_model_dims(
    mid: str,
    canonical_dims: Sequence[str],
    lb_dim_scores: Mapping[str, Mapping[str, Dict[str, Any]]],
    lb_dim_matches: Mapping[str, Mapping[str, List[Dict[str, Any]]]],
    lb_dim_cots: Mapping[str, Mapping[str, List[Tuple[str, str, str]]]],
    canary_dim_records: Mapping[str, Mapping[str, List[Dict[str, Any]]]],
) -> Dict[str, Dict[str, Any]]:
    """Build compact, honest 6-dimension breakdown for one model."""
    dims_out: Dict[str, Dict[str, Any]] = {}
    for dim_id in canonical_dims:
        lb_e = lb_dim_scores.get(mid, {}).get(dim_id)
        has_lb = bool(
            lb_e
            and lb_e.get("has_data")
            and int(lb_e.get("match_count") or 0) > 0
            and lb_e.get("score") is not None
            and _is_finite(lb_e.get("score"))
        )
        dim_ms = sorted(
            lb_dim_matches.get(mid, {}).get(dim_id, []),
            key=lambda x: (x["date"], _semver_sort_key(x["semver"]), x["game_id"]),
        )
        c_recs = sorted(
            canary_dim_records.get(mid, {}).get(dim_id, []),
            key=lambda x: (x["date"], x["case_id"], x["run_id"]),
        )
        valid_canaries = [c for c in c_recs if not c["is_infra"] and c["score_100"] is not None]
        infra_canaries = [c for c in c_recs if c["is_infra"]]

        sample_count = (int(lb_e["match_count"]) if has_lb else 0) + len(c_recs)
        score: Optional[float]
        if has_lb:
            score = round(_clamp(float(lb_e["score"]), 0.0, 100.0), 1)
        elif valid_canaries:
            score = round(
                _clamp(sum(float(c["score_100"]) for c in valid_canaries) / len(valid_canaries), 0.0, 100.0),
                1,
            )
        else:
            score = None

        baseline_score: Optional[float] = None
        delta: Optional[float] = None
        prior_daily: List[float] = []
        base_inv_rate = DEFAULT_P0
        latest_sv = dim_ms[-1]["semver"] if dim_ms else (c_recs[-1]["semver"] if c_recs else "1.0.0")
        base_sv = latest_sv
        eval_inv_k = sum(int(x["invalid_k"]) for x in dim_ms) + sum(1 for c in valid_canaries if not c["valid"])
        eval_inv_n = sum(int(x["invalid_n"]) for x in dim_ms) + len(valid_canaries)
        eval_infra = sum(int(x["infra_cnt"]) for x in dim_ms) + len(infra_canaries)
        eval_calls = sum(int(x["total_calls"]) for x in dim_ms) + len(c_recs)

        if has_lb and dim_ms:
            by_date: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
            for item in dim_ms:
                by_date[item["date"]].append(item)
            dates_sorted = sorted(by_date.keys())
            if len(dates_sorted) >= 2:
                latest_d = dates_sorted[-1]
                latest_items = by_date[latest_d]
                latest_semvers = {x["semver"] for x in latest_items}
                latest_sv = sorted(latest_semvers, key=_semver_sort_key)[-1]
                prior_dates = dates_sorted[:-1]
                prior_same_sv_daily = []
                prior_all_daily = []
                for pd in prior_dates:
                    p_all = by_date[pd]
                    prior_all_daily.append(sum(x["score_100"] for x in p_all) / len(p_all))
                    p_same = [x for x in p_all if x["semver"] == latest_sv]
                    if p_same:
                        prior_same_sv_daily.append(sum(x["score_100"] for x in p_same) / len(p_same))
                prior_daily = prior_same_sv_daily if prior_same_sv_daily else prior_all_daily
                baseline_score = round(statistics.median(prior_daily), 1)
                if score is not None:
                    raw_delta = round(score - baseline_score, 1)
                    delta = 0.0 if raw_delta == 0.0 else raw_delta
                prev_semvers = {x["semver"] for x in by_date[prior_dates[-1]]}
                prev_sv = sorted(prev_semvers, key=_semver_sort_key)[-1]
                base_sv = prev_sv if (len(latest_semvers) == 1 and latest_sv != prev_sv) else latest_sv
                eval_inv_k = sum(int(x["invalid_k"]) for x in latest_items) + sum(
                    1 for c in valid_canaries if not c["valid"]
                )
                eval_inv_n = sum(int(x["invalid_n"]) for x in latest_items) + len(valid_canaries)
                eval_infra = sum(int(x["infra_cnt"]) for x in latest_items) + len(infra_canaries)
                eval_calls = sum(int(x["total_calls"]) for x in latest_items) + len(c_recs)
                prior_inv_k = sum(int(x["invalid_k"]) for pd in prior_dates for x in by_date[pd])
                prior_inv_n = sum(int(x["invalid_n"]) for pd in prior_dates for x in by_date[pd])
                base_inv_rate = (prior_inv_k / prior_inv_n) if prior_inv_n > 0 else DEFAULT_P0
        elif not has_lb and len({c["date"] for c in valid_canaries}) >= 2:
            c_by_date: Dict[str, List[float]] = defaultdict(list)
            for c in valid_canaries:
                c_by_date[c["date"]].append(float(c["score_100"]))
            c_dates = sorted(c_by_date.keys())
            prior_daily = [sum(c_by_date[d]) / len(c_by_date[d]) for d in c_dates[:-1]]
            baseline_score = round(statistics.median(prior_daily), 1)
            if score is not None:
                raw_delta = round(score - baseline_score, 1)
                delta = 0.0 if raw_delta == 0.0 else raw_delta

        if score is None:
            status = STATUS_INFRA_OR_WATCH if infra_canaries else STATUS_HEALTHY
        else:
            ev_dim = evaluate_observation_state(
                score=score / 100.0,
                baseline_scores=[v / 100.0 for v in prior_daily],
                invalid_action_k=eval_inv_k,
                invalid_action_n=eval_inv_n,
                baseline_invalid_rate=base_inv_rate,
                infra_error_count=eval_infra,
                total_calls=eval_calls,
                rule_semver=latest_sv,
                baseline_rule_semver=base_sv,
                temp0_confirmed=False,
                consecutive_windows=1,
            )
            status = ev_dim["status"]
            if status == STATUS_HEALTHY and (
                infra_canaries or any(float(c["score_100"]) == 0.0 for c in valid_canaries)
            ):
                status = STATUS_INFRA_OR_WATCH

        if c_recs:
            canary_id = redact_iq_text(c_recs[-1]["case_id"], max_chars=CANARY_ID_MAX_CHARS)
            raw_cot = c_recs[-1]["cot_excerpt"] if status != STATUS_HEALTHY else ""
        elif dim_ms:
            canary_id = redact_iq_text(f"bs:{dim_ms[-1]['game_id']}", max_chars=CANARY_ID_MAX_CHARS)
            if status != STATUS_HEALTHY:
                cot_candidates = sorted(lb_dim_cots.get(mid, {}).get(dim_id, []), key=lambda t: (t[0], t[1], t[2]))
                raw_cot = cot_candidates[-1][2] if cot_candidates else ""
            else:
                raw_cot = ""
        else:
            canary_id = ""
            raw_cot = ""

        cot_excerpt = (
            _redact_compact_utf8(raw_cot, max_chars=COT_EXCERPT_MAX_CHARS, max_bytes=DIM_COT_EXCERPT_MAX_BYTES)
            if raw_cot
            else ""
        )

        dims_out[dim_id] = {
            "score": score,
            "baseline_score": baseline_score,
            "delta": delta,
            "status": status,
            "sample_count": sample_count,
            "canary_id": canary_id,
            "cot_excerpt": cot_excerpt,
        }
    return dims_out


def _build_trend_batches(
    batch_scores: Mapping[Tuple[str, str], Mapping[str, List[float]]],
    rank_order: Sequence[str],
    daily_rows: Sequence[Dict[str, Any]],
    max_models: int = TOP_TREND_MODELS,
) -> List[Dict[str, Any]]:
    """Build chronological multi-batch trend entries for top models with caliber flags."""
    source: Dict[Tuple[str, str], Dict[str, List[float]]] = defaultdict(lambda: defaultdict(list))
    if batch_scores:
        for key, model_map in batch_scores.items():
            for mid, vals in model_map.items():
                clean_vals = [float(v) for v in vals if _is_finite(v)]
                if clean_vals:
                    source[key][mid].extend(clean_vals)
    else:
        for row in daily_rows:
            if _is_finite(row.get("score")):
                key = (str(row["date"]), str(row.get("rule_semver") or "1.0.0"))
                source[key][str(row["model_id"])].append(_clamp(float(row["score"]) * 100.0, 0.0, 100.0))

    if not source:
        return []

    if rank_order:
        top_models: List[str] = list(rank_order[:max_models])
    else:
        counts: Dict[str, int] = defaultdict(int)
        for model_map in source.values():
            for mid in model_map:
                counts[mid] += 1
        top_models = [m for m, _ in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:max_models]]

    top_set = set(top_models)
    batches: List[Dict[str, Any]] = []
    prev_semver: Optional[str] = None
    for (date_str, semver) in sorted(source.keys(), key=lambda k: (k[0], _semver_sort_key(k[1]), k[1])):
        model_map = source[(date_str, semver)]
        scores_out: Dict[str, float] = {}
        for mid in top_models:
            if mid not in top_set:
                continue
            vals = model_map.get(mid)
            if vals:
                scores_out[mid] = _round2(_clamp(sum(vals) / len(vals), 0.0, 100.0))
        if not scores_out:
            continue
        is_caliber_change = prev_semver is not None and semver != prev_semver
        batches.append(
            {
                "date": date_str,
                "batch_label": _format_batch_label(date_str, semver),
                "rule_semver": redact_iq_text(semver, max_chars=24),
                "is_caliber_change": bool(is_caliber_change),
                "scores": dict(sorted(scores_out.items())),
            }
        )
        prev_semver = semver
    return batches


def _build_alert_summary_zh(model_id: str, status: str, reason_codes: Sequence[str], date_str: str) -> str:
    codes = ",".join(reason_codes)
    if status == STATUS_CONFIRMED_DEGRADED:
        return f"确认降智:{codes}"
    if status == STATUS_INFRA_OR_WATCH:
        return f"观察:{codes}"
    if status == STATUS_VERSION_SHIFT:
        return f"版本迁移:{codes}"
    return "正常"


def build_iq_health(
    *,
    root: Optional[pathlib.Path] = None,
    leaderboard_path: Optional[pathlib.Path] = None,
    suite_path: Optional[pathlib.Path] = None,
    canary_suite_path: Optional[pathlib.Path] = None,
    contract_path: Optional[pathlib.Path] = None,
    traces_dir: Optional[pathlib.Path] = None,
    runs_dir: Optional[pathlib.Path] = None,
    canary_paths: Optional[Sequence[pathlib.Path]] = None,
    extra_observations: Optional[Sequence[Mapping[str, Any]]] = None,
    strict_aliases: bool = False,
) -> Dict[str, Any]:
    """Build deterministic, privacy-verified #iq health radar payload."""
    base_root = pathlib.Path(root) if root is not None else _DEFAULT_ROOT
    lb_path = pathlib.Path(leaderboard_path) if leaderboard_path is not None else base_root / "benchmark" / "leaderboard.json"
    st_path = pathlib.Path(suite_path) if suite_path is not None else base_root / "benchmark" / "benchmark_suite.v1.json"
    cs_path = pathlib.Path(canary_suite_path) if canary_suite_path is not None else base_root / "benchmark" / "canary_suite.v1.json"
    ct_path = pathlib.Path(contract_path) if contract_path is not None else base_root / "schemas" / "ssot.contract.v1.json"
    tr_dir = pathlib.Path(traces_dir) if traces_dir is not None else base_root / "traces"
    rn_dir = pathlib.Path(runs_dir) if runs_dir is not None else base_root / "benchmark" / "runs"

    alias_map, providers, game_semver_map, excluded_paths = _load_suite_catalog(st_path)
    forbidden_nicknames = _load_forbidden_nicknames(st_path, ct_path)
    canary_suite_version = _read_canary_suite_version(cs_path)

    all_obs: List[Dict[str, Any]] = []
    seen_traces: set = set()
    max_dt: Optional[datetime] = None

    canonical_dims: Tuple[str, ...] = CANONICAL_DIMENSIONS
    rank_order: List[str] = []
    lb_dim_scores: Dict[str, Dict[str, Dict[str, Any]]] = defaultdict(dict)
    lb_dim_matches: Dict[str, Dict[str, List[Dict[str, Any]]]] = defaultdict(lambda: defaultdict(list))
    lb_dim_cots: Dict[str, Dict[str, List[Tuple[str, str, str]]]] = defaultdict(lambda: defaultdict(list))
    batch_scores: Dict[Tuple[str, str], Dict[str, List[float]]] = defaultdict(lambda: defaultdict(list))
    canary_dim_records: Dict[str, Dict[str, List[Dict[str, Any]]]] = defaultdict(lambda: defaultdict(list))

    if lb_path.is_file():
        lb_obs, lb_seen, lb_dt = _ingest_leaderboard(lb_path, alias_map, game_semver_map, excluded_paths)
        all_obs.extend(lb_obs)
        seen_traces.update(lb_seen)
        if lb_dt is not None and (max_dt is None or lb_dt > max_dt):
            max_dt = lb_dt
        (
            canonical_dims,
            rank_order,
            lb_dim_scores,
            lb_dim_matches,
            lb_dim_cots,
            batch_scores,
        ) = _extract_lb_dim_and_batch_data(lb_path, alias_map, game_semver_map, excluded_paths)

    # Ingest read-only traces/*.jsonl (including future live_agy_*.jsonl)
    candidate_files: List[pathlib.Path] = []
    if tr_dir.is_dir():
        candidate_files.extend(sorted(tr_dir.glob("*.jsonl")))
    if rn_dir.is_dir():
        candidate_files.extend(sorted(rn_dir.glob("live-*/**/*.jsonl")))
        candidate_files.extend(sorted(rn_dir.glob("live-*/*.jsonl")))
    explicit_canaries: set = set()
    if canary_paths:
        for cp in canary_paths:
            cpp = pathlib.Path(cp)
            if cpp.is_file():
                explicit_canaries.add(cpp.resolve())
                candidate_files.append(cpp)

    seen_abs: set = set()
    for fp in candidate_files:
        resolved = fp.resolve()
        if resolved in seen_abs:
            continue
        seen_abs.add(resolved)
        try:
            rel = str(fp.relative_to(base_root)).replace("\\", "/")
        except ValueError:
            rel = fp.name
        is_explicit_canary = resolved in explicit_canaries
        if not is_explicit_canary and (rel in excluded_paths or rel in seen_traces):
            continue
        if (not explicit_canaries) or is_explicit_canary:
            c_map = _extract_canary_dim_data(fp, alias_map)
            for cmid, dmap in c_map.items():
                for cdim, items in dmap.items():
                    canary_dim_records[cmid][cdim].extend(items)
        t_obs, t_dt = _parse_jsonl_file(fp, rel, alias_map, game_semver_map)
        all_obs.extend(t_obs)
        seen_traces.add(rel)
        if t_dt is not None and (max_dt is None or t_dt > max_dt):
            max_dt = t_dt

    # Optional synthetic / external observations (e.g. unit tests or canary runner)
    if extra_observations:
        for raw in extra_observations:
            if not isinstance(raw, Mapping):
                continue
            raw_mid = str(raw.get("model_id") or "")
            mid = _resolve_model(raw_mid, alias_map) if alias_map else raw_mid
            if not mid:
                if strict_aliases:
                    raise IQAliasError(f"Unknown model alias: {raw_mid}")
                mid = redact_iq_text(raw_mid, max_chars=64)
            date_str = str(raw.get("date") or "2026-12-26")
            ts_str = str(raw.get("timestamp") or f"{date_str}T00:00:00Z")
            dt = _parse_iso_utc(ts_str)
            if dt is not None and (max_dt is None or dt > max_dt):
                max_dt = dt
            lats = list(raw.get("latencies_ms") or ([raw["latency_p95_ms"]] if raw.get("latency_p95_ms") else []))
            best_t = None
            if raw.get("baseline_action") or raw.get("baseline_cot"):
                best_t = _make_turn_excerpt(
                    str(raw.get("baseline_action") or ""),
                    str(raw.get("baseline_cot") or ""),
                    float(raw.get("baseline_score", raw.get("score", 0.5))),
                    ts_str,
                    str(raw.get("canary_id") or "canary:synthetic"),
                    True,
                    False,
                )
            worst_t = None
            if raw.get("current_action") or raw.get("current_cot"):
                worst_t = _make_turn_excerpt(
                    str(raw.get("current_action") or ""),
                    str(raw.get("current_cot") or ""),
                    float(raw.get("score", 0.5)),
                    ts_str,
                    str(raw.get("canary_id") or "canary:synthetic"),
                    False,
                    False,
                )
            all_obs.append(
                _new_obs(
                    date=date_str,
                    model_id=mid,
                    rule_semver=str(raw.get("rule_semver") or "1.0.0"),
                    score=float(raw.get("score", 0.5)),
                    invalid_action_k=int(raw.get("invalid_action_k", 0)),
                    invalid_action_n=int(raw.get("invalid_action_n", 0)),
                    infra_error_count=int(raw.get("infra_error_count", 0)),
                    total_calls=int(raw.get("total_calls", 0)),
                    empty_response_count=int(raw.get("empty_response_count", 0)),
                    timeout_count=int(raw.get("timeout_count", 0)),
                    http_429_count=int(raw.get("http_429_count", 0)),
                    latencies_ms=lats,
                    loop_rate=float(raw.get("loop_rate", 0.0)),
                    fingerprint=str(raw["fingerprint"]) if raw.get("fingerprint") else None,
                    route_version=str(raw["route_version"]) if raw.get("route_version") else None,
                    canary_id=str(raw.get("canary_id") or "canary:synthetic"),
                    timestamp=ts_str,
                    temp0_confirmed=bool(raw.get("temp0_confirmed", False)),
                    best_turn=best_t,
                    worst_turn=worst_t,
                )
            )

    daily_rows = _aggregate_daily(all_obs)

    # Group chronologically per model_id
    by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for row in daily_rows:
        by_model[row["model_id"]].append(row)

    daily_matrix: List[Dict[str, Any]] = []
    models_out: List[Dict[str, Any]] = []
    alerts_out: List[Dict[str, Any]] = []

    for mid in sorted(by_model.keys()):
        series = sorted(by_model[mid], key=lambda r: (r["date"], r["rule_semver"]))
        history_same_ver: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        consecutive_breach: Dict[str, int] = defaultdict(int)
        last_fingerprint: Optional[str] = None
        last_route: Optional[str] = None
        last_semver: Optional[str] = None
        model_latest_eval: Optional[Dict[str, Any]] = None
        model_latest_row: Optional[Dict[str, Any]] = None
        model_latest_base_info: Dict[str, Any] = {}
        model_latest_cot_diff: Optional[Dict[str, Any]] = None

        for row in series:
            semver = row["rule_semver"]
            prior_same = history_same_ver[semver][-DEFAULT_WINDOW_DAYS:]
            base_scores = [x["score"] for x in prior_same]
            base_inv_k = sum(x["invalid_action_k"] for x in prior_same)
            base_inv_n = sum(x["invalid_action_n"] for x in prior_same)
            base_inv_rate = (base_inv_k / base_inv_n) if base_inv_n > 0 else DEFAULT_P0
            base_lats = [x["latency_p95_ms"] for x in prior_same if x["latency_p95_ms"] > 0]
            base_lat_med = float(statistics.median(base_lats)) if base_lats else None
            base_loops = [x["loop_rate"] for x in prior_same]

            # Track baseline fingerprint/route only from prior dates (same semver first,
            # or most recent prior date to catch genuine rule_semver/route transitions).
            base_fp = last_fingerprint
            base_route = last_route
            # Only treat rule_semver change as VERSION_SHIFT when replacing an earlier date's
            # single baseline semver (not when a model plays both 1.0.0 and 2.0.0 games on the same day).
            same_day_semvers = {r["rule_semver"] for r in series if r["date"] == row["date"]}
            base_sv = last_semver if (last_semver and semver != last_semver and len(same_day_semvers) == 1) else semver

            # Pre-evaluate breach without confirmation first to track streak cleanly
            pre = evaluate_observation_state(
                score=row["score"],
                baseline_scores=base_scores,
                invalid_action_k=row["invalid_action_k"],
                invalid_action_n=row["invalid_action_n"],
                baseline_invalid_rate=base_inv_rate,
                infra_error_count=row["infra_error_count"],
                total_calls=row["total_calls"],
                empty_response_count=row["empty_response_count"],
                timeout_count=row["timeout_count"],
                http_429_count=row["http_429_count"],
                latency_p95_ms=row["latency_p95_ms"],
                baseline_latency_p95_ms=base_lat_med,
                loop_rate=row["loop_rate"],
                baseline_loop_rates=base_loops,
                rule_semver=semver,
                baseline_rule_semver=base_sv,
                fingerprint=row["fingerprint"],
                baseline_fingerprint=base_fp,
                route_version=row["route_version"],
                baseline_route_version=base_route,
                temp0_confirmed=row["temp0_confirmed"],
                consecutive_windows=1,
            )

            if (pre["score_severe"] or pre["invalid_severe"]) and not pre["version_shift"]:
                consecutive_breach[semver] += 1
            elif not pre["version_shift"]:
                consecutive_breach[semver] = 0

            streak = consecutive_breach[semver]
            ev = evaluate_observation_state(
                score=row["score"],
                baseline_scores=base_scores,
                invalid_action_k=row["invalid_action_k"],
                invalid_action_n=row["invalid_action_n"],
                baseline_invalid_rate=base_inv_rate,
                infra_error_count=row["infra_error_count"],
                total_calls=row["total_calls"],
                empty_response_count=row["empty_response_count"],
                timeout_count=row["timeout_count"],
                http_429_count=row["http_429_count"],
                latency_p95_ms=row["latency_p95_ms"],
                baseline_latency_p95_ms=base_lat_med,
                loop_rate=row["loop_rate"],
                baseline_loop_rates=base_loops,
                rule_semver=semver,
                baseline_rule_semver=base_sv,
                fingerprint=row["fingerprint"],
                baseline_fingerprint=base_fp,
                route_version=row["route_version"],
                baseline_route_version=base_route,
                temp0_confirmed=row["temp0_confirmed"],
                consecutive_windows=streak,
            )

            # Build CoT diff for CONFIRMED_DEGRADED or INFRA_OR_WATCH rows
            cot_diff: Optional[Dict[str, Any]] = None
            if ev["status"] in (STATUS_CONFIRMED_DEGRADED, STATUS_INFRA_OR_WATCH):
                base_row = prior_same[-1] if prior_same else row
                bt = (base_row.get("best_turn") if prior_same else None) or row.get("best_turn") or {}
                wt = row.get("worst_turn") or row.get("best_turn") or {}
                if bt or wt:
                    cot_diff = build_cot_diff(
                        canary_id=row.get("canary_id") or "bootstrap:unknown",
                        baseline_date=str(base_row["date"]),
                        current_date=str(row["date"]),
                        baseline_score=float(ev["score_median"] if prior_same else bt.get("score", row["score"])),
                        current_score=float(row["score"]),
                        baseline_action=str(bt.get("action") or "N/A"),
                        current_action=str(wt.get("action") or "N/A"),
                        baseline_cot=str(bt.get("cot") or "N/A"),
                        current_cot=str(wt.get("cot") or "N/A"),
                        reason_codes=ev["reason_codes"],
                    )

            matrix_entry: Dict[str, Any] = {
                "date": row["date"],
                "model_id": mid,
                "status": ev["status"],
                "score": _round4(row["score"]),
                "invalid_action_rate": _round4(ev["invalid_action_rate"]),
                "latency_p95_ms": _round2(row["latency_p95_ms"]),
                "loop_rate": _round4(row["loop_rate"]),
                "rule_semver": semver,
                "has_cot_diff": cot_diff is not None,
            }
            if cot_diff is not None and ev["status"] == STATUS_CONFIRMED_DEGRADED and row["date"] != series[-1]["date"]:
                matrix_entry["cot_diff"] = cot_diff
            daily_matrix.append(matrix_entry)

            history_same_ver[semver].append(row)
            if row.get("fingerprint"):
                last_fingerprint = row["fingerprint"]
            if row.get("route_version"):
                last_route = row["route_version"]
            if len(same_day_semvers) == 1:
                last_semver = semver

            # Choose latest primary row per model (prefer highest call count on latest date,
            # or worst status if tied in date and semver matches).
            if (
                model_latest_row is None
                or row["date"] > model_latest_row["date"]
                or (
                    row["date"] == model_latest_row["date"]
                    and (
                        (row["matches_count"] > model_latest_row["matches_count"])
                        or (
                            row["matches_count"] == model_latest_row["matches_count"]
                            and STATUS_SEVERITY_RANK[ev["status"]] > STATUS_SEVERITY_RANK[model_latest_eval["status"]]
                        )
                    )
                )
            ):
                model_latest_row = row
                model_latest_eval = ev
                model_latest_cot_diff = cot_diff
                model_latest_base_info = {
                    "window_days": DEFAULT_WINDOW_DAYS,
                    "sample_count": len(prior_same),
                    "score_median": ev["score_median"],
                    "score_mad": ev["score_mad"],
                    "invalid_action_rate_median": _round4(base_inv_rate),
                    "invalid_action_rate_p0": ev["p0_clamped"],
                    "latency_p95_median_ms": _round2(base_lat_med or 0.0),
                    "loop_rate_median": _round4(statistics.median(base_loops)) if base_loops else 0.0,
                    "rule_semver": semver,
                }
                if base_fp:
                    model_latest_base_info["fingerprint"] = base_fp
                if base_route:
                    model_latest_base_info["route_version"] = base_route

        assert model_latest_row is not None and model_latest_eval is not None
        current_metrics_obj: Dict[str, Any] = {
            "score": _round4(model_latest_row["score"]),
            "invalid_action_rate": _round4(model_latest_eval["invalid_action_rate"]),
            "invalid_action_k": int(model_latest_row["invalid_action_k"]),
            "invalid_action_n": int(model_latest_row["invalid_action_n"]),
            "infra_error_count": int(model_latest_row["infra_error_count"]),
            "total_calls": int(model_latest_row["total_calls"]),
            "latency_p95_ms": _round2(model_latest_row["latency_p95_ms"]),
            "loop_rate": _round4(model_latest_row["loop_rate"]),
            "rule_semver": model_latest_row["rule_semver"],
            "binom_p_value": model_latest_eval["binom_p_value"],
            "z_score": model_latest_eval["z_score"],
            "relative_drop": model_latest_eval["relative_drop"],
        }
        if model_latest_row["ttft_ms"] > 0:
            current_metrics_obj["ttft_ms"] = _round2(model_latest_row["ttft_ms"])
        if model_latest_row.get("fingerprint"):
            current_metrics_obj["fingerprint"] = model_latest_row["fingerprint"]
        if model_latest_row.get("route_version"):
            current_metrics_obj["route_version"] = model_latest_row["route_version"]

        model_dims = _build_model_dims(
            mid,
            canonical_dims,
            lb_dim_scores,
            lb_dim_matches,
            lb_dim_cots,
            canary_dim_records,
        )
        model_entry = {
            "model_id": mid,
            "display_name": mid,
            "provider": providers.get(mid, "Unknown"),
            "status": model_latest_eval["status"],
            "latest_date": model_latest_row["date"],
            "rolling_baseline": model_latest_base_info,
            "current_metrics": current_metrics_obj,
            "reason_codes": list(model_latest_eval["reason_codes"]),
            "temp0_confirmed": bool(model_latest_eval["temp0_confirmed"]),
            "consecutive_windows": int(model_latest_eval["consecutive_windows"]),
            "cot_diff": model_latest_cot_diff,
            "dims": model_dims,
        }
        models_out.append(model_entry)

        if model_latest_eval["status"] != STATUS_HEALTHY:
            cot_ref = None
            if model_latest_cot_diff is not None:
                cot_ref = f"{mid}:{model_latest_row['date']}:{model_latest_cot_diff['canary_id']}"
            alerts_out.append(
                {
                    "model_id": mid,
                    "display_name": mid,
                    "status": model_latest_eval["status"],
                    "severity": SEVERITY_MAP[model_latest_eval["status"]],
                    "latest_date": model_latest_row["date"],
                    "reason_codes": list(model_latest_eval["reason_codes"]),
                    "summary_zh": _build_alert_summary_zh(
                        mid,
                        model_latest_eval["status"],
                        model_latest_eval["reason_codes"],
                        model_latest_row["date"],
                    ),
                    "cot_diff_ref": cot_ref,
                }
            )

    alerts_out.sort(key=lambda a: (-STATUS_SEVERITY_RANK[a["status"]], a["model_id"]))
    daily_matrix.sort(key=lambda r: (r["date"], r["model_id"], r["rule_semver"]))

    if models_out:
        overall_status = max(
            (m["status"] for m in models_out),
            key=lambda s: STATUS_SEVERITY_RANK.get(s, 0),
        )
    else:
        overall_status = STATUS_HEALTHY

    trend_batches = _build_trend_batches(batch_scores, rank_order, daily_rows, max_models=TOP_TREND_MODELS)
    generated_at = _format_iso_utc(max_dt) if max_dt is not None else "1970-01-01T00:00:00Z"

    payload: Dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": generated_at,
        "overall_status": overall_status,
        "canary_suite_version": canary_suite_version,
        "methodology": {
            "window_days": DEFAULT_WINDOW_DAYS,
            "mad_scale": DEFAULT_MAD_SCALE,
            "mad_floor": DEFAULT_MAD_FLOOR,
            "degraded_mad_threshold": DEGRADED_MAD_THRESHOLD,
            "watch_mad_threshold": WATCH_MAD_THRESHOLD,
            "min_relative_drop": MIN_RELATIVE_DROP,
            "invalid_action_rate_threshold": INVALID_ACTION_RATE_THRESHOLD,
            "binom_alpha": BINOM_ALPHA,
            "p0_clamp": [P0_MIN, P0_MAX],
            "confirmation_gate": "temp0_confirmed==true OR consecutive_windows>=2",
        },
        "models": models_out,
        "daily_matrix": daily_matrix,
        "trend_batches": trend_batches,
        "alerts": alerts_out,
    }

    verify_iq_privacy(payload, forbidden_nicknames=forbidden_nicknames)
    return payload


def _main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Build MotionArena #iq daily health radar JSON.")
    parser.add_argument(
        "--root",
        type=pathlib.Path,
        default=_DEFAULT_ROOT,
        help="MotionArena repository root (default: parent of benchmark/).",
    )
    parser.add_argument(
        "--leaderboard",
        type=pathlib.Path,
        default=None,
        help="Optional explicit leaderboard.json path (default: <root>/benchmark/leaderboard.json).",
    )
    parser.add_argument(
        "--canary",
        type=pathlib.Path,
        action="append",
        default=None,
        help="Optional explicit canary JSONL path(s) (repeatable; default auto-discovers traces/*canary*.jsonl).",
    )
    parser.add_argument(
        "--out",
        type=pathlib.Path,
        default=None,
        help="Output JSON path (default: <root>/data/iq_health.json).",
    )
    args = parser.parse_args(argv)
    out_path = args.out if args.out is not None else args.root / "data" / "iq_health.json"

    try:
        payload = build_iq_health(
            root=args.root,
            leaderboard_path=args.leaderboard,
            canary_paths=args.canary,
        )
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), sort_keys=False) + "\n"
        st_path = args.root / "benchmark" / "benchmark_suite.v1.json"
        ct_path = args.root / "schemas" / "ssot.contract.v1.json"
        verify_iq_privacy(text, forbidden_nicknames=_load_forbidden_nicknames(st_path, ct_path))
    except (IQPrivacyLeakError, IQAliasError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(_main())
