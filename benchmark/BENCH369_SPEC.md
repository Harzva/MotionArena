# MotionArena Bench-369 Specification (`v1.0.0`)

> **Suite Schema:** `motionarena.bench369_suite.v1`  
> **Progress Schema:** `motionarena.bench369_progress.v1`  
> **JSON Schema:** [`bench369_suite.v1.schema.json`](./bench369_suite.v1.schema.json)  
> **Scope:** `369` unique playable games (`55` Tier-S + `314` Tier-B) × `6` canonical dimensions × `4` scoring waves × `8` official models.

---

## 1. Ground-Truth 369 Reconciliation

All logical source references below use workspace aliases (`<repo>`, `<vault>`, `<audit>`) to avoid leaking local filesystem paths.

| Bucket ID | Target Count | Verified Count | Tier | Authoritative Source |
| :--- | :---: | :---: | :---: | :--- |
| `own_tier_s` | `21` | `21` | `tier_s` | `<repo>/upgrade-v3/s6-debloat-portal/tiered_catalog.v3.json` (`tier_s` where `source !== "vault_nas"`: `6` `pve_bespoke` + `9` `botstudio` + `6` `native_parent`) |
| `vault_tier_s` | `34` | `34` | `tier_s` | `<vault>/catalog/vault_catalog.json` (`tier === "tier_s"`, `status === "READY"`: `11` live on site + `23` unsynced) |
| `vault_tier_b` | `110` | `110` | `tier_b` | `<vault>/catalog/vault_catalog.json` (`tier === "tier_b"`, `status === "READY"`) |
| `h5_c2` | `59` | `59` | `tier_b` | `<repo>/h5-games/INDEX.json` (`h5-01..h5-60`, strictly excluding `h5-17`) |
| `overflow_84` | `84` | `84` | `tier_b` | `<vault>/catalog/quarantine_catalog.json` (`category === "curated_overflow_reserve"`), enriched via `<audit>/master_catalog.json` joined on `canonical_id` (`431套`: `71`, `80套`: `11`, `95套`: `2`) |
| `rescued_61` | `61` | `61` | `tier_b` | `<repo>/upgrade-v3/s1-contracts-h5/probe1_96cdn_shim.json` (`rescued_games[]`, all `431套`, `wx_shim_loaded: true`, `58` canvas / `3` DOM-only), enriched via `<audit>/master_catalog.json` joined on `canonical_id === id` |
| **Total** | **`369`** | **`369`** | **`55` S / `314` B** | **`0` duplicate `game_id`s, `0` exact duplicate `title_zh` strings, `0` OCR entries in Tier-S, `h5-17` quarantined in Tier-D** |

### 1.1 Empirical Discrepancies & Source Quirks (Documented Honestly)

1. **`vault_tier_b` (`110`) vs. legacy `tiered_catalog.v3.json` pending `nas-*` placeholders (`53`)**:  
   The expansion contract summary informally wrote "`53` on site + `57` unsynced". Actual cross-joining of the `53` `source === "vault_nas"` rows in `tiered_catalog.v3.json` (`tier_b`, all `entry_url: "/vault-pending/..."` with `nas_canonical_id`) against `<vault>/catalog/vault_catalog.json` reveals:
   - **`6` promoted to Vault `READY` Tier-S** (not Tier-B!): `nas-sy80-25` (`sy80-25`), `nas-sy80-24` (`sy80-24`), `nas-sy80-45` (`sy80-45`), `nas-s431-mishi` (`s431-mishi`), `nas-s431-fcys` (`s431-fcys`), `nas-s431-cjrst` (`s431-cjrst`).
   - **`31` matched to Vault `READY` Tier-B** (making `vault_tier_b` = `31` previously linked + `79` previously unlinked = **`110`**).
   - **`16` absent from `vault_catalog.json`** — all `16` remain in `quarantine_catalog.json` under `category: "nas_gate_failed"` (`s431-chengyu`, `s431-fangyuzjz`, `s431-shenjingmao2`, `s431-3dfkyx`, `s431-bmbmt`, `sy80-75`, `s431-ssrz`, `s431-xdtz`, `sy80-18`, `sy80-22`, `cross-sy80-64`, `s431-symh`, `s431-mahjonglink`, `sy80-69`, `s431-blfc`, `s431-zzs`).
   - **Rule:** Generators MUST treat `vault_catalog.json` (`34` `tier_s` + `110` `tier_b`) as the sole source of truth for Vault `READY` games and MUST NOT also ingest `tiered_catalog.v3.json` `nas-*` rows. Where applicable, populate `legacy_site_id` (e.g., `"nas-sy80-25"`) for traceability.
