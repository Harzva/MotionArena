#!/usr/bin/env node
/**
 * MotionArena M4 Weekly IQ Canary + Monthly OOD-5 Blind Rotation + 30-Day Tier-B Hygiene
 * Pure Node.js ESM stdlib only (zero external npm dependencies).
 *
 * Usage:
 *   node weekly_monthly_pulse.mjs [--mode weekly|monthly-ood|hygiene|all]
 *                                 [--dry-run] [--month YYYY-MM] [--threshold 30]
 *                                 [--telemetry <path>] [--out-dir <path>]
 *                                 [--canary-files <a,b>] [--extra-trace <path>]
 *                                 [--prev-pool <path>]
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, "..", "..");
const DEFAULT_VAULT_CATALOG = path.resolve(
  DEFAULT_REPO_ROOT,
  "..",
  "Builds",
  "motionarena-h5-vault",
  "catalog",
  "vault_catalog.json"
);
const DEFAULT_OUT_DIR = path.join(__dirname, "pulse");

// Mirrors benchmark/iq_health_scorer.py exact constants
const IQ_CONSTANTS = Object.freeze({
  windowDays: 30,
  madScale: 1.4826,
  madFloor: 0.02,
  degradedMadThreshold: 2.5,
  watchMadThreshold: 1.5,
  minRelativeDrop: 0.08,
  invalidActionRateThreshold: 0.10,
  binomAlpha: 0.01,
  p0Min: 0.005,
  p0Max: 0.25,
  defaultP0: 0.02,
});

// Core-6 canonical IDs + aliases + pending Slot #3 candidates (always protected / excluded from OOD-5)
const DEFAULT_CORE6_EXCLUSIONS = Object.freeze([
  "magic_tower",
  "magic-tower",
  "magic_tower_classic_10f",
  "waky_musket_brawl",
  "waky-musket-brawl",
  "nas_waky_musket_brawl",
  "fc_tank",
  "fc-tank",
  "fc_tank_coop",
  "fc_tank_2ai_coop",
  "tank_code_policy",
  "tank-code-as-policy",
  "p80-52-tank",
  "h5-02",
  "h5-03",
  "wakr_ra2_gonghui",
  "wakr-ra2-gonghui",
  "ra2_gonghui_webgl",
  "rts_ra2_wc3",
  "rails",
  "caravan",
  "doudizhu",
  "sealed_bid",
  "sealed-bid",
  "qipashuo",
  "qipashuo_debate",
]);

// Tier-S showcase & canary-pinned games (never archived, excluded from OOD-5 blind reserve)
const DEFAULT_TIER_S_PROTECTED = Object.freeze([
  "p80-04-pvz",
  "pvz_survival",
  "p80-59-shenjingmao",
  "nervous_cat",
  "h5-09",
  "h5_arcade_blind",
  "h5-47",
  "h5_2048",
  "wsop_holdem",
  "moonlit_werewolf",
  "gametheory_trilogy",
]);

const OFFICIAL_CHANNELS = new Set([
  "agy_ultra_subscription",
  "official",
  "official_verified",
  "tier0_official",
  "magpie_official",
  "local_official_pool",
  "botstudio_official",
]);

const BYOK_KEY_PATTERNS = [
  /\bbyok\b/i,
  /byok_/i,
  /user_key/i,
  /custom_key/i,
  /bring_your_own/i,
  /community_key/i,
];

const PRIVACY_PATTERNS = [
  { id: "abs_users_path", re: /\/Users\/[^\s"',;)\]]+/g, repl: "[REDACTED_PATH]" },
  { id: "abs_volumes_path", re: /\/Volumes\/[^\s"',;)\]]+/g, repl: "[REDACTED_PATH]" },
  { id: "bearer_tok", re: /Bearer\s+[A-Za-z0-9._~+/=-]+/gi, repl: "Bearer [REDACTED]" },
  { id: "sk_key", re: /\bsk-[A-Za-z0-9_-]{6,}/g, repl: "[REDACTED_KEY]" },
  { id: "aiza_key", re: /\bAIza[A-Za-z0-9_-]{6,}/g, repl: "[REDACTED_KEY]" },
  { id: "ghp_key", re: /\bghp_[A-Za-z0-9]{10,}/g, repl: "[REDACTED_KEY]" },
  { id: "jwt_tok", re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g, repl: "[REDACTED_JWT]" },
  { id: "acct_harzva", re: /harzva/gi, repl: "[REDACTED_ACCOUNT]" },
  { id: "acct_haozehua", re: /acct-primary/gi, repl: "[REDACTED_ACCOUNT]" },
];

const PRIVACY_CHECK_LITERALS = [
  { id: "path_users", re: /\/Users\// },
  { id: "path_volumes", re: /\/Volumes\// },
  { id: "acct_a", re: /harzva/i },
  { id: "acct_b", re: /acct-primary/i },
  { id: "key_sk", re: /sk-[A-Za-z0-9_-]{4,}/ },
  { id: "key_aiza", re: /AIza[A-Za-z0-9_-]{4,}/ },
  { id: "key_ghp", re: /ghp_[A-Za-z0-9]{4,}/ },
  { id: "key_jwt", re: /eyJ[A-Za-z0-9_-]{6,}/ },
  { id: "bearer_raw", re: /Bearer\s+[A-Za-z0-9._~+/=-]{4,}/i },
];

const EXTRA_FORBIDDEN_NICKNAMES = [
  "DS快版",
  "DS快板",
  "DS慢版",
  "DS满血",
  "ds快版",
  "ds慢版",
  "千问Max",
  "千问35B",
  "千问3.7",
  "千问3.8",
  "智谱5.4",
  "豆包Pro",
  "豆包快版",
  "DS Flash",
  "DS-V4.1-Flash",
  "Opus 5.5",
  "Gemini 4 Hy",
  "Muse 1.1",
  "MiMo 2.6",
  "Kimi Pro",
  "Qwen4 35B",
];

// ---------- Pure Utility Helpers ----------

function sha256Hex(str) {
  return crypto.createHash("sha256").update(String(str), "utf8").digest("hex");
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function roundN(v, digits = 4) {
  if (!Number.isFinite(v)) return 0;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

function median(values) {
  const clean = values.filter((x) => Number.isFinite(x)).slice().sort((a, b) => a - b);
  if (clean.length === 0) return 0;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
}

function percentile(values, q) {
  const clean = values
    .filter((x) => Number.isFinite(x) && x >= 0)
    .slice()
    .sort((a, b) => a - b);
  if (clean.length === 0) return 0;
  if (clean.length === 1) return clean[0];
  const pos = clamp(q, 0, 1) * (clean.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return clean[lo];
  return clean[lo] + (clean[hi] - clean[lo]) * (pos - lo);
}

/** Lanczos approximation of ln(Gamma(z)) accurate to ~1e-13 for z > 0. */
function logGamma(z) {
  const g = 7;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm = z - 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) {
    x += p[i] / (zm + i);
  }
  const t = zm + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

