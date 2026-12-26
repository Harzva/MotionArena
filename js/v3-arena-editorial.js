/* MotionArena #arena Editorial Showcase & On-Demand Stage Controller (Classic IIFE)
 * Registers window.MotionArenaArenaMode
 * Guarantees: single data-arena-mode="editorial"|"stage" state machine, rAF canvas resize
 * (prevents 0x0 collapse), paused loop in editorial mode, deep-link auto-stage entry,
 * and zero broken DOM IDs/callbacks.
 */
(function (root) {
  'use strict';

  if (!root || typeof document === 'undefined') return;

  var HERO_PICKS = {
    magic_tower: {
      key: 'magic_tower',
      mode: 'magic_tower',
      quickBtnId: 'btnQuickMagicTower',
      title: '经典魔塔 · 10 层极限算血实测',
      note: '60Hz 确定性状态直连 · 0% OCR',
      img: 'assets/hero/magic-tower.webp',
      alt: '经典魔塔四模型平行爬塔算血实机画面'
    },
    red_alert_rts: {
      key: 'red_alert_rts',
      mode: 'red_alert_rts',
      quickBtnId: 'btnQuickRa2',
      title: '红色警戒 2 · 温带河谷遭遇战',
      note: 'EVA 等轴 2.5D · 四模型实时宏观微操',
      img: 'assets/hero/red-alert.webp',
      alt: '红色警戒2四模型遭遇战实机画面'
    },
    qipashuo_debate: {
      key: 'qipashuo_debate',
      mode: 'qipashuo_debate',
      quickBtnId: 'btnQuickQipashuo',
      title: 'AI 奇葩说 · 百人跑票辩论剧场',
      note: '公开辩词 vs 脑内真实 OS · 净跑票裁定',
      img: 'assets/hero/qipashuo.webp',
      alt: 'AI奇葩说百人跑票辩论舞台实机画面'
    }
  };

  var activeHeroKey = 'magic_tower';
  var arenaMode = 'editorial';

  function getViewArena() {
    return document.getElementById('viewArena');
  }

  function isArenaHubActive() {
    var va = getViewArena();
    return !!(va && !va.classList.contains('hidden'));
  }

  function syncBodyEditorialFlag() {
    if (arenaMode === 'editorial' && isArenaHubActive()) {
      document.body.setAttribute('data-arena-editorial', 'true');
    } else {
      document.body.removeAttribute('data-arena-editorial');
    }
  }

  function pauseHiddenLoopSafely() {
    var btn = document.getElementById('btnStartPause');
    if (btn && typeof btn.textContent === 'string' && btn.textContent.indexOf('暂停') >= 0) {
      btn.click();
    }
  }

  function ensureStageLoopRunning() {
    var btn = document.getElementById('btnStartPause');
    if (btn && typeof btn.textContent === 'string' && btn.textContent.indexOf('开战') >= 0) {
      btn.click();
    }
  }

  function updateStageTitleFromDom(fallbackTitle) {
    var titleEl = document.getElementById('arenaStageActiveTitle');
    if (!titleEl) return;
    var liveTitle = document.getElementById('arcadeStageTitle');
    var txt = (fallbackTitle && String(fallbackTitle).trim()) ||
      (liveTitle && String(liveTitle.textContent || '').trim()) ||
      '实时评测舞台';
    titleEl.textContent = txt;
  }

  function selectHeroPick(key) {
    var pick = HERO_PICKS[key] || HERO_PICKS.magic_tower;
    activeHeroKey = pick.key;

    var img = document.getElementById('maEdPreviewImg');
    if (img) {
      if (img.getAttribute('src') !== pick.img) img.setAttribute('src', pick.img);
      img.setAttribute('alt', pick.alt);
    }
    var tEl = document.getElementById('maEdPreviewTitle');
    if (tEl) tEl.textContent = pick.title;
    var nEl = document.getElementById('maEdPreviewNote');
    if (nEl) nEl.textContent = pick.note;

    var picks = document.querySelectorAll('#maEditorialHero [data-ed-pick]');
    for (var i = 0; i < picks.length; i++) {
      var isSel = picks[i].getAttribute('data-ed-pick') === pick.key;
      picks[i].setAttribute('aria-pressed', String(isSel));
    }
    return pick;
  }

  function enterStage(opts) {
    opts = opts || {};
    var va = getViewArena();
    if (!va) return false;

    arenaMode = 'stage';
    va.setAttribute('data-arena-mode', 'stage');
    syncBodyEditorialFlag();

    var triggerWork = function () {
      try {
        root.dispatchEvent(new Event('resize'));
      } catch (_) {}

      if (opts.quickBtnId) {
        var qb = document.getElementById(opts.quickBtnId);
        if (qb) qb.click();
      } else if (opts.mode && HERO_PICKS[opts.mode] && HERO_PICKS[opts.mode].quickBtnId) {
        var mb = document.getElementById(HERO_PICKS[opts.mode].quickBtnId);
        if (mb) mb.click();
      } else if (opts.gameId && root.MotionArena && typeof root.MotionArena.configureEval === 'function') {
        try {
          root.MotionArena.configureEval({ gameId: opts.gameId });
        } catch (_) {}
        ensureStageLoopRunning();
      } else if (opts.skipQuickBtn !== true) {
        ensureStageLoopRunning();
      }

      root.requestAnimationFrame(function () {
        try { root.dispatchEvent(new Event('resize')); } catch (_) {}
        updateStageTitleFromDom(opts.title);
      });
    };

    root.requestAnimationFrame(triggerWork);

    try { root.scrollTo({ top: 0, behavior: 'auto' }); } catch (_) { root.scrollTo(0, 0); }
    return true;
  }

  function exitStage(opts) {
    opts = opts || {};
    var va = getViewArena();
    if (!va) return false;

    arenaMode = 'editorial';
    va.setAttribute('data-arena-mode', 'editorial');
    pauseHiddenLoopSafely();
    syncBodyEditorialFlag();

    if (!opts.silentScroll) {
      try { root.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) { root.scrollTo(0, 0); }
    }
    return true;
  }

  function wrapOpenVaultGame() {
    if (!root.MotionArena || typeof root.MotionArena.openVaultGame !== 'function') return;
    if (root.MotionArena.openVaultGame.__maEditorialWrapped) return;
    var orig = root.MotionArena.openVaultGame;
    var wrapped = function (vaultId) {
      var va = getViewArena();
      if (va && va.getAttribute('data-arena-mode') !== 'stage') {
        arenaMode = 'stage';
        va.setAttribute('data-arena-mode', 'stage');
        syncBodyEditorialFlag();
      }
      var res = orig.apply(this, arguments);
      if (res && res.ok) {
        root.requestAnimationFrame(function () {
          try { root.dispatchEvent(new Event('resize')); } catch (_) {}
          updateStageTitleFromDom(res.title);
        });
      }
      return res;
    };
    wrapped.__maEditorialWrapped = true;
    root.MotionArena.openVaultGame = wrapped;
  }

  function hasExplicitStageDeepLink() {
    try {
      var params = new URLSearchParams(root.location.search || '');
      if (params.get('stage') === '1' || params.get('vault') || params.get('variant') || params.get('mode')) {
        return true;
      }
      var qGame = String(params.get('game') || '').trim();
      if (qGame && !/^pve_/.test(qGame) && !/^(caravan|rails|tycoon|lantern-watch|sealed-bid|doudizhu|mahjong|zuma|tank-code-as-policy)$/.test(qGame)) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function bindEditorialControls() {
    var ctaPrimary = document.getElementById('btnEdEnterStage');
    if (ctaPrimary && !ctaPrimary.dataset.bound) {
      ctaPrimary.dataset.bound = '1';
      ctaPrimary.addEventListener('click', function () {
        var pick = HERO_PICKS[activeHeroKey] || HERO_PICKS.magic_tower;
        enterStage({ quickBtnId: pick.quickBtnId, title: pick.title });
      });
    }

    var ctaBoard = document.getElementById('btnEdViewLeaderboard');
    if (ctaBoard && !ctaBoard.dataset.bound) {
      ctaBoard.dataset.bound = '1';
      ctaBoard.addEventListener('click', function () {
        if (root.MotionArena && root.MotionArena.Nav && typeof root.MotionArena.Nav.navigate === 'function') {
          root.MotionArena.Nav.navigate('leaderboard');
        } else {
          root.location.hash = '#leaderboard';
        }
      });
    }

    var previewFrame = document.getElementById('maEdPreviewFrame');
    if (previewFrame && !previewFrame.dataset.bound) {
      previewFrame.dataset.bound = '1';
      previewFrame.addEventListener('click', function () {
        var pick = HERO_PICKS[activeHeroKey] || HERO_PICKS.magic_tower;
        enterStage({ quickBtnId: pick.quickBtnId, title: pick.title });
      });
    }

    var switcher = document.getElementById('maEdHeroSwitcher');
    if (switcher && !switcher.dataset.bound) {
      switcher.dataset.bound = '1';
      switcher.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('[data-ed-pick]') : null;
        if (!btn) return;
        selectHeroPick(btn.getAttribute('data-ed-pick'));
      });
    }

    var backBtn = document.getElementById('btnStageBackToEditorial');
    if (backBtn && !backBtn.dataset.bound) {
      backBtn.dataset.bound = '1';
      backBtn.addEventListener('click', function () {
        exitStage();
      });
    }

    var navArena = document.getElementById('maNavArena');
    if (navArena && !navArena.dataset.edBound) {
      navArena.dataset.edBound = '1';
      navArena.addEventListener('click', function () {
        if (arenaMode === 'stage' && isArenaHubActive()) {
          exitStage();
        }
      });
    }

    root.addEventListener('motionarena:navchange', function (ev) {
      var nextHub = ev && ev.detail && ev.detail.next ? ev.detail.next.hub : '';
      if (nextHub !== 'arena') {
        pauseHiddenLoopSafely();
      }
      syncBodyEditorialFlag();
    });
  }

  function init() {
    bindEditorialControls();
    selectHeroPick(activeHeroKey);
    wrapOpenVaultGame();

    if (hasExplicitStageDeepLink()) {
      enterStage({ skipQuickBtn: true });
    } else {
      var va = getViewArena();
      if (va) va.setAttribute('data-arena-mode', 'editorial');
      arenaMode = 'editorial';
      syncBodyEditorialFlag();
      // Pause the background hidden canvas loop once startup finishes so editorial stays zero-drain
      setTimeout(function () {
        if (arenaMode === 'editorial') pauseHiddenLoopSafely();
        wrapOpenVaultGame();
      }, 280);
    }
  }

  root.MotionArenaArenaMode = {
    enterStage: enterStage,
    exitStage: exitStage,
    getMode: function () { return arenaMode; },
    selectHeroPick: selectHeroPick
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
