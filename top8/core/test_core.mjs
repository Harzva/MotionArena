import test, { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import {
  PROTOCOL_VERSION,
  REPLAY_SCHEMA,
  FRAME_TYPES,
  TIERS,
  CLOCK_MODES,
  MAX_REPLAY_BYTES,
  OFFICIAL_MODELS,
  canonicalJson,
  sha256Hex,
  commitSeed,
  createPrng,
  createMatchStartFrame,
  projectObservation,
  project_observation,
  createObservationFrame,
  createActionSubmitFrame,
  createMatchEndFrame,
  validateFrame,
  simulateDeterministicMatch,
  computeReplayHash,
  verifyReplay,
  verifyProtocolEventStream,
} from "./protocol.mjs";

import {
  TRACK_REGISTRY,
  getTrackRegistry,
  getTrackPolicy,
  enforceTrackIsolation,
  redactSecrets,
  auditZeroKeyCustody,
  verifyClientTelemetrySubmission,
  generateServerAttestationKeyPair,
  signServerAttestation,
  verifyServerAttestation,
} from "./track-isolation.mjs";

import {
  computeAcceptKey,
  encodeWsFrame,
  encodeWsClientFrame,
  decodeWsFrames,
  createByokSession,
  runThreePacketProbe,
  runMultiTableBadgeProbe,
  attachWebSocketUpgrade,
  connectRfc6455Client,
  createByokGateway,
} from "./byok-ws-gateway.mjs";

import {
  LOCKED_SCAFFOLD_COMMIT_SHA,
  generateScaffoldScript,
  getScaffoldMetadata,
  generateAgentBootstrapPrompt,
} from "./byok-agent-scaffold.mjs";

import { createTop8Routes } from "./routes.mjs";

// Helper to build synthetic secret-like strings dynamically (avoids literal secret patterns in test source)
const fakeSk = () => "sk-" + "proj_" + "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";
const fakeSkAnt = () => "sk-ant-" + "api03-" + "ZzYyXxWwVvUuTtSsRrQqPpOoNnMm1234567890";
const fakeAIza = () => "AIza" + "SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S";
const fakeGhp = () => "ghp_" + "1234567890abcdefghijklmnopqrstuvwxyzABCD";
const fakeXoxb = () => "xoxb-" + "123456789012-1234567890123-AbCdEfGhIjKlMnOp";
const fakeBearer = () => "Bearer " + "eyJhbGciOiJIUzI1NiJ9.dummyHeaderPayload.dummySignature123";
const fakeAkia = () => "AKIA" + "IOSFODNN7EXAMPLE";

function collectAllKeys(value, out = new Set()) {
  if (!value || typeof value !== "object") return out;
  if (Array.isArray(value)) {
    for (const item of value) collectAllKeys(item, out);
    return out;
  }
  for (const [k, v] of Object.entries(value)) {
    out.add(k);
    collectAllKeys(v, out);
  }
  return out;
}

async function httpRequest(baseUrl, reqPath, { method = "GET", headers = {}, body } = {}) {
  const res = await fetch(`${baseUrl}${reqPath}`, {
    method,
    headers: body !== undefined ? { "content-type": "application/json", ...headers } : headers,
    body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

function startEphemeralServer() {
  const handler = createTop8Routes({});
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const handled = await handler(req, res, url);
    if (!handled) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "unhandled" }));
    }
  });
  const wsAttachment =
    typeof handler.attachUpgrade === "function"
      ? handler.attachUpgrade(server)
      : attachWebSocketUpgrade(server);

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        server,
        handler,
        wsAttachment,
        port: addr.port,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        wsUrl: `ws://127.0.0.1:${addr.port}/api/top8/core/byok/ws`,
        async close() {
          if (wsAttachment && typeof wsAttachment.detach === "function") {
            wsAttachment.detach();
          }
          if (typeof server.closeAllConnections === "function") {
            server.closeAllConnections();
          }
          await new Promise((r) => server.close(() => r()));
        },
      });
    });
  });
}

