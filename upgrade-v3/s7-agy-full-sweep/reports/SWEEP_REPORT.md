# MotionArena s7 — 8-Model AGY Full-32 Tier-S & OOD-20 Live Sweep Report

- **Generated At (UTC)**: `2026-12-26T21:40:07.214Z`
- **Sweep Stage**: `wave2_partial`
- **Rule Semver**: `3.0.0` | **Billing Channel**: Zero-API-Cost Dual Subscription (`$0.00`)
- **Tier-S Coverage**: **32/32** Group A · **32/32** Group B · **9/32** Cross-Finals (**9/32** complete 3-stage)
- **OOD-20 Blind Arcade Coverage**: **20/20** Tier-B games (quarantined exclusions verified: `0` present)
- **Sweep Volume**: **874** live matches · **9,554** real live decisions · **6,328,315** tokens (`$0.00` incremental API cost)
- **Unified v3 Leaderboard Totals**: **15** official models (**10** verified `RD <= 55`, `3/3` compliance) · **10,196** total live calls

## 1. Bucket Coverage Breakdown

| Bucket | Total Games | Group A | Group B | Cross-Finals | OOD All-8 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `node9` | 9 | 9/9 | 9/9 | 2/9 | — |
| `pve6` | 6 | 6/6 | 6/6 | 2/6 | — |
| `native6` | 6 | 6/6 | 6/6 | 4/6 | — |
| `vault11` | 11 | 11/11 | 11/11 | 1/11 | — |
| `ood20` | 20 | — | — | — | 20/20 |
| `expanded23` | 23 | — | 23/23 (6-Gemini) | — | — |
| `ood_ext` | 284 | — | — | — | 284/284 (OOD-50 Ext) |

## 2. 8-Model Tier-S Glicko-2 Standings (Wave-Batched Glickman 2012)

| Rank | Model | Group | Glicko-2 | RD | Conservative | W-D-L | Overall Champs | Finals Wins | Avg Score | Valid Action % | Avg Latency (ms) |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | Orchestrator-Neon | Group B | 1523.09 | 27.71 | 1467.67 | 23-14-21 | 9 | 1 | 66.13 | 96.4% | 46229 |
| 2 | Orchestrator-Carbon | Group B | 1510.27 | 27.19 | 1455.89 | 21-16-23 | 3 | 1 | 63.68 | 91.9% | 44907 |
| 3 | Claude Sonnet 5.5 | Group A | 1541.06 | 48.70 | 1443.66 | 16-5-14 | 5 | 1 | 72.54 | 99.2% | 31468 |
| 4 | Claude Opus 5.5 | Group A | 1531.20 | 47.62 | 1435.96 | 19-4-13 | 5 | 0 | 70.74 | 99.2% | 32043 |
| 5 | Gemini-4-Neon | Group A | 1489.15 | 27.78 | 1433.59 | 27-13-20 | 6 | 2 | 65.80 | 91.3% | 25809 |
| 6 | Gemini-4-Hydrogen | Group B | 1473.87 | 27.64 | 1418.59 | 23-12-23 | 10 | 1 | 62.66 | 89.2% | 24721 |
| 7 | Gemini-Helium | Group B | 1468.05 | 26.80 | 1414.45 | 24-14-24 | 12 | 2 | 63.90 | 96.2% | 27291 |
| 8 | Gemini-4-Carbon | Group A | 1465.83 | 27.73 | 1410.37 | 21-12-28 | 5 | 1 | 57.68 | 90.3% | 24815 |

### Group A vs Group B Cross-Finals Summary

- **Group A Cross-Finals Titles**: 4 (Group A Avg Score: 66.69)
- **Group B Cross-Finals Titles**: 5 (Group B Avg Score: 64.09)

## 3. Unified Official Main Board (`benchmark/v3_leaderboard.json`)

