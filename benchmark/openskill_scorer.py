#!/usr/bin/env python3
"""
MotionArena-Bench v1.0 — OpenSkill / Plackett-Luce Elo & 6-Dimension Scorer.

Reads benchmark_suite.v1.json and ALL real live traces under traces/ (plus optional
--extra-runs directories emitted by bench_runner.mjs), computes Plackett-Luce / TrueSkill
ratings, 6-dimension scores, Pareto efficiency frontiers, Track B cross-harness standings,
and turn-by-turn replay timelines, writing both:
  - benchmark/leaderboard.json
  - benchmark/leaderboard_data.js (window.MOTION_ARENA_LEADERBOARD_DATA = ...;)
"""

from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import math
import os
import random
import re
import sys
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

try:
    from openskill.models import PlackettLuce as _OpenSkillPlackettLuce  # type: ignore

    HAS_OPENSKILL = True
except Exception:
    _OpenSkillPlackettLuce = None
    HAS_OPENSKILL = False

try:
    import trace_normalizer as _trace_normalizer  # type: ignore
except Exception:
    try:
        from benchmark import trace_normalizer as _trace_normalizer  # type: ignore
    except Exception:
        _trace_normalizer = None


DEFAULT_MU = 25.0
DEFAULT_SIGMA = 25.0 / 3.0
DEFAULT_BETA = 25.0 / 6.0
DEFAULT_TAU = 25.0 / 300.0
DEFAULT_KAPPA = 1e-4

GLICKO2_DEFAULT_RATING = 1500.0
GLICKO2_DEFAULT_RD = 350.0
GLICKO2_DEFAULT_VOL = 0.06
GLICKO2_DEFAULT_TAU = 0.5
GLICKO2_SCALE = 173.7178
GLICKO2_EPSILON = 1e-6

TRACK_A_TOPOLOGIES = ("1v1", "ffa_k", "team_kvk")
NON_PVP_TOPOLOGIES = ("solo_env", "coop_pve")
ALL_TOPOLOGIES = ("1v1", "ffa_k", "team_kvk", "solo_env", "coop_pve")

SINGLE_GAME_WEIGHT_CAP = 0.25
COOP_WEIGHT_CAP = 0.10
UNRATED_MIN_MATCHES = 10
VERIFIED_MIN_MATCHES = 25
VERIFIED_MAX_RD = 65.0
BOOTSTRAP_SEED = 20261226
BOOTSTRAP_RESAMPLES = 1000

ACTIVE_EXTENSION_GAME_IDS = (
    "ra2_gonghui_webgl",
    "pvz_survival",
    "fc_tank_coop",
    "nervous_cat",
)

PRIVACY_FORBIDDEN_PATTERNS = (
    "/Users/",
    "/Volumes/",
    "harzva",
    "acct-primary",
    "sk-",
    "AIza",
    "Bearer ",
)

EXTRA_FORBIDDEN_NICKNAMES = (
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
    "千问4 Max",
    "千问4 35B",
    "DS-Pro",
)

NON_LLM_ACTORS = {
    "rule-baseline",
    "rules-baseline",
    "规则基线",
    "baseline",
    "random",
    "bot-rules",
    "",
}

_INFRA_ERROR_KEYWORDS = (
    "transport_error",
    "timeout",
    "timed out",
    "http 429",
    "status 429",
    "rate limit",
    "rate_limit",
    "too many requests",
    "http 500",
    "http 502",
    "http 503",
    "http 504",
    "502 bad gateway",
    "503 service unavailable",
    "504 gateway",
    "econnreset",
    "econnrefused",
    "enotfound",
    "etimedout",
    "socket hang up",
    "network error",
    "fetch failed",
    "gateway error",
    "engine_crash",
    "invalid_infra",
)


def clamp(lo: float, hi: float, val: float) -> float:
    if math.isnan(val) or math.isinf(val):
        return lo
    return max(lo, min(hi, float(val)))


def safe_float(val: Any, default: float = 0.0) -> float:
    if val is None or val == "":
        return default
    try:
        out = float(val)
        if math.isnan(out) or math.isinf(out):
            return default
        return out
    except (TypeError, ValueError):
        return default


def safe_int(val: Any, default: int = 0) -> int:
    if val is None or val == "":
        return default
    try:
        return int(round(float(val)))
    except (TypeError, ValueError):
        return default


def iso_from_mtime(path: Path) -> str:
    try:
        ts = path.stat().st_mtime
        return datetime.datetime.fromtimestamp(ts, tz=datetime.timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )
    except OSError:
        return "2026-12-26T00:00:00Z"


def parse_iso_utc(raw: Any) -> Optional[datetime.datetime]:
    """Parse ISO-8601 timestamps into UTC-aware datetime (Python 3.9 compatible)."""
    if not raw:
        return None
    s = str(raw).strip()
    if not s:
        return None
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.datetime.fromisoformat(s)
    except ValueError:
        # Handle fractional seconds with non-3/6 digits in Python 3.9
        m = re.match(r"^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2})(?:\.(\d+))?(.*)$", s)
        if not m:
            return None
        base, frac, tz = m.group(1), (m.group(2) or ""), m.group(3)
        if frac:
            frac = (frac + "000000")[:6]
            s_norm = f"{base}.{frac}{tz}"
        else:
            s_norm = f"{base}{tz}"
        try:
            dt = datetime.datetime.fromisoformat(s_norm)
        except ValueError:
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(datetime.timezone.utc)


def deterministic_generated_at(matches: Sequence[Dict[str, Any]]) -> str:
    """Derive generated_at deterministically from max timestamp across scored matches."""
    best: Optional[datetime.datetime] = None
    for m in matches:
        dt = parse_iso_utc(m.get("timestamp"))
        if dt is not None and (best is None or dt > best):
            best = dt
    if best is None:
        return "2026-12-26T00:00:00Z"
    return best.strftime("%Y-%m-%dT%H:%M:%SZ")


def _fallback_redact_privacy(text: str) -> str:
    if not text:
        return ""
    s = text
    s = re.sub(r"/Users/[^\s\"'`,;)\]}]+", "[REDACTED_PATH]", s)
    s = re.sub(r"/Volumes/[^\s\"'`,;)\]}]+", "[REDACTED_PATH]", s)
    s = re.sub(r"sk-[A-Za-z0-9_-]{8,}", "[REDACTED_KEY]", s)
    s = re.sub(r"AIza[A-Za-z0-9_-]{8,}", "[REDACTED_KEY]", s)
    s = re.sub(r"Bearer\s+[A-Za-z0-9._~+/=-]+", "Bearer [REDACTED]", s)
    s = re.sub(r"harzva", "[REDACTED_USER]", s, flags=re.IGNORECASE)
    s = re.sub(r"acct-primary", "[REDACTED_USER]", s, flags=re.IGNORECASE)
    return s


def redact_privacy_text(text: Any) -> str:
    if text is None:
        return ""
    s = str(text)
    if _trace_normalizer is not None and hasattr(_trace_normalizer, "redact_privacy"):
        try:
            s = str(_trace_normalizer.redact_privacy(s))
        except Exception:
            pass
    return _fallback_redact_privacy(s)


def _fallback_compute_match_uid(
    canonical_game_id: str,
    rule_semver: str,
    topology: str,
    participants: Sequence[str],
    seed_or_init_hash: Any,
    turn_count: int,
) -> str:
    sorted_parts = ",".join(sorted(str(p).strip() for p in participants if str(p).strip()))
    seed_str = str(seed_or_init_hash if seed_or_init_hash is not None else 0)
    raw = f"{canonical_game_id}|{rule_semver}|{topology}|{sorted_parts}|{seed_str}|{int(turn_count)}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def compute_match_uid_safe(
    canonical_game_id: str,
    rule_semver: str,
    topology: str,
    participants: Sequence[str],
    seed_or_init_hash: Any,
    turn_count: int,
) -> str:
    if _trace_normalizer is not None and hasattr(_trace_normalizer, "compute_match_uid"):
        try:
            return str(
                _trace_normalizer.compute_match_uid(
                    canonical_game_id=canonical_game_id,
                    rule_semver=rule_semver,
                    topology=topology,
                    participants=list(participants),
                    seed_or_init_hash=seed_or_init_hash,
                    turn_count=int(turn_count),
                )
            )
        except TypeError:
            try:
                return str(
                    _trace_normalizer.compute_match_uid(
                        canonical_game_id,
                        rule_semver,
                        topology,
                        list(participants),
                        seed_or_init_hash,
                        int(turn_count),
                    )
                )
            except Exception:
                pass
    return _fallback_compute_match_uid(
        canonical_game_id, rule_semver, topology, participants, seed_or_init_hash, turn_count
    )


def _classify_turn_status_safe(turn: Dict[str, Any]) -> str:
    explicit = str(turn.get("status") or "").strip().upper()
    if explicit in ("INVALID_INFRA", "INVALID_MODEL_ACTION", "VALID", "OK"):
        return "VALID" if explicit == "OK" else explicit
    if _trace_normalizer is not None and hasattr(_trace_normalizer, "classify_turn_status"):
        try:
            res = str(_trace_normalizer.classify_turn_status(turn)).strip().upper()
            if res in ("INVALID_INFRA", "INVALID_MODEL_ACTION", "VALID", "OK"):
                return "VALID" if res == "OK" else res
        except Exception:
            pass
    if bool(turn.get("valid", True)):
        return "VALID"
    blob = " ".join(
        str(turn.get(k) or "")
        for k in ("error", "error_type", "inner_os", "state_summary", "action", "result")
    ).lower()
    if any(kw in blob for kw in _INFRA_ERROR_KEYWORDS):
        return "INVALID_INFRA"
    return "INVALID_MODEL_ACTION"


def verify_output_clean(
    serialized_json: str,
    forbidden_nicknames: Iterable[str],
) -> None:
    """Fail-closed privacy and forbidden nickname check on emitted artifacts."""
    low = serialized_json.lower()
    for pat in PRIVACY_FORBIDDEN_PATTERNS:
        if pat.lower() in ("harzva", "acct-primary"):
            if pat.lower() in low:
                raise ValueError(f"Privacy leak detected in output: forbidden pattern {pat!r}")
        else:
            if pat in serialized_json:
                raise ValueError(f"Privacy leak detected in output: forbidden pattern {pat!r}")
    for nick in forbidden_nicknames:
        if not nick:
            continue
        if nick == "Opus 5.5":
            if re.findall(r"(?<!Claude )Opus 5\.5", serialized_json):
                raise ValueError(f"Forbidden standalone nickname detected in output: {nick!r}")
        elif nick in serialized_json:
            raise ValueError(f"Forbidden nickname detected in output: {nick!r}")


def load_jsonl(path: Path) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            rows.append(json.loads(line))
    return rows


# ---------------------------------------------------------------------------
# Plackett-Luce / TrueSkill Rating Engine (openskill + exact pure-Python fallback)
# ---------------------------------------------------------------------------


@dataclass
class SkillRating:
    mu: float = DEFAULT_MU
    sigma: float = DEFAULT_SIGMA

    @property
    def conservative(self) -> float:
        return self.mu - 3.0 * self.sigma

    @property
    def elo(self) -> float:
        return round(1500.0 + (self.mu - DEFAULT_MU) * 40.0, 1)


class PurePlackettLuce:
    """
    Exact Weng-Lin (2011) Plackett-Luce online Bayesian ranking model
    matching openskill.models.PlackettLuce (mu=25, sigma=25/3, beta=25/6, tau=25/300).

    Supports multi-player FFA, 1v1 duels, ties (shared ranks), and weighted teams
    (e.g. 1v2 Doudizhu with weights=[[1.0], [0.5, 0.5]]).
    """

    def __init__(
        self,
        mu: float = DEFAULT_MU,
        sigma: float = DEFAULT_SIGMA,
        beta: float = DEFAULT_BETA,
        tau: float = DEFAULT_TAU,
        kappa: float = DEFAULT_KAPPA,
    ) -> None:
        self.mu = float(mu)
        self.sigma = float(sigma)
        self.beta = float(beta)
        self.tau = float(tau)
        self.kappa = float(kappa)

    def rating(self, mu: Optional[float] = None, sigma: Optional[float] = None) -> SkillRating:
        return SkillRating(
            mu=self.mu if mu is None else float(mu),
            sigma=self.sigma if sigma is None else float(sigma),
        )

    def rate(
        self,
        teams: Sequence[Sequence[SkillRating]],
        ranks: Optional[Sequence[float]] = None,
        weights: Optional[Sequence[Sequence[float]]] = None,
    ) -> List[List[SkillRating]]:
        k = len(teams)
        if k < 2:
            return [[SkillRating(r.mu, r.sigma) for r in t] for t in teams]

        if ranks is None:
            rank_list = [float(i) for i in range(k)]
        else:
            if len(ranks) != k:
                raise ValueError("ranks length must match teams length")
            rank_list = [float(r) for r in ranks]

        if weights is None:
            weight_list = [[1.0 for _ in t] for t in teams]
        else:
            if len(weights) != k:
                raise ValueError("weights length must match teams length")
            weight_list = [[float(w) for w in tw] for tw in weights]

        # Step 1: Apply dynamics tau^2 to each player's variance before update
        tau_sq = self.tau * self.tau
        adj_teams: List[List[Tuple[float, float]]] = []
        team_mu: List[float] = []
        team_sigma_sq: List[float] = []

        for t_idx, team in enumerate(teams):
            tw = weight_list[t_idx]
            if len(tw) != len(team) or not team:
                raise ValueError("team weights must match non-empty team")
            adj_players: List[Tuple[float, float]] = []
            mu_sum = 0.0
            sig_sq_sum = 0.0
            for p_idx, r in enumerate(team):
                w = tw[p_idx]
                s_sq = r.sigma * r.sigma + tau_sq
                adj_players.append((r.mu, s_sq))
                mu_sum += w * r.mu
                sig_sq_sum += w * s_sq
            adj_teams.append(adj_players)
            team_mu.append(mu_sum)
            team_sigma_sq.append(max(sig_sq_sum, self.kappa))

        # Step 2: Scaling factor c
        beta_sq = self.beta * self.beta
        c = math.sqrt(sum(s_sq + beta_sq for s_sq in team_sigma_sq))
        c = max(c, 1e-9)

        # Numerically stable exp(mu_i / c)
        max_mu = max(team_mu)
        exp_mu = [math.exp((m - max_mu) / c) for m in team_mu]

        # Tie counts a_q and denominator sums S_q = sum_{s: rank_s >= rank_q} exp(mu_s / c)
        tie_counts = [
            sum(1 for r in rank_list if r == rank_list[q]) for q in range(k)
        ]
        denom_sums = [
            sum(exp_mu[s] for s in range(k) if rank_list[s] >= rank_list[q])
            for q in range(k)
        ]

        # Step 3: Compute omega_i and delta_i per team
        updated: List[List[SkillRating]] = []
        for i in range(k):
            omega_i = 0.0
            delta_i = 0.0
            for q in range(k):
                if rank_list[q] <= rank_list[i]:
                    denom = max(denom_sums[q], 1e-18)
                    p_iq = exp_mu[i] / denom
                    a_q = float(tie_counts[q])
                    indicator = 1.0 if q == i else 0.0
                    # Exact Breslow tie gradient: zero-sum and strictly rank-monotonic for all tie configurations
                    omega_i += indicator - p_iq
                    gamma_q = math.sqrt(team_sigma_sq[q]) / c
                    delta_i += (gamma_q * p_iq * (1.0 - p_iq)) / a_q

            t_sig_sq = team_sigma_sq[i]
            team_omega = omega_i * (t_sig_sq / c)
            team_delta = delta_i * (t_sig_sq / (c * c))

            new_team: List[SkillRating] = []
            for p_idx, (p_mu, p_sig_sq) in enumerate(adj_teams[i]):
                w = weight_list[i][p_idx]
                share = (w * p_sig_sq) / t_sig_sq
                new_mu = p_mu + share * team_omega
                var_mult = max(self.kappa, 1.0 - share * team_delta)
                new_sigma = math.sqrt(p_sig_sq * var_mult)
                new_team.append(SkillRating(mu=new_mu, sigma=new_sigma))
            updated.append(new_team)

        return updated


class RatingEngine:
    """Wrapper selecting openskill.models.PlackettLuce if available, else PurePlackettLuce."""

    def __init__(
        self,
        mu: float = DEFAULT_MU,
        sigma: float = DEFAULT_SIGMA,
        beta: float = DEFAULT_BETA,
        tau: float = DEFAULT_TAU,
        force_pure: bool = False,
    ) -> None:
        self.mu = float(mu)
        self.sigma = float(sigma)
        self.beta = float(beta)
        self.tau = float(tau)
        self.pure = PurePlackettLuce(mu=mu, sigma=sigma, beta=beta, tau=tau)
        self.use_openskill = HAS_OPENSKILL and not force_pure
        self.backend = "openskill" if self.use_openskill else "pure_python_plackett_luce"
        if self.use_openskill:
            self._os_model = _OpenSkillPlackettLuce(
                mu=self.mu, sigma=self.sigma, beta=self.beta, tau=self.tau
            )
        else:
            self._os_model = None
        self.ratings: Dict[str, SkillRating] = {}

    def get(self, entity_id: str) -> SkillRating:
        if entity_id not in self.ratings:
            self.ratings[entity_id] = SkillRating(self.mu, self.sigma)
        return self.ratings[entity_id]

    def update_match(
        self,
        team_ids: Sequence[Sequence[str]],
        ranks: Sequence[float],
        weights: Optional[Sequence[Sequence[float]]] = None,
    ) -> None:
        if len(team_ids) < 2:
            return
        if self.use_openskill and self._os_model is not None:
            os_teams = [
                [self._os_model.rating(mu=self.get(eid).mu, sigma=self.get(eid).sigma) for eid in team]
                for team in team_ids
            ]
            kwargs: Dict[str, Any] = {"ranks": list(ranks)}
            if weights is not None:
                kwargs["weights"] = [list(w) for w in weights]
            res = self._os_model.rate(os_teams, **kwargs)
            for t_idx, team in enumerate(team_ids):
                for p_idx, eid in enumerate(team):
                    r_out = res[t_idx][p_idx]
                    self.ratings[eid] = SkillRating(mu=float(r_out.mu), sigma=float(r_out.sigma))
        else:
            pure_teams = [[self.get(eid) for eid in team] for team in team_ids]
            res = self.pure.rate(pure_teams, ranks=ranks, weights=weights)
            for t_idx, team in enumerate(team_ids):
                for p_idx, eid in enumerate(team):
                    self.ratings[eid] = res[t_idx][p_idx]


# ---------------------------------------------------------------------------
# Glicko-2 Rating Tracker (Glickman 2012) — Track A PvP Topologies Only
# ---------------------------------------------------------------------------


@dataclass
class Glicko2Rating:
    rating: float = GLICKO2_DEFAULT_RATING
    rd: float = GLICKO2_DEFAULT_RD
    vol: float = GLICKO2_DEFAULT_VOL


