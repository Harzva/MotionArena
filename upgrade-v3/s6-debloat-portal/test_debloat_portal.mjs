import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const REPO_ROOT = '.';
const SLICE_DIR = path.join(REPO_ROOT, 'upgrade-v3', 's6-debloat-portal');
const INDEX_HTML_PATH = path.join(REPO_ROOT, 'index.html');
const PATCH_JSON_PATH = path.join(SLICE_DIR, 'index_pageerror_patch.json');
const CLASSIFICATION_PATH = path.join(SLICE_DIR, 'raw_games_classification.json');
const CATALOG_JSON_PATH = path.join(SLICE_DIR, 'tiered_catalog.v3.json');
const CATALOG_DATA_JS_PATH = path.join(SLICE_DIR, 'tiered_catalog_data.js');
const PORTAL_JS_PATH = path.join(REPO_ROOT, 'js', 'v3-tiered-catalog.js');
const PREVIEW_HTML_PATH = path.join(SLICE_DIR, 'preview.html');
const BOTSTUDIO_DIR = path.join(REPO_ROOT, 'botstudio-games');

const REQUIRED_TIER_S_SCORE_MODES = new Set([
  'deterministic_js',
  'deterministic_dom',
  'node_authoritative',
]);

const REQUIRED_ACTION_KEYS = [
  'play_url',
  'ai_url',
  'ghost_pve_url',
  'bench_url',
  'video_url',
];

const REQUIRED_MANIFEST_FIELDS = [
  'schema',
  'game_id',
  'title_zh',
  'title_en',
  'tier',
  'rule_semver',
  'adapter_type',
  'source',
  'decision_quantum_ticks',
  'max_decision_steps',
  'score_mode',
  'replay_capture_mode',
  'pve_mode',
  'entry_url',
  'thumb_url',
  'gate_probes',
];

const EXPECTED_BOTSTUDIO_KERNELS = [
  { id: 'caravan', file: 'caravan/engine.cjs' },
  { id: 'rails', file: 'rails/engine.cjs' },
  { id: 'tycoon', file: 'tycoon/engine.cjs' },
  { id: 'lantern-watch', file: 'lantern-watch/engine.cjs' },
  { id: 'sealed-bid', file: 'sealed-bid/engine.cjs' },
  { id: 'zuma', file: 'zuma/adapter.cjs' },
  { id: 'tank-code-as-policy', file: 'tank-code-as-policy/botstudio-tank-engine.cjs' },
  { id: 'doudizhu', file: 'shared-card-engine.cjs', gameJson: 'doudizhu/game.json' },
  { id: 'mahjong', file: 'shared-card-engine.cjs', gameJson: 'mahjong/game.json' },
];

function readText(filePath) {
  assert.ok(fs.existsSync(filePath), `Required file missing: ${filePath}`);
  return fs.readFileSync(filePath, 'utf8');
}

function readJson(filePath) {
  const raw = readText(filePath);
  return JSON.parse(raw);
}

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + needle.length;
  }
  return count;
}

function parseRawGamesFromIndex(html) {
  const match = html.match(/const\s+RAW_GAMES\s*=\s*(\[[\s\S]*?\n\s*\]);/);
  assert.ok(match, 'Could not locate const RAW_GAMES = [...] in index.html');
  const rows = vm.runInNewContext(`(${match[1]})`, {}, { timeout: 2000 });
  assert.ok(Array.isArray(rows) && rows.length > 0, 'Parsed RAW_GAMES must be a non-empty array');
  return rows.map(([engine, title, subtitle, cfg], idx) => ({
    id: `g${String(idx + 1).padStart(3, '0')}`,
    index: idx,
    engine,
    title,
    subtitle,
    cfg: cfg || {},
  }));
}

function extractInlineScripts(html) {
  const scripts = [];
  const regex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  let idx = 0;
  while ((m = regex.exec(html)) !== null) {
    idx += 1;
    const attrs = m[1] || '';
    const body = m[2] || '';
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const typeMatch = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i);
    const scriptType = typeMatch ? typeMatch[1].toLowerCase() : 'text/javascript';
    if (scriptType === 'application/json' || scriptType === 'application/ld+json') continue;
    scripts.push({ index: idx, attrs, scriptType, body });
  }
  return scripts;
}

