/**
 * MotionArena Top-8 — Three-Track Isolation, Zero-Key-Custody & ES256 Attestation
 * Pure Node.js v24 ESM + node:crypto only. Zero external dependencies.
 */
import { createHash, createSign, createVerify, generateKeyPairSync } from "node:crypto";

export const TRACK_REGISTRY = Object.freeze({
  tier0_official: Object.freeze({
    tier: "tier0_official",
    label: "Tier-0 Official Cloud",
    isolation_mode: "server_managed_official",
    verified_official: true,
    cost_hud_allowed: true,
    watermark: null,
    ranked_eligible: true,
    key_custody: "platform_managed_never_client",
    attestation_required: "server_es256",
    accepts_byok_ws: false,
    accepts_client_telemetry: false,
  }),
  tier1_byok: Object.freeze({
    tier: "tier1_byok",
    label: "Tier-1 BYOK Outbound WS",
    isolation_mode: "outbound_ws_isolated",
    verified_official: false,
    cost_hud_allowed: false,
    watermark: "UNVERIFIED CUSTOM HARNESS",
    ranked_eligible: false,
    key_custody: "zero_custody_client_local_only",
    attestation_required: "none_unverified",
    accepts_byok_ws: true,
    accepts_client_telemetry: false,
  }),
  tier2_local: Object.freeze({
    tier: "tier2_local",
    label: "Tier-2 Local Sandbox",
    isolation_mode: "local_sandbox_offline",
    verified_official: false,
    cost_hud_allowed: false,
    watermark: "LOCAL SANDBOX — UNRANKED",
    ranked_eligible: false,
    key_custody: "local_only_no_network_upload",
    attestation_required: "none_sandbox",
    accepts_byok_ws: false,
    accepts_client_telemetry: false,
  }),
});

export const SECRET_PATTERNS = Object.freeze([
  Object.freeze({
    name: "anthropic_sk_ant",
    regex: /\bsk-ant-[A-Za-z0-9_-]{8,}\b/,
    description: "Anthropic API key prefix sk-ant-",
  }),
  Object.freeze({
    name: "openai_sk",
    regex: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{8,}\b/,
    description: "OpenAI-style API key prefix sk-",
  }),
  Object.freeze({
    name: "google_aiza",
    regex: /\bAIza[0-9A-Za-z_-]{10,}\b/,
    description: "Google API key prefix AIza",
  }),
  Object.freeze({
    name: "github_ghp",
    regex: /\bghp_[A-Za-z0-9]{10,}\b/,
    description: "GitHub personal access token prefix ghp_",
  }),
  Object.freeze({
    name: "github_gho",
    regex: /\bgho_[A-Za-z0-9]{10,}\b/,
    description: "GitHub OAuth token prefix gho_",
  }),
  Object.freeze({
    name: "slack_xox",
    regex: /\bxox[a-zA-Z]-[A-Za-z0-9-]{8,}\b/,
    description: "Slack token prefix xox*-",
  }),
  Object.freeze({
    name: "bearer_token",
    regex: /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/i,
    description: "Bearer authorization header/token",
  }),
  Object.freeze({
    name: "aws_akia",
    regex: /\bAKIA[0-9A-Z]{12,20}\b/,
    description: "AWS access key ID prefix AKIA",
  }),
  Object.freeze({
    name: "pem_private_key",
    regex: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/,
    description: "PEM-encoded private key",
  }),
  Object.freeze({
    name: "url_query_secret",
    regex: /([?&](?:api[-_]?key|access[-_]?token|refresh[-_]?token|client[-_]?secret|byok[-_]?key|provider[-_]?key|auth[-_]?token|session[-_]?token|token|secret|key|password)=)(?!\[REDACTED\])([^&\s#]+)/i,
    description: "Secret credential embedded in URL query parameter",
  }),
]);

const ALLOWLISTED_KEYS = new Set([
  "token_count",
  "max_tokens",
  "input_tokens",
  "output_tokens",
  "tokens_used",
  "total_tokens",
  "prompt_tokens",
  "completion_tokens",
  "ws_challenge_nonce",
  "challenge_nonce",
  "idempotency_key",
  "key_custody",
  "key_id",
]);

const EXACT_SECRET_KEYS = new Set([
  "api_key",
  "apikey",
  "authorization",
  "cookie",
  "set-cookie",
  "private_key",
  "privatekey",
  "client_secret",
  "clientsecret",
  "access_token",
  "accesstoken",
  "refresh_token",
  "refreshtoken",
  "x-api-key",
  "x_api_key",
  "byok_key",
  "byokkey",
  "provider_key",
  "providerkey",
  "secret",
  "password",
  "passwd",
  "session_token",
  "sessiontoken",
  "token",
  "auth_token",
  "bearer_token",
  "credential",
  "credentials",
]);

const SECRET_KEY_SUFFIX_RE =
  /(?:^|[-_])(api[-_]?key|private[-_]?key|client[-_]?secret|access[-_]?token|refresh[-_]?token|session[-_]?token|byok[-_]?key|provider[-_]?key|auth[-_]?token|bearer[-_]?token|password|passwd|cookie)$/i;

const FORGED_HEADER_KEYS = new Set([
  "x-client-telemetry",
  "x-es256-attestation",
  "x-forged-signature",
  "x-self-reported-cost",
]);

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const REDACTED_LITERAL = "[REDACTED]";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cloneJson(value) {
  if (value === null || value === undefined || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(cloneJson);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = cloneJson(v);
  }
  return out;
}

function isSecretKeyName(key) {
  const lower = String(key).toLowerCase();
  if (ALLOWLISTED_KEYS.has(lower)) return false;
  if (EXACT_SECRET_KEYS.has(lower)) return true;
  return SECRET_KEY_SUFFIX_RE.test(lower);
}

function isEmptyOrRedacted(value) {
  return value === null || value === undefined || value === "" || value === REDACTED_LITERAL;
}

function canonicalStringify(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return "null";
  const t = typeof value;
  if (t === "boolean" || t === "string") return JSON.stringify(value);
  if (t === "number") {
    if (!Number.isFinite(value)) return "null";
    return Object.is(value, -0) ? "0" : JSON.stringify(value);
  }
  if (t === "bigint") return JSON.stringify(value.toString());
  if (t === "function" || t === "symbol") return "null";
  if (seen.has(value)) throw new TypeError("Circular structure in attestation payload");
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return `[${value.map((v) => canonicalStringify(v, seen)).join(",")}]`;
    }
    const keys = Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const pairs = [];
    for (const k of keys) {
      const v = value[k];
      if (v === undefined || typeof v === "function" || typeof v === "symbol") continue;
      pairs.push(`${JSON.stringify(k)}:${canonicalStringify(v, seen)}`);
    }
    return `{${pairs.join(",")}}`;
  } finally {
    seen.delete(value);
  }
}

