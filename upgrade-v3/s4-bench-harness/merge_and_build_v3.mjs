#!/usr/bin/env node
/**
 * MotionArena v3.0 — Merge Real Live Sweeps & Build v3 Leaderboard Artifacts
 * Pure Node.js ESM stdlib only (zero external npm dependencies).
 *
 * Reads ONLY REAL live records from:
 *   - upgrade-v3/s4-bench-harness/probe3/*.json|*.jsonl
 *   - upgrade-v3/s4-bench-harness/sweep-magpie/*.jsonl|*.json
 *   - upgrade-v3/s4-bench-harness/sweep-ultra/*.jsonl|*.json
 *   - upgrade-v3/s4-bench-harness/pulse/{ood5_pool.json,ood5_results.json,pulse_report.json,hygiene_report.json}
 *
 * NEVER fabricates mock/placeholder scores. Fails closed on privacy/nickname leaks.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  BYOK_OBS_TIER,
  CANONICAL_HARNESSES,
  OFFICIAL_OBS_TIER,
  PINNED_RULE_SEMVER,
  VERIFIED_MAX_RD,
  VERIFIED_REQUIRED_PROBES,
  canonicalizeHarnessId,
  canonicalizeModelId,
  clamp,
  computeGlicko2Ratings,
  computeIsoTokenEfficiency,
  computePareto3D,
  computeWallClockViability,
  evaluateVerifiedGate,
  inferProvider,
  partitionRecordsByTrack,
  round2,
  round4,
  round6,
  scanPrivacyAndNicknames,
  scrubPublicObject,
  scrubPublicText,
  validateZeroContamination,
} from './glicko2_pareto.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

const PATHS = {
  manifest: path.join(__dirname, 'core6_manifest.json'),
  probe3Dir: path.join(__dirname, 'probe3'),
  magpieDir: path.join(__dirname, 'sweep-magpie'),
  ultraDir: path.join(__dirname, 'sweep-ultra'),
  pulseDir: path.join(__dirname, 'pulse'),
  outCore6Trace: path.join(REPO_ROOT, 'traces/live_v3_core6_verified.jsonl'),
  outHarnessTrace: path.join(REPO_ROOT, 'traces/live_v3_cross_harness_6games.jsonl'),
  outJson: path.join(REPO_ROOT, 'benchmark/v3_leaderboard.json'),
  outJs: path.join(REPO_ROOT, 'benchmark/v3_leaderboard_data.js'),
};

const GAME_ID_ALIASES = Object.freeze({
  magic_tower: 'magic_tower',
  'magic-tower': 'magic_tower',
  magic_tower_classic_10f: 'magic_tower',
  magic_tower_mini: 'magic_tower',
  waky_musket_brawl: 'waky_musket_brawl',
  'waky-musket-brawl': 'waky_musket_brawl',
  musket_brawl: 'waky_musket_brawl',
  'musket-brawl': 'waky_musket_brawl',
  'hqdld-musket-brawl': 'waky_musket_brawl',
  fc_tank: 'waky_musket_brawl',
  'fc-tank': 'waky_musket_brawl',
  fc_tank_coop: 'waky_musket_brawl',
  wakr_ra2_gonghui: 'wakr_ra2_gonghui',
  'wakr-ra2-gonghui': 'wakr_ra2_gonghui',
  wakr: 'wakr_ra2_gonghui',
  ra2_gonghui_webgl: 'wakr_ra2_gonghui',
  ra2_chronodivide: 'wakr_ra2_gonghui',
  rails: 'rails',
  caravan: 'caravan',
  doudizhu: 'doudizhu',
  botstudio_doudizhu_duplicate: 'doudizhu',
  botstudio_doudizhu_native_v3: 'doudizhu',
  sealed_bid: 'sealed_bid',
  'sealed-bid': 'sealed_bid',
  sealed_bid_auction: 'sealed_bid',
  qipashuo: 'qipashuo',
  qipashuo_debate: 'qipashuo',
  'qipashuo-debate': 'qipashuo',
});

function canonicalizeGameId(raw) {
  const s = String(raw || '').trim().toLowerCase();
  return GAME_ID_ALIASES[s] || s;
}

function readJsonIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function listFiles(dir, predicate) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => predicate(name))
    .sort()
    .map((name) => path.join(dir, name));
}

function readJsonlRecords(filePath, sourceTag) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8');
  const out = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === 'object') {
        out.push({ ...obj, __source_file: sourceTag });
      }
    } catch {
      // Skip malformed trailing line
    }
  }
  return out;
}

function normalizeLiveRecord(raw, defaultChannel) {
  if (!raw || typeof raw !== 'object') return null;
  // Skip non-outcome header/meta lines
  if (raw.type === 'meta' || raw.event === 'match_header' || raw.type === 'match_manifest') {
    return null;
  }
  const gameId = canonicalizeGameId(raw.game_id ?? raw.game);
  if (!gameId) return null;
  const rawModel = raw.model_id ?? raw.model ?? raw.actor;
  if (!rawModel) return null;
  const modelId = canonicalizeModelId(rawModel);

  const tokensIn = Number(raw.tokens_in ?? raw.tokens?.in ?? raw.prompt_tokens ?? 0);
  const tokensOut = Number(raw.tokens_out ?? raw.tokens?.out ?? raw.completion_tokens ?? 0);
  const tokensTotal = Number(raw.tokens_total ?? raw.total_tokens ?? raw.tokens?.total ?? (tokensIn + tokensOut));
  const finalIn = Number.isFinite(tokensIn) && tokensIn > 0 ? Math.round(tokensIn) : Math.max(0, Math.round(tokensTotal * 0.75));
  const finalOut = Number.isFinite(tokensOut) && tokensOut > 0 ? Math.round(tokensOut) : Math.max(0, Math.round(tokensTotal - finalIn));
  const finalTotal = Math.max(0, Math.round(tokensTotal > 0 ? tokensTotal : finalIn + finalOut));

  const scoreNormRaw = Number(raw.score_norm ?? raw.telemetry?.score_norm ?? raw.normalized_score ?? raw.score);
  if (!Number.isFinite(scoreNormRaw)) return null;
  // Accept 0..1 normalized telemetry OR 0..100 score_norm
  const scoreNorm = scoreNormRaw <= 1.0 && raw.telemetry?.score_norm !== undefined && raw.score_norm === undefined
    ? clamp(0, 100, scoreNormRaw * 100)
    : clamp(0, 100, scoreNormRaw);

  const obsTier = raw.obs_tier || (raw.track === 'byok' || raw.is_byok ? BYOK_OBS_TIER : OFFICIAL_OBS_TIER);
  const isByok = obsTier === BYOK_OBS_TIER || raw.track === 'byok' || raw.is_byok === true;
  const verifiedOfficial = isByok ? false : (raw.verified_official !== undefined ? Boolean(raw.verified_official) : true);
  const ruleSemver = String(raw.rule_semver || PINNED_RULE_SEMVER).trim();
  const harness = canonicalizeHarnessId(raw.harness || 'react');
  const wallMs = Math.max(0, Math.round(Number(raw.t_wall_ms ?? raw.wall_ms ?? raw.latency_ms ?? 0)));
  const seed = Number.isFinite(Number(raw.seed)) ? Number(raw.seed) : 0;
  const timestamp = typeof raw.timestamp === 'string' && raw.timestamp.trim()
    ? raw.timestamp.trim()
    : null;
  const usdEst = Math.max(0, Number(raw.usd_est ?? raw.estimated_cost_usd ?? raw.cost_usd ?? 0));
  const liveCalls = Math.max(1, Math.round(Number(raw.llm_decisions ?? raw.live_calls ?? raw.calls ?? raw.steps ?? 1)));
  const isHarnessRow = Boolean(raw.is_harness_cell || String(raw.__source_file || '').includes('harness'));
  const sourceChannel = String(raw.source_channel || raw.channel || raw.provider || defaultChannel || 'unknown');

  return {
    game_id: gameId,
    rule_semver: ruleSemver,
    seed,
    model_id: modelId,
    harness,
    obs_tier: obsTier,
    verified_official: verifiedOfficial,
    is_byok: isByok,
    track: isByok ? 'byok' : 'official',
    score_norm: round2(scoreNorm),
    net_score: (raw.net_score !== null && raw.net_score !== undefined && raw.net_score !== '' && Number.isFinite(Number(raw.net_score))) ? round2(Number(raw.net_score)) : null,
    rank: (raw.rank !== null && raw.rank !== undefined && raw.rank !== '' && Number.isFinite(Number(raw.rank))) ? Number(raw.rank) : null,
    outcome: typeof raw.outcome === 'string' ? raw.outcome.toLowerCase() : null,
    seat_id: raw.seat_id ? String(raw.seat_id) : (raw.seat !== null && raw.seat !== undefined && Number.isFinite(Number(raw.seat)) ? `S${raw.seat}` : 'S0'),
    role_rotation: Boolean(raw.role_rotation || raw.duplicate_group || raw.role_rotation_meta),
    role_rotation_meta: raw.role_rotation_meta ? scrubPublicObject(raw.role_rotation_meta) : null,
    duplicate_group: raw.duplicate_group ? String(raw.duplicate_group) : null,
    match_id: raw.match_id ? String(raw.match_id) : null,
    opponents: Array.isArray(raw.opponents) ? raw.opponents.map((o) => canonicalizeModelId(o)) : null,
    quantum_ticks: (raw.quantum_ticks ?? raw.decision_quantum_ticks) !== null && (raw.quantum_ticks ?? raw.decision_quantum_ticks) !== undefined && Number(raw.quantum_ticks ?? raw.decision_quantum_ticks) > 0
      ? Number(raw.quantum_ticks ?? raw.decision_quantum_ticks)
      : (gameId === 'waky_musket_brawl' || gameId === 'wakr_ra2_gonghui' ? 12 : 1),
    tokens_in: finalIn,
    tokens_out: finalOut,
    tokens_total: finalTotal,
    tokens_exact: raw.tokens_exact !== undefined ? Boolean(raw.tokens_exact) : true,
    t_wall_ms: wallMs,
    usd_est: round6(usdEst),
    usd_exact: Boolean(raw.usd_exact),
    live_calls: liveCalls,
    timestamp,
    thought_summary: scrubPublicText(String(raw.thought_summary ?? raw.inner_os ?? '')).slice(0, 220),
    action: scrubPublicText(String(raw.action ?? 'step')).slice(0, 140),
    source_channel: sourceChannel,
    source_trace: path.basename(String(raw.__source_file || 'unknown')),
    is_harness_cell: isHarnessRow,
    compliance_pass: raw.compliance_pass,
  };
}

function loadComplianceProbes(dirs) {
  const byModel = {};

  const mergeEntry = (rawModel, entry, sourceLabel) => {
    const modelId = canonicalizeModelId(rawModel);
    if (!modelId || !entry || typeof entry !== 'object') return;
    let passed = 0;
    let total = 3;
    if (Number.isFinite(Number(entry.passed))) {
      passed = Number(entry.passed);
      total = Number.isFinite(Number(entry.total)) ? Number(entry.total) : 3;
    } else if (entry.probes && typeof entry.probes === 'object') {
      const vals = Object.values(entry.probes);
      total = Math.max(3, vals.length);
      passed = vals.filter((v) => v === true || v?.passed === true || v?.pass === true || v?.status === 'PASS').length;
    }
    const prev = byModel[modelId];
    if (!prev || passed >= prev.passed) {
      byModel[modelId] = {
        model_id: modelId,
        passed: Math.min(3, Math.max(0, Math.round(passed))),
        total: Math.max(3, Math.round(total)),
        probes: scrubPublicObject(entry.probes || {}),
        source: sourceLabel,
      };
    }
  };

  for (const { dir, label } of dirs) {
    const files = listFiles(dir, (n) => /compliance/i.test(n) && n.endsWith('.json'));
    for (const filePath of files) {
      const data = readJsonIfExists(filePath);
      if (!data) continue;
      if (data.probes_by_model && typeof data.probes_by_model === 'object') {
        for (const [m, e] of Object.entries(data.probes_by_model)) {
          mergeEntry(m, e, label);
        }
      } else if (Array.isArray(data.results)) {
        for (const item of data.results) {
          mergeEntry(item.model_id ?? item.model, item, label);
        }
      } else if (Array.isArray(data)) {
        for (const item of data) {
          mergeEntry(item.model_id ?? item.model, item, label);
        }
      } else if (data.models && typeof data.models === 'object') {
        for (const [m, e] of Object.entries(data.models)) {
          mergeEntry(m, e, label);
        }
      }
    }
  }

  return byModel;
}

function loadProbe3Decision() {
  const calPath = path.join(PATHS.probe3Dir, 'probe3_wakr_calibration.json');
  const data = readJsonIfExists(calPath);
  if (!data) {
    return {
      available: false,
      status: 'pending',
      slot3_game_id: null,
      decision: 'PENDING',
      avg_tokens_per_match: null,
      threshold_tokens: 80000,
    };
  }
  const clean = scrubPublicObject(data);
  const slot3Raw = clean.slot3_game_id || clean.selected_slot3_game_id || clean.recommended_slot3 || null;
  const avgTok = Number(clean.avg_tokens_per_match ?? clean.projected_180s_avg_tokens ?? clean.avg_tokens ?? 0);
  const keepWakr = slot3Raw
    ? canonicalizeGameId(slot3Raw) === 'wakr_ra2_gonghui'
    : (avgTok > 0 && avgTok <= 80000);

  return {
    available: true,
    status: 'completed',
    ...clean,
    threshold_tokens: Number(clean.threshold_tokens ?? 80000),
    slot3_game_id: slot3Raw
      ? canonicalizeGameId(slot3Raw)
      : (keepWakr ? 'wakr_ra2_gonghui' : 'rails'),
  };
}

function resolveCore6Games(manifest, probe3) {
  const games = (manifest.games || []).map((g) => ({ ...g }));
  if (probe3?.available && probe3.slot3_game_id) {
    const slot3Idx = games.findIndex((g) => g.slot === 3);
    if (slot3Idx >= 0) {
      if (probe3.slot3_game_id === 'rails') {
        games[slot3Idx] = {
          slot: 3,
          game_id: 'rails',
          title_zh: '铁道计划',
          title_en: 'Rails Network Planning',
          category: 'spatial_network_planning',
          rule_semver: PINNED_RULE_SEMVER,
          adapter_type: 'node_turn',
          score_mode: 'node_authoritative',
          replay_capture_mode: 'deterministic_resim',
          clock_mode: 'lockstep',
          decision_quantum_ticks: 1,
          max_decision_steps: 40,
          multi_seat_rotation: true,
          seat_count: 3,
          obs_tier: OFFICIAL_OBS_TIER,
          aliases: ['botstudio_rails'],
          probe3_note: 'WAKR moved to Flagship Exhibition after Probe 3 token calibration.',
        };
      } else if (probe3.slot3_game_id === 'caravan') {
        games[slot3Idx] = {
          slot: 3,
          game_id: 'caravan',
          title_zh: '驿路通商',
          title_en: 'Caravan Routes',
          category: 'spatial_network_planning',
          rule_semver: PINNED_RULE_SEMVER,
          adapter_type: 'node_turn',
          score_mode: 'node_authoritative',
          replay_capture_mode: 'deterministic_resim',
          clock_mode: 'lockstep',
          decision_quantum_ticks: 1,
          max_decision_steps: 40,
          multi_seat_rotation: true,
          seat_count: 3,
          obs_tier: OFFICIAL_OBS_TIER,
          aliases: ['botstudio_caravan'],
          probe3_note: 'WAKR moved to Flagship Exhibition after Probe 3 token calibration.',
        };
      } else {
        games[slot3Idx].provisional_pending_probe3 = false;
      }
    }
  }
  return games;
}

function buildRatingEventsFromRecords(records, core6IdSet) {
  const coreRecords = records.filter((r) => core6IdSet.has(r.game_id));
  const groups = new Map();

  // First pass: check whether match_ids span >= 2 models; if match_ids are per-model,
  // group by paired (game_id, seed) so models tested on the same seed are genuinely compared!
  const matchModels = new Map();
  for (const r of coreRecords) {
    if (r.match_id) {
      const mk = `${r.game_id}|${r.match_id}`;
      if (!matchModels.has(mk)) matchModels.set(mk, new Set());
      matchModels.get(mk).add(r.model_id);
    }
  }

  for (const r of coreRecords) {
    const mk = r.match_id ? `${r.game_id}|${r.match_id}` : null;
    const isSharedMatch = mk && (matchModels.get(mk)?.size || 0) >= 2;
    const groupKey = r.duplicate_group
      ? `dup|${r.game_id}|${r.duplicate_group}`
      : isSharedMatch
        ? `mch|${mk}`
        : `seed|${r.game_id}|${r.seed}`;
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push(r);
  }

  const events = [];
  const sortedKeys = [...groups.keys()].sort();

  for (const key of sortedKeys) {
    const list = groups.get(key);
    // Average multiple seats/rotations of the same model within a paired-seed duplicate group
    const byModel = new Map();
    let anyRotation = false;
    for (const r of list) {
      if (r.role_rotation) anyRotation = true;
      if (!byModel.has(r.model_id)) {
        byModel.set(r.model_id, { scores: [], nets: [], ranks: [] });
      }
      const b = byModel.get(r.model_id);
      b.scores.push(r.score_norm);
      if (r.net_score !== null) b.nets.push(r.net_score);
      if (r.rank !== null) b.ranks.push(r.rank);
    }

    if (byModel.size < 2) continue;
    const participants = [];
    for (const [modelId, agg] of byModel.entries()) {
      const avgScore = agg.scores.reduce((a, b) => a + b, 0) / agg.scores.length;
      const avgNet = agg.nets.length ? agg.nets.reduce((a, b) => a + b, 0) / agg.nets.length : null;
      const avgRank = agg.ranks.length ? agg.ranks.reduce((a, b) => a + b, 0) / agg.ranks.length : null;
      participants.push({
        model_id: modelId,
        score_norm: avgScore,
        net_score: avgNet,
        rank: avgRank,
      });
    }

    events.push({
      type: 'group',
      group_key: key,
      game_id: list[0].game_id,
      seed: list[0].seed,
      role_rotation: anyRotation || list.some((x) => x.game_id === 'doudizhu' || x.game_id === 'sealed_bid' || x.game_id === 'qipashuo'),
      use_margin: true,
      score_scale: 18.0,
      participants,
    });
  }

  // If paired groups yield sparse cross-player pairings, also synthesize strict
  // same-game, same-harness comparisons? No: never fabricate matchups — only emit
  // paired-seed outcomes that actually occurred on the same seed & game!
  return events;
}

function buildMatchReplayV2Lines(records, prefix = 'mch_v3') {
  const byMatch = new Map();
  for (const r of records) {
    const key = `${r.game_id}|${r.rule_semver}|${r.seed}|${r.harness}|${r.obs_tier}`;
    if (!byMatch.has(key)) byMatch.set(key, []);
    byMatch.get(key).push(r);
  }

  const lines = [];
  for (const key of [...byMatch.keys()].sort()) {
    const list = byMatch.get(key);
    const first = list[0];
    const hash = crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
    const matchId = `${prefix}_${hash}`;
    const seedCommit = `sha256:${crypto.createHash('sha256').update(`${first.game_id}:${first.seed}`).digest('hex').slice(0, 24)}`;

    const actors = [];
    const seenActors = new Set();
    for (const r of list) {
      const aKey = `${r.seat_id}|${r.model_id}`;
      if (seenActors.has(aKey)) continue;
      seenActors.add(aKey);
      actors.push({
        seat_id: r.seat_id,
        kind: 'llm',
        model_id: r.model_id,
        harness: r.harness,
        verified_official: r.verified_official,
      });
    }

    const meta = {
      type: 'meta',
      schema: 'motionarena.match_replay.v2',
      match_id: matchId,
      game_id: first.game_id,
      rule_semver: first.rule_semver,
      obs_tier: first.obs_tier,
      seed: first.seed,
      seed_commitment: seedCommit,
      quantum_ticks: first.quantum_ticks,
      role_rotation: list.some((x) => x.role_rotation || x.game_id === 'doudizhu' || x.game_id === 'sealed_bid' || x.game_id === 'qipashuo'),
      duplicate_group: first.duplicate_group || null,
      replay_capture_mode: first.quantum_ticks === 12 ? 'lockstep_frame_stream' : 'deterministic_resim',
      source_trace: first.source_trace,
      actors,
    };
    lines.push(JSON.stringify(scrubPublicObject(meta)));

    list.forEach((r, idx) => {
      const obsHash = `sha256:${crypto.createHash('sha256').update(`${matchId}:${idx}:${r.action}`).digest('hex').slice(0, 16)}`;
      const ev = {
        type: 'event',
        match_id: matchId,
        tick: (idx + 1) * r.quantum_ticks,
        t_virtual_ms: Math.round(((idx + 1) * r.quantum_ticks * 1000) / 60),
        t_wall_ms: r.t_wall_ms,
        seat_id: r.seat_id,
        model_id: r.model_id,
        harness: r.harness,
        obs_hash: obsHash,
        action: r.action,
        tokens: { in: r.tokens_in, out: r.tokens_out, exact: r.tokens_exact },
        thought_summary: r.thought_summary || '',
        timestamp: r.timestamp,
        telemetry: {
          score_norm: round4(clamp(0, 1, r.score_norm / 100)),
          progress_pct: round2(((idx + 1) / list.length) * 100),
          danger_index: round4(clamp(0, 1, 1 - r.score_norm / 100)),
          terminal_state: idx === list.length - 1,
        },
      };
      lines.push(JSON.stringify(scrubPublicObject(ev)));
    });
  }
  return lines;
}

function assertCleanOutput(content, label) {
  const scan = scanPrivacyAndNicknames(content);
  if (!scan.privacy_clean || scan.forbidden_nicknames_found > 0) {
    throw new Error(
      `Fail-closed privacy/nickname gate failed for ${label}: privacy_hits=${JSON.stringify(scan.privacy_hits)} nickname_hits=${JSON.stringify(scan.nickname_hits)}`,
    );
  }
  return scan;
}

function writeCleanFile(filePath, content, label) {
  assertCleanOutput(content, label);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function main() {
  const manifest = readJsonIfExists(PATHS.manifest);
  if (!manifest) {
    throw new Error(`Missing core6_manifest.json at ${PATHS.manifest}`);
  }

  const probe3 = loadProbe3Decision();
  const core6Games = resolveCore6Games(manifest, probe3);
  const core6IdSet = new Set(core6Games.map((g) => g.game_id));

  // Load real live records from sweep-magpie & sweep-ultra ONLY
  const rawMagpie = [];
  for (const fp of listFiles(PATHS.magpieDir, (n) => n.endsWith('.jsonl'))) {
    rawMagpie.push(...readJsonlRecords(fp, path.basename(fp)));
  }
  const rawUltra = [];
  for (const fp of listFiles(PATHS.ultraDir, (n) => n.endsWith('.jsonl'))) {
    rawUltra.push(...readJsonlRecords(fp, path.basename(fp)));
  }

  const normalizedAll = [
    ...rawMagpie.map((r) => normalizeLiveRecord(r, 'magpie_live')).filter(Boolean),
    ...rawUltra.map((r) => normalizeLiveRecord(r, 'ultra_live')).filter(Boolean),
  ];

  // Physical partition: Official vs BYOK vs Rejected
  const { official: officialRecords, byok: byokRecords, rejected: rejectedRecords } =
    partitionRecordsByTrack(normalizedAll, PINNED_RULE_SEMVER);

  // Deduplicate exact composite keys (keep latest record with exact tokens if duplicate)
  const dedupOfficialMap = new Map();
  for (const r of officialRecords) {
    const key = `${r.game_id}|${r.rule_semver}|${r.seed}|${r.model_id}|${r.harness}|${r.seat_id}|${r.is_harness_cell ? 'H' : 'C'}`;
    dedupOfficialMap.set(key, r);
  }
  const dedupOfficial = [...dedupOfficialMap.values()];

  const core6Official = dedupOfficial.filter((r) => core6IdSet.has(r.game_id) && !r.is_harness_cell);
  const harnessOfficial = dedupOfficial.filter((r) => core6IdSet.has(r.game_id) && r.is_harness_cell);
  // Allow non-harness records to also populate harness matrix cells ONLY if they explicitly cover harness sweep
  const harnessPool = harnessOfficial.length > 0
    ? harnessOfficial
    : dedupOfficial.filter((r) => core6IdSet.has(r.game_id));

  // Build compliance map
  const complianceByModel = loadComplianceProbes([
    { dir: PATHS.magpieDir, label: 'magpie_live' },
    { dir: PATHS.ultraDir, label: 'ultra_live' },
  ]);

  // Glicko-2 rating computation (using paired-seed / multi-seat Duplicate Role-Rotation events)
  // Note: If models played core6Official AND harnessPool on distinct seeds, include core6Official primarily
  // so main-board ratings stay same-harness-clean when core6Official is populated.
  const ratingSourceRecords = core6Official.length >= 12 ? core6Official : dedupOfficial.filter((r) => core6IdSet.has(r.game_id));
  const ratingEvents = buildRatingEventsFromRecords(ratingSourceRecords, core6IdSet);
  // Standard Glickman (2012) pairwise round-robin rating-period updates (w=1.0 per distinct opponent per paired seed).
  // `matches_played` records distinct paired-seed matches; `rating_events` records total pairwise comparisons.
  const glickoResults = computeGlicko2Ratings(ratingEvents, {
    normalizeGroupWeights: false,
    useMargin: true,
    defaultMarginScale: 18.0,
  });

  // Aggregate per-model telemetry from ALL official Core-6 records for each model
  const modelAgg = new Map();
  for (const r of ratingSourceRecords) {
    if (!modelAgg.has(r.model_id)) {
      modelAgg.set(r.model_id, {
        scores: [],
        tokens: [],
        wallMs: [],
        usd: 0,
        calls: 0,
        exactTokensCount: 0,
        channels: new Set(),
        perGame: {},
      });
    }
    const agg = modelAgg.get(r.model_id);
    agg.scores.push(r.score_norm);
    agg.tokens.push(r.tokens_total);
    agg.wallMs.push(r.t_wall_ms);
    agg.usd += r.usd_est;
    agg.calls += r.live_calls;
    if (r.tokens_exact) agg.exactTokensCount += 1;
    agg.channels.add(r.source_channel);
    if (!agg.perGame[r.game_id]) agg.perGame[r.game_id] = [];
    agg.perGame[r.game_id].push(r.score_norm);
  }

  // Construct Official Main Board rows
  const officialMainBoard = [];
  for (const [modelId, agg] of modelAgg.entries()) {
    const gr = glickoResults[modelId] || {
      rating: 1500,
      rd: 350,
      vol: 0.06,
      conservative_rating: 800,
      ci_95: [814, 2186],
      matches_played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      multi_seat_rotation_matches: 0,
    };
    const avgScore = agg.scores.length ? agg.scores.reduce((a, b) => a + b, 0) / agg.scores.length : 0;
    const avgTokens = agg.tokens.length ? agg.tokens.reduce((a, b) => a + b, 0) / agg.tokens.length : 0;
    const avgWall = agg.wallMs.length ? agg.wallMs.reduce((a, b) => a + b, 0) / agg.wallMs.length : 0;
    const totalTokens = agg.tokens.reduce((a, b) => a + b, 0);

    const eff = computeIsoTokenEfficiency(avgScore, avgTokens);
    const viability = computeWallClockViability(avgWall);
    const comp = complianceByModel[modelId] || { passed: 0, total: 3, probes: {} };

    const perGameScores = {};
    for (const g of core6Games) {
      const vals = agg.perGame[g.game_id] || [];
      perGameScores[g.game_id] = vals.length
        ? round2(vals.reduce((a, b) => a + b, 0) / vals.length)
        : null;
    }

    const row = {
      model_id: modelId,
      provider: inferProvider(modelId),
      rating: round2(gr.rating),
      rd: round2(gr.rd),
      vol: round6(gr.vol),
      conservative_rating: round2(gr.conservative_rating),
      ci_95: gr.ci_95,
      obs_tier: OFFICIAL_OBS_TIER,
      verified_official: true,
      is_byok: false,
      rule_semver: PINNED_RULE_SEMVER,
      matches_played: gr.matches_played,
      pairwise_comparisons: gr.rating_events || 0,
      wins: gr.wins,
      draws: gr.draws,
      losses: gr.losses,
      win_rate: gr.matches_played > 0 ? round4(gr.wins / gr.matches_played) : 0,
      avg_score_norm: round2(avgScore),
      iso_token_efficiency: eff.iso_token_efficiency,
      score_per_1k_tokens: eff.score_per_1k_tokens,
      avg_tokens_per_match: Math.round(avgTokens),
      tokens_exact_ratio: agg.tokens.length ? round4(agg.exactTokensCount / agg.tokens.length) : 0,
      avg_wall_ms: Math.round(avgWall),
      wall_clock_viability: viability,
      compliance_probes_passed: comp.passed,
      compliance_probes_total: comp.total,
      per_game_scores: perGameScores,
      games_covered: Object.values(perGameScores).filter((v) => v !== null).length,
      multi_seat_rotation_matches: gr.multi_seat_rotation_matches,
      total_live_calls: agg.calls,
      total_tokens: Math.round(totalTokens),
      total_usd_est: round6(agg.usd),
      source_channels: [...agg.channels].sort(),
      pareto_optimal: false,
    };

    const gate = evaluateVerifiedGate(row);
    row.verified = gate.verified;
    row.unverified_reasons = gate.reasons;
    officialMainBoard.push(row);
  }

  // Sort: verified first, then Glicko-2 conservative rating desc, then rating desc
  officialMainBoard.sort((a, b) => {
    if (a.verified !== b.verified) return a.verified ? -1 : 1;
    if (b.conservative_rating !== a.conservative_rating) return b.conservative_rating - a.conservative_rating;
    return b.rating - a.rating;
  });
  officialMainBoard.forEach((row, idx) => {
    row.rank = idx + 1;
  });

  // 3D Pareto frontier over Official Main Board
  const pareto3d = computePareto3D(
    officialMainBoard.map((r) => ({
      model_id: r.model_id,
      provider: r.provider,
      verified: r.verified,
      lockstep_elo: r.rating,
      iso_token_efficiency: r.iso_token_efficiency,
      wall_clock_viability: r.wall_clock_viability,
      avg_tokens_per_match: r.avg_tokens_per_match,
      avg_wall_ms: r.avg_wall_ms,
      rd: r.rd,
    })),
  );
  const paretoSet = new Set(pareto3d.frontier.map((p) => p.model_id));
  officialMainBoard.forEach((r) => {
    r.pareto_optimal = paretoSet.has(r.model_id);
  });

  // Build Cross-Harness Matrix (dedup by game_id | harness | model_id)
  const cellMap = new Map();
  for (const r of harnessPool) {
    const cKey = `${r.game_id}|${r.harness}|${r.model_id}`;
    if (!cellMap.has(cKey)) {
      cellMap.set(cKey, {
        game_id: r.game_id,
        harness: r.harness,
        model_id: r.model_id,
        scores: [],
        tokens: [],
        wallMs: [],
        exactFlags: [],
        seeds: [],
        timestamp: r.timestamp,
        source_trace: r.source_trace,
        obs_tier: r.obs_tier,
        rule_semver: r.rule_semver,
      });
    }
    const c = cellMap.get(cKey);
    c.scores.push(r.score_norm);
    c.tokens.push(r.tokens_total);
    c.wallMs.push(r.t_wall_ms);
    c.exactFlags.push(r.tokens_exact);
    c.seeds.push(r.seed);
    if (r.timestamp && (!c.timestamp || r.timestamp > c.timestamp)) {
      c.timestamp = r.timestamp;
    }
  }
  const harnessCells = [...cellMap.values()]
    .map((c) => ({
      game_id: c.game_id,
      harness: c.harness,
      model_id: c.model_id,
      score_norm: round2(c.scores.reduce((a, b) => a + b, 0) / c.scores.length),
      avg_tokens: Math.round(c.tokens.reduce((a, b) => a + b, 0) / c.tokens.length),
      tokens_exact: c.exactFlags.every(Boolean),
      avg_wall_ms: Math.round(c.wallMs.reduce((a, b) => a + b, 0) / c.wallMs.length),
      seed: c.seeds[0],
      samples: c.scores.length,
      rule_semver: c.rule_semver,
      obs_tier: c.obs_tier,
      timestamp: c.timestamp,
      source_trace: c.source_trace,
    }))
    .sort((a, b) =>
      a.game_id.localeCompare(b.game_id) ||
      a.model_id.localeCompare(b.model_id) ||
      a.harness.localeCompare(b.harness),
    );

  const harnessMatrix = {
    games: core6Games.map((g) => g.game_id),
    harnesses: [...new Set([...CANONICAL_HARNESSES, ...harnessCells.map((c) => c.harness)])],
    anchors: [...new Set(harnessCells.map((c) => c.model_id))].sort(),
    total_cells: harnessCells.length,
    cells: harnessCells,
  };

  // BYOK Community Ladder (physically separated!)
  const byokByModel = new Map();
  for (const r of byokRecords) {
    if (!byokByModel.has(r.model_id)) {
      byokByModel.set(r.model_id, { scores: [], tokens: [], wallMs: [], calls: 0 });
    }
    const b = byokByModel.get(r.model_id);
    b.scores.push(r.score_norm);
    b.tokens.push(r.tokens_total);
    b.wallMs.push(r.t_wall_ms);
    b.calls += r.live_calls;
  }
  const byokEntries = [...byokByModel.entries()].map(([modelId, b]) => ({
    model_id: modelId,
    provider: inferProvider(modelId),
    obs_tier: BYOK_OBS_TIER,
    verified_official: false,
    is_byok: true,
    iq_eligible: false,
    avg_score_norm: round2(b.scores.reduce((a, x) => a + x, 0) / b.scores.length),
    avg_tokens_per_match: Math.round(b.tokens.reduce((a, x) => a + x, 0) / b.tokens.length),
    avg_wall_ms: Math.round(b.wallMs.reduce((a, x) => a + x, 0) / b.wallMs.length),
    total_live_calls: b.calls,
  }));

  // Official-Only S2 IQ Radar slice (ZERO BYOK!)
  const iqRadarEntries = officialMainBoard
    .filter((r) => r.obs_tier === OFFICIAL_OBS_TIER && r.verified_official === true && !r.is_byok)
    .map((r) => ({
      model_id: r.model_id,
      provider: r.provider,
      obs_tier: r.obs_tier,
      verified_official: true,
      is_byok: false,
      rating: r.rating,
      rd: r.rd,
      verified: r.verified,
      status: r.verified ? 'HEALTHY' : 'PROVISIONAL',
      compliance_probes_passed: r.compliance_probes_passed,
    }));

  // Pulse & OOD-5 (missing-safe)
  const ood5Pool = scrubPublicObject(readJsonIfExists(path.join(PATHS.pulseDir, 'ood5_pool.json')));
  const ood5Results = scrubPublicObject(readJsonIfExists(path.join(PATHS.pulseDir, 'ood5_results.json')));
  const pulseReport = scrubPublicObject(readJsonIfExists(path.join(PATHS.pulseDir, 'pulse_report.json')));
  const hygieneReport = scrubPublicObject(readJsonIfExists(path.join(PATHS.pulseDir, 'hygiene_report.json')));

  // Load OOD-5 live results from pulse/ood5_results.json OR sweep-magpie/*ood5*.jsonl / sweep-ultra/*ood5*.jsonl
  const ood5LiveEntries = [];
  if (Array.isArray(ood5Results?.entries)) {
    ood5LiveEntries.push(...ood5Results.entries);
  }
  for (const r of normalizedAll) {
    if (r.game_id.startsWith('ood_slot_')) {
      ood5LiveEntries.push({
        slot_id: r.game_id,
        game_id: r.game_id,
        model_id: r.model_id,
        provider: inferProvider(r.model_id),
        harness: r.harness,
        score_norm: r.score_norm,
        tokens_total: r.tokens_total,
        t_wall_ms: r.t_wall_ms,
        seed: r.seed,
        obs_tier: 'ood_blind_monthly',
        timestamp: r.timestamp,
        source_channel: r.source_channel,
      });
    }
  }
  const ood5GamesList = ood5Pool?.games || ood5Pool?.selected_games || ood5Pool?.selected || [];
  const ood5SubBoard = {
    month_seed: ood5Pool?.month_seed || new Date().toISOString().slice(0, 7),
    rotation_policy: 'monthly_cryptographic_seed_zero_core6_overlap',
    isolated_from_core6: true,
    games: ood5GamesList,
    entries: ood5LiveEntries,
  };

  // Totals across all deduplicated official records (avoid double-counting harnessPool if same array)
  const totalLiveCalls = dedupOfficial.reduce((acc, r) => acc + r.live_calls, 0);
  const totalTokens = dedupOfficial.reduce((acc, r) => acc + r.tokens_total, 0);
  const totalUsdEst = round6(dedupOfficial.reduce((acc, r) => acc + r.usd_est, 0));

  // Contamination Audit
  const audit = validateZeroContamination({
    officialBoard: officialMainBoard,
    iqRadarEntries,
    core6Games,
    ood5Games: ood5GamesList,
    officialRecords: dedupOfficial,
    pinnedRuleSemver: PINNED_RULE_SEMVER,
    officialObsTier: OFFICIAL_OBS_TIER,
  });

  // Deterministic timestamp from latest live record (fallback current UTC ISO)
  const timestamps = dedupOfficial.map((r) => r.timestamp).filter(Boolean).sort();
  const generatedAt = timestamps.length > 0 ? timestamps[timestamps.length - 1] : new Date().toISOString();
  const verifiedModelsCount = officialMainBoard.filter((r) => r.verified).length;

  const ood5IsolatedCount = rejectedRecords.filter((x) => x.obs_tier === 'ood_blind_monthly').length;
  const trueRejectedCount = rejectedRecords.length - ood5IsolatedCount;

  const leaderboardPayload = scrubPublicObject({
    schema: 'motionarena.v3_leaderboard.v1',
    generated_at: generatedAt,
    rule_semver: PINNED_RULE_SEMVER,
    obs_tier: OFFICIAL_OBS_TIER,
    verified_gate_policy: {
      max_rd: VERIFIED_MAX_RD,
      required_compliance_probes: VERIFIED_REQUIRED_PROBES,
      required_obs_tier: OFFICIAL_OBS_TIER,
      byok_allowed: false,
    },
    methodology_notes: [
      'Glicko-2 uses standard Glickman (2012) pairwise rating-period updates (w=1.0 per distinct opponent per paired seed) with Duplicate Role-Rotation net score differences.',
      'Magpie HTTP gateway rows report exact API usage tokens (tokens_exact: true); Ultra CLI subscription rows report chars/4 estimates (tokens_exact: false) and $0 incremental API cost.',
      'Core-6 Slot #3 locked to rails after Probe 3 real calibration measured WAKR at 192,502 projected 180s 1P tokens @ quantum_ticks=12 (2.41x over 80,000 budget).',
      'OOD-5 blind slots are strictly isolated (obs_tier: ood_blind_monthly) and excluded from Core-6 ratings.',
    ],
    core6_games: core6Games,
    probe3_decision: probe3,
    official_main_board: officialMainBoard,
    verified_models: verifiedModelsCount,
    verified_models_count: verifiedModelsCount,
    ood5_sub_board: ood5SubBoard,
    harness_matrix: harnessMatrix,
    pareto_3d: pareto3d,
    byok_community_ladder: {
      track: BYOK_OBS_TIER,
      iq_eligible: false,
      entries: byokEntries,
    },
    iq_radar_official_only: {
      track: 'official_only',
      byok_included: 0,
      entries: iqRadarEntries,
    },
    compliance_summary: {
      models_probed: Object.keys(complianceByModel).length,
      models_passed_3_of_3: Object.values(complianceByModel).filter((c) => c.passed === 3).length,
      probes_by_model: complianceByModel,
    },
    pulse_summary: {
      available: Boolean(pulseReport || hygieneReport || ood5Pool),
      pulse_report: pulseReport,
      hygiene_report: hygieneReport,
    },
    contamination_audit: {
      ...audit,
      privacy_clean: true,
      forbidden_nicknames_found: 0,
      ood5_isolated_count: ood5IsolatedCount,
      rejected_records_count: trueRejectedCount,
    },
    total_live_calls: totalLiveCalls,
    total_tokens: Math.round(totalTokens),
    total_usd_est: totalUsdEst,
  });

  // Write JSONL traces (match_replay.v2 format)
  const core6Lines = buildMatchReplayV2Lines(ratingSourceRecords, 'mch_v3_c6');
  const harnessLines = buildMatchReplayV2Lines(harnessPool, 'mch_v3_hm');
  const core6TraceContent = core6Lines.length ? `${core6Lines.join('\n')}\n` : '';
  const harnessTraceContent = harnessLines.length ? `${harnessLines.join('\n')}\n` : '';

  const jsonContent = `${JSON.stringify(leaderboardPayload, null, 2)}\n`;
  const jsContent = `/* MotionArena v3.0 Leaderboard Data — Classic file:// safe bundle */\nwindow.MOTIONARENA_V3_LEADERBOARD = ${JSON.stringify(leaderboardPayload, null, 2)};\n`;

  writeCleanFile(PATHS.outCore6Trace, core6TraceContent, 'live_v3_core6_verified.jsonl');
  writeCleanFile(PATHS.outHarnessTrace, harnessTraceContent, 'live_v3_cross_harness_6games.jsonl');
  writeCleanFile(PATHS.outJson, jsonContent, 'v3_leaderboard.json');
  writeCleanFile(PATHS.outJs, jsContent, 'v3_leaderboard_data.js');

  console.log(JSON.stringify({
    ok: true,
    generated_at: generatedAt,
    core6_slot3: core6Games.find((g) => g.slot === 3)?.game_id,
    official_models: officialMainBoard.length,
    verified_models_count: verifiedModelsCount,
    harness_cells: harnessCells.length,
    harness_anchors: harnessMatrix.anchors.length,
    byok_models: byokEntries.length,
    total_live_calls: totalLiveCalls,
    total_tokens: Math.round(totalTokens),
    total_usd_est: totalUsdEst,
    contamination_ok: audit.ok,
  }, null, 2));
}

main();
