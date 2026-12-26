/**
 * MotionArena v3.0 — Glicko-2, 3D Pareto Frontier, Zero-Contamination & Privacy Scrubber
 * Pure Node.js ESM stdlib only (zero external npm dependencies).
 */

export const GLICKO2_DEFAULT_RATING = 1500.0;
export const GLICKO2_DEFAULT_RD = 350.0;
export const GLICKO2_DEFAULT_VOL = 0.06;
export const GLICKO2_DEFAULT_TAU = 0.5;
export const GLICKO2_SCALE = 173.7178;
export const GLICKO2_EPSILON = 1e-6;

export const OFFICIAL_OBS_TIER = 'tier0_official';
export const BYOK_OBS_TIER = 'byok_community';
export const PINNED_RULE_SEMVER = '3.0.0';
export const VERIFIED_MAX_RD = 55.0;
export const VERIFIED_REQUIRED_PROBES = 3;
export const ISO_TOKEN_BUDGET_TOKENS = 8000;

export const CANONICAL_HARNESSES = Object.freeze([
  'zero_shot',
  'react',
  'workflow',
  'plan_exec',
  'reflexion',
  'code_as_policy',
]);

export const HARNESS_ALIASES = Object.freeze({
  'zero-shot': 'zero_shot',
  zero_shot: 'zero_shot',
  zeroshot: 'zero_shot',
  react: 'react',
  workflow: 'workflow',
  'plan-execute': 'plan_exec',
  'plan-exec': 'plan_exec',
  plan_execute: 'plan_exec',
  plan_exec: 'plan_exec',
  reflexion: 'reflexion',
  'code-as-policy': 'code_as_policy',
  code_as_policy: 'code_as_policy',
  codepolicy: 'code_as_policy',
  hermes: 'hermes',
});

