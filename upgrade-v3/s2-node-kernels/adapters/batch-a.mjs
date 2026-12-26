/**
 * MotionArena v3 — S2 Node Kernels: Batch A Real BotStudio Adapters
 *
 * Wraps 5 real, deterministic CommonJS game engines via `createRequire`:
 *   1. caravan        (驿路通商 / Caravan Routes)
 *   2. rails          (铁道计划 / Rails)
 *   3. tycoon         (大富翁 / Tycoon)
 *   4. lantern-watch  (灯塔守夜 / Lantern Watch)
 *   5. sealed-bid     (暗标拍卖会 / Sealed-Bid Auction)
 *
 * Zero external npm dependencies (Node ESM stdlib only).
 * Zero mock/stub simulations — every transition runs inside the real `.cjs` kernel.
 *
 * Strict Anti-Fog Notes (also documented in manifest `hidden_fields`):
 * - `caravan`: hides other seats' `hand`/`contracts`, undealt `deck`/`contractDeck`, `seed`/`rng`.
 * - `rails`: hides other seats' `hand`/`tickets`, private `offer` (non-current seat),
 *            undealt `deck`/`ticketDeck`, `seed`/`rng`. Also sanitizes public `keep` event labels
 *            because the raw engine's `event.label` leaks kept ticket endpoints!
 * - `tycoon`: board & player state are public; hides `eventDeck` order, `seed`/`rng`.
 * - `lantern-watch`: hides other seats' `deployments`/`lamps`, unrevealed `lampCounts`,
 *                    unsettled `stormTower`, `seed`. Also sanitizes public `deploy` event labels
 *                    and strips `actionId` because the raw engine's `event.label` & `d0..d9` leak lamp plans!
 * - `sealed-bid`: hides other seats' `purse`/`remaining`/`favor`/`favorLabel`/`favorLabelEn`/`value`,
 *                 upcoming `lots` after `lotIndex`, `seed`. Wraps `actions()` with explicit IDs
 *                 because the real engine omits `.id` on action items (while `choose()` reads `.id`).
 */

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const caravanEngine = require('../../../botstudio-games/caravan/engine.cjs');
const caravanMap = require('../../../botstudio-games/caravan/map.cjs');

const railsEngine = require('../../../botstudio-games/rails/engine.cjs');
const railsMap = require('../../../botstudio-games/rails/map-data.cjs');

const tycoonEngine = require('../../../botstudio-games/tycoon/engine.cjs');
const tycoonMap = require('../../../botstudio-games/tycoon/map-data.cjs');

const lanternEngine = require('../../../botstudio-games/lantern-watch/engine.cjs');
const sealedBidEngine = require('../../../botstudio-games/sealed-bid/engine.cjs');

const RULE_SEMVER = '1.0.0';
const DEFAULT_QUANTUM_TICKS = 12;
const MAX_PUBLIC_LOG = 40;

// ---------- Helpers ----------

function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function round4(value) {
  return Math.round(clamp(value, 0, 1) * 10000) / 10000;
}

function round2Pct(value) {
  return Math.round(clamp(value, 0, 100) * 100) / 100;
}

function coerceSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (Math.trunc(seed) >>> 0) || 1;
  }
  if (typeof seed === 'string' && seed.trim().length > 0) {
    const asNum = Number(seed);
    if (Number.isFinite(asNum)) {
      return (Math.trunc(asNum) >>> 0) || 1;
    }
    let h = 0x811c9dc5;
    for (let i = 0; i < seed.length; i += 1) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h || 1;
  }
  return 20261226;
}

function resolveSeats(opts, minSeats, maxSeats, defaultSeats) {
  if (Array.isArray(opts?.seats) && opts.seats.length > 0) {
    const unique = [...new Set(opts.seats.map(s => String(s).trim()).filter(Boolean))];
    if (unique.length !== opts.seats.length) {
      throw new Error('Seat IDs must be unique non-empty strings');
    }
    if (unique.length < minSeats || unique.length > maxSeats) {
      throw new Error(`Seat count must be between ${minSeats} and ${maxSeats}, got ${unique.length}`);
    }
    return unique;
  }
  const requested = opts?.seatCount ?? opts?.seat_count ?? defaultSeats;
  const count = Math.trunc(clamp(requested, minSeats, maxSeats));
  return Array.from({ length: count }, (_, i) => `S${i}`);
}

function normalizeSeatId(seatId, seats) {
  if (typeof seatId === 'string') {
    if (seats.includes(seatId)) return seatId;
    const lower = seatId.toLowerCase();
    const sMatch = /^s(\d+)$/.exec(lower) || /^p(\d+)$/.exec(lower);
    if (sMatch) {
      const idx = Number(sMatch[1]);
      if (Number.isInteger(idx) && idx >= 0 && idx < seats.length) return seats[idx];
    }
  } else if (Number.isInteger(seatId) && seatId >= 0 && seatId < seats.length) {
    return seats[seatId];
  }
  return null;
}

function cloneJsonSafe(value) {
  return structuredClone(value);
}

function appendPublicLog(log, entry) {
  log.push(entry);
  if (log.length > MAX_PUBLIC_LOG) {
    log.splice(0, log.length - MAX_PUBLIC_LOG);
  }
}

function computeWinProbFromScores(scores, seatId, done, winners) {
  if (done) {
    if (!winners.length) return 0;
    return winners.includes(seatId) ? round4(1 / winners.length) : 0;
  }
  const vals = Object.values(scores).map(v => Number(v) || 0);
  const mine = Number(scores[seatId]) || 0;
  if (!vals.length) return 0.5;
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  if (maxVal === minVal) return round4(1 / vals.length);
  const shifted = vals.map(v => v - minVal + 1);
  const sum = shifted.reduce((a, b) => a + b, 0);
  return round4((mine - minVal + 1) / sum);
}

function isNonTrivialSeed(seed) {
  return Number.isSafeInteger(seed) && seed >= 10000;
}

