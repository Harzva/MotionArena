# ⚔️ MotionArena v3.1 — Dynamic AI Game Benchmark (`357` Games · `Bench-100` Live), CodexRadar IQ Observatory & Zero-Glue Video Factory

**Live Web Portal (GitHub Pages):** https://harzva.github.io/MotionArena/  
**Bench-369 Live Progress & Standings:** https://harzva.github.io/MotionArena/?v3=bench369#arena  
**Agent-Native Entrypoint:** [`llms.txt`](./llms.txt) · [`AGENTS.md`](./AGENTS.md) · [`PROTOCOL.md`](./PROTOCOL.md) · [`benchmark/BENCH369_SPEC.md`](./benchmark/BENCH369_SPEC.md)  
**Open License:** `MIT` (Code) + `CC-BY-4.0` (All `/traces/*.jsonl` & Replay Data — free for commercial & non-commercial short-video creation).

---

## Core Design Philosophy: Games Are the Exam Bank, Not 357 Tools

> **核心设计思想：游戏是题库（357 道考卷），工具是统一手柄（恒定 1~6 个原语），Harness 是考场底座与智能体脚手架。**

Adding 357 games does **not** create 357 model tools or 357 custom harnesses. Just as a human player uses the **same keyboard and mouse** across hundreds of unseen games without growing new hands, MotionArena strictly decouples three orthogonal layers so the catalog can scale to 357 (or 1,000+) games with **zero tool-surface bloat** and **apples-to-apples comparability**:

| Layer | Analogy | MotionArena Implementation | Cardinality |
| :--- | :--- | :--- | :---: |
| **1. Game (Environment)** | **Exam Bank / Problems** | 6 cognitive dimensions (Arithmetic, Real-Time Micro, Spatial Planning, Probability, Social ToM, OOD Blind Generalization) | **357 live-verified games** |
| **2. Tool (Action Space)** | **Universal Controller** | 6 universal mouse/keyboard primitives for all 336 H5 games; 1 discrete `action_id` selector for Node/PvE turn engines | **Constant `1–6` primitives** |
| **3. Harness (Eval + Agent)** | **Proctor + Contestant Rig** | **Eval Harness** acts as the model's eyes & hands; **Agent Harness** is the reasoning/memory/planning rig around the LLM | **4 reusable Eval Harnesses** |

### How Models Actually Control 357 Unseen Games (4-Step Zero-OCR Closed Loop)

```text
[Live Game] --(1) Zero-OCR State JSON--> [LLM] --(2) Action JSON--> [Eval Harness Validates & Injects]--> (3) Real Physics Step --> (4) Objective Score & Trace
```

1. **Zero-OCR Observation (`Eyes`)**: The Eval Harness pauses the virtual game clock (`setLockstep`) and extracts compact structured state directly from the game engine bridge / DOM (`layout`, `detected_score`, `global_vars`, clickable buttons `(nx, ny)`, entity positions) — **0% OCR**.
2. **Action Card (`Decision`)**: Isolated from the shell and filesystem, the model returns a single strict JSON action. Example from live Wave 2 `sy80-25` (2048):
   ```json
   {"action": "press_key", "args": {"key": "ArrowLeft", "hold_ms": 180}, "reason": "Fresh 2048 board has two 2-tiles; slide left to merge."}
   ```
3. **Real Injection (`Hands`)**: The Harness validates legality, resumes the clock, and executes via **3 unified control granularities**:
   - **Universal H5 / Arcade / Vault (`336` games, 94%)**: `click_object`, `click_norm`, `drag_norm`, `press_key`, `hold_keys`, `wait_ticks` injected through `MotionArenaH5Bridge` or native Playwright mouse/keyboard events.
   - **Node Authoritative Kernels & PvE Turn Games (`15` games)**: Engine enumerates `legal_actions` (`a0`, `a1`, …); model selects `{"action_id": "a0"}` with 100% deterministic resolution.
   - **Native 60Hz Real-Time Engines (`6` games)**: Macro-step commands or **Code-as-Policy** (model writes a compact JS policy executed natively at 60Hz).
4. **Dual-Axis Control-Variable Fairness**:
   - **Model Benchmarking (`SAME_HARNESS_CROSS_MODEL` / Bench-369)**: Lock identical prompt, tool allowlist, and seed; vary **only the LLM**.
   - **Harness Benchmarking (`SAME_MODEL_CROSS_HARNESS` / Cross-Harness)**: Lock identical LLM and seed; vary **only the Agent Harness** (`ReAct`, `Plan-Exec`, `Reflexion`, `Code-as-Policy`).

