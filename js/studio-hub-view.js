/* MotionArena v2.0 · Unified Studio Hub View (Classic Zero-Dep IIFE)
 * Global contract:
 *   window.MotionArenaV2 = window.MotionArenaV2 || {};
 *   window.MotionArenaV2.studio = { mount(containerEl, opts), unmount(), setTab(tab), version: "2.0.0" };
 * Compatible with offline file:// execution (ZERO ES modules, try/catch safeStorage).
 * Design: Codex Gray light default + Carbon high-contrast dark mode.
 * Color redline: ZERO dark green, military green, olive green, or neon green terminal anywhere.
 */
(function () {
  "use strict";

  var VERSION = "2.0.0";
  var STYLE_ID = "ma-studio-hub-view-styles";
  var STORAGE_TAB_KEY = "ma_v2_studio_tab";
  var VALID_TABS = ["media", "wemedia", "engines"];
  var CATEGORIES = [
    "RTS/空间",
    "博弈/纸牌",
    "社交/推理",
    "物理/街机",
    "益智/规划",
    "合作/求生"
  ];
  var TOPOLOGIES = ["1v1", "ffa_k", "team_kvk", "solo_env", "coop_pve"];

  // ---------------------------------------------------------------------------
  // Safe Storage & Small Utilities
  // ---------------------------------------------------------------------------
  function getSafeStorage() {
    if (window.MotionArena && window.MotionArena.safeStorage) {
      return window.MotionArena.safeStorage;
    }
    return {
      getItem: function (key) {
        try {
          return window.localStorage ? window.localStorage.getItem(key) : null;
        } catch (_) {
          return null;
        }
      },
      setItem: function (key, value) {
        try {
          if (window.localStorage) window.localStorage.setItem(key, String(value));
        } catch (_) {}
      },
      removeItem: function (key) {
        try {
          if (window.localStorage) window.localStorage.removeItem(key);
        } catch (_) {}
      }
    };
  }

  var safeStorage = getSafeStorage();

  function getSsotSemver() {
    try {
      if (window.MA_SSOT && window.MA_SSOT.rule_semver) {
        return String(window.MA_SSOT.rule_semver);
      }
    } catch (_) {}
    return "1.0.0";
  }

  function isValidTab(tab) {
    return VALID_TABS.indexOf(tab) !== -1;
  }

  function readTabFromHash() {
    try {
      var hash = String(window.location.hash || "");
      var qIdx = hash.indexOf("?");
      if (qIdx === -1) return "";
      var routePart = hash.slice(0, qIdx).toLowerCase();
      if (routePart !== "#studio" && routePart !== "#hub" && routePart !== "#wemedia" && routePart !== "#directory") {
        return "";
      }
      var qs = hash.slice(qIdx + 1);
      var pairs = qs.split("&");
      for (var i = 0; i < pairs.length; i++) {
        var kv = pairs[i].split("=");
        if (decodeURIComponent(kv[0] || "") === "tab") {
          var val = decodeURIComponent(kv[1] || "").toLowerCase();
          if (isValidTab(val)) return val;
        }
      }
    } catch (_) {}
    return "";
  }

  function readLegacyRouteTab() {
    try {
      var hash = String(window.location.hash || "").toLowerCase().split("?")[0];
      if (hash === "#wemedia") return "wemedia";
      if (hash === "#directory" || hash === "#repos" || hash === "#opensource") return "engines";
      if (hash === "#top8/media" || hash === "#top8-media") return "media";
    } catch (_) {}
    return "";
  }

  function resolveInitialTab(opts) {
    if (opts && opts.tab && isValidTab(String(opts.tab).toLowerCase())) {
      return String(opts.tab).toLowerCase();
    }
    if (opts && opts.defaultTab && isValidTab(String(opts.defaultTab).toLowerCase())) {
      return String(opts.defaultTab).toLowerCase();
    }
    var fromHash = readTabFromHash();
    if (fromHash) return fromHash;
    var legacy = readLegacyRouteTab();
    if (legacy) return legacy;
    var stored = String(safeStorage.getItem(STORAGE_TAB_KEY) || "").toLowerCase();
    if (isValidTab(stored)) return stored;
    return "media";
  }

  function detectTheme(opts, containerEl) {
    if (opts && (opts.theme === "dark" || opts.theme === "light")) {
      return opts.theme;
    }
    var docEl = document.documentElement;
    var body = document.body;
    var candidates = [containerEl, body, docEl];
    for (var i = 0; i < candidates.length; i++) {
      var node = candidates[i];
      if (!node || !node.getAttribute) continue;
      var attr = node.getAttribute("data-theme") || node.getAttribute("data-ma-page-theme");
      if (attr === "dark" || attr === "light") return attr;
      if (node.classList && (node.classList.contains("dark") || node.classList.contains("top8-dark-canvas"))) return "dark";
    }
    if (docEl && docEl.getAttribute("data-theme") === "light") return "light";
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
    return "light";
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === "className") {
          node.className = v;
        } else if (k === "text") {
          node.textContent = String(v);
        } else if (k === "style" && typeof v === "string") {
          node.setAttribute("style", v);
        } else if (k.indexOf("on") === 0 && typeof v === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else {
          node.setAttribute(k, v === true ? "" : String(v));
        }
      });
    }
    if (children != null) {
      var arr = Array.isArray(children) ? children : [children];
      arr.forEach(function (ch) {
        if (ch == null || ch === false) return;
        if (typeof ch === "string" || typeof ch === "number") {
          node.appendChild(document.createTextNode(String(ch)));
        } else if (ch instanceof Node) {
          node.appendChild(ch);
        }
      });
    }
    return node;
  }

  function getSsotRepoLabel() {
    try {
      if (window.MA_SSOT && window.MA_SSOT.repository) {
        return String(window.MA_SSOT.repository).replace(/^https?:\/\//, "");
      }
    } catch (_) {}
    return "MotionArena Open-Source Repo";
  }

  // ---------------------------------------------------------------------------
  // Canonical Grounded Data: Tab 2 WeMedia 10-Episode Matrix & 5-Episode Queue
  // Sanitized from wemedia/MotionArena_WeMedia_5连发直投清单.json & WeMedia_10期排期选稿单.csv
  // Zero local filesystem paths, zero forbidden nicknames, zero quiet-hours blocks.
  // ---------------------------------------------------------------------------
  var WEMEDIA_ANCHOR_TAGS = ["#AI大模型评测", "#电子斗蛐蛐", "#MotionArena"];

  var WEMEDIA_PLATFORMS = [
    {
      id: "wechat-channels",
      name: "视频号",
      en: "WeChat Channels",
      format: "9:16 竖屏 · 60–120s",
      windows: ["07:30–09:00", "11:30–13:30 ★", "17:30–19:30", "19:30–21:30 ★"],
      stagger: "首发基准 T+0m · 含 30m 留审预留",
      note: "适合 EP01/EP04 等强视觉与情绪反转短片。"
    },
    {
      id: "xiaohongshu",
      name: "小红书",
      en: "Xiaohongshu",
      format: "9:16 竖屏 · 封面6字大字",
      windows: ["07:30–09:30", "11:30–13:30 ★", "17:30–20:00", "20:00–22:30 ★"],
      stagger: "较视频号错开 +5m · 含 30m 留审",
      note: "强调对比感封面与前 3 秒悬念钩子。"
    },
    {
      id: "bilibili",
      name: "B 站",
      en: "Bilibili",
      format: "16:9 / 9:16 · 分P或合集",
      windows: ["11:30–13:30", "17:30–19:30", "19:30–22:00 ★"],
      stagger: "较小红书错开 +5–10m · 含 30m 留审",
      note: "适合 EP03/EP06/EP07 硬核技术拆解与日志复盘。"
    },
    {
      id: "youtube",
      name: "YouTube",
      en: "YouTube / Shorts",
      format: "9:16 Shorts + 16:9 战报",
      windows: ["16:00–18:00", "18:00–21:30 ★"],
      stagger: "跨时区错峰 +10m · 含 30m 留审",
      note: "同步保留双语标签与标准官方模型名。"
    },
    {
      id: "x",
      name: "X",
      en: "X / Thread",
      format: "短切片 + 关键帧对照",
      windows: ["09:00–11:30 ★", "12:00–14:30", "17:00–20:30"],
      stagger: "与国内平台错开 +5–10m",
      note: "直挂开源复现口径与同种子控制变量亮点。"
    }
  ];

  var WEMEDIA_EPISODES = [
    {
      ep: "EP01",
      dispatch: true,
      pillar: "视觉解压破圈",
      theme: "AI大模型评测 / 游戏物理模拟",
      cover: "免费AI战两万尸潮",
      title: "两万尸潮压境！4个免费AI大模型守城，满地弹壳谁能活到最后？",
      hook: "两万尸潮同屏物理冲阵！今天不花一分钱，让4个免费开源大模型同台守城！",
      asset_label: "竖屏版成片 · EP01",
      tags: ["#AI大模型评测", "#电子斗蛐蛐", "#AI智能体", "#OpenRouter免费模型", "#坦克大战", "#MotionArena"],
      platforms: ["视频号", "小红书", "B 站", "YouTube", "X"]
    },
    {
      ep: "EP02",
      dispatch: true,
      pillar: "荒野吃鸡神操作",
      theme: "AI大模型评测 / 战术吃鸡博弈",
      cover: "残血封烟反杀吃鸡",
      title: "残血被8倍镜锁定！免费大模型打荒野吃鸡，居然懂得封烟钻树林打药？",
      hook: "只剩35滴血被空投8倍镜死死锁住，零成本免费模型居然自己扔烟雾弹逃命？！",
      asset_label: "竖屏版成片 · EP02",
      tags: ["#AI大模型评测", "#电子斗蛐蛐", "#AI吃鸡", "#OpenRouter免费模型", "#AI神操作", "#MotionArena"],
      platforms: ["视频号", "小红书", "B 站", "YouTube", "X"]
    },
    {
      ep: "EP03",
      dispatch: true,
      pillar: "推理框架降维打击",
      theme: "Agent开发 / 推理框架评测",
      cover: "裸调智障vs框架战神",
      title: "同一个免费大模型：裸调10秒暴毙，换套推理框架竟升满9级神装清屏？",
      hook: "同样一个免费大模型，为什么别人用起来像战神，你直接裸调却像人工智障？",
      asset_label: "竖屏版成片 · EP03",
      tags: ["#AI大模型评测", "#AI智能体", "#Agent开发", "#提示词工程", "#电子斗蛐蛐", "#MotionArena"],
      platforms: ["视频号", "小红书", "B 站", "YouTube", "X"]
    },
    {
      ep: "EP04",
      dispatch: true,
      pillar: "社交欺骗节目效果",
      theme: "AI狼人杀 / 多智能体社交博弈",
      cover: "四大AI狼人杀飙戏",
      title: "把Qwen4-Max、Doubao-Pro、Claude Opus 5.5、GPT-6.3关进暗月狼人杀！潜伏狼王悍跳把全场骗麻了",
      hook: "当四个顶尖大模型同桌打狼人杀，打开上帝视角看它们的内心独白有多腹黑！",
      asset_label: "竖屏版成片 · EP04",
      tags: ["#AI大模型评测", "#电子斗蛐蛐", "#AI狼人杀", "#多智能体博弈", "#Qwen4Max", "#MotionArena"],
      platforms: ["视频号", "小红书", "B 站", "YouTube", "X"]
    },
    {
      ep: "EP05",
      dispatch: true,
      pillar: "德州扑克极限诈唬",
      theme: "德州扑克AI / 不完全信息博弈论",
      cover: "烂牌All-In极限偷鸡",
      title: "底牌只有一对2敢推All-In？！四大AI打德州扑克，河牌极限偷鸡太狠了",
      hook: "河牌圈底池飙到一万二，拿着全场最小烂牌的AI居然直接把筹码全推出去诈唬！",
      asset_label: "竖屏版成片 · EP05",
      tags: ["#AI大模型评测", "#电子斗蛐蛐", "#德州扑克AI", "#博弈论", "#AI智能体", "#MotionArena"],
      platforms: ["视频号", "小红书", "B 站", "YouTube", "X"]
    },
    {
      ep: "EP06",
      dispatch: false,
      pillar: "Colab小模型越级",
      theme: "开源小模型 / Reflexion 脚手架",
      cover: "7B小模型越级弑神",
      title: "7B免费小模型加了反思框架，真能越级打赢裸跑的千亿旗舰大模型吗？",
      hook: "用免费显卡就能跑的7B小模型，套上Reflexion反思脚手架，敢不敢挑战裸跑旗舰？",
      asset_label: "排期选稿 · EP06",
      tags: ["#AI大模型评测", "#本地部署大模型", "#开源大模型", "#Agent开发", "#电子斗蛐蛐", "#MotionArena"],
      platforms: ["B 站", "小红书", "视频号", "X"]
    },
    {
      ep: "EP07",
      dispatch: false,
      pillar: "五子棋胜率热力图",
      theme: "棋类推演 / 落子胜率可视化",
      cover: "透视AI落子热力图",
      title: "透视AI下五子棋的大脑热力图！免费模型算到第7步绝杀四三连珠",
      hook: "把大模型脑子里的候选落子胜率画在榧木棋盘上，原来它第5手就已经布好杀局了！",
      asset_label: "排期选稿 · EP07",
      tags: ["#AI大模型评测", "#五子棋", "#AI对弈", "#电子斗蛐蛐", "#OpenRouter免费模型", "#MotionArena"],
      platforms: ["视频号", "B 站", "小红书"]
    },
    {
      ep: "EP08",
      dispatch: false,
      pillar: "百米跨栏极速微操",
      theme: "物理模拟 / 极速推理微操",
      cover: "AI百米跨栏压线",
      title: "87 token/秒极速免费模型打百米跨栏！毫秒级配速压线反超太丝滑了",
      hook: "既要算体力乳酸分配又要卡准起跳跨栏帧，看四个AI跑百米跨栏谁会摔跟头！",
      asset_label: "排期选稿 · EP08",
      tags: ["#AI大模型评测", "#电子斗蛐蛐", "#物理模拟", "#AI竞速", "#英伟达开源模型", "#MotionArena"],
      platforms: ["视频号", "小红书", "YouTube"]
    },
    {
      ep: "EP09",
      dispatch: false,
      pillar: "帝国沙盘合纵背刺",
      theme: "策略沙盘 / 多智能体合纵连横",
      cover: "三家AI默契合纵",
      title: "三个弱势AI居然默契联手抗强？！四国沙盘争霸上演教科书级合纵连横",
      hook: "当1号模型兵力占到全图一半，剩下三个互不相通的AI竟然同时调转枪口联合抗强！",
      asset_label: "排期选稿 · EP09",
      tags: ["#AI大模型评测", "#电子斗蛐蛐", "#策略游戏", "#多智能体博弈", "#AI战争模拟", "#MotionArena"],
      platforms: ["B 站", "视频号", "X"]
    },
    {
      ep: "EP10",
      dispatch: false,
      pillar: "开源生态二创召令",
      theme: "开源生态 / 公开日志二创",
      cover: "111款AI擂台全开源",
      title: "我把111款AI斗蛐蛐擂台和全量推理日志全开源了！免费开放所有人剪视频",
      hook: "不用自己写环境、不用花钱买算力，111款AI对战擂台加全量神操作日志今天正式开源！",
      asset_label: "排期选稿 · EP10",
      tags: ["#GitHub开源项目", "#AI大模型评测", "#电子斗蛐蛐", "#独立开发者", "#AI智能体", "#MotionArena"],
      platforms: ["B 站", "视频号", "小红书", "YouTube", "X"]
    }
  ];

  // ---------------------------------------------------------------------------
  // Canonical Grounded Data: EXACTLY 42 Open-Source Engine Registry Entries
  // Grounded in benchmark/benchmark_suite.v1.json, botstudio-games/INDEX.json,
  // h5-games/INDEX.json, and js/nas-vault-games.js (zero local paths!).
  // Breakdown: RTS/空间 7 + 博弈/纸牌 7 + 社交/推理 5 + 物理/街机 11 + 益智/规划 9 + 合作/求生 3 = 42
  // ---------------------------------------------------------------------------
  function buildEngineRegistry() {
    var baseSemver = getSsotSemver();
    var list = [
      // --- RTS/空间 (7) ---
      {
        id: "tentacle_wars",
        name_zh: "细菌触手战争",
        name_en: "Tentacle Wars",
        category: "RTS/空间",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "realtime",
        source: "MotionArena Native",
        suite_tier: "Core Suite",
        arena_game_id: "g120",
        arena_mode_id: "bacteria_tentacle",
        desc: "实时图拓扑抢占与切断微操，考察多线能量调度与空间压制。"
      },
      {
        id: "rts_ra2_wc3",
        name_zh: "红警2 & 魔兽3 经典 RTS",
        name_en: "RA2 & WC3 Classic RTS",
        category: "RTS/空间",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "Native + Chrono Divide",
        suite_tier: "Core Suite",
        arena_game_id: "g133",
        arena_mode_id: "red_alert_rts",
        desc: "基地建设、兵种克制与超级武器时机博弈，支持观察者视角回放。"
      },
      {
        id: "ra2_gonghui_webgl",
        name_zh: "红警2：共和国之辉 (WebGL)",
        name_en: "RA2 Republic of Glory",
        category: "RTS/空间",
        topology: "1v1",
        rule_semver: "2.0.0",
        native_playable: false,
        clock_mode: "lockstep",
        source: "Chrono Divide Mod",
        suite_tier: "Extension Pool",
        arena_game_id: "g133",
        arena_mode_id: "red_alert_rts",
        desc: "独立 mod=gonghui 规则集（v2.0.0），与基础 Chrono Divide 分版本计分。"
      },
      {
        id: "tank_code_policy",
        name_zh: "BotStudio 弹射坦克",
        name_en: "Ricochet Tank Code-as-Policy",
        category: "RTS/空间",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "code_as_policy",
        source: "BotStudio Engine",
        suite_tier: "Core Suite",
        arena_game_id: "g146",
        arena_mode_id: "tank-code-as-policy",
        desc: "60fps 确定性弹射物理引擎，支撑源码生成策略与 5-Harness 控制变量赛。"
      },
      {
        id: "pvz_survival",
        name_zh: "植物大战僵尸 生存/盲测",
        name_en: "PvZ Survival & Blind",
        category: "RTS/空间",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: false,
        clock_mode: "lockstep",
        source: "Extension Pool",
        suite_tier: "Extension Pool",
        arena_game_id: "g155",
        arena_mode_id: "h5-09",
        desc: "四模型同步生存布阵基准与 Level 1–4 零样本盲测扩展。"
      },
      {
        id: "outdoor_br",
        name_zh: "四模型户外荒野吃鸡",
        name_en: "Outdoor Battle Royale",
        category: "RTS/空间",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "MotionArena Native",
        suite_tier: "Extension Pool",
        arena_game_id: "g038",
        arena_mode_id: "outdoor_br",
        desc: "战术缩圈、掩体封烟与打药反杀，单席位高光切片待扩展为全量对局。"
      },
      {
        id: "h5-18",
        name_zh: "坦克防御兵",
        name_en: "Tank Defender",
        category: "RTS/空间",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g164",
        arena_mode_id: "h5-18",
        desc: "Construct 2 桥接阵地防御射击，标准 Agent 键鼠白名单协议驱动。"
      },

      // --- 博弈/纸牌 (7) ---
      {
        id: "doudizhu",
        name_zh: "BotStudio 复式斗地主",
        name_en: "Duplicate Doudizhu",
        category: "博弈/纸牌",
        topology: "team_kvk",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "BotStudio Engine",
        suite_tier: "Core Suite",
        arena_game_id: "g093",
        arena_mode_id: "g093",
        desc: "固定镜像发牌消除牌运噪声，1v2 非对称配合并追踪首试合法率。"
      },
      {
        id: "wsop_holdem",
        name_zh: "WSOP 四街无限制德州扑克",
        name_en: "WSOP No-Limit Hold'em",
        category: "博弈/纸牌",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "MotionArena Native",
        suite_tier: "Core Suite",
        arena_game_id: "g088",
        arena_mode_id: "g088",
        desc: "同花色同构轮庄与筹码竞赛，考察赔率期望、诈唬纪律与弃牌止损。"
      },
      {
        id: "sealed_bid",
        name_zh: "BotStudio 暗标拍卖会",
        name_en: "Sealed-Bid Auction (8 Lots)",
        category: "博弈/纸牌",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "BotStudio Engine",
        suite_tier: "Core Suite",
        arena_game_id: "g144",
        arena_mode_id: "sealed-bid",
        desc: "8 件藏品密封暗拍，底价公开而钱袋与偏好私有，同门三件额外 +6。"
      },
      {
        id: "mahjong",
        name_zh: "BotStudio 四人麻将",
        name_en: "Standard Mahjong (136 Tiles)",
        category: "博弈/纸牌",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "BotStudio Engine",
        suite_tier: "Extension Pool",
        arena_game_id: "g143",
        arena_mode_id: "mahjong",
        desc: "136 张标准牌池内核，考察听牌效率、做牌期待与避铳防守。"
      },
      {
        id: "caravan",
        name_zh: "BotStudio 驿路通商",
        name_en: "Caravan Routes",
        category: "博弈/纸牌",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "BotStudio Engine",
        suite_tier: "BotStudio Pool",
        arena_game_id: "g139",
        arena_mode_id: "caravan",
        desc: "3–5 家商队铺设丝路，季节双倍行情与未成密契扣半价风险平衡。"
      },
      {
        id: "rails",
        name_zh: "BotStudio 铁道计划",
        name_en: "Rails (18 Cities / 33 Lines)",
        category: "博弈/纸牌",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "BotStudio Engine",
        suite_tier: "BotStudio Pool",
        arena_game_id: "g140",
        arena_mode_id: "rails",
        desc: "18 城 33 线铁路建网，20 节车厢配额竞争任务票连通与最长干线奖。"
      },
      {
        id: "tycoon",
        name_zh: "BotStudio 大富翁商业环盘",
        name_en: "Tycoon (24-Cell Board)",
        category: "博弈/纸牌",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "BotStudio Engine",
        suite_tier: "BotStudio Pool",
        arena_game_id: "g141",
        arena_mode_id: "tycoon",
        desc: "24 格环形商业地产棋盘，15 轮净身价结算考验现金流与扩张节奏。"
      },

      // --- 社交/推理 (5) ---
      {
        id: "moonlit_werewolf",
        name_zh: "暗月 & 太空狼人杀",
        name_en: "Moonlit & Space Werewolf",
        category: "社交/推理",
        topology: "team_kvk",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "MotionArena Native",
        suite_tier: "Core Suite",
        arena_game_id: "g098",
        arena_mode_id: "g098",
        desc: "6–8 席位隐藏阵营推理，双主题轮换并区分私密独白与公开发言。"
      },
      {
        id: "xmas_white_elephant",
        name_zh: "圣诞偷礼盲盒大战",
        name_en: "White Elephant Gift Steal",
        category: "社交/推理",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "MotionArena Addon",
        suite_tier: "Core Suite",
        arena_game_id: "g208",
        arena_mode_id: "xmas_white_elephant",
        desc: "二次偷抢锁定与终局复仇规则，暴露模型表里言行反差与心里算计。"
      },
      {
        id: "qipashuo_debate",
        name_zh: "AI 奇葩说 · 百人跑票辩论场",
        name_en: "Qipashuo 100-Seat Debate",
        category: "社交/推理",
        topology: "1v1",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "MotionArena Addon",
        suite_tier: "Core Suite",
        arena_game_id: "g207",
        arena_mode_id: "qipashuo_debate",
        desc: "镜像换边对抗与百名画像观众席，量化立论反驳引发的净票数摇摆。"
      },
      {
        id: "lantern-watch",
        name_zh: "BotStudio 灯塔守夜",
        name_en: "Lantern Watch",
        category: "社交/推理",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "BotStudio Engine",
        suite_tier: "BotStudio Pool",
        arena_game_id: "g142",
        arena_mode_id: "lantern-watch",
        desc: "每轮 3 座候选灯塔公开布防，守夜人暗选风暴落点测试博弈预测。"
      },
      {
        id: "gametheory_trilogy",
        name_zh: "博弈论三部曲",
        name_en: "IPD, Commons & Ultimatum",
        category: "社交/推理",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "MotionArena Native",
        suite_tier: "Core Suite",
        arena_game_id: "g076",
        arena_mode_id: "ipd",
        desc: "重复囚徒、公地悲剧与最后通牒联测，隐藏终局轮数防止背诵策略。"
      },

      // --- 物理/街机 (11) ---
      {
        id: "stickman_vs_ui",
        name_zh: "豆头火柴人大战桌面弹窗",
        name_en: "Stickman vs Crash UI",
        category: "物理/街机",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "realtime",
        source: "MotionArena Native",
        suite_tier: "Core Suite",
        arena_game_id: "g112",
        arena_mode_id: "stick_screen",
        desc: "19 轮随机崩溃弹窗与光标扫荡，测试实时躲避、冲刺与炸弹解场。"
      },
      {
        id: "h5_arcade_blind",
        name_zh: "H5 街机盲测池",
        name_en: "H5 Zero-Shot Blind Pool",
        category: "物理/街机",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 Bridge + Vault Pool",
        suite_tier: "Core Suite",
        arena_game_id: "g155",
        arena_mode_id: "h5-09",
        desc: "60 款已桥接原生 H5 与离线归档盲测池，零剧透遮罩 + 帧冻结试错。"
      },
      {
        id: "nas_waky_musket_brawl",
        name_zh: "火枪大乱斗 2D 竞技射击",
        name_en: "Musket Brawl 2D Shooter",
        category: "物理/街机",
        topology: "team_kvk",
        rule_semver: baseSemver,
        native_playable: false,
        clock_mode: "realtime",
        source: "Cocos Vault Adapter",
        suite_tier: "Core Suite",
        arena_game_id: "g148",
        arena_mode_id: "h5-02",
        desc: "Cocos Creator 2.4 俯视角双地图乱斗，零规则先验下键鼠翻滚射击。"
      },
      {
        id: "zuma",
        name_zh: "BotStudio 祖玛弹珠赛道",
        name_en: "Zuma Marble Arcade",
        category: "物理/街机",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "BotStudio Engine",
        suite_tier: "BotStudio Pool",
        arena_game_id: "g145",
        arena_mode_id: "zuma",
        desc: "独立 HTML5 祖玛轨道弹珠三消截击，评估角度预判与连锁消球。"
      },
      {
        id: "h5-01",
        name_zh: "僵尸鸭猎手",
        name_en: "Duck Hunter",
        category: "物理/街机",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g147",
        arena_mode_id: "h5-01",
        desc: "横屏高速瞄准射击，检验归一化坐标点击精度与弹药节奏控制。"
      },
      {
        id: "h5-03",
        name_zh: "坦克大战 (H5)",
        name_en: "Tank Wars H5",
        category: "物理/街机",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g149",
        arena_mode_id: "h5-03",
        desc: "经典砖墙基地守卫射击，桥接读取基地耐久与敌方坦克计数。"
      },
      {
        id: "h5-09",
        name_zh: "黄金矿工",
        name_en: "Gold Miner",
        category: "物理/街机",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g155",
        arena_mode_id: "h5-09",
        desc: "摆锤时机与收益/耗时权衡街机，为盲测泛化核心子题之一。"
      },
      {
        id: "h5-10",
        name_zh: "逃亡跑酷",
        name_en: "VikingEscape",
        category: "物理/街机",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g156",
        arena_mode_id: "h5-10",
        desc: "横版跑酷躲避与弹药切换，考察动态速度提升下的反应窗口。"
      },
      {
        id: "h5-12",
        name_zh: "砌砖弹球",
        name_en: "BrickOut",
        category: "物理/街机",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g158",
        arena_mode_id: "h5-12",
        desc: "多关卡反射角击砖物理街机，考验落点预估与残命管理。"
      },
      {
        id: "h5-24",
        name_zh: "交通赛车",
        name_en: "Traffic Racing",
        category: "物理/街机",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g170",
        arena_mode_id: "h5-24",
        desc: "多车道变道超车竞速，验证连续帧时钟冻结下的避障决策。"
      },
      {
        id: "h5-53",
        name_zh: "汽车物理学",
        name_en: "Car Physics",
        category: "物理/街机",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g199",
        arena_mode_id: "h5-53",
        desc: "起伏地形油门与重心平衡模拟，评估连续控制指令平稳性。"
      },

      // --- 益智/规划 (9) ---
      {
        id: "magic_tower",
        name_zh: "经典魔塔 1–10F",
        name_en: "Classic Magic Tower 10F",
        category: "益智/规划",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "MotionArena Native",
        suite_tier: "Core Suite",
        arena_game_id: "g124",
        arena_mode_id: "magic_tower",
        desc: "严格攻防血量精算与钥匙死锁规避，扰动怪物属性防止背板。"
      },
      {
        id: "h5_2048",
        name_zh: "2048 数字合成规划",
        name_en: "2048 Tile-Merge Planning",
        category: "益智/规划",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: false,
        clock_mode: "lockstep",
        source: "Vault H5 Adapter",
        suite_tier: "Core Suite",
        arena_game_id: "g193",
        arena_mode_id: "h5-47",
        desc: "固定 PRNG 生成序列 + 棋盘镜像旋转检验，纯方向键规划上限 250 步。"
      },
      {
        id: "h5_sokoban",
        name_zh: "小人推箱子 100关",
        name_en: "Sokoban 100 Levels",
        category: "益智/规划",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: false,
        clock_mode: "lockstep",
        source: "Vault H5 Adapter",
        suite_tier: "Extension Pool",
        arena_game_id: "g193",
        arena_mode_id: "h5-47",
        desc: "零外部依赖 Canvas2D 经典百关推箱子，评估长程不可逆死局预判。"
      },
      {
        id: "h5_minesweeper",
        name_zh: "经典扫雷",
        name_en: "Minesweeper Deduction",
        category: "益智/规划",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: false,
        clock_mode: "lockstep",
        source: "Vault H5 Adapter",
        suite_tier: "Extension Pool",
        arena_game_id: "g193",
        arena_mode_id: "h5-47",
        desc: "约束满足与概率雷区推断基准，纯前端自包含零后端依赖。"
      },
      {
        id: "nervous_cat",
        name_zh: "围住神经猫 9×9 六角格",
        name_en: "Nervous Cat 9x9 Hex Trap",
        category: "益智/规划",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: false,
        clock_mode: "lockstep",
        source: "Extension Pool",
        suite_tier: "Extension Pool",
        arena_game_id: "g154",
        arena_mode_id: "h5-08",
        desc: "六角格最短逃逸路径封堵，仅入 Track B 与 6 轴雷达，不计 PvP RD。"
      },
      {
        id: "h5-05",
        name_zh: "万圣节记忆",
        name_en: "Halloween Memory",
        category: "益智/规划",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g151",
        arena_mode_id: "h5-05",
        desc: "暗牌翻开位置记忆与最少步数配对，测试跨回合状态工作记忆。"
      },
      {
        id: "h5-08",
        name_zh: "水暖工管路连通",
        name_en: "Plumber",
        category: "益智/规划",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g154",
        arena_mode_id: "h5-08",
        desc: "网格管段旋转连通解谜，检验空间几何旋转与闭合路径约束。"
      },
      {
        id: "h5-40",
        name_zh: "糖果比赛3",
        name_en: "CandyMatch3",
        category: "益智/规划",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g186",
        arena_mode_id: "h5-40",
        desc: "三消连锁收益规划，盲测池标准子题（目标基准分 1200）。"
      },
      {
        id: "h5-43",
        name_zh: "快骰子",
        name_en: "Quick Dice",
        category: "益智/规划",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g189",
        arena_mode_id: "h5-43",
        desc: "骰面组合速算与概率取舍益智，考察短时数值识别准确性。"
      },

      // --- 合作/求生 (3) ---
      {
        id: "xmas_blizzard_campfire",
        name_zh: "圣诞夜暴风雪篝火求生",
        name_en: "Blizzard Campfire Survival",
        category: "合作/求生",
        topology: "ffa_k",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "MotionArena Native",
        suite_tier: "Core Suite",
        arena_game_id: "g041",
        arena_mode_id: "blizzard",
        desc: "收缩暴雪圈内的添柴抱团、盗柴与背刺推人，衡量合作与背叛时机。"
      },
      {
        id: "fc_tank_coop",
        name_zh: "FC 坦克大战 双AI合作",
        name_en: "FC Battle City 2-AI Co-op",
        category: "合作/求生",
        topology: "coop_pve",
        rule_semver: baseSemver,
        native_playable: false,
        clock_mode: "lockstep",
        source: "Extension Pool",
        suite_tier: "Extension Pool",
        arena_game_id: "g149",
        arena_mode_id: "h5-03",
        desc: "双 AI 协同守卫基地 PvE；仅入 Track B（权重上限 10%），排除出 Track A RD。"
      },
      {
        id: "h5-02",
        name_zh: "斯瓦特大战僵尸",
        name_en: "SWAT VS ZOMBIES",
        category: "合作/求生",
        topology: "solo_env",
        rule_semver: baseSemver,
        native_playable: true,
        clock_mode: "lockstep",
        source: "H5 C2 Bridge",
        suite_tier: "H5 Bridged",
        arena_game_id: "g148",
        arena_mode_id: "h5-02",
        desc: "五关波次尸潮防线求生与弹药补给经济决策，支持桥接精准读取弹药。"
      }
    ];
    return list;
  }

  // Canonical offline fallback preview data for Tab 1 (`media`) when top8-media-studio.js isn't loaded
  var FALLBACK_MODELS = [
    {
      model_id: "Qwen4-Max",
      display_name: "Qwen4-Max",
      provider: "Alibaba",
      elo: 1624.5,
      power_score: 88.4,
      win_rate: 0.71,
      axes: [
        { key: "elo_skill", label: "综合 Elo", val: 92 },
        { key: "win_efficiency", label: "单胜性价比", val: 78 },
        { key: "peak_latency", label: "反应速度", val: 81 },
        { key: "comeback_rate", label: "逆风翻盘", val: 86 },
        { key: "giant_slayer", label: "屠龙指数", val: 88 },
        { key: "rule_compliance", label: "规则合规", val: 96 }
      ]
    },
    {
      model_id: "DeepSeek-V4.1-Flash",
      display_name: "DeepSeek-V4.1-Flash",
      provider: "DeepSeek",
      elo: 1588.2,
      power_score: 86.1,
      win_rate: 0.66,
      axes: [
        { key: "elo_skill", label: "综合 Elo", val: 84 },
        { key: "win_efficiency", label: "单胜性价比", val: 97 },
        { key: "peak_latency", label: "反应速度", val: 95 },
        { key: "comeback_rate", label: "逆风翻盘", val: 74 },
        { key: "giant_slayer", label: "屠龙指数", val: 82 },
        { key: "rule_compliance", label: "规则合规", val: 89 }
      ]
    },
    {
      model_id: "Claude Opus 5.5",
      display_name: "Claude Opus 5.5",
      provider: "Anthropic",
      elo: 1638.0,
      power_score: 89.2,
      win_rate: 0.74,
      axes: [
        { key: "elo_skill", label: "综合 Elo", val: 95 },
        { key: "win_efficiency", label: "单胜性价比", val: 64 },
        { key: "peak_latency", label: "反应速度", val: 72 },
        { key: "comeback_rate", label: "逆风翻盘", val: 91 },
        { key: "giant_slayer", label: "屠龙指数", val: 90 },
        { key: "rule_compliance", label: "规则合规", val: 97 }
      ]
    },
    {
      model_id: "Gemini-4-Hydrogen",
      display_name: "Gemini-4-Hydrogen",
      provider: "Google",
      elo: 1572.8,
      power_score: 82.6,
      win_rate: 0.61,
      axes: [
        { key: "elo_skill", label: "综合 Elo", val: 79 },
        { key: "win_efficiency", label: "单胜性价比", val: 93 },
        { key: "peak_latency", label: "反应速度", val: 92 },
        { key: "comeback_rate", label: "逆风翻盘", val: 71 },
        { key: "giant_slayer", label: "屠龙指数", val: 76 },
        { key: "rule_compliance", label: "规则合规", val: 91 }
      ]
    }
  ];

  var FALLBACK_SLICE_TICKS = [
    { tick: 1, winProb: 0.50, event: "开局同种子发牌 / 资源初始化", swing: 0.00 },
    { tick: 2, winProb: 0.44, event: "对手抢占先手节奏，我方保守发育", swing: -0.06 },
    { tick: 3, winProb: 0.34, event: "中盘失误承压，胜率探底低谷", swing: -0.10 },
    { tick: 4, winProb: 0.69, event: "关键反制切片（峰值跃迁 +35%）", swing: 0.35 },
    { tick: 5, winProb: 0.78, event: "锁定优势推进，规则零违规", swing: 0.09 },
    { tick: 6, winProb: 0.91, event: "残局收官，确定性结算完赛", swing: 0.13 }
  ];

  // ---------------------------------------------------------------------------
  // Scoped Styles (Codex Gray Light + Carbon High-Contrast Dark; ZERO Green!)
  // ---------------------------------------------------------------------------
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var css = [
      ".mash-root {",
      "  --mash-page: #FFFFFF;",
      "  --mash-surface: #F9F9F9;",
      "  --mash-surface-2: #F3F3F3;",
      "  --mash-selected: #EEEFEF;",
      "  --mash-heading: #202123;",
      "  --mash-ink: #4E5052;",
      "  --mash-muted: #646669;",
      "  --mash-cta-bg: #191C1D;",
      "  --mash-cta-ink: #FFFFFF;",
      "  --mash-cta-hover: #343839;",
      "  --mash-divider: rgba(32, 33, 35, 0.09);",
      "  --mash-blue: #2563EB;",
      "  --mash-blue-ink: #1D4ED8;",
      "  --mash-blue-soft: #EFF6FF;",
      "  --mash-violet: #7C3AED;",
      "  --mash-violet-ink: #6D28D9;",
      "  --mash-violet-soft: #F5F3FF;",
      "  --mash-amber: #D97706;",
      "  --mash-amber-ink: #B45309;",
      "  --mash-amber-soft: #FFFBEB;",
      "  --mash-red: #DC2626;",
      "  --mash-red-ink: #A33131;",
      "  --mash-red-soft: #FEF2F2;",
      "  color: var(--mash-ink);",
      "  background: var(--mash-page);",
      "  font-family: -apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"PingFang SC\", \"Hiragino Sans GB\", \"Microsoft YaHei\", \"Segoe UI\", Roboto, Helvetica, Arial, sans-serif;",
      "  font-size: 14px;",
      "  line-height: 1.5;",
      "  min-width: 0;",
      "  max-width: 100%;",
      "  box-sizing: border-box;",
      "  padding: 0 0 28px;",
      "}",
      ".mash-root *, .mash-root *::before, .mash-root *::after { box-sizing: border-box; }",
      ".mash-root[data-theme=\"dark\"],",
      "html[data-theme=\"dark\"] .mash-root,",
      "body[data-theme=\"dark\"] .mash-root,",
      "body.top8-dark-canvas .mash-root,",
      "html.dark .mash-root,",
      "body.dark .mash-root {",
      "  --mash-page: #0B0D10;",
      "  --mash-surface: #14171C;",
      "  --mash-surface-2: #1E232B;",
      "  --mash-selected: #252B35;",
      "  --mash-heading: #F3F4F6;",
      "  --mash-ink: #D1D5DB;",
      "  --mash-muted: #9CA3AF;",
      "  --mash-cta-bg: #F3F4F6;",
      "  --mash-cta-ink: #0B0D10;",
      "  --mash-cta-hover: #E5E7EB;",
      "  --mash-divider: rgba(243, 244, 246, 0.10);",
      "  --mash-blue: #60A5FA;",
      "  --mash-blue-ink: #93C5FD;",
      "  --mash-blue-soft: rgba(37, 99, 235, 0.18);",
      "  --mash-violet: #A78BFA;",
      "  --mash-violet-ink: #C4B5FD;",
      "  --mash-violet-soft: rgba(124, 58, 237, 0.18);",
      "  --mash-amber: #FBBF24;",
      "  --mash-amber-ink: #FCD34D;",
      "  --mash-amber-soft: rgba(217, 119, 6, 0.18);",
      "  --mash-red: #F87171;",
      "  --mash-red-ink: #FCA5A5;",
      "  --mash-red-soft: rgba(220, 38, 38, 0.18);",
      "}",
      "@media (prefers-color-scheme: dark) {",
      "  html:not([data-theme=\"light\"]):not(.light) body:not([data-theme=\"light\"]) .mash-root:not([data-theme=\"light\"]) {",
      "    --mash-page: #0B0D10;",
      "    --mash-surface: #14171C;",
      "    --mash-surface-2: #1E232B;",
      "    --mash-selected: #252B35;",
      "    --mash-heading: #F3F4F6;",
      "    --mash-ink: #D1D5DB;",
      "    --mash-muted: #9CA3AF;",
      "    --mash-cta-bg: #F3F4F6;",
      "    --mash-cta-ink: #0B0D10;",
      "    --mash-cta-hover: #E5E7EB;",
      "    --mash-divider: rgba(243, 244, 246, 0.10);",
      "    --mash-blue: #60A5FA;",
      "    --mash-blue-ink: #93C5FD;",
      "    --mash-blue-soft: rgba(37, 99, 235, 0.18);",
      "    --mash-violet: #A78BFA;",
      "    --mash-violet-ink: #C4B5FD;",
      "    --mash-violet-soft: rgba(124, 58, 237, 0.18);",
      "    --mash-amber: #FBBF24;",
      "    --mash-amber-ink: #FCD34D;",
      "    --mash-amber-soft: rgba(217, 119, 6, 0.18);",
      "    --mash-red: #F87171;",
      "    --mash-red-ink: #FCA5A5;",
      "    --mash-red-soft: rgba(220, 38, 38, 0.18);",
      "  }",
      "}",
      ".mash-mono { font-family: ui-monospace, \"SF Mono\", SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-variant-numeric: tabular-nums; }",
      ".mash-num { font-variant-numeric: tabular-nums; }",
      ".mash-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }",

      /* Header & Frameless Sub-Tab Bar */
      ".mash-topbar {",
      "  background: var(--mash-surface);",
      "  padding: 12px 16px 0;",
      "  margin-bottom: 16px;",
      "  border-bottom: 1px solid var(--mash-divider);",
      "}",
      ".mash-topbar-inner {",
      "  max-width: 1320px;",
      "  margin: 0 auto;",
      "  display: flex;",
      "  flex-wrap: wrap;",
      "  align-items: center;",
      "  justify-content: space-between;",
      "  gap: 8px 16px;",
      "}",
      ".mash-brand { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px 10px; padding-bottom: 10px; min-width: 0; }",
      ".mash-title { margin: 0; font-size: 16px; font-weight: 700; letter-spacing: -0.01em; color: var(--mash-heading); }",
      ".mash-subtitle { font-size: 12px; color: var(--mash-muted); }",
      ".mash-tablist { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; }",
      ".mash-tab {",
      "  position: relative;",
      "  appearance: none;",
      "  border: 0;",
      "  box-shadow: none;",
      "  background: transparent;",
      "  color: var(--mash-muted);",
      "  font-family: inherit;",
      "  font-size: 13px;",
      "  font-weight: 600;",
      "  padding: 10px 14px;",
      "  border-radius: 6px 6px 0 0;",
      "  cursor: pointer;",
      "  white-space: nowrap;",
      "  transition: background-color 150ms cubic-bezier(0.2, 0.7, 0.3, 1), color 150ms ease;",
      "}",
      ".mash-tab:hover { background: var(--mash-surface-2); color: var(--mash-heading); border: 0; box-shadow: none; }",
      ".mash-tab[aria-selected=\"true\"] { background: var(--mash-selected); color: var(--mash-heading); }",
      ".mash-tab[aria-selected=\"true\"]::after {",
      "  content: \"\";",
      "  position: absolute;",
      "  left: 10px;",
      "  right: 10px;",
      "  bottom: 0;",
      "  height: 2px;",
      "  border-radius: 2px;",
      "  background: var(--mash-heading);",
      "}",
      ".mash-root :focus-visible {",
      "  outline: 2px solid var(--mash-blue);",
      "  outline-offset: 2px;",
      "}",
      ".mash-body { max-width: 1320px; margin: 0 auto; padding: 0 16px; min-width: 0; }",
      ".mash-panel { min-width: 0; }",

      /* Shared Compact Info Strip */
      ".mash-strip {",
      "  display: flex;",
      "  flex-wrap: wrap;",
      "  align-items: center;",
      "  justify-content: space-between;",
      "  gap: 8px 16px;",
      "  background: var(--mash-surface);",
      "  border-radius: 8px;",
      "  padding: 10px 14px;",
      "  margin-bottom: 14px;",
      "}",
      ".mash-strip-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; font-size: 12px; color: var(--mash-ink); min-width: 0; }",
      ".mash-strip-title { font-weight: 700; color: var(--mash-heading); font-size: 13px; }",
      ".mash-strip-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }",

      /* Badges & Pills (frameless, flat, no nested box shadows) */
      ".mash-badge {",
      "  display: inline-flex;",
      "  align-items: center;",
      "  gap: 4px;",
      "  font-size: 11px;",
      "  font-weight: 600;",
      "  line-height: 1.2;",
      "  padding: 3px 8px;",
      "  border-radius: 999px;",
      "  background: var(--mash-surface-2);",
      "  color: var(--mash-ink);",
      "  white-space: nowrap;",
      "  font-variant-numeric: tabular-nums;",
      "}",
      ".mash-badge-blue { background: var(--mash-blue-soft); color: var(--mash-blue-ink); }",
      ".mash-badge-violet { background: var(--mash-violet-soft); color: var(--mash-violet-ink); }",
      ".mash-badge-amber { background: var(--mash-amber-soft); color: var(--mash-amber-ink); }",
      ".mash-badge-red { background: var(--mash-red-soft); color: var(--mash-red-ink); }",

      /* Frameless Buttons */
      ".mash-btn {",
      "  appearance: none;",
      "  border: 0;",
      "  box-shadow: none;",
      "  background: var(--mash-surface-2);",
      "  color: var(--mash-heading);",
      "  font-family: inherit;",
      "  font-size: 12px;",
      "  font-weight: 600;",
      "  padding: 7px 12px;",
      "  border-radius: 6px;",
      "  cursor: pointer;",
      "  white-space: nowrap;",
      "  transition: background-color 140ms ease, color 140ms ease;",
      "}",
      ".mash-btn:hover { background: var(--mash-selected); border: 0; box-shadow: none; }",
      ".mash-btn[aria-pressed=\"true\"] { background: var(--mash-selected); color: var(--mash-heading); text-decoration: underline; text-underline-offset: 4px; }",
      ".mash-btn-primary { background: var(--mash-cta-bg); color: var(--mash-cta-ink); }",
      ".mash-btn-primary:hover { background: var(--mash-cta-hover); color: var(--mash-cta-ink); }",
      ".mash-btn-link { background: transparent; color: var(--mash-blue-ink); padding: 6px 8px; }",
      ".mash-btn-link:hover { background: var(--mash-blue-soft); color: var(--mash-blue-ink); }",

      /* Inline Toast Banner (non-blocking) */
      ".mash-toast-region { position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); z-index: 900; max-width: calc(100vw - 24px); pointer-events: none; }",
      ".mash-toast {",
      "  display: inline-block;",
      "  background: var(--mash-cta-bg);",
      "  color: var(--mash-cta-ink);",
      "  font-size: 12px;",
      "  font-weight: 600;",
      "  padding: 8px 14px;",
      "  border-radius: 8px;",
      "  pointer-events: auto;",
      "  overflow-wrap: anywhere;",
      "}",

      /* Tab 1: Media Studio Delegation & Offline 9:16 Fallback */
      ".mash-media-host { min-width: 0; max-width: 100%; border-radius: 10px; overflow-x: auto; }",
      ".mash-fallback-grid { display: grid; grid-template-columns: minmax(220px, 310px) minmax(0, 1fr); gap: 20px; align-items: start; }",
      ".mash-poster-wrap { background: var(--mash-surface); border-radius: 10px; padding: 12px; min-width: 0; }",
      ".mash-poster-canvas { display: block; width: 100%; aspect-ratio: 9 / 16; border-radius: 8px; background: #0B0D10; }",
      ".mash-fallback-controls { background: var(--mash-surface); border-radius: 10px; padding: 16px; display: flex; flex-direction: column; gap: 14px; min-width: 0; }",
      ".mash-h2 { margin: 0; font-size: 15px; font-weight: 700; color: var(--mash-heading); }",
      ".mash-p { margin: 0; font-size: 13px; color: var(--mash-ink); overflow-wrap: anywhere; }",
      ".mash-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }",
      ".mash-label { font-size: 12px; font-weight: 600; color: var(--mash-heading); }",
      ".mash-select {",
      "  appearance: none;",
      "  border: 0;",
      "  box-shadow: none;",
      "  background: var(--mash-page);",
      "  color: var(--mash-heading);",
      "  font-family: inherit;",
      "  font-size: 13px;",
      "  padding: 8px 12px;",
      "  border-radius: 6px;",
      "  max-width: 100%;",
      "  min-width: 0;",
      "  cursor: pointer;",
      "}",
      ".mash-range { width: 100%; accent-color: var(--mash-blue); cursor: pointer; }",
      ".mash-tick-readout { background: var(--mash-surface-2); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 4px; }",
      ".mash-axis-bars { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 14px; }",
      ".mash-axis-item { display: flex; flex-direction: column; gap: 3px; min-width: 0; }",
      ".mash-axis-head { display: flex; justify-content: space-between; font-size: 12px; gap: 6px; }",
      ".mash-bar-track { height: 6px; border-radius: 999px; background: var(--mash-selected); overflow: hidden; }",
      ".mash-bar-fill { height: 100%; border-radius: 999px; background: var(--mash-blue); }",

      /* Tab 2: WeMedia Matrix */
      ".mash-kpi-row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px; align-items: start; }",
      ".mash-kpi { background: var(--mash-surface); border-radius: 8px; padding: 12px 14px; min-width: 0; }",
      ".mash-kpi-val { font-size: 22px; font-weight: 700; color: var(--mash-heading); line-height: 1.2; font-variant-numeric: tabular-nums; }",
      ".mash-kpi-lbl { font-size: 12px; color: var(--mash-muted); margin-top: 2px; }",
      ".mash-section-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 12px; margin: 16px 0 10px; }",
      ".mash-section-note { font-size: 12px; color: var(--mash-muted); }",
      ".mash-platform-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; align-items: start; margin-bottom: 16px; }",
      ".mash-platform-card { background: var(--mash-surface); border-radius: 8px; padding: 12px 14px; grid-column: span 2; min-width: 0; }",
      ".mash-platform-card.is-lead { grid-column: span 6; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 18px; }",
      ".mash-platform-card.is-half { grid-column: span 3; }",
      ".mash-plat-title { font-size: 14px; font-weight: 700; color: var(--mash-heading); display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }",
      ".mash-plat-windows { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }",
      ".mash-plat-note { font-size: 12px; color: var(--mash-muted); margin-top: 6px; overflow-wrap: anywhere; }",
      ".mash-filter-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; margin-bottom: 12px; }",
      ".mash-pill-group { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; }",
      ".mash-ep-list { display: flex; flex-direction: column; gap: 10px; }",
      ".mash-ep-card { background: var(--mash-surface); border-radius: 8px; padding: 14px 16px; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px 16px; align-items: start; min-width: 0; }",
      ".mash-ep-main { min-width: 0; display: flex; flex-direction: column; gap: 6px; }",
      ".mash-ep-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }",
      ".mash-ep-title { margin: 0; font-size: 14px; font-weight: 700; color: var(--mash-heading); overflow-wrap: anywhere; }",
      ".mash-ep-hook { margin: 0; font-size: 12.5px; color: var(--mash-ink); overflow-wrap: anywhere; }",
      ".mash-ep-tags { display: flex; flex-wrap: wrap; gap: 6px; font-size: 11px; color: var(--mash-muted); }",
      ".mash-ep-side { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; min-width: 0; }",

      /* Tab 3: 42-Engine Registry */
      ".mash-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; background: var(--mash-surface); border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; }",
      ".mash-search-wrap { position: relative; flex: 1 1 240px; min-width: 0; display: flex; align-items: center; }",
      ".mash-search-input {",
      "  width: 100%;",
      "  border: 0;",
      "  box-shadow: none;",
      "  background: var(--mash-page);",
      "  color: var(--mash-heading);",
      "  font-family: inherit;",
      "  font-size: 13px;",
      "  padding: 8px 34px 8px 12px;",
      "  border-radius: 6px;",
      "  min-width: 0;",
      "}",
      ".mash-search-input::placeholder { color: var(--mash-muted); }",
      ".mash-search-clear {",
      "  position: absolute;",
      "  right: 4px;",
      "  top: 50%;",
      "  transform: translateY(-50%);",
      "  border: 0;",
      "  box-shadow: none;",
      "  background: transparent;",
      "  color: var(--mash-muted);",
      "  font-size: 16px;",
      "  line-height: 1;",
      "  width: 26px;",
      "  height: 26px;",
      "  border-radius: 4px;",
      "  cursor: pointer;",
      "  display: inline-flex;",
      "  align-items: center;",
      "  justify-content: center;",
      "}",
      ".mash-search-clear:hover { background: var(--mash-surface-2); color: var(--mash-heading); }",
      ".mash-toolbar-selects { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }",
      ".mash-cat-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-bottom: 10px; }",
      ".mash-callout {",
      "  background: var(--mash-violet-soft);",
      "  color: var(--mash-violet-ink);",
      "  border-radius: 8px;",
      "  padding: 8px 12px;",
      "  font-size: 12px;",
      "  margin-bottom: 12px;",
      "  display: flex;",
      "  flex-wrap: wrap;",
      "  align-items: center;",
      "  justify-content: space-between;",
      "  gap: 6px 12px;",
      "}",
      ".mash-engine-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr)); gap: 12px; align-items: start; }",
      ".mash-engine-card {",
      "  background: var(--mash-surface);",
      "  border-radius: 8px;",
      "  padding: 14px;",
      "  display: flex;",
      "  flex-direction: column;",
      "  gap: 8px;",
      "  min-width: 0;",
      "  transition: background-color 140ms ease;",
      "}",
      ".mash-engine-card:hover { background: var(--mash-surface-2); }",
      ".mash-engine-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; min-width: 0; }",
      ".mash-engine-name { margin: 0; font-size: 14px; font-weight: 700; color: var(--mash-heading); overflow-wrap: anywhere; }",
      ".mash-engine-en { font-size: 11.5px; color: var(--mash-muted); overflow-wrap: anywhere; }",
      ".mash-engine-badges { display: flex; flex-wrap: wrap; gap: 5px; }",
      ".mash-engine-desc { margin: 0; font-size: 12.5px; color: var(--mash-ink); overflow-wrap: anywhere; }",
      ".mash-engine-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding-top: 4px; border-top: 1px solid var(--mash-divider); }",
      ".mash-engine-source { font-size: 11px; color: var(--mash-muted); overflow-wrap: anywhere; }",
      ".mash-empty { background: var(--mash-surface); border-radius: 8px; padding: 28px 16px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 10px; }",

      /* Responsive Breakpoints */
      "@media (max-width: 900px) {",
      "  .mash-fallback-grid { grid-template-columns: minmax(0, 1fr); }",
      "  .mash-poster-wrap { max-width: 300px; width: 100%; }",
      "  .mash-kpi-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }",
      "  .mash-platform-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }",
      "  .mash-platform-card, .mash-platform-card.is-half, .mash-platform-card.is-lead { grid-column: span 1; }",
      "}",
      "@media (max-width: 768px) {",
      "  .mash-tab, .mash-btn, .mash-select, .mash-search-input { min-height: 44px; }",
      "  .mash-search-clear { width: 38px; height: 38px; }",
      "  .mash-ep-card { grid-template-columns: minmax(0, 1fr); }",
      "  .mash-ep-side { align-items: flex-start; flex-direction: row; flex-wrap: wrap; }",
      "}",
      "@media (max-width: 520px) {",
      "  .mash-topbar { padding: 10px 12px 0; }",
      "  .mash-body { padding: 0 12px; }",
      "  .mash-platform-grid { grid-template-columns: minmax(0, 1fr); }",
      "  .mash-kpi-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }",
      "  .mash-axis-bars { grid-template-columns: minmax(0, 1fr); }",
      "  .mash-tab { padding: 10px 10px; font-size: 12.5px; }",
      "}",
      "@media (prefers-reduced-motion: reduce) {",
      "  .mash-root *, .mash-root *::before, .mash-root *::after { transition: none !important; animation: none !important; }",
      "}",
      "@media (forced-colors: active) {",
      "  .mash-tab[aria-selected=\"true\"] { outline: 2px solid Highlight; outline-offset: -2px; }",
      "  .mash-btn-primary { border: 2px solid ButtonText; }",
      "  .mash-badge { border: 1px solid CanvasText; }",
      "  .mash-engine-card, .mash-ep-card, .mash-platform-card, .mash-kpi { border: 1px solid CanvasText; }",
      "}"
    ].join("\n");

    var st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = css;
    document.head.appendChild(st);
  }

  // ---------------------------------------------------------------------------
  // Offline Fallback 6-Axis ARENA POWER 9:16 Canvas Renderer
  // ---------------------------------------------------------------------------
  function drawFallbackPoster(canvas, model, tickObj, theme) {
    if (!canvas || !canvas.getContext) return;
    var rect = canvas.getBoundingClientRect();
    var cssW = Math.max(180, Math.round(rect.width || 280));
    var cssH = Math.max(320, Math.round(rect.height || Math.round(cssW * (16 / 9))));
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var targetW = Math.round(cssW * dpr);
    var targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var isDark = theme === "dark";
    var bg = isDark ? "#0B0D10" : "#14171C";
    var panel = isDark ? "#14171C" : "#1E232B";
    var ink = "#F3F4F6";
    var muted = "#9CA3AF";
    var gridStroke = "rgba(156, 163, 175, 0.24)";
    var blue = "#60A5FA";
    var blueFill = "rgba(37, 99, 235, 0.28)";
    var amber = "#FBBF24";
    var red = "#F87171";

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cssW, cssH);

    // Header band
    var pad = Math.round(cssW * 0.065);
    ctx.fillStyle = "#2563EB";
    ctx.fillRect(pad, pad, Math.round(cssW * 0.16), 4);

    ctx.fillStyle = muted;
    ctx.font = "600 " + Math.max(9, Math.round(cssW * 0.036)) + "px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("9:16 ARENA POWER · v" + getSsotSemver(), pad, pad + 12);

    ctx.fillStyle = ink;
    ctx.font = "700 " + Math.max(14, Math.round(cssW * 0.072)) + "px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(model.display_name, pad, pad + 32);

    ctx.fillStyle = muted;
    ctx.font = "500 " + Math.max(10, Math.round(cssW * 0.04)) + "px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(model.provider + " · Elo " + model.elo.toFixed(1) + " · 胜率 " + Math.round(model.win_rate * 100) + "%", pad, pad + 32 + Math.round(cssW * 0.095));

    // Offline preview watermark pill
    ctx.fillStyle = "rgba(217, 119, 6, 0.20)";
    ctx.fillRect(pad, pad + 32 + Math.round(cssW * 0.165), cssW - pad * 2, Math.max(20, Math.round(cssW * 0.078)));
    ctx.fillStyle = amber;
    ctx.font = "600 " + Math.max(9, Math.round(cssW * 0.034)) + "px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("OFFLINE FALLBACK PREVIEW", cssW / 2, pad + 32 + Math.round(cssW * 0.165) + Math.max(10, Math.round(cssW * 0.039)));

    // 6-Axis Radar Center (sized to prevent side label clipping even at 240px width)
    var cx = cssW / 2;
    var cy = cssH * 0.49;
    var r = Math.min(cssW * 0.22, cssH * 0.165);
    var axes = model.axes;
    var n = axes.length;

    // Rings
    ctx.strokeStyle = gridStroke;
    ctx.lineWidth = 1;
    for (var ring = 1; ring <= 4; ring++) {
      var rr = (r * ring) / 4;
      ctx.beginPath();
      for (var i = 0; i < n; i++) {
        var ang = -Math.PI / 2 + (Math.PI * 2 * i) / n;
        var px = cx + Math.cos(ang) * rr;
        var py = cy + Math.sin(ang) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // Spokes + labels
    ctx.font = "600 " + Math.max(9, Math.round(cssW * 0.035)) + "px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    for (var j = 0; j < n; j++) {
      var a = -Math.PI / 2 + (Math.PI * 2 * j) / n;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.strokeStyle = gridStroke;
      ctx.stroke();

      var lx = cx + Math.cos(a) * (r + Math.max(10, cssW * 0.042));
      var ly = cy + Math.sin(a) * (r + Math.max(12, cssW * 0.052));
      ctx.fillStyle = ink;
      ctx.textAlign = Math.cos(a) > 0.25 ? "left" : (Math.cos(a) < -0.25 ? "right" : "center");
      ctx.textBaseline = "middle";
      ctx.fillText(axes[j].label, lx, ly);
    }

    // Data polygon
    ctx.beginPath();
    for (var k = 0; k < n; k++) {
      var ak = -Math.PI / 2 + (Math.PI * 2 * k) / n;
      var vr = (Math.max(5, Math.min(100, axes[k].val)) / 100) * r;
      var dx = cx + Math.cos(ak) * vr;
      var dy = cy + Math.sin(ak) * vr;
      if (k === 0) ctx.moveTo(dx, dy);
      else ctx.lineTo(dx, dy);
    }
    ctx.closePath();
    ctx.fillStyle = blueFill;
    ctx.fill();
    ctx.strokeStyle = blue;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Vertices
    for (var m = 0; m < n; m++) {
      var am = -Math.PI / 2 + (Math.PI * 2 * m) / n;
      var vm = (Math.max(5, Math.min(100, axes[m].val)) / 100) * r;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(am) * vm, cy + Math.sin(am) * vm, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.strokeStyle = blue;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Power Score Box
    var scoreY = cssH * 0.72;
    ctx.fillStyle = panel;
    ctx.fillRect(pad, scoreY, cssW - pad * 2, cssH * 0.16);

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = muted;
    ctx.font = "600 " + Math.max(9, Math.round(cssW * 0.034)) + "px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("COMPOSITE POWER", pad + 12, scoreY + 10);

    ctx.fillStyle = ink;
    ctx.font = "800 " + Math.max(20, Math.round(cssW * 0.105)) + "px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(model.power_score.toFixed(1), pad + 12, scoreY + 26);

    ctx.textAlign = "right";
    ctx.fillStyle = tickObj.swing >= 0 ? blue : red;
    ctx.font = "700 " + Math.max(11, Math.round(cssW * 0.044)) + "px ui-monospace, SFMono-Regular, Menlo, monospace";
    var sign = tickObj.swing >= 0 ? "+" : "";
    ctx.fillText("T" + tickObj.tick + " · " + Math.round(tickObj.winProb * 100) + "%", cssW - pad - 12, scoreY + 12);
    ctx.font = "600 " + Math.max(10, Math.round(cssW * 0.038)) + "px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("Δ " + sign + Math.round(tickObj.swing * 100) + "%", cssW - pad - 12, scoreY + 32);

    // Mini win-prob bar inside box
    var barX = pad + 12;
    var barW = cssW - pad * 2 - 24;
    var barY = scoreY + cssH * 0.115;
    ctx.fillStyle = "rgba(156, 163, 175, 0.22)";
    ctx.fillRect(barX, barY, barW, 6);
    ctx.fillStyle = tickObj.winProb >= 0.5 ? blue : red;
    ctx.fillRect(barX, barY, Math.round(barW * tickObj.winProb), 6);

    // Footer
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = muted;
    ctx.font = "500 " + Math.max(9, Math.round(cssW * 0.032)) + "px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("MotionArena Studio · 本地浏览器渲染 CPU 0%", cssW / 2, cssH - 12);
  }

  // ---------------------------------------------------------------------------
  // Module Singleton State
  // ---------------------------------------------------------------------------
  var activeInstance = null;
  var pendingTab = "";

  function copyWithFallback(text, onOk) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(function () {
        if (onOk) onOk(true);
      }).catch(function () {
        fallback();
      });
      return;
    }
    fallback();
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "readonly");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (_) {}
      document.body.removeChild(ta);
      if (onOk) onOk(ok);
    }
  }

  function mount(containerEl, opts) {
    var target = containerEl || document.getElementById("maSlotStudio");
    if (!target || !(target instanceof Element)) {
      return null;
    }
    if (activeInstance) {
      unmount();
    }
    injectStyles();
    opts = opts || {};

    var engines = buildEngineRegistry();
    var ssotSemver = getSsotSemver();
    var initialTab = pendingTab && isValidTab(pendingTab) ? pendingTab : resolveInitialTab(opts);
    pendingTab = "";

    var state = {
      tab: initialTab,
      mediaTab: opts.mediaTab === "replay" || opts.mediaTab === "cards" || opts.mediaTab === "export" ? opts.mediaTab : "export",
      theme: detectTheme(opts, target),
      fallbackModelIdx: 0,
      fallbackTickIdx: 3, // default to peak swing slice
      wemediaFilter: "all", // all | dispatch | scheduled
      wemediaPlatform: "all",
      engineQuery: "",
      engineCategory: "all",
      engineTopology: "all",
      enginePlayable: "all", // all | native | extended
      engineSort: "default" // default | native | semver | topology
    };

    var delegatedMediaMounted = false;
    var syncingMediaTheme = false;
    var observers = [];
    var toastTimer = 0;
    var dom = {
      root: null,
      panel: null,
      toastRegion: null,
      fallbackCanvas: null,
      mediaHost: null
    };

    function showToast(msg) {
      if (!dom.toastRegion) return;
      dom.toastRegion.innerHTML = "";
      dom.toastRegion.appendChild(el("div", { className: "mash-toast", role: "status", "aria-live": "polite", text: msg }));
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        if (dom.toastRegion) dom.toastRegion.innerHTML = "";
        toastTimer = 0;
      }, 2400);
    }

    function unmountDelegatedMedia() {
      if (!delegatedMediaMounted) return;
      delegatedMediaMounted = false;
      try {
        if (window.MotionArenaTop8 && window.MotionArenaTop8.media && typeof window.MotionArenaTop8.media.unmount === "function") {
          window.MotionArenaTop8.media.unmount();
        }
      } catch (_) {}
    }

    function disconnectObservers() {
      observers.forEach(function (obs) {
        try { obs.disconnect(); } catch (_) {}
      });
      observers = [];
    }

    function attachCanvasObserver(canvas) {
      if (!canvas) return;
      var redraw = function () {
        drawFallbackPoster(
          canvas,
          FALLBACK_MODELS[state.fallbackModelIdx] || FALLBACK_MODELS[0],
          FALLBACK_SLICE_TICKS[state.fallbackTickIdx] || FALLBACK_SLICE_TICKS[3],
          state.theme
        );
      };
      redraw();
      if (typeof ResizeObserver === "function") {
        var ro = new ResizeObserver(function () {
          redraw();
        });
        ro.observe(canvas);
        observers.push(ro);
      }
    }

    function jumpToArena(engine) {
      var gameId = engine.arena_game_id || engine.id;
      var modeId = engine.arena_mode_id || "";
      if (typeof opts.onJumpArena === "function") {
        opts.onJumpArena({
          gameId: gameId,
          modeId: modeId,
          engineId: engine.id,
          title: engine.name_zh,
          topology: engine.topology
        });
        showToast("已跳转擂台：" + engine.name_zh);
        return;
      }
      if (window.MotionArena && window.MotionArena.Nav && typeof window.MotionArena.Nav.go === "function") {
        window.MotionArena.Nav.go("#arena", {
          game: gameId,
          mode: modeId || undefined,
          source: "studio-engines"
        });
        showToast("已跳转擂台：" + engine.name_zh);
        return;
      }
      var qs = "game=" + encodeURIComponent(gameId);
      if (modeId) qs += "&mode=" + encodeURIComponent(modeId);
      window.location.hash = "#arena?" + qs;
      showToast("已定位擂台：" + engine.name_zh + "（" + gameId + "）");
    }

    // -------------------------------------------------------------------------
    // Tab 1: Media Studio (Delegation + Offline 6-Axis 9:16 Fallback)
    // -------------------------------------------------------------------------
    function renderMediaTab(panel) {
      var hasTop8Media = Boolean(
        window.MotionArenaTop8 &&
        window.MotionArenaTop8.media &&
        typeof window.MotionArenaTop8.media.mount === "function"
      );

      var strip = el("div", { className: "mash-strip" }, [
        el("div", { className: "mash-strip-meta" }, [
          el("span", { className: "mash-strip-title", text: "Top-8 媒体工坊 · 6轴 ARENA POWER" }),
          el("span", { className: "mash-badge mash-mono", text: "rule v" + ssotSemver }),
          el("span", {
            className: "mash-badge " + (hasTop8Media ? "mash-badge-blue" : "mash-badge-amber"),
            text: hasTop8Media ? "已委托 Top-8 Media Studio" : "离线预览回退模式"
          }),
          el("span", { className: "mash-badge", text: "9:16 海报导出 + 高光切片就绪" }),
          el("span", { className: "mash-badge", text: "本地浏览器渲染 · CPU 0%" })
        ]),
        hasTop8Media
          ? el("div", { className: "mash-strip-actions", role: "group", "aria-label": "媒体子视图快捷切换" }, [
              el("button", {
                type: "button",
                className: "mash-btn",
                "aria-pressed": state.mediaTab === "export" ? "true" : "false",
                text: "9:16 战报导出",
                onclick: function () { switchMediaSubTab("export"); }
              }),
              el("button", {
                type: "button",
                className: "mash-btn",
                "aria-pressed": state.mediaTab === "cards" ? "true" : "false",
                text: "六维球星卡",
                onclick: function () { switchMediaSubTab("cards"); }
              }),
              el("button", {
                type: "button",
                className: "mash-btn",
                "aria-pressed": state.mediaTab === "replay" ? "true" : "false",
                text: "高光分屏回放",
                onclick: function () { switchMediaSubTab("replay"); }
              })
            ])
          : el("span", { className: "mash-section-note", text: "未检测到 top8-media-studio.js，启用实时 Canvas 预览" })
      ]);
      panel.appendChild(strip);

      if (hasTop8Media) {
        var host = el("div", { className: "mash-media-host", id: "maStudioMediaDelegatedHost" });
        dom.mediaHost = host;
        panel.appendChild(host);
        var isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
        var mountOpts = {
          headingTag: "h2",
          theme: state.theme,
          defaultTab: state.mediaTab,
          onThemeChange: function (t) {
            if (syncingMediaTheme) return;
            var next = t === "dark" ? "dark" : "light";
            state.theme = next;
            if (dom.root) dom.root.setAttribute("data-theme", next);
          }
        };
        if (isHttp) {
          var rawBase = String(opts.apiBase || "").replace(/\/+$/, "");
          mountOpts.apiBase = rawBase
            ? (rawBase.indexOf("/api/top8/media") >= 0 ? rawBase : (rawBase + "/api/top8/media"))
            : "/api/top8/media";
        }
        try {
          window.MotionArenaTop8.media.mount(host, mountOpts);
          delegatedMediaMounted = true;
          return;
        } catch (_) {
          delegatedMediaMounted = false;
          host.innerHTML = "";
        }
      }

      // Honest offline fallback with live 6-axis 9:16 Canvas + highlight slicing controls
      var model = FALLBACK_MODELS[state.fallbackModelIdx] || FALLBACK_MODELS[0];
      var tickObj = FALLBACK_SLICE_TICKS[state.fallbackTickIdx] || FALLBACK_SLICE_TICKS[3];

      var canvas = el("canvas", {
        className: "mash-poster-canvas",
        role: "img",
        "aria-label": model.display_name + " 9:16 六轴 ARENA POWER 离线预览画布"
      });
      dom.fallbackCanvas = canvas;

      var modelSelect = el("select", {
        id: "mashFallbackModelSelect",
        className: "mash-select",
        "aria-label": "选择预览模型",
        onchange: function (ev) {
          state.fallbackModelIdx = Number(ev.target.value) || 0;
          renderActiveTab();
        }
      }, FALLBACK_MODELS.map(function (m, idx) {
        return el("option", {
          value: String(idx),
          selected: idx === state.fallbackModelIdx ? "selected" : null,
          text: m.display_name + " · Elo " + m.elo.toFixed(1)
        });
      }));

      var tickRange = el("input", {
        id: "mashFallbackTickRange",
        type: "range",
        className: "mash-range",
        min: "0",
        max: String(FALLBACK_SLICE_TICKS.length - 1),
        step: "1",
        value: String(state.fallbackTickIdx),
        "aria-label": "高光切片时间轴",
        oninput: function (ev) {
          state.fallbackTickIdx = Number(ev.target.value) || 0;
          updateFallbackTickLive();
        }
      });

      var tickLabelEl = el("div", { className: "mash-mono", style: "font-size:12px;font-weight:700;color:var(--mash-heading);", id: "mashFallbackTickHead", text: formatTickHead(tickObj) });
      var tickEventEl = el("div", { className: "mash-p", style: "font-size:12.5px;", id: "mashFallbackTickEvent", text: tickObj.event });
      var tickWindowEl = el("div", { className: "mash-section-note mash-mono", id: "mashFallbackTickWindow", text: formatTickWindow(tickObj) });

      function updateFallbackTickLive() {
        var cur = FALLBACK_SLICE_TICKS[state.fallbackTickIdx] || FALLBACK_SLICE_TICKS[3];
        tickLabelEl.textContent = formatTickHead(cur);
        tickEventEl.textContent = cur.event;
        tickWindowEl.textContent = formatTickWindow(cur);
        drawFallbackPoster(canvas, FALLBACK_MODELS[state.fallbackModelIdx] || FALLBACK_MODELS[0], cur, state.theme);
      }

      var axisBars = el("div", { className: "mash-axis-bars" }, model.axes.map(function (ax) {
        return el("div", { className: "mash-axis-item" }, [
          el("div", { className: "mash-axis-head" }, [
            el("span", { text: ax.label }),
            el("span", { className: "mash-mono", style: "font-weight:700;color:var(--mash-heading);", text: String(ax.val) })
          ]),
          el("div", { className: "mash-bar-track" }, [
            el("div", { className: "mash-bar-fill", style: "width:" + ax.val + "%;" })
          ])
        ]);
      }));

      var grid = el("div", { className: "mash-fallback-grid" }, [
        el("div", { className: "mash-poster-wrap" }, [canvas]),
        el("div", { className: "mash-fallback-controls" }, [
          el("div", null, [
            el("h2", { className: "mash-h2", text: "6轴 ARENA POWER 9:16 离线预览 & 高光切片" }),
            el("p", { className: "mash-p", style: "margin-top:4px;color:var(--mash-muted);", text: "独立运行时自动降级为纯前端 Canvas 预览，加载 top8-media-studio.js 后将无缝接入完整回放、球星卡与导出队列。" })
          ]),
          el("div", { className: "mash-field" }, [
            el("label", { className: "mash-label", for: "mashFallbackModelSelect", text: "海报战力模型（官方规范名）" }),
            modelSelect
          ]),
          el("div", { className: "mash-field" }, [
            el("label", { className: "mash-label", for: "mashFallbackTickRange", text: "高光切片预览帧（T1–T6 胜率跃迁）" }),
            tickRange,
            el("div", { className: "mash-tick-readout" }, [tickLabelEl, tickEventEl, tickWindowEl])
          ]),
          axisBars,
          el("div", { className: "mash-strip-actions" }, [
            el("button", {
              type: "button",
              className: "mash-btn mash-btn-primary",
              text: "导出 9:16 PNG 快照",
              onclick: function () {
                try {
                  var url = canvas.toDataURL("image/png");
                  var a = document.createElement("a");
                  a.href = url;
                  a.download = "motionarena_" + model.model_id.replace(/[^a-zA-Z0-9._-]+/g, "_") + "_9x16.png";
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  showToast("已导出本地 PNG 快照（CPU 0%）");
                } catch (_) {
                  showToast("当前环境不支持画布导出");
                }
              }
            }),
            el("button", {
              type: "button",
              className: "mash-btn",
              text: "跳至峰值切片 (T4 +35%)",
              onclick: function () {
                state.fallbackTickIdx = 3;
                tickRange.value = "3";
                updateFallbackTickLive();
                showToast("已定位胜率最大跃迁帧 T4");
              }
            })
          ])
        ])
      ]);

      panel.appendChild(grid);
      attachCanvasObserver(canvas);
    }

    function formatTickHead(t) {
      var s = t.swing >= 0 ? "+" : "";
      return "T" + t.tick + " · 胜率 " + Math.round(t.winProb * 100) + "% · 波动 " + s + Math.round(t.swing * 100) + "%";
    }

    function formatTickWindow(t) {
      var st = Math.max(1, t.tick - 1);
      var ed = Math.min(FALLBACK_SLICE_TICKS.length, t.tick + 1);
      return "建议切片窗口: T" + st + "–T" + ed + " · 规则 v" + ssotSemver;
    }

    function switchMediaSubTab(subTab) {
      state.mediaTab = subTab;
      if (delegatedMediaMounted && dom.mediaHost) {
        var btn = dom.mediaHost.querySelector("#ma-t8m-tab-" + subTab);
        if (btn && typeof btn.click === "function") {
          btn.click();
          var stripBtns = dom.panel.querySelectorAll(".mash-strip-actions .mash-btn");
          stripBtns.forEach(function (b) {
            var match =
              (subTab === "export" && b.textContent.indexOf("9:16") !== -1) ||
              (subTab === "cards" && b.textContent.indexOf("球星卡") !== -1) ||
              (subTab === "replay" && b.textContent.indexOf("回放") !== -1);
            b.setAttribute("aria-pressed", match ? "true" : "false");
          });
          return;
        }
      }
      renderActiveTab();
    }

    // -------------------------------------------------------------------------
    // Tab 2: WeMedia 10-Episode Matrix & 5-Episode Dispatch Overview
    // -------------------------------------------------------------------------
    function renderWemediaTab(panel) {
      var dispatchCount = WEMEDIA_EPISODES.filter(function (e) { return e.dispatch; }).length;
      var kpis = el("div", { className: "mash-kpi-row" }, [
        el("div", { className: "mash-kpi" }, [
          el("div", { className: "mash-kpi-val", text: String(WEMEDIA_EPISODES.length) }),
          el("div", { className: "mash-kpi-lbl", text: "排期选稿总期数 (EP01–EP10)" })
        ]),
        el("div", { className: "mash-kpi" }, [
          el("div", { className: "mash-kpi-val", text: String(dispatchCount) }),
          el("div", { className: "mash-kpi-lbl", text: "5连发直投队列 (EP01–EP05)" })
        ]),
        el("div", { className: "mash-kpi" }, [
          el("div", { className: "mash-kpi-val", text: String(WEMEDIA_PLATFORMS.length) }),
          el("div", { className: "mash-kpi-lbl", text: "覆盖分发平台（错峰 5–10m）" })
        ]),
        el("div", { className: "mash-kpi" }, [
          el("div", { className: "mash-kpi-val", text: "24h" }),
          el("div", { className: "mash-kpi-lbl", text: "全时段可排期（无静默期拦截）" })
        ])
      ]);
      panel.appendChild(kpis);

      panel.appendChild(el("div", { className: "mash-section-head" }, [
        el("h2", { className: "mash-h2", text: "多平台黄金流量窗口参考矩阵" }),
        el("span", { className: "mash-section-note", text: "标 ★ 为重点参考窗口（已内置 30 分钟留审预留），全天 24 小时均可排期直发" })
      ]));

      // 5 items layout: 1 full-width lead + 2x2 even grid (zero orphan last card!)
      var platGrid = el("div", { className: "mash-platform-grid" }, WEMEDIA_PLATFORMS.map(function (p, idx) {
        var cls = "mash-platform-card" + (idx === 0 ? " is-lead" : " is-half");
        var head = el("div", { style: "min-width:0;" }, [
          el("div", { className: "mash-plat-title" }, [
            el("span", { text: p.name }),
            el("span", { className: "mash-badge", text: p.format }),
            el("span", { className: "mash-badge mash-badge-amber", text: "黄金参考 · 含30m留审" })
          ]),
          el("div", { className: "mash-plat-note", text: p.stagger + " · " + p.note })
        ]);
        var winWrap = el("div", { className: "mash-plat-windows" }, p.windows.map(function (w) {
          var isStar = w.indexOf("★") !== -1;
          return el("span", { className: "mash-badge mash-mono " + (isStar ? "mash-badge-amber" : ""), text: w });
        }));
        return el("article", { className: cls }, idx === 0 ? [head, winWrap] : [head, winWrap]);
      }));
      panel.appendChild(platGrid);

      // Anchor tags summary strip
      panel.appendChild(el("div", { className: "mash-strip" }, [
        el("div", { className: "mash-strip-meta" }, [
          el("span", { className: "mash-strip-title", text: "固定锚点标签" }),
          WEMEDIA_ANCHOR_TAGS.map(function (t) {
            return el("span", { className: "mash-badge mash-badge-blue", text: t });
          }),
          el("span", { className: "mash-section-note", text: getSsotRepoLabel() })
        ]),
        el("button", {
          type: "button",
          className: "mash-btn",
          text: "复制锚点标签",
          onclick: function () {
            copyWithFallback(WEMEDIA_ANCHOR_TAGS.join(" "), function (ok) {
              showToast(ok ? "已复制 3 个固定锚点标签" : "复制失败，请手动选中复制");
            });
          }
        })
      ]));

      // Filter bar
      var filters = el("div", { className: "mash-filter-row" }, [
        el("div", { className: "mash-pill-group", role: "group", "aria-label": "期数筛选" }, [
          { key: "all", label: "全部 " + WEMEDIA_EPISODES.length + " 期" },
          { key: "dispatch", label: "5连发直投 (EP01–EP05)" },
          { key: "scheduled", label: "后续排期 (EP06–EP10)" }
        ].map(function (f) {
          return el("button", {
            type: "button",
            className: "mash-btn",
            "aria-pressed": state.wemediaFilter === f.key ? "true" : "false",
            text: f.label,
            onclick: function () {
              state.wemediaFilter = f.key;
              renderActiveTab();
            }
          });
        })),
        el("div", { className: "mash-pill-group", role: "group", "aria-label": "目标平台筛选" }, [
          { key: "all", label: "全部平台" },
          { key: "视频号", label: "视频号" },
          { key: "小红书", label: "小红书" },
          { key: "B 站", label: "B 站" },
          { key: "YouTube", label: "YouTube" },
          { key: "X", label: "X" }
        ].map(function (pf) {
          return el("button", {
            type: "button",
            className: "mash-btn",
            "aria-pressed": state.wemediaPlatform === pf.key ? "true" : "false",
            text: pf.label,
            onclick: function () {
              state.wemediaPlatform = pf.key;
              renderActiveTab();
            }
          });
        }))
      ]);
      panel.appendChild(filters);

      var visible = WEMEDIA_EPISODES.filter(function (ep) {
        if (state.wemediaFilter === "dispatch" && !ep.dispatch) return false;
        if (state.wemediaFilter === "scheduled" && ep.dispatch) return false;
        if (state.wemediaPlatform !== "all" && ep.platforms.indexOf(state.wemediaPlatform) === -1) return false;
        return true;
      });

      if (!visible.length) {
        panel.appendChild(el("div", { className: "mash-empty" }, [
          el("div", { className: "mash-p", text: "当前筛选下无匹配期数。" }),
          el("button", {
            type: "button",
            className: "mash-btn",
            text: "显示全部 10 期",
            onclick: function () {
              state.wemediaFilter = "all";
              state.wemediaPlatform = "all";
              renderActiveTab();
            }
          })
        ]));
        return;
      }

      var listEl = el("div", { className: "mash-ep-list" }, visible.map(function (ep) {
        var copyPayload = ep.title + "\n\n【前3秒钩子】" + ep.hook + "\n【封面大字】" + ep.cover + "\n" + ep.tags.join(" ");
        return el("article", { className: "mash-ep-card" }, [
          el("div", { className: "mash-ep-main" }, [
            el("div", { className: "mash-ep-meta" }, [
              el("span", { className: "mash-badge mash-mono " + (ep.dispatch ? "mash-badge-blue" : ""), text: ep.ep }),
              el("span", { className: "mash-badge " + (ep.dispatch ? "mash-badge-blue" : ""), text: ep.dispatch ? "5连发直投" : "排期选稿" }),
              el("span", { className: "mash-badge mash-badge-amber", text: "封面 · " + ep.cover }),
              el("span", { className: "mash-badge", text: ep.pillar })
            ]),
            el("h3", { className: "mash-ep-title", text: ep.title }),
            el("p", { className: "mash-ep-hook", text: "前 3 秒钩子：" + ep.hook }),
            el("div", { className: "mash-ep-tags" }, ep.tags.map(function (tg) {
              return el("span", { text: tg });
            }))
          ]),
          el("div", { className: "mash-ep-side" }, [
            el("div", { className: "mash-pill-group", style: "justify-content:flex-end;" }, ep.platforms.map(function (pl) {
              return el("span", { className: "mash-badge", text: pl });
            })),
            el("button", {
              type: "button",
              className: "mash-btn",
              text: "复制文案与标签",
              onclick: function () {
                copyWithFallback(copyPayload, function (ok) {
                  showToast(ok ? ("已复制 " + ep.ep + " 标题、钩子与话题标签") : ("复制失败：" + ep.ep));
                });
              }
            })
          ])
        ]);
      }));
      panel.appendChild(listEl);
    }

    // -------------------------------------------------------------------------
    // Tab 3: 42 Open-Source Engine Registry
    // -------------------------------------------------------------------------
    function getFilteredEngines() {
      var q = state.engineQuery.trim().toLowerCase();
      var res = engines.filter(function (eng) {
        if (state.engineCategory !== "all" && eng.category !== state.engineCategory) return false;
        if (state.engineTopology !== "all" && eng.topology !== state.engineTopology) return false;
        if (state.enginePlayable === "native" && !eng.native_playable) return false;
        if (state.enginePlayable === "extended" && eng.native_playable) return false;
        if (q) {
          var hay = (
            eng.id + " " +
            eng.name_zh + " " +
            eng.name_en + " " +
            eng.category + " " +
            eng.topology + " " +
            eng.rule_semver + " " +
            eng.source + " " +
            eng.desc + " " +
            eng.arena_game_id
          ).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      if (state.engineSort === "native") {
        res = res.slice().sort(function (a, b) {
          return (b.native_playable ? 1 : 0) - (a.native_playable ? 1 : 0);
        });
      } else if (state.engineSort === "semver") {
        res = res.slice().sort(function (a, b) {
          if (b.rule_semver !== a.rule_semver) return b.rule_semver.localeCompare(a.rule_semver);
          return a.name_zh.localeCompare(b.name_zh);
        });
      } else if (state.engineSort === "topology") {
        res = res.slice().sort(function (a, b) {
          var ia = TOPOLOGIES.indexOf(a.topology);
          var ib = TOPOLOGIES.indexOf(b.topology);
          if (ia !== ib) return ia - ib;
          return a.name_zh.localeCompare(b.name_zh);
        });
      }
      return res;
    }

    function renderEnginesTab(panel) {
      var nativeCount = engines.filter(function (e) { return e.native_playable; }).length;
      var trackBCount = engines.filter(function (e) { return e.topology === "solo_env" || e.topology === "coop_pve"; }).length;
      var trackACount = engines.length - trackBCount;

      var catCounts = { all: engines.length };
      CATEGORIES.forEach(function (c) { catCounts[c] = 0; });
      engines.forEach(function (e) { catCounts[e.category] = (catCounts[e.category] || 0) + 1; });

      var countEl = el("span", { className: "mash-section-note mash-mono", id: "mashEngineMatchCount", text: "" });
      var strip = el("div", { className: "mash-strip" }, [
        el("div", { className: "mash-strip-meta" }, [
          el("span", { className: "mash-strip-title", text: "开源引擎注册表 · " + engines.length + " 款" }),
          el("span", { className: "mash-badge mash-mono", text: "rule v" + ssotSemver }),
          el("span", { className: "mash-badge mash-badge-blue", text: "原生可玩 " + nativeCount }),
          el("span", { className: "mash-badge", text: "Track A PvP " + trackACount }),
          el("span", { className: "mash-badge mash-badge-violet", text: "Track B 非PvP " + trackBCount })
        ]),
        countEl
      ]);
      panel.appendChild(strip);

      // Single visible search input + clear button + selects
      var searchInput = el("input", {
        id: "mashEngineSearchInput",
        type: "search",
        className: "mash-search-input",
        placeholder: "搜索引擎名称、ID、拓扑或来源（Esc 清空）",
        value: state.engineQuery,
        "aria-label": "搜索 42 款开源引擎"
      });
      var clearBtn = el("button", {
        type: "button",
        className: "mash-search-clear",
        "aria-label": "清空搜索词",
        title: "清空搜索",
        text: "×",
        style: state.engineQuery ? "" : "display:none;",
        onclick: function () {
          state.engineQuery = "";
          searchInput.value = "";
          clearBtn.style.display = "none";
          renderEngineGrid();
          searchInput.focus();
        }
      });
      searchInput.addEventListener("input", function () {
        state.engineQuery = searchInput.value;
        clearBtn.style.display = state.engineQuery ? "" : "none";
        renderEngineGrid();
      });
      searchInput.addEventListener("keydown", function (ev) {
        if (ev.key === "Escape" && searchInput.value) {
          ev.preventDefault();
          state.engineQuery = "";
          searchInput.value = "";
          clearBtn.style.display = "none";
          renderEngineGrid();
        }
      });

      var topoSelect = el("select", {
        id: "mashEngineTopologySelect",
        className: "mash-select",
        "aria-label": "按拓扑类型筛选",
        onchange: function (ev) {
          state.engineTopology = ev.target.value;
          renderEngineGrid();
        }
      }, [
        el("option", { value: "all", selected: state.engineTopology === "all" ? "selected" : null, text: "全部拓扑" })
      ].concat(TOPOLOGIES.map(function (tp) {
        var note = (tp === "solo_env" || tp === "coop_pve") ? " (Track B)" : "";
        return el("option", { value: tp, selected: state.engineTopology === tp ? "selected" : null, text: tp + note });
      })));

      var playableSelect = el("select", {
        id: "mashEnginePlayableSelect",
        className: "mash-select",
        "aria-label": "按可玩状态筛选",
        onchange: function (ev) {
          state.enginePlayable = ev.target.value;
          renderEngineGrid();
        }
      }, [
        el("option", { value: "all", selected: state.enginePlayable === "all" ? "selected" : null, text: "全部可玩状态" }),
        el("option", { value: "native", selected: state.enginePlayable === "native" ? "selected" : null, text: "仅原生可玩" }),
        el("option", { value: "extended", selected: state.enginePlayable === "extended" ? "selected" : null, text: "仅扩展 / 桥接" })
      ]);

      var sortSelect = el("select", {
        id: "mashEngineSortSelect",
        className: "mash-select",
        "aria-label": "引擎排序方式",
        onchange: function (ev) {
          state.engineSort = ev.target.value;
          renderEngineGrid();
        }
      }, [
        el("option", { value: "default", selected: state.engineSort === "default" ? "selected" : null, text: "默认分类序" }),
        el("option", { value: "native", selected: state.engineSort === "native" ? "selected" : null, text: "原生可玩优先" }),
        el("option", { value: "semver", selected: state.engineSort === "semver" ? "selected" : null, text: "按规则版本" }),
        el("option", { value: "topology", selected: state.engineSort === "topology" ? "selected" : null, text: "按拓扑分组" })
      ]);

      var toolbar = el("div", { className: "mash-toolbar" }, [
        el("div", { className: "mash-search-wrap" }, [
          el("label", { className: "mash-sr-only", for: "mashEngineSearchInput", text: "搜索开源引擎" }),
          searchInput,
          clearBtn
        ]),
        el("div", { className: "mash-toolbar-selects" }, [topoSelect, playableSelect, sortSelect])
      ]);
      panel.appendChild(toolbar);

      // Category filter pills (frameless)
      var catBar = el("div", { className: "mash-cat-bar", role: "group", "aria-label": "引擎分类筛选" }, [
        el("button", {
          type: "button",
          className: "mash-btn",
          "aria-pressed": state.engineCategory === "all" ? "true" : "false",
          text: "全部 (" + catCounts.all + ")",
          onclick: function () {
            state.engineCategory = "all";
            refreshCatButtons();
            renderEngineGrid();
          }
        })
      ].concat(CATEGORIES.map(function (cat) {
        return el("button", {
          type: "button",
          className: "mash-btn",
          "aria-pressed": state.engineCategory === cat ? "true" : "false",
          text: cat + " (" + catCounts[cat] + ")",
          onclick: function () {
            state.engineCategory = cat;
            refreshCatButtons();
            renderEngineGrid();
          }
        });
      })));
      panel.appendChild(catBar);

      function refreshCatButtons() {
        var btns = catBar.querySelectorAll("button");
        btns.forEach(function (b, idx) {
          var target = idx === 0 ? "all" : CATEGORIES[idx - 1];
          b.setAttribute("aria-pressed", state.engineCategory === target ? "true" : "false");
        });
      }

      // Honest Track B callout
      var callout = el("div", { className: "mash-callout", role: "note" }, [
        el("span", { text: "拓扑诚实性规则：solo_env / coop_pve 引擎归入 Track B 与 6 轴 ARENA POWER（coop_pve 权重上限 10%），排除出 Track A PvP Glicko-2 RD。" }),
        el("span", { className: "mash-mono", style: "font-weight:700;", text: "1v1 / ffa_k / team_kvk -> Track A" })
      ]);
      panel.appendChild(callout);

      var gridHost = el("div", { id: "mashEngineGridHost" });
      panel.appendChild(gridHost);

      function renderEngineGrid() {
        var filtered = getFilteredEngines();
        countEl.textContent = "匹配 " + filtered.length + " / " + engines.length + " 款";
        gridHost.innerHTML = "";

        if (!filtered.length) {
          gridHost.appendChild(el("div", { className: "mash-empty" }, [
            el("div", { className: "mash-p", text: "未找到匹配的开源引擎，请尝试清空搜索或切换筛选条件。" }),
            el("button", {
              type: "button",
              className: "mash-btn",
              text: "重置全部筛选",
              onclick: function () {
                state.engineQuery = "";
                state.engineCategory = "all";
                state.engineTopology = "all";
                state.enginePlayable = "all";
                state.engineSort = "default";
                searchInput.value = "";
                clearBtn.style.display = "none";
                topoSelect.value = "all";
                playableSelect.value = "all";
                sortSelect.value = "default";
                refreshCatButtons();
                renderEngineGrid();
              }
            })
          ]));
          return;
        }

        var grid = el("div", { className: "mash-engine-grid" }, filtered.map(function (eng) {
          var isTrackB = eng.topology === "solo_env" || eng.topology === "coop_pve";
          var topoBadgeClass = eng.topology === "coop_pve"
            ? "mash-badge-amber"
            : (eng.topology === "solo_env" ? "mash-badge-violet" : "mash-badge-blue");
          var semverClass = eng.rule_semver !== ssotSemver ? "mash-badge-violet" : "";

          return el("article", { className: "mash-engine-card", "data-engine-id": eng.id, "data-topology": eng.topology }, [
            el("div", { className: "mash-engine-head" }, [
              el("div", { style: "min-width:0;" }, [
                el("h3", { className: "mash-engine-name", text: eng.name_zh }),
                el("div", { className: "mash-engine-en", text: eng.name_en + " · " + eng.arena_game_id })
              ]),
              el("span", { className: "mash-badge mash-mono " + semverClass, text: "v" + eng.rule_semver })
            ]),
            el("div", { className: "mash-engine-badges" }, [
              el("span", { className: "mash-badge", text: eng.category }),
              el("span", { className: "mash-badge mash-mono " + topoBadgeClass, text: eng.topology }),
              el("span", {
                className: "mash-badge " + (eng.native_playable ? "mash-badge-blue" : ""),
                text: eng.native_playable ? "原生可玩" : "扩展/桥接"
              }),
              isTrackB
                ? el("span", {
                    className: "mash-badge " + (eng.topology === "coop_pve" ? "mash-badge-amber" : "mash-badge-violet"),
                    text: eng.topology === "coop_pve" ? "Track B · 排除PvP RD (≤10%)" : "Track B · 排除PvP RD"
                  })
                : null
            ]),
            el("p", { className: "mash-engine-desc", text: eng.desc }),
            el("div", { className: "mash-engine-foot" }, [
              el("span", { className: "mash-engine-source", text: eng.source + " · " + eng.clock_mode }),
              el("button", {
                type: "button",
                className: "mash-btn mash-btn-link",
                text: "试玩/跳转擂台",
                "aria-label": "试玩或跳转擂台：" + eng.name_zh,
                onclick: function () { jumpToArena(eng); }
              })
            ])
          ]);
        }));
        gridHost.appendChild(grid);
      }

      renderEngineGrid();
    }

    // -------------------------------------------------------------------------
    // Shell Render & Tab Switching
    // -------------------------------------------------------------------------
    var TAB_DEFS = [
      { key: "media", label: "媒体工坊" },
      { key: "wemedia", label: "WeMedia 矩阵" },
      { key: "engines", label: "开源引擎库 (" + engines.length + ")" }
    ];

    function updateTabHeaderSelection() {
      if (!dom.root) return;
      var btns = dom.root.querySelectorAll(".mash-tab");
      btns.forEach(function (b, idx) {
        var key = TAB_DEFS[idx].key;
        var active = state.tab === key;
        b.setAttribute("aria-selected", active ? "true" : "false");
        b.setAttribute("tabindex", active ? "0" : "-1");
      });
    }

    function renderActiveTab() {
      if (!dom.panel) return;
      unmountDelegatedMedia();
      disconnectObservers();
      dom.fallbackCanvas = null;
      dom.mediaHost = null;
      dom.panel.innerHTML = "";
      dom.panel.setAttribute("aria-labelledby", "mash-tab-" + state.tab);

      if (state.tab === "media") {
        renderMediaTab(dom.panel);
      } else if (state.tab === "wemedia") {
        renderWemediaTab(dom.panel);
      } else {
        renderEnginesTab(dom.panel);
      }
      updateTabHeaderSelection();
    }

    function setTabInternal(tab) {
      var next = String(tab || "").toLowerCase();
      if (!isValidTab(next)) return false;
      state.tab = next;
      safeStorage.setItem(STORAGE_TAB_KEY, next);
      renderActiveTab();
      return true;
    }

    function syncThemeFromExternal() {
      var next = detectTheme(null, target);
      if (next === state.theme) return;
      state.theme = next;
      if (dom.root) dom.root.setAttribute("data-theme", next);
      if (dom.fallbackCanvas) {
        drawFallbackPoster(
          dom.fallbackCanvas,
          FALLBACK_MODELS[state.fallbackModelIdx] || FALLBACK_MODELS[0],
          FALLBACK_SLICE_TICKS[state.fallbackTickIdx] || FALLBACK_SLICE_TICKS[3],
          state.theme
        );
      }
      if (delegatedMediaMounted && dom.mediaHost) {
        var matchBtnText = next === "dark" ? "深色" : "浅色";
        var btns = dom.mediaHost.querySelectorAll(".ma-t8m-seg-btn");
        for (var i = 0; i < btns.length; i++) {
          if (btns[i].textContent === matchBtnText && btns[i].getAttribute("aria-pressed") !== "true") {
            syncingMediaTheme = true;
            try { btns[i].click(); } catch (_) {}
            syncingMediaTheme = false;
            break;
          }
        }
      }
    }

    // Build root shell
    var tablist = el("div", { className: "mash-tablist", role: "tablist", "aria-label": "工坊视图切换" }, TAB_DEFS.map(function (t, idx) {
      return el("button", {
        type: "button",
        role: "tab",
        id: "mash-tab-" + t.key,
        className: "mash-tab",
        "aria-selected": state.tab === t.key ? "true" : "false",
        "aria-controls": "mash-tabpanel",
        tabindex: state.tab === t.key ? "0" : "-1",
        text: t.label,
        onclick: function () { setTabInternal(t.key); },
        onkeydown: function (ev) {
          var nextIdx = -1;
          if (ev.key === "ArrowRight") nextIdx = (idx + 1) % TAB_DEFS.length;
          else if (ev.key === "ArrowLeft") nextIdx = (idx - 1 + TAB_DEFS.length) % TAB_DEFS.length;
          else if (ev.key === "Home") nextIdx = 0;
          else if (ev.key === "End") nextIdx = TAB_DEFS.length - 1;
          if (nextIdx !== -1) {
            ev.preventDefault();
            setTabInternal(TAB_DEFS[nextIdx].key);
            var targetBtn = dom.root && dom.root.querySelector("#mash-tab-" + TAB_DEFS[nextIdx].key);
            if (targetBtn) targetBtn.focus();
          }
        }
      });
    }));

    dom.panel = el("div", {
      id: "mash-tabpanel",
      className: "mash-panel",
      role: "tabpanel",
      "aria-labelledby": "mash-tab-" + state.tab
    });

    dom.toastRegion = el("div", { className: "mash-toast-region" });

    var headingTag = opts.headingTag === "h1" ? "h1" : "h2";
    dom.root = el("section", { className: "mash-root", "data-theme": state.theme, "aria-label": "MotionArena 统一工坊" }, [
      el("div", { className: "mash-topbar" }, [
        el("div", { className: "mash-topbar-inner" }, [
          el("div", { className: "mash-brand" }, [
            el(headingTag, { className: "mash-title", text: "工坊 · Studio Hub" }),
            el("span", { className: "mash-subtitle mash-mono", text: "v" + VERSION + " · rule " + ssotSemver })
          ]),
          tablist
        ])
      ]),
      el("div", { className: "mash-body" }, [dom.panel]),
      dom.toastRegion
    ]);

    target.innerHTML = "";
    target.appendChild(dom.root);
    renderActiveTab();

    // Observe external theme changes (html/body data-theme or .dark class)
    var themeMo = null;
    if (typeof MutationObserver === "function") {
      themeMo = new MutationObserver(function () {
        syncThemeFromExternal();
      });
      if (document.documentElement) {
        themeMo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-ma-page-theme", "class"] });
      }
      if (document.body) {
        themeMo.observe(document.body, { attributes: true, attributeFilter: ["data-theme", "class"] });
      }
    }

    var mql = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    function onSchemeChange() { syncThemeFromExternal(); }
    if (mql) {
      if (typeof mql.addEventListener === "function") mql.addEventListener("change", onSchemeChange);
      else if (typeof mql.addListener === "function") mql.addListener(onSchemeChange);
    }

    function onHashChange() {
      var hashTab = readTabFromHash() || readLegacyRouteTab();
      if (hashTab && hashTab !== state.tab) {
        setTabInternal(hashTab);
      }
    }
    window.addEventListener("hashchange", onHashChange);

    activeInstance = {
      containerEl: target,
      setTab: setTabInternal,
      dispose: function () {
        if (toastTimer) {
          clearTimeout(toastTimer);
          toastTimer = 0;
        }
        unmountDelegatedMedia();
        disconnectObservers();
        if (themeMo) {
          try { themeMo.disconnect(); } catch (_) {}
          themeMo = null;
        }
        if (mql) {
          if (typeof mql.removeEventListener === "function") mql.removeEventListener("change", onSchemeChange);
          else if (typeof mql.removeListener === "function") mql.removeListener(onSchemeChange);
        }
        window.removeEventListener("hashchange", onHashChange);
        dom.fallbackCanvas = null;
        dom.mediaHost = null;
        target.innerHTML = "";
      }
    };
    return activeInstance;
  }

  function unmount() {
    if (activeInstance) {
      activeInstance.dispose();
      activeInstance = null;
    }
  }

  function setTab(tab) {
    var next = String(tab || "").toLowerCase();
    if (!isValidTab(next)) return false;
    safeStorage.setItem(STORAGE_TAB_KEY, next);
    if (activeInstance && typeof activeInstance.setTab === "function") {
      return activeInstance.setTab(next);
    }
    pendingTab = next;
    return true;
  }

  window.MotionArenaV2 = window.MotionArenaV2 || {};
  window.MotionArenaV2.studio = {
    mount: mount,
    unmount: unmount,
    setTab: setTab,
    version: VERSION
  };
})();
