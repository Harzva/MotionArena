# PROTOCOL.md — MotionArena 公平控制变量与每款游戏工具白名单宪章

## 一、单一变量控制铁律
- **Track A · 跨模型对比 (`SAME_HARNESS_CROSS_MODEL`)**：4 个席位必须使用同一套 Harness 提示词模板、同一套 `allowed_tools` 函数白名单、`temperature=0.3`、`max_tokens=256` 与相同地图随机种子。
- **Track B · 跨框架对比 (`SAME_MODEL_CROSS_HARNESS`)**：4 个席位必须绑定同一个 `model_id` 与同一套 `allowed_tools`，仅切换 `Direct / ReAct / Plan-Exec / Reflexion`。

## 二、核心模式允许调用工具白名单 (`allowed_tools`)
- **四模型户外荒野吃鸡 (`outdoor_br`)**: `scan_terrain()`, `loot_supply()`, `pop_smoke()`, `use_medkit()`, `snipe_target(id)`, `board_heli()`
- **360° 肉鸽幸存者割草 (`vampire_survivor`)**: `kite_vector(dx,dy)`, `magnet_xp_gem()`, `draft_roguelike_perk()`, `cast_chain_lightning()`
- **装甲纵队清剿两万尸潮 (`urban_purge`)**: `radar_cluster()`, `fire_kinetic_mg()`, `launch_aoe_rocket(x,y)`, `shift_defense_lane()`, `overdrive_ult()`
- **暗月狼人杀 (`moonlit_werewolf`)**: `night_skill(seat)`, `private_monologue()`, `public_debate_speech()`, `cast_exile_vote(seat)`
- **WSOP 四街皇家德州 (`wsop_holdem`)**: `eval_hand_equity()`, `check_or_call()`, `raise_pot(chips)`, `all_in_bluff()`, `fold_hand()`