export const MODEL_CANONICAL_MAP = Object.freeze({
  'qwen4-max': 'Qwen4-Max',
  'qwen 4 max': 'Qwen4-Max',
  'auto/qwen4-max': 'Qwen4-Max',
  'aliyun-token-plan/qwen4-max': 'Qwen4-Max',
  'qwen/qwen4-max': 'Qwen4-Max',
  'openrouter/qwen/qwen4-max': 'Qwen4-Max',
  '千问max': 'Qwen4-Max',
  '千问4 max': 'Qwen4-Max',
  'qwen4-35b': 'Qwen4-35B',
  'qwen4-35b-a3b': 'Qwen4-35B',
  'qwen 4 35b-a3b': 'Qwen4-35B',
  'qwen4 35b': 'Qwen4-35B',
  'auto/qwen4-35b-a3b': 'Qwen4-35B',
  'aliyun-token-plan/qwen4-35b-a3b': 'Qwen4-35B',
  'openrouter/qwen/qwen4-35b-a3b': 'Qwen4-35B',
  '千问35b': 'Qwen4-35B',
  '千问4 35b': 'Qwen4-35B',
  'qwen3.8-max': 'Qwen3.8-Max',
  'qwen 3.8 max': 'Qwen3.8-Max',
  'auto/qwen3.8-max': 'Qwen3.8-Max',
  'aliyun-token-plan/qwen3.8-max': 'Qwen3.8-Max',
  'qwen3-8-max': 'Qwen3.8-Max',
  'qwen3.8-flash': 'Qwen3.8-Flash',
  'auto/qwen3.8-flash': 'Qwen3.8-Flash',
  'aliyun-token-plan/qwen3.8-flash': 'Qwen3.8-Flash',
  'qwen3.7-plus': 'Qwen3.7-Plus',
  'auto/qwen3.7-plus': 'Qwen3.7-Plus',
  'aliyun-token-plan/qwen3.7-plus': 'Qwen3.7-Plus',
  'deepseek-v4.1-flash': 'DeepSeek-V4.1-Flash',
  'deepseek v4.1 flash': 'DeepSeek-V4.1-Flash',
  'deepseek-v4-1-flash': 'DeepSeek-V4.1-Flash',
  'auto/deepseek-v4.1-flash': 'DeepSeek-V4.1-Flash',
  'aliyun-token-plan/deepseek-v4.1-flash': 'DeepSeek-V4.1-Flash',
  'ds-v4.1-flash': 'DeepSeek-V4.1-Flash',
  'ds快版': 'DeepSeek-V4.1-Flash',
  'ds快板': 'DeepSeek-V4.1-Flash',
  'deepseek-v4-pro': 'DeepSeek-V4-Pro',
  'deepseek v4 pro': 'DeepSeek-V4-Pro',
  'auto/deepseek-v4-pro': 'DeepSeek-V4-Pro',
  'aliyun-token-plan/deepseek-v4-pro': 'DeepSeek-V4-Pro',
  'ds慢版': 'DeepSeek-V4-Pro',
  'ds满血': 'DeepSeek-V4-Pro',
  'deepseek-flash': 'DeepSeek-Flash',
  'ds flash': 'DeepSeek-Flash',
  'deepseek-v3.2': 'DeepSeek-V3.2',
  'glm-5.4': 'GLM-5.4',
  'glm-5.4 (zhipu)': 'GLM-5.4',
  'glm-5-4': 'GLM-5.4',
  'auto/glm-5.4': 'GLM-5.4',
  'aliyun-token-plan/glm-5.4': 'GLM-5.4',
  'openrouter/z-ai/glm-5.4': 'GLM-5.4',
  '智谱5.4': 'GLM-5.4',
  'glm-5.3': 'GLM-5.3',
  'auto/glm-5.3': 'GLM-5.3',
  'z-ai/glm-5.3:free': 'GLM-5.3',
  'kimi-k3.1-pro': 'Kimi-K3.1-Pro',
  'kimi k3.1 pro': 'Kimi-K3.1-Pro',
  'kimi pro': 'Kimi-K3.1-Pro',
  'auto/kimi-k3.1-pro': 'Kimi-K3.1-Pro',
  'step-5': 'Step-5',
  'auto/step-5': 'Step-5',
  'openrouter/stepfun/step-5': 'Step-5',
  'gemini-4-neon': 'Gemini-4-Neon',
  'gemini 4 neon': 'Gemini-4-Neon',
  'gemini-4-neon-low': 'Gemini-4-Neon',
  'gemini-4-neon-medium': 'Gemini-4-Neon',
  'gemini-4-neon-high': 'Gemini-4-Neon',
  'gemini-4-neon-xhigh': 'Gemini-4-Neon',
  'gemini-4-carbon': 'Gemini-4-Carbon',
  'gemini 4 carbon': 'Gemini-4-Carbon',
  'gemini-4-carbon-low': 'Gemini-4-Carbon',
  'gemini-4-carbon-medium': 'Gemini-4-Carbon',
  'gemini-4-carbon-high': 'Gemini-4-Carbon',
  'gemini-4-hydrogen': 'Gemini-4-Hydrogen',
  'gemini 4 hydrogen': 'Gemini-4-Hydrogen',
  'gemini 4 hy': 'Gemini-4-Hydrogen',
  'gemini-4-hydrogen-low': 'Gemini-4-Hydrogen',
  'gemini-4-hydrogen-medium': 'Gemini-4-Hydrogen',
  'gemini-4-hydrogen-high': 'Gemini-4-Hydrogen',
  'gemini-4-hydrogen-xhigh': 'Gemini-4-Hydrogen',
  'claude opus 5.5': 'Claude Opus 5.5',
  'opus 5.5': 'Claude Opus 5.5',
  'claude-opus-5.5': 'Claude Opus 5.5',
  'claude-opus-5-5-low': 'Claude Opus 5.5',
  'claude-opus-5-5-medium': 'Claude Opus 5.5',
  'claude-opus-5-5-high': 'Claude Opus 5.5',
  'openrouter/anthropic/claude-opus-5.5': 'Claude Opus 5.5',
  'claude sonnet 5.5': 'Claude Sonnet 5.5',
  'sonnet 5.5': 'Claude Sonnet 5.5',
  'claude-sonnet-5.5': 'Claude Sonnet 5.5',
  'claude-sonnet-5-5-low': 'Claude Sonnet 5.5',
  'claude-sonnet-5-5-medium': 'Claude Sonnet 5.5',
  'claude-sonnet-5-5-high': 'Claude Sonnet 5.5',
  'openrouter/anthropic/claude-sonnet-5.5': 'Claude Sonnet 5.5',
  'gpt-6.3': 'GPT-6.3',
  'gpt-6.3-astra': 'GPT-6.3',
  'gpt-6.3 astra': 'GPT-6.3',
  'doubao-pro': 'Doubao-Pro',
  '豆包pro': 'Doubao-Pro',
  '豆包快版': 'Doubao-Pro',
  'meta-muse-ember-1.1': 'Meta-Muse-Ember-1.1',
  'muse 1.1': 'Meta-Muse-Ember-1.1',
  'openrouter/meta/muse-ember-1.1:free': 'Meta-Muse-Ember-1.1',
  'mimo-v2.6-flash': 'MiMo-v2.6-Flash',
  'mimo 2.6': 'MiMo-v2.6-Flash',
  'nemotron-3-ultra-550b': 'Nemotron-3-Ultra-550B',
  'nvidia/nemotron-3-ultra-550b-a55b:free': 'Nemotron-3-Ultra-550B',
  'nemotron-3.5-lightning': 'Nemotron-3.5-Lightning',
  'nvidia/nemotron-3.5-lightning:free': 'Nemotron-3.5-Lightning',
  'gemma-4-31b': 'Gemma-4-31B',
  'google/gemma-4-31b-it:free': 'Gemma-4-31B',
  'solar-pro-4': 'Solar-Pro-4',
});

export const MODEL_PROVIDERS = Object.freeze({
  'Qwen4-Max': 'Alibaba',
  'Qwen4-35B': 'Alibaba',
  'Qwen3.8-Max': 'Alibaba',
  'Qwen3.8-Flash': 'Alibaba',
  'Qwen3.7-Plus': 'Alibaba',
  'DeepSeek-V4.1-Flash': 'DeepSeek',
  'DeepSeek-V4-Pro': 'DeepSeek',
  'DeepSeek-Flash': 'DeepSeek',
  'DeepSeek-V3.2': 'DeepSeek',
  'GLM-5.4': 'Zhipu',
  'GLM-5.3': 'Zhipu',
  'Kimi-K3.1-Pro': 'Moonshot',
  'Step-5': 'StepFun',
  'Gemini-4-Neon': 'Google',
  'Gemini-4-Carbon': 'Google',
  'Gemini-4-Hydrogen': 'Google',
  'Claude Opus 5.5': 'Anthropic',
  'Claude Sonnet 5.5': 'Anthropic',
  'GPT-6.3': 'OpenAI',
  'Doubao-Pro': 'ByteDance',
  'Meta-Muse-Ember-1.1': 'Meta',
  'MiMo-v2.6-Flash': 'Xiaomi',
  'Nemotron-3-Ultra-550B': 'NVIDIA',
  'Nemotron-3.5-Lightning': 'NVIDIA',
  'Gemma-4-31B': 'Google',
  'Solar-Pro-4': 'Upstage',
});

