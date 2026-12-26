// Single-point strict anti-fog whitelist projection for MotionArena v3 Node kernels.
// Zero external dependencies (Node ESM stdlib only).
//
// SECURITY INVARIANT:
//   - ALWAYS construct brand-new plain JSON-safe objects using EXPLICIT per-game
//     allowlists (NEVER mutate or blacklist-delete from session.state or raw views).
//   - Apply recursive forbidden-key stripping and private path redaction as a
//     defense-in-depth safety belt after allowlist projection.

const FORBIDDEN_KEY_LIST = Object.freeze([
  'deck',
  'wall',
  'wallTiles',
  'drawPile',
  'undealt',
  'allHands',
  'all_hands',
  'hands',
  'otherHands',
  'other_hands',
  'hidden_cards',
  'hiddenCards',
  'secretTargets',
  'stormTarget',
  'storm_target',
  'stormTower',
  'stormSeat',
  'privatePurse',
  'private_purse',
  'purses',
  'secretContracts',
  'secret_contracts',
  'hiddenContracts',
  'hidden_contracts',
  'contractDeck',
  'bidsBySeat',
  'pendingBids',
  'pending_bids',
  'privateBids',
  'private_bids',
  'favors',
  'deployments',
  'claims',
  'claimQueue',
  'seed',
  'rng',
  'rngState',
  'rawState',
  '_internal',
  'internal',
  'apiKey',
  'api_key',
  'token',
  'accessToken',
  'refreshToken',
  'cookie',
  'cookies',
  'password',
  'authorization',
  'secret',
  'secrets',
  'bottomCards',
  'concealedCards',
  'physicsBuffer',
  'rawPhysics',
  'internalBuffer',
]);

export const FORBIDDEN_KEYS = Object.freeze(new Set(FORBIDDEN_KEY_LIST));
const FORBIDDEN_KEYS_LOWER = new Set(FORBIDDEN_KEY_LIST.map((k) => k.toLowerCase()));

const PATH_LEAK_RE = /(?:file:\/\/)?\/(?:Users|Volumes)\/[^\s"'`,;)\]]+/g;
const MASK_TILE = '■';

const HIDDEN_INFO_GAMES = new Set([
  'caravan',
  'rails',
  'lantern-watch',
  'sealed-bid',
  'doudizhu',
  'mahjong',
]);

export function redactPathLeaks(str) {
  if (typeof str !== 'string') return str;
  if (!str.includes('/Users/') && !str.includes('/Volumes/')) return str;
  return str.replace(PATH_LEAK_RE, '[redacted-path]');
}

function toJsonSafe(value, depth = 0, seen = new WeakSet()) {
  if (depth > 16) return null;
  if (value === null || value === undefined) return null;
  const t = typeof value;
  if (t === 'string') return redactPathLeaks(value);
  if (t === 'boolean') return value;
  if (t === 'number') return Number.isFinite(value) ? value : null;
  if (t === 'bigint') return value.toString();
  if (t === 'function' || t === 'symbol') return null;
  if (typeof value !== 'object') return null;
  if (seen.has(value)) return null;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => toJsonSafe(item, depth + 1, seen));
    }
    const out = {};
    const keys = Object.keys(value).sort();
    for (const key of keys) {
      if (key.startsWith('_')) continue;
      if (value[key] === undefined || typeof value[key] === 'function' || typeof value[key] === 'symbol') {
        continue;
      }
      out[key] = toJsonSafe(value[key], depth + 1, seen);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function stripForbiddenRecursive(value, allowKeys = null, depth = 0) {
  if (depth > 16) return null;
  if (value === null || value === undefined) return null;
  const t = typeof value;
  if (t === 'string') return redactPathLeaks(value);
  if (t === 'boolean') return value;
  if (t === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    return value.map((item) => stripForbiddenRecursive(item, allowKeys, depth + 1));
  }
  const out = {};
  const keys = Object.keys(value).sort();
  for (const key of keys) {
    if (key.startsWith('_')) continue;
    const isAllowed = allowKeys && allowKeys.has(key);
    if (!isAllowed && (FORBIDDEN_KEYS.has(key) || FORBIDDEN_KEYS_LOWER.has(key.toLowerCase()))) {
      continue;
    }
    const v = value[key];
    if (v === undefined || typeof v === 'function' || typeof v === 'symbol') continue;
    out[key] = stripForbiddenRecursive(v, allowKeys, depth + 1);
  }
  return out;
}

export function assertNoSecretKeys(obj, opts = {}) {
  const allowKeys = opts.allowKeys ? new Set(opts.allowKeys) : null;
  const checkPaths = opts.checkPaths !== false;
  const found = [];

  function walk(node, path, depth) {
    if (depth > 20 || node === null || node === undefined) return;
    if (typeof node === 'string') {
      if (checkPaths && (node.includes('/Users/') || node.includes('/Volumes/'))) {
        found.push(`${path}:path_leak`);
      }
      return;
    }
    if (typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        walk(node[i], `${path}[${i}]`, depth + 1);
      }
      return;
    }
    for (const key of Object.keys(node)) {
      const nextPath = path ? `${path}.${key}` : key;
      const isAllowed = allowKeys && allowKeys.has(key);
      if (!isAllowed && (key.startsWith('_') || FORBIDDEN_KEYS.has(key) || FORBIDDEN_KEYS_LOWER.has(key.toLowerCase()))) {
        found.push(`${nextPath}:forbidden_key`);
        continue;
      }
      walk(node[key], nextPath, depth + 1);
    }
  }

  walk(obj, '$', 0);
  if (found.length > 0) {
    const err = new Error(`Anti-fog violation detected: ${found.slice(0, 8).join(', ')}`);
    err.code = 'ANTIFOG_SECRET_KEY_LEAK';
    err.violations = found;
    throw err;
  }
  return true;
}

function asStr(v, fallback = '') {
  return typeof v === 'string' ? redactPathLeaks(v) : fallback;
}

