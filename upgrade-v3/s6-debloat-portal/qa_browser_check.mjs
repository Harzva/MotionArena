#!/usr/bin/env node
/**
 * QA Browser & Gate Verification Script for MotionArena Slice s6-debloat-portal.
 * Strictly read-only against product files; only writes qa_report.json and
 * full-window PNG screenshots in the QA brain artifact directory.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const PW_PATH = '<LOCAL_BIN>';
const CHROME_BIN = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { chromium } = require(PW_PATH);

const REPO_ROOT = '.';
const SLICE_DIR = path.join(REPO_ROOT, 'upgrade-v3', 's6-debloat-portal');
const PREVIEW_HTML = path.join(SLICE_DIR, 'preview.html');
const PATCH_JSON = path.join(SLICE_DIR, 'index_pageerror_patch.json');
const TEST_FILE = path.join(SLICE_DIR, 'test_debloat_portal.mjs');
const CATALOG_JSON = path.join(SLICE_DIR, 'tiered_catalog.v3.json');
const REPORT_OUT = path.join(SLICE_DIR, 'qa_report.json');
const UI_KB_BIN = '<LOCAL_BIN>';
const SCREENSHOT_DIR = process.env.QA_SCREENSHOT_DIR || '<LOCAL_AGENT_HOME>';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function runCommandCapture(cmd, args, opts = {}) {
  const startedAt = new Date().toISOString();
  try {
    const stdout = execFileSync(cmd, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 16 * 1024 * 1024,
      ...opts,
    });
    return { exit_code: 0, stdout, stderr: '', started_at: startedAt, finished_at: new Date().toISOString() };
  } catch (err) {
    return {
      exit_code: typeof err.status === 'number' ? err.status : 1,
      stdout: err.stdout ? String(err.stdout) : '',
      stderr: err.stderr ? String(err.stderr) : (err.message || ''),
      started_at: startedAt,
      finished_at: new Date().toISOString(),
    };
  }
}

function parseNodeTestSummary(output) {
  const num = (re) => {
    const m = output.match(re);
    return m ? Number(m[1]) : null;
  };
  return {
    tests: num(/^[ℹ#]\s*tests\s+(\d+)/m),
    suites: num(/^[ℹ#]\s*suites\s+(\d+)/m),
    pass: num(/^[ℹ#]\s*pass\s+(\d+)/m),
    fail: num(/^[ℹ#]\s*fail\s+(\d+)/m),
    cancelled: num(/^[ℹ#]\s*cancelled\s+(\d+)/m),
    skipped: num(/^[ℹ#]\s*skipped\s+(\d+)/m),
    todo: num(/^[ℹ#]\s*todo\s+(\d+)/m),
    duration_ms: num(/^[ℹ#]\s*duration_ms\s+([\d.]+)/m),
  };
}

function startStaticServer(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain' });
        res.end('Method Not Allowed');
        return;
      }
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let pathname;
      try {
        pathname = decodeURIComponent(reqUrl.pathname);
      } catch {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }
      if (pathname === '/') pathname = '/index.html';
      const target = path.resolve(resolvedRoot, '.' + pathname);
      if (target !== resolvedRoot && !target.startsWith(resolvedRoot + path.sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(target).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function auditViewport(page, label, viewport, screenshotPath) {
  await page.setViewportSize(viewport);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  const metrics = await page.evaluate(() => {
    const docEl = document.documentElement;
    const body = document.body;
    const portalRoot = document.querySelector('.ma-portal-root');
    const scrollWidth = Math.max(docEl.scrollWidth, body ? body.scrollWidth : 0);
    const clientWidth = docEl.clientWidth;
    const overflowPx = scrollWidth - clientWidth;

    const imgs = Array.from(document.querySelectorAll('img'));
    const imgAudit = {
      total: imgs.length,
      data_uri_ok: 0,
      broken: [],
      non_data_uri: [],
    };
    for (const img of imgs) {
      const src = img.getAttribute('src') || '';
      const isData = src.startsWith('data:image/');
      const ok = isData && img.complete && img.naturalWidth > 0;
      if (!isData) imgAudit.non_data_uri.push(src.slice(0, 80));
      if (ok) imgAudit.data_uri_ok += 1;
      else imgAudit.broken.push({ alt: img.alt || '', src_prefix: src.slice(0, 60), complete: img.complete, naturalWidth: img.naturalWidth });
    }

    const searchCandidates = Array.from(document.querySelectorAll('input')).filter((el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      const role = (el.getAttribute('role') || '').toLowerCase();
      const ph = (el.getAttribute('placeholder') || '').toLowerCase();
      const aria = (el.getAttribute('aria-label') || '').toLowerCase();
      const id = (el.id || '').toLowerCase();
      return type === 'search' || role === 'searchbox' || /search|搜索|查找|筛选/.test(ph + ' ' + aria + ' ' + id);
    });

    const theme = (portalRoot && portalRoot.getAttribute('data-theme')) ||
      docEl.getAttribute('data-theme') ||
      (body && body.getAttribute('data-theme')) ||
      'unset';
    const rootBg = window.getComputedStyle(portalRoot || body || docEl).backgroundColor;
    const rootColor = window.getComputedStyle(portalRoot || body || docEl).color;

    function parseRgb(str) {
      const m = str && str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return null;
      const a = m[4] === undefined ? 1 : Number(m[4]);
      if (a < 0.1) return null;
      return [Number(m[1]), Number(m[2]), Number(m[3])];
    }
    function rgbToHsl(r, g, b) {
      r /= 255; g /= 255; b /= 255;
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      let h = 0, s = 0;
      const l = (max + min) / 2;
      if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
          case r: h = ((g - b) / d + (g < b ? 6 : 0)) * 60; break;
          case g: h = ((b - r) / d + 2) * 60; break;
          case b: h = ((r - g) / d + 4) * 60; break;
        }
      }
      return [h, s, l];
    }
    const darkGreens = [];
    for (const el of Array.from((portalRoot || document).querySelectorAll('*'))) {
      if (el.closest('#maLedgerDrawer[hidden]') || el.closest('#maActionSheet[hidden]')) continue;
      const cs = window.getComputedStyle(el);
      for (const prop of ['backgroundColor', 'color', 'borderTopColor']) {
        const rgb = parseRgb(cs[prop]);
        if (!rgb) continue;
        const [h, s, l] = rgbToHsl(...rgb);
        if (h >= 65 && h <= 165 && s > 0.15 && l < 0.35 && l > 0.03) {
          darkGreens.push({ tag: el.tagName, cls: String(el.className || '').slice(0, 40), prop, value: cs[prop], hsl: [Math.round(h), +s.toFixed(2), +l.toFixed(2)] });
          if (darkGreens.length >= 10) break;
        }
      }
      if (darkGreens.length >= 10) break;
    }

    return {
      theme,
      surface_bg: rootBg,
      body_color: rootColor,
      scrollWidth,
      clientWidth,
      overflow_px: overflowPx,
      overflow_ok: overflowPx <= 1,
      images: imgAudit,
      visible_search_inputs: searchCandidates.length,
      dark_green_hits: darkGreens,
      text_length: (body && body.innerText ? body.innerText.length : 0),
    };
  });

  if (screenshotPath) {
    await page.screenshot({ path: screenshotPath, fullPage: false, animations: 'allow' });
  }
  return { label, viewport, screenshot: screenshotPath || null, ...metrics };
}

async function runInteractiveChecks(page, catalogSummary) {
  const checks = {
    tier_s_5_actions: null,
    parent_engine_preset_switch: null,
    live_search_filter: null,
    tier_b_expand: null,
    tier_d_ledger_and_jump: null,
    theme_toggle: null,
  };

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    const api = window.MotionArenaV3 && window.MotionArenaV3.tieredCatalog;
    if (api && typeof api.toggleTheme === 'function') api.toggleTheme('light');
  });
  await page.waitForTimeout(200);

  // 1. Click each of the 5 action buttons on the first Tier-S card
  checks.tier_s_5_actions = await page.evaluate(() => {
    const card = document.querySelector('#maTierSSection .ma-card[data-game-id]');
    if (!card) return { ok: false, reason: 'No Tier-S card found' };
    const gameId = card.getAttribute('data-game-id');
    const buttons = Array.from(card.querySelectorAll('.ma-card-actions button[data-ma-action="launch"]'));
    const clicked = [];
    for (const btn of buttons) {
      const kind = btn.getAttribute('data-kind') || '';
      const label = (btn.textContent || '').trim();
      const expectedUrl = btn.getAttribute('data-url') || '';
      btn.click();
      const sheet = document.querySelector('#maActionSheet');
      const sheetHidden = !sheet || sheet.hasAttribute('hidden');
      const sheetUrl = sheet?.querySelector('.ma-sheet-url')?.textContent?.trim() || '';
      const sheetTitle = sheet?.querySelector('.ma-sheet-title')?.textContent?.trim() || '';
      clicked.push({
        kind,
        label,
        sheet_visible: !sheetHidden && Boolean(sheet && sheet.getBoundingClientRect().width > 0),
        url_matches: sheetUrl === expectedUrl,
        sheet_title: sheetTitle.slice(0, 60),
        sheet_url: sheetUrl.slice(0, 120),
      });
    }
    const closeBtn = document.querySelector('[data-ma-action="close-sheet"]');
    if (closeBtn) closeBtn.click();
    return {
      ok: clicked.length === 5 && clicked.every((c) => c.sheet_visible && c.url_matches),
      card_game_id: gameId,
      button_count: buttons.length,
      clicked,
    };
  });

  // 2. Switch presets in a parent engine picker (re-query card after renderFull!)
  checks.parent_engine_preset_switch = await page.evaluate(() => {
    const api = window.MotionArenaV3 && window.MotionArenaV3.tieredCatalog;
    const selects = Array.from(document.querySelectorAll('select.ma-engine-select[data-ma-select-engine]'));
    const sel = selects.find((s) => s.options && s.options.length >= 2);
    if (!sel) return { ok: false, reason: 'No parent engine preset <select> with >=2 options found' };
    const engineId = sel.getAttribute('data-ma-select-engine');
    const beforeVal = sel.value;
    const beforeQuery = document.querySelector(`#ma-engine-${engineId} .ma-engine-query`)?.textContent?.trim() || '';
    const beforeVariant = document.querySelector(`#ma-engine-${engineId} .ma-engine-variant-name`)?.textContent?.trim() || '';
    const nextIdx = sel.selectedIndex === 0 ? 1 : 0;
    const expectedNextVal = sel.options[nextIdx].value;
    sel.selectedIndex = nextIdx;
    sel.dispatchEvent(new Event('change', { bubbles: true }));

    // Re-query fresh DOM after renderFull()
    const freshSel = document.querySelector(`select.ma-engine-select[data-ma-select-engine="${engineId}"]`);
    const freshQuery = document.querySelector(`#ma-engine-${engineId} .ma-engine-query`)?.textContent?.trim() || '';
    const freshVariant = document.querySelector(`#ma-engine-${engineId} .ma-engine-variant-name`)?.textContent?.trim() || '';
    const freshLaunchUrl = document.querySelector(`#ma-engine-${engineId} button[data-kind="preset"]`)?.getAttribute('data-url') || '';
    const stateAfter = api && typeof api.getState === 'function' ? api.getState() : null;
    return {
      ok: Boolean(freshSel) && freshSel.value === expectedNextVal && beforeVal !== freshSel.value && beforeQuery !== freshQuery && beforeVariant !== freshVariant && freshLaunchUrl.length > 0,
      engine_selects_count: selects.length,
      engine_id: engineId,
      before_preset: beforeVal,
      after_preset: freshSel ? freshSel.value : null,
      before_variant: beforeVariant,
      after_variant: freshVariant,
      before_query: beforeQuery,
      after_query: freshQuery,
      after_launch_url: freshLaunchUrl,
      state_matches: stateAfter?.selectedPresets?.[engineId] === expectedNextVal,
    };
  });

  // 3. Single visible search input live filtering across all tiers
  const searchInput = page.locator('#maGlobalSearchInput');
  if (await searchInput.count() > 0) {
    const before = await page.evaluate(() => ({
      tier_s: document.querySelectorAll('#maTierSSection .ma-card[data-game-id]').length,
      engines: document.querySelectorAll('#maEnginesSection .ma-engine-card').length,
      tier_b: document.querySelectorAll('#maTierBDetails .ma-b-card').length,
    }));
    await searchInput.fill('doudizhu');
    await page.waitForTimeout(200);
    const filtered = await page.evaluate(() => ({
      tier_s: document.querySelectorAll('#maTierSSection .ma-card[data-game-id]').length,
      engines: document.querySelectorAll('#maEnginesSection .ma-engine-card').length,
      banner: document.querySelector('.ma-search-hits')?.innerText?.replace(/\s+/g, ' ').trim() || '',
      stat: document.querySelector('.ma-search-stat')?.textContent?.trim() || '',
      has_doudizhu: /doudizhu|斗地主/i.test(document.querySelector('#maTierSSection')?.innerText || ''),
    }));
    await searchInput.fill('zzzz_no_match_99999');
    await page.waitForTimeout(200);
    const emptyState = await page.evaluate(() => ({
      tier_s: document.querySelectorAll('#maTierSSection .ma-card[data-game-id]').length,
      engines: document.querySelectorAll('#maEnginesSection .ma-engine-card').length,
      stat: document.querySelector('.ma-search-stat')?.textContent?.trim() || '',
      empty_notice: /未找到匹配/.test(document.body.innerText),
    }));
    await searchInput.fill('');
    await page.waitForTimeout(200);
    const restored = await page.evaluate(() => ({
      tier_s: document.querySelectorAll('#maTierSSection .ma-card[data-game-id]').length,
      engines: document.querySelectorAll('#maEnginesSection .ma-engine-card').length,
    }));
    checks.live_search_filter = {
      ok: before.tier_s > filtered.tier_s && filtered.tier_s >= 1 && filtered.has_doudizhu && emptyState.tier_s === 0 && emptyState.engines === 0 && emptyState.empty_notice && restored.tier_s === before.tier_s && restored.engines === before.engines,
      before,
      filtered_doudizhu: filtered,
      filtered_empty: emptyState,
      restored,
    };
  } else {
    checks.live_search_filter = { ok: false, reason: '#maGlobalSearchInput not found' };
  }

  // 4. Expand Tier-B「10s 盲测馆」and confirm 80-120 items render
  checks.tier_b_expand = await page.evaluate(() => {
    const details = document.querySelector('#maTierBDetails');
    const summary = document.querySelector('#maTierBHeading');
    if (!details || !summary) return { ok: false, reason: 'Tier-B details/summary not found' };
    const initiallyOpen = Boolean(details.open);
    if (!details.open) summary.click();
    const items = document.querySelectorAll('#maTierBDetails .ma-b-card[data-tier-b-id]');
    const brokenImgs = Array.from(document.querySelectorAll('#maTierBDetails img')).filter((img) => !(img.getAttribute('src') || '').startsWith('data:image/') || !img.complete || img.naturalWidth <= 0).length;
    return {
      ok: !initiallyOpen && details.open && items.length >= 80 && items.length <= 120 && brokenImgs === 0,
      initially_open: initiallyOpen,
      expanded_open: details.open,
      rendered_item_count: items.length,
      broken_images_in_tier_b: brokenImgs,
    };
  });

  // 5. Toggle Light <-> Dark theme cleanly (checking .ma-portal-root)
  checks.theme_toggle = await page.evaluate(() => {
    const root = document.querySelector('.ma-portal-root');
    const btn = document.querySelector('.ma-sidebar .ma-theme-btn') || document.querySelector('[data-ma-action="toggle-theme"]');
    const snap = () => ({
      theme: document.querySelector('.ma-portal-root')?.getAttribute('data-theme') || 'unset',
      bg: window.getComputedStyle(document.querySelector('.ma-portal-root')).backgroundColor,
    });
    const before = snap();
    if (btn) btn.click();
    const dark = snap();
    const btn2 = document.querySelector('.ma-sidebar .ma-theme-btn') || document.querySelector('[data-ma-action="toggle-theme"]');
    if (btn2) btn2.click();
    const restored = snap();
    return {
      ok: Boolean(root && btn) && before.theme === 'light' && dark.theme === 'dark' && restored.theme === 'light' && before.bg !== dark.bg && before.bg === restored.bg,
      before,
      after_dark: dark,
      after_restored: restored,
    };
  });

  // 6. Open Tier-D Audit Ledger drawer, confirm >= 300 entries, screenshot, click jump link
  const ledgerOpened = await page.evaluate(() => {
    const openBtn = document.querySelector('[data-ma-action="open-ledger"]');
    if (openBtn) openBtn.click();
    let drawer = document.querySelector('#maLedgerDrawer');
    const totalAttr = Number(drawer?.getAttribute('data-total-count') || 0);
    const pagedRows = document.querySelectorAll('#maLedgerDrawer .ma-ledger-table tbody tr[data-ledger-id]').length;
    const toggleAllBtn = document.querySelector('[data-ma-action="ledger-toggle-all"]');
    if (toggleAllBtn) toggleAllBtn.click();
    const allRowsCount = document.querySelectorAll('#maLedgerDrawer .ma-ledger-table tbody tr[data-ledger-id]').length;
    // Restore paged view for crisp screenshot (re-query drawer after renderFull!)
    const restoreBtn = document.querySelector('[data-ma-action="ledger-toggle-all"]');
    if (restoreBtn) restoreBtn.click();
    drawer = document.querySelector('#maLedgerDrawer');
    const jumpBtns = document.querySelectorAll('#maLedgerDrawer [data-ma-action="jump-engine-preset"]');
    return {
      drawer_found: Boolean(drawer),
      drawer_visible: Boolean(drawer && !drawer.hasAttribute('hidden') && drawer.getBoundingClientRect().width > 0),
      total_attr: totalAttr,
      paged_rows: pagedRows,
      all_expanded_rows: allRowsCount,
      visible_jump_buttons: jumpBtns.length,
    };
  });

  await page.waitForTimeout(300);
  const ledgerShot = path.join(SCREENSHOT_DIR, 'preview_1440x900_ledger_open.png');
  await page.screenshot({ path: ledgerShot, fullPage: false, animations: 'allow' });

  const jumpResult = await page.evaluate(() => {
    const api = window.MotionArenaV3 && window.MotionArenaV3.tieredCatalog;
    // Ensure folded filter tab is active so a folded reskin row is guaranteed visible
    const foldedTab = document.querySelector('#maLedgerDrawer [data-ma-action="ledger-reason"][data-reason="folded_reskin_preset"]');
    if (foldedTab) foldedTab.click();
    const jumpBtn = document.querySelector('#maLedgerDrawer [data-ma-action="jump-engine-preset"]');
    if (!jumpBtn) return { ok: false, reason: 'No jump-engine-preset button found in folded_reskin_preset filter' };
    const targetEngine = jumpBtn.getAttribute('data-engine-id');
    const targetPreset = jumpBtn.getAttribute('data-preset-id');
    jumpBtn.click();

    const drawer = document.querySelector('#maLedgerDrawer');
    const drawerClosed = !drawer || drawer.hasAttribute('hidden');
    const sel = document.querySelector(`select.ma-engine-select[data-ma-select-engine="${targetEngine}"]`);
    const card = document.querySelector(`#ma-engine-${targetEngine}`);
    const sheet = document.querySelector('#maActionSheet');
    const state = api && typeof api.getState === 'function' ? api.getState() : null;
    return {
      ok: drawerClosed && Boolean(sel) && sel.value === targetPreset && Boolean(card?.classList.contains('ma-engine-highlight')) && Boolean(sheet && !sheet.hasAttribute('hidden')),
      target_engine_id: targetEngine,
      target_preset_id: targetPreset,
      drawer_closed_after: drawerClosed,
      select_value_after: sel ? sel.value : null,
      engine_highlighted: Boolean(card?.classList.contains('ma-engine-highlight')),
      sheet_visible_after: Boolean(sheet && !sheet.hasAttribute('hidden')),
      state_selected_preset: state?.selectedPresets?.[targetEngine] || null,
    };
  });

  // Cleanly close action sheet after jump test
  await page.evaluate(() => {
    const closeBtn = document.querySelector('[data-ma-action="close-sheet"]');
    if (closeBtn) closeBtn.click();
  });

  checks.tier_d_ledger_and_jump = {
    ...ledgerOpened,
    expected_tier_d: catalogSummary?.tier_d ?? null,
    ledger_count_ok: ledgerOpened.total_attr >= 300 && ledgerOpened.all_expanded_rows >= 300,
    ledger_screenshot: ledgerShot,
    jump_to_preset: jumpResult,
    ok: ledgerOpened.drawer_visible && ledgerOpened.total_attr >= 300 && ledgerOpened.all_expanded_rows >= 300 && jumpResult.ok,
  };

  return checks;
}

async function verifyIndexPatchReadOnly(browser) {
  const indexPath = path.join(REPO_ROOT, 'index.html');
  const shaBefore = sha256File(indexPath);
  const patchSpec = JSON.parse(fs.readFileSync(PATCH_JSON, 'utf8'));
  const srv = await startStaticServer(REPO_ROOT);

  async function loadOnce(applyPatch) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    let patchAppliedInfo = null;

    page.on('pageerror', (err) => {
      pageErrors.push({ name: err.name, message: err.message, stack_top: String(err.stack || '').split('\n').slice(0, 4).join('\n') });
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 300));
    });

    if (applyPatch) {
      await page.route('**/index.html', async (route) => {
        const rawHtml = fs.readFileSync(indexPath, 'utf8');
        let patched = rawHtml;
        const applied = [];
        for (const p of patchSpec.patches || []) {
          const parts = patched.split(p.target);
          const count = parts.length - 1;
          if (count !== 1) {
            throw new Error(`Patch ${p.id} matched ${count} times (expected 1)`);
          }
          patched = patched.replace(p.target, () => p.replacement);
          applied.push({ id: p.id, match_count: count });
        }
        patchAppliedInfo = { applied, orig_bytes: Buffer.byteLength(rawHtml, 'utf8'), patched_bytes: Buffer.byteLength(patched, 'utf8') };
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: patched });
      });
    }

    await page.goto(`${srv.baseUrl}/index.html`, { waitUntil: 'load', timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(800);
    const loadErrorCount = pageErrors.length;

    const h5ClickInfo = await page.evaluate(() => {
      const btn = document.querySelector('#worldRibbon button[data-eng="h5"]') ||
        Array.from(document.querySelectorAll('button')).find((b) => b.getAttribute('data-eng') === 'h5');
      if (!btn) return { found: false, clicked: false };
      btn.click();
      return { found: true, clicked: true, label: (btn.textContent || '').trim().slice(0, 40) };
    });
    await page.waitForTimeout(1000);

    const directProbe = await page.evaluate(() => {
      const out = { drawArcadeWorld: 'not_global', drawTankWorld: 'not_global' };
      try {
        if (typeof drawArcadeWorld === 'function') {
          drawArcadeWorld(400);
          out.drawArcadeWorld = 'ok';
        }
      } catch (e) {
        out.drawArcadeWorld = `${e.name}: ${e.message}`;
      }
      try {
        if (typeof drawTankWorld === 'function') {
          drawTankWorld(400);
          out.drawTankWorld = 'ok';
        }
      } catch (e) {
        out.drawTankWorld = `${e.name}: ${e.message}`;
      }
      return out;
    });

    await context.close();
    return { pageErrors, loadErrorCount, h5ClickInfo, directProbe, consoleErrors, patchAppliedInfo };
  }

  try {
    const baseline = await loadOnce(false);
    const patched = await loadOnce(true);
    const shaAfter = sha256File(indexPath);
    const targetMsg = "Cannot read properties of undefined (reading '0')";
    const baselineHasTarget = baseline.pageErrors.some((e) => e.message.includes(targetMsg)) ||
      String(baseline.directProbe.drawArcadeWorld).includes(targetMsg);
    const patchedHasTarget = patched.pageErrors.some((e) => e.message.includes(targetMsg)) ||
      String(patched.directProbe.drawArcadeWorld).includes(targetMsg) ||
      String(patched.directProbe.drawTankWorld).includes(targetMsg);
    return {
      ok: baselineHasTarget && !patchedHasTarget && shaBefore === shaAfter && shaBefore === patchSpec.target_sha256,
      index_sha256_before: shaBefore,
      index_sha256_after: shaAfter,
      index_untouched: shaBefore === shaAfter,
      patch_target_sha256_match: shaBefore === patchSpec.target_sha256,
      trigger: 'Click #worldRibbon button[data-eng="h5"] + direct grid-less drawArcadeWorld/drawTankWorld probe',
      baseline_load_errors: baseline.loadErrorCount,
      baseline_h5_click: baseline.h5ClickInfo,
      baseline_direct_probe: baseline.directProbe,
      baseline_has_target_error: baselineHasTarget,
      patched_load_errors: patched.loadErrorCount,
      patched_h5_click: patched.h5ClickInfo,
      patched_direct_probe: patched.directProbe,
      patched_has_target_error: patchedHasTarget,
      baseline_pageerrors: baseline.pageErrors,
      baseline_console_errors_count: baseline.consoleErrors.length,
      baseline_console_errors_sample: baseline.consoleErrors.slice(0, 5),
      patched_pageerrors: patched.pageErrors,
      patched_console_errors_count: patched.consoleErrors.length,
      patched_console_errors_sample: patched.consoleErrors.slice(0, 5),
      patch_applied_info: patched.patchAppliedInfo,
    };
  } finally {
    await new Promise((r) => srv.server.close(r));
  }
}

