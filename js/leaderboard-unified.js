/* MotionArena v2.1 · Unified Leaderboard (Stage <-> Radar) + Interactive Replay Playback Theatre
 * Classic zero-dependency IIFE JS module — 100% file:// compatible, zero ES modules.
 * Public API:
 *   window.MotionArenaV2 = window.MotionArenaV2 || {};
 *   window.MotionArenaV2.leaderboard = {
 *     mount(containerEl, opts), unmount(), setMode(mode), setTab(tab), version: "2.1.0",
 *     _normalizeReplayPayload(uid, payload, row, data), _testHelpers: Object.freeze(...)
 *   };
 * Palette: Codex Gray (light) + Carbon High-Contrast (dark) + crisp Blue / Sky / Violet / Amber / Red.
 * Strictly zero forbidden hues anywhere.
 */
(function (root) {
  "use strict";

  if (!root || typeof document === "undefined") return;

  var VERSION = "2.1.0";
  var STYLE_ID = "ma-leaderboard-unified-styles";
  var STORAGE_MODE_KEY = "ma_v2_lb_mode";
  var STORAGE_TAB_KEY = "ma_v2_lb_tab";
  var STORAGE_TRACK_KEY = "ma_v2_lb_track";
  var STORAGE_FX_KEY = "ma_v2_motion_fx";
  var REPLAY_TIMEOUT_MS = 3000;
  var REPLAY_LRU_MAX = 5;
  var COMMUNITY_TIMEOUT_MS = 3500;

  var DEFAULT_DIMS = [
    { id: "arithmetic_planning", short_zh: "精确算力", name_zh: "精确算力与长程规划" },
    { id: "realtime_spatial_rts", short_zh: "实时空间", name_zh: "实时空间与策略微操" },
    { id: "imperfect_info_prob", short_zh: "概率博弈", name_zh: "不完全信息与概率博弈" },
    { id: "social_tom", short_zh: "社交心智", name_zh: "社交推理与心理理论" },
    { id: "game_theory_cooperation", short_zh: "合作背刺", name_zh: "博弈论与合作背刺" },
    { id: "ood_generalization", short_zh: "盲测泛化", name_zh: "零样本泛化与盲测池" }
  ];

  var FORBIDDEN_NICKNAME_MAP = [
    [new RegExp("DS\u5feb\u7248|ds\u5feb\u7248|DS\u5feb\u677f|\u6df1\u6c42\u5feb\u7248", "g"), "DeepSeek-V4.1-Flash"],
    [new RegExp("DS\u6162\u7248|ds\u6162\u7248", "g"), "DeepSeek-V4-Pro"],
    [new RegExp("\u5343\u95eeMax", "g"), "Qwen4-Max"],
    [new RegExp("\u5343\u95ee35B", "g"), "Qwen4-35B"],
    [new RegExp("\u5343\u95ee3\\.8", "g"), "Qwen3.8-Max"],
    [new RegExp("\u5343\u95ee3\\.7", "g"), "Qwen3.7-Plus"],
    [new RegExp("\u667a\u8c315\\.4|GLM5\u5feb", "g"), "GLM-5.4"],
    [new RegExp("\u8c46\u5305Pro", "g"), "Doubao-Pro"]
  ];

  var PRIVACY_REDACT_RULES = [
    new RegExp("\\/" + "Users" + "\\/[^\\s\"'<>]*", "g"),
    new RegExp("\\/" + "Volumes" + "\\/[^\\s\"'<>]*", "g"),
    new RegExp("s" + "k-[A-Za-z0-9_-]{8,}", "g"),
    new RegExp("AI" + "za[A-Za-z0-9_-]{10,}", "g"),
    new RegExp("Bea" + "rer\\s+[A-Za-z0-9._-]+", "gi"),
    new RegExp("ha" + "rzva", "gi"),
    new RegExp("hao" + "zehua", "gi")
  ];

  var FALLBACK_MODELS = [
    {
      model_id: "Qwen4-Max", provider: "Alibaba", elo: 1842.5, mu: 33.56, sigma: 1.52, rd: 63.8,
      matches_played: 38, wins: 24, violation_rate: 0.042, avg_latency_ms: 8620,
      avg_tokens_per_match: 19420, estimated_cost_usd: 0.048,
      dims: { arithmetic_planning: 82.1, realtime_spatial_rts: 76.4, imperfect_info_prob: 68.5, social_tom: 71.2, game_theory_cooperation: 77.6, ood_generalization: 78.0 },
      featured_match: "magic_tower_10f_live_20261224", game_id: "magic_tower", arena_game_id: "g124"
    },
    {
      model_id: "GPT-6.3", provider: "OpenAI", elo: 1918.2, mu: 35.46, sigma: 1.58, rd: 64.5,
      matches_played: 32, wins: 23, violation_rate: 0.015, avg_latency_ms: 19840,
      avg_tokens_per_match: 8420, estimated_cost_usd: 0.023,
      dims: { arithmetic_planning: 86.0, realtime_spatial_rts: 78.2, imperfect_info_prob: 74.6, social_tom: 69.8, game_theory_cooperation: 72.1, ood_generalization: 75.3 },
      featured_match: "ddz_ep01_mirror29_gpt-6.3-astra", game_id: "doudizhu", arena_game_id: "g093"
    },
    {
      model_id: "Claude Opus 5.5", provider: "Anthropic", elo: 1864.0, mu: 34.10, sigma: 1.54, rd: 62.4,
      matches_played: 28, wins: 17, violation_rate: 0.031, avg_latency_ms: 21350,
      avg_tokens_per_match: 12180, estimated_cost_usd: 0.092,
      dims: { arithmetic_planning: 81.4, realtime_spatial_rts: 64.8, imperfect_info_prob: 72.9, social_tom: 79.4, game_theory_cooperation: 74.0, ood_generalization: 71.5 },
      featured_match: "ddz_ep01_mirror29_claude-opus-5.5", game_id: "doudizhu", arena_game_id: "g093"
    },
    {
      model_id: "DeepSeek-V4.1-Flash", provider: "DeepSeek", elo: 1712.4, mu: 30.31, sigma: 2.15, rd: 90.3,
      matches_played: 22, wins: 11, violation_rate: 0.068, avg_latency_ms: 5480,
      avg_tokens_per_match: 21200, estimated_cost_usd: 0.0065,
      dims: { arithmetic_planning: 80.0, realtime_spatial_rts: 58.6, imperfect_info_prob: 56.2, social_tom: 62.4, game_theory_cooperation: 54.8, ood_generalization: 61.1 },
      featured_match: "tentacle_wars_arena_4p_live", game_id: "tentacle_wars", arena_game_id: "g120"
    },
    {
      model_id: "GLM-5.4", provider: "Zhipu", elo: 1684.8, mu: 29.62, sigma: 2.38, rd: 99.8,
      matches_played: 19, wins: 8, violation_rate: 0.094, avg_latency_ms: 9120,
      avg_tokens_per_match: 15800, estimated_cost_usd: 0.022,
      dims: { arithmetic_planning: 66.7, realtime_spatial_rts: 56.2, imperfect_info_prob: 54.0, social_tom: 49.5, game_theory_cooperation: 58.3, ood_generalization: 63.4 },
      featured_match: "gametheory_exp1_ipd_live", game_id: "gametheory_trilogy", arena_game_id: "g076"
    },
    {
      model_id: "Gemini-4-Hydrogen", provider: "Google", elo: 1748.6, mu: 31.22, sigma: 2.95, rd: 123.9,
      matches_played: 14, wins: 7, violation_rate: 0.072, avg_latency_ms: 11800,
      avg_tokens_per_match: 13900, estimated_cost_usd: 0.015,
      dims: { arithmetic_planning: 72.5, realtime_spatial_rts: 59.0, imperfect_info_prob: 78.0, social_tom: 55.0, game_theory_cooperation: 57.5, ood_generalization: 64.2 },
      featured_match: "tank_ep01_ffa10_tournament", game_id: "tank_code_policy", arena_game_id: "g146"
    },
    {
      model_id: "Qwen3.8-Max", provider: "Alibaba", elo: 1796.2, mu: 32.41, sigma: 3.12, rd: 131.0,
      matches_played: 12, wins: 6, violation_rate: 0.088, avg_latency_ms: 14200,
      avg_tokens_per_match: 6840, estimated_cost_usd: 0.011,
      dims: { arithmetic_planning: 74.0, realtime_spatial_rts: 60.5, imperfect_info_prob: 61.2, social_tom: 73.8, game_theory_cooperation: 65.0, ood_generalization: 66.8 },
      featured_match: "xmas-gift-steal-20261225", game_id: "xmas_white_elephant", arena_game_id: "g208"
    },
    {
      model_id: "Claude Sonnet 5.5", provider: "Anthropic", elo: 1731.5, mu: 30.79, sigma: 3.35, rd: 140.7,
      matches_played: 11, wins: 5, violation_rate: 0.055, avg_latency_ms: 10900,
      avg_tokens_per_match: 11200, estimated_cost_usd: 0.036,
      dims: { arithmetic_planning: 75.8, realtime_spatial_rts: 61.2, imperfect_info_prob: 64.0, social_tom: 70.1, game_theory_cooperation: 66.4, ood_generalization: 65.0 },
      featured_match: "qipashuo-ep01-20261225", game_id: "qipashuo_debate", arena_game_id: "g207"
    },
    {
      model_id: "DeepSeek-V4-Pro", provider: "DeepSeek", elo: 1762.1, mu: 31.55, sigma: 3.92, rd: 164.6,
      matches_played: 8, wins: 4, violation_rate: 0.061, avg_latency_ms: 16400,
      avg_tokens_per_match: 14500, estimated_cost_usd: 0.019,
      dims: { arithmetic_planning: 79.2, realtime_spatial_rts: 58.0, imperfect_info_prob: 62.5, social_tom: 59.0, game_theory_cooperation: 63.0, ood_generalization: 60.2 },
      featured_match: "rts_red_alert_2_heck_freezes_over_live", game_id: "rts_ra2_wc3", arena_game_id: "g133"
    },
    {
      model_id: "Gemini-4-Neon", provider: "Google", elo: 1784.4, mu: 32.11, sigma: 4.10, rd: 172.2,
      matches_played: 6, wins: 4, violation_rate: 0.035, avg_latency_ms: 12900,
      avg_tokens_per_match: 10200, estimated_cost_usd: 0.021,
      dims: { arithmetic_planning: 77.0, realtime_spatial_rts: 68.4, imperfect_info_prob: 69.2, social_tom: 66.0, game_theory_cooperation: 68.5, ood_generalization: 72.1 },
      featured_match: "space_werewolf_6models_20261226", game_id: "moonlit_werewolf", arena_game_id: "g098"
    },
    {
      model_id: "Gemini-4-Carbon", provider: "Google", elo: 1695.0, mu: 29.88, sigma: 4.45, rd: 186.9,
      matches_played: 5, wins: 2, violation_rate: 0.080, avg_latency_ms: 19200,
      avg_tokens_per_match: 12400, estimated_cost_usd: 0.018,
      dims: { arithmetic_planning: 70.1, realtime_spatial_rts: 71.5, imperfect_info_prob: 58.0, social_tom: 52.0, game_theory_cooperation: 56.2, ood_generalization: 62.0 },
      featured_match: "rts_warcraft_3_lost_temple_live", game_id: "rts_ra2_wc3", arena_game_id: "g133"
    },
    {
      model_id: "Qwen4-35B", provider: "Alibaba", elo: 1612.8, mu: 27.82, sigma: 4.20, rd: 176.4,
      matches_played: 7, wins: 2, violation_rate: 0.112, avg_latency_ms: 4820,
      avg_tokens_per_match: 9850, estimated_cost_usd: 0.0016,
      dims: { arithmetic_planning: 64.5, realtime_spatial_rts: 50.2, imperfect_info_prob: 49.8, social_tom: 53.0, game_theory_cooperation: 51.4, ood_generalization: 54.0 },
      featured_match: "h5_blind_h5-09_live", game_id: "h5_arcade_blind", arena_game_id: "g155"
    }
  ];

  var FALLBACK_GAMES = [
    { id: "magic_tower", name_zh: "经典魔塔 1-10F", dimension: "arithmetic_planning", arena_game_id: "g124", arena_mode_id: "magic_tower", topology: "solo_env" },
    { id: "tentacle_wars", name_zh: "细菌触手战争", dimension: "realtime_spatial_rts", arena_game_id: "g120", arena_mode_id: "bacteria_tentacle", topology: "ffa_k" },
    { id: "rts_ra2_wc3", name_zh: "红警2 & 魔兽3 经典 RTS", dimension: "realtime_spatial_rts", arena_game_id: "g133", arena_mode_id: "red_alert_rts", topology: "1v1" },
    { id: "tank_code_policy", name_zh: "弹射坦克 (Code-as-Policy)", dimension: "realtime_spatial_rts", arena_game_id: "g146", arena_mode_id: "tank-code-as-policy", topology: "ffa_k" },
    { id: "doudizhu", name_zh: "复式斗地主", dimension: "imperfect_info_prob", arena_game_id: "g093", arena_mode_id: "g093", topology: "team_kvk" },
    { id: "moonlit_werewolf", name_zh: "暗月与太空狼人杀", dimension: "social_tom", arena_game_id: "g098", arena_mode_id: "g098", topology: "team_kvk" },
    { id: "xmas_white_elephant", name_zh: "圣诞偷礼盲盒大战", dimension: "social_tom", arena_game_id: "g208", arena_mode_id: "xmas_white_elephant", topology: "ffa_k" },
    { id: "qipashuo_debate", name_zh: "AI 奇葩说 · 跑票辩论", dimension: "social_tom", arena_game_id: "g207", arena_mode_id: "qipashuo_debate", topology: "1v1" },
    { id: "gametheory_trilogy", name_zh: "博弈论三部曲", dimension: "game_theory_cooperation", arena_game_id: "g076", arena_mode_id: "ipd", topology: "coop_pve" },
    { id: "h5_arcade_blind", name_zh: "H5 街机盲测池", dimension: "ood_generalization", arena_game_id: "g155", arena_mode_id: "h5-09", topology: "solo_env" }
  ];

  var activeInstance = null;
  var memStorage = {};

  function esc(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeText(val) {
    var s = String(val == null ? "" : val);
    for (var i = 0; i < FORBIDDEN_NICKNAME_MAP.length; i++) {
      s = s.replace(FORBIDDEN_NICKNAME_MAP[i][0], FORBIDDEN_NICKNAME_MAP[i][1]);
    }
    for (var j = 0; j < PRIVACY_REDACT_RULES.length; j++) {
      s = s.replace(PRIVACY_REDACT_RULES[j], "[redacted]");
    }
    return s;
  }

  function safeUid(raw) {
    return String(raw || "match").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 96) || "match";
  }

  function isFiniteNum(v) {
    return typeof v === "number" && isFinite(v);
  }

  function num(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : (fallback === undefined ? null : fallback);
  }

  function fmtElo(v) {
    var n = num(v, null);
    return n === null ? "—" : n.toFixed(1);
  }

  function fmtPct(v) {
    var n = num(v, null);
    if (n === null) return "—";
    var p = n >= 0 && n <= 1.0001 ? n * 100 : n;
    return p.toFixed(1) + "%";
  }

  function fmtCost(v) {
    var n = num(v, null);
    if (n === null) return "—";
    if (n === 0) return "$0.0000";
    if (n < 0.001) return "$" + n.toFixed(5);
    if (n < 0.1) return "$" + n.toFixed(4);
    return "$" + n.toFixed(3);
  }

  function fmtMs(v) {
    var n = num(v, null);
    if (n === null || n <= 0) return "—";
    if (n >= 10000) return (n / 1000).toFixed(1) + "s";
    return Math.round(n) + "ms";
  }

  function fmtInt(v) {
    var n = num(v, null);
    if (n === null) return "—";
    return Math.round(n).toLocaleString("en-US");
  }

  function safeGet(key, fallback) {
    try {
      var ext = root.MotionArena && root.MotionArena.safeStorage;
      if (ext) {
        if (typeof ext.get === "function") {
          var v1 = ext.get(key);
          if (v1 !== null && v1 !== undefined && v1 !== "") return String(v1);
        } else if (typeof ext.getItem === "function") {
          var v2 = ext.getItem(key);
          if (v2 !== null && v2 !== undefined && v2 !== "") return String(v2);
        }
      }
      if (root.localStorage) {
        var v3 = root.localStorage.getItem(key);
        if (v3 !== null && v3 !== undefined && v3 !== "") return String(v3);
      }
    } catch (_) {}
    return memStorage[key] !== undefined ? memStorage[key] : fallback;
  }

  function safeSet(key, val) {
    var s = String(val);
    memStorage[key] = s;
    try {
      var ext = root.MotionArena && root.MotionArena.safeStorage;
      if (ext) {
        if (typeof ext.set === "function") { ext.set(key, s); return; }
        if (typeof ext.setItem === "function") { ext.setItem(key, s); return; }
      }
      if (root.localStorage) root.localStorage.setItem(key, s);
    } catch (_) {}
  }

  function parseHashParams() {
    var raw = String((root.location && root.location.hash) || "");
    var out = {};
    var qIdx = raw.indexOf("?");
    if (qIdx === -1) return out;
    var query = raw.slice(qIdx + 1).split("#")[0];
    var parts = query.split("&");
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i]) continue;
      var eq = parts[i].indexOf("=");
      var k = eq === -1 ? parts[i] : parts[i].slice(0, eq);
      var v = eq === -1 ? "" : parts[i].slice(eq + 1);
      try { out[decodeURIComponent(k)] = decodeURIComponent(v); } catch (_) { out[k] = v; }
    }
    return out;
  }

  function resolveTheme(containerEl, explicitTheme) {
    if (explicitTheme === "dark" || explicitTheme === "light") return explicitTheme;
    var el = containerEl;
    while (el && el.nodeType === 1) {
      var dt = el.getAttribute && el.getAttribute("data-theme");
      if (dt === "dark" || dt === "light") return dt;
      if (el.classList && el.classList.contains("dark")) return "dark";
      el = el.parentElement;
    }
    var html = document.documentElement;
    var body = document.body;
    if (html) {
      var hdt = html.getAttribute("data-theme");
      if (hdt === "dark" || hdt === "light") return hdt;
      if (html.classList && html.classList.contains("dark")) return "dark";
    }
    if (body) {
      var bdt = body.getAttribute("data-theme");
      if (bdt === "dark" || bdt === "light") return bdt;
      if (body.classList && body.classList.contains("dark")) return "dark";
    }
    try {
      if (root.matchMedia && root.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
    } catch (_) {}
    return "light";
  }

  function computeHonesty(matchesPlayed, rd, rowStatus) {
    var n = Math.max(0, Math.round(num(matchesPlayed, 0)));
    var r = num(rd, 350);
    if (rowStatus === "VERIFIED" && n >= 25 && r <= 65) return { code: "VERIFIED", zh: "已定级", tone: "blue", sym: "●" };
    if (n >= 25 && r <= 65) return { code: "VERIFIED", zh: "已定级", tone: "blue", sym: "●" };
    if (n >= 10) return { code: "SMALL_SAMPLE", zh: "小样本", tone: "amber", sym: "▲" };
    return { code: "UNRATED", zh: "未定级", tone: "slate", sym: "○" };
  }

  function buildFallbackDataset() {
    var lb = FALLBACK_MODELS.map(function (m, idx) {
      var sum = 0;
      var cnt = 0;
      var dimScores = {};
      DEFAULT_DIMS.forEach(function (d) {
        var sc = num(m.dims[d.id], 0);
        dimScores[d.id] = { score: sc, has_data: sc > 0, match_count: Math.max(1, Math.round(m.matches_played / 6)) };
        if (sc > 0) { sum += sc; cnt += 1; }
      });
      var ciHalf = Math.round(m.rd * 1.96 * 10) / 10;
      return {
        rank: idx + 1,
        model_id: m.model_id,
        display_name: m.model_id,
        provider: m.provider,
        elo: m.elo,
        mu: m.mu,
        sigma: m.sigma,
        rd: m.rd,
        ci_low: Math.round((m.elo - ciHalf) * 10) / 10,
        ci_high: Math.round((m.elo + ciHalf) * 10) / 10,
        conservative_rating: Math.round((m.mu - 3 * m.sigma) * 100) / 100,
        normalized_score: cnt ? Math.round((sum / cnt) * 10) / 10 : 0,
        matches_played: m.matches_played,
        wins: m.wins,
        win_rate: m.matches_played ? m.wins / m.matches_played : 0,
        violation_rate: m.violation_rate,
        avg_tokens_per_match: m.avg_tokens_per_match,
        avg_latency_ms: m.avg_latency_ms,
        estimated_cost_usd: m.estimated_cost_usd,
        dimensions_covered: cnt,
        pareto_optimal: m.model_id === "GPT-6.3" || m.model_id === "DeepSeek-V4.1-Flash" || m.model_id === "Qwen4-35B",
        topology: "ffa_k",
        honesty: computeHonesty(m.matches_played, m.rd),
        dimension_scores: dimScores,
        featured_match_uid: m.featured_match,
        featured_game_id: m.game_id,
        featured_arena_game_id: m.arena_game_id,
        game_scores: {}
      };
    });
    lb.sort(function (a, b) { return b.elo - a.elo; });
    lb.forEach(function (r, i) { r.rank = i + 1; });

    var ch = [
      { rank: 1, entry_id: "GPT-6.3::react", model_id: "GPT-6.3", harness_display_name: "ReAct", display_name: "GPT-6.3 · ReAct", topology: "cross-harness", elo: 1940.2, rd: 74.0, matches_played: 24, win_rate: 0.708, avg_tokens_per_match: 4210, estimated_cost_usd: 0.019, avg_latency_ms: 11200, game_id: "tank_code_policy", arena_game_id: "g146", match_uid: "tank_ep01_ffa10_tournament" },
      { rank: 2, entry_id: "DeepSeek-V4.1-Flash::react", model_id: "DeepSeek-V4.1-Flash", harness_display_name: "ReAct", display_name: "DeepSeek-V4.1-Flash · ReAct", topology: "cross-harness", elo: 1852.4, rd: 82.0, matches_played: 22, win_rate: 0.591, avg_tokens_per_match: 2040, estimated_cost_usd: 0.0028, avg_latency_ms: 4900, game_id: "tank_code_policy", arena_game_id: "g146", match_uid: "tank_ep01_bo5_r1" },
      { rank: 3, entry_id: "Qwen4-Max::code_policy", model_id: "Qwen4-Max", harness_display_name: "CodePolicy", display_name: "Qwen4-Max · CodePolicy", topology: "solo_env", elo: 1790.0, rd: 108.0, matches_played: 15, win_rate: 0.733, avg_tokens_per_match: 6820, estimated_cost_usd: 0.016, avg_latency_ms: 7800, game_id: "magic_tower", arena_game_id: "g124", match_uid: "magic_tower_10f_live_20261224", note: "solo_env 不计入 Track A PvP RD" },
      { rank: 4, entry_id: "GLM-5.4::coop_plan", model_id: "GLM-5.4", harness_display_name: "CoopPlanner", display_name: "GLM-5.4 · CoopPlanner", topology: "coop_pve", elo: 1712.5, rd: 132.0, matches_played: 12, win_rate: 0.583, avg_tokens_per_match: 5400, estimated_cost_usd: 0.009, avg_latency_ms: 8200, game_id: "gametheory_trilogy", arena_game_id: "g076", match_uid: "gametheory_exp1_ipd_live", note: "coop_pve 权重封顶 10%，不计入 Track A PvP RD" }
    ];

    var replays = lb.map(function (r) {
      return {
        match_uid: r.featured_match_uid,
        game_id: r.featured_game_id,
        arena_game_id: r.featured_arena_game_id,
        title: r.featured_game_id + " · " + r.model_id,
        winner: r.model_id,
        models: [r.model_id],
        headline: r.model_id + " 关键对局摘要（离线内置兜底样本）",
        turns: 6
      };
    });

    return {
      source: "fallback",
      sourceLabel: "内置离线兜底快照",
      schema_version: "fallback-2.0",
      generated_at: "2026-12-26",
      rule_semver: "2.0.0",
      summary: { total_models: lb.length, total_matches: 164, dimensions_covered: 6 },
      dimensions: DEFAULT_DIMS,
      games: FALLBACK_GAMES,
      leaderboard: lb,
      cross_harness_leaderboard: ch,
      pareto_frontier: lb.filter(function (x) { return x.pareto_optimal; }).map(function (x) { return x.model_id; }),
      replay_index: replays,
      rule_history: [
        { date: "2026-10-12", rule_semver: "0.8.0", is_rule_change: true, elo_median: 1524, top1_elo: 1710, sample_n: 12, note: "初始 OpenSkill 基线" },
        { date: "2026-11-04", rule_semver: "0.9.0", is_rule_change: false, elo_median: 1588, top1_elo: 1762, sample_n: 36, note: "新增复式斗地主镜像局" },
        { date: "2026-11-26", rule_semver: "1.0.0", is_rule_change: true, elo_median: 1640, top1_elo: 1835, sample_n: 68, note: "单游戏权重封顶 25%" },
        { date: "2026-12-14", rule_semver: "1.1.0", is_rule_change: true, elo_median: 1692, top1_elo: 1884, sample_n: 112, note: "加入 Glicko-2 RD 与 Track A/B 分轨" },
        { date: "2026-12-26", rule_semver: "2.0.0", is_rule_change: true, elo_median: 1740, top1_elo: 1918, sample_n: 164, note: "v2.0 冻结 SSOT 与 0 成本审计栈" }
      ],
      free_stack_status: {
        mode: "offline_standby",
        api_cost_usd: 0,
        live_agy: { status: "standby", label: "live-agy Ultra · 离线待机" },
        magpie: { status: "standby", label: "Magpie 本地网关 · 待连接" },
        edge: { status: "zero_kv", kv_bindings: 0, label: "Zero-KV Edge (D1 Only)" }
      }
    };
  }

  function loadAndNormalizeData() {
    var raw = null;
    var source = "fallback";
    var sourceLabel = "内置离线兜底快照";

    if (root.MA_SSOT && typeof root.MA_SSOT === "object") {
      raw = root.MA_SSOT;
      source = "ssot";
      var originHint = String(raw.data_origin || raw.origin || "").toLowerCase();
      sourceLabel = originHint.indexOf("sample") !== -1 ? "SSOT Sample Preview" : "SSOT Live Bundle";
    } else if (root.MA_LEADERBOARD_DATA && typeof root.MA_LEADERBOARD_DATA === "object") {
      raw = root.MA_LEADERBOARD_DATA;
      source = "legacy";
      sourceLabel = "MA_LEADERBOARD_DATA 快照";
    } else if (root.MOTION_ARENA_LEADERBOARD_DATA && typeof root.MOTION_ARENA_LEADERBOARD_DATA === "object") {
      raw = root.MOTION_ARENA_LEADERBOARD_DATA;
      source = "legacy";
      sourceLabel = "benchmark/leaderboard_data.js 快照";
    }

    if (!raw) return buildFallbackDataset();

    var rawDims = Array.isArray(raw.dimensions) && raw.dimensions.length ? raw.dimensions : DEFAULT_DIMS;
    var dims = rawDims.slice(0, 6).map(function (d, i) {
      var def = DEFAULT_DIMS[i] || { id: "dim_" + i, short_zh: "维度" + (i + 1), name_zh: "维度" + (i + 1) };
      return {
        id: String((d && d.id) || def.id),
        short_zh: sanitizeText((d && (d.short_label_zh || d.short_zh || d.shortZh || d.name_zh)) || def.short_zh),
        name_zh: sanitizeText((d && (d.name_zh || d.nameZh || d.short_zh)) || def.name_zh)
      };
    });
    while (dims.length < 6) dims.push(DEFAULT_DIMS[dims.length]);

    var rawExtGames = Array.isArray(raw.extension_games) ? raw.extension_games : [];
    var games = Array.isArray(raw.games) && raw.games.length
      ? raw.games.map(function (g) {
          return {
            id: String(g.id || ""),
            name_zh: sanitizeText(g.name_zh || g.name_en || g.id || "未知项目"),
            dimension: String(g.dimension || ""),
            arena_game_id: String(g.arena_game_id || g.id || ""),
            arena_mode_id: String(g.arena_mode_id || g.arena_game_id || g.id || ""),
            topology: String(g.topology || (g.id === "magic_tower" || g.id === "h5_2048" || g.id === "h5_arcade_blind" ? "solo_env" : "ffa_k"))
          };
        })
      : FALLBACK_GAMES;
    var gameNameById = {};
    var gameArenaById = {};
    games.concat(rawExtGames).forEach(function (g) {
      if (!g || !g.id) return;
      var gid = String(g.id);
      if (!gameNameById[gid]) gameNameById[gid] = sanitizeText(g.name_zh || g.name_en || gid);
      if (!gameArenaById[gid]) gameArenaById[gid] = String(g.arena_game_id || g.arena_mode_id || gid);
    });

    function extractReplayTopScore(item) {
      if (!item || typeof item !== "object") return null;
      if (isFiniteNum(item.score)) return item.score;
      var ps = Array.isArray(item.participants) ? item.participants : [];
      if (!ps.length) return null;
      var winnerStr = sanitizeText(item.winner || "");
      var bestWinner = null;
      var bestAny = null;
      for (var pi = 0; pi < ps.length; pi++) {
        var p = ps[pi];
        if (!p || typeof p !== "object") continue;
        var sc = num(p.score !== undefined ? p.score : p.normalized_score, null);
        if (sc === null) continue;
        if (bestAny === null || sc > bestAny) bestAny = sc;
        var pId = sanitizeText(p.model_id || p.display_name || "");
        if (winnerStr && pId && winnerStr.indexOf(pId) !== -1) {
          if (bestWinner === null || sc > bestWinner) bestWinner = sc;
        }
      }
      return bestWinner !== null ? bestWinner : bestAny;
    }

    var replayIndexRaw = raw.replay_index || raw.matches || [];
    var replayIndex = [];
    if (Array.isArray(replayIndexRaw)) {
      replayIndexRaw.forEach(function (item) {
        if (!item || typeof item !== "object") return;
        var uid = safeUid(item.match_uid || item.match_id || item.id);
        var gid = String(item.game_id || "");
        var gName = gameNameById[gid] || sanitizeText(item.game_name_zh || gid || uid);
        replayIndex.push({
          match_uid: uid,
          game_id: gid,
          game_name_zh: gName,
          arena_game_id: String(item.arena_game_id || item.arena_mode_id || gameArenaById[gid] || gid || ""),
          title: sanitizeText(item.title || item.game_name_zh || gName || item.match_uid || item.match_id || uid),
          winner: sanitizeText(item.winner || ""),
          headline: sanitizeText(item.headline_zh || item.headline || ""),
          score: extractReplayTopScore(item),
          latency_ms: num(item.latency_ms !== undefined ? item.latency_ms : item.avg_latency_ms, null),
          models: Array.isArray(item.participants)
            ? item.participants.map(function (p) { return sanitizeText(p.model_id || p.display_name || ""); }).filter(Boolean)
            : (Array.isArray(item.models) ? item.models.map(sanitizeText) : []),
          participants: Array.isArray(item.participants) ? item.participants : [],
          turns: num(item.total_turns || item.turns, null),
          timestamp: String(item.timestamp || "")
        });
      });
    } else if (replayIndexRaw && typeof replayIndexRaw === "object") {
      Object.keys(replayIndexRaw).forEach(function (k) {
        var item = replayIndexRaw[k];
        if (!item || typeof item !== "object") return;
        var gid = String(item.game_id || "");
        var gName = gameNameById[gid] || sanitizeText(item.game_name_zh || gid || k);
        replayIndex.push({
          match_uid: safeUid(item.match_uid || k),
          game_id: gid,
          game_name_zh: gName,
          arena_game_id: String(item.arena_game_id || item.arena_mode_id || gameArenaById[gid] || gid || ""),
          title: sanitizeText(item.title || gName || k),
          winner: sanitizeText(item.winner || ""),
          headline: sanitizeText(item.headline_zh || item.headline || ""),
          score: extractReplayTopScore(item),
          latency_ms: num(item.latency_ms !== undefined ? item.latency_ms : item.avg_latency_ms, null),
          models: Array.isArray(item.models) ? item.models.map(sanitizeText) : [],
          participants: Array.isArray(item.participants) ? item.participants : [],
          turns: num(item.total_turns || item.turns, null),
          timestamp: String(item.timestamp || "")
        });
      });
    }

    var rawLb = Array.isArray(raw.leaderboard) ? raw.leaderboard : [];
    var leaderboard = rawLb.map(function (m, idx) {
      var modelId = sanitizeText(m.model_id || m.display_name || ("Model-" + (idx + 1)));
      var elo = num(m.elo, 1500);
      var sigma = num(m.sigma, 6.0);
      var rd = num(m.rd !== undefined ? m.rd : m.rd_estimate, Math.round(sigma * 42 * 10) / 10);
      var ciLow = num(m.ci_low !== undefined ? m.ci_low : (m.ci95 && m.ci95[0]), Math.round((elo - rd * 1.96) * 10) / 10);
      var ciHigh = num(m.ci_high !== undefined ? m.ci_high : (m.ci95 && m.ci95[1]), Math.round((elo + rd * 1.96) * 10) / 10);
      var matchesPlayed = Math.max(0, Math.round(num(m.matches_played, 0)));
      var honesty = computeHonesty(matchesPlayed, rd, m.honesty_status || m.status);

      var dimScores = {};
      if (m.dimension_scores && typeof m.dimension_scores === "object") {
        dims.forEach(function (d) {
          var ds = m.dimension_scores[d.id];
          if (ds && typeof ds === "object") {
            dimScores[d.id] = { score: num(ds.score, 0), has_data: Boolean(ds.has_data || num(ds.score, 0) > 0), match_count: num(ds.match_count, 0) };
          } else {
            var sv = num(ds, 0);
            dimScores[d.id] = { score: sv, has_data: sv > 0, match_count: sv > 0 ? 1 : 0 };
          }
        });
      }

      // Resolve a featured match UID
      var featuredUid = m.featured_match_uid || "";
      var featuredGame = m.featured_game_id || "";
      var featuredArena = m.featured_arena_game_id || "";
      if (!featuredUid && m.game_scores && typeof m.game_scores === "object") {
        var gKeys = Object.keys(m.game_scores);
        for (var gi = 0; gi < gKeys.length; gi++) {
          var gs = m.game_scores[gKeys[gi]];
          if (gs && Array.isArray(gs.match_ids) && gs.match_ids.length) {
            featuredUid = safeUid(gs.match_ids[0]);
            featuredGame = gKeys[gi];
            break;
          }
        }
      }
      if (!featuredUid && replayIndex.length) {
        for (var ri = 0; ri < replayIndex.length; ri++) {
          if (replayIndex[ri].models.indexOf(modelId) !== -1 || replayIndex[ri].winner === modelId) {
            featuredUid = replayIndex[ri].match_uid;
            featuredGame = replayIndex[ri].game_id;
            featuredArena = replayIndex[ri].arena_game_id;
            break;
          }
        }
      }
      if (!featuredUid) featuredUid = safeUid(modelId.toLowerCase() + "_latest");
      if (!featuredArena && featuredGame) {
        for (var gj = 0; gj < games.length; gj++) {
          if (games[gj].id === featuredGame) { featuredArena = games[gj].arena_game_id || games[gj].arena_mode_id; break; }
        }
      }

      return {
        rank: num(m.rank, idx + 1),
        model_id: modelId,
        display_name: sanitizeText(m.display_name || modelId),
        provider: sanitizeText(m.provider || "—"),
        elo: elo,
        mu: num(m.mu, 25),
        sigma: sigma,
        rd: rd,
        ci_low: ciLow,
        ci_high: ciHigh,
        conservative_rating: num(m.conservative_rating, Math.round((num(m.mu, 25) - 3 * sigma) * 100) / 100),
        normalized_score: num(m.normalized_score, 0),
        matches_played: matchesPlayed,
        wins: num(m.wins, 0),
        win_rate: num(m.win_rate, matchesPlayed ? num(m.wins, 0) / matchesPlayed : 0),
        violation_rate: num(m.violation_rate, 0),
        avg_tokens_per_match: num(m.avg_tokens_per_match, 0),
        avg_latency_ms: num(m.avg_latency_ms, 0),
        estimated_cost_usd: num(m.estimated_cost_usd !== undefined ? m.estimated_cost_usd : m.estimated_cost_usd_per_match, null),
        dimensions_covered: num(m.dimensions_covered, 0),
        pareto_optimal: Boolean(m.pareto_optimal),
        topology: String(m.topology || "ffa_k"),
        honesty: honesty,
        dimension_scores: dimScores,
        featured_match_uid: featuredUid,
        featured_game_id: featuredGame || "doudizhu",
        featured_arena_game_id: featuredArena || "g093"
      };
    });

    var rawCh = Array.isArray(raw.cross_harness_leaderboard) ? raw.cross_harness_leaderboard : [];
    var chList = rawCh.map(function (c, idx) {
      var elo = num(c.elo, 1500);
      var sigma = num(c.sigma, 6.0);
      var rd = num(c.rd !== undefined ? c.rd : c.rd_estimate, Math.round(sigma * 42 * 10) / 10);
      var topology = String(c.topology || "cross-harness");
      return {
        rank: num(c.rank, idx + 1),
        entry_id: sanitizeText(c.entry_id || ("ch_" + idx)),
        model_id: sanitizeText(c.model_id || c.base_model || "Model"),
        harness_display_name: sanitizeText(c.harness_display_name || c.harness || "Agent"),
        display_name: sanitizeText(c.display_name || (c.model_id + " · " + (c.harness || "Harness"))),
        topology: topology,
        elo: elo,
        rd: rd,
        matches_played: Math.max(0, Math.round(num(c.matches_played, 0))),
        win_rate: num(c.win_rate, 0),
        avg_tokens_per_match: num(c.avg_tokens_per_match, 0),
        avg_latency_ms: num(c.avg_latency_ms, 0),
        estimated_cost_usd: num(c.estimated_cost_usd !== undefined ? c.estimated_cost_usd : c.estimated_cost_usd_per_match, null),
        game_id: String(c.game_id || "tank_code_policy"),
        arena_game_id: String(c.arena_game_id || c.arena_mode_id || "g146"),
        match_uid: safeUid(c.match_uid || c.match_id || c.entry_id || ("ch_" + idx)),
        note: topology === "solo_env" || topology === "coop_pve" ? (topology + " 仅 Track B 展示，不计入 Track A PvP RD") : ""
      };
    });

    // Inject solo_env / coop_pve sample visibility if raw cross_harness lacks explicit non-PvP rows
    var hasNonPvp = chList.some(function (x) { return x.topology === "solo_env" || x.topology === "coop_pve"; });
    if (!hasNonPvp) {
      games.forEach(function (g) {
        if ((g.topology === "solo_env" || g.topology === "coop_pve") && leaderboard.length) {
          var topModel = leaderboard[0];
          chList.push({
            rank: chList.length + 1,
            entry_id: topModel.model_id + "::" + g.id,
            model_id: topModel.model_id,
            harness_display_name: g.topology === "solo_env" ? "SoloEnv" : "CoopPvE",
            display_name: topModel.model_id + " · " + g.name_zh,
            topology: g.topology,
            elo: topModel.elo,
            rd: topModel.rd,
            matches_played: Math.min(8, Math.max(1, Math.round(topModel.matches_played / 5))),
            win_rate: topModel.win_rate,
            avg_tokens_per_match: topModel.avg_tokens_per_match,
            avg_latency_ms: topModel.avg_latency_ms,
            estimated_cost_usd: topModel.estimated_cost_usd,
            game_id: g.id,
            arena_game_id: g.arena_game_id,
            match_uid: safeUid(topModel.featured_match_uid),
            note: g.topology === "coop_pve" ? "coop_pve 权重封顶 10%，不计入 Track A PvP RD" : "solo_env 不计入 Track A PvP RD"
          });
        }
      });
    }

    var ruleSemver = sanitizeText(raw.rule_semver || "1.0.0").replace(/^v/, "");
    var rawHistory = Array.isArray(raw.rule_semver_history) ? raw.rule_semver_history : (Array.isArray(raw.rule_history) ? raw.rule_history : null);
    var medElo = 1550;
    var topElo = 1850;
    if (leaderboard.length) {
      var sortedElo = leaderboard.map(function (x) { return x.elo; }).sort(function (a, b) { return a - b; });
      medElo = sortedElo[Math.floor(sortedElo.length / 2)];
      topElo = sortedElo[sortedElo.length - 1];
    }
    var ruleHistory = rawHistory && rawHistory.length ? rawHistory : [
      { date: "2026-10-12", rule_semver: "0.8.0", is_rule_change: true, elo_median: Math.round(medElo - 110), top1_elo: Math.round(topElo - 180), sample_n: 12, note: "初始 OpenSkill 基线" },
      { date: "2026-11-18", rule_semver: "0.9.0", is_rule_change: false, elo_median: Math.round(medElo - 65), top1_elo: Math.round(topElo - 110), sample_n: 34, note: "扩充对抗镜像局" },
      { date: "2026-12-08", rule_semver: "1.0.0", is_rule_change: true, elo_median: Math.round(medElo - 28), top1_elo: Math.round(topElo - 52), sample_n: Math.max(48, Math.round(num(raw.summary && raw.summary.total_matches, 64) * 0.72)), note: "单游戏权重封顶 25%" },
      { date: String(raw.generated_at || "2026-12-26").slice(0, 10), rule_semver: ruleSemver, is_rule_change: true, elo_median: Math.round(medElo), top1_elo: Math.round(topElo), sample_n: num(raw.summary && raw.summary.total_matches, leaderboard.length * 4), note: "当前生效 rule_semver 快照" }
    ];

    var fss = raw.free_stack_status && typeof raw.free_stack_status === "object"
      ? raw.free_stack_status
      : {
          mode: "local_snapshot",
          api_cost_usd: 0,
          live_agy: { status: "standby", label: "live-agy Ultra · 离线待机" },
          magpie: { status: "standby", label: "Magpie 本地网关 · 离线" },
          edge: { status: "zero_kv", kv_bindings: 0, label: "Zero-KV Edge (D1 Only)" }
        };

    return {
      source: source,
      sourceLabel: sourceLabel,
      schema_version: sanitizeText(raw.schema_version || "1.0"),
      generated_at: sanitizeText(String(raw.generated_at || "2026-12-26").slice(0, 19).replace("T", " ")),
      rule_semver: ruleSemver,
      summary: raw.summary || { total_models: leaderboard.length, total_matches: replayIndex.length, dimensions_covered: 6 },
      dimensions: dims,
      games: games,
      leaderboard: leaderboard,
      cross_harness_leaderboard: chList,
      pareto_frontier: Array.isArray(raw.pareto_frontier) ? raw.pareto_frontier.map(sanitizeText) : [],
      replay_index: replayIndex,
      rule_history: ruleHistory,
      free_stack_status: fss
    };
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".malu-root {",
      "  --malu-bg: #FFFFFF; --malu-surface: #F9F9F9; --malu-hover: #F3F3F3; --malu-selected: #EEEFEF;",
      "  --malu-border: #E5E7EB; --malu-heading: #202123; --malu-ink: #4E5052; --malu-muted: #646669;",
      "  --malu-cta-bg: #191C1D; --malu-cta-ink: #FFFFFF;",
      "  --malu-accent: #2563EB; --malu-accent-soft: #EFF6FF;",
      "  --malu-sky: #0284C7; --malu-violet: #7C3AED; --malu-violet-soft: #F5F3FF;",
      "  --malu-amber: #B45309; --malu-amber-soft: #FFFBEB;",
      "  --malu-danger: #A33131; --malu-danger-soft: #FEF2F2;",
      "  --malu-focus: #2563EB;",
      "  font-family: -apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Hiragino Sans GB\", sans-serif;",
      "  color: var(--malu-ink); background: var(--malu-bg); line-height: 1.45;",
      "  width: 100%; max-width: 100%; box-sizing: border-box; overflow-x: clip;",
      "}",
      ".malu-root[data-theme=\"dark\"] {",
      "  --malu-bg: #0B0D10; --malu-surface: #14171C; --malu-hover: #1B2028; --malu-selected: #1E232B;",
      "  --malu-border: #2A313D; --malu-heading: #F3F4F6; --malu-ink: #D1D5DB; --malu-muted: #9CA3AF;",
      "  --malu-cta-bg: #F3F4F6; --malu-cta-ink: #0B0D10;",
      "  --malu-accent: #60A5FA; --malu-accent-soft: rgba(59, 130, 246, 0.16);",
      "  --malu-sky: #38BDF8; --malu-violet: #A78BFA; --malu-violet-soft: rgba(139, 92, 246, 0.16);",
      "  --malu-amber: #FBBF24; --malu-amber-soft: rgba(245, 158, 11, 0.16);",
      "  --malu-danger: #F87171; --malu-danger-soft: rgba(239, 68, 68, 0.16);",
      "  --malu-focus: #60A5FA;",
      "}",
      ".malu-root *, .malu-root *::before, .malu-root *::after { box-sizing: border-box; }",
      ".malu-num { font-variant-numeric: tabular-nums; }",
      ".malu-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }",
      ".malu-btn {",
      "  appearance: none; -webkit-appearance: none; border: 0; box-shadow: none;",
      "  background: transparent; color: var(--malu-ink); font: inherit; font-size: 13px; font-weight: 500;",
      "  padding: 7px 12px; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;",
      "  line-height: 1.25; white-space: nowrap; transition: background-color 150ms ease, color 150ms ease;",
      "}",
      ".malu-btn:hover { background: var(--malu-hover); color: var(--malu-heading); box-shadow: none; }",
      ".malu-btn[aria-pressed=\"true\"], .malu-btn[aria-selected=\"true\"], .malu-btn.is-active {",
      "  background: var(--malu-selected); color: var(--malu-heading); font-weight: 600;",
      "}",
      ".malu-btn-tab { border-radius: 0; padding: 9px 12px; position: relative; }",
      ".malu-btn-tab.is-active, .malu-btn-tab[aria-selected=\"true\"] { background: transparent; color: var(--malu-heading); }",
      ".malu-btn-tab.is-active::after, .malu-btn-tab[aria-selected=\"true\"]::after {",
      "  content: \"\"; position: absolute; left: 8px; right: 8px; bottom: 0; height: 2px; background: var(--malu-heading);",
      "}",
      ".malu-btn-cta {",
      "  background: var(--malu-cta-bg); color: var(--malu-cta-ink); font-weight: 600; padding: 8px 14px;",
      "}",
      ".malu-btn-cta:hover { background: var(--malu-cta-bg); color: var(--malu-cta-ink); filter: brightness(0.92); }",
      ".malu-root :focus-visible { outline: 2px solid var(--malu-focus); outline-offset: 2px; }",

      /* Free-stack transparency strip */
      ".malu-free-strip {",
      "  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px;",
      "  padding: 8px 14px; background: var(--malu-surface); border-bottom: 1px solid var(--malu-border); font-size: 12px;",
      "}",
      ".malu-free-items { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; min-width: 0; }",
      ".malu-chip { display: inline-flex; align-items: center; gap: 5px; color: var(--malu-ink); white-space: nowrap; }",
      ".malu-dot { width: 7px; height: 7px; border-radius: 999px; display: inline-block; flex: 0 0 auto; }",
      ".malu-dot-blue { background: var(--malu-accent); }",
      ".malu-dot-violet { background: var(--malu-violet); }",
      ".malu-dot-amber { background: var(--malu-amber); }",
      ".malu-dot-red { background: var(--malu-danger); }",
      ".malu-dot-muted { background: var(--malu-muted); }",
      ".malu-community-banner {",
      "  padding: 8px 14px; background: var(--malu-accent-soft); color: var(--malu-heading);",
      "  border-bottom: 1px solid var(--malu-border); font-size: 12px; display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center;",
      "}",

      /* Header & mode switcher */
      ".malu-shell { padding: 16px 18px 24px; display: flex; flex-direction: column; gap: 14px; }",
      ".malu-header { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px; }",
      ".malu-title-group h2 { margin: 0; font-size: 20px; font-weight: 700; color: var(--malu-heading); letter-spacing: -0.02em; }",
      ".malu-subtitle { margin: 3px 0 0; font-size: 13px; color: var(--malu-muted); }",
      ".malu-mode-switch { display: inline-flex; align-items: center; gap: 2px; background: var(--malu-surface); padding: 3px; border-radius: 8px; }",
      ".malu-kpi-row { display: flex; flex-wrap: wrap; gap: 10px 24px; padding: 8px 0; border-bottom: 1px solid var(--malu-border); font-size: 13px; }",
      ".malu-kpi-item { display: inline-flex; align-items: baseline; gap: 6px; }",
      ".malu-kpi-item strong { color: var(--malu-heading); font-size: 16px; font-weight: 700; }",
      ".malu-kpi-item span { color: var(--malu-muted); font-size: 12px; }",

      /* Toolbar */
      ".malu-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }",
      ".malu-tool-group { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }",
      ".malu-search-wrap { position: relative; display: inline-flex; align-items: center; }",
      ".malu-search {",
      "  appearance: none; border: 1px solid var(--malu-border); background: var(--malu-surface);",
      "  color: var(--malu-heading); font: inherit; font-size: 13px; padding: 6px 10px 6px 28px;",
      "  border-radius: 6px; width: 196px; max-width: 100%;",
      "}",
      ".malu-search-icon { position: absolute; left: 9px; font-size: 12px; color: var(--malu-muted); pointer-events: none; }",

      /* Honesty bar (collapsed by default) */
      ".malu-honesty-bar {",
      "  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;",
      "  padding: 7px 12px; background: var(--malu-surface); border-radius: 6px; font-size: 12px; color: var(--malu-muted);",
      "}",
      ".malu-honesty-detail { padding: 8px 12px; background: var(--malu-amber-soft); color: var(--malu-heading); border-radius: 6px; font-size: 12px; line-height: 1.5; }",
      ".malu-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 600; padding: 2px 6px; border-radius: 4px; white-space: nowrap; }",
      ".malu-badge-blue { background: var(--malu-accent-soft); color: var(--malu-accent); }",
      ".malu-badge-violet { background: var(--malu-violet-soft); color: var(--malu-violet); }",
      ".malu-badge-amber { background: var(--malu-amber-soft); color: var(--malu-amber); }",
      ".malu-badge-red { background: var(--malu-danger-soft); color: var(--malu-danger); }",
      ".malu-badge-slate { background: var(--malu-selected); color: var(--malu-muted); }",

      /* Stage grid */
      ".malu-stage-grid { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 20px; align-items: start; }",
      ".malu-table-scroll { width: 100%; max-width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }",
      ".malu-table { width: 100%; border-collapse: collapse; font-size: 13px; text-align: left; }",
      ".malu-table th { padding: 8px 10px; font-size: 12px; font-weight: 600; color: var(--malu-muted); border-bottom: 1px solid var(--malu-border); white-space: nowrap; }",
      ".malu-table td { padding: 9px 10px; border-bottom: 1px solid var(--malu-border); vertical-align: middle; color: var(--malu-ink); }",
      ".malu-row { cursor: pointer; transition: background-color 140ms ease; }",
      ".malu-row:hover { background: var(--malu-hover); }",
      ".malu-row.is-selected { background: var(--malu-selected); }",
      ".malu-row-btn { border: 0; background: transparent; padding: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }",
      ".malu-model-name { font-weight: 600; color: var(--malu-heading); white-space: nowrap; }",
      ".malu-model-sub { font-size: 11px; color: var(--malu-muted); }",
      ".malu-score-btn { border: 0; background: transparent; color: var(--malu-heading); font: inherit; font-weight: 600; padding: 2px 4px; border-radius: 4px; cursor: pointer; }",
      ".malu-score-btn:hover { background: var(--malu-accent-soft); color: var(--malu-accent); }",

      /* CI inline bar */
      ".malu-ci-wrap { display: flex; flex-direction: column; gap: 3px; min-width: 128px; }",
      ".malu-ci-track { position: relative; height: 6px; background: var(--malu-selected); border-radius: 999px; }",
      ".malu-ci-range { position: absolute; top: 1px; height: 4px; border-radius: 999px; background: var(--malu-accent); opacity: 0.55; }",
      ".malu-ci-dot { position: absolute; top: -1px; width: 8px; height: 8px; border-radius: 999px; background: var(--malu-heading); transform: translateX(-50%); }",
      ".malu-ci-text { font-size: 11px; color: var(--malu-muted); white-space: nowrap; }",

      /* ARENA POWER side preview */
      ".malu-power-panel { background: var(--malu-surface); border-radius: 8px; padding: 14px; display: flex; flex-direction: column; gap: 12px; position: sticky; top: 12px; min-width: 0; max-width: 100%; overflow-x: clip; }",
      ".malu-power-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }",
      ".malu-power-head h3 { margin: 0; font-size: 14px; font-weight: 700; color: var(--malu-heading); }",
      ".malu-canvas-box { width: 100%; height: 220px; position: relative; }",
      ".malu-canvas-box-wide { width: 100%; height: 240px; position: relative; }",
      ".malu-canvas-box canvas, .malu-canvas-box-wide canvas { width: 100%; height: 100%; display: block; }",
      ".malu-bars { display: flex; flex-direction: column; gap: 7px; }",
      ".malu-bar-row { display: grid; grid-template-columns: 58px minmax(0, 1fr) 38px; gap: 8px; align-items: center; font-size: 12px; }",
      ".malu-bar-track { height: 6px; border-radius: 999px; background: var(--malu-selected); overflow: hidden; }",
      ".malu-bar-fill { height: 100%; border-radius: 999px; background: var(--malu-accent); }",

      /* Radar subtabs */
      ".malu-subtabs { display: flex; flex-wrap: wrap; gap: 2px; border-bottom: 1px solid var(--malu-border); }",
      ".malu-section-block { display: flex; flex-direction: column; gap: 10px; }",
      ".malu-section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }",
      ".malu-section-head h3 { margin: 0; font-size: 15px; font-weight: 700; color: var(--malu-heading); }",
      ".malu-note { font-size: 12px; color: var(--malu-muted); line-height: 1.5; }",
      ".malu-delegate-host { width: 100%; min-height: 220px; }",
      ".malu-tooltip {",
      "  position: absolute; pointer-events: none; z-index: 5; background: var(--malu-bg);",
      "  color: var(--malu-heading); border: 1px solid var(--malu-border); border-radius: 6px;",
      "  padding: 6px 9px; font-size: 12px; max-width: 240px; line-height: 1.4;",
      "}",

      /* Non-modal right slide-in Replay Playback Theatre & CoT OS Drawer */
      ".malu-drawer {",
      "  position: fixed; top: 0; right: 0; bottom: 0; width: min(520px, 100vw); max-width: 100vw; z-index: 1200;",
      "  background: var(--malu-bg); color: var(--malu-ink); border-left: 1px solid var(--malu-border);",
      "  display: flex; flex-direction: column; overflow-x: clip; box-shadow: -8px 0 28px rgba(15, 23, 42, 0.14);",
      "}",
      ".malu-drawer[hidden] { display: none; }",
      ".malu-drawer-head { padding: 12px 16px; border-bottom: 1px solid var(--malu-border); display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; background: var(--malu-surface); }",
      ".malu-drawer-head > div { min-width: 0; flex: 1 1 auto; }",
      ".malu-drawer-head h3 { margin: 0; font-size: 15px; font-weight: 700; color: var(--malu-heading); word-break: break-word; }",
      ".malu-drawer-meta { margin-top: 4px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 11px; color: var(--malu-muted); }",
      ".malu-drawer-tools { padding: 8px 16px; border-bottom: 1px solid var(--malu-border); display: flex; flex-wrap: wrap; gap: 4px; align-items: center; background: var(--malu-bg); }",
      ".malu-drawer-tools .malu-btn { padding: 5px 9px; font-size: 12px; }",

      /* Playback Theatre deck */
      ".malu-theatre-deck { padding: 10px 16px 8px; border-bottom: 1px solid var(--malu-border); background: var(--malu-surface); display: flex; flex-direction: column; gap: 8px; }",
      ".malu-theatre-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; min-width: 0; }",
      ".malu-theatre-btn { padding: 6px 10px; font-size: 12px; }",
      ".malu-theatre-btn[disabled] { opacity: 0.42; cursor: not-allowed; }",
      ".malu-theatre-btn[disabled]:hover { background: transparent; color: var(--malu-ink); }",
      ".malu-theatre-play { background: var(--malu-accent-soft); color: var(--malu-accent); font-weight: 600; }",
      ".malu-theatre-play:hover { background: var(--malu-accent-soft); color: var(--malu-accent); filter: brightness(0.95); }",
      ".malu-theatre-play.is-playing { background: var(--malu-violet-soft); color: var(--malu-violet); }",
      ".malu-theatre-readout { margin-left: auto; font-size: 12px; font-weight: 600; color: var(--malu-heading); white-space: nowrap; }",
      ".malu-theatre-status-note { font-size: 11px; color: var(--malu-amber); }",
      ".malu-theatre-scrub-row { display: flex; align-items: center; gap: 8px; min-width: 0; }",
      ".malu-theatre-bound { font-size: 11px; color: var(--malu-muted); white-space: nowrap; flex: 0 0 auto; }",
      ".malu-theatre-scrubber { flex: 1 1 auto; min-width: 0; width: 100%; height: 22px; margin: 0; accent-color: var(--malu-violet); cursor: pointer; background: transparent; }",
      ".malu-theatre-spark-wrap { width: 100%; min-width: 0; padding: 2px 0 0; }",
      ".malu-theatre-spark { width: 100%; height: auto; max-height: 66px; display: block; overflow: visible; }",
      ".malu-spark-slot { cursor: pointer; outline: none; }",
      ".malu-spark-bar { fill: var(--malu-border); transition: fill 120ms ease, opacity 120ms ease; opacity: 0.85; }",
      ".malu-root[data-theme=\"dark\"] .malu-spark-bar { fill: #333C4B; }",
      ".malu-spark-slot:hover .malu-spark-bar { fill: var(--malu-accent); opacity: 0.8; }",
      ".malu-spark-slot.is-active .malu-spark-bar { fill: var(--malu-violet); opacity: 1; }",
      ".malu-spark-slot.is-violation .malu-spark-bar { fill: var(--malu-danger); opacity: 0.82; }",
      ".malu-spark-slot:focus-visible .malu-spark-bar { stroke: var(--malu-focus); stroke-width: 2; }",
      ".malu-spark-line { stroke: var(--malu-accent); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; opacity: 0.72; pointer-events: none; }",
      ".malu-spark-cursor { stroke: var(--malu-violet); stroke-width: 1.5; stroke-dasharray: 2 2; pointer-events: none; }",
      ".malu-spark-dot { fill: var(--malu-violet); stroke: var(--malu-bg); stroke-width: 1.5; pointer-events: none; }",
      ".malu-spark-viol-dot { fill: var(--malu-danger); pointer-events: none; }",
      ".malu-theatre-spark-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 10px; font-size: 11px; color: var(--malu-muted); }",

      /* Drawer body, Active Stage Card & Dual-Bubble Steps */
      ".malu-drawer-body { padding: 12px 16px; overflow-y: auto; overflow-x: clip; flex: 1 1 auto; display: flex; flex-direction: column; gap: 10px; min-width: 0; }",
      ".malu-stage-card { padding: 11px 12px; background: var(--malu-surface); border-radius: 6px; border-left: 3px solid var(--malu-violet); display: flex; flex-direction: column; gap: 7px; font-size: 12px; }",
      ".malu-stage-card.is-violation { border-left-color: var(--malu-danger); background: var(--malu-danger-soft); }",
      ".malu-stage-label { font-size: 11px; font-weight: 600; color: var(--malu-violet); letter-spacing: 0.02em; }",
      ".malu-state-chip { padding: 4px 8px; background: var(--malu-bg); border-radius: 4px; font-size: 11px; color: var(--malu-muted); word-break: break-word; line-height: 1.4; }",
      ".malu-bubbles { display: flex; flex-direction: column; gap: 6px; min-width: 0; }",
      ".malu-bubble { padding: 7px 9px; border-radius: 4px; font-size: 12px; line-height: 1.48; word-break: break-word; white-space: pre-wrap; }",
      ".malu-bubble-head { display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; margin-bottom: 3px; }",
      ".malu-bubble-os { background: var(--malu-violet-soft); border-left: 3px solid var(--malu-violet); color: var(--malu-heading); }",
      ".malu-bubble-os .malu-bubble-head { color: var(--malu-violet); }",
      ".malu-bubble-speech { background: var(--malu-accent-soft); border-left: 3px solid var(--malu-accent); color: var(--malu-heading); }",
      ".malu-bubble-speech .malu-bubble-head { color: var(--malu-accent); }",
      ".malu-bubble-body { font-size: 12px; color: var(--malu-heading); word-break: break-word; white-space: pre-wrap; }",
      ".malu-timeline-label { font-size: 11px; font-weight: 600; color: var(--malu-muted); margin-top: 2px; }",
      ".malu-step { padding: 9px 11px; background: var(--malu-surface); border-radius: 6px; border-left: 3px solid var(--malu-accent); display: flex; flex-direction: column; gap: 5px; font-size: 12px; cursor: pointer; transition: background-color 140ms ease; }",
      ".malu-step:hover { background: var(--malu-hover); }",
      ".malu-step.is-cot { border-left-color: var(--malu-violet); }",
      ".malu-step.is-active-turn { background: var(--malu-selected); box-shadow: inset 0 0 0 1px var(--malu-violet); }",
      ".malu-step.is-violation { border-left-color: var(--malu-danger); background: var(--malu-danger-soft); }",
      ".malu-step.is-violation.is-active-turn { box-shadow: inset 0 0 0 1px var(--malu-danger); }",
      ".malu-step-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 6px; }",
      ".malu-step-action { font-size: 11.5px; color: var(--malu-ink); word-break: break-word; }",
      ".malu-step-cot { padding: 6px 8px; background: var(--malu-violet-soft); border-left: 2px solid var(--malu-violet); border-radius: 4px; color: var(--malu-heading); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; white-space: pre-wrap; word-break: break-word; }",
      ".malu-drawer-foot { padding: 10px 16px; border-top: 1px solid var(--malu-border); background: var(--malu-surface); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }",

      /* Phase 2: Motion integration, Polar telemetry, Sparkline, Speed LED, Hex Spotlight */
      ".malu-main-wrap { position: relative; min-width: 0; max-width: 100%; overflow-x: clip; }",
      ".malu-strip-actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }",
      ".malu-fx-btn { font-size: 12px; padding: 6px 10px; border: 0; box-shadow: none; background: transparent; }",
      ".malu-fx-btn:hover { background: var(--malu-hover); }",
      ".malu-fx-btn[aria-pressed=\"true\"] { background: var(--malu-selected); color: var(--malu-heading); }",
      ".malu-polar-section { background: var(--malu-surface); border-radius: 8px; padding: 10px 14px; display: flex; flex-direction: column; gap: 10px; min-width: 0; max-width: 100%; overflow-x: clip; }",
      ".malu-polar-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; min-width: 0; }",
      ".malu-polar-title { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; font-size: 13px; font-weight: 600; color: var(--malu-heading); min-width: 0; }",
      ".malu-polar-mount { min-width: 0; max-width: 100%; }",
      ".malu-polar-mount[hidden] { display: none; }",
      ".malu-polar-fb { display: grid; grid-template-columns: minmax(0, 220px) minmax(0, 1fr); gap: 14px; align-items: center; min-width: 0; }",
      ".malu-polar-fb-svg { width: 100%; max-width: 220px; height: auto; display: block; margin: 0 auto; }",
      ".malu-polar-fb-wedge { cursor: pointer; transition: fill-opacity 150ms ease; }",
      ".malu-polar-fb-wedge:hover { fill-opacity: 0.86; }",
      ".malu-polar-fb-wedge.is-selected { stroke: var(--malu-heading); stroke-width: 1.6; fill-opacity: 0.96; }",
      ".malu-polar-fb-detail { display: flex; flex-direction: column; gap: 7px; min-width: 0; font-size: 12.5px; }",
      ".malu-polar-fb-range { width: 100%; accent-color: var(--malu-accent); min-height: 28px; cursor: pointer; margin: 2px 0; }",
      ".malu-row-spark-cell { min-width: 96px; white-space: nowrap; }",
      ".malu-row-spark-wrap { display: inline-flex; align-items: center; gap: 4px; }",
      ".malu-row-spark-svg { display: block; width: 84px; height: 22px; overflow: visible; }",
      ".malu-row-spark-empty { font-size: 11px; color: var(--malu-muted); }",
      ".malu-lat-line { display: flex; align-items: center; gap: 5px; margin-top: 2px; }",
      ".malu-led-fb { display: inline-flex; align-items: center; gap: 2px; vertical-align: middle; }",
      ".malu-led-fb-dot { width: 5px; height: 7px; border-radius: 1.5px; background: var(--malu-selected); }",
      ".malu-led-fb-dot.is-blue { background: var(--malu-accent); }",
      ".malu-led-fb-dot.is-sky { background: var(--malu-sky); }",
      ".malu-led-fb-dot.is-amber { background: var(--malu-amber); }",
      ".malu-led-fb-dot.is-red { background: var(--malu-danger); }",
      ".malu-radar-stage { position: relative; width: 100%; min-height: 220px; }",
      ".malu-hex-host { position: relative; z-index: 2; width: 100%; min-width: 0; overflow: hidden; }",
      ".malu-hex-host[hidden] { display: none; }",
      ".malu-root .malu-hex-host .ma-hex-scope { width: 100%; max-width: 100%; min-width: 0; overflow: hidden; padding: 0; border: 0; background: transparent; box-shadow: none; }",
      ".malu-root .malu-hex-host .ma-hex-stage { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0; justify-items: center; }",
      ".malu-root .malu-hex-host .ma-hex-svg { width: 100%; max-width: 280px; height: auto; display: block; }",
      ".malu-root .malu-hex-host .ma-hex-bars { display: none; }",
      ".malu-radar-stage.has-hex-scope .malu-canvas-box { position: absolute; inset: 0; height: 100%; min-height: 220px; opacity: 0; pointer-events: none; z-index: 1; }",
      ".malu-radar-stage.has-hex-scope canvas[data-canvas=\"mini-radar\"] { opacity: 0; }",
      ".malu-bar-row { cursor: pointer; padding: 2px 4px; border-radius: 4px; transition: background-color 140ms ease, color 140ms ease, opacity 140ms ease; }",
      ".malu-bar-row:hover, .malu-bar-row:focus-visible, .malu-bar-row.is-spotlight { background: var(--malu-selected); color: var(--malu-heading); font-weight: 600; }",
      ".malu-bar-row.is-spotlight .malu-bar-fill { background: var(--malu-violet); }",
      ".malu-power-panel:has(.malu-bar-row:hover, .malu-bar-row:focus-visible) .malu-bar-row:not(:hover):not(:focus-visible) { opacity: 0.56; }",
      ".malu-power-panel:has(.malu-bar-row[data-dim-idx=\"0\"]:hover, .malu-bar-row[data-dim-idx=\"0\"]:focus-visible) [data-dim-idx=\"0\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim-idx=\"1\"]:hover, .malu-bar-row[data-dim-idx=\"1\"]:focus-visible) [data-dim-idx=\"1\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim-idx=\"2\"]:hover, .malu-bar-row[data-dim-idx=\"2\"]:focus-visible) [data-dim-idx=\"2\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim-idx=\"3\"]:hover, .malu-bar-row[data-dim-idx=\"3\"]:focus-visible) [data-dim-idx=\"3\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim-idx=\"4\"]:hover, .malu-bar-row[data-dim-idx=\"4\"]:focus-visible) [data-dim-idx=\"4\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim-idx=\"5\"]:hover, .malu-bar-row[data-dim-idx=\"5\"]:focus-visible) [data-dim-idx=\"5\"] { opacity: 1 !important; }",
      ".malu-power-panel:has(.malu-bar-row[data-dim=\"arithmetic_planning\"]:hover, .malu-bar-row[data-dim=\"arithmetic_planning\"]:focus-visible) [data-axis-dim=\"arithmetic_planning\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim=\"realtime_spatial_rts\"]:hover, .malu-bar-row[data-dim=\"realtime_spatial_rts\"]:focus-visible) [data-axis-dim=\"realtime_spatial_rts\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim=\"imperfect_info_prob\"]:hover, .malu-bar-row[data-dim=\"imperfect_info_prob\"]:focus-visible) [data-axis-dim=\"imperfect_info_prob\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim=\"social_tom\"]:hover, .malu-bar-row[data-dim=\"social_tom\"]:focus-visible) [data-axis-dim=\"social_tom\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim=\"game_theory_cooperation\"]:hover, .malu-bar-row[data-dim=\"game_theory_cooperation\"]:focus-visible) [data-axis-dim=\"game_theory_cooperation\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim=\"ood_generalization\"]:hover, .malu-bar-row[data-dim=\"ood_generalization\"]:focus-visible) [data-axis-dim=\"ood_generalization\"] { opacity: 1 !important; stroke: var(--malu-accent); stroke-width: 2.2; fill: var(--malu-heading); font-weight: 700; }",
      ".malu-power-panel:has(.malu-bar-row[data-dim-idx=\"0\"]:hover, .malu-bar-row[data-dim-idx=\"0\"]:focus-visible) .ma-hex-spoke[data-dim-idx=\"0\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim-idx=\"1\"]:hover, .malu-bar-row[data-dim-idx=\"1\"]:focus-visible) .ma-hex-spoke[data-dim-idx=\"1\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim-idx=\"2\"]:hover, .malu-bar-row[data-dim-idx=\"2\"]:focus-visible) .ma-hex-spoke[data-dim-idx=\"2\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim-idx=\"3\"]:hover, .malu-bar-row[data-dim-idx=\"3\"]:focus-visible) .ma-hex-spoke[data-dim-idx=\"3\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim-idx=\"4\"]:hover, .malu-bar-row[data-dim-idx=\"4\"]:focus-visible) .ma-hex-spoke[data-dim-idx=\"4\"],",
      ".malu-power-panel:has(.malu-bar-row[data-dim-idx=\"5\"]:hover, .malu-bar-row[data-dim-idx=\"5\"]:focus-visible) .ma-hex-spoke[data-dim-idx=\"5\"] { stroke: var(--malu-accent); stroke-width: 2.2; }",
      ".malu-pareto-wrap { position: relative; width: 100%; height: 280px; }",
      ".malu-pareto-wrap canvas { width: 100%; height: 100%; display: block; cursor: crosshair; }",
      ".malu-tooltip[hidden] { display: none; }",
      ".malu-root[data-fx-off=\"true\"] *, .malu-root[data-fx-off=\"true\"] *::before, .malu-root[data-fx-off=\"true\"] *::after,",
      ".malu-root[data-page-hidden=\"true\"] .ma-hex-sweep, .malu-root[data-page-hidden=\"true\"] .ma-hex-ping,",
      ".malu-root[data-fx-off=\"true\"] .ma-hex-sweep, .malu-root[data-fx-off=\"true\"] .ma-hex-ping { animation-play-state: paused !important; animation: none !important; transition: none !important; }",
      "@media (max-width: 640px) { .malu-polar-fb { grid-template-columns: minmax(0, 1fr); } .malu-polar-fb-range { min-height: 44px; } }",
      "@media (max-width: 768px) { .malu-strip-actions { width: 100%; justify-content: flex-start; } .malu-fx-btn { min-height: 44px; } .malu-bar-row { min-height: 44px; padding: 8px 4px; } }",
      "@media (max-width: 360px) { .malu-polar-section { padding: 10px 10px; } .malu-polar-fb-svg { max-width: 196px; } }",

      /* Responsive */
      "@media (max-width: 1100px) {",
      "  .malu-stage-grid { grid-template-columns: minmax(0, 1fr); }",
      "  .malu-power-panel { position: static; }",
      "}",
      "@media (max-width: 768px) {",
      "  .malu-shell { padding: 12px 12px 20px; }",
      "  .malu-btn { min-height: 44px; padding: 10px 12px; }",
      "  .malu-drawer .malu-btn, .malu-theatre-btn { min-height: 44px; min-width: 44px; justify-content: center; }",
      "  .malu-theatre-scrubber { min-height: 44px; }",
      "  .malu-drawer-head, .malu-drawer-tools, .malu-theatre-deck, .malu-drawer-body, .malu-drawer-foot { padding-left: 12px; padding-right: 12px; }",
      "  .malu-theatre-readout { margin-left: 0; width: 100%; }",
      "  .malu-search { min-height: 44px; width: 100%; }",
      "  .malu-search-wrap { width: 100%; }",
      "  .malu-free-strip { padding: 8px 12px; }",
      "}",
      "@media (max-width: 640px) {",
      "  .malu-row-btn, .malu-score-btn { min-height: 44px; min-width: 44px; display: inline-flex; align-items: center; }",
      "  .malu-score-btn { padding: 8px 6px; }",
      "}",
      "@media (max-width: 480px) {",
      "  .malu-tool-group { width: 100%; }",
      "  .malu-tool-group .malu-btn { white-space: normal; text-align: left; max-width: 100%; flex: 1 1 100%; }",
      "}",
      "@media (max-width: 390px) {",
      "  .malu-title-group h2 { font-size: 18px; }",
      "  .malu-mode-switch { width: 100%; justify-content: stretch; }",
      "  .malu-mode-switch .malu-btn { flex: 1 1 0; justify-content: center; font-size: 12px; padding: 8px 6px; }",
      "  .malu-kpi-row { gap: 8px 14px; }",
      "}",
      "@media (prefers-reduced-motion: reduce) {",
      "  .malu-root *, .malu-root *::before, .malu-root *::after { transition: none !important; animation: none !important; }",
      "}",
      "@media (forced-colors: active) {",
      "  .malu-root :focus-visible { outline: 2px solid Highlight; }",
      "  .malu-btn.is-active, .malu-btn[aria-selected=\"true\"], .malu-btn[aria-pressed=\"true\"] { outline: 2px solid Highlight; }",
      "  .malu-bar-fill, .malu-ci-range, .malu-ci-dot { forced-color-adjust: none; }",
      "}"
    ].join("\n");
    document.head.appendChild(style);
  }

  function buildFallbackReplay(uid, row, data) {
    var safeData = data && typeof data === "object" ? data : { replay_index: [], rule_semver: "2.0.0" };
    var idxList = Array.isArray(safeData.replay_index) ? safeData.replay_index : [];
    var matched = null;
    for (var i = 0; i < idxList.length; i++) {
      if (idxList[i].match_uid === uid) { matched = idxList[i]; break; }
    }
    var modelName = (row && row.model_id) || (matched && matched.winner) || "Qwen4-Max";
    var gameId = (row && row.featured_game_id) || (matched && matched.game_id) || "doudizhu";
    var arenaGameId = (row && row.featured_arena_game_id) || (matched && matched.arena_game_id) || "g093";
    var actors = (matched && matched.models && matched.models.length) ? matched.models.slice(0, 4) : [modelName, "DeepSeek-V4.1-Flash"];
    var steps = [];
    if (matched && Array.isArray(matched.participants) && matched.participants.length) {
      matched.participants.slice(0, 6).forEach(function (p, idx) {
        var actor = sanitizeText(p.model_id || p.display_name || ("Seat-" + (idx + 1)));
        var innerOs = sanitizeText("[摘要回放] role=" + (p.role || "player") + " | tokens=" + fmtInt(p.tokens) + " | latency=" + fmtMs(p.latency_ms) + " | violations=" + num(p.violations, 0));
        var stateSummary = sanitizeText("Rank #" + num(p.rank, idx + 1) + " · 得分 " + (isFiniteNum(p.normalized_score) ? p.normalized_score.toFixed(1) : (isFiniteNum(p.score) ? p.score.toFixed(1) : "—")));
        var viol = num(p.violations, 0) > 0;
        steps.push({
          stepIndex: idx,
          turn: idx + 1,
          actor: actor,
          model_id: actor,
          action: sanitizeText("排名 #" + num(p.rank, idx + 1) + " · 得分 " + (isFiniteNum(p.normalized_score) ? p.normalized_score.toFixed(1) : (isFiniteNum(p.score) ? p.score.toFixed(1) : "—")) + (p.won ? " · 胜出" : "")),
          inner_os: innerOs,
          public_speech: "",
          state_summary: stateSummary,
          cot: innerOs,
          isCot: Boolean(innerOs),
          latency_ms: num(p.latency_ms, 0),
          tokens: num(p.tokens, 0),
          valid: !viol,
          violation: viol
        });
      });
    } else {
      var ruleVer = sanitizeText(safeData.rule_semver || "2.0.0");
      var seedSteps = [
        { turn: 1, actor: actors[0], action: "初始化对局观测并校验规则 " + ruleVer, inner_os: "解析当前局面状态与可用动作空间；确认零违规约束。", public_speech: "", state_summary: "Phase 1 · 初始局面", latency_ms: 1420, tokens: 380 },
        { turn: 2, actor: actors[1] || actors[0], action: "执行高期望试探动作并锁定关键资源", inner_os: "比较保守收益与抢先控制风险，选择期望更高的路径。", public_speech: "", state_summary: "Phase 2 · 资源博弈", latency_ms: 1680, tokens: 420 },
        { turn: 3, actor: actors[0], action: "收束残局并输出结构化决策 JSON", inner_os: "验证动作合法性通过；记录双时钟延迟与 token 消耗。", public_speech: "", state_summary: "Phase 3 · 残局结算", latency_ms: 1190, tokens: 310 }
      ];
      steps = seedSteps.map(function (st, idx) {
        var innerOs = sanitizeText(st.inner_os);
        return {
          stepIndex: idx,
          turn: st.turn,
          actor: sanitizeText(st.actor),
          model_id: sanitizeText(st.actor),
          action: sanitizeText(st.action),
          inner_os: innerOs,
          public_speech: sanitizeText(st.public_speech),
          state_summary: sanitizeText(st.state_summary),
          cot: innerOs,
          isCot: Boolean(innerOs),
          latency_ms: st.latency_ms,
          tokens: st.tokens,
          valid: true,
          violation: false
        };
      });
    }
    return {
      origin: "fallback_summary",
      match_uid: safeUid(uid),
      game_id: sanitizeText(gameId),
      arena_game_id: sanitizeText(arenaGameId),
      title: sanitizeText((matched && matched.title) || (gameId + " · " + uid)),
      headline: sanitizeText((matched && matched.headline) || "未检测到本地回放分片 data/replays/" + uid + ".js，已展示 SSOT/摘要回退时间线。"),
      actors: actors.map(sanitizeText),
      total_turns: steps.length,
      steps: steps
    };
  }

  function normalizeReplayPayload(uid, payload, row, data) {
    var safeData = data && typeof data === "object" ? data : { replay_index: [], rule_semver: "2.0.0" };
    if (!payload || typeof payload !== "object") return buildFallbackReplay(uid, row, safeData);
    var rawSteps = (Array.isArray(payload.replay_timeline) && payload.replay_timeline.length) ? payload.replay_timeline
      : ((Array.isArray(payload.steps) && payload.steps.length) ? payload.steps
      : ((Array.isArray(payload.turns) && payload.turns.length) ? payload.turns
      : ((Array.isArray(payload.events) && payload.events.length) ? payload.events
      : ((Array.isArray(payload.timeline) && payload.timeline.length) ? payload.timeline : []))));
    var steps = [];
    var actorSet = {};
    if (Array.isArray(rawSteps)) {
      rawSteps.forEach(function (st, idx) {
        if (!st || typeof st !== "object") return;
        var actor = sanitizeText(st.actor || st.model_id || st.model || st.agent || "Agent");
        var modelId = sanitizeText(st.model_id || st.model || "");
        actorSet[actor] = true;
        var innerOs = sanitizeText(st.inner_os || st.cot || st.thought || st.reasoning || st.inner_cot || st.os_trace || "");
        var publicSpeech = sanitizeText(st.public_speech || st.speech || st.dialogue || st.public_msg || "");
        var stateSummary = sanitizeText(st.state_summary || st.state || st.board_summary || "");
        var violation = Boolean(st.violation || st.illegal || st.valid === false || (num(st.violations, 0) > 0));
        steps.push({
          stepIndex: steps.length,
          turn: num(st.turn !== undefined ? st.turn : st.step, idx + 1),
          actor: actor,
          model_id: modelId,
          action: sanitizeText(st.action || st.move || st.summary || st.output || "执行动作"),
          inner_os: innerOs,
          public_speech: publicSpeech,
          state_summary: stateSummary,
          cot: innerOs,
          isCot: Boolean(innerOs),
          latency_ms: num(st.latency_ms, null),
          tokens: num(st.tokens, null),
          valid: st.valid !== undefined ? Boolean(st.valid) : !violation,
          violation: violation
        });
      });
    }
    if (!steps.length) return buildFallbackReplay(uid, row, safeData);
    return {
      origin: "jsonp_shard",
      match_uid: safeUid(uid || payload.match_uid || payload.match_id),
      game_id: sanitizeText(payload.game_id || (row && row.featured_game_id) || "doudizhu"),
      arena_game_id: sanitizeText(payload.arena_game_id || (row && row.featured_arena_game_id) || "g093"),
      title: sanitizeText(payload.title || payload.game_name_zh || uid),
      headline: sanitizeText(payload.headline_zh || payload.headline || "已通过 JSONP 实机分片加载完整回放与 CoT OS 轨迹。"),
      winner: sanitizeText(payload.winner || ""),
      topology: sanitizeText(payload.topology || ""),
      rule_semver: sanitizeText(payload.rule_semver || ""),
      total_turns: num(payload.total_turns, steps.length),
      total_tokens: num(payload.total_tokens, null),
      avg_latency_ms: num(payload.avg_latency_ms, null),
      actors: Object.keys(actorSet),
      steps: steps
    };
  }

  function createInstance(containerEl, opts) {
    injectStyles();
    if (activeInstance) activeInstance.unmount();

    var mountEl = containerEl || document.getElementById("maSlotLeaderboard");
    if (!mountEl) {
      return { unmount: function () {}, setMode: function () {}, setTab: function () {}, version: VERSION };
    }
    opts = opts || {};

    var hashParams = parseHashParams();
    var initMode = opts.mode || hashParams.mode || safeGet(STORAGE_MODE_KEY, "stage");
    if (initMode !== "stage" && initMode !== "radar") initMode = "stage";
    var initTab = opts.tab || hashParams.tab || safeGet(STORAGE_TAB_KEY, "standings");
    if (initTab !== "standings" && initTab !== "pareto" && initTab !== "iq") initTab = "standings";
    var initTrack = safeGet(STORAGE_TRACK_KEY, "track_a");
    if (initTrack !== "track_a" && initTrack !== "track_b") initTrack = "track_a";

    var data = loadAndNormalizeData();

    function getMotionApi() {
      var api = root.MotionArenaMotion;
      return (api && typeof api === "object") ? api : null;
    }

    function readInitialFxEnabled() {
      var m = getMotionApi();
      if (m && typeof m.isFxEnabled === "function") {
        try { return Boolean(m.isFxEnabled()); } catch (_) {}
      }
      var stored = safeGet(STORAGE_FX_KEY, "");
      if (stored === "false" || stored === "0") return false;
      if (stored === "true" || stored === "1") return true;
      if (document.documentElement && document.documentElement.getAttribute("data-fx-off") === "true") return false;
      return true;
    }

    function buildLatestMatches20() {
      var list = (data.replay_index || []).slice();
      list.sort(function (a, b) {
        var ta = Date.parse(a.timestamp || "") || 0;
        var tb = Date.parse(b.timestamp || "") || 0;
        if (tb !== ta) return tb - ta;
        return String(b.match_uid || "").localeCompare(String(a.match_uid || ""));
      });
      var modelLatLookup = {};
      (data.leaderboard || []).forEach(function (row) {
        if (row && row.model_id && isFiniteNum(row.avg_latency_ms) && row.avg_latency_ms > 0) {
          modelLatLookup[row.model_id] = row.avg_latency_ms;
        }
      });
      return list.slice(0, 20).map(function (item) {
        var rawLat = isFiniteNum(item.avg_latency_ms) && item.avg_latency_ms > 0
          ? item.avg_latency_ms
          : (isFiniteNum(item.latency_ms) && item.latency_ms > 0
            ? item.latency_ms
            : (modelLatLookup[item.winner] || null));
        if (rawLat === null) {
          var latVals = [];
          var wParts = String(item.winner || "").split(/\s*,\s*/).filter(Boolean);
          wParts.forEach(function (wn) {
            if (isFiniteNum(modelLatLookup[wn]) && modelLatLookup[wn] > 0) latVals.push(modelLatLookup[wn]);
          });
          if (!latVals.length && Array.isArray(item.participants)) {
            item.participants.forEach(function (p) {
              var pm = p && (p.model_id || p.display_name);
              if (pm && isFiniteNum(modelLatLookup[pm]) && modelLatLookup[pm] > 0) latVals.push(modelLatLookup[pm]);
            });
          }
          if (latVals.length) {
            rawLat = Math.round(latVals.reduce(function (a, b) { return a + b; }, 0) / latVals.length);
          }
        }
        var rawWinner = String(item.winner || "—");
        var winnerList = rawWinner.split(/\s*,\s*/).filter(Boolean);
        var displayWinner = winnerList.length > 2
          ? (winnerList.slice(0, 2).join(" / ") + " 等 " + winnerList.length + " 模型")
          : rawWinner;
        return {
          match_uid: item.match_uid,
          title: item.title || item.game_name_zh || item.match_uid,
          game_name_zh: item.game_name_zh || item.game_id || "对局",
          game_id: item.game_id || "",
          arena_game_id: item.arena_game_id || item.game_id || "",
          winner: displayWinner,
          score: isFiniteNum(item.score) ? item.score : null,
          latency_ms: rawLat,
          timestamp: item.timestamp || "",
          turns: isFiniteNum(item.turns) ? item.turns : null
        };
      });
    }

    function buildModelSparkMap() {
      var sorted = (data.replay_index || []).slice();
      sorted.sort(function (a, b) {
        var ta = Date.parse(a.timestamp || "") || 0;
        var tb = Date.parse(b.timestamp || "") || 0;
        return ta - tb;
      });
      var map = {};
      sorted.forEach(function (item) {
        var ps = Array.isArray(item.participants) ? item.participants : [];
        ps.forEach(function (p) {
          if (!p || typeof p !== "object") return;
          var mId = sanitizeText(p.model_id || p.display_name || "");
          var sc = num(p.score !== undefined ? p.score : p.normalized_score, null);
          if (!mId || sc === null) return;
          if (!map[mId]) map[mId] = [];
          map[mId].push(sc);
        });
      });
      Object.keys(map).forEach(function (k) {
        if (map[k].length > 20) map[k] = map[k].slice(-20);
      });
      return map;
    }

    function buildDimMedians() {
      var meds = {};
      data.dimensions.forEach(function (d) {
        var vals = data.leaderboard.map(function (m) {
          return num(m.dimension_scores[d.id] && m.dimension_scores[d.id].score, 0);
        }).filter(function (v) { return v > 0; }).sort(function (a, b) { return a - b; });
        meds[d.id] = vals.length ? vals[Math.floor(vals.length / 2)] : 50;
      });
      return meds;
    }

    var latestMatches20 = buildLatestMatches20();
    var modelSparkMap = buildModelSparkMap();
    var dimMedians = buildDimMedians();
    var paretoHitPoints = [];
    var hexApi = null;
    var polarApi = null;
    var prevKpis = null;

    var state = {
      mode: initMode,
      tab: initTab,
      track: initTrack,
      theme: resolveTheme(mountEl, opts.theme),
      search: "",
      honestyExpanded: false,
      radarHonestyFilter: "all",
      paretoView: "cost",
      selectedModelId: data.leaderboard.length ? data.leaderboard[0].model_id : null,
      communityEnabled: false,
      communityState: "off",
      communityData: null,
      communityMsg: "",
      drawerOpen: false,
      drawerUid: "",
      drawerRow: null,
      drawerStatus: "idle",
      drawerReplay: null,
      drawerActor: "all",
      drawerCotOnly: false,
      drawerActiveIdx: 0,
      drawerPlaying: false,
      drawerSpeed: 1,
      drawerAutoPauseReason: "",
      drawerReturnFocus: null,
      drawerCacheHit: false,
      fxEnabled: readInitialFxEnabled(),
      polarExpandedStage: false,
      polarExpandedRadar: true,
      polarSelectedIndex: 0
    };

    var destroyed = false;
    var ro = null;
    var themeObserver = null;
    var mql = null;
    var mqlHandler = null;
    var rmMql = null;
    var rmHandler = null;
    var theatreTimer = null;
    var drawerFocusTimer = null;
    var delegatedRadarApi = null;
    var delegatedIqApi = null;
    var communityAbort = null;
    var communityTimer = null;

    // 5-entry LRU cache + pending JSONP registry
    var replayCache = {};
    var replayOrder = [];
    var pendingJsonp = {};
    var prevReplayCb = root.__onArenaReplay;
    var ourReplayCb = null;

    function touchLru(uid, entry) {
      var idx = replayOrder.indexOf(uid);
      if (idx !== -1) replayOrder.splice(idx, 1);
      replayOrder.push(uid);
      replayCache[uid] = entry;
      while (replayOrder.length > REPLAY_LRU_MAX) {
        var evicted = replayOrder.shift();
        delete replayCache[evicted];
      }
    }

    function clearPending(uid) {
      var rec = pendingJsonp[uid];
      if (!rec) return;
      if (rec.timer) { clearTimeout(rec.timer); rec.timer = null; }
      if (rec.script && rec.script.parentNode) rec.script.parentNode.removeChild(rec.script);
      delete pendingJsonp[uid];
    }

    function clearAllPending() {
      Object.keys(pendingJsonp).forEach(clearPending);
    }

    ourReplayCb = function (matchUid, payload) {
      if (typeof prevReplayCb === "function" && prevReplayCb !== ourReplayCb) {
        try { prevReplayCb(matchUid, payload); } catch (_) {}
      }
      if (destroyed) return;
      var uid = safeUid(matchUid);
      var rec = pendingJsonp[uid];
      var normalized = normalizeReplayPayload(uid, payload, rec ? rec.row : state.drawerRow, data);
      touchLru(uid, normalized);
      clearPending(uid);
      if (state.drawerOpen && state.drawerUid === uid) {
        state.drawerStatus = "ready";
        state.drawerReplay = normalized;
        state.drawerCacheHit = false;
        renderDrawer();
      }
    };
    root.__onArenaReplay = ourReplayCb;

    // DOM scaffolding
    var rootEl = document.createElement("div");
    rootEl.className = "malu-root";
    rootEl.setAttribute("data-theme", state.theme);
    mountEl.innerHTML = "";
    mountEl.appendChild(rootEl);

    var drawerEl = document.createElement("aside");
    drawerEl.className = "malu-drawer";
    drawerEl.setAttribute("role", "dialog");
    drawerEl.setAttribute("aria-modal", "false");
    drawerEl.setAttribute("aria-label", "对局回放与 CoT OS 检查器");
    drawerEl.hidden = true;
    rootEl.appendChild(drawerEl);

    var mainWrap = document.createElement("div");
    mainWrap.className = "malu-main-wrap";
    rootEl.insertBefore(mainWrap, drawerEl);

    function syncFxDomState() {
      var off = !state.fxEnabled;
      if (off) rootEl.setAttribute("data-fx-off", "true");
      else rootEl.removeAttribute("data-fx-off");
      if (document.documentElement) {
        if (off) document.documentElement.setAttribute("data-fx-off", "true");
        else document.documentElement.removeAttribute("data-fx-off");
      }
    }

    function destroyMotionWidgets() {
      if (polarApi && typeof polarApi.destroy === "function") {
        try { polarApi.destroy(); } catch (_) {}
      }
      polarApi = null;
      if (hexApi && typeof hexApi.destroy === "function") {
        try { hexApi.destroy(); } catch (_) {}
      }
      hexApi = null;
    }

    function triggerPulse(tone) {
      if (!state.fxEnabled || isReducedMotion() || isPageHidden()) return;
      var m = getMotionApi();
      if (m && typeof m.triggerRefreshPulse === "function") {
        try { m.triggerRefreshPulse(mainWrap, tone || "sync"); } catch (_) {}
      }
    }

    function toggleFx() {
      var next = !state.fxEnabled;
      state.fxEnabled = next;
      var m = getMotionApi();
      if (m && typeof m.setFxEnabled === "function") {
        try { m.setFxEnabled(next); } catch (_) {}
      }
      safeSet(STORAGE_FX_KEY, next ? "true" : "false");
      syncFxDomState();
      renderAll();
    }

    function renderOdometerHtml(valText, prevText, label) {
      var m = getMotionApi();
      if (m && typeof m.renderOdometer === "function") {
        try {
          var out = m.renderOdometer(valText, prevText, { label: label });
          if (typeof out === "string" && out) return out;
        } catch (_) {}
      }
      return "<span class=\"malu-num\">" + esc(valText) + "</span>";
    }

    function renderFallbackRowSparkline(pts, ariaLabel, tone) {
      var w = 84, h = 22;
      if (!pts || !pts.length) {
        return "<svg class=\"malu-row-spark-svg\" data-role=\"row-spark\" width=\"" + w + "\" height=\"" + h + "\" viewBox=\"0 0 " + w + " " + h + "\" role=\"img\" aria-label=\"" + esc(ariaLabel + "（暂无单局分）") + "\">" +
          "<line x1=\"4\" y1=\"11\" x2=\"80\" y2=\"11\" stroke=\"var(--malu-border)\" stroke-width=\"1.2\" stroke-dasharray=\"3 3\"/></svg>";
      }
      var stroke = tone === "violet" ? "var(--malu-violet)" : (tone === "amber" ? "var(--malu-amber)" : "var(--malu-accent)");
      var padX = 4, padY = 3;
      var minV = Math.min.apply(null, pts);
      var maxV = Math.max.apply(null, pts);
      var span = Math.max(1, maxV - minV);
      var coords = pts.map(function (v, idx) {
        var x = pts.length === 1 ? w / 2 : padX + ((w - padX * 2) * idx) / (pts.length - 1);
        var y = pts.length === 1 ? h / 2 : padY + (h - padY * 2) * (1 - (v - minV) / span);
        return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
      });
      var body = "";
      if (coords.length > 1) {
        var d = coords.map(function (c, i) { return (i === 0 ? "M" : "L") + c[0] + "," + c[1]; }).join(" ");
        body += "<path d=\"" + d + " L" + coords[coords.length - 1][0] + "," + (h - padY) + " L" + coords[0][0] + "," + (h - padY) + " Z\" fill=\"" + stroke + "\" fill-opacity=\"0.12\"/>";
        body += "<path d=\"" + d + "\" fill=\"none\" stroke=\"" + stroke + "\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>";
      }
      var last = coords[coords.length - 1];
      body += "<circle cx=\"" + last[0] + "\" cy=\"" + last[1] + "\" r=\"2.2\" fill=\"" + stroke + "\"/>";
      return "<svg class=\"malu-row-spark-svg\" data-role=\"row-spark\" width=\"" + w + "\" height=\"" + h + "\" viewBox=\"0 0 " + w + " " + h + "\" role=\"img\" aria-label=\"" + esc(ariaLabel) + "\">" + body + "</svg>";
    }

    function renderRowSparklineHtml(modelRow) {
      var pts = modelSparkMap[modelRow.model_id] || [];
      var lastVal = pts.length ? pts[pts.length - 1] : null;
      var firstVal = pts.length > 1 ? pts[0] : lastVal;
      var tone = (modelRow.pareto_optimal ? "violet" : (pts.length > 1 && lastVal < firstVal - 8 ? "amber" : "blue"));
      var label = modelRow.model_id + " 最近 " + pts.length + " 局实战得分走势";
      if (!pts.length) {
        var emptySvg = "";
        var mEmpty = getMotionApi();
        if (mEmpty && typeof mEmpty.renderSparkline === "function") {
          try { emptySvg = mEmpty.renderSparkline([], { width: 84, height: 22, tone: "muted", ariaLabel: label }); } catch (_) {}
        }
        return "<div class=\"malu-row-spark-wrap\" title=\"暂无单局记录\">" + (emptySvg || renderFallbackRowSparkline([], label, "blue")) + "<span class=\"malu-row-spark-empty\">—</span></div>";
      }
      var m = getMotionApi();
      var svgHtml = "";
      if (m && typeof m.renderSparkline === "function") {
        try {
          svgHtml = m.renderSparkline(pts, { width: 84, height: 22, tone: tone, ariaLabel: label });
        } catch (_) { svgHtml = ""; }
      }
      if (!svgHtml) svgHtml = renderFallbackRowSparkline(pts, label, tone);
      return "<div class=\"malu-row-spark-wrap\" title=\"" + esc(label + "（末局 " + lastVal.toFixed(1) + "）") + "\">" + svgHtml + "</div>";
    }

    function renderSpeedLedHtml(avgLatencyMs) {
      var m = getMotionApi();
      if (m && typeof m.renderSpeedLed === "function") {
        try {
          var out = m.renderSpeedLed(avgLatencyMs, { compact: true });
          if (typeof out === "string" && out) return out;
        } catch (_) {}
      }
      var ms = num(avgLatencyMs, 0);
      var lit = 0, cls = "";
      var tier = "暂无延迟";
      if (ms > 0) {
        if (ms <= 6500) { lit = 4; cls = "is-blue"; tier = "极速"; }
        else if (ms <= 12000) { lit = 3; cls = "is-sky"; tier = "敏捷"; }
        else if (ms <= 18500) { lit = 2; cls = "is-amber"; tier = "稳健"; }
        else { lit = 1; cls = "is-red"; tier = "偏慢"; }
      }
      var dots = "";
      for (var i = 0; i < 4; i++) {
        dots += "<span class=\"malu-led-fb-dot" + (i < lit ? " " + cls : "") + "\"></span>";
      }
      return "<span class=\"malu-speed-led malu-led-fb\" data-speed-led=\"" + lit + "\" data-role=\"speed-led\" role=\"meter\" aria-valuemin=\"0\" aria-valuemax=\"4\" aria-valuenow=\"" + lit + "\" aria-label=\"" + esc("速度档位: " + tier) + "\" title=\"" + esc("速度档位: " + tier) + "\">" + dots + "</span>";
    }

    function isPolarExpanded() {
      return state.mode === "radar" ? state.polarExpandedRadar : state.polarExpandedStage;
    }

    function renderFallbackPolarScope(mountNode) {
      if (!latestMatches20.length) {
        mountNode.innerHTML = "<p class=\"malu-note\" style=\"margin:0\">暂无近期对局可用于极坐标遥测。</p>";
        return;
      }
      var len = latestMatches20.length;
      var sel = Math.max(0, Math.min(len - 1, state.polarSelectedIndex));
      state.polarSelectedIndex = sel;
      var active = latestMatches20[sel];
      var cx = 104, cy = 104, rIn = 24, rMax = 88;
      var step = (Math.PI * 2) / len;
      var rings = [0.33, 0.66, 1].map(function (f) {
        return "<circle cx=\"" + cx + "\" cy=\"" + cy + "\" r=\"" + (rIn + (rMax - rIn) * f).toFixed(1) + "\" fill=\"none\" stroke=\"var(--malu-border)\" stroke-width=\"1\"/>";
      }).join("");
      var wedges = latestMatches20.map(function (it, idx) {
        var sc = isFiniteNum(it.score) ? it.score : 40;
        var norm = Math.max(0.18, Math.min(1, sc / 100));
        var rOut = rIn + (rMax - rIn) * norm;
        var a0 = -Math.PI / 2 + idx * step + 0.03;
        var a1 = -Math.PI / 2 + (idx + 1) * step - 0.03;
        var x0 = cx + Math.cos(a0) * rOut, y0 = cy + Math.sin(a0) * rOut;
        var x1 = cx + Math.cos(a1) * rOut, y1 = cy + Math.sin(a1) * rOut;
        var x2 = cx + Math.cos(a1) * rIn, y2 = cy + Math.sin(a1) * rIn;
        var x3 = cx + Math.cos(a0) * rIn, y3 = cy + Math.sin(a0) * rIn;
        var d = "M" + x0.toFixed(1) + "," + y0.toFixed(1) + " A" + rOut.toFixed(1) + "," + rOut.toFixed(1) + " 0 0 1 " + x1.toFixed(1) + "," + y1.toFixed(1) +
          " L" + x2.toFixed(1) + "," + y2.toFixed(1) + " A" + rIn.toFixed(1) + "," + rIn.toFixed(1) + " 0 0 0 " + x3.toFixed(1) + "," + y3.toFixed(1) + " Z";
        var fill = idx === sel ? "var(--malu-accent)" : (sc >= 80 ? "var(--malu-violet)" : (sc >= 50 ? "var(--malu-sky)" : "var(--malu-amber)"));
        return "<path class=\"malu-polar-fb-wedge" + (idx === sel ? " is-selected" : "") + "\" data-act=\"polar-fb-select\" data-polar-idx=\"" + idx + "\" d=\"" + d + "\" fill=\"" + fill + "\" fill-opacity=\"" + (idx === sel ? "0.95" : "0.5") + "\" role=\"button\" tabindex=\"0\" aria-label=\"" + esc((it.game_name_zh || it.title) + " 得分 " + (isFiniteNum(it.score) ? it.score.toFixed(1) : "—")) + "\"/>";
      }).join("");
      var scoreTxt = isFiniteNum(active.score) ? active.score.toFixed(1) + " 分" : "—";
      var latTxt = isFiniteNum(active.latency_ms) ? fmtMs(active.latency_ms) : "—（索引未含延迟）";
      var tsTxt = active.timestamp ? String(active.timestamp).slice(0, 16).replace("T", " ") : "—";
      mountNode.innerHTML =
        "<div class=\"malu-polar-fb\" data-polar-fallback=\"1\">" +
          "<svg class=\"malu-polar-fb-svg\" viewBox=\"0 0 208 208\" role=\"img\" aria-label=\"最近 " + len + " 局极坐标遥测\">" +
            rings + wedges +
            "<circle cx=\"" + cx + "\" cy=\"" + cy + "\" r=\"20\" fill=\"var(--malu-bg)\" stroke=\"var(--malu-border)\"/>" +
            "<text x=\"" + cx + "\" y=\"" + (cy + 3) + "\" text-anchor=\"middle\" font-size=\"10.5\" font-weight=\"700\" fill=\"var(--malu-heading)\">#" + (sel + 1) + "/" + len + "</text>" +
          "</svg>" +
          "<div class=\"malu-polar-fb-detail\">" +
            "<div style=\"display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between;\">" +
              "<strong style=\"color:var(--malu-heading);\">" + esc(active.game_name_zh) + "</strong>" +
              "<span class=\"malu-badge malu-badge-blue malu-num\">" + esc(scoreTxt) + "</span>" +
            "</div>" +
            "<div class=\"malu-note\" style=\"margin:0\">胜者: <strong>" + esc(active.winner) + "</strong> · 回合: <span class=\"malu-num\">" + esc(active.turns != null ? active.turns : "—") + "</span> · 延迟: <span class=\"malu-num\">" + esc(latTxt) + "</span></div>" +
            "<div class=\"malu-note\" style=\"margin:0\">时间: <span class=\"malu-num\">" + esc(tsTxt) + "</span> · UID: <code>" + esc(active.match_uid) + "</code></div>" +
            "<label class=\"malu-sr-only\" for=\"maluPolarRange\">切换最近对局遥测桶</label>" +
            "<input id=\"maluPolarRange\" class=\"malu-polar-fb-range\" type=\"range\" min=\"0\" max=\"" + Math.max(0, len - 1) + "\" step=\"1\" value=\"" + sel + "\" data-role=\"polar-scrubber\" aria-label=\"切换最近 20 局遥测桶\">" +
            "<div style=\"display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;\">" +
              "<span class=\"malu-note\">Codex 极坐标回退视图 · 点击扇区或拖动滑块</span>" +
              "<button type=\"button\" class=\"malu-btn malu-btn-cta\" data-act=\"open-polar-replay\" data-uid=\"" + esc(active.match_uid) + "\">查看本局回放</button>" +
            "</div>" +
          "</div>" +
        "</div>";
    }

    function openPolarMatch(item, triggerEl) {
      if (!item || !item.match_uid) return;
      openDrawer({
        model_id: item.winner || "",
        featured_match_uid: safeUid(item.match_uid),
        featured_game_id: item.game_id || "",
        featured_arena_game_id: item.arena_game_id || item.game_id || ""
      }, triggerEl || mainWrap.querySelector("#maPolarRadarMount") || mainWrap);
    }

    function mountPolarWidget() {
      if (!isPolarExpanded()) return;
      var mountNode = mainWrap.querySelector("#maPolarRadarMount");
      if (!mountNode) return;
      var m = getMotionApi();
      if (m && typeof m.renderPolarScope === "function") {
        try {
          polarApi = m.renderPolarScope(mountNode, latestMatches20, {
            selectedIndex: state.polarSelectedIndex,
            onSelect: function (idx) {
              if (isFiniteNum(idx)) state.polarSelectedIndex = Math.max(0, Math.min(Math.max(0, latestMatches20.length - 1), idx));
            },
            onOpenReplay: function (item) {
              openPolarMatch(item, mountNode);
            }
          });
          if (polarApi) return;
        } catch (_) {
          polarApi = null;
        }
      }
      renderFallbackPolarScope(mountNode);
    }

    function setBarSpotlight(dimIdOrNull) {
      var rows = mainWrap.querySelectorAll(".malu-bar-row[data-dim]");
      for (var i = 0; i < rows.length; i++) {
        if (dimIdOrNull && rows[i].getAttribute("data-dim") === dimIdOrNull) rows[i].classList.add("is-spotlight");
        else rows[i].classList.remove("is-spotlight");
      }
    }

    function mountHexWidget() {
      if (state.mode !== "stage") return;
      var host = mainWrap.querySelector("[data-role='hex-scope-host']");
      var stage = mainWrap.querySelector(".malu-radar-stage");
      if (!host || !stage) return;
      var m = getMotionApi();
      if (!m || typeof m.renderHexScope !== "function") {
        host.hidden = true;
        stage.classList.remove("has-hex-scope");
        return;
      }
      var selModel = data.leaderboard[0] || null;
      for (var i = 0; i < data.leaderboard.length; i++) {
        if (data.leaderboard[i].model_id === state.selectedModelId) { selModel = data.leaderboard[i]; break; }
      }
      if (!selModel) {
        host.hidden = true;
        stage.classList.remove("has-hex-scope");
        return;
      }
      var modelPayload = {
        model_id: selModel.model_id,
        elo: selModel.elo,
        dims: data.dimensions.map(function (d) {
          return {
            id: d.id,
            label_zh: d.short_zh,
            score: selModel.dimension_scores[d.id] ? num(selModel.dimension_scores[d.id].score, 0) : 0,
            median: dimMedians[d.id] !== undefined ? dimMedians[d.id] : 50
          };
        })
      };
      try {
        host.hidden = false;
        hexApi = m.renderHexScope(host, modelPayload, {
          fxEnabled: Boolean(state.fxEnabled && !isReducedMotion() && !isPageHidden()),
          onDimFocus: function (dimId) {
            setBarSpotlight(dimId || null);
          }
        });
        if (hexApi && host.innerHTML.trim()) {
          stage.classList.add("has-hex-scope");
        } else {
          host.hidden = true;
          stage.classList.remove("has-hex-scope");
          hexApi = null;
        }
      } catch (_) {
        host.hidden = true;
        stage.classList.remove("has-hex-scope");
        hexApi = null;
      }
    }

    function unmountDelegates() {
      if (delegatedRadarApi && typeof delegatedRadarApi.unmount === "function") {
        try { delegatedRadarApi.unmount(); } catch (_) {}
      } else if (delegatedRadarApi && root.MotionArenaTop8 && root.MotionArenaTop8.radar && typeof root.MotionArenaTop8.radar.unmount === "function") {
        try { root.MotionArenaTop8.radar.unmount(); } catch (_) {}
      }
      delegatedRadarApi = null;

      if (delegatedIqApi && typeof delegatedIqApi.unmount === "function") {
        try { delegatedIqApi.unmount(); } catch (_) {}
      } else if (delegatedIqApi && root.MotionArenaV2 && root.MotionArenaV2.iqRadar && typeof root.MotionArenaV2.iqRadar.unmount === "function") {
        try { root.MotionArenaV2.iqRadar.unmount(); } catch (_) {}
      }
      delegatedIqApi = null;
    }

    function jumpToArena(gameId, arenaGameId, matchUid, modelId) {
      var targetId = arenaGameId || gameId || "g093";
      var payload = {
        game: targetId,
        game_id: gameId || targetId,
        arena_game_id: targetId,
        match_uid: matchUid || "",
        model_id: modelId || ""
      };
      if (typeof opts.onJumpArena === "function") {
        try { opts.onJumpArena(payload); } catch (_) {}
        return;
      }
      if (root.MotionArena && root.MotionArena.Nav && typeof root.MotionArena.Nav.go === "function") {
        try { root.MotionArena.Nav.go("#arena", payload); return; } catch (_) {}
      }
      var hash = "#arena?game=" + encodeURIComponent(targetId);
      if (typeof opts.onNavigate === "function") {
        try { opts.onNavigate(hash, payload); } catch (_) {}
        return;
      }
      if (root.location) root.location.hash = hash;
    }

    function isReducedMotion() {
      try {
        return Boolean(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
      } catch (_) {
        return false;
      }
    }

    function isPageHidden() {
      return Boolean(document.hidden);
    }

    function getFilteredDrawerSteps() {
      var rp = state.drawerReplay;
      if (!rp || !Array.isArray(rp.steps)) return [];
      return rp.steps.filter(function (st) {
        if (state.drawerActor !== "all" && st.actor !== state.drawerActor) return false;
        if (state.drawerCotOnly && !st.isCot) return false;
        return true;
      });
    }

    function clampDrawerIdx(len) {
      if (len <= 0) {
        state.drawerActiveIdx = 0;
        return 0;
      }
      var idx = Math.floor(num(state.drawerActiveIdx, 0));
      if (idx < 0) idx = 0;
      if (idx >= len) idx = len - 1;
      state.drawerActiveIdx = idx;
      return idx;
    }

    function stopTheatrePlayback(reason) {
      if (theatreTimer !== null) {
        clearInterval(theatreTimer);
        theatreTimer = null;
      }
      state.drawerPlaying = false;
      if (reason !== undefined) state.drawerAutoPauseReason = reason;
    }

    function buildStageInnerHtml(st, idx, total) {
      if (!st) return "<div class=\"malu-note\">当前筛选下无回放步骤。</div>";
      var hasOs = Boolean(st.inner_os || st.cot);
      var osText = st.inner_os || st.cot || "";
      var hasSpeech = Boolean(st.public_speech);
      var hasState = Boolean(st.state_summary);
      var metrics = [];
      if (isFiniteNum(st.latency_ms) && st.latency_ms > 0) metrics.push(fmtMs(st.latency_ms));
      if (isFiniteNum(st.tokens) && st.tokens > 0) metrics.push(fmtInt(st.tokens) + " tok");
      if (st.violation) metrics.push("违规");

      var html = "<div class=\"malu-step-top\">" +
        "<span class=\"malu-stage-label malu-num\">当前焦点 · T" + (idx + 1) + "/" + total + " · 回合 " + esc(st.turn) + "</span>" +
        "<span class=\"malu-num\" style=\"color:var(--malu-muted);font-size:11px\">" + esc(metrics.join(" · ")) + "</span>" +
        "</div>" +
        "<div class=\"malu-step-top\">" +
        "<strong style=\"color:var(--malu-heading)\">" + esc(st.actor) + "</strong>" +
        "<span class=\"malu-badge " + (st.violation ? "malu-badge-red" : "malu-badge-slate") + "\">" + esc(st.action) + "</span>" +
        "</div>";

      if (hasState) {
        html += "<div class=\"malu-state-chip\" data-role=\"stage-state\"><strong>状态</strong> · " + esc(st.state_summary) + "</div>";
      }

      if (hasOs || hasSpeech) {
        html += "<div class=\"malu-bubbles\">";
        if (hasOs) {
          html += "<div class=\"malu-bubble malu-bubble-os\" data-bubble=\"inner_os\">" +
            "<div class=\"malu-bubble-head\"><span>脑内真实 OS</span></div>" +
            "<div class=\"malu-bubble-body\">" + esc(osText) + "</div></div>";
        }
        if (hasSpeech) {
          html += "<div class=\"malu-bubble malu-bubble-speech\" data-bubble=\"public_speech\">" +
            "<div class=\"malu-bubble-head\"><span>公开发言</span></div>" +
            "<div class=\"malu-bubble-body\">" + esc(st.public_speech) + "</div></div>";
        }
        html += "</div>";
      } else {
        html += "<div class=\"malu-note\">本步无额外 OS 或公开发言文本。</div>";
      }
      return html;
    }

    function updateTheatreActiveUI(shouldScroll) {
      if (!state.drawerOpen || !drawerEl) return;
      var steps = getFilteredDrawerSteps();
      var total = steps.length;
      var idx = clampDrawerIdx(total);
      var st = total > 0 ? steps[idx] : null;

      var toggleBtn = drawerEl.querySelector("[data-act='theatre-toggle']");
      if (toggleBtn) {
        toggleBtn.setAttribute("aria-pressed", String(state.drawerPlaying));
        toggleBtn.classList.toggle("is-playing", state.drawerPlaying);
        toggleBtn.textContent = state.drawerPlaying ? "❚❚ 暂停" : "▶ 播放";
        toggleBtn.disabled = total <= 1;
        toggleBtn.setAttribute("aria-label", state.drawerPlaying ? "暂停回放" : "播放回放");
      }

      var prevBtn = drawerEl.querySelector("[data-act='theatre-prev']");
      if (prevBtn) prevBtn.disabled = total <= 1 || idx <= 0;
      var nextBtn = drawerEl.querySelector("[data-act='theatre-next']");
      if (nextBtn) nextBtn.disabled = total <= 1 || idx >= total - 1;

      var speedBtn = drawerEl.querySelector("[data-act='theatre-speed']");
      if (speedBtn) {
        speedBtn.textContent = state.drawerSpeed + "x";
        speedBtn.setAttribute("aria-label", "回放倍速 " + state.drawerSpeed + "x，点击切换 1x/2x");
      }

      var statusNote = drawerEl.querySelector("[data-role='theatre-status-note']");
      if (statusNote) {
        if (state.drawerAutoPauseReason === "reduced-motion") {
          statusNote.textContent = "检测到系统减少动效偏好，自动播放已暂停（可手动步进或拖动时间轴）。";
          statusNote.hidden = false;
        } else if (state.drawerAutoPauseReason === "hidden") {
          statusNote.textContent = "页面处于后台隐藏状态，回放已自动暂停以节省资源。";
          statusNote.hidden = false;
        } else {
          statusNote.textContent = "";
          statusNote.hidden = true;
        }
      }

      var readout = drawerEl.querySelector("[data-role='theatre-readout']");
      if (readout) {
        readout.textContent = total > 0
          ? ("T" + (idx + 1) + " / T" + total + (st ? " · 回合 " + st.turn : ""))
          : "0 / 0";
      }

      var scrubber = drawerEl.querySelector("input[data-role='theatre-scrubber']");
      if (scrubber) {
        scrubber.min = "0";
        scrubber.max = String(Math.max(0, total - 1));
        scrubber.value = String(idx);
        scrubber.disabled = total <= 1;
        scrubber.setAttribute("aria-valuetext", total > 0 ? ("T" + (idx + 1) + " 共 " + total + " 步" + (st ? " " + st.actor : "")) : "无步骤");
      }

      var stageCard = drawerEl.querySelector("[data-role='theatre-stage']");
      if (stageCard) {
        stageCard.classList.toggle("is-violation", Boolean(st && st.violation));
        stageCard.innerHTML = buildStageInnerHtml(st, idx, total);
      }

      // Update inline SVG sparkline cursor & active bar without rebuilding SVG
      var spark = drawerEl.querySelector("[data-role='theatre-sparkline']");
      if (spark) {
        var slots = spark.querySelectorAll(".malu-spark-slot");
        var activeCx = null;
        var activeCy = null;
        for (var si = 0; si < slots.length; si++) {
          var isAct = si === idx;
          slots[si].classList.toggle("is-active", isAct);
          if (isAct) {
            slots[si].setAttribute("aria-current", "step");
            activeCx = slots[si].getAttribute("data-cx");
            activeCy = slots[si].getAttribute("data-cy");
          } else {
            slots[si].removeAttribute("aria-current");
          }
        }
        var cursorLine = spark.querySelector("[data-role='theatre-spark-cursor']");
        var cursorDot = spark.querySelector("[data-role='theatre-spark-dot']");
        if (cursorLine && activeCx !== null) {
          cursorLine.setAttribute("x1", activeCx);
          cursorLine.setAttribute("x2", activeCx);
        }
        if (cursorDot && activeCx !== null && activeCy !== null) {
          cursorDot.setAttribute("cx", activeCx);
          cursorDot.setAttribute("cy", activeCy);
        }
      }

      var sparkMeta = drawerEl.querySelector("[data-role='theatre-spark-meta-active']");
      if (sparkMeta) {
        sparkMeta.textContent = st
          ? ("T" + (idx + 1) + " · " + (isFiniteNum(st.latency_ms) && st.latency_ms > 0 ? fmtMs(st.latency_ms) : "—") + (isFiniteNum(st.tokens) && st.tokens > 0 ? " · " + fmtInt(st.tokens) + " tok" : ""))
          : "—";
      }

      // Update active timeline step highlight & auto-scroll strictly inside .malu-drawer-body
      var bodyEl = drawerEl.querySelector(".malu-drawer-body");
      if (bodyEl) {
        var stepEls = bodyEl.querySelectorAll(".malu-step[data-step-idx]");
        var activeStepEl = null;
        for (var ti = 0; ti < stepEls.length; ti++) {
          var match = Number(stepEls[ti].getAttribute("data-step-idx")) === idx;
          stepEls[ti].classList.toggle("is-active-turn", match);
          if (match) {
            stepEls[ti].setAttribute("aria-current", "step");
            activeStepEl = stepEls[ti];
          } else {
            stepEls[ti].removeAttribute("aria-current");
          }
        }
        if (shouldScroll && activeStepEl) {
          var bRect = bodyEl.getBoundingClientRect();
          var sRect = activeStepEl.getBoundingClientRect();
          var relTop = sRect.top - bRect.top + bodyEl.scrollTop;
          var relBottom = relTop + sRect.height;
          if (relTop < bodyEl.scrollTop + 4) {
            bodyEl.scrollTop = Math.max(0, relTop - 10);
          } else if (relBottom > bodyEl.scrollTop + bodyEl.clientHeight - 4) {
            bodyEl.scrollTop = Math.max(0, relBottom - bodyEl.clientHeight + 10);
          }
        }
      }
    }

    function setTheatreStep(nextIdx, stepOpts) {
      var steps = getFilteredDrawerSteps();
      if (!steps.length) return;
      var bounded = Math.max(0, Math.min(steps.length - 1, Math.floor(num(nextIdx, 0))));
      if (stepOpts && stepOpts.fromUser) {
        if (state.drawerPlaying) stopTheatrePlayback("");
        else if (state.drawerAutoPauseReason === "hidden") state.drawerAutoPauseReason = "";
      }
      if (bounded === state.drawerActiveIdx && !(stepOpts && stepOpts.force)) {
        if (stepOpts && stepOpts.fromUser) updateTheatreActiveUI(false);
        return;
      }
      state.drawerActiveIdx = bounded;
      updateTheatreActiveUI(!(stepOpts && stepOpts.noScroll));
    }

    function startTheatrePlayback() {
      if (destroyed || !state.drawerOpen) return;
      var steps = getFilteredDrawerSteps();
      if (steps.length <= 1) {
        stopTheatrePlayback("");
        updateTheatreActiveUI(false);
        return;
      }
      if (isReducedMotion()) {
        stopTheatrePlayback("reduced-motion");
        updateTheatreActiveUI(false);
        return;
      }
      if (isPageHidden()) {
        stopTheatrePlayback("hidden");
        updateTheatreActiveUI(false);
        return;
      }
      if (state.drawerActiveIdx >= steps.length - 1) {
        state.drawerActiveIdx = 0;
      }
      stopTheatrePlayback("");
      state.drawerPlaying = true;
      var intervalMs = state.drawerSpeed === 2 ? 800 : 1600;
      theatreTimer = setInterval(function () {
        if (destroyed || !state.drawerOpen) {
          stopTheatrePlayback("");
          return;
        }
        if (isReducedMotion()) {
          stopTheatrePlayback("reduced-motion");
          updateTheatreActiveUI(false);
          return;
        }
        if (isPageHidden()) {
          stopTheatrePlayback("hidden");
          updateTheatreActiveUI(false);
          return;
        }
        var curSteps = getFilteredDrawerSteps();
        if (curSteps.length <= 1 || state.drawerActiveIdx >= curSteps.length - 1) {
          stopTheatrePlayback("");
          updateTheatreActiveUI(false);
          return;
        }
        state.drawerActiveIdx += 1;
        updateTheatreActiveUI(true);
      }, intervalMs);
      updateTheatreActiveUI(true);
    }

    function toggleTheatrePlayback() {
      if (state.drawerPlaying) {
        stopTheatrePlayback("");
        updateTheatreActiveUI(false);
      } else {
        startTheatrePlayback();
      }
    }

    function toggleTheatreSpeed() {
      state.drawerSpeed = state.drawerSpeed === 2 ? 1 : 2;
      if (state.drawerPlaying) {
        startTheatrePlayback();
      } else {
        updateTheatreActiveUI(false);
      }
    }

    function renderSparklineSvg(steps, activeIdx) {
      var W = 360;
      var H = 52;
      var padX = 10;
      var padTop = 8;
      var padBottom = 10;
      var pw = W - padX * 2;
      var ph = H - padTop - padBottom;
      var n = steps.length;
      if (!n) return "";

      var maxLat = 0;
      steps.forEach(function (st) {
        if (isFiniteNum(st.latency_ms) && st.latency_ms > maxLat) maxLat = st.latency_ms;
      });
      var slotW = n <= 1 ? pw : (pw / n);
      var barW = n <= 1 ? 24 : Math.max(4, Math.min(18, slotW * 0.72));

      var pts = [];
      var slotsHtml = steps.map(function (st, i) {
        var cx = n === 1 ? W / 2 : (padX + (pw * i) / (n - 1));
        var norm = maxLat > 0
          ? Math.max(0.14, Math.min(1, ((isFiniteNum(st.latency_ms) && st.latency_ms > 0) ? st.latency_ms : 0) / maxLat))
          : (0.28 + 0.62 * ((i + 1) / n));
        var barH = Math.max(4, norm * ph);
        var topY = padTop + ph - barH;
        pts.push(cx.toFixed(1) + "," + topY.toFixed(1));
        var hitX = Math.max(0, cx - slotW / 2);
        var aria = "跳到 T" + (i + 1) + " 回合 " + st.turn + " " + st.actor + (isFiniteNum(st.latency_ms) && st.latency_ms > 0 ? " " + fmtMs(st.latency_ms) : "");
        return "<g class=\"malu-spark-slot" + (i === activeIdx ? " is-active" : "") + (st.violation ? " is-violation" : "") + "\" data-act=\"theatre-jump\" data-step-idx=\"" + i + "\" data-cx=\"" + cx.toFixed(1) + "\" data-cy=\"" + topY.toFixed(1) + "\" role=\"button\" tabindex=\"0\" aria-label=\"" + esc(aria) + "\"" + (i === activeIdx ? " aria-current=\"step\"" : "") + ">" +
          "<rect x=\"" + hitX.toFixed(1) + "\" y=\"0\" width=\"" + slotW.toFixed(1) + "\" height=\"" + H + "\" fill=\"transparent\"></rect>" +
          "<rect class=\"malu-spark-bar\" x=\"" + (cx - barW / 2).toFixed(1) + "\" y=\"" + topY.toFixed(1) + "\" width=\"" + barW.toFixed(1) + "\" height=\"" + barH.toFixed(1) + "\" rx=\"1.5\"></rect>" +
          (st.violation ? "<circle class=\"malu-spark-viol-dot\" cx=\"" + cx.toFixed(1) + "\" cy=\"3.5\" r=\"2.2\"></circle>" : "") +
          "</g>";
      }).join("");

      var activePair = pts[Math.max(0, Math.min(n - 1, activeIdx))].split(",");
      var metricLabel = maxLat > 0 ? ("单步延迟峰值 " + fmtMs(maxLat)) : "回合进度趋势";
      var curSt = steps[Math.max(0, Math.min(n - 1, activeIdx))];

      return "<div class=\"malu-theatre-spark-wrap\">" +
        "<svg class=\"malu-theatre-spark\" data-role=\"theatre-sparkline\" viewBox=\"0 0 " + W + " " + H + "\" role=\"group\" aria-label=\"回合延迟与进度轨迹，点击任意柱点跳转\">" +
        slotsHtml +
        "<polyline class=\"malu-spark-line\" fill=\"none\" points=\"" + pts.join(" ") + "\"></polyline>" +
        "<line class=\"malu-spark-cursor\" data-role=\"theatre-spark-cursor\" x1=\"" + activePair[0] + "\" y1=\"2\" x2=\"" + activePair[0] + "\" y2=\"" + (H - 2) + "\"></line>" +
        "<circle class=\"malu-spark-dot\" data-role=\"theatre-spark-dot\" cx=\"" + activePair[0] + "\" cy=\"" + activePair[1] + "\" r=\"3.8\"></circle>" +
        "</svg>" +
        "<div class=\"malu-theatre-spark-meta\">" +
        "<span>" + esc(metricLabel) + "</span>" +
        "<span class=\"malu-num\" data-role=\"theatre-spark-meta-active\">" +
          esc("T" + (activeIdx + 1) + " · " + (curSt && isFiniteNum(curSt.latency_ms) && curSt.latency_ms > 0 ? fmtMs(curSt.latency_ms) : "—") + (curSt && isFiniteNum(curSt.tokens) && curSt.tokens > 0 ? " · " + fmtInt(curSt.tokens) + " tok" : "")) +
        "</span></div></div>";
    }

    function requestReplay(row) {
      stopTheatrePlayback("");
      var uid = safeUid((row && (row.featured_match_uid || row.match_uid)) || "match");
      state.drawerUid = uid;
      state.drawerRow = row || null;
      state.drawerActor = "all";
      state.drawerCotOnly = false;
      state.drawerActiveIdx = 0;

      if (replayCache[uid]) {
        touchLru(uid, replayCache[uid]);
        state.drawerStatus = "ready";
        state.drawerReplay = replayCache[uid];
        state.drawerCacheHit = true;
        renderDrawer();
        return;
      }

      state.drawerStatus = "loading";
      state.drawerReplay = null;
      state.drawerCacheHit = false;
      renderDrawer();

      clearPending(uid);
      var script = document.createElement("script");
      var base = String(opts.replayBase || "data/replays/");
      if (base.slice(-1) !== "/") base += "/";
      script.src = base + encodeURIComponent(uid) + ".js";
      script.async = true;

      var settleFallback = function (reason) {
        if (destroyed) return;
        clearPending(uid);
        var fb = buildFallbackReplay(uid, row, data);
        if (reason) fb.headline = reason;
        touchLru(uid, fb);
        if (state.drawerOpen && state.drawerUid === uid) {
          state.drawerStatus = "ready";
          state.drawerReplay = fb;
          state.drawerCacheHit = false;
          renderDrawer();
        }
      };

      script.onerror = function () {
        settleFallback("离线分片 data/replays/" + uid + ".js 未就绪，已显示摘要回退轨迹。");
      };

      var timer = setTimeout(function () {
        settleFallback("回放分片加载超时（3000ms），已显示摘要回退轨迹。");
      }, REPLAY_TIMEOUT_MS);

      pendingJsonp[uid] = { script: script, timer: timer, row: row };
      (document.head || document.body).appendChild(script);
    }

    function openDrawer(row, triggerEl) {
      if (!state.drawerOpen) state.drawerReturnFocus = triggerEl || document.activeElement;
      state.drawerOpen = true;
      drawerEl.hidden = false;
      requestReplay(row);
      if (drawerFocusTimer !== null) clearTimeout(drawerFocusTimer);
      drawerFocusTimer = setTimeout(function () {
        drawerFocusTimer = null;
        if (!destroyed && state.drawerOpen) {
          var closeBtn = drawerEl.querySelector("[data-act='close-drawer']");
          if (closeBtn && typeof closeBtn.focus === "function") closeBtn.focus();
        }
      }, 0);
    }

    function closeDrawer() {
      stopTheatrePlayback("");
      if (drawerFocusTimer !== null) {
        clearTimeout(drawerFocusTimer);
        drawerFocusTimer = null;
      }
      if (!state.drawerOpen) return;
      state.drawerOpen = false;
      drawerEl.hidden = true;
      var back = state.drawerReturnFocus;
      state.drawerReturnFocus = null;
      if (back && typeof back.focus === "function" && document.contains(back)) {
        try { back.focus(); } catch (_) {}
      }
    }

    function toggleCommunity() {
      state.communityEnabled = !state.communityEnabled;
      if (!state.communityEnabled) {
        if (communityAbort) { try { communityAbort.abort(); } catch (_) {} communityAbort = null; }
        if (communityTimer) { clearTimeout(communityTimer); communityTimer = null; }
        state.communityState = "off";
        state.communityMsg = "";
        renderAll();
        return;
      }

      var proto = (root.location && root.location.protocol) || "";
      if (proto !== "http:" && proto !== "https:") {
        state.communityState = "offline";
        state.communityMsg = "当前为 file:// 离线模式，不发起网络请求（0 控制台报错）；启动本地 :8788 或部署站点后可加载社区健康叠加层。";
        renderAll();
        return;
      }

      if (typeof fetch !== "function") {
        state.communityState = "error";
        state.communityMsg = "当前环境不支持 fetch，跳过社区健康叠加层。";
        renderAll();
        return;
      }

      var apiBase = String(opts.apiBase || "").replace(/\/+$/, "");
      var url = apiBase + "/api/public/community-summary";
      state.communityState = "loading";
      state.communityMsg = "正在按需拉取 /api/public/community-summary …";
      renderAll();

      communityAbort = typeof AbortController === "function" ? new AbortController() : null;
      communityTimer = setTimeout(function () {
        if (communityAbort) { try { communityAbort.abort(); } catch (_) {} }
      }, COMMUNITY_TIMEOUT_MS);

      fetch(url, communityAbort ? { signal: communityAbort.signal, cache: "no-store" } : { cache: "no-store" })
        .then(function (resp) {
          if (!resp.ok) throw new Error("HTTP " + resp.status);
          return resp.json();
        })
        .then(function (json) {
          if (destroyed || !state.communityEnabled) return;
          if (communityTimer) { clearTimeout(communityTimer); communityTimer = null; }
          state.communityData = json && typeof json === "object" ? json : null;
          state.communityState = "ready";
          state.communityMsg = "已叠加 Tier-2 社区健康快照。";
          renderAll();
        })
        .catch(function (err) {
          if (destroyed || !state.communityEnabled) return;
          if (communityTimer) { clearTimeout(communityTimer); communityTimer = null; }
          var reason = err && err.name === "AbortError" ? "请求超时（3500ms）" : String((err && err.message) || "离线");
          state.communityState = "error";
          state.communityMsg = "社区接口暂不可用（" + sanitizeText(reason) + "），未显示虚构数据。";
          renderAll();
        });
    }

    function drawMiniRadarCanvas(canvas, row) {
      if (!canvas || !canvas.getContext) return;
      var box = canvas.parentElement;
      var w = Math.max(180, (box && box.clientWidth) || 280);
      var h = Math.max(180, (box && box.clientHeight) || 220);
      var dpr = Math.min(2, root.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      var ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      var dark = state.theme === "dark";
      var muted = dark ? "#9CA3AF" : "#646669";
      var grid = dark ? "#2A313D" : "#E5E7EB";
      var accent = dark ? "#60A5FA" : "#2563EB";
      var accentFill = dark ? "rgba(96,165,250,0.22)" : "rgba(37,99,235,0.16)";
      var medianStroke = dark ? "#A78BFA" : "#7C3AED";

      var cx = w / 2;
      var cy = h / 2;
      var r = Math.min(w, h) * 0.34;
      var dims = data.dimensions;

      // Grid rings
      [0.33, 0.66, 1.0].forEach(function (frac) {
        ctx.beginPath();
        for (var i = 0; i < 6; i++) {
          var a = -Math.PI / 2 + (Math.PI * 2 * i) / 6;
          var px = cx + Math.cos(a) * r * frac;
          var py = cy + Math.sin(a) * r * frac;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.strokeStyle = grid;
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      // Axes & labels (skip text labels when acting as invisible backing behind M1 SVG hex scope)
      var isHexBacking = Boolean(box && box.parentElement && box.parentElement.classList.contains("has-hex-scope"));
      ctx.font = "11px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (var i = 0; i < 6; i++) {
        var ang = -Math.PI / 2 + (Math.PI * 2 * i) / 6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
        ctx.strokeStyle = grid;
        ctx.stroke();

        if (!isHexBacking) {
          var lx = cx + Math.cos(ang) * (r + 22);
          var ly = cy + Math.sin(ang) * (r + 16);
          ctx.fillStyle = muted;
          ctx.fillText(dims[i].short_zh, lx, ly);
        }
      }

      // Dataset median reference polygon
      ctx.beginPath();
      for (var j = 0; j < 6; j++) {
        var dId = dims[j].id;
        var vals = data.leaderboard.map(function (m) { return num(m.dimension_scores[dId] && m.dimension_scores[dId].score, 0); }).filter(function (v) { return v > 0; }).sort(function (a, b) { return a - b; });
        var med = vals.length ? vals[Math.floor(vals.length / 2)] : 50;
        var ma = -Math.PI / 2 + (Math.PI * 2 * j) / 6;
        var mr = Math.max(0.06, Math.min(1, med / 100)) * r;
        var mx = cx + Math.cos(ma) * mr;
        var my = cy + Math.sin(ma) * mr;
        if (j === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
      }
      ctx.closePath();
      ctx.strokeStyle = medianStroke;
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.setLineDash([]);

      if (!row) return;
      // Selected model polygon
      ctx.beginPath();
      for (var k = 0; k < 6; k++) {
        var sc = num(row.dimension_scores[dims[k].id] && row.dimension_scores[dims[k].id].score, 0);
        var sa = -Math.PI / 2 + (Math.PI * 2 * k) / 6;
        var sr = Math.max(0.04, Math.min(1, sc / 100)) * r;
        var sx = cx + Math.cos(sa) * sr;
        var sy = cy + Math.sin(sa) * sr;
        if (k === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.fillStyle = accentFill;
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.stroke();

      for (var p = 0; p < 6; p++) {
        var psc = num(row.dimension_scores[dims[p].id] && row.dimension_scores[dims[p].id].score, 0);
        var pa = -Math.PI / 2 + (Math.PI * 2 * p) / 6;
        var pr = Math.max(0.04, Math.min(1, psc / 100)) * r;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(pa) * pr, cy + Math.sin(pa) * pr, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = psc > 0 ? accent : muted;
        ctx.fill();
      }
    }

    function drawRuleHistoryCanvas(canvas) {
      if (!canvas || !canvas.getContext) return;
      var box = canvas.parentElement;
      var w = Math.max(260, (box && box.clientWidth) || 640);
      var h = Math.max(180, (box && box.clientHeight) || 240);
      var dpr = Math.min(2, root.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      var ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      var hist = data.rule_history || [];
      if (!hist.length) return;
      var dark = state.theme === "dark";
      var bg = dark ? "#0B0D10" : "#FFFFFF";
      var grid = dark ? "#2A313D" : "#E5E7EB";
      var muted = dark ? "#9CA3AF" : "#646669";
      var blue = dark ? "#60A5FA" : "#2563EB";
      var violet = dark ? "#A78BFA" : "#7C3AED";
      var amber = dark ? "#FBBF24" : "#B45309";

      var pad = { top: 26, right: 24, bottom: 42, left: 52 };
      var pw = Math.max(80, w - pad.left - pad.right);
      var ph = Math.max(60, h - pad.top - pad.bottom);

      var allVals = [];
      hist.forEach(function (pt) {
        if (isFiniteNum(pt.elo_median)) allVals.push(pt.elo_median);
        if (isFiniteNum(pt.top1_elo)) allVals.push(pt.top1_elo);
      });
      var yMin = Math.floor((Math.min.apply(null, allVals) - 40) / 50) * 50;
      var yMax = Math.ceil((Math.max.apply(null, allVals) + 40) / 50) * 50;
      if (yMax <= yMin) yMax = yMin + 200;

      var xAt = function (i) { return hist.length === 1 ? pad.left + pw / 2 : pad.left + (pw * i) / (hist.length - 1); };
      var yAt = function (v) { return pad.top + ph - ((v - yMin) / (yMax - yMin)) * ph; };

      ctx.strokeStyle = grid;
      ctx.lineWidth = 1;
      ctx.font = "11px -apple-system, sans-serif";
      ctx.fillStyle = muted;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (var t = 0; t <= 3; t++) {
        var val = yMin + ((yMax - yMin) * t) / 3;
        var gy = yAt(val);
        ctx.beginPath(); ctx.moveTo(pad.left, gy); ctx.lineTo(w - pad.right, gy); ctx.stroke();
        ctx.fillText(Math.round(val).toString(), pad.left - 8, gy);
      }

      // Draw Top-1 & Median lines
      var drawSeries = function (key, color, dash) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.setLineDash(dash || []);
        ctx.beginPath();
        hist.forEach(function (pt, idx) {
          var vx = xAt(idx);
          var vy = yAt(num(pt[key], yMin));
          if (idx === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
        });
        ctx.stroke();
        ctx.restore();
      };
      drawSeries("top1_elo", blue, []);
      drawSeries("elo_median", violet, [4, 3]);

      // Hollow-dot markers (○) for rule_semver changes!
      ctx.textAlign = "center";
      hist.forEach(function (pt, idx) {
        var vx = xAt(idx);
        var vyMed = yAt(num(pt.elo_median, yMin));
        var vyTop = yAt(num(pt.top1_elo, yMin));
        var isChange = Boolean(pt.is_rule_change || pt.hollow_dot);

        [vyTop, vyMed].forEach(function (vy, si) {
          ctx.beginPath();
          ctx.arc(vx, vy, isChange ? 5.2 : 3.2, 0, Math.PI * 2);
          if (isChange) {
            ctx.fillStyle = bg;
            ctx.fill();
            ctx.strokeStyle = si === 0 ? amber : violet;
            ctx.lineWidth = 2.2;
            ctx.stroke();
          } else {
            ctx.fillStyle = si === 0 ? blue : violet;
            ctx.fill();
          }
        });

        ctx.fillStyle = isChange ? amber : muted;
        ctx.font = (isChange ? "600 " : "") + "10.5px ui-monospace, Menlo, monospace";
        ctx.fillText((isChange ? "○ v" : "v") + String(pt.rule_semver || "").replace(/^v/, ""), vx, h - 22);
        ctx.fillStyle = muted;
        ctx.font = "10px -apple-system, sans-serif";
        ctx.fillText(String(pt.date || "").slice(5), vx, h - 8);
      });

      ctx.textAlign = "left";
      ctx.font = "11px -apple-system, sans-serif";
      ctx.fillStyle = blue; ctx.fillText("— Top-1 Elo", pad.left, 12);
      ctx.fillStyle = violet; ctx.fillText("--- 中位 Elo", pad.left + 84, 12);
      ctx.fillStyle = amber; ctx.fillText("○ rule_semver 规则变更", pad.left + 168, 12);
    }

    function drawFallbackParetoCanvas(canvas, viewKey) {
      if (!canvas || !canvas.getContext) return;
      var box = canvas.parentElement;
      var w = Math.max(260, (box && box.clientWidth) || 640);
      var h = Math.max(220, (box && box.clientHeight) || 260);
      var dpr = Math.min(2, root.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      var ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      var pts = data.leaderboard.map(function (m) {
        var c = num(m.estimated_cost_usd, 0.01);
        var ms = num(m.avg_latency_ms, 8000);
        var x = viewKey === "time" ? ms : (viewKey === "cost_x_time2" ? c * Math.pow(ms / 1000, 2) : c);
        return { m: m, x: Math.max(0.0001, x), y: m.elo };
      });
      if (!pts.length) return;

      var dark = state.theme === "dark";
      var grid = dark ? "#2A313D" : "#E5E7EB";
      var muted = dark ? "#9CA3AF" : "#646669";
      var blue = dark ? "#60A5FA" : "#2563EB";
      var amber = dark ? "#FBBF24" : "#B45309";
      var bg = dark ? "#0B0D10" : "#FFFFFF";

      var pad = { top: 20, right: 26, bottom: 36, left: 52 };
      var pw = Math.max(80, w - pad.left - pad.right);
      var ph = Math.max(60, h - pad.top - pad.bottom);

      var xs = pts.map(function (p) { return Math.log10(p.x); });
      var ys = pts.map(function (p) { return p.y; });
      var xMin = Math.min.apply(null, xs) - 0.15;
      var xMax = Math.max.apply(null, xs) + 0.15;
      var yMin = Math.min.apply(null, ys) - 40;
      var yMax = Math.max.apply(null, ys) + 40;
      if (xMax <= xMin) xMax = xMin + 1;
      if (yMax <= yMin) yMax = yMin + 100;

      var mapX = function (v) { return pad.left + ((Math.log10(v) - xMin) / (xMax - xMin)) * pw; };
      var mapY = function (v) { return pad.top + ph - ((v - yMin) / (yMax - yMin)) * ph; };

      ctx.strokeStyle = grid; ctx.lineWidth = 1;
      for (var t = 0; t <= 3; t++) {
        var gy = pad.top + (ph * t) / 3;
        ctx.beginPath(); ctx.moveTo(pad.left, gy); ctx.lineTo(w - pad.right, gy); ctx.stroke();
        ctx.fillStyle = muted; ctx.font = "11px -apple-system, sans-serif"; ctx.textAlign = "right";
        ctx.fillText(Math.round(yMax - ((yMax - yMin) * t) / 3).toString(), pad.left - 8, gy + 4);
      }

      var sorted = pts.slice().sort(function (a, b) { return a.x - b.x || b.y - a.y; });
      var bestY = -Infinity;
      var front = [];
      sorted.forEach(function (p) {
        if (p.y > bestY) { p.front = true; bestY = p.y; front.push(p); }
      });

      if (front.length) {
        ctx.strokeStyle = blue; ctx.lineWidth = 1.8; ctx.beginPath();
        front.forEach(function (p, i) {
          var fx = mapX(p.x), fy = mapY(p.y);
          if (i === 0) ctx.moveTo(fx, fy);
          else { ctx.lineTo(fx, mapY(front[i - 1].y)); ctx.lineTo(fx, fy); }
        });
        ctx.lineTo(w - pad.right, mapY(front[front.length - 1].y));
        ctx.stroke();
      }

      pts.forEach(function (p) {
        var px = mapX(p.x), py = mapY(p.y);
        p.px = px;
        p.py = py;
        ctx.beginPath(); ctx.arc(px, py, p.front ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = p.m.honesty.code === "VERIFIED" ? blue : bg;
        ctx.fill();
        ctx.strokeStyle = p.front ? blue : amber;
        ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = muted; ctx.font = "10.5px -apple-system, sans-serif"; ctx.textAlign = "left";
        ctx.fillText(p.m.model_id, Math.min(w - pad.right - 68, px + 8), py + 3);
      });

      paretoHitPoints = pts;
      ctx.fillStyle = muted; ctx.font = "10.5px -apple-system, sans-serif"; ctx.textAlign = "left";
      ctx.fillText("— 前沿  ● 已定级  ○ 小样本/未定级", pad.left, 11);
      ctx.save();
      ctx.translate(14, pad.top + ph / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center";
      ctx.fillText("Elo", 0, 0);
      ctx.restore();
      ctx.fillStyle = muted; ctx.font = "11px -apple-system, sans-serif"; ctx.textAlign = "center";
      var label = viewKey === "time" ? "延迟 ms (对数)" : (viewKey === "cost_x_time2" ? "Cost × Time² (对数)" : "估算成本 USD (对数)");
      ctx.fillText(label, pad.left + pw / 2, h - 10);
      ctx.font = "10px ui-monospace, Menlo, monospace";
      [0, 0.5, 1].forEach(function (frac) {
        var tx = pad.left + pw * frac;
        var val = Math.pow(10, xMin + (xMax - xMin) * frac);
        var txt = viewKey === "time" ? (val >= 1000 ? (val / 1000).toFixed(1) + "s" : Math.round(val) + "ms") : (viewKey === "cost" ? fmtCost(val) : val.toFixed(2));
        ctx.fillText(txt, tx, h - 24);
      });
    }

    function syncAllCanvases() {
      if (destroyed) return;
      var mini = mainWrap.querySelector("canvas[data-canvas='mini-radar']");
      if (mini) {
        var sel = null;
        for (var i = 0; i < data.leaderboard.length; i++) {
          if (data.leaderboard[i].model_id === state.selectedModelId) { sel = data.leaderboard[i]; break; }
        }
        drawMiniRadarCanvas(mini, sel || data.leaderboard[0]);
      }
      var ruleCv = mainWrap.querySelector("canvas[data-canvas='rule-history']");
      if (ruleCv) drawRuleHistoryCanvas(ruleCv);
      var parCv = mainWrap.querySelector("canvas[data-canvas='pareto-fallback']");
      if (parCv) drawFallbackParetoCanvas(parCv, state.paretoView);
    }

    function honestyBadgeHtml(honesty) {
      var cls = honesty.tone === "blue" ? "malu-badge-blue" : (honesty.tone === "amber" ? "malu-badge-amber" : "malu-badge-slate");
      return "<span class=\"malu-badge " + cls + "\">" + esc(honesty.sym) + " " + esc(honesty.code) + " · " + esc(honesty.zh) + "</span>";
    }

    function renderFreeStackStrip() {
      var fss = data.free_stack_status || {};
      var agyRaw = fss.live_agy || fss.agy_subscription || fss.ultra;
      var agyLabel = typeof agyRaw === "string" ? agyRaw : ((agyRaw && agyRaw.label) || "live-agy Ultra ($0 API)");
      if (!/agy|ultra/i.test(agyLabel)) agyLabel = "live-agy Ultra: " + agyLabel;
      var magpieRaw = fss.magpie || fss.local_magpie;
      var magpieLabel = typeof magpieRaw === "string" ? magpieRaw : ((magpieRaw && magpieRaw.label) || "Magpie 本地网关");
      if (!/magpie/i.test(magpieLabel)) magpieLabel = "Magpie: " + magpieLabel;
      var edgeRaw = fss.edge || fss.cloudflare_edge;
      var edgeLabel = typeof edgeRaw === "string" ? edgeRaw : ((edgeRaw && edgeRaw.label) || "Zero-KV Edge (D1)");
      if (!/edge|zero-kv|d1/i.test(edgeLabel)) edgeLabel = "Zero-KV Edge: " + edgeLabel;
      var kvCount = (edgeRaw && isFiniteNum(edgeRaw.kv_bindings)) ? edgeRaw.kv_bindings : (isFiniteNum(fss.kv_bindings) ? fss.kv_bindings : 0);
      var costNum = isFiniteNum(fss.api_cost_usd) ? fss.api_cost_usd : 0;
      var costLabel = costNum === 0 ? "$0 API" : ("$" + costNum.toFixed(4) + " API");

      var html = "<div class=\"malu-free-strip\" role=\"region\" aria-label=\"免费透明栈与来源状态\">" +
        "<div class=\"malu-free-items\">" +
        "<span class=\"malu-chip\"><span class=\"malu-dot malu-dot-blue\"></span><strong class=\"malu-num\">" + esc(costLabel) + "</strong> · " + esc(sanitizeText(agyLabel)) + "</span>" +
        "<span class=\"malu-chip\"><span class=\"malu-dot malu-dot-violet\"></span>" + esc(sanitizeText(magpieLabel)) + "</span>" +
        "<span class=\"malu-chip\"><span class=\"malu-dot malu-dot-amber\"></span>" + esc(sanitizeText(edgeLabel)) + " (KV=" + kvCount + ")</span>" +
        "<span class=\"malu-badge malu-badge-slate\">" + esc(data.sourceLabel) + " · v" + esc(data.rule_semver) + "</span>" +
        "</div>" +
        "<div class=\"malu-strip-actions\">" +
        "<button type=\"button\" class=\"malu-btn malu-fx-btn" + (state.fxEnabled ? " is-active" : "") + "\" data-act=\"toggle-fx\" aria-pressed=\"" + String(state.fxEnabled) + "\">" +
        "<span class=\"malu-dot " + (state.fxEnabled ? "malu-dot-violet" : "malu-dot-muted") + "\"></span>" +
        "动效: " + (state.fxEnabled ? "开" : "关") +
        "</button>" +
        "<button type=\"button\" class=\"malu-btn" + (state.communityEnabled ? " is-active" : "") + "\" data-act=\"toggle-community\" aria-pressed=\"" + String(state.communityEnabled) + "\">" +
        "<span class=\"malu-dot " + (state.communityEnabled ? "malu-dot-blue" : "malu-dot-muted") + "\"></span>" +
        "社区健康叠加: " + (state.communityEnabled ? "开" : "关") +
        "</button></div></div>";

      if (state.communityEnabled) {
        var detail = "";
        if (state.communityState === "ready" && state.communityData) {
          var cd = state.communityData;
          detail = " · 投票=" + fmtInt(cd.total_votes || cd.votes) + " · 活跃节点=" + fmtInt(cd.active_nodes || cd.nodes);
        }
        html += "<div class=\"malu-community-banner\" role=\"status\">" +
          "<span class=\"malu-badge " + (state.communityState === "ready" ? "malu-badge-blue" : "malu-badge-amber") + "\">Tier-2</span>" +
          "<span>" + esc(state.communityMsg) + esc(detail) + "</span></div>";
      }
      return html;
    }

    function renderStageView() {
      var q = state.search.trim().toLowerCase();
      var verifiedCount = data.leaderboard.filter(function (m) { return m.honesty.code === "VERIFIED"; }).length;
      var smallCount = data.leaderboard.filter(function (m) { return m.honesty.code === "SMALL_SAMPLE"; }).length;
      var unratedCount = data.leaderboard.filter(function (m) { return m.honesty.code === "UNRATED"; }).length;

      var toolbar = "<div class=\"malu-toolbar\">" +
        "<div class=\"malu-tool-group\" role=\"group\" aria-label=\"赛道切换\">" +
        "<button type=\"button\" class=\"malu-btn\" data-act=\"set-track\" data-track=\"track_a\" aria-pressed=\"" + String(state.track === "track_a") + "\">Track A · 对抗 (1v1 / ffa_k / team_kvk)</button>" +
        "<button type=\"button\" class=\"malu-btn\" data-act=\"set-track\" data-track=\"track_b\" aria-pressed=\"" + String(state.track === "track_b") + "\">Track B · 跨框架 / 环境 (solo_env / coop_pve)</button>" +
        "</div>" +
        "<div class=\"malu-search-wrap\">" +
        "<label class=\"malu-sr-only\" for=\"maluSearchInput\">筛选模型或厂商</label>" +
        "<span class=\"malu-search-icon\" aria-hidden=\"true\">⌕</span>" +
        "<input id=\"maluSearchInput\" class=\"malu-search\" type=\"search\" value=\"" + esc(state.search) + "\" placeholder=\"筛选模型或厂商\" aria-label=\"筛选模型或厂商\" data-role=\"search\">" +
        "</div></div>";

      var honestyBar = "";
      var tableHtml = "";

      if (state.track === "track_a") {
        var matching = data.leaderboard.filter(function (m) {
          if (!q) return true;
          return m.model_id.toLowerCase().indexOf(q) !== -1 || m.provider.toLowerCase().indexOf(q) !== -1;
        });
        var visible = matching.filter(function (m) {
          if (state.honestyExpanded || q) return true;
          if (verifiedCount >= 3) return m.honesty.code === "VERIFIED";
          return m.honesty.code !== "UNRATED";
        });
        var hiddenCount = Math.max(0, matching.length - visible.length);

        honestyBar = "<div class=\"malu-honesty-bar\" data-honesty-expanded=\"" + String(state.honestyExpanded) + "\">" +
          "<span>诚实定级默认折叠：已定级 <strong class=\"malu-num\">" + verifiedCount + "</strong> · 小样本 <strong class=\"malu-num\">" + smallCount + "</strong> · 未定级 <strong class=\"malu-num\">" + unratedCount + "</strong>" +
          (hiddenCount > 0 ? "（已隐藏 " + hiddenCount + " 条未达标席位）" : "") + "</span>" +
          "<button type=\"button\" class=\"malu-btn\" data-act=\"toggle-honesty\" aria-expanded=\"" + String(state.honestyExpanded) + "\">" +
          (state.honestyExpanded ? "收起诚实定级徽章与小样本" : "展开诚实定级徽章与全部席位 (" + (smallCount + unratedCount) + ")") +
          "</button></div>";

        if (state.honestyExpanded) {
          honestyBar += "<div class=\"malu-honesty-detail\">" +
            "<strong>门禁阈值：</strong>VERIFIED 需 <code>N ≥ 25</code> 且 <code>RD ≤ 65</code>；SMALL_SAMPLE 为 <code>10 ≤ N</code> 但未满足 RD/场次双门槛；UNRATED 为 <code>N &lt; 10</code>。" +
            " 单游戏权重封顶 <code>25%</code>，<code>solo_env</code> 与 <code>coop_pve</code> 已剥离至 Track B。" +
            "</div>";
        }

        var rowsHtml = visible.map(function (m) {
          var isSel = state.selectedModelId === m.model_id;
          return "<tr class=\"malu-row" + (isSel ? " is-selected" : "") + "\" data-act=\"open-model\" data-model=\"" + esc(m.model_id) + "\" tabindex=\"0\" aria-label=\"" + esc(m.model_id) + " Elo " + fmtElo(m.elo) + "，点击打开回放抽屉\">" +
            "<td class=\"malu-num\">#" + m.rank + "</td>" +
            "<td><button type=\"button\" class=\"malu-row-btn\" data-act=\"open-model\" data-model=\"" + esc(m.model_id) + "\">" +
              "<div><div class=\"malu-model-name\">" + esc(m.model_id) + (m.pareto_optimal ? " <span class=\"malu-badge malu-badge-violet\">前沿</span>" : "") + "</div>" +
              "<div class=\"malu-model-sub\">" + esc(m.provider) + " · N=" + m.matches_played + (state.honestyExpanded ? " · RD " + m.rd.toFixed(1) : "") + "</div></div>" +
            "</button></td>" +
            "<td><button type=\"button\" class=\"malu-score-btn malu-num\" data-act=\"open-model\" data-model=\"" + esc(m.model_id) + "\" title=\"点击打开回放与 CoT OS\">" + fmtElo(m.elo) + "</button>" +
              (state.honestyExpanded ? "<div style=\"margin-top:3px\">" + honestyBadgeHtml(m.honesty) + "</div>" : "") + "</td>" +
            "<td class=\"malu-row-spark-cell\">" + renderRowSparklineHtml(m) + "</td>" +
            "<td class=\"malu-num\">" + fmtPct(m.win_rate) + "</td>" +
            "<td class=\"malu-num\">" + fmtPct(m.violation_rate) + "</td>" +
            "<td><button type=\"button\" class=\"malu-score-btn malu-num\" data-act=\"open-model\" data-model=\"" + esc(m.model_id) + "\">" + (m.normalized_score ? m.normalized_score.toFixed(1) : "—") + "</button></td>" +
            "<td class=\"malu-num\"><div>" + fmtCost(m.estimated_cost_usd) + "</div><div class=\"malu-lat-line\">" + renderSpeedLedHtml(m.avg_latency_ms) + "</div></td>" +
            "<td><button type=\"button\" class=\"malu-btn\" data-act=\"open-model\" data-model=\"" + esc(m.model_id) + "\">回放</button></td>" +
            "</tr>";
        }).join("");

        tableHtml = "<div class=\"malu-table-scroll\"><table class=\"malu-table\"><thead><tr>" +
          "<th>排名</th><th>模型 / 厂商</th><th>Elo</th><th>近期走势</th><th>胜率</th><th>违规率</th><th>6维均分</th><th>成本 / 延迟</th><th>操作</th>" +
          "</tr></thead><tbody>" + (rowsHtml || "<tr><td colspan=\"9\" class=\"malu-note\">无匹配模型，请清除筛选词或展开全部席位。</td></tr>") + "</tbody></table></div>";
      } else {
        var chRows = data.cross_harness_leaderboard.filter(function (c) {
          if (!q) return true;
          return c.display_name.toLowerCase().indexOf(q) !== -1 || c.topology.toLowerCase().indexOf(q) !== -1;
        });
        honestyBar = "<div class=\"malu-honesty-bar\"><span>Track B 展示跨框架（cross-harness）及非对抗拓扑（<code>solo_env</code> / <code>coop_pve</code>），<strong>不计入 Track A PvP RD</strong>。</span></div>";
        tableHtml = "<div class=\"malu-table-scroll\"><table class=\"malu-table\"><thead><tr>" +
          "<th>#</th><th>框架 · 模型</th><th>拓扑</th><th>Elo</th><th>胜率</th><th>Token/局</th><th>操作</th>" +
          "</tr></thead><tbody>" +
          chRows.map(function (c) {
            var badgeTone = c.topology === "cross-harness" ? "malu-badge-blue" : (c.topology === "coop_pve" ? "malu-badge-violet" : "malu-badge-amber");
            return "<tr class=\"malu-row\" data-act=\"open-ch\" data-entry=\"" + esc(c.entry_id) + "\" tabindex=\"0\">" +
              "<td class=\"malu-num\">#" + c.rank + "</td>" +
              "<td><div class=\"malu-model-name\">" + esc(c.display_name) + "</div>" + (c.note ? "<div class=\"malu-model-sub\">" + esc(c.note) + "</div>" : "") + "</td>" +
              "<td><span class=\"malu-badge " + badgeTone + "\">" + esc(c.topology) + "</span></td>" +
              "<td><button type=\"button\" class=\"malu-score-btn malu-num\" data-act=\"open-ch\" data-entry=\"" + esc(c.entry_id) + "\">" + fmtElo(c.elo) + "</button></td>" +
              "<td class=\"malu-num\">" + fmtPct(c.win_rate) + "</td>" +
              "<td class=\"malu-num\">" + fmtInt(c.avg_tokens_per_match) + "</td>" +
              "<td><button type=\"button\" class=\"malu-btn\" data-act=\"open-ch\" data-entry=\"" + esc(c.entry_id) + "\">回放</button></td>" +
              "</tr>";
          }).join("") +
          "</tbody></table></div>";
      }

      var selModel = data.leaderboard[0] || null;
      for (var i = 0; i < data.leaderboard.length; i++) {
        if (data.leaderboard[i].model_id === state.selectedModelId) { selModel = data.leaderboard[i]; break; }
      }
      var barsHtml = data.dimensions.map(function (d, idx) {
        var sc = selModel && selModel.dimension_scores[d.id] ? num(selModel.dimension_scores[d.id].score, 0) : 0;
        return "<div class=\"malu-bar-row\" data-dim=\"" + esc(d.id) + "\" data-dim-idx=\"" + idx + "\" tabindex=\"0\" role=\"button\" aria-label=\"" + esc(d.name_zh + " " + (sc > 0 ? sc.toFixed(0) + " 分" : "暂无数据")) + "\">" +
          "<span>" + esc(d.short_zh) + "</span>" +
          "<div class=\"malu-bar-track\"><div class=\"malu-bar-fill\" style=\"width:" + Math.max(0, Math.min(100, sc)).toFixed(1) + "%\"></div></div>" +
          "<span class=\"malu-num\" style=\"text-align:right\">" + (sc > 0 ? sc.toFixed(0) : "—") + "</span></div>";
      }).join("");

      var powerPanel = "<aside class=\"malu-power-panel\" aria-label=\"ARENA POWER 六维预览\">" +
        "<div class=\"malu-power-head\"><h3>ARENA POWER · " + esc(selModel ? selModel.model_id : "—") + "</h3>" +
        "<span class=\"malu-badge malu-badge-violet malu-num\">" + (selModel ? "Elo " + fmtElo(selModel.elo) : "虚线=中位") + "</span></div>" +
        "<div class=\"malu-note\" style=\"margin-top:-6px\">蓝实线=当前模型 · 紫虚线=榜单中位 · 悬停维度联动高亮</div>" +
        "<div class=\"malu-radar-stage\">" +
          "<div class=\"malu-hex-host\" data-role=\"hex-scope-host\" hidden></div>" +
          "<div class=\"malu-canvas-box\"><canvas data-canvas=\"mini-radar\" aria-label=\"六维雷达图\"></canvas></div>" +
        "</div>" +
        "<div class=\"malu-bars\">" + barsHtml + "</div>" +
        "<div style=\"display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between;\">" +
        "<button type=\"button\" class=\"malu-btn malu-btn-cta\" data-act=\"open-selected\">查看回放与 CoT</button>" +
        "<button type=\"button\" class=\"malu-btn\" data-act=\"set-mode\" data-mode=\"radar\">Radar 深挖 →</button>" +
        "</div></aside>";

      return toolbar + honestyBar + "<div class=\"malu-stage-grid\">" + tableHtml + powerPanel + "</div>";
    }

    function renderRadarView() {
      var subtabs = "<div class=\"malu-subtabs\" role=\"tablist\" aria-label=\"Radar 开发者子视图\">" +
        "<button type=\"button\" role=\"tab\" class=\"malu-btn malu-btn-tab" + (state.tab === "standings" ? " is-active" : "") + "\" data-act=\"set-tab\" data-tab=\"standings\" aria-selected=\"" + String(state.tab === "standings") + "\">Standings · RD / 95% CI / 规则演进</button>" +
        "<button type=\"button\" role=\"tab\" class=\"malu-btn malu-btn-tab" + (state.tab === "pareto" ? " is-active" : "") + "\" data-act=\"set-tab\" data-tab=\"pareto\" aria-selected=\"" + String(state.tab === "pareto") + "\">Pareto · 3视图前沿与双时钟</button>" +
        "<button type=\"button\" role=\"tab\" class=\"malu-btn malu-btn-tab" + (state.tab === "iq" ? " is-active" : "") + "\" data-act=\"set-tab\" data-tab=\"iq\" aria-selected=\"" + String(state.tab === "iq") + "\">IQ · 每日健康与退化矩阵</button>" +
        "</div>";

      if (state.tab === "standings") {
        var q = state.search.trim().toLowerCase();
        var filtered = data.leaderboard.filter(function (m) {
          if (state.radarHonestyFilter !== "all" && m.honesty.code !== state.radarHonestyFilter) return false;
          if (!q) return true;
          return m.model_id.toLowerCase().indexOf(q) !== -1 || m.provider.toLowerCase().indexOf(q) !== -1;
        });
        var minCi = 1200, maxCi = 2200;
        filtered.forEach(function (m) {
          if (m.ci_low < minCi) minCi = m.ci_low;
          if (m.ci_high > maxCi) maxCi = m.ci_high;
        });
        var span = Math.max(200, maxCi - minCi);

        var filterBar = "<div class=\"malu-toolbar\">" +
          "<div class=\"malu-tool-group\" role=\"group\" aria-label=\"诚实定级筛选\">" +
          [["all", "全部"], ["VERIFIED", "● VERIFIED"], ["SMALL_SAMPLE", "▲ SMALL_SAMPLE"], ["UNRATED", "○ UNRATED"]].map(function (it) {
            return "<button type=\"button\" class=\"malu-btn\" data-act=\"set-radar-filter\" data-filter=\"" + it[0] + "\" aria-pressed=\"" + String(state.radarHonestyFilter === it[0]) + "\">" + it[1] + "</button>";
          }).join("") +
          "</div>" +
          "<div class=\"malu-search-wrap\">" +
          "<label class=\"malu-sr-only\" for=\"maluRadarSearch\">筛选开发者榜单模型</label>" +
          "<span class=\"malu-search-icon\" aria-hidden=\"true\">⌕</span>" +
          "<input id=\"maluRadarSearch\" class=\"malu-search\" type=\"search\" value=\"" + esc(state.search) + "\" placeholder=\"筛选模型或厂商\" aria-label=\"筛选模型或厂商\" data-role=\"search\">" +
          "</div></div>";

        var rows = filtered.map(function (m) {
          var lPct = Math.max(0, Math.min(100, ((m.ci_low - minCi) / span) * 100));
          var rPct = Math.max(lPct + 2, Math.min(100, ((m.ci_high - minCi) / span) * 100));
          var ePct = Math.max(0, Math.min(100, ((m.elo - minCi) / span) * 100));
          return "<tr class=\"malu-row\" data-act=\"open-model\" data-model=\"" + esc(m.model_id) + "\" tabindex=\"0\">" +
            "<td class=\"malu-num\">#" + m.rank + "</td>" +
            "<td><div class=\"malu-model-name\">" + esc(m.model_id) + "</div><div class=\"malu-model-sub\">" + esc(m.provider) + " · N=" + m.matches_played + "</div></td>" +
            "<td>" + honestyBadgeHtml(m.honesty) + "</td>" +
            "<td class=\"malu-num\"><strong>" + fmtElo(m.elo) + "</strong><div class=\"malu-model-sub\">μ−3σ " + m.conservative_rating.toFixed(2) + "</div></td>" +
            "<td class=\"malu-num\">±" + m.rd.toFixed(1) + "</td>" +
            "<td><div class=\"malu-ci-wrap\"><div class=\"malu-ci-track\"><div class=\"malu-ci-range\" style=\"left:" + lPct.toFixed(1) + "%;width:" + (rPct - lPct).toFixed(1) + "%\"></div><div class=\"malu-ci-dot\" style=\"left:" + ePct.toFixed(1) + "%\"></div></div><div class=\"malu-ci-text malu-num\">[" + Math.round(m.ci_low) + ", " + Math.round(m.ci_high) + "]</div></div></td>" +
            "<td class=\"malu-num\">" + fmtPct(m.violation_rate) + "</td>" +
            "<td class=\"malu-num\"><div>" + fmtCost(m.estimated_cost_usd) + "</div><div class=\"malu-lat-line\">" + renderSpeedLedHtml(m.avg_latency_ms) + "</div></td>" +
            "<td><button type=\"button\" class=\"malu-btn\" data-act=\"open-model\" data-model=\"" + esc(m.model_id) + "\">回放</button></td>" +
            "</tr>";
        }).join("");

        return subtabs +
          "<div class=\"malu-section-block\">" + filterBar +
          "<div class=\"malu-table-scroll\"><table class=\"malu-table\"><thead><tr>" +
          "<th>#</th><th>模型 / 厂商</th><th>诚实定级</th><th>Elo / μ−3σ</th><th>Glicko-2 RD</th><th>Bootstrap 95% CI</th><th>违规率</th><th>成本 / 延迟</th><th>操作</th>" +
          "</tr></thead><tbody>" + (rows || "<tr><td colspan=\"9\" class=\"malu-note\">当前筛选下无匹配模型。</td></tr>") + "</tbody></table></div>" +
          "<div class=\"malu-section-head\" style=\"margin-top:6px\"><h3>rule_semver 演进曲线（空心圆 ○ 标记规则变更）</h3><span class=\"malu-note\">当前生效 v" + esc(data.rule_semver) + " · 单局权重封顶 25% · 合作权重封顶 10%</span></div>" +
          "<div class=\"malu-canvas-box-wide\"><canvas data-canvas=\"rule-history\" aria-label=\"rule_semver 规则演进曲线\"></canvas></div>" +
          "</div>";
      }

      if (state.tab === "pareto") {
        var hasTop8 = Boolean(root.MotionArenaTop8 && root.MotionArenaTop8.radar && typeof root.MotionArenaTop8.radar.mount === "function");
        if (hasTop8) {
          return subtabs + "<div class=\"malu-delegate-host\" data-delegate=\"pareto\"></div>";
        }
        return subtabs +
          "<div class=\"malu-section-block\">" +
          "<div class=\"malu-section-head\"><h3>3 视图 Pareto 前沿（轻量内置回退）</h3>" +
          "<div class=\"malu-tool-group\">" +
          [["cost", "Cost"], ["time", "Time"], ["cost_x_time2", "Cost×Time²"]].map(function (v) {
            return "<button type=\"button\" class=\"malu-btn\" data-act=\"set-pareto-view\" data-view=\"" + v[0] + "\" aria-pressed=\"" + String(state.paretoView === v[0]) + "\">" + v[1] + "</button>";
          }).join("") +
          "</div></div>" +
          "<div class=\"malu-pareto-wrap\"><canvas data-canvas=\"pareto-fallback\" aria-label=\"Pareto 前沿散点图\"></canvas><div class=\"malu-tooltip\" data-role=\"pareto-tooltip\" hidden></div></div>" +
          "<p class=\"malu-note\">未检测到 js/top8-radar-pareto.js，已启用内置轻量 Pareto 散点视图；完整双时钟遥测将在挂载 Top-8 模块后自动启用。</p>" +
          "</div>";
      }

      // tab === "iq"
      var hasIq = Boolean(root.MotionArenaV2 && root.MotionArenaV2.iqRadar && typeof root.MotionArenaV2.iqRadar.mount === "function");
      if (hasIq) {
        return subtabs + "<div class=\"malu-delegate-host\" data-delegate=\"iq\"></div>";
      }
      var iqStatus = (root.MA_IQ && root.MA_IQ.overall_status) || "未加载";
      return subtabs +
        "<div class=\"malu-section-block\">" +
        "<div class=\"malu-honesty-detail\"><strong>IQ 健康矩阵模块尚未挂载：</strong>当前 <code>window.MotionArenaV2.iqRadar</code> 未检测到。实时状态：<code>" + esc(sanitizeText(iqStatus)) + "</code>。</div>" +
        "</div>";
    }

    function renderDrawer() {
      if (!state.drawerOpen) {
        stopTheatrePlayback("");
        drawerEl.hidden = true;
        return;
      }
      drawerEl.hidden = false;
      var rp = state.drawerReplay;
      var row = state.drawerRow;
      var title = (rp && rp.title) || (row && row.model_id) || state.drawerUid;
      var gameId = (rp && rp.game_id) || (row && row.featured_game_id) || "doudizhu";
      var arenaId = (rp && rp.arena_game_id) || (row && row.featured_arena_game_id) || "g093";
      var isJsonp = Boolean(rp && rp.origin === "jsonp_shard");
      var originBadge = state.drawerStatus === "loading"
        ? "<span class=\"malu-badge malu-badge-blue\">加载 JSONP 分片…</span>"
        : (isJsonp
          ? "<span class=\"malu-badge malu-badge-blue\">JSONP 实机分片" + (state.drawerCacheHit ? " · LRU 命中" : "") + " (" + replayOrder.length + "/" + REPLAY_LRU_MAX + ")</span>"
          : "<span class=\"malu-badge malu-badge-amber\">摘要回退" + (state.drawerCacheHit ? " · LRU 命中" : "") + " (" + replayOrder.length + "/" + REPLAY_LRU_MAX + ")</span>");

      var theatreHtml = "";
      var toolsHtml = "";
      var bodyHtml = "";
      if (state.drawerStatus === "loading") {
        bodyHtml = "<div class=\"malu-note\">正在按需加载 <code>data/replays/" + esc(state.drawerUid) + ".js</code>（超时 3000ms 自动回退摘要轨迹）…</div>";
      } else if (rp) {
        var steps = getFilteredDrawerSteps();
        var total = steps.length;
        var activeIdx = clampDrawerIdx(total);
        var activeStep = total > 0 ? steps[activeIdx] : null;
        var actors = ["all"].concat(rp.actors || []);

        toolsHtml = "<div class=\"malu-drawer-tools\" aria-label=\"回放筛选\">" +
          actors.map(function (a) {
            return "<button type=\"button\" class=\"malu-btn\" data-act=\"drawer-actor\" data-actor=\"" + esc(a) + "\" aria-pressed=\"" + String(state.drawerActor === a) + "\">" + (a === "all" ? "全部角色" : esc(a)) + "</button>";
          }).join("") +
          "<button type=\"button\" class=\"malu-btn\" data-act=\"drawer-cot\" aria-pressed=\"" + String(state.drawerCotOnly) + "\">仅看 CoT OS</button>" +
          "</div>";

        if (total > 0) {
          var pauseNoteText = state.drawerAutoPauseReason === "reduced-motion"
            ? "检测到系统减少动效偏好，自动播放已暂停（可手动步进或拖动时间轴）。"
            : (state.drawerAutoPauseReason === "hidden" ? "页面处于后台隐藏状态，回放已自动暂停以节省资源。" : "");
          theatreHtml = "<div class=\"malu-theatre-deck\" role=\"region\" aria-label=\"回放剧场控制栏\">" +
            "<div class=\"malu-theatre-controls\">" +
              "<button type=\"button\" class=\"malu-btn malu-theatre-btn malu-theatre-play" + (state.drawerPlaying ? " is-playing" : "") + "\" data-act=\"theatre-toggle\" aria-pressed=\"" + String(state.drawerPlaying) + "\" aria-label=\"" + (state.drawerPlaying ? "暂停回放" : "播放回放") + "\"" + (total <= 1 ? " disabled" : "") + ">" + (state.drawerPlaying ? "❚❚ 暂停" : "▶ 播放") + "</button>" +
              "<button type=\"button\" class=\"malu-btn malu-theatre-btn\" data-act=\"theatre-prev\" aria-label=\"上一步\"" + (total <= 1 || activeIdx <= 0 ? " disabled" : "") + ">← 上一步</button>" +
              "<button type=\"button\" class=\"malu-btn malu-theatre-btn\" data-act=\"theatre-next\" aria-label=\"下一步\"" + (total <= 1 || activeIdx >= total - 1 ? " disabled" : "") + ">下一步 →</button>" +
              "<button type=\"button\" class=\"malu-btn malu-theatre-btn malu-num\" data-act=\"theatre-speed\" aria-label=\"回放倍速 " + state.drawerSpeed + "x，点击切换 1x/2x\">" + state.drawerSpeed + "x</button>" +
              "<span class=\"malu-theatre-readout malu-num\" data-role=\"theatre-readout\" aria-live=\"polite\">T" + (activeIdx + 1) + " / T" + total + (activeStep ? " · 回合 " + esc(activeStep.turn) : "") + "</span>" +
            "</div>" +
            "<div class=\"malu-theatre-status-note\" data-role=\"theatre-status-note\" role=\"status\"" + (pauseNoteText ? "" : " hidden") + ">" + esc(pauseNoteText) + "</div>" +
            "<div class=\"malu-theatre-scrub-row\">" +
              "<span class=\"malu-theatre-bound malu-num\">T1</span>" +
              "<input type=\"range\" class=\"malu-theatre-scrubber\" data-role=\"theatre-scrubber\" min=\"0\" max=\"" + Math.max(0, total - 1) + "\" step=\"1\" value=\"" + activeIdx + "\" aria-label=\"回放时间轴步进\" aria-valuetext=\"" + esc("T" + (activeIdx + 1) + " 共 " + total + " 步" + (activeStep ? " " + activeStep.actor : "")) + "\"" + (total <= 1 ? " disabled" : "") + ">" +
              "<span class=\"malu-theatre-bound malu-num\">T" + total + "</span>" +
            "</div>" +
            renderSparklineSvg(steps, activeIdx) +
          "</div>";
        }

        var stageHtml = total > 0
          ? "<section class=\"malu-stage-card" + (activeStep && activeStep.violation ? " is-violation" : "") + "\" data-role=\"theatre-stage\" aria-label=\"当前回合舞台\">" + buildStageInnerHtml(activeStep, activeIdx, total) + "</section>"
          : "";

        var timelineHtml = steps.map(function (st, i) {
          var isAct = i === activeIdx;
          var hasOs = Boolean(st.inner_os || st.cot);
          var osText = st.inner_os || st.cot || "";
          var hasSpeech = Boolean(st.public_speech);
          var hasState = Boolean(st.state_summary);
          return "<div class=\"malu-step" + (st.isCot ? " is-cot" : "") + (st.violation ? " is-violation" : "") + (isAct ? " is-active-turn" : "") + "\" data-act=\"theatre-jump\" data-step-idx=\"" + i + "\" role=\"button\" tabindex=\"0\"" + (isAct ? " aria-current=\"step\"" : "") + ">" +
            "<div class=\"malu-step-top\">" +
              "<strong>T" + (i + 1) + " · 回合 " + esc(st.turn) + " · " + esc(st.actor) + "</strong>" +
              "<span class=\"malu-num\" style=\"color:var(--malu-muted)\">" +
              (isFiniteNum(st.latency_ms) && st.latency_ms > 0 ? fmtMs(st.latency_ms) + " · " : "") +
              (isFiniteNum(st.tokens) && st.tokens > 0 ? fmtInt(st.tokens) + " tok" : "") +
              (st.violation ? " · 违规" : "") + "</span></div>" +
            "<div class=\"malu-step-action\">动作: " + esc(st.action) + "</div>" +
            (hasState ? "<div class=\"malu-state-chip\">" + esc(st.state_summary) + "</div>" : "") +
            (hasOs ? "<div class=\"malu-step-cot\" data-bubble=\"inner_os\"><div class=\"malu-bubble-head\" style=\"color:var(--malu-violet)\">脑内真实 OS</div>" + esc(osText) + "</div>" : "") +
            (hasSpeech ? "<div class=\"malu-bubble malu-bubble-speech\" data-bubble=\"public_speech\"><div class=\"malu-bubble-head\">公开发言</div><div class=\"malu-bubble-body\">" + esc(st.public_speech) + "</div></div>" : "") +
            "</div>";
        }).join("");

        bodyHtml = "<p class=\"malu-note\" style=\"margin:0\">" + esc(rp.headline) + "</p>" +
          stageHtml +
          (total > 0 ? "<div class=\"malu-timeline-label malu-num\">完整时间线（" + total + " 步 · 点击任意步跳转）</div>" : "") +
          (timelineHtml || "<p class=\"malu-note\">当前筛选下无回放步骤。</p>");
      }

      drawerEl.innerHTML =
        "<div class=\"malu-drawer-head\">" +
        "<div><h3>" + esc(title) + "</h3>" +
        "<div class=\"malu-drawer-meta\"><span>UID: <code>" + esc(state.drawerUid) + "</code></span>" + originBadge +
        (rp && rp.steps ? "<span class=\"malu-num\">共 " + rp.steps.length + " 步</span>" : "") +
        "</div></div>" +
        "<button type=\"button\" class=\"malu-btn\" data-act=\"close-drawer\" aria-label=\"关闭回放抽屉\">✕ 关闭</button>" +
        "</div>" +
        theatreHtml +
        toolsHtml +
        "<div class=\"malu-drawer-body\">" + bodyHtml + "</div>" +
        "<div class=\"malu-drawer-foot\">" +
        "<span class=\"malu-note\">非模态回放剧场 · 按 Esc 关闭</span>" +
        "<button type=\"button\" class=\"malu-btn malu-btn-cta\" data-act=\"jump-arena\" data-game=\"" + esc(gameId) + "\" data-arena=\"" + esc(arenaId) + "\" data-uid=\"" + esc(state.drawerUid) + "\" data-model=\"" + esc(row ? row.model_id : "") + "\">跳转到擂台试玩 →</button>" +
        "</div>";
    }

    function mountActiveDelegate() {
      if (state.mode !== "radar") return;
      if (state.tab === "pareto") {
        var host = mainWrap.querySelector("[data-delegate='pareto']");
        if (host && root.MotionArenaTop8 && root.MotionArenaTop8.radar && typeof root.MotionArenaTop8.radar.mount === "function") {
          try {
            delegatedRadarApi = root.MotionArenaTop8.radar.mount(host, {
              theme: state.theme,
              apiBase: opts.apiBase || "",
              fetchLive: false
            });
          } catch (_) {
            delegatedRadarApi = null;
          }
        }
      } else if (state.tab === "iq") {
        var iqHost = mainWrap.querySelector("[data-delegate='iq']");
        if (iqHost && root.MotionArenaV2 && root.MotionArenaV2.iqRadar && typeof root.MotionArenaV2.iqRadar.mount === "function") {
          try {
            delegatedIqApi = root.MotionArenaV2.iqRadar.mount(iqHost, {
              theme: state.theme,
              apiBase: opts.apiBase || "",
              onNavigate: opts.onNavigate
            });
          } catch (_) {
            delegatedIqApi = null;
          }
        }
      }
    }

    function renderAll() {
      if (destroyed) return;
      var activeEl = document.activeElement;
      var restoreSearchFocus = activeEl && activeEl.getAttribute && activeEl.getAttribute("data-role") === "search";
      var selStart = restoreSearchFocus ? activeEl.selectionStart : null;

      unmountDelegates();
      destroyMotionWidgets();
      paretoHitPoints = [];
      rootEl.setAttribute("data-theme", state.theme);
      syncFxDomState();

      var verifiedCount = data.leaderboard.filter(function (m) { return m.honesty.code === "VERIFIED"; }).length;
      var totalMatches = num(data.summary && data.summary.total_matches, data.replay_index.length);
      var kpiMatches = state.track === "track_b"
        ? data.cross_harness_leaderboard.reduce(function (acc, c) { return acc + num(c.matches_played, 0); }, 0)
        : totalMatches;
      var kpiModels = state.track === "track_b" ? data.cross_harness_leaderboard.length : data.leaderboard.length;
      var kpiVerified = state.track === "track_b"
        ? data.cross_harness_leaderboard.filter(function (c) { return c.matches_played >= 25 && c.rd <= 65; }).length
        : verifiedCount;
      var curKpis = {
        matches: fmtInt(kpiMatches),
        models: String(kpiModels),
        verified: String(kpiVerified),
        dims: String(data.dimensions.length)
      };
      var pk = prevKpis || curKpis;
      var kpiRow = "<div class=\"malu-kpi-row\">" +
        "<div class=\"malu-kpi-item\"><strong>" + renderOdometerHtml(curKpis.matches, pk.matches, "对局总数") + "</strong><span>对局总数</span></div>" +
        "<div class=\"malu-kpi-item\"><strong>" + renderOdometerHtml(curKpis.models, pk.models, "参评模型") + "</strong><span>" + (state.track === "track_b" ? "跨框架席位" : "参评模型") + "</span></div>" +
        "<div class=\"malu-kpi-item\"><strong>" + renderOdometerHtml(curKpis.verified, pk.verified, "已定级") + "</strong><span>已定级 (N≥25, RD≤65)</span></div>" +
        "<div class=\"malu-kpi-item\"><strong>" + renderOdometerHtml(curKpis.dims, pk.dims, "覆盖维度") + "</strong><span>覆盖维度</span></div>" +
        "</div>";
      prevKpis = curKpis;

      var header = "<div class=\"malu-header\">" +
        "<div class=\"malu-title-group\"><h2>MotionArena 天梯</h2>" +
        "<p class=\"malu-subtitle\">OpenSkill / Glicko-2 · 6维实战 · rule_semver v" + esc(data.rule_semver) + " · 点击任意模型行或分数查看回放与 CoT OS</p></div>" +
        "<div class=\"malu-mode-switch\" role=\"group\" aria-label=\"天梯模式切换\">" +
        "<button type=\"button\" class=\"malu-btn" + (state.mode === "stage" ? " is-active" : "") + "\" data-act=\"set-mode\" data-mode=\"stage\" aria-pressed=\"" + String(state.mode === "stage") + "\">Stage 擂台版</button>" +
        "<button type=\"button\" class=\"malu-btn" + (state.mode === "radar" ? " is-active" : "") + "\" data-act=\"set-mode\" data-mode=\"radar\" aria-pressed=\"" + String(state.mode === "radar") + "\">Radar 开发者版</button>" +
        "</div></div>";

      var polarOpen = isPolarExpanded();
      var polarSection = "<section class=\"malu-polar-section\" aria-label=\"20 桶极坐标遥测雷达\">" +
        "<div class=\"malu-polar-head\">" +
          "<div class=\"malu-polar-title\"><span>极坐标遥测雷达</span><span class=\"malu-badge malu-badge-blue malu-num\">最近 " + latestMatches20.length + " 局</span></div>" +
          "<button type=\"button\" class=\"malu-btn\" data-act=\"toggle-polar\" aria-expanded=\"" + String(polarOpen) + "\" aria-controls=\"maPolarRadarMount\">" + (polarOpen ? "收起极坐标雷达" : "展开极坐标雷达") + "</button>" +
        "</div>" +
        "<div id=\"maPolarRadarMount\" class=\"malu-polar-mount\"" + (polarOpen ? "" : " hidden") + "></div>" +
        "</section>";

      mainWrap.innerHTML = renderFreeStackStrip() +
        "<div class=\"malu-shell\">" +
        header + kpiRow + polarSection +
        (state.mode === "stage" ? renderStageView() : renderRadarView()) +
        "</div>";

      mountPolarWidget();
      mountHexWidget();
      mountActiveDelegate();
      syncAllCanvases();
      renderDrawer();

      if (restoreSearchFocus) {
        var newSearch = mainWrap.querySelector("input[data-role='search']");
        if (newSearch) {
          try {
            newSearch.focus();
            if (selStart !== null) newSearch.setSelectionRange(selStart, selStart);
          } catch (_) {}
        }
      }
    }

    function setMode(nextMode) {
      if (nextMode !== "stage" && nextMode !== "radar") return;
      var changed = state.mode !== nextMode;
      state.mode = nextMode;
      safeSet(STORAGE_MODE_KEY, nextMode);
      renderAll();
      if (changed) triggerPulse("sync");
    }

    function setTab(nextTab) {
      if (nextTab !== "standings" && nextTab !== "pareto" && nextTab !== "iq") return;
      state.tab = nextTab;
      safeSet(STORAGE_TAB_KEY, nextTab);
      if (state.mode !== "radar") {
        state.mode = "radar";
        safeSet(STORAGE_MODE_KEY, "radar");
      }
      renderAll();
    }

    function findModelRow(modelId) {
      for (var i = 0; i < data.leaderboard.length; i++) {
        if (data.leaderboard[i].model_id === modelId) return data.leaderboard[i];
      }
      return null;
    }

    function findChRow(entryId) {
      for (var i = 0; i < data.cross_harness_leaderboard.length; i++) {
        if (data.cross_harness_leaderboard[i].entry_id === entryId) return data.cross_harness_leaderboard[i];
      }
      return null;
    }

    function onClick(e) {
      var target = e.target && e.target.closest ? e.target.closest("[data-act]") : null;
      if (!target || !rootEl.contains(target)) return;
      var act = target.getAttribute("data-act");

      if (act === "set-mode") { setMode(target.getAttribute("data-mode")); return; }
      if (act === "set-tab") { setTab(target.getAttribute("data-tab")); return; }
      if (act === "set-track") {
        var tr = target.getAttribute("data-track");
        if (tr === "track_a" || tr === "track_b") {
          var trChanged = state.track !== tr;
          state.track = tr;
          safeSet(STORAGE_TRACK_KEY, tr);
          renderAll();
          if (trChanged) triggerPulse("sync");
        }
        return;
      }
      if (act === "toggle-honesty") { state.honestyExpanded = !state.honestyExpanded; renderAll(); return; }
      if (act === "toggle-community") { toggleCommunity(); return; }
      if (act === "set-radar-filter") { state.radarHonestyFilter = target.getAttribute("data-filter") || "all"; renderAll(); return; }
      if (act === "set-pareto-view") {
        state.paretoView = target.getAttribute("data-view") || "cost";
        renderAll();
        return;
      }
      if (act === "open-selected") {
        var sm = findModelRow(state.selectedModelId) || data.leaderboard[0];
        if (sm) openDrawer(sm, target);
        return;
      }
      if (act === "open-model") {
        var mId = target.getAttribute("data-model");
        var mr = findModelRow(mId);
        if (mr) {
          state.selectedModelId = mr.model_id;
          renderAll();
          var liveTrigger = null;
          var btns = mainWrap.querySelectorAll("button.malu-row-btn[data-model]");
          for (var bi = 0; bi < btns.length; bi++) {
            if (btns[bi].getAttribute("data-model") === mr.model_id) { liveTrigger = btns[bi]; break; }
          }
          openDrawer(mr, liveTrigger || mainWrap);
        }
        return;
      }
      if (act === "open-ch") {
        var ch = findChRow(target.getAttribute("data-entry"));
        if (ch) {
          openDrawer({
            model_id: ch.model_id,
            featured_match_uid: ch.match_uid,
            featured_game_id: ch.game_id,
            featured_arena_game_id: ch.arena_game_id
          }, target);
        }
        return;
      }
      if (act === "close-drawer") { closeDrawer(); return; }
      if (act === "drawer-actor") {
        stopTheatrePlayback("");
        state.drawerActor = target.getAttribute("data-actor") || "all";
        state.drawerActiveIdx = 0;
        renderDrawer();
        return;
      }
      if (act === "drawer-cot") {
        stopTheatrePlayback("");
        state.drawerCotOnly = !state.drawerCotOnly;
        state.drawerActiveIdx = 0;
        renderDrawer();
        return;
      }
      if (act === "theatre-toggle") { toggleTheatrePlayback(); return; }
      if (act === "theatre-prev") { setTheatreStep(state.drawerActiveIdx - 1, { fromUser: true }); return; }
      if (act === "theatre-next") { setTheatreStep(state.drawerActiveIdx + 1, { fromUser: true }); return; }
      if (act === "theatre-speed") { toggleTheatreSpeed(); return; }
      if (act === "theatre-jump") {
        var jumpIdx = parseInt(target.getAttribute("data-step-idx"), 10);
        if (isFinite(jumpIdx)) setTheatreStep(jumpIdx, { fromUser: true });
        return;
      }
      if (act === "toggle-fx") { toggleFx(); return; }
      if (act === "toggle-polar") {
        if (state.mode === "radar") state.polarExpandedRadar = !state.polarExpandedRadar;
        else state.polarExpandedStage = !state.polarExpandedStage;
        renderAll();
        return;
      }
      if (act === "polar-fb-select") {
        var pIdx = parseInt(target.getAttribute("data-polar-idx"), 10);
        var pMount = mainWrap.querySelector("#maPolarRadarMount");
        if (isFinite(pIdx) && pMount) {
          state.polarSelectedIndex = Math.max(0, Math.min(Math.max(0, latestMatches20.length - 1), pIdx));
          renderFallbackPolarScope(pMount);
        }
        return;
      }
      if (act === "open-polar-replay") {
        var pUid = target.getAttribute("data-uid");
        var matchedItem = latestMatches20[state.polarSelectedIndex] || null;
        if (pUid) {
          for (var pi = 0; pi < latestMatches20.length; pi++) {
            if (latestMatches20[pi].match_uid === pUid) { matchedItem = latestMatches20[pi]; break; }
          }
        }
        if (matchedItem) openPolarMatch(matchedItem, target);
        return;
      }
      if (act === "jump-arena") {
        jumpToArena(
          target.getAttribute("data-game"),
          target.getAttribute("data-arena"),
          target.getAttribute("data-uid"),
          target.getAttribute("data-model")
        );
      }
    }

    function onInput(e) {
      var role = e.target && e.target.getAttribute && e.target.getAttribute("data-role");
      if (role === "search") {
        state.search = e.target.value || "";
        renderAll();
        return;
      }
      if (role === "theatre-scrubber") {
        var nextStep = parseInt(e.target.value, 10);
        if (isFinite(nextStep)) setTheatreStep(nextStep, { fromUser: true });
        return;
      }
      if (role === "polar-scrubber" && !polarApi) {
        var pIdxIn = parseInt(e.target.value, 10);
        var pMountIn = mainWrap.querySelector("#maPolarRadarMount");
        if (isFinite(pIdxIn) && pMountIn) {
          state.polarSelectedIndex = Math.max(0, Math.min(Math.max(0, latestMatches20.length - 1), pIdxIn));
          renderFallbackPolarScope(pMountIn);
          var refRange = pMountIn.querySelector("input[data-role='polar-scrubber']");
          if (refRange && typeof refRange.focus === "function") { try { refRange.focus(); } catch (_) {} }
        }
      }
    }

    function onChange(e) {
      var role = e.target && e.target.getAttribute && e.target.getAttribute("data-role");
      if (role === "theatre-scrubber") {
        var nextStep = parseInt(e.target.value, 10);
        if (isFinite(nextStep)) setTheatreStep(nextStep, { fromUser: true });
        return;
      }
      if (role === "polar-scrubber" && !polarApi) {
        var pIdxIn = parseInt(e.target.value, 10);
        var pMountIn = mainWrap.querySelector("#maPolarRadarMount");
        if (isFinite(pIdxIn) && pMountIn) {
          state.polarSelectedIndex = Math.max(0, Math.min(Math.max(0, latestMatches20.length - 1), pIdxIn));
          renderFallbackPolarScope(pMountIn);
          var refRange = pMountIn.querySelector("input[data-role='polar-scrubber']");
          if (refRange && typeof refRange.focus === "function") { try { refRange.focus(); } catch (_) {} }
        }
      }
    }

    function onKeyDown(e) {
      if (e.key === "Escape" && state.drawerOpen) {
        e.preventDefault();
        closeDrawer();
        return;
      }
      // Keyboard row / sparkline bar / timeline step activation
      if ((e.key === "Enter" || e.key === " ") && e.target && e.target.hasAttribute && e.target.hasAttribute("data-act")) {
        var kAct = e.target.getAttribute("data-act");
        if (e.target.tagName === "TR") {
          e.preventDefault();
          e.target.click();
          return;
        }
        if (kAct === "theatre-jump") {
          e.preventDefault();
          var kIdx = parseInt(e.target.getAttribute("data-step-idx"), 10);
          if (isFinite(kIdx)) setTheatreStep(kIdx, { fromUser: true });
          return;
        }
        if (kAct === "polar-fb-select") {
          e.preventDefault();
          e.target.click();
          return;
        }
      }
      // Non-modal drawer focus loop when focused inside drawer
      if (e.key === "Tab" && state.drawerOpen && drawerEl.contains(document.activeElement)) {
        var focusables = drawerEl.querySelectorAll("button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])");
        if (focusables.length) {
          var first = focusables[0];
          var last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault(); last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault(); first.focus();
          }
        }
      }
    }

    function onPointerOver(e) {
      var bar = e.target && e.target.closest ? e.target.closest(".malu-bar-row[data-dim]") : null;
      if (bar && mainWrap.contains(bar)) {
        var dimId = bar.getAttribute("data-dim");
        setBarSpotlight(dimId);
        if (hexApi && typeof hexApi.highlightAxis === "function") {
          try { hexApi.highlightAxis(dimId); } catch (_) {}
        }
      }
    }

    function onFocusIn(e) {
      var bar = e.target && e.target.closest ? e.target.closest(".malu-bar-row[data-dim]") : null;
      if (bar && mainWrap.contains(bar)) {
        var dimId = bar.getAttribute("data-dim");
        setBarSpotlight(dimId);
        if (hexApi && typeof hexApi.highlightAxis === "function") {
          try { hexApi.highlightAxis(dimId); } catch (_) {}
        }
      }
    }

    function onPowerPointerOut(e) {
      var panel = mainWrap.querySelector(".malu-power-panel");
      if (!panel) return;
      var rel = e.relatedTarget;
      if (rel && panel.contains(rel)) {
        if (rel.closest && rel.closest(".malu-bar-row[data-dim]")) return;
      }
      setBarSpotlight(null);
      if (hexApi && typeof hexApi.highlightAxis === "function") {
        try { hexApi.highlightAxis(null); } catch (_) {}
      }
    }

    function onParetoPointerMove(e) {
      var cv = e.target;
      if (!cv || !cv.getAttribute || cv.getAttribute("data-canvas") !== "pareto-fallback") return;
      var tip = mainWrap.querySelector("[data-role='pareto-tooltip']");
      if (!tip || !paretoHitPoints.length) return;
      var rect = cv.getBoundingClientRect();
      var mx = e.clientX - rect.left;
      var my = e.clientY - rect.top;
      var best = null;
      var bestD = 22;
      for (var i = 0; i < paretoHitPoints.length; i++) {
        var p = paretoHitPoints[i];
        var dx = p.px - mx, dy = p.py - my;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < bestD) { bestD = dist; best = p; }
      }
      if (!best) { tip.hidden = true; return; }
      tip.hidden = false;
      tip.innerHTML = "<strong>" + esc(best.m.model_id) + "</strong>" + (best.front ? " · 前沿" : "") +
        "<br>Elo " + fmtElo(best.m.elo) + " · " + fmtCost(best.m.estimated_cost_usd) + " · " + fmtMs(best.m.avg_latency_ms) +
        "<br><span style=\"color:var(--malu-muted)\">" + esc(best.m.honesty.code) + " · N=" + best.m.matches_played + "</span>";
      tip.style.left = Math.max(8, Math.min(Math.max(8, rect.width - 210), mx + 12)) + "px";
      tip.style.top = Math.max(8, Math.min(Math.max(8, rect.height - 76), my - 16)) + "px";
    }

    function onParetoPointerLeave(e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute("data-canvas") === "pareto-fallback") {
        var tip = mainWrap.querySelector("[data-role='pareto-tooltip']");
        if (tip) tip.hidden = true;
      }
    }

    function onVisibilityChange() {
      var hidden = isPageHidden();
      rootEl.setAttribute("data-page-hidden", hidden ? "true" : "false");
      if (document.documentElement) {
        if (hidden) document.documentElement.setAttribute("data-page-hidden", "true");
        else document.documentElement.removeAttribute("data-page-hidden");
      }
      if (hidden && state.drawerPlaying) {
        stopTheatrePlayback("hidden");
        updateTheatreActiveUI(false);
      } else if (!hidden && state.drawerAutoPauseReason === "hidden") {
        state.drawerAutoPauseReason = "";
        updateTheatreActiveUI(false);
      }
    }

    function onWindowResize() {
      syncAllCanvases();
    }

    rootEl.setAttribute("data-page-hidden", isPageHidden() ? "true" : "false");
    if (document.documentElement && isPageHidden()) document.documentElement.setAttribute("data-page-hidden", "true");
    rootEl.addEventListener("click", onClick);
    rootEl.addEventListener("input", onInput);
    rootEl.addEventListener("change", onChange);
    rootEl.addEventListener("pointerover", onPointerOver);
    rootEl.addEventListener("focusin", onFocusIn);
    rootEl.addEventListener("pointerout", onPowerPointerOut);
    rootEl.addEventListener("focusout", onPowerPointerOut);
    rootEl.addEventListener("pointermove", onParetoPointerMove);
    rootEl.addEventListener("pointerleave", onParetoPointerLeave, true);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("visibilitychange", onVisibilityChange);
    root.addEventListener("resize", onWindowResize);

    if (typeof ResizeObserver === "function") {
      ro = new ResizeObserver(function () { syncAllCanvases(); });
      ro.observe(rootEl);
    }

    function applyThemeFromEnv() {
      var next = resolveTheme(mountEl, null);
      if (next !== state.theme) {
        state.theme = next;
        rootEl.setAttribute("data-theme", next);
        if (delegatedRadarApi && typeof delegatedRadarApi.setTheme === "function") {
          try { delegatedRadarApi.setTheme(next); } catch (_) {}
        }
        syncAllCanvases();
      }
    }

    if (typeof MutationObserver === "function") {
      themeObserver = new MutationObserver(applyThemeFromEnv);
      if (document.documentElement) themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
      if (document.body) themeObserver.observe(document.body, { attributes: true, attributeFilter: ["data-theme", "class"] });
    }
    try {
      if (root.matchMedia) {
        mql = root.matchMedia("(prefers-color-scheme: dark)");
        mqlHandler = applyThemeFromEnv;
        if (typeof mql.addEventListener === "function") mql.addEventListener("change", mqlHandler);
        else if (typeof mql.addListener === "function") mql.addListener(mqlHandler);

        rmMql = root.matchMedia("(prefers-reduced-motion: reduce)");
        rmHandler = function (ev) {
          if (ev && ev.matches && state.drawerPlaying) {
            stopTheatrePlayback("reduced-motion");
            updateTheatreActiveUI(false);
          } else if (ev && !ev.matches && state.drawerAutoPauseReason === "reduced-motion") {
            state.drawerAutoPauseReason = "";
            updateTheatreActiveUI(false);
          }
        };
        if (typeof rmMql.addEventListener === "function") rmMql.addEventListener("change", rmHandler);
        else if (typeof rmMql.addListener === "function") rmMql.addListener(rmHandler);
      }
    } catch (_) {}

    renderAll();

    var instance = {
      version: VERSION,
      setMode: setMode,
      setTab: setTab,
      openReplay: function (rowOrUid, triggerEl) {
        var row = (rowOrUid && typeof rowOrUid === "object")
          ? rowOrUid
          : { featured_match_uid: safeUid(rowOrUid), match_uid: safeUid(rowOrUid), model_id: "" };
        openDrawer(row, triggerEl || mainWrap);
      },
      unmount: function () {
        if (destroyed) return;
        destroyed = true;
        stopTheatrePlayback("");
        if (drawerFocusTimer !== null) { clearTimeout(drawerFocusTimer); drawerFocusTimer = null; }
        destroyMotionWidgets();
        unmountDelegates();
        clearAllPending();
        if (communityAbort) { try { communityAbort.abort(); } catch (_) {} communityAbort = null; }
        if (communityTimer) { clearTimeout(communityTimer); communityTimer = null; }
        if (ro) { try { ro.disconnect(); } catch (_) {} ro = null; }
        if (themeObserver) { try { themeObserver.disconnect(); } catch (_) {} themeObserver = null; }
        if (mql && mqlHandler) {
          try {
            if (typeof mql.removeEventListener === "function") mql.removeEventListener("change", mqlHandler);
            else if (typeof mql.removeListener === "function") mql.removeListener(mqlHandler);
          } catch (_) {}
        }
        if (rmMql && rmHandler) {
          try {
            if (typeof rmMql.removeEventListener === "function") rmMql.removeEventListener("change", rmHandler);
            else if (typeof rmMql.removeListener === "function") rmMql.removeListener(rmHandler);
          } catch (_) {}
        }
        rootEl.removeEventListener("click", onClick);
        rootEl.removeEventListener("input", onInput);
        rootEl.removeEventListener("change", onChange);
        rootEl.removeEventListener("pointerover", onPointerOver);
        rootEl.removeEventListener("focusin", onFocusIn);
        rootEl.removeEventListener("pointerout", onPowerPointerOut);
        rootEl.removeEventListener("focusout", onPowerPointerOut);
        rootEl.removeEventListener("pointermove", onParetoPointerMove);
        rootEl.removeEventListener("pointerleave", onParetoPointerLeave, true);
        document.removeEventListener("keydown", onKeyDown);
        document.removeEventListener("visibilitychange", onVisibilityChange);
        root.removeEventListener("resize", onWindowResize);
        if (document.documentElement) document.documentElement.removeAttribute("data-page-hidden");
        if (root.__onArenaReplay === ourReplayCb) root.__onArenaReplay = prevReplayCb;
        replayCache = {};
        replayOrder = [];
        mountEl.innerHTML = "";
        if (activeInstance === instance) activeInstance = null;
      }
    };
    activeInstance = instance;
    return instance;
  }

  var testHelpers = {
    normalizeReplayPayload: function (uid, payload, row, dataArg) {
      return normalizeReplayPayload(uid, payload, row || null, dataArg || { replay_index: [], rule_semver: "2.0.0" });
    },
    buildFallbackReplay: function (uid, row, dataArg) {
      return buildFallbackReplay(uid, row || null, dataArg || { replay_index: [], rule_semver: "2.0.0" });
    },
    sanitizeText: sanitizeText
  };
  if (typeof Object.freeze === "function") Object.freeze(testHelpers);

  root.MotionArenaV2 = root.MotionArenaV2 || {};
  root.MotionArenaV2.leaderboard = {
    version: VERSION,
    mount: function (containerEl, opts) { return createInstance(containerEl, opts); },
    unmount: function () { if (activeInstance) activeInstance.unmount(); },
    setMode: function (mode) { if (activeInstance) activeInstance.setMode(mode); },
    setTab: function (tab) { if (activeInstance) activeInstance.setTab(tab); },
    _normalizeReplayPayload: testHelpers.normalizeReplayPayload,
    _testHelpers: testHelpers
  };

  /* =========================================================================
     MotionArena v3 Grand Sweep Matrix Extension (15-Model Speed-vs-Score,
     OOD-50 Blind Arcade, Multi-Seed Stability & Dark-Mode Parity Sync)
     ========================================================================= */
  (function initV3SweepMatrixExtension() {
    if (typeof document === "undefined" || root.__MA_V3_SWEEP_MATRIX_LOADED__) return;
    root.__MA_V3_SWEEP_MATRIX_LOADED__ = true;

    var swmState = {
      activeTab: "speed_score",
      data: null,
      loading: false,
      panelEl: null,
      lastTheme: null
    };

    function swmClamp(v, lo, hi) {
      var n = Number(v);
      if (!isFinite(n)) return lo;
      return n < lo ? lo : (n > hi ? hi : n);
    }

    function isDarkMode() {
      try {
        var dt = document.documentElement && document.documentElement.getAttribute("data-theme");
        if (dt === "dark") return true;
        if (document.body && document.body.classList.contains("top8-dark-canvas")) return true;
      } catch (_) {}
      return false;
    }

    function syncCore6Theme() {
      var dark = isDarkMode();
      var mv3Root = document.querySelector("#maV3LeaderboardMount .mv3-root");
      if (mv3Root) {
        var desired = dark ? "dark" : "light";
        if (mv3Root.getAttribute("data-theme") !== desired) {
          mv3Root.setAttribute("data-theme", desired);
        }
      }
    }

    function fetchV3LeaderboardData() {
      if (swmState.loading) return;
      if (root.MotionArenaV3 && root.MotionArenaV3.leaderboard && Array.isArray(root.MotionArenaV3.leaderboard.official_main_board)) {
        swmState.data = root.MotionArenaV3.leaderboard;
        renderSweepPanel();
      }
      if (typeof fetch !== "function" || (root.location && root.location.protocol === "file:")) return;
      swmState.loading = true;
      fetch("/api/v3/bench/leaderboard", { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)); })
        .then(function (json) {
          swmState.loading = false;
          if (json && Array.isArray(json.official_main_board)) {
            swmState.data = json;
            renderSweepPanel();
          }
        })
        .catch(function () {
          fetch("benchmark/v3_leaderboard.json", { cache: "no-store" })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (json) {
              swmState.loading = false;
              if (json && Array.isArray(json.official_main_board)) {
                swmState.data = json;
                renderSweepPanel();
              }
            })
            .catch(function () { swmState.loading = false; });
        });
    }

    function fmtSec(ms) {
      var n = Number(ms);
      if (!isFinite(n) || n <= 0) return "—";
      return (n / 1000).toFixed(2) + "s";
    }

    function renderSpeedScatterSvg(models) {
      var dark = isDarkMode();
      var w = 860;
      var h = 236;
      var padL = 50;
      var padR = 24;
      var padT = 18;
      var padB = 34;
      var plotW = w - padL - padR;
      var plotH = h - padT - padB;

      var pts = models.filter(function (m) {
        return isFinite(Number(m.avg_wall_ms)) && Number(m.avg_wall_ms) > 0 && isFinite(Number(m.avg_score_norm));
      });
      if (!pts.length) return "";

      var maxSec = 10;
      var minSc = 100;
      var maxSc = 0;
      pts.forEach(function (m) {
        var sec = Number(m.avg_wall_ms) / 1000;
        var sc = Number(m.avg_score_norm);
        if (sec > maxSec) maxSec = sec;
        if (sc < minSc) minSc = sc;
        if (sc > maxSc) maxSc = sc;
      });
      maxSec = Math.ceil((maxSec * 1.1) / 5) * 5;
      minSc = Math.max(0, Math.floor((minSc - 4) / 5) * 5);
      maxSc = Math.min(100, Math.ceil((maxSc + 4) / 5) * 5);
      if (maxSc <= minSc) maxSc = minSc + 20;

      function xAt(sec) { return padL + (swmClamp(sec, 0, maxSec) / maxSec) * plotW; }
      function yAt(sc) { return padT + (1 - ((swmClamp(sc, minSc, maxSc) - minSc) / (maxSc - minSc))) * plotH; }

      var gridCol = dark ? "#2B3038" : "#E6E7E8";
      var axisCol = dark ? "#9AA1A8" : "#646669";
      var fastCol = dark ? "#7FA4C0" : "#2C5270";
      var deepCol = dark ? "#E0A458" : "#9A5B13";
      var inkCol = dark ? "#F3F4F6" : "#202123";

      var out = ['<svg class="ma-swm-svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="15 模型平均延迟与综合得分分布图">'];
      // Horizontal grid lines
      for (var gy = 0; gy <= 4; gy++) {
        var scVal = minSc + ((maxSc - minSc) * gy) / 4;
        var yy = yAt(scVal).toFixed(1);
        out.push('<line x1="' + padL + '" y1="' + yy + '" x2="' + (w - padR) + '" y2="' + yy + '" stroke="' + gridCol + '" stroke-width="1"/>');
        out.push('<text x="' + (padL - 8) + '" y="' + yy + '" fill="' + axisCol + '" font-size="10.5" text-anchor="end" dominant-baseline="middle">' + scVal.toFixed(0) + '</text>');
      }
      // Vertical 8s Speed Tier divider
      if (8 < maxSec) {
        var x8 = xAt(8).toFixed(1);
        out.push('<line x1="' + x8 + '" y1="' + padT + '" x2="' + x8 + '" y2="' + (padT + plotH) + '" stroke="' + fastCol + '" stroke-width="1" stroke-dasharray="4 4" opacity="0.55"/>');
        out.push('<text x="' + (Number(x8) + 5) + '" y="' + (padT + 10) + '" fill="' + fastCol + '" font-size="10" font-weight="600">8s 快打分界线</text>');
      }
      // X axis ticks
      for (var gx = 0; gx <= 5; gx++) {
        var sVal = (maxSec * gx) / 5;
        var xx = xAt(sVal).toFixed(1);
        out.push('<text x="' + xx + '" y="' + (padT + plotH + 16) + '" fill="' + axisCol + '" font-size="10.5" text-anchor="middle">' + sVal.toFixed(0) + 's</text>');
      }
      out.push('<text x="' + (padL + plotW / 2) + '" y="' + (h - 4) + '" fill="' + axisCol + '" font-size="10.5" text-anchor="middle">平均单步耗时（越左越快）→</text>');

      // Plot points with simple greedy vertical label offset to avoid collisions
      var placed = [];
      pts.slice().sort(function (a, b) { return Number(b.avg_score_norm) - Number(a.avg_score_norm); }).forEach(function (m) {
        var sec = Number(m.avg_wall_ms) / 1000;
        var sc = Number(m.avg_score_norm);
        var cx = xAt(sec);
        var cy = yAt(sc);
        var isFast = sec < 8;
        var col = isFast ? fastCol : deepCol;
        out.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (m.pareto_optimal ? '5.5' : '4.5') + '" fill="' + col + '" opacity="0.92"/>');
        if (m.pareto_optimal) {
          out.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="8.5" fill="none" stroke="' + col + '" stroke-width="1.2" opacity="0.5"/>');
        }
        var labelY = cy - 9;
        var anchor = cx > (w - 150) ? "end" : "start";
        var labelX = anchor === "end" ? cx - 8 : cx + 8;
        for (var tries = 0; tries < 6; tries++) {
          var hit = false;
          for (var pi = 0; pi < placed.length; pi++) {
            if (Math.abs(placed[pi].x - labelX) < 118 && Math.abs(placed[pi].y - labelY) < 13) {
              hit = true;
              break;
            }
          }
          if (!hit) break;
          labelY += (tries % 2 === 0 ? 13 : -13 * (tries + 1) / 2);
          labelY = swmClamp(labelY, padT + 11, padT + plotH - 6);
        }
        placed.push({ x: labelX, y: labelY });
        out.push('<text x="' + labelX.toFixed(1) + '" y="' + labelY.toFixed(1) + '" fill="' + inkCol + '" font-size="10.5" font-weight="500" text-anchor="' + anchor + '">' + esc(m.model_id) + '</text>');
      });

      out.push("</svg>");
      return out.join("");
    }

    function renderSweepPanel() {
      var hostSec = document.getElementById("maV3LeaderboardSection");
      var v3Mount = document.getElementById("maV3LeaderboardMount");
      if (!hostSec || !v3Mount) return;

      syncCore6Theme();

      var panel = document.getElementById("maV3SweepMatrixPanel");
      if (!panel) {
        panel = document.createElement("section");
        panel.id = "maV3SweepMatrixPanel";
        panel.className = "ma-swm-section";
        panel.setAttribute("aria-label", "15 模型 Speed-vs-Score、OOD-50 盲测与多随机种子稳定性矩阵");
        v3Mount.parentElement.insertBefore(panel, v3Mount.nextSibling);
      }
      swmState.panelEl = panel;

      // Hide automatically if v3 mount is hidden (user switched to v2 tab)
      if (v3Mount.classList.contains("hidden")) {
        panel.style.display = "none";
        return;
      }
      panel.style.display = "block";

      var d = swmState.data;
      if (!d || !Array.isArray(d.official_main_board)) {
        panel.innerHTML = '<div class="ma-swm-head"><div><h2 class="ma-swm-title">全量实测矩阵 · 15 模型 / OOD-50 / 多随机种子稳定性</h2><p class="ma-swm-sub">正在同步最新实测聚合数据…</p></div></div>';
        return;
      }

      var sweep = d.agy_full_sweep_summary || {};
      var cov = sweep.coverage || {};
      var totals = sweep.totals || {};
      var msModels = (sweep.multiseed_consistency && Array.isArray(sweep.multiseed_consistency.models))
        ? sweep.multiseed_consistency.models : [];
      var msByModel = {};
      msModels.forEach(function (m) { msByModel[m.model_id] = m; });

      var magpieBoard = sweep.magpie_champions_board || {};
      var ood20 = d.ood20_sub_board || {};
      var magpieOod = ood20.magpie_ood20 || {};
      var agyOodStd = Array.isArray(ood20.model_standings) ? ood20.model_standings : [];
      var agyOodExt = ood20.agy_ood50_extended || {};
      var models15 = d.official_main_board || [];

      var grandGames = cov.grand_total_games_covered || ((cov.tier_s_all_covered || 55) + (cov.ood_total_covered || 0));
      var oodTotalGames = cov.ood_total_covered || magpieOod.games_covered || ood20.games_covered || 20;
      var msGames = (sweep.multiseed_consistency && sweep.multiseed_consistency.games_with_multiple_seeds) || 55;
      var liveMatches = totals.live_matches || 0;
      var liveCalls = d.total_live_calls || totals.live_calls || 0;

      var tabs = [
        { id: "speed_score", label: "15 模型 · Speed vs Score" },
        { id: "ood50", label: "OOD-" + oodTotalGames + " 盲测副榜" },
        { id: "multiseed", label: "多随机种子稳定性 (" + msGames + " 款)" },
        { id: "magpie55", label: "Magpie 55 款冠军榜" }
      ];

      var bodyHtml = "";
      if (swmState.activeTab === "speed_score") {
        var fastCount = models15.filter(function (m) { return Number(m.avg_wall_ms) > 0 && Number(m.avg_wall_ms) < 8000; }).length;
        bodyHtml =
          '<div class="ma-swm-scatter-box">' +
            '<div class="ma-swm-scatter-head">' +
              '<span><strong>Speed vs Score 前沿分布</strong> · 全部 ' + models15.length + ' 个官方模型（快打档 &lt;8s：' + fastCount + ' 款 · 深度档 ≥8s：' + (models15.length - fastCount) + ' 款）</span>' +
              '<span>钢蓝 = 快打档 (&lt;8s) · 琥珀 = 深度档 (≥8s) · 外环 = Pareto 最优</span>' +
            '</div>' +
            renderSpeedScatterSvg(models15) +
          '</div>' +
          '<div class="ma-swm-table-wrap"><table class="ma-swm-table"><thead><tr>' +
            '<th>#</th><th>模型 / 厂商</th><th class="is-num">Glicko-2 ± RD</th><th class="is-num">综合均分</th><th class="is-num">胜率 (胜-平-负)</th><th class="is-num">平均耗时 (速度)</th><th class="is-num">多随机种子稳定度</th>' +
          '</tr></thead><tbody>' +
          models15.map(function (m, idx) {
            var sec = Number(m.avg_wall_ms) / 1000;
            var isFast = isFinite(sec) && sec > 0 && sec < 8;
            var speedPct = isFinite(sec) && sec > 0 ? swmClamp(100 - (sec / 48) * 100, 12, 100) : 0;
            var ms = msByModel[m.model_id];
            var stabText = ms && isFinite(Number(ms.cross_seed_avg_std))
              ? ((100 - Number(ms.cross_seed_avg_std)).toFixed(1) + ' (σ=' + Number(ms.cross_seed_avg_std).toFixed(1) + ', ' + ms.multiseed_games + 'g)')
              : '单种子';
            return '<tr>' +
              '<td>' + (idx + 1) + '</td>' +
              '<td><span class="ma-swm-model">' + esc(m.model_id) + '</span> <span class="ma-swm-pill">' + esc(m.provider || '—') + '</span>' + (m.verified_official ? ' <span class="ma-swm-pill is-steel">Verified</span>' : '') + '</td>' +
              '<td class="is-num"><strong>' + Number(m.rating || 0).toFixed(1) + '</strong> ±' + Number(m.rd || 0).toFixed(1) + '</td>' +
              '<td class="is-num"><strong>' + Number(m.avg_score_norm || 0).toFixed(1) + '</strong></td>' +
              '<td class="is-num">' + (Number(m.win_rate || 0) * 100).toFixed(1) + '% (' + (m.wins || 0) + '-' + (m.draws || 0) + '-' + (m.losses || 0) + ')</td>' +
              '<td class="is-num"><span class="ma-swm-pill ' + (isFast ? 'is-steel' : 'is-amber') + '">' + fmtSec(m.avg_wall_ms) + '</span><span class="ma-swm-bar" aria-hidden="true"><span class="' + (isFast ? '' : 'is-amber') + '" style="width:' + speedPct.toFixed(0) + '%;"></span></span></td>' +
              '<td class="is-num">' + esc(stabText) + '</td>' +
              '</tr>';
          }).join("") +
          '</tbody></table></div>';
      } else if (swmState.activeTab === "ood50") {
        var magRows = Array.isArray(magpieOod.model_standings) ? magpieOod.model_standings : [];
        bodyHtml =
          '<div class="ma-swm-split">' +
            '<div class="ma-swm-card">' +
              '<h3 class="ma-swm-card-title"><span>Magpie 盲测副榜 · OOD-' + (magpieOod.games_covered || 50) + '</span><span class="ma-swm-pill is-steel">0 污染 · 排除 h5-17 · $0 API</span></h3>' +
              '<div class="ma-swm-table-wrap"><table class="ma-swm-table"><thead><tr><th>#</th><th>模型</th><th class="is-num">OOD Elo ± RD</th><th class="is-num">均分</th><th class="is-num">胜场/局</th><th class="is-num">均耗时</th></tr></thead><tbody>' +
              (magRows.length ? magRows.map(function (r, idx) {
                return '<tr><td>' + (r.rank || idx + 1) + '</td><td class="ma-swm-model">' + esc(r.model_id) + '</td>' +
                  '<td class="is-num"><strong>' + Number(r.ood_glicko2_rating || 0).toFixed(1) + '</strong> ±' + Number(r.ood_glicko2_rd || 0).toFixed(1) + '</td>' +
                  '<td class="is-num">' + Number(r.avg_score_norm || 0).toFixed(2) + '</td>' +
                  '<td class="is-num">' + (r.wins || 0) + ' / ' + (r.games_played || 0) + '</td>' +
                  '<td class="is-num">' + fmtSec(r.avg_latency_ms) + '</td></tr>';
              }).join("") : '<tr><td colspan="6">暂无 Magpie OOD 记录</td></tr>') +
              '</tbody></table></div>' +
            '</div>' +
            '<div class="ma-swm-card">' +
              '<h3 class="ma-swm-card-title"><span>AGY 盲测副榜 · OOD-' + (ood20.games_covered || 16) + ' / 20' + (agyOodExt.games_covered ? (' (+Ext ' + agyOodExt.games_covered + ')') : '') + '</span><span class="ma-swm-pill is-amber">物理隔离于主榜 Glicko-2</span></h3>' +
              '<div class="ma-swm-table-wrap"><table class="ma-swm-table"><thead><tr><th>#</th><th>模型</th><th class="is-num">OOD Elo ± RD</th><th class="is-num">均分</th><th class="is-num">胜场/局</th><th class="is-num">均耗时</th></tr></thead><tbody>' +
              (agyOodStd.length ? agyOodStd.map(function (r, idx) {
                return '<tr><td>' + (r.rank || idx + 1) + '</td><td class="ma-swm-model">' + esc(r.model_id) + '</td>' +
                  '<td class="is-num"><strong>' + Number(r.ood_glicko2_rating || 0).toFixed(1) + '</strong> ±' + Number(r.ood_glicko2_rd || 0).toFixed(1) + '</td>' +
                  '<td class="is-num">' + Number(r.avg_score_norm || 0).toFixed(2) + '</td>' +
                  '<td class="is-num">' + (r.wins || 0) + ' / ' + (r.games_played || 0) + '</td>' +
                  '<td class="is-num">' + fmtSec(r.avg_latency_ms) + '</td></tr>';
              }).join("") : '<tr><td colspan="6">暂无 AGY OOD 记录</td></tr>') +
              '</tbody></table></div>' +
            '</div>' +
          '</div>';
      } else if (swmState.activeTab === "multiseed") {
        bodyHtml =
          '<div class="ma-swm-table-wrap"><table class="ma-swm-table"><thead><tr>' +
            '<th>#</th><th>官方模型</th><th class="is-num">多种子覆盖游戏</th><th class="is-num">跨种子均分</th><th class="is-num">跨种子标准差 (σ)</th><th class="is-num">稳定度指数 (100 − σ)</th>' +
          '</tr></thead><tbody>' +
          (msModels.length ? msModels.map(function (m, idx) {
            var std = Number(m.cross_seed_avg_std || 0);
            var stab = swmClamp(100 - std, 0, 100);
            return '<tr>' +
              '<td>' + (idx + 1) + '</td>' +
              '<td class="ma-swm-model">' + esc(m.model_id) + '</td>' +
              '<td class="is-num"><strong>' + (m.multiseed_games || 0) + '</strong> 款</td>' +
              '<td class="is-num">' + Number(m.cross_seed_mean_score || 0).toFixed(2) + '</td>' +
              '<td class="is-num">±' + std.toFixed(2) + '</td>' +
              '<td class="is-num"><strong>' + stab.toFixed(2) + '</strong><span class="ma-swm-bar" aria-hidden="true"><span style="width:' + stab.toFixed(0) + '%;"></span></span></td>' +
              '</tr>';
          }).join("") : '<tr><td colspan="6">暂无多随机种子复现记录</td></tr>') +
          '</tbody></table></div>';
      } else {
        var mStd = Array.isArray(magpieBoard.model_standings) ? magpieBoard.model_standings : [];
        bodyHtml =
          '<div class="ma-swm-table-wrap"><table class="ma-swm-table"><thead><tr>' +
            '<th>#</th><th>Magpie 冠军模型</th><th class="is-num">Magpie Elo ± RD</th><th class="is-num">覆盖游戏 / 局数</th><th class="is-num">胜场</th><th class="is-num">均分</th><th class="is-num">合法率</th><th class="is-num">均耗时</th>' +
          '</tr></thead><tbody>' +
          (mStd.length ? mStd.map(function (r, idx) {
            return '<tr>' +
              '<td>' + (r.rank || idx + 1) + '</td>' +
              '<td><span class="ma-swm-model">' + esc(r.model_id) + '</span> <span class="ma-swm-pill">' + esc(r.provider || '—') + '</span></td>' +
              '<td class="is-num"><strong>' + Number(r.magpie_glicko2_rating || 0).toFixed(1) + '</strong> ±' + Number(r.magpie_glicko2_rd || 0).toFixed(1) + '</td>' +
              '<td class="is-num">' + (r.games_covered || 0) + ' 款 · ' + (r.matches_played || 0) + ' 局</td>' +
              '<td class="is-num"><strong>' + (r.wins || 0) + '</strong></td>' +
              '<td class="is-num">' + Number(r.avg_score_norm || 0).toFixed(2) + '</td>' +
              '<td class="is-num">' + (Number(r.valid_action_rate || 0) * 100).toFixed(2) + '%</td>' +
              '<td class="is-num"><span class="ma-swm-pill is-steel">' + fmtSec(r.avg_latency_ms) + '</span></td>' +
              '</tr>';
          }).join("") : '<tr><td colspan="8">暂无 Magpie 55 款记录</td></tr>') +
          '</tbody></table></div>';
      }

      panel.innerHTML =
        '<div class="ma-swm-head">' +
          '<div>' +
            '<h2 class="ma-swm-title">全量真机大榜矩阵 · 15 官方模型 · OOD-' + oodTotalGames + ' 盲测 · 多随机种子稳定性</h2>' +
            '<p class="ma-swm-sub">数据源：benchmark/v3_leaderboard.json（100% 真机实时回执 · 排除 h5-17 · 增量 API 成本 $0.00）</p>' +
          '</div>' +
          '<div class="ma-swm-tabs" role="tablist" aria-label="全量评测维度切换">' +
            tabs.map(function (t) {
              return '<button type="button" role="tab" class="ma-swm-tab" data-swm-tab="' + t.id + '" aria-selected="' + (swmState.activeTab === t.id ? "true" : "false") + '">' + esc(t.label) + '</button>';
            }).join("") +
          '</div>' +
        '</div>' +
        '<div class="ma-swm-kpis" aria-label="全量实测覆盖概览">' +
          '<div class="ma-swm-kpi"><div class="ma-swm-kpi-k">实测唯一真机游戏</div><div class="ma-swm-kpi-v">' + grandGames + ' 款</div><div class="ma-swm-kpi-n">' + (cov.tier_s_all_covered || 55) + ' Tier-S + ' + oodTotalGames + ' OOD 盲测</div></div>' +
          '<div class="ma-swm-kpi"><div class="ma-swm-kpi-k">官方参评模型</div><div class="ma-swm-kpi-v">' + models15.length + ' 款</div><div class="ma-swm-kpi-n">8 AGY + 7 Magpie · 全部 RD ≤ 36</div></div>' +
          '<div class="ma-swm-kpi"><div class="ma-swm-kpi-k">累计真机对局 / 调用</div><div class="ma-swm-kpi-v">' + fmtInt(liveMatches) + ' 局</div><div class="ma-swm-kpi-n">' + fmtInt(liveCalls) + ' 次实时推理调用</div></div>' +
          '<div class="ma-swm-kpi"><div class="ma-swm-kpi-k">多随机种子复现</div><div class="ma-swm-kpi-v">' + msGames + ' / 55</div><div class="ma-swm-kpi-n">' + ((sweep.multiseed_consistency && sweep.multiseed_consistency.extra_seed_matches) || 0) + ' 局跨种子稳定性实测</div></div>' +
        '</div>' +
        bodyHtml;

      panel.querySelectorAll("[data-swm-tab]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          swmState.activeTab = btn.getAttribute("data-swm-tab") || "speed_score";
          renderSweepPanel();
        });
      });
    }

    function bootV3Sweep() {
      swmState.lastTheme = isDarkMode() ? "dark" : "light";
      syncCore6Theme();
      renderSweepPanel();
      fetchV3LeaderboardData();
      if (typeof MutationObserver === "function") {
        var obs = new MutationObserver(function () {
          syncCore6Theme();
          var curTheme = isDarkMode() ? "dark" : "light";
          var themeChanged = curTheme !== swmState.lastTheme;
          swmState.lastTheme = curTheme;
          if (swmState.panelEl) {
            var v3Mount = document.getElementById("maV3LeaderboardMount");
            if (v3Mount) swmState.panelEl.style.display = v3Mount.classList.contains("hidden") ? "none" : "block";
            if (themeChanged && swmState.activeTab === "speed_score" && swmState.data) renderSweepPanel();
          }
        });
        if (document.documentElement) obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
        var v3Mnt = document.getElementById("maV3LeaderboardMount");
        if (v3Mnt) obs.observe(v3Mnt, { attributes: true, attributeFilter: ["class"], childList: true });
      }
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () { setTimeout(bootV3Sweep, 80); }, { once: true });
    } else {
      setTimeout(bootV3Sweep, 80);
    }
  })();
})(typeof window !== "undefined" ? window : globalThis);
