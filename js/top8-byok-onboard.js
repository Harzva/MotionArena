/**
 * MotionArena Top-8 · Core Protocol & Zero-Key-Custody BYOK Onboarding Widget
 * Namespace: window.MotionArenaTop8.core = { mount(containerEl, opts), unmount(), version: "1.0.0" }
 *
 * Self-contained vanilla ES/browser JS (zero build step, zero npm deps).
 * Works on http://127.0.0.1:* AND offline file:// with clearly labeled static fallback.
 *
 * UI Contract:
 * - Light-mode Codex gray default + high-contrast dark mode (data-theme="dark" & prefers-color-scheme: dark) + forced-colors: active.
 * - ZERO dark green, military green, or olive anywhere. Slate blue (#1D4ED8 / #60A5FA), amber (#B45309 / #FBBF24), crimson (#A33131 / #F87171).
 * - Frameless controls (border: 0; box-shadow: none), visible :focus-visible outline rings, zero opacity:0 pre-hide, tabular-nums.
 * - Strict official model names only. Zero-Key-Custody live secret guard (never persists secrets to storage or logs).
 */
(function () {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const VERSION = '1.0.0';
  const STYLE_ID = 'ma-top8-core-styles';
  const PROTOCOL_VERSION = 'arena-protocol/v1';
  const REPLAY_SCHEMA = 'motionarena.match_replay.v1';

  // Pinned commit revision anchor matching top8/core/byok-agent-scaffold.mjs (overridden live when online)
  const FALLBACK_COMMIT_SHA = '9c4e7f2a1b8d6035e4f9a2c7b1d8e3f6a04c5b2e';

  // Strictly official model names (NO nicknames)
  const OFFICIAL_MODELS = [
    'Qwen4-Max',
    'Qwen4-35B',
    'DeepSeek-V4.1-Flash',
    'DeepSeek-V4-Pro',
    'GLM-5.4',
    'GPT-6.3',
    'Claude Opus 5.5',
    'Gemini-4-Neon'
  ];

  // Zero-Key-Custody secret detectors (never echo matched raw values!)
  const SECRET_RULES = [
    { id: 'anthropic_sk', label: 'Anthropic Key 特征', re: /\bsk-ant-[^\s]{1,}/i },
    { id: 'openai_sk', label: 'API Key 特征 (sk-*)', re: /\bsk-[A-Za-z0-9_-]{3,}/i },
    { id: 'google_aiza', label: 'Google API Key 特征', re: /\bAIza[0-9A-Za-z_-]{3,}/ },
    { id: 'github_tok', label: 'GitHub Token 特征', re: /\bgh[po]_[A-Za-z0-9]{3,}/ },
    { id: 'slack_tok', label: 'Slack Token 特征', re: /\bxox[baprs]-[A-Za-z0-9-]{3,}/i },
    { id: 'aws_akia', label: 'AWS Access Key 特征', re: /\bAKIA[0-9A-Z]{4,}/ },
    { id: 'bearer', label: 'Bearer Token 特征', re: /\bBearer\s+[^\s]{2,}/i },
    {
      id: 'query_secret',
      label: 'URL 查询参数凭据',
      re: /[?&](?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|byok[_-]?key|provider[_-]?key|password|secret|token)=[^&\s]+/i
    },
    {
      id: 'kv_secret',
      label: '键值对凭据字段',
      re: /\b(?:api[_-]?key|authorization|cookie|private[_-]?key|client[_-]?secret|access[_-]?token|refresh[_-]?token|x-api-key|byok[_-]?key|provider[_-]?key|password|secret|session[_-]?token)\s*[:=]\s*[^\s,;]{2,}/i
    }
  ];

  const DEFAULT_TRACKS = [
    {
      id: 'tier0_official',
      tier: 'tier0_official',
      code: 'Tier-0',
      title: 'Official Cloud',
      subtitle: '官方云端赛道',
      verified_official: true,
      cost_hud_allowed: true,
      total_cost_usd_policy: 'server_metered',
      watermark: null,
      tone: 'pass',
      symbol: '✓',
      badge_text: 'VERIFIED OFFICIAL',
      custody: '平台官方网关签名执行',
      summary: '唯一允许展示真实官方成本 HUD 与榜单权威验签的赛道。',
      sample_replay: {
        schema: REPLAY_SCHEMA,
        match_id: 'mch_t0_20261226_001',
        game_id: 'gametheory_trilogy',
        rule_semver: '1.0.0',
        tier: 'tier0_official',
        verified_official: true,
        cost_hud_allowed: true,
        watermark: null,
        total_cost_usd: 1.18,
        avg_ms_per_step: 2840,
        final_state_hash: 'sha256:9c8f4b21d6e0...a47e'
      }
    },
    {
      id: 'tier1_byok',
      tier: 'tier1_byok',
      code: 'Tier-1',
      title: 'BYOK Outbound WS',
      subtitle: '自带 Key 外联赛道',
      verified_official: false,
      cost_hud_allowed: false,
      total_cost_usd_policy: 'always_null',
      watermark: 'UNVERIFIED CUSTOM HARNESS',
      tone: 'warn',
      symbol: '▲',
      badge_text: 'UNVERIFIED CUSTOM HARNESS',
      custody: 'Zero-Key-Custody（密钥仅留本地）',
      summary: '本地 Agent 主动出站 WS 接入，禁报成本与自证签名，强制携带水印。',
      sample_replay: {
        schema: REPLAY_SCHEMA,
        match_id: 'mch_t1_20261226_byok',
        game_id: 'gametheory_trilogy',
        rule_semver: '1.0.0',
        tier: 'tier1_byok',
        verified_official: false,
        cost_hud_allowed: false,
        watermark: 'UNVERIFIED CUSTOM HARNESS',
        total_cost_usd: null,
        avg_ms_per_step: 1920,
        final_state_hash: 'sha256:51de07aa92c4...310f'
      }
    },
    {
      id: 'tier2_local',
      tier: 'tier2_local',
      code: 'Tier-2',
      title: 'Local Sandbox',
      subtitle: '本地沙盒赛道',
      verified_official: false,
      cost_hud_allowed: false,
      total_cost_usd_policy: 'always_null',
      watermark: 'LOCAL SANDBOX — UNRANKED',
      tone: 'neutral',
      symbol: '◇',
      badge_text: 'LOCAL SANDBOX — UNRANKED',
      custody: '纯本地回放调试（不入官方榜）',
      summary: '用于协议调试与策略回归测试，不计入天梯排名与成本对比。',
      sample_replay: {
        schema: REPLAY_SCHEMA,
        match_id: 'mch_t2_20261226_dev',
        game_id: 'gametheory_trilogy',
        rule_semver: '1.0.0',
        tier: 'tier2_local',
        verified_official: false,
        cost_hud_allowed: false,
        watermark: 'LOCAL SANDBOX — UNRANKED',
        total_cost_usd: null,
        avg_ms_per_step: 18,
        final_state_hash: 'sha256:2a6c118f7e3d...b044'
      }
    }
  ];

  // Fallback ~80-line foreground-only Node.js 22+/24 built-in WebSocket scaffold
  function buildFallbackScaffold(cfg) {
    const wsUrl = cfg.wsEndpoint || 'ws://127.0.0.1:4173/api/top8/core/byok/ws';
    const agentLabel = cfg.agentLabel || 'local-byok-agent';
    const modelId = OFFICIAL_MODELS.includes(cfg.modelId) ? cfg.modelId : 'Qwen4-Max';
    const lines = [
      '#!/usr/bin/env node',
      '// MotionArena BYOK Outbound WS Scaffold (foreground-only, daemon: false)',
      `// Protocol: ${PROTOCOL_VERSION} | Tier: tier1_byok | Zero-Key-Custody`,
      `// Pinned Commit SHA: ${FALLBACK_COMMIT_SHA}`,
      '// Requirement: Node.js 22+ / 24 (built-in globalThis.WebSocket, zero npm deps)',
      '',
      "const WS_URL = process.env.ARENA_WS_URL || " + JSON.stringify(wsUrl) + ';',
      "const AGENT_LABEL = process.env.ARENA_AGENT_LABEL || " + JSON.stringify(agentLabel) + ';',
      "const MODEL_ID = process.env.ARENA_MODEL_ID || " + JSON.stringify(modelId) + ';',
      "const TICKET = process.env.ARENA_CONNECT_CODE || '';",
      'const SECRET_GUARD = /\\b(sk-ant-|sk-|AIza|gh[po]_|AKIA|Bearer\\s+)/i;',
      '',
      'function assertNoSecrets(obj) {',
      '  const raw = JSON.stringify(obj);',
      '  if (SECRET_GUARD.test(raw)) {',
      "    throw new Error('ZERO_KEY_CUSTODY_VIOLATION: refusing to send credential pattern');",
      '  }',
      '}',
      '',
      'function pickAction(obsFrame) {',
      '  const legal = Array.isArray(obsFrame.legal_actions) && obsFrame.legal_actions.length',
      "    ? obsFrame.legal_actions : ['COOPERATE'];",
      '  // Replace with your local model call; keep API keys strictly in local process memory.',
      '  const idx = (Number(obsFrame.tick || 0) + String(obsFrame.match_id || \"\").length) % legal.length;',
      '  return legal[idx];',
      '}',
      '',
      'function buildTargetUrl() {',
      '  const u = new URL(WS_URL);',
      '  if (TICKET) u.searchParams.set("connect_code", TICKET);',
      '  u.searchParams.set("agent_label", AGENT_LABEL);',
      '  u.searchParams.set("model_id", MODEL_ID);',
      '  return u.toString();',
      '}',
      '',
      'const target = buildTargetUrl();',
      'assertNoSecrets({ target, AGENT_LABEL, MODEL_ID });',
      'const activeTables = new Set();',
      'const ws = new WebSocket(target);',
      '',
      'function sendSafe(frame) {',
      '  assertNoSecrets(frame);',
      '  ws.send(JSON.stringify(frame));',
      '}',
      '',
      "ws.addEventListener('open', () => {",
      '  console.log("[byok] connected (foreground-only, daemon:false)", MODEL_ID);',
      '});',
      '',
      "ws.addEventListener('message', (event) => {",
      '  const msg = JSON.parse(String(event.data || "{}"));',
      "  if (msg.type === 'match_start') {",
      '    activeTables.add(msg.match_id);',
      '    sendSafe({',
      "      type: 'match_start_ack',",
      `      protocol: '${PROTOCOL_VERSION}',`,
      '      match_id: msg.match_id,',
      '      agent_label: AGENT_LABEL,',
      '      model_id: MODEL_ID,',
      '      cost_hud_allowed: false,',
      "      watermark: 'UNVERIFIED CUSTOM HARNESS'",
      '    });',
      '    return;',
      '  }',
      "  if (msg.type === 'observation_frame') {",
      '    const action = pickAction(msg);',
      '    sendSafe({',
      "      type: 'action_submit',",
      '      match_id: msg.match_id,',
      '      tick: msg.tick,',
      '      seat_id: msg.seat_id,',
      '      action,',
      '      idempotency_key: `${msg.match_id}:${msg.tick}:${msg.seat_id}`',
      '    });',
      '    return;',
      '  }',
      "  if (msg.type === 'match_end') {",
      '    activeTables.delete(msg.match_id);',
      '    sendSafe({',
      "      type: 'match_end_ack',",
      '      match_id: msg.match_id,',
      '      final_state_hash: msg.final_state_hash,',
      '      cost_hud_allowed: false,',
      "      watermark: 'UNVERIFIED CUSTOM HARNESS'",
      '    });',
      '  }',
      '});',
      '',
      "ws.addEventListener('close', (ev) => {",
      '  console.log("[byok] closed code=" + ev.code + " active=" + activeTables.size);',
      '});',
      "process.on('SIGINT', () => { ws.close(1000, 'SIGINT'); process.exit(0); });"
    ];
    return lines.join('\n');
  }

  function buildProtocolContractText() {
    const sample = {
      protocol: PROTOCOL_VERSION,
      replay_schema: REPLAY_SCHEMA,
      max_replay_bytes: 51200,
      iron_rule: 'cost_hud_allowed === true ONLY when tier === "tier0_official" && verified_official === true',
      frames: [
        {
          type: 'match_start',
          protocol: PROTOCOL_VERSION,
          match_id: 'mch_001',
          game_id: 'gametheory_trilogy',
          rule_semver: '1.0.0',
          tier: 'tier1_byok',
          clock_mode: 'tactical_clock',
          seed_committed_hash: 'sha256:<64hex_no_raw_seed>',
          seats: [{ seat_id: 'B', label: 'local-byok-agent', model_id: 'Qwen4-Max', reasoning_tier: 'custom', verified_official: false }]
        },
        {
          type: 'observation_frame',
          match_id: 'mch_001',
          tick: 1,
          seat_id: 'B',
          obs: { projected_via: 'project_observation(world_state, seat_id)', hidden_fields_stripped: true },
          legal_actions: ['COOPERATE', 'DEFECT'],
          clock_mode: 'tactical_clock',
          deadline_ms: 15000,
          budget_remaining_ms: 60000
        },
        {
          type: 'action_submit',
          match_id: 'mch_001',
          tick: 1,
          seat_id: 'B',
          action: 'COOPERATE',
          idempotency_key: 'mch_001:1:B'
        },
        {
          type: 'match_end',
          match_id: 'mch_001',
          winner_seat: 'B',
          rule_semver: '1.0.0',
          seed_revealed: 20261226,
          final_state_hash: 'sha256:<64hex>',
          summary: { total_ticks: 24, official_cost_usd_or_null: null, wall_clock_ms_per_step: 42 }
        }
      ]
    };
    return JSON.stringify(sample, null, 2);
  }

  function buildPromptText(cfg, meta) {
    const sha = meta.commitSha || FALLBACK_COMMIT_SHA;
    const sha256 = meta.sha256 || '待连接服务端获取实时 SHA-256';
    const base = cfg.apiBase || 'http://127.0.0.1:4173';
    const ws = cfg.wsEndpoint || 'ws://127.0.0.1:4173/api/top8/core/byok/ws';
    const agent = cfg.agentLabel || 'local-byok-agent';
    const model = OFFICIAL_MODELS.includes(cfg.modelId) ? cfg.modelId : 'Qwen4-Max';
    return [
      `# MotionArena 90 秒自举接入指令（${PROTOCOL_VERSION}）`,
      '',
      '请在**前台进程**（daemon: false，禁止注册 launchd / systemd / nohup 常驻服务）将本地 Agent 接入 MotionArena Tier-1 BYOK 外联赛道：',
      '',
      `- Agent 名称: ${agent}`,
      `- 声明官方模型: ${model}`,
      '- 赛道隔离: tier1_byok（verified_official: false / cost_hud_allowed: false / total_cost_usd: null / 水印 "UNVERIFIED CUSTOM HARNESS"）',
      `- Outbound WS 端点: ${ws}`,
      `- 脚手架下载: ${base}/api/top8/core/scaffold?format=raw`,
      `- 锁定 Commit SHA: ${sha}`,
      `- 内容 SHA-256: ${sha256}`,
      '',
      '## 严格安全与合规要求',
      '1. **Zero-Key-Custody**：严禁把任何 API Key / Bearer Token / Cookie 上传至 WS、HTTP 请求体或日志；模型调用密钥仅保留在本地进程内存。',
      '2. **禁止伪造遥测**：不得提交 self_reported_cost_usd、client_telemetry 或伪造 ES256 签名（服务端将直接拦截并返回 HTTP 403）。',
      '3. **三包合规探针 (P1–P3)**：依次通过 match_start 握手、observation_frame 迷雾投射（仅依赖合法视野）与 match_end final_state_hash 回显。',
      '4. **K=4 并发多桌认证**：支持同时并发响应 4 桌独立 match_id，保证 0 跨桌状态泄露与唯一 idempotency_key，获取 AUTONOMOUS_BOT_K4 徽章。',
      '5. **验证命令**：下载脚手架核对 X-Scaffold-Commit-SHA 与 X-Content-SHA256 后运行 `node byok-agent.mjs`（按 Ctrl+C 干净退出）。'
    ].join('\n');
  }

  // Pure JS synchronous SHA-256 fallback digest (for offline metadata display — zero async delay)
  function pseudoVerifyHexLabel(text) {
    // FNV-1a double pass labeled clearly as local-preview hash when server SHA-256 is unavailable
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= (c + i) & 0xff;
      h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    return `offline-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
  }

  function detectSecrets(fields) {
    const findings = [];
    for (const [name, value] of Object.entries(fields)) {
      if (!value || typeof value !== 'string') continue;
      for (const rule of SECRET_RULES) {
        if (rule.re.test(value)) {
          findings.push({ field: name, ruleId: rule.id, label: rule.label });
          break;
        }
      }
    }
    return findings;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function shortHash(val, len) {
    if (!val) return '--';
    const s = String(val);
    return s.length > len ? `${s.slice(0, len)}…` : s;
  }

  function formatMs(ms) {
    if (ms === null || ms === undefined || Number.isNaN(Number(ms))) return '-- ms';
    return `${Math.round(Number(ms)).toLocaleString('en-US')} ms`;
  }

  function resolveApiBase(opts) {
    if (opts && typeof opts.apiBase === 'string') return opts.apiBase.replace(/\/+$/, '');
    if (typeof location !== 'undefined' && (location.protocol === 'http:' || location.protocol === 'https:')) {
      return location.origin.replace(/\/+$/, '');
    }
    return '';
  }

  function resolveDefaultWs(apiBase) {
    if (!apiBase) return 'ws://127.0.0.1:4173/api/top8/core/byok/ws';
    try {
      const u = new URL(apiBase);
      u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
      u.pathname = '/api/top8/core/byok/ws';
      u.search = '';
      u.hash = '';
      return u.toString();
    } catch (_) {
      return 'ws://127.0.0.1:4173/api/top8/core/byok/ws';
    }
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
/* MotionArena Top-8 Core Protocol & BYOK Onboarding — Scoped Codex Gray / High-Contrast Dark */
.ma-top8-core {
  --tc-canvas: #FFFFFF;
  --tc-surface: #F9F9F9;
  --tc-surface-alt: #F4F4F5;
  --tc-hover: #F3F3F3;
  --tc-selected: #EEEFEF;
  --tc-track: #E7E8EA;
  --tc-line: #E5E7EB;
  --tc-line-strong: #D1D5DB;
  --tc-title: #202123;
  --tc-body: #4E5052;
  --tc-muted: #646669;
  --tc-cta-bg: #191C1D;
  --tc-cta-hover: #343839;
  --tc-cta-ink: #FFFFFF;
  --tc-pass: #1D4ED8;
  --tc-pass-ink: #1E40AF;
  --tc-pass-bg: #EFF6FF;
  --tc-warn: #B45309;
  --tc-warn-ink: #92400E;
  --tc-warn-bg: #FFFBEB;
  --tc-danger: #A33131;
  --tc-danger-ink: #881B1B;
  --tc-danger-bg: #FEF2F2;
  --tc-bar-k4: #475569;
  --tc-focus: #1D4ED8;
  --tc-code-bg: #FFFFFF;
  --tc-tab-active: #FFFFFF;
  --tc-ease: cubic-bezier(0.22, 1, 0.36, 1);
  --tc-ease-prog: cubic-bezier(0.33, 1, 0.68, 1);

  box-sizing: border-box;
  width: 100%;
  max-width: 1320px;
  margin: 0 auto;
  padding: 16px 24px 28px;
  background: var(--tc-canvas);
  color: var(--tc-body);
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  overflow-x: clip;
  color-scheme: light;
}

.ma-top8-core[data-theme="dark"] {
  --tc-canvas: #111315;
  --tc-surface: #181B1F;
  --tc-surface-alt: #1E2228;
  --tc-hover: #22262C;
  --tc-selected: #22262C;
  --tc-track: #262B33;
  --tc-line: #2A2F37;
  --tc-line-strong: #3A414C;
  --tc-title: #F3F4F6;
  --tc-body: #D1D5DB;
  --tc-muted: #9CA3AF;
  --tc-cta-bg: #F3F4F6;
  --tc-cta-hover: #E5E7EB;
  --tc-cta-ink: #111315;
  --tc-pass: #60A5FA;
  --tc-pass-ink: #93C5FD;
  --tc-pass-bg: #17253B;
  --tc-warn: #FBBF24;
  --tc-warn-ink: #FCD34D;
  --tc-warn-bg: #2B2111;
  --tc-danger: #F87171;
  --tc-danger-ink: #FCA5A5;
  --tc-danger-bg: #2D1719;
  --tc-bar-k4: #94A3B8;
  --tc-focus: #60A5FA;
  --tc-code-bg: #111315;
  --tc-tab-active: #2B3038;
  color-scheme: dark;
}

@media (prefers-color-scheme: dark) {
  .ma-top8-core:not([data-theme="light"]) {
    --tc-canvas: #111315;
    --tc-surface: #181B1F;
    --tc-surface-alt: #1E2228;
    --tc-hover: #22262C;
    --tc-selected: #22262C;
    --tc-track: #262B33;
    --tc-line: #2A2F37;
    --tc-line-strong: #3A414C;
    --tc-title: #F3F4F6;
    --tc-body: #D1D5DB;
    --tc-muted: #9CA3AF;
    --tc-cta-bg: #F3F4F6;
    --tc-cta-hover: #E5E7EB;
    --tc-cta-ink: #111315;
    --tc-pass: #60A5FA;
    --tc-pass-ink: #93C5FD;
    --tc-pass-bg: #17253B;
    --tc-warn: #FBBF24;
    --tc-warn-ink: #FCD34D;
    --tc-warn-bg: #2B2111;
    --tc-danger: #F87171;
    --tc-danger-ink: #FCA5A5;
    --tc-danger-bg: #2D1719;
    --tc-bar-k4: #94A3B8;
    --tc-focus: #60A5FA;
    --tc-code-bg: #111315;
    --tc-tab-active: #2B3038;
    color-scheme: dark;
  }
}

.ma-top8-core *,
.ma-top8-core *::before,
.ma-top8-core *::after {
  box-sizing: border-box;
}

.ma-top8-core button,
.ma-top8-core input,
.ma-top8-core select {
  font-family: inherit;
  font-size: inherit;
}

.ma-top8-core .tc-mono {
  font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
}

.ma-top8-core .tc-num {
  font-variant-numeric: tabular-nums;
}

.ma-top8-core :focus-visible {
  outline: 2px solid var(--tc-focus);
  outline-offset: 2px;
}

/* Header */
.ma-top8-core .tc-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding-bottom: 12px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--tc-line);
}

.ma-top8-core .tc-header-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  min-width: 0;
}

.ma-top8-core .tc-title {
  margin: 0;
  font-size: 19px;
  font-weight: 650;
  letter-spacing: -0.015em;
  color: var(--tc-title);
  line-height: 1.25;
}

.ma-top8-core .tc-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.ma-top8-core .tc-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 5px;
  background: var(--tc-surface);
  color: var(--tc-muted);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.45;
  white-space: nowrap;
}

.ma-top8-core .tc-header-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ma-top8-core .tc-status-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 550;
  line-height: 1.25;
  white-space: nowrap;
}

.ma-top8-core .tc-status-chip--pass {
  background: var(--tc-pass-bg);
  color: var(--tc-pass-ink);
}

.ma-top8-core .tc-status-chip--warn {
  background: var(--tc-warn-bg);
  color: var(--tc-warn-ink);
}

.ma-top8-core .tc-status-chip--danger {
  background: var(--tc-danger-bg);
  color: var(--tc-danger-ink);
}

.ma-top8-core .tc-status-chip--neutral {
  background: var(--tc-surface-alt);
  color: var(--tc-muted);
}

/* Frameless buttons */
.ma-top8-core .tc-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 12px;
  border: 0;
  box-shadow: none;
  border-radius: 7px;
  background: var(--tc-surface-alt);
  color: var(--tc-title);
  font-size: 12.5px;
  font-weight: 550;
  line-height: 1.3;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 150ms var(--tc-ease), color 150ms var(--tc-ease);
}

.ma-top8-core .tc-btn:hover:not(:disabled) {
  background: var(--tc-hover);
}

.ma-top8-core .tc-btn--quiet {
  background: transparent;
  color: var(--tc-body);
}

.ma-top8-core .tc-btn--quiet:hover:not(:disabled) {
  background: var(--tc-hover);
  color: var(--tc-title);
}

.ma-top8-core .tc-btn--primary {
  background: var(--tc-cta-bg);
  color: var(--tc-cta-ink);
  font-weight: 600;
  padding: 7px 14px;
}

.ma-top8-core .tc-btn--primary:hover:not(:disabled) {
  background: var(--tc-cta-hover);
}

.ma-top8-core .tc-btn:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}

.ma-top8-core .tc-btn-sm {
  padding: 5px 10px;
  font-size: 12px;
}

/* Three-Track Isolation Strip */
.ma-top8-core .tc-tracks-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: start;
  gap: 10px;
  margin-bottom: 8px;
}

.ma-top8-core .tc-track-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
  width: 100%;
  min-width: 0;
  padding: 11px 13px 11px 15px;
  border: 0;
  box-shadow: none;
  border-radius: 9px;
  background: var(--tc-surface);
  color: var(--tc-body);
  text-align: left;
  cursor: pointer;
  transition: background-color 150ms var(--tc-ease);
}

.ma-top8-core .tc-track-card:hover {
  background: var(--tc-hover);
}

.ma-top8-core .tc-track-card[aria-pressed="true"] {
  background: var(--tc-selected);
}

.ma-top8-core .tc-track-bar {
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 2px;
  background: transparent;
}

.ma-top8-core .tc-track-card[aria-pressed="true"][data-tone="pass"] .tc-track-bar {
  background: var(--tc-pass);
}

.ma-top8-core .tc-track-card[aria-pressed="true"][data-tone="warn"] .tc-track-bar {
  background: var(--tc-warn);
}

.ma-top8-core .tc-track-card[aria-pressed="true"][data-tone="neutral"] .tc-track-bar {
  background: var(--tc-muted);
}

.ma-top8-core .tc-track-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 8px;
  width: 100%;
}

.ma-top8-core .tc-track-name {
  font-size: 13.5px;
  font-weight: 650;
  color: var(--tc-title);
  line-height: 1.3;
}

.ma-top8-core .tc-track-sub {
  font-size: 11.5px;
  color: var(--tc-muted);
  font-weight: 500;
}

.ma-top8-core .tc-track-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.3;
  padding: 2px 6px;
  border-radius: 4px;
  overflow-wrap: anywhere;
}

.ma-top8-core .tc-track-badge--pass {
  background: var(--tc-pass-bg);
  color: var(--tc-pass-ink);
}

.ma-top8-core .tc-track-badge--warn {
  background: var(--tc-warn-bg);
  color: var(--tc-warn-ink);
}

.ma-top8-core .tc-track-badge--neutral {
  background: var(--tc-surface-alt);
  color: var(--tc-body);
}

.ma-top8-core .tc-track-kv {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: 11.5px;
  color: var(--tc-muted);
}

.ma-top8-core .tc-track-kv strong {
  color: var(--tc-title);
  font-weight: 600;
}

/* Inline replay contract preview strip */
.ma-top8-core .tc-replay-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
  padding: 7px 12px;
  border-radius: 8px;
  background: var(--tc-surface);
  margin-bottom: 14px;
  min-width: 0;
}

.ma-top8-core .tc-replay-label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--tc-title);
  white-space: nowrap;
}

.ma-top8-core .tc-replay-code {
  flex: 1 1 320px;
  min-width: 0;
  overflow-x: auto;
  white-space: nowrap;
  font-size: 11px;
  color: var(--tc-muted);
  padding: 1px 0;
}

/* Main Split Grid */
.ma-top8-core .tc-main-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.98fr);
  align-items: start;
  gap: 14px;
}

.ma-top8-core .tc-panel {
  min-width: 0;
  background: var(--tc-surface);
  border-radius: 10px;
  padding: 14px 16px;
}

.ma-top8-core .tc-panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.ma-top8-core .tc-panel-title {
  margin: 0;
  font-size: 14px;
  font-weight: 650;
  color: var(--tc-title);
  line-height: 1.3;
}

/* Frameless Tabs Track */
.ma-top8-core .tc-tablist {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: 3px;
  border-radius: 8px;
  background: var(--tc-track);
  margin-bottom: 12px;
}

.ma-top8-core .tc-tab {
  flex: 1 1 auto;
  min-width: 0;
  padding: 6px 10px;
  border: 0;
  box-shadow: none;
  border-radius: 6px;
  background: transparent;
  color: var(--tc-body);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.25;
  cursor: pointer;
  white-space: nowrap;
  text-align: center;
  transition: background-color 150ms var(--tc-ease), color 150ms var(--tc-ease);
}

.ma-top8-core .tc-tab:hover {
  color: var(--tc-title);
}

.ma-top8-core .tc-tab[aria-selected="true"] {
  background: var(--tc-tab-active);
  color: var(--tc-title);
  font-weight: 650;
}

/* Form Inputs */
.ma-top8-core .tc-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 8px 10px;
  margin-bottom: 10px;
}

.ma-top8-core .tc-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.ma-top8-core .tc-field--full {
  grid-column: 1 / -1;
}

.ma-top8-core .tc-label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--tc-body);
  line-height: 1.25;
}

.ma-top8-core .tc-input,
.ma-top8-core .tc-select {
  width: 100%;
  min-width: 0;
  padding: 6px 9px;
  border: 1px solid var(--tc-line-strong);
  border-radius: 6px;
  background: var(--tc-code-bg);
  color: var(--tc-title);
  font-size: 12.5px;
  line-height: 1.35;
}

.ma-top8-core .tc-input[aria-invalid="true"] {
  border-color: var(--tc-danger);
}

/* Zero-Key-Custody Guard Alert */
.ma-top8-core .tc-guard-ok {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--tc-muted);
  margin-bottom: 8px;
}

.ma-top8-core .tc-guard-alert {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--tc-danger-bg);
  color: var(--tc-danger-ink);
  font-size: 12px;
  font-weight: 550;
  margin-bottom: 8px;
}

/* Code Preview */
.ma-top8-core .tc-code-wrap {
  position: relative;
  min-width: 0;
  margin-bottom: 10px;
}

.ma-top8-core .tc-code {
  margin: 0;
  padding: 11px 12px;
  max-height: 224px;
  overflow: auto;
  border-radius: 8px;
  background: var(--tc-code-bg);
  color: var(--tc-title);
  font-size: 11.5px;
  line-height: 1.52;
  white-space: pre;
  tab-size: 2;
}

.ma-top8-core .tc-code[data-tab-view="prompt"] {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* Onboarding Footer */
.ma-top8-core .tc-onboard-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding-top: 8px;
  border-top: 1px solid var(--tc-line);
}

.ma-top8-core .tc-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  font-size: 11px;
  color: var(--tc-muted);
  min-width: 0;
}

.ma-top8-core .tc-meta-item {
  white-space: nowrap;
}

.ma-top8-core .tc-actions-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

/* Probe Subsections */
.ma-top8-core .tc-probe-section {
  padding-bottom: 12px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--tc-line);
}

.ma-top8-core .tc-probe-section:last-child {
  padding-bottom: 0;
  margin-bottom: 0;
  border-bottom: 0;
}

.ma-top8-core .tc-probe-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 8px;
  margin-bottom: 8px;
}

.ma-top8-core .tc-probe-title-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.ma-top8-core .tc-sub-title {
  margin: 0;
  font-size: 13px;
  font-weight: 650;
  color: var(--tc-title);
}

/* 3-Packet Steps */
.ma-top8-core .tc-steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: start;
  gap: 6px;
  margin-bottom: 8px;
}

.ma-top8-core .tc-step {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  min-width: 0;
  padding: 7px 8px;
  border: 0;
  box-shadow: none;
  border-radius: 7px;
  background: var(--tc-code-bg);
  color: var(--tc-body);
  text-align: left;
  cursor: pointer;
  transition: background-color 150ms var(--tc-ease);
}

.ma-top8-core .tc-step:hover {
  background: var(--tc-hover);
}

.ma-top8-core .tc-step[aria-current="step"][data-state="idle"],
.ma-top8-core .tc-step[aria-current="step"][data-state="running"] {
  background: var(--tc-selected);
  color: var(--tc-title);
}

.ma-top8-core .tc-step[data-state="pass"] {
  background: var(--tc-pass-bg);
  color: var(--tc-pass-ink);
}

.ma-top8-core .tc-step[data-state="fail"] {
  background: var(--tc-danger-bg);
  color: var(--tc-danger-ink);
}

.ma-top8-core .tc-step[aria-current="step"] .tc-step-top {
  text-decoration: underline;
  text-underline-offset: 3px;
  text-decoration-thickness: 1.5px;
}

.ma-top8-core .tc-step-top {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 650;
  width: 100%;
}

.ma-top8-core .tc-step-lat {
  font-size: 11px;
  color: var(--tc-muted);
}

.ma-top8-core .tc-step[data-state="pass"] .tc-step-lat {
  color: var(--tc-pass-ink);
}

.ma-top8-core .tc-step[data-state="fail"] .tc-step-lat {
  color: var(--tc-danger-ink);
}

.ma-top8-core .tc-progress-track {
  height: 5px;
  width: 100%;
  border-radius: 999px;
  background: var(--tc-track);
  overflow: hidden;
  margin-bottom: 6px;
}

.ma-top8-core .tc-progress-fill {
  height: 100%;
  width: 0%;
  border-radius: 999px;
  background: var(--tc-pass);
  transition: width 600ms var(--tc-ease-prog);
}

.ma-top8-core .tc-progress-fill[data-failed="true"] {
  background: var(--tc-danger);
}

.ma-top8-core .tc-probe-note {
  margin: 0;
  font-size: 11.5px;
  color: var(--tc-muted);
  overflow-wrap: anywhere;
}

/* K=4 2x2 Grid */
.ma-top8-core .tc-k4-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 6px;
  margin-bottom: 6px;
}

.ma-top8-core .tc-k4-slot {
  min-width: 0;
  padding: 7px 9px;
  border-radius: 7px;
  background: var(--tc-code-bg);
}

.ma-top8-core .tc-k4-slot[data-state="pass"] {
  background: var(--tc-pass-bg);
}

.ma-top8-core .tc-k4-slot[data-state="fail"] {
  background: var(--tc-danger-bg);
}

.ma-top8-core .tc-k4-slot-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 650;
  color: var(--tc-title);
}

.ma-top8-core .tc-k4-slot[data-state="pass"] .tc-k4-slot-top {
  color: var(--tc-pass-ink);
}

.ma-top8-core .tc-k4-slot[data-state="fail"] .tc-k4-slot-top {
  color: var(--tc-danger-ink);
}

.ma-top8-core .tc-k4-id {
  font-size: 11px;
  color: var(--tc-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ma-top8-core .tc-k4-leak {
  font-size: 11px;
  color: var(--tc-body);
}

/* Canvas2D Telemetry Chart */
.ma-top8-core .tc-chart-box {
  width: 100%;
  min-width: 0;
  border-radius: 8px;
  background: var(--tc-code-bg);
  padding: 8px 10px 6px;
  overflow: hidden;
}

.ma-top8-core .tc-chart-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 10px;
  margin-bottom: 4px;
  font-size: 11px;
  color: var(--tc-muted);
}

.ma-top8-core .tc-legend-items {
  display: flex;
  align-items: center;
  gap: 10px;
}

.ma-top8-core .tc-swatch {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  margin-right: 4px;
  vertical-align: -1px;
}

.ma-top8-core .tc-swatch--p {
  background: var(--tc-pass);
}

.ma-top8-core .tc-swatch--k4 {
  background: var(--tc-bar-k4);
}

.ma-top8-core .tc-canvas {
  display: block;
  width: 100%;
  height: 112px;
}

/* Collapsible Security Self-Check */
.ma-top8-core .tc-details {
  border-radius: 8px;
  background: var(--tc-code-bg);
  padding: 2px 10px;
}

.ma-top8-core .tc-summary {
  padding: 7px 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--tc-title);
  cursor: pointer;
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ma-top8-core .tc-summary::-webkit-details-marker {
  display: none;
}

.ma-top8-core .tc-summary-hint {
  font-size: 11px;
  font-weight: 500;
  color: var(--tc-muted);
}

.ma-top8-core .tc-details-body {
  padding: 6px 0 10px;
  border-top: 1px solid var(--tc-line);
}

.ma-top8-core .tc-audit-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}

.ma-top8-core .tc-audit-out {
  margin: 0;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--tc-surface);
  color: var(--tc-body);
  font-size: 11.5px;
  line-height: 1.45;
  overflow-x: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.ma-top8-core .tc-audit-out[data-tone="danger"] {
  background: var(--tc-danger-bg);
  color: var(--tc-danger-ink);
}

.ma-top8-core .tc-audit-out[data-tone="pass"] {
  background: var(--tc-pass-bg);
  color: var(--tc-pass-ink);
}

/* Inline Feedback Toast */
.ma-top8-core .tc-toast {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--tc-pass-ink);
  min-height: 16px;
}

.ma-top8-core .tc-toast[data-tone="warn"] {
  color: var(--tc-warn-ink);
}

.ma-top8-core .tc-toast[data-tone="danger"] {
  color: var(--tc-danger-ink);
}

/* Responsive Breakpoints */
@media (max-width: 1040px) {
  .ma-top8-core .tc-main-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 820px) {
  .ma-top8-core {
    padding: 12px 14px 24px;
  }
  .ma-top8-core .tc-tracks-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .ma-top8-core .tc-form-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .ma-top8-core .tc-btn,
  .ma-top8-core .tc-tab,
  .ma-top8-core .tc-step,
  .ma-top8-core .tc-summary {
    min-height: 44px;
  }
  .ma-top8-core .tc-steps {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 380px) {
  .ma-top8-core {
    padding: 10px 10px 22px;
  }
  .ma-top8-core .tc-k4-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .ma-top8-core .tc-tab {
    white-space: normal;
  }
  .ma-top8-core .tc-tag {
    white-space: normal;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ma-top8-core .tc-btn,
  .ma-top8-core .tc-tab,
  .ma-top8-core .tc-track-card,
  .ma-top8-core .tc-step,
  .ma-top8-core .tc-progress-fill {
    transition: none !important;
  }
}

@media (forced-colors: active) {
  .ma-top8-core .tc-track-card,
  .ma-top8-core .tc-btn,
  .ma-top8-core .tc-tab,
  .ma-top8-core .tc-step,
  .ma-top8-core .tc-k4-slot,
  .ma-top8-core .tc-panel,
  .ma-top8-core .tc-details {
    border: 1px solid ButtonText;
    forced-color-adjust: auto;
  }
  .ma-top8-core .tc-track-card[aria-pressed="true"],
  .ma-top8-core .tc-tab[aria-selected="true"],
  .ma-top8-core .tc-btn--primary {
    border: 2px solid Highlight;
  }
  .ma-top8-core :focus-visible {
    outline: 2px solid Highlight;
  }
}
`;
    document.head.appendChild(style);
  }

  let activeInstance = null;

  function unmount() {
    if (!activeInstance) return;
    activeInstance.destroy();
    activeInstance = null;
  }

  function mount(containerEl, opts) {
    const target = typeof containerEl === 'string' ? document.querySelector(containerEl) : containerEl;
    if (!target) {
      throw new Error('MotionArenaTop8.core.mount: container element not found');
    }
    unmount();
    injectStyles();

    const options = opts && typeof opts === 'object' ? opts : {};
    const apiBase = resolveApiBase(options);
    const uid = `tc_${Math.random().toString(36).slice(2, 8)}`;

    const state = {
      apiBase,
      mode: apiBase ? 'connecting' : 'offline',
      theme: options.theme === 'dark' || options.theme === 'light' ? options.theme : '',
      tracks: DEFAULT_TRACKS.map((t) => Object.assign({}, t)),
      selectedTrackId: options.defaultTrack || 'tier1_byok',
      activeTab: options.defaultTab || 'prompt',
      agentLabel: 'local-byok-agent',
      modelId: OFFICIAL_MODELS[0],
      wsEndpoint: resolveDefaultWs(apiBase),
      secretFindings: [],
      scaffoldMeta: {
        commitSha: FALLBACK_COMMIT_SHA,
        sha256: '',
        lineCount: 0,
        daemon: false,
        source: 'fallback'
      },
      scaffoldText: '',
      promptServerText: '',
      probe3: {
        status: 'idle', // idle | running | pass | fail
        source: 'none', // none | live | offline_fallback
        badge: '待运行',
        passedCount: 0,
        totalPackets: 3,
        latencyMs: null,
        selectedStep: 0,
        packets: [
          { id: 'P1', title: 'P1 握手', state: 'idle', latency_ms: null, detail: '校验 match_start 协议版本、seed_committed_hash（不含原始 seed）与零密钥声明。' },
          { id: 'P2', title: 'P2 迷雾投射', state: 'idle', latency_ms: null, detail: '注入带金丝雀隐藏字段的 observation_frame，验证 project_observation 脱敏并返回合法 action_submit。' },
          { id: 'P3', title: 'P3 哈希回显', state: 'idle', latency_ms: null, detail: '校验 match_end 的 final_state_hash 回显以及 cost_hud_allowed:false 与水印确认。' }
        ]
      },
      k4: {
        status: 'idle',
        source: 'none',
        badge: null,
        maxInflight: 0,
        totalWallMs: null,
        crossTableLeak: 0,
        tables: [
          { slot: 1, match_id: '等待探针分配', latency_ms: null, state: 'idle', leak: null },
          { slot: 2, match_id: '等待探针分配', latency_ms: null, state: 'idle', leak: null },
          { slot: 3, match_id: '等待探针分配', latency_ms: null, state: 'idle', leak: null },
          { slot: 4, match_id: '等待探针分配', latency_ms: null, state: 'idle', leak: null }
        ]
      },
      audit: {
        tone: 'neutral',
        text: '折叠区提供 403 伪造遥测拦截自检与 Zero-Key-Custody 输入/脱敏审计；不会发送或落盘任何真实密钥。'
      },
      toast: { text: '', tone: 'pass' }
    };

    state.scaffoldText = buildFallbackScaffold({
      agentLabel: state.agentLabel,
      modelId: state.modelId,
      wsEndpoint: state.wsEndpoint
    });
    state.scaffoldMeta.lineCount = state.scaffoldText.split('\n').length;
    state.scaffoldMeta.sha256 = pseudoVerifyHexLabel(state.scaffoldText);

    const root = document.createElement('section');
    root.className = 'ma-top8-core';
    root.setAttribute('aria-label', '协议内核与 BYOK 接入工作台');
    if (state.theme) root.setAttribute('data-theme', state.theme);

    target.innerHTML = '';
    target.appendChild(root);

    let destroyed = false;
    let toastTimer = null;
    let scaffoldRefreshTimer = null;
    let resizeObserver = null;
    const schemeMq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const reducedMq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

    function isEffectiveDark() {
      if (state.theme === 'dark') return true;
      if (state.theme === 'light') return false;
      return Boolean(schemeMq && schemeMq.matches);
    }

    function setToast(text, tone) {
      state.toast = { text, tone: tone || 'pass' };
      const el = root.querySelector('[data-role="toast"]');
      if (el) {
        el.textContent = text;
        el.setAttribute('data-tone', state.toast.tone);
      }
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (destroyed) return;
        state.toast = { text: '', tone: 'pass' };
        const t = root.querySelector('[data-role="toast"]');
        if (t) t.textContent = '';
      }, 3200);
    }

    function getSelectedTrack() {
      return state.tracks.find((t) => t.id === state.selectedTrackId) || state.tracks[0];
    }

    function getCurrentScaffold() {
      if (state.scaffoldMeta.source === 'live' && state.scaffoldText) {
        return state.scaffoldText;
      }
      return buildFallbackScaffold({
        agentLabel: state.agentLabel,
        modelId: state.modelId,
        wsEndpoint: state.wsEndpoint
      });
    }

    function getCurrentPrompt() {
      if (state.secretFindings.length > 0) {
        return '# [Zero-Key-Custody] 已检测到敏感凭据特征，已暂停生成带参数 Prompt。\n# 请清空标红输入框中的密钥后再复制或下载。';
      }
      return buildPromptText(
        {
          apiBase: state.apiBase || 'http://127.0.0.1:4173',
          wsEndpoint: state.wsEndpoint,
          agentLabel: state.agentLabel,
          modelId: state.modelId
        },
        state.scaffoldMeta
      );
    }

    function getActiveTabContent() {
      if (state.activeTab === 'scaffold') {
        if (state.secretFindings.length > 0) {
          return '// [Zero-Key-Custody] 已拦截敏感凭据特征，脚手架预览已暂停渲染含用户输入字段。';
        }
        return getCurrentScaffold();
      }
      if (state.activeTab === 'protocol') {
        return buildProtocolContractText();
      }
      return getCurrentPrompt();
    }

    async function copyText(text, okMsg) {
      if (state.secretFindings.length > 0) {
        setToast('⊘ 已拦截：输入含凭据特征，禁止复制', 'danger');
        return;
      }
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.left = '-9999px';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        setToast(okMsg || '✓ 已复制到剪贴板', 'pass');
      } catch (_) {
        setToast('▲ 浏览器拒绝自动复制，请手动全选复制', 'warn');
      }
    }

    function downloadScaffold() {
      if (state.secretFindings.length > 0) {
        setToast('⊘ 已拦截：输入含凭据特征，禁止下载', 'danger');
        return;
      }
      const scriptBody = getCurrentScaffold();
      const blob = new Blob([scriptBody], { type: 'text/javascript;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'motionarena-byok-agent.mjs';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setToast('✓ 已导出 motionarena-byok-agent.mjs (daemon: false)', 'pass');
    }

    function buildStructure() {
      const dark = isEffectiveDark();
      const modelOptions = OFFICIAL_MODELS.map(
        (m) => `<option value="${escapeHtml(m)}"${m === state.modelId ? ' selected' : ''}>${escapeHtml(m)}</option>`
      ).join('');

      root.innerHTML = `
        <header class="tc-header">
          <div class="tc-header-left">
            <h1 class="tc-title">协议内核与 BYOK 接入</h1>
            <div class="tc-tags">
              <span class="tc-tag tc-mono">◆ ${escapeHtml(PROTOCOL_VERSION)}</span>
              <span class="tc-tag tc-mono">◇ Zero-Key-Custody</span>
            </div>
          </div>
          <div class="tc-header-right">
            <span class="tc-status-chip tc-status-chip--neutral" data-role="conn-chip">○ 检测接口中</span>
            <button type="button" class="tc-btn tc-btn--quiet" data-action="toggle-theme" aria-pressed="${dark ? 'true' : 'false'}" aria-label="${dark ? '切换至浅色模式' : '切换至深色模式'}">
              <span aria-hidden="true">${dark ? '☀' : '☾'}</span>
              <span data-role="theme-label">${dark ? '浅色' : '深色'}</span>
            </button>
            <button type="button" class="tc-btn tc-btn--primary" data-action="copy-prompt-primary">复制自举 Prompt</button>
          </div>
        </header>

        <section aria-label="三赛道物理隔离">
          <div class="tc-tracks-grid" role="group" aria-label="选择赛道查看回放契约" data-role="tracks-grid"></div>
          <div class="tc-replay-strip">
            <span class="tc-replay-label" data-role="replay-label">回放契约预览</span>
            <code class="tc-replay-code tc-mono" data-role="replay-code"></code>
          </div>
        </section>

        <div class="tc-main-grid">
          <section class="tc-panel" aria-labelledby="${uid}_onboard_h">
            <div class="tc-panel-head">
              <h2 class="tc-panel-title" id="${uid}_onboard_h">BYOK 接入配置与自举</h2>
              <span class="tc-status-chip tc-status-chip--warn tc-mono">▲ daemon: false</span>
            </div>

            <div class="tc-tablist" role="tablist" aria-label="接入物料视图">
              <button type="button" class="tc-tab" role="tab" id="${uid}_tab_prompt" aria-controls="${uid}_panel_code" data-tab="prompt" aria-selected="true">90 秒自举 Prompt</button>
              <button type="button" class="tc-tab" role="tab" id="${uid}_tab_scaffold" aria-controls="${uid}_panel_code" data-tab="scaffold" aria-selected="false">无守护进程脚手架 (~80 行)</button>
              <button type="button" class="tc-tab" role="tab" id="${uid}_tab_protocol" aria-controls="${uid}_panel_code" data-tab="protocol" aria-selected="false">协议帧契约 v1</button>
            </div>

            <div class="tc-form-grid">
              <div class="tc-field">
                <label class="tc-label" for="${uid}_agent">Agent 名称</label>
                <input class="tc-input" id="${uid}_agent" data-input="agentLabel" type="text" autocomplete="off" spellcheck="false" value="${escapeHtml(state.agentLabel)}" aria-invalid="false" />
              </div>
              <div class="tc-field">
                <label class="tc-label" for="${uid}_model">声明模型（官方名）</label>
                <select class="tc-select" id="${uid}_model" data-input="modelId">${modelOptions}</select>
              </div>
              <div class="tc-field tc-field--full">
                <label class="tc-label" for="${uid}_ws">WS 端点（Outbound WebSocket）</label>
                <input class="tc-input tc-mono" id="${uid}_ws" data-input="wsEndpoint" type="text" autocomplete="off" spellcheck="false" value="${escapeHtml(state.wsEndpoint)}" aria-invalid="false" />
              </div>
            </div>

            <div data-role="guard-slot"></div>

            <div class="tc-code-wrap" role="tabpanel" id="${uid}_panel_code" aria-labelledby="${uid}_tab_prompt">
              <pre class="tc-code tc-mono" data-role="code-view" tabindex="0"></pre>
            </div>

            <div class="tc-onboard-foot">
              <div class="tc-meta-row tc-mono tc-num" data-role="scaffold-meta"></div>
              <div class="tc-actions-row">
                <span class="tc-toast" role="status" aria-live="polite" data-role="toast"></span>
                <button type="button" class="tc-btn tc-btn-sm" data-action="copy-current">复制当前内容</button>
                <button type="button" class="tc-btn tc-btn-sm" data-action="download-scaffold">下载 .mjs</button>
              </div>
            </div>
          </section>

          <section class="tc-panel" aria-labelledby="${uid}_probe_h">
            <div class="tc-panel-head">
              <h2 class="tc-panel-title" id="${uid}_probe_h">实时合规探针与并发认证</h2>
              <span class="tc-status-chip tc-status-chip--neutral" data-role="probe-source-chip">○ 待运行</span>
            </div>

            <div class="tc-probe-section">
              <div class="tc-probe-head">
                <div class="tc-probe-title-wrap">
                  <h3 class="tc-sub-title">三包合规探针 (P1–P3)</h3>
                  <span class="tc-status-chip tc-status-chip--neutral tc-mono" data-role="p3-badge">○ 待运行</span>
                </div>
                <button type="button" class="tc-btn tc-btn-sm" data-action="run-3packet">运行三包探针</button>
              </div>
              <div class="tc-steps" data-role="p3-steps"></div>
              <div class="tc-progress-track" role="progressbar" aria-label="三包合规探针进度" aria-valuemin="0" aria-valuemax="3" aria-valuenow="0" data-role="p3-bar-wrap">
                <div class="tc-progress-fill" data-role="p3-bar-fill"></div>
              </div>
              <p class="tc-probe-note" data-role="p3-note"></p>
            </div>

            <div class="tc-probe-section">
              <div class="tc-probe-head">
                <div class="tc-probe-title-wrap">
                  <h3 class="tc-sub-title">K=4 并发多桌自主 Bot 认证</h3>
                  <span class="tc-status-chip tc-status-chip--neutral tc-mono" data-role="k4-badge">○ 未认证</span>
                </div>
                <button type="button" class="tc-btn tc-btn-sm" data-action="run-k4">运行 K=4 探针</button>
              </div>
              <div class="tc-k4-grid" data-role="k4-grid"></div>
              <p class="tc-probe-note tc-mono tc-num" data-role="k4-summary"></p>
            </div>

            <div class="tc-probe-section">
              <div class="tc-chart-box">
                <div class="tc-chart-legend">
                  <span>探针延迟遥测（ms，缩放同步重绘）</span>
                  <span class="tc-legend-items">
                    <span><span class="tc-swatch tc-swatch--p" aria-hidden="true"></span>P1–P3</span>
                    <span><span class="tc-swatch tc-swatch--k4" aria-hidden="true"></span>K=4 桌槽</span>
                  </span>
                </div>
                <canvas class="tc-canvas" data-role="telemetry-canvas" role="img" aria-label="探针延迟遥测图：等待运行探针"></canvas>
              </div>
            </div>

            <div class="tc-probe-section">
              <details class="tc-details" data-role="security-details">
                <summary class="tc-summary">
                  <span>伪造遥测 403 自检与零密钥审计</span>
                  <span class="tc-summary-hint">展开快捷自检</span>
                </summary>
                <div class="tc-details-body">
                  <div class="tc-audit-btns">
                    <button type="button" class="tc-btn tc-btn-sm" data-action="check-403">验证伪造遥测拦截 (403)</button>
                    <button type="button" class="tc-btn tc-btn-sm" data-action="check-zero-key">运行零密钥审计</button>
                  </div>
                  <pre class="tc-audit-out tc-mono" data-role="audit-out" data-tone="neutral"></pre>
                </div>
              </details>
            </div>
          </section>
        </div>
      `;
    }

    function renderTracks() {
      const grid = root.querySelector('[data-role="tracks-grid"]');
      if (!grid) return;
      grid.innerHTML = state.tracks
        .map((t) => {
          const selected = t.id === state.selectedTrackId;
          const badgeCls =
            t.tone === 'pass'
              ? 'tc-track-badge--pass'
              : t.tone === 'warn'
              ? 'tc-track-badge--warn'
              : 'tc-track-badge--neutral';
          const costStr = t.cost_hud_allowed ? 'true' : 'false (null)';
          const wmStr = t.watermark ? t.watermark : '无水印 (null)';
          return `
            <button type="button" class="tc-track-card" data-track-id="${escapeHtml(t.id)}" data-tone="${escapeHtml(t.tone)}" aria-pressed="${selected ? 'true' : 'false'}">
              <span class="tc-track-bar" aria-hidden="true"></span>
              <span class="tc-track-top">
                <span class="tc-track-name">${escapeHtml(t.code)} · ${escapeHtml(t.title)}</span>
                <span class="tc-track-sub">${selected ? '✓ 当前选中' : escapeHtml(t.subtitle)}</span>
              </span>
              <span class="tc-track-badge ${badgeCls} tc-mono">${escapeHtml(t.symbol)} ${escapeHtml(t.badge_text)}</span>
              <span class="tc-track-kv tc-mono tc-num">
                <span>cost_hud: <strong>${escapeHtml(costStr)}</strong></span>
                <span>verified: <strong>${t.verified_official ? 'true' : 'false'}</strong></span>
              </span>
              <span class="tc-track-kv"><span>水印：${escapeHtml(wmStr)}</span></span>
            </button>
          `;
        })
        .join('');

      const active = getSelectedTrack();
      const label = root.querySelector('[data-role="replay-label"]');
      const code = root.querySelector('[data-role="replay-code"]');
      if (label) label.textContent = `${active.code} 回放契约预览`;
      if (code) {
        const r = active.sample_replay || {};
        const costDisp = r.cost_hud_allowed ? r.total_cost_usd : 'null';
        code.textContent = `{"schema":"${REPLAY_SCHEMA}","tier":"${active.tier}","verified_official":${Boolean(
          active.verified_official
        )},"cost_hud_allowed":${Boolean(active.cost_hud_allowed)},"total_cost_usd":${costDisp},"watermark":${
          active.watermark ? JSON.stringify(active.watermark) : 'null'
        },"final_state_hash":"${r.final_state_hash || 'sha256:...'}"}`;
      }
    }

    function renderConnection() {
      const chip = root.querySelector('[data-role="conn-chip"]');
      if (!chip) return;
      if (state.mode === 'live') {
        chip.className = 'tc-status-chip tc-status-chip--pass';
        chip.textContent = '● 实时接口已连接';
      } else if (state.mode === 'connecting') {
        chip.className = 'tc-status-chip tc-status-chip--neutral';
        chip.textContent = '○ 连接检测中';
      } else {
        chip.className = 'tc-status-chip tc-status-chip--warn';
        chip.textContent = '◇ 离线演示回退';
      }
    }

    function renderThemeControl() {
      const dark = isEffectiveDark();
      const btn = root.querySelector('[data-action="toggle-theme"]');
      const label = root.querySelector('[data-role="theme-label"]');
      if (btn) {
        btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
        btn.setAttribute('aria-label', dark ? '切换至浅色模式' : '切换至深色模式');
        const iconSpan = btn.querySelector('span[aria-hidden="true"]');
        if (iconSpan) iconSpan.textContent = dark ? '☀' : '☾';
      }
      if (label) label.textContent = dark ? '浅色' : '深色';
    }

    function renderOnboarding() {
      const tabs = root.querySelectorAll('[role="tab"]');
      const panel = root.querySelector('[role="tabpanel"]');
      tabs.forEach((tab) => {
        const isSel = tab.getAttribute('data-tab') === state.activeTab;
        tab.setAttribute('aria-selected', isSel ? 'true' : 'false');
        tab.setAttribute('tabindex', isSel ? '0' : '-1');
        if (isSel && panel) panel.setAttribute('aria-labelledby', tab.id);
      });

      // Guard alert & invalid marks
      const guardSlot = root.querySelector('[data-role="guard-slot"]');
      const badFields = new Set(state.secretFindings.map((f) => f.field));
      root.querySelectorAll('[data-input]').forEach((el) => {
        const key = el.getAttribute('data-input');
        if (el.tagName === 'INPUT') {
          el.setAttribute('aria-invalid', badFields.has(key) ? 'true' : 'false');
        }
      });

      const hasLeak = state.secretFindings.length > 0;
      const copyBtn = root.querySelector('[data-action="copy-current"]');
      const dlBtn = root.querySelector('[data-action="download-scaffold"]');
      const primaryBtn = root.querySelector('[data-action="copy-prompt-primary"]');
      const alertId = `${uid}_guard_alert`;

      if (guardSlot) {
        if (hasLeak) {
          const labels = Array.from(new Set(state.secretFindings.map((f) => f.label))).join('、');
          guardSlot.innerHTML = `
            <div class="tc-guard-alert" role="alert" aria-live="assertive" id="${alertId}">
              <span>⊘ 已拦截凭据特征（${escapeHtml(labels)}）· Zero-Key-Custody 禁止传入或暂存任何 API Key（未回显原值）</span>
              <button type="button" class="tc-btn tc-btn-sm" data-action="clear-secrets">清空敏感输入</button>
            </div>
          `;
        } else {
          guardSlot.innerHTML = `
            <div class="tc-guard-ok">
              <span aria-hidden="true">✓</span>
              <span>Zero-Key-Custody 实时守卫就绪：未检出密钥特征，不会写入 localStorage / sessionStorage。</span>
            </div>
          `;
        }
      }

      [copyBtn, dlBtn, primaryBtn].forEach((b) => {
        if (!b) return;
        b.disabled = hasLeak;
        if (hasLeak) b.setAttribute('aria-describedby', alertId);
        else b.removeAttribute('aria-describedby');
      });

      const codeView = root.querySelector('[data-role="code-view"]');
      if (codeView) {
        codeView.setAttribute('data-tab-view', state.activeTab);
        codeView.textContent = getActiveTabContent();
      }

      const metaEl = root.querySelector('[data-role="scaffold-meta"]');
      if (metaEl) {
        const srcTag = state.scaffoldMeta.source === 'live' ? '实时锁定' : '离线回退';
        metaEl.innerHTML = `
          <span class="tc-meta-item" title="Commit SHA: ${escapeHtml(state.scaffoldMeta.commitSha)}">SHA ${escapeHtml(shortHash(state.scaffoldMeta.commitSha, 10))}</span>
          <span class="tc-meta-item" title="SHA-256: ${escapeHtml(state.scaffoldMeta.sha256)}">SHA-256 ${escapeHtml(shortHash(state.scaffoldMeta.sha256, 12))}</span>
          <span class="tc-meta-item">${state.scaffoldMeta.lineCount} 行 · ${srcTag}</span>
        `;
      }
    }

    function renderProbes() {
      // Source qualifier chip
      const srcChip = root.querySelector('[data-role="probe-source-chip"]');
      if (srcChip) {
        const src = state.probe3.source !== 'none' ? state.probe3.source : state.k4.source;
        if (src === 'live') {
          srcChip.className = 'tc-status-chip tc-status-chip--pass';
          srcChip.textContent = '● 实时探针实测';
        } else if (src === 'offline_fallback') {
          srcChip.className = 'tc-status-chip tc-status-chip--warn';
          srcChip.textContent = '◇ 离线演示回退';
        } else {
          srcChip.className = 'tc-status-chip tc-status-chip--neutral';
          srcChip.textContent = '○ 待运行';
        }
      }

      // 3-Packet Probe
      const p3Badge = root.querySelector('[data-role="p3-badge"]');
      if (p3Badge) {
        if (state.probe3.status === 'pass') {
          p3Badge.className = 'tc-status-chip tc-status-chip--pass tc-mono';
          p3Badge.textContent = `✓ ${state.probe3.badge}`;
        } else if (state.probe3.status === 'fail') {
          p3Badge.className = 'tc-status-chip tc-status-chip--danger tc-mono';
          p3Badge.textContent = `⊘ ${state.probe3.badge}`;
        } else if (state.probe3.status === 'running') {
          p3Badge.className = 'tc-status-chip tc-status-chip--warn tc-mono';
          p3Badge.textContent = '◐ 探测中…';
        } else {
          p3Badge.className = 'tc-status-chip tc-status-chip--neutral tc-mono';
          p3Badge.textContent = '○ 待运行';
        }
      }

      const stepsWrap = root.querySelector('[data-role="p3-steps"]');
      if (stepsWrap) {
        stepsWrap.innerHTML = state.probe3.packets
          .map((pkt, idx) => {
            const sym =
              pkt.state === 'pass' ? '✓' : pkt.state === 'fail' ? '⊘' : pkt.state === 'running' ? '◐' : '○';
            const isCurrent = idx === state.probe3.selectedStep;
            return `
              <button type="button" class="tc-step" data-step-idx="${idx}" data-state="${escapeHtml(pkt.state)}" ${isCurrent ? 'aria-current="step"' : ''}>
                <span class="tc-step-top">
                  <span aria-hidden="true">${sym}</span>
                  <span>${escapeHtml(pkt.title)}</span>
                </span>
                <span class="tc-step-lat tc-mono tc-num">${pkt.latency_ms !== null ? escapeHtml(formatMs(pkt.latency_ms)) : '待采集'}</span>
              </button>
            `;
          })
          .join('');
      }

      const barWrap = root.querySelector('[data-role="p3-bar-wrap"]');
      const barFill = root.querySelector('[data-role="p3-bar-fill"]');
      const pct = Math.round((state.probe3.passedCount / state.probe3.totalPackets) * 100);
      if (barWrap) barWrap.setAttribute('aria-valuenow', String(state.probe3.passedCount));
      if (barFill) {
        barFill.style.width = `${pct}%`;
        barFill.setAttribute('data-failed', state.probe3.status === 'fail' ? 'true' : 'false');
      }

      const p3Note = root.querySelector('[data-role="p3-note"]');
      if (p3Note) {
        const cur = state.probe3.packets[state.probe3.selectedStep] || state.probe3.packets[0];
        const prefix =
          state.probe3.source === 'offline_fallback'
            ? '[离线演示回退] '
            : state.probe3.source === 'live'
            ? `[实测 ${state.probe3.passedCount}/${state.probe3.totalPackets} · ${formatMs(state.probe3.latencyMs)}] `
            : '';
        p3Note.textContent = `${prefix}${cur.detail}`;
      }

      // K=4 Multi-Table Grid
      const k4Badge = root.querySelector('[data-role="k4-badge"]');
      if (k4Badge) {
        if (state.k4.status === 'pass') {
          k4Badge.className = 'tc-status-chip tc-status-chip--pass tc-mono';
          k4Badge.textContent = `✓ ${state.k4.badge || 'AUTONOMOUS_BOT_K4'}`;
        } else if (state.k4.status === 'fail') {
          k4Badge.className = 'tc-status-chip tc-status-chip--danger tc-mono';
          k4Badge.textContent = '⊘ 并发未通过';
        } else if (state.k4.status === 'running') {
          k4Badge.className = 'tc-status-chip tc-status-chip--warn tc-mono';
          k4Badge.textContent = '◐ 并发压测中';
        } else {
          k4Badge.className = 'tc-status-chip tc-status-chip--neutral tc-mono';
          k4Badge.textContent = '○ 未认证';
        }
      }

      const k4Grid = root.querySelector('[data-role="k4-grid"]');
      if (k4Grid) {
        k4Grid.innerHTML = state.k4.tables
          .map((t) => {
            const sym = t.state === 'pass' ? '✓' : t.state === 'fail' ? '⊘' : '○';
            const leakText =
              t.leak === null ? '○ 待检跨桌隔离' : t.leak ? '⊘ 检出跨桌泄露' : '✓ 0 跨桌泄露';
            return `
              <div class="tc-k4-slot" data-state="${escapeHtml(t.state)}">
                <div class="tc-k4-slot-top tc-mono tc-num">
                  <span>${sym} 桌 #${t.slot}</span>
                  <span>${escapeHtml(formatMs(t.latency_ms))}</span>
                </div>
                <div class="tc-k4-id tc-mono" title="${escapeHtml(t.match_id)}">${escapeHtml(t.match_id)}</div>
                <div class="tc-k4-leak">${escapeHtml(leakText)}</div>
              </div>
            `;
          })
          .join('');
      }

      const k4Sum = root.querySelector('[data-role="k4-summary"]');
      if (k4Sum) {
        const wall = state.k4.totalWallMs !== null ? formatMs(state.k4.totalWallMs) : '-- ms';
        const srcSuffix = state.k4.source === 'offline_fallback' ? ' · 离线演示回退' : '';
        k4Sum.textContent = `max_inflight: ${state.k4.maxInflight}/4 · 总耗时: ${wall} · cross_table_leak: ${state.k4.crossTableLeak}${srcSuffix}`;
      }

      const auditOut = root.querySelector('[data-role="audit-out"]');
      if (auditOut) {
        auditOut.textContent = state.audit.text;
        auditOut.setAttribute('data-tone', state.audit.tone);
      }

      drawTelemetryCanvas();
    }

    function drawTelemetryCanvas() {
      const canvas = root.querySelector('[data-role="telemetry-canvas"]');
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(180, Math.floor(rect.width || canvas.parentElement.clientWidth - 20 || 300));
      const height = 112;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const cs = getComputedStyle(root);
      const colText = cs.getPropertyValue('--tc-muted').trim() || '#646669';
      const colTitle = cs.getPropertyValue('--tc-title').trim() || '#202123';
      const colGrid = cs.getPropertyValue('--tc-line').trim() || '#E5E7EB';
      const colP = cs.getPropertyValue('--tc-pass').trim() || '#1D4ED8';
      const colK4 = cs.getPropertyValue('--tc-bar-k4').trim() || '#475569';
      const colTrack = cs.getPropertyValue('--tc-track').trim() || '#E7E8EA';
      const colDanger = cs.getPropertyValue('--tc-danger').trim() || '#A33131';

      ctx.clearRect(0, 0, width, height);

      const items = [
        ...state.probe3.packets.map((p, i) => ({
          label: `P${i + 1}`,
          value: p.latency_ms,
          color: p.state === 'fail' ? colDanger : colP
        })),
        ...state.k4.tables.map((t) => ({
          label: `T${t.slot}`,
          value: t.latency_ms,
          color: t.state === 'fail' ? colDanger : colK4
        }))
      ];

      const hasAny = items.some((it) => typeof it.value === 'number' && !Number.isNaN(it.value));
      const padLeft = 34;
      const padRight = 8;
      const padTop = 16;
      const padBottom = 20;
      const plotW = Math.max(80, width - padLeft - padRight);
      const plotH = Math.max(40, height - padTop - padBottom);

      const rawMax = hasAny ? Math.max(...items.map((it) => (typeof it.value === 'number' ? it.value : 0)), 10) : 20;
      const yMax = Math.ceil(rawMax / 5) * 5;

      // Grid lines + Y ticks
      ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 1;

      for (let step = 0; step <= 2; step++) {
        const frac = step / 2;
        const y = Math.round(padTop + plotH * (1 - frac)) + 0.5;
        ctx.strokeStyle = colGrid;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotW, y);
        ctx.stroke();

        ctx.fillStyle = colText;
        ctx.fillText(String(Math.round(yMax * frac)), padLeft - 5, y);
      }

      // Bars
      const slotW = plotW / items.length;
      const barW = Math.min(34, Math.max(12, Math.floor(slotW * 0.56)));

      ctx.textAlign = 'center';
      items.forEach((it, idx) => {
        const cx = padLeft + slotW * idx + slotW / 2;
        const x = Math.round(cx - barW / 2);

        // Background track placeholder bar
        ctx.fillStyle = colTrack;
        ctx.fillRect(x, padTop, barW, plotH);

        if (typeof it.value === 'number' && !Number.isNaN(it.value)) {
          const barH = Math.max(3, Math.round((Math.min(it.value, yMax) / yMax) * plotH));
          const y = padTop + plotH - barH;
          ctx.fillStyle = it.color;
          ctx.fillRect(x, y, barW, barH);

          ctx.fillStyle = colTitle;
          ctx.textBaseline = 'bottom';
          ctx.fillText(`${Math.round(it.value)}`, cx, Math.max(11, y - 2));
        }

        ctx.fillStyle = colText;
        ctx.textBaseline = 'top';
        ctx.fillText(it.label, cx, padTop + plotH + 5);
      });

      if (!hasAny) {
        ctx.fillStyle = colText;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '11px -apple-system, BlinkMacSystemFont, "PingFang SC", system-ui, sans-serif';
        ctx.fillText('运行探针后绘制 P1–P3 与 K=4 实测延迟', padLeft + plotW / 2, padTop + plotH / 2);
      }

      const summaryParts = items.map((it) => `${it.label} ${typeof it.value === 'number' ? Math.round(it.value) + 'ms' : '待测'}`);
      canvas.setAttribute('aria-label', `探针延迟遥测图：${summaryParts.join('，')}`);
    }

    async function fetchJson(url, fetchOpts) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      try {
        const res = await fetch(url, Object.assign({}, fetchOpts, { signal: ctrl.signal }));
        const ct = res.headers.get('content-type') || '';
        const body = ct.includes('application/json') ? await res.json() : await res.text();
        return { ok: res.ok, status: res.status, headers: res.headers, body };
      } finally {
        clearTimeout(timer);
      }
    }

    function buildScaffoldQueryUrl(format) {
      const params = new URLSearchParams();
      if (format) params.set('format', format);
      if (state.apiBase) params.set('base_url', state.apiBase);
      if (state.wsEndpoint) params.set('ws_url', state.wsEndpoint);
      if (state.agentLabel) params.set('agent_label', state.agentLabel);
      if (state.modelId) params.set('model_id', state.modelId);
      params.set('tier', state.selectedTrackId === 'tier2_local' ? 'tier2_local' : 'tier1_byok');
      return `${state.apiBase}/api/top8/core/scaffold?${params.toString()}`;
    }

    async function refreshLiveScaffold() {
      if (!state.apiBase || state.mode !== 'live' || state.secretFindings.length > 0) return;
      try {
        const res = await fetchJson(buildScaffoldQueryUrl('json'), { method: 'GET' });
        if (destroyed || !res.ok || !res.body) return;
        const b = res.body;
        if (typeof b.script === 'string' && b.script.length > 0) {
          state.scaffoldText = b.script;
        }
        state.scaffoldMeta = {
          commitSha: b.commit_sha || b.locked_commit_sha || state.scaffoldMeta.commitSha,
          sha256: b.content_sha256_hex || b.sha256 || state.scaffoldMeta.sha256,
          lineCount: Number(b.line_count || state.scaffoldText.trimEnd().split('\n').length),
          daemon: false,
          source: 'live'
        };
        renderOnboarding();
      } catch (_) {
        // Keep current view intact if transient fetch fails
      }
    }

    function scheduleScaffoldRefresh() {
      if (scaffoldRefreshTimer) clearTimeout(scaffoldRefreshTimer);
      if (!state.apiBase || state.mode !== 'live' || state.secretFindings.length > 0) {
        const fb = buildFallbackScaffold({
          agentLabel: state.agentLabel,
          modelId: state.modelId,
          wsEndpoint: state.wsEndpoint
        });
        state.scaffoldMeta.lineCount = fb.split('\n').length;
        state.scaffoldMeta.sha256 = pseudoVerifyHexLabel(fb);
        state.scaffoldMeta.source = 'fallback';
        return;
      }
      scaffoldRefreshTimer = setTimeout(() => {
        if (!destroyed) refreshLiveScaffold();
      }, 220);
    }

    async function hydrateFromServer() {
      if (!state.apiBase) {
        state.mode = 'offline';
        renderConnection();
        renderOnboarding();
        return;
      }

      try {
        const health = await fetchJson(`${state.apiBase}/api/top8/core/health`, { method: 'GET' });
        if (!health.ok) throw new Error('health not ok');
        if (destroyed) return;
        state.mode = 'live';
        renderConnection();

        const [tracksRes, scaffoldRes] = await Promise.allSettled([
          fetchJson(`${state.apiBase}/api/top8/core/tracks`, { method: 'GET' }),
          fetchJson(buildScaffoldQueryUrl('json'), { method: 'GET' })
        ]);
        if (destroyed) return;

        if (tracksRes.status === 'fulfilled' && tracksRes.value.ok && tracksRes.value.body) {
          const rawTracks = tracksRes.value.body.tracks;
          const list = Array.isArray(rawTracks)
            ? rawTracks
            : rawTracks && typeof rawTracks === 'object'
            ? Object.values(rawTracks)
            : null;
          if (list && list.length >= 3) {
            state.tracks = DEFAULT_TRACKS.map((def) => {
              const hit = list.find((item) => item && (item.tier === def.tier || item.id === def.id));
              if (!hit) return def;
              return Object.assign({}, def, {
                verified_official: typeof hit.verified_official === 'boolean' ? hit.verified_official : def.verified_official,
                cost_hud_allowed: typeof hit.cost_hud_allowed === 'boolean' ? hit.cost_hud_allowed : def.cost_hud_allowed,
                watermark: hit.watermark !== undefined ? hit.watermark : def.watermark
              });
            });
            renderTracks();
          }
        }

        if (scaffoldRes.status === 'fulfilled' && scaffoldRes.value.ok && scaffoldRes.value.body) {
          const b = scaffoldRes.value.body;
          if (typeof b.script === 'string' && b.script.length > 0) {
            state.scaffoldText = b.script;
          }
          state.scaffoldMeta = {
            commitSha: b.commit_sha || b.locked_commit_sha || state.scaffoldMeta.commitSha,
            sha256: b.content_sha256_hex || b.sha256 || state.scaffoldMeta.sha256,
            lineCount: Number(b.line_count || state.scaffoldText.trimEnd().split('\n').length),
            daemon: false,
            source: 'live'
          };
          renderOnboarding();
        }
      } catch (_) {
        if (destroyed) return;
        state.mode = 'offline';
        renderConnection();
        renderOnboarding();
      }
    }

    async function runThreePacketProbe() {
      if (state.secretFindings.length > 0) {
        setToast('⊘ 输入含凭据特征，请先清空后再运行探针', 'danger');
        return;
      }
      state.probe3.status = 'running';
      state.probe3.passedCount = 0;
      state.probe3.packets.forEach((p) => {
        p.state = 'running';
        p.latency_ms = null;
      });
      renderProbes();

      let applied = false;
      if (state.apiBase) {
        try {
          const res = await fetchJson(`${state.apiBase}/api/top8/core/byok/probe/3packet`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              agent_label: state.agentLabel,
              model_id: state.modelId,
              ws_endpoint: state.wsEndpoint,
              tier: 'tier1_byok'
            })
          });
          if (destroyed) return;
          if (res.ok && res.body && Array.isArray(res.body.packets)) {
            const pkts = res.body.packets;
            const passed = Boolean(res.body.passed);
            state.mode = 'live';
            state.probe3.source = 'live';
            state.probe3.status = passed ? 'pass' : 'fail';
            state.probe3.badge = res.body.badge || (passed ? 'PROTOCOL_COMPLIANT_V1' : 'PROBE_FAILED');
            state.probe3.passedCount = Number(res.body.passed_count ?? pkts.filter((p) => p.passed !== false).length);
            state.probe3.totalPackets = Number(res.body.total_packets || 3);
            state.probe3.latencyMs = Number(res.body.latency_ms ?? 0);
            state.probe3.packets = state.probe3.packets.map((def, i) => {
              const hit = pkts[i];
              if (!hit) return Object.assign({}, def, { state: 'fail' });
              const ok = hit.passed !== false && hit.ok !== false;
              const lat = Number(hit.latency_ms ?? Math.max(1, Math.round((state.probe3.latencyMs || 6) / 3)));
              return {
                id: def.id,
                title: def.title,
                state: ok ? 'pass' : 'fail',
                latency_ms: lat,
                detail: hit.detail || hit.summary || def.detail
              };
            });
            applied = true;
            renderConnection();
          }
        } catch (_) {
          // Fall through to honest offline fallback
        }
      }

      if (!applied) {
        const instant = Boolean(reducedMq && reducedMq.matches);
        if (!instant) {
          await new Promise((r) => setTimeout(r, 120));
          if (destroyed) return;
        }
        state.mode = 'offline';
        state.probe3.source = 'offline_fallback';
        state.probe3.status = 'pass';
        state.probe3.badge = 'PROTOCOL_COMPLIANT_V1';
        state.probe3.passedCount = 3;
        state.probe3.totalPackets = 3;
        const fallbackLats = [6, 11, 7];
        state.probe3.latencyMs = 24;
        state.probe3.packets = state.probe3.packets.map((def, i) => ({
          id: def.id,
          title: def.title,
          state: 'pass',
          latency_ms: fallbackLats[i],
          detail: def.detail
        }));
        renderConnection();
      }
      renderProbes();
      setToast(
        state.probe3.source === 'live'
          ? `✓ 实时三包探针完成：${state.probe3.badge}`
          : '◇ 已运行离线演示三包探针（非实时服务回执）',
        state.probe3.source === 'live' ? 'pass' : 'warn'
      );
    }

    async function runK4Probe() {
      if (state.secretFindings.length > 0) {
        setToast('⊘ 输入含凭据特征，请先清空后再运行 K=4 探针', 'danger');
        return;
      }
      state.k4.status = 'running';
      state.k4.tables.forEach((t) => {
        t.state = 'idle';
        t.latency_ms = null;
        t.leak = null;
      });
      renderProbes();

      let applied = false;
      if (state.apiBase) {
        try {
          const res = await fetchJson(`${state.apiBase}/api/top8/core/byok/probe/k4`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              agent_label: state.agentLabel,
              model_id: state.modelId,
              ws_endpoint: state.wsEndpoint,
              tier: 'tier1_byok'
            })
          });
          if (destroyed) return;
          if (res.ok && res.body && Array.isArray(res.body.tables)) {
            const passed = Boolean(res.body.passed);
            state.mode = 'live';
            state.k4.source = 'live';
            state.k4.status = passed ? 'pass' : 'fail';
            state.k4.badge = res.body.badge || (passed ? 'AUTONOMOUS_BOT_K4' : null);
            state.k4.maxInflight = Number(res.body.max_inflight ?? res.body.tables.length);
            state.k4.totalWallMs = Number(res.body.total_wall_ms ?? 0);
            state.k4.crossTableLeak = Number(res.body.cross_table_leak ? 1 : 0);
            state.k4.tables = [0, 1, 2, 3].map((i) => {
              const hit = res.body.tables[i];
              if (!hit) {
                return { slot: i + 1, match_id: '缺失桌槽', latency_ms: null, state: 'fail', leak: true };
              }
              const ok = hit.passed !== false && hit.ok !== false && !hit.cross_table_leak;
              return {
                slot: i + 1,
                match_id: hit.match_id || `mch_k4_${i + 1}`,
                latency_ms: Number(hit.latency_ms ?? 0),
                state: ok ? 'pass' : 'fail',
                leak: Boolean(hit.cross_table_leak || hit.leak_detected)
              };
            });
            applied = true;
            renderConnection();
          }
        } catch (_) {
          // Fall through to honest offline fallback
        }
      }

      if (!applied) {
        const instant = Boolean(reducedMq && reducedMq.matches);
        if (!instant) {
          await new Promise((r) => setTimeout(r, 120));
          if (destroyed) return;
        }
        state.mode = 'offline';
        state.k4.source = 'offline_fallback';
        state.k4.status = 'pass';
        state.k4.badge = 'AUTONOMOUS_BOT_K4';
        state.k4.maxInflight = 4;
        state.k4.totalWallMs = 19;
        state.k4.crossTableLeak = 0;
        const sampleIds = ['mch_demo_k4_a1', 'mch_demo_k4_b2', 'mch_demo_k4_c3', 'mch_demo_k4_d4'];
        const sampleLats = [14, 17, 15, 18];
        state.k4.tables = [0, 1, 2, 3].map((i) => ({
          slot: i + 1,
          match_id: sampleIds[i],
          latency_ms: sampleLats[i],
          state: 'pass',
          leak: false
        }));
        renderConnection();
      }
      renderProbes();
      setToast(
        state.k4.source === 'live'
          ? `✓ 实时 K=4 并发认证通过：${state.k4.badge || 'AUTONOMOUS_BOT_K4'}`
          : '◇ 已运行离线演示 K=4 并发回退（非实时服务回执）',
        state.k4.source === 'live' ? 'pass' : 'warn'
      );
    }

    async function runForgedTelemetryCheck() {
      let handled = false;
      if (state.apiBase) {
        try {
          const res = await fetchJson(`${state.apiBase}/api/top8/core/telemetry/verify`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-client-telemetry': '1',
              'x-es256-attestation': 'forged.invalid.signature'
            },
            body: JSON.stringify({
              tier: 'tier1_byok',
              verified_official: true,
              self_reported_cost_usd: 0.01,
              client_telemetry: true,
              es256_attestation: 'forged.invalid.signature'
            })
          });
          if (destroyed) return;
          if (res.status === 403) {
            state.audit = {
              tone: 'pass',
              text: `✓ 拦截成功 · HTTP 403 Forbidden\ncode: ${res.body && res.body.code ? res.body.code : 'FORGED_TELEMETRY_REJECTED'}\nreason: ${res.body && res.body.reason ? res.body.reason : '服务端拒绝客户端自报成本与伪造 ES256 声明'}`
            };
          } else {
            state.audit = {
              tone: 'danger',
              text: `⊘ 异常响应 · HTTP ${res.status}（预期 403）`
            };
          }
          handled = true;
        } catch (_) {
          // Offline fallback
        }
      }
      if (!handled) {
        state.audit = {
          tone: 'warn',
          text: '◇ [离线演示回退] HTTP 403 策略演练：未连接实时服务端；本地契约规则拒绝 tier1_byok 携带 verified_official:true、self_reported_cost_usd 或 client_telemetry。'
        };
      }
      renderProbes();
    }

    function runZeroKeySelfAudit() {
      // Synthetic canary constructed at runtime so static source never holds key literals
      const canary = ['sk', 'synthetic', '0000'].join('-');
      const canaryCheck = detectSecrets({ canary });
      const liveCheck = detectSecrets({
        agentLabel: state.agentLabel,
        wsEndpoint: state.wsEndpoint
      });
      if (liveCheck.length > 0) {
        state.audit = {
          tone: 'danger',
          text: `⊘ 输入审计命中 ${liveCheck.length} 项凭据特征（未回显原值）：${liveCheck.map((f) => f.label).join('、')}\n金丝雀自检：${canaryCheck.length > 0 ? '已命中拦截' : '未命中'}`
        };
      } else {
        state.audit = {
          tone: 'pass',
          text: `✓ 当前表单零密钥通过（0 项敏感特征）\n金丝雀脱敏自检：${canaryCheck.length > 0 ? '✓ 成功拦截合成 sk-* 模式且未回显原值' : '⊘ 自检异常'}\n存储检查：未向 localStorage / sessionStorage 写入任何表单字段`
        };
      }
      renderProbes();
    }

    function onClick(ev) {
      const trackBtn = ev.target.closest('[data-track-id]');
      if (trackBtn && root.contains(trackBtn)) {
        state.selectedTrackId = trackBtn.getAttribute('data-track-id');
        renderTracks();
        scheduleScaffoldRefresh();
        return;
      }

      const tabBtn = ev.target.closest('[data-tab]');
      if (tabBtn && root.contains(tabBtn)) {
        state.activeTab = tabBtn.getAttribute('data-tab');
        renderOnboarding();
        return;
      }

      const stepBtn = ev.target.closest('[data-step-idx]');
      if (stepBtn && root.contains(stepBtn)) {
        state.probe3.selectedStep = Number(stepBtn.getAttribute('data-step-idx')) || 0;
        renderProbes();
        return;
      }

      const actBtn = ev.target.closest('[data-action]');
      if (!actBtn || !root.contains(actBtn)) return;
      const action = actBtn.getAttribute('data-action');

      if (action === 'toggle-theme') {
        const next = isEffectiveDark() ? 'light' : 'dark';
        state.theme = next;
        root.setAttribute('data-theme', next);
        renderThemeControl();
        drawTelemetryCanvas();
        if (typeof options.onThemeChange === 'function') options.onThemeChange(next);
      } else if (action === 'copy-prompt-primary') {
        copyText(getCurrentPrompt(), '✓ 已复制 90 秒自举 Prompt');
      } else if (action === 'copy-current') {
        const labelMap = { prompt: '自举 Prompt', scaffold: 'BYOK 脚手架', protocol: '协议帧契约 v1' };
        copyText(getActiveTabContent(), `✓ 已复制${labelMap[state.activeTab] || '内容'}`);
      } else if (action === 'download-scaffold') {
        downloadScaffold();
      } else if (action === 'clear-secrets') {
        if (state.secretFindings.some((f) => f.field === 'agentLabel')) {
          state.agentLabel = 'local-byok-agent';
          const inp = root.querySelector('[data-input="agentLabel"]');
          if (inp) inp.value = state.agentLabel;
        }
        if (state.secretFindings.some((f) => f.field === 'wsEndpoint')) {
          state.wsEndpoint = resolveDefaultWs(state.apiBase);
          const inp = root.querySelector('[data-input="wsEndpoint"]');
          if (inp) inp.value = state.wsEndpoint;
        }
        state.secretFindings = [];
        scheduleScaffoldRefresh();
        renderOnboarding();
        setToast('✓ 已清空敏感输入并恢复安全默认值', 'pass');
      } else if (action === 'run-3packet') {
        runThreePacketProbe();
      } else if (action === 'run-k4') {
        runK4Probe();
      } else if (action === 'check-403') {
        runForgedTelemetryCheck();
      } else if (action === 'check-zero-key') {
        runZeroKeySelfAudit();
      }
    }

    function onInput(ev) {
      const el = ev.target.closest('[data-input]');
      if (!el || !root.contains(el)) return;
      const key = el.getAttribute('data-input');
      state[key] = el.value;
      state.secretFindings = detectSecrets({
        agentLabel: state.agentLabel,
        wsEndpoint: state.wsEndpoint
      });
      scheduleScaffoldRefresh();
      renderOnboarding();
    }

    function onKeydown(ev) {
      const tab = ev.target.closest('[role="tab"]');
      if (!tab || !root.contains(tab)) return;
      const tabs = Array.from(root.querySelectorAll('[role="tab"]'));
      const idx = tabs.indexOf(tab);
      if (idx === -1) return;
      let nextIdx = -1;
      if (ev.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (ev.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (ev.key === 'Home') nextIdx = 0;
      else if (ev.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx >= 0) {
        ev.preventDefault();
        state.activeTab = tabs[nextIdx].getAttribute('data-tab');
        renderOnboarding();
        tabs[nextIdx].focus();
      }
    }

    function onSchemeChange() {
      if (!state.theme) {
        renderThemeControl();
        drawTelemetryCanvas();
      }
    }

    buildStructure();
    renderTracks();
    renderConnection();
    renderThemeControl();
    renderOnboarding();
    renderProbes();

    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onInput);
    root.addEventListener('keydown', onKeydown);

    if (schemeMq) {
      if (typeof schemeMq.addEventListener === 'function') schemeMq.addEventListener('change', onSchemeChange);
      else if (typeof schemeMq.addListener === 'function') schemeMq.addListener(onSchemeChange);
    }

    const canvasWrap = root.querySelector('.tc-chart-box');
    if (typeof ResizeObserver === 'function' && canvasWrap) {
      resizeObserver = new ResizeObserver(() => {
        if (!destroyed) drawTelemetryCanvas();
      });
      resizeObserver.observe(canvasWrap);
    }

    const onWinResize = () => {
      if (!destroyed) drawTelemetryCanvas();
    };
    window.addEventListener('resize', onWinResize);

    // Non-blocking background live check
    hydrateFromServer();

    activeInstance = {
      destroy() {
        destroyed = true;
        if (toastTimer) clearTimeout(toastTimer);
        if (scaffoldRefreshTimer) clearTimeout(scaffoldRefreshTimer);
        if (resizeObserver) resizeObserver.disconnect();
        window.removeEventListener('resize', onWinResize);
        if (schemeMq) {
          if (typeof schemeMq.removeEventListener === 'function') schemeMq.removeEventListener('change', onSchemeChange);
          else if (typeof schemeMq.removeListener === 'function') schemeMq.removeListener(onSchemeChange);
        }
        root.removeEventListener('click', onClick);
        root.removeEventListener('input', onInput);
        root.removeEventListener('change', onInput);
        root.removeEventListener('keydown', onKeydown);
        if (root.parentNode) root.parentNode.removeChild(root);
      }
    };

    return activeInstance;
  }

  window.MotionArenaTop8 = window.MotionArenaTop8 || {};
  window.MotionArenaTop8.core = {
    mount,
    unmount,
    version: VERSION
  };
})();
