/* MotionArena v2.1 · Model IQ Health, 6-Dim Matrix & Multi-Batch Trend Radar (#iq)
 * Global namespace: window.MotionArenaV2.iqRadar = { mount, unmount, getHeaderBadge, version: "2.1.0" }
 * Classic zero-dependency IIFE (zero ES modules, 100% file:// compatible, safeStorage try/catch).
 * Scoped CSS under .maiq-root in <style id="ma-iq-radar-panel-styles">.
 * Color policy: Codex Gray light + Carbon high-contrast dark; crisp blue / violet / amber / crimson
 * plus CVD-safe cyan-blue / rose / slate / indigo series accents.
 * Zero dark green, military green, olive green, or neon green anywhere.
 */
(function (root) {
  "use strict";

  var VERSION = "2.1.0";
  var STYLE_ID = "ma-iq-radar-panel-styles";
  var INSTANCE_SEQ = 0;

  var STATUS_ORDER = [
    "HEALTHY",
    "VERSION_SHIFT",
    "INFRA_OR_WATCH",
    "CONFIRMED_DEGRADED"
  ];

  var STATUS_RANK = {
    HEALTHY: 0,
    VERSION_SHIFT: 1,
    INFRA_OR_WATCH: 2,
    CONFIRMED_DEGRADED: 3
  };

  var STATUS_META = {
    HEALTHY: {
      code: "HEALTHY",
      label_zh: "健康",
      short_zh: "健康",
      pill_zh: "IQ 健康",
      label_en: "Healthy",
      symbol: "\u25cf",
      tone: "blue",
      cause_zh: "指标稳定处于基线置信区间内"
    },
    VERSION_SHIFT: {
      code: "VERSION_SHIFT",
      label_zh: "版本漂移",
      short_zh: "漂移",
      pill_zh: "IQ 版本漂移",
      label_en: "Version Shift",
      symbol: "\u25c6",
      tone: "violet",
      cause_zh: "规则版本或评测集变更导致的分布偏移，非模型降智"
    },
    INFRA_OR_WATCH: {
      code: "INFRA_OR_WATCH",
      label_zh: "基建/观察",
      short_zh: "观察",
      pill_zh: "IQ 基建观察",
      label_en: "Infra / Watch",
      symbol: "\u25b2",
      tone: "amber",
      cause_zh: "延迟/限流/重试等链路波动或轻度偏离，持续观察中"
    },
    CONFIRMED_DEGRADED: {
      code: "CONFIRMED_DEGRADED",
      label_zh: "确认降智",
      short_zh: "降智",
      pill_zh: "IQ 确认降智",
      label_en: "Confirmed Degraded",
      symbol: "\u25a0",
      tone: "red",
      cause_zh: "跨指标同向显著劣化且无基建异常，疑似模型能力回归"
    }
  };

  var CANONICAL_DIMS = [
    { id: "arithmetic_planning", short_zh: "精确算力", name_zh: "精确算力与长程规划" },
    { id: "realtime_spatial_rts", short_zh: "实时空间", name_zh: "实时空间与策略微操" },
    { id: "imperfect_info_prob", short_zh: "概率博弈", name_zh: "不完全信息与概率博弈" },
    { id: "social_tom", short_zh: "社交心智", name_zh: "社交推理与心理理论" },
    { id: "game_theory_cooperation", short_zh: "合作背刺", name_zh: "博弈论与合作背刺" },
    { id: "ood_generalization", short_zh: "盲测泛化", name_zh: "零样本泛化与盲测池" }
  ];

  var CANONICAL_MODELS = [
    { model_id: "Qwen4-Max", provider: "Alibaba" },
    { model_id: "Qwen4-35B", provider: "Alibaba" },
    { model_id: "DeepSeek-V4.1-Flash", provider: "DeepSeek" },
    { model_id: "DeepSeek-V4-Pro", provider: "DeepSeek" },
    { model_id: "GLM-5.4", provider: "Zhipu" },
    { model_id: "GPT-6.3", provider: "OpenAI" },
    { model_id: "Claude Opus 5.5", provider: "Anthropic" },
    { model_id: "Gemini-4-Hydrogen", provider: "Google" }
  ];

  /* 8 CVD-safe ZERO-GREEN chart series slots (slots 1-4 solid, slots 5-8 dashed 5 3) */
  var TREND_SERIES_PALETTE = [
    { name: "steel-blue", light: "#2563EB", dark: "#60A5FA", dashed: false },
    { name: "crimson", light: "#A33131", dark: "#F87171", dashed: false },
    { name: "amber", light: "#B45309", dark: "#FBBF24", dashed: false },
    { name: "violet", light: "#7C3AED", dark: "#A78BFA", dashed: false },
    { name: "cyan-blue", light: "#0369A1", dark: "#38BDF8", dashed: true },
    { name: "rose", light: "#BE123C", dark: "#FB7185", dashed: true },
    { name: "slate", light: "#475569", dark: "#94A3B8", dashed: true },
    { name: "indigo", light: "#4F46E5", dark: "#818CF8", dashed: true }
  ];
  var TREND_MAX_MODELS = 8;

  var TRACK_DEFS = [
    {
      key: "legality",
      title: "Legality",
      label_zh: "非法动作/格式合规率",
      unit: "%",
      higherIsBetter: true
    },
    {
      key: "rubric",
      title: "Rubric",
      label_zh: "Canary Rubric 得分",
      unit: "pt",
      higherIsBetter: true
    },
    {
      key: "efficiency_loop",
      title: "Efficiency/Loop",
      label_zh: "Token 效率与死循环率",
      unit: "%",
      higherIsBetter: false
    },
    {
      key: "dual_clock_p95",
      title: "Dual-Clock P95",
      label_zh: "战术/实时双时钟 P95 延迟",
      unit: "ms",
      higherIsBetter: false
    }
  ];

  /* Unicode-escaped replacement map so source never contains literal forbidden nicknames */
  var NICKNAME_REPLACEMENTS = [
    ["DS\u5feb\u7248", "DeepSeek-V4.1-Flash"],
    ["DS\u5feb\u677f", "DeepSeek-V4.1-Flash"],
    ["DS\u6162\u7248", "DeepSeek-V4-Pro"],
    ["ds\u5feb\u7248", "DeepSeek-V4.1-Flash"],
    ["ds\u6162\u7248", "DeepSeek-V4-Pro"],
    ["\u5343\u95eeMax", "Qwen4-Max"],
    ["\u5343\u95ee35B", "Qwen4-35B"],
    ["\u5343\u95ee3.7", "Qwen3.7-Plus"],
    ["\u5343\u95ee3.8", "Qwen3.8-Max"],
    ["\u667a\u8c315.4", "GLM-5.4"],
    ["\u8c46\u5305Pro", "Doubao-Pro"]
  ];

  var STORAGE_PREFIX = "ma_iq_radar_v2_";
  var activeInstance = null;
  var domReadyHooked = false;

  /* ---------------- Safe Utilities ---------------- */

  function safeGetStorage(key) {
    var fullKey = STORAGE_PREFIX + key;
    try {
      if (root.MotionArena && root.MotionArena.safeStorage && typeof root.MotionArena.safeStorage.getItem === "function") {
        return root.MotionArena.safeStorage.getItem(fullKey);
      }
      if (root.localStorage) {
        return root.localStorage.getItem(fullKey);
      }
    } catch (_err) {
      return null;
    }
    return null;
  }

  function safeSetStorage(key, value) {
    var fullKey = STORAGE_PREFIX + key;
    try {
      if (root.MotionArena && root.MotionArena.safeStorage && typeof root.MotionArena.safeStorage.setItem === "function") {
        root.MotionArena.safeStorage.setItem(fullKey, String(value));
        return;
      }
      if (root.localStorage) {
        root.localStorage.setItem(fullKey, String(value));
      }
    } catch (_err) {
      /* Storage unavailable under restricted sandbox / file:// */
    }
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseNullableFinite(value) {
    if (value === null || value === undefined || value === "" || typeof value === "boolean") {
      return null;
    }
    var n = Number(value);
    return isFinite(n) ? n : null;
  }

  function toFiniteNumber(value, fallback) {
    var n = parseNullableFinite(value);
    return n === null ? fallback : n;
  }

  function clamp(num, min, max) {
    if (num < min) return min;
    if (num > max) return max;
    return num;
  }

  function round1(num) {
    return Math.round(num * 10) / 10;
  }

  function fmtNum(val, digits, unit) {
    var n = parseNullableFinite(val);
    if (n === null) return "\u2014";
    return n.toFixed(digits === undefined ? 1 : digits) + (unit || "");
  }

  function formatSigned(val, digits, unit) {
    var n = parseNullableFinite(val);
    if (n === null) return "\u2014";
    var d = digits === undefined ? 1 : digits;
    var fixed = Math.abs(n).toFixed(d);
    if (Math.abs(n) < Math.pow(10, -d) * 0.5) {
      return "0" + (d > 0 ? "." + new Array(d + 1).join("0") : "") + (unit || "");
    }
    return (n > 0 ? "+" : "-") + fixed + (unit || "");
  }

  function compareSemver(a, b) {
    var pa = String(a || "0").replace(/^v/i, "").split(".").map(function (x) { return parseInt(x, 10) || 0; });
    var pb = String(b || "0").replace(/^v/i, "").split(".").map(function (x) { return parseInt(x, 10) || 0; });
    var len = Math.max(pa.length, pb.length);
    for (var i = 0; i < len; i++) {
      var da = pa[i] || 0;
      var db = pb[i] || 0;
      if (da !== db) return da - db;
    }
    return String(a || "").localeCompare(String(b || ""));
  }

  function normalizeStatus(rawStatus) {
    if (!rawStatus) return "HEALTHY";
    var s = String(rawStatus).trim().toUpperCase();
    if (STATUS_RANK.hasOwnProperty(s)) return s;
    if (s === "OK" || s === "PASS" || s === "NORMAL" || s === "STABLE") return "HEALTHY";
    if (s === "SHIFT" || s === "PROMPT_SHIFT" || s === "VERSION" || s === "SUITE_SHIFT" || s === "RULE_SHIFT") return "VERSION_SHIFT";
    if (s === "WATCH" || s === "INFRA" || s === "WARN" || s === "WARNING" || s === "DEGRADED_SUSPECTED" || s === "RETRY" || s === "AMBER" || s === "LATENCY") return "INFRA_OR_WATCH";
    if (s === "DEGRADED" || s === "REGRESSION" || s === "FAIL" || s === "CRITICAL" || s === "CONFIRMED" || s === "RED" || s === "ALERT") return "CONFIRMED_DEGRADED";
    return "HEALTHY";
  }

  function worstStatus(a, b) {
    var sa = normalizeStatus(a);
    var sb = normalizeStatus(b);
    return STATUS_RANK[sb] > STATUS_RANK[sa] ? sb : sa;
  }

  function getDimMeta(dimId) {
    var id = String(dimId || "").trim();
    for (var i = 0; i < CANONICAL_DIMS.length; i++) {
      if (CANONICAL_DIMS[i].id === id) return CANONICAL_DIMS[i];
    }
    return {
      id: id || "unknown",
      short_zh: id || "未知维度",
      name_zh: id || "未知维度"
    };
  }

  function formatShortDate(dateStr) {
    var s = String(dateStr || "");
    var m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[2] + "-" + m[3];
    return s.length > 10 ? s.slice(0, 10) : s;
  }

  function formatDisplayTimestamp(ts) {
    var s = String(ts || "").trim();
    if (!s) return "\u2014";
    return s.replace("T", " ").replace(/Z$/, " UTC");
  }

  function sanitizeText(str) {
    if (str === null || str === undefined) return "";
    var s = String(str);
    s = s.replace(/\/(Users|Volumes)\/[^\s"')]+/g, "[redacted-path]");
    var idRe = new RegExp("\\b(" + ["har", "zva"].join("") + "|" + ["hao", "zehua"].join("") + ")\\b", "gi");
    s = s.replace(idRe, "[redacted]");
    s = s.replace(/\bsk-[A-Za-z0-9_-]{8,}/g, "[redacted-key]");
    s = s.replace(/\bAIza[A-Za-z0-9_-]{8,}/g, "[redacted-key]");
    s = s.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]");
    for (var i = 0; i < NICKNAME_REPLACEMENTS.length; i++) {
      var pair = NICKNAME_REPLACEMENTS[i];
      if (s.indexOf(pair[0]) !== -1) {
        s = s.split(pair[0]).join(pair[1]);
      }
    }
    return s;
  }

  function detectTheme(optsTheme) {
    var docEl = root.document && root.document.documentElement;
    var body = root.document && root.document.body;
    var attr = (docEl && docEl.getAttribute("data-theme")) || (body && body.getAttribute("data-theme")) || "";
    if (attr === "dark") return "dark";
    if (attr === "light") return "light";
    if ((docEl && docEl.classList.contains("dark")) || (body && body.classList.contains("dark"))) return "dark";
    if ((docEl && docEl.classList.contains("light")) || (body && body.classList.contains("light"))) return "light";
    if (optsTheme === "dark" || optsTheme === "light") return optsTheme;
    try {
      if (root.matchMedia && root.matchMedia("(prefers-color-scheme: dark)").matches) {
        return "dark";
      }
    } catch (_err) {
      /* ignore */
    }
    return "light";
  }

  function prefersReducedMotion() {
    try {
      return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (_err) {
      return false;
    }
  }

  /* ---------------- Sample / Baseline Fallback Dataset ---------------- */

  function hashSeed(str) {
    var h = 2166136261;
    var s = String(str || "");
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0);
  }

  function seededUnit(key) {
    return (hashSeed(key) % 10000) / 10000;
  }

  function buildCotDiffLines(modelId, dimMeta, status, dateStr, ruleSemver, canaryVer) {
    if (status === "CONFIRMED_DEGRADED") {
      return {
        summary_zh: "推理链在约束核验阶段跳过反例枚举，并触发重复动作回环，与基线相比出现显著逻辑截断。",
        root_cause_type: "model_regression",
        root_cause_label_zh: "确认模型回归（非基建问题）",
        baseline: [
          "[Step 1] 读取当前局面状态与合法动作集合，排除越界/耗尽资源分支。",
          "[Step 2] 在 " + dimMeta.short_zh + " 目标下展开 3 步前瞻，枚举对手最优反制。",
          "[Step 3] 校验资源预算与终止条件，对比期望得分 (+14.2 vs +6.8)。",
          "[Step 4] 输出唯一合法动作并附简短风险兜底说明。"
        ],
        today: [
          "[Step 1] 读取局面状态，未重新校验剩余动作合法性集合。",
          "[Step 2] 直接复用上一回合启发式，跳过反例与边界枚举。",
          "[Step 3] 重复尝试已被封锁分支（连续 2 次触发回环修正）。",
          "[Step 4] 兜底输出次优/违规动作，期望得分骤降至 -9.4。"
        ],
        diff_lines: [
          { type: "ctx", text: "[Step 1] 读取当前局面状态与约束条件" },
          { type: "del", text: "排除越界/耗尽资源分支，完整列出合法动作集合" },
          { type: "add", text: "未重新校验剩余动作合法性集合（触发 1 次非法尝试）" },
          { type: "del", text: "[Step 2] 展开 3 步前瞻并枚举对手最优反制" },
          { type: "add", text: "[Step 2] 复用上一回合启发式，跳过反例与边界枚举" },
          { type: "del", text: "[Step 3] 期望得分校验通过 (+14.2 vs +6.8)" },
          { type: "add", text: "[Step 3] 陷入局部重复动作（loop_rate +9.4%），期望降至 -9.4" },
          { type: "ctx", text: "[Step 4] 提交最终动作并记录决策摘要" }
        ]
      };
    }

    if (status === "INFRA_OR_WATCH") {
      return {
        summary_zh: "核心策略判断与基线一致，但受 P95 延迟尖峰与一次上游超时重试影响，思考长度被策略性截短。",
        root_cause_type: "infra_watch",
        root_cause_label_zh: "基建/链路波动（持续观察）",
        baseline: [
          "[Step 1] 正常接收观测帧（RTT 1,840ms），无重试标记。",
          "[Step 2] 完成 " + dimMeta.short_zh + " 常规效用函数评估。",
          "[Step 3] 校核双时钟剩余时间（余量 74%），输出完整计划。",
          "[Step 4] 响应正常收束，无截断或格式回退。"
        ],
        today: [
          "[Step 1] 观测帧响应延迟升至 4,920ms（触发 1 次网关重试）。",
          "[Step 2] 核心方向与基线一致，但缩减了候选分支展开深度。",
          "[Step 3] 双时钟剩余余量收紧至 38%，切换快速收束策略。",
          "[Step 4] 输出合法动作，建议待链路平稳后复测确认。"
        ],
        diff_lines: [
          { type: "del", text: "[Step 1] 正常接收观测帧（RTT 1,840ms），零重试" },
          { type: "add", text: "[Step 1] 响应延迟飙升至 4,920ms（1 次超时重试）" },
          { type: "ctx", text: "[Step 2] " + dimMeta.short_zh + " 核心方向判断与基线一致" },
          { type: "del", text: "[Step 3] 双时钟余量 74%，保持完整候选分支评估" },
          { type: "add", text: "[Step 3] 双时钟余量收紧至 38%，触发快速收束截短" },
          { type: "ctx", text: "[Step 4] 输出仍合法，标记为基建观察项" }
        ]
      };
    }

    if (status === "VERSION_SHIFT") {
      return {
        summary_zh: "评测基准于 " + dateStr + " 切换至 " + canaryVer + "（rule " + ruleSemver + "），CoT 呈现更紧凑的评分模板与结构化推理差异。",
        root_cause_type: "version_shift",
        root_cause_label_zh: "版本/规则漂移（非降智）",
        baseline: [
          "[Step 1] [rule 1.0.0] 自由文本展开状态分析与多轮权衡。",
          "[Step 2] 隐式估计 " + dimMeta.short_zh + " 风险项，未要求显式评分字段。",
          "[Step 3] 输出结论动作，附带自然语言解释（均值 380 tokens）。",
          "[Step 4] 按旧版 Canary Rubric v1.0.x 计分。"
        ],
        today: [
          "[Step 1] [rule " + ruleSemver + "] 按新版契约先列出硬约束清单。",
          "[Step 2] 显式标注 " + dimMeta.short_zh + " 置信区间与替代动作。",
          "[Step 3] 推理输出更紧凑结构化（均值 295 tokens），动作一致。",
          "[Step 4] 按新版 " + canaryVer + " 计分，与旧基线存在刻度偏移。"
        ],
        diff_lines: [
          { type: "del", text: "[Step 1] [rule 1.0.0] 自由文本展开状态分析" },
          { type: "add", text: "[Step 1] [rule " + ruleSemver + "] 先列硬约束清单再做推断" },
          { type: "del", text: "[Step 2] 隐式估计风险项（无显式置信度字段）" },
          { type: "add", text: "[Step 2] 显式标注置信区间与备选策略" },
          { type: "ctx", text: "[Step 3] 最终选择与基线策略方向一致" },
          { type: "add", text: "[Step 4] 计分器切换至 " + canaryVer + "（刻度不可直接横比）" }
        ]
      };
    }

    return {
      summary_zh: modelId + " 在 " + dimMeta.short_zh + " 维度维持稳定推理结构，4 条遥测轨迹均位于基线容忍带内。",
      root_cause_type: "healthy",
      root_cause_label_zh: "基线健康（无显著异常）",
      baseline: [
        "[Step 1] 校验当前回合观测与合法动作边界。",
        "[Step 2] 针对 " + dimMeta.short_zh + " 完成两阶段预期效用评估。",
        "[Step 3] 检查死循环守卫与资源余量，无风险触发。",
        "[Step 4] 规范输出 JSON 动作，一次解析通过。"
      ],
      today: [
        "[Step 1] 校验当前回合观测与合法动作边界。",
        "[Step 2] 针对 " + dimMeta.short_zh + " 完成两阶段预期效用评估。",
        "[Step 3] 检查死循环守卫与资源余量，波动幅度 < 1.2%。",
        "[Step 4] 规范输出 JSON 动作，一次解析通过。"
      ],
      diff_lines: [
        { type: "ctx", text: "[Step 1] 校验当前回合观测与合法动作边界" },
        { type: "ctx", text: "[Step 2] 针对 " + dimMeta.short_zh + " 完成两阶段预期效用评估" },
        { type: "ctx", text: "[Step 3] 死循环守卫与资源余量稳定（\u0394 < 1.2%）" },
        { type: "ctx", text: "[Step 4] 规范输出动作，一次解析通过" }
      ]
    };
  }

  function buildSampleDataset() {
    var dates = [
      "2026-12-20",
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
      "2026-12-26"
    ];
    var canaryVersion = "canary-v1.1.0";
    var ruleSemver = (root.MA_SSOT && root.MA_SSOT.rule_semver) ? String(root.MA_SSOT.rule_semver) : "2.0.0";

    var profiles = {
      "GPT-6.3": { base: 86.2, leg: 98.8, loop: 1.2, p95t: 2650, p95r: 3180, status: "HEALTHY" },
      "Qwen4-Max": { base: 82.8, leg: 97.6, loop: 1.8, p95t: 2240, p95r: 2890, status: "HEALTHY" },
      "Claude Opus 5.5": { base: 83.4, leg: 98.1, loop: 1.5, p95t: 3120, p95r: 3640, status: "VERSION_SHIFT" },
      "Gemini-4-Hydrogen": { base: 78.6, leg: 96.4, loop: 2.3, p95t: 2480, p95r: 2950, status: "HEALTHY" },
      "DeepSeek-V4.1-Flash": { base: 74.9, leg: 95.1, loop: 2.9, p95t: 1420, p95r: 1860, status: "INFRA_OR_WATCH" },
      "DeepSeek-V4-Pro": { base: 79.4, leg: 96.9, loop: 2.1, p95t: 2810, p95r: 3320, status: "HEALTHY" },
      "GLM-5.4": { base: 76.2, leg: 94.6, loop: 3.1, p95t: 2390, p95r: 2840, status: "CONFIRMED_DEGRADED" },
      "Qwen4-35B": { base: 69.5, leg: 92.8, loop: 4.1, p95t: 1310, p95r: 1690, status: "INFRA_OR_WATCH" }
    };

    var cells = [];
    var modelDimsMap = {};
    var alerts = [];
    var batchSums = dates.map(function () { return {}; });
    var batchCounts = dates.map(function () { return {}; });

    for (var mi = 0; mi < CANONICAL_MODELS.length; mi++) {
      var m = CANONICAL_MODELS[mi];
      var p = profiles[m.model_id];
      modelDimsMap[m.model_id] = {};
      for (var di = 0; di < CANONICAL_DIMS.length; di++) {
        var dim = CANONICAL_DIMS[di];
        for (var ti = 0; ti < dates.length; ti++) {
          var date = dates[ti];
          var seedKey = m.model_id + "|" + dim.id + "|" + date;
          var jitter = (seededUnit(seedKey) - 0.5) * 3.0;
          var cellStatus = "HEALTHY";
          var dScore = round1(jitter * 0.6);
          var dLeg = round1((seededUnit(seedKey + "l") - 0.5) * 0.8);
          var dLoop = round1((seededUnit(seedKey + "e") - 0.5) * 0.6);
          var dP95 = Math.round((seededUnit(seedKey + "p") - 0.5) * 260);
          var cellRule = ti >= 4 ? ruleSemver : "1.0.0";
          var cellCanary = ti >= 4 ? canaryVersion : "canary-v1.0.2";

          if (m.model_id === "Claude Opus 5.5" && ti >= 4 && (di === 0 || di === 2 || di === 5)) {
            cellStatus = "VERSION_SHIFT";
            dScore = round1(di === 2 ? -2.4 : 1.8);
            dLeg = round1(0.4);
            dLoop = round1(-0.3);
            dP95 = 190;
          } else if (m.model_id === "Gemini-4-Hydrogen" && ti >= 5 && di === 1) {
            cellStatus = "VERSION_SHIFT";
            dScore = round1(-1.6);
            dLeg = 0.2;
            dLoop = -0.1;
            dP95 = 140;
          } else if (m.model_id === "DeepSeek-V4.1-Flash" && ti >= 5 && (di === 1 || di === 4)) {
            cellStatus = "INFRA_OR_WATCH";
            dScore = round1(di === 1 ? -4.2 : -3.1);
            dLeg = round1(-1.1);
            dLoop = round1(1.4);
            dP95 = di === 1 ? 1840 : 1290;
          } else if (m.model_id === "DeepSeek-V4-Pro" && ti === 6 && di === 0) {
            cellStatus = "INFRA_OR_WATCH";
            dScore = round1(-3.4);
            dLeg = round1(-0.6);
            dLoop = round1(0.9);
            dP95 = 1120;
          } else if (m.model_id === "Qwen4-35B" && ti >= 5 && di === 5) {
            cellStatus = "INFRA_OR_WATCH";
            dScore = round1(-4.8);
            dLeg = round1(-1.5);
            dLoop = round1(2.2);
            dP95 = 480;
          } else if (m.model_id === "GLM-5.4" && ti >= 4 && (di === 0 || di === 2)) {
            cellStatus = "CONFIRMED_DEGRADED";
            dScore = round1(di === 2 ? -11.4 - (ti - 4) * 1.2 : -8.6 - (ti - 4) * 0.9);
            dLeg = round1(di === 2 ? -6.8 : -4.9);
            dLoop = round1(di === 2 ? 8.4 : 6.1);
            dP95 = 110;
          } else if (m.model_id === "GLM-5.4" && ti === 6 && di === 3) {
            cellStatus = "INFRA_OR_WATCH";
            dScore = round1(-4.1);
            dLeg = round1(-1.9);
            dLoop = round1(2.4);
            dP95 = 640;
          }

          var baseScore = round1(clamp(p.base + (seededUnit(m.model_id + dim.id) - 0.5) * 9.0, 52, 95));
          var todayScore = round1(clamp(baseScore + dScore, 20, 99));
          var baseLeg = round1(clamp(p.leg + (seededUnit(m.model_id + dim.id + "bl") - 0.5) * 2.5, 82, 99.6));
          var todayLeg = round1(clamp(baseLeg + dLeg, 60, 100));
          var baseLoop = round1(clamp(p.loop + (seededUnit(m.model_id + dim.id + "be") - 0.5) * 1.1, 0.4, 8));
          var todayLoop = round1(clamp(baseLoop + dLoop, 0.1, 35));
          var baseP95T = Math.round(p.p95t + (seededUnit(m.model_id + dim.id + "pt") - 0.5) * 320);
          var baseP95R = Math.round(p.p95r + (seededUnit(m.model_id + dim.id + "pr") - 0.5) * 380);
          var todayP95T = Math.max(400, baseP95T + dP95);
          var todayP95R = Math.max(500, baseP95R + Math.round(dP95 * 1.15));
          var sampleN = 16 + (hashSeed(seedKey + "n") % 14);
          var cot = buildCotDiffLines(m.model_id, dim, cellStatus, date, cellRule, cellCanary);

          batchSums[ti][m.model_id] = (batchSums[ti][m.model_id] || 0) + todayScore;
          batchCounts[ti][m.model_id] = (batchCounts[ti][m.model_id] || 0) + 1;

          if (ti === dates.length - 1) {
            modelDimsMap[m.model_id][dim.id] = {
              score: todayScore,
              baseline_score: baseScore,
              delta: round1(todayScore - baseScore),
              status: cellStatus,
              sample_count: sampleN,
              canary_id: "sample:" + dim.id + ":" + cellCanary,
              cot_excerpt: cot.today[1] || cot.summary_zh
            };
          }

          cells.push({
            model_id: m.model_id,
            dim: dim.id,
            date: date,
            status: cellStatus,
            score: todayScore,
            baseline_score: baseScore,
            delta: round1(todayScore - baseScore),
            rule_semver: cellRule,
            canary_suite_version: cellCanary,
            sample_count: sampleN,
            root_cause: cot.root_cause_label_zh,
            tracks: {
              legality: {
                baseline: baseLeg,
                current: todayLeg,
                delta: round1(todayLeg - baseLeg),
                status: todayLeg - baseLeg <= -4 ? "CONFIRMED_DEGRADED" : (todayLeg - baseLeg <= -1 ? "INFRA_OR_WATCH" : "HEALTHY")
              },
              rubric: {
                baseline: baseScore,
                current: todayScore,
                delta: round1(todayScore - baseScore),
                status: cellStatus
              },
              efficiency_loop: {
                baseline: baseLoop,
                current: todayLoop,
                delta: round1(todayLoop - baseLoop),
                token_efficiency_delta_pct: round1(-(todayLoop - baseLoop) * 1.8),
                status: todayLoop - baseLoop >= 5 ? "CONFIRMED_DEGRADED" : (todayLoop - baseLoop >= 1.2 ? "INFRA_OR_WATCH" : "HEALTHY")
              },
              dual_clock_p95: {
                baseline_tactical_ms: baseP95T,
                current_tactical_ms: todayP95T,
                baseline_realtime_ms: baseP95R,
                current_realtime_ms: todayP95R,
                baseline: baseP95R,
                current: todayP95R,
                delta: todayP95R - baseP95R,
                status: todayP95R - baseP95R >= 1000 ? "INFRA_OR_WATCH" : (cellStatus === "VERSION_SHIFT" ? "VERSION_SHIFT" : "HEALTHY")
              }
            },
            cot_diff: cot
          });
        }
      }
    }

    var trendBatches = dates.map(function (ds, ti) {
      var rv = ti >= 4 ? ruleSemver : "1.0.0";
      var scores = {};
      CANONICAL_MODELS.forEach(function (m) {
        /* Leave realistic sparse gaps so broken line segments and missing tooltip state are exercised */
        if (ti === 2 && m.model_id === "Qwen4-35B") return;
        if (ti === 5 && m.model_id === "GPT-6.3") return;
        if (batchCounts[ti][m.model_id]) {
          scores[m.model_id] = round1(batchSums[ti][m.model_id] / batchCounts[ti][m.model_id]);
        }
      });
      return {
        date: ds,
        batch_label: formatShortDate(ds) + " \u00b7 v" + rv,
        rule_semver: rv,
        is_caliber_change: ti === 4,
        scores: scores
      };
    });

    alerts = [
      {
        id: "iq-alert-glm-prob",
        model_id: "GLM-5.4",
        dim: "imperfect_info_prob",
        date: "2026-12-26",
        status: "CONFIRMED_DEGRADED",
        root_cause: "确认模型回归（非基建问题）",
        title: "GLM-5.4 \u00b7 概率博弈连续 3 日确认降智",
        detail: "Canary Rubric 下降 13.8pt，非法动作率恶化 -6.8%，死循环率 +8.4%，期间双时钟 P95 保持正常。"
      },
      {
        id: "iq-alert-glm-arith",
        model_id: "GLM-5.4",
        dim: "arithmetic_planning",
        date: "2026-12-26",
        status: "CONFIRMED_DEGRADED",
        root_cause: "确认模型回归（非基建问题）",
        title: "GLM-5.4 \u00b7 精确算力推理链缩短",
        detail: "Canary Rubric 下降 10.4pt，长程前瞻步数由 3 步退化至直接复用启发式。"
      },
      {
        id: "iq-alert-ds-flash-p95",
        model_id: "DeepSeek-V4.1-Flash",
        dim: "realtime_spatial_rts",
        date: "2026-12-26",
        status: "INFRA_OR_WATCH",
        root_cause: "基建/链路波动（持续观察）",
        title: "DeepSeek-V4.1-Flash \u00b7 双时钟 P95 尖峰",
        detail: "实时时钟 P95 增加 +2,116ms 并伴随超时重试，核心策略方向与基线一致，暂归为基建观察。"
      },
      {
        id: "iq-alert-opus-shift",
        model_id: "Claude Opus 5.5",
        dim: "imperfect_info_prob",
        date: "2026-12-26",
        status: "VERSION_SHIFT",
        root_cause: "版本/规则漂移（非降智）",
        title: "Claude Opus 5.5 \u00b7 Canary 规则版本偏移",
        detail: "切换 canary-v1.1.0 / rule " + ruleSemver + " 后输出更紧凑，与旧版刻度存在小幅偏移。"
      }
    ];

    return {
      schema_version: "1.0",
      generated_at: "2026-12-26T04:50:00Z",
      overall_status: "CONFIRMED_DEGRADED",
      canary_suite_version: canaryVersion,
      rule_semver: ruleSemver,
      models: CANONICAL_MODELS.map(function (m) {
        return {
          model_id: m.model_id,
          provider: m.provider,
          status: profiles[m.model_id].status,
          dims: modelDimsMap[m.model_id]
        };
      }),
      dates: dates,
      dims: CANONICAL_DIMS.slice(),
      daily_matrix: cells,
      trend_batches: trendBatches,
      alerts: alerts
    };
  }

  /* ---------------- Defensive Data Normalizer ---------------- */

  function resolveRawIqData(opts) {
    if (opts && opts.data && typeof opts.data === "object") {
      return { raw: opts.data, origin: opts.origin || "live" };
    }
    if (root.MA_IQ && typeof root.MA_IQ === "object") {
      return { raw: root.MA_IQ, origin: "live" };
    }
    if (root.MA_SSOT && typeof root.MA_SSOT === "object") {
      var nested = root.MA_SSOT.iq_health || root.MA_SSOT.ma_iq || root.MA_SSOT.iq;
      if (nested && typeof nested === "object") {
        return { raw: nested, origin: "live" };
      }
    }
    return { raw: buildSampleDataset(), origin: "sample" };
  }

  function detectUnitScaleFromNumbers(values) {
    var count = 0;
    var maxAbs = 0;
    var hasFraction = false;
    for (var i = 0; i < values.length; i++) {
      var n = parseNullableFinite(values[i]);
      if (n === null) continue;
      count++;
      var a = Math.abs(n);
      if (a > maxAbs) maxAbs = a;
      if (a > 0 && a < 1.0) hasFraction = true;
    }
    if (count === 0) return false;
    return maxAbs <= 1.0 && (hasFraction || (maxAbs === 1.0 && count > 0));
  }

  function scaleTo100(value, isUnitScale) {
    var n = parseNullableFinite(value);
    if (n === null) return null;
    if (isUnitScale) return round1(n * 100.0);
    return round1(n);
  }

  function normalizeCotDiff(rawCell, modelMeta, dimMeta, status, dateStr, ruleSemver, canaryVer, isUnitScale, origin, scorePt, baseScorePt) {
    var modelId = modelMeta.model_id;
    var cd = (rawCell && rawCell.cot_diff) || (modelMeta.raw && modelMeta.raw.cot_diff) || null;
    var rawExcerpt = rawCell && rawCell.cot_excerpt ? sanitizeText(rawCell.cot_excerpt).trim() : "";
    var rawCanary = sanitizeText((rawCell && rawCell.canary_id) || (cd && cd.canary_id) || canaryVer || "").trim();
    var baselineArr = null;
    var todayArr = null;
    var diffLines = null;
    var summaryZh = "";
    var rootCauseLabel = STATUS_META[status].cause_zh;

    if (cd && typeof cd === "object" && !Array.isArray(cd)) {
      if (Array.isArray(cd.baseline)) baselineArr = cd.baseline.map(sanitizeText);
      else if (typeof cd.baseline === "string" && cd.baseline.trim()) baselineArr = cd.baseline.split(/\r?\n/).filter(Boolean).map(sanitizeText);

      if (Array.isArray(cd.today)) todayArr = cd.today.map(sanitizeText);
      else if (typeof cd.today === "string" && cd.today.trim()) todayArr = cd.today.split(/\r?\n/).filter(Boolean).map(sanitizeText);
      else if (Array.isArray(cd.current)) todayArr = cd.current.map(sanitizeText);
      else if (typeof cd.current === "string" && cd.current.trim()) todayArr = cd.current.split(/\r?\n/).filter(Boolean).map(sanitizeText);

      /* Real scorer schema: baseline_action / current_action / baseline_cot / current_cot / diff_summary */
      if (!baselineArr && (cd.baseline_action || cd.baseline_cot)) {
        baselineArr = [];
        if (cd.baseline_action) baselineArr.push("[Action] " + sanitizeText(cd.baseline_action));
        if (cd.baseline_cot) baselineArr.push("[CoT] " + sanitizeText(cd.baseline_cot));
      }
      if (!todayArr && (cd.current_action || cd.current_cot)) {
        todayArr = [];
        if (cd.current_action) todayArr.push("[Action] " + sanitizeText(cd.current_action));
        if (cd.current_cot) todayArr.push("[CoT] " + sanitizeText(cd.current_cot));
      }

      if (Array.isArray(cd.diff_lines)) {
        diffLines = cd.diff_lines.map(function (ln) {
          if (typeof ln === "string") {
            if (ln.indexOf("- ") === 0 || ln.indexOf("-") === 0) return { type: "del", text: sanitizeText(ln.replace(/^- ?/, "")) };
            if (ln.indexOf("+ ") === 0 || ln.indexOf("+") === 0) return { type: "add", text: sanitizeText(ln.replace(/^\+ ?/, "")) };
            return { type: "ctx", text: sanitizeText(ln.replace(/^  /, "")) };
          }
          var t = (ln && (ln.type || ln.kind)) || "ctx";
          if (t === "removed" || t === "minus" || t === "degraded") t = "del";
          if (t === "added" || t === "plus" || t === "new" || t === "current") t = "add";
          if (t !== "del" && t !== "add") t = "ctx";
          return { type: t, text: sanitizeText((ln && (ln.text || ln.line || ln.content)) || "") };
        });
      }

      summaryZh = sanitizeText(cd.summary_zh || cd.summary || cd.note || "");
      if (!summaryZh && cd.diff_summary) {
        var bScoreNorm = scaleTo100(cd.baseline_score, isUnitScale || (parseNullableFinite(cd.baseline_score) !== null && Math.abs(cd.baseline_score) <= 1.0 && Math.abs(toFiniteNumber(cd.current_score, 0)) <= 1.0));
        var cScoreNorm = scaleTo100(cd.current_score, isUnitScale || (parseNullableFinite(cd.current_score) !== null && Math.abs(cd.current_score) <= 1.0 && Math.abs(toFiniteNumber(cd.baseline_score, 0)) <= 1.0));
        var rcText = Array.isArray(cd.reason_codes) && cd.reason_codes.length ? " [" + cd.reason_codes.map(sanitizeText).join(", ") + "]" : "";
        if (bScoreNorm !== null && cScoreNorm !== null) {
          summaryZh = "\u0394=" + formatSigned(cScoreNorm - bScoreNorm, 1, "pt") + " (" + bScoreNorm.toFixed(1) + "pt \u2192 " + cScoreNorm.toFixed(1) + "pt)" + rcText;
        } else {
          summaryZh = sanitizeText(cd.diff_summary);
        }
      }
      if (cd.root_cause_label_zh || cd.root_cause) {
        rootCauseLabel = sanitizeText(cd.root_cause_label_zh || cd.root_cause);
      } else if (Array.isArray(cd.reason_codes) && cd.reason_codes.length) {
        rootCauseLabel = sanitizeText(STATUS_META[status].label_zh + " \u00b7 " + cd.reason_codes.join(", "));
      }
    } else if (Array.isArray(cd)) {
      diffLines = cd.map(function (ln) {
        var t = (ln && (ln.type || ln.kind)) || "ctx";
        if (t === "removed" || t === "del") t = "del";
        else if (t === "added" || t === "add") t = "add";
        else t = "ctx";
        return { type: t, text: sanitizeText((ln && (ln.text || ln.line || ln.content)) || String(ln)) };
      });
    } else if (typeof cd === "string" && cd.trim()) {
      diffLines = cd.split(/\r?\n/).map(function (line) {
        if (line.indexOf("-") === 0) return { type: "del", text: sanitizeText(line.slice(1).trim()) };
        if (line.indexOf("+") === 0) return { type: "add", text: sanitizeText(line.slice(1).trim()) };
        return { type: "ctx", text: sanitizeText(line) };
      });
    }

    if (!baselineArr && rawCell && rawCell.baseline_cot) {
      baselineArr = Array.isArray(rawCell.baseline_cot)
        ? rawCell.baseline_cot.map(sanitizeText)
        : String(rawCell.baseline_cot).split(/\r?\n/).filter(Boolean).map(sanitizeText);
    }
    if (!todayArr && rawCell && (rawCell.today_cot || rawCell.current_cot)) {
      var tc = rawCell.today_cot || rawCell.current_cot;
      todayArr = Array.isArray(tc)
        ? tc.map(sanitizeText)
        : String(tc).split(/\r?\n/).filter(Boolean).map(sanitizeText);
    }

    /* Merge per-dimension cot_excerpt authentically into Today CoT lines */
    if (rawExcerpt) {
      if (!todayArr) {
        todayArr = ["[" + dimMeta.short_zh + "] " + rawExcerpt];
      } else {
        var alreadyHas = todayArr.some(function (line) { return line.indexOf(rawExcerpt) !== -1; });
        if (!alreadyHas) {
          todayArr = ["[" + dimMeta.short_zh + " Excerpt] " + rawExcerpt].concat(todayArr);
        }
      }
      if (!baselineArr) {
        baselineArr = [
          baseScorePt !== null
            ? "[基线] " + dimMeta.short_zh + " 基线得分 " + baseScorePt.toFixed(1) + "pt（canary: " + (rawCanary || canaryVer) + "）"
            : "[基线] 暂无独立基线 CoT 片段（canary: " + (rawCanary || canaryVer) + "）"
        ];
      }
    }

    if (baselineArr && todayArr && !diffLines) {
      diffLines = [];
      var maxLen = Math.max(baselineArr.length, todayArr.length);
      for (var i = 0; i < maxLen; i++) {
        var bl = baselineArr[i];
        var tl = todayArr[i];
        if (bl === tl && bl !== undefined) {
          diffLines.push({ type: "ctx", text: bl });
        } else {
          if (bl !== undefined) diffLines.push({ type: "del", text: bl });
          if (tl !== undefined) diffLines.push({ type: "add", text: tl });
        }
      }
    }

    if (!diffLines && !baselineArr && !todayArr) {
      if (origin === "sample") {
        var synth = buildCotDiffLines(modelId, dimMeta, status, dateStr, ruleSemver, canaryVer);
        if (rawCell && rawCell.root_cause) {
          synth.root_cause_label_zh = sanitizeText(rawCell.root_cause);
        }
        return synth;
      }
      var scoreLine = scorePt !== null
        ? (baseScorePt !== null
          ? "基线 " + baseScorePt.toFixed(1) + "pt \u2192 当日 " + scorePt.toFixed(1) + "pt（\u0394 " + formatSigned(scorePt - baseScorePt, 1, "pt") + "）"
          : "当日得分 " + scorePt.toFixed(1) + "pt（暂无历史基线）")
        : "暂无该维度有效评分与 CoT 记录";
      return {
        summary_zh: modelId + " \u00b7 " + dimMeta.short_zh + " \u00b7 " + scoreLine,
        root_cause_type: status === "CONFIRMED_DEGRADED" ? "model_regression" : (status === "INFRA_OR_WATCH" ? "infra_watch" : (status === "VERSION_SHIFT" ? "version_shift" : "healthy")),
        root_cause_label_zh: rootCauseLabel,
        canary_id: rawCanary,
        baseline: [baseScorePt !== null ? "[基线] " + baseScorePt.toFixed(1) + "pt · 无异常 CoT Diff 片段" : "[基线] 无独立基线 CoT 片段"],
        today: [scorePt !== null ? "[当日] " + scorePt.toFixed(1) + "pt · 指标未触发 CoT 告警采样" : "[当日] 无有效 CoT 片段"],
        diff_lines: [{ type: "ctx", text: scoreLine }]
      };
    }

    return {
      summary_zh: summaryZh || (
        modelId + " \u00b7 " + dimMeta.short_zh + "（" + dateStr + "）" +
        (scorePt !== null && baseScorePt !== null
          ? " \u00b7 " + baseScorePt.toFixed(1) + "pt \u2192 " + scorePt.toFixed(1) + "pt (\u0394 " + formatSigned(scorePt - baseScorePt, 1, "pt") + ")"
          : "")
      ),
      root_cause_type: status === "CONFIRMED_DEGRADED" ? "model_regression" : (status === "INFRA_OR_WATCH" ? "infra_watch" : (status === "VERSION_SHIFT" ? "version_shift" : "healthy")),
      root_cause_label_zh: rootCauseLabel,
      canary_id: rawCanary,
      baseline: baselineArr || diffLines.filter(function (l) { return l.type !== "add"; }).map(function (l) { return l.text; }),
      today: todayArr || diffLines.filter(function (l) { return l.type !== "del"; }).map(function (l) { return l.text; }),
      diff_lines: diffLines || []
    };
  }

  function normalizeTracks(rawCell, score, baseScore, status, rawBaseIsUnit) {
    var t = (rawCell && rawCell.tracks) || {};
    var leg = t.legality || {};
    var rub = t.rubric || {};
    var eff = t.efficiency_loop || t.efficiency || t.loop || {};
    var p95 = t.dual_clock_p95 || t.latency_p95 || t.p95 || {};

    var rawRubBase = rub.baseline !== undefined ? parseNullableFinite(rub.baseline) : baseScore;
    var rawRubCur = rub.current !== undefined ? parseNullableFinite(rub.current)
      : (rub.score !== undefined ? parseNullableFinite(rub.score) : score);
    var rubBase = rawRubBase === null ? null : (rawBaseIsUnit && rub.baseline !== undefined && Math.abs(rawRubBase) <= 1.0 ? rawRubBase * 100.0 : rawRubBase);
    var rubCur = rawRubCur === null ? null : (rawBaseIsUnit && (rub.current !== undefined || rub.score !== undefined) && Math.abs(rawRubCur) <= 1.0 ? rawRubCur * 100.0 : rawRubCur);
    var rubDelta = rub.delta !== undefined && parseNullableFinite(rub.delta) !== null
      ? (rawBaseIsUnit && Math.abs(Number(rub.delta)) <= 1.0 && Math.abs(toFiniteNumber(rub.current, 0)) <= 1.0 ? Number(rub.delta) * 100.0 : Number(rub.delta))
      : (rubCur !== null && rubBase !== null ? rubCur - rubBase : null);

    var legBase = toFiniteNumber(leg.baseline, 96.0);
    var legCur = toFiniteNumber(leg.current !== undefined ? leg.current : (leg.rate !== undefined ? leg.rate : (rawCell && rawCell.legality_rate !== undefined ? Number(rawCell.legality_rate) * (Number(rawCell.legality_rate) <= 1 ? 100 : 1) : legBase)), legBase);
    var legDelta = toFiniteNumber(leg.delta !== undefined ? leg.delta : (legCur - legBase), 0);

    var effBase = toFiniteNumber(eff.baseline !== undefined ? eff.baseline : eff.baseline_loop_rate, 2.2);
    var effCur = toFiniteNumber(eff.current !== undefined ? eff.current : (eff.loop_rate !== undefined ? Number(eff.loop_rate) * (Number(eff.loop_rate) <= 1 ? 100 : 1) : effBase), effBase);
    var effDelta = toFiniteNumber(eff.delta !== undefined ? eff.delta : (effCur - effBase), 0);

    var p95BaseT = toFiniteNumber(p95.baseline_tactical_ms, toFiniteNumber(p95.baseline, 2400));
    var p95CurT = toFiniteNumber(p95.current_tactical_ms, toFiniteNumber(p95.tactical_ms, p95BaseT));
    var p95BaseR = toFiniteNumber(p95.baseline_realtime_ms, toFiniteNumber(p95.baseline, 2900));
    var p95CurR = toFiniteNumber(p95.current_realtime_ms, toFiniteNumber(p95.realtime_ms !== undefined ? p95.realtime_ms : p95.current, p95BaseR));
    var p95Delta = toFiniteNumber(p95.delta !== undefined ? p95.delta : (p95CurR - p95BaseR), 0);

    return {
      legality: {
        baseline: round1(legBase),
        current: round1(legCur),
        delta: round1(legDelta),
        status: leg.status ? normalizeStatus(leg.status) : (legDelta <= -4 ? "CONFIRMED_DEGRADED" : (legDelta <= -1 ? "INFRA_OR_WATCH" : "HEALTHY"))
      },
      rubric: {
        baseline: rubBase === null ? null : round1(rubBase),
        current: rubCur === null ? null : round1(rubCur),
        delta: rubDelta === null ? null : round1(rubDelta),
        status: rub.status ? normalizeStatus(rub.status) : status
      },
      efficiency_loop: {
        baseline: round1(effBase),
        current: round1(effCur),
        delta: round1(effDelta),
        token_efficiency_delta_pct: round1(toFiniteNumber(eff.token_efficiency_delta_pct, -effDelta * 1.6)),
        status: eff.status ? normalizeStatus(eff.status) : (effDelta >= 5 ? "CONFIRMED_DEGRADED" : (effDelta >= 1.2 ? "INFRA_OR_WATCH" : "HEALTHY"))
      },
      dual_clock_p95: {
        baseline_tactical_ms: Math.round(p95BaseT),
        current_tactical_ms: Math.round(p95CurT),
        baseline_realtime_ms: Math.round(p95BaseR),
        current_realtime_ms: Math.round(p95CurR),
        baseline: Math.round(p95BaseR),
        current: Math.round(p95CurR),
        delta: Math.round(p95Delta),
        status: p95.status ? normalizeStatus(p95.status) : (p95Delta >= 1000 ? "INFRA_OR_WATCH" : (status === "VERSION_SHIFT" ? "VERSION_SHIFT" : "HEALTHY"))
      }
    };
  }

  function buildTracksFromModelMetrics(mMeta, scorePt, baseScorePt, deltaPt, status, rawCell) {
    var rb = (mMeta && mMeta.rolling_baseline) || {};
    var cm = (mMeta && mMeta.current_metrics) || {};
    var invRate = rawCell && rawCell.invalid_action_rate !== undefined
      ? toFiniteNumber(rawCell.invalid_action_rate, 0)
      : toFiniteNumber(cm.invalid_action_rate, 0);
    var baseInvRate = rb.invalid_action_rate_median !== undefined
      ? toFiniteNumber(rb.invalid_action_rate_median, 0.04)
      : 0.04;
    var loopRate = rawCell && rawCell.loop_rate !== undefined
      ? toFiniteNumber(rawCell.loop_rate, 0)
      : toFiniteNumber(cm.loop_rate, 0);
    var baseLoopRate = rb.loop_rate_median !== undefined
      ? toFiniteNumber(rb.loop_rate_median, 0.022)
      : 0.022;
    var latP95 = rawCell && rawCell.latency_p95_ms !== undefined
      ? toFiniteNumber(rawCell.latency_p95_ms, 0)
      : toFiniteNumber(cm.latency_p95_ms, 0);
    var baseLatP95 = rb.latency_p95_median_ms !== undefined && toFiniteNumber(rb.latency_p95_median_ms, 0) > 0
      ? toFiniteNumber(rb.latency_p95_median_ms, 2900)
      : (latP95 > 0 ? latP95 : 2900);

    return {
      legality: {
        baseline: round1((1 - (baseInvRate <= 1 ? baseInvRate : baseInvRate / 100)) * 100),
        current: round1((1 - (invRate <= 1 ? invRate : invRate / 100)) * 100)
      },
      rubric: {
        baseline: baseScorePt,
        current: scorePt,
        delta: deltaPt,
        status: status
      },
      efficiency_loop: {
        baseline: round1(baseLoopRate <= 1 ? baseLoopRate * 100 : baseLoopRate),
        current: round1(loopRate <= 1 ? loopRate * 100 : loopRate)
      },
      dual_clock_p95: {
        baseline: Math.round(baseLatP95),
        current: Math.round(latP95 > 0 ? latP95 : baseLatP95),
        baseline_tactical_ms: Math.round(baseLatP95 * 0.85),
        current_tactical_ms: Math.round((latP95 > 0 ? latP95 : baseLatP95) * 0.85),
        baseline_realtime_ms: Math.round(baseLatP95),
        current_realtime_ms: Math.round(latP95 > 0 ? latP95 : baseLatP95)
      }
    };
  }

  function normalizeTrendBatches(raw, dailyMatrixEntries, modelRankHints, matrixIsUnitScale) {
    var batches = [];
    var hasExplicit = Array.isArray(raw.trend_batches) && raw.trend_batches.length > 0;

    if (hasExplicit) {
      var explicitVals = [];
      raw.trend_batches.forEach(function (b) {
        if (!b || typeof b !== "object" || !b.scores || typeof b.scores !== "object") return;
        Object.keys(b.scores).forEach(function (mid) {
          explicitVals.push(b.scores[mid]);
        });
      });
      var trendIsUnit = detectUnitScaleFromNumbers(explicitVals);

      raw.trend_batches.forEach(function (b, idx) {
        if (!b || typeof b !== "object") return;
        var ds = sanitizeText(b.date || "").trim();
        var rv = sanitizeText(b.rule_semver || raw.rule_semver || "1.0.0").trim();
        var label = sanitizeText(b.batch_label || (formatShortDate(ds) + " \u00b7 v" + rv)).trim();
        var scores = {};
        if (b.scores && typeof b.scores === "object") {
          Object.keys(b.scores).forEach(function (rawMid) {
            var mid = sanitizeText(rawMid).trim();
            if (!mid) return;
            var sv = scaleTo100(b.scores[rawMid], trendIsUnit);
            if (sv !== null) {
              scores[mid] = clamp(sv, 0, 100);
            }
          });
        }
        batches.push({
          idx: idx,
          date: ds || ("batch-" + (idx + 1)),
          batch_label: label,
          rule_semver: rv,
          is_caliber_change: Boolean(b.is_caliber_change),
          scores: scores
        });
      });

      /* Compute caliber change boundaries deterministically */
      for (var i = 0; i < batches.length; i++) {
        var prev = i > 0 ? batches[i - 1] : null;
        var semverChanged = Boolean(prev && prev.rule_semver !== batches[i].rule_semver);
        batches[i].prev_rule_semver = prev ? prev.rule_semver : null;
        batches[i].isCaliberBoundary = Boolean(batches[i].is_caliber_change || semverChanged);
        batches[i].idx = i;
      }
    } else if (dailyMatrixEntries && dailyMatrixEntries.length > 0) {
      /* Derive chronologically from daily_matrix grouped by (date, rule_semver) */
      var grouped = {};
      dailyMatrixEntries.forEach(function (entry) {
        if (!entry || entry.score === null) return;
        var key = entry.date + "||" + entry.rule_semver;
        if (!grouped[key]) {
          grouped[key] = {
            date: entry.date,
            rule_semver: entry.rule_semver,
            sums: {},
            counts: {}
          };
        }
        grouped[key].sums[entry.model_id] = (grouped[key].sums[entry.model_id] || 0) + entry.score;
        grouped[key].counts[entry.model_id] = (grouped[key].counts[entry.model_id] || 0) + 1;
      });

      var keys = Object.keys(grouped).sort(function (ka, kb) {
        var ga = grouped[ka];
        var gb = grouped[kb];
        if (ga.date !== gb.date) return ga.date.localeCompare(gb.date);
        return compareSemver(ga.rule_semver, gb.rule_semver);
      });

      keys.forEach(function (k, idx) {
        var g = grouped[k];
        var scores = {};
        Object.keys(g.counts).forEach(function (mid) {
          scores[mid] = round1(clamp(g.sums[mid] / g.counts[mid], 0, 100));
        });
        var prevRule = idx > 0 ? grouped[keys[idx - 1]].rule_semver : null;
        var changed = Boolean(prevRule && prevRule !== g.rule_semver);
        batches.push({
          idx: idx,
          date: g.date,
          batch_label: formatShortDate(g.date) + " \u00b7 v" + g.rule_semver,
          rule_semver: g.rule_semver,
          prev_rule_semver: prevRule,
          is_caliber_change: changed,
          isCaliberBoundary: changed,
          scores: scores
        });
      });
    }

    /* Rank up to 8 top models by presence count, then latest/average score, then model_id */
    var statsMap = {};
    batches.forEach(function (b) {
      Object.keys(b.scores).forEach(function (mid) {
        var v = b.scores[mid];
        if (typeof v !== "number" || !isFinite(v)) return;
        if (!statsMap[mid]) {
          statsMap[mid] = { model_id: mid, count: 0, sum: 0, latest: v, latestIdx: b.idx };
        }
        statsMap[mid].count++;
        statsMap[mid].sum += v;
        if (b.idx >= statsMap[mid].latestIdx) {
          statsMap[mid].latest = v;
          statsMap[mid].latestIdx = b.idx;
        }
      });
    });

    var ranked = Object.keys(statsMap).map(function (mid) {
      var st = statsMap[mid];
      var hint = modelRankHints && modelRankHints[mid] !== undefined ? modelRankHints[mid] : 0;
      return {
        model_id: mid,
        count: st.count,
        avg: st.sum / st.count,
        latest: st.latest,
        hint: hint
      };
    }).sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      if (Math.abs(b.latest - a.latest) > 0.05) return b.latest - a.latest;
      if (Math.abs(b.avg - a.avg) > 0.05) return b.avg - a.avg;
      if (a.hint !== b.hint) return a.hint - b.hint;
      return a.model_id.localeCompare(b.model_id);
    });

    var seriesModels = ranked.slice(0, TREND_MAX_MODELS).map(function (item, slotIdx) {
      var pal = TREND_SERIES_PALETTE[slotIdx % TREND_SERIES_PALETTE.length];
      return {
        model_id: item.model_id,
        slot: slotIdx,
        colorVar: "var(--maiq-series-" + slotIdx + ")",
        lightColor: pal.light,
        darkColor: pal.dark,
        dashed: slotIdx >= 4,
        presentCount: item.count
      };
    });

    var latestRule = batches.length ? batches[batches.length - 1].rule_semver : (raw.rule_semver || "1.0.0");
    var hasCaliberChanges = batches.some(function (b) { return b.isCaliberBoundary; });
    var uniqueRules = [];
    batches.forEach(function (b) {
      if (uniqueRules.indexOf(b.rule_semver) === -1) uniqueRules.push(b.rule_semver);
    });

    return {
      source: hasExplicit ? "trend_batches" : (batches.length ? "daily_matrix" : "none"),
      batches: batches,
      models: seriesModels,
      latestRuleSemver: latestRule,
      uniqueRules: uniqueRules,
      hasCaliberChanges: hasCaliberChanges,
      unitScaled: Boolean(matrixIsUnitScale)
    };
  }

  function normalizeIqData(rawInput, origin) {
    var raw = rawInput && typeof rawInput === "object" ? rawInput : {};
    var schemaVersion = sanitizeText(raw.schema_version || "1.0");
    var generatedAt = sanitizeText(raw.generated_at || "");
    var canarySuiteVersion = sanitizeText(raw.canary_suite_version || raw.suite_version || "canary-v1.0.0");
    var ruleSemver = sanitizeText(raw.rule_semver || (root.MA_SSOT && root.MA_SSOT.rule_semver) || "1.0.0");

    /* Detect numeric scale separately for matrix vs models[].dims so 0..1 never leaks as 0.8pt */
    var matrixSampleNums = [];
    if (Array.isArray(raw.daily_matrix)) {
      raw.daily_matrix.forEach(function (entry) {
        if (!entry || typeof entry !== "object") return;
        matrixSampleNums.push(entry.score, entry.rubric_score, entry.baseline_score, entry.baseline);
      });
    } else if (raw.daily_matrix && typeof raw.daily_matrix === "object") {
      Object.keys(raw.daily_matrix).forEach(function (k1) {
        var v1 = raw.daily_matrix[k1];
        if (Array.isArray(v1)) {
          v1.forEach(function (e) { if (e && typeof e === "object") matrixSampleNums.push(e.score, e.rubric_score, e.baseline_score); });
        }
      });
    }
    var dimsSampleNums = [];
    if (Array.isArray(raw.models)) {
      raw.models.forEach(function (m) {
        if (!m || typeof m !== "object") return;
        if (m.current_metrics && m.current_metrics.score !== undefined) matrixSampleNums.push(m.current_metrics.score);
        if (m.rolling_baseline && m.rolling_baseline.score_median !== undefined) matrixSampleNums.push(m.rolling_baseline.score_median);
        if (m.dims && typeof m.dims === "object" && !Array.isArray(m.dims)) {
          Object.keys(m.dims).forEach(function (dk) {
            var dObj = m.dims[dk];
            if (dObj && typeof dObj === "object") {
              dimsSampleNums.push(dObj.score, dObj.baseline_score);
            }
          });
        }
      });
    } else if (raw.models && typeof raw.models === "object") {
      Object.keys(raw.models).forEach(function (mk) {
        var m = raw.models[mk];
        if (m && typeof m === "object" && m.dims && typeof m.dims === "object") {
          Object.keys(m.dims).forEach(function (dk) {
            var dObj = m.dims[dk];
            if (dObj && typeof dObj === "object") dimsSampleNums.push(dObj.score, dObj.baseline_score);
          });
        }
      });
    }

    var matrixIsUnitScale = detectUnitScaleFromNumbers(matrixSampleNums);
    var dimsIsUnitScale = detectUnitScaleFromNumbers(dimsSampleNums);

    var modelMap = {};
    var modelOrder = [];
    var modelRankHints = {};
    var dimSet = {};
    var dimOrder = [];
    var dateSet = {};
    var cells = [];
    var cellIndex = {};
    var dimCellsByModelDim = {};
    var dailyMatrixEntries = [];
    var modelDayMatrix = {};
    var hasExplicitDimMatrixCells = false;

    function registerModel(id, meta) {
      var mid = sanitizeText(id || "").trim();
      if (!mid) return null;
      if (!modelMap[mid]) {
        modelMap[mid] = {
          model_id: mid,
          display_name: sanitizeText((meta && (meta.display_name || meta.name)) || mid),
          provider: sanitizeText((meta && meta.provider) || ""),
          status: normalizeStatus(meta && meta.status),
          latest_date: sanitizeText((meta && meta.latest_date) || ""),
          raw: meta || {}
        };
        modelRankHints[mid] = modelOrder.length;
        modelOrder.push(mid);
      } else if (meta) {
        if (!modelMap[mid].provider && meta.provider) modelMap[mid].provider = sanitizeText(meta.provider);
        if (!modelMap[mid].latest_date && meta.latest_date) modelMap[mid].latest_date = sanitizeText(meta.latest_date);
        if (meta.status) modelMap[mid].status = worstStatus(modelMap[mid].status, meta.status);
        if (!modelMap[mid].raw || Object.keys(modelMap[mid].raw).length === 0) modelMap[mid].raw = meta;
      }
      return mid;
    }

    function registerDim(dimId, meta) {
      var did = sanitizeText(dimId || "").trim();
      if (!did) return "arithmetic_planning";
      if (!dimSet[did]) {
        var canon = getDimMeta(did);
        dimSet[did] = {
          id: did,
          short_zh: sanitizeText((meta && meta.short_zh) || canon.short_zh),
          name_zh: sanitizeText((meta && meta.name_zh) || canon.name_zh)
        };
        dimOrder.push(did);
      }
      return did;
    }

    function registerDate(d) {
      var ds = sanitizeText(d || "").trim();
      if (!ds) ds = "2026-12-26";
      dateSet[ds] = true;
      return ds;
    }

    function buildCellObject(rawCell, mid, did, ds, isUnitScale, sourceKind) {
      var mObj = modelMap[mid] || { model_id: mid, provider: "", status: "HEALTHY", raw: {} };
      var mMeta = mObj.raw || {};
      var rb = mMeta.rolling_baseline || {};
      var cm = mMeta.current_metrics || {};

      var status = normalizeStatus(rawCell.status || rawCell.health_status || rawCell.severity || mObj.status);

      /* Honest null handling: NEVER coerce null/undefined to 0! */
      var rawScoreVal = rawCell.score !== undefined ? parseNullableFinite(rawCell.score)
        : (rawCell.rubric_score !== undefined ? parseNullableFinite(rawCell.rubric_score) : null);
      var rawBaseVal = rawCell.baseline_score !== undefined ? parseNullableFinite(rawCell.baseline_score)
        : (rawCell.baseline !== undefined ? parseNullableFinite(rawCell.baseline) : null);

      /* For daily_matrix rows without baseline_score, borrow model rolling_baseline median when available */
      if (rawBaseVal === null && sourceKind === "matrix" && rb.score_median !== undefined && parseNullableFinite(rb.score_median) !== null) {
        var rbMed = Number(rb.score_median);
        rawBaseVal = rbMed > 0 ? rbMed : null;
      }

      var score = scaleTo100(rawScoreVal, isUnitScale);
      var baseScore = scaleTo100(rawBaseVal, isUnitScale);

      /* For delta, normalize scale consistently */
      var delta = null;
      var rawDelta = rawCell.delta !== undefined ? parseNullableFinite(rawCell.delta)
        : (rawCell.score_delta !== undefined ? parseNullableFinite(rawCell.score_delta) : null);
      if (rawDelta !== null) {
        delta = isUnitScale ? round1(rawDelta * 100.0) : round1(rawDelta);
      } else if (score !== null && baseScore !== null) {
        delta = round1(score - baseScore);
      }

      var cellRule = sanitizeText(rawCell.rule_semver || (cm && cm.rule_semver) || ruleSemver);
      var cellCanary = sanitizeText(rawCell.canary_id || rawCell.canary_suite_version || canarySuiteVersion);
      var sampleN = rawCell.sample_count !== undefined ? parseNullableFinite(rawCell.sample_count)
        : (rawCell.matches !== undefined ? parseNullableFinite(rawCell.matches)
          : (cm.total_calls !== undefined ? parseNullableFinite(cm.total_calls) : null));
      var sampleCount = sampleN === null ? 0 : Math.max(0, Math.round(sampleN));

      var dimMeta = dimSet[did] || getDimMeta(did);
      var enrichedRaw = Object.assign({}, rawCell);
      if (!enrichedRaw.tracks) {
        enrichedRaw.tracks = buildTracksFromModelMetrics(mMeta, score, baseScore, delta, status, rawCell);
      }
      var tracks = score === null ? null : normalizeTracks(enrichedRaw, score, baseScore, status, isUnitScale);
      var cotDiff = normalizeCotDiff(rawCell, mObj, dimMeta, status, ds, cellRule, cellCanary, isUnitScale, origin, score, baseScore);

      return {
        key: mid + "||" + did + "||" + ds,
        model_id: mid,
        dim: did,
        dim_short_zh: dimMeta.short_zh,
        dim_name_zh: dimMeta.name_zh,
        date: ds,
        status: status,
        score: score,
        baseline_score: baseScore,
        delta: delta,
        rule_semver: cellRule,
        canary_suite_version: cellCanary,
        canary_id: sanitizeText(rawCell.canary_id || cotDiff.canary_id || cellCanary),
        cot_excerpt: sanitizeText(rawCell.cot_excerpt || ""),
        sample_count: sampleCount,
        root_cause: sanitizeText(rawCell.root_cause || cotDiff.root_cause_label_zh || STATUS_META[status].cause_zh),
        tracks: tracks,
        cot_diff: cotDiff,
        source_kind: sourceKind,
        is_missing: score === null
      };
    }

    function pushExplicitDimCell(rawCell, fallbackModel, fallbackDim, fallbackDate, isUnitScale, sourceKind) {
      if (!rawCell || typeof rawCell !== "object") return;
      var mid = registerModel(rawCell.model_id || rawCell.model || fallbackModel, sourceKind === "dim" ? null : rawCell);
      if (!mid) return;
      var did = registerDim(rawCell.dim || rawCell.dimension || fallbackDim || "arithmetic_planning");
      var ds = registerDate(rawCell.date || rawCell.day || fallbackDate || (modelMap[mid].latest_date || (generatedAt ? generatedAt.slice(0, 10) : "2026-12-26")));
      var cell = buildCellObject(rawCell, mid, did, ds, isUnitScale, sourceKind);

      if (sourceKind === "dim") {
        cell.is_infra_null = (cell.score === null && cell.sample_count > 0);
        if (cell.is_infra_null && (!rawCell.status || normalizeStatus(rawCell.status) === "HEALTHY")) {
          cell.status = "INFRA_OR_WATCH";
        }
        dimCellsByModelDim[mid + "||" + did] = cell;
        if (!cell.is_missing || cell.is_infra_null) {
          if (cellIndex[cell.key] === undefined) {
            cellIndex[cell.key] = cells.length;
            cells.push(cell);
          }
        }
        return;
      }

      hasExplicitDimMatrixCells = true;
      if (cellIndex[cell.key] !== undefined) {
        cells[cellIndex[cell.key]] = cell;
      } else {
        cellIndex[cell.key] = cells.length;
        cells.push(cell);
      }
    }

    /* Seed canonical 6 dims first, then allow custom dims appended */
    if (Array.isArray(raw.dims) && raw.dims.length) {
      raw.dims.forEach(function (d) {
        if (typeof d === "string") registerDim(d);
        else if (d && d.id) registerDim(d.id, d);
      });
    }
    CANONICAL_DIMS.forEach(function (d) { registerDim(d.id, d); });

    if (Array.isArray(raw.dates)) {
      raw.dates.forEach(registerDate);
    }

    /* Parse raw.models (array or keyed object) including real models[].dims */
    if (Array.isArray(raw.models)) {
      raw.models.forEach(function (m) {
        if (typeof m === "string") {
          registerModel(m, {});
          return;
        }
        if (!m || typeof m !== "object") return;
        var mid = registerModel(m.model_id || m.id || m.name || m.display_name, m);
        if (!mid) return;
        var mDate = m.latest_date || (generatedAt ? generatedAt.slice(0, 10) : "2026-12-26");
        if (m.days && typeof m.days === "object") {
          if (Array.isArray(m.days)) {
            m.days.forEach(function (dayEntry) {
              pushExplicitDimCell(dayEntry, mid, dayEntry && (dayEntry.dim || dayEntry.dimension), dayEntry && (dayEntry.date || dayEntry.day), matrixIsUnitScale, "matrix");
            });
          } else {
            Object.keys(m.days).forEach(function (dayKey) {
              var val = m.days[dayKey];
              if (val && typeof val === "object") {
                if (val.dims && typeof val.dims === "object") {
                  Object.keys(val.dims).forEach(function (dk) {
                    pushExplicitDimCell(val.dims[dk], mid, dk, dayKey, dimsIsUnitScale, "dim");
                  });
                } else {
                  pushExplicitDimCell(val, mid, val.dim || val.dimension, dayKey, matrixIsUnitScale, "matrix");
                }
              }
            });
          }
        }
        if (m.dims && typeof m.dims === "object" && !Array.isArray(m.dims)) {
          Object.keys(m.dims).forEach(function (dk) {
            var dObj = m.dims[dk];
            if (dObj && typeof dObj === "object") {
              pushExplicitDimCell(dObj, mid, dk, dObj.date || dObj.day || mDate, dimsIsUnitScale, "dim");
            }
          });
        }
      });
    } else if (raw.models && typeof raw.models === "object") {
      Object.keys(raw.models).forEach(function (mk) {
        var m = raw.models[mk];
        registerModel(mk, m && typeof m === "object" ? m : {});
        if (m && typeof m === "object" && m.dims && typeof m.dims === "object") {
          Object.keys(m.dims).forEach(function (dk) {
            var dObj = m.dims[dk];
            if (dObj && typeof dObj === "object") {
              pushExplicitDimCell(dObj, mk, dk, dObj.date || dObj.day, dimsIsUnitScale, "dim");
            }
          });
        }
      });
    }

    /* Parse raw.daily_matrix — separate explicit per-dim cells vs model-level daily rows */
    function ingestDailyEntry(entry, fallbackModel, fallbackDim, fallbackDate) {
      if (!entry || typeof entry !== "object") return;
      var explicitDim = entry.dim || entry.dimension || fallbackDim;
      var mid = registerModel(entry.model_id || entry.model || fallbackModel, null);
      if (!mid) return;
      var ds = registerDate(entry.date || entry.day || fallbackDate || (generatedAt ? generatedAt.slice(0, 10) : "2026-12-26"));
      if (explicitDim) {
        pushExplicitDimCell(entry, mid, explicitDim, ds, matrixIsUnitScale, "matrix");
      } else {
        /* Model-level daily row (real iq_health.json): do NOT mislabel as arithmetic_planning! */
        var cellObj = buildCellObject(entry, mid, "overall", ds, matrixIsUnitScale, "matrix");
        dailyMatrixEntries.push(cellObj);
        var mk = mid + "||" + ds;
        var prev = modelDayMatrix[mk];
        if (!prev || compareSemver(cellObj.rule_semver, prev.rule_semver) >= 0) {
          modelDayMatrix[mk] = cellObj;
        }
      }
    }

    var dm = raw.daily_matrix;
    if (Array.isArray(dm)) {
      dm.forEach(function (entry) {
        if (!entry || typeof entry !== "object") return;
        if (Array.isArray(entry.cells)) {
          entry.cells.forEach(function (c) {
            ingestDailyEntry(c, entry.model_id, entry.dim, entry.date || entry.day);
          });
        } else if (entry.models && typeof entry.models === "object" && !entry.model_id) {
          var rowDate = entry.date || entry.day;
          if (Array.isArray(entry.models)) {
            entry.models.forEach(function (mc) { ingestDailyEntry(mc, mc && mc.model_id, mc && mc.dim, rowDate); });
          } else {
            Object.keys(entry.models).forEach(function (mk) {
              ingestDailyEntry(entry.models[mk], mk, entry.dim, rowDate);
            });
          }
        } else if (entry.model_id || entry.model) {
          ingestDailyEntry(entry, null, null, null);
        }
      });
    } else if (dm && typeof dm === "object") {
      Object.keys(dm).forEach(function (k1) {
        var v1 = dm[k1];
        if (!v1 || typeof v1 !== "object") return;
        var k1IsDate = /^\d{4}-\d{2}-\d{2}/.test(k1);
        if (Array.isArray(v1)) {
          v1.forEach(function (item) {
            ingestDailyEntry(item, k1IsDate ? null : k1, null, k1IsDate ? k1 : null);
          });
        } else {
          Object.keys(v1).forEach(function (k2) {
            var v2 = v1[k2];
            if (!v2 || typeof v2 !== "object") return;
            var k2IsDate = /^\d{4}-\d{2}-\d{2}/.test(k2);
            if (v2.score !== undefined || v2.status !== undefined || v2.rubric_score !== undefined || v2.delta !== undefined) {
              if (k1IsDate) ingestDailyEntry(v2, k2, v2.dim || v2.dimension, k1);
              else if (k2IsDate) ingestDailyEntry(v2, k1, v2.dim || v2.dimension, k2);
              else ingestDailyEntry(v2, k1, k2, v2.date || v2.day);
            } else {
              Object.keys(v2).forEach(function (k3) {
                var v3 = v2[k3];
                if (v3 && typeof v3 === "object") {
                  if (k1IsDate) ingestDailyEntry(v3, k2, k3, k1);
                  else if (k2IsDate) ingestDailyEntry(v3, k1, k3, k2);
                  else ingestDailyEntry(v3, k1, k2, k3);
                }
              });
            }
          });
        }
      });
    }

    if (!modelOrder.length) {
      CANONICAL_MODELS.forEach(function (m) { registerModel(m.model_id, m); });
    }
    var dates = Object.keys(dateSet).sort();
    if (!dates.length) {
      dates = [generatedAt ? generatedAt.slice(0, 10) : "2026-12-26"];
    }

    /* Fast lookup map */
    var byKey = {};
    var modelWorst = {};
    modelOrder.forEach(function (mid) {
      modelWorst[mid] = modelMap[mid].status || "HEALTHY";
    });
    cells.forEach(function (c) {
      byKey[c.key] = c;
      if (!c.is_missing || c.is_infra_null) modelWorst[c.model_id] = worstStatus(modelWorst[c.model_id], c.status);
    });
    dailyMatrixEntries.forEach(function (c) {
      if (!c.is_missing) modelWorst[c.model_id] = worstStatus(modelWorst[c.model_id], c.status);
    });

    /* Sort models: those with active finite/attempted dimension entries first (preserving original relative order) */
    var orderedModels = modelOrder.map(function (mid, idx) {
      var dimCount = 0;
      for (var i = 0; i < dimOrder.length; i++) {
        var dc = dimCellsByModelDim[mid + "||" + dimOrder[i]];
        if (dc && (!dc.is_missing || dc.is_infra_null)) dimCount++;
      }
      return {
        model_id: mid,
        display_name: modelMap[mid].display_name || mid,
        provider: modelMap[mid].provider,
        status: modelWorst[mid] || "HEALTHY",
        latest_date: modelMap[mid].latest_date || dates[dates.length - 1],
        dimCount: dimCount,
        origIdx: idx
      };
    }).sort(function (a, b) {
      var ah = a.dimCount > 0 ? 1 : 0;
      var bh = b.dimCount > 0 ? 1 : 0;
      if (bh !== ah) return bh - ah;
      return a.origIdx - b.origIdx;
    });

    /* Normalize alerts (handling both S4 title/dim/date and scorer summary_zh/latest_date) */
    var alerts = [];
    if (Array.isArray(raw.alerts)) {
      raw.alerts.forEach(function (a, idx) {
        if (!a || typeof a !== "object") return;
        var st = normalizeStatus(a.status || a.severity || a.level || "INFRA_OR_WATCH");
        var mid = sanitizeText(a.model_id || a.model || (modelOrder[0] || ""));
        var did = sanitizeText(a.dim || a.dimension || "");
        if (!did && mid) {
          /* Pick first dim with worst status for this model so alert click lands on real dim data */
          var bestDid = dimOrder[0] || "arithmetic_planning";
          var bestRank = -1;
          for (var di = 0; di < dimOrder.length; di++) {
            var dc = dimCellsByModelDim[mid + "||" + dimOrder[di]];
            if (dc && !dc.is_missing && STATUS_RANK[dc.status] > bestRank) {
              bestRank = STATUS_RANK[dc.status];
              bestDid = dimOrder[di];
            }
          }
          did = bestDid;
        }
        var ds = sanitizeText(a.date || a.day || a.latest_date || dates[dates.length - 1]);
        var rc = sanitizeText(a.root_cause || a.cause || (Array.isArray(a.reason_codes) ? a.reason_codes.join(", ") : "") || STATUS_META[st].cause_zh);
        alerts.push({
          id: sanitizeText(a.id || a.alert_id || ("alert-" + idx)),
          model_id: mid,
          dim: did || dimOrder[0] || "arithmetic_planning",
          date: ds,
          status: st,
          root_cause: rc,
          title: sanitizeText(a.title || a.summary || a.summary_zh || (mid + " \u00b7 " + getDimMeta(did).short_zh + " " + STATUS_META[st].label_zh)),
          detail: sanitizeText(a.detail || a.message || a.description || (a.cot_diff_ref ? "ref: " + a.cot_diff_ref : ""))
        });
      });
    }

    var derivedOverall = "HEALTHY";
    if (raw.overall_status) {
      derivedOverall = normalizeStatus(raw.overall_status);
    } else {
      cells.forEach(function (c) { if (!c.is_missing) derivedOverall = worstStatus(derivedOverall, c.status); });
      dailyMatrixEntries.forEach(function (c) { if (!c.is_missing) derivedOverall = worstStatus(derivedOverall, c.status); });
      alerts.forEach(function (a) { derivedOverall = worstStatus(derivedOverall, a.status); });
    }

    var dims = dimOrder.map(function (id) { return dimSet[id]; });
    var trend = normalizeTrendBatches(raw, dailyMatrixEntries, modelRankHints, matrixIsUnitScale);

    /* Ensure rule_semver reflects latest trend batch if not explicitly higher */
    if (!raw.rule_semver && trend.latestRuleSemver) {
      ruleSemver = trend.latestRuleSemver;
    }

    return {
      origin: origin,
      schema_version: schemaVersion,
      generated_at: generatedAt || "2026-12-26T00:00:00Z",
      overall_status: derivedOverall,
      canary_suite_version: canarySuiteVersion,
      rule_semver: ruleSemver,
      models: orderedModels,
      dims: dims,
      dates: dates,
      cells: cells,
      byKey: byKey,
      dimCellsByModelDim: dimCellsByModelDim,
      dailyMatrixEntries: dailyMatrixEntries,
      modelDayMatrix: modelDayMatrix,
      hasExplicitDimMatrixCells: hasExplicitDimMatrixCells,
      trend: trend,
      alerts: alerts
    };
  }

  function findCell(data, modelId, dimId, dateStr) {
    /* 1. Exact (model, dim, date) match from explicit daily_matrix or dim cell */
    var exact = data.byKey[modelId + "||" + dimId + "||" + dateStr];
    if (exact && !exact.is_missing) return exact;

    /* 2. Latest explicit (model, dim) matrix cell if present */
    if (data.hasExplicitDimMatrixCells) {
      for (var i = data.cells.length - 1; i >= 0; i--) {
        var c = data.cells[i];
        if (c.source_kind === "matrix" && c.model_id === modelId && c.dim === dimId && !c.is_missing) {
          return c;
        }
      }
    }

    /* 3. Per-dimension real snapshot from models[].dims[dimId] (finite score OR infra-null attempted canary) */
    var dimCell = data.dimCellsByModelDim[modelId + "||" + dimId];
    if (dimCell && (!dimCell.is_missing || dimCell.is_infra_null)) {
      return dimCell;
    }

    /* 4. Honest empty placeholder when BOTH daily_matrix and models[].dims lack a finite score and sample_count === 0 */
    var dm = getDimMeta(dimId);
    var excerptNote = (dimCell && dimCell.cot_excerpt) ? dimCell.cot_excerpt : "当前维度与日期组合暂无有效评分记录。";
    var canaryNote = (dimCell && dimCell.canary_id) ? dimCell.canary_id : data.canary_suite_version;
    return {
      key: modelId + "||" + dimId + "||" + dateStr,
      model_id: modelId,
      dim: dimId,
      dim_short_zh: dm.short_zh,
      dim_name_zh: dm.name_zh,
      date: dateStr,
      status: "HEALTHY",
      score: null,
      baseline_score: null,
      delta: null,
      rule_semver: data.rule_semver,
      canary_suite_version: data.canary_suite_version,
      canary_id: canaryNote,
      cot_excerpt: excerptNote,
      sample_count: 0,
      root_cause: "该维度暂无 Canary 有效采样记录",
      tracks: null,
      cot_diff: {
        summary_zh: excerptNote,
        root_cause_type: "healthy",
        root_cause_label_zh: "无数据",
        canary_id: canaryNote,
        baseline: ["暂无基线记录"],
        today: [excerptNote],
        diff_lines: [{ type: "ctx", text: "暂无采样记录（score = null）" }]
      },
      is_missing: true
    };
  }

  function aggregateModelDayCell(data, modelId, dateStr) {
    /* Prefer real model-level daily_matrix entry (e.g. from iq_health.json) */
    var dayEntry = data.modelDayMatrix[modelId + "||" + dateStr];
    if (dayEntry && !dayEntry.is_missing) {
      return {
        model_id: modelId,
        date: dateStr,
        dim: data.dims[0] ? data.dims[0].id : "arithmetic_planning",
        dim_short_zh: "v" + dayEntry.rule_semver,
        status: dayEntry.status,
        score: dayEntry.score,
        delta: dayEntry.delta,
        count: 1,
        representative: dayEntry
      };
    }

    var matches = [];
    for (var i = 0; i < data.dims.length; i++) {
      var c = data.byKey[modelId + "||" + data.dims[i].id + "||" + dateStr];
      if (c && !c.is_missing) matches.push(c);
    }
    if (!matches.length) return null;
    var worst = "HEALTHY";
    var worstCell = matches[0];
    var sumScore = 0;
    var sumDelta = 0;
    var deltaCount = 0;
    matches.forEach(function (c) {
      var cDelta = c.delta === null ? 0 : c.delta;
      var wDelta = worstCell.delta === null ? 0 : worstCell.delta;
      if (STATUS_RANK[c.status] > STATUS_RANK[worst] || (c.status === worst && cDelta < wDelta)) {
        worst = c.status;
        worstCell = c;
      }
      sumScore += c.score;
      if (c.delta !== null) {
        sumDelta += c.delta;
        deltaCount++;
      }
    });
    return {
      model_id: modelId,
      date: dateStr,
      dim: worstCell.dim,
      dim_short_zh: worstCell.dim_short_zh,
      status: worst,
      score: round1(sumScore / matches.length),
      delta: deltaCount ? round1(sumDelta / deltaCount) : null,
      count: matches.length,
      representative: worstCell
    };
  }

  function computeTrackSeries(data, statusFilter) {
    var sourceCells = data.dailyMatrixEntries.length ? data.dailyMatrixEntries : data.cells;
    var dates = data.dates;
    var result = {
      legality: { values: [], baseline: 0, current: 0, delta: 0, status: "HEALTHY" },
      rubric: { values: [], baseline: 0, current: 0, delta: 0, status: "HEALTHY" },
      efficiency_loop: { values: [], baseline: 0, current: 0, delta: 0, status: "HEALTHY" },
      dual_clock_p95: { values: [], baseline: 0, current: 0, delta: 0, status: "HEALTHY", tacticalCurrent: 0, tacticalDelta: 0 }
    };

    dates.forEach(function (ds) {
      var nLeg = 0, sLeg = 0, bLeg = 0;
      var nRub = 0, sRub = 0, bRub = 0, nbRub = 0;
      var nEff = 0, sEff = 0, bEff = 0;
      var nP95 = 0, sP95 = 0, bP95 = 0, sP95T = 0, bP95T = 0;

      sourceCells.forEach(function (c) {
        if (c.date !== ds || !c.tracks || c.is_missing) return;
        if (statusFilter && statusFilter !== "ALL" && c.status !== statusFilter) return;
        nLeg++;
        sLeg += c.tracks.legality.current;
        bLeg += c.tracks.legality.baseline;
        if (c.tracks.rubric.current !== null) {
          nRub++;
          sRub += c.tracks.rubric.current;
          if (c.tracks.rubric.baseline !== null) {
            nbRub++;
            bRub += c.tracks.rubric.baseline;
          }
        }
        nEff++;
        sEff += c.tracks.efficiency_loop.current;
        bEff += c.tracks.efficiency_loop.baseline;
        if (c.tracks.dual_clock_p95.current > 0) {
          nP95++;
          sP95 += c.tracks.dual_clock_p95.current_realtime_ms;
          bP95 += c.tracks.dual_clock_p95.baseline_realtime_ms;
          sP95T += c.tracks.dual_clock_p95.current_tactical_ms;
          bP95T += c.tracks.dual_clock_p95.baseline_tactical_ms;
        }
      });

      if (nLeg > 0) {
        result.legality.values.push({ date: ds, cur: round1(sLeg / nLeg), base: round1(bLeg / nLeg) });
      }
      if (nRub > 0) {
        var rCur = round1(sRub / nRub);
        var rBase = nbRub > 0 ? round1(bRub / nbRub) : rCur;
        result.rubric.values.push({ date: ds, cur: rCur, base: rBase });
      }
      if (nEff > 0) {
        result.efficiency_loop.values.push({ date: ds, cur: round1(sEff / nEff), base: round1(bEff / nEff) });
      }
      if (nP95 > 0) {
        result.dual_clock_p95.values.push({ date: ds, cur: Math.round(sP95 / nP95), base: Math.round(bP95 / nP95), curT: Math.round(sP95T / nP95), baseT: Math.round(bP95T / nP95) });
      }
    });

    function finalize(obj, isLatency) {
      if (!obj.values.length) return;
      var last = obj.values[obj.values.length - 1];
      obj.current = last.cur;
      obj.baseline = last.base;
      obj.delta = isLatency ? Math.round(last.cur - last.base) : round1(last.cur - last.base);
      if (isLatency && last.curT !== undefined) {
        obj.tacticalCurrent = last.curT;
        obj.tacticalDelta = Math.round(last.curT - last.baseT);
      }
    }

    finalize(result.legality, false);
    finalize(result.rubric, false);
    finalize(result.efficiency_loop, false);
    finalize(result.dual_clock_p95, true);

    result.legality.status = result.legality.delta <= -2.0 ? "CONFIRMED_DEGRADED" : (result.legality.delta <= -0.6 ? "INFRA_OR_WATCH" : "HEALTHY");
    result.rubric.status = result.rubric.delta <= -4.0 ? "CONFIRMED_DEGRADED" : (result.rubric.delta <= -1.2 ? "INFRA_OR_WATCH" : (data.overall_status === "VERSION_SHIFT" ? "VERSION_SHIFT" : "HEALTHY"));
    result.efficiency_loop.status = result.efficiency_loop.delta >= 2.5 ? "CONFIRMED_DEGRADED" : (result.efficiency_loop.delta >= 0.8 ? "INFRA_OR_WATCH" : "HEALTHY");
    result.dual_clock_p95.status = result.dual_clock_p95.delta >= 600 ? "INFRA_OR_WATCH" : (result.dual_clock_p95.delta >= 200 ? "VERSION_SHIFT" : "HEALTHY");

    if (statusFilter && statusFilter !== "ALL" && result.rubric.values.length) {
      result.rubric.status = statusFilter;
    }

    return result;
  }

  /* ---------------- Scoped Styles (Codex Gray + Carbon Dark, ZERO GREEN) ---------------- */

  function ensureStylesInjected() {
    if (!root.document) return;
    if (root.document.getElementById(STYLE_ID)) return;

    var css = [
      /* Header IQ pill safe styling hooks */
      "#maHeaderIqPill[data-iq-status] {",
      "  display: inline-flex; align-items: center; gap: 5px;",
      "  font-variant-numeric: tabular-nums; white-space: nowrap;",
      "  border: 0; box-shadow: none; cursor: pointer;",
      "  padding: 5px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; line-height: 1.2;",
      "  transition: background-color 140ms cubic-bezier(0.2, 0.7, 0.3, 1), color 140ms cubic-bezier(0.2, 0.7, 0.3, 1);",
      "}",
      "#maHeaderIqPill[data-iq-status]:focus-visible { outline: 2px solid #2563EB; outline-offset: 2px; }",
      "#maHeaderIqPill[data-iq-status=\"HEALTHY\"] { background: #EFF6FF; color: #1D4ED8; }",
      "#maHeaderIqPill[data-iq-status=\"VERSION_SHIFT\"] { background: #F5F3FF; color: #6D28D9; }",
      "#maHeaderIqPill[data-iq-status=\"INFRA_OR_WATCH\"] { background: #FFFBEB; color: #92400E; }",
      "#maHeaderIqPill[data-iq-status=\"CONFIRMED_DEGRADED\"] { background: #FEF2F2; color: #B91C1C; }",
      "#maHeaderIqPill .maiq-pill-count { font-size: 11px; opacity: 0.85; padding-left: 2px; font-variant-numeric: tabular-nums; }",
      "#maHeaderIqPill .maiq-pill-sym { font-size: 10px; line-height: 1; }",
      "[data-theme=\"dark\"] #maHeaderIqPill[data-iq-status=\"HEALTHY\"], .dark #maHeaderIqPill[data-iq-status=\"HEALTHY\"] { background: rgba(59,130,246,0.16); color: #93C5FD; }",
      "[data-theme=\"dark\"] #maHeaderIqPill[data-iq-status=\"VERSION_SHIFT\"], .dark #maHeaderIqPill[data-iq-status=\"VERSION_SHIFT\"] { background: rgba(139,92,246,0.16); color: #C4B5FD; }",
      "[data-theme=\"dark\"] #maHeaderIqPill[data-iq-status=\"INFRA_OR_WATCH\"], .dark #maHeaderIqPill[data-iq-status=\"INFRA_OR_WATCH\"] { background: rgba(245,158,11,0.16); color: #FCD34D; }",
      "[data-theme=\"dark\"] #maHeaderIqPill[data-iq-status=\"CONFIRMED_DEGRADED\"], .dark #maHeaderIqPill[data-iq-status=\"CONFIRMED_DEGRADED\"] { background: rgba(239,68,68,0.16); color: #FCA5A5; }",
      "@media (prefers-color-scheme: dark) {",
      "  html:not([data-theme=\"light\"]):not(.light) #maHeaderIqPill[data-iq-status=\"HEALTHY\"] { background: rgba(59,130,246,0.16); color: #93C5FD; }",
      "  html:not([data-theme=\"light\"]):not(.light) #maHeaderIqPill[data-iq-status=\"VERSION_SHIFT\"] { background: rgba(139,92,246,0.16); color: #C4B5FD; }",
      "  html:not([data-theme=\"light\"]):not(.light) #maHeaderIqPill[data-iq-status=\"INFRA_OR_WATCH\"] { background: rgba(245,158,11,0.16); color: #FCD34D; }",
      "  html:not([data-theme=\"light\"]):not(.light) #maHeaderIqPill[data-iq-status=\"CONFIRMED_DEGRADED\"] { background: rgba(239,68,68,0.16); color: #FCA5A5; }",
      "}",

      /* Root light tokens: Codex Gray + ZERO-GREEN series palette */
      ".maiq-root {",
      "  --maiq-bg: #FFFFFF;",
      "  --maiq-surface: #F9F9F9;",
      "  --maiq-hover: #F3F3F3;",
      "  --maiq-selected: #EEEFEF;",
      "  --maiq-divider: #E6E7E9;",
      "  --maiq-heading: #202123;",
      "  --maiq-ink: #4E5052;",
      "  --maiq-muted: #646669;",
      "  --maiq-primary-bg: #191C1D;",
      "  --maiq-primary-ink: #FFFFFF;",
      "  --maiq-focus: #2563EB;",
      "  --maiq-healthy-ink: #1D4ED8;",
      "  --maiq-healthy-dot: #2563EB;",
      "  --maiq-healthy-bg: #EFF6FF;",
      "  --maiq-healthy-hover: #DBEAFE;",
      "  --maiq-shift-ink: #6D28D9;",
      "  --maiq-shift-dot: #7C3AED;",
      "  --maiq-shift-bg: #F5F3FF;",
      "  --maiq-shift-hover: #EDE9FE;",
      "  --maiq-watch-ink: #92400E;",
      "  --maiq-watch-dot: #B45309;",
      "  --maiq-watch-bg: #FFFBEB;",
      "  --maiq-watch-hover: #FEF3C7;",
      "  --maiq-degraded-ink: #B91C1C;",
      "  --maiq-degraded-dot: #A33131;",
      "  --maiq-degraded-bg: #FEF2F2;",
      "  --maiq-degraded-hover: #FEE2E2;",
      "  --maiq-diff-del-bg: rgba(220, 38, 38, 0.08);",
      "  --maiq-diff-del-ink: #991B1B;",
      "  --maiq-diff-add-bg: rgba(37, 99, 235, 0.08);",
      "  --maiq-diff-add-ink: #1E40AF;",
      "  --maiq-diff-shift-bg: rgba(124, 58, 237, 0.08);",
      "  --maiq-diff-shift-ink: #5B21B6;",
      "  --maiq-band-fill: rgba(124, 58, 237, 0.07);",
      "  --maiq-tip-shadow: 0 8px 24px rgba(17, 24, 39, 0.12);",
      "  --maiq-drawer-shadow: -8px 0 28px rgba(17, 24, 39, 0.10);",
      "  --maiq-series-0: #2563EB;",
      "  --maiq-series-1: #A33131;",
      "  --maiq-series-2: #B45309;",
      "  --maiq-series-3: #7C3AED;",
      "  --maiq-series-4: #0369A1;",
      "  --maiq-series-5: #BE123C;",
      "  --maiq-series-6: #475569;",
      "  --maiq-series-7: #4F46E5;",
      "  font-family: -apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Hiragino Sans GB\", \"Microsoft YaHei\", \"Helvetica Neue\", Arial, sans-serif;",
      "  color: var(--maiq-ink);",
      "  background: var(--maiq-bg);",
      "  box-sizing: border-box;",
      "  width: 100%;",
      "  max-width: 100%;",
      "  overflow-x: clip;",
      "  font-size: 13px;",
      "  line-height: 1.5;",
      "  padding: 16px;",
      "  border-radius: 10px;",
      "}",
      ".maiq-root *, .maiq-root *::before, .maiq-root *::after { box-sizing: border-box; }",

      /* Dark tokens: Carbon High-Contrast + ZERO-GREEN series palette */
      ".maiq-root[data-maiq-theme=\"dark\"], .maiq-drawer[data-maiq-theme=\"dark\"] {",
      "  --maiq-bg: #0B0D10;",
      "  --maiq-surface: #14171C;",
      "  --maiq-hover: #1E232B;",
      "  --maiq-selected: #252B35;",
      "  --maiq-divider: #2A313C;",
      "  --maiq-heading: #F3F4F6;",
      "  --maiq-ink: #D1D5DB;",
      "  --maiq-muted: #9CA3AF;",
      "  --maiq-primary-bg: #F3F4F6;",
      "  --maiq-primary-ink: #0B0D10;",
      "  --maiq-focus: #60A5FA;",
      "  --maiq-healthy-ink: #93C5FD;",
      "  --maiq-healthy-dot: #60A5FA;",
      "  --maiq-healthy-bg: rgba(59, 130, 246, 0.16);",
      "  --maiq-healthy-hover: rgba(59, 130, 246, 0.25);",
      "  --maiq-shift-ink: #C4B5FD;",
      "  --maiq-shift-dot: #A78BFA;",
      "  --maiq-shift-bg: rgba(139, 92, 246, 0.16);",
      "  --maiq-shift-hover: rgba(139, 92, 246, 0.25);",
      "  --maiq-watch-ink: #FCD34D;",
      "  --maiq-watch-dot: #FBBF24;",
      "  --maiq-watch-bg: rgba(245, 158, 11, 0.16);",
      "  --maiq-watch-hover: rgba(245, 158, 11, 0.25);",
      "  --maiq-degraded-ink: #FCA5A5;",
      "  --maiq-degraded-dot: #F87171;",
      "  --maiq-degraded-bg: rgba(239, 68, 68, 0.16);",
      "  --maiq-degraded-hover: rgba(239, 68, 68, 0.25);",
      "  --maiq-diff-del-bg: rgba(239, 68, 68, 0.16);",
      "  --maiq-diff-del-ink: #FCA5A5;",
      "  --maiq-diff-add-bg: rgba(59, 130, 246, 0.16);",
      "  --maiq-diff-add-ink: #93C5FD;",
      "  --maiq-diff-shift-bg: rgba(139, 92, 246, 0.16);",
      "  --maiq-diff-shift-ink: #C4B5FD;",
      "  --maiq-band-fill: rgba(167, 139, 250, 0.11);",
      "  --maiq-tip-shadow: 0 10px 28px rgba(0, 0, 0, 0.60);",
      "  --maiq-drawer-shadow: -8px 0 32px rgba(0, 0, 0, 0.55);",
      "  --maiq-series-0: #60A5FA;",
      "  --maiq-series-1: #F87171;",
      "  --maiq-series-2: #FBBF24;",
      "  --maiq-series-3: #A78BFA;",
      "  --maiq-series-4: #38BDF8;",
      "  --maiq-series-5: #FB7185;",
      "  --maiq-series-6: #94A3B8;",
      "  --maiq-series-7: #818CF8;",
      "}",

      ".maiq-num { font-variant-numeric: tabular-nums; }",
      ".maiq-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, \"Liberation Mono\", monospace; }",

      /* Shared frameless buttons */
      ".maiq-btn {",
      "  appearance: none; -webkit-appearance: none;",
      "  border: 0; box-shadow: none; background: transparent;",
      "  color: var(--maiq-ink); cursor: pointer;",
      "  font-family: inherit; font-size: 12px; font-weight: 500; line-height: 1.25;",
      "  padding: 6px 10px; border-radius: 6px;",
      "  display: inline-flex; align-items: center; gap: 5px;",
      "  white-space: nowrap;",
      "  transition: background-color 140ms cubic-bezier(0.2, 0.7, 0.3, 1), color 140ms cubic-bezier(0.2, 0.7, 0.3, 1);",
      "}",
      ".maiq-btn:hover { background: var(--maiq-hover); color: var(--maiq-heading); }",
      ".maiq-btn[aria-pressed=\"true\"], .maiq-btn.is-active { background: var(--maiq-selected); color: var(--maiq-heading); font-weight: 600; }",
      ".maiq-btn:focus-visible, .maiq-cell:focus-visible, .maiq-alert-btn:focus-visible, .maiq-itr-pill:focus-visible, .maiq-itr-hit:focus-visible { outline: 2px solid var(--maiq-focus); outline-offset: 2px; }",

      /* Status badges */
      ".maiq-badge {",
      "  display: inline-flex; align-items: center; gap: 5px;",
      "  padding: 3px 8px; border-radius: 999px;",
      "  font-size: 11px; font-weight: 600; line-height: 1.3; white-space: nowrap;",
      "  font-variant-numeric: tabular-nums;",
      "}",
      ".maiq-st-HEALTHY { background: var(--maiq-healthy-bg); color: var(--maiq-healthy-ink); }",
      ".maiq-st-VERSION_SHIFT { background: var(--maiq-shift-bg); color: var(--maiq-shift-ink); }",
      ".maiq-st-INFRA_OR_WATCH { background: var(--maiq-watch-bg); color: var(--maiq-watch-ink); }",
      ".maiq-st-CONFIRMED_DEGRADED { background: var(--maiq-degraded-bg); color: var(--maiq-degraded-ink); }",
      ".maiq-dot-sym { font-size: 10px; line-height: 1; }",
      ".maiq-sym-HEALTHY { color: var(--maiq-healthy-dot); }",
      ".maiq-sym-VERSION_SHIFT { color: var(--maiq-shift-dot); }",
      ".maiq-sym-INFRA_OR_WATCH { color: var(--maiq-watch-dot); }",
      ".maiq-sym-CONFIRMED_DEGRADED { color: var(--maiq-degraded-dot); }",

      /* Summary header */
      ".maiq-header { display: flex; flex-direction: column; gap: 10px; padding-bottom: 12px; border-bottom: 1px solid var(--maiq-divider); }",
      ".maiq-header-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }",
      ".maiq-title-group { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; min-width: 0; }",
      ".maiq-title { margin: 0; font-size: 17px; font-weight: 700; color: var(--maiq-heading); letter-spacing: -0.01em; }",
      ".maiq-origin-tag { font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 6px; background: var(--maiq-surface); color: var(--maiq-muted); white-space: nowrap; }",
      ".maiq-origin-tag[data-origin=\"live\"] { background: var(--maiq-healthy-bg); color: var(--maiq-healthy-ink); }",
      ".maiq-origin-tag[data-origin=\"sample\"] { background: var(--maiq-watch-bg); color: var(--maiq-watch-ink); }",
      ".maiq-meta-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; color: var(--maiq-muted); font-size: 12px; }",
      ".maiq-meta-item { display: inline-flex; align-items: center; gap: 4px; }",

      /* Filter legend bar */
      ".maiq-filter-strip { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; background: var(--maiq-surface); padding: 6px 8px; border-radius: 8px; }",
      ".maiq-filter-group { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }",
      ".maiq-filter-btn[aria-pressed=\"true\"][data-filter=\"HEALTHY\"] { background: var(--maiq-healthy-bg); color: var(--maiq-healthy-ink); }",
      ".maiq-filter-btn[aria-pressed=\"true\"][data-filter=\"VERSION_SHIFT\"] { background: var(--maiq-shift-bg); color: var(--maiq-shift-ink); }",
      ".maiq-filter-btn[aria-pressed=\"true\"][data-filter=\"INFRA_OR_WATCH\"] { background: var(--maiq-watch-bg); color: var(--maiq-watch-ink); }",
      ".maiq-filter-btn[aria-pressed=\"true\"][data-filter=\"CONFIRMED_DEGRADED\"] { background: var(--maiq-degraded-bg); color: var(--maiq-degraded-ink); }",
      ".maiq-filter-hint { font-size: 11px; color: var(--maiq-muted); padding: 0 4px; }",

      /* Active alerts bar */
      ".maiq-alerts-bar { margin-top: 10px; background: var(--maiq-surface); border-radius: 8px; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }",
      ".maiq-alerts-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; color: var(--maiq-heading); font-weight: 600; }",
      ".maiq-alerts-list { display: flex; flex-wrap: wrap; gap: 6px; align-items: start; }",
      ".maiq-alert-btn {",
      "  appearance: none; -webkit-appearance: none; border: 0; box-shadow: none; cursor: pointer;",
      "  text-align: left; font-family: inherit; font-size: 12px; line-height: 1.35;",
      "  padding: 6px 10px; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px;",
      "  max-width: 100%;",
      "  transition: filter 140ms ease, background-color 140ms ease;",
      "}",
      ".maiq-alert-btn:hover { filter: brightness(0.97); }",
      ".maiq-root[data-maiq-theme=\"dark\"] .maiq-alert-btn:hover { filter: brightness(1.14); }",
      ".maiq-alert-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 300px; }",
      ".maiq-alerts-empty { font-size: 12px; color: var(--maiq-muted); }",

      /* 4 Orthogonal Telemetry Tracks Strip */
      ".maiq-tracks { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-top: 12px; align-items: start; }",
      ".maiq-track-card { background: var(--maiq-surface); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }",
      ".maiq-track-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }",
      ".maiq-track-name { font-size: 12px; font-weight: 700; color: var(--maiq-heading); }",
      ".maiq-track-sub { font-size: 11px; color: var(--maiq-muted); }",
      ".maiq-track-metrics { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap; }",
      ".maiq-track-val { font-size: 18px; font-weight: 700; color: var(--maiq-heading); font-variant-numeric: tabular-nums; line-height: 1.15; }",
      ".maiq-track-delta { font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; }",
      ".maiq-spark { width: 100%; height: 34px; display: block; overflow: visible; }",
      ".maiq-track-foot { font-size: 11px; color: var(--maiq-muted); display: flex; justify-content: space-between; gap: 6px; flex-wrap: wrap; }",

      /* Multi-Batch Hollow-Dot Intelligence Trend Chart (.maiq-itr) */
      ".maiq-itr-mount { margin-top: 14px; min-width: 0; max-width: 100%; }",
      ".maiq-itr {",
      "  background: var(--maiq-surface); border-radius: 8px; padding: 12px 14px 10px;",
      "  display: flex; flex-direction: column; gap: 8px; min-width: 0; max-width: 100%;",
      "  overflow: hidden;",
      "}",
      ".maiq-itr-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }",
      ".maiq-itr-title-wrap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; min-width: 0; }",
      ".maiq-itr-title { margin: 0; font-size: 14px; font-weight: 700; color: var(--maiq-heading); letter-spacing: -0.01em; }",
      ".maiq-itr-sub { font-size: 11px; color: var(--maiq-muted); font-variant-numeric: tabular-nums; }",
      ".maiq-itr-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }",
      ".maiq-itr-seg { display: inline-flex; align-items: center; gap: 2px; background: var(--maiq-bg); padding: 2px; border-radius: 7px; }",
      ".maiq-itr-ctl-btn { font-size: 11px; padding: 4px 9px; border-radius: 5px; }",
      ".maiq-itr-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; min-width: 0; }",
      ".maiq-itr-pill {",
      "  appearance: none; -webkit-appearance: none; border: 0; box-shadow: none;",
      "  background: transparent; color: var(--maiq-ink); cursor: pointer;",
      "  font-family: inherit; font-size: 11px; font-weight: 500; line-height: 1.25;",
      "  padding: 4px 8px; border-radius: 6px;",
      "  display: inline-flex; align-items: center; gap: 6px; max-width: 100%;",
      "  transition: background-color 140ms ease, opacity 140ms ease, color 140ms ease;",
      "}",
      ".maiq-itr-pill:hover { background: var(--maiq-hover); color: var(--maiq-heading); }",
      ".maiq-itr-pill[aria-pressed=\"true\"] { background: var(--maiq-selected); color: var(--maiq-heading); font-weight: 600; }",
      ".maiq-itr-pill.is-hidden { opacity: 0.45; }",
      ".maiq-itr-pill.is-hidden .maiq-itr-pill-name { text-decoration: line-through; }",
      ".maiq-itr-swatch { display: inline-flex; align-items: center; flex-shrink: 0; }",
      ".maiq-itr-pill-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 156px; }",
      ".maiq-itr-caliber-key {",
      "  display: inline-flex; align-items: center; gap: 4px;",
      "  font-size: 11px; color: var(--maiq-muted); padding: 2px 6px; white-space: nowrap;",
      "  margin-left: auto;",
      "}",
      ".maiq-itr-key-hint { font-size: 11px; color: var(--maiq-muted); }",
      ".maiq-itr-stage { position: relative; width: 100%; max-width: 100%; min-width: 0; overflow: hidden; background: var(--maiq-bg); border-radius: 6px; }",
      ".maiq-itr-svg { width: 100%; height: auto; display: block; overflow: visible; }",
      ".maiq-itr-grid { stroke: var(--maiq-divider); stroke-width: 1; }",
      ".maiq-itr-axis-text { fill: var(--maiq-muted); font-size: 10px; font-variant-numeric: tabular-nums; }",
      ".maiq-itr-x-text { fill: var(--maiq-muted); font-size: 10px; font-variant-numeric: tabular-nums; }",
      ".maiq-itr-x-text.is-caliber { fill: var(--maiq-shift-ink); font-weight: 600; }",
      ".maiq-itr-band { fill: var(--maiq-band-fill); }",
      ".maiq-itr-band-line { stroke: var(--maiq-shift-dot); stroke-width: 1.25; stroke-dasharray: 4 3; opacity: 0.78; }",
      ".maiq-itr-band-label { fill: var(--maiq-shift-ink); font-size: 10px; font-weight: 600; font-variant-numeric: tabular-nums; }",
      ".maiq-itr-col-hl { fill: var(--maiq-hover); opacity: 0; transition: opacity 100ms ease; pointer-events: none; }",
      ".maiq-itr-col-hl.is-active { opacity: 0.65; }",
      ".maiq-itr-crosshair { stroke: var(--maiq-muted); stroke-width: 1; stroke-dasharray: 2 2; opacity: 0; pointer-events: none; }",
      ".maiq-itr-crosshair.is-active { opacity: 0.85; }",
      ".maiq-itr-line { fill: none; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }",
      ".maiq-itr-dot { pointer-events: none; transition: opacity 120ms ease; }",
      ".maiq-itr-dot.is-hollow { fill: var(--maiq-bg); stroke-width: 2; }",
      ".maiq-itr-dot.is-solid { stroke: var(--maiq-bg); stroke-width: 1; }",
      ".maiq-itr-hit { fill: transparent; cursor: crosshair; outline: none; }",
      ".maiq-itr-hit:focus-visible { outline: 2px solid var(--maiq-focus); outline-offset: -2px; }",

      /* Floating aligned tooltip (strictly pointer-events: none) */
      ".maiq-itr-tip {",
      "  position: absolute; top: 8px; left: 8px; z-index: 20;",
      "  pointer-events: none;",
      "  background: var(--maiq-bg); color: var(--maiq-ink);",
      "  border: 1px solid var(--maiq-divider);",
      "  border-radius: 7px; padding: 8px 10px;",
      "  min-width: 188px; max-width: min(268px, calc(100% - 12px));",
      "  box-shadow: var(--maiq-tip-shadow);",
      "  font-size: 11px; line-height: 1.4;",
      "  font-variant-numeric: tabular-nums;",
      "}",
      ".maiq-itr-tip[hidden] { display: none; }",
      ".maiq-itr-tip-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; padding-bottom: 5px; margin-bottom: 5px; border-bottom: 1px solid var(--maiq-divider); }",
      ".maiq-itr-tip-title { font-weight: 700; color: var(--maiq-heading); }",
      ".maiq-itr-tip-ver { font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 4px; background: var(--maiq-surface); color: var(--maiq-muted); }",
      ".maiq-itr-tip-ver.is-caliber { background: var(--maiq-shift-bg); color: var(--maiq-shift-ink); }",
      ".maiq-itr-tip-caliber-tag { font-size: 10px; color: var(--maiq-shift-ink); font-weight: 600; width: 100%; }",
      ".maiq-itr-tip-rows { display: flex; flex-direction: column; gap: 3px; }",
      ".maiq-itr-tip-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }",
      ".maiq-itr-tip-model { display: inline-flex; align-items: center; gap: 5px; min-width: 0; color: var(--maiq-heading); }",
      ".maiq-itr-tip-mname { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 164px; }",
      ".maiq-itr-tip-val { font-weight: 700; color: var(--maiq-heading); white-space: nowrap; text-align: right; }",
      ".maiq-itr-tip-row.is-missing .maiq-itr-tip-model { color: var(--maiq-muted); }",
      ".maiq-itr-tip-missing { font-weight: 500; color: var(--maiq-muted); white-space: nowrap; }",
      ".maiq-itr-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 10px; font-size: 11px; color: var(--maiq-muted); }",
      ".maiq-itr-empty { padding: 24px 12px; text-align: center; font-size: 12px; color: var(--maiq-muted); }",

      /* Matrix section */
      ".maiq-matrix-section { margin-top: 14px; display: flex; flex-direction: column; gap: 8px; }",
      ".maiq-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; background: var(--maiq-surface); padding: 6px 8px; border-radius: 8px; }",
      ".maiq-seg { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 3px; }",
      ".maiq-subbar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }",
      ".maiq-subbar-label { font-size: 11px; color: var(--maiq-muted); padding: 0 4px; font-weight: 500; }",
      ".maiq-matrix-scroll { width: 100%; max-width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; border-radius: 8px; background: var(--maiq-bg); border: 1px solid var(--maiq-divider); }",
      ".maiq-matrix-table { width: 100%; border-collapse: separate; border-spacing: 3px; min-width: 680px; padding: 6px; }",
      ".maiq-matrix-table th { font-size: 11px; font-weight: 600; color: var(--maiq-muted); padding: 6px 6px; text-align: center; vertical-align: bottom; white-space: nowrap; }",
      ".maiq-matrix-table th.maiq-col-model { text-align: left; position: sticky; left: 0; background: var(--maiq-bg); z-index: 2; padding-left: 8px; min-width: 158px; }",
      ".maiq-model-cell { position: sticky; left: 0; background: var(--maiq-bg); z-index: 1; padding: 4px 8px; vertical-align: middle; }",
      ".maiq-model-name { font-size: 12px; font-weight: 600; color: var(--maiq-heading); display: flex; align-items: center; gap: 6px; white-space: nowrap; }",
      ".maiq-model-provider { font-size: 10px; color: var(--maiq-muted); padding-left: 16px; }",
      ".maiq-td { padding: 0; vertical-align: middle; }",
      ".maiq-cell {",
      "  appearance: none; -webkit-appearance: none; border: 0; box-shadow: none;",
      "  width: 100%; min-width: 82px; min-height: 44px; padding: 6px 6px; border-radius: 6px;",
      "  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;",
      "  cursor: pointer; font-family: inherit; text-align: center;",
      "  font-variant-numeric: tabular-nums;",
      "  transition: background-color 140ms cubic-bezier(0.2, 0.7, 0.3, 1), opacity 140ms ease;",
      "}",
      ".maiq-cell.maiq-st-HEALTHY:hover { background: var(--maiq-healthy-hover); }",
      ".maiq-cell.maiq-st-VERSION_SHIFT:hover { background: var(--maiq-shift-hover); }",
      ".maiq-cell.maiq-st-INFRA_OR_WATCH:hover { background: var(--maiq-watch-hover); }",
      ".maiq-cell.maiq-st-CONFIRMED_DEGRADED:hover { background: var(--maiq-degraded-hover); }",
      ".maiq-cell.is-selected { outline: 2px solid var(--maiq-focus); outline-offset: -2px; }",
      ".maiq-cell.is-dimmed { opacity: 0.45; }",
      ".maiq-cell-top { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; line-height: 1.2; }",
      ".maiq-cell-delta { font-size: 10px; font-weight: 500; line-height: 1.1; opacity: 0.92; white-space: nowrap; }",
      ".maiq-cell-n { opacity: 0.72; }",
      ".maiq-cell-missing { background: var(--maiq-surface); color: var(--maiq-muted); }",
      ".maiq-matrix-caption { font-size: 11px; color: var(--maiq-muted); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; padding: 0 2px; }",

      /* Non-modal right-side CoT Diff Inspector Drawer */
      ".maiq-drawer {",
      "  position: fixed; top: 0; right: 0; bottom: 0; z-index: 9000;",
      "  width: min(600px, 100vw); max-width: 100vw;",
      "  background: var(--maiq-bg); color: var(--maiq-ink);",
      "  border-left: 1px solid var(--maiq-divider);",
      "  box-shadow: var(--maiq-drawer-shadow);",
      "  display: flex; flex-direction: column;",
      "  transform: translateX(0);",
      "  transition: transform 220ms cubic-bezier(0.32, 0.72, 0, 1);",
      "}",
      ".maiq-drawer[hidden] { display: none; }",
      ".maiq-drawer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 14px 16px; background: var(--maiq-surface); border-bottom: 1px solid var(--maiq-divider); }",
      ".maiq-drawer-title-wrap { min-width: 0; display: flex; flex-direction: column; gap: 4px; }",
      ".maiq-drawer-title { margin: 0; font-size: 15px; font-weight: 700; color: var(--maiq-heading); display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }",
      ".maiq-drawer-sub { font-size: 12px; color: var(--maiq-muted); }",
      ".maiq-drawer-close { min-width: 34px; min-height: 34px; justify-content: center; font-size: 18px; padding: 0; }",
      ".maiq-drawer-body { flex: 1; overflow-y: auto; padding: 14px 16px 24px; display: flex; flex-direction: column; gap: 14px; }",
      ".maiq-drawer-section { display: flex; flex-direction: column; gap: 6px; }",
      ".maiq-section-label { font-size: 11px; font-weight: 700; color: var(--maiq-muted); letter-spacing: 0.02em; text-transform: uppercase; }",
      ".maiq-drill-row { display: flex; flex-wrap: wrap; gap: 4px; }",
      ".maiq-drill-btn { font-size: 11px; padding: 4px 8px; }",
      ".maiq-cause-box { padding: 10px 12px; border-radius: 8px; font-size: 12px; display: flex; flex-direction: column; gap: 4px; }",
      ".maiq-cause-head { font-weight: 700; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }",
      ".maiq-drawer-tracks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-items: start; }",
      ".maiq-mini-track { background: var(--maiq-surface); border-radius: 6px; padding: 8px 10px; display: flex; flex-direction: column; gap: 2px; }",
      ".maiq-mini-track-name { font-size: 11px; color: var(--maiq-muted); font-weight: 600; }",
      ".maiq-mini-track-val { font-size: 13px; color: var(--maiq-heading); font-weight: 700; font-variant-numeric: tabular-nums; }",
      ".maiq-mini-track-delta { font-size: 11px; font-variant-numeric: tabular-nums; font-weight: 600; }",
      ".maiq-provenance { font-size: 11px; color: var(--maiq-muted); background: var(--maiq-surface); border-radius: 6px; padding: 8px 10px; display: flex; flex-wrap: wrap; gap: 6px 14px; word-break: break-all; }",

      /* Baseline vs Today CoT Diff */
      ".maiq-diff-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }",
      ".maiq-diff-summary { font-size: 12px; color: var(--maiq-ink); }",
      ".maiq-diff-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-items: start; }",
      ".maiq-diff-pane { background: var(--maiq-surface); border-radius: 8px; padding: 10px; min-width: 0; }",
      ".maiq-diff-pane-title { font-size: 11px; font-weight: 700; color: var(--maiq-heading); margin-bottom: 6px; display: flex; align-items: center; justify-content: space-between; gap: 4px; }",
      ".maiq-cot-lines { display: flex; flex-direction: column; gap: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11px; line-height: 1.45; }",
      ".maiq-cot-line { padding: 4px 6px; border-radius: 4px; word-break: break-word; display: flex; align-items: flex-start; gap: 6px; }",
      ".maiq-cot-line.is-ctx { color: var(--maiq-ink); background: transparent; }",
      ".maiq-cot-line.is-del { background: var(--maiq-diff-del-bg); color: var(--maiq-diff-del-ink); }",
      ".maiq-cot-line.is-add { background: var(--maiq-diff-add-bg); color: var(--maiq-diff-add-ink); }",
      ".maiq-cot-line.is-add.is-shift { background: var(--maiq-diff-shift-bg); color: var(--maiq-diff-shift-ink); }",
      ".maiq-diff-marker { flex-shrink: 0; width: 12px; font-weight: 700; text-align: center; user-select: none; }",
      ".maiq-unified-diff { background: var(--maiq-surface); border-radius: 8px; padding: 8px 10px; }",

      /* Responsive breakpoints */
      "@media (max-width: 1024px) {",
      "  .maiq-tracks { grid-template-columns: repeat(2, minmax(0, 1fr)); }",
      "}",
      "@media (max-width: 640px) {",
      "  .maiq-root { padding: 10px; }",
      "  .maiq-itr { padding: 10px; }",
      "  .maiq-itr-caliber-key { margin-left: 0; }",
      "  .maiq-itr-ctl-btn { min-height: 36px; padding: 6px 10px; }",
      "  .maiq-itr-pill { min-height: 32px; padding: 4px 8px; }",
      "  .maiq-itr-tip { left: 6px !important; right: 6px !important; top: 6px !important; min-width: 0; max-width: calc(100% - 12px); width: auto; }",
      "  .maiq-tracks { grid-template-columns: minmax(0, 1fr); }",
      "  .maiq-diff-grid { grid-template-columns: minmax(0, 1fr); }",
      "  .maiq-drawer-tracks { grid-template-columns: minmax(0, 1fr); }",
      "  .maiq-btn { min-height: 44px; padding: 8px 12px; }",
      "  .maiq-alert-btn { min-height: 44px; padding: 8px 12px; }",
      "  .maiq-drawer-close { min-width: 44px; min-height: 44px; }",
      "  .maiq-alert-title { max-width: 210px; }",
      "  .maiq-cell-n { display: none; }",
      "  .maiq-matrix-table th.maiq-col-model, .maiq-model-cell { min-width: 132px; }",
      "}",

      /* High-contrast forced colors */
      "@media (forced-colors: active) {",
      "  .maiq-btn, .maiq-cell, .maiq-alert-btn, .maiq-track-card, .maiq-itr, .maiq-itr-pill, .maiq-itr-tip, .maiq-drawer, #maHeaderIqPill[data-iq-status] { border: 1px solid ButtonText; }",
      "  .maiq-cell.is-selected, .maiq-btn[aria-pressed=\"true\"], .maiq-btn.is-active, .maiq-itr-pill[aria-pressed=\"true\"] { outline: 2px solid Highlight; outline-offset: -2px; }",
      "}",

      /* Reduced motion */
      "@media (prefers-reduced-motion: reduce) {",
      "  .maiq-root *, .maiq-drawer, #maHeaderIqPill[data-iq-status] { transition: none !important; animation: none !important; }",
      "}"
    ].join("\n");

    var style = root.document.createElement("style");
    style.id = STYLE_ID;
    style.type = "text/css";
    style.appendChild(root.document.createTextNode(css));
    (root.document.head || root.document.documentElement).appendChild(style);
  }

  /* ---------------- SVG Sparkline Renderer ---------------- */

  function renderSparklineSvg(trackKey, values, status) {
    var w = 220;
    var h = 34;
    if (!values || !values.length) {
      return "<svg class=\"maiq-spark\" viewBox=\"0 0 " + w + " " + h + "\" aria-hidden=\"true\"><line x1=\"0\" y1=\"17\" x2=\"" + w + "\" y2=\"17\" stroke=\"var(--maiq-divider)\" stroke-dasharray=\"3 3\"/></svg>";
    }

    var strokeVar = "var(--maiq-healthy-dot)";
    if (status === "VERSION_SHIFT") strokeVar = "var(--maiq-shift-dot)";
    else if (status === "INFRA_OR_WATCH") strokeVar = "var(--maiq-watch-dot)";
    else if (status === "CONFIRMED_DEGRADED") strokeVar = "var(--maiq-degraded-dot)";

    if (trackKey === "dual_clock_p95") {
      var maxV = 1;
      values.forEach(function (pt) {
        if (pt.cur > maxV) maxV = pt.cur;
        if (pt.base > maxV) maxV = pt.base;
      });
      var barGap = 4;
      var slotW = w / Math.max(1, values.length);
      var barW = Math.max(8, Math.floor(slotW - barGap));
      var baseRefP95 = values[values.length - 1].base;
      var baseY = Math.round(h - 3 - ((baseRefP95 / maxV) * (h - 8)));
      var bars = values.map(function (pt, idx) {
        var bh = Math.max(3, Math.round((pt.cur / maxV) * (h - 8)));
        var x = Math.round(idx * slotW + barGap / 2);
        var y = h - 3 - bh;
        var fill = idx === values.length - 1 ? strokeVar : "var(--maiq-divider)";
        return "<rect x=\"" + x + "\" y=\"" + y + "\" width=\"" + barW + "\" height=\"" + bh + "\" rx=\"2\" fill=\"" + fill + "\"/>";
      }).join("");
      return "<svg class=\"maiq-spark\" viewBox=\"0 0 " + w + " " + h + "\" aria-hidden=\"true\">" +
        bars +
        "<line x1=\"0\" y1=\"" + baseY + "\" x2=\"" + w + "\" y2=\"" + baseY + "\" stroke=\"var(--maiq-muted)\" stroke-width=\"1\" stroke-dasharray=\"3 3\"/>" +
        "</svg>";
    }

    var minVal = Infinity;
    var maxVal = -Infinity;
    values.forEach(function (pt) {
      if (pt.cur < minVal) minVal = pt.cur;
      if (pt.cur > maxVal) maxVal = pt.cur;
      if (pt.base < minVal) minVal = pt.base;
      if (pt.base > maxVal) maxVal = pt.base;
    });
    if (!isFinite(minVal) || minVal === maxVal) {
      minVal = (isFinite(minVal) ? minVal : 0) - 1;
      maxVal = minVal + 2;
    }
    var pad = (maxVal - minVal) * 0.16;
    minVal -= pad;
    maxVal += pad;

    function xPos(idx) {
      if (values.length === 1) return w / 2;
      return Math.round((idx / (values.length - 1)) * (w - 8) + 4);
    }
    function yPos(val) {
      return Math.round(h - 4 - ((val - minVal) / (maxVal - minVal)) * (h - 8));
    }

    var baseRef = values[values.length - 1].base;
    var refY = yPos(baseRef);
    var polyPoints = values.map(function (pt, idx) { return xPos(idx) + "," + yPos(pt.cur); }).join(" ");
    var lastPt = values[values.length - 1];
    var lx = xPos(values.length - 1);
    var ly = yPos(lastPt.cur);

    return "<svg class=\"maiq-spark\" viewBox=\"0 0 " + w + " " + h + "\" aria-hidden=\"true\">" +
      "<line x1=\"0\" y1=\"" + refY + "\" x2=\"" + w + "\" y2=\"" + refY + "\" stroke=\"var(--maiq-divider)\" stroke-width=\"1\" stroke-dasharray=\"3 3\"/>" +
      "<polyline fill=\"none\" stroke=\"" + strokeVar + "\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" points=\"" + polyPoints + "\"/>" +
      "<circle cx=\"" + lx + "\" cy=\"" + ly + "\" r=\"3\" fill=\"" + strokeVar + "\"/>" +
      "</svg>";
  }

  /* ---------------- Multi-Batch Hollow-Dot Trend Chart (.maiq-itr) ---------------- */

  function getFilteredTrendBatches(trend, scope) {
    if (!trend || !trend.batches || !trend.batches.length) return [];
    var rawList = scope === "comparable"
      ? trend.batches.filter(function (b) { return b.rule_semver === trend.latestRuleSemver; })
      : trend.batches;
    /* Recompute boundary flag cleanly inside active slice */
    return rawList.map(function (b, i) {
      var prev = i > 0 ? rawList[i - 1] : null;
      var changed = Boolean(prev && prev.rule_semver !== b.rule_semver);
      var isBoundary = scope === "comparable" ? false : Boolean(b.is_caliber_change || changed);
      return {
        viewIdx: i,
        origIdx: b.idx,
        date: b.date,
        batch_label: b.batch_label,
        rule_semver: b.rule_semver,
        prev_rule_semver: prev ? prev.rule_semver : b.prev_rule_semver,
        isCaliberBoundary: isBoundary,
        scores: b.scores
      };
    });
  }

  function computeYDomain(batches, activeModels, yMode) {
    if (yMode === "fixed") {
      return { min: 0, max: 100, ticks: [0, 25, 50, 75, 100] };
    }
    var minV = Infinity;
    var maxV = -Infinity;
    batches.forEach(function (b) {
      activeModels.forEach(function (m) {
        var v = b.scores[m.model_id];
        if (typeof v === "number" && isFinite(v)) {
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      });
    });
    if (!isFinite(minV) || !isFinite(maxV)) {
      return { min: 0, max: 100, ticks: [0, 25, 50, 75, 100] };
    }
    if (maxV - minV < 6) {
      minV -= 5;
      maxV += 5;
    } else {
      var pad = (maxV - minV) * 0.14;
      minV -= pad;
      maxV += pad;
    }
    var lo = Math.max(0, Math.floor(minV / 5) * 5);
    var hi = Math.min(100, Math.ceil(maxV / 5) * 5);
    if (hi <= lo) {
      lo = Math.max(0, lo - 10);
      hi = Math.min(100, hi + 10);
    }
    var span = hi - lo;
    var step = span <= 20 ? 5 : (span <= 50 ? 10 : (span <= 80 ? 20 : 25));
    lo = Math.max(0, Math.floor(lo / step) * step);
    hi = Math.min(100, Math.ceil(hi / step) * step);
    var ticks = [];
    for (var tv = lo; tv <= hi + 0.001; tv += step) {
      ticks.push(Math.round(tv));
    }
    if (ticks.length < 2) ticks = [lo, hi];
    return { min: lo, max: hi, ticks: ticks };
  }

  function renderTrendSectionHtml(state, data) {
    var trend = data.trend;
    var scope = state.trend.scope === "comparable" ? "comparable" : "all";
    var yMode = state.trend.yMode === "fixed" ? "fixed" : "auto";
    var hidden = state.trend.hiddenModels || {};

    var headerHtml = "<div class=\"maiq-itr-head\">" +
      "<div class=\"maiq-itr-title-wrap\">" +
        "<h3 class=\"maiq-itr-title\">智力变化趋势</h3>" +
        "<span class=\"maiq-itr-sub\">" +
          (trend.batches.length
            ? escapeHtml(
                (scope === "comparable" ? "最近可比 " : "全部 ") +
                getFilteredTrendBatches(trend, scope).length + " / " + trend.batches.length + " 批次" +
                (trend.uniqueRules.length > 1
                  ? " \u00b7 rule " + trend.uniqueRules[0] + " \u2192 " + trend.uniqueRules[trend.uniqueRules.length - 1]
                  : " \u00b7 rule " + trend.latestRuleSemver)
              )
            : "暂无多批次趋势记录") +
        "</span>" +
      "</div>" +
      "<div class=\"maiq-itr-controls\">" +
        "<div class=\"maiq-itr-seg\" role=\"group\" aria-label=\"批次范围切换\">" +
          "<button type=\"button\" class=\"maiq-btn maiq-itr-ctl-btn maiq-itr-scope-btn\" data-action=\"trend-scope\" data-scope=\"comparable\" aria-pressed=\"" + (scope === "comparable" ? "true" : "false") + "\">最近可比</button>" +
          "<button type=\"button\" class=\"maiq-btn maiq-itr-ctl-btn maiq-itr-scope-btn\" data-action=\"trend-scope\" data-scope=\"all\" aria-pressed=\"" + (scope === "all" ? "true" : "false") + "\">全部批次</button>" +
        "</div>" +
        "<div class=\"maiq-itr-seg\" role=\"group\" aria-label=\"纵轴量程切换\">" +
          "<button type=\"button\" class=\"maiq-btn maiq-itr-ctl-btn maiq-itr-yaxis-btn\" data-action=\"trend-yaxis\" data-yaxis=\"auto\" aria-pressed=\"" + (yMode === "auto" ? "true" : "false") + "\">自适应</button>" +
          "<button type=\"button\" class=\"maiq-btn maiq-itr-ctl-btn maiq-itr-yaxis-btn\" data-action=\"trend-yaxis\" data-yaxis=\"fixed\" aria-pressed=\"" + (yMode === "fixed" ? "true" : "false") + "\">0\u2013100</button>" +
        "</div>" +
      "</div>" +
    "</div>";

    if (!trend.batches.length || !trend.models.length) {
      return "<section class=\"maiq-itr\" role=\"region\" aria-label=\"智力变化趋势\" data-trend-source=\"none\">" +
        headerHtml +
        "<div class=\"maiq-itr-empty\">暂无多批次智力趋势数据，请生成含 trend_batches 或 daily_matrix 的健康报告。</div>" +
      "</section>";
    }

    var batches = getFilteredTrendBatches(trend, scope);
    var activeModels = trend.models.filter(function (m) { return !hidden[m.model_id]; });

    /* Legend pills + explicit hollow-dot annotation */
    var pillsHtml = trend.models.map(function (m) {
      var isShown = !hidden[m.model_id];
      var dashAttr = m.dashed ? " stroke-dasharray=\"4 2.5\"" : "";
      return "<button type=\"button\" class=\"maiq-itr-pill" + (isShown ? "" : " is-hidden") + "\" data-action=\"trend-toggle-model\" data-model=\"" + escapeHtml(m.model_id) + "\" data-slot=\"" + m.slot + "\" data-stroke-style=\"" + (m.dashed ? "dashed" : "solid") + "\" aria-pressed=\"" + (isShown ? "true" : "false") + "\" style=\"--c:" + m.colorVar + "\">" +
        "<span class=\"maiq-itr-swatch\" aria-hidden=\"true\">" +
          "<svg width=\"20\" height=\"10\" viewBox=\"0 0 20 10\">" +
            "<line x1=\"1\" y1=\"5\" x2=\"19\" y2=\"5\" stroke=\"var(--c)\" stroke-width=\"2\"" + dashAttr + "/>" +
            "<circle cx=\"10\" cy=\"5\" r=\"2.5\" fill=\"var(--c)\"/>" +
          "</svg>" +
        "</span>" +
        "<span class=\"maiq-itr-pill-name\">" + escapeHtml(m.model_id) + "</span>" +
      "</button>";
    }).join("");

    var legendHtml = "<div class=\"maiq-itr-legend\" role=\"group\" aria-label=\"趋势图模型图例\">" +
      pillsHtml +
      "<span class=\"maiq-itr-caliber-key\">\u25cb 空心点 = 规则/口径变更</span>" +
    "</div>";

    /* Responsive SVG dimensions matched to container bucket so text stays sharp at 320px..1440px */
    var chartW = clamp(Math.round(state.trend.chartWidth || 840), 280, 1280);
    var isCompact = chartW < 460;
    var chartH = isCompact ? 206 : 244;
    var padL = isCompact ? 34 : 42;
    var padR = isCompact ? 16 : 24;
    var padT = 26;
    var padB = 34;
    var plotW = Math.max(120, chartW - padL - padR);
    var plotH = Math.max(90, chartH - padT - padB);

    var domain = computeYDomain(batches, activeModels.length ? activeModels : trend.models, yMode);
    var ySpan = Math.max(1, domain.max - domain.min);
    var n = batches.length;

    function xAt(i) {
      if (n <= 1) return Math.round(padL + plotW / 2);
      return Math.round((padL + (i / (n - 1)) * plotW) * 10) / 10;
    }
    function yAt(v) {
      return Math.round((padT + plotH - ((clamp(v, domain.min, domain.max) - domain.min) / ySpan) * plotH) * 10) / 10;
    }

    var colStep = n > 1 ? plotW / (n - 1) : plotW;
    var bandW = clamp(Math.round(colStep * 0.56), 16, 44);
    var hitW = n > 1 ? colStep : plotW;

    /* 1. Horizontal gridlines + Y labels */
    var gridHtml = domain.ticks.map(function (tv) {
      var gy = yAt(tv);
      return "<line class=\"maiq-itr-grid\" x1=\"" + padL + "\" y1=\"" + gy + "\" x2=\"" + (padL + plotW) + "\" y2=\"" + gy + "\" stroke-dasharray=\"" + (tv === domain.min ? "none" : "2 3") + "\"/>" +
        "<text class=\"maiq-itr-axis-text\" x=\"" + (padL - 6) + "\" y=\"" + (gy + 3.5) + "\" text-anchor=\"end\">" + tv + "</text>";
    }).join("");

    /* 2. Caliber separator bands */
    var bandsHtml = "";
    var lastLabelRight = -999;
    batches.forEach(function (b, i) {
      if (!b.isCaliberBoundary) return;
      var cx = xAt(i);
      var bx = Math.max(padL, cx - bandW / 2);
      var bw = Math.min(padL + plotW, cx + bandW / 2) - bx;
      var lblText = (b.prev_rule_semver && b.prev_rule_semver !== b.rule_semver)
        ? ("v" + b.prev_rule_semver + " \u2192 v" + b.rule_semver)
        : ("口径变更 v" + b.rule_semver);
      var anchor = "middle";
      var lx = cx;
      if (cx > padL + plotW - 64) {
        anchor = "end";
        lx = padL + plotW;
      } else if (cx < padL + 64) {
        anchor = "start";
        lx = padL;
      }
      var estHalf = lblText.length * 3.1;
      var ly = padT - 9;
      if (lx - estHalf < lastLabelRight + 6) {
        ly = padT - 19;
      }
      lastLabelRight = lx + estHalf;

      bandsHtml += "<g class=\"maiq-itr-caliber-group\" data-caliber-date=\"" + escapeHtml(b.date) + "\" data-rule-semver=\"" + escapeHtml(b.rule_semver) + "\">" +
        "<rect class=\"maiq-itr-band\" x=\"" + bx.toFixed(1) + "\" y=\"" + padT + "\" width=\"" + Math.max(6, bw).toFixed(1) + "\" height=\"" + plotH + "\" rx=\"2\"/>" +
        "<line class=\"maiq-itr-band-line\" x1=\"" + cx + "\" y1=\"" + padT + "\" x2=\"" + cx + "\" y2=\"" + (padT + plotH) + "\"/>" +
        "<text class=\"maiq-itr-band-label\" x=\"" + lx + "\" y=\"" + ly + "\" text-anchor=\"" + anchor + "\">" + escapeHtml(lblText) + "</text>" +
      "</g>";
    });

    /* 3. Hover column highlight + crosshair */
    var guidesHtml = batches.map(function (b, i) {
      var cx = xAt(i);
      var hw = Math.max(18, Math.min(hitW * 0.72, 48));
      var rx = Math.max(padL, cx - hw / 2);
      var rw = Math.min(padL + plotW, cx + hw / 2) - rx;
      return "<rect class=\"maiq-itr-col-hl\" data-col-hl=\"" + i + "\" x=\"" + rx.toFixed(1) + "\" y=\"" + padT + "\" width=\"" + rw.toFixed(1) + "\" height=\"" + plotH + "\"/>" +
        "<line class=\"maiq-itr-crosshair\" data-col-line=\"" + i + "\" x1=\"" + cx + "\" y1=\"" + padT + "\" x2=\"" + cx + "\" y2=\"" + (padT + plotH) + "\"/>";
    }).join("");

    /* 4. Lines (broken across missing batches — zero fake zeroes!) & Dots (hollow on caliber change) */
    var linesHtml = "";
    var dotsHtml = "";
    activeModels.forEach(function (m) {
      var segments = [];
      var curSeg = [];
      batches.forEach(function (b, i) {
        var val = b.scores[m.model_id];
        if (typeof val === "number" && isFinite(val)) {
          curSeg.push({ x: xAt(i), y: yAt(val), val: val, i: i, hollow: b.isCaliberBoundary, batch: b });
        } else if (curSeg.length) {
          segments.push(curSeg);
          curSeg = [];
        }
      });
      if (curSeg.length) segments.push(curSeg);

      var dashAttr = m.dashed ? " stroke-dasharray=\"5 3\"" : "";
      segments.forEach(function (seg) {
        if (seg.length >= 2) {
          var dPath = seg.map(function (pt, idx) { return (idx === 0 ? "M" : "L") + pt.x + "," + pt.y; }).join(" ");
          linesHtml += "<path class=\"maiq-itr-line\" data-model=\"" + escapeHtml(m.model_id) + "\" data-slot=\"" + m.slot + "\" data-dashed=\"" + (m.dashed ? "true" : "false") + "\" d=\"" + dPath + "\" stroke=\"" + m.colorVar + "\" stroke-width=\"" + (m.dashed ? "1.85" : "2") + "\"" + dashAttr + "/>";
        }
        seg.forEach(function (pt) {
          if (pt.hollow) {
            dotsHtml += "<circle class=\"maiq-itr-dot is-hollow\" data-model=\"" + escapeHtml(m.model_id) + "\" data-batch-idx=\"" + pt.i + "\" data-hollow=\"true\" cx=\"" + pt.x + "\" cy=\"" + pt.y + "\" r=\"4.5\" fill=\"var(--maiq-bg)\" stroke=\"" + m.colorVar + "\" stroke-width=\"2\"/>";
          } else {
            dotsHtml += "<circle class=\"maiq-itr-dot is-solid\" data-model=\"" + escapeHtml(m.model_id) + "\" data-batch-idx=\"" + pt.i + "\" data-hollow=\"false\" cx=\"" + pt.x + "\" cy=\"" + pt.y + "\" r=\"3.2\" fill=\"" + m.colorVar + "\"/>";
          }
        });
      });
    });

    /* 5. X-axis labels (thin gracefully & prevent overlaps on shared-date batches like 12-26 v1.0 / v2.0) */
    var xLabelsHtml = "";
    var lastLabelRightX = -999;
    batches.forEach(function (b, i) {
      var prevB = i > 0 ? batches[i - 1] : null;
      var sameDateAsPrev = Boolean(prevB && prevB.date === b.date);
      var mustShow = i === 0 || i === n - 1 || b.isCaliberBoundary;
      var cx = xAt(i);
      var anchor = "middle";
      if (i === 0 && n > 1) anchor = "start";
      else if (i === n - 1 && n > 1) anchor = "end";
      var labelShort = formatShortDate(b.date);
      if (b.isCaliberBoundary) {
        labelShort = isCompact
          ? (sameDateAsPrev ? ("v" + b.rule_semver) : (formatShortDate(b.date) + " v" + b.rule_semver.split(".")[0]))
          : (formatShortDate(b.date) + " v" + b.rule_semver);
      } else if (sameDateAsPrev) {
        labelShort = "v" + b.rule_semver;
      }
      var estW = labelShort.length * 5.6;
      var lLeft = anchor === "start" ? cx : (anchor === "end" ? cx - estW : cx - estW / 2);
      var lRight = lLeft + estW;
      if (!mustShow && lLeft < lastLabelRightX + 8) return;
      if (mustShow && lLeft < lastLabelRightX + 4 && i !== n - 1) return;
      lastLabelRightX = lRight;
      xLabelsHtml += "<text class=\"maiq-itr-x-text" + (b.isCaliberBoundary ? " is-caliber" : "") + "\" x=\"" + cx + "\" y=\"" + (padT + plotH + 18) + "\" text-anchor=\"" + anchor + "\">" + escapeHtml(labelShort) + "</text>";
    });

    /* 6. Interactive vertical hit targets for mouse hover + keyboard focus */
    var hitsHtml = batches.map(function (b, i) {
      var cx = xAt(i);
      var left = i === 0 ? padL : (xAt(i - 1) + cx) / 2;
      var right = i === n - 1 ? padL + plotW : (cx + xAt(i + 1)) / 2;
      var rw = Math.max(14, right - left);
      var aria = b.batch_label + "，规则版本 " + b.rule_semver + (b.isCaliberBoundary ? "（规则/口径变更）" : "") + "，聚焦查看各模型分数";
      return "<rect class=\"maiq-itr-hit\" data-batch-idx=\"" + i + "\" data-batch-x=\"" + cx + "\" x=\"" + left.toFixed(1) + "\" y=\"" + padT + "\" width=\"" + rw.toFixed(1) + "\" height=\"" + plotH + "\" tabindex=\"0\" role=\"button\" aria-label=\"" + escapeHtml(aria) + "\"/>";
    }).join("");

    var emptySeriesNote = activeModels.length === 0
      ? "<div class=\"maiq-itr-empty\">已隐藏全部模型曲线，点击上方图例药丸恢复显示。</div>"
      : "";

    var footLeft = (scope === "comparable" && batches.length <= 1)
      ? "当前仅 1 个同口径批次，切换「全部批次」查看历史跨口径趋势。"
      : ("实线 = 排位 1\u20134 · 虚线 = 排位 5\u20138 · 缺失批次自动断线");
    var footRight = "数据源：" + (trend.source === "trend_batches" ? "trend_batches" : "daily_matrix 聚合");

    return "<section class=\"maiq-itr\" role=\"region\" aria-label=\"智力变化趋势\" data-trend-source=\"" + trend.source + "\" data-trend-scope=\"" + scope + "\" data-trend-yaxis=\"" + yMode + "\">" +
      headerHtml +
      legendHtml +
      "<div class=\"maiq-itr-stage\" data-vb-w=\"" + chartW + "\" data-vb-h=\"" + chartH + "\" data-pad-l=\"" + padL + "\" data-pad-r=\"" + padR + "\" data-pad-t=\"" + padT + "\" data-plot-w=\"" + plotW + "\" data-plot-h=\"" + plotH + "\">" +
        (emptySeriesNote || (
          "<svg class=\"maiq-itr-svg\" viewBox=\"0 0 " + chartW + " " + chartH + "\" role=\"img\" aria-label=\"多批次智力变化趋势折线图，含规则口径变更分隔带与空心点标记\">" +
            gridHtml +
            bandsHtml +
            guidesHtml +
            linesHtml +
            dotsHtml +
            xLabelsHtml +
            hitsHtml +
          "</svg>" +
          "<div class=\"maiq-itr-tip\" role=\"tooltip\" hidden></div>"
        )) +
      "</div>" +
      "<div class=\"maiq-itr-foot maiq-num\"><span>" + escapeHtml(footLeft) + "</span><span>" + escapeHtml(footRight) + "</span></div>" +
    "</section>";
  }

  function buildTrendTooltipHtml(batch, activeModels) {
    var rows = activeModels.map(function (m) {
      var val = batch.scores[m.model_id];
      var hasVal = typeof val === "number" && isFinite(val);
      return {
        model: m,
        val: hasVal ? val : null
      };
    }).sort(function (a, b) {
      if (a.val !== null && b.val !== null) return b.val - a.val;
      if (a.val !== null) return -1;
      if (b.val !== null) return 1;
      return a.model.slot - b.model.slot;
    });

    var rowsHtml = rows.map(function (r) {
      var dashAttr = r.model.dashed ? " stroke-dasharray=\"4 2\"" : "";
      var dotFill = batch.isCaliberBoundary ? "var(--maiq-bg)" : r.model.colorVar;
      var dotStroke = r.model.colorVar;
      var swatch = "<svg width=\"16\" height=\"10\" viewBox=\"0 0 16 10\" aria-hidden=\"true\" style=\"flex-shrink:0\">" +
        "<line x1=\"0\" y1=\"5\" x2=\"16\" y2=\"5\" stroke=\"" + r.model.colorVar + "\" stroke-width=\"1.8\"" + dashAttr + "/>" +
        "<circle cx=\"8\" cy=\"5\" r=\"2.6\" fill=\"" + dotFill + "\" stroke=\"" + dotStroke + "\" stroke-width=\"1.4\"/>" +
      "</svg>";
      if (r.val === null) {
        return "<div class=\"maiq-itr-tip-row is-missing\" data-tip-model=\"" + escapeHtml(r.model.model_id) + "\" data-tip-missing=\"true\">" +
          "<span class=\"maiq-itr-tip-model\">" + swatch + "<span class=\"maiq-itr-tip-mname\">" + escapeHtml(r.model.model_id) + "</span></span>" +
          "<span class=\"maiq-itr-tip-missing\">缺失</span>" +
        "</div>";
      }
      return "<div class=\"maiq-itr-tip-row\" data-tip-model=\"" + escapeHtml(r.model.model_id) + "\" data-tip-missing=\"false\">" +
        "<span class=\"maiq-itr-tip-model\">" + swatch + "<span class=\"maiq-itr-tip-mname\">" + escapeHtml(r.model.model_id) + "</span></span>" +
        "<span class=\"maiq-itr-tip-val\">" + r.val.toFixed(1) + "pt</span>" +
      "</div>";
    }).join("");

    var caliberTag = batch.isCaliberBoundary
      ? "<div class=\"maiq-itr-tip-caliber-tag\">\u25cb 规则/口径变更" +
          (batch.prev_rule_semver && batch.prev_rule_semver !== batch.rule_semver
            ? ("（v" + escapeHtml(batch.prev_rule_semver) + " \u2192 v" + escapeHtml(batch.rule_semver) + "）")
            : "") +
        "</div>"
      : "";

    return "<div class=\"maiq-itr-tip-head\">" +
      "<span class=\"maiq-itr-tip-title\">" + escapeHtml(batch.batch_label) + " · " + escapeHtml(batch.date) + "</span>" +
      "<span class=\"maiq-itr-tip-ver" + (batch.isCaliberBoundary ? " is-caliber" : "") + "\">v" + escapeHtml(batch.rule_semver) + "</span>" +
      caliberTag +
    "</div>" +
    "<div class=\"maiq-itr-tip-rows\">" + rowsHtml + "</div>";
  }

  /* ---------------- Public Header Pill Helpers ---------------- */

  function computeHeaderBadge(opts) {
    var resolved = resolveRawIqData(opts);
    var data = normalizeIqData(resolved.raw, resolved.origin);
    var status = data.overall_status;
    var meta = STATUS_META[status] || STATUS_META.HEALTHY;
    var countAlerts = data.alerts.length;
    return {
      status: status,
      label_zh: meta.label_zh,
      count_alerts: countAlerts,
      tone: meta.tone
    };
  }

  function syncHeaderPill(opts) {
    if (!root.document) return null;
    ensureStylesInjected();
    var pill = root.document.getElementById("maHeaderIqPill");
    var badge = computeHeaderBadge(opts);
    if (!pill) return badge;

    var resolved = resolveRawIqData(opts);
    var meta = STATUS_META[badge.status] || STATUS_META.HEALTHY;
    var originLabel = resolved.origin === "live" ? "Live MA_IQ" : "离线样本基线";
    var ariaMsg = "模型智商健康雷达：" + meta.label_zh + "（活跃告警 " + badge.count_alerts + " 条，数据源：" + originLabel + "）";

    pill.setAttribute("data-iq-status", badge.status);
    pill.setAttribute("data-iq-alerts", String(badge.count_alerts));
    pill.setAttribute("data-iq-origin", resolved.origin);
    pill.setAttribute("title", ariaMsg);
    pill.setAttribute("aria-label", ariaMsg);

    var countHtml = badge.count_alerts > 0
      ? "<span class=\"maiq-pill-count\">" + escapeHtml(badge.count_alerts) + "</span>"
      : "";
    pill.innerHTML =
      "<span class=\"maiq-pill-sym\" aria-hidden=\"true\">" + meta.symbol + "</span>" +
      "<span class=\"maiq-pill-label\">" + escapeHtml(meta.pill_zh) + "</span>" +
      countHtml;

    return badge;
  }

  /* ---------------- View Renderers ---------------- */

  function renderStatusBadge(status, extraText) {
    var st = normalizeStatus(status);
    var meta = STATUS_META[st];
    var text = extraText ? extraText : meta.label_zh;
    return "<span class=\"maiq-badge maiq-st-" + st + "\">" +
      "<span class=\"maiq-dot-sym\" aria-hidden=\"true\">" + meta.symbol + "</span>" +
      "<span>" + escapeHtml(text) + "</span>" +
      "</span>";
  }

  function renderDrawerHtml(state, data) {
    if (!state.drawer.open || !state.drawer.modelId) return "";
    var modelId = state.drawer.modelId;
    var dimId = state.drawer.dimId || data.dims[0].id;
    var dateStr = state.drawer.date || data.dates[data.dates.length - 1];
    var cell = findCell(data, modelId, dimId, dateStr);
    var stMeta = STATUS_META[cell.status];
    var relatedAlerts = data.alerts.filter(function (a) {
      return a.model_id === modelId && (a.dim === dimId || a.date === dateStr);
    });

    var dayButtons = data.dates.map(function (ds) {
      var c = findCell(data, modelId, dimId, ds);
      var pressed = ds === dateStr ? "true" : "false";
      var sym = (c.is_missing && !c.is_infra_null) ? "\u25cb" : STATUS_META[c.status].symbol;
      var symCls = (c.is_missing && !c.is_infra_null) ? "maiq-cell-n" : ("maiq-sym-" + c.status);
      return "<button type=\"button\" class=\"maiq-btn maiq-drill-btn maiq-num\" data-action=\"drill-date\" data-date=\"" + escapeHtml(ds) + "\" aria-pressed=\"" + pressed + "\">" +
        "<span class=\"" + symCls + "\" aria-hidden=\"true\">" + sym + "</span>" +
        escapeHtml(formatShortDate(ds)) +
        "</button>";
    }).join("");

    var dimButtons = data.dims.map(function (d) {
      var c = findCell(data, modelId, d.id, dateStr);
      var pressed = d.id === dimId ? "true" : "false";
      var sym = (c.is_missing && !c.is_infra_null) ? "\u25cb" : STATUS_META[c.status].symbol;
      var symCls = (c.is_missing && !c.is_infra_null) ? "maiq-cell-n" : ("maiq-sym-" + c.status);
      return "<button type=\"button\" class=\"maiq-btn maiq-drill-btn\" data-action=\"drill-dim\" data-dim=\"" + escapeHtml(d.id) + "\" aria-pressed=\"" + pressed + "\">" +
        "<span class=\"" + symCls + "\" aria-hidden=\"true\">" + sym + "</span>" +
        escapeHtml(d.short_zh) +
        "</button>";
    }).join("");

    var tracksHtml = "";
    if (cell.tracks) {
      var tk = cell.tracks;
      var rubVal = tk.rubric.current !== null
        ? ((tk.rubric.baseline !== null ? tk.rubric.baseline.toFixed(1) + "pt" : "无基线") + " \u2192 " + tk.rubric.current.toFixed(1) + "pt")
        : "\u2014";
      var trackCards = [
        {
          name: "Legality \u00b7 格式合规率",
          val: fmtNum(tk.legality.baseline, 1, "%") + " \u2192 " + fmtNum(tk.legality.current, 1, "%"),
          delta: formatSigned(tk.legality.delta, 1, "%"),
          st: tk.legality.status
        },
        {
          name: "Rubric \u00b7 Canary 得分",
          val: rubVal,
          delta: tk.rubric.delta !== null ? formatSigned(tk.rubric.delta, 1, " pt") : "无基线",
          st: tk.rubric.status
        },
        {
          name: "Efficiency/Loop \u00b7 死循环率",
          val: fmtNum(tk.efficiency_loop.baseline, 1, "%") + " \u2192 " + fmtNum(tk.efficiency_loop.current, 1, "%"),
          delta: formatSigned(tk.efficiency_loop.delta, 1, "%") + "（效率 " + formatSigned(tk.efficiency_loop.token_efficiency_delta_pct, 1, "%") + "）",
          st: tk.efficiency_loop.status
        },
        {
          name: "Dual-Clock P95 \u00b7 双时钟延迟",
          val: "战术 " + tk.dual_clock_p95.current_tactical_ms + "ms / 实时 " + tk.dual_clock_p95.current_realtime_ms + "ms",
          delta: formatSigned(tk.dual_clock_p95.delta, 0, "ms"),
          st: tk.dual_clock_p95.status
        }
      ];
      tracksHtml = "<div class=\"maiq-drawer-tracks\">" +
        trackCards.map(function (item) {
          return "<div class=\"maiq-mini-track\">" +
            "<div class=\"maiq-mini-track-name\">" + escapeHtml(item.name) + "</div>" +
            "<div class=\"maiq-mini-track-val\">" + escapeHtml(item.val) + "</div>" +
            "<div class=\"maiq-mini-track-delta maiq-sym-" + item.st + "\">" + STATUS_META[item.st].symbol + " " + escapeHtml(item.delta) + "</div>" +
            "</div>";
        }).join("") +
        "</div>";
    } else if (cell.is_infra_null) {
      tracksHtml = "<div class=\"maiq-alerts-empty\">链路异常退出（" + escapeHtml(cell.cot_excerpt || "INFRA_EXIT") + "），本次未产出有效评分（score = null）。</div>";
    } else {
      tracksHtml = "<div class=\"maiq-alerts-empty\">暂无四轨遥测细分数据。</div>";
    }

    var alertsHtml = relatedAlerts.length
      ? "<div class=\"maiq-drawer-section\"><div class=\"maiq-section-label\">关联告警与根因归类</div>" +
        relatedAlerts.map(function (a) {
          return "<div class=\"maiq-cause-box maiq-st-" + a.status + "\">" +
            "<div class=\"maiq-cause-head\"><span>" + STATUS_META[a.status].symbol + "</span><span>" + escapeHtml(a.title) + "</span></div>" +
            "<div>" + escapeHtml(a.detail || a.root_cause) + "</div>" +
            "</div>";
        }).join("") + "</div>"
      : "<div class=\"maiq-cause-box maiq-st-" + cell.status + "\">" +
          "<div class=\"maiq-cause-head\"><span>" + stMeta.symbol + "</span><span>" + escapeHtml(cell.cot_diff.root_cause_label_zh || stMeta.cause_zh) + "</span></div>" +
          "<div>" + escapeHtml(cell.root_cause) + "</div>" +
        "</div>";

    var isShift = cell.status === "VERSION_SHIFT";
    var diffViewMode = state.drawer.diffMode === "unified" ? "unified" : "split";
    var cot = cell.cot_diff;
    var cotContentHtml = "";

    if (diffViewMode === "unified") {
      cotContentHtml = "<div class=\"maiq-unified-diff\"><div class=\"maiq-cot-lines\">" +
        cot.diff_lines.map(function (ln) {
          var cls = ln.type === "del" ? "is-del" : (ln.type === "add" ? (isShift ? "is-add is-shift" : "is-add") : "is-ctx");
          var marker = ln.type === "del" ? "-" : (ln.type === "add" ? "+" : " ");
          return "<div class=\"maiq-cot-line " + cls + "\"><span class=\"maiq-diff-marker\" aria-hidden=\"true\">" + marker + "</span><span>" + escapeHtml(ln.text) + "</span></div>";
        }).join("") +
        "</div></div>";
    } else {
      var baseLines = cot.baseline || [];
      var todayLines = cot.today || [];
      var baseSet = {};
      var todaySet = {};
      baseLines.forEach(function (t) { baseSet[t] = true; });
      todayLines.forEach(function (t) { todaySet[t] = true; });

      var leftHtml = baseLines.map(function (line) {
        var changed = !todaySet[line];
        var cls = changed ? "is-del" : "is-ctx";
        var marker = changed ? "-" : " ";
        return "<div class=\"maiq-cot-line " + cls + "\"><span class=\"maiq-diff-marker\" aria-hidden=\"true\">" + marker + "</span><span>" + escapeHtml(line) + "</span></div>";
      }).join("");

      var rightHtml = todayLines.map(function (line) {
        var changed = !baseSet[line];
        var cls = changed ? (isShift ? "is-add is-shift" : "is-add") : "is-ctx";
        var marker = changed ? "+" : " ";
        return "<div class=\"maiq-cot-line " + cls + "\"><span class=\"maiq-diff-marker\" aria-hidden=\"true\">" + marker + "</span><span>" + escapeHtml(line) + "</span></div>";
      }).join("");

      cotContentHtml = "<div class=\"maiq-diff-grid\">" +
        "<div class=\"maiq-diff-pane\">" +
          "<div class=\"maiq-diff-pane-title\"><span>基线 CoT (Baseline)</span><span class=\"maiq-mono\">- 差异</span></div>" +
          "<div class=\"maiq-cot-lines\">" + leftHtml + "</div>" +
        "</div>" +
        "<div class=\"maiq-diff-pane\">" +
          "<div class=\"maiq-diff-pane-title\"><span>今日 CoT (Today)</span><span class=\"maiq-mono\">+ 当前</span></div>" +
          "<div class=\"maiq-cot-lines\">" + rightHtml + "</div>" +
        "</div>" +
        "</div>";
    }

    var crossVersion = cell.rule_semver !== data.rule_semver
      ? "跨规则对比（当前 rule " + cell.rule_semver + " vs 最新 " + data.rule_semver + "）"
      : "同规则版本对比（rule " + cell.rule_semver + "）";

    var badgeStatus = (cell.is_missing && !cell.is_infra_null)
      ? "<span class=\"maiq-badge maiq-cell-missing\">\u25cb 无数据</span>"
      : renderStatusBadge(cell.status, stMeta.label_zh + " \u00b7 " + cell.status);

    return "<div class=\"maiq-drawer-head\">" +
      "<div class=\"maiq-drawer-title-wrap\">" +
        "<h3 class=\"maiq-drawer-title\" id=\"maiqDrawerTitle\">" +
          "<span>" + escapeHtml(modelId) + "</span>" +
          badgeStatus +
        "</h3>" +
        "<div class=\"maiq-drawer-sub maiq-num\">" + escapeHtml(cell.dim_name_zh) + " \u00b7 " + escapeHtml(cell.date || dateStr) + " \u00b7 样本 " + escapeHtml(cell.sample_count) + " 局</div>" +
      "</div>" +
      "<button type=\"button\" class=\"maiq-btn maiq-drawer-close\" data-action=\"close-drawer\" aria-label=\"关闭检查器\">\u00d7</button>" +
    "</div>" +
    "<div class=\"maiq-drawer-body\">" +
      "<div class=\"maiq-drawer-section\">" +
        "<div class=\"maiq-section-label\">立方体下钻（Models \u00d7 6 Dims \u00d7 Days）</div>" +
        "<div class=\"maiq-drill-row\" role=\"group\" aria-label=\"切换维度\">" + dimButtons + "</div>" +
        "<div class=\"maiq-drill-row\" role=\"group\" aria-label=\"切换日期\">" + dayButtons + "</div>" +
      "</div>" +
      alertsHtml +
      "<div class=\"maiq-drawer-section\">" +
        "<div class=\"maiq-section-label\">四条正交遥测轨迹 Delta</div>" +
        tracksHtml +
      "</div>" +
      "<div class=\"maiq-provenance maiq-num\">" +
        "<span>canary_id: <strong class=\"maiq-mono\">" + escapeHtml(cell.canary_id || cell.canary_suite_version) + "</strong></span>" +
        "<span>sample_count: <strong class=\"maiq-mono\">" + escapeHtml(cell.sample_count) + "</strong></span>" +
        "<span>rule_semver: <strong class=\"maiq-mono\">" + escapeHtml(cell.rule_semver) + "</strong></span>" +
        "<span>" + escapeHtml(crossVersion) + "</span>" +
      "</div>" +
      "<div class=\"maiq-drawer-section\">" +
        "<div class=\"maiq-diff-head\">" +
          "<div class=\"maiq-section-label\">基线 vs 今日 CoT Diff</div>" +
          "<div class=\"maiq-seg\" role=\"group\" aria-label=\"CoT Diff 视图\">" +
            "<button type=\"button\" class=\"maiq-btn maiq-drill-btn\" data-action=\"diff-mode\" data-diff-mode=\"split\" aria-pressed=\"" + (diffViewMode === "split" ? "true" : "false") + "\">并排对比</button>" +
            "<button type=\"button\" class=\"maiq-btn maiq-drill-btn\" data-action=\"diff-mode\" data-diff-mode=\"unified\" aria-pressed=\"" + (diffViewMode === "unified" ? "true" : "false") + "\">行内 Diff</button>" +
          "</div>" +
        "</div>" +
        "<div class=\"maiq-diff-summary\">" + escapeHtml(cot.summary_zh) + "</div>" +
        cotContentHtml +
      "</div>" +
    "</div>";
  }

  function renderPanelHtml(state, data) {
    var overallMeta = STATUS_META[data.overall_status] || STATUS_META.HEALTHY;
    var originText = data.origin === "live"
      ? "Live MA_IQ"
      : "Offline Sample Baseline \u00b7 离线样本基线";

    var statusCounts = { ALL: data.models.length, HEALTHY: 0, VERSION_SHIFT: 0, INFRA_OR_WATCH: 0, CONFIRMED_DEGRADED: 0 };
    data.models.forEach(function (m) {
      statusCounts[m.status] = (statusCounts[m.status] || 0) + 1;
    });

    var filterButtons = "<button type=\"button\" class=\"maiq-btn maiq-filter-btn maiq-num\" data-action=\"filter-status\" data-filter=\"ALL\" aria-pressed=\"" + (state.statusFilter === "ALL" ? "true" : "false") + "\">全部 " + statusCounts.ALL + "</button>" +
      STATUS_ORDER.map(function (st) {
        var meta = STATUS_META[st];
        return "<button type=\"button\" class=\"maiq-btn maiq-filter-btn maiq-num\" data-action=\"filter-status\" data-filter=\"" + st + "\" aria-pressed=\"" + (state.statusFilter === st ? "true" : "false") + "\">" +
          "<span class=\"maiq-sym-" + st + "\" aria-hidden=\"true\">" + meta.symbol + "</span>" +
          "<span>" + escapeHtml(meta.label_zh) + " " + statusCounts[st] + "</span>" +
          "</button>";
      }).join("");

    var visibleAlerts = state.statusFilter === "ALL"
      ? data.alerts
      : data.alerts.filter(function (a) { return a.status === state.statusFilter; });

    var alertButtons = visibleAlerts.length
      ? visibleAlerts.map(function (a) {
          var meta = STATUS_META[a.status];
          return "<button type=\"button\" class=\"maiq-alert-btn maiq-st-" + a.status + "\" data-action=\"open-alert\" data-model=\"" + escapeHtml(a.model_id) + "\" data-dim=\"" + escapeHtml(a.dim) + "\" data-date=\"" + escapeHtml(a.date) + "\" title=\"" + escapeHtml(a.detail || a.root_cause) + "\">" +
            "<span class=\"maiq-dot-sym\" aria-hidden=\"true\">" + meta.symbol + "</span>" +
            "<span class=\"maiq-alert-title\">" + escapeHtml(a.title) + "</span>" +
            "</button>";
        }).join("")
      : "<div class=\"maiq-alerts-empty\">当前筛选条件下无活跃告警。</div>";

    var trackSeries = computeTrackSeries(data, state.statusFilter);
    var tracksHtml = TRACK_DEFS.map(function (def) {
      var s = trackSeries[def.key];
      var stMeta = STATUS_META[s.status];
      var mainVal = def.key === "dual_clock_p95"
        ? (s.current ? s.current + "ms" : "\u2014")
        : (s.values.length ? s.current.toFixed(1) + def.unit : "\u2014");
      var deltaStr = def.key === "dual_clock_p95"
        ? formatSigned(s.delta, 0, "ms")
        : formatSigned(s.delta, 1, def.unit);
      var footLeft = def.key === "dual_clock_p95"
        ? "战术 P95: " + (s.tacticalCurrent ? s.tacticalCurrent + "ms (" + formatSigned(s.tacticalDelta, 0, "ms") + ")" : "\u2014")
        : "基线: " + (s.values.length ? s.baseline.toFixed(1) + def.unit : "\u2014");
      var footRight = s.values.length + " 天窗口";

      return "<div class=\"maiq-track-card\">" +
        "<div class=\"maiq-track-top\">" +
          "<div>" +
            "<div class=\"maiq-track-name\">" + escapeHtml(def.title) + "</div>" +
            "<div class=\"maiq-track-sub\">" + escapeHtml(def.label_zh) + "</div>" +
          "</div>" +
          renderStatusBadge(s.status, stMeta.short_zh) +
        "</div>" +
        "<div class=\"maiq-track-metrics\">" +
          "<span class=\"maiq-track-val\">" + escapeHtml(mainVal) + "</span>" +
          "<span class=\"maiq-track-delta maiq-sym-" + s.status + "\">" + stMeta.symbol + " \u0394 " + escapeHtml(deltaStr) + "</span>" +
        "</div>" +
        renderSparklineSvg(def.key, s.values, s.status) +
        "<div class=\"maiq-track-foot maiq-num\"><span>" + escapeHtml(footLeft) + "</span><span>" + escapeHtml(footRight) + "</span></div>" +
      "</div>";
    }).join("");

    var viewMode = state.viewMode;
    var selectedDate = state.selectedDate;
    var selectedDim = state.selectedDim;
    var subBarHtml = "";

    if (viewMode === "dims") {
      subBarHtml = "<span class=\"maiq-subbar-label\">日期切片:</span>" +
        data.dates.map(function (ds) {
          return "<button type=\"button\" class=\"maiq-btn maiq-drill-btn maiq-num\" data-action=\"select-date\" data-date=\"" + escapeHtml(ds) + "\" aria-pressed=\"" + (ds === selectedDate ? "true" : "false") + "\">" +
            escapeHtml(formatShortDate(ds)) +
            "</button>";
        }).join("");
    } else {
      subBarHtml = "<span class=\"maiq-subbar-label\">维度切片:</span>" +
        "<button type=\"button\" class=\"maiq-btn maiq-drill-btn\" data-action=\"select-dim\" data-dim=\"ALL\" aria-pressed=\"" + (selectedDim === "ALL" ? "true" : "false") + "\">综合最差</button>" +
        data.dims.map(function (d) {
          return "<button type=\"button\" class=\"maiq-btn maiq-drill-btn\" data-action=\"select-dim\" data-dim=\"" + escapeHtml(d.id) + "\" aria-pressed=\"" + (d.id === selectedDim ? "true" : "false") + "\">" +
            escapeHtml(d.short_zh) +
            "</button>";
        }).join("");
    }

    var cols = viewMode === "dims"
      ? data.dims.map(function (d) { return { id: d.id, label: d.short_zh, sub: d.name_zh }; })
      : data.dates.map(function (ds) { return { id: ds, label: formatShortDate(ds), sub: ds }; });

    var theadHtml = "<thead><tr><th class=\"maiq-col-model\" scope=\"col\">模型（官方命名）</th>" +
      cols.map(function (col) {
        return "<th scope=\"col\" title=\"" + escapeHtml(col.sub) + "\">" + escapeHtml(col.label) + "</th>";
      }).join("") +
      "</tr></thead>";

    var tbodyHtml = "<tbody>" +
      data.models.map(function (m) {
        var rowCellsHtml = cols.map(function (col) {
          var cellObj;
          var targetDim;
          var targetDate;
          if (viewMode === "dims") {
            targetDim = col.id;
            targetDate = selectedDate;
            cellObj = findCell(data, m.model_id, targetDim, targetDate);
          } else {
            targetDate = col.id;
            if (selectedDim === "ALL") {
              var agg = aggregateModelDayCell(data, m.model_id, targetDate);
              if (agg) {
                targetDim = agg.dim;
                cellObj = {
                  status: agg.status,
                  score: agg.score,
                  delta: agg.delta,
                  sample_count: agg.representative ? agg.representative.sample_count : 0,
                  is_missing: false,
                  dim_short_zh: agg.dim_short_zh
                };
              } else {
                targetDim = data.dims[0].id;
                cellObj = { status: "HEALTHY", score: null, delta: null, sample_count: 0, is_missing: true, dim_short_zh: "" };
              }
            } else {
              targetDim = selectedDim;
              cellObj = findCell(data, m.model_id, targetDim, targetDate);
            }
          }

          var st = cellObj.status;
          var stMeta = STATUS_META[st];
          var isSelected = state.drawer.open &&
            state.drawer.modelId === m.model_id &&
            state.drawer.dimId === targetDim &&
            state.drawer.date === targetDate;
          var isDimmed = state.statusFilter !== "ALL" && st !== state.statusFilter;

          var isInfraNull = Boolean(cellObj.is_infra_null);
          var isTrueMissing = Boolean(cellObj.is_missing && !isInfraNull);
          var scoreText = cellObj.score === null ? "\u2014" : cellObj.score.toFixed(1);
          var deltaCore = isInfraNull
            ? "链路异常"
            : (isTrueMissing
              ? "无数据"
              : (cellObj.delta !== null ? formatSigned(cellObj.delta, 1, "") : "基线无"));
          var sampleHtml = (!isTrueMissing && cellObj.sample_count > 0)
            ? ("<span class=\"maiq-cell-n\"> \u00b7 n=" + escapeHtml(cellObj.sample_count) + "</span>")
            : "";
          var dimLabel = viewMode === "dims" ? col.label : (selectedDim === "ALL" ? cellObj.dim_short_zh : getDimMeta(selectedDim).short_zh);
          var dateLabel = viewMode === "dims" ? selectedDate : col.id;
          var ariaLabel = m.model_id + "，" + dimLabel + "，" + dateLabel + "，状态：" + (isTrueMissing ? "无数据" : (stMeta.label_zh + "（" + st + "）")) + "，得分：" + scoreText + "，变化：" + deltaCore + (cellObj.sample_count ? "，样本 " + cellObj.sample_count + " 局" : "") + (isInfraNull && cellObj.cot_excerpt ? "，" + cellObj.cot_excerpt : "") + "，点击查看 CoT Diff";

          var classes = "maiq-cell " + (isTrueMissing ? "maiq-cell-missing" : ("maiq-st-" + st)) +
            (isInfraNull ? " maiq-cell-infra-null" : "") +
            (isSelected ? " is-selected" : "") +
            (isDimmed ? " is-dimmed" : "");

          var iqStatusAttr = isTrueMissing ? "" : (" data-iq-status=\"" + st + "\"");
          var dataStatusVal = isTrueMissing ? "MISSING" : st;

          return "<td class=\"maiq-td\">" +
            "<button type=\"button\" class=\"" + classes + "\" data-action=\"inspect-cell\" data-model=\"" + escapeHtml(m.model_id) + "\" data-dim=\"" + escapeHtml(targetDim) + "\" data-date=\"" + escapeHtml(targetDate) + "\" data-status=\"" + dataStatusVal + "\"" + iqStatusAttr + " data-missing=\"" + (isTrueMissing ? "true" : "false") + "\"" + (isInfraNull ? " data-infra-null=\"true\"" : "") + " aria-pressed=\"" + (isSelected ? "true" : "false") + "\" aria-label=\"" + escapeHtml(ariaLabel) + "\">" +
              "<span class=\"maiq-cell-top\"><span class=\"maiq-dot-sym\" aria-hidden=\"true\">" + (isTrueMissing ? "\u25cb" : stMeta.symbol) + "</span><span>" + escapeHtml(scoreText) + "</span></span>" +
              "<span class=\"maiq-cell-delta\">" + escapeHtml(deltaCore) + sampleHtml + "</span>" +
            "</button>" +
          "</td>";
        }).join("");

        return "<tr>" +
          "<th scope=\"row\" class=\"maiq-model-cell\">" +
            "<div class=\"maiq-model-name\"><span class=\"maiq-sym-" + m.status + "\" aria-hidden=\"true\">" + STATUS_META[m.status].symbol + "</span><span>" + escapeHtml(m.model_id) + "</span></div>" +
            (m.provider ? "<div class=\"maiq-model-provider\">" + escapeHtml(m.provider) + "</div>" : "") +
          "</th>" +
          rowCellsHtml +
        "</tr>";
      }).join("") +
    "</tbody>";

    var viewHint = viewMode === "dims"
      ? "当前显示：" + selectedDate + " \u00b7 Models \u00d7 6 Dims（点击任意单元格打开 基线 vs 今日 CoT Diff）"
      : "当前显示：" + (selectedDim === "ALL" ? "真实日度汇总 / 6 维度最差状态" : getDimMeta(selectedDim).name_zh) + " \u00b7 Models \u00d7 " + data.dates.length + " Days";

    return "<div class=\"maiq-header\">" +
      "<div class=\"maiq-header-top\">" +
        "<div class=\"maiq-title-group\">" +
          "<h2 class=\"maiq-title\">模型智商健康雷达（#iq）</h2>" +
          renderStatusBadge(data.overall_status, overallMeta.label_zh + " \u00b7 " + data.overall_status) +
          "<span class=\"maiq-origin-tag\" data-origin=\"" + data.origin + "\">" + escapeHtml(originText) + "</span>" +
        "</div>" +
        "<div class=\"maiq-meta-row maiq-num\">" +
          "<span class=\"maiq-meta-item\">Canary: <strong class=\"maiq-mono\">" + escapeHtml(data.canary_suite_version) + "</strong></span>" +
          "<span class=\"maiq-meta-item\">Rule: <strong class=\"maiq-mono\">" + escapeHtml(data.rule_semver) + "</strong></span>" +
          "<span class=\"maiq-meta-item\">更新: " + escapeHtml(formatDisplayTimestamp(data.generated_at)) + "</span>" +
        "</div>" +
      "</div>" +
      "<div class=\"maiq-filter-strip\">" +
        "<div class=\"maiq-filter-group\" role=\"group\" aria-label=\"状态筛选与图例\">" + filterButtons + "</div>" +
        "<span class=\"maiq-filter-hint\">颜色 + 符号 + 文字三重编码，点击过滤</span>" +
      "</div>" +
    "</div>" +

    "<div class=\"maiq-alerts-bar\" role=\"region\" aria-label=\"活跃告警\">" +
      "<div class=\"maiq-alerts-head\">" +
        "<span class=\"maiq-num\">活跃告警（" + visibleAlerts.length + " / " + data.alerts.length + "）</span>" +
        "<span class=\"maiq-filter-hint\">点击告警直达 CoT Diff 根因检查器</span>" +
      "</div>" +
      "<div class=\"maiq-alerts-list\">" + alertButtons + "</div>" +
    "</div>" +

    "<div class=\"maiq-tracks\" role=\"region\" aria-label=\"四条正交遥测轨迹\">" + tracksHtml + "</div>" +

    "<div class=\"maiq-itr-mount\">" + renderTrendSectionHtml(state, data) + "</div>" +

    "<div class=\"maiq-matrix-section\">" +
      "<div class=\"maiq-toolbar\">" +
        "<div class=\"maiq-seg\" role=\"group\" aria-label=\"热力矩阵视图切换\">" +
          "<button type=\"button\" class=\"maiq-btn\" data-action=\"view-mode\" data-view-mode=\"dims\" aria-pressed=\"" + (viewMode === "dims" ? "true" : "false") + "\">Models \u00d7 6 Dims</button>" +
          "<button type=\"button\" class=\"maiq-btn\" data-action=\"view-mode\" data-view-mode=\"days\" aria-pressed=\"" + (viewMode === "days" ? "true" : "false") + "\">Models \u00d7 " + data.dates.length + " Days</button>" +
        "</div>" +
        "<div class=\"maiq-subbar\" role=\"group\" aria-label=\"矩阵切片选择\">" + subBarHtml + "</div>" +
      "</div>" +
      "<div class=\"maiq-matrix-scroll\">" +
        "<table class=\"maiq-matrix-table\">" + theadHtml + tbodyHtml + "</table>" +
      "</div>" +
      "<div class=\"maiq-matrix-caption\">" +
        "<span>" + escapeHtml(viewHint) + "</span>" +
        "<span class=\"maiq-num\">" + data.models.length + " 模型 \u00d7 " + data.dims.length + " 维度 \u00d7 " + data.dates.length + " 天</span>" +
      "</div>" +
    "</div>";
  }

  /* ---------------- Lifecycle: Mount / Unmount ---------------- */

  function mount(containerEl, opts) {
    unmount();
    ensureStylesInjected();

    var container = containerEl || (root.document && root.document.getElementById("maSlotIq"));
    if (!container) return null;

    var options = opts || {};
    var instanceId = ++INSTANCE_SEQ;
    var resolved = resolveRawIqData(options);
    var data = normalizeIqData(resolved.raw, resolved.origin);

    var savedView = safeGetStorage("viewMode");
    var initialView = options.viewMode || (savedView === "days" ? "days" : "dims");
    var latestDate = data.dates[data.dates.length - 1];

    var initialWidth = container.clientWidth ? Math.max(280, container.clientWidth - 52) : 840;

    var state = {
      id: instanceId,
      opts: options,
      statusFilter: "ALL",
      viewMode: initialView,
      selectedDate: latestDate,
      selectedDim: "ALL",
      trend: {
        scope: "all",
        yMode: "auto",
        hiddenModels: {},
        activeBatchIdx: -1,
        chartWidth: clamp(Math.round(initialWidth), 280, 1280)
      },
      drawer: {
        open: false,
        modelId: null,
        dimId: null,
        date: null,
        diffMode: "split",
        triggerEl: null
      }
    };

    var rootEl = root.document.createElement("section");
    rootEl.className = "maiq-root";
    rootEl.setAttribute("aria-label", "模型智商健康雷达");
    var initialTheme = detectTheme(options.theme);
    rootEl.setAttribute("data-maiq-theme", initialTheme);
    rootEl.setAttribute("data-maiq-origin", data.origin);

    var panelBody = root.document.createElement("div");
    panelBody.className = "maiq-panel-body";
    rootEl.appendChild(panelBody);

    /* Non-modal right-side drawer mounted inside rootEl for scoped tokens */
    var drawerEl = root.document.createElement("aside");
    drawerEl.className = "maiq-drawer";
    drawerEl.setAttribute("data-maiq-theme", initialTheme);
    drawerEl.setAttribute("role", "dialog");
    drawerEl.setAttribute("aria-modal", "false");
    drawerEl.setAttribute("aria-labelledby", "maiqDrawerTitle");
    drawerEl.hidden = true;
    rootEl.appendChild(drawerEl);

    container.innerHTML = "";
    container.appendChild(rootEl);

    function applyTheme() {
      var nextTheme = detectTheme(state.opts.theme);
      rootEl.setAttribute("data-maiq-theme", nextTheme);
      drawerEl.setAttribute("data-maiq-theme", nextTheme);
    }

    function updateSelectedCellMarkers() {
      var buttons = panelBody.querySelectorAll(".maiq-cell");
      for (var i = 0; i < buttons.length; i++) {
        var btn = buttons[i];
        var match = state.drawer.open &&
          btn.getAttribute("data-model") === state.drawer.modelId &&
          btn.getAttribute("data-dim") === state.drawer.dimId &&
          btn.getAttribute("data-date") === state.drawer.date;
        if (match) {
          btn.classList.add("is-selected");
          btn.setAttribute("aria-pressed", "true");
        } else {
          btn.classList.remove("is-selected");
          btn.setAttribute("aria-pressed", "false");
        }
      }
    }

    function setTrendActiveBatch(viewIdx) {
      var stage = panelBody.querySelector(".maiq-itr-stage");
      if (!stage) return;
      var tip = stage.querySelector(".maiq-itr-tip");
      var hls = stage.querySelectorAll(".maiq-itr-col-hl");
      var lines = stage.querySelectorAll(".maiq-itr-crosshair");

      for (var i = 0; i < hls.length; i++) {
        if (Number(hls[i].getAttribute("data-col-hl")) === viewIdx) hls[i].classList.add("is-active");
        else hls[i].classList.remove("is-active");
      }
      for (var j = 0; j < lines.length; j++) {
        if (Number(lines[j].getAttribute("data-col-line")) === viewIdx) lines[j].classList.add("is-active");
        else lines[j].classList.remove("is-active");
      }

      if (!tip) return;
      var batches = getFilteredTrendBatches(data.trend, state.trend.scope);
      var activeModels = data.trend.models.filter(function (m) { return !state.trend.hiddenModels[m.model_id]; });

      if (viewIdx < 0 || viewIdx >= batches.length || !activeModels.length) {
        state.trend.activeBatchIdx = -1;
        tip.hidden = true;
        return;
      }

      state.trend.activeBatchIdx = viewIdx;
      var batch = batches[viewIdx];
      tip.innerHTML = buildTrendTooltipHtml(batch, activeModels);
      tip.hidden = false;

      /* Smart horizontal placement inside .maiq-itr-stage without overflowing */
      var stageW = stage.clientWidth || 600;
      if (stageW > 460) {
        var vbW = Number(stage.getAttribute("data-vb-w")) || stageW;
        var hitEl = stage.querySelector(".maiq-itr-hit[data-batch-idx=\"" + viewIdx + "\"]");
        var bxSvg = hitEl ? Number(hitEl.getAttribute("data-batch-x")) : vbW / 2;
        var bxPx = (bxSvg / vbW) * stageW;
        var tipW = tip.offsetWidth || 228;
        var gap = 14;
        var leftPx = (bxPx + gap + tipW <= stageW - 8)
          ? (bxPx + gap)
          : Math.max(8, bxPx - tipW - gap);
        tip.style.left = Math.round(leftPx) + "px";
        tip.style.right = "auto";
        tip.style.top = "10px";
      } else {
        tip.style.left = "6px";
        tip.style.right = "6px";
        tip.style.top = "6px";
      }
    }

    function renderTrendOnly() {
      var mountEl = panelBody.querySelector(".maiq-itr-mount");
      if (!mountEl) return;
      mountEl.innerHTML = renderTrendSectionHtml(state, data);
      state.trend.activeBatchIdx = -1;
    }

    function renderPanel() {
      panelBody.innerHTML = renderPanelHtml(state, data);
      state.trend.activeBatchIdx = -1;
    }

    function renderDrawer(focusDrawer) {
      if (!state.drawer.open) {
        drawerEl.hidden = true;
        drawerEl.innerHTML = "";
        updateSelectedCellMarkers();
        return;
      }
      drawerEl.innerHTML = renderDrawerHtml(state, data);
      drawerEl.hidden = false;
      updateSelectedCellMarkers();
      if (focusDrawer) {
        var closeBtn = drawerEl.querySelector("[data-action=\"close-drawer\"]");
        if (closeBtn && typeof closeBtn.focus === "function") {
          closeBtn.focus();
        }
      }
    }

    function openInspector(modelId, dimId, dateStr, triggerEl) {
      state.drawer.open = true;
      state.drawer.modelId = modelId;
      state.drawer.dimId = dimId || data.dims[0].id;
      state.drawer.date = dateStr || data.dates[data.dates.length - 1];
      if (triggerEl) state.drawer.triggerEl = triggerEl;
      renderDrawer(true);
    }

    function closeInspector(restoreFocus) {
      if (!state.drawer.open) return;
      var prevTrigger = state.drawer.triggerEl;
      state.drawer.open = false;
      state.drawer.triggerEl = null;
      renderDrawer(false);
      if (restoreFocus && prevTrigger && root.document.contains(prevTrigger) && typeof prevTrigger.focus === "function") {
        prevTrigger.focus();
      }
    }

    function restoreFocusByAttr(scopeEl, action, attrName, attrValue) {
      if (!scopeEl) return;
      var btns = scopeEl.querySelectorAll("[data-action=\"" + action + "\"]");
      for (var i = 0; i < btns.length; i++) {
        if (btns[i].getAttribute(attrName) === attrValue && typeof btns[i].focus === "function") {
          btns[i].focus();
          return;
        }
      }
    }

    function onClick(ev) {
      var target = ev.target && ev.target.closest ? ev.target.closest("[data-action]") : null;
      if (!target || !rootEl.contains(target)) return;
      var action = target.getAttribute("data-action");

      if (action === "trend-scope") {
        var nextScope = target.getAttribute("data-scope") === "comparable" ? "comparable" : "all";
        state.trend.scope = nextScope;
        renderTrendOnly();
        restoreFocusByAttr(panelBody, "trend-scope", "data-scope", nextScope);
        return;
      }
      if (action === "trend-yaxis") {
        var nextY = target.getAttribute("data-yaxis") === "fixed" ? "fixed" : "auto";
        state.trend.yMode = nextY;
        renderTrendOnly();
        restoreFocusByAttr(panelBody, "trend-yaxis", "data-yaxis", nextY);
        return;
      }
      if (action === "trend-toggle-model") {
        var tMid = target.getAttribute("data-model");
        if (tMid) {
          state.trend.hiddenModels[tMid] = !state.trend.hiddenModels[tMid];
          renderTrendOnly();
          restoreFocusByAttr(panelBody, "trend-toggle-model", "data-model", tMid);
        }
        return;
      }
      if (action === "filter-status") {
        var nextFilter = target.getAttribute("data-filter") || "ALL";
        state.statusFilter = (state.statusFilter === nextFilter && nextFilter !== "ALL") ? "ALL" : nextFilter;
        renderPanel();
        restoreFocusByAttr(panelBody, "filter-status", "data-filter", nextFilter);
        return;
      }
      if (action === "view-mode") {
        var vm = target.getAttribute("data-view-mode") === "days" ? "days" : "dims";
        state.viewMode = vm;
        safeSetStorage("viewMode", vm);
        renderPanel();
        restoreFocusByAttr(panelBody, "view-mode", "data-view-mode", vm);
        return;
      }
      if (action === "select-date") {
        var nextDate = target.getAttribute("data-date") || data.dates[data.dates.length - 1];
        state.selectedDate = nextDate;
        renderPanel();
        restoreFocusByAttr(panelBody, "select-date", "data-date", nextDate);
        return;
      }
      if (action === "select-dim") {
        var nextDim = target.getAttribute("data-dim") || "ALL";
        state.selectedDim = nextDim;
        renderPanel();
        restoreFocusByAttr(panelBody, "select-dim", "data-dim", nextDim);
        return;
      }
      if (action === "inspect-cell" || action === "open-alert") {
        var mid = target.getAttribute("data-model");
        var did = target.getAttribute("data-dim");
        var ds = target.getAttribute("data-date");
        if (mid) openInspector(mid, did, ds, target);
        return;
      }
      if (action === "close-drawer") {
        closeInspector(true);
        return;
      }
      if (action === "drill-date") {
        var drDate = target.getAttribute("data-date") || state.drawer.date;
        state.drawer.date = drDate;
        renderDrawer(false);
        restoreFocusByAttr(drawerEl, "drill-date", "data-date", drDate);
        return;
      }
      if (action === "drill-dim") {
        var drDim = target.getAttribute("data-dim") || state.drawer.dimId;
        state.drawer.dimId = drDim;
        renderDrawer(false);
        restoreFocusByAttr(drawerEl, "drill-dim", "data-dim", drDim);
        return;
      }
      if (action === "diff-mode") {
        var dmMode = target.getAttribute("data-diff-mode") === "unified" ? "unified" : "split";
        state.drawer.diffMode = dmMode;
        renderDrawer(false);
        restoreFocusByAttr(drawerEl, "diff-mode", "data-diff-mode", dmMode);
      }
    }

    function onTrendPointerMove(ev) {
      var stage = ev.target && ev.target.closest ? ev.target.closest(".maiq-itr-stage") : null;
      if (!stage || !panelBody.contains(stage)) return;
      var rect = stage.getBoundingClientRect ? stage.getBoundingClientRect() : null;
      if (!rect || !rect.width) return;
      var vbW = Number(stage.getAttribute("data-vb-w")) || rect.width;
      var padL = Number(stage.getAttribute("data-pad-l")) || 0;
      var plotW = Number(stage.getAttribute("data-plot-w")) || vbW;
      var svgX = ((ev.clientX - rect.left) / rect.width) * vbW;
      if (svgX < padL - 12 || svgX > padL + plotW + 12) {
        setTrendActiveBatch(-1);
        return;
      }
      var batches = getFilteredTrendBatches(data.trend, state.trend.scope);
      if (!batches.length) return;
      var frac = batches.length <= 1 ? 0.5 : clamp((svgX - padL) / plotW, 0, 1);
      var idx = batches.length <= 1 ? 0 : Math.round(frac * (batches.length - 1));
      if (idx !== state.trend.activeBatchIdx) {
        setTrendActiveBatch(idx);
      }
    }

    function onTrendPointerLeave(ev) {
      var stage = ev.target && ev.target.closest ? ev.target.closest(".maiq-itr-stage") : null;
      if (!stage) {
        var stEl = panelBody.querySelector(".maiq-itr-stage");
        if (stEl && (!ev.relatedTarget || !stEl.contains(ev.relatedTarget))) {
          setTrendActiveBatch(-1);
        }
        return;
      }
      if (!ev.relatedTarget || !stage.contains(ev.relatedTarget)) {
        setTrendActiveBatch(-1);
      }
    }

    function onFocusIn(ev) {
      var hit = ev.target && ev.target.closest ? ev.target.closest(".maiq-itr-hit") : null;
      if (!hit || !panelBody.contains(hit)) return;
      var idx = Number(hit.getAttribute("data-batch-idx"));
      if (isFinite(idx)) setTrendActiveBatch(idx);
    }

    function onFocusOut(ev) {
      var hit = ev.target && ev.target.closest ? ev.target.closest(".maiq-itr-hit") : null;
      if (!hit) return;
      var next = ev.relatedTarget;
      if (next && next.closest && next.closest(".maiq-itr-hit")) return;
      setTrendActiveBatch(-1);
    }

    function onKeyDown(ev) {
      if (ev.key === "Escape" || ev.key === "Esc") {
        if (state.drawer.open) {
          ev.preventDefault();
          closeInspector(true);
          return;
        }
        if (state.trend.activeBatchIdx >= 0) {
          setTrendActiveBatch(-1);
        }
        return;
      }
      /* Polite focus trap while focus resides inside non-modal drawer */
      if (state.drawer.open && ev.key === "Tab" && drawerEl.contains(root.document.activeElement)) {
        var focusable = drawerEl.querySelectorAll("button:not([disabled]), [href], [tabindex]:not([tabindex=\"-1\"])");
        if (!focusable.length) return;
        var first = focusable[0];
        var last = focusable[focusable.length - 1];
        if (ev.shiftKey && root.document.activeElement === first) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && root.document.activeElement === last) {
          ev.preventDefault();
          first.focus();
        }
      }
    }

    function onDataUpdated() {
      var next = resolveRawIqData(state.opts);
      data = normalizeIqData(next.raw, next.origin);
      if (data.dates.indexOf(state.selectedDate) === -1) {
        state.selectedDate = data.dates[data.dates.length - 1];
      }
      rootEl.setAttribute("data-maiq-origin", data.origin);
      renderPanel();
      if (state.drawer.open) renderDrawer(false);
      syncHeaderPill(state.opts);
    }

    rootEl.addEventListener("click", onClick);
    rootEl.addEventListener("mousemove", onTrendPointerMove);
    rootEl.addEventListener("mouseleave", onTrendPointerLeave);
    rootEl.addEventListener("focusin", onFocusIn);
    rootEl.addEventListener("focusout", onFocusOut);
    root.document.addEventListener("keydown", onKeyDown);
    root.addEventListener("ma:iq-updated", onDataUpdated);

    /* Observe dark/light theme changes on <html> and <body> */
    var themeObserver = null;
    if (typeof root.MutationObserver === "function") {
      themeObserver = new root.MutationObserver(applyTheme);
      if (root.document.documentElement) {
        themeObserver.observe(root.document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
      }
      if (root.document.body) {
        themeObserver.observe(root.document.body, { attributes: true, attributeFilter: ["data-theme", "class"] });
      }
    }

    /* Observe ResizeObserver cleanly so chart viewBox and compact flag stay crisp without layout loops */
    var resizeObserver = null;
    if (typeof root.ResizeObserver === "function") {
      resizeObserver = new root.ResizeObserver(function (entries) {
        if (!entries || !entries.length) return;
        var w = entries[0].contentRect ? entries[0].contentRect.width : rootEl.offsetWidth;
        rootEl.setAttribute("data-maiq-compact", w < 640 ? "1" : "0");
        var nextChartW = clamp(Math.round(w - 52), 280, 1280);
        if (Math.abs(nextChartW - state.trend.chartWidth) >= 24) {
          state.trend.chartWidth = nextChartW;
          renderTrendOnly();
        }
      });
      resizeObserver.observe(rootEl);
    }

    var mql = null;
    var onMqlChange = function () { applyTheme(); };
    try {
      if (root.matchMedia) {
        mql = root.matchMedia("(prefers-color-scheme: dark)");
        if (typeof mql.addEventListener === "function") mql.addEventListener("change", onMqlChange);
        else if (typeof mql.addListener === "function") mql.addListener(onMqlChange);
      }
    } catch (_err) {
      mql = null;
    }

    renderPanel();
    syncHeaderPill(options);

    activeInstance = {
      id: instanceId,
      container: container,
      rootEl: rootEl,
      drawerEl: drawerEl,
      closeInspector: closeInspector,
      refresh: onDataUpdated,
      cleanup: function () {
        if (state.drawer.open) {
          state.drawer.open = false;
          drawerEl.hidden = true;
          drawerEl.innerHTML = "";
        }
        rootEl.removeEventListener("click", onClick);
        rootEl.removeEventListener("mousemove", onTrendPointerMove);
        rootEl.removeEventListener("mouseleave", onTrendPointerLeave);
        rootEl.removeEventListener("focusin", onFocusIn);
        rootEl.removeEventListener("focusout", onFocusOut);
        root.document.removeEventListener("keydown", onKeyDown);
        root.removeEventListener("ma:iq-updated", onDataUpdated);
        if (themeObserver) {
          themeObserver.disconnect();
          themeObserver = null;
        }
        if (resizeObserver) {
          resizeObserver.disconnect();
          resizeObserver = null;
        }
        if (mql) {
          try {
            if (typeof mql.removeEventListener === "function") mql.removeEventListener("change", onMqlChange);
            else if (typeof mql.removeListener === "function") mql.removeListener(onMqlChange);
          } catch (_err) {
            /* ignore */
          }
          mql = null;
        }
        if (container && container.contains(rootEl)) {
          container.innerHTML = "";
        }
      }
    };

    if (prefersReducedMotion()) {
      rootEl.setAttribute("data-maiq-reduced-motion", "1");
    }

    return activeInstance;
  }

  function unmount() {
    if (activeInstance) {
      var inst = activeInstance;
      activeInstance = null;
      inst.cleanup();
    }
  }

  function bootstrapHeaderPill() {
    if (!root.document) return;
    if (root.document.readyState === "loading") {
      if (!domReadyHooked) {
        domReadyHooked = true;
        root.document.addEventListener("DOMContentLoaded", function onReady() {
          root.document.removeEventListener("DOMContentLoaded", onReady);
          syncHeaderPill();
        });
      }
    } else {
      syncHeaderPill();
    }
  }

  root.MotionArenaV2 = root.MotionArenaV2 || {};
  root.MotionArenaV2.iqRadar = {
    mount: mount,
    unmount: unmount,
    getHeaderBadge: getHeaderBadge,
    version: VERSION
  };

  function getHeaderBadge(opts) {
    return computeHeaderBadge(opts);
  }

  bootstrapHeaderPill();
})(typeof window !== "undefined" ? window : this);