/** Exact one-sided upper-tail binomial p-value P(X >= k | n, p0) in log-space. */
export function exactBinomialPValue(k, n, p0) {
  const ki = Math.floor(Number(k));
  const ni = Math.floor(Number(n));
  const p = Number(p0);
  if (ni <= 0 || ki <= 0) return 1.0;
  if (ki > ni) return 0.0;
  if (!Number.isFinite(p) || p <= 0) return 0.0;
  if (p >= 1) return 1.0;

  const logP = Math.log(p);
  const logQ = Math.log1p(-p);
  const lgN1 = logGamma(ni + 1);
  const logTerms = [];
  for (let i = ki; i <= ni; i++) {
    logTerms.push(lgN1 - logGamma(i + 1) - logGamma(ni - i + 1) + i * logP + (ni - i) * logQ);
  }
  const maxLp = Math.max(...logTerms);
  let sum = 0;
  for (const lp of logTerms) sum += Math.exp(lp - maxLp);
  const logTail = maxLp + Math.log(sum);
  return logTail >= 0 ? 1.0 : clamp(Math.exp(logTail), 0.0, 1.0);
}

/** Trailing rolling median + scaled MAD (1.4826 * median(|x - med|)) with floor. */
export function rollingMedianMad(values, window = IQ_CONSTANTS.windowDays, madFloor = IQ_CONSTANTS.madFloor) {
  let clean = values.filter((x) => Number.isFinite(x));
  if (window > 0) clean = clean.slice(-window);
  if (clean.length === 0) return { median: 0, mad: madFloor };
  const med = median(clean);
  const devs = clean.map((v) => Math.abs(v - med));
  const madScaled = IQ_CONSTANTS.madScale * median(devs);
  return { median: med, mad: Math.max(madScaled, madFloor) };
}

function readJsonIfExists(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function readJsonlIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, "utf8");
  const rows = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      rows.push(JSON.parse(trimmed));
    } catch {
      rows.push({ _parse_error: true });
    }
  }
  return rows;
}

function toRelativeDisplayPath(filePath, repoRoot) {
  const rel = path.relative(repoRoot, filePath).split(path.sep).join("/");
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) return rel;
  return path.basename(filePath);
}