2. **Tier-S OCR Check**:  
   All `55` Tier-S entries have `ocr_required: false`. The `6` `pve_bespoke` records contain the substring `"零 OCR 确定性结算"` in `gate_note_zh`, which affirms zero OCR rather than flagging OCR usage. Naive case-insensitive `/ocr/` checks must negate `"零 OCR"` / `"非 OCR"`.
3. **Quarantine & `probe1` Schema Differences**:
   - `quarantine_catalog.json` `curated_overflow_reserve` (`84`) lacks `genre`, `engines`, and `primary_entry_path`; join `master_catalog.json` by `canonical_id` (`84/84` match). Never copy `primary_archive_path` or `nas_base_path` (host volume paths).
   - `probe1_96cdn_shim.json` `rescued_games[]` (`61`) maps `1:1` to `quarantine_catalog.json` `category === "external_cdn_rescued_candidate"` (`61`), uses `id`, `title`, `engine_detected`, `primary_entry_path`, and joins `master_catalog.json` by `canonical_id === id` (`61/61` match).
   - `h5-games/INDEX.json` (`59` excl. `h5-17`) uses `id`, `zh_title`, `en_title`, `genre`, `genre_zh`, `entry`, `thumb`.
   - `vault_catalog.json` has `133/144` entries where `title_en` is missing or equals `game_id`.
4. **Quarantined Game**:  
   `h5-17` ("吃水果的蛇" / `FruitSnake`) is the sole Closure-Compiler-minified `c2runtime.js` in the 60-game C2 set and remains strictly quarantined in `tier_d` (`quarantined_excluded`).
5. **Distinct Near-Duplicate Game Families** (`0` ID collisions, `0` identical `title_zh` strings):  
   Several distinct engine implementations share classic IP families — e.g. `p80-04-pvz` vs. `s431-zwdzjs`, `sy80-10` vs. `sy80-25` vs. `s431-2048`, `p431-cutfruit` vs. `s431-qiexigua`, `p80-52-tank` vs. `h5-03` vs. `botstudio-tank-code-as-policy`, and `h5-15` vs. `h5-39` (both carry `en_title: "NinjaRun"` with distinct IDs and `zh_title`s). All are preserved as independent playable entries.

---

## 2. Six Canonical Dimensions & Deterministic Mapping (`P0`–`P7`)

| Canonical Dimension ID | Chinese Name | English Name | Weight | Legacy `benchmark_suite.v1` Crosswalk |
| :--- | :--- | :--- | :---: | :--- |
| `arithmetic_planning` | 算血规划与符号搜索 | Arithmetic & Symbolic Planning | `0.1667` | `arithmetic_planning` |
| `realtime_spatial_micro` | 实时空间与微操控制 | Real-Time Spatial & Micro Control | `0.1667` | `realtime_spatial_rts` |
| `spatial_network_planning` | 网络路由与空间布局 | Spatial Routing & Network Layout | `0.1667` | *(split from `arithmetic_planning` / `realtime_spatial_rts`)* |
| `imperfect_info_prob` | 不完全信息与概率博弈 | Imperfect Information & Probability | `0.1667` | `imperfect_info_prob` |
| `social_tom_persuasion` | 社会心智与说服对抗 | Social Theory-of-Mind & Persuasion | `0.1666` | `social_tom`, `game_theory_cooperation` |
| `ood_zero_shot_generalization` | 零样本泛化与盲测适应 | OOD Zero-Shot Generalization | `0.1666` | `ood_generalization` |

Weights sum to `1.0000`.

### 2.1 Precedence-Ordered Deterministic Classifier