function resolveLegalAction(legal, input) {
  if (!legal.length || input === null || input === undefined) return null;
  if (typeof input === 'string') {
    return legal.find(item => item.id === input) || null;
  }
  if (typeof input === 'object') {
    if (typeof input.id === 'string') {
      const byId = legal.find(item => item.id === input.id);
      if (byId) return byId;
    }
    const inner = input.action && typeof input.action === 'object' ? input.action : input;
    if (typeof inner.id === 'string') {
      const byInnerId = legal.find(item => item.id === inner.id);
      if (byInnerId) return byInnerId;
    }
    if (typeof inner.type === 'string') {
      if (inner.type === 'bid' && Number.isFinite(Number(inner.amount))) {
        const amt = Math.trunc(Number(inner.amount));
        return legal.find(item => item.action.type === 'bid' && item.action.amount === amt) || null;
      }
      if (inner.type === 'claim' && typeof inner.routeId === 'string') {
        const byRoute = legal.filter(item => item.action.type === 'claim' && item.action.routeId === inner.routeId);
        if (byRoute.length === 1) return byRoute[0];
        if (byRoute.length > 1 && typeof inner.color === 'string') {
          return byRoute.find(item => item.action.color === inner.color) || byRoute[0];
        }
        if (byRoute.length > 0) return byRoute[0];
      }
      if (inner.type === 'take' && Number.isInteger(inner.marketIndex)) {
        return legal.find(item => item.action.type === 'take' && item.action.marketIndex === inner.marketIndex) || null;
      }
      if (inner.type === 'draw' && typeof inner.from === 'string') {
        if (inner.from === 'blind') return legal.find(item => item.action.type === 'draw' && item.action.from === 'blind') || null;
        if (inner.from === 'faceup' && Number.isInteger(inner.index)) {
          return legal.find(item => item.action.type === 'draw' && item.action.from === 'faceup' && item.action.index === inner.index) || null;
        }
      }
      if (inner.type === 'keep' && Array.isArray(inner.kept)) {
        const target = [...inner.kept].sort().join(',');
        return legal.find(item => item.action.type === 'keep' && [...(item.action.kept || [])].sort().join(',') === target) || null;
      }
      if (inner.type === 'deploy' && Array.isArray(inner.plan)) {
        const target = inner.plan.join(',');
        return legal.find(item => item.action.type === 'deploy' && (item.action.plan || []).join(',') === target) || null;
      }
      if (inner.type === 'storm' && Number.isInteger(inner.tower)) {
        return legal.find(item => item.action.type === 'storm' && item.action.tower === inner.tower) || null;
      }
      if (inner.type === 'buy' || inner.type === 'upgrade') {
        return legal.find(item => item.action.type === inner.type && (inner.tile === undefined || item.action.tile === inner.tile)) || null;
      }
      if (['draw', 'contract', 'tickets', 'roll', 'pass'].includes(inner.type)) {
        return legal.find(item => item.action.type === inner.type) || null;
      }
    }
  }
  return null;
}

// ---------- Manifests (motionarena.game_manifest.v3) ----------

const MANIFESTS = {
  caravan: {
    schema: 'motionarena.game_manifest.v3',
    game_id: 'caravan',
    title_zh: '驿路通商',
    title_en: 'Caravan Routes',
    tier: 'tier_s',
    rule_semver: RULE_SEMVER,
    adapter_type: 'node_turn',
    source: 'botstudio',
    decision_quantum_ticks: DEFAULT_QUANTUM_TICKS,
    max_decision_steps: caravanEngine.LIMITS.maxTurns,
    score_mode: 'node_authoritative',
    replay_capture_mode: 'deterministic_resim',
    pve_mode: 'turn_based_authoritative',
    entry_url: '/api/v3/node-arena/games/caravan',
    thumb_url: '',
    gate_probes: {
      load_ok: true,
      clock_drift_ms: 0,
      prng_seeded: true,
      input_ok: true,
      telemetry_hook: true
    },
    min_seats: 3,
    max_seats: 5,
    default_seats: 3,
    teams: 'free-for-all',
    summary_zh: '3–5 家商队铺设丝路廊道：集齐货票抢占线路，季节翻倍指定货物计价，暗置密契未达成扣半价。',
    summary_en: '3-5 caravans claim trade corridors using goods cards; each season doubles one goods type while unmet contracts subtract half value.',
    hidden_info: true,
    hidden_fields: ['hands', 'otherHands', 'contracts', 'contractDeck', 'deck', 'discard', 'seed', 'rng'],
    public_fields: ['round', 'phase', 'season', 'supply.market', 'supply.deck', 'supply.discard', 'supply.contractDeck', 'routes', 'players[].count', 'players[].wagons', 'players[].routePoints', 'players[].contractCount', 'players[].claimed', 'lastClaim', 'finalTurns'],
    controls_hint: '轮到你时点击摸牌、取市集货票、占领廊道或加接密契。',
    engine_rules_version: 'caravan/1'
  },
  rails: {
    schema: 'motionarena.game_manifest.v3',
    game_id: 'rails',
    title_zh: '铁道计划',
    title_en: 'Rails',
    tier: 'tier_s',
    rule_semver: RULE_SEMVER,
    adapter_type: 'node_turn',
    source: 'botstudio',
    decision_quantum_ticks: DEFAULT_QUANTUM_TICKS,
    max_decision_steps: 240,
    score_mode: 'node_authoritative',
    replay_capture_mode: 'deterministic_resim',
    pve_mode: 'turn_based_authoritative',
    entry_url: '/api/v3/node-arena/games/rails',
    thumb_url: '',
    gate_probes: {
      load_ok: true,
      clock_drift_ms: 0,
      prng_seeded: true,
      input_ok: true,
      telemetry_hook: true
    },
    min_seats: 2,
    max_seats: 4,
    default_seats: 2,
    teams: 'free-for-all',
    summary_zh: '2–4 名筑路师竞建铁路网：起手暗选运输任务，收集车皮牌并连通目标城市获取高分。',
    summary_en: '2-4 builders draft private destination tickets, collect train cards, and claim corridors to connect cities.',
    hidden_info: true,
    hidden_fields: ['hands', 'ticketsHeld', 'offer', 'deck', 'discard', 'ticketDeck', 'seed', 'rng'],
    public_fields: ['turn', 'phase', 'market', 'deckCount', 'discardCount', 'ticketDeckCount', 'routes', 'players[].trains', 'players[].routes'],
    controls_hint: '草拟阶段勾选保留运输任务；回合内可取面上牌、盲摸、修筑线路或再领任务。',
    engine_rules_version: '1.0.0'
  },
  tycoon: {
    schema: 'motionarena.game_manifest.v3',
    game_id: 'tycoon',
    title_zh: '大富翁',
    title_en: 'Tycoon',
    tier: 'tier_s',
    rule_semver: RULE_SEMVER,
    adapter_type: 'node_turn',
    source: 'botstudio',
    decision_quantum_ticks: DEFAULT_QUANTUM_TICKS,
    max_decision_steps: 180,
    score_mode: 'node_authoritative',
    replay_capture_mode: 'deterministic_resim',
    pve_mode: 'turn_based_authoritative',
    entry_url: '/api/v3/node-arena/games/tycoon',
    thumb_url: '',
    gate_probes: {
      load_ok: true,
      clock_drift_ms: 0,
      prng_seeded: true,
      input_ok: true,
      telemetry_hook: true
    },
    min_seats: 2,
    max_seats: 4,
    default_seats: 2,
    teams: 'free-for-all',
    summary_zh: '2–4 人 24 格环形棋盘经营赛：摇骰购房、凑齐街区收双倍租金，15 轮后按净资产决胜。',
    summary_en: '2-4 player 24-tile ring board game: roll dice, buy and upgrade districts, collect rents, and win by net worth after 15 rounds.',
    hidden_info: false,
    hidden_fields: ['eventDeck', 'seed', 'rng'],
    public_fields: ['turn', 'round', 'phase', 'tiles', 'players[].cash', 'players[].position', 'players[].bankrupt', 'players[].properties', 'players[].netWorth', 'lastRoll', 'lastEvent', 'eventDeckCount'],
    controls_hint: '点击摇骰子推进棋子；落到空地或自有地块时选择买下、升级或跳过。',
    engine_rules_version: '1.0.0'
  },
  'lantern-watch': {
    schema: 'motionarena.game_manifest.v3',
    game_id: 'lantern-watch',
    title_zh: '灯塔守夜',
    title_en: 'Lantern Watch',
    tier: 'tier_s',
    rule_semver: RULE_SEMVER,
    adapter_type: 'node_turn',
    source: 'botstudio',
    decision_quantum_ticks: DEFAULT_QUANTUM_TICKS,
    max_decision_steps: 42,
    score_mode: 'node_authoritative',
    replay_capture_mode: 'deterministic_resim',
    pve_mode: 'turn_based_authoritative',
    entry_url: '/api/v3/node-arena/games/lantern-watch',
    thumb_url: '',
    gate_probes: {
      load_ok: true,
      clock_drift_ms: 0,
      prng_seeded: true,
      input_ok: true,
      telemetry_hook: true
    },
    min_seats: 3,
    max_seats: 6,
    default_seats: 4,
    teams: 'free-for-all',
    summary_zh: '3–6 人心理布防：每轮公开 3 座候选塔与所需灯数，全员暗置 2 盏灯，守夜人选择风暴落点结算。',
    summary_en: '3-6 player hidden-allocation game: everyone secretly assigns 2 lamps to towers before the rotating watchman picks the storm strike.',
    hidden_info: true,
    hidden_fields: ['deployments', 'players[].lamps', 'lampCounts', 'stormTower', 'stormTarget', 'seed'],
    public_fields: ['turn', 'phase', 'round', 'rounds', 'watchmanBotId', 'candidates', 'towers', 'lampsAvailable', 'heldTowers', 'lastRound', 'players[].score', 'players[].isWatchman', 'players[].deployed'],
    controls_hint: '布防阶段选择两盏灯的放置组合；守夜人在风暴阶段指定一座候选塔。',
    engine_rules_version: lanternEngine.RULES_VERSION
  },
  'sealed-bid': {
    schema: 'motionarena.game_manifest.v3',
    game_id: 'sealed-bid',
    title_zh: '暗标拍卖会',
    title_en: 'Sealed-Bid Auction',
    tier: 'tier_s',
    rule_semver: RULE_SEMVER,
    adapter_type: 'node_turn',
    source: 'botstudio',
    decision_quantum_ticks: DEFAULT_QUANTUM_TICKS,
    max_decision_steps: 240,
    score_mode: 'node_authoritative',
    replay_capture_mode: 'deterministic_resim',
    pve_mode: 'turn_based_authoritative',
    entry_url: '/api/v3/node-arena/games/sealed-bid',
    thumb_url: '',
    gate_probes: {
      load_ok: true,
      clock_drift_ms: 0,
      prng_seeded: true,
      input_ok: true,
      telemetry_hook: true
    },
    min_seats: 2,
    max_seats: 6,
    default_seats: 3,
    teams: 'free-for-all',
    summary_zh: '2–6 人 8 件古玩竞拍：公开底价与当场出价，钱袋与偏好门类各自保密，集齐同门 3 件额外 +6 分。',
    summary_en: '2-6 player auction across 8 lots: purses and doubled favoured families stay private; three lots in one family grant +6 bonus.',
    hidden_info: true,
    hidden_fields: ['purses', 'favors', 'players[].purse', 'players[].remaining', 'players[].favor', 'players[].favorLabel', 'players[].favorLabelEn', 'players[].value', 'upcomingLots', 'seed'],
    public_fields: ['turn', 'phase', 'lot', 'high', 'activeBotIds', 'minimumBid', 'purseBand', 'lotsTotal', 'setBonus', 'awards', 'unsold', 'players[].spent', 'players[].passed', 'players[].highBid', 'players[].lotCount', 'players[].lots'],
    controls_hint: '在当前最高价之上选择加价或放弃；关注自己的银两余额与偏好门类。',
    engine_rules_version: sealedBidEngine.RULES_VERSION
  }
};

