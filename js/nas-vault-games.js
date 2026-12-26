/**
 * MotionArena NAS Vault Top-10 & Universal Lockstep Bridge Integration (`js/nas-vault-games.js`)
 * Non-invasive plugin loaded via 1 <script> tag at end of index.html.
 * - Dynamically fetches `/api/h5-vault/catalog.json` when served via `h5_proxy_server.mjs`
 *   (gracefully no-ops on static GitHub Pages without affecting any of the 207+ existing games).
 * - Mounts all Vault games directly into MotionArena `NATIVE_GAMES` & `H5_CATALOG_SUMMARY`
 *   using the `universal.v2` Lockstep H5-to-LLM bridge (`motionarena.obs.v8`).
 * - Extends `GAME_TOOL_MANIFESTS.h5_external` with `hold_keys(keys_csv,frames)` & `run_macro(steps_json)`.
 * - Adds a compact, borderless, high-contrast Lockstep control bar (ZERO dark/military green).
 */
(function () {
  'use strict';

  if (
    typeof window === 'undefined' ||
    typeof NATIVE_GAMES === 'undefined' ||
    typeof state === 'undefined' ||
    window.__NAS_VAULT_GAMES_LOADED__
  ) {
    return;
  }
  window.__NAS_VAULT_GAMES_LOADED__ = true;

  // ---------------------------------------------------------------------------
  // 1. Styles (Codex Gray Light + Carbon Dark Parity; ZERO dark/military green, ZERO AI dark-blue)
  // ---------------------------------------------------------------------------
  if (!document.getElementById('nas-vault-addon-style')) {
    const st = document.createElement('style');
    st.id = 'nas-vault-addon-style';
    st.textContent = `
      #h5IframeContainer.hidden,
      #h5VaultTimelineDrawer.hidden,
      #h5VaultShortcutBar.hidden,
      #h5VaultObsToast.hidden {
        display: none !important;
      }
      #h5VaultHudStack {
        --vh-bg: rgba(255, 255, 255, 0.94);
        --vh-surface: #F3F4F6;
        --vh-hover: #E8EAED;
        --vh-ink: #202123;
        --vh-muted: #646669;
        --vh-cta-bg: #191C1D;
        --vh-cta-ink: #FFFFFF;
        --vh-steel: #2B5B84;
        --vh-steel-soft: #EBF1F6;
        --vh-amber: #9A5B13;
        --vh-amber-soft: #F8F0E5;
        --vh-hairline: #E3E5E8;
        position: absolute;
        left: 8px;
        right: 8px;
        bottom: 8px;
        z-index: 25;
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 5px;
        pointer-events: none;
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif;
      }
      html[data-theme="dark"] #h5VaultHudStack,
      body.top8-dark-canvas #h5VaultHudStack {
        --vh-bg: rgba(24, 27, 31, 0.94);
        --vh-surface: #22262B;
        --vh-hover: #2C3138;
        --vh-ink: #F2F3F5;
        --vh-muted: #9DA3AA;
        --vh-cta-bg: #F2F3F5;
        --vh-cta-ink: #111315;
        --vh-steel: #6CA0CC;
        --vh-steel-soft: #1B2834;
        --vh-amber: #E0A458;
        --vh-amber-soft: #2D2418;
        --vh-hairline: #2C3138;
      }
      #h5VaultLockstepBar {
        pointer-events: auto;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 5px 8px;
        border-radius: 8px;
        background: var(--vh-bg);
        backdrop-filter: blur(8px);
        color: var(--vh-ink);
        font-size: 11px;
        line-height: 1.25;
      }
      .vh-group {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 5px;
      }
      .vh-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 7px;
        border-radius: 5px;
        background: var(--vh-surface);
        color: var(--vh-muted);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .vh-chip strong {
        color: var(--vh-ink);
        font-weight: 650;
      }
      .vh-chip[data-tone="steel"] {
        background: var(--vh-steel-soft);
        color: var(--vh-steel);
      }
      .vh-chip[data-tone="amber"] {
        background: var(--vh-amber-soft);
        color: var(--vh-amber);
      }
      #h5VaultLockstepBar button {
        border: 0;
        box-shadow: none;
        background: var(--vh-surface);
        color: var(--vh-ink);
        padding: 4px 8px;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        transition: background-color 120ms ease, color 120ms ease;
      }
      #h5VaultLockstepBar button:hover {
        background: var(--vh-hover);
      }
      #h5VaultLockstepBar button[data-primary="true"] {
        background: var(--vh-cta-bg);
        color: var(--vh-cta-ink);
      }
      #h5VaultLockstepBar button[data-frozen="true"] {
        background: var(--vh-amber-soft);
        color: var(--vh-amber);
      }
      #h5VaultLockstepBar button[aria-expanded="true"] {
        background: var(--vh-steel-soft);
        color: var(--vh-steel);
      }
      #h5VaultLockstepBar button:focus-visible,
      #h5VaultTimelineDrawer button:focus-visible {
        outline: 2px solid var(--vh-ink);
        outline-offset: 2px;
      }
      .vault-status-dot {
        display: inline-block;
        width: 7px;
        height: 7px;
        border-radius: 9999px;
        background: var(--vh-steel);
        flex-shrink: 0;
      }
      .vault-status-dot[data-frozen="true"] {
        background: var(--vh-amber);
      }
      #h5VaultTimelineDrawer {
        pointer-events: auto;
        padding: 8px 10px;
        border-radius: 8px;
        background: var(--vh-bg);
        backdrop-filter: blur(8px);
        color: var(--vh-ink);
        font-size: 11px;
        line-height: 1.4;
      }
      .vh-tl-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 6px;
        font-weight: 650;
      }
      .vh-tl-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        margin-bottom: 6px;
      }
      .vh-tl-pill {
        border: 0;
        box-shadow: none;
        background: var(--vh-surface);
        color: var(--vh-muted);
        padding: 2px 7px;
        border-radius: 4px;
        font-size: 10.5px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        cursor: pointer;
      }
      .vh-tl-pill[aria-pressed="true"] {
        background: var(--vh-steel-soft);
        color: var(--vh-steel);
        font-weight: 650;
      }
      .vh-tl-detail {
        padding: 5px 8px;
        border-radius: 5px;
        background: var(--vh-surface);
        color: var(--vh-ink);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 10.5px;
        white-space: pre-wrap;
        word-break: break-word;
      }
      #h5VaultShortcutBar {
        pointer-events: auto;
        align-self: flex-start;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        padding: 6px 10px;
        border-radius: 8px;
        background: var(--vh-bg);
        backdrop-filter: blur(8px);
        color: var(--vh-muted);
        font-size: 11px;
      }
      .vh-kbd {
        display: inline-block;
        padding: 1px 5px;
        border-radius: 4px;
        background: var(--vh-surface);
        color: var(--vh-ink);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 10px;
        font-weight: 650;
        margin-right: 3px;
      }
      #h5VaultObsToast {
        pointer-events: auto;
        align-self: flex-start;
        max-width: min(100%, 480px);
        padding: 6px 10px;
        border-radius: 8px;
        background: var(--vh-bg);
        color: var(--vh-ink);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 10.5px;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .vh-quick-strip {
        margin-bottom: 12px;
        padding: 10px 12px;
        border-radius: 8px;
        background: var(--ma-surface, #F9F9F9);
        color: var(--ma-heading, #202123);
      }
      html[data-theme="dark"] .vh-quick-strip,
      body.top8-dark-canvas .vh-quick-strip {
        background: #181B1F;
        color: #F2F3F5;
      }
      .vh-quick-btn {
        border: 0;
        box-shadow: none;
        padding: 5px 10px;
        border-radius: 6px;
        font-size: 11.5px;
        font-weight: 600;
        background: #FFFFFF;
        color: #202123;
        cursor: pointer;
        transition: background-color 120ms ease;
      }
      .vh-quick-btn:hover { background: #EEEFEF; }
      html[data-theme="dark"] .vh-quick-btn,
      body.top8-dark-canvas .vh-quick-btn {
        background: #242930;
        color: #F2F3F5;
      }
      html[data-theme="dark"] .vh-quick-btn:hover,
      body.top8-dark-canvas .vh-quick-btn:hover { background: #2F353E; }
      @media (prefers-reduced-motion: reduce) {
        #h5VaultLockstepBar *, .vh-quick-btn { transition: none !important; }
      }
      @media (max-width: 480px) {
        #h5VaultHudStack {
          left: 4px;
          right: 4px;
          bottom: 4px;
          gap: 4px;
        }
        #h5VaultLockstepBar {
          gap: 4px;
          padding: 4px 6px;
        }
        #h5VaultLockstepBar button {
          padding: 4px 6px;
          font-size: 10px;
          min-height: 32px;
        }
      }
    `;
    document.head.appendChild(st);
  }

  // ---------------------------------------------------------------------------
  // 2. Extend H5 Tool Whitelist for Universal v2 Bridge (`hold_keys` & `run_macro`)
  // ---------------------------------------------------------------------------
  if (typeof GAME_TOOL_MANIFESTS !== 'undefined') {
    const v2Tools = [
      'click_norm(nx,ny)',
      'click_object(name)',
      'drag_norm(x1,y1,x2,y2)',
      'press_key(key,hold_ms)',
      'hold_keys(keys_csv,frames)',
      'run_macro(steps_json)',
      'restart_game()',
      'wait_ticks(n)'
    ];
    GAME_TOOL_MANIFESTS.h5_external = v2Tools;
    GAME_TOOL_MANIFESTS.h5 = v2Tools;
  }

  let vaultCatalog = { schema: 'motionarena.h5_vault_catalog.v2', count: 0, games: [] };
  const vaultGameIdxById = new Map();

  // ---------------------------------------------------------------------------
  // 3. Draw Crisp Custom Preview Thumbnails for Vault Top-10 Cards (Canvas2D)
  // ---------------------------------------------------------------------------
  function drawVaultThumbDataUrl(g) {
    try {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 180;
      const ctx = c.getContext('2d');
      const palettes = {
        chronodivide_ra2: ['#181B1F', '#A33131', '#E0A458'],
        dom_css: ['#181B1F', '#2B5B84', '#E0A458'],
        canvas2d_multi: ['#181B1F', '#9A5B13', '#6CA0CC'],
        egret: ['#181B1F', '#6E4B78', '#6CA0CC'],
        canvas2d: ['#181B1F', '#2B5B84', '#E07070']
      };
      const pal = palettes[g.engine] || palettes.canvas2d;
      ctx.fillStyle = pal[0];
      ctx.fillRect(0, 0, 320, 180);

      // Subtle architectural grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= 320; x += 32) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 180); ctx.stroke();
      }
      for (let y = 0; y <= 180; y += 30) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(320, y); ctx.stroke();
      }

      // Top accent bar
      ctx.fillStyle = pal[1];
      ctx.fillRect(0, 0, 320, 6);

      // Rank + Lockstep pill
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(14, 16, 128, 22);
      ctx.fillStyle = pal[2];
      ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`NAS TOP #${g.rank} · V2`, 22, 31);

      // Center icon & title
      ctx.font = '40px sans-serif';
      ctx.fillText(g.icon || '🎮', 18, 96);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
      const t = String(g.title || g.id);
      ctx.fillText(t.length > 13 ? t.slice(0, 13) + '…' : t, 74, 82);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`${g.engine} · ${g.controls}`, 74, 104);

      // Footer bar
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(0, 146, 320, 34);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText(`⚡ Lockstep 帧冻结就绪 · ${g.size_mb} MiB`, 14, 167);
      return c.toDataURL('image/png');
    } catch (_) {
      return '';
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Codex Gray Spectator HUD, Lockstep Controls & AI Timeline Inside `#h5IframeContainer`
  // ---------------------------------------------------------------------------
  function activeModelLabel() {
    try {
      if (state && state.activeModel) return String(state.activeModel);
      const sel = document.getElementById('modelSelect') || document.getElementById('p1ModelSelect');
      if (sel && sel.value) return String(sel.value).slice(0, 20);
    } catch (_) {}
    return 'Human / AI';
  }

  function activeSeedLabel() {
    try {
      if (state && state.seed) return String(state.seed);
      const m = (window.location && window.location.search || '').match(/[?&]seed=(\d+)/);
      if (m && m[1]) return m[1];
    } catch (_) {}
    return '20261227';
  }

  function styleHudPill(pill) {
    if (!pill) return;
    const dark = document.documentElement.getAttribute('data-theme') === 'dark' || document.body.classList.contains('top8-dark-canvas');
    pill.style.background = dark ? 'rgba(24, 27, 31, 0.92)' : 'rgba(255, 255, 255, 0.94)';
    pill.style.borderColor = 'transparent';
    pill.style.border = '0';
    pill.style.boxShadow = 'none';
    pill.style.color = dark ? '#F2F3F5' : '#202123';
    pill.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  }

  function ensureLockstepBar() {
    const wrap = document.getElementById('h5IframeContainer');
    if (!wrap || document.getElementById('h5VaultLockstepBar')) return;

    styleHudPill(document.getElementById('h5BridgeHudPill'));

    const stack = document.createElement('div');
    stack.id = 'h5VaultHudStack';

    const toast = document.createElement('div');
    toast.id = 'h5VaultObsToast';
    toast.className = 'hidden';

    const timelineDrawer = document.createElement('div');
    timelineDrawer.id = 'h5VaultTimelineDrawer';
    timelineDrawer.className = 'hidden';
    timelineDrawer.setAttribute('role', 'region');
    timelineDrawer.setAttribute('aria-label', 'AI 观测轨迹回放');

    const shortcutBar = document.createElement('div');
    shortcutBar.id = 'h5VaultShortcutBar';
    shortcutBar.className = 'hidden';
    shortcutBar.setAttribute('role', 'region');
    shortcutBar.setAttribute('aria-label', 'H5 观战快捷键速查');
    shortcutBar.innerHTML = `
      <span><kbd class="vh-kbd">Alt+P</kbd>冻结/恢复</span>
      <span><kbd class="vh-kbd">Alt+.</kbd>+15帧</span>
      <span><kbd class="vh-kbd">Alt+O</kbd>观测快照</span>
      <span><kbd class="vh-kbd">Alt+T</kbd>AI 轨迹</span>
      <span><kbd class="vh-kbd">Alt+R</kbd>重启</span>
      <span><kbd class="vh-kbd">Alt+/</kbd>收起</span>
    `;

    const bar = document.createElement('div');
    bar.id = 'h5VaultLockstepBar';
    bar.setAttribute('aria-label', 'Universal H5 观战遥测与锁步控制条');
    bar.innerHTML = `
      <div class="vh-group">
        <span id="h5VaultClockLabel" class="vh-chip" data-tone="steel"><span id="h5VaultDot" class="vault-status-dot"></span><strong>60 fps</strong> · Live</span>
        <span id="h5VaultScoreChip" class="vh-chip">得分 <strong>0</strong></span>
        <span id="h5VaultSeedChip" class="vh-chip font-mono-code">Seed <strong>#${activeSeedLabel()}</strong></span>
        <span id="h5VaultModelChip" class="vh-chip">模型 <strong>${activeModelLabel()}</strong></span>
      </div>
      <div class="vh-group">
        <button type="button" id="btnVaultLockToggle" data-primary="true" title="启用/关闭 Lockstep 帧冻结时钟 (Alt+P)">⏸ 冻结</button>
        <button type="button" id="btnVaultStep15" title="在冻结状态下推进 15 帧 (Alt+.)">⏭ +15f</button>
        <button type="button" id="btnVaultSnapObs" title="抓取并记录一次结构化观测快照 (Alt+O)">📸 观测</button>
        <button type="button" id="btnVaultTimeline" aria-expanded="false" title="展开 AI 观测与动作轨迹定位器 (Alt+T)">📜 轨迹</button>
        <button type="button" id="btnVaultShortcuts" aria-expanded="false" title="显示快捷键速查 (Alt+/)">⌨</button>
        <button type="button" id="btnVaultRestart" title="重载当前 H5 游戏 (Alt+R)">🔄</button>
      </div>
    `;
    stack.appendChild(toast);
    stack.appendChild(timelineDrawer);
    stack.appendChild(shortcutBar);
    stack.appendChild(bar);
    wrap.appendChild(stack);

    const obsHistory = [];
    let selectedObsIdx = -1;
    let rollingFps = 60;
    let rafFrames = 0;
    let rafLast = performance.now();

    function tickFps(now) {
      rafFrames++;
      if (now - rafLast >= 800) {
        rollingFps = Math.max(1, Math.min(120, Math.round((rafFrames * 1000) / (now - rafLast))));
        rafFrames = 0;
        rafLast = now;
      }
      if (!document.hidden && document.getElementById('h5VaultLockstepBar')) {
        requestAnimationFrame(tickFps);
      }
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tickFps);

    let toastTimer = null;
    function showObsToast(msg) {
      toast.textContent = msg;
      toast.classList.remove('hidden');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.add('hidden'), 4200);
    }

    function renderTimelineDrawer() {
      if (timelineDrawer.classList.contains('hidden')) return;
      if (!obsHistory.length) {
        timelineDrawer.innerHTML =
          '<div class="vh-tl-head"><span>AI 观测轨迹定位器（0 条快照）</span><span style="color:var(--vh-muted);font-weight:400;">点击「📸 观测」或推进步进自动记录</span></div>';
        return;
      }
      const idx = (selectedObsIdx >= 0 && selectedObsIdx < obsHistory.length) ? selectedObsIdx : (obsHistory.length - 1);
      const cur = obsHistory[idx];
      const pills = obsHistory.map((item, i) =>
        `<button type="button" class="vh-tl-pill" data-obs-idx="${i}" aria-pressed="${i === idx ? 'true' : 'false'}">#${i + 1} · ${item.score}分</button>`
      ).join('');
      timelineDrawer.innerHTML = `
        <div class="vh-tl-head">
          <span>AI 观测与动作轨迹（#${idx + 1} / ${obsHistory.length}）</span>
          <span style="color:var(--vh-muted);font-weight:400;">${cur.time} · ${cur.mode}</span>
        </div>
        <div class="vh-tl-pills">${pills}</div>
        <div class="vh-tl-detail">${cur.detail}</div>
      `;
      timelineDrawer.querySelectorAll('[data-obs-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedObsIdx = Number(btn.getAttribute('data-obs-idx'));
          renderTimelineDrawer();
        });
      });
    }

    function pushObsSnapshot(obs, note) {
      const ls = (obs && obs.lockstep) || {};
      const entry = {
        time: ls.enabled ? `${Math.round(ls.virtual_time_ms || 0)}ms (${ls.frame_count || 0}f)` : `${rollingFps}fps`,
        score: obs ? (obs.detected_score || 0) : 0,
        mode: ls.enabled ? (ls.paused ? 'FROZEN' : 'STEP') : 'LIVE',
        detail:
          `bridge=${(obs && obs.bridge) || 'c2.v1'} | engine=${(obs && obs.engine_detected) || 'c2'} | score=${(obs && obs.detected_score) || 0} (${(obs && obs.score_source) || 'auto'})` +
          ` | layers=${(obs && obs.canvas_layers) || 1} | btns=${((obs && obs.clickable_buttons) || []).length}` +
          (note ? `\nnote: ${note}` : '')
      };
      obsHistory.push(entry);
      if (obsHistory.length > 14) obsHistory.shift();
      selectedObsIdx = obsHistory.length - 1;
      renderTimelineDrawer();
    }

    function refreshLockstepBarUI() {
      styleHudPill(document.getElementById('h5BridgeHudPill'));
      const bridge = typeof getActiveH5Bridge === 'function' ? getActiveH5Bridge() : null;
      const label = document.getElementById('h5VaultClockLabel');
      const scoreChip = document.getElementById('h5VaultScoreChip');
      const seedChip = document.getElementById('h5VaultSeedChip');
      const modelChip = document.getElementById('h5VaultModelChip');
      const toggleBtn = document.getElementById('btnVaultLockToggle');

      if (seedChip) seedChip.innerHTML = `Seed <strong>#${activeSeedLabel()}</strong>`;
      if (modelChip) modelChip.innerHTML = `模型 <strong>${activeModelLabel()}</strong>`;

      if (!bridge || typeof bridge.getLockstepState !== 'function') {
        if (label) {
          label.setAttribute('data-tone', 'steel');
          label.innerHTML = `<span id="h5VaultDot" class="vault-status-dot"></span><strong>${rollingFps} fps</strong> · C2`;
        }
        return;
      }
      const ls = bridge.getLockstepState();
      const frozen = Boolean(ls && ls.enabled && ls.paused);
      if (label) {
        label.setAttribute('data-tone', frozen ? 'amber' : 'steel');
        label.innerHTML = `<span id="h5VaultDot" class="vault-status-dot" data-frozen="${frozen ? 'true' : 'false'}"></span>` +
          (ls.enabled
            ? `<strong>Lockstep</strong> ${Math.round(ls.virtual_time_ms)}ms (${ls.frame_count}f)`
            : `<strong>${rollingFps} fps</strong> · Live`);
      }
      if (scoreChip && typeof bridge.getObservation === 'function') {
        try {
          const lightObs = bridge.getObservation({ captureFrame: false });
          if (lightObs && lightObs.detected_score !== undefined) {
            scoreChip.innerHTML = `得分 <strong>${lightObs.detected_score}</strong>`;
          }
        } catch (_) {}
      }
      if (toggleBtn) {
        toggleBtn.setAttribute('data-frozen', frozen ? 'true' : 'false');
        toggleBtn.textContent = ls.enabled ? '▶ 恢复' : '⏸ 冻结';
      }
    }

    function doToggleLockstep() {
      const bridge = typeof getActiveH5Bridge === 'function' ? getActiveH5Bridge() : null;
      if (!bridge || typeof bridge.setLockstep !== 'function') {
        showObsToast('当前游戏为旧版 C2 桥接，仅 Vault 游戏支持 Lockstep 时钟冻结。');
        return;
      }
      const cur = bridge.getLockstepState();
      const next = bridge.setLockstep(!cur.enabled, true);
      refreshLockstepBarUI();
      const obs = typeof bridge.getObservation === 'function' ? bridge.getObservation({ captureFrame: false }) : null;
      pushObsSnapshot(obs, next.enabled ? 'Lockstep 冻结时钟' : '恢复 60fps 实时');
      showObsToast(next.enabled
        ? `⏸ Lockstep 已冻结在 ${next.virtual_time_ms} ms（大模型思考期间游戏时钟零漂移）`
        : '▶ 已恢复 60fps 实时运行');
    }

    async function doStep15() {
      const bridge = typeof getActiveH5Bridge === 'function' ? getActiveH5Bridge() : null;
      if (!bridge || typeof bridge.stepFrames !== 'function') return;
      if (!bridge.getLockstepState().enabled) bridge.setLockstep(true, true);
      const next = await bridge.stepFrames(15);
      refreshLockstepBarUI();
      const obs = typeof bridge.getObservation === 'function' ? bridge.getObservation({ captureFrame: false }) : null;
      pushObsSnapshot(obs, '单步推进 +15f');
      showObsToast(`⏭ 已步进 +15 帧 -> 虚拟时钟 ${next.virtual_time_ms} ms（累计 ${next.frame_count} 帧）`);
    }

    function doSnapObs() {
      const bridge = typeof getActiveH5Bridge === 'function' ? getActiveH5Bridge() : null;
      if (!bridge) { showObsToast('Bridge 尚未就绪'); return; }
      const obs = bridge.getObservation({ captureFrame: true, maxWidth: 640 });
      refreshLockstepBarUI();
      pushObsSnapshot(obs, `手动抓取快照 (${obs.frame_jpeg_b64 ? Math.round(obs.frame_jpeg_b64.length / 1024) + 'KB' : obs.frame_capture_mode})`);
      toast.classList.add('hidden');
      const tlBtn = bar.querySelector('#btnVaultTimeline');
      timelineDrawer.classList.remove('hidden');
      shortcutBar.classList.add('hidden');
      if (tlBtn) tlBtn.setAttribute('aria-expanded', 'true');
      const scBtn = bar.querySelector('#btnVaultShortcuts');
      if (scBtn) scBtn.setAttribute('aria-expanded', 'false');
      renderTimelineDrawer();
    }

    function doToggleTimeline() {
      const open = timelineDrawer.classList.contains('hidden');
      timelineDrawer.classList.toggle('hidden', !open);
      if (open) {
        toast.classList.add('hidden');
        shortcutBar.classList.add('hidden');
        const scBtn = bar.querySelector('#btnVaultShortcuts');
        if (scBtn) scBtn.setAttribute('aria-expanded', 'false');
      }
      const tlBtn = bar.querySelector('#btnVaultTimeline');
      if (tlBtn) tlBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      renderTimelineDrawer();
    }

    function doToggleShortcuts() {
      const open = shortcutBar.classList.contains('hidden');
      shortcutBar.classList.toggle('hidden', !open);
      if (open) {
        toast.classList.add('hidden');
        timelineDrawer.classList.add('hidden');
        const tlBtn = bar.querySelector('#btnVaultTimeline');
        if (tlBtn) tlBtn.setAttribute('aria-expanded', 'false');
      }
      const scBtn = bar.querySelector('#btnVaultShortcuts');
      if (scBtn) scBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    function doRestart() {
      const bridge = typeof getActiveH5Bridge === 'function' ? getActiveH5Bridge() : null;
      if (bridge && typeof bridge.executeTool === 'function') {
        bridge.executeTool('restart_game()', 'user clicked restart');
      } else {
        const fr = document.getElementById('h5GameFrame');
        if (fr && fr.contentWindow) fr.contentWindow.location.reload();
      }
    }

    bar.querySelector('#btnVaultLockToggle').addEventListener('click', doToggleLockstep);
    bar.querySelector('#btnVaultStep15').addEventListener('click', doStep15);
    bar.querySelector('#btnVaultSnapObs').addEventListener('click', doSnapObs);
    bar.querySelector('#btnVaultTimeline').addEventListener('click', doToggleTimeline);
    bar.querySelector('#btnVaultShortcuts').addEventListener('click', doToggleShortcuts);
    bar.querySelector('#btnVaultRestart').addEventListener('click', doRestart);

    // Alt-modified shortcuts never conflict with H5 game keys (WASD / Space / Arrows / Enter)
    window.addEventListener('keydown', (ev) => {
      if (!ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (wrap.classList.contains('hidden')) return;
      const k = String(ev.key || '').toLowerCase();
      if (k === 'p') { ev.preventDefault(); doToggleLockstep(); }
      else if (ev.key === '.') { ev.preventDefault(); doStep15(); }
      else if (k === 'o') { ev.preventDefault(); doSnapObs(); }
      else if (k === 't') { ev.preventDefault(); doToggleTimeline(); }
      else if (ev.key === '/' || ev.key === '?') { ev.preventDefault(); doToggleShortcuts(); }
      else if (k === 'r') { ev.preventDefault(); doRestart(); }
    });

    // Lightweight HUD sync when H5 viewport is visible
    setInterval(() => {
      if (!wrap.classList.contains('hidden')) refreshLockstepBarUI();
    }, 800);
  }

  // Upgrade HUD pill label for universal.v2 bridges without breaking C2 v1
  if (typeof readLiveH5BridgeObs === 'function') {
    const _origReadObs = readLiveH5BridgeObs;
    window.readLiveH5BridgeObs = readLiveH5BridgeObs = function (opts = {}) {
      const obs = _origReadObs(opts);
      const pill = document.getElementById('h5BridgeHudPill');
      if (pill && obs && obs.bridge === 'universal.v2') {
        const ls = obs.lockstep || {};
        pill.textContent = obs.ready
          ? `⚡ V2 · ${obs.engine_detected} · 分:${obs.detected_score} · ${ls.enabled ? (ls.paused ? 'FROZEN' : 'STEP') : 'LIVE'}`
          : '⚡ V2 Bridge · 正在加载...';
      }
      return obs;
    };
  }

  // Upgrade iframe aspect ratio cleanly when switching to a Vault game
  if (typeof syncH5IframeMount === 'function') {
    const _origSyncMount = syncH5IframeMount;
    window.syncH5IframeMount = syncH5IframeMount = function (g, headless = false) {
      ensureLockstepBar();
      const wrap = document.getElementById('canvasWrapper');
      if (wrap && g && g.cfg && g.cfg.vaultGame) {
        wrap.classList.remove('aspect-square');
        wrap.style.aspectRatio = g.cfg.h5Orientation === 'portrait' ? '3 / 4' : '16 / 10';
      } else if (wrap && g && (!g.cfg || g.cfg.mode !== 'xmas_white_elephant')) {
        wrap.style.aspectRatio = '';
      }
      return _origSyncMount(g, headless);
    };
  }

  // Hook preview thumbnail cache for Vault games
  if (typeof getGamePreviewThumbURL === 'function' && typeof GAME_THUMB_CACHE !== 'undefined') {
    const _origThumb = getGamePreviewThumbURL;
    window.getGamePreviewThumbURL = getGamePreviewThumbURL = function (game) {
      if (game && game.cfg && game.cfg.vaultGame && game.cfg.vaultMeta) {
        if (GAME_THUMB_CACHE.has(game.id)) return GAME_THUMB_CACHE.get(game.id);
        const url = drawVaultThumbDataUrl(game.cfg.vaultMeta);
        if (url) GAME_THUMB_CACHE.set(game.id, url);
        return url;
      }
      return _origThumb(game);
    };
  }

  // ---------------------------------------------------------------------------
  // 5. Open Vault Game Helper & Quick Launch Pills in Portal Hot Sidebar
  // ---------------------------------------------------------------------------
  function openVaultGameById(vaultId) {
    const idx = vaultGameIdxById.get(vaultId);
    if (typeof idx !== 'number' || !NATIVE_GAMES[idx]) {
      return { ok: false, error: `Vault game not loaded: ${vaultId}` };
    }
    state.gameIdx = idx;
    if (typeof switchView === 'function') switchView('arena');
    if (typeof resetMatch === 'function') resetMatch(false, null);
    else if (typeof syncH5IframeMount === 'function') syncH5IframeMount(NATIVE_GAMES[idx], false);
    return { ok: true, game_id: NATIVE_GAMES[idx].id, vault_id: vaultId, title: NATIVE_GAMES[idx].title };
  }

  function injectVaultQuickBar() {
    if (!vaultCatalog.games.length) return;
    const targets = [
      { hostId: 'homeGameMatrixGrid', stripId: 'nasVaultQuickStripHome', count: 10 },
      { hostId: 'portalHotSidebarList', stripId: 'nasVaultQuickStripSidebar', count: 6 }
    ];
    for (const t of targets) {
      if (document.getElementById(t.stripId)) continue;
      const host = document.getElementById(t.hostId);
      if (!host || !host.parentElement) continue;
      const strip = document.createElement('div');
      strip.id = t.stripId;
      strip.className = 'vh-quick-strip';
      const picks = vaultCatalog.games.slice(0, t.count);
      strip.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span class="text-xs font-bold tracking-wide">⚡ NAS Top ${vaultCatalog.games.length} 爆款库 · Lockstep V2 已挂载</span>
          <span class="text-[10px] font-mono-code opacity-75">同源代理 · 零改写注入</span>
        </div>
        <div class="flex flex-wrap gap-1.5" data-vault-btns="1"></div>
      `;
      const btnBox = strip.querySelector('[data-vault-btns="1"]');
      for (const g of picks) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vh-quick-btn';
        btn.textContent = `${g.icon || '🎮'} ${g.title}`;
        btn.addEventListener('click', () => openVaultGameById(g.id));
        btnBox.appendChild(btn);
      }
      host.parentElement.insertBefore(strip, host);
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Dynamic Fetch of `/api/h5-vault/catalog.json` & MotionArena Registration
  // ---------------------------------------------------------------------------
  async function loadAndMountVaultCatalog() {
    if (window.location.protocol === 'file:' || !/^(127\.0\.0\.1|localhost)$/.test(window.location.hostname || '')) return;
    let data = null;
    try {
      const res = await fetch('/api/h5-vault/catalog.json', { cache: 'no-store' });
      if (!res.ok) return;
      data = await res.json();
    } catch (_) {
      return;
    }
    if (!data || !Array.isArray(data.games) || data.games.length === 0) return;
    vaultCatalog = data;

    let added = 0;
    for (const vg of data.games) {
      if (vaultGameIdxById.has(vg.id)) continue;
      const idx = NATIVE_GAMES.length;
      const num = String(idx + 1).padStart(3, '0');
      const entryUrl = vg.vault_url || `/vault/${vg.id}/${vg.entry_rel || 'index.html'}`;
      const gameObj = {
        id: `g${num}`,
        index: idx,
        num,
        engine: 'h5',
        icon: vg.icon || '🎮',
        title: `NAS爆款 · ${vg.title}`,
        subtitle: vg.subtitle || `${vg.genre} · ${vg.engine} · Universal Lockstep V2`,
        maxTicks: 240,
        scoreLabel: vg.score_label || '得分',
        cfg: {
          mode: 'h5_external',
          vaultGame: true,
          vaultMeta: vg,
          h5Id: vg.id,
          h5Num: 100 + (vg.rank || added + 1),
          h5Entry: entryUrl,
          h5Icon: vg.icon || '🎮',
          h5Genre: vg.genre || '经典街机',
          h5Engine: vg.engine || 'canvas2d',
          h5Controls: vg.controls || 'pointer+keyboard',
          h5Orientation: vg.orientation || 'landscape',
          h5CanvasW: (vg.canvas && vg.canvas.width) || 800,
          h5CanvasH: (vg.canvas && vg.canvas.height) || 600,
          scoreLabel: vg.score_label || '得分',
          maxTicks: 240
        }
      };
      NATIVE_GAMES.push(gameObj);
      vaultGameIdxById.set(vg.id, idx);

      if (typeof H5_CATALOG_SUMMARY !== 'undefined' && Array.isArray(H5_CATALOG_SUMMARY)) {
        H5_CATALOG_SUMMARY.push({
          id: vg.id,
          num: 100 + (vg.rank || added + 1),
          zh_title: vg.title,
          en_title: vg.en_title || vg.id,
          genre: vg.genre || '经典街机',
          entry: entryUrl,
          engine: vg.engine || 'canvas2d',
          bridge: 'universal.v2',
          canvas: vg.canvas || { width: 800, height: 600, orientation: vg.orientation || 'landscape' }
        });
      }
      added++;
    }

    if (added > 0) {
      ensureLockstepBar();
      injectVaultQuickBar();
      if (typeof renderHomeGameMatrix === 'function') renderHomeGameMatrix();
      if (typeof renderPortalHotSidebar === 'function') renderPortalHotSidebar();
      if (typeof renderAllowedToolsStrip === 'function') renderAllowedToolsStrip();
    }
  }

  // Expose first-class SDK helpers on `window.MotionArena`
  if (window.MotionArena) {
    window.MotionArena.getVaultCatalog = () => vaultCatalog;
    window.MotionArena.openVaultGame = openVaultGameById;
    window.MotionArena.setH5Lockstep = (enable = true, pauseNow = true) => {
      const b = typeof getActiveH5Bridge === 'function' ? getActiveH5Bridge() : null;
      return b && typeof b.setLockstep === 'function' ? b.setLockstep(enable, pauseNow) : { ok: false, error: 'Bridge not ready' };
    };
    window.MotionArena.stepH5Frames = async (frames = 15) => {
      const b = typeof getActiveH5Bridge === 'function' ? getActiveH5Bridge() : null;
      return b && typeof b.stepFrames === 'function' ? await b.stepFrames(frames) : { ok: false, error: 'Bridge not ready' };
    };
  }

  if (document.readyState === 'complete') {
    setTimeout(loadAndMountVaultCatalog, 50);
  } else {
    window.addEventListener('load', () => setTimeout(loadAndMountVaultCatalog, 80));
  }
})();
