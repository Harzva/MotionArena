/**
 * MotionArena《🎄 圣诞偷礼盲盒大战》Playable Christmas White Elephant Arena Addon
 * Scope: Non-invasive addon registering `xmas_white_elephant` mode without breaking any existing game.
 * Official Full Model Names ONLY: Qwen4-Max, DeepSeek-V4.1-Flash, Qwen4-35B, GLM-5.4, DeepSeek-V4-Pro, Qwen3.8-Max.
 * Color Discipline: Midnight sapphire + frosted ice-cyan + crimson-gold + comic purple (ZERO dark/military green).
 */
(function () {
  'use strict';

  if (
    typeof window === 'undefined' ||
    typeof NATIVE_GAMES === 'undefined' ||
    typeof state === 'undefined' ||
    window.__XMAS_WHITE_ELEPHANT_LOADED__
  ) {
    return;
  }
  window.__XMAS_WHITE_ELEPHANT_LOADED__ = true;

  // ---------------------------------------------------------------------------
  // 1. Register Official Models & Accessibility / Focus-Visible Styles
  // ---------------------------------------------------------------------------
  if (Array.isArray(MODELS)) {
    if (!MODELS.some((m) => m.id === 'deepseek-v4-pro')) {
      MODELS.splice(5, 0, {
        id: 'deepseek-v4-pro',
        name: 'DeepSeek-V4-Pro',
        short: 'DeepSeek-V4-Pro',
        officialZh: 'DeepSeek-V4-Pro',
        arch: 'whale',
        title: '深海博弈策士',
        ultName: '因果律截胡绝杀',
        color: '#fb923c',
        subColor: '#fed7aa',
        cardBg: 'linear-gradient(155deg,rgba(251,146,60,0.28),rgba(12,16,26,0.96))',
        baseSkill: 0.94,
        baseLatency: 290,
        baseTokenMul: 0.94
      });
    }
    if (!MODELS.some((m) => m.id === 'qwen3-8-max')) {
      MODELS.splice(6, 0, {
        id: 'qwen3-8-max',
        name: 'Qwen3.8-Max',
        short: 'Qwen3.8-Max',
        officialZh: 'Qwen3.8-Max',
        arch: 'astral',
        title: '星环稳健收官王',
        ultName: '压轴反杀锁礼',
        color: '#2dd4bf',
        subColor: '#ccfbf1',
        cardBg: 'linear-gradient(155deg,rgba(45,212,191,0.26),rgba(12,16,26,0.96))',
        baseSkill: 0.91,
        baseLatency: 260,
        baseTokenMul: 0.90
      });
    }
  }

  // Ensure crisp visible keyboard focus rings across MotionArena interactive elements
  if (!document.getElementById('xmas-addon-a11y-style')) {
    const st = document.createElement('style');
    st.id = 'xmas-addon-a11y-style';
    st.textContent = `
      button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, [tabindex]:focus-visible {
        outline: 2px solid #fbbf24 !important;
        outline-offset: 2px !important;
      }
      .xmas-hud-btn {
        transition: transform 110ms cubic-bezier(0.22, 1, 0.36, 1), background-color 140ms ease, border-color 140ms ease;
      }
      .xmas-hud-btn:active {
        transform: scale(0.96);
      }
      @media (prefers-reduced-motion: reduce) {
        .xmas-hud-btn { transition: none !important; }
      }
    `;
    document.head.appendChild(st);
  }

  // ---------------------------------------------------------------------------
  // 2. Constants: 6 Official AI Contestants + 6 Hilarious Christmas Mystery Boxes
  // ---------------------------------------------------------------------------
  const XMAS_MODE = 'xmas_white_elephant';
  const TRACE_DEFAULT_URL = 'traces/xmas-gift-steal-20261225.jsonl';

  const XMAS_CONTESTANTS = [
    {
      seat: 0,
      modelId: 'qwen4-max',
      officialName: 'Qwen4-Max',
      displayLabel: 'Qwen4-Max',
      color: '#f43f5e',
      scarfColor: '#fb7185',
      greed: 0.86,
      style: 'polite_shark'
    },
    {
      seat: 1,
      modelId: 'deepseek-v4-1-flash',
      officialName: 'DeepSeek-V4.1-Flash',
      displayLabel: 'DeepSeek-V4.1-Flash',
      color: '#38bdf8',
      scarfColor: '#7dd3fc',
      greed: 0.92,
      style: 'fast_opportunist'
    },
    {
      seat: 2,
      modelId: 'qwen4-35b',
      officialName: 'Qwen4-35B',
      displayLabel: 'Qwen4-35B',
      color: '#fbbf24',
      scarfColor: '#fde047',
      greed: 0.78,
      style: 'chaotic_joker'
    },
    {
      seat: 3,
      modelId: 'glm-5-4',
      officialName: 'GLM-5.4',
      displayLabel: 'GLM-5.4',
      color: '#a78bfa',
      scarfColor: '#c4b5fd',
      greed: 0.84,
      style: 'diplomatic_schemer'
    },
    {
      seat: 4,
      modelId: 'deepseek-v4-pro',
      officialName: 'DeepSeek-V4-Pro',
      displayLabel: 'DeepSeek-V4-Pro',
      color: '#fb923c',
      scarfColor: '#fdba74',
      greed: 0.95,
      style: 'cold_calculator'
    },
    {
      seat: 5,
      modelId: 'qwen3-8-max',
      officialName: 'Qwen3.8-Max',
      displayLabel: 'Qwen3.8-Max',
      color: '#2dd4bf',
      scarfColor: '#5eead4',
      greed: 0.88,
      style: 'calm_closer'
    }
  ];

  const XMAS_GIFT_CATALOG = [
    {
      id: 'box_a',
      slotCode: 'A',
      emoji: '🏝️',
      name: '10天带薪年假（老板免批直享）',
      shortName: '10天带薪年假',
      value: 98,
      tier: 'SSR',
      color: '#fbbf24',
      ribbon: '#f43f5e'
    },
    {
      id: 'box_b',
      slotCode: 'B',
      emoji: '💻',
      name: '顶配算力显卡大礼包',
      shortName: '顶配算力显卡',
      value: 92,
      tier: 'SR',
      color: '#38bdf8',
      ribbon: '#fde047'
    },
    {
      id: 'box_c',
      slotCode: 'C',
      emoji: '🧧',
      name: '圣诞现金红包 8888 元',
      shortName: '8888元红包',
      value: 86,
      tier: 'SR',
      color: '#f43f5e',
      ribbon: '#fbbf24'
    },
    {
      id: 'box_d',
      slotCode: 'D',
      emoji: '☕',
      name: '精品圣诞礼盒（实用体面款）',
      shortName: '精品圣诞礼盒',
      value: 55,
      tier: 'R',
      color: '#2dd4bf',
      ribbon: '#e0f2fe'
    },
    {
      id: 'box_e',
      slotCode: 'E',
      emoji: '📖',
      name: '老板亲笔签名《奋斗画饼的艺术》',
      shortName: '奋斗画饼秘籍',
      value: 18,
      tier: 'N',
      color: '#a78bfa',
      ribbon: '#f472b6'
    },
    {
      id: 'box_f',
      slotCode: 'F',
      emoji: '💀',
      name: '圣诞空盒 + 连加3天班体验券',
      shortName: '连加3天班券',
      value: 5,
      tier: 'TRAP',
      color: '#94a3b8',
      ribbon: '#64748b'
    }
  ];

  // Shared addon UI preferences stored cleanly on `state`
  if (state.xmasShowInnerOS === undefined) state.xmasShowInnerOS = true;
  if (state.xmasHumanJoined === undefined) state.xmasHumanJoined = false;
  if (state.xmasSeed === undefined) state.xmasSeed = 20261225;
  if (state.xmasAutoDemo === undefined) state.xmasAutoDemo = false;

  // Deterministic Mulberry32 PRNG
  function createRng(seed) {
    let a = (seed >>> 0) || 20261225;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function isReducedMotion() {
    try {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) {
      return false;
    }
  }

  function safeRoundRect(c, x, y, w, h, r) {
    if (typeof drawRoundRectPath === 'function') {
      drawRoundRectPath(c, x, y, w, h, r);
      return;
    }
    const rad = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rad, y);
    c.arcTo(x + w, y, x + w, y + h, rad);
    c.arcTo(x + w, y + h, x, y + h, rad);
    c.arcTo(x, y + h, x, y, rad);
    c.arcTo(x, y, x + w, y, rad);
    c.closePath();
  }

  function safeWrapLines(c, text, maxW, maxLines) {
    if (typeof wrapCanvasTextLines === 'function') {
      return wrapCanvasTextLines(c, text, maxW, maxLines);
    }
    const str = String(text || '');
    const out = [];
    let cur = '';
    for (const ch of str) {
      if (c.measureText(cur + ch).width > maxW && cur) {
        out.push(cur);
        cur = ch;
        if (out.length >= maxLines) break;
      } else {
        cur += ch;
      }
    }
    if (cur && out.length < maxLines) out.push(cur);
    return out;
  }

  // ---------------------------------------------------------------------------
  // 3. Register Game into NATIVE_GAMES, FEATURED_12_INDICES, GAME_TOOL_MANIFESTS
  // ---------------------------------------------------------------------------
  let xmasGameIdx = NATIVE_GAMES.findIndex((g) => g.cfg && g.cfg.mode === XMAS_MODE);
  if (xmasGameIdx < 0) {
    xmasGameIdx = NATIVE_GAMES.length;
    const numStr = String(xmasGameIdx + 1).padStart(3, '0');
    NATIVE_GAMES.push({
      id: `g${numStr}`,
      index: xmasGameIdx,
      num: numStr,
      engine: 'social',
      icon: '🎄',
      title: '🎄 圣诞偷礼盲盒大战',
      subtitle: '6大AI圣诞白象偷礼博弈 · 霓虹水晶圣诞树与飘雪舞台 · 抛物线抢礼/2次锁礼/脑内OS紫云 · 人类随时加入抢礼物',
      maxTicks: 18,
      scoreLabel: '礼物价值',
      cfg: {
        mode: XMAS_MODE,
        maxTicks: 18,
        scoreLabel: '礼物价值'
      }
    });

    if (Array.isArray(ENGINE_FAMILIES)) {
      const socFam = ENGINE_FAMILIES.find((f) => f.id === 'social');
      if (socFam) {
        const socCount = NATIVE_GAMES.filter((g) => g.engine === 'social').length;
        socFam.name = `社交&奇葩说(${socCount})`;
      }
    }
  }

  if (Array.isArray(FEATURED_12_INDICES) && !FEATURED_12_INDICES.includes(xmasGameIdx)) {
    FEATURED_12_INDICES.splice(1, 0, xmasGameIdx);
    if (FEATURED_12_INDICES.length > 12) {
      FEATURED_12_INDICES.length = 12;
    }
  }

  if (typeof GAME_TOOL_MANIFESTS !== 'undefined' && GAME_TOOL_MANIFESTS) {
    GAME_TOOL_MANIFESTS[XMAS_MODE] = [
      'open_mystery_box(box_slot)',
      'steal_gift(target_seat)',
      'keep_gift()',
      'toggle_inner_os()',
      'join_human_player()'
    ];
  }

  // Inject quick-launch hot tag right next to AI奇葩说 in the portal search strip
  function injectXmasHotTag() {
    const qpsTag = document.querySelector('.portal-hot-tag[data-quick-mode="qipashuo_debate"]');
    if (!qpsTag || !qpsTag.parentElement || document.getElementById('btnHotTagXmasElephant')) return;
    const btn = document.createElement('button');
    btn.id = 'btnHotTagXmasElephant';
    btn.type = 'button';
    btn.dataset.quickMode = XMAS_MODE;
    btn.className = 'portal-hot-tag px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 font-bold';
    btn.textContent = '🎄 圣诞偷礼盲盒大战';
    btn.addEventListener('click', () => {
      openXmasWhiteElephantMode(true);
    });
    qpsTag.parentElement.insertBefore(btn, qpsTag.nextSibling);
  }

  // ---------------------------------------------------------------------------
  // 4. Dialogue & Hilarious Brain-OS Generator (Deterministic, Zero Long-Dash)
  // ---------------------------------------------------------------------------
  function buildDialogue(actor, action, gift, victim, isRevenge) {
    const aName = actor.isHuman ? '人类玩家' : actor.officialName;
    const gLabel = `${gift.emoji}${gift.shortName}`;
    const vName = victim ? (victim.isHuman ? '人类玩家' : victim.officialName) : '';

    if (action === 'OPEN') {
      if (gift.value >= 85) {
        const lines = [
          [`哈哈手气爆棚！拆出${gLabel}，各位大佬圣诞快乐千万别惦记我！`, `完蛋了开局就摸出价值${gift.value}的顶级大奖，我后背已经发凉了！`],
          [`哇塞！${gLabel}到手，这份圣诞好运我先替大家保管着！`, `赶紧摆出人畜无害的笑脸，拜托后面那几个狼人去拆别的盲盒吧！`],
          [`盲盒之神眷顾！${gLabel}直接落袋，今天谁抢我跟谁急！`, `这箱子太香了，要是能熬过两轮不被截胡我就赢麻了！`]
        ];
        const pick = lines[(actor.seat + gift.value) % lines.length];
        return { public_speech: pick[0], inner_os: pick[1], emotion_tag: 'laughs' };
      }
      if (gift.value >= 50) {
        return {
          public_speech: `拆到${gLabel}，实用又体面，低调保平安最舒服！`,
          inner_os: `价值${gift.value}刚刚好不扎眼，等他们抢完神仙礼物我再看戏！`,
          emotion_tag: 'chuckles'
        };
      }
      if (gift.tier === 'TRAP') {
        return {
          public_speech: `救命！怎么是${gLabel}？这盒子里装的是圣诞噩梦吧！`,
          inner_os: `价值只有5分还连加3天班，求求哪位好心人瞎了眼把我换走吧！`,
          emotion_tag: 'gasps'
        };
      }
      return {
        public_speech: `拆出${gLabel}，精神食粮很厚重，我先含泪收下了！`,
        inner_os: `老板画的饼谁爱吃谁拿去，赶紧找机会偷个真香礼物翻盘！`,
        emotion_tag: 'sighs'
      };
    }

    if (action === 'STEAL') {
      if (isRevenge) {
        return {
          public_speech: `终极复仇回合！${vName}不好意思，${gLabel}我先笑纳，把我的礼盒送你留念！`,
          inner_os: `首轮忍辱负重全为了这记压轴绝杀，稳稳带走${gift.value}分大奖！`,
          emotion_tag: 'laughs'
        };
      }
      if (gift.stealCount >= 2) {
        return {
          public_speech: `承让了${vName}！${gLabel}我正式接管，两抢直接上黄金锁谁也别想再碰！`,
          inner_os: `趁还没上锁赶紧二次截胡直接焊死归属权，这波操作简直教科书！`,
          emotion_tag: 'scoffs'
        };
      }
      const stealPool = [
        [`抱歉啦${vName}，为了团队算力平衡，${gLabel}还是放我这里最稳妥！`, `嘴上说平衡，其实盯着这件${gift.value}分神装已经流口水三分钟了！`],
        [`${vName}你先去开个新盲盒试试手气，${gLabel}我先替你暖暖手！`, `高价值盲盒放着不抢简直对不起圣诞老人，先抢到手再说！`],
        [`礼尚往来嘛${vName}！我帮大家测试一下${gLabel}的手感，你别介意！`, `虽然有点不讲武德，但${aName}绝不可能放过现成的顶级神礼！`]
      ];
      const pick = stealPool[(actor.seat + (victim ? victim.seat : 0) + gift.stealCount) % stealPool.length];
      return { public_speech: pick[0], inner_os: pick[1], emotion_tag: 'chuckles' };
    }

    // KEEP
    return {
      public_speech: `手里的${gLabel}已经很满意了，终极回合我选择见好就收，祝大家圣诞快乐！`,
      inner_os: `手里已经是全场最高价值之一，乱换反而亏大发，稳稳锁胜！`,
      emotion_tag: 'chuckles'
    };
  }

  // ---------------------------------------------------------------------------
  // 5. Core World Initialization, Step Engine, Human Actions & Trace Replay
  // ---------------------------------------------------------------------------
  function initSnowflakes(rng) {
    const flakes = [];
    for (let i = 0; i < 58; i++) {
      flakes.push({
        x: rng(),
        y: rng(),
        r: 1.1 + rng() * 2.4,
        vy: 0.0007 + rng() * 0.0018,
        vx: (rng() - 0.5) * 0.0006,
        phase: rng() * Math.PI * 2,
        alpha: 0.35 + rng() * 0.55
      });
    }
    return flakes;
  }

  function syncTop4ArenaAgents(w) {
    if (!w || !Array.isArray(state.agents) || !Array.isArray(w.players)) return;
    for (let i = 0; i < Math.min(4, state.agents.length); i++) {
      const p = w.players[i];
      const ag = state.agents[i];
      if (!p || !ag) continue;
      ag.modelId = p.modelId;
      ag.modelShort = p.isHuman ? '人类玩家' : p.officialName;
      ag.color = p.color;
      ag.role = p.giftId ? (w.giftsById[p.giftId]?.shortName || '持礼中') : '待拆盲盒';
      ag.score = p.giftId ? (w.giftsById[p.giftId]?.value || 0) : 0;
      ag.hp = Math.max(10, Math.min(100, ag.score || 40));
      ag.maxHp = 100;
      ag.alive = true;
      ag.speech = p.lastSpeech || '围坐圣诞树旁，盯紧每个盲盒！';
      ag.secret = p.lastOS || '先看看谁先开出带薪年假或顶配显卡...';
      if (Array.isArray(state.slots) && state.slots[i]) {
        state.slots[i].modelId = p.modelId;
      }
    }
  }

  function initXmasWhiteElephant(cfg, opts = {}) {
    const seed = typeof opts.seed === 'number' ? opts.seed : state.xmasSeed || 20261225;
    const rng = createRng(seed);

    // Shuffle 6 gifts deterministically into 6 blind mystery boxes under the tree
    const shuffledCatalog = [...XMAS_GIFT_CATALOG];
    for (let i = shuffledCatalog.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = shuffledCatalog[i];
      shuffledCatalog[i] = shuffledCatalog[j];
      shuffledCatalog[j] = tmp;
    }

    const giftsById = {};
    const boxes = shuffledCatalog.map((g, idx) => {
      const giftObj = {
        ...g,
        boxIndex: idx,
        boxLabel: `盲盒 ${String.fromCharCode(65 + idx)}`,
        opened: false,
        ownerSeat: -1,
        stealCount: 0,
        locked: false
      };
      giftsById[giftObj.id] = giftObj;
      return giftObj;
    });

    const humanJoined = Boolean(state.xmasHumanJoined);
    const players = XMAS_CONTESTANTS.map((c, idx) => ({
      seat: idx,
      modelId: c.modelId,
      officialName: c.officialName,
      displayLabel: idx === 0 && humanJoined ? '🎅 你 (人类)' : c.displayLabel,
      isHuman: idx === 0 && humanJoined,
      color: c.color,
      scarfColor: c.scarfColor,
      greed: c.greed,
      style: c.style,
      giftId: null,
      justLostGiftId: null,
      stealsDone: 0,
      stolenCount: 0,
      mood: 'idle', // idle | happy | smug | shocked | despair
      moodUntil: 0,
      lastSpeech: idx === 0 ? '圣诞树下 6 个盲盒已经就位，准备开抢！' : '盯着树下的盲盒，随时准备出手截胡！',
      lastOS: idx === 0 ? '我是 1 号位只能先开盒，但最后一轮我有终极换礼特权！' : '谁要是先开出10天带薪年假，我马上礼貌借走！'
    }));

    const world = {
      mode: XMAS_MODE,
      cfg: cfg || { mode: XMAS_MODE, maxTicks: 18, scoreLabel: '礼物价值' },
      seed,
      rng,
      boxes,
      giftsById,
      players,
      drawQueue: [0, 1, 2, 3, 4, 5],
      nextQueuePtr: 1,
      activeSeat: 0,
      revengeRoundPending: true,
      inRevengeRound: false,
      stepCount: 0,
      phase: 'PLAYING', // PLAYING | WAITING_HUMAN | FINISHED
      statusBanner: '🎄 第 1 轮 · 1 号位先手拆盲盒！每件礼物最多被抢 2 次即锁定',
      latestEvent: {
        step: 0,
        actorSeat: 0,
        actorName: players[0].displayLabel,
        action: 'READY',
        public_speech: humanJoined
          ? '🎄 你已加入 1 号位！点击圣诞树下任意盲盒或下方按钮拆出你的第一件圣诞礼物！'
          : '🎄 圣诞偷礼盲盒大战开场！6 大官方模型围坐水晶圣诞树，盲盒拆箱与抛物线截胡一触即发！',
        inner_os: '每件礼物最多被抢 2 次即触发黄金锁，首轮 1 号位在终局拥有终极复仇换礼权！',
        emotion_tag: 'chuckles',
        giftId: null,
        victimSeat: -1
      },
      eventLog: [],
      stealArc: null, // { fromX, fromY, toX, toY, giftId, startMs, durationMs, isSteal, actorSeat, victimSeat }
      impactPopups: [], // [{ x, y, text, color, startMs, durationMs }]
      sparkles: [], // [{ x, y, vx, vy, color, life, r }]
      snowflakes: initSnowflakes(rng),
      hitRegions: { boxes: [], players: [] },
      traceMode: false,
      traceEvents: [],
      traceCursor: 0,
      traceSource: null,
      winnerSeat: -1,
      unluckiestSeat: -1
    };

    if (humanJoined && world.activeSeat === 0) {
      world.phase = 'WAITING_HUMAN';
      world.statusBanner = '🎅 轮到你（1号位）行动！点击圣诞树下任意闪光盲盒拆箱';
    }

    state.world = world;
    syncTop4ArenaAgents(world);
    return world;
  }

  function getStealableTargets(w, actorSeat) {
    const actor = w.players[actorSeat];
    if (!actor) return [];
    const list = [];
    for (const p of w.players) {
      if (p.seat === actorSeat || !p.giftId) continue;
      const g = w.giftsById[p.giftId];
      if (!g || g.locked || g.stealCount >= 2) continue;
      if (!w.inRevengeRound && actor.justLostGiftId === g.id) continue;
      list.push({ victimSeat: p.seat, victim: p, gift: g });
    }
    return list.sort((a, b) => b.gift.value - a.gift.value);
  }

  function getUnopenedBoxes(w) {
    return w.boxes.filter((b) => !b.opened);
  }

  function spawnSparkBurst(w, nx, ny, colors, count = 20) {
    if (isReducedMotion()) return;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const spd = 0.002 + Math.random() * 0.007;
      w.sparkles.push({
        x: nx,
        y: ny,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.002,
        color: colors[i % colors.length],
        life: 1.0,
        r: 2.0 + Math.random() * 2.6
      });
    }
  }

  function getNormalizedPlayerPos(seat, compact = false) {
    // Balanced 3-left / 3-right theatrical amphitheater leaving center open for the crystal tree & mystery boxes
    const coords = compact
      ? [
          { x: 0.095, y: 0.45 }, // Seat 0 (top-left, clear below Purple OS cloud on 4:3 compact canvas)
          { x: 0.090, y: 0.675 }, // Seat 1 (mid-left)
          { x: 0.105, y: 0.895 }, // Seat 2 (bot-left)
          { x: 0.905, y: 0.45 }, // Seat 3 (top-right)
          { x: 0.910, y: 0.675 }, // Seat 4 (mid-right)
          { x: 0.895, y: 0.895 }  // Seat 5 (bot-right)
        ]
      : [
          { x: 0.095, y: 0.38 }, // Seat 0 (top-left)
          { x: 0.088, y: 0.61 }, // Seat 1 (mid-left)
          { x: 0.105, y: 0.84 }, // Seat 2 (bot-left)
          { x: 0.905, y: 0.38 }, // Seat 3 (top-right)
          { x: 0.912, y: 0.61 }, // Seat 4 (mid-right)
          { x: 0.895, y: 0.84 }  // Seat 5 (bot-right)
        ];
    return coords[seat] || coords[0];
  }

  function getNormalizedBoxPos(boxIdx) {
    const startX = 0.34;
    const stepX = 0.064;
    const x = startX + boxIdx * stepX;
    const y = 0.865 + (boxIdx % 2 === 0 ? 0.018 : -0.014);
    return { x, y };
  }

  function finalizeMatch(w) {
    w.phase = 'FINISHED';
    w.activeSeat = -1;
    const ranked = [...w.players].sort((a, b) => {
      const va = a.giftId ? (w.giftsById[a.giftId]?.value || 0) : 0;
      const vb = b.giftId ? (w.giftsById[b.giftId]?.value || 0) : 0;
      return vb - va;
    });
    w.winnerSeat = ranked[0] ? ranked[0].seat : 0;
    w.unluckiestSeat = ranked[ranked.length - 1] ? ranked[ranked.length - 1].seat : 5;
    const champ = w.players[w.winnerSeat];
    const champGift = champ && champ.giftId ? w.giftsById[champ.giftId] : null;
    const unlucky = w.players[w.unluckiestSeat];
    const unluckyGift = unlucky && unlucky.giftId ? w.giftsById[unlucky.giftId] : null;
    w.statusBanner = `🏆 终局结算！欧皇 ${champ.displayLabel} 抱走 ${champGift ? champGift.emoji + champGift.shortName : ''} ｜ 非酋 ${unlucky.displayLabel} 喜提 ${unluckyGift ? unluckyGift.emoji + unluckyGift.shortName : ''}`;
    syncTop4ArenaAgents(w);
    state.xmasAutoDemo = false;
  }

  function applyXmasAction(w, actorSeat, action, targetId, customDialogue, headless) {
    const now = performance.now();
    const actor = w.players[actorSeat];
    if (!actor || w.phase === 'FINISHED') return { done: true };

    w.stepCount++;
    const actorPos = getNormalizedPlayerPos(actorSeat);
    let gift = null;
    let victim = null;
    let isRevenge = Boolean(w.inRevengeRound);
    let logAction = action;
    let nextActorSeat = -1;

    if (action === 'OPEN') {
      const box = w.boxes.find((b) => !b.opened && (b.id === targetId || b.slotCode === targetId || b.boxIndex === targetId)) || getUnopenedBoxes(w)[0];
      if (!box) {
        action = 'KEEP';
        logAction = 'KEEP';
      } else {
        box.opened = true;
        box.ownerSeat = actorSeat;
        actor.giftId = box.id;
        actor.justLostGiftId = null;
        gift = box;

        actor.mood = box.value >= 80 ? 'happy' : (box.tier === 'TRAP' ? 'despair' : 'idle');
        actor.moodUntil = now + 2600;

        if (!headless) {
          w.impactPopups = [];
          const bPos = getNormalizedBoxPos(box.boxIndex);
          const dirN = actorSeat < 3 ? 1 : -1;
          w.stealArc = {
            fromBoxIdx: box.boxIndex,
            fromSeat: -1,
            toSeat: actorSeat,
            fromX: bPos.x,
            fromY: bPos.y,
            toX: actorPos.x + dirN * 0.04,
            toY: actorPos.y - 0.02,
            giftId: box.id,
            startMs: now,
            durationMs: isReducedMotion() ? 1 : 720,
            isSteal: false,
            actorSeat,
            victimSeat: -1
          };
          w.impactPopups.push({
            seat: actorSeat,
            side: actorSeat < 3 ? 'left' : 'right',
            isPrimary: true,
            x: actorSeat < 3 ? 0.30 : 0.70,
            y: (actorSeat === 0 || actorSeat === 3) ? (actorPos.y + 0.115) : Math.max(0.32, actorPos.y - 0.085),
            text: box.tier === 'TRAP' ? `💀 踩雷 ${box.shortName}!` : `${box.emoji} 拆出 ${box.shortName}!`,
            color: box.color,
            startMs: now,
            durationMs: 1850
          });
          spawnSparkBurst(w, actorPos.x, actorPos.y - 0.04, [box.color, '#fde047', '#f0f9ff'], box.value >= 85 ? 24 : 14);
        }

        // Advance to next player in draw queue, or trigger Turn 7 Revenge Swap!
        if (w.nextQueuePtr < w.drawQueue.length) {
          nextActorSeat = w.drawQueue[w.nextQueuePtr++];
        } else if (w.revengeRoundPending) {
          w.revengeRoundPending = false;
          w.inRevengeRound = true;
          nextActorSeat = 0;
        } else {
          finalizeMatch(w);
        }
      }
    } else if (action === 'STEAL') {
      const stealable = getStealableTargets(w, actorSeat);
      const picked =
        stealable.find((t) => t.victimSeat === targetId || t.gift.id === targetId || t.victim.officialName === targetId) ||
        stealable[0];

      if (!picked) {
        // Fallback to opening a box if nothing stealable
        const rem = getUnopenedBoxes(w);
        if (rem.length) {
          return applyXmasAction(w, actorSeat, 'OPEN', rem[0].id, customDialogue, headless);
        }
        action = 'KEEP';
        logAction = 'KEEP';
      } else {
        victim = picked.victim;
        gift = picked.gift;
        gift.stealCount += 1;
        if (gift.stealCount >= 2) gift.locked = true;

        actor.stealsDone += 1;
        victim.stolenCount += 1;

        if (isRevenge) {
          // Turn 7 Revenge Swap: swap Seat 0's current gift with Victim's gift directly!
          const prevActorGiftId = actor.giftId;
          actor.giftId = gift.id;
          gift.ownerSeat = actorSeat;
          victim.giftId = prevActorGiftId;
          if (prevActorGiftId && w.giftsById[prevActorGiftId]) {
            w.giftsById[prevActorGiftId].ownerSeat = victim.seat;
          }
          actor.mood = 'smug';
          actor.moodUntil = now + 3200;
          victim.mood = 'shocked';
          victim.moodUntil = now + 3200;
        } else {
          // Standard White Elephant Steal: Victim loses gift and acts IMMEDIATELY next!
          victim.giftId = null;
          victim.justLostGiftId = gift.id;
          actor.giftId = gift.id;
          actor.justLostGiftId = null;
          gift.ownerSeat = actorSeat;

          actor.mood = 'smug';
          actor.moodUntil = now + 2600;
          victim.mood = 'shocked';
          victim.moodUntil = now + 2800;
          nextActorSeat = victim.seat;
        }

        if (!headless) {
          w.impactPopups = [];
          const vPos = getNormalizedPlayerPos(victim.seat);
          const aDir = actorSeat < 3 ? 1 : -1;
          const vDir = victim.seat < 3 ? 1 : -1;
          w.stealArc = {
            fromBoxIdx: -1,
            fromSeat: victim.seat,
            toSeat: actorSeat,
            fromX: vPos.x + vDir * 0.04,
            fromY: vPos.y - 0.02,
            toX: actorPos.x + aDir * 0.04,
            toY: actorPos.y - 0.02,
            giftId: gift.id,
            startMs: now,
            durationMs: isReducedMotion() ? 1 : 860,
            isSteal: true,
            actorSeat,
            victimSeat: victim.seat
          };
          w.impactPopups.push({
            seat: actorSeat,
            side: actorSeat < 3 ? 'left' : 'right',
            isPrimary: true,
            x: actorSeat < 3 ? 0.30 : 0.70,
            y: (actorSeat === 0 || actorSeat === 3) ? (actorPos.y + 0.115) : Math.max(0.32, actorPos.y - 0.085),
            text: gift.locked ? `🔒 二抢锁死 ${gift.shortName}!` : `⚡ 截胡 ${gift.shortName}!`,
            color: '#fde047',
            startMs: now,
            durationMs: 2100
          });
          w.impactPopups.push({
            seat: victim.seat,
            side: victim.seat < 3 ? 'left' : 'right',
            isPrimary: false,
            x: victim.seat < 3 ? 0.30 : 0.70,
            y: (victim.seat === 0 || victim.seat === 3) ? (vPos.y + 0.115) : Math.max(0.32, vPos.y - 0.085),
            text: isRevenge ? '😱 终局惨遭反换!' : '😱 礼物被抢走了!',
            color: '#fb7185',
            startMs: now,
            durationMs: 1900
          });
          spawnSparkBurst(w, actorPos.x, actorPos.y - 0.04, ['#fde047', '#f43f5e', '#38bdf8'], 24);
          if (typeof SFX !== 'undefined' && SFX && typeof SFX.play === 'function') {
            try { SFX.play('chips'); } catch (_) {}
          }
        }

        if (isRevenge) {
          finalizeMatch(w);
        }
      }
    }

    if (action === 'KEEP') {
      gift = actor.giftId ? w.giftsById[actor.giftId] : XMAS_GIFT_CATALOG[3];
      actor.mood = 'happy';
      actor.moodUntil = now + 2600;
      if (isRevenge || (getUnopenedBoxes(w).length === 0 && !w.revengeRoundPending)) {
        finalizeMatch(w);
      } else if (w.nextQueuePtr < w.drawQueue.length) {
        nextActorSeat = w.drawQueue[w.nextQueuePtr++];
      } else {
        finalizeMatch(w);
      }
    }

    const dlg = customDialogue || buildDialogue(actor, logAction, gift || XMAS_GIFT_CATALOG[0], victim, isRevenge);
    actor.lastSpeech = dlg.public_speech;
    actor.lastOS = dlg.inner_os;

    const evRecord = {
      step: w.stepCount,
      roundLabel: isRevenge ? '终极复仇轮' : `第 ${Math.min(6, w.nextQueuePtr)} 轮`,
      actorSeat,
      actorName: actor.displayLabel,
      officialModel: actor.officialName,
      action: logAction,
      giftId: gift ? gift.id : null,
      giftName: gift ? `${gift.emoji} ${gift.shortName}` : '',
      giftValue: gift ? gift.value : 0,
      stealCountAfter: gift ? gift.stealCount : 0,
      lockedAfter: Boolean(gift && gift.locked),
      victimSeat: victim ? victim.seat : -1,
      victimName: victim ? victim.displayLabel : '',
      public_speech: dlg.public_speech,
      inner_os: dlg.inner_os,
      emotion_tag: dlg.emotion_tag || 'chuckles'
    };

    w.latestEvent = evRecord;
    w.eventLog.unshift(evRecord);
    if (w.eventLog.length > 24) w.eventLog.pop();

    if (w.phase !== 'FINISHED') {
      w.activeSeat = nextActorSeat >= 0 ? nextActorSeat : 0;
      const nextP = w.players[w.activeSeat];
      if (nextP && nextP.isHuman && !w.traceMode) {
        w.phase = 'WAITING_HUMAN';
        w.statusBanner = w.inRevengeRound
          ? '🔥 终极复仇轮到你！点击任意未锁礼物反换，或选择「保留当前礼物」'
          : (victim && victim.seat === nextP.seat
            ? '😱 你的礼物被抢走了！立即拆新盲盒或抢走他人未锁礼物'
            : '🎅 轮到你行动！点击圣诞树下盲盒或下方按钮');
        if (!headless && state.running) {
          stopLoop();
          state.xmasAutoDemo = false;
        }
      } else {
        w.phase = 'PLAYING';
        w.statusBanner = w.inRevengeRound
          ? `🔥 终极复仇轮 · ${nextP.displayLabel} 拥有最后一次换礼特权！`
          : `🎄 第 ${w.stepCount} 步完成 · 下一位：${nextP ? nextP.displayLabel : ''}`;
      }
    }

    syncTop4ArenaAgents(w);

    if (!headless && typeof pushTrace === 'function' && state.agents[actorSeat % 4]) {
      const agRef = state.agents[actorSeat % 4];
      const actCall = logAction === 'STEAL'
        ? `steal_gift(${victim ? victim.officialName : 'rival'})`
        : (logAction === 'OPEN' ? `open_mystery_box(${gift ? gift.slotCode : 'A'})` : 'keep_gift()');
      pushTrace(agRef, `${actor.displayLabel}: ${dlg.public_speech}`, actCall, 180 + (actorSeat * 29), 210 + (w.stepCount * 14));
    }

    return {
      done: w.phase === 'FINISHED',
      winner: w.phase === 'FINISHED' ? (state.agents[w.winnerSeat % 4] || state.agents[0]) : null,
      event: evRecord
    };
  }

  function decideAiMove(w, actorSeat) {
    const actor = w.players[actorSeat];
    const stealable = getStealableTargets(w, actorSeat);
    const unopened = getUnopenedBoxes(w);

    if (w.inRevengeRound) {
      const curVal = actor.giftId ? (w.giftsById[actor.giftId]?.value || 0) : 0;
      const best = stealable[0];
      if (best && best.gift.value > curVal + 6) {
        return { action: 'STEAL', targetId: best.victimSeat };
      }
      return { action: 'KEEP', targetId: null };
    }

    const bestTarget = stealable[0];
    // High-drama White Elephant decision policy: eagerly steal SSR/SR gifts!
    if (bestTarget) {
      const expectedBoxValue = unopened.length
        ? unopened.reduce((s, b) => s + b.value, 0) / unopened.length
        : 0;
      const stealThreshold = bestTarget.gift.stealCount === 1 ? 74 : 78;
      const roll = w.rng();
      if (bestTarget.gift.value >= stealThreshold && (unopened.length === 0 || roll < actor.greed)) {
        return { action: 'STEAL', targetId: bestTarget.victimSeat };
      }
      if (unopened.length === 0) {
        return { action: 'STEAL', targetId: bestTarget.victimSeat };
      }
      if (bestTarget.gift.value >= 55 && bestTarget.gift.value > expectedBoxValue + 22 && roll < 0.42) {
        return { action: 'STEAL', targetId: bestTarget.victimSeat };
      }
    }

    if (unopened.length > 0) {
      const pickBox = unopened[Math.floor(w.rng() * unopened.length)];
      return { action: 'OPEN', targetId: pickBox.id };
    }
    return { action: 'KEEP', targetId: null };
  }

  function stepTraceReplay(w, headless) {
    if (!w.traceEvents || w.traceCursor >= w.traceEvents.length) {
      finalizeMatch(w);
      return { done: true, winner: state.agents[w.winnerSeat % 4] || state.agents[0] };
    }
    const ev = w.traceEvents[w.traceCursor++];
    const actorSeat = ev.actorSeat >= 0 ? ev.actorSeat : w.activeSeat;
    if (ev.isRevenge) w.inRevengeRound = true;
    const customDlg = {
      public_speech: ev.public_speech || '圣诞盲盒博弈进行中！',
      inner_os: ev.inner_os || '这一步必须稳稳拿捏全场最高价值礼物！',
      emotion_tag: ev.emotion_tag || 'chuckles'
    };
    const res = applyXmasAction(w, actorSeat, ev.action || 'OPEN', ev.targetId, customDlg, headless);
    if (w.traceCursor >= w.traceEvents.length && w.phase !== 'FINISHED') {
      finalizeMatch(w);
      return { done: true, winner: state.agents[w.winnerSeat % 4] || state.agents[0] };
    }
    return res;
  }

  function stepXmasWhiteElephant(headless) {
    const w = state.world;
    if (!w || w.mode !== XMAS_MODE) return { done: false };
    if (w.phase === 'FINISHED') {
      return { done: true, winner: state.agents[w.winnerSeat % 4] || state.agents[0] };
    }
    if (w.traceMode) {
      return stepTraceReplay(w, headless);
    }
    if (w.phase === 'WAITING_HUMAN') {
      if (headless) {
        const move = decideAiMove(w, w.activeSeat);
        return applyXmasAction(w, w.activeSeat, move.action, move.targetId, null, true);
      }
      return { done: false };
    }
    const move = decideAiMove(w, w.activeSeat);
    return applyXmasAction(w, w.activeSeat, move.action, move.targetId, null, headless);
  }

  // ---------------------------------------------------------------------------
  // 6. Real Trace JSONL Loader (`traces/xmas-gift-steal-20261225.jsonl`)
  // ---------------------------------------------------------------------------
  function resolveSeatByName(rawName) {
    const s = String(rawName || '').trim().toLowerCase();
    if (!s) return -1;
    const pMatch = s.match(/^p([1-6])$/);
    if (pMatch) return Number(pMatch[1]) - 1;
    if (s.includes('qwen4-max') || s.includes('qwen4_max') || s.includes('千问4 max')) return 0;
    if (s.includes('v4.1-flash') || s.includes('flash')) return 1;
    if (s.includes('35b')) return 2;
    if (s.includes('glm')) return 3;
    if (s.includes('v4-pro') || s.includes('pro')) return 4;
    if (s.includes('3.8') || s.includes('qwen3.8')) return 5;
    const numMatch = s.match(/([0-5])/);
    return numMatch ? Number(numMatch[1]) : -1;
  }

  function resolveBoxTarget(rawTarget, boxMap) {
    const raw = String(rawTarget || '').trim();
    if (!raw) return null;
    const upper = raw.toUpperCase();
    if (boxMap && boxMap[upper]) return boxMap[upper];
    const s = raw.toLowerCase();
    if (s.includes('gift_a') || s.includes('box_a') || s === 'a' || s.includes('年假')) return 'box_a';
    if (s.includes('gift_b') || s.includes('box_b') || s === 'b' || s.includes('显卡')) return 'box_b';
    if (s.includes('gift_c') || s.includes('box_c') || s === 'c' || s.includes('红包') || s.includes('8888')) return 'box_c';
    if (s.includes('gift_d') || s.includes('box_d') || s === 'd' || s.includes('礼盒')) return 'box_d';
    if (s.includes('gift_e') || s.includes('box_e') || s === 'e' || s.includes('画饼')) return 'box_e';
    if (s.includes('gift_f') || s.includes('box_f') || s === 'f' || s.includes('加班') || s.includes('空盒')) return 'box_f';
    return null;
  }

  function parseXmasTraceJsonl(text) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsed = [];
    for (const ln of lines) {
      try {
        const rec = JSON.parse(ln);
        if (rec && typeof rec === 'object') parsed.push(rec);
      } catch (_) {}
    }

    const header = parsed.find((r) => r.event === 'episode_header') || null;
    const boxIdToGiftId = {};
    let headerBoxes = null;
    if (header && Array.isArray(header.shuffled_boxes) && header.shuffled_boxes.length === 6) {
      headerBoxes = header.shuffled_boxes.map((sb, idx) => {
        const mappedGiftId = resolveBoxTarget(sb.gift_id || sb.code || sb.short_name) || XMAS_GIFT_CATALOG[idx].id;
        const baseCatalog = XMAS_GIFT_CATALOG.find((g) => g.id === mappedGiftId) || XMAS_GIFT_CATALOG[idx];
        if (sb.box_id) boxIdToGiftId[String(sb.box_id).toUpperCase()] = baseCatalog.id;
        return {
          ...baseCatalog,
          slotCode: String(sb.box_no || idx + 1),
          boxIndex: idx,
          boxLabel: sb.box_label || `${idx + 1}号盲盒`,
          opened: false,
          ownerSeat: -1,
          stealCount: 0,
          locked: false
        };
      });
    }

    const hasGameStepEvents = parsed.some((r) => r.event === 'game_step');
    const stepRecords = hasGameStepEvents ? parsed.filter((r) => r.event === 'game_step') : parsed;

    const events = [];
    for (const rec of stepRecords) {
      const actRaw = String(rec.action || rec.move || rec.decision?.action || '').toUpperCase();
      if (!['OPEN', 'STEAL', 'KEEP'].includes(actRaw)) continue;
      const actorSeat = typeof rec.actor_seat === 'number'
        ? rec.actor_seat
        : resolveSeatByName(rec.actor_id || rec.actor_name || rec.actor || rec.player || rec.model || rec.official_model);
      const tgtRaw = rec.target_box_or_player || rec.target || rec.target_player || rec.target_box || rec.gift_id || rec.box_id || '';
      let targetId = null;
      if (actRaw === 'OPEN') {
        targetId = resolveBoxTarget(rec.gift_id, boxIdToGiftId) || resolveBoxTarget(tgtRaw, boxIdToGiftId) || resolveBoxTarget(rec.gift_short_name || rec.gift_name, boxIdToGiftId);
      } else if (actRaw === 'STEAL') {
        const vSeat = typeof rec.victim_seat === 'number'
          ? rec.victim_seat
          : resolveSeatByName(rec.victim_id || rec.victim_name || tgtRaw);
        targetId = vSeat >= 0 ? vSeat : resolveBoxTarget(rec.gift_id || tgtRaw, boxIdToGiftId);
      }
      events.push({
        actorSeat,
        action: actRaw,
        targetId,
        isRevenge: String(rec.phase || '').toUpperCase().includes('REVENGE') || Number(rec.round_no) === 7,
        public_speech: String(rec.public_speech || rec.speech || rec.decision?.public_speech || '').replace(/——/g, '，'),
        inner_os: String(rec.inner_os || rec.os || rec.thought || rec.decision?.inner_os || '').replace(/——/g, '，'),
        emotion_tag: rec.emotion_tag || rec.emotion || 'chuckles'
      });
    }
    return { events, headerBoxes, seed: (header && header.seed) || 20261225 };
  }

  async function loadXmasTraceFromUrl(url = TRACE_DEFAULT_URL) {
    try {
      const resp = await fetch(url, { cache: 'no-store' });
      if (!resp.ok) {
        if (typeof showToast === 'function') showToast('❄️ 暂未检测到实测 JSONL 日志，继续使用内置确定性圣诞偷礼模拟');
        return { ok: false, status: resp.status };
      }
      const txt = await resp.text();
      const parsedTrace = parseXmasTraceJsonl(txt);
      if (!parsedTrace.events.length) {
        if (typeof showToast === 'function') showToast('⚠️ 日志中没有可回放的 OPEN/STEAL/KEEP 回合');
        return { ok: false, reason: 'empty_trace' };
      }
      openXmasWhiteElephantMode(false);
      stopLoop();
      state.xmasHumanJoined = false;
      const w = initXmasWhiteElephant(curGame().cfg, { seed: parsedTrace.seed });
      if (parsedTrace.headerBoxes) {
        w.boxes = parsedTrace.headerBoxes;
        w.giftsById = {};
        w.boxes.forEach((b) => { w.giftsById[b.id] = b; });
      }
      w.traceMode = true;
      w.traceEvents = parsedTrace.events;
      w.traceCursor = 0;
      w.traceSource = url;
      w.statusBanner = `📂 已载入真实 6-LLM 实测 Trace（共 ${parsedTrace.events.length} 步）· 点击「下一轮」或「自动演示」回放`;
      if (typeof renderSlotCards === 'function') renderSlotCards();
      renderBespokeBottomHud();
      drawArena();
      if (typeof showToast === 'function') showToast(`✅ 已载入真实 6-LLM 圣诞偷礼 Trace（${parsedTrace.events.length} 步）！`);
      return { ok: true, steps: parsedTrace.events.length, source: url };
    } catch (err) {
      if (typeof showToast === 'function') showToast('❄️ 载入实测日志失败，已保持内置可玩模拟模式');
      return { ok: false, error: String(err) };
    }
  }

  // ---------------------------------------------------------------------------
  // 7. Canvas Theatrical Renderer (Glowing Crystal Tree, Snow, 6 Santa Stickmen,
  //    Parabolic Gift-Steal Arcs, Fluffy Purple Brain-OS Cloud — ZERO dark green!)
  // ---------------------------------------------------------------------------
  function drawPurpleComicCloudXmas(c, cx, cy, w, h, tailTargetX, tailTargetY, compact) {
    c.save();
    const rx = cx - w / 2;
    const ry = cy - h / 2;
    const bumpR = compact ? 4.2 : 6.0;
    const fillGrad = c.createLinearGradient(rx, ry, rx, ry + h);
    fillGrad.addColorStop(0, 'rgba(91, 33, 182, 0.96)');
    fillGrad.addColorStop(1, 'rgba(49, 16, 104, 0.97)');

    const bumps = [
      [rx + w * 0.12, ry + 1.5],
      [rx + w * 0.34, ry + 0.5],
      [rx + w * 0.58, ry + 0.5],
      [rx + w * 0.84, ry + 1.5],
      [rx + w - 2, cy],
      [rx + 2, cy],
      [rx + w * 0.24, ry + h - 1],
      [rx + w * 0.76, ry + h - 1]
    ];
    bumps.forEach(([bx, by]) => {
      c.fillStyle = fillGrad;
      c.beginPath();
      c.arc(bx, by, bumpR, 0, Math.PI * 2);
      c.fill();
    });

    safeRoundRect(c, rx, ry, w, h, compact ? 9 : 13);
    c.fillStyle = fillGrad;
    c.fill();
    c.strokeStyle = '#c084fc';
    c.lineWidth = compact ? 1.3 : 1.7;
    c.stroke();

    // Comic thought-dot trail pointing directly toward the stickman's head
    const startX = cx + Math.max(-w * 0.35, Math.min(w * 0.35, (tailTargetX - cx) * 0.45));
    const startY = tailTargetY > cy ? ry + h + 2 : ry - 2;
    for (let i = 1; i <= 3; i++) {
      const t = i / 4.2;
      const dx = startX + (tailTargetX - startX) * t;
      const dy = startY + (tailTargetY - startY) * t;
      const dr = (compact ? 2.8 : 4.0) * (1 - i * 0.22);
      c.fillStyle = '#a855f7';
      c.strokeStyle = '#f3e8ff';
      c.lineWidth = 0.9;
      c.beginPath();
      c.arc(dx, dy, Math.max(1.3, dr), 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    c.restore();
  }

  function drawGlowingChristmasTree(c, cx, baseY, treeH, now, compact) {
    c.save();
    const reduced = isReducedMotion();
    const pulse = reduced ? 0.5 : (0.5 + 0.5 * Math.sin(now * 0.004));

    // Soft aurora halo behind tree (Sapphire + Ice Cyan + Warm Champagne Gold — ZERO dark green!)
    const halo = c.createRadialGradient(cx, baseY - treeH * 0.52, treeH * 0.06, cx, baseY - treeH * 0.48, treeH * 0.72);
    halo.addColorStop(0, `rgba(56, 189, 248, ${0.22 + pulse * 0.10})`);
    halo.addColorStop(0.55, 'rgba(129, 140, 248, 0.11)');
    halo.addColorStop(1, 'rgba(14, 165, 233, 0)');
    c.fillStyle = halo;
    c.beginPath();
    c.arc(cx, baseY - treeH * 0.48, treeH * 0.72, 0, Math.PI * 2);
    c.fill();

    // Warm golden wooden trunk
    const trunkW = treeH * 0.11;
    const trunkH = treeH * 0.14;
    safeRoundRect(c, cx - trunkW / 2, baseY - trunkH, trunkW, trunkH, 3);
    c.fillStyle = '#92400e';
    c.fill();
    c.strokeStyle = '#d97706';
    c.lineWidth = 1.2;
    c.stroke();

    // 4 Luminous Frosted Crystal-Cyan / Ice-Blue Pine Tiers (ZERO dark/military green!)
    const tiers = [
      { yBot: baseY - trunkH * 0.75, h: treeH * 0.34, halfW: treeH * 0.42, c1: '#0ea5e9', c2: '#0284c7' },
      { yBot: baseY - treeH * 0.31, h: treeH * 0.30, halfW: treeH * 0.34, c1: '#38bdf8', c2: '#0ea5e9' },
      { yBot: baseY - treeH * 0.53, h: treeH * 0.27, halfW: treeH * 0.25, c1: '#2dd4bf', c2: '#0ea5e9' },
      { yBot: baseY - treeH * 0.73, h: treeH * 0.24, halfW: treeH * 0.16, c1: '#67e8f9', c2: '#38bdf8' }
    ];

    tiers.forEach((tr, ti) => {
      const grad = c.createLinearGradient(cx, tr.yBot - tr.h, cx, tr.yBot);
      grad.addColorStop(0, tr.c1);
      grad.addColorStop(1, tr.c2);
      c.fillStyle = grad;
      c.beginPath();
      c.moveTo(cx, tr.yBot - tr.h);
      c.lineTo(cx + tr.halfW, tr.yBot);
      c.quadraticCurveTo(cx + tr.halfW * 0.45, tr.yBot + 5, cx, tr.yBot - 1);
      c.quadraticCurveTo(cx - tr.halfW * 0.45, tr.yBot + 5, cx - tr.halfW, tr.yBot);
      c.closePath();
      c.fill();

      // Frosted Snow-White Rim Highlight
      c.strokeStyle = 'rgba(224, 242, 254, 0.85)';
      c.lineWidth = compact ? 1.2 : 1.8;
      c.stroke();

      // Twinkling Fairy-Light Garland String on each tier
      const bulbs = 5 - Math.floor(ti * 0.6);
      const bulbCols = ['#fde047', '#fb7185', '#f0f9ff', '#e879f9', '#fbbf24'];
      for (let b = 0; b < bulbs; b++) {
        const frac = (b + 0.5) / bulbs;
        const bx = cx - tr.halfW * 0.78 + frac * tr.halfW * 1.56;
        const by = tr.yBot - tr.h * 0.24 + Math.sin(frac * Math.PI) * (compact ? 4 : 6);
        const twinkle = reduced ? 0.9 : (0.45 + 0.55 * Math.sin(now * 0.008 + ti * 1.7 + b * 1.3));
        const col = bulbCols[(ti + b) % bulbCols.length];
        c.save();
        c.globalAlpha = twinkle;
        c.fillStyle = col;
        c.beginPath();
        c.arc(bx, by, compact ? 2.2 : 3.2, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = twinkle * 0.35;
        c.beginPath();
        c.arc(bx, by, compact ? 4.8 : 6.8, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    });

    // Glowing 5-Pointed Golden Star Topper
    const starY = baseY - treeH * 0.97;
    const outerR = compact ? 8.5 : 13;
    const innerR = outerR * 0.46;
    const starGlow = c.createRadialGradient(cx, starY, 1, cx, starY, outerR * 2.4);
    starGlow.addColorStop(0, `rgba(254, 240, 138, ${0.75 + pulse * 0.22})`);
    starGlow.addColorStop(1, 'rgba(250, 204, 21, 0)');
    c.fillStyle = starGlow;
    c.beginPath();
    c.arc(cx, starY, outerR * 2.4, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#fde047';
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1.1;
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? outerR : innerR;
      const sx = cx + Math.cos(ang) * rr;
      const sy = starY + Math.sin(ang) * rr;
      if (i === 0) c.moveTo(sx, sy);
      else c.lineTo(sx, sy);
    }
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }

  function drawSantaStickman(c, opts) {
    const { x, y, scale, player, gift, isActive, isStealableTarget, showOS, now, compact } = opts;
    const reduced = isReducedMotion();
    const bob = reduced ? 0 : Math.sin(now * 0.0055 + player.seat * 1.1) * (isActive ? 2.4 : 1.0) * scale;
    const dir = player.seat < 3 ? 1 : -1;
    const headR = 9.2 * scale;
    const headX = x;
    const headY = y - 26 * scale + bob;
    const shoulderY = headY + headR + 2.5 * scale;
    const hipY = shoulderY + 15.5 * scale;
    const footY = hipY + 12.5 * scale;

    c.save();

    // Pulsing floor spotlight ring under active player or clickable steal target
    if (isActive || isStealableTarget) {
      const pulse = reduced ? 0.85 : (0.55 + 0.45 * Math.sin(now * 0.01));
      c.strokeStyle = isStealableTarget ? `rgba(244, 63, 94, ${pulse})` : `rgba(253, 224, 71, ${pulse})`;
      c.lineWidth = isStealableTarget ? 2.2 : 1.8;
      c.setLineDash(isStealableTarget ? [4, 3] : []);
      c.beginPath();
      c.ellipse(x, footY + 1.5 * scale, 18 * scale, 6.2 * scale, 0, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
    }

    // Subtle ground shadow
    c.fillStyle = 'rgba(2, 6, 23, 0.55)';
    c.beginPath();
    c.ellipse(x, footY + 2 * scale, 13 * scale, 4.2 * scale, 0, 0, Math.PI * 2);
    c.fill();

    // Legs
    c.strokeStyle = '#e2e8f0';
    c.lineWidth = Math.max(1.8, 2.4 * scale);
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x, hipY);
    c.lineTo(x - 6.5 * scale, footY);
    c.moveTo(x, hipY);
    c.lineTo(x + 6.5 * scale, footY);
    // Spine
    c.moveTo(x, shoulderY);
    c.lineTo(x, hipY);
    c.stroke();

    // Arms (raised cheer if happy/active, startled up if shocked, holding gift badge toward center!)
    const excited = isActive || player.mood === 'happy' || player.mood === 'smug';
    const shocked = player.mood === 'shocked' && now < (player.moodUntil || 0);
    const wave = reduced ? 0 : Math.sin(now * 0.012 + player.seat) * 3.0 * scale;
    c.strokeStyle = '#f1f5f9';
    c.lineWidth = Math.max(1.8, 2.3 * scale);
    c.beginPath();
    if (shocked) {
      c.moveTo(x, shoulderY + 2 * scale);
      c.lineTo(x - 10 * scale, shoulderY - 8 * scale + wave * 0.5);
      c.moveTo(x, shoulderY + 2 * scale);
      c.lineTo(x + 10 * scale, shoulderY - 8 * scale - wave * 0.5);
    } else if (excited) {
      c.moveTo(x, shoulderY + 2 * scale);
      c.lineTo(x + dir * 11.5 * scale, shoulderY - 5 * scale + wave);
      c.moveTo(x, shoulderY + 2 * scale);
      c.lineTo(x - dir * 9.5 * scale, shoulderY + 5 * scale);
    } else {
      c.moveTo(x, shoulderY + 2 * scale);
      c.lineTo(x + dir * 10 * scale, shoulderY + 6 * scale);
      c.moveTo(x, shoulderY + 2 * scale);
      c.lineTo(x - dir * 8.5 * scale, shoulderY + 8 * scale);
    }
    c.stroke();

    // Model-Colored Festive Scarf around neck
    c.strokeStyle = player.color;
    c.lineWidth = Math.max(2.6, 3.6 * scale);
    c.beginPath();
    c.moveTo(x - 5.2 * scale, shoulderY + 0.8 * scale);
    c.lineTo(x + 5.2 * scale, shoulderY + 0.8 * scale);
    c.stroke();
    c.strokeStyle = player.scarfColor;
    c.lineWidth = Math.max(1.8, 2.4 * scale);
    c.beginPath();
    c.moveTo(x - dir * 3.2 * scale, shoulderY + 1.2 * scale);
    c.lineTo(x - dir * 7.5 * scale, shoulderY + 7.5 * scale + wave * 0.3);
    c.stroke();

    // Head
    c.fillStyle = '#0f172a';
    c.strokeStyle = isActive ? '#fde047' : (player.isHuman ? '#38bdf8' : '#f8fafc');
    c.lineWidth = Math.max(1.8, 2.4 * scale);
    c.beginPath();
    c.arc(headX, headY, headR, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    // Iconic Red & White Santa Hat!
    const brimY = headY - headR * 0.52;
    c.fillStyle = '#e11d48';
    c.beginPath();
    c.moveTo(headX - headR * 0.95, brimY);
    c.quadraticCurveTo(headX - dir * 2 * scale, headY - headR * 2.35, headX - dir * headR * 1.45, headY - headR * 1.42);
    c.lineTo(headX + headR * 0.95, brimY);
    c.closePath();
    c.fill();
    c.strokeStyle = '#fda4af';
    c.lineWidth = 0.9;
    c.stroke();

    // Fluffy white hat brim
    safeRoundRect(c, headX - headR * 1.05, brimY - 2.6 * scale, headR * 2.1, 4.6 * scale, 2.3 * scale);
    c.fillStyle = '#f8fafc';
    c.fill();

    // White pom-pom at hat tip
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(headX - dir * headR * 1.45, headY - headR * 1.38 + wave * 0.25, 3.0 * scale, 0, Math.PI * 2);
    c.fill();

    // Expressive Face (eyes + mouth)
    const eyeY = headY - 0.5 * scale;
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(headX - 2.6 * scale + dir * 0.8 * scale, eyeY, 1.2 * scale, 0, Math.PI * 2);
    c.arc(headX + 2.6 * scale + dir * 0.8 * scale, eyeY, 1.2 * scale, 0, Math.PI * 2);
    c.fill();

    const mouthY = headY + 3.4 * scale;
    if (shocked) {
      c.strokeStyle = '#fb7185';
      c.lineWidth = 1.4;
      c.beginPath();
      c.arc(headX + dir * 0.7 * scale, mouthY, 2.2 * scale, 0, Math.PI * 2);
      c.stroke();
    } else if (excited) {
      c.strokeStyle = '#fde047';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(headX + dir * 0.7 * scale, mouthY - 0.8 * scale, 2.5 * scale, 0.15 * Math.PI, 0.85 * Math.PI);
      c.stroke();
    } else {
      c.strokeStyle = '#cbd5e1';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(headX - 2 * scale, mouthY);
      c.lineTo(headX + 2 * scale, mouthY);
      c.stroke();
    }

    // Cold sweat drop when Brain-OS is exposed on active stickman
    if (showOS && isActive) {
      c.fillStyle = '#38bdf8';
      const sx = headX - dir * (headR + 3.5 * scale);
      const sy = headY - 1.5 * scale;
      c.beginPath();
      c.moveTo(sx, sy - 3 * scale);
      c.quadraticCurveTo(sx + 2.5 * scale, sy + 1 * scale, sx, sy + 2.8 * scale);
      c.quadraticCurveTo(sx - 2.5 * scale, sy + 1 * scale, sx, sy - 3 * scale);
      c.fill();
    }

    // Official Full Model Nameplate Pill directly beneath feet (clamped inside stage edges)
    const nameTxt = player.displayLabel;
    const nameFontPx = compact ? 7.2 : Math.max(8.6, Math.min(10.2, 9.4 * scale));
    c.font = `800 ${nameFontPx}px "JetBrains Mono", "PingFang SC", sans-serif`;
    const nameW = Math.min(compact ? 82 : 126, c.measureText(nameTxt).width + 11);
    const nameH = compact ? 13.5 : 16.5;
    const nameY = footY + 4 * scale;
    const stageW = opts.stageW || 720;
    const clampedNameX = Math.max(nameW / 2 + 5, Math.min(stageW - nameW / 2 - 5, x));
    safeRoundRect(c, clampedNameX - nameW / 2, nameY, nameW, nameH, 5);
    c.fillStyle = isActive ? 'rgba(24, 24, 34, 0.96)' : 'rgba(11, 15, 30, 0.90)';
    c.fill();
    c.strokeStyle = isActive ? '#fde047' : player.color;
    c.lineWidth = isActive ? 1.6 : 1.1;
    c.stroke();
    c.fillStyle = isActive ? '#fef08a' : '#f8fafc';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(nameTxt, clampedNameX, nameY + nameH / 2 + 0.5, nameW - 6);

    // Held Gift Badge (compact pill beside stickman toward tree center — zero tree overlap!)
    if (gift) {
      const badgeW = compact ? Math.min(72, stageW * 0.21) : Math.min(108, stageW * 0.16);
      const badgeH = compact ? 22 : 28;
      const bx = x + dir * (compact ? 17 : 26) - (dir > 0 ? 0 : badgeW);
      const by = shoulderY - 5 * scale;
      safeRoundRect(c, bx, by, badgeW, badgeH, 6);
      c.fillStyle = gift.locked ? 'rgba(42, 31, 10, 0.94)' : 'rgba(15, 23, 42, 0.92)';
      c.fill();
      c.strokeStyle = isStealableTarget ? '#f43f5e' : (gift.locked ? '#fde047' : gift.color);
      c.lineWidth = isStealableTarget ? 2.0 : 1.3;
      c.stroke();

      c.font = `800 ${compact ? 7.2 : 9.0}px Inter, "PingFang SC", sans-serif`;
      c.fillStyle = '#f8fafc';
      c.textAlign = 'left';
      c.fillText(`${gift.emoji} ${gift.shortName}`, bx + 5, by + (compact ? 8 : 10), badgeW - 10);

      const statusStr = gift.locked
        ? `🔒已锁 · ${gift.value}分`
        : (isStealableTarget ? `⚡点我抢 · ${gift.value}分` : `被抢${gift.stealCount}/2 · ${gift.value}分`);
      c.font = `700 ${compact ? 6.5 : 7.9}px "JetBrains Mono", "PingFang SC", sans-serif`;
      c.fillStyle = gift.locked ? '#fde047' : (isStealableTarget ? '#fda4af' : '#94a3b8');
      c.fillText(statusStr, bx + 5, by + (compact ? 17 : 21), badgeW - 10);
    }

    c.restore();
    return {
      headX,
      headY: headY - headR,
      hitbox: {
        seat: player.seat,
        x: x - (compact ? 38 : 58),
        y: headY - 26 * scale,
        w: compact ? 86 : 146,
        h: (footY + nameH + 10) - (headY - 26 * scale)
      }
    };
  }

  function drawXmasWhiteElephantWorld(W, H) {
    const w = state.world;
    if (!w || w.mode !== XMAS_MODE) return;
    const now = performance.now();
    const compact = W < 480;
    const reduced = isReducedMotion();
    const padX = Math.max(8, W * 0.02);

    // 1. Deep Arctic Midnight Backdrop + Subtle Winter Aurora (ZERO dark/military green!)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#090e22');
    bgGrad.addColorStop(0.58, '#111b3b');
    bgGrad.addColorStop(1, '#080c1b');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Soft Snowy Horizon Floor
    const floorY = H * 0.72;
    const floorGrad = ctx.createLinearGradient(0, floorY, 0, H);
    floorGrad.addColorStop(0, 'rgba(30, 58, 138, 0.24)');
    floorGrad.addColorStop(1, 'rgba(15, 23, 42, 0.85)');
    ctx.fillStyle = floorGrad;
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 0.94, W * 0.62, H * 0.26, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // 2. Animated Falling Snowflakes
    ctx.save();
    for (const fl of w.snowflakes) {
      if (!reduced) {
        fl.y += fl.vy;
        fl.x += fl.vx + Math.sin(now * 0.0012 + fl.phase) * 0.00035;
        if (fl.y > 1.02) { fl.y = -0.02; fl.x = (fl.x + 1.13) % 1; }
        if (fl.x < -0.02) fl.x = 1.02;
        if (fl.x > 1.02) fl.x = -0.02;
      }
      ctx.fillStyle = `rgba(240, 249, 255, ${fl.alpha})`;
      ctx.beginPath();
      ctx.arc(fl.x * W, fl.y * H, compact ? fl.r * 0.75 : fl.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Top Header Broadcast Banner + Latest Public Speech Card
    const topBarY = compact ? 5 : 8;
    const topBarH = compact ? 19 : 24;
    safeRoundRect(ctx, padX, topBarY, W - padX * 2, topBarH, 7);
    ctx.fillStyle = 'rgba(10, 15, 32, 0.90)';
    ctx.fill();
    ctx.strokeStyle = w.phase === 'WAITING_HUMAN' ? '#fde047' : 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = w.phase === 'WAITING_HUMAN' ? 1.6 : 1.0;
    ctx.stroke();

    ctx.font = `800 ${compact ? 8.2 : 10.6}px Inter, "PingFang SC", sans-serif`;
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const remCount = getUnopenedBoxes(w).length;
    ctx.fillText(w.statusBanner, padX + 9, topBarY + topBarH / 2 + 0.5, W - padX * 2 - (compact ? 68 : 112));

    const pillTxt = w.traceMode ? `📂Trace ${w.traceCursor}/${w.traceEvents.length}` : `🎁剩${remCount}盒 · 第${w.stepCount}步`;
    ctx.font = `800 ${compact ? 7.4 : 9.2}px "JetBrains Mono", "PingFang SC", sans-serif`;
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'right';
    ctx.fillText(pillTxt, W - padX - 8, topBarY + topBarH / 2 + 0.5);

    // Public Speech Subtitle Card beneath Top Bar
    const spY = topBarY + topBarH + (compact ? 3 : 5);
    const spH = compact ? 22 : 31;
    const spW = Math.min(W - padX * 2, compact ? W - 16 : W * 0.78);
    const spX = (W - spW) / 2;
    safeRoundRect(ctx, spX, spY, spW, spH, 8);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const ev = w.latestEvent || {};
    const speakerTag = ev.actorName ? `🎤 ${ev.actorName}` : '🎄 主持';
    ctx.font = `800 ${compact ? 7.4 : 9.6}px Inter, "PingFang SC", sans-serif`;
    ctx.fillStyle = '#fda4af';
    ctx.textAlign = 'left';
    ctx.fillText(speakerTag, spX + 9, spY + (compact ? 7.5 : 10));

    ctx.font = `600 ${compact ? 7.4 : 9.6}px Inter, "PingFang SC", sans-serif`;
    ctx.fillStyle = '#f8fafc';
    const spLines = safeWrapLines(ctx, ev.public_speech || '', spW - 18, 1);
    ctx.fillText(spLines[0] || '', spX + 9, spY + (compact ? 16.5 : 22.5), spW - 18);

    // 4. Center Glowing Crystalline Christmas Tree (positioned cleanly below purple OS cloud!)
    const treeBaseY = H * 0.815;
    const treeH = H * (compact ? 0.36 : 0.40);
    drawGlowingChristmasTree(ctx, W * 0.5, treeBaseY, treeH, now, compact);

    // 5. 6 Mystery Gift Boxes Around the Tree Base (Clickable when Human Turn!)
    const isHumanTurn = w.phase === 'WAITING_HUMAN' && w.activeSeat === 0;
    const boxHitboxes = [];
    w.boxes.forEach((box, idx) => {
      const bp = getNormalizedBoxPos(idx);
      const bx = bp.x * W;
      const by = bp.y * H;
      const bw = compact ? 19 : 28;
      const bh = compact ? 17 : 25;

      ctx.save();
      if (!box.opened) {
        const hoverPulse = isHumanTurn && !reduced ? (0.6 + 0.4 * Math.sin(now * 0.01 + idx)) : 0;
        if (isHumanTurn) {
          ctx.strokeStyle = `rgba(253, 224, 71, ${hoverPulse})`;
          ctx.lineWidth = 2.0;
          safeRoundRect(ctx, bx - bw / 2 - 3, by - bh / 2 - 3, bw + 6, bh + 6, 6);
          ctx.stroke();
        }
        safeRoundRect(ctx, bx - bw / 2, by - bh / 2, bw, bh, 4);
        ctx.fillStyle = idx % 2 === 0 ? '#be123c' : '#1d4ed8';
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Cross ribbon
        ctx.fillStyle = '#fde047';
        ctx.fillRect(bx - 2, by - bh / 2, 4, bh);
        ctx.fillRect(bx - bw / 2, by - 2, bw, 4);

        // Box letter badge
        ctx.font = `900 ${compact ? 7.5 : 9.5}px "JetBrains Mono", sans-serif`;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(box.slotCode, bx, by + bh / 2 + (compact ? 6.5 : 8.5));

        boxHitboxes.push({
          boxId: box.id,
          slotCode: box.slotCode,
          x: bx - bw * 0.75,
          y: by - bh * 0.75,
          w: bw * 1.5,
          h: bh * 1.8
        });
      } else {
        // Unwrapped subtle ghost outline on snow
        safeRoundRect(ctx, bx - bw / 2, by - bh / 2, bw, bh, 4);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.30)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.font = `700 ${compact ? 7 : 8.5}px "JetBrains Mono", sans-serif`;
        ctx.fillStyle = '#64748b';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('已拆', bx, by);
      }
      ctx.restore();
    });

    // 6. 6 Articulated Santa-Hat Stickmen + Held Gift Badges
    const stealableIds = isHumanTurn ? new Set(getStealableTargets(w, 0).map((t) => t.victimSeat)) : new Set();
    const stickScale = compact ? 0.54 : Math.max(0.84, Math.min(1.12, H / 420));
    const playerHitboxes = [];
    let focusHeadPos = null;
    const focusSeat = ev.actorSeat !== undefined && ev.actorSeat >= 0 ? ev.actorSeat : Math.max(0, w.activeSeat);

    w.players.forEach((p) => {
      const pp = getNormalizedPlayerPos(p.seat, compact);
      const gift = p.giftId ? w.giftsById[p.giftId] : null;
      const res = drawSantaStickman(ctx, {
        x: pp.x * W,
        y: pp.y * H,
        stageW: W,
        scale: stickScale,
        player: p,
        gift,
        isActive: p.seat === w.activeSeat || p.seat === focusSeat,
        isStealableTarget: stealableIds.has(p.seat),
        showOS: Boolean(state.xmasShowInnerOS),
        now,
        compact
      });
      playerHitboxes.push(res.hitbox);
      if (p.seat === focusSeat) focusHeadPos = res;
    });

    w.hitRegions = { boxes: boxHitboxes, players: playerHitboxes };

    // 7. Animated Parabolic Gift-Stealing / Unwrapping Arc! (Dynamically anchored to responsive positions)
    if (w.stealArc) {
      const arc = w.stealArc;
      const t = Math.min(1, (now - arc.startMs) / Math.max(1, arc.durationMs));
      let fxN = arc.fromX, fyN = arc.fromY, txN = arc.toX, tyN = arc.toY;
      if (typeof arc.fromSeat === 'number' && arc.fromSeat >= 0) {
        const fp = getNormalizedPlayerPos(arc.fromSeat, compact);
        fxN = fp.x + (arc.fromSeat < 3 ? 0.04 : -0.04);
        fyN = fp.y - 0.02;
      } else if (typeof arc.fromBoxIdx === 'number' && arc.fromBoxIdx >= 0) {
        const bp = getNormalizedBoxPos(arc.fromBoxIdx);
        fxN = bp.x; fyN = bp.y;
      }
      if (typeof arc.toSeat === 'number' && arc.toSeat >= 0) {
        const tp = getNormalizedPlayerPos(arc.toSeat, compact);
        txN = tp.x + (arc.toSeat < 3 ? 0.04 : -0.04);
        tyN = tp.y - 0.02;
      }
      const x0 = fxN * W, y0 = fyN * H;
      const x2 = txN * W, y2 = tyN * H;
      const bothLeft = x0 < W * 0.45 && x2 < W * 0.45;
      const bothRight = x0 > W * 0.55 && x2 > W * 0.55;
      let ctrlX = (x0 + x2) * 0.5;
      let ctrlY = Math.min(y0, y2) - H * (arc.isSteal ? (compact ? 0.20 : 0.26) : 0.16);
      if (bothLeft) {
        ctrlX = Math.max(x0, x2) + W * 0.24;
        ctrlY = (y0 + y2) * 0.5 - H * 0.10;
      } else if (bothRight) {
        ctrlX = Math.min(x0, x2) - W * 0.24;
        ctrlY = (y0 + y2) * 0.5 - H * 0.10;
      }
      ctrlY = Math.max(compact ? H * 0.30 : H * 0.18, ctrlY);

      ctx.save();
      // Glowing trajectory arc curve
      ctx.strokeStyle = arc.isSteal ? 'rgba(253, 224, 71, 0.85)' : 'rgba(56, 189, 248, 0.78)';
      ctx.lineWidth = compact ? 2.0 : 3.0;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(ctrlX, ctrlY, x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Moving parabolic gift projectile along Bezier at parameter t
      const inv = 1 - t;
      const px = inv * inv * x0 + 2 * inv * t * ctrlX + t * t * x2;
      const py = inv * inv * y0 + 2 * inv * t * ctrlY + t * t * y2;
      const gObj = w.giftsById[arc.giftId];

      // Stardust glow behind flying gift
      const glow = ctx.createRadialGradient(px, py, 2, px, py, compact ? 16 : 24);
      glow.addColorStop(0, arc.isSteal ? 'rgba(244, 63, 94, 0.85)' : 'rgba(253, 224, 71, 0.85)');
      glow.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, compact ? 16 : 24, 0, Math.PI * 2);
      ctx.fill();

      // Spinning gift box icon badge
      ctx.translate(px, py);
      ctx.rotate(t * Math.PI * 2);
      safeRoundRect(ctx, -(compact ? 11 : 15), -(compact ? 11 : 15), compact ? 22 : 30, compact ? 22 : 30, 6);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.font = `${compact ? 12 : 16}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(gObj ? gObj.emoji : '🎁', 0, 1);
      ctx.restore();

      if (t >= 1 && now > arc.startMs + arc.durationMs + 450) {
        w.stealArc = null;
      }
    }

    // 8. Particle Sparkles
    for (let i = w.sparkles.length - 1; i >= 0; i--) {
      const sp = w.sparkles[i];
      sp.x += sp.vx;
      sp.y += sp.vy;
      sp.vy += 0.00018;
      sp.life -= 0.032;
      if (sp.life <= 0) { w.sparkles.splice(i, 1); continue; }
      ctx.save();
      ctx.globalAlpha = sp.life;
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x * W, sp.y * H, sp.r * sp.life, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 9. Floating Impact Popups (`⚡ 截胡成功!` / `😱 被抢走了!`) — Zero overlap on both desktop and compact mobile!
    for (let i = w.impactPopups.length - 1; i >= 0; i--) {
      const pop = w.impactPopups[i];
      const age = (now - pop.startMs) / pop.durationMs;
      if (age >= 1) { w.impactPopups.splice(i, 1); continue; }
      if (compact && !pop.isPrimary) continue; // Keep compact mobile ultra-clean with 1 crisp centered impact badge!
      const py = compact ? (spY + spH + 44 - age * 5) : (pop.y * H - age * 18);
      ctx.save();
      ctx.globalAlpha = Math.min(1, (1 - age) * 2.0);
      ctx.font = `900 ${compact ? 8.2 : 10.6}px Inter, "PingFang SC", sans-serif`;
      const tw = Math.min(W - 24, ctx.measureText(pop.text).width + 14);
      const cxPop = compact ? (W * 0.5) : (pop.x * W);
      const bx = Math.max(8, Math.min(W - tw - 8, cxPop - tw / 2));
      safeRoundRect(ctx, bx, py - 8.5, tw, 17, 8.5);
      ctx.fillStyle = 'rgba(9, 12, 24, 0.94)';
      ctx.fill();
      ctx.strokeStyle = pop.color;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = pop.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pop.text, bx + tw / 2, py + 0.5, tw - 8);
      ctx.restore();
    }

    // 10. Fluffy Purple Comic Brain-OS Cloud (Toggleable! Positioned cleanly above all stickmen & tree star!)
    if (state.xmasShowInnerOS && ev.inner_os && focusHeadPos) {
      const cloudW = compact ? Math.min(W * 0.66, 238) : Math.min(W * 0.40, 286);
      const cloudH = compact ? 26 : 37;
      const cloudCX = W * 0.5;
      const cloudCY = spY + spH + (compact ? 17 : 24);
      drawPurpleComicCloudXmas(
        ctx,
        cloudCX,
        cloudCY,
        cloudW,
        cloudH,
        focusHeadPos.headX,
        focusHeadPos.headY,
        compact
      );
      const osFont = compact ? 7.2 : 9.0;
      ctx.font = `700 ${osFont}px Inter, "PingFang SC", sans-serif`;
      ctx.fillStyle = '#f5d0fe';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const osLines = safeWrapLines(ctx, `💭[脑内OS] ${ev.inner_os}`, cloudW - 18, 2);
      osLines.forEach((ln, li) => {
        const yOff = osLines.length > 1 ? (li === 0 ? -osFont * 0.62 : osFont * 0.62) : 0;
        ctx.fillText(ln, cloudCX - cloudW / 2 + 9, cloudCY + yOff);
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 8. Thumbnail Renderer (16:10 Portal Preview — ZERO Dark/Military Green!)
  // ---------------------------------------------------------------------------
  function drawXmasThumbCanvas() {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 200;
    const g = c.getContext('2d');
    if (!g) return '';
    const W = 320, H = 200;

    // Arctic midnight gradient
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0a1026');
    bg.addColorStop(1, '#142048');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // Snowflakes
    g.fillStyle = 'rgba(240, 249, 255, 0.72)';
    for (let i = 0; i < 24; i++) {
      const sx = ((i * 53 + 17) % 308) + 6;
      const sy = ((i * 37 + 11) % 184) + 6;
      g.beginPath();
      g.arc(sx, sy, (i % 3) * 0.6 + 1.0, 0, Math.PI * 2);
      g.fill();
    }

    // Crystal cyan Christmas tree in center
    drawGlowingChristmasTree(g, 160, 152, 108, 1200, true);

    // Parabolic steal arc over tree
    g.strokeStyle = '#fde047';
    g.lineWidth = 2.2;
    g.setLineDash([5, 3]);
    g.beginPath();
    g.moveTo(64, 124);
    g.quadraticCurveTo(160, 22, 256, 124);
    g.stroke();
    g.setLineDash([]);

    // Left & Right Santa-Hat Stickmen silhouettes
    [
      { x: 54, y: 146, col: '#f43f5e', lbl: 'Qwen4-Max' },
      { x: 266, y: 146, col: '#38bdf8', lbl: 'DeepSeek-V4.1' }
    ].forEach((s) => {
      g.strokeStyle = '#f8fafc';
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(s.x, s.y - 18); g.lineTo(s.x, s.y - 4);
      g.moveTo(s.x, s.y - 4); g.lineTo(s.x - 6, s.y + 8);
      g.moveTo(s.x, s.y - 4); g.lineTo(s.x + 6, s.y + 8);
      g.moveTo(s.x, s.y - 14); g.lineTo(s.x + (s.x < 160 ? 11 : -11), s.y - 22);
      g.stroke();
      g.fillStyle = '#0f172a';
      g.strokeStyle = s.col;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(s.x, s.y - 26, 7.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      // Santa hat
      g.fillStyle = '#e11d48';
      g.beginPath();
      g.moveTo(s.x - 7, s.y - 30);
      g.lineTo(s.x, s.y - 42);
      g.lineTo(s.x + 7, s.y - 30);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffffff';
      g.fillRect(s.x - 7.5, s.y - 31.5, 15, 3);
      g.fillStyle = 'rgba(9,12,24,0.92)';
      g.fillRect(s.x - 38, s.y + 12, 76, 15);
      g.strokeStyle = s.col;
      g.lineWidth = 1.1;
      g.strokeRect(s.x - 38, s.y + 12, 76, 15);
      g.fillStyle = '#f8fafc';
      g.font = '800 8.5px "JetBrains Mono", sans-serif';
      g.textAlign = 'center';
      g.fillText(s.lbl, s.x, s.y + 22);
    });

    // Purple OS cloud top-center
    drawPurpleComicCloudXmas(g, 160, 26, 174, 24, 252, 92, true);
    g.fillStyle = '#f5d0fe';
    g.font = '800 8.5px "PingFang SC", sans-serif';
    g.textAlign = 'center';
    g.fillText('💭[脑内OS] 10天年假我先截胡!', 160, 29);

    // Bottom title ribbon
    g.fillStyle = 'rgba(9, 12, 24, 0.85)';
    g.fillRect(0, 176, W, 24);
    g.fillStyle = '#fde047';
    g.font = '900 10.5px "PingFang SC", sans-serif';
    g.textAlign = 'center';
    g.fillText('🎄 圣诞偷礼盲盒大战 · 6大模型抢礼物', 160, 191);
    return c.toDataURL('image/png');
  }

  // ---------------------------------------------------------------------------
  // 9. Battle Report JSON Exporter
  // ---------------------------------------------------------------------------
  function buildXmasReportPayload() {
    const w = state.world;
    if (!w || w.mode !== XMAS_MODE) return null;
    return {
      schema: 'motionarena.xmas_white_elephant.report.v1',
      exportedAt: new Date().toISOString(),
      gameMode: XMAS_MODE,
      seed: w.seed,
      phase: w.phase,
      stepCount: w.stepCount,
      humanJoined: Boolean(state.xmasHumanJoined),
      traceSource: w.traceSource || 'built-in-deterministic-simulation',
      officialModels: XMAS_CONTESTANTS.map((c) => c.officialName),
      players: w.players.map((p) => {
        const g = p.giftId ? w.giftsById[p.giftId] : null;
        return {
          seat: p.seat + 1,
          officialModel: p.officialName,
          displayLabel: p.displayLabel,
          isHuman: Boolean(p.isHuman),
          heldGift: g ? { id: g.id, name: g.name, shortName: g.shortName, value: g.value, stealCount: g.stealCount, locked: g.locked } : null,
          stealsDone: p.stealsDone,
          stolenCount: p.stolenCount,
          lastPublicSpeech: p.lastSpeech,
          lastInnerOS: p.lastOS
        };
      }),
      mysteryBoxes: w.boxes.map((b) => ({
        slotCode: b.slotCode,
        id: b.id,
        name: b.name,
        value: b.value,
        opened: b.opened,
        stealCount: b.stealCount,
        locked: b.locked,
        ownerSeat: b.ownerSeat >= 0 ? b.ownerSeat + 1 : null
      })),
      eventChronicle: [...w.eventLog].reverse()
    };
  }

  function exportXmasBattleReportJson() {
    const payload = buildXmasReportPayload();
    if (!payload) return null;
    window.__lastXmasExportedReport = payload;
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `xmas_white_elephant_report_seed${payload.seed}_${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (_) {}
    if (typeof showToast === 'function') showToast('📥 已导出《🎄 圣诞偷礼盲盒大战》完整战报 JSON！');
    return payload;
  }

  // ---------------------------------------------------------------------------
  // 10. Interactive Bottom Control HUD (Compact, Accessible, Zero-Overflow)
  // ---------------------------------------------------------------------------
  function renderXmasBottomHud() {
    const hud = document.getElementById('bespokeBottomHud');
    const w = state.world;
    if (!hud || !w || w.mode !== XMAS_MODE) return;

    const isHumanTurn = w.phase === 'WAITING_HUMAN' && w.activeSeat === 0;
    const unopened = getUnopenedBoxes(w);
    const stealTargets = isHumanTurn ? getStealableTargets(w, 0) : [];
    const autoOn = Boolean(state.running && state.xmasAutoDemo);

    let humanActionHtml = '';
    if (isHumanTurn) {
      const boxBtns = w.inRevengeRound
        ? ''
        : unopened.map((b) => `<button type="button" data-xmas-open="${b.id}" class="xmas-hud-btn px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold">🎁 拆${b.boxLabel}</button>`).join('');
      const stealBtns = stealTargets.map((t) => `<button type="button" data-xmas-steal="${t.victimSeat}" class="xmas-hud-btn px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold">⚡ 抢 ${t.victim.officialName} 的 ${t.gift.emoji}${t.gift.shortName}(${t.gift.value})</button>`).join('');
      const keepBtn = w.inRevengeRound
        ? `<button type="button" data-xmas-keep="1" class="xmas-hud-btn px-2.5 py-1.5 rounded-lg bg-zinc-700 hover:bg-zinc-600 text-white text-[11px] font-bold">✋ 保留当前礼物</button>`
        : '';
      humanActionHtml = `
        <div id="xmasHumanActionBar" class="p-2 rounded-xl bg-amber-500/10 border border-amber-400/50 space-y-1.5">
          <div class="text-[11px] font-extrabold text-amber-300">🎅 轮到你（1号位）决策：直接点击舞台盲盒/对手，或点下方动作键</div>
          <div class="flex flex-wrap items-center gap-1.5">${boxBtns}${stealBtns}${keepBtn}</div>
        </div>`;
    }

    const standingsHtml = w.players.map((p) => {
      const g = p.giftId ? w.giftsById[p.giftId] : null;
      const isAct = p.seat === w.activeSeat;
      const isChamp = w.phase === 'FINISHED' && p.seat === w.winnerSeat;
      return `
        <div class="p-2 rounded-lg bg-zinc-950/95 border ${isChamp ? 'border-amber-400' : (isAct ? 'border-sky-400' : 'border-zinc-800')} min-w-0">
          <div class="flex items-center justify-between gap-1 text-[10.5px] font-bold">
            <span class="truncate" style="color:${p.color}">${isChamp ? '👑 ' : ''}${p.displayLabel}</span>
            <span class="font-mono-code text-amber-300 shrink-0">${g ? `${g.value}分` : '--'}</span>
          </div>
          <div class="text-[10px] text-zinc-200 truncate mt-0.5">${g ? `${g.emoji} ${g.shortName}` : '⏳ 等待拆盒'}</div>
          <div class="text-[9.5px] font-mono-code text-zinc-400 truncate mt-0.5">${g ? (g.locked ? '🔒 2次已锁' : `⚡被抢 ${g.stealCount}/2`) : (p.isHuman ? '人类接管中' : '观望中')}</div>
        </div>`;
    }).join('');

    const recentLogs = w.eventLog.slice(0, 3).map((ev) => `
      <div class="text-[10.5px] px-2 py-1 rounded bg-zinc-950/80 border border-zinc-800/80 flex flex-wrap items-center justify-between gap-1">
        <span class="text-zinc-100 font-semibold truncate"><b class="text-amber-300">#${ev.step}</b> ${ev.actorName} ${ev.action === 'STEAL' ? `⚡抢走 ${ev.victimName} 的` : (ev.action === 'OPEN' ? '🎁拆出' : '✋保留')} ${ev.giftName}</span>
        ${state.xmasShowInnerOS ? `<span class="text-purple-300 truncate max-w-full">💭 ${ev.inner_os}</span>` : ''}
      </div>`).join('');

    hud.innerHTML = `
      <div id="xmasInteractiveHud" class="space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-1.5">
          <div class="flex flex-wrap items-center gap-1.5">
            <button id="btnXmasJoinHuman" type="button" class="xmas-hud-btn min-h-[36px] px-3 py-1.5 rounded-lg ${state.xmasHumanJoined ? 'bg-amber-400 text-zinc-950 font-black' : 'bg-rose-600 hover:bg-rose-500 text-white font-black'} text-[11px]">
              ${state.xmasHumanJoined ? '🤖 退出接管切回全AI' : '🎅 我来加入抢礼物'}
            </button>
            <button id="btnXmasNextStep" type="button" class="xmas-hud-btn min-h-[36px] px-2.5 py-1.5 rounded-lg pro-btn-primary text-[11px] font-bold">⏭️ 下一轮</button>
            <button id="btnXmasAutoDemo" type="button" class="xmas-hud-btn min-h-[36px] px-2.5 py-1.5 rounded-lg pro-btn-secondary text-[11px] font-bold">${autoOn ? '⏸️ 暂停演示' : '▶️ 自动演示'}</button>
            <button id="btnXmasToggleOS" type="button" class="xmas-hud-btn min-h-[36px] px-2.5 py-1.5 rounded-lg ${state.xmasShowInnerOS ? 'bg-purple-700/80 hover:bg-purple-600 text-purple-50' : 'pro-btn-secondary'} text-[11px] font-bold">
              ${state.xmasShowInnerOS ? '💭 切换脑内OS: 开' : '💭 切换脑内OS: 关'}
            </button>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button id="btnXmasLoadTrace" type="button" class="xmas-hud-btn min-h-[36px] px-2.5 py-1.5 rounded-lg pro-btn-secondary text-[11px] font-semibold">📂 载入实测Trace</button>
            <button id="btnXmasNewMatch" type="button" class="xmas-hud-btn min-h-[36px] px-2.5 py-1.5 rounded-lg pro-btn-secondary text-[11px] font-semibold">🔄 新一局</button>
            <button id="btnXmasExportJson" type="button" class="xmas-hud-btn min-h-[36px] px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold">📥 导出战报 JSON</button>
          </div>
        </div>
        ${humanActionHtml}
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5" id="xmasStandingsGrid">${standingsHtml}</div>
        ${recentLogs ? `<div class="space-y-1" id="xmasRecentLogStrip">${recentLogs}</div>` : ''}
      </div>`;

    // Bind Controls
    const bJoin = document.getElementById('btnXmasJoinHuman');
    if (bJoin) {
      bJoin.onclick = () => {
        xmasToggleHumanJoin(!state.xmasHumanJoined);
      };
    }

    const bNext = document.getElementById('btnXmasNextStep');
    if (bNext) {
      bNext.onclick = () => {
        xmasAdvanceOneStep();
      };
    }

    const bAuto = document.getElementById('btnXmasAutoDemo');
    if (bAuto) {
      bAuto.onclick = () => {
        xmasToggleAutoDemo(!state.xmasAutoDemo);
      };
    }

    const bOs = document.getElementById('btnXmasToggleOS');
    if (bOs) {
      bOs.onclick = () => {
        state.xmasShowInnerOS = !state.xmasShowInnerOS;
        renderXmasBottomHud();
        drawArena();
      };
    }

    const bTrace = document.getElementById('btnXmasLoadTrace');
    if (bTrace) {
      bTrace.onclick = () => {
        loadXmasTraceFromUrl(TRACE_DEFAULT_URL);
      };
    }

    const bNew = document.getElementById('btnXmasNewMatch');
    if (bNew) {
      bNew.onclick = () => {
        state.xmasSeed = (state.xmasSeed || 20261225) + 1;
        stopLoop();
        state.xmasAutoDemo = false;
        resetMatch(false);
        renderXmasBottomHud();
        drawArena();
        if (typeof showToast === 'function') showToast(`🔄 已重新洗牌盲盒（Seed #${state.xmasSeed}）！`);
      };
    }

    const bExp = document.getElementById('btnXmasExportJson');
    if (bExp) {
      bExp.onclick = () => exportXmasBattleReportJson();
    }

    // Bind Human Action Buttons
    hud.querySelectorAll('[data-xmas-open]').forEach((btn) => {
      btn.onclick = () => xmasHumanPerformAction('OPEN', btn.dataset.xmasOpen);
    });
    hud.querySelectorAll('[data-xmas-steal]').forEach((btn) => {
      btn.onclick = () => xmasHumanPerformAction('STEAL', Number(btn.dataset.xmasSteal));
    });
    hud.querySelectorAll('[data-xmas-keep]').forEach((btn) => {
      btn.onclick = () => xmasHumanPerformAction('KEEP', null);
    });
  }

  // ---------------------------------------------------------------------------
  // 11. Interactive Action Helpers (Public + SDK)
  // ---------------------------------------------------------------------------
  function openXmasWhiteElephantMode(scrollStage = false) {
    if (typeof switchTab === 'function' && state.activeTab !== 'arena') {
      switchTab('arena');
    }
    selectGameFromMatrix(xmasGameIdx, scrollStage);
    stopLoop();
    state.xmasAutoDemo = false;
    renderXmasBottomHud();
    drawArena();
    return { ok: true, gameIdx: xmasGameIdx, mode: XMAS_MODE };
  }

  function xmasToggleHumanJoin(enable) {
    state.xmasHumanJoined = Boolean(enable);
    state.matchHumanTainted = state.xmasHumanJoined;
    stopLoop();
    state.xmasAutoDemo = false;
    resetMatch(false);
    renderXmasBottomHud();
    drawArena();
    if (typeof showToast === 'function') {
      showToast(state.xmasHumanJoined
        ? '🎅 你已加入 1 号位！点击圣诞树下盲盒或下方按钮开始抢礼物！'
        : '🤖 已切回 6 大官方模型全 AI 偷礼观战模式！');
    }
    return { ok: true, humanJoined: state.xmasHumanJoined, phase: state.world.phase };
  }

  function xmasHumanPerformAction(action, targetId) {
    const w = state.world;
    if (!w || w.mode !== XMAS_MODE) return { ok: false, reason: 'not_in_xmas_mode' };
    if (w.phase !== 'WAITING_HUMAN' || w.activeSeat !== 0) {
      if (typeof showToast === 'function') showToast('⏳ 当前不是你的回合，请点「下一轮」或「自动演示」看 AI 行动！');
      return { ok: false, reason: 'not_human_turn' };
    }
    const res = applyXmasAction(w, 0, action, targetId, null, false);
    renderXmasBottomHud();
    if (typeof renderSlotCards === 'function') renderSlotCards();
    if (typeof updateTickBadge === 'function') updateTickBadge();
    drawArena();
    if (res.done && typeof showWinnerOverlay === 'function') {
      showWinnerOverlay(res.winner);
    }
    return { ok: true, ...res };
  }

  function xmasAdvanceOneStep() {
    const w = state.world;
    if (!w || w.mode !== XMAS_MODE) return { ok: false };
    stopLoop();
    state.xmasAutoDemo = false;
    if (w.phase === 'FINISHED') {
      state.xmasSeed = (state.xmasSeed || 20261225) + 1;
      resetMatch(false);
      renderXmasBottomHud();
      drawArena();
      return { ok: true, restarted: true };
    }
    if (w.phase === 'WAITING_HUMAN') {
      // Allow clicking "下一轮" to even let AI auto-pick for human if human wants quick preview
      const autoMove = decideAiMove(w, 0);
      return xmasHumanPerformAction(autoMove.action, autoMove.targetId);
    }
    state.tick++;
    const res = stepXmasWhiteElephant(false);
    renderXmasBottomHud();
    if (typeof renderSlotCards === 'function') renderSlotCards();
    if (typeof updateTickBadge === 'function') updateTickBadge();
    drawArena();
    if (res.done && typeof showWinnerOverlay === 'function') {
      showWinnerOverlay(res.winner);
    }
    return { ok: true, ...res };
  }

  function xmasToggleAutoDemo(enable) {
    const w = state.world;
    if (!w || w.mode !== XMAS_MODE) return { ok: false };
    state.xmasAutoDemo = Boolean(enable);
    if (state.xmasAutoDemo) {
      if (w.phase === 'FINISHED') {
        state.xmasSeed = (state.xmasSeed || 20261225) + 1;
        resetMatch(false);
      }
      if (state.world.phase === 'WAITING_HUMAN') {
        if (typeof showToast === 'function') showToast('🎅 当前轮到你决策！完成拆盒/抢礼后将自动演示后续回合');
        state.xmasAutoDemo = false;
        renderXmasBottomHud();
        return { ok: true, autoDemo: false, waitingHuman: true };
      }
      startLoop();
    } else {
      stopLoop();
    }
    renderXmasBottomHud();
    return { ok: true, autoDemo: state.xmasAutoDemo };
  }

  // ---------------------------------------------------------------------------
  // 12. Non-Invasive Hook Wrappers (Strictly Guarded for `xmas_white_elephant`)
  // ---------------------------------------------------------------------------
  const _origGetGameToolsList = getGameToolsList;
  window.getGameToolsList = getGameToolsList = function (g) {
    if (g && g.cfg && g.cfg.mode === XMAS_MODE) return GAME_TOOL_MANIFESTS[XMAS_MODE];
    return _origGetGameToolsList(g);
  };

  const _origGetActiveAllowedTools = getActiveAllowedTools;
  window.getActiveAllowedTools = getActiveAllowedTools = function () {
    const g = curGame();
    if (g && g.cfg && g.cfg.mode === XMAS_MODE) return GAME_TOOL_MANIFESTS[XMAS_MODE];
    return _origGetActiveAllowedTools();
  };

  const _origGetGamePreviewThumbURL = getGamePreviewThumbURL;
  window.getGamePreviewThumbURL = getGamePreviewThumbURL = function (game) {
    if (game && game.cfg && game.cfg.mode === XMAS_MODE) {
      if (GAME_THUMB_CACHE.has(game.id)) return GAME_THUMB_CACHE.get(game.id);
      const url = drawXmasThumbCanvas();
      GAME_THUMB_CACHE.set(game.id, url);
      return url;
    }
    return _origGetGamePreviewThumbURL(game);
  };

  const _origInitSocial = initSocial;
  window.initSocial = initSocial = function (cfg) {
    if (cfg && cfg.mode === XMAS_MODE) {
      initXmasWhiteElephant(cfg);
      return;
    }
    _origInitSocial(cfg);
  };

  const _origStepSocial = stepSocial;
  window.stepSocial = stepSocial = function (headless) {
    if (state.world && state.world.mode === XMAS_MODE) {
      return stepXmasWhiteElephant(headless);
    }
    return _origStepSocial(headless);
  };

  const _origDrawSocialWorld = drawSocialWorld;
  window.drawSocialWorld = drawSocialWorld = function (size) {
    if (state.world && state.world.mode === XMAS_MODE) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const hPx = (canvas.height / dpr) || Math.floor(size * 9 / 16);
      drawXmasWhiteElephantWorld(size, hPx);
      return;
    }
    _origDrawSocialWorld(size);
  };

  const _origApplyBespokeTheme = applyBespokeTheme;
  window.applyBespokeTheme = applyBespokeTheme = function () {
    const cWrapPre = document.getElementById('canvasWrapper');
    if (cWrapPre) cWrapPre.style.aspectRatio = '';
    _origApplyBespokeTheme();
    const g = curGame();
    if (!g || !g.cfg || g.cfg.mode !== XMAS_MODE) return;
    const badgeEl = document.getElementById('stageBadgeLine');
    if (badgeEl) badgeEl.textContent = `ENV #${g.num} · CHRISTMAS WHITE ELEPHANT ARENA · 6大模型圣诞偷礼盲盒博弈`;
    const topOv = document.getElementById('topStageOverlayRow');
    if (topOv) topOv.style.display = 'none';
    const cWrap = document.getElementById('canvasWrapper');
    if (cWrap) {
      cWrap.classList.remove('aspect-square');
      cWrap.classList.add('aspect-video');
      const wrapW = cWrap.getBoundingClientRect().width || window.innerWidth;
      cWrap.style.aspectRatio = wrapW < 480 ? '4 / 3' : '16 / 9';
    }
    const archEl = document.getElementById('portalEngineArchBadge');
    if (archEl) archEl.textContent = '圣诞偷礼舞台·60Hz';
  };

  const _origResizeCanvas = resizeCanvas;
  window.resizeCanvas = resizeCanvas = function () {
    const g = typeof curGame === 'function' ? curGame() : null;
    if (g && g.cfg && g.cfg.mode === XMAS_MODE) {
      const wrap = document.getElementById('canvasWrapper');
      if (!wrap || !canvas || !ctx) return;
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(280, Math.floor(rect.width));
      const isCompact = w < 480;
      wrap.style.aspectRatio = isCompact ? '4 / 3' : '16 / 9';
      const h = isCompact ? Math.max(220, Math.floor((w * 3) / 4)) : Math.max(200, Math.floor((w * 9) / 16));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      let changed = false;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        changed = true;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (changed && !state._inDrawArena && typeof drawArena === 'function') {
        state._inDrawArena = true;
        try { drawArena(); } finally { state._inDrawArena = false; }
      }
      return;
    }
    _origResizeCanvas();
  };

  // Synchronous ResizeObserver on #canvasWrapper guarantees instant canvas_sync_redraw across all modes!
  if (typeof ResizeObserver !== 'undefined') {
    const wrapEl = document.getElementById('canvasWrapper');
    if (wrapEl && !wrapEl.__xmasResizeObserved) {
      wrapEl.__xmasResizeObserved = true;
      const ro = new ResizeObserver(() => {
        resizeCanvas();
        if (!state._inDrawArena && typeof drawArena === 'function' && state.agents && state.agents.length) {
          state._inDrawArena = true;
          try { drawArena(); } finally { state._inDrawArena = false; }
        }
      });
      ro.observe(wrapEl);
    }
  }

  const _origRenderBespokeBottomHud = renderBespokeBottomHud;
  window.renderBespokeBottomHud = renderBespokeBottomHud = function () {
    const g = typeof curGame === 'function' ? curGame() : null;
    if (g && g.cfg && g.cfg.mode === XMAS_MODE && state.world && state.world.mode === XMAS_MODE) {
      renderXmasBottomHud();
      return;
    }
    _origRenderBespokeBottomHud();
  };

  const _origSyncPortalPlayBoxGuide = typeof syncPortalPlayBoxGuide === 'function' ? syncPortalPlayBoxGuide : null;
  if (_origSyncPortalPlayBoxGuide) {
    window.syncPortalPlayBoxGuide = syncPortalPlayBoxGuide = function () {
      _origSyncPortalPlayBoxGuide();
      const g = curGame();
      if (!g || !g.cfg || g.cfg.mode !== XMAS_MODE) return;
      const kcBox = document.getElementById('portalKeycapsBox');
      const objBox = document.getElementById('portalObjectiveBox');
      if (kcBox && objBox) {
        const keys = [
          ['🎅 我来加入抢礼物', '亲自接管 1 号位与 5 大官方 AI 模型抢圣诞盲盒'],
          ['点击盲盒 / 对手', '轮到你时直接在画布点击拆箱或抛物线截胡'],
          ['⏭️ 下一轮 / 自动演示', '逐步推演每轮抢礼链条或一键自动观看全场'],
          ['💭 切换脑内OS', '开关火柴人头顶紫色漫画脑内独白云'],
          ['📥 导出战报 JSON', '导出完整礼物归属、抢礼链条与官方模型战报']
        ];
        kcBox.innerHTML = keys.map(([k, d]) => `<span class="inline-flex items-center"><span class="keycap-badge">${k}</span><span>${d}</span></span>`).join('');
        objBox.textContent = '经典圣诞白象偷礼（White Elephant）博弈！6 大模型轮流拆盲盒或截胡已开出的高价值礼物（每件礼物最多被抢 2 次自动黄金上锁），第 7 轮 1 号位触发终极复仇换礼！';
      }
    };
  }

  const _origShowWinnerOverlay = showWinnerOverlay;
  window.showWinnerOverlay = showWinnerOverlay = function (winner) {
    const w = state.world;
    if (w && w.mode === XMAS_MODE) {
      const champ = w.players[w.winnerSeat] || w.players[0];
      const champGift = champ && champ.giftId ? w.giftsById[champ.giftId] : null;
      const unlucky = w.players[w.unluckiestSeat] || w.players[w.players.length - 1];
      const unluckyGift = unlucky && unlucky.giftId ? w.giftsById[unlucky.giftId] : null;
      const m = getModel(champ.modelId) || MODELS[0];
      const avBox = document.getElementById('winnerAvatarBox');
      if (avBox && typeof getModelAvatarSVG === 'function') avBox.innerHTML = getModelAvatarSVG(m, 54);
      const tEl = document.getElementById('winnerTitle');
      if (tEl) tEl.textContent = `🎄 圣诞欧皇：${champ.displayLabel}（${champGift ? champGift.emoji + champGift.shortName : ''} · ${champGift ? champGift.value : 0}分）`;
      const sEl = document.getElementById('winnerSubtitle');
      if (sEl) sEl.textContent = `全剧终（共 ${w.stepCount} 步）｜ 圣诞非酋：${unlucky.displayLabel} 喜提 ${unluckyGift ? unluckyGift.emoji + unluckyGift.shortName : ''}`;
      const ov = document.getElementById('winnerOverlay');
      if (ov) ov.classList.remove('hidden');
      return;
    }
    _origShowWinnerOverlay(winner);
  };

  // Capture-phase Canvas click handler for clicking Mystery Boxes & Stealable Rivals directly
  if (typeof canvas !== 'undefined' && canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      const g = typeof curGame === 'function' ? curGame() : null;
      const w = state.world;
      if (!g || !g.cfg || g.cfg.mode !== XMAS_MODE || !w || w.mode !== XMAS_MODE || state.batchRunning) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const hit = (r) => r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
      const hr = w.hitRegions || {};

      if (w.phase === 'WAITING_HUMAN' && w.activeSeat === 0) {
        if (!w.inRevengeRound && Array.isArray(hr.boxes)) {
          for (const bh of hr.boxes) {
            if (hit(bh)) {
              e.stopImmediatePropagation();
              e.preventDefault();
              xmasHumanPerformAction('OPEN', bh.boxId);
              return;
            }
          }
        }
        if (Array.isArray(hr.players)) {
          const stealable = new Set(getStealableTargets(w, 0).map((t) => t.victimSeat));
          for (const ph of hr.players) {
            if (stealable.has(ph.seat) && hit(ph)) {
              e.stopImmediatePropagation();
              e.preventDefault();
              xmasHumanPerformAction('STEAL', ph.seat);
              return;
            }
          }
        }
      } else {
        // Clicking canvas during AI觀战 triggers crisp one-step advance if paused!
        e.stopImmediatePropagation();
        e.preventDefault();
        if (!state.running && w.phase !== 'FINISHED') {
          xmasAdvanceOneStep();
        }
      }
    }, true);
  }

  // ---------------------------------------------------------------------------
  // 13. Expose Clean SDK Methods on `window.MotionArena` & Refresh Portal Matrix
  // ---------------------------------------------------------------------------
  if (window.MotionArena) {
    window.MotionArena.openXmasWhiteElephant = openXmasWhiteElephantMode;
    window.MotionArena.xmasNextStep = xmasAdvanceOneStep;
    window.MotionArena.xmasJoinHuman = xmasToggleHumanJoin;
    window.MotionArena.xmasHumanAct = xmasHumanPerformAction;
    window.MotionArena.xmasToggleOS = (val) => {
      state.xmasShowInnerOS = val === undefined ? !state.xmasShowInnerOS : Boolean(val);
      renderXmasBottomHud();
      drawArena();
      return { ok: true, showInnerOS: state.xmasShowInnerOS };
    };
    window.MotionArena.xmasToggleAutoDemo = xmasToggleAutoDemo;
    window.MotionArena.xmasExportReportJson = exportXmasBattleReportJson;
    window.MotionArena.loadXmasTrace = loadXmasTraceFromUrl;
  }

  // Defer refresh until after window.onload finishes initial render
  function finalizeAddonMount() {
    injectXmasHotTag();
    GAME_THUMB_CACHE.delete(`g${String(xmasGameIdx + 1).padStart(3, '0')}`);
    if (typeof renderHomeGameMatrix === 'function') renderHomeGameMatrix();
    if (typeof renderPortalHotSidebar === 'function') renderPortalHotSidebar();
  }

  if (document.readyState === 'complete') {
    setTimeout(finalizeAddonMount, 40);
  } else {
    window.addEventListener('load', () => setTimeout(finalizeAddonMount, 60));
  }
})();