function toBase64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, "utf8");
  return buf.toString("base64url");
}

function normalizeHeaders(headers) {
  const out = {};
  if (!headers || typeof headers !== "object") return out;
  for (const [k, v] of Object.entries(headers)) {
    out[String(k).toLowerCase()] = v;
  }
  return out;
}

export function getTrackRegistry() {
  return cloneJson(TRACK_REGISTRY);
}

export function getTrackPolicy(tier) {
  if (typeof tier !== "string" || !Object.prototype.hasOwnProperty.call(TRACK_REGISTRY, tier)) {
    return null;
  }
  return cloneJson(TRACK_REGISTRY[tier]);
}

function nullOutCostFields(obj, stripped) {
  for (const field of [
    "total_cost_usd",
    "cost_a_usd",
    "cost_b_usd",
    "cost_usd",
    "official_cost_usd_or_null",
    "self_reported_cost_usd",
  ]) {
    if (Object.prototype.hasOwnProperty.call(obj, field) && obj[field] !== null) {
      obj[field] = null;
      stripped.push(field);
    }
  }
}

export function enforceTrackIsolation(record, requestedTier, opts = {}) {
  const input = isPlainObject(record) ? cloneJson(record) : {};
  const tier = requestedTier ?? input.tier;
  const policy = getTrackPolicy(tier);
  if (!policy) {
    return {
      allowed: false,
      status: 400,
      code: "UNKNOWN_TIER",
      reason: `Unknown track tier: ${String(tier)}`,
      tier: tier ?? null,
      policy: null,
      record: null,
      violations: ["unknown_tier"],
    };
  }

  const violations = [];
  const strippedFields = [];

  if (input.tier && requestedTier && input.tier !== requestedTier) {
    return {
      allowed: false,
      status: 403,
      code: "TIER_MISMATCH_ESCALATION",
      reason: `Record tier "${input.tier}" does not match requested track "${requestedTier}"`,
      tier,
      policy,
      record: null,
      violations: ["tier_mismatch"],
    };
  }

  if (input.client_telemetry !== undefined) {
    return {
      allowed: false,
      status: 403,
      code: "CLIENT_TELEMETRY_REJECTED",
      reason: "Client telemetry is forbidden on all MotionArena tracks",
      tier,
      policy,
      record: null,
      violations: ["client_telemetry"],
    };
  }

  if (tier === "tier0_official") {
    if (input.verified_official !== true) {
      return {
        allowed: false,
        status: 403,
        code: "UNVERIFIED_OFFICIAL_CLAIM",
        reason: "Tier-0 Official Cloud requires verified_official === true from server execution",
        tier,
        policy,
        record: null,
        violations: ["unverified_official_claim"],
      };
    }
    if (input.self_reported_cost_usd !== undefined) {
      return {
        allowed: false,
        status: 403,
        code: "SELF_REPORTED_COST_REJECTED",
        reason: "Tier-0 Official Cloud rejects self-reported client costs",
        tier,
        policy,
        record: null,
        violations: ["self_reported_cost_usd"],
      };
    }
    if (input.source === "client" || input.from_client === true) {
      return {
        allowed: false,
        status: 403,
        code: "CLIENT_ORIGIN_OFFICIAL_CLAIM_REJECTED",
        reason: "Client-originated records cannot claim Tier-0 Official Cloud status",
        tier,
        policy,
        record: null,
        violations: ["client_origin_official_claim"],
      };
    }
    if (opts.requireAttestation === true) {
      const check = verifyServerAttestation(
        input.attestation ?? input.server_attestation ?? input.es256_attestation ?? input.jws,
        opts.trustedPublicKey
      );
      if (!check.valid) {
        return {
          allowed: false,
          status: 403,
          code: "INVALID_ES256_ATTESTATION",
          reason: check.reason,
          tier,
          policy,
          record: null,
          violations: ["invalid_es256_attestation"],
        };
      }
    }

    input.tier = "tier0_official";
    input.verified_official = true;
    input.cost_hud_allowed = true;
    input.watermark = null;
    input.ranked_eligible = true;
    return {
      allowed: true,
      status: 200,
      code: "TRACK_ISOLATION_VERIFIED",
      tier,
      policy,
      record: input,
      sanitized: input,
      stripped_fields: strippedFields,
      violations,
    };
  }

  // Tier-1 BYOK & Tier-2 Local Sandbox: block official claims, strip attempted cost spoofing.
  if (input.verified_official === true) {
    return {
      allowed: false,
      status: 403,
      code: "UNVERIFIED_OFFICIAL_CLAIM",
      reason: `${policy.label} cannot claim verified_official === true`,
      tier,
      policy,
      record: null,
      violations: ["unverified_official_claim"],
    };
  }

  input.tier = tier;
  input.verified_official = false;
  if (input.cost_hud_allowed === true) {
    strippedFields.push("cost_hud_allowed");
    violations.push("cost_hud_spoof_stripped");
  }
  input.cost_hud_allowed = false;
  if (input.watermark !== policy.watermark) {
    if (input.watermark !== undefined) strippedFields.push("watermark");
    input.watermark = policy.watermark;
  }
  input.ranked_eligible = false;
  input.key_custody = policy.key_custody;

  nullOutCostFields(input, strippedFields);

  if (Array.isArray(input.seats)) {
    input.seats.forEach((seat, idx) => {
      if (!isPlainObject(seat)) return;
      if (seat.verified_official === true) {
        seat.verified_official = false;
        strippedFields.push(`seats[${idx}].verified_official`);
      }
      for (const field of ["total_cost_usd", "cost_usd"]) {
        if (Object.prototype.hasOwnProperty.call(seat, field) && seat[field] !== null) {
          seat[field] = null;
          strippedFields.push(`seats[${idx}].${field}`);
        }
      }
    });
  }

  if (Array.isArray(input.frames)) {
    input.frames.forEach((frame, idx) => {
      if (!isPlainObject(frame)) return;
      for (const field of ["cost_a_usd", "cost_b_usd", "cost_usd"]) {
        if (Object.prototype.hasOwnProperty.call(frame, field) && frame[field] !== null) {
          frame[field] = null;
          strippedFields.push(`frames[${idx}].${field}`);
        }
      }
    });
  }

  if (isPlainObject(input.summary)) {
    for (const field of ["official_cost_usd_or_null", "total_cost_usd", "cost_usd"]) {
      if (Object.prototype.hasOwnProperty.call(input.summary, field) && input.summary[field] !== null) {
        input.summary[field] = null;
        strippedFields.push(`summary.${field}`);
      }
    }
  }

  return {
    allowed: true,
    status: 200,
    code: strippedFields.length > 0 ? "TRACK_ISOLATION_SANITIZED" : "TRACK_ISOLATION_OK",
    tier,
    policy,
    record: input,
    sanitized: input,
    stripped_fields: strippedFields,
    violations,
  };
}

