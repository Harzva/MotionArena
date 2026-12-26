#!/usr/bin/env node
/**
 * Independent Read-Only QA & Contract Verification Suite for MotionArena S1 (s1-contracts-h5)
 * Owner: s1-qa
 * Run: node --test ./upgrade-v3/s1-contracts-h5/test_s1_contracts.mjs
 * Set REQUIRE_HANDOFF=1 to strictly enforce HANDOFF.json and DELIVERY.md existence.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const MA_ROOT = '.';
const S1_DIR = path.join(MA_ROOT, 'upgrade-v3', 's1-contracts-h5');
const SCHEMAS_DIR = path.join(S1_DIR, 'schemas');
const VAULT_ROOT = './local-vault';
const BRIDGE_DIR = path.join(VAULT_ROOT, 'bridge');
const GAMES_DIR = path.join(VAULT_ROOT, 'games');
const CATALOG_DIR = path.join(VAULT_ROOT, 'catalog');
const THUMBS_DIR = path.join(CATALOG_DIR, 'thumbs');
const QUARANTINE_DIR = path.join(VAULT_ROOT, 'quarantine');
const TOOLS_DIR = path.join(VAULT_ROOT, 'tools');
const NAS_ROOT = '<LOCAL_READONLY_VAULT>';
const PLAYWRIGHT_PATH = '<LOCAL_BIN>';

const FLAGSHIP_11_IDS = [
  'wakr-ra2-gonghui',
  'p80-04-pvz',
  'p80-52-tank',
  'p80-02-bunengsi',
  'p80-65-xiangqi',
  'p80-59-shenjingmao',
  'p80-58-3dboxing',
  'p80-63-squishybird',
  'p431-cutfruit',
  'p431-cjmla',
  'waky-musket-brawl',
];

// Captured read-only at start of QA session (2026-12-26T07:24Z)
const NAS_BASELINE_MTIMES = {
  [NAS_ROOT]: 1798247839,
  [path.join(NAS_ROOT, '666套h5小程序源码')]: 1798248048,
  [path.join(NAS_ROOT, 'WAKR')]: 1798248042,
  [path.join(NAS_ROOT, 'WAKY')]: 1798247929,
  [path.join(NAS_ROOT, 'XAIU')]: 1798247951,
};

const OFF_LIMITS_SHA256 = {
  [path.join(TOOLS_DIR, 'h5_proxy_server.mjs')]: 'e30b40c04fe778dbdc11c81d65ebe101c547b41a7a03638604cd10184a5ee68f',
  [path.join(MA_ROOT, 'h5-games/motionarena-c2-agent-bridge.js')]: 'ef9403afe9433e84b876850ec9effcccde21fea49498caa4e077271325272a79',
  [path.join(MA_ROOT, 'index.html')]: '1d3c4471c47e86c215f1b30dbf8ff75a332332104d485ea4606293da7a657666',
  [path.join(MA_ROOT, 'pve-platform/server.mjs')]: '6407831e8d075f7c778e7e21965cf047705fee9f3e16b65a9907f293ad88e6c3',
  [path.join(MA_ROOT, 'pve-platform/index.html')]: '8b3988d4850a47aeccf88667330f13df468829c3970ec7fcdc509b9827cf9bca',
  [path.join(MA_ROOT, 'benchmark/benchmark_suite.v1.json')]: 'dbeef442ffba5ea7e3d2ba29967e17837167fc9170f0e3ffd9d9b45fe1e336ca',
  [path.join(MA_ROOT, 'benchmark/leaderboard.json')]: '4f3f8045b50d7d1663dfb0521588e77a4b23cb7ea772c003c63762d2f6aa9534',
  [path.join(MA_ROOT, 'js/ssot-bundle.js')]: '1d85905e0e933b8e77b9c672f57c24f4a7f1475e7ce2796918fb79656adcc8cc',
  [path.join(MA_ROOT, 'js/nas-vault-games.js')]: '1449c3a480206e90356e688d49556b8c64ae3d35e4006bbd5cb11b24a4fab5e0',
  [path.join(MA_ROOT, 'js/home-onboard-boards.js')]: '1b323a2ef11efba06e320a71dcdb82ce9323102159c53d4063c2928da7a36edd',
  [path.join(MA_ROOT, 'js/pve-human-vs-llm.js')]: '77541db80844a2af542210a8b14126cc223fe8ef2396fa737e8d86d049bec502',
};

function readJson(filePath) {
  assert.ok(fs.existsSync(filePath), `Missing file: ${filePath}`);
  const raw = fs.readFileSync(filePath, 'utf8');
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON in ${filePath}: ${err.message}`);
  }
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function nodeSyntaxCheck(filePath) {
  assert.ok(fs.existsSync(filePath), `Missing JS file: ${filePath}`);
  execFileSync(process.execPath, ['--check', filePath], { stdio: 'pipe' });
}

function resolveRef(rootSchema, ref) {
  if (!ref.startsWith('#/')) return null;
  const parts = ref.slice(2).split('/').map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
  let cur = rootSchema;
  for (const part of parts) {
    if (cur && Object.prototype.hasOwnProperty.call(cur, part)) cur = cur[part];
    else return null;
  }
  return cur;
}

function jsonType(val) {
  if (val === null) return 'null';
  if (Array.isArray(val)) return 'array';
  return typeof val;
}

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Lightweight Draft-2020-12 JSON Schema validator (zero external deps).
 */
