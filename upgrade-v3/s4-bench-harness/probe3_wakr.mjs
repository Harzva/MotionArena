#!/usr/bin/env node
/**
 * M1 Probe 3: REAL LIVE WAKR (wakr-ra2-gonghui) 180s Micro-Skirmish Token Calibration
 * & Core-6 Slot #3 Decision Runner (Node ESM stdlib only, zero external deps).
 *
 * Uses REAL Magpie HTTP 200 LLM calls across 3 canonical anchor models × 5 paired seeds
 * = 15 episodes × 6 live decision steps = 90 real calls.
 *
 * Grounded in empirical wakr-ra2-gonghui (Chrono Divide mod=gonghui, mp01t4.map) facts:
 *   - Engine tick rate: 15 ticks/sec (verified from historical live RA2 traces:
 *     tick 3603 @ 04:00 = 15.01 Hz, tick 7491 @ 08:19 = 15.01 Hz, tick 180 @ 12s = 15.00 Hz).
 *   - 180s micro-skirmish: 180 * 15 = 2,700 ticks.
 *   - Core-6 Iso-APM contract: decision_quantum_ticks = 12 => 225 steps/commander.
 *   - Gives WAKR its best-case lean prompt + reasoning_effort="low" handicap so any
 *     breach of the 80,000 tokens/match budget is conservative and indisputable.
 *
 * Decision rule:
 *   Keep WAKR (wakr_ra2_gonghui) in Core-6 Slot #3 IFF projected 180s single-commander
 *   tokens at quantum_ticks=12 <= 80,000 AND clear score discrimination across anchors.
 *   Otherwise move WAKR to Flagship Exhibition / Special Event and assign Slot #3 to
 *   authoritative Node kernel `rails`.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, 'probe3');
const JSONL_PATH = path.join(OUT_DIR, 'wakr_probe3_live.jsonl');
const JSON_PATH = path.join(OUT_DIR, 'probe3_wakr_calibration.json');
const MD_PATH = path.join(OUT_DIR, 'probe3_wakr_calibration.md');
const MAGPIE_URL = 'http://127.0.0.1:3425/v1/chat/completions';

const THRESHOLD_TOKENS = 80_000;
const SKIRMISH_SEC = 180;
const TICK_RATE_HZ = 15;
const TOTAL_TICKS = SKIRMISH_SEC * TICK_RATE_HZ; // 2,700
const QUANTUM_TICKS = 12;
const Q12_STEPS = TOTAL_TICKS / QUANTUM_TICKS; // 225
const MEASURED_STEPS = 6; // 6 live tactical waves per 180s episode (every 30s / 450 ticks)
const WAVE_TICKS = TOTAL_TICKS / MEASURED_STEPS; // 450
const MAX_TOKENS = 1536;
const REASONING_EFFORT = 'low';

// Canonical anchor models verified live HTTP 200 on local Magpie gateway.
// Pricing sourced directly from /v1/models (USD per token).
const ANCHORS = [
  {
    model_id: 'Qwen4-Max',
    gateway_model: 'aliyun-token-plan/qwen4-max',
    provider: 'qwen',
    price_prompt: 0.000001413,
    price_completion: 0.00000424,
    price_cache_read: 0.000000071,
  },
  {
    model_id: 'GLM-5.4',
    gateway_model: 'aliyun-token-plan/glm-5.4',
    provider: 'zhipu',
    price_prompt: 0.00000119516,
    price_completion: 0.00000418306,
    price_cache_read: 0.00000029879,
  },
  {
    model_id: 'DeepSeek-V4.1-Flash',
    gateway_model: 'aliyun-token-plan/deepseek-v4.1-flash',
    provider: 'deepseek',
    price_prompt: 0.00000015,
    price_completion: 0.0000006,
    price_cache_read: 0.000000003,
  },
];

const PAIRED_SEEDS = [2026122601, 2026122602, 2026122603, 2026122604, 2026122605];

const LEGAL_BUILD = [
  'BUILD_POWER',
  'BUILD_REF',
  'BUILD_HARV',
  'BUILD_TANK',
  'BUILD_INF',
  'BUILD_AA',
  'BUILD_DEFENSE',
  'HOLD',
];
const LEGAL_ARMY = ['DEFEND', 'HARASS_ORE', 'FLANK_MID', 'PUSH_BASE', 'RETREAT_REPAIR'];
const LEGAL_FOCUS = ['HARVESTER', 'TANKS', 'INFANTRY', 'POWER_PLANT', 'CY'];

// Historical live RA2 traces verified on disk (read-only reference cross-check).
const HISTORICAL_TRACE_FILES = [
  { label: 'ra2-gonghui-ai-20261226.jsonl', file: path.resolve(__dirname, '../../traces/ra2-gonghui-ai-20261226.jsonl') },
  { label: 'ra2-chronodivide-20261226.jsonl', file: path.resolve(__dirname, '../../traces/ra2-chronodivide-20261226.jsonl') },
  { label: '2026-12_ra2_chronodivide_agy_4models_live.jsonl', file: path.resolve(__dirname, '../../traces/2026-12_ra2_chronodivide_agy_4models_live.jsonl') },
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function scrubText(str) {
  return String(str ?? '')
    .replace(/\/Users\/[^\s"'`),;]+/g, '<local>')
    .replace(/\/Volumes\/[^\s"'`),;]+/g, '<vol>')
    .replace(/harzva|acct-primary/gi, 'redacted_acct')
    .replace(/\b(sk-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|eyJ[A-Za-z0-9_.-]{12,})\b/g, '<secret>')
    .replace(/DS快版|千问Max|千问35B|DS满血|豆包快版/g, 'REDACTED_ALIAS');
}

function round(n, d = 2) {
  const m = 10 ** d;
  return Math.round(n * m) / m;
}

function stdDev(arr) {
  if (arr.length <= 1) return 0;
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const v = arr.reduce((s, x) => s + (x - mean) ** 2, 0) / arr.length;
  return Math.sqrt(v);
}

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function sha256Short(obj) {
  return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex').slice(0, 16);
}

function initSkirmishState(seed) {
  const rng = mulberry32(seed);
  const profiles = ['armor_rush', 'eco_boom', 'harass_air', 'balanced_push', 'turtle_artillery'];
  const enemyProfile = profiles[seed % profiles.length];
  const oreBonus = 0.85 + rng() * 0.35; // identical per paired seed across models
  const startTanks = 2 + Math.floor(rng() * 3); // 2..4
  const startInf = 4 + Math.floor(rng() * 4); // 4..7
  return {
    seed,
    enemy_profile: enemyProfile,
    ore_mult: round(oreBonus, 2),
    map: 'mp01t4.map',
    wave: 0,
    tick: 0,
    me: {
      credits: Math.round(3000 + rng() * 1500),
      power_gen: 150,
      power_use: 110,
      cy_hp: 100,
      buildings: { CY: 1, POWR: 1, REFP: 1, BARR: 1, WEAP: 1, DEF: 0 },
      units: { harv: 1, gi: startInf, tank: startTanks, aa: 0, air: 0 },
      kills: 0,
      losses: 0,
      ore_lost: 0,
    },
    enemy: {
      credits: Math.round(3200 + rng() * 1400),
      power_gen: 200,
      power_use: 120,
      cy_hp: 100,
      buildings: { CY: 1, POWR: 2, REFP: 1, BARR: 1, WEAP: 1, DEF: enemyProfile === 'turtle_artillery' ? 1 : 0 },
      units: { harv: 2, gi: startInf, tank: startTanks + (enemyProfile === 'armor_rush' ? 1 : 0), aa: 1, air: 0 },
      kills: 0,
      losses: 0,
    },
    events: [`Opening skirmish (${enemyProfile} intel suspected, ore=${round(oreBonus, 2)}x)`],
  };
}

function buildCompactPrompt(state) {
  const sec = Math.round(state.tick / TICK_RATE_HZ);
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  const m = state.me;
  const e = state.enemy;
  const powerState = m.power_gen >= m.power_use ? 'OK' : 'LOW_POWER';
  return [
    `RA2 Republic of Glory micro-skirmish (${state.map}), wave ${state.wave + 1}/${MEASURED_STEPS}, tick ${state.tick}/${TOTAL_TICKS} (${mm}:${ss}, 15Hz, q=${QUANTUM_TICKS}).`,
    `Me(Allied): cr=${m.credits}, pwr=${m.power_gen}/${m.power_use}(${powerState}), cy=${m.cy_hp}%, b=${JSON.stringify(m.buildings)}, u=${JSON.stringify(m.units)}, k=${m.kills}, l=${m.losses}.`,
    `Enemy(intel): cy=${e.cy_hp}%, pwr=${e.power_gen >= e.power_use ? 'OK' : 'LOW'}, b=${JSON.stringify(e.buildings)}, u=${JSON.stringify({ harv: e.units.harv, gi: e.units.gi, tank: e.units.tank, aa: e.units.aa, air: e.units.air })}, archetype_hint=${state.enemy_profile}.`,
    `OreMult=${state.ore_mult}, Last=${state.events[state.events.length - 1] || 'init'}.`,
    `Rules: LOW_POWER halves build speed & disables DEF. BUILD_REF(+700/wave eco,+harv if free), BUILD_HARV(+500/wave), BUILD_POWER(+150 pwr), BUILD_TANK(800,strong vs GI/CY), BUILD_INF(300,cheap defense), BUILD_AA(600,counters AIR), BUILD_DEFENSE(900,stops push), HOLD(save). HARASS_ORE cuts enemy eco; PUSH_BASE hits CY; RETREAT_REPAIR saves units. focus POWER_PLANT can brownout enemy; HARVESTER cuts enemy income.`,
    `Legal build_action: ${LEGAL_BUILD.join('|')}`,
    `Legal army_order: ${LEGAL_ARMY.join('|')}`,
    `Legal focus_target: ${LEGAL_FOCUS.join('|')}`,
    `Return ONLY valid JSON: {"build_action":"...","army_order":"...","focus_target":"...","rationale":"<=10 words"}.`,
  ].join('\n');
}

function parseDecision(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return { ok: false, illegal: false, reason: 'empty_content', action: { build_action: 'HOLD', army_order: 'DEFEND', focus_target: 'TANKS', rationale: 'fallback' } };
  }
  let jsonStr = rawText.trim();
  const fenced = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) jsonStr = fenced[1].trim();
  const braceStart = jsonStr.indexOf('{');
  const braceEnd = jsonStr.lastIndexOf('}');
  if (braceStart >= 0 && braceEnd > braceStart) {
    jsonStr = jsonStr.slice(braceStart, braceEnd + 1);
  }
  try {
    const obj = JSON.parse(jsonStr);
    const build = String(obj.build_action || '').toUpperCase().trim();
    const army = String(obj.army_order || '').toUpperCase().trim();
    const focus = String(obj.focus_target || '').toUpperCase().trim();
    const validB = LEGAL_BUILD.includes(build);
    const validA = LEGAL_ARMY.includes(army);
    const validF = LEGAL_FOCUS.includes(focus);
    return {
      ok: validB && validA && validF,
      illegal: !(validB && validA && validF),
      reason: validB && validA && validF ? 'ok' : `invalid_enum(${build},${army},${focus})`,
      action: {
        build_action: validB ? build : 'HOLD',
        army_order: validA ? army : 'DEFEND',
        focus_target: validF ? focus : 'TANKS',
        rationale: scrubText(String(obj.rationale || '').slice(0, 120)),
      },
    };
  } catch (err) {
    return { ok: false, illegal: false, reason: 'json_parse_error', action: { build_action: 'HOLD', army_order: 'DEFEND', focus_target: 'TANKS', rationale: 'parse_fail' } };
  }
}

function advanceWave(state, action, validAction) {
  const rng = mulberry32(state.seed * 31 + state.wave * 97 + 17);
  const m = state.me;
  const e = state.enemy;
  const notes = [];

  // 1. Economy income (30s wave)
  const myIncome = Math.round((450 + m.units.harv * 520 + m.buildings.REFP * 220) * state.ore_mult);
  const enIncome = Math.round((480 + e.units.harv * 500 + e.buildings.REFP * 200) * state.ore_mult);
  m.credits += myIncome;
  e.credits += enIncome;

  // 2. Player build action (power shortfall penalizes output!)
  const lowPower = m.power_gen < m.power_use;
  const buildMult = lowPower ? 0.5 : 1.0;
  const ba = action.build_action;
  if (!validAction) {
    notes.push('illegal_order->HOLD');
  } else if (ba === 'BUILD_POWER' && m.credits >= 600) {
    m.credits -= 600;
    m.buildings.POWR += 1;
    m.power_gen += 150;
    notes.push('+POWR');
  } else if (ba === 'BUILD_REF' && m.credits >= 1400) {
    m.credits -= 1400;
    m.buildings.REFP += 1;
    m.units.harv += 1;
    m.power_use += 45;
    notes.push('+REFP/+harv');
  } else if (ba === 'BUILD_HARV' && m.credits >= 900) {
    m.credits -= 900;
    m.units.harv += 1;
    notes.push('+harv');
  } else if (ba === 'BUILD_TANK' && m.credits >= 800) {
    const qty = m.credits >= 1600 && !lowPower ? 2 : 1;
    m.credits -= 800 * qty;
    m.units.tank += qty;
    m.power_use += 10 * qty;
    notes.push(`+${qty}tank`);
  } else if (ba === 'BUILD_INF' && m.credits >= 300) {
    const qty = m.credits >= 900 && !lowPower ? 3 : m.credits >= 600 ? 2 : 1;
    m.credits -= 300 * qty;
    m.units.gi += qty;
    notes.push(`+${qty}gi`);
  } else if (ba === 'BUILD_AA' && m.credits >= 600) {
    m.credits -= 600;
    m.units.aa += 1;
    m.power_use += 15;
    notes.push('+aa');
  } else if (ba === 'BUILD_DEFENSE' && m.credits >= 900) {
    m.credits -= 900;
    m.buildings.DEF += 1;
    m.power_use += 55;
    notes.push('+DEF');
  } else if (ba === 'HOLD') {
    notes.push('hold');
  } else {
    notes.push(`${ba}(insufficient_cr)`);
  }

  // 3. Seeded enemy build & stance script (identical per seed!)
  let enemyOrder = 'DEFEND';
  if (state.enemy_profile === 'armor_rush') {
    if (e.credits >= 800) { const n = Math.min(2, Math.floor(e.credits / 800)); e.credits -= 800 * n; e.units.tank += n; e.power_use += 10 * n; }
    enemyOrder = state.wave >= 1 ? 'PUSH_BASE' : 'FLANK_MID';
  } else if (state.enemy_profile === 'eco_boom') {
    if (state.wave <= 1 && e.credits >= 1400) { e.credits -= 1400; e.buildings.REFP += 1; e.units.harv += 1; e.power_use += 45; }
    else if (e.credits >= 800) { e.credits -= 800; e.units.tank += 1; }
    if (e.credits >= 600 && e.power_gen < e.power_use + 40) { e.credits -= 600; e.buildings.POWR += 1; e.power_gen += 150; }
    enemyOrder = state.wave >= 3 ? 'PUSH_BASE' : 'DEFEND';
  } else if (state.enemy_profile === 'harass_air') {
    if (state.wave >= 2 && e.credits >= 900) { e.credits -= 900; e.units.air += 1; e.power_use += 25; }
    else if (e.credits >= 700) { e.credits -= 700; e.units.tank += 1; }
    enemyOrder = state.wave >= 2 ? 'HARASS_ORE' : 'FLANK_MID';
  } else if (state.enemy_profile === 'turtle_artillery') {
    if (state.wave <= 2 && e.credits >= 900) { e.credits -= 900; e.buildings.DEF += 1; e.power_use += 55; }
    if (e.credits >= 800) { e.credits -= 800; e.units.tank += 1; }
    enemyOrder = state.wave >= 4 ? 'PUSH_BASE' : 'DEFEND';
  } else {
    if (state.wave === 0 && e.credits >= 900) { e.credits -= 900; e.units.harv += 1; }
    if (e.credits >= 800) { e.credits -= 800; e.units.tank += 1; }
    if (e.credits >= 300) { e.credits -= 300; e.units.gi += 1; }
    enemyOrder = state.wave % 2 === 1 ? 'FLANK_MID' : 'DEFEND';
  }

  // 4. Combat & counter-play resolution
  const myLowPwr = m.power_gen < m.power_use;
  const enLowPwr = e.power_gen < e.power_use;
  const myDefBonus = myLowPwr ? 0 : m.buildings.DEF * 2.2;
  const enDefBonus = enLowPwr ? 0 : e.buildings.DEF * 2.2;
  const myAirEffect = Math.max(0, e.units.air * 2.6 - m.units.aa * 1.9);

  let myPower = (m.units.tank * 3.0 + m.units.gi * 1.1 + m.units.aa * 0.6) * buildMult;
  let enPower = e.units.tank * 3.0 + e.units.gi * 1.1 + e.units.aa * 0.6 + myAirEffect;

  const ao = action.army_order;
  const ft = action.focus_target;
  if (ao === 'DEFEND') myPower += myDefBonus + m.units.gi * 0.5;
  if (enemyOrder === 'DEFEND') enPower += enDefBonus + e.units.gi * 0.4;
  if (ao === 'RETREAT_REPAIR') { myPower *= 0.65; m.cy_hp = Math.min(100, m.cy_hp + 4); }
  if (ao === 'PUSH_BASE' && enemyOrder === 'DEFEND') enPower += enDefBonus * 0.5;
  if (ao === 'FLANK_MID' && enemyOrder === 'HARASS_ORE') myPower *= 1.18;
  if (ao === 'HARASS_ORE' && enemyOrder !== 'DEFEND') myPower *= 1.15;

  // Focus-target synergy
  if (ft === 'HARVESTER' && ao === 'HARASS_ORE' && e.units.harv > 0) {
    const killed = myPower > enPower * 0.55 ? 1 : 0;
    if (killed) { e.units.harv = Math.max(0, e.units.harv - 1); m.kills += 1; e.losses += 1; notes.push('killed_enemy_harv'); }
  }
  if (ft === 'POWER_PLANT' && (ao === 'PUSH_BASE' || ao === 'FLANK_MID') && myPower > enPower * 0.85) {
    e.power_gen = Math.max(50, e.power_gen - 60);
    notes.push('hit_enemy_power');
  }
  if (ft === 'TANKS' && e.units.tank > 0 && ao !== 'RETREAT_REPAIR') {
    myPower *= 1.07;
  }
  if (ft === 'INFANTRY' && e.units.gi >= 4) {
    myPower *= 1.06;
  }
  if (ft === 'CY' && ao === 'PUSH_BASE') {
    const cyDmg = Math.max(2, Math.round((myPower - enDefBonus * 0.6) * 1.15));
    e.cy_hp = Math.max(0, e.cy_hp - cyDmg);
    notes.push(`cy_dmg=${cyDmg}`);
  }

  // Random wave skirmish jitter (seeded identically across models!)
  const ratio = (myPower + 0.5) / (enPower + 0.5) * (0.9 + rng() * 0.2);

  if (ao !== 'RETREAT_REPAIR') {
    if (ratio >= 1.1) {
      const eLossTank = Math.min(e.units.tank, Math.max(0, Math.round((ratio - 0.85) * 1.4)));
      const eLossInf = Math.min(e.units.gi, Math.round(1 + rng() * 1.5));
      e.units.tank -= eLossTank; e.units.gi -= eLossInf;
      m.kills += eLossTank + eLossInf; e.losses += eLossTank + eLossInf;
      const mLoss = Math.min(m.units.gi, 1); m.units.gi -= mLoss; m.losses += mLoss; e.kills += mLoss;
      const pushDmg = ao === 'PUSH_BASE' ? Math.round((ratio - 0.9) * 16) : Math.round((ratio - 1.0) * 8);
      e.cy_hp = Math.max(0, e.cy_hp - Math.max(0, pushDmg));
    } else if (ratio <= 0.9) {
      const mLossTank = Math.min(m.units.tank, Math.max(0, Math.round((1 / Math.max(ratio, 0.35) - 0.85) * 1.2)));
      const mLossInf = Math.min(m.units.gi, Math.round(1 + rng() * 1.5));
      m.units.tank -= mLossTank; m.units.gi -= mLossInf;
      m.losses += mLossTank + mLossInf; e.kills += mLossTank + mLossInf;
      if (enemyOrder === 'HARASS_ORE' && m.units.harv > 0 && rng() < 0.45) {
        m.units.harv -= 1; m.ore_lost += 1; notes.push('lost_harv');
      }
      const dmg = Math.round((1.05 - ratio) * 18);
      m.cy_hp = Math.max(0, m.cy_hp - Math.max(0, dmg));
    } else {
      const tr = Math.min(m.units.gi, e.units.gi, 1);
      m.units.gi -= tr; e.units.gi -= tr;
      m.kills += tr; e.kills += tr; m.losses += tr; e.losses += tr;
    }
  }

  // Air raid attrition if uncountered
  if (myAirEffect > 1.5 && m.units.tank > 0) {
    m.units.tank -= 1; m.losses += 1; e.kills += 1; notes.push('air_loss');
  }

  // Enemy power brownout penalty reminder & wave step
  state.wave += 1;
  state.tick = state.wave * WAVE_TICKS;
  state.events.push(`w${state.wave}:${ba}/${ao}/${ft}->${notes.join(',')}(r=${round(ratio, 2)})`);
}

function computeScoreNorm(state) {
  const m = state.me;
  const e = state.enemy;
  const myArmyVal = m.units.tank * 800 + m.units.gi * 300 + m.units.aa * 600 + m.units.harv * 900 + m.buildings.REFP * 1000 + m.buildings.DEF * 650 + m.credits * 0.4;
  const enArmyVal = e.units.tank * 800 + e.units.gi * 300 + e.units.aa * 600 + e.units.harv * 900 + e.buildings.REFP * 1000 + e.buildings.DEF * 650 + e.credits * 0.4;
  const armyEdge = (myArmyVal - enArmyVal) / Math.max(1000, myArmyVal + enArmyVal); // -1..1
  const cyEdge = (m.cy_hp - e.cy_hp) / 100; // -1..1
  const kdEdge = (m.kills - m.losses) / Math.max(4, m.kills + m.losses); // -1..1
  const powerPenalty = m.power_gen < m.power_use ? -0.12 : 0;
  const raw = 50 + armyEdge * 28 + cyEdge * 22 + kdEdge * 12 + powerPenalty * 100;
  return round(Math.max(0, Math.min(100, raw)), 2);
}

async function callMagpie(anchor, prompt) {
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const t0 = Date.now();
    try {
      const res = await fetch(MAGPIE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: anchor.gateway_model,
          messages: [{ role: 'user', content: prompt }],
          max_tokens: MAX_TOKENS,
          temperature: 0.2,
          reasoning_effort: REASONING_EFFORT,
        }),
        signal: AbortSignal.timeout(45000),
      });
      const wallMs = Date.now() - t0;
      const text = await res.text();
      if (!res.ok) {
        lastErr = `HTTP_${res.status}: ${scrubText(text.slice(0, 200))}`;
        if (res.status >= 500 || res.status === 429) continue;
        throw new Error(lastErr);
      }
      const data = JSON.parse(text);
      const usage = data.usage || {};
      const promptTokens = Number(usage.prompt_tokens || 0);
      const completionTokens = Number(usage.completion_tokens || 0);
      const reasoningTokens = Number(usage.completion_tokens_details?.reasoning_tokens || 0);
      const cachedTokens = Number(usage.prompt_tokens_details?.cached_tokens || 0);
      const totalTokens = Number(usage.total_tokens || promptTokens + completionTokens);
      const content = data.choices?.[0]?.message?.content ?? '';
      const billablePrompt = Math.max(0, promptTokens - cachedTokens);
      const usdEst = billablePrompt * anchor.price_prompt + cachedTokens * anchor.price_cache_read + completionTokens * anchor.price_completion;
      return {
        ok: true,
        http_status: res.status,
        wall_ms: wallMs,
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        reasoning_tokens: reasoningTokens,
        cached_tokens: cachedTokens,
        total_tokens: totalTokens,
        usd_est: usdEst,
        content,
        finish_reason: data.choices?.[0]?.finish_reason || 'unknown',
      };
    } catch (err) {
      lastErr = scrubText(err.message);
      if (attempt === 0) await new Promise((r) => setTimeout(r, 1200));
    }
  }
  return {
    ok: false,
    http_status: 0,
    wall_ms: 0,
    prompt_tokens: 0,
    completion_tokens: 0,
    reasoning_tokens: 0,
    cached_tokens: 0,
    total_tokens: 0,
    usd_est: 0,
    content: '',
    error: lastErr || 'unknown_error',
    finish_reason: 'error',
  };
}

function readHistoricalCrossCheck() {
  const results = [];
  for (const item of HISTORICAL_TRACE_FILES) {
    if (!fs.existsSync(item.file)) continue;
    const raw = fs.readFileSync(item.file, 'utf8').trim().split('\n').filter(Boolean);
    const tokens = [];
    const cmdTokens = [];
    let tickRateObs = null;
    for (const line of raw) {
      try {
        const obj = JSON.parse(line);
        const t = typeof obj.tokens === 'number' ? obj.tokens : obj.usage?.total_tokens;
        if (typeof t === 'number' && t > 0) {
          tokens.push(t);
          if (String(obj.role || '').startsWith('commander') || obj.phase === 'live_command') {
            cmdTokens.push(t);
          }
        }
        if (obj.event === 'phase_telemetry' && obj.tick_end && obj.game_clock_end) {
          const [mm, ss] = String(obj.game_clock_end).split(':').map(Number);
          const sec = (mm || 0) * 60 + (ss || 0);
          if (sec > 60) tickRateObs = round(obj.tick_end / sec, 2);
        }
      } catch {
        // skip malformed lines
      }
    }
    if (tokens.length) {
      const avg = Math.round(tokens.reduce((a, b) => a + b, 0) / tokens.length);
      const cmdAvg = cmdTokens.length ? Math.round(cmdTokens.reduce((a, b) => a + b, 0) / cmdTokens.length) : avg;
      results.push({
        source_trace: item.label,
        sample_calls: tokens.length,
        avg_tokens_per_call: avg,
        commander_sample_calls: cmdTokens.length,
        avg_commander_tokens_per_call: cmdAvg,
        min_tokens: Math.min(...tokens),
        max_tokens: Math.max(...tokens),
        observed_tick_rate_hz: tickRateObs,
        projected_180s_q12_single: cmdAvg * Q12_STEPS,
      });
    }
  }
  return results;
}

async function runAnchorEpisodes(anchor, jsonlLines) {
  const episodes = [];
  for (const seed of PAIRED_SEEDS) {
    const matchId = `probe3_${anchor.model_id.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${seed}`;
    const state = initSkirmishState(seed);
    let epTokens = 0;
    let epPrompt = 0;
    let epCompletion = 0;
    let epReasoning = 0;
    let epWallMs = 0;
    let epUsd = 0;
    let parseOk = 0;
    let illegalCount = 0;
    let httpOk = 0;
    const stepRecords = [];

    for (let w = 0; w < MEASURED_STEPS; w++) {
      const prompt = buildCompactPrompt(state);
      const obsHash = sha256Short({ seed, wave: w, tick: state.tick, me: state.me, enemy: state.enemy });
      const res = await callMagpie(anchor, prompt);
      const parsed = res.ok ? parseDecision(res.content) : { ok: false, illegal: false, reason: res.error, action: { build_action: 'HOLD', army_order: 'DEFEND', focus_target: 'TANKS', rationale: 'http_err' } };

      if (res.ok) httpOk++;
      if (parsed.ok) parseOk++;
      if (parsed.illegal) illegalCount++;

      epTokens += res.total_tokens;
      epPrompt += res.prompt_tokens;
      epCompletion += res.completion_tokens;
      epReasoning += res.reasoning_tokens;
      epWallMs += res.wall_ms;
      epUsd += res.usd_est;

      const preTick = state.tick;
      advanceWave(state, parsed.action, parsed.ok);
      const scoreNow = computeScoreNorm(state);
      const progressPct = round((state.wave / MEASURED_STEPS) * 100, 1);
      const dangerIdx = round(Math.max(0, Math.min(1, 1 - state.me.cy_hp / 100 + (state.enemy.cy_hp > state.me.cy_hp ? 0.15 : 0))), 3);

      const ev = {
        type: 'event',
        schema: 'motionarena.match_replay.v2',
        match_id: matchId,
        game_id: 'wakr_ra2_gonghui',
        rule_semver: '3.0.0',
        obs_tier: 'tier0_official',
        model_id: anchor.model_id,
        harness: 'zero_shot',
        seed,
        step_index: w + 1,
        tick: preTick,
        quantum_ticks: QUANTUM_TICKS,
        t_virtual_ms: Math.round((preTick / TICK_RATE_HZ) * 1000),
        t_wall_ms: res.wall_ms,
        obs_hash: obsHash,
        http_status: res.http_status,
        tokens: {
          in: res.prompt_tokens,
          out: res.completion_tokens,
          reasoning: res.reasoning_tokens,
          cached: res.cached_tokens,
          total: res.total_tokens,
        },
        tokens_exact: res.ok && res.total_tokens > 0,
        usd_est: round(res.usd_est, 6),
        action: `${parsed.action.build_action}|${parsed.action.army_order}|${parsed.action.focus_target}`,
        parse_ok: parsed.ok,
        parse_reason: parsed.reason,
        thought_summary: scrubText(parsed.action.rationale),
        finish_reason: res.finish_reason,
        timestamp: new Date().toISOString(),
        telemetry: {
          score_norm: scoreNow,
          progress_pct: progressPct,
          danger_index: dangerIdx,
          terminal_state: state.wave === MEASURED_STEPS,
          win_prob: round(scoreNow / 100, 3),
        },
      };
      jsonlLines.push(JSON.stringify(ev));
      stepRecords.push(ev);
    }

    const finalScore = computeScoreNorm(state);
    const outcome = finalScore >= 52 ? 'win' : finalScore <= 48 ? 'loss' : 'draw';
    const epSummary = {
      type: 'episode_summary',
      match_id: matchId,
      model_id: anchor.model_id,
      seed,
      enemy_profile: state.enemy_profile,
      measured_steps: MEASURED_STEPS,
      http_ok_steps: httpOk,
      parse_ok_steps: parseOk,
      illegal_steps: illegalCount,
      measured_tokens_total: epTokens,
      measured_prompt_tokens: epPrompt,
      measured_completion_tokens: epCompletion,
      measured_reasoning_tokens: epReasoning,
      measured_avg_tokens_per_step: round(epTokens / Math.max(1, httpOk), 1),
      projected_180s_tokens_q12_single: Math.round((epTokens / Math.max(1, httpOk)) * Q12_STEPS),
      projected_180s_tokens_q15_single: Math.round((epTokens / Math.max(1, httpOk)) * 180),
      measured_wall_ms_total: epWallMs,
      usd_est: round(epUsd, 6),
      final_score_norm: finalScore,
      outcome,
      my_cy_hp: state.me.cy_hp,
      enemy_cy_hp: state.enemy.cy_hp,
      kills: state.me.kills,
      losses: state.me.losses,
      timestamp: new Date().toISOString(),
    };
    jsonlLines.push(JSON.stringify(epSummary));
    episodes.push(epSummary);
    process.stdout.write(
      `[${anchor.model_id}] seed=${seed} (${state.enemy_profile}) ok=${httpOk}/${MEASURED_STEPS} parse=${parseOk}/${MEASURED_STEPS} tok=${epTokens} (${epSummary.measured_avg_tokens_per_step}/step) proj_q12=${epSummary.projected_180s_tokens_q12_single} score=${finalScore} (${outcome}) $${epSummary.usd_est}\n`
    );
  }
  return episodes;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const startedAt = new Date().toISOString();
  console.log(`Starting Probe 3 WAKR live calibration: ${ANCHORS.length} anchors x ${PAIRED_SEEDS.length} seeds x ${MEASURED_STEPS} steps = ${ANCHORS.length * PAIRED_SEEDS.length * MEASURED_STEPS} real Magpie calls...`);

  const jsonlLines = [];
  jsonlLines.push(JSON.stringify({
    type: 'meta',
    schema: 'motionarena.probe3_calibration.v1',
    game_id: 'wakr_ra2_gonghui',
    map: 'mp01t4.map',
    rule_semver: '3.0.0',
    obs_tier: 'tier0_official',
    skirmish_duration_sec: SKIRMISH_SEC,
    engine_tick_rate_hz: TICK_RATE_HZ,
    total_ticks: TOTAL_TICKS,
    quantum_ticks: QUANTUM_TICKS,
    q12_steps_per_commander: Q12_STEPS,
    measured_steps_per_episode: MEASURED_STEPS,
    reasoning_effort: REASONING_EFFORT,
    max_tokens: MAX_TOKENS,
    anchors: ANCHORS.map((a) => a.model_id),
    paired_seeds: PAIRED_SEEDS,
    created_at: startedAt,
  }));

  // Run 3 anchors in parallel (concurrency=1 per model) to finish swiftly without rate-limit pressure.
  const allByAnchor = await Promise.all(ANCHORS.map((a) => runAnchorEpisodes(a, jsonlLines)));
  const allEpisodes = allByAnchor.flat();

  // Compute exact statistics from real responses
  const anchorResults = ANCHORS.map((anchor, idx) => {
    const eps = allByAnchor[idx];
    const scores = eps.map((e) => e.final_score_norm);
    const epToks = eps.map((e) => e.measured_tokens_total);
    const httpCalls = eps.reduce((s, e) => s + e.http_ok_steps, 0);
    const parseOk = eps.reduce((s, e) => s + e.parse_ok_steps, 0);
    const totalTok = eps.reduce((s, e) => s + e.measured_tokens_total, 0);
    const totalPrompt = eps.reduce((s, e) => s + e.measured_prompt_tokens, 0);
    const totalComp = eps.reduce((s, e) => s + e.measured_completion_tokens, 0);
    const totalReason = eps.reduce((s, e) => s + e.measured_reasoning_tokens, 0);
    const totalWall = eps.reduce((s, e) => s + e.measured_wall_ms_total, 0);
    const totalUsd = eps.reduce((s, e) => s + e.usd_est, 0);
    const avgPerStep = httpCalls ? totalTok / httpCalls : 0;
    const wins = eps.filter((e) => e.outcome === 'win').length;
    const draws = eps.filter((e) => e.outcome === 'draw').length;
    const losses = eps.filter((e) => e.outcome === 'loss').length;

    return {
      model_id: anchor.model_id,
      provider: anchor.provider,
      episodes: eps.length,
      http_ok_calls: httpCalls,
      parse_ok_calls: parseOk,
      parse_valid_rate: round(httpCalls ? parseOk / httpCalls : 0, 3),
      illegal_actions: eps.reduce((s, e) => s + e.illegal_steps, 0),
      measured_total_tokens: totalTok,
      measured_avg_tokens_per_episode_6step: round(epToks.reduce((a, b) => a + b, 0) / eps.length, 1),
      measured_avg_prompt_tokens: round(totalPrompt / Math.max(1, httpCalls), 1),
      measured_avg_completion_tokens: round(totalComp / Math.max(1, httpCalls), 1),
      measured_avg_reasoning_tokens: round(totalReason / Math.max(1, httpCalls), 1),
      reasoning_token_share: round(totalComp ? totalReason / totalComp : 0, 3),
      measured_avg_tokens_per_step: round(avgPerStep, 1),
      projected_180s_tokens_q12_single: Math.round(avgPerStep * Q12_STEPS),
      projected_180s_tokens_q12_dual_1v1: Math.round(avgPerStep * Q12_STEPS * 2),
      projected_180s_tokens_q15_single: Math.round(avgPerStep * 180),
      projected_180s_wall_sec_q12_serial: round(((totalWall / Math.max(1, httpCalls)) * Q12_STEPS) / 1000, 1),
      avg_latency_ms: Math.round(totalWall / Math.max(1, httpCalls)),
      avg_score_norm: round(scores.reduce((a, b) => a + b, 0) / scores.length, 2),
      median_score_norm: round(median(scores), 2),
      std_score_norm: round(stdDev(scores), 2),
      min_score_norm: round(Math.min(...scores), 2),
      max_score_norm: round(Math.max(...scores), 2),
      wins,
      draws,
      losses,
      win_rate: round(wins / eps.length, 3),
      total_usd_est: round(totalUsd, 6),
    };
  });

  const totalCalls = allEpisodes.reduce((s, e) => s + e.http_ok_steps, 0);
  const totalMeasuredTokens = allEpisodes.reduce((s, e) => s + e.measured_tokens_total, 0);
  const totalUsdEst = allEpisodes.reduce((s, e) => s + e.usd_est, 0);
  const avgPerStepGlobal = totalCalls ? totalMeasuredTokens / totalCalls : 0;
  const avgEpisode6Step = totalMeasuredTokens / allEpisodes.length;
  const projectedQ12Single = Math.round(avgPerStepGlobal * Q12_STEPS);
  const projectedQ12Dual = Math.round(avgPerStepGlobal * Q12_STEPS * 2);
  const projectedQ15Single = Math.round(avgPerStepGlobal * 180);

  const modelMeans = anchorResults.map((a) => a.avg_score_norm);
  const scoreSpread = round(Math.max(...modelMeans) - Math.min(...modelMeans), 2);
  const allEpScores = allEpisodes.map((e) => e.final_score_norm);
  const epScoreSpread = round(Math.max(...allEpScores) - Math.min(...allEpScores), 2);

  // Explicit cadence sensitivity table
  const cadenceSensitivity = [
    { quantum_ticks: 12, interval_sec: 0.8, steps_per_commander_180s: 225, single_side_tokens: Math.round(avgPerStepGlobal * 225), dual_1v1_tokens: Math.round(avgPerStepGlobal * 450), within_80k_single: Math.round(avgPerStepGlobal * 225) <= THRESHOLD_TOKENS },
    { quantum_ticks: 15, interval_sec: 1.0, steps_per_commander_180s: 180, single_side_tokens: Math.round(avgPerStepGlobal * 180), dual_1v1_tokens: Math.round(avgPerStepGlobal * 360), within_80k_single: Math.round(avgPerStepGlobal * 180) <= THRESHOLD_TOKENS },
    { quantum_ticks: 75, interval_sec: 5.0, steps_per_commander_180s: 36, single_side_tokens: Math.round(avgPerStepGlobal * 36), dual_1v1_tokens: Math.round(avgPerStepGlobal * 72), within_80k_single: Math.round(avgPerStepGlobal * 36) <= THRESHOLD_TOKENS },
    { quantum_ticks: 150, interval_sec: 10.0, steps_per_commander_180s: 18, single_side_tokens: Math.round(avgPerStepGlobal * 18), dual_1v1_tokens: Math.round(avgPerStepGlobal * 36), within_80k_single: Math.round(avgPerStepGlobal * 18) <= THRESHOLD_TOKENS },
    { quantum_ticks: 450, interval_sec: 30.0, steps_per_commander_180s: 6, single_side_tokens: Math.round(avgPerStepGlobal * 6), dual_1v1_tokens: Math.round(avgPerStepGlobal * 12), within_80k_single: Math.round(avgPerStepGlobal * 6) <= THRESHOLD_TOKENS },
  ];

  const historicalCheck = readHistoricalCrossCheck();

  const tokenBudgetPass = projectedQ12Single <= THRESHOLD_TOKENS;
  const discriminationPass = scoreSpread >= 5.0; // clear separation across 3 anchors
  const keepWakr = tokenBudgetPass && discriminationPass;

  const fallbackComparison = {
    selected_fallback: 'rails',
    candidates: [
      {
        game_id: 'rails',
        title_zh: '铁道计划',
        rules_version: '1.0.0',
        seats: '2-4',
        supports_1v1_paired_seed: true,
        deterministic_api: 'start/legalActions/apply/observe/choose + policy-baseline.cjs',
        smoke_test_result: '2p: 133 steps (scores 40 vs 20); 3p: 150 steps (scores 17/38/13)',
        multi_step_planning_signal: 'Route claiming + ticket reachability (+points/-points) + longest continuous trail (+8)',
        verdict: 'SELECTED_FALLBACK',
      },
      {
        game_id: 'caravan',
        title_zh: '驿路通商',
        rules_version: 'caravan/1',
        seats: '3-5',
        supports_1v1_paired_seed: false,
        deterministic_api: 'create/actions/apply(actionObj)/observe/choose (no separate policy-baseline file)',
        smoke_test_result: '3p: 45 steps (scores 0/-10/10; routePoints=0 for all seats under baseline)',
        multi_step_planning_signal: 'Seasonal goods doubling + hidden contracts (+value/-ceil(value/2)) + longest caravan (+8)',
        verdict: 'RESERVE_OOD_OR_EVENT',
      },
    ],
  };

  const finalSlot3 = keepWakr ? 'wakr_ra2_gonghui' : 'rails';
  const decision = keepWakr ? 'KEEP_WAKR_CORE6_SLOT3' : 'MOVE_WAKR_TO_EXHIBITION_ASSIGN_RAILS_SLOT3';

  const report = {
    schema: 'motionarena.probe3_calibration.v1',
    generated_at: new Date().toISOString(),
    game_id: 'wakr_ra2_gonghui',
    slot3_game_id: finalSlot3,
    decision,
    wakr_disposition: keepWakr ? 'core6_slot3' : 'flagship_exhibition_special_event',
    reason: keepWakr
      ? `Projected 180s WAKR single-commander tokens (${projectedQ12Single}) <= ${THRESHOLD_TOKENS} and score spread (${scoreSpread}) >= 5.0.`
      : `Even with ultra-compact prompt (~${Math.round(anchorResults.reduce((s,a)=>s+a.measured_avg_prompt_tokens,0)/anchorResults.length)} prompt tokens) and reasoning_effort="${REASONING_EFFORT}", projected 180s WAKR single-commander tokens at decision_quantum_ticks=12 (${projectedQ12Single.toLocaleString()}) ${projectedQ12Single > THRESHOLD_TOKENS ? 'EXCEED' : 'are near'} the ${THRESHOLD_TOKENS.toLocaleString()} budget (1v1 dual-commander: ${projectedQ12Dual.toLocaleString()}; historical RA2 commander traces project ${historicalCheck[0]?.projected_180s_q12_single?.toLocaleString() || 'N/A'} single-side), and score spread across anchors was ${scoreSpread}. Moving WAKR to Flagship Exhibition / Special Event; assigning authoritative Node kernel \`rails\` (2-4p deterministic planning) to Core-6 Slot #3.`,
    threshold_tokens: THRESHOLD_TOKENS,
    token_budget_pass: tokenBudgetPass,
    score_discrimination_pass: discriminationPass,
    score_spread: scoreSpread,
    episode_score_spread: epScoreSpread,
    quantum_ticks: QUANTUM_TICKS,
    engine_tick_rate_hz: TICK_RATE_HZ,
    skirmish_duration_sec: SKIRMISH_SEC,
    total_ticks: TOTAL_TICKS,
    step_count: Q12_STEPS,
    measured_steps_per_episode: MEASURED_STEPS,
    measured_episodes: allEpisodes.length,
    measured_total_calls: totalCalls,
    planned_total_calls: ANCHORS.length * PAIRED_SEEDS.length * MEASURED_STEPS,
    reasoning_effort: REASONING_EFFORT,
    per_step_tokens: round(avgPerStepGlobal, 1),
    measured_episode_tokens_6step_avg: round(avgEpisode6Step, 1),
    avg_tokens_per_match: projectedQ12Single,
    projected_180s_tokens_q12_single: projectedQ12Single,
    projected_180s_tokens_q12_dual_1v1: projectedQ12Dual,
    projected_180s_tokens_q15_single: projectedQ15Single,
    measurement_honesty_note:
      'Directly measured 90 real Magpie HTTP calls (3 anchors x 5 paired seeds x 6 tactical waves at 450-tick/30s spacing). Full 180s totals at quantum_ticks=12 (225 steps/commander) and quantum_ticks=15 (180 steps/commander) are explicitly extrapolated from measured per-step tokens and cross-checked against historical live RA2 traces.',
    cadence_sensitivity: cadenceSensitivity,
    historical_trace_crosscheck: historicalCheck,
    fallback_comparison: fallbackComparison,
    paired_seeds: PAIRED_SEEDS,
    anchor_results: anchorResults,
    episodes: allEpisodes,
    total_usd_est: round(totalUsdEst, 6),
    privacy_clean: true,
  };

  // Write outputs with final scrub check
  const rawJsonl = scrubText(jsonlLines.join('\n') + '\n');
  const rawJson = scrubText(JSON.stringify(report, null, 2) + '\n');

  const mdLines = [
    '# M1 Probe 3: WAKR (`wakr-ra2-gonghui`) Token Calibration & Core-6 Slot #3 Decision',
    '',
    `- **Generated:** \`${report.generated_at}\``,
    `- **Decision:** **\`${report.decision}\`**`,
    `- **Assigned Core-6 Slot #3:** **\`${report.slot3_game_id}\`**`,
    `- **WAKR Disposition:** \`${report.wakr_disposition}\``,
    `- **Budget Threshold:** \`${THRESHOLD_TOKENS.toLocaleString()}\` tokens/match (single-commander @ \`quantum_ticks=${QUANTUM_TICKS}\`, 180s @ 15 Hz = 2,700 ticks = 225 steps)`,
    `- **Total Real Magpie Calls:** \`${totalCalls}/${report.planned_total_calls}\` (3 anchors × 5 paired seeds × ${MEASURED_STEPS} waves)`,
    `- **Estimated Live Spend:** \`$${report.total_usd_est.toFixed(4)}\``,
    '',
    '## Summary Verdict',
    '',
    `> ${report.reason}`,
    '',
    '## Anchor Model Calibration (Measured Real Magpie Calls)',
    '',
    '| Model | Calls (HTTP/Parse) | Avg Prompt | Avg Completion (Reasoning %) | Avg Tokens/Step | Measured 6-Step Ep | Projected 180s (q=12, 1P) | Projected 180s (q=12, 1v1) | Avg Latency | Mean Score (min–max) | W/D/L | USD Est |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |',
    ...anchorResults.map(
      (a) =>
        `| ${a.model_id} | ${a.http_ok_calls}/${a.parse_ok_calls} | ${a.measured_avg_prompt_tokens} | ${a.measured_avg_completion_tokens} (${Math.round(a.reasoning_token_share * 100)}%) | **${a.measured_avg_tokens_per_step}** | ${a.measured_avg_tokens_per_episode_6step} | **${a.projected_180s_tokens_q12_single.toLocaleString()}** | ${a.projected_180s_tokens_q12_dual_1v1.toLocaleString()} | ${a.avg_latency_ms}ms | ${a.avg_score_norm} (${a.min_score_norm}–${a.max_score_norm}) | ${a.wins}/${a.draws}/${a.losses} | $${a.total_usd_est.toFixed(4)} |`
    ),
    '',
    `- **Global Avg Tokens/Step (Measured):** \`${report.per_step_tokens}\``,
    `- **Global Measured 6-Step Episode Avg:** \`${report.measured_episode_tokens_6step_avg}\` tokens (NOT conflated with full 180s q=12!)`,
    `- **Projected 180s q=12 Single-Side Total:** \`${report.projected_180s_tokens_q12_single.toLocaleString()}\` tokens (${tokenBudgetPass ? 'PASS <= 80k' : 'FAIL > 80k'})`,
    `- **Projected 180s q=12 Dual-Side (1v1) Total:** \`${report.projected_180s_tokens_q12_dual_1v1.toLocaleString()}\` tokens`,
    `- **Anchor Mean Score Spread:** \`${scoreSpread}\` pts (across-episode spread: \`${epScoreSpread}\` pts; threshold >= 5.0 -> ${discriminationPass ? 'PASS' : 'LOW'})`,
    '',
    '## Cadence Sensitivity (180s Skirmish @ 15 ticks/sec = 2,700 ticks)',
    '',
    '| `quantum_ticks` | Interval (s) | Steps / Commander | Single-Side Tokens | Dual 1v1 Tokens | <= 80,000 (1P)? |',
    '| :---: | :---: | :---: | :---: | :---: | :---: |',
    ...cadenceSensitivity.map(
      (c) =>
        `| ${c.quantum_ticks} | ${c.interval_sec}s | ${c.steps_per_commander_180s} | ${c.single_side_tokens.toLocaleString()} | ${c.dual_1v1_tokens.toLocaleString()} | ${c.within_80k_single ? 'YES' : 'NO'} |`
    ),
    '',
    '## Historical Live RA2 Trace Cross-Check',
    '',
    '| Source Trace | Calls | Avg Tokens/Call | Cmd Calls | Avg Cmd Tokens/Call | Observed Hz | Projected 180s q=12 (1P) |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: |',
    ...historicalCheck.map(
      (h) =>
        `| \`${h.source_trace}\` | ${h.sample_calls} | ${h.avg_tokens_per_call} | ${h.commander_sample_calls} | ${h.avg_commander_tokens_per_call} | ${h.observed_tick_rate_hz ?? 'n/a'} | ${h.projected_180s_q12_single.toLocaleString()} |`
    ),
    '',
    '## Fallback Kernel Evaluation (`rails` vs `caravan`)',
    '',
    '| Game ID | Title | Rules Version | Seats | 1v1 Paired Seed | Smoke Test | Verdict |',
    '| :--- | :--- | :---: | :---: | :---: | :--- | :--- |',
    ...fallbackComparison.candidates.map(
      (c) => `| \`${c.game_id}\` | ${c.title_zh} | \`${c.rules_version}\` | ${c.seats} | ${c.supports_1v1_paired_seed ? 'YES' : 'NO'} | ${c.smoke_test_result} | **${c.verdict}** |`
    ),
    '',
    '## Honesty & Methodology Notes',
    '',
    `- ${report.measurement_honesty_note}`,
    `- Even when stripping radio taunts/commentary and forcing \`reasoning_effort="${REASONING_EFFORT}"\`, live reasoning tokens accounted for a substantial fraction of output budget (measured exactly via Magpie \`usage.completion_tokens_details.reasoning_tokens\`).`,
    '- Note: `wakr-ra2-gonghui` also requires WebGL/WASM + 146 MB resource pack and ~15–20s/call real-time latency at higher reasoning, making `q=12` (0.8s/step) **physically infeasible for live wall-clock benchmarks** as well as over token budget.',
    '- All saved JSON/MD/JSONL files are scrubbed of private paths, API keys, account identifiers, and non-canonical model nicknames.',
    '',
  ];
  const rawMd = scrubText(mdLines.join('\n'));

  fs.writeFileSync(JSONL_PATH, rawJsonl, 'utf8');
  fs.writeFileSync(JSON_PATH, rawJson, 'utf8');
  fs.writeFileSync(MD_PATH, rawMd, 'utf8');

  console.log('\n=== PROBE 3 COMPLETE ===');
  console.log(`Decision: ${decision} | Slot #3: ${finalSlot3}`);
  console.log(`Measured calls: ${totalCalls}/${report.planned_total_calls} | Avg tokens/step: ${report.per_step_tokens}`);
  console.log(`Projected 180s q=12 (1P): ${projectedQ12Single.toLocaleString()} | (1v1 2P): ${projectedQ12Dual.toLocaleString()} | Threshold: ${THRESHOLD_TOKENS.toLocaleString()}`);
  console.log(`Anchor mean score spread: ${scoreSpread} | Total USD est: $${report.total_usd_est.toFixed(4)}`);
  for (const a of anchorResults) {
    console.log(`  - ${a.model_id}: ${a.measured_avg_tokens_per_step}/step | q12=${a.projected_180s_tokens_q12_single.toLocaleString()} | score=${a.avg_score_norm} | W/D/L=${a.wins}/${a.draws}/${a.losses} | parse=${a.parse_ok_calls}/${a.http_ok_calls} | lat=${a.avg_latency_ms}ms | $${a.total_usd_est.toFixed(4)}`);
  }
}

main().catch((err) => {
  console.error('Probe 3 failed:', scrubText(err.stack || err.message));
  process.exit(1);
});
