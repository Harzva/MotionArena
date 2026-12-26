# MotionArena Top-8 Super-Parallel Architecture Contract (`v1.0-frozen`)

> **Frozen At:** `2026-12-26` | **Meta-Coordinator:** `8de88c81-6d83-4a54-b688-b1a764286d29`
> **Source Spec:** `<LOCAL_BUILD_ARTIFACT>`
> **Repository Root:** `.` (NOTE: non-git workspace; strict disjoint directory ownership is MANDATORY!)

---

## 1. Strict File Ownership Matrix (ZERO Cross-Session Collisions!)

| Owner | Strictly Owned Paths (Read/Write) | Strictly OFF-LIMITS (Read-Only!) |
| :--- | :--- | :--- |
| **Session S1 (`core`)** | `top8/core/**`, `js/top8-byok-onboard.js` | `index.html`, `pve-platform/server.mjs`, `pve-platform/index.html`, `benchmark/*`, `top8/radar/**`, `top8/funnel/**`, `top8/media/**` |
| **Session S2 (`radar`)** | `top8/radar/**`, `js/top8-radar-pareto.js` | `index.html`, `pve-platform/server.mjs`, `pve-platform/index.html`, `benchmark/leaderboard.json` (read-only), `top8/core/**`, `top8/funnel/**`, `top8/media/**` |
| **Session S3 (`funnel`)** | `top8/funnel/**`, `js/top8-funnel-lobby.js` | `index.html`, `pve-platform/server.mjs`, `pve-platform/index.html`, `top8/core/**`, `top8/radar/**`, `top8/media/**` |
| **Session S4 (`media`)** | `top8/media/**`, `js/top8-media-studio.js` | `index.html`, `pve-platform/server.mjs`, `pve-platform/index.html`, `top8/core/**`, `top8/radar/**`, `top8/funnel/**` |
| **Meta-Coordinator (`top8-integrator`)** | `index.html` (additive `<script>` tags & thin mount points only), `pve-platform/server.mjs` (additive route mounts), `pve-platform/index.html`, `top8/INTEGRATION.md` | Must preserve all existing MotionArena tabs, games, `benchmark-leaderboard.js`, `home-onboard-boards.js`, and `pve-human-vs-llm.js` cleanly |

---

## 2. Shared Data & Protocol Contracts (Zero External npm Dependencies — Pure Node.js ESM + Vanilla Browser JS!)

### 2.1 `arena-protocol/v1` (Owned by S1, Consumed by S2/S3/S4)
4 canonical frame types:
- `match_start`: `{ type: "match_start", protocol: "arena-protocol/v1", match_id, game_id, rule_semver, tier: "tier0_official"|"tier1_byok"|"tier2_local", clock_mode: "tactical_clock"|"realtime_micro_policy", seed_committed_hash, seats: [{ seat_id, label, model_id, reasoning_tier, verified_official }] }`
- `observation_frame`: `{ type: "observation_frame", match_id, tick, seat_id, obs, legal_actions, clock_mode, deadline_ms, budget_remaining_ms }` (MUST be projected via `project_observation(world_state, seat_id)` — NEVER leak hidden cards/fog/rng_seed during live play!)
- `action_submit`: `{ type: "action_submit", match_id, tick, seat_id, action, idempotency_key }`
- `match_end`: `{ type: "match_end", match_id, winner_seat, rule_semver, seed_revealed, final_state_hash, summary: { total_ticks, official_cost_usd_or_null, wall_clock_ms_per_step } }`

### 2.2 Deterministic `match_replay.json` (`< 50 KB` per match)
```json
{
  "schema": "motionarena.match_replay.v1",
  "match_id": "mch_...",
  "game_id": "gametheory_trilogy",
  "rule_semver": "1.0.0",
  "tier": "tier0_official",
  "seed": 20261226,
  "verified_official": true,
  "cost_hud_allowed": true,
  "watermark": null,
  "seats": [
    { "seat_id": "A", "label": "Human", "model_id": "human", "reasoning_tier": "human", "total_cost_usd": 0.0, "avg_ms_per_step": 420 },
    { "seat_id": "B", "label": "Qwen4-Max (Max)", "model_id": "Qwen4-Max", "reasoning_tier": "max", "total_cost_usd": 1.18, "avg_ms_per_step": 2840 }
  ],
  "frames": [
    { "tick": 1, "seat_a_action": "COOPERATE", "seat_b_action": "DEFECT", "score_a": 0, "score_b": 5, "win_prob_a": 0.34, "cost_a_usd": 0.0, "cost_b_usd": 0.24, "latency_b_ms": 2610, "inner_os_b": "..." }
  ],
  "final_state_hash": "sha256:..."
}
```
- **IRON RULE:** `cost_hud_allowed === true` ONLY when `tier === "tier0_official" && verified_official === true`. For `tier1_byok`, `total_cost_usd` MUST be `null`, `cost_hud_allowed === false`, and `watermark === "UNVERIFIED CUSTOM HARNESS"`.

