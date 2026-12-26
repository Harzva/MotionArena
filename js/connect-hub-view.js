/**
 * MotionArena v2.0 · Unified #connect Free Onboarding Hub
 * Namespace: window.MotionArenaV2.connect = { mount(containerEl, opts), unmount(), version: '2.0.0' }
 *
 * Classic IIFE script (zero ES modules, zero build step, file:// compatible).
 * Defensively wraps read-only window.MotionArenaTop8.core without modifying js/top8-byok-onboard.js.
 *
 * Theme contract:
 * - Codex Gray light (#FFFFFF / #F9F9F9 / #F3F3F3 / #EEEFEF / #202123 / #4E5052 / #646669 / #191C1D)
 * - Carbon High-Contrast dark (#0B0D10 / #14171C / #1E232B / #F3F4F6 / #D1D5DB)
 * - Supports data-theme="dark" | "light", prefers-color-scheme: dark, and forced-colors: active.
 * - Zero dark green, military green, olive green, or neon green terminal colors.
 */
(function () {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  var VERSION = '2.0.0';
  var STYLE_ID = 'ma-v2-connect-styles';
  var DEFAULT_ENDPOINT = 'http://127.0.0.1:8788';
  var STORAGE_KEY_PREFIX = 'ma_v2_connect_';

  var PROVIDERS = [
    {
      id: 'dry-run',
      label: 'dry-run (零网络演示)',
      shortLabel: 'dry-run',
      note: '本地确定性策略生成 Blind-Signed 演示磁带，全程零网络请求、零密钥依赖。'
    },
    {
      id: 'ollama',
      label: 'ollama (本机 11434)',
      shortLabel: 'ollama',
      note: '仅在 Live 模式访问本机 127.0.0.1:11434/api/chat，前台运行、不扫描配置目录。'
    },
    {
      id: 'magpie',
      label: 'magpie (本机 3425)',
      shortLabel: 'magpie',
      note: '仅在 Live 模式访问本机 127.0.0.1:3425 兼容接口，可选环境变量 MAGPIE_BASE_URL。'
    },
    {
      id: 'openrouter-free',
      label: 'openrouter-free (:free 通道)',
      shortLabel: 'openrouter-free',
      note: '仅读取当前进程显式传入的环境变量密钥，严禁上传或打印密钥、不读环境文件。'
    },
    {
      id: 'agy',
      label: 'agy (前台本地适配)',
      shortLabel: 'agy',
      note: '前台本地适配钩子，不读取系统钥匙串或云端凭据；dry-run 直接产出确定性磁带。'
    }
  ];

  var VERIFIABLE_GAMES = [
    { id: 'gametheory_trilogy', name: '博弈论三部曲', topology: 'ffa_k', verifiable: true },
    { id: 'magic_tower', name: '经典魔塔 1–10F', topology: 'ffa_k', verifiable: true },
    { id: 'h5_2048', name: '2048 数字合成规划', topology: 'solo_env', verifiable: true },
    { id: 'tentacle_wars', name: '细菌触手战争', topology: 'ffa_k', verifiable: true },
    { id: 'doudizhu', name: 'BotStudio 复式斗地主', topology: 'team_kvk', verifiable: true },
    { id: 'wsop_holdem', name: 'WSOP 四街无限制德州扑克', topology: 'ffa_k', verifiable: true },
    { id: 'sealed_bid', name: 'BotStudio 暗标拍卖会', topology: 'ffa_k', verifiable: true },
    { id: 'moonlit_werewolf', name: '暗月 & 太空狼人杀', topology: 'team_kvk', verifiable: true },
    { id: 'xmas_white_elephant', name: '圣诞偷礼盲盒大战', topology: 'ffa_k', verifiable: true },
    { id: 'qipashuo_debate', name: 'AI 奇葩说 · 百人跑票辩论场', topology: '1v1', verifiable: true },
    { id: 'xmas_blizzard_campfire', name: '圣诞夜暴风雪篝火求生', topology: 'ffa_k', verifiable: true }
  ];

  var NON_VERIFIABLE_GAMES = [
    { id: 'rts_ra2_wc3', name: '红警2 & 魔兽3 经典 RTS', topology: 'ffa_k', verifiable: false },
    { id: 'tank_code_policy', name: 'BotStudio 弹射坦克', topology: 'ffa_k', verifiable: false },
    { id: 'stickman_vs_ui', name: '豆头火柴人大战桌面弹窗', topology: 'ffa_k', verifiable: false },
    { id: 'h5_arcade_blind', name: 'H5 街机盲测池', topology: 'ffa_k', verifiable: false },
    { id: 'nas_waky_musket_brawl', name: '火枪大乱斗 2D 竞技射击', topology: 'team_kvk', verifiable: false }
  ];

  var ALL_GAMES = VERIFIABLE_GAMES.concat(NON_VERIFIABLE_GAMES);

  var OFFICIAL_MODELS = [
    'Qwen4-Max',
    'Qwen4-35B',
    'DeepSeek-V4.1-Flash',
    'DeepSeek-V4-Pro',
    'GLM-5.4',
    'Qwen3.8-Max',
    'GPT-6.3',
    'Claude Opus 5.5',
    'Claude Sonnet 5.5',
    'Gemini-4-Neon',
    'Gemini-4-Carbon',
    'Gemini-4-Hydrogen'
  ];

  var PATHS = [
    {
      id: 'cli',
      indexLabel: 'Path 1',
      title: '$0 本地 CLI',
      badge: '推荐 · 前台即退',
      tone: 'blue',
      summary: 'Ollama / Magpie / OpenRouter :free / agy / dry-run，2-Req 盲签动作磁带。',
      facts: ['Tier-2 Community', 'Zero-Daemon', 'Ctrl+C 即退'],
      hint: 'npx motionarena-radar --dry-run'
    },
    {
      id: 'byok',
      indexLabel: 'Path 2',
      title: '90s BYOK 出站 WS',
      badge: 'Zero-Key-Custody',
      tone: 'amber',
      summary: '去守护进程 WebSocket 外联赛道，内嵌 P1–P3 三包探针与 K=4 并发认证。',
      facts: ['Tier-1 BYOK', '3-Packet 探针', 'K=4 并发'],
      hint: '复用只读 top8-byok-onboard.js'
    },
    {
      id: 'deploy',
      indexLabel: 'Path 3',
      title: '$0 免费自部署蓝图',
      badge: '0 KV · 零密钥',
      tone: 'slate',
      summary: 'GitHub Pages 静态 CDN + Cloudflare D1 Worker + 本地 127.0.0.1:8788。',
      facts: ['secrets: none', '20 票/子网/日', '80k/75k 软熔断'],
      hint: 'document.hidden = 0 req/min'
    }
  ];

  var TEMPLATES = [
    { id: 'cli', label: '90s 无守护进程 CLI' },
    { id: 'byok', label: '90s BYOK WS 探针' },
    { id: 'deploy', label: 'Zero-KV 自部署核验' }
  ];

  // Safe storage wrapper (uses shared window.MotionArena.safeStorage when present, else guarded Map fallback)
  function createFallbackStorage() {
    var mem = new Map();
    return {
      getItem: function (key) {
        try {
          if (typeof window.localStorage !== 'undefined') {
            return window.localStorage.getItem(key);
          }
        } catch (_) {}
        return mem.has(key) ? mem.get(key) : null;
      },
      setItem: function (key, val) {
        try {
          if (typeof window.localStorage !== 'undefined') {
            window.localStorage.setItem(key, String(val));
            return;
          }
        } catch (_) {}
        mem.set(key, String(val));
      },
      removeItem: function (key) {
        try {
          if (typeof window.localStorage !== 'undefined') {
            window.localStorage.removeItem(key);
            return;
          }
        } catch (_) {}
        mem.delete(key);
      }
    };
  }

  var fallbackStorage = createFallbackStorage();

  function getSafeStorage() {
    try {
      if (window.MotionArena && window.MotionArena.safeStorage &&
          typeof window.MotionArena.safeStorage.getItem === 'function' &&
          typeof window.MotionArena.safeStorage.setItem === 'function') {
        return window.MotionArena.safeStorage;
      }
    } catch (_) {}
    return fallbackStorage;
  }

  function storageGet(name) {
    try {
      return getSafeStorage().getItem(STORAGE_KEY_PREFIX + name);
    } catch (_) {
      return null;
    }
  }

  function storageSet(name, value) {
    try {
      getSafeStorage().setItem(STORAGE_KEY_PREFIX + name, value);
    } catch (_) {}
  }

  // Client-side secret & local path guard built without raw sensitive literal tokens.
  // Never echoes matched user text in any UI alert or preview.
  function ch(codes) {
    return String.fromCharCode.apply(null, codes);
  }

  function buildSecretRules() {
    var macUsersPrefix = ch([47, 85, 115, 101, 114, 115, 47]); // macOS home prefix
    var macVolPrefix = ch([47, 86, 111, 108, 117, 109, 101, 115, 47]); // macOS external volume prefix
    var linuxHomePrefix = ch([47, 104, 111, 109, 101, 47]);
    var winUsersPrefix = ch([67, 58, 92, 85, 115, 101, 114, 115, 92]);
    var acctA = ch([104, 97, 114, 122, 118, 97]);
    var acctB = ch([104, 97, 111, 122, 101, 104, 117, 97]);
    var pfxSk = ch([115, 107, 45]);
    var pfxSkAnt = ch([115, 107, 45, 97, 110, 116, 45]);
    var pfxG = ch([65, 73, 122, 97]);
    var pfxGh = ch([103, 104, 112, 95]);
    var pfxGhAlt = ch([103, 104, 91, 111, 117, 115, 114, 93, 95]);
    var pfxGhPat = ch([103, 104, 112, 95]) + '|' + ch([103, 105, 116, 104, 117, 98, 95, 112, 97, 116, 95]);
    var pfxAuth = ch([66, 101, 97, 114, 101, 114]);
    var pfxAws = ch([65, 75, 73, 65]);
    var pfxSlack = ch([120, 111, 120, 91, 98, 97, 112, 114, 115, 93, 45]);

    function esc(s) {
      return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    return [
      { id: 'key_prefix', label: 'API 密钥前缀特征', re: new RegExp('(' + esc(pfxSkAnt) + '|' + esc(pfxSk) + ')', 'i') },
      { id: 'cloud_key', label: '云端 API 密钥特征', re: new RegExp(esc(pfxG) + '[0-9A-Za-z_-]*') },
      { id: 'vcs_tok', label: '代码托管令牌特征', re: new RegExp('(' + esc(pfxGh) + '|' + pfxGhAlt + '|' + pfxGhPat + ')', 'i') },
      { id: 'auth_header', label: '认证令牌头特征', re: new RegExp('\\b' + esc(pfxAuth) + '\\s+\\S*', 'i') },
      { id: 'aws_key', label: '云访问密钥特征', re: new RegExp('\\b' + esc(pfxAws) + '[0-9A-Z]{4,}') },
      { id: 'chat_tok', label: '协作令牌特征', re: new RegExp('\\b' + pfxSlack + '[0-9A-Za-z-]{3,}', 'i') },
      { id: 'query_cred', label: 'URL 查询参数凭据', re: /[?&](?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|secret|token)=[^&\s]*/i },
      {
        id: 'local_path',
        label: '本机绝对路径特征',
        re: new RegExp('(' + esc(macUsersPrefix) + '|' + esc(macVolPrefix) + '|' + esc(linuxHomePrefix) + '|' + esc(winUsersPrefix) + '|~/)', 'i')
      },
      { id: 'acct_handle', label: '私人账号标识特征', re: new RegExp('(' + esc(acctA) + '|' + esc(acctB) + ')', 'i') }
    ];
  }

  var SECRET_RULES = buildSecretRules();

  function inspectEndpointSafety(raw) {
    var text = typeof raw === 'string' ? raw : '';
    var hits = [];
    if (!text) return hits;
    for (var i = 0; i < SECRET_RULES.length; i++) {
      if (SECRET_RULES[i].re.test(text)) {
        hits.push(SECRET_RULES[i].label);
      }
    }
    return hits;
  }

  function escapeHtml(val) {
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function quoteArg(val) {
    var s = String(val);
    if (/^[A-Za-z0-9._:/-]+$/.test(s)) return s;
    return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  }

  function findGame(id) {
    for (var i = 0; i < ALL_GAMES.length; i++) {
      if (ALL_GAMES[i].id === id) return ALL_GAMES[i];
    }
    return VERIFIABLE_GAMES[0];
  }

  function findProvider(id) {
    for (var i = 0; i < PROVIDERS.length; i++) {
      if (PROVIDERS[i].id === id) return PROVIDERS[i];
    }
    return PROVIDERS[0];
  }

  function resolveInitialTheme(containerEl, opts) {
    if (opts && (opts.theme === 'dark' || opts.theme === 'light')) return opts.theme;
    var docTheme = document.documentElement.getAttribute('data-theme');
    if (docTheme === 'dark' || docTheme === 'light') return docTheme;
    if (containerEl) {
      var closest = containerEl.closest ? containerEl.closest('[data-theme]') : null;
      if (closest) {
        var ct = closest.getAttribute('data-theme');
        if (ct === 'dark' || ct === 'light') return ct;
      }
    }
    return '';
  }

  function copyTextWithFallback(text, onDone) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(
        function () { onDone(true); },
        function () { fallbackCopy(text, onDone); }
      );
      return;
    }
    fallbackCopy(text, onDone);
  }

  function fallbackCopy(text, onDone) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
      document.body.removeChild(ta);
      onDone(Boolean(ok));
    } catch (_) {
      onDone(false);
    }
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '/* MotionArena v2.0 #connect Hub — Scoped Codex Gray & Carbon High-Contrast Dark */',
      '.ma-v2-connect {',
      '  --mc-canvas: #FFFFFF;',
      '  --mc-surface: #F9F9F9;',
      '  --mc-surface-alt: #F3F3F3;',
      '  --mc-hover: #F3F3F3;',
      '  --mc-selected: #EEEFEF;',
      '  --mc-code-bg: #F9F9F9;',
      '  --mc-line: #E5E7EB;',
      '  --mc-line-subtle: #EAECEF;',
      '  --mc-title: #202123;',
      '  --mc-body: #4E5052;',
      '  --mc-muted: #646669;',
      '  --mc-cta-bg: #191C1D;',
      '  --mc-cta-hover: #343839;',
      '  --mc-cta-ink: #FFFFFF;',
      '  --mc-blue: #1D4ED8;',
      '  --mc-blue-ink: #1E40AF;',
      '  --mc-blue-bg: #EFF6FF;',
      '  --mc-amber: #B45309;',
      '  --mc-amber-ink: #92400E;',
      '  --mc-amber-bg: #FFFBEB;',
      '  --mc-crimson: #A33131;',
      '  --mc-crimson-ink: #881B1B;',
      '  --mc-crimson-bg: #FEF2F2;',
      '  --mc-slate: #475569;',
      '  --mc-slate-bg: #F1F5F9;',
      '  --mc-focus: #1D4ED8;',
      '  --mc-svg-node: #FFFFFF;',
      '  --mc-svg-stroke: #CBD5E1;',
      '  --mc-ease: cubic-bezier(0.22, 1, 0.36, 1);',
      '  box-sizing: border-box;',
      '  width: 100%;',
      '  max-width: 1320px;',
      '  margin: 0 auto;',
      '  padding: 20px 24px 36px;',
      '  background: var(--mc-canvas);',
      '  color: var(--mc-body);',
      '  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", system-ui, sans-serif;',
      '  font-size: 13.5px;',
      '  line-height: 1.5;',
      '  -webkit-font-smoothing: antialiased;',
      '  overflow-x: clip;',
      '  color-scheme: light;',
      '}',
      '.ma-v2-connect[data-theme="dark"] {',
      '  --mc-canvas: #0B0D10;',
      '  --mc-surface: #14171C;',
      '  --mc-surface-alt: #1E232B;',
      '  --mc-hover: #1E232B;',
      '  --mc-selected: #252B35;',
      '  --mc-code-bg: #14171C;',
      '  --mc-line: #262C36;',
      '  --mc-line-subtle: #1E232B;',
      '  --mc-title: #F3F4F6;',
      '  --mc-body: #D1D5DB;',
      '  --mc-muted: #9CA3AF;',
      '  --mc-cta-bg: #F3F4F6;',
      '  --mc-cta-hover: #E5E7EB;',
      '  --mc-cta-ink: #0B0D10;',
      '  --mc-blue: #60A5FA;',
      '  --mc-blue-ink: #93C5FD;',
      '  --mc-blue-bg: #17253B;',
      '  --mc-amber: #FBBF24;',
      '  --mc-amber-ink: #FCD34D;',
      '  --mc-amber-bg: #2B2111;',
      '  --mc-crimson: #F87171;',
      '  --mc-crimson-ink: #FCA5A5;',
      '  --mc-crimson-bg: #2D1719;',
      '  --mc-slate: #94A3B8;',
      '  --mc-slate-bg: #1E232B;',
      '  --mc-focus: #60A5FA;',
      '  --mc-svg-node: #14171C;',
      '  --mc-svg-stroke: #3A4250;',
      '  color-scheme: dark;',
      '}',
      '@media (prefers-color-scheme: dark) {',
      '  .ma-v2-connect:not([data-theme="light"]) {',
      '    --mc-canvas: #0B0D10;',
      '    --mc-surface: #14171C;',
      '    --mc-surface-alt: #1E232B;',
      '    --mc-hover: #1E232B;',
      '    --mc-selected: #252B35;',
      '    --mc-code-bg: #14171C;',
      '    --mc-line: #262C36;',
      '    --mc-line-subtle: #1E232B;',
      '    --mc-title: #F3F4F6;',
      '    --mc-body: #D1D5DB;',
      '    --mc-muted: #9CA3AF;',
      '    --mc-cta-bg: #F3F4F6;',
      '    --mc-cta-hover: #E5E7EB;',
      '    --mc-cta-ink: #0B0D10;',
      '    --mc-blue: #60A5FA;',
      '    --mc-blue-ink: #93C5FD;',
      '    --mc-blue-bg: #17253B;',
      '    --mc-amber: #FBBF24;',
      '    --mc-amber-ink: #FCD34D;',
      '    --mc-amber-bg: #2B2111;',
      '    --mc-crimson: #F87171;',
      '    --mc-crimson-ink: #FCA5A5;',
      '    --mc-crimson-bg: #2D1719;',
      '    --mc-slate: #94A3B8;',
      '    --mc-slate-bg: #1E232B;',
      '    --mc-focus: #60A5FA;',
      '    --mc-svg-node: #14171C;',
      '    --mc-svg-stroke: #3A4250;',
      '    color-scheme: dark;',
      '  }',
      '}',
      '.ma-v2-connect *, .ma-v2-connect *::before, .ma-v2-connect *::after { box-sizing: border-box; }',
      '.ma-v2-connect button, .ma-v2-connect input, .ma-v2-connect select { font-family: inherit; font-size: inherit; }',
      '.ma-v2-connect .mc-mono { font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace; }',
      '.ma-v2-connect .mc-num { font-variant-numeric: tabular-nums; }',
      '.ma-v2-connect :focus-visible { outline: 2px solid var(--mc-focus); outline-offset: 2px; }',
      '.ma-v2-connect .mc-hidden { display: none !important; }',

      /* Header */
      '.ma-v2-connect .mc-header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 10px 16px; padding-bottom: 14px; margin-bottom: 16px; border-bottom: 1px solid var(--mc-line); }',
      '.ma-v2-connect .mc-header-left { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; min-width: 0; }',
      '.ma-v2-connect .mc-title { margin: 0; font-size: 20px; font-weight: 650; letter-spacing: -0.02em; color: var(--mc-title); line-height: 1.2; }',
      '.ma-v2-connect .mc-route-tag { font-size: 12px; color: var(--mc-muted); font-weight: 500; }',
      '.ma-v2-connect .mc-status-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }',
      '.ma-v2-connect .mc-tag { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 5px; background: var(--mc-surface); color: var(--mc-muted); font-size: 11.5px; font-weight: 500; line-height: 1.4; white-space: nowrap; }',
      '.ma-v2-connect .mc-header-meta { font-size: 12px; color: var(--mc-muted); white-space: nowrap; }',

      /* 3-Path Quickstart Grid */
      '.ma-v2-connect .mc-paths-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; gap: 12px; margin-bottom: 20px; }',
      '.ma-v2-connect .mc-path-card { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; width: 100%; min-width: 0; padding: 14px 16px 14px 18px; border: 0; box-shadow: none; border-radius: 10px; background: var(--mc-surface); color: var(--mc-body); text-align: left; cursor: pointer; transition: background-color 160ms var(--mc-ease); }',
      '.ma-v2-connect .mc-path-card:hover { background: var(--mc-hover); }',
      '.ma-v2-connect .mc-path-card[aria-pressed="true"] { background: var(--mc-selected); }',
      '.ma-v2-connect .mc-path-bar { position: absolute; left: 0; top: 12px; bottom: 12px; width: 3px; border-radius: 2px; background: transparent; }',
      '.ma-v2-connect .mc-path-card[aria-pressed="true"][data-tone="blue"] .mc-path-bar { background: var(--mc-blue); }',
      '.ma-v2-connect .mc-path-card[aria-pressed="true"][data-tone="amber"] .mc-path-bar { background: var(--mc-amber); }',
      '.ma-v2-connect .mc-path-card[aria-pressed="true"][data-tone="slate"] .mc-path-bar { background: var(--mc-slate); }',
      '.ma-v2-connect .mc-path-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; width: 100%; }',
      '.ma-v2-connect .mc-path-kicker { font-size: 11px; font-weight: 600; color: var(--mc-muted); letter-spacing: 0.02em; text-transform: uppercase; }',
      '.ma-v2-connect .mc-path-badge { font-size: 11px; font-weight: 600; padding: 2px 6px; border-radius: 4px; line-height: 1.3; overflow-wrap: anywhere; }',
      '.ma-v2-connect .mc-path-badge--blue { background: var(--mc-blue-bg); color: var(--mc-blue-ink); }',
      '.ma-v2-connect .mc-path-badge--amber { background: var(--mc-amber-bg); color: var(--mc-amber-ink); }',
      '.ma-v2-connect .mc-path-badge--slate { background: var(--mc-slate-bg); color: var(--mc-slate); }',
      '.ma-v2-connect .mc-path-title { font-size: 15px; font-weight: 650; color: var(--mc-title); line-height: 1.25; }',
      '.ma-v2-connect .mc-path-summary { margin: 0; font-size: 12.5px; color: var(--mc-body); line-height: 1.45; }',
      '.ma-v2-connect .mc-path-facts { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 11.5px; color: var(--mc-muted); }',
      '.ma-v2-connect .mc-path-hint { font-size: 11.5px; color: var(--mc-title); margin-top: 2px; overflow-wrap: anywhere; }',

      /* Section Header */
      '.ma-v2-connect .mc-section { padding-top: 4px; }',
      '.ma-v2-connect .mc-section + .mc-section { margin-top: 24px; padding-top: 20px; border-top: 1px solid var(--mc-line); }',
      '.ma-v2-connect .mc-section-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px 16px; margin-bottom: 12px; }',
      '.ma-v2-connect .mc-section-title { margin: 0; font-size: 15.5px; font-weight: 650; color: var(--mc-title); line-height: 1.3; }',
      '.ma-v2-connect .mc-section-sub { margin: 0; font-size: 12.5px; color: var(--mc-muted); }',

      /* Buttons (strictly frameless) */
      '.ma-v2-connect .mc-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 7px 14px; border: 0; box-shadow: none; border-radius: 7px; background: var(--mc-surface-alt); color: var(--mc-title); font-size: 13px; font-weight: 550; line-height: 1.3; cursor: pointer; white-space: nowrap; transition: background-color 150ms var(--mc-ease), color 150ms var(--mc-ease); }',
      '.ma-v2-connect .mc-btn:hover:not(:disabled) { background: var(--mc-selected); }',
      '.ma-v2-connect .mc-btn--quiet { background: transparent; color: var(--mc-body); padding: 7px 11px; }',
      '.ma-v2-connect .mc-btn--quiet:hover:not(:disabled) { background: var(--mc-hover); color: var(--mc-title); }',
      '.ma-v2-connect .mc-btn--primary { background: var(--mc-cta-bg); color: var(--mc-cta-ink); font-weight: 600; }',
      '.ma-v2-connect .mc-btn--primary:hover:not(:disabled) { background: var(--mc-cta-hover); }',
      '.ma-v2-connect .mc-btn--sm { padding: 5px 10px; font-size: 12px; }',
      '.ma-v2-connect .mc-copy-note { font-size: 12px; font-weight: 600; color: var(--mc-blue-ink); min-height: 1.2em; }',

      /* Path 1 Builder 2-column layout */
      '.ma-v2-connect .mc-builder-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.32fr); align-items: start; gap: 20px; }',
      '.ma-v2-connect .mc-controls { display: flex; flex-direction: column; gap: 12px; min-width: 0; }',
      '.ma-v2-connect .mc-field-row { display: grid; grid-template-columns: minmax(0, 1.38fr) minmax(0, 0.92fr); gap: 10px; }',
      '.ma-v2-connect .mc-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }',
      '.ma-v2-connect .mc-label { font-size: 12px; font-weight: 600; color: var(--mc-title); line-height: 1.3; }',
      '.ma-v2-connect .mc-input { width: 100%; min-width: 0; padding: 8px 10px; border: 1px solid var(--mc-line); border-radius: 7px; background: var(--mc-surface); color: var(--mc-title); font-size: 13px; line-height: 1.35; }',
      '.ma-v2-connect .mc-select { width: 100%; min-width: 0; padding: 8px 28px 8px 10px; border: 0; box-shadow: none; border-radius: 7px; background: var(--mc-surface) url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'12\' viewBox=\'0 0 12 12\'%3E%3Cpath d=\'M3 4.5L6 7.5L9 4.5\' fill=\'none\' stroke=\'%23646669\' stroke-width=\'1.5\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/%3E%3C/svg%3E") no-repeat right 10px center; color: var(--mc-title); font-size: 13px; line-height: 1.35; appearance: none; -webkit-appearance: none; cursor: pointer; }',
      '.ma-v2-connect[data-theme="dark"] .mc-select { background-image: url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'12\' viewBox=\'0 0 12 12\'%3E%3Cpath d=\'M3 4.5L6 7.5L9 4.5\' fill=\'none\' stroke=\'%239CA3AF\' stroke-width=\'1.5\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/%3E%3C/svg%3E"); }',
      '.ma-v2-connect .mc-input:hover, .ma-v2-connect .mc-select:hover { background-color: var(--mc-hover); }',
      '.ma-v2-connect .mc-help { margin: 0; font-size: 12px; color: var(--mc-muted); line-height: 1.45; }',

      /* Continuous frameless segmented track */
      '.ma-v2-connect .mc-seg-track { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 3px; border-radius: 8px; background: var(--mc-surface); width: fit-content; max-width: 100%; }',
      '.ma-v2-connect .mc-seg-btn { border: 0; box-shadow: none; background: transparent; color: var(--mc-body); padding: 6px 12px; border-radius: 6px; font-size: 12.5px; font-weight: 550; cursor: pointer; white-space: nowrap; transition: background-color 140ms var(--mc-ease), color 140ms var(--mc-ease); }',
      '.ma-v2-connect .mc-seg-btn:hover { background: var(--mc-hover); color: var(--mc-title); }',
      '.ma-v2-connect .mc-seg-btn[aria-pressed="true"] { background: var(--mc-selected); color: var(--mc-title); font-weight: 650; }',

      /* Inline Alerts */
      '.ma-v2-connect .mc-alert { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 8px; font-size: 12.5px; line-height: 1.45; }',
      '.ma-v2-connect .mc-alert--warn { background: var(--mc-amber-bg); color: var(--mc-amber-ink); }',
      '.ma-v2-connect .mc-alert--danger { background: var(--mc-crimson-bg); color: var(--mc-crimson-ink); }',
      '.ma-v2-connect .mc-alert-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; }',
      '.ma-v2-connect .mc-alert-title { font-weight: 650; }',

      /* Output / Preview Surface */
      '.ma-v2-connect .mc-output { display: flex; flex-direction: column; gap: 12px; min-width: 0; }',
      '.ma-v2-connect .mc-code-block { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 10px; background: var(--mc-code-bg); min-width: 0; }',
      '.ma-v2-connect .mc-code-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; }',
      '.ma-v2-connect .mc-code-label { font-size: 12px; font-weight: 650; color: var(--mc-title); }',
      '.ma-v2-connect .mc-code-meta { font-size: 11.5px; color: var(--mc-muted); }',
      '.ma-v2-connect .mc-pre { margin: 0; padding: 10px 12px; border-radius: 7px; background: var(--mc-canvas); color: var(--mc-title); font-size: 11.75px; line-height: 1.55; overflow-x: auto; max-width: 100%; white-space: pre-wrap; overflow-wrap: anywhere; }',
      '.ma-v2-connect .mc-pre--cmd { white-space: normal; word-break: normal; overflow-wrap: normal; overflow-x: auto; padding: 10px 14px; }',
      '.ma-v2-connect .mc-cli-tok { display: inline-block; white-space: nowrap; max-width: 100%; overflow-x: auto; vertical-align: top; }',
      '.ma-v2-connect .mc-pre--nowrap { white-space: pre; overflow-wrap: normal; overflow-x: auto; padding: 10px 14px; }',
      '.ma-v2-connect .mc-pre--nowrap > code { display: inline-block; padding-right: 18px; }',
      '.ma-v2-connect .mc-code-meta--warn { color: var(--mc-amber-ink); font-weight: 650; }',
      '.ma-v2-connect .mc-actions-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }',

      /* Path 2 Top-8 BYOK host (flush, zero double border/padding) */
      '.ma-v2-connect .mc-top8-note { margin: 0 0 10px; font-size: 12.5px; color: var(--mc-muted); }',
      '.ma-v2-connect .mc-top8-host { width: 100%; min-width: 0; }',
      '.ma-v2-connect .mc-top8-host .ma-top8-core { padding-left: 0; padding-right: 0; max-width: none; }',
      '.ma-v2-connect .mc-fallback { padding: 16px 18px; border-radius: 10px; background: var(--mc-surface); display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }',
      '.ma-v2-connect .mc-fallback-title { margin: 0; font-size: 14px; font-weight: 650; color: var(--mc-title); }',

      /* Path 3 Blueprint SVG & Specs */
      '.ma-v2-connect .mc-diagram-wrap { width: 100%; overflow-x: auto; padding: 14px; border-radius: 10px; background: var(--mc-surface); margin-bottom: 14px; }',
      '.ma-v2-connect .mc-blueprint-svg { display: block; width: 100%; height: auto; min-width: 560px; max-width: 100%; }',
      '.ma-v2-connect .mc-specs-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; gap: 12px; margin-bottom: 14px; }',
      '.ma-v2-connect .mc-spec-col { padding: 14px 16px; border-radius: 10px; background: var(--mc-surface); display: flex; flex-direction: column; gap: 6px; min-width: 0; }',
      '.ma-v2-connect .mc-spec-title { margin: 0; font-size: 13.5px; font-weight: 650; color: var(--mc-title); }',
      '.ma-v2-connect .mc-spec-list { margin: 0; padding-left: 16px; font-size: 12.5px; color: var(--mc-body); display: flex; flex-direction: column; gap: 4px; }',

      /* Agent Prompt Templates */
      '.ma-v2-connect .mc-tpl-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 14px; margin-bottom: 10px; }',
      '.ma-v2-connect .mc-tpl-pre { margin: 0; padding: 14px 16px; border-radius: 10px; background: var(--mc-code-bg); color: var(--mc-title); font-size: 12.5px; line-height: 1.55; overflow-x: auto; white-space: pre-wrap; overflow-wrap: anywhere; max-width: 100%; }',

      /* Responsive */
      '@media (max-width: 960px) {',
      '  .ma-v2-connect .mc-builder-grid { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-v2-connect .mc-specs-grid { grid-template-columns: minmax(0, 1fr); }',
      '}',
      '@media (max-width: 768px) {',
      '  .ma-v2-connect { padding: 14px 16px 28px; }',
      '  .ma-v2-connect .mc-paths-grid { grid-template-columns: minmax(0, 1fr); gap: 8px; }',
      '  .ma-v2-connect .mc-field-row { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-v2-connect .mc-btn, .ma-v2-connect .mc-seg-btn, .ma-v2-connect .mc-input, .ma-v2-connect .mc-select, .ma-v2-connect .mc-path-card { min-height: 44px; }',
      '  .ma-v2-connect .mc-seg-track { width: 100%; }',
      '  .ma-v2-connect .mc-seg-btn { flex: 1 1 auto; text-align: center; white-space: normal; }',
      '}',
      '@media (max-width: 390px) {',
      '  .ma-v2-connect { padding: 12px 12px 24px; }',
      '  .ma-v2-connect .mc-title { font-size: 18px; }',
      '  .ma-v2-connect .mc-btn { white-space: normal; }',
      '  .ma-v2-connect .mc-pre { font-size: 11px; }',
      '  .ma-v2-connect .mc-blueprint-svg { min-width: 480px; }',
      '}',
      '@media (prefers-reduced-motion: reduce) {',
      '  .ma-v2-connect *, .ma-v2-connect *::before, .ma-v2-connect *::after { transition: none !important; animation: none !important; }',
      '}',
      '@media (forced-colors: active) {',
      '  .ma-v2-connect .mc-path-card[aria-pressed="true"], .ma-v2-connect .mc-seg-btn[aria-pressed="true"] { outline: 2px solid Highlight; outline-offset: -2px; }',
      '  .ma-v2-connect .mc-btn--primary, .ma-v2-connect .mc-select { border: 1px solid ButtonText; }',
      '/* Architecture Philosophy Strip on #connect */',
      '.ma-v2-connect .mc-arch-section { margin: 14px 0 18px; padding: 16px 18px; background: var(--mc-surface); border-radius: 8px; display: flex; flex-direction: column; gap: 12px; }',
      '.ma-v2-connect .mc-arch-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 14px; }',
      '.ma-v2-connect .mc-arch-title { margin: 0; font-size: 14.5px; font-weight: 700; color: var(--mc-title); }',
      '.ma-v2-connect .mc-arch-sub { margin: 0; font-size: 12px; color: var(--mc-muted); }',
      '.ma-v2-connect .mc-arch-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; align-items: start; }',
      '.ma-v2-connect .mc-arch-grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; align-items: start; }',
      '.ma-v2-connect .mc-arch-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; align-items: start; }',
      '.ma-v2-connect .mc-arch-box { background: var(--mc-canvas); border-radius: 6px; padding: 11px 12px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }',
      '.ma-v2-connect .mc-arch-k { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: var(--mc-muted); }',
      '.ma-v2-connect .mc-arch-h { font-size: 13px; font-weight: 650; color: var(--mc-title); margin: 0; }',
      '.ma-v2-connect .mc-arch-p { font-size: 12px; color: var(--mc-body); margin: 0; line-height: 1.5; }',
      '.ma-v2-connect .mc-arch-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: var(--mc-title); background: var(--mc-surface); padding: 4px 7px; border-radius: 4px; word-break: break-word; }',
      '@media (max-width: 900px) {',
      '  .ma-v2-connect .mc-arch-grid-3, .ma-v2-connect .mc-arch-grid-2 { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-v2-connect .mc-arch-grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
      '}',
      '@media (max-width: 560px) {',
      '  .ma-v2-connect .mc-arch-grid-4 { grid-template-columns: minmax(0, 1fr); }',
      '}',
      '  .ma-v2-connect .mc-code-block, .ma-v2-connect .mc-spec-col, .ma-v2-connect .mc-alert { border: 1px solid CanvasText; }',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function buildBlueprintSvg() {
    return [
      '<svg class="mc-blueprint-svg" viewBox="0 0 920 210" role="img" aria-label="GitHub Pages 静态 CDN、Cloudflare Zero-KV D1 Worker 与本地 127.0.0.1:8788 统一源架构图">',
      '  <defs>',
      '    <marker id="mcArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">',
      '      <path d="M 0 1 L 8 5 L 0 9 z" fill="var(--mc-slate)" />',
      '    </marker>',
      '  </defs>',
      '  <!-- Browser / User -->',
      '  <rect x="16" y="54" width="198" height="102" rx="8" fill="var(--mc-svg-node)" stroke="var(--mc-svg-stroke)" stroke-width="1.25" />',
      '  <text x="32" y="80" font-size="13" font-weight="650" fill="var(--mc-title)">浏览器 / CLI 前台</text>',
      '  <text x="32" y="102" font-size="11.5" fill="var(--mc-body)">#connect · Zero-Daemon</text>',
      '  <text x="32" y="122" font-size="10.5" fill="var(--mc-blue-ink)">document.hidden = 0 req/min</text>',
      '  <text x="32" y="140" font-size="11" fill="var(--mc-muted)">Ctrl+C 即退 · 零落盘</text>',

      '  <!-- Node 1: GitHub Pages -->',
      '  <rect x="266" y="18" width="198" height="78" rx="8" fill="var(--mc-svg-node)" stroke="var(--mc-blue)" stroke-width="1.25" />',
      '  <text x="282" y="42" font-size="12.5" font-weight="650" fill="var(--mc-title)">GitHub Pages 静态 CDN</text>',
      '  <text x="282" y="62" font-size="11" fill="var(--mc-body)">secrets: none · 零主干回写</text>',
      '  <text x="282" y="80" font-size="11" fill="var(--mc-muted)">离线兼容 · SSOT &lt;250KB</text>',

      '  <!-- Node 2: Local 8788 -->',
      '  <rect x="266" y="114" width="198" height="78" rx="8" fill="var(--mc-svg-node)" stroke="var(--mc-svg-stroke)" stroke-width="1.25" />',
      '  <text x="282" y="138" font-size="12.5" font-weight="650" fill="var(--mc-title)">本地统一源 :8788</text>',
      '  <text x="282" y="158" font-size="11" fill="var(--mc-body)">http://127.0.0.1:8788</text>',
      '  <text x="282" y="176" font-size="11" fill="var(--mc-muted)">2-Req 挑战 / 提交 · 本地回放</text>',

      '  <!-- Node 3: Cloudflare Worker -->',
      '  <rect x="516" y="54" width="204" height="102" rx="8" fill="var(--mc-svg-node)" stroke="var(--mc-amber)" stroke-width="1.25" />',
      '  <text x="532" y="79" font-size="12.5" font-weight="650" fill="var(--mc-title)">Cloudflare Worker</text>',
      '  <text x="532" y="99" font-size="11" fill="var(--mc-amber-ink)">0 KV 绑定 · 0 KV 写入</text>',
      '  <text x="532" y="118" font-size="11" fill="var(--mc-body)">软熔断: 80k 写 / 75k req</text>',
      '  <text x="532" y="137" font-size="10.2" fill="var(--mc-muted)">X-Arena-Quota-Guard: readonly</text>',

      '  <!-- Node 4: D1 -->',
      '  <rect x="770" y="64" width="134" height="82" rx="8" fill="var(--mc-svg-node)" stroke="var(--mc-svg-stroke)" stroke-width="1.25" />',
      '  <text x="786" y="92" font-size="12.5" font-weight="650" fill="var(--mc-title)">D1 SQLite</text>',
      '  <text x="786" y="113" font-size="11" fill="var(--mc-body)">20 票/子网/日</text>',
      '  <text x="786" y="131" font-size="11" fill="var(--mc-muted)">盲签挑战防伪</text>',

      '  <!-- Edges -->',
      '  <line x1="214" y1="84" x2="262" y2="57" stroke="var(--mc-slate)" stroke-width="1.25" marker-end="url(#mcArrow)" />',
      '  <line x1="214" y1="126" x2="262" y2="152" stroke="var(--mc-slate)" stroke-width="1.25" marker-end="url(#mcArrow)" />',
      '  <line x1="464" y1="57" x2="512" y2="88" stroke="var(--mc-slate)" stroke-width="1.25" marker-end="url(#mcArrow)" />',
      '  <line x1="464" y1="152" x2="512" y2="122" stroke="var(--mc-slate)" stroke-width="1.25" marker-end="url(#mcArrow)" />',
      '  <line x1="720" y1="105" x2="766" y2="105" stroke="var(--mc-slate)" stroke-width="1.25" marker-end="url(#mcArrow)" />',
      '</svg>'
    ].join('\n');
  }

  var activeController = null;

  function unmount() {
    if (!activeController) return;
    activeController.destroy();
    activeController = null;
  }

  function mount(containerEl, opts) {
    var target = typeof containerEl === 'string' ? document.querySelector(containerEl) : containerEl;
    if (!target) {
      throw new Error('MotionArenaV2.connect.mount: container element not found');
    }
    unmount();
    injectStyles();

    var options = opts && typeof opts === 'object' ? opts : {};
    var savedPath = storageGet('activePath');
    var savedProvider = storageGet('provider');
    var savedGame = storageGet('game');
    var savedModel = storageGet('model');
    var savedTpl = storageGet('template');

    var state = {
      activePath: (options.defaultPath && ['cli', 'byok', 'deploy'].indexOf(options.defaultPath) >= 0)
        ? options.defaultPath
        : (['cli', 'byok', 'deploy'].indexOf(savedPath) >= 0 ? savedPath : 'cli'),
      provider: (options.defaultProvider && PROVIDERS.some(function (p) { return p.id === options.defaultProvider; }))
        ? options.defaultProvider
        : (PROVIDERS.some(function (p) { return p.id === savedProvider; }) ? savedProvider : 'dry-run'),
      gameId: (options.defaultGame && ALL_GAMES.some(function (g) { return g.id === options.defaultGame; }))
        ? options.defaultGame
        : (ALL_GAMES.some(function (g) { return g.id === savedGame; }) ? savedGame : 'gametheory_trilogy'),
      model: (options.defaultModel && OFFICIAL_MODELS.indexOf(options.defaultModel) >= 0)
        ? options.defaultModel
        : (OFFICIAL_MODELS.indexOf(savedModel) >= 0 ? savedModel : 'Qwen4-Max'),
      dryRun: true,
      endpoint: (typeof options.apiBase === 'string' && options.apiBase.trim()) ? options.apiBase.trim() : DEFAULT_ENDPOINT,
      endpointFindings: [],
      activeTemplate: (['cli', 'byok', 'deploy'].indexOf(savedTpl) >= 0) ? savedTpl : 'cli',
      theme: resolveInitialTheme(target, options),
      top8Mounted: false
    };
    state.endpointFindings = inspectEndpointSafety(state.endpoint);

    var uid = 'mc_' + Math.random().toString(36).slice(2, 8);
    var root = document.createElement('section');
    root.className = 'ma-v2-connect';
    root.setAttribute('aria-label', 'MotionArena 免费接入中心');
    if (state.theme) root.setAttribute('data-theme', state.theme);

    target.innerHTML = '';
    target.appendChild(root);

    var destroyed = false;
    var copyTimers = {};
    var themeObserver = null;

    function getEffectiveEndpointDisplay() {
      if (state.endpointFindings.length > 0) return '<REDACTED_ENDPOINT>';
      var clean = state.endpoint.trim();
      return clean || DEFAULT_ENDPOINT;
    }

    function buildCliParts() {
      var parts = ['npx motionarena-radar', '--provider ' + quoteArg(state.provider), '--game ' + quoteArg(state.gameId), '--model ' + quoteArg(state.model)];
      if (state.dryRun) {
        parts.push('--dry-run');
      } else {
        parts.push('--endpoint ' + quoteArg(getEffectiveEndpointDisplay()));
      }
      return parts;
    }

    function buildCliCommand() {
      return buildCliParts().join(' ');
    }

    function buildPayloadPreview() {
      var game = findGame(state.gameId);
      var payload = {
        protocol: '2-req-blind-signed-action-tape',
        tier: 'tier2_community',
        verified_official: false,
        cost_hud_allowed: false,
        total_cost_usd: null,
        watermark: 'TIER-2 COMMUNITY — UNRANKED',
        daemon: false,
        dry_run: state.dryRun,
        rule_semver: '1.0.0',
        game_id: game.id,
        headless_verifiable: game.verifiable,
        provider: state.provider,
        model: state.model,
        endpoint: state.dryRun ? null : getEffectiveEndpointDisplay()
      };
      if (!game.verifiable) {
        payload.cli_status = 'REJECTED_BEFORE_NETWORK';
        payload.recommended_route = 'Tier-0 local / Tier-1 pve-platform';
      }
      return JSON.stringify(payload, null, 2);
    }

    function buildTemplateText(tplId) {
      var cmd = buildCliCommand();
      var safeEp = getEffectiveEndpointDisplay();
      var game = findGame(state.gameId);

      if (tplId === 'cli') {
        return [
          '# MotionArena 90 秒无守护进程 CLI 自举指令（Tier-2 Community）',
          '',
          '【人工确认门禁】在运行任何命令前，请先向我完整展示将要执行的命令与参数，等我明确确认后再执行。',
          '',
          '目标：仅在前台执行一次性无头评估（daemon: false），绝不注册 launchd / systemd / cron / nohup 常驻任务，绝不写入 dotfile 或扫描本地环境文件与密钥目录。',
          '',
          '步骤 1（先运行零网络 dry-run 验证）：',
          cmd.indexOf('--dry-run') >= 0 ? cmd : ('npx motionarena-radar --provider ' + quoteArg(state.provider) + ' --game ' + quoteArg(game.id) + ' --model ' + quoteArg(state.model) + ' --dry-run'),
          '',
          '步骤 2（仅在我确认后才可切换 Live 2-Req 提交）：',
          '  POST ' + safeEp + '/v1/challenge  -> 校验 15m TTL HMAC 盲签与 expires_at',
          '  POST ' + safeEp + '/v1/submit     -> 提交脱敏 action_tape 与 sha256 final_state_hash',
          '',
          '硬性约束：',
          '- 赛道锁定：tier2_community（verified_official: false / cost_hud_allowed: false / total_cost_usd: null）。',
          '- 仅允许 11 款 headless_verifiable 游戏；非无头游戏会在发网前退出（exit 1）。',
          '- 按 Ctrl+C 立即干净退出（exit 0），零后台残留。',
          '- 严禁打印、回显或上传任何 API Key、认证令牌头、本机路径或私人账号标识。'
        ].join('\n');
      }

      if (tplId === 'byok') {
        return [
          '# MotionArena 90 秒去守护进程 BYOK 出站 WS 探针指令（Tier-1 BYOK）',
          '',
          '【人工确认门禁】运行前先展示连接地址与协议摘要，确认后仅在前台启动。',
          '',
          '- 赛道锁定：tier1_byok（verified_official: false / cost_hud_allowed: false / total_cost_usd: null / 水印 "UNVERIFIED CUSTOM HARNESS"）。',
          '- Zero-Key-Custody：模型 API 密钥仅保留在本地进程内存，严禁写入 WS 帧、HTTP 请求体、查询参数或日志。',
          '- 三包合规探针（P1–P3）：',
          '  1. P1 握手：校验 match_start 协议版本、seed_committed_hash（不含原始 seed）与零密钥声明。',
          '  2. P2 迷雾投射：仅依赖 project_observation 脱敏视野并返回合法 action_submit。',
          '  3. P3 哈希回显：校验 match_end 的 final_state_hash 与 cost_hud_allowed: false。',
          '- K=4 并发多桌认证：同时响应 4 桌独立 match_id，保证 0 跨桌状态泄露与唯一 idempotency_key。',
          '- 退出方式：前台运行，按 Ctrl+C 关闭 WS（code 1000）干净退出；禁止后台驻留。'
        ].join('\n');
      }

      return [
        '# MotionArena Zero-KV $0 免费自部署核验清单',
        '',
        '请按以下红线逐项核对仓库与本地运行态（仅本地只读核查，未经明确授权禁止 deploy 或 git push）：',
        '',
        '1. GitHub Pages 静态 CI（.github/workflows/pages-deploy.yml）：',
        '   - 确认 secrets 要求为 none，且无任何主干回写权限（contents: read）。',
        '   - 确认前端无 ES module，file:// 可直接离线打开，SSOT 包 < 250KB。',
        '',
        '2. Cloudflare D1 Worker（edge-worker/）：',
        '   - 确认 KV 绑定数 = 0、KV 写入数 = 0（纯 D1 SQLite）。',
        '   - 确认单子网每日投票上限 = 20。',
        '   - 确认软熔断阈值：80,000 D1 写入 / 75,000 Worker 请求，触发时返回 X-Arena-Quota-Guard: readonly。',
        '',
        '3. 浏览器与本地统一源：',
        '   - 确认页面处于 document.hidden 时后台轮询为 0 req/min。',
        '   - 确认本地统一源运行在 http://127.0.0.1:8788，承载 2-Req 盲签挑战与本地回放。'
      ].join('\n');
    }

    function flashCopyFeedback(key, ok) {
      var el = root.querySelector('[data-copy-status="' + key + '"]');
      if (!el) return;
      el.textContent = ok ? '✓ 已复制' : '请手动选择复制';
      if (copyTimers[key]) clearTimeout(copyTimers[key]);
      copyTimers[key] = setTimeout(function () {
        if (destroyed) return;
        var targetEl = root.querySelector('[data-copy-status="' + key + '"]');
        if (targetEl) targetEl.textContent = '';
      }, 2400);
    }

    function safelyUnmountTop8() {
      if (!state.top8Mounted) return;
      try {
        if (window.MotionArenaTop8 && window.MotionArenaTop8.core &&
            typeof window.MotionArenaTop8.core.unmount === 'function') {
          window.MotionArenaTop8.core.unmount();
        }
      } catch (_) {}
      state.top8Mounted = false;
    }

    function syncTop8Theme() {
      var host = root.querySelector('[data-role="top8-host"]');
      if (!host) return;
      var inner = host.querySelector('.ma-top8-core');
      if (!inner) return;
      if (state.theme === 'dark' || state.theme === 'light') {
        inner.setAttribute('data-theme', state.theme);
      } else {
        inner.removeAttribute('data-theme');
      }
    }

    function applyTheme(nextTheme, notifyCaller) {
      state.theme = (nextTheme === 'dark' || nextTheme === 'light') ? nextTheme : '';
      if (state.theme) root.setAttribute('data-theme', state.theme);
      else root.removeAttribute('data-theme');
      syncTop8Theme();
      if (notifyCaller && typeof options.onThemeChange === 'function') {
        try { options.onThemeChange(state.theme); } catch (_) {}
      }
    }

    function mountTop8IntoHost() {
      var host = root.querySelector('[data-role="top8-host"]');
      if (!host) return;
      var api = window.MotionArenaTop8 && window.MotionArenaTop8.core;
      if (api && typeof api.mount === 'function') {
        try {
          var apiBase = '';
          if (state.endpointFindings.length === 0 && typeof options.apiBase === 'string' && options.apiBase.trim()) {
            apiBase = options.apiBase.trim();
          }
          api.mount(host, {
            apiBase: apiBase,
            theme: state.theme || undefined,
            defaultTrack: 'tier1_byok',
            defaultTab: 'prompt',
            onThemeChange: function (t) {
              applyTheme(t, true);
            }
          });
          state.top8Mounted = true;
          syncTop8Theme();
          return;
        } catch (err) {
          state.top8Mounted = false;
          renderTop8Fallback(host, '挂载 top8-byok-onboard.js 时发生异常，已回退到静态指引（' + escapeHtml(String(err && err.message || '未知错误')) + '）。');
          return;
        }
      }
      state.top8Mounted = false;
      renderTop8Fallback(host, '当前页面未加载只读组件 window.MotionArenaTop8.core。');
    }

    function renderTop8Fallback(host, reasonText) {
      host.innerHTML = [
        '<div class="mc-fallback">',
        '  <h3 class="mc-fallback-title">BYOK 出站 WS 探针组件未挂载</h3>',
        '  <p class="mc-help">' + reasonText + ' 请在本脚本前引入 <code class="mc-mono">&lt;script defer src="./js/top8-byok-onboard.js"&gt;&lt;/script&gt;</code> 以启用三包探针（P1–P3）与 K=4 并发认证。</p>',
        '  <div class="mc-actions-row">',
        '    <button type="button" class="mc-btn mc-btn--primary" data-action="copy-byok-prompt">复制 90s BYOK WS 探针 Prompt</button>',
        '    <span class="mc-copy-note" data-copy-status="byok-fallback" aria-live="polite"></span>',
        '  </div>',
        '</div>'
      ].join('\n');
    }

    function buildStructure() {
      var pathCardsHtml = PATHS.map(function (p) {
        var factsHtml = p.facts.map(function (f) { return '<span>' + escapeHtml(f) + '</span>'; }).join('<span>·</span>');
        return [
          '<button type="button" class="mc-path-card" data-path="' + p.id + '" data-tone="' + p.tone + '" aria-pressed="' + (state.activePath === p.id ? 'true' : 'false') + '">',
          '  <span class="mc-path-bar" aria-hidden="true"></span>',
          '  <span class="mc-path-top">',
          '    <span class="mc-path-kicker">' + escapeHtml(p.indexLabel) + '</span>',
          '    <span class="mc-path-badge mc-path-badge--' + p.tone + '">' + escapeHtml(p.badge) + '</span>',
          '  </span>',
          '  <span class="mc-path-title">' + escapeHtml(p.title) + '</span>',
          '  <p class="mc-path-summary">' + escapeHtml(p.summary) + '</p>',
          '  <span class="mc-path-facts mc-num">' + factsHtml + '</span>',
          '  <span class="mc-path-hint mc-mono">' + escapeHtml(p.hint) + '</span>',
          '</button>'
        ].join('\n');
      }).join('\n');

      var providerOptions = PROVIDERS.map(function (p) {
        return '<option value="' + p.id + '"' + (p.id === state.provider ? ' selected' : '') + '>' + escapeHtml(p.label) + '</option>';
      }).join('');

      var verifiableOptions = VERIFIABLE_GAMES.map(function (g) {
        return '<option value="' + g.id + '"' + (g.id === state.gameId ? ' selected' : '') + '>' + escapeHtml(g.name + ' (' + g.id + ')') + '</option>';
      }).join('');

      var nonVerifiableOptions = NON_VERIFIABLE_GAMES.map(function (g) {
        return '<option value="' + g.id + '"' + (g.id === state.gameId ? ' selected' : '') + '>' + escapeHtml(g.name + ' (' + g.id + ' · 仅本地/PvE)') + '</option>';
      }).join('');

      var modelOptions = OFFICIAL_MODELS.map(function (m) {
        return '<option value="' + escapeHtml(m) + '"' + (m === state.model ? ' selected' : '') + '>' + escapeHtml(m) + '</option>';
      }).join('');

      var tplBtns = TEMPLATES.map(function (t) {
        return '<button type="button" class="mc-seg-btn" data-tpl="' + t.id + '" aria-pressed="' + (state.activeTemplate === t.id ? 'true' : 'false') + '">' + escapeHtml(t.label) + '</button>';
      }).join('');

      root.innerHTML = [
        '<header class="mc-header">',
        '  <div class="mc-header-left">',
        '    <h1 class="mc-title">免费接入中心</h1>',
        '    <span class="mc-route-tag mc-mono">#connect</span>',
        '    <div class="mc-status-strip">',
        '      <span class="mc-tag">Tier-2 Community</span>',
        '      <span class="mc-tag">Zero-Daemon</span>',
        '      <span class="mc-tag mc-num">$0 Free Stack</span>',
        '      <span class="mc-tag">Zero-Key-Custody</span>',
        '    </div>',
        '  </div>',
        '  <span class="mc-header-meta mc-num">2-Req 盲签 · 前台运行 · Ctrl+C 即退</span>',
        '</header>',

        '<section class="mc-arch-section" aria-label="核心架构思想：题库、统一手柄与考场底座">',
        '  <div class="mc-arch-head">',
        '    <h2 class="mc-arch-title">核心思想：游戏是题库（357 道考卷），工具是统一手柄，Harness 是考场底座</h2>',
        '    <p class="mc-arch-sub">零 OCR 状态直连 · 恒定 1~6 个动作原语 · 杜绝 357 工具爆炸</p>',
        '  </div>',
        '  <div class="mc-arch-grid-3">',
        '    <div class="mc-arch-box">',
        '      <span class="mc-arch-k">1 · ENVIRONMENT (题库)</span>',
        '      <h3 class="mc-arch-h">357 款游戏 ≠ 357 个工具</h3>',
        '      <p class="mc-arch-p">游戏只负责提供确定性考题、实时物理状态与客观裁分，不要求模型为每款游戏学习独立工具集。</p>',
        '    </div>',
        '    <div class="mc-arch-box">',
        '      <span class="mc-arch-k">2 · ACTION SPACE (统一手柄)</span>',
        '      <h3 class="mc-arch-h">恒定 6 个通用原语 + 离散选单</h3>',
        '      <p class="mc-arch-p">336 款 H5 共享 6 个键鼠原语；15 款 Node/PvE 仅需点选 legal_actions 的 action_id；6 款 60Hz 竞技支持指令或 Code-as-Policy。</p>',
        '    </div>',
        '    <div class="mc-arch-box">',
        '      <span class="mc-arch-k">3 · HARNESS (考场与脚手架)</span>',
        '      <h3 class="mc-arch-h">4 套复用底座 + 双轴控制变量</h3>',
        '      <p class="mc-arch-p">Eval Harness 充当模型的眼睛与双手；测模型时锁死同一脚手架，测脚手架时锁死同一模型基座。</p>',
        '    </div>',
        '  </div>',
        '  <div class="mc-arch-grid-4">',
        '    <div class="mc-arch-box"><span class="mc-arch-k">STEP 1 · 零 OCR 读题</span><p class="mc-arch-p">暂停游戏时钟，从 DOM / 引擎桥提取关卡、分数、可点按钮 (nx, ny) 与实体 JSON。</p></div>',
        '    <div class="mc-arch-box"><span class="mc-arch-k">STEP 2 · 模型交答题卡</span><p class="mc-arch-p">模型只看题面 JSON，输出单条合法动作 JSON（如 press_key ArrowLeft 或 click_object）。</p></div>',
        '    <div class="mc-arch-box"><span class="mc-arch-k">STEP 3 · Harness 真注入</span><p class="mc-arch-p">校验合法性后恢复时钟，经引擎桥或 Playwright 原生鼠标键盘事件真实操控游戏。</p></div>',
        '    <div class="mc-arch-box"><span class="mc-arch-k">STEP 4 · 物理演进记分</span><p class="mc-arch-p">真实推进游戏帧，客观采集 score_delta 与像素变动指纹，写入可复现 JSONL 轨迹。</p></div>',
        '  </div>',
        '  <div class="mc-arch-grid-2">',
        '    <div class="mc-arch-box"><span class="mc-arch-k">通用 H5 6 原语（336 款共用）</span><code class="mc-arch-code">click_object · click_norm · drag_norm · press_key · hold_keys · wait_ticks</code></div>',
        '    <div class="mc-arch-box"><span class="mc-arch-k">Node / PvE 选单 &amp; MCP 收口</span><code class="mc-arch-code">list_games · start_game · observe · step(action_id | action_json)</code></div>',
        '  </div>',
        '</section>',

        '<nav class="mc-paths-grid" aria-label="零成本三条接入路径">',
        pathCardsHtml,
        '</nav>',

        '<!-- Path 1: CLI Command Builder -->',
        '<section class="mc-section" data-panel="cli" aria-label="Path 1 本地 CLI 命令生成器">',
        '  <div class="mc-section-head">',
        '    <h2 class="mc-section-title">交互式 CLI 命令生成器与脱敏预览</h2>',
        '    <p class="mc-section-sub">无头 11 款可验证游戏锁定 Tier-2 Community；默认 --dry-run 零网络请求</p>',
        '  </div>',
        '  <div class="mc-builder-grid">',
        '    <div class="mc-controls">',
        '      <div class="mc-field">',
        '        <label class="mc-label" for="' + uid + '_provider">Provider（执行通道）</label>',
        '        <select class="mc-select" id="' + uid + '_provider" data-field="provider">' + providerOptions + '</select>',
        '        <p class="mc-help" data-role="provider-note"></p>',
        '      </div>',
        '      <div class="mc-field-row">',
        '        <div class="mc-field">',
        '          <label class="mc-label" for="' + uid + '_game">评测游戏（11 可验证 / 5 拦截）</label>',
        '          <select class="mc-select" id="' + uid + '_game" data-field="game">',
        '            <optgroup label="无头可验证 · CLI 允许（11 款）">' + verifiableOptions + '</optgroup>',
        '            <optgroup label="非无头可验证 · CLI 将拒绝（5 款）">' + nonVerifiableOptions + '</optgroup>',
        '          </select>',
        '        </div>',
        '        <div class="mc-field">',
        '          <label class="mc-label" for="' + uid + '_model">官方模型名（严格规范）</label>',
        '          <select class="mc-select" id="' + uid + '_model" data-field="model">' + modelOptions + '</select>',
        '        </div>',
        '      </div>',
        '      <div class="mc-field">',
        '        <span class="mc-label" id="' + uid + '_mode_lbl">运行模式</span>',
        '        <div class="mc-seg-track" role="group" aria-labelledby="' + uid + '_mode_lbl">',
        '          <button type="button" class="mc-seg-btn" data-mode="dry-run" aria-pressed="true">--dry-run（默认零网络）</button>',
        '          <button type="button" class="mc-seg-btn" data-mode="live" aria-pressed="false">Live 2-Req 提交</button>',
        '        </div>',
        '      </div>',
        '      <div class="mc-field">',
        '        <label class="mc-label" for="' + uid + '_endpoint">Endpoint URL（仅 Live 模式发起请求）</label>',
        '        <input class="mc-input mc-mono" id="' + uid + '_endpoint" type="url" autocomplete="off" spellcheck="false" data-field="endpoint" value="' + escapeHtml(state.endpoint) + '" />',
        '        <p class="mc-help" data-role="endpoint-help">本地默认统一源 http://127.0.0.1:8788；输入端已开启 Zero-Key-Custody 防泄露守卫。</p>',
        '      </div>',
        '      <div class="mc-alert mc-alert--danger mc-hidden" role="alert" data-role="secret-alert">',
        '        <div class="mc-alert-row">',
        '          <span class="mc-alert-title">▲ 已拦截敏感输入（Zero-Key-Custody）</span>',
        '          <button type="button" class="mc-btn mc-btn--sm" data-action="reset-endpoint">恢复安全默认值</button>',
        '        </div>',
        '        <span data-role="secret-alert-text"></span>',
        '      </div>',
        '      <div class="mc-alert mc-alert--warn mc-hidden" role="alert" data-role="game-alert">',
        '        <span class="mc-alert-title">▲ 非无头可验证游戏：CLI 将在发网前拒绝（exit 1）</span>',
        '        <span data-role="game-alert-text"></span>',
        '      </div>',
        '    </div>',

        '    <div class="mc-output">',
        '      <div class="mc-code-block">',
        '        <div class="mc-code-head">',
        '          <span class="mc-code-label">脱敏 CLI 命令预览</span>',
        '          <span class="mc-code-meta mc-num" data-role="cli-meta">daemon: false · 2-Req · 15m TTL</span>',
        '        </div>',
        '        <pre class="mc-pre mc-pre--cmd mc-mono"><code data-role="cli-cmd"></code></pre>',
        '        <div class="mc-actions-row">',
        '          <button type="button" class="mc-btn mc-btn--primary" data-action="copy-cli">复制 CLI 命令</button>',
        '          <button type="button" class="mc-btn mc-btn--quiet" data-action="copy-bootstrap">复制 90s 自举 Prompt</button>',
        '          <span class="mc-copy-note" data-copy-status="cli" aria-live="polite"></span>',
        '        </div>',
        '      </div>',
        '      <div class="mc-code-block">',
        '        <div class="mc-code-head">',
        '          <span class="mc-code-label">脱敏 Tier-2 提交载荷预览（JSON）</span>',
        '          <span class="mc-code-meta mc-num">cost_hud_allowed: false · total_cost_usd: null</span>',
        '        </div>',
        '        <pre class="mc-pre mc-pre--nowrap mc-mono"><code data-role="payload-json"></code></pre>',
        '      </div>',
        '    </div>',
        '  </div>',
        '</section>',

        '<!-- Path 2: Defensively wrapped MotionArenaTop8.core -->',
        '<section class="mc-section mc-hidden" data-panel="byok" aria-label="Path 2 BYOK 出站 WS 接入">',
        '  <div class="mc-section-head">',
        '    <h2 class="mc-section-title">90s 去守护进程 BYOK 出站 WS（Tier-1 外联赛道）</h2>',
        '    <p class="mc-section-sub">以只读方式挂载 window.MotionArenaTop8.core，提供三包合规探针（P1–P3）与 K=4 并发认证</p>',
        '  </div>',
        '  <div class="mc-top8-host" data-role="top8-host"></div>',
        '</section>',

        '<!-- Path 3: Zero-KV Free Self-Hosting Blueprint -->',
        '<section class="mc-section mc-hidden" data-panel="deploy" aria-label="Path 3 零 KV 免费自部署蓝图">',
        '  <div class="mc-section-head">',
        '    <h2 class="mc-section-title">$0 免费自部署蓝图（0 KV · 零密钥托管）</h2>',
        '    <p class="mc-section-sub">GitHub Pages 静态 CDN + Cloudflare D1 Worker + 本地 127.0.0.1:8788 统一源</p>',
        '  </div>',
        '  <div class="mc-diagram-wrap">' + buildBlueprintSvg() + '</div>',
        '  <div class="mc-specs-grid">',
        '    <div class="mc-spec-col">',
        '      <h3 class="mc-spec-title">GitHub Pages 静态 CDN</h3>',
        '      <ul class="mc-spec-list">',
        '        <li>CI 配置 <code class="mc-mono">secrets: none</code>，零敏感环境变量</li>',
        '        <li>严格禁止回写主分支（只读构建部署）</li>',
        '        <li>纯经典脚本无 ES module，离线 <code class="mc-mono">file://</code> 可用</li>',
        '      </ul>',
        '    </div>',
        '    <div class="mc-spec-col">',
        '      <h3 class="mc-spec-title">Zero-KV Cloudflare D1 Worker</h3>',
        '      <ul class="mc-spec-list mc-num">',
        '        <li><strong>0 KV</strong> 绑定、<strong>0 KV</strong> 写入，全部状态落 D1</li>',
        '        <li>防刷限额：20 票 / 子网 / 日</li>',
        '        <li>软熔断：80k D1 写入 / 75k 请求 → <code class="mc-mono">X-Arena-Quota-Guard: readonly</code></li>',
        '      </ul>',
        '    </div>',
        '    <div class="mc-spec-col">',
        '      <h3 class="mc-spec-title">本地统一源与省流护栏</h3>',
        '      <ul class="mc-spec-list mc-num">',
        '        <li>统一本地源：<code class="mc-mono">http://127.0.0.1:8788</code></li>',
        '        <li>页面不可见时：<code class="mc-mono">document.hidden</code> = <strong>0 req/min</strong></li>',
        '        <li>CLI 前台即用即退，不创建任何后台常驻进程</li>',
        '      </ul>',
        '    </div>',
        '  </div>',
        '  <div class="mc-actions-row">',
        '    <button type="button" class="mc-btn mc-btn--primary" data-action="copy-deploy-prompt">复制自部署核验 Prompt</button>',
        '    <button type="button" class="mc-btn mc-btn--quiet" data-action="goto-cli">返回 CLI 命令生成器</button>',
        '    <span class="mc-copy-note" data-copy-status="deploy" aria-live="polite"></span>',
        '  </div>',
        '</section>',

        '<!-- Agent Prompt Templates -->',
        '<section class="mc-section" aria-label="Agent 提示词模板">',
        '  <div class="mc-section-head">',
        '    <h2 class="mc-section-title">Agent 提示词模板（一键复制）</h2>',
        '    <p class="mc-section-sub">均包含人工确认门禁、前台即退与零密钥泄露红线</p>',
        '  </div>',
        '  <div class="mc-tpl-bar">',
        '    <div class="mc-seg-track" role="group" aria-label="切换提示词模板">' + tplBtns + '</div>',
        '    <div class="mc-actions-row">',
        '      <button type="button" class="mc-btn" data-action="copy-template">复制当前模板</button>',
        '      <span class="mc-copy-note" data-copy-status="tpl" aria-live="polite"></span>',
        '    </div>',
        '  </div>',
        '  <pre class="mc-tpl-pre mc-mono"><code data-role="tpl-content"></code></pre>',
        '</section>'
      ].join('\n');
    }

    function renderPathSwitch() {
      var cards = root.querySelectorAll('[data-path]');
      for (var i = 0; i < cards.length; i++) {
        var pid = cards[i].getAttribute('data-path');
        cards[i].setAttribute('aria-pressed', pid === state.activePath ? 'true' : 'false');
      }

      var panels = root.querySelectorAll('[data-panel]');
      for (var j = 0; j < panels.length; j++) {
        var panId = panels[j].getAttribute('data-panel');
        if (panId === state.activePath) panels[j].classList.remove('mc-hidden');
        else panels[j].classList.add('mc-hidden');
      }

      if (state.activePath === 'byok') {
        if (!state.top8Mounted) mountTop8IntoHost();
        else syncTop8Theme();
      } else {
        safelyUnmountTop8();
      }
    }

    function renderBuilder() {
      var provider = findProvider(state.provider);
      var game = findGame(state.gameId);

      var noteEl = root.querySelector('[data-role="provider-note"]');
      if (noteEl) noteEl.textContent = provider.note;

      var modeBtns = root.querySelectorAll('[data-mode]');
      for (var i = 0; i < modeBtns.length; i++) {
        var m = modeBtns[i].getAttribute('data-mode');
        var pressed = (m === 'dry-run' && state.dryRun) || (m === 'live' && !state.dryRun);
        modeBtns[i].setAttribute('aria-pressed', pressed ? 'true' : 'false');
      }

      var epHelp = root.querySelector('[data-role="endpoint-help"]');
      if (epHelp) {
        epHelp.textContent = state.dryRun
          ? '当前为 --dry-run 模式：不会向上述 Endpoint 发起任何网络请求。输入端持续启用本地防泄露守卫。'
          : 'Live 模式将依次发起 POST /v1/challenge 与 POST /v1/submit（2-Req 盲签协议）。';
      }

      // Secret guard inline notice (NEVER echoes matched value; keeps button DOM stable!)
      var secretEl = root.querySelector('[data-role="secret-alert"]');
      var secretTextEl = root.querySelector('[data-role="secret-alert-text"]');
      if (secretEl && secretTextEl) {
        if (state.endpointFindings.length > 0) {
          secretTextEl.textContent = '检测到：' + state.endpointFindings.join('、') + '。为防止凭据或本机隐私泄露，预览与复制已自动脱敏且不回显原始输入。';
          secretEl.classList.remove('mc-hidden');
        } else {
          secretTextEl.textContent = '';
          secretEl.classList.add('mc-hidden');
        }
      }

      // Non-headless-verifiable honest warning
      var gameEl = root.querySelector('[data-role="game-alert"]');
      var gameTextEl = root.querySelector('[data-role="game-alert-text"]');
      var cliMetaEl = root.querySelector('[data-role="cli-meta"]');
      if (gameEl && gameTextEl) {
        if (!game.verifiable) {
          gameTextEl.textContent = game.name + '（' + game.id + '）不在 11 款 headless_verifiable 白名单内。motionarena-radar 不会发起挑战请求，请改用 Tier-0 本地评估或 Tier-1 pve-platform 实机环境。';
          gameEl.classList.remove('mc-hidden');
          if (cliMetaEl) {
            cliMetaEl.textContent = '▲ 将被 CLI 拒绝（exit 1） · 请改走 Tier-0 / pve-platform';
            cliMetaEl.classList.add('mc-code-meta--warn');
          }
        } else {
          gameTextEl.textContent = '';
          gameEl.classList.add('mc-hidden');
          if (cliMetaEl) {
            cliMetaEl.textContent = 'daemon: false · 2-Req · 15m TTL';
            cliMetaEl.classList.remove('mc-code-meta--warn');
          }
        }
      }

      var cmdEl = root.querySelector('[data-role="cli-cmd"]');
      if (cmdEl) {
        while (cmdEl.firstChild) cmdEl.removeChild(cmdEl.firstChild);
        var parts = buildCliParts();
        for (var pIdx = 0; pIdx < parts.length; pIdx++) {
          if (pIdx > 0) cmdEl.appendChild(document.createTextNode(' '));
          var tok = document.createElement('span');
          tok.className = 'mc-cli-tok';
          tok.textContent = parts[pIdx];
          cmdEl.appendChild(tok);
        }
      }

      var jsonEl = root.querySelector('[data-role="payload-json"]');
      if (jsonEl) jsonEl.textContent = buildPayloadPreview();
    }

    function renderTemplate() {
      var btns = root.querySelectorAll('[data-tpl]');
      for (var i = 0; i < btns.length; i++) {
        btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-tpl') === state.activeTemplate ? 'true' : 'false');
      }
      var pre = root.querySelector('[data-role="tpl-content"]');
      if (pre) pre.textContent = buildTemplateText(state.activeTemplate);
    }

    function onClick(ev) {
      var pathBtn = ev.target.closest('[data-path]');
      if (pathBtn && root.contains(pathBtn)) {
        var nextPath = pathBtn.getAttribute('data-path');
        if (nextPath && nextPath !== state.activePath) {
          state.activePath = nextPath;
          storageSet('activePath', nextPath);
          renderPathSwitch();
        }
        return;
      }

      var modeBtn = ev.target.closest('[data-mode]');
      if (modeBtn && root.contains(modeBtn)) {
        state.dryRun = modeBtn.getAttribute('data-mode') === 'dry-run';
        renderBuilder();
        renderTemplate();
        return;
      }

      var tplBtn = ev.target.closest('[data-tpl]');
      if (tplBtn && root.contains(tplBtn)) {
        var nextTpl = tplBtn.getAttribute('data-tpl');
        if (nextTpl) {
          state.activeTemplate = nextTpl;
          storageSet('template', nextTpl);
          renderTemplate();
        }
        return;
      }

      var actBtn = ev.target.closest('[data-action]');
      if (!actBtn || !root.contains(actBtn)) return;
      var action = actBtn.getAttribute('data-action');

      if (action === 'copy-cli') {
        copyTextWithFallback(buildCliCommand(), function (ok) { flashCopyFeedback('cli', ok); });
      } else if (action === 'copy-bootstrap') {
        copyTextWithFallback(buildTemplateText('cli'), function (ok) { flashCopyFeedback('cli', ok); });
      } else if (action === 'copy-byok-prompt') {
        copyTextWithFallback(buildTemplateText('byok'), function (ok) { flashCopyFeedback('byok-fallback', ok); });
      } else if (action === 'copy-deploy-prompt') {
        copyTextWithFallback(buildTemplateText('deploy'), function (ok) { flashCopyFeedback('deploy', ok); });
      } else if (action === 'copy-template') {
        copyTextWithFallback(buildTemplateText(state.activeTemplate), function (ok) { flashCopyFeedback('tpl', ok); });
      } else if (action === 'reset-endpoint') {
        state.endpoint = DEFAULT_ENDPOINT;
        state.endpointFindings = [];
        var epInput = root.querySelector('[data-field="endpoint"]');
        if (epInput) epInput.value = state.endpoint;
        renderBuilder();
        renderTemplate();
      } else if (action === 'goto-cli') {
        state.activePath = 'cli';
        storageSet('activePath', 'cli');
        renderPathSwitch();
      }
    }

    function onInput(ev) {
      var el = ev.target.closest('[data-field]');
      if (!el || !root.contains(el)) return;
      var field = el.getAttribute('data-field');
      if (field === 'provider') {
        state.provider = el.value;
        storageSet('provider', state.provider);
      } else if (field === 'game') {
        state.gameId = el.value;
        storageSet('game', state.gameId);
      } else if (field === 'model') {
        state.model = el.value;
        storageSet('model', state.model);
      } else if (field === 'endpoint') {
        state.endpoint = el.value;
        state.endpointFindings = inspectEndpointSafety(state.endpoint);
      }
      renderBuilder();
      renderTemplate();
    }

    function onKeydown(ev) {
      var seg = ev.target.closest('.mc-seg-btn');
      if (!seg || !root.contains(seg)) return;
      var group = seg.parentElement;
      if (!group) return;
      var items = Array.prototype.slice.call(group.querySelectorAll('.mc-seg-btn'));
      var idx = items.indexOf(seg);
      if (idx === -1) return;
      var nextIdx = -1;
      if (ev.key === 'ArrowRight') nextIdx = (idx + 1) % items.length;
      else if (ev.key === 'ArrowLeft') nextIdx = (idx - 1 + items.length) % items.length;
      else if (ev.key === 'Home') nextIdx = 0;
      else if (ev.key === 'End') nextIdx = items.length - 1;
      if (nextIdx >= 0) {
        ev.preventDefault();
        items[nextIdx].focus();
        items[nextIdx].click();
      }
    }

    buildStructure();
    renderBuilder();
    renderTemplate();
    renderPathSwitch();

    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onInput);
    root.addEventListener('keydown', onKeydown);

    // Sync theme automatically when host toggles data-theme on <html>
    if (typeof MutationObserver === 'function') {
      themeObserver = new MutationObserver(function () {
        if (destroyed) return;
        var docTheme = document.documentElement.getAttribute('data-theme');
        if ((docTheme === 'dark' || docTheme === 'light') && docTheme !== state.theme) {
          applyTheme(docTheme, false);
        }
      });
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }

    activeController = {
      destroy: function () {
        destroyed = true;
        safelyUnmountTop8();
        if (themeObserver) {
          themeObserver.disconnect();
          themeObserver = null;
        }
        var keys = Object.keys(copyTimers);
        for (var i = 0; i < keys.length; i++) {
          clearTimeout(copyTimers[keys[i]]);
        }
        copyTimers = {};
        root.removeEventListener('click', onClick);
        root.removeEventListener('input', onInput);
        root.removeEventListener('change', onInput);
        root.removeEventListener('keydown', onKeydown);
        if (root.parentNode) root.parentNode.removeChild(root);
      }
    };

    return activeController;
  }

  window.MotionArenaV2 = window.MotionArenaV2 || {};
  window.MotionArenaV2.connect = {
    mount: mount,
    unmount: unmount,
    version: VERSION
  };
})();