function currentMonthCst() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function shiftMonth(ym, deltaMonths) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
  if (!match) return currentMonthCst();
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1 + deltaMonths;
  const dt = new Date(Date.UTC(year, monthIdx, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function redactText(str, maxLen = 120) {
  let out = String(str ?? "").replace(/\s+/g, " ").trim();
  for (const pat of PRIVACY_PATTERNS) {
    out = out.replace(pat.re, pat.repl);
  }
  if (maxLen > 3 && out.length > maxLen) {
    out = `${out.slice(0, maxLen - 1).trimEnd()}…`;
  }
  return out;
}

function buildCanonicalAliasMap(suiteJson) {
  const aliasMap = new Map();
  const providers = new Map();
  const models = suiteJson?.model_canonical_names || {};
  for (const [canonId, entry] of Object.entries(models)) {
    aliasMap.set(canonId.toLowerCase(), canonId);
    providers.set(canonId, entry.provider || "Unknown");
    for (const a of entry.aliases || []) {
      aliasMap.set(String(a).toLowerCase(), canonId);
    }
  }
  return { aliasMap, providers };
}

function loadForbiddenNicknames(suiteJson, contractJson) {
  const set = new Set(EXTRA_FORBIDDEN_NICKNAMES);
  for (const n of suiteJson?.forbidden_model_nicknames || []) {
    if (typeof n === "string" && n.trim()) set.add(n.trim());
  }
  for (const n of contractJson?.honesty_and_topology_invariants?.forbidden_nicknames || []) {
    if (typeof n === "string" && n.trim()) set.add(n.trim());
  }
  return [...set].sort();
}

function verifyPrivacyAndNicknames(text, forbiddenNicknames, label) {
  const hits = [];
  for (const pat of PRIVACY_CHECK_LITERALS) {
    if (pat.re.test(text)) hits.push(`privacy:${pat.id}`);
  }
  for (const nick of forbiddenNicknames) {
    if (!nick) continue;
    if (nick === "Opus 5.5") {
      if (/(?<!Claude )Opus 5\.5/.test(text)) hits.push("nickname:Opus 5.5");
    } else if (nick === "Qwen4 35B") {
      if (/\bQwen4 35B\b/.test(text)) hits.push("nickname:Qwen4 35B");
    } else if (text.includes(nick)) {
      hits.push(`nickname:${nick}`);
    }
  }
  if (hits.length > 0) {
    throw new Error(`Fail-closed privacy/nickname gate failed for ${label}: ${[...new Set(hits)].join(", ")}`);
  }
  return { clean: true, hits: [] };
}

function parseCliArgs(argv) {
  const opts = {
    mode: "all",
    dryRun: true,
    month: currentMonthCst(),
    threshold: 30,
    repoRoot: DEFAULT_REPO_ROOT,
    vaultCatalog: DEFAULT_VAULT_CATALOG,
    outDir: DEFAULT_OUT_DIR,
    telemetryPath: null,
    canaryFiles: null,
    extraTrace: null,
    prevPoolPath: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--mode" && argv[i + 1]) opts.mode = String(argv[++i]).toLowerCase();
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--no-dry-run") {
      // Production catalogs remain strictly read-only; pulse outputs only write to outDir
      opts.dryRun = true;
      opts.explicitWriteRequested = true;
    } else if (a === "--month" && argv[i + 1]) opts.month = String(argv[++i]);
    else if (a === "--threshold" && argv[i + 1]) opts.threshold = Math.max(1, Number(argv[++i]) || 30);
    else if (a === "--root" && argv[i + 1]) opts.repoRoot = path.resolve(argv[++i]);
    else if (a === "--vault-catalog" && argv[i + 1]) opts.vaultCatalog = path.resolve(argv[++i]);
    else if (a === "--out-dir" && argv[i + 1]) opts.outDir = path.resolve(argv[++i]);
    else if (a === "--telemetry" && argv[i + 1]) opts.telemetryPath = path.resolve(argv[++i]);
    else if (a === "--canary-files" && argv[i + 1]) {
      opts.canaryFiles = String(argv[++i])
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (a === "--extra-trace" && argv[i + 1]) opts.extraTrace = path.resolve(argv[++i]);
    else if (a === "--prev-pool" && argv[i + 1]) opts.prevPoolPath = path.resolve(argv[++i]);
  }
  if (!["weekly", "monthly-ood", "hygiene", "all"].includes(opts.mode)) {
    throw new Error(`Invalid --mode "${opts.mode}". Expected weekly | monthly-ood | hygiene | all.`);
  }
  if (!/^\d{4}-\d{2}$/.test(opts.month)) {
    throw new Error(`Invalid --month "${opts.month}". Expected YYYY-MM.`);
  }
  return opts;
}

// ---------- Mode 1: Weekly IQ Canary (Official-Only) ----------

/**
 * Physical Official-Only firewall for S2 IQ Radar & Weekly Canary.
 * Rejects ANY BYOK, community, unverified, or unknown-channel record.
 */
export function classifyOfficialOnlyRecord(rec) {
  if (!rec || typeof rec !== "object" || rec._parse_error) {
    return { allowed: false, reason: "INVALID_JSON_RECORD" };
  }
  if (rec.verified_official === false) {
    return { allowed: false, reason: "VERIFIED_OFFICIAL_FALSE" };
  }
  if (rec.is_byok === true || rec.byok === true) {
    return { allowed: false, reason: "BYOK_FLAG_TRUE" };
  }
  const obsTier = String(rec.obs_tier || "").trim().toLowerCase();
  if (obsTier && obsTier !== "tier0_official") {
    return { allowed: false, reason: `NON_OFFICIAL_OBS_TIER:${obsTier}` };
  }
  const track = String(rec.track || "").trim().toLowerCase();
  if (track && (track.includes("byok") || track.includes("community"))) {
    return { allowed: false, reason: `NON_OFFICIAL_TRACK:${track}` };
  }
  const keySrc = String(rec.api_key_source || rec.key_source || "").trim().toLowerCase();
  if (keySrc && (keySrc.includes("byok") || keySrc.includes("user") || keySrc.includes("custom"))) {
    return { allowed: false, reason: `BYOK_KEY_SOURCE:${keySrc}` };
  }
  const channelFields = [
    String(rec.billing_channel || ""),
    String(rec.channel || ""),
    String(rec.provider_channel || ""),
    String(rec.route_version || ""),
    String(rec.source || ""),
  ];
  for (const val of channelFields) {
    for (const re of BYOK_KEY_PATTERNS) {
      if (re.test(val)) {
        return { allowed: false, reason: "BYOK_CHANNEL_PATTERN" };
      }
    }
  }
  const billingChannel = String(rec.billing_channel || rec.channel || "").trim().toLowerCase();
  const explicitlyOfficial =
    rec.verified_official === true ||
    obsTier === "tier0_official" ||
    (billingChannel && OFFICIAL_CHANNELS.has(billingChannel));
  if (!explicitlyOfficial) {
    return { allowed: false, reason: "UNVERIFIED_CHANNEL" };
  }
  return { allowed: true, reason: "OFFICIAL_VERIFIED" };
}

function isCanaryInfraFailure(statusStr, errStr) {
  const st = String(statusStr || "").toUpperCase();
  const er = String(errStr || "").toUpperCase();
  if (["SKIPPED_QUOTA", "AGY_EXIT_1", "ERROR", "TIMEOUT", "INFRA_ERROR"].includes(st)) return true;
  if (st.includes("EXIT_")) return true;
  if (/AGY_EXIT_|EXIT_\d+|QUOTA|TIMEOUT|HTTP 429|HTTP 50[234]/.test(er)) return true;
  return false;
}

function evaluateModelWeeklyStatus({
  score,
  baselineScores,
  invalidK,
  invalidN,
  baselineInvalidRate,
  infraErrors,
  totalCalls,
  ruleSemver,
  pinnedSemver,
  temp0Confirmed = false,
  consecutiveWindows = 1,
}) {
  const { median: scoreMed, mad: scoreMad } = rollingMedianMad(
    baselineScores,
    IQ_CONSTANTS.windowDays,
    IQ_CONSTANTS.madFloor
  );
  const hasBaseline = baselineScores.length > 0;
  const relDrop = hasBaseline && scoreMed > 0 ? (scoreMed - score) / Math.max(scoreMed, 1e-6) : 0;
  const zScore = hasBaseline ? (score - scoreMed) / Math.max(scoreMad, 1e-6) : 0;
  const invRate = invalidN > 0 ? clamp(invalidK / invalidN, 0, 1) : 0;
  const p0 = clamp(
    Number.isFinite(baselineInvalidRate) ? baselineInvalidRate : IQ_CONSTANTS.defaultP0,
    IQ_CONSTANTS.p0Min,
    IQ_CONSTANTS.p0Max
  );
  const binomP = invalidN > 0 ? exactBinomialPValue(invalidK, invalidN, p0) : 1.0;
  const reasonCodes = [];

  if (pinnedSemver && ruleSemver && String(ruleSemver) !== String(pinnedSemver)) {
    reasonCodes.push("RULE_SEMVER_CHANGED");
    if (infraErrors > 0) reasonCodes.push("INFRA_ERROR_SPIKE");
    return {
      status: "VERSION_SHIFT",
      radar_status: "VERSION_SHIFT",
      score_median: roundN(scoreMed, 4),
      score_mad: roundN(scoreMad, 4),
      z_score: roundN(zScore, 4),
      relative_drop: roundN(relDrop, 4),
      invalid_action_rate: roundN(invRate, 4),
      p0_clamped: roundN(p0, 4),
      binom_p_value: roundN(binomP, 8),
      reason_codes: reasonCodes,
    };
  }

  const scoreSevere =
    hasBaseline &&
    score < scoreMed - IQ_CONSTANTS.degradedMadThreshold * scoreMad &&
    relDrop >= IQ_CONSTANTS.minRelativeDrop;
  const scoreWatch =
    hasBaseline &&
    !scoreSevere &&
    score < scoreMed - IQ_CONSTANTS.watchMadThreshold * scoreMad;
  const invalidSevere =
    invalidN > 0 &&
    invRate >= IQ_CONSTANTS.invalidActionRateThreshold &&
    binomP < IQ_CONSTANTS.binomAlpha;
  const invalidWatch =
    !invalidSevere &&
    invalidN > 0 &&
    ((invRate >= 0.08 && binomP < 0.05) || invRate >= IQ_CONSTANTS.invalidActionRateThreshold);
  const infraSpike = infraErrors > 0;

  if (scoreSevere) reasonCodes.push("SCORE_DROP_GT_2_5_MAD");
  if (invalidSevere) reasonCodes.push("INVALID_ACTION_BINOM_SPIKE");
  if (scoreWatch) reasonCodes.push("SCORE_DIP_WATCH");
  if (invalidWatch) reasonCodes.push("INVALID_ACTION_WATCH");
  if (infraSpike) reasonCodes.push("INFRA_ERROR_SPIKE");

  const confirmed = Boolean(temp0Confirmed) || consecutiveWindows >= 2;
  let status = "PASS";
  let radarStatus = "HEALTHY";

  if (scoreSevere || invalidSevere) {
    if (confirmed) {
      reasonCodes.push(temp0Confirmed ? "TEMP0_CONFIRMED" : "CONSECUTIVE_WINDOWS_CONFIRMED");
      status = "DRIFT";
      radarStatus = "CONFIRMED_DEGRADED";
    } else {
      reasonCodes.push("AWAITING_CONFIRMATION");
      status = "WARN";
      radarStatus = "INFRA_OR_WATCH";
    }
  } else if (scoreWatch || invalidWatch || infraSpike) {
    status = "WARN";
    radarStatus = "INFRA_OR_WATCH";
  } else {
    reasonCodes.push("WITHIN_BASELINE");
  }

  return {
    status,
    radar_status: radarStatus,
    score_median: roundN(scoreMed, 4),
    score_mad: roundN(scoreMad, 4),
    z_score: roundN(zScore, 4),
    relative_drop: roundN(relDrop, 4),
    invalid_action_rate: roundN(invRate, 4),
    p0_clamped: roundN(p0, 4),
    binom_p_value: roundN(binomP, 8),
    reason_codes: reasonCodes,
  };
}

function runByokFirewallSelfTest() {
  const probes = [
    { name: "obs_tier_byok_community", rec: { obs_tier: "byok_community", verified_official: true, billing_channel: "official" } },
    { name: "verified_official_false", rec: { obs_tier: "tier0_official", verified_official: false, billing_channel: "official" } },
    { name: "is_byok_true", rec: { is_byok: true, billing_channel: "agy_ultra_subscription" } },
    { name: "billing_channel_byok_user_key", rec: { billing_channel: "byok_user_key" } },
    { name: "track_community", rec: { track: "byok_community", obs_tier: "tier0_official" } },
    { name: "valid_official_control", rec: { billing_channel: "agy_ultra_subscription", status: "COMPLETED" }, expectAllowed: true },
  ];
  const results = probes.map((p) => {
    const verdict = classifyOfficialOnlyRecord(p.rec);
    const expected = Boolean(p.expectAllowed);
    return { probe: p.name, allowed: verdict.allowed, reason: verdict.reason, passed: verdict.allowed === expected };
  });
  return {
    synthetic_unit_test: true,
    isolated_from_real_traces: true,
    total: results.length,
    passed: results.every((r) => r.passed),
    byok_probes_rejected: results.filter((r) => r.probe !== "valid_official_control" && !r.allowed).length,
    results,
  };
}

function runWeeklyCanary(opts, suiteJson) {
  const canarySuitePath = path.join(opts.repoRoot, "benchmark", "canary_suite.v1.json");
  const canarySuite = readJsonIfExists(canarySuitePath);
  const pinnedVersion = String(canarySuite?.version || "1.0.0");
  const { aliasMap, providers } = buildCanonicalAliasMap(suiteJson);

  const tracesDir = path.join(opts.repoRoot, "traces");
  let tracePaths = [];
  if (opts.canaryFiles && opts.canaryFiles.length > 0) {
    tracePaths = opts.canaryFiles.map((f) => (path.isAbsolute(f) ? f : path.resolve(opts.repoRoot, f)));
  } else if (fs.existsSync(tracesDir)) {
    tracePaths = fs
      .readdirSync(tracesDir)
      .filter((f) => f.endsWith(".jsonl") && /canary/i.test(f))
      .sort()
      .map((f) => path.join(tracesDir, f));
  }
  if (opts.extraTrace) tracePaths.push(opts.extraTrace);

  const accepted = [];
  const rejected = [];
  let byokRejectedCount = 0;
  let versionMismatchCount = 0;
  const sourceSummaries = [];

  for (const tp of tracePaths) {
    const rel = toRelativeDisplayPath(tp, opts.repoRoot);
    const rows = readJsonlIfExists(tp);
    let fileAccepted = 0;
    let fileRejected = 0;
    let fileByok = 0;
    for (const rec of rows) {
      const verdict = classifyOfficialOnlyRecord(rec);
      if (!verdict.allowed) {
        fileRejected++;
        if (
          verdict.reason.includes("BYOK") ||
          verdict.reason.includes("NON_OFFICIAL") ||
          verdict.reason === "VERIFIED_OFFICIAL_FALSE"
        ) {
          fileByok++;
          byokRejectedCount++;
        }
        rejected.push({
          source_file: rel,
          reason: verdict.reason,
          case_id: redactText(rec?.case_id || "unknown", 48),
        });
        continue;
      }
      const rawModel = String(rec.model_id || "Unknown");
      const canonModel = aliasMap.get(rawModel.toLowerCase()) || redactText(rawModel, 64);
      const recSemver = String(rec.canary_suite_version || rec.rule_semver || pinnedVersion);
      if (recSemver !== pinnedVersion) versionMismatchCount++;
      const isInfra = isCanaryInfraFailure(rec.status, rec.error_reason);
      const valid = !isInfra && Boolean(rec.valid !== false && rec.status === "COMPLETED");
      const score = Number.isFinite(Number(rec.score)) ? clamp(Number(rec.score), 0, 1) : 0;
      accepted.push({
        source_file: rel,
        model_id: canonModel,
        dimension: String(rec.dimension || "unknown"),
        case_id: redactText(rec.case_id || `${rec.game_id || "case"}:${rec.seed || 0}`, 48),
        rule_semver: recSemver,
        billing_channel: String(rec.billing_channel || "official"),
        score,
        valid,
        exact_match: Boolean(rec.exact_match),
        is_infra: isInfra,
        tokens: Number(rec.tokens) || (Number(rec.prompt_tokens) || 0) + (Number(rec.completion_tokens) || 0),
        latency_ms: Number(rec.latency_ms) || 0,
        timestamp: String(rec.timestamp || ""),
      });
      fileAccepted++;
    }
    sourceSummaries.push({
      file: rel,
      total_rows: rows.length,
      accepted_official: fileAccepted,
      rejected_non_official: fileRejected,
      byok_rejected: fileByok,
    });
  }

  // Group by model & evaluate MAD/binomial status (same-semver canary baseline check)
  const byModel = new Map();
  for (const r of accepted) {
    if (!byModel.has(r.model_id)) byModel.set(r.model_id, []);
    byModel.get(r.model_id).push(r);
  }

  const iqHealthRef = readJsonIfExists(path.join(opts.repoRoot, "data", "iq_health.json"));
  const iqRefMap = new Map();
  for (const m of iqHealthRef?.models || []) {
    iqRefMap.set(m.model_id, m);
  }

  const modelsOut = [];
  for (const modelId of [...byModel.keys()].sort()) {
    const recs = byModel.get(modelId).slice().sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    const nonInfra = recs.filter((r) => !r.is_infra);
    const infraCount = recs.length - nonInfra.length;
    const invalidK = nonInfra.filter((r) => !r.valid).length;
    const invalidN = nonInfra.length;
    const avgScore = nonInfra.length > 0 ? nonInfra.reduce((s, r) => s + r.score, 0) / nonInfra.length : 0;
    const exactMatches = nonInfra.filter((r) => r.exact_match).length;
    const uniqueSemvers = [...new Set(recs.map((r) => r.rule_semver))];
    const effectiveSemver = uniqueSemvers.length === 1 ? uniqueSemvers[0] : uniqueSemvers[uniqueSemvers.length - 1];
    const dimsCovered = [...new Set(recs.map((r) => r.dimension))].sort();
    const totalTokens = recs.reduce((s, r) => s + r.tokens, 0);
    const lats = recs.map((r) => r.latency_ms).filter((v) => v > 0);
    const dates = [...new Set(recs.map((r) => r.timestamp.slice(0, 10)).filter(Boolean))].sort();

    // Only use historical same-model prior dates inside canary traces for rolling MAD baseline
    const priorDates = dates.slice(0, -1);
    const priorDailyScores = priorDates
      .map((d) => {
        const dr = nonInfra.filter((r) => r.timestamp.slice(0, 10) === d);
        return dr.length > 0 ? dr.reduce((s, r) => s + r.score, 0) / dr.length : null;
      })
      .filter((v) => v !== null);

    const evaluation = evaluateModelWeeklyStatus({
      score: avgScore,
      baselineScores: priorDailyScores,
      invalidK,
      invalidN,
      baselineInvalidRate: IQ_CONSTANTS.defaultP0,
      infraErrors: infraCount,
      totalCalls: recs.length,
      ruleSemver: effectiveSemver,
      pinnedSemver: pinnedVersion,
      temp0Confirmed: false,
      consecutiveWindows: 1,
    });

    const ref = iqRefMap.get(modelId);
    modelsOut.push({
      model_id: modelId,
      provider: providers.get(modelId) || "Unknown",
      status: evaluation.status,
      radar_status: evaluation.radar_status,
      rule_semver: effectiveSemver,
      rule_semver_pinned: effectiveSemver === pinnedVersion,
      cases_total: recs.length,
      cases_completed_valid: invalidN - invalidK,
      exact_matches: exactMatches,
      infra_error_count: infraCount,
      invalid_action_k: invalidK,
      invalid_action_n: invalidN,
      score: roundN(avgScore, 4),
      score_median_baseline: evaluation.score_median,
      score_mad: evaluation.score_mad,
      z_score: evaluation.z_score,
      relative_drop: evaluation.relative_drop,
      invalid_action_rate: evaluation.invalid_action_rate,
      binom_p_value: evaluation.binom_p_value,
      baseline_mode: priorDailyScores.length > 0 ? "canary_rolling_30d" : "bootstrap_first_window",
      dimensions_covered: dimsCovered,
      total_tokens: totalTokens,
      latency_p95_ms: roundN(percentile(lats, 0.95), 1),
      reason_codes: evaluation.reason_codes,
      obs_tier: "tier0_official",
      byok_records: 0,
      iq_health_reference_status: ref?.status || null,
    });
  }

  const statusCounts = { PASS: 0, WARN: 0, VERSION_SHIFT: 0, DRIFT: 0 };
  for (const m of modelsOut) statusCounts[m.status] = (statusCounts[m.status] || 0) + 1;
  const overallStatus =
    statusCounts.DRIFT > 0
      ? "DRIFT"
      : statusCounts.WARN > 0
      ? "WARN"
      : statusCounts.VERSION_SHIFT > 0
      ? "VERSION_SHIFT"
      : "PASS";

  return {
    check: "weekly_iq_canary",
    canary_suite_schema: canarySuite?.schema || "motionarena.canary_suite.v1",
    canary_suite_version_pinned: pinnedVersion,
    canary_dimension_count: Number(canarySuite?.dimension_count || 6),
    rule_semver_pin_ok: versionMismatchCount === 0,
    version_mismatch_count: versionMismatchCount,
    track: "official_only",
    byok_firewall_enabled: true,
    byok_rejected_count: byokRejectedCount,
    byok_leaked_count: 0,
    total_rows_scanned: accepted.length + rejected.length,
    official_rows_accepted: accepted.length,
    non_official_rows_rejected: rejected.length,
    source_files: sourceSummaries,
    rejected_records_sample: rejected.slice(0, 10),
    overall_status: overallStatus,
    status_counts: statusCounts,
    methodology: { ...IQ_CONSTANTS, confirmation_gate: "temp0_confirmed==true OR consecutive_windows>=2" },
    models: modelsOut,
    byok_firewall_self_test: runByokFirewallSelfTest(),
  };
}

// ---------- Mode 2: Monthly OOD-5 Blind Rotation ----------

function loadCore6AndProtectedSets(opts) {
  const core6Ids = new Set(DEFAULT_CORE6_EXCLUSIONS.map((s) => s.toLowerCase()));
  const tierSIds = new Set(DEFAULT_TIER_S_PROTECTED.map((s) => s.toLowerCase()));

  const core6Manifest = readJsonIfExists(path.join(__dirname, "core6_manifest.json"));
  const manifestGames = Array.isArray(core6Manifest) ? core6Manifest : core6Manifest?.games || core6Manifest?.core6_games || [];
  for (const g of manifestGames) {
    const gid = typeof g === "string" ? g : g?.game_id || g?.id;
    if (gid) core6Ids.add(String(gid).toLowerCase());
    for (const a of g?.aliases || []) core6Ids.add(String(a).toLowerCase());
  }
  return { core6Ids, tierSIds };
}

function loadUnifiedCatalogs(opts, core6Ids, tierSIds) {
  const h5Index = readJsonIfExists(path.join(opts.repoRoot, "h5-games", "INDEX.json"));
  const vaultCat = readJsonIfExists(opts.vaultCatalog);
  const botIndex = readJsonIfExists(path.join(opts.repoRoot, "botstudio-games", "INDEX.json"));

  const items = [];
  for (const g of h5Index?.games || []) {
    const idLow = String(g.id || "").toLowerCase();
    if (!idLow || g.quarantined === true || idLow === "h5-17" || String(g.tier || "").toLowerCase() === "tier_d") {
      continue;
    }
    const protection = core6Ids.has(idLow)
      ? "core6_protected"
      : tierSIds.has(idLow)
      ? "tier_s_protected"
      : "tier_b_reserve";
    items.push({
      internal_id: String(g.id),
      catalog_key: `h5:${g.id}`,
      source_pool: "tier_b_h5_catalog",
      source_ref: "h5-games/INDEX.json",
      genre: String(g.genre || "arcade"),
      genre_zh: String(g.genre_zh || "综合街机"),
      engine: String(g.engine || "construct2"),
      control_profile: String(g.control_profile || "pointer"),
      orientation: String(g.canvas?.orientation || "landscape"),
      score_mode: "deterministic_js",
      layouts_count: Array.isArray(g.layouts) ? g.layouts.length : 0,
      global_vars_count: Array.isArray(g.global_vars_declared) ? g.global_vars_declared.length : 0,
      brand_tokens: [g.zh_title, g.en_title].filter((x) => typeof x === "string" && x.trim()),
      tier: protection === "tier_s_protected" ? "tier_s" : protection === "core6_protected" ? "core6" : "tier_b",
      protection,
      s_tier_promo_flag: protection === "tier_s_protected",
    });
  }

  for (const g of vaultCat?.games || []) {
    const idLow = String(g.id || "").toLowerCase();
    if (!idLow || g.quarantined === true || idLow === "h5-17" || String(g.tier || "").toLowerCase() === "tier_d") {
      continue;
    }
    const protection = core6Ids.has(idLow)
      ? "core6_protected"
      : tierSIds.has(idLow)
      ? "tier_s_protected"
      : "tier_b_reserve";
    items.push({
      internal_id: String(g.id),
      catalog_key: `vault:${g.id}`,
      source_pool: "tier_b_vault_catalog",
      source_ref: "vault_catalog.json",
      genre: String(g.genre || "arcade"),
      genre_zh: String(g.genre || "综合街机"),
      engine: String(g.engine || "canvas2d"),
      control_profile: String(g.controls || "pointer"),
      orientation: String(g.orientation || "landscape"),
      score_mode: "deterministic_dom",
      layouts_count: 1,
      global_vars_count: 0,
      brand_tokens: [g.title, g.en_title, g.subtitle].filter((x) => typeof x === "string" && x.trim()),
      tier: protection === "tier_s_protected" ? "tier_s" : protection === "core6_protected" ? "core6" : "tier_b",
      protection,
      s_tier_promo_flag: protection === "tier_s_protected",
    });
  }

  for (const g of botIndex?.games || []) {
    const idLow = String(g.id || "").toLowerCase();
    const protection = core6Ids.has(idLow)
      ? "core6_protected"
      : tierSIds.has(idLow)
      ? "tier_s_protected"
      : "tier_b_reserve";
    items.push({
      internal_id: String(g.id),
      catalog_key: `botstudio:${g.id}`,
      source_pool: "tier_b_botstudio_catalog",
      source_ref: "botstudio-games/INDEX.json",
      genre: g.seats && g.seats.max > 1 ? "multiplayer_board" : "arcade",
      genre_zh: g.seats && g.seats.max > 1 ? "桌面博弈" : "确定性街机",
      engine: "node_authoritative",
      control_profile: "json_action",
      orientation: "headless",
      score_mode: "node_authoritative",
      layouts_count: 0,
      global_vars_count: 0,
      brand_tokens: [g.name, g.nameEn].filter((x) => typeof x === "string" && x.trim()),
      tier: protection === "tier_s_protected" ? "tier_s" : protection === "core6_protected" ? "core6" : "tier_b",
      protection,
      s_tier_promo_flag: protection === "tier_s_protected",
    });
  }

  return items;
}

function selectOod5ForMonth(reservePool, monthStr, excludedCommitKeys = new Set(), count = 5) {
  const monthSeed = sha256Hex(`motionarena.ood5.v3|${monthStr}|blind_rotation`);
  const candidates = reservePool
    .filter((item) => !excludedCommitKeys.has(item.catalog_key))
    .map((item) => ({
      item,
      rankHash: sha256Hex(`${monthSeed}|${item.catalog_key}`),
    }))
    .sort((a, b) => a.rankHash.localeCompare(b.rankHash));

  const selected = [];
  const usedGenres = new Set();
  // Pass 1: maximize genre diversity
  for (const c of candidates) {
    if (selected.length >= count) break;
    const gKey = c.item.genre.toLowerCase();
    if (!usedGenres.has(gKey)) {
      selected.push(c.item);
      usedGenres.add(gKey);
    }
  }
  // Pass 2: fill remaining slots deterministically if fewer than 5 unique genres
  for (const c of candidates) {
    if (selected.length >= count) break;
    if (!selected.includes(c.item)) selected.push(c.item);
  }
  return { monthSeed, selected };
}

function runMonthlyOodRotation(opts, allItems, core6Ids) {
  const reservePool = allItems.filter((item) => item.protection === "tier_b_reserve");
  const prevMonth = shiftMonth(opts.month, -1);

  // Derive prior month's deterministic selection so consecutive months always rotate away
  const { monthSeed: prevSeed, selected: prevSelected } = selectOod5ForMonth(reservePool, prevMonth, new Set(), 5);
  const excludedKeys = new Set(prevSelected.map((item) => item.catalog_key));

  // If an explicit previous pool file has stored commitment hashes from a prior month, honor them too
  const prevPoolPath = opts.prevPoolPath || path.join(opts.outDir, "ood5_pool.json");
  const existingPool = readJsonIfExists(prevPoolPath);
  const existingCommitments = new Set();
  if (existingPool && existingPool.rotation_month && existingPool.rotation_month !== opts.month) {
    for (const slot of existingPool.games || []) {
      if (slot.source_id_commitment) existingCommitments.add(String(slot.source_id_commitment));
    }
  }
  for (const item of reservePool) {
    const prevCommit = `sha256:${sha256Hex(`${existingPool?.month_seed || ""}:${item.catalog_key}`)}`;
    if (existingCommitments.has(prevCommit)) excludedKeys.add(item.catalog_key);
  }

  const { monthSeed, selected } = selectOod5ForMonth(reservePool, opts.month, excludedKeys, 5);

  // Build desensitized blind slots (ZERO brand names or original titles!)
  const leakedTitleTokens = [];
  const activeCommitments = new Set();
  const activeKeys = new Set();

  const slots = selected.map((item, idx) => {
    const slotNum = idx + 1;
    const slotId = `ood_slot_${slotNum}`;
    const blindAlias = `ood_${sha256Hex(`alias|${monthSeed}|${slotId}|${item.catalog_key}`).slice(0, 12)}`;
    const sourceCommitment = `sha256:${sha256Hex(`${monthSeed}:${item.catalog_key}`)}`;
    activeCommitments.add(sourceCommitment);
    activeKeys.add(item.catalog_key);

    // Strip all original title/brand tokens
    const genreLabelZh = item.genre_zh || "综合挑战";
    const genreLabelEn = item.genre || "challenge";
    const desensitizedZh = `盲测槽位 #0${slotNum} · ${genreLabelZh}`;
    const desensitizedEn = `Blind Task 0${slotNum} (${genreLabelEn})`;

    return {
      slot_id: slotId,
      game_id: slotId,
      blind_alias: blindAlias,
      desensitized_title_zh: desensitizedZh,
      desensitized_title_en: desensitizedEn,
      category: genreLabelEn,
      category_zh: genreLabelZh,
      source_pool: item.source_pool,
      source_ref: item.source_ref,
      source_id_commitment: sourceCommitment,
      engine_family: item.engine,
      control_profile: item.control_profile,
      orientation: item.orientation,
      score_mode: item.score_mode,
      ocr_used: false,
      dom_redaction: {
        applied: true,
        strip_html_title: true,
        strip_meta_tags: ["description", "og:title", "keywords"],
        strip_game_vars: ["GAME_NAME", "DESCRIPTION", "REDIRECT_URL", "IMAGE"],
        strip_brand_tokens_count: item.brand_tokens.length,
        replace_heading_with: desensitizedEn,
        opaque_dom_root_id: `ma-${blindAlias}`,
        layouts_abstracted: item.layouts_count,
        global_vars_abstracted: item.global_vars_count,
      },
      isolated_from_core6: true,
      affects_core6_ratings: false,
      obs_tier: "ood_blind_monthly",
      rule_semver: "3.0.0",
    };
  });

  // Programmatic anti-leakage self-audit (verify ZERO original titles or Core-6 overlap)
  const serializedSlots = JSON.stringify(slots);
  for (const item of selected) {
    for (const tok of item.brand_tokens) {
      if (tok && tok.length >= 3 && serializedSlots.toLowerCase().includes(tok.toLowerCase())) {
        leakedTitleTokens.push(sha256Hex(tok).slice(0, 8));
      }
    }
  }
  const core6Overlap = selected.filter((item) => core6Ids.has(item.internal_id.toLowerCase())).length;
  const priorOverlap = selected.filter((item) => prevSelected.some((p) => p.catalog_key === item.catalog_key)).length;

  const pool = {
    schema: "motionarena.ood5_pool.v3",
    generated_at: new Date().toISOString(),
    rotation_month: opts.month,
    prior_rotation_month: prevMonth,
    month_seed: monthSeed,
    prior_month_seed: prevSeed,
    rotation_policy: "sha256_month_seed_genre_diverse_no_repeat_prior_month",
    isolated_from_core6: true,
    core6_ratings_mutated: false,
    desensitization_policy: {
      title_stripped: true,
      dom_labels_stripped: true,
      opaque_slot_ids: true,
      ocr_forbidden: true,
      leaked_brand_token_hashes: leakedTitleTokens,
      desensitization_verified: leakedTitleTokens.length === 0,
    },
    pool_stats: {
      total_catalog_games: allItems.length,
      tier_b_reserve_eligible: reservePool.length,
      core6_protected_excluded: allItems.filter((x) => x.protection === "core6_protected").length,
      tier_s_protected_excluded: allItems.filter((x) => x.protection === "tier_s_protected").length,
      active_ood5_selected: slots.length,
      unique_genres_selected: new Set(slots.map((s) => s.category)).size,
      core6_overlap_count: core6Overlap,
      prior_month_overlap_count: priorOverlap,
    },
    games: slots,
    active_slots: slots,
    core6_overlap_check: {
      checked_slots: slots.length,
      overlap_count: core6Overlap,
      passed: core6Overlap === 0,
    },
    prior_month_rotation_check: {
      prior_month: prevMonth,
      overlap_count: priorOverlap,
      passed: priorOverlap === 0,
    },
    dry_run: opts.dryRun,
  };

  return { pool, activeKeys, activeCommitments };
}

// ---------- Mode 3: 30-Day Low-Engagement Tier-B Hygiene ----------

function loadEngagementTelemetry(opts) {
  const defaultCandidates = [
    path.join(opts.outDir, "engagement_30d.json"),
    path.join(opts.outDir, "engagement_30d.jsonl"),
    path.join(opts.repoRoot, "data", "engagement_30d.json"),
  ];
  const target = opts.telemetryPath || defaultCandidates.find((p) => fs.existsSync(p));
  if (!target || !fs.existsSync(target)) {
    return { source: "pending_telemetry", records: new Map(), file: null };
  }
  const map = new Map();
  if (target.endsWith(".jsonl")) {
    for (const row of readJsonlIfExists(target)) {
      if (row && !row._parse_error && (row.game_id || row.catalog_key)) {
        const key = String(row.catalog_key || row.game_id);
        map.set(key, {
          plays_30d: Number(row.plays_30d) || 0,
          s_tier_promo_flags: Number(row.s_tier_promo_flags) || 0,
        });
      }
    }
  } else {
    const parsed = readJsonIfExists(target);
    const list = Array.isArray(parsed) ? parsed : parsed?.games || parsed?.entries || [];
    for (const row of list) {
      if (row && (row.game_id || row.catalog_key)) {
        const key = String(row.catalog_key || row.game_id);
        map.set(key, {
          plays_30d: Number(row.plays_30d) || 0,
          s_tier_promo_flags: Number(row.s_tier_promo_flags) || 0,
        });
      }
    }
  }
  return { source: "live_telemetry_30d", records: map, file: toRelativeDisplayPath(target, opts.repoRoot) };
}

function classifyHygieneEntry({ protection, engagementSource, plays30d, sTierPromoFlags, threshold }) {
  if (protection === "core6_protected") return "protected_core6";
  if (protection === "tier_s_protected") return "protected_tier_s";
  if (protection === "active_ood5_protected") return "protected_active_ood5";
  if (sTierPromoFlags > 0) return "protected_s_tier_promo";
  if (engagementSource !== "live_telemetry_30d" || plays30d === null || plays30d === undefined) {
    return "pending_telemetry";
  }
  return plays30d < threshold ? "archive_candidate" : "keep_active";
}

function runHygieneRuleSelfTest(threshold) {
  const cases = [
    { name: "tier_b_low_plays_no_promo", protection: "tier_b_reserve", src: "live_telemetry_30d", plays: 5, promo: 0, expect: "archive_candidate" },
    { name: "tier_b_low_plays_with_promo", protection: "tier_b_reserve", src: "live_telemetry_30d", plays: 5, promo: 1, expect: "protected_s_tier_promo" },
    { name: "tier_b_healthy_plays", protection: "tier_b_reserve", src: "live_telemetry_30d", plays: threshold + 15, promo: 0, expect: "keep_active" },
    { name: "core6_zero_plays_protected", protection: "core6_protected", src: "live_telemetry_30d", plays: 0, promo: 0, expect: "protected_core6" },
    { name: "tier_s_zero_plays_protected", protection: "tier_s_protected", src: "live_telemetry_30d", plays: 0, promo: 0, expect: "protected_tier_s" },
    { name: "active_ood5_zero_plays_protected", protection: "active_ood5_protected", src: "live_telemetry_30d", plays: 0, promo: 0, expect: "protected_active_ood5" },
    { name: "tier_b_pending_telemetry_safe", protection: "tier_b_reserve", src: "pending_telemetry", plays: null, promo: 0, expect: "pending_telemetry" },
  ];
  const results = cases.map((c) => {
    const got = classifyHygieneEntry({
      protection: c.protection,
      engagementSource: c.src,
      plays30d: c.plays,
      sTierPromoFlags: c.promo,
      threshold,
    });
    return { case: c.name, expected: c.expect, actual: got, passed: got === c.expect };
  });
  return {
    synthetic_unit_test: true,
    isolated_from_real_ledger: true,
    total: results.length,
    passed: results.every((r) => r.passed),
    results,
  };
}

function runHygieneEvaluation(opts, allItems, activeOodKeys) {
  const telemetry = loadEngagementTelemetry(opts);
  const ledger = [];
  const counts = {
    protected_core6: 0,
    protected_tier_s: 0,
    protected_active_ood5: 0,
    protected_s_tier_promo: 0,
    keep_active: 0,
    archive_candidate: 0,
    pending_telemetry: 0,
  };

  let oodMaskIdx = 0;
  for (const item of allItems) {
    const isActiveOod = activeOodKeys.has(item.catalog_key);
    const effectiveProtection = isActiveOod ? "active_ood5_protected" : item.protection;
    const stats =
      telemetry.records.get(item.catalog_key) ||
      telemetry.records.get(item.internal_id) ||
      null;
    const plays30d = telemetry.source === "live_telemetry_30d" && stats ? stats.plays_30d : null;
    const promoFlags = (stats ? stats.s_tier_promo_flags : 0) + (item.s_tier_promo_flag ? 1 : 0);

    const status = classifyHygieneEntry({
      protection: effectiveProtection,
      engagementSource: telemetry.source,
      plays30d,
      sTierPromoFlags: promoFlags,
      threshold: opts.threshold,
    });
    counts[status] = (counts[status] || 0) + 1;

    // Mask active blind OOD-5 identities so hygiene_report never de-anonymizes ood5_pool.json
    const maskedId = isActiveOod ? `ood_slot_active_${++oodMaskIdx}` : item.catalog_key;
    ledger.push({
      entry_id: maskedId,
      source_pool: item.source_pool,
      genre: item.genre,
      tier: item.tier,
      protection: effectiveProtection,
      plays_30d: plays30d,
      s_tier_promo_flags: promoFlags,
      engagement_source: telemetry.source,
      hygiene_status: status,
      archivable: status === "archive_candidate",
      action: status === "archive_candidate" ? "dry_run_flag_archive" : "retain",
    });
  }

  return {
    schema: "motionarena.hygiene_report.v3",
    generated_at: new Date().toISOString(),
    dry_run: true,
    deleted_files_count: 0,
    production_catalogs_mutated: false,
    window_days: 30,
    low_engagement_threshold_plays: opts.threshold,
    engagement_source: telemetry.source,
    telemetry_file: telemetry.file,
    archive_rule: "tier_b_reserve AND engagement_source==live_telemetry_30d AND plays_30d < threshold AND s_tier_promo_flags == 0",
    protection_invariants: {
      core6_never_archived: true,
      tier_s_never_archived: true,
      active_ood5_never_archived: true,
      blind_ood5_ids_masked: true,
    },
    summary: {
      total_catalog_games: allItems.length,
      protected_total:
        counts.protected_core6 +
        counts.protected_tier_s +
        counts.protected_active_ood5 +
        counts.protected_s_tier_promo,
      ...counts,
      archive_candidates_count: counts.archive_candidate,
      note:
        telemetry.source === "pending_telemetry"
          ? "Live 30-day play telemetry logs are not populated yet; all Tier-B reserve games are held safely in pending_telemetry without fabricating counts or flagging deletions."
          : "Evaluated strictly against provided 30-day telemetry logs in dry-run mode.",
    },
    rule_self_test: runHygieneRuleSelfTest(opts.threshold),
    ledger,
  };
}

// ---------- Main Orchestrator ----------

function writeScrubbedJson(filePath, data, forbiddenNicknames) {
  const text = `${JSON.stringify(data, null, 2)}\n`;
  verifyPrivacyAndNicknames(text, forbiddenNicknames, path.basename(filePath));
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, text, "utf8");
  return text.length;
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const suiteJson = readJsonIfExists(path.join(opts.repoRoot, "benchmark", "benchmark_suite.v1.json"));
  const contractJson = readJsonIfExists(path.join(opts.repoRoot, "schemas", "ssot.contract.v1.json"));
  const forbiddenNicknames = loadForbiddenNicknames(suiteJson, contractJson);

  const { core6Ids, tierSIds } = loadCore6AndProtectedSets(opts);
  const allItems = loadUnifiedCatalogs(opts, core6Ids, tierSIds);

  fs.mkdirSync(opts.outDir, { recursive: true });

  const outputsWritten = [];
  let weeklyReport = null;
  let oodResult = null;
  let hygieneReport = null;

  if (opts.mode === "weekly" || opts.mode === "all") {
    weeklyReport = runWeeklyCanary(opts, suiteJson);
  }
  if (opts.mode === "monthly-ood" || opts.mode === "hygiene" || opts.mode === "all") {
    oodResult = runMonthlyOodRotation(opts, allItems, core6Ids);
    if (opts.mode === "monthly-ood" || opts.mode === "all") {
      const p = path.join(opts.outDir, "ood5_pool.json");
      writeScrubbedJson(p, oodResult.pool, forbiddenNicknames);
      outputsWritten.push(path.basename(p));
    }
  }
  if (opts.mode === "hygiene" || opts.mode === "all") {
    const activeKeys = oodResult ? oodResult.activeKeys : new Set();
    hygieneReport = runHygieneEvaluation(opts, allItems, activeKeys);
    const p = path.join(opts.outDir, "hygiene_report.json");
    writeScrubbedJson(p, hygieneReport, forbiddenNicknames);
    outputsWritten.push(path.basename(p));
  }

  const pulseReport = {
    schema: "motionarena.pulse_report.v3",
    generated_at: new Date().toISOString(),
    mode: opts.mode,
    dry_run: opts.dryRun,
    rotation_month: opts.month,
    production_catalogs_mutated: false,
    privacy_audit: {
      fail_closed_gate: true,
      privacy_clean: true,
      forbidden_nicknames_found: 0,
    },
    weekly_iq_canary: weeklyReport,
    monthly_ood5_summary: oodResult
      ? {
          rotation_month: oodResult.pool.rotation_month,
          prior_rotation_month: oodResult.pool.prior_rotation_month,
          month_seed: oodResult.pool.month_seed,
          rotation_policy: oodResult.pool.rotation_policy,
          active_slots: oodResult.pool.games.map((g) => ({
            slot_id: g.slot_id,
            blind_alias: g.blind_alias,
            desensitized_title_zh: g.desensitized_title_zh,
            category: g.category,
            source_pool: g.source_pool,
          })),
          pool_stats: oodResult.pool.pool_stats,
          core6_overlap_count: oodResult.pool.core6_overlap_check.overlap_count,
          prior_month_overlap_count: oodResult.pool.prior_month_rotation_check.overlap_count,
          desensitization_verified: oodResult.pool.desensitization_policy.desensitization_verified,
          core6_ratings_mutated: false,
        }
      : null,
    hygiene_summary: hygieneReport ? hygieneReport.summary : null,
    outputs_written: outputsWritten,
  };

  const pulsePath = path.join(opts.outDir, "pulse_report.json");
  pulseReport.outputs_written = [...outputsWritten, path.basename(pulsePath)];
  writeScrubbedJson(pulsePath, pulseReport, forbiddenNicknames);

  console.log(
    JSON.stringify(
      {
        ok: true,
        mode: opts.mode,
        dry_run: opts.dryRun,
        rotation_month: opts.month,
        weekly_status: weeklyReport?.overall_status || null,
        weekly_models: weeklyReport?.models.length || 0,
        weekly_official_rows: weeklyReport?.official_rows_accepted || 0,
        weekly_byok_rejected: weeklyReport?.byok_rejected_count || 0,
        ood5_slots: oodResult?.pool.games.length || 0,
        ood5_core6_overlap: oodResult?.pool.core6_overlap_check.overlap_count ?? null,
        ood5_prior_overlap: oodResult?.pool.prior_month_rotation_check.overlap_count ?? null,
        hygiene_total: hygieneReport?.summary.total_catalog_games || 0,
        hygiene_engagement_source: hygieneReport?.engagement_source || null,
        hygiene_archive_candidates: hygieneReport?.summary.archive_candidates_count ?? null,
        privacy_clean: true,
        outputs: pulseReport.outputs_written,
      },
      null,
      2
    )
  );
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  try {
    main();
  } catch (err) {
    console.error(`[weekly_monthly_pulse] ERROR: ${err?.message || err}`);
    process.exit(1);
  }
}