function redactStringValue(str, path, state) {
  let out = str;
  let matched = false;
  for (const pat of SECRET_PATTERNS) {
    const globalRe = new RegExp(pat.regex.source, `${pat.regex.flags.replace("g", "")}g`);
    if (pat.name === "url_query_secret") {
      out = out.replace(globalRe, (full, prefix) => {
        matched = true;
        state.count++;
        state.paths.push(path);
        return `${prefix}${REDACTED_LITERAL}`;
      });
    } else {
      out = out.replace(globalRe, () => {
        matched = true;
        state.count++;
        state.paths.push(path);
        return REDACTED_LITERAL;
      });
    }
  }
  return matched ? out : str;
}

function redactWalk(value, path, state, seen) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value === REDACTED_LITERAL ? value : redactStringValue(value, path || "$", state);
  }
  if (typeof value !== "object") return value;
  if (seen.has(value)) return null;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item, idx) => redactWalk(item, `${path || "$"}[${idx}]`, state, seen));
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const childPath = path ? `${path}.${k}` : k;
      if (isSecretKeyName(k) && !isEmptyOrRedacted(v)) {
        out[k] = REDACTED_LITERAL;
        state.count++;
        state.paths.push(childPath);
      } else {
        out[k] = redactWalk(v, childPath, state, seen);
      }
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

