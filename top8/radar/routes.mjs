import fs from 'node:fs';
import {
  evaluateHonestyReport,
  runBootstrapConvergence,
  buildCalibratedCohort,
} from './honesty-gating.mjs';
import {
  buildParetoSuite,
  buildRadarPayload,
} from './pareto-engine.mjs';
import {
  CLOCK_DEFAULTS,
  buildClockTelemetrySnapshot,
  evaluateAbDrift,
  runHangInjectionSimulation,
} from './dual-clock.mjs';

const ROUTE_PREFIX = '/api/top8/radar/';
const DEFAULT_LEADERBOARD_PATH = './benchmark/leaderboard.json';
const MAX_BODY_BYTES = 64 * 1024;
const VALID_TIERS = new Set(['all', 'fast_low', 'balanced_high', 'max_persistent']);
const VALID_PARETO_VIEWS = new Set(['all', 'cost', 'time', 'cost_x_time2']);
const VALID_COHORTS = new Set(['live', 'calibrated']);
const JSON_HEADERS = Object.freeze({
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
});

function parseRequestUrl(req, urlArg) {
  if (urlArg instanceof URL) {
    return urlArg;
  }
  const raw = typeof urlArg === 'string' && urlArg.length > 0
    ? urlArg
    : (typeof req?.url === 'string' && req.url.length > 0 ? req.url : '/');
  try {
    return new URL(raw, 'http://127.0.0.1');
  } catch {
    return new URL('/', 'http://127.0.0.1');
  }
}

function sendJson(res, statusCode, payload, extraHeaders = null) {
  const body = JSON.stringify(payload);
  const headers = extraHeaders ? { ...JSON_HEADERS, ...extraHeaders } : JSON_HEADERS;
  if (typeof res.writeHead === 'function') {
    res.writeHead(statusCode, headers);
  } else {
    res.statusCode = statusCode;
    if (typeof res.setHeader === 'function') {
      for (const [k, v] of Object.entries(headers)) {
        res.setHeader(k, v);
      }
    }
  }
  res.end(body);
}

function sendNoContent(res, extraHeaders = null) {
  const headers = {
    'Cache-Control': 'no-store',
    Allow: 'GET, POST, OPTIONS',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...(extraHeaders || {}),
  };
  if (typeof res.writeHead === 'function') {
    res.writeHead(204, headers);
  } else {
    res.statusCode = 204;
    if (typeof res.setHeader === 'function') {
      for (const [k, v] of Object.entries(headers)) {
        res.setHeader(k, v);
      }
    }
  }
  res.end();
}

function parseBoolParam(raw, defaultValue = true) {
  if (raw === null || raw === undefined || raw === '') return defaultValue;
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === '1' || normalized === 'true' || normalized === 'yes') return true;
  if (normalized === '0' || normalized === 'false' || normalized === 'no') return false;
  return null;
}

function parseNumberParam(raw, { min = -Infinity, max = Infinity, integer = false } = {}) {
  if (raw === null || raw === undefined || raw === '') return { present: false, value: undefined };
  const num = Number(raw);
  if (!Number.isFinite(num)) return { present: true, error: `Invalid numeric value: ${raw}` };
  if (integer && !Number.isInteger(num)) {
    return { present: true, error: `Expected integer value: ${raw}` };
  }
  if (num < min || num > max) {
    return { present: true, error: `Value ${num} out of allowed range [${min}, ${max}]` };
  }
  return { present: true, value: num };
}

function clampInt(raw, defaultValue, min, max) {
  if (raw === null || raw === undefined || raw === '') return { value: defaultValue };
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return { error: `Invalid numeric value: ${raw}` };
  }
  const rounded = Math.trunc(num);
  return { value: Math.max(min, Math.min(max, rounded)) };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

class PayloadTooLargeError extends Error {
  constructor() {
    super(`Request body exceeds ${MAX_BODY_BYTES} bytes`);
    this.statusCode = 413;
    this.code = 'PAYLOAD_TOO_LARGE';
  }
}

class InvalidJsonError extends Error {
  constructor(message) {
    super(message);
    this.statusCode = 400;
    this.code = 'INVALID_JSON';
  }
}