function extractClassificationRows(cls) {
  const candidates = [
    cls.entries,
    cls.classifications,
    cls.games,
    cls.raw_games,
    cls.items,
  ];
  for (const list of candidates) {
    if (Array.isArray(list)) return list;
  }
  assert.fail(
    `Could not find classified rows array in raw_games_classification.json (keys: ${Object.keys(cls).join(', ')})`
  );
}

function getRowId(row) {
  return row.id || row.raw_game_id || row.game_id;
}

function getRowClassification(row) {
  return row.classification || row.category || row.kind || row.bucket || '';
}

function getFoldedRows(cls) {
  const rows = extractClassificationRows(cls);
  const foldedFromRows = rows.filter((r) => getRowClassification(r) === 'parent_engine_preset');
  if (foldedFromRows.length > 0) return foldedFromRows;
  if (Array.isArray(cls.parent_engines)) {
    const out = [];
    for (const pe of cls.parent_engines) {
      if (Array.isArray(pe.presets)) out.push(...pe.presets);
    }
    return out;
  }
  return [];
}

function getFoldedVariantIds(cls) {
  const folded = getFoldedRows(cls);
  return folded.map((r) => r.raw_game_id || r.id || r.game_id).filter(Boolean);
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  switch (max) {
    case rn:
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
      break;
    case gn:
      h = (bn - rn) / d + 2;
      break;
    default:
      h = (rn - gn) / d + 4;
      break;
  }
  h *= 60;
  return { h, s, l };
}

function parseHexToRgb(hex) {
  const clean = hex.replace('#', '');
  if (clean.length === 3 || clean.length === 4) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (clean.length === 6 || clean.length === 8) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return null;
}

function isBannedDarkGreenRgb(r, g, b) {
  const { h, s, l } = rgbToHsl(r, g, b);
  return h >= 65 && h <= 165 && l < 0.35 && s > 0.15;
}

function stripBase64DataUris(text) {
  return text.replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g, 'data:image/stripped');
}

function stripComments(cssOrJs) {
  return cssOrJs.replace(/\/\*[\s\S]*?\*\//g, '');
}

function extractCssChunksFromHtml(html) {
  const sanitized = stripBase64DataUris(html);
  const chunks = [];
  const styleBlockRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let m;
  while ((m = styleBlockRe.exec(sanitized)) !== null) {
    chunks.push(m[1]);
  }
  const inlineStyleRe = /\bstyle\s*=\s*"([^"]*)"|\bstyle\s*=\s*'([^']*)'/gi;
  while ((m = inlineStyleRe.exec(sanitized)) !== null) {
    chunks.push(m[1] || m[2] || '');
  }
  return chunks;
}

function findBannedDarkGreens(text) {
  const cleaned = stripComments(stripBase64DataUris(text));
  const hits = [];
  const hexRe = /#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
  let m;
  while ((m = hexRe.exec(cleaned)) !== null) {
    const rgb = parseHexToRgb(m[0]);
    if (rgb && isBannedDarkGreenRgb(rgb.r, rgb.g, rgb.b)) {
      const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
      hits.push(`${m[0]} (h=${h.toFixed(1)}, s=${s.toFixed(2)}, l=${l.toFixed(2)})`);
    }
  }
  const rgbRe = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*[,/]\s*[\d.]+)?\s*\)/gi;
  while ((m = rgbRe.exec(cleaned)) !== null) {
    const r = Number(m[1]);
    const g = Number(m[2]);
    const b = Number(m[3]);
    if (r <= 255 && g <= 255 && b <= 255 && isBannedDarkGreenRgb(r, g, b)) {
      const { h, s, l } = rgbToHsl(r, g, b);
      hits.push(`${m[0]} (h=${h.toFixed(1)}, s=${s.toFixed(2)}, l=${l.toFixed(2)})`);
    }
  }
  const hslRe = /hsla?\(\s*([\d.]+)(?:deg)?\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*[,/]\s*[\d.]+)?\s*\)/gi;
  while ((m = hslRe.exec(cleaned)) !== null) {
    const h = Number(m[1]) % 360;
    const s = Number(m[2]) / 100;
    const l = Number(m[3]) / 100;
    if (h >= 65 && h <= 165 && l < 0.35 && s > 0.15) {
      hits.push(`${m[0]} (h=${h.toFixed(1)}, s=${s.toFixed(2)}, l=${l.toFixed(2)})`);
    }
  }
  return [...new Set(hits)];
}