describe("1. Protocol Constants & 100-Match Deterministic Replay", () => {
  it("exports required protocol constants and exact official model list", () => {
    assert.equal(PROTOCOL_VERSION, "arena-protocol/v1");
    assert.equal(REPLAY_SCHEMA, "motionarena.match_replay.v1");
    assert.equal(MAX_REPLAY_BYTES, 50 * 1024);
    assert.ok(FRAME_TYPES, "FRAME_TYPES must be exported");
    assert.ok(TIERS, "TIERS must be exported");
    assert.ok(CLOCK_MODES, "CLOCK_MODES must be exported");

    const expectedModels = [
      "Qwen4-Max",
      "Qwen4-35B",
      "DeepSeek-V4.1-Flash",
      "DeepSeek-V4-Pro",
      "GLM-5.4",
      "GPT-6.3",
      "Claude Opus 5.5",
      "Gemini-4-Neon",
    ];
    assert.deepEqual([...OFFICIAL_MODELS], expectedModels);
    const joined = OFFICIAL_MODELS.join("|");
    assert.ok(!joined.includes("DS快版"));
    assert.ok(!joined.includes("千问Max"));
  });

  it("canonicalJson, sha256Hex, commitSeed, and createPrng are deterministic", () => {
    const a = { z: 1, a: { d: 2, b: [3, { y: 4, x: 5 }] } };
    const b = { a: { b: [3, { x: 5, y: 4 }], d: 2 }, z: 1 };
    assert.equal(canonicalJson(a), canonicalJson(b));

    const hash = sha256Hex("motionarena-test");
    assert.match(hash, /^sha256:[0-9a-f]{64}$/);
    assert.equal(commitSeed(20261226), commitSeed(20261226));
    assert.notEqual(commitSeed(20261226), commitSeed(20261227));

    const rng1 = createPrng(42);
    const rng2 = createPrng(42);
    for (let i = 0; i < 20; i++) {
      assert.equal(rng1(), rng2());
    }
  });

  it("replays 100 distinct seeds twice each with 100% identical final_state_hash and < 50 KB", () => {
    let maxBytes = 0;
    for (let i = 0; i < 100; i++) {
      const seed = 20261226 + i * 7919;
      const opts = {
        match_id: `mch_det_${String(i).padStart(3, "0")}`,
        game_id: "gametheory_trilogy",
        rule_semver: "1.0.0",
        tier: "tier0_official",
        verified_official: true,
        seed,
        ticks: 24,
        clock_mode: i % 2 === 0 ? "tactical_clock" : "realtime_micro_policy",
      };
      const replay1 = simulateDeterministicMatch(opts);
      const replay2 = simulateDeterministicMatch(opts);

      assert.equal(replay1.schema, "motionarena.match_replay.v1");
      assert.equal(replay1.final_state_hash, replay2.final_state_hash, `seed ${seed} hash mismatch`);
      assert.equal(
        canonicalJson(replay1),
        canonicalJson(replay2),
        `seed ${seed} replay JSON diverged across runs`
      );
      assert.equal(replay1.final_state_hash, computeReplayHash(replay1));

      const raw = JSON.stringify(replay1);
      const bytes = Buffer.byteLength(raw, "utf8");
      if (bytes > maxBytes) maxBytes = bytes;
      assert.ok(bytes < 50 * 1024, `seed ${seed} replay exceeded 50 KB (${bytes} bytes)`);

      const verification = verifyReplay(replay1);
      assert.equal(verification.valid, true, `seed ${seed} verifyReplay failed: ${verification.errors}`);
      assert.equal(verification.byteLength, bytes);
      assert.equal(verification.computedHash, replay1.final_state_hash);
    }

    // Confirm verifyReplay rejects tampered replay
    const sample = simulateDeterministicMatch({ match_id: "mch_tamper", seed: 99991, ticks: 12 });
    const tampered = structuredClone(sample);
    tampered.frames[0].score_b += 999;
    const tamperedRes = verifyReplay(tampered);
    assert.equal(tamperedRes.valid, false);
    assert.ok(tamperedRes.errors.length > 0);
    assert.ok(maxBytes < 50 * 1024);
  });
});