async function readJsonBody(req) {
  if (typeof req?.on !== 'function') {
    if (req?.body === undefined || req?.body === null) {
      throw new InvalidJsonError('Missing JSON request body');
    }
    if (isPlainObject(req.body)) {
      const byteLen = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
      if (byteLen > MAX_BODY_BYTES) throw new PayloadTooLargeError();
      return req.body;
    }
    const rawBuf = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(String(req.body), 'utf8');
    if (rawBuf.length > MAX_BODY_BYTES) throw new PayloadTooLargeError();
    try {
      const parsed = JSON.parse(rawBuf.toString('utf8'));
      if (!isPlainObject(parsed)) throw new InvalidJsonError('JSON body must be an object');
      return parsed;
    } catch (err) {
      if (err instanceof InvalidJsonError) throw err;
      throw new InvalidJsonError('Malformed JSON body');
    }
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        if (typeof req.destroy === 'function') {
          try { req.destroy(); } catch { /* ignore */ }
        }
        fail(new PayloadTooLargeError());
        return;
      }
      chunks.push(buf);
    });

    req.on('error', (err) => {
      fail(new InvalidJsonError(err?.message || 'Failed to read request body'));
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (chunks.length === 0) {
        reject(new InvalidJsonError('Empty JSON request body'));
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const parsed = JSON.parse(text);
        if (!isPlainObject(parsed)) {
          reject(new InvalidJsonError('JSON body must be an object'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new InvalidJsonError('Malformed JSON body'));
      }
    });
  });
}

function createLeaderboardLoader(ctx) {
  if (ctx.leaderboard !== undefined && ctx.leaderboard !== null) {
    return () => ctx.leaderboard;
  }

  const leaderboardPath = ctx.leaderboardPath || DEFAULT_LEADERBOARD_PATH;
  let cached = null;
  let cachedMtimeMs = -1;
  let cachedSize = -1;

  return () => {
    const stat = fs.statSync(leaderboardPath);
    if (cached && stat.mtimeMs === cachedMtimeMs && stat.size === cachedSize) {
      return cached;
    }
    const raw = fs.readFileSync(leaderboardPath, 'utf8');
    const parsed = JSON.parse(raw);
    cached = parsed;
    cachedMtimeMs = stat.mtimeMs;
    cachedSize = stat.size;
    return cached;
  };
}

function filterParetoViewByTier(viewObj, tier) {
  if (!viewObj || tier === 'all') return viewObj;
  const points = Array.isArray(viewObj.points)
    ? viewObj.points.filter((p) => p.tier === tier)
    : [];
  const allowedIds = new Set(points.map((p) => p.point_id));
  const frontierPoints = Array.isArray(viewObj.frontier_points)
    ? viewObj.frontier_points.filter((p) => allowedIds.has(p.point_id))
    : points.filter((p) => p.pareto_optimal);
  const frontierIds = Array.isArray(viewObj.frontier_ids)
    ? viewObj.frontier_ids.filter((id) => allowedIds.has(id))
    : frontierPoints.map((p) => p.point_id);
  const excludedMissing = Array.isArray(viewObj.excluded_missing_telemetry_ids)
    ? viewObj.excluded_missing_telemetry_ids.filter((id) => allowedIds.has(id))
    : [];
  const dominatedBy = {};
  if (viewObj.dominated_by && typeof viewObj.dominated_by === 'object') {
    for (const [k, v] of Object.entries(viewObj.dominated_by)) {
      if (allowedIds.has(k)) {
        dominatedBy[k] = v;
      }
    }
  }
  return {
    ...viewObj,
    tier_filter: tier,
    frontier_ids: frontierIds,
    frontier_points: frontierPoints,
    points,
    dominated_by: dominatedBy,
    excluded_missing_telemetry_ids: excludedMissing,
  };
}

function buildHonestyOptions(searchParams) {
  const maxRd = parseNumberParam(searchParams.get('max_rd'), { min: 1, max: 350 });
  if (maxRd.error) return { error: `max_rd: ${maxRd.error}` };

  const minMatches = parseNumberParam(searchParams.get('min_matches'), {
    min: 1,
    max: 10000,
    integer: true,
  });
  if (minMatches.error) return { error: `min_matches: ${minMatches.error}` };

  const maxGameWeight = parseNumberParam(searchParams.get('max_game_weight'), {
    min: 0.01,
    max: 1,
  });
  if (maxGameWeight.error) return { error: `max_game_weight: ${maxGameWeight.error}` };

  const opts = {};
  if (maxRd.present) opts.max_rd = maxRd.value;
  if (minMatches.present) opts.min_matches = minMatches.value;
  if (maxGameWeight.present) opts.max_game_weight = maxGameWeight.value;
  return { opts };
}