function findOpacityZeroDeclarations(cssText) {
  const cleaned = stripComments(cssText);
  const hits = [];
  const re = /\bopacity\s*:\s*0(?:\.0+)?\s*(?:!important)?\s*(?:;|}|$)/gi;
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    const start = Math.max(0, m.index - 80);
    const end = Math.min(cleaned.length, m.index + m[0].length + 40);
    hits.push(cleaned.slice(start, end).replace(/\s+/g, ' ').trim());
  }
  return hits;
}

function createMinimalDomSandbox() {
  function makeElement(tag) {
    const attrs = new Map();
    const classes = new Set();
    const children = [];
    const listeners = new Map();
    return {
      tagName: String(tag || 'div').toUpperCase(),
      nodeType: 1,
      style: {
        setProperty() {},
        getPropertyValue() {
          return '';
        },
      },
      dataset: {},
      classList: {
        add(...cs) { cs.forEach((c) => classes.add(c)); },
        remove(...cs) { cs.forEach((c) => classes.delete(c)); },
        contains(c) { return classes.has(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (classes.has(c)) { classes.delete(c); return false; }
            classes.add(c); return true;
          }
          if (force) classes.add(c); else classes.delete(c);
          return Boolean(force);
        },
      },
      get className() { return [...classes].join(' '); },
      set className(v) {
        classes.clear();
        String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
      },
      innerHTML: '',
      textContent: '',
      value: '',
      open: false,
      checked: false,
      disabled: false,
      hidden: false,
      children,
      parentNode: null,
      setAttribute(k, v) { attrs.set(String(k), String(v)); },
      getAttribute(k) { return attrs.has(String(k)) ? attrs.get(String(k)) : null; },
      removeAttribute(k) { attrs.delete(String(k)); },
      hasAttribute(k) { return attrs.has(String(k)); },
      appendChild(child) { children.push(child); if (child) child.parentNode = this; return child; },
      removeChild(child) {
        const i = children.indexOf(child);
        if (i >= 0) children.splice(i, 1);
        return child;
      },
      insertBefore(node) { children.push(node); return node; },
      replaceChildren(...nodes) { children.length = 0; children.push(...nodes); },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener() {},
      dispatchEvent() { return true; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      closest() { return null; },
      scrollIntoView() {},
      focus() {},
      getBoundingClientRect() { return { top: 0, left: 0, width: 1200, height: 800, right: 1200, bottom: 800 }; },
    };
  }

  const head = makeElement('head');
  const body = makeElement('body');
  const documentElement = makeElement('html');
  documentElement.appendChild(head);
  documentElement.appendChild(body);

  const storageMap = new Map();
  const localStorage = {
    getItem(k) { return storageMap.has(k) ? storageMap.get(k) : null; },
    setItem(k, v) { storageMap.set(String(k), String(v)); },
    removeItem(k) { storageMap.delete(k); },
    clear() { storageMap.clear(); },
  };

  const document = {
    readyState: 'complete',
    head,
    body,
    documentElement,
    createElement: makeElement,
    createElementNS: (_ns, tag) => makeElement(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
    createDocumentFragment: () => makeElement('fragment'),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
  };

  const windowObj = {
    document,
    localStorage,
    sessionStorage: localStorage,
    location: { href: 'file:///preview.html', search: '', hash: '', protocol: 'file:', pathname: '/preview.html' },
    history: { replaceState() {}, pushState() {} },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame: (cb) => { cb(0); return 1; },
    cancelAnimationFrame() {},
    setTimeout: () => 0,
    clearTimeout() {},
    innerWidth: 1440,
    innerHeight: 900,
    navigator: { clipboard: { writeText: async () => {} } },
    scrollTo() {},
    URL,
    URLSearchParams,
    console,
  };
  windowObj.window = windowObj;
  windowObj.globalThis = windowObj;
  windowObj.self = windowObj;
  return vm.createContext(windowObj);
}

const INDEX_BACKUP_PATH = '<LOCAL_BUILD_ARTIFACT>';

function isPatchAlreadyIntegrated(indexHtml, patch) {
  return (
    Array.isArray(patch.patches) &&
    patch.patches.length > 0 &&
    patch.patches.every((p) => countOccurrences(indexHtml, p.replacement) === 1)
  );
}

describe('1. Surgical index.html patch integrity', () => {
  it('index_pageerror_patch.json exists, matches pre-patch baseline SHA-256, and has valid schema', () => {
    const patch = readJson(PATCH_JSON_PATH);
    const indexHtml = readText(INDEX_HTML_PATH);
    const liveSha = sha256Hex(indexHtml);

    assert.equal(typeof patch.schema, 'string');
    assert.ok(patch.schema.length > 0, 'schema must be non-empty');
    assert.equal(patch.target_file, 'index.html');
    assert.ok(Array.isArray(patch.patches) && patch.patches.length > 0, 'patches array must be non-empty');

    if (liveSha === patch.target_sha256) {
      assert.equal(patch.target_sha256, liveSha);
    } else {
      assert.equal(isPatchAlreadyIntegrated(indexHtml, patch), true, 'modified index.html must have all surgical patches applied');
      assert.ok(fs.existsSync(INDEX_BACKUP_PATH), 'pre-m0-m4 index.html.bak must exist after integration');
      assert.equal(sha256Hex(readText(INDEX_BACKUP_PATH)), patch.target_sha256, 'target_sha256 must match pre-m0-m4 index.html.bak');
    }
  });

  it('every patch target matches baseline exactly once and fixes the undefined[0] error', () => {
    const patch = readJson(PATCH_JSON_PATH);
    const indexHtml = readText(INDEX_HTML_PATH);
    const integrated = isPatchAlreadyIntegrated(indexHtml, patch);
    const baselineHtml = integrated && fs.existsSync(INDEX_BACKUP_PATH) ? readText(INDEX_BACKUP_PATH) : indexHtml;

    const combinedMeta = JSON.stringify({
      error_message: patch.error_message,
      root_cause: patch.root_cause,
      rationales: patch.patches.map((p) => p.rationale),
      replacements: patch.patches.map((p) => p.replacement),
    });
    assert.match(
      combinedMeta,
      /Cannot read properties of undefined \(reading '0'\)/i,
      'patch metadata must reference exact pageerror message'
    );

    for (const p of patch.patches) {
      assert.equal(typeof p.target, 'string', `patch ${p.id} target must be string`);
      assert.equal(typeof p.replacement, 'string', `patch ${p.id} replacement must be string`);
      const occurrences = countOccurrences(baselineHtml, p.target);
      assert.equal(occurrences, 1, `patch ${p.id} target must match baseline index.html exactly once, got ${occurrences}`);
      if (integrated) {
        assert.equal(countOccurrences(indexHtml, p.replacement), 1, `patch ${p.id} replacement must be present in integrated index.html`);
      }
      if (p.match_count !== undefined) {
        assert.equal(p.match_count, 1, `patch ${p.id} declared match_count must be 1`);
      }
    }
  });

  it('applying patches yields syntactically valid inline <script> blocks', () => {
    const patch = readJson(PATCH_JSON_PATH);
    const liveHtml = readText(INDEX_HTML_PATH);
    let patchedHtml = liveHtml;

    if (!isPatchAlreadyIntegrated(liveHtml, patch)) {
      for (const p of patch.patches) {
        assert.equal(countOccurrences(patchedHtml, p.target), 1, `patch ${p.id} target not unique during apply`);
        patchedHtml = patchedHtml.replace(p.target, () => p.replacement);
      }
    }

    const scripts = extractInlineScripts(patchedHtml);
    assert.ok(scripts.length > 0, 'patched index.html must contain inline scripts');
    for (const s of scripts) {
      assert.doesNotThrow(
        () => new vm.Script(s.body, { filename: `patched-index-script-${s.index}.js` }),
        `inline <script> #${s.index} failed syntax compilation after patching`
      );
    }
  });
});

describe('2. 100% RAW_GAMES accounting & 0% reskin bloat', () => {
  it('raw_games_classification.json matches live RAW_GAMES 1-to-1 with zero missing or duplicate IDs', () => {
    const indexHtml = readText(INDEX_HTML_PATH);
    const liveRawGames = parseRawGamesFromIndex(indexHtml);
    const cls = readJson(CLASSIFICATION_PATH);
    const rows = extractClassificationRows(cls);

    const liveIds = new Set(liveRawGames.map((g) => g.id));
    const classifiedIds = rows.map(getRowId);

    assert.equal(classifiedIds.length, new Set(classifiedIds).size, 'classification contains duplicate IDs');
    const classifiedSet = new Set(classifiedIds);

    const missingFromCls = [...liveIds].filter((id) => !classifiedSet.has(id));
    const extraInCls = [...classifiedSet].filter((id) => !liveIds.has(id));

    assert.deepEqual(missingFromCls, [], `Missing RAW_GAMES IDs in classification: ${missingFromCls.join(', ')}`);
    assert.equal(extraInCls.length, 0, `Unexpected IDs in classification not in RAW_GAMES: ${extraInCls.join(', ')}`);
    assert.equal(rows.length, liveRawGames.length);
  });

  it('all 9 real botstudio-games/ .cjs kernels exist on disk', () => {
    const indexJson = readJson(path.join(BOTSTUDIO_DIR, 'INDEX.json'));
    assert.equal(indexJson.count, 9, 'botstudio-games/INDEX.json must list 9 games');
    const listedIds = new Set(indexJson.games.map((g) => g.id));

    for (const k of EXPECTED_BOTSTUDIO_KERNELS) {
      assert.ok(listedIds.has(k.id), `Expected BotStudio game id ${k.id} in INDEX.json`);
      const kernelPath = path.join(BOTSTUDIO_DIR, k.file);
      assert.ok(fs.existsSync(kernelPath), `Missing kernel file: ${kernelPath}`);
      if (k.gameJson) {
        const gjPath = path.join(BOTSTUDIO_DIR, k.gameJson);
        assert.ok(fs.existsSync(gjPath), `Missing game.json for ${k.id}: ${gjPath}`);
      }
    }
  });

  it('tier_s contains zero reskinned standalone cards from parent_engine_preset', () => {
    const cls = readJson(CLASSIFICATION_PATH);
    const catalog = readJson(CATALOG_JSON_PATH);
    const foldedIds = new Set(getFoldedVariantIds(cls));
    assert.ok(foldedIds.size > 0, 'Expected folded parent_engine_preset IDs to be non-empty');

    const leaked = [];
    for (const entry of catalog.tier_s) {
      const candidateIds = [entry.game_id, entry.raw_game_id, entry.id].filter(Boolean);
      for (const cid of candidateIds) {
        if (foldedIds.has(cid)) leaked.push(cid);
      }
    }
    assert.deepEqual(leaked, [], `Folded reskin IDs leaked into tier_s: ${leaked.join(', ')}`);
  });
});

describe('3. Canonical S/B/D cardinality & schema rules', () => {
  it('enforces tier cardinalities and 10 parent engines', () => {
    const catalog = readJson(CATALOG_JSON_PATH);
    assert.equal(catalog.schema, 'motionarena.tiered_catalog.v3');
    assert.ok(Array.isArray(catalog.tier_s));
    assert.ok(Array.isArray(catalog.tier_b));
    assert.ok(Array.isArray(catalog.tier_d));
    assert.ok(Array.isArray(catalog.parent_engines));

    assert.ok(
      catalog.tier_s.length >= 25 && catalog.tier_s.length <= 35,
      `tier_s must be in [25, 35], got ${catalog.tier_s.length}`
    );
    assert.ok(
      catalog.tier_b.length >= 80 && catalog.tier_b.length <= 120,
      `tier_b must be in [80, 120], got ${catalog.tier_b.length}`
    );
    assert.ok(
      catalog.tier_d.length >= 300,
      `tier_d must be >= 300, got ${catalog.tier_d.length}`
    );
    assert.equal(
      catalog.parent_engines.length,
      10,
      `parent_engines must have exactly 10 entries, got ${catalog.parent_engines.length}`
    );
  });

  it('enforces ZERO OCR score_mode and full v3 manifest + 5 actions on every tier_s entry', () => {
    const catalog = readJson(CATALOG_JSON_PATH);
    const seenIds = new Set();

    for (const g of catalog.tier_s) {
      assert.ok(!seenIds.has(g.game_id), `Duplicate game_id in tier_s: ${g.game_id}`);
      seenIds.add(g.game_id);

      assert.ok(
        REQUIRED_TIER_S_SCORE_MODES.has(g.score_mode),
        `tier_s entry ${g.game_id} has disallowed score_mode: ${g.score_mode}`
      );
      assert.equal(g.tier, 'tier_s', `tier_s entry ${g.game_id} must have tier === "tier_s"`);

      for (const field of REQUIRED_MANIFEST_FIELDS) {
        assert.ok(
          Object.prototype.hasOwnProperty.call(g, field) && g[field] !== undefined,
          `tier_s entry ${g.game_id} missing manifest field: ${field}`
        );
      }

      assert.ok(g.actions && typeof g.actions === 'object', `tier_s entry ${g.game_id} missing actions`);
      for (const key of REQUIRED_ACTION_KEYS) {
        assert.equal(
          typeof g.actions[key],
          'string',
          `tier_s entry ${g.game_id} missing action link: actions.${key}`
        );
        assert.ok(
          g.actions[key].trim().length > 0,
          `tier_s entry ${g.game_id} has empty action link: actions.${key}`
        );
      }
    }
  });

  it('strictly quarantines h5-17 in tier_d (absent from tier_s and tier_b)', () => {
    const catalog = readJson(CATALOG_JSON_PATH);
    const matchesH517 = (entry) => JSON.stringify(entry).toLowerCase().includes('h5-17');

    assert.equal(catalog.tier_s.filter(matchesH517).length, 0, 'h5-17 must NOT be in tier_s');
    assert.equal(catalog.tier_b.filter(matchesH517).length, 0, 'h5-17 must NOT be in tier_b');
    assert.ok(catalog.tier_d.filter(matchesH517).length >= 1, 'h5-17 MUST be quarantined in tier_d');
  });
});

describe('4. 100% preset reachability & classic IIFE runtime contract', () => {
  it('every folded RAW_GAMES variant ID is reachable inside parent_engines[].presets[]', () => {
    const cls = readJson(CLASSIFICATION_PATH);
    const catalog = readJson(CATALOG_JSON_PATH);
    const foldedIds = getFoldedVariantIds(cls);
    assert.ok(foldedIds.length > 0, 'Expected folded variant IDs');

    const presetIds = new Set();
    const presetPairs = new Set();
    for (const engine of catalog.parent_engines) {
      assert.ok(Array.isArray(engine.presets), `parent engine ${engine.engine_id} missing presets array`);
      for (const p of engine.presets) {
        if (p.raw_game_id) presetIds.add(p.raw_game_id);
        if (p.id) presetIds.add(p.id);
        if (p.preset_id) presetPairs.add(`${engine.engine_id}::${p.preset_id}`);
      }
    }

    const unreachable = foldedIds.filter((id) => !presetIds.has(id));
    assert.deepEqual(
      unreachable,
      [],
      `Unreachable folded variants in parent_engines[].presets[]: ${unreachable.join(', ')}`
    );

    const foldedLedgerRows = catalog.tier_d.filter((r) => r.parent_engine_id || r.preset_id);
    assert.equal(
      foldedLedgerRows.length,
      foldedIds.length,
      `Expected ${foldedIds.length} folded reskin cross-link rows in tier_d, got ${foldedLedgerRows.length}`
    );
    const brokenCrossLinks = foldedLedgerRows
      .filter((r) => !presetPairs.has(`${r.parent_engine_id}::${r.preset_id}`))
      .map((r) => `${r.parent_engine_id}::${r.preset_id}`);
    assert.deepEqual(brokenCrossLinks, [], `Broken tier_d cross-links: ${brokenCrossLinks.join(', ')}`);
  });

  it('js/v3-tiered-catalog.js is a classic IIFE with no ES module import/export', () => {
    const code = readText(PORTAL_JS_PATH);
    const stripped = code
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
      .replace(/`(?:\\[\s\S]|[^`])*`/g, '``')
      .replace(/"(?:\\.|[^"\\])*"/g, '""')
      .replace(/'(?:\\.|[^'\\])*'/g, "''");

    assert.doesNotMatch(stripped, /(^|\n)\s*import\s+[\s\S]*?\bfrom\s+/m, 'Found ES import statement');
    assert.doesNotMatch(stripped, /(^|\n)\s*export\s+(default|const|let|var|function|class|\{)/m, 'Found ES export statement');
    assert.match(code, /window\.MotionArenaV3/, 'Must register on window.MotionArenaV3');
    assert.doesNotThrow(() => new vm.Script(code, { filename: 'v3-tiered-catalog.js' }));
  });

  it('VM sandbox loads tiered_catalog_data.js + js/v3-tiered-catalog.js and returns every folded variant', () => {
    const cls = readJson(CLASSIFICATION_PATH);
    const foldedIds = getFoldedVariantIds(cls);
    const dataJs = readText(CATALOG_DATA_JS_PATH);
    const portalJs = readText(PORTAL_JS_PATH);

    const sandbox = createMinimalDomSandbox();
    vm.runInContext(dataJs, sandbox, { filename: 'tiered_catalog_data.js', timeout: 3000 });
    vm.runInContext(portalJs, sandbox, { filename: 'v3-tiered-catalog.js', timeout: 3000 });

    const api = sandbox.window?.MotionArenaV3?.tieredCatalog;
    assert.ok(api, 'window.MotionArenaV3.tieredCatalog must be defined');
    assert.equal(typeof api.getAllReachableVariants, 'function');

    const reachable = api.getAllReachableVariants();
    assert.ok(Array.isArray(reachable) && reachable.length > 0, 'getAllReachableVariants() must return non-empty array');

    const reachableIds = new Set(
      reachable.flatMap((item) => {
        if (typeof item === 'string') return [item];
        return [item.raw_game_id, item.preset_id, item.id, item.game_id].filter(Boolean);
      })
    );
    const missing = foldedIds.filter((id) => !reachableIds.has(id));
    assert.deepEqual(
      missing,
      [],
      `getAllReachableVariants() missing folded variants: ${missing.join(', ')}`
    );
  });
});

describe('5. UI, Privacy & Standalone preview.html redlines', () => {
  it('contains zero private paths or account names across shipped JSON/JS/HTML artifacts', () => {
    const targets = [
      { label: 'tiered_catalog.v3.json', path: CATALOG_JSON_PATH },
      { label: 'tiered_catalog_data.js', path: CATALOG_DATA_JS_PATH },
      { label: 'js/v3-tiered-catalog.js', path: PORTAL_JS_PATH },
      { label: 'preview.html', path: PREVIEW_HTML_PATH },
    ];
    const forbidden = [
      { name: '/Users/', re: /\/Users\// },
      { name: '/Volumes/', re: /\/Volumes\// },
      { name: 'harzva', re: /\bharzva\b/i },
      { name: 'acct-primary', re: /\bhaozehua\b/i },
    ];

    for (const t of targets) {
      const content = stripBase64DataUris(readText(t.path));
      for (const rule of forbidden) {
        assert.doesNotMatch(content, rule.re, `${t.label} leaked forbidden string: ${rule.name}`);
      }
    }
  });

  it('contains zero dark green / military green / olive colors in v3-tiered-catalog.js and preview.html', () => {
    const portalJs = readText(PORTAL_JS_PATH);
    const previewHtml = readText(PREVIEW_HTML_PATH);

    const jsHits = findBannedDarkGreens(portalJs);
    assert.deepEqual(jsHits, [], `Banned dark/military green colors in js/v3-tiered-catalog.js: ${jsHits.join(', ')}`);

    const cssChunks = extractCssChunksFromHtml(previewHtml);
    const htmlHits = [];
    for (const chunk of cssChunks) {
      htmlHits.push(...findBannedDarkGreens(chunk));
    }
    assert.deepEqual(
      [...new Set(htmlHits)],
      [],
      `Banned dark/military green colors in preview.html CSS: ${[...new Set(htmlHits)].join(', ')}`
    );
  });

  it('contains zero opacity: 0 pre-hide declarations in preview.html and js/v3-tiered-catalog.js', () => {
    const portalJs = readText(PORTAL_JS_PATH);
    const previewHtml = readText(PREVIEW_HTML_PATH);

    const cssChunks = extractCssChunksFromHtml(previewHtml);
    const htmlHits = cssChunks.flatMap(findOpacityZeroDeclarations);
    assert.deepEqual(htmlHits, [], `Found opacity: 0 in preview.html CSS: ${htmlHits.join(' | ')}`);

    const jsHits = findOpacityZeroDeclarations(portalJs);
    assert.deepEqual(jsHits, [], `Found opacity: 0 in js/v3-tiered-catalog.js: ${jsHits.join(' | ')}`);
  });

  it('preview.html is standalone: base64-only images, zero file://, zero external scripts, <= 1 visible search input', () => {
    const previewHtml = readText(PREVIEW_HTML_PATH);

    assert.doesNotMatch(previewHtml, /file:\/\//i, 'preview.html must not contain file:// links');

    const scriptTagRe = /<script\b([^>]*)>/gi;
    let m;
    while ((m = scriptTagRe.exec(previewHtml)) !== null) {
      assert.doesNotMatch(m[1], /\bsrc\s*=/i, `preview.html must not contain external <script src>: <script ${m[1]}>`);
    }

    // Verify all inline scripts in preview.html compile cleanly
    const inlineScripts = extractInlineScripts(previewHtml);
    assert.ok(inlineScripts.length > 0, 'preview.html must contain inline scripts');
    for (const s of inlineScripts) {
      assert.doesNotThrow(
        () => new vm.Script(s.body, { filename: `preview-script-${s.index}.js` }),
        `preview.html inline <script> #${s.index} failed syntax compilation`
      );
    }

    // Strip <script> blocks before scanning static HTML markup for <img> and <input> tags
    const htmlWithoutScripts = previewHtml.replace(/<script\b[\s\S]*?<\/script>/gi, '');

    const imgTagRe = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    const badImgs = [];
    while ((m = imgTagRe.exec(htmlWithoutScripts)) !== null) {
      const src = m[1] ?? m[2] ?? m[3] ?? '';
      if (!src.startsWith('data:image/')) badImgs.push(src.slice(0, 80));
    }
    assert.deepEqual(badImgs, [], `preview.html static HTML has non-data-URI <img src>: ${badImgs.join(', ')}`);

    // Verify embedded preview data contains valid data:image/ thumb_data_uri entries and no leftover thumb_source
    const dataSandbox = createMinimalDomSandbox();
    const dataScript = inlineScripts.find((s) => s.body.includes('tieredCatalogData'));
    assert.ok(dataScript, 'preview.html must inline tieredCatalogData');
    vm.runInContext(dataScript.body, dataSandbox, { filename: 'preview-data.js', timeout: 3000 });
    const embedded = dataSandbox.window?.MotionArenaV3?.tieredCatalogData;
    assert.ok(embedded, 'embedded tieredCatalogData must load in VM');
    const badEmbeddedThumbs = [];
    let dataUriThumbCount = 0;
    for (const bucket of ['tier_s', 'tier_b']) {
      for (const item of embedded[bucket] || []) {
        if (item.thumb_source) {
          badEmbeddedThumbs.push(`${bucket}/${item.game_id}:leftover_thumb_source`);
        }
        if (item.thumb_data_uri !== undefined && item.thumb_data_uri !== null) {
          if (String(item.thumb_data_uri).startsWith('data:image/')) {
            dataUriThumbCount += 1;
          } else {
            badEmbeddedThumbs.push(`${bucket}/${item.game_id}:${String(item.thumb_data_uri).slice(0, 40)}`);
          }
        }
      }
    }
    assert.deepEqual(badEmbeddedThumbs, [], `Invalid embedded thumbs in preview.html: ${badEmbeddedThumbs.join(', ')}`);
    assert.ok(dataUriThumbCount >= 69, `Expected >= 69 real embedded data:image/ thumbs (10 vault + 59 C2), got ${dataUriThumbCount}`);

    // Verify <= 1 visible search input in static HTML AND rendered JS templates
    const countVisibleSearchInputs = (markup) => {
      const re = /<input\b([^>]*)>/gi;
      let count = 0;
      let match;
      while ((match = re.exec(markup)) !== null) {
        const attrs = match[1];
        const isSearch = /\btype\s*=\s*["']?search["']?/i.test(attrs) || /\brole\s*=\s*["']?searchbox["']?/i.test(attrs);
        const isHidden = /\bhidden\b/i.test(attrs) || /\btype\s*=\s*["']?hidden["']?/i.test(attrs);
        if (isSearch && !isHidden) count += 1;
      }
      return count;
    };
    const staticSearchInputs = countVisibleSearchInputs(htmlWithoutScripts);
    const portalJs = readText(PORTAL_JS_PATH);
    const templateSearchInputs = countVisibleSearchInputs(portalJs);
    assert.ok(
      staticSearchInputs <= 1 && templateSearchInputs <= 1 && staticSearchInputs + templateSearchInputs <= 1,
      `Expected <= 1 visible search input total, found static=${staticSearchInputs}, jsTemplate=${templateSearchInputs}`
    );

    // Also inspect JS template string occurrences for static relative img src literals
    assert.doesNotMatch(portalJs, /<img[^>]+src=["'](?!data:image\/|\$\{|' \+|" \+)[^"']+["']/i);
  });
});