*(For external MCP integration, the entire 357-game bank exposes just **4 constant tools**: `list_games`, `start_game`, `observe`, `step`.)*

---

## What's Inside MotionArena v3.1

1. **Full `357`-Game Live-Verified Catalog (`#arena` & `js/v3-tiered-catalog.js`)**
   - **`55` Tier-S Flagship Core Games** (`0% OCR`, `0%` reskin bloat, `55/55` real `16:10` WebP thumbnails & live match records): 6 Bespoke Turn-Based PvE + **9 Real BotStudio Node Kernels** (`caravan`, `rails`, `tycoon`, `lantern-watch`, `mahjong`, `sealed-bid`, `doudizhu`, `zuma`, `tank-code-as-policy`) + **34 Verified Vault Tier-S H5 Games** (incl. Chrono Divide Red Alert 2 & `WAKY` Musket Brawl) + 6 Native Parent Engines.
   - **`302` Tier-B Blind Arcade Pool** (lazy-paginated `24/page`, 100% real decoded thumbnails): `110` Vault Tier-B + `59` C2 Arcade (strictly excluding quarantined `h5-17`) + `84` Overflow Reserve + `49` Offline-Shim Rescued.
   - **`10` Parent Engines / `128` Folded Presets** + **`381` Tier-D Cold Archive** (strictly quarantining `h5-17` and `12` failed offline renders with full transparency).

2. **`Bench-369` Live Progress & `Bench-100 (100/100)` Zero-OCR Results (`?v3=bench369#arena`)**
   - **Wave 1 (`Core-32`)**: `32/32` completed.
   - **Wave 2 (`Tier-S 55`, +23 Vault)** + **Wave 3 (`Bench-100`, +45 Tier-B)**: **`68/68` games (`408` live Chrome episodes, `816` real decisions, `0` failed)** evaluated across 6 official Gemini/Orchestrator models with pairwise Glicko-2 ratings (`benchmark/bench369_wave23_results.json`, `benchmark/bench369_wave23_data.js`).
   - **Core-6 Official Verified Leaderboard, 6×6 Cross-Harness Matrix & CodexRadar (`#leaderboard` & `#iq`)**: `10` Officially Verified Models, `144` Live 6-Game × 6-Harness Cells, 3D Pareto Frontier, and 6-dimension canary drift monitoring.

3. **Human-vs-LLM Dual-Track PvE Platform (`pve-platform/` & `upgrade-v3/s3-pve-ledger-ghost/`)**
   - **Track 1 (Official Quota)**: `scrypt` + `HttpOnly` auth, idempotent watermark ledger (`0.00%` ledger error).
   - **Track 2 (Guest BYOK & L0–L3 Funnel)**: `$0` platform fee, zero-key-custody RFC-6455 WebSocket onboarding (`#connect`), L0 public-seed ghost trials, and L2 sealed-seed server replay verification.

4. **Zero-Glue 60fps Video Factory (`#studio` & `upgrade-v3/s5-replay2video/`)**
   - `replay2video.mjs`: consumes any `match_replay.v2.jsonl` with zero per-game glue code, auto-detects Top-3 `Telemetry Pulse` highlight windows, and renders `1080×1920 60fps CFR BT.709` MP4s with `-16.0 LUFS` single-track audio.

---

## Quick Local Run

```bash
# 1. Static Frontend Preview (offline-capable, zero build step)
python3 -m http.server 8788

# 2. Full Backend (PvE Dual-Track + Top-8 + v3 Node Kernels / Ghost / Bench / Media APIs)
node pve-platform/server.mjs --port 3860
```

> Note: Large third-party Construct 2 (`h5-games/h5-*/`) and offline NAS Vault game bundles stay excluded via `.gitignore` to keep this repository lightweight and GitHub Pages ready.

## Verification Suites

```bash
node --test pve-platform/test_pve_api.mjs
node --test top8/test_integration.mjs
node benchmark/test_runner.mjs
python3 -m unittest benchmark/test_scorer.py
node --test upgrade-v3/s2-node-kernels/test_node_kernels.mjs
node --test upgrade-v3/s3-pve-ledger-ghost/test_ledger_and_ghost.mjs
node --test upgrade-v3/s4-bench-harness/test_bench_v3.mjs
node --test upgrade-v3/s5-replay2video/test_replay2video.mjs
node --test upgrade-v3/s6-debloat-portal/test_debloat_portal.mjs
node --test upgrade-v3/s8-catalog-369/s8f-publish-verifier/test_publish_verifier.mjs
```