function asNum(v, fallback = 0) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function asNullableNum(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function asBool(v) {
  return Boolean(v);
}

function asStrArray(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.filter((x) => typeof x === 'string' || typeof x === 'number').map((x) => redactPathLeaks(String(x)));
}

function pickPrimitiveMap(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out = {};
  for (const key of Object.keys(obj).sort()) {
    if (key.startsWith('_') || FORBIDDEN_KEYS.has(key) || FORBIDDEN_KEYS_LOWER.has(key.toLowerCase())) continue;
    const v = obj[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
    else if (typeof v === 'string') out[key] = redactPathLeaks(v);
    else if (typeof v === 'boolean') out[key] = v;
    else if (v === null) out[key] = null;
  }
  return out;
}

function pickScoreMap(obj, seats = []) {
  const out = {};
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const key of Object.keys(obj).sort()) {
      if (typeof obj[key] === 'number' && Number.isFinite(obj[key])) {
        out[redactPathLeaks(key)] = obj[key];
      }
    }
  }
  for (const s of seats) {
    if (typeof out[s] !== 'number') out[s] = 0;
  }
  return out;
}

function mapBotIdToSeat(botId, seatList, session) {
  if (typeof botId !== 'string') return null;
  if (seatList.includes(botId)) return botId;
  if (session && session.botToSeat && typeof session.botToSeat[botId] === 'string') {
    return session.botToSeat[botId];
  }
  if (session && Array.isArray(session.state?.botIds)) {
    const idx = session.state.botIds.indexOf(botId);
    if (idx >= 0 && idx < seatList.length) return seatList[idx];
  }
  return null;
}

function resolveSeatId(rawId, fallbackIdx, seatList, session) {
  return mapBotIdToSeat(rawId, seatList, session) || seatList[fallbackIdx] || `S${fallbackIdx}`;
}

export const SPECTATOR_SEAT = 'spectator';

export function isValidViewerSeat(seats, seatId) {
  if (seatId === SPECTATOR_SEAT) return true;
  const seatList = Array.isArray(seats) && seats.length > 0 ? seats : ['S0'];
  return typeof seatId === 'string' && seatList.includes(seatId);
}

export function validateViewerSeat(seats, seatId) {
  if (isValidViewerSeat(seats, seatId)) return seatId;
  const err = new Error(`Invalid seat: ${redactPathLeaks(String(seatId ?? ''))}`);
  err.code = 'INVALID_SEAT';
  throw err;
}

function normalizeViewerSeat(session, seatId) {
  const seats = Array.isArray(session?.seats) && session.seats.length > 0 ? session.seats : ['S0'];
  if (seatId === undefined || seatId === null) return SPECTATOR_SEAT;
  return validateViewerSeat(seats, seatId);
}

function getSafeRawAndPublic(session, viewerSeat, opts) {
  const isSpectator = viewerSeat === SPECTATOR_SEAT;
  const publicView = opts.publicView
    ?? (typeof session?.getFullPublicView === 'function' ? session.getFullPublicView() : null);
  const rawView = opts.rawView
    ?? (isSpectator
      ? (publicView ?? (typeof session?.getRawViewForSeat === 'function' ? session.getRawViewForSeat(SPECTATOR_SEAT) : null))
      : (typeof session?.getRawViewForSeat === 'function' ? session.getRawViewForSeat(viewerSeat) : null));
  const summary = typeof session?.getSummary === 'function' ? session.getSummary() : null;
  const scores = typeof session?.getSeatScores === 'function'
    ? session.getSeatScores()
    : (summary?.scores || {});
  const activeSeats = typeof session?.getActiveSeats === 'function'
    ? session.getActiveSeats()
    : (summary?.activeSeats || []);
  const winners = typeof session?.getWinners === 'function'
    ? session.getWinners()
    : (summary?.winners || []);
  const seats = Array.isArray(session?.seats) && session.seats.length > 0 ? [...session.seats] : ['S0'];
  const done = Boolean(session?.done || summary?.phase === 'finished' || rawView?.result);
  return { rawView, publicView, summary, scores, activeSeats, winners, seats, done };
}

function sanitizeResultBase(result, seats, session, reveal, extrasFn) {
  if (!result || typeof result !== 'object') return null;
  const winnerList = Array.isArray(result.winnerBotIds)
    ? result.winnerBotIds.map((id, i) => resolveSeatId(id, i, seats, session))
    : (Array.isArray(result.winners) ? asStrArray(result.winners) : []);
  const rawScores = result.scores && typeof result.scores === 'object' ? result.scores : {};
  const scores = {};
  for (const [k, v] of Object.entries(rawScores)) {
    const mapped = mapBotIdToSeat(k, seats, session) || k;
    if (typeof v === 'number' && Number.isFinite(v)) scores[mapped] = v;
  }
  const base = {
    reason: asStr(result.reason, ''),
    scores,
    winnerSeats: winnerList,
  };
  if (typeof result.draw === 'boolean') base.draw = result.draw;
  if (typeof result.rounds === 'number') base.rounds = result.rounds;
  if (extrasFn) {
    const extra = extrasFn(result, reveal);
    if (extra && typeof extra === 'object') {
      Object.assign(base, extra);
    }
  }
  return base;
}