function validateSchema(value, schema, rootSchema = schema, loc = '$') {
  const errors = [];
  if (schema === true || schema === undefined) return errors;
  if (schema === false) return [`${loc}: disallowed by false schema`];

  if (schema.$ref) {
    const target = resolveRef(rootSchema, schema.$ref);
    if (!target) errors.push(`${loc}: unresolved $ref ${schema.$ref}`);
    else errors.push(...validateSchema(value, target, rootSchema, loc));
  }

  if (Object.prototype.hasOwnProperty.call(schema, 'const')) {
    if (!deepEqual(value, schema.const)) {
      errors.push(`${loc}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
    }
  }

  if (Array.isArray(schema.enum)) {
    if (!schema.enum.some((e) => deepEqual(value, e))) {
      errors.push(`${loc}: value ${JSON.stringify(value)} not in enum ${JSON.stringify(schema.enum)}`);
    }
  }

  if (schema.type) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    const t = jsonType(value);
    const matches = allowed.some((a) => {
      if (a === 'integer') return typeof value === 'number' && Number.isInteger(value);
      if (a === 'number') return typeof value === 'number' && Number.isFinite(value);
      return t === a;
    });
    if (!matches) {
      errors.push(`${loc}: expected type ${allowed.join('|')}, got ${t} (${JSON.stringify(value)})`);
      return errors;
    }
  }

  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      errors.push(`${loc}: string length ${value.length} < minLength ${schema.minLength}`);
    }
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
      errors.push(`${loc}: string length ${value.length} > maxLength ${schema.maxLength}`);
    }
    if (typeof schema.pattern === 'string') {
      const re = new RegExp(schema.pattern);
      if (!re.test(value)) errors.push(`${loc}: "${value}" does not match pattern /${schema.pattern}/`);
    }
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      errors.push(`${loc}: ${value} < minimum ${schema.minimum}`);
    }
    if (typeof schema.exclusiveMinimum === 'number' && value <= schema.exclusiveMinimum) {
      errors.push(`${loc}: ${value} <= exclusiveMinimum ${schema.exclusiveMinimum}`);
    }
    if (typeof schema.maximum === 'number' && value > schema.maximum) {
      errors.push(`${loc}: ${value} > maximum ${schema.maximum}`);
    }
    if (typeof schema.exclusiveMaximum === 'number' && value >= schema.exclusiveMaximum) {
      errors.push(`${loc}: ${value} >= exclusiveMaximum ${schema.exclusiveMaximum}`);
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      errors.push(`${loc}: array length ${value.length} < minItems ${schema.minItems}`);
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      errors.push(`${loc}: array length ${value.length} > maxItems ${schema.maxItems}`);
    }
    if (schema.items && typeof schema.items === 'object') {
      for (let i = 0; i < value.length; i++) {
        errors.push(...validateSchema(value[i], schema.items, rootSchema, `${loc}[${i}]`));
      }
    }
  }

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(value, reqKey) || value[reqKey] === undefined) {
          errors.push(`${loc}: missing required property "${reqKey}"`);
        }
      }
    }
    if (schema.properties && typeof schema.properties === 'object') {
      for (const [k, propSchema] of Object.entries(schema.properties)) {
        if (Object.prototype.hasOwnProperty.call(value, k)) {
          errors.push(...validateSchema(value[k], propSchema, rootSchema, `${loc}.${k}`));
        }
      }
    }
    if (schema.additionalProperties === false && schema.properties) {
      for (const k of Object.keys(value)) {
        if (!Object.prototype.hasOwnProperty.call(schema.properties, k)) {
          errors.push(`${loc}: unexpected additional property "${k}"`);
        }
      }
    } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object' && schema.properties) {
      for (const k of Object.keys(value)) {
        if (!Object.prototype.hasOwnProperty.call(schema.properties, k)) {
          errors.push(...validateSchema(value[k], schema.additionalProperties, rootSchema, `${loc}.${k}`));
        }
      }
    }
  }

  if (Array.isArray(schema.allOf)) {
    for (let i = 0; i < schema.allOf.length; i++) {
      errors.push(...validateSchema(value, schema.allOf[i], rootSchema, loc));
    }
  }

  if (Array.isArray(schema.anyOf)) {
    const ok = schema.anyOf.some((sub) => validateSchema(value, sub, rootSchema, loc).length === 0);
    if (!ok) errors.push(`${loc}: matched none of anyOf branches`);
  }

  if (Array.isArray(schema.oneOf)) {
    const hits = schema.oneOf.filter((sub) => validateSchema(value, sub, rootSchema, loc).length === 0).length;
    if (hits !== 1) errors.push(`${loc}: expected exactly 1 oneOf match, got ${hits}`);
  }

  if (schema.not) {
    if (validateSchema(value, schema.not, rootSchema, loc).length === 0) {
      errors.push(`${loc}: matched forbidden "not" schema`);
    }
  }

  if (schema.if) {
    const condOk = validateSchema(value, schema.if, rootSchema, loc).length === 0;
    if (condOk && schema.then) {
      errors.push(...validateSchema(value, schema.then, rootSchema, loc));
    } else if (!condOk && schema.else) {
      errors.push(...validateSchema(value, schema.else, rootSchema, loc));
    }
  }

  return errors;
}

function makeBrowserMock({ search = '?agent=1&seed=20261226', c2Runtime = null } = {}) {
  let fakeNowMs = 1000;
  let fakePerfMs = 0;
  let rafIdSeq = 1;
  let timerIdSeq = 1;
  const rafQueue = new Map();
  const timers = new Map();
  const intervals = new Map();
  const postedMessages = [];
  const storageMap = new Map();

  class FakeElement {
    constructor(tag) {
      this.tagName = String(tag || 'DIV').toUpperCase();
      this.style = {};
      this.children = [];
      this.attributes = {};
      this.dataset = {};
      this.width = 640;
      this.height = 480;
      this.innerText = '';
      this.textContent = '';
      this.className = '';
      this.id = '';
      this._listeners = {};
    }
    setAttribute(k, v) { this.attributes[k] = String(v); }
    getAttribute(k) { return this.attributes[k] ?? null; }
    appendChild(c) { this.children.push(c); return c; }
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; }
    addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }
    removeEventListener(type, fn) {
      if (this._listeners[type]) this._listeners[type] = this._listeners[type].filter((x) => x !== fn);
    }
    dispatchEvent(evt) {
      const fns = this._listeners[evt?.type] || [];
      for (const fn of fns) fn(evt);
      return true;
    }
    getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height, right: this.width, bottom: this.height }; }
    getContext() {
      return {
        getImageData: () => ({ data: new Uint8ClampedArray(16) }),
        drawImage: () => {},
        fillRect: () => {},
        clearRect: () => {},
      };
    }
    focus() {}
    click() {}
  }

  const canvas = new FakeElement('canvas');
  canvas.id = 'game-canvas';
  canvas.width = 800;
  canvas.height = 600;
  const docBody = new FakeElement('body');
  docBody.appendChild(canvas);
  const docHead = new FakeElement('head');

  const document = {
    readyState: 'complete',
    hidden: false,
    visibilityState: 'visible',
    head: docHead,
    body: docBody,
    documentElement: new FakeElement('html'),
    activeElement: canvas,
    cookie: '',
    createElement: (tag) => new FakeElement(tag),
    getElementById: (id) => (id === 'game-canvas' ? canvas : null),
    querySelector: (sel) => (sel === 'canvas' ? canvas : null),
    querySelectorAll: (sel) => (sel === 'canvas' ? [canvas] : []),
    getElementsByTagName: (tag) => (String(tag).toLowerCase() === 'canvas' ? [canvas] : []),
    addEventListener: () => {},
    removeEventListener: () => {},
    elementFromPoint: () => canvas,
    dispatchEvent: () => true,
  };

  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new Date(fakeNowMs).toString();
    if (args.length === 0) return new Date(fakeNowMs);
    return new Date(...args);
  }
  FakeDate.now = () => fakeNowMs;
  FakeDate.parse = Date.parse;
  FakeDate.UTC = Date.UTC;

  const localStorage = {
    getItem: (k) => (storageMap.has(String(k)) ? storageMap.get(String(k)) : null),
    setItem: (k, v) => { storageMap.set(String(k), String(v)); },
    removeItem: (k) => { storageMap.delete(String(k)); },
    clear: () => { storageMap.clear(); },
    key: (i) => Array.from(storageMap.keys())[i] ?? null,
    get length() { return storageMap.size; },
  };

  class FakeEvent {
    constructor(type, init = {}) {
      this.type = type;
      Object.assign(this, init);
    }
    preventDefault() {}
    stopPropagation() {}
  }

  class FakeImage {
    constructor() {
      this.complete = true;
      this.naturalWidth = 10;
      this.naturalHeight = 10;
      this._src = '';
    }
    set src(v) {
      this._src = v;
      if (typeof this.onload === 'function') this.onload();
    }
    get src() { return this._src; }
    addEventListener() {}
    removeEventListener() {}
  }

  class FakeAudio {
    constructor(src = '') { this.src = src; this.readyState = 4; }
    play() { return Promise.resolve(); }
    pause() {}
    load() {}
    addEventListener() {}
    removeEventListener() {}
  }

  class FakeXHR {
    constructor() { this.readyState = 0; this.status = 200; this.responseText = ''; }
    open() { this.readyState = 1; }
    setRequestHeader() {}
    send() { this.readyState = 4; if (typeof this.onload === 'function') this.onload(); }
    addEventListener() {}
    removeEventListener() {}
  }

  const localMath = Object.create(null);
  for (const k of Object.getOwnPropertyNames(Math)) {
    const desc = Object.getOwnPropertyDescriptor(Math, k);
    Object.defineProperty(localMath, k, desc);
  }

  const sandbox = {
    console: { log: () => {}, warn: () => {}, error: () => {}, info: () => {}, debug: () => {} },
    Object, Array, String, Number, Boolean, Symbol, RegExp, Error, TypeError, RangeError,
    Math: localMath, JSON, Map, Set, WeakMap, WeakSet, Promise, Uint8Array, Uint8ClampedArray, Int32Array, Float32Array, ArrayBuffer,
    Date: FakeDate,
    URL, URLSearchParams,
    document,
    location: {
      href: `http://127.0.0.1:8788/vault/test/index.html${search}`,
      origin: 'http://127.0.0.1:8788',
      protocol: 'http:',
      host: '127.0.0.1:8788',
      hostname: '127.0.0.1',
      port: '8788',
      pathname: '/vault/test/index.html',
      search,
      hash: '',
    },
    navigator: { userAgent: 'MotionArena-QA-VM', languages: ['zh-CN', 'en-US'], language: 'zh-CN', maxTouchPoints: 0 },
    history: { pushState: () => {}, replaceState: () => {}, back: () => {} },
    performance: {
      now: () => fakePerfMs,
      timeOrigin: 1000,
    },
    requestAnimationFrame: (cb) => {
      const id = rafIdSeq++;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (id) => { rafQueue.delete(id); },
    setTimeout: (cb, ms = 0) => {
      const id = timerIdSeq++;
      const t = setTimeout(() => {
        timers.delete(id);
        if (typeof cb === 'function') cb();
      }, Math.min(Math.max(0, Number(ms) || 0), 60000));
      if (t && typeof t.unref === 'function') t.unref();
      timers.set(id, { cb, at: fakePerfMs + ms, handle: t });
      return id;
    },
    clearTimeout: (id) => {
      const entry = timers.get(id);
      if (entry?.handle) clearTimeout(entry.handle);
      timers.delete(id);
    },
    setInterval: (cb, ms = 16) => {
      const id = timerIdSeq++;
      intervals.set(id, { cb, ms });
      return id;
    },
    clearInterval: (id) => { intervals.delete(id); },
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    localStorage,
    sessionStorage: localStorage,
    Image: FakeImage,
    Audio: FakeAudio,
    XMLHttpRequest: FakeXHR,
    fetch: () => Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}'), json: () => Promise.resolve({}), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }),
    crypto: {
      getRandomValues: (arr) => {
        for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(sandbox.Math.random() * 256);
        return arr;
      },
    },
    Event: FakeEvent,
    CustomEvent: FakeEvent,
    MouseEvent: FakeEvent,
    PointerEvent: FakeEvent,
    KeyboardEvent: FakeEvent,
    TouchEvent: FakeEvent,
    Touch: class Touch { constructor(opts) { Object.assign(this, opts); } },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
    alert: () => {},
    confirm: () => true,
    prompt: () => '',
    open: () => null,
    postMessage: (msg) => postedMessages.push(msg),
    getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    __advanceHostClock(ms) {
      fakeNowMs += ms;
      fakePerfMs += ms;
    },
    __postedMessages: postedMessages,
    __rafCount: () => rafQueue.size,
  };

  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.top = sandbox;
  sandbox.parent = { postMessage: (msg) => postedMessages.push(msg) };
  if (c2Runtime) {
    sandbox.cr_getC2Runtime = () => c2Runtime;
  }

  const ctx = vm.createContext(sandbox);
  return { sandbox, ctx, postedMessages };
}

function loadScriptInVm(ctx, filePath) {
  const code = fs.readFileSync(filePath, 'utf8');
  vm.runInContext(code, ctx, { filename: filePath, timeout: 5000 });
}

function resolveDiskEntry(entryUrl) {
  if (typeof entryUrl !== 'string' || !entryUrl.startsWith('/')) return null;
  const clean = entryUrl.split('?')[0].split('#')[0];
  if (clean.startsWith('/vault/')) {
    return path.join(GAMES_DIR, clean.slice('/vault/'.length));
  }
  if (clean.startsWith('/h5-games/')) {
    return path.join(MA_ROOT, clean.slice(1));
  }
  if (clean.startsWith('/quarantine/')) {
    return path.join(QUARANTINE_DIR, clean.slice('/quarantine/'.length));
  }
  return path.join(MA_ROOT, clean.slice(1));
}

function resolveDiskThumb(thumbUrl) {
  if (typeof thumbUrl !== 'string' || !thumbUrl.startsWith('/')) return null;
  const clean = thumbUrl.split('?')[0].split('#')[0];
  if (clean.startsWith('/vault-thumbs/')) {
    return path.join(THUMBS_DIR, clean.slice('/vault-thumbs/'.length));
  }
  if (clean.startsWith('/catalog/thumbs/')) {
    return path.join(THUMBS_DIR, clean.slice('/catalog/thumbs/'.length));
  }
  if (clean.startsWith('/h5-games/thumbs/')) {
    return path.join(MA_ROOT, clean.slice(1));
  }
  return path.join(VAULT_ROOT, clean.slice(1));
}

function getHttpStatus(url, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve({ statusCode: res.statusCode, contentType: res.headers['content-type'] || '' });
    });
    req.on('timeout', () => { req.destroy(new Error(`Timeout after ${timeoutMs}ms: ${url}`)); });
    req.on('error', reject);
  });
}