Every game receives exactly one `dimension` and one `dimension_rule` by applying `P0` → `P7` strictly in order (first match wins):

- **`P0_pinned` (Wave 1 `Core-32` exact assignments)**:
  - `arithmetic_planning`: `pve_magic_tower`, `botstudio-tycoon`, `p80-65-xiangqi`
  - `spatial_network_planning`: `pve_gomoku`, `botstudio-rails`, `botstudio-caravan`, `p80-04-pvz`, `p80-59-shenjingmao`
  - `social_tom_persuasion`: `pve_gametheory`, `pve_blizzard`, `pve_debate`, `pve_xmas_gift`, `botstudio-lantern-watch`
  - `imperfect_info_prob`: `botstudio-mahjong`, `botstudio-sealed-bid`, `botstudio-doudizhu`
  - `ood_zero_shot_generalization`: `waky-musket-brawl` (aligned with `benchmark_suite.v1.json`)
  - `realtime_spatial_micro`: `botstudio-zuma`, `botstudio-tank-code-as-policy`, `native-tentacle-wars`, `native-red-alert-rts`, `native-warcraft-rts`, `native-outdoor-br`, `native-vampire-survivor`, `native-urban-purge`, `wakr-ra2-gonghui`, `p80-52-tank`, `p80-02-bunengsi`, `p80-58-3dboxing`, `p80-63-squishybird`, `p431-cjmla`, `p431-cutfruit`
- Let `titleText = (title_zh + " " + title_en).toLowerCase()` and `fullText = (titleText + " " + genre + " " + category).toLowerCase()`.
- **`P1_social_tom`**: `titleText` matches `/辩论|奇葩说|狼人|囚徒|篝火|灯塔|白象|偷礼|说服|社交|看图猜词|猜成语|成语|猜水果|问答|答题|表白|情商|心理|脑筋急转弯/` → `social_tom_persuasion`.
  *(Visual object-hunting games and slap-arcade games are intentionally excluded to avoid false ToM inflation.)*
- **`P2_imperfect_info`**: `fullText` matches `/card|卡牌|麻将|mahjong|扑克|纸牌|蜘蛛纸牌|21点|blackjack|斗地主|猜大小|骰子|dice|扫雷|minesweep|记忆|memory|翻牌|盲盒|拍卖|概率|poker|holdem|赌|抽奖|幸运/` → `imperfect_info_prob`.
- **Fast-action cut carve-out**: if `titleText` matches `/切水果|cutfruit|切西瓜|激射/` → `realtime_spatial_micro` (`P6_realtime_micro`).
- **`P3_spatial_network`**: `(titleText` matches `/塔防|植物大战僵尸|魔兽城堡|防御|阻击|围住|象棋|五子棋|围棋|军棋|跳棋|黑白棋|推箱子|sokoban|水管|plumber|一笔画|连线|迷宫|密室|逃生|密室逃亡|点灯|电灯泡|线路|铁道|路径|规划|连连看|连萌|抢房子|maxarea|拼图|方块回家/` OR `genre` matches `/策略塔防|棋类博弈/)` AND `titleText` does NOT match `/2048|数独|sudoku|数不独|得到36|get36/` → `spatial_network_planning`.
- **`P4_arithmetic_planning`**: `fullText` matches `/2048|数独|sudoku|数不独|神算子|brainie|算术|数学|math|数字|得到36|get36|俄罗斯|tetris|合体积木|blockgame|方块|染色|chromosome|match3|三消|消消|消灭星星|宝石|糖果|candy|jewel|水果消除|泡泡龙|bubble|填字|crossword|消除连连看/` → `arithmetic_planning`.
- **`P5_ood_novelty`**: `fullText` matches `/novelty|rhythm|节奏|音游|色域|有多色|有多花|找茬|找你妹|区别|彩|打扮|dressup|画个圆|重力|陀螺|解压|恶搞|创意|休闲|奇怪|搞怪|变态|神经|别踩白块|见缝插针|见缝插口红|小苹果|圣诞|七夕|万圣|复活节|萌|猫|狗|喵|猪|牛|兔|鱼|钓|捕鱼|牧|农|养|模拟|升级|进化|拆|撕|摇|按|点|测|捏/` AND `fullText` does NOT match `/shooter|射击|枪|炮|战|飞机|坦克|跑酷|racing|赛车|摩托|拳击|格斗|fighting|动作|action|躲避|飞行|忍者|马里奥|影子传说|超级/` → `ood_zero_shot_generalization`.
- **`P6_realtime_micro`**: `fullText` matches `/action|shooter|arcade|physics|racing|sports|fighting|rpg|rts|即时|射击|动作|街机|格斗|竞速|赛车|体育|弹射|物理|跑酷|闯关|冒险|飞机|坦克|枪|炮|球|足球|篮球|高尔夫|台球|乒乓|保龄|射箭|忍者|僵尸|zombie|mario|马里奥/` → `realtime_spatial_micro`.
- **`P7_fallback_ood`**: all remaining unclassified entries → `ood_zero_shot_generalization`.

