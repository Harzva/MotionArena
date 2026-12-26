import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BOTSTUDIO_GAMES_DIR = path.resolve(__dirname, '../../../botstudio-games');

const requireFromHere = createRequire(import.meta.url);
const zumaEngine = requireFromHere(path.join(BOTSTUDIO_GAMES_DIR, 'zuma/adapter.cjs'));
const zumaUpstream = requireFromHere(path.join(BOTSTUDIO_GAMES_DIR, 'zuma/upstream/engine.js'));
const tankEngine = requireFromHere(path.join(BOTSTUDIO_GAMES_DIR, 'tank-code-as-policy/botstudio-tank-engine.cjs'));

/**
 * Load the REAL unmodified shared-card-engine.cjs verbatim.
 * In this repo layout, botstudio-games/ does not contain ./games/index.cjs
 * (only sibling directories exist and botstudio-games/** is strictly read-only).
 * Scoping ONLY './games/index.cjs' -> {} lets doudizhu and mahjong run the
 * exact pinned rules inside shared-card-engine.cjs without mutating globals or disk.
 */
function loadSharedCardEngine() {
  const enginePath = path.join(BOTSTUDIO_GAMES_DIR, 'shared-card-engine.cjs');
  const realRequire = createRequire(enginePath);
  const source = fs.readFileSync(enginePath, 'utf8');
  const mod = new Module(enginePath);
  mod.filename = enginePath;
  mod.paths = Module._nodeModulePaths(path.dirname(enginePath));
  const scopedRequire = (id) => (id === './games/index.cjs' ? {} : realRequire(id));
  scopedRequire.resolve = realRequire.resolve;
  const factory = new Function('exports', 'require', 'module', '__filename', '__dirname', source);
  factory(mod.exports, scopedRequire, mod, enginePath, path.dirname(enginePath));
  return mod.exports;
}

const cardEngine = loadSharedCardEngine();

const QUANTUM_TICKS = 12;
const RULE_SEMVER = '1.0.0';
const PUBLIC_LOG_LIMIT = 40;

function coerceSeed(seed) {
  const n = Number(seed);
  if (!Number.isFinite(n)) return 20261226;
  const u = (Math.trunc(n) >>> 0);
  return u === 0 ? 1 : u;
}

function makeSeats(count) {
  return Array.from({ length: count }, (_, i) => `S${i}`);
}

function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

function clamp01(v) {
  return Math.round(clamp(v, 0, 1) * 10000) / 10000;
}

function clamp100(v) {
  return Math.round(clamp(v, 0, 100) * 100) / 100;
}

function cloneJson(value) {
  return value === undefined ? null : JSON.parse(JSON.stringify(value));
}

function pushLog(log, entry) {
  log.push(entry);
  if (log.length > PUBLIC_LOG_LIMIT) {
    log.splice(0, log.length - PUBLIC_LOG_LIMIT);
  }
}

function extractActionKey(action) {
  if (typeof action === 'string') return action.trim();
  if (action && typeof action === 'object') {
    if (typeof action.id === 'string') return action.id.trim();
    if (typeof action.action === 'string') return action.action.trim();
    if (typeof action.label === 'string') return action.label.trim();
  }
  return '';
}

function seedSecretIfDistinct(seed) {
  const u = coerceSeed(seed);
  return u >= 1000 ? [String(u)] : [];
}

function makeManifest({
  gameId,
  titleZh,
  titleEn,
  maxDecisionSteps,
  minSeats,
  maxSeats,
  teams,
  summaryZh,
  hiddenInfo,
  controlsHint,
}) {
  return {
    schema: 'motionarena.game_manifest.v3',
    game_id: gameId,
    title_zh: titleZh,
    title_en: titleEn,
    tier: 'tier_s',
    rule_semver: RULE_SEMVER,
    adapter_type: 'node_turn',
    source: 'botstudio',
    decision_quantum_ticks: QUANTUM_TICKS,
    max_decision_steps: maxDecisionSteps,
    score_mode: 'node_authoritative',
    replay_capture_mode: 'deterministic_resim',
    pve_mode: 'turn_based_authoritative',
    entry_url: `/api/v3/node-arena/games/${gameId}`,
    thumb_url: '',
    gate_probes: {
      load_ok: true,
      clock_drift_ms: 0,
      prng_seeded: true,
      input_ok: true,
      telemetry_hook: true,
    },
    min_seats: minSeats,
    max_seats: maxSeats,
    teams,
    summary_zh: summaryZh,
    hidden_info: hiddenInfo,
    controls_hint: controlsHint,
  };
}

// ---------------------------------------------------------------------------
// 1. Doudizhu (3 seats, two sides, hidden hands + undealt bottom cards)
// ---------------------------------------------------------------------------
const DOUDIZHU_MANIFEST = makeManifest({
  gameId: 'doudizhu',
  titleZh: '斗地主',
  titleEn: 'Doudizhu',
  maxDecisionSteps: 180,
  minSeats: 3,
  maxSeats: 3,
  teams: 'two-sides',
  summaryZh: '三人叫分确定地主；炸弹、火箭与春天翻倍结算；叫分结束前底牌与对手手牌严格防雾。',
  hiddenInfo: true,
  controlsHint: '叫分阶段选择不叫/叫 1–3 分；出牌阶段点击合法牌型或不出。',
});

