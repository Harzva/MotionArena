#!/usr/bin/env node
/**
 * MotionArena v3.0 — Idempotent Evaluation Runner CLI
 * Pure Node.js ESM stdlib only (zero external npm dependencies).
 *
 * Guarantees:
 *   1. Composite-key deduplication & resume: (game_id, rule_semver, seed, model_id, harness)
 *   2. Hard Dollar Cap circuit breaker (halts cleanly with receipt & exit code 2)
 *   3. Iso-APM enforcement (decision_quantum_ticks === 12 for real-time games)
 *   4. Duplicate Role-Rotation seating schedule for multi-seat games
 *   5. Physical Official vs BYOK output separation
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  BYOK_OBS_TIER,
  OFFICIAL_OBS_TIER,
  PINNED_RULE_SEMVER,
  canonicalizeHarnessId,
  canonicalizeModelId,
  scrubPublicObject,
} from './glicko2_pareto.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_MANIFEST = path.join(__dirname, 'core6_manifest.json');
const DEFAULT_OUT_DIR = path.join(__dirname, 'runs');

export const MULTI_SEAT_ROTATION_GAMES = new Set([
  'doudizhu',
  'sealed_bid',
  'sealed-bid',
  'mahjong',
  'qipashuo',
  'qipashuo_debate',
]);

export const REALTIME_GAMES = new Set([
  'waky_musket_brawl',
  'waky-musket-brawl',
  'wakr_ra2_gonghui',
  'wakr-ra2-gonghui',
  'fc_tank',
  'fc-tank',
]);

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;
export const EXIT_DOLLAR_CAP = 2;

export function makeCompositeKey({ game_id, rule_semver, seed, model_id, harness }) {
  const g = String(game_id || '').trim().toLowerCase();
  const v = String(rule_semver || PINNED_RULE_SEMVER).trim();
  const s = String(seed ?? '').trim();
  const m = canonicalizeModelId(model_id);
  const h = canonicalizeHarnessId(harness);
  return `${g}|${v}|${s}|${m}|${h}`;
}

export function enforceQuantumTicks(gameId, requestedTicks, manifestGames = []) {
  const meta = manifestGames.find((g) => g.game_id === gameId);
  const isRealtime = REALTIME_GAMES.has(gameId) || meta?.clock_mode === 'realtime';
  const ticks = Number(requestedTicks);
  if (!Number.isInteger(ticks) || ticks < 1) {
    throw new Error(`Invalid --quantum-ticks: ${requestedTicks}`);
  }
  if (isRealtime && ticks !== 12) {
    throw new Error(
      `Iso-APM violation for realtime game "${gameId}": expected decision_quantum_ticks === 12, got ${ticks}`,
    );
  }
  return isRealtime ? 12 : (meta?.decision_quantum_ticks ?? 1);
}

/**
 * Generate a balanced Duplicate Role-Rotation schedule for multi-seat games.
 * On each paired seed, models rotate through every seat index so seat/teammate
 * luck cancels out mathematically.
 */
export function buildDuplicateRotationSchedule(gameId, models, seed, seatCount = null) {
  const cleanModels = models.map((m) => canonicalizeModelId(m)).filter(Boolean);
  if (!MULTI_SEAT_ROTATION_GAMES.has(gameId) || cleanModels.length < 2) {
    return cleanModels.map((model_id, idx) => ({
      rotation_round: 0,
      seat_id: `S${idx}`,
      seat_index: idx,
      model_id,
      role_rotation: false,
      seed,
    }));
  }

  const seats = seatCount || (
    gameId === 'doudizhu' ? 3 :
      gameId === 'mahjong' ? 4 :
        (gameId === 'sealed_bid' || gameId === 'sealed-bid') ? Math.min(4, cleanModels.length) :
          2
  );
  const effectiveSeats = Math.max(2, seats);
  const schedule = [];
  for (let r = 0; r < effectiveSeats; r += 1) {
    const line = [];
    for (let s = 0; s < effectiveSeats; s += 1) {
      const m = cleanModels[(s + r) % cleanModels.length];
      line.push({ seat_id: `S${s}`, seat_index: s, model_id: m });
    }
    schedule.push({
      rotation_round: r,
      seed,
      role_rotation: true,
      duplicate_group: `${gameId}_s${seed}_dup`,
      seats: line,
    });
  }
  return schedule;
}