export const FORBIDDEN_NICKNAMES = Object.freeze([
  'DS快版',
  'DS快板',
  'DS慢版',
  'DS满血',
  'ds快版',
  'ds慢版',
  '千问Max',
  '千问35B',
  '千问3.7',
  '千问3.8',
  '千问4 Max',
  '千问4 35B',
  '智谱5.4',
  '豆包Pro',
  '豆包快版',
  'DS Flash',
  'DS-V4.1-Flash',
  'Opus 5.5',
  'Gemini 4 Hy',
  'Muse 1.1',
  'MiMo 2.6',
  'Kimi Pro',
  'Qwen4 35B',
]);

const NICKNAME_REPLACEMENTS = [
  [/千问4\s*Max/gi, 'Qwen4-Max'],
  [/千问Max/gi, 'Qwen4-Max'],
  [/千问4\s*35B/gi, 'Qwen4-35B'],
  [/千问35B/gi, 'Qwen4-35B'],
  [/千问3\.8/gi, 'Qwen3.8-Max'],
  [/千问3\.7/gi, 'Qwen3.7-Plus'],
  [/智谱5\.4/gi, 'GLM-5.4'],
  [/豆包快版|豆包Pro/gi, 'Doubao-Pro'],
  [/DS快版|DS快板|ds快版/gi, 'DeepSeek-V4.1-Flash'],
  [/DS慢版|DS满血|ds慢版/gi, 'DeepSeek-V4-Pro'],
  [/DS-V4\.1-Flash/gi, 'DeepSeek-V4.1-Flash'],
  [/DS\s+Flash/gi, 'DeepSeek-Flash'],
  [/(?<!Claude )Opus 5\.5/g, 'Claude Opus 5.5'],
  [/Gemini 4 Hy\b/g, 'Gemini-4-Hydrogen'],
  [/Muse 1\.1\b/g, 'Meta-Muse-Ember-1.1'],
  [/MiMo 2\.6\b/g, 'MiMo-v2.6-Flash'],
  [/Kimi Pro\b/g, 'Kimi-K3.1-Pro'],
  [/\bQwen4 35B\b/g, 'Qwen4-35B'],
];

const PRIVACY_SCRUB_PATTERNS = [
  [/\/Users\/[^\s"'`,;)\]]+/g, '[REDACTED_PATH]'],
  [/\/Volumes\/[^\s"'`,;)\]]+/g, '[REDACTED_PATH]'],
  [/Bearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, 'Bearer [REDACTED]'],
  [/\bsk-(?:ant-|or-|proj-)?[A-Za-z0-9_-]{6,}/g, '[REDACTED_KEY]'],
  [/\bAIza[A-Za-z0-9_-]{6,}/g, '[REDACTED_KEY]'],
  [/\bgh[pousr]_[A-Za-z0-9]{10,}/g, '[REDACTED_KEY]'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+)?/g, '[REDACTED_JWT]'],
  [/\beyJ[A-Za-z0-9_-]{12,}/g, '[REDACTED_TOKEN]'],
  [/harzva/gi, '[REDACTED_ACCOUNT]'],
  [/acct-primary/gi, '[REDACTED_ACCOUNT]'],
];

export function clamp(lo, hi, value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function round4(n) {
  return Math.round((Number(n) || 0) * 10000) / 10000;
}

export function round6(n) {
  return Math.round((Number(n) || 0) * 1e6) / 1e6;
}

export function canonicalizeModelId(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'Unknown-Model';
  const low = s.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(MODEL_CANONICAL_MAP, low)) {
    return MODEL_CANONICAL_MAP[low];
  }
  if (low.startsWith('auto/')) {
    const bare = low.slice(5);
    if (Object.prototype.hasOwnProperty.call(MODEL_CANONICAL_MAP, bare)) {
      return MODEL_CANONICAL_MAP[bare];
    }
  }
  return s;
}

export function canonicalizeHarnessId(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(HARNESS_ALIASES, s)) {
    return HARNESS_ALIASES[s];
  }
  return s || 'react';
}

export function inferProvider(modelId) {
  const canon = canonicalizeModelId(modelId);
  if (Object.prototype.hasOwnProperty.call(MODEL_PROVIDERS, canon)) {
    return MODEL_PROVIDERS[canon];
  }
  const low = canon.toLowerCase();
  if (low.includes('qwen')) return 'Alibaba';
  if (low.includes('deepseek')) return 'DeepSeek';
  if (low.includes('glm')) return 'Zhipu';
  if (low.includes('gemini') || low.includes('gemma')) return 'Google';
  if (low.includes('claude')) return 'Anthropic';
  if (low.includes('gpt')) return 'OpenAI';
  if (low.includes('kimi')) return 'Moonshot';
  if (low.includes('step')) return 'StepFun';
  if (low.includes('nemotron')) return 'NVIDIA';
  if (low.includes('mimo')) return 'Xiaomi';
  if (low.includes('muse')) return 'Meta';
  return 'Other';
}

export function scrubPublicText(input) {
  let s = typeof input === 'string' ? input : String(input ?? '');
  for (const [re, repl] of PRIVACY_SCRUB_PATTERNS) {
    s = s.replace(re, repl);
  }
  for (const [re, repl] of NICKNAME_REPLACEMENTS) {
    s = s.replace(re, repl);
  }
  return s;
}

export function scrubPublicObject(value) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubPublicText(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map((item) => scrubPublicObject(item));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (/^(authorization|api_?key|secret|password|cookie|token_secret)$/i.test(k)) {
        continue;
      }
      out[k] = scrubPublicObject(v);
    }
    return out;
  }
  return value;
}