| Rank | Model | Provider | Verified | Glicko-2 | RD | Matches | Live Calls | Pareto |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | Claude Opus 5.5 | Anthropic | YES | 1601.29 | 26.73 | 54 | 143 | YES |
| 2 | Gemini-4-Neon | Google | YES | 1573.96 | 14.82 | 147 | 395 | YES |
| 3 | Gemini-4-Hydrogen | Google | YES | 1556.33 | 15.11 | 145 | 390 | YES |
| 4 | Gemini-4-Carbon | Google | YES | 1548.56 | 14.80 | 148 | 399 | — |
| 5 | DeepSeek-V4.1-Flash | DeepSeek | YES | 1473.63 | 15.41 | 242 | 654 | YES |
| 6 | Qwen4-Max | Alibaba | YES | 1466.08 | 15.30 | 274 | 757 | YES |
| 7 | GLM-5.4 | Zhipu | YES | 1453.79 | 15.43 | 242 | 651 | YES |
| 8 | Qwen3.8-Flash | Alibaba | YES | 1441.77 | 15.36 | 221 | 575 | — |
| 9 | Qwen3.8-Max | Alibaba | YES | 1457.58 | 23.60 | 77 | 234 | — |
| 10 | DeepSeek-V4-Pro | DeepSeek | YES | 1411.00 | 27.23 | 56 | 157 | — |
| 11 | Claude Sonnet 5.5 | Anthropic | PROVISIONAL | 1600.52 | 26.97 | 53 | 140 | YES |
| 12 | Orchestrator-Neon | Google | PROVISIONAL | 1563.77 | 15.68 | 127 | 373 | — |
| 13 | Orchestrator-Carbon | Google | PROVISIONAL | 1557.32 | 15.61 | 129 | 376 | — |
| 14 | Gemini-Helium | Google | PROVISIONAL | 1537.72 | 15.56 | 131 | 388 | — |
| 15 | GLM-5.3 | Zhipu | PROVISIONAL | 1449.47 | 35.90 | 32 | 110 | — |

## 4. Per-Game Tier-S Champions & Match Records (32 Flagship Games)