export function resolveTrackLedgerPath(outDir, track) {
  const safeTrack = track === 'byok' ? 'byok' : 'official';
  const fileName = safeTrack === 'byok'
    ? 'byok_community_ladder.jsonl'
    : 'official_tier0_ledger.jsonl';
  return path.join(outDir, safeTrack, fileName);
}

export function loadCompletedKeys(ledgerPath) {
  const completed = new Set();
  let spentUsd = 0;
  if (!ledgerPath || !fs.existsSync(ledgerPath)) {
    return { completed, spentUsd };
  }
  const raw = fs.readFileSync(ledgerPath, 'utf8');
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const obj = JSON.parse(trimmed);
      if (obj.composite_key) {
        completed.add(String(obj.composite_key));
      } else if (obj.game_id && obj.model_id) {
        completed.add(makeCompositeKey(obj));
      }
      if (Number.isFinite(Number(obj.usd_est))) {
        spentUsd += Math.max(0, Number(obj.usd_est));
      }
    } catch {
      // Ignore partial/corrupt trailing line during safe resume
    }
  }
  return { completed, spentUsd: Math.round(spentUsd * 1e6) / 1e6 };
}

export function buildExecutionPlan({
  manifest,
  models,
  games,
  harnesses,
  seeds,
  quantumTicks = 12,
  track = 'official',
  ruleSemver = PINNED_RULE_SEMVER,
}) {
  const manifestGames = manifest?.games || [];
  const obsTier = track === 'byok' ? BYOK_OBS_TIER : OFFICIAL_OBS_TIER;
  const tasks = [];
  const rotations = [];
  const seenKeys = new Set();

  for (const gameId of games) {
    const enforcedTicks = enforceQuantumTicks(gameId, quantumTicks, manifestGames);
    const meta = manifestGames.find((g) => g.game_id === gameId);
    const isMultiSeat = MULTI_SEAT_ROTATION_GAMES.has(gameId) || Boolean(meta?.multi_seat_rotation);

    for (const seed of seeds) {
      if (isMultiSeat) {
        rotations.push({
          game_id: gameId,
          seed,
          rounds: buildDuplicateRotationSchedule(gameId, models, seed, meta?.seat_count || null),
        });
      }
      for (const harnessRaw of harnesses) {
        const harness = canonicalizeHarnessId(harnessRaw);
        for (const modelRaw of models) {
          const model_id = canonicalizeModelId(modelRaw);
          const composite_key = makeCompositeKey({
            game_id: gameId,
            rule_semver: ruleSemver,
            seed,
            model_id,
            harness,
          });
          if (seenKeys.has(composite_key)) continue;
          seenKeys.add(composite_key);
          tasks.push({
            composite_key,
            game_id: gameId,
            rule_semver: ruleSemver,
            seed,
            model_id,
            harness,
            obs_tier: obsTier,
            verified_official: track === 'official',
            track,
            decision_quantum_ticks: enforcedTicks,
            multi_seat_rotation: isMultiSeat,
          });
        }
      }
    }
  }

  return {
    schema: 'motionarena.idempotent_plan.v3',
    plan_id: crypto
      .createHash('sha256')
      .update(JSON.stringify(tasks.map((t) => t.composite_key)))
      .digest('hex')
      .slice(0, 12),
    track,
    obs_tier: obsTier,
    rule_semver: ruleSemver,
    quantum_ticks: quantumTicks,
    total_tasks: tasks.length,
    multi_seat_rotations: rotations.length,
    tasks,
    rotations,
  };
}

/**
 * Execute or dry-run a plan with composite-key deduplication and Hard Dollar Cap breaker.
 */