function isJpegFile(filePath) {
  if (!fs.existsSync(filePath)) return { ok: false, reason: 'missing' };
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size <= 1024) {
    return { ok: false, reason: `size=${stat.size} (must be > 1024 bytes)` };
  }
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(3);
  fs.readSync(fd, buf, 0, 3, 0);
  fs.closeSync(fd);
  const magicOk = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (!magicOk) return { ok: false, reason: `bad JPEG magic ${buf.toString('hex')}` };
  return { ok: true, size: stat.size };
}

function getCatalogEntries(cat) {
  if (Array.isArray(cat)) return cat;
  if (Array.isArray(cat?.games)) return cat.games;
  if (Array.isArray(cat?.entries)) return cat.entries;
  if (Array.isArray(cat?.items)) return cat.items;
  return null;
}

function getGameId(entry) {
  return entry?.game_id || entry?.id || null;
}

// =========================================================================
// 1. JSON SCHEMAS (Draft-2020-12)
// =========================================================================
test('1.1 game.manifest.v3.schema.json exists, is Draft-2020-12, and enforces NO OCR on tier_s', () => {
  const schemaPath = path.join(SCHEMAS_DIR, 'game.manifest.v3.schema.json');
  const schema = readJson(schemaPath);
  assert.match(String(schema.$schema || ''), /2020-12/, 'must declare Draft 2020-12 $schema');

  const validTierS = {
    schema: 'motionarena.game_manifest.v3',
    game_id: 'waky-musket-brawl',
    title_zh: '火枪大乱斗',
    title_en: 'Musket Brawl',
    tier: 'tier_s',
    rule_semver: '1.0.0',
    adapter_type: 'universal_h5',
    source: 'vault_nas',
    decision_quantum_ticks: 12,
    max_decision_steps: 180,
    score_mode: 'deterministic_js',
    replay_capture_mode: 'lockstep_frame_stream',
    pve_mode: 'same_seed_ghost_score_attack',
    entry_url: '/vault/waky-musket-brawl/index.html',
    thumb_url: '/vault-thumbs/waky-musket-brawl.jpg',
    gate_probes: { load_ok: true, clock_drift_ms: 0, prng_seeded: true, input_ok: true, telemetry_hook: true },
  };
  const validErrs = validateSchema(validTierS, schema);
  assert.deepEqual(validErrs, [], `Valid tier_s manifest failed schema: ${validErrs.join('; ')}`);

  // Negative test: OCR score_mode on tier_s MUST be rejected
  const ocrTierS = { ...validTierS, score_mode: 'ocr' };
  const ocrErrs = validateSchema(ocrTierS, schema);
  assert.ok(ocrErrs.length > 0, 'Schema MUST reject score_mode="ocr" for tier_s');

  // Negative test: wrong schema version MUST be rejected
  const badVer = { ...validTierS, schema: 'motionarena.game_manifest.v2' };
  assert.ok(validateSchema(badVer, schema).length > 0, 'Schema MUST reject non-v3 schema string');
});