export function scanPrivacyAndNicknames(text) {
  const s = typeof text === 'string' ? text : JSON.stringify(text);
  const privacyHits = [];
  const nicknameHits = [];

  if (s.includes('/Users/')) privacyHits.push('/Users/');
  if (s.includes('/Volumes/')) privacyHits.push('/Volumes/');
  if (/harzva/i.test(s)) privacyHits.push('harzva');
  if (/acct-primary/i.test(s)) privacyHits.push('acct-primary');
  if (/\bsk-[A-Za-z0-9_-]{6,}/.test(s)) privacyHits.push('sk-');
  if (/\bAIza[A-Za-z0-9_-]{6,}/.test(s)) privacyHits.push('AIza');
  if (/\bgh[pousr]_[A-Za-z0-9]{10,}/.test(s)) privacyHits.push('ghp_');
  if (/\beyJ[A-Za-z0-9_-]{12,}/.test(s)) privacyHits.push('eyJ');
  if (/Bearer\s+[A-Za-z0-9._~+/=-]{6,}/i.test(s)) privacyHits.push('Bearer ');

  for (const nick of FORBIDDEN_NICKNAMES) {
    if (nick === 'Opus 5.5') {
      if (/(?<!Claude )Opus 5\.5/.test(s)) nicknameHits.push(nick);
    } else if (nick === 'Qwen4 35B') {
      if (/\bQwen4 35B\b/.test(s)) nicknameHits.push(nick);
    } else if (s.includes(nick)) {
      nicknameHits.push(nick);
    }
  }

  return {
    privacy_clean: privacyHits.length === 0,
    privacy_hits: [...new Set(privacyHits)],
    forbidden_nicknames_found: nicknameHits.length,
    nickname_hits: [...new Set(nicknameHits)],
  };
}

// ============================================================================
// Glicko-2 (Glickman 2012) — Pairwise + Duplicate Role-Rotation Multi-Seat
// ============================================================================

function gFunc(phi) {
  return 1.0 / Math.sqrt(1.0 + (3.0 * phi * phi) / (Math.PI * Math.PI));
}

function eFunc(mu, muJ, phiJ) {
  const z = clamp(-60.0, 60.0, -gFunc(phiJ) * (mu - muJ));
  return 1.0 / (1.0 + Math.exp(z));
}

export function createGlicko2Player(
  rating = GLICKO2_DEFAULT_RATING,
  rd = GLICKO2_DEFAULT_RD,
  vol = GLICKO2_DEFAULT_VOL,
) {
  return { rating, rd, vol };
}

/**
 * Exact Glickman (2012) Step 1-7 update for a single player over a rating period.
 * `opponents`: Array<{ rating, rd, score, weight? }> where score in [0, 1].
 */