export function redactSecrets(input) {
  const state = { count: 0, paths: [] };
  const clean = redactWalk(input, "", state, new WeakSet());
  return {
    clean,
    redacted_count: state.count,
    redacted_paths: state.paths,
  };
}

function auditWalk(value, path, findings, seen) {
  if (value === null || value === undefined) return;
  if (typeof value === "string") {
    if (value === REDACTED_LITERAL) return;
    for (const pat of SECRET_PATTERNS) {
      if (pat.regex.test(value)) {
        findings.push({
          path: path || "$",
          reason: pat.description,
          pattern: pat.name,
        });
      }
    }
    return;
  }
  if (typeof value !== "object") return;
  if (seen.has(value)) return;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      value.forEach((item, idx) => auditWalk(item, `${path || "$"}[${idx}]`, findings, seen));
      return;
    }
    for (const [k, v] of Object.entries(value)) {
      const childPath = path ? `${path}.${k}` : k;
      if (isSecretKeyName(k) && !isEmptyOrRedacted(v)) {
        findings.push({
          path: childPath,
          reason: `Disallowed secret-bearing key name (${k})`,
          pattern: "secret_key_name",
        });
        continue;
      }
      auditWalk(v, childPath, findings, seen);
    }
  } finally {
    seen.delete(value);
  }
}

export function auditZeroKeyCustody(input) {
  const findings = [];
  auditWalk(input, "", findings, new WeakSet());
  return {
    ok: findings.length === 0,
    findings,
  };
}

export function generateServerAttestationKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" });
  const privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" });
  const keyId = createHash("sha256").update(publicKeyPem, "utf8").digest("hex").slice(0, 16);
  return {
    publicKey: publicKeyPem,
    privateKey: privateKeyPem,
    alg: "ES256",
    curve: "P-256",
    key_id: keyId,
  };
}

