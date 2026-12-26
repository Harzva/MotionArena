# MotionArena Master Upgrade M0–M4 Architecture Contract (`v3.0-frozen`)

> **Frozen At:** `2026-12-26` | **Meta-Coordinator:** `9215c0c8-ebab-427b-8212-0111823b4971`
> **Master Plan Source:** `<LOCAL_AGENT_HOME>`
> **Repository Root:** `.` (NON-GIT workspace — strict disjoint file ownership is MANDATORY!)
> **Vault Root:** `./local-vault`
> **NAS Root (STRICTLY READ-ONLY — ZERO WRITES!):** `<LOCAL_READONLY_VAULT>`

---

## 1. Strict Disjoint File Ownership Matrix (ZERO Cross-Session Collisions!)

All shared integration files (`index.html`, `pve-platform/server.mjs`, `pve-platform/index.html`, `h5_proxy_server.mjs`, `benchmark/benchmark_suite.v1.json`, `benchmark/leaderboard.json`, `js/ssot-bundle.js`, `js/nas-vault-games.js`, `js/home-onboard-boards.js`, `js/pve-human-vs-llm.js`, `top8/**`) are **STRICTLY OFF-LIMITS** to all 6 child sessions and protected by launch-time SHA-256 tamper verification (`swarm_fleet.py validate`). Only the Meta-Coordinator's `master-integrator` modifies shared entrypoints AFTER 6/6 slices pass validation!

| Slice ID | Domain | Strictly Owned Write Paths | Strictly OFF-LIMITS |
| :--- | :--- | :--- | :--- |
| **`s1-contracts-h5`** | `h5-bridge-vault` | `upgrade-v3/s1-contracts-h5/**`, `./local-vault/bridge/**`, `./local-vault/tools/h5_ingest.py`, `./local-vault/tools/game_gate.mjs`, `./local-vault/games/**`, `./local-vault/quarantine/**`, `./local-vault/catalog/**`, `./motionarena-c2-agent-bridge.js`, `./h5-games/INDEX.json` | NAS (READ-ONLY!), `h5_proxy_server.mjs`, `index.html`, `js/*`, `botstudio-games/*`, `pve-platform/*`, `benchmark/*`, `top8/*`, other `upgrade-v3/s*` |
| **`s2-node-kernels`** | `botstudio-node-adapter` | `upgrade-v3/s2-node-kernels/**`, `./js/v3-node-arena.js` | `botstudio-games/**` (read/require ONLY — do not break existing engine files; wrap via adapters!), `index.html`, `pve-platform/*`, `vault/*`, other `upgrade-v3/s*` |
| **`s3-pve-ledger-ghost`** | `pve-ledger-sealed-ghost` | `upgrade-v3/s3-pve-ledger-ghost/**`, `./js/v3-pve-ghost-arena.js` | `pve-platform/server.mjs`, `pve-platform/index.html`, `js/pve-human-vs-llm.js`, `index.html`, `vault/*`, other `upgrade-v3/s*` |
| **`s4-bench-harness`** | `core6-ood5-harness` | `upgrade-v3/s4-bench-harness/**`, `./traces/live_v3_core6_verified.jsonl`, `./traces/live_v3_cross_harness_6games.jsonl`, `./benchmark/v3_leaderboard.json`, `./benchmark/v3_leaderboard_data.js`, `./js/v3-core6-harness-ui.js` | `benchmark/benchmark_suite.v1.json`, `benchmark/leaderboard.json`, `js/ssot-bundle.js`, `index.html`, `pve-platform/*`, `vault/*`, other `upgrade-v3/s*` |
| **`s5-replay2video`** | `zero-glue-video-factory` | `upgrade-v3/s5-replay2video/**`, `./js/v3-replay2video-studio.js`, `./local-videos/**` | `top8/**`, `index.html`, `pve-platform/*`, `vault/*`, other `upgrade-v3/s*` |
| **`s6-debloat-portal`** | `debloat-tiered-portal` | `upgrade-v3/s6-debloat-portal/**`, `./js/v3-tiered-catalog.js` | `index.html`, `js/nas-vault-games.js`, `js/home-onboard-boards.js`, `pve-platform/*`, `vault/*`, other `upgrade-v3/s*` |
| **`master-integrator`** *(parent)* | `integration` | Wires validated modules into `index.html`, `pve-platform/server.mjs`, `pve-platform/index.html`, `h5_proxy_server.mjs`, `js/ssot-bundle.js`, restarts `:3860` & `:8788` | Only acts after `6/6` slices pass `swarm_fleet.py validate --require-delivery-md` |

---

## 2. Canonical v3 Schemas ("One Cartridge, Four Unlocks")

### 2.1 `game.manifest.json` (`schema: "motionarena.game_manifest.v3"`)
```json
{
  "schema": "motionarena.game_manifest.v3",
  "game_id": "waky-musket-brawl",
  "title_zh": "火枪大乱斗",
  "title_en": "Musket Brawl",
  "tier": "tier_s | tier_b | tier_d",
  "rule_semver": "1.0.0",
  "adapter_type": "node_turn | universal_h5",
  "source": "botstudio | pve_bespoke | vault_nas | h5_c2 | native_parent",
  "decision_quantum_ticks": 12,
  "max_decision_steps": 180,
  "score_mode": "deterministic_js | deterministic_dom | node_authoritative | blind_entertainment",
  "replay_capture_mode": "deterministic_resim | lockstep_frame_stream",
  "pve_mode": "turn_based_authoritative | same_seed_ghost_score_attack | none",
  "entry_url": "/vault/waky-musket-brawl/index.html",
  "thumb_url": "/vault-thumbs/waky-musket-brawl.jpg",
  "gate_probes": { "load_ok": true, "clock_drift_ms": 0, "prng_seeded": true, "input_ok": true, "telemetry_hook": true }
}
```
- **IRON RULE (NO OCR)**: `tier_s`, `Core-6`, and paid `:3860` PvE MUST NEVER use OCR scoring (`score_mode` MUST be deterministic JS/DOM or `node_authoritative`).