test('1.2 match_replay.v2.schema.json exists, is Draft-2020-12, and validates meta + Telemetry Pulse event', () => {
  const schemaPath = path.join(SCHEMAS_DIR, 'match_replay.v2.schema.json');
  const schema = readJson(schemaPath);
  assert.match(String(schema.$schema || ''), /2020-12/, 'must declare Draft 2020-12 $schema');

  const metaRec = {
    type: 'meta',
    schema: 'motionarena.match_replay.v2',
    match_id: 'mch_qa_001',
    game_id: 'doudizhu',
    rule_semver: '1.0.0',
    obs_tier: 'tier0_official',
    seed: 20261226,
    seed_commitment: 'sha256:0000000000000000000000000000000000000000000000000000000000000000',
    quantum_ticks: 12,
    replay_capture_mode: 'deterministic_resim',
    actors: [{ seat_id: 'S0', kind: 'llm', model_id: 'Qwen4-Max', harness: 'react', verified_official: true }],
  };
  const eventRec = {
    type: 'event',
    tick: 12,
    t_virtual_ms: 200,
    t_wall_ms: 1420,
    seat_id: 'S0',
    obs_hash: 'sha256:1111111111111111111111111111111111111111111111111111111111111111',
    action: 'play_cards([3,3])',
    tokens: { in: 410, out: 85 },
    thought_summary: '先探路出对三保留炸弹控制权',
    telemetry: { score_norm: 0.62, progress_pct: 18.5, danger_index: 0.25, terminal_state: false, win_prob: 0.58 },
  };
  const metaErrs = validateSchema(metaRec, schema);
  const eventErrs = validateSchema(eventRec, schema);
  assert.deepEqual(metaErrs, [], `Valid meta record failed schema: ${metaErrs.join('; ')}`);
  assert.deepEqual(eventErrs, [], `Valid event record failed schema: ${eventErrs.join('; ')}`);

  // Negative test: event missing telemetry.danger_index
  const badEvent = { ...eventRec, telemetry: { score_norm: 0.5, progress_pct: 10, terminal_state: false } };
  assert.ok(validateSchema(badEvent, schema).length > 0, 'Schema MUST reject event missing telemetry.danger_index');
});

// =========================================================================
// 2. UNIVERSAL v2.1 BRIDGE + WX NOOP SHIM + WX COMPAT
// =========================================================================
test('2.1 bridge JS syntax checks pass for universal.v2.1 bridge, wx-jssdk-noop-shim, wx-compat', () => {
  nodeSyntaxCheck(path.join(BRIDGE_DIR, 'motionarena-h5-bridge.js'));
  nodeSyntaxCheck(path.join(BRIDGE_DIR, 'wx-jssdk-noop-shim.js'));
  nodeSyntaxCheck(path.join(BRIDGE_DIR, 'motionarena-wx-compat.js'));
});

test('2.2 wx-jssdk-noop-shim exports safe no-op globals and throws zero errors on invocation', () => {
  const { sandbox, ctx } = makeBrowserMock();
  loadScriptInVm(ctx, path.join(BRIDGE_DIR, 'wx-jssdk-noop-shim.js'));

  assert.ok(sandbox.wx && typeof sandbox.wx === 'object', 'wx global missing');
  assert.ok(sandbox.jWeixin && typeof sandbox.jWeixin === 'object', 'jWeixin global missing');
  assert.ok(sandbox.WeixinJSBridge && typeof sandbox.WeixinJSBridge.invoke === 'function', 'WeixinJSBridge.invoke missing');
  assert.ok(sandbox.mraid && typeof sandbox.mraid === 'object', 'mraid global missing');

  // Invoke common dead-SDK / WeChat APIs; none may throw
  sandbox.wx.config({ appId: 'noop' });
  let readyCalled = false;
  sandbox.wx.ready(() => { readyCalled = true; });
  assert.equal(typeof sandbox.wx.onMenuShareTimeline, 'function');
  sandbox.wx.onMenuShareTimeline({ title: 't' });
  sandbox.wx.onMenuShareAppMessage({ title: 't' });
  sandbox.wx.updateAppMessageShareData({ title: 't' });
  sandbox.wx.chooseImage({});
  sandbox.wx.getNetworkType({ success: () => {} });
  sandbox.WeixinJSBridge.invoke('getNetworkType', {}, () => {});
  sandbox.WeixinJSBridge.on('menu:share:appmessage', () => {});
  assert.ok(readyCalled || sandbox.wx.ready !== undefined, 'wx.ready should be callable without throwing');

  // Dead 2014 stats/ad globals
  assert.ok(Array.isArray(sandbox._hmt), '_hmt should be initialized array');
  sandbox._hmt.push(['_trackEvent', 'a', 'b']);
  assert.ok(Array.isArray(sandbox.adsbygoogle), 'adsbygoogle should be initialized array');
  assert.ok(Array.isArray(sandbox.dataLayer), 'dataLayer should be initialized array');

  // Verify motionarena-wx-compat.js cooperates cleanly after shim
  loadScriptInVm(ctx, path.join(BRIDGE_DIR, 'motionarena-wx-compat.js'));
  assert.ok(sandbox.wx && typeof sandbox.wx.config === 'function', 'wx-compat broke wx.config');
});

