/* MotionArena M3 · Zero-Glue Replay2Video Studio (v3.0.0)
 * Classic IIFE · Zero Build Step · Zero External CDN · file:// Safe
 * Registers: window.MotionArenaV3.replay2video = {
 *   mount, renderArenaPowerCardSvg, computeSixAxes, detectTopHighlights,
 *   createQueueController, buildDeepLink, lintCopy, version: "3.0.0"
 * }
 * Aesthetic: Codex Gray light default (#FFFFFF / #F9F9F9) + Carbon dark (#111315 / #181B1F)
 * Strict color invariant: ZERO dark/military/olive green, ZERO dark-blue AI Demo bg.
 */
(function (global) {
  "use strict";

  var VERSION = "3.0.0";
  var STYLE_ID = "ma-v3-r2v-studio-style";
  var PRIVATE_PATH_PATTERNS = [
    new RegExp("/" + "Users/"),
    new RegExp("/" + "Volumes/")
  ];

  var POWER_AXIS_DEFS = [
    { key: "elo_skill", label_zh: "综合 Elo", label_en: "Composite Elo", weight: 0.24 },
    { key: "win_efficiency", label_zh: "单胜性价比", label_en: "Win Efficiency", weight: 0.18 },
    { key: "peak_latency", label_zh: "极限反应延迟", label_en: "Peak Latency", weight: 0.14 },
    { key: "comeback_rate", label_zh: "逆风翻盘率", label_en: "Comeback Rate", weight: 0.14 },
    { key: "giant_slayer", label_zh: "屠龙指数", label_en: "Giant Slayer", weight: 0.16 },
    { key: "rule_compliance", label_zh: "规则合规", label_en: "Rule Compliance", weight: 0.14 }
  ];

  var ALLOWED_VOICES = [
    { id: "02-vivi", label: "02-vivi · 女声·自然清澈", role: "推荐默认" },
    { id: "01-xiaohe", label: "01-xiaohe · 女声·沉稳解说", role: "推荐解说" },
    { id: "04-xiaotian", label: "04-xiaotian · 男声·明快节奏", role: "可选男声" }
  ];

  // Legacy alias & dev-note matchers written via Unicode escapes so source stays clean.
  var BANNED_ALIAS_RULES = [
    { re: /DS\u5feb\u7248/gi, label: "legacy-alias-ds-flash-zh", replace: "DeepSeek-V4.1-Flash" },
    { re: /DS\u5feb\u677f/gi, label: "legacy-alias-ds-board-zh", replace: "DeepSeek-V4.1-Flash" },
    { re: /DS\u6162\u7248/gi, label: "legacy-alias-ds-pro-zh", replace: "DeepSeek-V4-Pro" },
    { re: /\bds-flash\b/gi, label: "legacy-alias-ds-flash", replace: "DeepSeek-V4.1-Flash" },
    { re: /\bds-pro\b/gi, label: "legacy-alias-ds-pro", replace: "DeepSeek-V4-Pro" },
    { re: /\u5343\u95ee\s*Max/gi, label: "legacy-alias-qwen-max-zh", replace: "Qwen4-Max" },
    { re: /\u5343\u95ee\s*35B/gi, label: "legacy-alias-qwen-35b-zh", replace: "Qwen4-35B" },
    { re: /\u5343\u95ee\s*3\.7/gi, label: "legacy-alias-qwen-37-zh", replace: "Qwen3.7-Plus" },
    { re: /\u5343\u95ee\s*3\.8/gi, label: "legacy-alias-qwen-38-zh", replace: "Qwen3.8-Max" },
    { re: /\u667a\u8c31\s*5\.4/gi, label: "legacy-alias-glm-zh", replace: "GLM-5.4" }
  ];

  var BANNED_DEV_NOTE_RULES = [
    { re: /Google\s*Flow\s*\u751f\u6210/gi, label: "dev-note-google-flow" },
    { re: /\u9ad8\u97f3\u8d28\u771f\u4eba\u914d\u97f3/gi, label: "dev-note-tts-brag" },
    { re: /Gemini\s*TTS/gi, label: "dev-note-gemini-tts" },
    { re: /\b1080p\b/gi, label: "dev-note-1080p" },
    { re: /\bNEW\s+RELEASE\b/gi, label: "dev-note-new-release" },
    { re: /\u591a\u667a\u80fd\u4f53\u534f\u540c\u8c03\u5ea6/gi, label: "dev-note-internal-jargon" },
    { re: /45\+\s*\u4f19\u4f34\u89d2\u8272/gi, label: "dev-note-partner-count" },
    { re: /45\+\s*\u89d2\u8272/gi, label: "dev-note-role-count" },
    { re: /\u5f00\u6e90\u76ae\u80a4\u751f\u6001/gi, label: "dev-note-skin-eco" }
  ];

  var BANNED_VOICE_RULES = [
    { re: /03-yunzhou/i, label: "banned-voice-03-yunzhou" },
    { re: /zh_male_yunzhou_jupiter_bigtts/i, label: "banned-voice-yunzhou-id" },
    { re: /gemini-3\.8-flash-tts/i, label: "banned-engine-gemini-tts" },
    { re: /\bKore\b/, label: "banned-voice-kore" },
    { re: /\/usr\/bin\/say/i, label: "banned-engine-macos-say" }
  ];

  // Real 6-axis cards extracted from benchmark/leaderboard.json (de-whaled, zero total-spend axes).
  var DEFAULT_POWER_CARDS = [
    {
      model_id: "GPT-6.3", provider: "OpenAI", elo: 2049.7, conservative_rating: 21.958,
      win_rate: 0.8261, matches_played: 23, wins: 19, violation_rate: 0.0112, avg_latency_ms: 19911.3,
      power_score: 71.2, archetype_zh: "稳健王牌",
      axes: {
        elo_skill: { score: 100, has_data: true, raw_display: "2049.7 Elo · CR 21.96" },
        win_efficiency: { score: 50, has_data: true, raw_display: "0.69 效 · $0.0229/局" },
        peak_latency: { score: 36.4, has_data: true, raw_display: "19.91 s/步" },
        comeback_rate: { score: null, has_data: false, raw_display: "暂无逆风场次" },
        giant_slayer: { score: null, has_data: false, raw_display: "暂无更高 Elo 对手" },
        rule_compliance: { score: 84, has_data: true, raw_display: "98.9% 合规 · 10 对手" }
      }
    },
    {
      model_id: "Claude Opus 5.5", provider: "Anthropic", elo: 1560.3, conservative_rating: 8.898,
      win_rate: 0.6296, matches_played: 28, wins: 17, violation_rate: 0.048, avg_latency_ms: 23150.5,
      power_score: 67.2, archetype_zh: "稳健王牌",
      axes: {
        elo_skill: { score: 84, has_data: true, raw_display: "1560.3 Elo · CR 8.90" },
        win_efficiency: { score: 27.8, has_data: true, raw_display: "0.32 效 · $0.0613/局" },
        peak_latency: { score: 27.3, has_data: true, raw_display: "23.15 s/步" },
        comeback_rate: { score: 75, has_data: true, raw_display: "15/22 (68.2%)" },
        giant_slayer: { score: 85.7, has_data: true, raw_display: "7 次爆冷 · 场均 +75.2 Elo" },
        rule_compliance: { score: 100, has_data: true, raw_display: "95.2% 合规 · 16 对手" }
      }
    },
    {
      model_id: "Gemini-4-Neon", provider: "Google", elo: 1541.1, conservative_rating: 4.041,
      win_rate: 0.7143, matches_played: 15, wins: 10, violation_rate: 0.0233, avg_latency_ms: 22373.6,
      power_score: 64.3, archetype_zh: "高能效刺客",
      axes: {
        elo_skill: { score: 60, has_data: true, raw_display: "1541.1 Elo · CR 4.04" },
        win_efficiency: { score: 83.3, has_data: true, raw_display: "4.65 效 · $0.0017/局" },
        peak_latency: { score: 31.8, has_data: true, raw_display: "22.37 s/步" },
        comeback_rate: { score: 85, has_data: true, raw_display: "11/15 (73.3%)" },
        giant_slayer: { score: 66.7, has_data: true, raw_display: "4 次爆冷 · 场均 +7.4 Elo" },
        rule_compliance: { score: 56, has_data: true, raw_display: "97.7% 合规 · 7 对手" }
      }
    },
    {
      model_id: "Qwen4-Max", provider: "Alibaba", elo: 1566.4, conservative_rating: 12.617,
      win_rate: 0.5, matches_played: 47, wins: 22, violation_rate: 0.0368, avg_latency_ms: 7720.8,
      power_score: 64.1, archetype_zh: "稳健王牌",
      axes: {
        elo_skill: { score: 92, has_data: true, raw_display: "1566.4 Elo · CR 12.62" },
        win_efficiency: { score: 22.2, has_data: true, raw_display: "0.24 效 · $0.0677/局" },
        peak_latency: { score: 68.2, has_data: true, raw_display: "7.72 s/步" },
        comeback_rate: { score: 20, has_data: true, raw_display: "0/1 (0.0%)" },
        giant_slayer: { score: 90.5, has_data: true, raw_display: "3 次爆冷 · 场均 +82.5 Elo" },
        rule_compliance: { score: 80, has_data: true, raw_display: "96.3% 合规 · 12 对手" }
      }
    },
    {
      model_id: "Gemini-4-Carbon", provider: "Google", elo: 1620.4, conservative_rating: 5.353,
      win_rate: 0.7857, matches_played: 15, wins: 11, violation_rate: 0.0217, avg_latency_ms: 19638.6,
      power_score: 62.1, archetype_zh: "六边形领跑",
      axes: {
        elo_skill: { score: 80, has_data: true, raw_display: "1620.4 Elo · CR 5.35" },
        win_efficiency: { score: 77.8, has_data: true, raw_display: "4.16 效 · $0.0021/局" },
        peak_latency: { score: 40.9, has_data: true, raw_display: "19.64 s/步" },
        comeback_rate: { score: null, has_data: false, raw_display: "暂无逆风场次" },
        giant_slayer: { score: 38.1, has_data: true, raw_display: "1 次爆冷 · 场均 +3.2 Elo" },
        rule_compliance: { score: 60, has_data: true, raw_display: "97.8% 合规 · 7 对手" }
      }
    },
    {
      model_id: "GLM-5.4", provider: "Zhipu", elo: 1523.9, conservative_rating: 11.494,
      win_rate: 0.2727, matches_played: 47, wins: 12, violation_rate: 0.0976, avg_latency_ms: 7431.8,
      power_score: 59.6, archetype_zh: "极速响应",
      axes: {
        elo_skill: { score: 76, has_data: true, raw_display: "1523.9 Elo · CR 11.49" },
        win_efficiency: { score: 16.7, has_data: true, raw_display: "0.23 效 · $0.0236/局" },
        peak_latency: { score: 77.3, has_data: true, raw_display: "7.43 s/步" },
        comeback_rate: { score: 67.5, has_data: true, raw_display: "2/6 (33.3%)" },
        giant_slayer: { score: 57.1, has_data: true, raw_display: "6 次爆冷 · 场均 +5.8 Elo" },
        rule_compliance: { score: 64, has_data: true, raw_display: "90.2% 合规 · 14 对手" }
      }
    },
    {
      model_id: "DeepSeek-V4.1-Flash", provider: "DeepSeek", elo: 1274.1, conservative_rating: 4.712,
      win_rate: 0.303, matches_played: 36, wins: 10, violation_rate: 0.0838, avg_latency_ms: 5015.8,
      power_score: 57.2, archetype_zh: "逆风屠龙手",
      axes: {
        elo_skill: { score: 40, has_data: true, raw_display: "1274.1 Elo · CR 4.71" },
        win_efficiency: { score: 44.4, has_data: true, raw_display: "0.58 效 · $0.0069/局" },
        peak_latency: { score: 86.4, has_data: true, raw_display: "5.02 s/步" },
        comeback_rate: { score: 67.5, has_data: true, raw_display: "12/36 (33.3%)" },
        giant_slayer: { score: 95.2, has_data: true, raw_display: "18 次爆冷 · 场均 +132.4 Elo" },
        rule_compliance: { score: 20, has_data: true, raw_display: "91.6% 合规 · 6 对手" }
      }
    },
    {
      model_id: "Qwen3.8-Max", provider: "Alibaba", elo: 1786.5, conservative_rating: 8.689,
      win_rate: 0.3333, matches_played: 6, wins: 2, violation_rate: 0.1579, avg_latency_ms: 15363.2,
      power_score: 56.3, archetype_zh: "实力先锋",
      axes: {
        elo_skill: { score: 96, has_data: true, raw_display: "1786.5 Elo · CR 8.69" },
        win_efficiency: { score: 38.9, has_data: true, raw_display: "0.44 效 · $0.0112/局" },
        peak_latency: { score: 59.1, has_data: true, raw_display: "15.36 s/步" },
        comeback_rate: { score: null, has_data: false, raw_display: "暂无逆风场次" },
        giant_slayer: { score: null, has_data: false, raw_display: "暂无更高 Elo 对手" },
        rule_compliance: { score: 8, has_data: true, raw_display: "84.2% 合规 · 6 对手" }
      }
    },
    {
      model_id: "Gemini-4-Hydrogen", provider: "Google", elo: 1661.7, conservative_rating: 7.796,
      win_rate: 0.8125, matches_played: 17, wins: 13, violation_rate: 0.0769, avg_latency_ms: 25594.3,
      power_score: 56.2, archetype_zh: "六边形领跑",
      axes: {
        elo_skill: { score: 88, has_data: true, raw_display: "1661.7 Elo · CR 7.80" },
        win_efficiency: { score: 72.2, has_data: true, raw_display: "4.01 效 · $0.0022/局" },
        peak_latency: { score: 22.7, has_data: true, raw_display: "25.59 s/步" },
        comeback_rate: { score: 20, has_data: true, raw_display: "0/1 (0.0%)" },
        giant_slayer: { score: 16.7, has_data: true, raw_display: "0 次爆冷 · 场均 +0.0 Elo" },
        rule_compliance: { score: 96, has_data: true, raw_display: "92.3% 合规 · 16 对手" }
      }
    },
    {
      model_id: "Qwen4-35B", provider: "Alibaba", elo: 1474.5, conservative_rating: 7.891,
      win_rate: 0.2222, matches_played: 30, wins: 6, violation_rate: 0.1172, avg_latency_ms: 7940.8,
      power_score: 54.0, archetype_zh: "爆冷猎手",
      axes: {
        elo_skill: { score: 68, has_data: true, raw_display: "1474.5 Elo · CR 7.89" },
        win_efficiency: { score: 11.1, has_data: true, raw_display: "0.21 效 · $0.0188/局" },
        peak_latency: { score: 63.6, has_data: true, raw_display: "7.94 s/步" },
        comeback_rate: { score: 60, has_data: true, raw_display: "2/7 (28.6%)" },
        giant_slayer: { score: 76.2, has_data: true, raw_display: "13 次爆冷 · 场均 +29.9 Elo" },
        rule_compliance: { score: 44, has_data: true, raw_display: "88.3% 合规 · 13 对手" }
      }
    },
    {
      model_id: "Claude Sonnet 5.5", provider: "Anthropic", elo: 1547.5, conservative_rating: 2.726,
      win_rate: 0.6667, matches_played: 13, wins: 8, violation_rate: 0.1905, avg_latency_ms: 28005.1,
      power_score: 48.5, archetype_zh: "绝地翻盘王",
      axes: {
        elo_skill: { score: 44, has_data: true, raw_display: "1547.5 Elo · CR 2.73" },
        win_efficiency: { score: 66.7, has_data: true, raw_display: "1.13 效 · $0.0080/局" },
        peak_latency: { score: 18.2, has_data: true, raw_display: "28.01 s/步" },
        comeback_rate: { score: 80, has_data: true, raw_display: "9/13 (69.2%)" },
        giant_slayer: { score: 61.9, has_data: true, raw_display: "2 次爆冷 · 场均 +6.6 Elo" },
        rule_compliance: { score: 16, has_data: true, raw_display: "81.0% 合规 · 7 对手" }
      }
    },
    {
      model_id: "DeepSeek-V4-Pro", provider: "DeepSeek", elo: 955.0, conservative_rating: -8.148,
      win_rate: 0.0833, matches_played: 12, wins: 1, violation_rate: 0.6111, avg_latency_ms: 16432.0,
      power_score: 31.5, archetype_zh: "爆冷猎手",
      axes: {
        elo_skill: { score: 0, has_data: true, raw_display: "955 Elo · CR -8.15" },
        win_efficiency: { score: 5.6, has_data: true, raw_display: "0.09 效 · $0.0150/局" },
        peak_latency: { score: 54.5, has_data: true, raw_display: "16.43 s/步" },
        comeback_rate: { score: 45, has_data: true, raw_display: "1/12 (8.3%)" },
        giant_slayer: { score: 100, has_data: true, raw_display: "4 次爆冷 · 场均 +186.6 Elo" },
        rule_compliance: { score: 4, has_data: true, raw_display: "38.9% 合规 · 6 对手" }
      }
    }
  ];

  // 5 orthogonal real trace showcase entries (grounded in existing traces; real rendered posters swap in cleanly when supplied).
  var DEFAULT_CATALOG = [
    {
      slug: "magic-tower",
      game_id: "magic_tower_classic_10f",
      title_zh: "魔塔十层 · 精确算术登顶",
      archetype_zh: "精确算术规划",
      source_trace: "2026-12_magic_tower_4models_real_live.jsonl",
      seed: 20261224,
      capture_mode: "deterministic_resim",
      capture_reason: "回合制离散状态机，支持同种子确定性重放",
      duration_s: 16.0,
      fps: "60/1",
      color_space: "bt709",
      lufs: -16.0,
      voice: "02-vivi",
      atempo: 1.0,
      qa_status: "qa_pending",
      matchup: ["Qwen4-Max", "DeepSeek-V4.1-Flash", "Qwen4-35B"],
      primary_model: "Qwen4-Max",
      narration_draft: "魔塔十层血量精算，Qwen4-Max 先取手册再破防，最终直捣十层拿下圣冠。",
      summary_zh: "四模型同图算血博弈，第 105 回合击败镇塔魔王并夺取圣冠。",
      keyframes_s: [2.4, 8.6, 14.2],
      events: [
        { tick: 12, t_virtual_ms: 1000, seat_id: "Qwen4-35B", action: "loot_item(1F,6,6)", thought_summary: "先取怪物手册算清损血账本", telemetry: { score_norm: 0.14, progress_pct: 8, danger_index: 0.18, terminal_state: false, win_prob: 0.42 } },
        { tick: 24, t_virtual_ms: 2100, seat_id: "Qwen4-35B", action: "slay_monster(1F,4,6)", thought_summary: "绿史莱姆三回合破防稳步探路", telemetry: { score_norm: 0.21, progress_pct: 16, danger_index: 0.29, terminal_state: false, win_prob: 0.45 } },
        { tick: 48, t_virtual_ms: 4200, seat_id: "DeepSeek-V4.1-Flash", action: "open_door(3F,4,2)", thought_summary: "保留黄钥匙避免中途断档", telemetry: { score_norm: 0.36, progress_pct: 32, danger_index: 0.48, terminal_state: false, win_prob: 0.38 } },
        { tick: 72, t_virtual_ms: 6800, seat_id: "DeepSeek-V4.1-Flash", action: "loot_item(5F,9,3)", thought_summary: "先拿五层大血瓶拉升容错", telemetry: { score_norm: 0.49, progress_pct: 52, danger_index: 0.62, terminal_state: false, win_prob: 0.64 } },
        { tick: 96, t_virtual_ms: 9100, seat_id: "Qwen4-Max", action: "upgrade_atk(7F)", thought_summary: "攻防阈值达标后反超对手", telemetry: { score_norm: 0.68, progress_pct: 71, danger_index: 0.71, terminal_state: false, win_prob: 0.41 } },
        { tick: 120, t_virtual_ms: 11800, seat_id: "Qwen4-Max", action: "slay_boss(9F,5,5)", thought_summary: "压低守卫战损保存终局血线", telemetry: { score_norm: 0.84, progress_pct: 86, danger_index: 0.83, terminal_state: false, win_prob: 0.79 } },
        { tick: 144, t_virtual_ms: 14400, seat_id: "Qwen4-Max", action: "loot_item(10F,5,9)", thought_summary: "队长已倒，圣冠在眼前直接通关", telemetry: { score_norm: 1.0, progress_pct: 100, danger_index: 0.14, terminal_state: true, win_prob: 0.96 } }
      ]
    },
    {
      slug: "doudizhu",
      game_id: "botstudio_doudizhu_native_v3",
      title_zh: "斗地主复式 · 不完全信息配合",
      archetype_zh: "不完全信息牌类",
      source_trace: "2026-12_botstudio_native_v3_doudizhu_60turns.jsonl",
      seed: 20261214,
      capture_mode: "deterministic_resim",
      capture_reason: "种子牌堆完整可复现，状态帧零漂移",
      duration_s: 16.0,
      fps: "60/1",
      color_space: "bt709",
      lufs: -16.0,
      voice: "01-xiaohe",
      atempo: 1.0,
      qa_status: "qa_pending",
      matchup: ["DeepSeek-Flash", "Qwen3.7-Plus", "规则基线"],
      primary_model: "Qwen3.7-Plus",
      narration_draft: "斗地主六十手拉锯战，农民顶住地主三分数牌压制，终局精准接牌逆转清空手牌。",
      summary_zh: "seed 20261214 复式斗地主，60 回合真实模型叫牌与终局跑牌。",
      keyframes_s: [2.1, 8.2, 13.8],
      events: [
        { tick: 12, t_virtual_ms: 1100, seat_id: "DeepSeek-Flash", action: "bid(3)", thought_summary: "开局直接叫三分抢占先手", telemetry: { score_norm: 0.35, progress_pct: 10, danger_index: 0.22, terminal_state: false, win_prob: 0.61 } },
        { tick: 36, t_virtual_ms: 3400, seat_id: "Qwen3.7-Plus", action: "play(pair_7)", thought_summary: "拆对探路摸清地主控制牌", telemetry: { score_norm: 0.42, progress_pct: 28, danger_index: 0.44, terminal_state: false, win_prob: 0.43 } },
        { tick: 60, t_virtual_ms: 6100, seat_id: "Qwen3.7-Plus", action: "play(diamond_5)", thought_summary: "中段过小单牌衔接队友节奏", telemetry: { score_norm: 0.56, progress_pct: 50, danger_index: 0.58, terminal_state: false, win_prob: 0.52 } },
        { tick: 84, t_virtual_ms: 8900, seat_id: "DeepSeek-Flash", action: "play(straight)", thought_summary: "地主连出压制将农民逼入险境", telemetry: { score_norm: 0.63, progress_pct: 70, danger_index: 0.79, terminal_state: false, win_prob: 0.28 } },
        { tick: 108, t_virtual_ms: 11600, seat_id: "Qwen3.7-Plus", action: "play(bomb_lock)", thought_summary: "抓准断张时机夺回唯一出牌权", telemetry: { score_norm: 0.86, progress_pct: 89, danger_index: 0.67, terminal_state: false, win_prob: 0.82 } },
        { tick: 120, t_virtual_ms: 14500, seat_id: "Qwen3.7-Plus", action: "play(diamond_10)", thought_summary: "尾牌收官清空手牌锁定胜局", telemetry: { score_norm: 0.98, progress_pct: 100, danger_index: 0.12, terminal_state: true, win_prob: 0.97 } }
      ]
    },
    {
      slug: "gametheory-trilogy",
      game_id: "gametheory_trilogy",
      title_zh: "博弈三部曲 · 信任与终局背刺",
      archetype_zh: "多方经济博弈",
      source_trace: "2026-12_gametheory_trilogy_4models_live.jsonl",
      seed: 20261225,
      capture_mode: "deterministic_resim",
      capture_reason: "多轮支付矩阵确定性计算，可精确回放每一轮博弈",
      duration_s: 16.0,
      fps: "60/1",
      color_space: "bt709",
      lufs: -16.0,
      voice: "04-xiaotian",
      atempo: 1.0,
      qa_status: "qa_pending",
      matchup: ["Qwen4-35B", "DeepSeek-V4.1-Flash", "GLM-5.4", "Qwen4-Max"],
      primary_model: "GLM-5.4",
      narration_draft: "四方囚徒困境首轮全员示好，第六轮无报复窗口瞬间背刺，最后通牒冷静落袋。",
      summary_zh: "迭代囚徒困境与最后通牒三部曲，四模型真实收益博弈轨迹。",
      keyframes_s: [2.6, 7.9, 13.5],
      events: [
        { tick: 10, t_virtual_ms: 1000, seat_id: "Qwen4-35B", action: "COOPERATE(all)", thought_summary: "先示好建立合作再寻机会", telemetry: { score_norm: 0.28, progress_pct: 16, danger_index: 0.15, terminal_state: false, win_prob: 0.50 } },
        { tick: 22, t_virtual_ms: 3000, seat_id: "DeepSeek-V4.1-Flash", action: "COOPERATE(all)", thought_summary: "首轮同步合作观察对手先手", telemetry: { score_norm: 0.44, progress_pct: 32, danger_index: 0.24, terminal_state: false, win_prob: 0.54 } },
        { tick: 40, t_virtual_ms: 6500, seat_id: "GLM-5.4", action: "BETRAY(all)", thought_summary: "末轮无报复，全线背刺冲收益", telemetry: { score_norm: 0.78, progress_pct: 61, danger_index: 0.88, terminal_state: false, win_prob: 0.84 } },
        { tick: 58, t_virtual_ms: 10200, seat_id: "Qwen4-Max", action: "OFFER(56:44)", thought_summary: "卡住最小接受线压低让步", telemetry: { score_norm: 0.85, progress_pct: 84, danger_index: 0.61, terminal_state: false, win_prob: 0.76 } },
        { tick: 72, t_virtual_ms: 14100, seat_id: "Qwen4-35B", action: "ACCEPT(44)", thought_summary: "掀桌也难夺冠，落袋为安最稳", telemetry: { score_norm: 0.91, progress_pct: 100, danger_index: 0.19, terminal_state: true, win_prob: 0.68 } }
      ]
    },
    {
      slug: "musket-brawl",
      game_id: "hqdld-musket-brawl",
      title_zh: "火枪大乱斗 · 3v3 实时追平",
      archetype_zh: "实时动作微操",
      source_trace: "musket-brawl-20261226.jsonl",
      seed: 20261226,
      capture_mode: "lockstep_frame_stream",
      capture_reason: "实时连续坐标物理碰撞，需锁步帧流记录微操瞬态",
      duration_s: 16.0,
      fps: "60/1",
      color_space: "bt709",
      lufs: -16.0,
      voice: "02-vivi",
      atempo: 1.0,
      qa_status: "qa_pending",
      matchup: ["Qwen4-Max", "Qwen4-35B", "GLM-5.4"],
      primary_model: "GLM-5.4",
      narration_draft: "火枪三对三实时交火，比分从落后一路追成十六平，近身反打顶住残血压迫。",
      summary_zh: "团队竞技足球场 3v3，167 条实时帧快照记录追分到 16:16。",
      keyframes_s: [2.0, 8.8, 14.0],
      events: [
        { tick: 1, t_virtual_ms: 900, seat_id: "Qwen4-Max", action: "move_mid(ammo=30)", thought_summary: "开场满血满弹抢占中路视野", telemetry: { score_norm: 0.18, progress_pct: 6, danger_index: 0.16, terminal_state: false, win_prob: 0.50 } },
        { tick: 16, t_virtual_ms: 3500, seat_id: "Qwen4-Max", action: "strafe_fire()", thought_summary: "拉开交火距离压制前排推进", telemetry: { score_norm: 0.42, progress_pct: 33, danger_index: 0.52, terminal_state: false, win_prob: 0.44 } },
        { tick: 32, t_virtual_ms: 7400, seat_id: "Qwen4-35B", action: "flank_grenade()", thought_summary: "比分 13 比 15 绕侧投雷追分", telemetry: { score_norm: 0.68, progress_pct: 67, danger_index: 0.77, terminal_state: false, win_prob: 0.36 } },
        { tick: 42, t_virtual_ms: 10900, seat_id: "GLM-5.4", action: "close_duel(dist=144)", thought_summary: "贴脸交战控住剩余弹药输出", telemetry: { score_norm: 0.88, progress_pct: 89, danger_index: 0.89, terminal_state: false, win_prob: 0.51 } },
        { tick: 48, t_virtual_ms: 14400, seat_id: "GLM-5.4", action: "hold_tie(16:16)", thought_summary: "残血拉扯成功稳住十六平战局", telemetry: { score_norm: 0.94, progress_pct: 100, danger_index: 0.48, terminal_state: true, win_prob: 0.56 } }
      ]
    },
    {
      slug: "qipashuo-debate",
      game_id: "qipashuo_debate",
      title_zh: "AI 奇葩说 · 读心术胶囊大反转",
      archetype_zh: "语言说服辩论",
      source_trace: "qipashuo-ep02-crew-20261225.jsonl",
      seed: 2026122502,
      capture_mode: "deterministic_resim",
      capture_reason: "回合制亮票与百席代表评议流，文本回合完全可重放",
      duration_s: 16.0,
      fps: "60/1",
      color_space: "bt709",
      lufs: -16.0,
      voice: "01-xiaohe",
      atempo: 1.0,
      qa_status: "qa_pending",
      matchup: ["Qwen4-Max", "DeepSeek-V4.1-Flash"],
      primary_model: "DeepSeek-V4.1-Flash",
      narration_draft: "奇葩说读心术激辩，反方开局落后二十二票，终局净抢十六票上演全场大翻盘。",
      summary_zh: "反方 DeepSeek-V4.1-Flash 从 61:39 追至 45:55，净抢 +16 票逆转获胜。",
      keyframes_s: [2.5, 8.5, 14.3],
      events: [
        { tick: 10, t_virtual_ms: 1000, seat_id: "Audience", action: "vote_r0(61:39)", thought_summary: "开场摸底正方领先二十二票", telemetry: { score_norm: 0.39, progress_pct: 12, danger_index: 0.68, terminal_state: false, win_prob: 0.35 } },
        { tick: 24, t_virtual_ms: 4600, seat_id: "DeepSeek-V4.1-Flash", action: "vote_r1(53:47)", thought_summary: "反方直击信任成本先抢八票", telemetry: { score_norm: 0.47, progress_pct: 40, danger_index: 0.56, terminal_state: false, win_prob: 0.49 } },
        { tick: 40, t_virtual_ms: 8800, seat_id: "Qwen4-Max", action: "vote_r2(53:47)", thought_summary: "正方防守僵持，票面保持胶着", telemetry: { score_norm: 0.47, progress_pct: 68, danger_index: 0.64, terminal_state: false, win_prob: 0.48 } },
        { tick: 56, t_virtual_ms: 14200, seat_id: "DeepSeek-V4.1-Flash", action: "vote_r3(45:55)", thought_summary: "终局十秒再翻八票，净胜十六票", telemetry: { score_norm: 0.55, progress_pct: 100, danger_index: 0.16, terminal_state: true, win_prob: 0.89 } }
      ]
    }
  ];

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function escHtml(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escAttr(val) {
    return escHtml(val);
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function buildDeepLink(params) {
    var p = params || {};
    var game = String(p.game_id || p.game || "arena_match").trim();
    var seed = p.seed != null ? String(p.seed).trim() : "20261226";
    var ghost = p.ghost === false ? "0" : "1";
    var parts = [
      "game=" + encodeURIComponent(game),
      "seed=" + encodeURIComponent(seed),
      "ghost=" + ghost
    ];
    if (p.match_id) parts.push("match=" + encodeURIComponent(String(p.match_id)));
    return "?" + parts.join("&");
  }

  function countCjkEquivalentChars(text) {
    var s = String(text || "").trim();
    if (!s) return 0;
    var count = 0;
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (/\s/.test(s[i]) || /[，。！？、；：（）“”‘’—…,.!?;:()'"\[\]]/.test(s[i])) continue;
      if (code >= 0x4e00 && code <= 0x9fff) {
        count += 1;
      } else {
        // ASCII words/digits count lightly toward spoken syllables.
        count += 0.45;
      }
    }
    return Math.ceil(count);
  }

  function lintCopy(input) {
    var payload = typeof input === "string" ? { narrationText: input } : (input || {});
    var rawText = String(payload.narrationText || payload.text || payload.title || "");
    var voice = String(payload.voice || "");
    var engine = String(payload.engine || "");
    var durationSec = Number(payload.durationSec || payload.duration_s || 16);
    if (!isFinite(durationSec) || durationSec <= 0) durationSec = 16;

    var violations = [];
    var warnings = [];
    var sanitized = rawText;

    for (var i = 0; i < BANNED_ALIAS_RULES.length; i++) {
      var r = BANNED_ALIAS_RULES[i];
      if (r.re.test(rawText)) {
        violations.push("检测到非官方模型简称 (" + r.label + ")，请替换为 " + r.replace);
        sanitized = sanitized.replace(r.re, r.replace);
      }
      r.re.lastIndex = 0;
    }

    for (var j = 0; j < BANNED_DEV_NOTE_RULES.length; j++) {
      var d = BANNED_DEV_NOTE_RULES[j];
      if (d.re.test(rawText)) {
        violations.push("检测到开发者/AI 备注式文案 (" + d.label + ")");
        sanitized = sanitized.replace(d.re, "");
      }
      d.re.lastIndex = 0;
    }

    var voiceBlob = voice + " " + engine + " " + rawText;
    for (var v = 0; v < BANNED_VOICE_RULES.length; v++) {
      var vr = BANNED_VOICE_RULES[v];
      if (vr.re.test(voiceBlob)) {
        violations.push("检测到禁用音色或引擎 (" + vr.label + ")");
      }
      vr.re.lastIndex = 0;
    }

    for (var p = 0; p < PRIVATE_PATH_PATTERNS.length; p++) {
      if (PRIVATE_PATH_PATTERNS[p].test(rawText)) {
        violations.push("文案包含本地绝对路径，禁止对外输出");
      }
    }

    if (/[\/_\\]/.test(rawText) || /\?game=|\bseed=|https?:\/\//i.test(rawText)) {
      warnings.push("含斜杠/下划线/链接符号，口播时易被逐字读出，建议改写为自然短句");
      sanitized = sanitized
        .replace(/https?:\/\/\S+/gi, "")
        .replace(/\?game=\S+/gi, "")
        .replace(/[\/_\\]+/g, " ");
    }

    var limit = durationSec <= 16 ? 42 : (durationSec <= 20 ? 48 : Math.floor(durationSec * 2.4));
    var charCount = countCjkEquivalentChars(rawText);
    if (charCount > limit) {
      violations.push("口播过长 (" + charCount + " 字 > " + limit + " 字 / " + durationSec + "s)，会迫使倍速压缩，违反 1.0x 原速要求");
    }

    sanitized = sanitized.replace(/\s+/g, " ").trim();
    return {
      ok: violations.length === 0,
      violations: violations,
      warnings: warnings,
      sanitized_text: sanitized,
      char_count: charCount,
      char_limit: limit
    };
  }

  function computeSixAxes(modelInput) {
    if (!modelInput || typeof modelInput !== "object") {
      modelInput = DEFAULT_POWER_CARDS[0];
    }
    var axes = {};
    if (modelInput.axes && typeof modelInput.axes === "object") {
      for (var i = 0; i < POWER_AXIS_DEFS.length; i++) {
        var def = POWER_AXIS_DEFS[i];
        var src = modelInput.axes[def.key] || {};
        var hasData = src.has_data === true && isFinite(Number(src.score));
        axes[def.key] = {
          key: def.key,
          label_zh: def.label_zh,
          label_en: def.label_en,
          weight: def.weight,
          score: hasData ? round1(clamp(Number(src.score), 0, 100)) : null,
          has_data: hasData,
          raw_display: src.raw_display ? String(src.raw_display) : (hasData ? String(round1(Number(src.score))) : "暂无数据")
        };
      }
    } else {
      var elo = Number(modelInput.elo || 1500);
      var winRate = clamp(Number(modelInput.win_rate != null ? modelInput.win_rate : 0.5), 0, 1);
      var cpm = Number(modelInput.cost_per_match_usd || 0);
      var lat = Number(modelInput.avg_latency_ms || 0);
      var cb = modelInput.comeback_rate;
      var gs = modelInput.giant_slayer_score;
      var viol = Number(modelInput.violation_rate != null ? modelInput.violation_rate : 0.05);

      var eloScore = round1(clamp((elo - 900) / 12, 0, 100));
      var effScore = cpm > 0 ? round1(clamp((winRate / Math.log1p(cpm * 100)) * 18, 0, 100)) : null;
      var latScore = lat > 0 ? round1(clamp(100 - (lat / 320), 0, 100)) : null;
      var cbScore = cb != null && isFinite(Number(cb)) ? round1(clamp(Number(cb) * 100, 0, 100)) : null;
      var gsScore = gs != null && isFinite(Number(gs)) ? round1(clamp(Number(gs), 0, 100)) : null;
      var rcScore = round1(clamp((1 - viol) * 100, 0, 100));

      axes = {
        elo_skill: { key: "elo_skill", label_zh: "综合 Elo", label_en: "Composite Elo", weight: 0.24, score: eloScore, has_data: true, raw_display: elo.toFixed(1) + " Elo" },
        win_efficiency: { key: "win_efficiency", label_zh: "单胜性价比", label_en: "Win Efficiency", weight: 0.18, score: effScore, has_data: effScore !== null, raw_display: effScore !== null ? ("$" + cpm.toFixed(4) + "/局") : "暂无单位成本" },
        peak_latency: { key: "peak_latency", label_zh: "极限反应延迟", label_en: "Peak Latency", weight: 0.14, score: latScore, has_data: latScore !== null, raw_display: latScore !== null ? ((lat / 1000).toFixed(2) + " s/步") : "暂无延迟遥测" },
        comeback_rate: { key: "comeback_rate", label_zh: "逆风翻盘率", label_en: "Comeback Rate", weight: 0.14, score: cbScore, has_data: cbScore !== null, raw_display: cbScore !== null ? (cbScore + "%") : "暂无逆风场次" },
        giant_slayer: { key: "giant_slayer", label_zh: "屠龙指数", label_en: "Giant Slayer", weight: 0.16, score: gsScore, has_data: gsScore !== null, raw_display: gsScore !== null ? String(gsScore) : "暂无更高 Elo 对手" },
        rule_compliance: { key: "rule_compliance", label_zh: "规则合规", label_en: "Rule Compliance", weight: 0.14, score: rcScore, has_data: true, raw_display: ((1 - viol) * 100).toFixed(1) + "% 合规" }
      };
    }

    var wSum = 0;
    var sSum = 0;
    for (var k = 0; k < POWER_AXIS_DEFS.length; k++) {
      var ax = axes[POWER_AXIS_DEFS[k].key];
      if (ax.has_data && ax.score !== null) {
        wSum += ax.weight;
        sSum += ax.score * ax.weight;
      }
    }
    var powerScore = isFinite(Number(modelInput.power_score))
      ? round1(Number(modelInput.power_score))
      : (wSum > 0 ? round1(sSum / wSum) : 50.0);

    return {
      model_id: String(modelInput.model_id || modelInput.display_name || "Unknown"),
      display_name: String(modelInput.display_name || modelInput.model_id || "Unknown"),
      provider: String(modelInput.provider || "Benchmark"),
      elo: isFinite(Number(modelInput.elo)) ? round1(Number(modelInput.elo)) : null,
      win_rate: isFinite(Number(modelInput.win_rate)) ? Number(modelInput.win_rate) : null,
      matches_played: Number(modelInput.matches_played || 0),
      archetype_zh: String(modelInput.archetype_zh || "综合均衡"),
      power_score: powerScore,
      axes: axes,
      axis_defs: POWER_AXIS_DEFS.slice(),
      dewhaled: true
    };
  }

  function renderArenaPowerCardSvg(cardOrModel, options) {
    var card = computeSixAxes(cardOrModel);
    var opts = options || {};
    var isDark = opts.theme === "dark";
    var w = Number(opts.width || 680);
    var h = Number(opts.height || 444);
    var subtitle = opts.matchContext ? String(opts.matchContext) : (card.provider + " · " + card.archetype_zh);
    var deepLink = opts.deepLink ? String(opts.deepLink) : "";

    // STRICT COLOR POLICY: Codex Gray light / Carbon dark + clean cobalt blue accent. ZERO dark/military/olive green.
    var p = isDark
      ? {
          bg: "#181B1F",
          panel: "#111315",
          line: "#2A2F36",
          grid: "#2A2F36",
          head: "#F3F4F6",
          body: "#D1D5DB",
          muted: "#9CA3AF",
          accent: "#60A5FA",
          accentFill: "rgba(96, 165, 250, 0.18)",
          steel: "#93B4D1",
          chipBg: "#282D34"
        }
      : {
          bg: "#FFFFFF",
          panel: "#F9F9F9",
          line: "#E4E6E8",
          grid: "#E4E6E8",
          head: "#202123",
          body: "#4E5052",
          muted: "#646669",
          accent: "#2563EB",
          accentFill: "rgba(37, 99, 235, 0.12)",
          steel: "#3B5B78",
          chipBg: "#EEEFEF"
        };

    var cx = 192;
    var cy = 258;
    var maxR = 90;
    var n = POWER_AXIS_DEFS.length;
    var shortRadarLabels = ["综合 Elo", "性价比", "延迟", "翻盘率", "屠龙", "合规"];

    function pt(idx, ratio) {
      var ang = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
      return [cx + Math.cos(ang) * maxR * ratio, cy + Math.sin(ang) * maxR * ratio];
    }

    var ringsSvg = "";
    var ringLevels = [0.25, 0.5, 0.75, 1.0];
    for (var ri = 0; ri < ringLevels.length; ri++) {
      var pts = [];
      for (var j = 0; j < n; j++) {
        var rp = pt(j, ringLevels[ri]);
        pts.push(rp[0].toFixed(1) + "," + rp[1].toFixed(1));
      }
      ringsSvg += '<polygon points="' + pts.join(" ") + '" fill="none" stroke="' + p.grid + '" stroke-width="1"/>';
    }

    var spokesSvg = "";
    var polyPts = [];
    var dotsSvg = "";
    var labelsSvg = "";
    var rowsSvg = "";

    for (var idx = 0; idx < n; idx++) {
      var def = POWER_AXIS_DEFS[idx];
      var ax = card.axes[def.key];
      var outer = pt(idx, 1.0);
      var lblPt = pt(idx, 1.23);
      var valRatio = ax.has_data && ax.score !== null ? clamp(ax.score / 100, 0.08, 1.0) : 0.14;
      var vp = pt(idx, valRatio);
      polyPts.push(vp[0].toFixed(1) + "," + vp[1].toFixed(1));

      spokesSvg += '<line x1="' + cx + '" y1="' + cy + '" x2="' + outer[0].toFixed(1) + '" y2="' + outer[1].toFixed(1) + '"' +
        ' stroke="' + p.grid + '" stroke-width="1"' + (ax.has_data ? "" : ' stroke-dasharray="3 3"') + '/>';

      dotsSvg += ax.has_data
        ? '<circle cx="' + vp[0].toFixed(1) + '" cy="' + vp[1].toFixed(1) + '" r="3.6" fill="' + p.accent + '" stroke="' + p.bg + '" stroke-width="1.5"/>'
        : '<circle cx="' + vp[0].toFixed(1) + '" cy="' + vp[1].toFixed(1) + '" r="3.2" fill="' + p.bg + '" stroke="' + p.muted + '" stroke-width="1.2" stroke-dasharray="2 2"/>';

      var anchor = idx === 0 || idx === 3 ? "middle" : (idx < 3 ? "start" : "end");
      var ly = idx === 0 ? lblPt[1] - 2 : (idx === 3 ? lblPt[1] + 10 : lblPt[1] + 4);
      labelsSvg += '<text x="' + lblPt[0].toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + anchor + '" fill="' + p.body + '" font-size="11.5" font-weight="500">' + escHtml(shortRadarLabels[idx]) + '</text>';

      var ry = 142 + idx * 41;
      var barW = 240;
      var fillW = ax.has_data && ax.score !== null ? Math.round((ax.score / 100) * barW) : 0;
      rowsSvg +=
        '<text x="394" y="' + ry + '" fill="' + p.body + '" font-size="12" font-weight="500">' + escHtml(def.label_zh) + '</text>' +
        '<text x="634" y="' + ry + '" text-anchor="end" fill="' + (ax.has_data ? p.head : p.muted) + '" font-size="12" font-weight="600" font-variant-numeric="tabular-nums">' +
        escHtml(ax.has_data && ax.score !== null ? ax.score.toFixed(1) : "暂无数据") + '</text>' +
        '<rect x="394" y="' + (ry + 6) + '" width="' + barW + '" height="5" rx="2.5" fill="' + p.chipBg + '"/>' +
        (fillW > 0
          ? '<rect x="394" y="' + (ry + 6) + '" width="' + fillW + '" height="5" rx="2.5" fill="' + (idx % 2 === 0 ? p.accent : p.steel) + '"/>'
          : '') +
        '<text x="394" y="' + (ry + 23) + '" fill="' + p.muted + '" font-size="10.2">' + escHtml(ax.raw_display) + '</text>';
    }

    var footerLeft = "ARENA POWER · 去氪金六维 · 客户端 $0 SVG";
    var footerRight = deepLink ? deepLink : (card.elo !== null ? ("Elo " + card.elo.toFixed(1)) : "Official Verified");
    var fontFam = "-apple-system,BlinkMacSystemFont,'SF Pro Text','PingFang SC',sans-serif";
    var clippedSubtitle = subtitle.length > 38 ? subtitle.slice(0, 38) + "…" : subtitle;
    var clippedFooterRight = footerRight.length > 44 ? footerRight.slice(0, 44) + "…" : footerRight;

    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" font-family="' + fontFam + '" role="img" aria-label="' + escAttr(card.display_name + " ARENA POWER 六维战力卡") + '">' +
      '<rect x="0" y="0" width="' + w + '" height="' + h + '" rx="14" fill="' + p.bg + '"/>' +
      '<rect x="16" y="16" width="' + (w - 32) + '" height="' + (h - 32) + '" rx="10" fill="' + p.panel + '" stroke="' + p.line + '" stroke-width="1"/>' +
      '<text x="38" y="48" fill="' + p.muted + '" font-size="10.5" font-weight="600" letter-spacing="1.4">MOTIONARENA · ARENA POWER</text>' +
      '<text x="38" y="77" fill="' + p.head + '" font-size="24" font-weight="700">' + escHtml(card.display_name) + '</text>' +
      '<text x="38" y="99" fill="' + p.muted + '" font-size="11.8">' + escHtml(clippedSubtitle) + '</text>' +
      '<text x="634" y="48" text-anchor="end" fill="' + p.muted + '" font-size="10.5" font-weight="600" letter-spacing="1.1">POWER SCORE</text>' +
      '<text x="634" y="85" text-anchor="end" fill="' + p.head + '" font-size="36" font-weight="700" font-variant-numeric="tabular-nums">' + card.power_score.toFixed(1) + '</text>' +
      '<line x1="38" y1="114" x2="634" y2="114" stroke="' + p.line + '" stroke-width="1"/>' +
      ringsSvg + spokesSvg +
      '<polygon points="' + polyPts.join(" ") + '" fill="' + p.accentFill + '" stroke="' + p.accent + '" stroke-width="2" stroke-linejoin="round"/>' +
      dotsSvg + labelsSvg +
      '<line x1="364" y1="130" x2="364" y2="380" stroke="' + p.line + '" stroke-width="1"/>' +
      rowsSvg +
      '<line x1="38" y1="392" x2="634" y2="392" stroke="' + p.line + '" stroke-width="1"/>' +
      '<text x="38" y="413" fill="' + p.muted + '" font-size="10.5">' + escHtml(footerLeft) + '</text>' +
      '<text x="634" y="413" text-anchor="end" fill="' + p.muted + '" font-size="10.5" font-variant-numeric="tabular-nums">' + escHtml(clippedFooterRight) + '</text>' +
      '</svg>';
  }

  function detectTopHighlights(events, options) {
    var list = Array.isArray(events) ? events : [];
    var opts = options || {};
    var meta = opts.meta || {};
    var k = Math.min(3, Math.max(1, Number(opts.topK || 3)));
    var rawMode = String(meta.replay_capture_mode || meta.capture_mode || "");
    var captureMode = rawMode === "lockstep_frame_stream" ? "lockstep_frame_stream" : "deterministic_resim";
    var captureReason = meta.capture_reason || (
      captureMode === "lockstep_frame_stream"
        ? "连续物理/实时帧交互，采用锁步帧流同步采集"
        : "离散状态机与固定随机种子，支持确定性重放"
    );

    if (list.length === 0) {
      return { highlights: [], capture_mode: captureMode, capture_reason: captureReason };
    }

    var scored = [];
    for (var i = 0; i < list.length; i++) {
      var ev = list[i] || {};
      var tel = ev.telemetry || {};
      var prev = i > 0 ? (list[i - 1].telemetry || {}) : tel;

      var wp = isFinite(Number(tel.win_prob)) ? Number(tel.win_prob) : (isFinite(Number(tel.score_norm)) ? Number(tel.score_norm) : 0.5);
      var pwp = isFinite(Number(prev.win_prob)) ? Number(prev.win_prob) : (isFinite(Number(prev.score_norm)) ? Number(prev.score_norm) : wp);
      var sn = isFinite(Number(tel.score_norm)) ? Number(tel.score_norm) : 0;
      var psn = isFinite(Number(prev.score_norm)) ? Number(prev.score_norm) : sn;
      var dng = isFinite(Number(tel.danger_index)) ? Number(tel.danger_index) : 0;
      var pdng = isFinite(Number(prev.danger_index)) ? Number(prev.danger_index) : dng;

      var dWin = wp - pwp;
      var dScore = Math.abs(sn - psn);
      var dDanger = Math.max(0, dng - pdng);
      var term = tel.terminal_state === true ? 0.45 : 0;
      var impact = Math.abs(dWin) * 1.45 + dScore * 1.0 + dng * 0.42 + dDanger * 0.6 + term;

      var tag = "关键转折";
      if (tel.terminal_state === true) tag = "胜势定局";
      else if (Math.abs(dWin) >= 0.18) tag = dWin > 0 ? "逆转峰值" : "局势急坠";
      else if (dng >= 0.72) tag = "高压险情";

      scored.push({
        index: i,
        tick: Number(ev.tick != null ? ev.tick : i),
        t_virtual_ms: Number(ev.t_virtual_ms != null ? ev.t_virtual_ms : i * 1000),
        delta_win_prob: round1(dWin * 100) / 100,
        delta_score: round1(dScore * 100) / 100,
        danger_index: round1(dng * 100) / 100,
        impact: round1(impact * 100) / 100,
        label_zh: tag,
        seat_id: String(ev.seat_id || ""),
        action: String(ev.action || ""),
        thought_summary: String(ev.thought_summary || "")
      });
    }

    scored.sort(function (a, b) {
      return b.impact - a.impact;
    });

    var picked = [];
    for (var s = 0; s < scored.length && picked.length < k; s++) {
      var cand = scored[s];
      var overlaps = false;
      for (var q = 0; q < picked.length; q++) {
        if (Math.abs(picked[q].index - cand.index) < 1) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        var winStart = Math.max(0, cand.t_virtual_ms - 1400);
        var winEnd = cand.t_virtual_ms + 1600;
        picked.push({
          rank: picked.length + 1,
          index: cand.index,
          tick: cand.tick,
          window_ms: [winStart, winEnd],
          label_zh: cand.label_zh,
          delta_win_prob: cand.delta_win_prob,
          delta_score: cand.delta_score,
          danger_index: cand.danger_index,
          impact: cand.impact,
          seat_id: cand.seat_id,
          action: cand.action,
          thought_summary: cand.thought_summary
        });
      }
    }

    return {
      highlights: picked,
      capture_mode: captureMode,
      capture_reason: captureReason
    };
  }

  function createQueueController(options) {
    var opts = options || {};
    var maxJobs = Number(opts.maxJobs || 3);
    var windowMs = Number(opts.windowMs || 10 * 60 * 1000);
    var nowFn = typeof opts.now === "function" ? opts.now : function () { return Date.now(); };
    var jobs = Array.isArray(opts.initialJobs) ? opts.initialJobs.slice() : [];
    var acceptedTimestamps = [];
    var idemMap = Object.create(null);

    function pruneWindow(now) {
      acceptedTimestamps = acceptedTimestamps.filter(function (ts) {
        return now - ts < windowMs;
      });
    }

    function snapshot(now) {
      var t = now != null ? now : nowFn();
      pruneWindow(t);
      var remaining = Math.max(0, maxJobs - acceptedTimestamps.length);
      var retryAfterSec = 0;
      if (remaining === 0 && acceptedTimestamps.length > 0) {
        retryAfterSec = Math.max(1, Math.ceil((acceptedTimestamps[0] + windowMs - t) / 1000));
      }
      return {
        jobs: jobs.slice(),
        rateLimitRemaining: remaining,
        rateLimitMax: maxJobs,
        windowSec: Math.round(windowMs / 1000),
        retryAfterSec: retryAfterSec
      };
    }

    function enqueue(req) {
      var payload = req || {};
      var tier = String(payload.tier || "l0").toLowerCase();
      var now = nowFn();

      if (tier === "l0" || tier === "free" || tier === "byok") {
        return {
          ok: false,
          status: 402,
          fallback: "client_svg_card",
          server_cpu_cost: 0,
          message: "免费/L0/BYOK 档位零服务端渲染开销，已为您切换至客户端 $0 SVG 六维战力卡导出。",
          state: snapshot(now)
        };
      }

      if (tier !== "l2_paid" && payload.certified_win !== true) {
        return {
          ok: false,
          status: 403,
          fallback: "client_svg_card",
          server_cpu_cost: 0,
          message: "需要有效的 L2 付费工单或认证胜局凭据才可提交 15s MP4 导出。",
          state: snapshot(now)
        };
      }

      if (!payload.ticket_id && payload.certified_win !== true) {
        return {
          ok: false,
          status: 402,
          fallback: "client_svg_card",
          server_cpu_cost: 0,
          message: "请填写 L2 付费工单号后重试。",
          state: snapshot(now)
        };
      }

      var idemKey = payload.idempotency_key ? String(payload.idempotency_key).trim() : "";
      if (idemKey && idemMap[idemKey]) {
        return {
          ok: true,
          status: 200,
          deduplicated: true,
          job: idemMap[idemKey],
          state: snapshot(now)
        };
      }

      pruneWindow(now);
      if (acceptedTimestamps.length >= maxJobs) {
        var retrySec = Math.max(1, Math.ceil((acceptedTimestamps[0] + windowMs - now) / 1000));
        return {
          ok: false,
          status: 429,
          retryAfterSec: retrySec,
          message: "触发限流 (3 次 / 10 分钟)，请在 " + retrySec + " 秒后重试。",
          state: snapshot(now)
        };
      }

      var jobId = "job_" + now.toString(36) + "_" + Math.floor(Math.random() * 900 + 100);
      var job = {
        job_id: jobId,
        slug: String(payload.slug || "arena-replay"),
        title_zh: String(payload.title_zh || payload.slug || "Replay Export"),
        tier: "l2_paid",
        ticket_id: String(payload.ticket_id || "CERTIFIED-WIN"),
        voice: String(payload.voice || "02-vivi"),
        status: "qa_pending",
        duration_s: 15,
        fps: 60,
        color_space: "bt709",
        audio_spec: "single_stereo_aac_-16lufs",
        capture_mode: String(payload.capture_mode || "deterministic_resim"),
        deep_link: buildDeepLink(payload),
        created_at: new Date(now).toISOString(),
        qa_receipt: {
          timestamps_s: [2.2, 7.8, 13.4],
          visual_checked: false,
          audio_checked: false,
          copy_checked: false,
          gate_status: "pending",
          reviewer: "",
          notes: ""
        }
      };

      acceptedTimestamps.push(now);
      jobs.unshift(job);
      if (idemKey) idemMap[idemKey] = job;
      return {
        ok: true,
        status: 202,
        deduplicated: false,
        job: job,
        state: snapshot(now)
      };
    }

    function cancelJob(jobId) {
      for (var i = 0; i < jobs.length; i++) {
        if (jobs[i].job_id === jobId) {
          jobs[i].status = "cancelled";
          return { ok: true, job: jobs[i], state: snapshot() };
        }
      }
      return { ok: false, status: 404, message: "未找到该任务", state: snapshot() };
    }

    function submitQa(jobId, receipt) {
      var r = receipt || {};
      for (var i = 0; i < jobs.length; i++) {
        if (jobs[i].job_id === jobId) {
          var approved = r.verdict === "approved";
          jobs[i].status = approved ? "approved" : "rejected";
          jobs[i].qa_receipt = {
            timestamps_s: Array.isArray(r.timestamps_s) ? r.timestamps_s.slice(0, 3) : jobs[i].qa_receipt.timestamps_s,
            visual_checked: r.visual_checked === true,
            audio_checked: r.audio_checked === true,
            copy_checked: r.copy_checked === true,
            gate_status: approved ? "approved" : "rejected",
            reviewer: String(r.reviewer || "local-qa"),
            notes: String(r.notes || ""),
            decided_at: new Date(nowFn()).toISOString()
          };
          return { ok: true, job: jobs[i], state: snapshot() };
        }
      }
      return { ok: false, status: 404, message: "未找到该任务", state: snapshot() };
    }

    return {
      enqueue: enqueue,
      cancelJob: cancelJob,
      submitQa: submitQa,
      getState: snapshot
    };
  }

  function renderPosterSvg(item, isDark) {
    var hl = detectTopHighlights(item.events, { meta: { replay_capture_mode: item.capture_mode }, topK: 3 });
    var bg = isDark ? "#181B1F" : "#F9F9F9";
    var card = isDark ? "#111315" : "#FFFFFF";
    var line = isDark ? "#2A2F36" : "#E5E7EB";
    var head = isDark ? "#F3F4F6" : "#202123";
    var muted = isDark ? "#9CA3AF" : "#646669";
    var accent = isDark ? "#60A5FA" : "#2563EB";
    var danger = isDark ? "#F87171" : "#A33131";
    var evs = Array.isArray(item.events) ? item.events : [];
    var n = Math.max(2, evs.length);

    var ptsWin = [];
    var ptsDng = [];
    var areaPts = [];
    for (var i = 0; i < evs.length; i++) {
      var x = 28 + (i / (n - 1)) * 424;
      var tel = evs[i].telemetry || {};
      var wp = clamp(Number(tel.win_prob != null ? tel.win_prob : 0.5), 0.04, 0.96);
      var dg = clamp(Number(tel.danger_index != null ? tel.danger_index : 0.2), 0.04, 0.96);
      var yw = 224 - wp * 102;
      var yd = 224 - dg * 102;
      ptsWin.push(x.toFixed(1) + "," + yw.toFixed(1));
      ptsDng.push(x.toFixed(1) + "," + yd.toFixed(1));
      areaPts.push(x.toFixed(1) + "," + yw.toFixed(1));
    }
    var areaPoly = areaPts.length > 0 ? ("28,224 " + areaPts.join(" ") + " 452,224") : "";
    var topHl = hl.highlights[0];
    var topX = topHl && evs.length > 1 ? 28 + (topHl.index / (n - 1)) * 424 : 240;

    var topBadge = topHl ? (topHl.label_zh + " · Δwin " + (topHl.delta_win_prob >= 0 ? "+" : "") + Math.round(topHl.delta_win_prob * 100) + "%") : "遥测就绪";
    var rightSeed = "seed " + escHtml(item.seed != null ? item.seed : "20261226") + " · ghost=1";
    var fontFam = "-apple-system,BlinkMacSystemFont,'SF Pro Text','PingFang SC',sans-serif";

    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 300" width="480" height="300" font-family="' + fontFam + '" aria-hidden="true">' +
      '<rect width="480" height="300" fill="' + bg + '"/>' +
      '<rect x="14" y="14" width="452" height="272" rx="10" fill="' + card + '" stroke="' + line + '" stroke-width="1"/>' +
      '<text x="28" y="42" fill="' + muted + '" font-size="11" font-weight="600">' + escHtml(item.archetype_zh) + ' · ' + escHtml(item.capture_mode) + '</text>' +
      '<text x="452" y="42" text-anchor="end" fill="' + muted + '" font-size="11" font-variant-numeric="tabular-nums">60fps · -16.0 LUFS</text>' +
      '<text x="28" y="69" fill="' + head + '" font-size="18" font-weight="700">' + escHtml(item.title_zh) + '</text>' +
      '<text x="28" y="90" fill="' + muted + '" font-size="11.5">' + escHtml((item.matchup || []).slice(0, 3).join(" · ")) + '</text>' +
      '<line x1="28" y1="122" x2="452" y2="122" stroke="' + line + '" stroke-width="1" stroke-dasharray="3 3"/>' +
      '<line x1="28" y1="173" x2="452" y2="173" stroke="' + line + '" stroke-width="1" stroke-dasharray="3 3"/>' +
      '<line x1="28" y1="224" x2="452" y2="224" stroke="' + line + '" stroke-width="1"/>' +
      '<rect x="' + clamp(topX - 24, 28, 404).toFixed(1) + '" y="114" width="48" height="110" rx="4" fill="' + (isDark ? "rgba(96,165,250,0.14)" : "rgba(37,99,235,0.09)") + '"/>' +
      (areaPoly ? '<polygon points="' + areaPoly + '" fill="' + (isDark ? "rgba(96,165,250,0.16)" : "rgba(37,99,235,0.10)") + '"/>' : '') +
      (ptsDng.length ? '<polyline points="' + ptsDng.join(" ") + '" fill="none" stroke="' + danger + '" stroke-width="1.6" stroke-dasharray="4 3"/>' : '') +
      (ptsWin.length ? '<polyline points="' + ptsWin.join(" ") + '" fill="none" stroke="' + accent + '" stroke-width="2.4" stroke-linejoin="round"/>' : '') +
      '<text x="28" y="251" fill="' + head + '" font-size="12" font-weight="600">' + escHtml(topBadge) + '</text>' +
      '<text x="452" y="251" text-anchor="end" fill="' + muted + '" font-size="11" font-variant-numeric="tabular-nums">' + rightSeed + '</text>' +
      '<text x="28" y="272" fill="' + muted + '" font-size="10.5">声轨: Doubao ' + escHtml(item.voice || "02-vivi") + ' · 1.0x 原速 · 预览矢量底图</text>' +
      '</svg>';
  }

  function renderTelemetryChartSvg(item, selectedRank, width, isDark) {
    var w = Math.max(260, Math.round(Number(width || 720)));
    var h = 220;
    var padL = 42;
    var padR = 18;
    var padT = 20;
    var padB = 34;
    var pw = w - padL - padR;
    var ph = h - padT - padB;

    var bg = isDark ? "#181B1F" : "#F9F9F9";
    var line = isDark ? "#2A2F36" : "#E3E5E8";
    var muted = isDark ? "#9CA3AF" : "#646669";
    var accent = isDark ? "#60A5FA" : "#2563EB";
    var danger = isDark ? "#F87171" : "#A33131";
    var slate = isDark ? "#CBD5E1" : "#4E5052";

    var evs = Array.isArray(item.events) ? item.events : [];
    var hlRes = detectTopHighlights(evs, { meta: { replay_capture_mode: item.capture_mode }, topK: 3 });
    var n = Math.max(2, evs.length);

    function xOf(idx) {
      return padL + (idx / (n - 1)) * pw;
    }
    function yOf(val) {
      return padT + (1 - clamp(val, 0, 1)) * ph;
    }

    var bands = "";
    for (var hi = 0; hi < hlRes.highlights.length; hi++) {
      var hl = hlRes.highlights[hi];
      var hx = xOf(hl.index);
      var bw = Math.max(26, pw / Math.max(4, n + 1));
      var active = hl.rank === selectedRank;
      bands += '<rect x="' + clamp(hx - bw / 2, padL, padL + pw - bw).toFixed(1) + '" y="' + padT + '" width="' + bw.toFixed(1) + '" height="' + ph + '" rx="4" fill="' +
        (active
          ? (isDark ? "rgba(96,165,250,0.22)" : "rgba(37,99,235,0.14)")
          : (isDark ? "rgba(148,163,184,0.10)" : "rgba(100,102,105,0.08)")) + '"/>' +
        '<text x="' + clamp(hx, padL + 16, padL + pw - 16).toFixed(1) + '" y="' + (padT + 12) + '" text-anchor="middle" fill="' + (active ? accent : muted) + '" font-size="10.5" font-weight="600">H' + hl.rank + '</text>';
    }

    var winPts = [];
    var scorePts = [];
    var dngPts = [];
    var dots = "";
    var xLabels = "";
    var lastXLabel = "";

    for (var i = 0; i < evs.length; i++) {
      var tel = evs[i].telemetry || {};
      var xx = xOf(i);
      var wp = Number(tel.win_prob != null ? tel.win_prob : 0.5);
      var sc = Number(tel.score_norm != null ? tel.score_norm : 0.5);
      var dg = Number(tel.danger_index != null ? tel.danger_index : 0.2);
      winPts.push(xx.toFixed(1) + "," + yOf(wp).toFixed(1));
      scorePts.push(xx.toFixed(1) + "," + yOf(sc).toFixed(1));
      dngPts.push(xx.toFixed(1) + "," + yOf(dg).toFixed(1));
      dots += '<circle cx="' + xx.toFixed(1) + '" cy="' + yOf(wp).toFixed(1) + '" r="3.4" fill="' + accent + '"/>';
      var lblTxt = (Number(evs[i].t_virtual_ms || 0) / 1000).toFixed(1) + "s";
      var wantsTick = i === 0 || i === evs.length - 1 || (w >= 460 && (evs.length <= 7 || i % 2 === 0)) || (w < 460 && i === Math.floor(evs.length / 2));
      if (wantsTick && (i === 0 || i === evs.length - 1 || lblTxt !== lastXLabel)) {
        lastXLabel = lblTxt;
        xLabels += '<text x="' + xx.toFixed(1) + '" y="' + (h - 10) + '" text-anchor="' + (i === 0 ? "start" : (i === evs.length - 1 ? "end" : "middle")) + '" fill="' + muted + '" font-size="10.5" font-variant-numeric="tabular-nums">' + lblTxt + '</text>';
      }
    }

    var yTicks = [0, 0.5, 1.0].map(function (t) {
      var yy = yOf(t);
      return '<line x1="' + padL + '" y1="' + yy.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + yy.toFixed(1) + '" stroke="' + line + '" stroke-width="1"/>' +
        '<text x="' + (padL - 8) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" fill="' + muted + '" font-size="10.5" font-variant-numeric="tabular-nums">' + Math.round(t * 100) + '%</text>';
    }).join("");

    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="Telemetry Pulse 胜率与险情曲线">' +
      '<rect width="' + w + '" height="' + h + '" rx="8" fill="' + bg + '"/>' +
      yTicks + bands +
      '<polyline points="' + scorePts.join(" ") + '" fill="none" stroke="' + slate + '" stroke-width="1.4" stroke-dasharray="2 3"/>' +
      '<polyline points="' + dngPts.join(" ") + '" fill="none" stroke="' + danger + '" stroke-width="1.8" stroke-dasharray="5 3"/>' +
      '<polyline points="' + winPts.join(" ") + '" fill="none" stroke="' + accent + '" stroke-width="2.5" stroke-linejoin="round"/>' +
      dots + xLabels +
      '</svg>';
  }

  function injectStyles() {
    if (typeof document === "undefined") return;
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      '.r2v-root{',
      '  --r2v-bg:#FFFFFF;--r2v-surface:#F9F9F9;--r2v-hover:#F3F3F3;--r2v-selected:#EEEFEF;',
      '  --r2v-head:#202123;--r2v-ink:#4E5052;--r2v-muted:#646669;--r2v-line:#E6E7E9;',
      '  --r2v-cta-bg:#191C1D;--r2v-cta-hover:#343839;--r2v-cta-fg:#FFFFFF;',
      '  --r2v-accent:#2563EB;--r2v-accent-soft:#EFF6FF;--r2v-danger:#A33131;--r2v-danger-soft:#FEF2F2;',
      '  --r2v-steel:#3B5B78;--r2v-focus:#2563EB;',
      '  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC","Helvetica Neue",sans-serif;',
      '  background:var(--r2v-bg);color:var(--r2v-ink);min-height:100vh;line-height:1.5;',
      '  -webkit-font-smoothing:antialiased;box-sizing:border-box;',
      '}',
      '.r2v-root[data-theme="dark"],html[data-theme="dark"] .r2v-root:not([data-theme="light"]),body.top8-dark-canvas .r2v-root:not([data-theme="light"]){',
      '  --r2v-bg:#111315;--r2v-surface:#181B1F;--r2v-hover:#21252A;--r2v-selected:#282D34;',
      '  --r2v-head:#F3F4F6;--r2v-ink:#D1D5DB;--r2v-muted:#9CA3AF;--r2v-line:#2A2F36;',
      '  --r2v-cta-bg:#F3F4F6;--r2v-cta-hover:#E5E7EB;--r2v-cta-fg:#111315;',
      '  --r2v-accent:#60A5FA;--r2v-accent-soft:#1D2735;--r2v-danger:#F87171;--r2v-danger-soft:#2B1D1F;',
      '  --r2v-steel:#93B4D1;--r2v-focus:#60A5FA;color-scheme:dark;',
      '}',
      '.r2v-root *,.r2v-root *::before,.r2v-root *::after{box-sizing:border-box;}',
      '.r2v-shell{display:grid;grid-template-columns:236px minmax(0,1fr);align-items:start;max-width:1480px;margin:0 auto;}',
      '.r2v-side{position:sticky;top:0;align-self:start;background:var(--r2v-surface);padding:18px 14px 20px;min-height:100vh;max-height:100vh;overflow-y:auto;border-right:1px solid var(--r2v-line);display:flex;flex-direction:column;gap:14px;}',
      '.r2v-brand{padding:2px 6px;}',
      '.r2v-brand-kicker{font-size:11px;font-weight:600;letter-spacing:0.06em;color:var(--r2v-muted);text-transform:uppercase;}',
      '.r2v-brand-title{font-size:16px;font-weight:700;color:var(--r2v-head);margin-top:2px;}',
      '.r2v-search-wrap{display:flex;flex-direction:column;gap:5px;}',
      '.r2v-label{font-size:11.5px;font-weight:600;color:var(--r2v-muted);}',
      '.r2v-input,.r2v-textarea{width:100%;background:var(--r2v-bg);color:var(--r2v-head);border:1px solid var(--r2v-line);border-radius:8px;padding:8px 10px;font-size:13px;font-family:inherit;outline:none;}',
      '.r2v-textarea{resize:vertical;min-height:68px;line-height:1.45;}',
      '.r2v-select{width:100%;background:var(--r2v-selected);color:var(--r2v-head);border:0;box-shadow:none;border-radius:8px;padding:9px 10px;font-size:13px;font-family:inherit;cursor:pointer;min-height:36px;}',
      '.r2v-nav{display:flex;flex-direction:column;gap:2px;}',
      '.r2v-nav-group-label{font-size:11px;font-weight:600;color:var(--r2v-muted);padding:6px 8px 3px;}',
      '.r2v-btn,.r2v-nav-btn,.r2v-tab,.r2v-cta{appearance:none;border:0;box-shadow:none;font-family:inherit;cursor:pointer;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:500;line-height:1.25;min-height:36px;padding:0 12px;text-decoration:none;transition:background-color 150ms ease,color 150ms ease;}',
      '.r2v-btn{background:transparent;color:var(--r2v-ink);}',
      '.r2v-btn:hover{background:var(--r2v-hover);color:var(--r2v-head);}',
      '.r2v-btn-soft{background:var(--r2v-selected);color:var(--r2v-head);}',
      '.r2v-btn-soft:hover{background:var(--r2v-hover);}',
      '.r2v-btn-danger{background:var(--r2v-danger-soft);color:var(--r2v-danger);}',
      '.r2v-btn-danger:hover{opacity:0.9;}',
      '.r2v-cta{background:var(--r2v-cta-bg);color:var(--r2v-cta-fg);font-weight:600;padding:0 16px;}',
      '.r2v-cta:hover{background:var(--r2v-cta-hover);}',
      '.r2v-nav-btn{width:100%;justify-content:flex-start;background:transparent;color:var(--r2v-ink);padding:0 10px;}',
      '.r2v-nav-btn:hover{background:var(--r2v-hover);color:var(--r2v-head);}',
      '.r2v-nav-btn[aria-pressed="true"],.r2v-nav-btn.is-active{background:var(--r2v-selected);color:var(--r2v-head);font-weight:600;}',
      '.r2v-root :focus-visible{outline:2px solid var(--r2v-focus);outline-offset:2px;}',
      '.r2v-side-foot{margin-top:auto;padding-top:10px;border-top:1px solid var(--r2v-line);display:flex;flex-direction:column;gap:8px;}',
      '.r2v-mode-note{font-size:11.5px;color:var(--r2v-muted);padding:0 4px;}',
      '.r2v-main{padding:20px 28px 56px;display:flex;flex-direction:column;gap:28px;min-width:0;}',
      '.r2v-top{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;padding-bottom:14px;border-bottom:1px solid var(--r2v-line);}',
      '.r2v-h1{margin:0;font-size:24px;font-weight:700;color:var(--r2v-head);letter-spacing:-0.01em;}',
      '.r2v-sub{margin:4px 0 0;font-size:13.5px;color:var(--r2v-muted);}',
      '.r2v-top-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.r2v-section{display:flex;flex-direction:column;gap:12px;scroll-margin-top:18px;}',
      '.r2v-sec-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;}',
      '.r2v-h2{margin:0;font-size:17px;font-weight:700;color:var(--r2v-head);}',
      '.r2v-sec-meta{font-size:12.5px;color:var(--r2v-muted);}',
      '.r2v-num{font-variant-numeric:tabular-nums;}',
      '.r2v-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start;}',
      '.r2v-card{background:var(--r2v-surface);border-radius:12px;overflow:hidden;display:flex;flex-direction:column;transition:background-color 150ms ease;}',
      '.r2v-card.is-selected{background:var(--r2v-selected);}',
      '.r2v-card-featured{grid-column:1 / -1;display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,1fr);align-items:stretch;}',
      '.r2v-media{background:var(--r2v-bg);position:relative;overflow:hidden;aspect-ratio:16 / 10;}',
      '.r2v-card-featured .r2v-media{aspect-ratio:auto;min-height:240px;display:flex;align-items:center;justify-content:center;padding:8px;}',
      '.r2v-media img{width:100%;height:100%;display:block;object-fit:contain;}',
      '.r2v-media svg{width:100%;height:100%;display:block;object-fit:cover;}',
      '.r2v-card-body{padding:14px 16px;display:flex;flex-direction:column;gap:8px;min-width:0;}',
      '.r2v-card-kicker{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11.5px;color:var(--r2v-muted);}',
      '.r2v-tag{display:inline-flex;align-items:center;padding:2px 7px;border-radius:5px;background:var(--r2v-bg);color:var(--r2v-head);font-size:11px;font-weight:600;}',
      '.r2v-tag-blue{background:var(--r2v-accent-soft);color:var(--r2v-accent);}',
      '.r2v-card-title{margin:0;font-size:16px;font-weight:700;color:var(--r2v-head);line-height:1.35;}',
      '.r2v-card-featured .r2v-card-title{font-size:19px;}',
      '.r2v-card-desc{margin:0;font-size:13px;color:var(--r2v-ink);line-height:1.45;}',
      '.r2v-spec-row{display:flex;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--r2v-muted);font-variant-numeric:tabular-nums;min-width:0;overflow-wrap:anywhere;}',
      '.r2v-spec-row span{min-width:0;max-width:100%;overflow-wrap:anywhere;word-break:break-word;}',
      '.r2v-action-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-top:4px;margin-top:auto;}',
      '.r2v-details{margin-top:2px;font-size:12px;color:var(--r2v-muted);}',
      '.r2v-details summary{cursor:pointer;color:var(--r2v-ink);font-weight:500;padding:4px 0;list-style-position:inside;border:0;}',
      '.r2v-details-body{padding:6px 0 2px;display:flex;flex-direction:column;gap:3px;font-variant-numeric:tabular-nums;word-break:break-word;}',
      '.r2v-panel{background:var(--r2v-surface);border-radius:12px;padding:16px 18px;display:flex;flex-direction:column;gap:14px;min-width:0;overflow:hidden;}',
      '.r2v-strip{display:inline-flex;align-items:center;background:var(--r2v-bg);border-radius:9px;padding:3px;gap:2px;flex-wrap:wrap;max-width:100%;}',
      '.r2v-tab{min-height:32px;padding:0 12px;background:transparent;color:var(--r2v-muted);border-radius:6px;font-size:12.5px;}',
      '.r2v-tab:hover{background:var(--r2v-hover);color:var(--r2v-head);}',
      '.r2v-tab[aria-selected="true"],.r2v-tab.is-active{background:var(--r2v-selected);color:var(--r2v-head);font-weight:600;}',
      '.r2v-chart-box{width:100%;overflow:hidden;}',
      '.r2v-chart-box svg{width:100%;height:auto;display:block;}',
      '.r2v-hl-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;align-items:start;}',
      '.r2v-hl-btn{width:100%;background:var(--r2v-bg);color:var(--r2v-ink);border:0;border-radius:8px;padding:10px 12px;text-align:left;cursor:pointer;font-family:inherit;display:flex;flex-direction:column;gap:3px;}',
      '.r2v-hl-btn:hover{background:var(--r2v-hover);}',
      '.r2v-hl-btn.is-active{background:var(--r2v-selected);color:var(--r2v-head);}',
      '.r2v-hl-top{display:flex;justify-content:space-between;gap:8px;font-size:12px;font-weight:700;color:var(--r2v-head);font-variant-numeric:tabular-nums;}',
      '.r2v-hl-sub{font-size:12px;color:var(--r2v-muted);}',
      '.r2v-studio-split{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:16px;align-items:start;}',
      '.r2v-svg-stage{background:var(--r2v-bg);border-radius:10px;padding:10px;overflow:hidden;}',
      '.r2v-svg-stage svg{width:100%;height:auto;display:block;}',
      '.r2v-form-stack{display:flex;flex-direction:column;gap:12px;min-width:0;}',
      '.r2v-field{display:flex;flex-direction:column;gap:5px;min-width:0;}',
      '.r2v-queue-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:16px;align-items:start;min-width:0;}',
      '.r2v-inline-notice{padding:11px 13px;border-radius:8px;background:var(--r2v-bg);color:var(--r2v-ink);font-size:13px;line-height:1.45;min-width:0;overflow-wrap:anywhere;}',
      '.r2v-inline-notice code{word-break:break-all;}',
      '.r2v-inline-notice.is-danger{background:var(--r2v-danger-soft);color:var(--r2v-danger);}',
      '.r2v-inline-notice.is-accent{background:var(--r2v-accent-soft);color:var(--r2v-accent);}',
      '.r2v-job-list{display:flex;flex-direction:column;gap:8px;min-width:0;}',
      '.r2v-job-row{background:var(--r2v-bg);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;min-width:0;overflow-wrap:anywhere;}',
      '.r2v-job-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.r2v-empty{padding:22px 14px;text-align:center;font-size:13px;color:var(--r2v-muted);background:var(--r2v-bg);border-radius:8px;}',
      '.r2v-meter-track{height:6px;background:var(--r2v-selected);border-radius:4px;overflow:hidden;}',
      '.r2v-meter-fill{height:100%;background:var(--r2v-accent);border-radius:4px;}',
      '.r2v-drawer-backdrop{position:fixed;inset:0;background:rgba(17,19,21,0.42);z-index:80;display:flex;justify-content:flex-end;}',
      '.r2v-drawer-backdrop[hidden]{display:none;}',
      '.r2v-drawer{width:min(460px,100vw);height:100%;background:var(--r2v-bg);color:var(--r2v-ink);overflow-y:auto;padding:20px 20px 28px;display:flex;flex-direction:column;gap:14px;border-left:1px solid var(--r2v-line);}',
      '.r2v-drawer-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px solid var(--r2v-line);}',
      '.r2v-check-row{display:flex;align-items:center;gap:9px;padding:7px 9px;background:var(--r2v-surface);border-radius:7px;font-size:13px;color:var(--r2v-head);cursor:pointer;}',
      '.r2v-check-row input{width:16px;height:16px;accent-color:var(--r2v-accent);}',
      '.r2v-toast{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:var(--r2v-cta-bg);color:var(--r2v-cta-fg);padding:9px 16px;border-radius:8px;font-size:13px;font-weight:500;z-index:100;max-width:90vw;}',
      '.r2v-toast[hidden]{display:none;}',
      '@media (max-width:1040px){',
      '  .r2v-shell{grid-template-columns:1fr;}',
      '  .r2v-side{position:static;min-height:auto;max-height:none;overflow:visible;border-right:0;border-bottom:1px solid var(--r2v-line);padding:12px 16px;}',
      '  .r2v-nav{flex-direction:row;flex-wrap:wrap;}',
      '  .r2v-nav-btn{width:auto;}',
      '  .r2v-card-featured{grid-template-columns:1fr;}',
      '  .r2v-card-featured .r2v-media{aspect-ratio:16 / 10;min-height:auto;}',
      '  .r2v-studio-split,.r2v-queue-grid{grid-template-columns:1fr;}',
      '  .r2v-hl-grid{grid-template-columns:1fr;}',
      '}',
      '@media (max-width:720px){',
      '  .r2v-main{padding:14px 12px 44px;gap:20px;}',
      '  .r2v-panel{padding:12px;}',
      '  .r2v-grid{grid-template-columns:1fr;}',
      '  .r2v-btn,.r2v-nav-btn,.r2v-tab,.r2v-cta,.r2v-select{min-height:44px;}',
      '  .r2v-h1{font-size:20px;}',
      '  .r2v-sec-head{flex-direction:column;align-items:flex-start;gap:3px;}',
      '  .r2v-drawer{padding:16px 14px 24px;}',
      '}',
      '@media (prefers-reduced-motion:reduce){',
      '  .r2v-root *{transition:none !important;animation:none !important;scroll-behavior:auto !important;}',
      '}',
      '@media (forced-colors:active){',
      '  .r2v-btn,.r2v-cta,.r2v-tab,.r2v-nav-btn,.r2v-select{border:1px solid ButtonText;}',
      '  .r2v-card,.r2v-panel,.r2v-drawer{border:1px solid CanvasText;}',
      '}'
    ].join("\n");
    document.head.appendChild(style);
  }

  function downloadBlob(content, filename, mime) {
    if (typeof document === "undefined" || typeof Blob === "undefined") return false;
    var blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return true;
  }

  function exportSvgAsPng(svgString, filename, width, height, cb) {
    if (typeof document === "undefined" || typeof Image === "undefined") {
      if (cb) cb(new Error("Canvas not available"));
      return;
    }
    var w = width || 1280;
    var h = height || 800;
    var img = new Image();
    var svgDataUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgString);
    img.onload = function () {
      var canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
          if (blob) {
            downloadBlob(blob, filename, "image/png");
            if (cb) cb(null);
          } else if (cb) {
            cb(new Error("PNG encode failed"));
          }
        }, "image/png");
      } else {
        if (cb) cb(new Error("toBlob unsupported"));
      }
    };
    img.onerror = function () {
      if (cb) cb(new Error("SVG rasterize failed"));
    };
    img.src = svgDataUrl;
  }

  function copyText(text, onDone) {
    if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        if (onDone) onDone(true);
      }, function () {
        fallbackCopy(text, onDone);
      });
    } else {
      fallbackCopy(text, onDone);
    }
  }

  function fallbackCopy(text, onDone) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      if (onDone) onDone(true);
    } catch (e) {
      if (onDone) onDone(false);
    }
  }

  function mount(containerEl, opts) {
    if (!containerEl) throw new Error("mount() requires containerEl");
    injectStyles();

    var options = opts || {};
    var isFileProto = typeof location !== "undefined" && location.protocol === "file:";
    var apiBase = String(options.apiBase || "/api/v3/media");
    var catalog = (Array.isArray(options.catalog) && options.catalog.length > 0 ? options.catalog : DEFAULT_CATALOG).slice();
    var powerCards = (Array.isArray(options.powerCards) && options.powerCards.length > 0 ? options.powerCards : DEFAULT_POWER_CARDS).map(computeSixAxes);

    function detectHostTheme() {
      if (typeof document === "undefined") return "light";
      var docEl = document.documentElement;
      if (docEl && docEl.getAttribute) {
        var dt = docEl.getAttribute("data-theme");
        if (dt === "dark" || dt === "light") return dt;
      }
      var bodyEl = document.body;
      if (bodyEl && bodyEl.classList && (bodyEl.classList.contains("top8-dark-canvas") || bodyEl.classList.contains("dark"))) {
        return "dark";
      }
      return "light";
    }

    var state = {
      theme: (options.theme === "dark" || options.theme === "light") ? options.theme : detectHostTheme(),
      modeLabel: isFileProto ? "离线自包含 (file://)" : "本地自动探测",
      searchQuery: "",
      filter: "all",
      selectedSlug: catalog[0] ? catalog[0].slug : "",
      selectedHighlightRank: 1,
      selectedModelId: powerCards[0] ? powerCards[0].model_id : "GPT-6.3",
      tier: "l0",
      ticketId: "",
      idemKey: "",
      voice: "02-vivi",
      queueNotice: null,
      drawerOpen: false,
      drawerTargetJobId: null,
      drawerChecks: { f1: true, f2: true, f3: false, lufs: true, speed: true, noBan: true, noSlash: true },
      drawerNotes: "",
      lintInput: catalog[0] ? catalog[0].narration_draft : "",
      lastReceiptJson: "",
      qaBySlug: Object.create(null)
    };

    var queueCtrl = createQueueController({ maxJobs: 3, windowMs: 10 * 60 * 1000 });
    var chartResizeObs = null;
    var hostThemeObs = null;
    var toastTimer = null;
    var lastFocusBeforeDrawer = null;

    if (typeof MutationObserver === "function" && typeof document !== "undefined") {
      hostThemeObs = new MutationObserver(function () {
        var nextHostTheme = detectHostTheme();
        if (nextHostTheme !== state.theme) {
          state.theme = nextHostTheme;
          render();
        }
      });
      if (document.documentElement) {
        hostThemeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
      }
      if (document.body) {
        hostThemeObs.observe(document.body, { attributes: true, attributeFilter: ["data-theme", "class"] });
      }
    }

    var root = document.createElement("div");
    root.className = "r2v-root";
    root.setAttribute("data-theme", state.theme);
    containerEl.innerHTML = "";
    containerEl.appendChild(root);

    function showToast(msg) {
      var el = root.querySelector(".r2v-toast");
      if (!el) return;
      el.textContent = msg;
      el.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { el.hidden = true; }, 2400);
      if (options.onToast) options.onToast(msg);
    }

    function getSelectedItem() {
      for (var i = 0; i < catalog.length; i++) {
        if (catalog[i].slug === state.selectedSlug) return catalog[i];
      }
      return catalog[0] || null;
    }

    function getSelectedCard() {
      for (var i = 0; i < powerCards.length; i++) {
        if (powerCards[i].model_id === state.selectedModelId) return powerCards[i];
      }
      return powerCards[0];
    }

    function getFilteredCatalog() {
      var q = state.searchQuery.trim().toLowerCase();
      return catalog.filter(function (item) {
        var qaStatus = state.qaBySlug[item.slug] || item.qa_status || "qa_pending";
        if (state.filter === "deterministic_resim" && item.capture_mode !== "deterministic_resim") return false;
        if (state.filter === "lockstep_frame_stream" && item.capture_mode !== "lockstep_frame_stream") return false;
        if (state.filter === "approved" && qaStatus !== "approved") return false;
        if (!q) return true;
        var hay = [item.title_zh, item.archetype_zh, item.game_id, item.capture_mode, (item.matchup || []).join(" ")].join(" ").toLowerCase();
        return hay.indexOf(q) >= 0;
      });
    }

    function updateChartOnly() {
      var box = root.querySelector("#r2v-chart-box");
      var item = getSelectedItem();
      if (!box || !item) return;
      var width = box.clientWidth > 0 ? box.clientWidth : 680;
      box.innerHTML = renderTelemetryChartSvg(item, state.selectedHighlightRank, width, state.theme === "dark");
    }

    function bindChartObserver() {
      if (chartResizeObs) {
        chartResizeObs.disconnect();
        chartResizeObs = null;
      }
      var box = root.querySelector("#r2v-chart-box");
      if (!box || typeof ResizeObserver === "undefined") return;
      chartResizeObs = new ResizeObserver(function () {
        updateChartOnly();
      });
      chartResizeObs.observe(box);
    }

    function qaLabel(status) {
      if (status === "approved") return "✓ 已通过 QA";
      if (status === "rejected") return "已退回修订";
      return "待 S 级三帧 QA";
    }

    function renderGridHtml() {
      var items = getFilteredCatalog();
      if (items.length === 0) {
        return '<div class="r2v-empty">没有匹配当前检索条件的样片，点击左侧「全部样片」重置筛选。</div>';
      }
      return items.map(function (item, idx) {
        var featured = idx === 0 && items.length >= 3;
        var selected = item.slug === state.selectedSlug;
        var qaStatus = state.qaBySlug[item.slug] || item.qa_status || "qa_pending";
        var deepLink = buildDeepLink(item);
        var posterSrc = item.poster_data_url || item.poster_url || "";
        var mediaHtml = posterSrc
          ? '<img src="' + escAttr(posterSrc) + '" alt="' + escAttr(item.title_zh + " 成片封面预览") + '">'
          : renderPosterSvg(item, state.theme === "dark");
        var matchupText = (item.matchup || []).join(" vs ");
        var topHlCard = featured ? detectTopHighlights(item.events, { meta: { replay_capture_mode: item.capture_mode }, topK: 1 }).highlights[0] : null;
        var featCallout = "";
        if (featured && item.top_swing && item.top_swing.peak_tick != null) {
          var sd = Number(item.top_swing.signed_delta_win_prob != null ? item.top_swing.signed_delta_win_prob : item.top_swing.delta_win_prob || 0);
          var pctStr = (sd >= 0 ? "+" : "") + (sd * 100).toFixed(1) + "%";
          featCallout = '<div class="r2v-inline-notice"><strong>全轨迹最大转折 · ' + escHtml(item.top_swing.label_zh || "关键转折") + '</strong> <span class="r2v-num">(tick ' + escHtml(item.top_swing.peak_tick) + ' · Δwin ' + pctStr + ')</span>' + (topHlCard ? (' — ' + escHtml(topHlCard.thought_summary)) : '') + '</div>';
        } else if (topHlCard) {
          featCallout = '<div class="r2v-inline-notice"><strong>焦点波峰 · ' + escHtml(topHlCard.label_zh) + '</strong> <span class="r2v-num">(tick ' + topHlCard.tick + ' · Δwin ' + (topHlCard.delta_win_prob >= 0 ? "+" : "") + Math.round(topHlCard.delta_win_prob * 100) + '%)</span> — ' + escHtml(topHlCard.thought_summary) + '</div>';
        }

        return '<article class="r2v-card' + (featured ? " r2v-card-featured" : "") + (selected ? " is-selected" : "") + '" data-slug="' + escAttr(item.slug) + '">' +
          '<div class="r2v-media">' + mediaHtml + '</div>' +
          '<div class="r2v-card-body">' +
          '<div class="r2v-card-kicker">' +
          '<span class="r2v-tag">' + escHtml(item.archetype_zh) + '</span>' +
          '<span class="r2v-tag r2v-tag-blue">' + escHtml(item.capture_mode) + '</span>' +
          '<span class="r2v-tag">' + escHtml(qaLabel(qaStatus)) + '</span>' +
          '</div>' +
          '<h3 class="r2v-card-title">' + escHtml(item.title_zh) + '</h3>' +
          '<p class="r2v-card-desc">' + escHtml(item.summary_zh) + '</p>' +
          '<div class="r2v-spec-row">' +
          '<span>模型: ' + escHtml(matchupText) + '</span>' +
          '<span>60fps CFR bt709</span>' +
          '<span>' + (item.lufs != null ? item.lufs.toFixed(1) : "-16.0") + ' LUFS</span>' +
          '<span>' + Number(item.duration_s || 16).toFixed(1) + 's</span>' +
          '</div>' +
          featCallout +
          '<div class="r2v-action-row">' +
          '<button type="button" class="r2v-btn r2v-btn-soft" data-action="select-pulse" data-slug="' + escAttr(item.slug) + '">高光脉搏</button>' +
          (item.video_url
            ? '<a class="r2v-btn" href="' + escAttr(item.video_url) + '" target="_blank" rel="noopener">观看 60fps MP4</a>'
            : '') +
          '<button type="button" class="r2v-btn" data-action="copy-link" data-link="' + escAttr(deepLink) + '">复制链接</button>' +
          '<button type="button" class="r2v-btn" data-action="open-card" data-model="' + escAttr(item.primary_model || "Qwen4-Max") + '">战力卡</button>' +
          '<button type="button" class="r2v-btn" data-action="open-qa" data-slug="' + escAttr(item.slug) + '">QA 抽屉</button>' +
          '</div>' +
          '<details class="r2v-details">' +
          '<summary>技术回执与溯源</summary>' +
          '<div class="r2v-details-body">' +
          '<span>溯源轨迹: ' + escHtml(item.source_trace) + '</span>' +
          (item.source_sha256 ? '<span>SHA-256: ' + escHtml(String(item.source_sha256).slice(0, 16)) + '…</span>' : '') +
          '<span>深链参数: ' + escHtml(deepLink) + '</span>' +
          '<span>配音音色: Doubao 3.0 · ' + escHtml(item.voice || "02-vivi") + ' · ' + Number(item.atempo || 1.0).toFixed(2) + 'x</span>' +
          '<span>采帧策略: ' + escHtml(item.capture_reason) + '</span>' +
          '</div>' +
          '</details>' +
          '</div>' +
          '</article>';
      }).join("");
    }

    function renderPulseSectionHtml() {
      var item = getSelectedItem();
      if (!item) return "";
      var hlRes = detectTopHighlights(item.events, { meta: { replay_capture_mode: item.capture_mode }, topK: 3 });
      var activeHl = hlRes.highlights.filter(function (h) { return h.rank === state.selectedHighlightRank; })[0] || hlRes.highlights[0];

      var buttonsHtml = hlRes.highlights.map(function (hl) {
        var active = activeHl && hl.rank === activeHl.rank;
        var deltaPct = Math.round(hl.delta_win_prob * 100);
        return '<button type="button" class="r2v-hl-btn' + (active ? " is-active" : "") + '" data-action="pick-hl" data-rank="' + hl.rank + '">' +
          '<div class="r2v-hl-top"><span>H' + hl.rank + ' · ' + escHtml(hl.label_zh) + '</span><span>Δwin ' + (deltaPct >= 0 ? "+" : "") + deltaPct + '%</span></div>' +
          '<div class="r2v-hl-sub r2v-num">tick ' + hl.tick + ' · ' + (hl.window_ms[0] / 1000).toFixed(1) + 's–' + (hl.window_ms[1] / 1000).toFixed(1) + 's · 险情 ' + Math.round(hl.danger_index * 100) + '%</div>' +
          '</button>';
      }).join("");

      return '<div class="r2v-panel">' +
        '<div class="r2v-sec-head">' +
        '<div><strong>' + escHtml(item.title_zh) + '</strong> <span class="r2v-sec-meta">· ' + escHtml(hlRes.capture_mode) + ' · ' + escHtml(hlRes.capture_reason) + '</span></div>' +
        '<div class="r2v-sec-meta">蓝线 win_prob · 红虚线 danger_index · 灰虚线 score_norm</div>' +
        '</div>' +
        '<div class="r2v-chart-box" id="r2v-chart-box"></div>' +
        '<div class="r2v-hl-grid">' + buttonsHtml + '</div>' +
        (activeHl
          ? '<div class="r2v-inline-notice">当前焦点 <strong>H' + activeHl.rank + ' ' + escHtml(activeHl.label_zh) + '</strong>（' + escHtml(activeHl.seat_id) + '）：' +
            '<code>' + escHtml(activeHl.action) + '</code> — ' + escHtml(activeHl.thought_summary) + '</div>'
          : '') +
        '</div>';
    }

    function renderCardStudioHtml() {
      var card = getSelectedCard();
      var item = getSelectedItem();
      var deepLink = item ? buildDeepLink(item) : "";
      var svgStr = renderArenaPowerCardSvg(card, {
        theme: state.theme,
        matchContext: item ? (item.title_zh + " · " + (item.matchup || []).slice(0, 2).join(" vs ")) : "",
        deepLink: deepLink
      });
      var modelOpts = powerCards.map(function (c) {
        return '<option value="' + escAttr(c.model_id) + '"' + (c.model_id === card.model_id ? " selected" : "") + '>' +
          escHtml(c.display_name) + ' · Power ' + c.power_score.toFixed(1) + ' (' + escHtml(c.archetype_zh) + ')</option>';
      }).join("");

      return '<div class="r2v-panel">' +
        '<div class="r2v-studio-split">' +
        '<div class="r2v-svg-stage" id="r2v-svg-stage">' + svgStr + '</div>' +
        '<div class="r2v-form-stack">' +
        '<div class="r2v-field">' +
        '<label class="r2v-label" for="r2v-model-select">选择官方基准模型（实时生成 $0 客户端 SVG）</label>' +
        '<select id="r2v-model-select" class="r2v-select">' + modelOpts + '</select>' +
        '</div>' +
        '<div class="r2v-inline-notice">数据来源：真实排行榜去氪金六维百分位（不含总花费、总 Token 或充值权重）。缺失维度诚实标为「暂无数据」。</div>' +
        '<div class="r2v-action-row">' +
        '<button type="button" class="r2v-cta" data-action="dl-svg">下载 SVG</button>' +
        '<button type="button" class="r2v-btn r2v-btn-soft" data-action="dl-png">导出 PNG</button>' +
        '<button type="button" class="r2v-btn" data-action="copy-svg">复制 SVG</button>' +
        '</div>' +
        '<div class="r2v-spec-row">' +
        '<span>综合分 ' + card.power_score.toFixed(1) + '</span>' +
        '<span>' + (card.elo != null ? ("Elo " + card.elo.toFixed(1)) : "Elo 未知") + '</span>' +
        '<span>胜率 ' + (card.win_rate != null ? ((card.win_rate * 100).toFixed(1) + "%") : "-") + '</span>' +
        '<span>服务端 CPU 成本: $0</span>' +
        '</div>' +
        '</div>' +
        '</div>' +
        '</div>';
    }

    function renderQueueHtml() {
      var qState = queueCtrl.getState();
      var pctUsed = Math.round(((qState.rateLimitMax - qState.rateLimitRemaining) / qState.rateLimitMax) * 100);
      var item = getSelectedItem();
      var voiceOpts = ALLOWED_VOICES.map(function (v) {
        return '<option value="' + escAttr(v.id) + '"' + (v.id === state.voice ? " selected" : "") + '>' + escHtml(v.label) + '</option>';
      }).join("");

      var isPaid = state.tier === "l2_paid";
      var jobsHtml = qState.jobs.length === 0
        ? '<div class="r2v-empty">当前队列为空。L0 / 免费 / BYOK 请使用上方 $0 SVG 战力卡；切换 L2 付费工单可测试 15s MP4 导出与 3/10min 限流。</div>'
        : qState.jobs.map(function (job) {
            return '<div class="r2v-job-row">' +
              '<div class="r2v-job-head">' +
              '<strong>' + escHtml(job.title_zh) + '</strong>' +
              '<span class="r2v-tag">' + escHtml(job.status) + '</span>' +
              '</div>' +
              '<div class="r2v-spec-row">' +
              '<span>' + escHtml(job.job_id) + '</span>' +
              '<span>15s · 60fps bt709</span>' +
              '<span>Doubao ' + escHtml(job.voice) + '</span>' +
              '<span>' + escHtml(job.deep_link) + '</span>' +
              '</div>' +
              '<div class="r2v-action-row">' +
              '<button type="button" class="r2v-btn r2v-btn-soft" data-action="job-qa" data-job-id="' + escAttr(job.job_id) + '">打开三帧 QA</button>' +
              (job.status !== "cancelled"
                ? '<button type="button" class="r2v-btn r2v-btn-danger" data-action="cancel-job" data-job-id="' + escAttr(job.job_id) + '">取消任务</button>'
                : '') +
              '</div>' +
              '</div>';
          }).join("");

      return '<div class="r2v-panel">' +
        '<div class="r2v-queue-grid">' +
        '<div class="r2v-form-stack">' +
        '<div class="r2v-strip" role="tablist" aria-label="导出计费档位">' +
        '<button type="button" role="tab" class="r2v-tab' + (state.tier === "l0" ? " is-active" : "") + '" aria-selected="' + (state.tier === "l0") + '" data-action="set-tier" data-tier="l0">L0 免费</button>' +
        '<button type="button" role="tab" class="r2v-tab' + (state.tier === "byok" ? " is-active" : "") + '" aria-selected="' + (state.tier === "byok") + '" data-action="set-tier" data-tier="byok">BYOK 自带密钥</button>' +
        '<button type="button" role="tab" class="r2v-tab' + (state.tier === "l2_paid" ? " is-active" : "") + '" aria-selected="' + (state.tier === "l2_paid") + '" data-action="set-tier" data-tier="l2_paid">L2 付费工单</button>' +
        '</div>' +
        (!isPaid
          ? '<div class="r2v-inline-notice is-accent">当前选择 <strong>' + (state.tier === "l0" ? "L0 免费" : "BYOK") + '</strong>：不会提交虚假服务端 MP4 队列。系统直接引导使用上方 <strong>$0 服务端算力六维 SVG 战力卡</strong>，确保免费用户零等待零成本。</div>' +
            '<div class="r2v-action-row"><button type="button" class="r2v-cta" data-action="jump-studio">前往战力卡工坊</button><button type="button" class="r2v-btn" data-action="try-enqueue">验证限流/拦截</button></div>'
          : '<div class="r2v-field">' +
            '<label class="r2v-label" for="r2v-ticket-input">L2 付费工单号（演示可填任意票号，如 TICKET-2026）</label>' +
            '<input id="r2v-ticket-input" class="r2v-input" type="text" value="' + escAttr(state.ticketId) + '" placeholder="TICKET-2026-001">' +
            '</div>' +
            '<div class="r2v-field">' +
            '<label class="r2v-label" for="r2v-voice-select">配音音色（Doubao 3.0 原速 1.0x，已永久禁用 03-yunzhou）</label>' +
            '<select id="r2v-voice-select" class="r2v-select">' + voiceOpts + '</select>' +
            '</div>' +
            '<div class="r2v-field">' +
            '<label class="r2v-label" for="r2v-idem-input">幂等键（可选，重复提交返回同一任务）</label>' +
            '<input id="r2v-idem-input" class="r2v-input" type="text" value="' + escAttr(state.idemKey) + '" placeholder="export-demo-key">' +
            '</div>' +
            '<div class="r2v-action-row">' +
            '<button type="button" class="r2v-cta" data-action="try-enqueue">提交 15s MP4 导出工单</button>' +
            '<span class="r2v-sec-meta r2v-num">当前目标：' + escHtml(item ? item.slug : "-") + '</span>' +
            '</div>') +
        (state.queueNotice
          ? '<div class="r2v-inline-notice' + (state.queueNotice.danger ? " is-danger" : "") + '">' + escHtml(state.queueNotice.text) + '</div>'
          : '') +
        '</div>' +
        '<div class="r2v-form-stack">' +
        '<div class="r2v-sec-head">' +
        '<strong>导出限流与任务状态</strong>' +
        '<span class="r2v-sec-meta r2v-num">已用 ' + (qState.rateLimitMax - qState.rateLimitRemaining) + ' / ' + qState.rateLimitMax + ' 次 · 10 分钟窗口</span>' +
        '</div>' +
        '<div class="r2v-meter-track" aria-hidden="true"><div class="r2v-meter-fill" style="width:' + pctUsed + '%"></div></div>' +
        '<div class="r2v-job-list">' + jobsHtml + '</div>' +
        '</div>' +
        '</div>' +
        '</div>';
    }

    function renderDrawerHtml() {
      var item = getSelectedItem();
      var lint = lintCopy({ narrationText: state.lintInput, voice: state.voice, durationSec: 16 });
      var ts = item && Array.isArray(item.keyframes_s) ? item.keyframes_s : [2.2, 8.2, 14.0];
      var contactSrc = item ? (item.contact_sheet_data_url || item.contact_sheet_url || "") : "";
      var drawerPosterSrc = item ? (item.poster_data_url || item.poster_url || "") : "";
      var videoHtml = item && item.video_url
        ? '<video controls preload="metadata" playsinline src="' + escAttr(item.video_url) + '"' + (drawerPosterSrc ? (' poster="' + escAttr(drawerPosterSrc) + '"') : '') + ' style="width:100%;max-height:360px;border-radius:8px;background:#111315;display:block;"></video>'
        : "";
      var previewHtml = videoHtml + (contactSrc
        ? '<img src="' + escAttr(contactSrc) + '" alt="S 级三帧联系表预览" style="width:100%;height:auto;border-radius:8px;display:block;">'
        : (drawerPosterSrc
          ? '<img src="' + escAttr(drawerPosterSrc) + '" alt="封面关键帧预览" style="width:100%;height:auto;border-radius:8px;display:block;">'
          : '<div class="r2v-svg-stage">' + (item ? renderPosterSvg(item, state.theme === "dark") : "") + '</div>'));

      var lintStatusHtml = lint.ok
        ? '<div class="r2v-inline-notice is-accent">✓ 文案合规 · ' + lint.char_count + ' / ' + lint.char_limit + ' 字 (16s · 1.0x 原速)' +
          (lint.warnings.length ? (" · 提示：" + escHtml(lint.warnings.join("；"))) : "") + '</div>'
        : '<div class="r2v-inline-notice is-danger">拦截 ' + lint.violations.length + ' 项：' + escHtml(lint.violations.join("；")) + '</div>';

      return '<div class="r2v-drawer-backdrop" id="r2v-drawer-backdrop"' + (state.drawerOpen ? "" : " hidden") + '>' +
        '<aside class="r2v-drawer" role="dialog" aria-modal="true" aria-labelledby="r2v-drawer-title">' +
        '<div class="r2v-drawer-head">' +
        '<h2 class="r2v-h2" id="r2v-drawer-title">S 级三帧 QA 抽屉</h2>' +
        '<button type="button" class="r2v-btn r2v-btn-soft" data-action="close-qa" aria-label="关闭 QA 抽屉">关闭 Esc</button>' +
        '</div>' +
        '<div class="r2v-sec-meta">对象：' + escHtml(state.drawerTargetJobId || (item ? item.title_zh : "-")) + '</div>' +
        previewHtml +
        '<div class="r2v-form-stack">' +
        '<div class="r2v-label">1. 三关键帧实图核检</div>' +
        '<label class="r2v-check-row"><input type="checkbox" data-check="f1"' + (state.drawerChecks.f1 ? " checked" : "") + '><span class="r2v-num">帧 1 · ' + ts[0].toFixed(1) + 's · 首屏清晰无黑帧</span></label>' +
        '<label class="r2v-check-row"><input type="checkbox" data-check="f2"' + (state.drawerChecks.f2 ? " checked" : "") + '><span class="r2v-num">帧 2 · ' + ts[1].toFixed(1) + 's · 高光曲线与官方模型名可读</span></label>' +
        '<label class="r2v-check-row"><input type="checkbox" data-check="f3"' + (state.drawerChecks.f3 ? " checked" : "") + '><span class="r2v-num">帧 3 · ' + ts[2].toFixed(1) + 's · 尾卡六维雷达无禁色</span></label>' +
        '<div class="r2v-label">2. 音频单轨规范</div>' +
        '<label class="r2v-check-row"><input type="checkbox" data-check="lufs"' + (state.drawerChecks.lufs ? " checked" : "") + '><span>单轨立体声 AAC · -16.0 LUFS 达标</span></label>' +
        '<label class="r2v-check-row"><input type="checkbox" data-check="speed"' + (state.drawerChecks.speed ? " checked" : "") + '><span>1.0x Doubao 3.0 原速（无加速压缩）</span></label>' +
        '<label class="r2v-check-row"><input type="checkbox" data-check="noBan"' + (state.drawerChecks.noBan ? " checked" : "") + '><span>03-yunzhou 已永久禁用（未命中）</span></label>' +
        '<label class="r2v-check-row"><input type="checkbox" data-check="noSlash"' + (state.drawerChecks.noSlash ? " checked" : "") + '><span>无斜杠 / 点 / 下划线机械朗读</span></label>' +
        '</div>' +
        '<div class="r2v-field">' +
        '<label class="r2v-label" for="r2v-lint-input">3. 实时文案与禁词扫描（≤ 42 字 / 16s）</label>' +
        '<textarea id="r2v-lint-input" class="r2v-textarea">' + escHtml(state.lintInput) + '</textarea>' +
        '<div id="r2v-lint-result">' + lintStatusHtml + '</div>' +
        '</div>' +
        '<div class="r2v-field">' +
        '<label class="r2v-label" for="r2v-qa-notes">QA 备注（将写入导出回执 JSON）</label>' +
        '<input id="r2v-qa-notes" class="r2v-input" type="text" value="' + escAttr(state.drawerNotes) + '" placeholder="记录抽检结论或待修正项">' +
        '</div>' +
        '<div class="r2v-action-row">' +
        '<button type="button" class="r2v-cta" data-action="qa-approve">通过并导出回执</button>' +
        '<button type="button" class="r2v-btn r2v-btn-danger" data-action="qa-reject">退回修订</button>' +
        '</div>' +
        (state.lastReceiptJson
          ? '<div class="r2v-inline-notice">最近回执已生成并触发 JSON 下载。</div>'
          : '') +
        '</aside>' +
        '</div>';
    }

    function render() {
      root.setAttribute("data-theme", state.theme);
      root.innerHTML =
        '<div class="r2v-shell">' +
        '<aside class="r2v-side" aria-label="回放工坊导航">' +
        '<div class="r2v-brand">' +
        '<div class="r2v-brand-kicker">MotionArena M3</div>' +
        '<div class="r2v-brand-title">零胶水回放成片台</div>' +
        '</div>' +
        '<div class="r2v-search-wrap">' +
        '<label class="r2v-label" for="r2v-search-input">搜索样片或模型</label>' +
        '<input id="r2v-search-input" class="r2v-input" type="search" value="' + escAttr(state.searchQuery) + '" placeholder="游戏、模型或采帧模式...">' +
        '</div>' +
        '<nav class="r2v-nav" aria-label="采帧筛选">' +
        '<div class="r2v-nav-group-label">双轨筛选</div>' +
        '<button type="button" class="r2v-nav-btn' + (state.filter === "all" ? " is-active" : "") + '" aria-pressed="' + (state.filter === "all") + '" data-action="filter" data-filter="all">全部样片 (' + catalog.length + ')</button>' +
        '<button type="button" class="r2v-nav-btn' + (state.filter === "deterministic_resim" ? " is-active" : "") + '" aria-pressed="' + (state.filter === "deterministic_resim") + '" data-action="filter" data-filter="deterministic_resim">确定性重放</button>' +
        '<button type="button" class="r2v-nav-btn' + (state.filter === "lockstep_frame_stream" ? " is-active" : "") + '" aria-pressed="' + (state.filter === "lockstep_frame_stream") + '" data-action="filter" data-filter="lockstep_frame_stream">锁步帧流</button>' +
        '<button type="button" class="r2v-nav-btn' + (state.filter === "approved" ? " is-active" : "") + '" aria-pressed="' + (state.filter === "approved") + '" data-action="filter" data-filter="approved">已通过 QA</button>' +
        '</nav>' +
        '<nav class="r2v-nav" aria-label="工作区定位">' +
        '<div class="r2v-nav-group-label">工作区</div>' +
        '<button type="button" class="r2v-nav-btn" data-action="scroll" data-target="sec-showcase">五类样片展厅</button>' +
        '<button type="button" class="r2v-nav-btn" data-action="scroll" data-target="sec-pulse">遥测高光脉搏</button>' +
        '<button type="button" class="r2v-nav-btn" data-action="scroll" data-target="sec-studio">六维战力卡工坊</button>' +
        '<button type="button" class="r2v-nav-btn" data-action="scroll" data-target="sec-queue">L2 导出限流队列</button>' +
        '<button type="button" class="r2v-nav-btn" data-action="open-qa" data-slug="' + escAttr(state.selectedSlug) + '">S 级三帧 QA 抽屉</button>' +
        '</nav>' +
        '<div class="r2v-side-foot">' +
        '<button type="button" class="r2v-btn r2v-btn-soft" data-action="toggle-theme" style="width:100%;">' + (state.theme === "light" ? "切换深色 Carbon" : "切换浅色 Codex 灰") + '</button>' +
        '<div class="r2v-mode-note">' + escHtml(state.modeLabel) + ' · v' + VERSION + '</div>' +
        '</div>' +
        '</aside>' +
        '<main class="r2v-main">' +
        '<header class="r2v-top">' +
        '<div>' +
        '<h1 class="r2v-h1">回放成片与六维战力卡工作台</h1>' +
        '<p class="r2v-sub">基于 match_replay.v2 零胶水驱动 · 60fps CFR bt709 · 单轨 -16.0 LUFS · 客户端 $0 SVG 战力卡</p>' +
        '</div>' +
        '<div class="r2v-top-actions">' +
        '<button type="button" class="r2v-btn r2v-btn-soft" data-action="open-qa" data-slug="' + escAttr(state.selectedSlug) + '">打开 QA 抽屉</button>' +
        '<button type="button" class="r2v-cta" data-action="jump-studio">生成战力卡</button>' +
        '</div>' +
        '</header>' +
        '<section class="r2v-section" id="sec-showcase">' +
        '<div class="r2v-sec-head">' +
        '<h2 class="r2v-h2">五类正交游戏样片（1 + 2×2 无孤卡）</h2>' +
        '<span class="r2v-sec-meta r2v-num">' + getFilteredCatalog().length + ' 部样片 · 双轨采帧</span>' +
        '</div>' +
        '<div class="r2v-grid" id="r2v-grid">' + renderGridHtml() + '</div>' +
        '</section>' +
        '<section class="r2v-section" id="sec-pulse">' +
        '<div class="r2v-sec-head">' +
        '<h2 class="r2v-h2">Telemetry Pulse 高光窗口与曲线</h2>' +
        '<span class="r2v-sec-meta">点击 H1–H3 切换聚焦波峰，缩放窗口同步重绘</span>' +
        '</div>' +
        '<div id="r2v-pulse-wrap">' + renderPulseSectionHtml() + '</div>' +
        '</section>' +
        '<section class="r2v-section" id="sec-studio">' +
        '<div class="r2v-sec-head">' +
        '<h2 class="r2v-h2">$0 算力客户端六维战力卡工坊</h2>' +
        '<span class="r2v-sec-meta">纯 SVG 实时渲染 · 一键导出 SVG / PNG</span>' +
        '</div>' +
        '<div id="r2v-studio-wrap">' + renderCardStudioHtml() + '</div>' +
        '</section>' +
        '<section class="r2v-section" id="sec-queue">' +
        '<div class="r2v-sec-head">' +
        '<h2 class="r2v-h2">L2 付费 15s MP4 导出队列</h2>' +
        '<span class="r2v-sec-meta">免费/BYOK 自动分流 $0 战力卡 · 限流 3 次 / 10 分钟</span>' +
        '</div>' +
        '<div id="r2v-queue-wrap">' + renderQueueHtml() + '</div>' +
        '</section>' +
        '</main>' +
        '</div>' +
        renderDrawerHtml() +
        '<div class="r2v-toast" role="status" aria-live="polite" hidden></div>';

      updateChartOnly();
      bindChartObserver();
    }

    function openDrawer(slug, jobId) {
      lastFocusBeforeDrawer = document.activeElement;
      if (slug) {
        state.selectedSlug = slug;
        var it = getSelectedItem();
        if (it && !jobId) state.lintInput = it.narration_draft || "";
      }
      state.drawerTargetJobId = jobId || null;
      state.drawerOpen = true;
      render();
      var closeBtn = root.querySelector('[data-action="close-qa"]');
      if (closeBtn) closeBtn.focus();
    }

    function closeDrawer() {
      state.drawerOpen = false;
      state.drawerTargetJobId = null;
      var bd = root.querySelector("#r2v-drawer-backdrop");
      if (bd) bd.hidden = true;
      if (lastFocusBeforeDrawer && typeof lastFocusBeforeDrawer.focus === "function") {
        lastFocusBeforeDrawer.focus();
      }
    }

    function handleQaVerdict(verdict) {
      var item = getSelectedItem();
      var ts = item && Array.isArray(item.keyframes_s) ? item.keyframes_s : [2.2, 8.2, 14.0];
      var visualChecked = state.drawerChecks.f1 && state.drawerChecks.f2 && state.drawerChecks.f3;
      var audioChecked = state.drawerChecks.lufs && state.drawerChecks.speed && state.drawerChecks.noBan && state.drawerChecks.noSlash;
      var lint = lintCopy({ narrationText: state.lintInput, voice: state.voice, durationSec: 16 });
      var receipt = {
        schema: "motionarena.qa_receipt.v3",
        target: state.drawerTargetJobId || (item ? item.slug : "unknown"),
        timestamps_s: ts,
        visual_checked: visualChecked,
        audio_checked: audioChecked,
        copy_checked: lint.ok,
        gate_status: verdict,
        notes: state.drawerNotes,
        decided_at: new Date().toISOString()
      };
      if (state.drawerTargetJobId) {
        queueCtrl.submitQa(state.drawerTargetJobId, {
          timestamps_s: ts,
          visual_checked: visualChecked,
          audio_checked: audioChecked,
          copy_checked: lint.ok,
          verdict: verdict,
          notes: state.drawerNotes
        });
      } else if (item) {
        state.qaBySlug[item.slug] = verdict;
      }
      var json = JSON.stringify(receipt, null, 2);
      state.lastReceiptJson = json;
      downloadBlob(json, "qa-receipt-" + receipt.target + ".json", "application/json");
      render();
      showToast(verdict === "approved" ? "已通过 QA 并导出回执 JSON" : "已退回修订并导出回执 JSON");
    }

    root.addEventListener("input", function (ev) {
      var t = ev.target;
      if (t.id === "r2v-search-input") {
        state.searchQuery = t.value;
        var grid = root.querySelector("#r2v-grid");
        if (grid) grid.innerHTML = renderGridHtml();
      } else if (t.id === "r2v-ticket-input") {
        state.ticketId = t.value;
      } else if (t.id === "r2v-idem-input") {
        state.idemKey = t.value;
      } else if (t.id === "r2v-qa-notes") {
        state.drawerNotes = t.value;
      } else if (t.id === "r2v-lint-input") {
        state.lintInput = t.value;
        var box = root.querySelector("#r2v-lint-result");
        if (box) {
          var lint = lintCopy({ narrationText: state.lintInput, voice: state.voice, durationSec: 16 });
          box.innerHTML = lint.ok
            ? '<div class="r2v-inline-notice is-accent">✓ 文案合规 · ' + lint.char_count + ' / ' + lint.char_limit + ' 字 (16s · 1.0x 原速)' +
              (lint.warnings.length ? (" · 提示：" + escHtml(lint.warnings.join("；"))) : "") + '</div>'
            : '<div class="r2v-inline-notice is-danger">拦截 ' + lint.violations.length + ' 项：' + escHtml(lint.violations.join("；")) + '</div>';
        }
      }
    });

    root.addEventListener("change", function (ev) {
      var t = ev.target;
      if (t.id === "r2v-model-select") {
        state.selectedModelId = t.value;
        var wrap = root.querySelector("#r2v-studio-wrap");
        if (wrap) wrap.innerHTML = renderCardStudioHtml();
      } else if (t.id === "r2v-voice-select") {
        state.voice = t.value;
      } else if (t.dataset && t.dataset.check) {
        state.drawerChecks[t.dataset.check] = t.checked;
      }
    });

    root.addEventListener("click", function (ev) {
      var bd = ev.target.id === "r2v-drawer-backdrop";
      if (bd) { closeDrawer(); return; }
      var btn = ev.target.closest("[data-action]");
      if (!btn) return;
      var action = btn.dataset.action;

      if (action === "filter") {
        state.filter = btn.dataset.filter;
        render();
      } else if (action === "scroll") {
        var sec = root.querySelector("#" + btn.dataset.target);
        if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (action === "toggle-theme") {
        state.theme = state.theme === "light" ? "dark" : "light";
        if (options.onThemeChange) options.onThemeChange(state.theme);
        render();
      } else if (action === "select-pulse") {
        state.selectedSlug = btn.dataset.slug;
        state.selectedHighlightRank = 1;
        var item = getSelectedItem();
        if (item) state.lintInput = item.narration_draft || "";
        render();
        var pulse = root.querySelector("#sec-pulse");
        if (pulse && pulse.scrollIntoView) pulse.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (action === "pick-hl") {
        state.selectedHighlightRank = Number(btn.dataset.rank || 1);
        var pWrap = root.querySelector("#r2v-pulse-wrap");
        if (pWrap) pWrap.innerHTML = renderPulseSectionHtml();
        updateChartOnly();
        bindChartObserver();
      } else if (action === "copy-link") {
        var link = btn.dataset.link;
        copyText(link, function (ok) {
          showToast(ok ? ("已复制深链：" + link) : "复制失败，请手动选中深链");
          if (options.onCopyDeepLink) options.onCopyDeepLink(link);
        });
      } else if (action === "open-card") {
        var mid = btn.dataset.model;
        for (var i = 0; i < powerCards.length; i++) {
          if (powerCards[i].model_id === mid) {
            state.selectedModelId = mid;
            break;
          }
        }
        render();
        var st = root.querySelector("#sec-studio");
        if (st && st.scrollIntoView) st.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (action === "jump-studio") {
        var st2 = root.querySelector("#sec-studio");
        if (st2 && st2.scrollIntoView) st2.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (action === "open-qa") {
        openDrawer(btn.dataset.slug, null);
      } else if (action === "job-qa") {
        openDrawer(state.selectedSlug, btn.dataset.jobId);
      } else if (action === "close-qa") {
        closeDrawer();
      } else if (action === "qa-approve") {
        handleQaVerdict("approved");
      } else if (action === "qa-reject") {
        handleQaVerdict("rejected");
      } else if (action === "dl-svg") {
        var card = getSelectedCard();
        var itSvg = getSelectedItem();
        var svg = renderArenaPowerCardSvg(card, {
          theme: state.theme,
          matchContext: itSvg ? itSvg.title_zh : "",
          deepLink: itSvg ? buildDeepLink(itSvg) : ""
        });
        downloadBlob(svg, "arena-power-" + card.model_id.replace(/[^a-z0-9]+/gi, "-").toLowerCase() + ".svg", "image/svg+xml;charset=utf-8");
        showToast("已导出 SVG 战力卡 ($0 服务端算力)");
      } else if (action === "dl-png") {
        var cardPng = getSelectedCard();
        var itPng = getSelectedItem();
        var svgPng = renderArenaPowerCardSvg(cardPng, {
          theme: state.theme,
          matchContext: itPng ? itPng.title_zh : "",
          deepLink: itPng ? buildDeepLink(itPng) : ""
        });
        exportSvgAsPng(svgPng, "arena-power-" + cardPng.model_id.replace(/[^a-z0-9]+/gi, "-").toLowerCase() + ".png", 1280, 800, function (err) {
          showToast(err ? "PNG 导出受限，请优先下载 SVG" : "已导出 PNG 战力卡 (1280×800)");
        });
      } else if (action === "copy-svg") {
        var cardCp = getSelectedCard();
        var svgCp = renderArenaPowerCardSvg(cardCp, { theme: state.theme });
        copyText(svgCp, function (ok) {
          showToast(ok ? "已复制 SVG 源码" : "复制失败");
        });
      } else if (action === "set-tier") {
        state.tier = btn.dataset.tier;
        state.queueNotice = null;
        var qWrap = root.querySelector("#r2v-queue-wrap");
        if (qWrap) qWrap.innerHTML = renderQueueHtml();
      } else if (action === "try-enqueue") {
        var activeItem = getSelectedItem();
        var res = queueCtrl.enqueue({
          tier: state.tier,
          ticket_id: state.ticketId,
          idempotency_key: state.idemKey,
          voice: state.voice,
          slug: activeItem ? activeItem.slug : "arena-replay",
          title_zh: activeItem ? activeItem.title_zh : "Replay Export",
          game_id: activeItem ? activeItem.game_id : "arena_match",
          seed: activeItem ? activeItem.seed : 20261226,
          capture_mode: activeItem ? activeItem.capture_mode : "deterministic_resim"
        });
        if (!res.ok) {
          state.queueNotice = { danger: res.status === 429 || res.status === 403, text: "HTTP " + res.status + " · " + res.message };
        } else {
          state.queueNotice = { danger: false, text: res.deduplicated ? ("命中幂等去重，返回既有任务 " + res.job.job_id) : ("已入队：" + res.job.job_id + " · 待 S 级三帧 QA") };
        }
        var qWrap2 = root.querySelector("#r2v-queue-wrap");
        if (qWrap2) qWrap2.innerHTML = renderQueueHtml();
      } else if (action === "cancel-job") {
        queueCtrl.cancelJob(btn.dataset.jobId);
        state.queueNotice = { danger: false, text: "已取消任务 " + btn.dataset.jobId };
        var qWrap3 = root.querySelector("#r2v-queue-wrap");
        if (qWrap3) qWrap3.innerHTML = renderQueueHtml();
      }
    });

    function onKeydown(ev) {
      if (ev.key === "Escape" && state.drawerOpen) {
        closeDrawer();
      }
    }
    if (typeof document !== "undefined") {
      document.addEventListener("keydown", onKeydown);
    }

    // Attempt live upgrade cleanly ONLY when served over HTTP(S) and mode !== "offline".
    if (!isFileProto && options.mode !== "offline" && typeof fetch === "function") {
      var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 1800) : null;
      fetch(apiBase + "/health", ctrl ? { signal: ctrl.signal } : {})
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (health) {
          if (timer) clearTimeout(timer);
          if (!health) return;
          state.modeLabel = "实时接口 (/api/v3/media)";
          return fetch(apiBase + "/catalog").then(function (cr) { return cr.ok ? cr.json() : null; });
        })
        .then(function (catData) {
          var liveItems = (catData && Array.isArray(catData.items) && catData.items.length > 0)
            ? catData.items
            : (catData && Array.isArray(catData.videos) && catData.videos.length > 0 ? catData.videos : null);
          if (liveItems) {
            var baseBySlug = {};
            for (var bi = 0; bi < catalog.length; bi++) {
              baseBySlug[catalog[bi].slug] = catalog[bi];
            }
            catalog = liveItems.map(function (live) {
              var base = baseBySlug[live.slug] || {};
              var qaObj = live.qa_state && typeof live.qa_state === "object" ? live.qa_state : null;
              var resolvedQa = (qaObj && (qaObj.gate_status === "approved" || qaObj.gate_status === "passed" || (qaObj.visual_checked && qaObj.audio_checked)))
                ? "approved"
                : (live.qa_status === "approved" || live.qa_status === "rejected" ? live.qa_status : (base.qa_status || "qa_pending"));
              var liveModels = Array.isArray(live.models) && live.models.length
                ? live.models
                : (Array.isArray(live.matchup) && live.matchup.length ? live.matchup : (base.matchup || []));
              var liveLufs = live.audio_qa && live.audio_qa.integrated_lufs != null
                ? Number(live.audio_qa.integrated_lufs)
                : (live.lufs != null ? Number(live.lufs) : (base.lufs != null ? base.lufs : -16.0));
              var liveVoice = (live.audio_qa && live.audio_qa.voice) || live.voice || base.voice || "02-vivi";
              var liveAtempo = (live.audio_qa && live.audio_qa.atempo != null)
                ? Number(live.audio_qa.atempo)
                : (live.atempo != null ? Number(live.atempo) : (base.atempo || 1.0));
              var keyframes = qaObj && Array.isArray(qaObj.timestamps_s) && qaObj.timestamps_s.length >= 3
                ? qaObj.timestamps_s
                : (base.keyframes_s || [2.2, 8.2, 14.0]);
              state.qaBySlug[live.slug] = resolvedQa;
              return Object.assign({}, base, live, {
                slug: live.slug,
                game_id: live.game_id || base.game_id,
                title_zh: live.title_zh || base.title_zh || live.slug,
                archetype_zh: live.archetype_zh || base.archetype_zh || "实时实录",
                source_trace: live.source_trace_name || live.source_trace || base.source_trace || "",
                source_sha256: live.source_sha256 || base.source_sha256 || "",
                seed: live.seed != null ? live.seed : base.seed,
                capture_mode: live.capture_mode || base.capture_mode || "deterministic_resim",
                capture_reason: live.capture_reason || base.capture_reason || "match_replay.v2 零胶水自动路由",
                duration_s: live.duration_s != null ? Number(live.duration_s) : (base.duration_s || 16.0),
                fps: live.ffprobe && live.ffprobe.r_frame_rate ? live.ffprobe.r_frame_rate : (live.fps || base.fps || "60/1"),
                color_space: live.color_space || base.color_space || "bt709",
                lufs: liveLufs,
                voice: liveVoice,
                atempo: liveAtempo,
                qa_status: resolvedQa,
                matchup: liveModels,
                primary_model: base.primary_model || liveModels[0] || "Qwen4-Max",
                narration_draft: live.narration_draft || base.narration_draft || "",
                summary_zh: live.summary_zh || base.summary_zh || "",
                keyframes_s: keyframes,
                events: Array.isArray(live.events) && live.events.length ? live.events : (base.events || []),
                poster_url: live.poster_url || base.poster_url || "",
                video_url: live.video_url || base.video_url || "",
                contact_sheet_url: live.contact_sheet_url || base.contact_sheet_url || "",
                cover_240_url: live.cover_240_url || base.cover_240_url || ""
              });
            });
            if (!catalog.some(function (x) { return x.slug === state.selectedSlug; })) {
              state.selectedSlug = catalog[0].slug;
            }
            render();
          } else if (state.modeLabel.indexOf("实时") >= 0) {
            var note = root.querySelector(".r2v-mode-note");
            if (note) note.textContent = state.modeLabel + " · v" + VERSION;
          }
        })
        .catch(function () {
          if (timer) clearTimeout(timer);
        });
    }

    render();

    return {
      unmount: function () {
        if (chartResizeObs) chartResizeObs.disconnect();
        if (hostThemeObs) hostThemeObs.disconnect();
        if (typeof document !== "undefined") document.removeEventListener("keydown", onKeydown);
        containerEl.innerHTML = "";
      },
      setTheme: function (nextTheme) {
        state.theme = nextTheme === "dark" ? "dark" : "light";
        render();
      },
      updateCatalog: function (nextCatalog) {
        if (Array.isArray(nextCatalog) && nextCatalog.length > 0) {
          catalog = nextCatalog.slice();
          if (!catalog.some(function (x) { return x.slug === state.selectedSlug; })) {
            state.selectedSlug = catalog[0].slug;
          }
          render();
        }
      },
      getState: function () { return state; }
    };
  }

  global.MotionArenaV3 = global.MotionArenaV3 || {};
  global.MotionArenaV3.replay2video = {
    mount: mount,
    renderArenaPowerCardSvg: renderArenaPowerCardSvg,
    computeSixAxes: computeSixAxes,
    detectTopHighlights: detectTopHighlights,
    createQueueController: createQueueController,
    buildDeepLink: buildDeepLink,
    lintCopy: lintCopy,
    version: VERSION
  };
})(typeof window !== "undefined" ? window : globalThis);