### 2.2 `match_replay.v2.jsonl` (`schema: "motionarena.match_replay.v2"`)
Append-only JSONL stream with Line 1 = `meta` header and Lines 2..N = `event` records:
```json
{"type":"meta","schema":"motionarena.match_replay.v2","match_id":"mch_...","game_id":"doudizhu","rule_semver":"1.0.0","obs_tier":"tier0_official","seed":20261226,"seed_commitment":"sha256:...","quantum_ticks":12,"replay_capture_mode":"deterministic_resim","actors":[{"seat_id":"S0","kind":"llm","model_id":"Qwen4-Max","harness":"react","verified_official":true}]}
{"type":"event","tick":12,"t_virtual_ms":200,"t_wall_ms":1420,"seat_id":"S0","obs_hash":"sha256:...","action":"play_cards([3,3])","tokens":{"in":410,"out":85},"thought_summary":"先探路出对三保留炸弹控制权","telemetry":{"score_norm":0.62,"progress_pct":18.5,"danger_index":0.25,"terminal_state":false,"win_prob":0.58}}
```
- `telemetry` (`Telemetry Pulse`) 4-tuple (`score_norm`, `progress_pct`, `danger_index`, `terminal_state`, plus optional `win_prob`) is the **single source of truth** consumed by `replay2video` highlight detection, `Core-6` scoring, `S2 IQ` radar, and H5 Ghost progress bars.

### 2.3 Server Route Plugin Interface (Zero External npm Deps — Node ESM stdlib only!)
Every v3 backend route module (`upgrade-v3/<slice>/routes.mjs`) MUST export:
```js
export function createV3Routes(ctx = {}) {
  // Returns async handler: async (req, res, url) => boolean (true if handled, false to pass through)
}
```
Reserved URL prefixes (ZERO route collisions):
- **S2 (`upgrade-v3/s2-node-kernels/routes.mjs`)**: `/api/v3/node-arena/*`
- **S3 (`upgrade-v3/s3-pve-ledger-ghost/routes.mjs`)**: `/api/v3/pve/*`
- **S4 (`upgrade-v3/s4-bench-harness/routes.mjs`, optional)**: `/api/v3/bench/*`
- **S5 (`upgrade-v3/s5-replay2video/routes.mjs`)**: `/api/v3/media/*`

### 2.4 Frontend Global Mount Interface (Classic IIFE, `file://` Safe, Zero Build Step!)
Every frontend JS file (`js/v3-*.js`) registers cleanly on `window.MotionArenaV3`:
- `window.MotionArenaV3.nodeArena` (`js/v3-node-arena.js`)
- `window.MotionArenaV3.pveGhost` (`js/v3-pve-ghost-arena.js`)
- `window.MotionArenaV3.core6Harness` (`js/v3-core6-harness-ui.js`)
- `window.MotionArenaV3.replay2video` (`js/v3-replay2video-studio.js`)
- `window.MotionArenaV3.tieredCatalog` (`js/v3-tiered-catalog.js`)

### 2.5 Mandatory Quality, UI, Naming & Security Invariants (ALL Slices!)
1. **UI Rules (`<LOCAL_SKILLS_HOME>`)**: Codex Gray light default (`#FFFFFF`/`#F9F9F9`/`#202123`/`#4E5052`/`#191C1D`) + Carbon dark (`#111315`/`#181B1F`), **ZERO dark green / military green / olive**, borderless buttons (`border:0; box-shadow:none`), `:focus-visible`, `tabular-nums`, zero `opacity: 0` pre-hide, responsive `1440×900` / `768×900` / `390×844` / `320×568`, mandatory `<LOCAL_BIN> audit --url <preview.html> --style-advisory` (`exit 0`, 0 hard failures)!
2. **Official Model Naming**: ONLY canonical names (`Qwen4-Max`, `Qwen4-35B`, `DeepSeek-V4.1-Flash`, `DeepSeek-V4-Pro`, `GLM-5.4`, `Qwen3.8-Max`, `Gemini-4-Neon`, `Gemini-4-Carbon`, `Gemini-4-Hydrogen`, `Claude Opus 5.5`, `Claude Sonnet 5.5`, `GPT-6.3`). NEVER `DS快版`, `千问Max`, `千问35B`, etc.
3. **Zero Secrets / Privacy Redline**: NEVER leak API keys, cookies, tokens, `/Users/` or `/Volumes/` private paths, or account names (`harzva`/`acct-primary`) in public traces, UI, or reports.
4. **Honest Evidence**: NEVER fake scores, synthetic traces presented as live, or unverified pass claims.
5. **Layer-1 & Layer-2 Delivery Receipts**:
   - `HANDOFF.json` (`schema: "superswarm.handoff.v2"`, `fleet_id: "motionarena-master-m0-m4"`, `slice`, `session_id`, `round: 1`, `status: "done"`, `files_created`, `tests_command`, `tests_passed: true`, `test_summary`, `off_limits_clean: true`, `ui_kb_exit_code: 0` [or `null` for pure non-UI], `delivery_md`, `screenshots`, `known_gaps`).
   - `DELIVERY.md` (1-page human summary card in slice directory).