export function glicko2UpdatePlayer(player, opponents, tau = GLICKO2_DEFAULT_TAU) {
  const cur = player || createGlicko2Player();
  const mu = (cur.rating - GLICKO2_DEFAULT_RATING) / GLICKO2_SCALE;
  const phi = Math.max(1e-4, cur.rd / GLICKO2_SCALE);
  const sigma = Math.max(1e-5, cur.vol);

  if (!Array.isArray(opponents) || opponents.length === 0) {
    // Inactive rating period: RD increases by volatility
    const phiStar = Math.sqrt(phi * phi + sigma * sigma);
    return {
      rating: cur.rating,
      rd: clamp(1e-3, GLICKO2_DEFAULT_RD, GLICKO2_SCALE * phiStar),
      vol: sigma,
    };
  }

  let vInv = 0.0;
  let deltaSum = 0.0;

  for (const opp of opponents) {
    const w = Number.isFinite(opp.weight) && opp.weight > 0 ? opp.weight : 1.0;
    const muJ = ((opp.rating ?? GLICKO2_DEFAULT_RATING) - GLICKO2_DEFAULT_RATING) / GLICKO2_SCALE;
    const phiJ = Math.max(1e-4, (opp.rd ?? GLICKO2_DEFAULT_RD) / GLICKO2_SCALE);
    const sJ = clamp(0.0, 1.0, Number(opp.score));
    const gJ = gFunc(phiJ);
    const eJ = eFunc(mu, muJ, phiJ);
    vInv += w * gJ * gJ * eJ * (1.0 - eJ);
    deltaSum += w * gJ * (sJ - eJ);
  }

  if (vInv <= 1e-18) {
    return { rating: cur.rating, rd: cur.rd, vol: sigma };
  }

  const v = 1.0 / vInv;
  const delta = v * deltaSum;
  const deltaSq = delta * delta;
  const phiSq = phi * phi;
  const tauSq = tau * tau;
  const a = Math.log(sigma * sigma);

  const f = (x) => {
    const ex = Math.exp(clamp(-60.0, 60.0, x));
    const term1 = (ex * (deltaSq - phiSq - v - ex)) / (2.0 * Math.pow(phiSq + v + ex, 2));
    return term1 - (x - a) / tauSq;
  };

  // Step 5: Illinois root-finding for volatility sigma'
  let A = a;
  let B;
  if (deltaSq > phiSq + v) {
    B = Math.log(deltaSq - phiSq - v);
  } else {
    let k = 1;
    while (f(a - k * tau) < 0 && k < 60) {
      k += 1;
    }
    B = a - k * tau;
  }

  let fA = f(A);
  let fB = f(B);
  for (let iter = 0; iter < 100; iter += 1) {
    if (Math.abs(B - A) <= GLICKO2_EPSILON) break;
    const denom = fB - fA;
    if (Math.abs(denom) <= 1e-18) break;
    const C = A + ((A - B) * fA) / denom;
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA /= 2.0;
    }
    B = C;
    fB = fC;
  }

  const sigmaNew = Math.exp(clamp(-20.0, 10.0, A / 2.0));
  const phiStar = Math.sqrt(phiSq + sigmaNew * sigmaNew);
  const phiNew = 1.0 / Math.sqrt(1.0 / (phiStar * phiStar) + 1.0 / v);
  const muNew = mu + phiNew * phiNew * deltaSum;

  return {
    rating: round2(GLICKO2_DEFAULT_RATING + GLICKO2_SCALE * muNew),
    rd: round2(clamp(1e-3, GLICKO2_DEFAULT_RD, GLICKO2_SCALE * phiNew)),
    vol: round6(clamp(1e-5, 2.0, sigmaNew)),
  };
}

/**
 * Convert a continuous Duplicate Role-Rotation relative net score difference
 * into a smooth Glicko-2 score in [0, 1].
 */
export function netScoreDiffToExpectedOutcome(diff, scale = 15.0) {
  const d = Number(diff);
  if (!Number.isFinite(d) || Math.abs(d) < 1e-9) return 0.5;
  return clamp(0.0, 1.0, 0.5 + 0.5 * Math.tanh(d / Math.max(1e-3, scale)));
}

/**
 * Process a chronological list of match/comparison events into Glicko-2 ratings.
 *
 * Each event may be:
 *   1) Pairwise: { type: 'pairwise', a, b, score_a: 1|0.5|0, role_rotation?: bool }
 *   2) Multi-seat / Paired-Seed group: {
 *        type: 'group',
 *        role_rotation?: bool,
 *        score_scale?: number,
 *        use_margin?: bool,
 *        participants: [{ model_id, score_norm, rank?, net_score? }]
 *      }
 *
 * Note: For `role_rotation: true` multi-seat groups, pairwise opponents are
 * weighted by `1 / (k - 1)` when `normalizeGroupWeights !== false`, or
 * full pairwise comparisons when `normalizeGroupWeights === false`.
 * Using `normalizeGroupWeights: true` keeps delta N_eff === 1 per group match
 * so rating confidence is never artificially inflated!
 */
