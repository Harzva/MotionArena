# MotionArena s7 — 8-Model AGY Full-32 Tier-S & OOD-20 Live Sweep Report

- **Generated At (UTC)**: `2026-12-26T16:59:34.762Z`
- **Sweep Stage**: `wave2_partial`
- **Rule Semver**: `3.0.0` | **Billing Channel**: Zero-API-Cost Dual Subscription (`$0.00`)
- **Tier-S Coverage**: **24/32** Group A · **32/32** Group B · **5/32** Cross-Finals (**5/32** complete 3-stage)
- **OOD-20 Blind Arcade Coverage**: **16/20** Tier-B games (quarantined exclusions verified: `0` present)
- **Sweep Volume**: **77** live matches · **1,071** real live decisions · **481,542** tokens (`$0.00` incremental API cost)
- **Unified v3 Leaderboard Totals**: **14** official models (**10** verified `RD <= 55`, `3/3` compliance) · **1,713** total live calls

## 1. Bucket Coverage Breakdown

| Bucket | Total Games | Group A | Group B | Cross-Finals | OOD All-8 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `node9` | 9 | 5/9 | 9/9 | 0/9 | — |
| `pve6` | 6 | 4/6 | 6/6 | 2/6 | — |
| `native6` | 6 | 6/6 | 6/6 | 3/6 | — |
| `vault11` | 11 | 9/11 | 11/11 | 0/11 | — |
| `ood20` | 20 | — | — | — | 16/20 |

## 2. 8-Model Tier-S Glicko-2 Standings (Wave-Batched Glickman 2012)

| Rank | Model | Group | Glicko-2 | RD | Conservative | W-D-L | Overall Champs | Finals Wins | Avg Score | Valid Action % | Avg Latency (ms) |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | Claude Opus 5.5 | Group A | 1575.76 | 55.07 | 1465.62 | 16-3-8 | 4 | 0 | 73.72 | 99.0% | 38495 |
| 2 | Gemini-4-Neon | Group A | 1554.53 | 56.72 | 1441.09 | 13-5-8 | 3 | 1 | 71.68 | 83.9% | 29759 |
| 3 | Orchestrator-Neon | Group B | 1539.52 | 50.29 | 1438.94 | 15-6-13 | 5 | 1 | 72.42 | 95.0% | 52691 |
| 4 | Gemini-Helium | Group B | 1513.75 | 47.64 | 1418.47 | 18-7-11 | 7 | 2 | 70.59 | 95.3% | 31018 |
| 5 | Claude Sonnet 5.5 | Group A | 1510.36 | 54.63 | 1401.10 | 11-3-13 | 3 | 1 | 69.76 | 99.0% | 37353 |
| 6 | Orchestrator-Carbon | Group B | 1474.20 | 48.98 | 1376.24 | 12-8-15 | 4 | 0 | 65.79 | 88.3% | 49969 |
| 7 | Gemini-4-Hydrogen | Group B | 1455.08 | 51.79 | 1351.50 | 12-5-16 | 5 | 0 | 67.63 | 85.1% | 27588 |
| 8 | Gemini-4-Carbon | Group A | 1382.82 | 57.27 | 1268.28 | 8-3-15 | 1 | 0 | 60.21 | 82.6% | 29312 |

### Group A vs Group B Cross-Finals Summary

- **Group A Cross-Finals Titles**: 2 (Group A Avg Score: 68.84)
- **Group B Cross-Finals Titles**: 3 (Group B Avg Score: 69.11)

## 3. Unified Official Main Board (`benchmark/v3_leaderboard.json`)

| Rank | Model | Provider | Verified | Glicko-2 | RD | Matches | Live Calls | Pareto |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | Claude Opus 5.5 | Anthropic | YES | 1615.98 | 28.55 | 45 | 114 | YES |
| 2 | Gemini-4-Neon | Google | YES | 1596.92 | 28.79 | 44 | 111 | YES |
| 3 | Gemini-4-Carbon | Google | YES | 1552.25 | 29.02 | 44 | 110 | YES |
| 4 | Gemini-4-Hydrogen | Google | YES | 1532.81 | 31.63 | 51 | 132 | YES |
| 5 | Qwen3.8-Max | Alibaba | YES | 1467.48 | 36.02 | 24 | 48 | YES |
| 6 | DeepSeek-V4.1-Flash | DeepSeek | YES | 1466.84 | 36.02 | 24 | 48 | YES |
| 7 | GLM-5.4 | Zhipu | YES | 1450.82 | 36.07 | 24 | 48 | YES |
| 8 | Qwen3.8-Flash | Alibaba | YES | 1446.57 | 35.96 | 24 | 48 | — |
| 9 | DeepSeek-V4-Pro | DeepSeek | YES | 1430.43 | 36.01 | 24 | 48 | — |
| 10 | Qwen4-Max | Alibaba | YES | 1426.04 | 36.21 | 24 | 48 | — |
| 11 | Claude Sonnet 5.5 | Anthropic | PROVISIONAL | 1586.06 | 28.53 | 45 | 114 | — |
| 12 | Orchestrator-Neon | Google | PROVISIONAL | 1578.47 | 43.85 | 34 | 119 | — |
| 13 | Gemini-Helium | Google | PROVISIONAL | 1556.74 | 41.94 | 36 | 127 | — |
| 14 | Orchestrator-Carbon | Google | PROVISIONAL | 1516.50 | 43.02 | 35 | 120 | — |