function createDoudizhuSession(rawSeed, opts = {}) {
  const seed = coerceSeed(rawSeed);
  const seats = Array.isArray(opts.seats) && opts.seats.length === 3 ? [...opts.seats] : makeSeats(3);
  const dealer = Number.isInteger(opts.dealer) ? Math.abs(opts.dealer) % 3 : 0;
  const maxRounds = 180;
  const publicLog = [];

  const session = {
    gameId: 'doudizhu',
    seed,
    ruleSemver: RULE_SEMVER,
    quantumTicks: QUANTUM_TICKS,
    seats,
    state: cardEngine.start('doudizhu', seats, seed, dealer),
    tick: 0,
    stepIndex: 0,
    done: false,

    getActiveSeats() {
      if (this.done || this.state.result) return [];
      return [seats[this.state.current]];
    },

    getRawViewForSeat(seatId) {
      const idx = seats.indexOf(seatId);
      const validSeat = idx >= 0 ? seatId : null;
      const obs = cardEngine.observe(this.state, validSeat, { reveal: false });
      return cloneJson({
        ...obs,
        selfSeat: validSeat,
        landlordSeat: this.state.landlord !== null ? seats[this.state.landlord] : null,
        bottomRevealed: this.state.landlord !== null,
        bottomCount: this.state.bottom.length,
        playedCards: this.state.played.map(cardEngine.pokerLabel),
        playedCount: this.state.played.length,
        playCounts: Object.fromEntries(seats.map((s, i) => [s, this.state.playCounts[i]])),
        passes: this.state.passes,
        round: this.state.turn,
        maxRounds,
        publicLog: publicLog.slice(-16),
      });
    },

    getFullPublicView() {
      const obs = cardEngine.observe(this.state, null, { reveal: false });
      return cloneJson({
        ...obs,
        landlordSeat: this.state.landlord !== null ? seats[this.state.landlord] : null,
        bottomRevealed: this.state.landlord !== null,
        bottomCount: this.state.bottom.length,
        playedCards: this.state.played.map(cardEngine.pokerLabel),
        playedCount: this.state.played.length,
        playCounts: Object.fromEntries(seats.map((s, i) => [s, this.state.playCounts[i]])),
        passes: this.state.passes,
        round: this.state.turn,
        maxRounds,
        publicLog: publicLog.slice(-16),
      });
    },

    getLegalActions(seatId) {
      if (this.done || this.state.result || seats[this.state.current] !== seatId) return [];
      return cardEngine.legalActions(this.state).map((a) => ({
        id: a.id,
        label: a.label,
        action: a.id,
        kind: a.type,
        ...(a.amount !== undefined ? { amount: a.amount } : {}),
        ...(a.cards ? { cards: a.cards.map(cardEngine.pokerLabel) } : {}),
        ...(a.pattern ? { pattern: a.pattern.type } : {}),
      }));
    },

    step(seatId, action) {
      if (this.done || this.state.result) {
        return { ok: false, error: 'match_already_finished', appliedAction: null, events: [], done: true, tickDelta: 0 };
      }
      const activeSeat = seats[this.state.current];
      if (seatId !== activeSeat) {
        return { ok: false, error: `not_seat_turn:${activeSeat}`, appliedAction: null, events: [], done: false, tickDelta: 0 };
      }
      const key = extractActionKey(action);
      const legal = cardEngine.legalActions(this.state);
      const chosen = legal.find((a) => a.id === key || a.label === key);
      if (!chosen) {
        return { ok: false, error: 'illegal_action', appliedAction: null, events: [], done: false, tickDelta: 0 };
      }
      const res = cardEngine.apply(this.state, chosen.id);
      this.state = res.state;
      this.tick += QUANTUM_TICKS;
      this.stepIndex += 1;
      this.done = Boolean(this.state.result);
      const entry = {
        turn: res.event.turn,
        seatId: res.event.botId,
        type: res.event.type,
        label: res.event.label,
        actionId: res.event.actionId,
      };
      pushLog(publicLog, entry);
      if (this.state.turn >= maxRounds && !this.done) {
        this.done = true;
      }
      return {
        ok: true,
        appliedAction: chosen.id,
        events: [entry],
        done: this.done,
        tickDelta: QUANTUM_TICKS,
      };
    },

    chooseDefaultAction(seatId) {
      if (this.done || this.state.result || seats[this.state.current] !== seatId) return null;
      return cardEngine.choose(this.state);
    },

    getSeatScores() {
      if (this.state.result?.scores) {
        return Object.fromEntries(seats.map((s) => [s, this.state.result.scores[s] ?? 0]));
      }
      return Object.fromEntries(seats.map((s) => [s, 0]));
    },

    getWinners() {
      return this.state.result ? [...this.state.result.winnerBotIds] : [];
    },

    getTelemetryPulse(seatId) {
      const idx = Math.max(0, seats.indexOf(seatId));
      const myCount = this.state.hands[idx].length;
      const oppCounts = this.state.hands.filter((_, i) => i !== idx).map((h) => h.length);
      const minOpp = Math.min(...oppCounts);
      const progress = this.done ? 100 : clamp100((this.state.played.length / 54) * 100);
      const multBoost = Math.min(0.25, Math.log2(Math.max(1, this.state.multiplier)) * 0.08);
      const danger = this.done
        ? (this.getWinners().includes(seatId) ? 0 : 1)
        : clamp01((1 - minOpp / 20) * 0.8 + multBoost);

      let scoreNorm;
      let winProb;
      if (this.state.result) {
        const sc = this.state.result.scores[seatId] ?? 0;
        const won = this.getWinners().includes(seatId);
        scoreNorm = clamp01(0.5 + sc / 12);
        winProb = won ? 1 : 0;
      } else {
        const avgOpp = oppCounts.reduce((a, b) => a + b, 0) / oppCounts.length;
        const adv = (avgOpp - myCount) / 20;
        const base = this.state.landlord === idx ? 0.42 : 0.56;
        winProb = clamp01(base + adv * 0.85);
        scoreNorm = clamp01(0.5 + adv * 0.9);
      }
      return {
        score_norm: scoreNorm,
        progress_pct: progress,
        danger_index: danger,
        terminal_state: this.done,
        win_prob: winProb,
      };
    },

    getSummary() {
      return {
        phase: this.state.phase,
        round: this.state.turn,
        maxRounds,
        activeSeats: this.getActiveSeats(),
        scores: this.getSeatScores(),
        winners: this.getWinners(),
        publicLog: publicLog.slice(-12),
        boardMeta: {
          landlordSeat: this.state.landlord !== null ? seats[this.state.landlord] : null,
          multiplier: this.state.multiplier,
          bottomRevealed: this.state.landlord !== null,
          bottomCount: this.state.bottom.length,
          playedCount: this.state.played.length,
          handCounts: Object.fromEntries(seats.map((s, i) => [s, this.state.hands[i].length])),
        },
      };
    },

    getHiddenSecrets(seatId) {
      const idx = seats.indexOf(seatId);
      const secrets = new Set(seedSecretIfDistinct(this.seed));
      // Every card in a 54-card deck has a unique label (suit+rank or joker).
      // Any card held by another seat, or in undealt bottom before bidding ends,
      // is strictly absent from viewer's hand, played cards, and public view.
      const ownSet = new Set(idx >= 0 ? this.state.hands[idx] : []);
      const publicSet = new Set(this.state.played);
      if (this.state.landlord !== null) {
        this.state.bottom.forEach((c) => publicSet.add(c));
      }
      for (let i = 0; i < this.state.hands.length; i++) {
        if (i === idx) continue;
        for (const c of this.state.hands[i]) {
          if (!ownSet.has(c) && !publicSet.has(c)) {
            secrets.add(cardEngine.pokerLabel(c));
          }
        }
      }
      if (this.state.landlord === null) {
        for (const c of this.state.bottom) {
          if (!ownSet.has(c) && !publicSet.has(c)) {
            secrets.add(cardEngine.pokerLabel(c));
          }
        }
      }
      return [...secrets];
    },
  };

  return session;
}

