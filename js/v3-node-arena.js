/* MotionArena v3 · S2 Node Authoritative Arena Workbench (Classic IIFE, zero build, file:// safe) */
(function (global) {
  'use strict';

  var VERSION = '3.0.0';
  var STYLE_ID = 'ma-v3-node-arena-styles';
  var THEME_KEY = 'ma_v3_theme';
  var MAX_ROOM_BYTES = 5 * 1024 * 1024;
  var DEFAULT_ACTORS = ['Qwen4-Max', 'DeepSeek-V4.1-Flash', 'Gemini-4-Neon', 'GLM-5.4', 'Qwen4-Max', 'DeepSeek-V4.1-Flash'];

  /* Neutral + steel + amber + crimson + plum + sand palette. Zero dark/military/olive green. */
  var SEAT_COLORS_LIGHT = ['#191C1D', '#3B6E8C', '#9A6324', '#A33131', '#6E4B78', '#5C646B', '#4B5F8A', '#8A5344', '#665B7A', '#7D6949'];
  var SEAT_COLORS_DARK  = ['#F2F4F5', '#74ACC9', '#DFA35C', '#E07575', '#B98FC4', '#A3ACB5', '#8DA3D1', '#C98A7A', '#AE9EC7', '#C9B189'];

  var ZUMA_COLORS = ['#3B6E8C', '#C27D2E', '#B83B3B', '#7A4E7A', '#5C646B', '#B89B5E'];
  var ZUMA_LABELS = ['钢蓝', '琥珀', '赤红', '梅紫', '石板', '沙金'];

  var GOOD_COLORS = {
    tea: '#A66538',
    silk: '#9E4B6C',
    porcelain: '#3B6E8C',
    jade: '#4F6575',
    gray: '#8D9399',
    camel: '#8C7444'
  };
  var GOOD_LABELS = { tea: '茶', silk: '丝', porcelain: '瓷', jade: '玉', gray: '通用', camel: '驼票' };

  var RAIL_COLORS = {
    red: '#A33131',
    orange: '#B86A2B',
    yellow: '#A8893A',
    green: '#46697A', /* mapped to steel blue-slate (no green) */
    blue: '#3B6E8C',
    purple: '#6E4B78',
    black: '#2C3035',
    white: '#B7BCC2',
    gray: '#858B91',
    loco: '#7D6949'
  };
  var RAIL_LABELS = {
    red: '红', orange: '橙', yellow: '黄', green: '青钢', blue: '蓝',
    purple: '紫', black: '墨', white: '白', gray: '灰', loco: '机车'
  };

  var FAMILY_LABELS = {
    tea: '茶', silk: '绸', porcelain: '瓷', jade: '玉', ink: '墨', lacquer: '漆'
  };

  var TYCOON_GROUP_COLORS = {
    market: '#9A6324',
    harbor: '#3B6E8C',
    clock: '#8A4B6A',
    campus: '#4E6578',
    finance: '#7D6949'
  };

  var WIND_LABELS = { east: '东', south: '南', west: '西', north: '北', '东': '东', '南': '南', '西': '西', '北': '北' };
  var PHASE_LABELS = {
    bid: '叫分',
    play: '出牌',
    discard: '出牌',
    claim: '吃碰杠胡',
    finished: '已结算',
    done: '已结算',
    draft: '选任务',
    keep: '保留任务',
    deploy: '布防',
    storm: '选风暴',
    roll: '掷骰',
    decide: '决策',
    auction: '竞价',
    bidding: '竞价'
  };
  var TYCOON_KIND_LABELS = { start: '起点', event: '机会', bonus: '红利', fee: '费用', tax: '税务', prop: '地产' };

  /* Fallback authoritative geometries matching BotStudio engine maps */
  var CARAVAN_CITIES = [
    { id: 'yumeng', zh: '玉门', x: 70, y: 150 },
    { id: 'dunhuang', zh: '敦煌', x: 175, y: 235 },
    { id: 'liangzhou', zh: '凉州', x: 300, y: 120 },
    { id: 'lanzhou', zh: '兰州', x: 420, y: 215 },
    { id: 'tianshui', zh: '天水', x: 545, y: 120 },
    { id: 'changan', zh: '长安', x: 665, y: 205 },
    { id: 'luoyang', zh: '洛阳', x: 800, y: 140 },
    { id: 'kaifeng', zh: '开封', x: 935, y: 225 },
    { id: 'hanzhong', zh: '汉中', x: 600, y: 305 },
    { id: 'chengdu', zh: '成都', x: 475, y: 395 },
    { id: 'dali', zh: '大理', x: 395, y: 520 },
    { id: 'kunming', zh: '昆明', x: 545, y: 565 },
    { id: 'guilin', zh: '桂林', x: 760, y: 470 },
    { id: 'guangzhou', zh: '广州', x: 895, y: 555 },
    { id: 'quanzhou', zh: '泉州', x: 935, y: 410 },
    { id: 'yangzhou', zh: '扬州', x: 830, y: 330 }
  ];
  var CARAVAN_ROUTES = [
    { id: 'r01', from: 'yumeng', to: 'dunhuang', length: 2, color: 'silk' },
    { id: 'r02', from: 'yumeng', to: 'liangzhou', length: 3, color: 'tea' },
    { id: 'r03', from: 'dunhuang', to: 'liangzhou', length: 2, color: 'jade' },
    { id: 'r04', from: 'dunhuang', to: 'lanzhou', length: 3, color: 'gray' },
    { id: 'r05', from: 'liangzhou', to: 'lanzhou', length: 2, color: 'porcelain' },
    { id: 'r06', from: 'liangzhou', to: 'changan', length: 3, color: 'gray' },
    { id: 'r07', from: 'lanzhou', to: 'tianshui', length: 2, color: 'tea' },
    { id: 'r08', from: 'lanzhou', to: 'hanzhong', length: 3, color: 'silk' },
    { id: 'r09', from: 'tianshui', to: 'changan', length: 2, color: 'jade' },
    { id: 'r10', from: 'tianshui', to: 'hanzhong', length: 2, color: 'porcelain' },
    { id: 'r11', from: 'changan', to: 'luoyang', length: 2, color: 'tea' },
    { id: 'r12', from: 'changan', to: 'hanzhong', length: 2, color: 'silk' },
    { id: 'r13', from: 'changan', to: 'yangzhou', length: 3, color: 'gray' },
    { id: 'r14', from: 'luoyang', to: 'kaifeng', length: 1, color: 'porcelain' },
    { id: 'r15', from: 'luoyang', to: 'yangzhou', length: 2, color: 'jade' },
    { id: 'r16', from: 'kaifeng', to: 'yangzhou', length: 2, color: 'tea' },
    { id: 'r17', from: 'kaifeng', to: 'quanzhou', length: 3, color: 'silk' },
    { id: 'r18', from: 'hanzhong', to: 'chengdu', length: 2, color: 'jade' },
    { id: 'r19', from: 'hanzhong', to: 'guilin', length: 3, color: 'gray' },
    { id: 'r20', from: 'chengdu', to: 'dali', length: 2, color: 'porcelain' },
    { id: 'r21', from: 'chengdu', to: 'kunming', length: 3, color: 'tea' },
    { id: 'r22', from: 'dali', to: 'kunming', length: 2, color: 'silk' },
    { id: 'r23', from: 'kunming', to: 'guilin', length: 3, color: 'jade' },
    { id: 'r24', from: 'guilin', to: 'guangzhou', length: 2, color: 'tea' },
    { id: 'r25', from: 'guilin', to: 'quanzhou', length: 3, color: 'gray' },
    { id: 'r26', from: 'guangzhou', to: 'quanzhou', length: 2, color: 'porcelain' },
    { id: 'r27', from: 'quanzhou', to: 'yangzhou', length: 3, color: 'silk' },
    { id: 'r28', from: 'yangzhou', to: 'guangzhou', length: 3, color: 'porcelain' }
  ];

  var RAILS_CITIES = [
    { id: 'beigang', name: '北港', x: 120, y: 92 },
    { id: 'yunling', name: '云岭', x: 330, y: 58 },
    { id: 'cangyuan', name: '苍原', x: 560, y: 70 },
    { id: 'dongwang', name: '东望', x: 826, y: 84 },
    { id: 'tiegu', name: '铁谷', x: 200, y: 214 },
    { id: 'xinghu', name: '星湖', x: 430, y: 192 },
    { id: 'changqiao', name: '长桥', x: 664, y: 204 },
    { id: 'fengxia', name: '风峡', x: 902, y: 196 },
    { id: 'shimen', name: '石门', x: 116, y: 344 },
    { id: 'qingmai', name: '青麦', x: 352, y: 332 },
    { id: 'tongshan', name: '铜山', x: 592, y: 330 },
    { id: 'baitan', name: '白滩', x: 836, y: 322 },
    { id: 'yanze', name: '盐泽', x: 198, y: 474 },
    { id: 'shazhou', name: '沙洲', x: 432, y: 470 },
    { id: 'mulin', name: '暮林', x: 662, y: 474 },
    { id: 'luoxia', name: '落霞', x: 884, y: 470 },
    { id: 'jinsui', name: '金穗', x: 326, y: 584 },
    { id: 'nanping', name: '南屏', x: 622, y: 582 }
  ];
  var RAILS_ROUTES = [
    { id: 'r01', from: 'beigang', to: 'yunling', color: 'blue', length: 2 },
    { id: 'r02', from: 'yunling', to: 'cangyuan', color: 'green', length: 2 },
    { id: 'r03', from: 'cangyuan', to: 'dongwang', color: 'white', length: 2 },
    { id: 'r04', from: 'dongwang', to: 'fengxia', color: 'black', length: 1 },
    { id: 'r05', from: 'beigang', to: 'tiegu', color: 'orange', length: 2 },
    { id: 'r06', from: 'yunling', to: 'tiegu', color: 'yellow', length: 1 },
    { id: 'r07', from: 'yunling', to: 'xinghu', color: 'purple', length: 2 },
    { id: 'r08', from: 'cangyuan', to: 'xinghu', color: 'white', length: 2 },
    { id: 'r09', from: 'cangyuan', to: 'changqiao', color: 'red', length: 2 },
    { id: 'r10', from: 'dongwang', to: 'changqiao', color: 'green', length: 2 },
    { id: 'r11', from: 'fengxia', to: 'changqiao', color: 'orange', length: 3 },
    { id: 'r12', from: 'tiegu', to: 'shimen', color: 'blue', length: 2 },
    { id: 'r13', from: 'tiegu', to: 'qingmai', color: 'red', length: 2 },
    { id: 'r14', from: 'xinghu', to: 'qingmai', color: 'yellow', length: 2 },
    { id: 'r15', from: 'xinghu', to: 'tongshan', color: 'green', length: 3 },
    { id: 'r16', from: 'changqiao', to: 'tongshan', color: 'blue', length: 1 },
    { id: 'r17', from: 'changqiao', to: 'baitan', color: 'purple', length: 2 },
    { id: 'r18', from: 'fengxia', to: 'baitan', color: 'yellow', length: 2 },
    { id: 'r19', from: 'shimen', to: 'yanze', color: 'gray', length: 2 },
    { id: 'r20', from: 'shimen', to: 'qingmai', color: 'purple', length: 3 },
    { id: 'r21', from: 'qingmai', to: 'shazhou', color: 'white', length: 2 },
    { id: 'r22', from: 'qingmai', to: 'yanze', color: 'orange', length: 2 },
    { id: 'r23', from: 'tongshan', to: 'mulin', color: 'black', length: 2 },
    { id: 'r24', from: 'tongshan', to: 'baitan', color: 'gray', length: 2 },
    { id: 'r25', from: 'baitan', to: 'luoxia', color: 'green', length: 2 },
    { id: 'r26', from: 'yanze', to: 'jinsui', color: 'yellow', length: 2 },
    { id: 'r27', from: 'shazhou', to: 'jinsui', color: 'blue', length: 2 },
    { id: 'r28', from: 'shazhou', to: 'mulin', color: 'red', length: 3 },
    { id: 'r29', from: 'mulin', to: 'nanping', color: 'green', length: 1 },
    { id: 'r30', from: 'mulin', to: 'luoxia', color: 'purple', length: 2 },
    { id: 'r31', from: 'jinsui', to: 'nanping', color: 'black', length: 2 },
    { id: 'r32', from: 'luoxia', to: 'nanping', color: 'white', length: 2 },
    { id: 'r33', from: 'tongshan', to: 'shazhou', color: 'orange', length: 1 }
  ];

  var TYCOON_FALLBACK_TILES = [
    { index: 0, kind: 'start', name: '起点' },
    { index: 1, kind: 'prop', group: 'market', name: '早市摊位', price: 80 },
    { index: 2, kind: 'prop', group: 'market', name: '杂货铺', price: 90 },
    { index: 3, kind: 'prop', group: 'market', name: '老字号', price: 100 },
    { index: 4, kind: 'event', name: '机会' },
    { index: 5, kind: 'prop', group: 'harbor', name: '鱼市码头', price: 140 },
    { index: 6, kind: 'prop', group: 'harbor', name: '货运仓', price: 160 },
    { index: 7, kind: 'bonus', name: '红利角', amount: 150 },
    { index: 8, kind: 'prop', group: 'harbor', name: '候船厅', price: 180 },
    { index: 9, kind: 'prop', group: 'clock', name: '钟楼书房', price: 220 },
    { index: 10, kind: 'event', name: '机会' },
    { index: 11, kind: 'prop', group: 'clock', name: '邮局大楼', price: 240 },
    { index: 12, kind: 'prop', group: 'clock', name: '市政厅', price: 260 },
    { index: 13, kind: 'event', name: '机会广场' },
    { index: 14, kind: 'prop', group: 'campus', name: '临湖宿舍', price: 300 },
    { index: 15, kind: 'prop', group: 'campus', name: '实验工场', price: 320 },
    { index: 16, kind: 'fee', name: '保险费', amount: 120 },
    { index: 17, kind: 'prop', group: 'campus', name: '书院酒店', price: 340 },
    { index: 18, kind: 'prop', group: 'finance', name: '会展中心', price: 380 },
    { index: 19, kind: 'fee', name: '商会年费', amount: 100 },
    { index: 20, kind: 'tax', name: '税务局', rate: 12 },
    { index: 21, kind: 'prop', group: 'finance', name: '证交所', price: 420 },
    { index: 22, kind: 'prop', group: 'finance', name: '环球银行', price: 460 },
    { index: 23, kind: 'event', name: '机会' }
  ];

  var ZUMA_PATH = [[70, 90], [820, 90], [820, 245], [80, 245], [80, 400], [760, 400], [760, 510], [590, 510]];
  var ZUMA_SHOOTER = { x: 440, y: 515 };

  var TANK_WALLS = [
    { x: 5, y: 2, w: 0.6, h: 4 }, { x: 5, y: 8, w: 0.6, h: 4 },
    { x: 18.4, y: 2, w: 0.6, h: 4 }, { x: 18.4, y: 8, w: 0.6, h: 4 },
    { x: 8, y: 3, w: 8, h: 0.6 }, { x: 8, y: 10.4, w: 8, h: 0.6 },
    { x: 11.7, y: 5, w: 0.6, h: 4 },
    { x: 8, y: 6.7, w: 1.8, h: 0.6 }, { x: 14.2, y: 6.7, w: 1.8, h: 0.6 }
  ];

  var ENGINE_CATALOG = [
    { game_id: 'caravan', title_zh: '驿路通商', title_en: 'Caravan Routes', category: '路线暗契', min_seats: 3, max_seats: 5, hidden_info: true, summary_zh: '3–5 家商队铺设线路，季节翻倍货物计价，密契私有。' },
    { game_id: 'rails', title_zh: '铁道计划', title_en: 'Rails', category: '网络经营', min_seats: 2, max_seats: 4, hidden_info: true, summary_zh: '铺设铁路连接目标站票，公开牌市与私有手牌并行。' },
    { game_id: 'tycoon', title_zh: '大富翁', title_en: 'Tycoon', category: '棋盘经济', min_seats: 2, max_seats: 4, hidden_info: false, summary_zh: '24 格环形棋盘置业升级与租金结算，净资产决胜。' },
    { game_id: 'lantern-watch', title_zh: '灯塔守夜', title_en: 'Lantern Watch', category: '合作博弈', min_seats: 3, max_seats: 6, hidden_info: true, summary_zh: '3 座候选塔布防，守夜人暗选风暴落点。' },
    { game_id: 'sealed-bid', title_zh: '暗标拍卖会', title_en: 'Sealed-Bid Auction', category: '不完全信息', min_seats: 2, max_seats: 6, hidden_info: true, summary_zh: '8 件藏品暗标竞价，钱袋与门类偏好对对手保密。' },
    { game_id: 'doudizhu', title_zh: '斗地主', title_en: 'Doudizhu', category: '牌类对抗', min_seats: 3, max_seats: 3, hidden_info: true, summary_zh: '底牌揭晓前严格防雾，炸弹与春天固定翻倍。' },
    { game_id: 'mahjong', title_zh: '麻将', title_en: 'Mahjong', category: '牌类对抗', min_seats: 4, max_seats: 4, hidden_info: true, summary_zh: '136 张国标简规，牌墙与对手暗牌严格隔离。' },
    { game_id: 'zuma', title_zh: '祖玛·遗迹弹珠', title_en: 'Zuma', category: '确定性街机', min_seats: 1, max_seats: 1, hidden_info: false, summary_zh: '点击轨道瞄准射击或交换弹珠，确定性连击计分。' },
    { game_id: 'tank-code-as-policy', title_zh: '弹射坦克擂台', title_en: 'Ricochet Tank Arena', category: '物理战术', min_seats: 2, max_seats: 10, hidden_info: false, summary_zh: '确定性 2D 弹射物理引擎，离散回合下达战术指令。' }
  ];

  /* Active mounted instance state */
  var state = {
    mounted: false,
    container: null,
    apiBase: '/api/v3/node-arena',
    online: null,
    offlineReason: '',
    games: ENGINE_CATALOG.slice(),
    searchQuery: '',
    selectedGameId: 'doudizhu',
    roomId: null,
    room: null,
    viewerSeat: 'S0',
    view: null,
    legalActions: [],
    telemetry: null,
    summary: null,
    seats: [],
    activeSeats: [],
    seedCommitment: '',
    byteSize: 0,
    maxBytes: MAX_ROOM_BYTES,
    expiresAt: null,
    tick: 0,
    stepIndex: 0,
    done: false,
    replayTail: [],
    replayPreviewText: '',
    lastThought: '',
    statusMessage: '',
    statusKind: 'info',
    busy: false,
    theme: 'light',
    sfxMuted: true,
    bidInputValue: '',
    zumaHoverAngle: null,
    selectedCardIds: [],
    /* Round 4 tactile diff & inspector state */
    stepHistory: [],
    selectedHistoryIdx: null,
    inspectorOpen: true,
    prevScores: {},
    scoreDeltas: {},
    prevCash: {},
    cashDeltas: {},
    prevSpent: {},
    spentDeltas: {},
    prevOwnedRoutes: {},
    newlyClaimedRoutes: {},
    prevTankHp: {},
    tankHpDeltas: {},
    tankHitBursts: [],
    lastZumaHit: null,
    lastTelemetrySnapshot: null,
    resizeObserver: null,
    ttlTimer: null,
    canvasCleanup: null
  };

  /* ========= Lightweight WebAudio Micro-SFX Engine (muted by default, VM-safe) ========= */
  var NodeSFX = (function () {
    var ctx = null;
    function getCtx() {
      if (state.sfxMuted) return null;
      try {
        var AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        if (!ctx) ctx = new AC();
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume();
        return ctx;
      } catch (e) {
        return null;
      }
    }
    function tone(c, freq, dur, type, gainVal, delay, freqEnd) {
      var now = c.currentTime + (delay || 0);
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + dur);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gainVal || 0.08, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
    function play(kind) {
      var c = getCtx();
      if (!c) return;
      try {
        if (kind === 'card') {
          tone(c, 520, 0.055, 'triangle', 0.07, 0, 260);
          tone(c, 780, 0.04, 'sine', 0.04, 0.02, 420);
        } else if (kind === 'tile') {
          tone(c, 1180, 0.045, 'triangle', 0.08, 0, 620);
          tone(c, 840, 0.04, 'sine', 0.05, 0.035, 480);
        } else if (kind === 'dice') {
          tone(c, 420, 0.035, 'square', 0.04, 0, 310);
          tone(c, 560, 0.035, 'square', 0.04, 0.05, 390);
          tone(c, 680, 0.045, 'triangle', 0.05, 0.1, 520);
        } else if (kind === 'gavel') {
          tone(c, 220, 0.09, 'triangle', 0.09, 0, 110);
          tone(c, 330, 0.06, 'sine', 0.05, 0.07, 180);
        } else if (kind === 'route') {
          tone(c, 523.25, 0.09, 'sine', 0.06, 0);
          tone(c, 659.25, 0.11, 'sine', 0.06, 0.065);
        } else if (kind === 'zuma') {
          tone(c, 440, 0.08, 'sine', 0.07, 0, 760);
          tone(c, 880, 0.09, 'triangle', 0.05, 0.055, 1180);
        } else if (kind === 'tank') {
          tone(c, 160, 0.11, 'sawtooth', 0.07, 0, 58);
          tone(c, 920, 0.06, 'sine', 0.04, 0.06, 540);
        } else {
          tone(c, 600, 0.05, 'sine', 0.05, 0, 480);
        }
      } catch (e) {}
    }
    function sfxForGame(gid) {
      if (gid === 'doudizhu') return 'card';
      if (gid === 'mahjong') return 'tile';
      if (gid === 'tycoon') return 'dice';
      if (gid === 'sealed-bid') return 'gavel';
      if (gid === 'zuma') return 'zuma';
      if (gid === 'tank-code-as-policy') return 'tank';
      return 'route';
    }
    return { play: play, sfxForGame: sfxForGame };
  })();

  function resetRoundTracking() {
    state.stepHistory = [];
    state.selectedHistoryIdx = null;
    state.prevScores = {};
    state.scoreDeltas = {};
    state.prevCash = {};
    state.cashDeltas = {};
    state.prevSpent = {};
    state.spentDeltas = {};
    state.prevOwnedRoutes = {};
    state.newlyClaimedRoutes = {};
    state.prevTankHp = {};
    state.tankHpDeltas = {};
    state.tankHitBursts = [];
    state.lastZumaHit = null;
    state.lastTelemetrySnapshot = null;
  }

  function pick(obj, keys, fallback) {
    if (!obj || typeof obj !== 'object') return fallback;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (obj[k] !== undefined && obj[k] !== null) return obj[k];
    }
    return fallback;
  }

  function esc(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function shortHash(val) {
    if (!val) return '—';
    var s = String(val);
    if (s.length <= 20) return s;
    return s.slice(0, 13) + '…' + s.slice(-6);
  }

  function fmtBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function fmtNum(v, digits) {
    var n = Number(v);
    if (!Number.isFinite(n)) return '—';
    return n.toFixed(digits === undefined ? 2 : digits);
  }

  function fmtCountdown(expiresAt) {
    if (!expiresAt) return '—';
    var ms = (typeof expiresAt === 'number' ? expiresAt : Date.parse(expiresAt)) - Date.now();
    if (!Number.isFinite(ms)) return '—';
    if (ms <= 0) return '已过期';
    var totalSec = Math.floor(ms / 1000);
    var m = Math.floor(totalSec / 60);
    var s = totalSec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function isDark() {
    try {
      if (global.document && global.document.documentElement) {
        var attr = global.document.documentElement.getAttribute('data-ma-theme');
        if (attr === 'dark') return true;
        if (attr === 'light') return false;
      }
    } catch (e) {}
    return state.theme === 'dark';
  }

  function caravanCityLabel(id) {
    for (var i = 0; i < CARAVAN_CITIES.length; i++) {
      if (CARAVAN_CITIES[i].id === id) return CARAVAN_CITIES[i].zh;
    }
    return String(id || '');
  }

  function phaseLabel(phase) {
    if (phase === null || phase === undefined || phase === '') return '—';
    return PHASE_LABELS[String(phase).toLowerCase()] || String(phase);
  }

  function windLabel(wind) {
    if (!wind) return '东';
    return WIND_LABELS[String(wind).toLowerCase()] || String(wind);
  }

  function seatColor(seatIdOrIndex) {
    var palette = isDark() ? SEAT_COLORS_DARK : SEAT_COLORS_LIGHT;
    if (typeof seatIdOrIndex === 'number' && Number.isFinite(seatIdOrIndex)) {
      return palette[Math.abs(seatIdOrIndex) % palette.length];
    }
    var m = String(seatIdOrIndex || '').match(/(\d+)/);
    var idx = m ? Number(m[1]) : 0;
    return palette[idx % palette.length];
  }

  function pokerRank(card) {
    if (card === 52) return 16;
    if (card === 53) return 17;
    return Math.floor(card / 4) + 3;
  }

  function formatPokerCard(c) {
    if (c && typeof c === 'object') {
      if (c.label) return formatPokerCard(String(c.label));
      if (typeof c.id === 'number') return formatPokerCard(c.id);
    }
    if (typeof c === 'number' && Number.isInteger(c)) {
      if (c === 52) return { text: '小王', red: false, joker: true, suit: '☆', rank: '小王' };
      if (c === 53) return { text: '大王', red: true, joker: true, suit: '★', rank: '大王' };
      if (c >= 0 && c < 52) {
        var suits = ['♠', '♥', '♣', '♦'];
        var rMap = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2' };
        var r = Math.floor(c / 4) + 3;
        var suit = suits[c % 4];
        return { text: suit + (rMap[r] || String(r)), red: c % 4 === 1 || c % 4 === 3, suit: suit, rank: rMap[r] || String(r) };
      }
    }
    var s = String(c);
    if (s === '大王' || s === 'RJ' || s === 'RedJoker') return { text: '大王', red: true, joker: true, suit: '★', rank: '大王' };
    if (s === '小王' || s === 'BJ' || s === 'BlackJoker') return { text: '小王', red: false, joker: true, suit: '☆', rank: '小王' };
    var m = s.match(/^([♠♥♣♦])(.+)$/);
    if (m) return { text: s, red: m[1] === '♥' || m[1] === '♦', suit: m[1], rank: m[2] };
    return { text: s, red: /[♥♦大]/.test(s), suit: '', rank: s };
  }

  var MJ_CN_NUM = { '1': '一', '2': '二', '3': '三', '4': '四', '5': '五', '6': '六', '7': '七', '8': '八', '9': '九' };

  function formatMahjongTile(t) {
    if (t && typeof t === 'object') {
      if (t.label) return formatMahjongTile(String(t.label));
      if (typeof t.id === 'number') return formatMahjongTile(t.id);
    }
    if (typeof t === 'number' && Number.isInteger(t) && t >= 0 && t < 136) {
      var r = Math.floor(t / 4);
      var label;
      if (r < 27) {
        label = String((r % 9) + 1) + ['万', '筒', '条'][Math.floor(r / 9)];
      } else {
        label = ['东', '南', '西', '北', '中', '发', '白'][r - 27];
      }
      return formatMahjongTile(label);
    }
    var s = String(t);
    var m = s.match(/^([1-9])([万筒条])$/);
    return {
      text: s,
      suit: detectTileSuit(s),
      top: m ? (MJ_CN_NUM[m[1]] || m[1]) : s,
      bottom: m ? m[2] : ''
    };
  }

  function classifyDoudizhuTrick(lastPlay, view) {
    if (!lastPlay || !Array.isArray(lastPlay.cards) || !lastPlay.cards.length) return null;
    var cards = lastPlay.cards;
    var lbl = String(lastPlay.label || lastPlay.type || '').toLowerCase();
    var parsed = cards.map(formatPokerCard);
    var hasBig = parsed.some(function (c) { return c.text === '大王'; });
    var hasSmall = parsed.some(function (c) { return c.text === '小王'; });
    if (lbl.indexOf('rocket') !== -1 || (cards.length === 2 && hasBig && hasSmall)) {
      return { kind: 'rocket', text: '🚀 王炸火箭 · 倍数翻倍' };
    }
    var allSameRank = cards.length === 4 && parsed.every(function (c) { return c.rank && c.rank === parsed[0].rank; });
    if (lbl.indexOf('bomb') !== -1 || allSameRank) {
      return { kind: 'bomb', text: '💥 炸弹轰炸 · 倍数 ×2' };
    }
    if (lbl.indexOf('airplane') !== -1 || lbl.indexOf('plane') !== -1) {
      return { kind: 'combo', text: '✈ 飞机连三' };
    }
    if (lbl.indexOf('straight') !== -1 || cards.length >= 5) {
      return { kind: 'combo', text: '⚡ ' + (lbl.indexOf('pair') !== -1 ? '连对压制' : ('顺子 ' + cards.length + ' 连')) };
    }
    if (lbl === 'triple' || lbl.indexOf('triple') !== -1) return { kind: 'normal', text: '三带牌型' };
    if (lbl === 'pair') return { kind: 'normal', text: '对子' };
    if (lbl === 'single') return { kind: 'normal', text: '单张' };
    return null;
  }

  function renderDeltaPill(delta, prefix, suffix) {
    if (!Number.isFinite(delta) || delta === 0) return '';
    var sign = delta > 0 ? '+' : '−';
    var cls = delta > 0 ? 'ma-v3-delta is-pos' : 'ma-v3-delta is-neg';
    var absVal = Math.abs(delta);
    var numStr = Number.isInteger(absVal) ? String(absVal) : absVal.toFixed(1);
    return '<span class="' + cls + ' ma-v3-num">' + sign + (prefix || '') + numStr + (suffix || '') + '</span>';
  }

  function renderTurnBadge(isTurn, seatCol) {
    if (!isTurn) return '';
    return '<span class="ma-v3-turn-pill"><span class="ma-v3-turn-dot" style="background:' + seatCol + ';"></span>行动中</span>';
  }

  function renderDiceGlyph(n) {
    var faces = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    var v = Number(n);
    if (Number.isInteger(v) && v >= 1 && v <= 6) return '<span class="ma-v3-die" aria-label="骰点 ' + v + '">' + faces[v - 1] + '</span>';
    return '<span class="ma-v3-die-num">' + esc(n) + '</span>';
  }

  function detectTileSuit(label) {
    if (label.indexOf('万') !== -1 || label === '中') return 'crimson';
    if (label.indexOf('筒') !== -1) return 'steel';
    if (label.indexOf('条') !== -1) return 'slate';
    if (label === '发') return 'amber';
    return 'neutral';
  }

  function readInitialTheme() {
    try {
      if (global.localStorage) {
        var saved = global.localStorage.getItem(THEME_KEY);
        if (saved === 'light' || saved === 'dark') return saved;
      }
    } catch (e) {}
    try {
      if (global.document && global.document.documentElement) {
        var attr = global.document.documentElement.getAttribute('data-ma-theme');
        if (attr === 'light' || attr === 'dark') return attr;
      }
    } catch (e2) {}
    try {
      if (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch (e3) {}
    return 'light';
  }

  function applyTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    try {
      if (global.document && global.document.documentElement) {
        global.document.documentElement.setAttribute('data-ma-theme', state.theme);
      }
      if (global.localStorage) {
        global.localStorage.setItem(THEME_KEY, state.theme);
      }
    } catch (e) {}
    if (state.container && state.container.removeAttribute) {
      state.container.removeAttribute('data-ma-theme');
    }
  }

  function injectStyles() {
    if (!global.document || !global.document.head) return;
    if (global.document.getElementById(STYLE_ID)) return;
    var css = [
      ':root, [data-ma-theme="light"] {',
      '  --ma-page: #FFFFFF;',
      '  --ma-surface: #F9F9F9;',
      '  --ma-hover: #F3F3F3;',
      '  --ma-selected: #EEEFEF;',
      '  --ma-canvas: #FAFAFA;',
      '  --ma-tile: #FFFFFF;',
      '  --ma-heading: #202123;',
      '  --ma-body: #4E5052;',
      '  --ma-muted: #646669;',
      '  --ma-cta-bg: #191C1D;',
      '  --ma-cta-hover: #343839;',
      '  --ma-cta-ink: #FFFFFF;',
      '  --ma-focus: #4E5052;',
      '  --ma-hairline: #E6E7E9;',
      '  --ma-danger: #A33131;',
      '  --ma-danger-bg: #FBF3F3;',
      '  --ma-slate: #3B5568;',
      '  --ma-slate-bg: #EFF3F6;',
      '  --ma-amber: #9A6324;',
      '  --ma-amber-bg: #FAF4EB;',
      '  --ma-plum: #6E4B78;',
      '  --ma-track-fill: #505254;',
      '  --ma-track-bg: #ECEEEF;',
      '  --ma-card-edge: #D5D8DD;',
      '  --ma-mj-face: #FCFBF7;',
      '  --ma-mj-edge: #D9D3C5;',
      '  --ma-delta-pos-bg: #EAF1F6;',
      '  --ma-delta-pos-ink: #2A5673;',
      '  --ma-delta-neg-bg: #FBF1F1;',
      '  --ma-delta-neg-ink: #A33131;',
      '}',
      '@media (prefers-color-scheme: dark) {',
      '  :root:not([data-ma-theme="light"]) {',
      '    --ma-page: #111315;',
      '    --ma-surface: #181B1F;',
      '    --ma-hover: #22262B;',
      '    --ma-selected: #2A2F36;',
      '    --ma-canvas: #15181C;',
      '    --ma-tile: #242930;',
      '    --ma-heading: #F2F4F5;',
      '    --ma-body: #C7CCD1;',
      '    --ma-muted: #9DA4AC;',
      '    --ma-cta-bg: #F2F4F5;',
      '    --ma-cta-hover: #DCE0E3;',
      '    --ma-cta-ink: #111315;',
      '    --ma-focus: #C7CCD1;',
      '    --ma-hairline: #282D34;',
      '    --ma-danger: #E07575;',
      '    --ma-danger-bg: #2A1B1D;',
      '    --ma-slate: #89B2CE;',
      '    --ma-slate-bg: #1D2830;',
      '    --ma-amber: #DFA35C;',
      '    --ma-amber-bg: #2B241A;',
      '    --ma-plum: #B98FC4;',
      '    --ma-track-fill: #9DA4AC;',
      '    --ma-track-bg: #23282E;',
      '    --ma-card-edge: #3A404A;',
      '    --ma-mj-face: #2A2E34;',
      '    --ma-mj-edge: #444A54;',
      '    --ma-delta-pos-bg: #1D2B36;',
      '    --ma-delta-pos-ink: #89B8D8;',
      '    --ma-delta-neg-bg: #2D1D1F;',
      '    --ma-delta-neg-ink: #E58080;',
      '  }',
      '}',
      '[data-ma-theme="dark"], .ma-v3-shell[data-ma-theme="dark"], html[data-theme="dark"] .ma-v3-shell:not([data-ma-theme="light"]) {',
      '  --ma-page: #111315;',
      '  --ma-surface: #181B1F;',
      '  --ma-hover: #22262B;',
      '  --ma-selected: #2A2F36;',
      '  --ma-canvas: #15181C;',
      '  --ma-tile: #242930;',
      '  --ma-heading: #F2F4F5;',
      '  --ma-body: #C7CCD1;',
      '  --ma-muted: #9DA4AC;',
      '  --ma-cta-bg: #F2F4F5;',
      '  --ma-cta-hover: #DCE0E3;',
      '  --ma-cta-ink: #111315;',
      '  --ma-focus: #C7CCD1;',
      '  --ma-hairline: #282D34;',
      '  --ma-danger: #E07575;',
      '  --ma-danger-bg: #2A1B1D;',
      '  --ma-slate: #89B2CE;',
      '  --ma-slate-bg: #1D2830;',
      '  --ma-amber: #DFA35C;',
      '  --ma-amber-bg: #2B241A;',
      '  --ma-plum: #B98FC4;',
      '  --ma-track-fill: #9DA4AC;',
      '  --ma-track-bg: #23282E;',
      '  --ma-card-edge: #3A404A;',
      '  --ma-mj-face: #2A2E34;',
      '  --ma-mj-edge: #444A54;',
      '  --ma-delta-pos-bg: #1D2B36;',
      '  --ma-delta-pos-ink: #89B8D8;',
      '  --ma-delta-neg-bg: #2D1D1F;',
      '  --ma-delta-neg-ink: #E58080;',
      '}',
      '.ma-v3-shell[data-ma-theme="light"] {',
      '  --ma-page: #FFFFFF;',
      '  --ma-surface: #F9F9F9;',
      '  --ma-hover: #F3F3F3;',
      '  --ma-selected: #EEEFEF;',
      '  --ma-canvas: #FAFAFA;',
      '  --ma-tile: #FFFFFF;',
      '  --ma-heading: #202123;',
      '  --ma-body: #4E5052;',
      '  --ma-muted: #646669;',
      '  --ma-cta-bg: #191C1D;',
      '  --ma-cta-hover: #343839;',
      '  --ma-cta-ink: #FFFFFF;',
      '  --ma-focus: #4E5052;',
      '  --ma-hairline: #E6E7E9;',
      '  --ma-danger: #A33131;',
      '  --ma-danger-bg: #FBF3F3;',
      '  --ma-slate: #3B5568;',
      '  --ma-slate-bg: #EFF3F6;',
      '  --ma-amber: #9A6324;',
      '  --ma-amber-bg: #FAF4EB;',
      '  --ma-plum: #6E4B78;',
      '  --ma-track-fill: #505254;',
      '  --ma-track-bg: #ECEEEF;',
      '  --ma-card-edge: #D5D8DD;',
      '  --ma-mj-face: #FCFBF7;',
      '  --ma-mj-edge: #D9D3C5;',
      '  --ma-delta-pos-bg: #EAF1F6;',
      '  --ma-delta-pos-ink: #2A5673;',
      '  --ma-delta-neg-bg: #FBF1F1;',
      '  --ma-delta-neg-ink: #A33131;',
      '}',
      '.ma-v3-shell, .ma-v3-shell * { box-sizing: border-box; }',
      '.ma-v3-shell {',
      '  display: grid;',
      '  grid-template-columns: 236px minmax(0, 1fr);',
      '  align-items: start;',
      '  min-height: 100vh;',
      '  background: var(--ma-page);',
      '  color: var(--ma-body);',
      '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;',
      '  font-size: 13px;',
      '  line-height: 1.45;',
      '}',
      '.ma-v3-num { font-variant-numeric: tabular-nums; }',
      /* Borderless controls baseline */
      '.ma-v3-shell button {',
      '  font-family: inherit;',
      '  font-size: 12.5px;',
      '  line-height: 1.3;',
      '  border: 0;',
      '  box-shadow: none;',
      '  background: transparent;',
      '  color: var(--ma-body);',
      '  cursor: pointer;',
      '  border-radius: 6px;',
      '  padding: 6px 10px;',
      '  transition: background-color 140ms cubic-bezier(0.16, 1, 0.3, 1), color 140ms cubic-bezier(0.16, 1, 0.3, 1);',
      '}',
      '.ma-v3-shell button:hover:not(:disabled) { background: var(--ma-hover); color: var(--ma-heading); }',
      '.ma-v3-shell button:disabled { opacity: 0.45; cursor: not-allowed; }',
      '.ma-v3-shell button:focus-visible, .ma-v3-shell input:focus-visible, .ma-v3-shell summary:focus-visible, .ma-v3-shell canvas:focus-visible {',
      '  outline: 2px solid var(--ma-focus);',
      '  outline-offset: 2px;',
      '}',
      '@media (prefers-reduced-motion: reduce) {',
      '  .ma-v3-shell *, .ma-v3-shell *::before, .ma-v3-shell *::after { transition: none !important; animation: none !important; }',
      '}',
      '@media (forced-colors: active) {',
      '  .ma-v3-shell button, .ma-v3-game-item[aria-selected="true"], .ma-v3-seat-btn[aria-pressed="true"] { outline: 1px solid CanvasText; }',
      '  .ma-v3-btn-primary { background: Highlight !important; color: HighlightText !important; }',
      '}',
      /* Left sticky sidebar */
      '.ma-v3-sidebar {',
      '  position: sticky;',
      '  top: 0;',
      '  align-self: start;',
      '  min-height: 100vh;',
      '  background: var(--ma-surface);',
      '  padding: 14px 10px 16px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '  min-width: 0;',
      '}',
      '.ma-v3-brand { padding: 2px 6px 6px; display: flex; flex-direction: column; gap: 2px; }',
      '.ma-v3-brand-title { font-size: 14px; font-weight: 650; color: var(--ma-heading); letter-spacing: -0.01em; display: flex; align-items: center; gap: 6px; }',
      '.ma-v3-brand-sub { font-size: 11.5px; color: var(--ma-muted); }',
      '.ma-v3-search-wrap { position: relative; padding: 0 2px; }',
      '.ma-v3-search-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }',
      '.ma-v3-search {',
      '  width: 100%;',
      '  height: 32px;',
      '  padding: 0 10px;',
      '  border: 1px solid var(--ma-hairline);',
      '  border-radius: 6px;',
      '  background: var(--ma-page);',
      '  color: var(--ma-heading);',
      '  font-family: inherit;',
      '  font-size: 12.5px;',
      '}',
      '.ma-v3-search::placeholder { color: var(--ma-muted); }',
      '.ma-v3-game-list { display: flex; flex-direction: column; gap: 2px; min-width: 0; }',
      '.ma-v3-game-item {',
      '  width: 100%;',
      '  text-align: left;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  padding: 8px 9px !important;',
      '  border-radius: 6px;',
      '}',
      '.ma-v3-game-item[aria-selected="true"] {',
      '  background: var(--ma-selected) !important;',
      '  color: var(--ma-heading) !important;',
      '}',
      '.ma-v3-game-main { display: flex; flex-direction: column; gap: 1px; min-width: 0; }',
      '.ma-v3-game-name { font-size: 12.5px; font-weight: 560; color: var(--ma-heading); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.ma-v3-game-meta { font-size: 11px; color: var(--ma-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.ma-v3-game-seat { font-size: 11px; color: var(--ma-muted); flex-shrink: 0; }',
      '.ma-v3-sidebar-foot { margin-top: auto; padding: 10px 6px 0; font-size: 11px; color: var(--ma-muted); display: flex; flex-direction: column; gap: 4px; }',
      /* Main stage */
      '.ma-v3-stage { min-width: 0; display: flex; flex-direction: column; min-height: 100vh; }',
      '.ma-v3-topbar {',
      '  background: var(--ma-surface);',
      '  padding: 10px 18px;',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '}',
      '.ma-v3-title-group { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; min-width: 0; }',
      '.ma-v3-h1 { margin: 0; font-size: 17px; font-weight: 650; color: var(--ma-heading); letter-spacing: -0.015em; }',
      '.ma-v3-tag { font-size: 11px; font-weight: 500; color: var(--ma-muted); background: var(--ma-selected); padding: 2px 6px; border-radius: 4px; }',
      '.ma-v3-tag-slate { color: var(--ma-slate); background: var(--ma-slate-bg); }',
      '.ma-v3-tag-amber { color: var(--ma-amber); background: var(--ma-amber-bg); }',
      '.ma-v3-tag-danger { color: var(--ma-danger); background: var(--ma-danger-bg); }',
      '.ma-v3-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }',
      '.ma-v3-btn-primary {',
      '  background: var(--ma-cta-bg) !important;',
      '  color: var(--ma-cta-ink) !important;',
      '  font-weight: 600;',
      '  padding: 6px 12px !important;',
      '}',
      '.ma-v3-btn-primary:hover:not(:disabled) { background: var(--ma-cta-hover) !important; color: var(--ma-cta-ink) !important; }',
      '.ma-v3-btn-tonal { background: var(--ma-selected) !important; color: var(--ma-heading) !important; font-weight: 500; }',
      '.ma-v3-btn-tonal:hover:not(:disabled) { background: var(--ma-hover) !important; }',
      /* Seat & Seed bar */
      '.ma-v3-subbar {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  padding: 8px 18px;',
      '  border-bottom: 1px solid var(--ma-hairline);',
      '  background: var(--ma-page);',
      '}',
      '.ma-v3-seat-group { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; background: var(--ma-surface); padding: 3px; border-radius: 7px; }',
      '.ma-v3-seat-btn { padding: 4px 10px !important; font-size: 12px !important; font-weight: 500; color: var(--ma-muted) !important; display: inline-flex; align-items: center; gap: 5px; }',
      '.ma-v3-seat-btn[aria-pressed="true"] { background: var(--ma-selected) !important; color: var(--ma-heading) !important; font-weight: 650; }',
      '.ma-v3-seat-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; flex-shrink: 0; }',
      '.ma-v3-seed-info { font-size: 11.5px; color: var(--ma-muted); display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }',
      '.ma-v3-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11.5px; }',
      /* Banner */
      '.ma-v3-banner {',
      '  margin: 10px 18px 0;',
      '  padding: 8px 12px;',
      '  border-radius: 6px;',
      '  font-size: 12.5px;',
      '  background: var(--ma-surface);',
      '  color: var(--ma-body);',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '}',
      '.ma-v3-banner[data-kind="error"] { background: var(--ma-danger-bg); color: var(--ma-danger); }',
      '.ma-v3-banner[data-kind="warn"] { background: var(--ma-amber-bg); color: var(--ma-amber); }',
      /* Board container */
      '.ma-v3-content { padding: 12px 18px 16px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }',
      '.ma-v3-board {',
      '  background: var(--ma-canvas);',
      '  border-radius: 8px;',
      '  padding: 14px;',
      '  min-height: 330px;',
      '  min-width: 0;',
      '}',
      '.ma-v3-board-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }',
      '.ma-v3-board-stats { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; font-size: 12px; color: var(--ma-muted); }',
      '.ma-v3-board-stats strong { color: var(--ma-heading); font-weight: 600; }',
      /* Anti-fog opponent row */
      '.ma-v3-opponents { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; margin-bottom: 12px; align-items: start; }',
      '.ma-v3-opp-card { background: var(--ma-surface); border-radius: 6px; padding: 9px 11px; display: flex; flex-direction: column; gap: 4px; min-width: 0; border-left: 3px solid transparent; }',
      '.ma-v3-opp-card.is-active { background: var(--ma-selected); }',
      '.ma-v3-opp-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }',
      '.ma-v3-opp-name { font-weight: 600; color: var(--ma-heading); display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; }',
      '.ma-v3-turn-pill { font-size: 10.5px; font-weight: 650; color: var(--ma-heading); background: var(--ma-tile); padding: 1px 6px; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px; }',
      '.ma-v3-turn-dot { width: 6px; height: 6px; border-radius: 50%; display: inline-block; flex-shrink: 0; }',
      '.ma-v3-delta { font-size: 10.5px; font-weight: 650; padding: 1px 5px; border-radius: 4px; display: inline-flex; align-items: center; }',
      '.ma-v3-delta.is-pos { background: var(--ma-delta-pos-bg); color: var(--ma-delta-pos-ink); }',
      '.ma-v3-delta.is-neg { background: var(--ma-delta-neg-bg); color: var(--ma-delta-neg-ink); }',
      '.ma-v3-fog-badge { font-size: 11px; color: var(--ma-slate); background: var(--ma-slate-bg); padding: 2px 6px; border-radius: 4px; display: inline-block; width: fit-content; }',
      '.ma-v3-opp-meta { font-size: 11.5px; color: var(--ma-muted); }',
      /* Tactile Playing cards (Doudizhu) — flat elevated bottom lip, zero CSS shadow */
      '.ma-v3-trick-area { background: var(--ma-surface); border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }',
      '.ma-v3-trick-area.is-special { background: var(--ma-amber-bg); border-left: 3px solid var(--ma-amber); }',
      '.ma-v3-trick-area.is-rocket { background: var(--ma-danger-bg); border-left: 3px solid var(--ma-danger); }',
      '.ma-v3-card-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }',
      '.ma-v3-card {',
      '  min-width: 44px;',
      '  height: 62px;',
      '  padding: 4px 5px !important;',
      '  background: var(--ma-tile) !important;',
      '  color: var(--ma-heading) !important;',
      '  border-radius: 6px !important;',
      '  border-bottom: 3px solid var(--ma-card-edge) !important;',
      '  font-weight: 680;',
      '  font-size: 12.5px !important;',
      '  display: inline-flex;',
      '  flex-direction: column;',
      '  align-items: stretch;',
      '  justify-content: space-between;',
      '  line-height: 1.05;',
      '  position: relative;',
      '}',
      '.ma-v3-card-corner { font-size: 10.5px; font-weight: 700; text-align: left; display: flex; align-items: center; gap: 1px; line-height: 1; }',
      '.ma-v3-card-center { font-size: 18px; font-weight: 700; text-align: center; line-height: 1; margin: 1px 0 2px; }',
      '.ma-v3-card.is-joker .ma-v3-card-center { font-size: 12px; letter-spacing: 0.02em; }',
      '.ma-v3-card.is-mini { min-width: 34px; height: 42px; padding: 3px 4px !important; border-bottom-width: 2px !important; }',
      '.ma-v3-card.is-mini .ma-v3-card-center { font-size: 13px; }',
      '.ma-v3-card.is-red { color: var(--ma-danger) !important; }',
      '.ma-v3-card.is-slate { color: var(--ma-slate) !important; }',
      '.ma-v3-card.is-back { background: var(--ma-selected) !important; color: var(--ma-muted) !important; align-items: center; justify-content: center; }',
      '.ma-v3-card.is-selected { background: var(--ma-slate-bg) !important; outline: 2px solid var(--ma-slate); outline-offset: -2px; transform: translateY(-3px); }',
      '.ma-v3-pattern-badge { font-size: 11.5px; font-weight: 680; padding: 3px 8px; border-radius: 5px; display: inline-flex; align-items: center; gap: 4px; }',
      '.ma-v3-pattern-badge.is-rocket { background: var(--ma-danger-bg); color: var(--ma-danger); }',
      '.ma-v3-pattern-badge.is-bomb { background: var(--ma-amber-bg); color: var(--ma-amber); }',
      '.ma-v3-pattern-badge.is-combo { background: var(--ma-slate-bg); color: var(--ma-slate); }',
      '.ma-v3-pattern-badge.is-win { background: var(--ma-amber-bg); color: var(--ma-amber); }',
      /* Tactile Warm Ivory Mahjong tiles */
      '.ma-v3-mj-tile {',
      '  min-width: 38px;',
      '  height: 54px;',
      '  padding: 4px 4px 5px !important;',
      '  background: var(--ma-mj-face) !important;',
      '  color: var(--ma-heading) !important;',
      '  border-radius: 5px !important;',
      '  border-bottom: 3.5px solid var(--ma-mj-edge) !important;',
      '  font-size: 13px !important;',
      '  font-weight: 700;',
      '  display: inline-flex;',
      '  flex-direction: column;',
      '  align-items: center;',
      '  justify-content: center;',
      '  gap: 1px;',
      '  line-height: 1.05;',
      '}',
      '.ma-v3-mj-top { font-size: 14px; font-weight: 750; line-height: 1; }',
      '.ma-v3-mj-bot { font-size: 10.5px; font-weight: 650; opacity: 0.88; line-height: 1; }',
      '.ma-v3-mj-tile[data-suit="crimson"] { color: var(--ma-danger) !important; }',
      '.ma-v3-mj-tile[data-suit="steel"] { color: var(--ma-slate) !important; }',
      '.ma-v3-mj-tile[data-suit="slate"] { color: var(--ma-heading) !important; }',
      '.ma-v3-mj-tile[data-suit="amber"] { color: var(--ma-amber) !important; }',
      '.ma-v3-mj-tile.is-sm { min-width: 28px; height: 34px; padding: 2px 3px 3px !important; border-bottom-width: 2px !important; }',
      '.ma-v3-mj-tile.is-sm .ma-v3-mj-top { font-size: 11px; }',
      '.ma-v3-mj-tile.is-sm .ma-v3-mj-bot { font-size: 9px; }',
      '.ma-v3-discards-row { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 4px; }',
      /* Sealed bid & Heat gauge */
      '.ma-v3-auction-spot { background: var(--ma-surface); border-radius: 6px; padding: 12px 14px; display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 14px; margin-bottom: 12px; align-items: start; }',
      '.ma-v3-lot-title { font-size: 17px; font-weight: 650; color: var(--ma-heading); margin: 2px 0 6px; }',
      '.ma-v3-heat-wrap { margin-top: 10px; display: flex; flex-direction: column; gap: 4px; }',
      '.ma-v3-heat-head { display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: var(--ma-muted); }',
      '.ma-v3-heat-track { height: 7px; background: var(--ma-track-bg); border-radius: 4px; overflow: hidden; }',
      '.ma-v3-heat-fill { height: 100%; border-radius: 4px; transition: width 240ms cubic-bezier(0.16, 1, 0.3, 1); }',
      '.ma-v3-heat-fill.is-cool { background: var(--ma-slate); }',
      '.ma-v3-heat-fill.is-warm { background: var(--ma-amber); }',
      '.ma-v3-heat-fill.is-hot { background: var(--ma-danger); }',
      '.ma-v3-bid-form { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; }',
      '.ma-v3-bid-label { font-size: 12px; font-weight: 560; color: var(--ma-heading); }',
      '.ma-v3-bid-input { width: 96px; height: 32px; padding: 0 8px; border: 1px solid var(--ma-hairline); border-radius: 6px; background: var(--ma-page); color: var(--ma-heading); font-family: inherit; font-size: 13px; font-variant-numeric: tabular-nums; }',
      /* Lantern watch */
      '.ma-v3-towers-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 12px; align-items: start; }',
      '.ma-v3-tower-card { background: var(--ma-surface); border-radius: 6px; padding: 12px; display: flex; flex-direction: column; gap: 6px; min-width: 0; border-left: 3px solid transparent; }',
      '.ma-v3-tower-card.is-candidate { background: var(--ma-tile); border-left-color: var(--ma-amber); }',
      '.ma-v3-tower-card.is-storm { background: var(--ma-danger-bg); border-left-color: var(--ma-danger); }',
      '.ma-v3-tower-title { font-size: 14px; font-weight: 650; color: var(--ma-heading); display: flex; justify-content: space-between; align-items: center; }',
      '.ma-v3-lamp-pips { display: flex; align-items: center; gap: 4px; margin-top: 2px; }',
      '.ma-v3-lamp-pip { width: 9px; height: 9px; border-radius: 50%; background: var(--ma-track-bg); display: inline-block; }',
      '.ma-v3-lamp-pip.is-lit { background: var(--ma-amber); }',
      /* Tycoon dice & stars */
      '.ma-v3-ty-cell.is-active-pos { outline: 2px solid var(--ma-slate); outline-offset: -2px; }',
      '.ma-v3-ty-stars { color: var(--ma-amber); font-size: 9.5px; letter-spacing: 0.5px; }',
      '.ma-v3-die { font-size: 24px; line-height: 1; color: var(--ma-heading); vertical-align: middle; }',
      '.ma-v3-die-num { font-size: 16px; font-weight: 700; padding: 2px 7px; border-radius: 5px; background: var(--ma-tile); color: var(--ma-heading); }',
      /* AI Step Decision & Candidate Diff Inspector */
      '.ma-v3-inspector-body { margin-top: 8px; display: flex; flex-direction: column; gap: 8px; }',
      '.ma-v3-step-pills { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }',
      '.ma-v3-step-pill { padding: 3px 8px !important; font-size: 11px !important; background: var(--ma-page) !important; color: var(--ma-muted) !important; border-radius: 5px !important; }',
      '.ma-v3-step-pill[aria-pressed="true"] { background: var(--ma-selected) !important; color: var(--ma-heading) !important; font-weight: 650; }',
      '.ma-v3-diff-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }',
      '.ma-v3-diff-chip { font-size: 11.5px; padding: 4px 8px; border-radius: 5px; display: inline-flex; align-items: center; gap: 5px; }',
      '.ma-v3-diff-chip.is-chosen { background: var(--ma-slate-bg); color: var(--ma-slate); font-weight: 650; }',
      '.ma-v3-diff-chip.is-alt { background: var(--ma-page); color: var(--ma-muted); }',
      '.ma-v3-thought-box { background: var(--ma-page); border-radius: 6px; padding: 7px 10px; font-size: 12px; color: var(--ma-body); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }',
      '.ma-v3-sfx-btn[aria-pressed="true"] { background: var(--ma-slate-bg) !important; color: var(--ma-slate) !important; font-weight: 600; }',
      /* Canvas stages */
      '.ma-v3-canvas-wrap { width: 100%; aspect-ratio: 1000 / 620; max-height: 460px; background: var(--ma-tile); border-radius: 6px; overflow: hidden; position: relative; }',
      '.ma-v3-canvas-wrap.is-tank { aspect-ratio: 24 / 14; max-height: 440px; }',
      '.ma-v3-canvas-wrap.is-zuma { aspect-ratio: 900 / 600; max-height: 440px; }',
      '.ma-v3-canvas { width: 100%; height: 100%; display: block; cursor: crosshair; }',
      /* Tycoon 8x6 ring board */
      '.ma-v3-tycoon-grid { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); grid-template-rows: repeat(6, minmax(56px, auto)); gap: 4px; margin-bottom: 12px; }',
      '.ma-v3-ty-cell { background: var(--ma-tile); border-radius: 4px; padding: 4px 5px; display: flex; flex-direction: column; justify-content: space-between; gap: 2px; min-width: 0; font-size: 10.5px; }',
      '.ma-v3-ty-stripe { height: 3px; border-radius: 2px; width: 100%; }',
      '.ma-v3-ty-name { font-weight: 600; color: var(--ma-heading); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.ma-v3-ty-price { color: var(--ma-muted); font-size: 10px; }',
      '.ma-v3-ty-tokens { display: flex; flex-wrap: wrap; gap: 2px; }',
      '.ma-v3-ty-tok { width: 14px; height: 14px; border-radius: 50%; font-size: 8.5px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; color: #FFFFFF; }',
      '.ma-v3-ty-center { grid-column: 2 / 8; grid-row: 2 / 6; background: var(--ma-surface); border-radius: 6px; padding: 12px; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; gap: 6px; }',
      /* Tables */
      '.ma-v3-table-wrap { width: 100%; overflow-x: auto; }',
      '.ma-v3-table { width: 100%; border-collapse: collapse; font-size: 12px; }',
      '.ma-v3-table th { text-align: left; font-weight: 560; color: var(--ma-muted); padding: 6px 8px; border-bottom: 1px solid var(--ma-hairline); white-space: nowrap; }',
      '.ma-v3-table td { padding: 6px 8px; border-bottom: 1px solid var(--ma-hairline); color: var(--ma-body); vertical-align: top; }',
      /* Legal action bar */
      '.ma-v3-action-bar { background: var(--ma-surface); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }',
      '.ma-v3-action-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; font-size: 12px; color: var(--ma-muted); }',
      '.ma-v3-action-list { display: flex; flex-wrap: wrap; gap: 6px; }',
      '.ma-v3-action-btn { background: var(--ma-tile) !important; color: var(--ma-heading) !important; padding: 5px 10px !important; font-size: 12px !important; }',
      '.ma-v3-action-btn.is-rec { background: var(--ma-selected) !important; font-weight: 650; }',
      '.ma-v3-action-btn:hover:not(:disabled) { background: var(--ma-hover) !important; }',
      /* Telemetry & Audit strip */
      '.ma-v3-telemetry { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; background: var(--ma-surface); border-radius: 8px; padding: 10px 14px; }',
      '.ma-v3-metric { display: flex; flex-direction: column; gap: 2px; min-width: 0; }',
      '.ma-v3-metric-k { font-size: 11px; color: var(--ma-muted); }',
      '.ma-v3-metric-v { font-size: 13.5px; font-weight: 650; color: var(--ma-heading); }',
      '.ma-v3-bar-track { height: 4px; background: var(--ma-track-bg); border-radius: 2px; overflow: hidden; margin-top: 2px; }',
      '.ma-v3-bar-fill { height: 100%; background: var(--ma-track-fill); border-radius: 2px; }',
      /* Collapsible JSON & replay */
      '.ma-v3-details { background: var(--ma-surface); border-radius: 8px; padding: 8px 12px; }',
      '.ma-v3-details summary { cursor: pointer; font-size: 12px; font-weight: 560; color: var(--ma-heading); list-style-position: inside; padding: 2px 0; }',
      '.ma-v3-pre { margin: 8px 0 0; padding: 10px; background: var(--ma-page); border-radius: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11px; line-height: 1.45; color: var(--ma-body); max-height: 240px; overflow: auto; white-space: pre-wrap; word-break: break-word; }',
      /* Private hand zone */
      '.ma-v3-private-zone { margin-top: 8px; padding: 10px 12px; background: var(--ma-surface); border-radius: 6px; }',
      '.ma-v3-section-label { font-size: 11.5px; font-weight: 600; color: var(--ma-muted); margin-bottom: 6px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }',
      '.ma-v3-offline-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; margin-top: 12px; align-items: start; }',
      '.ma-v3-offline-card { background: var(--ma-surface); border-radius: 6px; padding: 11px 12px; display: flex; flex-direction: column; gap: 4px; }',
      /* Responsive */
      '@media (max-width: 960px) {',
      '  .ma-v3-shell { grid-template-columns: 204px minmax(0, 1fr); }',
      '  .ma-v3-auction-spot { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-v3-telemetry { grid-template-columns: repeat(3, minmax(0, 1fr)); }',
      '}',
      '@media (max-width: 768px) {',
      '  .ma-v3-shell { grid-template-columns: minmax(0, 1fr); }',
      '  .ma-v3-sidebar { position: static; min-height: auto; padding: 10px 12px; border-bottom: 1px solid var(--ma-hairline); }',
      '  .ma-v3-game-list { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; }',
      '  .ma-v3-game-item { width: 100%; min-height: 44px; padding: 6px 8px !important; }',
      '  .ma-v3-game-meta, .ma-v3-sidebar-foot { display: none; }',
      '  .ma-v3-topbar, .ma-v3-subbar, .ma-v3-content { padding-left: 12px; padding-right: 12px; }',
      '  .ma-v3-banner { margin-left: 12px; margin-right: 12px; }',
      '  .ma-v3-tycoon-grid { gap: 2px; }',
      '  .ma-v3-ty-cell { padding: 3px; font-size: 9px; }',
      '  .ma-v3-ty-price { display: none; }',
      '}',
      '@media (max-width: 480px) {',
      '  .ma-v3-controls { gap: 4px; }',
      '  .ma-v3-shell button { padding: 6px 10px; font-size: 12px; }',
      '  .ma-v3-controls button, .ma-v3-seat-btn, .ma-v3-action-btn { min-height: 44px; min-width: 44px; }',
      '  .ma-v3-card, .ma-v3-mj-tile:not(.is-sm) { min-width: 44px; }',
      '  .ma-v3-game-seat { display: none; }',
      '  .ma-v3-game-item { padding: 6px 6px !important; min-height: 44px; justify-content: center; text-align: center; }',
      '  .ma-v3-game-name { font-size: 12px; }',
      '  .ma-v3-board { padding: 10px; }',
      '  .ma-v3-tycoon-grid { grid-template-rows: repeat(6, minmax(42px, auto)); }',
      '  .ma-v3-ty-name { font-size: 8.5px; }',
      '  .ma-v3-telemetry { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
      '}'
    ].join('\n');

    var el = global.document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = css;
    global.document.head.appendChild(el);
  }

  function setStatus(msg, kind) {
    state.statusMessage = msg || '';
    state.statusKind = kind || 'info';
  }

  function apiFetch(path, opts) {
    if (!state.apiBase || typeof global.fetch !== 'function') {
      return Promise.reject(new Error('OFFLINE_NO_API'));
    }
    var url = state.apiBase.replace(/\/$/, '') + path;
    var fetchOpts = Object.assign({ headers: { Accept: 'application/json' } }, opts || {});
    if (fetchOpts.body && typeof fetchOpts.body === 'object') {
      fetchOpts.headers = Object.assign({ 'Content-Type': 'application/json' }, fetchOpts.headers);
      fetchOpts.body = JSON.stringify(fetchOpts.body);
    }
    return global.fetch(url, fetchOpts).then(function (res) {
      var ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
      if (!res.ok) {
        return res.text().then(function (t) {
          var errMsg = 'HTTP ' + res.status;
          try {
            var j = JSON.parse(t);
            errMsg = j.message || j.error || errMsg;
          } catch (e) {}
          throw new Error(errMsg);
        });
      }
      if (ct.indexOf('application/json') !== -1) return res.json();
      return res.text();
    });
  }

  function normalizeGameMeta(raw) {
    var gid = pick(raw, ['game_id', 'gameId', 'id'], '');
    var base = null;
    for (var i = 0; i < ENGINE_CATALOG.length; i++) {
      if (ENGINE_CATALOG[i].game_id === gid) { base = ENGINE_CATALOG[i]; break; }
    }
    return Object.assign({}, base || {}, {
      game_id: gid,
      title_zh: pick(raw, ['title_zh', 'name', 'title'], base ? base.title_zh : gid),
      title_en: pick(raw, ['title_en', 'nameEn'], base ? base.title_en : gid),
      category: pick(raw, ['category'], base ? base.category : 'Tier-S'),
      min_seats: pick(raw, ['min_seats', 'minSeats'], base ? base.min_seats : 2),
      max_seats: pick(raw, ['max_seats', 'maxSeats'], base ? base.max_seats : 4),
      hidden_info: Boolean(pick(raw, ['hidden_info', 'hiddenInfo'], base ? base.hidden_info : false)),
      summary_zh: pick(raw, ['summary_zh', 'summary'], base ? base.summary_zh : ''),
      tier: pick(raw, ['tier'], 'tier_s'),
      score_mode: pick(raw, ['score_mode', 'scoreMode'], 'node_authoritative')
    });
  }

  function computeViewDeltas(prevView, nextView, gameId) {
    if (!nextView || typeof nextView !== 'object') return;
    var nv = nextView.board ? nextView.board : nextView;
    var players = getPlayersArray(nv);
    var scoresMap = (nv && nv.scores && typeof nv.scores === 'object') ? nv.scores : {};

    /* Score / cash / spent deltas */
    var nextScores = {};
    var nextCash = {};
    var nextSpent = {};
    var nextScoreDeltas = {};
    var nextCashDeltas = {};
    var nextSpentDeltas = {};
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      var sid = playerSeatId(p, i);
      var sc = p.score !== undefined ? Number(p.score) : (scoresMap[sid] !== undefined ? Number(scoresMap[sid]) : (p.routePoints !== undefined ? Number(p.routePoints) : NaN));
      if (Number.isFinite(sc)) {
        if (state.prevScores[sid] !== undefined) nextScoreDeltas[sid] = sc - state.prevScores[sid];
        nextScores[sid] = sc;
      }
      var cash = p.cash !== undefined ? Number(p.cash) : NaN;
      if (Number.isFinite(cash)) {
        if (state.prevCash[sid] !== undefined) nextCashDeltas[sid] = cash - state.prevCash[sid];
        nextCash[sid] = cash;
      }
      var sp = p.spent !== undefined ? Number(p.spent) : (p.spending !== undefined ? Number(p.spending) : NaN);
      if (Number.isFinite(sp)) {
        if (state.prevSpent[sid] !== undefined) nextSpentDeltas[sid] = sp - state.prevSpent[sid];
        nextSpent[sid] = sp;
      }
    }
    state.prevScores = nextScores;
    state.scoreDeltas = nextScoreDeltas;
    state.prevCash = nextCash;
    state.cashDeltas = nextCashDeltas;
    state.prevSpent = nextSpent;
    state.spentDeltas = nextSpentDeltas;

    /* Newly claimed routes (caravan / rails) */
    if (gameId === 'caravan' || gameId === 'rails') {
      var owned = {};
      var newly = {};
      var vRoutes = nv.routes;
      if (Array.isArray(vRoutes)) {
        for (var vr = 0; vr < vRoutes.length; vr++) {
          var rt = vRoutes[vr];
          if (rt && rt.id) {
            var ow = rt.ownerSeat || rt.claimedBy || rt.owner || rt.ownerBotId || null;
            if (ow) {
              owned[rt.id] = ow;
              if (!state.prevOwnedRoutes[rt.id]) newly[rt.id] = ow;
            }
          }
        }
      } else if (vRoutes && typeof vRoutes === 'object') {
        var rks = Object.keys(vRoutes);
        for (var rk = 0; rk < rks.length; rk++) {
          if (vRoutes[rks[rk]]) {
            owned[rks[rk]] = vRoutes[rks[rk]];
            if (!state.prevOwnedRoutes[rks[rk]]) newly[rks[rk]] = vRoutes[rks[rk]];
          }
        }
      }
      if (nv.lastClaim && nv.lastClaim.routeId) {
        newly[nv.lastClaim.routeId] = nv.lastClaim.seatId || owned[nv.lastClaim.routeId] || 'S0';
      }
      state.prevOwnedRoutes = owned;
      state.newlyClaimedRoutes = newly;
    }

    /* Tank HP deltas & hit burst rings */
    if (gameId === 'tank-code-as-policy' && Array.isArray(nv.tanks)) {
      var nextHp = {};
      var hpDeltas = {};
      var bursts = [];
      for (var ti = 0; ti < nv.tanks.length; ti++) {
        var tk = nv.tanks[ti];
        var tsid = pick(tk, ['botId', 'seatId', 'id'], 'S' + ti);
        var hp = Number(pick(tk, ['hp'], 0));
        if (state.prevTankHp[tsid] !== undefined && hp < state.prevTankHp[tsid]) {
          hpDeltas[tsid] = hp - state.prevTankHp[tsid];
          bursts.push({ x: Number(tk.x) || 0, y: Number(tk.y) || 0, seatId: tsid, dmg: state.prevTankHp[tsid] - hp });
        }
        nextHp[tsid] = hp;
      }
      state.prevTankHp = nextHp;
      state.tankHpDeltas = hpDeltas;
      if (bursts.length) state.tankHitBursts = bursts;
      else if (prevView && nv.round !== (prevView.board ? prevView.board.round : prevView.round)) state.tankHitBursts = [];
    }

    /* Zuma hit burst ring */
    if (gameId === 'zuma') {
      var prevRem = prevView ? Number(pick(prevView.board || prevView, ['removed'], 0)) : 0;
      var curRem = Number(pick(nv, ['removed'], 0));
      var posArr = Array.isArray(nv.positions) ? nv.positions : [];
      if (curRem > prevRem) {
        var anchor = posArr.length ? posArr[Math.floor(posArr.length / 2)] : { x: ZUMA_SHOOTER.x, y: 245, color: Number(pick(nv, ['current'], 0)) };
        state.lastZumaHit = { x: anchor.x, y: anchor.y, removedDelta: curRem - prevRem, combo: Number(pick(nv, ['combo'], 1)), color: anchor.color || 0 };
      } else if (prevView) {
        state.lastZumaHit = null;
      }
    }
  }

  function recordStepHistory(payload, preStepInfo) {
    var rTail = pick(payload, ['replayTail', 'replay_tail'], null);
    var curTel = pick(payload, ['telemetry'], state.telemetry) || {};
    var prevSnap = (preStepInfo && preStepInfo.telemetry) ? preStepInfo.telemetry : state.lastTelemetrySnapshot;

    /* Sync entries from replayTail when multiple steps executed (auto / fast-forward) */
    if (Array.isArray(rTail) && rTail.length) {
      var prevCount = state.stepHistory.length ? state.stepHistory[state.stepHistory.length - 1].tick : -1;
      var added = 0;
      for (var i = 0; i < rTail.length; i++) {
        var ev = rTail[i];
        if (!ev || typeof ev !== 'object') continue;
        var evTick = Number(ev.tick);
        if (Number.isFinite(evTick) && evTick <= prevCount) continue;
        var evTel = ev.telemetry || curTel || {};
        var evScore = Number(pick(evTel, ['score_norm', 'scoreNorm'], NaN));
        var evWin = Number(pick(evTel, ['win_prob', 'winProb'], NaN));
        var baseScore = prevSnap ? Number(pick(prevSnap, ['score_norm', 'scoreNorm'], NaN)) : NaN;
        var baseWin = prevSnap ? Number(pick(prevSnap, ['win_prob', 'winProb'], NaN)) : NaN;
        var actStr = formatActionShort(ev.action);
        var cands = [];
        if (added === 0 && preStepInfo && Array.isArray(preStepInfo.candidates) && preStepInfo.candidates.length) {
          for (var c = 0; c < preStepInfo.candidates.length; c++) {
            var cand = preStepInfo.candidates[c];
            if (cand.id !== actStr && cand.label !== actStr) cands.push(cand);
            if (cands.length >= 3) break;
          }
        }
        var chosenLabel = actStr;
        if (added === 0 && preStepInfo && Array.isArray(preStepInfo.candidates)) {
          for (var m = 0; m < preStepInfo.candidates.length; m++) {
            if (preStepInfo.candidates[m].id === actStr || preStepInfo.candidates[m].label === actStr) {
              chosenLabel = preStepInfo.candidates[m].label;
              break;
            }
          }
        }
        state.stepHistory.push({
          stepNo: state.stepHistory.length + 1,
          tick: Number.isFinite(evTick) ? evTick : state.tick,
          seatId: ev.seat_id || ev.seatId || state.viewerSeat,
          chosenId: actStr,
          chosenLabel: chosenLabel,
          candidates: cands,
          scoreNorm: Number.isFinite(evScore) ? evScore : null,
          scoreDelta: (Number.isFinite(evScore) && Number.isFinite(baseScore)) ? (evScore - baseScore) : null,
          winProb: Number.isFinite(evWin) ? evWin : null,
          winProbDelta: (Number.isFinite(evWin) && Number.isFinite(baseWin)) ? ((evWin - baseWin) * 100) : null,
          thoughtSummary: ev.thought_summary || (preStepInfo && preStepInfo.thought) || '',
          obsHash: ev.obs_hash || ''
        });
        prevSnap = evTel;
        added++;
      }
      if (state.stepHistory.length > 16) state.stepHistory = state.stepHistory.slice(-16);
      if (added > 0) state.selectedHistoryIdx = state.stepHistory.length - 1;
    } else if (preStepInfo && preStepInfo.appliedLabel) {
      var scNow = Number(pick(curTel, ['score_norm', 'scoreNorm'], NaN));
      var wpNow = Number(pick(curTel, ['win_prob', 'winProb'], NaN));
      var scPrev = prevSnap ? Number(pick(prevSnap, ['score_norm', 'scoreNorm'], NaN)) : NaN;
      var wpPrev = prevSnap ? Number(pick(prevSnap, ['win_prob', 'winProb'], NaN)) : NaN;
      var alts = (preStepInfo.candidates || []).filter(function (x) {
        return x.label !== preStepInfo.appliedLabel && x.id !== preStepInfo.appliedLabel;
      }).slice(0, 3);
      state.stepHistory.push({
        stepNo: state.stepHistory.length + 1,
        tick: state.tick,
        seatId: preStepInfo.seatId || state.viewerSeat,
        chosenId: preStepInfo.appliedLabel,
        chosenLabel: preStepInfo.appliedLabel,
        candidates: alts,
        scoreNorm: Number.isFinite(scNow) ? scNow : null,
        scoreDelta: (Number.isFinite(scNow) && Number.isFinite(scPrev)) ? (scNow - scPrev) : null,
        winProb: Number.isFinite(wpNow) ? wpNow : null,
        winProbDelta: (Number.isFinite(wpNow) && Number.isFinite(wpPrev)) ? ((wpNow - wpPrev) * 100) : null,
        thoughtSummary: payload.thought_summary || preStepInfo.thought || '',
        obsHash: ''
      });
      if (state.stepHistory.length > 16) state.stepHistory = state.stepHistory.slice(-16);
      state.selectedHistoryIdx = state.stepHistory.length - 1;
    }
    state.lastTelemetrySnapshot = curTel;
  }

  function snapshotLegalCandidates() {
    var list = state.legalActions || [];
    var out = [];
    for (var i = 0; i < Math.min(8, list.length); i++) {
      var a = list[i];
      out.push({
        id: String((a && a.id !== undefined) ? a.id : formatActionShort(a)),
        label: formatActionShort(a)
      });
    }
    return out;
  }

  function ingestRoomPayload(payload, preStepInfo) {
    if (!payload || typeof payload !== 'object') return;
    var prevView = state.view;
    state.room = payload;
    state.roomId = pick(payload, ['room_id', 'roomId', 'id'], state.roomId);
    state.selectedGameId = pick(payload, ['game_id', 'gameId'], state.selectedGameId);
    state.seats = pick(payload, ['seats'], state.seats);
    if (!Array.isArray(state.seats)) state.seats = [];
    if (state.seats.length && state.seats.indexOf(state.viewerSeat) === -1) {
      state.viewerSeat = pick(payload, ['viewer_seat', 'viewerSeat'], state.seats[0]);
      if (state.seats.indexOf(state.viewerSeat) === -1) state.viewerSeat = state.seats[0];
    }
    var viewSeat = pick(payload, ['viewer_seat', 'viewerSeat'], null);
    if (viewSeat && state.seats.indexOf(viewSeat) !== -1) state.viewerSeat = viewSeat;

    state.view = pick(payload, ['view'], state.view);
    state.legalActions = pick(payload, ['legal_actions', 'legalActions'], []);
    if (!Array.isArray(state.legalActions)) state.legalActions = [];
    state.telemetry = pick(payload, ['telemetry'], state.telemetry);
    state.summary = pick(payload, ['summary'], state.summary);
    state.activeSeats = pick(payload, ['active_seats', 'activeSeats'], pick(state.summary, ['activeSeats', 'active_seats'], []));
    if (!Array.isArray(state.activeSeats)) state.activeSeats = [];
    state.seedCommitment = pick(payload, ['seed_commitment', 'seedCommitment'], state.seedCommitment);
    state.byteSize = Number(pick(payload, ['byte_size', 'byteSize'], state.byteSize)) || 0;
    state.maxBytes = Number(pick(payload, ['maxBytesPerRoom', 'max_bytes_per_room', 'max_bytes', 'maxBytes'], MAX_ROOM_BYTES)) || MAX_ROOM_BYTES;
    state.expiresAt = pick(payload, ['expires_at', 'expiresAt'], state.expiresAt);
    state.tick = Number(pick(payload, ['tick'], state.tick)) || 0;
    state.stepIndex = Number(pick(payload, ['step_index', 'stepIndex'], state.stepIndex)) || 0;
    state.done = Boolean(pick(payload, ['done'], false));
    if (payload.thought_summary) state.lastThought = String(payload.thought_summary);

    var rTail = pick(payload, ['replayTail', 'replay_tail'], null);
    if (Array.isArray(rTail) && rTail.length) {
      state.replayTail = rTail.slice(-24);
      var lastEv = rTail[rTail.length - 1];
      if (!payload.thought_summary && lastEv && lastEv.thought_summary) {
        state.lastThought = String(lastEv.thought_summary);
      }
    } else {
      var events = pick(payload, ['events'], []);
      if (Array.isArray(events) && events.length) {
        for (var i = 0; i < events.length; i++) {
          state.replayTail.push(events[i]);
        }
        if (state.replayTail.length > 24) state.replayTail = state.replayTail.slice(-24);
      }
    }

    computeViewDeltas(prevView, state.view, state.selectedGameId);
    if (preStepInfo) recordStepHistory(payload, preStepInfo);
    else if (!state.lastTelemetrySnapshot && state.telemetry) state.lastTelemetrySnapshot = state.telemetry;
  }

  function currentGameMeta() {
    for (var i = 0; i < state.games.length; i++) {
      if (state.games[i].game_id === state.selectedGameId) return state.games[i];
    }
    return ENGINE_CATALOG[0];
  }

  function loadGamesAndStart(gameId) {
    if (!state.apiBase) {
      state.online = false;
      state.offlineReason = '当前为离线 file:// 预览，未连接本地 Node 真内核服务。';
      render();
      return Promise.resolve();
    }
    setStatus('正在连接本地 Node 真内核服务…', 'info');
    render();
    return apiFetch('/games').then(function (data) {
      var list = Array.isArray(data) ? data : pick(data, ['games'], []);
      if (Array.isArray(list) && list.length) {
        state.games = list.map(normalizeGameMeta);
      }
      state.online = true;
      state.offlineReason = '';
      var target = gameId || state.selectedGameId || (state.games[0] && state.games[0].game_id) || 'doudizhu';
      return createRoom(target);
    }).catch(function () {
      state.online = false;
      state.offlineReason = '未检测到运行中的预览服务。启动命令：node preview-server.mjs（默认监听 127.0.0.1:3892）。';
      setStatus('', 'info');
      render();
    });
  }

  function createRoom(gameId, seedOverride) {
    var gid = gameId || state.selectedGameId;
    var meta = null;
    for (var i = 0; i < state.games.length; i++) {
      if (state.games[i].game_id === gid) { meta = state.games[i]; break; }
    }
    var seatCount = meta ? meta.min_seats : 3;
    if (gid === 'caravan') seatCount = 3;
    if (gid === 'mahjong') seatCount = 4;
    if (gid === 'doudizhu') seatCount = 3;
    if (gid === 'zuma') seatCount = 1;
    if (gid === 'tank-code-as-policy') seatCount = 4;

    var actors = [];
    for (var a = 0; a < seatCount; a++) {
      actors.push({ seat_id: 'S' + a, kind: a === 0 ? 'human' : 'llm', model_id: a === 0 ? 'Human' : DEFAULT_ACTORS[a % DEFAULT_ACTORS.length] });
    }
    var seed = seedOverride !== undefined ? seedOverride : (20261226 + Math.floor(Date.now() % 10000));
    state.busy = true;
    state.replayTail = [];
    state.replayPreviewText = '';
    state.selectedCardIds = [];
    state.lastThought = '';
    state.bidInputValue = '';
    resetRoundTracking();
    setStatus('正在创建 ' + (meta ? meta.title_zh : gid) + ' 对局…', 'info');
    render();

    return apiFetch('/rooms', {
      method: 'POST',
      body: {
        game_id: gid,
        seed: seed,
        seat_count: seatCount,
        viewer_seat: 'S0',
        actors: actors
      }
    }).then(function (data) {
      state.busy = false;
      state.online = true;
      state.viewerSeat = 'S0';
      ingestRoomPayload(data);
      setStatus('已创建确定性房间 ' + shortHash(state.roomId) + '（' + (meta ? meta.title_zh : gid) + '）', 'info');
      render();
      return data;
    }).catch(function (err) {
      state.busy = false;
      setStatus('创建对局失败：' + (err && err.message ? err.message : '未知错误'), 'error');
      render();
    });
  }

  function switchSeat(seatId) {
    if (!state.roomId || !state.online) {
      state.viewerSeat = seatId;
      render();
      return Promise.resolve();
    }
    state.busy = true;
    state.viewerSeat = seatId;
    render();
    return apiFetch('/rooms/' + encodeURIComponent(state.roomId) + '?seat=' + encodeURIComponent(seatId)).then(function (data) {
      state.busy = false;
      ingestRoomPayload(data);
      state.viewerSeat = seatId;
      setStatus('已切换至视角 ' + seatId + '（已通过 projectForSeat 重新裁剪视图）', 'info');
      render();
    }).catch(function (err) {
      state.busy = false;
      setStatus('切换视角失败：' + err.message, 'error');
      render();
    });
  }

  function sendStep(actionObj, mode, thought) {
    if (!state.roomId || !state.online || state.busy) return Promise.resolve();
    var actSeat = (state.activeSeats.length && state.activeSeats.indexOf(state.viewerSeat) !== -1)
      ? state.viewerSeat
      : (state.activeSeats[0] || state.viewerSeat);
    var preStep = {
      seatId: actSeat,
      candidates: snapshotLegalCandidates(),
      telemetry: state.telemetry,
      thought: thought || '',
      appliedLabel: formatActionShort(actionObj)
    };

    state.busy = true;
    render();
    var payload = {
      seat_id: actSeat,
      viewer_seat: state.viewerSeat,
      mode: mode || 'human'
    };
    if (actionObj !== undefined && actionObj !== null) payload.action = actionObj;
    if (thought) payload.thought_summary = thought;

    return apiFetch('/rooms/' + encodeURIComponent(state.roomId) + '/step', {
      method: 'POST',
      body: payload
    }).then(function (data) {
      state.busy = false;
      var applied = pick(data, ['applied_action', 'appliedAction'], null);
      if (applied) preStep.appliedLabel = formatActionShort(applied);
      ingestRoomPayload(data, data && data.ok === false ? null : preStep);
      if (data && data.ok === false) {
        setStatus('动作未通过：' + (data.error || '非法操作'), 'warn');
      } else {
        NodeSFX.play(NodeSFX.sfxForGame(state.selectedGameId));
        setStatus('已执行 ' + (applied ? formatActionShort(applied) : '一步') + ' · Tick ' + state.tick, 'info');
      }
      render();
    }).catch(function (err) {
      state.busy = false;
      setStatus('执行失败：' + err.message, 'error');
      render();
    });
  }

  function runAutoSteps(steps) {
    if (!state.roomId || !state.online || state.busy) return Promise.resolve();
    var preStep = {
      seatId: state.activeSeats[0] || state.viewerSeat,
      candidates: snapshotLegalCandidates(),
      telemetry: state.telemetry,
      thought: ''
    };
    state.busy = true;
    render();
    return apiFetch('/rooms/' + encodeURIComponent(state.roomId) + '/auto', {
      method: 'POST',
      body: { steps: steps, viewer_seat: state.viewerSeat }
    }).then(function (data) {
      state.busy = false;
      ingestRoomPayload(data, preStep);
      NodeSFX.play(NodeSFX.sfxForGame(state.selectedGameId));
      setStatus('AI 已快进 ' + steps + ' 步 · 当前 Step ' + state.stepIndex + ' / Tick ' + state.tick, 'info');
      render();
    }).catch(function (err) {
      state.busy = false;
      setStatus('AI 快进失败：' + err.message, 'error');
      render();
    });
  }

  function exportReplayV2() {
    if (!state.roomId || !state.online) return Promise.resolve();
    return apiFetch('/rooms/' + encodeURIComponent(state.roomId) + '/replay').then(function (text) {
      state.replayPreviewText = String(text || '');
      try {
        if (global.Blob && global.URL && global.URL.createObjectURL && global.document) {
          var blob = new global.Blob([state.replayPreviewText], { type: 'application/x-ndjson;charset=utf-8' });
          var a = global.document.createElement('a');
          var objUrl = global.URL.createObjectURL(blob);
          a.href = objUrl;
          a.download = state.selectedGameId + '-' + state.roomId + '.v2.jsonl';
          global.document.body.appendChild(a);
          a.click();
          global.document.body.removeChild(a);
          setTimeout(function () { try { global.URL.revokeObjectURL(objUrl); } catch (e) {} }, 1000);
        }
      } catch (e) {}
      var lineCount = state.replayPreviewText.trim() ? state.replayPreviewText.trim().split('\n').length : 0;
      setStatus('已导出 Replay v2 JSONL（共 ' + lineCount + ' 行，无私钥明文）', 'info');
      render();
    }).catch(function (err) {
      setStatus('导出失败：' + err.message, 'error');
      render();
    });
  }

  function formatActionShort(a) {
    if (a === null || a === undefined) return '';
    if (typeof a === 'string') return a;
    if (typeof a === 'object') {
      if (a.label) return String(a.label);
      if (a.id) return String(a.id);
      if (a.type) return String(a.type);
      try { return JSON.stringify(a); } catch (e) { return 'action'; }
    }
    return String(a);
  }

  /* Helper to locate seat entry inside view.players */
  function getPlayersArray(view) {
    if (!view || typeof view !== 'object') return [];
    if (Array.isArray(view.players)) return view.players;
    if (view.seats && typeof view.seats === 'object' && !Array.isArray(view.seats)) {
      return Object.keys(view.seats).map(function (k) {
        return Object.assign({ id: k, seatId: k }, view.seats[k]);
      });
    }
    if (Array.isArray(view.seats)) return view.seats;
    return [];
  }

  function playerSeatId(p, idx) {
    return pick(p, ['seatId', 'seat_id', 'botId', 'bot_id', 'id'], 'S' + idx);
  }

  /* ========= Per-Engine Real Interactive Renderers ========= */

  function renderOfflineStage(meta) {
    var html = [];
    html.push('<div class="ma-v3-board">');
    html.push('  <div class="ma-v3-board-head">');
    html.push('    <div><strong style="color:var(--ma-heading);font-size:14px;">' + esc(meta.title_zh) + ' · ' + esc(meta.title_en) + '</strong>');
    html.push('    <span class="ma-v3-tag ma-v3-tag-amber" style="margin-left:8px;">离线模式</span></div>');
    html.push('    <span class="ma-v3-tag">需要本地 Node 真内核服务</span>');
    html.push('  </div>');
    html.push('  <p style="margin:0 0 10px;max-width:68ch;">' + esc(state.offlineReason || '未连接 /api/v3/node-arena 后端。为保证诚实证据，离线态不伪造实时对局数据。') + '</p>');
    html.push('  <div class="ma-v3-pre ma-v3-mono" style="margin-top:0;display:inline-block;">node preview-server.mjs   # 启动 127.0.0.1:3892 并打开 /preview.html</div>');
    html.push('  <div class="ma-v3-offline-grid">');
    for (var i = 0; i < state.games.length; i++) {
      var g = state.games[i];
      html.push('    <div class="ma-v3-offline-card">');
      html.push('      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">');
      html.push('        <strong style="color:var(--ma-heading);font-size:13px;">' + esc(g.title_zh) + '</strong>');
      html.push('        <span class="ma-v3-tag' + (g.hidden_info ? ' ma-v3-tag-slate' : '') + '">' + (g.hidden_info ? '防雾暗牌' : '公开确定') + '</span>');
      html.push('      </div>');
      html.push('      <div style="font-size:11.5px;color:var(--ma-muted);" class="ma-v3-num">' + esc(g.category) + ' · ' + g.min_seats + (g.max_seats > g.min_seats ? '–' + g.max_seats : '') + ' 人</div>');
      html.push('      <div style="font-size:11.5px;color:var(--ma-body);">' + esc(g.summary_zh) + '</div>');
      html.push('    </div>');
    }
    html.push('  </div>');
    html.push('</div>');
    return html.join('');
  }

  function renderPokerCardHtml(rawCard, opts) {
    opts = opts || {};
    var fc = formatPokerCard(rawCard);
    var cls = 'ma-v3-card';
    if (fc.red) cls += ' is-red';
    else if (fc.joker) cls += ' is-slate';
    if (fc.joker) cls += ' is-joker';
    if (opts.mini) cls += ' is-mini';
    if (opts.selected) cls += ' is-selected';
    var inner = fc.joker
      ? ('<span class="ma-v3-card-corner">' + esc(fc.suit) + '</span><span class="ma-v3-card-center">' + esc(fc.rank) + '</span>')
      : ('<span class="ma-v3-card-corner">' + esc(fc.rank || fc.text) + '<span>' + esc(fc.suit) + '</span></span><span class="ma-v3-card-center">' + esc(fc.suit || fc.text) + '</span>');
    if (opts.button) {
      return '<button type="button" class="' + cls + '" data-ma-card="' + esc(opts.cid) + '" aria-pressed="' + (opts.selected ? 'true' : 'false') + '" aria-label="' + esc(fc.text) + '">' + inner + '</button>';
    }
    return '<span class="' + cls + '" aria-label="' + esc(fc.text) + '">' + inner + '</span>';
  }

  function renderMahjongTileHtml(rawTile, opts) {
    opts = opts || {};
    var ft = formatMahjongTile(rawTile);
    var cls = 'ma-v3-mj-tile' + (opts.small ? ' is-sm' : '');
    var inner = ft.bottom
      ? ('<span class="ma-v3-mj-top">' + esc(ft.top) + '</span><span class="ma-v3-mj-bot">' + esc(ft.bottom) + '</span>')
      : ('<span class="ma-v3-mj-top">' + esc(ft.top) + '</span>');
    if (opts.button) {
      return '<button type="button" class="' + cls + '" data-suit="' + ft.suit + '" data-ma-tile="' + esc(ft.text) + '" aria-label="' + esc(ft.text) + '">' + inner + '</button>';
    }
    return '<span class="' + cls + '" data-suit="' + ft.suit + '" aria-label="' + esc(ft.text) + '">' + inner + '</span>';
  }

  function renderDoudizhuBoard(view) {
    var players = getPlayersArray(view);
    var landlord = pick(view, ['landlordSeat', 'landlord', 'landlordBotId'], null);
    var bottomCards = pick(view, ['bottom', 'bottomCards', 'bottom_cards', 'kitty'], null);
    var bottomRevealed = Boolean(pick(view, ['bottomRevealed'], Array.isArray(bottomCards) && bottomCards.length > 0)) && Array.isArray(bottomCards) && bottomCards.length > 0;
    var bottomCount = bottomRevealed ? bottomCards.length : Number(pick(view, ['bottomCount', 'bottom_count'], 3));
    var multiplier = Number(pick(view, ['multiplier'], 1));
    var bombs = Number(pick(view, ['bombs', 'bombCount'], 0));
    var lastPlay = pick(view, ['lastPlay', 'last_play', 'trick', 'currentTrick'], null);
    var phase = pick(view, ['phase'], 'play');
    var ownHand = pick(view, ['hand', 'ownHand', 'own_hand'], null);
    var scoresMap = (view && view.scores && typeof view.scores === 'object') ? view.scores : {};
    var pattern = classifyDoudizhuTrick(lastPlay, view);
    var winners = Array.isArray(view && view.winners) ? view.winners : [];

    var html = ['<div class="ma-v3-board">'];
    html.push('<div class="ma-v3-board-head">');
    html.push('  <div class="ma-v3-board-stats ma-v3-num">');
    html.push('    <span>阶段 <strong>' + esc(phaseLabel(phase)) + '</strong></span>');
    html.push('    <span>倍数 <strong>×' + multiplier + '</strong></span>');
    html.push('    <span>炸弹 <strong>' + bombs + '</strong></span>');
    if (landlord) html.push('    <span>地主 <strong>' + esc(landlord) + '</strong></span>');
    if (state.done || winners.length) {
      html.push('    <span class="ma-v3-pattern-badge is-win">🏆 胜出：' + esc(winners.length ? winners.join('、') : '已结算') + '</span>');
    } else if (bombs > 0) {
      html.push('    <span class="ma-v3-pattern-badge is-bomb">💥 炸弹 ×' + bombs + '</span>');
    }
    html.push('  </div>');
    html.push('  <div style="display:flex;align-items:center;gap:5px;">');
    html.push('    <span style="font-size:11.5px;color:var(--ma-muted);">底牌</span>');
    if (bottomRevealed) {
      for (var b = 0; b < bottomCards.length; b++) {
        html.push(renderPokerCardHtml(bottomCards[b], { mini: true }));
      }
    } else {
      for (var bk = 0; bk < bottomCount; bk++) {
        html.push('<span class="ma-v3-card is-back is-mini" aria-label="底牌未揭晓">🂠</span>');
      }
      html.push('<span class="ma-v3-fog-badge">底牌已隐藏</span>');
    }
    html.push('  </div>');
    html.push('</div>');

    /* Opponent cards */
    html.push('<div class="ma-v3-opponents">');
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      var sid = playerSeatId(p, i);
      if (sid === state.viewerSeat) {
        if (!Array.isArray(ownHand) && Array.isArray(p.hand)) ownHand = p.hand;
        continue;
      }
      var hCount = Array.isArray(p.hand) ? p.hand.length : Number(pick(p, ['handCount', 'hand_count', 'cardCount'], 0));
      var role = pick(p, ['role'], landlord === sid ? '地主' : (landlord ? '农民' : '待定'));
      if (role === 'landlord') role = '地主';
      if (role === 'farmer') role = '农民';
      var isTurn = state.activeSeats.indexOf(sid) !== -1;
      var sCol = seatColor(sid);
      var pSc = p.score !== undefined ? p.score : scoresMap[sid];
      html.push('<div class="ma-v3-opp-card' + (isTurn ? ' is-active' : '') + '"' + (isTurn ? (' style="border-left-color:' + sCol + ';"') : '') + '>');
      html.push('  <div class="ma-v3-opp-head">');
      html.push('    <span class="ma-v3-opp-name"><span class="ma-v3-seat-dot" style="background:' + sCol + '"></span>' + esc(sid) + renderTurnBadge(isTurn, sCol) + '</span>');
      html.push('    <span style="display:inline-flex;align-items:center;gap:4px;"><span class="ma-v3-tag' + (role === '地主' ? ' ma-v3-tag-amber' : '') + '">' + esc(role) + '</span>' + renderDeltaPill(state.scoreDeltas[sid]) + '</span>');
      html.push('  </div>');
      html.push('  <span class="ma-v3-fog-badge ma-v3-num">暗牌已保护 · ' + hCount + ' 张' + (hCount > 0 && hCount <= 2 ? ' · 报单警报!' : '') + '</span>');
      if (p.bid !== undefined && p.bid !== null) {
        html.push('  <div class="ma-v3-opp-meta ma-v3-num">叫分：' + esc(p.bid) + (pSc !== undefined ? (' · 分 ' + esc(pSc)) : '') + '</div>');
      }
      html.push('</div>');
    }
    html.push('</div>');

    /* Played trick area */
    var trickCls = 'ma-v3-trick-area' + (pattern && pattern.kind === 'rocket' ? ' is-rocket' : (pattern && pattern.kind === 'bomb' ? ' is-special' : ''));
    html.push('<div class="' + trickCls + '">');
    html.push('  <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">');
    html.push('    <span style="font-size:12px;color:var(--ma-muted);">当前桌牌</span>');
    var trickCards = (lastPlay && Array.isArray(lastPlay.cards)) ? lastPlay.cards : [];
    if (trickCards.length) {
      var fromSeat = pick(lastPlay, ['botId', 'seatId', 'seat_id', 'by'], '');
      if (fromSeat) html.push('<span class="ma-v3-tag" style="display:inline-flex;align-items:center;gap:4px;"><span class="ma-v3-turn-dot" style="background:' + seatColor(fromSeat) + ';"></span>' + esc(fromSeat) + '</span>');
      if (pattern) {
        var pCls = pattern.kind === 'rocket' ? 'is-rocket' : (pattern.kind === 'bomb' ? 'is-bomb' : 'is-combo');
        html.push('<span class="ma-v3-pattern-badge ' + pCls + '">' + esc(pattern.text) + '</span>');
      }
      html.push('<div class="ma-v3-card-row">');
      for (var tc = 0; tc < trickCards.length; tc++) {
        html.push(renderPokerCardHtml(trickCards[tc]));
      }
      html.push('</div>');
    } else {
      html.push('<span style="font-size:12px;color:var(--ma-muted);">暂无已出牌型（先手出牌或叫分阶段）</span>');
    }
    html.push('  </div>');
    var bidInfo = pick(view, ['bids', 'history'], null);
    if (Array.isArray(bidInfo) && bidInfo.length) {
      html.push('<div class="ma-v3-opp-meta ma-v3-num">近期叫分：' + esc(bidInfo.slice(-3).map(function (h) {
        if (typeof h !== 'object' || !h) return String(h);
        var who = h.seatId || h.botId || '';
        var val = h.amount !== undefined ? (Number(h.amount) === 0 ? '不叫' : (h.amount + '分')) : (h.action || h.bid || h.label || '');
        return who + ':' + val;
      }).join(' · ')) + '</div>');
    }
    html.push('</div>');

    /* Viewer own hand */
    var sortedHand = Array.isArray(ownHand) ? ownHand.slice().sort(function (a, b) {
      var na = typeof a === 'number' ? a : (a && a.id);
      var nb = typeof b === 'number' ? b : (b && b.id);
      if (typeof na === 'number' && typeof nb === 'number') return pokerRank(na) - pokerRank(nb) || na - nb;
      return 0;
    }) : [];
    var viewerRole = landlord === state.viewerSeat ? '地主' : (landlord ? '农民' : '待定');
    var viewerTurn = state.activeSeats.indexOf(state.viewerSeat) !== -1;
    var viewerCol = seatColor(state.viewerSeat);
    html.push('<div class="ma-v3-private-zone"' + (viewerTurn ? (' style="border-left:3px solid ' + viewerCol + ';"') : '') + '>');
    html.push('  <div class="ma-v3-section-label ma-v3-num">我的手牌（' + esc(state.viewerSeat) + ' · ' + esc(viewerRole) + '）· 共 ' + sortedHand.length + ' 张 <span class="ma-v3-tag ma-v3-tag-slate">仅本席可见</span>' + renderTurnBadge(viewerTurn, viewerCol) + renderDeltaPill(state.scoreDeltas[state.viewerSeat]) + '</div>');
    if (sortedHand.length) {
      html.push('  <div class="ma-v3-card-row">');
      for (var h = 0; h < sortedHand.length; h++) {
        var rawCard = sortedHand[h];
        var cid = typeof rawCard === 'number' ? rawCard : (rawCard && rawCard.id !== undefined ? rawCard.id : rawCard);
        var sel = state.selectedCardIds.indexOf(cid) !== -1;
        html.push(renderPokerCardHtml(rawCard, { button: true, cid: cid, selected: sel }));
      }
      html.push('  </div>');
    } else {
      html.push('  <div style="font-size:12px;color:var(--ma-muted);">当前视图无手牌（可能已出完或处于结算态）。</div>');
    }
    html.push('</div>');
    html.push('</div>');
    return html.join('');
  }

  function renderMahjongBoard(view) {
    var players = getPlayersArray(view);
    var wallRemaining = pick(view, ['wallRemaining', 'wall_remaining', 'wallCount', 'remainingTiles'], null);
    var wind = pick(view, ['wind', 'roundWind', 'prevailingWind'], '东');
    var round = pick(view, ['round', 'handNumber'], 1);
    var dealer = pick(view, ['dealer', 'dealerSeat', 'dealerBotId'], 'S0');
    var phase = pick(view, ['phase'], 'play');
    var ownHand = pick(view, ['hand', 'ownHand', 'own_hand'], null);
    var ownMelds = pick(view, ['melds', 'ownMelds'], null);
    var winners = Array.isArray(view && view.winners) ? view.winners : [];
    var meldTypeZh = { chow: '吃', pung: '碰', kong: '杠', chi: '吃', peng: '碰', gang: '杠' };

    var html = ['<div class="ma-v3-board">'];
    html.push('<div class="ma-v3-board-head">');
    html.push('  <div class="ma-v3-board-stats ma-v3-num">');
    var roundNum = Number(round);
    var roundDisplay = Number.isFinite(roundNum) && roundNum >= 0 ? (roundNum === 0 ? 1 : roundNum) : round;
    html.push('    <span>风圈 <strong>' + esc(windLabel(wind)) + '风 · 第 ' + esc(roundDisplay) + ' 局</strong></span>');
    html.push('    <span>庄家 <strong>' + esc(dealer) + '</strong></span>');
    html.push('    <span>阶段 <strong>' + esc(phaseLabel(phase)) + '</strong></span>');
    if (state.done || winners.length) {
      html.push('    <span class="ma-v3-pattern-badge is-win">🏆 和牌结算' + (winners.length ? ('：' + esc(winners.join('、'))) : '') + '</span>');
    } else if (String(phase).toLowerCase() === 'claim') {
      html.push('    <span class="ma-v3-pattern-badge is-combo">🀄 吃碰杠胡响应窗口</span>');
    }
    html.push('  </div>');
    html.push('  <span class="ma-v3-tag ma-v3-tag-slate ma-v3-num">牌墙剩余 ' + (wallRemaining !== null ? esc(wallRemaining) + ' 张' : '—') + '（牌序已隐藏）</span>');
    html.push('</div>');

    /* Opponent seats & public discards */
    var flatDiscards = Array.isArray(view.discards) ? view.discards : [];
    var discardsBySeat = {};
    for (var fd = 0; fd < flatDiscards.length; fd++) {
      var item = flatDiscards[fd];
      if (item && typeof item === 'object') {
        var db = item.botId || item.seatId || item.seat_id || '';
        if (!discardsBySeat[db]) discardsBySeat[db] = [];
        discardsBySeat[db].push(item.tile !== undefined ? item.tile : item);
      }
    }
    var scoresMap = (view && view.scores && typeof view.scores === 'object') ? view.scores : {};

    html.push('<div class="ma-v3-opponents">');
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      var sid = playerSeatId(p, i);
      if (sid === state.viewerSeat) {
        if (!Array.isArray(ownHand) && Array.isArray(p.hand)) ownHand = p.hand;
        if (!Array.isArray(ownMelds) && Array.isArray(p.melds)) ownMelds = p.melds;
      }
      var hCount = Array.isArray(p.hand) ? p.hand.length : Number(pick(p, ['handCount', 'hand_count', 'tileCount'], 0));
      var discards = Array.isArray(p.discards) ? p.discards : (discardsBySeat[sid] || []);
      var melds = Array.isArray(p.melds) ? p.melds : [];
      var isSelf = sid === state.viewerSeat;
      var isTurn = state.activeSeats.indexOf(sid) !== -1;
      var sCol = seatColor(sid);
      var pScore = p.score !== undefined ? p.score : (scoresMap[sid] !== undefined ? scoresMap[sid] : 0);
      html.push('<div class="ma-v3-opp-card' + (isTurn ? ' is-active' : '') + '"' + (isTurn ? (' style="border-left-color:' + sCol + ';"') : '') + '>');
      html.push('  <div class="ma-v3-opp-head">');
      html.push('    <span class="ma-v3-opp-name"><span class="ma-v3-seat-dot" style="background:' + sCol + '"></span>' + esc(sid) + (isSelf ? '（我）' : '') + renderTurnBadge(isTurn, sCol) + '</span>');
      html.push('    <span class="ma-v3-num" style="font-size:11px;color:var(--ma-muted);display:inline-flex;align-items:center;gap:4px;">得分 <strong style="color:var(--ma-heading);">' + esc(pScore) + '</strong>' + renderDeltaPill(state.scoreDeltas[sid]) + '</span>');
      html.push('  </div>');
      if (!isSelf) {
        html.push('  <span class="ma-v3-fog-badge ma-v3-num">暗牌已保护 · ' + hCount + ' 张</span>');
      } else {
        html.push('  <span class="ma-v3-tag ma-v3-num">当前视角 · ' + hCount + ' 张</span>');
      }
      if (melds.length) {
        html.push('  <div class="ma-v3-opp-meta">副露：' + esc(melds.map(function (m) {
          var ts = Array.isArray(m.cards) ? m.cards : (Array.isArray(m.tiles) ? m.tiles : (Array.isArray(m) ? m : []));
          var prefix = m && m.type ? ((meldTypeZh[String(m.type).toLowerCase()] || m.type) + ' ') : '';
          return prefix + ts.map(function (t) { return formatMahjongTile(t).text; }).join(' ');
        }).join(' / ')) + '</div>');
      }
      html.push('  <div class="ma-v3-opp-meta">弃牌（' + discards.length + '）</div>');
      html.push('  <div class="ma-v3-discards-row">');
      for (var d = 0; d < discards.length; d++) {
        html.push(renderMahjongTileHtml(discards[d], { small: true }));
      }
      if (!discards.length) html.push('<span style="font-size:11px;color:var(--ma-muted);">暂无</span>');
      html.push('  </div>');
      html.push('</div>');
    }
    html.push('</div>');

    /* Viewer private hand */
    var handArr = Array.isArray(ownHand) ? ownHand.slice().sort(function (a, b) {
      if (typeof a === 'number' && typeof b === 'number') return a - b;
      return 0;
    }) : [];
    var viewerTurn = state.activeSeats.indexOf(state.viewerSeat) !== -1;
    var viewerCol = seatColor(state.viewerSeat);
    html.push('<div class="ma-v3-private-zone"' + (viewerTurn ? (' style="border-left:3px solid ' + viewerCol + ';"') : '') + '>');
    html.push('  <div class="ma-v3-section-label ma-v3-num">我的暗手（' + esc(state.viewerSeat) + '）· ' + handArr.length + ' 张 <span class="ma-v3-tag ma-v3-tag-slate">仅本席可见</span>' + renderTurnBadge(viewerTurn, viewerCol) + '</div>');
    if (handArr.length) {
      html.push('  <div class="ma-v3-card-row">');
      for (var hi = 0; hi < handArr.length; hi++) {
        html.push(renderMahjongTileHtml(handArr[hi], { button: true }));
      }
      html.push('  </div>');
    } else {
      html.push('  <div style="font-size:12px;color:var(--ma-muted);">当前无暗手牌（等待发牌或已和牌结算）。</div>');
    }
    html.push('</div>');
    html.push('</div>');
    return html.join('');
  }

  function renderSealedBidBoard(view) {
    var players = getPlayersArray(view);
    var lot = pick(view, ['lot', 'currentLot', 'current_lot'], null);
    var lotsTotal = Number(pick(view, ['lotsTotal', 'lots_total', 'totalLots'], 8));
    var lotIndex = pick(view, ['lotIndex', 'round', 'turn'], 1);
    var high = pick(view, ['high', 'highBid', 'high_bid'], null);
    var highAmt = (high !== null && high !== undefined) ? Number(typeof high === 'object' ? high.amount : high) : 0;
    var highSeat = (high && typeof high === 'object') ? (high.seatId || high.botId || '') : '';
    var minBid = Number(pick(view, ['minimumBid', 'minimum_bid', 'minBid'], lot ? (lot.base || 1) : 1));
    var awards = Array.isArray(view.awards) ? view.awards : [];
    var selfPurse = pick(view, ['purse', 'ownPurse', 'privatePurse', 'remainingSilver'], null);
    var selfFav = pick(view, ['favouredFamily', 'favoredFamily', 'ownFamily', 'preference'], null);
    var selfPendingBid = pick(view, ['myBid', 'ownBid', 'pendingBid'], null);

    var selfObj = null;
    for (var s = 0; s < players.length; s++) {
      if (playerSeatId(players[s], s) === state.viewerSeat) { selfObj = players[s]; break; }
    }
    if (selfObj) {
      if (selfPurse === null) selfPurse = pick(selfObj, ['remaining', 'purse', 'remainingSilver', 'silver'], null);
      if (selfFav === null) selfFav = pick(selfObj, ['favorLabel', 'favor', 'favouredFamily', 'favoredFamily', 'preference', 'family'], null);
      if (selfPendingBid === null) selfPendingBid = pick(selfObj, ['highBid', 'bid', 'pendingBid', 'ownBid'], null);
    }

    var lotBase = lot && Number(lot.base) > 0 ? Number(lot.base) : 1;
    var heatRatio = highAmt > 0 ? (highAmt / lotBase) : 0;
    var heatPct = clamp(heatRatio > 0 ? (heatRatio / 2.6) * 100 : 8, 8, 100);
    var heatCls = heatRatio >= 1.85 ? 'is-hot' : (heatRatio >= 1.15 ? 'is-warm' : 'is-cool');
    var heatText = heatRatio >= 1.85 ? '白热溢价' : (heatRatio >= 1.15 ? '竞价升温' : (highAmt > 0 ? '理性出价' : '尚无开价'));

    var html = ['<div class="ma-v3-board">'];
    html.push('<div class="ma-v3-auction-spot">');
    html.push('  <div>');
    html.push('    <div class="ma-v3-section-label ma-v3-num">当前拍品 · 第 ' + esc(lot ? (lot.index !== undefined ? lot.index + 1 : lotIndex) : lotIndex) + ' / ' + lotsTotal + ' 件</div>');
    if (lot) {
      var fam = lot.familyLabel || FAMILY_LABELS[lot.family] || lot.family || '藏品';
      html.push('    <div class="ma-v3-lot-title">' + esc(lot.name || lot.title || '拍卖藏品') + '</div>');
      html.push('    <div class="ma-v3-board-stats ma-v3-num">');
      html.push('      <span class="ma-v3-tag">' + esc(fam) + '门类</span>');
      html.push('      <span>底价 <strong>' + esc(lot.base !== undefined ? lot.base : '—') + '</strong></span>');
      html.push('      <span>当前最高 <strong>' + (highAmt > 0 ? (esc(highAmt) + (highSeat ? (' (' + esc(highSeat) + ')') : '')) : '尚无出价') + '</strong></span>');
      html.push('      <span>最低可出 <strong>' + minBid + '</strong></span>');
      html.push('    </div>');
      html.push('    <div class="ma-v3-heat-wrap">');
      html.push('      <div class="ma-v3-heat-head ma-v3-num"><span>竞价热度 · <strong style="color:var(--ma-heading);">' + heatText + '</strong></span><span>' + (heatRatio > 0 ? (heatRatio.toFixed(2) + '× 底价') : '待首拍') + '</span></div>');
      html.push('      <div class="ma-v3-heat-track"><div class="ma-v3-heat-fill ' + heatCls + '" style="width:' + heatPct.toFixed(1) + '%;"></div></div>');
      html.push('    </div>');
    } else {
      html.push('    <div class="ma-v3-lot-title">拍卖已结束</div>');
    }
    html.push('  </div>');
    html.push('  <div class="ma-v3-private-zone" style="margin-top:0;">');
    html.push('    <div class="ma-v3-section-label">我的私密钱袋（仅 ' + esc(state.viewerSeat) + ' 可见）</div>');
    html.push('    <div class="ma-v3-board-stats ma-v3-num">');
    html.push('      <span>余银 <strong>' + esc(selfPurse !== null ? selfPurse : '—') + '</strong></span>');
    html.push('      <span>偏好门类 <strong>' + esc(selfFav ? (FAMILY_LABELS[selfFav] || selfFav) : '—') + '</strong></span>');
    if (selfPendingBid !== null && selfPendingBid !== undefined) {
      html.push('      <span class="ma-v3-tag ma-v3-tag-slate">当前出价 ' + esc(selfPendingBid) + '</span>');
    }
    html.push('    </div>');
    html.push('    <div class="ma-v3-bid-form">');
    html.push('      <label class="ma-v3-bid-label" for="ma-v3-bid-input">出价金额</label>');
    html.push('      <input id="ma-v3-bid-input" class="ma-v3-bid-input" type="number" min="0" max="99" value="' + esc(state.bidInputValue !== '' ? state.bidInputValue : minBid) + '">');
    html.push('      <button type="button" class="ma-v3-btn-tonal" data-ma-submit-bid="1">提交出价</button>');
    html.push('    </div>');
    html.push('  </div>');
    html.push('</div>');

    /* Opponent sealed table */
    html.push('<div class="ma-v3-table-wrap">');
    html.push('  <table class="ma-v3-table ma-v3-num">');
    html.push('    <thead><tr><th>席位</th><th>出价状态</th><th>已得藏品</th><th>公开支出</th><th>隐私保护</th></tr></thead>');
    html.push('    <tbody>');
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      var sid = playerSeatId(p, i);
      var isSelf = sid === state.viewerSeat;
      var isTurn = state.activeSeats.indexOf(sid) !== -1;
      var sCol = seatColor(sid);
      var won = Array.isArray(p.lots) ? p.lots : (Array.isArray(p.lotsWon) ? p.lotsWon : (Array.isArray(p.won) ? p.won : []));
      var hasBid = Boolean(pick(p, ['hasBid', 'has_bid', 'submitted'], false));
      var withdrawn = Boolean(pick(p, ['passed', 'withdrawn'], false));
      var spending = pick(p, ['spent', 'spending'], 0);
      var statusBadge = withdrawn ? '已弃标' : (hasBid ? '已出价' : '待出价');
      html.push('<tr' + (isTurn ? ' style="background:var(--ma-surface);"' : '') + '>');
      html.push('  <td><span style="display:inline-flex;align-items:center;gap:6px;font-weight:600;color:var(--ma-heading);"><span class="ma-v3-seat-dot" style="background:' + sCol + '"></span>' + esc(sid) + (isSelf ? '（我）' : '') + renderTurnBadge(isTurn, sCol) + '</span></td>');
      html.push('  <td><span class="ma-v3-tag' + (hasBid ? ' ma-v3-tag-slate' : '') + '">' + statusBadge + '</span></td>');
      html.push('  <td>' + won.length + ' 件' + (won.length ? '（' + esc(won.map(function (w) { return typeof w === 'object' ? (w.name || w.family || '') : w; }).join('、')) + '）' : '') + '</td>');
      html.push('  <td>' + esc(spending) + ' ' + renderDeltaPill(state.spentDeltas[sid]) + '</td>');
      html.push('  <td>' + (isSelf ? '<span class="ma-v3-tag">仅本席见钱袋</span>' : '<span class="ma-v3-fog-badge">钱袋/偏好已隐藏</span>') + '</td>');
      html.push('</tr>');
    }
    html.push('    </tbody>');
    html.push('  </table>');
    html.push('</div>');

    if (awards.length) {
      html.push('<div class="ma-v3-private-zone">');
      html.push('  <div class="ma-v3-section-label">已成交拍品（公开结果）</div>');
      html.push('  <div style="font-size:12px;color:var(--ma-body);" class="ma-v3-num">' + esc(awards.slice(-6).map(function (a) {
        var lotTitle = a.name || a.lot || (a.index !== undefined ? ('拍品 #' + (Number(a.index) + 1)) : '拍品');
        var winSeat = a.winner || a.winnerBotId || a.seatId || a.botId || '流拍';
        var pr = a.price !== undefined ? a.price : a.bid;
        return lotTitle + ' → ' + winSeat + '（' + pr + ' 银）';
      }).join(' · ')) + '</div>');
      html.push('</div>');
    }
    html.push('</div>');
    return html.join('');
  }

  function renderLanternWatchBoard(view) {
    var players = getPlayersArray(view);
    var candidates = Array.isArray(view.candidates) ? view.candidates : [];
    var towers = Array.isArray(view.towers) ? view.towers : [];
    var round = Number(pick(view, ['round'], 1));
    var maxRounds = Number(pick(view, ['rounds', 'maxRounds'], 4));
    var watchman = pick(view, ['watchmanSeat', 'watchmanBotId', 'watchman'], null);
    var isWatchman = Boolean(pick(view, ['viewerIsWatchman'], watchman === state.viewerSeat));
    var selfObj = (view && view.self && typeof view.self === 'object') ? view.self : null;
    var stormTarget = pick(view, ['stormTower', 'stormTarget', 'storm_target'], selfObj ? pick(selfObj, ['chosenTarget', 'stormTarget'], null) : null);
    var lampsAvail = pick(view, ['lampsAvailable', 'lamps_available'], null);
    var lastRound = pick(view, ['lastRound', 'last_round'], null);

    var candById = {};
    for (var ci = 0; ci < candidates.length; ci++) {
      var cand = candidates[ci];
      if (cand && typeof cand === 'object' && cand.id) candById[cand.id] = cand;
    }

    var html = ['<div class="ma-v3-board">'];
    html.push('<div class="ma-v3-board-head">');
    html.push('  <div class="ma-v3-board-stats ma-v3-num">');
    html.push('    <span>第 <strong>' + round + ' / ' + maxRounds + '</strong> 轮</span>');
    html.push('    <span>本轮守夜人 <strong>' + esc(watchman || '—') + '</strong></span>');
    html.push('    <span>我的身份 <strong>' + (isWatchman ? '守夜人' : '守灯方') + '</strong></span>');
    if (lampsAvail !== null) html.push('    <span>剩余油灯 <strong>' + esc(lampsAvail) + '</strong></span>');
    html.push('  </div>');
    if (isWatchman && stormTarget !== null && stormTarget !== undefined) {
      html.push('  <span class="ma-v3-tag ma-v3-tag-danger">风暴落点（仅守夜人可见）：' + esc(stormTarget) + '</span>');
    } else {
      html.push('  <span class="ma-v3-fog-badge">风暴落点已对非守夜人隐藏</span>');
    }
    html.push('</div>');

    /* Tower cards with beacon lamp pips */
    var list = towers.length ? towers : candidates;
    html.push('<div class="ma-v3-towers-grid">');
    for (var i = 0; i < list.length; i++) {
      var tw = typeof list[i] === 'object' ? list[i] : { id: list[i], label: String(list[i]), isCandidate: true };
      var tid = pick(tw, ['id', 'index'], i);
      var candInfo = candById[tid] || null;
      var tLabel = pick(tw, ['label', 'name'], candInfo ? candInfo.label : ('塔 ' + tid));
      var isCand = tw.isCandidate !== undefined ? Boolean(tw.isCandidate) : (tw.candidate !== undefined ? Boolean(tw.candidate) : Boolean(candInfo));
      var needed = pick(tw, ['needed', 'required', 'req'], candInfo ? candInfo.needed : null);
      var ownLamps = tw.ownLamps !== undefined ? Number(tw.ownLamps) : 0;
      var isStorm = isWatchman && stormTarget !== null && (String(stormTarget) === String(tid) || String(stormTarget) === String(tLabel));
      html.push('<div class="ma-v3-tower-card' + (isCand ? ' is-candidate' : '') + (isStorm ? ' is-storm' : '') + '">');
      html.push('  <div class="ma-v3-tower-title"><span>' + esc(tLabel) + '</span><span class="ma-v3-tag' + (isCand ? ' ma-v3-tag-amber' : '') + '">' + (isCand ? '候选灯塔' : '安全区') + '</span></div>');
      if (needed !== null) {
        var reqN = Math.max(1, Number(needed) || 1);
        html.push('  <div class="ma-v3-opp-meta ma-v3-num">守住需灯：<strong>' + esc(needed) + '</strong> 盏' + (ownLamps > 0 ? (' · 我布 ' + ownLamps) : '') + '</div>');
        html.push('  <div class="ma-v3-lamp-pips" aria-label="需灯槽位">');
        for (var lp = 0; lp < Math.min(6, reqN); lp++) {
          html.push('<span class="ma-v3-lamp-pip' + (lp < ownLamps ? ' is-lit' : '') + '"></span>');
        }
        html.push('  </div>');
      }
      if (isStorm) {
        html.push('  <span class="ma-v3-tag ma-v3-tag-danger">暗选风暴落点</span>');
      }
      html.push('</div>');
    }
    html.push('</div>');

    /* Score strip */
    html.push('<div class="ma-v3-opponents">');
    for (var pIdx = 0; pIdx < players.length; pIdx++) {
      var p = players[pIdx];
      var sid = playerSeatId(p, pIdx);
      var isTurn = state.activeSeats.indexOf(sid) !== -1;
      var sCol = seatColor(sid);
      html.push('<div class="ma-v3-opp-card' + (isTurn ? ' is-active' : '') + '"' + (isTurn ? (' style="border-left-color:' + sCol + ';"') : '') + '>');
      html.push('  <div class="ma-v3-opp-head"><span class="ma-v3-opp-name"><span class="ma-v3-seat-dot" style="background:' + sCol + '"></span>' + esc(sid) + (sid === watchman ? ' · 守夜' : '') + renderTurnBadge(isTurn, sCol) + '</span><span style="display:inline-flex;align-items:center;gap:4px;"><strong class="ma-v3-num">' + esc(pick(p, ['score'], 0)) + ' 分</strong>' + renderDeltaPill(state.scoreDeltas[sid]) + '</span></div>');
      html.push('  <div class="ma-v3-opp-meta">' + (sid === state.viewerSeat ? '当前视角' : (p.deployed ? '已提交暗布防' : '待提交暗布防')) + '</div>');
      html.push('</div>');
    }
    html.push('</div>');

    if (lastRound) {
      var lrText = typeof lastRound === 'string' ? lastRound : (
        '第 ' + esc(lastRound.round || '?') + ' 轮 · 守夜人 ' + esc(lastRound.watchmanSeat || '—') +
        ' · 风暴落点：' + esc(lastRound.towerLabel || lastRound.tower || '—') +
        ' · 实布 ' + esc(lastRound.lampsOnTarget !== undefined ? lastRound.lampsOnTarget : '?') + '/' + esc(lastRound.needed !== undefined ? lastRound.needed : '?') + ' 盏' +
        ' · ' + (lastRound.held ? '成功守住' : '风暴攻破')
      );
      html.push('<div class="ma-v3-private-zone"><div class="ma-v3-section-label">上轮结算 <span class="ma-v3-tag' + (lastRound && lastRound.held ? ' ma-v3-tag-slate' : ' ma-v3-tag-danger') + '">' + (lastRound && lastRound.held ? '守灯胜' : '守夜胜') + '</span></div><div style="font-size:12px;" class="ma-v3-num">' + lrText + '</div></div>');
    }
    html.push('</div>');
    return html.join('');
  }

  function renderCaravanBoard(view) {
    var players = getPlayersArray(view);
    var seasonRaw = pick(view, ['season'], null);
    var seasonHot = (seasonRaw && typeof seasonRaw === 'object') ? (seasonRaw.hot || '') : (seasonRaw || '');
    var seasonLabel = seasonHot ? (GOOD_LABELS[seasonHot] || seasonHot) : '—';
    var market = Array.isArray(view.market) ? view.market : (view.supply && Array.isArray(view.supply.market) ? view.supply.market : []);
    var scoresMap = (view && view.scores && typeof view.scores === 'object') ? view.scores : {};
    var ownHand = pick(view, ['hand', 'ownHand', 'own_hand'], null);
    var ownContracts = pick(view, ['contracts', 'ownContracts', 'secretContracts'], null);
    var newIds = Object.keys(state.newlyClaimedRoutes || {});
    for (var i = 0; i < players.length; i++) {
      if (playerSeatId(players[i], i) === state.viewerSeat) {
        if (!Array.isArray(ownHand) && Array.isArray(players[i].hand)) ownHand = players[i].hand;
        if (!Array.isArray(ownContracts) && Array.isArray(players[i].contracts)) ownContracts = players[i].contracts;
      }
    }

    var html = ['<div class="ma-v3-board">'];
    html.push('<div class="ma-v3-board-head">');
    html.push('  <div class="ma-v3-board-stats ma-v3-num">');
    html.push('    <span>季节双倍 <strong>' + esc(seasonLabel) + '</strong></span>');
    if (market.length) {
      html.push('    <span>货市 <strong>' + esc(market.map(function (m) { return GOOD_LABELS[m] || m; }).join(' · ')) + '</strong></span>');
    }
    if (newIds.length) {
      html.push('    <span class="ma-v3-tag ma-v3-tag-amber">★ 新铺商路 ' + esc(newIds.join(', ')) + '</span>');
    }
    html.push('  </div>');
    html.push('  <span class="ma-v3-fog-badge">对手货票与密契已隐藏</span>');
    html.push('</div>');
    html.push('<div class="ma-v3-canvas-wrap"><canvas class="ma-v3-canvas" data-ma-canvas="caravan" aria-label="驿路通商线路地图"></canvas></div>');

    html.push('<div class="ma-v3-opponents" style="margin-top:10px;margin-bottom:8px;">');
    for (var pIdx = 0; pIdx < players.length; pIdx++) {
      var p = players[pIdx];
      var sid = playerSeatId(p, pIdx);
      var isSelf = sid === state.viewerSeat;
      var isTurn = state.activeSeats.indexOf(sid) !== -1;
      var sCol = seatColor(sid);
      var hc = Array.isArray(p.hand) ? p.hand.length : pick(p, ['handCount', 'hand_count'], '—');
      var cc = Array.isArray(p.contracts) ? p.contracts.length : pick(p, ['contractCount', 'contract_count'], '—');
      html.push('<div class="ma-v3-opp-card' + (isTurn ? ' is-active' : '') + '"' + (isTurn ? (' style="border-left-color:' + sCol + ';"') : '') + '>');
      html.push('  <div class="ma-v3-opp-head"><span class="ma-v3-opp-name"><span class="ma-v3-seat-dot" style="background:' + sCol + '"></span>' + esc(sid) + (isSelf ? '（我）' : '') + renderTurnBadge(isTurn, sCol) + '</span><span style="display:inline-flex;align-items:center;gap:4px;"><strong class="ma-v3-num">' + esc(p.score !== undefined ? p.score : (scoresMap[sid] !== undefined ? scoresMap[sid] : pick(p, ['routePoints'], 0))) + ' 分</strong>' + renderDeltaPill(state.scoreDeltas[sid]) + '</span></div>');
      html.push('  <div class="ma-v3-opp-meta ma-v3-num">驼车余量 ' + esc(pick(p, ['wagons', 'wagonsLeft'], '—')) + ' · 手牌 ' + esc(hc) + ' · 密契 ' + esc(cc) + '</div>');
      html.push('</div>');
    }
    html.push('</div>');

    html.push('<div class="ma-v3-private-zone">');
    html.push('  <div class="ma-v3-section-label">我的私密货票与密契（' + esc(state.viewerSeat) + '）</div>');
    var handText = Array.isArray(ownHand) && ownHand.length ? ownHand.map(function (h) { return GOOD_LABELS[h] || h; }).join(' · ') : '（当前视图无明细）';
    var contractText = Array.isArray(ownContracts) && ownContracts.length ? ownContracts.map(function (c) {
      return typeof c === 'object' ? (caravanCityLabel(c.from) + '→' + caravanCityLabel(c.to) + (c.value ? ' (+' + c.value + ')' : '')) : String(c);
    }).join('；') : '（当前视图无明细）';
    html.push('  <div style="font-size:12px;">货票：' + esc(handText) + '</div>');
    html.push('  <div style="font-size:12px;margin-top:3px;">密契：' + esc(contractText) + '</div>');
    html.push('</div>');
    html.push('</div>');
    return html.join('');
  }

  function renderRailsBoard(view) {
    var players = getPlayersArray(view);
    var market = Array.isArray(view.market) ? view.market : [];
    var deckCount = pick(view, ['deckCount', 'deck_count'], '—');
    var ticketDeck = pick(view, ['ticketDeckCount', 'ticket_deck_count'], '—');
    var scoresMap = (view && view.scores && typeof view.scores === 'object') ? view.scores : {};
    var newIds = Object.keys(state.newlyClaimedRoutes || {});
    var selfHand = null;
    var selfTickets = null;
    var html = ['<div class="ma-v3-board">'];
    html.push('<div class="ma-v3-board-head">');
    html.push('  <div class="ma-v3-board-stats ma-v3-num">');
    html.push('    <span>车皮牌堆 <strong>' + esc(deckCount) + '</strong></span>');
    html.push('    <span>站票堆 <strong>' + esc(ticketDeck) + '</strong></span>');
    if (market.length) {
      html.push('    <span>公开牌市 <strong>' + esc(market.map(function (m) { return RAIL_LABELS[m] || m; }).join(' · ')) + '</strong></span>');
    }
    if (newIds.length) {
      html.push('    <span class="ma-v3-tag ma-v3-tag-amber">★ 新通干线 ' + esc(newIds.join(', ')) + '</span>');
    }
    html.push('  </div>');
    html.push('  <span class="ma-v3-fog-badge">对手车皮与站票已隐藏</span>');
    html.push('</div>');
    html.push('<div class="ma-v3-canvas-wrap"><canvas class="ma-v3-canvas" data-ma-canvas="rails" aria-label="铁道计划线路地图"></canvas></div>');
    html.push('<div class="ma-v3-opponents" style="margin-top:10px;margin-bottom:8px;">');
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      var sid = playerSeatId(p, i);
      var isSelf = sid === state.viewerSeat;
      var isTurn = state.activeSeats.indexOf(sid) !== -1;
      var sCol = seatColor(sid);
      var hCount = '—';
      if (Array.isArray(p.hand)) hCount = p.hand.length;
      else if (p.hand && typeof p.hand === 'object') {
        hCount = Object.keys(p.hand).reduce(function (sum, k) { return sum + (Number(p.hand[k]) || 0); }, 0);
      } else if (p.handCount !== undefined || p.hand_count !== undefined) {
        hCount = pick(p, ['handCount', 'hand_count'], '—');
      }
      if (isSelf) { selfHand = p.hand; selfTickets = p.tickets; }
      var pScore = p.score !== undefined ? p.score : (scoresMap[sid] !== undefined ? scoresMap[sid] : 0);
      html.push('<div class="ma-v3-opp-card' + (isTurn ? ' is-active' : '') + '"' + (isTurn ? (' style="border-left-color:' + sCol + ';"') : '') + '>');
      html.push('  <div class="ma-v3-opp-head"><span class="ma-v3-opp-name"><span class="ma-v3-seat-dot" style="background:' + sCol + '"></span>' + esc(sid) + (isSelf ? '（我）' : '') + renderTurnBadge(isTurn, sCol) + '</span><span style="display:inline-flex;align-items:center;gap:4px;"><strong class="ma-v3-num">' + esc(pScore) + ' 分</strong>' + renderDeltaPill(state.scoreDeltas[sid]) + '</span></div>');
      html.push('  <div class="ma-v3-opp-meta ma-v3-num">车厢 ' + esc(pick(p, ['trains', 'trainsLeft'], '—')) + ' · 手牌 ' + esc(hCount) + ' · 线路 ' + esc(pick(p, ['routes'], 0)) + '</div>');
      html.push('</div>');
    }
    html.push('</div>');
    html.push('<div class="ma-v3-private-zone">');
    html.push('  <div class="ma-v3-section-label">我的私密车皮与站票（' + esc(state.viewerSeat) + '）</div>');
    var handText = '（暂无）';
    if (selfHand && typeof selfHand === 'object' && !Array.isArray(selfHand)) {
      handText = Object.keys(selfHand).map(function (k) { return (RAIL_LABELS[k] || k) + '×' + selfHand[k]; }).join(' · ') || '（空）';
    } else if (Array.isArray(selfHand) && selfHand.length) {
      handText = selfHand.join(' · ');
    }
    var ticketText = Array.isArray(selfTickets) && selfTickets.length ? selfTickets.map(function (t) {
      return typeof t === 'object' ? (t.label || ((t.from || '') + '→' + (t.to || ''))) : String(t);
    }).join('；') : '（暂无或待抽取）';
    html.push('  <div style="font-size:12px;" class="ma-v3-num">车皮：' + esc(handText) + '</div>');
    html.push('  <div style="font-size:12px;margin-top:3px;">站票：' + esc(ticketText) + '</div>');
    html.push('</div>');
    html.push('</div>');
    return html.join('');
  }

  function tycoonGridPos(index) {
    /* 24 tiles around 8x6 perimeter: top 0..7, right 8..11, bottom 12..19, left 20..23 */
    if (index >= 0 && index <= 7) return { col: index + 1, row: 1 };
    if (index >= 8 && index <= 11) return { col: 8, row: (index - 8) + 2 };
    if (index >= 12 && index <= 19) return { col: 8 - (index - 12), row: 6 };
    return { col: 1, row: 5 - (index - 20) };
  }

  function renderTycoonBoard(rawView) {
    var view = (rawView && rawView.board) ? rawView.board : (rawView || {});
    var players = getPlayersArray(view);
    var tiles = Array.isArray(view.tiles) && view.tiles.length ? view.tiles : TYCOON_FALLBACK_TILES;
    var lastRoll = pick(view, ['lastRoll', 'last_roll'], null);
    var lastEvent = pick(view, ['lastEvent', 'last_event'], null);
    var round = pick(view, ['round'], 1);
    var activePos = -1;
    for (var ap = 0; ap < players.length; ap++) {
      if (state.activeSeats.indexOf(playerSeatId(players[ap], ap)) !== -1) {
        activePos = Number(players[ap].position);
        break;
      }
    }

    var html = ['<div class="ma-v3-board">'];
    html.push('<div class="ma-v3-tycoon-grid">');
    for (var i = 0; i < Math.min(24, tiles.length); i++) {
      var t = tiles[i];
      var pos = tycoonGridPos(i);
      var owner = pick(t, ['owner', 'ownerBotId', 'ownerSeat'], null);
      var level = Number(pick(t, ['level', 'houses'], 0));
      var stripeColor = owner ? seatColor(owner) : (t.group ? (TYCOON_GROUP_COLORS[t.group] || '#858B91') : 'transparent');
      var stars = level > 0 ? '<span class="ma-v3-ty-stars">' + new Array(Math.min(4, level) + 1).join('★') + '</span>' : '';
      html.push('<div class="ma-v3-ty-cell' + (i === activePos ? ' is-active-pos' : '') + '" style="grid-column:' + pos.col + ';grid-row:' + pos.row + ';">');
      html.push('  <div class="ma-v3-ty-stripe" style="background:' + stripeColor + ';"></div>');
      html.push('  <div class="ma-v3-ty-name" title="' + esc(t.name || ('格' + i)) + '">' + esc(t.name || ('格' + i)) + '</div>');
      var kindLabel = TYCOON_KIND_LABELS[t.kind] || t.kind || '';
      html.push('  <div class="ma-v3-ty-price ma-v3-num">' + (t.price ? ('¥' + t.price) : (t.amount ? ('¥' + t.amount) : esc(kindLabel))) + (stars ? (' ' + stars) : '') + '</div>');
      html.push('  <div class="ma-v3-ty-tokens">');
      for (var pIdx = 0; pIdx < players.length; pIdx++) {
        if (Number(players[pIdx].position) === i) {
          var sid = playerSeatId(players[pIdx], pIdx);
          html.push('<span class="ma-v3-ty-tok" style="background:' + seatColor(sid) + ';color:' + (isDark() && seatColor(sid) === '#F2F4F5' ? '#111315' : '#FFFFFF') + ';" title="' + esc(sid) + '">' + esc(sid.replace('S', '')) + '</span>');
        }
      }
      html.push('  </div>');
      html.push('</div>');
    }
    html.push('<div class="ma-v3-ty-center">');
    html.push('  <div style="font-size:12px;color:var(--ma-muted);">大富翁 · 第 <strong class="ma-v3-num" style="color:var(--ma-heading);">' + esc(round) + '</strong> 回合</div>');
    var rollHtml = '等待掷骰';
    if (lastRoll !== null && lastRoll !== undefined) {
      if (Array.isArray(lastRoll)) {
        rollHtml = lastRoll.map(renderDiceGlyph).join(' ') + ' <span style="font-size:14px;">= ' + lastRoll.reduce(function (a, b) { return a + Number(b || 0); }, 0) + '</span>';
      } else if (typeof lastRoll === 'object') {
        var ds = Array.isArray(lastRoll.dice) ? lastRoll.dice : (lastRoll.d1 ? [lastRoll.d1, lastRoll.d2] : null);
        var dSum = lastRoll.total !== undefined ? lastRoll.total : (ds ? ds.reduce(function (a, b) { return a + Number(b || 0); }, 0) : '');
        rollHtml = ds ? (ds.map(renderDiceGlyph).join(' ') + ' = ' + esc(dSum)) : ('骰点 ' + esc(dSum || JSON.stringify(lastRoll)));
      } else {
        rollHtml = renderDiceGlyph(lastRoll) + ' <span style="font-size:14px;">点</span>';
      }
    }
    html.push('  <div style="font-size:17px;font-weight:700;color:var(--ma-heading);display:inline-flex;align-items:center;gap:6px;" class="ma-v3-num">' + rollHtml + '</div>');
    if (lastEvent) {
      html.push('  <div class="ma-v3-tag" style="max-width:34ch;white-space:normal;line-height:1.35;">' + esc(typeof lastEvent === 'object' ? (lastEvent.text || lastEvent.label || JSON.stringify(lastEvent)) : lastEvent) + '</div>');
    }
    html.push('</div>');
    html.push('</div>');

    html.push('<div class="ma-v3-table-wrap"><table class="ma-v3-table ma-v3-num"><thead><tr><th>席位</th><th>位置</th><th>现金</th><th>净资产</th><th>状态</th></tr></thead><tbody>');
    for (var r = 0; r < players.length; r++) {
      var pl = players[r];
      var psid = playerSeatId(pl, r);
      var isTurn = state.activeSeats.indexOf(psid) !== -1;
      var pCol = seatColor(psid);
      html.push('<tr' + (isTurn ? ' style="background:var(--ma-surface);"' : '') + '>');
      html.push('<td><span style="display:inline-flex;align-items:center;gap:6px;font-weight:600;color:var(--ma-heading);"><span class="ma-v3-seat-dot" style="background:' + pCol + '"></span>' + esc(psid) + renderTurnBadge(isTurn, pCol) + '</span></td>');
      html.push('<td>#' + esc(pl.position !== undefined ? pl.position : 0) + '</td>');
      html.push('<td>¥' + esc(pick(pl, ['cash'], 0)) + ' ' + renderDeltaPill(state.cashDeltas[psid], '¥') + '</td>');
      html.push('<td>¥' + esc(pick(pl, ['netWorth', 'net_worth', 'score'], pick(pl, ['cash'], 0))) + ' ' + renderDeltaPill(state.scoreDeltas[psid], '¥') + '</td>');
      html.push('<td>' + (pl.bankrupt ? '<span class="ma-v3-tag ma-v3-tag-danger">破产</span>' : '<span class="ma-v3-tag">在场</span>') + '</td>');
      html.push('</tr>');
    }
    html.push('</tbody></table></div></div>');
    return html.join('');
  }

  function renderZumaBoard(rawView) {
    var view = (rawView && rawView.board) ? rawView.board : (rawView || {});
    var score = Number(pick(view, ['score'], 0));
    var removed = Number(pick(view, ['removed'], 0));
    var combo = Number(pick(view, ['combo'], 0));
    var cur = Number(pick(view, ['current'], 0));
    var nxt = Number(pick(view, ['next'], 0));
    var balls = Array.isArray(view.balls) ? view.balls : [];

    var html = ['<div class="ma-v3-board">'];
    html.push('<div class="ma-v3-board-head">');
    html.push('  <div class="ma-v3-board-stats ma-v3-num">');
    html.push('    <span>得分 <strong>' + score + '</strong></span>');
    html.push('    <span>消除 <strong>' + removed + '</strong></span>');
    html.push('    <span>连击 <strong>×' + combo + '</strong></span>');
    html.push('    <span>剩余珠 <strong>' + balls.length + '</strong></span>');
    if (combo >= 2) {
      html.push('    <span class="ma-v3-pattern-badge is-bomb">🔥 连锁 ×' + combo + '</span>');
    } else if (state.lastZumaHit && state.lastZumaHit.removedDelta > 0) {
      html.push('    <span class="ma-v3-delta is-pos ma-v3-num">+' + state.lastZumaHit.removedDelta + ' 消除</span>');
    }
    html.push('  </div>');
    html.push('  <div style="display:flex;align-items:center;gap:8px;">');
    html.push('    <span style="font-size:11.5px;color:var(--ma-muted);">当前 <strong style="display:inline-flex;align-items:center;gap:3px;color:var(--ma-heading);"><span class="ma-v3-seat-dot" style="width:10px;height:10px;background:' + (ZUMA_COLORS[cur] || '#3B6E8C') + '"></span>' + (ZUMA_LABELS[cur] || cur) + '</strong></span>');
    html.push('    <span style="font-size:11.5px;color:var(--ma-muted);">下发 <strong style="display:inline-flex;align-items:center;gap:3px;color:var(--ma-heading);"><span class="ma-v3-seat-dot" style="width:9px;height:9px;background:' + (ZUMA_COLORS[nxt] || '#C27D2E') + '"></span>' + (ZUMA_LABELS[nxt] || nxt) + '</strong></span>');
    html.push('    <button type="button" class="ma-v3-btn-tonal" data-ma-zuma-swap="1">交换弹珠</button>');
    html.push('  </div>');
    html.push('</div>');
    html.push('<div class="ma-v3-canvas-wrap is-zuma"><canvas class="ma-v3-canvas" data-ma-canvas="zuma" tabindex="0" aria-label="祖玛弹珠轨道画布，点击轨道瞄准射击"></canvas></div>');
    html.push('<div style="font-size:11.5px;color:var(--ma-muted);margin-top:6px;">提示：在轨道画布上移动查看弹道落点环与同色连珠高亮，点击任意方向发送确定性 <code>aim:deg</code> 射击指令。</div>');
    html.push('</div>');
    return html.join('');
  }

  function renderTankBoard(rawView) {
    var view = (rawView && rawView.board) ? rawView.board : (rawView || {});
    var tanks = Array.isArray(view.tanks) ? view.tanks : [];
    var bullets = Array.isArray(view.bullets) ? view.bullets : [];
    var round = Number(pick(view, ['round'], 0));
    var maxRounds = Number(pick(view, ['maxRounds', 'max_rounds'], 16));
    var aliveCount = tanks.filter(function (t) { return t.alive !== false && (t.hp === undefined || t.hp > 0); }).length;

    var html = ['<div class="ma-v3-board">'];
    html.push('<div class="ma-v3-board-head">');
    html.push('  <div class="ma-v3-board-stats ma-v3-num">');
    html.push('    <span>回合 <strong>' + round + ' / ' + maxRounds + '</strong></span>');
    html.push('    <span>存活 <strong>' + aliveCount + ' / ' + tanks.length + '</strong></span>');
    html.push('    <span>在途弹丸 <strong>' + bullets.length + '</strong></span>');
    if (state.tankHitBursts.length) {
      html.push('    <span class="ma-v3-pattern-badge is-rocket">💥 命中 ' + esc(state.tankHitBursts.map(function (b) { return b.seatId + ' −' + b.dmg; }).join(' · ')) + '</span>');
    }
    html.push('  </div>');
    html.push('  <span class="ma-v3-tag ma-v3-tag-slate">2D 弹射物理 · 1 跳弹道预演</span>');
    html.push('</div>');
    html.push('<div class="ma-v3-canvas-wrap is-tank"><canvas class="ma-v3-canvas" data-ma-canvas="tank" aria-label="弹射坦克物理擂台"></canvas></div>');
    html.push('<div class="ma-v3-opponents" style="margin-top:10px;margin-bottom:0;">');
    for (var i = 0; i < tanks.length; i++) {
      var tk = tanks[i];
      var sid = pick(tk, ['botId', 'seatId', 'id'], 'S' + i);
      var alive = tk.alive !== false && (tk.hp === undefined || tk.hp > 0);
      var isTurn = state.activeSeats.indexOf(sid) !== -1;
      var sCol = seatColor(i);
      html.push('<div class="ma-v3-opp-card' + (isTurn ? ' is-active' : '') + '"' + (isTurn ? (' style="border-left-color:' + sCol + ';"') : '') + '>');
      html.push('  <div class="ma-v3-opp-head"><span class="ma-v3-opp-name"><span class="ma-v3-seat-dot" style="background:' + sCol + '"></span>' + esc(sid) + renderTurnBadge(isTurn, sCol) + '</span><span style="display:inline-flex;align-items:center;gap:4px;">' + renderDeltaPill(state.tankHpDeltas[sid], '', ' HP') + '<span class="ma-v3-tag' + (!alive ? ' ma-v3-tag-danger' : '') + ' ma-v3-num">' + (alive ? ('HP ' + esc(pick(tk, ['hp'], 3))) : '已阵亡') + '</span></span></div>');
      html.push('  <div class="ma-v3-opp-meta ma-v3-num">击毁 ' + esc(pick(tk, ['kills'], 0)) + ' · 伤害 ' + esc(pick(tk, ['damageDealt'], 0)) + ' · 射击 ' + esc(pick(tk, ['shots'], 0)) + '</div>');
      html.push('</div>');
    }
    html.push('</div>');
    html.push('</div>');
    return html.join('');
  }

  function renderBoard(meta) {
    if (!state.online || !state.view) {
      return renderOfflineStage(meta);
    }
    var g = state.selectedGameId;
    if (g === 'doudizhu') return renderDoudizhuBoard(state.view);
    if (g === 'mahjong') return renderMahjongBoard(state.view);
    if (g === 'sealed-bid') return renderSealedBidBoard(state.view);
    if (g === 'lantern-watch') return renderLanternWatchBoard(state.view);
    if (g === 'caravan') return renderCaravanBoard(state.view);
    if (g === 'rails') return renderRailsBoard(state.view);
    if (g === 'tycoon') return renderTycoonBoard(state.view);
    if (g === 'zuma') return renderZumaBoard(state.view);
    if (g === 'tank-code-as-policy') return renderTankBoard(state.view);
    return renderOfflineStage(meta);
  }

  /* ========= Synchronous Canvas2D Renderers ========= */

  function syncCanvasSize(canvas, logicW, logicH) {
    var rect = canvas.getBoundingClientRect();
    var cssW = Math.max(120, Math.round(rect.width || logicW));
    var cssH = Math.max(80, Math.round(rect.height || logicH));
    var dpr = Math.min(2, (global.devicePixelRatio || 1));
    var targetW = Math.round(cssW * dpr);
    var targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr * (cssW / logicW), 0, 0, dpr * (cssH / logicH), 0, 0);
    return ctx;
  }

  function drawNetworkMap(canvas, cities, routes, viewRoutes, colorMap, isRails) {
    var ctx = syncCanvasSize(canvas, 1000, 620);
    if (!ctx) return;
    var dark = isDark();
    ctx.fillStyle = dark ? '#181B1F' : '#FAFAFA';
    ctx.fillRect(0, 0, 1000, 620);

    /* Subtle tactical map grid & compass watermark */
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.035)' : 'rgba(25,28,29,0.04)';
    ctx.lineWidth = 1;
    for (var gx = 80; gx < 1000; gx += 80) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, 620); ctx.stroke();
    }
    for (var gy = 80; gy < 620; gy += 80) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(1000, gy); ctx.stroke();
    }
    /* Minimal compass rose bottom-left */
    ctx.strokeStyle = dark ? 'rgba(157,164,172,0.22)' : 'rgba(100,102,105,0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(46, 574, 16, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(46, 554); ctx.lineTo(46, 594); ctx.moveTo(26, 574); ctx.lineTo(66, 574); ctx.stroke();
    ctx.fillStyle = dark ? 'rgba(157,164,172,0.45)' : 'rgba(100,102,105,0.48)';
    ctx.font = '700 9px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 46, 548);
    ctx.restore();

    var cityById = {};
    for (var i = 0; i < cities.length; i++) cityById[cities[i].id] = cities[i];

    var ownerByRoute = {};
    if (Array.isArray(viewRoutes)) {
      for (var vr = 0; vr < viewRoutes.length; vr++) {
        var rItem = viewRoutes[vr];
        if (rItem && rItem.id) ownerByRoute[rItem.id] = rItem.ownerSeat || rItem.claimedBy || rItem.owner || rItem.ownerBotId || null;
      }
    } else if (viewRoutes && typeof viewRoutes === 'object') {
      ownerByRoute = viewRoutes;
    }

    var newlyMap = state.newlyClaimedRoutes || {};
    var routeDegree = {};

    for (var r = 0; r < routes.length; r++) {
      var rt = routes[r];
      var a = cityById[rt.from];
      var b = cityById[rt.to];
      if (!a || !b) continue;
      routeDegree[rt.from] = (routeDegree[rt.from] || 0) + 1;
      routeDegree[rt.to] = (routeDegree[rt.to] || 0) + 1;

      var owner = ownerByRoute[rt.id];
      var isNew = Boolean(owner && newlyMap[rt.id]);
      var dx = b.x - a.x;
      var dy = b.y - a.y;
      var dist = Math.hypot(dx, dy) || 1;
      var ux = dx / dist;
      var uy = dy / dist;
      var nx = -uy;
      var ny = ux;

      if (owner) {
        var sCol = seatColor(owner);
        /* Luminous outer glow halo on newly claimed routes */
        if (isNew) {
          ctx.save();
          ctx.strokeStyle = dark ? 'rgba(223,163,92,0.34)' : 'rgba(194,125,46,0.28)';
          ctx.lineWidth = 19;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          ctx.strokeStyle = sCol;
          ctx.globalAlpha = 0.25;
          ctx.lineWidth = 13;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          ctx.restore();
        }
        /* Railroad crossties (Rails) or Caravan waypoint beads (Caravan) */
        if (isRails) {
          ctx.save();
          ctx.strokeStyle = sCol;
          ctx.globalAlpha = 0.45;
          ctx.lineWidth = 2;
          for (var t = 18; t < dist - 16; t += 14) {
            var px = a.x + ux * t;
            var py = a.y + uy * t;
            ctx.beginPath();
            ctx.moveTo(px - nx * 6.5, py - ny * 6.5);
            ctx.lineTo(px + nx * 6.5, py + ny * 6.5);
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = sCol;
        ctx.lineWidth = isNew ? 7.5 : 6.5;
        ctx.lineCap = 'round';
        ctx.stroke();

        /* Crisp inner rail highlight / caravan dashes */
        ctx.save();
        ctx.strokeStyle = isNew ? '#F5D59B' : (dark ? 'rgba(17,19,21,0.35)' : 'rgba(255,255,255,0.45)');
        ctx.lineWidth = isNew ? 2 : 1.5;
        ctx.setLineDash(isRails ? [6, 6] : [3, 9]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = colorMap[rt.color] || '#858B91';
        ctx.lineWidth = isRails ? 4 : 3.5;
        ctx.globalAlpha = dark ? 0.62 : 0.7;
        ctx.setLineDash([8, 5]);
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
      }

      /* Length badge at midpoint */
      var mx = (a.x + b.x) / 2;
      var my = (a.y + b.y) / 2;
      if (isNew) {
        ctx.fillStyle = dark ? '#DFA35C' : '#C27D2E';
        ctx.beginPath();
        ctx.arc(mx, my, 12.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = owner ? seatColor(owner) : (dark ? '#2A2F36' : '#FFFFFF');
      ctx.beginPath();
      ctx.arc(mx, my, 9.5, 0, Math.PI * 2);
      ctx.fill();
      if (!owner) {
        ctx.strokeStyle = dark ? '#3C434D' : '#D5D8DD';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = owner ? (dark && seatColor(owner) === '#F2F4F5' ? '#111315' : '#FFFFFF') : (dark ? '#C7CCD1' : '#4E5052');
      ctx.font = '700 10px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isNew ? ('★' + String(rt.length || 1)) : String(rt.length || 1), mx, my + 0.5);
    }

    /* Cities with hub rings */
    for (var c = 0; c < cities.length; c++) {
      var ct = cities[c];
      var isHub = (routeDegree[ct.id] || 0) >= 4;
      if (isHub) {
        ctx.strokeStyle = dark ? 'rgba(242,244,245,0.28)' : 'rgba(25,28,29,0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ct.x, ct.y, 10, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = dark ? '#F2F4F5' : '#191C1D';
      ctx.beginPath();
      ctx.arc(ct.x, ct.y, isHub ? 6.8 : 5.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dark ? '#111315' : '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ct.x, ct.y, 2.5, 0, Math.PI * 2);
      ctx.fill();

      var label = ct.zh || ct.name || ct.id;
      ctx.font = (isHub ? '700 12.5px' : '600 12px') + ' -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = dark ? '#181B1F' : '#FAFAFA';
      ctx.strokeText(label, ct.x, ct.y - (isHub ? 12 : 10));
      ctx.fillStyle = dark ? '#E2E6E9' : '#202123';
      ctx.fillText(label, ct.x, ct.y - (isHub ? 12 : 10));
    }
  }

  function raycastZumaImpact(ox, oy, dx, dy, positions) {
    var bestT = 560;
    var hitBall = null;
    /* Intersect with arena border [24..876, 24..576] */
    if (dx < -1e-6) bestT = Math.min(bestT, (24 - ox) / dx);
    if (dx > 1e-6) bestT = Math.min(bestT, (876 - ox) / dx);
    if (dy < -1e-6) bestT = Math.min(bestT, (24 - oy) / dy);
    if (dy > 1e-6) bestT = Math.min(bestT, (576 - oy) / dy);

    var hitRadius = 26;
    for (var i = 0; i < positions.length; i++) {
      var b = positions[i];
      var fx = ox - b.x;
      var fy = oy - b.y;
      var proj = -(fx * dx + fy * dy);
      if (proj <= 18) continue;
      var perpSq = (fx * fx + fy * fy) - proj * proj;
      if (perpSq <= hitRadius * hitRadius) {
        var tHit = proj - Math.sqrt(Math.max(0, hitRadius * hitRadius - perpSq));
        if (tHit > 18 && tHit < bestT) {
          bestT = tHit;
          hitBall = b;
        }
      }
    }
    return { x: ox + dx * bestT, y: oy + dy * bestT, ball: hitBall, dist: bestT };
  }

  function drawZumaCanvas(canvas, view) {
    var ctx = syncCanvasSize(canvas, 900, 600);
    if (!ctx) return;
    var dark = isDark();
    ctx.fillStyle = dark ? '#181B1F' : '#FAFAFA';
    ctx.fillRect(0, 0, 900, 600);

    /* Carved stone track outer bevel + inner groove */
    ctx.beginPath();
    for (var i = 0; i < ZUMA_PATH.length; i++) {
      if (i === 0) ctx.moveTo(ZUMA_PATH[i][0], ZUMA_PATH[i][1]);
      else ctx.lineTo(ZUMA_PATH[i][0], ZUMA_PATH[i][1]);
    }
    ctx.strokeStyle = dark ? '#242930' : '#E7E9EC';
    ctx.lineWidth = 40;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = dark ? '#1B1F24' : '#F2F3F5';
    ctx.lineWidth = 30;
    ctx.stroke();

    ctx.strokeStyle = dark ? '#343B44' : '#D0D4DA';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([10, 14]);
    ctx.stroke();
    ctx.setLineDash([]);

    /* Directional chevrons along rail segments */
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(157,164,172,0.28)' : 'rgba(100,102,105,0.28)';
    ctx.lineWidth = 1.6;
    for (var s = 0; s < ZUMA_PATH.length - 1; s++) {
      var p1 = ZUMA_PATH[s];
      var p2 = ZUMA_PATH[s + 1];
      var segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      if (segLen < 120) continue;
      var ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
      var cx = (p1[0] + p2[0]) / 2;
      var cy = (p1[1] + p2[1]) / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(-5, -5); ctx.lineTo(3, 0); ctx.lineTo(-5, 5);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    /* Hazard end pit with concentric warning rings */
    var endPt = ZUMA_PATH[ZUMA_PATH.length - 1];
    ctx.fillStyle = dark ? 'rgba(224,117,117,0.14)' : 'rgba(163,49,49,0.10)';
    ctx.beginPath();
    ctx.arc(endPt[0], endPt[1], 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dark ? '#2A1B1D' : '#F6E8E8';
    ctx.beginPath();
    ctx.arc(endPt[0], endPt[1], 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = dark ? '#E07575' : '#A33131';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(endPt[0], endPt[1], 11, 0, Math.PI * 2);
    ctx.strokeStyle = dark ? 'rgba(224,117,117,0.55)' : 'rgba(163,49,49,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    /* Same-color chain aura glow linking adjacent matching marbles (>=2) */
    var positions = (view && Array.isArray(view.positions)) ? view.positions : [];
    var idx = 0;
    while (idx < positions.length) {
      var runEnd = idx;
      while (runEnd + 1 < positions.length && positions[runEnd + 1].color === positions[idx].color) {
        runEnd++;
      }
      var runLen = runEnd - idx + 1;
      if (runLen >= 2) {
        var rCol = ZUMA_COLORS[positions[idx].color % ZUMA_COLORS.length] || '#3B6E8C';
        ctx.save();
        ctx.strokeStyle = rCol;
        ctx.globalAlpha = runLen >= 3 ? 0.32 : 0.20;
        ctx.lineWidth = runLen >= 3 ? 35 : 31;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (var k = idx; k <= runEnd; k++) {
          if (k === idx) ctx.moveTo(positions[k].x, positions[k].y);
          else ctx.lineTo(positions[k].x, positions[k].y);
        }
        ctx.stroke();
        ctx.restore();
      }
      idx = runEnd + 1;
    }

    /* 3D Specular Marbles */
    for (var b = 0; b < positions.length; b++) {
      var ball = positions[b];
      var col = ZUMA_COLORS[ball.color % ZUMA_COLORS.length] || '#3B6E8C';
      var grad = ctx.createRadialGradient(ball.x - 4.5, ball.y - 4.5, 2, ball.x, ball.y, 14.5);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.28, col);
      grad.addColorStop(1, dark ? '#111315' : '#262A2E');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, 13.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      ctx.beginPath();
      ctx.arc(ball.x - 4.2, ball.y - 4.5, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    /* Hit burst ring from latest pop/combo */
    if (state.lastZumaHit) {
      var zh = state.lastZumaHit;
      var burstCol = ZUMA_COLORS[(zh.color || 0) % ZUMA_COLORS.length] || '#C27D2E';
      ctx.save();
      ctx.strokeStyle = burstCol;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(zh.x, zh.y, 26, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(zh.x, zh.y, 38, 0, Math.PI * 2); ctx.stroke();
      for (var sp = 0; sp < 8; sp++) {
        var sa = (sp * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(zh.x + Math.cos(sa) * 18, zh.y + Math.sin(sa) * 18);
        ctx.lineTo(zh.x + Math.cos(sa) * 32, zh.y + Math.sin(sa) * 32);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* Raycast Ballistic Trajectory Arc Preview + Impact Reticle */
    var curIdx = (Number(pick(view, ['current'], 0)) || 0) % ZUMA_COLORS.length;
    var nxtIdx = (Number(pick(view, ['next'], 1)) || 0) % ZUMA_COLORS.length;
    var curColor = ZUMA_COLORS[curIdx];
    var nxtColor = ZUMA_COLORS[nxtIdx];
    var aimAngle = state.zumaHoverAngle !== null ? state.zumaHoverAngle : 270;
    var rad = aimAngle * Math.PI / 180;
    var hit = raycastZumaImpact(ZUMA_SHOOTER.x, ZUMA_SHOOTER.y, Math.cos(rad), Math.sin(rad), positions);
    var isColorMatch = Boolean(hit.ball && (hit.ball.color % ZUMA_COLORS.length) === curIdx);

    ctx.save();
    ctx.strokeStyle = isColorMatch ? (dark ? '#DFA35C' : '#C27D2E') : curColor;
    ctx.globalAlpha = 0.8;
    ctx.setLineDash([7, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ZUMA_SHOOTER.x + Math.cos(rad) * 28, ZUMA_SHOOTER.y + Math.sin(rad) * 28);
    ctx.lineTo(hit.x, hit.y);
    ctx.stroke();
    ctx.setLineDash([]);

    /* Impact reticle ring */
    ctx.strokeStyle = isColorMatch ? (dark ? '#DFA35C' : '#C27D2E') : curColor;
    ctx.lineWidth = isColorMatch ? 2.6 : 1.8;
    ctx.beginPath();
    ctx.arc(hit.x, hit.y, isColorMatch ? 15 : 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = curColor;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.arc(hit.x, hit.y, 11, 0, Math.PI * 2);
    ctx.fill();
    if (isColorMatch) {
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = dark ? '#DFA35C' : '#9A6324';
      ctx.font = '700 10px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MATCH', hit.x, hit.y - 20);
    }
    ctx.restore();

    /* Turret with combo glow halo & next marble socket */
    var combo = Number(pick(view, ['combo'], 0));
    if (combo >= 1) {
      ctx.save();
      ctx.strokeStyle = dark ? '#DFA35C' : '#C27D2E';
      ctx.globalAlpha = Math.min(0.6, 0.25 + combo * 0.12);
      ctx.lineWidth = 3 + Math.min(4, combo);
      ctx.beginPath();
      ctx.arc(ZUMA_SHOOTER.x, ZUMA_SHOOTER.y, 33, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(ZUMA_SHOOTER.x, ZUMA_SHOOTER.y);
    ctx.rotate(rad);
    ctx.fillStyle = dark ? '#2A2F36' : '#E5E7EB';
    ctx.beginPath();
    ctx.arc(0, 0, 27, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = dark ? '#464D57' : '#C5C9D0';
    ctx.lineWidth = 2;
    ctx.stroke();

    /* Barrel pointer */
    ctx.fillStyle = dark ? '#464D57' : '#4E5052';
    ctx.fillRect(14, -5, 16, 10);

    /* Current marble */
    var tGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, 14);
    tGrad.addColorStop(0, '#FFFFFF');
    tGrad.addColorStop(0.32, curColor);
    tGrad.addColorStop(1, dark ? '#111315' : '#262A2E');
    ctx.fillStyle = tGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
    ctx.fill();

    /* Next marble indicator at rear of turret */
    ctx.fillStyle = nxtColor;
    ctx.beginPath();
    ctx.arc(-18, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = dark ? '#181B1F' : '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function raycastTankSegment(ox, oy, dx, dy, walls, w, h, maxDist) {
    var bestT = maxDist;
    var hitNx = 0;
    var hitNy = 0;
    /* Arena bounds [0..w, 0..h] */
    if (dx < -1e-6) { var tL = (0.1 - ox) / dx; if (tL > 0.05 && tL < bestT) { bestT = tL; hitNx = 1; hitNy = 0; } }
    if (dx > 1e-6)  { var tR = (w - 0.1 - ox) / dx; if (tR > 0.05 && tR < bestT) { bestT = tR; hitNx = -1; hitNy = 0; } }
    if (dy < -1e-6) { var tT = (0.1 - oy) / dy; if (tT > 0.05 && tT < bestT) { bestT = tT; hitNx = 0; hitNy = 1; } }
    if (dy > 1e-6)  { var tB = (h - 0.1 - oy) / dy; if (tB > 0.05 && tB < bestT) { bestT = tB; hitNx = 0; hitNy = -1; } }

    /* AABB walls */
    for (var i = 0; i < walls.length; i++) {
      var wl = walls[i];
      var minX = wl.x, maxX = wl.x + wl.w;
      var minY = wl.y, maxY = wl.y + wl.h;
      var tmin = -1e9, tmax = 1e9, nx = 0, ny = 0;
      if (Math.abs(dx) > 1e-6) {
        var tx1 = (minX - ox) / dx;
        var tx2 = (maxX - ox) / dx;
        if (tx1 <= tx2) { tmin = tx1; tmax = tx2; nx = -1; ny = 0; }
        else { tmin = tx2; tmax = tx1; nx = 1; ny = 0; }
      } else if (ox < minX || ox > maxX) continue;

      if (Math.abs(dy) > 1e-6) {
        var ty1 = (minY - oy) / dy;
        var ty2 = (maxY - oy) / dy;
        var tyMin = Math.min(ty1, ty2);
        var tyMax = Math.max(ty1, ty2);
        if (tyMin > tmin) { tmin = tyMin; nx = 0; ny = (ty1 <= ty2) ? -1 : 1; }
        tmax = Math.min(tmax, tyMax);
      } else if (oy < minY || oy > maxY) continue;

      if (tmax >= Math.max(0.05, tmin) && tmin > 0.05 && tmin < bestT) {
        bestT = tmin;
        hitNx = nx;
        hitNy = ny;
      }
    }
    return { x: ox + dx * bestT, y: oy + dy * bestT, nx: hitNx, ny: hitNy, hit: (hitNx !== 0 || hitNy !== 0) };
  }

  function drawTankCanvas(canvas, view) {
    var map = (view && view.map) ? view.map : { width: 24, height: 14, walls: TANK_WALLS };
    var w = Number(map.width) || 24;
    var h = Number(map.height) || 14;
    var walls = Array.isArray(map.walls) ? map.walls : TANK_WALLS;

    var ctx = syncCanvasSize(canvas, w * 40, h * 40);
    if (!ctx) return;
    var S = 40;
    var dark = isDark();

    ctx.fillStyle = dark ? '#181B1F' : '#FAFAFA';
    ctx.fillRect(0, 0, w * S, h * S);

    /* Tactical 1-unit arena grid */
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.035)' : 'rgba(25,28,29,0.045)';
    ctx.lineWidth = 1;
    for (var gx = 1; gx < w; gx++) {
      ctx.beginPath(); ctx.moveTo(gx * S, 0); ctx.lineTo(gx * S, h * S); ctx.stroke();
    }
    for (var gy = 1; gy < h; gy++) {
      ctx.beginPath(); ctx.moveTo(0, gy * S); ctx.lineTo(w * S, gy * S); ctx.stroke();
    }

    /* Structural arena bounds */
    ctx.strokeStyle = dark ? '#343B44' : '#CFD3D9';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(1.5, 1.5, w * S - 3, h * S - 3);

    /* Beveled armored walls */
    for (var i = 0; i < walls.length; i++) {
      var wl = walls[i];
      var wx = wl.x * S, wy = wl.y * S, ww = wl.w * S, wh = wl.h * S;
      ctx.fillStyle = dark ? '#2E343C' : '#C5C9D0';
      ctx.fillRect(wx, wy, ww, wh);
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.5)';
      ctx.fillRect(wx, wy, ww, 3);
      ctx.fillRect(wx, wy, 3, wh);
      ctx.fillStyle = dark ? 'rgba(0,0,0,0.3)' : 'rgba(25,28,29,0.12)';
      ctx.fillRect(wx, wy + wh - 3, ww, 3);
      ctx.fillRect(wx + ww - 3, wy, 3, wh);
    }

    /* 1-Bounce Ballistic Ricochet Trajectory Preview for alive tanks */
    var tanks = (view && Array.isArray(view.tanks)) ? view.tanks : [];
    for (var rtIdx = 0; rtIdx < tanks.length; rtIdx++) {
      var rtk = tanks[rtIdx];
      if (rtk.alive === false || (rtk.hp !== undefined && rtk.hp <= 0)) continue;
      var rsid = pick(rtk, ['botId', 'seatId', 'id'], 'S' + rtIdx);
      var isFocus = (state.activeSeats.indexOf(rsid) !== -1) || (rsid === state.viewerSeat);
      var rCol = seatColor(rtIdx);
      var rAng = Number(rtk.angle !== undefined ? rtk.angle : (rtk.heading || 0));
      var rdx = Math.cos(rAng);
      var rdy = Math.sin(rAng);
      var seg1 = raycastTankSegment(rtk.x + rdx * 0.55, rtk.y + rdy * 0.55, rdx, rdy, walls, w, h, isFocus ? 14 : 7);

      ctx.save();
      ctx.strokeStyle = rCol;
      ctx.globalAlpha = isFocus ? 0.58 : 0.24;
      ctx.lineWidth = isFocus ? 1.8 : 1.1;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo((rtk.x + rdx * 0.55) * S, (rtk.y + rdy * 0.55) * S);
      ctx.lineTo(seg1.x * S, seg1.y * S);
      ctx.stroke();

      if (seg1.hit) {
        var bx = seg1.x * S;
        var by = seg1.y * S;
        /* Bounce diamond marker */
        ctx.setLineDash([]);
        ctx.fillStyle = rCol;
        ctx.globalAlpha = isFocus ? 0.85 : 0.4;
        ctx.beginPath();
        ctx.moveTo(bx, by - 4.5); ctx.lineTo(bx + 4.5, by); ctx.lineTo(bx, by + 4.5); ctx.lineTo(bx - 4.5, by);
        ctx.closePath();
        ctx.fill();

        /* Reflected 1-bounce trajectory */
        var dot = rdx * seg1.nx + rdy * seg1.ny;
        var refX = rdx - 2 * dot * seg1.nx;
        var refY = rdy - 2 * dot * seg1.ny;
        var seg2 = raycastTankSegment(seg1.x + seg1.nx * 0.06, seg1.y + seg1.ny * 0.06, refX, refY, walls, w, h, isFocus ? 8 : 4);
        ctx.globalAlpha = isFocus ? 0.42 : 0.16;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(seg2.x * S, seg2.y * S);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* Hit burst shockwave rings on struck tanks */
    var bursts = state.tankHitBursts || [];
    for (var hb = 0; hb < bursts.length; hb++) {
      var bItem = bursts[hb];
      var hbx = bItem.x * S;
      var hby = bItem.y * S;
      ctx.save();
      ctx.strokeStyle = dark ? '#E07575' : '#A33131';
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(hbx, hby, 24, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = dark ? '#DFA35C' : '#C27D2E';
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(hbx, hby, 34, 0, Math.PI * 2); ctx.stroke();
      for (var k = 0; k < 8; k++) {
        var ka = (k * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(hbx + Math.cos(ka) * 18, hby + Math.sin(ka) * 18);
        ctx.lineTo(hbx + Math.cos(ka) * 31, hby + Math.sin(ka) * 31);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* Bullets with ballistic comet trails */
    var bullets = (view && Array.isArray(view.bullets)) ? view.bullets : [];
    for (var bi = 0; bi < bullets.length; bi++) {
      var bl = bullets[bi];
      var bxPos = bl.x * S;
      var byPos = bl.y * S;
      var bSpd = Math.hypot(bl.vx || 0, bl.vy || 0);
      var bCol = (bl.bounces && bl.bounces > 0) ? (dark ? '#DFA35C' : '#C27D2E') : (dark ? '#E07575' : '#A33131');
      if (bSpd > 0.1) {
        var tailLen = Math.min(28, 12 + bSpd * 1.4);
        var txTail = bxPos - ((bl.vx / bSpd) * tailLen);
        var tyTail = byPos - ((bl.vy / bSpd) * tailLen);
        var bGrad = ctx.createLinearGradient(bxPos, byPos, txTail, tyTail);
        bGrad.addColorStop(0, bCol);
        bGrad.addColorStop(1, 'rgba(163,49,49,0)');
        ctx.strokeStyle = bGrad;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bxPos, byPos);
        ctx.lineTo(txTail, tyTail);
        ctx.stroke();
      }
      ctx.fillStyle = bCol;
      ctx.beginPath();
      ctx.arc(bxPos, byPos, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(bxPos, byPos, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    /* Armored Tanks */
    for (var ti = 0; ti < tanks.length; ti++) {
      var tk = tanks[ti];
      if (tk.alive === false || (tk.hp !== undefined && tk.hp <= 0)) continue;
      var tx = tk.x * S;
      var ty = tk.y * S;
      var col = seatColor(ti);
      var hullAng = Number(tk.heading !== undefined ? tk.heading : (tk.angle || 0));
      var turAng = Number(tk.angle !== undefined ? tk.angle : hullAng);

      /* Hull + treads */
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(hullAng);
      ctx.fillStyle = dark ? '#111315' : '#26292E';
      ctx.fillRect(-15, -14, 30, 5.5);
      ctx.fillRect(-15, 8.5, 30, 5.5);
      ctx.fillStyle = col;
      ctx.fillRect(-13, -9.5, 26, 19);
      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-12.5, -9, 25, 18);
      ctx.restore();

      /* Rotating turret & barrel */
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(turAng);
      ctx.fillStyle = dark ? '#181B1F' : '#1F2226';
      ctx.fillRect(6, -3, 18, 6);
      ctx.fillStyle = col;
      ctx.fillRect(7, -2.2, 16, 4.4);
      ctx.fillRect(22, -3.2, 3.5, 6.4);
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();

      /* Seat label centered cleanly (unrotated) */
      ctx.fillStyle = (dark && col === '#F2F4F5') ? '#111315' : '#FFFFFF';
      ctx.font = '700 9.5px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(pick(tk, ['seat', 'id'], ti)), tx, ty + 0.5);

      /* Segmented HP bar */
      var hp = Number(pick(tk, ['hp'], 3));
      for (var seg = 0; seg < 3; seg++) {
        ctx.fillStyle = seg < hp ? (hp <= 1 ? '#A33131' : col) : (dark ? '#2A2F36' : '#E3E5E8');
        ctx.fillRect(tx - 16 + seg * 11, ty - 24, 9.5, 4);
      }
    }
  }

  function redrawActiveCanvas() {
    if (!state.container || !state.view) return;
    var canvas = state.container.querySelector('canvas[data-ma-canvas]');
    if (!canvas) return;
    var kind = canvas.getAttribute('data-ma-canvas');
    if (kind === 'caravan') {
      drawNetworkMap(canvas, CARAVAN_CITIES, CARAVAN_ROUTES, state.view.routes, GOOD_COLORS, false);
    } else if (kind === 'rails') {
      drawNetworkMap(canvas, RAILS_CITIES, RAILS_ROUTES, state.view.routes, RAIL_COLORS, true);
    } else if (kind === 'zuma') {
      drawZumaCanvas(canvas, (state.view && state.view.board) ? state.view.board : state.view);
    } else if (kind === 'tank') {
      drawTankCanvas(canvas, (state.view && state.view.board) ? state.view.board : state.view);
    }
  }

  /* ========= Full Workbench Render ========= */

  function renderActionBar() {
    if (!state.online || !state.roomId) return '';
    var actions = state.legalActions || [];
    var actSeat = (state.activeSeats.length ? state.activeSeats[0] : state.viewerSeat);
    var html = ['<div class="ma-v3-action-bar">'];
    html.push('<div class="ma-v3-action-head">');
    html.push('  <span>合法动作（当前行动席位：<strong style="color:var(--ma-heading);">' + esc(actSeat) + '</strong> · 共 <span class="ma-v3-num">' + actions.length + '</span> 项）</span>');
    if (state.done) html.push('  <span class="ma-v3-tag ma-v3-tag-amber">对局已结束</span>');
    html.push('</div>');

    if (actions.length) {
      var cap = state.selectedGameId === 'zuma' ? 14 : 18;
      var maxLen = state.selectedGameId === 'zuma' ? 20 : 34;
      html.push('<div class="ma-v3-action-list">');
      for (var i = 0; i < Math.min(cap, actions.length); i++) {
        var act = actions[i];
        var fullLabel = formatActionShort(act);
        var label = fullLabel.length > maxLen ? (fullLabel.slice(0, maxLen - 1) + '…') : fullLabel;
        html.push('<button type="button" class="ma-v3-action-btn' + (i === 0 ? ' is-rec' : '') + '" data-ma-action-idx="' + i + '" title="' + esc(fullLabel) + '"' + (state.busy || state.done ? ' disabled' : '') + '>' + esc(label) + '</button>');
      }
      if (actions.length > cap) {
        var moreHint = state.selectedGameId === 'zuma'
          ? '可用点击画布或「AI 走一步」执行'
          : (state.selectedGameId === 'sealed-bid' ? '可用上方输入框或「AI 走一步」执行' : '可用「AI 走一步」执行');
        html.push('<span style="font-size:11.5px;color:var(--ma-muted);align-self:center;" class="ma-v3-num">…其余 ' + (actions.length - cap) + ' 项' + moreHint + '</span>');
      }
      html.push('</div>');
    } else if (!state.done) {
      html.push('<div style="font-size:12px;color:var(--ma-muted);">当前席位 <code>' + esc(state.viewerSeat) + '</code> 无待执行动作；可切换至行动席位或点击「AI 走一步」。</div>');
    }

    if (state.lastThought) {
      html.push('<div style="font-size:11.5px;color:var(--ma-muted);">最近决策摘要：' + esc(state.lastThought) + '</div>');
    }
    html.push('</div>');
    return html.join('');
  }

  function renderStepInspector() {
    if (!state.online || !state.roomId) return '';
    var hist = state.stepHistory || [];
    var selIdx = (state.selectedHistoryIdx !== null && state.selectedHistoryIdx >= 0 && state.selectedHistoryIdx < hist.length)
      ? state.selectedHistoryIdx
      : (hist.length - 1);
    var cur = selIdx >= 0 ? hist[selIdx] : null;
    var summaryRight = cur
      ? (' · Step ' + cur.stepNo + ' (' + esc(cur.seatId) + ')')
      : ' · 等待首步执行';

    var html = [];
    html.push('<details class="ma-v3-details" data-ma-inspector="1"' + (state.inspectorOpen ? ' open' : '') + '>');
    html.push('  <summary class="ma-v3-num">AI 决策步进与合法候选动作对比' + summaryRight + '（共 ' + hist.length + ' 步）</summary>');
    html.push('  <div class="ma-v3-inspector-body">');
    if (hist.length) {
      html.push('    <div class="ma-v3-step-pills" role="group" aria-label="选择检查步次">');
      var start = Math.max(0, hist.length - 10);
      for (var i = start; i < hist.length; i++) {
        var h = hist[i];
        var pressed = i === selIdx;
        html.push('<button type="button" class="ma-v3-step-pill ma-v3-num" data-ma-hist-idx="' + i + '" aria-pressed="' + (pressed ? 'true' : 'false') + '">#' + h.stepNo + ' ' + esc(h.seatId) + '</button>');
      }
      html.push('    </div>');

      if (cur) {
        var sCol = seatColor(cur.seatId);
        html.push('    <div class="ma-v3-diff-row">');
        html.push('      <span class="ma-v3-diff-chip is-chosen"><span class="ma-v3-turn-dot" style="background:' + sCol + ';"></span>✓ 已选 · ' + esc(cur.chosenLabel || cur.chosenId) + '</span>');
        var alts = Array.isArray(cur.candidates) && cur.candidates.length ? cur.candidates : [];
        if (!alts.length && state.legalActions && state.legalActions.length) {
          for (var la = 0; la < Math.min(3, state.legalActions.length); la++) {
            var lbl = formatActionShort(state.legalActions[la]);
            if (lbl !== cur.chosenLabel) alts.push({ label: lbl });
          }
        }
        for (var a = 0; a < Math.min(3, alts.length); a++) {
          var aLbl = alts[a].label || alts[a].id || '';
          if (aLbl.length > 26) aLbl = aLbl.slice(0, 25) + '…';
          html.push('      <span class="ma-v3-diff-chip is-alt">备选 · ' + esc(aLbl) + '</span>');
        }
        if (cur.scoreDelta !== null && Math.abs(cur.scoreDelta) >= 0.005) {
          html.push(renderDeltaPill(Number((cur.scoreDelta * 100).toFixed(1)), '评分 ', 'pt'));
        }
        if (cur.winProbDelta !== null && Math.abs(cur.winProbDelta) >= 0.1) {
          html.push(renderDeltaPill(Number(cur.winProbDelta.toFixed(1)), '胜率 ', '%'));
        }
        html.push('    </div>');

        html.push('    <div class="ma-v3-thought-box">');
        html.push('      <span><strong style="color:var(--ma-heading);">决策摘要：</strong>' + esc(cur.thoughtSummary || ('席位 ' + cur.seatId + ' 执行 ' + (cur.chosenLabel || cur.chosenId))) + '</span>');
        html.push('      <span class="ma-v3-mono" style="color:var(--ma-muted);">Tick ' + cur.tick + (cur.obsHash ? (' · ' + esc(shortHash(cur.obsHash))) : '') + '</span>');
        html.push('    </div>');
      }
    } else {
      var previewCands = (state.legalActions || []).slice(0, 4);
      html.push('    <div class="ma-v3-diff-row">');
      html.push('      <span style="font-size:11.5px;color:var(--ma-muted);">当前待选合法候选：</span>');
      for (var pc = 0; pc < previewCands.length; pc++) {
        var pLbl = formatActionShort(previewCands[pc]);
        if (pLbl.length > 26) pLbl = pLbl.slice(0, 25) + '…';
        html.push('      <span class="ma-v3-diff-chip is-alt">' + esc(pLbl) + '</span>');
      }
      if (!previewCands.length) html.push('      <span style="font-size:11.5px;color:var(--ma-muted);">点击「AI 走一步」或「快进 5 步」查看 AI 候选动作对比与胜率变化。</span>');
      html.push('    </div>');
    }
    html.push('  </div>');
    html.push('</details>');
    return html.join('');
  }

  function renderTelemetryStrip() {
    var t = state.telemetry || {};
    var scoreNorm = Number(pick(t, ['score_norm', 'scoreNorm'], 0));
    var progressPct = Number(pick(t, ['progress_pct', 'progressPct'], 0));
    var dangerIdx = Number(pick(t, ['danger_index', 'dangerIndex'], 0));
    var winProb = pick(t, ['win_prob', 'winProb'], null);
    var memPct = state.maxBytes > 0 ? clamp((state.byteSize / state.maxBytes) * 100, 0, 100) : 0;

    return [
      '<section class="ma-v3-telemetry" aria-label="对局遥测与房间预算">',
      '  <div class="ma-v3-metric"><span class="ma-v3-metric-k">score_norm</span><span class="ma-v3-metric-v ma-v3-num">' + (state.telemetry ? fmtNum(scoreNorm, 2) : '—') + '</span><div class="ma-v3-bar-track"><div class="ma-v3-bar-fill" style="width:' + clamp(scoreNorm * 100, 0, 100).toFixed(1) + '%"></div></div></div>',
      '  <div class="ma-v3-metric"><span class="ma-v3-metric-k">progress_pct</span><span class="ma-v3-metric-v ma-v3-num">' + (state.telemetry ? (fmtNum(progressPct, 1) + '%') : '—') + '</span><div class="ma-v3-bar-track"><div class="ma-v3-bar-fill" style="width:' + clamp(progressPct, 0, 100).toFixed(1) + '%"></div></div></div>',
      '  <div class="ma-v3-metric"><span class="ma-v3-metric-k">danger_index</span><span class="ma-v3-metric-v ma-v3-num"' + (dangerIdx >= 0.7 ? ' style="color:var(--ma-danger);"' : '') + '>' + (state.telemetry ? fmtNum(dangerIdx, 2) : '—') + '</span><div class="ma-v3-bar-track"><div class="ma-v3-bar-fill" style="width:' + clamp(dangerIdx * 100, 0, 100).toFixed(1) + '%"></div></div></div>',
      '  <div class="ma-v3-metric"><span class="ma-v3-metric-k">win_prob</span><span class="ma-v3-metric-v ma-v3-num">' + (winProb !== null ? (fmtNum(Number(winProb) * 100, 1) + '%') : '—') + '</span></div>',
      '  <div class="ma-v3-metric"><span class="ma-v3-metric-k">房间内存 / 5 MB</span><span class="ma-v3-metric-v ma-v3-num">' + fmtBytes(state.byteSize) + '</span><div class="ma-v3-bar-track"><div class="ma-v3-bar-fill" style="width:' + memPct.toFixed(1) + '%"></div></div></div>',
      '  <div class="ma-v3-metric"><span class="ma-v3-metric-k">TTL 倒计时</span><span class="ma-v3-metric-v ma-v3-num" data-ma-ttl="1">' + fmtCountdown(state.expiresAt) + '</span></div>',
      '</section>'
    ].join('');
  }

  function renderAuditDetails() {
    var obsJson = '';
    try {
      obsJson = state.view ? JSON.stringify(state.view, null, 2) : '（当前未连接实时房间）';
    } catch (e) {
      obsJson = '{}';
    }
    var replayText = state.replayPreviewText || (state.replayTail.length ? state.replayTail.map(function (ev) {
      try { return JSON.stringify(ev); } catch (e) { return String(ev); }
    }).join('\n') : '（点击「导出 Replay v2」或执行几步动作后查看尾部事件）');

    return [
      '<details class="ma-v3-details">',
      '  <summary>防雾审计视图（当前席位 ' + esc(state.viewerSeat) + ' 裁剪后 JSON · 供实时核验）</summary>',
      '  <pre class="ma-v3-pre">' + esc(obsJson) + '</pre>',
      '</details>',
      '<details class="ma-v3-details">',
      '  <summary>match_replay.v2 事件尾部 / 导出预览</summary>',
      '  <pre class="ma-v3-pre">' + esc(replayText) + '</pre>',
      '</details>'
    ].join('');
  }

  function render() {
    if (!state.container || !global.document) return;
    var activeFocusId = null;
    try {
      var ae = global.document.activeElement;
      if (ae && ae.id) activeFocusId = ae.id;
    } catch (e) {}
    var searchSelStart = null;
    if (activeFocusId === 'ma-v3-search') {
      try { searchSelStart = global.document.activeElement.selectionStart; } catch (e) {}
    }

    var meta = currentGameMeta();
    var q = state.searchQuery.trim().toLowerCase();
    var filtered = state.games.filter(function (g) {
      if (!q) return true;
      return (g.title_zh + ' ' + g.title_en + ' ' + g.game_id + ' ' + g.category).toLowerCase().indexOf(q) !== -1;
    });

    var seats = state.seats.length ? state.seats : ['S0', 'S1', 'S2'];
    var html = [];
    html.push('<div class="ma-v3-shell" data-ma-theme="' + (isDark() ? 'dark' : 'light') + '">');

    /* Left sticky sidebar */
    html.push('  <aside class="ma-v3-sidebar" aria-label="Node 引擎目录">');
    html.push('    <div class="ma-v3-brand">');
    html.push('      <div class="ma-v3-brand-title">MotionArena v3</div>');
    html.push('      <div class="ma-v3-brand-sub ma-v3-num">' + state.games.length + ' 款 Tier-S · Node 真核</div>');
    html.push('    </div>');
    html.push('    <div class="ma-v3-search-wrap">');
    html.push('      <label class="ma-v3-search-label" for="ma-v3-search">筛选游戏</label>');
    html.push('      <input id="ma-v3-search" class="ma-v3-search" type="search" aria-label="筛选游戏" placeholder="筛选 9 款引擎…" value="' + esc(state.searchQuery) + '">');
    html.push('    </div>');
    html.push('    <div class="ma-v3-game-list" role="tablist" aria-label="选择游戏引擎">');
    for (var i = 0; i < filtered.length; i++) {
      var g = filtered[i];
      var selected = g.game_id === state.selectedGameId;
      html.push('      <button type="button" class="ma-v3-game-item" role="tab" aria-selected="' + (selected ? 'true' : 'false') + '" data-ma-game="' + esc(g.game_id) + '">');
      html.push('        <span class="ma-v3-game-main">');
      html.push('          <span class="ma-v3-game-name">' + esc(g.title_zh) + '</span>');
      html.push('          <span class="ma-v3-game-meta">' + esc(g.category) + (g.hidden_info ? ' · 防雾' : '') + '</span>');
      html.push('        </span>');
      html.push('        <span class="ma-v3-game-seat ma-v3-num">' + g.min_seats + (g.max_seats > g.min_seats ? '–' + g.max_seats : '') + 'P</span>');
      html.push('      </button>');
    }
    if (!filtered.length) {
      html.push('      <div style="padding:10px;font-size:12px;color:var(--ma-muted);">未匹配到引擎。</div>');
    }
    html.push('    </div>');
    html.push('    <div class="ma-v3-sidebar-foot">');
    html.push('      <span>默认裁判：Qwen4-Max · DeepSeek-V4.1-Flash</span>');
    html.push('      <span>计分口径：node_authoritative</span>');
    html.push('    </div>');
    html.push('  </aside>');

    /* Right main stage */
    html.push('  <main id="ma-v3-stage-main" class="ma-v3-stage">');
    html.push('    <header class="ma-v3-topbar">');
    html.push('      <div class="ma-v3-title-group">');
    html.push('        <h1 class="ma-v3-h1">' + esc(meta.title_zh) + '</h1>');
    html.push('        <span class="ma-v3-tag">Tier-S</span>');
    html.push('        <span class="ma-v3-tag ma-v3-tag-slate">node_authoritative</span>');
    if (meta.hidden_info) html.push('        <span class="ma-v3-tag">防雾隔离</span>');
    html.push('      </div>');
    html.push('      <div class="ma-v3-controls">');
    html.push('        <button type="button" class="ma-v3-btn-primary" data-ma-new="1"' + (!state.online || state.busy ? ' disabled' : '') + '>新对局</button>');
    html.push('        <button type="button" class="ma-v3-btn-tonal" data-ma-step-ai="1"' + (!state.online || !state.roomId || state.busy || state.done ? ' disabled' : '') + '>AI 走一步</button>');
    html.push('        <button type="button" data-ma-fast="5"' + (!state.online || !state.roomId || state.busy || state.done ? ' disabled' : '') + '>快进 5 步</button>');
    html.push('        <button type="button" data-ma-export="1"' + (!state.online || !state.roomId ? ' disabled' : '') + '>导出 Replay v2</button>');
    html.push('        <button type="button" class="ma-v3-sfx-btn" data-ma-sfx-toggle="1" aria-pressed="' + (!state.sfxMuted ? 'true' : 'false') + '" aria-label="切换操作音效">' + (state.sfxMuted ? '🔇 音效关' : '🔊 音效开') + '</button>');
    html.push('        <button type="button" data-ma-theme-toggle="1" aria-label="切换浅色或深色主题">' + (isDark() ? '浅色' : '深色') + '</button>');
    html.push('      </div>');
    html.push('    </header>');

    /* Seat Switcher & Seed Commitment bar */
    html.push('    <div class="ma-v3-subbar">');
    html.push('      <div class="ma-v3-seat-group" role="group" aria-label="切换观察席位">');
    for (var s = 0; s < seats.length; s++) {
      var sid = seats[s];
      var pressed = sid === state.viewerSeat;
      html.push('        <button type="button" class="ma-v3-seat-btn" aria-pressed="' + (pressed ? 'true' : 'false') + '" data-ma-seat="' + esc(sid) + '">');
      html.push('          <span class="ma-v3-seat-dot" style="background:' + seatColor(sid) + ';"></span>' + esc(sid));
      html.push('        </button>');
    }
    html.push('      </div>');
    html.push('      <div class="ma-v3-seed-info ma-v3-num">');
    html.push('        <span>Step <strong>' + state.stepIndex + '</strong> · Tick <strong>' + state.tick + '</strong></span>');
    html.push('        <span>seed_commitment: <code class="ma-v3-mono">' + esc(shortHash(state.seedCommitment)) + '</code></span>');
    html.push('      </div>');
    html.push('    </div>');

    if (state.statusMessage) {
      html.push('    <div class="ma-v3-banner" data-kind="' + esc(state.statusKind) + '" role="status" aria-live="polite"><span>' + esc(state.statusMessage) + '</span></div>');
    }

    html.push('    <div class="ma-v3-content">');
    html.push(renderBoard(meta));
    html.push(renderActionBar());
    html.push(renderStepInspector());
    html.push(renderTelemetryStrip());
    html.push(renderAuditDetails());
    html.push('    </div>');
    html.push('  </main>');
    html.push('</div>');

    state.container.innerHTML = html.join('');
    if (state.container.removeAttribute) state.container.removeAttribute('data-ma-theme');
    bindDomEvents();
    redrawActiveCanvas();

    if (activeFocusId === 'ma-v3-search') {
      var inp = global.document.getElementById('ma-v3-search');
      if (inp) {
        try {
          inp.focus();
          if (searchSelStart !== null && inp.setSelectionRange) inp.setSelectionRange(searchSelStart, searchSelStart);
        } catch (e) {}
      }
    }
  }

  function findActionMatching(predicate) {
    var actions = state.legalActions || [];
    for (var i = 0; i < actions.length; i++) {
      if (predicate(actions[i], i)) return actions[i];
    }
    return null;
  }

  function bindDomEvents() {
    if (!state.container) return;
    if (state.canvasCleanup) {
      try { state.canvasCleanup(); } catch (e) {}
      state.canvasCleanup = null;
    }

    var search = state.container.querySelector('#ma-v3-search');
    if (search) {
      search.addEventListener('input', function () {
        state.searchQuery = search.value;
        render();
      });
    }

    var gameBtns = state.container.querySelectorAll('[data-ma-game]');
    for (var i = 0; i < gameBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var gid = btn.getAttribute('data-ma-game');
          if (!gid) return;
          openGame(gid);
        });
      })(gameBtns[i]);
    }

    var seatBtns = state.container.querySelectorAll('[data-ma-seat]');
    for (var si = 0; si < seatBtns.length; si++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          switchSeat(btn.getAttribute('data-ma-seat'));
        });
      })(seatBtns[si]);
    }

    var newBtn = state.container.querySelector('[data-ma-new]');
    if (newBtn) newBtn.addEventListener('click', function () { createRoom(state.selectedGameId); });

    var stepAiBtn = state.container.querySelector('[data-ma-step-ai]');
    if (stepAiBtn) stepAiBtn.addEventListener('click', function () { runAutoSteps(1); });

    var fastBtn = state.container.querySelector('[data-ma-fast]');
    if (fastBtn) fastBtn.addEventListener('click', function () { runAutoSteps(5); });

    var expBtn = state.container.querySelector('[data-ma-export]');
    if (expBtn) expBtn.addEventListener('click', exportReplayV2);

    var themeBtn = state.container.querySelector('[data-ma-theme-toggle]');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        applyTheme(isDark() ? 'light' : 'dark');
        render();
      });
    }

    var sfxBtn = state.container.querySelector('[data-ma-sfx-toggle]');
    if (sfxBtn) {
      sfxBtn.addEventListener('click', function () {
        state.sfxMuted = !state.sfxMuted;
        if (!state.sfxMuted) NodeSFX.play(NodeSFX.sfxForGame(state.selectedGameId));
        render();
      });
    }

    var inspectorEl = state.container.querySelector('details[data-ma-inspector]');
    if (inspectorEl) {
      inspectorEl.addEventListener('toggle', function () {
        state.inspectorOpen = Boolean(inspectorEl.open);
      });
    }

    var histBtns = state.container.querySelectorAll('[data-ma-hist-idx]');
    for (var hi = 0; hi < histBtns.length; hi++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var idx = Number(btn.getAttribute('data-ma-hist-idx'));
          if (Number.isFinite(idx)) {
            state.selectedHistoryIdx = idx;
            render();
          }
        });
      })(histBtns[hi]);
    }

    var actBtns = state.container.querySelectorAll('[data-ma-action-idx]');
    for (var ai = 0; ai < actBtns.length; ai++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var idx = Number(btn.getAttribute('data-ma-action-idx'));
          var act = state.legalActions[idx];
          if (!act) return;
          sendStep(act.id !== undefined ? act.id : (act.action !== undefined ? act.action : act), 'human');
        });
      })(actBtns[ai]);
    }

    /* Doudizhu card toggle */
    var cardBtns = state.container.querySelectorAll('[data-ma-card]');
    for (var ci = 0; ci < cardBtns.length; ci++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var raw = btn.getAttribute('data-ma-card');
          var cid = /^\d+$/.test(raw) ? Number(raw) : raw;
          var pos = state.selectedCardIds.indexOf(cid);
          if (pos === -1) state.selectedCardIds.push(cid);
          else state.selectedCardIds.splice(pos, 1);
          render();
        });
      })(cardBtns[ci]);
    }

    /* Mahjong tile quick discard click */
    var tileBtns = state.container.querySelectorAll('[data-ma-tile]');
    for (var ti = 0; ti < tileBtns.length; ti++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var label = btn.getAttribute('data-ma-tile');
          var match = findActionMatching(function (a) {
            return formatActionShort(a) === ('打 ' + label) || formatActionShort(a).indexOf(label) !== -1;
          });
          if (match) {
            sendStep(match.id !== undefined ? match.id : (match.action !== undefined ? match.action : match), 'human');
          } else {
            setStatus('当前阶段无法直接打出「' + label + '」，请查看下方合法动作。', 'warn');
            render();
          }
        });
      })(tileBtns[ti]);
    }

    /* Sealed-bid custom bid submit */
    var bidInput = state.container.querySelector('#ma-v3-bid-input');
    if (bidInput) {
      bidInput.addEventListener('input', function () { state.bidInputValue = bidInput.value; });
    }
    var bidBtn = state.container.querySelector('[data-ma-submit-bid]');
    if (bidBtn) {
      bidBtn.addEventListener('click', function () {
        var val = bidInput ? Number(bidInput.value) : 0;
        var match = findActionMatching(function (a) {
          var txt = formatActionShort(a);
          var actId = String(a.id || (a.action && a.action.id) || '');
          return actId === ('bid_' + val) || actId === ('bid:' + val) || txt.indexOf(' ' + val) !== -1 || txt === String(val) || (a.action && Number(a.action.amount) === val);
        });
        if (match) {
          sendStep(match.id !== undefined ? match.id : (match.action !== undefined ? match.action : match), 'human');
        } else {
          setStatus('当前无法出价 ' + val + '，请参考下方合法出价动作。', 'warn');
          render();
        }
      });
    }

    /* Zuma interactive aiming & swap */
    var swapBtn = state.container.querySelector('[data-ma-zuma-swap]');
    if (swapBtn) {
      swapBtn.addEventListener('click', function () {
        var swapAct = findActionMatching(function (a) {
          return a.id === 'swap' || (a.action && a.action === 'swap') || (a.action && a.action.id === 'swap');
        });
        sendStep(swapAct ? (swapAct.action !== undefined ? swapAct.action : swapAct) : 'swap', 'human');
      });
    }

    var canvas = state.container.querySelector('canvas[data-ma-canvas="zuma"]');
    if (canvas) {
      var angleFromEvent = function (ev) {
        var rect = canvas.getBoundingClientRect();
        var x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 900;
        var y = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 600;
        return ((Math.round(Math.atan2(y - ZUMA_SHOOTER.y, x - ZUMA_SHOOTER.x) * 180 / Math.PI / 2) * 2) % 360 + 360) % 360;
      };
      var onMove = function (ev) {
        state.zumaHoverAngle = angleFromEvent(ev);
        drawZumaCanvas(canvas, (state.view && state.view.board) ? state.view.board : state.view);
      };
      var onClick = function (ev) {
        var deg = angleFromEvent(ev);
        state.zumaHoverAngle = deg;
        var aimAct = findActionMatching(function (a) {
          return a.id === 'aim:' + deg || a.action === 'aim:' + deg || (a.action && a.action.id === 'aim:' + deg);
        });
        sendStep(aimAct ? (aimAct.action !== undefined ? aimAct.action : aimAct) : ('aim:' + deg), 'human');
      };
      canvas.addEventListener('mousemove', onMove);
      canvas.addEventListener('click', onClick);
      state.canvasCleanup = function () {
        canvas.removeEventListener('mousemove', onMove);
        canvas.removeEventListener('click', onClick);
      };
    }

    /* ResizeObserver sync canvas redraw */
    if (typeof global.ResizeObserver === 'function' && state.container.querySelector('canvas[data-ma-canvas]')) {
      if (state.resizeObserver) { try { state.resizeObserver.disconnect(); } catch (e) {} }
      state.resizeObserver = new global.ResizeObserver(function () {
        redrawActiveCanvas();
      });
      var wrap = state.container.querySelector('.ma-v3-canvas-wrap');
      if (wrap) state.resizeObserver.observe(wrap);
    }
  }

  function startTtlTick() {
    if (state.ttlTimer) {
      clearInterval(state.ttlTimer);
      state.ttlTimer = null;
    }
    if (typeof setInterval === 'function') {
      state.ttlTimer = setInterval(function () {
        if (!state.mounted || !state.container || !state.expiresAt) return;
        var el = state.container.querySelector('[data-ma-ttl]');
        if (el) el.textContent = fmtCountdown(state.expiresAt);
      }, 1000);
      if (state.ttlTimer && typeof state.ttlTimer.unref === 'function') state.ttlTimer.unref();
    }
  }

  function onWindowResize() {
    redrawActiveCanvas();
  }

  /* ========= Public API ========= */

  function mount(container, opts) {
    if (!container) throw new Error('mount() requires a DOM container');
    opts = opts || {};
    state.mounted = true;
    state.container = container;
    state.apiBase = opts.apiBase !== undefined ? String(opts.apiBase) : '/api/v3/node-arena';
    if (opts.defaultGame) {
      state.selectedGameId = String(opts.defaultGame);
    } else if (global.location && typeof global.location.search === 'string') {
      try {
        var m = global.location.search.match(/[?&]game=([^&#]+)/);
        if (m && m[1]) {
          var qg = decodeURIComponent(m[1]);
          for (var gi = 0; gi < ENGINE_CATALOG.length; gi++) {
            if (ENGINE_CATALOG[gi].game_id === qg) { state.selectedGameId = qg; break; }
          }
        }
      } catch (e) {}
    }
    state.theme = readInitialTheme();

    injectStyles();
    applyTheme(state.theme);
    render();
    startTtlTick();

    if (typeof global.addEventListener === 'function') {
      global.addEventListener('resize', onWindowResize);
    }

    if (opts.autoConnect !== false) {
      loadGamesAndStart(state.selectedGameId);
    }
    return nodeArenaApi;
  }

  function listGames() {
    return state.games.slice();
  }

  function openGame(gameId, opts) {
    state.selectedGameId = String(gameId || state.selectedGameId);
    state.roomId = null;
    state.view = null;
    state.legalActions = [];
    state.selectedCardIds = [];
    state.replayTail = [];
    state.replayPreviewText = '';
    resetRoundTracking();
    if (state.online && state.apiBase) {
      return createRoom(state.selectedGameId, opts && opts.seed);
    }
    render();
    return Promise.resolve();
  }

  function unmount() {
    state.mounted = false;
    if (state.ttlTimer) {
      clearInterval(state.ttlTimer);
      state.ttlTimer = null;
    }
    if (state.resizeObserver) {
      try { state.resizeObserver.disconnect(); } catch (e) {}
      state.resizeObserver = null;
    }
    if (state.canvasCleanup) {
      try { state.canvasCleanup(); } catch (e) {}
      state.canvasCleanup = null;
    }
    if (typeof global.removeEventListener === 'function') {
      global.removeEventListener('resize', onWindowResize);
    }
    if (state.container) {
      state.container.innerHTML = '';
      state.container = null;
    }
  }

  function getState() {
    return {
      version: VERSION,
      mounted: state.mounted,
      online: state.online,
      selectedGameId: state.selectedGameId,
      roomId: state.roomId,
      viewerSeat: state.viewerSeat,
      seats: state.seats.slice(),
      tick: state.tick,
      stepIndex: state.stepIndex,
      done: state.done,
      byteSize: state.byteSize,
      theme: state.theme,
      gameCount: state.games.length
    };
  }

  var nodeArenaApi = {
    version: VERSION,
    mount: mount,
    listGames: listGames,
    openGame: openGame,
    unmount: unmount,
    getState: getState
  };

  global.MotionArenaV3 = global.MotionArenaV3 || {};
  global.MotionArenaV3.nodeArena = nodeArenaApi;
})(typeof window !== 'undefined' ? window : globalThis);
