# ⚔️ MotionArena（动感百战擂台）— 206 款 AI 动态博弈、60 款 H5 智能体协议适配与真实实测日志基准

- **人类可视化实战与竖屏录屏网页**：直接打开 `index.html`（开启 GitHub Pages 后即为 `https://harzva.github.io/MotionArena`）
- **AI Agent 零摩擦接入入口**：[`llms.txt`](./llms.txt) · [`AGENTS.md`](./AGENTS.md) · [`PROTOCOL.md`](./PROTOCOL.md)
- **WeMedia 10期短视频排期与精准算法话题手册**：[`wemedia/WEMEDIA_10期爆款矩阵与精准算法标签手册.md`](./wemedia/WEMEDIA_10期爆款矩阵与精准算法标签手册.md)
- **已合并 60 款 Construct 2 H5 小游戏（通用智能体标准协议适配）**：[`h5-games/INDEX.json`](./h5-games/INDEX.json)（编号 `h5-01`–`h5-60`，已全部注册至 `index.html` `#147–#206`），通过 [`h5-games/motionarena-c2-agent-bridge.js`](./h5-games/motionarena-c2-agent-bridge.js) 零侵入挂接 Construct 2 运行时，向外统一暴露 `motionarena.obs.v8` 结构化观测（`layout_name`、`global_vars`、`detected_score`、`hud_texts`、`clickable_buttons`、`entities` 及可选多模态视觉帧）与标准动作工具（`click_norm`、`click_object`、`drag_norm`、`press_key`、`restart_game`、`wait_ticks`），可运行 `node eval_h5_agent.mjs` 一键无头验证。
- **2026-12 经典魔塔 1–10F 四大模型真实对局日志**：[`traces/2026-12_magic_tower_4models_real_live.jsonl`](./traces/2026-12_magic_tower_4models_real_live.jsonl)（`Qwen 4 Max` 唯一通关 8802 分 vs `DeepSeek V4.1 Flash` 4083 分 vs `Qwen 4 35B-A3B` 4049 分 vs `GLM-5.4` 1359 分，410 次真实 API 调用零外挂）。
- **已合并 BotStudio 原生游戏引擎（9 款）**：[`botstudio-games/INDEX.json`](./botstudio-games/INDEX.json)（驿路通商 `caravan`、铁道计划 `rails`、大富翁 `tycoon`、灯塔守夜 `lantern-watch`、四人麻将 `mahjong`、暗标拍卖会 `sealed-bid`、复式斗地主 `doudizhu`、祖玛 `zuma`、弹射坦克 `tank-code-as-policy`，且已同步接入 `index.html` `#139–#146`）
- **已合并 BotStudio 真实实验日志档案库**：[`traces/botstudio/INDEX.json`](./traces/botstudio/INDEX.json)
  - **Ep.01 复式斗地主**：8 大模型 21 局 **520 次真实 API 调用**（590,009 Tokens，含镜像牌 #29 `Qwen 4 35B-A3B` 幻觉拆 `KKKK` 炸弹 `-88.3%` 实录）
  - **Ep.01 10 模型源码坦克赛**：10 份大模型原生 `bot.js` + FFA / Bo5 / 1v10 / KOTH 确定性回放审计
  - **150 局同模型 5-Harness 坦克控制变量实验**：`Qwen 4 35B-A3B`、`DeepSeek Flash`、`Gemini 4 Neon` 各 10 FFA + 40 1v1 全量日志与 Elo 报告
  - **Native v3 协议实战**：60 动作完赛斗地主（41 次原生工具回执）+ 3 席坦克实录与 v1/v2 故障复盘

## 核心铁律：严格控制变量（拒绝黑箱偏袒）
1. **对比不同模型（Cross-Model）**：强制锁死 **同一套推理框架（Harness）+ 同一套游戏允许工具白名单（Allowed Tools）+ 同一随机种子**，严禁靠给某模型偷偷开放特权工具赢比赛。
2. **对比不同框架（Cross-Harness）**：4 个席位强制锁死 **同一个底层模型基座** 与同一工具白名单，纯粹量化 `Direct`、`ReAct`、`Plan-and-Execute`、`Reflexion` 的架构含金量。

## 欢迎共建上传日志 & 100% 免费开放短视频二创
- 本仓库 `/traces/` 与 `/traces/botstudio/` 保存所有对局的完整原始 `.jsonl` 推理日志，欢迎任何人跑完本地小模型或 OpenRouter `:free` 免费模型后提交 PR 冲榜！
- **零版权顾虑二创授权**：仓库内所有推理神操作日志、狼人杀反水台词与擂台画面均以 `MIT / CC-BY-4.0` 免费开放，任何人可随意用于制作抖音、微信视频号、小红书、B站、YouTube 短视频！