async function main() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const report = {
    schema: 'motionarena.s6_qa_report.v1',
    slice: 's6-debloat-portal',
    timestamp: new Date().toISOString(),
    node_test: null,
    ui_kb_audit: null,
    standalone_file_url_qa: null,
    index_patch_verification: null,
    screenshots: [],
    all_gates_passed: false,
  };

  // Gate 1: node --test
  const nt = runCommandCapture(process.execPath, ['--test', TEST_FILE]);
  report.node_test = {
    command: `node --test ${TEST_FILE}`,
    exit_code: nt.exit_code,
    summary: parseNodeTestSummary(nt.stdout + '\n' + nt.stderr),
    stdout_tail: (nt.stdout + '\n' + nt.stderr).trim().split('\n').slice(-25).join('\n'),
  };

  // Gate 2: ui-kb audit --url preview.html --style-advisory
  const uikbText = runCommandCapture(UI_KB_BIN, ['audit', '--url', PREVIEW_HTML, '--style-advisory']);
  const uikbJson = runCommandCapture(UI_KB_BIN, ['audit', '--url', PREVIEW_HTML, '--style-advisory', '--json']);
  let uikbParsed = null;
  try { uikbParsed = JSON.parse(uikbJson.stdout); } catch { uikbParsed = null; }
  report.ui_kb_audit = {
    command: `${UI_KB_BIN} audit --url ${PREVIEW_HTML} --style-advisory`,
    exit_code: uikbText.exit_code,
    json_exit_code: uikbJson.exit_code,
    summary_text: uikbText.stdout.trim().slice(0, 4000),
    stderr_text: uikbText.stderr.trim().slice(0, 1000),
    parsed: uikbParsed,
  };

  const catalog = JSON.parse(fs.readFileSync(CATALOG_JSON, 'utf8'));

  // Gate 3: Standalone empty-dir file:// check + screenshots + interactive tests
  const isolatedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-s6-isolated-preview-'));
  const isolatedPreview = path.join(isolatedDir, 'preview.html');
  fs.copyFileSync(PREVIEW_HTML, isolatedPreview);
  const isolatedUrl = pathToFileURL(isolatedPreview).href;

  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      executablePath: CHROME_BIN,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (err) => pageErrors.push({ name: err.name, message: err.message }));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 300));
    });

    await page.goto(isolatedUrl, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(500);

    const viewports = [];
    const shot1440Light = path.join(SCREENSHOT_DIR, 'preview_1440x900_light.png');
    viewports.push(await auditViewport(page, '1440x900_light', { width: 1440, height: 900 }, shot1440Light));

    await page.evaluate(() => {
      const api = window.MotionArenaV3 && window.MotionArenaV3.tieredCatalog;
      if (api && typeof api.toggleTheme === 'function') {
        api.toggleTheme('dark');
        return;
      }
      const btn = document.querySelector('[data-ma-action="toggle-theme"]');
      if (btn) btn.click();
    });
    const shot1440Dark = path.join(SCREENSHOT_DIR, 'preview_1440x900_dark.png');
    viewports.push(await auditViewport(page, '1440x900_dark', { width: 1440, height: 900 }, shot1440Dark));

    await page.evaluate(() => {
      const api = window.MotionArenaV3 && window.MotionArenaV3.tieredCatalog;
      if (api && typeof api.toggleTheme === 'function') {
        api.toggleTheme('light');
        return;
      }
      const btn = document.querySelector('[data-ma-action="toggle-theme"]');
      if (btn) btn.click();
    });

    const shot768 = path.join(SCREENSHOT_DIR, 'preview_768x900_light.png');
    viewports.push(await auditViewport(page, '768x900_light', { width: 768, height: 900 }, shot768));

    const shot390 = path.join(SCREENSHOT_DIR, 'preview_390x844_light.png');
    viewports.push(await auditViewport(page, '390x844_light', { width: 390, height: 844 }, shot390));

    const shot320 = path.join(SCREENSHOT_DIR, 'preview_320x568_light.png');
    viewports.push(await auditViewport(page, '320x568_light', { width: 320, height: 568 }, shot320));

    const interactive = await runInteractiveChecks(page, catalog.summary);
    await context.close();

    const allViewportsOk = viewports.every((v) =>
      v.overflow_ok &&
      v.images.broken.length === 0 &&
      v.images.non_data_uri.length === 0 &&
      v.visible_search_inputs <= 1 &&
      v.dark_green_hits.length === 0
    );
    const allInteractiveOk = Object.values(interactive).every((c) => c && c.ok === true);

    report.standalone_file_url_qa = {
      ok: pageErrors.length === 0 && consoleErrors.length === 0 && allViewportsOk && allInteractiveOk,
      isolated_temp_dir_files: fs.readdirSync(isolatedDir),
      isolated_preview_bytes: fs.statSync(isolatedPreview).size,
      page_errors: pageErrors,
      console_errors: consoleErrors,
      viewports,
      interactive,
    };

    report.screenshots = [
      shot1440Light,
      shot1440Dark,
      shot768,
      shot390,
      shot320,
      interactive.tier_d_ledger_and_jump?.ledger_screenshot || null,
    ].filter(Boolean);

    // Gate 4: Patched index.html read-only Playwright verification
    report.index_patch_verification = await verifyIndexPatchReadOnly(browser);
  } finally {
    if (browser) await browser.close();
    fs.rmSync(isolatedDir, { recursive: true, force: true });
  }

  report.all_gates_passed = Boolean(
    report.node_test.exit_code === 0 &&
    report.ui_kb_audit.exit_code === 0 &&
    report.standalone_file_url_qa.ok &&
    report.index_patch_verification.ok
  );

  fs.writeFileSync(REPORT_OUT, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({
    all_gates_passed: report.all_gates_passed,
    node_test_exit: report.node_test.exit_code,
    node_test_summary: report.node_test.summary,
    ui_kb_exit: report.ui_kb_audit.exit_code,
    standalone_ok: report.standalone_file_url_qa.ok,
    index_patch_ok: report.index_patch_verification.ok,
    report_out: REPORT_OUT,
  }, null, 2));
  process.exit(report.all_gates_passed ? 0 : 1);
}

main().catch((err) => {
  console.error('qa_browser_check failed:', err);
  process.exit(2);
});
