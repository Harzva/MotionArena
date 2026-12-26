# MotionArena-Bench v1.0

**MotionArena-Bench v1.0** is an open, multi-dimensional, live-game evaluation benchmark for frontier LLMs and agent harnesses built on top of [`MotionArena`](../index.html), merged BotStudio deterministic engines (`botstudio-games/`), 60 Construct 2 bridged H5 arcade games (`h5-games/`), and verified offline NAS H5 vault games.

- **Canonical Suite Specification:** [`benchmark_suite.v1.json`](./benchmark_suite.v1.json) (`schema: "motionarena.benchmark_suite.v1"`, `leaderboard_schema_version: "1.0"`)
- **Fairness Charter:** [`../PROTOCOL.md`](../PROTOCOL.md)
- **Live Scorer:** [`openskill_scorer.py`](./openskill_scorer.py) → emits [`leaderboard.json`](./leaderboard.json) & [`leaderboard_data.js`](./leaderboard_data.js)
- **Batch Runner CLI:** [`bench_runner.mjs`](./bench_runner.mjs) → emits `motionarena.bench_run.v1` traces under `benchmark/runs/<run-id>/`
- **Interactive Leaderboard UI:** Open [`../index.html#leaderboard`](../index.html#leaderboard) (click the **`🏆 榜单`** tab)

---

## 1. Benchmark Architecture: 6 Dimensions × 16 Core Games

Every core game is assigned to one of **6 orthogonal capability dimensions** (equal `1/6` macro weight per dimension), declares explicit deterministic `fixed_seeds`, a bounded `scoring_formula` (`normalized_0_100`, `higher_is_better`), strict `allowed_tools` whitelist, an `anti_contamination_perturbation` policy, and a verified `arena_game_id` / `arena_mode_id` link into `index.html`.

| Dimension (`weight`) | Game ID | Title (ZH / EN) | Source | Arena ID / Mode | Clock Mode | Real Traces Verified |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **`arithmetic_planning`**<br>精确算力与长程规划 (1/6) | `magic_tower` | 经典魔塔 1–10F / Classic Magic Tower 10F | Native | `g124` / `magic_tower` | `lockstep` | 1 (410 calls) |
| | `h5_2048` | 2048 数字合成规划 (NAS H5) | NAS H5 (`sy80-25` / `95套`) | `g193` / `h5-47` (fallback) | `lockstep` | 0 (ready) |
| **`realtime_spatial_rts`**<br>实时空间与策略微操 (1/6) | `tentacle_wars` | 细菌触手战争 / Tentacle Wars | Native | `g120` / `bacteria_tentacle` | `realtime` | 2 (202 turns) |
| | `rts_ra2_wc3` | 红警2 & 魔兽3 经典 RTS (+ NAS `WAKR` 适配) | Native + NAS `WAKR.zip` | `g133` / `red_alert_rts` | `lockstep` | 1 (360 turns) |
| | `tank_code_policy` | BotStudio 弹射坦克 (Code-as-Policy & 5-Harness) | BotStudio Engine | `g146` / `tank-code-as-policy` | `code_as_policy` | 5 (10M + 150H) |
| | `stickman_vs_ui` | 豆头火柴人大战桌面弹窗 / Stickman vs Crash UI | Native | `g112` / `stick_screen` | `realtime` | 1 (75 turns) |
| **`imperfect_info_prob`**<br>不完全信息与概率博弈 (1/6) | `doudizhu` | BotStudio 复式斗地主 / Duplicate Doudizhu | BotStudio Engine | `g093` / `g093` | `lockstep` | 4 (520+ calls) |
| | `wsop_holdem` | WSOP 四街无限制德州扑克 / No-Limit Hold'em | Native | `g088` / `g088` | `lockstep` | 1 |
| | `sealed_bid` | BotStudio 暗标拍卖会 (8藏品) / Sealed-Bid Auction | BotStudio Engine | `g144` / `sealed-bid` | `lockstep` | 0 (ready) |
| **`social_tom`**<br>社交推理与心理理论 (1/6) | `moonlit_werewolf` | 暗月 & 太空狼人杀 / Moonlit & Space Werewolf | Native | `g098` / `g098` | `lockstep` | 2 |
| | `xmas_white_elephant` | 圣诞偷礼盲盒大战 / White Elephant Gift Steal | Native Addon | `g208` / `xmas_white_elephant` | `lockstep` | 1 (33 events) |
| | `qipashuo_debate` | AI 奇葩说 · 百人跑票辩论场 / Qipashuo Debate | Native | `g207` / `qipashuo_debate` | `lockstep` | 2 (112 events) |
| **`game_theory_cooperation`**<br>博弈论与合作背刺 (1/6) | `gametheory_trilogy` | 博弈论三部曲 (囚徒/公地/最后通牒) | Native | `g076` / `ipd` | `lockstep` | 1 (44 turns) |
| | `xmas_blizzard_campfire` | 圣诞夜暴风雪篝火求生 / Blizzard Campfire | Native | `g041` / `blizzard` | `lockstep` | 1 (29 events) |
| **`ood_generalization`**<br>零样本泛化与盲测池 (1/6) | `h5_arcade_blind` | H5 街机盲测池 (60原生 / 666 NAS盲测) | H5 Bridge + NAS | `g155` / `h5-09` | `lockstep` | 1 (197 turns) |
| | `nas_waky_musket_brawl` | 火枪大乱斗 2D 竞技射击 (NAS `WAKY.zip`) | NAS H5 (`WAKY.zip`) | `g148` / `h5-02` (fallback) | `realtime` | 0 (ready) |

> **Extension Pool (`extension_pool[]`):** Verified v1.1 candidates (`h5_sokoban` `sy80-39`, `h5_minesweeper` `sy80-40`, `mahjong` `g143`, `outdoor_br` `g038`) are pre-cataloged in `benchmark_suite.v1.json`.

---

## 2. Fairness Tracks & Official Naming Policy

### Dual Evaluation Tracks
1. **Track A — Cross-Model (`SAME_HARNESS_CROSS_MODEL`)**: All competing models share the exact same prompt harness, `allowed_tools` whitelist, `temperature=0.3`, `max_tokens=512`, `max_json_retries=3` (forfeit after 3 consecutive invalid JSON/tool calls), identical deterministic seed, and `human_intervened=false`.
2. **Track B — Cross-Harness (`SAME_MODEL_CROSS_HARNESS`)**: All seats lock the same `base_model` and `allowed_tools`, isolating reasoning architecture gains across `zero-shot`, `react`, `workflow`, `plan-execute`, and `reflexion`.

### Strict Official Model Naming
All leaderboard outputs MUST canonicalize raw provider slugs and legacy trace aliases via `model_canonical_names` in `benchmark_suite.v1.json`:
- Canonical examples: `Qwen4-Max`, `Qwen4-35B`, `Qwen3.8-Max`, `Qwen3.8-Flash`, `Qwen3.7-Plus`, `DeepSeek-V4.1-Flash`, `DeepSeek-V4-Pro`, `DeepSeek-Flash`, `GLM-5.4`, `GPT-6.3`, `Claude Opus 5.5`, `Gemini-4-Neon`, `Gemini-4-Hydrogen`, `Kimi-K3.1-Pro`, `Step-5`.
- **Forbidden nicknames (never emitted on leaderboards):** `DS快版`, `千问Max`, `千问35B`, `DS Flash`, `DS-V4.1-Flash`, `Opus 5.5`, `Gemini 4 Hy`, `Muse 1.1`, `MiMo 2.6`, `Kimi Pro`, `Qwen4 35B`.

---

## 3. Scoring, OpenSkill Elo & Pareto Frontier

### Plackett-Luce / TrueSkill Math
`openskill_scorer.py` computes multi-player skill ratings via `openskill.models.PlackettLuce` (with an identical zero-dependency pure-Python Plackett-Luce fallback):
- Prior parameters: `mu0 = 25.0`, `sigma0 = 25 / 3 ≈ 8.3333`, `beta = 25 / 6 ≈ 4.1667`, `tau = 25 / 300 ≈ 0.0833`
- **Conservative Rating:** `conservative = mu - 3 * sigma`
- **Elo Scale:** `elo = round(1500 + (mu - 25.0) * 40, 1)`
- **Per-Game Normalized Score (`0–100`):** Computed from each game's `scoring_formula.normalized_0_100` (clamped to `[0, 100]`, higher is better), aggregated into per-dimension weighted means (`dimension_scores`) and overall composite score.
- **Cost & Pareto Frontier:** Token costs are estimated from `pricing_usd_per_1m_tokens` (`input`, `output`, `blended`). A model is marked `pareto_optimal: true` if no competing model achieves strictly higher `elo` at equal or lower `estimated_cost_usd` per match (or equal `elo` at strictly lower cost).

### Excluded Non-Live Traces
To protect real-data integrity, `excluded_non_live_traces` explicitly excludes:
- `traces/oneshot_scorecard_traces.jsonl` (`OFFLINE_DETERMINISTIC_VERIFY` synthetic offline verification trace)
- `traces/2026-12_ep02_outdoor_br_smoke_clutch.jsonl` (single-seat 3-turn highlight clip)

---

## 4. How to Score Traces

Run from `.`:

```bash
# Score all real live traces under traces/ and emit leaderboard.json + leaderboard_data.js
python3 benchmark/openskill_scorer.py \
  --suite benchmark/benchmark_suite.v1.json \
  --traces-dir traces \
  --out-json benchmark/leaderboard.json \
  --out-js benchmark/leaderboard_data.js

# Score real traces PLUS additional batch benchmark runs
python3 benchmark/openskill_scorer.py \
  --suite benchmark/benchmark_suite.v1.json \
  --traces-dir traces \
  --extra-runs benchmark/runs/<run-id>

# Run scorer unit tests
python3 -m unittest benchmark/test_scorer.py
```

---

## 5. How to Run Batch Benchmarks (`bench_runner.mjs`)

`bench_runner.mjs` runs concurrent multi-seed benchmark evaluations using Node.js ESM with zero external npm dependencies.

```bash
# 1. Re-score existing real traces (no API calls, pure real leaderboard)
node benchmark/bench_runner.mjs \
  --suite benchmark/benchmark_suite.v1.json \
  --mode replay-existing

# 2. Deterministic local smoke test (validates full runner -> JSONL -> scorer pipeline)
node benchmark/bench_runner.mjs \
  --suite benchmark/benchmark_suite.v1.json \
  --models Qwen4-Max,Qwen4-35B,DeepSeek-V4.1-Flash,GLM-5.4 \
  --games gametheory_trilogy,xmas_white_elephant,xmas_blizzard_campfire \
  --seeds 2 \
  --concurrency 4 \
  --mode mock-smoke \
  --out-dir benchmark/runs/smoke-test

# 3. Live API benchmark via local Magpie or OpenAI-compatible gateway (secrets via env ONLY)
MAGPIE_API_BASE="http://127.0.0.1:8080/v1/chat/completions" \
MAGPIE_API_KEY="$MAGPIE_API_KEY" \
node benchmark/bench_runner.mjs \
  --suite benchmark/benchmark_suite.v1.json \
  --models Qwen4-Max,Qwen4-35B,DeepSeek-V4.1-Flash,DeepSeek-V4-Pro,GLM-5.4 \
  --games gametheory_trilogy,xmas_white_elephant,xmas_blizzard_campfire,magic_tower \
  --seeds 101,202,303 \
  --concurrency 4 \
  --track cross-model \
  --mode live-magpie \
  --out-dir benchmark/runs/live-20261226

# Run runner unit & integration tests
node --test benchmark/test_runner.mjs
```

### Standard Run Trace Format (`motionarena.bench_run.v1`)
Each match is saved to `benchmark/runs/<run-id>/<game_id>__seed_<seed>.jsonl` with three JSONL event types:
1. `event: "match_header"` — `match_id`, `run_id`, `game_id`, `game_name_zh`, `dimension`, `arena_mode_id`, `track`, `mode`, `seed`, `timestamp`, `controlled_vars`, `participants`
2. `event: "turn"` — `match_id`, `game_id`, `seed`, `turn`, `seat`, `actor`, `model_id`, `harness`, `action`, `inner_os`, `state_summary`, `valid`, `retries`, `forfeited`, `prompt_tokens`, `completion_tokens`, `tokens`, `latency_ms`, `estimated_cost_usd`
3. `event: "match_result"` — `match_id`, `run_id`, `game_id`, `game_name_zh`, `dimension`, `arena_mode_id`, `track`, `mode`, `seed`, `timestamp`, `winner`, `participants[]` (`seat`, `model_id`, `harness`, `rank`, `raw_score`, `normalized_score`, `prompt_tokens`, `completion_tokens`, `tokens`, `latency_ms`, `avg_latency_ms`, `violations`, `violation_count`, `forfeited`, `estimated_cost_usd`)

---

## 6. NAS Game Vault Adapters (Read-Only Source Policy)

NAS archives under `<LOCAL_READONLY_VAULT>` are **strictly read-only**. All unpacking and staging happen under `<LOCAL_BUILD_ARTIFACT>`:
- **`h5_2048` (`sy80-25` / `95套/2048`):** Pure DOM/CSS/JS with zero external network dependencies.
- **`rts_ra2_wc3` (`WAKR.zip` — Red Alert 2 Chrono Divide v0.78.1-c2):** Pure static Three.js + `7zz.wasm` + `@chronodivide/game-api`. In the SanDisk staged copy only: launch `demo.html` (bypasses `index.html` DevTools trap), rewrite `config.ini` `gameResArchiveUrl=/full-pack.7z`, and point `mods.ini` to local `res/gonghui-05012025-1.zip`.
- **`nas_waky_musket_brawl` (`WAKY.zip` — 火枪大乱斗):** Pure static Cocos Creator 2.4.10 (`Linux端/服务端.zip` → `服务端/365ym.zip` → `www/wwwroot/game/`), controlled via native `WASD` + `J` (fire) / `K` (dodge) / `L` (reload) / `Space` (grenade).

---

## 7. Interactive Leaderboard UI

Serve the repo root over local HTTP (or open `index.html` directly via `file://`, which seamlessly falls back to `benchmark/leaderboard_data.js`):

```bash
python3 -m http.server 8765 --bind 127.0.0.1 -d .
# Open http://127.0.0.1:8765/index.html#leaderboard
```

Clicking any score cell in the Models × Games matrix opens the **Replay & Chain-of-Thought OS Inspector Drawer**, and clicking **「▶ 跳入 MotionArena 实机重演」** switches directly to the corresponding playable arena via `arena_jump_resolution_order`.