## 4. Per-Game Tier-S Champions & Match Records (32 Flagship Games)

| Game ID | Title | Bucket | Stage | Group A Winner | Group B Winner | Cross-Finals Champion | Score | Models | Calls |
| :--- | :--- | :---: | :---: | :--- | :--- | :--- | :---: | :---: | :---: |
| `botstudio-caravan` | 驿路通商 | `node9` | `wave2` | Gemini-4-Neon (99.2) | Gemini-Helium (100.0) | Pending | 100.00 | 8 | 24 |
| `botstudio-rails` | 铁道计划 | `node9` | `wave2` | Gemini-4-Neon (100.0) | Gemini-Helium (100.0) | Pending | 100.00 | 8 | 24 |
| `botstudio-tycoon` | 大富翁商业环盘 | `node9` | `wave2` | Claude Opus 5.5 (99.7) | Orchestrator-Neon (99.7) | Pending | 99.74 | 8 | 23 |
| `botstudio-lantern-watch` | 灯塔守夜 | `node9` | `wave2` | Gemini-4-Carbon (86.3) | Gemini-4-Hydrogen (100.0) | Pending | 100.00 | 8 | 24 |
| `botstudio-mahjong` | 四人麻将 (136张) | `node9` | `wave2` | Claude Sonnet 5.5 (100.0) | Orchestrator-Neon (98.3) | Pending | 100.00 | 8 | 24 |
| `botstudio-sealed-bid` | 暗标拍卖会 (8藏品) | `node9` | `wave2` | — | Orchestrator-Carbon (100.0) | Pending | 100.00 | 4 | 12 |
| `botstudio-doudizhu` | 复式斗地主 | `node9` | `wave2` | — | Gemini-4-Hydrogen (89.7) | Pending | 89.67 | 4 | 12 |
| `botstudio-zuma` | 祖玛·遗迹弹珠 | `node9` | `wave2` | — | Orchestrator-Carbon (92.6) | Pending | 92.57 | 4 | 12 |
| `botstudio-tank-code-as-policy` | 弹射坦克 (Code-as-Policy) | `node9` | `wave2` | — | Orchestrator-Neon (98.0) | Pending | 98.00 | 4 | 16 |
| `pve_gomoku` | 五子棋 9×9 人机对战 | `pve6` | `wave2` | Gemini-4-Neon (96.5) | Orchestrator-Neon (97.0) | Pending | 97.00 | 8 | 30 |
| `pve_gametheory` | 囚徒困境 · 5 轮博弈 | `pve6` | `final` | Gemini-4-Carbon (68.3) | Orchestrator-Neon (45.0) | Gemini-Helium (55.0) | 55.00 | 8 | 60 |
| `pve_debate` | AI 奇葩说 · 3 轮人机辩论 | `pve6` | `wave2` | — | Orchestrator-Neon (88.5) | Pending | 88.54 | 4 | 16 |
| `pve_xmas_gift` | 圣诞偷礼盲盒大战 | `pve6` | `wave2` | — | Gemini-Helium (98.0) | Pending | 98.00 | 4 | 12 |
| `pve_blizzard` | 圣诞夜暴风雪篝火求生 | `pve6` | `final` | Claude Opus 5.5 (72.3) | Gemini-Helium (72.3) | Gemini-Helium (72.3) | 72.25 | 8 | 48 |
| `pve_magic_tower` | 经典魔塔 3F 极速竞速 | `pve6` | `wave2` | Claude Opus 5.5 (89.7) | Orchestrator-Neon (100.0) | Pending | 100.00 | 8 | 40 |
| `native-tentacle-wars` | 细菌大战 · 触手切断进化 | `native6` | `final` | Claude Sonnet 5.5 (88.3) | Orchestrator-Carbon (92.1) | Claude Sonnet 5.5 (89.3) | 89.25 | 8 | 48 |
| `native-red-alert-rts` | 红色警戒2 · 温带河谷遭遇战 | `native6` | `wave2` | Claude Opus 5.5 (91.6) | Gemini-4-Hydrogen (96.8) | Pending | 96.84 | 8 | 32 |
| `native-warcraft-rts` | 魔兽争霸3 · 失落的神庙 | `native6` | `final` | Gemini-4-Carbon (87.0) | Gemini-Helium (89.4) | Gemini-4-Neon (88.5) | 88.55 | 8 | 48 |
| `native-outdoor-br` | 四模型户外荒野吃鸡 | `native6` | `wave2` | Claude Opus 5.5 (90.6) | Gemini-4-Hydrogen (84.7) | Pending | 90.57 | 8 | 32 |
| `native-vampire-survivor` | 绝境幸存者 · 360° 割草进化 | `native6` | `final` | Claude Sonnet 5.5 (98.7) | Orchestrator-Carbon (98.9) | Orchestrator-Neon (96.8) | 96.81 | 8 | 48 |
| `native-urban-purge` | 装甲纵队 · 城市清剿尸潮 | `native6` | `wave2` | Claude Sonnet 5.5 (99.0) | Orchestrator-Carbon (100.0) | Pending | 100.00 | 8 | 32 |
| `wakr-ra2-gonghui` | 红色警戒2 · 共和国之辉 | `vault11` | `wave2` | Gemini-4-Neon (92.8) | Gemini-4-Hydrogen (78.3) | Pending | 92.75 | 8 | 24 |
| `p80-04-pvz` | 植物大战僵尸 18关 | `vault11` | `wave2` | Gemini-4-Neon (100.0) | Gemini-Helium (100.0) | Pending | 100.00 | 8 | 24 |
| `p80-52-tank` | 经典 FC 坦克大战 | `vault11` | `wave2` | Claude Opus 5.5 (100.0) | Orchestrator-Neon (96.8) | Pending | 100.00 | 8 | 24 |
| `p80-02-bunengsi` | 一个都不能死 | `vault11` | `wave2` | Claude Opus 5.5 (100.0) | Orchestrator-Neon (77.7) | Pending | 100.00 | 8 | 24 |
| `p80-59-shenjingmao` | 围住神经猫 | `vault11` | `wave2` | Gemini-4-Neon (94.0) | Gemini-Helium (100.0) | Pending | 100.00 | 8 | 24 |
| `p80-58-3dboxing` | 3D拳王拳击 | `vault11` | `wave2` | Gemini-4-Carbon (80.0) | Gemini-Helium (80.0) | Pending | 80.00 | 8 | 24 |
| `p80-63-squishybird` | 压扁像素小鸟 | `vault11` | `wave2` | Claude Sonnet 5.5 (74.1) | Gemini-Helium (68.1) | Pending | 74.14 | 8 | 24 |
| `p431-cjmla` | 超级马里奥 H5 | `vault11` | `wave2` | Gemini-4-Carbon (87.7) | Gemini-Helium (80.0) | Pending | 87.74 | 8 | 24 |
| `p431-cutfruit` | 切水果 纯净版 | `vault11` | `wave2` | Claude Opus 5.5 (96.0) | Gemini-4-Hydrogen (100.0) | Pending | 100.00 | 8 | 24 |
| `p80-65-xiangqi` | 中国象棋 AI对战 | `vault11` | `wave2` | — | Gemini-4-Hydrogen (100.0) | Pending | 100.00 | 4 | 12 |
| `waky-musket-brawl` | 火枪大乱斗 | `vault11` | `wave2` | — | Orchestrator-Carbon (100.0) | Pending | 100.00 | 4 | 12 |