export async function executeIdempotentPlan({
  plan,
  outDir = DEFAULT_OUT_DIR,
  resume = false,
  dryRun = true,
  dollarCapUsd = 5.0,
  costPerCallEstUsd = 0.01,
  executorFn = null,
}) {
  const ledgerPath = resolveTrackLedgerPath(outDir, plan.track);
  fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });

  const { completed, spentUsd: priorSpentUsd } = resume
    ? loadCompletedKeys(ledgerPath)
    : { completed: new Set(), spentUsd: 0 };

  let spentUsd = priorSpentUsd;
  const skippedKeys = [];
  const executedKeys = [];
  const pendingKeys = [];
  let halted = false;
  let haltReason = null;

  for (let i = 0; i < plan.tasks.length; i += 1) {
    const task = plan.tasks[i];
    if (completed.has(task.composite_key)) {
      skippedKeys.push(task.composite_key);
      continue;
    }

    const projectedCost = Number(task.est_usd ?? costPerCallEstUsd);
    if (Number.isFinite(dollarCapUsd) && spentUsd + projectedCost > dollarCapUsd + 1e-12) {
      halted = true;
      haltReason = 'DOLLAR_CAP_EXCEEDED';
      for (let j = i; j < plan.tasks.length; j += 1) {
        if (!completed.has(plan.tasks[j].composite_key)) {
          pendingKeys.push(plan.tasks[j].composite_key);
        }
      }
      break;
    }

    if (dryRun) {
      spentUsd = Math.round((spentUsd + projectedCost) * 1e6) / 1e6;
      executedKeys.push(task.composite_key);
      completed.add(task.composite_key);
      continue;
    }

    if (typeof executorFn !== 'function') {
      halted = true;
      haltReason = 'NO_LIVE_EXECUTOR_CONFIGURED';
      for (let j = i; j < plan.tasks.length; j += 1) {
        if (!completed.has(plan.tasks[j].composite_key)) {
          pendingKeys.push(plan.tasks[j].composite_key);
        }
      }
      break;
    }

    const result = await executorFn(task);
    const actualUsd = Math.max(0, Number(result?.usd_est ?? projectedCost));
    spentUsd = Math.round((spentUsd + actualUsd) * 1e6) / 1e6;
    const record = scrubPublicObject({
      ...task,
      ...result,
      composite_key: task.composite_key,
      usd_est: actualUsd,
      timestamp: result?.timestamp || new Date().toISOString(),
    });
    fs.appendFileSync(ledgerPath, `${JSON.stringify(record)}\n`, 'utf8');
    executedKeys.push(task.composite_key);
    completed.add(task.composite_key);

    if (Number.isFinite(dollarCapUsd) && spentUsd >= dollarCapUsd - 1e-12) {
      halted = true;
      haltReason = 'DOLLAR_CAP_REACHED';
      for (let j = i + 1; j < plan.tasks.length; j += 1) {
        if (!completed.has(plan.tasks[j].composite_key)) {
          pendingKeys.push(plan.tasks[j].composite_key);
        }
      }
      break;
    }
  }

  return {
    schema: 'motionarena.eval_receipt.v3',
    plan_id: plan.plan_id,
    track: plan.track,
    obs_tier: plan.obs_tier,
    dry_run: Boolean(dryRun),
    resume: Boolean(resume),
    dollar_cap_usd: dollarCapUsd,
    prior_spent_usd: priorSpentUsd,
    spent_usd: spentUsd,
    total_tasks: plan.total_tasks,
    executed_count: executedKeys.length,
    skipped_existing_count: skippedKeys.length,
    remaining_count: pendingKeys.length,
    halted,
    halt_reason: haltReason,
    executed_keys: executedKeys,
    skipped_keys: skippedKeys,
    remaining_keys: pendingKeys,
    ledger_track_file: path.basename(ledgerPath),
    generated_at: new Date().toISOString(),
  };
}

