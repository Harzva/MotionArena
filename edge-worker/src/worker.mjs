/**
 * MotionArena Edge Worker — Zero-KV Pure Cloudflare D1 Free Tier Runtime
 *
 * Pure ESM using WebCrypto ONLY (zero npm dependencies, zero Node-only imports)
 * so this module runs identically on Cloudflare Workers and Node 22+ runtimes.
 *
 * Hard Invariants:
 *  - ZERO KV bindings or property accesses on `env`. Only reads:
 *    DB, CHALLENGE_SECRET, HEADLESS_VERIFIABLE_GAMES, SOFT_FUSE_WRITES,
 *    SOFT_FUSE_REQUESTS, ALLOWED_ORIGINS, SUBNET_SALT.
 *  - Strict Tier-0 isolation: community endpoints read/write ONLY
 *    `tier2_community_runs` and `l0_votes`, never Tier-0 official leaderboards.
 *  - Atomic <= 20 L0 votes per subnet_hash per UTC day (D1 SQL + UNIQUE + CHECK).
 *  - 80% Free-Tier Soft Fuse:
 *      d1_writes >= 80000 OR requests >= 75000
 *      -> GET endpoints return 200 with `X-Arena-Quota-Guard: readonly`
 *      -> POST endpoints return 503 with `X-Arena-Quota-Guard: readonly`
 *    NOTE on GET request counting: D1 Free Tier caps writes at 100k/day, so
 *    by default GET requests do NOT trigger a D1 write to increment `requests`
 *    (Cloudflare Workers Analytics tracks total GET volume); POST write actions
 *    increment both `d1_writes` and `requests` in `daily_quota_counters`, and
 *    the soft fuse inspects `requests >= softFuseRequests` on EVERY request.
 *    Set `options.recordReadRequests = true` only in controlled environments.
 *  - Privacy fail-closed: raw IP addresses are never persisted or echoed; only
 *    SHA-256 digests of IPv4 /24 or IPv6 /64 prefixes (and optional ASN) are stored.
 */

export const DAILY_VOTE_LIMIT_PER_SUBNET = 20;
export const CHALLENGE_TTL_MS = 900_000;
export const CHALLENGE_TTL_CLOCK_SKEW_MS = 5_000;
export const CHALLENGE_FUTURE_SKEW_MS = 60_000;
export const DEFAULT_SOFT_FUSE_WRITES = 80_000;
export const DEFAULT_SOFT_FUSE_REQUESTS = 75_000;
export const MAX_SINGLE_SOURCE_WEIGHT = 0.05;
export const DEFAULT_TRIM_FRACTION = 0.10;
export const MAX_ACTION_TAPE_LENGTH = 2_000;
export const MAX_ACTION_TAPE_BYTES = 131_072;
export const MAX_SUBMIT_BODY_BYTES = 262_144;
export const MAX_VOTE_BODY_BYTES = 16_384;
export const MAX_CHALLENGE_BODY_BYTES = 8_192;

// 11 core headless_verifiable games from benchmark/benchmark_suite.v1.json
export const CORE_HEADLESS_VERIFIABLE_GAMES = Object.freeze([
  "magic_tower",
  "h5_2048",
  "tentacle_wars",
  "doudizhu",
  "wsop_holdem",
  "sealed_bid",
  "moonlit_werewolf",
  "xmas_white_elephant",
  "qipashuo_debate",
  "gametheory_trilogy",
  "xmas_blizzard_campfire",
]);

// Full headless_verifiable allowlist: 11 core + 1 active extension (nervous_cat)
export const DEFAULT_HEADLESS_VERIFIABLE_GAMES = Object.freeze([
  ...CORE_HEADLESS_VERIFIABLE_GAMES,
  "nervous_cat",
]);

// 27 official canonical model IDs from benchmark/benchmark_suite.v1.json
export const CANONICAL_MODEL_IDS = Object.freeze([
  "Qwen4-Max",
  "Qwen4-35B",
  "Qwen3.8-Max",
  "Qwen3.8-Flash",
  "Qwen3.7-Plus",
  "DeepSeek-V4.1-Flash",
  "DeepSeek-V4-Pro",
  "DeepSeek-Flash",
  "DeepSeek-V3.2",
  "GLM-5.4",
  "GLM-5.3",
  "GPT-6.3",
  "Claude Opus 5.5",
  "Claude Sonnet 5.5",
  "Claude 4.6 Sonnet",
  "Gemini-4-Neon",
  "Gemini-4-Carbon",
  "Gemini-4-Hydrogen",
  "Kimi-K3.1-Pro",
  "Step-5",
  "Meta-Muse-Ember-1.1",
  "MiMo-v2.6-Flash",
  "Solar-Pro-4",
  "Doubao-Pro",
  "Nemotron-3-Ultra-550B",
  "Nemotron-3.5-Lightning",
  "Gemma-4-31B",
]);

// Union of ssot.contract.v1.json and benchmark_suite.v1.json forbidden nicknames.
// Matched strictly by exact trimmed case-insensitive comparison so canonical
// names such as "Claude Opus 5.5" remain valid while shorthand "Opus 5.5" is rejected.
export const FORBIDDEN_MODEL_NICKNAMES = Object.freeze([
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
]);

const FORBIDDEN_MODEL_NICKNAME_SET = new Set(
  FORBIDDEN_MODEL_NICKNAMES.map((name) => name.trim().toLowerCase())
);