// ---------------------------------------------------------------------------
// 1. MAHJONG (hidden hands, hidden wall tiles, concealed-kong masked, claims hidden)
// ---------------------------------------------------------------------------
function projectMahjong(ctx) {
  const { rawView, publicView, viewerSeat, isSpectator, seats, done, reveal, session, scores, activeSeats } = ctx;
  const src = rawView || publicView || {};
  const playersSrc = Array.isArray(src.players) ? src.players : [];

  const players = playersSrc.map((p, idx) => {
    const seatId = resolveSeatId(p?.seatId ?? p?.botId, idx, seats, session);
    const isSelf = !isSpectator && seatId === viewerSeat;
    const canSeePrivate = isSelf || reveal;
    const handCount = Array.isArray(p?.hand) ? p.hand.length : asNum(p?.count ?? p?.handCount, 0);
    const rawMelds = Array.isArray(p?.melds) ? p.melds : [];
    const melds = rawMelds.map((m) => {
      const mType = asStr(m?.type, 'meld');
      const isConcealedKong = mType === 'concealed-kong';
      const cards = Array.isArray(m?.cards)
        ? (isConcealedKong && !canSeePrivate
          ? m.cards.map(() => MASK_TILE)
          : m.cards.map((c) => asStr(String(c))))
        : [];
      return {
        cards,
        from: m?.from !== undefined && m?.from !== null
          ? (typeof m.from === 'number' ? (seats[m.from] || `S${m.from}`) : mapBotIdToSeat(m.from, seats, session))
          : null,
        type: mType,
      };
    });
    const entry = {
      handCount,
      isSelf,
      melds,
      role: asStr(p?.role, ''),
      seatId,
    };
    if (canSeePrivate) {
      entry.hand = Array.isArray(p?.hand) ? p.hand.map((t) => asStr(String(t))) : [];
    }
    return entry;
  });

  const discards = (Array.isArray(src.discards) ? src.discards : []).map((d) => ({
    seatId: mapBotIdToSeat(d?.seatId ?? d?.botId, seats, session) || asStr(d?.seatId, ''),
    tile: asStr(String(d?.tile ?? ''), ''),
  }));

  const pending = src.pending && typeof src.pending === 'object'
    ? {
        seatId: mapBotIdToSeat(src.pending.seatId ?? src.pending.botId, seats, session) || asStr(src.pending.seatId, ''),
        tile: asStr(String(src.pending.tile ?? ''), ''),
      }
    : null;

  const selfPlayer = isSpectator ? null : (players.find((p) => p.seatId === viewerSeat) || null);
  const wallRemaining = typeof src.wallRemaining === 'number'
    ? src.wallRemaining
    : (typeof publicView?.wallRemaining === 'number' ? publicView.wallRemaining : 0);

  return {
    discards,
    pending,
    players,
    publicLog: sanitizeLogArray(src.publicLog),
    result: sanitizeResultBase(src.result, seats, session, reveal),
    scores: pickScoreMap(scores, seats),
    self: isSpectator
      ? null
      : (selfPlayer
        ? {
            hand: selfPlayer.hand || [],
            handCount: selfPlayer.handCount,
            melds: selfPlayer.melds,
            role: selfPlayer.role,
            seatId: viewerSeat,
          }
        : { hand: [], handCount: 0, melds: [], role: '', seatId: viewerSeat }),
    wallRemaining,
    wind: asStr(src.wind ?? publicView?.wind, 'east'),
    dealerSeat: src.dealerSeat ?? (typeof session?.state?.dealer === 'number' ? seats[session.state.dealer] || null : null),
    currentSeat: mapBotIdToSeat(src.currentBotId ?? src.currentSeat, seats, session) || activeSeats[0] || null,
    done,
  };
}

// ---------------------------------------------------------------------------
// 2. DOUDIZHU (hidden opponent hands, bottom cards ONLY after landlord resolved)
// ---------------------------------------------------------------------------
function projectDoudizhu(ctx) {
  const { rawView, publicView, viewerSeat, isSpectator, seats, done, reveal, session, scores, activeSeats } = ctx;
  const src = rawView || publicView || {};
  const playersSrc = Array.isArray(src.players) ? src.players : [];
  const landlordKnown = Boolean(
    src.landlordSeat
    || src.landlord !== undefined && src.landlord !== null
    || playersSrc.some((p) => p?.role === 'landlord')
    || (session?.state && session.state.landlord !== null && session.state.landlord !== undefined)
  );

  const players = playersSrc.map((p, idx) => {
    const seatId = resolveSeatId(p?.seatId ?? p?.botId, idx, seats, session);
    const isSelf = !isSpectator && seatId === viewerSeat;
    const canSeePrivate = isSelf || reveal;
    const handCount = Array.isArray(p?.hand) ? p.hand.length : asNum(p?.count ?? p?.handCount, 0);
    const entry = {
      handCount,
      isSelf,
      role: asStr(p?.role, ''),
      seatId,
    };
    if (canSeePrivate) {
      entry.hand = Array.isArray(p?.hand) ? p.hand.map((c) => asStr(String(c))) : [];
    }
    return entry;
  });

  const bids = (Array.isArray(src.bids) ? src.bids : []).map((b) => ({
    amount: asNum(b?.amount, 0),
    seatId: mapBotIdToSeat(b?.seatId ?? b?.botId, seats, session) || asStr(b?.seatId, ''),
  }));

  const lastPlay = src.lastPlay && typeof src.lastPlay === 'object'
    ? {
        cards: Array.isArray(src.lastPlay.cards) ? src.lastPlay.cards.map((c) => asStr(String(c))) : [],
        label: asStr(src.lastPlay.label, ''),
        seatId: mapBotIdToSeat(src.lastPlay.seatId ?? src.lastPlay.botId, seats, session) || asStr(src.lastPlay.seatId, ''),
      }
    : null;

  const bottom = landlordKnown
    ? (Array.isArray(src.bottom) ? src.bottom.map((c) => asStr(String(c))) : [])
    : [];

  const playedHistory = Array.isArray(src.playedHistory ?? publicView?.playedHistory)
    ? (src.playedHistory ?? publicView.playedHistory).slice(-30).map((item) => ({
        cards: Array.isArray(item?.cards) ? item.cards.map((c) => asStr(String(c))) : [],
        label: asStr(item?.label, ''),
        seatId: mapBotIdToSeat(item?.seatId ?? item?.botId, seats, session) || asStr(item?.seatId, ''),
        turn: asNum(item?.turn, 0),
      }))
    : [];

  const selfPlayer = isSpectator ? null : (players.find((p) => p.seatId === viewerSeat) || null);
  const landlordPlayer = players.find((p) => p.role === 'landlord') || null;
  const bombsCount = typeof src.bombs === 'number'
    ? src.bombs
    : (typeof publicView?.bombs === 'number' ? publicView.bombs : 0);
  const rawPlayCounts = src.playCounts && typeof src.playCounts === 'object' ? src.playCounts : {};
  const playCounts = {};
  for (const [k, v] of Object.entries(rawPlayCounts)) {
    const mapped = mapBotIdToSeat(k, seats, session) || k;
    if (typeof v === 'number' && Number.isFinite(v)) playCounts[mapped] = v;
  }

  return {
    bids,
    bombs: bombsCount,
    bottom,
    bottomCount: asNum(src.bottomCount, landlordKnown ? bottom.length : 3),
    bottomRevealed: landlordKnown && bottom.length > 0,
    currentSeat: mapBotIdToSeat(src.currentBotId ?? src.currentSeat, seats, session) || activeSeats[0] || null,
    done,
    landlordSeat: landlordPlayer ? landlordPlayer.seatId : (asStr(src.landlordSeat, '') || null),
    lastPlay,
    multiplier: asNum(src.multiplier, 1),
    passes: asNum(src.passes, 0),
    playCounts,
    playedCards: Array.isArray(src.playedCards) ? src.playedCards.map((c) => asStr(String(c))) : [],
    playedCount: asNum(src.playedCount, Array.isArray(src.playedCards) ? src.playedCards.length : 0),
    playedHistory,
    players,
    publicLog: sanitizeLogArray(src.publicLog),
    result: sanitizeResultBase(src.result, seats, session, reveal),
    scores: pickScoreMap(scores, seats),
    self: isSpectator
      ? null
      : (selfPlayer
        ? {
            hand: selfPlayer.hand || [],
            handCount: selfPlayer.handCount,
            role: selfPlayer.role,
            seatId: viewerSeat,
          }
        : { hand: [], handCount: 0, role: '', seatId: viewerSeat }),
  };
}

