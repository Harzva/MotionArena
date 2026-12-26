/**
 * MotionArena v3.0 — Bench HTTP Route Plugin (`/api/v3/bench/*`)
 * Zero external npm dependencies (Node.js ESM stdlib only).
 *
 * Exports:
 *   createV3Routes(ctx = {}) => async (req, res, url) => boolean
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scrubPublicObject } from './glicko2_pareto.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '../..');

function readJsonSafe(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return null;
    return scrubPublicObject(JSON.parse(raw));
  } catch {
    return null;
  }
}

function sendJson(res, statusCode, payload, headOnly = false) {
  const clean = scrubPublicObject(payload);
  const body = JSON.stringify(clean);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(body),
  });
  if (headOnly) {
    res.end();
  } else {
    res.end(body);
  }
  return true;
}

export function createV3Routes(ctx = {}) {
  const repoRoot = ctx.repoRoot || DEFAULT_REPO_ROOT;
  const leaderboardPath = ctx.leaderboardPath || path.join(repoRoot, 'benchmark/v3_leaderboard.json');
  const probe3Path = ctx.probe3Path || path.join(__dirname, 'probe3/probe3_wakr_calibration.json');
  const pulseDir = ctx.pulseDir || path.join(__dirname, 'pulse');

  return async function handleV3BenchRoutes(req, res, urlInput) {
    const parsedUrl = typeof urlInput === 'string'
      ? new URL(urlInput, 'http://127.0.0.1')
      : (urlInput instanceof URL ? urlInput : new URL(req.url || '/', 'http://127.0.0.1'));

    const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';
    if (!pathname.startsWith('/api/v3/bench')) {
      return false;
    }

    const method = String(req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      return sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, false);
    }
    const headOnly = method === 'HEAD';

    const lb = readJsonSafe(leaderboardPath);
    const probe3 = readJsonSafe(probe3Path);
    const pulseReport = readJsonSafe(path.join(pulseDir, 'pulse_report.json'));
    const hygieneReport = readJsonSafe(path.join(pulseDir, 'hygiene_report.json'));
    const ood5Pool = readJsonSafe(path.join(pulseDir, 'ood5_pool.json'));

    switch (pathname) {
      case '/api/v3/bench/health': {
        return sendJson(res, 200, {
          ok: true,
          service: 'motionarena-bench-v3',
          leaderboard_available: Boolean(lb),
          probe3_available: Boolean(probe3),
          pulse_available: Boolean(pulseReport || hygieneReport || ood5Pool),
          verified_models_count: lb?.verified_models_count ?? 0,
          harness_cells_count: lb?.harness_matrix?.total_cells ?? 0,
          total_live_calls: lb?.total_live_calls ?? 0,
          privacy_clean: lb?.contamination_audit?.privacy_clean ?? true,
        }, headOnly);
      }

      case '/api/v3/bench/leaderboard': {
        if (!lb) {
          return sendJson(res, 200, {
            ok: true,
            status: 'pending_build',
            schema: 'motionarena.v3_leaderboard.v1',
            official_main_board: [],
            verified_models_count: 0,
          }, headOnly);
        }
        return sendJson(res, 200, lb, headOnly);
      }

      case '/api/v3/bench/core6': {
        return sendJson(res, 200, {
          schema: lb?.schema ?? 'motionarena.v3_leaderboard.v1',
          generated_at: lb?.generated_at ?? null,
          core6_games: lb?.core6_games ?? [],
          probe3_decision: lb?.probe3_decision ?? probe3 ?? { status: 'pending', available: false },
          official_main_board: lb?.official_main_board ?? [],
          verified_models: lb?.verified_models ?? lb?.verified_models_count ?? 0,
          verified_models_count: lb?.verified_models_count ?? 0,
          contamination_audit: lb?.contamination_audit ?? null,
        }, headOnly);
      }

      case '/api/v3/bench/ood5': {
        return sendJson(res, 200, {
          ...(lb?.ood5_sub_board || {
            month_seed: ood5Pool?.month_seed ?? null,
            rotation_policy: 'monthly_cryptographic_seed_zero_core6_overlap',
            games: ood5Pool?.games ?? ood5Pool?.selected ?? [],
            entries: [],
            isolated_from_core6: true,
          }),
          pool_available: Boolean(ood5Pool),
        }, headOnly);
      }

      case '/api/v3/bench/harness-matrix': {
        return sendJson(res, 200, lb?.harness_matrix ?? {
          games: [],
          harnesses: [],
          anchors: [],
          total_cells: 0,
          cells: [],
        }, headOnly);
      }

      case '/api/v3/bench/pareto': {
        return sendJson(res, 200, lb?.pareto_3d ?? {
          axes: {},
          points: [],
          frontier: [],
        }, headOnly);
      }

      case '/api/v3/bench/byok': {
        return sendJson(res, 200, lb?.byok_community_ladder ?? {
          track: 'byok_community',
          iq_eligible: false,
          entries: [],
        }, headOnly);
      }

      case '/api/v3/bench/probe3': {
        return sendJson(
          res,
          200,
          probe3 || lb?.probe3_decision || { ok: true, available: false, status: 'pending' },
          headOnly,
        );
      }

      case '/api/v3/bench/pulse': {
        return sendJson(res, 200, {
          available: Boolean(pulseReport || hygieneReport || ood5Pool),
          pulse_report: pulseReport || lb?.pulse_summary?.pulse_report || null,
          hygiene_report: hygieneReport || lb?.pulse_summary?.hygiene_report || null,
          ood5_pool: ood5Pool || null,
        }, headOnly);
      }

      default:
        return sendJson(res, 404, { ok: false, error: 'not_found', path: pathname }, headOnly);
    }
  };
}
