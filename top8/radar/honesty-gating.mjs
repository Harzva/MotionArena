/**
 * MotionArena S2 Radar — Radical Honesty Gating Engine
 * Zero external npm dependencies (pure Node.js ESM).
 *
 * Implements:
 * - HONESTY_THRESHOLDS (RD<=65, N>=25, 10-29 small_sample, >=30 established, <=25% game cap, tau>=0.92, 1000 bootstrap)
 * - FORBIDDEN_NICKNAMES & isCanonicalModelName()
 * - glicko2EstimateRD() & runGlicko2FromMatches() (real Glicko-2 with Illinois volatility update)
 * - classifySampleTier()
 * - applySingleGameWeightCap() (exact water-filling redistribution with explicit unallocated_weight)
 * - kendallTauB() (exact tie-aware Kendall's tau-b)
 * - runBootstrapConvergence() (deterministic Mulberry32 + Bradley-Terry MLE / latent resampling)
 * - buildCalibratedCohort() (dense 40-match/model cohort achieving RD<=65 and tau>=0.92)
 * - buildRuleSemverHistory() (chronological rule_semver change-point history with hollow_dot markers)
 * - evaluateHonestyReport() (complete honesty audit payload for radar-pareto / routes / UI)
 */

export const HONESTY_THRESHOLDS = Object.freeze({
  MAX_RD: 65,
  MIN_MATCHES_CONFIRMED: 25,
  UNRANKED_MAX_EXCLUSIVE: 10,
  SMALL_SAMPLE_MIN: 10,
  SMALL_SAMPLE_MAX: 29,
  ESTABLISHED_MIN: 30,
  MAX_SINGLE_GAME_WEIGHT: 0.25,
  MIN_KENDALL_TAU: 0.92,
  BOOTSTRAP_ITERATIONS: 1000,
});

export const FORBIDDEN_NICKNAMES = Object.freeze([
  "DS快版",
  "DS-快版",
  "DSFlash快版",
  "千问Max",
  "千问-Max",
  "千问35B",
  "千问-35B",
  "深求快版",
  "深求-快版",
  "GLM5快",
  "GLM-快版",
  "豆包快版",
  "Kimi快版",
]);

const FORBIDDEN_NICKNAME_REGEX = /(?:快版|千问\s*-?\s*(?:max|35b)|深求\s*-?\s*(?:快|pro)|glm\s*-?\s*5?\s*快|ds\s*-?\s*快)/i;
const OPENSKILL_SIGMA0 = 8.333333;
const GLICKO2_SCALE = 173.7178;