// ---------------------------------------------------------------------------
// 3. SEALED-BID (private purse, remaining, favor, unrevealed bid amount)
// ---------------------------------------------------------------------------
function projectSealedBid(ctx) {
  const { rawView, publicView, viewerSeat, isSpectator, seats, done, reveal, session, scores, activeSeats } = ctx;
  const src = rawView || publicView || {};
  const playersSrc = Array.isArray(src.players) ? src.players : [];

  const players = playersSrc.map((p, idx) => {
    const seatId = resolveSeatId(p?.seatId ?? p?.botId, idx, seats, session);
    const isSelf = !isSpectator && seatId === viewerSeat;
    const canSeePrivate = isSelf || reveal;
    const wonLots = (Array.isArray(p?.lots) ? p.lots : (Array.isArray(p?.wonLots) ? p.wonLots : [])).map((lot) => ({
      family: asStr(lot?.family, ''),
      name: asStr(lot?.name, ''),
      nameEn: asStr(lot?.nameEn, ''),
      price: asNum(lot?.price, 0),
    }));
    const hasPendingBid = Boolean(
      p?.hasBid === true
      || (p?.highBid !== null && p?.highBid !== undefined)
      || (p?.pendingBid !== null && p?.pendingBid !== undefined)
    );
    const entry = {
      hasBid: hasPendingBid,
      highBid: asNullableNum(p?.highBid),
      isSelf,
      lotCount: asNum(p?.lotCount, wonLots.length),
      lots: wonLots,
      passed: asBool(p?.passed),
      seatId,
      spent: asNum(p?.spent, 0),
    };
    if (canSeePrivate) {
      entry.purse = asNullableNum(p?.purse);
      entry.remaining = asNullableNum(p?.remaining);
      entry.favor = asStr(p?.favor, '');
      entry.favorLabel = asStr(p?.favorLabel, '');
      entry.favorLabelEn = asStr(p?.favorLabelEn, '');
      entry.value = asNum(p?.value, 0);
      if (p?.pendingBid !== undefined && p?.pendingBid !== null) {
        entry.pendingBid = asNullableNum(p.pendingBid);
      }
    }
    return entry;
  });

  const lot = src.lot && typeof src.lot === 'object'
    ? {
        base: asNum(src.lot.base, 0),
        family: asStr(src.lot.family, ''),
        familyLabel: asStr(src.lot.familyLabel, ''),
        familyLabelEn: asStr(src.lot.familyLabelEn, ''),
        index: asNum(src.lot.index, 0),
        name: asStr(src.lot.name, ''),
        nameEn: asStr(src.lot.nameEn, ''),
        total: asNum(src.lot.total, asNum(src.lotsTotal, 8)),
      }
    : null;

  const high = src.high && typeof src.high === 'object'
    ? {
        amount: asNum(src.high.amount, 0),
        seatId: mapBotIdToSeat(src.high.seatId ?? src.high.botId, seats, session) || asStr(src.high.seatId, ''),
      }
    : null;

  const awards = (Array.isArray(src.awards) ? src.awards : []).map((a) => ({
    index: asNum(a?.index, 0),
    price: asNum(a?.price, 0),
    seatId: mapBotIdToSeat(a?.seatId ?? a?.botId, seats, session) || asStr(a?.seatId, ''),
  }));

  const selfPlayer = isSpectator ? null : (players.find((p) => p.seatId === viewerSeat) || null);
  const result = sanitizeResultBase(src.result, seats, session, reveal, (res, isRev) => {
    const out = {
      awards: (Array.isArray(res.awards) ? res.awards : awards).map((a) => ({
        index: asNum(a?.index, 0),
        price: asNum(a?.price, 0),
        seatId: mapBotIdToSeat(a?.seatId ?? a?.botId, seats, session) || asStr(a?.seatId, ''),
      })),
      unsold: Array.isArray(res.unsold) ? res.unsold.map((n) => asNum(n, 0)) : [],
    };
    if (isRev && Array.isArray(res.breakdown)) {
      out.breakdown = res.breakdown.map((row, idx) => ({
        bonus: asNum(row?.bonus, 0),
        favor: asStr(row?.favor, ''),
        favorLabel: asStr(row?.favorLabel, ''),
        purse: asNullableNum(row?.purse),
        score: asNum(row?.score, 0),
        seatId: resolveSeatId(row?.seatId ?? row?.botId, idx, seats, session),
        spent: asNum(row?.spent, 0),
        value: asNum(row?.value, 0),
      }));
    }
    return out;
  });

  return {
    activeSeats: Array.isArray(src.activeBotIds)
      ? src.activeBotIds.map((id, idx) => resolveSeatId(id, idx, seats, session))
      : [...activeSeats],
    awards,
    currentSeat: mapBotIdToSeat(src.currentBotId ?? src.currentSeat, seats, session) || activeSeats[0] || null,
    done,
    high,
    lot,
    lotsTotal: asNum(src.lotsTotal, 8),
    minimumBid: asNullableNum(src.minimumBid),
    players,
    purseBand: src.purseBand && typeof src.purseBand === 'object'
      ? { max: asNum(src.purseBand.max, 22), min: asNum(src.purseBand.min, 18) }
      : { max: 22, min: 18 },
    result,
    scores: pickScoreMap(scores, seats),
    self: isSpectator
      ? null
      : (selfPlayer
        ? {
            favor: selfPlayer.favor || '',
            favorLabel: selfPlayer.favorLabel || '',
            favorLabelEn: selfPlayer.favorLabelEn || '',
            lotCount: selfPlayer.lotCount,
            lots: selfPlayer.lots,
            purse: selfPlayer.purse ?? null,
            remaining: selfPlayer.remaining ?? null,
            seatId: viewerSeat,
            spent: selfPlayer.spent,
            value: selfPlayer.value ?? 0,
          }
        : { favor: '', favorLabel: '', favorLabelEn: '', lotCount: 0, lots: [], purse: null, remaining: null, seatId: viewerSeat, spent: 0, value: 0 }),
    setBonus: src.setBonus && typeof src.setBonus === 'object'
      ? { points: asNum(src.setBonus.points, 6), size: asNum(src.setBonus.size, 3) }
      : { points: 6, size: 3 },
    unsold: Array.isArray(src.unsold) ? src.unsold.map((n) => asNum(n, 0)) : [],
  };
}

