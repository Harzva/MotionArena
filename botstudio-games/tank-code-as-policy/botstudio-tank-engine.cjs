'use strict';

// Deterministic experimental arena. Models choose a tactic and target once per
// two simulated seconds; this fixed controller owns navigation, aim and firing.
// It is deliberately separate from the installed game registry and UI.
const GAME = 'tank-arena';
const VERSION = 'tank-arena/1';
const CFG = Object.freeze({
  width: 24, height: 14, tankRadius: 0.34, bulletRadius: 0.08,
  hp: 3, speed: 2.7, evadeSpeed: 3.0, bulletSpeed: 8.5,
  dt: 0.05, decisionSeconds: 2, steps: 40, sampleEvery: 2,
  fireInterval: 0.8, bulletLife: 4.5, maxBounces: 3,
  maxBullets: 96, defaultRounds: 16, maxRounds: 20
});
const MODES = Object.freeze([
  ['pursue', '追击'], ['flank-left', '左侧迂回'], ['flank-right', '右侧迂回'],
  ['evade', '闪避'], ['hold', '守位']
]);
const WALLS = Object.freeze([
  { x: 5, y: 2, w: 0.6, h: 4 }, { x: 5, y: 8, w: 0.6, h: 4 },
  { x: 18.4, y: 2, w: 0.6, h: 4 }, { x: 18.4, y: 8, w: 0.6, h: 4 },
  { x: 8, y: 3, w: 8, h: 0.6 }, { x: 8, y: 10.4, w: 8, h: 0.6 },
  { x: 11.7, y: 5, w: 0.6, h: 4 },
  { x: 8, y: 6.7, w: 1.8, h: 0.6 }, { x: 14.2, y: 6.7, w: 1.8, h: 0.6 }
]);
const SPAWNS = Object.freeze([
  [1.5, 1.5], [6.5, 1.5], [12.5, 1.5], [18.5, 1.5], [22.5, 4.5],
  [22.5, 12.5], [17.5, 12.5], [11.5, 12.5], [5.5, 12.5], [1.5, 9.5]
]);
const EPS = 1e-7;
const copy = value => JSON.parse(JSON.stringify(value));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const norm = (x, y) => {
  const d = Math.hypot(x, y);
  return d > EPS ? { x: x / d, y: y / d } : { x: 0, y: 0 };
};
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
function illegal(message) {
  throw Object.assign(new Error(message), { code: 'GAME_ILLEGAL_ACTION' });
}
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function clear(map, x, y, radius = CFG.tankRadius) {
  if (!Number.isFinite(x) || !Number.isFinite(y) ||
      x < radius - EPS || y < radius - EPS ||
      x > map.width - radius + EPS || y > map.height - radius + EPS) return false;
  return !map.walls.some(w => x > w.x - radius + EPS && x < w.x + w.w + radius - EPS &&
    y > w.y - radius + EPS && y < w.y + w.h + radius - EPS);
}
function publicTank(t) {
  const { id, botId, seat, x, y, angle, heading, hp, alive, kills, damageDealt, shots,
    vx, vy, eliminatedAt, eliminatedBy, aimX, aimY } = t;
  return { id, botId, seat, x, y, angle, heading, hp, alive, kills, damageDealt,
    shots, vx, vy, eliminatedAt, eliminatedBy, aimX, aimY };
}
function frame(s, round, events) {
  return { time: s.time, round, tanks: s.tanks.map(publicTank),
    bullets: copy(s.bullets), events: copy(events) };
}
function start(game, botIds, seed, dealer = 0) {
  if (game !== GAME) illegal('Unknown arena game');
  if (!Array.isArray(botIds) || botIds.length < 2 || botIds.length > 10 ||
      new Set(botIds).size !== botIds.length ||
      botIds.some(id => typeof id !== 'string' || !/^[A-Za-z0-9_.:-]{1,96}$/.test(id))) {
    illegal('Tank arena requires 2–10 unique stable Bot IDs');
  }
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xFFFFFFFF) illegal('Seed must be uint32');
  if (!Number.isSafeInteger(dealer)) illegal('Dealer must be an integer');
  const n = botIds.length, first = ((dealer % n) + n) % n, rng = random(seed);
  const offset = Math.floor(rng() * SPAWNS.length), direction = rng() < 0.5 ? -1 : 1;
  const tanks = botIds.map((botId, seat) => {
    const index = (offset + direction * Math.floor(seat * SPAWNS.length / n) + SPAWNS.length) % SPAWNS.length;
    const [x, y] = SPAWNS[index], angle = Math.atan2(CFG.height / 2 - y, CFG.width / 2 - x);
    return { id: botId, botId, seat, x, y, angle, heading: angle, hp: CFG.hp, alive: true,
      kills: 0, damageDealt: 0, shots: 0, vx: 0, vy: 0, cooldown: 0.2,
      eliminatedAt: null, eliminatedBy: null, aimX: CFG.width / 2, aimY: CFG.height / 2 };
  });
  const state = { schema: 'botstudio.tank-arena/1', rulesVersion: VERSION, game: GAME,
    seed, botIds: [...botIds], dealer: first, current: first, turn: 0, round: 0,
    maxRounds: CFG.defaultRounds, time: 0, phase: 'decision',
    map: { width: CFG.width, height: CFG.height, walls: copy(WALLS) }, tanks,
    bullets: [], nextBulletId: 1, pending: botIds.map(() => null),
    physicsFrames: [], roundEvents: [], result: null };
  state.physicsFrames = [frame(state, 0, [])];
  return state;
}
function actionsFor(s, botId) {
  const t = s.tanks.find(t => t.botId === botId);
  if (s.result || !t?.alive) return [];
  return s.tanks.filter(other => other.alive && other.botId !== botId).flatMap(other =>
    MODES.map(([mode, title]) => ({
      id: mode + '/' + other.seat, type: mode, mode,
      targetBotId: other.botId, targetSeat: other.seat,
      label: title + '，目标 ' + other.botId
    })));
}
function legalActions(s) {
  const botId = s.botIds[s.current];
  if (s.pending[s.current] !== null) return [];
  return actionsFor(s, botId);
}
// The public observation is identical before and after other players submit.
// Even reveal:true is only a replay projection: sealed pending orders stay private.
function observe(s, botId, { reveal = false } = {}) {
  if (botId != null && !s.botIds.includes(botId)) illegal('Unknown observer');
  const value = {
    schema: s.schema, rulesVersion: s.rulesVersion, game: s.game,
    selfId: botId ?? null, currentBotId: botId ?? null,
    phase: s.phase, round: s.round, maxRounds: s.maxRounds,
    time: s.time, decisionSeconds: CFG.decisionSeconds,
    control: 'Model tactic/target; deterministic navigation, aim and automatic fire',
    map: copy(s.map), tanks: s.tanks.map(publicTank), bullets: copy(s.bullets),
    lastRoundEvents: copy(s.roundEvents), result: copy(s.result)
  };
  if (reveal) value.physicsFrames = copy(s.physicsFrames);
  return value;
}
function nearest(s, self) {
  return s.tanks.filter(t => t.alive && t.botId !== self.botId)
    .sort((a, b) => Math.hypot(a.x - self.x, a.y - self.y) - Math.hypot(b.x - self.x, b.y - self.y) ||
      a.seat - b.seat)[0];
}
function choose(s) {
  const me = s.tanks[s.current], target = nearest(s, me);
  if (!target || s.result) illegal('No legal tank turn');
  const danger = s.bullets.some(b => Math.hypot(b.x - me.x, b.y - me.y) < 3 &&
    (b.x - me.x) * b.vx + (b.y - me.y) * b.vy < 0);
  const d = Math.hypot(target.x - me.x, target.y - me.y);
  const mode = danger ? 'evade' : d > 6 ? 'pursue' : (s.round + me.seat) % 2 ? 'flank-left' : 'flank-right';
  return mode + '/' + target.seat;
}
function cell(map, x, y) {
  return clamp(Math.floor(y), 0, map.height - 1) * map.width + clamp(Math.floor(x), 0, map.width - 1);
}
function navigate(map, from, goal) {
  const count = map.width * map.height;
  const open = new Uint8Array(count);
  let goalId = -1, goalDistance = Infinity, startId = -1, startDistance = Infinity;
  for (let id = 0; id < count; id++) {
    const x = id % map.width + 0.5, y = Math.floor(id / map.width) + 0.5;
    if (!clear(map, x, y)) continue;
    open[id] = 1;
    const dg = (x - goal.x) ** 2 + (y - goal.y) ** 2;
    const ds = (x - from.x) ** 2 + (y - from.y) ** 2;
    if (dg < goalDistance) { goalDistance = dg; goalId = id; }
    if (ds < startDistance) { startDistance = ds; startId = id; }
  }
  const actual = cell(map, from.x, from.y);
  if (open[actual]) startId = actual;
  if (goalId < 0 || startId < 0) return from;
  if (startId === goalId) return clear(map, goal.x, goal.y) ? goal :
    { x: goalId % map.width + 0.5, y: Math.floor(goalId / map.width) + 0.5 };
  const next = new Int16Array(count).fill(-1), queue = new Int16Array(count);
  let head = 0, tail = 0;
  queue[tail++] = goalId; next[goalId] = goalId;
  while (head < tail && next[startId] < 0) {
    const id = queue[head++], x = id % map.width, y = Math.floor(id / map.width);
    for (const nid of [y > 0 ? id - map.width : -1, x + 1 < map.width ? id + 1 : -1,
      y + 1 < map.height ? id + map.width : -1, x > 0 ? id - 1 : -1]) {
      if (nid < 0 || !open[nid] || next[nid] >= 0) continue;
      next[nid] = id; queue[tail++] = nid;
    }
  }
  const id = next[startId];
  return id < 0 ? from : { x: id % map.width + 0.5, y: Math.floor(id / map.width) + 0.5 };
}
function movement(s, t, action) {
  const target = s.tanks[action.targetSeat]?.alive ? s.tanks[action.targetSeat] : nearest(s, t);
  if (!target || action.mode === 'hold') return { x: t.x, y: t.y };
  let goal = { x: target.x, y: target.y }, speed = CFG.speed;
  const away = norm(t.x - target.x, t.y - target.y), distance = Math.hypot(t.x - target.x, t.y - target.y);
  if (action.mode.startsWith('flank') && distance < 9) {
    const sign = action.mode === 'flank-left' ? -1 : 1;
    const c = Math.cos(sign * Math.PI / 3), sin = Math.sin(sign * Math.PI / 3);
    goal = { x: target.x + (away.x * c - away.y * sin) * 4.5,
      y: target.y + (away.x * sin + away.y * c) * 4.5 };
  } else if (action.mode === 'evade') {
    speed = CFG.evadeSpeed;
    let vx = away.x, vy = away.y;
    const danger = s.bullets.filter(b => Math.hypot(b.x - t.x, b.y - t.y) < 5 &&
      (b.x - t.x) * b.vx + (b.y - t.y) * b.vy < 0)
      .sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y) || a.id - b.id)[0];
    if (danger) {
      const side = (t.x - danger.x) * -danger.vy + (t.y - danger.y) * danger.vx;
      const perpendicular = norm(-danger.vy * (side >= 0 ? 1 : -1), danger.vx * (side >= 0 ? 1 : -1));
      vx += perpendicular.x * 2; vy += perpendicular.y * 2;
    }
    const n = norm(vx, vy); goal = { x: t.x + n.x * 4, y: t.y + n.y * 4 };
  }
  const point = navigate(s.map, t, goal), d = Math.hypot(point.x - t.x, point.y - t.y);
  const n = norm(point.x - t.x, point.y - t.y), step = Math.min(speed * CFG.dt, d);
  const proposal = { x: t.x + n.x * step, y: t.y + n.y * step };
  if (clear(s.map, proposal.x, proposal.y) &&
      !wallHit(s.map, t, proposal.x - t.x, proposal.y - t.y, CFG.tankRadius)) return proposal;
  if (clear(s.map, proposal.x, t.y) &&
      !wallHit(s.map, t, proposal.x - t.x, 0, CFG.tankRadius)) return { x: proposal.x, y: t.y };
  if (clear(s.map, t.x, proposal.y) &&
      !wallHit(s.map, t, 0, proposal.y - t.y, CFG.tankRadius)) return { x: t.x, y: proposal.y };
  return { x: t.x, y: t.y };
}
function moveTanks(s, plans) {
  const proposals = s.tanks.map(t => t.alive ? movement(s, t, plans[t.seat]) : { x: t.x, y: t.y });
  const blocked = new Set();
  // Restoring a blocked vehicle to its old position can obstruct a third one.
  // Resolve the whole set to a fixed point, without moving any pair in order.
  let changed = true;
  while (changed) {
    changed = false;
    for (let a = 0; a < s.tanks.length; a++) for (let b = a + 1; b < s.tanks.length; b++) {
      if (!s.tanks[a].alive || !s.tanks[b].alive) continue;
      const pa = blocked.has(a) ? s.tanks[a] : proposals[a];
      const pb = blocked.has(b) ? s.tanks[b] : proposals[b];
      if (Math.hypot(pa.x - pb.x, pa.y - pb.y) < CFG.tankRadius * 2 - EPS &&
          (!blocked.has(a) || !blocked.has(b))) {
        blocked.add(a); blocked.add(b); changed = true;
      }
    }
  }
  for (const t of s.tanks) {
    const p = blocked.has(t.seat) ? t : proposals[t.seat];
    const dx = p.x - t.x, dy = p.y - t.y;
    t.vx = dx / CFG.dt; t.vy = dy / CFG.dt;
    if (Math.hypot(dx, dy) > EPS) t.heading = Math.atan2(dy, dx);
    t.x = p.x; t.y = p.y;
  }
}
function slab(x, y, dx, dy, wall) {
  let enter = -Infinity, leave = Infinity, normal = { x: 0, y: 0 };
  const axes = [[x, dx, wall.x, wall.x + wall.w, 1, 0],
    [y, dy, wall.y, wall.y + wall.h, 0, 1]];
  for (const [p, d, lo, hi, nx, ny] of axes) {
    if (Math.abs(d) < EPS) { if (p < lo || p > hi) return null; continue; }
    let near = (lo - p) / d, far = (hi - p) / d, sign = -1;
    if (near > far) { [near, far] = [far, near]; sign = 1; }
    if (near > enter) { enter = near; normal = { x: nx * sign, y: ny * sign }; }
    leave = Math.min(leave, far);
    if (enter > leave) return null;
  }
  if (enter < -EPS || enter > 1 + EPS || leave < 0) return null;
  return { t: Math.max(0, enter), normal };
}
function wallHit(map, b, dx, dy, r = CFG.bulletRadius) {
  const walls = [...map.walls,
    { x: -2, y: -2, w: 2, h: map.height + 4 },
    { x: map.width, y: -2, w: 2, h: map.height + 4 },
    { x: -2, y: -2, w: map.width + 4, h: 2 },
    { x: -2, y: map.height, w: map.width + 4, h: 2 }];
  let best = null;
  for (const w of walls) {
    const hit = slab(b.x, b.y, dx, dy, { x: w.x - r, y: w.y - r, w: w.w + 2 * r, h: w.h + 2 * r });
    if (hit && (!best || hit.t < best.t)) best = hit;
  }
  return best;
}
function circleHit(b, dx, dy, t) {
  const ox = b.x - t.x, oy = b.y - t.y, r = CFG.tankRadius + CFG.bulletRadius;
  const a = dx * dx + dy * dy, c = ox * ox + oy * oy - r * r;
  if (c <= 0) return 0;
  if (a < EPS) return null;
  const k = 2 * (ox * dx + oy * dy), discriminant = k * k - 4 * a * c;
  if (discriminant < 0) return null;
  const u = (-k - Math.sqrt(discriminant)) / (2 * a);
  return u >= -EPS && u <= 1 + EPS ? Math.max(0, u) : null;
}
function aimAndFire(s, plans, events) {
  for (const t of s.tanks) {
    if (!t.alive) continue;
    t.cooldown = Math.max(0, t.cooldown - CFG.dt);
    const intended = s.tanks[plans[t.seat].targetSeat];
    const target = intended?.alive ? intended : nearest(s, t);
    if (!target) continue;
    const travel = Math.min(0.65, Math.hypot(target.x - t.x, target.y - t.y) / CFG.bulletSpeed);
    t.aimX = clamp(target.x + target.vx * travel, CFG.tankRadius, s.map.width - CFG.tankRadius);
    t.aimY = clamp(target.y + target.vy * travel, CFG.tankRadius, s.map.height - CFG.tankRadius);
    const desired = Math.atan2(t.aimY - t.y, t.aimX - t.x);
    t.angle += clamp(angleDiff(desired, t.angle), -5 * CFG.dt, 5 * CFG.dt);
    t.angle = Math.atan2(Math.sin(t.angle), Math.cos(t.angle));
    if (t.cooldown > EPS || Math.abs(angleDiff(desired, t.angle)) > 0.18 || s.bullets.length >= CFG.maxBullets) continue;
    const x = t.x + Math.cos(t.angle) * (CFG.tankRadius + CFG.bulletRadius + 0.03);
    const y = t.y + Math.sin(t.angle) * (CFG.tankRadius + CFG.bulletRadius + 0.03);
    if (!clear(s.map, x, y, CFG.bulletRadius)) continue;
    const b = { id: s.nextBulletId++, ownerBotId: t.botId, x, y,
      vx: Math.cos(t.angle) * CFG.bulletSpeed, vy: Math.sin(t.angle) * CFG.bulletSpeed,
      bounces: 0, age: 0 };
    s.bullets.push(b); t.shots++; t.cooldown = CFG.fireInterval;
    events.push({ type: 'shot', time: s.time, botId: t.botId, ownerBotId: t.botId,
      bulletId: b.id, x, y });
  }
}
function moveBullets(s, events) {
  const survivors = [], hits = [];
  for (const b of s.bullets) {
    b.age += CFG.dt;
    if (b.age > CFG.bulletLife + EPS) continue;
    let remaining = CFG.dt, alive = true, elapsed = 0;
    for (let iteration = 0; iteration < 5 && alive && remaining > EPS; iteration++) {
      const dx = b.vx * remaining, dy = b.vy * remaining, wall = wallHit(s.map, b, dx, dy);
      let target = null, hitAt = Infinity;
      for (const t of s.tanks) {
        if (!t.alive || (t.botId === b.ownerBotId && (b.bounces === 0 || b.age < 0.2))) continue;
        const u = circleHit(b, dx, dy, t);
        if (u !== null && u < hitAt) { hitAt = u; target = t; }
      }
      if (target && (!wall || hitAt < wall.t - EPS)) {
        b.x += dx * hitAt; b.y += dy * hitAt;
        hits.push({ victim: target.seat, ownerBotId: b.ownerBotId, bulletId: b.id,
          time: s.time + elapsed + remaining * hitAt, x: b.x, y: b.y });
        alive = false;
      } else if (wall) {
        b.x += dx * wall.t; b.y += dy * wall.t;
        b.bounces++;
        events.push({ type: 'bounce', time: s.time + elapsed + remaining * wall.t,
          ownerBotId: b.ownerBotId, bulletId: b.id, x: b.x, y: b.y });
        if (b.bounces > CFG.maxBounces) { alive = false; break; }
        if (wall.normal.x) b.vx = -b.vx;
        if (wall.normal.y) b.vy = -b.vy;
        b.x += wall.normal.x * EPS * 4; b.y += wall.normal.y * EPS * 4;
        elapsed += remaining * wall.t; remaining *= 1 - wall.t;
      } else { b.x += dx; b.y += dy; remaining = 0; }
    }
    if (alive && clear(s.map, b.x, b.y, CFG.bulletRadius)) survivors.push(b);
  }
  s.bullets = survivors;
  // Hit detection used the same live snapshot. Applying damage afterwards permits
  // mutual elimination; a killed shooter's already-fired projectile still counts.
  hits.sort((a, b) => a.time - b.time || a.bulletId - b.bulletId);
  for (const hit of hits) {
    const victim = s.tanks[hit.victim], shooter = s.tanks.find(t => t.botId === hit.ownerBotId);
    if (victim.hp <= 0) continue;
    victim.hp--;
    if (shooter && shooter !== victim) shooter.damageDealt++;
    events.push({ type: 'hit', time: hit.time, ownerBotId: hit.ownerBotId,
      victimBotId: victim.botId, bulletId: hit.bulletId, x: hit.x, y: hit.y, hp: victim.hp });
    if (victim.hp === 0) {
      victim.alive = false; victim.vx = 0; victim.vy = 0;
      victim.eliminatedAt = hit.time; victim.eliminatedBy = hit.ownerBotId;
      if (shooter && shooter !== victim) shooter.kills++;
      events.push({ type: 'elimination', time: hit.time, ownerBotId: hit.ownerBotId,
        botId: hit.ownerBotId, victimBotId: victim.botId, bulletId: hit.bulletId,
        x: victim.x, y: victim.y, selfHit: shooter === victim });
    }
  }
}
function finish(s, reason) {
  const alive = s.tanks.filter(t => t.alive);
  s.phase = 'finished';
  s.result = {
    winnerBotIds: reason === 'last-tank-standing' ? [alive[0].botId] : [],
    scores: Object.fromEntries(s.tanks.map(t => [t.botId, t.kills])),
    reason, draw: reason !== 'last-tank-standing',
    standings: s.tanks.map(t => ({ botId: t.botId, kills: t.kills, hp: t.hp,
      alive: t.alive, damageDealt: t.damageDealt, eliminatedAt: t.eliminatedAt }))
      .sort((a, b) => Number(b.alive) - Number(a.alive) || b.kills - a.kills ||
        b.hp - a.hp || s.botIds.indexOf(a.botId) - s.botIds.indexOf(b.botId))
  };
}
function advance(s) {
  const plans = s.pending.map((id, seat) => id === null ? null :
    actionsFor(s, s.botIds[seat]).find(a => a.id === id));
  const round = s.round + 1;
  s.physicsFrames = [frame(s, round, [])]; s.roundEvents = [];
  let buffered = [];
  for (let step = 0; step < CFG.steps; step++) {
    moveTanks(s, plans);
    const events = [];
    aimAndFire(s, plans, events);
    moveBullets(s, events);
    s.time = Math.round((s.time + CFG.dt) * 1000000) / 1000000;
    s.roundEvents.push(...events); buffered.push(...events);
    const alive = s.tanks.filter(t => t.alive).length;
    if ((step + 1) % CFG.sampleEvery === 0 || alive <= 1) {
      s.physicsFrames.push(frame(s, round, buffered)); buffered = [];
    }
    if (alive <= 1) { finish(s, alive === 1 ? 'last-tank-standing' : 'mutual-elimination'); break; }
  }
  s.round = round;
  if (!s.result && s.round >= s.maxRounds) finish(s, 'round-limit');
  s.pending = s.botIds.map(() => null);
}
function submit(s, botId, actionId) {
  if (s?.game !== GAME || s.result) illegal('Tank arena is not accepting decisions');
  if (!Number.isInteger(s.maxRounds) || s.maxRounds < 1 || s.maxRounds > CFG.maxRounds) illegal('maxRounds must be 1–20');
  const seat = s.botIds.indexOf(botId);
  if (seat < 0 || !s.tanks[seat].alive || s.pending[seat] !== null) illegal('Player is absent, eliminated or already submitted');
  const action = actionsFor(s, botId).find(a => a.id === actionId);
  if (!action) illegal('Action must be one supplied legal action ID');
  const next = copy(s);
  next.pending[seat] = actionId; next.turn++;
  const batchResolved = next.tanks.every(t => !t.alive || next.pending[t.seat] !== null);
  if (batchResolved) advance(next);
  const order = next.botIds.map((_, i) => (next.dealer + next.round + i) % next.botIds.length);
  next.current = order.find(i => next.tanks[i].alive && next.pending[i] === null) ?? 0;
  return { state: next, event: { type: next.result ? 'match-finished' :
    batchResolved ? 'round-resolved' : 'action-submitted', botId, actionId,
    label: action.label, turn: next.turn, round: next.round, time: next.time,
    batchResolved, physicsFrameCount: batchResolved ? next.physicsFrames.length : 0 } };
}
function apply(s, actionId) { return submit(s, s.botIds[s.current], actionId); }

module.exports = { start, legalActions, apply, observe, choose, submit,
  GAME, VERSION, constants: CFG };

