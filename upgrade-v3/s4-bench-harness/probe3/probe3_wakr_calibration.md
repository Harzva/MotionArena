# M1 Probe 3: WAKR (`wakr-ra2-gonghui`) Token Calibration & Core-6 Slot #3 Decision

- **Generated:** `2026-12-26T07:31:30.768Z`
- **Decision:** **`MOVE_WAKR_TO_EXHIBITION_ASSIGN_RAILS_SLOT3`**
- **Assigned Core-6 Slot #3:** **`rails`**
- **WAKR Disposition:** `flagship_exhibition_special_event`
- **Budget Threshold:** `80,000` tokens/match (single-commander @ `quantum_ticks=12`, 180s @ 15 Hz = 2,700 ticks = 225 steps)
- **Total Real Magpie Calls:** `85/90` (3 anchors × 5 paired seeds × 6 waves; 5 DeepSeek-V4.1-Flash calls hit HTTP 502 after burning full 1,536-token completion cap in reasoning)
- **Estimated Live Spend:** `$0.1018`

## Summary Verdict

> Even with ultra-compact prompt (~507 prompt tokens) and reasoning_effort="low", projected 180s WAKR single-commander tokens at decision_quantum_ticks=12 (192,502) EXCEED the 80,000 budget by 2.41x (1v1 dual-commander: 385,004, 4.81x; historical live RA2 commander trace ra2-gonghui-ai-20261226.jsonl averages 1667 tok/call => 375,075 single-side, 4.69x). Additionally, 5 DeepSeek-V4.1-Flash calls hit the 1,536 completion cap purely inside reasoning tokens, making our measured avg a conservative lower bound. Anchor mean score spread was 13.83 pts. Decision: move WAKR to Flagship Exhibition / Special Event; assign authoritative Node kernel `rails` (2-4p deterministic planning) to Core-6 Slot #3.

## Anchor Model Calibration (Measured Real Magpie Calls)

| Model | Calls (HTTP/Parse) | Avg Prompt | Avg Completion (Reasoning %) | Avg Tokens/Step | Measured 6-Step Ep | Projected 180s (q=12, 1P) | Projected 180s (q=12, 1v1) | Avg Latency | Mean Score (min–max) | W/D/L | USD Est |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Qwen4-Max | 30/30 | 519 | 349 (88%) | **868.1** | 5208.4 | **195,315** | 390,630 | 5816ms | 14.29 (0–27.52) | 0/0/5 | $0.0664 |
| GLM-5.4 | 30/29 | 469.5 | 50 (23%) | **519.4** | 3116.6 | **116,872** | 233,745 | 1379ms | 23.68 (0–55.03) | 1/0/4 | $0.0231 |
| DeepSeek-V4.1-Flash | 25/24 | 532.6 | 711.3 (94%) | **1243.9** | 6219.6 | **279,882** | 559,764 | 5598ms | 9.85 (0–17.97) | 0/0/5 | $0.0123 |

- **Global Avg Tokens/Step (Measured, Lower Bound):** `855.6`
- **Global Measured 6-Step Episode Avg:** `4848.2` tokens (NOT conflated with full 180s q=12!)
- **Projected 180s q=12 Single-Side Total:** `192,502` tokens (**FAIL**, 2.41× over `80,000`)
- **Projected 180s q=12 Dual-Side (1v1) Total:** `385,004` tokens (4.81× over `80,000`)
- **Anchor Mean Score Spread:** `13.83` pts (across-episode spread: `55.03` pts; threshold >= 5.0 -> PASS)

## Cadence Sensitivity (180s Skirmish @ 15 ticks/sec = 2,700 ticks)

| `quantum_ticks` | Interval (s) | Steps / Commander | Single-Side Tokens | Dual 1v1 Tokens | <= 80,000 (1P)? |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 12 | 0.8s | 225 | 192,502 | 385,004 | NO |
| 15 | 1s | 180 | 154,002 | 308,003 | NO |
| 75 | 5s | 36 | 30,800 | 61,601 | YES |
| 150 | 10s | 18 | 15,400 | 30,800 | YES |
| 450 | 30s | 6 | 5,133 | 10,267 | YES |

## Historical Live RA2 Trace Cross-Check

| Source Trace | Calls | Avg Tokens/Call | Cmd Calls | Avg Cmd Tokens/Call | Observed Hz | Projected 180s q=12 (1P) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `ra2-gonghui-ai-20261226.jsonl` | 36 | 1498 | 28 | 1667 | 15.01 | 375,075 |
| `ra2-chronodivide-20261226.jsonl` | 49 | 1340 | 45 | 1353 | n/a | 304,425 |
| `2026-12_ra2_chronodivide_agy_4models_live.jsonl` | 34 | 1641 | 0 | 1641 | n/a | 369,225 |

## Fallback Kernel Evaluation (`rails` vs `caravan`)

| Game ID | Title | Rules Version | Seats | 1v1 Paired Seed | Smoke Test | Verdict |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| `rails` | 铁道计划 | `1.0.0` | 2-4 | YES | 2p: 133 steps (scores 40 vs 20); 3p: 150 steps (scores 17/38/13) | **SELECTED_FALLBACK** |
| `caravan` | 驿路通商 | `caravan/1` | 3-5 | NO | 3p: 45 steps (scores 0/-10/10; routePoints=0 for all seats under baseline) | **RESERVE_OOD_OR_EVENT** |

## Honesty & Methodology Notes

- Directly measured 90 real Magpie HTTP calls (3 anchors x 5 paired seeds x 6 tactical waves at 450-tick/30s spacing). Full 180s totals at quantum_ticks=12 (225 steps/commander) and quantum_ticks=15 (180 steps/commander) are explicitly extrapolated from measured per-step tokens and cross-checked against historical live RA2 traces.
- 5 of 30 DeepSeek-V4.1-Flash requests hit HTTP 502 after burning the full 1,536-token completion cap inside reasoning tokens, so measured DeepSeek-V4.1-Flash (1,243.9 tok/step) and global avg (855.6 tok/step) are conservative LOWER BOUNDS.
- Even when stripping radio taunts/commentary and forcing `reasoning_effort="low"`, live reasoning tokens accounted for 88% (Qwen4-Max) and 94% (DeepSeek-V4.1-Flash) of completion output.
- Note: `wakr-ra2-gonghui` also requires WebGL/WASM + 146 MB resource pack and ~1.4–5.8s/call real-time latency even at low reasoning (15–20s/call in historical live WebGL traces), making `q=12` (0.8s/step) **physically infeasible for live wall-clock benchmarks** as well as over token budget.
- Non-200 / parse-fail log: 1 `GLM-5.4` invalid enum (`focus_target="AIR"`), 1 `DeepSeek-V4.1-Flash` malformed JSON, and 5 `DeepSeek-V4.1-Flash` HTTP 502 reasoning-length truncations (all honestly preserved in `wakr_probe3_live.jsonl`).
- All saved JSON/MD/JSONL files are scrubbed of private paths, API keys, account identifiers, and non-canonical model nicknames.