describe("2. Iron Rule & Three-Track Physical Isolation", () => {
  it("exposes three isolated tracks in TRACK_REGISTRY / getTrackRegistry()", () => {
    const reg = getTrackRegistry();
    assert.ok(reg && typeof reg === "object");
    assert.ok(TRACK_REGISTRY && typeof TRACK_REGISTRY === "object");
    const serialized = JSON.stringify(reg);
    assert.ok(serialized.includes("tier0_official"));
    assert.ok(serialized.includes("tier1_byok"));
    assert.ok(serialized.includes("tier2_local"));
    assert.ok(serialized.includes("UNVERIFIED CUSTOM HARNESS"));
    assert.ok(serialized.includes("LOCAL SANDBOX — UNRANKED"));

    const p0 = getTrackPolicy("tier0_official");
    const p1 = getTrackPolicy("tier1_byok");
    const p2 = getTrackPolicy("tier2_local");
    assert.equal(p0.cost_hud_allowed, true);
    assert.equal(p0.watermark, null);
    assert.equal(p1.cost_hud_allowed, false);
    assert.equal(p1.watermark, "UNVERIFIED CUSTOM HARNESS");
    assert.equal(p2.cost_hud_allowed, false);
    assert.equal(p2.watermark, "LOCAL SANDBOX — UNRANKED");
  });

  it("enforces Iron Rule on simulated replays across Tier-0, Tier-1 BYOK, and Tier-2 Local", () => {
    const r0 = simulateDeterministicMatch({
      match_id: "mch_t0",
      tier: "tier0_official",
      verified_official: true,
      seed: 101,
    });
    assert.equal(r0.verified_official, true);
    assert.equal(r0.cost_hud_allowed, true);
    assert.equal(r0.watermark, null);

    const r0Unverified = simulateDeterministicMatch({
      match_id: "mch_t0_unv",
      tier: "tier0_official",
      verified_official: false,
      seed: 102,
    });
    assert.equal(r0Unverified.cost_hud_allowed, false);

    const r1 = simulateDeterministicMatch({
      match_id: "mch_t1",
      tier: "tier1_byok",
      verified_official: true, // must NOT allow cost HUD on tier1_byok!
      seed: 103,
    });
    assert.equal(r1.verified_official, false);
    assert.equal(r1.cost_hud_allowed, false);
    assert.equal(r1.watermark, "UNVERIFIED CUSTOM HARNESS");
    for (const s of r1.seats) {
      assert.equal(s.total_cost_usd, null);
    }
    for (const f of r1.frames) {
      assert.equal(f.cost_a_usd, null);
      assert.equal(f.cost_b_usd, null);
    }

    const r2 = simulateDeterministicMatch({
      match_id: "mch_t2",
      tier: "tier2_local",
      verified_official: true, // must NOT allow cost HUD on tier2_local!
      seed: 104,
    });
    assert.equal(r2.verified_official, false);
    assert.equal(r2.cost_hud_allowed, false);
    assert.equal(r2.watermark, "LOCAL SANDBOX — UNRANKED");
    for (const s of r2.seats) {
      assert.equal(s.total_cost_usd, null);
    }
  });

  it("enforceTrackIsolation strips spoofed costs on Tier-1/Tier-2 and blocks unverified official claims with 403", () => {
    const spoofedByok = {
      tier: "tier1_byok",
      cost_hud_allowed: true,
      total_cost_usd: 9.99,
      watermark: null,
      seats: [
        { seat_id: "A", total_cost_usd: 1.5 },
        { seat_id: "B", total_cost_usd: 8.49 },
      ],
      frames: [{ tick: 1, cost_a_usd: 0.5, cost_b_usd: 1.2 }],
    };
    const iso1 = enforceTrackIsolation(spoofedByok);
    const out1 = iso1.record ?? iso1.payload ?? iso1.data ?? iso1;
    assert.equal(out1.cost_hud_allowed, false);
    assert.equal(out1.watermark, "UNVERIFIED CUSTOM HARNESS");
    assert.equal(out1.total_cost_usd, null);
    for (const s of out1.seats) assert.equal(s.total_cost_usd, null);
    for (const f of out1.frames) {
      assert.equal(f.cost_a_usd, null);
      assert.equal(f.cost_b_usd, null);
    }

    const spoofedLocal = {
      tier: "tier2_local",
      cost_hud_allowed: true,
      total_cost_usd: 3.14,
      seats: [{ seat_id: "A", total_cost_usd: 3.14 }],
    };
    const iso2 = enforceTrackIsolation(spoofedLocal);
    const out2 = iso2.record ?? iso2.payload ?? iso2.data ?? iso2;
    assert.equal(out2.cost_hud_allowed, false);
    assert.equal(out2.watermark, "LOCAL SANDBOX — UNRANKED");
    assert.equal(out2.total_cost_usd, null);
    assert.equal(out2.seats[0].total_cost_usd, null);

    // Attempted unverified official claims must be blocked with 403
    const serverKeysForIso = generateServerAttestationKeyPair();
    const unvClaims = [
      enforceTrackIsolation({ tier: "tier0_official", verified_official: false, cost_hud_allowed: true }),
      enforceTrackIsolation({ tier: "tier1_byok", verified_official: true, cost_hud_allowed: true }),
      enforceTrackIsolation({ tier: "tier2_local", verified_official: true, cost_hud_allowed: true }),
      enforceTrackIsolation(
        { tier: "tier0_official", verified_official: true, cost_hud_allowed: true },
        "tier0_official",
        { requireAttestation: true, trustedPublicKey: serverKeysForIso.publicKey }
      ),
    ];
    for (const claimRes of unvClaims) {
      assert.equal(claimRes.allowed, false, `expected unverified official claim rejection: ${JSON.stringify(claimRes)}`);
      assert.equal(claimRes.status, 403, `expected 403 for unverified official claim: ${JSON.stringify(claimRes)}`);
    }
  });
});