| Game ID | Title | Bucket | Stage | Group A Winner | Group B Winner | Cross-Finals Champion | Score | Models | Calls |
| :--- | :--- | :---: | :---: | :--- | :--- | :--- | :---: | :---: | :---: |
| `botstudio-caravan` | 驿路通商 | `node9` | `wave2` | Gemini-4-Neon (99.2) | Gemini-Helium (100.0) | Pending | 100.00 | 15 | 144 |
| `botstudio-rails` | 铁道计划 | `node9` | `final` | Gemini-4-Neon (100.0) | Gemini-Helium (100.0) | Gemini-4-Neon (98.1) | 98.13 | 15 | 156 |
| `botstudio-tycoon` | 大富翁商业环盘 | `node9` | `wave2` | Claude Opus 5.5 (99.7) | Orchestrator-Neon (99.7) | Pending | 99.74 | 15 | 109 |
| `botstudio-lantern-watch` | 灯塔守夜 | `node9` | `wave2` | Gemini-4-Carbon (86.3) | Gemini-4-Hydrogen (100.0) | Pending | 100.00 | 15 | 114 |
| `botstudio-mahjong` | 四人麻将 (136张) | `node9` | `wave2` | Claude Sonnet 5.5 (100.0) | Orchestrator-Neon (98.3) | Pending | 100.00 | 15 | 111 |
| `botstudio-sealed-bid` | 暗标拍卖会 (8藏品) | `node9` | `wave2` | Gemini-4-Neon (100.0) | Orchestrator-Carbon (100.0) | Pending | 100.00 | 15 | 96 |
| `botstudio-doudizhu` | 复式斗地主 | `node9` | `final` | Gemini-4-Carbon (87.5) | Gemini-4-Hydrogen (89.7) | Orchestrator-Carbon (95.8) | 95.83 | 15 | 156 |
| `botstudio-zuma` | 祖玛·遗迹弹珠 | `node9` | `wave2` | Claude Opus 5.5 (98.7) | Orchestrator-Carbon (92.6) | Pending | 98.71 | 15 | 96 |
| `botstudio-tank-code-as-policy` | 弹射坦克 (Code-as-Policy) | `node9` | `wave2` | Claude Sonnet 5.5 (84.5) | Orchestrator-Neon (98.0) | Pending | 98.00 | 15 | 112 |
| `pve_gomoku` | 五子棋 9×9 人机对战 | `pve6` | `wave2` | Gemini-4-Neon (96.5) | Orchestrator-Neon (97.0) | Pending | 97.00 | 15 | 167 |
| `pve_gametheory` | 囚徒困境 · 5 轮博弈 | `pve6` | `final` | Gemini-4-Carbon (68.3) | Orchestrator-Neon (45.0) | Gemini-Helium (55.0) | 55.00 | 15 | 240 |
| `pve_debate` | AI 奇葩说 · 3 轮人机辩论 | `pve6` | `wave2` | Gemini-4-Neon (87.4) | Orchestrator-Neon (88.5) | Pending | 88.54 | 15 | 176 |
| `pve_xmas_gift` | 圣诞偷礼盲盒大战 | `pve6` | `wave2` | Claude Sonnet 5.5 (98.0) | Gemini-Helium (98.0) | Pending | 98.00 | 15 | 144 |
| `pve_blizzard` | 圣诞夜暴风雪篝火求生 | `pve6` | `final` | Claude Opus 5.5 (72.3) | Gemini-Helium (72.3) | Gemini-Helium (72.3) | 72.25 | 15 | 192 |
| `pve_magic_tower` | 经典魔塔 3F 极速竞速 | `pve6` | `wave2` | Claude Opus 5.5 (89.7) | Orchestrator-Neon (100.0) | Pending | 100.00 | 15 | 220 |
| `native-tentacle-wars` | 细菌大战 · 触手切断进化 | `native6` | `final` | Claude Sonnet 5.5 (88.3) | Orchestrator-Carbon (92.1) | Claude Sonnet 5.5 (89.3) | 89.25 | 15 | 192 |
| `native-red-alert-rts` | 红色警戒2 · 温带河谷遭遇战 | `native6` | `final` | Claude Opus 5.5 (91.6) | Gemini-4-Hydrogen (96.8) | Gemini-4-Hydrogen (88.9) | 88.89 | 15 | 192 |
| `native-warcraft-rts` | 魔兽争霸3 · 失落的神庙 | `native6` | `final` | Gemini-4-Carbon (87.0) | Gemini-Helium (89.4) | Gemini-4-Neon (88.5) | 88.55 | 15 | 192 |
| `native-outdoor-br` | 四模型户外荒野吃鸡 | `native6` | `wave2` | Claude Opus 5.5 (90.6) | Gemini-4-Hydrogen (84.7) | Pending | 90.57 | 15 | 175 |
| `native-vampire-survivor` | 绝境幸存者 · 360° 割草进化 | `native6` | `final` | Claude Sonnet 5.5 (98.7) | Orchestrator-Carbon (98.9) | Orchestrator-Neon (96.8) | 96.81 | 15 | 192 |
| `native-urban-purge` | 装甲纵队 · 城市清剿尸潮 | `native6` | `wave2` | Claude Sonnet 5.5 (99.0) | Orchestrator-Carbon (100.0) | Pending | 100.00 | 15 | 176 |
| `wakr-ra2-gonghui` | 红色警戒2 · 共和国之辉 | `vault11` | `wave2` | Gemini-4-Neon (92.8) | Gemini-4-Hydrogen (78.3) | Pending | 92.75 | 15 | 108 |
| `p80-04-pvz` | 植物大战僵尸 18关 | `vault11` | `wave2` | Gemini-4-Neon (100.0) | Gemini-Helium (100.0) | Pending | 100.00 | 15 | 108 |
| `p80-52-tank` | 经典 FC 坦克大战 | `vault11` | `wave2` | Claude Opus 5.5 (100.0) | Orchestrator-Neon (96.8) | Pending | 100.00 | 15 | 108 |
| `p80-02-bunengsi` | 一个都不能死 | `vault11` | `wave2` | Claude Opus 5.5 (100.0) | Orchestrator-Neon (77.7) | Pending | 100.00 | 15 | 108 |
| `p80-59-shenjingmao` | 围住神经猫 | `vault11` | `wave2` | Gemini-4-Neon (94.0) | Gemini-Helium (100.0) | Pending | 100.00 | 15 | 108 |
| `p80-58-3dboxing` | 3D拳王拳击 | `vault11` | `wave2` | Gemini-4-Carbon (80.0) | Gemini-Helium (80.0) | Pending | 80.00 | 15 | 108 |
| `p80-63-squishybird` | 压扁像素小鸟 | `vault11` | `wave2` | Claude Sonnet 5.5 (74.1) | Gemini-Helium (68.1) | Pending | 74.14 | 15 | 108 |
| `p431-cjmla` | 超级马里奥 H5 | `vault11` | `wave2` | Gemini-4-Carbon (87.7) | Gemini-Helium (80.0) | Pending | 87.74 | 15 | 108 |
| `p431-cutfruit` | 切水果 纯净版 | `vault11` | `wave2` | Claude Opus 5.5 (96.0) | Gemini-4-Hydrogen (100.0) | Pending | 100.00 | 15 | 108 |
| `p80-65-xiangqi` | 中国象棋 AI对战 | `vault11` | `wave2` | Claude Sonnet 5.5 (100.0) | Gemini-4-Hydrogen (100.0) | Pending | 100.00 | 15 | 108 |
| `waky-musket-brawl` | 火枪大乱斗 | `vault11` | `final` | Gemini-4-Neon (74.3) | Orchestrator-Carbon (100.0) | Gemini-4-Carbon (100.0) | 100.00 | 15 | 120 |
| `s431-zwdzjs` | 植物大战僵尸 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (91.3) | Gemini-Helium (91.1) | Pending | 91.25 | 10 | 40 |
| `sy80-45` | 锅打灰太狼 | `expanded23` | `wave2_expanded` | Gemini-4-Neon (49.0) | Gemini-4-Hydrogen (49.0) | Pending | 49.00 | 10 | 40 |
| `sy80-24` | 俄罗斯方块 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (45.0) | Gemini-Helium (45.0) | Pending | 45.00 | 10 | 40 |
| `s431-mishi` | 密室逃亡 | `expanded23` | `wave2_expanded` | Gemini-4-Neon (52.0) | Orchestrator-Carbon (52.0) | Pending | 52.00 | 10 | 40 |
| `s431-qiexigua` | 切西瓜 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (52.0) | Orchestrator-Neon (66.5) | Pending | 66.50 | 10 | 40 |
| `s431-cjrst` | 超级染色体 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (45.0) | Orchestrator-Neon (56.0) | Pending | 56.00 | 10 | 40 |
| `s431-blockgame` | 合体积木 | `expanded23` | `wave2_expanded` | Gemini-4-Neon (52.1) | Gemini-Helium (52.1) | Pending | 52.08 | 10 | 40 |
| `s431-fcys` | 废柴勇士 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (60.0) | Gemini-4-Hydrogen (60.0) | Pending | 60.00 | 10 | 40 |
| `sy80-46` | 3D飞机躲避障 | `expanded23` | `wave2_expanded` | Gemini-4-Neon (52.2) | Orchestrator-Carbon (59.7) | Pending | 59.66 | 10 | 40 |
| `s431-hmk` | 划木块 | `expanded23` | `wave2_expanded` | Gemini-4-Neon (64.0) | Gemini-Helium (64.0) | Pending | 64.00 | 10 | 40 |
| `s431-qxdd` | 七夕点花灯，祝福满人间！ | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (52.0) | Gemini-4-Hydrogen (51.8) | Pending | 52.00 | 10 | 40 |
| `s431-luoke` | 洛克王国 | `expanded23` | `wave2_expanded` | Gemini-4-Neon (50.5) | Gemini-4-Hydrogen (50.5) | Pending | 50.53 | 10 | 40 |
| `sy80-27` | 弹球打砖块 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (74.4) | Gemini-4-Hydrogen (74.4) | Pending | 74.40 | 10 | 40 |
| `sy80-08` | 贪吃蛇 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (45.0) | Gemini-4-Hydrogen (45.0) | Pending | 45.00 | 10 | 40 |
| `sy80-13` | 跑酷小游戏 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (80.0) | Gemini-4-Hydrogen (79.8) | Pending | 80.04 | 10 | 28 |
| `sy80-10` | 2048中文版 | `expanded23` | `wave2_expanded` | Gemini-4-Neon (50.4) | Gemini-4-Hydrogen (72.7) | Pending | 72.74 | 10 | 28 |
| `sy80-25` | 2048方块版 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (59.7) | Orchestrator-Neon (67.3) | Pending | 67.28 | 10 | 28 |
| `s431-2048` | 2048 | `expanded23` | `wave2_expanded` | Gemini-4-Neon (73.8) | Orchestrator-Carbon (73.8) | Pending | 73.78 | 10 | 28 |
| `s431-brainie` | 神算子 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (48.7) | Gemini-Helium (48.7) | Pending | 48.66 | 10 | 28 |
| `s431-fkcsg` | 疯狂猜水果 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (45.1) | Gemini-Helium (45.1) | Pending | 45.08 | 10 | 28 |
| `sy80-20` | 打砖块射击 | `expanded23` | `wave2_expanded` | Gemini-4-Neon (45.9) | Orchestrator-Neon (78.8) | Pending | 78.79 | 10 | 28 |
| `sy80-43` | 大家来找茬 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (68.7) | Gemini-Helium (68.7) | Pending | 68.65 | 10 | 28 |
| `s431-dlxfk` | 强力小方块 | `expanded23` | `wave2_expanded` | Gemini-4-Carbon (57.3) | Gemini-4-Hydrogen (57.3) | Pending | 57.25 | 10 | 28 |

