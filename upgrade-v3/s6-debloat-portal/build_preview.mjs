#!/usr/bin/env node
/**
 * Build standalone single-file preview.html for MotionArena v3 Tiered Catalog Portal.
 * Inlines CSS/JS, tiered_catalog.v3.json, and real on-disk thumbnails (compressed JPEG data URIs
 * via Python PIL, plus crisp SVG data URIs only when no real screenshot exists on disk).
 * ZERO relative src=, ZERO file:// links, ZERO external <script src=...>.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const VAULT_ROOT = './local-vault';

const CATALOG_PATH = path.join(__dirname, 'tiered_catalog.v3.json');
const PORTAL_JS_PATH = path.join(REPO_ROOT, 'js', 'v3-tiered-catalog.js');
const OUTPUT_HTML_PATH = path.join(__dirname, 'preview.html');

function existsFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function resolveOnDiskThumb(entry) {
  const candidates = [];
  const rawSource = entry.thumb_source || '';
  const thumbUrl = entry.thumb_url || '';
  const id = entry.game_id || entry.id || '';

  if (rawSource && path.isAbsolute(rawSource)) {
    candidates.push(rawSource);
  } else if (rawSource) {
    candidates.push(path.join(REPO_ROOT, rawSource));
    candidates.push(path.join(VAULT_ROOT, rawSource));
  }

  // Known vault screenshots mapping
  if (id) {
    const cleanId = id.replace(/^nas-/, '');
    candidates.push(path.join(VAULT_ROOT, 'catalog', 'screenshots', `${id}.png`));
    candidates.push(path.join(VAULT_ROOT, 'catalog', 'screenshots', `${cleanId}.png`));
    candidates.push(path.join(VAULT_ROOT, 'catalog', 'screenshots', `${id}.jpg`));
    candidates.push(path.join(VAULT_ROOT, 'catalog', 'screenshots', `${cleanId}.jpg`));
    // Known C2 H5 thumbs
    for (const ext of ['.jpg', '.png', '.webp', '.jpeg']) {
      candidates.push(path.join(REPO_ROOT, 'h5-games', 'thumbs', `${id}${ext}`));
    }
  }

  // From relative thumb_url
  if (thumbUrl && !thumbUrl.startsWith('data:')) {
    const stripped = thumbUrl.replace(/^\/+/, '');
    candidates.push(path.join(REPO_ROOT, stripped));
    if (stripped.startsWith('vault-thumbs/')) {
      const fn = stripped.slice('vault-thumbs/'.length);
      const base = fn.replace(/\.[a-z0-9]+$/i, '');
      candidates.push(path.join(VAULT_ROOT, 'catalog', 'screenshots', `${base}.png`));
      candidates.push(path.join(VAULT_ROOT, 'catalog', 'screenshots', `${base}.jpg`));
      candidates.push(path.join(VAULT_ROOT, 'catalog', 'screenshots', fn));
    }
  }

  for (const c of candidates) {
    if (existsFile(c)) return c;
  }
  return null;
}

function batchCompressToDataUris(filePaths, maxW, maxH, quality) {
  if (filePaths.length === 0) return {};
  const unique = [...new Set(filePaths)];
  const py = `
import sys, json, io, base64
from PIL import Image

cfg = json.loads(sys.stdin.read())
paths = cfg["paths"]
max_w = cfg["max_w"]
max_h = cfg["max_h"]
quality = cfg["quality"]
out = {}
for p in paths:
    try:
        with Image.open(p) as im:
            im = im.convert("RGB")
            # Cover-crop to clean 16:10 frame so thumbnails match card aspect cleanly
            target_ratio = max_w / float(max_h)
            w, h = im.size
            if w > 0 and h > 0:
                cur_ratio = w / float(h)
                if cur_ratio > target_ratio:
                    new_w = int(h * target_ratio)
                    left = (w - new_w) // 2
                    im = im.crop((left, 0, left + new_w, h))
                elif cur_ratio < target_ratio:
                    new_h = int(w / target_ratio)
                    top = max(0, (h - new_h) // 3)
                    im = im.crop((0, top, w, min(h, top + new_h)))
            im = im.resize((max_w, max_h), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            im.save(buf, format="JPEG", quality=quality, optimize=True)
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            out[p] = "data:image/jpeg;base64," + b64
    except Exception:
        out[p] = None
sys.stdout.write(json.dumps(out))
`;
  const raw = execFileSync('python3', ['-c', py], {
    input: JSON.stringify({ paths: unique, max_w: maxW, max_h: maxH, quality }),
    maxBuffer: 64 * 1024 * 1024,
    encoding: 'utf8'
  });
  return JSON.parse(raw);
}

function escapeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function scrubPrivatePathsFromCatalog(obj) {
  // Never emit host filesystem paths in preview.html!
  const clone = JSON.parse(JSON.stringify(obj));
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if ('thumb_source' in node) {
      delete node.thumb_source;
    }
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (typeof v === 'string' && (v.includes('/Users/') || v.includes('/Volumes/'))) {
        delete node[k];
      } else {
        walk(v);
      }
    }
  };
  walk(clone);
  return clone;
}

function main() {
  if (!existsFile(CATALOG_PATH)) {
    throw new Error(`Missing catalog JSON: ${CATALOG_PATH}`);
  }
  if (!existsFile(PORTAL_JS_PATH)) {
    throw new Error(`Missing portal JS: ${PORTAL_JS_PATH}`);
  }

  const catalogRaw = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const portalJs = fs.readFileSync(PORTAL_JS_PATH, 'utf8');

  // Map real thumbnails for Tier-S (higher resolution 400x250) and Tier-B (compact 240x150)
  const tierSPaths = [];
  const tierSMap = new Map();
  for (const g of catalogRaw.tier_s || []) {
    const p = resolveOnDiskThumb(g);
    if (p) {
      tierSPaths.push(p);
      tierSMap.set(g.game_id || g.id, p);
    }
  }

  const tierBPaths = [];
  const tierBMap = new Map();
  for (const g of catalogRaw.tier_b || []) {
    const p = resolveOnDiskThumb(g);
    if (p) {
      tierBPaths.push(p);
      tierBMap.set(g.game_id || g.id, p);
    }
  }

  const tierSUris = batchCompressToDataUris(tierSPaths, 400, 250, 74);
  const tierBUris = batchCompressToDataUris(tierBPaths, 240, 150, 62);

  let tierSRealCount = 0;
  let tierBRealCount = 0;
  const catalog = scrubPrivatePathsFromCatalog(catalogRaw);

  for (const g of catalog.tier_s || []) {
    const p = tierSMap.get(g.game_id || g.id);
    if (p && tierSUris[p]) {
      g.thumb_data_uri = tierSUris[p];
      tierSRealCount++;
    }
  }
  for (const g of catalog.tier_b || []) {
    const p = tierBMap.get(g.game_id || g.id);
    if (p && tierBUris[p]) {
      g.thumb_data_uri = tierBUris[p];
      tierBRealCount++;
    }
  }

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>MotionArena v3 · 分层游戏资产总台</title>
  <style>
    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
      color: #4E5052;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", system-ui, sans-serif;
    }
    .ma-noscript {
      padding: 24px;
      max-width: 720px;
      margin: 40px auto;
      background: #F9F9F9;
      border-radius: 8px;
      color: #202123;
      line-height: 1.6;
    }
  </style>
</head>
<body>
  <div id="maPortalMount">
    <noscript>
      <div class="ma-noscript">
        <h1>MotionArena v3 · 分层游戏资产总台</h1>
        <p>请启用脚本以浏览分层目录、10 大母引擎预设与冷库审计台账。</p>
      </div>
    </noscript>
  </div>
  <script>
window.MotionArenaV3 = window.MotionArenaV3 || {};
window.MotionArenaV3.tieredCatalogData = ${escapeJsonForScript(catalog)};
  </script>
  <script>
${portalJs.replace(/<\/script/gi, '<\\/script')}
  </script>
  <script>
(function () {
  var el = document.getElementById('maPortalMount');
  if (window.MotionArenaV3 && window.MotionArenaV3.tieredCatalog && el) {
    window.MotionArenaV3.tieredCatalog.mount(el, { theme: 'light', activeTier: 'all' });
  }
})();
  </script>
</body>
</html>
`;

  fs.writeFileSync(OUTPUT_HTML_PATH, html, 'utf8');
  const bytes = fs.statSync(OUTPUT_HTML_PATH).size;
  console.log(JSON.stringify({
    output: 'upgrade-v3/s6-debloat-portal/preview.html',
    bytes,
    mb: Number((bytes / 1024 / 1024).toFixed(2)),
    tier_s_total: (catalog.tier_s || []).length,
    tier_s_real_thumbs: tierSRealCount,
    tier_s_svg_fallback: (catalog.tier_s || []).length - tierSRealCount,
    tier_b_total: (catalog.tier_b || []).length,
    tier_b_real_thumbs: tierBRealCount,
    tier_b_svg_fallback: (catalog.tier_b || []).length - tierBRealCount,
    parent_engines: (catalog.parent_engines || []).length,
    tier_d_total: (catalog.tier_d || []).length
  }, null, 2));
}

main();