export function createTop8Routes(ctx = {}) {
  const loadLeaderboard = createLeaderboardLoader(ctx);

  return async function handleTop8RadarRoutes(req, res, urlArg) {
    const parsedUrl = parseRequestUrl(req, urlArg);
    const pathname = parsedUrl.pathname;

    if (!pathname.startsWith(ROUTE_PREFIX)) {
      return false;
    }

    const method = String(req?.method || 'GET').toUpperCase();
    const subPath = pathname.slice(ROUTE_PREFIX.length);
    const searchParams = parsedUrl.searchParams;

    if (method === 'OPTIONS') {
      sendNoContent(res);
      return true;
    }

    try {
      if (subPath === 'health') {
        if (method !== 'GET') {
          sendJson(
            res,
            405,
            { ok: false, error: 'METHOD_NOT_ALLOWED', method, path: pathname },
            { Allow: 'GET, OPTIONS' },
          );
          return true;
        }
        sendJson(res, 200, {
          ok: true,
          slice: 'radar',
          version: '1.0.0',
          routes_prefix: '/api/top8/radar/*',
        });
        return true;
      }

      if (subPath === 'clocks/ab-check') {
        if (method !== 'POST') {
          sendJson(
            res,
            405,
            { ok: false, error: 'METHOD_NOT_ALLOWED', method, path: pathname },
            { Allow: 'POST, OPTIONS' },
          );
          return true;
        }
        let body;
        try {
          body = await readJsonBody(req);
        } catch (err) {
          sendJson(res, err.statusCode || 400, {
            ok: false,
            error: err.code || 'BAD_REQUEST',
            message: err.message,
          });
          return true;
        }
        if (!isPlainObject(body.variantA) || !isPlainObject(body.variantB)) {
          sendJson(res, 400, {
            ok: false,
            error: 'MISSING_VARIANTS',
            message: 'Request body must include object fields variantA and variantB',
          });
          return true;
        }
        const thresholds = body.thresholds === undefined ? {} : body.thresholds;
        if (!isPlainObject(thresholds)) {
          sendJson(res, 400, {
            ok: false,
            error: 'INVALID_THRESHOLDS',
            message: 'thresholds must be an object when provided',
          });
          return true;
        }
        const result = evaluateAbDrift(body.variantA, body.variantB, thresholds);
        sendJson(res, 200, result);
        return true;
      }

      if (subPath === 'honesty') {
        if (method !== 'GET') {
          sendJson(
            res,
            405,
            { ok: false, error: 'METHOD_NOT_ALLOWED', method, path: pathname },
            { Allow: 'GET, OPTIONS' },
          );
          return true;
        }
        const { opts, error } = buildHonestyOptions(searchParams);
        if (error) {
          sendJson(res, 400, { ok: false, error: 'INVALID_QUERY', message: error });
          return true;
        }
        const lb = loadLeaderboard();
        const honesty = evaluateHonestyReport(lb, opts);
        sendJson(res, 200, honesty);
        return true;
      }

      if (subPath === 'leaderboard') {
        if (method !== 'GET') {
          sendJson(
            res,
            405,
            { ok: false, error: 'METHOD_NOT_ALLOWED', method, path: pathname },
            { Allow: 'GET, OPTIONS' },
          );
          return true;
        }
        const includeUnranked = parseBoolParam(searchParams.get('include_unranked'), true);
        if (includeUnranked === null) {
          sendJson(res, 400, {
            ok: false,
            error: 'INVALID_QUERY',
            message: 'include_unranked must be 1|0|true|false',
          });
          return true;
        }
        const includeSmallSample = parseBoolParam(searchParams.get('include_small_sample'), true);
        if (includeSmallSample === null) {
          sendJson(res, 400, {
            ok: false,
            error: 'INVALID_QUERY',
            message: 'include_small_sample must be 1|0|true|false',
          });
          return true;
        }
        const tier = String(searchParams.get('tier') || 'all').trim();
        if (!VALID_TIERS.has(tier)) {
          sendJson(res, 400, {
            ok: false,
            error: 'INVALID_QUERY',
            message: `tier must be one of: ${Array.from(VALID_TIERS).join(', ')}`,
          });
          return true;
        }

        const lb = loadLeaderboard();
        const honesty = evaluateHonestyReport(lb);
        const pareto = buildParetoSuite(lb, honesty);
        const matrixByModel = new Map(
          (Array.isArray(pareto?.models_matrix) ? pareto.models_matrix : [])
            .map((row) => [row.model_id, row]),
        );

        const models = Array.isArray(honesty?.models) ? honesty.models : [];
        const rows = models
          .filter((m) => {
            const status = m.honesty_status || m.sample_bucket;
            if (!includeUnranked && status === 'unranked') return false;
            if (!includeSmallSample && status === 'small_sample') return false;
            return true;
          })
          .map((m) => {
            const matrixRow = matrixByModel.get(m.model_id) || null;
            const tierPoint = tier !== 'all' ? (matrixRow?.tiers?.[tier] || null) : null;
            return {
              ...m,
              tiers: matrixRow?.tiers || null,
              sparkline: matrixRow?.sparkline || null,
              selected_tier: tier,
              selected_tier_point: tierPoint,
            };
          });

        sendJson(res, 200, {
          ok: true,
          schema: 'motionarena.radar.leaderboard.v1',
          generated_at: honesty?.generated_at || new Date().toISOString(),
          filters: {
            include_unranked: includeUnranked,
            include_small_sample: includeSmallSample,
            tier,
          },
          thresholds: honesty?.thresholds || null,
          summary: honesty?.summary || null,
          weight_cap: honesty?.weight_cap || null,
          total_rows: rows.length,
          rows,
        });
        return true;
      }

      if (subPath === 'pareto') {
        if (method !== 'GET') {
          sendJson(
            res,
            405,
            { ok: false, error: 'METHOD_NOT_ALLOWED', method, path: pathname },
            { Allow: 'GET, OPTIONS' },
          );
          return true;
        }
        const view = String(searchParams.get('view') || 'all').trim();
        if (!VALID_PARETO_VIEWS.has(view)) {
          sendJson(res, 400, {
            ok: false,
            error: 'INVALID_QUERY',
            message: `view must be one of: ${Array.from(VALID_PARETO_VIEWS).join(', ')}`,
          });
          return true;
        }
        const tier = String(searchParams.get('tier') || 'all').trim();
        if (!VALID_TIERS.has(tier)) {
          sendJson(res, 400, {
            ok: false,
            error: 'INVALID_QUERY',
            message: `tier must be one of: ${Array.from(VALID_TIERS).join(', ')}`,
          });
          return true;
        }

        const lb = loadLeaderboard();
        const honesty = evaluateHonestyReport(lb);
        const pareto = buildParetoSuite(lb, honesty);
        const rawViews = pareto?.views || {};
        const viewKeys = view === 'all' ? ['cost', 'time', 'cost_x_time2'] : [view];
        const filteredViews = {};
        for (const key of viewKeys) {
          filteredViews[key] = filterParetoViewByTier(rawViews[key], tier);
        }

        const matrix = Array.isArray(pareto?.models_matrix)
          ? pareto.models_matrix.map((row) => (
            tier === 'all'
              ? row
              : {
                ...row,
                tiers: row.tiers?.[tier] ? { [tier]: row.tiers[tier] } : {},
              }
          ))
          : [];

        sendJson(res, 200, {
          ok: true,
          schema: 'motionarena.radar.pareto.v1',
          view,
          tier,
          views: filteredViews,
          ...(view !== 'all' ? { active_view: filteredViews[view] || null } : {}),
          models_matrix: matrix,
          default_featured_models: pareto?.default_featured_models || [],
          summary: pareto?.summary || null,
        });
        return true;
      }

      if (subPath === 'history') {
        if (method !== 'GET') {
          sendJson(
            res,
            405,
            { ok: false, error: 'METHOD_NOT_ALLOWED', method, path: pathname },
            { Allow: 'GET, OPTIONS' },
          );
          return true;
        }
        const lb = loadLeaderboard();
        const honesty = evaluateHonestyReport(lb);
        const history = Array.isArray(honesty?.rule_semver_history)
          ? honesty.rule_semver_history
          : [];
        const changePoints = history.filter((pt) => pt.is_rule_change || pt.hollow_dot);

        sendJson(res, 200, {
          ok: true,
          schema: 'motionarena.radar.history.v1',
          generated_at: honesty?.generated_at || new Date().toISOString(),
          count: history.length,
          change_point_count: changePoints.length,
          rule_semver_history: history,
          change_points: changePoints,
        });
        return true;
      }

      if (subPath === 'bootstrap') {
        if (method !== 'GET') {
          sendJson(
            res,
            405,
            { ok: false, error: 'METHOD_NOT_ALLOWED', method, path: pathname },
            { Allow: 'GET, OPTIONS' },
          );
          return true;
        }
        const cohort = String(searchParams.get('cohort') || 'live').trim();
        if (!VALID_COHORTS.has(cohort)) {
          sendJson(res, 400, {
            ok: false,
            error: 'INVALID_QUERY',
            message: `cohort must be one of: ${Array.from(VALID_COHORTS).join(', ')}`,
          });
          return true;
        }
        const iterParsed = clampInt(searchParams.get('iterations'), 1000, 100, 5000);
        if (iterParsed.error) {
          sendJson(res, 400, { ok: false, error: 'INVALID_QUERY', message: `iterations: ${iterParsed.error}` });
          return true;
        }
        const seedParsed = parseNumberParam(searchParams.get('seed'), {
          min: 0,
          max: 0xFFFFFFFF,
          integer: true,
        });
        if (seedParsed.error) {
          sendJson(res, 400, { ok: false, error: 'INVALID_QUERY', message: `seed: ${seedParsed.error}` });
          return true;
        }

        const iterations = iterParsed.value;
        const seed = seedParsed.present ? seedParsed.value : 20261226;

        let report;
        if (cohort === 'calibrated') {
          const calibrated = buildCalibratedCohort({ seed });
          report = runBootstrapConvergence(calibrated.entries, {
            iterations,
            seed,
            matchOutcomes: calibrated.matchOutcomes,
          });
        } else {
          const lb = loadLeaderboard();
          const entries = Array.isArray(lb?.leaderboard) ? lb.leaderboard : [];
          const rawMatches = Array.isArray(lb?.matches) ? lb.matches : [];
          const crossModelMatches = rawMatches.filter((m) => !m?.track || m.track === 'cross-model');
          report = runBootstrapConvergence(entries, {
            iterations,
            seed,
            matchOutcomes: crossModelMatches.length > 0 ? crossModelMatches : null,
          });
        }

        sendJson(res, 200, {
          ok: true,
          schema: 'motionarena.radar.bootstrap.v1',
          cohort,
          ...report,
        });
        return true;
      }

      if (subPath === 'clocks') {
        if (method !== 'GET') {
          sendJson(
            res,
            405,
            { ok: false, error: 'METHOD_NOT_ALLOWED', method, path: pathname },
            { Allow: 'GET, OPTIONS' },
          );
          return true;
        }
        const lb = loadLeaderboard();
        const snapshot = buildClockTelemetrySnapshot(lb);
        const includeHangSim = searchParams.get('hang_sim') === '1';
        const payload = {
          ok: true,
          clock_defaults: CLOCK_DEFAULTS,
          ...(isPlainObject(snapshot) ? snapshot : { snapshot }),
        };
        if (includeHangSim) {
          payload.hang_simulation = await runHangInjectionSimulation();
        }
        sendJson(res, 200, payload);
        return true;
      }

      if (subPath === 'bundle') {
        if (method !== 'GET') {
          sendJson(
            res,
            405,
            { ok: false, error: 'METHOD_NOT_ALLOWED', method, path: pathname },
            { Allow: 'GET, OPTIONS' },
          );
          return true;
        }
        const lb = loadLeaderboard();
        const honesty = evaluateHonestyReport(lb);
        const clockSnapshot = buildClockTelemetrySnapshot(lb);
        const payload = buildRadarPayload(lb, honesty, clockSnapshot);
        sendJson(res, 200, payload);
        return true;
      }

      sendJson(res, 404, {
        ok: false,
        error: 'NOT_FOUND',
        path: pathname,
      });
      return true;
    } catch (err) {
      const code = err?.code === 'ENOENT' ? 503 : (err?.statusCode || 500);
      sendJson(res, code, {
        ok: false,
        error: err?.code || 'INTERNAL_ERROR',
        message: err?.message || String(err),
      });
      return true;
    }
  };
}