## 5. OOD-20 Blind Arcade Zero-Shot Sub-Board (Isolated from Core-6)

| Rank | Model | Group | OOD Glicko-2 | RD | Games | Wins | Top-3 | Avg Score | C2 Avg | Vault Avg | Avg Latency (ms) |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | Gemini-4-Carbon | Group A | 1527.99 | 47.76 | 20 | 5 | 9 | 55.64 | 61.53 | 49.74 | 33946 |
| 2 | Orchestrator-Carbon | Group B | 1509.64 | 47.76 | 20 | 1 | 5 | 55.19 | 59.87 | 50.5 | 45026 |
| 3 | Orchestrator-Neon | Group B | 1507.83 | 47.76 | 20 | 2 | 6 | 55.27 | 59.78 | 50.75 | 49887 |
| 4 | Gemini-4-Neon | Group A | 1499.71 | 47.76 | 20 | 2 | 8 | 54.74 | 59.75 | 49.72 | 33919 |
| 5 | Gemini-4-Hydrogen | Group B | 1477.37 | 47.76 | 20 | 3 | 11 | 53.88 | 60.79 | 46.96 | 29704 |
| 6 | Gemini-Helium | Group B | 1471.82 | 47.76 | 20 | 3 | 11 | 53.77 | 59.52 | 48.02 | 29503 |
| 7 | Claude Sonnet 5.5 | Group A | 1508.77 | 68.07 | 8 | 3 | 5 | 52.43 | 59.52 | 50.07 | 37932 |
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
| `nas-cross-sy80-40` | 扫雷 | `vault_nas` | `board` | Orchestrator-Neon | 48.00 | 6 | 12 |
| `nas-cross-sy80-50` | 疯狂打企鹅 | `vault_nas` | `physics` | Claude Opus 5.5 | 56.00 | 8 | 16 |
| `nas-s431-100c` | 是男人就下100层 | `vault_nas` | `action` | Claude Sonnet 5.5 | 55.00 | 8 | 13 |
| `nas-s431-1942` | 空战1942 | `vault_nas` | `shooter` | Gemini-Helium | 52.00 | 8 | 16 |
| `nas-s431-blackjack` | 21点 | `vault_nas` | `card` | Gemini-4-Neon | 52.00 | 6 | 12 |
| `nas-s431-demoncastle` | 魔兽城堡 | `vault_nas` | `tower_defense` | Gemini-Helium | 56.00 | 6 | 12 |
| `nas-s431-maxarea` | 全民抢房子 | `vault_nas` | `strategy` | Orchestrator-Neon | 56.00 | 6 | 12 |
| `nas-s431-xjmt` | 星际摩托 | `vault_nas` | `racing` | Gemini-4-Carbon | 59.96 | 8 | 12 |
| `nas-sy80-25` | 2048方块版 | `vault_nas` | `puzzle` | Orchestrator-Carbon | 62.43 | 8 | 14 |
| `nas-sy80-45` | 锅打灰太狼 | `vault_nas` | `arcade` | Claude Sonnet 5.5 | 49.24 | 8 | 15 |