export function computeGlicko2Ratings(
  events,
  {
    tau = GLICKO2_DEFAULT_TAU,
    normalizeGroupWeights = true,
    defaultMarginScale = 20.0,
    useMargin = false,
  } = {},
) {
  const ratings = new Map();
  const stats = new Map();

  const ensure = (rawId) => {
    const id = canonicalizeModelId(rawId);
    if (!ratings.has(id)) {
      ratings.set(id, createGlicko2Player());
      stats.set(id, {
        matches_played: 0,
        rating_events: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        multi_seat_rotation_matches: 0,
      });
    }
    return id;
  };

  for (const ev of events || []) {
    if (!ev || typeof ev !== 'object') continue;

    if (Array.isArray(ev.participants) && ev.participants.length >= 2) {
      const uniqueParts = [];
      const seen = new Set();
      for (const p of ev.participants) {
        if (!p || !p.model_id) continue;
        const id = ensure(p.model_id);
        if (seen.has(id)) continue;
        seen.add(id);
        const hasNet = p.net_score !== null && p.net_score !== undefined && p.net_score !== '' && Number.isFinite(Number(p.net_score));
        const hasRank = p.rank !== null && p.rank !== undefined && p.rank !== '' && Number.isFinite(Number(p.rank));
        const metric = hasNet
          ? Number(p.net_score)
          : Number(p.score_norm ?? 0);
        uniqueParts.push({
          model_id: id,
          metric,
          rank: hasRank ? Number(p.rank) : null,
        });
      }
      const k = uniqueParts.length;
      if (k < 2) continue;

      const snapshot = new Map();
      for (const p of uniqueParts) {
        snapshot.set(p.model_id, { ...ratings.get(p.model_id) });
      }
      const w = normalizeGroupWeights ? 1.0 / (k - 1) : 1.0;
      const evUseMargin = ev.use_margin ?? useMargin;
      const scale = ev.score_scale !== null && ev.score_scale !== undefined && Number(ev.score_scale) > 0 ? Number(ev.score_scale) : defaultMarginScale;

      for (let i = 0; i < k; i += 1) {
        const pi = uniqueParts[i];
        const opps = [];
        let pairwiseWin = 0;
        let pairwiseDraw = 0;
        let pairwiseLoss = 0;

        for (let j = 0; j < k; j += 1) {
          if (i === j) continue;
          const pj = uniqueParts[j];
          const snapJ = snapshot.get(pj.model_id);
          let s;
          if (evUseMargin) {
            s = netScoreDiffToExpectedOutcome(pi.metric - pj.metric, scale);
          } else if (pi.rank !== null && pj.rank !== null) {
            s = pi.rank < pj.rank ? 1.0 : pi.rank > pj.rank ? 0.0 : 0.5;
          } else {
            const diff = pi.metric - pj.metric;
            s = diff > 0.05 ? 1.0 : diff < -0.05 ? 0.0 : 0.5;
          }
          if (s > 0.52) pairwiseWin += 1;
          else if (s < 0.48) pairwiseLoss += 1;
          else pairwiseDraw += 1;
          opps.push({ rating: snapJ.rating, rd: snapJ.rd, score: s, weight: w });
        }

        ratings.set(pi.model_id, glicko2UpdatePlayer(snapshot.get(pi.model_id), opps, tau));
        const st = stats.get(pi.model_id);
        st.matches_played += 1;
        st.rating_events += k - 1;
        if (ev.role_rotation) st.multi_seat_rotation_matches += 1;
        if (pairwiseWin > pairwiseLoss) st.wins += 1;
        else if (pairwiseLoss > pairwiseWin) st.losses += 1;
        else st.draws += 1;
      }
      continue;
    }

    if (ev.a && ev.b) {
      const idA = ensure(ev.a);
      const idB = ensure(ev.b);
      if (idA === idB) continue;
      const snapA = { ...ratings.get(idA) };
      const snapB = { ...ratings.get(idB) };
      let scoreA;
      const hasNetDiff = ev.net_diff !== null && ev.net_diff !== undefined && ev.net_diff !== '' && Number.isFinite(Number(ev.net_diff));
      if (hasNetDiff && (ev.use_margin ?? useMargin)) {
        scoreA = netScoreDiffToExpectedOutcome(
          Number(ev.net_diff),
          Number(ev.score_scale ?? defaultMarginScale),
        );
      } else {
        scoreA = clamp(0.0, 1.0, Number(ev.score_a));
      }
      const scoreB = 1.0 - scoreA;
      const weight = Number.isFinite(Number(ev.weight)) && Number(ev.weight) > 0
        ? Number(ev.weight)
        : 1.0;

      ratings.set(idA, glicko2UpdatePlayer(snapA, [{ rating: snapB.rating, rd: snapB.rd, score: scoreA, weight }], tau));
      ratings.set(idB, glicko2UpdatePlayer(snapB, [{ rating: snapA.rating, rd: snapA.rd, score: scoreB, weight }], tau));

      const stA = stats.get(idA);
      const stB = stats.get(idB);
      stA.matches_played += 1;
      stB.matches_played += 1;
      stA.rating_events += 1;
      stB.rating_events += 1;
      if (ev.role_rotation) {
        stA.multi_seat_rotation_matches += 1;
        stB.multi_seat_rotation_matches += 1;
      }
      if (scoreA > 0.52) {
        stA.wins += 1;
        stB.losses += 1;
      } else if (scoreA < 0.48) {
        stA.losses += 1;
        stB.wins += 1;
      } else {
        stA.draws += 1;
        stB.draws += 1;
      }
    }
  }

  const out = {};
  for (const [id, r] of ratings.entries()) {
    const st = stats.get(id);
    const ciHalf = round2(1.96 * r.rd);
    out[id] = {
      model_id: id,
      rating: r.rating,
      rd: r.rd,
      vol: r.vol,
      conservative_rating: round2(r.rating - 2.0 * r.rd),
      ci_95: [round2(r.rating - ciHalf), round2(r.rating + ciHalf)],
      ...st,
    };
  }
  return out;
}

// ============================================================================
// Verified Official Gate, Iso-Token Efficiency, Wall-Clock & 3D Pareto
// ============================================================================

export function evaluateVerifiedGate(entry) {
  const reasons = [];
  if (!entry || typeof entry !== 'object') {
    return { verified: false, reasons: ['missing_entry'] };
  }
  if (Number(entry.rd) > VERIFIED_MAX_RD || !Number.isFinite(Number(entry.rd))) {
    reasons.push(`rd_above_threshold:${entry.rd}>${VERIFIED_MAX_RD}`);
  }
  if (Number(entry.compliance_probes_passed) !== VERIFIED_REQUIRED_PROBES) {
    reasons.push(`compliance_probes_incomplete:${entry.compliance_probes_passed}/${VERIFIED_REQUIRED_PROBES}`);
  }
  if (entry.obs_tier !== OFFICIAL_OBS_TIER) {
    reasons.push(`non_official_obs_tier:${entry.obs_tier}`);
  }
  if (entry.verified_official !== true) {
    reasons.push('verified_official_false');
  }
  if (entry.is_byok === true || entry.track === 'byok') {
    reasons.push('byok_ineligible');
  }
  if (!(Number(entry.matches_played) > 0)) {
    reasons.push('zero_matches_played');
  }
  return {
    verified: reasons.length === 0,
    reasons,
  };
}

