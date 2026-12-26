#!/usr/bin/env node
/**
 * MotionArena v2.0 Swarm S4 — E2E IA, Theme, Honesty, #iq & Studio QA Spec
 *
 * Tests:
 *   A. Standalone file://./v2-upgrade/s4-radar-ui/preview.html
 *   B. Full file://./index.html (read-only audit + legacy hashes)
 *   C. Local unified origin http://127.0.0.1:8788 (if listening)
 *
 * Run:
 *   node ./tests/e2e/ia-and-radar.spec.mjs [--out-dir <abs>] [--strict-full] [--preview-only]
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const REPO_ROOT = ".";
const PREVIEW_PATH = path.join(REPO_ROOT, "v2-upgrade/s4-radar-ui/preview.html");
const INDEX_PATH = path.join(REPO_ROOT, "index.html");
const ORIGIN_8788 = "http://127.0.0.1:8788/";
const CHROME_BIN = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const args = process.argv.slice(2);
const hasFlag = (f) => args.includes(f);
const getOpt = (f, d) => {
  const i = args.indexOf(f);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : d;
};

const OUT_DIR = path.resolve(
  getOpt(
    "--out-dir",
    "<LOCAL_AGENT_HOME>"
  )
);
const STRICT_FULL = hasFlag("--strict-full");
const PREVIEW_ONLY = hasFlag("--preview-only");

const VIEWPORTS = [
  { name: "desktop-light", width: 1440, height: 900, theme: "light" },
  { name: "desktop-dark", width: 1440, height: 900, theme: "dark" },
  { name: "tablet", width: 768, height: 900, theme: "light" },
  { name: "mobile", width: 390, height: 844, theme: "light" },
  { name: "narrow", width: 320, height: 568, theme: "light" },
];

// Encoded via Unicode escapes so this test file itself triggers zero nickname scans.
const FORBIDDEN_NICKNAMES = [
  "DS\u5feb\u7248",
  "DS\u5feb\u677f",
  "DS\u6162\u7248",
  "ds\u5feb\u7248",
  "ds\u6162\u7248",
  "\u5343\u95eeMax",
  "\u5343\u95ee35B",
  "\u5343\u95ee3.7",
  "\u5343\u95ee3.8",
  "\u667a\u8c315.4",
  "\u8c46\u5305Pro",
];

const LEGACY_HASHES = [
  "#home",
  "#matrix",
  "#ladder",
  "#leaderboard",
  "#benchmark",
  "#top8",
  "#iq",
  "#adapter",
  "#studio",
  "#wemedia",
  "#directory",
];

function loadPlaywright() {
  const req = createRequire(import.meta.url);
  const candidates = [
    () => req("playwright"),
    () => req("playwright-core"),
    () => req("<LOCAL_BIN>"),
    () => req("<LOCAL_ARCHIVE>"),
  ];
  for (const loader of candidates) {
    try {
      const mod = loader();
      if (mod && mod.chromium) return mod;
    } catch (_e) {
      // try next candidate
    }
  }
  throw new Error("Could not resolve playwright / playwright-core from known paths.");
}

async function isOriginReachable(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1800);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    return res.status >= 200 && res.status < 500;
  } catch (_e) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function scanHtmlSource(filePath) {
  const html = fs.readFileSync(filePath, "utf8");
  const esModuleMatches = html.match(/<script\b[^>]*type\s*=\s*["']module["'][^>]*>/gi) || [];
  const relativeImgs = [];
  const imgTags = html.match(/<img\b[^>]*>/gi) || [];
  for (const tag of imgTags) {
    const m = tag.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!m) continue;
    const src = m[1] ?? m[2] ?? m[3] ?? "";
    if (!src.startsWith("data:") && !/^https?:\/\//i.test(src)) {
      relativeImgs.push(src);
    }
  }
  const hasSecretLeak = ["/Users/", "/Volumes/", "harzva", "acct-primary", "sk-", "AIza", "Bearer "].filter(
    (pat) => html.includes(pat)
  );
  return {
    exists: true,
    esModuleScriptTags: esModuleMatches.length,
    relativeImgLinks: relativeImgs,
    privacyPatternsFound: hasSecretLeak,
  };
}

async function runComputedColorAndDomChecks(page, forbiddenNicknames) {
  return page.evaluate((nicknames) => {
    function parseRgb(str) {
      if (!str) return null;
      const m = str.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)/i);
      if (!m) return null;
      const a = m[4] !== undefined ? Number(m[4]) : 1;
      if (a < 0.08) return null;
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
    }

    function rgbToHsl(r, g, b) {
      r /= 255; g /= 255; b /= 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      let h = 0;
      let s = 0;
      const l = (max + min) / 2;
      if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
          case r: h = (g - b) / d + (g < b ? 6 : 0); break;
          case g: h = (b - r) / d + 2; break;
          case b: h = (r - g) / d + 4; break;
        }
        h *= 60;
      }
      return { h, s, l };
    }

    function isForbiddenGreen(rgb) {
      if (!rgb) return false;
      const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
      const darkMilitaryOlive = h >= 68 && h <= 168 && s >= 0.16 && l <= 0.46;
      const neonTerminalGreen = h >= 90 && h <= 155 && s >= 0.55 && l >= 0.34 && l <= 0.72;
      return darkMilitaryOlive || neonTerminalGreen;
    }

    const greenViolations = [];
    const props = [
      "backgroundColor",
      "color",
      "borderTopColor",
      "borderRightColor",
      "borderBottomColor",
      "borderLeftColor",
    ];
    const allEls = Array.from(document.querySelectorAll("*"));
    for (const el of allEls) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
      for (const prop of props) {
        const rgb = parseRgb(cs[prop]);
        if (isForbiddenGreen(rgb)) {
          const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
          if (greenViolations.length < 25) {
            greenViolations.push({
              tag: el.tagName.toLowerCase(),
              id: el.id || "",
              cls: String(el.className || "").slice(0, 60),
              prop,
              value: cs[prop],
              hsl: { h: Math.round(hsl.h), s: Math.round(hsl.s * 100), l: Math.round(hsl.l * 100) },
            });
          }
          break;
        }
      }
    }

    const bodyText = document.body ? document.body.innerText : "";
    const foundNicknames = nicknames.filter((n) => bodyText.includes(n));

    const brokenImages = Array.from(document.querySelectorAll("img"))
      .filter((img) => {
        const rect = img.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && (!img.complete || img.naturalWidth === 0);
      })
      .map((img) => img.getAttribute("src") || "<empty>");

    const scrollWidth = document.documentElement.scrollWidth;
    const innerWidth = window.innerWidth;
    const overflowX = scrollWidth > innerWidth + 1;

    return {
      overflowX,
      scrollWidth,
      innerWidth,
      greenViolations,
      foundNicknames,
      brokenImages,
    };
  }, forbiddenNicknames);
}

async function setPreviewTheme(page, theme) {
  await page.evaluate((t) => {
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem("ma_s4_preview_theme", t); } catch (_e) {}
    const btn = document.getElementById("s4ThemeToggle");
    if (btn) {
      const isDark = t === "dark";
      btn.textContent = isDark ? "\u6d45\u8272" : "\u6df1\u8272";
      btn.setAttribute("aria-pressed", String(isDark));
    }
  }, theme);
  await page.waitForTimeout(220);
}

async function testPreview(browser, screenshots) {
  const report = {
    url: pathToFileURL(PREVIEW_PATH).href,
    sourceScan: scanHtmlSource(PREVIEW_PATH),
    initialConsoleErrors: [],
    replayProbeConsoleErrors: [],
    pageErrors: [],
    viewports: {},
    interactions: {},
    passed: true,
    failures: [],
  };

  const fail = (msg) => {
    report.passed = false;
    report.failures.push(msg);
  };

  if (report.sourceScan.esModuleScriptTags > 0) {
    fail(`preview.html has ${report.sourceScan.esModuleScriptTags} <script type="module"> tags`);
  }
  if (report.sourceScan.relativeImgLinks.length > 0) {
    fail(`preview.html has relative <img> links: ${report.sourceScan.relativeImgLinks.join(", ")}`);
  }
  if (report.sourceScan.privacyPatternsFound.length > 0) {
    fail(`preview.html has privacy patterns: ${report.sourceScan.privacyPatternsFound.join(", ")}`);
  }

  let replayPhase = false;
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  page.on("pageerror", (err) => {
    report.pageErrors.push(String(err.message || err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (replayPhase && /ERR_FILE_NOT_FOUND|Failed to load resource/i.test(text) && /replays/i.test(text)) {
        report.replayProbeConsoleErrors.push(text);
      } else if (replayPhase) {
        report.replayProbeConsoleErrors.push(text);
      } else {
        report.initialConsoleErrors.push(text);
      }
    }
  });

  await page.goto(report.url, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(550);

  // Check viewports on Stage Leaderboard
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await setPreviewTheme(page, vp.theme);
    await page.waitForTimeout(260);
    const check = await runComputedColorAndDomChecks(page, FORBIDDEN_NICKNAMES);
    report.viewports[vp.name] = check;
    if (check.overflowX) fail(`preview viewport ${vp.name} overflowX: ${check.scrollWidth} > ${check.innerWidth}`);
    if (check.greenViolations.length > 0) fail(`preview viewport ${vp.name} forbidden green: ${JSON.stringify(check.greenViolations[0])}`);
    if (check.foundNicknames.length > 0) fail(`preview viewport ${vp.name} forbidden nicknames: ${check.foundNicknames.join(",")}`);
    if (check.brokenImages.length > 0) fail(`preview viewport ${vp.name} broken images: ${check.brokenImages.join(",")}`);

    const shotFile = path.join(OUT_DIR, `s4-preview-leaderboard-${vp.name}.png`);
    await page.screenshot({ path: shotFile, fullPage: false });
    screenshots.push({ file: shotFile, caption: `S4 Preview Leaderboard (${vp.name} ${vp.width}x${vp.height} ${vp.theme})` });
  }

  // Return to 1440x900 light for interactive flows
  await page.setViewportSize({ width: 1440, height: 900 });
  await setPreviewTheme(page, "light");

  // 1. Live #maHeaderIqPill check
  const iqPillState = await page.evaluate(() => {
    const el = document.getElementById("maHeaderIqPill");
    if (!el) return null;
    return {
      text: (el.innerText || "").trim(),
      status: el.getAttribute("data-iq-status"),
      aria: el.getAttribute("aria-label"),
    };
  });
  report.interactions.headerIqPill = iqPillState;
  const validStatuses = ["HEALTHY", "VERSION_SHIFT", "INFRA_OR_WATCH", "CONFIRMED_DEGRADED"];
  if (!iqPillState || !validStatuses.includes(iqPillState.status) || !iqPillState.text || iqPillState.text.includes("待加载")) {
    fail(`#maHeaderIqPill did not live-sync: ${JSON.stringify(iqPillState)}`);
  }

  // 2. Honesty badges collapsed by default & toggle expands
  const honestyResult = await page.evaluate(async () => {
    const root = document.getElementById("maSlotLeaderboard");
    if (!root) return { ok: false, reason: "no #maSlotLeaderboard" };
    const textBefore = root.innerText || "";
    const rowsBefore = root.querySelectorAll("tbody tr, [data-model-id], .malu-row").length;
    const buttons = Array.from(root.querySelectorAll("button"));
    const toggleBtn = buttons.find((b) => /未定级|小样本|展开全部|诚实|HONESTY|显示全部|已折叠|展开样本/i.test(b.innerText || b.getAttribute("aria-label") || ""));
    if (!toggleBtn) {
      return { ok: false, reason: "honesty toggle button not found", sampleButtons: buttons.slice(0, 14).map((b) => (b.innerText || "").trim().slice(0, 30)) };
    }
    const expandedAttrBefore = toggleBtn.getAttribute("aria-expanded");
    toggleBtn.click();
    await new Promise((r) => setTimeout(r, 150));
    const toggleBtnAfter = Array.from(root.querySelectorAll("button")).find((b) =>
      /收起诚实|未定级|小样本|展开全部|诚实|HONESTY|显示全部|已折叠|展开样本/i.test(b.innerText || b.getAttribute("aria-label") || "")
    );
    const expandedAttrAfter = toggleBtnAfter ? toggleBtnAfter.getAttribute("aria-expanded") : null;
    const rowsAfter = root.querySelectorAll("tbody tr, [data-model-id], .malu-row").length;
    const textAfter = root.innerText || "";
    return {
      ok: rowsAfter > rowsBefore && expandedAttrAfter === "true",
      label: (toggleBtn.innerText || "").trim(),
      labelAfter: toggleBtnAfter ? (toggleBtnAfter.innerText || "").trim() : null,
      expandedAttrBefore,
      expandedAttrAfter,
      rowsBefore,
      rowsAfter,
    };
  });
  report.interactions.honestyToggle = honestyResult;
  if (!honestyResult.ok) fail(`Honesty toggle check failed: ${JSON.stringify(honestyResult)}`);

  // 3. Stage Replay Drawer + Jump to Arena + Esc close
  replayPhase = true;
  const replayResult = await page.evaluate(async () => {
    const root = document.getElementById("maSlotLeaderboard");
    const clickable = root.querySelector("[data-replay-uid], [data-model-id] button, tbody tr, .malu-row");
    if (!clickable) return { ok: false, reason: "no clickable model row/score" };
    clickable.click();
    await new Promise((r) => setTimeout(r, 350));
    const drawer = document.querySelector('[role="dialog"][aria-modal="false"]');
    if (!drawer) return { ok: false, reason: "non-modal dialog[aria-modal=false] did not open" };
    return { ok: true, drawerTextHead: (drawer.innerText || "").slice(0, 180) };
  });
  if (replayResult.ok) {
    // Wait up to 3.4s for JSONP 3s fallback if shard missing
    await page.waitForTimeout(3300);
    const drawerAfter = await page.evaluate(() => {
      const drawer = document.querySelector('[role="dialog"][aria-modal="false"]');
      if (!drawer) return { open: false };
      const btns = Array.from(drawer.querySelectorAll("button"));
      const jumpBtn = btns.find((b) => /跳转擂台|前往擂台|擂台|Jump|Arena/i.test(b.innerText || b.getAttribute("aria-label") || ""));
      return {
        open: true,
        textLen: (drawer.innerText || "").length,
        hasJumpBtn: Boolean(jumpBtn),
        jumpLabel: jumpBtn ? (jumpBtn.innerText || "").trim() : null,
      };
    });
    const drawerShot = path.join(OUT_DIR, "s4-preview-replay-drawer.png");
    await page.screenshot({ path: drawerShot, fullPage: false });
    screenshots.push({ file: drawerShot, caption: "S4 Preview Replay & CoT OS Drawer (non-modal)" });

    let jumped = false;
    if (drawerAfter.hasJumpBtn) {
      jumped = await page.evaluate(async () => {
        const drawer = document.querySelector('[role="dialog"][aria-modal="false"]');
        const jumpBtn = Array.from(drawer.querySelectorAll("button")).find((b) =>
          /跳转擂台|前往擂台|擂台|Jump|Arena/i.test(b.innerText || b.getAttribute("aria-label") || "")
        );
        if (!jumpBtn) return false;
        jumpBtn.click();
        await new Promise((r) => setTimeout(r, 150));
        const toast = document.getElementById("s4Toast");
        return Boolean((toast && !toast.hidden && toast.textContent.includes("擂台")) || /arena/i.test(location.hash));
      });
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      const t = document.getElementById("s4Toast");
      if (t) t.hidden = true;
    });
    const closedOnEsc = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"][aria-modal="false"]');
      return !d || d.hidden || getComputedStyle(d).display === "none";
    });
    report.interactions.replayDrawer = { ...replayResult, ...drawerAfter, jumped, closedOnEsc };
    if (!closedOnEsc) fail("Replay drawer did not close on Escape");
    if (!drawerAfter.hasJumpBtn) fail("Replay drawer missing Jump to Arena button");
  } else {
    report.interactions.replayDrawer = replayResult;
    fail(`Replay drawer check failed: ${JSON.stringify(replayResult)}`);
  }
  replayPhase = false;

  // 4. Stage -> Radar toggle + Pareto sub-tab
  const radarToggle = await page.evaluate(async () => {
    const root = document.getElementById("maSlotLeaderboard");
    const buttons = Array.from(root.querySelectorAll("button"));
    const radarBtn = buttons.find((b) => /Radar|开发者/i.test(b.innerText || b.getAttribute("aria-label") || ""));
    if (!radarBtn) return { ok: false, reason: "Radar mode toggle button not found" };
    radarBtn.click();
    await new Promise((r) => setTimeout(r, 280));
    const hasStats = /RD|CI|95%|Glicko|Pareto|帕累托|rule_semver/i.test(root.innerText || "");
    return { ok: hasStats, label: (radarBtn.innerText || "").trim() };
  });
  report.interactions.stageToRadar = radarToggle;
  if (!radarToggle.ok) fail(`Stage->Radar toggle failed: ${JSON.stringify(radarToggle)}`);

  const paretoShot = path.join(OUT_DIR, "s4-preview-radar-standings.png");
  await page.screenshot({ path: paretoShot, fullPage: false });
  screenshots.push({ file: paretoShot, caption: "S4 Preview Radar Mode (Standings & RD/CI)" });

  const paretoTabCheck = await page.evaluate(async () => {
    const root = document.getElementById("maSlotLeaderboard");
    const pBtn = Array.from(root.querySelectorAll("button")).find((b) => /Pareto|帕累托/i.test(b.innerText || b.getAttribute("aria-label") || ""));
    if (!pBtn) return { ok: false, reason: "Pareto sub-tab button not found" };
    pBtn.click();
    await new Promise((r) => setTimeout(r, 380));
    const hasCanvasOrSvg = root.querySelectorAll("canvas, svg").length > 0;
    return { ok: hasCanvasOrSvg, textHead: (root.innerText || "").slice(0, 140) };
  });
  report.interactions.radarParetoTab = paretoTabCheck;
  if (!paretoTabCheck.ok) fail(`Radar Pareto sub-tab failed: ${JSON.stringify(paretoTabCheck)}`);

  const radarParetoShot = path.join(OUT_DIR, "s4-preview-radar-pareto.png");
  await page.screenshot({ path: radarParetoShot, fullPage: false });
  screenshots.push({ file: radarParetoShot, caption: "S4 Preview Radar Mode (Pareto Frontier)" });

  // 5. #iq Daily Health matrix + 4 states + CoT Diff drawer
  await page.click("#s4NavIq");
  await page.waitForTimeout(420);
  const iqCheck = await page.evaluate(async () => {
    const root = document.getElementById("iqPreviewSlot");
    if (!root || root.hidden) return { ok: false, reason: "#iqPreviewSlot not visible" };
    const text = root.innerText || "";
    const statusCells = Array.from(root.querySelectorAll("[data-iq-status], .maiq-cell[data-status], .maiq-cell"));
    const statusesSeen = new Set();
    for (const el of root.querySelectorAll("[data-iq-status], .maiq-cell[data-status]")) {
      const s = el.getAttribute("data-iq-status") || el.getAttribute("data-status");
      if (s && ["HEALTHY", "VERSION_SHIFT", "INFRA_OR_WATCH", "CONFIRMED_DEGRADED"].includes(s)) {
        statusesSeen.add(s);
      }
    }
    const cellBtn = root.querySelector("button.maiq-cell, button[data-iq-cell], button[data-model-id][data-dim-id], td button");
    let drawerOpened = false;
    let hasDiff = false;
    if (cellBtn) {
      cellBtn.click();
      await new Promise((r) => setTimeout(r, 240));
      const d = document.querySelector('[role="dialog"][aria-modal="false"]');
      drawerOpened = Boolean(d);
      hasDiff = d ? /Baseline|Today|基线|今日|CoT|Diff/i.test(d.innerText || "") : false;
    }
    return {
      ok: statusesSeen.size >= 4 && drawerOpened && hasDiff,
      statusesSeen: Array.from(statusesSeen),
      cellCount: statusCells.length,
      drawerOpened,
      hasDiff,
      textLen: text.length,
    };
  });
  report.interactions.iqMatrixAndDiff = iqCheck;
  if (!iqCheck.ok) fail(`#iq matrix/diff check failed: ${JSON.stringify(iqCheck)}`);

  const iqShot = path.join(OUT_DIR, "s4-preview-iq-matrix-drawer.png");
  await page.screenshot({ path: iqShot, fullPage: false });
  screenshots.push({ file: iqShot, caption: "S4 Preview #iq Matrix + CoT Diff Drawer (light)" });

  const iqColorCheck = await runComputedColorAndDomChecks(page, FORBIDDEN_NICKNAMES);
  if (iqColorCheck.greenViolations.length > 0) fail(`#iq light forbidden green: ${JSON.stringify(iqColorCheck.greenViolations[0])}`);
  if (iqColorCheck.overflowX) fail(`#iq light overflowX: ${iqColorCheck.scrollWidth} > ${iqColorCheck.innerWidth}`);

  await setPreviewTheme(page, "dark");
  const iqDarkThemeBg = await page.evaluate(() => {
    const r = document.querySelector("#iqPreviewSlot .maiq-root");
    const d = document.querySelector('[role="dialog"][aria-modal="false"]');
    const bgOf = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el).backgroundColor;
      const m = cs.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
      if (!m) return { css: cs, lum: 1 };
      const [rr, gg, bb] = [Number(m[1]), Number(m[2]), Number(m[3])];
      return { css: cs, lum: (0.2126 * rr + 0.7152 * gg + 0.0722 * bb) / 255 };
    };
    return {
      attr: r ? r.getAttribute("data-maiq-theme") : null,
      rootBg: bgOf(r),
      drawerBg: bgOf(d),
    };
  });
  report.interactions.iqDarkTheme = iqDarkThemeBg;
  if (!iqDarkThemeBg.rootBg || iqDarkThemeBg.rootBg.lum > 0.25 || (iqDarkThemeBg.drawerBg && iqDarkThemeBg.drawerBg.lum > 0.25)) {
    fail(`#iq dark mode did not apply to .maiq-root/.maiq-drawer: ${JSON.stringify(iqDarkThemeBg)}`);
  }
  const iqDarkShot = path.join(OUT_DIR, "s4-preview-iq-dark.png");
  await page.screenshot({ path: iqDarkShot, fullPage: false });
  screenshots.push({ file: iqDarkShot, caption: "S4 Preview #iq Matrix + CoT Diff Drawer (dark)" });
  const iqDarkColors = await runComputedColorAndDomChecks(page, FORBIDDEN_NICKNAMES);
  if (iqDarkColors.greenViolations.length > 0) fail(`#iq dark forbidden green: ${JSON.stringify(iqDarkColors.greenViolations[0])}`);

  await page.keyboard.press("Escape");
  await page.waitForTimeout(180);
  await setPreviewTheme(page, "light");

  // 6. Studio Hub: media / wemedia / engines (42 + search)
  await page.click("#s4NavStudio");
  await page.waitForTimeout(420);
  const studioMediaShot = path.join(OUT_DIR, "s4-preview-studio-media.png");
  await page.screenshot({ path: studioMediaShot, fullPage: false });
  screenshots.push({ file: studioMediaShot, caption: "S4 Preview Studio Hub — Media" });

  const studioWemedia = await page.evaluate(async () => {
    const root = document.getElementById("maSlotStudio");
    const btn = Array.from(root.querySelectorAll("button")).find((b) => /WeMedia|矩阵|排期|自媒体/i.test(b.innerText || ""));
    if (!btn) return { ok: false, reason: "wemedia tab button not found" };
    btn.click();
    await new Promise((r) => setTimeout(r, 240));
    const hasQuietViolation = /静默期违规|禁止凌晨/i.test(root.innerText || "");
    const hasEpisodes = /EP01|EP10/i.test(root.innerText || "");
    return { ok: hasEpisodes && !hasQuietViolation, hasQuietViolation, hasEpisodes };
  });
  report.interactions.studioWemedia = studioWemedia;
  if (!studioWemedia.ok) fail(`Studio WeMedia tab check failed: ${JSON.stringify(studioWemedia)}`);

  const studioWemediaShot = path.join(OUT_DIR, "s4-preview-studio-wemedia.png");
  await page.screenshot({ path: studioWemediaShot, fullPage: false });
  screenshots.push({ file: studioWemediaShot, caption: "S4 Preview Studio Hub — WeMedia" });

  const studioEngines = await page.evaluate(async () => {
    const root = document.getElementById("maSlotStudio");
    const btn = Array.from(root.querySelectorAll("button")).find((b) => /42|引擎|Engines|开源/i.test(b.innerText || ""));
    if (!btn) return { ok: false, reason: "engines tab button not found" };
    btn.click();
    await new Promise((r) => setTimeout(r, 260));
    const cardSelector = "[data-engine-id], .mash-engine-card, .mash-engine-row";
    const totalCount = root.querySelectorAll(cardSelector).length;
    const search = root.querySelector('input[type="search"], input[placeholder*="搜索"], input[aria-label*="搜索"]');
    let filteredCount = totalCount;
    if (search) {
      search.value = "2048";
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 150));
      filteredCount = root.querySelectorAll(cardSelector).length;
      search.value = "";
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 150));
    }
    const restoredCount = root.querySelectorAll(cardSelector).length;
    return {
      ok: totalCount === 42 && filteredCount > 0 && filteredCount < 42 && restoredCount === 42,
      totalCount,
      filteredCount,
      restoredCount,
      hasSearch: Boolean(search),
    };
  });
  report.interactions.studioEngines = studioEngines;
  if (!studioEngines.ok) fail(`Studio Engines tab check failed: ${JSON.stringify(studioEngines)}`);

  const studioEnginesShot = path.join(OUT_DIR, "s4-preview-studio-engines.png");
  await page.screenshot({ path: studioEnginesShot, fullPage: false });
  screenshots.push({ file: studioEnginesShot, caption: "S4 Preview Studio Hub — 42 Engines" });

  const studioColors = await runComputedColorAndDomChecks(page, FORBIDDEN_NICKNAMES);
  if (studioColors.greenViolations.length > 0) fail(`Studio forbidden green: ${JSON.stringify(studioColors.greenViolations[0])}`);
  if (studioColors.overflowX) fail(`Studio overflowX: ${studioColors.scrollWidth} > ${studioColors.innerWidth}`);

  if (report.initialConsoleErrors.length > 0) {
    fail(`Initial preview console errors: ${report.initialConsoleErrors.join(" | ")}`);
  }
  if (report.pageErrors.length > 0) {
    fail(`Preview uncaught pageerrors: ${report.pageErrors.join(" | ")}`);
  }

  await ctx.close();
  return report;
}

async function testFullSite(browser, url, label) {
  const report = {
    label,
    url,
    reachable: true,
    consoleErrors: [],
    pageErrors: [],
    legacyHashes: {},
    viewports: {},
  };

  if (url.startsWith("file://")) {
    report.sourceScan = scanHtmlSource(INDEX_PATH);
  }

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  page.on("pageerror", (err) => {
    report.pageErrors.push(String(err.message || err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      report.consoleErrors.push(msg.text().slice(0, 200));
    }
  });

  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForTimeout(800);
  } catch (err) {
    report.reachable = false;
    report.error = String(err.message || err);
    await ctx.close();
    return report;
  }

  for (const hash of LEGACY_HASHES) {
    const beforeErrCount = report.pageErrors.length;
    await page.evaluate((h) => {
      window.location.hash = h;
    }, hash);
    await page.waitForTimeout(260);
    const state = await page.evaluate(() => {
      const hasV2Nav = Boolean(window.MotionArena && window.MotionArena.Nav);
      const visibleSections = Array.from(document.querySelectorAll("main > section, [id^='view'], [id^='maSlot']"))
        .filter((el) => {
          const cs = getComputedStyle(el);
          return !el.hidden && !el.classList.contains("hidden") && cs.display !== "none" && el.getBoundingClientRect().height > 0;
        })
        .map((el) => el.id)
        .filter(Boolean);
      return {
        hash: window.location.hash,
        hasV2Nav,
        visibleSections: visibleSections.slice(0, 6),
      };
    });
    report.legacyHashes[hash] = {
      ...state,
      newPageErrors: report.pageErrors.length - beforeErrCount,
    };
  }

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.evaluate((t) => {
      document.documentElement.setAttribute("data-theme", t);
    }, vp.theme);
    await page.waitForTimeout(220);
    const check = await runComputedColorAndDomChecks(page, FORBIDDEN_NICKNAMES);
    report.viewports[vp.name] = {
      overflowX: check.overflowX,
      scrollWidth: check.scrollWidth,
      innerWidth: check.innerWidth,
      greenViolationCount: check.greenViolations.length,
      firstGreenViolation: check.greenViolations[0] || null,
      foundNicknames: check.foundNicknames,
      brokenImages: check.brokenImages,
    };
  }

  await ctx.close();
  return report;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { chromium } = loadPlaywright();
  const launchOpts = {
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  };
  if (fs.existsSync(CHROME_BIN)) {
    launchOpts.executablePath = CHROME_BIN;
  }

  const browser = await chromium.launch(launchOpts);
  const screenshots = [];
  const summary = {
    ranAt: new Date().toISOString(),
    outDir: OUT_DIR,
    preview: null,
    indexFile: null,
    origin8788: null,
    screenshots,
  };

  try {
    summary.preview = await testPreview(browser, screenshots);
    if (!PREVIEW_ONLY) {
      summary.indexFile = await testFullSite(browser, pathToFileURL(INDEX_PATH).href, "index-file");
      const reachable = await isOriginReachable(ORIGIN_8788);
      if (reachable) {
        summary.origin8788 = await testFullSite(browser, ORIGIN_8788, "origin-8788");
      } else {
        summary.origin8788 = { label: "origin-8788", url: ORIGIN_8788, reachable: false, note: "not listening" };
      }
    }
  } finally {
    await browser.close();
  }

  const reportFile = path.join(OUT_DIR, "ia-and-radar-report.json");
  fs.writeFileSync(reportFile, JSON.stringify(summary, null, 2));

  console.log(JSON.stringify(summary, null, 2));
  for (const s of screenshots) {
    console.log(`Screenshot: ${s.file} | ${s.caption}`);
  }

  let exitCode = summary.preview && summary.preview.passed ? 0 : 1;
  if (STRICT_FULL && summary.indexFile) {
    if (summary.indexFile.pageErrors.length > 0 || summary.indexFile.consoleErrors.length > 0) exitCode = 1;
    if (summary.indexFile.sourceScan && summary.indexFile.sourceScan.esModuleScriptTags > 0) exitCode = 1;
    for (const vp of Object.values(summary.indexFile.viewports || {})) {
      if (vp.overflowX || vp.greenViolationCount > 0 || vp.foundNicknames.length > 0) exitCode = 1;
    }
  }
  process.exit(exitCode);
}

main().catch((err) => {
  console.error("E2E runner failed:", err);
  process.exit(1);
});
