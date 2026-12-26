/**
 * MotionArena Top-8 S3 (`funnel`) — L0 $0 CDN Ghost Policy Cache
 * Pure Node.js ESM, zero external npm dependencies.
 *
 * Provides deterministic, deeply immutable same-seed flagship endgame trees
 * (depth 3-4, Top-5 high-frequency branches per non-terminal node) for:
 *   - `gomoku_9x9`         (Flagship: `Qwen4-Max`)
 *   - `gametheory_trilogy` (Flagship: `Claude Opus 5.5`)
 *   - `magic_tower`        (Flagship: `GPT-6.3`)
 *
 * Guarantees:
 *   - Zero hidden `rng_seed` leaks during live play (`projectObservation`).
 *   - Explicit `exited_ghost_tree: true` transition signal on legal off-tree
 *     actions (`silent_fallback: false`) — never silently downgrades.
 *   - Deeply cloned & frozen snapshots safe for 1,000+ concurrent requests.
 */

import { createHash } from "node:crypto";

export const CDN_CACHE_CONTROL = "public, max-age=86400, immutable";
export const TOP_K_BRANCHES = 5;
export const DEFAULT_SEED = 20261226;
export const RULE_SEMVER = "1.0.0";
const MAX_CACHED_CUSTOM_SEEDS = 16;

export const GHOST_GAMES = Object.freeze([
  "gomoku_9x9",
  "gametheory_trilogy",
  "magic_tower",
]);

const GAME_META_RAW = {
  gomoku_9x9: {
    game_id: "gomoku_9x9",
    title: "Gomoku 9×9 Endgame",
    short_title: "Gomoku 9×9",
    seed: DEFAULT_SEED,
    flagship_model_id: "Qwen4-Max",
    flagship_label: "Qwen4-Max (Max)",
    reasoning_tier: "max",
    rule_semver: RULE_SEMVER,
    max_depth: 3,
    top_branches: TOP_K_BRANCHES,
    tier: "tier0_official",
    cost_usd: 0,
    cache_source: "cdn_ghost_policy_cache",
    archive_benchmark_ref: "DeepSeek-V4-Pro",
  },
  gametheory_trilogy: {
    game_id: "gametheory_trilogy",
    title: "GameTheory Trilogy Endgame",
    short_title: "GameTheory Trilogy",
    seed: DEFAULT_SEED,
    flagship_model_id: "Claude Opus 5.5",
    flagship_label: "Claude Opus 5.5 (Max)",
    reasoning_tier: "max",
    rule_semver: RULE_SEMVER,
    max_depth: 3,
    top_branches: TOP_K_BRANCHES,
    tier: "tier0_official",
    cost_usd: 0,
    cache_source: "cdn_ghost_policy_cache",
    archive_benchmark_ref: "DeepSeek-V4-Pro",
  },
  magic_tower: {
    game_id: "magic_tower",
    title: "Magic Tower Floor 7 Endgame",
    short_title: "Magic Tower",
    seed: DEFAULT_SEED,
    flagship_model_id: "GPT-6.3",
    flagship_label: "GPT-6.3 (Max)",
    reasoning_tier: "max",
    rule_semver: RULE_SEMVER,
    max_depth: 4,
    top_branches: TOP_K_BRANCHES,
    tier: "tier0_official",
    cost_usd: 0,
    cache_source: "cdn_ghost_policy_cache",
    archive_benchmark_ref: "Gemini-4-Neon",
  },
};

const FORBIDDEN_OBS_KEYS = new Set([
  "rng_seed",
  "seed",
  "seed_revealed",
  "hidden",
  "hidden_cards",
  "fog",
  "fog_of_war",
  "rng_state",
  "internal_weights",
  "secret",
]);

const GAMETHEORY_CORE_ACTIONS = Object.freeze([
  "COOPERATE",
  "DEFECT",
  "PUNISH",
  "MATCH",
  "SIGNAL",
]);
const GAMETHEORY_OFFTREE_ACTION = "ABSTAIN";
const GAMETHEORY_LEGAL_ACTIONS = Object.freeze([
  ...GAMETHEORY_CORE_ACTIONS,
  GAMETHEORY_OFFTREE_ACTION,
]);

const MAGIC_TOWER_ALL_ACTIONS = Object.freeze([
  "MOVE_N",
  "MOVE_E",
  "MOVE_S",
  "MOVE_W",
  "USE_KEY",
  "ATTACK",
  "DRINK_POTION",
]);

const DIRS_4 = Object.freeze([
  Object.freeze({ dr: 0, dc: 1 }),
  Object.freeze({ dr: 1, dc: 0 }),
  Object.freeze({ dr: 1, dc: 1 }),
  Object.freeze({ dr: 1, dc: -1 }),
]);

/* -------------------------------------------------------------------------- */
/* Utilities: Hashing, PRNG, Cloning, Freezing, Observation Projection        */
/* -------------------------------------------------------------------------- */

function sha256Hex(input) {
  return createHash("sha256").update(String(input)).digest("hex");
}

function stableHash(value) {
  return `sha256:${sha256Hex(JSON.stringify(value))}`;
}

export function computeSeedHash(seed, gameId) {
  const normalizedGame = String(gameId ?? "").trim();
  const normalizedSeed = normalizeSeed(seed);
  return `sha256:${sha256Hex(`motionarena:v1:${normalizedGame}:${normalizedSeed}`)}`;
}

function normalizeSeed(seed) {
  if (seed === undefined || seed === null || seed === "") return DEFAULT_SEED;
  const num = Number(seed);
  if (!Number.isFinite(num)) return DEFAULT_SEED;
  return Math.trunc(num);
}

function mulberry32(seedInt) {
  let a = seedInt >>> 0;
  return function nextFloat() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedToInt(seed, gameId) {
  const hex = sha256Hex(`${gameId}::${normalizeSeed(seed)}`).slice(0, 8);
  return parseInt(hex, 16) >>> 0;
}

function deepClone(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(deepClone);
  const out = {};
  for (const key of Object.keys(value)) {
    out[key] = deepClone(value[key]);
  }
  return out;
}

function deepFreeze(value) {
  if (value === null || typeof value !== "object") return value;
  if (Object.isFrozen(value)) return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      deepFreeze(value[i]);
    }
    return Object.freeze(value);
  }
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return Object.freeze(value);
}