## 5b. Magpie Cross-Ecosystem Champions Standings (`group_m`)

| Rank | Model | Provider | Magpie Glicko-2 | RD | Games | Wins | Avg Score | Valid Action % | Avg Latency (ms) |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | DeepSeek-V4.1-Flash | DeepSeek | 1544.14 | 19.08 | 55 | 49 | 67.86 | 99.7% | 4105 |
| 2 | Qwen4-Max | Alibaba | 1531.31 | 18.88 | 55 | 40 | 68.44 | 100.0% | 4793 |
| 3 | GLM-5.4 | Zhipu | 1509.13 | 19.09 | 55 | 79 | 65.58 | 99.7% | 1440 |
| 4 | Qwen3.8-Flash | Alibaba | 1493.94 | 19.25 | 55 | 32 | 66.14 | 100.0% | 5013 |
| 5 | Qwen3.8-Max | Alibaba | 1518.20 | 34.18 | 32 | 12 | 68.07 | 100.0% | 13768 |
| 6 | GLM-5.3 | Zhipu | 1525.55 | 44.84 | 32 | 6 | 72.83 | 100.0% | 2447 |
| 7 | DeepSeek-V4-Pro | DeepSeek | 1444.89 | 44.84 | 32 | 9 | 62.77 | 100.0% | 1494 |

## 6. Integrity & Privacy Audit

- **Live Authenticity**: 100% of records carry `verified_live: true` from real live trace files (zero mocked or fabricated records).
- **Zero Contamination**: `cross_obs_tier = 0`, `cross_rule_semver = 0`, `byok_in_official = 0`, `byok_in_iq_radar = 0`, `ood5_in_core6 = 0`, `ocr_games_in_core6 = 0`.
- **Privacy & Canonical Naming**: `privacy_clean = true`, `forbidden_nicknames_found = 0`, `quarantined_games_present = 0`.
- **Emitted Artifacts**: `benchmark/tier_s_live_records.json`, `benchmark/tier_s_live_records_data.js`, `benchmark/v3_leaderboard.json`, `benchmark/v3_leaderboard_data.js`, `upgrade-v3/s7-agy-full-sweep/reports/sweep_summary.json`, `upgrade-v3/s7-agy-full-sweep/reports/SWEEP_REPORT.md`.