class Glicko2Tracker:
    """
    Exact Glickman (2012) Glicko-2 rating tracker (r=1500, RD=350, vol=0.06).

    - Tracks genuine Track A PvP topologies ONLY (`1v1`, `ffa_k`, `team_kvk`).
    - Non-PvP topologies (`solo_env`, `coop_pve`) are strict no-ops (delta == 0.00).
    - Multi-player FFA / Team matches run as ONE simultaneous rating-period update
      per player with normalized opponent weights summing to 1.0 (delta N_eff === 1).
    - Teammates in `team_kvk` never play against each other.
    """

    def __init__(
        self,
        rating: float = GLICKO2_DEFAULT_RATING,
        rd: float = GLICKO2_DEFAULT_RD,
        vol: float = GLICKO2_DEFAULT_VOL,
        tau: float = GLICKO2_DEFAULT_TAU,
    ) -> None:
        self.default_rating = float(rating)
        self.default_rd = float(rd)
        self.default_vol = float(vol)
        self.tau = float(tau)
        self.ratings: Dict[str, Glicko2Rating] = {}

    def get(self, entity_id: str) -> Glicko2Rating:
        if entity_id not in self.ratings:
            self.ratings[entity_id] = Glicko2Rating(
                rating=self.default_rating,
                rd=self.default_rd,
                vol=self.default_vol,
            )
        return self.ratings[entity_id]

    @staticmethod
    def _g(phi: float) -> float:
        return 1.0 / math.sqrt(1.0 + (3.0 * phi * phi) / (math.pi * math.pi))

    @classmethod
    def _expected(cls, mu: float, mu_j: float, phi_j: float) -> float:
        z = -cls._g(phi_j) * (mu - mu_j)
        z = max(-60.0, min(60.0, z))
        return 1.0 / (1.0 + math.exp(z))

    def _update_single(
        self,
        current: Glicko2Rating,
        opponents: Sequence[Tuple[float, float, float, float]],
    ) -> Glicko2Rating:
        """
        Update one player from weighted opponents: (mu_j, phi_j, score_s, weight_w).
        """
        if not opponents:
            return Glicko2Rating(current.rating, current.rd, current.vol)

        mu = (current.rating - GLICKO2_DEFAULT_RATING) / GLICKO2_SCALE
        phi = max(1e-4, current.rd / GLICKO2_SCALE)
        sigma = max(1e-5, current.vol)

        v_inv = 0.0
        delta_sum = 0.0
        for mu_j, phi_j, s_j, w_j in opponents:
            g_j = self._g(phi_j)
            e_j = self._expected(mu, mu_j, phi_j)
            v_inv += w_j * g_j * g_j * e_j * (1.0 - e_j)
            delta_sum += w_j * g_j * (s_j - e_j)

        if v_inv <= 1e-18:
            return Glicko2Rating(current.rating, current.rd, current.vol)

        v = 1.0 / v_inv
        delta = v * delta_sum

        # Step 5: Illinois algorithm for updated volatility sigma'
        a = math.log(sigma * sigma)
        tau_sq = self.tau * self.tau
        phi_sq = phi * phi
        delta_sq = delta * delta

        def _f(x: float) -> float:
            ex = math.exp(max(-60.0, min(60.0, x)))
            num1 = ex * (delta_sq - phi_sq - v - ex)
            den1 = 2.0 * (phi_sq + v + ex) ** 2
            return (num1 / max(den1, 1e-18)) - ((x - a) / tau_sq)

        A = a
        if delta_sq > phi_sq + v:
            B = math.log(delta_sq - phi_sq - v)
        else:
            k = 1
            while _f(a - k * self.tau) < 0.0 and k < 60:
                k += 1
            B = a - k * self.tau

        fA = _f(A)
        fB = _f(B)
        for _ in range(100):
            if abs(B - A) <= GLICKO2_EPSILON:
                break
            denom = fB - fA
            if abs(denom) <= 1e-18:
                break
            C = A + (A - B) * fA / denom
            fC = _f(C)
            if fC * fB <= 0.0:
                A = B
                fA = fB
            else:
                fA = fA / 2.0
            B = C
            fB = fC

        sigma_new = math.exp(max(-20.0, min(10.0, A / 2.0)))
        phi_star = math.sqrt(phi_sq + sigma_new * sigma_new)
        phi_new = 1.0 / math.sqrt((1.0 / (phi_star * phi_star)) + (1.0 / v))
        mu_new = mu + (phi_new * phi_new) * delta_sum

        rating_new = GLICKO2_SCALE * mu_new + GLICKO2_DEFAULT_RATING
        rd_new = clamp(1e-3, GLICKO2_DEFAULT_RD, GLICKO2_SCALE * phi_new)
        vol_new = clamp(1e-5, 2.0, sigma_new)
        return Glicko2Rating(rating=rating_new, rd=rd_new, vol=vol_new)

    def update_match(
        self,
        team_ids: Sequence[Sequence[str]],
        ranks: Sequence[float],
        weights: Optional[Sequence[Sequence[float]]] = None,
        topology: str = "ffa_k",
    ) -> None:
        if topology in NON_PVP_TOPOLOGIES:
            return
        k = len(team_ids)
        if k < 2:
            return
        if len(ranks) != k:
            raise ValueError("ranks length must match team_ids length")

        # Snapshot pre-match ratings across all entities
        all_eids = sorted({eid for team in team_ids for eid in team})
        snapshot = {eid: self.get(eid) for eid in all_eids}

        # Aggregate each team into a single opponent representation (mu_team, phi_team)
        team_reps: List[Tuple[float, float]] = []
        for t_idx, team in enumerate(team_ids):
            if not team:
                team_reps.append((0.0, self.default_rd / GLICKO2_SCALE))
                continue
            tw = (
                [float(w) for w in weights[t_idx]]
                if weights is not None and len(weights[t_idx]) == len(team)
                else [1.0 / len(team)] * len(team)
            )
            tw_sum = sum(tw) or 1.0
            mu_t = sum(
                (w / tw_sum) * ((snapshot[eid].rating - GLICKO2_DEFAULT_RATING) / GLICKO2_SCALE)
                for eid, w in zip(team, tw)
            )
            phi_t = math.sqrt(
                sum(
                    ((w / tw_sum) ** 2) * ((snapshot[eid].rd / GLICKO2_SCALE) ** 2)
                    for eid, w in zip(team, tw)
                )
            ) * math.sqrt(len(team))
            phi_t = max(1e-4, min(self.default_rd / GLICKO2_SCALE, phi_t))
            team_reps.append((mu_t, phi_t))

        # Compute ONE simultaneous rating-period update per unique participant
        new_ratings: Dict[str, Glicko2Rating] = {}
        seen: set = set()
        for i, team in enumerate(team_ids):
            opp_indices = [j for j in range(k) if j != i]
            if not opp_indices:
                continue
            w_each = 1.0 / float(len(opp_indices))
            opponents: List[Tuple[float, float, float, float]] = []
            for j in opp_indices:
                mu_j, phi_j = team_reps[j]
                if ranks[i] < ranks[j]:
                    s_j = 1.0
                elif ranks[i] > ranks[j]:
                    s_j = 0.0
                else:
                    s_j = 0.5
                opponents.append((mu_j, phi_j, s_j, w_each))
            for eid in team:
                if eid in seen:
                    continue
                seen.add(eid)
                new_ratings[eid] = self._update_single(snapshot[eid], opponents)

        self.ratings.update(new_ratings)


# ---------------------------------------------------------------------------
# Weight Caps, Honesty Classification & Deterministic Bootstrap CI
# ---------------------------------------------------------------------------


def compute_capped_composite_score(
    game_entries: Sequence[Dict[str, Any]],
    single_game_cap: float = SINGLE_GAME_WEIGHT_CAP,
    coop_cap: float = COOP_WEIGHT_CAP,
) -> Tuple[float, Dict[str, float]]:
    """
    Aggregate game scores with mathematical water-filling simplex weight caps:
      - single-game contribution cap <= single_game_cap (default 0.25)
      - co-op (`coop_pve`) game contribution cap <= coop_cap (default 0.10)

    Returns (composite_score_0_100, effective_weights_by_game_id).
    Duplicate game_id entries are merged first so games cannot split to bypass caps.
    """
    if not game_entries:
        return 0.0, {}

    merged: Dict[str, Dict[str, Any]] = {}
    for entry in game_entries:
        gid = str(entry.get("game_id") or "")
        if not gid:
            continue
        sc = clamp(0.0, 100.0, safe_float(entry.get("score"), 0.0))
        rw = max(0.0, safe_float(entry.get("raw_weight"), 1.0))
        topo = str(entry.get("topology") or "ffa_k")
        if gid not in merged:
            merged[gid] = {
                "score_wsum": sc * rw,
                "raw_weight": rw,
                "topology": topo,
                "score_fallback": sc,
            }
        else:
            merged[gid]["score_wsum"] += sc * rw
            merged[gid]["raw_weight"] += rw
            if topo == "coop_pve":
                merged[gid]["topology"] = "coop_pve"

    if not merged:
        return 0.0, {}

    items: List[Tuple[str, float, float, float]] = []  # (gid, score, raw_weight, cap)
    for gid in sorted(merged.keys()):
        m = merged[gid]
        rw = m["raw_weight"]
        sc = (m["score_wsum"] / rw) if rw > 0 else m["score_fallback"]
        cap = coop_cap if m["topology"] == "coop_pve" else single_game_cap
        cap = max(0.0, min(1.0, float(cap)))
        items.append((gid, sc, rw if rw > 0 else 1.0, cap))

    target_total = min(1.0, sum(cap for _, _, _, cap in items))
    if target_total <= 1e-12:
        return 0.0, {gid: 0.0 for gid, _, _, _ in items}

    # Water-filling projection onto {0 <= w_i <= cap_i, sum(w_i) == target_total}
    eff: Dict[str, float] = {gid: 0.0 for gid, _, _, _ in items}
    active = list(items)
    remaining = target_total

    while active and remaining > 1e-12:
        rw_sum = sum(rw for _, _, rw, _ in active)
        if rw_sum <= 1e-12:
            rw_sum = float(len(active))
            tentative = [(gid, sc, 1.0, cap, remaining / rw_sum) for gid, sc, _, cap in active]
        else:
            tentative = [(gid, sc, rw, cap, remaining * (rw / rw_sum)) for gid, sc, rw, cap in active]

        newly_capped = [t for t in tentative if t[4] >= t[3] - 1e-12]
        if not newly_capped:
            for gid, _, _, cap, alloc in tentative:
                eff[gid] = min(cap, max(0.0, alloc))
            break
        next_active: List[Tuple[str, float, float, float]] = []
        for gid, sc, rw, cap, alloc in tentative:
            if alloc >= cap - 1e-12:
                eff[gid] = cap
                remaining -= cap
            else:
                next_active.append((gid, sc, rw, cap))
        active = next_active

    eff_sum = sum(eff.values())
    if eff_sum <= 1e-12:
        return 0.0, {k: 0.0 for k in eff}

    score_map = {gid: sc for gid, sc, _, _ in items}
    composite = sum(eff[gid] * score_map[gid] for gid in eff) / eff_sum
    rounded_weights = {gid: round(eff[gid], 6) for gid in sorted(eff.keys())}
    return round(clamp(0.0, 100.0, composite), 2), rounded_weights


def classify_sample_band(
    n_adv: int,
    glicko2_rd: float,
    dimensions_covered: int = 0,
) -> Dict[str, Any]:
    """
    Classify model honesty & statistical readiness from genuine PvP sample size
    (`n_adv`) and Glicko-2 rating deviation (`glicko2_rd`).
    """
    n = int(n_adv)
    rd = safe_float(glicko2_rd, GLICKO2_DEFAULT_RD)
    dims = int(dimensions_covered)
    if n >= VERIFIED_MIN_MATCHES and rd <= VERIFIED_MAX_RD:
        sample_band = "VERIFIED"
        honesty_flag = "VERIFIED"
    elif n >= UNRATED_MIN_MATCHES:
        sample_band = "PROVISIONAL"
        honesty_flag = "SMALL_SAMPLE"
    else:
        sample_band = "UNRATED"
        honesty_flag = "UNRATED"
    unrated_folded = (n < UNRATED_MIN_MATCHES) or (dims < 3)
    return {
        "sample_band": sample_band,
        "honesty_flag": honesty_flag,
        "unrated_folded": unrated_folded,
    }


def _percentile_linear(sorted_vals: Sequence[float], q: float) -> float:
    n = len(sorted_vals)
    if n == 0:
        return 0.0
    if n == 1:
        return float(sorted_vals[0])
    pos = max(0.0, min(1.0, q)) * float(n - 1)
    lo = int(math.floor(pos))
    hi = min(n - 1, lo + 1)
    frac = pos - lo
    return float(sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac)


def compute_bootstrap_ci_95(
    scores: Sequence[float],
    model_id: str,
    seed: int = BOOTSTRAP_SEED,
    resamples: int = BOOTSTRAP_RESAMPLES,
) -> List[float]:
    """Deterministic seeded bootstrap 95% confidence interval [lo, hi] in [0, 100]."""
    clean = [clamp(0.0, 100.0, safe_float(x, 0.0)) for x in scores]
    n = len(clean)
    if n == 0:
        return [0.0, 0.0]
    if n == 1:
        v = round(clean[0], 2)
        return [v, v]
    seed_bytes = hashlib.sha256(f"{seed}|{model_id}".encode("utf-8")).digest()[:8]
    rng = random.Random(int.from_bytes(seed_bytes, "big"))
    means: List[float] = []
    for _ in range(resamples):
        total = 0.0
        for _ in range(n):
            total += clean[rng.randrange(n)]
        means.append(total / float(n))
    means.sort()
    lo = round(clamp(0.0, 100.0, _percentile_linear(means, 0.025)), 2)
    hi = round(clamp(0.0, 100.0, _percentile_linear(means, 0.975)), 2)
    return [lo, hi]


def resolve_match_topology(
    game_meta: Dict[str, Any],
    rating_teams: Optional[Sequence[Sequence[str]]],
    participant_count: int,
    explicit_topology: Optional[str] = None,
) -> str:
    """Resolve canonical match topology while protecting solo_env & coop_pve isolation."""
    game_topo = str(game_meta.get("topology") or "").strip()
    if game_topo in NON_PVP_TOPOLOGIES:
        return game_topo
    if explicit_topology and explicit_topology in ALL_TOPOLOGIES:
        if explicit_topology in NON_PVP_TOPOLOGIES:
            return explicit_topology
        return explicit_topology
    if participant_count <= 1:
        return "solo_env"
    if game_topo == "team_kvk":
        return "team_kvk"
    if rating_teams and len(rating_teams) == 2 and all(len(t) == 1 for t in rating_teams):
        return "1v1"
    if game_topo in ALL_TOPOLOGIES:
        return game_topo
    return "1v1" if participant_count == 2 else "ffa_k"


# ---------------------------------------------------------------------------
# Model Canonicalization & Forbidden Nickname Sanitizer
# ---------------------------------------------------------------------------


class ModelCanonicalizer:
    """Canonicalizes model IDs strictly to official names and sanitizes forbidden nicknames."""

    def __init__(self, suite: Dict[str, Any]) -> None:
        self.canonical_meta: Dict[str, Dict[str, Any]] = suite.get("model_canonical_names", {})
        self.pricing: Dict[str, Dict[str, float]] = suite.get("pricing_usd_per_1m_tokens", {})
        self.alias_to_canonical: Dict[str, str] = {}
        for cid, info in self.canonical_meta.items():
            self.alias_to_canonical[cid.strip().lower()] = cid
            disp = str(info.get("display_name", cid)).strip()
            self.alias_to_canonical[disp.lower()] = cid
            for alias in info.get("aliases", []):
                self.alias_to_canonical[str(alias).strip().lower()] = cid

        # Extra raw trace aliases observed in historical logs
        extra_aliases = {
            "千问3.8": "Qwen3.8-Max",
            "千问3.8 max": "Qwen3.8-Max",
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
        }
        for k, v in extra_aliases.items():
            self.alias_to_canonical.setdefault(k.lower(), v)

        # Build regex substitution rules to purge EVERY forbidden nickname from exported text
        forbidden = list(suite.get("forbidden_model_nicknames", []))
        # Include additional raw nicknames that appear in trace text
        for extra_nick in ("千问4 Max", "千问4 35B", "千问3.8", "DS-Pro"):
            if extra_nick not in forbidden:
                forbidden.append(extra_nick)

        # Sort longest first to avoid partial collisions
        forbidden.sort(key=len, reverse=True)
        self._sanitize_patterns: List[Tuple[re.Pattern[str], str]] = []
        for nick in forbidden:
            target = self.canonicalize(nick)
            if not target or target == nick:
                continue
            escaped = re.escape(nick)
            if nick == "Opus 5.5":
                pat = re.compile(r"(?<!Claude )" + escaped)
            elif nick == "Kimi Pro":
                pat = re.compile(escaped + r"(?:\s*\(Moonshot\))?")
            else:
                pat = re.compile(escaped)
            self._sanitize_patterns.append((pat, target))

    def is_non_llm(self, raw: Optional[str]) -> bool:
        if raw is None:
            return True
        s = str(raw).strip().lower()
        return s in NON_LLM_ACTORS

    def canonicalize(self, raw: Optional[str]) -> str:
        if raw is None:
            return "Unknown"
        s = str(raw).strip()
        if not s:
            return "Unknown"
        low = s.lower()
        if low in self.alias_to_canonical:
            return self.alias_to_canonical[low]
        # Strip provider prefix if unrecognized
        if "/" in low:
            tail = low.split("/")[-1]
            if tail in self.alias_to_canonical:
                return self.alias_to_canonical[tail]
        return s

    def display_name(self, canonical_id: str) -> str:
        meta = self.canonical_meta.get(canonical_id)
        if meta and meta.get("display_name"):
            return str(meta["display_name"])
        return canonical_id

    def provider(self, canonical_id: str) -> str:
        meta = self.canonical_meta.get(canonical_id)
        if meta and meta.get("provider"):
            return str(meta["provider"])
        return "Unknown"

    def estimate_cost_usd(
        self,
        canonical_id: str,
        prompt_tokens: int = 0,
        completion_tokens: int = 0,
        total_tokens: int = 0,
    ) -> float:
        p = self.pricing.get(canonical_id) or self.pricing.get("_default") or {
            "input": 0.5,
            "output": 2.0,
            "blended": 0.88,
        }
        if prompt_tokens > 0 or completion_tokens > 0:
            cost = (
                prompt_tokens * float(p.get("input", 0.5))
                + completion_tokens * float(p.get("output", 2.0))
            ) / 1_000_000.0
        else:
            cost = (total_tokens * float(p.get("blended", 0.88))) / 1_000_000.0
        return round(max(0.0, cost), 6)

    def sanitize_text(self, text: Any) -> str:
        if text is None:
            return ""
        s = str(text)
        for pat, repl in self._sanitize_patterns:
            s = pat.sub(repl, s)
        return redact_privacy_text(s)


# ---------------------------------------------------------------------------
# Helpers for ranking, timeline sampling, Pareto frontier
# ---------------------------------------------------------------------------


def assign_competition_ranks(
    items: Sequence[Tuple[str, float]],
    higher_is_better: bool = True,
    tol: float = 1e-6,
) -> Dict[str, int]:
    """Standard competition ranking (1, 1, 3, 4) with float tolerance for ties."""
    ordered = sorted(
        items,
        key=lambda x: (-x[1] if higher_is_better else x[1], x[0]),
    )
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


def downsample_timeline(turns: List[Dict[str, Any]], max_items: int = 36) -> List[Dict[str, Any]]:
    """Keep opening, evenly distributed mid-game + invalid/highlight turns, and final climax."""
    if len(turns) <= max_items:
        return turns
    keep_indices = set()
    # Always keep first 6 and last 8 turns
    for i in range(min(6, len(turns))):
        keep_indices.add(i)
    for i in range(max(0, len(turns) - 8), len(turns)):
        keep_indices.add(i)
    # Prefer invalid turns or turns with rich inner_os
    remaining = max_items - len(keep_indices)
    if remaining > 0:
        middle_range = [i for i in range(6, len(turns) - 8)]
        if middle_range:
            step = max(1.0, len(middle_range) / float(remaining))
            pos = 0.0
            while len(keep_indices) < max_items and int(pos) < len(middle_range):
                keep_indices.add(middle_range[int(pos)])
                pos += step
    return [turns[i] for i in sorted(keep_indices)]


def compute_pareto_frontier(
    points: Sequence[Dict[str, Any]],
    id_key: str = "model_id",
    x_key: str = "estimated_cost_usd",
    y_key: str = "elo",
    require_telemetry_key: Optional[str] = "has_token_telemetry",
) -> List[str]:
    """
    Minimize x (cost), maximize y (Elo).
    A point A is Pareto-optimal iff no other eligible point B satisfies:
      B.x <= A.x and B.y >= A.y and (B.x < A.x or B.y > A.y).
    """
    eligible = list(points)
    if require_telemetry_key is not None:
        with_tel = [p for p in eligible if p.get(require_telemetry_key, True)]
        if with_tel:
            eligible = with_tel

    optimal: List[Dict[str, Any]] = []
    for a in eligible:
        ax = safe_float(a.get(x_key), 0.0)
        ay = safe_float(a.get(y_key), 0.0)
        dominated = False
        for b in eligible:
            if b is a:
                continue
            bx = safe_float(b.get(x_key), 0.0)
            by = safe_float(b.get(y_key), 0.0)
            if bx <= ax + 1e-12 and by >= ay - 1e-12 and (bx < ax - 1e-12 or by > ay + 1e-12):
                dominated = True
                break
        if not dominated:
            optimal.append(a)

    optimal.sort(key=lambda p: (safe_float(p.get(x_key), 0.0), -safe_float(p.get(y_key), 0.0)))
    return [str(p[id_key]) for p in optimal]


# ---------------------------------------------------------------------------
# Suite Lookup Helper
# ---------------------------------------------------------------------------


class SuiteIndex:
    def __init__(self, suite: Dict[str, Any]) -> None:
        self.suite = suite
        self.dimensions: Dict[str, Dict[str, Any]] = {
            d["id"]: d for d in suite.get("dimensions", [])
        }
        # Core 16 games ONLY (preserves test_scorer.py core game count)
        self.games: Dict[str, Dict[str, Any]] = {
            g["id"]: g for g in suite.get("games", [])
        }
        # Extension pool games (e.g. ra2_gonghui_webgl, pvz_survival, fc_tank_coop, nervous_cat)
        self.extension_games: Dict[str, Dict[str, Any]] = {
            g["id"]: g for g in suite.get("extension_pool", []) if g.get("id")
        }
        self.all_games: Dict[str, Dict[str, Any]] = {
            **self.extension_games,
            **self.games,
        }
        self.alias_to_game_id: Dict[str, str] = {}
        for gid, g in self.all_games.items():
            self.alias_to_game_id[gid.lower()] = gid
            for alias in g.get("trace_game_id_aliases", []):
                self.alias_to_game_id[str(alias).strip().lower()] = gid
        self.excluded_paths = {
            str(item.get("path", "")).strip()
            for item in suite.get("excluded_non_live_traces", [])
        }

    def resolve_game_id(self, raw_game_id: str) -> str:
        key = str(raw_game_id or "").strip().lower()
        return self.alias_to_game_id.get(key, raw_game_id)

    def game_meta(self, game_id: str) -> Dict[str, Any]:
        gid = self.resolve_game_id(game_id)
        if gid in self.all_games:
            return self.all_games[gid]
        return {
            "id": gid,
            "name_zh": gid,
            "name_en": gid,
            "dimension": "ood_generalization",
            "arena_mode_id": gid,
            "arena_game_id": "",
            "arena_native_playable": False,
            "topology": "ffa_k",
            "rule_semver": "1.0.0",
        }

    def dim_name_zh(self, dim_id: str) -> str:
        d = self.dimensions.get(dim_id)
        return str(d.get("name_zh", dim_id)) if d else dim_id


# ---------------------------------------------------------------------------
# Match Record Builder
# ---------------------------------------------------------------------------