// ---------- Per-Game Adapter Factories ----------

function createCaravanAdapter() {
  const manifest = MANIFESTS.caravan;
  const gameId = 'caravan';

  return {
    gameId,
    manifest,
    createSession(seed, opts = {}) {
      const coercedSeed = coerceSeed(seed);
      const seats = resolveSeats(opts, manifest.min_seats, manifest.max_seats, manifest.default_seats);
      const dealer = Number.isInteger(opts.dealer) ? opts.dealer : 0;
      let state = caravanEngine.create(seats, coercedSeed, dealer);
      let tick = 0;
      let stepIndex = 0;
      const publicLog = [];

      const session = {
        gameId,
        seed: coercedSeed,
        ruleSemver: RULE_SEMVER,
        quantumTicks: DEFAULT_QUANTUM_TICKS,
        seats,
        get state() { return state; },
        get tick() { return tick; },
        get stepIndex() { return stepIndex; },
        get done() { return Boolean(state.result); },

        getRawViewForSeat(seatId) {
          const canonical = normalizeSeatId(seatId, seats);
          if (!canonical) return caravanEngine.observe(state, '__public__', { reveal: false });
          return cloneJsonSafe(caravanEngine.observe(state, canonical, { reveal: false }));
        },

        getFullPublicView() {
          const view = caravanEngine.observe(state, '__public__', { reveal: false });
          return cloneJsonSafe(view);
        },

        getActiveSeats() {
          if (state.result) return [];
          return [seats[state.current]];
        },

        getLegalActions(seatId) {
          if (state.result) return [];
          const canonical = normalizeSeatId(seatId, seats);
          if (!canonical || canonical !== seats[state.current]) return [];
          return caravanEngine.actions(state).map(a => ({
            id: a.id,
            label: a.label,
            kind: a.type,
            action: cloneJsonSafe({
              id: a.id,
              type: a.type,
              ...(a.routeId ? { routeId: a.routeId } : {}),
              ...(a.color ? { color: a.color } : {}),
              ...(Array.isArray(a.cards) ? { cards: a.cards } : {}),
              ...(Number.isInteger(a.marketIndex) ? { marketIndex: a.marketIndex } : {}),
              ...(Number.isInteger(a.count) ? { count: a.count } : {})
            })
          }));
        },

        step(seatId, action) {
          if (state.result) {
            return { ok: false, error: 'Game already finished', appliedAction: null, events: [], done: true, tickDelta: 0 };
          }
          const canonical = normalizeSeatId(seatId, seats);
          if (!canonical) {
            return { ok: false, error: `Unknown seat: ${seatId}`, appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          if (canonical !== seats[state.current]) {
            return { ok: false, error: `Not ${canonical}'s turn (active: ${seats[state.current]})`, appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          const legal = session.getLegalActions(canonical);
          const matched = resolveLegalAction(legal, action);
          if (!matched) {
            return { ok: false, error: 'Illegal action for current caravan state', appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          try {
            const res = caravanEngine.apply(state, { id: matched.id });
            state = res.state;
            stepIndex += 1;
            tick += DEFAULT_QUANTUM_TICKS;
            const pubEvent = {
              turn: res.event.turn,
              seatId: canonical,
              type: res.event.type,
              label: res.event.type === 'contract'
                ? '加接了 1 张密契'
                : res.event.type === 'draw'
                  ? '盲摸了货票'
                  : String(res.event.label || res.event.type)
            };
            appendPublicLog(publicLog, pubEvent);
            return {
              ok: true,
              appliedAction: matched.action,
              events: [pubEvent],
              done: Boolean(state.result),
              tickDelta: DEFAULT_QUANTUM_TICKS
            };
          } catch (err) {
            return { ok: false, error: err?.message || 'Engine apply failed', appliedAction: null, events: [], done: Boolean(state.result), tickDelta: 0 };
          }
        },

        chooseDefaultAction(seatId) {
          const legal = session.getLegalActions(seatId);
          if (!legal.length) return null;
          const rawLegal = caravanEngine.actions(state);
          const chosenId = caravanEngine.choose(state, rawLegal);
          return legal.find(item => item.id === chosenId) || legal[0];
        },

        getSeatScores() {
          if (state.result && state.result.scores) {
            return cloneJsonSafe(state.result.scores);
          }
          const out = {};
          seats.forEach((id, i) => { out[id] = state.routePoints[i] || 0; });
          return out;
        },

        getWinners() {
          if (!state.result) return [];
          return [...(state.result.winnerBotIds || [])];
        },

        getTelemetryPulse(seatId) {
          const canonical = normalizeSeatId(seatId, seats) || seats[0];
          const seatIdx = seats.indexOf(canonical);
          const scores = session.getSeatScores();
          const winners = session.getWinners();
          const maxScore = Math.max(0, ...Object.values(scores));
          const myScore = scores[canonical] || 0;
          const wagonStart = caravanEngine.LIMITS.wagons[seats.length] || 20;
          const minWagonsLeft = Math.min(...state.wagons);
          const wagonProgress = ((wagonStart - minWagonsLeft) / Math.max(1, wagonStart - caravanEngine.LIMITS.wagonTrigger)) * 100;
          const turnProgress = (stepIndex / manifest.max_decision_steps) * 100;
          const progress = state.result ? 100 : Math.max(wagonProgress, turnProgress);
          const wagonsRemainingRatio = (state.wagons[seatIdx] || 0) / wagonStart;
          const trailGap = Math.max(0, maxScore - myScore) / Math.max(8, maxScore);
          const danger = state.result
            ? (winners.includes(canonical) ? 0 : 1)
            : clamp(0.55 * trailGap + 0.45 * (1 - wagonsRemainingRatio), 0, 1);
          return {
            score_norm: round4(state.result ? clamp(myScore / Math.max(12, maxScore), 0, 1) : clamp(myScore / 24, 0, 1)),
            progress_pct: round2Pct(progress),
            danger_index: round4(danger),
            terminal_state: Boolean(state.result),
            win_prob: computeWinProbFromScores(scores, canonical, Boolean(state.result), winners)
          };
        },

        getSummary() {
          const winners = session.getWinners();
          return {
            phase: state.phase,
            round: state.round + 1,
            maxRounds: null,
            activeSeats: session.getActiveSeats(),
            scores: session.getSeatScores(),
            winners,
            draw: Boolean(state.result?.draw),
            reason: state.result?.reason || null,
            publicLog: cloneJsonSafe(publicLog),
            boardMeta: {
              seasonHot: state.hot,
              seasonIndex: state.seasonIndex,
              marketSize: state.market.length,
              deckCount: state.deck.length,
              discardCount: state.discard.length,
              contractDeckCount: state.contractDeck.length,
              claimedRoutes: Object.keys(state.owner).length,
              totalRoutes: caravanMap.ROUTES.length,
              finalTurns: state.final,
              maxTurns: caravanEngine.LIMITS.maxTurns
            }
          };
        },

        getHiddenSecrets(seatId) {
          const canonical = normalizeSeatId(seatId, seats);
          const selfIdx = canonical ? seats.indexOf(canonical) : -1;
          const secrets = [];
          if (!state.result) {
            state.contracts.forEach((list, idx) => {
              if (idx === selfIdx) return;
              for (const contractId of list) secrets.push(contractId);
            });
            for (const contractId of state.contractDeck) {
              secrets.push(contractId);
            }
          }
          if (isNonTrivialSeed(coercedSeed)) {
            secrets.push(String(coercedSeed));
          }
          return secrets;
        }
      };

      return session;
    }
  };
}

function createRailsAdapter() {
  const manifest = MANIFESTS.rails;
  const gameId = 'rails';

  return {
    gameId,
    manifest,
    createSession(seed, opts = {}) {
      const coercedSeed = coerceSeed(seed);
      const seats = resolveSeats(opts, manifest.min_seats, manifest.max_seats, manifest.default_seats);
      const dealer = Number.isInteger(opts.dealer) ? opts.dealer : 0;
      let state = railsEngine.start('rails', seats, coercedSeed, dealer);
      let tick = 0;
      let stepIndex = 0;
      const publicLog = [];

      const session = {
        gameId,
        seed: coercedSeed,
        ruleSemver: RULE_SEMVER,
        quantumTicks: DEFAULT_QUANTUM_TICKS,
        seats,
        get state() { return state; },
        get tick() { return tick; },
        get stepIndex() { return stepIndex; },
        get done() { return Boolean(state.result); },

        getRawViewForSeat(seatId) {
          const canonical = normalizeSeatId(seatId, seats);
          if (!canonical) return railsEngine.observe(state, '__public__', { reveal: false });
          return cloneJsonSafe(railsEngine.observe(state, canonical, { reveal: false }));
        },

        getFullPublicView() {
          return cloneJsonSafe(railsEngine.observe(state, '__public__', { reveal: false }));
        },

        getActiveSeats() {
          if (state.result) return [];
          return [seats[state.current]];
        },

        getLegalActions(seatId) {
          if (state.result) return [];
          const canonical = normalizeSeatId(seatId, seats);
          if (!canonical || canonical !== seats[state.current]) return [];
          return railsEngine.legalActions(state).map(a => ({
            id: a.id,
            label: a.label,
            kind: a.type,
            action: cloneJsonSafe({
              id: a.id,
              type: a.type,
              ...(Array.isArray(a.kept) ? { kept: a.kept } : {}),
              ...(a.from ? { from: a.from } : {}),
              ...(Number.isInteger(a.index) ? { index: a.index } : {}),
              ...(a.color ? { color: a.color } : {}),
              ...(a.routeId ? { routeId: a.routeId } : {})
            })
          }));
        },

        step(seatId, action) {
          if (state.result) {
            return { ok: false, error: 'Game already finished', appliedAction: null, events: [], done: true, tickDelta: 0 };
          }
          const canonical = normalizeSeatId(seatId, seats);
          if (!canonical) {
            return { ok: false, error: `Unknown seat: ${seatId}`, appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          if (canonical !== seats[state.current]) {
            return { ok: false, error: `Not ${canonical}'s turn (active: ${seats[state.current]})`, appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          const legal = session.getLegalActions(canonical);
          const matched = resolveLegalAction(legal, action);
          if (!matched) {
            return { ok: false, error: 'Illegal action for current rails state', appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          try {
            const res = railsEngine.apply(state, matched.id);
            state = res.state;
            stepIndex += 1;
            tick += DEFAULT_QUANTUM_TICKS;
            // CRITICAL ANTI-FOG: raw rails `keep` event.label exposes secret ticket endpoints!
            const sanitizedLabel = res.event.type === 'keep'
              ? `保留了 ${(matched.action.kept || []).length} 张运输任务`
              : String(res.event.label || res.event.type);
            const pubEvent = {
              turn: res.event.turn,
              seatId: canonical,
              type: res.event.type,
              label: sanitizedLabel
            };
            appendPublicLog(publicLog, pubEvent);
            return {
              ok: true,
              appliedAction: matched.action,
              events: [pubEvent],
              done: Boolean(state.result),
              tickDelta: DEFAULT_QUANTUM_TICKS
            };
          } catch (err) {
            return { ok: false, error: err?.message || 'Engine apply failed', appliedAction: null, events: [], done: Boolean(state.result), tickDelta: 0 };
          }
        },

        chooseDefaultAction(seatId) {
          const legal = session.getLegalActions(seatId);
          if (!legal.length) return null;
          const chosenId = railsEngine.choose(state);
          return legal.find(item => item.id === chosenId) || legal[0];
        },

        getSeatScores() {
          if (state.result && state.result.scores) {
            return cloneJsonSafe(state.result.scores);
          }
          const out = {};
          seats.forEach((id, i) => {
            let routePts = 0;
            for (const routeId of state.claimed[i]) {
              const r = railsMap.routeById[routeId];
              routePts += (r && railsMap.ROUTE_SCORE[r.length]) || 0;
            }
            out[id] = routePts;
          });
          return out;
        },

        getWinners() {
          if (!state.result) return [];
          if (state.result.winnerBotIds && state.result.winnerBotIds.length) {
            return [...state.result.winnerBotIds];
          }
          return [...(state.result.drawBotIds || [])];
        },

        getTelemetryPulse(seatId) {
          const canonical = normalizeSeatId(seatId, seats) || seats[0];
          const seatIdx = seats.indexOf(canonical);
          const scores = session.getSeatScores();
          const winners = session.getWinners();
          const maxScore = Math.max(0, ...Object.values(scores));
          const myScore = scores[canonical] || 0;
          const minTrains = Math.min(...state.trains);
          const trainProgress = ((railsMap.TRAINS_PER_PLAYER - minTrains) / Math.max(1, railsMap.TRAINS_PER_PLAYER - 2)) * 100;
          const turnProgress = (stepIndex / manifest.max_decision_steps) * 100;
          const progress = state.result ? 100 : Math.max(trainProgress, turnProgress);
          const gap = Math.max(0, maxScore - myScore) / Math.max(10, maxScore);
          const trainPressure = 1 - (state.trains[seatIdx] || 0) / railsMap.TRAINS_PER_PLAYER;
          const danger = state.result
            ? (winners.includes(canonical) ? 0 : 1)
            : clamp(0.6 * gap + 0.4 * trainPressure, 0, 1);
          return {
            score_norm: round4(state.result ? clamp((myScore + 20) / Math.max(40, maxScore + 20), 0, 1) : clamp(myScore / 30, 0, 1)),
            progress_pct: round2Pct(progress),
            danger_index: round4(danger),
            terminal_state: Boolean(state.result),
            win_prob: computeWinProbFromScores(scores, canonical, Boolean(state.result), winners)
          };
        },

        getSummary() {
          const winners = session.getWinners();
          return {
            phase: state.phase,
            round: Math.floor(state.turn / seats.length) + 1,
            maxRounds: null,
            activeSeats: session.getActiveSeats(),
            scores: session.getSeatScores(),
            winners,
            draw: Boolean(state.result?.drawBotIds?.length > 1),
            reason: state.result?.reason || null,
            publicLog: cloneJsonSafe(publicLog),
            boardMeta: {
              marketSize: state.market.filter(Boolean).length,
              deckCount: state.deck.length,
              discardCount: state.discard.length,
              ticketDeckCount: state.ticketDeck.length,
              claimedRoutes: Object.keys(state.owner).length,
              totalRoutes: railsMap.ROUTES.length,
              finalRound: state.finalRound,
              drawsLeft: state.drawsLeft
            }
          };
        },

        getHiddenSecrets(seatId) {
          const canonical = normalizeSeatId(seatId, seats);
          const selfIdx = canonical ? seats.indexOf(canonical) : -1;
          const secrets = [];
          if (!state.result) {
            state.ticketsHeld.forEach((list, idx) => {
              if (idx === selfIdx) return;
              for (const ticketId of list) {
                secrets.push(railsEngine.ticketLabel(ticketId));
              }
            });
            if (Array.isArray(state.offer) && state.current !== selfIdx) {
              for (const ticketId of state.offer) {
                secrets.push(railsEngine.ticketLabel(ticketId));
              }
            }
            for (const ticketId of state.ticketDeck) {
              secrets.push(railsEngine.ticketLabel(ticketId));
            }
          }
          if (isNonTrivialSeed(coercedSeed)) {
            secrets.push(String(coercedSeed));
          }
          return secrets;
        }
      };

      return session;
    }
  };
}

function createTycoonAdapter() {
  const manifest = MANIFESTS.tycoon;
  const gameId = 'tycoon';

  return {
    gameId,
    manifest,
    createSession(seed, opts = {}) {
      const coercedSeed = coerceSeed(seed);
      const seats = resolveSeats(opts, manifest.min_seats, manifest.max_seats, manifest.default_seats);
      const dealer = Number.isInteger(opts.dealer) ? opts.dealer : 0;
      let state = tycoonEngine.start('tycoon', seats, coercedSeed, dealer);
      let tick = 0;
      let stepIndex = 0;
      const publicLog = [];

      const session = {
        gameId,
        seed: coercedSeed,
        ruleSemver: RULE_SEMVER,
        quantumTicks: DEFAULT_QUANTUM_TICKS,
        seats,
        get state() { return state; },
        get tick() { return tick; },
        get stepIndex() { return stepIndex; },
        get done() { return Boolean(state.result); },

        getRawViewForSeat(seatId) {
          const canonical = normalizeSeatId(seatId, seats) || seats[0];
          return cloneJsonSafe(tycoonEngine.observe(state, canonical, { reveal: false }));
        },

        getFullPublicView() {
          return cloneJsonSafe(tycoonEngine.observe(state, '__public__', { reveal: false }));
        },

        getActiveSeats() {
          if (state.result) return [];
          return [seats[state.current]];
        },

        getLegalActions(seatId) {
          if (state.result) return [];
          const canonical = normalizeSeatId(seatId, seats);
          if (!canonical || canonical !== seats[state.current]) return [];
          return tycoonEngine.legalActions(state).map(a => ({
            id: a.id,
            label: a.label,
            kind: a.type,
            action: cloneJsonSafe({
              id: a.id,
              type: a.type,
              ...(Number.isInteger(a.tile) ? { tile: a.tile } : {})
            })
          }));
        },

        step(seatId, action) {
          if (state.result) {
            return { ok: false, error: 'Game already finished', appliedAction: null, events: [], done: true, tickDelta: 0 };
          }
          const canonical = normalizeSeatId(seatId, seats);
          if (!canonical) {
            return { ok: false, error: `Unknown seat: ${seatId}`, appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          if (canonical !== seats[state.current]) {
            return { ok: false, error: `Not ${canonical}'s turn (active: ${seats[state.current]})`, appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          const legal = session.getLegalActions(canonical);
          const matched = resolveLegalAction(legal, action);
          if (!matched) {
            return { ok: false, error: 'Illegal action for current tycoon state', appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          try {
            const res = tycoonEngine.apply(state, matched.id);
            state = res.state;
            stepIndex += 1;
            tick += DEFAULT_QUANTUM_TICKS;
            const pubEvent = {
              turn: res.event.turn,
              seatId: canonical,
              type: res.event.type,
              label: String(res.event.label || res.event.type)
            };
            appendPublicLog(publicLog, pubEvent);
            return {
              ok: true,
              appliedAction: matched.action,
              events: [pubEvent],
              done: Boolean(state.result),
              tickDelta: DEFAULT_QUANTUM_TICKS
            };
          } catch (err) {
            return { ok: false, error: err?.message || 'Engine apply failed', appliedAction: null, events: [], done: Boolean(state.result), tickDelta: 0 };
          }
        },

        chooseDefaultAction(seatId) {
          const legal = session.getLegalActions(seatId);
          if (!legal.length) return null;
          const chosenId = tycoonEngine.choose(state);
          return legal.find(item => item.id === chosenId) || legal[0];
        },

        getSeatScores() {
          if (state.result && state.result.scores) {
            return cloneJsonSafe(state.result.scores);
          }
          const out = {};
          seats.forEach((id, i) => {
            out[id] = state.bankrupt[i] ? 0 : tycoonEngine.netWorthOf(i, state);
          });
          return out;
        },

        getWinners() {
          if (!state.result) return [];
          if (state.result.winnerBotIds && state.result.winnerBotIds.length) {
            return [...state.result.winnerBotIds];
          }
          return [...(state.result.drawBotIds || [])];
        },

        getTelemetryPulse(seatId) {
          const canonical = normalizeSeatId(seatId, seats) || seats[0];
          const seatIdx = seats.indexOf(canonical);
          const scores = session.getSeatScores();
          const winners = session.getWinners();
          const maxScore = Math.max(0, ...Object.values(scores));
          const myScore = scores[canonical] || 0;
          const isBankrupt = Boolean(state.bankrupt[seatIdx]);
          const progress = state.result ? 100 : ((state.round - 1) / tycoonMap.ROUNDS) * 100;
          const cashRatio = clamp((state.cash[seatIdx] || 0) / 600, 0, 1);
          const gap = Math.max(0, maxScore - myScore) / Math.max(500, maxScore);
          const danger = isBankrupt
            ? 1
            : state.result
              ? (winners.includes(canonical) ? 0 : round4(gap))
              : clamp(0.55 * (1 - cashRatio) + 0.45 * gap, 0, 1);
          return {
            score_norm: round4(isBankrupt ? 0 : clamp(myScore / Math.max(tycoonMap.START_CASH * 2, maxScore), 0, 1)),
            progress_pct: round2Pct(progress),
            danger_index: round4(danger),
            terminal_state: Boolean(state.result),
            win_prob: isBankrupt ? 0 : computeWinProbFromScores(scores, canonical, Boolean(state.result), winners)
          };
        },

        getSummary() {
          const winners = session.getWinners();
          return {
            phase: state.phase,
            round: state.round,
            maxRounds: tycoonMap.ROUNDS,
            activeSeats: session.getActiveSeats(),
            scores: session.getSeatScores(),
            winners,
            draw: Boolean(state.result?.drawBotIds?.length > 1),
            reason: state.result?.reason || null,
            publicLog: cloneJsonSafe(publicLog),
            boardMeta: {
              tileCount: tycoonMap.TILES.length,
              ownedCount: Object.keys(state.owners).length,
              eventDeckCount: state.eventDeck.length,
              lastRoll: state.lastRoll ? { seatId: seats[state.lastRoll.seat], dice: [...state.lastRoll.dice] } : null,
              lastEvent: state.lastEvent ? { seatId: seats[state.lastEvent.seat], text: state.lastEvent.text } : null
            }
          };
        },

        getHiddenSecrets() {
          const secrets = [`eventDeck:${state.eventDeck.join(',')}`];
          if (isNonTrivialSeed(coercedSeed)) {
            secrets.push(String(coercedSeed));
          }
          return secrets;
        }
      };

      return session;
    }
  };
}

function createLanternWatchAdapter() {
  const manifest = MANIFESTS['lantern-watch'];
  const gameId = 'lantern-watch';

  return {
    gameId,
    manifest,
    createSession(seed, opts = {}) {
      const coercedSeed = coerceSeed(seed);
      const seats = resolveSeats(opts, manifest.min_seats, manifest.max_seats, manifest.default_seats);
      const dealer = Number.isInteger(opts.dealer) ? opts.dealer : 0;
      let state = lanternEngine.create(seats, coercedSeed, dealer);
      let tick = 0;
      let stepIndex = 0;
      const publicLog = [];

      const session = {
        gameId,
        seed: coercedSeed,
        ruleSemver: RULE_SEMVER,
        quantumTicks: DEFAULT_QUANTUM_TICKS,
        seats,
        get state() { return state; },
        get tick() { return tick; },
        get stepIndex() { return stepIndex; },
        get done() { return Boolean(state.result); },

        getRawViewForSeat(seatId) {
          const canonical = normalizeSeatId(seatId, seats);
          if (!canonical) return cloneJsonSafe(lanternEngine.observe(state, '__public__', { reveal: false }));
          return cloneJsonSafe(lanternEngine.observe(state, canonical, { reveal: false }));
        },

        getFullPublicView() {
          return cloneJsonSafe(lanternEngine.observe(state, '__public__', { reveal: false }));
        },

        getActiveSeats() {
          if (state.result) return [];
          const idx = state.phase === 'storm' ? state.watchman : state.order[state.cursor];
          return idx !== undefined && idx !== null && seats[idx] ? [seats[idx]] : [];
        },

        getLegalActions(seatId) {
          if (state.result) return [];
          const canonical = normalizeSeatId(seatId, seats);
          const active = session.getActiveSeats();
          if (!canonical || !active.includes(canonical)) return [];
          return lanternEngine.actions(state).map(a => ({
            id: a.id,
            label: a.label,
            kind: a.type,
            action: cloneJsonSafe({
              id: a.id,
              type: a.type,
              ...(Array.isArray(a.plan) ? { plan: a.plan } : {}),
              ...(Number.isInteger(a.tower) ? { tower: a.tower } : {})
            })
          }));
        },

        step(seatId, action) {
          if (state.result) {
            return { ok: false, error: 'Game already finished', appliedAction: null, events: [], done: true, tickDelta: 0 };
          }
          const canonical = normalizeSeatId(seatId, seats);
          const active = session.getActiveSeats();
          if (!canonical) {
            return { ok: false, error: `Unknown seat: ${seatId}`, appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          if (!active.includes(canonical)) {
            return { ok: false, error: `Not ${canonical}'s turn (active: ${active[0] || 'none'})`, appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          const legal = session.getLegalActions(canonical);
          const matched = resolveLegalAction(legal, action);
          if (!matched) {
            return { ok: false, error: 'Illegal action for current lantern-watch state', appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          try {
            const res = lanternEngine.apply(state, matched.id);
            state = res.state;
            stepIndex += 1;
            tick += DEFAULT_QUANTUM_TICKS;
            // CRITICAL ANTI-FOG: raw `deploy` event.label & actionId (`d0..d9`) leak exact lamp plans!
            const sanitizedLabel = res.event.type === 'deploy'
              ? '已暗中布防 2 盏灯'
              : String(res.event.label || res.event.type);
            const pubEvent = {
              turn: res.event.turn,
              seatId: canonical,
              type: res.event.type,
              label: sanitizedLabel
            };
            appendPublicLog(publicLog, pubEvent);
            return {
              ok: true,
              appliedAction: matched.action,
              events: [pubEvent],
              done: Boolean(state.result),
              tickDelta: DEFAULT_QUANTUM_TICKS
            };
          } catch (err) {
            return { ok: false, error: err?.message || 'Engine apply failed', appliedAction: null, events: [], done: Boolean(state.result), tickDelta: 0 };
          }
        },

        chooseDefaultAction(seatId) {
          const legal = session.getLegalActions(seatId);
          if (!legal.length) return null;
          const chosenId = lanternEngine.choose(state);
          return legal.find(item => item.id === chosenId) || legal[0];
        },

        getSeatScores() {
          return cloneJsonSafe(state.result?.scores || state.scores);
        },

        getWinners() {
          if (!state.result) return [];
          return [...(state.result.winnerBotIds || [])];
        },

        getTelemetryPulse(seatId) {
          const canonical = normalizeSeatId(seatId, seats) || seats[0];
          const scores = session.getSeatScores();
          const winners = session.getWinners();
          const maxScore = Math.max(0, ...Object.values(scores));
          const myScore = scores[canonical] || 0;
          const totalSteps = Math.max(1, state.rounds * (seats.length + 1));
          const progress = state.result ? 100 : (stepIndex / totalSteps) * 100;
          const gap = Math.max(0, maxScore - myScore) / Math.max(1, state.rounds);
          const danger = state.result
            ? (winners.includes(canonical) ? 0 : 1)
            : clamp(0.25 + 0.75 * gap, 0, 1);
          return {
            score_norm: round4(clamp(myScore / Math.max(1, state.rounds), 0, 1)),
            progress_pct: round2Pct(progress),
            danger_index: round4(danger),
            terminal_state: Boolean(state.result),
            win_prob: computeWinProbFromScores(scores, canonical, Boolean(state.result), winners)
          };
        },

        getSummary() {
          const winners = session.getWinners();
          return {
            phase: state.phase,
            round: state.round,
            maxRounds: state.rounds,
            activeSeats: session.getActiveSeats(),
            scores: session.getSeatScores(),
            winners,
            draw: winners.length > 1,
            reason: state.result?.reason || null,
            publicLog: cloneJsonSafe(publicLog),
            boardMeta: {
              watchmanSeatId: seats[state.watchman],
              candidates: state.candidates.map(idx => ({
                tower: idx,
                id: lanternEngine.TOWER_NAMES[idx].id,
                label: lanternEngine.TOWER_NAMES[idx].label,
                needed: state.needed[idx] || 1
              })),
              lastRound: state.lastRound ? cloneJsonSafe(state.lastRound) : null
            }
          };
        },

        getHiddenSecrets(seatId) {
          const canonical = normalizeSeatId(seatId, seats);
          const selfIdx = canonical ? seats.indexOf(canonical) : -1;
          const secrets = [];
          if (!state.result) {
            state.deployments.forEach((plan, idx) => {
              if (!plan || idx === selfIdx) return;
              secrets.push(`deploy:${seats[idx]}:${plan.join('-')}`);
            });
            if (state.stormTower !== null && state.watchman !== selfIdx) {
              secrets.push(`stormTower:${state.stormTower}`);
            }
          }
          if (isNonTrivialSeed(coercedSeed)) {
            secrets.push(String(coercedSeed));
          }
          return secrets;
        }
      };

      return session;
    }
  };
}

function createSealedBidAdapter() {
  const manifest = MANIFESTS['sealed-bid'];
  const gameId = 'sealed-bid';

  function buildLegalWithIds(state) {
    return sealedBidEngine.actions(state).map(a => {
      const id = a.type === 'bid' ? `bid_${a.amount}` : 'pass';
      return {
        id,
        type: a.type,
        ...(a.type === 'bid' ? { amount: a.amount } : {}),
        label: a.label,
        labelEn: a.labelEn
      };
    });
  }

  return {
    gameId,
    manifest,
    createSession(seed, opts = {}) {
      const coercedSeed = coerceSeed(seed);
      const seats = resolveSeats(opts, manifest.min_seats, manifest.max_seats, manifest.default_seats);
      const dealer = Number.isInteger(opts.dealer) ? opts.dealer : 0;
      let state = sealedBidEngine.create(seats, coercedSeed, dealer);
      let tick = 0;
      let stepIndex = 0;
      const publicLog = [];

      const session = {
        gameId,
        seed: coercedSeed,
        ruleSemver: RULE_SEMVER,
        quantumTicks: DEFAULT_QUANTUM_TICKS,
        seats,
        get state() { return state; },
        get tick() { return tick; },
        get stepIndex() { return stepIndex; },
        get done() { return Boolean(state.result); },

        getRawViewForSeat(seatId) {
          const canonical = normalizeSeatId(seatId, seats);
          if (!canonical) return cloneJsonSafe(sealedBidEngine.observe(state, '__public__', { reveal: false }));
          return cloneJsonSafe(sealedBidEngine.observe(state, canonical, { reveal: false }));
        },

        getFullPublicView() {
          return cloneJsonSafe(sealedBidEngine.observe(state, '__public__', { reveal: false }));
        },

        getActiveSeats() {
          if (state.result || state.current < 0) return [];
          return [seats[state.current]];
        },

        getLegalActions(seatId) {
          if (state.result || state.current < 0) return [];
          const canonical = normalizeSeatId(seatId, seats);
          if (!canonical || canonical !== seats[state.current]) return [];
          return buildLegalWithIds(state).map(a => ({
            id: a.id,
            label: a.label,
            kind: a.type,
            action: cloneJsonSafe({
              id: a.id,
              type: a.type,
              ...(a.type === 'bid' ? { amount: a.amount } : {})
            })
          }));
        },

        step(seatId, action) {
          if (state.result) {
            return { ok: false, error: 'Game already finished', appliedAction: null, events: [], done: true, tickDelta: 0 };
          }
          const canonical = normalizeSeatId(seatId, seats);
          if (!canonical) {
            return { ok: false, error: `Unknown seat: ${seatId}`, appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          if (state.current < 0 || canonical !== seats[state.current]) {
            return { ok: false, error: `Not ${canonical}'s turn (active: ${seats[state.current] || 'none'})`, appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          const legal = session.getLegalActions(canonical);
          const matched = resolveLegalAction(legal, action);
          if (!matched) {
            return { ok: false, error: 'Illegal action for current sealed-bid state', appliedAction: null, events: [], done: false, tickDelta: 0 };
          }
          try {
            const lotBefore = state.lotIndex;
            const engineAction = matched.action.type === 'bid'
              ? { type: 'bid', amount: matched.action.amount }
              : { type: 'pass' };
            const res = sealedBidEngine.apply(state, engineAction);
            state = res.state;
            stepIndex += 1;
            tick += DEFAULT_QUANTUM_TICKS;
            const lotResolved = Boolean(state.result) || state.lotIndex > lotBefore;
            const isBid = res.event.type === 'bid';
            const rawLabel = String(res.event.label || res.event.type);
            const safeLabel = (isBid && !lotResolved) ? '已提交暗标出价' : rawLabel;
            const pubEntry = {
              turn: res.event.turn,
              seatId: canonical,
              type: res.event.type,
              label: safeLabel,
              _lotIndex: lotBefore,
              _rawLabel: rawLabel,
              _isBid: isBid
            };
            appendPublicLog(publicLog, pubEntry);
            return {
              ok: true,
              appliedAction: matched.action,
              events: [{
                turn: pubEntry.turn,
                seatId: pubEntry.seatId,
                type: pubEntry.type,
                label: pubEntry.label
              }],
              done: Boolean(state.result),
              tickDelta: DEFAULT_QUANTUM_TICKS
            };
          } catch (err) {
            return { ok: false, error: err?.message || 'Engine apply failed', appliedAction: null, events: [], done: Boolean(state.result), tickDelta: 0 };
          }
        },

        chooseDefaultAction(seatId) {
          const legal = session.getLegalActions(seatId);
          if (!legal.length) return null;
          // Pass shallow copy with `.id` because real `sealed-bid/engine.cjs`
          // `actions()` omits `.id` while `choose()` returns `.id` and sorts in place.
          const legalWithIds = buildLegalWithIds(state);
          const chosenId = sealedBidEngine.choose(state, legalWithIds);
          return legal.find(item => item.id === chosenId) || legal[legal.length - 1];
        },

        getSeatScores() {
          if (state.result && state.result.scores) {
            return cloneJsonSafe(state.result.scores);
          }
          // Public base value + set bonuses only (never expose private favoured-family 2x!)
          const out = {};
          seats.forEach((id, i) => {
            const won = state.won[i] || [];
            const base = won.reduce((sum, lot) => sum + (lot.base || 0), 0);
            const counts = {};
            for (const lot of won) counts[lot.family] = (counts[lot.family] || 0) + 1;
            let bonus = 0;
            for (const c of Object.values(counts)) {
              if (c >= sealedBidEngine.SET_SIZE) bonus += sealedBidEngine.SET_BONUS;
            }
            out[id] = base + bonus;
          });
          return out;
        },

        getWinners() {
          if (!state.result) return [];
          return [...(state.result.winnerBotIds || [])];
        },

        getTelemetryPulse(seatId) {
          const canonical = normalizeSeatId(seatId, seats) || seats[0];
          const seatIdx = seats.indexOf(canonical);
          const scores = session.getSeatScores();
          const winners = session.getWinners();
          const maxScore = Math.max(0, ...Object.values(scores));
          const myScore = scores[canonical] || 0;
          const spent = state.spent[seatIdx] || 0;
          const progress = state.result ? 100 : (state.lotIndex / sealedBidEngine.LOTS) * 100;
          // Use public spending ratio (not private remaining purse) so replay telemetry never leaks exact purse (18..22).
          const cashPressure = clamp(spent / sealedBidEngine.PURSE_MAX, 0, 1);
          const gap = Math.max(0, maxScore - myScore) / Math.max(12, maxScore);
          const danger = state.result
            ? (winners.includes(canonical) ? 0 : 1)
            : clamp(0.5 * cashPressure + 0.5 * gap, 0, 1);
          return {
            score_norm: round4(clamp(myScore / Math.max(20, maxScore), 0, 1)),
            progress_pct: round2Pct(progress),
            danger_index: round4(danger),
            terminal_state: Boolean(state.result),
            win_prob: computeWinProbFromScores(scores, canonical, Boolean(state.result), winners)
          };
        },

        getSummary() {
          const winners = session.getWinners();
          const currentLot = state.lots[state.lotIndex];
          return {
            phase: state.phase,
            round: state.result ? sealedBidEngine.LOTS : state.lotIndex + 1,
            maxRounds: sealedBidEngine.LOTS,
            activeSeats: session.getActiveSeats(),
            scores: session.getSeatScores(),
            winners,
            draw: winners.length > 1,
            reason: state.result?.reason || null,
            publicLog: publicLog.map(entry => {
              const resolved = Boolean(state.result) || state.lotIndex > entry._lotIndex;
              return {
                turn: entry.turn,
                seatId: entry.seatId,
                type: entry.type,
                label: (entry._isBid && !resolved) ? '已提交暗标出价' : entry._rawLabel
              };
            }),
            boardMeta: {
              lotsTotal: sealedBidEngine.LOTS,
              currentLot: currentLot ? {
                index: currentLot.index,
                name: currentLot.name,
                family: currentLot.family,
                familyLabel: currentLot.familyLabel,
                base: currentLot.base
              } : null,
              highBid: state.high ? { seatId: seats[state.high.seat], amount: state.high.amount } : null,
              unsoldCount: state.unsold.length,
              awardedCount: state.awards.length
            }
          };
        },

        getHiddenSecrets(seatId) {
          const canonical = normalizeSeatId(seatId, seats);
          const selfIdx = canonical ? seats.indexOf(canonical) : -1;
          const secrets = [];
          if (!state.result) {
            const currentLotName = state.lots[state.lotIndex]?.name;
            const wonNames = new Set(state.won.flat().map(l => l.name));
            for (let i = state.lotIndex + 1; i < state.lots.length; i += 1) {
              const name = state.lots[i].name;
              if (name && name !== currentLotName && !wonNames.has(name)) {
                secrets.push(name);
              }
            }
            seats.forEach((id, idx) => {
              if (idx === selfIdx) return;
              secrets.push(`purse:${id}:${state.purses[idx]}`);
              secrets.push(`favor:${id}:${state.favors[idx]}`);
            });
          }
          if (isNonTrivialSeed(coercedSeed)) {
            secrets.push(String(coercedSeed));
          }
          return secrets;
        }
      };

      return session;
    }
  };
}

export function getBatchAAdapters() {
  return {
    caravan: createCaravanAdapter(),
    rails: createRailsAdapter(),
    tycoon: createTycoonAdapter(),
    'lantern-watch': createLanternWatchAdapter(),
    'sealed-bid': createSealedBidAdapter()
  };
}

export function getBatchAManifests() {
  return Object.values(MANIFESTS).map(m => cloneJsonSafe(m));
}