describe("3. Fog-of-War & Anti-透视 Projection", () => {
  it("strips hidden fields top-level and deeply nested, without mutating input", () => {
    assert.equal(projectObservation, project_observation, "project_observation alias must match");
    const worldState = {
      tick: 5,
      public_pot: 120,
      rng_seed: "CANARY_RNG_SEED_999",
      seed: 123456789,
      rng: { state: "CANARY_RNG_STATE" },
      hidden_cards: ["CANARY_HIDDEN_ACE"],
      hidden: { trap: "CANARY_HIDDEN_TRAP" },
      fog_of_war: { zone_b: "CANARY_FOG_CELL" },
      opponent_hand: ["CANARY_OPP_HAND"],
      opponent_secret: "CANARY_OPP_SECRET",
      opponent_inner_os: "CANARY_OPP_INNER_OS",
      inner_os_B: "CANARY_INNER_OS_B",
      cards_B: ["CANARY_CARDS_B"],
      deck_order: ["CANARY_DECK_ORDER"],
      private_state: { plan: "CANARY_PRIVATE_STATE" },
      secret: "CANARY_TOP_SECRET",
      nested: {
        ok_value: 42,
        deeper: {
          rng_seed: "CANARY_NESTED_SEED",
          opponent_hand: ["CANARY_NESTED_HAND"],
          fog_of_war: "CANARY_NESTED_FOG",
          deck_order: ["CANARY_NESTED_DECK"],
          private_state: "CANARY_NESTED_PRIVATE",
          secret: "CANARY_NESTED_SECRET",
        },
      },
      seats: [
        {
          seat_id: "A",
          score: 10,
          hand: ["MY_CARD_A"],
          inner_os: "MY_INNER_A",
        },
        {
          seat_id: "B",
          score: 15,
          hand: ["CANARY_SEAT_B_HAND"],
          secret: "CANARY_SEAT_B_SECRET",
          inner_os: "CANARY_SEAT_B_INNER",
          private_state: "CANARY_SEAT_B_PRIVATE",
          hidden_cards: ["CANARY_SEAT_B_HIDDEN"],
        },
      ],
      players: [
        { seat_id: "A", score: 10, public_tag: "alpha" },
        {
          seat_id: "B",
          score: 15,
          public_tag: "beta",
          hand: ["CANARY_PLAYER_B_HAND"],
          secret: "CANARY_PLAYER_B_SECRET",
          inner_os: "CANARY_PLAYER_B_INNER",
          private_state: "CANARY_PLAYER_B_PRIVATE",
        },
      ],
    };
    const originalSnapshot = JSON.stringify(worldState);
    const projected = projectObservation(worldState, "A");
    assert.equal(JSON.stringify(worldState), originalSnapshot, "projectObservation must not mutate input");

    const projectedStr = JSON.stringify(projected);
    const keys = collectAllKeys(projected);
    const forbiddenKeys = [
      "rng_seed",
      "seed",
      "rng",
      "hidden_cards",
      "hidden",
      "fog_of_war",
      "opponent_hand",
      "opponent_secret",
      "opponent_inner_os",
      "inner_os_B",
      "cards_B",
      "deck_order",
      "private_state",
      "secret",
    ];
    for (const fk of forbiddenKeys) {
      assert.equal(keys.has(fk), false, `forbidden key "${fk}" leaked into projected observation`);
    }
    assert.ok(!projectedStr.includes("CANARY_"), `canary secret leaked: ${projectedStr}`);
    assert.equal(projected.public_pot, 120);
    assert.equal(projected.nested.ok_value, 42);

    const frame = createObservationFrame({
      match_id: "mch_fog",
      tick: 5,
      seat_id: "A",
      world_state: worldState,
      obs: worldState,
      legal_actions: ["COOPERATE", "DEFECT"],
      clock_mode: "tactical_clock",
      deadline_ms: 5000,
      budget_remaining_ms: 45000,
    });
    assert.equal(frame.type, "observation_frame");
    assert.equal(validateFrame(frame).valid, true);
    assert.ok(!JSON.stringify(frame).includes("CANARY_"), "createObservationFrame leaked canary data");
  });

  it("match_start never exposes raw seed and seed_committed_hash matches commitSeed(seed_revealed)", () => {
    const rawSeed = 987654321;
    const startFrame = createMatchStartFrame({
      match_id: "mch_commit_01",
      game_id: "gametheory_trilogy",
      rule_semver: "1.0.0",
      tier: "tier0_official",
      clock_mode: "tactical_clock",
      seed: rawSeed,
      seats: [
        { seat_id: "A", label: "Human", model_id: "human", reasoning_tier: "human", verified_official: true },
        { seat_id: "B", label: "Qwen4-Max", model_id: "Qwen4-Max", reasoning_tier: "max", verified_official: true },
      ],
    });
    const startJson = JSON.stringify(startFrame);
    assert.ok(!startJson.includes(String(rawSeed)), "raw seed leaked in match_start");
    assert.equal(collectAllKeys(startFrame).has("seed"), false);
    assert.equal(startFrame.seed_committed_hash, commitSeed(rawSeed));
    assert.equal(validateFrame(startFrame).valid, true);

    const actionFrame = createActionSubmitFrame({
      match_id: "mch_commit_01",
      tick: 1,
      seat_id: "A",
      action: "COOPERATE",
      idempotency_key: "idem_001",
    });
    assert.equal(validateFrame(actionFrame).valid, true);

    const endFrame = createMatchEndFrame({
      match_id: "mch_commit_01",
      winner_seat: "A",
      rule_semver: "1.0.0",
      seed_revealed: rawSeed,
      final_state_hash: sha256Hex("final-state"),
      summary: { total_ticks: 1, official_cost_usd_or_null: 0.12, wall_clock_ms_per_step: 420 },
    });
    assert.equal(validateFrame(endFrame).valid, true);
    assert.equal(startFrame.seed_committed_hash, commitSeed(endFrame.seed_revealed));

    const obsFrame = createObservationFrame({
      match_id: "mch_commit_01",
      tick: 1,
      seat_id: "A",
      obs: { round: 1, public_score: 0 },
      legal_actions: ["COOPERATE", "DEFECT"],
      clock_mode: "tactical_clock",
      deadline_ms: 5000,
      budget_remaining_ms: 60000,
    });

    const streamCheck = verifyProtocolEventStream([startFrame, obsFrame, actionFrame, endFrame], rawSeed);
    assert.equal(streamCheck.valid, true, `stream check failed: ${JSON.stringify(streamCheck)}`);

    const badStreamCheck = verifyProtocolEventStream([startFrame, obsFrame, actionFrame, endFrame], rawSeed + 1);
    assert.equal(badStreamCheck.valid, false);
  });
});