test('2.3 motionarena-h5-bridge.js universal.v2.1: version, PRNG determinism, barrier, quantum=12/180, TelemetryPulse, Closure-C2, 0ms drift', async () => {
  const shimFile = path.join(BRIDGE_DIR, 'wx-jssdk-noop-shim.js');
  const bridgeFile = path.join(BRIDGE_DIR, 'motionarena-h5-bridge.js');

  const envA = makeBrowserMock({ search: '?agent=1&seed=20261226' });
  const envB = makeBrowserMock({ search: '?agent=1&seed=20261226' });
  const envC = makeBrowserMock({ search: '?agent=1&seed=99999999' });

  for (const e of [envA, envB, envC]) {
    loadScriptInVm(e.ctx, shimFile);
    loadScriptInVm(e.ctx, bridgeFile);
  }

  const bA = envA.sandbox.__MA_BRIDGE_V21__ || envA.sandbox.__MA_BRIDGE_V2__ || envA.sandbox.__MA_BRIDGE__;
  assert.ok(bA, 'bridge global (__MA_BRIDGE_V21__ / __MA_BRIDGE_V2__ / __MA_BRIDGE__) missing');
  assert.ok(envA.sandbox.__MA_BRIDGE__, '__MA_BRIDGE__ alias missing');
  assert.ok(envA.sandbox.__MA_BRIDGE_V2__, '__MA_BRIDGE_V2__ alias missing');
  assert.ok(envA.sandbox.__MA_BRIDGE_V21__, '__MA_BRIDGE_V21__ alias missing');

  // Version tag
  const versionTag = bA.bridge_version || bA.version || bA.getState?.()?.bridge_version;
  assert.equal(versionTag, 'universal.v2.1', `Expected bridge_version "universal.v2.1", got ${versionTag}`);

  // Iso-APM quantum defaults
  const quantum = bA.decision_quantum_ticks ?? bA.defaults?.decision_quantum_ticks ?? bA.getConfig?.()?.decision_quantum_ticks ?? bA.getClock?.()?.decision_quantum_ticks;
  const maxSteps = bA.max_decision_steps ?? bA.defaults?.max_decision_steps ?? bA.getConfig?.()?.max_decision_steps ?? bA.getClock?.()?.max_decision_steps;
  assert.equal(quantum, 12, `Expected decision_quantum_ticks=12, got ${quantum}`);
  assert.equal(maxSteps, 180, `Expected max_decision_steps=180, got ${maxSteps}`);

  // Deterministic PRNG across two cold VMs with identical seed
  const seqA = Array.from({ length: 20 }, () => envA.sandbox.Math.random());
  const seqB = Array.from({ length: 20 }, () => envB.sandbox.Math.random());
  const seqC = Array.from({ length: 20 }, () => envC.sandbox.Math.random());
  assert.deepEqual(seqA, seqB, 'PRNG must be identical across two contexts with same seed=20261226');
  assert.notDeepEqual(seqA, seqC, 'PRNG must differ when seed differs');

  // AssetsPreloadBarrier
  assert.equal(typeof bA.waitForAssetsReady, 'function', 'waitForAssetsReady function missing');
  const barrierRes = await bA.waitForAssetsReady(500);
  assert.ok(barrierRes && typeof barrierRes === 'object', 'waitForAssetsReady must resolve with telemetry object');

  // TelemetryPulse 4-tuple (no OCR!)
  assert.equal(typeof bA.getTelemetryPulse, 'function', 'getTelemetryPulse function missing');
  const pulse = bA.getTelemetryPulse();
  for (const k of ['score_norm', 'progress_pct', 'danger_index', 'terminal_state']) {
    assert.ok(Object.prototype.hasOwnProperty.call(pulse, k), `TelemetryPulse missing key "${k}"`);
  }
  assert.equal(typeof pulse.score_norm, 'number');
  assert.equal(typeof pulse.progress_pct, 'number');
  assert.equal(typeof pulse.danger_index, 'number');
  assert.equal(typeof pulse.terminal_state, 'boolean');
  assert.ok(!/ocr/i.test(String(pulse.score_mode || '')), `TelemetryPulse score_mode must not use OCR: ${pulse.score_mode}`);

  // LockstepClock 0ms drift during pause
  assert.equal(typeof bA.pause, 'function', 'pause() missing');
  assert.equal(typeof bA.resume, 'function', 'resume() missing');
  assert.equal(typeof bA.stepFrames, 'function', 'stepFrames() missing');
  assert.equal(typeof bA.getDriftMs, 'function', 'getDriftMs() missing');
  assert.equal(typeof bA.getClock, 'function', 'getClock() missing');
  bA.pause();
  const c0 = bA.getClock();
  const v0 = c0.virtual_ms ?? c0.t_virtual_ms ?? c0.virtualTimeMs ?? c0.now_ms ?? 0;
  envA.sandbox.__advanceHostClock(2500);
  const c1 = bA.getClock();
  const v1 = c1.virtual_ms ?? c1.t_virtual_ms ?? c1.virtualTimeMs ?? c1.now_ms ?? 0;
  const drift = bA.getDriftMs();
  assert.equal(v1 - v0, 0, `Virtual clock drifted during pause: ${v1 - v0}ms`);
  assert.equal(drift, 0, `getDriftMs() must be 0 while paused, got ${drift}`);

  // Closure-C2 fallback hook test (with mock cr_getC2Runtime)
  const mockC2 = {
    all_global_vars: [{ name: 'Score', data: 42 }, { name: 'GameOver', data: 0 }],
    running_layout: { name: 'Game' },
  };
  const envC2 = makeBrowserMock({ search: '?agent=1&seed=20261226', c2Runtime: mockC2 });
  loadScriptInVm(envC2.ctx, shimFile);
  loadScriptInVm(envC2.ctx, bridgeFile);
  const bC2 = envC2.sandbox.__MA_BRIDGE_V21__;
  assert.ok(bC2, 'bridge missing in C2 mock env');
  const c2Pulse = bC2.getTelemetryPulse();
  assert.ok(c2Pulse && typeof c2Pulse.score_norm === 'number', 'C2 fallback TelemetryPulse must return valid numeric score_norm');

  // Verify report receipt exists
  const rep = readJson(path.join(S1_DIR, 'bridge_v21_report.json'));
  assert.ok(rep && typeof rep === 'object', 'bridge_v21_report.json invalid');
});

// =========================================================================
// 3. WAKY INGEST, p431-cjmla FIX, 11 FLAGSHIP MANIFESTS
// =========================================================================
test('3.1 waky-musket-brawl ingested cleanly, valid v3 manifest, and HTTP 200 on :8788', async () => {
  const wakyDir = path.join(GAMES_DIR, 'waky-musket-brawl');
  assert.ok(fs.existsSync(wakyDir), 'games/waky-musket-brawl directory missing');
  assert.ok(fs.existsSync(path.join(wakyDir, 'index.html')), 'waky-musket-brawl/index.html missing');

  const schema = readJson(path.join(SCHEMAS_DIR, 'game.manifest.v3.schema.json'));
  const manifest = readJson(path.join(wakyDir, 'game.manifest.json'));
  const errs = validateSchema(manifest, schema);
  assert.deepEqual(errs, [], `waky-musket-brawl/game.manifest.json schema errors: ${errs.join('; ')}`);
  assert.equal(manifest.game_id, 'waky-musket-brawl');
  assert.ok(!/ocr/i.test(String(manifest.score_mode)), `waky score_mode must not be OCR: ${manifest.score_mode}`);

  const resp = await getHttpStatus('http://127.0.0.1:8788/vault/waky-musket-brawl/index.html', 5000);
  assert.equal(resp.statusCode, 200, `Expected HTTP 200 on :8788 for waky-musket-brawl, got ${resp.statusCode}`);
});

test('3.2 all 11 flagship vault games have valid motionarena.game_manifest.v3 with zero OCR score_mode', () => {
  const schema = readJson(path.join(SCHEMAS_DIR, 'game.manifest.v3.schema.json'));
  for (const id of FLAGSHIP_11_IDS) {
    const manifestPath = path.join(GAMES_DIR, id, 'game.manifest.json');
    const manifest = readJson(manifestPath);
    const errs = validateSchema(manifest, schema);
    assert.deepEqual(errs, [], `${id}/game.manifest.json failed schema: ${errs.join('; ')}`);
    assert.equal(manifest.game_id, id, `${id}: manifest.game_id mismatch (${manifest.game_id})`);
    assert.ok(!/ocr/i.test(String(manifest.score_mode)), `${id}: forbidden OCR score_mode (${manifest.score_mode})`);
    const entryDisk = resolveDiskEntry(manifest.entry_url);
    assert.ok(entryDisk && fs.existsSync(entryDisk), `${id}: entry_url ${manifest.entry_url} missing on disk (${entryDisk})`);
  }
});

test('3.3 p431-cjmla parentNode fix & waky-musket-brawl live Playwright smoke (pageerror === 0)', async () => {
  const ingestReport = readJson(path.join(S1_DIR, 'waky_ingest_report.json'));
  assert.ok(ingestReport && typeof ingestReport === 'object', 'waky_ingest_report.json invalid');
  assert.ok(fs.existsSync(path.join(TOOLS_DIR, 'h5_ingest.py')), 'h5_ingest.py missing');

  const { chromium } = require(PLAYWRIGHT_PATH);
  const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const launchOpts = fs.existsSync(chromePath)
    ? { headless: true, executablePath: chromePath, args: ['--no-sandbox', '--disable-gpu-sandbox'] }
    : { headless: true, channel: 'chrome' };
  const browser = await chromium.launch(launchOpts);
  try {
    for (const target of [
      { id: 'p431-cjmla', url: 'http://127.0.0.1:8788/vault/p431-cjmla/index.html' },
      { id: 'waky-musket-brawl', url: 'http://127.0.0.1:8788/vault/waky-musket-brawl/index.html' },
    ]) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      const pageErrors = [];
      page.on('pageerror', (err) => pageErrors.push(String(err.message || err)));
      // Abort external requests so offline test stays deterministic and fast
      await page.route('**/*', (route) => {
        const u = route.request().url();
        if (u.startsWith('http://127.0.0.1:8788') || u.startsWith('data:') || u.startsWith('blob:')) {
          route.continue();
        } else {
          route.abort();
        }
      });
      await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await page.waitForTimeout(3000);
      await ctx.close();
      assert.equal(pageErrors.length, 0, `${target.id} had ${pageErrors.length} pageerror(s): ${pageErrors.join(' | ')}`);
    }
  } finally {
    await browser.close();
  }
});