### 2.3 Server Mount Plugin Interface (S1/S2/S3/S4 Backend Modules)
Every backend module (`top8/<slice>/routes.mjs`) MUST export:
```js
export function createTop8Routes(ctx = {}) {
  // Returns async handler: async (req, res, url) => boolean (true if handled, false to pass through)
}
```
Prefix reservations (ZERO route conflicts):
- **S1 (`top8/core/routes.mjs`)**: `/api/top8/core/*` (track registry, protocol validate, BYOK WS session token, 3-packet compliance probe, `K=4` Autonomous Bot probe, Outbound WS scaffold script download)
- **S2 (`top8/radar/routes.mjs`)**: `/api/top8/radar/*` (honesty-gated leaderboard, 3-tier Pareto views `cost` / `time` / `cost_x_time2`, `rule_semver` hollow-dot history, Bootstrap convergence report, dual-clock metrics)
- **S3 (`top8/funnel/routes.mjs`)**: `/api/top8/funnel/*` (L0 Ghost Policy Cache endgame, L0 anonymous blind vote 20/day 0-points, L1 Flash Gatekeeper `$20/day` & `$0.50/min` hard cap with graceful L0 fallback, L2 OAuth skill+entropy verified structured-only Flagship Challenge Tickets)
- **S4 (`top8/media/routes.mjs`)**: `/api/top8/media/*` (replay highlight detector `max(|Δwin_prob|)`, 6-axis de-whaled `ARENA POWER` card calculator, offline 30fps queue manifest)

### 2.4 Frontend Widget Mount Interface (Browser Global Namespace)
Every frontend script (`js/top8-<slice>.js`) MUST:
- Be 100% self-contained vanilla JS (zero build step, zero npm imports, works both via `http://127.0.0.1:*` AND offline `file://` with graceful static fallback data!).
- Register on `window.MotionArenaTop8.<slice> = { mount(containerEl, opts), unmount(), version: "1.0.0" }`.
- Follow `<LOCAL_SKILLS_HOME>`:
  - **Light-mode default Codex gray** (`#FFFFFF` canvas, `#F9F9F9` surface, `#F3F3F3` hover, `#202123` title, `#4E5052` body, `#646669` muted, `#191C1D` single primary CTA) + **high-contrast dark mode** (`#111315` / `#181B1F`) + **NO dark green / military green / olive** anywhere!
  - Frameless minimalist controls (`border: 0`, `box-shadow: none` on normal filter/tab buttons), visible `:focus-visible` rings, `align-items: start` grids, zero pre-hidden `opacity: 0` content, Canvas sync redraw on `ResizeObserver`.
  - Use **strict official model names** (`Qwen4-Max`, `Qwen4-35B`, `DeepSeek-V4.1-Flash`, `DeepSeek-V4-Pro`, `GLM-5.4`, `GPT-6.3`, `Claude Opus 5.5`, `Gemini-4-Neon`) — NEVER forbidden nicknames (`DS快版`, `千问Max`, etc.).
  - Zero secret / API key persistence anywhere in storage or logs (`Zero-Key-Custody`).

### 2.5 Mandatory Completion Receipt (`HANDOFF.json`)
Before posting its final `[done]` line, each session S1–S4 MUST write `./top8/<slice>/HANDOFF.json`:
```json
{
  "slice": "core|radar|funnel|media",
  "session_id": "<own conversation id>",
  "status": "done",
  "files_created": ["..."],
  "routes_prefix": "/api/top8/<slice>/*",
  "global_mount": "window.MotionArenaTop8.<slice>",
  "tests_command": "...",
  "tests_passed": true,
  "test_summary": "...",
  "ui_preview_html": "./top8/<slice>/preview.html",
  "screenshots": ["..."]
}
```