## 5. OOD-20 Blind Arcade Zero-Shot Sub-Board (Isolated from Core-6)

| Rank | Model | Group | OOD Glicko-2 | RD | Games | Wins | Top-3 | Avg Score | C2 Avg | Vault Avg | Avg Latency (ms) |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | Gemini-4-Carbon | Group A | 1530.27 | 52.40 | 16 | 5 | 7 | 57.23 | 61.53 | 50.07 | 35780 |
| 2 | Orchestrator-Carbon | Group B | 1522.62 | 52.40 | 16 | 1 | 4 | 57.20 | 59.87 | 52.74 | 47300 |
| 3 | Gemini-4-Neon | Group A | 1502.48 | 52.40 | 16 | 1 | 7 | 56.33 | 59.75 | 50.64 | 36741 |
| 4 | Orchestrator-Neon | Group B | 1491.97 | 52.40 | 16 | 0 | 3 | 56.21 | 59.78 | 50.26 | 52587 |
| 5 | Claude Sonnet 5.5 | Group A | 1508.77 | 68.07 | 8 | 3 | 5 | 52.43 | 59.52 | 50.07 | 37932 |
| 6 | Gemini-Helium | Group B | 1473.36 | 52.40 | 16 | 2 | 8 | 55.29 | 59.52 | 48.24 | 31964 |
| 7 | Gemini-4-Hydrogen | Group B | 1472.53 | 52.40 | 16 | 3 | 9 | 55.15 | 60.79 | 45.74 | 31793 |
| 8 | Claude Opus 5.5 | Group A | 1502.66 | 68.07 | 8 | 1 | 5 | 52.22 | 59.52 | 49.78 | 35316 |