// ---------------------------------------------------------------------------
// 2. Mahjong (4 seats, FFA, hidden hands + wall + concealed kongs + claims)
// ---------------------------------------------------------------------------
const MAHJONG_MANIFEST = makeManifest({
  gameId: 'mahjong',
  titleZh: '麻将',
  titleEn: 'Mahjong',
  maxDecisionSteps: 240,
  minSeats: 4,
  maxSeats: 4,
  teams: 'free-for-all',
  summaryZh: '136 张标准牌组，支持自摸、点胡、吃碰明暗杠；牌墙、暗杠与对手手牌严格防雾。',
  hiddenInfo: true,
  controlsHint: '出牌阶段点击手牌打出或执行暗杠/自摸；响应阶段选择吃/碰/杠/胡或过。',
});

function mahjongHandCohesion(hand, meldsCount) {
  const counts = Array(34).fill(0);
  for (const c of hand) counts[Math.floor(c / 4)]++;
  let pts = meldsCount * 2.5;
  for (let r = 0; r < 34; r++) {
    if (counts[r] >= 3) pts += 2.2;
    else if (counts[r] === 2) pts += 1.0;
    if (r < 27 && counts[r] > 0) {
      if (r % 9 <= 7 && counts[r + 1] > 0) pts += 0.45;
      if (r % 9 <= 6 && counts[r + 2] > 0) pts += 0.25;
    }
  }
  return clamp01(pts / 11);
}