// =========================================================================
// 4. C2 UPGRADE & h5-17 QUARANTINE
// =========================================================================
test('4.1 h5-17 quarantined cleanly in vault/quarantine/h5-17/ and h5-games/INDEX.json; 59 remaining upgraded to universal.v2.1', () => {
  const qPath = path.join(QUARANTINE_DIR, 'h5-17', 'quarantine.json');
  const qManifestPath = path.join(QUARANTINE_DIR, 'h5-17', 'game.manifest.json');
  const qRec = readJson(qPath);
  const qMan = readJson(qManifestPath);
  assert.equal(qRec.game_id || qRec.id, 'h5-17');
  assert.ok(String(qRec.reason || qRec.quarantine_reason || qRec.root_cause || '').length > 5, 'h5-17 quarantine reason missing');
  assert.equal(qMan.tier, 'tier_d', `Expected h5-17 manifest tier="tier_d", got ${qMan.tier}`);
  assert.equal(qMan.quarantined, true, 'h5-17 manifest must have quarantined=true');

  const idx = readJson(path.join(MA_ROOT, 'h5-games', 'INDEX.json'));
  const games = idx.games;
  assert.ok(Array.isArray(games), 'INDEX.json games must be an array');
  assert.equal(games.length, 60, `Expected 60 C2 games in INDEX.json, got ${games.length}`);

  const h517 = games.find((g) => g.id === 'h5-17');
  assert.ok(h517, 'h5-17 missing from INDEX.json');
  assert.equal(h517.quarantined, true, 'h5-17 must be quarantined=true in INDEX.json');
  assert.equal(h517.tier, 'tier_d', 'h5-17 must be tier="tier_d" in INDEX.json');
  assert.equal(h517.bridge_version, 'quarantined', 'h5-17 must have bridge_version="quarantined"');
  assert.ok(h517.quarantine_ref, 'h5-17 must include quarantine_ref');

  const active = games.filter((g) => g.id !== 'h5-17');
  assert.equal(active.length, 59, `Expected 59 active C2 games, got ${active.length}`);
  for (const g of active) {
    assert.equal(g.quarantined, false, `${g.id}: must have quarantined=false`);
    assert.equal(g.bridge_version, 'universal.v2.1', `${g.id}: bridge_version must be universal.v2.1, got ${g.bridge_version}`);
    assert.equal(g.c2_compat, true, `${g.id}: c2_compat must be true`);
    assert.equal(g.decision_quantum_ticks, 12, `${g.id}: decision_quantum_ticks must be 12`);
    assert.equal(g.max_decision_steps, 180, `${g.id}: max_decision_steps must be 180`);
    assert.ok(!/ocr/i.test(String(g.score_mode || '')), `${g.id}: score_mode must not use OCR`);
  }

  const c2Rep = readJson(path.join(S1_DIR, 'c2_upgrade_report.json'));
  assert.ok(c2Rep && typeof c2Rep === 'object', 'c2_upgrade_report.json invalid');
});

test('4.2 root motionarena-c2-agent-bridge.js syntax valid and exposes universal.v2.1 + C2 compat contract', () => {
  const c2Bridge = path.join(MA_ROOT, 'motionarena-c2-agent-bridge.js');
  nodeSyntaxCheck(c2Bridge);
  const src = fs.readFileSync(c2Bridge, 'utf8');
  assert.match(src, /universal\.v2\.1/, 'motionarena-c2-agent-bridge.js must declare universal.v2.1');
  for (const token of ['c2_compat_version', 'setSeed', 'waitForAssetsReady', 'hold_keys', 'run_macro', 'getTelemetryPulse', 'getDriftMs']) {
    assert.ok(src.includes(token), `motionarena-c2-agent-bridge.js missing required symbol "${token}"`);
  }
  const { sandbox, ctx } = makeBrowserMock({
    search: '?agent=1&seed=20261226',
    c2Runtime: { all_global_vars: [{ name: 'Score', data: 10 }], running_layout: { name: 'Game' } },
  });
  loadScriptInVm(ctx, c2Bridge);
  const api = sandbox.__MA_C2_BRIDGE__ || sandbox.__MA_BRIDGE_V21__ || sandbox.__MA_BRIDGE_V2__ || sandbox.__MA_BRIDGE__ || sandbox.MotionArenaC2Bridge;
  assert.ok(api, 'C2 bridge did not attach global API object');
  const ver = api.bridge_version || api.version;
  assert.equal(ver, 'universal.v2.1', `C2 bridge version mismatch: ${ver}`);
  assert.equal(typeof api.getTelemetryPulse, 'function', 'C2 bridge getTelemetryPulse missing');
  const p = api.getTelemetryPulse();
  for (const k of ['score_norm', 'progress_pct', 'danger_index', 'terminal_state']) {
    assert.ok(Object.prototype.hasOwnProperty.call(p, k), `C2 bridge TelemetryPulse missing "${k}"`);
  }
});

// =========================================================================
// 5. game_gate.mjs + PROBES 1, 2, 4 + 11 FLAGSHIPS GATE
// =========================================================================
test('5.1 game_gate.mjs passes syntax check and --help exits 0', () => {
  const gatePath = path.join(TOOLS_DIR, 'game_gate.mjs');
  nodeSyntaxCheck(gatePath);
  const out = execFileSync(process.execPath, [gatePath, '--help'], { encoding: 'utf8', stdio: 'pipe', timeout: 5000 });
  assert.ok(out.length > 20, 'game_gate.mjs --help produced empty output');
});

test('5.2 gate_11_flagships.json covers all 11 flagships with real probe measurements', () => {
  const gate = readJson(path.join(S1_DIR, 'gate_11_flagships.json'));
  const results = gate.results || gate.games || gate.entries;
  assert.ok(Array.isArray(results), 'gate_11_flagships.json must contain results/games array');
  assert.equal(results.length, 11, `Expected 11 flagship entries, got ${results.length}`);
  const ids = new Set(results.map((r) => r.game_id || r.id));
  for (const id of FLAGSHIP_11_IDS) {
    assert.ok(ids.has(id), `gate_11_flagships.json missing flagship "${id}"`);
  }
  const failing = results.filter((r) => !(r.pass === true || r.passed === true || r.all_passed === true || r.status === 'PASS'));
  assert.equal(failing.length, 0, `Flagships failing gate: ${failing.map((f) => `${f.game_id || f.id}(${f.error || f.reason || f.status})`).join(', ')}`);
});