function parseArgs(argv) {
  const opts = {
    mode: 'plan',
    resume: false,
    dryRun: false,
    dollarCap: 5.0,
    costPerCallEst: 0.01,
    quantumTicks: 12,
    track: 'official',
    manifest: DEFAULT_MANIFEST,
    outDir: DEFAULT_OUT_DIR,
    receiptPath: null,
    models: ['Qwen4-Max', 'GLM-5.4', 'DeepSeek-V4.1-Flash'],
    games: null,
    harnesses: ['react'],
    seeds: [2026122601, 2026122602],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${tok}`);
      i += 1;
      return argv[i];
    };
    if (tok === '--plan') opts.mode = 'plan';
    else if (tok === '--run') opts.mode = 'run';
    else if (tok === '--resume') opts.resume = true;
    else if (tok === '--dry-run') opts.dryRun = true;
    else if (tok === '--dollar-cap') opts.dollarCap = Number(next());
    else if (tok === '--cost-per-call-est') opts.costPerCallEst = Number(next());
    else if (tok === '--quantum-ticks') opts.quantumTicks = Number.parseInt(next(), 10);
    else if (tok === '--track') {
      const t = next().trim().toLowerCase();
      if (t !== 'official' && t !== 'byok') {
        throw new Error(`Invalid --track "${t}": must be official or byok`);
      }
      opts.track = t;
    } else if (tok === '--manifest') opts.manifest = next();
    else if (tok === '--out-dir') opts.outDir = next();
    else if (tok === '--receipt') opts.receiptPath = next();
    else if (tok === '--models') opts.models = next().split(',').map((s) => s.trim()).filter(Boolean);
    else if (tok === '--games') opts.games = next().split(',').map((s) => s.trim()).filter(Boolean);
    else if (tok === '--harnesses') opts.harnesses = next().split(',').map((s) => s.trim()).filter(Boolean);
    else if (tok === '--seeds') opts.seeds = next().split(',').map((s) => Number.parseInt(s.trim(), 10)).filter(Number.isInteger);
    else if (tok === '-h' || tok === '--help') {
      console.log('Usage: node idempotent_eval_runner.mjs --plan|--run [--resume] [--dry-run] [--dollar-cap <usd>] [--quantum-ticks 12] [--track official|byok] [--models csv] [--games csv] [--harnesses csv] [--seeds csv] [--out-dir dir] [--receipt file]');
      process.exit(EXIT_OK);
    } else {
      throw new Error(`Unknown flag: ${tok}`);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const manifest = JSON.parse(fs.readFileSync(opts.manifest, 'utf8'));
  const games = opts.games && opts.games.length > 0
    ? opts.games
    : (manifest.games || []).map((g) => g.game_id);

  const plan = buildExecutionPlan({
    manifest,
    models: opts.models,
    games,
    harnesses: opts.harnesses,
    seeds: opts.seeds,
    quantumTicks: opts.quantumTicks,
    track: opts.track,
    ruleSemver: manifest.rule_semver || PINNED_RULE_SEMVER,
  });

  if (opts.mode === 'plan') {
    const output = scrubPublicObject(plan);
    if (opts.receiptPath) {
      fs.mkdirSync(path.dirname(opts.receiptPath), { recursive: true });
      fs.writeFileSync(opts.receiptPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
    }
    console.log(JSON.stringify(output, null, 2));
    process.exit(EXIT_OK);
  }

  const receipt = await executeIdempotentPlan({
    plan,
    outDir: opts.outDir,
    resume: opts.resume,
    dryRun: opts.dryRun,
    dollarCapUsd: opts.dollarCap,
    costPerCallEstUsd: opts.costPerCallEst,
  });

  const cleanReceipt = scrubPublicObject(receipt);
  if (opts.receiptPath) {
    fs.mkdirSync(path.dirname(opts.receiptPath), { recursive: true });
    fs.writeFileSync(opts.receiptPath, `${JSON.stringify(cleanReceipt, null, 2)}\n`, 'utf8');
  }
  console.log(JSON.stringify(cleanReceipt, null, 2));
  if (cleanReceipt.halted && String(cleanReceipt.halt_reason || '').startsWith('DOLLAR_CAP')) {
    process.exit(EXIT_DOLLAR_CAP);
  }
  process.exit(cleanReceipt.halted ? EXIT_ERROR : EXIT_OK);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  main().catch((err) => {
    console.error(JSON.stringify({ ok: false, error: String(err?.message || err) }));
    process.exit(EXIT_ERROR);
  });
}