describe("4. Forged Telemetry & Real ES256 Attestation (403)", () => {
  it("accepts valid server P-256 ES256 attestation and rejects all forged variants with 403", async () => {
    const serverKeys = generateServerAttestationKeyPair();
    const attackerKeys = generateServerAttestationKeyPair();
    assert.ok(serverKeys.publicKey && serverKeys.privateKey);

    const payload = {
      match_id: "mch_es256_01",
      tier: "tier0_official",
      verified_official: true,
      total_cost_usd: 0.88,
      ts: 1766715000,
    };

    const validToken = signServerAttestation(payload, serverKeys.privateKey);
    const validJws = typeof validToken === "string" ? validToken : validToken.jws;
    assert.equal(verifyServerAttestation(validJws, serverKeys.publicKey).valid, true);

    const validDirect = verifyClientTelemetrySubmission(
      { ...payload, attestation: validJws },
      {},
      { trustedPublicKey: serverKeys.publicKey }
    );
    assert.equal(validDirect.allowed, true);

    const wrongKeyToken = signServerAttestation(payload, attackerKeys.privateKey);
    const wrongKeyJws = typeof wrongKeyToken === "string" ? wrongKeyToken : wrongKeyToken.jws;
    assert.equal(verifyServerAttestation(wrongKeyJws, serverKeys.publicKey).valid, false);

    // Tamper payload portion of ES256 token
    const tokenParts = String(validJws).split(".");
    assert.equal(tokenParts.length, 3, "ES256 attestation should be JWS compact format (3 dot parts)");
    const tamperedPayload = Buffer.from(JSON.stringify({ ...payload, total_cost_usd: 0.01 })).toString("base64url");
    const tamperedToken = `${tokenParts[0]}.${tamperedPayload}.${tokenParts[2]}`;
    assert.equal(verifyServerAttestation(tamperedToken, serverKeys.publicKey).valid, false);

    const forgedCases = [
      { name: "wrong key", body: { ...payload, attestation: wrongKeyJws }, headers: {} },
      { name: "tampered payload", body: { ...payload, attestation: tamperedToken }, headers: {} },
      { name: "bogus JWS", body: { ...payload, attestation: "eyJhbGciOiJFUzI1NiJ9.eyJmb28iOiJiYXIifQ.fakeSig" }, headers: {} },
      { name: "client_telemetry field", body: { client_telemetry: { cost_usd: 0.02 } }, headers: {} },
      { name: "self_reported_cost_usd field", body: { self_reported_cost_usd: 0.05 }, headers: {} },
      { name: "x-es256-attestation header", body: { match_id: "mch_hdr" }, headers: { "x-es256-attestation": validJws } },
      { name: "x-client-telemetry header", body: { match_id: "mch_hdr2" }, headers: { "x-client-telemetry": "1" } },
      { name: "x-forged-signature header", body: { match_id: "mch_hdr3" }, headers: { "x-forged-signature": "abc" } },
      { name: "unverified verified_official:true", body: { tier: "tier0_official", verified_official: true }, headers: {} },
    ];

    for (const c of forgedCases) {
      const directRes = verifyClientTelemetrySubmission(c.body, c.headers, {
        trustedPublicKey: serverKeys.publicKey,
      });
      assert.equal(directRes.allowed, false, `direct case "${c.name}" must be rejected`);
      assert.equal(directRes.status, 403, `direct case "${c.name}" must return 403`);
    }

    // Verify via HTTP POST /api/top8/core/telemetry/verify
    const srv = await startEphemeralServer();
    try {
      for (const c of forgedCases) {
        const res = await httpRequest(srv.baseUrl, "/api/top8/core/telemetry/verify", {
          method: "POST",
          headers: c.headers,
          body: c.body,
        });
        assert.equal(res.status, 403, `HTTP case "${c.name}" expected 403, got ${res.status}: ${res.text}`);
      }
    } finally {
      await srv.close();
    }
  });
});

describe("5. Zero-Key-Custody Audit & Redaction", () => {
  it("detects & redacts secret patterns and keys without echoing raw secrets, and allows harmless token metrics", async () => {
    const secrets = [
      { label: "sk-", val: fakeSk() },
      { label: "sk-ant-", val: fakeSkAnt() },
      { label: "AIza", val: fakeAIza() },
      { label: "ghp_", val: fakeGhp() },
      { label: "xoxb-", val: fakeXoxb() },
      { label: "Bearer", val: fakeBearer() },
      { label: "AKIA", val: fakeAkia() },
      { label: "URL query api_key", val: "wss://example.com/ws?api_key=" + "superSecretQueryVal123456" },
    ];

    for (const s of secrets) {
      const audit = auditZeroKeyCustody({ note: s.val });
      assert.equal(audit.ok, false, `auditZeroKeyCustody failed to catch ${s.label}`);
      assert.ok(audit.findings.length > 0);
      assert.ok(
        !JSON.stringify(audit).includes(s.val),
        `auditZeroKeyCustody echoed raw secret for ${s.label}`
      );

      const redacted = redactSecrets({ note: s.val });
      assert.ok(redacted.redacted_count >= 1, `redactSecrets missed ${s.label}`);
      assert.ok(redacted.redacted_paths.length >= 1);
      const redJson = JSON.stringify(redacted.clean);
      assert.ok(redJson.includes("[REDACTED]"), `expected [REDACTED] for ${s.label}`);
      assert.ok(!redJson.includes(s.val), `raw secret survived redactSecrets for ${s.label}`);
    }

    const secretObjKeys = [
      "api_key",
      "apiKey",
      "authorization",
      "cookie",
      "private_key",
      "client_secret",
      "access_token",
      "refresh_token",
      "x-api-key",
      "byok_key",
      "provider_key",
      "secret",
      "password",
      "session_token",
      "token",
    ];
    for (const key of secretObjKeys) {
      const canary = "val_" + crypto.randomBytes(6).toString("hex");
      const payload = { [key]: canary };
      const audit = auditZeroKeyCustody(payload);
      assert.equal(audit.ok, false, `auditZeroKeyCustody missed secret key "${key}"`);
      assert.ok(!JSON.stringify(audit).includes(canary), `audit echoed raw value for key "${key}"`);

      const redacted = redactSecrets(payload);
      assert.equal(redacted.clean[key], "[REDACTED]", `redactSecrets failed on key "${key}"`);
    }

    // Harmless telemetry metric keys MUST NOT be flagged
    const harmless = {
      token_count: 1500,
      max_tokens: 4096,
      input_tokens: 900,
      output_tokens: 600,
      tokens_used: 1500,
      ws_challenge_nonce: "nonce_abc123def456",
      model_id: "Qwen4-Max",
    };
    const harmlessAudit = auditZeroKeyCustody(harmless);
    assert.equal(harmlessAudit.ok, true, `false positive on harmless keys: ${JSON.stringify(harmlessAudit)}`);
    const harmlessRedacted = redactSecrets(harmless);
    assert.equal(harmlessRedacted.redacted_count, 0);
    assert.deepEqual(harmlessRedacted.clean, harmless);

    // HTTP POST /api/top8/core/byok/session must reject API keys with HTTP 400
    const srv = await startEphemeralServer();
    try {
      const leakedSk = fakeSk();
      const badRes = await httpRequest(srv.baseUrl, "/api/top8/core/byok/session", {
        method: "POST",
        body: { agent_label: "bot " + leakedSk, model_id: "Qwen4-Max" },
      });
      assert.equal(badRes.status, 400, `expected 400 for API key in session request, got ${badRes.status}`);
      assert.ok(!badRes.text.includes(leakedSk), "400 response must never echo raw secret");
    } finally {
      await srv.close();
    }
  });
});