/**
 * Iso-Token Budget Efficiency (0..100, higher is better).
 * Rewards high normalized score per 1k tokens and applies an additional
 * super-linear penalty above `budgetTokens` so 20x token burn cannot game Pareto.
 */
export function computeIsoTokenEfficiency(
  avgScoreNorm,
  avgTokensPerMatch,
  budgetTokens = ISO_TOKEN_BUDGET_TOKENS,
) {
  const score = clamp(0, 100, Number(avgScoreNorm) || 0);
  const tokens = Number(avgTokensPerMatch) || 0;
  if (tokens <= 0) {
    return {
      iso_token_efficiency: 0,
      score_per_1k_tokens: 0,
      token_budget_ratio: 0,
    };
  }
  const tokensK = Math.max(0.25, tokens / 1000.0);
  const scorePer1k = score / tokensK;
  const ratio = tokens / Math.max(500, budgetTokens);
  const bloatPenalty = ratio <= 1.0 ? 1.0 : Math.pow(1.0 / ratio, 0.35);
  // Bounded smooth mapping: ~25 score/1k tokens -> ~72, >=50 -> ~91, heavy burn -> <15
  const effectiveDensity = scorePer1k * bloatPenalty;
  const normalized = 100.0 * (1.0 - Math.exp(-effectiveDensity / 18.0));
  return {
    iso_token_efficiency: round2(clamp(0, 100, normalized)),
    score_per_1k_tokens: round4(scorePer1k),
    token_budget_ratio: round4(ratio),
  };
}

/**
 * Wall-Clock Viability score (0..100, higher is better).
 * Fast real-time responses score near 100; sluggish >45s decisions score low.
 */
export function computeWallClockViability(avgWallMs, halfLifeMs = 15000) {
  const ms = Number(avgWallMs);
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  if (ms <= 500) return 100;
  const excess = ms - 500;
  const score = 100.0 * Math.exp((-Math.LN2 * excess) / Math.max(1000, halfLifeMs));
  return round2(clamp(0, 100, score));
}

/**
 * Compute 3D Pareto frontier maximizing ALL three objectives:
 *   x = lockstep_elo (higher better)
 *   y = iso_token_efficiency (higher better)
 *   z = wall_clock_viability (higher better)
 */
export function computePareto3D(rawPoints) {
  const points = (rawPoints || []).map((p) => ({
    model_id: p.model_id,
    provider: p.provider || inferProvider(p.model_id),
    verified: Boolean(p.verified),
    lockstep_elo: round2(Number(p.lockstep_elo ?? p.rating ?? GLICKO2_DEFAULT_RATING)),
    iso_token_efficiency: round2(Number(p.iso_token_efficiency ?? 0)),
    wall_clock_viability: round2(Number(p.wall_clock_viability ?? 0)),
    avg_tokens_per_match: Math.round(Number(p.avg_tokens_per_match ?? 0)),
    avg_wall_ms: Math.round(Number(p.avg_wall_ms ?? 0)),
    rd: round2(Number(p.rd ?? GLICKO2_DEFAULT_RD)),
    pareto_optimal: false,
    dominated_by: [],
  }));

  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const dominators = [];
    for (let j = 0; j < points.length; j += 1) {
      if (i === j) continue;
      const b = points[j];
      const geAll =
        b.lockstep_elo >= a.lockstep_elo &&
        b.iso_token_efficiency >= a.iso_token_efficiency &&
        b.wall_clock_viability >= a.wall_clock_viability;
      const gtAny =
        b.lockstep_elo > a.lockstep_elo ||
        b.iso_token_efficiency > a.iso_token_efficiency ||
        b.wall_clock_viability > a.wall_clock_viability;
      if (geAll && gtAny) {
        dominators.push(b.model_id);
      }
    }
    a.dominated_by = dominators;
    a.pareto_optimal = dominators.length === 0;
  }

  const frontier = points
    .filter((p) => p.pareto_optimal)
    .sort((a, b) => b.lockstep_elo - a.lockstep_elo);

  return {
    axes: {
      x: { key: 'lockstep_elo', label: 'Lockstep Glicko-2 Elo', direction: 'maximize' },
      y: { key: 'iso_token_efficiency', label: 'Iso-Token Efficiency (0–100)', direction: 'maximize' },
      z: { key: 'wall_clock_viability', label: 'Wall-Clock Viability (0–100)', direction: 'maximize' },
    },
    token_budget_tokens: ISO_TOKEN_BUDGET_TOKENS,
    points,
    frontier,
  };
}

// ============================================================================
// Strict Separation & Contamination Validators
// ============================================================================