| OOD Game ID | Title | Source | Category | Winner | Score | Models | Calls |
| :--- | :--- | :---: | :---: | :--- | :---: | :---: | :---: |
| `h5-01` | 僵尸鸭猎手 | `h5_c2` | `shooter` | Claude Sonnet 5.5 | 62.75 | 8 | 16 |
| `h5-03` | 坦克大战 | `h5_c2` | `shooter` | Gemini-4-Hydrogen | 65.00 | 8 | 16 |
| `h5-04` | 木乃伊糖果 | `h5_c2` | `match3` | Gemini-Helium | 55.50 | 6 | 12 |
| `h5-08` | 水暖工 | `h5_c2` | `puzzle` | Gemini-4-Carbon | 59.58 | 6 | 12 |
| `h5-09` | 黄金矿工 | `h5_c2` | `arcade` | Gemini-4-Hydrogen | 56.50 | 6 | 12 |
| `h5-15` | 忍者冒险小游戏 | `h5_c2` | `arcade` | Gemini-4-Carbon | 64.75 | 6 | 12 |
| `h5-24` | 交通赛车 | `h5_c2` | `action` | Gemini-4-Carbon | 66.25 | 6 | 12 |
| `h5-38` | 泡泡教授 | `h5_c2` | `match3` | Gemini-4-Neon | 69.03 | 6 | 12 |
| `h5-43` | 快骰子 | `h5_c2` | `puzzle` | Gemini-4-Carbon | 61.53 | 6 | 12 |
| `h5-54` | 机器人X | `h5_c2` | `action` | Gemini-4-Hydrogen | 65.00 | 6 | 12 |
| `nas-cross-sy80-50` | 疯狂打企鹅 | `vault_nas` | `physics` | Claude Opus 5.5 | 56.00 | 8 | 16 |
| `nas-s431-100c` | 是男人就下100层 | `vault_nas` | `action` | Claude Sonnet 5.5 | 55.00 | 8 | 13 |
| `nas-s431-1942` | 空战1942 | `vault_nas` | `shooter` | Gemini-Helium | 52.00 | 8 | 16 |
| `nas-s431-xjmt` | 星际摩托 | `vault_nas` | `racing` | Gemini-4-Carbon | 59.96 | 8 | 12 |
| `nas-sy80-25` | 2048方块版 | `vault_nas` | `puzzle` | Orchestrator-Carbon | 62.43 | 8 | 14 |
| `nas-sy80-45` | 锅打灰太狼 | `vault_nas` | `arcade` | Claude Sonnet 5.5 | 49.24 | 8 | 15 |

## 6. Integrity & Privacy Audit

- **Live Authenticity**: 100% of records carry `verified_live: true` from real live trace files (zero mocked or fabricated records).
- **Zero Contamination**: `cross_obs_tier = 0`, `cross_rule_semver = 0`, `byok_in_official = 0`, `byok_in_iq_radar = 0`, `ood5_in_core6 = 0`, `ocr_games_in_core6 = 0`.
- **Privacy & Canonical Naming**: `privacy_clean = true`, `forbidden_nicknames_found = 0`, `quarantined_games_present = 0`.
- **Emitted Artifacts**: `benchmark/tier_s_live_records.json`, `benchmark/tier_s_live_records_data.js`, `benchmark/v3_leaderboard.json`, `benchmark/v3_leaderboard_data.js`, `upgrade-v3/s7-agy-full-sweep/reports/sweep_summary.json`, `upgrade-v3/s7-agy-full-sweep/reports/SWEEP_REPORT.md`.