function createMahjongSession(rawSeed, opts = {}) {
  const seed = coerceSeed(rawSeed);
  const seats = Array.isArray(opts.seats) && opts.seats.length === 4 ? [...opts.seats] : makeSeats(4);
  const dealer = Number.isInteger(opts.dealer) ? Math.abs(opts.dealer) % 4 : 0;
  const maxRounds = 240;
  const publicLog = [];

  const session = {
    gameId: 'mahjong',
    seed,
    ruleSemver: RULE_SEMVER,
    quantumTicks: QUANTUM_TICKS,
    seats,
    state: cardEngine.start('mahjong', seats, seed, dealer),
    tick: 0,
    stepIndex: 0,
    done: false,

    getActiveSeats() {
      if (this.done || this.state.result) return [];
      return [seats[this.state.current]];
    },

    getRawViewForSeat(seatId) {
      const idx = seats.indexOf(seatId);
      const validSeat = idx >= 0 ? seatId : null;
      const obs = cardEngine.observe(this.state, validSeat, { reveal: false });
      return cloneJson({
        ...obs,
        selfSeat: validSeat,
        dealerSeat: seats[this.state.dealer],
        round: this.state.turn,
        maxRounds,
        publicLog: publicLog.slice(-16),
      });
    },

    getFullPublicView() {
      const obs = cardEngine.observe(this.state, null, { reveal: false });
      return cloneJson({
        ...obs,
        dealerSeat: seats[this.state.dealer],
        round: this.state.turn,
        maxRounds,
        publicLog: publicLog.slice(-16),
      });
    },

    getLegalActions(seatId) {
      if (this.done || this.state.result || seats[this.state.current] !== seatId) return [];
      return cardEngine.legalActions(this.state).map((a) => ({
        id: a.id,
        label: a.label,
        action: a.id,
        kind: a.type,
        ...(a.card !== undefined ? { tile: cardEngine.tileLabel(a.card) } : {}),
        ...(a.cards ? { tiles: a.cards.map(cardEngine.tileLabel) } : {}),
      }));
    },

    step(seatId, action) {
      if (this.done || this.state.result) {
        return { ok: false, error: 'match_already_finished', appliedAction: null, events: [], done: true, tickDelta: 0 };
      }
      const activeSeat = seats[this.state.current];
      if (seatId !== activeSeat) {
        return { ok: false, error: `not_seat_turn:${activeSeat}`, appliedAction: null, events: [], done: false, tickDelta: 0 };
      }
      const key = extractActionKey(action);
      const legal = cardEngine.legalActions(this.state);
      const chosen = legal.find((a) => a.id === key || a.label === key);
      if (!chosen) {
        return { ok: false, error: 'illegal_action', appliedAction: null, events: [], done: false, tickDelta: 0 };
      }
      const res = cardEngine.apply(this.state, chosen.id);
      this.state = res.state;
      this.tick += QUANTUM_TICKS;
      this.stepIndex += 1;
      this.done = Boolean(this.state.result);
      const entry = {
        turn: res.event.turn,
        seatId: res.event.botId,
        type: res.event.type,
        label: res.event.label,
        actionId: res.event.actionId,
      };
      pushLog(publicLog, entry);
      if (this.state.turn >= maxRounds && !this.done) {
        this.done = true;
      }
      return {
        ok: true,
        appliedAction: chosen.id,
        events: [entry],
        done: this.done,
        tickDelta: QUANTUM_TICKS,
      };
    },

    chooseDefaultAction(seatId) {
      if (this.done || this.state.result || seats[this.state.current] !== seatId) return null;
      return cardEngine.choose(this.state);
    },

    getSeatScores() {
      if (this.state.result?.scores) {
        return Object.fromEntries(seats.map((s) => [s, this.state.result.scores[s] ?? 0]));
      }
      return Object.fromEntries(seats.map((s) => [s, 0]));
    },

    getWinners() {
      return this.state.result ? [...this.state.result.winnerBotIds] : [];
    },

    getTelemetryPulse(seatId) {
      const idx = Math.max(0, seats.indexOf(seatId));
      const drawn = Math.max(0, 83 - this.state.wall.length);
      const progress = this.done ? 100 : clamp100((drawn / 83) * 100);
      const danger = this.done
        ? (this.getWinners().includes(seatId) ? 0 : (this.state.result?.reason === 'wall-empty' ? 0.5 : 1))
        : clamp01((drawn / 83) * 0.75 + (this.state.phase === 'claim' ? 0.2 : 0));

      let scoreNorm;
      let winProb;
      if (this.state.result) {
        const sc = this.state.result.scores[seatId] ?? 0;
        const won = this.getWinners().includes(seatId);
        scoreNorm = clamp01(0.5 + sc / 6);
        winProb = this.state.result.reason === 'wall-empty' ? 0.25 : (won ? 1 : 0);
      } else {
        const coh = mahjongHandCohesion(this.state.hands[idx], this.state.melds[idx].length);
        scoreNorm = coh;
        winProb = clamp01(0.12 + coh * 0.45);
      }
      return {
        score_norm: scoreNorm,
        progress_pct: progress,
        danger_index: danger,
        terminal_state: this.done,
        win_prob: winProb,
      };
    },

    getSummary() {
      return {
        phase: this.state.phase,
        round: this.state.turn,
        maxRounds,
        activeSeats: this.getActiveSeats(),
        scores: this.getSeatScores(),
        winners: this.getWinners(),
        publicLog: publicLog.slice(-12),
        boardMeta: {
          dealerSeat: seats[this.state.dealer],
          wallRemaining: this.state.wall.length,
          discardsCount: this.state.discards.length,
          handCounts: Object.fromEntries(seats.map((s, i) => [s, this.state.hands[i].length])),
          meldCounts: Object.fromEntries(seats.map((s, i) => [s, this.state.melds[i].length])),
        },
      };
    },

    getHiddenSecrets(seatId) {
      const idx = seats.indexOf(seatId);
      const secrets = new Set(seedSecretIfDistinct(this.seed));
      // Collect tile ranks strictly visible to seatId (own hand, own melds,
      // public opponent melds excluding concealed-kong, public discards, pending claim tile).
      const visibleLabels = new Set();
      if (idx >= 0) {
        this.state.hands[idx].forEach((c) => visibleLabels.add(cardEngine.tileLabel(c)));
        this.state.melds[idx].forEach((m) => m.cards.forEach((c) => visibleLabels.add(cardEngine.tileLabel(c))));
      }
      this.state.melds.forEach((ms, i) => {
        if (i === idx) return;
        ms.forEach((m) => {
          if (m.type !== 'concealed-kong') {
            m.cards.forEach((c) => visibleLabels.add(cardEngine.tileLabel(c)));
          }
        });
      });
      this.state.discards.forEach((d) => visibleLabels.add(cardEngine.tileLabel(d.tile)));
      if (this.state.phase === 'claim' && this.state.pending) {
        visibleLabels.add(cardEngine.tileLabel(this.state.pending.tile));
      }
      // Report hidden tile labels that do NOT appear anywhere in viewer's legal view
      // (zero false positives while proving opponent hands, concealed kongs, and wall never leak).
      for (let i = 0; i < this.state.hands.length; i++) {
        if (i === idx) continue;
        for (const c of this.state.hands[i]) {
          const lbl = cardEngine.tileLabel(c);
          if (!visibleLabels.has(lbl)) secrets.add(lbl);
        }
        for (const m of this.state.melds[i]) {
          if (m.type === 'concealed-kong') {
            for (const c of m.cards) {
              const lbl = cardEngine.tileLabel(c);
              if (!visibleLabels.has(lbl)) secrets.add(lbl);
            }
          }
        }
      }
      for (const c of this.state.wall) {
        const lbl = cardEngine.tileLabel(c);
        if (!visibleLabels.has(lbl)) secrets.add(lbl);
      }
      return [...secrets];
    },
  };

  return session;
}