// ---------------------------------------------------------------------------
// 4. LANTERN-WATCH (private lamp placements, pre-reveal lampCounts hidden,
//    storm target strictly restricted to watchman pre-reveal!)
// ---------------------------------------------------------------------------
function projectLanternWatch(ctx) {
  const { rawView, publicView, viewerSeat, isSpectator, seats, done, reveal, session, scores, activeSeats } = ctx;
  const src = rawView || publicView || {};
  const playersSrc = Array.isArray(src.players) ? src.players : [];
  const watchmanSeat = mapBotIdToSeat(src.watchmanBotId ?? src.watchmanSeat, seats, session)
    || (typeof session?.state?.watchman === 'number' ? seats[session.state.watchman] || null : null);
  const viewerIsWatchman = !isSpectator && watchmanSeat !== null && viewerSeat === watchmanSeat;

  const players = playersSrc.map((p, idx) => {
    const seatId = resolveSeatId(p?.seatId ?? p?.botId, idx, seats, session);
    const isSelf = !isSpectator && seatId === viewerSeat;
    const canSeePrivate = isSelf || reveal;
    const entry = {
      deployed: asBool(p?.deployed),
      isSelf,
      isWatchman: asBool(p?.isWatchman || seatId === watchmanSeat),
      role: (p?.isWatchman || seatId === watchmanSeat) ? 'watchman' : 'keeper',
      score: asNum(p?.score, 0),
      seatId,
    };
    if (canSeePrivate && Array.isArray(p?.lamps)) {
      entry.lamps = p.lamps.map((l) => ({
        count: asNum(l?.count, 0),
        tower: asNum(l?.tower, 0),
      }));
    } else if (canSeePrivate) {
      entry.lamps = null;
    }
    return entry;
  });

  const candidates = (Array.isArray(src.candidates) ? src.candidates : []).map((c) => ({
    id: asStr(c?.id, ''),
    label: asStr(c?.label, ''),
    labelEn: asStr(c?.labelEn, ''),
    needed: asNum(c?.needed, 1),
    tower: asNum(c?.tower, 0),
  }));

  const towers = (Array.isArray(src.towers) ? src.towers : []).map((t) => ({
    id: asStr(t?.id, ''),
    index: asNum(t?.index, 0),
    isCandidate: asBool(t?.isCandidate),
    label: asStr(t?.label, ''),
    labelEn: asStr(t?.labelEn, ''),
  }));

  // Renamed away from forbidden key `stormTower` on resolved public lastRound!
  const lastRound = src.lastRound && typeof src.lastRound === 'object'
    ? {
        held: asBool(src.lastRound.held),
        heldTowers: asStrArray(src.lastRound.heldTowers),
        lampsOnTarget: asNum(src.lastRound.lampsOnStorm ?? src.lastRound.lampsOnTarget, 0),
        needed: asNum(src.lastRound.needed, 1),
        round: asNum(src.lastRound.round, 0),
        tower: asNullableNum(src.lastRound.stormTower ?? src.lastRound.tower),
        towerLabel: asStr(src.lastRound.stormTowerLabel ?? src.lastRound.towerLabel, ''),
        towerLabelEn: asStr(src.lastRound.stormTowerLabelEn ?? src.lastRound.towerLabelEn, ''),
        watchmanSeat: mapBotIdToSeat(src.lastRound.watchmanBotId ?? src.lastRound.watchmanSeat, seats, session) || null,
      }
    : null;

  const selfPlayer = isSpectator ? null : (players.find((p) => p.seatId === viewerSeat) || null);
  const out = {
    candidates,
    currentSeat: mapBotIdToSeat(src.currentBotId ?? src.currentSeat, seats, session) || activeSeats[0] || null,
    done,
    heldTowers: Array.isArray(src.heldTowers) ? asStrArray(src.heldTowers) : null,
    lampsAvailable: asNum(src.lampsAvailable, 2),
    // lampCounts only exposed when reveal===true (or end-of-game showdown explicitly requested)
    lastRound,
    players,
    result: sanitizeResultBase(src.result, seats, session, reveal),
    scores: pickScoreMap(scores, seats),
    self: isSpectator
      ? null
      : (selfPlayer
        ? {
            deployed: selfPlayer.deployed,
            isWatchman: selfPlayer.isWatchman,
            lamps: selfPlayer.lamps ?? null,
            role: selfPlayer.role,
            score: selfPlayer.score,
            seatId: viewerSeat,
          }
        : { deployed: false, isWatchman: false, lamps: null, role: 'keeper', score: 0, seatId: viewerSeat }),
    towers,
    viewerIsWatchman,
    watchmanSeat,
  };
  if (reveal && Array.isArray(src.lampCounts)) {
    out.resolvedLampCounts = src.lampCounts.map((n) => asNum(n, 0));
  }
  // Pre-settlement watcher-only target (only if a target exists before settlement; never shown to non-watchers or spectators!)
  const watcherPendingTarget = src.stormTarget ?? src.watchmanTarget ?? null;
  if (!isSpectator && viewerIsWatchman && out.self && watcherPendingTarget !== null && watcherPendingTarget !== undefined) {
    out.self.chosenTarget = toJsonSafe(watcherPendingTarget);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 5. CARAVAN (private hands, private secret contracts, public routes & market)
// ---------------------------------------------------------------------------
function projectCaravan(ctx) {
  const { rawView, publicView, viewerSeat, isSpectator, seats, done, reveal, session, scores, activeSeats } = ctx;
  const src = rawView || publicView || {};
  const playersSrc = Array.isArray(src.players) ? src.players : [];

  const players = playersSrc.map((p, idx) => {
    const seatId = resolveSeatId(p?.seatId ?? p?.botId, idx, seats, session);
    const isSelf = !isSpectator && seatId === viewerSeat;
    const canSeePrivate = isSelf || reveal;
    const entry = {
      claimed: asNum(p?.claimed, 0),
      contractCount: asNum(p?.contractCount, Array.isArray(p?.contracts) ? p.contracts.length : 0),
      handCount: Array.isArray(p?.hand) ? p.hand.length : asNum(p?.count ?? p?.handCount, 0),
      isSelf,
      routePoints: asNum(p?.routePoints, 0),
      seatId,
      wagons: asNum(p?.wagons, 0),
    };
    if (canSeePrivate) {
      entry.hand = Array.isArray(p?.hand) ? p.hand.map((c) => asStr(String(c))) : [];
      entry.contracts = (Array.isArray(p?.contracts) ? p.contracts : []).map((ct) => ({
        done: asBool(ct?.done),
        from: asStr(ct?.from, ''),
        id: asStr(String(ct?.id ?? ''), ''),
        to: asStr(ct?.to, ''),
        value: asNum(ct?.value, 0),
      }));
    }
    return entry;
  });

  const routes = (Array.isArray(src.routes) ? src.routes : []).map((r) => ({
    color: asStr(r?.color, ''),
    from: asStr(r?.from, ''),
    id: asStr(String(r?.id ?? ''), ''),
    length: asNum(r?.length, 1),
    ownerSeat: r?.ownerBotId || r?.ownerSeat ? mapBotIdToSeat(r?.ownerBotId ?? r?.ownerSeat, seats, session) : null,
    points: asNum(r?.points, 0),
    to: asStr(r?.to, ''),
  }));

  const supply = src.supply && typeof src.supply === 'object'
    ? {
        contractDeckCount: asNum(src.supply.contractDeck ?? src.supply.contractDeckCount, 0),
        deckCount: asNum(src.supply.deck ?? src.supply.deckCount, 0),
        discardCount: asNum(src.supply.discard ?? src.supply.discardCount, 0),
        market: Array.isArray(src.supply.market) ? src.supply.market.map((c) => asStr(String(c))) : [],
      }
    : { contractDeckCount: 0, deckCount: 0, discardCount: 0, market: [] };

  const season = src.season && typeof src.season === 'object'
    ? {
        hot: asStr(src.season.hot, ''),
        index: asNum(src.season.index, 0),
        order: asStrArray(src.season.order),
        roundsPerSeason: asNum(src.season.roundsPerSeason, 2),
      }
    : { hot: '', index: 0, order: [], roundsPerSeason: 2 };

  const lastClaim = src.lastClaim && typeof src.lastClaim === 'object'
    ? {
        cards: Array.isArray(src.lastClaim.cards) ? src.lastClaim.cards.map((c) => asStr(String(c))) : [],
        points: asNum(src.lastClaim.points, 0),
        routeId: asStr(String(src.lastClaim.routeId ?? ''), ''),
        seatId: mapBotIdToSeat(src.lastClaim.seatId ?? src.lastClaim.botId, seats, session) || null,
      }
    : null;

  const selfPlayer = isSpectator ? null : (players.find((p) => p.seatId === viewerSeat) || null);
  const result = sanitizeResultBase(src.result, seats, session, reveal, (res, isRev) => {
    if (!isRev || !Array.isArray(res.details)) return null;
    return {
      details: res.details.map((d, idx) => ({
        claimed: asNum(d?.claimed, 0),
        completed: asNum(d?.completed, 0),
        contractScore: asNum(d?.contractScore, 0),
        contracts: (Array.isArray(d?.contracts) ? d.contracts : []).map((ct) => ({
          done: asBool(ct?.done),
          from: asStr(ct?.from, ''),
          id: asStr(String(ct?.id ?? ''), ''),
          to: asStr(ct?.to, ''),
          value: asNum(ct?.value, 0),
        })),
        network: asNum(d?.network, 0),
        networkBonus: asNum(d?.networkBonus, 0),
        routePoints: asNum(d?.routePoints, 0),
        score: asNum(d?.score, 0),
        seatId: resolveSeatId(d?.seatId ?? d?.botId, idx, seats, session),
        wagons: asNum(d?.wagons, 0),
      })),
    };
  });

  return {
    currentSeat: mapBotIdToSeat(src.currentBotId ?? src.currentSeat, seats, session) || activeSeats[0] || null,
    done,
    finalTurns: asNullableNum(src.finalTurns),
    lastClaim,
    players,
    result,
    routes,
    scores: pickScoreMap(scores, seats),
    season,
    self: isSpectator
      ? null
      : (selfPlayer
        ? {
            claimed: selfPlayer.claimed,
            contractCount: selfPlayer.contractCount,
            contracts: selfPlayer.contracts || [],
            hand: selfPlayer.hand || [],
            handCount: selfPlayer.handCount,
            routePoints: selfPlayer.routePoints,
            seatId: viewerSeat,
            wagons: selfPlayer.wagons,
          }
        : { claimed: 0, contractCount: 0, contracts: [], hand: [], handCount: 0, routePoints: 0, seatId: viewerSeat, wagons: 0 }),
    supply,
    wagonStart: asNum(src.wagonStart, 17),
  };
}

function sanitizeLogArray(rawLog) {
  if (!Array.isArray(rawLog)) return [];
  return rawLog.slice(-16).map((entry) => {
    if (typeof entry === 'string') return redactPathLeaks(entry);
    if (!entry || typeof entry !== 'object') return null;
    return stripForbiddenRecursive(toJsonSafe({
      actionId: entry.actionId ?? null,
      batchResolved: entry.batchResolved ?? null,
      combo: entry.combo ?? null,
      label: entry.label ?? null,
      removed: entry.removed ?? null,
      round: entry.round ?? null,
      score: entry.score ?? null,
      seatId: entry.seatId ?? entry.botId ?? null,
      time: entry.time ?? null,
      turn: entry.turn ?? null,
      type: entry.type ?? null,
    }));
  }).filter((x) => x !== null);
}

// ---------------------------------------------------------------------------
// 6–9. Public Tactical / Board Games (rails, tycoon, zuma, tank-code-as-policy)
// Still built through strict allowlists stripping seed/rng/internal physics buffers!
// Note: rails also scopes hand/tickets/offer strictly per seat!
// ---------------------------------------------------------------------------
const PUBLIC_BOARD_ALLOWED_KEYS = Object.freeze({
  rails: new Set([
    'game', 'turn', 'round', 'maxRounds', 'phase', 'currentSeat', 'currentBotId',
    'cities', 'nodes', 'tracks', 'edges', 'routes', 'links', 'stations',
    'scores', 'map', 'board', 'demand', 'market', 'deckCount', 'discardCount',
    'ticketDeckCount', 'finalRound', 'result', 'winners', 'lastAction', 'lastEvent',
    'meta', 'publicLog',
  ]),
  tycoon: new Set([
    'game', 'turn', 'round', 'maxRounds', 'phase', 'currentSeat', 'currentBotId',
    'tiles', 'board', 'cells', 'spaces', 'players', 'scores', 'dice', 'lastDice',
    'lastRoll', 'bank', 'pot', 'properties', 'owners', 'houses', 'positions',
    'cash', 'netWorth', 'eventDeckCount', 'history', 'events', 'result', 'winners',
    'lastAction', 'lastEvent', 'market', 'meta', 'rent', 'jail', 'bankrupt', 'auction',
    'publicLog',
  ]),
  zuma: new Set([
    'game', 'rulesVersion', 'turn', 'tick', 'round', 'maxRounds', 'phase', 'score',
    'scores', 'combo', 'chain', 'maxChain', 'level', 'balls', 'nextId', 'track',
    'path', 'marbles', 'shooter', 'turret', 'current', 'next', 'currentBall',
    'nextBall', 'activeBall', 'swapBall', 'positions', 'projectiles', 'bullets',
    'aimAngle', 'angle', 'lives', 'progress', 'tipDistance', 'totalLength',
    'geometry', 'danger', 'distanceToGoal', 'done', 'won', 'lost', 'status',
    'result', 'winners', 'meta', 'arena', 'width', 'height', 'colors', 'history',
    'events', 'lastAction', 'lastEvent', 'publicLog', 'stats', 'shots', 'removed',
    'misses', 'cleared',
  ]),
  'tank-code-as-policy': new Set([
    'schema', 'rulesVersion', 'game', 'turn', 'tick', 'round', 'maxRounds', 'maxTicks',
    'phase', 'selfId', 'currentBotId', 'time', 'decisionSeconds', 'control', 'map',
    'arena', 'width', 'height', 'walls', 'obstacles', 'tanks', 'players', 'units',
    'projectiles', 'bullets', 'shots', 'trails', 'scores', 'hp', 'kills', 'damage',
    'hits', 'bounces', 'alive', 'aliveSeats', 'eliminated', 'timeRemaining', 'timeLeft',
    'lastRoundEvents', 'latestFrames', 'result', 'winners', 'done', 'history',
    'events', 'lastAction', 'lastEvent', 'publicLog', 'meta', 'mode', 'mapId',
    'mapName', 'ticksPerStep', 'quantumTicks', 'matchTime', 'status',
  ]),
});

function projectRails(ctx) {
  const { rawView, publicView, viewerSeat, isSpectator, seats, done, reveal, session, scores, activeSeats } = ctx;
  const src = rawView || publicView || {};
  const baseSrc = publicView && typeof publicView === 'object' ? publicView : {};
  const playersSrc = Array.isArray(src.players) ? src.players : [];
  const currentSeat = mapBotIdToSeat(src.currentBotId ?? src.currentSeat, seats, session) || activeSeats[0] || null;
  const players = playersSrc.map((p, idx) => {
    const seatId = resolveSeatId(p?.seatId ?? p?.botId, idx, seats, session);
    const isSelf = !isSpectator && seatId === viewerSeat;
    const canSeePrivate = isSelf || reveal;
    const entry = {
      isSelf,
      routes: asNum(p?.routes, 0),
      seatId,
      trains: asNum(p?.trains, 0),
    };
    if (canSeePrivate) {
      if (p?.hand && typeof p.hand === 'object') {
        entry.hand = stripForbiddenRecursive(toJsonSafe(p.hand));
      }
      if (Array.isArray(p?.tickets)) {
        entry.tickets = p.tickets.map((t) => (typeof t === 'string' ? redactPathLeaks(t) : toJsonSafe(t)));
      }
    }
    return entry;
  });

  const board = {};
  for (const key of PUBLIC_BOARD_ALLOWED_KEYS.rails) {
    const val = src[key] !== undefined ? src[key] : baseSrc[key];
    if (val === undefined) continue;
    board[key] = stripForbiddenRecursive(toJsonSafe(val));
  }
  const canSeeOffer = ((!isSpectator && viewerSeat === currentSeat) || reveal) && Array.isArray(src.offer);
  const selfPlayer = isSpectator ? null : (players.find((p) => p.seatId === viewerSeat) || null);
  const out = {
    board,
    currentSeat,
    deckCount: asNum(src.deckCount ?? baseSrc.deckCount, 0),
    discardCount: asNum(src.discardCount ?? baseSrc.discardCount, 0),
    done,
    market: Array.isArray(src.market) ? src.market.map((c) => (c === null ? null : redactPathLeaks(String(c)))) : [],
    players,
    publicLog: sanitizeLogArray(src.publicLog),
    result: sanitizeResultBase(src.result, seats, session, reveal),
    routes: stripForbiddenRecursive(toJsonSafe(src.routes ?? baseSrc.routes ?? [])),
    scores: pickScoreMap(scores, seats),
    self: isSpectator
      ? null
      : (selfPlayer
        ? {
            hand: selfPlayer.hand || {},
            isSelf: true,
            routes: selfPlayer.routes,
            score: asNum(scores[viewerSeat], 0),
            seatId: viewerSeat,
            tickets: selfPlayer.tickets || [],
            trains: selfPlayer.trains,
          }
        : { hand: {}, isSelf: true, routes: 0, score: 0, seatId: viewerSeat, tickets: [], trains: 0 }),
    ticketDeckCount: asNum(src.ticketDeckCount ?? baseSrc.ticketDeckCount, 0),
  };
  if (canSeeOffer) {
    out.offer = src.offer.map((t) => (typeof t === 'string' ? redactPathLeaks(t) : toJsonSafe(t)));
    out.minKeep = asNum(src.minKeep, 1);
  }
  return out;
}

function projectPublicTacticalGame(gameId, ctx) {
  const { rawView, publicView, viewerSeat, isSpectator, seats, done, scores, activeSeats } = ctx;
  const allowTop = PUBLIC_BOARD_ALLOWED_KEYS[gameId] || new Set();
  const baseSrc = publicView && typeof publicView === 'object' ? publicView : {};
  const rawSrc = rawView && typeof rawView === 'object' ? rawView : {};

  const board = {};
  for (const key of allowTop) {
    const val = rawSrc[key] !== undefined ? rawSrc[key] : baseSrc[key];
    if (val === undefined) continue;
    board[key] = stripForbiddenRecursive(toJsonSafe(val));
  }
  if (isSpectator && Object.hasOwn(board, 'selfId')) {
    board.selfId = null;
  }

  return {
    board,
    currentSeat: activeSeats[0] || null,
    done,
    scores: pickScoreMap(scores, seats),
    self: isSpectator
      ? null
      : {
          isSelf: true,
          score: asNum(scores[viewerSeat], 0),
          seatId: viewerSeat,
        },
  };
}

function buildObsHashSource(view) {
  const playersSummary = Array.isArray(view.players)
    ? view.players.map((p) => ({
        seatId: p.seatId,
        handCount: p.handCount ?? p.count ?? null,
        lotCount: p.lotCount ?? null,
        contractCount: p.contractCount ?? null,
        deployed: p.deployed ?? null,
        passed: p.passed ?? null,
        score: p.score ?? (view.scores ? view.scores[p.seatId] : null) ?? null,
      }))
    : null;
  return stripForbiddenRecursive({
    activeSeats: view.activeSeats,
    done: view.done,
    gameId: view.gameId,
    phase: view.phase,
    playersSummary,
    round: view.round,
    scores: view.scores || null,
    turn: view.turn,
    viewerSeat: view.viewerSeat,
    wallRemaining: view.wallRemaining ?? null,
    bottomRevealed: view.bottomRevealed ?? null,
    lotIndex: view.lot?.index ?? null,
    highBid: view.high?.amount ?? null,
    hotSeason: view.season?.hot ?? null,
    watchmanSeat: view.watchmanSeat ?? null,
    selfDigest: view.self
      ? {
          handLen: Array.isArray(view.self.hand) ? view.self.hand.length : null,
          purse: view.self.purse ?? null,
          remaining: view.self.remaining ?? null,
          favor: view.self.favor ?? null,
          role: view.self.role ?? null,
        }
      : null,
  });
}

export function projectForSeat(gameId, session, seatId, opts = {}) {
  if (gameId && typeof gameId === 'object' && (typeof session === 'string' || session === undefined || session === null)) {
    opts = (seatId && typeof seatId === 'object') ? seatId : {};
    seatId = session;
    session = gameId;
    gameId = session.gameId || session.game || 'unknown';
  }
  const resolvedGameId = asStr(gameId || session?.gameId, 'unknown');
  const viewerSeat = normalizeViewerSeat(session, seatId);
  const isSpectator = viewerSeat === SPECTATOR_SEAT;
  const info = getSafeRawAndPublic(session, viewerSeat, opts);
  const reveal = Boolean(opts.revealOnDone) && info.done;
  const ctx = { ...info, viewerSeat, isSpectator, reveal, session };

  let specific;
  if (resolvedGameId === 'mahjong') {
    specific = projectMahjong(ctx);
  } else if (resolvedGameId === 'doudizhu') {
    specific = projectDoudizhu(ctx);
  } else if (resolvedGameId === 'sealed-bid') {
    specific = projectSealedBid(ctx);
  } else if (resolvedGameId === 'lantern-watch') {
    specific = projectLanternWatch(ctx);
  } else if (resolvedGameId === 'caravan') {
    specific = projectCaravan(ctx);
  } else if (resolvedGameId === 'rails') {
    specific = projectRails(ctx);
  } else {
    specific = projectPublicTacticalGame(resolvedGameId, ctx);
  }

  const hiddenInfo = HIDDEN_INFO_GAMES.has(resolvedGameId);
  const hiddenSeatsProtected = hiddenInfo && !reveal
    ? (isSpectator ? [...info.seats] : info.seats.filter((s) => s !== viewerSeat))
    : [];

  const phase = asStr(
    info.rawView?.phase ?? info.publicView?.phase ?? info.summary?.phase ?? (info.done ? 'finished' : 'active'),
    info.done ? 'finished' : 'active'
  );
  const turn = asNum(
    info.rawView?.turn ?? info.publicView?.turn ?? session?.stepIndex ?? 0,
    0
  );
  const round = asNum(
    info.rawView?.round ?? info.publicView?.round ?? info.summary?.round ?? 1,
    1
  );
  const maxRounds = asNullableNum(
    info.rawView?.rounds ?? info.rawView?.maxRounds ?? info.publicView?.maxRounds ?? info.summary?.maxRounds
  );

  const envelope = {
    activeSeats: [...info.activeSeats],
    antiFog: {
      enforced: true,
      hiddenInfo,
      hiddenSeatsProtected,
      revealed: reveal,
      spectator: isSpectator,
      viewerSeat,
    },
    done: info.done,
    gameId: resolvedGameId,
    maxRounds,
    phase,
    revealed: reveal,
    round,
    schema: 'motionarena.seat_view.v3',
    seats: [...info.seats],
    tick: asNum(session?.tick ?? info.rawView?.tick ?? 0, 0),
    turn,
    viewerSeat,
    winners: asStrArray(info.winners),
    ...specific,
  };

  // Defense-in-depth safety belt: recursively strip forbidden keys & redact private paths.
  const sanitized = stripForbiddenRecursive(toJsonSafe(envelope));
  sanitized.obs_hash_source = buildObsHashSource(sanitized);

  if (opts.strictAssert !== false) {
    assertNoSecretKeys(sanitized);
  }
  return sanitized;
}

export function sanitizePublicSummary(gameId, summary) {
  const s = summary && typeof summary === 'object' ? summary : {};
  const publicLog = Array.isArray(s.publicLog)
    ? s.publicLog.slice(-40).map((entry) => {
        if (typeof entry === 'string') return redactPathLeaks(entry);
        if (!entry || typeof entry !== 'object') return null;
        return stripForbiddenRecursive(toJsonSafe({
          action: entry.action ?? entry.actionId ?? entry.type ?? null,
          label: entry.label ?? null,
          seatId: entry.seatId ?? entry.botId ?? null,
          text: entry.text ?? null,
          tick: entry.tick ?? null,
          turn: entry.turn ?? null,
          type: entry.type ?? null,
        }));
      }).filter((x) => x !== null)
    : [];

  const boardMeta = s.boardMeta && typeof s.boardMeta === 'object'
    ? stripForbiddenRecursive(toJsonSafe(pickPrimitiveMap(s.boardMeta)))
    : {};

  const out = {
    activeSeats: asStrArray(s.activeSeats),
    boardMeta,
    gameId: asStr(gameId || s.gameId, ''),
    maxRounds: asNullableNum(s.maxRounds),
    phase: asStr(s.phase, 'active'),
    publicLog,
    round: asNum(s.round, 1),
    scores: pickScoreMap(s.scores),
    winners: asStrArray(s.winners),
  };
  return stripForbiddenRecursive(toJsonSafe(out));
}