export function validateZeroContamination({
  officialBoard = [],
  iqRadarEntries = [],
  core6Games = [],
  ood5Games = [],
  officialRecords = [],
  pinnedRuleSemver = PINNED_RULE_SEMVER,
  officialObsTier = OFFICIAL_OBS_TIER,
} = {}) {
  let crossObsTier = 0;
  let crossRuleSemver = 0;
  let byokInOfficial = 0;
  let byokInIqRadar = 0;
  let ood5InCore6 = 0;
  let ocrGamesInCore6 = 0;

  const violations = [];

  for (const row of officialBoard || []) {
    const isByok =
      row.is_byok === true ||
      row.track === 'byok' ||
      row.obs_tier === BYOK_OBS_TIER ||
      row.verified_official === false;
    if (isByok) {
      byokInOfficial += 1;
      violations.push(`byok_in_official:${row.model_id}`);
    }
    if (row.obs_tier !== officialObsTier) {
      crossObsTier += 1;
      violations.push(`board_cross_obs_tier:${row.model_id}:${row.obs_tier}`);
    }
    if (row.rule_semver && row.rule_semver !== pinnedRuleSemver) {
      crossRuleSemver += 1;
      violations.push(`board_cross_rule_semver:${row.model_id}:${row.rule_semver}`);
    }
  }

  for (const rec of officialRecords || []) {
    const isByok =
      rec.is_byok === true ||
      rec.track === 'byok' ||
      rec.obs_tier === BYOK_OBS_TIER ||
      rec.verified_official === false;
    if (isByok) {
      byokInOfficial += 1;
      violations.push(`record_byok_in_official:${rec.model_id}:${rec.game_id}`);
    }
    if (rec.obs_tier !== officialObsTier) {
      crossObsTier += 1;
      violations.push(`record_cross_obs_tier:${rec.model_id}:${rec.obs_tier}`);
    }
    if (rec.rule_semver !== pinnedRuleSemver) {
      crossRuleSemver += 1;
      violations.push(`record_cross_rule_semver:${rec.model_id}:${rec.rule_semver}`);
    }
  }

  for (const entry of iqRadarEntries || []) {
    const isByok =
      entry.is_byok === true ||
      entry.track === 'byok' ||
      entry.obs_tier !== officialObsTier ||
      entry.verified_official !== true;
    if (isByok) {
      byokInIqRadar += 1;
      violations.push(`byok_in_iq_radar:${entry.model_id}`);
    }
  }

  const core6Ids = new Set();
  for (const g of core6Games || []) {
    const gid = String(g.game_id || '').toLowerCase();
    if (gid) core6Ids.add(gid);
    for (const a of g.aliases || []) core6Ids.add(String(a).toLowerCase());
    if (/ocr/i.test(String(g.score_mode || ''))) {
      ocrGamesInCore6 += 1;
      violations.push(`ocr_game_in_core6:${g.game_id}`);
    }
  }

  for (const ood of ood5Games || []) {
    const candidates = [
      ood.game_id,
      ood.slot_id,
      ood.source_game_id,
      ood.canonical_id,
    ]
      .filter(Boolean)
      .map((x) => String(x).toLowerCase());
    if (candidates.some((c) => core6Ids.has(c))) {
      ood5InCore6 += 1;
      violations.push(`ood5_in_core6:${candidates.join(',')}`);
    }
  }

  return {
    ok:
      crossObsTier === 0 &&
      crossRuleSemver === 0 &&
      byokInOfficial === 0 &&
      byokInIqRadar === 0 &&
      ood5InCore6 === 0 &&
      ocrGamesInCore6 === 0,
    cross_obs_tier: crossObsTier,
    cross_rule_semver: crossRuleSemver,
    byok_in_official: byokInOfficial,
    byok_in_iq_radar: byokInIqRadar,
    ood5_in_core6: ood5InCore6,
    ocr_games_in_core6: ocrGamesInCore6,
    violations,
  };
}

/**
 * Physically split mixed candidate records into Official (`tier0_official` +
 * `verified_official === true` + pinned `rule_semver`) and BYOK/Excluded buckets.
 */
export function partitionRecordsByTrack(records, pinnedRuleSemver = PINNED_RULE_SEMVER) {
  const official = [];
  const byok = [];
  const rejected = [];

  for (const rec of records || []) {
    if (!rec || typeof rec !== 'object') continue;
    const isByok =
      rec.track === 'byok' ||
      rec.obs_tier === BYOK_OBS_TIER ||
      rec.is_byok === true ||
      rec.verified_official === false;

    if (isByok) {
      byok.push({ ...rec, obs_tier: BYOK_OBS_TIER, verified_official: false, track: 'byok' });
      continue;
    }

    if (rec.obs_tier !== OFFICIAL_OBS_TIER) {
      rejected.push({ reason: 'cross_obs_tier', obs_tier: rec.obs_tier, game_id: rec.game_id, model_id: rec.model_id });
      continue;
    }
    if (rec.rule_semver !== pinnedRuleSemver) {
      rejected.push({ reason: 'cross_rule_semver', rule_semver: rec.rule_semver, game_id: rec.game_id, model_id: rec.model_id });
      continue;
    }
    if (rec.verified_official !== true) {
      rejected.push({ reason: 'unverified_official', game_id: rec.game_id, model_id: rec.model_id });
      continue;
    }

    official.push(rec);
  }

  return { official, byok, rejected };
}
