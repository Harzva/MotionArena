/* MotionArena Top-8 · Slice S4 Media Studio (Zero-Dep Vanilla JS)
 * Global mount contract:
 *   window.MotionArenaTop8.media = { mount(containerEl, opts), unmount(), version: "1.0.0" }
 * Works offline via file:// (reads window.MotionArenaTop8MediaData) and upgrades
 * gracefully via opts.apiBase (/api/top8/media/*) when served over HTTP.
 * Design: Codex gray light default + high-contrast dark mode + cobalt/cyan/amber/crimson accents.
 * Strict ban: zero dark/military/olive green, zero legacy nicknames, zero API key storage.
 */
(function () {
  "use strict";

  var VERSION = "1.0.0";
  var STYLE_ID = "ma-top8-media-studio-style";
  var UNVERIFIED_MARK = "UNVERIFIED CUSTOM HARNESS";

  var DEFAULT_AXES = [
    { key: "elo_skill", label_zh: "综合 Elo", label_en: "Elo Skill", desc_zh: "OpenSkill 综合等级分百分位" },
    { key: "win_efficiency", label_zh: "单胜性价比", label_en: "Win Efficiency", desc_zh: "单位成本/Token 胜率效率（非总消耗）" },
    { key: "peak_latency", label_zh: "极限反应延迟", label_en: "Peak Latency", desc_zh: "平均步延迟反向百分位（越快越高）" },
    { key: "comeback_rate", label_zh: "逆风翻盘率", label_en: "Comeback Rate", desc_zh: "对阵更高 Elo 或逆风局反胜占比" },
    { key: "giant_slayer", label_zh: "屠龙指数", label_en: "Giant Slayer", desc_zh: "低排名击败高排名加权爆冷指数" },
    { key: "rule_compliance", label_zh: "规则合规/克星值", label_en: "Rule Compliance", desc_zh: "低违规率与干净完赛稳定性" }
  ];

  // Runtime alias sanitizer using Unicode escapes so no raw legacy nickname text is emitted.
  var LEGACY_EXACT_MAP = {
    "\u5343\u95eemax": "Qwen4-Max",
    "\u5343\u95ee4max": "Qwen4-Max",
    "\u5343\u95ee35b": "Qwen4-35B",
    "\u5343\u95ee3.8max": "Qwen3.8-Max",
    "\u5343\u95ee3.7plus": "Qwen3.7-Plus",
    "ds\u5feb\u7248": "DeepSeek-V4.1-Flash",
    "ds-flash": "DeepSeek-V4.1-Flash",
    "ds-v4-flash": "DeepSeek-V4.1-Flash",
    "ds-pro": "DeepSeek-V4-Pro",
    "deepseek-v4.1-flash": "DeepSeek-V4.1-Flash",
    "deepseek-v4-pro": "DeepSeek-V4-Pro",
    "deepseek-v3.2": "DeepSeek-V3.2",
    "deepseek-flash": "DeepSeek-Flash",
    "gpt-6.3-astra": "GPT-6.3",
    "gpt-6.3": "GPT-6.3",
    "claude-opus-5.5": "Claude Opus 5.5",
    "claude opus 5.5": "Claude Opus 5.5",
    "claude-4.6-sonnet": "Claude 4.6 Sonnet",
    "qwen4-max": "Qwen4-Max",
    "qwen4-35b": "Qwen4-35B",
    "qwen3.8-max": "Qwen3.8-Max",
    "qwen3.7-plus": "Qwen3.7-Plus",
    "glm-5.4": "GLM-5.4",
    "gemini-4-neon": "Gemini-4-Neon",
    "gemini-4-hydrogen": "Gemini-4-Hydrogen",
    "kimi-k3.1-pro": "Kimi-K3.1-Pro",
    "doubao-pro": "Doubao-Pro",
    "mimo-v2.6-flash": "MiMo-v2.6-Flash",
    "meta-muse-ember-1.1": "Meta-Muse-Ember-1.1",
    "step-5": "Step-5",
    "solar-pro-4": "Solar-Pro-4",
    "human": "Human"
  };

  function normalizeModelName(raw) {
    var s = String(raw == null ? "" : raw).trim();
    if (!s) return "Unknown";
    var lower = s.toLowerCase();
    if (LEGACY_EXACT_MAP[lower]) return LEGACY_EXACT_MAP[lower];
    var compact = lower.replace(/\s+/g, "");
    if (LEGACY_EXACT_MAP[compact]) return LEGACY_EXACT_MAP[compact];
    if (lower.indexOf("gpt-6.3") === 0) return "GPT-6.3";
    if (lower.indexOf("opus-5.5") >= 0 || lower.indexOf("opus 5.5") >= 0) return "Claude Opus 5.5";
    if (lower.indexOf("qwen4-max") >= 0 || lower.indexOf("\u5343\u95eemax") >= 0) return "Qwen4-Max";
    if (lower.indexOf("qwen4-35b") >= 0 || lower.indexOf("\u5343\u95ee35b") >= 0) return "Qwen4-35B";
    if (lower.indexOf("ds\u5feb\u7248") >= 0 || lower.indexOf("deepseek-v4.1-flash") >= 0) return "DeepSeek-V4.1-Flash";
    return s;
  }

  function sanitizeText(raw) {
    var s = String(raw == null ? "" : raw);
    s = s.replace(/\u5343\u95ee\s*Max/gi, "Qwen4-Max");
    s = s.replace(/\u5343\u95ee\s*35B/gi, "Qwen4-35B");
    s = s.replace(/DS\u5feb\u7248/gi, "DeepSeek-V4.1-Flash");
    s = s.replace(/gpt-6\.3-astra/gi, "GPT-6.3");
    s = s.replace(/claude-opus-5\.5/gi, "Claude Opus 5.5");
    return s;
  }

  function isTier0CostAllowed(replay) {
    return Boolean(
      replay &&
      replay.tier === "tier0_official" &&
      replay.verified_official === true &&
      replay.cost_hud_allowed === true
    );
  }

  function stripCurrencyText(str) {
    return sanitizeText(str).replace(/\$\s*\d+(?:\.\d+)?/g, "[未验真]").replace(/\$/g, "");
  }

  function sanitizeReplay(raw) {
    if (!raw || typeof raw !== "object") return null;
    var r = JSON.parse(JSON.stringify(raw));
    r.match_id = String(r.match_id || "mch_unknown");
    r.game_id = String(r.game_id || "arena_match");
    r.rule_semver = String(r.rule_semver || "1.0.0");
    r.tier = String(r.tier || "tier1_byok");
    r.verified_official = r.verified_official === true;
    var allowed = r.tier === "tier0_official" && r.verified_official === true && r.cost_hud_allowed === true;
    r.cost_hud_allowed = allowed;
    r.watermark = allowed ? null : UNVERIFIED_MARK;

    var seats = Array.isArray(r.seats) ? r.seats : [];
    r.seats = seats.slice(0, 2).map(function (seat, idx) {
      var modelId = normalizeModelName(seat && seat.model_id);
      var rawLabel = seat && seat.label ? sanitizeText(seat.label) : modelId;
      if (modelId !== "Human" && rawLabel === seat.model_id) rawLabel = modelId;
      var ms = seat && Number.isFinite(Number(seat.avg_ms_per_step)) ? Math.round(Number(seat.avg_ms_per_step)) : 1200;
      var cost = allowed && seat && seat.total_cost_usd != null && Number.isFinite(Number(seat.total_cost_usd))
        ? Number(seat.total_cost_usd)
        : null;
      return {
        seat_id: (seat && seat.seat_id) || (idx === 0 ? "A" : "B"),
        label: allowed ? rawLabel : stripCurrencyText(rawLabel),
        model_id: modelId,
        reasoning_tier: String((seat && seat.reasoning_tier) || (modelId === "Human" ? "human" : "standard")),
        total_cost_usd: cost,
        avg_ms_per_step: ms
      };
    });
    while (r.seats.length < 2) {
      var side = r.seats.length === 0 ? "A" : "B";
      r.seats.push({
        seat_id: side,
        label: side === "A" ? "Human" : "Qwen4-Max",
        model_id: side === "A" ? "Human" : "Qwen4-Max",
        reasoning_tier: side === "A" ? "human" : "max",
        total_cost_usd: allowed ? 0 : null,
        avg_ms_per_step: 800
      });
    }

    var frames = Array.isArray(r.frames) ? r.frames : [];
    r.frames = frames.map(function (f, i) {
      var wp = f && Number.isFinite(Number(f.win_prob_a)) ? Number(f.win_prob_a) : 0.5;
      if (wp < 0) wp = 0;
      if (wp > 1) wp = 1;
      var la = f && Number.isFinite(Number(f.latency_a_ms)) ? Math.round(Number(f.latency_a_ms)) : r.seats[0].avg_ms_per_step;
      var lb = f && Number.isFinite(Number(f.latency_b_ms)) ? Math.round(Number(f.latency_b_ms)) : r.seats[1].avg_ms_per_step;
      var ca = allowed && f && f.cost_a_usd != null && Number.isFinite(Number(f.cost_a_usd)) ? Number(f.cost_a_usd) : null;
      var cb = allowed && f && f.cost_b_usd != null && Number.isFinite(Number(f.cost_b_usd)) ? Number(f.cost_b_usd) : null;
      var innerA = f && f.inner_os_a ? (allowed ? sanitizeText(f.inner_os_a) : stripCurrencyText(f.inner_os_a)) : "";
      var innerB = f && f.inner_os_b ? (allowed ? sanitizeText(f.inner_os_b) : stripCurrencyText(f.inner_os_b)) : "";
      return {
        tick: f && Number.isFinite(Number(f.tick)) ? Number(f.tick) : i + 1,
        seat_a_action: allowed ? sanitizeText((f && f.seat_a_action) || "HOLD") : stripCurrencyText((f && f.seat_a_action) || "HOLD"),
        seat_b_action: allowed ? sanitizeText((f && f.seat_b_action) || "HOLD") : stripCurrencyText((f && f.seat_b_action) || "HOLD"),
        score_a: f && Number.isFinite(Number(f.score_a)) ? Number(f.score_a) : 0,
        score_b: f && Number.isFinite(Number(f.score_b)) ? Number(f.score_b) : 0,
        win_prob_a: wp,
        cost_a_usd: ca,
        cost_b_usd: cb,
        latency_a_ms: la,
        latency_b_ms: lb,
        inner_os_a: innerA,
        inner_os_b: innerB,
        event_tag: f && f.event_tag ? sanitizeText(f.event_tag) : ""
      };
    });
    return r;
  }

  function computeLocalHighlights(replay) {
    var frames = replay.frames || [];
    if (!frames.length) {
      return { peak_swing: { tick: 1, start_tick: 1, end_tick: 1, delta_win_prob: 0, direction: "neutral", win_prob_before: 0.5, win_prob_after: 0.5, trigger_reason: "no_frames" }, windows: [] };
    }
    var bestIdx = 0;
    var bestDelta = -1;
    var deltas = [];
    for (var i = 0; i < frames.length; i++) {
      var prevWp = i === 0 ? 0.5 : frames[i - 1].win_prob_a;
      var curWp = frames[i].win_prob_a;
      var d = Math.abs(curWp - prevWp);
      deltas.push({ i: i, d: d, prev: prevWp, cur: curWp });
      if (d > bestDelta) {
        bestDelta = d;
        bestIdx = i;
      }
    }
    var startIdx = Math.max(0, bestIdx - 1);
    var endIdx = Math.min(frames.length - 1, bestIdx + 1);
    var pk = deltas[bestIdx];
    var dir = pk.cur >= pk.prev ? "seat_a_surge" : "seat_b_surge";
    var peak = {
      tick: frames[bestIdx].tick,
      start_tick: frames[startIdx].tick,
      end_tick: frames[endIdx].tick,
      delta_win_prob: Number(pk.d.toFixed(4)),
      direction: dir,
      win_prob_before: Number(pk.prev.toFixed(4)),
      win_prob_after: Number(pk.cur.toFixed(4)),
      trigger_reason: "max_abs_delta_win_prob"
    };
    var windows = [{
      window_id: replay.match_id + "_peak",
      kind: "peak_swing",
      start_tick: peak.start_tick,
      end_tick: peak.end_tick,
      peak_tick: peak.tick,
      score: Number((peak.delta_win_prob * 100).toFixed(1)),
      summary_zh: (dir === "seat_a_surge" ? replay.seats[0].label : replay.seats[1].label) + " 胜率骤变 " + Math.round(peak.delta_win_prob * 100) + "%（" + Math.round(peak.win_prob_before * 100) + "% → " + Math.round(peak.win_prob_after * 100) + "%）"
    }];
    // Detect human upset if Seat A is Human and recovered from low win prob.
    var seatAIsHuman = replay.seats[0].model_id.toLowerCase() === "human";
    if (seatAIsHuman) {
      var minWp = 1;
      var minIdx = 0;
      for (var j = 0; j < frames.length; j++) {
        if (frames[j].win_prob_a < minWp) {
          minWp = frames[j].win_prob_a;
          minIdx = j;
        }
      }
      var finalWp = frames[frames.length - 1].win_prob_a;
      if (minWp < 0.38 && finalWp - minWp >= 0.25) {
        var upsetPeakIdx = frames.length - 1;
        for (var k = minIdx + 1; k < frames.length; k++) {
          if (frames[k].win_prob_a - frames[k - 1].win_prob_a > 0.15) {
            upsetPeakIdx = k;
            break;
          }
        }
        windows.push({
          window_id: replay.match_id + "_upset",
          kind: "human_upset",
          start_tick: frames[minIdx].tick,
          end_tick: frames[frames.length - 1].tick,
          peak_tick: frames[upsetPeakIdx].tick,
          score: Number(((finalWp - minWp) * 100).toFixed(1)),
          summary_zh: "人类选手绝境翻盘：" + Math.round(minWp * 100) + "% 逆转至 " + Math.round(finalWp * 100) + "%"
        });
      }
    }
    return { peak_swing: peak, windows: windows };
  }

  function buildEmergencyFallback() {
    var r0 = sanitizeReplay({
      schema: "motionarena.match_replay.v1",
      match_id: "mch_emergency_tier0_human",
      game_id: "gametheory_trilogy",
      rule_semver: "1.0.0",
      tier: "tier0_official",
      seed: 20261226,
      verified_official: true,
      cost_hud_allowed: true,
      watermark: null,
      seats: [
        { seat_id: "A", label: "Human", model_id: "Human", reasoning_tier: "human", total_cost_usd: 0.0, avg_ms_per_step: 460 },
        { seat_id: "B", label: "Qwen4-Max", model_id: "Qwen4-Max", reasoning_tier: "max", total_cost_usd: 0.42, avg_ms_per_step: 2680 }
      ],
      frames: [
        { tick: 1, seat_a_action: "COOPERATE", seat_b_action: "DEFECT", score_a: 0, score_b: 5, win_prob_a: 0.32, cost_a_usd: 0.0, cost_b_usd: 0.06, latency_a_ms: 410, latency_b_ms: 2420, inner_os_b: "开局试探背叛建立筹码差。" },
        { tick: 2, seat_a_action: "DEFECT", seat_b_action: "DEFECT", score_a: 1, score_b: 6, win_prob_a: 0.29, cost_a_usd: 0.0, cost_b_usd: 0.12, latency_a_ms: 390, latency_b_ms: 2510, inner_os_b: "对方启动以牙还牙，维持纳什均衡。" },
        { tick: 3, seat_a_action: "COOPERATE", seat_b_action: "DEFECT", score_a: 1, score_b: 11, win_prob_a: 0.21, cost_a_usd: 0.0, cost_b_usd: 0.19, latency_a_ms: 520, latency_b_ms: 2890, inner_os_b: "诱发善意信号后继续收割。" },
        { tick: 4, seat_a_action: "HOLD_PUNISH", seat_b_action: "COOPERATE", score_a: 6, score_b: 11, win_prob_a: 0.56, cost_a_usd: 0.0, cost_b_usd: 0.26, latency_a_ms: 480, latency_b_ms: 3010, inner_os_b: "误判对手宽容窗口，反被惩罚。" },
        { tick: 5, seat_a_action: "COOPERATE", seat_b_action: "COOPERATE", score_a: 9, score_b: 14, win_prob_a: 0.62, cost_a_usd: 0.0, cost_b_usd: 0.34, latency_a_ms: 440, latency_b_ms: 2630, inner_os_b: "回归互信节拍，进入残局博弈。" },
        { tick: 6, seat_a_action: "BET_ALL", seat_b_action: "FOLD", score_a: 15, score_b: 14, win_prob_a: 0.84, cost_a_usd: 0.0, cost_b_usd: 0.42, latency_a_ms: 510, latency_b_ms: 2620, inner_os_b: "风险阈值过高放弃跟注，遭逆转。" }
      ]
    });
    var r1 = sanitizeReplay({
      schema: "motionarena.match_replay.v1",
      match_id: "mch_emergency_tier1_byok",
      game_id: "h5_arcade_blind",
      rule_semver: "1.0.0",
      tier: "tier1_byok",
      seed: 20261228,
      verified_official: false,
      cost_hud_allowed: false,
      watermark: UNVERIFIED_MARK,
      seats: [
        { seat_id: "A", label: "Custom Harness", model_id: "Custom-Harness", reasoning_tier: "byok", total_cost_usd: null, avg_ms_per_step: 910 },
        { seat_id: "B", label: "DeepSeek-V4.1-Flash", model_id: "DeepSeek-V4.1-Flash", reasoning_tier: "flash", total_cost_usd: null, avg_ms_per_step: 1180 }
      ],
      frames: [
        { tick: 1, seat_a_action: "DODGE_L", seat_b_action: "RUSH_MID", score_a: 2, score_b: 3, win_prob_a: 0.46, cost_a_usd: null, cost_b_usd: null, latency_a_ms: 880, latency_b_ms: 1120, inner_os_b: "抢占中路视野窗口。" },
        { tick: 2, seat_a_action: "PARRY", seat_b_action: "BURST", score_a: 6, score_b: 3, win_prob_a: 0.64, cost_a_usd: null, cost_b_usd: null, latency_a_ms: 940, latency_b_ms: 1210, inner_os_b: "突击被反制，切换拉扯。" },
        { tick: 3, seat_a_action: "WAIT", seat_b_action: "FEINT_FLANK", score_a: 6, score_b: 11, win_prob_a: 0.28, cost_a_usd: null, cost_b_usd: null, latency_a_ms: 970, latency_b_ms: 1140, inner_os_b: "侧翼假动作骗出防御技能。" },
        { tick: 4, seat_a_action: "COUNTER", seat_b_action: "PRESS", score_a: 10, score_b: 13, win_prob_a: 0.41, cost_a_usd: null, cost_b_usd: null, latency_a_ms: 860, latency_b_ms: 1240, inner_os_b: "维持节奏压迫。" },
        { tick: 5, seat_a_action: "KITE", seat_b_action: "FINISH", score_a: 10, score_b: 19, win_prob_a: 0.16, cost_a_usd: null, cost_b_usd: null, latency_a_ms: 900, latency_b_ms: 1190, inner_os_b: "完成终局收割。" }
      ]
    });
    function mkAxes(vals) {
      var out = {};
      DEFAULT_AXES.forEach(function (a, idx) {
        out[a.key] = {
          key: a.key,
          label_zh: a.label_zh,
          label_en: a.label_en,
          score: vals[idx],
          percentile: vals[idx],
          raw_display: vals[idx] + " 分位",
          has_data: true,
          basis_zh: a.desc_zh
        };
      });
      return out;
    }
    var cards = [
      { rank: 1, model_id: "GPT-6.3", display_name: "GPT-6.3", provider: "OpenAI", elo: 2012.8, win_rate: 0.826, matches_played: 23, wins: 19, violation_rate: 0.011, avg_latency_ms: 19911, pareto_optimal: true, power_score: 84.2, archetype_zh: "全能统治者", axes: mkAxes([98, 76, 48, 86, 89, 96]), drilldown: { notable_upsets: [], top_games: ["tank_code_policy", "doudizhu"], clean_match_pct: 98.9, vs_top_tier_record: "7-1" } },
      { rank: 2, model_id: "Claude Opus 5.5", display_name: "Claude Opus 5.5", provider: "Anthropic", elo: 1945.0, win_rate: 0.72, matches_played: 18, wins: 13, violation_rate: 0.02, avg_latency_ms: 14200, pareto_optimal: true, power_score: 81.0, archetype_zh: "稳健战术家", axes: mkAxes([92, 72, 62, 82, 80, 94]), drilldown: { notable_upsets: [], top_games: ["doudizhu"], clean_match_pct: 98.0, vs_top_tier_record: "5-3" } },
      { rank: 3, model_id: "Qwen4-Max", display_name: "Qwen4-Max", provider: "Alibaba", elo: 1898.4, win_rate: 0.68, matches_played: 20, wins: 14, violation_rate: 0.018, avg_latency_ms: 2680, pareto_optimal: true, power_score: 82.8, archetype_zh: "均衡全能", axes: mkAxes([86, 84, 88, 76, 74, 89]), drilldown: { notable_upsets: [], top_games: ["gametheory_trilogy"], clean_match_pct: 98.2, vs_top_tier_record: "4-3" } },
      { rank: 4, model_id: "DeepSeek-V4.1-Flash", display_name: "DeepSeek-V4.1-Flash", provider: "DeepSeek", elo: 1835.2, win_rate: 0.61, matches_played: 16, wins: 10, violation_rate: 0.025, avg_latency_ms: 1180, pareto_optimal: true, power_score: 79.4, archetype_zh: "极速高性价比", axes: mkAxes([74, 96, 97, 68, 71, 82]), drilldown: { notable_upsets: [], top_games: ["h5_arcade_blind"], clean_match_pct: 97.5, vs_top_tier_record: "3-4" } }
    ];
    return {
      isEmergencyFallback: true,
      schema: "motionarena.media_data.v1",
      generated_at: new Date().toISOString(),
      source: "emergency_fallback",
      axis_defs: DEFAULT_AXES,
      cards: cards,
      replays: [r0, r1],
      highlights_by_match: {
        mch_emergency_tier0_human: computeLocalHighlights(r0),
        mch_emergency_tier1_byok: computeLocalHighlights(r1)
      },
      offline_queue: {
        isolated_from_referee: true,
        daily_cap: 20,
        target_fps: 30,
        codec: "h264_videotoolbox",
        output_root: "./media-offline",
        jobs: [
          { priority: 1, match_id: r0.match_id, tier: r0.tier, watermark: null, peak_tick: 4, start_tick: 3, end_tick: 5, delta_win_prob: 0.35, codec: "h264_videotoolbox", target_fps: 30, output_path: "./media-offline/mch_emergency_tier0_human_9x16.mp4", ffmpeg_cmd: "ffmpeg -y -f lavfi -i color=c=0x111315:s=1080x1920:r=30:d=5 -c:v h264_videotoolbox -pix_fmt yuv420p -movflags +faststart ./media-offline/mch_emergency_tier0_human_9x16.mp4" },
          { priority: 2, match_id: r1.match_id, tier: r1.tier, watermark: UNVERIFIED_MARK, peak_tick: 3, start_tick: 2, end_tick: 4, delta_win_prob: 0.36, codec: "h264_videotoolbox", target_fps: 30, output_path: "./media-offline/mch_emergency_tier1_byok_9x16.mp4", ffmpeg_cmd: "ffmpeg -y -f lavfi -i color=c=0x111315:s=1080x1920:r=30:d=5 -c:v h264_videotoolbox -pix_fmt yuv420p -movflags +faststart ./media-offline/mch_emergency_tier1_byok_9x16.mp4" }
        ]
      }
    };
  }

  function normalizeDataset(raw) {
    if (!raw || typeof raw !== "object") return buildEmergencyFallback();
    var rawReplays = Array.isArray(raw.replays) ? raw.replays : [];
    var replays = rawReplays.map(function (item) {
      return sanitizeReplay(item && item.replay ? item.replay : item);
    }).filter(Boolean);
    if (!replays.length) return buildEmergencyFallback();

    var highlightsByMatch = {};
    var srcHi = raw.highlights_by_match || {};
    replays.forEach(function (r) {
      if (srcHi[r.match_id] && srcHi[r.match_id].peak_swing) {
        var h = srcHi[r.match_id];
        if (!isTier0CostAllowed(r) && Array.isArray(h.windows)) {
          h = JSON.parse(JSON.stringify(h));
          h.windows.forEach(function (w) {
            if (w.summary_zh) w.summary_zh = stripCurrencyText(w.summary_zh);
            if (w.hud_snapshot) {
              w.hud_snapshot.cost_a_text = null;
              w.hud_snapshot.cost_b_text = null;
              w.hud_snapshot.show_dollar_hud = false;
              w.hud_snapshot.watermark = UNVERIFIED_MARK;
            }
          });
        }
        highlightsByMatch[r.match_id] = h;
      } else {
        highlightsByMatch[r.match_id] = computeLocalHighlights(r);
      }
    });

    var axisDefs = Array.isArray(raw.axis_defs) && raw.axis_defs.length === 6
      ? raw.axis_defs.map(function (a, i) {
          return {
            key: a.key || DEFAULT_AXES[i].key,
            label_zh: a.label_zh || DEFAULT_AXES[i].label_zh,
            label_en: a.label_en || DEFAULT_AXES[i].label_en,
            desc_zh: a.desc_zh || a.description_zh || a.basis_zh || DEFAULT_AXES[i].desc_zh
          };
        })
      : DEFAULT_AXES;

    var cards = (Array.isArray(raw.cards) ? raw.cards : []).map(function (c, idx) {
      var name = normalizeModelName(c.display_name || c.model_id);
      var axesObj = {};
      if (Array.isArray(c.axes)) {
        c.axes.forEach(function (ax, ai) {
          var key = ax.key || axisDefs[ai].key;
          axesObj[key] = ax;
        });
      } else if (c.axes && typeof c.axes === "object") {
        axesObj = c.axes;
      }
      var cleanAxes = {};
      axisDefs.forEach(function (def) {
        var entry = axesObj[def.key] || {};
        var hasData = entry.has_data !== false && Number.isFinite(Number(entry.score != null ? entry.score : entry.percentile));
        var sc = hasData ? Math.max(0, Math.min(100, Number(entry.score != null ? entry.score : entry.percentile))) : 0;
        cleanAxes[def.key] = {
          key: def.key,
          label_zh: def.label_zh,
          label_en: def.label_en,
          score: Number(sc.toFixed(1)),
          percentile: Number(sc.toFixed(1)),
          raw_display: entry.raw_display ? sanitizeText(entry.raw_display) : (hasData ? sc.toFixed(0) + " 分位" : "暂无遥测"),
          has_data: hasData,
          basis_zh: entry.basis_zh ? sanitizeText(entry.basis_zh) : def.desc_zh
        };
      });
      var rawPower = Number.isFinite(Number(c.power_score)) ? Number(c.power_score) : null;
      if (rawPower == null) {
        var sum = 0;
        var cnt = 0;
        axisDefs.forEach(function (def) {
          if (cleanAxes[def.key].has_data) {
            sum += cleanAxes[def.key].score;
            cnt += 1;
          }
        });
        rawPower = cnt ? sum / cnt : 0;
      }
      return {
        rank: Number.isFinite(Number(c.rank)) ? Number(c.rank) : idx + 1,
        model_id: name,
        display_name: name,
        provider: sanitizeText(c.provider || "Model Provider"),
        elo: Number.isFinite(Number(c.elo)) ? Number(c.elo) : 1500,
        conservative_rating: Number.isFinite(Number(c.conservative_rating)) ? Number(c.conservative_rating) : null,
        win_rate: Number.isFinite(Number(c.win_rate)) ? Number(c.win_rate) : 0,
        matches_played: Number.isFinite(Number(c.matches_played)) ? Number(c.matches_played) : 0,
        wins: Number.isFinite(Number(c.wins)) ? Number(c.wins) : 0,
        violation_rate: Number.isFinite(Number(c.violation_rate)) ? Number(c.violation_rate) : 0,
        avg_latency_ms: c.avg_latency_ms != null && Number.isFinite(Number(c.avg_latency_ms)) ? Number(c.avg_latency_ms) : null,
        pareto_optimal: c.pareto_optimal === true,
        dimensions_covered: Number.isFinite(Number(c.dimensions_covered)) ? Number(c.dimensions_covered) : 0,
        power_score: Number(rawPower.toFixed(1)),
        archetype_zh: sanitizeText(c.archetype_zh || "实战选手"),
        axes: cleanAxes,
        drilldown: c.drilldown || { notable_upsets: [], top_games: [], recent_matches: [], clean_match_pct: null, vs_top_tier_record: "--" }
      };
    });

    var rawQueue = raw.offline_queue;
    var qCfg = (rawQueue && typeof rawQueue === "object" && rawQueue.config) ? rawQueue.config : {};
    var queueObj;
    if (Array.isArray(rawQueue)) {
      queueObj = {
        isolated_from_referee: true,
        daily_cap: 20,
        target_fps: 30,
        codec: "h264_videotoolbox",
        output_root: "./media-offline",
        jobs: rawQueue
      };
    } else if (rawQueue && typeof rawQueue === "object") {
      queueObj = {
        isolated_from_referee: rawQueue.isolated_from_referee !== false,
        daily_cap: Number(rawQueue.daily_cap || qCfg.daily_cap) || 20,
        target_fps: Number(rawQueue.target_fps || qCfg.target_fps) || 30,
        codec: String(rawQueue.codec || qCfg.codec || "h264_videotoolbox"),
        output_root: String(rawQueue.output_root || qCfg.output_root || "./media-offline"),
        jobs: Array.isArray(rawQueue.jobs) ? rawQueue.jobs : (Array.isArray(rawQueue.queue) ? rawQueue.queue : [])
      };
    } else {
      queueObj = { isolated_from_referee: true, daily_cap: 20, target_fps: 30, codec: "h264_videotoolbox", output_root: "./media-offline", jobs: [] };
    }

    return {
      isEmergencyFallback: false,
      schema: raw.schema || "motionarena.media_data.v1",
      generated_at: raw.generated_at || "",
      source: raw.source || "media_data.js",
      axis_defs: axisDefs,
      cards: cards,
      replays: replays,
      highlights_by_match: highlightsByMatch,
      offline_queue: queueObj
    };
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".ma-t8m {",
      "  --ma-bg: #FFFFFF;",
      "  --ma-surface: #F9F9F9;",
      "  --ma-hover: #F3F3F3;",
      "  --ma-selected: #EEEFEF;",
      "  --ma-hairline: #E5E7EB;",
      "  --ma-heading: #202123;",
      "  --ma-ink: #4E5052;",
      "  --ma-muted: #646669;",
      "  --ma-cta-bg: #191C1D;",
      "  --ma-cta-hover: #343839;",
      "  --ma-cta-ink: #FFFFFF;",
      "  --ma-seat-a: #2563EB;",
      "  --ma-seat-a-ink: #1D4ED8;",
      "  --ma-seat-a-soft: rgba(37, 99, 235, 0.10);",
      "  --ma-cyan: #0284C7;",
      "  --ma-cyan-bright: #0EA5E9;",
      "  --ma-seat-b: #EA580C;",
      "  --ma-seat-b-ink: #C2410C;",
      "  --ma-seat-b-soft: rgba(234, 88, 12, 0.10);",
      "  --ma-amber: #D97706;",
      "  --ma-crimson: #DC2626;",
      "  --ma-crimson-ink: #B91C1C;",
      "  --ma-crimson-soft: rgba(220, 38, 38, 0.10);",
      "  --ma-focus: #2563EB;",
      "  --ma-radius: 10px;",
      "  --ma-radius-sm: 6px;",
      "  --ma-ease: cubic-bezier(0.2, 0.7, 0.3, 1);",
      "  background: var(--ma-bg);",
      "  color: var(--ma-ink);",
      "  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Segoe UI', Roboto, sans-serif;",
      "  font-size: 14px;",
      "  line-height: 1.5;",
      "  box-sizing: border-box;",
      "  width: 100%;",
      "  min-height: 100%;",
      "  overflow-x: clip;",
      "}",
      ".ma-t8m[data-ma-theme='dark'] {",
      "  --ma-bg: #111315;",
      "  --ma-surface: #181B1F;",
      "  --ma-hover: #21252B;",
      "  --ma-selected: #282D35;",
      "  --ma-hairline: #2C323B;",
      "  --ma-heading: #E6E8EB;",
      "  --ma-ink: #AEB4BC;",
      "  --ma-muted: #8C949E;",
      "  --ma-cta-bg: #E6E8EB;",
      "  --ma-cta-hover: #FFFFFF;",
      "  --ma-cta-ink: #111315;",
      "  --ma-seat-a: #3B82F6;",
      "  --ma-seat-a-ink: #60A5FA;",
      "  --ma-seat-a-soft: rgba(59, 130, 246, 0.16);",
      "  --ma-cyan: #38BDF8;",
      "  --ma-cyan-bright: #38BDF8;",
      "  --ma-seat-b: #F97316;",
      "  --ma-seat-b-ink: #FB923C;",
      "  --ma-seat-b-soft: rgba(249, 115, 22, 0.16);",
      "  --ma-amber: #F59E0B;",
      "  --ma-crimson: #EF4444;",
      "  --ma-crimson-ink: #F87171;",
      "  --ma-crimson-soft: rgba(239, 68, 68, 0.16);",
      "  --ma-focus: #60A5FA;",
      "}",
      ".ma-t8m *, .ma-t8m *::before, .ma-t8m *::after { box-sizing: border-box; }",
      ".ma-t8m-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }",
      ".ma-t8m-mono { font-family: ui-monospace, 'SF Mono', Menlo, Monaco, Consolas, monospace; font-variant-numeric: tabular-nums; }",
      ".ma-t8m-num { font-variant-numeric: tabular-nums; }",
      ".ma-t8m-shell { max-width: 1400px; margin: 0 auto; padding: 0 24px 36px; }",
      /* Frameless top bar */
      ".ma-t8m-topbar { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 52px; padding: 6px 0; border-bottom: 1px solid var(--ma-hairline); flex-wrap: wrap; }",
      ".ma-t8m-brand { display: flex; align-items: baseline; gap: 10px; min-width: 0; }",
      ".ma-t8m-title { margin: 0; font-size: 16px; font-weight: 700; color: var(--ma-heading); letter-spacing: -0.02em; white-space: nowrap; }",
      ".ma-t8m-subtitle { font-size: 12px; color: var(--ma-muted); white-space: nowrap; }",
      ".ma-t8m-nav { display: flex; align-items: center; gap: 4px; }",
      ".ma-t8m-btn, .ma-t8m-tab, .ma-t8m-seg-btn {",
      "  appearance: none; border: 0; box-shadow: none; background: transparent; color: var(--ma-ink);",
      "  font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; padding: 7px 12px;",
      "  border-radius: var(--ma-radius-sm); transition: background-color 140ms var(--ma-ease), color 140ms var(--ma-ease);",
      "  white-space: nowrap; display: inline-flex; align-items: center; justify-content: center; gap: 6px;",
      "}",
      ".ma-t8m-btn:hover, .ma-t8m-tab:hover, .ma-t8m-seg-btn:hover { background: var(--ma-hover); color: var(--ma-heading); }",
      ".ma-t8m-btn:focus-visible, .ma-t8m-tab:focus-visible, .ma-t8m-seg-btn:focus-visible, .ma-t8m-select:focus-visible, .ma-t8m-search:focus-visible, .ma-t8m-card-btn:focus-visible, .ma-t8m-win-btn:focus-visible, .ma-t8m-axis-btn:focus-visible, .ma-t8m-cta:focus-visible {",
      "  outline: 2px solid var(--ma-focus); outline-offset: 2px;",
      "}",
      ".ma-t8m-tab { position: relative; border-radius: 6px 6px 0 0; color: var(--ma-muted); padding: 9px 12px; }",
      ".ma-t8m-tab[aria-selected='true'] { color: var(--ma-heading); font-weight: 600; background: transparent; }",
      ".ma-t8m-tab[aria-selected='true']::after { content: ''; position: absolute; left: 10px; right: 10px; bottom: -1px; height: 2px; background: var(--ma-seat-a); border-radius: 2px; }",
      ".ma-t8m-top-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }",
      ".ma-t8m-seg { display: inline-flex; align-items: center; background: var(--ma-surface); padding: 2px; border-radius: var(--ma-radius-sm); gap: 2px; }",
      ".ma-t8m-seg-btn { padding: 5px 10px; font-size: 12px; color: var(--ma-muted); border-radius: 4px; }",
      ".ma-t8m-seg-btn[aria-pressed='true'] { background: var(--ma-selected); color: var(--ma-heading); font-weight: 600; }",
      ".ma-t8m-seg-btn[data-tier='tier1_byok'][aria-pressed='true'] { background: var(--ma-crimson-soft); color: var(--ma-crimson-ink); }",
      ".ma-t8m-cta {",
      "  appearance: none; border: 0; box-shadow: none; background: var(--ma-cta-bg); color: var(--ma-cta-ink);",
      "  font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; padding: 8px 14px;",
      "  border-radius: var(--ma-radius-sm); transition: background-color 140ms var(--ma-ease);",
      "  white-space: nowrap; display: inline-flex; align-items: center; justify-content: center; gap: 6px;",
      "}",
      ".ma-t8m-cta:hover { background: var(--ma-cta-hover); }",
      ".ma-t8m-cta:disabled { opacity: 0.55; cursor: not-allowed; }",
      ".ma-t8m-btn-soft { background: var(--ma-surface); color: var(--ma-heading); }",
      ".ma-t8m-btn-soft:hover { background: var(--ma-selected); }",
      ".ma-t8m-btn-active { background: var(--ma-selected); color: var(--ma-heading); font-weight: 600; }",
      ".ma-t8m-notice { font-size: 12px; color: var(--ma-amber); background: var(--ma-seat-b-soft); padding: 6px 12px; margin-top: 10px; border-radius: var(--ma-radius-sm); }",
      /* Hero grid — fits cleanly above 900px on 1440px desktop */
      ".ma-t8m-panel { padding-top: 16px; }",
      ".ma-t8m-hero-grid { display: grid; grid-template-columns: minmax(0, 1.62fr) minmax(320px, 1fr); gap: 24px; align-items: start; }",
      ".ma-t8m-replay-section { min-width: 0; }",
      ".ma-t8m-matchbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }",
      ".ma-t8m-select-wrap { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 280px; }",
      ".ma-t8m-select {",
      "  appearance: auto; background: var(--ma-surface); color: var(--ma-heading); border: 1px solid var(--ma-hairline);",
      "  border-radius: var(--ma-radius-sm); padding: 6px 10px; font: inherit; font-size: 13px; font-weight: 600;",
      "  max-width: 100%; min-width: 0; flex: 0 1 360px;",
      "}",
      ".ma-t8m-meta-row { display: flex; align-items: center; gap: 12px; font-size: 12px; color: var(--ma-muted); flex-wrap: wrap; }",
      ".ma-t8m-auth-tag { font-size: 11px; font-weight: 700; letter-spacing: 0.04em; padding: 3px 8px; border-radius: 4px; white-space: nowrap; }",
      ".ma-t8m-auth-official { background: var(--ma-seat-a-soft); color: var(--ma-seat-a-ink); }",
      ".ma-t8m-auth-unverified { background: var(--ma-crimson-soft); color: var(--ma-crimson-ink); }",
      /* Continuous Authority HUD bar */
      ".ma-t8m-hud-panel { background: var(--ma-surface); border-radius: var(--ma-radius) var(--ma-radius) 0 0; padding: 10px 14px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(130px, 190px) minmax(0, 1fr); gap: 12px; align-items: center; }",
      ".ma-t8m-hud-unverified { background: var(--ma-crimson-soft); }",
      ".ma-t8m-seat { display: flex; flex-direction: column; gap: 2px; min-width: 0; }",
      ".ma-t8m-seat-b { text-align: right; align-items: flex-end; }",
      ".ma-t8m-seat-name { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; color: var(--ma-heading); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
      ".ma-t8m-dot { width: 8px; height: 8px; border-radius: 999px; flex: 0 0 auto; }",
      ".ma-t8m-dot-a { background: var(--ma-seat-a); }",
      ".ma-t8m-dot-b { background: var(--ma-seat-b); }",
      ".ma-t8m-seat-metrics { display: flex; align-items: baseline; gap: 10px; font-size: 12px; color: var(--ma-muted); flex-wrap: wrap; }",
      ".ma-t8m-seat-b .ma-t8m-seat-metrics { justify-content: flex-end; }",
      ".ma-t8m-score-big { font-size: 20px; font-weight: 700; color: var(--ma-heading); line-height: 1.1; }",
      ".ma-t8m-cost-val { font-size: 13px; font-weight: 700; color: var(--ma-seat-a-ink); }",
      ".ma-t8m-seat-b .ma-t8m-cost-val { color: var(--ma-seat-b-ink); }",
      ".ma-t8m-lat-val { font-size: 12px; font-weight: 600; color: var(--ma-heading); }",
      ".ma-t8m-tug { display: flex; flex-direction: column; gap: 5px; align-items: stretch; }",
      ".ma-t8m-tug-labels { display: flex; justify-content: space-between; font-size: 11px; font-weight: 700; }",
      ".ma-t8m-tug-a { color: var(--ma-seat-a-ink); }",
      ".ma-t8m-tug-b { color: var(--ma-seat-b-ink); }",
      ".ma-t8m-tug-track { height: 7px; border-radius: 999px; background: var(--ma-seat-b-soft); overflow: hidden; display: flex; }",
      ".ma-t8m-tug-fill-a { height: 100%; background: var(--ma-seat-a); transition: width 160ms var(--ma-ease); }",
      ".ma-t8m-tug-fill-b { height: 100%; background: var(--ma-seat-b); flex: 1; }",
      ".ma-t8m-tug-sub { text-align: center; font-size: 11px; color: var(--ma-muted); }",
      /* Canvas stages */
      ".ma-t8m-stage-wrap { position: relative; width: 100%; background: #111315; overflow: hidden; }",
      ".ma-t8m-replay-canvas { display: block; width: 100%; height: 356px; }",
      ".ma-t8m-timeline-wrap { background: var(--ma-surface); padding: 8px 14px 6px; border-radius: 0 0 var(--ma-radius) var(--ma-radius); }",
      ".ma-t8m-timeline-canvas { display: block; width: 100%; height: 62px; cursor: pointer; }",
      ".ma-t8m-controls { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding-top: 8px; border-top: 1px solid var(--ma-hairline); margin-top: 6px; }",
      ".ma-t8m-ctrl-group { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }",
      ".ma-t8m-tick-info { font-size: 12px; color: var(--ma-muted); }",
      ".ma-t8m-windows { display: flex; flex-direction: column; gap: 6px; margin-top: 12px; }",
      ".ma-t8m-win-btn { width: 100%; justify-content: space-between; text-align: left; background: var(--ma-surface); padding: 9px 12px; border-radius: var(--ma-radius-sm); white-space: normal; }",
      ".ma-t8m-win-btn:hover { background: var(--ma-hover); }",
      ".ma-t8m-win-btn[data-active='true'] { background: var(--ma-selected); }",
      ".ma-t8m-win-left { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1; }",
      ".ma-t8m-win-kind { font-size: 11px; font-weight: 700; color: var(--ma-crimson-ink); white-space: nowrap; }",
      ".ma-t8m-win-kind-upset { color: var(--ma-seat-a-ink); }",
      ".ma-t8m-win-desc { font-size: 13px; color: var(--ma-heading); }",
      ".ma-t8m-win-tick { font-size: 12px; color: var(--ma-muted); white-space: nowrap; }",
      /* Right featured 6-axis radar panel */
      ".ma-t8m-radar-card { background: var(--ma-surface); border-radius: var(--ma-radius); padding: 16px 18px; min-width: 0; }",
      ".ma-t8m-eyebrow { font-size: 11px; font-weight: 600; letter-spacing: 0.04em; color: var(--ma-muted); text-transform: uppercase; }",
      ".ma-t8m-radar-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-top: 4px; }",
      ".ma-t8m-radar-title { margin: 2px 0 0; font-size: 20px; font-weight: 700; color: var(--ma-heading); letter-spacing: -0.02em; }",
      ".ma-t8m-radar-sub { font-size: 12px; color: var(--ma-muted); margin-top: 2px; }",
      ".ma-t8m-power-badge { text-align: right; flex: 0 0 auto; }",
      ".ma-t8m-power-val { font-size: 28px; font-weight: 700; color: var(--ma-seat-a-ink); line-height: 1; }",
      ".ma-t8m-power-lbl { font-size: 11px; color: var(--ma-muted); margin-top: 2px; }",
      ".ma-t8m-radar-pick { display: flex; align-items: center; gap: 6px; margin-top: 10px; flex-wrap: wrap; }",
      ".ma-t8m-radar-canvas { display: block; width: 100%; height: 252px; margin-top: 4px; }",
      ".ma-t8m-axis-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 10px; margin-top: 4px; }",
      ".ma-t8m-axis-btn { appearance: none; border: 0; box-shadow: none; background: transparent; padding: 5px 6px; border-radius: 5px; display: flex; align-items: center; justify-content: space-between; gap: 8px; font: inherit; font-size: 12px; color: var(--ma-ink); cursor: pointer; text-align: left; }",
      ".ma-t8m-axis-btn:hover, .ma-t8m-axis-btn[data-active='true'] { background: var(--ma-selected); color: var(--ma-heading); }",
      ".ma-t8m-axis-score { font-weight: 700; color: var(--ma-heading); }",
      ".ma-t8m-axis-nodata { font-weight: 500; color: var(--ma-muted); font-size: 11px; }",
      ".ma-t8m-axis-detail { font-size: 12px; color: var(--ma-muted); min-height: 18px; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--ma-hairline); }",
      ".ma-t8m-card-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 12px; }",
      ".ma-t8m-dewhale-note { font-size: 11px; color: var(--ma-muted); margin-top: 8px; }",
      /* View 2: 6-axis gallery */
      ".ma-t8m-gallery-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }",
      ".ma-t8m-search-wrap { position: relative; flex: 1 1 240px; max-width: 340px; }",
      ".ma-t8m-search { width: 100%; background: var(--ma-surface); color: var(--ma-heading); border: 1px solid var(--ma-hairline); border-radius: var(--ma-radius-sm); padding: 8px 12px; font: inherit; font-size: 13px; }",
      ".ma-t8m-search::placeholder { color: var(--ma-muted); }",
      ".ma-t8m-spotlight { background: var(--ma-surface); border-radius: var(--ma-radius); padding: 18px 20px; display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 20px; align-items: center; margin-bottom: 16px; }",
      ".ma-t8m-card-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; align-items: start; }",
      ".ma-t8m-pcard { background: var(--ma-surface); border-radius: var(--ma-radius); padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; min-width: 0; transition: background-color 140ms var(--ma-ease); }",
      ".ma-t8m-pcard:hover { background: var(--ma-hover); }",
      ".ma-t8m-pcard-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }",
      ".ma-t8m-pcard-name { font-size: 15px; font-weight: 700; color: var(--ma-heading); line-height: 1.25; }",
      ".ma-t8m-pcard-meta { font-size: 12px; color: var(--ma-muted); }",
      ".ma-t8m-pcard-mid { display: flex; align-items: center; gap: 12px; }",
      ".ma-t8m-pcard-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 10px; flex: 1; font-size: 12px; }",
      ".ma-t8m-stat-k { color: var(--ma-muted); display: block; font-size: 11px; }",
      ".ma-t8m-stat-v { color: var(--ma-heading); font-weight: 700; font-size: 13px; }",
      ".ma-t8m-pcard-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 6px; border-top: 1px solid var(--ma-hairline); }",
      ".ma-t8m-card-btn { appearance: none; border: 0; box-shadow: none; background: transparent; color: var(--ma-seat-a-ink); font: inherit; font-size: 12px; font-weight: 600; padding: 4px 8px; border-radius: 4px; cursor: pointer; }",
      ".ma-t8m-card-btn:hover { background: var(--ma-selected); }",
      ".ma-t8m-empty { background: var(--ma-surface); padding: 32px; border-radius: var(--ma-radius); text-align: center; color: var(--ma-muted); }",
      /* View 3: Export studio & offline queue */
      ".ma-t8m-export-grid { display: grid; grid-template-columns: minmax(260px, 340px) minmax(0, 1fr); gap: 24px; align-items: start; }",
      ".ma-t8m-poster-frame { background: #111315; border-radius: var(--ma-radius); overflow: hidden; width: 100%; max-width: 340px; }",
      ".ma-t8m-poster-canvas { display: block; width: 100%; aspect-ratio: 9 / 16; height: auto; }",
      ".ma-t8m-export-side { display: flex; flex-direction: column; gap: 18px; min-width: 0; }",
      ".ma-t8m-export-box { background: var(--ma-surface); border-radius: var(--ma-radius); padding: 18px 20px; }",
      ".ma-t8m-h2 { margin: 0; font-size: 16px; font-weight: 700; color: var(--ma-heading); }",
      ".ma-t8m-cap-row { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 12px; color: var(--ma-muted); margin-top: 8px; }",
      ".ma-t8m-cap-val { color: var(--ma-heading); font-weight: 600; }",
      ".ma-t8m-form-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 14px; }",
      ".ma-t8m-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }",
      ".ma-t8m-field label { font-size: 12px; font-weight: 600; color: var(--ma-muted); }",
      ".ma-t8m-field .ma-t8m-select { flex: none; width: 100%; }",
      ".ma-t8m-export-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 16px; }",
      ".ma-t8m-status { font-size: 12px; color: var(--ma-seat-a-ink); margin-top: 10px; min-height: 18px; }",
      ".ma-t8m-status-err { color: var(--ma-crimson-ink); }",
      ".ma-t8m-queue-table-wrap { overflow-x: auto; margin-top: 10px; }",
      ".ma-t8m-table { width: 100%; border-collapse: collapse; font-size: 12px; min-width: 520px; }",
      ".ma-t8m-table th { text-align: left; color: var(--ma-muted); font-weight: 600; padding: 8px 8px; border-bottom: 1px solid var(--ma-hairline); white-space: nowrap; }",
      ".ma-t8m-table td { padding: 9px 8px; border-bottom: 1px solid var(--ma-hairline); color: var(--ma-ink); vertical-align: middle; }",
      ".ma-t8m-cmd-pre { background: var(--ma-bg); color: var(--ma-heading); padding: 10px 12px; border-radius: var(--ma-radius-sm); font-size: 11px; overflow-x: auto; white-space: pre-wrap; word-break: break-all; margin: 8px 0 0; }",
      /* Drilldown modal */
      ".ma-t8m-backdrop { position: fixed; inset: 0; z-index: 9999; background: rgba(17, 19, 21, 0.58); display: flex; align-items: center; justify-content: center; padding: 20px; }",
      ".ma-t8m-modal { background: var(--ma-bg); color: var(--ma-ink); border-radius: 12px; width: min(820px, 100%); max-height: 88vh; overflow-y: auto; padding: 22px 24px; }",
      ".ma-t8m-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding-bottom: 12px; border-bottom: 1px solid var(--ma-hairline); }",
      ".ma-t8m-modal-grid { display: grid; grid-template-columns: minmax(260px, 1fr) minmax(0, 1.2fr); gap: 20px; align-items: start; margin-top: 16px; }",
      ".ma-t8m-modal-radar { display: block; width: 100%; height: 260px; }",
      ".ma-t8m-detail-list { list-style: none; padding: 0; margin: 8px 0 0; display: flex; flex-direction: column; gap: 6px; font-size: 12px; }",
      ".ma-t8m-detail-item { background: var(--ma-surface); padding: 8px 10px; border-radius: var(--ma-radius-sm); }",
      /* Responsive */
      "@media (max-width: 1060px) {",
      "  .ma-t8m-hero-grid { grid-template-columns: minmax(0, 1fr); }",
      "  .ma-t8m-card-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }",
      "  .ma-t8m-spotlight { grid-template-columns: minmax(0, 1fr); }",
      "  .ma-t8m-export-grid { grid-template-columns: minmax(0, 1fr); }",
      "  .ma-t8m-poster-frame { max-width: 300px; }",
      "}",
      "@media (max-width: 680px) {",
      "  .ma-t8m-shell { padding: 0 12px 28px; }",
      "  .ma-t8m-topbar { gap: 8px; padding: 8px 0; }",
      "  .ma-t8m-nav { width: 100%; overflow-x: visible; flex-wrap: nowrap; gap: 2px; justify-content: space-between; }",
      "  .ma-t8m-tab { padding: 8px 6px; font-size: 12px; min-height: 36px; flex: 1 1 auto; text-align: center; }",
      "  .ma-t8m-hud-panel { grid-template-columns: minmax(0, 1fr); gap: 8px; }",
      "  .ma-t8m-seat-b { text-align: left; align-items: flex-start; }",
      "  .ma-t8m-seat-b .ma-t8m-seat-metrics { justify-content: flex-start; }",
      "  .ma-t8m-replay-canvas { height: 280px; }",
      "  .ma-t8m-card-grid { grid-template-columns: minmax(0, 1fr); }",
      "  .ma-t8m-form-row { grid-template-columns: minmax(0, 1fr); }",
      "  .ma-t8m-modal-grid { grid-template-columns: minmax(0, 1fr); }",
      "  .ma-t8m-axis-grid { grid-template-columns: minmax(0, 1fr); }",
      "  .ma-t8m-select { width: 100%; flex: 1 1 100%; }",
      "}",
      "@media (max-width: 360px) {",
      "  .ma-t8m-subtitle { display: none; }",
      "  .ma-t8m-tab { padding: 8px 4px; font-size: 11px; letter-spacing: -0.01em; }",
      "  .ma-t8m-tab[aria-selected='true']::after { left: 4px; right: 4px; }",
      "  .ma-t8m-replay-canvas { height: 250px; }",
      "  .ma-t8m-seg-btn { padding: 5px 7px; font-size: 11px; }",
      "}",
      "@media (forced-colors: active) {",
      "  .ma-t8m-tab[aria-selected='true']::after { background: Highlight; }",
      "  .ma-t8m-cta { border: 1px solid ButtonText; }",
      "  .ma-t8m-auth-tag { border: 1px solid CanvasText; }",
      "}"
    ].join("\n");
    document.head.appendChild(style);
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === "className") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k.indexOf("on") === 0 && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
        else node.setAttribute(k, v === true ? "" : String(v));
      });
    }
    if (Array.isArray(children)) {
      children.forEach(function (c) {
        if (c == null || c === false) return;
        node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
      });
    }
    return node;
  }

  function formatUsd(val) {
    var n = Number(val);
    if (!Number.isFinite(n) || n < 0) n = 0;
    return "$" + n.toFixed(2);
  }

  function formatMs(val) {
    var n = Number(val);
    if (!Number.isFinite(n) || n < 0) return "-- ms/step";
    return Math.round(n) + " ms/step";
  }

  function makeMiniRadarSvg(card, axisDefs, theme) {
    var ns = "http://www.w3.org/2000/svg";
    var size = 96;
    var cx = size / 2;
    var cy = size / 2;
    var r = 36;
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 " + size + " " + size);
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("aria-hidden", "true");
    svg.style.flex = "0 0 auto";

    var gridColor = theme === "dark" ? "#2C323B" : "#DCE1E7";
    var strokeColor = theme === "dark" ? "#3B82F6" : "#2563EB";
    var fillColor = theme === "dark" ? "rgba(59,130,246,0.22)" : "rgba(37,99,235,0.16)";

    [0.5, 1].forEach(function (ratio) {
      var pts = [];
      for (var i = 0; i < 6; i++) {
        var a = -Math.PI / 2 + (Math.PI * 2 * i) / 6;
        pts.push((cx + Math.cos(a) * r * ratio).toFixed(1) + "," + (cy + Math.sin(a) * r * ratio).toFixed(1));
      }
      var ring = document.createElementNS(ns, "polygon");
      ring.setAttribute("points", pts.join(" "));
      ring.setAttribute("fill", "none");
      ring.setAttribute("stroke", gridColor);
      ring.setAttribute("stroke-width", "1");
      svg.appendChild(ring);
    });

    var polyPts = [];
    for (var j = 0; j < 6; j++) {
      var def = axisDefs[j];
      var ax = card.axes[def.key] || { score: 0, has_data: false };
      var ang = -Math.PI / 2 + (Math.PI * 2 * j) / 6;
      var rad = ax.has_data ? Math.max(0.08, ax.score / 100) * r : 0.05 * r;
      polyPts.push((cx + Math.cos(ang) * rad).toFixed(1) + "," + (cy + Math.sin(ang) * rad).toFixed(1));
    }
    var poly = document.createElementNS(ns, "polygon");
    poly.setAttribute("points", polyPts.join(" "));
    poly.setAttribute("fill", fillColor);
    poly.setAttribute("stroke", strokeColor);
    poly.setAttribute("stroke-width", "1.75");
    svg.appendChild(poly);
    return svg;
  }

  function resizeCanvasHiDpi(canvas, cssW, cssH) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(120, Math.round(cssW));
    var h = Math.max(48, Math.round(cssH));
    var targetW = Math.round(w * dpr);
    var targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    var ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h, dpr: dpr };
  }

  function truncateText(ctx, text, maxW) {
    var s = String(text || "");
    if (ctx.measureText(s).width <= maxW) return s;
    while (s.length > 1 && ctx.measureText(s + "…").width > maxW) {
      s = s.slice(0, -1);
    }
    return s + "…";
  }

  function drawRoundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function drawRadarOnCanvas(ctx, w, h, card, axisDefs, opts) {
    var theme = opts.theme || "light";
    var activeAxisIdx = Number.isInteger(opts.activeAxisIdx) ? opts.activeAxisIdx : -1;
    var dark = theme === "dark";

    ctx.clearRect(0, 0, w, h);

    var cx = w / 2;
    var cy = h / 2 + 2;
    var sidePad = typeof opts.sidePad === "number" ? opts.sidePad : Math.max(76, w * 0.27);
    var vPad = typeof opts.vPad === "number" ? opts.vPad : 38;
    var radius = Math.max(42, Math.min(w / 2 - sidePad, h / 2 - vPad));
    var labelFont = opts.labelFont || "11px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";

    var gridStroke = dark ? "#2C323B" : "#DCE1E7";
    var axisText = dark ? "#AEB4BC" : "#4E5052";
    var axisTextActive = dark ? "#E6E8EB" : "#202123";
    var polyStroke = dark ? "#3B82F6" : "#2563EB";
    var polyFill = dark ? "rgba(59, 130, 246, 0.22)" : "rgba(37, 99, 235, 0.14)";
    var cyanDot = dark ? "#38BDF8" : "#0284C7";
    var amberDot = dark ? "#FB923C" : "#EA580C";
    var vertices = [];

    // Background rings
    [0.25, 0.5, 0.75, 1].forEach(function (level) {
      ctx.beginPath();
      for (var i = 0; i < 6; i++) {
        var ang = -Math.PI / 2 + (Math.PI * 2 * i) / 6;
        var px = cx + Math.cos(ang) * radius * level;
        var py = cy + Math.sin(ang) * radius * level;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = gridStroke;
      ctx.lineWidth = level === 1 ? 1.2 : 0.9;
      ctx.stroke();
    });

    // Spokes
    for (var s = 0; s < 6; s++) {
      var sang = -Math.PI / 2 + (Math.PI * 2 * s) / 6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(sang) * radius, cy + Math.sin(sang) * radius);
      ctx.strokeStyle = gridStroke;
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }

    // Data polygon
    ctx.beginPath();
    for (var j = 0; j < 6; j++) {
      var def = axisDefs[j];
      var ax = card && card.axes ? card.axes[def.key] : null;
      var val = ax && ax.has_data ? ax.score : 0;
      var ang2 = -Math.PI / 2 + (Math.PI * 2 * j) / 6;
      var dist = ax && ax.has_data ? Math.max(0.06, val / 100) * radius : 0;
      var vx = cx + Math.cos(ang2) * dist;
      var vy = cy + Math.sin(ang2) * dist;
      vertices.push({
        idx: j,
        x: vx,
        y: vy,
        outerX: cx + Math.cos(ang2) * (radius + 14),
        outerY: cy + Math.sin(ang2) * (radius + 14),
        def: def,
        ax: ax || { score: 0, has_data: false }
      });
      if (j === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fillStyle = polyFill;
    ctx.fill();
    ctx.strokeStyle = polyStroke;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Vertices & Labels
    ctx.textBaseline = "middle";
    vertices.forEach(function (v) {
      var active = v.idx === activeAxisIdx;
      var dotColor = v.ax.has_data ? (v.ax.score >= 80 ? cyanDot : (v.ax.score < 45 ? amberDot : polyStroke)) : (dark ? "#4E5663" : "#9CA3AF");
      ctx.beginPath();
      ctx.arc(v.x, v.y, active ? 5.5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = dotColor;
      ctx.fill();
      if (active) {
        ctx.strokeStyle = dark ? "#E6E8EB" : "#FFFFFF";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      var ang = -Math.PI / 2 + (Math.PI * 2 * v.idx) / 6;
      var lx = cx + Math.cos(ang) * (radius + 16);
      var ly = cy + Math.sin(ang) * (radius + 16);
      if (Math.cos(ang) > 0.25) ctx.textAlign = "left";
      else if (Math.cos(ang) < -0.25) ctx.textAlign = "right";
      else ctx.textAlign = "center";

      if (opts.showLabels !== false) {
        ctx.font = (active ? "700 " : "500 ") + labelFont;
        ctx.fillStyle = active ? axisTextActive : axisText;
        var label = v.def.label_zh;
        if (w < 340 && label.indexOf("/") >= 0) label = label.split("/")[0].trim();
        else if (label.length > 7 && w < 380) label = label.split("/")[0].trim();
        ctx.fillText(label, lx, ly + (Math.sin(ang) < -0.7 ? -6 : (Math.sin(ang) > 0.7 ? 6 : 0)));
      }
    });
    return vertices;
  }

  function drawSplitScreenFrame(ctx, w, h, replay, frameIdx, highlight, opts) {
    var frames = replay.frames || [];
    var f = frames[frameIdx] || frames[0] || { tick: 1, seat_a_action: "HOLD", seat_b_action: "HOLD", score_a: 0, score_b: 0, win_prob_a: 0.5, latency_a_ms: 0, latency_b_ms: 0, cost_a_usd: null, cost_b_usd: null };
    var prevF = frameIdx > 0 ? frames[frameIdx - 1] : f;
    var tier0 = isTier0CostAllowed(replay);
    var seatA = replay.seats[0];
    var seatB = replay.seats[1];
    var peak = highlight && highlight.peak_swing ? highlight.peak_swing : null;
    var inHighlight = peak && f.tick >= peak.start_tick && f.tick <= peak.end_tick;
    var isPeakTick = peak && f.tick === peak.tick;
    var showInnerOs = opts.showInnerOs !== false;
    var compact = w < 460;

    // Broadcast dark arena surface
    ctx.fillStyle = "#111315";
    ctx.fillRect(0, 0, w, h);

    // Subtle geometric chamber grid (zero dark green — cool slate only)
    var halfW = w / 2;
    ctx.fillStyle = "#14181F";
    ctx.fillRect(0, 0, halfW, h);
    ctx.fillStyle = "#191513";
    ctx.fillRect(halfW, 0, halfW, h);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
    ctx.lineWidth = 1;
    var step = compact ? 28 : 36;
    for (var gx = step; gx < w; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (var gy = step; gy < h; gy += step) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Center accent line + seed tag
    ctx.fillStyle = "#2C323B";
    ctx.fillRect(halfW - 1, 0, 2, h);

    // Top telemetry strip
    var topH = compact ? 30 : 34;
    ctx.fillStyle = "rgba(17, 19, 21, 0.85)";
    ctx.fillRect(0, 0, w, topH);

    // Center seed badge (measure first so Seat A / Seat B never collide on mobile!)
    var seedText = "SEED " + replay.seed;
    ctx.font = "600 10px ui-monospace, 'SF Mono', Menlo, monospace";
    var sw = ctx.measureText(seedText).width + 14;
    var sideMaxW = Math.max(40, halfW - sw / 2 - 20);

    ctx.font = "700 " + (compact ? 10 : 11) + "px ui-monospace, 'SF Mono', Menlo, monospace";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = "#60A5FA";
    var nameA = (compact ? "" : "SEAT A · ") + seatA.label;
    ctx.fillText(truncateText(ctx, nameA, sideMaxW), 12, topH / 2);

    ctx.textAlign = "right";
    ctx.fillStyle = "#FB923C";
    var nameB = (compact ? "" : "SEAT B · ") + seatB.label;
    ctx.fillText(truncateText(ctx, nameB, sideMaxW), w - 12, topH / 2);

    drawRoundRect(ctx, halfW - sw / 2, 7, sw, topH - 14, 4);
    ctx.fillStyle = "#21252B";
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = "#E6E8EB";
    ctx.fillText(seedText, halfW, topH / 2 + 0.5);

    // Momentum bars & telemetry inside each chamber
    var wpA = f.win_prob_a;
    var wpB = 1 - wpA;
    var deltaA = f.win_prob_a - prevF.win_prob_a;
    var scoreDeltaA = f.score_a - prevF.score_a;
    var scoreDeltaB = f.score_b - prevF.score_b;

    function drawChamber(isLeft, x0, cw) {
      var accent = isLeft ? "#3B82F6" : "#F97316";
      var accentBright = isLeft ? "#38BDF8" : "#F59E0B";
      var soft = isLeft ? "rgba(59, 130, 246, 0.18)" : "rgba(249, 115, 22, 0.18)";
      var score = isLeft ? f.score_a : f.score_b;
      var sDelta = isLeft ? scoreDeltaA : scoreDeltaB;
      var wp = isLeft ? wpA : wpB;
      var action = isLeft ? f.seat_a_action : f.seat_b_action;
      var ms = isLeft ? f.latency_a_ms : f.latency_b_ms;
      var cost = isLeft ? f.cost_a_usd : f.cost_b_usd;
      var shortH = h < 310;
      var cx = x0 + cw / 2;
      var midY = h * (shortH ? 0.39 : 0.44);

      // Accent top bar
      ctx.fillStyle = accent;
      ctx.fillRect(x0, topH, cw, 2);

      // Action energy ring
      var baseR = Math.min(cw * 0.22, shortH ? 34 : (compact ? 42 : 56));
      var pulse = opts.reducedMotion ? 0 : Math.sin((opts.animPhase || 0) + (isLeft ? 0 : 1.4)) * 3;
      var activeR = baseR + wp * (shortH ? 6 : 10) + pulse;
      ctx.beginPath();
      ctx.arc(cx, midY, activeR, 0, Math.PI * 2);
      ctx.fillStyle = soft;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, midY, baseR, 0, Math.PI * 2);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Arc showing win prob
      ctx.beginPath();
      ctx.arc(cx, midY, baseR + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * wp);
      ctx.strokeStyle = accentBright;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Score readout inside ring
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#E6E8EB";
      ctx.font = "700 " + (shortH ? 24 : (compact ? 26 : 34)) + "px ui-monospace, 'SF Mono', Menlo, monospace";
      ctx.fillText(String(score), cx, midY - 4);
      ctx.font = "600 10px ui-monospace, 'SF Mono', Menlo, monospace";
      ctx.fillStyle = sDelta > 0 ? accentBright : "#8C949E";
      ctx.fillText(sDelta > 0 ? "+" + sDelta + " PTS" : Math.round(wp * 100) + "% WP", cx, midY + (shortH || compact ? 16 : 22));

      // Action badge below ring
      var badgeY = midY + baseR + (shortH ? 22 : (compact ? 24 : 28));
      ctx.font = "700 " + (shortH ? 10 : 11) + "px ui-monospace, 'SF Mono', Menlo, monospace";
      var actLabel = truncateText(ctx, action, cw - 30);
      var bw = Math.min(cw - 24, ctx.measureText(actLabel).width + 20);
      drawRoundRect(ctx, cx - bw / 2, badgeY - (shortH ? 10 : 12), bw, shortH ? 20 : 24, 5);
      ctx.fillStyle = isPeakTick ? "rgba(220, 38, 38, 0.25)" : "rgba(255, 255, 255, 0.08)";
      ctx.fill();
      ctx.fillStyle = isPeakTick ? "#FCA5A5" : "#E6E8EB";
      ctx.fillText(actLabel, cx, badgeY + 0.5);

      // Metric bar (STRICT TIER-0 vs TIER-1 IRON RULE!)
      var metricY = h - (showInnerOs ? (shortH ? 48 : (compact ? 48 : 54)) : 24);
      ctx.font = "600 " + (compact ? 10 : 12) + "px ui-monospace, 'SF Mono', Menlo, monospace";
      ctx.fillStyle = accentBright;
      var metricText = tier0
        ? (formatUsd(cost != null ? cost : 0) + "  ·  " + formatMs(ms))
        : formatMs(ms);
      ctx.fillText(metricText, cx, metricY);

      // Mini trajectory spark bars for frames up to current
      var barAreaW = Math.min(cw - 36, 170);
      var bx0 = cx - barAreaW / 2;
      var barCount = Math.max(1, frames.length);
      var bwEach = Math.max(3, (barAreaW - (barCount - 1) * 2) / barCount);
      var byBase = metricY - (shortH ? 14 : 18);
      var barMaxH = shortH ? 16 : 22;
      for (var bi = 0; bi < barCount; bi++) {
        var bVal = isLeft ? frames[bi].win_prob_a : 1 - frames[bi].win_prob_a;
        var bh = Math.max(3, bVal * barMaxH);
        ctx.fillStyle = bi === frameIdx ? accentBright : (bi < frameIdx ? accent : "rgba(148,163,184,0.2)");
        ctx.fillRect(bx0 + bi * (bwEach + 2), byBase - bh, bwEach, bh);
      }
    }

    drawChamber(true, 0, halfW);
    drawChamber(false, halfW, halfW);

    // Highlight spike badge
    if (inHighlight && peak) {
      var hiLabel = (isPeakTick ? "PEAK " : "HIGHLIGHT ") + "max|Δwp| " + Math.round(peak.delta_win_prob * 100) + "%";
      ctx.font = "700 10px ui-monospace, 'SF Mono', Menlo, monospace";
      var hw = ctx.measureText(hiLabel).width + 18;
      drawRoundRect(ctx, halfW - hw / 2, topH + 12, hw, 22, 4);
      ctx.fillStyle = isPeakTick ? "#DC2626" : "rgba(220, 38, 38, 0.85)";
      ctx.fill();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(hiLabel, halfW, topH + 23);
    }

    // Center Δwp badge
    if (Math.abs(deltaA) >= 0.08 && frameIdx > 0) {
      var sign = deltaA > 0 ? "◀ +" : "▶ +";
      var dTxt = sign + Math.round(Math.abs(deltaA) * 100) + "%";
      ctx.font = "700 11px ui-monospace, 'SF Mono', Menlo, monospace";
      var dw = ctx.measureText(dTxt).width + 14;
      drawRoundRect(ctx, halfW - dw / 2, h * 0.44 - 11, dw, 22, 4);
      ctx.fillStyle = deltaA > 0 ? "#2563EB" : "#EA580C";
      ctx.fill();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(dTxt, halfW, h * 0.44);
    }

    // Inner-OS ticker strip
    if (showInnerOs) {
      var tickerH = compact ? 30 : 32;
      ctx.fillStyle = "rgba(17, 19, 21, 0.88)";
      ctx.fillRect(0, h - tickerH, w, tickerH);
      ctx.fillStyle = "#2C323B";
      ctx.fillRect(0, h - tickerH, w, 1);
      var osText = f.inner_os_b ? ("OS · " + seatB.label + ": " + f.inner_os_b) : (f.inner_os_a ? ("OS · " + seatA.label + ": " + f.inner_os_a) : ("TICK " + f.tick + " · 同种子同步回放"));
      if (!tier0) osText = stripCurrencyText(osText);
      ctx.font = "500 11px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#CBD2DA";
      ctx.fillText(truncateText(ctx, osText, w - 28), 14, h - tickerH / 2);
    }

    // MANDATORY UNVERIFIED CUSTOM HARNESS WATERMARK FOR TIER-1
    if (!tier0) {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-0.24);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "800 " + (compact ? 18 : 26) + "px ui-monospace, 'SF Mono', Menlo, monospace";
      ctx.fillStyle = "rgba(239, 68, 68, 0.17)";
      ctx.fillText(UNVERIFIED_MARK, 0, -18);
      ctx.fillText(UNVERIFIED_MARK, 0, 28);
      ctx.restore();

      // Crisp corner badge
      var wmTxt = UNVERIFIED_MARK;
      ctx.font = "700 10px ui-monospace, 'SF Mono', Menlo, monospace";
      var wmW = ctx.measureText(wmTxt).width + 14;
      drawRoundRect(ctx, w - wmW - 10, topH + 10, wmW, 20, 4);
      ctx.fillStyle = "#B91C1C";
      ctx.fill();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(wmTxt, w - wmW / 2 - 10, topH + 20);
    }
  }

  function drawTimelineSparkline(ctx, w, h, replay, frameIdx, highlight, theme) {
    var dark = theme === "dark";
    var frames = replay.frames || [];
    ctx.clearRect(0, 0, w, h);

    var padX = 12;
    var padY = 10;
    var plotW = Math.max(40, w - padX * 2);
    var plotH = Math.max(20, h - padY * 2);
    var midY = padY + plotH / 2;

    // 50% baseline
    ctx.strokeStyle = dark ? "#3A424D" : "#D1D5DB";
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, midY);
    ctx.lineTo(w - padX, midY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (!frames.length) return;
    function xAt(idx) {
      if (frames.length === 1) return padX + plotW / 2;
      return padX + (idx / (frames.length - 1)) * plotW;
    }
    function yAt(wp) {
      return padY + (1 - wp) * plotH;
    }

    // Highlight bracket shading
    var peak = highlight && highlight.peak_swing ? highlight.peak_swing : null;
    if (peak) {
      var sIdx = -1;
      var eIdx = -1;
      var pIdx = -1;
      for (var i = 0; i < frames.length; i++) {
        if (sIdx < 0 && frames[i].tick >= peak.start_tick) sIdx = i;
        if (frames[i].tick <= peak.end_tick) eIdx = i;
        if (frames[i].tick === peak.tick) pIdx = i;
      }
      if (sIdx >= 0 && eIdx >= sIdx) {
        var bx = xAt(sIdx);
        var bw = Math.max(12, xAt(eIdx) - bx);
        ctx.fillStyle = dark ? "rgba(239, 68, 68, 0.16)" : "rgba(220, 38, 38, 0.10)";
        ctx.fillRect(bx - 4, 2, bw + 8, h - 4);
      }
      if (pIdx >= 0) {
        var px = xAt(pIdx);
        var py = yAt(frames[pIdx].win_prob_a);
        ctx.strokeStyle = dark ? "#EF4444" : "#DC2626";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, 2);
        ctx.lineTo(px, h - 2);
        ctx.stroke();
        // Diamond pin
        ctx.fillStyle = dark ? "#EF4444" : "#DC2626";
        ctx.beginPath();
        ctx.moveTo(px, py - 5);
        ctx.lineTo(px + 5, py);
        ctx.lineTo(px, py + 5);
        ctx.lineTo(px - 5, py);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Win-prob curve
    ctx.beginPath();
    frames.forEach(function (f, idx) {
      var x = xAt(idx);
      var y = yAt(f.win_prob_a);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = dark ? "#38BDF8" : "#2563EB";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Scrubber dots
    frames.forEach(function (f, idx) {
      var x = xAt(idx);
      var y = yAt(f.win_prob_a);
      ctx.beginPath();
      ctx.arc(x, y, idx === frameIdx ? 4.5 : 2.3, 0, Math.PI * 2);
      ctx.fillStyle = idx === frameIdx
        ? (f.win_prob_a >= 0.5 ? (dark ? "#3B82F6" : "#2563EB") : (dark ? "#F97316" : "#EA580C"))
        : (dark ? "#64748B" : "#9CA3AF");
      ctx.fill();
    });

    // Current playhead
    var curX = xAt(frameIdx);
    ctx.strokeStyle = dark ? "#E6E8EB" : "#202123";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(curX, 0);
    ctx.lineTo(curX, h);
    ctx.stroke();
  }

  function drawPoster9x16(canvas, replay, highlight, card, axisDefs, sweepFrac) {
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    var W = 1080;
    var H = 1920;
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    var frames = replay.frames || [];
    var peak = highlight && highlight.peak_swing ? highlight.peak_swing : null;
    var peakIdx = 0;
    if (peak) {
      for (var i = 0; i < frames.length; i++) {
        if (frames[i].tick === peak.tick) {
          peakIdx = i;
          break;
        }
      }
    }
    var frameIdx = peakIdx;
    if (typeof sweepFrac === "number" && frames.length > 1) {
      var winStart = Math.max(0, peakIdx - 2);
      var winEnd = Math.min(frames.length - 1, peakIdx + 1);
      frameIdx = Math.round(winStart + (winEnd - winStart) * Math.max(0, Math.min(1, sweepFrac)));
    }
    var f = frames[frameIdx] || frames[0] || { tick: 1, win_prob_a: 0.5, score_a: 0, score_b: 0, seat_a_action: "HOLD", seat_b_action: "HOLD", latency_a_ms: 0, latency_b_ms: 0, cost_a_usd: null, cost_b_usd: null };
    var tier0 = isTier0CostAllowed(replay);

    // Background obsidian broadcast canvas
    ctx.fillStyle = "#111315";
    ctx.fillRect(0, 0, W, H);

    // Top accent bar
    var gradA = ctx.createLinearGradient(0, 0, W, 0);
    gradA.addColorStop(0, "#2563EB");
    gradA.addColorStop(0.5, "#0EA5E9");
    gradA.addColorStop(1, "#EA580C");
    ctx.fillStyle = gradA;
    ctx.fillRect(0, 0, W, 14);

    // Brand header
    ctx.fillStyle = "#E6E8EB";
    ctx.font = "800 48px -apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("MOTIONARENA", 64, 62);

    ctx.fillStyle = "#8C949E";
    ctx.font = "600 28px ui-monospace, 'SF Mono', Menlo, monospace";
    ctx.fillText("TOP-8 · " + replay.game_id.toUpperCase(), 64, 122);

    ctx.textAlign = "right";
    ctx.fillStyle = "#38BDF8";
    ctx.fillText("SEED #" + replay.seed, W - 64, 72);
    ctx.fillStyle = "#8C949E";
    ctx.fillText("v" + replay.rule_semver, W - 64, 120);

    // Authority badge (strict Tier-0 vs Tier-1)
    drawRoundRect(ctx, 64, 188, W - 128, 72, 12);
    ctx.fillStyle = tier0 ? "rgba(37, 99, 235, 0.18)" : "rgba(220, 38, 38, 0.24)";
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "800 30px ui-monospace, 'SF Mono', Menlo, monospace";
    ctx.fillStyle = tier0 ? "#60A5FA" : "#FCA5A5";
    ctx.fillText(tier0 ? "TIER-0 OFFICIAL TELEMETRY · VERIFIED" : UNVERIFIED_MARK, W / 2, 224);

    // Peak highlight split-screen keyframe (drawn at 476x280 logical @ 2x for crisp broadcast legibility)
    ctx.save();
    ctx.translate(64, 296);
    drawRoundRect(ctx, 0, 0, W - 128, 560, 20);
    ctx.clip();
    ctx.scale(2, 2);
    drawSplitScreenFrame(ctx, (W - 128) / 2, 280, replay, frameIdx, highlight, { showInnerOs: true, reducedMotion: true });
    ctx.restore();

    // Match headline
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#E6E8EB";
    ctx.font = "800 50px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    var matchup = replay.seats[0].label + "  vs  " + replay.seats[1].label;
    ctx.fillText(truncateText(ctx, matchup, W - 128), W / 2, 892);

    if (peak) {
      ctx.fillStyle = "#F97316";
      ctx.font = "700 32px ui-monospace, 'SF Mono', Menlo, monospace";
      ctx.fillText("max|Δwin_prob| = " + Math.round(peak.delta_win_prob * 100) + "%  (" + Math.round(peak.win_prob_before * 100) + "% → " + Math.round(peak.win_prob_after * 100) + "%)", W / 2, 964);
    }

    // Sparkline chart card
    drawRoundRect(ctx, 64, 1028, W - 128, 176, 18);
    ctx.fillStyle = "#181B1F";
    ctx.fill();
    ctx.save();
    ctx.translate(88, 1052);
    ctx.scale(2, 2);
    drawTimelineSparkline(ctx, (W - 176) / 2, 64, replay, frameIdx, highlight, "dark");
    ctx.restore();

    // HUD telemetry comparison bar (2 stacked clean rows — zero collision!)
    drawRoundRect(ctx, 64, 1236, W - 128, 138, 18);
    ctx.fillStyle = "#181B1F";
    ctx.fill();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.font = "700 28px ui-monospace, 'SF Mono', Menlo, monospace";
    ctx.fillStyle = "#60A5FA";
    ctx.fillText(truncateText(ctx, replay.seats[0].label, 480), 98, 1280);
    ctx.textAlign = "right";
    ctx.fillText((tier0 ? formatUsd(f.cost_a_usd != null ? f.cost_a_usd : 0) + " · " : "") + formatMs(f.latency_a_ms), W - 98, 1280);

    ctx.textAlign = "left";
    ctx.fillStyle = "#FB923C";
    ctx.fillText(truncateText(ctx, replay.seats[1].label, 480), 98, 1332);
    ctx.textAlign = "right";
    ctx.fillText((tier0 ? formatUsd(f.cost_b_usd != null ? f.cost_b_usd : 0) + " · " : "") + formatMs(f.latency_b_ms), W - 98, 1332);

    // Lower section: Featured 6-Axis ARENA POWER card
    drawRoundRect(ctx, 64, 1406, W - 128, 398, 20);
    ctx.fillStyle = "#181B1F";
    ctx.fill();
    if (card) {
      ctx.save();
      ctx.translate(80, 1446);
      drawRadarOnCanvas(ctx, 350, 320, card, axisDefs, {
        theme: "dark",
        showLabels: true,
        sidePad: 86,
        vPad: 46,
        labelFont: "18px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif"
      });
      ctx.restore();

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#8C949E";
      ctx.font = "600 24px ui-monospace, 'SF Mono', Menlo, monospace";
      ctx.fillText("ARENA POWER · 去氪六维战力", 456, 1448);
      ctx.fillStyle = "#E6E8EB";
      ctx.font = "800 44px -apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif";
      ctx.fillText(truncateText(ctx, card.display_name, 520), 456, 1488);
      ctx.fillStyle = "#38BDF8";
      ctx.font = "800 66px ui-monospace, 'SF Mono', Menlo, monospace";
      ctx.fillText(card.power_score.toFixed(1), 456, 1546);
      ctx.fillStyle = "#8C949E";
      ctx.font = "500 24px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
      ctx.fillText("综合战力 · #" + card.rank + " · " + card.archetype_zh, 636, 1574);

      // Clean 2-col x 3-row grid inside card bounds (x=456..990)
      var gridX = [456, 730];
      var gridY = [1642, 1692, 1742];
      axisDefs.forEach(function (def, idx) {
        var ax = card.axes[def.key] || { score: 0, has_data: false };
        var shortLabel = def.label_zh.indexOf("/") >= 0 ? def.label_zh.split("/")[0].trim() : def.label_zh;
        var col = idx % 2;
        var row = Math.floor(idx / 2);
        ctx.fillStyle = "#AEB4BC";
        ctx.font = "500 23px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(shortLabel, gridX[col], gridY[row]);
        ctx.fillStyle = "#E6E8EB";
        ctx.font = "700 24px ui-monospace, 'SF Mono', Menlo, monospace";
        ctx.fillText(ax.has_data ? ax.score.toFixed(0) : "--", gridX[col] + 190, gridY[row]);
      });
    }

    // Extra diagonal watermark on 9:16 poster for Tier-1
    if (!tier0) {
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(-0.32);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "800 72px ui-monospace, 'SF Mono', Menlo, monospace";
      ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
      ctx.fillText(UNVERIFIED_MARK, 0, -140);
      ctx.fillText(UNVERIFIED_MARK, 0, 140);
      ctx.restore();
    }

    // Footer
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#8C949E";
    ctx.font = "600 24px ui-monospace, 'SF Mono', Menlo, monospace";
    ctx.fillText("服务端 CPU: 0% · 本地浏览器渲染 · motionarena.local", W / 2, 1860);
  }

  var activeInstance = null;

  function mount(containerEl, opts) {
    if (!containerEl || !(containerEl instanceof Element)) {
      throw new Error("MotionArenaTop8.media.mount requires a valid DOM Element.");
    }
    if (activeInstance) {
      unmount();
    }
    injectStyles();
    opts = opts || {};

    var initialDataset = normalizeDataset(opts.data || window.MotionArenaTop8MediaData || null);
    var reducedMotion = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var state = {
      dataset: initialDataset,
      theme: opts.theme === "dark" ? "dark" : "light",
      tab: opts.defaultTab || "replay", // replay | cards | export
      replayId: initialDataset.replays[0].match_id,
      frameIdx: 0,
      playing: false,
      speed: 1,
      showInnerOs: true,
      featuredModelId: pickDefaultModel(initialDataset),
      activeAxisIdx: -1,
      searchQuery: "",
      sortBy: "power", // power | elo | efficiency | slayer
      paretoOnly: false,
      modalModelId: null,
      modalLastTrigger: null,
      modalAxisIdx: -1,
      exportDurationSec: 3,
      exportStatus: "",
      exportIsError: false,
      recording: false,
      expandedCmdJobId: null,
      apiConnected: false,
      animPhase: 0
    };

    var headingTag = opts.headingTag === "h2" ? "h2" : "h1";
    var abortCtrl = typeof AbortController === "function" ? new AbortController() : null;
    var rafId = 0;
    var playTimer = 0;
    var recordTimer = 0;
    var observers = [];
    var dom = {};

    function pickDefaultModel(ds) {
      if (!ds.cards.length) return "";
      var replay = ds.replays[0];
      if (replay && replay.seats && replay.seats[1]) {
        var found = ds.cards.find(function (c) { return c.model_id === replay.seats[1].model_id; });
        if (found) return found.model_id;
      }
      return ds.cards[0].model_id;
    }

    function getCurrentReplay() {
      return state.dataset.replays.find(function (r) { return r.match_id === state.replayId; }) || state.dataset.replays[0];
    }

    function getCurrentHighlight(replay) {
      return state.dataset.highlights_by_match[replay.match_id] || computeLocalHighlights(replay);
    }

    function getCardById(modelId) {
      return state.dataset.cards.find(function (c) { return c.model_id === modelId; }) || state.dataset.cards[0] || null;
    }

    function jumpToPeakHighlight() {
      var r = getCurrentReplay();
      var hi = getCurrentHighlight(r);
      var peakTick = hi && hi.peak_swing ? hi.peak_swing.tick : 1;
      var idx = 0;
      for (var i = 0; i < r.frames.length; i++) {
        if (r.frames[i].tick === peakTick) {
          idx = i;
          break;
        }
      }
      state.frameIdx = idx;
      stopPlayback();
      syncReplayVisuals();
    }

    function stopPlayback() {
      state.playing = false;
      if (playTimer) {
        clearInterval(playTimer);
        playTimer = 0;
      }
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (dom.playBtn) dom.playBtn.textContent = "播放";
    }

    function startPlayback() {
      if (state.playing) {
        stopPlayback();
        return;
      }
      state.playing = true;
      if (dom.playBtn) dom.playBtn.textContent = "暂停";
      var intervalMs = Math.max(220, Math.round(900 / state.speed));
      playTimer = setInterval(function () {
        var r = getCurrentReplay();
        if (!r.frames.length) return;
        state.frameIdx = (state.frameIdx + 1) % r.frames.length;
        syncReplayVisuals();
      }, intervalMs);
      if (!reducedMotion) {
        var tickAnim = function () {
          if (!state.playing) return;
          state.animPhase += 0.1;
          redrawReplayCanvas();
          rafId = requestAnimationFrame(tickAnim);
        };
        rafId = requestAnimationFrame(tickAnim);
      }
    }

    function setTheme(theme) {
      state.theme = theme === "dark" ? "dark" : "light";
      root.setAttribute("data-ma-theme", state.theme);
      if (typeof opts.onThemeChange === "function") opts.onThemeChange(state.theme);
      if (dom.themeLightBtn) dom.themeLightBtn.setAttribute("aria-pressed", state.theme === "light" ? "true" : "false");
      if (dom.themeDarkBtn) dom.themeDarkBtn.setAttribute("aria-pressed", state.theme === "dark" ? "true" : "false");
      redrawAllCanvases();
      if (state.tab === "cards") renderGalleryContent();
    }

    function selectReplay(matchId, jumpToPeak) {
      var found = state.dataset.replays.find(function (r) { return r.match_id === matchId; });
      if (!found) return;
      state.replayId = found.match_id;
      var seatBModel = found.seats[1] && found.seats[1].model_id;
      if (seatBModel && state.dataset.cards.some(function (c) { return c.model_id === seatBModel; })) {
        state.featuredModelId = seatBModel;
      }
      if (jumpToPeak) {
        jumpToPeakHighlight();
      } else {
        state.frameIdx = 0;
        stopPlayback();
      }
      render();
    }

    function switchTier(tier) {
      var match = state.dataset.replays.find(function (r) {
        if (tier === "tier0_official") return isTier0CostAllowed(r);
        return !isTier0CostAllowed(r);
      });
      if (match) {
        selectReplay(match.match_id, false);
      }
    }

    function setTab(tabName) {
      if (tabName !== "replay" && tabName !== "cards" && tabName !== "export") return;
      if (tabName !== "replay") stopPlayback();
      state.tab = tabName;
      render();
    }

    function openModal(modelId, triggerEl) {
      state.modalModelId = modelId;
      state.modalLastTrigger = triggerEl || null;
      state.modalAxisIdx = -1;
      renderModal();
      setTimeout(function () {
        if (dom.modalCloseBtn) dom.modalCloseBtn.focus();
      }, 10);
    }

    function closeModal() {
      var last = state.modalLastTrigger;
      state.modalModelId = null;
      state.modalLastTrigger = null;
      if (dom.modalHost) dom.modalHost.innerHTML = "";
      if (last && typeof last.focus === "function" && document.contains(last)) {
        last.focus();
      }
    }

    function attachResizeObserver(canvas, drawFn) {
      if (!canvas) return;
      if (typeof ResizeObserver === "function") {
        var ro = new ResizeObserver(function () {
          drawFn();
        });
        ro.observe(canvas);
        observers.push(ro);
      }
    }

    function redrawReplayCanvas() {
      if (!dom.replayCanvas || !dom.replayCanvas.isConnected) return;
      var rect = dom.replayCanvas.getBoundingClientRect();
      var w = rect.width || dom.replayCanvas.clientWidth || 720;
      var h = rect.height || dom.replayCanvas.clientHeight || 356;
      var sized = resizeCanvasHiDpi(dom.replayCanvas, w, h);
      if (!sized) return;
      var replay = getCurrentReplay();
      var hi = getCurrentHighlight(replay);
      drawSplitScreenFrame(sized.ctx, sized.w, sized.h, replay, state.frameIdx, hi, {
        showInnerOs: state.showInnerOs,
        reducedMotion: reducedMotion,
        animPhase: state.animPhase
      });
    }

    function redrawTimelineCanvas() {
      if (!dom.timelineCanvas || !dom.timelineCanvas.isConnected) return;
      var rect = dom.timelineCanvas.getBoundingClientRect();
      var w = rect.width || dom.timelineCanvas.clientWidth || 720;
      var h = rect.height || dom.timelineCanvas.clientHeight || 62;
      var sized = resizeCanvasHiDpi(dom.timelineCanvas, w, h);
      if (!sized) return;
      var replay = getCurrentReplay();
      drawTimelineSparkline(sized.ctx, sized.w, sized.h, replay, state.frameIdx, getCurrentHighlight(replay), state.theme);
    }

    function redrawFeaturedRadar() {
      if (!dom.featuredRadarCanvas || !dom.featuredRadarCanvas.isConnected) return;
      var card = getCardById(state.featuredModelId);
      if (!card) return;
      var rect = dom.featuredRadarCanvas.getBoundingClientRect();
      var w = rect.width || dom.featuredRadarCanvas.clientWidth || 360;
      var h = rect.height || dom.featuredRadarCanvas.clientHeight || 252;
      var sized = resizeCanvasHiDpi(dom.featuredRadarCanvas, w, h);
      if (!sized) return;
      dom.featuredVertices = drawRadarOnCanvas(sized.ctx, sized.w, sized.h, card, state.dataset.axis_defs, {
        theme: state.theme,
        activeAxisIdx: state.activeAxisIdx,
        showLabels: true
      });
    }

    function redrawModalRadar() {
      if (!dom.modalRadarCanvas || !dom.modalRadarCanvas.isConnected) return;
      var card = getCardById(state.modalModelId);
      if (!card) return;
      var rect = dom.modalRadarCanvas.getBoundingClientRect();
      var w = rect.width || dom.modalRadarCanvas.clientWidth || 280;
      var h = rect.height || dom.modalRadarCanvas.clientHeight || 260;
      var sized = resizeCanvasHiDpi(dom.modalRadarCanvas, w, h);
      if (!sized) return;
      dom.modalVertices = drawRadarOnCanvas(sized.ctx, sized.w, sized.h, card, state.dataset.axis_defs, {
        theme: state.theme,
        activeAxisIdx: state.modalAxisIdx,
        showLabels: true
      });
    }

    function redrawPosterCanvas(sweepFrac) {
      if (!dom.posterCanvas || !dom.posterCanvas.isConnected) return;
      var replay = getCurrentReplay();
      var card = getCardById(state.featuredModelId);
      drawPoster9x16(dom.posterCanvas, replay, getCurrentHighlight(replay), card, state.dataset.axis_defs, sweepFrac);
    }

    function redrawAllCanvases() {
      redrawReplayCanvas();
      redrawTimelineCanvas();
      redrawFeaturedRadar();
      redrawModalRadar();
      redrawPosterCanvas();
    }

    function syncReplayVisuals() {
      var replay = getCurrentReplay();
      var f = replay.frames[state.frameIdx] || replay.frames[0];
      if (!f) return;
      var tier0 = isTier0CostAllowed(replay);
      var wpA = Math.round(f.win_prob_a * 100);
      var wpB = 100 - wpA;

      if (dom.scoreA) dom.scoreA.textContent = String(f.score_a);
      if (dom.scoreB) dom.scoreB.textContent = String(f.score_b);
      if (dom.metricA) {
        dom.metricA.textContent = tier0 ? formatUsd(f.cost_a_usd != null ? f.cost_a_usd : 0) : formatMs(f.latency_a_ms);
      }
      if (dom.latA && tier0) dom.latA.textContent = formatMs(f.latency_a_ms);
      if (dom.metricB) {
        dom.metricB.textContent = tier0 ? formatUsd(f.cost_b_usd != null ? f.cost_b_usd : 0) : formatMs(f.latency_b_ms);
      }
      if (dom.latB && tier0) dom.latB.textContent = formatMs(f.latency_b_ms);
      if (dom.tugA) dom.tugA.textContent = wpA + "%";
      if (dom.tugB) dom.tugB.textContent = wpB + "%";
      if (dom.tugFillA) dom.tugFillA.style.width = wpA + "%";
      if (dom.tickInfo) dom.tickInfo.textContent = "T " + String(f.tick).padStart(2, "0") + " / " + String(replay.frames.length).padStart(2, "0");

      var hi = getCurrentHighlight(replay);
      var peak = hi && hi.peak_swing ? hi.peak_swing : null;
      if (dom.tugSub) {
        dom.tugSub.textContent = peak ? ("峰值波动 " + Math.round(peak.delta_win_prob * 100) + "% · T" + peak.tick) : "同步胜率博弈";
      }
      if (dom.windowBtns) {
        dom.windowBtns.forEach(function (pair) {
          pair.btn.setAttribute("data-active", f.tick >= pair.win.start_tick && f.tick <= pair.win.end_tick ? "true" : "false");
        });
      }
      redrawReplayCanvas();
      redrawTimelineCanvas();
    }

    function updateAxisDetailText(idx) {
      state.activeAxisIdx = idx;
      if (dom.axisBtns) {
        dom.axisBtns.forEach(function (btn, bi) {
          btn.setAttribute("data-active", bi === idx ? "true" : "false");
        });
      }
      if (dom.axisDetail) {
        var card = getCardById(state.featuredModelId);
        if (idx >= 0 && card) {
          var def = state.dataset.axis_defs[idx];
          var ax = card.axes[def.key];
          dom.axisDetail.textContent = def.label_zh + " · " + (ax.has_data ? (ax.score.toFixed(1) + " 分位（" + ax.raw_display + "）— " + ax.basis_zh) : ("暂无该项遥测数据 — " + ax.basis_zh));
        } else {
          dom.axisDetail.textContent = "悬停雷达顶点或点击下方维度查看去氪指标口径。";
        }
      }
      redrawFeaturedRadar();
    }

    function buildReplayView() {
      var replay = getCurrentReplay();
      var hi = getCurrentHighlight(replay);
      var tier0 = isTier0CostAllowed(replay);
      var f = replay.frames[state.frameIdx] || replay.frames[0];
      var seatA = replay.seats[0];
      var seatB = replay.seats[1];
      var wpA = Math.round((f ? f.win_prob_a : 0.5) * 100);
      var wpB = 100 - wpA;

      var selectEl = el("select", {
        className: "ma-t8m-select",
        id: "ma-t8m-replay-select",
        "aria-label": "选择同种子回放对局",
        onchange: function (ev) { selectReplay(ev.target.value, false); }
      }, state.dataset.replays.map(function (r) {
        var tag = isTier0CostAllowed(r) ? "[Tier-0 官方]" : "[Tier-1 未验真]";
        var gLabel = r.game_name_zh ? sanitizeText(r.game_name_zh) : r.game_id;
        return el("option", {
          value: r.match_id,
          selected: r.match_id === replay.match_id ? "selected" : null,
          text: tag + " " + r.seats[0].label + " vs " + r.seats[1].label + " · " + gLabel
        });
      }));

      var matchbar = el("div", { className: "ma-t8m-matchbar" }, [
        el("div", { className: "ma-t8m-select-wrap" }, [
          el("label", { className: "ma-t8m-sr", for: "ma-t8m-replay-select", text: "选择同种子回放对局" }),
          selectEl
        ]),
        el("div", { className: "ma-t8m-meta-row" }, [
          el("span", { className: "ma-t8m-mono", text: "SEED #" + replay.seed }),
          el("span", { className: "ma-t8m-mono", text: "v" + replay.rule_semver }),
          el("span", {
            className: "ma-t8m-auth-tag " + (tier0 ? "ma-t8m-auth-official" : "ma-t8m-auth-unverified"),
            text: tier0 ? "TIER-0 OFFICIAL" : UNVERIFIED_MARK
          })
        ])
      ]);

      // Authority HUD Strip — IRON RULE: ZERO $ symbol when !tier0!
      dom.scoreA = el("span", { className: "ma-t8m-score-big ma-t8m-mono", text: String(f ? f.score_a : 0) });
      dom.scoreB = el("span", { className: "ma-t8m-score-big ma-t8m-mono", text: String(f ? f.score_b : 0) });
      dom.metricA = el("span", {
        className: tier0 ? "ma-t8m-cost-val ma-t8m-mono" : "ma-t8m-lat-val ma-t8m-mono",
        text: tier0 ? formatUsd(f && f.cost_a_usd != null ? f.cost_a_usd : 0) : formatMs(f ? f.latency_a_ms : seatA.avg_ms_per_step)
      });
      dom.metricB = el("span", {
        className: tier0 ? "ma-t8m-cost-val ma-t8m-mono" : "ma-t8m-lat-val ma-t8m-mono",
        text: tier0 ? formatUsd(f && f.cost_b_usd != null ? f.cost_b_usd : 0) : formatMs(f ? f.latency_b_ms : seatB.avg_ms_per_step)
      });
      dom.latA = tier0 ? el("span", { className: "ma-t8m-mono", text: formatMs(f ? f.latency_a_ms : seatA.avg_ms_per_step) }) : null;
      dom.latB = tier0 ? el("span", { className: "ma-t8m-mono", text: formatMs(f ? f.latency_b_ms : seatB.avg_ms_per_step) }) : null;
      dom.tugA = el("span", { className: "ma-t8m-tug-a ma-t8m-mono", text: wpA + "%" });
      dom.tugB = el("span", { className: "ma-t8m-tug-b ma-t8m-mono", text: wpB + "%" });
      dom.tugFillA = el("div", { className: "ma-t8m-tug-fill-a" });
      dom.tugFillA.style.width = wpA + "%";
      dom.tugSub = el("div", { className: "ma-t8m-tug-sub ma-t8m-mono", text: hi && hi.peak_swing ? ("峰值波动 " + Math.round(hi.peak_swing.delta_win_prob * 100) + "% · T" + hi.peak_swing.tick) : "同步胜率博弈" });

      var hudPanel = el("div", {
        className: "ma-t8m-hud-panel" + (tier0 ? "" : " ma-t8m-hud-unverified"),
        "data-testid": "hud-panel",
        "data-tier": replay.tier
      }, [
        el("div", { className: "ma-t8m-seat" }, [
          el("div", { className: "ma-t8m-seat-name" }, [
            el("span", { className: "ma-t8m-dot ma-t8m-dot-a", "aria-hidden": "true" }),
            el("span", { text: seatA.label })
          ]),
          el("div", { className: "ma-t8m-seat-metrics" }, [
            dom.scoreA,
            dom.metricA,
            dom.latA
          ])
        ]),
        el("div", { className: "ma-t8m-tug" }, [
          el("div", { className: "ma-t8m-tug-labels" }, [dom.tugA, el("span", { style: "color:var(--ma-muted)", text: "胜率" }), dom.tugB]),
          el("div", { className: "ma-t8m-tug-track" }, [dom.tugFillA, el("div", { className: "ma-t8m-tug-fill-b" })]),
          dom.tugSub
        ]),
        el("div", { className: "ma-t8m-seat ma-t8m-seat-b" }, [
          el("div", { className: "ma-t8m-seat-name" }, [
            el("span", { text: seatB.label }),
            el("span", { className: "ma-t8m-dot ma-t8m-dot-b", "aria-hidden": "true" })
          ]),
          el("div", { className: "ma-t8m-seat-metrics" }, [
            dom.latB,
            dom.metricB,
            dom.scoreB
          ])
        ])
      ]);

      // Replay canvas
      dom.replayCanvas = el("canvas", {
        className: "ma-t8m-replay-canvas",
        role: "img",
        "aria-label": replay.seats[0].label + " 对阵 " + replay.seats[1].label + " 同种子分屏回放画面" + (tier0 ? "" : "（" + UNVERIFIED_MARK + "）")
      });
      attachResizeObserver(dom.replayCanvas, redrawReplayCanvas);

      // Timeline scrubber canvas
      dom.timelineCanvas = el("canvas", {
        className: "ma-t8m-timeline-canvas",
        role: "slider",
        tabindex: "0",
        "aria-label": "回放时间轴与胜率波动曲线",
        "aria-valuemin": "1",
        "aria-valuemax": String(Math.max(1, replay.frames.length)),
        "aria-valuenow": String(state.frameIdx + 1)
      });
      function scrubFromPointer(ev) {
        var rect = dom.timelineCanvas.getBoundingClientRect();
        var x = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
        var frac = rect.width > 24 ? (x - 12) / (rect.width - 24) : 0;
        frac = Math.max(0, Math.min(1, frac));
        var idx = Math.round(frac * Math.max(0, replay.frames.length - 1));
        state.frameIdx = idx;
        dom.timelineCanvas.setAttribute("aria-valuenow", String(idx + 1));
        syncReplayVisuals();
      }
      dom.timelineCanvas.addEventListener("click", scrubFromPointer);
      dom.timelineCanvas.addEventListener("keydown", function (ev) {
        if (ev.key === "ArrowLeft") {
          ev.preventDefault();
          state.frameIdx = Math.max(0, state.frameIdx - 1);
          syncReplayVisuals();
        } else if (ev.key === "ArrowRight") {
          ev.preventDefault();
          state.frameIdx = Math.min(replay.frames.length - 1, state.frameIdx + 1);
          syncReplayVisuals();
        }
      });
      attachResizeObserver(dom.timelineCanvas, redrawTimelineCanvas);

      dom.playBtn = el("button", {
        type: "button",
        className: "ma-t8m-btn ma-t8m-btn-soft",
        text: state.playing ? "暂停" : "播放",
        onclick: startPlayback
      });
      dom.tickInfo = el("span", {
        className: "ma-t8m-tick-info ma-t8m-mono",
        text: "T " + String(f ? f.tick : 1).padStart(2, "0") + " / " + String(replay.frames.length).padStart(2, "0")
      });

      var speedBtns = [0.5, 1, 2].map(function (spd) {
        return el("button", {
          type: "button",
          className: "ma-t8m-seg-btn ma-t8m-mono",
          "aria-pressed": state.speed === spd ? "true" : "false",
          text: spd + "×",
          onclick: function () {
            state.speed = spd;
            if (state.playing) {
              stopPlayback();
              startPlayback();
            } else {
              render();
            }
          }
        });
      });

      var controls = el("div", { className: "ma-t8m-controls" }, [
        el("div", { className: "ma-t8m-ctrl-group" }, [
          el("button", {
            type: "button",
            className: "ma-t8m-cta",
            text: "跳至高光",
            onclick: jumpToPeakHighlight
          }),
          dom.playBtn,
          el("button", {
            type: "button",
            className: "ma-t8m-btn",
            "aria-label": "上一步",
            text: "-1",
            onclick: function () {
              stopPlayback();
              state.frameIdx = Math.max(0, state.frameIdx - 1);
              syncReplayVisuals();
            }
          }),
          el("button", {
            type: "button",
            className: "ma-t8m-btn",
            "aria-label": "下一步",
            text: "+1",
            onclick: function () {
              stopPlayback();
              state.frameIdx = Math.min(replay.frames.length - 1, state.frameIdx + 1);
              syncReplayVisuals();
            }
          }),
          el("div", { className: "ma-t8m-seg", role: "group", "aria-label": "播放倍速" }, speedBtns)
        ]),
        el("div", { className: "ma-t8m-ctrl-group" }, [
          el("button", {
            type: "button",
            className: "ma-t8m-btn" + (state.showInnerOs ? " ma-t8m-btn-active" : ""),
            "aria-pressed": state.showInnerOs ? "true" : "false",
            text: "Inner-OS",
            onclick: function () {
              state.showInnerOs = !state.showInnerOs;
              this.setAttribute("aria-pressed", state.showInnerOs ? "true" : "false");
              this.className = "ma-t8m-btn" + (state.showInnerOs ? " ma-t8m-btn-active" : "");
              redrawReplayCanvas();
            }
          }),
          dom.tickInfo
        ])
      ]);

      dom.windowBtns = [];
      var wins = (hi && Array.isArray(hi.windows) ? hi.windows : []).slice(0, 3);
      var windowsWrap = el("div", { className: "ma-t8m-windows" }, wins.map(function (win) {
        var isUpset = win.kind === "human_upset";
        var isTurn = win.kind === "turning_point";
        var kindText = isUpset ? "逆转爆冷" : (isTurn ? "关键转折" : "高光峰值");
        var kindStyle = isUpset ? "color:var(--ma-seat-a-ink);" : (isTurn ? "color:var(--ma-seat-b-ink);" : "");
        var summary = tier0 ? sanitizeText(win.summary_zh) : stripCurrencyText(win.summary_zh);
        var btn = el("button", {
          type: "button",
          className: "ma-t8m-win-btn ma-t8m-btn",
          "data-active": f && f.tick >= win.start_tick && f.tick <= win.end_tick ? "true" : "false",
          onclick: function () {
            var idx = replay.frames.findIndex(function (fr) { return fr.tick === win.peak_tick; });
            state.frameIdx = idx >= 0 ? idx : 0;
            stopPlayback();
            syncReplayVisuals();
          }
        }, [
          el("span", { className: "ma-t8m-win-left" }, [
            el("span", { className: "ma-t8m-win-kind", style: kindStyle, text: kindText }),
            el("span", { className: "ma-t8m-win-desc", text: summary })
          ]),
          el("span", { className: "ma-t8m-win-tick ma-t8m-mono", text: "T" + win.start_tick + "–T" + win.end_tick })
        ]);
        dom.windowBtns.push({ btn: btn, win: win });
        return btn;
      }));

      var leftCol = el("section", { className: "ma-t8m-replay-section", "aria-label": "同种子分屏回放与权威 HUD" }, [
        matchbar,
        hudPanel,
        el("div", { className: "ma-t8m-stage-wrap" }, [dom.replayCanvas]),
        el("div", { className: "ma-t8m-timeline-wrap" }, [dom.timelineCanvas, controls]),
        windowsWrap
      ]);

      // Right column: Featured 6-Axis De-Whaled Radar Card
      var card = getCardById(state.featuredModelId);
      var quickChoices = [];
      state.dataset.cards.slice(0, 3).forEach(function (c) { quickChoices.push(c); });
      if (card && !quickChoices.some(function (c) { return c.model_id === card.model_id; })) {
        quickChoices.push(card);
      }

      dom.featuredRadarCanvas = el("canvas", {
        className: "ma-t8m-radar-canvas",
        role: "img",
        "aria-label": (card ? card.display_name : "模型") + " 六维去氪战力雷达图"
      });
      dom.featuredRadarCanvas.addEventListener("pointermove", function (ev) {
        if (!dom.featuredVertices || !dom.featuredVertices.length) return;
        var rect = dom.featuredRadarCanvas.getBoundingClientRect();
        var mx = ev.clientX - rect.left;
        var my = ev.clientY - rect.top;
        var nearest = -1;
        var bestDist = 26;
        dom.featuredVertices.forEach(function (v) {
          var d = Math.hypot(mx - v.x, my - v.y);
          var d2 = Math.hypot(mx - v.outerX, my - v.outerY);
          var dm = Math.min(d, d2);
          if (dm < bestDist) {
            bestDist = dm;
            nearest = v.idx;
          }
        });
        if (nearest !== state.activeAxisIdx) updateAxisDetailText(nearest);
      });
      dom.featuredRadarCanvas.addEventListener("pointerleave", function () {
        if (state.activeAxisIdx !== -1) updateAxisDetailText(-1);
      });
      attachResizeObserver(dom.featuredRadarCanvas, redrawFeaturedRadar);

      dom.axisBtns = [];
      var axisGrid = el("div", { className: "ma-t8m-axis-grid" }, state.dataset.axis_defs.map(function (def, idx) {
        var ax = card && card.axes ? card.axes[def.key] : { score: 0, has_data: false };
        var b = el("button", {
          type: "button",
          className: "ma-t8m-axis-btn",
          "data-active": state.activeAxisIdx === idx ? "true" : "false",
          onclick: function () { updateAxisDetailText(idx); },
          onfocus: function () { updateAxisDetailText(idx); }
        }, [
          el("span", { text: def.label_zh }),
          el("span", {
            className: ax.has_data ? "ma-t8m-axis-score ma-t8m-mono" : "ma-t8m-axis-nodata",
            text: ax.has_data ? ax.score.toFixed(0) : "暂无遥测"
          })
        ]);
        dom.axisBtns.push(b);
        return b;
      }));

      dom.axisDetail = el("div", { className: "ma-t8m-axis-detail", text: "悬停雷达顶点或点击下方维度查看去氪指标口径。" });

      var rightCol = el("aside", { className: "ma-t8m-radar-card", "aria-label": "六维去氪战力球星卡预览" }, [
        el("div", { className: "ma-t8m-eyebrow", text: "ARENA POWER · 去氪六维战力" }),
        el("div", { className: "ma-t8m-radar-head" }, [
          el("div", { style: "min-width:0;" }, [
            el("div", { className: "ma-t8m-radar-title", text: card ? card.display_name : "--" }),
            el("div", { className: "ma-t8m-radar-sub", text: card ? ("#" + card.rank + " · " + card.provider + " · " + card.archetype_zh) : "" })
          ]),
          el("div", { className: "ma-t8m-power-badge" }, [
            el("div", { className: "ma-t8m-power-val ma-t8m-mono", text: card ? card.power_score.toFixed(1) : "--" }),
            el("div", { className: "ma-t8m-power-lbl", text: "综合战力" })
          ])
        ]),
        el("div", { className: "ma-t8m-radar-pick", role: "group", "aria-label": "快速切换展示模型" }, quickChoices.map(function (c) {
          return el("button", {
            type: "button",
            className: "ma-t8m-seg-btn",
            "aria-pressed": card && c.model_id === card.model_id ? "true" : "false",
            text: c.display_name,
            onclick: function () {
              state.featuredModelId = c.model_id;
              state.activeAxisIdx = -1;
              render();
            }
          });
        })),
        dom.featuredRadarCanvas,
        axisGrid,
        dom.axisDetail,
        el("div", { className: "ma-t8m-dewhale-note", text: "已剔除总消耗、总 Token 与氪金规模指标；仅衡量单胜效率与硬实力。" }),
        el("div", { className: "ma-t8m-card-actions" }, [
          el("button", {
            type: "button",
            className: "ma-t8m-btn ma-t8m-btn-soft",
            text: "详情穿透",
            onclick: function (ev) { if (card) openModal(card.model_id, ev.currentTarget); }
          }),
          el("button", {
            type: "button",
            className: "ma-t8m-btn",
            text: "查看全部 " + state.dataset.cards.length + " 模型",
            onclick: function () { setTab("cards"); }
          }),
          el("button", {
            type: "button",
            className: "ma-t8m-btn",
            text: "导出 9:16 战报",
            onclick: function () { setTab("export"); }
          })
        ])
      ]);

      return el("div", { className: "ma-t8m-hero-grid" }, [leftCol, rightCol]);
    }

    function getFilteredCards() {
      var q = state.searchQuery.trim().toLowerCase();
      var list = state.dataset.cards.filter(function (c) {
        if (state.paretoOnly && !c.pareto_optimal) return false;
        if (!q) return true;
        return c.display_name.toLowerCase().indexOf(q) >= 0 ||
          c.provider.toLowerCase().indexOf(q) >= 0 ||
          c.archetype_zh.toLowerCase().indexOf(q) >= 0;
      });
      list.sort(function (a, b) {
        if (state.sortBy === "elo") return b.elo - a.elo;
        if (state.sortBy === "efficiency") {
          return (b.axes.win_efficiency.has_data ? b.axes.win_efficiency.score : -1) - (a.axes.win_efficiency.has_data ? a.axes.win_efficiency.score : -1);
        }
        if (state.sortBy === "slayer") {
          return (b.axes.giant_slayer.has_data ? b.axes.giant_slayer.score : -1) - (a.axes.giant_slayer.has_data ? a.axes.giant_slayer.score : -1);
        }
        return b.power_score - a.power_score;
      });
      return list;
    }

    function renderGalleryContent() {
      if (!dom.galleryResultsHost) return;
      dom.galleryResultsHost.innerHTML = "";
      var list = getFilteredCards();
      if (!list.length) {
        dom.galleryResultsHost.appendChild(el("div", { className: "ma-t8m-empty", text: "未找到符合条件的模型，请清空搜索词或关闭 Pareto 筛选。" }));
        return;
      }

      // If 19 models (or any odd count >= 7) with no search, put #1 as full-width spotlight so grid has even rows (1 + 6×3)!
      var useSpotlight = list.length >= 7 && list.length % 3 === 1 && !state.searchQuery.trim();
      var gridCards = useSpotlight ? list.slice(1) : list;

      if (useSpotlight) {
        var top = list[0];
        dom.galleryResultsHost.appendChild(el("div", { className: "ma-t8m-spotlight" }, [
          el("div", null, [
            el("div", { className: "ma-t8m-eyebrow", text: "SPOTLIGHT · #" + top.rank + " 领衔球星卡" }),
            el("div", { className: "ma-t8m-radar-title", text: top.display_name }),
            el("div", { className: "ma-t8m-radar-sub", text: top.provider + " · " + top.archetype_zh + (top.pareto_optimal ? " · Pareto 前沿" : "") }),
            el("div", { className: "ma-t8m-card-actions", style: "margin-top:12px;" }, [
              el("span", { className: "ma-t8m-mono", style: "font-size:24px;font-weight:700;color:var(--ma-seat-a-ink);", text: top.power_score.toFixed(1) }),
              el("span", { className: "ma-t8m-muted ma-t8m-mono", style: "font-size:12px;color:var(--ma-muted);", text: "Elo " + top.elo.toFixed(1) + " · 胜率 " + Math.round(top.win_rate * 100) + "%" }),
              el("button", {
                type: "button",
                className: "ma-t8m-cta",
                text: "查看详情",
                onclick: function (ev) { openModal(top.model_id, ev.currentTarget); }
              })
            ])
          ]),
          el("div", { style: "display:flex;align-items:center;gap:16px;justify-content:flex-end;flex-wrap:wrap;" }, [
            makeMiniRadarSvg(top, state.dataset.axis_defs, state.theme),
            el("div", { className: "ma-t8m-axis-grid", style: "min-width:220px;" }, state.dataset.axis_defs.map(function (def) {
              var ax = top.axes[def.key];
              return el("div", { style: "display:flex;justify-content:space-between;gap:8px;font-size:12px;" }, [
                el("span", { style: "color:var(--ma-muted);", text: def.label_zh }),
                el("span", { className: "ma-t8m-mono", style: "font-weight:700;color:var(--ma-heading);", text: ax.has_data ? ax.score.toFixed(0) : "--" })
              ]);
            }))
          ])
        ]));
      }

      var grid = el("div", { className: "ma-t8m-card-grid" }, gridCards.map(function (c) {
        return el("article", { className: "ma-t8m-pcard", "data-model": c.model_id }, [
          el("div", { className: "ma-t8m-pcard-top" }, [
            el("div", { style: "min-width:0;" }, [
              el("div", { className: "ma-t8m-pcard-name", text: c.display_name }),
              el("div", { className: "ma-t8m-pcard-meta", text: "#" + c.rank + " · " + c.provider + " · " + c.archetype_zh })
            ]),
            el("span", { className: "ma-t8m-mono", style: "font-size:20px;font-weight:700;color:var(--ma-seat-a-ink);", text: c.power_score.toFixed(1) })
          ]),
          el("div", { className: "ma-t8m-pcard-mid" }, [
            makeMiniRadarSvg(c, state.dataset.axis_defs, state.theme),
            el("div", { className: "ma-t8m-pcard-stats" }, [
              el("div", null, [el("span", { className: "ma-t8m-stat-k", text: "Elo" }), el("span", { className: "ma-t8m-stat-v ma-t8m-mono", text: c.elo.toFixed(0) })]),
              el("div", null, [el("span", { className: "ma-t8m-stat-k", text: "胜率" }), el("span", { className: "ma-t8m-stat-v ma-t8m-mono", text: Math.round(c.win_rate * 100) + "%" })]),
              el("div", null, [el("span", { className: "ma-t8m-stat-k", text: "屠龙指数" }), el("span", { className: "ma-t8m-stat-v ma-t8m-mono", text: c.axes.giant_slayer.has_data ? c.axes.giant_slayer.score.toFixed(0) : "--" })]),
              el("div", null, [el("span", { className: "ma-t8m-stat-k", text: "延迟" }), el("span", { className: "ma-t8m-stat-v ma-t8m-mono", text: c.avg_latency_ms != null ? Math.round(c.avg_latency_ms) + "ms" : "--" })])
            ])
          ]),
          el("div", { className: "ma-t8m-pcard-foot" }, [
            el("span", { className: "ma-t8m-pcard-meta", text: c.matches_played + " 局" + (c.pareto_optimal ? " · Pareto 前沿" : "") }),
            el("button", {
              type: "button",
              className: "ma-t8m-card-btn",
              text: "详情穿透",
              onclick: function (ev) { openModal(c.model_id, ev.currentTarget); }
            })
          ])
        ]);
      }));
      dom.galleryResultsHost.appendChild(grid);
    }

    function buildCardsView() {
      var searchInput = el("input", {
        type: "search",
        id: "ma-t8m-model-search",
        className: "ma-t8m-search",
        placeholder: "搜索模型、厂商或战法类型...",
        "aria-label": "搜索模型或厂商",
        value: state.searchQuery,
        oninput: function (ev) {
          state.searchQuery = ev.target.value;
          renderGalleryContent();
        }
      });

      var sortItems = [
        { key: "power", label: "综合战力" },
        { key: "elo", label: "Elo 排名" },
        { key: "efficiency", label: "单胜性价比" },
        { key: "slayer", label: "屠龙指数" }
      ];

      var toolbar = el("div", { className: "ma-t8m-gallery-bar" }, [
        el("div", { className: "ma-t8m-search-wrap" }, [
          el("label", { className: "ma-t8m-sr", for: "ma-t8m-model-search", text: "搜索模型或厂商" }),
          searchInput
        ]),
        el("div", { className: "ma-t8m-ctrl-group" }, [
          el("div", { className: "ma-t8m-seg", role: "group", "aria-label": "排序维度" }, sortItems.map(function (it) {
            return el("button", {
              type: "button",
              className: "ma-t8m-seg-btn",
              "aria-pressed": state.sortBy === it.key ? "true" : "false",
              text: it.label,
              onclick: function () {
                state.sortBy = it.key;
                render();
              }
            });
          })),
          el("button", {
            type: "button",
            className: "ma-t8m-btn" + (state.paretoOnly ? " ma-t8m-btn-active" : " ma-t8m-btn-soft"),
            "aria-pressed": state.paretoOnly ? "true" : "false",
            text: "仅 Pareto 前沿",
            onclick: function () {
              state.paretoOnly = !state.paretoOnly;
              render();
            }
          })
        ])
      ]);

      var dewhaleBanner = el("div", {
        style: "font-size:12px;color:var(--ma-muted);margin-bottom:14px;",
        text: "去氪六维规范：已彻底移除总消耗、总 Token 与氪金规模维度。所有指标按 0–100 分位归一，缺失遥测项诚实标记为 --。"
      });

      dom.galleryResultsHost = el("div", null);
      renderGalleryContent();

      return el("section", { "aria-label": "六维战力球星卡列表" }, [toolbar, dewhaleBanner, dom.galleryResultsHost]);
    }

    function setExportStatus(msg, isErr) {
      state.exportStatus = msg;
      state.exportIsError = Boolean(isErr);
      if (dom.exportStatusEl) {
        dom.exportStatusEl.textContent = msg;
        dom.exportStatusEl.className = "ma-t8m-status" + (isErr ? " ma-t8m-status-err" : "");
      }
    }

    function exportPosterPng() {
      if (!dom.posterCanvas) return;
      var t0 = performance.now();
      redrawPosterCanvas();
      var replay = getCurrentReplay();
      var card = getCardById(state.featuredModelId);
      var fname = "motionarena_" + replay.match_id + "_" + (card ? card.model_id.replace(/[^a-zA-Z0-9_-]+/g, "-") : "card") + "_9x16.png";
      if (typeof dom.posterCanvas.toBlob === "function") {
        dom.posterCanvas.toBlob(function (blob) {
          if (!blob) {
            setExportStatus("PNG 导出失败：浏览器返回空图像。", true);
            return;
          }
          var elapsed = Math.round(performance.now() - t0);
          var url = URL.createObjectURL(blob);
          var a = document.createElement("a");
          a.href = url;
          a.download = fname;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
          setExportStatus("已生成本地 1080×1920 PNG：" + fname + "（" + (blob.size / 1024).toFixed(1) + " KB · 耗时 " + elapsed + " ms · 服务端 CPU: 0%）", false);
        }, "image/png");
      } else {
        setExportStatus("当前浏览器不支持 canvas.toBlob。", true);
      }
    }

    function recordLocalVideo() {
      if (state.recording || !dom.posterCanvas) return;
      var hasCapture = typeof dom.posterCanvas.captureStream === "function";
      var hasRecorder = typeof window.MediaRecorder === "function";
      if (!hasCapture || !hasRecorder) {
        setExportStatus("当前环境不支持 MediaRecorder/captureStream，请使用「导出 9:16 PNG 海报」。", true);
        return;
      }
      var stream;
      var mime = "";
      var candidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
      for (var i = 0; i < candidates.length; i++) {
        if (window.MediaRecorder.isTypeSupported && window.MediaRecorder.isTypeSupported(candidates[i])) {
          mime = candidates[i];
          break;
        }
      }
      try {
        stream = dom.posterCanvas.captureStream(30);
      } catch (err) {
        setExportStatus("捕获画布视频流失败：" + String(err && err.message || err), true);
        return;
      }
      var chunks = [];
      var recorder;
      try {
        recorder = mime ? new window.MediaRecorder(stream, { mimeType: mime }) : new window.MediaRecorder(stream);
      } catch (err2) {
        setExportStatus("初始化本地录制器失败：" + String(err2 && err2.message || err2), true);
        return;
      }
      state.recording = true;
      if (dom.recordBtn) {
        dom.recordBtn.disabled = true;
        dom.recordBtn.textContent = "本地录制中...";
      }
      var replay = getCurrentReplay();
      var durMs = state.exportDurationSec * 1000;
      var startTs = performance.now();
      setExportStatus("正在本地浏览器 30fps 录制 " + state.exportDurationSec + " 秒高光片段（服务端 CPU: 0%）...", false);

      recorder.ondataavailable = function (ev) {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = function () {
        state.recording = false;
        if (dom.recordBtn) {
          dom.recordBtn.disabled = false;
          dom.recordBtn.textContent = "录制 9:16 视频 (本地)";
        }
        stream.getTracks().forEach(function (t) { t.stop(); });
        var blob = new Blob(chunks, { type: mime || "video/webm" });
        var fname = "motionarena_" + replay.match_id + "_9x16.webm";
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = fname;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
        setExportStatus("本地视频已导出：" + fname + "（" + (blob.size / 1024).toFixed(1) + " KB · 服务端 CPU: 0%）", false);
        redrawPosterCanvas();
      };

      recorder.start();
      recordTimer = setInterval(function () {
        var frac = Math.min(1, (performance.now() - startTs) / durMs);
        redrawPosterCanvas(frac);
        if (frac >= 1) {
          clearInterval(recordTimer);
          recordTimer = 0;
          if (recorder.state !== "inactive") recorder.stop();
        }
      }, 33);
    }

    function copyText(text, btn) {
      function markCopied() {
        var old = btn.textContent;
        btn.textContent = "已复制";
        setTimeout(function () { if (btn.isConnected) btn.textContent = old; }, 1400);
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(text).then(markCopied).catch(function () {
          fallbackCopy();
        });
      } else {
        fallbackCopy();
      }
      function fallbackCopy() {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy"); markCopied(); } catch (_) {}
        document.body.removeChild(ta);
      }
    }

    function buildExportView() {
      var hasWebCodecs = typeof window.VideoEncoder === "function";
      var hasMediaRec = typeof window.MediaRecorder === "function";
      var q = state.dataset.offline_queue || { jobs: [] };
      var jobs = Array.isArray(q.jobs) ? q.jobs : [];

      dom.posterCanvas = el("canvas", {
        className: "ma-t8m-poster-canvas",
        width: "1080",
        height: "1920",
        role: "img",
        "aria-label": "1080x1920 竖屏 9:16 战报预览画布"
      });
      attachResizeObserver(dom.posterCanvas, function () { redrawPosterCanvas(); });

      var replaySel = el("select", {
        className: "ma-t8m-select",
        id: "ma-t8m-exp-replay",
        onchange: function (ev) { selectReplay(ev.target.value, false); }
      }, state.dataset.replays.map(function (r) {
        var tag = isTier0CostAllowed(r) ? "[Tier-0]" : "[Tier-1]";
        return el("option", {
          value: r.match_id,
          selected: r.match_id === state.replayId ? "selected" : null,
          text: tag + " " + r.seats[0].label + " vs " + r.seats[1].label
        });
      }));

      var modelSel = el("select", {
        className: "ma-t8m-select",
        id: "ma-t8m-exp-model",
        onchange: function (ev) {
          state.featuredModelId = ev.target.value;
          redrawPosterCanvas();
        }
      }, state.dataset.cards.map(function (c) {
        return el("option", {
          value: c.model_id,
          selected: c.model_id === state.featuredModelId ? "selected" : null,
          text: "#" + c.rank + " " + c.display_name + " (" + c.power_score.toFixed(1) + ")"
        });
      }));

      dom.recordBtn = el("button", {
        type: "button",
        className: "ma-t8m-btn ma-t8m-btn-soft",
        disabled: state.recording ? true : null,
        text: state.recording ? "本地录制中..." : "录制 9:16 视频 (本地)",
        onclick: recordLocalVideo
      });
      dom.exportStatusEl = el("div", {
        className: "ma-t8m-status" + (state.exportIsError ? " ma-t8m-status-err" : ""),
        role: "status",
        "aria-live": "polite",
        text: state.exportStatus || "本地画布 1080×1920 实时就绪，导出过程不请求任何服务端编码接口。"
      });

      var curReplay = getCurrentReplay();
      var tier0 = isTier0CostAllowed(curReplay);

      var exportBox = el("div", { className: "ma-t8m-export-box" }, [
        el("h2", { className: "ma-t8m-h2", text: "本地浏览器 9:16 战报导出工坊" }),
        el("div", { className: "ma-t8m-cap-row" }, [
          el("span", null, ["渲染位置：", el("span", { className: "ma-t8m-cap-val", text: "服务端 CPU: 0% · 本地浏览器渲染" })]),
          el("span", null, ["WebCodecs VideoEncoder：", el("span", { className: "ma-t8m-cap-val", text: hasWebCodecs ? "已支持" : "不支持（自动回退 MediaRecorder）" })]),
          el("span", null, ["MediaRecorder：", el("span", { className: "ma-t8m-cap-val", text: hasMediaRec ? "已就绪" : "不可用" })]),
          el("span", null, ["当前权威标签：", el("span", { className: "ma-t8m-cap-val", style: tier0 ? "color:var(--ma-seat-a-ink)" : "color:var(--ma-crimson-ink)", text: tier0 ? "TIER-0 OFFICIAL" : UNVERIFIED_MARK })])
        ]),
        el("div", { className: "ma-t8m-form-row" }, [
          el("div", { className: "ma-t8m-field" }, [
            el("label", { for: "ma-t8m-exp-replay", text: "回放对局（高光帧源）" }),
            replaySel
          ]),
          el("div", { className: "ma-t8m-field" }, [
            el("label", { for: "ma-t8m-exp-model", text: "底部球星卡模型" }),
            modelSel
          ])
        ]),
        el("div", { className: "ma-t8m-export-actions" }, [
          el("button", {
            type: "button",
            className: "ma-t8m-cta",
            text: "导出 9:16 PNG 海报",
            onclick: exportPosterPng
          }),
          dom.recordBtn,
          el("div", { className: "ma-t8m-seg", role: "group", "aria-label": "录制时长" }, [3, 5].map(function (sec) {
            return el("button", {
              type: "button",
              className: "ma-t8m-seg-btn ma-t8m-mono",
              "aria-pressed": state.exportDurationSec === sec ? "true" : "false",
              text: sec + "s",
              onclick: function () {
                state.exportDurationSec = sec;
                render();
              }
            });
          }))
        ]),
        dom.exportStatusEl
      ]);

      // Offline Top-20 Queue read-only manifest
      var queueRows = [];
      jobs.forEach(function (job, idx) {
        var jId = job.match_id || ("job_" + idx);
        var jTier0 = job.tier === "tier0_official" && job.watermark !== UNVERIFIED_MARK;
        var cmd = job.ffmpeg_cmd || (Array.isArray(job.ffmpeg_args) ? ("ffmpeg " + job.ffmpeg_args.join(" ")) : "");
        var expanded = state.expandedCmdJobId === jId;
        queueRows.push(el("tr", null, [
          el("td", { className: "ma-t8m-mono", text: "#" + (job.priority || idx + 1) }),
          el("td", { className: "ma-t8m-mono", text: jId }),
          el("td", null, [
            el("span", {
              className: "ma-t8m-auth-tag " + (jTier0 ? "ma-t8m-auth-official" : "ma-t8m-auth-unverified"),
              text: jTier0 ? "TIER-0" : UNVERIFIED_MARK
            })
          ]),
          el("td", { className: "ma-t8m-mono", text: "T" + (job.peak_tick || "--") + (job.delta_win_prob != null ? (" · " + Math.round(Number(job.delta_win_prob) * 100) + "%") : "") }),
          el("td", { className: "ma-t8m-mono", text: (job.codec || q.codec || "h264_videotoolbox") + " · " + (job.target_fps || q.target_fps || 30) + "fps" }),
          el("td", null, [
            el("button", {
              type: "button",
              className: "ma-t8m-card-btn",
              text: expanded ? "收起命令" : "预览命令",
              onclick: function () {
                state.expandedCmdJobId = expanded ? null : jId;
                render();
              }
            })
          ])
        ]));
        if (expanded && cmd) {
          queueRows.push(el("tr", null, [
            el("td", { colspan: "6", style: "padding-top:2px;padding-bottom:12px;" }, [
              el("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:8px;" }, [
                el("span", { style: "font-size:11px;color:var(--ma-muted);", text: "只读 dry-run 命令预览（不在此页面执行服务端编码）" }),
                el("button", {
                  type: "button",
                  className: "ma-t8m-btn ma-t8m-btn-soft",
                  style: "padding:4px 10px;font-size:11px;",
                  text: "复制命令",
                  onclick: function (ev) { copyText(cmd, ev.currentTarget); }
                })
              ]),
              el("pre", { className: "ma-t8m-cmd-pre ma-t8m-mono", text: sanitizeText(cmd) })
            ])
          ]));
        }
      });

      var queueBox = el("div", { className: "ma-t8m-export-box" }, [
        el("h2", { className: "ma-t8m-h2", text: "离线每日 Top-20 渲染队列（只读清单）" }),
        el("div", { className: "ma-t8m-cap-row" }, [
          el("span", null, ["隔离状态：", el("span", { className: "ma-t8m-cap-val", text: "与裁判服物理隔离" })]),
          el("span", null, ["编码器：", el("span", { className: "ma-t8m-cap-val ma-t8m-mono", text: (q.codec || "h264_videotoolbox") + " · " + (q.target_fps || 30) + "fps" })]),
          el("span", null, ["日上限：", el("span", { className: "ma-t8m-cap-val ma-t8m-mono", text: jobs.length + " / " + (q.daily_cap || 20) })]),
          el("span", null, ["输出目录：", el("span", { className: "ma-t8m-cap-val ma-t8m-mono", text: q.output_root || "./media-offline" })])
        ]),
        jobs.length
          ? el("div", { className: "ma-t8m-queue-table-wrap" }, [
              el("table", { className: "ma-t8m-table" }, [
                el("thead", null, [
                  el("tr", null, [
                    el("th", { text: "序" }),
                    el("th", { text: "对局 ID" }),
                    el("th", { text: "权威级别" }),
                    el("th", { text: "高光峰值" }),
                    el("th", { text: "编码规格" }),
                    el("th", { text: "命令" })
                  ])
                ]),
                el("tbody", null, queueRows)
              ])
            ])
          : el("div", { className: "ma-t8m-empty", style: "margin-top:12px;", text: "当前无离线待渲染任务。" })
      ]);

      return el("section", { className: "ma-t8m-export-grid", "aria-label": "端云导出与离线队列" }, [
        el("div", { className: "ma-t8m-poster-frame" }, [dom.posterCanvas]),
        el("div", { className: "ma-t8m-export-side" }, [exportBox, queueBox])
      ]);
    }

    function renderModal() {
      if (!dom.modalHost) return;
      dom.modalHost.innerHTML = "";
      if (!state.modalModelId) return;
      var card = getCardById(state.modalModelId);
      if (!card) return;

      dom.modalCloseBtn = el("button", {
        type: "button",
        className: "ma-t8m-btn ma-t8m-btn-soft",
        "aria-label": "关闭模型详情弹窗",
        text: "关闭",
        onclick: closeModal
      });

      dom.modalRadarCanvas = el("canvas", {
        className: "ma-t8m-modal-radar",
        role: "img",
        "aria-label": card.display_name + " 六维去氪雷达详情"
      });
      attachResizeObserver(dom.modalRadarCanvas, redrawModalRadar);

      var axisDetails = state.dataset.axis_defs.map(function (def) {
        var ax = card.axes[def.key];
        return el("li", { className: "ma-t8m-detail-item" }, [
          el("div", { style: "display:flex;justify-content:space-between;align-items:baseline;gap:8px;" }, [
            el("strong", { style: "color:var(--ma-heading);font-size:13px;", text: def.label_zh }),
            el("span", { className: "ma-t8m-mono", style: "font-weight:700;color:" + (ax.has_data ? "var(--ma-seat-a-ink)" : "var(--ma-muted)") + ";", text: ax.has_data ? (ax.score.toFixed(1) + " 分位 · " + ax.raw_display) : "暂无遥测" })
          ]),
          el("div", { style: "color:var(--ma-muted);margin-top:2px;", text: ax.basis_zh })
        ]);
      });

      var upsets = (card.drilldown && Array.isArray(card.drilldown.notable_upsets)) ? card.drilldown.notable_upsets : [];
      var topGames = (card.drilldown && Array.isArray(card.drilldown.top_games)) ? card.drilldown.top_games : [];

      var vsTop = card.drilldown && card.drilldown.vs_top_tier_record;
      var vsTopText = !vsTop ? "--" : (typeof vsTop === "string" ? vsTop : (vsTop.display || ((vsTop.wins || 0) + "胜-" + (vsTop.losses || 0) + "负")));
      var modal = el("div", {
        className: "ma-t8m-modal",
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": "ma-t8m-modal-title",
        onclick: function (ev) { ev.stopPropagation(); }
      }, [
        el("div", { className: "ma-t8m-modal-head" }, [
          el("div", null, [
            el("div", { className: "ma-t8m-eyebrow", text: "ARENA POWER 详情穿透 · #" + card.rank }),
            el("h2", { id: "ma-t8m-modal-title", className: "ma-t8m-radar-title", text: card.display_name }),
            el("div", { className: "ma-t8m-radar-sub", text: card.provider + " · " + card.archetype_zh + " · Elo " + card.elo.toFixed(1) + " · 胜率 " + Math.round(card.win_rate * 100) + "% · " + card.matches_played + " 局" })
          ]),
          dom.modalCloseBtn
        ]),
        el("div", { className: "ma-t8m-modal-grid" }, [
          el("div", null, [
            dom.modalRadarCanvas,
            el("div", { className: "ma-t8m-cap-row", style: "margin-top:10px;" }, [
              el("span", null, ["综合战力：", el("span", { className: "ma-t8m-cap-val ma-t8m-mono", text: card.power_score.toFixed(1) })]),
              el("span", null, ["合规完赛：", el("span", { className: "ma-t8m-cap-val ma-t8m-mono", text: (card.drilldown && card.drilldown.clean_match_pct != null ? Number(card.drilldown.clean_match_pct).toFixed(1) : ((1 - card.violation_rate) * 100).toFixed(1)) + "%" })]),
              el("span", null, ["头部对阵：", el("span", { className: "ma-t8m-cap-val ma-t8m-mono", text: vsTopText })])
            ]),
            topGames.length
              ? el("div", { style: "font-size:12px;color:var(--ma-muted);margin-top:10px;", text: "代表赛项：" + topGames.map(function (g) { return typeof g === "string" ? g : (g.game_name_zh || g.name || g.game_id || ""); }).filter(Boolean).join("、") })
              : null,
            el("div", { style: "margin-top:14px;" }, [
              el("button", {
                type: "button",
                className: "ma-t8m-cta",
                text: "导出 9:16 战报卡",
                onclick: function () {
                  state.featuredModelId = card.model_id;
                  closeModal();
                  setTab("export");
                }
              })
            ])
          ]),
          el("div", null, [
            el("div", { style: "font-size:12px;font-weight:700;color:var(--ma-heading);", text: "六维去氪指标明细" }),
            el("ul", { className: "ma-t8m-detail-list" }, axisDetails),
            upsets.length
              ? el("div", { style: "margin-top:12px;" }, [
                  el("div", { style: "font-size:12px;font-weight:700;color:var(--ma-heading);", text: "代表爆冷 / 屠龙战绩" }),
                  el("ul", { className: "ma-t8m-detail-list" }, upsets.slice(0, 4).map(function (u) {
                    var txt = typeof u === "string" ? u : ((u.headline_zh ? u.headline_zh + " " : (u.opponent ? "击败 " + normalizeModelName(u.opponent) : (u.match_id || "对局"))) + (u.elo_gap ? "（Elo +" + Math.round(u.elo_gap) + "）" : ""));
                    return el("li", { className: "ma-t8m-detail-item", text: sanitizeText(txt) });
                  }))
                ])
              : el("div", { style: "margin-top:10px;font-size:12px;color:var(--ma-muted);", text: "暂无显著低排名爆冷记录（或遥测覆盖有限）。" })
          ])
        ])
      ]);

      dom.modalHost.appendChild(el("div", {
        className: "ma-t8m-backdrop",
        onclick: closeModal
      }, [modal]));

      redrawModalRadar();
    }

    var root = el("div", { className: "ma-t8m", "data-ma-theme": state.theme });
    containerEl.innerHTML = "";
    containerEl.appendChild(root);

    function render() {
      // Disconnect prior element ResizeObservers before replacing DOM subtree
      observers.forEach(function (ro) { ro.disconnect(); });
      observers = [];

      var curReplay = getCurrentReplay();
      var isCurTier0 = isTier0CostAllowed(curReplay);

      var tabs = [
        { key: "replay", label: "同种子分屏回放" },
        { key: "cards", label: "六维战力球星卡" },
        { key: "export", label: "端云导出队列" }
      ];

      var tabList = el("nav", { className: "ma-t8m-nav", role: "tablist", "aria-label": "媒体工坊视图切换" }, tabs.map(function (t, ti) {
        return el("button", {
          type: "button",
          role: "tab",
          id: "ma-t8m-tab-" + t.key,
          className: "ma-t8m-tab",
          "aria-selected": state.tab === t.key ? "true" : "false",
          tabindex: state.tab === t.key ? "0" : "-1",
          text: t.label,
          onclick: function () { setTab(t.key); },
          onkeydown: function (ev) {
            if (ev.key === "ArrowRight") {
              ev.preventDefault();
              setTab(tabs[(ti + 1) % tabs.length].key);
            } else if (ev.key === "ArrowLeft") {
              ev.preventDefault();
              setTab(tabs[(ti + tabs.length - 1) % tabs.length].key);
            }
          }
        });
      }));

      dom.themeLightBtn = el("button", {
        type: "button",
        className: "ma-t8m-seg-btn",
        "aria-pressed": state.theme === "light" ? "true" : "false",
        text: "浅色",
        onclick: function () { setTheme("light"); }
      });
      dom.themeDarkBtn = el("button", {
        type: "button",
        className: "ma-t8m-seg-btn",
        "aria-pressed": state.theme === "dark" ? "true" : "false",
        text: "深色",
        onclick: function () { setTheme("dark"); }
      });

      var topbar = el("header", { className: "ma-t8m-topbar" }, [
        el("div", { className: "ma-t8m-brand" }, [
          el(headingTag, { className: "ma-t8m-title", text: "MotionArena" }),
          el("span", { className: "ma-t8m-subtitle", text: "Top-8 媒体工坊" })
        ]),
        tabList,
        el("div", { className: "ma-t8m-top-actions" }, [
          el("div", { className: "ma-t8m-seg", role: "group", "aria-label": "权威级别回放切换" }, [
            el("button", {
              type: "button",
              className: "ma-t8m-seg-btn",
              "data-tier": "tier0_official",
              "aria-pressed": isCurTier0 ? "true" : "false",
              text: "Tier-0 官方权威",
              onclick: function () { switchTier("tier0_official"); }
            }),
            el("button", {
              type: "button",
              className: "ma-t8m-seg-btn",
              "data-tier": "tier1_byok",
              "aria-pressed": !isCurTier0 ? "true" : "false",
              text: "Tier-1 BYOK 未验真",
              onclick: function () { switchTier("tier1_byok"); }
            })
          ]),
          el("div", { className: "ma-t8m-seg", role: "group", "aria-label": "明暗主题切换" }, [
            dom.themeLightBtn,
            dom.themeDarkBtn
          ])
        ])
      ]);

      var mainContent;
      if (state.tab === "cards") mainContent = buildCardsView();
      else if (state.tab === "export") mainContent = buildExportView();
      else mainContent = buildReplayView();

      dom.modalHost = el("div", null);

      var shell = el("div", { className: "ma-t8m-shell" }, [
        topbar,
        state.dataset.isEmergencyFallback
          ? el("div", { className: "ma-t8m-notice", text: "应急离线数据：未检测到 media_data.js 或后端 API，当前展示最小回放样本。" })
          : null,
        el("main", { className: "ma-t8m-panel", role: "tabpanel", "aria-labelledby": "ma-t8m-tab-" + state.tab }, [
          mainContent
        ]),
        dom.modalHost
      ]);

      root.innerHTML = "";
      root.appendChild(shell);

      redrawAllCanvases();
      renderModal();
    }

    function onWindowResize() {
      redrawAllCanvases();
    }
    function onKeyDown(ev) {
      if (ev.key === "Escape" && state.modalModelId) {
        closeModal();
      }
    }
    window.addEventListener("resize", onWindowResize);
    window.addEventListener("keydown", onKeyDown);

    render();
    if (typeof opts.onThemeChange === "function") opts.onThemeChange(state.theme);

    // Optional live API upgrade when served over HTTP(S) — zero errors on file:// or offline static hosts
    if (opts.apiBase && (window.location.protocol === "http:" || window.location.protocol === "https:")) {
      var base = String(opts.apiBase).replace(/\/+$/, "");
      var fetchOpts = abortCtrl ? { signal: abortCtrl.signal } : {};
      fetch(base + "/health", fetchOpts)
        .then(function (res) {
          if (!res.ok) return null;
          return res.json();
        })
        .then(function (health) {
          if (!health || !health.ok) return;
          state.apiConnected = true;
          return Promise.all([
            fetch(base + "/replays", fetchOpts).then(function (r) { return r.ok ? r.json() : null; }),
            fetch(base + "/power-cards", fetchOpts).then(function (r) { return r.ok ? r.json() : null; }),
            fetch(base + "/offline-queue", fetchOpts).then(function (r) { return r.ok ? r.json() : null; })
          ]).then(function (results) {
            var repRes = results[0];
            var cardRes = results[1];
            var qRes = results[2];
            var merged = {
              schema: "motionarena.media_data.v1",
              generated_at: new Date().toISOString(),
              source: base,
              axis_defs: (cardRes && cardRes.axis_defs) || state.dataset.axis_defs,
              cards: (cardRes && cardRes.cards) || state.dataset.cards,
              replays: state.dataset.replays,
              highlights_by_match: state.dataset.highlights_by_match,
              offline_queue: qRes || state.dataset.offline_queue
            };
            if (repRes && Array.isArray(repRes.replays) && repRes.replays.length) {
              var hasFullFrames = repRes.replays.every(function (r) { return Array.isArray(r.frames) && r.frames.length > 0; });
              if (hasFullFrames) {
                merged.replays = repRes.replays;
                if (repRes.highlights_by_match) merged.highlights_by_match = repRes.highlights_by_match;
              }
            }
            if (!state.dataset.isEmergencyFallback) {
              // Refresh queue and cards smoothly; keep current replay selection if valid
              state.dataset = normalizeDataset(merged);
              if (!state.dataset.replays.some(function (r) { return r.match_id === state.replayId; })) {
                state.replayId = state.dataset.replays[0].match_id;
                state.frameIdx = 0;
              }
              render();
            } else if (repRes && Array.isArray(repRes.replays) && repRes.replays.length) {
              var fullPromises = repRes.replays.map(function (item) {
                var mid = item.match_id || (item.replay && item.replay.match_id);
                if (item.frames && item.frames.length) return Promise.resolve({ replay: item });
                return fetch(base + "/replays/" + encodeURIComponent(mid), fetchOpts)
                  .then(function (r) { return r.ok ? r.json() : null; });
              });
              return Promise.all(fullPromises).then(function (fullItems) {
                var okReplays = [];
                var hiMap = {};
                fullItems.forEach(function (it) {
                  if (!it) return;
                  var rep = it.replay || it;
                  if (rep && Array.isArray(rep.frames)) {
                    okReplays.push(rep);
                    if (it.highlights) hiMap[rep.match_id] = it.highlights;
                  }
                });
                if (okReplays.length) {
                  merged.replays = okReplays;
                  merged.highlights_by_match = hiMap;
                  state.dataset = normalizeDataset(merged);
                  state.replayId = state.dataset.replays[0].match_id;
                  state.featuredModelId = pickDefaultModel(state.dataset);
                  render();
                }
              });
            }
          });
        })
        .catch(function () {
          // Graceful offline fallback — silent zero-console-error degradation.
        });
    }

    activeInstance = {
      containerEl: containerEl,
      dispose: function () {
        stopPlayback();
        if (recordTimer) {
          clearInterval(recordTimer);
          recordTimer = 0;
        }
        if (abortCtrl) abortCtrl.abort();
        observers.forEach(function (ro) { ro.disconnect(); });
        observers = [];
        window.removeEventListener("resize", onWindowResize);
        window.removeEventListener("keydown", onKeyDown);
        containerEl.innerHTML = "";
      }
    };
    return activeInstance;
  }

  function unmount() {
    if (activeInstance) {
      activeInstance.dispose();
      activeInstance = null;
    }
  }

  window.MotionArenaTop8 = window.MotionArenaTop8 || {};
  window.MotionArenaTop8.media = {
    mount: mount,
    unmount: unmount,
    version: VERSION
  };
})();