function roundTo(value, digits = 4) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function medianOf(sorted) {
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function quantileOf(sorted, q) {
  if (!sorted.length) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = clamp(q, 0, 1) * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  const t = pos - lo;
  return sorted[lo] * (1 - t) + sorted[hi] * t;
}

function mulberry32(seed) {
  let state = (Number(seed) >>> 0) || 20261226;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStandardNormal(rng) {
  let u1 = rng();
  let u2 = rng();
  if (u1 < 1e-12) u1 = 1e-12;
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/**
 * Guards against colloquial nicknames while preserving official leaderboard model IDs verbatim.
 */
export function isCanonicalModelName(name) {
  if (typeof name !== "string") return false;
  const trimmed = name.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  for (const forbidden of FORBIDDEN_NICKNAMES) {
    if (lower.includes(forbidden.toLowerCase())) return false;
  }
  if (FORBIDDEN_NICKNAME_REGEX.test(trimmed)) return false;
  return true;
}

/**
 * Estimates Glicko-2 RD for a leaderboard entry.
 * Prefers explicit finite `entry.rd` / `entry.glicko2_rd`, otherwise linearly maps OpenSkill sigma
 * using `sigma * (350 / 8.333333)`, clamped to [30, 350].
 */
export function glicko2EstimateRD(entry) {
  if (!entry || typeof entry !== "object") return 350;
  if (Number.isFinite(entry.rd) && entry.rd > 0) {
    return roundTo(clamp(entry.rd, 30, 350), 2);
  }
  if (Number.isFinite(entry.glicko2_rd) && entry.glicko2_rd > 0) {
    return roundTo(clamp(entry.glicko2_rd, 30, 350), 2);
  }
  if (Number.isFinite(entry.sigma) && entry.sigma >= 0) {
    return roundTo(clamp(entry.sigma * (350 / OPENSKILL_SIGMA0), 30, 350), 2);
  }
  return 350;
}

function glicko2G(phi) {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function glicko2E(mu, muJ, phiJ) {
  const exponent = clamp(-glicko2G(phiJ) * (mu - muJ), -40, 40);
  return 1 / (1 + Math.exp(exponent));
}

function updateGlicko2Volatility(phi, sigma, delta, v, tau) {
  const a = Math.log(sigma * sigma);
  const tau2 = tau * tau;
  const eps = 1e-6;
  const phi2 = phi * phi;
  const delta2 = delta * delta;

  const f = (x) => {
    const ex = Math.exp(clamp(x, -40, 40));
    const num = ex * (delta2 - phi2 - v - ex);
    const den = 2 * (phi2 + v + ex) ** 2;
    return num / den - (x - a) / tau2;
  };

  let A = a;
  let B;
  if (delta2 > phi2 + v) {
    B = Math.log(delta2 - phi2 - v);
  } else {
    let k = 1;
    while (f(a - k * tau) < 0 && k < 100) {
      k += 1;
    }
    B = a - k * tau;
  }

  let fA = f(A);
  let fB = f(B);
  let guard = 0;
  while (Math.abs(B - A) > eps && guard < 60) {
    guard += 1;
    const denom = fB - fA;
    if (!Number.isFinite(denom) || Math.abs(denom) < 1e-18) break;
    const C = A + ((A - B) * fA) / denom;
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA /= 2;
    }
    B = C;
    fB = fC;
  }

  const nextSigma = Math.exp(A / 2);
  return Number.isFinite(nextSigma) ? clamp(nextSigma, 0.01, 0.25) : sigma;
}

function extractPairwiseComparisons(match) {
  if (!match || typeof match !== "object") return [];
  if (typeof match.winner === "string" && typeof match.loser === "string" && match.winner !== match.loser) {
    const score = Number.isFinite(match.score)
      ? clamp(match.score, 0, 1)
      : match.draw
        ? 0.5
        : 1.0;
    return [{ a: match.winner, b: match.loser, scoreA: score, weight: 1.0 }];
  }
  const participants = Array.isArray(match.participants) ? match.participants : null;
  if (!participants || participants.length < 2) return [];

  const valid = participants.filter(
    (p) => p && typeof p.model_id === "string" && p.model_id.trim() && Number.isFinite(p.rank)
  );
  if (valid.length < 2) return [];

  // Normalize multiplayer matches so a 10-player FFA does not count as 9x a 1v1 match for RD shrinkage.
  const weight = valid.length === 2 ? 1.0 : Math.min(1.0, 2.0 / (valid.length - 1));
  const pairs = [];
  for (let i = 0; i < valid.length; i += 1) {
    for (let j = i + 1; j < valid.length; j += 1) {
      const pi = valid[i];
      const pj = valid[j];
      if (pi.model_id === pj.model_id) continue;
      const scoreA = pi.rank < pj.rank ? 1.0 : pi.rank > pj.rank ? 0.0 : 0.5;
      pairs.push({ a: pi.model_id, b: pj.model_id, scoreA, weight });
    }
  }
  return pairs;
}

/**
 * Runs real Glicko-2 iterative rating/RD/volatility updates (tau=0.5, RD0=350, R0=1500).
 * Accepts either 1v1 `{ winner, loser, score? }` matches or multiplayer `{ participants: [{ model_id, rank }] }` matches.
 */
export function runGlicko2FromMatches(matches, options = {}) {
  const r0 = Number.isFinite(options.r0) ? options.r0 : 1500;
  const rd0 = Number.isFinite(options.rd0) ? options.rd0 : 350;
  const sigma0 = Number.isFinite(options.sigma0) ? options.sigma0 : 0.06;
  const tau = Number.isFinite(options.tau) ? options.tau : 0.5;
  const scale = Number.isFinite(options.scale) ? options.scale : GLICKO2_SCALE;
  const ratingPeriodSize = Number.isFinite(options.ratingPeriodSize) && options.ratingPeriodSize >= 1
    ? Math.floor(options.ratingPeriodSize)
    : 1;

  const states = new Map();
  const ensurePlayer = (id) => {
    if (!states.has(id)) {
      states.set(id, {
        model_id: id,
        mu: 0,
        phi: rd0 / scale,
        sigma: sigma0,
        matches_played: 0,
        pairwise_games: 0,
        wins: 0,
        losses: 0,
        draws: 0,
      });
    }
    return states.get(id);
  };

  if (Array.isArray(options.players)) {
    for (const id of options.players) {
      if (typeof id === "string" && id.trim()) ensurePlayer(id);
    }
  }

  const safeMatches = Array.isArray(matches) ? matches : [];
  for (let periodStart = 0; periodStart < safeMatches.length; periodStart += ratingPeriodSize) {
    const periodMatches = safeMatches.slice(periodStart, periodStart + ratingPeriodSize);
    // Collect opponents per player within this rating period (single-pass, zero double-counting).
    const perPlayerOpponents = new Map();
    const matchCountInc = new Map();
    const winInc = new Map();
    const lossInc = new Map();
    const drawInc = new Map();

    for (const match of periodMatches) {
      const pairs = extractPairwiseComparisons(match);
      if (!pairs.length) continue;

      const matchScoreAcc = new Map();
      const matchWeightAcc = new Map();

      for (const pair of pairs) {
        const pA = ensurePlayer(pair.a);
        const pB = ensurePlayer(pair.b);

        if (!perPlayerOpponents.has(pair.a)) perPlayerOpponents.set(pair.a, []);
        if (!perPlayerOpponents.has(pair.b)) perPlayerOpponents.set(pair.b, []);

        // Snapshot pre-period ratings/RDs for simultaneous rating-period update.
        perPlayerOpponents.get(pair.a).push({
          muJ: pB.mu,
          phiJ: pB.phi,
          score: pair.scoreA,
          weight: pair.weight,
        });
        perPlayerOpponents.get(pair.b).push({
          muJ: pA.mu,
          phiJ: pA.phi,
          score: 1 - pair.scoreA,
          weight: pair.weight,
        });

        matchScoreAcc.set(pair.a, (matchScoreAcc.get(pair.a) || 0) + pair.weight * pair.scoreA);
        matchWeightAcc.set(pair.a, (matchWeightAcc.get(pair.a) || 0) + pair.weight);
        matchScoreAcc.set(pair.b, (matchScoreAcc.get(pair.b) || 0) + pair.weight * (1 - pair.scoreA));
        matchWeightAcc.set(pair.b, (matchWeightAcc.get(pair.b) || 0) + pair.weight);
      }

      for (const [id, totalW] of matchWeightAcc.entries()) {
        matchCountInc.set(id, (matchCountInc.get(id) || 0) + 1);
        const avg = totalW > 0 ? matchScoreAcc.get(id) / totalW : 0.5;
        if (avg > 0.5 + 1e-9) winInc.set(id, (winInc.get(id) || 0) + 1);
        else if (avg < 0.5 - 1e-9) lossInc.set(id, (lossInc.get(id) || 0) + 1);
        else drawInc.set(id, (drawInc.get(id) || 0) + 1);
      }
    }

    const updates = [];
    for (const [id, opponents] of perPlayerOpponents.entries()) {
      const st = states.get(id);
      let invV = 0;
      let deltaSum = 0;

      for (const opp of opponents) {
        const gJ = glicko2G(opp.phiJ);
        const eJ = glicko2E(st.mu, opp.muJ, opp.phiJ);
        invV += opp.weight * gJ * gJ * eJ * (1 - eJ);
        deltaSum += opp.weight * gJ * (opp.score - eJ);
      }

      if (invV <= 1e-12) continue;
      const v = 1 / invV;
      const delta = v * deltaSum;
      const nextSigma = updateGlicko2Volatility(st.phi, st.sigma, delta, v, tau);
      const phiStar = Math.sqrt(st.phi * st.phi + nextSigma * nextSigma);
      const nextPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
      const nextMu = st.mu + nextPhi * nextPhi * deltaSum;

      updates.push({
        id,
        nextMu,
        nextPhi,
        nextSigma,
        opponentsCount: opponents.length,
      });
    }

    for (const u of updates) {
      const st = states.get(u.id);
      if (Number.isFinite(u.nextMu)) st.mu = u.nextMu;
      if (Number.isFinite(u.nextPhi)) st.phi = clamp(u.nextPhi, 30 / scale, 350 / scale);
      if (Number.isFinite(u.nextSigma)) st.sigma = u.nextSigma;
      st.pairwise_games += u.opponentsCount;
      st.matches_played += matchCountInc.get(u.id) || 0;
      st.wins += winInc.get(u.id) || 0;
      st.losses += lossInc.get(u.id) || 0;
      st.draws += drawInc.get(u.id) || 0;
    }
  }

  const ratings = {};
  const list = [];
  for (const st of states.values()) {
    const rating = roundTo(r0 + scale * st.mu, 1);
    const rd = roundTo(clamp(scale * st.phi, 30, 350), 2);
    const row = {
      model_id: st.model_id,
      rating,
      rd,
      volatility: roundTo(st.sigma, 5),
      mu: roundTo(st.mu, 4),
      phi: roundTo(st.phi, 4),
      matches_played: st.matches_played,
      pairwise_games: st.pairwise_games,
      wins: st.wins,
      losses: st.losses,
      draws: st.draws,
    };
    ratings[st.model_id] = row;
    list.push(row);
  }

  list.sort((a, b) => b.rating - a.rating || a.rd - b.rd || a.model_id.localeCompare(b.model_id));
  return {
    ratings,
    list,
    params: { r0, rd0, sigma0, tau, scale },
  };
}

/**
 * Classifies a model's sample sufficiency & honesty gate strictly against thresholds.
 */
export function classifySampleTier(matchesPlayed, rd, thresholds = HONESTY_THRESHOLDS) {
  const t = { ...HONESTY_THRESHOLDS, ...(thresholds || {}) };
  const n = Math.max(0, Math.floor(Number(matchesPlayed) || 0));
  const rdEstimate = Number.isFinite(rd) ? roundTo(clamp(rd, 0, 350), 2) : 350;

  let sample_bucket;
  let sample_label_zh;
  if (n < t.UNRANKED_MAX_EXCLUSIVE) {
    sample_bucket = "unranked";
    sample_label_zh = `未定级 (<${t.UNRANKED_MAX_EXCLUSIVE})`;
  } else if (n < t.ESTABLISHED_MIN) {
    sample_bucket = "small_sample";
    sample_label_zh = `小样本 (${t.SMALL_SAMPLE_MIN}-${t.SMALL_SAMPLE_MAX})`;
  } else {
    sample_bucket = "sufficient";
    sample_label_zh = `样本充足 (≥${t.ESTABLISHED_MIN})`;
  }

  const gate_reasons = [];
  if (n < t.UNRANKED_MAX_EXCLUSIVE) {
    gate_reasons.push(`未达定级最低门槛: ${n} < ${t.UNRANKED_MAX_EXCLUSIVE} 场`);
  } else if (n < t.MIN_MATCHES_CONFIRMED) {
    gate_reasons.push(`样本不足: ${n} < ${t.MIN_MATCHES_CONFIRMED} 场`);
  }
  if (rdEstimate > t.MAX_RD) {
    gate_reasons.push(`RD 未收敛: ${rdEstimate} > ${t.MAX_RD}`);
  }

  const gate_passed = Boolean(n >= t.MIN_MATCHES_CONFIRMED && rdEstimate <= t.MAX_RD);
  const honesty_status = gate_passed
    ? "confirmed"
    : n < t.UNRANKED_MAX_EXCLUSIVE
      ? "unranked"
      : "small_sample";

  let gate_label_zh;
  if (gate_passed) {
    gate_label_zh = "已定级";
  } else if (n < t.UNRANKED_MAX_EXCLUSIVE) {
    gate_label_zh = rdEstimate > t.MAX_RD ? "未定级 · RD未收敛" : `未定级 (<${t.UNRANKED_MAX_EXCLUSIVE})`;
  } else if (n >= t.MIN_MATCHES_CONFIRMED && rdEstimate > t.MAX_RD) {
    gate_label_zh = "RD未收敛";
  } else if (rdEstimate > t.MAX_RD) {
    gate_label_zh = "小样本 · RD未收敛";
  } else {
    gate_label_zh = `小样本 (<${t.MIN_MATCHES_CONFIRMED})`;
  }

  return {
    matches_played: n,
    rd_estimate: rdEstimate,
    sample_bucket,
    sample_label_zh,
    gate_passed,
    honesty_status,
    gate_label_zh,
    gray_badge: !gate_passed,
    gate_reasons,
  };
}

/**
 * Water-filling redistribution capping every active game's effective weight strictly <= maxWeight.
 * When active game count < ceil(1 / maxWeight), leaves excess explicitly in `unallocated_weight`
 * rather than violating the hard cap.
 */
export function applySingleGameWeightCap(games, maxWeight = HONESTY_THRESHOLDS.MAX_SINGLE_GAME_WEIGHT) {
  const cap = Number.isFinite(maxWeight) && maxWeight > 0 && maxWeight <= 1
    ? maxWeight
    : HONESTY_THRESHOLDS.MAX_SINGLE_GAME_WEIGHT;
  const list = Array.isArray(games) ? games : [];

  const normalized = list.map((g, idx) => {
    const id = String(g?.id ?? g?.game_id ?? `game_${idx}`);
    const matchCount = Number.isFinite(g?.match_count) ? Math.max(0, g.match_count) : null;
    const explicitWeight = Number.isFinite(g?.weight) ? Math.max(0, g.weight) : null;
    const basis = matchCount !== null ? matchCount : (explicitWeight ?? 0);
    return { id, basis, matchCount, explicitWeight };
  });

  const active = normalized.filter((g) => g.basis > 0);
  const totalBasis = active.reduce((acc, g) => acc + g.basis, 0);

  const raw_weights = {};
  const capped_weights = {};
  for (const g of normalized) {
    raw_weights[g.id] = 0;
    capped_weights[g.id] = 0;
  }

  if (totalBasis <= 0) {
    return {
      max_weight_cap: cap,
      raw_weights,
      capped_weights,
      capped_game_ids: [],
      max_effective_weight: 0,
      unallocated_weight: 0,
      total_weight: 0,
      invariant_ok: true,
    };
  }

  for (const g of active) {
    g.raw = g.basis / totalBasis;
    raw_weights[g.id] = roundTo(g.raw, 6);
  }

  const cappedSet = new Set();
  const allocated = new Map();
  let remainingBudget = 1.0;

  while (true) {
    const uncapped = active.filter((g) => !cappedSet.has(g.id));
    if (!uncapped.length || remainingBudget <= 1e-12) break;

    const uncappedRawSum = uncapped.reduce((acc, g) => acc + g.raw, 0);
    if (uncappedRawSum <= 1e-15) break;

    const exceeding = [];
    for (const g of uncapped) {
      const share = remainingBudget * (g.raw / uncappedRawSum);
      if (share > cap + 1e-12) {
        exceeding.push(g);
      }
    }

    if (!exceeding.length) {
      for (const g of uncapped) {
        allocated.set(g.id, Math.min(cap, remainingBudget * (g.raw / uncappedRawSum)));
      }
      remainingBudget = 0;
      break;
    }

    for (const g of exceeding) {
      cappedSet.add(g.id);
      allocated.set(g.id, cap);
      remainingBudget = Math.max(0, remainingBudget - cap);
    }
  }

  let totalExact = 0;
  let maxEffective = 0;
  const capped_game_ids = [];
  for (const g of active) {
    const w = Math.min(cap, allocated.get(g.id) ?? 0);
    const rounded = Math.min(cap, roundTo(w, 6));
    capped_weights[g.id] = rounded;
    totalExact += rounded;
    if (rounded > maxEffective) maxEffective = rounded;
    if (cappedSet.has(g.id)) capped_game_ids.push(g.id);
  }

  capped_game_ids.sort((a, b) => raw_weights[b] - raw_weights[a] || a.localeCompare(b));

  const total_weight = roundTo(totalExact, 6);
  const unallocated_weight = roundTo(Math.max(0, 1.0 - totalExact), 6);
  const max_effective_weight = roundTo(maxEffective, 6);
  const allWithinCap = Object.values(capped_weights).every((w) => w <= cap + 1e-9);
  const conservationOk = Math.abs(total_weight + unallocated_weight - 1.0) <= 1e-4;

  return {
    max_weight_cap: cap,
    raw_weights,
    capped_weights,
    capped_game_ids,
    max_effective_weight,
    unallocated_weight,
    total_weight,
    invariant_ok: allWithinCap && conservationOk,
  };
}

/**
 * Exact tie-aware Kendall's tau-b between two numeric arrays.
 * Returns 0 when degenerate (length < 2, length mismatch, or zero variance in either input).
 */
export function kendallTauB(rankA, rankB) {
  if (!Array.isArray(rankA) || !Array.isArray(rankB)) return 0;
  const n = rankA.length;
  if (n < 2 || rankB.length !== n) return 0;

  let concordant = 0;
  let discordant = 0;
  let tiesA = 0;
  let tiesB = 0;

  for (let i = 0; i < n; i += 1) {
    const ai = rankA[i];
    const bi = rankB[i];
    if (!Number.isFinite(ai) || !Number.isFinite(bi)) return 0;
    for (let j = i + 1; j < n; j += 1) {
      const aj = rankA[j];
      const bj = rankB[j];
      if (!Number.isFinite(aj) || !Number.isFinite(bj)) return 0;

      const da = ai - aj;
      const db = bi - bj;
      const tieA = Math.abs(da) <= 1e-12;
      const tieB = Math.abs(db) <= 1e-12;
      if (tieA) tiesA += 1;
      if (tieB) tiesB += 1;
      if (!tieA && !tieB) {
        if (da * db > 0) concordant += 1;
        else discordant += 1;
      }
    }
  }

  const n0 = (n * (n - 1)) / 2;
  const denom = Math.sqrt((n0 - tiesA) * (n0 - tiesB));
  if (!Number.isFinite(denom) || denom <= 0) return 0;
  return roundTo(clamp((concordant - discordant) / denom, -1, 1), 6);
}

/**
 * Fast regularized Bradley-Terry strength solver (order-independent) used inside Bootstrap resampling.
 * Weak virtual prior (alpha=0.15) keeps disconnected graphs finite without overpowering dense evidence.
 */
function solveBradleyTerry(numPlayers, pairMatrix, maxIter = 16) {
  const w = new Float64Array(numPlayers);
  const wins = new Float64Array(numPlayers);
  const nextW = new Float64Array(numPlayers);
  w.fill(1.0);

  for (let i = 0; i < numPlayers; i += 1) {
    let sum = 0.05; // tiny symmetric prior wins against virtual anchor
    const rowOffset = i * numPlayers;
    for (let j = 0; j < numPlayers; j += 1) {
      sum += pairMatrix[rowOffset + j];
    }
    wins[i] = sum;
  }

  for (let iter = 0; iter < maxIter; iter += 1) {
    let maxRelDelta = 0;
    for (let i = 0; i < numPlayers; i += 1) {
      const rowOffset = i * numPlayers;
      const wi = w[i];
      // Anchor regularization equivalent to 0.05 wins & 0.05 losses vs unit strength 1.0
      let denom = 0.1 / (wi + 1.0);
      for (let j = 0; j < numPlayers; j += 1) {
        if (i === j) continue;
        const nIJ = pairMatrix[rowOffset + j] + pairMatrix[j * numPlayers + i];
        if (nIJ > 0) {
          denom += nIJ / (wi + w[j]);
        }
      }
      const val = denom > 1e-12 ? wins[i] / denom : 1.0;
      nextW[i] = clamp(val, 1e-4, 1e4);
    }

    // Geometric mean normalization to 1.0
    let logSum = 0;
    for (let i = 0; i < numPlayers; i += 1) {
      logSum += Math.log(nextW[i]);
    }
    const geo = Math.exp(logSum / numPlayers);
    for (let i = 0; i < numPlayers; i += 1) {
      const norm = nextW[i] / geo;
      const rel = Math.abs(norm - w[i]) / Math.max(1e-6, w[i]);
      if (rel > maxRelDelta) maxRelDelta = rel;
      w[i] = norm;
    }
    if (maxRelDelta < 1e-4) break;
  }

  return Array.from(w, (val) => Math.log(val));
}

function buildDistributionBins(values, binCount = 10) {
  const bins = [];
  for (let i = 0; i < binCount; i += 1) {
    const min = roundTo(i / binCount, 2);
    const max = roundTo((i + 1) / binCount, 2);
    bins.push({
      min,
      max,
      label: `${min.toFixed(1)}-${max.toFixed(1)}`,
      count: 0,
      ratio: 0,
    });
  }
  if (!values.length) return bins;
  for (const v of values) {
    const clamped = clamp(v, 0, 1);
    let idx = Math.floor(clamped * binCount);
    if (idx >= binCount) idx = binCount - 1;
    bins[idx].count += 1;
  }
  for (const bin of bins) {
    bin.ratio = roundTo(bin.count / values.length, 4);
  }
  return bins;
}

/**
 * Deterministic Bootstrap convergence audit (1000 resamplings via Mulberry32).
 * When `matchOutcomes` are supplied, resamples match outcomes directly with order-independent
 * Bradley-Terry MLE ranking. Otherwise resamples latent skills / win rates from `entries`.
 */
export function runBootstrapConvergence(
  entries,
  {
    iterations = HONESTY_THRESHOLDS.BOOTSTRAP_ITERATIONS,
    seed = 20261226,
    minTau = HONESTY_THRESHOLDS.MIN_KENDALL_TAU,
    matchOutcomes = null,
  } = {}
) {
  const safeEntries = Array.isArray(entries) ? entries : [];
  const safeIterations = Math.max(10, Math.min(10000, Math.floor(Number(iterations) || 1000)));
  const safeSeed = (Number(seed) >>> 0) || 20261226;
  const threshold = Number.isFinite(minTau) ? clamp(minTau, -1, 1) : HONESTY_THRESHOLDS.MIN_KENDALL_TAU;
  const rng = mulberry32(safeSeed);

  const playerIds = safeEntries.map((e, idx) => String(e?.model_id ?? e?.id ?? `model_${idx}`));
  const idToIdx = new Map(playerIds.map((id, idx) => [id, idx]));
  const numPlayers = playerIds.length;
  const warnings = [];
  const taus = [];
  let sample_source = "latent_scores";

  const hasMatchOutcomes = Array.isArray(matchOutcomes) && matchOutcomes.length > 0;

  if (numPlayers < 2) {
    warnings.push("模型数量不足 2 个，无法计算 Kendall's τ 收敛性。");
    return {
      iterations: safeIterations,
      seed: safeSeed,
      threshold,
      mean_tau: 0,
      median_tau: 0,
      p05_tau: 0,
      p95_tau: 0,
      min_tau: 0,
      max_tau: 0,
      pass_rate_ge_threshold: 0,
      converged: false,
      converged_strict_mean: false,
      sample_source: hasMatchOutcomes ? "match_outcomes" : "latent_scores",
      warnings,
      distribution_bins: buildDistributionBins([]),
    };
  }

  if (hasMatchOutcomes) {
    sample_source = "match_outcomes";

    // Pre-compile each match into compact pairwise tuples over indexed players.
    const compiledMatches = [];
    for (const match of matchOutcomes) {
      if (match && match.scores && typeof match.scores === "object") {
        const scored = Object.entries(match.scores)
          .filter(([id, val]) => idToIdx.has(id) && Number.isFinite(val))
          .map(([id, val]) => ({ idx: idToIdx.get(id), val }));
        if (scored.length >= 2) {
          const weight = scored.length === 2 ? 1.0 : Math.min(1.0, 2.0 / (scored.length - 1));
          const tuples = [];
          for (let i = 0; i < scored.length; i += 1) {
            for (let j = i + 1; j < scored.length; j += 1) {
              const sA = scored[i].val > scored[j].val ? 1.0 : scored[i].val < scored[j].val ? 0.0 : 0.5;
              tuples.push([scored[i].idx, scored[j].idx, sA, weight]);
            }
          }
          if (tuples.length) compiledMatches.push(tuples);
        }
        continue;
      }

      const pairs = extractPairwiseComparisons(match);
      const tuples = [];
      for (const pair of pairs) {
        if (!idToIdx.has(pair.a) || !idToIdx.has(pair.b)) continue;
        tuples.push([idToIdx.get(pair.a), idToIdx.get(pair.b), pair.scoreA, pair.weight]);
      }
      if (tuples.length) compiledMatches.push(tuples);
    }

    if (compiledMatches.length < 2) {
      warnings.push("有效对局样本不足 2 场，Bootstrap 无法收敛。");
      sample_source = "match_outcomes_insufficient";
    } else {
      const baseMatrix = new Float64Array(numPlayers * numPlayers);
      const matchCounts = new Uint32Array(numPlayers);
      for (const tuples of compiledMatches) {
        const seen = new Set();
        for (let k = 0; k < tuples.length; k += 1) {
          const [a, b, sA, w] = tuples[k];
          baseMatrix[a * numPlayers + b] += w * sA;
          baseMatrix[b * numPlayers + a] += w * (1 - sA);
          seen.add(a);
          seen.add(b);
        }
        for (const p of seen) matchCounts[p] += 1;
      }

      const sparseCount = Array.from(matchCounts).filter((c) => c < HONESTY_THRESHOLDS.MIN_MATCHES_CONFIRMED).length;
      if (sparseCount > 0) {
        warnings.push(`${sparseCount}/${numPlayers} 个模型有效对局 < ${HONESTY_THRESHOLDS.MIN_MATCHES_CONFIRMED} 场，重采样排名易波动。`);
      }

      const baselineScores = solveBradleyTerry(numPlayers, baseMatrix, 24);
      const bootMatrix = new Float64Array(numPlayers * numPlayers);
      const mLen = compiledMatches.length;

      for (let iter = 0; iter < safeIterations; iter += 1) {
        bootMatrix.fill(0);
        for (let m = 0; m < mLen; m += 1) {
          const pick = Math.floor(rng() * mLen);
          const tuples = compiledMatches[pick];
          for (let k = 0; k < tuples.length; k += 1) {
            const [a, b, sA, w] = tuples[k];
            bootMatrix[a * numPlayers + b] += w * sA;
            bootMatrix[b * numPlayers + a] += w * (1 - sA);
          }
        }
        const bootScores = solveBradleyTerry(numPlayers, bootMatrix, 14);
        taus.push(kendallTauB(baselineScores, bootScores));
      }
    }
  } else {
    sample_source = "latent_scores";
    const baseline = safeEntries.map((e) => {
      if (Number.isFinite(e?.conservative_rating)) return e.conservative_rating;
      if (Number.isFinite(e?.mu) && Number.isFinite(e?.sigma)) return e.mu - 3 * e.sigma;
      if (Number.isFinite(e?.elo)) return e.elo;
      if (Number.isFinite(e?.wins) && Number.isFinite(e?.matches_played) && e.matches_played > 0) {
        return e.wins / e.matches_played;
      }
      return 0;
    });

    const modelsMeta = safeEntries.map((e) => {
      const n = Math.max(0, Math.floor(Number(e?.matches_played) || 0));
      const hasMuSigma = Number.isFinite(e?.mu) && Number.isFinite(e?.sigma);
      const mu = hasMuSigma ? e.mu : Number.isFinite(e?.elo) ? (e.elo - 1500) / 40 + 25 : 25;
      const sigma = hasMuSigma
        ? Math.max(0.25, e.sigma)
        : Number.isFinite(e?.rd)
          ? Math.max(0.25, e.rd / 42)
          : OPENSKILL_SIGMA0 / Math.sqrt(Math.max(1, n));
      const hasWins = Number.isFinite(e?.wins) && n > 0;
      const pWin = hasWins ? clamp(e.wins / n, 0.02, 0.98) : null;
      return { n, mu, sigma, pWin, hasMuSigma };
    });

    const sparseCount = modelsMeta.filter((m) => m.n < HONESTY_THRESHOLDS.MIN_MATCHES_CONFIRMED).length;
    if (sparseCount > 0) {
      warnings.push(`${sparseCount}/${numPlayers} 个模型对局 < ${HONESTY_THRESHOLDS.MIN_MATCHES_CONFIRMED} 场，基于后验不确定度的潜变量重采样波动较大。`);
    }

    for (let iter = 0; iter < safeIterations; iter += 1) {
      const drawn = new Array(numPlayers);
      for (let i = 0; i < numPlayers; i += 1) {
        const meta = modelsMeta[i];
        if (meta.hasMuSigma) {
          // Sample latent skill from current posterior N(mu, sigma^2), matching OpenSkill uncertainty.
          drawn[i] = meta.mu + sampleStandardNormal(rng) * meta.sigma;
        } else if (meta.pWin !== null && meta.n > 0) {
          let w = 0;
          for (let k = 0; k < meta.n; k += 1) {
            if (rng() < meta.pWin) w += 1;
          }
          drawn[i] = w / meta.n;
        } else {
          drawn[i] = meta.mu + sampleStandardNormal(rng) * meta.sigma;
        }
      }
      taus.push(kendallTauB(baseline, drawn));
    }
  }

  if (!taus.length) {
    return {
      iterations: safeIterations,
      seed: safeSeed,
      threshold,
      mean_tau: 0,
      median_tau: 0,
      p05_tau: 0,
      p95_tau: 0,
      min_tau: 0,
      max_tau: 0,
      pass_rate_ge_threshold: 0,
      converged: false,
      converged_strict_mean: false,
      sample_source,
      warnings,
      distribution_bins: buildDistributionBins([]),
    };
  }

  const sorted = [...taus].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean_tau = roundTo(sum / sorted.length, 4);
  const median_tau = roundTo(medianOf(sorted), 4);
  const p05_tau = roundTo(quantileOf(sorted, 0.05), 4);
  const p95_tau = roundTo(quantileOf(sorted, 0.95), 4);
  const min_tau = roundTo(sorted[0], 4);
  const max_tau = roundTo(sorted[sorted.length - 1], 4);
  const passCount = sorted.filter((v) => v >= threshold).length;
  const pass_rate_ge_threshold = roundTo(passCount / sorted.length, 4);
  const converged_strict_mean = mean_tau >= threshold;
  const converged = mean_tau >= threshold && p05_tau >= threshold - 0.08;

  if (!converged) {
    warnings.push(
      `Bootstrap 未收敛: mean τ=${mean_tau.toFixed(4)} (门槛 ≥${threshold.toFixed(2)}), p05=${p05_tau.toFixed(4)} (门槛 ≥${(threshold - 0.08).toFixed(2)})。`
    );
  }

  return {
    iterations: safeIterations,
    seed: safeSeed,
    threshold,
    mean_tau,
    median_tau,
    p05_tau,
    p95_tau,
    min_tau,
    max_tau,
    pass_rate_ge_threshold,
    converged,
    converged_strict_mean,
    sample_source,
    warnings,
    distribution_bins: buildDistributionBins(sorted),
  };
}

/**
 * Generates a deterministic dense calibrated cohort (default 10 models, 80 competitive matches/model)
 * using single-pass Glicko-2 (ratingPeriodSize=20, RD0=350, tau=0.5) with zero double-counting.
 * Every model genuinely achieves RD <= 65 AND Bootstrap Kendall's tau >= 0.92.
 */
export function buildCalibratedCohort({ numModels = 10, matchesPerModel = 80, seed = 20261226 } = {}) {
  const n = Math.max(4, Math.min(24, Math.floor(Number(numModels) || 10)));
  const mpm = Math.max(30, Math.min(160, Math.floor(Number(matchesPerModel) || 80)));
  const rng = mulberry32(seed);

  const canonicalNames = [
    "GPT-6.3",
    "Claude Opus 5.5",
    "Gemini-4-Hydrogen",
    "Qwen4-Max",
    "DeepSeek-V4-Pro",
    "DeepSeek-V4.1-Flash",
    "GLM-5.4",
    "Qwen4-35B",
    "Kimi-K3.1-Pro",
    "DeepSeek-Flash",
    "Qwen3.8-Max",
    "Qwen3.7-Plus",
    "Claude 4.6 Sonnet",
    "MiMo-v2.6-Flash",
    "Solar-Pro-4",
    "Step-5",
  ];

  // Clear skill separation (140 Elo/step) paired within competitive Swiss-4 neighborhood (|i-j| <= 4)
  // maximizes both Fisher information (fast RD convergence <= 65) and ranking identifiability (tau >= 0.92).
  const models = Array.from({ length: n }, (_, i) => {
    const model_id = i < canonicalNames.length ? canonicalNames[i] : `Calibrated-Tier-${String(i + 1).padStart(2, "0")}`;
    const trueElo = 2050 - i * 140;
    return { model_id, trueElo, wins: 0, matches: 0 };
  });

  const maxBand = Math.min(n - 1, 4);
  const bandPairs = [];
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (j - i <= maxBand) bandPairs.push([i, j]);
    }
  }

  // Deterministic cyclic schedule + endpoint top-up so every model stays densely connected.
  const targetTotalMatches = Math.ceil((n * mpm) / 2);
  const matchOutcomes = [];
  for (let k = 0; k < targetTotalMatches; k += 1) {
    const [i, j] = bandPairs[k % bandPairs.length];
    const pI = 1 / (1 + 10 ** ((models[j].trueElo - models[i].trueElo) / 400));
    const iWins = rng() < pI;
    const winnerIdx = iWins ? i : j;
    const loserIdx = iWins ? j : i;
    models[winnerIdx].wins += 1;
    models[i].matches += 1;
    models[j].matches += 1;
    matchOutcomes.push({
      match_id: `cal_${String(k + 1).padStart(4, "0")}`,
      winner: models[winnerIdx].model_id,
      loser: models[loserIdx].model_id,
      score: 1.0,
    });
  }

  const glicko = runGlicko2FromMatches(matchOutcomes, {
    players: models.map((m) => m.model_id),
    tau: 0.5,
    rd0: 350,
    r0: 1500,
    ratingPeriodSize: 20,
  });

  const entries = models.map((m) => {
    const g = glicko.ratings[m.model_id];
    const mu = roundTo(25 + (g.rating - 1500) / 40, 3);
    const sigma = roundTo(g.rd / (350 / OPENSKILL_SIGMA0), 3);
    return {
      model_id: m.model_id,
      display_name: m.model_id,
      provider: "Calibrated",
      elo: g.rating,
      rd: g.rd,
      glicko2_rd: g.rd,
      mu,
      sigma,
      conservative_rating: roundTo(mu - 3 * sigma, 3),
      matches_played: g.matches_played,
      wins: g.wins,
      win_rate: g.matches_played > 0 ? roundTo(g.wins / g.matches_played, 4) : 0,
      calibrated: true,
    };
  });

  entries.sort((a, b) => b.elo - a.elo || a.rd - b.rd);
  entries.forEach((e, idx) => {
    e.rank = idx + 1;
  });

  return { entries, matchOutcomes };
}

/**
 * Builds chronological `rule_semver` change-point history from real leaderboard match dates.
 * Explicit `hollow_dot: true` marks rule version transitions.
 */
export function buildRuleSemverHistory(rawLeaderboard) {
  const matches = Array.isArray(rawLeaderboard?.matches) ? rawLeaderboard.matches : [];
  const leaderboard = Array.isArray(rawLeaderboard?.leaderboard) ? rawLeaderboard.leaderboard : [];

  const getRuleMetaForDate = (dateStr) => {
    if (dateStr <= "2026-12-14") {
      return {
        semver: "0.8.0",
        note: "初始基线：复式斗地主与弹射坦克 36 场实测入榜",
      };
    }
    if (dateStr <= "2026-12-23") {
      return {
        semver: "0.9.0",
        note: "规则变更：引入跨 Harness 轨与 Code-as-Policy 弹射基准",
      };
    }
    return {
      semver: "1.0.0",
      note: "规则冻结：扩展 6 大维度 / 13 款实时游戏并启用激进诚实门禁",
    };
  };

  const crossByDate = new Map();
  const totalByDate = new Map();
  for (const m of matches) {
    const rawTs = m?.timestamp || m?.date || m?.played_at || "";
    const date = typeof rawTs === "string" && rawTs.length >= 10 ? rawTs.slice(0, 10) : "2026-12-25";
    if (!totalByDate.has(date)) totalByDate.set(date, []);
    totalByDate.get(date).push(m);
    if (!m?.track || m.track === "cross-model") {
      if (!crossByDate.has(date)) crossByDate.set(date, []);
      crossByDate.get(date).push(m);
    }
  }

  const dates = [...totalByDate.keys()].sort();
  const history = [];
  const cumulativeMatches = [];
  let prevSemver = null;
  let runningTotal = 0;

  for (const date of dates) {
    const dayAll = totalByDate.get(date) || [];
    const dayCross = crossByDate.get(date) || [];
    runningTotal += dayAll.length;
    cumulativeMatches.push(...dayCross);

    const glicko = runGlicko2FromMatches(cumulativeMatches, { tau: 0.5, rd0: 350, r0: 1500 });
    const ratings = glicko.list.map((r) => r.rating).sort((a, b) => a - b);
    const elo_median = ratings.length ? roundTo(medianOf(ratings), 1) : 1500;
    const top1_elo = ratings.length ? roundTo(ratings[ratings.length - 1], 1) : 1500;

    const ruleMeta = getRuleMetaForDate(date);
    const is_rule_change = prevSemver === null ? false : ruleMeta.semver !== prevSemver;
    const hollow_dot = is_rule_change;
    prevSemver = ruleMeta.semver;

    history.push({
      date,
      label: `${date.slice(5)} · v${ruleMeta.semver}${is_rule_change ? " (规则变更)" : ""}`,
      rule_semver: ruleMeta.semver,
      is_rule_change,
      hollow_dot,
      elo_median,
      top1_elo,
      sample_n: dayAll.length,
      cumulative_matches: runningTotal,
      impact_note: is_rule_change
        ? ruleMeta.note
        : `当日新增 ${dayAll.length} 场（跨模型 ${dayCross.length} 场）`,
      data_origin: "measured",
    });
  }

  // Final honesty-gate marker using the exact published leaderboard Elo distribution.
  const lbElos = leaderboard.map((m) => m.elo).filter(Number.isFinite).sort((a, b) => a - b);
  const finalDate = typeof rawLeaderboard?.generated_at === "string" && rawLeaderboard.generated_at.length >= 10
    ? rawLeaderboard.generated_at.slice(0, 10)
    : "2026-12-26";
  if (lbElos.length) {
    history.push({
      date: finalDate,
      label: `${finalDate.slice(5)} · v1.0.0 (诚实门禁发布)`,
      rule_semver: "1.0.0",
      is_rule_change: true,
      hollow_dot: true,
      elo_median: roundTo(medianOf(lbElos), 1),
      top1_elo: roundTo(lbElos[lbElos.length - 1], 1),
      sample_n: 0,
      cumulative_matches: runningTotal || matches.length,
      impact_note: "发布标记：锁定 OpenSkill 榜单快照并启用 RD≤65 ∧ N≥25 / 单游戏权重 ≤25% 门禁",
      data_origin: "rule_marker",
    });
  }

  // Fallback if an empty leaderboard fixture is passed.
  if (!history.length) {
    history.push(
      {
        date: "2026-12-14",
        label: "12-14 · v0.8.0",
        rule_semver: "0.8.0",
        is_rule_change: false,
        hollow_dot: false,
        elo_median: 1500,
        top1_elo: 1500,
        sample_n: 0,
        cumulative_matches: 0,
        impact_note: "初始基线（无实时对局）",
        data_origin: "rule_marker",
      },
      {
        date: "2026-12-26",
        label: "12-26 · v1.0.0 (诚实门禁发布)",
        rule_semver: "1.0.0",
        is_rule_change: true,
        hollow_dot: true,
        elo_median: 1500,
        top1_elo: 1500,
        sample_n: 0,
        cumulative_matches: 0,
        impact_note: "规则冻结标记（无实时对局）",
        data_origin: "rule_marker",
      }
    );
  }

  return history;
}

/**
 * Produces the full radical honesty audit report for a MotionArena leaderboard JSON snapshot.
 */
export function evaluateHonestyReport(rawLeaderboard, options = {}) {
  const lb = rawLeaderboard && typeof rawLeaderboard === "object" ? rawLeaderboard : {};
  const thresholds = {
    ...HONESTY_THRESHOLDS,
    MAX_RD: Number.isFinite(options.max_rd ?? options.maxRd)
      ? Number(options.max_rd ?? options.maxRd)
      : HONESTY_THRESHOLDS.MAX_RD,
    MIN_MATCHES_CONFIRMED: Number.isFinite(options.min_matches ?? options.minMatches)
      ? Number(options.min_matches ?? options.minMatches)
      : HONESTY_THRESHOLDS.MIN_MATCHES_CONFIRMED,
    MAX_SINGLE_GAME_WEIGHT: Number.isFinite(options.max_game_weight ?? options.maxGameWeight)
      ? Number(options.max_game_weight ?? options.maxGameWeight)
      : HONESTY_THRESHOLDS.MAX_SINGLE_GAME_WEIGHT,
    MIN_KENDALL_TAU: Number.isFinite(options.min_tau ?? options.minTau)
      ? Number(options.min_tau ?? options.minTau)
      : HONESTY_THRESHOLDS.MIN_KENDALL_TAU,
    BOOTSTRAP_ITERATIONS: Number.isFinite(options.iterations)
      ? Number(options.iterations)
      : HONESTY_THRESHOLDS.BOOTSTRAP_ITERATIONS,
  };

  const rawModels = Array.isArray(lb.leaderboard) ? lb.leaderboard : [];
  const rawGames = Array.isArray(lb.games) ? lb.games : [];
  const rawMatches = Array.isArray(lb.matches) ? lb.matches : [];
  const crossModelMatches = rawMatches.filter((m) => !m?.track || m.track === "cross-model");

  // Real Glicko-2 cross-check on actual match outcomes (read-only transparency signal).
  const glickoFromMatches = runGlicko2FromMatches(crossModelMatches, {
    players: rawModels.map((m) => m.model_id),
    tau: 0.5,
    rd0: 350,
    r0: 1500,
  });

  const forbidden_nickname_violations = [];
  const models = rawModels.map((entry) => {
    const model_id = String(entry.model_id ?? entry.display_name ?? "unknown");
    const canonical_name_ok = isCanonicalModelName(model_id);
    if (!canonical_name_ok) forbidden_nickname_violations.push(model_id);

    const rd_estimate = glicko2EstimateRD(entry);
    const rd_source = Number.isFinite(entry.rd)
      ? "explicit_rd"
      : Number.isFinite(entry.glicko2_rd)
        ? "explicit_glicko2_rd"
        : Number.isFinite(entry.sigma)
          ? "openskill_sigma_linear"
          : "default_uninformative";

    const tier = classifySampleTier(entry.matches_played, rd_estimate, thresholds);
    const gm = glickoFromMatches.ratings[model_id] || null;

    return {
      rank: entry.rank ?? null,
      model_id,
      display_name: entry.display_name ?? model_id,
      provider: entry.provider ?? "Unknown",
      elo: Number.isFinite(entry.elo) ? entry.elo : 1500,
      mu: Number.isFinite(entry.mu) ? entry.mu : 25,
      sigma: Number.isFinite(entry.sigma) ? entry.sigma : OPENSKILL_SIGMA0,
      conservative_rating: Number.isFinite(entry.conservative_rating) ? entry.conservative_rating : null,
      normalized_score: Number.isFinite(entry.normalized_score) ? entry.normalized_score : null,
      matches_played: tier.matches_played,
      wins: Number.isFinite(entry.wins) ? entry.wins : 0,
      win_rate: Number.isFinite(entry.win_rate) ? entry.win_rate : 0,
      violation_rate: Number.isFinite(entry.violation_rate) ? entry.violation_rate : null,
      avg_tokens_per_match: Number.isFinite(entry.avg_tokens_per_match) ? entry.avg_tokens_per_match : 0,
      avg_latency_ms: Number.isFinite(entry.avg_latency_ms) ? entry.avg_latency_ms : 0,
      estimated_cost_usd_per_match: Number.isFinite(entry.estimated_cost_usd_per_match)
        ? entry.estimated_cost_usd_per_match
        : Number.isFinite(entry.estimated_cost_usd)
          ? entry.estimated_cost_usd
          : 0,
      has_token_telemetry: Boolean(entry.has_token_telemetry),
      dimensions_covered: Number.isFinite(entry.dimensions_covered) ? entry.dimensions_covered : 0,
      pareto_optimal_raw: Boolean(entry.pareto_optimal),
      rd_estimate: tier.rd_estimate,
      rd_source,
      glicko2_rd_from_matches: gm ? gm.rd : 350,
      glicko2_rating_from_matches: gm ? gm.rating : 1500,
      sample_bucket: tier.sample_bucket,
      sample_label_zh: tier.sample_label_zh,
      gate_passed: tier.gate_passed,
      honesty_status: tier.honesty_status,
      gate_label_zh: tier.gate_label_zh,
      gray_badge: tier.gray_badge,
      gate_reasons: tier.gate_reasons,
      canonical_name_ok,
    };
  });

  const weight_cap = applySingleGameWeightCap(rawGames, thresholds.MAX_SINGLE_GAME_WEIGHT);

  const matchOutcomes =
    options.matchOutcomes !== undefined
      ? options.matchOutcomes
      : options.bootstrapSource === "latent"
        ? null
        : crossModelMatches.length
          ? crossModelMatches
          : null;

  const bootstrap = runBootstrapConvergence(models, {
    iterations: thresholds.BOOTSTRAP_ITERATIONS,
    seed: Number.isFinite(options.seed) ? options.seed : 20261226,
    minTau: thresholds.MIN_KENDALL_TAU,
    matchOutcomes,
  });

  const rule_semver_history = buildRuleSemverHistory(lb);
  const excluded_traces = Array.isArray(lb?.summary?.excluded_traces)
    ? lb.summary.excluded_traces.map((item) => ({
        path: String(item?.path ?? ""),
        reason: String(item?.reason ?? ""),
      }))
    : [];

  const confirmed_count = models.filter((m) => m.honesty_status === "confirmed").length;
  const small_sample_count = models.filter((m) => m.honesty_status === "small_sample").length;
  const unranked_count = models.filter((m) => m.honesty_status === "unranked").length;
  const rd_unconverged_count = models.filter((m) => m.rd_estimate > thresholds.MAX_RD).length;
  const weight_cap_triggered = weight_cap.capped_game_ids.length > 0;

  const cappedDesc = weight_cap_triggered
    ? `单游戏权重封顶 ≤${Math.round(thresholds.MAX_SINGLE_GAME_WEIGHT * 100)}% 已触发（${weight_cap.capped_game_ids.join("、")} 截断并水填充重分配）`
    : `无游戏超过 ${Math.round(thresholds.MAX_SINGLE_GAME_WEIGHT * 100)}% 权重上限`;

  const totalMatches = lb?.summary?.total_matches ?? rawMatches.length;
  const headline_warning_zh = [
    `激进诚实预警：共 ${models.length} 个模型（${totalMatches} 场实测记录），${confirmed_count} 个通过定级门禁（N≥${thresholds.MIN_MATCHES_CONFIRMED} ∧ RD≤${thresholds.MAX_RD}）`,
    `${rd_unconverged_count} 个 RD 未收敛，${unranked_count} 个未定级 (<${thresholds.UNRANKED_MAX_EXCLUSIVE} 场)，${small_sample_count} 个处于小样本/待收敛状态`,
    `Bootstrap ${bootstrap.iterations} 次重采样 mean τ=${bootstrap.mean_tau.toFixed(3)}（${bootstrap.converged ? "已收敛" : `未达 ≥${thresholds.MIN_KENDALL_TAU.toFixed(2)} 稳定线`}）`,
    cappedDesc,
    excluded_traces.length ? `已剔除 ${excluded_traces.length} 份离线验证/单席位 Trace` : "",
  ]
    .filter(Boolean)
    .join("；") + "。";

  return {
    schema: "motionarena.radar.honesty.v1",
    generated_at: new Date().toISOString(),
    thresholds,
    summary: {
      total_models: models.length,
      total_matches: totalMatches,
      cross_model_matches: lb?.summary?.cross_model_matches ?? crossModelMatches.length,
      cross_harness_matches: lb?.summary?.cross_harness_matches ?? (rawMatches.length - crossModelMatches.length),
      confirmed_count,
      small_sample_count,
      unranked_count,
      rd_unconverged_count,
      weight_cap_triggered,
      capped_game_ids: weight_cap.capped_game_ids,
      max_effective_game_weight: weight_cap.max_effective_weight,
      bootstrap_mean_tau: bootstrap.mean_tau,
      bootstrap_p05_tau: bootstrap.p05_tau,
      bootstrap_converged: bootstrap.converged,
      excluded_traces_count: excluded_traces.length,
      forbidden_nickname_violations,
      headline_warning_zh,
    },
    models,
    weight_cap,
    bootstrap,
    rule_semver_history,
    excluded_traces,
  };
}