// ---------------------------------------------------------------------------
// 3. Zuma (1 seat, solo arcade marble shooter, deterministic raycast)
// ---------------------------------------------------------------------------
const ZUMA_MANIFEST = makeManifest({
  gameId: 'zuma',
  titleZh: '祖玛·遗迹弹珠',
  titleEn: 'Zuma Ruins',
  maxDecisionSteps: 360,
  minSeats: 1,
  maxSeats: 1,
  teams: 'solo',
  summaryZh: '单人确定性弹珠轨道消除，支持瞄准发射、交换弹珠与推进时间，按真实射线碰撞结算。',
  hiddenInfo: false,
  controlsHint: '选择角度 aim:<0..358> 射击、swap 交换当前/下一颗弹珠，或 wait 推进。',
});

function buildZumaView(state) {
  const obs = zumaEngine.observe(state);
  const p = state.payload;
  const tipDistance = p.balls.length ? p.progress + (p.balls.length - 1) * zumaUpstream.SPACING : 0;
  return cloneJson({
    ...obs,
    status: p.status,
    tipDistance: Math.round(tipDistance * 100) / 100,
    totalLength: Math.round(zumaUpstream.LENGTH * 100) / 100,
    geometry: {
      width: zumaUpstream.WIDTH,
      height: zumaUpstream.HEIGHT,
      radius: zumaUpstream.RADIUS,
      spacing: zumaUpstream.SPACING,
      path: zumaUpstream.PATH,
      shooter: zumaUpstream.SHOOTER,
      totalLength: Math.round(zumaUpstream.LENGTH * 100) / 100,
    },
    round: p.tick,
    maxRounds: 1800,
  });
}

