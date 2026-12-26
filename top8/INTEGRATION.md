# MotionArena Top-8 Unified Integration Record

> **Integrated At:** `2026-12-26` | **Architect:** `top8-integrator`
> **Contract:** [`./top8/CONTRACT.md`](file://./top8/CONTRACT.md)
> **Repository Root:** `.`

## 1. Pre-Integration Backups (Preserved Unmodified)

All shared integration files were backed up under `<LOCAL_BUILD_ARTIFACT>` prior to edits (including both the pre-v2 and updated PvE v2.0 baselines):

- `<LOCAL_BUILD_ARTIFACT>`
- `<LOCAL_BUILD_ARTIFACT>`
- `<LOCAL_BUILD_ARTIFACT>`
- `<LOCAL_BUILD_ARTIFACT>`
- `<LOCAL_BUILD_ARTIFACT>`

## 2. Backend Mounts (`pve-platform/server.mjs`)

Incrementally mounted inside `createPveApp()` on top of Human-vs-LLM Arena v2.0 (preserving all 6 PvE games, Magpie upstream routing, SQLite WAL schema, and strict loopback CORS):

| Slice | Module | Route Prefix | Special Hooks |
| :--- | :--- | :--- | :--- |
| Health | `pve-platform/server.mjs` | `GET /api/top8/health` | Unified slice inventory + `arena-protocol/v1` metadata |
| S1 Core | `top8/core/routes.mjs` | `/api/top8/core/*` | `attachUpgrade(server)` wired for RFC-6455 WS on `/api/top8/core/byok/ws`; socket cleanup in `close()` |
| S2 Radar | `top8/radar/routes.mjs` | `/api/top8/radar/*` | Reads `./benchmark/leaderboard.json` (read-only) |
| S3 Funnel | `top8/funnel/routes.mjs` | `/api/top8/funnel/*` | L0 `$0` Ghost Cache, L1 `$20/day` & `$0.50/min` breaker (zero HTTP 429), L2 Ticket Vault, L3 BYOK spec |
| S4 Media | `top8/media/routes.mjs` | `/api/top8/media/*` | Same-seed replays, 6-axis `ARENA POWER` cards, offline 30fps queue, Tier-1 zero-`$` watermark guard |

### Same-Origin Static Endpoints Added to `server.mjs`
- `/` / `/index.html` / `/pve-platform/` -> `pve-platform/index.html` (unchanged)
- `/arena` / `/arena/` / `/main` / `/main.html` -> root `index.html` (enables same-origin live API for Top-8 Lab)
- `/js/*`, `/top8/*`, `/benchmark/*`, `/h5-games/*`, `/botstudio-games/*` -> static asset delivery with strict `.mjs`, `.sql`, `.db`, `test_*`, and dotfile blocking (`404`).

## 3. Main Site Integration (`index.html`)

- **Top Navigation**: Added frameless tab button `#tabBtnTop8` (`data-tab="top8"`, `◆ Top-8 实验室`) wired into `switchTab('top8')` and URL deep-linking (`#top8`, `#top8/{core,radar,funnel,media}`, `?tab=top8&slice=<slice>&theme=light|dark`).
- **View Container**: Added `<section id="viewTop8">` housing `.ma-top8-shell` with Codex Gray light mode (`#FFFFFF` / `#F9F9F9` / `#202123` / `#4E5052` / `#191C1D`) and high-contrast dark mode (`#111315` / `#181B1F`), frameless 4-slice segmented bar, keyboard navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`), and zero dark/military green colors.
- **Zero Regression**: `body.top8-light-canvas` and `body.top8-dark-canvas` are applied exclusively while `activeTab === 'top8'` and removed immediately upon switching to any existing MotionArena tab (`arena`, `promo`, `matrix`, `adapter`, `agent`, `wemedia`, `directory`).
- **Script Loading**: Appended `top8/radar/radar_data.js`, `top8/media/media_data.js`, and all four `js/top8-{byok-onboard,radar-pareto,funnel-lobby,media-studio}.js` scripts plus `window.MotionArenaTop8Host` lifecycle manager (live `/api/top8/health` discovery on same-origin backend, silent graceful offline fallback on `file://` or static `:8788`, unified theme synchronization across all 4 slices, and `funnel` L3 -> `core` BYOK deep jump).

## 4. PvE Workbench Quick Entry (`pve-platform/index.html`)

- Added `#top8LabQuickLink` (`Top-8 竞技实验室 ↗`) using the existing frameless `.back-link` style inside `.top-strip`, automatically resolving `/arena#top8` when served by `pve-platform/server.mjs` and `../index.html#top8` under static/file serving.

## 5. Verification Commands

```bash
# 1. Existing PvE v2 regression suite
node --test ./pve-platform/test_pve_api.mjs

# 2. All 4 slice test suites
node --test ./top8/core/test_core.mjs
node --test ./top8/radar/test_radar.mjs
node --test ./top8/funnel/test_funnel.mjs
node --test ./top8/media/test_media.mjs

# 3. Unified Top-8 + PvE integration suite
node --test ./top8/test_integration.mjs
```

## 6. Verified Evidence (`2026-12-26`)

- `node --test ./pve-platform/test_pve_api.mjs`: **18/18 PASS** (0 fail, 5.39s, including live local Magpie smoke check).
- `node --test ./top8/test_integration.mjs`: **8/8 PASS** (0 fail, 1.28s, covering `/api/top8/{health,core,radar,funnel,media}/*`, RFC-6455 live WS upgrade, PvE v2 zero-regression, static security blocking, and 4/4 `HANDOFF.json` receipts).
- `ui-kb audit --viewports 1440x900,768x900,390x844,320x568 --style-advisory`: **5/5 PASS (`exit 0`, 0 hard failures)** across `/arena#top8`, `/arena#top8/radar` (0 warnings), `/arena#top8/funnel`, `/arena#top8/media`, and `/` PvE workbench (0 warnings).
- Playwright multi-viewport interactive QA: **0 console errors**, **0 page errors**, **0 failed requests**, **0px horizontal overflow** across `1440/768/390/320`, all 6 Canvas2D views pixel-verified, PvE quick-link navigation verified, Arena tab zero-regression verified, and `file://` offline fallback verified.
- Note on live `benchmark/leaderboard.json` growth: concurrent background benchmark runs grew live leaderboard models from `19` -> `23`, confirming dynamic live loading in `/api/top8/radar/*` and `/api/top8/media/*` (while off-limits slice unit tests `top8/radar/test_radar.mjs` and `top8/media/test_media.mjs` retain snapshot assertions for `19` models).