---

## 3. Four-Wave Execution Plan & Stratified Selection

| Wave | ID | Milestone | Games | Cumulative | Tiers | Default Batch Size | Batches |
| :---: | :--- | :--- | :---: | :---: | :--- | :---: | :---: |
| `1` | `wave_1_core32` | `Core-32` | `32` | `32` | `32` S / `0` B | `32` | `1` (`w1-b01`) |
| `2` | `wave_2_vault_tiers23` | `TierS-55` | `23` | `55` | `23` S / `0` B | `23` | `1` (`w2-b01`) |
| `3` | `wave_3_bench100_ood45` | `Bench-100` | `45` | `100` | `0` S / `45` B | `45` | `1` (`w3-b01`) |
| `4` | `wave_4_full369` | `Full-369` | `269` | `369` | `0` S / `269` B | `25` | `11` (`w4-b01..w4-b10` × `25` + `w4-b11` × `19`) |

### 3.1 Wave 3 (`Bench-100 OOD-45`) Deterministic Stratified Rule

1. Target dimension quotas across the `314` Tier-B candidates:
   - `arithmetic_planning`: `8`
   - `realtime_spatial_micro`: `10`
   - `spatial_network_planning`: `8`
   - `imperfect_info_prob`: `6`
   - `social_tom_persuasion`: `3`
   - `ood_zero_shot_generalization`: `10`
   *(Sum = `45`.)*
2. Within each dimension, round-robin across the 4 Tier-B source buckets in canonical order `["vault_tier_b", "h5_c2", "overflow_84", "rescued_61"]`, taking candidates sorted by `game_id` ascending (`localeCompare` code-point deterministic order).
3. If any dimension has fewer Tier-B candidates than its quota (e.g., `social_tom_persuasion` has `2` genuine Tier-B semantic-guessing games: `sy80-26`, `sy80-71`), reallocate shortfall slots one-at-a-time in fixed priority order `["ood_zero_shot_generalization", "imperfect_info_prob", "spatial_network_planning", "arithmetic_planning", "realtime_spatial_micro", "social_tom_persuasion"]` using the same round-robin bucket picker until exactly `45` unique Tier-B games are selected.
4. Remaining `269` Tier-B games form Wave 4, sorted by `(source_bucket order, game_id asc)` or canonical game order and chunked into `25`-game resumable micro-batches (`w4-b01..w4-b10` of `25`, `w4-b11` of `19`). Runners may override `--batch-size` (e.g., `20` → `14` micro-batches: `13×20 + 1×9`).

---

## 4. Official Model Roster & Governance

Only the **8 official model identifiers** below are permitted anywhere in Bench-369 suites, runner CLI args, traces, and progress rollups:

| Group | Count | Exact Official Model Names |
| :--- | :---: | :--- |
| `groupA` (Frontier Flagship Quartet) | `4` | `Gemini-4-Neon`, `Gemini-4-Carbon`, `Claude Opus 5.5`, `Claude Sonnet 5.5` |
| `groupB` (Fast / Orchestrator Cohort) | `4` | `Gemini-4-Hydrogen`, `Gemini-Helium`, `Orchestrator-Neon`, `Orchestrator-Carbon` |
| `all8` (Full Bench-369 Roster) | `8` | Union of `groupA` + `groupB` in the exact order above |