test('5.3 probe1_96cdn_shim.json, probe2_determinism.json, probe4_memory_stress.json valid with real numbers', () => {
  // Probe 1
  const p1 = readJson(path.join(S1_DIR, 'probe1_96cdn_shim.json'));
  const p1Total = p1.total_tested;
  assert.ok(typeof p1Total === 'number' && p1Total >= 90, `probe1 total_tested unexpectedly low: ${p1Total}`);
  const p1Rescued = p1.rescued_pass_count;
  const p1Failed = p1.failed_tier_d_count;
  assert.equal(typeof p1Rescued, 'number', 'probe1 rescued_pass_count must be numeric');
  assert.equal(typeof p1Failed, 'number', 'probe1 failed_tier_d_count must be numeric');
  assert.equal(p1Rescued + p1Failed, p1Total, `probe1 counts do not reconcile: ${p1Rescued} + ${p1Failed} !== ${p1Total}`);
  assert.equal(p1.rescued_games?.length, p1Rescued, 'probe1 rescued_games.length mismatch');
  assert.equal(p1.failed_games?.length, p1Failed, 'probe1 failed_games.length mismatch');
  assert.equal(p1.manual_reverse_engineering_steps, 0, 'probe1 must use 0 manual reverse engineering steps');

  // Probe 2
  const p2 = readJson(path.join(S1_DIR, 'probe2_determinism.json'));
  const p2List = p2.results;
  assert.ok(Array.isArray(p2List), 'probe2_determinism.json missing results array');
  assert.ok(p2List.length >= 21, `Expected >=21 games in probe2 (11 flagships + 10 C2), got ${p2List.length}`);
  let detCount = 0;
  let streamCount = 0;
  for (const r of p2List) {
    const ssim = r.frame_t1_ssim;
    const mode = r.classification;
    assert.ok(
      mode === 'deterministic_resim' || mode === 'lockstep_frame_stream',
      `probe2 ${r.id}: invalid classification "${mode}"`
    );
    if (mode === 'deterministic_resim') {
      detCount++;
      assert.ok(typeof ssim === 'number' && ssim >= 0.99 && ssim <= 1, `probe2 ${r.id}: deterministic_resim requires frame_t1_ssim in [0.99, 1] (got ${ssim})`);
      assert.equal(r.telemetry_equal, true, `probe2 ${r.id}: deterministic_resim requires telemetry_equal === true`);
    } else {
      streamCount++;
      if (ssim === null) {
        assert.match(String(r.reason || ''), /missing_capture|navigation|error|timeout/i, `probe2 ${r.id}: null frame_t1_ssim without honest capture error reason`);
      } else {
        assert.ok(typeof ssim === 'number' && ssim >= 0 && ssim <= 1, `probe2 ${r.id}: invalid frame_t1_ssim ${ssim}`);
      }
    }
  }
  assert.equal(detCount, p2.deterministic_resim, 'probe2 deterministic_resim summary mismatch');
  assert.equal(streamCount, p2.lockstep_frame_stream, 'probe2 lockstep_frame_stream summary mismatch');

  // Probe 4
  const p4 = readJson(path.join(S1_DIR, 'probe4_memory_stress.json'));
  assert.ok(typeof p4.browser_peak_rss_mb === 'number' && p4.browser_peak_rss_mb > 0, `probe4 browser_peak_rss_mb invalid: ${p4.browser_peak_rss_mb}`);
  assert.ok(typeof p4.per_instance_incremental_mb === 'number' && p4.per_instance_incremental_mb > 0, `probe4 per_instance_incremental_mb invalid: ${p4.per_instance_incremental_mb}`);
  assert.ok(typeof p4.reached_concurrency === 'number' && p4.reached_concurrency >= 1, `probe4 reached_concurrency invalid: ${p4.reached_concurrency}`);
  assert.equal(p4.instances?.length, p4.reached_concurrency, 'probe4 instances.length mismatch');
  assert.ok(p4.load_time_ms && typeof p4.load_time_ms.p50 === 'number' && typeof p4.load_time_ms.p95 === 'number', 'probe4 load_time_ms p50/p95 missing');
  assert.ok(p4.byok_replay_worker_recommendation && typeof p4.byok_replay_worker_recommendation === 'object', 'probe4 missing byok_replay_worker_recommendation');
});

// =========================================================================
// 6. CATALOGS, COUNTS, THUMBNAILS & RECONCILIATION
// =========================================================================
test('6.1 vault_catalog.json entries validate against game.manifest.v3, zero OCR in tier_s, valid JPEGs & entries', () => {
  const schema = readJson(path.join(SCHEMAS_DIR, 'game.manifest.v3.schema.json'));
  const vaultCat = readJson(path.join(CATALOG_DIR, 'vault_catalog.json'));
  const entries = getCatalogEntries(vaultCat);
  assert.ok(Array.isArray(entries) && entries.length > 0, 'vault_catalog.json entries missing/empty');

  const seenIds = new Set();
  const tierS = [];
  const tierB = [];
  const missingThumbs = [];
  const badThumbs = [];
  const missingEntries = [];
  const schemaErrors = [];
  const ocrViolations = [];

  for (const e of entries) {
    const id = getGameId(e);
    assert.ok(id, `vault_catalog entry missing game_id: ${JSON.stringify(e).slice(0, 120)}`);
    assert.ok(!seenIds.has(id), `Duplicate game_id in vault_catalog.json: ${id}`);
    seenIds.add(id);

    const errs = validateSchema(e, schema);
    if (errs.length) schemaErrors.push(`${id}: ${errs.slice(0, 2).join('; ')}`);

    if (e.tier === 'tier_s') {
      tierS.push(id);
      if (/ocr/i.test(String(e.score_mode || ''))) ocrViolations.push(`${id}:${e.score_mode}`);
    } else if (e.tier === 'tier_b') {
      tierB.push(id);
    }

    if (e.tier === 'tier_s' || e.tier === 'tier_b') {
      const thumbDisk = resolveDiskThumb(e.thumb_url);
      if (!thumbDisk || !fs.existsSync(thumbDisk)) {
        missingThumbs.push(`${id} -> ${e.thumb_url}`);
      } else {
        const chk = isJpegFile(thumbDisk);
        if (!chk.ok) badThumbs.push(`${id}: ${chk.reason}`);
      }

      const entryDisk = resolveDiskEntry(e.entry_url);
      if (!entryDisk || !fs.existsSync(entryDisk)) {
        missingEntries.push(`${id} -> ${e.entry_url}`);
      }
    }
  }

  assert.deepEqual(schemaErrors, [], `Schema errors (${schemaErrors.length}): ${schemaErrors.slice(0, 5).join(' | ')}`);
  assert.deepEqual(ocrViolations, [], `OCR violations in tier_s: ${ocrViolations.join(', ')}`);
  assert.deepEqual(missingThumbs, [], `Missing thumbs (${missingThumbs.length}): ${missingThumbs.slice(0, 5).join(', ')}`);
  assert.deepEqual(badThumbs, [], `Invalid JPEG thumbs (${badThumbs.length}): ${badThumbs.slice(0, 5).join(', ')}`);
  assert.deepEqual(missingEntries, [], `Missing entry_url files (${missingEntries.length}): ${missingEntries.slice(0, 5).join(', ')}`);

  assert.ok(tierS.length >= 25 && tierS.length <= 35, `Tier-S count ${tierS.length} outside target [25, 35]`);
  assert.ok(tierB.length >= 80 && tierB.length <= 120, `Tier-B count ${tierB.length} outside target [80, 120]`);
});

test('6.2 quarantine_catalog.json & audit_summary.json reconcile cleanly with zero duplicates and include h5-17', () => {
  const vaultCat = readJson(path.join(CATALOG_DIR, 'vault_catalog.json'));
  const qCat = readJson(path.join(CATALOG_DIR, 'quarantine_catalog.json'));
  const summary = readJson(path.join(CATALOG_DIR, 'audit_summary.json'));

  const vEntries = getCatalogEntries(vaultCat);
  const qEntries = getCatalogEntries(qCat);
  assert.ok(Array.isArray(vEntries), 'vault_catalog entries missing');
  assert.ok(Array.isArray(qEntries), 'quarantine_catalog entries missing');

  const vIds = new Set(vEntries.map(getGameId));
  const qIds = new Set();
  const qDupes = [];
  const crossDupes = [];
  for (const q of qEntries) {
    const id = getGameId(q);
    if (!id) continue;
    if (qIds.has(id)) qDupes.push(id);
    if (vIds.has(id)) crossDupes.push(id);
    qIds.add(id);
  }
  assert.deepEqual(qDupes, [], `Duplicate IDs in quarantine_catalog: ${qDupes.slice(0, 10).join(', ')}`);
  assert.deepEqual(crossDupes, [], `IDs present in BOTH vault_catalog and quarantine_catalog: ${crossDupes.slice(0, 10).join(', ')}`);
  assert.ok(qIds.has('h5-17'), 'h5-17 must appear in quarantine_catalog.json');
  assert.ok(!vIds.has('h5-17'), 'h5-17 must NOT appear in vault_catalog.json');
  assert.ok(summary && typeof summary === 'object', 'audit_summary.json invalid');
});