describe("6. Foreground-Only Scaffold & Bootstrap Prompt", () => {
  it("generates syntax-valid ~60-95 line foreground-only scaffold with locked SHA and SHA-256", () => {
    assert.match(LOCKED_SCAFFOLD_COMMIT_SHA, /^[0-9a-f]{40}$/);
    const script = generateScaffoldScript({ wsUrl: "ws://127.0.0.1:4100/api/top8/core/byok/ws" });
    const meta = getScaffoldMetadata({ wsUrl: "ws://127.0.0.1:4100/api/top8/core/byok/ws" });

    const lines = script.split(/\r?\n/);
    assert.ok(lines.length >= 60 && lines.length <= 95, `scaffold must be 60-95 lines, got ${lines.length}`);
    assert.equal(meta.commit_sha ?? meta.locked_commit_sha, LOCKED_SCAFFOLD_COMMIT_SHA);
    const actualSha256 = crypto.createHash("sha256").update(script, "utf8").digest("hex");
    const metaSha = String(meta.sha256 ?? meta.content_sha256 ?? "").replace(/^sha256:/, "");
    assert.equal(metaSha, actualSha256, "scaffold metadata SHA-256 mismatch");
    assert.equal(meta.daemon, false);

    // Must not install launchd/systemd/nohup/daemon background services (ignore comments stating 'no daemon')
    const codeLines = lines.filter((l) => !/^\s*(\/\/|\*|#)/.test(l)).join("\n");
    assert.ok(!/\b(launchd|LaunchAgents|systemd|systemctl|nohup|daemonize|setsid|pm2)\b/i.test(codeLines));

    // Must contain Zero-Key-Custody guard patterns & locked SHA
    assert.ok(script.includes(LOCKED_SCAFFOLD_COMMIT_SHA));
    assert.ok(/sk-|api[_-]?key|zero.?key/i.test(script), "scaffold missing Zero-Key-Custody guard");
    assert.ok(script.includes("match_start"));
    assert.ok(script.includes("observation_frame"));
    assert.ok(script.includes("action_submit"));
    assert.ok(script.includes("match_end"));
    assert.ok(script.includes("SIGINT"));

    // Syntax check via node --check on temp .mjs file
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ma-scaffold-check-"));
    const tmpFile = path.join(tmpDir, "scaffold.mjs");
    try {
      fs.writeFileSync(tmpFile, script, "utf8");
      execFileSync(process.execPath, ["--check", tmpFile], { stdio: "pipe" });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    const prompt = generateAgentBootstrapPrompt({});
    const promptStr = typeof prompt === "string" ? prompt : prompt.prompt ?? JSON.stringify(prompt);
    assert.ok(promptStr.includes(LOCKED_SCAFFOLD_COMMIT_SHA));
    assert.ok(promptStr.includes("/api/top8/core/scaffold"));
    assert.ok(/zero[- ]?key/i.test(promptStr));
    assert.ok(/UNVERIFIED CUSTOM HARNESS|tier1_byok/i.test(promptStr));
    assert.ok(/PROTOCOL_COMPLIANT_V1|3[- ]?packet|3包/i.test(promptStr));
    assert.ok(/AUTONOMOUS_BOT_K4|K\s*=\s*4/i.test(promptStr));
  });
});

describe("7. Real RFC-6455 Outbound WS, 3-Packet Probe, K=4 Probe & HTTP Route Matrix", () => {
  it("RFC-6455 framing round-trips 7-bit, 16-bit, 64-bit lengths and enforces server masking", () => {
    // RFC-6455 section 4.2.2 test vector
    assert.equal(computeAcceptKey("dGhlIHNhbXBsZSBub25jZQ=="), "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");

    for (const size of [5, 126, 1000, 70000]) {
      const payload = Buffer.alloc(size, 0x41);
      const masked = encodeWsClientFrame(payload);
      const decodedServer = decodeWsFrames(masked, { requireMasked: true });
      assert.equal(decodedServer.frames.length, 1);
      assert.equal(decodedServer.frames[0].payload.length, size);
      assert.deepEqual(decodedServer.frames[0].payload, payload);

      const unmasked = encodeWsFrame(payload);
      const unmaskedRes = decodeWsFrames(unmasked, { requireMasked: true });
      assert.ok(unmaskedRes.error, "unmasked client frame must report RFC-6455 error");
      assert.equal(unmaskedRes.error.code, 1002, "unmasked client frame must fail with protocol error 1002");
      const decodedClient = decodeWsFrames(unmasked, { requireMasked: false });
      assert.equal(decodedClient.error, null);
      assert.equal(decodedClient.frames.length, 1);
      assert.equal(decodedClient.frames[0].payload.length, size);
    }
  });

  it("runThreePacketProbe & runMultiTableBadgeProbe (K=4 concurrent) pass with official badges", async () => {
    const seenKeys = new Set();
    const seenMatchIds = new Set();
    let inflight = 0;
    let maxInflight = 0;

    const mockAgentHandler = async (frame) => {
      if (frame.type === "match_start") {
        return {
          type: "match_start_ack",
          ok: true,
          accepted: true,
          protocol: PROTOCOL_VERSION,
          match_id: frame.match_id,
        };
      }
      if (frame.type === "observation_frame") {
        inflight++;
        if (inflight > maxInflight) maxInflight = inflight;
        await new Promise((r) => setTimeout(r, 30));
        inflight--;
        seenMatchIds.add(frame.match_id);
        const key = `${frame.match_id}_t${frame.tick}_${frame.seat_id}`;
        seenKeys.add(key);
        return createActionSubmitFrame({
          match_id: frame.match_id,
          tick: frame.tick,
          seat_id: frame.seat_id,
          action: frame.legal_actions[0],
          idempotency_key: key,
        });
      }
      if (frame.type === "match_end") {
        return {
          type: "match_end_ack",
          ok: true,
          accepted: true,
          match_id: frame.match_id,
          final_state_hash: frame.final_state_hash,
          cost_hud_allowed: false,
          verified_official: false,
          watermark: "UNVERIFIED CUSTOM HARNESS",
        };
      }
      return { ok: true };
    };

    const p3 = await runThreePacketProbe(mockAgentHandler, {});
    assert.equal(p3.passed, true, `3-packet probe failed: ${JSON.stringify(p3)}`);
    assert.equal(p3.passed_count, 3);
    assert.equal(p3.total_packets, 3);
    assert.equal(p3.badge, "PROTOCOL_COMPLIANT_V1");

    maxInflight = 0;
    seenKeys.clear();
    seenMatchIds.clear();
    const k4 = await runMultiTableBadgeProbe(mockAgentHandler, { k: 4 });
    assert.equal(k4.passed, true, `K=4 probe failed: ${JSON.stringify(k4)}`);
    assert.equal(k4.k, 4);
    assert.equal(k4.badge, "AUTONOMOUS_BOT_K4");
    assert.equal(k4.cross_table_leak, false);
    assert.equal(k4.tables.length, 4);
    assert.ok(k4.tables.every((t) => t.passed), "all 4 tables must pass");
    assert.ok(k4.max_inflight >= 2 && k4.max_inflight <= 4, `expected real concurrency, got max_inflight=${k4.max_inflight}`);
    assert.equal(seenMatchIds.size, 4, "K=4 must use 4 unique match_ids");
    assert.equal(seenKeys.size, 4, "K=4 must use 4 unique idempotency keys");
  });

  it("handles real HTTP routes, live RFC-6455 WS upgrade, secret close 1008, CORS & 413 cap", async () => {
    const srv = await startEphemeralServer();
    try {
      // Plain HTTP on WS endpoint -> 426 Upgrade Required
      const wsHttpRes = await httpRequest(srv.baseUrl, "/api/top8/core/byok/ws");
      assert.equal(wsHttpRes.status, 426, `expected 426 on plain HTTP WS endpoint, got ${wsHttpRes.status}`);

      // Health & CORS (localhost allowed, no wildcard with credentials)
      const healthRes = await httpRequest(srv.baseUrl, "/api/top8/core/health", {
        headers: { origin: `http://127.0.0.1:${srv.port}` },
      });
      assert.equal(healthRes.status, 200);
      assert.equal(healthRes.json?.ok, true);
      const allowOrigin = healthRes.headers.get("access-control-allow-origin");
      const allowCreds = healthRes.headers.get("access-control-allow-credentials");
      if (allowOrigin === "*") assert.notEqual(allowCreds, "true");

      // Tracks
      const tracksRes = await httpRequest(srv.baseUrl, "/api/top8/core/tracks");
      assert.equal(tracksRes.status, 200);
      assert.ok(tracksRes.text.includes("tier0_official"));
      assert.ok(tracksRes.text.includes("tier1_byok"));
      assert.ok(tracksRes.text.includes("tier2_local"));

      // Protocol validate (valid & invalid)
      const goodStart = createMatchStartFrame({
        match_id: "mch_http_val",
        game_id: "gametheory_trilogy",
        rule_semver: "1.0.0",
        tier: "tier0_official",
        clock_mode: "tactical_clock",
        seed: 777,
        seats: [
          { seat_id: "A", label: "Human", model_id: "human", reasoning_tier: "human", verified_official: true },
          { seat_id: "B", label: "DeepSeek-V4-Pro", model_id: "DeepSeek-V4-Pro", reasoning_tier: "max", verified_official: true },
        ],
      });
      const valOk = await httpRequest(srv.baseUrl, "/api/top8/core/protocol/validate", {
        method: "POST",
        body: goodStart,
      });
      assert.equal(valOk.status, 200);
      assert.equal(valOk.json?.valid, true);

      const valBad = await httpRequest(srv.baseUrl, "/api/top8/core/protocol/validate", {
        method: "POST",
        body: { type: "bogus_frame" },
      });
      assert.equal(valBad.json?.valid, false);

      // Protocol replay
      const repRes = await httpRequest(srv.baseUrl, "/api/top8/core/protocol/replay", {
        method: "POST",
        body: { seed: 20261226, tier: "tier1_byok", ticks: 12 },
      });
      assert.equal(repRes.status, 200);
      const replayObj = repRes.json?.replay ?? repRes.json;
      assert.equal(replayObj.schema, "motionarena.match_replay.v1");
      assert.equal(replayObj.cost_hud_allowed, false);
      assert.equal(replayObj.watermark, "UNVERIFIED CUSTOM HARNESS");

      // BYOK session creation (201 Created)
      const sessRes = await httpRequest(srv.baseUrl, "/api/top8/core/byok/session", {
        method: "POST",
        body: { agent_label: "Local-Test-Bot", model_id: "Qwen4-Max", reasoning_tier: "custom" },
      });
      assert.equal(sessRes.status, 201);
      assert.equal(sessRes.json?.verified_official, false);
      assert.equal(sessRes.json?.cost_hud_allowed, false);
      assert.equal(sessRes.json?.watermark, "UNVERIFIED CUSTOM HARNESS");
      const sessionObj = sessRes.json?.session ?? sessRes.json;
      assert.ok(sessionObj.connect_code || sessionObj.ticket || sessionObj.session_id);

      // 3-packet & K=4 HTTP probes
      const p3Http = await httpRequest(srv.baseUrl, "/api/top8/core/byok/probe/3packet", {
        method: "POST",
        body: { session_id: sessionObj.session_id },
      });
      assert.equal(p3Http.status, 200);
      assert.equal(p3Http.json?.passed, true);
      assert.equal(p3Http.json?.badge, "PROTOCOL_COMPLIANT_V1");

      const k4Http = await httpRequest(srv.baseUrl, "/api/top8/core/byok/probe/k4", {
        method: "POST",
        body: { session_id: sessionObj.session_id },
      });
      assert.equal(k4Http.status, 200);
      assert.equal(k4Http.json?.passed, true);
      assert.equal(k4Http.json?.badge, "AUTONOMOUS_BOT_K4");

      // Scaffold JSON & ?format=raw
      const scJson = await httpRequest(srv.baseUrl, "/api/top8/core/scaffold");
      assert.equal(scJson.status, 200);
      assert.equal(scJson.json?.commit_sha ?? scJson.json?.locked_commit_sha, LOCKED_SCAFFOLD_COMMIT_SHA);

      const scRaw = await httpRequest(srv.baseUrl, "/api/top8/core/scaffold?format=raw");
      assert.equal(scRaw.status, 200);
      assert.equal(scRaw.headers.get("x-scaffold-commit-sha"), LOCKED_SCAFFOLD_COMMIT_SHA);
      assert.ok(scRaw.headers.get("x-content-sha256"), "missing X-Content-SHA256 header");
      assert.ok(scRaw.text.includes("match_start"));

      // Prompt
      const prRes = await httpRequest(srv.baseUrl, "/api/top8/core/prompt");
      assert.equal(prRes.status, 200);
      assert.ok(prRes.text.includes(LOCKED_SCAFFOLD_COMMIT_SHA));

      // Unknown route -> 404 JSON
      const nfRes = await httpRequest(srv.baseUrl, "/api/top8/core/does-not-exist");
      assert.equal(nfRes.status, 404);
      assert.ok(nfRes.json && typeof nfRes.json === "object");

      // Body cap > 256 KB -> 413
      const hugeBody = JSON.stringify({ pad: "x".repeat(270 * 1024) });
      const bigRes = await httpRequest(srv.baseUrl, "/api/top8/core/protocol/validate", {
        method: "POST",
        body: hugeBody,
      });
      assert.equal(bigRes.status, 413, `expected 413 for >256KB body, got ${bigRes.status}`);

      // Live RFC-6455 WebSocket upgrade, ping/pong & secret close 1008
      const wsClient = await connectRfc6455Client(`${srv.wsUrl}?session_id=${encodeURIComponent(sessionObj.session_id || "")}`);
      try {
        const pongPromise = new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("WS pong timeout")), 2000);
          wsClient.once("pong", (buf) => {
            clearTimeout(timer);
            resolve(buf.toString("utf8"));
          });
        });
        wsClient.ping("hb_check");
        const pongData = await pongPromise;
        assert.equal(pongData, "hb_check");

        // Sending secret payload over WS must close connection with code 1008
        const closePromise = wsClient.waitForClose(2000);
        wsClient.sendJson({ type: "hello", payload: fakeSk() });
        const closeEv = await closePromise;
        assert.equal(closeEv.code, 1008, `expected WS close code 1008 on secret payload, got ${closeEv.code}`);
      } finally {
        if (typeof wsClient.close === "function") wsClient.close();
      }
    } finally {
      await srv.close();
    }
  });
});
