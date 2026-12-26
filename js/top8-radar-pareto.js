/* MotionArena Top-8 Slice S2: Radical Honesty Radar, 3-Tier Pareto & Dual-Clock UI
 * Global namespace: window.MotionArenaTop8.radar = { mount, unmount, version: "1.0.0" }
 * Zero build step, pure vanilla JS, CSS scoped strictly under .t8r-root.
 * Strictly official model names only; neutral Codex gray, blue, sky, indigo, amber, crimson palette.
 */
(function (root) {
  "use strict";

  var VERSION = "1.0.0";
  var STYLE_ID = "top8-radar-pareto-styles";
  var INSTANCE_SEQ = 0;
  var activeInstance = null;

  var NON_CANONICAL_PATTERNS = [
    /DS\u5feb\u7248/,
    /\u5343\u95eeMax/,
    /\u5343\u95ee35B/,
    /\u6df1\u6c42\u5feb\u7248/,
    /GLM5\u5feb/
  ];

  var TIER_ORDER = ["fast_low", "balanced_high", "max_persistent"];
  var TIER_META = {
    fast_low: { label: "Fast/Low", zh: "极速" },
    balanced_high: { label: "Balanced/High", zh: "均衡" },
    max_persistent: { label: "Max/Persistent", zh: "旗舰" }
  };

  var VIEW_META = {
    cost: { label: "Elo vs Cost", xLabel: "单局估算成本 (USD)", short: "Cost" },
    time: { label: "Elo vs Latency", xLabel: "平均响应延迟 (ms)", short: "Latency" },
    cost_x_time2: { label: "Elo vs Cost×Time²", xLabel: "Cost × Time² (USD·s²)", short: "Cost×Time²" }
  };

  var FALLBACK_MODELS = [
    { id: "GPT-6.3", provider: "OpenAI", elo: 2012.8, n: 23, rd: 231.8, cost: 0.02294, ms: 19911 },
    { id: "Claude Opus 5.5", provider: "Anthropic", elo: 1940.5, n: 18, rd: 245.0, cost: 0.0312, ms: 21400 },
    { id: "Qwen4-Max", provider: "Alibaba", elo: 1882.4, n: 19, rd: 241.2, cost: 0.0118, ms: 14200 },
    { id: "Gemini-4-Hydrogen", provider: "Google", elo: 1835.1, n: 14, rd: 268.5, cost: 0.0084, ms: 11800 },
    { id: "DeepSeek-V4.1-Flash", provider: "DeepSeek", elo: 1796.3, n: 16, rd: 256.0, cost: 0.0021, ms: 6200 },
    { id: "DeepSeek-V4-Pro", provider: "DeepSeek", elo: 1764.8, n: 11, rd: 279.0, cost: 0.0056, ms: 12900 },
    { id: "GLM-5.4", provider: "Zhipu", elo: 1741.2, n: 12, rd: 274.0, cost: 0.0049, ms: 10500 },
    { id: "Qwen4-35B", provider: "Alibaba", elo: 1689.5, n: 8, rd: 304.2, cost: 0.0014, ms: 4800 }
  ];

  function buildFallbackData() {
    var models = [];
    var matrix = [];
    var pointsByView = { cost: [], time: [], cost_x_time2: [] };
    var mults = {
      fast_low: { dElo: -48, c: 0.42, t: 0.48 },
      balanced_high: { dElo: 0, c: 1.0, t: 1.0 },
      max_persistent: { dElo: 36, c: 2.35, t: 1.9 }
    };

    FALLBACK_MODELS.forEach(function (m) {
      var bucket = m.n < 10 ? "unranked" : "small_sample";
      var labelZh = m.n < 10 ? "未定级 <10" : "小样本 10-29";
      var honestyModel = {
        model_id: m.id,
        provider: m.provider,
        matches_played: m.n,
        rd_estimate: m.rd,
        sample_bucket: bucket,
        sample_label_zh: labelZh,
        honesty_status: bucket,
        gate_passed: false,
        gray_badge: true,
        gate_reasons: ["RD > 65", "N < 25"]
      };
      models.push(honestyModel);

      var tiers = {};
      var spElo = [];
      var spCost = [];
      var spMs = [];
      TIER_ORDER.forEach(function (tier) {
        var k = mults[tier];
        var elo = Math.round((m.elo + k.dElo) * 10) / 10;
        var cost = Math.round(m.cost * k.c * 100000) / 100000;
        var ms = Math.round(m.ms * k.t);
        var ct2 = Math.round(cost * Math.pow(ms / 1000, 2) * 100000) / 100000;
        var pt = {
          point_id: m.id + "::" + tier,
          model_id: m.id,
          provider: m.provider,
          tier: tier,
          tier_label: TIER_META[tier].label,
          tier_label_zh: TIER_META[tier].zh,
          elo: elo,
          cost_usd: cost,
          latency_ms: ms,
          cost_x_time2: ct2,
          matches_played: m.n,
          rd_estimate: m.rd,
          honesty_status: bucket,
          sample_bucket: bucket,
          sample_label_zh: labelZh,
          gray_badge: true,
          pareto_optimal: false,
          dominated_by: [],
          telemetry_origin: tier === "balanced_high" ? "measured" : "projected_tier"
        };
        tiers[tier] = pt;
        spElo.push(elo);
        spCost.push(cost);
        spMs.push(ms);
        pointsByView.cost.push(Object.assign({}, pt));
        pointsByView.time.push(Object.assign({}, pt));
        pointsByView.cost_x_time2.push(Object.assign({}, pt));
      });

      matrix.push({
        model_id: m.id,
        provider: m.provider,
        honesty_status: bucket,
        sample_bucket: bucket,
        sample_label_zh: labelZh,
        rd_estimate: m.rd,
        matches_played: m.n,
        gray_badge: true,
        tiers: tiers,
        sparkline: { elo: spElo, cost: spCost, latency_ms: spMs }
      });
    });

    function markFrontier(pts, xKey) {
      var valid = pts.filter(function (p) { return isPosNum(p[xKey]) && isFiniteNum(p.elo); });
      valid.sort(function (a, b) { return a[xKey] - b[xKey] || b.elo - a.elo; });
      var bestY = -Infinity;
      var frontier = [];
      valid.forEach(function (p) {
        if (p.elo > bestY) {
          p.pareto_optimal = true;
          bestY = p.elo;
          frontier.push(p);
        } else {
          p.pareto_optimal = false;
        }
      });
      return {
        view: xKey === "cost_usd" ? "cost" : (xKey === "latency_ms" ? "time" : "cost_x_time2"),
        x_key: xKey,
        y_key: "elo",
        frontier_ids: frontier.map(function (p) { return p.point_id; }),
        frontier_points: frontier,
        points: pts,
        excluded_missing_telemetry_ids: []
      };
    }

    return {
      schema: "motionarena.radar.payload.v1",
      version: VERSION,
      data_origin: "fallback_static",
      honesty: {
        thresholds: { MAX_RD: 65, MIN_MATCHES_CONFIRMED: 25, MAX_SINGLE_GAME_WEIGHT: 0.25, MIN_KENDALL_TAU: 0.92 },
        summary: {
          total_models: models.length,
          confirmed_count: 0,
          small_sample_count: 7,
          unranked_count: 1,
          rd_unconverged_count: models.length,
          weight_cap_triggered: true,
          max_effective_game_weight: 0.25,
          bootstrap_mean_tau: 0.784,
          bootstrap_converged: false,
          headline_warning_zh: "离线兜底数据：全部模型处于 RD 未收敛或小样本阶段，仅作界面结构预览。"
        },
        models: models,
        weight_cap: {
          max_weight_cap: 0.25,
          raw_weights: { doudizhu: 0.361 },
          capped_weights: { doudizhu: 0.25 },
          capped_game_ids: ["doudizhu"],
          max_effective_weight: 0.25
        },
        bootstrap: { iterations: 1000, mean_tau: 0.784, p05_tau: 0.642, threshold: 0.92, converged: false },
        rule_semver_history: [
          { date: "2026-10-12", label: "v0.8.0", rule_semver: "0.8.0", is_rule_change: true, hollow_dot: true, elo_median: 1518, top1_elo: 1712, sample_n: 12, impact_note: "初始 OpenSkill 基线", data_origin: "rule_marker" },
          { date: "2026-11-04", label: "11-04", rule_semver: "0.8.0", is_rule_change: false, hollow_dot: false, elo_median: 1564, top1_elo: 1796, sample_n: 26, impact_note: "补充博弈论与斗地主对局", data_origin: "measured" },
          { date: "2026-11-28", label: "v0.9.0", rule_semver: "0.9.0", is_rule_change: true, hollow_dot: true, elo_median: 1621, top1_elo: 1895, sample_n: 41, impact_note: "引入单游戏 25% 权重封顶", data_origin: "rule_marker" },
          { date: "2026-12-14", label: "12-14", rule_semver: "0.9.0", is_rule_change: false, hollow_dot: false, elo_median: 1662, top1_elo: 1968, sample_n: 53, impact_note: "加入双时钟与超时惩罚", data_origin: "measured" },
          { date: "2026-12-26", label: "v1.0.0", rule_semver: "1.0.0", is_rule_change: true, hollow_dot: true, elo_median: 1714, top1_elo: 2012.8, sample_n: 61, impact_note: "冻结激进诚实门禁与 3 档帕累托", data_origin: "rule_marker" }
        ],
        excluded_traces: [
          { path: "traces/oneshot_scorecard_traces.jsonl", reason: "OFFLINE_DETERMINISTIC_VERIFY" },
          { path: "traces/2026-12_ep02_outdoor_br_smoke_clutch.jsonl", reason: "Single-seat highlight clip" }
        ]
      },
      pareto: {
        views: {
          cost: markFrontier(pointsByView.cost, "cost_usd"),
          time: markFrontier(pointsByView.time, "latency_ms"),
          cost_x_time2: markFrontier(pointsByView.cost_x_time2, "cost_x_time2")
        },
        models_matrix: matrix,
        default_featured_models: FALLBACK_MODELS.map(function (m) { return m.id; }),
        summary: { total_points: pointsByView.cost.length }
      },
      clocks: {
        tactical: { bank_ms: 45000, grace_ms: 50, per_move_cap_ms: 45000, game_count: 10 },
        realtime: { physics_hz: 60, policy_hz: 1, game_count: 6 },
        ab_drift: { ok: true, action: "ok", thresholds: { abandon_rate: 0.15, timeout_rate: 0.05 }, variants: { A: { abandon_rate: 0.04, timeout_rate: 0.01 }, B: { abandon_rate: 0.06, timeout_rate: 0.02 } } },
        zero_leak: true
      }
    };
  }

  function isFiniteNum(v) {
    return typeof v === "number" && Number.isFinite(v);
  }

  function isPosNum(v) {
    return typeof v === "number" && Number.isFinite(v) && v > 0;
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeModelName(name) {
    var s = String(name || "Unknown");
    for (var i = 0; i < NON_CANONICAL_PATTERNS.length; i++) {
      if (NON_CANONICAL_PATTERNS[i].test(s)) {
        return "[non-canonical]";
      }
    }
    return s;
  }

  function fmtCost(v) {
    if (!isPosNum(v)) return "—";
    if (v < 0.001) return "$" + v.toFixed(5);
    if (v < 0.01) return "$" + v.toFixed(4);
    if (v < 1) return "$" + v.toFixed(3);
    return "$" + v.toFixed(2);
  }

  function fmtLatency(ms) {
    if (!isPosNum(ms)) return "—";
    if (ms < 1000) return Math.round(ms) + "ms";
    var s = ms / 1000;
    return (s >= 10 ? s.toFixed(1) : s.toFixed(2)) + "s";
  }

  function fmtCT2(v) {
    if (!isPosNum(v)) return "—";
    if (v < 0.01) return v.toExponential(1);
    if (v < 10) return v.toFixed(2);
    if (v < 1000) return Math.round(v).toString();
    return v.toExponential(1);
  }

  function fmtXValue(viewKey, v) {
    if (viewKey === "cost") return fmtCost(v);
    if (viewKey === "time") return fmtLatency(v);
    return fmtCT2(v);
  }

  function fmtPct(v) {
    if (!isFiniteNum(v)) return "—";
    return (v * 100).toFixed(1) + "%";
  }

  function getStylesheet() {
    return [
      ".t8r-root{",
      "  --t8r-canvas:#FFFFFF;",
      "  --t8r-surface:#F9F9F9;",
      "  --t8r-surface-2:#F3F3F3;",
      "  --t8r-selected:#EEEFEF;",
      "  --t8r-line:#E5E7EB;",
      "  --t8r-line-strong:#D1D5DB;",
      "  --t8r-title:#202123;",
      "  --t8r-body:#4E5052;",
      "  --t8r-muted:#646669;",
      "  --t8r-cta-bg:#191C1D;",
      "  --t8r-cta-ink:#FFFFFF;",
      "  --t8r-cta-hover:#343839;",
      "  --t8r-blue:#2563EB;",
      "  --t8r-blue-ink:#1D4ED8;",
      "  --t8r-blue-bg:#EFF4FE;",
      "  --t8r-sky:#0284C7;",
      "  --t8r-indigo:#4F46E5;",
      "  --t8r-amber:#92400E;",
      "  --t8r-amber-dot:#B45309;",
      "  --t8r-amber-bg:#FDF6E9;",
      "  --t8r-crimson:#A33131;",
      "  --t8r-crimson-bg:#FBEFEF;",
      "  --t8r-grid:#ECEEF1;",
      "  --t8r-axis:#8B9097;",
      "  --t8r-focus:#2563EB;",
      "  color:var(--t8r-body);",
      "  background:var(--t8r-canvas);",
      "  font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;",
      "  font-size:13px;",
      "  line-height:1.45;",
      "  font-variant-numeric:tabular-nums;",
      "  width:100%;",
      "  max-width:100%;",
      "  min-width:0;",
      "  box-sizing:border-box;",
      "}",
      "[data-theme='dark'] .t8r-root,.t8r-root[data-theme='dark']{",
      "  --t8r-canvas:#111315;",
      "  --t8r-surface:#181B1F;",
      "  --t8r-surface-2:#22262C;",
      "  --t8r-selected:#2B3038;",
      "  --t8r-line:#2A2F37;",
      "  --t8r-line-strong:#3B424D;",
      "  --t8r-title:#F3F4F6;",
      "  --t8r-body:#C9CDD2;",
      "  --t8r-muted:#9CA3AF;",
      "  --t8r-cta-bg:#F3F4F6;",
      "  --t8r-cta-ink:#111315;",
      "  --t8r-cta-hover:#E5E7EB;",
      "  --t8r-blue:#60A5FA;",
      "  --t8r-blue-ink:#93C5FD;",
      "  --t8r-blue-bg:#17253B;",
      "  --t8r-sky:#38BDF8;",
      "  --t8r-indigo:#818CF8;",
      "  --t8r-amber:#F59E0B;",
      "  --t8r-amber-dot:#F59E0B;",
      "  --t8r-amber-bg:#2D2313;",
      "  --t8r-crimson:#F87171;",
      "  --t8r-crimson-bg:#311819;",
      "  --t8r-grid:#22272F;",
      "  --t8r-axis:#737B87;",
      "  --t8r-focus:#60A5FA;",
      "}",
      ".t8r-root *,.t8r-root *::before,.t8r-root *::after{box-sizing:border-box;min-width:0;}",
      ".t8r-stack{display:flex;flex-direction:column;gap:14px;width:100%;max-width:100%;}",
      ".t8r-strip{background:var(--t8r-surface);border-radius:8px;padding:9px 14px;display:flex;flex-direction:column;gap:5px;}",
      ".t8r-strip-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;}",
      ".t8r-kpi-row{display:flex;flex-wrap:wrap;align-items:baseline;gap:14px 18px;}",
      ".t8r-kpi{display:inline-flex;flex-wrap:wrap;align-items:baseline;gap:4px 6px;max-width:100%;}",
      ".t8r-kpi-label{font-size:12px;color:var(--t8r-muted);white-space:nowrap;}",
      ".t8r-kpi-val{font-size:14px;font-weight:600;color:var(--t8r-title);font-variant-numeric:tabular-nums;overflow-wrap:anywhere;}",
      ".t8r-kpi-val.is-warn{color:var(--t8r-amber);}",
      ".t8r-kpi-val.is-alert{color:var(--t8r-crimson);}",
      ".t8r-kpi-val.is-accent{color:var(--t8r-blue-ink);}",
      ".t8r-warn-line{font-size:12px;color:var(--t8r-amber);display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;overflow-wrap:anywhere;}",
      ".t8r-warn-line.is-ok{color:var(--t8r-muted);}",
      ".t8r-fallback-tag{font-size:11px;font-weight:600;color:var(--t8r-amber);background:var(--t8r-amber-bg);padding:2px 7px;border-radius:4px;}",
      ".t8r-btn-group{display:flex;flex-wrap:wrap;align-items:center;gap:4px;}",
      ".t8r-btn{",
      "  appearance:none;border:0;box-shadow:none;background:transparent;",
      "  color:var(--t8r-body);font:inherit;font-size:12px;font-weight:500;",
      "  padding:6px 10px;border-radius:6px;cursor:pointer;line-height:1.25;",
      "  display:inline-flex;align-items:center;justify-content:center;gap:5px;",
      "  white-space:nowrap;transition:background-color 140ms ease,color 140ms ease;",
      "}",
      ".t8r-btn:hover{background:var(--t8r-surface-2);color:var(--t8r-title);}",
      ".t8r-btn[aria-pressed='true'],.t8r-btn.is-active{background:var(--t8r-selected);color:var(--t8r-title);font-weight:600;}",
      ".t8r-btn:focus-visible,.t8r-row-btn:focus-visible,.t8r-input:focus-visible{",
      "  outline:2px solid var(--t8r-focus);outline-offset:2px;",
      "}",
      ".t8r-btn-primary{background:var(--t8r-cta-bg);color:var(--t8r-cta-ink);font-weight:600;}",
      ".t8r-btn-primary:hover{background:var(--t8r-cta-hover);color:var(--t8r-cta-ink);}",
      ".t8r-seg{display:inline-flex;flex-wrap:wrap;align-items:center;gap:2px;background:var(--t8r-surface);padding:3px;border-radius:7px;}",
      ".t8r-clocks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start;}",
      ".t8r-clock-panel{background:var(--t8r-surface);border-radius:8px;padding:10px 14px;display:flex;flex-direction:column;gap:6px;}",
      ".t8r-clock-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;}",
      ".t8r-clock-title{font-size:13px;font-weight:600;color:var(--t8r-title);margin:0;}",
      ".t8r-clock-meta{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 14px;font-size:12px;color:var(--t8r-muted);}",
      ".t8r-clock-meta strong{color:var(--t8r-title);font-weight:600;font-variant-numeric:tabular-nums;}",
      ".t8r-clock-bar{height:4px;width:100%;background:var(--t8r-selected);border-radius:2px;overflow:hidden;}",
      ".t8r-clock-fill{height:100%;background:var(--t8r-blue);border-radius:2px;transition:width 120ms linear;}",
      ".t8r-clock-fill.is-warn{background:var(--t8r-amber-dot);}",
      ".t8r-clock-fill.is-alert{background:var(--t8r-crimson);}",
      ".t8r-pill{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:600;padding:2px 7px;border-radius:4px;white-space:nowrap;}",
      ".t8r-pill.is-confirmed{background:var(--t8r-blue-bg);color:var(--t8r-blue-ink);}",
      ".t8r-pill.is-small{background:var(--t8r-amber-bg);color:var(--t8r-amber);}",
      ".t8r-pill.is-unranked{background:var(--t8r-selected);color:var(--t8r-muted);}",
      ".t8r-pill.is-alert{background:var(--t8r-crimson-bg);color:var(--t8r-crimson);}",
      ".t8r-section{border-top:1px solid var(--t8r-line);padding-top:14px;display:flex;flex-direction:column;gap:10px;}",
      ".t8r-section-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;}",
      ".t8r-h2{font-size:14px;font-weight:600;color:var(--t8r-title);margin:0;}",
      ".t8r-sub{font-size:12px;color:var(--t8r-muted);margin:0;}",
      ".t8r-controls{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;}",
      ".t8r-canvas-wrap{position:relative;width:100%;max-width:100%;background:var(--t8r-canvas);border-radius:6px;}",
      ".t8r-canvas-wrap.is-pareto{height:380px;}",
      ".t8r-canvas-wrap.is-history{height:230px;}",
      ".t8r-canvas{display:block;width:100%;height:100%;touch-action:pan-y;}",
      ".t8r-tooltip{",
      "  position:absolute;z-index:12;pointer-events:none;max-width:260px;",
      "  background:var(--t8r-canvas);color:var(--t8r-body);",
      "  border:1px solid var(--t8r-line-strong);border-radius:6px;",
      "  padding:8px 10px;font-size:12px;line-height:1.4;",
      "  display:none;",
      "}",
      ".t8r-tooltip.is-visible{display:block;}",
      ".t8r-tt-title{font-weight:600;color:var(--t8r-title);margin-bottom:2px;}",
      ".t8r-tt-row{display:flex;justify-content:space-between;gap:12px;color:var(--t8r-muted);}",
      ".t8r-tt-row strong{color:var(--t8r-title);font-weight:600;}",
      ".t8r-legend{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;font-size:12px;color:var(--t8r-muted);}",
      ".t8r-leg-item{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;}",
      ".t8r-dot{display:inline-block;width:9px;height:9px;border-radius:50%;flex:none;}",
      ".t8r-dot.is-solid{background:var(--t8r-blue);}",
      ".t8r-dot.is-hollow{background:var(--t8r-canvas);border:2px dashed var(--t8r-amber-dot);}",
      ".t8r-dot.is-frontier{background:var(--t8r-canvas);border:2px solid var(--t8r-blue);}",
      ".t8r-dot.is-sky{background:var(--t8r-sky);}",
      ".t8r-dot.is-indigo{background:var(--t8r-indigo);}",
      ".t8r-dot.is-semver{background:var(--t8r-canvas);border:2.5px solid var(--t8r-indigo);}",
      ".t8r-filter-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;}",
      ".t8r-search-wrap{display:inline-flex;align-items:center;gap:8px;max-width:100%;}",
      ".t8r-search-label{font-size:12px;font-weight:500;color:var(--t8r-muted);white-space:nowrap;}",
      ".t8r-input{",
      "  appearance:none;background:var(--t8r-surface);color:var(--t8r-title);",
      "  border:1px solid var(--t8r-line);border-radius:6px;",
      "  padding:6px 10px;font:inherit;font-size:12px;width:210px;max-width:100%;",
      "}",
      ".t8r-input::placeholder{color:var(--t8r-muted);}",
      ".t8r-table-scroll{width:100%;max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch;}",
      ".t8r-table{width:100%;border-collapse:collapse;font-size:12px;min-width:680px;}",
      ".t8r-table th{",
      "  text-align:left;font-weight:600;color:var(--t8r-muted);padding:8px 10px;",
      "  border-bottom:1px solid var(--t8r-line);white-space:nowrap;background:var(--t8r-canvas);",
      "}",
      ".t8r-table td{padding:8px 10px;border-bottom:1px solid var(--t8r-line);vertical-align:middle;white-space:nowrap;}",
      ".t8r-table tr.is-selected td{background:var(--t8r-selected);}",
      ".t8r-table tr:hover td{background:var(--t8r-surface-2);}",
      ".t8r-table tr.is-selected:hover td{background:var(--t8r-selected);}",
      ".t8r-row-btn{",
      "  appearance:none;border:0;box-shadow:none;background:transparent;padding:0;margin:0;",
      "  text-align:left;cursor:pointer;font:inherit;color:var(--t8r-title);display:flex;flex-direction:column;gap:1px;",
      "}",
      ".t8r-model-name{font-weight:600;color:var(--t8r-title);}",
      ".t8r-provider{font-size:11px;color:var(--t8r-muted);}",
      ".t8r-cell-main{font-weight:600;color:var(--t8r-title);}",
      ".t8r-cell-sub{font-size:11px;color:var(--t8r-muted);}",
      ".t8r-origin-tag{font-size:10px;color:var(--t8r-muted);margin-left:3px;}",
      ".t8r-origin-tag.is-measured{color:var(--t8r-blue-ink);font-weight:600;}",
      ".t8r-empty{padding:18px 12px;color:var(--t8r-muted);font-size:12px;text-align:center;}",
      ".t8r-spark{display:block;width:96px;height:26px;}",
      ".t8r-semver-list{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--t8r-muted);width:100%;}",
      ".t8r-semver-item{display:flex;align-items:flex-start;gap:6px;max-width:100%;min-width:0;line-height:1.4;}",
      ".t8r-semver-item .t8r-dot{margin-top:4px;flex:none;}",
      ".t8r-semver-ver{font-weight:600;color:var(--t8r-indigo);flex:none;white-space:nowrap;}",
      ".t8r-semver-note{min-width:0;overflow-wrap:anywhere;}",
      "@media (max-width:760px){",
      "  .t8r-clocks{grid-template-columns:1fr;}",
      "  .t8r-canvas-wrap.is-pareto{height:310px;}",
      "  .t8r-canvas-wrap.is-history{height:210px;}",
      "}",
      "@media (max-width:640px){",
      "  .t8r-btn{min-height:44px;min-width:44px;padding:8px 11px;font-size:12px;}",
      "  .t8r-row-btn{min-height:44px;justify-content:center;}",
      "  .t8r-input{min-height:44px;font-size:16px;width:100%;}",
      "  .t8r-search-wrap{width:100%;flex-direction:column;align-items:stretch;gap:4px;}",
      "  .t8r-strip{padding:10px 12px;}",
      "  .t8r-clock-panel{padding:10px 12px;}",
      "  .t8r-canvas-wrap.is-pareto{height:280px;}",
      "  .t8r-semver-list{flex-direction:column;gap:5px;}",
      "}",
      "@media (prefers-reduced-motion:reduce){",
      "  .t8r-btn,.t8r-clock-fill{transition:none;}",
      "}",
      "@media (forced-colors:active){",
      "  .t8r-btn[aria-pressed='true'],.t8r-btn.is-active{outline:2px solid Highlight;}",
      "  .t8r-tooltip{border-color:CanvasText;}",
      "}"
    ].join("\n");
  }

  function injectStylesOnce() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = getStylesheet();
    document.head.appendChild(style);
  }

  function resolveTheme(container, explicitTheme) {
    if (explicitTheme === "dark" || explicitTheme === "light") return explicitTheme;
    var htmlTheme = document.documentElement.getAttribute("data-theme");
    if (htmlTheme === "dark" || htmlTheme === "light") return htmlTheme;
    var bodyTheme = document.body && document.body.getAttribute("data-theme");
    if (bodyTheme === "dark" || bodyTheme === "light") return bodyTheme;
    if (container && container.getAttribute) {
      var cTheme = container.getAttribute("data-theme");
      if (cTheme === "dark" || cTheme === "light") return cTheme;
    }
    return "light";
  }

  function readTokens(theme) {
    if (theme === "dark") {
      return {
        canvas: "#111315",
        surface: "#181B1F",
        title: "#F3F4F6",
        body: "#C9CDD2",
        muted: "#9CA3AF",
        grid: "#22272F",
        axis: "#737B87",
        blue: "#60A5FA",
        blueFill: "rgba(96, 165, 250, 0.22)",
        sky: "#38BDF8",
        indigo: "#818CF8",
        amber: "#F59E0B",
        crimson: "#F87171",
        line: "#2A2F37"
      };
    }
    return {
      canvas: "#FFFFFF",
      surface: "#F9F9F9",
      title: "#202123",
      body: "#4E5052",
      muted: "#646669",
      grid: "#ECEEF1",
      axis: "#8B9097",
      blue: "#2563EB",
      blueFill: "rgba(37, 99, 235, 0.14)",
      sky: "#0284C7",
      indigo: "#4F46E5",
      amber: "#B45309",
      crimson: "#A33131",
      line: "#E5E7EB"
    };
  }

  function normalizePayload(raw) {
    var base = raw && typeof raw === "object" ? raw : buildFallbackData();
    var honesty = base.honesty || {};
    var pareto = base.pareto || {};
    var clocks = base.clocks || {};
    var views = pareto.views || {};
    var matrix = Array.isArray(pareto.models_matrix) ? pareto.models_matrix : [];
    var history = Array.isArray(honesty.rule_semver_history)
      ? honesty.rule_semver_history
      : (Array.isArray(base.history) ? base.history : []);

    return {
      raw: base,
      data_origin: base.data_origin || (raw ? "bundle" : "fallback_static"),
      honesty: honesty,
      thresholds: honesty.thresholds || { MAX_RD: 65, MIN_MATCHES_CONFIRMED: 25, MAX_SINGLE_GAME_WEIGHT: 0.25, MIN_KENDALL_TAU: 0.92 },
      summary: honesty.summary || {},
      weight_cap: honesty.weight_cap || {},
      bootstrap: honesty.bootstrap || {},
      excluded_traces: Array.isArray(honesty.excluded_traces) ? honesty.excluded_traces : [],
      history: history,
      views: views,
      matrix: matrix,
      clocks: clocks
    };
  }

  function isBucketVisible(pointOrRow, showSmall, showUnranked) {
    var b = pointOrRow.sample_bucket || pointOrRow.honesty_status || "small_sample";
    if (b === "confirmed" || b === "sufficient") return true;
    if (b === "unranked") return showUnranked;
    return showSmall;
  }

  function getPointX(pt, viewKey) {
    if (viewKey === "cost") return pt.cost_usd;
    if (viewKey === "time") return pt.latency_ms;
    return pt.cost_x_time2;
  }

  function computeLocalFrontier(points, viewKey) {
    var valid = points.filter(function (p) {
      return isPosNum(getPointX(p, viewKey)) && isFiniteNum(p.elo);
    });
    valid.sort(function (a, b) {
      return getPointX(a, viewKey) - getPointX(b, viewKey) || b.elo - a.elo;
    });
    var bestY = -Infinity;
    var frontier = [];
    valid.forEach(function (p) {
      if (p.elo > bestY) {
        bestY = p.elo;
        frontier.push(p);
      }
    });
    return frontier;
  }

  function makeNiceTicks(minVal, maxVal, isLog, count) {
    if (!isFiniteNum(minVal) || !isFiniteNum(maxVal) || minVal >= maxVal) {
      return [minVal || 0];
    }
    if (isLog) {
      var loExp = Math.floor(Math.log10(Math.max(minVal, 1e-9)));
      var hiExp = Math.ceil(Math.log10(Math.max(maxVal, 1e-8)));
      var ticks = [];
      for (var e = loExp; e <= hiExp; e++) {
        var pow = Math.pow(10, e);
        if (pow >= minVal * 0.999 && pow <= maxVal * 1.001) ticks.push(pow);
      }
      if (ticks.length < 3) {
        for (var e2 = loExp; e2 <= hiExp; e2++) {
          var base = Math.pow(10, e2);
          [1, 2, 5].forEach(function (m) {
            var v = base * m;
            if (v >= minVal * 0.999 && v <= maxVal * 1.001 && ticks.indexOf(v) === -1) ticks.push(v);
          });
        }
        ticks.sort(function (a, b) { return a - b; });
      }
      if (ticks.length === 0) ticks = [minVal, maxVal];
      return ticks.slice(0, 7);
    }
    var span = maxVal - minVal;
    var stepRaw = span / Math.max(2, count);
    var mag = Math.pow(10, Math.floor(Math.log10(stepRaw)));
    var norm = stepRaw / mag;
    var niceNorm = norm <= 1 ? 1 : (norm <= 2 ? 2 : (norm <= 5 ? 5 : 10));
    var step = niceNorm * mag;
    var start = Math.ceil(minVal / step) * step;
    var out = [];
    for (var v = start; v <= maxVal + step * 0.001 && out.length < 10; v += step) {
      out.push(v);
    }
    return out;
  }

  function buildSparklineSvg(row, tokens) {
    var sp = (row && row.sparkline && Array.isArray(row.sparkline.elo)) ? row.sparkline.elo : [];
    var vals = sp.filter(isFiniteNum);
    if (vals.length < 2) {
      return "<span class=\"t8r-cell-sub\">—</span>";
    }
    var w = 96;
    var h = 26;
    var padX = 5;
    var padY = 5;
    var min = Math.min.apply(null, vals);
    var max = Math.max.apply(null, vals);
    var span = max - min || 1;
    var coords = vals.map(function (v, idx) {
      var x = padX + (idx / (vals.length - 1)) * (w - padX * 2);
      var y = h - padY - ((v - min) / span) * (h - padY * 2);
      return [x, y];
    });
    var d = coords.map(function (c, i) { return (i === 0 ? "M" : "L") + c[0].toFixed(1) + "," + c[1].toFixed(1); }).join(" ");
    var dotColor = row.honesty_status === "confirmed" ? tokens.blue : (row.sample_bucket === "unranked" ? tokens.muted : tokens.amber);
    var circles = coords.map(function (c, idx) {
      if (row.honesty_status === "confirmed") {
        return "<circle cx=\"" + c[0].toFixed(1) + "\" cy=\"" + c[1].toFixed(1) + "\" r=\"" + (idx === 1 ? 2.8 : 2.1) + "\" fill=\"" + dotColor + "\" />";
      }
      return "<circle cx=\"" + c[0].toFixed(1) + "\" cy=\"" + c[1].toFixed(1) + "\" r=\"" + (idx === 1 ? 2.8 : 2.1) + "\" fill=\"" + tokens.canvas + "\" stroke=\"" + dotColor + "\" stroke-width=\"1.4\" />";
    }).join("");
    return "<svg class=\"t8r-spark\" viewBox=\"0 0 " + w + " " + h + "\" role=\"img\" aria-label=\"" + esc(sanitizeModelName(row.model_id)) + " 3档位 Elo 走势\">" +
      "<path d=\"" + d + "\" fill=\"none\" stroke=\"" + dotColor + "\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" />" +
      circles + "</svg>";
  }

  function createWidget(containerEl, opts) {
    if (!containerEl || typeof containerEl.appendChild !== "function") {
      throw new Error("MotionArenaTop8.radar.mount requires a valid DOM container element.");
    }
    if (activeInstance && activeInstance !== null) {
      activeInstance.unmount();
    }
    injectStylesOnce();

    var idPrefix = "t8r-" + (++INSTANCE_SEQ);
    var initialData = opts.data || (root.MotionArenaTop8Data && root.MotionArenaTop8Data.radar) || null;
    var state = {
      data: normalizePayload(initialData),
      theme: resolveTheme(containerEl, opts.theme),
      view: opts.view && VIEW_META[opts.view] ? opts.view : "cost",
      scale: opts.scale === "log" ? "log" : "linear",
      tierFilter: "all",
      showSmallSample: true,
      showUnranked: true,
      searchQuery: "",
      selectedModelId: null,
      hoverPareto: null,
      hoverHistory: null,
      liveStatus: null,
      clockDemo: {
        running: false,
        bankMs: 45000,
        remainingMs: 45000,
        physicsTicks: 0,
        policyTicks: 0,
        lastTickAt: 0,
        timerId: null
      }
    };

    var renderedParetoPoints = [];
    var renderedHistoryPoints = [];
    var fetchController = null;
    var ro = null;
    var themeObserver = null;
    var destroyed = false;

    containerEl.innerHTML = "";
    var rootEl = document.createElement("div");
    rootEl.className = "t8r-root";
    rootEl.setAttribute("data-theme", state.theme);
    containerEl.appendChild(rootEl);

    var stack = document.createElement("div");
    stack.className = "t8r-stack";
    rootEl.appendChild(stack);

    // Build static section shells once so focus, input cursor, and canvas nodes remain stable.
    var honestyStrip = document.createElement("section");
    honestyStrip.className = "t8r-strip";
    honestyStrip.setAttribute("aria-label", "激进诚实门禁预警");

    var clocksSection = document.createElement("section");
    clocksSection.className = "t8r-clocks";
    clocksSection.setAttribute("aria-label", "双时钟与 A/B 漂移监控");

    var paretoSection = document.createElement("section");
    paretoSection.className = "t8r-section";
    paretoSection.setAttribute("aria-label", "3 档位帕累托前沿");

    var matrixSection = document.createElement("section");
    matrixSection.className = "t8r-section";
    matrixSection.setAttribute("aria-label", "3 档位模型矩阵");

    var historySection = document.createElement("section");
    historySection.className = "t8r-section";
    historySection.setAttribute("aria-label", "rule_semver 变更点历史趋势");

    stack.appendChild(honestyStrip);
    stack.appendChild(clocksSection);
    stack.appendChild(paretoSection);
    stack.appendChild(matrixSection);
    stack.appendChild(historySection);

    // Pareto persistent DOM
    paretoSection.innerHTML = [
      "<div class=\"t8r-section-head\">",
      "  <div>",
      "    <h2 class=\"t8r-h2\">帕累托前沿（3 档位）</h2>",
      "    <p class=\"t8r-sub\" id=\"" + idPrefix + "-pareto-sub\"></p>",
      "  </div>",
      "  <div class=\"t8r-controls\">",
      "    <div class=\"t8r-seg\" role=\"group\" aria-label=\"帕累托视图\" data-role=\"view-group\">",
      "      <button type=\"button\" class=\"t8r-btn\" data-view=\"cost\">Elo vs Cost</button>",
      "      <button type=\"button\" class=\"t8r-btn\" data-view=\"time\">Elo vs Latency</button>",
      "      <button type=\"button\" class=\"t8r-btn\" data-view=\"cost_x_time2\">Elo vs Cost×Time²</button>",
      "    </div>",
      "    <div class=\"t8r-seg\" role=\"group\" aria-label=\"横轴刻度\" data-role=\"scale-group\">",
      "      <button type=\"button\" class=\"t8r-btn\" data-scale=\"linear\">线性</button>",
      "      <button type=\"button\" class=\"t8r-btn\" data-scale=\"log\">对数</button>",
      "    </div>",
      "    <div class=\"t8r-seg\" role=\"group\" aria-label=\"档位筛选\" data-role=\"tier-group\">",
      "      <button type=\"button\" class=\"t8r-btn\" data-tier=\"all\">全部 3 档</button>",
      "      <button type=\"button\" class=\"t8r-btn\" data-tier=\"fast_low\">Fast/Low</button>",
      "      <button type=\"button\" class=\"t8r-btn\" data-tier=\"balanced_high\">Balanced/High</button>",
      "      <button type=\"button\" class=\"t8r-btn\" data-tier=\"max_persistent\">Max/Persistent</button>",
      "    </div>",
      "  </div>",
      "</div>",
      "<div class=\"t8r-canvas-wrap is-pareto\" data-role=\"pareto-wrap\">",
      "  <canvas class=\"t8r-canvas\" data-role=\"pareto-canvas\" aria-label=\"帕累托前沿散点图\"></canvas>",
      "  <div class=\"t8r-tooltip\" data-role=\"pareto-tt\" role=\"tooltip\" aria-hidden=\"true\"></div>",
      "</div>",
      "<div class=\"t8r-legend\" data-role=\"pareto-legend\"></div>"
    ].join("\n");

    var paretoWrap = paretoSection.querySelector("[data-role='pareto-wrap']");
    var paretoCanvas = paretoSection.querySelector("[data-role='pareto-canvas']");
    var paretoTooltip = paretoSection.querySelector("[data-role='pareto-tt']");
    var paretoLegend = paretoSection.querySelector("[data-role='pareto-legend']");
    var paretoSub = paretoSection.querySelector("#" + idPrefix + "-pareto-sub");

    // Matrix persistent DOM (keep search <input> alive so typing never drops focus!)
    matrixSection.innerHTML = [
      "<div class=\"t8r-filter-bar\">",
      "  <div>",
      "    <h2 class=\"t8r-h2\">3 档位模型矩阵</h2>",
      "    <p class=\"t8r-sub\" data-role=\"matrix-count\"></p>",
      "  </div>",
      "  <div class=\"t8r-search-wrap\">",
      "    <label class=\"t8r-search-label\" for=\"" + idPrefix + "-search\">筛选模型</label>",
      "    <input class=\"t8r-input\" id=\"" + idPrefix + "-search\" type=\"search\" placeholder=\"输入官方模型名或厂商\" autocomplete=\"off\" />",
      "  </div>",
      "</div>",
      "<div class=\"t8r-table-scroll\" data-role=\"matrix-body\"></div>"
    ].join("\n");

    var searchInput = matrixSection.querySelector("#" + idPrefix + "-search");
    var matrixCount = matrixSection.querySelector("[data-role='matrix-count']");
    var matrixBody = matrixSection.querySelector("[data-role='matrix-body']");

    // History persistent DOM
    historySection.innerHTML = [
      "<div class=\"t8r-section-head\">",
      "  <div>",
      "    <h2 class=\"t8r-h2\">rule_semver 空心变更点趋势图</h2>",
      "    <p class=\"t8r-sub\">实心圆表示常规实测节点；空心圆标示规则版本切换（口径变更处禁止直接跨版本误读）</p>",
      "  </div>",
      "  <div class=\"t8r-legend\">",
      "    <span class=\"t8r-leg-item\"><span class=\"t8r-dot is-indigo\"></span>Elo 中位线</span>",
      "    <span class=\"t8r-leg-item\"><span class=\"t8r-dot is-semver\"></span>规则变更空心点</span>",
      "    <span class=\"t8r-leg-item\"><span class=\"t8r-dot is-sky\"></span>Top-1 Elo 虚线</span>",
      "  </div>",
      "</div>",
      "<div class=\"t8r-canvas-wrap is-history\" data-role=\"history-wrap\">",
      "  <canvas class=\"t8r-canvas\" data-role=\"history-canvas\" aria-label=\"rule_semver 变更点历史趋势图\"></canvas>",
      "  <div class=\"t8r-tooltip\" data-role=\"history-tt\" role=\"tooltip\" aria-hidden=\"true\"></div>",
      "</div>",
      "<div class=\"t8r-semver-list\" data-role=\"semver-list\"></div>"
    ].join("\n");

    var historyWrap = historySection.querySelector("[data-role='history-wrap']");
    var historyCanvas = historySection.querySelector("[data-role='history-canvas']");
    var historyTooltip = historySection.querySelector("[data-role='history-tt']");
    var semverList = historySection.querySelector("[data-role='semver-list']");

    function renderHonestyStrip() {
      var s = state.data.summary;
      var t = state.data.thresholds;
      var wc = state.data.weight_cap || {};
      var bs = state.data.bootstrap || {};
      var confirmed = s.confirmed_count != null ? s.confirmed_count : 0;
      var total = s.total_models != null ? s.total_models : state.data.matrix.length;
      var small = s.small_sample_count != null ? s.small_sample_count : 0;
      var unranked = s.unranked_count != null ? s.unranked_count : 0;
      var maxRd = t.MAX_RD != null ? t.MAX_RD : 65;
      var minN = t.MIN_MATCHES_CONFIRMED != null ? t.MIN_MATCHES_CONFIRMED : 25;
      var maxW = wc.max_weight_cap != null ? wc.max_weight_cap : (t.MAX_SINGLE_GAME_WEIGHT != null ? t.MAX_SINGLE_GAME_WEIGHT : 0.25);
      var cappedIds = Array.isArray(wc.capped_game_ids) ? wc.capped_game_ids : [];
      var meanTau = isFiniteNum(s.bootstrap_mean_tau) ? s.bootstrap_mean_tau : (isFiniteNum(bs.mean_tau) ? bs.mean_tau : null);
      var tauConverged = Boolean(s.bootstrap_converged || bs.converged);
      var exclCount = state.data.excluded_traces.length;
      var fallbackTag = state.data.data_origin === "fallback_static"
        ? "<span class=\"t8r-fallback-tag\">离线兜底数据</span>"
        : "";
      var liveTag = state.liveStatus
        ? "<span class=\"t8r-pill is-unranked\">" + esc(state.liveStatus) + "</span>"
        : "";
      var capText = cappedIds.length > 0
        ? "≤" + Math.round(maxW * 100) + "%（已封顶 " + cappedIds.join(", ") + "）"
        : "≤" + Math.round(maxW * 100) + "%";
      var warnText = s.headline_warning_zh
        ? esc(s.headline_warning_zh)
        : "门禁：RD≤" + maxRd + " 且 N≥" + minN + " 方可定级。";

      honestyStrip.innerHTML = [
        "<div class=\"t8r-strip-top\">",
        "  <div class=\"t8r-kpi-row\">",
        "    <span class=\"t8r-kpi\"><span class=\"t8r-kpi-label\">RD≤" + maxRd + " ∧ N≥" + minN + "</span><span class=\"t8r-kpi-val " + (confirmed > 0 ? "is-accent" : "is-warn") + "\">" + confirmed + "/" + total + " 已定级</span></span>",
        "    <span class=\"t8r-kpi\"><span class=\"t8r-kpi-label\">小样本</span><span class=\"t8r-kpi-val\">" + small + "</span></span>",
        "    <span class=\"t8r-kpi\"><span class=\"t8r-kpi-label\">未定级&lt;10</span><span class=\"t8r-kpi-val\">" + unranked + "</span></span>",
        "    <span class=\"t8r-kpi\"><span class=\"t8r-kpi-label\">Bootstrap τ</span><span class=\"t8r-kpi-val " + (tauConverged ? "is-accent" : "is-warn") + "\">" + (meanTau != null ? meanTau.toFixed(3) : "—") + (tauConverged ? " 收敛" : " 未收敛") + "</span></span>",
        "    <span class=\"t8r-kpi\"><span class=\"t8r-kpi-label\">单游戏上限</span><span class=\"t8r-kpi-val " + (cappedIds.length > 0 ? "is-warn" : "") + "\">" + esc(capText) + "</span></span>",
        "    <span class=\"t8r-kpi\"><span class=\"t8r-kpi-label\">已剔除 trace</span><span class=\"t8r-kpi-val\">" + exclCount + "</span></span>",
        fallbackTag,
        liveTag,
        "  </div>",
        "  <div class=\"t8r-btn-group\" role=\"group\" aria-label=\"样本可见性\">",
        "    <button type=\"button\" class=\"t8r-btn\" data-toggle=\"small\" aria-pressed=\"" + String(state.showSmallSample) + "\">显示小样本灰标</button>",
        "    <button type=\"button\" class=\"t8r-btn\" data-toggle=\"unranked\" aria-pressed=\"" + String(state.showUnranked) + "\">显示未定级 &lt;10</button>",
        "  </div>",
        "</div>",
        "<div class=\"t8r-warn-line" + (confirmed === total && tauConverged ? " is-ok" : "") + "\">" +
        "<svg width=\"13\" height=\"13\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" style=\"flex:none;\"><path d=\"M8 1.8L14.5 13.5H1.5L8 1.8Z\" stroke=\"currentColor\" stroke-width=\"1.4\" stroke-linejoin=\"round\"/><path d=\"M8 6.2V9.4M8 11.4V11.8\" stroke=\"currentColor\" stroke-width=\"1.4\" stroke-linecap=\"round\"/></svg>" +
        "<span style=\"flex:1 1 200px;min-width:0;\">" + warnText + "</span></div>"
      ].join("\n");
    }

    function renderClocks() {
      var cl = state.data.clocks || {};
      var tac = cl.tactical || {};
      var rt = cl.realtime || {};
      var ab = cl.ab_drift || {};
      var thresholds = ab.thresholds || {};
      var bankMs = tac.bank_ms || 45000;
      var graceMs = tac.grace_ms != null ? tac.grace_ms : 50;
      var physHz = rt.physics_hz || 60;
      var polHz = rt.policy_hz || 1;
      var abThr = thresholds.abandon_rate != null ? thresholds.abandon_rate : 0.15;
      var toThr = thresholds.timeout_rate != null ? thresholds.timeout_rate : 0.05;
      var zeroLeak = cl.zero_leak !== false;
      var demo = state.clockDemo;
      var pctLeft = Math.max(0, Math.min(100, (demo.remainingMs / bankMs) * 100));
      var varA = (ab.variants && ab.variants.A) || {};
      var varB = (ab.variants && ab.variants.B) || {};
      var abBreached = ab.ok === false || (ab.action && ab.action !== "ok");
      var abPillText = abBreached
        ? "触发分流 " + esc(ab.action)
        : (ab.status === "awaiting_live_ab_traffic" ? "A/B 待流量" : "A/B 正常");
      var abPillClass = abBreached ? "is-alert" : (ab.status === "awaiting_live_ab_traffic" ? "is-unranked" : "is-confirmed");

      clocksSection.innerHTML = [
        "<div class=\"t8r-clock-panel\">",
        "  <div class=\"t8r-clock-head\">",
        "    <h3 class=\"t8r-clock-title\">回合战术棋钟（Tactical）</h3>",
        "    <div class=\"t8r-btn-group\">",
        "      <button type=\"button\" class=\"t8r-btn" + (demo.running ? " is-active" : "") + "\" data-clock-action=\"toggle\" aria-pressed=\"" + String(demo.running) + "\">" + (demo.running ? "暂停棋钟" : "试跑 45s 棋钟") + "</button>",
        "      <button type=\"button\" class=\"t8r-btn\" data-clock-action=\"reset\">重置</button>",
        "    </div>",
        "  </div>",
        "  <div class=\"t8r-clock-meta\">",
        "    <span>剩余 <strong>" + (demo.remainingMs / 1000).toFixed(2) + "s</strong> / " + Math.round(bankMs / 1000) + "s 总包</span>",
        "    <span>硬熔断 <strong>deadline+" + graceMs + "ms</strong></span>",
        "    <span class=\"t8r-pill " + (zeroLeak ? "is-confirmed" : "is-alert") + "\">" + (zeroLeak ? "零泄漏 · 正常" : "待查泄漏") + "</span>",
        "  </div>",
        "  <div class=\"t8r-clock-bar\" role=\"progressbar\" aria-label=\"棋钟剩余电量\" aria-valuemin=\"0\" aria-valuemax=\"" + Math.round(bankMs / 1000) + "\" aria-valuenow=\"" + (demo.remainingMs / 1000).toFixed(1) + "\">",
        "    <div class=\"t8r-clock-fill" + (pctLeft < 20 ? " is-alert" : (pctLeft < 40 ? " is-warn" : "")) + "\" style=\"width:" + pctLeft.toFixed(1) + "%\"></div>",
        "  </div>",
        "</div>",
        "<div class=\"t8r-clock-panel\">",
        "  <div class=\"t8r-clock-head\">",
        "    <h3 class=\"t8r-clock-title\">实时微策略时钟 &amp; A/B 漂移守护</h3>",
        "    <span class=\"t8r-pill " + abPillClass + "\">" + abPillText + "</span>",
        "  </div>",
        "  <div class=\"t8r-clock-meta\">",
        "    <span>物理 <strong>" + physHz + "Hz</strong> / 策略 <strong>" + polHz + "Hz</strong></span>",
        "    <span>演示 Tick <strong>" + demo.physicsTicks + " : " + demo.policyTicks + "</strong></span>",
        "    <span>A 弃/超 <strong>" + fmtPct(varA.abandon_rate) + " / " + fmtPct(varA.timeout_rate) + "</strong></span>",
        "    <span>B 弃/超 <strong>" + fmtPct(varB.abandon_rate) + " / " + fmtPct(varB.timeout_rate) + "</strong></span>",
        "  </div>",
        "  <div class=\"t8r-clock-meta\">",
        "    <span>自动分流阈值：弃局 <strong>&gt;" + Math.round(abThr * 100) + "%</strong> / 超时 <strong>&gt;" + Math.round(toThr * 100) + "%</strong></span>",
        "  </div>",
        "</div>"
      ].join("\n");
    }

    function syncControlButtons() {
      var viewBtns = paretoSection.querySelectorAll("[data-view]");
      for (var i = 0; i < viewBtns.length; i++) {
        var b = viewBtns[i];
        var on = b.getAttribute("data-view") === state.view;
        b.setAttribute("aria-pressed", String(on));
        b.classList.toggle("is-active", on);
      }
      var scaleBtns = paretoSection.querySelectorAll("[data-scale]");
      for (var j = 0; j < scaleBtns.length; j++) {
        var sb = scaleBtns[j];
        var son = sb.getAttribute("data-scale") === state.scale;
        sb.setAttribute("aria-pressed", String(son));
        sb.classList.toggle("is-active", son);
      }
      var tierBtns = paretoSection.querySelectorAll("[data-tier]");
      for (var k = 0; k < tierBtns.length; k++) {
        var tb = tierBtns[k];
        var ton = tb.getAttribute("data-tier") === state.tierFilter;
        tb.setAttribute("aria-pressed", String(ton));
        tb.classList.toggle("is-active", ton);
      }
    }

    function getFilteredParetoPoints() {
      var viewObj = state.data.views[state.view] || { points: [], excluded_missing_telemetry_ids: [] };
      var rawPts = Array.isArray(viewObj.points) ? viewObj.points : [];
      var excludedMissing = 0;
      var filtered = rawPts.filter(function (pt) {
        if (state.tierFilter !== "all" && pt.tier !== state.tierFilter) return false;
        if (!isBucketVisible(pt, state.showSmallSample, state.showUnranked)) return false;
        var x = getPointX(pt, state.view);
        if (!isPosNum(x) || !isFiniteNum(pt.elo)) {
          excludedMissing++;
          return false;
        }
        return true;
      });
      var frontier = computeLocalFrontier(filtered, state.view);
      var frontierSet = {};
      frontier.forEach(function (f) { frontierSet[f.point_id] = true; });
      return {
        viewObj: viewObj,
        points: filtered,
        frontier: frontier,
        frontierSet: frontierSet,
        excludedMissing: excludedMissing + (Array.isArray(viewObj.excluded_missing_telemetry_ids) ? 0 : 0),
        sourceExcluded: Array.isArray(viewObj.excluded_missing_telemetry_ids) ? viewObj.excluded_missing_telemetry_ids.length : 0
      };
    }

    function drawPareto() {
      if (destroyed) return;
      var rect = paretoWrap.getBoundingClientRect();
      var w = Math.max(240, Math.floor(rect.width || paretoWrap.clientWidth || 720));
      var h = Math.max(220, Math.floor(rect.height || paretoWrap.clientHeight || 360));
      var dpr = Math.min(window.devicePixelRatio || 1, 2);

      paretoCanvas.width = Math.round(w * dpr);
      paretoCanvas.height = Math.round(h * dpr);
      var ctx = paretoCanvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var tokens = readTokens(state.theme);
      ctx.fillStyle = tokens.canvas;
      ctx.fillRect(0, 0, w, h);

      var pack = getFilteredParetoPoints();
      var pts = pack.points;
      var frontier = pack.frontier;
      var frontierSet = pack.frontierSet;
      var measuredCount = pts.filter(function (p) { return p.telemetry_origin === "measured"; }).length;
      var projCount = pts.length - measuredCount;

      var exclLabel = pack.sourceExcluded > 0 || pack.excludedMissing > 0
        ? " · 已排除缺失遥测 " + Math.max(pack.sourceExcluded, pack.excludedMissing) + " 点"
        : "";
      paretoSub.textContent = VIEW_META[state.view].xLabel + " · " + (state.scale === "log" ? "对数 Log10 轴" : "线性轴") +
        " · 可见 " + pts.length + " 点 / 前沿 " + frontier.length + " 点" + exclLabel;

      paretoLegend.innerHTML = [
        "<span class=\"t8r-leg-item\"><span class=\"t8r-dot is-solid\"></span>已定级 (RD≤65 ∧ N≥25)</span>",
        "<span class=\"t8r-leg-item\"><span class=\"t8r-dot is-hollow\"></span>小样本 / 未定级（虚线空心）</span>",
        "<span class=\"t8r-leg-item\"><span class=\"t8r-dot is-frontier\"></span>帕累托前沿阶梯线</span>",
        "<span class=\"t8r-leg-item\"><span class=\"t8r-dot is-sky\"></span>实测基线 (" + measuredCount + ")</span>",
        "<span class=\"t8r-leg-item\"><span class=\"t8r-dot is-indigo\"></span>3 档位估算投影 (" + projCount + ")</span>"
      ].join("");

      renderedParetoPoints = [];
      if (pts.length === 0) {
        ctx.fillStyle = tokens.muted;
        ctx.font = "13px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("当前筛选条件下无有效遥测点（尝试开启小样本或未定级灰标）", w / 2, h / 2);
        return;
      }

      var pad = { top: 20, right: w < 440 ? 18 : 28, bottom: 42, left: w < 440 ? 48 : 56 };
      var plotW = Math.max(80, w - pad.left - pad.right);
      var plotH = Math.max(80, h - pad.top - pad.bottom);

      var xs = pts.map(function (p) { return getPointX(p, state.view); });
      var ys = pts.map(function (p) { return p.elo; });
      var xMinRaw = Math.min.apply(null, xs);
      var xMaxRaw = Math.max.apply(null, xs);
      var yMinRaw = Math.min.apply(null, ys);
      var yMaxRaw = Math.max.apply(null, ys);

      var isLog = state.scale === "log";
      var txMin = isLog ? Math.log10(xMinRaw) : xMinRaw;
      var txMax = isLog ? Math.log10(xMaxRaw) : xMaxRaw;
      var txPad = (txMax - txMin) * 0.08 || (isLog ? 0.2 : Math.max(0.001, txMin * 0.1));
      var dXMin = txMin - txPad;
      var dXMax = txMax + txPad;

      var yPad = (yMaxRaw - yMinRaw) * 0.1 || 30;
      var dYMin = Math.floor((yMinRaw - yPad) / 10) * 10;
      var dYMax = Math.ceil((yMaxRaw + yPad) / 10) * 10;

      function mapX(val) {
        var tv = isLog ? Math.log10(val) : val;
        return pad.left + ((tv - dXMin) / (dXMax - dXMin || 1)) * plotW;
      }
      function mapY(val) {
        return pad.top + plotH - ((val - dYMin) / (dYMax - dYMin || 1)) * plotH;
      }

      // Grid & ticks
      var xTicks = makeNiceTicks(isLog ? Math.pow(10, dXMin) : Math.max(0, dXMin), isLog ? Math.pow(10, dXMax) : dXMax, isLog, w < 480 ? 4 : 6);
      var yTicks = makeNiceTicks(dYMin, dYMax, false, 5);

      ctx.strokeStyle = tokens.grid;
      ctx.lineWidth = 1;
      ctx.font = "11px -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif";
      ctx.fillStyle = tokens.muted;

      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      yTicks.forEach(function (tv) {
        var py = Math.round(mapY(tv)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(pad.left, py);
        ctx.lineTo(w - pad.right, py);
        ctx.stroke();
        ctx.fillText(Math.round(tv).toString(), pad.left - 8, py);
      });

      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      xTicks.forEach(function (tv) {
        var px = Math.round(mapX(tv)) + 0.5;
        if (px < pad.left - 2 || px > w - pad.right + 2) return;
        ctx.beginPath();
        ctx.moveTo(px, pad.top);
        ctx.lineTo(px, pad.top + plotH);
        ctx.stroke();
        ctx.fillText(fmtXValue(state.view, tv), px, pad.top + plotH + 7);
      });

      // Axes hairlines
      ctx.strokeStyle = tokens.axis;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left + 0.5, pad.top);
      ctx.lineTo(pad.left + 0.5, pad.top + plotH + 0.5);
      ctx.lineTo(w - pad.right, pad.top + plotH + 0.5);
      ctx.stroke();

      // Axis caption
      ctx.fillStyle = tokens.muted;
      ctx.font = "11px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText(VIEW_META[state.view].xLabel + (isLog ? " [log10]" : ""), w - pad.right, h - 2);

      // Step-line Pareto frontier
      if (frontier.length >= 1) {
        ctx.save();
        ctx.strokeStyle = tokens.blue;
        ctx.lineWidth = 2;
        ctx.setLineDash([]);
        ctx.beginPath();
        frontier.forEach(function (fp, idx) {
          var fx = mapX(getPointX(fp, state.view));
          var fy = mapY(fp.elo);
          if (idx === 0) {
            ctx.moveTo(fx, pad.top + plotH);
            ctx.lineTo(fx, fy);
          } else {
            var prevY = mapY(frontier[idx - 1].elo);
            ctx.lineTo(fx, prevY);
            ctx.lineTo(fx, fy);
          }
        });
        var lastF = frontier[frontier.length - 1];
        ctx.lineTo(w - pad.right, mapY(lastF.elo));
        ctx.stroke();
        ctx.restore();
      }

      // Draw faint connectors for selected model across its visible tiers
      if (state.selectedModelId) {
        var selPts = pts.filter(function (p) { return p.model_id === state.selectedModelId; });
        selPts.sort(function (a, b) { return TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier); });
        if (selPts.length >= 2) {
          ctx.save();
          ctx.strokeStyle = tokens.indigo;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          selPts.forEach(function (sp, idx) {
            var sx = mapX(getPointX(sp, state.view));
            var sy = mapY(sp.elo);
            if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
          });
          ctx.stroke();
          ctx.restore();
        }
      }

      // Plot points (non-selected first, selected/hovered on top)
      var query = state.searchQuery.trim().toLowerCase();
      var ordered = pts.slice().sort(function (a, b) {
        var scoreA = (state.hoverPareto && state.hoverPareto.point_id === a.point_id ? 4 : 0) +
          (state.selectedModelId === a.model_id ? 2 : 0) + (frontierSet[a.point_id] ? 1 : 0);
        var scoreB = (state.hoverPareto && state.hoverPareto.point_id === b.point_id ? 4 : 0) +
          (state.selectedModelId === b.model_id ? 2 : 0) + (frontierSet[b.point_id] ? 1 : 0);
        return scoreA - scoreB;
      });

      ordered.forEach(function (pt) {
        var px = mapX(getPointX(pt, state.view));
        var py = mapY(pt.elo);
        var isFront = Boolean(frontierSet[pt.point_id]);
        var isSel = state.selectedModelId === pt.model_id;
        var isHover = state.hoverPareto && state.hoverPareto.point_id === pt.point_id;
        var isConfirmed = pt.honesty_status === "confirmed";
        var isMeasured = pt.telemetry_origin === "measured";
        var matchesSearch = !query || sanitizeModelName(pt.model_id).toLowerCase().indexOf(query) !== -1 ||
          String(pt.provider || "").toLowerCase().indexOf(query) !== -1;

        var radius = isHover ? 7.5 : (isSel ? 6.8 : (isFront ? 5.8 : (isMeasured ? 5.0 : 4.2)));
        var color = pt.tier === "fast_low" ? tokens.sky : (pt.tier === "max_persistent" ? tokens.indigo : tokens.blue);
        if (!isConfirmed && pt.sample_bucket === "unranked") color = tokens.muted;

        ctx.save();
        ctx.globalAlpha = matchesSearch ? (state.selectedModelId && !isSel ? 0.36 : 1) : 0.16;

        if (isFront || isSel || isHover) {
          ctx.beginPath();
          ctx.arc(px, py, radius + 3.2, 0, Math.PI * 2);
          ctx.strokeStyle = isSel || isHover ? tokens.title : tokens.blue;
          ctx.lineWidth = isHover ? 1.8 : 1.2;
          ctx.setLineDash([]);
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        if (isConfirmed) {
          ctx.fillStyle = color;
          ctx.fill();
          ctx.strokeStyle = tokens.canvas;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else {
          ctx.fillStyle = tokens.canvas;
          ctx.fill();
          ctx.strokeStyle = pt.sample_bucket === "unranked" ? tokens.muted : (isFront ? tokens.blue : tokens.amber);
          ctx.lineWidth = 2;
          ctx.setLineDash([2.5, 2]);
          ctx.stroke();
        }
        ctx.restore();

        renderedParetoPoints.push({ pt: pt, px: px, py: py, r: radius + 6, isFront: isFront });
      });

      // Collision-avoidant labels with dot & frontier step-line avoidance + canvas halo
      var frontierSegments = [];
      for (var fs = 0; fs < frontier.length; fs++) {
        var fp = frontier[fs];
        var fpx = mapX(getPointX(fp, state.view));
        var fpy = mapY(fp.elo);
        if (fs === 0) {
          frontierSegments.push({ x1: fpx, y1: pad.top + plotH, x2: fpx, y2: fpy });
        } else {
          var prevFp = frontier[fs - 1];
          var prevFpx = mapX(getPointX(prevFp, state.view));
          var prevFpy = mapY(prevFp.elo);
          frontierSegments.push({ x1: prevFpx, y1: prevFpy, x2: fpx, y2: prevFpy });
          frontierSegments.push({ x1: fpx, y1: prevFpy, x2: fpx, y2: fpy });
        }
      }
      if (frontier.length > 0) {
        var lastFp = frontier[frontier.length - 1];
        frontierSegments.push({ x1: mapX(getPointX(lastFp, state.view)), y1: mapY(lastFp.elo), x2: w - pad.right, y2: mapY(lastFp.elo) });
      }

      var dotBoxes = renderedParetoPoints.map(function (it) {
        var dr = Math.max(5.5, it.r - 4);
        return { id: it.pt.point_id, x1: it.px - dr, y1: it.py - dr, x2: it.px + dr, y2: it.py + dr };
      });

      function boxesOverlap(a, b) {
        return !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
      }

      function boxHitsFrontier(box) {
        for (var si = 0; si < frontierSegments.length; si++) {
          var seg = frontierSegments[si];
          var sx1 = Math.min(seg.x1, seg.x2) - 2;
          var sx2 = Math.max(seg.x1, seg.x2) + 2;
          var sy1 = Math.min(seg.y1, seg.y2) - 2;
          var sy2 = Math.max(seg.y1, seg.y2) + 2;
          if (!(box.x2 < sx1 || box.x1 > sx2 || box.y2 < sy1 || box.y1 > sy2)) {
            return true;
          }
        }
        return false;
      }

      function countDotHits(box, ownId) {
        var hits = 0;
        for (var di = 0; di < dotBoxes.length; di++) {
          var db = dotBoxes[di];
          if (db.id === ownId) continue;
          if (boxesOverlap(box, db)) hits++;
        }
        return hits;
      }

      var labelCandidates = renderedParetoPoints.filter(function (item) {
        return (state.hoverPareto && state.hoverPareto.point_id === item.pt.point_id) ||
          state.selectedModelId === item.pt.model_id ||
          item.isFront ||
          (w >= 640 && item.pt.telemetry_origin === "measured");
      }).sort(function (a, b) {
        var pa = (state.hoverPareto && state.hoverPareto.point_id === a.pt.point_id ? 8 : 0) +
          (state.selectedModelId === a.pt.model_id ? 4 : 0) + (a.isFront ? 2 : 0);
        var pb = (state.hoverPareto && state.hoverPareto.point_id === b.pt.point_id ? 8 : 0) +
          (state.selectedModelId === b.pt.model_id ? 4 : 0) + (b.isFront ? 2 : 0);
        return pb - pa;
      });

      var placedBoxes = [];
      ctx.font = "11px -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif";
      ctx.textBaseline = "middle";
      labelCandidates.forEach(function (item) {
        var isHover = Boolean(state.hoverPareto && state.hoverPareto.point_id === item.pt.point_id);
        var isSel = state.selectedModelId === item.pt.model_id;
        var mustShow = isHover || isSel;
        var name = sanitizeModelName(item.pt.model_id);
        var shortTier = item.pt.tier === "fast_low" ? " ·F" : (item.pt.tier === "max_persistent" ? " ·M" : "");
        var txt = name + shortTier;
        var tw = ctx.measureText(txt).width;
        var th = 14;
        var gap = 9;
        var offsets = [
          { lx: item.px + gap, ly: item.py },
          { lx: item.px - tw - gap, ly: item.py },
          { lx: item.px + gap, ly: item.py - 12 },
          { lx: item.px + gap, ly: item.py + 12 },
          { lx: item.px - tw / 2, ly: item.py - 15 },
          { lx: item.px - tw / 2, ly: item.py + 15 },
          { lx: item.px - tw - gap, ly: item.py - 12 },
          { lx: item.px - tw - gap, ly: item.py + 12 }
        ];
        var bestSlot = null;
        var bestCost = Infinity;
        for (var oi = 0; oi < offsets.length; oi++) {
          var cand = offsets[oi];
          var box = { x1: cand.lx - 2, y1: cand.ly - th / 2, x2: cand.lx + tw + 2, y2: cand.ly + th / 2 };
          if (box.x1 < pad.left + 2 || box.x2 > w - pad.right - 2 || box.y1 < pad.top + 2 || box.y2 > pad.top + plotH - 2) {
            continue;
          }
          var hitsLabel = false;
          for (var li = 0; li < placedBoxes.length; li++) {
            if (boxesOverlap(box, placedBoxes[li])) { hitsLabel = true; break; }
          }
          if (hitsLabel) continue;
          var dotHits = countDotHits(box, item.pt.point_id);
          var lineHit = boxHitsFrontier(box) ? 1 : 0;
          var cost = dotHits * 10 + lineHit * 4 + oi * 0.25;
          if (cost < bestCost) {
            bestCost = cost;
            bestSlot = { lx: cand.lx, ly: cand.ly, box: box, dotHits: dotHits, lineHit: lineHit };
          }
        }
        if (!bestSlot) return;
        // Skip crowded secondary labels that would cover another dot or sit across the frontier line.
        if (!mustShow && (bestSlot.dotHits > 0 || bestSlot.lineHit > 0)) return;
        placedBoxes.push(bestSlot.box);
        ctx.save();
        ctx.textAlign = "left";
        ctx.lineJoin = "round";
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = tokens.canvas;
        ctx.strokeText(txt, bestSlot.lx, bestSlot.ly);
        ctx.fillStyle = isSel || isHover ? tokens.title : tokens.body;
        ctx.fillText(txt, bestSlot.lx, bestSlot.ly);
        ctx.restore();
      });
    }

    function drawHistory() {
      if (destroyed) return;
      var rect = historyWrap.getBoundingClientRect();
      var w = Math.max(240, Math.floor(rect.width || historyWrap.clientWidth || 720));
      var h = Math.max(160, Math.floor(rect.height || historyWrap.clientHeight || 220));
      var dpr = Math.min(window.devicePixelRatio || 1, 2);

      historyCanvas.width = Math.round(w * dpr);
      historyCanvas.height = Math.round(h * dpr);
      var ctx = historyCanvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var tokens = readTokens(state.theme);
      ctx.fillStyle = tokens.canvas;
      ctx.fillRect(0, 0, w, h);

      var hist = state.data.history;
      renderedHistoryPoints = [];
      if (!hist || hist.length === 0) {
        ctx.fillStyle = tokens.muted;
        ctx.font = "12px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("暂无 rule_semver 历史记录", w / 2, h / 2);
        semverList.innerHTML = "";
        return;
      }

      var pad = { top: 28, right: 24, bottom: 32, left: w < 440 ? 46 : 54 };
      var plotW = Math.max(80, w - pad.left - pad.right);
      var plotH = Math.max(70, h - pad.top - pad.bottom);

      var allY = [];
      hist.forEach(function (pt) {
        if (isFiniteNum(pt.elo_median)) allY.push(pt.elo_median);
        if (isFiniteNum(pt.top1_elo)) allY.push(pt.top1_elo);
      });
      var yMin = Math.floor((Math.min.apply(null, allY) - 40) / 20) * 20;
      var yMax = Math.ceil((Math.max.apply(null, allY) + 40) / 20) * 20;

      function mapX(idx) {
        if (hist.length === 1) return pad.left + plotW / 2;
        return pad.left + (idx / (hist.length - 1)) * plotW;
      }
      function mapY(val) {
        return pad.top + plotH - ((val - yMin) / (yMax - yMin || 1)) * plotH;
      }

      var yTicks = makeNiceTicks(yMin, yMax, false, 4);
      ctx.strokeStyle = tokens.grid;
      ctx.lineWidth = 1;
      ctx.font = "11px -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif";
      ctx.fillStyle = tokens.muted;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      yTicks.forEach(function (tv) {
        var py = Math.round(mapY(tv)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(pad.left, py);
        ctx.lineTo(w - pad.right, py);
        ctx.stroke();
        ctx.fillText(Math.round(tv).toString(), pad.left - 8, py);
      });

      // Vertical rule-change guides
      hist.forEach(function (pt, idx) {
        if (pt.is_rule_change || pt.hollow_dot) {
          var gx = Math.round(mapX(idx)) + 0.5;
          ctx.save();
          ctx.strokeStyle = tokens.line;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(gx, pad.top);
          ctx.lineTo(gx, pad.top + plotH);
          ctx.stroke();
          ctx.restore();
        }
      });

      // Top-1 dashed line
      var top1Pts = hist.filter(function (p) { return isFiniteNum(p.top1_elo); });
      if (top1Pts.length >= 2) {
        ctx.save();
        ctx.strokeStyle = tokens.sky;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        var started = false;
        hist.forEach(function (pt, idx) {
          if (!isFiniteNum(pt.top1_elo)) return;
          var x = mapX(idx);
          var y = mapY(pt.top1_elo);
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
      }

      // Median Elo line
      ctx.save();
      ctx.strokeStyle = tokens.indigo;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      var mStarted = false;
      hist.forEach(function (pt, idx) {
        if (!isFiniteNum(pt.elo_median)) return;
        var x = mapX(idx);
        var y = mapY(pt.elo_median);
        if (!mStarted) { ctx.moveTo(x, y); mStarted = true; } else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();

      // Axis baseline
      ctx.strokeStyle = tokens.axis;
      ctx.beginPath();
      ctx.moveTo(pad.left + 0.5, pad.top + plotH + 0.5);
      ctx.lineTo(w - pad.right, pad.top + plotH + 0.5);
      ctx.stroke();

      // Pre-select non-overlapping x-axis date ticks (always prioritize first & last, then rule changes)
      var chosenTickIdx = {};
      var tickBoxes = [];
      ctx.font = "11px -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif";
      var tickPriority = hist.map(function (pt, idx) {
        var isChange = Boolean(pt.is_rule_change || pt.hollow_dot);
        var score = (idx === 0 || idx === hist.length - 1) ? 3 : (isChange ? 2 : (w >= 480 ? 1 : 0));
        return { idx: idx, px: mapX(idx), score: score, pt: pt };
      }).filter(function (t) { return t.score > 0; }).sort(function (a, b) {
        return b.score - a.score || a.idx - b.idx;
      });
      tickPriority.forEach(function (t) {
        var sd = (t.pt.date && /^\d{4}-\d{2}-\d{2}/.test(t.pt.date)) ? t.pt.date.slice(5, 10) : (t.pt.label || t.pt.date || "");
        var tw = ctx.measureText(sd).width;
        var align = t.idx === 0 ? "left" : (t.idx === hist.length - 1 ? "right" : "center");
        var x1 = align === "left" ? t.px : (align === "right" ? t.px - tw : t.px - tw / 2);
        var x2 = x1 + tw;
        for (var bi = 0; bi < tickBoxes.length; bi++) {
          var tb = tickBoxes[bi];
          if (!(x2 + 8 < tb.x1 || x1 - 8 > tb.x2)) return;
        }
        tickBoxes.push({ x1: x1, x2: x2 });
        chosenTickIdx[t.idx] = true;
      });

      // Draw dots + version tags
      var lastTagX = -999;
      hist.forEach(function (pt, idx) {
        var px = mapX(idx);
        var isChange = Boolean(pt.is_rule_change || pt.hollow_dot);
        var py = mapY(isFiniteNum(pt.elo_median) ? pt.elo_median : pt.top1_elo);
        var isHover = state.hoverHistory === pt;
        var shortDate = (pt.date && /^\d{4}-\d{2}-\d{2}/.test(pt.date)) ? pt.date.slice(5, 10) : (pt.label || pt.date || "");

        // X date label (collision-free across 320px..1440px)
        if (chosenTickIdx[idx]) {
          ctx.fillStyle = isChange ? tokens.indigo : tokens.muted;
          ctx.font = (isChange ? "600 " : "") + "11px -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif";
          ctx.textAlign = idx === 0 ? "left" : (idx === hist.length - 1 ? "right" : "center");
          ctx.textBaseline = "top";
          ctx.fillText(shortDate, px, pad.top + plotH + 8);
        }

        if (isFiniteNum(pt.top1_elo)) {
          var ty = mapY(pt.top1_elo);
          ctx.beginPath();
          ctx.arc(px, ty, isChange ? 5 : 3, 0, Math.PI * 2);
          if (isChange) {
            ctx.fillStyle = tokens.canvas;
            ctx.fill();
            ctx.strokeStyle = tokens.sky;
            ctx.lineWidth = 2;
            ctx.stroke();
          } else {
            ctx.fillStyle = tokens.sky;
            ctx.fill();
          }
        }

        ctx.beginPath();
        ctx.arc(px, py, isChange ? (isHover ? 7.5 : 6) : (isHover ? 5 : 3.5), 0, Math.PI * 2);
        if (isChange) {
          ctx.fillStyle = tokens.canvas;
          ctx.fill();
          ctx.strokeStyle = tokens.indigo;
          ctx.lineWidth = 2.6;
          ctx.stroke();
          var tagAnchor = Math.max(14, Math.min(isFiniteNum(pt.top1_elo) ? mapY(pt.top1_elo) : py, py) - 10);
          var tagY = Math.abs(px - lastTagX) < 52 ? Math.max(14, tagAnchor - 12) : tagAnchor;
          ctx.fillStyle = tokens.indigo;
          ctx.font = "600 10px -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif";
          ctx.textAlign = idx === 0 ? "left" : (idx === hist.length - 1 ? "right" : "center");
          ctx.textBaseline = "bottom";
          ctx.fillText("v" + String(pt.rule_semver || "").replace(/^v/, ""), px, tagY);
          lastTagX = px;
        } else {
          ctx.fillStyle = tokens.indigo;
          ctx.fill();
        }

        renderedHistoryPoints.push({ pt: pt, px: px, py: py, ty: isFiniteNum(pt.top1_elo) ? mapY(pt.top1_elo) : py });
      });

      var changes = hist.filter(function (pt) { return pt.is_rule_change || pt.hollow_dot; });
      semverList.innerHTML = changes.map(function (c) {
        return "<span class=\"t8r-semver-item\"><span class=\"t8r-dot is-semver\"></span>" +
          "<span class=\"t8r-semver-ver\">v" + esc(String(c.rule_semver || "").replace(/^v/, "")) + "</span>" +
          "<span class=\"t8r-semver-note\">" + esc(c.date || "") + (c.impact_note ? " · " + esc(c.impact_note) : "") + "</span></span>";
      }).join("");
    }

    function renderTierCell(tierObj) {
      if (!tierObj) return "<td><span class=\"t8r-cell-sub\">—</span></td>";
      var origin = tierObj.telemetry_origin === "measured"
        ? "<span class=\"t8r-origin-tag is-measured\">实测</span>"
        : "<span class=\"t8r-origin-tag\">投影</span>";
      return "<td>" +
        "<div class=\"t8r-cell-main\">" + (isFiniteNum(tierObj.elo) ? tierObj.elo.toFixed(1) : "—") + origin + "</div>" +
        "<div class=\"t8r-cell-sub\">" + fmtCost(tierObj.cost_usd) + " · " + fmtLatency(tierObj.latency_ms) + "</div>" +
        "</td>";
    }

    function renderMatrix() {
      var query = state.searchQuery.trim().toLowerCase();
      var tokens = readTokens(state.theme);
      var allRows = state.data.matrix;
      var visible = allRows.filter(function (row) {
        if (!isBucketVisible(row, state.showSmallSample, state.showUnranked)) return false;
        if (!query) return true;
        var name = sanitizeModelName(row.model_id).toLowerCase();
        var prov = String(row.provider || "").toLowerCase();
        return name.indexOf(query) !== -1 || prov.indexOf(query) !== -1;
      });

      matrixCount.textContent = "显示 " + visible.length + " / " + allRows.length + " 个官方模型（点击行高亮散点图对应 3 档轨迹）";
      if (visible.length === 0) {
        matrixBody.innerHTML = "<div class=\"t8r-empty\">无匹配模型。请清空搜索词或开启「显示小样本灰标 / 显示未定级 &lt;10」。</div>";
        return;
      }

      var rowsHtml = visible.map(function (row) {
        var name = sanitizeModelName(row.model_id);
        var isSel = state.selectedModelId === row.model_id;
        var badgeClass = row.honesty_status === "confirmed" ? "is-confirmed" : (row.sample_bucket === "unranked" ? "is-unranked" : "is-small");
        var badgeText = row.honesty_status === "confirmed"
          ? "已定级"
          : (row.sample_label_zh || (row.sample_bucket === "unranked" ? "未定级 <10" : "小样本 10-29"));
        var tiers = row.tiers || {};
        var nText = isFiniteNum(row.matches_played) ? String(row.matches_played) : "—";
        var rdText = isFiniteNum(row.rd_estimate) ? row.rd_estimate.toFixed(1) : "—";
        var chTag = row.cross_harness_count > 0 ? " · 跨Harness×" + row.cross_harness_count : "";
        return "<tr class=\"" + (isSel ? "is-selected" : "") + "\">" +
          "<td><button type=\"button\" class=\"t8r-row-btn\" data-select-model=\"" + esc(row.model_id) + "\" aria-pressed=\"" + String(isSel) + "\">" +
          "  <span class=\"t8r-model-name\">" + esc(name) + "</span>" +
          "  <span class=\"t8r-provider\">" + esc(row.provider || "—") + esc(chTag) + "</span>" +
          "</button></td>" +
          "<td><span class=\"t8r-pill " + badgeClass + "\">" + esc(badgeText) + "</span></td>" +
          "<td><div class=\"t8r-cell-main\">" + esc(nText) + "</div><div class=\"t8r-cell-sub\">RD " + esc(rdText) + "</div></td>" +
          renderTierCell(tiers.fast_low) +
          renderTierCell(tiers.balanced_high) +
          renderTierCell(tiers.max_persistent) +
          "<td>" + buildSparklineSvg(row, tokens) + "</td>" +
          "</tr>";
      }).join("");

      matrixBody.innerHTML = [
        "<table class=\"t8r-table\">",
        "  <thead><tr>",
        "    <th>模型 / 厂商</th>",
        "    <th>诚实定级</th>",
        "    <th>N / RD</th>",
        "    <th>Fast/Low</th>",
        "    <th>Balanced/High</th>",
        "    <th>Max/Persistent</th>",
        "    <th>3 档趋势</th>",
        "  </tr></thead>",
        "  <tbody>" + rowsHtml + "</tbody>",
        "</table>"
      ].join("");
    }

    function positionTooltip(ttEl, wrapEl, px, py) {
      ttEl.classList.add("is-visible");
      var w = wrapEl.clientWidth || 600;
      var h = wrapEl.clientHeight || 300;
      var tw = ttEl.offsetWidth || 180;
      var th = ttEl.offsetHeight || 90;
      var left = px + 14;
      if (left + tw > w - 8) left = Math.max(8, px - tw - 14);
      var top = py - th / 2;
      if (top < 8) top = 8;
      if (top + th > h - 8) top = Math.max(8, h - th - 8);
      ttEl.style.left = Math.round(left) + "px";
      ttEl.style.top = Math.round(top) + "px";
    }

    function updateParetoTooltip(hit) {
      if (!hit) {
        paretoTooltip.classList.remove("is-visible");
        paretoTooltip.setAttribute("aria-hidden", "true");
        return;
      }
      paretoTooltip.setAttribute("aria-hidden", "false");
      var p = hit.pt;
      var badge = p.honesty_status === "confirmed" ? "已定级" : (p.sample_label_zh || p.sample_bucket);
      var originZh = p.telemetry_origin === "measured" ? "实测基线" : "3档位估算投影";
      paretoTooltip.innerHTML = [
        "<div class=\"t8r-tt-title\">" + esc(sanitizeModelName(p.model_id)) + " · " + esc(p.tier_label || p.tier) + "</div>",
        "<div class=\"t8r-tt-row\"><span>Elo</span><strong>" + (isFiniteNum(p.elo) ? p.elo.toFixed(1) : "—") + "</strong></div>",
        "<div class=\"t8r-tt-row\"><span>" + esc(VIEW_META[state.view].short) + "</span><strong>" + fmtXValue(state.view, getPointX(p, state.view)) + "</strong></div>",
        "<div class=\"t8r-tt-row\"><span>N / RD</span><strong>" + esc(p.matches_played) + " / " + (isFiniteNum(p.rd_estimate) ? p.rd_estimate.toFixed(1) : "—") + "</strong></div>",
        "<div class=\"t8r-tt-row\"><span>状态</span><strong>" + esc(badge) + (hit.isFront ? " · 前沿" : "") + "</strong></div>",
        "<div class=\"t8r-tt-row\"><span>数据来源</span><strong>" + originZh + "</strong></div>"
      ].join("");
      positionTooltip(paretoTooltip, paretoWrap, hit.px, hit.py);
    }

    function updateHistoryTooltip(hit) {
      if (!hit) {
        historyTooltip.classList.remove("is-visible");
        historyTooltip.setAttribute("aria-hidden", "true");
        return;
      }
      historyTooltip.setAttribute("aria-hidden", "false");
      var pt = hit.pt;
      var isChange = Boolean(pt.is_rule_change || pt.hollow_dot);
      historyTooltip.innerHTML = [
        "<div class=\"t8r-tt-title\">" + esc(pt.date || pt.label || "") + " · v" + esc(String(pt.rule_semver || "").replace(/^v/, "")) + (isChange ? "（变更）" : "") + "</div>",
        "<div class=\"t8r-tt-row\"><span>Elo 中位</span><strong>" + (isFiniteNum(pt.elo_median) ? pt.elo_median.toFixed(1) : "—") + "</strong></div>",
        "<div class=\"t8r-tt-row\"><span>Top-1 Elo</span><strong>" + (isFiniteNum(pt.top1_elo) ? pt.top1_elo.toFixed(1) : "—") + "</strong></div>",
        "<div class=\"t8r-tt-row\"><span>累计对局</span><strong>" + (isFiniteNum(pt.sample_n) ? pt.sample_n : "—") + "</strong></div>",
        pt.impact_note ? "<div class=\"t8r-tt-row\"><span>说明</span><strong>" + esc(pt.impact_note) + "</strong></div>" : ""
      ].join("");
      positionTooltip(historyTooltip, historyWrap, hit.px, hit.py);
    }

    function findNearestPareto(mx, my) {
      var best = null;
      var bestD = 22;
      for (var i = 0; i < renderedParetoPoints.length; i++) {
        var item = renderedParetoPoints[i];
        var d = Math.hypot(item.px - mx, item.py - my);
        if (d < bestD) {
          bestD = d;
          best = item;
        }
      }
      return best;
    }

    function findNearestHistory(mx, my) {
      var best = null;
      var bestD = 28;
      for (var i = 0; i < renderedHistoryPoints.length; i++) {
        var item = renderedHistoryPoints[i];
        var d = Math.min(Math.hypot(item.px - mx, item.py - my), Math.hypot(item.px - mx, item.ty - my));
        if (d < bestD) {
          bestD = d;
          best = item;
        }
      }
      return best;
    }

    function stopClockDemo() {
      if (state.clockDemo.timerId !== null) {
        clearInterval(state.clockDemo.timerId);
        state.clockDemo.timerId = null;
      }
      state.clockDemo.running = false;
    }

    function toggleClockDemo() {
      if (state.clockDemo.running) {
        stopClockDemo();
        renderClocks();
        return;
      }
      var bankMs = (state.data.clocks.tactical && state.data.clocks.tactical.bank_ms) || 45000;
      state.clockDemo.bankMs = bankMs;
      if (state.clockDemo.remainingMs <= 0) {
        state.clockDemo.remainingMs = bankMs;
        state.clockDemo.physicsTicks = 0;
        state.clockDemo.policyTicks = 0;
      }
      state.clockDemo.running = true;
      state.clockDemo.lastTickAt = Date.now();
      state.clockDemo.timerId = setInterval(function () {
        if (destroyed) { stopClockDemo(); return; }
        var now = Date.now();
        var dt = Math.max(0, now - state.clockDemo.lastTickAt);
        state.clockDemo.lastTickAt = now;
        state.clockDemo.remainingMs = Math.max(0, state.clockDemo.remainingMs - dt);
        var elapsedSec = (state.clockDemo.bankMs - state.clockDemo.remainingMs) / 1000;
        state.clockDemo.physicsTicks = Math.floor(elapsedSec * ((state.data.clocks.realtime && state.data.clocks.realtime.physics_hz) || 60));
        state.clockDemo.policyTicks = Math.floor(elapsedSec * ((state.data.clocks.realtime && state.data.clocks.realtime.policy_hz) || 1));
        if (state.clockDemo.remainingMs <= 0) stopClockDemo();
        renderClocks();
      }, 100);
      renderClocks();
    }

    function resetClockDemo() {
      stopClockDemo();
      var bankMs = (state.data.clocks.tactical && state.data.clocks.tactical.bank_ms) || 45000;
      state.clockDemo.bankMs = bankMs;
      state.clockDemo.remainingMs = bankMs;
      state.clockDemo.physicsTicks = 0;
      state.clockDemo.policyTicks = 0;
      renderClocks();
    }

    function renderAll() {
      rootEl.setAttribute("data-theme", state.theme);
      renderHonestyStrip();
      renderClocks();
      syncControlButtons();
      drawPareto();
      renderMatrix();
      drawHistory();
    }

    // Event bindings (pointermove-only hover, never synthetic pointerenter stealing keyboard focus!)
    function onHonestyClick(e) {
      var btn = e.target.closest("[data-toggle]");
      if (!btn) return;
      var which = btn.getAttribute("data-toggle");
      if (which === "small") state.showSmallSample = !state.showSmallSample;
      if (which === "unranked") state.showUnranked = !state.showUnranked;
      state.hoverPareto = null;
      updateParetoTooltip(null);
      renderHonestyStrip();
      drawPareto();
      renderMatrix();
    }

    function onClocksClick(e) {
      var btn = e.target.closest("[data-clock-action]");
      if (!btn) return;
      var act = btn.getAttribute("data-clock-action");
      if (act === "toggle") toggleClockDemo();
      if (act === "reset") resetClockDemo();
    }

    function onParetoControlsClick(e) {
      var vb = e.target.closest("[data-view]");
      if (vb) {
        state.view = vb.getAttribute("data-view");
        state.hoverPareto = null;
        updateParetoTooltip(null);
        syncControlButtons();
        drawPareto();
        return;
      }
      var sb = e.target.closest("[data-scale]");
      if (sb) {
        state.scale = sb.getAttribute("data-scale");
        state.hoverPareto = null;
        updateParetoTooltip(null);
        syncControlButtons();
        drawPareto();
        return;
      }
      var tb = e.target.closest("[data-tier]");
      if (tb) {
        state.tierFilter = tb.getAttribute("data-tier");
        state.hoverPareto = null;
        updateParetoTooltip(null);
        syncControlButtons();
        drawPareto();
      }
    }

    var lastParetoPointer = null;
    var lastHistoryPointer = null;

    function onParetoPointerMove(e) {
      if (lastParetoPointer && e.clientX === lastParetoPointer.x && e.clientY === lastParetoPointer.y) return;
      lastParetoPointer = { x: e.clientX, y: e.clientY };
      var rect = paretoCanvas.getBoundingClientRect();
      var hit = findNearestPareto(e.clientX - rect.left, e.clientY - rect.top);
      var prevId = state.hoverPareto ? state.hoverPareto.point_id : null;
      var nextId = hit ? hit.pt.point_id : null;
      if (prevId !== nextId) {
        state.hoverPareto = hit ? hit.pt : null;
        drawPareto();
      }
      paretoCanvas.style.cursor = hit ? "pointer" : "default";
      updateParetoTooltip(hit);
    }

    function onParetoPointerLeave() {
      lastParetoPointer = null;
      if (state.hoverPareto) {
        state.hoverPareto = null;
        drawPareto();
      }
      updateParetoTooltip(null);
    }

    function onParetoClick(e) {
      var rect = paretoCanvas.getBoundingClientRect();
      var hit = findNearestPareto(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        state.selectedModelId = state.selectedModelId === hit.pt.model_id ? null : hit.pt.model_id;
      } else {
        state.selectedModelId = null;
      }
      drawPareto();
      renderMatrix();
    }

    function onHistoryPointerMove(e) {
      if (lastHistoryPointer && e.clientX === lastHistoryPointer.x && e.clientY === lastHistoryPointer.y) return;
      lastHistoryPointer = { x: e.clientX, y: e.clientY };
      var rect = historyCanvas.getBoundingClientRect();
      var hit = findNearestHistory(e.clientX - rect.left, e.clientY - rect.top);
      var next = hit ? hit.pt : null;
      if (state.hoverHistory !== next) {
        state.hoverHistory = next;
        drawHistory();
      }
      updateHistoryTooltip(hit);
    }

    function onHistoryPointerLeave() {
      lastHistoryPointer = null;
      if (state.hoverHistory) {
        state.hoverHistory = null;
        drawHistory();
      }
      updateHistoryTooltip(null);
    }

    function onSearchInput(e) {
      state.searchQuery = e.target.value || "";
      drawPareto();
      renderMatrix();
    }

    function onMatrixClick(e) {
      var btn = e.target.closest("[data-select-model]");
      if (!btn) return;
      var id = btn.getAttribute("data-select-model");
      state.selectedModelId = state.selectedModelId === id ? null : id;
      drawPareto();
      renderMatrix();
    }

    function onWindowResize() {
      drawPareto();
      drawHistory();
    }

    honestyStrip.addEventListener("click", onHonestyClick);
    clocksSection.addEventListener("click", onClocksClick);
    paretoSection.addEventListener("click", onParetoControlsClick);
    paretoCanvas.addEventListener("pointermove", onParetoPointerMove);
    paretoCanvas.addEventListener("pointerleave", onParetoPointerLeave);
    paretoCanvas.addEventListener("click", onParetoClick);
    historyCanvas.addEventListener("pointermove", onHistoryPointerMove);
    historyCanvas.addEventListener("pointerleave", onHistoryPointerLeave);
    searchInput.addEventListener("input", onSearchInput);
    matrixBody.addEventListener("click", onMatrixClick);
    window.addEventListener("resize", onWindowResize);

    if (typeof ResizeObserver === "function") {
      ro = new ResizeObserver(function () {
        drawPareto();
        drawHistory();
      });
      ro.observe(paretoWrap);
      ro.observe(historyWrap);
    }

    if (typeof MutationObserver === "function") {
      themeObserver = new MutationObserver(function () {
        var nextTheme = resolveTheme(containerEl, null);
        if (nextTheme !== state.theme) {
          state.theme = nextTheme;
          rootEl.setAttribute("data-theme", state.theme);
          drawPareto();
          renderMatrix();
          drawHistory();
        }
      });
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    }

    // Optional live fetch only when caller explicitly requests fetchLive: true
    if (opts.fetchLive === true && typeof fetch === "function") {
      var apiBase = String(opts.apiBase || "").replace(/\/+$/, "");
      var url = apiBase + "/api/top8/radar/bundle";
      fetchController = typeof AbortController === "function" ? new AbortController() : null;
      state.liveStatus = "同步实时接口中…";
      renderHonestyStrip();
      fetch(url, fetchController ? { signal: fetchController.signal, cache: "no-store" } : { cache: "no-store" })
        .then(function (resp) {
          if (!resp.ok) throw new Error("HTTP " + resp.status);
          return resp.json();
        })
        .then(function (payload) {
          if (destroyed) return;
          state.data = normalizePayload(payload);
          state.liveStatus = "已同步实时束";
          renderAll();
        })
        .catch(function (err) {
          if (destroyed || (err && err.name === "AbortError")) return;
          state.liveStatus = "实时接口不可达，使用本地快照";
          renderHonestyStrip();
        });
    }

    renderAll();

    var api = {
      getSnapshot: function () {
        return {
          version: VERSION,
          exported_at: new Date().toISOString(),
          view: state.view,
          scale: state.scale,
          tier_filter: state.tierFilter,
          show_small_sample: state.showSmallSample,
          show_unranked: state.showUnranked,
          selected_model_id: state.selectedModelId,
          payload: state.data.raw
        };
      },
      setTheme: function (theme) {
        if (theme !== "dark" && theme !== "light") return;
        state.theme = theme;
        rootEl.setAttribute("data-theme", theme);
        drawPareto();
        renderMatrix();
        drawHistory();
      },
      unmount: function () {
        if (destroyed) return;
        destroyed = true;
        stopClockDemo();
        if (fetchController) {
          try { fetchController.abort(); } catch (_) {}
          fetchController = null;
        }
        if (ro) {
          try { ro.disconnect(); } catch (_) {}
          ro = null;
        }
        if (themeObserver) {
          try { themeObserver.disconnect(); } catch (_) {}
          themeObserver = null;
        }
        honestyStrip.removeEventListener("click", onHonestyClick);
        clocksSection.removeEventListener("click", onClocksClick);
        paretoSection.removeEventListener("click", onParetoControlsClick);
        paretoCanvas.removeEventListener("pointermove", onParetoPointerMove);
        paretoCanvas.removeEventListener("pointerleave", onParetoPointerLeave);
        paretoCanvas.removeEventListener("click", onParetoClick);
        historyCanvas.removeEventListener("pointermove", onHistoryPointerMove);
        historyCanvas.removeEventListener("pointerleave", onHistoryPointerLeave);
        searchInput.removeEventListener("input", onSearchInput);
        matrixBody.removeEventListener("click", onMatrixClick);
        window.removeEventListener("resize", onWindowResize);
        if (containerEl) containerEl.innerHTML = "";
        if (activeInstance === api) activeInstance = null;
      }
    };

    activeInstance = api;
    return api;
  }

  root.MotionArenaTop8 = root.MotionArenaTop8 || {};
  root.MotionArenaTop8.radar = {
    version: VERSION,
    mount: function (containerEl, opts) {
      return createWidget(containerEl, opts || {});
    },
    unmount: function () {
      if (activeInstance) activeInstance.unmount();
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