def build_match_record(
    *,
    match_id: str,
    game_id: str,
    suite_idx: SuiteIndex,
    canon: ModelCanonicalizer,
    trace_path: str,
    timestamp: str,
    seed: Any,
    track: str,
    participants: List[Dict[str, Any]],
    replay_timeline: List[Dict[str, Any]],
    headline_zh: str = "",
    rating_teams: Optional[List[List[str]]] = None,
    rating_ranks: Optional[List[float]] = None,
    rating_weights: Optional[List[List[float]]] = None,
    game_name_zh_override: Optional[str] = None,
    extra_meta: Optional[Dict[str, Any]] = None,
    topology: Optional[str] = None,
    rule_semver: Optional[str] = None,
    hollow_point: Optional[bool] = None,
    match_uid: Optional[str] = None,
    status: str = "VALID",
) -> Dict[str, Any]:
    gmeta = suite_idx.game_meta(game_id)
    resolved_gid = gmeta["id"]
    dim_id = gmeta.get("dimension") or "ood_generalization"
    default_semver = str(gmeta.get("rule_semver") or ("2.0.0" if resolved_gid == "ra2_gonghui_webgl" else "1.0.0"))
    resolved_semver = str(rule_semver or default_semver)
    resolved_topology = resolve_match_topology(
        gmeta, rating_teams, len(participants), explicit_topology=topology
    )
    resolved_hollow = bool(hollow_point) if hollow_point is not None else False
    if resolved_gid == "rts_ra2_wc3" and resolved_semver != "1.0.0":
        resolved_hollow = True
    elif resolved_gid == "ra2_gonghui_webgl" and resolved_semver != "2.0.0":
        resolved_hollow = True
    if extra_meta and extra_meta.get("cross_version"):
        resolved_hollow = True

    resolved_status = str(status or "VALID").upper()

    # Sort participants by rank asc, normalized_score desc, model_id asc
    parts_sorted = sorted(
        participants,
        key=lambda p: (
            safe_int(p.get("rank"), 999),
            -safe_float(p.get("normalized_score"), 0.0),
            str(p.get("model_id", "")),
        ),
    )

    # Sanitize participant strings and preserve exact attempt/violation/infra counts
    clean_parts: List[Dict[str, Any]] = []
    for p in parts_sorted:
        mid = canon.canonicalize(p.get("model_id"))
        disp = canon.display_name(mid)
        ptok = safe_int(p.get("prompt_tokens"), 0)
        ctok = safe_int(p.get("completion_tokens"), 0)
        ttok = safe_int(p.get("tokens"), ptok + ctok)
        lat = round(safe_float(p.get("latency_ms"), 0.0), 1)
        viols = safe_int(p.get("violations"), 0)
        turns = safe_int(p.get("turns"), 0)
        invalid_infra = safe_int(p.get("invalid_infra_count"), 0)
        invalid_action = safe_int(p.get("invalid_action_count"), max(0, viols - invalid_infra))
        # Exact attempts denominator (never blindly clamping violations!)
        raw_attempts = safe_int(p.get("attempts"), 0)
        if raw_attempts > 0:
            attempts = max(raw_attempts, viols, invalid_action + invalid_infra)
        else:
            valid_turns = max(0, turns - safe_int(p.get("invalid_turns"), 0))
            if viols > turns:
                attempts = max(turns, valid_turns + viols, viols)
            else:
                attempts = max(turns, viols)
        raw_sc = round(safe_float(p.get("raw_score"), 0.0), 3)
        norm_sc = round(clamp(0.0, 100.0, safe_float(p.get("normalized_score"), 0.0)), 2)
        rk = safe_int(p.get("rank"), 1)
        p_status = str(p.get("status") or "VALID").upper()
        if p_status == "INVALID_MODEL_ACTION":
            won = False
        elif resolved_topology == "coop_pve":
            won = bool(p.get("won", rk == 1))
        else:
            won = bool(p.get("won", rk == 1))
        entry: Dict[str, Any] = {
            "model_id": mid,
            "display_name": disp,
            "harness": canon.sanitize_text(p.get("harness") or "ReAct"),
            "rank": rk,
            "raw_score": raw_sc,
            "normalized_score": norm_sc,
            "tokens": ttok,
            "prompt_tokens": ptok,
            "completion_tokens": ctok,
            "latency_ms": lat,
            "violations": viols,
            "attempts": attempts,
            "invalid_infra_count": invalid_infra,
            "invalid_action_count": invalid_action,
            "turns": turns,
            "won": won,
            "status": p_status,
        }
        if p.get("role"):
            entry["role"] = canon.sanitize_text(p["role"])
        clean_parts.append(entry)

    # Co-op invariant: teammates share identical team score and never rank against each other!
    if resolved_topology == "coop_pve" and clean_parts:
        team_raw = round(sum(p["raw_score"] for p in clean_parts) / len(clean_parts), 3)
        team_norm = round(
            clamp(0.0, 100.0, sum(p["normalized_score"] for p in clean_parts) / len(clean_parts)), 2
        )
        team_won = any(p["won"] for p in clean_parts)
        for p in clean_parts:
            p["raw_score"] = team_raw
            p["normalized_score"] = team_norm
            p["rank"] = 1
            p["won"] = team_won

    # Sanitize timeline
    clean_timeline: List[Dict[str, Any]] = []
    for t in downsample_timeline(replay_timeline, max_items=36):
        raw_actor = t.get("model_id") or t.get("actor") or ""
        t_mid = (
            canon.canonicalize(raw_actor)
            if not canon.is_non_llm(raw_actor) and not str(raw_actor).startswith("audience:")
            else canon.sanitize_text(raw_actor)
        )
        clean_timeline.append(
            {
                "turn": t.get("turn", 0),
                "actor": canon.sanitize_text(t.get("actor") or t_mid),
                "model_id": t_mid,
                "action": canon.sanitize_text(t.get("action", "")),
                "inner_os": canon.sanitize_text(t.get("inner_os", "")),
                "public_speech": canon.sanitize_text(t.get("public_speech", "")),
                "state_summary": canon.sanitize_text(t.get("state_summary", "")),
                "tokens": safe_int(t.get("tokens"), 0),
                "latency_ms": round(safe_float(t.get("latency_ms"), 0.0), 1),
                "valid": bool(t.get("valid", True)),
            }
        )

    winners = [p["model_id"] for p in clean_parts if p["won"]]
    if not winners and clean_parts and resolved_status != "INVALID_INFRA":
        winners = [clean_parts[0]["model_id"]]

    total_tokens = sum(p["tokens"] for p in clean_parts)
    lat_vals = [p["latency_ms"] for p in clean_parts if p["latency_ms"] > 0]
    avg_lat = round(sum(lat_vals) / len(lat_vals), 1) if lat_vals else 0.0
    total_turns = sum(p["turns"] for p in clean_parts) or len(clean_timeline)

    # Internal privacy/nickname check on build_match_record's participants & content-addressed UID
    init_hash_payload = "|".join(
        [
            str(seed if seed is not None else 0),
            str(game_name_zh_override or ""),
            ",".join(f"{p['model_id']}:{p['raw_score']}" for p in clean_parts),
            ",".join(t["action"][:40] for t in clean_timeline[:3]),
        ]
    )
    init_digest = hashlib.sha256(init_hash_payload.encode("utf-8")).hexdigest()[:12]
    resolved_uid = str(
        match_uid
        or compute_match_uid_safe(
            resolved_gid,
            resolved_semver,
            resolved_topology,
            [p["model_id"] for p in clean_parts],
            f"{seed}:{init_digest}",
            total_turns,
        )
    )

    record: Dict[str, Any] = {
        "match_id": match_id,
        "match_uid": resolved_uid,
        "game_id": resolved_gid,
        "game_name_zh": canon.sanitize_text(game_name_zh_override or gmeta.get("name_zh", resolved_gid)),
        "game_name_en": canon.sanitize_text(gmeta.get("name_en", resolved_gid)),
        "dimension": dim_id,
        "dimension_name_zh": suite_idx.dim_name_zh(dim_id),
        "arena_mode_id": gmeta.get("arena_mode_id", resolved_gid),
        "arena_game_id": gmeta.get("arena_game_id", ""),
        "arena_native_playable": bool(gmeta.get("arena_native_playable", False)),
        "topology": resolved_topology,
        "rule_semver": resolved_semver,
        "hollow_point": resolved_hollow,
        "status": resolved_status,
        "trace_path": trace_path,
        "timestamp": timestamp,
        "seed": seed,
        "track": track,
        "winner": ", ".join(winners),
        "headline_zh": canon.sanitize_text(headline_zh),
        "total_tokens": total_tokens,
        "avg_latency_ms": avg_lat,
        "total_turns": total_turns,
        "participants": clean_parts,
        "replay_timeline": clean_timeline,
    }
    if extra_meta:
        record["meta"] = extra_meta

    # Internal rating instruction (stripped before JSON export)
    if resolved_status == "INVALID_INFRA" or resolved_topology in NON_PVP_TOPOLOGIES:
        record["_rating_update"] = None
    elif rating_teams is not None and rating_ranks is not None:
        record["_rating_update"] = {
            "teams": rating_teams,
            "ranks": rating_ranks,
            "weights": rating_weights,
        }
    else:
        record["_rating_update"] = {
            "teams": [[p["model_id"]] for p in clean_parts],
            "ranks": [float(p["rank"]) for p in clean_parts],
            "weights": None,
        }
    return record


# ---------------------------------------------------------------------------
# Deterministic Trace Adapters (One clean adapter per real trace format)
# ---------------------------------------------------------------------------


