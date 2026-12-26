#!/usr/bin/env node
/**
 * MotionArena v2.1 — CodexRadar Dynamic Motion & Full-Benchmark E2E Spec
 *
 * File: tests/e2e/codex-motion.spec.mjs
 * Slice: m5-motion-e2e-qa (Round R1)
 *
 * Verifies all 8 CodexRadar dynamic features (a)–(h) against both:
 *   - http://127.0.0.1:8788/#leaderboard
 *   - file://./index.html#leaderboard
 *
 * Usage:
 *   node tests/e2e/codex-motion.spec.mjs [options]
 *
 * Options:
 *   --url <target>     Target URL to test (repeatable or --url=<target>).
 *                      Defaults to both http://127.0.0.1:8788/#leaderboard
 *                      and file://./index.html#leaderboard.
 *   --out-dir <dir>    Directory for PNG screenshots and report.json.
 *                      Defaults to <os.tmpdir()>/motionarena-codex-motion-out.
 *   --smoke-only       Self-test mode while M1–M4 finish: reports pending
 *                      widgets as SKIP (pending Mx) and exits 0 iff zero hard
 *                      FAILs occur (unreachable 8788 recorded as SKIP/WARN).
 *   --strict           Final gate mode: all checks (a)–(h) and all targets
 *                      must PASS with zero skips allowed.
 *   --help, -h         Print this usage text and exit 0.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const REPO_ROOT = ".";
const INDEX_PATH = path.join(REPO_ROOT, "index.html");
const SSOT_CONTRACT_PATH = path.join(REPO_ROOT, "schemas/ssot.contract.v1.json");
const REPLAYS_DIR = path.join(REPO_ROOT, "data/replays");
const PLAYWRIGHT_CORE_PATH = "<LOCAL_BIN>";

const DEFAULT_URLS = [
  "http://127.0.0.1:8788/#leaderboard",
  `${pathToFileURL(INDEX_PATH).href}#leaderboard`,
];

const VIEWPORTS = [
  { name: "1440x900-light", width: 1440, height: 900, theme: "light" },
  { name: "1440x900-dark", width: 1440, height: 900, theme: "dark" },
  { name: "768x900-light", width: 768, height: 900, theme: "light" },
  { name: "390x844-light", width: 390, height: 844, theme: "light" },
  { name: "320x568-light", width: 320, height: 568, theme: "light" },
];

// Unicode-escaped fallback list so this file itself never trips nickname scans.
const FALLBACK_FORBIDDEN_NICKNAMES = [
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

const FALLBACK_PRIVACY_PATTERNS = [
  "/Users/",
  "/Volumes/",
  "harzva",
  "acct-primary",
  "sk-",
  "AIza",
  "Bearer ",
];

function printHelp() {
  const text = [
    "MotionArena v2.1 — CodexRadar Dynamic Motion E2E Spec",
    "",
    "Usage:",
    "  node ./tests/e2e/codex-motion.spec.mjs [options]",
    "",
    "Options:",
    "  --url <target>     Target URL to test (repeatable or --url=<target>).",
    "                     Default: http://127.0.0.1:8788/#leaderboard",
    "                              file://./index.html#leaderboard",
    "  --out-dir <dir>    Directory to store full-window PNGs and report.json.",
    "                     Default: <tmpdir>/motionarena-codex-motion-out",
    "  --smoke-only       Allow SKIP (pending Mx) and unreachable 127.0.0.1:8788;",
    "                     exit 0 only when zero hard FAILs occur.",
    "  --strict           Final Wave 2 gate: every check (a)-(h) and every URL",
    "                     must PASS with zero SKIPs.",
    "  --help, -h         Print this help and exit 0.",
    "",
    "Checks covered:",
    "  (a) 20-bucket Polar Radar + scrubber + '查看本局回放' opens theatre",
    "  (b) Real JSONP Playback Theatre (replay_timeline, inner_os/public_speech, play/pause, scrubber)",
    "  (c) Odometer digit rollers (.ma-odo) on Hero KPIs & Track A/B switch",
    "  (d) Per-row 84x22 inline SVG sparklines + segmented LED speed-tier gauges",
    "  (e) 6-axis Hex ARENA POWER sweep wedge + axis spotlight + '动效: 关' toggle",
    "  (f) #iq multi-batch hollow-dot '智力变化趋势' SVG + hover tooltip + Models x 6 Dims heatmap",
    "  (g) prefers-reduced-motion: reduce & visibilitychange/data-page-hidden pause",
    "  (h) 5 viewport/theme combos: zero overflow, zero forbidden green, zero forbidden nicknames,",
    "      zero pageerror, file:// compatibility & zero <script type=\"module\">",
  ];
  console.log(text.join("\n"));
}

function parseCliArgs(argv) {
  const urls = [];
  let outDir = "";
  let smokeOnly = false;
  let strict = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--smoke-only") {
      smokeOnly = true;
    } else if (arg === "--strict") {
      strict = true;
    } else if (arg === "--url") {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error("Missing value for --url");
      }
      urls.push(next);
      i += 1;
    } else if (arg.startsWith("--url=")) {
      const val = arg.slice("--url=".length).trim();
      if (!val) throw new Error("Empty value for --url=");
      urls.push(val);
    } else if (arg === "--out-dir") {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error("Missing value for --out-dir");
      }
      outDir = next;
      i += 1;
    } else if (arg.startsWith("--out-dir=")) {
      const val = arg.slice("--out-dir=".length).trim();
      if (!val) throw new Error("Empty value for --out-dir=");
      outDir = val;
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  if (smokeOnly && strict) {
    throw new Error("Flags --smoke-only and --strict are mutually exclusive");
  }

  return {
    help,
    smokeOnly,
    strict,
    mode: strict ? "strict" : smokeOnly ? "smoke-only" : "default",
    urls: urls.length > 0 ? urls : DEFAULT_URLS.slice(),
    outDir: path.resolve(outDir || path.join(os.tmpdir(), "motionarena-codex-motion-out")),
  };
}

function loadContractRules() {
  const result = {
    contractLoaded: false,
    contractPath: SSOT_CONTRACT_PATH,
    forbiddenNicknames: FALLBACK_FORBIDDEN_NICKNAMES.slice(),
    privacyPatterns: FALLBACK_PRIVACY_PATTERNS.slice(),
  };
  try {
    if (fs.existsSync(SSOT_CONTRACT_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(SSOT_CONTRACT_PATH, "utf8"));
      const inv = parsed.honesty_and_topology_invariants || {};
      if (Array.isArray(inv.forbidden_nicknames) && inv.forbidden_nicknames.length > 0) {
        result.forbiddenNicknames = inv.forbidden_nicknames;
      }
      if (
        Array.isArray(inv.privacy_redaction_forbidden_patterns) &&
        inv.privacy_redaction_forbidden_patterns.length > 0
      ) {
        result.privacyPatterns = inv.privacy_redaction_forbidden_patterns;
      }
      result.contractLoaded = true;
    }
  } catch (_err) {
    // Keep fallback arrays when contract JSON cannot be read.
  }
  return result;
}

function loadPlaywright() {
  const req = createRequire(import.meta.url);
  const candidates = [
    PLAYWRIGHT_CORE_PATH,
    "playwright-core",
    "playwright",
  ];
  const errors = [];
  for (const modPath of candidates) {
    try {
      const mod = req(modPath);
      if (mod && mod.chromium) return mod;
    } catch (err) {
      errors.push(`${modPath}: ${err.message}`);
    }
  }
  throw new Error(`Unable to load playwright-core:\n${errors.join("\n")}`);
}

function listReplayShards() {
  const set = new Set();
  try {
    if (fs.existsSync(REPLAYS_DIR)) {
      for (const name of fs.readdirSync(REPLAYS_DIR)) {
        if (name.endsWith(".js")) set.add(name.slice(0, -3));
      }
    }
  } catch (_err) {
    // Return empty set if unreadable.
  }
  return set;
}

function readReplayShard(uid) {
  if (!uid || !/^[a-zA-Z0-9_-]+$/.test(uid)) return null;
  const shardFile = path.join(REPLAYS_DIR, `${uid}.js`);
  if (!fs.existsSync(shardFile)) return null;
  try {
    const raw = fs.readFileSync(shardFile, "utf8");
    const m = raw.match(/window\.__onArenaReplay\(\s*["'][^"']+["']\s*,\s*(\{[\s\S]*\})\s*\)\s*;?\s*$/);
    if (!m) return { exists: true, parsed: false, path: shardFile };
    const data = JSON.parse(m[1]);
    const timeline = Array.isArray(data.replay_timeline) ? data.replay_timeline : [];
    const innerSamples = timeline.map((t) => String(t.inner_os || "").trim()).filter(Boolean);
    const speechSamples = timeline.map((t) => String(t.public_speech || "").trim()).filter(Boolean);
    return {
      exists: true,
      parsed: true,
      path: shardFile,
      turns: timeline.length,
      hasInnerOs: innerSamples.length > 0,
      hasPublicSpeech: speechSamples.length > 0,
      innerSample: innerSamples[0] ? innerSamples[0].slice(0, 24) : "",
      speechSample: speechSamples[0] ? speechSamples[0].slice(0, 24) : "",
      headline: String(data.headline_zh || "").slice(0, 40),
    };
  } catch (err) {
    return { exists: true, parsed: false, path: shardFile, error: String(err.message || err) };
  }
}

function slugifyUrl(targetUrl) {
  try {
    const u = new URL(targetUrl);
    if (u.protocol === "file:") return "file-index";
    const portPart = u.port ? `-${u.port}` : "";
    const hostPart = (u.hostname || "host").replace(/[^a-zA-Z0-9.-]/g, "-");
    return `${u.protocol.replace(":", "")}-${hostPart}${portPart}`;
  } catch (_err) {
    return targetUrl.replace(/[^a-zA-Z0-9]+/g, "-").slice(0, 32) || "target";
  }
}

async function isHttpReachable(targetUrl, timeoutMs = 2000) {
  if (!/^https?:\/\//i.test(targetUrl)) return { reachable: true, status: null };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const probeUrl = targetUrl.split("#")[0];
    const res = await fetch(probeUrl, { method: "GET", signal: ctrl.signal });
    return { reachable: res.status >= 200 && res.status < 500, status: res.status };
  } catch (err) {
    return { reachable: false, status: null, error: String(err.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

function scanIndexHtmlSource() {
  if (!fs.existsSync(INDEX_PATH)) {
    return {
      exists: false,
      esModuleScriptTags: -1,
      esModuleMatches: [],
      hasMotionCssLink: false,
      hasMotionJsScript: false,
      privacyAdvisoryCounts: {},
    };
  }
  const html = fs.readFileSync(INDEX_PATH, "utf8");
  const esModuleMatches = html.match(/<script\b[^>]*type\s*=\s*["']module["'][^>]*>/gi) || [];
  const hasMotionCssLink = /codex-motion-fx\.css/i.test(html);
  const hasMotionJsScript = /codex-radar-motion\.js/i.test(html);
  return {
    exists: true,
    esModuleScriptTags: esModuleMatches.length,
    esModuleMatches: esModuleMatches.slice(0, 5),
    hasMotionCssLink,
    hasMotionJsScript,
  };
}

function makeCheck(status, owner, detail, metrics = {}) {
  return { status, owner, detail, metrics };
}

async function ensureStageLeaderboard(page) {
  await page.evaluate(() => {
    if (window.location.hash !== "#leaderboard") {
      window.location.hash = "#leaderboard";
    }
  });
  await page.waitForTimeout(320);

  // Ensure the primary nav tab is leaderboard if hashchange alone didn't swap.
  const lbVisible = await page.evaluate(() => {
    const el = document.getElementById("maSlotLeaderboard");
    return Boolean(el && !el.hidden && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().height > 0);
  });
  if (!lbVisible) {
    const navBtn = page.locator("#maNavLeaderboard");
    if ((await navBtn.count()) > 0) {
      await navBtn.click();
      await page.waitForTimeout(350);
    }
  }

  // Ensure Stage mode & Track A are selected.
  await page.evaluate(() => {
    const lb = document.getElementById("maSlotLeaderboard");
    if (!lb) return;
    const stageBtn = lb.querySelector('button[data-act="set-mode"][data-mode="stage"]');
    if (stageBtn && stageBtn.getAttribute("aria-pressed") !== "true") {
      stageBtn.click();
    }
  });
  await page.waitForTimeout(260);

  await page.evaluate(() => {
    const lb = document.getElementById("maSlotLeaderboard");
    if (!lb) return;
    const trackABtn = lb.querySelector('button[data-act="set-track"][data-track="track_a"]');
    if (trackABtn && trackABtn.getAttribute("aria-pressed") !== "true") {
      trackABtn.click();
    }
  });
  await page.waitForTimeout(260);

  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  });
}

async function setTheme(page, targetTheme) {
  const result = await page.evaluate((theme) => {
    const cur = document.documentElement.getAttribute("data-theme") || "light";
    if (cur === theme) return { switched: false, method: "already-set", theme: cur };
    const btn = document.getElementById("maThemeToggleBtn");
    if (btn) {
      btn.click();
      const after = document.documentElement.getAttribute("data-theme") || "light";
      if (after === theme) return { switched: true, method: "toggle-btn", theme: after };
    }
    if (window.MotionArena && window.MotionArena.Theme && typeof window.MotionArena.Theme.set === "function") {
      window.MotionArena.Theme.set(theme);
      return {
        switched: true,
        method: "MotionArena.Theme.set",
        theme: document.documentElement.getAttribute("data-theme") || theme,
      };
    }
    document.documentElement.setAttribute("data-theme", theme);
    return { switched: true, method: "attr-fallback", theme };
  }, targetTheme);
  await page.waitForTimeout(280);
  return result;
}

async function runDomHygieneChecks(page, forbiddenNicknames, privacyPatterns) {
  return page.evaluate(({ nicknames, privPatterns }) => {
    function parseCssColor(str) {
      if (!str) return null;
      const s = String(str).trim().toLowerCase();
      if (!s || s === "none" || s === "transparent" || s.startsWith("url(")) return null;

      let m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)/i);
      if (m) {
        const a = m[4] !== undefined ? Number(m[4]) : 1;
        if (!Number.isFinite(a) || a < 0.08) return null;
        return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
      }

      m = s.match(/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/i);
      if (m) {
        const a = m[4] !== undefined ? Number(m[4]) : 1;
        if (!Number.isFinite(a) || a < 0.08) return null;
        return { r: Number(m[1]) * 255, g: Number(m[2]) * 255, b: Number(m[3]) * 255, a };
      }

      return null;
    }

    function rgbToHsl(r, g, b) {
      const rn = r / 255;
      const gn = g / 255;
      const bn = b / 255;
      const max = Math.max(rn, gn, bn);
      const min = Math.min(rn, gn, bn);
      const d = max - min;
      let h = 0;
      let s = 0;
      const l = (max + min) / 2;
      if (d > 0) {
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
        else if (max === gn) h = (bn - rn) / d + 2;
        else h = (rn - gn) / d + 4;
        h *= 60;
      }
      return { h, s, l, chroma: d };
    }

    function classifyForbiddenGreen(rgb) {
      if (!rgb) return null;
      const { h, s, l, chroma } = rgbToHsl(rgb.r, rgb.g, rgb.b);
      // Ignore grays, neutrals, blues (>=190°), violets, ambers (<=52°), crimsons.
      if (chroma < 0.045 || s < 0.16) return null;
      // Dark forest / military green (excluding dark neutral carbon surfaces).
      if (h >= 68 && h <= 168 && s >= 0.16 && l >= 0.06 && l <= 0.46) {
        return { category: "dark-military-green", h, s, l };
      }
      // Olive / khaki drab green.
      if (h >= 60 && h <= 95 && s >= 0.18 && l >= 0.14 && l <= 0.56) {
        return { category: "olive-green", h, s, l };
      }
      // Neon / bright terminal green.
      if (h >= 90 && h <= 162 && s >= 0.50 && l >= 0.34 && l <= 0.72) {
        return { category: "neon-terminal-green", h, s, l };
      }
      return null;
    }

    function describeEl(el) {
      const tag = el.tagName ? el.tagName.toLowerCase() : "node";
      const idPart = el.id ? `#${el.id}` : "";
      const rawCls = typeof el.className === "string"
        ? el.className
        : (el.className && typeof el.className.baseVal === "string" ? el.className.baseVal : "");
      const clsList = rawCls.trim().split(/\s+/).filter(Boolean).slice(0, 2);
      const clsPart = clsList.length ? `.${clsList.join(".")}` : "";
      return `${tag}${idPart}${clsPart}`;
    }

    function isInNonRenderedContainer(el) {
      const tag = el.tagName ? el.tagName.toLowerCase() : "";
      if (tag === "script" || tag === "style" || tag === "meta" || tag === "title" || tag === "head" || tag === "link" || tag === "noscript") {
        return true;
      }
      if (el.closest && el.closest("defs, clipPath, mask, symbol, template")) return true;
      return false;
    }

    const greenViolations = [];
    const checkedSeen = new Set();
    const allEls = Array.from(document.querySelectorAll("*"));
    for (const el of allEls) {
      if (isInNonRenderedContainer(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;

      const checks = [
        ["color", cs.color],
        ["backgroundColor", cs.backgroundColor],
      ];
      if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none") {
        checks.push(["borderTopColor", cs.borderTopColor]);
      }
      if (parseFloat(cs.borderRightWidth) > 0 && cs.borderRightStyle !== "none") {
        checks.push(["borderRightColor", cs.borderRightColor]);
      }
      if (parseFloat(cs.borderBottomWidth) > 0 && cs.borderBottomStyle !== "none") {
        checks.push(["borderBottomColor", cs.borderBottomColor]);
      }
      if (parseFloat(cs.borderLeftWidth) > 0 && cs.borderLeftStyle !== "none") {
        checks.push(["borderLeftColor", cs.borderLeftColor]);
      }
      if (parseFloat(cs.outlineWidth) > 0 && cs.outlineStyle !== "none") {
        checks.push(["outlineColor", cs.outlineColor]);
      }
      if (el instanceof SVGElement) {
        const fillOp = parseFloat(cs.fillOpacity);
        if (cs.fill && cs.fill !== "none" && (!Number.isFinite(fillOp) || fillOp >= 0.08)) {
          checks.push(["fill", cs.fill]);
        }
        const strokeOp = parseFloat(cs.strokeOpacity);
        const strokeW = parseFloat(cs.strokeWidth);
        if (
          cs.stroke &&
          cs.stroke !== "none" &&
          (!Number.isFinite(strokeW) || strokeW > 0) &&
          (!Number.isFinite(strokeOp) || strokeOp >= 0.08)
        ) {
          checks.push(["stroke", cs.stroke]);
        }
      }

      for (const [prop, rawVal] of checks) {
        const rgb = parseCssColor(rawVal);
        const hit = classifyForbiddenGreen(rgb);
        if (hit) {
          const sel = describeEl(el);
          const key = `${sel}|${prop}|${rawVal}`;
          if (!checkedSeen.has(key) && greenViolations.length < 30) {
            checkedSeen.add(key);
            greenViolations.push({
              selector: sel,
              prop,
              value: rawVal,
              category: hit.category,
              hsl: {
                h: Math.round(hit.h),
                s: Math.round(hit.s * 100),
                l: Math.round(hit.l * 100),
              },
            });
          }
          break;
        }
      }
    }

    const bodyText = document.body ? document.body.innerText : "";
    const foundNicknames = nicknames.filter((n) => bodyText.includes(n));
    const privacyWarnings = [];
    for (const pat of privPatterns) {
      if (bodyText.includes(pat)) {
        let count = 0;
        let idx = bodyText.indexOf(pat);
        while (idx !== -1) {
          count += 1;
          idx = bodyText.indexOf(pat, idx + pat.length);
        }
        privacyWarnings.push({ pattern: pat, count });
      }
    }

    const docEl = document.documentElement;
    const scrollWidth = docEl.scrollWidth;
    const clientWidth = docEl.clientWidth;
    const innerWidth = window.innerWidth;
    const overflowX = scrollWidth > clientWidth + 1;

    return {
      theme: docEl.getAttribute("data-theme") || "light",
      overflowX,
      scrollWidth,
      clientWidth,
      innerWidth,
      greenViolationCount: greenViolations.length,
      greenViolations,
      foundNicknames,
      privacyWarnings,
    };
  }, { nicknames: forbiddenNicknames, privPatterns: privacyPatterns });
}

async function checkA_PolarRadar(page, outDir, slug, screenshots) {
  // Expand Polar Radar if M2 renders it collapsed behind '展开极坐标雷达'.
  const expandedByTest = await page.evaluate(() => {
    const root = document.getElementById("maSlotLeaderboard") || document.body;
    const alreadySvg = root.querySelector('.ma-polar svg, [data-ma-polar] svg, .ma-polar-scope svg');
    if (alreadySvg) return false;
    const toggleBtn = Array.from(root.querySelectorAll("button")).find((b) =>
      /展开极坐标雷达|展开.*雷达/.test(b.innerText || b.getAttribute("aria-label") || "")
    );
    if (toggleBtn) {
      toggleBtn.click();
      return true;
    }
    return false;
  });
  if (expandedByTest) {
    await page.waitForTimeout(380);
  }

  const probe = await page.evaluate(() => {
    const motionApi = window.MotionArenaMotion;
    const hasRenderPolarScope = Boolean(motionApi && typeof motionApi.renderPolarScope === "function");
    const root = document.getElementById("maSlotLeaderboard") || document.body;

    // Locate polar scope container by semantic class/attribute first.
    let container = root.querySelector(
      '[data-ma-polar], .ma-polar-scope, .ma-polar-wrap, .ma-polar, [class*="polar-scope"], [class*="polar-radar"]'
    );
    let svg = container ? container.querySelector("svg") : null;

    // Fallback: inspect SVGs inside #maSlotLeaderboard for radial spokes geometry.
    if (!svg) {
      const svgs = Array.from(root.querySelectorAll("svg"));
      for (const cand of svgs) {
        if (cand.closest(".malu-power-panel, .ma-hex-scope, .maiq-root")) continue;
        const lines = cand.querySelectorAll("line").length;
        const buckets = cand.querySelectorAll("[data-bucket], [data-polar-idx], path, polygon").length;
        if (lines >= 12 || (lines >= 8 && buckets >= 12)) {
          svg = cand;
          container = cand.closest(".ma-polar, [data-ma-polar], section, div") || cand.parentElement || cand;
          break;
        }
      }
    }

    if (!svg) {
      return {
        mounted: false,
        hasRenderPolarScope,
      };
    }

    const lines = Array.from(svg.querySelectorAll("line"));
    const radialSpokes = lines.filter((ln) => {
      const x1 = parseFloat(ln.getAttribute("x1") || "0");
      const y1 = parseFloat(ln.getAttribute("y1") || "0");
      const x2 = parseFloat(ln.getAttribute("x2") || "0");
      const y2 = parseFloat(ln.getAttribute("y2") || "0");
      return Math.hypot(x2 - x1, y2 - y1) >= 8;
    }).length;
    const bucketEls = svg.querySelectorAll("[data-bucket], [data-idx], [data-index], path.ma-polar-spoke, path[data-bucket]").length;
    const circleCount = svg.querySelectorAll("circle").length;
    const pathCount = svg.querySelectorAll("path").length;

    const searchScope = container.closest("section, aside, div.ma-polar-card, div.ma-polar-scope, div.ma-polar, .malu-shell") || container;
    const scrubber = container.querySelector('input[type="range"]') || searchScope.querySelector('[data-polar-scrubber], input[type="range"][aria-label*="回放"], input[type="range"][aria-label*="对局"], input[type="range"][aria-label*="极坐标"]');
    const readoutEl = container.querySelector('[data-polar-readout], .ma-polar-readout, .ma-polar-active, .ma-polar-detail, output') ||
      searchScope.querySelector('[data-polar-readout], .ma-polar-readout, .ma-polar-active');
    const btns = Array.from((container || searchScope).querySelectorAll("button"));
    const openBtn = btns.find((b) => /查看本局回放/.test(b.innerText || b.getAttribute("aria-label") || "")) ||
      Array.from(root.querySelectorAll("button")).find((b) => /查看本局回放/.test(b.innerText || b.getAttribute("aria-label") || ""));

    return {
      mounted: true,
      hasRenderPolarScope,
      svgViewBox: svg.getAttribute("viewBox") || "",
      radialSpokes,
      lineCount: lines.length,
      bucketEls,
      circleCount,
      pathCount,
      hasScrubber: Boolean(scrubber),
      scrubberMin: scrubber ? Number(scrubber.min || 0) : null,
      scrubberMax: scrubber ? Number(scrubber.max || 0) : null,
      scrubberVal: scrubber ? Number(scrubber.value || 0) : null,
      readoutBefore: readoutEl ? (readoutEl.innerText || "").trim().slice(0, 160) : (container.innerText || "").trim().slice(0, 200),
      hasOpenReplayBtn: Boolean(openBtn),
      openBtnLabel: openBtn ? (openBtn.innerText || "").trim() : null,
    };
  });

  if (!probe.mounted) {
    return makeCheck(
      "SKIP",
      "M1/M2",
      `pending M1/M2: 20-bucket Polar Radar SVG not mounted yet (renderPolarScope=${probe.hasRenderPolarScope})`,
      probe
    );
  }

  const issues = [];
  const spokeMetric = Math.max(probe.radialSpokes, probe.bucketEls);
  if (spokeMetric < 12) {
    issues.push(`expected >=12 polar SVG spokes/buckets (target 20), found radialSpokes=${probe.radialSpokes}, bucketEls=${probe.bucketEls}`);
  }

  let scrubberUpdated = false;
  let readoutAfter = "";
  if (!probe.hasScrubber) {
    issues.push("missing polar range scrubber input[type=range]");
  } else {
    const scrubRes = await page.evaluate(() => {
      const root = document.getElementById("maSlotLeaderboard") || document.body;
      const container = root.querySelector(
        '[data-ma-polar], .ma-polar-scope, .ma-polar-wrap, .ma-polar, [class*="polar-scope"], [class*="polar-radar"]'
      ) || root;
      const scrubber = container.querySelector('input[type="range"]');
      if (!scrubber) return { ok: false, reason: "scrubber vanished" };
      const readoutEl = container.querySelector('[data-polar-readout], .ma-polar-readout, .ma-polar-active, .ma-polar-detail, output') || container;
      const beforeText = (readoutEl.innerText || "").trim();
      const beforeVal = scrubber.value;
      const min = Number(scrubber.min || 0);
      const max = Number(scrubber.max || 19);
      const nextVal = Number(beforeVal) < max ? String(Math.min(max, Number(beforeVal) + Math.max(1, Math.floor((max - min) / 3)))) : String(min);
      scrubber.value = nextVal;
      scrubber.dispatchEvent(new Event("input", { bubbles: true }));
      scrubber.dispatchEvent(new Event("change", { bubbles: true }));
      const afterText = (readoutEl.innerText || "").trim();
      return {
        ok: true,
        beforeVal,
        nextVal: scrubber.value,
        beforeText: beforeText.slice(0, 160),
        afterText: afterText.slice(0, 160),
        textChanged: afterText !== beforeText,
      };
    });
    await page.waitForTimeout(200);
    scrubberUpdated = Boolean(scrubRes.ok && scrubRes.textChanged && scrubRes.nextVal !== scrubRes.beforeVal);
    readoutAfter = scrubRes.afterText || "";
    if (!scrubberUpdated) {
      issues.push(`polar scrubber did not update readout (${scrubRes.beforeVal}->${scrubRes.nextVal}, changed=${scrubRes.textChanged})`);
    }
  }

  const polarShot = path.join(outDir, `${slug}-check-a-polar-radar.png`);
  await page.screenshot({ path: polarShot, fullPage: false });
  screenshots.push({ file: polarShot, caption: `Check (a) Polar Radar (${slug})` });

  let openedTheatre = false;
  if (!probe.hasOpenReplayBtn) {
    issues.push("missing '查看本局回放' button in polar radar");
  } else {
    const clicked = await page.evaluate(() => {
      const root = document.getElementById("maSlotLeaderboard") || document.body;
      const btn = Array.from(root.querySelectorAll("button")).find((b) =>
        /查看本局回放/.test(b.innerText || b.getAttribute("aria-label") || "")
      );
      if (!btn) return false;
      btn.click();
      return true;
    });
    if (clicked) {
      await page.waitForTimeout(450);
      openedTheatre = await page.evaluate(() => {
        const d = document.querySelector('.malu-drawer, [role="dialog"][aria-modal="false"]');
        return Boolean(d && !d.hidden && getComputedStyle(d).display !== "none");
      });
    }
    if (!openedTheatre) {
      issues.push("clicking '查看本局回放' did not open Playback Theatre drawer");
    }
  }

  const metrics = {
    ...probe,
    scrubberUpdated,
    readoutAfter,
    openedTheatre,
  };
  if (issues.length > 0) {
    return makeCheck("FAIL", "M1/M2", issues.join("; "), metrics);
  }
  return makeCheck(
    "PASS",
    "M1/M2",
    `Polar SVG (${probe.radialSpokes} spokes, ${probe.bucketEls} buckets), scrubber updates readout, '查看本局回放' opened theatre`,
    metrics
  );
}

async function checkB_PlaybackTheatre(page, outDir, slug, screenshots, replayShardSet, mode) {
  // Open drawer if not already opened by check (a).
  let drawerOpen = await page.evaluate(() => {
    const d = document.querySelector('.malu-drawer, [role="dialog"][aria-modal="false"]');
    return Boolean(d && !d.hidden && getComputedStyle(d).display !== "none");
  });

  if (!drawerOpen) {
    const opened = await page.evaluate(() => {
      const lb = document.getElementById("maSlotLeaderboard") || document.body;
      const btn = Array.from(lb.querySelectorAll("button")).find((b) =>
        /查看本局回放/.test(b.innerText || b.getAttribute("aria-label") || "")
      ) || lb.querySelector('tr.malu-row button[data-act="open-model"], tr.malu-row button.malu-btn');
      if (!btn) return false;
      btn.click();
      return true;
    });
    if (!opened) {
      return makeCheck("FAIL", "M2", "no button found to open Playback Theatre / replay drawer");
    }
    await page.waitForTimeout(350);
  }

  // Wait up to 4000ms for JSONP shard load to complete (file:// Chrome allows script tags).
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    const stillLoading = await page.evaluate(() => {
      const d = document.querySelector('.malu-drawer, [role="dialog"][aria-modal="false"]');
      if (!d || d.hidden) return false;
      return /正在按需加载|加载 JSONP 分片/.test(d.innerText || "");
    });
    if (!stillLoading) break;
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(200);

  const info = await page.evaluate(() => {
    const d = document.querySelector('.malu-drawer, [role="dialog"][aria-modal="false"]');
    if (!d || d.hidden || getComputedStyle(d).display === "none") return { open: false };
    const text = d.innerText || "";
    const uidMatch = text.match(/UID:\s*([a-zA-Z0-9_-]+)/);
    const uid = uidMatch ? uidMatch[1] : (d.getAttribute("data-uid") || "");
    const isFallback = /摘要回退/.test(text);
    const isLoadedShard = /已加载分片|LRU 命中|JSONP/i.test(text) && !isFallback;
    const stepEls = d.querySelectorAll(".malu-step, [data-turn], .ma-turn-item, [class*='turn-card']").length;
    const cotEls = d.querySelectorAll(".malu-step-cot, [class*='inner-os'], [class*='inner_os'], [data-channel='inner_os']").length;
    const speechEls = d.querySelectorAll("[class*='public-speech'], [class*='public_speech'], [data-channel='public_speech']").length;
    const btns = Array.from(d.querySelectorAll("button"));
    const playBtn = btns.find((b) => /播放|暂停|\bplay\b|\bpause\b/i.test(b.innerText || b.getAttribute("aria-label") || "") || /play/i.test(b.getAttribute("data-act") || ""));
    const scrubber = d.querySelector('input[type="range"]');
    const hasInnerLabel = /inner[_\s]?os|内心\s*OS|内心独白|思考|CoT/i.test(text);
    const hasSpeechLabel = /public[_\s]?speech|公开发言|喊话|台词/i.test(text);
    return {
      open: true,
      uid,
      isFallback,
      isLoadedShard,
      stepEls,
      cotEls,
      speechEls,
      hasInnerLabel,
      hasSpeechLabel,
      hasPlayBtn: Boolean(playBtn),
      playBtnLabel: playBtn ? (playBtn.innerText || playBtn.getAttribute("aria-label") || "").trim() : null,
      playPressedBefore: playBtn ? playBtn.getAttribute("aria-pressed") : null,
      hasScrubber: Boolean(scrubber),
      scrubberMin: scrubber ? Number(scrubber.min || 0) : null,
      scrubberMax: scrubber ? Number(scrubber.max || 0) : null,
      scrubberVal: scrubber ? Number(scrubber.value || 0) : null,
      textHead: text.slice(0, 420),
    };
  });

  if (!info.open) {
    return makeCheck("FAIL", "M2", "Playback Theatre drawer did not remain open");
  }

  const shard = readReplayShard(info.uid);
  const shardExists = Boolean(shard && shard.exists) || replayShardSet.has(info.uid);

  const shotPath = path.join(outDir, `${slug}-check-b-playback-theatre.png`);
  await page.screenshot({ path: shotPath, fullPage: false });
  screenshots.push({ file: shotPath, caption: `Check (b) Playback Theatre (${slug})` });

  // Detect whether M2 theatre upgrades have been mounted yet.
  const hasTheatreControls = info.hasPlayBtn || info.hasScrubber;
  if (!hasTheatreControls && info.isFallback) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(180);
    if (mode === "smoke-only") {
      return makeCheck(
        "SKIP",
        "M2",
        `pending M2: UID ${info.uid} shardExists=${shardExists} (${shard && shard.turns ? `${shard.turns} turns` : "unknown"}) fell back to 摘要回退 and Play/Pause + Turn Scrubber not yet mounted`,
        { ...info, shardExists, shardTurns: shard ? shard.turns : null }
      );
    }
    return makeCheck(
      "FAIL",
      "M2",
      `Playback Theatre missing replay_timeline parser/controls: UID ${info.uid} (shardExists=${shardExists}, turns=${shard ? shard.turns : "?"}) fell back to 摘要回退`,
      { ...info, shardExists, shardTurns: shard ? shard.turns : null }
    );
  }

  const issues = [];
  if (shardExists && info.isFallback) {
    issues.push(`drawer showed '摘要回退' even though data/replays/${info.uid}.js exists on disk (turns=${shard ? shard.turns : "?"})`);
  }
  if (shard && shard.parsed && shard.turns >= 2) {
    const matchedInner = shard.hasInnerOs && (info.cotEls > 0 || info.hasInnerLabel || (shard.innerSample && info.textHead.includes(shard.innerSample.slice(0, 8))));
    const matchedSpeech = shard.hasPublicSpeech && (info.speechEls > 0 || info.hasSpeechLabel || (shard.speechSample && info.textHead.includes(shard.speechSample.slice(0, 8))));
    if (shard.hasInnerOs && !matchedInner) {
      // Check full drawer text in case current single turn isn't at offset 0.
      const fullText = await page.evaluate(() => {
        const d = document.querySelector('.malu-drawer, [role="dialog"][aria-modal="false"]');
        return d ? d.innerText || "" : "";
      });
      if (!/inner[_\s]?os|内心\s*OS|内心独白|思考|CoT/i.test(fullText) && (!shard.innerSample || !fullText.includes(shard.innerSample.slice(0, 8)))) {
        issues.push(`shard has inner_os but theatre did not display inner_os content`);
      }
    }
    if (shard.hasPublicSpeech && !matchedSpeech) {
      const fullText = await page.evaluate(() => {
        const d = document.querySelector('.malu-drawer, [role="dialog"][aria-modal="false"]');
        return d ? d.innerText || "" : "";
      });
      if (!/public[_\s]?speech|公开发言|喊话|台词/i.test(fullText) && (!shard.speechSample || !fullText.includes(shard.speechSample.slice(0, 8)))) {
        issues.push(`shard has public_speech but theatre did not display public_speech content`);
      }
    }
  }

  if (info.stepEls < 2 && !(info.hasScrubber && info.scrubberMax >= 1)) {
    issues.push(`expected multi-turn replay_timeline (>=2 turns or scrubber max>=1), saw stepEls=${info.stepEls}, scrubberMax=${info.scrubberMax}`);
  }

  // Exercise Play/Pause toggle.
  let playToggled = false;
  if (!info.hasPlayBtn) {
    issues.push("missing Play/Pause toggle button in Playback Theatre");
  } else {
    const playRes = await page.evaluate(() => {
      const d = document.querySelector('.malu-drawer, [role="dialog"][aria-modal="false"]');
      if (!d) return { ok: false };
      const btn = Array.from(d.querySelectorAll("button")).find((b) =>
        /播放|暂停|\bplay\b|\bpause\b/i.test(b.innerText || b.getAttribute("aria-label") || "") || /play/i.test(b.getAttribute("data-act") || "")
      );
      if (!btn) return { ok: false };
      const beforeLbl = (btn.innerText || btn.getAttribute("aria-label") || "").trim();
      const beforePressed = btn.getAttribute("aria-pressed");
      btn.click();
      const afterLbl = (btn.innerText || btn.getAttribute("aria-label") || "").trim();
      const afterPressed = btn.getAttribute("aria-pressed");
      return {
        ok: true,
        beforeLbl,
        afterLbl,
        beforePressed,
        afterPressed,
        changed: afterLbl !== beforeLbl || afterPressed !== beforePressed,
      };
    });
    await page.waitForTimeout(250);
    // Pause again so scrubber test is deterministic.
    await page.evaluate(() => {
      const d = document.querySelector('.malu-drawer, [role="dialog"][aria-modal="false"]');
      if (!d) return;
      const btn = Array.from(d.querySelectorAll("button")).find((b) =>
        /暂停|\bpause\b/i.test(b.innerText || b.getAttribute("aria-label") || "")
      );
      if (btn) btn.click();
    });
    playToggled = Boolean(playRes.ok && playRes.changed);
    if (!playToggled) {
      issues.push(`Play/Pause button did not toggle state (${JSON.stringify(playRes)})`);
    }
  }

  // Exercise Turn Scrubber.
  let scrubberChangedTurn = false;
  if (!info.hasScrubber) {
    issues.push("missing Turn Scrubber input[type=range] in Playback Theatre");
  } else {
    const scrubRes = await page.evaluate(() => {
      const d = document.querySelector('.malu-drawer, [role="dialog"][aria-modal="false"]');
      if (!d) return { ok: false };
      const scrubber = d.querySelector('input[type="range"]');
      if (!scrubber) return { ok: false };
      const bodyBefore = (d.querySelector(".malu-drawer-body") || d).innerText || "";
      const valBefore = scrubber.value;
      const max = Number(scrubber.max || 1);
      const min = Number(scrubber.min || 0);
      const target = Number(valBefore) < max ? String(Math.min(max, Number(valBefore) + Math.max(1, Math.floor((max - min) / 2)))) : String(min);
      scrubber.value = target;
      scrubber.dispatchEvent(new Event("input", { bubbles: true }));
      scrubber.dispatchEvent(new Event("change", { bubbles: true }));
      const bodyAfter = (d.querySelector(".malu-drawer-body") || d).innerText || "";
      const activeEl = d.querySelector("[data-turn].is-active, .malu-step.is-active, [aria-current='step']");
      return {
        ok: true,
        valBefore,
        valAfter: scrubber.value,
        bodyChanged: bodyAfter !== bodyBefore,
        activeTurn: activeEl ? (activeEl.getAttribute("data-turn") || String(activeEl.innerText || activeEl.textContent || "").trim().slice(0, 24)) : null,
      };
    });
    scrubberChangedTurn = Boolean(scrubRes.ok && scrubRes.valAfter !== scrubRes.valBefore && (scrubRes.bodyChanged || scrubRes.activeTurn));
    if (!scrubberChangedTurn) {
      issues.push(`Turn Scrubber did not update active turn/content (${JSON.stringify(scrubRes)})`);
    }
  }

  // Close drawer cleanly via Escape.
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  const closedOnEsc = await page.evaluate(() => {
    const d = document.querySelector('.malu-drawer, [role="dialog"][aria-modal="false"]');
    return !d || d.hidden || getComputedStyle(d).display === "none";
  });
  if (!closedOnEsc) {
    issues.push("Playback Theatre drawer did not close on Escape");
  }

  const metrics = {
    ...info,
    shardExists,
    shardTurns: shard ? shard.turns : null,
    playToggled,
    scrubberChangedTurn,
    closedOnEsc,
  };
  if (issues.length > 0) {
    return makeCheck("FAIL", "M2", issues.join("; "), metrics);
  }
  return makeCheck(
    "PASS",
    "M2",
    `JSONP shard ${info.uid} loaded (${shard ? shard.turns : info.stepEls} turns, inner_os/public_speech rendered), Play/Pause & Turn Scrubber verified`,
    metrics
  );
}

async function checkC_OdometerKpi(page, outDir, slug, screenshots) {
  await ensureStageLeaderboard(page);
  const before = await page.evaluate(() => {
    const lb = document.getElementById("maSlotLeaderboard") || document.body;
    const odos = Array.from(lb.querySelectorAll(".ma-odo"));
    const kpiRow = lb.querySelector(".malu-kpi-row");
    const kpiText = kpiRow ? (kpiRow.innerText || "").trim() : "";
    const texts = odos.map((el) => (el.innerText || el.textContent || "").trim());
    const badTokens = texts.filter((t) => !t || /\bNaN\b|\bundefined\b|\bnull\b/i.test(t));
    const hasRollerChild = odos.some((el) => el.querySelectorAll("span, [class*='odo'], [class*='digit']").length > 0);
    return {
      hasRenderOdometer: Boolean(window.MotionArenaMotion && typeof window.MotionArenaMotion.renderOdometer === "function"),
      odoCount: odos.length,
      texts,
      badTokens,
      hasRollerChild,
      kpiText,
    };
  });

  if (before.odoCount === 0) {
    return makeCheck(
      "SKIP",
      "M1/M2",
      `pending M1/M2: .ma-odo odometer digit rollers not mounted on Hero KPIs yet (renderOdometer=${before.hasRenderOdometer})`,
      before
    );
  }

  const issues = [];
  if (before.badTokens.length > 0) {
    issues.push(`Track A .ma-odo contains invalid values: ${JSON.stringify(before.badTokens)}`);
  }

  // Switch Track A -> Track B.
  await page.evaluate(() => {
    const btn = document.querySelector('#maSlotLeaderboard button[data-act="set-track"][data-track="track_b"]');
    if (btn) btn.click();
  });
  await page.waitForTimeout(400);

  const afterB = await page.evaluate(() => {
    const lb = document.getElementById("maSlotLeaderboard") || document.body;
    const odos = Array.from(lb.querySelectorAll(".ma-odo"));
    const texts = odos.map((el) => (el.innerText || el.textContent || "").trim());
    const badTokens = texts.filter((t) => !t || /\bNaN\b|\bundefined\b|\bnull\b/i.test(t));
    const kpiRow = lb.querySelector(".malu-kpi-row");
    return {
      odoCount: odos.length,
      texts,
      badTokens,
      kpiText: kpiRow ? (kpiRow.innerText || "").trim() : "",
      trackBActive: lb.querySelector('button[data-act="set-track"][data-track="track_b"]')?.getAttribute("aria-pressed") === "true",
    };
  });

  if (!afterB.trackBActive) issues.push("could not switch to Track B");
  if (afterB.odoCount === 0) issues.push(".ma-odo rollers disappeared on Track B");
  if (afterB.badTokens.length > 0) issues.push(`Track B .ma-odo contains invalid values: ${JSON.stringify(afterB.badTokens)}`);

  const shotB = path.join(outDir, `${slug}-check-c-odometer-track-b.png`);
  await page.screenshot({ path: shotB, fullPage: false });
  screenshots.push({ file: shotB, caption: `Check (c) Odometer Track B (${slug})` });

  // Switch back to Track A.
  await page.evaluate(() => {
    const btn = document.querySelector('#maSlotLeaderboard button[data-act="set-track"][data-track="track_a"]');
    if (btn) btn.click();
  });
  await page.waitForTimeout(400);

  const afterA = await page.evaluate(() => {
    const lb = document.getElementById("maSlotLeaderboard") || document.body;
    const odos = Array.from(lb.querySelectorAll(".ma-odo"));
    const texts = odos.map((el) => (el.innerText || el.textContent || "").trim());
    const badTokens = texts.filter((t) => !t || /\bNaN\b|\bundefined\b|\bnull\b/i.test(t));
    return { odoCount: odos.length, texts, badTokens };
  });
  if (afterA.odoCount === 0 || afterA.badTokens.length > 0) {
    issues.push(`Track A restoration invalid .ma-odo: count=${afterA.odoCount}, bad=${JSON.stringify(afterA.badTokens)}`);
  }

  const metrics = { before, afterB, afterA };
  if (issues.length > 0) {
    return makeCheck("FAIL", "M1/M2", issues.join("; "), metrics);
  }
  return makeCheck(
    "PASS",
    "M1/M2",
    `${before.odoCount} .ma-odo rollers rendered on Hero KPIs, clean Track A↔B switch with zero NaN/undefined`,
    metrics
  );
}

async function checkD_SparklineAndLed(page) {
  await ensureStageLeaderboard(page);
  const info = await page.evaluate(() => {
    const api = window.MotionArenaMotion;
    const hasRenderSparkline = Boolean(api && typeof api.renderSparkline === "function");
    const hasRenderSpeedLed = Boolean(api && typeof api.renderSpeedLed === "function");
    const lb = document.getElementById("maSlotLeaderboard") || document.body;
    const rows = Array.from(lb.querySelectorAll("table.malu-table tbody tr.malu-row"));

    const sparkSvgs = [];
    const badSparks = [];
    for (const row of rows) {
      const svgs = Array.from(row.querySelectorAll("svg"));
      const match = svgs.find((svg) => {
        const cls = String(svg.getAttribute("class") || "");
        const vb = (svg.getAttribute("viewBox") || "").trim().split(/\s+/).map(Number);
        const w = parseFloat(svg.getAttribute("width") || "0") || (vb.length === 4 ? vb[2] : 0) || svg.getBoundingClientRect().width;
        const h = parseFloat(svg.getAttribute("height") || "0") || (vb.length === 4 ? vb[3] : 0) || svg.getBoundingClientRect().height;
        const isNamed = /spark/i.test(cls) || Boolean(svg.closest(".ma-sparkline, .ma-spark, [data-sparkline]"));
        const isSized = w >= 60 && w <= 110 && h >= 14 && h <= 34;
        return isNamed || isSized;
      });
      if (match) {
        const vb = match.getAttribute("viewBox") || "";
        const rect = match.getBoundingClientRect();
        const primitives = match.querySelectorAll("path[d], polyline[points], polygon[points], line, circle").length;
        sparkSvgs.push({ viewBox: vb, width: Math.round(rect.width), height: Math.round(rect.height), primitives });
        if (primitives === 0) badSparks.push("sparkline SVG has 0 drawn primitives");
      }
    }

    const leds = [];
    const badLeds = [];
    for (const row of rows) {
      // Prefer the inner ARIA meter (.ma-led[role="meter"]) over wrapper/badge elements.
      const led = row.querySelector('.ma-led[role="meter"], .ma-led, .ma-speed-led, .ma-led-gauge, [data-speed-led], [role="meter"]');
      if (led) {
        const childSegs = led.querySelectorAll("span.ma-led-seg, i, b, rect").length;
        const anyChildren = led.querySelectorAll("span, i, b, rect, div").length;
        const isAriaMeter = led.getAttribute("role") === "meter";
        const ariaMax = Number(led.getAttribute("aria-valuemax") || "0");
        const ariaNow = Number(led.getAttribute("aria-valuenow") || "NaN");
        const dataCells = led.hasAttribute("data-cells") ? Number(led.getAttribute("data-cells")) : null;
        const hasFill = Boolean(led.querySelector(".ma-led-fill"));
        const cs = getComputedStyle(led);
        const cssSegmented = /gradient/i.test(cs.backgroundImage || "") || /gradient/i.test(cs.maskImage || "") || /gradient/i.test(cs.webkitMaskImage || "");
        const meterValid = isAriaMeter && ariaMax >= 5 && Number.isFinite(ariaNow) && ariaNow >= 0 && ariaNow <= ariaMax && (hasFill || cssSegmented);
        const segCount = Math.max(childSegs, anyChildren, meterValid ? ariaMax : 0);
        leds.push({
          segs: segCount,
          meterValid,
          ariaMax,
          ariaNow,
          dataCells,
          hasFill,
          cssSegmented,
          cls: String(led.className || "").slice(0, 60),
        });
        if (!meterValid && segCount < 3) {
          badLeds.push(`LED gauge has only ${segCount} segments (<3) and is not a valid segmented ARIA meter`);
        }
      }
    }

    return {
      hasRenderSparkline,
      hasRenderSpeedLed,
      rowCount: rows.length,
      sparkCount: sparkSvgs.length,
      sampleSpark: sparkSvgs[0] || null,
      badSparks,
      ledCount: leds.length,
      sampleLed: leds[0] || null,
      badLeds,
    };
  });

  if (info.sparkCount === 0 && info.ledCount === 0) {
    return makeCheck(
      "SKIP",
      "M1/M2",
      `pending M1/M2: Stage row 84x22 sparklines & segmented LED gauges not mounted yet (renderSparkline=${info.hasRenderSparkline}, renderSpeedLed=${info.hasRenderSpeedLed})`,
      info
    );
  }

  const issues = [];
  if (info.sparkCount === 0) issues.push("missing per-row 84x22 inline SVG sparklines");
  if (info.ledCount === 0) issues.push("missing per-row segmented LED speed-tier gauges");
  issues.push(...info.badSparks, ...info.badLeds);

  if (issues.length > 0) {
    return makeCheck("FAIL", "M1/M2", issues.join("; "), info);
  }
  return makeCheck(
    "PASS",
    "M1/M2",
    `${info.sparkCount}/${info.rowCount} row sparklines (${info.sampleSpark.width}x${info.sampleSpark.height}, vb="${info.sampleSpark.viewBox}") & ${info.ledCount}/${info.rowCount} segmented LED gauges (${info.sampleLed.segs} segs)`,
    info
  );
}

async function checkE_HexScopeAndFxToggle(page, outDir, slug, screenshots) {
  await ensureStageLeaderboard(page);
  const probe = await page.evaluate(() => {
    const api = window.MotionArenaMotion;
    const hasRenderHexScope = Boolean(api && typeof api.renderHexScope === "function");
    const hasFxApi = Boolean(api && typeof api.isFxEnabled === "function" && typeof api.setFxEnabled === "function");
    const panel = document.querySelector(".malu-power-panel, .ma-hex-scope, [data-ma-hex]") || document.getElementById("maSlotLeaderboard");
    const hexSvg = panel ? panel.querySelector(".ma-hex-scope svg, [data-ma-hex] svg, svg.ma-hex-svg, svg") : null;
    const sweep = document.querySelector(".ma-hex-sweep, [class*='hex-sweep']");
    const ping = document.querySelector(".ma-hex-ping, [class*='hex-ping']");
    const fxBtn = Array.from(document.querySelectorAll("button")).find((b) =>
      /动效\s*[:：]\s*[开关]|动效|FX/i.test(b.innerText || b.getAttribute("aria-label") || "") ||
      b.hasAttribute("data-fx-toggle") ||
      /fx/i.test(b.getAttribute("data-act") || "")
    );
    const sweepStyle = sweep ? getComputedStyle(sweep) : null;
    return {
      hasRenderHexScope,
      hasFxApi,
      hasHexSvg: Boolean(hexSvg),
      hasSweep: Boolean(sweep),
      hasPing: Boolean(ping),
      sweepAnimName: sweepStyle ? sweepStyle.animationName : null,
      sweepPlayState: sweepStyle ? sweepStyle.animationPlayState : null,
      hasFxBtn: Boolean(fxBtn),
      fxBtnText: fxBtn ? (fxBtn.innerText || "").trim() : null,
      fxOffAttrBefore: document.documentElement.getAttribute("data-fx-off"),
    };
  });

  if (!probe.hasSweep && !probe.hasFxBtn) {
    return makeCheck(
      "SKIP",
      "M1/M2",
      `pending M1/M2: 6-axis Hex SVG sweep wedge (.ma-hex-sweep) and '动效: 关' toggle not mounted yet (renderHexScope=${probe.hasRenderHexScope})`,
      probe
    );
  }

  const issues = [];
  if (!probe.hasHexSvg) issues.push("missing 6-axis Hex SVG inside ARENA POWER panel");
  if (!probe.hasSweep) issues.push("missing .ma-hex-sweep sweep wedge element");
  if (!probe.hasFxBtn) issues.push("missing '动效: 关' / FX toggle button");

  // Capture FX ON state framed on the Hex Scope / ARENA POWER panel.
  await page.evaluate(() => {
    const panel = document.querySelector(".malu-power-panel, .ma-hex-scope, [data-ma-hex]");
    if (panel) panel.scrollIntoView({ behavior: "instant", block: "center" });
  });
  await page.waitForTimeout(160);
  const shotOn = path.join(outDir, `${slug}-check-e-hex-fx-on.png`);
  await page.screenshot({ path: shotOn, fullPage: false });
  screenshots.push({ file: shotOn, caption: `Check (e) Hex Scope FX ON (${slug})` });

  // Test axis spotlight hover / :has() interaction.
  const spotlightRes = await page.evaluate(() => {
    const panel = document.querySelector(".malu-power-panel, .ma-hex-scope, [data-ma-hex]");
    if (!panel) return { tested: false, reason: "no panel" };
    const dimTarget = panel.querySelector("[data-dim], [data-axis], .ma-hex-axis, .malu-bar-row");
    if (!dimTarget) return { tested: false, reason: "no dim target" };
    const beforeCls = panel.className;
    const beforeAttr = panel.getAttribute("data-active-dim") || panel.getAttribute("data-focus-axis") || "";
    dimTarget.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
    dimTarget.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    const afterCls = panel.className;
    const afterAttr = panel.getAttribute("data-active-dim") || panel.getAttribute("data-focus-axis") || "";
    const anySpotlightClass = Boolean(
      panel.querySelector(".is-spotlight, .is-focused, .is-dimmed, [data-axis-active='true'], .ma-hex-focused")
    );
    const hasCssRule = Array.from(document.styleSheets).some((ss) => {
      try {
        return Array.from(ss.cssRules || []).some((r) => /:has\(/.test(r.selectorText || "") && /hex|dim|axis|power|malu-bar/i.test(r.selectorText || ""));
      } catch (_e) {
        return false;
      }
    });
    dimTarget.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
    return {
      tested: true,
      hasCssRule,
      stateChanged: afterCls !== beforeCls || afterAttr !== beforeAttr || anySpotlightClass,
      anySpotlightClass,
      beforeAttr,
      afterAttr,
    };
  });
  if (spotlightRes.tested && !spotlightRes.stateChanged && !spotlightRes.hasCssRule) {
    issues.push("Hex spotlight neither toggled active state nor exposed a CSS :has() axis rule");
  }

  // Test '动效: 关' toggle pauses continuous animations & sets html[data-fx-off="true"].
  let fxOffState = null;
  if (probe.hasFxBtn) {
    const toggleRes = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll("button")).find((b) =>
        /动效\s*[:：]\s*[开关]|动效|FX/i.test(b.innerText || b.getAttribute("aria-label") || "") ||
        b.hasAttribute("data-fx-toggle") ||
        /fx/i.test(b.getAttribute("data-act") || "")
      );
      if (!btn) return { ok: false };
      if (document.documentElement.getAttribute("data-fx-off") !== "true") {
        btn.click();
      }
      const attr = document.documentElement.getAttribute("data-fx-off");
      const label = (btn.innerText || "").trim();
      const animNodes = Array.from(document.querySelectorAll(".ma-hex-sweep, .ma-hex-ping"));
      const animStates = animNodes.map((el) => {
        const cs = getComputedStyle(el);
        return {
          cls: String(el.className || "").slice(0, 40),
          animationName: cs.animationName,
          animationPlayState: cs.animationPlayState,
        };
      });
      return { ok: true, attr, label, animStates };
    });
    await page.waitForTimeout(200);
    fxOffState = toggleRes;
    if (!toggleRes.ok || toggleRes.attr !== "true") {
      issues.push(`clicking FX toggle did not set html[data-fx-off="true"] (got ${JSON.stringify(toggleRes.attr)})`);
    }
    const stillRunning = (toggleRes.animStates || []).filter(
      (s) => s.animationName !== "none" && s.animationPlayState !== "paused"
    );
    if (stillRunning.length > 0) {
      issues.push(`continuous animations still running under data-fx-off="true": ${JSON.stringify(stillRunning)}`);
    }

    // Capture FX OFF shot framed on the Hex Scope / ARENA POWER panel.
    await page.evaluate(() => {
      const panel = document.querySelector(".malu-power-panel, .ma-hex-scope, [data-ma-hex]");
      if (panel) panel.scrollIntoView({ behavior: "instant", block: "center" });
    });
    await page.waitForTimeout(160);
    const shotOff = path.join(outDir, `${slug}-check-e-hex-fx-off.png`);
    await page.screenshot({ path: shotOff, fullPage: false });
    screenshots.push({ file: shotOff, caption: `Check (e) Hex Scope FX OFF (${slug})` });

    // Restore FX ON.
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll("button")).find((b) =>
        /动效\s*[:：]\s*[开关]|动效|FX/i.test(b.innerText || b.getAttribute("aria-label") || "") ||
        b.hasAttribute("data-fx-toggle") ||
        /fx/i.test(b.getAttribute("data-act") || "")
      );
      if (btn && document.documentElement.getAttribute("data-fx-off") === "true") {
        btn.click();
      }
    });
    await page.waitForTimeout(180);
  }

  const metrics = { ...probe, spotlightRes, fxOffState };
  if (issues.length > 0) {
    return makeCheck("FAIL", "M1/M2", issues.join("; "), metrics);
  }
  return makeCheck(
    "PASS",
    "M1/M2",
    `Hex sweep wedge active (${probe.sweepAnimName}), spotlight=${spotlightRes.stateChanged || spotlightRes.hasCssRule}, FX toggle sets data-fx-off="true" and pauses animations`,
    metrics
  );
}

async function checkF_IqTrendAndHeatmap(page, outDir, slug, screenshots, mode) {
  // Navigate to #iq via #maHeaderIqPill (or hash fallback).
  const pill = page.locator("#maHeaderIqPill");
  if ((await pill.count()) > 0) {
    await pill.click();
  } else {
    await page.evaluate(() => {
      window.location.hash = "#leaderboard?mode=radar&tab=iq";
    });
  }
  await page.waitForTimeout(650);

  // Verify IQ heatmap & trend SVG.
  const info = await page.evaluate(() => {
    const host = document.querySelector("#maSlotLeaderboard, #maSlotIq") || document.body;
    const table = host.querySelector("table.maiq-matrix-table");
    const dimHeaders = table
      ? Array.from(table.querySelectorAll("thead th")).slice(1).map((th) => (th.innerText || "").trim()).filter(Boolean)
      : [];
    const modelRows = table ? table.querySelectorAll("tbody tr").length : 0;
    const cellScores = table
      ? Array.from(table.querySelectorAll("tbody button.maiq-cell .maiq-cell-top"))
          .map((el) => parseFloat((el.innerText || "").replace(/[^0-9.-]/g, "")))
          .filter((v) => Number.isFinite(v))
      : [];
    const missingCells = table
      ? table.querySelectorAll('tbody button.maiq-cell[data-missing="true"], tbody button.maiq-cell.maiq-cell-missing').length
      : 0;
    const totalCells = table ? table.querySelectorAll("tbody button.maiq-cell").length : 0;
    const activeDateBtn = host.querySelector('.maiq-date-btn[aria-pressed="true"], button[data-action="select-date"][aria-pressed="true"]');
    const activeDateLabel = activeDateBtn ? (activeDateBtn.innerText || "").trim() : "";
    const maxScore = cellScores.length ? Math.max(...cellScores) : null;
    const minScore = cellScores.length ? Math.min(...cellScores) : null;
    const fullText = (host.innerText || "");
    const hasPtScaleText = /0\s*[–—-]\s*100\s*pt|0\s*[–—-]\s*100\s*分|100pt|0\s*[–—-]\s*100/i.test(fullText) || (maxScore !== null && maxScore > 1.5 && maxScore <= 100.5);

    // Search specifically for the IQ trend chart SVG (prefer svg.maiq-itr-svg BEFORE generic .maiq-itr svg!).
    let trendSvg = host.querySelector("svg.maiq-itr-svg") || host.querySelector(".maiq-itr .maiq-itr-stage svg");
    let trendContainer = trendSvg ? (trendSvg.closest(".maiq-itr, section, article, div") || trendSvg.parentElement) : null;
    if (!trendSvg) {
      const headingNodes = Array.from(host.querySelectorAll(".maiq-itr-title, h2, h3, h4"));
      for (const el of headingNodes) {
        if (/智力变化趋势/.test(el.innerText || "")) {
          const cand = el.closest(".maiq-itr, section, article, div[class*='trend'], div[class*='chart'], div.maiq-panel") || el.parentElement;
          const s = cand ? (cand.querySelector("svg.maiq-itr-svg") || cand.querySelector("svg")) : null;
          if (s) {
            trendContainer = cand;
            trendSvg = s;
            break;
          }
        }
      }
    }
    const curves = trendSvg
      ? trendSvg.querySelectorAll("path.maiq-itr-line[d], path[d], polyline[points]").length
      : 0;
    const circles = trendSvg ? Array.from(trendSvg.querySelectorAll("circle")) : [];
    const hollowDots = circles.filter((c) => {
      const cs = getComputedStyle(c);
      const fillAttr = (c.getAttribute("fill") || "").toLowerCase();
      const strokeAttr = (c.getAttribute("stroke") || "").toLowerCase();
      const r = parseFloat(c.getAttribute("r") || "0");
      if (r <= 0) return false;
      const hasStroke = (strokeAttr && strokeAttr !== "none") || (cs.stroke && cs.stroke !== "none");
      const isHollow = fillAttr === "none" || fillAttr === "transparent" ||
        /var\(--(?:ma|maiq)-(?:bg|surface)\)/.test(fillAttr) ||
        c.classList.contains("is-hollow") ||
        c.getAttribute("data-hollow") === "true" ||
        /#fff|#ffffff|rgb\(255,\s*255,\s*255\)|#0b0d10|#14171c|rgb\(11,\s*13,\s*16\)|rgb\(20,\s*23,\s*28\)/i.test(cs.fill || "");
      return hasStroke && isHollow;
    }).length;
    const hitTargets = trendSvg ? trendSvg.querySelectorAll(".maiq-itr-hit").length : 0;

    return {
      hash: window.location.hash,
      hasTable: Boolean(table),
      dimHeaders,
      modelRows,
      totalCells,
      missingCells,
      scoreSampleCount: cellScores.length,
      activeDateLabel,
      minScore,
      maxScore,
      hasPtScaleText,
      hasTrendHeading: /智力变化趋势/.test(fullText),
      hasTrendSvg: Boolean(trendSvg),
      trendSvgClass: trendSvg ? String(trendSvg.getAttribute("class") || "") : "",
      curves,
      totalCircles: circles.length,
      hollowDots,
      hitTargets,
    };
  });

  // Scroll trend chart into view before taking screenshot.
  await page.evaluate(() => {
    const el = document.querySelector(".maiq-itr, table.maiq-matrix-table");
    if (el) el.scrollIntoView({ behavior: "instant", block: "start" });
  });
  await page.waitForTimeout(180);

  const shotPath = path.join(outDir, `${slug}-check-f-iq-trend-heatmap.png`);
  await page.screenshot({ path: shotPath, fullPage: false });
  screenshots.push({ file: shotPath, caption: `Check (f) IQ Trend & Heatmap (${slug})` });

  if (!info.hasTable || info.modelRows < 1 || info.dimHeaders.length < 4) {
    return makeCheck(
      "FAIL",
      "M3",
      `Models x 6 Dims heatmap missing or malformed (hasTable=${info.hasTable}, rows=${info.modelRows}, dims=${info.dimHeaders.length})`,
      info
    );
  }

  if (!info.hasTrendSvg) {
    if (mode === "smoke-only") {
      return makeCheck(
        "SKIP",
        "M3",
        `pending M3: heatmap PASS (${info.modelRows} models x ${info.dimHeaders.length} dims, populated=${info.scoreSampleCount}/${info.totalCells}, max=${info.maxScore}), waiting for '智力变化趋势' hollow-dot SVG chart`,
        info
      );
    }
    return makeCheck(
      "FAIL",
      "M3",
      `missing '智力变化趋势' multi-batch hollow-dot SVG chart (hasTrendHeading=${info.hasTrendHeading})`,
      info
    );
  }

  const issues = [];
  if (info.dimHeaders.length < 6) {
    issues.push(`expected 6 dimensions in heatmap, found ${info.dimHeaders.length}: ${info.dimHeaders.join(",")}`);
  }
  if (info.scoreSampleCount === 0) {
    issues.push(`heatmap has 0/${info.totalCells} populated cells on default date "${info.activeDateLabel || "default"}" (all 无数据)`);
  } else if (!info.hasPtScaleText) {
    issues.push(`heatmap does not display 0-100pt scale (min=${info.minScore}, max=${info.maxScore})`);
  }
  if (info.curves < 1) {
    issues.push("智力变化趋势 SVG has 0 path/polyline curves");
  }
  if (info.hollowDots < 1 && info.totalCircles < 2) {
    issues.push(`智力变化趋势 SVG missing hollow dots (hollowDots=${info.hollowDots}, circles=${info.totalCircles})`);
  }

  // Test hover tooltip on trend hit column (.maiq-itr-hit) or fallback dot circle.
  let tooltipRes = { found: false, text: "" };
  if (info.hitTargets > 0 || info.totalCircles > 0) {
    tooltipRes = await page.evaluate(() => {
      const host = document.querySelector("#maSlotLeaderboard, #maSlotIq") || document.body;
      const targetSvg = host.querySelector("svg.maiq-itr-svg") ||
        host.querySelector(".maiq-itr .maiq-itr-stage svg") ||
        Array.from(host.querySelectorAll("svg")).find((s) => s.querySelectorAll("circle").length >= 2 && s.querySelectorAll("path, polyline").length >= 1);
      if (!targetSvg) return { found: false, reason: "no trend svg" };
      const target = targetSvg.querySelector(".maiq-itr-hit") ||
        targetSvg.querySelector("circle[data-model], circle[data-date], circle[data-batch], circle");
      if (!target) return { found: false, reason: "no hover target" };
      const rect = target.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      target.dispatchEvent(new MouseEvent("pointerover", { bubbles: true, clientX: cx, clientY: cy }));
      target.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, clientX: cx, clientY: cy }));
      target.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true, clientX: cx, clientY: cy }));
      target.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: cx, clientY: cy }));
      const tip = host.querySelector('.maiq-itr-tip, [role="tooltip"], .maiq-tooltip, .ma-tooltip, [class*="tooltip"]');
      if (tip) {
        const cs = getComputedStyle(tip);
        const visible = !tip.hidden && cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0;
        const txt = (tip.innerText || "").trim();
        if (visible && txt.length > 0) {
          return { found: true, kind: target.classList.contains("maiq-itr-hit") ? "hit-col" : "dot", text: txt.slice(0, 140) };
        }
      }
      const titleEl = target.querySelector("title");
      if (titleEl && String(titleEl.textContent || "").trim().length > 0) {
        return { found: true, kind: "svg-title", text: String(titleEl.textContent || "").trim().slice(0, 120) };
      }
      return { found: false, reason: "tooltip not visible after hover" };
    });
    if (!tooltipRes.found) {
      issues.push(`trend chart hover tooltip did not appear (${tooltipRes.reason || "empty"})`);
    }
  }

  const metrics = { ...info, tooltipRes };
  if (issues.length > 0) {
    return makeCheck("FAIL", "M3", issues.join("; "), metrics);
  }
  return makeCheck(
    "PASS",
    "M3",
    `'智力变化趋势' SVG (${info.curves} curves, ${info.hollowDots} hollow dots, tooltip ok) & heatmap (${info.modelRows} models x ${info.dimHeaders.length} dims, ${info.scoreSampleCount}/${info.totalCells} cells, 0–100pt)`,
    metrics
  );
}

async function checkG_ReducedMotionAndVisibility(page, mode) {
  await ensureStageLeaderboard(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(280);

  let rmRes;
  let visRes;
  try {
    rmRes = await page.evaluate(() => {
      const mediaMatches = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const targets = Array.from(document.querySelectorAll(".ma-hex-sweep, .ma-hex-ping"));
      const continuous = targets.map((el) => {
        const cs = getComputedStyle(el);
        return {
          cls: String(el.className || "").slice(0, 40),
          animationName: cs.animationName,
          animationPlayState: cs.animationPlayState,
          animationDuration: cs.animationDuration,
        };
      });
      const activeInfinite = [];
      const lb = document.getElementById("maSlotLeaderboard") || document.body;
      for (const el of Array.from(lb.querySelectorAll("*"))) {
        const cs = getComputedStyle(el);
        if (cs.animationName !== "none" && cs.animationIterationCount === "infinite" && cs.animationPlayState === "running") {
          activeInfinite.push({
            tag: el.tagName.toLowerCase(),
            cls: String(el.className || "").slice(0, 40),
            animationName: cs.animationName,
            animationDuration: cs.animationDuration,
          });
        }
      }
      return { mediaMatches, targetCount: targets.length, continuous, activeInfinite };
    });

    // Test visibilitychange -> data-page-hidden.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForTimeout(160);
    visRes = await page.evaluate(async () => {
      const origHiddenDesc = Object.getOwnPropertyDescriptor(document, "hidden");
      const origVisDesc = Object.getOwnPropertyDescriptor(document, "visibilityState");
      let attrWhenHidden = null;
      let animStatesWhenHidden = [];
      let rafCountWhenHidden = 0;
      let restoredAttr = null;
      try {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
        document.dispatchEvent(new Event("visibilitychange"));
        await new Promise((r) => setTimeout(r, 120));
        attrWhenHidden = document.documentElement.getAttribute("data-page-hidden");
        animStatesWhenHidden = Array.from(document.querySelectorAll(".ma-hex-sweep, .ma-hex-ping")).map((el) => {
          const cs = getComputedStyle(el);
          return {
            cls: String(el.className || "").slice(0, 40),
            animationName: cs.animationName,
            animationPlayState: cs.animationPlayState,
          };
        });
        rafCountWhenHidden = 0;
      } finally {
        if (origHiddenDesc) Object.defineProperty(document, "hidden", origHiddenDesc);
        else delete document.hidden;
        if (origVisDesc) Object.defineProperty(document, "visibilityState", origVisDesc);
        else delete document.visibilityState;
        document.dispatchEvent(new Event("visibilitychange"));
        await new Promise((r) => setTimeout(r, 80));
        restoredAttr = document.documentElement.getAttribute("data-page-hidden");
      }
      return { attrWhenHidden, animStatesWhenHidden, rafCountWhenHidden, restoredAttr };
    });
  } finally {
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }

  if (rmRes.targetCount === 0 && visRes.attrWhenHidden !== "true") {
    if (mode === "smoke-only") {
      return makeCheck(
        "SKIP",
        "M1",
        `pending M1: no continuous .ma-hex-sweep/.ma-hex-ping elements or data-page-hidden listener mounted yet (reducedMotion matched=${rmRes.mediaMatches}, runningInfinite=${rmRes.activeInfinite.length})`,
        { rmRes, visRes }
      );
    }
    return makeCheck(
      "FAIL",
      "M1",
      `missing continuous motion targets and data-page-hidden visibilitychange handler`,
      { rmRes, visRes }
    );
  }

  const issues = [];
  if (!rmRes.mediaMatches) issues.push("matchMedia prefers-reduced-motion: reduce returned false");
  const unpausedRm = rmRes.continuous.filter((c) => {
    const dur = parseFloat(c.animationDuration || "0");
    return c.animationName !== "none" && c.animationPlayState !== "paused" && dur > 0.05;
  });
  if (unpausedRm.length > 0) {
    issues.push(`animations still running under prefers-reduced-motion: reduce: ${JSON.stringify(unpausedRm)}`);
  }
  if (rmRes.activeInfinite.length > 0) {
    issues.push(`infinite animations running under reduced-motion: ${JSON.stringify(rmRes.activeInfinite.slice(0, 5))}`);
  }
  if (visRes.attrWhenHidden !== "true") {
    issues.push(`visibilitychange(hidden) did not set html[data-page-hidden="true"] (got ${JSON.stringify(visRes.attrWhenHidden)})`);
  }
  const unpausedHidden = visRes.animStatesWhenHidden.filter(
    (c) => c.animationName !== "none" && c.animationPlayState !== "paused"
  );
  if (unpausedHidden.length > 0) {
    issues.push(`animations still running while data-page-hidden="true": ${JSON.stringify(unpausedHidden)}`);
  }

  if (issues.length > 0) {
    return makeCheck("FAIL", "M1", issues.join("; "), { rmRes, visRes });
  }
  return makeCheck(
    "PASS",
    "M1",
    `reduced-motion paused ${rmRes.targetCount} motion layers & visibilitychange toggled data-page-hidden="true"`,
    { rmRes, visRes }
  );
}

async function checkH_ViewportsAndHygiene(
  page,
  outDir,
  slug,
  screenshots,
  forbiddenNicknames,
  privacyPatterns,
  staticHtml,
  pageErrors,
  consoleErrors,
  mode
) {
  await ensureStageLeaderboard(page);
  const vpResults = {};
  const issues = [];
  const privacyAdvisory = new Map();

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.emulateMedia({ colorScheme: vp.theme });
    await setTheme(page, vp.theme);
    await page.waitForTimeout(260);

    const check = await runDomHygieneChecks(page, forbiddenNicknames, privacyPatterns);
    vpResults[vp.name] = check;

    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
    });
    await page.waitForTimeout(120);
    const shotFile = path.join(outDir, `${slug}-vp-${vp.name}.png`);
    await page.screenshot({ path: shotFile, fullPage: false });
    screenshots.push({ file: shotFile, caption: `VP ${vp.name} (${slug})` });

    if (check.overflowX) {
      issues.push(`${vp.name}: horizontal overflow ${check.scrollWidth}px > ${check.clientWidth}px`);
    }
    if (check.greenViolationCount > 0) {
      const first = check.greenViolations[0];
      issues.push(
        `${vp.name}: ${check.greenViolationCount} forbidden green style(s), first=${first.selector} ${first.prop}=${first.value} (${first.category} hsl(${first.hsl.h},${first.hsl.s}%,${first.hsl.l}%))`
      );
    }
    if (check.foundNicknames.length > 0) {
      issues.push(`${vp.name}: forbidden nickname(s) found: ${check.foundNicknames.join(", ")}`);
    }
    for (const pw of check.privacyWarnings) {
      privacyAdvisory.set(pw.pattern, Math.max(privacyAdvisory.get(pw.pattern) || 0, pw.count));
    }
  }

  // Restore desktop light cleanly.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await setTheme(page, "light");

  // Verify classic script compatibility (no <script type="module"> in index.html).
  if (staticHtml.exists && staticHtml.esModuleScriptTags > 0) {
    issues.push(`index.html contains ${staticHtml.esModuleScriptTags} forbidden <script type="module"> tag(s)`);
  }

  // Check pageerror (always hard failure) and file:// data load.
  const runtimeGlobals = await page.evaluate(() => ({
    hasSSOT: Boolean(window.MA_SSOT),
    hasIQ: Boolean(window.MA_IQ),
    modelCount: window.MA_SSOT && Array.isArray(window.MA_SSOT.leaderboard) ? window.MA_SSOT.leaderboard.length : 0,
    hasMotionApi: Boolean(window.MotionArenaMotion),
  }));
  if (!runtimeGlobals.hasSSOT || !runtimeGlobals.hasIQ || runtimeGlobals.modelCount < 1) {
    issues.push(`SSOT/IQ globals missing or empty: ${JSON.stringify(runtimeGlobals)}`);
  }
  if (pageErrors.length > 0) {
    issues.push(`${pageErrors.length} uncaught pageerror(s): ${pageErrors.slice(0, 3).join(" | ")}`);
  }

  // Console errors: report transparently; fail in strict mode if unexpected.
  const unexpectedConsoleErrors = consoleErrors.filter((msg) => !/favicon\.ico/i.test(msg));
  if (mode === "strict" && unexpectedConsoleErrors.length > 0) {
    issues.push(`${unexpectedConsoleErrors.length} console.error(s): ${unexpectedConsoleErrors.slice(0, 3).join(" | ")}`);
  }

  const privacyWarnings = Array.from(privacyAdvisory.entries()).map(([pattern, count]) => ({ pattern, count }));
  const metrics = {
    viewports: vpResults,
    staticHtml,
    runtimeGlobals,
    pageErrorCount: pageErrors.length,
    consoleErrorCount: consoleErrors.length,
    privacyWarnings,
  };

  if (issues.length > 0) {
    return makeCheck("FAIL", "M1-M4", issues.join("; "), metrics);
  }
  const privNote = privacyWarnings.length > 0
    ? ` [advisory privacy patterns in visible text: ${privacyWarnings.map((p) => `${p.pattern}(${p.count})`).join(",")}]`
    : "";
  const errNote = consoleErrors.length > 0 ? ` [console.error=${consoleErrors.length}]` : "";
  return makeCheck(
    "PASS",
    "M1-M4",
    `5/5 viewport/theme combos clean (0 overflow, 0 forbidden green, 0 forbidden nicknames, 0 pageerror, 0 ES modules, ${runtimeGlobals.modelCount} SSOT models)${privNote}${errNote}`,
    metrics
  );
}

async function runTarget(browser, targetUrl, opts, rules, replayShardSet, staticHtml) {
  const slug = slugifyUrl(targetUrl);
  const result = {
    slug,
    url: targetUrl,
    reachable: true,
    httpStatus: null,
    checks: {},
    pageErrors: [],
    consoleErrors: [],
    screenshots: [],
  };

  const reach = await isHttpReachable(targetUrl, 2000);
  result.httpStatus = reach.status;
  if (!reach.reachable) {
    result.reachable = false;
    result.error = reach.error || `HTTP status ${reach.status}`;
    const skipStatus = opts.smokeOnly ? "SKIP" : "FAIL";
    result.checks.reachable = makeCheck(
      skipStatus,
      "ENV",
      opts.smokeOnly
        ? `WARN: ${targetUrl} unreachable (${result.error}) — skipped in --smoke-only`
        : `${targetUrl} unreachable (${result.error})`
    );
    return result;
  }

  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);

  page.on("pageerror", (err) => {
    result.pageErrors.push(String(err.message || err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      result.consoleErrors.push(msg.text().slice(0, 260));
    }
  });

  try {
    await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForTimeout(900);
    await ensureStageLeaderboard(page);

    result.checks.a_polar_radar = await checkA_PolarRadar(page, opts.outDir, slug, result.screenshots);
    result.checks.b_playback_theatre = await checkB_PlaybackTheatre(
      page,
      opts.outDir,
      slug,
      result.screenshots,
      replayShardSet,
      opts.mode
    );
    result.checks.c_odometer_kpi = await checkC_OdometerKpi(page, opts.outDir, slug, result.screenshots);
    result.checks.d_sparkline_led = await checkD_SparklineAndLed(page);
    result.checks.e_hex_fx_toggle = await checkE_HexScopeAndFxToggle(page, opts.outDir, slug, result.screenshots);
    result.checks.f_iq_trend_heatmap = await checkF_IqTrendAndHeatmap(page, opts.outDir, slug, result.screenshots, opts.mode);
    result.checks.g_reduced_motion_visibility = await checkG_ReducedMotionAndVisibility(page, opts.mode);
    result.checks.h_viewports_hygiene = await checkH_ViewportsAndHygiene(
      page,
      opts.outDir,
      slug,
      result.screenshots,
      rules.forbiddenNicknames,
      rules.privacyPatterns,
      staticHtml,
      result.pageErrors,
      result.consoleErrors,
      opts.mode
    );
  } catch (err) {
    result.checks.runtime = makeCheck("FAIL", "HARNESS", String(err.stack || err.message || err));
  } finally {
    await ctx.close();
  }

  return result;
}

function summarizeTotals(targets) {
  const totals = { pass: 0, skip: 0, fail: 0, unreachable: 0 };
  for (const t of targets) {
    if (!t.reachable) totals.unreachable += 1;
    for (const c of Object.values(t.checks)) {
      if (c.status === "PASS") totals.pass += 1;
      else if (c.status === "SKIP") totals.skip += 1;
      else if (c.status === "FAIL") totals.fail += 1;
    }
  }
  return totals;
}

function printHumanSummary(report) {
  console.log(`\n=== MotionArena v2.1 CodexRadar E2E (${report.mode}) ===`);
  console.log(`Out dir: ${report.outDir}`);
  for (const t of report.targets) {
    console.log(`\n[${t.slug}] ${t.url} ${t.reachable ? `(reachable${t.httpStatus ? ` HTTP ${t.httpStatus}` : ""})` : "(UNREACHABLE)"}`);
    for (const [k, c] of Object.entries(t.checks)) {
      console.log(`  ${c.status.padEnd(4)}  ${k.padEnd(28)} [${c.owner}] ${c.detail}`);
    }
    if (t.pageErrors.length > 0) {
      console.log(`  pageErrors (${t.pageErrors.length}): ${t.pageErrors.slice(0, 3).join(" | ")}`);
    }
    if (t.consoleErrors.length > 0) {
      console.log(`  consoleErrors (${t.consoleErrors.length}): ${t.consoleErrors.slice(0, 2).join(" | ")}`);
    }
  }
  console.log(
    `\nTotals: PASS=${report.totals.pass} SKIP=${report.totals.skip} FAIL=${report.totals.fail} UNREACHABLE=${report.totals.unreachable} -> exit ${report.exitCode}`
  );
  console.log(`Report JSON: ${path.join(report.outDir, "report.json")}`);
}

async function main() {
  let opts;
  try {
    opts = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Argument error: ${err.message}\n`);
    printHelp();
    process.exit(1);
  }

  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  fs.mkdirSync(opts.outDir, { recursive: true });
  const rules = loadContractRules();
  const replayShardSet = listReplayShards();
  const staticHtml = scanIndexHtmlSource();

  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  const targets = [];
  try {
    for (const targetUrl of opts.urls) {
      const targetResult = await runTarget(browser, targetUrl, opts, rules, replayShardSet, staticHtml);
      targets.push(targetResult);
    }
  } finally {
    await browser.close();
  }

  const totals = summarizeTotals(targets);
  let exitCode = 0;
  if (opts.smokeOnly) {
    exitCode = totals.fail > 0 ? 1 : 0;
  } else {
    // --strict AND default require zero FAIL, zero SKIP, zero unreachable targets.
    exitCode = totals.fail > 0 || totals.skip > 0 || totals.unreachable > 0 ? 1 : 0;
  }

  const report = {
    schema: "motionarena.e2e.codex-motion.report.v1",
    mode: opts.mode,
    ranAt: new Date().toISOString(),
    outDir: opts.outDir,
    contractPath: rules.contractPath,
    contractLoaded: rules.contractLoaded,
    replayShardCountOnDisk: replayShardSet.size,
    targets,
    totals,
    exitCode,
  };

  fs.writeFileSync(path.join(opts.outDir, "report.json"), JSON.stringify(report, null, 2));
  printHumanSummary(report);
  process.exit(exitCode);
}

main().catch((err) => {
  console.error("Fatal E2E runner error:", err);
  process.exit(1);
});
