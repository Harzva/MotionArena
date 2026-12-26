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
  // 1. Styles (Midnight Slate + Ice Cyan + Amber Accent; ZERO dark/military green)
  // ---------------------------------------------------------------------------
  if (!document.getElementById('nas-vault-addon-style')) {
    const st = document.createElement('style');
    st.id = 'nas-vault-addon-style';
    st.textContent = `
      #h5IframeContainer.hidden {
        display: none !important;
      }
      #h5VaultLockstepBar {
        position: absolute;
        left: 8px;
        bottom: 8px;
        z-index: 25;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        padding: 4px 8px;
        border-radius: 8px;
        background: rgba(15, 23, 42, 0.90);
        backdrop-filter: blur(8px);
        color: #e2e8f0;
        font-size: 11px;
        line-height: 1.2;
      }
      #h5VaultLockstepBar button {
        border: 0;
        box-shadow: none;
        background: rgba(255, 255, 255, 0.08);
        color: #f1f5f9;
        padding: 4px 8px;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        transition: background-color 120ms ease;
      }
      #h5VaultLockstepBar button:hover {
        background: rgba(56, 189, 248, 0.24);
        color: #ffffff;
      }
      #h5VaultLockstepBar button[data-primary="true"] {
        background: #0284c7;
        color: #ffffff;
      }
      #h5VaultLockstepBar button[data-primary="true"]:hover {
        background: #0ea5e9;
      }
      #h5VaultLockstepBar button[data-frozen="true"] {
        background: #d97706;
        color: #ffffff;
      }
      #h5VaultLockstepBar button:focus-visible {
        outline: 2px solid #38bdf8;
        outline-offset: 2px;
      }
      .vault-status-dot {
        display: inline-block;
        width: 7px;
        height: 7px;
        border-radius: 9999px;
        background: #38bdf8;
        margin-right: 4px;
      }
      .vault-status-dot[data-frozen="true"] {
        background: #fbbf24;
      }
      #h5VaultObsToast {
        position: absolute;
        left: 8px;
        bottom: 44px;
        z-index: 26;
        max-width: min(92%, 440px);
        padding: 6px 10px;
        border-radius: 8px;
        background: rgba(15, 23, 42, 0.94);
        color: #e0f2fe;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 10.5px;
        white-space: pre-wrap;
        word-break: break-word;
      }
      @media (max-width: 480px) {
        #h5IframeContainer.hidden {
        display: none !important;
      }
      #h5VaultLockstepBar {
          left: 4px;
          right: 4px;
          bottom: 4px;
          gap: 4px;
          padding: 4px 6px;
        }
        #h5VaultLockstepBar button {
          padding: 3px 6px;
          font-size: 10px;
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
        chronodivide_ra2: ['#0f172a', '#991b1b', '#f59e0b'],
        dom_css: ['#0f172a', '#1d4ed8', '#fbbf24'],
        canvas2d_multi: ['#111827', '#b45309', '#38bdf8'],
        egret: ['#0f172a', '#4f46e5', '#38bdf8'],
        canvas2d: ['#0f172a', '#0369a1', '#f43f5e']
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
  // 4. Compact Lockstep Control Bar Inside `#h5IframeContainer`
  // ---------------------------------------------------------------------------
  function ensureLockstepBar() {
    const wrap = document.getElementById('h5IframeContainer');
    if (!wrap || document.getElementById('h5VaultLockstepBar')) return;

    // Restyle existing bridge HUD pill to clean ice-cyan (no dark/military green)
    const hudPill = document.getElementById('h5BridgeHudPill');
    if (hudPill) {
      hudPill.style.background = 'rgba(15, 23, 42, 0.90)';
      hudPill.style.borderColor = 'rgba(56, 189, 248, 0.35)';
      hudPill.style.color = '#7dd3fc';
    }

    const bar = document.createElement('div');
    bar.id = 'h5VaultLockstepBar';
    bar.innerHTML = `
      <span id="h5VaultClockLabel" class="font-mono-code"><span id="h5VaultDot" class="vault-status-dot"></span>Realtime</span>
      <button type="button" id="btnVaultLockToggle" data-primary="true" title="启用/关闭 Lockstep 帧冻结时钟">⏸ 冻结时钟</button>
      <button type="button" id="btnVaultStep15" title="在冻结状态下推进 15 帧 (0.25s)">⏭ +15帧</button>
      <button type="button" id="btnVaultSnapObs" title="读取当前 universal.v2 结构化观测与画面字节数">📸 观测</button>
      <button type="button" id="btnVaultRestart" title="重载当前 H5 游戏">🔄 重启</button>
    `;
    wrap.appendChild(bar);

    const toast = document.createElement('div');
    toast.id = 'h5VaultObsToast';
    toast.className = 'hidden';
    wrap.appendChild(toast);

    let toastTimer = null;
    function showObsToast(msg) {
      toast.textContent = msg;
      toast.classList.remove('hidden');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.add('hidden'), 5000);
    }

    function refreshLockstepBarUI() {
      const bridge = typeof getActiveH5Bridge === 'function' ? getActiveH5Bridge() : null;
      const dot = document.getElementById('h5VaultDot');
      const label = document.getElementById('h5VaultClockLabel');
      const toggleBtn = document.getElementById('btnVaultLockToggle');
      if (!bridge || typeof bridge.getLockstepState !== 'function') {
        if (label) label.innerHTML = '<span id="h5VaultDot" class="vault-status-dot"></span>C2 v1';
        return;
      }
      const ls = bridge.getLockstepState();
      const frozen = Boolean(ls && ls.enabled && ls.paused);
      if (dot) dot.setAttribute('data-frozen', frozen ? 'true' : 'false');
      if (label) {
        label.innerHTML = `<span id="h5VaultDot" class="vault-status-dot" data-frozen="${frozen ? 'true' : 'false'}"></span>` +
          (ls.enabled ? `Lockstep ${Math.round(ls.virtual_time_ms)}ms (${ls.frame_count}f)` : 'Realtime 60fps');
      }
      if (toggleBtn) {
        toggleBtn.setAttribute('data-frozen', frozen ? 'true' : 'false');
        toggleBtn.textContent = ls.enabled ? '▶ 恢复实时' : '⏸ 冻结时钟';
      }
    }

    bar.querySelector('#btnVaultLockToggle').addEventListener('click', () => {
      const bridge = typeof getActiveH5Bridge === 'function' ? getActiveH5Bridge() : null;
      if (!bridge || typeof bridge.setLockstep !== 'function') {
        showObsToast('当前游戏为旧版 C2 桥接，仅 Vault 游戏支持 Lockstep 时钟冻结。');
        return;
      }
      const cur = bridge.getLockstepState();
      const next = bridge.setLockstep(!cur.enabled, true);
      refreshLockstepBarUI();
      showObsToast(next.enabled
        ? `⏸ Lockstep 已冻结在 ${next.virtual_time_ms} ms（大模型思考期间游戏时钟零漂移）`
        : '▶ 已恢复 60fps 实时运行');
    });

    bar.querySelector('#btnVaultStep15').addEventListener('click', async () => {
      const bridge = typeof getActiveH5Bridge === 'function' ? getActiveH5Bridge() : null;
      if (!bridge || typeof bridge.stepFrames !== 'function') return;
      if (!bridge.getLockstepState().enabled) bridge.setLockstep(true, true);
      const next = await bridge.stepFrames(15);
      refreshLockstepBarUI();
      showObsToast(`⏭ 已步进 +15 帧 -> 虚拟时钟 ${next.virtual_time_ms} ms（累计 ${next.frame_count} 帧）`);
    });

    bar.querySelector('#btnVaultSnapObs').addEventListener('click', () => {
      const bridge = typeof getActiveH5Bridge === 'function' ? getActiveH5Bridge() : null;
      if (!bridge) { showObsToast('Bridge 尚未就绪'); return; }
      const obs = bridge.getObservation({ captureFrame: true, maxWidth: 640 });
      refreshLockstepBarUI();
      showObsToast(
        `bridge=${obs.bridge || 'c2.v1'} | engine=${obs.engine_detected || 'c2'} | score=${obs.detected_score} (${obs.score_source || 'auto'})\n` +
        `canvas_layers=${obs.canvas_layers || 1} | btns=${(obs.clickable_buttons || []).length} | frame=${obs.frame_jpeg_b64 ? Math.round(obs.frame_jpeg_b64.length / 1024) + 'KB' : obs.frame_capture_mode}`
      );
    });

    bar.querySelector('#btnVaultRestart').addEventListener('click', () => {
      const bridge = typeof getActiveH5Bridge === 'function' ? getActiveH5Bridge() : null;
      if (bridge && typeof bridge.executeTool === 'function') {
        bridge.executeTool('restart_game()', 'user clicked restart');
      } else {
        const fr = document.getElementById('h5GameFrame');
        if (fr && fr.contentWindow) fr.contentWindow.location.reload();
      }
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
      strip.className = 'mb-3 p-2.5 rounded-xl bg-slate-900/90 border border-sky-500/25';
      const picks = vaultCatalog.games.slice(0, t.count);
      strip.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span class="text-xs font-bold text-sky-300 tracking-wide">⚡ NAS Top ${vaultCatalog.games.length} 爆款库 · Lockstep V2 已挂载</span>
          <span class="text-[10px] font-mono-code text-slate-400">同源代理 · 零改写注入</span>
        </div>
        <div class="flex flex-wrap gap-1.5" data-vault-btns="1"></div>
      `;
      const btnBox = strip.querySelector('[data-vault-btns="1"]');
      for (const g of picks) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-sky-600/30 text-slate-100 transition-colors cursor-pointer';
        btn.style.border = '0';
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