export function signServerAttestation(payload, privateKeyPem, opts = {}) {
  if (!isPlainObject(payload)) {
    throw new TypeError("attestation payload must be a plain object");
  }
  if (typeof privateKeyPem !== "string" || !privateKeyPem.includes("PRIVATE KEY")) {
    throw new TypeError("privateKeyPem must be a PEM-encoded P-256 private key");
  }
  const header = { alg: "ES256", typ: "JWS" };
  if (opts.kid && typeof opts.kid === "string") header.kid = opts.kid;

  const headerB64 = toBase64Url(canonicalStringify(header));
  const payloadB64 = toBase64Url(canonicalStringify(payload));
  const signingInput = `${headerB64}.${payloadB64}`;

  const signer = createSign("SHA256");
  signer.update(signingInput, "utf8");
  signer.end();
  const signature = signer.sign({ key: privateKeyPem, dsaEncoding: "ieee-p1363" });
  const sigB64 = signature.toString("base64url");
  const jws = `${signingInput}.${sigB64}`;

  return {
    jws,
    signature: sigB64,
    alg: "ES256",
    header,
    payload: cloneJson(payload),
  };
}

export function verifyServerAttestation(jwsOrAttestation, publicKeyPem) {
  if (typeof publicKeyPem !== "string" || !publicKeyPem.includes("PUBLIC KEY")) {
    return {
      valid: false,
      code: "MISSING_TRUSTED_PUBLIC_KEY",
      reason: "Trusted server ES256 public key is missing or invalid",
    };
  }

  const rawJws =
    typeof jwsOrAttestation === "string"
      ? jwsOrAttestation.trim()
      : isPlainObject(jwsOrAttestation)
        ? String(jwsOrAttestation.jws ?? jwsOrAttestation.token ?? "").trim()
        : "";

  const parts = rawJws.split(".");
  if (parts.length !== 3 || parts.some((p) => !p || !BASE64URL_RE.test(p))) {
    return {
      valid: false,
      code: "MALFORMED_JWS",
      reason: "Attestation must be a valid 3-segment compact ES256 JWS",
    };
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let header;
  let payload;
  let sigBytes;
  try {
    header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    sigBytes = Buffer.from(sigB64, "base64url");
  } catch {
    return {
      valid: false,
      code: "INVALID_JWS_ENCODING",
      reason: "Failed to decode ES256 JWS header or payload",
    };
  }

  if (!isPlainObject(header) || header.alg !== "ES256") {
    return {
      valid: false,
      code: "UNSUPPORTED_JWS_ALG",
      reason: `Rejected non-ES256 attestation algorithm: ${String(header?.alg)}`,
    };
  }

  if (sigBytes.length !== 64) {
    return {
      valid: false,
      code: "INVALID_ES256_SIGNATURE_LENGTH",
      reason: "ES256 signature must be 64 raw bytes (IEEE P1363)",
    };
  }

  try {
    const verifier = createVerify("SHA256");
    verifier.update(`${headerB64}.${payloadB64}`, "utf8");
    verifier.end();
    const ok = verifier.verify({ key: publicKeyPem, dsaEncoding: "ieee-p1363" }, sigBytes);
    if (!ok) {
      return {
        valid: false,
        code: "INVALID_ES256_SIGNATURE",
        reason: "ES256 attestation signature failed verification against trusted server key",
      };
    }
  } catch {
    return {
      valid: false,
      code: "ES256_VERIFY_ERROR",
      reason: "ES256 signature verification failed",
    };
  }

  return {
    valid: true,
    alg: "ES256",
    header,
    payload,
  };
}

function hasForbiddenNestedField(value, keysSet, seen = new WeakSet()) {
  if (!value || typeof value !== "object") return null;
  if (seen.has(value)) return null;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = hasForbiddenNestedField(item, keysSet, seen);
      if (hit) return hit;
    }
    return null;
  }
  for (const [k, v] of Object.entries(value)) {
    if (keysSet.has(k.toLowerCase()) && v !== undefined) return k;
    const nested = hasForbiddenNestedField(v, keysSet, seen);
    if (nested) return nested;
  }
  return null;
}