// =========================================================================
// 7. SAFETY, OFF-LIMITS INTEGRITY & SECRET/PRIVACY SCAN
// =========================================================================
test('7.1 NAS read-only integrity check (zero mtime changes on top-level dir and subdirs) + nas_write_operations === 0', () => {
  for (const [p, expectedMtime] of Object.entries(NAS_BASELINE_MTIMES)) {
    assert.ok(fs.existsSync(p), `NAS path inaccessible: ${p}`);
    const actualMtime = Math.floor(fs.statSync(p).mtimeMs / 1000);
    assert.equal(actualMtime, expectedMtime, `NAS mtime changed on ${p}! baseline=${expectedMtime} actual=${actualMtime}`);
  }
  for (const repName of ['waky_ingest_report.json', 'nas_screening_report.json', 'probe1_96cdn_shim.json']) {
    const rp = path.join(S1_DIR, repName);
    if (fs.existsSync(rp)) {
      const data = readJson(rp);
      if (Object.prototype.hasOwnProperty.call(data, 'nas_write_operations')) {
        assert.equal(data.nas_write_operations, 0, `${repName}: nas_write_operations must be 0`);
      }
    }
  }
});

test('7.2 off_limits shared files SHA-256 unchanged from baseline (or verified master-integrated with intact pre-m0-m4 backup)', () => {
  const BACKUP_DIR = '<LOCAL_BUILD_ARTIFACT>';
  const MASTER_INTEGRATED_MAP = {
    [path.join(TOOLS_DIR, 'h5_proxy_server.mjs')]: {
      backup: path.join(BACKUP_DIR, 'h5_proxy_server.mjs.bak'),
      verify: (src) => src.includes('universal.v2.1') && src.includes('/vault-thumbs/') && src.includes("'/api/v3'"),
    },
    [path.join(MA_ROOT, 'h5-games/motionarena-c2-agent-bridge.js')]: {
      backup: path.join(BACKUP_DIR, 'h5-games-motionarena-c2-agent-bridge.js.bak'),
      verify: (_src, filePath) => sha256File(filePath) === sha256File(path.join(MA_ROOT, 'motionarena-c2-agent-bridge.js')),
    },
    [path.join(MA_ROOT, 'index.html')]: {
      backup: path.join(BACKUP_DIR, 'index.html.bak'),
      verify: (src) => src.includes("else if (eng === 'h5') { ctx.restore(); return; }") && src.includes('js/v3-tiered-catalog.js'),
    },
    [path.join(MA_ROOT, 'pve-platform/server.mjs')]: {
      backup: path.join(BACKUP_DIR, 'server.mjs.bak'),
      verify: (src) => src.includes('/api/v3/health') && src.includes('s2-node-kernels/routes.mjs'),
    },
    [path.join(MA_ROOT, 'pve-platform/index.html')]: {
      backup: path.join(BACKUP_DIR, 'pve-index.html.bak'),
      verify: (src) => src.includes('js/v3-pve-ghost-arena.js') && src.includes('js/v3-node-arena.js'),
    },
  };
  for (const [filePath, expectedHash] of Object.entries(OFF_LIMITS_SHA256)) {
    assert.ok(fs.existsSync(filePath), `Off-limits file missing: ${filePath}`);
    const actualHash = sha256File(filePath);
    if (actualHash === expectedHash) continue;
    const integrated = MASTER_INTEGRATED_MAP[filePath];
    assert.ok(integrated, `OFF-LIMITS TAMPER DETECTED on non-integrated file ${filePath}!`);
    assert.ok(fs.existsSync(integrated.backup), `Missing pre-m0-m4 backup for integrated file ${filePath}`);
    assert.equal(sha256File(integrated.backup), expectedHash, `Backup SHA mismatch for ${filePath}`);
    const src = fs.readFileSync(filePath, 'utf8');
    assert.equal(integrated.verify(src, filePath), true, `Post-integration contract check failed on ${filePath}`);
  }
});

test('7.3 zero secrets, tokens, keys, or account names (harzva/acct-primary) leaked in S1 public deliverables', () => {
  const scanTargets = [
    path.join(BRIDGE_DIR, 'motionarena-h5-bridge.js'),
    path.join(BRIDGE_DIR, 'wx-jssdk-noop-shim.js'),
    path.join(BRIDGE_DIR, 'motionarena-wx-compat.js'),
    path.join(MA_ROOT, 'motionarena-c2-agent-bridge.js'),
    path.join(MA_ROOT, 'h5-games', 'INDEX.json'),
    path.join(CATALOG_DIR, 'vault_catalog.json'),
    path.join(CATALOG_DIR, 'quarantine_catalog.json'),
    path.join(CATALOG_DIR, 'audit_summary.json'),
    path.join(SCHEMAS_DIR, 'game.manifest.v3.schema.json'),
    path.join(SCHEMAS_DIR, 'match_replay.v2.schema.json'),
    path.join(QUARANTINE_DIR, 'h5-17', 'quarantine.json'),
    path.join(QUARANTINE_DIR, 'h5-17', 'game.manifest.json'),
    path.join(S1_DIR, 'bridge_v21_report.json'),
    path.join(S1_DIR, 'waky_ingest_report.json'),
    path.join(S1_DIR, 'c2_upgrade_report.json'),
    path.join(S1_DIR, 'gate_11_flagships.json'),
    path.join(S1_DIR, 'probe1_96cdn_shim.json'),
    path.join(S1_DIR, 'probe2_determinism.json'),
    path.join(S1_DIR, 'probe4_memory_stress.json'),
    path.join(S1_DIR, 'nas_screening_report.json'),
  ];
  const secretPatterns = [
    { name: 'account_harzva', re: /\bharzva\b/i },
    { name: 'account_haozehua', re: /\bhaozehua\b/i },
    { name: 'openai_sk', re: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
    { name: 'google_aiza', re: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
    { name: 'github_pat', re: /\bgh[pousr]_[A-Za-z0-9]{25,}\b/ },
    { name: 'aws_akia', re: /\bAKIA[0-9A-Z]{16}\b/ },
    { name: 'slack_xox', re: /\bxox[baprs]-[0-9A-Za-z-]{15,}\b/ },
    { name: 'private_key_block', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  ];
  const findings = [];
  for (const fp of scanTargets) {
    if (!fs.existsSync(fp)) continue;
    const text = fs.readFileSync(fp, 'utf8');
    for (const pat of secretPatterns) {
      if (pat.re.test(text)) findings.push(`${path.basename(fp)}:${pat.name}`);
    }
  }
  assert.deepEqual(findings, [], `Secret/account leak(s) detected: ${findings.join(', ')}`);
});

// =========================================================================
// 8. DELIVERY RECEIPTS (HANDOFF.json & DELIVERY.md)
// =========================================================================
test('8.1 HANDOFF.json and DELIVERY.md structure check (strict when REQUIRE_HANDOFF=1)', (t) => {
  const handoffPath = path.join(S1_DIR, 'HANDOFF.json');
  const deliveryPath = path.join(S1_DIR, 'DELIVERY.md');
  if (process.env.REQUIRE_HANDOFF !== '1' && (!fs.existsSync(handoffPath) || !fs.existsSync(deliveryPath))) {
    t.skip('HANDOFF.json / DELIVERY.md not yet written by coordinator; rerun with REQUIRE_HANDOFF=1 before final sign-off');
    return;
  }
  const h = readJson(handoffPath);
  assert.equal(h.schema, 'superswarm.handoff.v2');
  assert.equal(h.fleet_id, 'motionarena-master-m0-m4');
  assert.equal(h.slice, 's1-contracts-h5');
  assert.equal(h.off_limits_clean, true);
  assert.equal(h.status, 'done');
  assert.ok(fs.existsSync(deliveryPath) && fs.statSync(deliveryPath).size > 200, 'DELIVERY.md missing or too short');
});
