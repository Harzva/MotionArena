/* MotionArena v3.1 — Modular System Architecture Diagram & Protocol Inspector
 * Namespace: window.MotionArenaV3.archDiagram = { mount(containerEl, opts), unmount(containerEl), version }
 * Classic IIFE, zero ES modules, zero external dependencies, Codex Gray light + Carbon dark + forced-colors.
 * Single Source of Truth mounted cleanly across #connect, #arena (collapsible), and Fairness Protocol modal.
 */
(function (root) {
  'use strict';

  if (!root || typeof document === 'undefined') return;
  root.MotionArenaV3 = root.MotionArenaV3 || {};

  var VERSION = '3.1.0';
  var STYLE_ID = 'ma-v3-arch-diagram-style';

  var MODULES = [
    {
      id: 'bank',
      index: '01',
      label: '题库层 · Game Bank',
      short: '题库层 (357)',
      summary: '游戏只是考卷环境，不向模型注册 357 套专属工具。新游戏零改造成本接入。',
      specs: [
        ['环境规模', '357 款实测可玩（55 Tier-S + 302 Tier-B），h5-17 严格隔离'],
        ['认知维度', '算血规划 · 实时微操 · 空间布局 · 概率博弈 · 社会心智 · 盲测泛化'],
        ['隔离职责', '只负责确定性物理演进与状态暴露，不定义模型侧 Tool Schema']
      ],
      packetTitle: '模块契约 · 题库清单节点（tiered_catalog.v3.1）',
      packet: [
        '{',
        '  "game_id": "sy80-25",',
        '  "tier": "tier_s",',
        '  "dimension": "arithmetic_planning",',
        '  "adapter_type": "universal_h5",',
        '  "score_mode": "deterministic_js",',
        '  "ocr_dependency": false',
        '}'
      ].join('\n')
    },
    {
      id: 'harness',
      index: '02',
      label: '考场底座 · Eval Harness',
      short: '考场底座 (4套)',
      summary: '全库仅复用 4 套底座充当模型的「眼睛 + 时钟锁 + 双手」，保证零 OCR 客观裁分。',
      specs: [
        ['眼睛（读题）', '暂停虚拟时钟，从 DOM / 引擎桥直抽结构化 JSON，零截图 OCR'],
        ['双手（执行）', '校验动作合法性后，通过引擎原生桥或 Playwright 真实键鼠事件注入'],
        ['4 套复用底座', 'Universal H5 (336) · Node 核 (9) · PvE 赛 (6) · Native 60Hz (6)']
      ],
      packetTitle: '真实通信 · ① 零 OCR 题面观测（sy80-25）',
      packet: [
        '{',
        '  "game_id": "sy80-25",',
        '  "turn": "1/2",',
        '  "detected_score": 0,',
        '  "canvas": { "w": 500, "h": 500 },',
        '  "dom_buttons": [{ "name": "start", "nx": 0.50, "ny": 0.62 }],',
        '  "clock_lockstep": true',
        '}'
      ].join('\n')
    },
    {
      id: 'protocol',
      index: '03',
      label: '统一动作总线 · Action Bus',
      short: '统一手柄 (6原语)',
      summary: '所有异构游戏收口到恒定极简控制接口——像人类玩百款游戏始终只用同一套键鼠。',
      specs: [
        ['通用 H5 (336 款)', 'click_object · click_norm · drag_norm · press_key · hold_keys · wait_ticks'],
        ['Node / PvE (15 款)', '引擎下发 legal_actions 合法选单，模型仅返回 1 个 action_id'],
        ['外部 MCP 收口', '恒定 4 工具：list_games · start_game · observe · step（永不膨胀）']
      ],
      packetTitle: '真实通信 · ② 模型交出的动作答题卡',
      packet: [
        '// 通用 H5（336 款共用 6 原语）',
        '{ "action": "press_key", "args": { "key": "ArrowLeft", "hold_ms": 180 } }',
        '',
        '// Node 回合核（15 款离散选单）',
        '{ "action_id": "a0", "label": "吃 5筒6筒7筒" }'
      ].join('\n')
    },
    {
      id: 'agent',
      index: '04',
      label: '待测层与双轴公平锁 · Agent & LLM',
      short: '双轴公平锁',
      summary: '物理隔离模型与宿主机（0 壳/文件权限），严格拆分「测模型」与「测框架」两条实验轴。',
      specs: [
        ['轴 A · 测模型', 'SAME_HARNESS_CROSS_MODEL：锁死提示词、工具白名单与种子，只换模型'],
        ['轴 B · 测框架', 'SAME_MODEL_CROSS_HARNESS：锁死模型基座与种子，只换 Agent 脚手架'],
        ['全量可复现', '每局产出脱敏 JSONL 轨迹 -> Glicko-2 算分 -> 零胶水 60fps 视频']
      ],
      packetTitle: '公平门禁 · 双轴控制变量配置',
      packet: [
        '{',
        '  "axis_model_eval":   "SAME_HARNESS_CROSS_MODEL",',
        '  "axis_harness_eval": "SAME_MODEL_CROSS_HARNESS",',
        '  "sandbox":           { "shell": false, "fs_read": false, "ocr": false },',
        '  "ledger":            "jsonl -> Glicko-2 Elo + 60fps replay2video"',
        '}'
      ].join('\n')
    }
  ];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      '.ma-arch-root {',
      '  --ad-bg: #FFFFFF;',
      '  --ad-surface: #F9F9F9;',
      '  --ad-hover: #F3F3F3;',
      '  --ad-selected: #EEEFEF;',
      '  --ad-line: #E5E7EB;',
      '  --ad-line-strong: #D1D5DB;',
      '  --ad-ink: #202123;',
      '  --ad-body: #4E5052;',
      '  --ad-muted: #646669;',
      '  --ad-accent: #191C1D;',
      '  --ad-accent-soft: #2563EB;',
      '  --ad-code-bg: #14171C;',
      '  --ad-code-ink: #E5E7EB;',
      '  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif;',
      '  color: var(--ad-body);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 14px;',
      '  min-width: 0;',
      '}',
      '.ma-arch-root[data-theme="dark"], [data-theme="dark"] .ma-arch-root {',
      '  --ad-bg: #0B0D10;',
      '  --ad-surface: #14171C;',
      '  --ad-hover: #1B1F26;',
      '  --ad-selected: #222730;',
      '  --ad-line: #262C36;',
      '  --ad-line-strong: #374151;',
      '  --ad-ink: #F3F4F6;',
      '  --ad-body: #D1D5DB;',
      '  --ad-muted: #9CA3AF;',
      '  --ad-accent: #F3F4F6;',
      '  --ad-accent-soft: #60A5FA;',
      '  --ad-code-bg: #0F1216;',
      '  --ad-code-ink: #E5E7EB;',
      '}',
      '.ma-arch-head {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: baseline;',
      '  justify-content: space-between;',
      '  gap: 6px 16px;',
      '}',
      '.ma-arch-heading {',
      '  margin: 0;',
      '  font-size: 15px;',
      '  font-weight: 700;',
      '  color: var(--ad-ink);',
      '  letter-spacing: -0.015em;',
      '}',
      '.ma-arch-sub {',
      '  margin: 0;',
      '  font-size: 12px;',
      '  color: var(--ad-muted);',
      '}',
      /* SVG Diagram Frame */
      '.ma-arch-canvas-wrap {',
      '  background: var(--ad-surface);',
      '  border: 1px solid var(--ad-line);',
      '  border-radius: 8px;',
      '  padding: 12px 10px;',
      '  overflow-x: auto;',
      '}',
      '.ma-arch-svg {',
      '  display: block;',
      '  width: 100%;',
      '  min-width: 680px;',
      '  height: auto;',
      '  user-select: none;',
      '}',
      '.ma-arch-svg .ad-node {',
      '  cursor: pointer;',
      '  outline: none;',
      '}',
      '.ma-arch-svg .ad-node-box {',
      '  fill: var(--ad-bg);',
      '  stroke: var(--ad-line-strong);',
      '  stroke-width: 1.25;',
      '  transition: stroke 140ms ease, fill 140ms ease;',
      '}',
      '.ma-arch-svg .ad-node:hover .ad-node-box {',
      '  stroke: var(--ad-ink);',
      '}',
      '.ma-arch-svg .ad-node.is-active .ad-node-box {',
      '  stroke: var(--ad-accent-soft);',
      '  stroke-width: 2;',
      '}',
      '.ma-arch-svg .ad-node:focus-visible .ad-node-box {',
      '  stroke: var(--ad-accent-soft);',
      '  stroke-width: 2.5;',
      '}',
      '.ma-arch-svg .ad-node-head {',
      '  fill: var(--ad-ink);',
      '  font-size: 13.5px;',
      '  font-weight: 700;',
      '}',
      '.ma-arch-svg .ad-node-tag {',
      '  fill: var(--ad-muted);',
      '  font-size: 11px;',
      '  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;',
      '}',
      '.ma-arch-svg .ad-row-k {',
      '  fill: var(--ad-body);',
      '  font-size: 11.5px;',
      '}',
      '.ma-arch-svg .ad-row-v {',
      '  fill: var(--ad-ink);',
      '  font-size: 11.5px;',
      '  font-weight: 600;',
      '  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;',
      '}',
      '.ma-arch-svg .ad-sep {',
      '  stroke: var(--ad-line);',
      '  stroke-width: 1;',
      '}',
      '.ma-arch-svg .ad-wire {',
      '  stroke: var(--ad-muted);',
      '  stroke-width: 1.4;',
      '  fill: none;',
      '  transition: stroke 140ms ease, stroke-width 140ms ease;',
      '}',
      '.ma-arch-svg .ad-wire.is-hot {',
      '  stroke: var(--ad-accent-soft);',
      '  stroke-width: 2;',
      '}',
      '.ma-arch-svg .ad-wire-lbl {',
      '  fill: var(--ad-muted);',
      '  font-size: 10.5px;',
      '  font-weight: 500;',
      '}',
      '.ma-arch-svg .ad-wire-lbl.is-hot {',
      '  fill: var(--ad-accent-soft);',
      '  font-weight: 600;',
      '}',
      '.ma-arch-svg .ad-head-def {',
      '  fill: var(--ad-muted);',
      '}',
      '.ma-arch-svg .ad-head-accent {',
      '  fill: var(--ad-accent-soft);',
      '}',
      /* Module Tabs Strip (Borderless Codex Gray) */
      '.ma-arch-tabs {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  gap: 4px;',
      '  border-bottom: 1px solid var(--ad-line);',
      '  padding-bottom: 8px;',
      '}',
      '.ma-arch-tab {',
      '  border: 0;',
      '  box-shadow: none;',
      '  background: transparent;',
      '  color: var(--ad-body);',
      '  font-size: 12.5px;',
      '  font-weight: 500;',
      '  padding: 6px 11px;',
      '  border-radius: 6px;',
      '  cursor: pointer;',
      '  min-height: 32px;',
      '  transition: background 140ms ease, color 140ms ease;',
      '}',
      '.ma-arch-tab:hover {',
      '  background: var(--ad-hover);',
      '  color: var(--ad-ink);',
      '}',
      '.ma-arch-tab[aria-selected="true"] {',
      '  background: var(--ad-selected);',
      '  color: var(--ad-ink);',
      '  font-weight: 650;',
      '}',
      '.ma-arch-tab:focus-visible {',
      '  outline: 2px solid var(--ad-accent-soft);',
      '  outline-offset: 2px;',
      '}',
      /* Clean 2-Column Inspector (No nested card boxes!) */
      '.ma-arch-inspector {',
      '  display: grid;',
      '  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);',
      '  gap: 16px 24px;',
      '  align-items: start;',
      '}',
      '.ma-arch-spec-col {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '  min-width: 0;',
      '}',
      '.ma-arch-summary {',
      '  margin: 0;',
      '  font-size: 13px;',
      '  color: var(--ad-ink);',
      '  font-weight: 500;',
      '  line-height: 1.55;',
      '}',
      '.ma-arch-dl {',
      '  margin: 0;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 8px;',
      '}',
      '.ma-arch-dl-row {',
      '  display: grid;',
      '  grid-template-columns: 108px minmax(0, 1fr);',
      '  gap: 10px;',
      '  padding-top: 8px;',
      '  border-top: 1px solid var(--ad-line);',
      '  font-size: 12px;',
      '  line-height: 1.5;',
      '}',
      '.ma-arch-dl-row dt {',
      '  font-weight: 600;',
      '  color: var(--ad-ink);',
      '  margin: 0;',
      '}',
      '.ma-arch-dl-row dd {',
      '  margin: 0;',
      '  color: var(--ad-body);',
      '  word-break: break-word;',
      '}',
      '.ma-arch-wire-col {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 6px;',
      '  min-width: 0;',
      '}',
      '.ma-arch-wire-head {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '}',
      '.ma-arch-wire-title {',
      '  font-size: 12px;',
      '  font-weight: 600;',
      '  color: var(--ad-muted);',
      '}',
      '.ma-arch-copy {',
      '  border: 0;',
      '  box-shadow: none;',
      '  background: var(--ad-surface);',
      '  color: var(--ad-ink);',
      '  font-size: 11.5px;',
      '  font-weight: 500;',
      '  padding: 4px 10px;',
      '  border-radius: 5px;',
      '  cursor: pointer;',
      '  min-height: 28px;',
      '}',
      '.ma-arch-copy:hover { background: var(--ad-selected); }',
      '.ma-arch-copy:focus-visible { outline: 2px solid var(--ad-accent-soft); outline-offset: 2px; }',
      '.ma-arch-pre {',
      '  margin: 0;',
      '  padding: 12px 14px;',
      '  border-radius: 8px;',
      '  background: var(--ad-code-bg);',
      '  color: var(--ad-code-ink);',
      '  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;',
      '  font-size: 11.5px;',
      '  line-height: 1.55;',
      '  white-space: pre-wrap;',
      '  word-break: break-word;',
      '  overflow-x: auto;',
      '}',
      '@media (max-width: 860px) {',
      '  .ma-arch-inspector { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-arch-dl-row { grid-template-columns: minmax(0, 1fr); gap: 2px; }',
      '  .ma-arch-tab, .ma-arch-copy { min-height: 44px; }',
      '}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function buildSvg(activeId, uid) {
    var isBank = activeId === 'bank';
    var isHarness = activeId === 'harness';
    var isProtocol = activeId === 'protocol';
    var isAgent = activeId === 'agent';

    var hotLeft = isBank || isHarness || isProtocol;
    var hotRight = isHarness || isAgent || isProtocol;
    var hotDown = isHarness || isProtocol || isAgent;

    var mkDef = 'maArr_' + uid;
    var mkHot = 'maArrHot_' + uid;

    return [
      '<svg class="ma-arch-svg" viewBox="0 0 1080 326" role="img" aria-label="MotionArena 四层模块化架构图：题库层、考场底座、统一动作总线与双轴待测层">',
      '  <defs>',
      '    <marker id="' + mkDef + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">',
      '      <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" class="ad-head-def"/>',
      '    </marker>',
      '    <marker id="' + mkHot + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">',
      '      <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" class="ad-head-accent"/>',
      '    </marker>',
      '  </defs>',

      // Module 01: Game Bank
      '  <g class="ad-node' + (isBank ? ' is-active' : '') + '" data-arch-node="bank" tabindex="0" role="button" aria-label="查看 01 题库层">',
      '    <rect class="ad-node-box" x="16" y="18" width="286" height="174" rx="8"/>',
      '    <text class="ad-node-tag" x="32" y="40">01 · ENVIRONMENT</text>',
      '    <text class="ad-node-head" x="32" y="61">题库层 · Game Bank</text>',
      '    <line class="ad-sep" x1="32" y1="74" x2="286" y2="74"/>',
      '    <text class="ad-row-k" x="32" y="98">离线 H5 / Vault 街机</text><text class="ad-row-v" x="286" y="98" text-anchor="end">336 款</text>',
      '    <text class="ad-row-k" x="32" y="128">Node 真核 / PvE 回合</text><text class="ad-row-v" x="286" y="128" text-anchor="end">15 款</text>',
      '    <text class="ad-row-k" x="32" y="158">原生 60Hz 竞技母引擎</text><text class="ad-row-v" x="286" y="158" text-anchor="end">6 款</text>',
      '    <text class="ad-node-tag" x="32" y="181">只出考题 · 不注册 357 工具</text>',
      '  </g>',

      // Wires Left <-> Center
      '  <line class="ad-wire' + (hotLeft ? ' is-hot' : '') + '" x1="302" y1="76" x2="394" y2="76" marker-end="url(#' + (hotLeft ? mkHot : mkDef) + ')"/>',
      '  <text class="ad-wire-lbl' + (hotLeft ? ' is-hot' : '') + '" x="348" y="68" text-anchor="middle">① 零 OCR 状态</text>',
      '  <line class="ad-wire' + (hotLeft ? ' is-hot' : '') + '" x1="396" y1="146" x2="304" y2="146" marker-end="url(#' + (hotLeft ? mkHot : mkDef) + ')"/>',
      '  <text class="ad-wire-lbl' + (hotLeft ? ' is-hot' : '') + '" x="348" y="138" text-anchor="middle">④ 真机键鼠注入</text>',

      // Module 02: Eval Harness
      '  <g class="ad-node' + (isHarness ? ' is-active' : '') + '" data-arch-node="harness" tabindex="0" role="button" aria-label="查看 02 考场底座">',
      '    <rect class="ad-node-box" x="396" y="18" width="288" height="174" rx="8"/>',
      '    <text class="ad-node-tag" x="412" y="40">02 · EVAL HARNESS</text>',
      '    <text class="ad-node-head" x="412" y="61">考场底座（眼睛 + 双手）</text>',
      '    <line class="ad-sep" x1="412" y1="74" x2="668" y2="74"/>',
      '    <text class="ad-row-k" x="412" y="98">Universal H5 浏览器桥</text><text class="ad-row-v" x="668" y="98" text-anchor="end">DOM + Canvas</text>',
      '    <text class="ad-row-k" x="412" y="128">Node / PvE 权威裁判机</text><text class="ad-row-v" x="668" y="128" text-anchor="end">Seed 锁步</text>',
      '    <text class="ad-row-k" x="412" y="158">60Hz Lockstep / 托管</text><text class="ad-row-v" x="668" y="158" text-anchor="end">思考暂停时钟</text>',
      '    <text class="ad-node-tag" x="412" y="181">全库仅复用 4 套标准底座</text>',
      '  </g>',

      // Wires Center <-> Right
      '  <line class="ad-wire' + (hotRight ? ' is-hot' : '') + '" x1="684" y1="76" x2="776" y2="76" marker-end="url(#' + (hotRight ? mkHot : mkDef) + ')"/>',
      '  <text class="ad-wire-lbl' + (hotRight ? ' is-hot' : '') + '" x="730" y="68" text-anchor="middle">② 题面 JSON</text>',
      '  <line class="ad-wire' + (hotRight ? ' is-hot' : '') + '" x1="778" y1="146" x2="686" y2="146" marker-end="url(#' + (hotRight ? mkHot : mkDef) + ')"/>',
      '  <text class="ad-wire-lbl' + (hotRight ? ' is-hot' : '') + '" x="730" y="138" text-anchor="middle">③ 动作答题卡</text>',

      // Module 04: Agent & LLM
      '  <g class="ad-node' + (isAgent ? ' is-active' : '') + '" data-arch-node="agent" tabindex="0" role="button" aria-label="查看 04 待测层与双轴公平锁">',
      '    <rect class="ad-node-box" x="778" y="18" width="286" height="174" rx="8"/>',
      '    <text class="ad-node-tag" x="794" y="40">04 · AGENT &amp; LLM</text>',
      '    <text class="ad-node-head" x="794" y="61">待测层 · 双轴控制变量</text>',
      '    <line class="ad-sep" x1="794" y1="74" x2="1048" y2="74"/>',
      '    <text class="ad-row-k" x="794" y="98">Bench-369 测模型</text><text class="ad-row-v" x="1048" y="98" text-anchor="end">锁框架换模型</text>',
      '    <text class="ad-row-k" x="794" y="128">Cross-Harness 测框架</text><text class="ad-row-v" x="1048" y="128" text-anchor="end">锁模型换框架</text>',
      '    <text class="ad-row-k" x="794" y="158">物理沙箱边界</text><text class="ad-row-v" x="1048" y="158" text-anchor="end">0 壳 · 0 读盘</text>',
      '    <text class="ad-node-tag" x="794" y="181">模型只看题面 · 只交 JSON</text>',
      '  </g>',

      // Vertical wire down to Protocol & Ledger
      '  <line class="ad-wire' + (hotDown ? ' is-hot' : '') + '" x1="540" y1="192" x2="540" y2="232" marker-end="url(#' + (hotDown ? mkHot : mkDef) + ')"/>',
      '  <text class="ad-wire-lbl' + (hotDown ? ' is-hot' : '') + '" x="550" y="216">⑤ 协议校验与开源落盘</text>',

      // Module 03: Unified Action Bus & Ledger
      '  <g class="ad-node' + (isProtocol ? ' is-active' : '') + '" data-arch-node="protocol" tabindex="0" role="button" aria-label="查看 03 统一动作总线">',
      '    <rect class="ad-node-box" x="16" y="234" width="1048" height="76" rx="8"/>',
      '    <text class="ad-node-tag" x="34" y="257">03 · UNIFIED ACTION BUS &amp; OPEN LEDGER</text>',
      '    <text class="ad-row-v" x="34" y="287">H5 6 原语: click / drag / key / wait</text>',
      '    <line class="ad-sep" x1="365" y1="248" x2="365" y2="298"/>',
      '    <text class="ad-row-v" x="385" y="287">Node 选单: action_id · MCP 4 工具</text>',
      '    <line class="ad-sep" x1="715" y1="248" x2="715" y2="298"/>',
      '    <text class="ad-row-v" x="735" y="287">JSONL 轨迹 -> Glicko-2 / 60fps 复现</text>',
      '  </g>',
      '</svg>'
    ].join('\n');
  }

  function findModule(id) {
    for (var i = 0; i < MODULES.length; i++) {
      if (MODULES[i].id === id) return MODULES[i];
    }
    return MODULES[0];
  }

  function copyWithFallback(text, done) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { fallback(text, done); });
      return;
    }
    fallback(text, done);
  }
  function fallback(text, done) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      done(Boolean(ok));
    } catch (_) {
      done(false);
    }
  }

  var seq = 0;

  function mount(containerEl, opts) {
    if (!containerEl) return null;
    injectStyles();
    opts = opts || {};
    var uid = 'ad' + (++seq);
    var activeId = opts.initialModule || 'harness';
    var hideHeader = Boolean(opts.hideHeader);
    var theme = opts.theme || '';
    var copyTimer = null;

    function render() {
      var mod = findModule(activeId);
      var tabsHtml = MODULES.map(function (m) {
        return '<button type="button" class="ma-arch-tab" role="tab" data-arch-tab="' + m.id + '" aria-selected="' + (m.id === activeId ? 'true' : 'false') + '">' +
          esc(m.index + ' ' + m.short) + '</button>';
      }).join('');

      var specsHtml = mod.specs.map(function (pair) {
        return '<div class="ma-arch-dl-row"><dt>' + esc(pair[0]) + '</dt><dd>' + esc(pair[1]) + '</dd></div>';
      }).join('');

      containerEl.innerHTML = [
        '<div class="ma-arch-root"' + (theme ? ' data-theme="' + esc(theme) + '"' : '') + '>',
        hideHeader ? '' : [
          '  <div class="ma-arch-head">',
          '    <h2 class="ma-arch-heading">系统架构 · 题库 / 底座 / 统一手柄 / 双轴公平锁</h2>',
          '    <p class="ma-arch-sub">点击架构图任意模块，查看该层边界与真实通信报文</p>',
          '  </div>'
        ].join('\n'),
        '  <div class="ma-arch-canvas-wrap">' + buildSvg(activeId, uid) + '</div>',
        '  <div class="ma-arch-tabs" role="tablist" aria-label="架构模块切换">' + tabsHtml + '</div>',
        '  <div class="ma-arch-inspector">',
        '    <div class="ma-arch-spec-col">',
        '      <p class="ma-arch-summary">' + esc(mod.summary) + '</p>',
        '      <dl class="ma-arch-dl">' + specsHtml + '</dl>',
        '    </div>',
        '    <div class="ma-arch-wire-col">',
        '      <div class="ma-arch-wire-head">',
        '        <span class="ma-arch-wire-title">' + esc(mod.packetTitle) + '</span>',
        '        <button type="button" class="ma-arch-copy" data-arch-copy="1">复制报文</button>',
        '      </div>',
        '      <pre class="ma-arch-pre">' + esc(mod.packet) + '</pre>',
        '    </div>',
        '  </div>',
        '</div>'
      ].join('\n');
    }

    function onClick(e) {
      var tab = e.target.closest ? e.target.closest('[data-arch-tab]') : null;
      if (tab) {
        activeId = tab.getAttribute('data-arch-tab');
        render();
        return;
      }
      var node = e.target.closest ? e.target.closest('[data-arch-node]') : null;
      if (node) {
        activeId = node.getAttribute('data-arch-node');
        render();
        return;
      }
      var copyBtn = e.target.closest ? e.target.closest('[data-arch-copy]') : null;
      if (copyBtn) {
        var mod = findModule(activeId);
        copyWithFallback(mod.packet, function (ok) {
          copyBtn.textContent = ok ? '已复制' : '复制失败';
          if (copyTimer) clearTimeout(copyTimer);
          copyTimer = setTimeout(function () {
            if (copyBtn) copyBtn.textContent = '复制报文';
          }, 1800);
        });
      }
    }

    function onKeyDown(e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var node = e.target.closest ? e.target.closest('[data-arch-node]') : null;
      if (!node) return;
      e.preventDefault();
      activeId = node.getAttribute('data-arch-node');
      render();
    }

    containerEl.addEventListener('click', onClick);
    containerEl.addEventListener('keydown', onKeyDown);
    render();

    return {
      setModule: function (id) { activeId = id; render(); },
      destroy: function () {
        if (copyTimer) clearTimeout(copyTimer);
        containerEl.removeEventListener('click', onClick);
        containerEl.removeEventListener('keydown', onKeyDown);
        containerEl.innerHTML = '';
      }
    };
  }

  root.MotionArenaV3.archDiagram = {
    version: VERSION,
    mount: mount
  };
})(typeof window !== 'undefined' ? window : null);