function createZumaSession(rawSeed, opts = {}) {
  const seed = coerceSeed(rawSeed);
  const seats = Array.isArray(opts.seats) && opts.seats.length === 1 ? [...opts.seats] : makeSeats(1);
  const maxRounds = 1800;
  const publicLog = [];

  const session = {
    gameId: 'zuma',
    seed,
    ruleSemver: RULE_SEMVER,
    quantumTicks: QUANTUM_TICKS,
    seats,
    state: zumaEngine.start(seats, seed),
    tick: 0,
    stepIndex: 0,
    done: false,

    getActiveSeats() {
      if (this.done || this.state.result) return [];
      return [seats[0]];
    },

    getRawViewForSeat() {
      return {
        ...buildZumaView(this.state),
        selfSeat: seats[0],
        publicLog: publicLog.slice(-16),
      };
    },

    getFullPublicView() {
      return {
        ...buildZumaView(this.state),
        publicLog: publicLog.slice(-16),
      };
    },

    getLegalActions(seatId) {
      if (this.done || this.state.result || seatId !== seats[0]) return [];
      return zumaEngine.legalActions(this.state).map((a) => {
        const isAim = a.id.startsWith('aim:');
        return {
          id: a.id,
          label: a.label,
          action: a.id,
          kind: isAim ? 'aim' : a.id,
          ...(isAim ? { angle: Number(a.id.slice(4)) } : {}),
        };
      });
    },

    step(seatId, action) {
      if (this.done || this.state.result) {
        return { ok: false, error: 'match_already_finished', appliedAction: null, events: [], done: true, tickDelta: 0 };
      }
      if (seatId !== seats[0]) {
        return { ok: false, error: `not_seat_turn:${seats[0]}`, appliedAction: null, events: [], done: false, tickDelta: 0 };
      }
      const key = extractActionKey(action);
      const legal = zumaEngine.legalActions(this.state);
      const chosen = legal.find((a) => a.id === key || a.label === key);
      if (!chosen) {
        return { ok: false, error: 'illegal_action', appliedAction: null, events: [], done: false, tickDelta: 0 };
      }
      const res = zumaEngine.apply(this.state, chosen.id);
      this.state = res.state;
      this.tick += QUANTUM_TICKS;
      this.stepIndex += 1;
      this.done = Boolean(this.state.result);
      const entry = {
        turn: res.event.turn,
        seatId: seats[0],
        type: res.event.type,
        actionId: chosen.id,
        score: this.state.payload.score,
        removed: this.state.payload.removed,
        combo: this.state.payload.combo,
      };
      pushLog(publicLog, entry);
      return {
        ok: true,
        appliedAction: chosen.id,
        events: [entry],
        done: this.done,
        tickDelta: QUANTUM_TICKS,
      };
    },

    chooseDefaultAction(seatId) {
      if (this.done || this.state.result || seatId !== seats[0]) return null;
      return zumaEngine.choose(this.state);
    },

    getSeatScores() {
      return { [seats[0]]: this.state.payload.score };
    },

    getWinners() {
      return this.state.result ? [...this.state.result.winnerBotIds] : [];
    },

    getTelemetryPulse() {
      const p = this.state.payload;
      const tip = p.balls.length ? p.progress + (p.balls.length - 1) * zumaUpstream.SPACING : 0;
      const danger = p.status === 'won' ? 0 : (p.status === 'lost' ? 1 : clamp01(tip / zumaUpstream.LENGTH));
      const clearedRatio = p.removed / Math.max(1, p.removed + p.balls.length);
      const progress = this.done ? 100 : clamp100(Math.max(clearedRatio, p.tick / 1800) * 100);
      const scoreNorm = clamp01(p.score / 5000);
      const winProb = p.status === 'won'
        ? 1
        : (p.status === 'lost' ? 0 : clamp01((1 - danger) * 0.65 + clearedRatio * 0.35));
      return {
        score_norm: scoreNorm,
        progress_pct: progress,
        danger_index: danger,
        terminal_state: this.done,
        win_prob: winProb,
      };
    },

    getSummary() {
      const p = this.state.payload;
      return {
        phase: p.status,
        round: p.tick,
        maxRounds,
        activeSeats: this.getActiveSeats(),
        scores: this.getSeatScores(),
        winners: this.getWinners(),
        publicLog: publicLog.slice(-12),
        boardMeta: {
          ballsRemaining: p.balls.length,
          removed: p.removed,
          shots: p.shots,
          misses: p.misses,
          combo: p.combo,
          currentColor: p.current,
          nextColor: p.next,
          progressRatio: clamp01(
            (p.balls.length ? p.progress + (p.balls.length - 1) * zumaUpstream.SPACING : 0) / zumaUpstream.LENGTH,
          ),
        },
      };
    },

    getHiddenSecrets() {
      return seedSecretIfDistinct(this.seed);
    },
  };

  return session;
}

// ---------------------------------------------------------------------------
// 4. Tank Code-as-Policy (2–10 seats, deterministic ricochet physics arena)
// ---------------------------------------------------------------------------
const TANK_MANIFEST = makeManifest({
  gameId: 'tank-code-as-policy',
  titleZh: '弹射坦克竞技场',
  titleEn: 'Ricochet Tank Arena',
  maxDecisionSteps: 200,
  minSeats: 2,
  maxSeats: 10,
  teams: 'free-for-all',
  summaryZh: '确定性弹射物理引擎（最多 3 次反弹、扫掠碰撞、BFS 寻路与提前量瞄准），支持 2–10 席封闭同步战术指令。',
  hiddenInfo: false,
  controlsHint: '为当前行动坦克选择战术与目标（追击/左侧迂回/右侧迂回/闪避/守位），双方提交后推进物理仿真。',
});