- **Enforcement:** Strict allowlist (`official_models` enum) rejects any unknown name or legacy shorthand alias with non-zero exit code.
- **Forbidden Legacy Nickname Digests (SHA-256 of trimmed lowercase UTF-8):**  
  Shipped JSON/schema/doc artifacts store digests rather than literal disallowed strings:
  - Legacy DeepSeek-Fast shorthand: `d860ceced13f678a5b19e7db9cd4b453a9543983bac2389adc100ce199ab66fa`
  - Legacy Qwen-Max shorthand: `4efaf660721ca8bd189adf9ac13ba4346ee9016a8fca3002d5dc879f96e9fdb9`
  - Legacy Qwen-35B shorthand: `40af89161a1217c239f9f56ce0a9efe78de4f1f6acd36a8aa7e1f7b1ad8b9fda`

### 4.1 Default Evaluation Seeds & Scale Formula

- Default seeds: `[42, 1337, 2026]` (`3` seeds per `(game_id, model)` pair).
- Expected run counts for `all8` × `3` seeds:
  - `Core-32`: `32 × 8 × 3 = 768` runs
  - `TierS-55` cumulative: `55 × 8 × 3 = 1,320` runs
  - `Bench-100` cumulative: `100 × 8 × 3 = 2,400` runs
  - `Full-369` cumulative: `369 × 8 × 3 = 8,856` runs

---

## 5. Privacy, Hygiene & Execution Safety Rules

1. **Zero Local Path & Account Leakage:** Shipped suite JSON, schema JSON, runner plans, trace JSONL, and progress JSON MUST pass recursive privacy scrubbing: no absolute host home or volume path prefixes, no personal account names (emit opaque `slot-1`, `slot-2`, ... IDs instead), no email addresses, no API key / Bearer token patterns, and no literal forbidden nicknames.
2. **Determinism:** `build_bench369_suite.mjs` MUST omit wall-clock timestamps by default (only emit `generated_at` when `--include-timestamp` is passed) and compute `deterministic_digest` as SHA-256 over the canonical sorted payload so repeated runs produce byte-identical JSON.
3. **Atomic Concurrency & Quota Floor:** Batch runners MUST acquire per-slot locks atomically (`openSync(lockPath, 'wx')`), reap stale dead-PID locks, gate execution strictly at or above `--quota-floor` (default `25%`), and halt with `paused_quota_floor` when no account meets the floor.
4. **Honesty & Idempotent Resume:** Only terminal `ok` / `completed` (or legacy `success` / `passed` in progress rollups) `(game_id, model, seed)` records count as completed; failed/timeout/unparseable entries remain retryable and are counted explicitly in diagnostics. Zero fake scores or synthetic passes in live runs.
5. **Read-Only NAS & Concurrent Workspace Isolation:** Never write to the NAS archive, existing 144 Vault game directories, shared portal entrypoints, or live sweep directories during Bench-369 spec generation, dry-run planning, or progress reporting.

---

## 6. Per-Game Manifest Contract Summary

Each element in `games[]` satisfies `bench369_suite.v1.schema.json#/$defs/gameEntry`:

- **Identity:** `game_id` (unique, `!= "h5-17"`), `canonical_id`, `title_zh`, `title_en`, `legacy_site_id`, `legacy_bench_v1_id`
- **Classification:** `tier` (`tier_s|tier_b`), `source_bucket`, `source`, `source_pack`, `genre`, `dimension`, `dimension_rule` (`P0_pinned..P7_fallback_ood`)
- **Scheduling:** `wave` (`1..4`), `wave_batch` (`1` for Waves 1–3; `1..11` for Wave 4), `decision_quantum_ticks`, `max_decision_steps`
- **Runtime & Provenance:** `on_site_status`, `adapter_type`, `score_mode`, `pve_mode`, `rule_semver`, `entry_url` (relative public URL), `thumb_rel` (relative public path or `null`), `needs_wx_shim`, `ocr_required` (const `false` for Tier-S), `manifest_origin` (`ground_truth|slice_manifest`)