// Privacy redaction rules mirroring ssot.contract.v1.json.
// Word boundary on `sk-` prevents false positives on tokens like `task-1`
// while catching secret keys such as `sk-abc` or `"sk-"`.
export const PRIVACY_FORBIDDEN_PATTERNS = Object.freeze([
  Object.freeze({ id: "local_users_path", regex: /\/Users\// }),
  Object.freeze({ id: "local_volumes_path", regex: /\/Volumes\// }),
  Object.freeze({ id: "handle_harzva", regex: /harzva/i }),
  Object.freeze({ id: "handle_haozehua", regex: /acct-primary/i }),
  Object.freeze({ id: "api_key_sk", regex: /\bsk-/ }),
  Object.freeze({ id: "api_key_aiza", regex: /AIza/ }),
  Object.freeze({ id: "bearer_token", regex: /Bearer / }),
]);

const TIER0_ESCALATION_KEYS = Object.freeze([
  "target_tier",
  "promote_to_tier0",
  "tier0_override",
  "tier0",
  "promote_tier",
  "force_tier0",
]);

const SEMVER_REGEX = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const TEXT_ENCODER = new TextEncoder();

function readAllowedEnv(env) {
  if (!env || typeof env !== "object") {
    return {
      DB: null,
      CHALLENGE_SECRET: "",
      HEADLESS_VERIFIABLE_GAMES: undefined,
      SOFT_FUSE_WRITES: undefined,
      SOFT_FUSE_REQUESTS: undefined,
      ALLOWED_ORIGINS: undefined,
      SUBNET_SALT: undefined,
    };
  }
  return {
    DB: env.DB ?? null,
    CHALLENGE_SECRET: env.CHALLENGE_SECRET ?? "",
    HEADLESS_VERIFIABLE_GAMES: env.HEADLESS_VERIFIABLE_GAMES,
    SOFT_FUSE_WRITES: env.SOFT_FUSE_WRITES,
    SOFT_FUSE_REQUESTS: env.SOFT_FUSE_REQUESTS,
    ALLOWED_ORIGINS: env.ALLOWED_ORIGINS,
    SUBNET_SALT: env.SUBNET_SALT,
  };
}

function parsePositiveInt(value, fallback) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.floor(value);
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return fallback;
}

function parseGameAllowlist(raw, fallbackList) {
  const base = Array.isArray(fallbackList) && fallbackList.length > 0
    ? fallbackList
    : DEFAULT_HEADLESS_VERIFIABLE_GAMES;

  if (raw === undefined || raw === null || raw === "") {
    return new Set(base.map((id) => String(id).trim()).filter(Boolean));
  }
  if (Array.isArray(raw)) {
    const parsed = raw.map((id) => String(id).trim()).filter(Boolean);
    return new Set(parsed.length > 0 ? parsed : base);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) {
      return new Set(base);
    }
    if (trimmed.startsWith("[")) {
      try {
        const arr = JSON.parse(trimmed);
        if (Array.isArray(arr)) {
          const parsed = arr.map((id) => String(id).trim()).filter(Boolean);
          if (parsed.length > 0) return new Set(parsed);
        }
      } catch {
        // Fall through to CSV parsing.
      }
    }
    const parsed = trimmed.split(",").map((id) => id.trim()).filter(Boolean);
    return new Set(parsed.length > 0 ? parsed : base);
  }
  return new Set(base);
}

function resolveCorsOrigin(request, allowedOriginsConfig) {
  const raw = typeof allowedOriginsConfig === "string"
    ? allowedOriginsConfig.trim()
    : "";
  if (!raw || raw === "*") {
    return "*";
  }
  const allowList = raw.split(",").map((s) => s.trim()).filter(Boolean);
  if (allowList.includes("*")) {
    return "*";
  }
  const reqOrigin = request.headers.get("Origin") || "";
  if (reqOrigin && allowList.includes(reqOrigin)) {
    return reqOrigin;
  }
  return allowList[0] || "*";
}

function buildHeaders(request, allowedOrigins, quotaGuardValue, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  headers.set("Access-Control-Allow-Origin", resolveCorsOrigin(request, allowedOrigins));
  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
  headers.set("Access-Control-Expose-Headers", "X-Arena-Quota-Guard");
  headers.set("Access-Control-Max-Age", "86400");
  headers.set("X-Arena-Quota-Guard", quotaGuardValue);
  headers.set("X-Content-Type-Options", "nosniff");
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json; charset=utf-8");
  }
  return headers;
}

function jsonResponse(request, allowedOrigins, quotaGuardValue, status, payload, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildHeaders(request, allowedOrigins, quotaGuardValue, extraHeaders),
  });
}