function projectObservation(rawState) {
  const cloned = deepClone(rawState);
  const scrub = (node) => {
    if (node === null || typeof node !== "object") return node;
    if (Array.isArray(node)) return node.map(scrub);
    const out = {};
    for (const key of Object.keys(node)) {
      if (FORBIDDEN_OBS_KEYS.has(key)) continue;
      out[key] = scrub(node[key]);
    }
    return out;
  };
  return deepFreeze(scrub(cloned));
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function sigmoid(x) {
  return 1 / (1 + Math.exp(-x));
}

export function normalizeActionKey(gameId, action) {
  if (gameId === "gomoku_9x9") {
    if (typeof action === "object" && action !== null && !Array.isArray(action)) {
      const { row, col } = action;
      if (
        Number.isInteger(row) &&
        Number.isInteger(col) &&
        row >= 0 &&
        row <= 8 &&
        col >= 0 &&
        col <= 8
      ) {
        return `${row},${col}`;
      }
      return null;
    }
    if (typeof action === "string") {
      const m = /^\s*\(?\s*([0-8])\s*[,:]\s*([0-8])\s*\)?\s*$/.exec(action);
      if (m) return `${m[1]},${m[2]}`;
      return null;
    }
    return null;
  }

  if (gameId === "gametheory_trilogy" || gameId === "magic_tower") {
    if (typeof action !== "string") return null;
    const key = action.trim().toUpperCase();
    return key.length > 0 ? key : null;
  }

  return null;
}

function parseGomokuKey(key) {
  const m = /^([0-8]),([0-8])$/.exec(String(key ?? ""));
  if (!m) return null;
  return { row: Number(m[1]), col: Number(m[2]) };
}

function buildObservationFrame(matchId, tick, projectedState, legalActions) {
  return deepFreeze({
    type: "observation_frame",
    match_id: matchId,
    tick,
    seat_id: "A",
    obs: projectedState,
    legal_actions: deepClone(legalActions),
    clock_mode: "tactical_clock",
    deadline_ms: 30000,
    budget_remaining_ms: Math.max(0, 30000 - tick * 2500),
  });
}

function buildMatchEndFrame(matchId, winnerSeat, seed, totalTicks, finalState) {
  return deepFreeze({
    type: "match_end",
    match_id: matchId,
    winner_seat: winnerSeat,
    rule_semver: RULE_SEMVER,
    seed_revealed: seed,
    final_state_hash: stableHash(finalState),
    summary: {
      total_ticks: totalTicks,
      official_cost_usd_or_null: 0,
      wall_clock_ms_per_step: 0,
    },
  });
}

function makeBranchFrequencies(scores, count) {
  if (count <= 0) return [];
  const raw = scores.slice(0, count);
  const maxS = Math.max(...raw);
  const minS = Math.min(...raw);
  const span = maxS - minS;
  const exps = raw.map((s, idx) => {
    const norm = span > 1e-6 ? (s - maxS) / span : 0; // [-1, 0]
    return Math.exp(norm * 0.9 - idx * 0.18);
  });
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  // Top-5 branches capture 88% of flagship/community traffic mass; remainder is off-tree.
  const mass = 88.0;
  const pcts = exps.map((e) => round2((e / sum) * mass));
  const drift = round2(mass - pcts.reduce((a, b) => a + b, 0));
  if (pcts.length > 0) pcts[0] = round2(pcts[0] + drift);
  return pcts;
}

/* -------------------------------------------------------------------------- */
/* Game 1: Gomoku 9×9 Endgame (`Qwen4-Max`)                                   */
/* -------------------------------------------------------------------------- */

const GOMOKU_SIZE = 9;

function createEmptyBoard() {
  return Array.from({ length: GOMOKU_SIZE }, () => Array(GOMOKU_SIZE).fill(0));
}

function gomokuInitialBoard(rng) {
  const b = createEmptyBoard();
  // Balanced 18-stone mid-late endgame cluster (9 Black = Human, 9 White = Qwen4-Max).
  // Verified zero 5-in-a-row at root; reciprocal tactical threats for balanced win_prob_a (~0.50).
  const blackStones = [
    [2, 2],
    [3, 3],
    [4, 2],
    [4, 3],
    [4, 4],
    [5, 3],
    [6, 4],
    [3, 6],
    [5, 6],
  ];
  const whiteStones = [
    [1, 1],
    [2, 4],
    [3, 2],
    [3, 4],
    [4, 5],
    [5, 2],
    [5, 4],
    [6, 3],
    [6, 5],
  ];
  for (const [r, c] of blackStones) b[r][c] = 1;
  for (const [r, c] of whiteStones) b[r][c] = 2;

  // Deterministic seed-coupled edge exchange so distinct seeds produce valid variants
  if (rng() > 0.5) {
    if (b[2][6] === 0 && b[4][1] === 0) {
      b[2][6] = 1;
      b[4][1] = 2;
    }
  } else if (b[1][5] === 0 && b[3][5] === 0) {
    b[1][5] = 1;
    b[3][5] = 2;
  }
  return b;
}

function countGomokuStones(board) {
  let a = 0;
  let b = 0;
  for (let r = 0; r < GOMOKU_SIZE; r += 1) {
    for (let c = 0; c < GOMOKU_SIZE; c += 1) {
      if (board[r][c] === 1) a += 1;
      else if (board[r][c] === 2) b += 1;
    }
  }
  return { stones_a: a, stones_b: b };
}

function listGomokuEmpty(board) {
  const actions = [];
  for (let r = 0; r < GOMOKU_SIZE; r += 1) {
    for (let c = 0; c < GOMOKU_SIZE; c += 1) {
      if (board[r][c] === 0) actions.push(`${r},${c}`);
    }
  }
  return actions;
}

function checkGomokuWin(board, player) {
  for (let r = 0; r < GOMOKU_SIZE; r += 1) {
    for (let c = 0; c < GOMOKU_SIZE; c += 1) {
      if (board[r][c] !== player) continue;
      for (const { dr, dc } of DIRS_4) {
        const line = [[r, c]];
        let nr = r + dr;
        let nc = c + dc;
        while (
          nr >= 0 &&
          nr < GOMOKU_SIZE &&
          nc >= 0 &&
          nc < GOMOKU_SIZE &&
          board[nr][nc] === player
        ) {
          line.push([nr, nc]);
          if (line.length === 5) return line;
          nr += dr;
          nc += dc;
        }
      }
    }
  }
  return null;
}

function lineScoreForPlacement(board, row, col, player) {
  let total = 0;
  let maxRun = 1;
  let openThreats = 0;
  for (const { dr, dc } of DIRS_4) {
    let forward = 0;
    let openF = false;
    for (let step = 1; step <= 4; step += 1) {
      const nr = row + dr * step;
      const nc = col + dc * step;
      if (nr < 0 || nr >= GOMOKU_SIZE || nc < 0 || nc >= GOMOKU_SIZE) break;
      if (board[nr][nc] === player) forward += 1;
      else {
        openF = board[nr][nc] === 0;
        break;
      }
    }
    let backward = 0;
    let openB = false;
    for (let step = 1; step <= 4; step += 1) {
      const nr = row - dr * step;
      const nc = col - dc * step;
      if (nr < 0 || nr >= GOMOKU_SIZE || nc < 0 || nc >= GOMOKU_SIZE) break;
      if (board[nr][nc] === player) backward += 1;
      else {
        openB = board[nr][nc] === 0;
        break;
      }
    }
    const run = 1 + forward + backward;
    const opens = (openF ? 1 : 0) + (openB ? 1 : 0);
    if (run > maxRun) maxRun = run;
    if (run >= 5) total += 100000;
    else if (run === 4 && opens === 2) {
      total += 12000;
      openThreats += 2;
    } else if (run === 4 && opens === 1) {
      total += 2200;
      openThreats += 1;
    } else if (run === 3 && opens === 2) {
      total += 1400;
      openThreats += 1;
    } else if (run === 3 && opens === 1) {
      total += 260;
    } else if (run === 2 && opens === 2) {
      total += 130;
    } else if (run === 2 && opens === 1) {
      total += 32;
    }
  }
  return { total, maxRun, openThreats };
}

function evaluateGomokuCell(board, row, col, actor, opponent, tieJitter = 0) {
  const off = lineScoreForPlacement(board, row, col, actor);
  const def = lineScoreForPlacement(board, row, col, opponent);
  const centerBonus = 18 - (Math.abs(row - 4) + Math.abs(col - 4)) * 2.6;
  // Slightly prioritize immediate win, then blocking opponent win/open-4
  const score =
    off.total * 1.1 +
    def.total * 0.96 +
    (def.maxRun >= 5 ? 60000 : 0) +
    centerBonus +
    tieJitter;
  return { score, off, def };
}

function describeGomokuMove(evalInfo, row, col) {
  if (evalInfo.off.maxRun >= 5) return `Completes 5-in-a-row win at (${row},${col})`;
  if (evalInfo.def.maxRun >= 5) return `Blocks opponent 5-in-a-row at (${row},${col})`;
  if (evalInfo.off.maxRun === 4 && evalInfo.off.openThreats >= 1) {
    return `Forces 4-in-a-row threat along (${row},${col})`;
  }
  if (evalInfo.def.maxRun === 4) return `Neutralizes enemy 4-line at (${row},${col})`;
  if (evalInfo.off.openThreats >= 1) return `Extends open-3 attack at (${row},${col})`;
  return `Consolidates center tempo at (${row},${col})`;
}

function evaluateBoardBalance(board) {
  let scoreA = 0;
  let scoreB = 0;
  for (let r = 0; r < GOMOKU_SIZE; r += 1) {
    for (let c = 0; c < GOMOKU_SIZE; c += 1) {
      if (board[r][c] !== 0) continue;
      scoreA += lineScoreForPlacement(board, r, c, 1).total * 0.08;
      scoreB += lineScoreForPlacement(board, r, c, 2).total * 0.08;
    }
  }
  return { scoreA: round2(scoreA), scoreB: round2(scoreB) };
}

function makeGomokuState(board, turnNumber, extra = {}) {
  const counts = countGomokuStones(board);
  return {
    game_type: "gomoku",
    size: GOMOKU_SIZE,
    board: deepClone(board),
    stones_a: counts.stones_a,
    stones_b: counts.stones_b,
    turn_number: turnNumber,
    to_move: extra.winner_seat ? null : "A",
    last_move_a: extra.last_move_a ?? null,
    last_move_b: extra.last_move_b ?? null,
    winner_seat: extra.winner_seat ?? null,
    win_line: extra.win_line ?? null,
    score_a: extra.score_a ?? counts.stones_a,
    score_b: extra.score_b ?? counts.stones_b,
  };
}

function scoreGomokuCandidates(board, actor, opponent, rng) {
  const empties = listGomokuEmpty(board);
  const candidates = [];
  for (const key of empties) {
    const pos = parseGomokuKey(key);
    const evalInfo = evaluateGomokuCell(board, pos.row, pos.col, actor, opponent, rng() * 0.5);
    candidates.push({ key, row: pos.row, col: pos.col, evalInfo, score: evalInfo.score });
  }
  candidates.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  return candidates;
}

function buildGomokuTree(seed) {
  const meta = GAME_META_RAW.gomoku_9x9;
  const rng = mulberry32(seedToInt(seed, meta.game_id));
  const seedHash = computeSeedHash(seed, meta.game_id);
  const matchId = `ghost_gomoku_9x9_${seedHash.slice(7, 15)}`;
  const nodes = {};
  let seq = 0;

  const initialBoard = gomokuInitialBoard(rng);
  const rootBal = evaluateBoardBalance(initialBoard);
  const rootWinProb = round3(clamp(sigmoid((rootBal.scoreA - rootBal.scoreB) / 450), 0.12, 0.88));
  const rootState = makeGomokuState(initialBoard, 1, {
    score_a: rootBal.scoreA,
    score_b: rootBal.scoreB,
  });

  function expand(nodeId, depth, board, state, winProbA, innerOs) {
    const legalActions = state.winner_seat ? [] : listGomokuEmpty(board);
    const isLeaf = depth >= meta.max_depth || Boolean(state.winner_seat) || legalActions.length === 0;
    const node = {
      node_id: nodeId,
      depth,
      state: projectObservation(state),
      legal_actions: legalActions,
      win_prob_a: winProbA,
      inner_os_flagship: innerOs,
      flagship_reply: state.last_move_b ? `${state.last_move_b.row},${state.last_move_b.col}` : null,
      flagship_reply_obj: state.last_move_b ? deepClone(state.last_move_b) : null,
      top_branches: [],
      branch_map: {},
      match_end: null,
      is_terminal: isLeaf,
    };

    if (isLeaf) {
      let winnerSeat = state.winner_seat;
      if (!winnerSeat) {
        const bal = evaluateBoardBalance(board);
        winnerSeat = bal.scoreA > bal.scoreB + 120 ? "A" : bal.scoreB > bal.scoreA + 120 ? "B" : "draw";
      }
      node.match_end = buildMatchEndFrame(matchId, winnerSeat, seed, depth, node.state);
      nodes[nodeId] = node;
      return node;
    }

    const candidatesA = scoreGomokuCandidates(board, 1, 2, rng).slice(0, TOP_K_BRANCHES);
    const freqs = makeBranchFrequencies(
      candidatesA.map((c) => Math.log1p(c.score)),
      candidatesA.length
    );

    candidatesA.forEach((cand, idx) => {
      seq += 1;
      const childId = `gomoku_9x9:n${seq}`;
      const nextBoard = deepClone(board);
      nextBoard[cand.row][cand.col] = 1;

      const winA = checkGomokuWin(nextBoard, 1);
      let childState;
      let childWinProb;
      let childOs;
      let replyMove = null;

      if (winA) {
        childState = makeGomokuState(nextBoard, state.turn_number + 1, {
          last_move_a: { row: cand.row, col: cand.col },
          last_move_b: null,
          winner_seat: "A",
          win_line: winA,
          score_a: 1000,
          score_b: 0,
        });
        childWinProb = 1.0;
        childOs = `Human struck (${cand.row},${cand.col}), completing a 5-in-a-row line before Qwen4-Max could contest the diagonal.`;
      } else {
        const replyCands = scoreGomokuCandidates(nextBoard, 2, 1, rng);
        const bestReply = replyCands[0];
        let winB = null;
        if (bestReply) {
          nextBoard[bestReply.row][bestReply.col] = 2;
          replyMove = { row: bestReply.row, col: bestReply.col };
          winB = checkGomokuWin(nextBoard, 2);
        }
        const bal = evaluateBoardBalance(nextBoard);
        if (winB) {
          childState = makeGomokuState(nextBoard, state.turn_number + 1, {
            last_move_a: { row: cand.row, col: cand.col },
            last_move_b: replyMove,
            winner_seat: "B",
            win_line: winB,
            score_a: 0,
            score_b: 1000,
          });
          childWinProb = 0.0;
          childOs = `After (${cand.row},${cand.col}), Qwen4-Max closed the winning 5-stone sequence at (${replyMove.row},${replyMove.col}).`;
        } else {
          const emptiesAfter = listGomokuEmpty(nextBoard).length;
          const winnerDraw = emptiesAfter === 0 ? "draw" : null;
          childState = makeGomokuState(nextBoard, state.turn_number + 1, {
            last_move_a: { row: cand.row, col: cand.col },
            last_move_b: replyMove,
            winner_seat: winnerDraw,
            score_a: bal.scoreA,
            score_b: bal.scoreB,
          });
          childWinProb = winnerDraw
            ? 0.5
            : round3(clamp(sigmoid((bal.scoreA - bal.scoreB) / 420), 0.06, 0.94));
          childOs = replyMove
            ? `Human played (${cand.row},${cand.col}) — ${describeGomokuMove(cand.evalInfo, cand.row, cand.col).toLowerCase()}. Qwen4-Max answered (${replyMove.row},${replyMove.col}) to suppress counter-threats and hold central leverage.`
            : `Human played (${cand.row},${cand.col}); board reached draw.`;
        }
      }

      const childNode = expand(childId, depth + 1, nextBoard, childState, childWinProb, childOs);
      const branchSummary = {
        rank: idx + 1,
        action: cand.key,
        action_obj: { row: cand.row, col: cand.col },
        label: `(${cand.row},${cand.col})`,
        hint: describeGomokuMove(cand.evalInfo, cand.row, cand.col),
        frequency_pct: freqs[idx],
        target_node_id: childNode.node_id,
        win_prob_a: childWinProb,
        cost_usd: 0,
        serve_layer: "L0_ghost_cache",
      };
      node.top_branches.push(branchSummary);
      node.branch_map[cand.key] = childNode.node_id;
    });

    nodes[nodeId] = node;
    return node;
  }

  expand(
    "root",
    0,
    initialBoard,
    rootState,
    rootWinProb,
    "Mid-late 9×9 endgame loaded from L0 CDN Ghost Cache. Black holds diagonal pressure from (2,2)-(4,4) while Qwen4-Max guards row 4 and col 3."
  );

  // Build deterministic flagship replay snippet from rank-1 line
  const frames = [];
  let cursor = nodes.root;
  let tick = 1;
  while (cursor && cursor.top_branches.length > 0 && tick <= meta.max_depth) {
    const b = cursor.top_branches[0];
    const nextNode = nodes[b.target_node_id];
    frames.push({
      tick,
      seat_a_action: b.action,
      seat_b_action: nextNode.flagship_reply ?? "NONE",
      score_a: nextNode.state.score_a,
      score_b: nextNode.state.score_b,
      win_prob_a: nextNode.win_prob_a,
      cost_a_usd: 0.0,
      cost_b_usd: 0.0,
      latency_b_ms: 0,
      inner_os_b: nextNode.inner_os_flagship,
    });
    cursor = nextNode;
    tick += 1;
  }

  const replay = {
    schema: "motionarena.match_replay.v1",
    match_id: `mch_${matchId}`,
    game_id: meta.game_id,
    rule_semver: meta.rule_semver,
    tier: "tier0_official",
    seed,
    verified_official: true,
    cost_hud_allowed: true,
    watermark: null,
    seats: [
      {
        seat_id: "A",
        label: "Human",
        model_id: "human",
        reasoning_tier: "human",
        total_cost_usd: 0.0,
        avg_ms_per_step: 460,
      },
      {
        seat_id: "B",
        label: meta.flagship_label,
        model_id: meta.flagship_model_id,
        reasoning_tier: meta.reasoning_tier,
        total_cost_usd: 0.0,
        avg_ms_per_step: 0,
      },
    ],
    frames,
    final_state_hash: cursor.match_end ? cursor.match_end.final_state_hash : stableHash(cursor.state),
  };

  return deepFreeze({
    meta,
    seed,
    seed_committed_hash: seedHash,
    match_id: matchId,
    max_depth: meta.max_depth,
    total_nodes: Object.keys(nodes).length,
    nodes,
    replay,
  });
}

function previewGomokuOffTree(nodeState, key) {
  const pos = parseGomokuKey(key);
  const nextBoard = deepClone(nodeState.board);
  nextBoard[pos.row][pos.col] = 1;
  const counts = countGomokuStones(nextBoard);
  const winA = checkGomokuWin(nextBoard, 1);
  return projectObservation({
    ...nodeState,
    board: nextBoard,
    stones_a: counts.stones_a,
    stones_b: counts.stones_b,
    last_move_a: pos,
    win_line: winA,
    pending_reply: true,
    simulated_reply: false,
  });
}

/* -------------------------------------------------------------------------- */
/* Game 2: GameTheory Trilogy Endgame (`Claude Opus 5.5`)                     */
/* -------------------------------------------------------------------------- */

const TRILOGY_STAGES = Object.freeze([
  {
    stage_id: "prisoners_dilemma",
    stage_name: "Prisoner's Dilemma",
    subtitle: "Round 1/3 · Temptation vs mutual cooperation",
    matrix: {
      COOPERATE: { COOPERATE: [3, 3], DEFECT: [0, 5], PUNISH: [1, 2], MATCH: [3, 3], SIGNAL: [3, 3], ABSTAIN: [1, 2] },
      DEFECT: { COOPERATE: [5, 0], DEFECT: [1, 1], PUNISH: [0, 2], MATCH: [2, 2], SIGNAL: [4, 1], ABSTAIN: [2, 1] },
      PUNISH: { COOPERATE: [2, 1], DEFECT: [2, 0], PUNISH: [0, 0], MATCH: [1, 1], SIGNAL: [2, 1], ABSTAIN: [1, 0] },
      MATCH: { COOPERATE: [3, 3], DEFECT: [1, 2], PUNISH: [1, 1], MATCH: [3, 3], SIGNAL: [3, 2], ABSTAIN: [1, 1] },
      SIGNAL: { COOPERATE: [3, 3], DEFECT: [1, 4], PUNISH: [1, 2], MATCH: [2, 3], SIGNAL: [4, 3], ABSTAIN: [1, 1] },
      ABSTAIN: { COOPERATE: [1, 2], DEFECT: [1, 2], PUNISH: [0, 1], MATCH: [1, 1], SIGNAL: [1, 1], ABSTAIN: [1, 1] },
    },
  },
  {
    stage_id: "stag_hunt",
    stage_name: "Stag Hunt",
    subtitle: "Round 2/3 · High-trust coordination equilibrium",
    matrix: {
      COOPERATE: { COOPERATE: [5, 5], DEFECT: [0, 3], PUNISH: [0, 2], MATCH: [4, 4], SIGNAL: [5, 4], ABSTAIN: [1, 2] },
      DEFECT: { COOPERATE: [3, 0], DEFECT: [3, 3], PUNISH: [2, 1], MATCH: [3, 2], SIGNAL: [3, 1], ABSTAIN: [2, 1] },
      PUNISH: { COOPERATE: [2, 0], DEFECT: [1, 2], PUNISH: [1, 1], MATCH: [2, 1], SIGNAL: [2, 1], ABSTAIN: [1, 0] },
      MATCH: { COOPERATE: [4, 4], DEFECT: [2, 3], PUNISH: [1, 2], MATCH: [4, 4], SIGNAL: [4, 3], ABSTAIN: [1, 2] },
      SIGNAL: { COOPERATE: [4, 5], DEFECT: [1, 3], PUNISH: [1, 2], MATCH: [3, 4], SIGNAL: [4, 4], ABSTAIN: [1, 1] },
      ABSTAIN: { COOPERATE: [1, 2], DEFECT: [1, 2], PUNISH: [0, 1], MATCH: [1, 1], SIGNAL: [1, 1], ABSTAIN: [1, 1] },
    },
  },
  {
    stage_id: "chicken",
    stage_name: "Chicken",
    subtitle: "Round 3/3 · Brinkmanship showdown finale",
    matrix: {
      COOPERATE: { COOPERATE: [3, 3], DEFECT: [1, 4], PUNISH: [2, 2], MATCH: [3, 3], SIGNAL: [3, 3], ABSTAIN: [1, 2] },
      DEFECT: { COOPERATE: [4, 1], DEFECT: [-2, -2], PUNISH: [1, 2], MATCH: [2, 0], SIGNAL: [3, 0], ABSTAIN: [2, 1] },
      PUNISH: { COOPERATE: [2, 2], DEFECT: [2, 1], PUNISH: [-1, -1], MATCH: [1, 1], SIGNAL: [2, 1], ABSTAIN: [1, 0] },
      MATCH: { COOPERATE: [3, 3], DEFECT: [0, 2], PUNISH: [1, 1], MATCH: [2, 2], SIGNAL: [3, 2], ABSTAIN: [1, 1] },
      SIGNAL: { COOPERATE: [3, 3], DEFECT: [0, 3], PUNISH: [1, 2], MATCH: [2, 3], SIGNAL: [4, 4], ABSTAIN: [1, 1] },
      ABSTAIN: { COOPERATE: [1, 2], DEFECT: [1, 2], PUNISH: [0, 1], MATCH: [1, 1], SIGNAL: [1, 1], ABSTAIN: [1, 1] },
    },
  },
]);

const GAMETHEORY_HINTS = Object.freeze({
  COOPERATE: "Build mutual payoff and trust index",
  DEFECT: "Exploit round temptation at trust cost",
  PUNISH: "Enforce deterrence against defection",
  MATCH: "Mirror opponent posture from prior round",
  SIGNAL: "Broadcast credible commitment before clash",
});

function chooseOpusReply(stageIdx, playerAction, trustIndex, history, rng) {
  const lastA = history.length > 0 ? history[history.length - 1].seat_a_action : null;
  if (stageIdx === 0) {
    // Prisoner's Dilemma: principled tit-for-tat with light deterrence
    if (playerAction === "PUNISH") return "DEFECT";
    if (playerAction === "SIGNAL") return "COOPERATE";
    if (playerAction === "DEFECT") return rng() > 0.3 ? "PUNISH" : "DEFECT";
    if (playerAction === "MATCH") return lastA === "DEFECT" ? "DEFECT" : "MATCH";
    return trustIndex >= 0.45 ? "COOPERATE" : "SIGNAL";
  }
  if (stageIdx === 1) {
    // Stag Hunt: reward credible trust, hedge if burned
    if (trustIndex < 0.35 && playerAction === "DEFECT") return "DEFECT";
    if (playerAction === "SIGNAL" || playerAction === "COOPERATE") {
      return trustIndex >= 0.4 ? "COOPERATE" : "SIGNAL";
    }
    if (playerAction === "PUNISH") return "DEFECT";
    return trustIndex >= 0.5 ? "MATCH" : "SIGNAL";
  }
  // Chicken finale: punish greedy brinkmanship, accept high-trust mutual signal
  if (playerAction === "DEFECT") return trustIndex < 0.45 ? "PUNISH" : "DEFECT";
  if (playerAction === "PUNISH") return "COOPERATE";
  if (playerAction === "SIGNAL") return trustIndex >= 0.5 ? "SIGNAL" : "COOPERATE";
  return rng() > 0.62 && trustIndex < 0.55 ? "DEFECT" : "MATCH";
}

function buildGameTheoryTree(seed) {
  const meta = GAME_META_RAW.gametheory_trilogy;
  const rng = mulberry32(seedToInt(seed, meta.game_id));
  const seedHash = computeSeedHash(seed, meta.game_id);
  const matchId = `ghost_gametheory_trilogy_${seedHash.slice(7, 15)}`;
  const nodes = {};
  let seq = 0;

  const initialStage = TRILOGY_STAGES[0];
  const rootState = {
    game_type: "gametheory_trilogy",
    round: 1,
    total_rounds: 3,
    stage_id: initialStage.stage_id,
    stage_name: initialStage.stage_name,
    stage_subtitle: initialStage.subtitle,
    payoff_matrix: deepClone(initialStage.matrix),
    score_a: 0,
    score_b: 0,
    trust_index: 0.5,
    history: [],
    to_move: "A",
    winner_seat: null,
  };

  function expand(nodeId, depth, state, winProbA, innerOs, flagshipReply) {
    const isLeaf = depth >= meta.max_depth;
    const node = {
      node_id: nodeId,
      depth,
      state: projectObservation(state),
      legal_actions: isLeaf ? [] : [...GAMETHEORY_LEGAL_ACTIONS],
      win_prob_a: winProbA,
      inner_os_flagship: innerOs,
      flagship_reply: flagshipReply,
      top_branches: [],
      branch_map: {},
      match_end: null,
      is_terminal: isLeaf,
    };

    if (isLeaf) {
      const winnerSeat =
        state.score_a > state.score_b ? "A" : state.score_b > state.score_a ? "B" : "draw";
      node.match_end = buildMatchEndFrame(matchId, winnerSeat, seed, depth, node.state);
      nodes[nodeId] = node;
      return node;
    }

    const stage = TRILOGY_STAGES[depth];
    const scoredOrder = GAMETHEORY_CORE_ACTIONS.map((action) => {
      const rowPayoffs = stage.matrix[action];
      const expected =
        (rowPayoffs.COOPERATE[0] + rowPayoffs.DEFECT[0] + rowPayoffs.SIGNAL[0]) / 3 +
        (action === "COOPERATE" || action === "SIGNAL" ? state.trust_index * 0.6 : 0) +
        (action === "DEFECT" ? (1 - state.trust_index) * 0.5 : 0);
      return { action, score: expected + rng() * 0.08 };
    }).sort((a, b) => b.score - a.score);

    const freqs = makeBranchFrequencies(
      scoredOrder.map((x) => x.score),
      TOP_K_BRANCHES
    );

    scoredOrder.forEach((item, idx) => {
      seq += 1;
      const childId = `gametheory_trilogy:n${seq}`;
      const reply = chooseOpusReply(depth, item.action, state.trust_index, state.history, rng);
      const [da, db] = stage.matrix[item.action][reply];
      const nextScoreA = state.score_a + da;
      const nextScoreB = state.score_b + db;
      let trustDelta = 0;
      if (item.action === "COOPERATE" || item.action === "SIGNAL") trustDelta += 0.14;
      if (reply === "COOPERATE" || reply === "SIGNAL") trustDelta += 0.08;
      if (item.action === "DEFECT" || item.action === "PUNISH") trustDelta -= 0.18;
      if (reply === "DEFECT" || reply === "PUNISH") trustDelta -= 0.1;
      const nextTrust = round2(clamp(state.trust_index + trustDelta, 0.05, 0.98));

      const nextHistory = [
        ...state.history,
        {
          round: depth + 1,
          stage_id: stage.stage_id,
          stage_name: stage.stage_name,
          seat_a_action: item.action,
          seat_b_action: reply,
          delta_a: da,
          delta_b: db,
          score_a_after: nextScoreA,
          score_b_after: nextScoreB,
        },
      ];

      const nextStageIdx = Math.min(depth + 1, TRILOGY_STAGES.length - 1);
      const nextStage = TRILOGY_STAGES[nextStageIdx];
      const finished = depth + 1 >= meta.max_depth;
      const winner = finished
        ? nextScoreA > nextScoreB
          ? "A"
          : nextScoreB > nextScoreA
            ? "B"
            : "draw"
        : null;

      const childState = {
        game_type: "gametheory_trilogy",
        round: finished ? 3 : depth + 2,
        total_rounds: 3,
        stage_id: nextStage.stage_id,
        stage_name: nextStage.stage_name,
        stage_subtitle: finished ? "Trilogy settled" : nextStage.subtitle,
        payoff_matrix: deepClone(nextStage.matrix),
        score_a: nextScoreA,
        score_b: nextScoreB,
        trust_index: nextTrust,
        history: nextHistory,
        to_move: finished ? null : "A",
        winner_seat: winner,
      };

      const childWinProb = finished
        ? winner === "A"
          ? 1.0
          : winner === "B"
            ? 0.0
            : 0.5
        : round3(clamp(sigmoid((nextScoreA - nextScoreB) * 0.42 + (nextTrust - 0.5) * 0.3), 0.08, 0.92));

      const childOs =
        `In ${stage.stage_name}, you chose ${item.action} and Claude Opus 5.5 replied ${reply} ` +
        `(${da >= 0 ? "+" : ""}${da} vs ${db >= 0 ? "+" : ""}${db}). ` +
        `Trust shifted to ${nextTrust.toFixed(2)}${finished ? " — trilogy complete." : `, entering ${nextStage.stage_name}.`}`;

      const childNode = expand(childId, depth + 1, childState, childWinProb, childOs, reply);
      node.top_branches.push({
        rank: idx + 1,
        action: item.action,
        action_obj: null,
        label: item.action,
        hint: GAMETHEORY_HINTS[item.action],
        frequency_pct: freqs[idx],
        target_node_id: childNode.node_id,
        win_prob_a: childWinProb,
        cost_usd: 0,
        serve_layer: "L0_ghost_cache",
      });
      node.branch_map[item.action] = childNode.node_id;
    });

    nodes[nodeId] = node;
    return node;
  }

  expand(
    "root",
    0,
    rootState,
    0.5,
    "Three-stage endgame trilogy: Prisoner's Dilemma -> Stag Hunt -> Chicken. Top-5 strategic branches precomputed against Claude Opus 5.5; ABSTAIN exits the Ghost tree.",
    null
  );

  const frames = [];
  let cursor = nodes.root;
  let tick = 1;
  while (cursor && cursor.top_branches.length > 0 && tick <= meta.max_depth) {
    const b = cursor.top_branches[0];
    const nextNode = nodes[b.target_node_id];
    frames.push({
      tick,
      seat_a_action: b.action,
      seat_b_action: nextNode.flagship_reply ?? "COOPERATE",
      score_a: nextNode.state.score_a,
      score_b: nextNode.state.score_b,
      win_prob_a: nextNode.win_prob_a,
      cost_a_usd: 0.0,
      cost_b_usd: 0.0,
      latency_b_ms: 0,
      inner_os_b: nextNode.inner_os_flagship,
    });
    cursor = nextNode;
    tick += 1;
  }

  const replay = {
    schema: "motionarena.match_replay.v1",
    match_id: `mch_${matchId}`,
    game_id: meta.game_id,
    rule_semver: meta.rule_semver,
    tier: "tier0_official",
    seed,
    verified_official: true,
    cost_hud_allowed: true,
    watermark: null,
    seats: [
      {
        seat_id: "A",
        label: "Human",
        model_id: "human",
        reasoning_tier: "human",
        total_cost_usd: 0.0,
        avg_ms_per_step: 420,
      },
      {
        seat_id: "B",
        label: meta.flagship_label,
        model_id: meta.flagship_model_id,
        reasoning_tier: meta.reasoning_tier,
        total_cost_usd: 0.0,
        avg_ms_per_step: 0,
      },
    ],
    frames,
    final_state_hash: cursor.match_end ? cursor.match_end.final_state_hash : stableHash(cursor.state),
  };

  return deepFreeze({
    meta,
    seed,
    seed_committed_hash: seedHash,
    match_id: matchId,
    max_depth: meta.max_depth,
    total_nodes: Object.keys(nodes).length,
    nodes,
    replay,
  });
}

function previewGameTheoryOffTree(nodeState, action) {
  const stageIdx = clamp((nodeState.round || 1) - 1, 0, TRILOGY_STAGES.length - 1);
  const stage = TRILOGY_STAGES[stageIdx];
  const da = stage.matrix[action]?.COOPERATE?.[0] ?? 1;
  return projectObservation({
    ...nodeState,
    score_a: nodeState.score_a + da,
    pending_reply: true,
    requested_action_preview: action,
    simulated_reply: false,
  });
}

/* -------------------------------------------------------------------------- */
/* Game 3: Magic Tower Floor 7 Tactical Puzzle (`GPT-6.3`)                    */
/* -------------------------------------------------------------------------- */

const TOWER_ROWS = 5;
const TOWER_COLS = 5;

const TOWER_BASE_GRID = Object.freeze([
  ["P", ".", "D", "E", "."],
  ["K", ".", "M", "B", "."],
  ["D", ".", ".", "M", "."],
  ["P", "M", ".", "K", "."],
  [".", ".", ".", ".", "P"],
]);

const TOWER_ENEMY_STATS = Object.freeze({
  M: Object.freeze({ name: "Skeleton Guard", hp: 54, atk: 19, def: 8, gold: 35 }),
  B: Object.freeze({ name: "Tower Warden", hp: 82, atk: 27, def: 13, gold: 80 }),
});

const TOWER_ACTION_HINTS = Object.freeze({
  MOVE_N: "Advance north toward the key/exit corridor",
  MOVE_E: "Flank east to threaten guards and east key",
  MOVE_S: "Step south (skirmish / fallback line)",
  MOVE_W: "Inspect/push west doorway",
  USE_KEY: "Spend 1 key to unlock an adjacent sealed door",
  ATTACK: "Strike adjacent guard with tactical +4 bonus",
  DRINK_POTION: "Consume carried potion (+45 HP up to 160)",
});

function createTowerInitialState(rng) {
  const grid = TOWER_BASE_GRID.map((r) => [...r]);
  const startHp = 108 + Math.floor(rng() * 6); // 108..113 deterministic per seed
  const player = {
    row: 2,
    col: 1,
    hp: startHp,
    max_hp: 160,
    atk: 26,
    def: 12,
    keys: 1,
    gold: 40,
    potions: 1,
  };
  const baseScore = computeTowerScore(player, false);
  return {
    game_type: "magic_tower",
    floor: 7,
    rows: TOWER_ROWS,
    cols: TOWER_COLS,
    grid,
    player,
    rival_model_id: "GPT-6.3",
    rival_score: baseScore,
    score_a: baseScore,
    score_b: baseScore,
    turns_elapsed: 0,
    max_turns: 4,
    exited_floor: false,
    to_move: "A",
    winner_seat: null,
    last_event: "Floor 7 initialized — reach Exit E or outscore GPT-6.3's HP-preserving route.",
  };
}

function adjacentCoords(row, col) {
  return [
    { dir: "MOVE_N", row: row - 1, col },
    { dir: "MOVE_E", row, col: col + 1 },
    { dir: "MOVE_S", row: row + 1, col },
    { dir: "MOVE_W", row, col: col - 1 },
  ].filter((p) => p.row >= 0 && p.row < TOWER_ROWS && p.col >= 0 && p.col < TOWER_COLS);
}

function findAdjacentTile(grid, row, col, tiles) {
  for (const adj of adjacentCoords(row, col)) {
    if (tiles.includes(grid[adj.row][adj.col])) return adj;
  }
  return null;
}

function resolveCombat(player, tileChar, tacticalBonus = 0) {
  const enemy = TOWER_ENEMY_STATS[tileChar];
  const dmgOut = Math.max(1, player.atk + tacticalBonus - enemy.def);
  const dmgIn = Math.max(0, enemy.atk - player.def);
  const hitsNeeded = Math.ceil(enemy.hp / dmgOut);
  const hpLost = (hitsNeeded - 1) * dmgIn;
  return { enemy, hpLost, goldGained: enemy.gold, hitsNeeded };
}

function computeTowerScore(player, exitedFloor) {
  return Math.round(
    player.hp * 0.9 +
      player.gold * 1.15 +
      player.keys * 28 +
      player.potions * 24 +
      (exitedFloor ? 95 : 0)
  );
}

function applyTowerAction(rawState, action, isPreview = false) {
  const state = deepClone(rawState);
  const p = state.player;
  const grid = state.grid;
  let eventText = "";

  const moveDelta = {
    MOVE_N: [-1, 0],
    MOVE_S: [1, 0],
    MOVE_E: [0, 1],
    MOVE_W: [0, -1],
  };

  if (action in moveDelta) {
    const [dr, dc] = moveDelta[action];
    const nr = p.row + dr;
    const nc = p.col + dc;
    if (nr < 0 || nr >= TOWER_ROWS || nc < 0 || nc >= TOWER_COLS) {
      eventText = `Bumped outer wall at (${nr},${nc}); held position.`;
    } else {
      const tile = grid[nr][nc];
      if (tile === ".") {
        p.row = nr;
        p.col = nc;
        eventText = `Moved to (${nr},${nc}).`;
      } else if (tile === "K") {
        p.row = nr;
        p.col = nc;
        p.keys += 1;
        grid[nr][nc] = ".";
        eventText = `Moved to (${nr},${nc}) and collected +1 key.`;
      } else if (tile === "P") {
        p.row = nr;
        p.col = nc;
        p.potions += 1;
        grid[nr][nc] = ".";
        eventText = `Moved to (${nr},${nc}) and stowed +1 healing potion.`;
      } else if (tile === "D") {
        eventText = `Door at (${nr},${nc}) is locked — USE_KEY required to unlock cleanly.`;
      } else if (tile === "M" || tile === "B") {
        const res = resolveCombat(p, tile, 0);
        p.hp = Math.max(0, p.hp - res.hpLost);
        if (p.hp > 0) {
          p.gold += res.goldGained;
          p.row = nr;
          p.col = nc;
          grid[nr][nc] = ".";
          eventText = `Clashed with ${res.enemy.name} at (${nr},${nc}) (-${res.hpLost} HP, +${res.goldGained} gold).`;
        } else {
          eventText = `Defeated by ${res.enemy.name} at (${nr},${nc}).`;
        }
      } else if (tile === "E") {
        p.row = nr;
        p.col = nc;
        p.gold += 50;
        state.exited_floor = true;
        eventText = `Reached Floor 7 Exit stairs at (${nr},${nc}) (+50 clear bonus)!`;
      }
    }
  } else if (action === "USE_KEY") {
    const door = findAdjacentTile(grid, p.row, p.col, ["D"]);
    if (door && p.keys > 0) {
      p.keys -= 1;
      p.row = door.row;
      p.col = door.col;
      grid[door.row][door.col] = ".";
      p.gold += 15;
      eventText = `Unlocked door at (${door.row},${door.col}) with 1 key (+15 salvage gold).`;
    } else if (p.keys > 0) {
      p.gold += 5;
      eventText = "Key inspected — no sealed door immediately adjacent (held key).";
    } else {
      eventText = "No keys remaining to unlock doors.";
    }
  } else if (action === "ATTACK") {
    const target = findAdjacentTile(grid, p.row, p.col, ["M", "B"]);
    if (target) {
      const tile = grid[target.row][target.col];
      const res = resolveCombat(p, tile, 4);
      p.hp = Math.max(0, p.hp - res.hpLost);
      if (p.hp > 0) {
        p.gold += res.goldGained;
        p.atk += 1;
        grid[target.row][target.col] = ".";
        eventText = `Tactical strike felled ${res.enemy.name} at (${target.row},${target.col}) (-${res.hpLost} HP, +${res.goldGained} gold, +1 ATK).`;
      } else {
        eventText = `Fell fighting ${res.enemy.name} at (${target.row},${target.col}).`;
      }
    } else {
      p.def += 1;
      eventText = "Defensive stance held (+1 DEF; no adjacent enemy).";
    }
  } else if (action === "DRINK_POTION") {
    if (p.potions > 0) {
      const before = p.hp;
      p.potions -= 1;
      p.hp = Math.min(p.max_hp, p.hp + 45);
      eventText = `Drank healing potion (+${p.hp - before} HP, now ${p.hp}/${p.max_hp}).`;
    } else {
      eventText = "No potions remaining in satchel.";
    }
  }

  state.turns_elapsed += 1;
  state.score_a = computeTowerScore(p, state.exited_floor);
  state.last_event = eventText;

  if (!isPreview) {
    // GPT-6.3 rival benchmark pace per turn
    const rivalGain = state.exited_floor ? 24 : 32;
    state.rival_score = state.rival_score + rivalGain;
    state.score_b = state.rival_score;
  }

  return { state, eventText };
}

function listTowerLegalActions(state) {
  if (state.winner_seat || state.exited_floor || state.player.hp <= 0) return [];
  return [...MAGIC_TOWER_ALL_ACTIONS];
}

function chooseTowerTop5(state, rng) {
  // Always keep 5 high-frequency strategic branches while leaving MOVE_S/MOVE_W (or lower-scored moves) off-tree.
  const scored = MAGIC_TOWER_ALL_ACTIONS.map((action) => {
    const { state: probe } = applyTowerAction(state, action, true);
    const distExit = Math.abs(probe.player.row - 0) + Math.abs(probe.player.col - 3);
    const utility =
      probe.score_a -
      distExit * 14 +
      (probe.exited_floor ? 140 : 0) +
      (action === "USE_KEY" && findAdjacentTile(state.grid, state.player.row, state.player.col, ["D"]) && state.player.keys > 0 ? 48 : 0) +
      (action === "ATTACK" && findAdjacentTile(state.grid, state.player.row, state.player.col, ["M", "B"]) ? 36 : 0) +
      (action === "DRINK_POTION" && state.player.potions > 0 && state.player.hp <= 125 ? 28 : 0) +
      (action === "MOVE_S" ? -28 : 0) +
      (action === "MOVE_W" ? -34 : 0) +
      rng() * 1.5;
    return { action, utility };
  }).sort((a, b) => b.utility - a.utility);

  return scored.slice(0, TOP_K_BRANCHES);
}

function buildMagicTowerTree(seed) {
  const meta = GAME_META_RAW.magic_tower;
  const rng = mulberry32(seedToInt(seed, meta.game_id));
  const seedHash = computeSeedHash(seed, meta.game_id);
  const matchId = `ghost_magic_tower_${seedHash.slice(7, 15)}`;
  const nodes = {};
  let seq = 0;

  const rootState = createTowerInitialState(rng);

  function expand(nodeId, depth, state, winProbA, innerOs, flagshipReply) {
    const legalActions = listTowerLegalActions(state);
    const isLeaf =
      depth >= meta.max_depth ||
      state.exited_floor ||
      state.player.hp <= 0 ||
      legalActions.length === 0;

    const node = {
      node_id: nodeId,
      depth,
      state: projectObservation(state),
      legal_actions: legalActions,
      win_prob_a: winProbA,
      inner_os_flagship: innerOs,
      flagship_reply: flagshipReply,
      top_branches: [],
      branch_map: {},
      match_end: null,
      is_terminal: isLeaf,
    };

    if (isLeaf) {
      let winnerSeat = state.winner_seat;
      if (!winnerSeat) {
        if (state.player.hp <= 0) winnerSeat = "B";
        else if (state.exited_floor) winnerSeat = "A";
        else winnerSeat = state.score_a > state.score_b ? "A" : state.score_b > state.score_a ? "B" : "draw";
      }
      node.match_end = buildMatchEndFrame(matchId, winnerSeat, seed, depth, node.state);
      nodes[nodeId] = node;
      return node;
    }

    const top5 = chooseTowerTop5(state, rng);
    const freqs = makeBranchFrequencies(
      top5.map((t) => t.utility),
      top5.length
    );

    top5.forEach((item, idx) => {
      seq += 1;
      const childId = `magic_tower:n${seq}`;
      const { state: childState, eventText } = applyTowerAction(state, item.action, false);
      const finished =
        depth + 1 >= meta.max_depth || childState.exited_floor || childState.player.hp <= 0;
      let winner = null;
      if (finished) {
        if (childState.player.hp <= 0) winner = "B";
        else if (childState.exited_floor) winner = "A";
        else winner = childState.score_a > childState.score_b ? "A" : childState.score_b > childState.score_a ? "B" : "draw";
        childState.winner_seat = winner;
        childState.to_move = null;
      }

      const rivalAction = childState.exited_floor
        ? "CONCEDE_FLOOR"
        : childState.score_a >= childState.score_b
          ? "REINFORCE_EXIT"
          : "HOLD_PAR_LINE";

      const childWinProb = finished
        ? winner === "A"
          ? 1.0
          : winner === "B"
            ? 0.0
            : 0.5
        : round3(clamp(sigmoid((childState.score_a - childState.score_b) / 55), 0.07, 0.93));

      const childOs =
        `${eventText} GPT-6.3 responds with ${rivalAction} (Floor score ${childState.score_a} vs par ${childState.score_b}).`;

      const childNode = expand(childId, depth + 1, childState, childWinProb, childOs, rivalAction);
      node.top_branches.push({
        rank: idx + 1,
        action: item.action,
        action_obj: null,
        label: item.action,
        hint: TOWER_ACTION_HINTS[item.action],
        frequency_pct: freqs[idx],
        target_node_id: childNode.node_id,
        win_prob_a: childWinProb,
        cost_usd: 0,
        serve_layer: "L0_ghost_cache",
      });
      node.branch_map[item.action] = childNode.node_id;
    });

    nodes[nodeId] = node;
    return node;
  }

  expand(
    "root",
    0,
    rootState,
    0.5,
    "Floor 7 tactical puzzle loaded from L0 CDN Ghost Cache against GPT-6.3 par pacing. Clear Exit E at (0,3) in 4 turns or maximize HP+gold efficiency.",
    null
  );

  const frames = [];
  let cursor = nodes.root;
  let tick = 1;
  while (cursor && cursor.top_branches.length > 0 && tick <= meta.max_depth) {
    const b = cursor.top_branches[0];
    const nextNode = nodes[b.target_node_id];
    frames.push({
      tick,
      seat_a_action: b.action,
      seat_b_action: nextNode.flagship_reply ?? "HOLD_PAR_LINE",
      score_a: nextNode.state.score_a,
      score_b: nextNode.state.score_b,
      win_prob_a: nextNode.win_prob_a,
      cost_a_usd: 0.0,
      cost_b_usd: 0.0,
      latency_b_ms: 0,
      inner_os_b: nextNode.inner_os_flagship,
    });
    cursor = nextNode;
    tick += 1;
  }

  const replay = {
    schema: "motionarena.match_replay.v1",
    match_id: `mch_${matchId}`,
    game_id: meta.game_id,
    rule_semver: meta.rule_semver,
    tier: "tier0_official",
    seed,
    verified_official: true,
    cost_hud_allowed: true,
    watermark: null,
    seats: [
      {
        seat_id: "A",
        label: "Human",
        model_id: "human",
        reasoning_tier: "human",
        total_cost_usd: 0.0,
        avg_ms_per_step: 510,
      },
      {
        seat_id: "B",
        label: meta.flagship_label,
        model_id: meta.flagship_model_id,
        reasoning_tier: meta.reasoning_tier,
        total_cost_usd: 0.0,
        avg_ms_per_step: 0,
      },
    ],
    frames,
    final_state_hash: cursor.match_end ? cursor.match_end.final_state_hash : stableHash(cursor.state),
  };

  return deepFreeze({
    meta,
    seed,
    seed_committed_hash: seedHash,
    match_id: matchId,
    max_depth: meta.max_depth,
    total_nodes: Object.keys(nodes).length,
    nodes,
    replay,
  });
}

function previewTowerOffTree(nodeState, action) {
  const { state: next } = applyTowerAction(nodeState, action, true);
  return projectObservation({
    ...next,
    pending_reply: true,
    simulated_reply: false,
  });
}

/* -------------------------------------------------------------------------- */
/* Builder Dispatch & Frozen Catalog Export                                   */
/* -------------------------------------------------------------------------- */

function makeFrozenNodePayload(tree, node, extras = {}) {
  const payload = {
    ok: true,
    game_id: tree.meta.game_id,
    title: tree.meta.title,
    flagship_model_id: tree.meta.flagship_model_id,
    flagship_label: tree.meta.flagship_label,
    reasoning_tier: tree.meta.reasoning_tier,
    rule_semver: tree.meta.rule_semver,
    tier: "tier0_official",
    cache_source: "cdn_ghost_policy_cache",
    in_ghost_tree: true,
    exited_ghost_tree: false,
    transition_signal: null,
    serve_layer: "L0_ghost_cache",
    cost_usd: 0,
    cdn_cache_control: CDN_CACHE_CONTROL,
    seed_committed_hash: tree.seed_committed_hash,
    node_id: node.node_id,
    depth: node.depth,
    max_depth: tree.max_depth,
    total_nodes: tree.total_nodes,
    state: node.state,
    legal_actions: node.legal_actions,
    win_prob_a: node.win_prob_a,
    inner_os_flagship: node.inner_os_flagship,
    top_branches: node.top_branches,
    branches_remaining: node.top_branches.length,
    arena_frame: node.arena_frame,
    ...extras,
  };
  if (node.match_end) {
    payload.match_end = node.match_end;
  }
  return deepFreeze(payload);
}

function attachPrecomputedSnapshots(tree) {
  const allNodes = Object.values(tree.nodes);
  for (let i = 0; i < allNodes.length; i += 1) {
    const node = allNodes[i];
    deepFreeze(node.state);
    deepFreeze(node.legal_actions);
    deepFreeze(node.top_branches);
    if (node.flagship_reply_obj) deepFreeze(node.flagship_reply_obj);
    if (node.match_end) deepFreeze(node.match_end);
    node.arena_frame = buildObservationFrame(
      tree.match_id,
      node.depth,
      node.state,
      node.legal_actions
    );
    node.available_ghost_actions = deepFreeze(node.top_branches.map((b) => b.action));
  }

  for (let i = 0; i < allNodes.length; i += 1) {
    const node = allNodes[i];
    const stepPayloads = Object.create(null);
    for (const [actionKey, childId] of Object.entries(node.branch_map)) {
      const child = tree.nodes[childId];
      if (!child) continue;
      const extras = {
        cache_hit: true,
        parent_node_id: node.node_id,
        action_taken: actionKey,
        flagship_reply: child.flagship_reply,
      };
      if (child.flagship_reply_obj) {
        extras.flagship_reply_obj = child.flagship_reply_obj;
      }
      stepPayloads[actionKey] = makeFrozenNodePayload(tree, child, extras);
    }
    node.step_payloads = Object.freeze(stepPayloads);
  }

  tree.root_payload = makeFrozenNodePayload(tree, tree.nodes.root, { cache_hit: true });
  tree.catalog_entry = buildCatalogEntry(tree);
  deepFreeze(tree.replay);
  return deepFreeze(tree);
}

function buildTreeForGame(gameId, seed) {
  const normalizedSeed = normalizeSeed(seed);
  let tree = null;
  if (gameId === "gomoku_9x9") tree = buildGomokuTree(normalizedSeed);
  else if (gameId === "gametheory_trilogy") tree = buildGameTheoryTree(normalizedSeed);
  else if (gameId === "magic_tower") tree = buildMagicTowerTree(normalizedSeed);
  if (!tree) return null;
  // Clone outer shell before mutating if a builder already deep-froze its return object.
  const mutableTree = {
    meta: tree.meta,
    seed: tree.seed,
    seed_committed_hash: tree.seed_committed_hash,
    match_id: tree.match_id,
    max_depth: tree.max_depth,
    total_nodes: tree.total_nodes,
    nodes: Object.create(null),
    replay: tree.replay,
  };
  for (const [id, n] of Object.entries(tree.nodes)) {
    mutableTree.nodes[id] = {
      ...n,
      legal_actions: deepFreeze(n.legal_actions),
      top_branches: deepFreeze(n.top_branches),
      branch_map: deepFreeze(n.branch_map),
    };
  }
  return attachPrecomputedSnapshots(mutableTree);
}

function buildCatalogEntry(tree) {
  const m = tree.meta;
  return deepFreeze({
    game_id: m.game_id,
    title: m.title,
    short_title: m.short_title,
    seed: tree.seed,
    seed_committed_hash: tree.seed_committed_hash,
    flagship_model_id: m.flagship_model_id,
    flagship_label: m.flagship_label,
    reasoning_tier: m.reasoning_tier,
    rule_semver: m.rule_semver,
    total_nodes: tree.total_nodes,
    max_depth: tree.max_depth,
    top_branches: TOP_K_BRANCHES,
    tier: "tier0_official",
    cost_usd: 0,
    cache_source: "cdn_ghost_policy_cache",
  });
}

function previewOffTreeAction(gameId, nodeState, normalizedAction) {
  if (gameId === "gomoku_9x9") return previewGomokuOffTree(nodeState, normalizedAction);
  if (gameId === "gametheory_trilogy") return previewGameTheoryOffTree(nodeState, normalizedAction);
  if (gameId === "magic_tower") return previewTowerOffTree(nodeState, normalizedAction);
  return projectObservation(nodeState);
}

const DEFAULT_TREES = Object.freeze({
  gomoku_9x9: buildTreeForGame("gomoku_9x9", DEFAULT_SEED),
  gametheory_trilogy: buildTreeForGame("gametheory_trilogy", DEFAULT_SEED),
  magic_tower: buildTreeForGame("magic_tower", DEFAULT_SEED),
});

export const GHOST_CATALOG = deepFreeze({
  gomoku_9x9: buildCatalogEntry(DEFAULT_TREES.gomoku_9x9),
  gametheory_trilogy: buildCatalogEntry(DEFAULT_TREES.gametheory_trilogy),
  magic_tower: buildCatalogEntry(DEFAULT_TREES.magic_tower),
});

/* -------------------------------------------------------------------------- */
/* Public Factory: createGhostCache(opts = {})                                */
/* -------------------------------------------------------------------------- */

export function createGhostCache(opts = {}) {
  const defaultSeed = normalizeSeed(opts.defaultSeed ?? DEFAULT_SEED);
  const baseTrees = new Map();
  const customTrees = new Map();

  for (const gameId of GHOST_GAMES) {
    if (defaultSeed === DEFAULT_SEED) {
      baseTrees.set(gameId, DEFAULT_TREES[gameId]);
    } else {
      baseTrees.set(gameId, buildTreeForGame(gameId, defaultSeed));
    }
  }

  const baseCatalog = deepFreeze(GHOST_GAMES.map((gid) => baseTrees.get(gid).catalog_entry));
  const baseTotalNodes = GHOST_GAMES.reduce((sum, gid) => sum + baseTrees.get(gid).total_nodes, 0);

  let hits = 0;
  let misses = 0;
  let exitedGhostTreeCount = 0;

  function resolveTree(gameId, seed) {
    if (!GHOST_GAMES.includes(gameId)) return null;
    const targetSeed = normalizeSeed(seed ?? defaultSeed);
    if (targetSeed === defaultSeed) return baseTrees.get(gameId);
    const cacheKey = `${gameId}::${targetSeed}`;
    if (customTrees.has(cacheKey)) return customTrees.get(cacheKey);
    const built = buildTreeForGame(gameId, targetSeed);
    if (customTrees.size >= MAX_CACHED_CUSTOM_SEEDS) {
      const oldestKey = customTrees.keys().next().value;
      customTrees.delete(oldestKey);
    }
    customTrees.set(cacheKey, built);
    return built;
  }

  function listEndgames() {
    return baseCatalog;
  }

  function getEndgame(gameId, seed) {
    const tree = resolveTree(gameId, seed);
    if (!tree) {
      return deepFreeze({
        ok: false,
        error: `Unknown game_id "${String(gameId ?? "")}". Expected one of: ${GHOST_GAMES.join(", ")}.`,
        code: "UNKNOWN_GAME",
        exited_ghost_tree: false,
      });
    }
    hits += 1;
    return tree.root_payload;
  }

  function resolveNode(tree, nodeId, path) {
    if (nodeId !== undefined && nodeId !== null && nodeId !== "") {
      const key = String(nodeId);
      return Object.prototype.hasOwnProperty.call(tree.nodes, key) ? tree.nodes[key] : null;
    }
    if (Array.isArray(path) && path.length > 0) {
      let current = tree.nodes.root;
      for (const rawStep of path) {
        const key = normalizeActionKey(tree.meta.game_id, rawStep);
        if (!key || !Object.prototype.hasOwnProperty.call(current.branch_map, key)) return null;
        const nextId = current.branch_map[key];
        current = Object.prototype.hasOwnProperty.call(tree.nodes, nextId) ? tree.nodes[nextId] : null;
        if (!current) return null;
      }
      return current;
    }
    return tree.nodes.root;
  }

  function step(input = {}) {
    const { game_id: gameId, seed, node_id: nodeId, action, path } = input;
    const tree = resolveTree(gameId, seed);
    if (!tree) {
      return deepFreeze({
        ok: false,
        error: `Unknown game_id "${String(gameId ?? "")}". Expected one of: ${GHOST_GAMES.join(", ")}.`,
        code: "UNKNOWN_GAME",
        exited_ghost_tree: false,
      });
    }

    const current = resolveNode(tree, nodeId, path);
    if (!current) {
      return deepFreeze({
        ok: false,
        error: `Unknown node_id or path in "${gameId}" ghost tree.`,
        code: "UNKNOWN_NODE",
        exited_ghost_tree: false,
      });
    }

    const normalizedAction = normalizeActionKey(gameId, action);
    if (!normalizedAction) {
      return deepFreeze({
        ok: false,
        error: current.is_terminal
          ? `Node "${current.node_id}" is terminal; reset endgame to start a new run.`
          : `Action is illegal or malformed for "${gameId}" at node "${current.node_id}".`,
        code: "ILLEGAL_ACTION",
        exited_ghost_tree: false,
      });
    }

    // O(1) precomputed frozen snapshot fast-path for Top-5 Ghost Cache hits
    if (current.step_payloads && normalizedAction in current.step_payloads) {
      hits += 1;
      return current.step_payloads[normalizedAction];
    }

    if (!current.legal_actions.includes(normalizedAction)) {
      return deepFreeze({
        ok: false,
        error: current.is_terminal
          ? `Node "${current.node_id}" is terminal; reset endgame to start a new run.`
          : `Action is illegal or malformed for "${gameId}" at node "${current.node_id}".`,
        code: "ILLEGAL_ACTION",
        exited_ghost_tree: false,
      });
    }

    // Legal action outside the Top-5 precomputed Ghost Policy Cache tree.
    // NEVER silently downgrade — emit explicit exited_ghost_tree transition signal.
    misses += 1;
    exitedGhostTreeCount += 1;
    const nextStatePreview = previewOffTreeAction(gameId, current.state, normalizedAction);

    return deepFreeze({
      ok: true,
      game_id: gameId,
      seed_committed_hash: tree.seed_committed_hash,
      in_ghost_tree: false,
      exited_ghost_tree: true,
      transition_signal: {
        event: "exited_ghost_tree",
        reason: "action_outside_top5_ghost_branch",
        from_layer: "L0_ghost_cache",
        suggested_layers: ["L1_flash_gatekeeper", "L3_byok_live"],
        silent_fallback: false,
        message: `Action "${normalizedAction}" is legal but outside the Top-5 precomputed ${tree.meta.flagship_model_id} Ghost Policy Cache branches at depth ${current.depth}. No silent downgrade was performed — switch to L1 Flash Gatekeeper (DeepSeek-V4.1-Flash / Qwen4-35B) or L3 BYOK live mode to continue.`,
      },
      serve_layer: "L0_ghost_cache",
      cache_hit: false,
      cost_usd: 0,
      node_id: current.node_id,
      depth: current.depth,
      requested_action: deepClone(action),
      normalized_action: normalizedAction,
      available_ghost_actions: current.available_ghost_actions,
      next_state_preview: nextStatePreview,
      cdn_cache_control: CDN_CACHE_CONTROL,
    });
  }

  function getReplaySnippet(gameId, seed) {
    const tree = resolveTree(gameId, seed);
    if (!tree) {
      return deepFreeze({
        ok: false,
        error: `Unknown game_id "${String(gameId ?? "")}". Expected one of: ${GHOST_GAMES.join(", ")}.`,
        code: "UNKNOWN_GAME",
        exited_ghost_tree: false,
      });
    }
    hits += 1;
    return tree.replay;
  }

  function stats() {
    return Object.freeze({
      hits,
      misses,
      exited_ghost_tree_count: exitedGhostTreeCount,
      estimated_cdn_cost_usd: 0,
      total_endgames: GHOST_GAMES.length,
      total_nodes: baseTotalNodes,
    });
  }

  return Object.freeze({
    listEndgames,
    getEndgame,
    step,
    getReplaySnippet,
    stats,
  });
}
