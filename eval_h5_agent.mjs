#!/usr/bin/env node
/**
 * MotionArena H5 Construct 2 Standard Agent Protocol Evaluator (`motionarena.obs.v8`)
 * Drives ANY of the 60 integrated Construct 2 H5 games (`h5-01` .. `h5-60`) through the
 * unified `window.MotionArena` browser SDK (`configureEval` -> `waitForH5Ready` ->
 * `getObservation` -> `stepAgentAsync` -> `exportTracesJsonl`).
 *
 * Usage:
 *   node eval_h5_agent.mjs --games h5-01,h5-03,h5-05,h5-09,h5-17,h5-40
 *   node eval_h5_agent.mjs --all   # smoke-verify all 60 H5 games
 */

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const REPO_ROOT = path.dirname(new URL(import.meta.url).pathname);

function loadPlaywright() {
  const cands = [
    process.env.PLAYWRIGHT_PATH,
    'playwright-core',
    'playwright'
  ].filter(Boolean);
  for (const p of cands) {
    try { return require(p); } catch (_) {}
  }
  throw new Error('playwright-core not found (install playwright-core or set PLAYWRIGHT_PATH)');
}

const { chromium } = loadPlaywright();

const ARGV = process.argv.slice(2);
const RUN_ALL = ARGV.includes('--all');
const gIdx = ARGV.indexOf('--games');
const TARGET_GAMES = RUN_ALL
  ? Array.from({ length: 60 }, (_, i) => `h5-${String(i + 1).padStart(2, '0')}`)
  : (gIdx >= 0 && ARGV[gIdx + 1]
    ? ARGV[gIdx + 1].split(',').map(s => s.trim()).filter(Boolean)
    : ['h5-01', 'h5-03', 'h5-05', 'h5-09', 'h5-17', 'h5-31', 'h5-40', 'h5-60']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.xml': 'application/xml'
};

async function main() {
  const server = http.createServer((req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    const fp = path.join(REPO_ROOT, clean === '/' ? 'index.html' : clean);
    if (fp.startsWith(REPO_ROOT) && fs.existsSync(fp) && fs.statSync(fp).isFile()) {
      const ext = path.extname(fp).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(fp).pipe(res);
    } else {
      res.writeHead(404);
      res.end('not found');
    }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  const browser = await chromium.launch({
    executablePath: fs.existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : undefined,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox', '--autoplay-policy=no-user-gesture-required']
  });

  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e)));
  await page.route('**/*', route => {
    if (route.request().url().startsWith(`http://127.0.0.1:${port}`)) return route.continue();
    return route.abort();
  });

  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(window.MotionArena), { timeout: 15000 });

  const sdkCheck = await page.evaluate(() => {
    const all = window.MotionArena.listGames();
    const h5 = window.MotionArena.listGames('h5');
    const cat = window.MotionArena.getH5Catalog();
    const manifest = window.MotionArena.getManifest();
    return {
      totalGames: all.length,
      h5Games: h5.length,
      catalogCount: cat.count,
      manifestTotal: manifest.total_games,
      h5Tools: h5[0] ? h5[0].allowed_tools : []
    };
  });
  console.log('SDK_OVERVIEW:', JSON.stringify(sdkCheck));

  const report = [];
  for (const h5Id of TARGET_GAMES) {
    const res = await page.evaluate(async (gid) => {
      if (typeof switchView === 'function') switchView('arena');
      window.MotionArena.configureEval({ gameId: gid, pureEvalMode: true, fairnessLock: true });
      const readyRes = await window.MotionArena.waitForH5Ready(15000);
      if (!readyRes.ok) return { gid, ok: false, error: readyRes.error };

      // Wait briefly for Loading -> Menu auto-transition if game starts on Loading layout
      let obs0 = window.MotionArena.getObservation(0, { captureFrame: true });
      for (let w = 0; w < 6; w++) {
        if (!obs0.isolated_state.layout_name || !/load/i.test(obs0.isolated_state.layout_name)) break;
        await new Promise(r => setTimeout(r, 450));
        obs0 = window.MotionArena.getObservation(0, { captureFrame: true });
      }

      // Execute standardized MotionArena tool calls (`click_object` / `click_norm` / `press_key` / `wait_ticks`)
      const btns = obs0.isolated_state.clickable_buttons || [];
      const playBtn = btns.find(b => /play|start|go/i.test(b.name)) || btns[0];
      const tool1 = playBtn ? `click_object("${playBtn.name}")` : 'click_norm(0.5, 0.65)';
      const step1 = await window.MotionArena.stepAgentAsync(0, {
        thought: `Standard protocol entry: ${tool1}`,
        tool_call: tool1
      }, true);

      const step2 = await window.MotionArena.stepAgentAsync(0, {
        thought: 'Probe gameplay input via press_key + click_norm',
        tool_call: 'press_key("Space", 120)'
      }, true);

      const traces = window.MotionArena.exportTracesJsonl().trim().split('\n').filter(Boolean).length;
      return {
        gid,
        ok: Boolean(obs0.isolated_state.ready && step1.compliant && step2.compliant),
        protocol: obs0.protocol,
        title: obs0.game_title,
        readyMs: readyRes.elapsed_ms,
        layoutInitial: obs0.isolated_state.layout_name,
        layoutAfterClick: step1.layout_after,
        allLayoutsCount: (obs0.isolated_state.all_layouts || []).length,
        globalVarsCount: Object.keys(obs0.isolated_state.global_vars || {}).length,
        entitiesCount: (obs0.isolated_state.entities || []).length,
        buttonsCount: btns.length,
        frameB64Bytes: obs0.h5_bridge && obs0.h5_bridge.frame_jpeg_b64 ? obs0.h5_bridge.frame_jpeg_b64.length : 0,
        step1Detail: step1.detail,
        step2Detail: step2.detail,
        tracesLogged: traces
      };
    }, h5Id);

    report.push(res);
    const mark = res.ok ? 'PASS' : 'FAIL';
    console.log(
      `  [${mark}] ${h5Id} | ${res.readyMs || 0}ms | layout: ${res.layoutInitial} -> ${res.layoutAfterClick} ` +
      `| layouts=${res.allLayoutsCount} vars=${res.globalVarsCount} ent=${res.entitiesCount} btns=${res.buttonsCount} ` +
      `| frame=${res.frameB64Bytes}B | ${res.step1Detail || res.error}`
    );
  }

  const passed = report.filter(r => r.ok).length;
  console.log(`\nH5_AGENT_PROTOCOL_SUMMARY: ${passed}/${report.length} PASS | pageErrors=${pageErrors.length}`);
  if (pageErrors.length) console.log('PAGE_ERRORS:', pageErrors.slice(0, 5));

  await browser.close();
  server.close();
  if (passed !== report.length || pageErrors.length > 0) process.exit(1);
}

main().catch(e => { console.error(e); process.exit(1); });