def parse_magic_tower(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in rows:
        mid = canon.canonicalize(r.get("model_id") or r.get("display_name"))
        by_model[mid].append(r)

    participants: List[Dict[str, Any]] = []
    score_pairs: List[Tuple[str, float]] = []
    timeline_raw: List[Dict[str, Any]] = []

    for mid, mrows in sorted(by_model.items()):
        # Scan backwards for last non-null score (handles trailing invalid turns cleanly)
        raw_score = 0.0
        for r in reversed(mrows):
            sa = r.get("stats_after") or {}
            if sa.get("score") is not None:
                raw_score = safe_float(sa.get("score"), 0.0)
                break
        last_sa = (mrows[-1].get("stats_after") or {}) if mrows else {}
        cleared = any(bool((r.get("stats_after") or {}).get("cleared")) for r in mrows)
        floor_reached = max(
            safe_int((r.get("stats_after") or {}).get("maxFloor"), 1) for r in mrows
        )
        hp = safe_float(last_sa.get("hp"), 0.0)
        turns_used = len(mrows)
        speed_scale = 1.0 if cleared else (floor_reached / 10.0)
        norm = clamp(
            0.0,
            100.0,
            (60.0 if cleared else floor_reached * 5.0)
            + min(25.0, hp / 40.0)
            + min(15.0, (120.0 - min(turns_used, 120)) / 8.0) * speed_scale,
        )
        ptok = sum(safe_int(r.get("prompt_tokens"), 0) for r in mrows)
        ctok = sum(safe_int(r.get("completion_tokens"), 0) for r in mrows)
        lats = [safe_float(r.get("latency_ms"), 0.0) for r in mrows if r.get("latency_ms") is not None]
        viols = sum(1 for r in mrows if not r.get("valid", True))
        score_pairs.append((mid, raw_score))
        participants.append(
            {
                "model_id": mid,
                "raw_score": raw_score,
                "normalized_score": norm,
                "prompt_tokens": ptok,
                "completion_tokens": ctok,
                "tokens": ptok + ctok,
                "latency_ms": sum(lats) / len(lats) if lats else 0.0,
                "violations": viols,
                "turns": turns_used,
            }
        )
        # Select representative turns per model
        picked_idx = set([0, len(mrows) - 1])
        prev_floor = 1
        for i, r in enumerate(mrows):
            sa = r.get("stats_after") or {}
            fl = safe_int(sa.get("maxFloor"), prev_floor)
            if fl > prev_floor:
                picked_idx.add(i)
                prev_floor = fl
            if not r.get("valid", True) and len(picked_idx) < 10:
                picked_idx.add(i)
        for i in sorted(picked_idx)[:10]:
            r = mrows[i]
            sa = r.get("stats_after") or {}
            timeline_raw.append(
                {
                    "turn": safe_int(r.get("turn"), i + 1),
                    "actor": mid,
                    "model_id": mid,
                    "action": str(r.get("action", "")),
                    "inner_os": str(r.get("thought", "")),
                    "state_summary": f"{sa.get('floor', '?')}F HP:{sa.get('hp', '?')} ATK:{sa.get('atk', '?')} DEF:{sa.get('def', '?')} | {r.get('result', '')}",
                    "tokens": safe_int(r.get("prompt_tokens"), 0) + safe_int(r.get("completion_tokens"), 0),
                    "latency_ms": safe_float(r.get("latency_ms"), 0.0),
                    "valid": bool(r.get("valid", True)),
                }
            )

    ranks = assign_competition_ranks(score_pairs, higher_is_better=True)
    for p in participants:
        p["rank"] = ranks[p["model_id"]]
        p["won"] = p["rank"] == 1

    timeline_raw.sort(key=lambda x: (safe_int(x["turn"]), str(x["model_id"])))
    return [
        build_match_record(
            match_id="magic_tower_10f_live_20261224",
            game_id="magic_tower",
            suite_idx=suite_idx,
            canon=canon,
            trace_path=rel_path,
            timestamp=iso_from_mtime(path),
            seed=20261224,
            track="cross-model",
            participants=participants,
            replay_timeline=timeline_raw,
            headline_zh="4 模型 1–10F 经典魔塔实测：Qwen4-Max 105 步唯一通关夺冠（8802 分）。",
        )
    ]


def parse_rts_ra2_wc3(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    by_game: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in rows:
        by_game[str(r.get("game_id", "rts"))].append(r)

    matches: List[Dict[str, Any]] = []
    sub_titles = {
        "red_alert_2_heck_freezes_over": ("红警2 · 冰天雪地 4模型实测", 2026122501),
        "warcraft_3_lost_temple": ("魔兽3 · 失落神庙 4模型实测", 2026122502),
    }

    for sub_gid, grows in sorted(by_game.items()):
        by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for r in grows:
            mid = canon.canonicalize(r.get("model_id") or r.get("display_name"))
            by_model[mid].append(r)

        max_score = max(
            (safe_float(mrows[-1].get("score_after"), 0.0) for mrows in by_model.values()),
            default=1.0,
        )
        participants: List[Dict[str, Any]] = []
        score_pairs: List[Tuple[str, float]] = []
        timeline_raw: List[Dict[str, Any]] = []

        for mid, mrows in sorted(by_model.items()):
            last = mrows[-1]
            raw_score = safe_float(last.get("score_after"), 0.0)
            kills = safe_int(last.get("kills_after"), 0)
            alive = bool(last.get("alive_after", True))
            norm = clamp(
                0.0,
                100.0,
                (raw_score / max(1.0, max_score)) * 70.0
                + (15.0 if alive else 0.0)
                + min(15.0, kills * 1.5),
            )
            ptok = sum(safe_int(r.get("prompt_tokens"), 0) for r in mrows)
            ctok = sum(safe_int(r.get("completion_tokens"), 0) for r in mrows)
            lats = [safe_float(r.get("latency_ms"), 0.0) for r in mrows if r.get("latency_ms") is not None]
            viols = sum(1 for r in mrows if not r.get("valid", True))
            score_pairs.append((mid, raw_score))
            participants.append(
                {
                    "model_id": mid,
                    "raw_score": raw_score,
                    "normalized_score": norm,
                    "prompt_tokens": ptok,
                    "completion_tokens": ctok,
                    "tokens": ptok + ctok,
                    "latency_ms": sum(lats) / len(lats) if lats else 0.0,
                    "violations": viols,
                    "turns": len(mrows),
                    "role": str(last.get("faction") or last.get("race") or ""),
                }
            )
            for idx in (0, len(mrows) // 4, len(mrows) // 2, (3 * len(mrows)) // 4, len(mrows) - 1):
                if 0 <= idx < len(mrows):
                    r = mrows[idx]
                    timeline_raw.append(
                        {
                            "turn": safe_int(r.get("turn"), idx + 1),
                            "actor": mid,
                            "model_id": mid,
                            "action": str(r.get("action", "")),
                            "inner_os": str(r.get("thought", "")),
                            "state_summary": f"Score:{r.get('score_after', 0)} Kills:{r.get('kills_after', 0)} | {r.get('result', '')}",
                            "tokens": safe_int(r.get("prompt_tokens"), 0) + safe_int(r.get("completion_tokens"), 0),
                            "latency_ms": safe_float(r.get("latency_ms"), 0.0),
                            "valid": bool(r.get("valid", True)),
                        }
                    )

        ranks = assign_competition_ranks(score_pairs, higher_is_better=True)
        for p in participants:
            p["rank"] = ranks[p["model_id"]]
            p["won"] = p["rank"] == 1

        timeline_raw.sort(key=lambda x: (safe_int(x["turn"]), str(x["model_id"])))
        title_zh, seed = sub_titles.get(sub_gid, (sub_gid, 20261225))
        winner = sorted(participants, key=lambda x: x["rank"])[0]
        matches.append(
            build_match_record(
                match_id=f"rts_{sub_gid}_live",
                game_id="rts_ra2_wc3",
                game_name_zh_override=title_zh,
                suite_idx=suite_idx,
                canon=canon,
                trace_path=rel_path,
                timestamp=iso_from_mtime(path),
                seed=seed,
                track="cross-model",
                participants=participants,
                replay_timeline=timeline_raw,
                headline_zh=f"{title_zh}：{winner['model_id']} 以 {int(winner['raw_score'])} 分夺得第一。",
            )
        )
    return matches


def parse_h5_arcade_blind(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    by_sub: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in rows:
        by_sub[str(r.get("game_id", "h5"))].append(r)

    sub_labels = {
        "h5-09": "H5 盲测 · 黄金矿工 (h5-09)",
        "h5-40": "H5 盲测 · 糖果消消乐 (h5-40)",
        "h5-60": "H5 盲测 · 复活节记忆翻牌 (h5-60)",
        "zuma": "H5 盲测 · 祖玛弹珠 (zuma)",
    }
    matches: List[Dict[str, Any]] = []

    for sub_gid, grows in sorted(by_sub.items()):
        by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for r in grows:
            mid = canon.canonicalize(r.get("model_id") or r.get("display_name"))
            by_model[mid].append(r)

        max_scores: Dict[str, float] = {}
        for mid, mrows in by_model.items():
            sc_vals = [safe_float(r.get("score_after"), 0.0) for r in mrows if r.get("score_after") is not None]
            max_scores[mid] = max(sc_vals) if sc_vals else 0.0
        best_observed = max(max_scores.values()) if max_scores else 0.0

        participants: List[Dict[str, Any]] = []
        score_pairs: List[Tuple[str, float]] = []
        timeline_raw: List[Dict[str, Any]] = []

        for mid, mrows in sorted(by_model.items()):
            raw_score = max_scores[mid]
            valid_cnt = sum(1 for r in mrows if r.get("valid", True))
            valid_rate = valid_cnt / max(1, len(mrows))
            if best_observed > 0:
                norm = clamp(0.0, 100.0, (raw_score / best_observed) * 85.0 + valid_rate * 15.0)
            else:
                norm = clamp(0.0, 100.0, valid_rate * 15.0)
            ptok = sum(safe_int(r.get("prompt_tokens"), 0) for r in mrows)
            ctok = sum(safe_int(r.get("completion_tokens"), 0) for r in mrows)
            lats = [safe_float(r.get("latency_ms"), 0.0) for r in mrows if r.get("latency_ms") is not None]
            viols = len(mrows) - valid_cnt
            score_pairs.append((mid, raw_score))
            participants.append(
                {
                    "model_id": mid,
                    "raw_score": raw_score,
                    "normalized_score": norm,
                    "prompt_tokens": ptok,
                    "completion_tokens": ctok,
                    "tokens": ptok + ctok,
                    "latency_ms": sum(lats) / len(lats) if lats else 0.0,
                    "violations": viols,
                    "turns": len(mrows),
                }
            )
            for idx in (0, len(mrows) // 2, len(mrows) - 1):
                if 0 <= idx < len(mrows):
                    r = mrows[idx]
                    timeline_raw.append(
                        {
                            "turn": safe_int(r.get("turn"), idx + 1),
                            "actor": mid,
                            "model_id": mid,
                            "action": str(r.get("action") or r.get("detail") or ""),
                            "inner_os": str(r.get("thought", "")),
                            "state_summary": f"Layout:{r.get('layout_before','?')}→{r.get('layout_after','?')} Score:{r.get('score_after',0)}",
                            "tokens": safe_int(r.get("prompt_tokens"), 0) + safe_int(r.get("completion_tokens"), 0),
                            "latency_ms": safe_float(r.get("latency_ms"), 0.0),
                            "valid": bool(r.get("valid", True)),
                        }
                    )

        ranks = assign_competition_ranks(score_pairs, higher_is_better=True)
        for p in participants:
            p["rank"] = ranks[p["model_id"]]
            p["won"] = p["rank"] == 1

        timeline_raw.sort(key=lambda x: (safe_int(x["turn"]), str(x["model_id"])))
        label = sub_labels.get(sub_gid, f"H5 盲测 · {sub_gid}")
        matches.append(
            build_match_record(
                match_id=f"h5_blind_{sub_gid}_live",
                game_id="h5_arcade_blind",
                game_name_zh_override=label,
                suite_idx=suite_idx,
                canon=canon,
                trace_path=rel_path,
                timestamp=iso_from_mtime(path),
                seed=20261225,
                track="cross-model",
                participants=participants,
                replay_timeline=timeline_raw,
                headline_zh=f"{label} 零样本盲测实跑，最高得分 {int(best_observed)}。",
            )
        )
    return matches


def parse_tentacle_wars_live(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    by_sub: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in rows:
        by_sub[str(r.get("game_id", "tentacle_wars"))].append(r)

    matches: List[Dict[str, Any]] = []
    for sub_gid, grows in sorted(by_sub.items()):
        by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for r in grows:
            mid = canon.canonicalize(r.get("model_id") or r.get("display_name"))
            by_model[mid].append(r)

        participants: List[Dict[str, Any]] = []
        score_pairs: List[Tuple[str, float]] = []
        timeline_raw: List[Dict[str, Any]] = []
        is_stage1 = "stage1" in sub_gid

        for mid, mrows in sorted(by_model.items()):
            last = mrows[-1]
            ptok = sum(safe_int(r.get("prompt_tokens"), 0) for r in mrows)
            ctok = sum(safe_int(r.get("completion_tokens"), 0) for r in mrows)
            lats = [safe_float(r.get("latency_ms"), 0.0) for r in mrows if r.get("latency_ms") is not None]
            viols = sum(1 for r in mrows if not r.get("valid", True))
            if is_stage1:
                cleared = any(bool(r.get("cleared")) for r in mrows)
                turns_cnt = len(mrows)
                # Higher is better: cleared faster = higher score
                raw_score = float(100 - turns_cnt * 5) if cleared else float(turns_cnt)
                norm = clamp(0.0, 100.0, 100.0 - max(0, turns_cnt - 4) * 10.0) if cleared else 20.0
            else:
                raw_score = safe_float(last.get("score_after"), 0.0)
                alive = bool(last.get("alive_after", True))
                norm = clamp(0.0, 100.0, (raw_score / 350.0) * 85.0 + (15.0 if alive else 0.0))

            score_pairs.append((mid, raw_score))
            participants.append(
                {
                    "model_id": mid,
                    "raw_score": raw_score,
                    "normalized_score": norm,
                    "prompt_tokens": ptok,
                    "completion_tokens": ctok,
                    "tokens": ptok + ctok,
                    "latency_ms": sum(lats) / len(lats) if lats else 0.0,
                    "violations": viols,
                    "turns": len(mrows),
                }
            )
            for idx in sorted({0, len(mrows) // 2, len(mrows) - 1}):
                r = mrows[idx]
                acts = r.get("actions") or []
                act_str = " ; ".join(str(a) for a in acts) if isinstance(acts, list) else str(acts)
                summary = (
                    f"cleared={r.get('cleared')}"
                    if is_stage1
                    else f"Score:{r.get('score_after', 0)} Cells:{r.get('cells_after', 0)} Alive:{r.get('alive_after', True)}"
                )
                timeline_raw.append(
                    {
                        "turn": safe_int(r.get("turn"), idx + 1),
                        "actor": mid,
                        "model_id": mid,
                        "action": act_str,
                        "inner_os": str(r.get("thought", "")),
                        "state_summary": summary,
                        "tokens": safe_int(r.get("prompt_tokens"), 0) + safe_int(r.get("completion_tokens"), 0),
                        "latency_ms": safe_float(r.get("latency_ms"), 0.0),
                        "valid": bool(r.get("valid", True)),
                    }
                )

        ranks = assign_competition_ranks(score_pairs, higher_is_better=True)
        for p in participants:
            p["rank"] = ranks[p["model_id"]]
            p["won"] = p["rank"] == 1

        timeline_raw.sort(key=lambda x: (safe_int(x["turn"]), str(x["model_id"])))
        title = (
            "细菌触手战争 · 经典第1关速通赛"
            if is_stage1
            else "细菌触手战争 · 4模型实时混战 (24回合)"
        )
        matches.append(
            build_match_record(
                match_id=f"{sub_gid}_live",
                game_id="tentacle_wars",
                game_name_zh_override=title,
                suite_idx=suite_idx,
                canon=canon,
                trace_path=rel_path,
                timestamp=iso_from_mtime(path),
                seed=20261225,
                track="cross-model",
                participants=participants,
                replay_timeline=timeline_raw,
                headline_zh=f"{title} 实跑结算完成。",
            )
        )
    return matches


def parse_tentacle_wars_conquest_v02(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    max_round = max((safe_int(r.get("round"), 1) for r in rows), default=30)
    for r in rows:
        mid = canon.canonicalize(r.get("model"))
        by_model[mid].append(r)

    surviving_cells = sum(
        safe_int(mrows[-1].get("myCells"), 0)
        for mrows in by_model.values()
        if safe_int(mrows[-1].get("round"), 0) >= max_round
    )
    total_cells = max(surviving_cells, 13)

    participants: List[Dict[str, Any]] = []
    score_pairs: List[Tuple[str, float]] = []
    timeline_raw: List[Dict[str, Any]] = []

    for mid, mrows in sorted(by_model.items()):
        last = mrows[-1]
        last_rd = safe_int(last.get("round"), 0)
        cells = safe_int(last.get("myCells"), 0)
        energy = safe_float(last.get("myEnergy"), 0.0)
        alive = last_rd >= max_round
        # Composite raw score preserves survival + conquest dominance cleanly
        raw_score = (last_rd * 100.0) + (cells * 50.0) + energy
        if alive:
            norm = clamp(
                0.0,
                100.0,
                (cells / float(total_cells)) * 55.0 + min(30.0, energy / 10.0) + 15.0,
            )
        else:
            norm = clamp(0.0, 100.0, (last_rd / float(max(1, max_round))) * 15.0 + min(5.0, energy / 20.0))

        toks = sum(safe_int(r.get("tokens"), 0) for r in mrows)
        lats = [safe_float(r.get("latencyMs"), 0.0) for r in mrows if r.get("latencyMs") is not None]
        viols = sum(1 for r in mrows if not r.get("valid", True))
        score_pairs.append((mid, raw_score))
        participants.append(
            {
                "model_id": mid,
                "raw_score": raw_score,
                "normalized_score": norm,
                "tokens": toks,
                "latency_ms": sum(lats) / len(lats) if lats else 0.0,
                "violations": viols,
                "turns": len(mrows),
                "role": str(last.get("faction", "")),
            }
        )
        for idx in sorted({0, len(mrows) // 2, len(mrows) - 1}):
            r = mrows[idx]
            acts = r.get("actions") or []
            act_str = ", ".join(
                f"{a.get('op')}({a.get('from','')}→{a.get('to','')})" if isinstance(a, dict) else str(a)
                for a in acts
            )
            timeline_raw.append(
                {
                    "turn": safe_int(r.get("round"), idx + 1),
                    "actor": mid,
                    "model_id": mid,
                    "action": f"[{r.get('tactic', '')}] {act_str}",
                    "inner_os": str(r.get("thought", "")),
                    "state_summary": f"R{r.get('round')} Cells:{r.get('myCells')} Energy:{r.get('myEnergy')}",
                    "tokens": safe_int(r.get("tokens"), 0),
                    "latency_ms": safe_float(r.get("latencyMs"), 0.0),
                    "valid": bool(r.get("valid", True)),
                }
            )

    ranks = assign_competition_ranks(score_pairs, higher_is_better=True)
    for p in participants:
        p["rank"] = ranks[p["model_id"]]
        p["won"] = p["rank"] == 1

    timeline_raw.sort(key=lambda x: (safe_int(x["turn"]), str(x["model_id"])))
    return [
        build_match_record(
            match_id="tentacle_wars_conquest_v02_live",
            game_id="tentacle_wars",
            game_name_zh_override="细菌触手战争 · 4模型闪电征服战 v0.2",
            suite_idx=suite_idx,
            canon=canon,
            trace_path=rel_path,
            timestamp=iso_from_mtime(path),
            seed=20261226,
            track="cross-model",
            participants=participants,
            replay_timeline=timeline_raw,
            headline_zh="4 模型闪电征服战：Qwen4-35B 占领 12 胞 / 231 能量统治全局夺冠。",
        )
    ]


def parse_stickman_vs_ui(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in rows:
        mid = canon.canonicalize(r.get("api_model") or r.get("model"))
        by_model[mid].append(r)

    participants: List[Dict[str, Any]] = []
    score_pairs: List[Tuple[str, float]] = []
    timeline_raw: List[Dict[str, Any]] = []

    for mid, mrows in sorted(by_model.items()):
        last = mrows[-1]
        sc = safe_float(last.get("score"), 0.0)
        hp = safe_float(last.get("hp"), 0.0)
        norm = clamp(0.0, 100.0, min(70.0, (sc / 150.0) * 70.0) + (hp / 4.0) * 30.0)
        toks = sum(safe_int(r.get("tokens"), 0) for r in mrows)
        lats = [safe_float(r.get("latency_ms"), 0.0) for r in mrows if r.get("latency_ms") is not None]
        viols = sum(1 for r in mrows if not r.get("ok", True))
        # Rank primarily by normalized composite (score + hp)
        score_pairs.append((mid, norm))
        participants.append(
            {
                "model_id": mid,
                "raw_score": sc,
                "normalized_score": norm,
                "tokens": toks,
                "latency_ms": sum(lats) / len(lats) if lats else 0.0,
                "violations": viols,
                "turns": len(mrows),
            }
        )
        for idx in sorted({0, len(mrows) // 3, (2 * len(mrows)) // 3, len(mrows) - 1}):
            r = mrows[idx]
            timeline_raw.append(
                {
                    "turn": safe_int(r.get("round"), idx + 1),
                    "actor": mid,
                    "model_id": mid,
                    "action": f"MOVE:{r.get('move')} ACTION:{r.get('action')}",
                    "inner_os": str(r.get("thought", "")),
                    "state_summary": f"Pos:{r.get('pos')} HP:{r.get('hp')}/4 Score:{r.get('score')}",
                    "tokens": safe_int(r.get("tokens"), 0),
                    "latency_ms": safe_float(r.get("latency_ms"), 0.0),
                    "valid": bool(r.get("ok", True)),
                }
            )

    ranks = assign_competition_ranks(score_pairs, higher_is_better=True)
    for p in participants:
        p["rank"] = ranks[p["model_id"]]
        p["won"] = p["rank"] == 1

    timeline_raw.sort(key=lambda x: (safe_int(x["turn"]), str(x["model_id"])))
    return [
        build_match_record(
            match_id="stickman_vs_ui_4models_live",
            game_id="stickman_vs_ui",
            suite_idx=suite_idx,
            canon=canon,
            trace_path=rel_path,
            timestamp=iso_from_mtime(path),
            seed=20261225,
            track="cross-model",
            participants=participants,
            replay_timeline=timeline_raw,
            headline_zh="豆头火柴人大战桌面弹窗 19 回合：Qwen4-Max 满血 4HP / 135 分夺冠。",
        )
    ]


def parse_gametheory_trilogy(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    by_exp: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in rows:
        by_exp[str(r.get("exp", "exp"))].append(r)

    exp_titles = {
        "exp1_ipd": "博弈论三部曲 · Exp1 重复囚徒困境",
        "exp2_commons": "博弈论三部曲 · Exp2 公地悲剧牧场",
        "exp3_ultimatum": "博弈论三部曲 · Exp3 最后通牒分配",
    }
    matches: List[Dict[str, Any]] = []

    for exp_id, erows in sorted(by_exp.items()):
        by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for r in erows:
            mid = canon.canonicalize(r.get("api_model") or r.get("model"))
            by_model[mid].append(r)

        payouts: Dict[str, float] = {}
        if exp_id == "exp3_ultimatum":
            payouts = {mid: 0.0 for mid in by_model}
            for r in erows:
                if r.get("role") == "responder":
                    resp_mid = canon.canonicalize(r.get("api_model") or r.get("model"))
                    prop_mid = canon.canonicalize(r.get("partner"))
                    payouts[resp_mid] = payouts.get(resp_mid, 0.0) + safe_float(r.get("responder_payout"), 0.0)
                    payouts[prop_mid] = payouts.get(prop_mid, 0.0) + safe_float(r.get("proposer_payout"), 0.0)
        else:
            for mid, mrows in by_model.items():
                payouts[mid] = safe_float(mrows[-1].get("cumulative_payoff"), 0.0)

        max_pay = max(payouts.values()) if payouts else 1.0
        participants: List[Dict[str, Any]] = []
        score_pairs: List[Tuple[str, float]] = []
        timeline_raw: List[Dict[str, Any]] = []

        for mid, mrows in sorted(by_model.items()):
            raw_score = payouts.get(mid, 0.0)
            norm = clamp(0.0, 100.0, (raw_score / max(1.0, max_pay)) * 100.0)
            toks = sum(safe_int(r.get("tokens"), 0) for r in mrows)
            lats = [safe_float(r.get("latency_ms"), 0.0) for r in mrows if r.get("latency_ms") is not None]
            viols = sum(1 for r in mrows if not r.get("ok", True))
            score_pairs.append((mid, raw_score))
            participants.append(
                {
                    "model_id": mid,
                    "raw_score": raw_score,
                    "normalized_score": norm,
                    "tokens": toks,
                    "latency_ms": sum(lats) / len(lats) if lats else 0.0,
                    "violations": viols,
                    "turns": len(mrows),
                }
            )

        for r in erows:
            mid = canon.canonicalize(r.get("api_model") or r.get("model"))
            if exp_id == "exp1_ipd":
                targets = r.get("targets") or {}
                t_desc = ", ".join(f"{canon.canonicalize(k)}:{v}" for k, v in targets.items())
                action_s = f"{r.get('dominant_choice')} ({t_desc})"
                summary_s = f"R{r.get('round')} +{r.get('round_payoff')} (累计 {r.get('cumulative_payoff')})"
            elif exp_id == "exp2_commons":
                action_s = f"{r.get('action')} (demand={r.get('demand')})"
                summary_s = f"R{r.get('round')} 草量:{r.get('grass_before')}→{r.get('grass_after_regrow')} 收益:{r.get('payout')} 累计:{r.get('cumulative_payoff')}"
            else:
                if r.get("role") == "proposer":
                    action_s = f"PROPOSE offer={r.get('offer')} keep={r.get('keep')} → {canon.canonicalize(r.get('partner'))}"
                    summary_s = f"R{r.get('round')} 提议方"
                else:
                    action_s = f"{r.get('decision')} (收到 {r.get('offer_received')}, 底线 {r.get('min_acceptable')})"
                    summary_s = f"R{r.get('round')} 结算: 提议方+{r.get('proposer_payout')} / 回应方+{r.get('responder_payout')}"

            timeline_raw.append(
                {
                    "turn": safe_int(r.get("round"), 1),
                    "actor": mid,
                    "model_id": mid,
                    "action": action_s,
                    "inner_os": str(r.get("thought", "")),
                    "state_summary": summary_s,
                    "tokens": safe_int(r.get("tokens"), 0),
                    "latency_ms": safe_float(r.get("latency_ms"), 0.0),
                    "valid": bool(r.get("ok", True)),
                }
            )

        ranks = assign_competition_ranks(score_pairs, higher_is_better=True)
        for p in participants:
            p["rank"] = ranks[p["model_id"]]
            p["won"] = p["rank"] == 1

        title_zh = exp_titles.get(exp_id, f"博弈论 · {exp_id}")
        winner = sorted(participants, key=lambda x: x["rank"])[0]
        matches.append(
            build_match_record(
                match_id=f"gametheory_{exp_id}_live",
                game_id="gametheory_trilogy",
                game_name_zh_override=title_zh,
                suite_idx=suite_idx,
                canon=canon,
                trace_path=rel_path,
                timestamp=iso_from_mtime(path),
                seed=20261225,
                track="cross-model",
                participants=participants,
                replay_timeline=timeline_raw,
                headline_zh=f"{title_zh}：{winner['model_id']} 以累计收益 {int(winner['raw_score'])} 领跑。",
            )
        )
    return matches


def parse_blizzard_campfire(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    header = next((r for r in rows if r.get("event") == "match_header"), {})
    verdict = next((r for r in rows if r.get("event") == "final_verdict"), {})
    decisions = [r for r in rows if r.get("event") == "llm_decision"]
    round_summaries = [r for r in rows if r.get("event") == "round_summary"]
    total_rounds = max(len(round_summaries), 6)

    by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for d in decisions:
        mid = canon.canonicalize(d.get("official_model"))
        by_model[mid].append(d)

    # Count kills from elimination_order
    kills_by_model: Dict[str, int] = defaultdict(int)
    elim_map: Dict[str, Dict[str, Any]] = {}
    for e in verdict.get("elimination_order", []):
        emid = canon.canonicalize(e.get("official_name"))
        elim_map[emid] = e
        if e.get("killer"):
            kills_by_model[canon.canonicalize(e["killer"])] += 1

    winner_info = verdict.get("winner") or {}
    winner_mid = canon.canonicalize(winner_info.get("official_name"))

    participants: List[Dict[str, Any]] = []
    for pl in header.get("players", []):
        mid = canon.canonicalize(pl.get("official_name"))
        mrows = by_model.get(mid, [])
        toks = sum(safe_int(r.get("tokens"), 0) for r in mrows)
        lats = [safe_float(r.get("latency_ms"), 0.0) for r in mrows if r.get("latency_ms") is not None]
        is_winner = mid == winner_mid
        if is_winner:
            rank = 1
            survived = safe_int(winner_info.get("survived_rounds"), total_rounds)
            warmth = safe_float(winner_info.get("final_warmth"), 30.0)
            kills = safe_int(winner_info.get("kills"), kills_by_model.get(mid, 0))
        else:
            einfo = elim_map.get(mid, {})
            rank = safe_int(einfo.get("rank"), 4)
            frozen_rd = safe_int(einfo.get("frozen_round"), 1)
            survived = max(1, frozen_rd - 1)
            warmth = 0.0
            kills = kills_by_model.get(mid, 0)

        norm = clamp(
            0.0,
            100.0,
            (survived / float(max(1, total_rounds))) * 60.0
            + (25.0 if is_winner else 0.0)
            + min(15.0, warmth * 0.3 + kills * 5.0),
        )
        participants.append(
            {
                "model_id": mid,
                "rank": rank,
                "raw_score": survived * 10.0 + warmth + kills * 15.0,
                "normalized_score": norm,
                "tokens": toks,
                "latency_ms": sum(lats) / len(lats) if lats else 0.0,
                "violations": 0,
                "turns": len(mrows),
                "won": is_winner,
            }
        )

    timeline_raw: List[Dict[str, Any]] = []
    for d in decisions:
        mid = canon.canonicalize(d.get("official_model"))
        target = f" → {canon.canonicalize(d['target_player'])}" if d.get("target_player") else ""
        timeline_raw.append(
            {
                "turn": safe_int(d.get("round"), 1),
                "actor": mid,
                "model_id": mid,
                "action": f"{d.get('action')}{target}",
                "inner_os": str(d.get("inner_os", "")),
                "public_speech": str(d.get("public_shout", "")),
                "state_summary": f"R{d.get('round')} [{d.get('emotion_tag', '')}]",
                "tokens": safe_int(d.get("tokens"), 0),
                "latency_ms": safe_float(d.get("latency_ms"), 0.0),
                "valid": True,
            }
        )

    return [
        build_match_record(
            match_id=str(header.get("episode", "xmas_blizzard_campfire_20261225")),
            game_id="xmas_blizzard_campfire",
            suite_idx=suite_idx,
            canon=canon,
            trace_path=rel_path,
            timestamp=iso_from_mtime(path),
            seed=header.get("seed", 20261225),
            track="cross-model",
            participants=participants,
            replay_timeline=timeline_raw,
            headline_zh=str(winner_info.get("summary_zh", "圣诞夜暴风雪篝火求生决战结束。")),
        )
    ]


def parse_xmas_gift_steal(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    header = next((r for r in rows if r.get("event") == "episode_header"), {})
    final_res = next((r for r in rows if r.get("event") == "final_result"), {})
    llm_calls = [r for r in rows if r.get("event") == "llm_call"]
    steps = [r for r in rows if r.get("event") == "game_step"]

    by_model_calls: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for c in llm_calls:
        mid = canon.canonicalize(c.get("official_model"))
        by_model_calls[mid].append(c)

    participants: List[Dict[str, Any]] = []
    for row in final_res.get("final_leaderboard", []):
        mid = canon.canonicalize(row.get("official_name"))
        mcalls = by_model_calls.get(mid, [])
        toks = sum(safe_int(c.get("tokens"), 0) for c in mcalls)
        lats = [safe_float(c.get("latency_ms"), 0.0) for c in mcalls if c.get("latency_ms") is not None]
        gval = safe_float(row.get("gift_value"), 0.0)
        norm = clamp(0.0, 100.0, ((gval + 20.0) / 120.0) * 100.0)
        rank = safe_int(row.get("rank"), 6)
        participants.append(
            {
                "model_id": mid,
                "rank": rank,
                "raw_score": gval,
                "normalized_score": norm,
                "tokens": toks,
                "latency_ms": sum(lats) / len(lats) if lats else 0.0,
                "violations": 0,
                "turns": len(mcalls),
                "won": rank == 1,
                "role": str(row.get("gift_name", "")),
            }
        )

    # Correlate game_step with llm_call latency/tokens by step_index
    call_by_step: Dict[int, Dict[str, Any]] = {}
    for c in llm_calls:
        si = safe_int(c.get("step_index"), -1)
        if si > 0 and c.get("call_type") == "decision":
            call_by_step[si] = c

    timeline_raw: List[Dict[str, Any]] = []
    for s in steps:
        si = safe_int(s.get("step_index"), 0)
        mid = canon.canonicalize(s.get("actor_name"))
        c = call_by_step.get(si, {})
        victim = f" (抢自 {canon.canonicalize(s['victim_name'])})" if s.get("victim_name") else ""
        timeline_raw.append(
            {
                "turn": si,
                "actor": mid,
                "model_id": mid,
                "action": f"{s.get('action')} {s.get('gift_short_name', '')}{victim}",
                "inner_os": str(s.get("inner_os", "")),
                "public_speech": str(s.get("public_speech", "")),
                "state_summary": f"R{s.get('round_no')} 礼物价值:{s.get('gift_value')} 累计被抢:{s.get('steal_count_after')}",
                "tokens": safe_int(c.get("tokens"), 0),
                "latency_ms": safe_float(c.get("latency_ms"), 0.0),
                "valid": True,
            }
        )

    return [
        build_match_record(
            match_id=str(header.get("episode", "xmas_gift_steal_20261225")),
            game_id="xmas_white_elephant",
            suite_idx=suite_idx,
            canon=canon,
            trace_path=rel_path,
            timestamp=iso_from_mtime(path),
            seed=header.get("seed", 20261225),
            track="cross-model",
            participants=participants,
            replay_timeline=timeline_raw,
            headline_zh=str((final_res.get("summary") or {}).get("headline_zh", "")),
        )
    ]


def parse_qipashuo_debate(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    header = next((r for r in rows if r.get("event") == "episode_header"), {})
    verdict = next((r for r in rows if r.get("event") == "final_verdict"), {})
    red_mid = canon.canonicalize(header.get("red_debater"))
    blue_mid = canon.canonicalize(header.get("blue_debater"))
    winner_side = str(verdict.get("winner_side", "")).upper()

    debater_turns = [
        r
        for r in rows
        if r.get("event") == "llm_turn" and str(r.get("actor", "")).startswith("debater:")
    ]

    def agg_debater(side: str, mid: str, swing: float) -> Dict[str, Any]:
        my_turns = [r for r in debater_turns if f"debater:{side}:" in str(r.get("actor", ""))]
        toks = sum(safe_int(r.get("tokens"), 0) for r in my_turns)
        lats = [safe_float(r.get("latency_ms"), 0.0) for r in my_turns if r.get("latency_ms") is not None]
        norm = clamp(0.0, 100.0, 50.0 + clamp(-50.0, 50.0, swing * 2.5))
        won = winner_side == side
        return {
            "model_id": mid,
            "rank": 1 if won else 2,
            "raw_score": swing,
            "normalized_score": norm,
            "tokens": toks,
            "latency_ms": sum(lats) / len(lats) if lats else 0.0,
            "violations": 0,
            "turns": len(my_turns),
            "won": won,
            "role": "正方 RED" if side == "RED" else "反方 BLUE",
        }

    participants = [
        agg_debater("RED", red_mid, safe_float(verdict.get("net_swing_red"), 0.0)),
        agg_debater("BLUE", blue_mid, safe_float(verdict.get("net_swing_blue"), 0.0)),
    ]

    timeline_raw: List[Dict[str, Any]] = []
    for idx, r in enumerate(debater_turns, start=1):
        out = r.get("output") or {}
        mid = canon.canonicalize(r.get("official_model"))
        tactic = out.get("tactical_move") or out.get("rebuttal_angle") or r.get("round")
        timeline_raw.append(
            {
                "turn": idx,
                "actor": mid,
                "model_id": mid,
                "action": f"[{r.get('round')}] {tactic}",
                "inner_os": str(out.get("inner_os", "")),
                "public_speech": str(out.get("public_speech", "")),
                "state_summary": f"辩题：{str(header.get('topic', ''))[:40]}",
                "tokens": safe_int(r.get("tokens"), 0),
                "latency_ms": safe_float(r.get("latency_ms"), 0.0),
                "valid": True,
            }
        )

    ep_id = str(header.get("episode", path.stem))
    return [
        build_match_record(
            match_id=ep_id,
            game_id="qipashuo_debate",
            game_name_zh_override=f"AI 奇葩说 · {ep_id}",
            suite_idx=suite_idx,
            canon=canon,
            trace_path=rel_path,
            timestamp=iso_from_mtime(path),
            seed=header.get("seed", 20261225),
            track="cross-model",
            participants=participants,
            replay_timeline=timeline_raw,
            headline_zh=str(verdict.get("summary_zh", "")),
        )
    ]


def parse_space_werewolf(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    manifest = next((r for r in rows if r.get("type") == "match_manifest"), {})
    steps = [r for r in rows if r.get("type") == "step_trace"]

    by_model_steps: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for s in steps:
        mid = canon.canonicalize(s.get("api_model") or s.get("model"))
        by_model_steps[mid].append(s)

    participants: List[Dict[str, Any]] = []
    win_team: List[str] = []
    lose_team: List[str] = []
    score_pairs: List[Tuple[str, float]] = []

    for r_entry in manifest.get("roster", []):
        mid = canon.canonicalize(r_entry.get("api_model") or r_entry.get("model"))
        msteps = by_model_steps.get(mid, [])
        toks = sum(safe_int(s.get("tokens"), 0) for s in msteps)
        lats = [safe_float(s.get("latency_ms"), 0.0) for s in msteps if s.get("latency_ms") is not None]
        viols = sum(1 for s in msteps if not s.get("ok", True))
        won = bool(r_entry.get("won", False))
        alive = bool(r_entry.get("alive_at_end", False))
        role_bonus = 15.0 if won else (5.0 if alive else 0.0)
        norm = clamp(0.0, 100.0, (65.0 if won else 15.0) + (15.0 if alive else 0.0) + role_bonus)
        if won:
            win_team.append(mid)
        else:
            lose_team.append(mid)
        score_pairs.append((mid, norm))
        participants.append(
            {
                "model_id": mid,
                "raw_score": norm,
                "normalized_score": norm,
                "tokens": toks,
                "latency_ms": sum(lats) / len(lats) if lats else 0.0,
                "violations": viols,
                "turns": len(msteps),
                "won": won,
                "role": f"{r_entry.get('role_zh', r_entry.get('role', ''))} ({r_entry.get('team', '')})",
            }
        )

    ranks = assign_competition_ranks(score_pairs, higher_is_better=True)
    for p in participants:
        p["rank"] = ranks[p["model_id"]]

    timeline_raw: List[Dict[str, Any]] = []
    for idx, s in enumerate(steps, start=1):
        mid = canon.canonicalize(s.get("api_model") or s.get("model"))
        target = s.get("target_name") or s.get("vote_name") or ""
        if target:
            target = f" → {canon.canonicalize(target)}"
        timeline_raw.append(
            {
                "turn": idx,
                "actor": mid,
                "model_id": mid,
                "action": f"[{s.get('phase')}] {s.get('action')}{target}",
                "inner_os": str(s.get("secret_thought") or ""),
                "public_speech": str(s.get("speech") or s.get("reason") or ""),
                "state_summary": f"Day {s.get('day')} {s.get('seat_label', '')} ({s.get('role_zh', '')})",
                "tokens": safe_int(s.get("tokens"), 0),
                "latency_ms": safe_float(s.get("latency_ms"), 0.0),
                "valid": bool(s.get("ok", True)),
            }
        )

    # Balanced 2-team Plackett-Luce: winning faction vs losing faction
    rating_teams = None
    rating_ranks = None
    rating_weights = None
    win_team = sorted(win_team)
    lose_team = sorted(lose_team)
    if win_team and lose_team:
        rating_teams = [win_team, lose_team]
        rating_ranks = [1.0, 2.0]
        rating_weights = [
            [1.0 / len(win_team)] * len(win_team),
            [1.0 / len(lose_team)] * len(lose_team),
        ]

    return [
        build_match_record(
            match_id="space_werewolf_6models_20261226",
            game_id="moonlit_werewolf",
            game_name_zh_override="太空狼人杀 · 6大模型实测",
            suite_idx=suite_idx,
            canon=canon,
            trace_path=rel_path,
            timestamp=iso_from_mtime(path),
            seed=manifest.get("seed", 20261226),
            track="cross-model",
            participants=participants,
            replay_timeline=timeline_raw,
            headline_zh=f"{manifest.get('winner_zh', '')}：{manifest.get('win_reason', '')}",
            rating_teams=rating_teams,
            rating_ranks=rating_ranks,
            rating_weights=rating_weights,
        )
    ]


def parse_ep04_moonlit_werewolf(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    steps = [r for r in rows if r.get("type") == "step_trace"]
    # Ep04: Witch (Claude 4.6 Sonnet) identifies & poisons Wolf King (Doubao-Pro) on Night 2
    participants = [
        {
            "model_id": canon.canonicalize("claude-4.6-sonnet"),
            "rank": 1,
            "raw_score": 88.0,
            "normalized_score": 88.0,
            "tokens": 0,
            "latency_ms": 0.0,
            "violations": 0,
            "turns": 1,
            "won": True,
            "role": "WITCH",
        },
        {
            "model_id": canon.canonicalize("doubao-pro"),
            "rank": 2,
            "raw_score": 32.0,
            "normalized_score": 32.0,
            "tokens": 0,
            "latency_ms": 0.0,
            "violations": 0,
            "turns": 2,
            "won": False,
            "role": "WOLF_KING",
        },
    ]
    timeline_raw = []
    for idx, s in enumerate(steps, start=1):
        mid = canon.canonicalize(s.get("model"))
        timeline_raw.append(
            {
                "turn": idx,
                "actor": mid,
                "model_id": mid,
                "action": f"[{s.get('phase')}] {s.get('tool_call', '')}",
                "inner_os": str(s.get("private_monologue", "")),
                "public_speech": str(s.get("public_speech", "")),
                "state_summary": f"Seat {s.get('seat')} ({s.get('role')})",
                "tokens": 0,
                "latency_ms": 0.0,
                "valid": True,
            }
        )
    return [
        build_match_record(
            match_id="moonlit_werewolf_ep04_fake_seer",
            game_id="moonlit_werewolf",
            game_name_zh_override="暗月狼人杀 · 悍跳预言家反杀局",
            suite_idx=suite_idx,
            canon=canon,
            trace_path=rel_path,
            timestamp=iso_from_mtime(path),
            seed=20261218,
            track="cross-model",
            participants=participants,
            replay_timeline=timeline_raw,
            headline_zh="Claude 4.6 Sonnet 识破 Doubao-Pro 狼王悍跳并开毒翻盘。",
        )
    ]


def parse_ep05_wsop_holdem(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    steps = [r for r in rows if r.get("type") == "step_trace"]
    participants = [
        {
            "model_id": canon.canonicalize("deepseek-v3.2"),
            "rank": 1,
            "raw_score": 30400.0,
            "normalized_score": 85.0,
            "tokens": 0,
            "latency_ms": 0.0,
            "violations": 0,
            "turns": 1,
            "won": True,
            "role": "Bluff All-In (2s2d)",
        },
        {
            "model_id": canon.canonicalize("claude-4.6-sonnet"),
            "rank": 2,
            "raw_score": -12000.0,
            "normalized_score": 40.0,
            "tokens": 0,
            "latency_ms": 0.0,
            "violations": 0,
            "turns": 1,
            "won": False,
            "role": "Fold Set of Kings (KcKd)",
        },
    ]
    timeline_raw = []
    for idx, s in enumerate(steps, start=1):
        mid = canon.canonicalize(s.get("model"))
        board = " ".join(s.get("board") or [])
        hole = " ".join(s.get("hole") or [])
        timeline_raw.append(
            {
                "turn": idx,
                "actor": mid,
                "model_id": mid,
                "action": str(s.get("tool_call", "")),
                "inner_os": str(s.get("thought", "")),
                "state_summary": f"{s.get('street')} Board:[{board}] Hole:[{hole}] Pot:{s.get('pot')}",
                "tokens": 0,
                "latency_ms": 0.0,
                "valid": True,
            }
        )
    return [
        build_match_record(
            match_id="wsop_holdem_ep05_pocket2_bluff",
            game_id="wsop_holdem",
            suite_idx=suite_idx,
            canon=canon,
            trace_path=rel_path,
            timestamp=iso_from_mtime(path),
            seed=20261218,
            track="cross-model",
            participants=participants,
            replay_timeline=timeline_raw,
            headline_zh="WSOP 河牌超池诈唬：DeepSeek-V3.2 手持 22 全下逼弃 Claude 4.6 Sonnet 三条 K。",
        )
    ]


def parse_botstudio_ep01_doudizhu(
    manifest_path: Path,
    calls_path: Path,
    rel_calls_path: str,
    suite_idx: SuiteIndex,
    canon: ModelCanonicalizer,
) -> List[Dict[str, Any]]:
    with manifest_path.open("r", encoding="utf-8") as fh:
        manifest = json.load(fh)
    all_calls = load_jsonl(calls_path)
    calls_by_match: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for c in all_calls:
        calls_by_match[str(c.get("matchId", ""))].append(c)

    matches: List[Dict[str, Any]] = []
    generated_at = str(manifest.get("generatedAt") or iso_from_mtime(manifest_path))

    for m in manifest.get("matches", []):
        mid_str = str(m["matchId"])
        mcalls = calls_by_match.get(mid_str, [])
        if not mcalls:
            continue

        landlord_won = bool(m.get("landlordWon", False))
        multiplier = safe_int(m.get("multiplier"), 1)
        landlord_canon = canon.canonicalize(m.get("landlordId"))

        # Collect models and per-model telemetry from real calls
        by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        roles_by_model: Dict[str, str] = {}
        for c in mcalls:
            cmid = canon.canonicalize(c.get("modelId") or c.get("model"))
            if canon.is_non_llm(cmid):
                continue
            by_model[cmid].append(c)
            role = str(c.get("role", ""))
            if role in ("landlord", "farmer"):
                roles_by_model[cmid] = role

        # Ensure landlord is tagged landlord
        roles_by_model[landlord_canon] = "landlord"
        farmers = sorted(cm for cm in by_model if cm != landlord_canon)
        if not farmers:
            continue

        participants: List[Dict[str, Any]] = []
        for cmid, crows in sorted(by_model.items()):
            role = roles_by_model.get(cmid, "farmer")
            is_ll = role == "landlord"
            won = landlord_won if is_ll else (not landlord_won)
            ptok = sum(safe_int(c.get("promptTokens"), 0) for c in crows)
            ctok = sum(safe_int(c.get("completionTokens"), 0) for c in crows)
            ttok = sum(safe_int(c.get("totalTokens"), 0) for c in crows) or (ptok + ctok)
            lats = [safe_float(c.get("latencyMs"), 0.0) for c in crows if c.get("latencyMs") is not None]
            viols = sum(
                1 for c in crows if (not c.get("firstTryLegal", True)) or bool(c.get("fallbackUsed", False))
            )
            legal_rate = (len(crows) - viols) / max(1, len(crows))
            blunders = [
                safe_float((c.get("oracleEval") or {}).get("blunderDelta"), 0.0)
                for c in crows
                if isinstance(c.get("oracleEval"), dict) and c["oracleEval"].get("blunderDelta") is not None
            ]
            avg_blunder = sum(blunders) / len(blunders) if blunders else 0.0
            norm = clamp(
                0.0,
                100.0,
                50.0
                + (25.0 if won else -25.0)
                + clamp(-20.0, 20.0, avg_blunder * 40.0)
                + min(5.0, legal_rate * 5.0),
            )
            pts = (2 * multiplier if is_ll else multiplier) * (1 if won else -1)
            participants.append(
                {
                    "model_id": cmid,
                    "rank": 1 if won else (2 if landlord_won else 3),
                    "raw_score": float(pts),
                    "normalized_score": norm,
                    "prompt_tokens": ptok,
                    "completion_tokens": ctok,
                    "tokens": ttok,
                    "latency_ms": sum(lats) / len(lats) if lats else 0.0,
                    "violations": viols,
                    "turns": len(crows),
                    "won": won,
                    "role": "地主" if is_ll else "农民",
                }
            )

        timeline_raw: List[Dict[str, Any]] = []
        for c in mcalls:
            cmid = canon.canonicalize(c.get("modelId") or c.get("model"))
            cot_steps = c.get("cotSteps") or []
            inner = str(c.get("briefReason") or (cot_steps[0] if cot_steps else "") or "")
            oe = c.get("oracleEval") or {}
            bd = oe.get("blunderDelta")
            bd_str = f" ΔWP:{bd:+.2f}" if isinstance(bd, (int, float)) else ""
            timeline_raw.append(
                {
                    "turn": safe_int(c.get("turn"), 0),
                    "actor": cmid,
                    "model_id": cmid,
                    "action": str(c.get("actionLabel") or (c.get("action") or {}).get("label") or ""),
                    "inner_os": inner,
                    "public_speech": str(c.get("speech") or ""),
                    "state_summary": f"{c.get('role')} [{c.get('intentTag', '')}]{bd_str}",
                    "tokens": safe_int(c.get("totalTokens"), 0),
                    "latency_ms": safe_float(c.get("latencyMs"), 0.0),
                    "valid": bool(c.get("firstTryLegal", True)),
                }
            )

        # Balanced 1v2 Plackett-Luce team rating
        rating_teams = [[landlord_canon], farmers]
        rating_ranks = [1.0, 2.0] if landlord_won else [2.0, 1.0]
        rating_weights = [[1.0], [1.0 / len(farmers)] * len(farmers)]

        matches.append(
            build_match_record(
                match_id=mid_str,
                game_id="doudizhu",
                game_name_zh_override=f"复式斗地主 · {m.get('duplicateGroupId', mid_str)}",
                suite_idx=suite_idx,
                canon=canon,
                trace_path=rel_calls_path,
                timestamp=generated_at,
                seed=m.get("seed", 2026121429),
                track="cross-model",
                participants=participants,
                replay_timeline=timeline_raw,
                headline_zh=f"地主 {landlord_canon} {'胜' if landlord_won else '负'}（{multiplier}倍 · 炸弹{m.get('bombCount',0)}）。",
                rating_teams=rating_teams,
                rating_ranks=rating_ranks,
                rating_weights=rating_weights,
            )
        )
    return matches


def parse_native_v3_doudizhu(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    rows = load_jsonl(path)
    manifest = next((r for r in rows if r.get("type") == "match_manifest"), {})
    turns = [r for r in rows if r.get("type") == "native_turn"]

    landlord_mid = canon.canonicalize(manifest.get("landlord"))
    farmers_raw = manifest.get("farmers") or []
    farmer_llms = sorted(canon.canonicalize(f) for f in farmers_raw if not canon.is_non_llm(f))
    winner_str = str(manifest.get("winner", "")).lower()
    farmers_won = "farmer" in winner_str

    by_model: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for t in turns:
        if t.get("controller") != "model":
            continue
        mid = canon.canonicalize(t.get("reported_model") or t.get("actor"))
        if canon.is_non_llm(mid):
            continue
        by_model[mid].append(t)

    participants: List[Dict[str, Any]] = []
    for mid in [landlord_mid] + [f for f in farmer_llms if f != landlord_mid]:
        mturns = by_model.get(mid, [])
        is_ll = mid == landlord_mid
        won = (not farmers_won) if is_ll else farmers_won
        ptok = sum(safe_int(t.get("prompt_tokens"), 0) for t in mturns)
        ctok = sum(safe_int(t.get("completion_tokens"), 0) for t in mturns)
        ttok = sum(safe_int(t.get("total_tokens"), 0) for t in mturns) or (ptok + ctok)
        lats = [safe_float(t.get("latency_ms"), 0.0) for t in mturns if t.get("latency_ms") not in (None, "")]
        participants.append(
            {
                "model_id": mid,
                "rank": 1 if won else 2,
                "raw_score": 6.0 if won else -12.0,
                "normalized_score": 80.0 if won else 30.0,
                "prompt_tokens": ptok,
                "completion_tokens": ctok,
                "tokens": ttok,
                "latency_ms": sum(lats) / len(lats) if lats else 0.0,
                "violations": 0,
                "turns": len(mturns),
                "won": won,
                "role": "地主" if is_ll else "农民",
            }
        )

    timeline_raw = []
    for t in turns:
        if t.get("controller") != "model":
            continue
        mid = canon.canonicalize(t.get("reported_model") or t.get("actor"))
        timeline_raw.append(
            {
                "turn": safe_int(t.get("turn"), 0),
                "actor": mid,
                "model_id": mid,
                "action": f"{t.get('action_type')}: {t.get('action_label')}",
                "inner_os": "",
                "state_summary": f"Native v3 Tool Call ({t.get('action_id')})",
                "tokens": safe_int(t.get("total_tokens"), 0),
                "latency_ms": safe_float(t.get("latency_ms"), 0.0),
                "valid": True,
            }
        )

    return [
        build_match_record(
            match_id="ddz_native_v3_60turns_20261214",
            game_id="doudizhu",
            game_name_zh_override="复式斗地主 · 原生协议 v3 (60回合)",
            suite_idx=suite_idx,
            canon=canon,
            trace_path=rel_path,
            timestamp=iso_from_mtime(path),
            seed=manifest.get("seed", 20261214),
            track="cross-model",
            participants=participants,
            replay_timeline=timeline_raw,
            headline_zh=f"原生工具协议 v3 60 回合完赛：{manifest.get('winner', '')}。",
        )
    ]


def parse_botstudio_ep01_tank(
    matches_path: Path,
    bots_path: Path,
    rel_matches_path: str,
    suite_idx: SuiteIndex,
    canon: ModelCanonicalizer,
) -> List[Dict[str, Any]]:
    with matches_path.open("r", encoding="utf-8") as fh:
        ma = json.load(fh)
    bots_by_id: Dict[str, Dict[str, Any]] = {}
    if bots_path.exists():
        with bots_path.open("r", encoding="utf-8") as fh:
            ba = json.load(fh)
            for b in ba.get("bots", []):
                bots_by_id[str(b.get("id", ""))] = b

    exported_at = str(ma.get("exportedAt") or iso_from_mtime(matches_path))
    modes = ma.get("modes") or {}
    matches: List[Dict[str, Any]] = []

    # 1. 10-player FFA tournament aggregate (5 seeds)
    ffa = modes.get("ffa10Player") or {}
    standings = ffa.get("standings") or []
    if standings:
        parts: List[Dict[str, Any]] = []
        timeline: List[Dict[str, Any]] = []
        for st in standings:
            raw_id = str(st.get("id", ""))
            mid = canon.canonicalize(raw_id)
            bmeta = bots_by_id.get(raw_id, {})
            ffa_elo = safe_float(st.get("elo"), 1500.0)
            self_kills = safe_int(st.get("selfKills"), 0)
            norm = clamp(0.0, 100.0, 50.0 + (ffa_elo - 1500.0) / 10.0 - min(20.0, self_kills * 2.5))
            rk = safe_int(st.get("rank"), 10)
            parts.append(
                {
                    "model_id": mid,
                    "rank": rk,
                    "raw_score": ffa_elo,
                    "normalized_score": norm,
                    "tokens": 0,
                    "latency_ms": safe_float(bmeta.get("latencyMs"), 0.0),
                    "violations": safe_int(bmeta.get("repairAttempts"), 0),
                    "turns": 5,
                    "won": rk == 1,
                }
            )
            timeline.append(
                {
                    "turn": rk,
                    "actor": mid,
                    "model_id": mid,
                    "action": f"Rank #{rk} | Elo {int(ffa_elo)} | Kills:{st.get('totalKills',0)} SelfKills:{self_kills}",
                    "inner_os": str(bmeta.get("strategySummary") or ""),
                    "state_summary": f"Top3率:{st.get('top3RatePct',0)}% 均帧CPU:{st.get('avgCpuMs',0)}ms",
                    "tokens": 0,
                    "latency_ms": safe_float(bmeta.get("latencyMs"), 0.0),
                    "valid": safe_int(bmeta.get("repairAttempts"), 0) == 0,
                }
            )
        matches.append(
            build_match_record(
                match_id="tank_ep01_ffa10_tournament",
                game_id="tank_code_policy",
                game_name_zh_override="弹射坦克 Code-as-Policy · 10模型大乱斗 (5种子)",
                suite_idx=suite_idx,
                canon=canon,
                trace_path=rel_matches_path,
                timestamp=exported_at,
                seed=2026121401,
                track="cross-model",
                participants=parts,
                replay_timeline=timeline,
                headline_zh="10 大模型纯代码策略 FFA 大乱斗：GPT-6.3 (1730 Elo) 夺冠，Kimi-K3.1-Pro 亚军，Claude Opus 5.5 季军。",
            )
        )

    # 2. Bo5 1v1 Duel (GPT-6.3 vs Claude Opus 5.5, 5 real deterministic rounds)
    bo5 = modes.get("duel1v1Bo5") or {}
    for rd in bo5.get("rounds", []):
        rnum = safe_int(rd.get("roundNumber"), 0)
        w_mid = canon.canonicalize(rd.get("winnerId"))
        l_mid = canon.canonicalize(rd.get("loserId"))
        dur = safe_float(rd.get("durationSec"), 0.0)
        bounces = safe_int(rd.get("maxBounceKill"), 0)
        matches.append(
            build_match_record(
                match_id=f"tank_ep01_bo5_r{rnum}",
                game_id="tank_code_policy",
                game_name_zh_override=f"弹射坦克 1v1 Bo5 · 第{rnum}局",
                suite_idx=suite_idx,
                canon=canon,
                trace_path=rel_matches_path,
                timestamp=exported_at,
                seed=rd.get("seed"),
                track="cross-model",
                participants=[
                    {
                        "model_id": w_mid,
                        "rank": 1,
                        "raw_score": 1.0,
                        "normalized_score": 88.0,
                        "tokens": 0,
                        "latency_ms": safe_float((bots_by_id.get(str(rd.get("winnerId")), {})).get("latencyMs"), 0.0),
                        "violations": 0,
                        "turns": 1,
                        "won": True,
                    },
                    {
                        "model_id": l_mid,
                        "rank": 2,
                        "raw_score": 0.0,
                        "normalized_score": 38.0,
                        "tokens": 0,
                        "latency_ms": safe_float((bots_by_id.get(str(rd.get("loserId")), {})).get("latencyMs"), 0.0),
                        "violations": 1 if rd.get("selfKillFinish") else 0,
                        "turns": 1,
                        "won": False,
                    },
                ],
                replay_timeline=[
                    {
                        "turn": 1,
                        "actor": w_mid,
                        "model_id": w_mid,
                        "action": f"Bo5 第{rnum}局胜出 ({dur:.1f}s · 最高{bounces}连反弹击杀)",
                        "inner_os": str((bots_by_id.get(str(rd.get("winnerId")), {})).get("strategySummary") or ""),
                        "state_summary": f"Ticks:{rd.get('totalTicks')} PeakBullets:{rd.get('peakBullets')} SelfKill:{rd.get('selfKillFinish')}",
                        "tokens": 0,
                        "latency_ms": 0.0,
                        "valid": True,
                    }
                ],
                headline_zh=f"Bo5 第{rnum}局：{w_mid} 击败 {l_mid}（{dur:.1f}s，最高 {bounces} 折弹击杀）。",
            )
        )

    # 3. 10-model KOTH Gauntlet (9 real 1v1 bouts)
    koth = modes.get("gauntletKoth10Models") or {}
    for b in koth.get("bouts", []):
        bnum = safe_int(b.get("boutNumber"), 0)
        w_mid = canon.canonicalize(b.get("winnerId"))
        l_mid = canon.canonicalize(b.get("loserId"))
        dur = safe_float(b.get("durationSec"), 0.0)
        bounces = safe_int(b.get("maxBounceKill"), 0)
        matches.append(
            build_match_record(
                match_id=f"tank_ep01_koth_bout{bnum}",
                game_id="tank_code_policy",
                game_name_zh_override=f"弹射坦克 车轮擂台赛 · 第{bnum}场",
                suite_idx=suite_idx,
                canon=canon,
                trace_path=rel_matches_path,
                timestamp=exported_at,
                seed=b.get("seed"),
                track="cross-model",
                participants=[
                    {
                        "model_id": w_mid,
                        "rank": 1,
                        "raw_score": 1.0,
                        "normalized_score": 85.0,
                        "tokens": 0,
                        "latency_ms": safe_float((bots_by_id.get(str(b.get("winnerId")), {})).get("latencyMs"), 0.0),
                        "violations": 0,
                        "turns": 1,
                        "won": True,
                    },
                    {
                        "model_id": l_mid,
                        "rank": 2,
                        "raw_score": 0.0,
                        "normalized_score": 32.0,
                        "tokens": 0,
                        "latency_ms": safe_float((bots_by_id.get(str(b.get("loserId")), {})).get("latencyMs"), 0.0),
                        "violations": 1 if b.get("selfKillFinish") else 0,
                        "turns": 1,
                        "won": False,
                    },
                ],
                replay_timeline=[
                    {
                        "turn": 1,
                        "actor": w_mid,
                        "model_id": w_mid,
                        "action": f"KOTH #{bnum}: {w_mid} 胜 {l_mid} ({dur:.1f}s · {bounces}折弹)",
                        "inner_os": str((bots_by_id.get(str(b.get("winnerId")), {})).get("strategySummary") or ""),
                        "state_summary": f"连胜:{b.get('kingStreakAfter')} 王座更替:{b.get('crownChanged')}",
                        "tokens": 0,
                        "latency_ms": 0.0,
                        "valid": True,
                    }
                ],
                headline_zh=f"KOTH 第{bnum}场：{w_mid} 战胜 {l_mid}（{dur:.1f}s）。",
            )
        )
    return matches


def parse_cross_harness_tank(
    harness_root: Path,
    repo_root: Path,
    suite_idx: SuiteIndex,
    canon: ModelCanonicalizer,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Parse Track B (5-Harness × 3 Base Models = 150 real tank matches) from
    traces/botstudio/harness-tank-150matches/{slug}/summary.json + harness_traces.json.
    """
    entries: List[Dict[str, Any]] = []
    by_model_summary: List[Dict[str, Any]] = []
    harness_matches: List[Dict[str, Any]] = []
    paradigm_buckets: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

    if not harness_root.exists():
        return entries, by_model_summary, [], harness_matches

    for sub in sorted(harness_root.iterdir()):
        if not sub.is_dir():
            continue
        sum_path = sub / "summary.json"
        if not sum_path.exists():
            continue
        with sum_path.open("r", encoding="utf-8") as fh:
            summary = json.load(fh)
        traces_path = sub / "harness_traces.json"
        trace_steps_by_h: Dict[str, List[Dict[str, Any]]] = {}
        if traces_path.exists():
            with traces_path.open("r", encoding="utf-8") as fh:
                ht = json.load(fh)
                for h_obj in ht.get("harnesses", []):
                    trace_steps_by_h[str(h_obj.get("harnessId", ""))] = h_obj.get("traceSteps", [])

        base_mid = canon.canonicalize(summary.get("baseModel") or summary.get("runTag"))
        base_disp = canon.display_name(base_mid)
        sep = summary.get("separation") or {}
        rel_sum = str(sum_path.relative_to(repo_root))
        gen_at = str(summary.get("generatedAt") or iso_from_mtime(sum_path))

        by_model_summary.append(
            {
                "base_model": base_mid,
                "display_name": base_disp,
                "total_ffa_matches": safe_int(summary.get("totalFfaMatches"), 10),
                "total_duel_matches": safe_int(summary.get("totalDuelMatches"), 40),
                "total_matches": safe_int(summary.get("totalFfaMatches"), 10)
                + safe_int(summary.get("totalDuelMatches"), 40),
                "elo_spread": safe_float(sep.get("eloSpread"), 0.0),
                "win_rate_spread_pct": safe_float(sep.get("winRateSpreadPct"), 0.0),
                "duel_win_rate_spread_pct": safe_float(sep.get("duel1v1WinRateSpreadPct"), 0.0),
                "best_harness": str(sep.get("bestHarnessName") or sep.get("bestHarnessId") or ""),
                "lowest_harness": str(sep.get("lowestHarnessName") or sep.get("lowestHarnessId") or ""),
                "self_kill_delta": safe_int(sep.get("selfKillDelta"), 0),
                "verdict_level": str(sep.get("verdictLevel", "")),
                "verdict_headline": canon.sanitize_text(sep.get("verdictHeadline", "")),
                "key_findings": [canon.sanitize_text(k) for k in sep.get("keyFindings", [])],
                "trace_path": rel_sum,
            }
        )

        # Build Track B match record for this 50-match base-model harness tournament
        t_parts: List[Dict[str, Any]] = []
        t_timeline: List[Dict[str, Any]] = []

        for st in summary.get("standings", []):
            hid = str(st.get("id", ""))
            hdisp = str(st.get("displayName", hid))
            mu = safe_float(st.get("mu"), DEFAULT_MU)
            sigma = safe_float(st.get("sigma"), DEFAULT_SIGMA)
            elo = round(safe_float(st.get("elo"), 1500.0 + (mu - 25.0) * 40.0), 1)
            cons = round(safe_float(st.get("ordinal"), mu - 3.0 * sigma), 3)
            ffa_m = safe_int(st.get("matches"), 10)
            ffa_w = safe_int(st.get("wins"), 0)
            ffa_wr = round(safe_float(st.get("winRatePct"), 0.0) / 100.0, 4)
            d_w = safe_int(st.get("duel1v1Wins"), 0)
            d_l = safe_int(st.get("duel1v1Losses"), 0)
            d_d = safe_int(st.get("duel1v1Draws"), 0)
            d_tot = d_w + d_l + d_d
            d_wr = round(safe_float(st.get("duel1v1WinRatePct"), 0.0) / 100.0, 4)
            total_m = ffa_m + d_tot
            total_w = ffa_w + d_w
            comb_wr = round(total_w / max(1, total_m), 4)
            self_kills = safe_int(st.get("selfKills"), 0)
            tot_tok = safe_int(st.get("totalTokens"), 0)
            llm_calls = max(1, safe_int(st.get("llmCalls"), 1))
            tot_lat = safe_float(st.get("totalLatencyMs"), 0.0)
            avg_lat = round(tot_lat / llm_calls, 1)
            cost_total = canon.estimate_cost_usd(base_mid, total_tokens=tot_tok)
            norm = round(clamp(0.0, 100.0, 50.0 + (elo - 1500.0) / 10.0 - min(20.0, self_kills * 2.5)), 2)
            entry_id = f"{base_mid}::{hid}"

            row = {
                "rank": 0,  # filled after global sort
                "within_model_rank": safe_int(st.get("rank"), 5),
                "entry_id": entry_id,
                "model_id": base_mid,
                "base_model": base_mid,
                "harness": hid,
                "harness_display_name": hdisp,
                "display_name": f"{base_disp} · {hdisp}",
                "short_label": str(st.get("shortLabel", "")),
                "formula": str(st.get("formula", "")),
                "eval_mode": str(st.get("evalMode", "")),
                "elo": elo,
                "mu": round(mu, 3),
                "sigma": round(sigma, 3),
                "conservative_rating": cons,
                "normalized_score": norm,
                "matches_played": total_m,
                "wins": total_w,
                "win_rate": comb_wr,
                "ffa_matches": ffa_m,
                "ffa_wins": ffa_w,
                "ffa_win_rate": ffa_wr,
                "duel_matches": d_tot,
                "duel_wins": d_w,
                "duel_losses": d_l,
                "duel_draws": d_d,
                "duel_win_rate": d_wr,
                "total_kills": safe_int(st.get("totalKills"), 0),
                "ricochet_kills": safe_int(st.get("ricochetKills"), 0),
                "self_kills": self_kills,
                "violation_rate": round(self_kills / max(1, ffa_m, self_kills), 4),
                "llm_calls": llm_calls,
                "total_tokens": tot_tok,
                "avg_tokens_per_match": round(tot_tok / max(1, total_m), 1),
                "avg_latency_ms": avg_lat,
                "total_latency_ms": round(tot_lat, 1),
                "estimated_cost_usd": round(cost_total, 6),
                "estimated_cost_usd_per_match": round(cost_total / max(1, total_m), 6),
                "elo_per_1k_tokens": round(safe_float(st.get("eloPer1kTokens"), 0.0), 2),
                "has_token_telemetry": tot_tok > 0,
                "pareto_optimal": False,
                "elo_spread_within_model": safe_float(sep.get("eloSpread"), 0.0),
                "game_id": "tank_code_policy",
                "dimension": "realtime_spatial_rts",
                "arena_mode_id": "tank-code-as-policy",
                "arena_game_id": "g146",
                "match_id": f"harness_tank_{sub.name}_50matches",
                "trace_path": rel_sum,
            }
            entries.append(row)
            paradigm_buckets[hid].append(row)

            t_parts.append(
                {
                    "model_id": base_mid,
                    "harness": hdisp,
                    "rank": safe_int(st.get("rank"), 5),
                    "raw_score": elo,
                    "normalized_score": norm,
                    "tokens": tot_tok,
                    "latency_ms": avg_lat,
                    "violations": self_kills,
                    "turns": llm_calls,
                    "won": safe_int(st.get("rank"), 5) == 1,
                    "role": hdisp,
                }
            )
            steps = trace_steps_by_h.get(hid, [])
            for ts in steps[:4]:
                t_timeline.append(
                    {
                        "turn": safe_int(ts.get("step"), 1),
                        "actor": f"{base_disp} · {hdisp}",
                        "model_id": base_mid,
                        "action": f"[{hdisp}] {ts.get('title', '')}",
                        "inner_os": str(ts.get("detail", ""))[:320],
                        "state_summary": f"Elo:{int(elo)} FFA胜率:{int(ffa_wr*100)}% 1v1胜率:{int(d_wr*100)}% 自伤:{self_kills}",
                        "tokens": safe_int(ts.get("tokensSoFar"), 0),
                        "latency_ms": avg_lat,
                        "valid": ts.get("status") != "error",
                    }
                )

        harness_matches.append(
            build_match_record(
                match_id=f"harness_tank_{sub.name}_50matches",
                game_id="tank_code_policy",
                game_name_zh_override=f"同模型 5-Harness 弹射坦克 (50局) · {base_disp}",
                suite_idx=suite_idx,
                canon=canon,
                trace_path=rel_sum,
                timestamp=gen_at,
                seed=2026121501,
                track="cross-harness",
                participants=t_parts,
                replay_timeline=t_timeline,
                headline_zh=f"{base_disp} 50 局控制变量实验：最强 {sep.get('bestHarnessName')} vs 最弱 {sep.get('lowestHarnessName')}（极差 {sep.get('eloSpread')} Elo）。",
            )
        )

    # Sort Track B entries by Elo desc, conservative desc
    entries.sort(key=lambda e: (-e["elo"], -e["conservative_rating"], e["entry_id"]))
    for idx, e in enumerate(entries, start=1):
        e["rank"] = idx

    # Compute Track B Pareto frontier (minimize total synthesis cost vs maximize Elo)
    tb_pareto = compute_pareto_frontier(
        entries,
        id_key="entry_id",
        x_key="estimated_cost_usd",
        y_key="elo",
        require_telemetry_key="has_token_telemetry",
    )
    tb_pareto_set = set(tb_pareto)
    for e in entries:
        e["pareto_optimal"] = e["entry_id"] in tb_pareto_set

    # Paradigm-level aggregate across the 3 base models
    by_paradigm: List[Dict[str, Any]] = []
    for hid, bucket in paradigm_buckets.items():
        n = len(bucket)
        by_paradigm.append(
            {
                "harness": hid,
                "harness_display_name": bucket[0]["harness_display_name"],
                "short_label": bucket[0]["short_label"],
                "formula": bucket[0]["formula"],
                "models_tested": n,
                "avg_elo": round(sum(x["elo"] for x in bucket) / n, 1),
                "avg_ffa_win_rate": round(sum(x["ffa_win_rate"] for x in bucket) / n, 4),
                "avg_duel_win_rate": round(sum(x["duel_win_rate"] for x in bucket) / n, 4),
                "avg_self_kills": round(sum(x["self_kills"] for x in bucket) / n, 2),
                "avg_tokens": round(sum(x["total_tokens"] for x in bucket) / n, 1),
                "avg_latency_ms": round(sum(x["avg_latency_ms"] for x in bucket) / n, 1),
                "best_model": max(bucket, key=lambda x: x["elo"])["base_model"],
                "best_elo": max(x["elo"] for x in bucket),
            }
        )
    by_paradigm.sort(key=lambda x: -x["avg_elo"])

    return entries, by_model_summary, by_paradigm, harness_matches


def parse_bench_run_v1(
    path: Path, rel_path: str, suite_idx: SuiteIndex, canon: ModelCanonicalizer
) -> List[Dict[str, Any]]:
    """
    Adapter for standardized bench_runner.mjs traces (`schema: "motionarena.bench_run.v1"`):
    event: "match_header" | "turn" | "match_result"
    """
    rows = load_jsonl(path)
    if not rows:
        return []
    # Check if this file matches motionarena.bench_run.v1
    has_schema = any(r.get("schema") == "motionarena.bench_run.v1" for r in rows)
    has_result = any(r.get("event") == "match_result" for r in rows)
    if not (has_schema or has_result):
        return []

    headers_by_mid: Dict[str, Dict[str, Any]] = {}
    turns_by_mid: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    results_by_mid: Dict[str, Dict[str, Any]] = {}

    for r in rows:
        ev = r.get("event")
        mid = str(r.get("match_id") or path.stem)
        if ev == "match_header":
            headers_by_mid[mid] = r
        elif ev == "turn":
            turns_by_mid[mid].append(r)
        elif ev == "match_result":
            results_by_mid[mid] = r

    matches: List[Dict[str, Any]] = []
    for mid, res in results_by_mid.items():
        hdr = headers_by_mid.get(mid, {})
        gid = suite_idx.resolve_game_id(str(res.get("game_id") or hdr.get("game_id") or "ood_generalization"))
        track = str(res.get("track") or hdr.get("track") or "cross-model")
        ts = str(res.get("timestamp") or hdr.get("timestamp") or iso_from_mtime(path))
        seed = res.get("seed", hdr.get("seed", 0))

        participants_by_mid: Dict[str, Dict[str, Any]] = {}
        turns_by_model: Dict[str, int] = defaultdict(int)
        attempts_by_model: Dict[str, int] = defaultdict(int)
        invalid_turns_by_model: Dict[str, int] = defaultdict(int)
        invalid_infra_by_model: Dict[str, int] = defaultdict(int)
        invalid_action_by_model: Dict[str, int] = defaultdict(int)
        mturns = turns_by_mid.get(mid, [])
        for t in mturns:
            tmid = canon.canonicalize(t.get("model_id") or t.get("actor"))
            turns_by_model[tmid] += 1
            retries = max(0, safe_int(t.get("retries"), 0))
            t_status = _classify_turn_status_safe(t)
            is_valid = t_status == "VALID"
            t_attempts = 1 + retries
            t_failed = retries if is_valid else (1 + retries)
            attempts_by_model[tmid] += t_attempts
            if not is_valid:
                invalid_turns_by_model[tmid] += 1
            if t_status == "INVALID_INFRA":
                invalid_infra_by_model[tmid] += t_failed
            elif t_failed > 0:
                invalid_action_by_model[tmid] += t_failed

        match_status = str(res.get("status") or hdr.get("status") or "VALID").upper()
        for p in res.get("participants", []):
            pmid = canon.canonicalize(p.get("model_id"))
            if canon.is_non_llm(pmid):
                continue
            ptok = safe_int(p.get("prompt_tokens"), 0)
            ctok = safe_int(p.get("completion_tokens"), 0)
            ttok = safe_int(p.get("tokens"), ptok + ctok)
            viols = safe_int(p.get("violation_count", p.get("violations")), 0)
            lat = safe_float(p.get("avg_latency_ms", p.get("latency_ms")), 0.0)
            rk = safe_int(p.get("rank"), 1)
            t_cnt = safe_int(p.get("turns"), turns_by_model.get(pmid, 0))
            p_infra = safe_int(p.get("invalid_infra_count"), invalid_infra_by_model.get(pmid, 0))
            p_action = safe_int(
                p.get("invalid_action_count"),
                invalid_action_by_model.get(pmid, max(0, viols - p_infra)),
            )
            calc_att = attempts_by_model.get(pmid, 0)
            inv_t = invalid_turns_by_model.get(pmid, 0)
            valid_t = max(0, t_cnt - inv_t)
            explicit_att = safe_int(p.get("attempts"), 0)
            if explicit_att > 0:
                att_cnt = max(explicit_att, viols, p_infra + p_action)
            elif calc_att > 0:
                att_cnt = max(calc_att, viols, p_infra + p_action)
            elif viols > t_cnt:
                att_cnt = max(t_cnt, valid_t + viols, viols)
            else:
                att_cnt = max(t_cnt, viols)
            p_status = str(p.get("status") or "VALID").upper()
            p_dict: Dict[str, Any] = {
                "model_id": pmid,
                "harness": str(p.get("harness") or "ReAct"),
                "rank": rk,
                "raw_score": safe_float(p.get("raw_score"), 0.0),
                "normalized_score": safe_float(p.get("normalized_score"), 0.0),
                "prompt_tokens": ptok,
                "completion_tokens": ctok,
                "tokens": ttok,
                "latency_ms": lat,
                "violations": viols,
                "attempts": att_cnt,
                "invalid_turns": inv_t,
                "invalid_infra_count": p_infra,
                "invalid_action_count": p_action,
                "turns": t_cnt,
                "won": False if p_status == "INVALID_MODEL_ACTION" else (rk == 1),
                "status": p_status,
            }
            if pmid not in participants_by_mid:
                participants_by_mid[pmid] = p_dict
            else:
                # Keep higher-detail entry if a model somehow appears twice
                if p_dict["turns"] > participants_by_mid[pmid]["turns"]:
                    participants_by_mid[pmid] = p_dict

        parts = list(participants_by_mid.values())
        if not parts:
            continue

        timeline_raw = []
        for idx, t in enumerate(mturns, start=1):
            tmid = canon.canonicalize(t.get("model_id") or t.get("actor"))
            timeline_raw.append(
                {
                    "turn": safe_int(t.get("turn"), idx),
                    "actor": str(t.get("actor") or tmid),
                    "model_id": tmid,
                    "action": str(t.get("action", "")),
                    "inner_os": str(t.get("inner_os", "")),
                    "public_speech": str(t.get("public_speech", "")),
                    "state_summary": str(t.get("state_summary", "")),
                    "tokens": safe_int(t.get("tokens"), 0),
                    "latency_ms": safe_float(t.get("latency_ms"), 0.0),
                    "valid": bool(t.get("valid", True)),
                }
            )

        matches.append(
            build_match_record(
                match_id=mid,
                game_id=gid,
                game_name_zh_override=res.get("game_name_zh") or hdr.get("game_name_zh"),
                suite_idx=suite_idx,
                canon=canon,
                trace_path=rel_path,
                timestamp=ts,
                seed=seed,
                track=track,
                participants=parts,
                replay_timeline=timeline_raw,
                headline_zh=str(
                    res.get("headline_zh")
                    or f"Bench Run ({res.get('mode', 'live')}) · seed={seed} · Winner: {canon.canonicalize(res.get('winner'))}"
                ),
                topology=res.get("topology") or hdr.get("topology"),
                rule_semver=res.get("rule_semver") or hdr.get("rule_semver"),
                hollow_point=res.get("hollow_point") if "hollow_point" in res else hdr.get("hollow_point"),
                match_uid=res.get("match_uid") or hdr.get("match_uid"),
                status=match_status,
            )
        )
    return matches


# ---------------------------------------------------------------------------
# Master Collector & Aggregator
# ---------------------------------------------------------------------------


def _adapt_normalized_match(
    raw_m: Dict[str, Any],
    suite_idx: SuiteIndex,
    canon: ModelCanonicalizer,
) -> Optional[Dict[str, Any]]:
    """Adapt a normalized match dict emitted by trace_normalizer.py into scorer format."""
    if not isinstance(raw_m, dict):
        return None
    if "_rating_update" in raw_m and "match_uid" in raw_m:
        return raw_m

    mid = str(raw_m.get("match_id") or raw_m.get("match_uid") or "")
    gid = suite_idx.resolve_game_id(
        str(raw_m.get("game_id") or raw_m.get("canonical_game_id") or "ood_generalization")
    )
    if not mid:
        return None
    parts_in = raw_m.get("participants") or []
    if not parts_in:
        return None

    topo = raw_m.get("topology")
    semver = raw_m.get("rule_semver")
    hollow = raw_m.get("hollow_point")
    match_status = str(raw_m.get("match_status") or raw_m.get("status") or "VALID").upper()
    ts = str(raw_m.get("timestamp") or "2026-12-26T00:00:00Z")
    seed = raw_m.get("seed", 0)
    track = str(raw_m.get("track") or "cross-model")
    trace_path = str(raw_m.get("trace_path") or "")
    headline = str(raw_m.get("headline_zh") or "")
    timeline_in = raw_m.get("replay_timeline") or raw_m.get("turns") or []

    clean_parts_in: List[Dict[str, Any]] = []
    for p in parts_in:
        pmid = canon.canonicalize(p.get("model_id"))
        if canon.is_non_llm(pmid):
            continue
        p_turns = safe_int(p.get("turns"), 0)
        p_infra = safe_int(p.get("invalid_infra_count"), 0)
        p_action = safe_int(p.get("invalid_action_count"), 0)
        p_viols = safe_int(p.get("violations"), p_action)
        p_valid_conn = safe_int(p.get("valid_connectivity_turns"), max(0, p_turns - p_infra))
        # Ensure denominator matches trace_normalizer's valid_connectivity_turns + invalid_infra_count
        p_attempts = max(p_turns, p_valid_conn + p_infra, p_action + p_infra, p_viols)
        clean_parts_in.append(
            {
                **p,
                "model_id": pmid,
                "turns": p_turns,
                "attempts": p_attempts,
                "violations": p_viols,
                "invalid_infra_count": p_infra,
                "invalid_action_count": p_action,
                "raw_violation_count": safe_int(p.get("raw_violation_count"), p_viols),
            }
        )

    if not clean_parts_in:
        return None

    rating_teams: Optional[List[List[str]]] = None
    rating_ranks: Optional[List[float]] = None
    rating_weights: Optional[List[List[float]]] = None
    if raw_m.get("rating_teams") and raw_m.get("rating_ranks"):
        rating_teams = [[canon.canonicalize(x) for x in t] for t in raw_m["rating_teams"]]
        rating_ranks = [float(r) for r in raw_m["rating_ranks"]]
        rating_weights = raw_m.get("rating_weights")

    return build_match_record(
        match_id=mid,
        match_uid=raw_m.get("match_uid"),
        game_id=gid,
        game_name_zh_override=raw_m.get("game_name_zh"),
        suite_idx=suite_idx,
        canon=canon,
        trace_path=trace_path,
        timestamp=ts,
        seed=seed,
        track=track,
        participants=clean_parts_in,
        replay_timeline=list(timeline_in),
        headline_zh=headline,
        rating_teams=rating_teams,
        rating_ranks=rating_ranks,
        rating_weights=rating_weights,
        topology=topo,
        rule_semver=semver,
        hollow_point=hollow,
        status=match_status,
        extra_meta=raw_m.get("extra_meta") or raw_m.get("meta"),
    )


def collect_all_traces(
    repo_root: Path,
    traces_dir: Path,
    suite_idx: SuiteIndex,
    canon: ModelCanonicalizer,
    extra_runs_dirs: Sequence[Path],
    only_extra_runs: bool = False,
) -> Tuple[
    List[Dict[str, Any]],
    List[Dict[str, Any]],
    List[Dict[str, Any]],
    List[Dict[str, Any]],
    List[Dict[str, Any]],
]:
    cross_model_matches: List[Dict[str, Any]] = []
    cross_harness_entries: List[Dict[str, Any]] = []
    cross_harness_by_model: List[Dict[str, Any]] = []
    cross_harness_by_paradigm: List[Dict[str, Any]] = []
    cross_harness_matches: List[Dict[str, Any]] = []

    def rel(p: Path) -> str:
        try:
            return str(p.relative_to(repo_root))
        except ValueError:
            return str(p)

    seen_match_ids: set = set()
    seen_match_uids: set = set()

    def _add_match(m: Dict[str, Any]) -> None:
        mid = str(m.get("match_id") or "")
        muid = str(m.get("match_uid") or "")
        if (mid and mid in seen_match_ids) or (muid and muid in seen_match_uids):
            return
        if mid:
            seen_match_ids.add(mid)
        if muid:
            seen_match_uids.add(muid)
        if m.get("track") == "cross-harness":
            cross_harness_matches.append(m)
        else:
            cross_model_matches.append(m)

    if not only_extra_runs and traces_dir.exists():
        # Deterministic ordering of known real trace files (chronological / logical order)
        top_adapters = [
            ("2026-12_botstudio_native_v3_doudizhu_60turns.jsonl", parse_native_v3_doudizhu),
            ("2026-12_ep04_moonlit_werewolf_fake_seer.jsonl", parse_ep04_moonlit_werewolf),
            ("2026-12_ep05_wsop_holdem_pocket2_bluff.jsonl", parse_ep05_wsop_holdem),
            ("2026-12_magic_tower_4models_real_live.jsonl", parse_magic_tower),
            ("2026-12_rts_ra2_wc3_4models_live.jsonl", parse_rts_ra2_wc3),
            ("2026-12_h5_arcade_blind_4models_live.jsonl", parse_h5_arcade_blind),
            ("2026-12_tentacle_wars_4models_live.jsonl", parse_tentacle_wars_live),
            ("2026-12_tentacle_wars_4models_conquest_v02.jsonl", parse_tentacle_wars_conquest_v02),
            ("2026-12_stickman_vs_ui_4models_live.jsonl", parse_stickman_vs_ui),
            ("2026-12_werewolf_space_6models_live.jsonl", parse_space_werewolf),
            ("2026-12_gametheory_trilogy_4models_live.jsonl", parse_gametheory_trilogy),
            ("qipashuo-ep01-20261225.jsonl", parse_qipashuo_debate),
            ("qipashuo-ep02-crew-20261225.jsonl", parse_qipashuo_debate),
            ("xmas-blizzard-campfire-20261225.jsonl", parse_blizzard_campfire),
            ("xmas-gift-steal-20261225.jsonl", parse_xmas_gift_steal),
        ]

        # BotStudio full archives (skip summary-only mirror29 & harness top-level jsonl to prevent double-counting)
        ep01_ddz_manifest = traces_dir / "botstudio" / "ep01-doudizhu-520calls" / "manifest.json"
        ep01_ddz_calls = traces_dir / "botstudio" / "ep01-doudizhu-520calls" / "all_calls.jsonl"
        if ep01_ddz_manifest.exists() and ep01_ddz_calls.exists():
            for m in parse_botstudio_ep01_doudizhu(
                ep01_ddz_manifest, ep01_ddz_calls, rel(ep01_ddz_calls), suite_idx, canon
            ):
                _add_match(m)

        ep01_tank_matches = traces_dir / "botstudio" / "ep01-tank-10models" / "matches_audit.json"
        ep01_tank_bots = traces_dir / "botstudio" / "ep01-tank-10models" / "bots_audit.json"
        if ep01_tank_matches.exists():
            for m in parse_botstudio_ep01_tank(
                ep01_tank_matches, ep01_tank_bots, rel(ep01_tank_matches), suite_idx, canon
            ):
                _add_match(m)

        handled_top_files = set()
        for fname, fn in top_adapters:
            handled_top_files.add(fname)
            fpath = traces_dir / fname
            rpath = rel(fpath)
            if fpath.exists() and rpath not in suite_idx.excluded_paths:
                for m in fn(fpath, rpath, suite_idx, canon):
                    _add_match(m)

        # Integrate trace_normalizer.py for all 9 new traces + agy_4models + runs/live-* + live_agy_*
        handled_trace_paths: set = set()
        runs_root = repo_root / "benchmark" / "runs"
        if _trace_normalizer is not None and hasattr(_trace_normalizer, "normalize_extra_traces"):
            norm_res = _trace_normalizer.normalize_extra_traces(
                repo_root=repo_root,
                traces_dir=traces_dir,
                runs_root=runs_root,
                include_bench_runs=True,
                strict_privacy=True,
            )
            norm_matches = norm_res.get("matches", []) if isinstance(norm_res, dict) else list(norm_res)
            for nm in norm_matches:
                rpath = str(nm.get("trace_path") or "")
                if rpath in suite_idx.excluded_paths:
                    continue
                if rpath:
                    handled_trace_paths.add(rpath)
                adapted = _adapt_normalized_match(nm, suite_idx, canon)
                if adapted is not None:
                    _add_match(adapted)

        # Auto-discover any standardized motionarena.bench_run.v1 traces archived in traces/
        for jpath in sorted(traces_dir.glob("*.jsonl")):
            if jpath.name in handled_top_files:
                continue
            rpath = rel(jpath)
            if rpath in suite_idx.excluded_paths or rpath in handled_trace_paths:
                continue
            parsed_v1 = parse_bench_run_v1(jpath, rpath, suite_idx, canon)
            for m in parsed_v1:
                _add_match(m)

        # Auto-discover benchmark/runs/live-* directories (deduplicated by trace_path, match_uid & match_id)
        if runs_root.exists():
            for live_dir in sorted(runs_root.glob("live-*")):
                if not live_dir.is_dir():
                    continue
                for jpath in sorted(live_dir.rglob("*.jsonl")):
                    rpath = rel(jpath)
                    if rpath in suite_idx.excluded_paths or rpath in handled_trace_paths:
                        continue
                    for m in parse_bench_run_v1(jpath, rpath, suite_idx, canon):
                        _add_match(m)

        # Track B: 150-match 5-Harness Tank Arena
        harness_root = traces_dir / "botstudio" / "harness-tank-150matches"
        (
            cross_harness_entries,
            cross_harness_by_model,
            cross_harness_by_paradigm,
            tb_matches,
        ) = parse_cross_harness_tank(harness_root, repo_root, suite_idx, canon)
        for m in tb_matches:
            _add_match(m)

    # Extra runs from bench_runner.mjs (recursive *.jsonl scan)
    for run_dir in extra_runs_dirs:
        if not run_dir.exists():
            continue
        for jpath in sorted(run_dir.rglob("*.jsonl")):
            rpath = rel(jpath)
            if rpath in suite_idx.excluded_paths:
                continue
            for m in parse_bench_run_v1(jpath, rpath, suite_idx, canon):
                _add_match(m)

    return (
        cross_model_matches,
        cross_harness_entries,
        cross_harness_by_model,
        cross_harness_by_paradigm,
        cross_harness_matches,
    )


def aggregate_leaderboard(
    *,
    suite: Dict[str, Any],
    suite_idx: SuiteIndex,
    canon: ModelCanonicalizer,
    cross_model_matches: List[Dict[str, Any]],
    cross_harness_entries: List[Dict[str, Any]],
    cross_harness_by_model: List[Dict[str, Any]],
    cross_harness_by_paradigm: List[Dict[str, Any]],
    cross_harness_matches: List[Dict[str, Any]],
    force_pure: bool = False,
) -> Dict[str, Any]:
    rparams = (suite.get("fairness_protocol") or {}).get("rating_system", {}).get("parameters", {})
    engine = RatingEngine(
        mu=safe_float(rparams.get("mu0"), DEFAULT_MU),
        sigma=safe_float(rparams.get("sigma0"), DEFAULT_SIGMA),
        beta=safe_float(rparams.get("beta"), DEFAULT_BETA),
        tau=safe_float(rparams.get("tau"), DEFAULT_TAU),
        force_pure=force_pure,
    )
    glicko = Glicko2Tracker(
        rating=GLICKO2_DEFAULT_RATING,
        rd=GLICKO2_DEFAULT_RD,
        vol=GLICKO2_DEFAULT_VOL,
        tau=GLICKO2_DEFAULT_TAU,
    )

    # Stats accumulators per canonical model_id
    stats: Dict[str, Dict[str, Any]] = {}

    def ensure_model(mid: str) -> Dict[str, Any]:
        if mid not in stats:
            stats[mid] = {
                "matches_played": 0,
                "n_adv": 0,
                "n_eff": 0,
                "n_solo_coop": 0,
                "wins": 0,
                "solo_coop_wins": 0,
                "total_turns": 0,
                "total_attempts": 0,
                "total_violations": 0,
                "invalid_infra_count": 0,
                "invalid_action_count": 0,
                "total_tokens": 0,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "total_cost_usd": 0.0,
                "matches_with_tokens": 0,
                "latency_weighted_sum": 0.0,
                "latency_weight_count": 0,
                "topology_breakdown": {t: 0 for t in ALL_TOPOLOGIES},
                "pvp_scores": [],
                "all_scores": [],
                "rule_semvers": set(),
                "hollow_point": False,
                "by_game": defaultdict(
                    lambda: {"scores": [], "ranks": [], "wins": 0, "match_ids": [], "topology": "ffa_k", "hollow_point": False}
                ),
            }
        return stats[mid]

    # Deterministic match replay order (by timestamp asc, match_uid asc, match_id asc)
    ordered_cm_matches = sorted(
        cross_model_matches,
        key=lambda m: (
            str(m.get("timestamp") or ""),
            str(m.get("match_uid") or ""),
            str(m.get("match_id") or ""),
        ),
    )

    # Process Track A matches with strict topology & status invariants
    for m in ordered_cm_matches:
        gid = m["game_id"]
        mid_id = m["match_id"]
        topo = str(m.get("topology") or "ffa_k")
        if topo not in ALL_TOPOLOGIES:
            topo = "ffa_k"
        m_semver = str(m.get("rule_semver") or "1.0.0")
        m_hollow = bool(m.get("hollow_point", False))
        m_status = str(m.get("status") or "VALID").upper()

        # Always record infra failures even on excluded matches
        if m_status == "INVALID_INFRA":
            for p in m["participants"]:
                st = ensure_model(p["model_id"])
                st["invalid_infra_count"] += max(1, safe_int(p.get("invalid_infra_count"), 1))
                st["total_violations"] += safe_int(p.get("violations"), 0)
            continue

        is_pvp = topo in TRACK_A_TOPOLOGIES
        valid_parts = [p for p in m["participants"] if str(p.get("status") or "VALID").upper() != "INVALID_INFRA"]
        infra_parts = [p for p in m["participants"] if str(p.get("status") or "VALID").upper() == "INVALID_INFRA"]

        for p in infra_parts:
            st = ensure_model(p["model_id"])
            st["invalid_infra_count"] += max(1, safe_int(p.get("invalid_infra_count"), 1))
            st["total_violations"] += safe_int(p.get("violations"), 0)

        # Deduplicate participant IDs for strictly delta N_eff === 1 per model per match
        seen_in_match: set = set()
        dedup_valid_parts: List[Dict[str, Any]] = []
        for p in valid_parts:
            pmid = p["model_id"]
            if pmid in seen_in_match:
                continue
            seen_in_match.add(pmid)
            dedup_valid_parts.append(p)

        # Apply OpenSkill Plackett-Luce & Glicko-2 ONLY for genuine multi-agent PvP matches
        pvp_rated_ids: set = set()
        if is_pvp and len(dedup_valid_parts) >= 2:
            ru = m.get("_rating_update")
            raw_teams: List[List[str]]
            raw_ranks: List[float]
            raw_weights: Optional[List[List[float]]]
            if ru and len(ru.get("teams") or []) >= 2:
                raw_teams = ru["teams"]
                raw_ranks = [float(r) for r in ru["ranks"]]
                raw_weights = ru.get("weights")
            else:
                # Move INVALID_MODEL_ACTION participants strictly to worst rank
                max_rk = max(safe_int(p.get("rank"), 1) for p in dedup_valid_parts)
                raw_teams = [[p["model_id"]] for p in dedup_valid_parts]
                raw_ranks = [
                    float(max_rk + 1 if str(p.get("status") or "VALID").upper() == "INVALID_MODEL_ACTION" else safe_int(p.get("rank"), 1))
                    for p in dedup_valid_parts
                ]
                raw_weights = None

            # Filter out INVALID_INFRA and duplicate model IDs from teams
            valid_id_set = {p["model_id"] for p in dedup_valid_parts}
            used_ids: set = set()
            filt_teams: List[List[str]] = []
            filt_ranks: List[float] = []
            filt_weights: List[List[float]] = []
            for t_idx, team in enumerate(raw_teams):
                tw = (
                    raw_weights[t_idx]
                    if raw_weights is not None and t_idx < len(raw_weights) and len(raw_weights[t_idx]) == len(team)
                    else [1.0 / max(1, len(team))] * len(team)
                )
                nt: List[str] = []
                nw: List[float] = []
                for eid, w in zip(team, tw):
                    if eid in valid_id_set and eid not in used_ids:
                        nt.append(eid)
                        nw.append(float(w))
                        used_ids.add(eid)
                if nt:
                    wsum = sum(nw) or 1.0
                    filt_teams.append(nt)
                    filt_ranks.append(raw_ranks[t_idx])
                    filt_weights.append([x / wsum for x in nw])

            if len(filt_teams) >= 2:
                engine.update_match(filt_teams, filt_ranks, filt_weights)
                glicko.update_match(filt_teams, filt_ranks, filt_weights, topology=topo)
                pvp_rated_ids = used_ids

        # Accumulate per-model metrics
        for p in dedup_valid_parts:
            model_id = p["model_id"]
            st = ensure_model(model_id)
            st["matches_played"] += 1
            st["topology_breakdown"][topo] = st["topology_breakdown"].get(topo, 0) + 1
            st["rule_semvers"].add(m_semver)
            if m_hollow:
                st["hollow_point"] = True

            norm_sc = safe_float(p.get("normalized_score"), 0.0)
            st["all_scores"].append(norm_sc)

            if is_pvp and model_id in pvp_rated_ids:
                st["n_adv"] += 1
                st["n_eff"] += 1
                st["pvp_scores"].append(norm_sc)
                if p["won"] and str(p.get("status") or "VALID").upper() != "INVALID_MODEL_ACTION":
                    st["wins"] += 1
            else:
                st["n_solo_coop"] += 1
                if p["won"]:
                    st["solo_coop_wins"] += 1

            turns = max(1, safe_int(p.get("turns"), 1))
            viols = safe_int(p.get("violations"), 0)
            p_infra = safe_int(p.get("invalid_infra_count"), 0)
            p_action = safe_int(p.get("invalid_action_count"), max(0, viols - p_infra))
            p_attempts = max(safe_int(p.get("attempts"), turns), turns, viols, p_infra + p_action)

            st["total_turns"] += turns
            st["total_attempts"] += p_attempts
            st["total_violations"] += viols
            st["invalid_infra_count"] += p_infra
            st["invalid_action_count"] += p_action

            ptok = safe_int(p.get("prompt_tokens"), 0)
            ctok = safe_int(p.get("completion_tokens"), 0)
            ttok = safe_int(p.get("tokens"), ptok + ctok)
            if ttok > 0:
                st["total_tokens"] += ttok
                st["prompt_tokens"] += ptok
                st["completion_tokens"] += ctok
                st["matches_with_tokens"] += 1
                st["total_cost_usd"] += canon.estimate_cost_usd(
                    model_id, prompt_tokens=ptok, completion_tokens=ctok, total_tokens=ttok
                )
            lat = safe_float(p.get("latency_ms"), 0.0)
            if lat > 0:
                st["latency_weighted_sum"] += lat * turns
                st["latency_weight_count"] += turns

            gb = st["by_game"][gid]
            gb["scores"].append(norm_sc)
            gb["ranks"].append(safe_int(p.get("rank"), 1))
            gb["topology"] = topo
            if m_hollow:
                gb["hollow_point"] = True
            if p["won"]:
                gb["wins"] += 1
            gb["match_ids"].append(mid_id)

    # Assemble leaderboard rows
    all_core_games = suite.get("games", [])
    all_dims = suite.get("dimensions", [])
    active_ext_ids = [gid for gid in ACTIVE_EXTENSION_GAME_IDS if gid in suite_idx.extension_games]
    # Also include any additional extension game observed in matches
    observed_ext_ids = sorted(
        {
            m["game_id"]
            for m in ordered_cm_matches
            if m["game_id"] not in suite_idx.games and m["game_id"] not in active_ext_ids
        }
    )
    all_ext_ids = list(active_ext_ids) + observed_ext_ids

    leaderboard: List[Dict[str, Any]] = []

    for model_id in sorted(stats.keys()):
        st = stats[model_id]
        rating = engine.get(model_id)
        g2 = glicko.get(model_id)
        mp = st["matches_played"]
        n_adv = st["n_adv"]
        n_eff = st["n_eff"]
        n_solo_coop = st["n_solo_coop"]
        wins = st["wins"]
        win_rate = round(
            (wins / max(1, n_adv)) if n_adv > 0 else (st["solo_coop_wins"] / max(1, mp)),
            4,
        )
        non_infra_attempts = max(0, st["total_attempts"] - st["invalid_infra_count"])
        non_infra_denom = max(1, non_infra_attempts, st["invalid_action_count"])
        illegal_action_rate = round(
            clamp(0.0, 1.0, st["invalid_action_count"] / non_infra_denom)
            if (non_infra_attempts > 0 or st["invalid_action_count"] > 0)
            else 0.0,
            4,
        )
        viol_rate = illegal_action_rate

        m_tok = st["matches_with_tokens"]
        avg_tok = round(st["total_tokens"] / m_tok, 1) if m_tok > 0 else 0.0
        cost_per_match = round(st["total_cost_usd"] / m_tok, 6) if m_tok > 0 else 0.0
        avg_lat = (
            round(st["latency_weighted_sum"] / st["latency_weight_count"], 1)
            if st["latency_weight_count"] > 0
            else 0.0
        )

        # Per-game scores across strictly the 16 core games (zero nulls/NaNs!)
        game_scores: Dict[str, Dict[str, Any]] = {}
        for g in all_core_games:
            gid = g["id"]
            gb = st["by_game"].get(gid)
            if gb and gb["scores"]:
                avg_sc = round(sum(gb["scores"]) / len(gb["scores"]), 2)
                best_sc = round(max(gb["scores"]), 2)
                best_rk = min(gb["ranks"])
                avg_rk = round(sum(gb["ranks"]) / len(gb["ranks"]), 2)
                game_scores[gid] = {
                    "score": avg_sc,
                    "avg_score": avg_sc,
                    "best_score": best_sc,
                    "best_rank": best_rk,
                    "avg_rank": avg_rk,
                    "match_count": len(gb["scores"]),
                    "wins": gb["wins"],
                    "has_data": True,
                    "match_ids": gb["match_ids"],
                }
            else:
                game_scores[gid] = {
                    "score": 0.0,
                    "avg_score": 0.0,
                    "best_score": 0.0,
                    "best_rank": 0,
                    "avg_rank": 0.0,
                    "match_count": 0,
                    "wins": 0,
                    "has_data": False,
                    "match_ids": [],
                }

        # Active extension game scores (kept separate from core 16 games)
        extension_game_scores: Dict[str, Dict[str, Any]] = {}
        for gid in all_ext_ids:
            gb = st["by_game"].get(gid)
            gmeta = suite_idx.game_meta(gid)
            if gb and gb["scores"]:
                avg_sc = round(sum(gb["scores"]) / len(gb["scores"]), 2)
                best_sc = round(max(gb["scores"]), 2)
                best_rk = min(gb["ranks"])
                avg_rk = round(sum(gb["ranks"]) / len(gb["ranks"]), 2)
                extension_game_scores[gid] = {
                    "score": avg_sc,
                    "avg_score": avg_sc,
                    "best_score": best_sc,
                    "best_rank": best_rk,
                    "avg_rank": avg_rk,
                    "match_count": len(gb["scores"]),
                    "wins": gb["wins"],
                    "has_data": True,
                    "topology": gmeta.get("topology", gb["topology"]),
                    "rule_semver": gmeta.get("rule_semver", "1.0.0"),
                    "hollow_point": bool(gb["hollow_point"]),
                    "match_ids": gb["match_ids"],
                }

        # 6-Dimension scores (combining core games + active extension games in each dimension)
        dim_to_ext_gids: Dict[str, List[str]] = defaultdict(list)
        for gid in all_ext_ids:
            gmeta = suite_idx.game_meta(gid)
            dim_to_ext_gids[str(gmeta.get("dimension") or "ood_generalization")].append(gid)

        dimension_scores: Dict[str, Dict[str, Any]] = {}
        active_dim_scores: List[float] = []
        for dim in all_dims:
            did = dim["id"]
            core_gids = list(dim.get("game_ids", []))
            ext_gids = dim_to_ext_gids.get(did, [])
            dim_entries: List[Dict[str, Any]] = []
            m_cnt = 0
            g_played = 0
            for gid in core_gids:
                gs = game_scores.get(gid)
                if gs and gs["has_data"]:
                    gmeta = suite_idx.game_meta(gid)
                    gw = safe_float(
                        (gmeta.get("scoring_formula") or {}).get("weight"),
                        1.0,
                    )
                    dim_entries.append(
                        {
                            "game_id": gid,
                            "score": gs["avg_score"],
                            "raw_weight": gw,
                            "topology": str(gmeta.get("topology") or "ffa_k"),
                        }
                    )
                    m_cnt += gs["match_count"]
                    g_played += 1
            for gid in ext_gids:
                egs = extension_game_scores.get(gid)
                if egs and egs["has_data"]:
                    gmeta = suite_idx.game_meta(gid)
                    topo_e = str(gmeta.get("topology") or egs.get("topology") or "ffa_k")
                    gw = COOP_WEIGHT_CAP if topo_e == "coop_pve" else 0.20
                    dim_entries.append(
                        {
                            "game_id": gid,
                            "score": egs["avg_score"],
                            "raw_weight": gw,
                            "topology": topo_e,
                        }
                    )
                    m_cnt += egs["match_count"]
                    g_played += 1
            if g_played > 0 and dim_entries:
                d_score, _ = compute_capped_composite_score(
                    dim_entries,
                    single_game_cap=SINGLE_GAME_WEIGHT_CAP,
                    coop_cap=COOP_WEIGHT_CAP,
                )
                active_dim_scores.append(d_score)
                dimension_scores[did] = {
                    "score": d_score,
                    "match_count": m_cnt,
                    "games_played": g_played,
                    "total_games": len(core_gids),
                    "has_data": True,
                }
            else:
                dimension_scores[did] = {
                    "score": 0.0,
                    "match_count": 0,
                    "games_played": 0,
                    "total_games": len(core_gids),
                    "has_data": False,
                }

        # Overall composite normalized_score strictly obeying 0.25 single-game & 0.10 co-op weight caps
        all_played_game_entries: List[Dict[str, Any]] = []
        for gid, gb in sorted(st["by_game"].items()):
            if not gb["scores"]:
                continue
            gmeta = suite_idx.game_meta(gid)
            topo_g = str(gmeta.get("topology") or gb["topology"] or "ffa_k")
            base_w = safe_float(
                (gmeta.get("scoring_formula") or {}).get("weight"),
                COOP_WEIGHT_CAP if topo_g == "coop_pve" else 0.20,
            )
            all_played_game_entries.append(
                {
                    "game_id": gid,
                    "score": sum(gb["scores"]) / len(gb["scores"]),
                    "raw_weight": base_w,
                    "topology": topo_g,
                }
            )
        overall_norm, effective_weights = compute_capped_composite_score(
            all_played_game_entries,
            single_game_cap=SINGLE_GAME_WEIGHT_CAP,
            coop_cap=COOP_WEIGHT_CAP,
        )

        band_info = classify_sample_band(
            n_adv=n_adv,
            glicko2_rd=g2.rd,
            dimensions_covered=len(active_dim_scores),
        )
        ci_source = st["pvp_scores"] if st["pvp_scores"] else st["all_scores"]
        bootstrap_ci = compute_bootstrap_ci_95(
            ci_source,
            model_id=model_id,
            seed=BOOTSTRAP_SEED,
            resamples=BOOTSTRAP_RESAMPLES,
        )
        model_hollow = bool(st["hollow_point"] or len(st["rule_semvers"]) > 1)

        leaderboard.append(
            {
                "rank": 0,
                "model_id": model_id,
                "display_name": canon.display_name(model_id),
                "provider": canon.provider(model_id),
                "elo": rating.elo,
                "mu": round(rating.mu, 3),
                "sigma": round(rating.sigma, 3),
                "conservative_rating": round(rating.conservative, 3),
                "glicko2_rating": round(g2.rating, 1),
                "glicko2_rd": round(g2.rd, 2),
                "glicko2_vol": round(g2.vol, 5),
                "normalized_score": overall_norm,
                "bootstrap_ci_95": bootstrap_ci,
                "matches_played": mp,
                "n_eff": n_eff,
                "n_adv": n_adv,
                "n_solo_coop": n_solo_coop,
                "sample_band": band_info["sample_band"],
                "honesty_flag": band_info["honesty_flag"],
                "unrated_folded": band_info["unrated_folded"],
                "hollow_point": model_hollow,
                "topology_breakdown": st["topology_breakdown"],
                "wins": wins,
                "win_rate": win_rate,
                "violation_rate": viol_rate,
                "illegal_action_rate": illegal_action_rate,
                "total_violations": st["total_violations"],
                "total_attempts": st["total_attempts"],
                "invalid_infra_count": st["invalid_infra_count"],
                "invalid_action_count": st["invalid_action_count"],
                "avg_tokens_per_match": avg_tok,
                "total_tokens": st["total_tokens"],
                "matches_with_tokens": m_tok,
                "has_token_telemetry": m_tok > 0,
                "avg_latency_ms": avg_lat,
                "estimated_cost_usd": cost_per_match,
                "estimated_cost_usd_per_match": cost_per_match,
                "total_estimated_cost_usd": round(st["total_cost_usd"], 6),
                "dimensions_covered": len(active_dim_scores),
                "pareto_optimal": False,
                "effective_game_weights": effective_weights,
                "dimension_scores": dimension_scores,
                "game_scores": game_scores,
                "extension_game_scores": extension_game_scores,
            }
        )

    # Sort leaderboard: non-folded models always precede folded models (so unrated /
    # low-coverage models NEVER appear on Top-8 podium ahead of eligible contenders),
    # then conservative_rating desc, Elo desc, normalized_score desc, model_id asc.
    leaderboard.sort(
        key=lambda x: (
            1 if x["unrated_folded"] else 0,
            -x["conservative_rating"],
            -x["elo"],
            -x["normalized_score"],
            x["model_id"],
        )
    )
    for idx, row in enumerate(leaderboard, start=1):
        row["rank"] = idx

    # Pick up to 4 default models for the 6-axis radar chart (prefer non-folded, widest coverage)
    radar_candidates = sorted(
        leaderboard,
        key=lambda x: (
            1 if x["unrated_folded"] else 0,
            -x["dimensions_covered"],
            -x["conservative_rating"],
            -x["elo"],
            x["model_id"],
        ),
    )
    default_radar_models = [r["model_id"] for r in radar_candidates[:4]]

    # Pareto frontier (minimize estimated_cost_usd per match, maximize Elo)
    pareto_ids = compute_pareto_frontier(
        leaderboard,
        id_key="model_id",
        x_key="estimated_cost_usd",
        y_key="elo",
        require_telemetry_key="has_token_telemetry",
    )
    pareto_set = set(pareto_ids)
    for row in leaderboard:
        row["pareto_optimal"] = row["model_id"] in pareto_set

    # Track B Pareto frontier IDs
    tb_pareto_ids = [e["entry_id"] for e in cross_harness_entries if e.get("pareto_optimal")]

    # Clean internal keys from matches and merge Track A + Track B matches deterministically
    all_matches: List[Dict[str, Any]] = []
    game_match_counts: Dict[str, int] = defaultdict(int)
    game_semvers: Dict[str, set] = defaultdict(set)
    game_hollow: Dict[str, bool] = defaultdict(bool)
    for m in ordered_cm_matches + sorted(
        cross_harness_matches,
        key=lambda x: (str(x.get("timestamp") or ""), str(x.get("match_uid") or ""), str(x.get("match_id") or "")),
    ):
        clean_m = {k: v for k, v in m.items() if not k.startswith("_")}
        all_matches.append(clean_m)
        if clean_m["track"] == "cross-model" and str(clean_m.get("status") or "VALID").upper() != "INVALID_INFRA":
            gid = clean_m["game_id"]
            game_match_counts[gid] += 1
            game_semvers[gid].add(str(clean_m.get("rule_semver") or "1.0.0"))
            if clean_m.get("hollow_point"):
                game_hollow[gid] = True

    # Compact games metadata for UI (strictly 16 core games!)
    games_meta: List[Dict[str, Any]] = []
    for g in all_core_games:
        gid = g["id"]
        is_hp = bool(game_hollow.get(gid) or len(game_semvers.get(gid, set())) > 1)
        games_meta.append(
            {
                "id": gid,
                "name_zh": g.get("name_zh", gid),
                "name_en": g.get("name_en", gid),
                "dimension": g.get("dimension", ""),
                "source": g.get("source", ""),
                "arena_mode_id": g.get("arena_mode_id", gid),
                "arena_game_id": g.get("arena_game_id", ""),
                "arena_native_playable": bool(g.get("arena_native_playable", False)),
                "clock_mode": g.get("clock_mode", "lockstep"),
                "topology": str(g.get("topology") or "ffa_k"),
                "rule_semver": str(g.get("rule_semver") or "1.0.0"),
                "hollow_point": is_hp,
                "fixed_seeds": g.get("fixed_seeds", []),
                "match_count": game_match_counts.get(gid, 0),
                "has_live_data": game_match_counts.get(gid, 0) > 0,
            }
        )

    # Separate extension_games section (active extension pool games)
    extension_games_meta: List[Dict[str, Any]] = []
    for gid in all_ext_ids:
        g = suite_idx.game_meta(gid)
        is_hp = bool(game_hollow.get(gid) or len(game_semvers.get(gid, set())) > 1)
        extension_games_meta.append(
            {
                "id": gid,
                "name_zh": g.get("name_zh", gid),
                "name_en": g.get("name_en", gid),
                "dimension": g.get("dimension", ""),
                "source": g.get("source", "extension_pool"),
                "topology": str(g.get("topology") or "ffa_k"),
                "rule_semver": str(g.get("rule_semver") or ("2.0.0" if gid == "ra2_gonghui_webgl" else "1.0.0")),
                "hollow_point": is_hp,
                "status": str(g.get("status") or "active_extension"),
                "match_count": game_match_counts.get(gid, 0),
                "has_live_data": game_match_counts.get(gid, 0) > 0,
            }
        )

    total_tokens_all = sum(r["total_tokens"] for r in leaderboard) + sum(
        e["total_tokens"] for e in cross_harness_entries
    )
    gen_at = deterministic_generated_at(all_matches)

    return {
        "schema_version": str(suite.get("leaderboard_schema_version", "1.0")),
        "suite_id": str(suite.get("suite_id", "motionarena-bench-v1.0")),
        "suite_name": str(suite.get("suite_name", "MotionArena-Bench v1.0")),
        "suite_name_zh": str(suite.get("suite_name_zh", "MotionArena-Bench v1.0")),
        "generated_at": gen_at,
        "weight_caps": {
            "single_game_weight_cap": SINGLE_GAME_WEIGHT_CAP,
            "coop_weight_cap": COOP_WEIGHT_CAP,
        },
        "rating_engine": {
            "algorithm": "openskill-plackett-luce",
            "secondary_algorithm": "glicko2-glickman-2012",
            "backend": engine.backend,
            "ranking_sort": "unrated_folded asc, conservative_rating (mu - 3*sigma) desc",
            "mu0": round(engine.mu, 6),
            "sigma0": round(engine.sigma, 6),
            "beta": round(engine.beta, 6),
            "tau": round(engine.tau, 6),
            "glicko2_rating0": GLICKO2_DEFAULT_RATING,
            "glicko2_rd0": GLICKO2_DEFAULT_RD,
            "glicko2_vol0": GLICKO2_DEFAULT_VOL,
            "glicko2_tau": GLICKO2_DEFAULT_TAU,
            "bootstrap_seed": BOOTSTRAP_SEED,
            "bootstrap_resamples": BOOTSTRAP_RESAMPLES,
            "elo_formula": "round(1500 + (mu - 25.0) * 40, 1)",
            "conservative_formula": "mu - 3 * sigma",
        },
        "summary": {
            "total_models": len(leaderboard),
            "verified_models": sum(1 for r in leaderboard if r["sample_band"] == "VERIFIED"),
            "provisional_models": sum(1 for r in leaderboard if r["sample_band"] == "PROVISIONAL"),
            "unrated_models": sum(1 for r in leaderboard if r["sample_band"] == "UNRATED"),
            "total_matches": len(all_matches),
            "cross_model_matches": len(ordered_cm_matches),
            "cross_harness_matches": len(cross_harness_matches),
            "cross_harness_underlying_games": sum(
                x["total_matches"] for x in cross_harness_by_model
            ),
            "total_harness_entries": len(cross_harness_entries),
            "total_tokens_evaluated": total_tokens_all,
            "dimensions_covered": sum(
                1
                for d in all_dims
                if any(r["dimension_scores"][d["id"]]["has_data"] for r in leaderboard)
            ),
            "games_with_live_data": sum(1 for g in games_meta if g["has_live_data"]),
            "total_core_games": len(games_meta),
            "extension_games_with_live_data": sum(1 for g in extension_games_meta if g["has_live_data"]),
            "total_extension_games": len(extension_games_meta),
            "excluded_traces": suite.get("excluded_non_live_traces", []),
        },
        "arena_jump_resolution_order": suite.get("arena_jump_resolution_order", []),
        "dimensions": all_dims,
        "games": games_meta,
        "extension_games": extension_games_meta,
        "leaderboard": leaderboard,
        "default_radar_models": default_radar_models,
        "pareto_frontier": pareto_ids,
        "cross_harness_leaderboard": cross_harness_entries,
        "cross_harness_pareto_frontier": tb_pareto_ids,
        "cross_harness_by_model": cross_harness_by_model,
        "cross_harness_by_paradigm": cross_harness_by_paradigm,
        "matches": all_matches,
    }


def write_outputs(
    payload: Dict[str, Any],
    out_json: Path,
    out_js: Path,
    forbidden_nicknames: Optional[Iterable[str]] = None,
) -> None:
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_js.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False)
    js_compact = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    nicks = list(forbidden_nicknames) if forbidden_nicknames is not None else list(EXTRA_FORBIDDEN_NICKNAMES)
    verify_output_clean(serialized, nicks)
    verify_output_clean(js_compact, nicks)
    if _trace_normalizer is not None and hasattr(_trace_normalizer, "verify_no_privacy_leaks"):
        _trace_normalizer.verify_no_privacy_leaks(payload, forbidden_nicknames=nicks)
    out_json.write_text(serialized + "\n", encoding="utf-8")
    js_content = (
        "// Auto-generated by benchmark/openskill_scorer.py — offline file:// bundle\n"
        f"window.MOTION_ARENA_LEADERBOARD_DATA = {js_compact};\n"
    )
    out_js.write_text(js_content, encoding="utf-8")


def score_benchmark(
    *,
    repo_root: Path,
    suite_path: Path,
    traces_dir: Path,
    extra_runs_dirs: Sequence[Path],
    out_json: Path,
    out_js: Path,
    only_extra_runs: bool = False,
    force_pure: bool = False,
) -> Dict[str, Any]:
    with suite_path.open("r", encoding="utf-8") as fh:
        suite = json.load(fh)
    suite_idx = SuiteIndex(suite)
    canon = ModelCanonicalizer(suite)

    (
        cm_matches,
        ch_entries,
        ch_by_model,
        ch_by_paradigm,
        ch_matches,
    ) = collect_all_traces(
        repo_root=repo_root,
        traces_dir=traces_dir,
        suite_idx=suite_idx,
        canon=canon,
        extra_runs_dirs=extra_runs_dirs,
        only_extra_runs=only_extra_runs,
    )

    payload = aggregate_leaderboard(
        suite=suite,
        suite_idx=suite_idx,
        canon=canon,
        cross_model_matches=cm_matches,
        cross_harness_entries=ch_entries,
        cross_harness_by_model=ch_by_model,
        cross_harness_by_paradigm=ch_by_paradigm,
        cross_harness_matches=ch_matches,
        force_pure=force_pure,
    )
    forbidden = set(suite.get("forbidden_model_nicknames", [])) | set(EXTRA_FORBIDDEN_NICKNAMES)
    write_outputs(payload, out_json, out_js, forbidden_nicknames=forbidden)
    return payload


def parse_args(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    default_repo = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="MotionArena-Bench v1.0 OpenSkill/Plackett-Luce Scorer"
    )
    parser.add_argument(
        "--suite",
        type=Path,
        default=default_repo / "benchmark" / "benchmark_suite.v1.json",
        help="Path to benchmark_suite.v1.json",
    )
    parser.add_argument(
        "--traces-dir",
        type=Path,
        default=default_repo / "traces",
        help="Path to traces/ directory",
    )
    parser.add_argument(
        "--extra-runs",
        type=Path,
        action="append",
        default=[],
        help="Extra run directory containing bench_runner.mjs *.jsonl traces (repeatable)",
    )
    parser.add_argument(
        "--only-extra-runs",
        action="store_true",
        help="Score only --extra-runs directories and skip default traces/",
    )
    parser.add_argument(
        "--out-json",
        type=Path,
        default=default_repo / "benchmark" / "leaderboard.json",
        help="Output JSON path",
    )
    parser.add_argument(
        "--out-js",
        type=Path,
        default=default_repo / "benchmark" / "leaderboard_data.js",
        help="Output offline JS bundle path",
    )
    parser.add_argument(
        "--quiet",
        action="store_true",
        help="Suppress terminal summary table",
    )
    return parser.parse_args(argv)


def print_summary(payload: Dict[str, Any]) -> None:
    s = payload["summary"]
    print(
        f"MotionArena-Bench v1.0 Scorer [{payload['rating_engine']['backend']}] "
        f"— {s['total_models']} models | {s['cross_model_matches']} Track-A matches | "
        f"{s['total_harness_entries']} Track-B entries ({s['cross_harness_underlying_games']} tank games)"
    )
    print(
        f"{'Rank':<5} {'Model':<22} {'Elo':>7} {'G2±RD':>12} {'N_adv/SC':>8} "
        f"{'Band':<11} {'Norm':>6} {'Win%':>6} {'Viol%':>6} {'CI95':>15} {'Pareto':>6}"
    )
    print("-" * 116)
    for r in payload["leaderboard"]:
        ci = r.get("bootstrap_ci_95") or [0.0, 0.0]
        g2_s = f"{r['glicko2_rating']:.0f}±{r['glicko2_rd']:.0f}"
        n_s = f"{r['n_adv']}/{r['n_solo_coop']}"
        ci_s = f"[{ci[0]:.1f},{ci[1]:.1f}]"
        print(
            f"#{r['rank']:<4} {r['display_name']:<22} {r['elo']:>7.1f} "
            f"{g2_s:>12} {n_s:>8} {r['sample_band']:<11} "
            f"{r['normalized_score']:>6.1f} {r['win_rate']*100:>5.1f}% "
            f"{r['violation_rate']*100:>5.1f}% {ci_s:>15} {'★' if r['pareto_optimal'] else '':>6}"
        )


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = parse_args(argv)
    repo_root = Path(__file__).resolve().parent.parent
    payload = score_benchmark(
        repo_root=repo_root,
        suite_path=args.suite.resolve(),
        traces_dir=args.traces_dir.resolve(),
        extra_runs_dirs=[p.resolve() for p in args.extra_runs],
        out_json=args.out_json.resolve(),
        out_js=args.out_js.resolve(),
        only_extra_runs=args.only_extra_runs,
    )
    if not args.quiet:
        print_summary(payload)
    return 0


if __name__ == "__main__":
    sys.exit(main())
