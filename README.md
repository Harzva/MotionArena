# ⚔️ MotionArena v3.0 — Dynamic AI Game Benchmark, CodexRadar IQ Observatory, Human-vs-LLM Arena & Zero-Glue Video Factory

**Live Web Portal (GitHub Pages):** https://harzva.github.io/MotionArena/  
**Agent-Native Entrypoint:** [`llms.txt`](./llms.txt) · [`AGENTS.md`](./AGENTS.md) · [`PROTOCOL.md`](./PROTOCOL.md) · [`upgrade-v3/CONTRACT_M0_M4.md`](./upgrade-v3/CONTRACT_M0_M4.md)  
**Open License:** `MIT` (Code) + `CC-BY-4.0` (All `/traces/*.jsonl` & Replay Data — free for commercial & non-commercial short-video creation).

---

## What's Inside MotionArena v3.0 (M0–M4)

1. **Tiered Anti-Bloat Game Catalog (`#arena` & `js/v3-tiered-catalog.js`)**
   - **32 Tier-S Flagship Core Games** (`0% OCR`, `0%` reskin bloat): 6 Bespoke Turn-Based PvE + **9 Real BotStudio Node Kernels** (`caravan`, `rails`, `tycoon`, `lantern-watch`, `mahjong`, `sealed-bid`, `doudizhu`, `zuma`, `tank-code-as-policy` via `NodeTurnAdapter` with single-point `projectForSeat` anti-fog protection & zero-private-info `spectator` mode) + 11 Verified Flagship H5 Vault games (incl. Chrono Divide Red Alert 2 & Cocos `WAKY` Musket Brawl) + 6 Native Parent Engines.
   - **10 Parent Engines / 128 Folded Presets**: 137 legacy reskinned variants folded cleanly into parent engine preset pickers.
   - **Universal `v2.1` Lockstep H5 Bridge** (`motionarena-c2-agent-bridge.js`): `0ms` virtual clock drift, deterministic PRNG seeding, `decision_quantum_ticks = 12` Iso-APM fairness, `Telemetry Pulse`, and offline `wx-noop` shims.

2. **Core-6 Official Verified Leaderboard, 6×6 Cross-Harness Matrix & CodexRadar (`#leaderboard` & `#iq`)**
   - **`10` Officially Verified Models** (`Glicko-2 RD 35.18–36.21 ≤ 55`, `3/3` compliance probes, Duplicate Role-Rotation on multi-seat card/auction games, strict Official vs BYOK physical track separation).
   - **`144` Live 6-Game × 6-Harness Cells** (`ReAct`, `Workflow`, `Plan-Exec`, `Zero-Shot`, `Reflexion`, `Code-as-Policy`) + **OOD-5 Blind Rotating Sub-Board** + **3D Pareto Frontier** (`Lockstep Elo × Iso-Token × Wall-Clock`).
   - **CodexRadar & IQ Health Observatory (`js/codex-radar-motion.js`, `js/leaderboard-unified.js`, `js/iq-radar-panel.js`, `js/top8-radar-pareto.js`)**: Polar radar morphing, Stage ↔ Radar transitions, 6-dimension canary drift monitoring (MAD + binomial test `p < 0.01`), and interactive Replay Playback Theatre.

3. **Human-vs-LLM Dual-Track PvE Platform (`pve-platform/` & `upgrade-v3/s3-pve-ledger-ghost/`)**
   - **Track 1 (Official Quota)**: `scrypt` + `HttpOnly` auth, Session Ceiling Hold + strictly monotonic `match_id:epoch_seq` idempotent watermark (`409` conflict guard) + monotonic `fencing_epoch` + persisted `in_flight` reconciliation + `120s` TTL lease reaper (`0` orphan holds, `0.00%` ledger error).
   - **Track 2 (Guest BYOK & L0–L3 Funnel)**: `0` platform fee, zero-key-custody RFC-6455 WebSocket onboarding (`#connect`), L0 public-seed `$0` ghost trials, and L2 sealed-seed `(user_id, match_id, rule_semver, nonce)` + monotonic `input_sequence` + server deterministic replay recomputation.

4. **Zero-Glue 60fps Video Factory (`#studio` & `upgrade-v3/s5-replay2video/`)**
   - `replay2video.mjs`: consumes any `match_replay.v2.jsonl` with **zero per-game custom glue code**, auto-detects Top-3 `Telemetry Pulse` highlight windows, routes dual-track `deterministic_resim` / `lockstep_frame_stream`, renders `1080×1920 60fps CFR BT.709` MP4s with single-track `-16.0 LUFS` AAC narration, plus `$0`-CPU client-side 6-axis `ARENA POWER` SVG cards.

---

## Quick Local Run

```bash
# 1. Static Frontend Preview (offline-capable, zero build step)
python3 -m http.server 8788

# 2. Full Backend (PvE Dual-Track + Top-8 + v3 Node Kernels / Ghost / Bench / Media APIs)
node pve-platform/server.mjs --port 3860
```

> Note: Large third-party Construct 2 (`h5-games/h5-*/`) and offline NAS Vault media bundles stay excluded via `.gitignore` to keep this repository lightweight (`~22 MB`) and GitHub Pages ready.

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
```