function bytesToHex(bytes) {
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function hexToBytes(hex) {
  if (typeof hex !== "string" || hex.length === 0 || hex.length % 2 !== 0) {
    return null;
  }
  if (!/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function constantTimeEqual(a, b) {
  const bytesA = a instanceof Uint8Array ? a : TEXT_ENCODER.encode(String(a ?? ""));
  const bytesB = b instanceof Uint8Array ? b : TEXT_ENCODER.encode(String(b ?? ""));
  if (bytesA.length !== bytesB.length) {
    // Still touch memory uniformly to avoid obvious short-circuit timing.
    let mismatch = 1;
    const len = Math.max(bytesA.length, bytesB.length);
    for (let i = 0; i < len; i += 1) {
      mismatch |= (bytesA[i % Math.max(1, bytesA.length)] ?? 0) ^ (bytesB[i % Math.max(1, bytesB.length)] ?? 0);
    }
    return mismatch === 0;
  }
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

async function sha256Hex(input) {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", TEXT_ENCODER.encode(String(input)));
  return bytesToHex(new Uint8Array(digest));
}

function expandIpv6(rawAddress) {
  let addr = rawAddress.toLowerCase();
  const zoneIdx = addr.indexOf("%");
  if (zoneIdx !== -1) addr = addr.slice(0, zoneIdx);

  // Convert IPv4-mapped tail like ::ffff:203.0.113.42
  const lastColon = addr.lastIndexOf(":");
  if (lastColon !== -1 && addr.includes(".")) {
    const ipv4Tail = addr.slice(lastColon + 1);
    const octets = ipv4Tail.split(".").map((part) => Number(part));
    if (octets.length === 4 && octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
      if (addr.slice(0, lastColon).toLowerCase() === "::ffff") {
        return { isIpv4Mapped: true, ipv4: `${octets[0]}.${octets[1]}.${octets[2]}.0/24` };
      }
      const hi = ((octets[0] << 8) | octets[1]).toString(16).padStart(4, "0");
      const lo = ((octets[2] << 8) | octets[3]).toString(16).padStart(4, "0");
      addr = `${addr.slice(0, lastColon)}:${hi}:${lo}`;
    }
  }

  const parts = addr.split("::");
  if (parts.length > 2) return null;
  let hextets = [];
  if (parts.length === 2) {
    const left = parts[0] ? parts[0].split(":").filter(Boolean) : [];
    const right = parts[1] ? parts[1].split(":").filter(Boolean) : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 0) return null;
    hextets = [...left, ...Array(missing).fill("0"), ...right];
  } else {
    hextets = addr.split(":");
  }
  if (hextets.length !== 8) return null;
  const normalized = [];
  for (const h of hextets) {
    if (!/^[0-9a-f]{1,4}$/.test(h)) return null;
    normalized.push(h.padStart(4, "0"));
  }
  return { isIpv4Mapped: false, hextets: normalized };
}

export function extractSubnetPrefix(rawIp) {
  if (typeof rawIp !== "string") return "unknown";
  let ip = rawIp.trim();
  if (!ip) return "unknown";
  if (ip.startsWith("[") && ip.includes("]")) {
    ip = ip.slice(1, ip.indexOf("]"));
  } else if (ip.includes(".") && ip.includes(":") && ip.indexOf(":") === ip.lastIndexOf(":")) {
    // Strip IPv4:port
    ip = ip.slice(0, ip.indexOf(":"));
  }

  const v4Parts = ip.split(".");
  if (v4Parts.length === 4 && !ip.includes(":")) {
    const octets = v4Parts.map((p) => Number(p));
    if (octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
      return `${octets[0]}.${octets[1]}.${octets[2]}.0/24`;
    }
  }

  if (ip.includes(":")) {
    const expanded = expandIpv6(ip);
    if (!expanded) return "unknown";
    if (expanded.isIpv4Mapped) return expanded.ipv4;
    return `${expanded.hextets.slice(0, 4).join(":")}::/64`;
  }

  return "unknown";
}

function getClientIp(request) {
  const cfIp = request.headers.get("CF-Connecting-IP");
  if (cfIp && cfIp.trim()) return cfIp.trim();
  const xff = request.headers.get("X-Forwarded-For");
  if (xff && xff.trim()) {
    const first = xff.split(",")[0].trim();
    if (first) return first;
  }
  const realIp = request.headers.get("X-Real-IP");
  if (realIp && realIp.trim()) return realIp.trim();
  return "unknown";
}

function getClientAsn(request) {
  const raw = request.headers.get("CF-IPASN")
    || request.headers.get("X-Client-ASN")
    || request.headers.get("X-ASN")
    || "";
  const cleaned = String(raw).trim().toUpperCase().replace(/^AS/, "");
  return /^\d+$/.test(cleaned) ? `AS${cleaned}` : "";
}

export async function hashSubnetPrefix(rawIp, salt = "") {
  const prefix = extractSubnetPrefix(rawIp);
  return sha256Hex(`subnet:v1:${salt}:${prefix}`);
}

export async function hashAsn(rawAsn, salt = "") {
  const cleaned = String(rawAsn ?? "").trim().toUpperCase().replace(/^AS/, "");
  if (!/^\d+$/.test(cleaned)) return "";
  return sha256Hex(`asn:v1:${salt}:AS${cleaned}`);
}

function randomUint32() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0];
}

function randomHex(byteLength = 16) {
  const buf = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

export function canonicalChallengePayloadString(challenge) {
  return [
    String(challenge?.version ?? ""),
    String(challenge?.game_id ?? ""),
    String(challenge?.rule_semver ?? ""),
    String(challenge?.seed ?? ""),
    String(challenge?.nonce ?? ""),
    String(challenge?.issued_at ?? ""),
    String(challenge?.expires_at ?? ""),
    String(challenge?.tier ?? ""),
  ].join("|");
}

async function importHmacKey(secret) {
  return globalThis.crypto.subtle.importKey(
    "raw",
    TEXT_ENCODER.encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

export async function signChallengePayload(challenge, secret) {
  const key = await importHmacKey(secret);
  const message = TEXT_ENCODER.encode(canonicalChallengePayloadString(challenge));
  const signature = await globalThis.crypto.subtle.sign("HMAC", key, message);
  return bytesToHex(new Uint8Array(signature));
}

export async function verifyChallengeSignature(challenge, signatureHex, secret) {
  if (!secret || typeof signatureHex !== "string") return false;
  const providedBytes = hexToBytes(signatureHex.trim());
  if (!providedBytes || providedBytes.length !== 32) return false;
  const expectedHex = await signChallengePayload(challenge, secret);
  const expectedBytes = hexToBytes(expectedHex);
  if (!expectedBytes) return false;
  return constantTimeEqual(providedBytes, expectedBytes);
}

export function scanPrivacyViolations(value) {
  const serialized = typeof value === "string" ? value : JSON.stringify(value ?? "");
  const hits = [];
  for (const rule of PRIVACY_FORBIDDEN_PATTERNS) {
    if (rule.regex.test(serialized)) {
      hits.push(rule.id);
    }
  }
  return hits;
}

export function isForbiddenModelNickname(modelId) {
  if (typeof modelId !== "string") return false;
  return FORBIDDEN_MODEL_NICKNAME_SET.has(modelId.trim().toLowerCase());
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasTier0Value(val) {
  if (val === undefined || val === null) return false;
  if (val === 0) return true;
  const normalized = String(val).trim().toLowerCase();
  if (normalized === "tier2_community") return false;
  return normalized === "0"
    || normalized === "tier0"
    || normalized === "tier-0"
    || normalized === "tier_0"
    || normalized === "official"
    || normalized.includes("tier0")
    || normalized.includes("tier-0")
    || normalized.includes("tier_0");
}

export function hasTier0EscalationAttempt(body) {
  if (!isPlainObject(body)) return false;

  const containers = [body];
  if (isPlainObject(body.metadata)) {
    containers.push(body.metadata);
  }
  if (isPlainObject(body.challenge)) {
    containers.push(body.challenge);
  }

  for (const obj of containers) {
    if (obj.tier !== undefined && obj.tier !== "tier2_community") {
      return true;
    }
    if (hasTier0Value(obj.tier)) {
      return true;
    }
    if (obj.official === true || obj.is_official === true) {
      return true;
    }
    for (const key of TIER0_ESCALATION_KEYS) {
      if (Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined && obj[key] !== false && obj[key] !== null) {
        return true;
      }
    }
  }
  return false;
}

function roundTo(num, decimals = 4) {
  if (!Number.isFinite(num)) return null;
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

function computeWeightedMedianFromSorted(entries) {
  if (entries.length === 0) return null;
  let totalWeight = 0;
  for (const e of entries) totalWeight += e.weight;
  if (totalWeight <= 0) return null;

  const half = totalWeight / 2;
  let cum = 0;
  for (let i = 0; i < entries.length; i += 1) {
    const prev = cum;
    cum += entries[i].weight;
    if (cum > half) {
      // Exact boundary at prev === half: average adjacent entries.
      if (Math.abs(prev - half) < 1e-12 && i > 0) {
        return (entries[i - 1].score + entries[i].score) / 2;
      }
      return entries[i].score;
    }
    if (Math.abs(cum - half) < 1e-12 && i + 1 < entries.length) {
      return (entries[i].score + entries[i + 1].score) / 2;
    }
  }
  return entries[entries.length - 1].score;
}

function computeWeightedTrimmedMedian(entries, trimFraction = DEFAULT_TRIM_FRACTION) {
  if (entries.length === 0) return null;
  const sorted = [...entries]
    .filter((e) => Number.isFinite(e.score) && Number.isFinite(e.weight) && e.weight > 0)
    .sort((a, b) => a.score - b.score);
  if (sorted.length === 0) return null;

  const effectiveTrim = sorted.length >= 5
    ? Math.max(0, Math.min(0.45, trimFraction))
    : 0;

  if (effectiveTrim === 0) {
    return computeWeightedMedianFromSorted(sorted);
  }

  let totalWeight = 0;
  for (const e of sorted) totalWeight += e.weight;
  const trimLow = totalWeight * effectiveTrim;
  const trimHigh = totalWeight * (1 - effectiveTrim);

  const trimmed = [];
  let cum = 0;
  for (const e of sorted) {
    const start = cum;
    const end = cum + e.weight;
    cum = end;
    const keptStart = Math.max(start, trimLow);
    const keptEnd = Math.min(end, trimHigh);
    if (keptEnd > keptStart + 1e-12) {
      trimmed.push({ score: e.score, weight: keptEnd - keptStart });
    }
  }
  return trimmed.length > 0
    ? computeWeightedMedianFromSorted(trimmed)
    : computeWeightedMedianFromSorted(sorted);
}

/**
 * Sybil-resistant aggregator:
 *  Step A: Collapse all runs from each source (`asn_hash || subnet_hash`) into a
 *          single source-level trimmed median score so flooding rows from one
 *          subnet or cloud ASN yields only one source entry.
 *  Step B: Bound every source's total voting weight (equal weight 1.0 per source,
 *          giving <= 5% normalized share whenever distinct_sources >= 20, and
 *          flagging any source whose raw row count exceeded the 5% cap).
 *  Step C: Compute weighted trimmed median (10% trim per tail when >= 5 sources)
 *          across sources, while exposing raw_mean_score for transparency.
 */
export function computeTrimmedMedianWithSubnetCap(runs, options = {}) {
  const maxSourceWeight = typeof options.maxSourceWeight === "number" && options.maxSourceWeight > 0
    ? options.maxSourceWeight
    : MAX_SINGLE_SOURCE_WEIGHT;
  const trimFraction = typeof options.trimFraction === "number"
    ? options.trimFraction
    : DEFAULT_TRIM_FRACTION;

  const validRuns = [];
  for (const r of Array.isArray(runs) ? runs : []) {
    const score = Number(r?.score);
    if (!Number.isFinite(score)) continue;
    const latency = Number(r?.latency_ms);
    const asnHash = typeof r?.asn_hash === "string" ? r.asn_hash.trim() : "";
    const subnetHash = typeof r?.subnet_hash === "string" ? r.subnet_hash.trim() : "";
    const sourceKey = asnHash ? `asn:${asnHash}` : `subnet:${subnetHash || "unknown"}`;
    validRuns.push({
      score,
      latency_ms: Number.isFinite(latency) && latency >= 0 ? latency : 0,
      sourceKey,
    });
  }

  const totalRuns = validRuns.length;
  if (totalRuns === 0) {
    return {
      trimmed_median_score: null,
      raw_mean_score: null,
      avg_latency_ms: null,
      runs_count: 0,
      distinct_sources: 0,
      max_single_source_weight_pct: 0,
      configured_source_cap_pct: roundTo(maxSourceWeight * 100, 2),
      sybil_capped_sources: 0,
      weight_cap_mode: "empty",
    };
  }

  let rawSum = 0;
  let latencySum = 0;
  const groups = new Map();
  for (const run of validRuns) {
    rawSum += run.score;
    latencySum += run.latency_ms;
    let list = groups.get(run.sourceKey);
    if (!list) {
      list = [];
      groups.set(run.sourceKey, list);
    }
    list.push({ score: run.score, weight: 1 });
  }

  const rawMeanScore = rawSum / totalRuns;
  const avgLatencyMs = latencySum / totalRuns;

  // Step A & B: Collapse each source to one trimmed median score with weight 1.0.
  const sourceEntries = [];
  let sybilCappedSources = 0;
  for (const groupRows of groups.values()) {
    const rawShare = groupRows.length / totalRuns;
    if (rawShare > maxSourceWeight && groups.size > 1) {
      sybilCappedSources += 1;
    }
    const sourceScore = computeWeightedTrimmedMedian(groupRows, trimFraction);
    if (sourceScore !== null) {
      sourceEntries.push({
        score: sourceScore,
        weight: 1.0,
        raw_count: groupRows.length,
      });
    }
  }

  const distinctSources = sourceEntries.length;
  const maxNormalizedSharePct = distinctSources > 0 ? roundTo((1 / distinctSources) * 100, 4) : 0;
  const capMode = distinctSources >= Math.ceil(1 / maxSourceWeight)
    ? "strict_5pct_normalized"
    : "single_source_dedup_equal_weight";

  // Step C: Weighted trimmed median across deduplicated sources.
  const trimmedMedianScore = computeWeightedTrimmedMedian(sourceEntries, trimFraction);

  return {
    trimmed_median_score: roundTo(trimmedMedianScore, 4),
    raw_mean_score: roundTo(rawMeanScore, 4),
    avg_latency_ms: roundTo(avgLatencyMs, 2),
    runs_count: totalRuns,
    distinct_sources: distinctSources,
    max_single_source_weight_pct: maxNormalizedSharePct,
    configured_source_cap_pct: roundTo(maxSourceWeight * 100, 2),
    sybil_capped_sources: sybilCappedSources,
    weight_cap_mode: capMode,
  };
}

function getUtcDay(nowMs) {
  return new Date(nowMs).toISOString().slice(0, 10);
}

async function readQuotaState(db, utcDay, softFuseWrites, softFuseRequests) {
  let d1Writes = 0;
  let requests = 0;
  if (db) {
    try {
      const row = await db
        .prepare("SELECT d1_writes, requests FROM daily_quota_counters WHERE utc_day = ?")
        .bind(utcDay)
        .first();
      if (row) {
        d1Writes = Number(row.d1_writes) || 0;
        requests = Number(row.requests) || 0;
      }
    } catch {
      // If quota row lookup fails on an unseeded DB, fall back to zero rather than crashing reads.
      d1Writes = 0;
      requests = 0;
    }
  }
  const readonly = d1Writes >= softFuseWrites || requests >= softFuseRequests;
  return {
    utc_day: utcDay,
    d1_writes: d1Writes,
    requests,
    soft_fuse_writes: softFuseWrites,
    soft_fuse_requests: softFuseRequests,
    readonly,
    quota_guard: readonly ? "readonly" : "normal",
  };
}

async function incrementQuotaCounters(db, utcDay, deltaWrites, deltaRequests, updatedAtIso) {
  if (!db) return;
  await db
    .prepare(
      `INSERT INTO daily_quota_counters (utc_day, d1_writes, requests, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(utc_day) DO UPDATE SET
         d1_writes = d1_writes + excluded.d1_writes,
         requests = requests + excluded.requests,
         updated_at = excluded.updated_at`
    )
    .bind(utcDay, deltaWrites, deltaRequests, updatedAtIso)
    .run();
}

async function readJsonBody(request, maxBytes) {
  const rawText = await request.text();
  const byteLen = TEXT_ENCODER.encode(rawText).byteLength;
  if (byteLen > maxBytes) {
    return { error: "payload_too_large", status: 413 };
  }
  if (!rawText.trim()) {
    return { error: "empty_body", status: 400 };
  }
  try {
    const data = JSON.parse(rawText);
    if (!isPlainObject(data)) {
      return { error: "body_must_be_object", status: 400 };
    }
    return { data };
  } catch {
    return { error: "invalid_json", status: 400 };
  }
}

function isUniqueOrCheckError(err) {
  const msg = String(err?.message || err || "");
  return /unique|check|constraint/i.test(msg);
}

function isValidActionTape(actionTape) {
  if (!Array.isArray(actionTape) || actionTape.length === 0) {
    return { ok: false, error: "action_tape_required" };
  }
  if (actionTape.length > MAX_ACTION_TAPE_LENGTH) {
    return { ok: false, error: "action_tape_too_long" };
  }
  for (const item of actionTape) {
    if (isPlainObject(item)) continue;
    if (typeof item === "string" && item.trim().length > 0 && item.length <= 1024) continue;
    if (typeof item === "number" && Number.isFinite(item)) continue;
    return { ok: false, error: "invalid_action_tape_entry" };
  }
  const serialized = JSON.stringify(actionTape);
  if (TEXT_ENCODER.encode(serialized).byteLength > MAX_ACTION_TAPE_BYTES) {
    return { ok: false, error: "action_tape_too_large" };
  }
  return { ok: true, serialized };
}

function buildCommunitySummary(rows) {
  const byModel = new Map();
  const byGameModel = new Map();
  const byGame = new Map();

  for (const row of rows) {
    const modelId = String(row.model_id ?? "");
    const gameId = String(row.game_id ?? "");
    const gmKey = `${gameId}\u0000${modelId}`;

    let mList = byModel.get(modelId);
    if (!mList) {
      mList = [];
      byModel.set(modelId, mList);
    }
    mList.push(row);

    let gList = byGame.get(gameId);
    if (!gList) {
      gList = [];
      byGame.set(gameId, gList);
    }
    gList.push(row);

    let gmList = byGameModel.get(gmKey);
    if (!gmList) {
      gmList = { game_id: gameId, model_id: modelId, rows: [] };
      byGameModel.set(gmKey, gmList);
    }
    gmList.rows.push(row);
  }

  const models = [];
  for (const [modelId, mRows] of byModel.entries()) {
    const agg = computeTrimmedMedianWithSubnetCap(mRows);
    models.push({ model_id: modelId, ...agg });
  }
  models.sort((a, b) => (b.trimmed_median_score ?? -Infinity) - (a.trimmed_median_score ?? -Infinity));

  const byGameModelList = [];
  for (const entry of byGameModel.values()) {
    const agg = computeTrimmedMedianWithSubnetCap(entry.rows);
    byGameModelList.push({
      game_id: entry.game_id,
      model_id: entry.model_id,
      ...agg,
    });
  }
  byGameModelList.sort((a, b) => {
    if (a.game_id !== b.game_id) return a.game_id.localeCompare(b.game_id);
    return (b.trimmed_median_score ?? -Infinity) - (a.trimmed_median_score ?? -Infinity);
  });

  const games = [];
  for (const [gameId, gRows] of byGame.entries()) {
    const agg = computeTrimmedMedianWithSubnetCap(gRows);
    games.push({ game_id: gameId, ...agg });
  }
  games.sort((a, b) => a.game_id.localeCompare(b.game_id));

  return {
    runs_count: rows.length,
    overall: computeTrimmedMedianWithSubnetCap(rows),
    models,
    games,
    by_game_model: byGameModelList,
  };
}

export function createWorkerHandler(options = {}) {
  const getNow = typeof options.now === "function" ? options.now : () => Date.now();
  const recordReadRequests = Boolean(options.recordReadRequests);

  return {
    async fetch(request, env, _ctx) {
      const safeEnv = readAllowedEnv(env);
      const allowedOrigins = options.allowedOrigins ?? safeEnv.ALLOWED_ORIGINS ?? "*";
      const softFuseWrites = parsePositiveInt(
        options.softFuseWrites ?? safeEnv.SOFT_FUSE_WRITES,
        DEFAULT_SOFT_FUSE_WRITES
      );
      const softFuseRequests = parsePositiveInt(
        options.softFuseRequests ?? safeEnv.SOFT_FUSE_REQUESTS,
        DEFAULT_SOFT_FUSE_REQUESTS
      );
      const secret = typeof options.secret === "string" && options.secret
        ? options.secret
        : String(safeEnv.CHALLENGE_SECRET || "");
      const subnetSalt = typeof options.subnetSalt === "string"
        ? options.subnetSalt
        : String(safeEnv.SUBNET_SALT || "");
      const allowedGames = parseGameAllowlist(
        options.headlessVerifiableGames ?? safeEnv.HEADLESS_VERIFIABLE_GAMES,
        DEFAULT_HEADLESS_VERIFIABLE_GAMES
      );
      const db = safeEnv.DB;

      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: buildHeaders(request, allowedOrigins, "normal"),
        });
      }

      const url = new URL(request.url);
      const pathname = url.pathname;
      const nowMs = getNow();
      const utcDay = getUtcDay(nowMs);
      const nowIso = new Date(nowMs).toISOString();

      const quota = await readQuotaState(db, utcDay, softFuseWrites, softFuseRequests);
      const quotaGuard = quota.quota_guard;

      // Read endpoints remain available under soft fuse with X-Arena-Quota-Guard: readonly
      if (request.method === "GET" && pathname === "/api/public/health") {
        if (recordReadRequests && !quota.readonly && db) {
          await incrementQuotaCounters(db, utcDay, 0, 1, nowIso);
        }
        return jsonResponse(
          request,
          allowedOrigins,
          quotaGuard,
          200,
          {
            ok: true,
            service: "motionarena-edge-worker",
            mode: "zero-kv-pure-d1",
            kv_bindings: 0,
            tier0_isolated: true,
            quota_guard: quotaGuard,
            quota: {
              utc_day: quota.utc_day,
              d1_writes: quota.d1_writes,
              requests: quota.requests,
              soft_fuse_writes: quota.soft_fuse_writes,
              soft_fuse_requests: quota.soft_fuse_requests,
              readonly: quota.readonly,
            },
            headless_verifiable_games_count: allowedGames.size,
          },
          { "Cache-Control": "public, max-age=30" }
        );
      }

      if (request.method === "GET" && pathname === "/api/public/community-summary") {
        if (!db) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 503, {
            ok: false,
            error: "database_unconfigured",
            tier: "tier2_community",
            tier0_isolated: true,
          });
        }
        if (recordReadRequests && !quota.readonly) {
          await incrementQuotaCounters(db, utcDay, 0, 1, nowIso);
        }

        const filterGameId = (url.searchParams.get("game_id") || "").trim();
        const filterModelId = (url.searchParams.get("model_id") || "").trim();
        const filterUtcDay = (url.searchParams.get("utc_day") || "").trim();

        const clauses = [];
        const bindings = [];
        if (filterGameId) {
          clauses.push("game_id = ?");
          bindings.push(filterGameId);
        }
        if (filterModelId) {
          clauses.push("model_id = ?");
          bindings.push(filterModelId);
        }
        if (filterUtcDay) {
          clauses.push("utc_day = ?");
          bindings.push(filterUtcDay);
        }

        // Strictly reads ONLY tier2_community_runs (never touches Tier-0 tables).
        const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
        const sql = `SELECT game_id, model_id, score, latency_ms, subnet_hash, asn_hash
                     FROM tier2_community_runs
                     ${whereSql}
                     ORDER BY id ASC`;
        const stmt = db.prepare(sql);
        const queryResult = bindings.length > 0
          ? await stmt.bind(...bindings).all()
          : await stmt.all();
        const rows = Array.isArray(queryResult?.results) ? queryResult.results : [];
        const summary = buildCommunitySummary(rows);

        return jsonResponse(
          request,
          allowedOrigins,
          quotaGuard,
          200,
          {
            ok: true,
            tier: "tier2_community",
            tier0_isolated: true,
            kv_bindings: 0,
            quota_guard: quotaGuard,
            aggregation: "trimmed_median_with_5pct_source_cap",
            source_weight_cap_pct: roundTo(MAX_SINGLE_SOURCE_WEIGHT * 100, 2),
            filters: {
              game_id: filterGameId || null,
              model_id: filterModelId || null,
              utc_day: filterUtcDay || null,
            },
            ...summary,
          },
          { "Cache-Control": "public, max-age=60, s-maxage=60" }
        );
      }

      // Soft fuse blocks ALL write endpoints cleanly with HTTP 503
      const isWriteEndpoint = request.method === "POST" && (
        pathname === "/api/public/votes"
        || pathname === "/v1/challenge"
        || pathname === "/v1/submit"
      );

      if (isWriteEndpoint && quota.readonly) {
        return jsonResponse(request, allowedOrigins, "readonly", 503, {
          ok: false,
          readonly: true,
          quota_guard: "readonly",
          error: "quota_guard_readonly",
          quota: {
            utc_day: quota.utc_day,
            d1_writes: quota.d1_writes,
            requests: quota.requests,
            soft_fuse_writes: quota.soft_fuse_writes,
            soft_fuse_requests: quota.soft_fuse_requests,
            readonly: true,
          },
        });
      }

      if (request.method === "POST" && pathname === "/api/public/votes") {
        if (!db) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 503, {
            ok: false,
            error: "database_unconfigured",
          });
        }
        const parsed = await readJsonBody(request, MAX_VOTE_BODY_BYTES);
        if (parsed.error) {
          return jsonResponse(request, allowedOrigins, quotaGuard, parsed.status, {
            ok: false,
            error: parsed.error,
          });
        }
        const body = parsed.data;
        const matchId = typeof body.match_id === "string" ? body.match_id.trim() : "";
        const choice = typeof body.choice === "string" ? body.choice.trim() : "";
        if (!matchId || matchId.length > 128) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 400, {
            ok: false,
            error: "invalid_match_id",
          });
        }
        if (!choice || choice.length > 128) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 400, {
            ok: false,
            error: "invalid_choice",
          });
        }
        const privacyHits = scanPrivacyViolations({ match_id: matchId, choice });
        if (privacyHits.length > 0) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 400, {
            ok: false,
            error: "privacy_pattern_detected",
            rules: privacyHits,
          });
        }

        const subnetHash = await hashSubnetPrefix(getClientIp(request), subnetSalt);
        let insertResult;
        try {
          // Single atomic SQL enforces <= 20 votes/day/subnet via HAVING + CHECK + UNIQUE.
          insertResult = await db
            .prepare(
              `INSERT INTO l0_votes (utc_day, subnet_hash, vote_seq, match_id, choice, created_at)
               SELECT ?, ?, COALESCE(MAX(vote_seq), 0) + 1, ?, ?, ?
               FROM l0_votes
               WHERE utc_day = ? AND subnet_hash = ?
               HAVING COALESCE(MAX(vote_seq), 0) < 20`
            )
            .bind(utcDay, subnetHash, matchId, choice, nowIso, utcDay, subnetHash)
            .run();
        } catch (err) {
          if (isUniqueOrCheckError(err)) {
            return jsonResponse(request, allowedOrigins, quotaGuard, 429, {
              ok: false,
              error: "daily_vote_limit_exceeded",
              limit: DAILY_VOTE_LIMIT_PER_SUBNET,
              remaining_today: 0,
              points_awarded: 0,
            });
          }
          throw err;
        }

        const changes = Number(insertResult?.meta?.changes ?? 0);
        if (changes <= 0) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 429, {
            ok: false,
            error: "daily_vote_limit_exceeded",
            limit: DAILY_VOTE_LIMIT_PER_SUBNET,
            remaining_today: 0,
            points_awarded: 0,
          });
        }

        let voteSeq = 1;
        const lastRowId = insertResult?.meta?.last_row_id;
        if (lastRowId !== undefined && lastRowId !== null) {
          const seqRow = await db
            .prepare("SELECT vote_seq FROM l0_votes WHERE id = ?")
            .bind(lastRowId)
            .first();
          voteSeq = Number(seqRow?.vote_seq) || 1;
        } else {
          const seqRow = await db
            .prepare("SELECT MAX(vote_seq) AS vote_seq FROM l0_votes WHERE utc_day = ? AND subnet_hash = ?")
            .bind(utcDay, subnetHash)
            .first();
          voteSeq = Number(seqRow?.vote_seq) || 1;
        }

        await incrementQuotaCounters(db, utcDay, 1, 1, nowIso);

        return jsonResponse(request, allowedOrigins, quotaGuard, 201, {
          ok: true,
          utc_day: utcDay,
          match_id: matchId,
          choice,
          vote_seq: voteSeq,
          limit: DAILY_VOTE_LIMIT_PER_SUBNET,
          remaining_today: Math.max(0, DAILY_VOTE_LIMIT_PER_SUBNET - voteSeq),
          points_awarded: 0,
          tier0_isolated: true,
        });
      }

      if (request.method === "POST" && pathname === "/v1/challenge") {
        if (!secret) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 503, {
            ok: false,
            error: "challenge_secret_unconfigured",
          });
        }
        const parsed = await readJsonBody(request, MAX_CHALLENGE_BODY_BYTES);
        if (parsed.error) {
          return jsonResponse(request, allowedOrigins, quotaGuard, parsed.status, {
            ok: false,
            error: parsed.error,
          });
        }
        const body = parsed.data;
        const gameId = typeof body.game_id === "string" ? body.game_id.trim() : "";
        if (!gameId || !allowedGames.has(gameId)) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 403, {
            ok: false,
            error: "game_not_headless_verifiable",
            game_id: gameId || null,
          });
        }
        const ruleSemver = body.rule_semver !== undefined
          ? String(body.rule_semver).trim()
          : "1.0.0";
        if (!SEMVER_REGEX.test(ruleSemver)) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 400, {
            ok: false,
            error: "invalid_rule_semver",
          });
        }

        const challenge = {
          version: "v1",
          game_id: gameId,
          rule_semver: ruleSemver,
          seed: randomUint32(),
          nonce: randomHex(16),
          issued_at: nowMs,
          expires_at: nowMs + CHALLENGE_TTL_MS,
          tier: "tier2_community",
        };
        const signature = await signChallengePayload(challenge, secret);

        return jsonResponse(request, allowedOrigins, quotaGuard, 200, {
          ok: true,
          challenge_id: `ch_${challenge.nonce.slice(0, 12)}`,
          challenge_seed: challenge.seed,
          nonce: challenge.nonce,
          issued_at: challenge.issued_at,
          expires_at: challenge.expires_at,
          challenge,
          signature,
          ttl_ms: CHALLENGE_TTL_MS,
          tier: "tier2_community",
          tier0_isolated: true,
        });
      }

      if (request.method === "POST" && pathname === "/v1/submit") {
        if (!secret) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 503, {
            ok: false,
            error: "challenge_secret_unconfigured",
          });
        }
        if (!db) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 503, {
            ok: false,
            error: "database_unconfigured",
          });
        }
        const parsed = await readJsonBody(request, MAX_SUBMIT_BODY_BYTES);
        if (parsed.error) {
          return jsonResponse(request, allowedOrigins, quotaGuard, parsed.status, {
            ok: false,
            error: parsed.error,
          });
        }
        const body = parsed.data;

        // 1. Block ANY Tier-0 escalation attempt immediately.
        if (hasTier0EscalationAttempt(body)) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 403, {
            ok: false,
            error: "tier0_escalation_forbidden",
            tier0_isolated: true,
          });
        }

        // 2. Privacy patterns fail-closed scan over entire submitted payload.
        const privacyHits = scanPrivacyViolations(body);
        if (privacyHits.length > 0) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 400, {
            ok: false,
            error: "privacy_pattern_detected",
            rules: privacyHits,
          });
        }

        // 3. Reject forbidden shorthand model nicknames.
        const rawModel = typeof body.model_id === "string" && body.model_id.trim()
          ? body.model_id
          : (typeof body.model === "string" ? body.model : "");
        const modelId = rawModel.trim();
        if (!modelId || modelId.length > 128) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 400, {
            ok: false,
            error: "invalid_model_id",
          });
        }
        if (isForbiddenModelNickname(modelId)) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 400, {
            ok: false,
            error: "forbidden_model_nickname",
          });
        }

        // 4. Verify challenge shape and constant-time HMAC-SHA256 signature.
        const challenge = body.challenge;
        const signature = typeof body.signature === "string"
          ? body.signature
          : (typeof challenge?.signature === "string" ? challenge.signature : "");
        if (!isPlainObject(challenge) || !signature) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 403, {
            ok: false,
            error: "invalid_challenge_signature",
          });
        }
        const nonce = typeof challenge.nonce === "string" ? challenge.nonce.trim() : "";
        const challengeGameId = typeof challenge.game_id === "string" ? challenge.game_id.trim() : "";
        const ruleSemver = typeof challenge.rule_semver === "string" ? challenge.rule_semver.trim() : "";
        const issuedAt = Number(challenge.issued_at);
        const expiresAt = Number(challenge.expires_at);

        if (
          challenge.version !== "v1"
          || !nonce
          || nonce.length > 128
          || !challengeGameId
          || !SEMVER_REGEX.test(ruleSemver)
          || !Number.isFinite(issuedAt)
          || !Number.isFinite(expiresAt)
          || challenge.tier !== "tier2_community"
        ) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 403, {
            ok: false,
            error: "invalid_challenge_payload",
          });
        }

        const sigOk = await verifyChallengeSignature(challenge, signature, secret);
        if (!sigOk) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 403, {
            ok: false,
            error: "invalid_challenge_signature",
          });
        }

        // 5. Verify TTL window.
        if (expiresAt <= issuedAt || (expiresAt - issuedAt) > (CHALLENGE_TTL_MS + CHALLENGE_TTL_CLOCK_SKEW_MS)) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 403, {
            ok: false,
            error: "challenge_ttl_invalid",
          });
        }
        if (nowMs > expiresAt) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 403, {
            ok: false,
            error: "challenge_expired",
          });
        }
        if (issuedAt > nowMs + CHALLENGE_FUTURE_SKEW_MS) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 403, {
            ok: false,
            error: "challenge_not_yet_valid",
          });
        }

        // 6. Verify game_id matches signed challenge and is headless_verifiable.
        if (body.game_id !== undefined && String(body.game_id).trim() !== challengeGameId) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 403, {
            ok: false,
            error: "challenge_game_mismatch",
          });
        }
        if (!allowedGames.has(challengeGameId)) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 403, {
            ok: false,
            error: "game_not_headless_verifiable",
          });
        }

        // 7. Validate numeric score, latency, and action_tape integrity.
        const score = Number(body.score);
        if (body.score === undefined || body.score === null || body.score === "" || !Number.isFinite(score) || score < 0 || score > 100) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 400, {
            ok: false,
            error: "invalid_score",
          });
        }
        const latencyMs = body.latency_ms === undefined || body.latency_ms === null
          ? 0
          : Number(body.latency_ms);
        if (!Number.isFinite(latencyMs) || latencyMs < 0 || latencyMs > 600_000) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 400, {
            ok: false,
            error: "invalid_latency_ms",
          });
        }
        const tapeCheck = isValidActionTape(body.action_tape);
        if (!tapeCheck.ok) {
          return jsonResponse(request, allowedOrigins, quotaGuard, 400, {
            ok: false,
            error: tapeCheck.error,
          });
        }

        // 8. Hash subnet prefix (/24 or /64) and optional ASN (never store raw IP).
        const subnetHash = await hashSubnetPrefix(getClientIp(request), subnetSalt);
        const asnHash = await hashAsn(getClientAsn(request), subnetSalt);

        // 9. Insert ONLY into tier2_community_runs; UNIQUE nonce catches replays.
        try {
          await db
            .prepare(
              `INSERT INTO tier2_community_runs (
                 nonce, game_id, rule_semver, model_id, score, latency_ms,
                 action_tape_json, subnet_hash, asn_hash, utc_day, created_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              nonce,
              challengeGameId,
              ruleSemver,
              modelId,
              score,
              latencyMs,
              tapeCheck.serialized,
              subnetHash,
              asnHash,
              utcDay,
              nowIso
            )
            .run();
        } catch (err) {
          if (isUniqueOrCheckError(err)) {
            return jsonResponse(request, allowedOrigins, quotaGuard, 403, {
              ok: false,
              error: "nonce_replayed",
            });
          }
          throw err;
        }

        await incrementQuotaCounters(db, utcDay, 1, 1, nowIso);

        return jsonResponse(request, allowedOrigins, quotaGuard, 201, {
          ok: true,
          tier: "tier2_community",
          tier0_isolated: true,
          nonce,
          game_id: challengeGameId,
          rule_semver: ruleSemver,
          model_id: modelId,
          score,
          utc_day: utcDay,
        });
      }

      return jsonResponse(request, allowedOrigins, quotaGuard, 404, {
        ok: false,
        error: "not_found",
      });
    },
  };
}

const defaultWorker = createWorkerHandler();

export default {
  async fetch(request, env, ctx) {
    return defaultWorker.fetch(request, env, ctx);
  },
};