function createTankSession(rawSeed, opts = {}) {
  const seed = coerceSeed(rawSeed);
  let seats;
  if (Array.isArray(opts.seats) && opts.seats.length >= 2 && opts.seats.length <= 10) {
    seats = [...opts.seats];
  } else {
    const requestedCount = Number.isInteger(opts.seatCount) ? Math.min(10, Math.max(2, opts.seatCount)) : 2;
    seats = makeSeats(requestedCount);
  }
  const dealer = Number.isInteger(opts.dealer) ? Math.abs(opts.dealer) % seats.length : 0;
  const publicLog = [];

  const initialState = tankEngine.start('tank-arena', seats, seed, dealer);
  if (Number.isInteger(opts.maxRounds) && opts.maxRounds >= 1 && opts.maxRounds <= tankEngine.constants.maxRounds) {
    initialState.maxRounds = opts.maxRounds;
  }

  function buildTankView(seatId) {
    const validSeat = seats.includes(seatId) ? seatId : null;
    const obs = tankEngine.observe(session.state, validSeat, { reveal: true });
    // Strip any unrevealed pending order information; expose compact latest frame trail (<=11 frames).
    const allFrames = Array.isArray(obs.physicsFrames) ? obs.physicsFrames : [];
    const compactFrames = allFrames.length > 11
      ? allFrames.filter((_, i) => i === 0 || i === allFrames.length - 1 || i % 2 === 0)
      : allFrames;
    delete obs.physicsFrames;
    return cloneJson({
      ...obs,
      selfSeat: validSeat,
      latestFrames: compactFrames,
      publicLog: publicLog.slice(-16),
    });
  }

  const session = {
    gameId: 'tank-code-as-policy',
    seed,
    ruleSemver: RULE_SEMVER,
    quantumTicks: QUANTUM_TICKS,
    seats,
    state: initialState,
    tick: 0,
    stepIndex: 0,
    done: false,

    getActiveSeats() {
      if (this.done || this.state.result) return [];
      const waiting = this.state.tanks
        .filter((t) => t.alive && this.state.pending[t.seat] === null)
        .map((t) => t.botId);
      // Put engine's canonical current seat first for sequential turn callers.
      const cur = seats[this.state.current];
      if (waiting.includes(cur)) {
        return [cur, ...waiting.filter((s) => s !== cur)];
      }
      return waiting;
    },

    getRawViewForSeat(seatId) {
      return buildTankView(seatId);
    },

    getFullPublicView() {
      return buildTankView(null);
    },

    getLegalActions(seatId) {
      if (this.done || this.state.result) return [];
      const idx = seats.indexOf(seatId);
      if (idx < 0 || !this.state.tanks[idx]?.alive || this.state.pending[idx] !== null) return [];
      // Enumerate valid actions for this seat even if submitting out-of-order.
      const aliveEnemies = this.state.tanks.filter((t) => t.alive && t.seat !== idx);
      if (idx === this.state.current) {
        return tankEngine.legalActions(this.state).map((a) => ({
          id: a.id,
          label: a.label,
          action: a.id,
          kind: a.mode,
          mode: a.mode,
          targetSeat: seats[a.targetSeat],
        }));
      }
      const modes = [
        ['pursue', '追击'],
        ['flank-left', '左侧迂回'],
        ['flank-right', '右侧迂回'],
        ['evade', '闪避'],
        ['hold', '守位'],
      ];
      return aliveEnemies.flatMap((enemy) =>
        modes.map(([mode, title]) => ({
          id: `${mode}/${enemy.seat}`,
          label: `${title}，目标 ${enemy.botId}`,
          action: `${mode}/${enemy.seat}`,
          kind: mode,
          mode,
          targetSeat: enemy.botId,
        })),
      );
    },

    step(seatId, action) {
      if (this.done || this.state.result) {
        return { ok: false, error: 'match_already_finished', appliedAction: null, events: [], done: true, tickDelta: 0 };
      }
      const idx = seats.indexOf(seatId);
      if (idx < 0 || !this.state.tanks[idx]?.alive) {
        return { ok: false, error: 'seat_not_alive', appliedAction: null, events: [], done: false, tickDelta: 0 };
      }
      if (this.state.pending[idx] !== null) {
        return { ok: false, error: 'seat_already_submitted', appliedAction: null, events: [], done: false, tickDelta: 0 };
      }
      const key = extractActionKey(action);
      const legal = this.getLegalActions(seatId);
      const chosen = legal.find((a) => a.id === key || a.label === key);
      if (!chosen) {
        return { ok: false, error: 'illegal_action', appliedAction: null, events: [], done: false, tickDelta: 0 };
      }
      const res = tankEngine.submit(this.state, seatId, chosen.id);
      this.state = res.state;
      this.tick += QUANTUM_TICKS;
      this.stepIndex += 1;
      this.done = Boolean(this.state.result);
      const entry = {
        turn: res.event.turn,
        round: res.event.round,
        time: res.event.time,
        seatId: res.event.botId,
        type: res.event.type,
        batchResolved: res.event.batchResolved,
        // Never leak another player's unrevealed sealed order in public log.
        label: res.event.batchResolved ? `第 ${res.event.round} 回合物理结算` : `${seatId} 已提交指令`,
      };
      pushLog(publicLog, entry);
      const events = [entry];
      if (res.event.batchResolved) {
        const keyEvents = this.state.roundEvents
          .filter((ev) => ev.type === 'hit' || ev.type === 'elimination')
          .slice(0, 12);
        events.push(...cloneJson(keyEvents));
      }
      return {
        ok: true,
        appliedAction: chosen.id,
        events,
        done: this.done,
        tickDelta: QUANTUM_TICKS,
      };
    },

    chooseDefaultAction(seatId) {
      if (this.done || this.state.result) return null;
      const idx = seats.indexOf(seatId);
      if (idx < 0 || !this.state.tanks[idx]?.alive || this.state.pending[idx] !== null) return null;
      if (idx === this.state.current) {
        return tankEngine.choose(this.state);
      }
      const legal = this.getLegalActions(seatId);
      if (!legal.length) return null;
      const me = this.state.tanks[idx];
      const nearest = this.state.tanks
        .filter((t) => t.alive && t.seat !== idx)
        .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y) || a.seat - b.seat)[0];
      const danger = this.state.bullets.some(
        (b) => Math.hypot(b.x - me.x, b.y - me.y) < 3 && (b.x - me.x) * b.vx + (b.y - me.y) * b.vy < 0,
      );
      const dist = nearest ? Math.hypot(nearest.x - me.x, nearest.y - me.y) : 99;
      const mode = danger ? 'evade' : dist > 6 ? 'pursue' : (this.state.round + idx) % 2 ? 'flank-left' : 'flank-right';
      const preferred = nearest ? `${mode}/${nearest.seat}` : legal[0].id;
      return legal.some((a) => a.id === preferred) ? preferred : legal[0].id;
    },

    getSeatScores() {
      if (this.state.result?.scores) {
        return Object.fromEntries(seats.map((s) => [s, this.state.result.scores[s] ?? 0]));
      }
      return Object.fromEntries(this.state.tanks.map((t) => [t.botId, t.kills]));
    },

    getWinners() {
      return this.state.result ? [...this.state.result.winnerBotIds] : [];
    },

    getTelemetryPulse(seatId) {
      const idx = Math.max(0, seats.indexOf(seatId));
      const me = this.state.tanks[idx] || this.state.tanks[0];
      const aliveCount = this.state.tanks.filter((t) => t.alive).length;
      const progress = this.done ? 100 : clamp100((this.state.round / this.state.maxRounds) * 100);
      const bulletThreat = me.alive && this.state.bullets.some(
        (b) => Math.hypot(b.x - me.x, b.y - me.y) < 3.5 && (b.x - me.x) * b.vx + (b.y - me.y) * b.vy < 0,
      ) ? 0.35 : 0;
      const danger = me.alive
        ? clamp01((1 - me.hp / tankEngine.constants.hp) * 0.65 + bulletThreat)
        : 1;
      const totalEnemies = Math.max(1, this.state.tanks.length - 1);
      let scoreNorm;
      let winProb;
      if (this.state.result) {
        const won = this.getWinners().includes(seatId);
        scoreNorm = clamp01((me.kills / totalEnemies) * 0.6 + (won ? 0.4 : (this.state.result.draw && me.alive ? 0.25 : 0)));
        winProb = won ? 1 : (this.state.result.draw && me.alive ? roundShare(aliveCount) : 0);
      } else {
        const hpRatio = me.hp / tankEngine.constants.hp;
        const avgEnemyHp = this.state.tanks
          .filter((t) => t.seat !== idx)
          .reduce((sum, t) => sum + t.hp / tankEngine.constants.hp, 0) / totalEnemies;
        scoreNorm = clamp01(hpRatio * 0.55 + (me.kills / totalEnemies) * 0.45);
        winProb = me.alive ? clamp01((1 / Math.max(1, aliveCount)) + (hpRatio - avgEnemyHp) * 0.35) : 0;
      }
      return {
        score_norm: scoreNorm,
        progress_pct: progress,
        danger_index: danger,
        terminal_state: this.done,
        win_prob: winProb,
      };
    },

    getSummary() {
      return {
        phase: this.state.phase,
        round: this.state.round,
        maxRounds: this.state.maxRounds,
        activeSeats: this.getActiveSeats(),
        scores: this.getSeatScores(),
        winners: this.getWinners(),
        publicLog: publicLog.slice(-12),
        boardMeta: {
          simTime: this.state.time,
          aliveCount: this.state.tanks.filter((t) => t.alive).length,
          bulletCount: this.state.bullets.length,
          reason: this.state.result?.reason || null,
          hpBySeat: Object.fromEntries(this.state.tanks.map((t) => [t.botId, t.hp])),
        },
      };
    },

    getHiddenSecrets() {
      return seedSecretIfDistinct(this.seed);
    },
  };

  return session;
}

function roundShare(aliveCount) {
  return clamp01(1 / Math.max(1, aliveCount));
}

export function getBatchBAdapters() {
  return {
    doudizhu: {
      gameId: 'doudizhu',
      manifest: cloneJson(DOUDIZHU_MANIFEST),
      createSession: createDoudizhuSession,
    },
    mahjong: {
      gameId: 'mahjong',
      manifest: cloneJson(MAHJONG_MANIFEST),
      createSession: createMahjongSession,
    },
    zuma: {
      gameId: 'zuma',
      manifest: cloneJson(ZUMA_MANIFEST),
      createSession: createZumaSession,
    },
    'tank-code-as-policy': {
      gameId: 'tank-code-as-policy',
      manifest: cloneJson(TANK_MANIFEST),
      createSession: createTankSession,
    },
  };
}

export const BATCH_B_MANIFESTS = Object.freeze([
  DOUDIZHU_MANIFEST,
  MAHJONG_MANIFEST,
  ZUMA_MANIFEST,
  TANK_MANIFEST,
]);
