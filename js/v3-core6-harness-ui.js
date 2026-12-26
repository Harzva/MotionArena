/* MotionArena v3 · Core-6 Leaderboard, OOD-5, 6x6 Harness Matrix & 3D Pareto UI
 * Classic zero-dependency IIFE — file:// safe, zero build step, zero external CDN deps.
 * Public API:
 *   window.MotionArenaV3 = window.MotionArenaV3 || {};
 *   window.MotionArenaV3.core6Harness = {
 *     mount(container, options),
 *     setData(data),
 *     getState(),
 *     setTheme(theme),
 *     setTab(tab),
 *     destroy()
 *   };
 * Palette: Codex Gray Light Default + Carbon High-Contrast Dark Mode.
 * Strictly zero dark-green or army-green hues anywhere.
 */
(function (root) {
  "use strict";

  if (!root || typeof document === "undefined") return;

  var VERSION = "3.0.0";
  var STYLE_ID = "ma-v3-core6-harness-styles";

  var TABS = [
    { id: "core6", label: "Core-6 主榜", short: "Core-6", desc: "官方核验主榜 · Glicko-2 (RD ≤ 55) · 3/3 探针 · Iso-APM 12 ticks" },
    { id: "ood5", label: "OOD-5 盲测", short: "OOD-5", desc: "月度轮换盲测副榜 · 物理隔离于 Core-6 评分与历史账本" },
    { id: "harness", label: "6×6 Harness", short: "矩阵", desc: "6 类核心游戏 × 6 类执行范式 · 跨锚点模型实测矩阵" },
    { id: "pareto", label: "三维帕累托", short: "帕累托", desc: "Lockstep Elo × Iso-Token 效率 × 墙钟可行性 交互前沿" },
    { id: "tracks", label: "Official / BYOK", short: "双轨", desc: "Official 主轨与 S2 IQ 雷达同社区 BYOK 梯队物理分轨" },
    { id: "audit", label: "脉冲与审计", short: "审计", desc: "周度 IQ 金丝雀 · 月度 OOD 轮换 · 30 天卫生与零污染审计" }
  ];

  var GAME_META = {
    magic_tower: { zh: "魔塔规划", en: "Magic Tower", cat: "算术长程规划" },
    waky_musket_brawl: { zh: "火枪乱斗", en: "Musket Brawl", cat: "实时空间微操" },
    fc_tank: { zh: "坦克微操", en: "FC Tank", cat: "实时空间微操" },
    wakr_ra2_gonghui: { zh: "红警微遭遇战", en: "WAKR Skirmish", cat: "实时战略调度" },
    rails: { zh: "铁道计划", en: "Rails", cat: "确定性网络规划" },
    caravan: { zh: "驿路通商", en: "Caravan", cat: "确定性资源规划" },
    doudizhu: { zh: "斗地主", en: "Doudizhu", cat: "非完全信息博弈" },
    sealed_bid: { zh: "密封竞拍", en: "Sealed Bid", cat: "博弈拍卖策略" },
    qipashuo: { zh: "奇葩说辩论", en: "Debate Arena", cat: "社会说服推理" }
  };

  var HARNESS_META = {
    zero_shot: { zh: "Zero-Shot", full: "直出动作" },
    react: { zh: "ReAct", full: "思考-动作-观察" },
    workflow: { zh: "Workflow", full: "阶段工作流" },
    plan_exec: { zh: "Plan-Exec", full: "先规划后执行" },
    reflexion: { zh: "Reflexion", full: "反思修正" },
    code_as_policy: { zh: "Code-Policy", full: "策略代码生成" },
    hermes: { zh: "Hermes", full: "工具编排" }
  };

  var SCORE_MODE_ZH = {
    node_authoritative: "Node 权威判定",
    deterministic_js: "确定性 JS 判定",
    deterministic_dom: "确定性 DOM 判定",
    blind_entertainment: "娱乐盲测"
  };

  var PROJECTION_MODES = [
    { id: "elo_token", label: "Elo × Iso-Token 效率", xKey: "iso_token_efficiency", yKey: "lockstep_elo", xLabel: "Iso-Token 效率", yLabel: "Lockstep Elo" },
    { id: "elo_wall", label: "Elo × 墙钟可行性", xKey: "wall_clock_viability", yKey: "lockstep_elo", xLabel: "墙钟可行性", yLabel: "Lockstep Elo" },
    { id: "token_wall", label: "Iso-Token × 墙钟可行性", xKey: "iso_token_efficiency", yKey: "wall_clock_viability", xLabel: "Iso-Token 效率", yLabel: "墙钟可行性" }
  ];

  var CSS_TEXT = [
    ".mv3-root {",
    "  --mv3-bg: #FFFFFF;",
    "  --mv3-surface: #F9F9F9;",
    "  --mv3-surface-2: #F3F3F3;",
    "  --mv3-selected: #EEEFEF;",
    "  --mv3-hairline: #E6E7E8;",
    "  --mv3-heading: #202123;",
    "  --mv3-ink: #4E5052;",
    "  --mv3-muted: #646669;",
    "  --mv3-cta-bg: #191C1D;",
    "  --mv3-cta-hover: #343839;",
    "  --mv3-cta-ink: #FFFFFF;",
    "  --mv3-focus: #191C1D;",
    "  --mv3-accent: #2C5270;",
    "  --mv3-accent-soft: #EBF1F6;",
    "  --mv3-accent-ink: #24455E;",
    "  --mv3-series-2: #506677;",
    "  --mv3-warn-bg: #F6EFE1;",
    "  --mv3-warn-ink: #7D5910;",
    "  --mv3-danger-bg: #F8EBEB;",
    "  --mv3-danger-ink: #A33131;",
    "  --mv3-heat-0: #F3F4F6;",
    "  --mv3-heat-1: #E3EAF0;",
    "  --mv3-heat-2: #C8D7E4;",
    "  --mv3-heat-3: #9EB7CC;",
    "  --mv3-heat-4: #5E83A0;",
    "  --mv3-heat-5: #2C5270;",
    "  --mv3-heat-ink-high: #FFFFFF;",
    "  --mv3-bar-track: #E9EBED;",
    "  --mv3-bar-fill: #2C5270;",
    "  --mv3-bar-muted: #87898B;",
    "  --mv3-radius: 6px;",
    "  --mv3-radius-sm: 4px;",
    "  --mv3-font: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Helvetica Neue', 'Segoe UI', sans-serif;",
    "  --mv3-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;",
    "  --mv3-ease: cubic-bezier(0.2, 0.7, 0.3, 1);",
    "  color-scheme: light;",
    "  background: var(--mv3-bg);",
    "  color: var(--mv3-ink);",
    "  font-family: var(--mv3-font);",
    "  font-size: 13.5px;",
    "  line-height: 1.5;",
    "  min-height: 100vh;",
    "  box-sizing: border-box;",
    "  overflow-x: clip;",
    "}",
    ".mv3-root *, .mv3-root *::before, .mv3-root *::after { box-sizing: border-box; }",
    ".mv3-root[data-theme='dark'] {",
    "  --mv3-bg: #111315;",
    "  --mv3-surface: #181B1F;",
    "  --mv3-surface-2: #20242A;",
    "  --mv3-selected: #282D34;",
    "  --mv3-hairline: #2B3038;",
    "  --mv3-heading: #F3F4F6;",
    "  --mv3-ink: #C9CDD1;",
    "  --mv3-muted: #9AA1A8;",
    "  --mv3-cta-bg: #F3F4F6;",
    "  --mv3-cta-hover: #DDE0E4;",
    "  --mv3-cta-ink: #111315;",
    "  --mv3-focus: #E5E7EB;",
    "  --mv3-accent: #7FA4C0;",
    "  --mv3-accent-soft: #21303C;",
    "  --mv3-accent-ink: #C6DCEB;",
    "  --mv3-series-2: #9AA9B5;",
    "  --mv3-warn-bg: #322816;",
    "  --mv3-warn-ink: #E8C97E;",
    "  --mv3-danger-bg: #351E1E;",
    "  --mv3-danger-ink: #F2A3A3;",
    "  --mv3-heat-0: #1D2126;",
    "  --mv3-heat-1: #24303A;",
    "  --mv3-heat-2: #2E4152;",
    "  --mv3-heat-3: #3E5A73;",
    "  --mv3-heat-4: #5C83A3;",
    "  --mv3-heat-5: #9CC0DC;",
    "  --mv3-heat-ink-high: #111315;",
    "  --mv3-bar-track: #262B31;",
    "  --mv3-bar-fill: #7FA4C0;",
    "  --mv3-bar-muted: #6C747D;",
    "  color-scheme: dark;",
    "}",
    "@media (prefers-color-scheme: dark) {",
    "  .mv3-root[data-theme='auto'] {",
    "    --mv3-bg: #111315; --mv3-surface: #181B1F; --mv3-surface-2: #20242A; --mv3-selected: #282D34;",
    "    --mv3-hairline: #2B3038; --mv3-heading: #F3F4F6; --mv3-ink: #C9CDD1; --mv3-muted: #9AA1A8;",
    "    --mv3-cta-bg: #F3F4F6; --mv3-cta-hover: #DDE0E4; --mv3-cta-ink: #111315; --mv3-focus: #E5E7EB;",
    "    --mv3-accent: #7FA4C0; --mv3-accent-soft: #21303C; --mv3-accent-ink: #C6DCEB;",
    "    --mv3-series-2: #9AA9B5; --mv3-warn-bg: #322816; --mv3-warn-ink: #E8C97E;",
    "    --mv3-danger-bg: #351E1E; --mv3-danger-ink: #F2A3A3;",
    "    --mv3-heat-0: #1D2126; --mv3-heat-1: #24303A; --mv3-heat-2: #2E4152; --mv3-heat-3: #3E5A73; --mv3-heat-4: #5C83A3; --mv3-heat-5: #9CC0DC;",
    "    --mv3-heat-ink-high: #111315; --mv3-bar-track: #262B31; --mv3-bar-fill: #7FA4C0; --mv3-bar-muted: #6C747D;",
    "    color-scheme: dark;",
    "  }",
    "}",
    ".mv3-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }",
    ".mv3-num { font-variant-numeric: tabular-nums; }",
    ".mv3-mono { font-family: var(--mv3-mono); font-variant-numeric: tabular-nums; }",
    ".mv3-shell { display: grid; grid-template-columns: 224px minmax(0, 1fr); align-items: start; width: 100%; max-width: 1480px; margin: 0 auto; min-height: 100vh; min-width: 0; }",
    ".mv3-sidebar { position: sticky; top: 0; align-self: start; background: var(--mv3-surface); padding: 18px 14px 20px; display: flex; flex-direction: column; gap: 14px; min-height: 100vh; min-width: 0; max-width: 100%; }",
    ".mv3-brand { padding: 0 6px; }",
    ".mv3-brand-title { font-size: 14px; font-weight: 600; color: var(--mv3-heading); letter-spacing: -0.01em; margin: 0; }",
    ".mv3-brand-sub { font-size: 12px; color: var(--mv3-muted); margin: 2px 0 0; }",
    ".mv3-search-wrap { position: relative; }",
    ".mv3-search-input { width: 100%; height: 34px; padding: 0 10px 0 30px; font-size: 12.5px; font-family: inherit; color: var(--mv3-heading); background: var(--mv3-bg); border: 1px solid var(--mv3-hairline); border-radius: var(--mv3-radius-sm); outline: none; transition: border-color 140ms var(--mv3-ease), background 140ms var(--mv3-ease); }",
    ".mv3-search-input::placeholder { color: var(--mv3-muted); }",
    ".mv3-search-input:focus-visible { border-color: var(--mv3-focus); outline: 2px solid var(--mv3-focus); outline-offset: 1px; }",
    ".mv3-search-icon { position: absolute; left: 9px; top: 50%; transform: translateY(-50%); width: 14px; height: 14px; color: var(--mv3-muted); pointer-events: none; }",
    ".mv3-search-clear { position: absolute; right: 4px; top: 50%; transform: translateY(-50%); width: 24px; height: 24px; border: 0; box-shadow: none; background: transparent; color: var(--mv3-muted); cursor: pointer; border-radius: var(--mv3-radius-sm); display: inline-flex; align-items: center; justify-content: center; font-size: 14px; padding: 0; }",
    ".mv3-search-clear:hover { background: var(--mv3-surface-2); color: var(--mv3-heading); }",
    ".mv3-nav { display: flex; flex-direction: column; gap: 2px; }",
    ".mv3-nav-btn { position: relative; width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border: 0; box-shadow: none; background: transparent; color: var(--mv3-ink); font-family: inherit; font-size: 13px; font-weight: 500; text-align: left; border-radius: var(--mv3-radius-sm); cursor: pointer; transition: background 140ms var(--mv3-ease), color 140ms var(--mv3-ease); }",
    ".mv3-nav-btn:hover { background: var(--mv3-surface-2); color: var(--mv3-heading); }",
    ".mv3-nav-btn[aria-current='page'] { background: var(--mv3-selected); color: var(--mv3-heading); font-weight: 600; }",
    ".mv3-nav-btn[aria-current='page']::before { content: ''; position: absolute; left: 0; top: 7px; bottom: 7px; width: 2.5px; border-radius: 2px; background: var(--mv3-cta-bg); }",
    ".mv3-nav-count { font-size: 12px; color: var(--mv3-muted); font-variant-numeric: tabular-nums; }",
    ".mv3-side-meta { margin-top: auto; padding: 12px 6px 0; border-top: 1px solid var(--mv3-hairline); display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--mv3-muted); }",
    ".mv3-side-kv { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }",
    ".mv3-side-kv strong { color: var(--mv3-heading); font-weight: 600; font-variant-numeric: tabular-nums; }",
    ".mv3-main { min-width: 0; max-width: 100%; padding: 18px 26px 34px; display: flex; flex-direction: column; gap: 14px; }",
    ".mv3-header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px 12px; min-width: 0; max-width: 100%; }",
    ".mv3-header-copy { min-width: 0; flex: 1 1 200px; max-width: 100%; }",
    ".mv3-h1 { margin: 0; font-size: 20px; font-weight: 600; line-height: 1.3; letter-spacing: -0.02em; color: var(--mv3-heading); overflow-wrap: break-word; }",
    ".mv3-sub { margin: 3px 0 0; font-size: 12.5px; color: var(--mv3-muted); overflow-wrap: break-word; }",
    ".mv3-header-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }",
    ".mv3-btn { border: 0; box-shadow: none; background: var(--mv3-surface); color: var(--mv3-ink); font-family: inherit; font-size: 12.5px; font-weight: 500; padding: 7px 12px; min-height: 32px; border-radius: var(--mv3-radius-sm); cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: background 140ms var(--mv3-ease), color 140ms var(--mv3-ease), transform 90ms var(--mv3-ease); }",
    ".mv3-btn:hover { background: var(--mv3-surface-2); color: var(--mv3-heading); }",
    ".mv3-btn:active { transform: scale(0.97); }",
    ".mv3-btn-ghost { background: transparent; color: var(--mv3-ink); }",
    ".mv3-btn-ghost:hover { background: var(--mv3-surface-2); color: var(--mv3-heading); }",
    ".mv3-btn-primary { background: var(--mv3-cta-bg); color: var(--mv3-cta-ink); font-weight: 600; }",
    ".mv3-btn-primary:hover { background: var(--mv3-cta-hover); color: var(--mv3-cta-ink); }",
    ".mv3-btn-active { background: var(--mv3-selected); color: var(--mv3-heading); font-weight: 600; }",
    ".mv3-root :focus-visible { outline: 2px solid var(--mv3-focus); outline-offset: 2px; }",
    ".mv3-kpi-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); background: var(--mv3-surface); border-radius: var(--mv3-radius); padding: 12px 4px; align-items: start; min-width: 0; max-width: 100%; }",
    ".mv3-kpi { padding: 2px 16px; min-width: 0; overflow-wrap: break-word; }",
    ".mv3-kpi + .mv3-kpi { border-left: 1px solid var(--mv3-hairline); }",
    ".mv3-kpi-label { font-size: 12px; color: var(--mv3-muted); margin: 0; overflow-wrap: break-word; }",
    ".mv3-kpi-val { font-size: 20px; font-weight: 600; color: var(--mv3-heading); letter-spacing: -0.02em; font-variant-numeric: tabular-nums; margin: 2px 0 1px; line-height: 1.25; }",
    ".mv3-kpi-note { font-size: 12px; color: var(--mv3-muted); margin: 0; overflow-wrap: break-word; }",
    ".mv3-strip { background: var(--mv3-surface); border-radius: var(--mv3-radius); padding: 12px 16px; min-width: 0; max-width: 100%; }",
    ".mv3-probe-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 18px; min-width: 0; max-width: 100%; }",
    ".mv3-probe-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 0; max-width: 100%; }",
    ".mv3-probe-title { font-size: 13px; font-weight: 600; color: var(--mv3-heading); overflow-wrap: anywhere; }",
    ".mv3-probe-metrics { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; font-size: 12px; color: var(--mv3-ink); font-variant-numeric: tabular-nums; min-width: 0; max-width: 100%; }",
    ".mv3-probe-bar { width: 120px; height: 6px; border-radius: 3px; background: var(--mv3-bar-track); overflow: hidden; display: inline-block; vertical-align: middle; }",
    ".mv3-probe-bar-fill { display: block; height: 100%; background: var(--mv3-bar-fill); border-radius: 3px; }",
    ".mv3-probe-bar-fill.is-over { background: var(--mv3-warn-ink); }",
    ".mv3-probe-details { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--mv3-hairline); font-size: 12px; color: var(--mv3-muted); }",
    ".mv3-probe-details summary { cursor: pointer; color: var(--mv3-ink); font-weight: 500; user-select: none; list-style: none; display: inline-flex; align-items: center; gap: 6px; }",
    ".mv3-probe-details summary::-webkit-details-marker { display: none; }",
    ".mv3-probe-details summary::before { content: '+'; font-family: var(--mv3-mono); width: 12px; text-align: center; color: var(--mv3-muted); }",
    ".mv3-probe-details[open] summary::before { content: '-'; }",
    ".mv3-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }",
    ".mv3-seg { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; background: var(--mv3-surface); padding: 3px; border-radius: var(--mv3-radius); }",
    ".mv3-seg-btn { border: 0; box-shadow: none; background: transparent; color: var(--mv3-ink); font-family: inherit; font-size: 12.5px; font-weight: 500; padding: 6px 10px; min-height: 30px; border-radius: var(--mv3-radius-sm); cursor: pointer; white-space: nowrap; transition: background 140ms var(--mv3-ease), color 140ms var(--mv3-ease); }",
    ".mv3-seg-btn:hover { background: var(--mv3-surface-2); color: var(--mv3-heading); }",
    ".mv3-seg-btn[aria-pressed='true'], .mv3-seg-btn[aria-selected='true'] { background: var(--mv3-bg); color: var(--mv3-heading); font-weight: 600; }",
    ".mv3-root[data-theme='dark'] .mv3-seg-btn[aria-pressed='true'], .mv3-root[data-theme='dark'] .mv3-seg-btn[aria-selected='true'] { background: var(--mv3-selected); }",
    ".mv3-tag { display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: var(--mv3-radius-sm); font-size: 11.5px; font-weight: 500; line-height: 1.4; white-space: nowrap; font-variant-numeric: tabular-nums; }",
    ".mv3-tag-verified { background: var(--mv3-accent-soft); color: var(--mv3-accent-ink); font-weight: 600; }",
    ".mv3-tag-neutral { background: var(--mv3-surface-2); color: var(--mv3-ink); }",
    ".mv3-tag-warn { background: var(--mv3-warn-bg); color: var(--mv3-warn-ink); }",
    ".mv3-tag-danger { background: var(--mv3-danger-bg); color: var(--mv3-danger-ink); font-weight: 600; }",
    ".mv3-tag-solid { background: var(--mv3-cta-bg); color: var(--mv3-cta-ink); font-weight: 600; }",
    ".mv3-section-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; margin: 2px 0 8px; }",
    ".mv3-h2 { margin: 0; font-size: 14.5px; font-weight: 600; color: var(--mv3-heading); }",
    ".mv3-note { font-size: 12px; color: var(--mv3-muted); margin: 0; }",
    ".mv3-table-wrap { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }",
    ".mv3-table { width: 100%; border-collapse: collapse; font-size: 13px; }",
    ".mv3-table th { text-align: left; font-size: 12px; font-weight: 500; color: var(--mv3-muted); padding: 9px 10px; border-bottom: 1px solid var(--mv3-hairline); white-space: nowrap; background: var(--mv3-bg); }",
    ".mv3-table th.is-num, .mv3-table td.is-num { text-align: right; font-variant-numeric: tabular-nums; }",
    ".mv3-table td { padding: 8px 10px; border-bottom: 1px solid var(--mv3-hairline); vertical-align: middle; color: var(--mv3-ink); }",
    ".mv3-table tr.mv3-row-btn { cursor: pointer; transition: background 120ms var(--mv3-ease); }",
    ".mv3-table tr.mv3-row-btn:hover td { background: var(--mv3-surface-2); }",
    ".mv3-table tr.mv3-row-btn.is-expanded td { background: var(--mv3-selected); border-bottom-color: transparent; }",
    ".mv3-sort-btn { border: 0; box-shadow: none; background: transparent; color: inherit; font: inherit; padding: 0; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }",
    ".mv3-sort-btn:hover { color: var(--mv3-heading); }",
    ".mv3-sort-btn.is-active { color: var(--mv3-heading); font-weight: 600; }",
    ".mv3-model-cell { display: flex; flex-direction: column; gap: 2px; min-width: 140px; }",
    ".mv3-model-name { font-weight: 600; color: var(--mv3-heading); background: transparent; border: 0; box-shadow: none; padding: 0; text-align: left; font-family: inherit; font-size: 13px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }",
    ".mv3-model-meta { font-size: 12px; color: var(--mv3-muted); display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }",
    ".mv3-rating-main { font-weight: 600; color: var(--mv3-heading); }",
    ".mv3-rating-rd { font-size: 12px; color: var(--mv3-muted); margin-left: 4px; }",
    ".mv3-rd-track { width: 72px; height: 4px; border-radius: 2px; background: var(--mv3-bar-track); overflow: hidden; margin-left: auto; margin-top: 4px; }",
    ".mv3-rd-fill { height: 100%; background: var(--mv3-bar-fill); border-radius: 2px; }",
    ".mv3-rd-fill.is-high { background: var(--mv3-warn-ink); }",
    ".mv3-drill-row td { background: var(--mv3-surface); padding: 12px 16px 14px; border-bottom: 1px solid var(--mv3-hairline); }",
    ".mv3-drill-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 18px; align-items: start; margin-bottom: 10px; }",
    ".mv3-drill-item { display: flex; flex-direction: column; gap: 2px; padding: 6px 0; border-bottom: 1px solid var(--mv3-hairline); }",
    ".mv3-drill-k { font-size: 12px; color: var(--mv3-muted); display: flex; justify-content: space-between; gap: 6px; }",
    ".mv3-drill-v { font-size: 14px; font-weight: 600; color: var(--mv3-heading); font-variant-numeric: tabular-nums; }",
    ".mv3-drill-bar { height: 4px; background: var(--mv3-bar-track); border-radius: 2px; overflow: hidden; margin-top: 2px; }",
    ".mv3-drill-bar > span { display: block; height: 100%; background: var(--mv3-bar-fill); }",
    ".mv3-drill-meta { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 12px; color: var(--mv3-muted); font-variant-numeric: tabular-nums; }",
    ".mv3-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; align-items: start; }",
    ".mv3-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; align-items: start; }",
    ".mv3-ood-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; align-items: start; }",
    ".mv3-ood-featured { grid-column: 1 / -1; }",
    ".mv3-panel { background: var(--mv3-surface); border-radius: var(--mv3-radius); padding: 14px 16px; min-width: 0; }",
    ".mv3-panel-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 6px 10px; margin-bottom: 6px; }",
    ".mv3-panel-title { font-size: 13.5px; font-weight: 600; color: var(--mv3-heading); margin: 0; }",
    ".mv3-panel-kv { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: var(--mv3-muted); font-variant-numeric: tabular-nums; margin-top: 6px; }",
    ".mv3-empty { background: var(--mv3-surface); border-radius: var(--mv3-radius); padding: 28px 20px; text-align: left; }",
    ".mv3-empty-title { margin: 0 0 4px; font-size: 14px; font-weight: 600; color: var(--mv3-heading); }",
    ".mv3-empty-desc { margin: 0; font-size: 12.5px; color: var(--mv3-muted); max-width: 62ch; }",
    ".mv3-heat-table { width: 100%; border-collapse: separate; border-spacing: 3px; font-size: 12.5px; }",
    ".mv3-heat-table th { font-size: 12px; font-weight: 500; color: var(--mv3-muted); padding: 6px 8px; text-align: center; vertical-align: bottom; white-space: nowrap; }",
    ".mv3-heat-table th.mv3-heat-rowh { text-align: left; min-width: 128px; color: var(--mv3-heading); font-weight: 600; }",
    ".mv3-heat-cell-btn { width: 100%; min-height: 52px; border: 0; box-shadow: none; border-radius: var(--mv3-radius-sm); padding: 7px 6px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; cursor: pointer; font-family: inherit; font-variant-numeric: tabular-nums; transition: transform 90ms var(--mv3-ease), filter 120ms var(--mv3-ease); }",
    ".mv3-heat-cell-btn:hover { filter: brightness(0.96); }",
    ".mv3-heat-cell-btn.is-selected { outline: 2px solid var(--mv3-focus); outline-offset: -2px; }",
    ".mv3-heat-val { font-size: 13.5px; font-weight: 600; line-height: 1.2; }",
    ".mv3-heat-sub { font-size: 11px; opacity: 0.85; line-height: 1.2; }",
    ".mv3-canvas-box { position: relative; width: 100%; background: var(--mv3-surface); border-radius: var(--mv3-radius); padding: 12px 14px 10px; }",
    ".mv3-canvas-el { display: block; width: 100%; height: 340px; cursor: crosshair; touch-action: pan-y; }",
    ".mv3-canvas-mini { display: block; width: 100%; height: 108px; }",
    ".mv3-tooltip { position: absolute; pointer-events: none; background: var(--mv3-cta-bg); color: var(--mv3-cta-ink); padding: 7px 10px; border-radius: var(--mv3-radius-sm); font-size: 12px; line-height: 1.45; max-width: 240px; z-index: 10; font-variant-numeric: tabular-nums; }",
    ".mv3-tooltip[hidden] { display: none; }",
    ".mv3-bar-list { display: flex; flex-direction: column; gap: 10px; margin-top: 8px; }",
    ".mv3-bar-item { display: flex; flex-direction: column; gap: 4px; }",
    ".mv3-bar-top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 12.5px; }",
    ".mv3-bar-name { font-weight: 600; color: var(--mv3-heading); }",
    ".mv3-bar-track { height: 6px; width: 100%; background: var(--mv3-bar-track); border-radius: 3px; overflow: hidden; }",
    ".mv3-bar-fill { height: 100%; background: var(--mv3-bar-fill); border-radius: 3px; }",
    ".mv3-toast { position: fixed; right: 18px; bottom: 18px; background: var(--mv3-cta-bg); color: var(--mv3-cta-ink); font-size: 12.5px; padding: 8px 14px; border-radius: var(--mv3-radius-sm); z-index: 50; }",
    ".mv3-toast[hidden] { display: none; }",
    ".mv3-audit-val { font-size: 24px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--mv3-heading); line-height: 1.15; margin: 2px 0; }",
    ".mv3-audit-val.is-bad { color: var(--mv3-danger-ink); }",
    ".mv3-detail-cards { display: none; flex-direction: column; gap: 8px; }",
    ".mv3-m-row { background: var(--mv3-surface); border-radius: var(--mv3-radius); padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }",
    ".mv3-m-top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }",
    ".mv3-m-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 10px; font-size: 12px; color: var(--mv3-ink); font-variant-numeric: tabular-nums; }",
    "@media (max-width: 960px) {",
    "  .mv3-shell { grid-template-columns: 1fr; }",
    "  .mv3-sidebar { position: static; min-height: auto; padding: 12px 14px; gap: 10px; border-bottom: 1px solid var(--mv3-hairline); }",
    "  .mv3-nav { flex-direction: row; flex-wrap: wrap; gap: 4px; }",
    "  .mv3-nav-btn { width: auto; padding: 7px 10px; min-height: 36px; font-size: 12.5px; }",
    "  .mv3-nav-btn[aria-current='page']::before { left: 8px; right: 8px; top: auto; bottom: 0; width: auto; height: 2px; }",
    "  .mv3-side-meta { display: none; }",
    "  .mv3-main { padding: 16px 16px 28px; }",
    "  .mv3-grid-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }",
    "  .mv3-kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 10px; }",
    "  .mv3-kpi:nth-child(3) { border-left: 0; }",
    "  .mv3-drill-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }",
    "}",
    "@media (max-width: 680px) {",
    "  .mv3-grid-3, .mv3-grid-2, .mv3-ood-grid { grid-template-columns: 1fr; }",
    "  .mv3-nav { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; width: 100%; }",
    "  .mv3-nav-btn { width: 100%; min-width: 0; padding: 6px 8px; font-size: 12px; }",
    "  .mv3-nav-btn > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    "  .mv3-table-desktop { display: none; }",
    "  .mv3-detail-cards { display: flex; }",
    "  .mv3-btn, .mv3-seg-btn, .mv3-nav-btn { min-height: 44px; min-width: 0; }",
    "  .mv3-header-actions { width: 100%; }",
    "  .mv3-seg { width: 100%; max-width: 100%; display: flex; flex-wrap: wrap; gap: 2px; }",
    "  .mv3-seg-btn { flex: 1 1 calc(33.33% - 4px); min-width: 76px; white-space: normal; text-align: center; justify-content: center; padding: 6px 6px; font-size: 12px; line-height: 1.25; }",
    "  .mv3-probe-bar { width: 96px; }",
    "  .mv3-tag { white-space: normal; overflow-wrap: anywhere; max-width: 100%; }",
    "  .mv3-search-clear { width: 44px; height: 44px; }",
    "  .mv3-search-input { min-height: 44px; padding-right: 44px; }",
    "  .mv3-model-name { min-height: 44px; }",
    "  .mv3-canvas-el { height: 270px; }",
    "  .mv3-drill-grid { grid-template-columns: 1fr; }",
    "}",
    "@media (max-width: 420px) {",
    "  .mv3-main { padding: 12px 12px 24px; }",
    "  .mv3-sidebar { padding: 10px 12px; }",
    "  .mv3-header-copy { flex-basis: 100%; }",
    "  .mv3-kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 10px 2px; }",
    "  .mv3-kpi { padding: 2px 10px; }",
    "  .mv3-kpi-val { font-size: 17px; }",
    "  .mv3-kpi-note { font-size: 11px; }",
    "  .mv3-h1 { font-size: 18px; }",
    "  .mv3-m-stats { grid-template-columns: 1fr; }",
    "  .mv3-strip { padding: 10px 12px; }",
    "  .mv3-probe-details summary { font-size: 11.5px; }",
    "}",
    "@media (prefers-reduced-motion: reduce) {",
    "  .mv3-root *, .mv3-root *::before, .mv3-root *::after { transition-duration: 0.001ms !important; animation-duration: 0.001ms !important; }",
    "}",
    "@media (forced-colors: active) {",
    "  .mv3-btn, .mv3-nav-btn, .mv3-seg-btn, .mv3-heat-cell-btn, .mv3-panel, .mv3-strip, .mv3-kpi-strip { border: 1px solid CanvasText; }",
    "  .mv3-nav-btn[aria-current='page'], .mv3-seg-btn[aria-pressed='true'], .mv3-seg-btn[aria-selected='true'] { background: Highlight; color: HighlightText; }",
    "  .mv3-root :focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }",
    "}"
  ].join("\n");

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS_TEXT;
    (document.head || document.documentElement).appendChild(style);
  }

  function esc(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isNum(v) {
    return typeof v === "number" && isFinite(v);
  }

  function fmtNum(v, digits) {
    if (!isNum(v)) return "—";
    return Number(v).toFixed(digits == null ? 1 : digits);
  }

  function fmtInt(v) {
    if (!isNum(v)) return "—";
    return Math.round(v).toLocaleString("en-US");
  }

  function fmtTokens(v) {
    if (!isNum(v)) return "—";
    if (v >= 1000000) return (v / 1000000).toFixed(2) + "M";
    if (v >= 1000) return (v / 1000).toFixed(v >= 10000 ? 1 : 2) + "k";
    return String(Math.round(v));
  }

  function fmtMs(v) {
    if (!isNum(v)) return "—";
    if (v >= 1000) return (v / 1000).toFixed(2) + "s";
    return Math.round(v) + "ms";
  }

  function fmtPct(v) {
    if (!isNum(v)) return "—";
    var p = v <= 1 && v >= 0 ? v * 100 : v;
    return p.toFixed(1) + "%";
  }

  function canonGameId(id) {
    if (!id) return "";
    return String(id).toLowerCase().replace(/-/g, "_");
  }

  function gameLabel(id, obj) {
    var k = canonGameId(id);
    if (obj && obj.title_zh) return obj.title_zh;
    if (GAME_META[k]) return GAME_META[k].zh;
    return id || "—";
  }

  function gameShortLabel(id, obj) {
    var k = canonGameId(id);
    if (GAME_META[k]) return GAME_META[k].zh;
    if (obj && obj.title_zh) return String(obj.title_zh).slice(0, 8);
    return id || "—";
  }

  function gameCat(id, obj) {
    var k = canonGameId(id);
    if (obj && obj.category_zh) return obj.category_zh;
    if (GAME_META[k]) return GAME_META[k].cat;
    return (obj && obj.category) || "核心评测";
  }

  function harnessLabel(id) {
    var k = String(id || "").toLowerCase().replace(/-/g, "_");
    if (k === "plan_execute") k = "plan_exec";
    return HARNESS_META[k] ? HARNESS_META[k].zh : (id || "—");
  }

  function harnessFull(id) {
    var k = String(id || "").toLowerCase().replace(/-/g, "_");
    if (k === "plan_execute") k = "plan_exec";
    return HARNESS_META[k] ? HARNESS_META[k].full : "";
  }

  function scrubText(text) {
    if (text == null) return "";
    return String(text)
      .replace(/\/(Users|Volumes)\/[^\s"'<>)]+/g, "[redacted]");
  }

  function getCssVar(el, name, fallback) {
    if (!el || typeof window.getComputedStyle !== "function") return fallback;
    var val = window.getComputedStyle(el).getPropertyValue(name);
    return val ? val.trim() : fallback;
  }

  function normalizeData(raw) {
    if (!raw || typeof raw !== "object") return null;

    var core6 = Array.isArray(raw.core6_games) ? raw.core6_games.map(function (g, idx) {
      if (typeof g === "string") {
        return { game_id: g, slot: idx + 1, rule_semver: "3.0.0", obs_tier: "tier0_official", score_mode: "node_authoritative", decision_quantum_ticks: 1 };
      }
      return g;
    }) : [];

    var board = Array.isArray(raw.official_main_board) ? raw.official_main_board.map(function (row, idx) {
      var rating = isNum(row.rating) ? row.rating : (isNum(row.mu) ? row.mu : null);
      var rd = isNum(row.rd) ? row.rd : (isNum(row.phi) ? row.phi : null);
      var winRate = isNum(row.win_rate) ? row.win_rate : null;
      var scoreNorm = isNum(row.avg_score_norm) ? row.avg_score_norm : (isNum(row.score_norm) ? row.score_norm : null);
      var passed = isNum(row.compliance_probes_passed) ? row.compliance_probes_passed : (isNum(row.probes_passed) ? row.probes_passed : null);
      var totalProbes = isNum(row.compliance_probes_total) ? row.compliance_probes_total : 3;
      return Object.assign({}, row, {
        rank: isNum(row.rank) ? row.rank : idx + 1,
        model_id: scrubText(row.model_id || row.model || "Unknown"),
        provider: scrubText(row.provider || ""),
        rating: rating,
        rd: rd,
        win_rate: winRate,
        avg_score_norm: scoreNorm,
        compliance_probes_passed: passed,
        compliance_probes_total: totalProbes,
        verified: Boolean(row.verified === true && (rd == null || rd <= 55) && passed === totalProbes && row.obs_tier !== "byok_community")
      });
    }) : [];

    var verifiedCount = isNum(raw.verified_models_count)
      ? raw.verified_models_count
      : (isNum(raw.verified_models) ? raw.verified_models : board.filter(function (r) { return r.verified; }).length);

    var hmRaw = raw.harness_matrix || {};
    var hmCells = Array.isArray(hmRaw.cells) ? hmRaw.cells : [];
    var hmGames = Array.isArray(hmRaw.games) && hmRaw.games.length
      ? hmRaw.games
      : (core6.length ? core6.map(function (g) { return g.game_id; }) : unique(hmCells.map(function (c) { return c.game_id; })));
    var hmHarnesses = Array.isArray(hmRaw.harnesses) && hmRaw.harnesses.length
      ? hmRaw.harnesses
      : unique(hmCells.map(function (c) { return c.harness; }));
    var hmAnchors = Array.isArray(hmRaw.anchors) && hmRaw.anchors.length
      ? hmRaw.anchors
      : unique(hmCells.map(function (c) { return c.model_id; }));

    var paretoRaw = raw.pareto_3d || {};
    var paretoPoints = Array.isArray(paretoRaw.points) ? paretoRaw.points : [];
    var frontierSet = {};
    if (Array.isArray(paretoRaw.frontier)) {
      paretoRaw.frontier.forEach(function (f) {
        var key = typeof f === "string" ? f : (f.model_id || "");
        if (key) frontierSet[key] = true;
      });
    }
    var normalizedPoints = paretoPoints.map(function (p) {
      var id = scrubText(p.model_id || "");
      return {
        model_id: id,
        lockstep_elo: isNum(p.lockstep_elo) ? p.lockstep_elo : (isNum(p.rating) ? p.rating : (isNum(p.elo) ? p.elo : null)),
        iso_token_efficiency: isNum(p.iso_token_efficiency) ? p.iso_token_efficiency : null,
        wall_clock_viability: isNum(p.wall_clock_viability) ? p.wall_clock_viability : null,
        avg_tokens_per_match: isNum(p.avg_tokens_per_match) ? p.avg_tokens_per_match : null,
        avg_wall_ms: isNum(p.avg_wall_ms) ? p.avg_wall_ms : null,
        rd: isNum(p.rd) ? p.rd : null,
        verified: Boolean(p.verified),
        pareto_optimal: Boolean(p.pareto_optimal || frontierSet[id])
      };
    }).filter(function (p) {
      return p.model_id && (isNum(p.lockstep_elo) || isNum(p.iso_token_efficiency) || isNum(p.wall_clock_viability));
    });

    var audit = raw.contamination_audit || {};
    return {
      schema: raw.schema || "motionarena.v3_leaderboard.v1",
      generated_at: raw.generated_at || null,
      core6_games: core6,
      probe3_decision: raw.probe3_decision || null,
      official_main_board: board,
      verified_models_count: verifiedCount,
      ood5_sub_board: raw.ood5_sub_board || { games: [], entries: [], isolated_from_core6: true },
      harness_matrix: {
        games: hmGames,
        harnesses: hmHarnesses,
        anchors: hmAnchors,
        total_cells: isNum(hmRaw.total_cells) ? hmRaw.total_cells : hmCells.length,
        cells: hmCells
      },
      pareto_3d: {
        axes: paretoRaw.axes || ["lockstep_elo", "iso_token_efficiency", "wall_clock_viability"],
        points: normalizedPoints,
        frontier: Array.isArray(paretoRaw.frontier) ? paretoRaw.frontier : normalizedPoints.filter(function (p) { return p.pareto_optimal; })
      },
      byok_community_ladder: raw.byok_community_ladder || { track: "byok_community", iq_eligible: false, entries: [] },
      iq_radar_official_only: raw.iq_radar_official_only || { track: "official_only", byok_included: 0, entries: [] },
      compliance_summary: raw.compliance_summary || null,
      pulse_summary: raw.pulse_summary || null,
      contamination_audit: {
        cross_obs_tier: isNum(audit.cross_obs_tier) ? audit.cross_obs_tier : 0,
        cross_rule_semver: isNum(audit.cross_rule_semver) ? audit.cross_rule_semver : 0,
        byok_in_official: isNum(audit.byok_in_official) ? audit.byok_in_official : 0,
        byok_in_iq_radar: isNum(audit.byok_in_iq_radar) ? audit.byok_in_iq_radar : 0,
        ood5_in_core6: isNum(audit.ood5_in_core6) ? audit.ood5_in_core6 : 0,
        ocr_games_in_core6: isNum(audit.ocr_games_in_core6) ? audit.ocr_games_in_core6 : 0,
        privacy_clean: audit.privacy_clean !== false,
        forbidden_nicknames_found: isNum(audit.forbidden_nicknames_found) ? audit.forbidden_nicknames_found : 0
      },
      total_live_calls: isNum(raw.total_live_calls) ? raw.total_live_calls : null,
      total_tokens: isNum(raw.total_tokens) ? raw.total_tokens : null,
      total_usd_est: isNum(raw.total_usd_est) ? raw.total_usd_est : null
    };
  }

  function unique(arr) {
    var seen = {};
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var v = arr[i];
      if (v != null && v !== "" && !seen[v]) {
        seen[v] = true;
        out.push(v);
      }
    }
    return out;
  }

  function totalContamination(audit) {
    if (!audit) return 0;
    return (audit.cross_obs_tier || 0)
      + (audit.cross_rule_semver || 0)
      + (audit.byok_in_official || 0)
      + (audit.byok_in_iq_radar || 0)
      + (audit.ood5_in_core6 || 0)
      + (audit.ocr_games_in_core6 || 0)
      + (audit.forbidden_nicknames_found || 0);
  }

  function getGameScore(row, gameId) {
    if (!row || !row.per_game_scores) return null;
    var map = row.per_game_scores;
    var entry = map[gameId];
    if (entry == null) {
      var norm = canonGameId(gameId);
      var keys = Object.keys(map);
      for (var i = 0; i < keys.length; i++) {
        if (canonGameId(keys[i]) === norm) {
          entry = map[keys[i]];
          break;
        }
      }
    }
    if (isNum(entry)) return { score_norm: entry, matches: null };
    if (entry && typeof entry === "object") {
      return {
        score_norm: isNum(entry.score_norm) ? entry.score_norm : (isNum(entry.avg_score) ? entry.avg_score : (isNum(entry.score) ? entry.score : null)),
        matches: isNum(entry.matches) ? entry.matches : (isNum(entry.count) ? entry.count : null),
        avg_tokens: isNum(entry.avg_tokens) ? entry.avg_tokens : null
      };
    }
    return null;
  }

  function extractGameIdsForFilter(data) {
    if (data && data.core6_games.length) {
      return data.core6_games.map(function (g) { return g.game_id; });
    }
    return [];
  }

  function createController() {
    var container = null;
    var rootEl = null;
    var options = {};
    var data = null;
    var loading = false;
    var loadError = null;
    var resizeObserver = null;
    var paretoCanvasState = null;
    var toastTimer = null;
    var lastPointer = { x: -9999, y: -9999 };
    var keyListener = null;

    var state = {
      activeTab: "core6",
      theme: "light",
      search: "",
      selectedGame: "all",
      verifiedOnly: false,
      sortBy: "rank",
      sortDir: "asc",
      expandedModel: null,
      selectedAnchor: "all",
      harnessMetric: "score_norm",
      selectedCellKey: null,
      projection: "elo_token",
      paretoOnly: false,
      showLabels: true,
      selectedParetoModel: null,
      trackView: "both"
    };

    function showToast(msg) {
      if (!rootEl) return;
      var t = rootEl.querySelector(".mv3-toast");
      if (!t) return;
      t.textContent = msg;
      t.hidden = false;
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        if (t) t.hidden = true;
      }, 2200);
    }

    function exportCurrentViewJson() {
      if (!data) {
        showToast("当前暂无可导出的实测数据");
        return;
      }
      var payload = {};
      if (state.activeTab === "core6") payload = { core6_games: data.core6_games, probe3_decision: data.probe3_decision, official_main_board: getFilteredBoard() };
      else if (state.activeTab === "ood5") payload = data.ood5_sub_board;
      else if (state.activeTab === "harness") payload = data.harness_matrix;
      else if (state.activeTab === "pareto") payload = data.pareto_3d;
      else if (state.activeTab === "tracks") payload = { iq_radar_official_only: data.iq_radar_official_only, byok_community_ladder: data.byok_community_ladder };
      else payload = { contamination_audit: data.contamination_audit, pulse_summary: data.pulse_summary, compliance_summary: data.compliance_summary };

      var jsonStr = JSON.stringify({ exported_at: new Date().toISOString(), view: state.activeTab, data: payload }, null, 2);
      try {
        var blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "motionarena-v3-" + state.activeTab + ".json";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        showToast("已导出 " + state.activeTab + " 视图 JSON 快照");
      } catch (err) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(jsonStr).then(function () {
            showToast("已复制当前视图 JSON 到剪贴板");
          }).catch(function () {
            showToast("浏览器阻止了本地导出");
          });
        } else {
          showToast("当前环境不支持文件导出");
        }
      }
    }

    function getFilteredBoard() {
      if (!data) return [];
      var q = state.search.trim().toLowerCase();
      var rows = data.official_main_board.filter(function (r) {
        if (state.verifiedOnly && !r.verified) return false;
        if (q) {
          var hay = (r.model_id + " " + (r.provider || "") + " " + (Array.isArray(r.source_channels) ? r.source_channels.join(" ") : "")).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      var dir = state.sortDir === "asc" ? 1 : -1;
      rows.sort(function (a, b) {
        if (state.sortBy === "rank" && state.selectedGame === "all") {
          return (a.rank || 999) - (b.rank || 999);
        }
        var va, vb;
        if (state.selectedGame !== "all" && (state.sortBy === "rating" || state.sortBy === "rank")) {
          var ga = getGameScore(a, state.selectedGame);
          var gb = getGameScore(b, state.selectedGame);
          va = ga && isNum(ga.score_norm) ? ga.score_norm : -1e9;
          vb = gb && isNum(gb.score_norm) ? gb.score_norm : -1e9;
          return (va === vb ? (a.rank || 0) - (b.rank || 0) : (va > vb ? -1 : 1));
        } else if (state.sortBy === "rd") {
          va = isNum(a.rd) ? a.rd : 1e9;
          vb = isNum(b.rd) ? b.rd : 1e9;
        } else if (state.sortBy === "win_rate") {
          va = isNum(a.win_rate) ? a.win_rate : (isNum(a.avg_score_norm) ? a.avg_score_norm / 100 : -1e9);
          vb = isNum(b.win_rate) ? b.win_rate : (isNum(b.avg_score_norm) ? b.avg_score_norm / 100 : -1e9);
        } else if (state.sortBy === "iso_token_efficiency") {
          va = isNum(a.iso_token_efficiency) ? a.iso_token_efficiency : -1e9;
          vb = isNum(b.iso_token_efficiency) ? b.iso_token_efficiency : -1e9;
        } else if (state.sortBy === "avg_wall_ms") {
          va = isNum(a.avg_wall_ms) ? a.avg_wall_ms : 1e9;
          vb = isNum(b.avg_wall_ms) ? b.avg_wall_ms : 1e9;
        } else {
          va = isNum(a.rating) ? a.rating : -1e9;
          vb = isNum(b.rating) ? b.rating : -1e9;
        }
        if (va === vb) return (a.rank || 0) - (b.rank || 0);
        return (va > vb ? 1 : -1) * dir;
      });
      return rows;
    }

    function renderSidebar() {
      var contam = data ? totalContamination(data.contamination_audit) : null;
      var navCounts = {
        core6: data ? String(data.verified_models_count) : "—",
        ood5: data && data.ood5_sub_board && Array.isArray(data.ood5_sub_board.games) ? String(data.ood5_sub_board.games.length) : "—",
        harness: data ? String(data.harness_matrix.total_cells) : "—",
        pareto: data ? String(data.pareto_3d.frontier.length) : "—",
        tracks: data ? String((data.byok_community_ladder.entries || []).length) : "—",
        audit: contam == null ? "—" : (contam === 0 ? "0" : String(contam))
      };
      var html = [
        '<aside class="mv3-sidebar" aria-label="评测工作台导航">',
        '  <div class="mv3-brand">',
        '    <p class="mv3-brand-title">MotionArena v3</p>',
        '    <p class="mv3-brand-sub">Core-6 · Harness · Pareto</p>',
        '  </div>',
        '  <div class="mv3-search-wrap">',
        '    <label class="mv3-sr" for="mv3-search-input">检索模型或游戏</label>',
        '    <svg class="mv3-search-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14" stroke-linecap="round"/></svg>',
        '    <input id="mv3-search-input" class="mv3-search-input" type="search" autocomplete="off" aria-label="检索模型或游戏" placeholder="检索模型 / 游戏 (/)" value="' + esc(state.search) + '">',
        state.search ? '    <button type="button" class="mv3-search-clear" data-action="clear-search" aria-label="清空检索">×</button>' : "",
        '  </div>',
        '  <nav class="mv3-nav" aria-label="评测视图">'
      ];
      TABS.forEach(function (t) {
        var active = state.activeTab === t.id;
        html.push(
          '    <button type="button" class="mv3-nav-btn" data-tab="' + t.id + '"' + (active ? ' aria-current="page"' : "") + '>' +
          '<span>' + esc(t.label) + '</span>' +
          '<span class="mv3-nav-count">' + esc(navCounts[t.id]) + '</span>' +
          '</button>'
        );
      });
      html.push(
        '  </nav>',
        '  <div class="mv3-side-meta">',
        '    <div class="mv3-side-kv"><span>规则版本</span><strong>' + esc(data && data.core6_games[0] ? data.core6_games[0].rule_semver : "3.0.0") + '</strong></div>',
        '    <div class="mv3-side-kv"><span>实时调用</span><strong>' + esc(data ? fmtInt(data.total_live_calls) : "—") + '</strong></div>',
        '    <div class="mv3-side-kv"><span>累计 Token</span><strong>' + esc(data ? fmtTokens(data.total_tokens) : "—") + '</strong></div>',
        '    <div class="mv3-side-kv"><span>估算成本</span><strong>' + esc(data && isNum(data.total_usd_est) ? "$" + data.total_usd_est.toFixed(3) : "—") + '</strong></div>',
        '    <div class="mv3-side-kv"><span>污染计次</span><strong>' + esc(contam == null ? "待审" : String(contam) + " 项") + '</strong></div>',
        data && data.generated_at ? '    <div style="font-size:11px;margin-top:2px;">更新 ' + esc(String(data.generated_at).replace("T", " ").slice(0, 16)) + '</div>' : "",
        '  </div>',
        '</aside>'
      );
      return html.join("\n");
    }

    function renderHeader() {
      var activeMeta = TABS.filter(function (t) { return t.id === state.activeTab; })[0] || TABS[0];
      var nextThemeLabel = state.theme === "dark" ? "浅色" : "深色";
      return [
        '<header class="mv3-header">',
        '  <div class="mv3-header-copy">',
        '    <h1 class="mv3-h1">' + esc(activeMeta.label) + '</h1>',
        '    <p class="mv3-sub">' + esc(activeMeta.desc) + '</p>',
        '  </div>',
        '  <div class="mv3-header-actions">',
        '    <button type="button" class="mv3-btn mv3-btn-ghost" data-action="toggle-theme" aria-label="切换浅色或深色主题">' +
          '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">' +
          (state.theme === "dark"
            ? '<circle cx="8" cy="8" r="3"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4" stroke-linecap="round"/>'
            : '<path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.8 5.8 0 1 0 6.8 6.8Z" stroke-linejoin="round"/>') +
          '</svg>' + nextThemeLabel + '</button>',
        '    <button type="button" class="mv3-btn mv3-btn-primary" data-action="export-json">导出快照</button>',
        '  </div>',
        '</header>'
      ].join("\n");
    }

    function renderKpiStrip() {
      var contam = data ? totalContamination(data.contamination_audit) : null;
      var ocrCount = data ? (data.contamination_audit.ocr_games_in_core6 || 0) : 0;
      var coreCount = data ? data.core6_games.length : 0;
      var cells = data ? data.harness_matrix.total_cells : 0;
      var anchors = data ? data.harness_matrix.anchors.length : 0;
      var harnesses = data ? data.harness_matrix.harnesses.length : 0;
      return [
        '<section class="mv3-kpi-strip" aria-label="关键评测指标">',
        '  <div class="mv3-kpi">',
        '    <p class="mv3-kpi-label">已核验官方模型</p>',
        '    <p class="mv3-kpi-val">' + esc(data ? String(data.verified_models_count) : "—") + '</p>',
        '    <p class="mv3-kpi-note">' + (data ? "共 " + data.official_main_board.length + " 模型 · RD ≤ 55" : "等待实测数据") + '</p>',
        '  </div>',
        '  <div class="mv3-kpi">',
        '    <p class="mv3-kpi-label">Core-6 固定盘</p>',
        '    <p class="mv3-kpi-val">' + esc(data ? String(coreCount) + " 款" : "—") + '</p>',
        '    <p class="mv3-kpi-note">' + (data ? ocrCount + " OCR · Iso-APM 12t" : "六维正交题库") + '</p>',
        '  </div>',
        '  <div class="mv3-kpi">',
        '    <p class="mv3-kpi-label">Harness 矩阵格</p>',
        '    <p class="mv3-kpi-val">' + esc(data ? String(cells) : "—") + '</p>',
        '    <p class="mv3-kpi-note">' + (data ? harnesses + " 范式 × " + anchors + " 锚点" : "6 游戏 × 6 范式") + '</p>',
        '  </div>',
        '  <div class="mv3-kpi">',
        '    <p class="mv3-kpi-label">污染审计计数</p>',
        '    <p class="mv3-kpi-val" style="' + (contam > 0 ? "color:var(--mv3-danger-ink);" : "") + '">' + esc(contam == null ? "—" : String(contam)) + '</p>',
        '    <p class="mv3-kpi-note">' + (contam === 0 ? "跨层 / 版本 / BYOK 零污染" : (contam > 0 ? "发现异常混入" : "等待审计报告")) + '</p>',
        '  </div>',
        '</section>'
      ].join("\n");
    }

    function renderEmptyOrLoading() {
      if (loading) {
        return '<section class="mv3-empty" role="status"><p class="mv3-empty-title">正在读取实测评测榜单</p><p class="mv3-empty-desc">仅加载经过审计的官方实时数据；加载完成前不展示占位分数。</p></section>';
      }
      if (loadError) {
        return '<section class="mv3-empty" role="alert"><p class="mv3-empty-title">无法加载评测数据</p><p class="mv3-empty-desc">' + esc(scrubText(loadError)) + '。请确认数据脚本已生成或通过 HTTP 接口提供 /api/v3/bench/leaderboard。</p></section>';
      }
      return '<section class="mv3-empty" role="status"><p class="mv3-empty-title">等待实测数据注入</p><p class="mv3-empty-desc">未检测到 v3 评测数据包。本工作台严格禁止内置模拟或占位分数，实测汇总落盘后将自动渲染 Core-6 主榜、OOD-5 盲测、6×6 Harness 矩阵与三维帕累托。</p></section>';
    }

    function renderProbe3Strip() {
      var p = data && data.probe3_decision;
      if (!p || p.available === false || (!p.slot3_game_id && String(p.status || "").toLowerCase() === "pending")) {
        return '<section class="mv3-strip" aria-label="Probe 3 决策状态"><div class="mv3-probe-row"><div class="mv3-probe-head"><span class="mv3-probe-title">Probe 3 · Slot #3 席位校准</span><span class="mv3-tag mv3-tag-neutral">等待实测回执</span></div><span class="mv3-note">阈值 80,000 Token/局 · WAKR 达标即入 Slot #3，否则切换 rails / caravan</span></div></section>';
      }
      var threshold = isNum(p.threshold_tokens) ? p.threshold_tokens : 80000;
      var avgTokens = isNum(p.avg_tokens_per_match) ? p.avg_tokens_per_match : (isNum(p.projected_180s_avg_tokens) ? p.projected_180s_avg_tokens : null);
      var pct = avgTokens != null ? Math.min(100, Math.round((avgTokens / threshold) * 100)) : 0;
      var isOver = avgTokens != null && avgTokens > threshold;
      var slot3 = p.slot3_game_id || "—";
      var decisionText = p.decision || (isOver ? "移至特别展映" : "保留 Slot #3");
      var anchors = Array.isArray(p.anchor_results) ? p.anchor_results : (p.anchor_results && typeof p.anchor_results === "object"
        ? Object.keys(p.anchor_results).map(function (k) { return Object.assign({ model_id: k }, p.anchor_results[k]); })
        : []);

      var detailHtml = "";
      if (anchors.length) {
        detailHtml = '<details class="mv3-probe-details"><summary>查看 3 锚点校准明细（实测 6 步 vs 外推 180s q=12）</summary><div class="mv3-table-wrap" style="margin-top:8px;"><table class="mv3-table"><thead><tr><th>锚点模型</th><th class="is-num">外推 180s (1P)</th><th class="is-num">实测 6 步均耗</th><th class="is-num">单步 Token</th><th class="is-num">均分</th><th class="is-num">均延迟</th><th class="is-num">局数</th></tr></thead><tbody>' +
          anchors.map(function (a) {
            return '<tr><td style="font-weight:500;color:var(--mv3-heading);">' + esc(scrubText(a.model_id || a.model || "—")) + '</td>' +
              '<td class="is-num">' + fmtInt(a.projected_180s_tokens_q12_single != null ? a.projected_180s_tokens_q12_single : (a.avg_tokens_per_match != null ? a.avg_tokens_per_match : a.avg_tokens)) + '</td>' +
              '<td class="is-num">' + fmtInt(a.measured_avg_tokens_per_episode_6step) + '</td>' +
              '<td class="is-num">' + fmtInt(a.measured_avg_tokens_per_step != null ? a.measured_avg_tokens_per_step : a.per_step_tokens) + '</td>' +
              '<td class="is-num">' + fmtNum(a.avg_score_norm != null ? a.avg_score_norm : (a.avg_score != null ? a.avg_score : a.score_norm), 1) + '</td>' +
              '<td class="is-num">' + fmtMs(a.avg_latency_ms) + '</td>' +
              '<td class="is-num">' + fmtInt(a.episodes != null ? a.episodes : a.matches) + '</td></tr>';
          }).join("") +
          '</tbody></table></div></details>';
      }

      return [
        '<section class="mv3-strip" aria-label="Probe 3 Slot #3 决策">',
        '  <div class="mv3-probe-row">',
        '    <div class="mv3-probe-head">',
        '      <span class="mv3-probe-title">Probe 3 · Slot #3 → ' + esc(gameShortLabel(slot3)) + ' (<span class="mv3-mono">' + esc(slot3) + '</span>)</span>',
        '      <span class="mv3-tag ' + (isOver ? "mv3-tag-warn" : "mv3-tag-verified") + '">' + esc(isOver ? "WAKR 转展映 · 启用 " + gameShortLabel(slot3) : scrubText(decisionText)) + '</span>',
        '    </div>',
        '    <div class="mv3-probe-metrics">',
        '      <span>外推 180s <strong>' + fmtInt(avgTokens) + '</strong> / ' + fmtInt(threshold) + '</span>',
        '      <span class="mv3-probe-bar" aria-hidden="true"><span class="mv3-probe-bar-fill' + (isOver ? " is-over" : "") + '" style="width:' + pct + '%;"></span></span>',
        isNum(p.per_step_tokens) ? '      <span>实测单步 ' + fmtNum(p.per_step_tokens, 1) + 't</span>' : "",
        isNum(p.step_count) ? '      <span>q=12 步数 ' + fmtInt(p.step_count) + '</span>' : "",
        isNum(p.score_spread) ? '      <span>区分度 Δ' + fmtNum(p.score_spread, 1) + '</span>' : "",
        '    </div>',
        '  </div>',
        detailHtml,
        '</section>'
      ].join("\n");
    }

    function renderSortBtn(key, label) {
      var active = state.sortBy === key;
      var arrow = active ? (state.sortDir === "asc" ? "↑" : "↓") : "";
      return '<button type="button" class="mv3-sort-btn' + (active ? " is-active" : "") + '" data-sort="' + key + '">' + esc(label) + (arrow ? ' <span aria-hidden="true">' + arrow + '</span>' : "") + '</button>';
    }

    function renderCore6View() {
      var gameIds = extractGameIdsForFilter(data);
      var rows = getFilteredBoard();

      var filterBar = [
        '<div class="mv3-toolbar">',
        '  <div class="mv3-seg" role="group" aria-label="按游戏筛选">',
        '    <button type="button" class="mv3-seg-btn" data-game="all" aria-pressed="' + (state.selectedGame === "all") + '">综合</button>'
      ];
      gameIds.forEach(function (gid) {
        var meta = data.core6_games.filter(function (g) { return g.game_id === gid; })[0];
        filterBar.push('    <button type="button" class="mv3-seg-btn" data-game="' + esc(gid) + '" aria-pressed="' + (state.selectedGame === gid) + '">' + esc(gameShortLabel(gid, meta)) + '</button>');
      });
      filterBar.push(
        '  </div>',
        '  <button type="button" class="mv3-btn' + (state.verifiedOnly ? " mv3-btn-active" : "") + '" data-action="toggle-verified" aria-pressed="' + state.verifiedOnly + '">' +
          (state.verifiedOnly ? "已筛选：仅 Verified (RD≤55)" : "仅看 Verified (RD≤55)") +
        '</button>',
        '</div>'
      );

      var tableHtml;
      if (!rows.length) {
        tableHtml = '<div class="mv3-empty"><p class="mv3-empty-title">没有匹配的官方评测记录</p><p class="mv3-empty-desc">尝试清空侧栏检索词或关闭“仅看 Verified”筛选。</p></div>';
      } else {
        var bodyRows = [];
        var mobileRows = [];
        rows.forEach(function (r, idx) {
          var rankNum = idx + 1;
          var expanded = state.expandedModel === r.model_id;
          var rdPct = isNum(r.rd) ? Math.max(8, Math.min(100, Math.round((1 - Math.min(r.rd, 150) / 150) * 100))) : 0;
          var focusScore = state.selectedGame !== "all" ? getGameScore(r, state.selectedGame) : null;
          var wlText = isNum(r.wins) || isNum(r.losses)
            ? (fmtInt(r.wins) + "-" + fmtInt(r.draws || 0) + "-" + fmtInt(r.losses))
            : "—";
          var probesOk = isNum(r.compliance_probes_passed) && r.compliance_probes_passed >= (r.compliance_probes_total || 3);
          var hasRot = isNum(r.multi_seat_rotation_matches) && r.multi_seat_rotation_matches > 0;
          var rtQuantum = data.core6_games.some(function (g) { return g.decision_quantum_ticks === 12; });

          bodyRows.push(
            '<tr class="mv3-row-btn' + (expanded ? " is-expanded" : "") + '" data-expand-model="' + esc(r.model_id) + '">' +
            '  <td class="mv3-num" style="width:42px;color:var(--mv3-muted);">' + rankNum + '</td>' +
            '  <td><div class="mv3-model-cell">' +
              '<button type="button" class="mv3-model-name" data-expand-model="' + esc(r.model_id) + '" aria-expanded="' + expanded + '">' +
              '<span>' + esc(r.model_id) + '</span>' +
              (r.pareto_optimal ? '<span class="mv3-tag mv3-tag-solid" style="padding:1px 5px;font-size:11px;">Pareto</span>' : "") +
              '</button>' +
              '<div class="mv3-model-meta">' +
              (r.provider ? '<span>' + esc(r.provider) + '</span>' : "") +
              (r.verified ? '<span class="mv3-tag mv3-tag-verified" style="padding:1px 6px;font-size:11px;">Verified</span>' : '<span class="mv3-tag mv3-tag-warn" style="padding:1px 6px;font-size:11px;">暂定</span>') +
              '</div></div></td>' +
            '  <td class="is-num">' +
              '<div><span class="mv3-rating-main">' + (focusScore ? fmtNum(focusScore.score_norm, 1) : fmtNum(r.rating, 1)) + '</span>' +
              '<span class="mv3-rating-rd">' + (focusScore ? "分" : "±" + fmtNum(r.rd, 1)) + '</span></div>' +
              (!focusScore ? '<div class="mv3-rd-track" aria-hidden="true"><div class="mv3-rd-fill' + (isNum(r.rd) && r.rd > 55 ? " is-high" : "") + '" style="width:' + rdPct + '%;"></div></div>' : '<div class="mv3-rating-rd" style="margin:0;">Elo ' + fmtNum(r.rating, 0) + '</div>') +
            '</td>' +
            '  <td class="is-num"><div style="color:var(--mv3-heading);font-weight:500;">' + fmtPct(r.win_rate) + '</div><div class="mv3-note">' + esc(wlText) + ' · 净分 ' + fmtNum(r.avg_score_norm, 1) + '</div></td>' +
            '  <td class="is-num"><span class="mv3-tag ' + (probesOk ? "mv3-tag-verified" : "mv3-tag-warn") + '">' + esc((isNum(r.compliance_probes_passed) ? r.compliance_probes_passed : "—") + "/" + (r.compliance_probes_total || 3)) + '</span></td>' +
            '  <td class="is-num"><div style="font-size:12px;">' + (rtQuantum ? "12t Iso-APM" : "回合制") + '</div><div class="mv3-note">' + (hasRot ? "轮换 " + r.multi_seat_rotation_matches + " 局" : "单席位") + '</div></td>' +
            '  <td class="is-num"><div style="color:var(--mv3-heading);font-weight:500;">' + fmtTokens(r.avg_tokens_per_match) + (r.tokens_exact_ratio === 0 ? '<span style="font-size:10.5px;color:var(--mv3-muted);margin-left:3px;">估</span>' : "") + '</div><div class="mv3-note">' + fmtMs(r.avg_wall_ms) + '</div></td>' +
            '</tr>'
          );

          if (expanded) {
            var gameDrill = gameIds.map(function (gid) {
              var gmeta = data.core6_games.filter(function (g) { return g.game_id === gid; })[0];
              var gs = getGameScore(r, gid);
              var sc = gs && isNum(gs.score_norm) ? gs.score_norm : null;
              return '<div class="mv3-drill-item">' +
                '<div class="mv3-drill-k"><span>' + esc(gameLabel(gid, gmeta)) + '</span><span>' + (gs && isNum(gs.matches) ? gs.matches + " 局" : "") + '</span></div>' +
                '<div class="mv3-drill-v">' + (sc != null ? fmtNum(sc, 1) : "—") + '</div>' +
                '<div class="mv3-drill-bar" aria-hidden="true"><span style="width:' + (sc != null ? Math.max(0, Math.min(100, sc)) : 0) + '%;"></span></div>' +
                '</div>';
            }).join("");
            var probeEntry = data.compliance_summary && data.compliance_summary.probes_by_model && data.compliance_summary.probes_by_model[r.model_id];
            var probeLine = "";
            if (probeEntry && probeEntry.probes) {
              var pParts = Object.keys(probeEntry.probes).map(function (pk) {
                var pv = probeEntry.probes[pk];
                var okP = pv && pv.passed === true;
                return '<span class="mv3-tag ' + (okP ? "mv3-tag-verified" : "mv3-tag-danger") + '" style="padding:1px 6px;font-size:11px;">' + esc(pk) + ': ' + (okP ? "PASS" : "FAIL") + '</span>';
              });
              probeLine = '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">' + pParts.join("") + '</div>';
            }
            bodyRows.push(
              '<tr class="mv3-drill-row"><td colspan="7">' +
              '<div class="mv3-drill-grid">' + gameDrill + '</div>' +
              '<div class="mv3-drill-meta">' +
                '<span>obs_tier: <strong>' + esc(r.obs_tier || "tier0_official") + '</strong></span>' +
                '<span>rule_semver: <strong>' + esc(r.rule_semver || "3.0.0") + '</strong></span>' +
                '<span>实测局数: <strong>' + fmtInt(r.matches_played) + '</strong></span>' +
                '<span>实时调用: <strong>' + fmtInt(r.total_live_calls) + '</strong></span>' +
                '<span>Token 口径: <strong>' + (r.tokens_exact_ratio === 1 ? "HTTP 实测" : (r.tokens_exact_ratio === 0 ? "CLI 估算" : "混合")) + '</strong></span>' +
                '<span>Iso-Token 效率: <strong>' + fmtNum(r.iso_token_efficiency, 2) + '</strong></span>' +
                '<span>墙钟可行性: <strong>' + fmtNum(r.wall_clock_viability, 1) + '</strong></span>' +
                '<span>累计 Token: <strong>' + fmtTokens(r.total_tokens) + '</strong></span>' +
                '<span>估算成本: <strong>' + (isNum(r.total_usd_est) ? "$" + r.total_usd_est.toFixed(4) : "—") + '</strong></span>' +
              '</div>' + probeLine + '</td></tr>'
            );
          }

          mobileRows.push(
            '<article class="mv3-m-row">' +
            '  <div class="mv3-m-top">' +
              '<button type="button" class="mv3-model-name" data-expand-model="' + esc(r.model_id) + '" aria-expanded="' + expanded + '">' +
              '<span style="color:var(--mv3-muted);font-weight:500;">#' + rankNum + '</span> ' + esc(r.model_id) + '</button>' +
              '<span class="mv3-tag ' + (r.verified ? "mv3-tag-verified" : "mv3-tag-warn") + '">' + (r.verified ? "Verified" : "暂定") + '</span>' +
            '  </div>' +
            '  <div class="mv3-m-stats">' +
              '<span>Glicko-2 <strong>' + fmtNum(r.rating, 1) + ' ±' + fmtNum(r.rd, 1) + '</strong></span>' +
              '<span>胜率 <strong>' + fmtPct(r.win_rate) + '</strong></span>' +
              '<span>探针 <strong>' + esc((isNum(r.compliance_probes_passed) ? r.compliance_probes_passed : "—") + "/" + (r.compliance_probes_total || 3)) + '</strong></span>' +
              '<span>均耗 <strong>' + fmtTokens(r.avg_tokens_per_match) + ' · ' + fmtMs(r.avg_wall_ms) + '</strong></span>' +
            '  </div>' +
            (expanded ? '<div class="mv3-drill-grid" style="margin-top:6px;margin-bottom:0;">' + gameIds.map(function (gid) {
              var gs = getGameScore(r, gid);
              return '<div class="mv3-drill-k" style="padding:3px 0;border-bottom:1px solid var(--mv3-hairline);"><span>' + esc(gameLabel(gid)) + '</span><strong style="color:var(--mv3-heading);">' + (gs && isNum(gs.score_norm) ? fmtNum(gs.score_norm, 1) : "—") + '</strong></div>';
            }).join("") + '</div>' : "") +
            '</article>'
          );
        });

        tableHtml = [
          '<div class="mv3-table-wrap mv3-table-desktop">',
          '  <table class="mv3-table">',
          '    <thead><tr>',
          '      <th>#</th>',
          '      <th>模型 · 核验</th>',
          '      <th class="is-num">' + renderSortBtn("rating", state.selectedGame === "all" ? "Glicko-2 ± RD" : "单项得分") + '</th>',
          '      <th class="is-num">' + renderSortBtn("win_rate", "胜率 / 净分") + '</th>',
          '      <th class="is-num">Compliance</th>',
          '      <th class="is-num">Iso-APM / 轮换</th>',
          '      <th class="is-num">' + renderSortBtn("avg_wall_ms", "Token / 耗时") + '</th>',
          '    </tr></thead>',
          '    <tbody>' + bodyRows.join("") + '</tbody>',
          '  </table>',
          '</div>',
          '<div class="mv3-detail-cards">' + mobileRows.join("") + '</div>'
        ].join("\n");
      }

      var coreGrid = [
        '<section aria-label="Core-6 正交题库契约">',
        '  <div class="mv3-section-head">',
        '    <h2 class="mv3-h2">Core-6 正交题库契约</h2>',
        '    <p class="mv3-note">全部 0 OCR 确定性判定 · 同一 rule_semver 3.0.0</p>',
        '  </div>',
        '  <div class="mv3-grid-3">',
        data.core6_games.map(function (g, i) {
          var sm = SCORE_MODE_ZH[g.score_mode] || g.score_mode || "权威判定";
          return '<article class="mv3-panel">' +
            '<div class="mv3-panel-head">' +
              '<h3 class="mv3-panel-title">#' + (g.slot || (i + 1)) + ' ' + esc(gameLabel(g.game_id, g)) + '</h3>' +
              '<span class="mv3-tag mv3-tag-neutral">' + esc(g.decision_quantum_ticks === 12 ? "12t 实时" : "回合制") + '</span>' +
            '</div>' +
            '<p class="mv3-note">' + esc(gameCat(g.game_id, g)) + ' · <span class="mv3-mono">' + esc(g.game_id) + '</span></p>' +
            '<div class="mv3-panel-kv">' +
              '<span>' + esc(sm) + '</span>' +
              '<span>' + (g.multi_seat_rotation ? "多席位轮换" : "单人/对称") + '</span>' +
              '<span>v' + esc(g.rule_semver || "3.0.0") + '</span>' +
            '</div>' +
          '</article>';
        }).join(""),
        '  </div>',
        '</section>'
      ].join("\n");

      return [renderProbe3Strip(), filterBar.join("\n"), tableHtml, coreGrid].join("\n");
    }

    function renderOod5View() {
      var ood = data.ood5_sub_board || { games: [], entries: [], isolated_from_core6: true };
      var games = Array.isArray(ood.games) ? ood.games : (Array.isArray(ood.active_slots) ? ood.active_slots : []);
      var entries = Array.isArray(ood.entries) ? ood.entries : [];
      var q = state.search.trim().toLowerCase();
      var filteredGames = q ? games.filter(function (g) {
        return JSON.stringify(g).toLowerCase().indexOf(q) !== -1;
      }) : games;

      var seedFull = String(ood.month_seed || "");
      var seedShort = seedFull.length > 16 ? seedFull.slice(0, 12) + "…" : (seedFull || "未生成");
      var rotMonth = ood.rotation_month || "";

      var headerStrip = [
        '<section class="mv3-strip">',
        '  <div class="mv3-probe-row">',
        '    <div class="mv3-probe-head">',
        '      <span class="mv3-probe-title">月度盲测隔离副榜' + (rotMonth ? " · " + esc(rotMonth) : "") + '</span>',
        '      <span class="mv3-tag mv3-tag-verified">' + (ood.isolated_from_core6 !== false ? "与 Core-6 物理隔离" : "待确认隔离") + '</span>',
        '    </div>',
        '    <div class="mv3-probe-metrics">',
        '      <span>轮换种子 <strong class="mv3-mono" title="' + esc(seedFull) + '">' + esc(seedShort) + '</strong></span>',
        '      <span>重叠 Core-6 <strong>' + esc(String(data.contamination_audit.ood5_in_core6 || 0)) + '</strong></span>',
        ood.pool_stats && isNum(ood.pool_stats.tier_b_reserve_eligible) ? '      <span>保留池 <strong>' + ood.pool_stats.tier_b_reserve_eligible + ' 款</strong></span>' : "",
        '    </div>',
        '  </div>',
        '</section>'
      ].join("\n");

      var slotsHtml;
      if (!filteredGames.length) {
        slotsHtml = '<div class="mv3-empty"><p class="mv3-empty-title">暂无 OOD-5 盲测席位记录</p><p class="mv3-empty-desc">月度脉冲任务执行后将在此展示 5 款脱敏盲测游戏（ood_slot_1..ood_slot_5）。</p></div>';
      } else {
        slotsHtml = '<div class="mv3-ood-grid">' + filteredGames.map(function (g, idx) {
          var isObj = g && typeof g === "object";
          var slotId = isObj ? (g.slot_id || g.ood_slot || g.game_id || ("ood_slot_" + (idx + 1))) : String(g);
          var titleZh = isObj && g.desensitized_title_zh ? g.desensitized_title_zh : "";
          var opaque = isObj ? (g.blind_alias || g.opaque_hash || g.desensitized_id || g.hash_alias || "脱敏别名") : "脱敏槽位";
          var cat = isObj ? (g.category_zh || g.category || g.genre || "Tier-B 保留池") : "Tier-B 盲测";
          var tier = isObj ? (g.obs_tier || "ood_blind_monthly") : "ood_blind_monthly";
          var pool = isObj && g.source_pool ? g.source_pool : "";
          var redacted = isObj && g.dom_redaction && g.dom_redaction.applied;
          var featured = idx === 0 && filteredGames.length === 5;
          return '<article class="mv3-panel' + (featured ? " mv3-ood-featured" : "") + '">' +
            '<div class="mv3-panel-head">' +
              '<h3 class="mv3-panel-title">' + esc(scrubText(titleZh || slotId)) + (featured ? " · 当月主盲测席位" : "") + '</h3>' +
              '<span class="mv3-tag mv3-tag-neutral">' + esc(scrubText(cat)) + '</span>' +
            '</div>' +
            '<p class="mv3-note"><span class="mv3-mono">' + esc(scrubText(slotId)) + '</span> · 标题与 DOM 标签已脱敏' + (redacted ? "（0 OCR · 品牌词已剥离）" : "") + ' · 绝不计入 Core-6。</p>' +
            '<div class="mv3-panel-kv">' +
              '<span>别名 <span class="mv3-mono">' + esc(scrubText(String(opaque).slice(0, 18))) + '</span></span>' +
              '<span>分层 ' + esc(scrubText(tier)) + '</span>' +
              (pool ? '<span>来源池 ' + esc(scrubText(pool)) + '</span>' : "") +
            '</div>' +
          '</article>';
        }).join("") + '</div>';
      }

      var entriesHtml;
      if (!entries.length) {
        entriesHtml = '<section class="mv3-empty"><p class="mv3-empty-title">盲测副榜尚无实时对局分数</p><p class="mv3-empty-desc">OOD-5 槽位已完成轮换脱敏；待实测盲测脚本回写结果后，将在此独立排行且绝不回流 Core-6。</p></section>';
      } else {
        var aggMap = {};
        entries.forEach(function (e) {
          var mid = e.model_id || "Unknown";
          if (!aggMap[mid]) aggMap[mid] = { model_id: mid, scores: [], tokens: 0, wall: [], count: 0 };
          var sc = isNum(e.score_norm) ? e.score_norm : (isNum(e.avg_score_norm) ? e.avg_score_norm : null);
          if (sc != null) aggMap[mid].scores.push(sc);
          aggMap[mid].tokens += isNum(e.tokens_total) ? e.tokens_total : (isNum(e.avg_tokens) ? e.avg_tokens : 0);
          var wl = isNum(e.t_wall_ms) ? e.t_wall_ms : (isNum(e.avg_wall_ms) ? e.avg_wall_ms : null);
          if (wl != null) aggMap[mid].wall.push(wl);
          aggMap[mid].count += 1;
        });
        var aggRows = Object.keys(aggMap).map(function (k) {
          var o = aggMap[k];
          var meanScore = o.scores.length ? o.scores.reduce(function (a, b) { return a + b; }, 0) / o.scores.length : null;
          var meanWall = o.wall.length ? o.wall.reduce(function (a, b) { return a + b; }, 0) / o.wall.length : null;
          return { model_id: o.model_id, meanScore: meanScore, count: o.count, avgTok: o.count ? o.tokens / o.count : null, meanWall: meanWall };
        }).sort(function (a, b) { return (b.meanScore || 0) - (a.meanScore || 0) || (a.meanWall || 1e9) - (b.meanWall || 1e9); });

        entriesHtml = '<section aria-label="OOD-5 盲测模型汇总">' +
          '<div class="mv3-section-head"><h2 class="mv3-h2">盲测实时成绩汇总（' + entries.length + ' 局 · 绝不计入 Core-6）</h2><p class="mv3-note">全部 obs_tier = ood_blind_monthly · 如遇满分饱和则下月轮换更难多步题</p></div>' +
          '<div class="mv3-table-wrap"><table class="mv3-table"><thead><tr><th>#</th><th>模型</th><th class="is-num">盲测均分</th><th class="is-num">槽位局数</th><th class="is-num">均耗 Token</th><th class="is-num">均延迟</th></tr></thead><tbody>' +
          aggRows.map(function (e, i) {
            return '<tr><td class="mv3-num">' + (i + 1) + '</td><td style="font-weight:600;color:var(--mv3-heading);">' + esc(scrubText(e.model_id)) + '</td>' +
              '<td class="is-num">' + fmtNum(e.meanScore, 1) + '</td>' +
              '<td class="is-num">' + fmtInt(e.count) + '</td>' +
              '<td class="is-num">' + fmtTokens(e.avgTok) + '</td>' +
              '<td class="is-num">' + fmtMs(e.meanWall) + '</td></tr>';
          }).join("") + '</tbody></table></div>' +
          '<details class="mv3-strip mv3-probe-details" style="margin-top:10px;"><summary>展开逐局盲测记录（' + entries.length + ' 条）</summary>' +
          '<div class="mv3-table-wrap" style="margin-top:8px;"><table class="mv3-table"><thead><tr><th>槽位</th><th>模型</th><th class="is-num">得分</th><th class="is-num">Token</th><th class="is-num">耗时</th><th>分层</th></tr></thead><tbody>' +
          entries.map(function (e) {
            return '<tr><td class="mv3-mono">' + esc(e.slot_id || e.game_id || "—") + '</td><td style="color:var(--mv3-heading);font-weight:500;">' + esc(scrubText(e.model_id)) + '</td>' +
              '<td class="is-num">' + fmtNum(e.score_norm, 1) + '</td>' +
              '<td class="is-num">' + fmtInt(e.tokens_total) + '</td>' +
              '<td class="is-num">' + fmtMs(e.t_wall_ms) + '</td>' +
              '<td class="mv3-mono" style="font-size:11.5px;color:var(--mv3-muted);">' + esc(e.obs_tier || "ood_blind_monthly") + '</td></tr>';
          }).join("") + '</tbody></table></div></details></section>';
      }

      return [headerStrip, slotsHtml, entriesHtml].join("\n");
    }

    function getFilteredHarnessCells() {
      var cells = data.harness_matrix.cells || [];
      var q = state.search.trim().toLowerCase();
      return cells.filter(function (c) {
        if (state.selectedAnchor !== "all" && c.model_id !== state.selectedAnchor) return false;
        if (q) {
          var hay = (String(c.model_id) + " " + String(c.game_id) + " " + gameLabel(c.game_id) + " " + String(c.harness)).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });
    }

    function heatStyle(norm01) {
      var level = 0;
      if (norm01 >= 0.85) level = 5;
      else if (norm01 >= 0.68) level = 4;
      else if (norm01 >= 0.50) level = 3;
      else if (norm01 >= 0.30) level = 2;
      else if (norm01 > 0.05) level = 1;
      var bg = "var(--mv3-heat-" + level + ")";
      var color = level >= 4 ? "var(--mv3-heat-ink-high)" : "var(--mv3-heading)";
      return "background:" + bg + ";color:" + color + ";";
    }

    function renderHarnessView() {
      var hm = data.harness_matrix;
      var games = hm.games || [];
      var harnesses = hm.harnesses || [];
      var anchors = hm.anchors || [];
      var filteredCells = getFilteredHarnessCells();

      if (!filteredCells.length && !hm.cells.length) {
        return '<section class="mv3-empty"><p class="mv3-empty-title">暂无 6×6 Harness 矩阵实测格</p><p class="mv3-empty-desc">等待跨锚点模型实测记录合入（目标 ≥ 90 实测格，覆盖 6 类游戏 × 5–6 种执行范式）。</p></section>';
      }

      var map = {};
      var allVals = [];
      filteredCells.forEach(function (c) {
        var key = canonGameId(c.game_id) + "::" + String(c.harness).toLowerCase().replace(/-/g, "_");
        if (!map[key]) map[key] = [];
        map[key].push(c);
        var v = state.harnessMetric === "avg_tokens" ? c.avg_tokens : (state.harnessMetric === "avg_wall_ms" ? c.avg_wall_ms : c.score_norm);
        if (isNum(v)) allVals.push(v);
      });
      var minVal = allVals.length ? Math.min.apply(null, allVals) : 0;
      var maxVal = allVals.length ? Math.max.apply(null, allVals) : 100;
      if (state.harnessMetric === "score_norm") {
        minVal = 0;
        maxVal = Math.max(100, maxVal);
      }

      var anchorBar = [
        '<div class="mv3-toolbar">',
        '  <div class="mv3-seg" role="group" aria-label="选择锚点模型">',
        '    <button type="button" class="mv3-seg-btn" data-anchor="all" aria-pressed="' + (state.selectedAnchor === "all") + '">全部锚点 (' + anchors.length + ')</button>'
      ];
      anchors.forEach(function (anc) {
        anchorBar.push('    <button type="button" class="mv3-seg-btn" data-anchor="' + esc(anc) + '" aria-pressed="' + (state.selectedAnchor === anc) + '">' + esc(scrubText(anc)) + '</button>');
      });
      anchorBar.push(
        '  </div>',
        '  <div class="mv3-seg" role="group" aria-label="热力指标">',
        '    <button type="button" class="mv3-seg-btn" data-hmetric="score_norm" aria-pressed="' + (state.harnessMetric === "score_norm") + '">得分</button>',
        '    <button type="button" class="mv3-seg-btn" data-hmetric="avg_tokens" aria-pressed="' + (state.harnessMetric === "avg_tokens") + '">Token</button>',
        '    <button type="button" class="mv3-seg-btn" data-hmetric="avg_wall_ms" aria-pressed="' + (state.harnessMetric === "avg_wall_ms") + '">耗时</button>',
        '  </div>',
        '</div>'
      );

      var selectedInfo = null;
      var tableRows = games.map(function (gid) {
        var rowCells = harnesses.map(function (hid) {
          var key = canonGameId(gid) + "::" + String(hid).toLowerCase().replace(/-/g, "_");
          var list = map[key] || [];
          if (!list.length) {
            return '<td><div class="mv3-heat-cell-btn" style="background:var(--mv3-heat-0);color:var(--mv3-muted);cursor:default;"><span class="mv3-heat-val">—</span></div></td>';
          }
          var avgScore = avgOf(list, "score_norm");
          var avgTok = avgOf(list, "avg_tokens");
          var avgMs = avgOf(list, "avg_wall_ms");
          var metricVal = state.harnessMetric === "avg_tokens" ? avgTok : (state.harnessMetric === "avg_wall_ms" ? avgMs : avgScore);
          var span = maxVal - minVal || 1;
          var norm01 = metricVal == null ? 0 : (state.harnessMetric === "score_norm" ? metricVal / 100 : 1 - (metricVal - minVal) / span);
          var isSel = state.selectedCellKey === key;
          if (isSel) selectedInfo = { gid: gid, hid: hid, list: list };
          var primaryStr = state.harnessMetric === "avg_tokens" ? fmtTokens(avgTok) : (state.harnessMetric === "avg_wall_ms" ? fmtMs(avgMs) : fmtNum(avgScore, 1));
          var subStr = state.harnessMetric === "score_norm" ? (fmtTokens(avgTok) + (list.length > 1 ? " · n=" + list.length : "")) : ("分 " + fmtNum(avgScore, 1));
          return '<td><button type="button" class="mv3-heat-cell-btn' + (isSel ? " is-selected" : "") + '" style="' + heatStyle(Math.max(0, Math.min(1, norm01))) + '" data-hcell="' + esc(key) + '" aria-label="' + esc(gameLabel(gid) + " " + harnessLabel(hid) + " " + primaryStr) + '">' +
            '<span class="mv3-heat-val">' + esc(primaryStr) + '</span>' +
            '<span class="mv3-heat-sub">' + esc(subStr) + '</span>' +
            '</button></td>';
        }).join("");
        return '<tr><th scope="row" class="mv3-heat-rowh">' + esc(gameShortLabel(gid)) + '<div style="font-size:11px;font-weight:400;color:var(--mv3-muted);" class="mv3-mono">' + esc(gid) + '</div></th>' + rowCells + '</tr>';
      }).join("");

      var inspectorHtml = "";
      if (selectedInfo) {
        inspectorHtml = '<section class="mv3-strip" aria-live="polite">' +
          '<div class="mv3-panel-head"><h3 class="mv3-panel-title">单元格明细 · ' + esc(gameLabel(selectedInfo.gid)) + ' × ' + esc(harnessLabel(selectedInfo.hid)) + '</h3><span class="mv3-tag mv3-tag-neutral">' + selectedInfo.list.length + ' 条锚点记录</span></div>' +
          '<div class="mv3-table-wrap"><table class="mv3-table"><thead><tr><th>锚点模型</th><th class="is-num">得分</th><th class="is-num">Token</th><th>计量</th><th class="is-num">耗时</th><th class="is-num">Seed</th><th>来源</th></tr></thead><tbody>' +
          selectedInfo.list.map(function (c) {
            return '<tr><td style="font-weight:600;color:var(--mv3-heading);">' + esc(scrubText(c.model_id)) + '</td>' +
              '<td class="is-num">' + fmtNum(c.score_norm, 1) + '</td>' +
              '<td class="is-num">' + fmtInt(c.avg_tokens) + '</td>' +
              '<td>' + (c.tokens_exact === true ? "实测" : (c.tokens_exact === false ? "估算" : "—")) + '</td>' +
              '<td class="is-num">' + fmtMs(c.avg_wall_ms) + '</td>' +
              '<td class="is-num mv3-mono">' + esc(c.seed != null ? String(c.seed) : "—") + '</td>' +
              '<td class="mv3-mono" style="font-size:11.5px;color:var(--mv3-muted);">' + esc(scrubText(c.source_trace || c.obs_tier || "tier0_official")) + '</td></tr>';
          }).join("") +
          '</tbody></table></div></section>';
      } else {
        inspectorHtml = '<p class="mv3-note">点击任意热力格可查看各锚点模型的 Token 计量口径（实测/估算）、Seed、墙钟耗时与溯源标记。</p>';
      }

      var rawDetail = '<details class="mv3-strip mv3-probe-details" style="margin-top:0;"><summary>展开全部实测格明细（' + filteredCells.length + ' / ' + hm.total_cells + '）</summary>' +
        '<div class="mv3-table-wrap" style="margin-top:8px;"><table class="mv3-table"><thead><tr><th>游戏</th><th>范式</th><th>锚点模型</th><th class="is-num">得分</th><th class="is-num">Token</th><th class="is-num">耗时</th><th class="is-num">Seed</th></tr></thead><tbody>' +
        filteredCells.slice(0, 180).map(function (c) {
          return '<tr><td>' + esc(gameLabel(c.game_id)) + '</td><td>' + esc(harnessLabel(c.harness)) + '</td><td style="color:var(--mv3-heading);font-weight:500;">' + esc(scrubText(c.model_id)) + '</td>' +
            '<td class="is-num">' + fmtNum(c.score_norm, 1) + '</td>' +
            '<td class="is-num">' + fmtInt(c.avg_tokens) + '</td>' +
            '<td class="is-num">' + fmtMs(c.avg_wall_ms) + '</td>' +
            '<td class="is-num mv3-mono">' + esc(c.seed != null ? String(c.seed) : "—") + '</td></tr>';
        }).join("") +
        '</tbody></table></div></details>';

      return [
        anchorBar.join("\n"),
        '<section class="mv3-canvas-box" aria-label="各执行范式均分对比"><div class="mv3-panel-head" style="margin-bottom:4px;"><span class="mv3-panel-title">范式均值概览</span><span class="mv3-note">总实测格 ' + hm.total_cells + ' · 覆盖 ' + games.length + ' 游戏 × ' + harnesses.length + ' 范式 × ' + anchors.length + ' 锚点</span></div><canvas class="mv3-canvas-mini" id="mv3-harness-mini-canvas" aria-label="各 Harness 范式平均得分柱图"></canvas></section>',
        '<div class="mv3-table-wrap"><table class="mv3-heat-table" role="grid" aria-label="6 类游戏乘以 Harness 实测热力矩阵"><thead><tr><th class="mv3-heat-rowh">游戏 \\ 范式</th>' +
          harnesses.map(function (h) {
            return '<th scope="col">' + esc(harnessLabel(h)) + '<div style="font-size:11px;font-weight:400;">' + esc(harnessFull(h)) + '</div></th>';
          }).join("") + '</tr></thead><tbody>' + tableRows + '</tbody></table></div>',
        inspectorHtml,
        rawDetail
      ].join("\n");
    }

    function avgOf(arr, key) {
      var sum = 0;
      var n = 0;
      for (var i = 0; i < arr.length; i++) {
        var v = arr[i][key];
        if (isNum(v)) {
          sum += v;
          n++;
        }
      }
      return n ? sum / n : null;
    }

    function getFilteredParetoPoints() {
      if (!data) return [];
      var q = state.search.trim().toLowerCase();
      return data.pareto_3d.points.filter(function (p) {
        if (state.paretoOnly && !p.pareto_optimal) return false;
        if (state.verifiedOnly && !p.verified) return false;
        if (q && p.model_id.toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
    }

    function renderParetoView() {
      var pts = getFilteredParetoPoints();
      var controls = [
        '<div class="mv3-toolbar">',
        '  <div class="mv3-seg" role="group" aria-label="三维投影平面">'
      ];
      PROJECTION_MODES.forEach(function (m) {
        controls.push('    <button type="button" class="mv3-seg-btn" data-proj="' + m.id + '" aria-pressed="' + (state.projection === m.id) + '">' + esc(m.label) + '</button>');
      });
      controls.push(
        '  </div>',
        '  <div style="display:flex;flex-wrap:wrap;gap:6px;">',
        '    <button type="button" class="mv3-btn' + (state.paretoOnly ? " mv3-btn-active" : "") + '" data-action="toggle-pareto-only" aria-pressed="' + state.paretoOnly + '">仅前沿点</button>',
        '    <button type="button" class="mv3-btn' + (state.showLabels ? " mv3-btn-active" : "") + '" data-action="toggle-labels" aria-pressed="' + state.showLabels + '">模型标签</button>',
        '  </div>',
        '</div>'
      );

      if (!pts.length) {
        return controls.join("\n") + '<section class="mv3-empty"><p class="mv3-empty-title">暂无符合条件的帕累托点</p><p class="mv3-empty-desc">等待实测数据汇总生成三维坐标（Lockstep Elo × Iso-Token 效率 × 墙钟可行性）。</p></section>';
      }

      var tableHtml = '<div class="mv3-table-wrap"><table class="mv3-table"><thead><tr><th>模型</th><th class="is-num">Lockstep Elo</th><th class="is-num">Iso-Token 效率</th><th class="is-num">墙钟可行性</th><th class="is-num">局均 Token</th><th class="is-num">耗时</th><th class="is-num">状态</th></tr></thead><tbody>' +
        pts.slice().sort(function (a, b) {
          return (b.pareto_optimal ? 1 : 0) - (a.pareto_optimal ? 1 : 0) || (b.lockstep_elo || 0) - (a.lockstep_elo || 0);
        }).map(function (p) {
          var sel = state.selectedParetoModel === p.model_id;
          return '<tr class="mv3-row-btn' + (sel ? " is-expanded" : "") + '" data-pareto-select="' + esc(p.model_id) + '">' +
            '<td><button type="button" class="mv3-model-name" data-pareto-select="' + esc(p.model_id) + '">' + esc(p.model_id) + '</button></td>' +
            '<td class="is-num">' + fmtNum(p.lockstep_elo, 1) + '</td>' +
            '<td class="is-num">' + fmtNum(p.iso_token_efficiency, 2) + '</td>' +
            '<td class="is-num">' + fmtNum(p.wall_clock_viability, 1) + '</td>' +
            '<td class="is-num">' + fmtTokens(p.avg_tokens_per_match) + '</td>' +
            '<td class="is-num">' + fmtMs(p.avg_wall_ms) + '</td>' +
            '<td class="is-num">' + (p.pareto_optimal ? '<span class="mv3-tag mv3-tag-solid">前沿</span>' : '<span class="mv3-tag mv3-tag-neutral">被支配</span>') + '</td>' +
          '</tr>';
        }).join("") + '</tbody></table></div>';

      return [
        controls.join("\n"),
        '<section class="mv3-canvas-box" aria-label="三维帕累托散点前沿图">',
        '  <div class="mv3-panel-head" style="margin-bottom:4px;">',
        '    <span class="mv3-panel-title">帕累托前沿投影 · ' + esc(PROJECTION_MODES.filter(function (m) { return m.id === state.projection; })[0].label) + '</span>',
        '    <span class="mv3-note">实心圆 = 帕累托前沿 · 空心圆 = 官方非前沿 · 悬停或点击下方列表查看坐标</span>',
        '  </div>',
        '  <canvas class="mv3-canvas-el" id="mv3-pareto-canvas" aria-label="三维帕累托前沿散点画布"></canvas>',
        '  <div class="mv3-tooltip" id="mv3-pareto-tooltip" hidden></div>',
        '</section>',
        tableHtml
      ].join("\n");
    }

    function renderTracksView() {
      var iq = data.iq_radar_official_only || { track: "official_only", byok_included: 0, entries: [] };
      var byok = data.byok_community_ladder || { track: "byok_community", iq_eligible: false, entries: [] };
      var q = state.search.trim().toLowerCase();

      var iqEntries = (Array.isArray(iq.entries) && iq.entries.length ? iq.entries : data.official_main_board)
        .filter(function (e) { return !q || String(e.model_id || "").toLowerCase().indexOf(q) !== -1; });
      var byokEntries = (Array.isArray(byok.entries) ? byok.entries : [])
        .filter(function (e) { return !q || String(e.model_id || "").toLowerCase().indexOf(q) !== -1; });

      var maxIq = iqEntries.reduce(function (m, e) {
        var v = isNum(e.iq_score) ? e.iq_score : (isNum(e.rating) ? e.rating : 0);
        return Math.max(m, v);
      }, 1);

      var toolbar = [
        '<div class="mv3-toolbar">',
        '  <div class="mv3-seg" role="group" aria-label="双轨视图切换">',
        '    <button type="button" class="mv3-seg-btn" data-track="both" aria-pressed="' + (state.trackView === "both") + '">并排对照</button>',
        '    <button type="button" class="mv3-seg-btn" data-track="official" aria-pressed="' + (state.trackView === "official") + '">仅 Official & S2 IQ</button>',
        '    <button type="button" class="mv3-seg-btn" data-track="byok" aria-pressed="' + (state.trackView === "byok") + '">仅 BYOK 社区轨</button>',
        '  </div>',
        '  <span class="mv3-tag mv3-tag-verified">BYOK 混入官方 / S2 IQ：' + esc(String(data.contamination_audit.byok_in_official || 0)) + ' / ' + esc(String(data.contamination_audit.byok_in_iq_radar || 0)) + '</span>',
        '</div>'
      ].join("\n");

      var officialCard = [
        '<section class="mv3-panel" aria-label="Official 主轨与 S2 IQ 雷达">',
        '  <div class="mv3-panel-head">',
        '    <h2 class="mv3-panel-title">Official 主轨 & S2 IQ 雷达</h2>',
        '    <span class="mv3-tag mv3-tag-verified">Official-Only · 0 BYOK</span>',
        '  </div>',
        '  <p class="mv3-note">仅采信 tier0_official 且 verified_official=true 的实测回执，用于正式排行与智商健康雷达。</p>',
        iqEntries.length
          ? '<div class="mv3-bar-list">' + iqEntries.map(function (e) {
            var val = isNum(e.iq_score) ? e.iq_score : (isNum(e.rating) ? e.rating : null);
            var pct = val != null ? Math.max(8, Math.min(100, Math.round((val / maxIq) * 100))) : 0;
            return '<div class="mv3-bar-item">' +
              '<div class="mv3-bar-top"><span class="mv3-bar-name">' + esc(scrubText(e.model_id)) +
              (e.verified === false ? ' <span class="mv3-tag mv3-tag-warn" style="padding:0 5px;font-size:10.5px;">暂定 ' + esc((isNum(e.compliance_probes_passed) ? e.compliance_probes_passed : "—") + "/" + (e.compliance_probes_total || 3)) + '</span>' : "") +
              '</span><span class="mv3-num" style="color:var(--mv3-ink);">' + (val != null ? fmtNum(val, 1) : "—") + (isNum(e.rd) ? " ±" + fmtNum(e.rd, 0) : "") + '</span></div>' +
              '<div class="mv3-bar-track" aria-hidden="true"><div class="mv3-bar-fill" style="width:' + pct + '%;"></div></div>' +
              '</div>';
          }).join("") + '</div>'
          : '<p class="mv3-note" style="margin-top:10px;">暂无官方 IQ 雷达记录。</p>',
        '</section>'
      ].join("\n");

      var byokCard = [
        '<section class="mv3-panel" aria-label="社区 BYOK 梯队">',
        '  <div class="mv3-panel-head">',
        '    <h2 class="mv3-panel-title">Community BYOK 梯队</h2>',
        '    <span class="mv3-tag mv3-tag-warn">物理隔离 · 非 IQ 资格</span>',
        '  </div>',
        '  <p class="mv3-note">独立存储与展示用户自有 Key 提交的对局记录（iq_eligible=false），在写入与合并阶段即与官方主榜断开。</p>',
        byokEntries.length
          ? '<div class="mv3-table-wrap" style="margin-top:10px;"><table class="mv3-table"><thead><tr><th>模型</th><th class="is-num">评分</th><th class="is-num">局数</th><th class="is-num">状态</th></tr></thead><tbody>' +
            byokEntries.map(function (e) {
              return '<tr><td style="font-weight:600;color:var(--mv3-heading);">' + esc(scrubText(e.model_id)) + '</td>' +
                '<td class="is-num">' + fmtNum(e.rating != null ? e.rating : e.avg_score_norm, 1) + '</td>' +
                '<td class="is-num">' + fmtInt(e.matches_played || e.matches) + '</td>' +
                '<td class="is-num"><span class="mv3-tag mv3-tag-warn">BYOK</span></td></tr>';
            }).join("") + '</tbody></table></div>'
          : '<div class="mv3-strip" style="background:var(--mv3-bg);margin-top:12px;"><p class="mv3-empty-title" style="font-size:13px;">当前无社区 BYOK 榜单记录</p><p class="mv3-empty-desc">隔离通道与校验器已就绪；即便后续接入 BYOK 回执，也不会影响 Official 主榜或 S2 IQ 雷达。</p></div>',
        '</section>'
      ].join("\n");

      var body = state.trackView === "official"
        ? officialCard
        : (state.trackView === "byok" ? byokCard : '<div class="mv3-grid-2">' + officialCard + byokCard + '</div>');

      return [toolbar, body].join("\n");
    }

    function renderAuditView() {
      var audit = data.contamination_audit;
      var checks = [
        { k: "跨 obs_tier 污染", v: audit.cross_obs_tier },
        { k: "跨 rule_semver 污染", v: audit.cross_rule_semver },
        { k: "BYOK 混入官方主榜", v: audit.byok_in_official },
        { k: "BYOK 混入 S2 IQ", v: audit.byok_in_iq_radar },
        { k: "OOD-5 混入 Core-6", v: audit.ood5_in_core6 },
        { k: "OCR 计分进入 Core-6", v: audit.ocr_games_in_core6 }
      ];

      var zeroGrid = [
        '<section aria-label="零污染审计矩阵">',
        '  <div class="mv3-section-head"><h2 class="mv3-h2">零污染审计矩阵</h2><p class="mv3-note">隐私脱敏: ' + (audit.privacy_clean ? "通过" : "待处理") + ' · 非规范别名: ' + audit.forbidden_nicknames_found + '</p></div>',
        '  <div class="mv3-grid-3">',
        checks.map(function (ch) {
          var ok = ch.v === 0;
          return '<article class="mv3-panel">' +
            '<div class="mv3-panel-head" style="margin-bottom:0;"><span class="mv3-note" style="font-weight:500;">' + esc(ch.k) + '</span>' +
            '<span class="mv3-tag ' + (ok ? "mv3-tag-verified" : "mv3-tag-danger") + '">' + (ok ? "清零" : "异常") + '</span></div>' +
            '<p class="mv3-audit-val' + (ok ? "" : " is-bad") + '">' + esc(String(ch.v)) + '</p>' +
          '</article>';
        }).join(""),
        '  </div>',
        '</section>'
      ].join("\n");

      var rawPulse = data.pulse_summary || {};
      var pulse = rawPulse.pulse_report || rawPulse;
      var weekly = pulse.weekly_iq_canary || pulse.weekly_canary || pulse.weekly || null;
      var hygiene = (rawPulse.hygiene_report && rawPulse.hygiene_report.summary) || pulse.hygiene_summary || pulse.hygiene || null;
      var comp = data.compliance_summary || null;

      var wCounts = (weekly && weekly.status_counts) || {};
      var wModels = weekly && Array.isArray(weekly.models) ? weekly.models : [];
      var wPass = isNum(wCounts.PASS) ? wCounts.PASS : (weekly && isNum(weekly.pass_count) ? weekly.pass_count : null);
      var wWarn = isNum(wCounts.WARN) ? wCounts.WARN : 0;
      var wDrift = isNum(wCounts.DRIFT) ? wCounts.DRIFT : (weekly && isNum(weekly.drift_count) ? weekly.drift_count : 0);
      var wByokRej = weekly && isNum(weekly.byok_rejected_count) ? weekly.byok_rejected_count : (weekly && isNum(weekly.byok_rejected) ? weekly.byok_rejected : 0);
      var wStatus = (weekly && (weekly.overall_status || weekly.status)) || "待执行";

      var weeklyHtml = [
        '<article class="mv3-panel">',
        '  <div class="mv3-panel-head"><h3 class="mv3-panel-title">周度 IQ 金丝雀</h3><span class="mv3-tag ' + (wStatus === "PASS" ? "mv3-tag-verified" : (wStatus === "DRIFT" ? "mv3-tag-danger" : (wStatus === "WARN" ? "mv3-tag-warn" : "mv3-tag-neutral"))) + '">' + esc(scrubText(wStatus)) + '</span></div>',
        '  <p class="mv3-note">每周日 03:00 CST · 仅采信 tier0_official 且锁定 rule_semver ' + esc((weekly && weekly.canary_suite_version_pinned) || "1.0.0") + '。</p>',
        '  <div class="mv3-panel-kv">',
        '    <span>检查模型 <strong>' + esc(wModels.length ? String(wModels.length) : (weekly && isNum(weekly.models_checked) ? String(weekly.models_checked) : "—")) + '</strong></span>',
        '    <span>PASS <strong>' + esc(wPass != null ? String(wPass) : "—") + '</strong></span>',
        '    <span>WARN <strong>' + esc(String(wWarn)) + '</strong></span>',
        '    <span>DRIFT <strong>' + esc(String(wDrift)) + '</strong></span>',
        '    <span>BYOK 拒绝 <strong>' + esc(String(wByokRej)) + '</strong></span>',
        '  </div>',
        '</article>'
      ].join("\n");

      var hygieneHtml = [
        '<article class="mv3-panel">',
        '  <div class="mv3-panel-head"><h3 class="mv3-panel-title">30 天 Tier-B 卫生审计</h3><span class="mv3-tag mv3-tag-neutral">' + esc(scrubText((hygiene && hygiene.engagement_source) || "pending_telemetry")) + '</span></div>',
        '  <p class="mv3-note">自动保护 Tier-S、Core-6 与当月 OOD-5 席位免于归档（dry-run 不删文件）。</p>',
        '  <div class="mv3-panel-kv">',
        '    <span>目录总数 <strong>' + esc(hygiene && isNum(hygiene.total_catalog_games) ? String(hygiene.total_catalog_games) : "—") + '</strong></span>',
        '    <span>受保护 <strong>' + esc(hygiene && isNum(hygiene.protected_total) ? String(hygiene.protected_total) : (hygiene && isNum(hygiene.protected_count) ? String(hygiene.protected_count) : "—")) + '</strong></span>',
        '    <span>候选归档 <strong>' + esc(hygiene && isNum(hygiene.archive_candidates_count) ? String(hygiene.archive_candidates_count) : "—") + '</strong></span>',
        '    <span>待接遥测 <strong>' + esc(hygiene && isNum(hygiene.pending_telemetry) ? String(hygiene.pending_telemetry) : "—") + '</strong></span>',
        '    <span>轮换周期 <strong>' + esc((pulse.rotation_month) || (data.ood5_sub_board && data.ood5_sub_board.rotation_month) || "每月 1 日") + '</strong></span>',
        '  </div>',
        '</article>'
      ].join("\n");

      var canaryTable = "";
      if (wModels.length) {
        canaryTable = '<section aria-label="金丝雀模型健康明细">' +
          '<div class="mv3-section-head"><h2 class="mv3-h2">金丝雀逐模型健康状态（Official-Only）</h2><p class="mv3-note">采信官方回执 ' + fmtInt(weekly.official_rows_accepted) + ' 条 · BYOK 泄漏 ' + (weekly.byok_leaked_count || 0) + ' 条</p></div>' +
          '<div class="mv3-table-wrap"><table class="mv3-table"><thead><tr><th>模型</th><th>状态</th><th class="is-num">通过 / 有效</th><th class="is-num">基建错误</th><th class="is-num">总 Token</th><th class="is-num">P95 延迟</th><th>说明</th></tr></thead><tbody>' +
          wModels.map(function (m) {
            var tagCls = m.status === "PASS" ? "mv3-tag-verified" : (m.status === "DRIFT" ? "mv3-tag-danger" : "mv3-tag-warn");
            return '<tr><td style="font-weight:600;color:var(--mv3-heading);">' + esc(scrubText(m.model_id)) + '</td>' +
              '<td><span class="mv3-tag ' + tagCls + '">' + esc(m.status || "—") + '</span></td>' +
              '<td class="is-num">' + fmtInt(m.exact_matches) + ' / ' + fmtInt(m.cases_completed_valid) + '</td>' +
              '<td class="is-num">' + fmtInt(m.infra_error_count) + '</td>' +
              '<td class="is-num">' + fmtInt(m.total_tokens) + '</td>' +
              '<td class="is-num">' + fmtMs(m.latency_p95_ms) + '</td>' +
              '<td class="mv3-mono" style="font-size:11.5px;color:var(--mv3-muted);">' + esc(Array.isArray(m.reason_codes) ? m.reason_codes.join(", ") : "—") + '</td></tr>';
          }).join("") +
          '</tbody></table></div></section>';
      }

      var compHtml = comp ? (
        '<section class="mv3-strip">' +
        '  <div class="mv3-probe-row">' +
        '    <div class="mv3-probe-head"><span class="mv3-probe-title">Compliance 3/3 探针汇总</span><span class="mv3-tag mv3-tag-verified">' + esc(String(comp.models_passed_3_of_3 != null ? comp.models_passed_3_of_3 : (comp.passed_all_count != null ? comp.passed_all_count : data.verified_models_count))) + ' / ' + esc(String(comp.models_probed != null ? comp.models_probed : data.official_main_board.length)) + ' 模型全通</span></div>' +
        '    <div class="mv3-probe-metrics">' +
        '      <span>确定性 JSON · 反注入 · 防幻觉非法动作</span>' +
        '      <span>实测调用 <strong>' + fmtInt(data.total_live_calls) + '</strong></span>' +
        '      <span>总 Token <strong>' + fmtTokens(data.total_tokens) + '</strong></span>' +
        '      <span>估算 USD <strong>' + (isNum(data.total_usd_est) ? "$" + data.total_usd_est.toFixed(4) : "—") + '</strong></span>' +
        '    </div>' +
        '  </div>' +
        '</section>'
      ) : "";

      return [zeroGrid, '<div class="mv3-grid-2">' + weeklyHtml + hygieneHtml + '</div>', canaryTable, compHtml].join("\n");
    }

    function drawHarnessMiniCanvas() {
      var canvas = rootEl && rootEl.querySelector("#mv3-harness-mini-canvas");
      if (!canvas || !data) return;
      var rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      var ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      var harnesses = data.harness_matrix.harnesses || [];
      var cells = getFilteredHarnessCells();
      if (!harnesses.length) return;

      var accent = getCssVar(rootEl, "--mv3-accent", "#2C5270");
      var muted = getCssVar(rootEl, "--mv3-muted", "#646669");
      var heading = getCssVar(rootEl, "--mv3-heading", "#202123");
      var track = getCssVar(rootEl, "--mv3-bar-track", "#E9EBED");
      var font = getCssVar(rootEl, "--mv3-font", "sans-serif");

      var padX = 16;
      var padTop = 18;
      var padBottom = 26;
      var innerW = rect.width - padX * 2;
      var innerH = rect.height - padTop - padBottom;
      var slotW = innerW / harnesses.length;
      var barW = Math.min(44, slotW * 0.52);

      harnesses.forEach(function (hid, i) {
        var normH = String(hid).toLowerCase().replace(/-/g, "_");
        var matched = cells.filter(function (c) { return String(c.harness).toLowerCase().replace(/-/g, "_") === normH; });
        var avg = avgOf(matched, "score_norm");
        var x = padX + i * slotW + (slotW - barW) / 2;
        ctx.fillStyle = track;
        ctx.fillRect(x, padTop, barW, innerH);
        if (avg != null) {
          var h = Math.max(2, (Math.min(100, Math.max(0, avg)) / 100) * innerH);
          ctx.fillStyle = accent;
          ctx.fillRect(x, padTop + innerH - h, barW, h);
          ctx.fillStyle = heading;
          ctx.font = "600 11px " + font;
          ctx.textAlign = "center";
          ctx.fillText(avg.toFixed(1), x + barW / 2, padTop + innerH - h - 5);
        }
        ctx.fillStyle = muted;
        ctx.font = "500 11px " + font;
        ctx.textAlign = "center";
        ctx.fillText(harnessLabel(hid), x + barW / 2, rect.height - 8);
      });
    }

    function drawParetoCanvas() {
      var canvas = rootEl && rootEl.querySelector("#mv3-pareto-canvas");
      if (!canvas || !data) {
        paretoCanvasState = null;
        return;
      }
      var rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      var ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      var proj = PROJECTION_MODES.filter(function (m) { return m.id === state.projection; })[0] || PROJECTION_MODES[0];
      var pts = getFilteredParetoPoints().filter(function (p) { return isNum(p[proj.xKey]) && isNum(p[proj.yKey]); });
      if (!pts.length) return;

      var pad = { left: 56, right: 24, top: 20, bottom: 38 };
      var w = rect.width - pad.left - pad.right;
      var h = rect.height - pad.top - pad.bottom;

      var xs = pts.map(function (p) { return p[proj.xKey]; });
      var ys = pts.map(function (p) { return p[proj.yKey]; });
      var minX = Math.min.apply(null, xs);
      var maxX = Math.max.apply(null, xs);
      var minY = Math.min.apply(null, ys);
      var maxY = Math.max.apply(null, ys);
      var dx = (maxX - minX) || 1;
      var dy = (maxY - minY) || 1;
      minX -= dx * 0.1;
      maxX += dx * 0.12;
      minY -= dy * 0.12;
      maxY += dy * 0.14;

      var mapX = function (v) { return pad.left + ((v - minX) / (maxX - minX)) * w; };
      var mapY = function (v) { return pad.top + h - ((v - minY) / (maxY - minY)) * h; };

      var hairline = getCssVar(rootEl, "--mv3-hairline", "#E6E7E8");
      var muted = getCssVar(rootEl, "--mv3-muted", "#646669");
      var heading = getCssVar(rootEl, "--mv3-heading", "#202123");
      var accent = getCssVar(rootEl, "--mv3-accent", "#2C5270");
      var surface = getCssVar(rootEl, "--mv3-bg", "#FFFFFF");
      var font = getCssVar(rootEl, "--mv3-font", "sans-serif");

      ctx.strokeStyle = hairline;
      ctx.lineWidth = 1;
      ctx.fillStyle = muted;
      ctx.font = "11px " + font;
      for (var t = 0; t <= 4; t++) {
        var gx = pad.left + (w * t) / 4;
        var gy = pad.top + (h * t) / 4;
        ctx.beginPath();
        ctx.moveTo(pad.left, gy);
        ctx.lineTo(pad.left + w, gy);
        ctx.stroke();

        var yv = maxY - ((maxY - minY) * t) / 4;
        ctx.textAlign = "right";
        ctx.fillText(yv >= 100 ? yv.toFixed(0) : yv.toFixed(1), pad.left - 8, gy + 4);

        var xv = minX + ((maxX - minX) * t) / 4;
        ctx.textAlign = "center";
        ctx.fillText(xv >= 100 ? xv.toFixed(0) : xv.toFixed(1), gx, pad.top + h + 16);
      }

      ctx.fillStyle = muted;
      ctx.font = "500 11.5px " + font;
      ctx.textAlign = "center";
      ctx.fillText(proj.xLabel + " →", pad.left + w / 2, rect.height - 6);
      ctx.save();
      ctx.translate(14, pad.top + h / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(proj.yLabel + " →", 0, 0);
      ctx.restore();

      var frontierPts = pts.filter(function (p) { return p.pareto_optimal; }).sort(function (a, b) { return a[proj.xKey] - b[proj.xKey]; });
      if (frontierPts.length >= 2) {
        ctx.save();
        ctx.strokeStyle = heading;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        frontierPts.forEach(function (p, i) {
          var px = mapX(p[proj.xKey]);
          var py = mapY(p[proj.yKey]);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.restore();
      }

      var drawn = [];
      var coords = pts.map(function (p) {
        return { p: p, cx: mapX(p[proj.xKey]), cy: mapY(p[proj.yKey]) };
      });
      var labelItems = [];
      coords.forEach(function (item) {
        var p = item.p;
        var cx = item.cx;
        var cy = item.cy;
        var isSel = state.selectedParetoModel === p.model_id;
        var r = isSel ? 7.5 : (p.pareto_optimal ? 6 : 5);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        if (p.pareto_optimal) {
          ctx.fillStyle = isSel ? heading : accent;
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = surface;
          ctx.stroke();
        } else {
          ctx.fillStyle = surface;
          ctx.fill();
          ctx.lineWidth = isSel ? 2.2 : 1.5;
          ctx.strokeStyle = isSel ? heading : muted;
          ctx.stroke();
        }
        if (state.showLabels || isSel) {
          var fontSpec = (isSel || p.pareto_optimal ? "600 " : "500 ") + "11px " + font;
          ctx.font = fontSpec;
          var tw = ctx.measureText(p.model_id).width;
          var dotRight = coords.some(function (other) {
            return other.p !== p && other.cx > cx && other.cx - cx < tw + 16 && Math.abs(other.cy - cy) < 14;
          });
          var alignRight = cx > rect.width - 148 || (dotRight && cx - tw - 12 > pad.left);
          var lx = alignRight ? cx - r - 6 : cx + r + 6;
          labelItems.push({
            cx: cx, cy: cy, r: r, lx: lx, ly: cy,
            x1: alignRight ? lx - tw : lx,
            x2: alignRight ? lx : lx + tw,
            alignRight: alignRight,
            text: p.model_id,
            color: isSel || p.pareto_optimal ? heading : muted,
            font: fontSpec
          });
        }
        drawn.push({ x: cx, y: cy, r: r + 8, point: p });
      });

      // Greedy vertical label de-overlap inside plot bounds
      labelItems.sort(function (a, b) { return a.cy - b.cy || a.cx - b.cx; });
      var minGapY = 14;
      for (var li = 0; li < labelItems.length; li++) {
        var cur = labelItems[li];
        var minYBound = pad.top + 8;
        var maxYBound = pad.top + h - 6;
        cur.ly = Math.max(minYBound, Math.min(maxYBound, cur.ly));
        for (var lj = 0; lj < li; lj++) {
          var prev = labelItems[lj];
          var horizOverlap = !(cur.x2 + 6 < prev.x1 || cur.x1 - 6 > prev.x2);
          if (horizOverlap && Math.abs(cur.ly - prev.ly) < minGapY) {
            cur.ly = prev.ly + minGapY;
          }
        }
      }
      // Pull back from bottom edge if stack overflowed
      for (var bk = labelItems.length - 1; bk >= 0; bk--) {
        var item = labelItems[bk];
        if (item.ly > pad.top + h - 4) item.ly = pad.top + h - 4;
        for (var bf = bk + 1; bf < labelItems.length; bf++) {
          var below = labelItems[bf];
          var hOv = !(item.x2 + 6 < below.x1 || item.x1 - 6 > below.x2);
          if (hOv && below.ly - item.ly < minGapY) {
            item.ly = Math.max(pad.top + 8, below.ly - minGapY);
          }
        }
      }
      labelItems.forEach(function (it) {
        if (Math.abs(it.ly - it.cy) > 5) {
          ctx.save();
          ctx.strokeStyle = hairline;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(it.cx + (it.alignRight ? -it.r : it.r), it.cy);
          ctx.lineTo(it.lx + (it.alignRight ? 2 : -2), it.ly - 1);
          ctx.stroke();
          ctx.restore();
        }
        ctx.font = it.font;
        ctx.textAlign = it.alignRight ? "right" : "left";
        ctx.save();
        ctx.lineJoin = "round";
        ctx.lineWidth = 4;
        ctx.strokeStyle = getCssVar(rootEl, "--mv3-surface", "#F9F9F9");
        ctx.strokeText(it.text, it.lx, it.ly + 3.5);
        ctx.restore();
        ctx.fillStyle = it.color;
        ctx.fillText(it.text, it.lx, it.ly + 3.5);
      });

      paretoCanvasState = { canvas: canvas, drawn: drawn, proj: proj, rect: rect };
    }

    function updateParetoTooltip(evt) {
      var tip = rootEl && rootEl.querySelector("#mv3-pareto-tooltip");
      if (!tip || !paretoCanvasState) return;
      var moveDelta = Math.hypot(evt.clientX - lastPointer.x, evt.clientY - lastPointer.y);
      if (moveDelta < 1) return;
      lastPointer.x = evt.clientX;
      lastPointer.y = evt.clientY;

      var rect = paretoCanvasState.canvas.getBoundingClientRect();
      var mx = evt.clientX - rect.left;
      var my = evt.clientY - rect.top;
      var hit = null;
      var best = 1e9;
      for (var i = 0; i < paretoCanvasState.drawn.length; i++) {
        var d = paretoCanvasState.drawn[i];
        var dist = Math.hypot(mx - d.x, my - d.y);
        if (dist <= d.r && dist < best) {
          best = dist;
          hit = d;
        }
      }
      if (!hit) {
        tip.hidden = true;
        return;
      }
      var p = hit.point;
      tip.innerHTML = '<strong>' + esc(p.model_id) + '</strong>' +
        (p.pareto_optimal ? ' · 前沿' : '') +
        '<br>Elo ' + fmtNum(p.lockstep_elo, 1) +
        ' · Token 效 ' + fmtNum(p.iso_token_efficiency, 2) +
        '<br>墙钟可行性 ' + fmtNum(p.wall_clock_viability, 1) +
        (isNum(p.avg_wall_ms) ? ' (' + fmtMs(p.avg_wall_ms) + ')' : '');
      var tipLeft = Math.min(Math.max(12, mx + 12), Math.max(12, rect.width - 210));
      var tipTop = Math.max(8, my - 10);
      tip.style.left = tipLeft + "px";
      tip.style.top = tipTop + "px";
      tip.hidden = false;
    }

    function bindCanvasEvents() {
      var canvas = rootEl && rootEl.querySelector("#mv3-pareto-canvas");
      if (!canvas) return;
      canvas.addEventListener("pointermove", updateParetoTooltip);
      canvas.addEventListener("pointerleave", function () {
        var tip = rootEl && rootEl.querySelector("#mv3-pareto-tooltip");
        if (tip) tip.hidden = true;
      });
      canvas.addEventListener("click", function (evt) {
        if (!paretoCanvasState) return;
        var rect = paretoCanvasState.canvas.getBoundingClientRect();
        var mx = evt.clientX - rect.left;
        var my = evt.clientY - rect.top;
        for (var i = 0; i < paretoCanvasState.drawn.length; i++) {
          var d = paretoCanvasState.drawn[i];
          if (Math.hypot(mx - d.x, my - d.y) <= d.r) {
            state.selectedParetoModel = state.selectedParetoModel === d.point.model_id ? null : d.point.model_id;
            render();
            return;
          }
        }
      });
    }

    function renderActiveView() {
      if (!data || loading || loadError) return renderEmptyOrLoading();
      if (state.activeTab === "core6") return renderCore6View();
      if (state.activeTab === "ood5") return renderOod5View();
      if (state.activeTab === "harness") return renderHarnessView();
      if (state.activeTab === "pareto") return renderParetoView();
      if (state.activeTab === "tracks") return renderTracksView();
      if (state.activeTab === "audit") return renderAuditView();
      return renderCore6View();
    }

    function render(preserveSearchFocus) {
      if (!rootEl) return;
      var caretPos = null;
      if (preserveSearchFocus) {
        var active = document.activeElement;
        if (active && active.id === "mv3-search-input") {
          caretPos = active.selectionStart;
        } else {
          preserveSearchFocus = false;
        }
      }

      rootEl.setAttribute("data-theme", state.theme);
      rootEl.innerHTML = [
        '<div class="mv3-shell">',
        renderSidebar(),
        '  <main class="mv3-main" id="mv3-main">',
        renderHeader(),
        renderKpiStrip(),
        renderActiveView(),
        '  </main>',
        '</div>',
        '<div class="mv3-toast" role="status" aria-live="polite" hidden></div>'
      ].join("\n");

      bindDomEvents();
      if (state.activeTab === "harness") drawHarnessMiniCanvas();
      if (state.activeTab === "pareto") {
        drawParetoCanvas();
        bindCanvasEvents();
      }
      if (preserveSearchFocus) {
        var input = rootEl.querySelector("#mv3-search-input");
        if (input) {
          input.focus();
          if (caretPos != null && input.setSelectionRange) {
            input.setSelectionRange(caretPos, caretPos);
          }
        }
      }
    }

    function bindDomEvents() {
      if (!rootEl) return;
      var searchInput = rootEl.querySelector("#mv3-search-input");
      if (searchInput) {
        searchInput.addEventListener("input", function () {
          state.search = searchInput.value;
          render(true);
        });
      }

      rootEl.querySelectorAll("[data-tab]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var next = btn.getAttribute("data-tab");
          if (next && next !== state.activeTab) {
            state.activeTab = next;
            if (typeof options.onTabChange === "function") options.onTabChange(next);
            render();
          }
        });
      });

      rootEl.querySelectorAll("[data-game]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.selectedGame = btn.getAttribute("data-game") || "all";
          render();
        });
      });

      rootEl.querySelectorAll("[data-sort]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var key = btn.getAttribute("data-sort");
          if (state.sortBy === key) {
            state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
          } else {
            state.sortBy = key;
            state.sortDir = (key === "rd" || key === "avg_wall_ms") ? "asc" : "desc";
          }
          render();
        });
      });

      rootEl.querySelectorAll("[data-expand-model]").forEach(function (el) {
        el.addEventListener("click", function (evt) {
          evt.stopPropagation();
          var mid = el.getAttribute("data-expand-model");
          state.expandedModel = state.expandedModel === mid ? null : mid;
          render();
        });
      });

      rootEl.querySelectorAll("[data-anchor]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.selectedAnchor = btn.getAttribute("data-anchor") || "all";
          state.selectedCellKey = null;
          render();
        });
      });

      rootEl.querySelectorAll("[data-hmetric]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.harnessMetric = btn.getAttribute("data-hmetric") || "score_norm";
          render();
        });
      });

      rootEl.querySelectorAll("[data-hcell]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var key = btn.getAttribute("data-hcell");
          state.selectedCellKey = state.selectedCellKey === key ? null : key;
          render();
        });
        btn.addEventListener("keydown", function (evt) {
          var arrow = evt.key;
          if (arrow !== "ArrowLeft" && arrow !== "ArrowRight" && arrow !== "ArrowUp" && arrow !== "ArrowDown") return;
          var td = btn.closest("td");
          var tr = td && td.closest("tr");
          if (!td || !tr) return;
          var colIdx = Array.prototype.indexOf.call(tr.children, td);
          var targetBtn = null;
          if (arrow === "ArrowLeft" && colIdx > 1) targetBtn = tr.children[colIdx - 1].querySelector("[data-hcell]");
          else if (arrow === "ArrowRight" && colIdx < tr.children.length - 1) targetBtn = tr.children[colIdx + 1].querySelector("[data-hcell]");
          else if (arrow === "ArrowUp" && tr.previousElementSibling) targetBtn = tr.previousElementSibling.children[colIdx] && tr.previousElementSibling.children[colIdx].querySelector("[data-hcell]");
          else if (arrow === "ArrowDown" && tr.nextElementSibling) targetBtn = tr.nextElementSibling.children[colIdx] && tr.nextElementSibling.children[colIdx].querySelector("[data-hcell]");
          if (targetBtn) {
            evt.preventDefault();
            targetBtn.focus();
          }
        });
      });

      rootEl.querySelectorAll("[data-proj]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.projection = btn.getAttribute("data-proj") || "elo_token";
          render();
        });
      });

      rootEl.querySelectorAll("[data-pareto-select]").forEach(function (el) {
        el.addEventListener("click", function (evt) {
          evt.stopPropagation();
          var mid = el.getAttribute("data-pareto-select");
          state.selectedParetoModel = state.selectedParetoModel === mid ? null : mid;
          render();
        });
      });

      rootEl.querySelectorAll("[data-track]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.trackView = btn.getAttribute("data-track") || "both";
          render();
        });
      });

      rootEl.querySelectorAll("[data-action]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var act = btn.getAttribute("data-action");
          if (act === "clear-search") { state.search = ""; render(); }
          else if (act === "toggle-verified") { state.verifiedOnly = !state.verifiedOnly; render(); }
          else if (act === "toggle-pareto-only") { state.paretoOnly = !state.paretoOnly; render(); }
          else if (act === "toggle-labels") { state.showLabels = !state.showLabels; render(); }
          else if (act === "toggle-theme") {
            state.theme = state.theme === "dark" ? "light" : "dark";
            if (typeof options.onThemeChange === "function") options.onThemeChange(state.theme);
            render();
          } else if (act === "export-json") {
            exportCurrentViewJson();
          }
        });
      });
    }

    function setupObservers() {
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      if (typeof window.ResizeObserver === "function" && rootEl) {
        resizeObserver = new window.ResizeObserver(function () {
          if (state.activeTab === "pareto") drawParetoCanvas();
          if (state.activeTab === "harness") drawHarnessMiniCanvas();
        });
        resizeObserver.observe(rootEl);
      }
      if (!keyListener) {
        keyListener = function (evt) {
          if (!rootEl) return;
          if ((evt.key === "/" || ((evt.metaKey || evt.ctrlKey) && evt.key.toLowerCase() === "k")) &&
              document.activeElement && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
            var input = rootEl.querySelector("#mv3-search-input");
            if (input) {
              evt.preventDefault();
              input.focus();
            }
          }
        };
        document.addEventListener("keydown", keyListener);
      }
    }

    function loadViaFetch(fetchUrl) {
      if (typeof window.fetch !== "function" || !/^https?:/.test(window.location.protocol)) return;
      loading = true;
      loadError = null;
      render();
      window.fetch(fetchUrl, { credentials: "same-origin" })
        .then(function (resp) {
          if (!resp.ok) throw new Error("HTTP " + resp.status);
          return resp.json();
        })
        .then(function (json) {
          loading = false;
          data = normalizeData(json);
          render();
        })
        .catch(function (err) {
          loading = false;
          loadError = err && err.message ? err.message : "网络请求失败";
          render();
        });
    }

    return {
      version: VERSION,
      mount: function (targetEl, opts) {
        if (typeof targetEl === "string") targetEl = document.querySelector(targetEl);
        if (!targetEl) throw new Error("MotionArenaV3.core6Harness.mount: missing container");
        injectStyles();
        container = targetEl;
        options = opts || {};
        state.activeTab = options.initialTab || state.activeTab || "core6";
        state.theme = options.theme || "light";

        rootEl = document.createElement("div");
        rootEl.className = "mv3-root";
        rootEl.setAttribute("data-theme", state.theme);
        container.innerHTML = "";
        container.appendChild(rootEl);

        if (options.data) {
          data = normalizeData(options.data);
          loading = false;
          loadError = null;
        } else if (root.MOTIONARENA_V3_LEADERBOARD) {
          data = normalizeData(root.MOTIONARENA_V3_LEADERBOARD);
          loading = false;
          loadError = null;
        } else if (options.fetchUrl && /^https?:/.test(window.location.protocol)) {
          loadViaFetch(options.fetchUrl);
        } else {
          data = null;
          loading = false;
          loadError = null;
        }

        setupObservers();
        render();
        return this;
      },
      setData: function (nextData) {
        data = normalizeData(nextData);
        loading = false;
        loadError = null;
        render();
      },
      setTheme: function (theme) {
        if (theme === "light" || theme === "dark" || theme === "auto") {
          state.theme = theme;
          render();
        }
      },
      setTab: function (tab) {
        var valid = TABS.some(function (t) { return t.id === tab; });
        if (valid) {
          state.activeTab = tab;
          render();
        }
      },
      getState: function () {
        return {
          activeTab: state.activeTab,
          theme: state.theme,
          search: state.search,
          selectedGame: state.selectedGame,
          verifiedOnly: state.verifiedOnly,
          selectedAnchor: state.selectedAnchor,
          harnessMetric: state.harnessMetric,
          projection: state.projection,
          trackView: state.trackView,
          totalModels: data ? data.official_main_board.length : 0,
          verifiedCount: data ? data.verified_models_count : 0,
          harnessCells: data ? data.harness_matrix.total_cells : 0,
          hasData: Boolean(data)
        };
      },
      destroy: function () {
        if (resizeObserver) {
          resizeObserver.disconnect();
          resizeObserver = null;
        }
        if (keyListener) {
          document.removeEventListener("keydown", keyListener);
          keyListener = null;
        }
        if (toastTimer) {
          clearTimeout(toastTimer);
          toastTimer = null;
        }
        if (container) container.innerHTML = "";
        rootEl = null;
        container = null;
        paretoCanvasState = null;
      }
    };
  }

  root.MotionArenaV3 = root.MotionArenaV3 || {};
  root.MotionArenaV3.core6Harness = createController();
})(typeof window !== "undefined" ? window : globalThis);
