/* MotionArena v3.2 — Visual-First Modular Architecture Schematic
 * Namespace: window.MotionArenaV3.archDiagram = { mount(containerEl, opts), version }
 * Classic IIFE, zero ES modules, zero external dependencies, Codex Gray light + Carbon dark.
 * Design: Blueprint dot-grid SVG, geometric icons, tabular hero figures, node ports,
 * single-line interactive readout bar, on-demand JSON wire packet.
 */
(function (root) {
  'use strict';

  if (!root || typeof document === 'undefined') return;
  root.MotionArenaV3 = root.MotionArenaV3 || {};

  var VERSION = '3.2.0';
  var STYLE_ID = 'ma-v3-arch-diagram-style';

  var MODULES = [
    {
      id: 'bank',
      index: '01',
      title: '题库层',
      line: '游戏只是考卷，不注册 357 套专属工具。',
      meta: 'H5 336 · Node/PvE 15 · Native 6',
      packetTitle: '题库清单 · tiered_catalog.v3.1',
      packet: [
        '{',
        '  "game_id": "sy80-25",',
        '  "tier": "tier_s",',
        '  "adapter_type": "universal_h5",',
        '  "score_mode": "deterministic_js",',
        '  "ocr_dependency": false',
        '}'
      ].join('\n')
    },
    {
      id: 'harness',
      index: '02',
      title: '考场底座',
      line: '4 套底座直读 DOM/引擎状态，锁步暂停时钟。',
      meta: 'Universal H5 · Node 核 · PvE · 60Hz',
      packetTitle: '零 OCR 观测 · observation',
      packet: [
        '{',
        '  "game_id": "sy80-25",',
        '  "detected_score": 0,',
        '  "dom_buttons": [{ "name": "start", "nx": 0.50, "ny": 0.62 }],',
        '  "clock_lockstep": true',
        '}'
      ].join('\n')
    },
    {
      id: 'protocol',
      index: '03',
      title: '统一手柄 & 账本',
      line: '全库收敛为 6 个键鼠原语与 4 个 MCP 工具。',
      meta: 'click · drag · key · wait · action_id',
      packetTitle: '动作报文 · action',
      packet: [
        '// H5 6 原语 (336 款共用)',
        '{ "action": "press_key", "args": { "key": "ArrowLeft", "hold_ms": 180 } }',
        '',
        '// Node 回合选单 (15 款)',
        '{ "action_id": "a0" }'
      ].join('\n')
    },
    {
      id: 'agent',
      index: '04',
      title: '待测层 · 双轴锁',
      line: '锁框架测模型、锁模型测框架，0 壳 0 读盘。',
      meta: 'SAME_HARNESS · SAME_MODEL · JSONL',
      packetTitle: '双轴公平门禁 · fairness_locks',
      packet: [
        '{',
        '  "model_eval":   "SAME_HARNESS_CROSS_MODEL",',
        '  "harness_eval": "SAME_MODEL_CROSS_HARNESS",',
        '  "sandbox":      { "shell": false, "fs_read": false, "ocr": false }',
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
    var old = document.getElementById(STYLE_ID);
    if (old) old.remove();
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      '.ma-arch-root {',
      '  --ad-bg: #FFFFFF;',
      '  --ad-surface: #FAFAFA;',
      '  --ad-hover: #F3F4F6;',
      '  --ad-selected: #ECEEF2;',
      '  --ad-dot: #D4D4D8;',
      '  --ad-line: #E5E7EB;',
      '  --ad-line-strong: #D1D5DB;',
      '  --ad-ink: #18181B;',
      '  --ad-body: #52525B;',
      '  --ad-muted: #71717A;',
      '  --ad-accent: #2563EB;',
      '  --ad-accent-tint: rgba(37, 99, 235, 0.06);',
      '  --ad-code-bg: #14171C;',
      '  --ad-code-ink: #E5E7EB;',
      '  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif;',
      '  color: var(--ad-body);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '  min-width: 0;',
      '}',
      '.ma-arch-root[data-theme="dark"], [data-theme="dark"] .ma-arch-root {',
      '  --ad-bg: #0E1116;',
      '  --ad-surface: #141820;',
      '  --ad-hover: #1C212C;',
      '  --ad-selected: #232936;',
      '  --ad-dot: #2A313E;',
      '  --ad-line: #232A35;',
      '  --ad-line-strong: #323B49;',
      '  --ad-ink: #F4F4F5;',
      '  --ad-body: #D4D4D8;',
      '  --ad-muted: #9CA3AF;',
      '  --ad-accent: #60A5FA;',
      '  --ad-accent-tint: rgba(96, 165, 250, 0.10);',
      '  --ad-code-bg: #0B0E13;',
      '  --ad-code-ink: #E5E7EB;',
      '}',
      '.ma-arch-head {',
      '  display: flex;',
      '  align-items: baseline;',
      '  justify-content: space-between;',
      '  gap: 12px;',
      '}',
      '.ma-arch-heading {',
      '  margin: 0;',
      '  font-size: 14px;',
      '  font-weight: 650;',
      '  color: var(--ad-ink);',
      '  letter-spacing: -0.01em;',
      '}',
      '.ma-arch-hint {',
      '  font-size: 12px;',
      '  color: var(--ad-muted);',
      '}',
      /* Blueprint Canvas */
      '.ma-arch-canvas-wrap {',
      '  background: var(--ad-surface);',
      '  border: 1px solid var(--ad-line);',
      '  border-radius: 8px;',
      '  padding: 6px;',
      '  overflow-x: auto;',
      '}',
      '.ma-arch-svg {',
      '  display: block;',
      '  width: 100%;',
      '  min-width: 700px;',
      '  height: auto;',
      '  user-select: none;',
      '}',
      '.ma-arch-svg .ad-dot { fill: var(--ad-dot); }',
      '.ma-arch-svg .ad-node { cursor: pointer; outline: none; }',
      '.ma-arch-svg .ad-box {',
      '  fill: var(--ad-bg);',
      '  stroke: var(--ad-line-strong);',
      '  stroke-width: 1.2;',
      '  transition: stroke 150ms ease, fill 150ms ease;',
      '}',
      '.ma-arch-svg .ad-node:hover .ad-box { stroke: var(--ad-ink); }',
      '.ma-arch-svg .ad-node.is-active .ad-box {',
      '  stroke: var(--ad-accent);',
      '  stroke-width: 1.8;',
      '  fill: var(--ad-bg);',
      '}',
      '.ma-arch-svg .ad-node:focus-visible .ad-box {',
      '  stroke: var(--ad-accent);',
      '  stroke-width: 2.4;',
      '}',
      '.ma-arch-svg .ad-icon-bg {',
      '  fill: var(--ad-surface);',
      '  stroke: var(--ad-line);',
      '  stroke-width: 1;',
      '}',
      '.ma-arch-svg .ad-node.is-active .ad-icon-bg {',
      '  fill: var(--ad-accent-tint);',
      '  stroke: var(--ad-accent);',
      '}',
      '.ma-arch-svg .ad-icon {',
      '  fill: none;',
      '  stroke: var(--ad-ink);',
      '  stroke-width: 1.6;',
      '  stroke-linecap: round;',
      '  stroke-linejoin: round;',
      '}',
      '.ma-arch-svg .ad-node.is-active .ad-icon { stroke: var(--ad-accent); }',
      '.ma-arch-svg .ad-num {',
      '  fill: var(--ad-ink);',
      '  font-size: 21px;',
      '  font-weight: 700;',
      '  letter-spacing: -0.02em;',
      '  font-variant-numeric: tabular-nums;',
      '}',
      '.ma-arch-svg .ad-node.is-active .ad-num { fill: var(--ad-accent); }',
      '.ma-arch-svg .ad-title {',
      '  fill: var(--ad-ink);',
      '  font-size: 14px;',
      '  font-weight: 650;',
      '}',
      '.ma-arch-svg .ad-sub {',
      '  fill: var(--ad-muted);',
      '  font-size: 11.5px;',
      '  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;',
      '}',
      '.ma-arch-svg .ad-bus-token {',
      '  fill: var(--ad-body);',
      '  font-size: 12px;',
      '  font-weight: 550;',
      '  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;',
      '}',
      '.ma-arch-svg .ad-bus-sep { stroke: var(--ad-line); stroke-width: 1; }',
      '.ma-arch-svg .ad-port { fill: var(--ad-bg); stroke: var(--ad-line-strong); stroke-width: 1.3; }',
      '.ma-arch-svg .ad-port.is-hot { stroke: var(--ad-accent); fill: var(--ad-accent); }',
      '.ma-arch-svg .ad-wire {',
      '  stroke: var(--ad-line-strong);',
      '  stroke-width: 1.4;',
      '  fill: none;',
      '  transition: stroke 150ms ease;',
      '}',
      '.ma-arch-svg .ad-wire.is-hot {',
      '  stroke: var(--ad-accent);',
      '  stroke-width: 1.8;',
      '}',
      '.ma-arch-svg .ad-pill-bg {',
      '  fill: var(--ad-surface);',
      '  stroke: var(--ad-line);',
      '  stroke-width: 1;',
      '}',
      '.ma-arch-svg .ad-pill-bg.is-hot {',
      '  fill: var(--ad-bg);',
      '  stroke: var(--ad-accent);',
      '}',
      '.ma-arch-svg .ad-pill-txt {',
      '  fill: var(--ad-muted);',
      '  font-size: 10.5px;',
      '  font-weight: 500;',
      '}',
      '.ma-arch-svg .ad-pill-txt.is-hot {',
      '  fill: var(--ad-accent);',
      '  font-weight: 600;',
      '}',
      '.ma-arch-svg .ad-arr-def { fill: var(--ad-line-strong); }',
      '.ma-arch-svg .ad-arr-hot { fill: var(--ad-accent); }',
      /* Ultra-slim Single-Line Readout Strip */
      '.ma-arch-bar {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px 16px;',
      '  padding: 2px 2px 0;',
      '}',
      '.ma-arch-bar-left {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: baseline;',
      '  gap: 4px 12px;',
      '  min-width: 0;',
      '}',
      '.ma-arch-idx {',
      '  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;',
      '  font-size: 11.5px;',
      '  font-weight: 600;',
      '  color: var(--ad-accent);',
      '}',
      '.ma-arch-line {',
      '  font-size: 13px;',
      '  font-weight: 550;',
      '  color: var(--ad-ink);',
      '}',
      '.ma-arch-meta {',
      '  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;',
      '  font-size: 11.5px;',
      '  color: var(--ad-muted);',
      '}',
      '.ma-arch-bar-right {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  flex-shrink: 0;',
      '}',
      '.ma-arch-btn {',
      '  border: 0;',
      '  box-shadow: none;',
      '  background: var(--ad-hover);',
      '  color: var(--ad-ink);',
      '  font-size: 12px;',
      '  font-weight: 500;',
      '  padding: 5px 10px;',
      '  border-radius: 6px;',
      '  cursor: pointer;',
      '  min-height: 30px;',
      '  transition: background 140ms ease;',
      '}',
      '.ma-arch-btn:hover { background: var(--ad-selected); }',
      '.ma-arch-btn[aria-expanded="true"] { background: var(--ad-selected); font-weight: 600; }',
      '.ma-arch-btn:focus-visible { outline: 2px solid var(--ad-accent); outline-offset: 2px; }',
      /* On-demand Wire Packet */
      '.ma-arch-drawer {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 6px;',
      '}',
      '.ma-arch-drawer-head {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  font-size: 11.5px;',
      '  color: var(--ad-muted);',
      '}',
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
      '@media (max-width: 720px) {',
      '  .ma-arch-btn { min-height: 44px; padding: 8px 14px; }',
      '}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function buildSvg(activeId, uid) {
    var isBank = activeId === 'bank';
    var isHarness = activeId === 'harness';
    var isProtocol = activeId === 'protocol';
    var isAgent = activeId === 'agent';

    var hotL = isBank || isHarness || isProtocol;
    var hotR = isHarness || isAgent || isProtocol;
    var hotD = isHarness || isProtocol || isAgent;

    var pat = 'maDot_' + uid;
    var mkD = 'maArr_' + uid;
    var mkH = 'maArrH_' + uid;

    return [
      '<svg class="ma-arch-svg" viewBox="0 0 1000 246" role="img" aria-label="MotionArena 系统架构图：357 题库、4 套底座、待测模型框架与统一手柄总线">',
      '  <defs>',
      '    <pattern id="' + pat + '" width="18" height="18" patternUnits="userSpaceOnUse">',
      '      <circle cx="9" cy="9" r="0.95" class="ad-dot" opacity="0.6"/>',
      '    </pattern>',
      '    <marker id="' + mkD + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">',
      '      <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" class="ad-arr-def"/>',
      '    </marker>',
      '    <marker id="' + mkH + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">',
      '      <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" class="ad-arr-hot"/>',
      '    </marker>',
      '  </defs>',
      '  <rect x="0" y="0" width="1000" height="246" rx="6" fill="url(#' + pat + ')"/>',

      // Wires Left <-> Center
      '  <line class="ad-wire' + (hotL ? ' is-hot' : '') + '" x1="258" y1="56" x2="378" y2="56" marker-end="url(#' + (hotL ? mkH : mkD) + ')"/>',
      '  <rect class="ad-pill-bg' + (hotL ? ' is-hot' : '') + '" x="285" y="45" width="66" height="22" rx="11"/>',
      '  <text class="ad-pill-txt' + (hotL ? ' is-hot' : '') + '" x="318" y="60" text-anchor="middle">零 OCR 状态</text>',

      '  <line class="ad-wire' + (hotL ? ' is-hot' : '') + '" x1="382" y1="100" x2="262" y2="100" marker-end="url(#' + (hotL ? mkH : mkD) + ')"/>',
      '  <rect class="ad-pill-bg' + (hotL ? ' is-hot' : '') + '" x="289" y="89" width="58" height="22" rx="11"/>',
      '  <text class="ad-pill-txt' + (hotL ? ' is-hot' : '') + '" x="318" y="104" text-anchor="middle">键鼠注入</text>',

      // Wires Center <-> Right
      '  <line class="ad-wire' + (hotR ? ' is-hot' : '') + '" x1="618" y1="56" x2="738" y2="56" marker-end="url(#' + (hotR ? mkH : mkD) + ')"/>',
      '  <rect class="ad-pill-bg' + (hotR ? ' is-hot' : '') + '" x="647" y="45" width="62" height="22" rx="11"/>',
      '  <text class="ad-pill-txt' + (hotR ? ' is-hot' : '') + '" x="678" y="60" text-anchor="middle">题面 JSON</text>',

      '  <line class="ad-wire' + (hotR ? ' is-hot' : '') + '" x1="742" y1="100" x2="622" y2="100" marker-end="url(#' + (hotR ? mkH : mkD) + ')"/>',
      '  <rect class="ad-pill-bg' + (hotR ? ' is-hot' : '') + '" x="649" y="89" width="58" height="22" rx="11"/>',
      '  <text class="ad-pill-txt' + (hotR ? ' is-hot' : '') + '" x="678" y="104" text-anchor="middle">动作原语</text>',

      // Vertical Stem Center -> Bottom Bus
      '  <line class="ad-wire' + (hotD ? ' is-hot' : '') + '" x1="500" y1="136" x2="500" y2="162" marker-end="url(#' + (hotD ? mkH : mkD) + ')"/>',

      // Node 01: Game Bank
      '  <g class="ad-node' + (isBank ? ' is-active' : '') + '" data-arch-node="bank" tabindex="0" role="button" aria-pressed="' + isBank + '" aria-label="01 题库层 357 款">',
      '    <rect class="ad-box" x="24" y="20" width="232" height="114" rx="8"/>',
      '    <rect class="ad-icon-bg" x="40" y="34" width="34" height="34" rx="7"/>',
      '    <g class="ad-icon" transform="translate(47,41)">',
      '      <rect x="2" y="2" width="7" height="7" rx="1.5"/>',
      '      <rect x="11" y="2" width="7" height="7" rx="1.5"/>',
      '      <rect x="2" y="11" width="7" height="7" rx="1.5"/>',
      '      <rect x="11" y="11" width="7" height="7" rx="1.5"/>',
      '    </g>',
      '    <text class="ad-num" x="240" y="59" text-anchor="end">357</text>',
      '    <text class="ad-title" x="40" y="96">题库层</text>',
      '    <text class="ad-sub" x="40" y="116">Game Bank</text>',
      '    <circle class="ad-port' + (hotL ? ' is-hot' : '') + '" cx="256" cy="56" r="3.2"/>',
      '    <circle class="ad-port' + (hotL ? ' is-hot' : '') + '" cx="256" cy="100" r="3.2"/>',
      '  </g>',

      // Node 02: Eval Harness
      '  <g class="ad-node' + (isHarness ? ' is-active' : '') + '" data-arch-node="harness" tabindex="0" role="button" aria-pressed="' + isHarness + '" aria-label="02 考场底座 4 套">',
      '    <rect class="ad-box" x="384" y="20" width="232" height="114" rx="8"/>',
      '    <rect class="ad-icon-bg" x="400" y="34" width="34" height="34" rx="7"/>',
      '    <g class="ad-icon" transform="translate(407,41)">',
      '      <rect x="2" y="4" width="16" height="12" rx="2"/>',
      '      <circle cx="10" cy="10" r="2.6"/>',
      '      <line x1="6" y1="19" x2="14" y2="19"/>',
      '    </g>',
      '    <text class="ad-num" x="600" y="59" text-anchor="end">4 套</text>',
      '    <text class="ad-title" x="400" y="96">考场底座</text>',
      '    <text class="ad-sub" x="400" y="116">Eval Harness</text>',
      '    <circle class="ad-port' + (hotL ? ' is-hot' : '') + '" cx="384" cy="56" r="3.2"/>',
      '    <circle class="ad-port' + (hotL ? ' is-hot' : '') + '" cx="384" cy="100" r="3.2"/>',
      '    <circle class="ad-port' + (hotR ? ' is-hot' : '') + '" cx="616" cy="56" r="3.2"/>',
      '    <circle class="ad-port' + (hotR ? ' is-hot' : '') + '" cx="616" cy="100" r="3.2"/>',
      '    <circle class="ad-port' + (hotD ? ' is-hot' : '') + '" cx="500" cy="134" r="3.2"/>',
      '  </g>',

      // Node 04: Agent & LLM
      '  <g class="ad-node' + (isAgent ? ' is-active' : '') + '" data-arch-node="agent" tabindex="0" role="button" aria-pressed="' + isAgent + '" aria-label="04 待测层 双轴控制变量">',
      '    <rect class="ad-box" x="744" y="20" width="232" height="114" rx="8"/>',
      '    <rect class="ad-icon-bg" x="760" y="34" width="34" height="34" rx="7"/>',
      '    <g class="ad-icon" transform="translate(767,41)">',
      '      <line x1="3" y1="6" x2="17" y2="6"/>',
      '      <circle cx="8" cy="6" r="2.2"/>',
      '      <line x1="3" y1="14" x2="17" y2="14"/>',
      '      <circle cx="13" cy="14" r="2.2"/>',
      '    </g>',
      '    <text class="ad-num" x="960" y="59" text-anchor="end">2 轴</text>',
      '    <text class="ad-title" x="760" y="96">待测层</text>',
      '    <text class="ad-sub" x="760" y="116">Model × Harness</text>',
      '    <circle class="ad-port' + (hotR ? ' is-hot' : '') + '" cx="744" cy="56" r="3.2"/>',
      '    <circle class="ad-port' + (hotR ? ' is-hot' : '') + '" cx="744" cy="100" r="3.2"/>',
      '  </g>',

      // Node 03: Unified Action Bus & Open Ledger (h=64 -> >=44px touch height on 390px)
      '  <g class="ad-node' + (isProtocol ? ' is-active' : '') + '" data-arch-node="protocol" tabindex="0" role="button" aria-pressed="' + isProtocol + '" aria-label="03 统一手柄与开源账本">',
      '    <rect class="ad-box" x="24" y="166" width="952" height="64" rx="8"/>',
      '    <rect class="ad-icon-bg" x="40" y="181" width="34" height="34" rx="7"/>',
      '    <g class="ad-icon" transform="translate(47,188)">',
      '      <polyline points="4 7 8 10 4 13"/>',
      '      <line x1="10" y1="13" x2="16" y2="13"/>',
      '    </g>',
      '    <text class="ad-title" x="88" y="196">统一手柄 &amp; 开源账本</text>',
      '    <text class="ad-sub" x="88" y="214">Action Bus · Open Ledger</text>',
      '    <line class="ad-bus-sep" x1="358" y1="181" x2="358" y2="215"/>',
      '    <text class="ad-bus-token" x="382" y="203">6 键鼠原语</text>',
      '    <line class="ad-bus-sep" x1="518" y1="181" x2="518" y2="215"/>',
      '    <text class="ad-bus-token" x="542" y="203">4 MCP 工具</text>',
      '    <line class="ad-bus-sep" x1="686" y1="181" x2="686" y2="215"/>',
      '    <text class="ad-bus-token" x="710" y="203">JSONL → Elo / 60fps</text>',
      '    <circle class="ad-port' + (hotD ? ' is-hot' : '') + '" cx="500" cy="166" r="3.2"/>',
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
    var showPacket = Boolean(opts.defaultShowPacket);
    var theme = opts.theme || '';
    var copyTimer = null;

    function render() {
      var mod = findModule(activeId);
      containerEl.innerHTML = [
        '<div class="ma-arch-root"' + (theme ? ' data-theme="' + esc(theme) + '"' : '') + '>',
        hideHeader ? '' : [
          '  <div class="ma-arch-head">',
          '    <h2 class="ma-arch-heading">系统架构</h2>',
          '    <span class="ma-arch-hint">点击节点切换</span>',
          '  </div>'
        ].join('\n'),
        '  <div class="ma-arch-canvas-wrap">' + buildSvg(activeId, uid) + '</div>',
        '  <div class="ma-arch-bar">',
        '    <div class="ma-arch-bar-left">',
        '      <span class="ma-arch-idx">' + esc(mod.index) + '</span>',
        '      <span class="ma-arch-line">' + esc(mod.line) + '</span>',
        '      <span class="ma-arch-meta">' + esc(mod.meta) + '</span>',
        '    </div>',
        '    <div class="ma-arch-bar-right">',
        '      <button type="button" class="ma-arch-btn" data-arch-toggle="1" aria-expanded="' + (showPacket ? 'true' : 'false') + '">' + (showPacket ? '收起报文' : '协议报文 { }') + '</button>',
        '    </div>',
        '  </div>',
        showPacket ? [
          '  <div class="ma-arch-drawer">',
          '    <div class="ma-arch-drawer-head">',
          '      <span>' + esc(mod.packetTitle) + '</span>',
          '      <button type="button" class="ma-arch-btn" data-arch-copy="1">复制</button>',
          '    </div>',
          '    <pre class="ma-arch-pre">' + esc(mod.packet) + '</pre>',
          '  </div>'
        ].join('\n') : '',
        '</div>'
      ].join('\n');
    }

    function onClick(e) {
      var node = e.target.closest ? e.target.closest('[data-arch-node]') : null;
      if (node) {
        activeId = node.getAttribute('data-arch-node');
        render();
        return;
      }
      var toggle = e.target.closest ? e.target.closest('[data-arch-toggle]') : null;
      if (toggle) {
        showPacket = !showPacket;
        render();
        return;
      }
      var copyBtn = e.target.closest ? e.target.closest('[data-arch-copy]') : null;
      if (copyBtn) {
        var mod = findModule(activeId);
        copyWithFallback(mod.packet, function (ok) {
          copyBtn.textContent = ok ? '已复制' : '失败';
          if (copyTimer) clearTimeout(copyTimer);
          copyTimer = setTimeout(function () {
            if (copyBtn) copyBtn.textContent = '复制';
          }, 1600);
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