export function verifyClientTelemetrySubmission(submission, headers = {}, opts = {}) {
  const normHeaders = normalizeHeaders(headers);

  for (const badHeader of FORGED_HEADER_KEYS) {
    if (normHeaders[badHeader] !== undefined && String(normHeaders[badHeader]).trim() !== "") {
      return {
        allowed: false,
        status: 403,
        code: "FORGED_CLIENT_HEADER_REJECTED",
        reason: `Rejected forbidden client telemetry/attestation header: ${badHeader}`,
      };
    }
  }

  if (!isPlainObject(submission)) {
    return {
      allowed: false,
      status: 400,
      code: "INVALID_SUBMISSION",
      reason: "Telemetry submission body must be a plain object",
    };
  }

  const telemetryHit = hasForbiddenNestedField(submission, new Set(["client_telemetry"]));
  if (telemetryHit) {
    return {
      allowed: false,
      status: 403,
      code: "CLIENT_TELEMETRY_REJECTED",
      reason: "Client-submitted telemetry payloads are rejected; only server-measured metrics are accepted",
    };
  }

  const selfCostHit = hasForbiddenNestedField(submission, new Set(["self_reported_cost_usd"]));
  if (selfCostHit) {
    return {
      allowed: false,
      status: 403,
      code: "SELF_REPORTED_COST_REJECTED",
      reason: "Self-reported cost values are rejected to preserve leaderboard honesty",
    };
  }

  const attestation =
    submission.attestation ??
    submission.es256_attestation ??
    submission.server_attestation ??
    submission.jws;

  if (attestation !== undefined && attestation !== null) {
    if (!opts.trustedPublicKey) {
      return {
        allowed: false,
        status: 403,
        code: "UNTRUSTED_ES256_ATTESTATION",
        reason: "Client-supplied ES256 attestation cannot be accepted without a trusted server public key",
      };
    }
    const verified = verifyServerAttestation(attestation, opts.trustedPublicKey);
    if (!verified.valid) {
      return {
        allowed: false,
        status: 403,
        code: verified.code || "INVALID_ES256_ATTESTATION",
        reason: verified.reason,
      };
    }
    const signedPayload = isPlainObject(verified.payload) ? verified.payload : {};
    for (const claim of ["match_id", "tier", "verified_official", "total_cost_usd", "cost_usd", "cost_hud_allowed"]) {
      if (
        submission[claim] !== undefined &&
        signedPayload[claim] !== undefined &&
        submission[claim] !== signedPayload[claim]
      ) {
        return {
          allowed: false,
          status: 403,
          code: "ATTESTATION_CLAIM_MISMATCH",
          reason: `Submitted field "${claim}" does not match signed server attestation`,
        };
      }
    }
    const effectiveTier = signedPayload.tier ?? submission.tier ?? "tier0_official";
    const isVerifiedOfficial = effectiveTier === "tier0_official" && signedPayload.verified_official === true;
    const policy = getTrackPolicy(effectiveTier);
    return {
      allowed: true,
      status: 200,
      code: "ATTESTATION_VERIFIED",
      reason: "Server ES256 attestation verified against trusted public key",
      verified_official: isVerifiedOfficial,
      cost_hud_allowed: isVerifiedOfficial,
      watermark: isVerifiedOfficial ? null : (policy?.watermark ?? "UNVERIFIED CUSTOM HARNESS"),
      attestation: cloneJson(signedPayload),
    };
  }

  if (submission.verified_official === true) {
    return {
      allowed: false,
      status: 403,
      code: "UNVERIFIED_OFFICIAL_CLAIM",
      reason: "verified_official: true requires a valid server-signed ES256 attestation",
    };
  }

  if (submission.cost_hud_allowed === true) {
    return {
      allowed: false,
      status: 403,
      code: "UNVERIFIED_COST_HUD_CLAIM",
      reason: "cost_hud_allowed: true requires a valid server-signed ES256 attestation",
    };
  }

  if (submission.tier === "tier0_official") {
    return {
      allowed: false,
      status: 403,
      code: "SERVER_ATTESTATION_REQUIRED",
      reason: "Tier-0 Official Cloud submissions require server ES256 attestation",
    };
  }

  if (
    (submission.total_cost_usd !== undefined && submission.total_cost_usd !== null) ||
    (submission.cost_usd !== undefined && submission.cost_usd !== null)
  ) {
    return {
      allowed: false,
      status: 403,
      code: "UNVERIFIED_COST_CLAIM",
      reason: "Non-official submissions cannot report cost metrics without server attestation",
    };
  }

  const tier = submission.tier ?? "tier1_byok";
  const policy = getTrackPolicy(tier);
  if (!policy) {
    return {
      allowed: false,
      status: 400,
      code: "UNKNOWN_TIER",
      reason: `Unknown track tier: ${String(tier)}`,
    };
  }

  return {
    allowed: true,
    status: 200,
    code: "ACCEPTED_UNVERIFIED_TRACK",
    reason: `Accepted on ${policy.label} without cost HUD or official verification`,
    verified_official: false,
    cost_hud_allowed: false,
    watermark: policy.watermark,
  };
}
