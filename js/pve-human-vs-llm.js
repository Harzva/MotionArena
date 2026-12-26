// MotionArena — Human vs LLM Arena v2.0 (人机对战台)
// Features:
//   - Cross-origin EdgeDeck 8788 -> 3860 bridge + Back to MotionArena nav
//   - Live Magpie Official Engine probe (/api/health) + Live / Sandbox toggle
//   - 6 Playable Human-vs-LLM Games:
//       1. pve_gomoku       (五子棋 9x9)
//       2. pve_gametheory   (囚徒困境 5 轮)
//       3. pve_debate       (奇葩说 3 轮互怼)
//       4. pve_xmas_gift    (圣诞偷礼盲盒大战)
//       5. pve_blizzard     (暴风雪篝火求生 · Canvas2D Frost Ring)
//       6. pve_magic_tower  (经典魔塔算血竞速)
//   - Public Community AI Fighters Arena (GET /api/fighters/public + is_public publish + 1-click challenge)
//   - Canvas2D 1080x1350 Battle Card PNG Modal + .jsonl Replay Trace Export

const FALLBACK_OFFICIAL_MODELS = [
  { model_id: 'Qwen4-Max', display_name: 'Qwen4-Max', tier: 'flagship', credit_cost_per_turn: 5, requires_auth: true, base_elo: 1620 },
  { model_id: 'DeepSeek-V4-Pro', display_name: 'DeepSeek-V4-Pro', tier: 'flagship', credit_cost_per_turn: 5, requires_auth: true, base_elo: 1640 },
  { model_id: 'GLM-5.4', display_name: 'GLM-5.4', tier: 'flagship', credit_cost_per_turn: 5, requires_auth: true, base_elo: 1560 },
  { model_id: 'Qwen4-35B', display_name: 'Qwen4-35B', tier: 'standard', credit_cost_per_turn: 2, requires_auth: true, base_elo: 1380 },
  { model_id: 'DeepSeek-V4.1-Flash', display_name: 'DeepSeek-V4.1-Flash', tier: 'standard', credit_cost_per_turn: 2, requires_auth: true, base_elo: 1410 },
  { model_id: 'free_demo', display_name: '官方免费试玩 (free_demo)', tier: 'free_demo', credit_cost_per_turn: 0, requires_auth: false, base_elo: 1100 },
];

const BYOK_PRESETS = {
  offline: {
    label: '离线试玩',
    base_url: 'demo://offline',
    model_id: 'byok-offline-tactician',
    fighter_name: '冷面战术师 · 零费版',
    persona_prompt: '冷静计算每一步得失，优先抢占中路要冲，落子与发言简短犀利。',
  },
  openrouter: {
    label: 'OpenRouter',
    base_url: 'https://openrouter.ai/api/v1',
    model_id: 'deepseek/deepseek-chat',
    fighter_name: 'OpenRouter 策士',
    persona_prompt: '先手布势、伺机反击，偏好高效直接的实用战术。',
  },
  dashscope: {
    label: '阿里云百炼',
    base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model_id: 'qwen-max',
    fighter_name: '百炼宗师',
    persona_prompt: '沉稳老练，擅长长线布局与逻辑反推。',
  },
  deepseek: {
    label: 'DeepSeek 官方',
    base_url: 'https://api.deepseek.com/v1',
    model_id: 'deepseek-chat',
    fighter_name: '深度推演者',
    persona_prompt: '步步紧逼，专注拆解对手漏洞并给出辛辣复盘。',
  },
  ollama: {
    label: '本地 Ollama',
    base_url: 'http://127.0.0.1:11434/v1',
    model_id: 'qwen2.5:14b',
    fighter_name: '本机 Ollama 战友',
    persona_prompt: '离线零延迟本地模型，敢拼敢打，风格鲜明。',
  },
};

const GAME_META = {
  pve_gomoku: { short: '五子棋 9×9', badge: '⚫ 五子棋 9×9' },
  pve_gametheory: { short: '囚徒困境', badge: '⚖️ 囚徒困境 5 轮' },
  pve_debate: { short: '奇葩说', badge: '🎙️ 奇葩说 3 轮' },
  pve_xmas_gift: { short: '圣诞偷礼盲盒', badge: '🎄 圣诞偷礼盲盒' },
  pve_blizzard: { short: '暴风雪篝火求生', badge: '❄️ 暴风雪篝火求生' },
  pve_magic_tower: { short: '经典魔塔算血', badge: '🏰 经典魔塔算血竞速' },
};

const DEFAULT_TOWER_ROOMS = [
  { id: 'take_sword', floor: '1F', icon: '⚔️', name: '取铁剑', kind: 'pickup', requires: [], requires_key: 0, effect: 'ATK +7', desc: '提升攻击力，大幅削减怪物回合伤害' },
  { id: 'take_key', floor: '1F', icon: '🔑', name: '拿钥匙', kind: 'pickup', requires: [], requires_key: 0, effect: '黄钥匙 +1, ATK +1', desc: '补充黄钥匙并微增攻击力' },
  { id: 'drink_potion', floor: '1F', icon: '🧪', name: '喝红药', kind: 'pickup', requires: [], requires_key: 0, effect: 'HP +180', desc: '立即回复生命值，拉高通关剩余血量' },
  { id: 'fight_slime', floor: '1F', icon: '💧', name: '打史莱姆', kind: 'monster', requires: [], requires_key: 0, hp: 55, atk: 22, def: 6, effect: 'ATK +3, DEF +1' },
  { id: 'open_yellow_door', floor: '2F', icon: '🚪', name: '开黄门', kind: 'door', requires: [], requires_key: 1, effect: '消耗 1 黄钥匙 · HP +40', desc: '解锁 2F 铁盾与 3F 魔王门' },
  { id: 'take_shield', floor: '2F', icon: '🛡️', name: '取铁盾', kind: 'pickup', requires: ['open_yellow_door'], requires_key: 0, effect: 'DEF +7', desc: '需先开黄门；大幅削减怪物反击掉血' },
  { id: 'fight_bat', floor: '2F', icon: '🦇', name: '打蝙蝠', kind: 'monster', requires: [], requires_key: 0, hp: 90, atk: 28, def: 10, effect: 'DEF +3' },
  { id: 'fight_skeleton', floor: '2F', icon: '💀', name: '打骷髅', kind: 'monster', requires: [], requires_key: 0, hp: 115, atk: 34, def: 14, effect: 'ATK +6, DEF +3' },
  { id: 'fight_boss_3f', floor: '3F', icon: '👑', name: '决战 3F 魔王', kind: 'boss', requires: ['open_yellow_door'], requires_key: 0, hp: 220, atk: 42, def: 18, effect: '击败魔王通关！' },
];

const COL_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
const TIER_ZH = {
  flagship: '官方旗舰',
  standard: '高速均衡',
  free_demo: '免费试玩',
};

// Cross-Origin Bridge Auto-Detection (EdgeDeck 8788 -> PvE Gateway 3860)
function resolveApiBase() {
  const { hostname, port } = window.location;
  if ((hostname === '127.0.0.1' || hostname === 'localhost') && port === '8788') {
    return 'http://127.0.0.1:3860';
  }
  return '';
}

const API_BASE = resolveApiBase();
const IS_CROSS_ORIGIN = Boolean(API_BASE);

function apiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path}`;
}

// Strictly RAM-only BYOK API Key (never stored in localStorage, sessionStorage, or cookies).
let ramOnlyByokApiKey = '';

const state = {
  authenticated: false,
  user: null,
  wallet: null,
  elo: null,
  health: {
    available: false,
    models_count: 0,
    url: 'http://127.0.0.1:3425/v1',
    mode: 'sandbox',
    checked: false,
  },
  officialEngineMode: 'sandbox', // 'live' | 'sandbox'
  models: [...FALLBACK_OFFICIAL_MODELS],
  providerMode: 'official', // 'official' | 'byok'
  selectedOfficialModelId: 'Qwen4-Max',
  selectedPreset: 'offline',
  selectedFighterId: null,
  fighters: [],
  guestFighters: [],
  publicFighters: [],
  activeGame: 'pve_gomoku',
  rightTab: 'telemetry', // 'telemetry' | 'community'
  matches: {
    pve_gomoku: null,
    pve_gametheory: null,
    pve_debate: null,
    pve_xmas_gift: null,
    pve_blizzard: null,
    pve_magic_tower: null,
  },
  turnLogs: {
    pve_gomoku: [],
    pve_gametheory: [],
    pve_debate: [],
    pve_xmas_gift: [],
    pve_blizzard: [],
    pve_magic_tower: [],
  },
  blizzardShoveOpen: false,
  blizzardNodeHitboxes: [],
  leaderboard: [],
  ledger: [],
  guestReceipts: [],
  inFlight: false,
  authModalMode: 'register',
  battleCardTheme: 'dark',
  lastFocusedBeforeModal: null,
  guestSessionId: 'guest_' + Math.random().toString(36).slice(2, 12),
};

const $ = (id) => document.getElementById(id);

function getWalletBalance(wallet) {
  if (!wallet) return 0;
  if (typeof wallet.available_credits === 'number') return wallet.available_credits;
  if (typeof wallet.balance === 'number') return wallet.balance;
  return 0;
}

function getEloNumber(eloObj) {
  if (!eloObj) return 1200;
  if (typeof eloObj === 'number') return Math.round(eloObj);
  if (typeof eloObj.elo_rating === 'number') return Math.round(eloObj.elo_rating);
  if (typeof eloObj.elo === 'number') return Math.round(eloObj.elo);
  if (typeof eloObj.rating === 'number') return Math.round(eloObj.rating);
  if (eloObj.overall && typeof eloObj.overall.elo_rating === 'number') return Math.round(eloObj.overall.elo_rating);
  if (eloObj.overall && typeof eloObj.overall.elo === 'number') return Math.round(eloObj.overall.elo);
  if (eloObj.overall && typeof eloObj.overall.rating === 'number') return Math.round(eloObj.overall.rating);
  return 1200;
}

function getEloRecord(eloObj) {
  const src = (eloObj && eloObj.overall) ? eloObj.overall : (eloObj || {});
  return {
    wins: Number(src.wins || 0),
    losses: Number(src.losses || 0),
    draws: Number(src.draws || 0),
  };
}

function extractError(payload, fallbackMsg) {
  if (!payload) return { code: 'UNKNOWN', message: fallbackMsg };
  if (payload.error && typeof payload.error === 'object') {
    return {
      code: payload.error.code || 'ERROR',
      message: payload.error.message || fallbackMsg,
    };
  }
  if (typeof payload.error === 'string') {
    return { code: payload.code || 'ERROR', message: payload.error };
  }
  return { code: payload.code || 'ERROR', message: payload.message || fallbackMsg };
}

async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  try {
    const resp = await fetch(apiUrl(path), {
      credentials: IS_CROSS_ORIGIN ? 'include' : 'same-origin',
      ...options,
      headers,
    });
    let data = null;
    try {
      data = await resp.json();
    } catch {
      data = null;
    }
    return { ok: resp.ok, status: resp.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: { error: { code: 'NETWORK_ERROR', message: `无法连接后端网关（${API_BASE || window.location.origin}）：${err?.message || '网络不可达'}` } },
    };
  }
}

function getSelectedOfficialModel() {
  return state.models.find((m) => m.model_id === state.selectedOfficialModelId) || state.models[0] || FALLBACK_OFFICIAL_MODELS[0];
}

function getActiveConfigPayload() {
  if (state.providerMode === 'official') {
    const model = getSelectedOfficialModel();
    const cost = Number(model.credit_cost_per_turn ?? model.cost_per_turn ?? 0);
    return {
      provider_mode: 'official',
      model_id: model.model_id,
      opponent_name: model.display_name || model.model_id,
      cost_per_turn: cost,
      requires_auth: Boolean(model.requires_auth ?? (cost > 0)),
      engine_mode: cost === 0 ? 'sandbox' : state.officialEngineMode,
    };
  }
  const baseUrl = ($('byokBaseUrl').value || 'demo://offline').trim() || 'demo://offline';
  const modelId = ($('byokModelId').value || 'byok-offline-tactician').trim() || 'byok-offline-tactician';
  const fighterName = ($('fighterName').value || modelId).trim() || modelId;
  const personaPrompt = ($('fighterPrompt').value || '').trim();
  return {
    provider_mode: 'byok',
    base_url: baseUrl,
    model_id: modelId,
    opponent_name: fighterName,
    persona_prompt: personaPrompt,
    fighter_id: state.selectedFighterId || undefined,
    cost_per_turn: 0,
    requires_auth: false,
    engine_mode: 'sandbox',
  };
}

function isMatchFinished(rec) {
  if (!rec || !rec.match) return false;
  const st = rec.match.status;
  return st === 'finished' || st === 'completed' || Boolean(rec.match.winner);
}

function setReceipt(kind, text, actions = []) {
  const strip = $('billingReceiptStrip');
  const txt = $('billingReceiptText');
  const actBox = $('billingReceiptActions');
  strip.className = 'receipt-strip' + (kind ? ` is-${kind}` : '');
  txt.textContent = text;
  actBox.replaceChildren();
  for (const act of actions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = act.primary ? 'btn-primary' : 'btn-inline-link';
    btn.textContent = act.label;
    btn.addEventListener('click', act.onClick);
    actBox.appendChild(btn);
  }
  if (!actions.length) {
    const hint = document.createElement('span');
    hint.id = 'matchExportHint';
    hint.className = 'section-caption';
    const rec = getActiveMatchRecord();
    const hasTurns = (state.turnLogs[state.activeGame]?.length || 0) > 0 || isMatchFinished(rec);
    hint.textContent = hasTurns ? '可随时生成 4:5 战报图或导出 .jsonl 轨迹' : '完成任意 1 步后即可生成战报图与导出轨迹';
    actBox.appendChild(hint);
  }
}

/* ───────────────────────── Navigation & Theme ───────────────────────── */
function configureBridgeLinks() {
  const link = $('backToArenaLink');
  if (!link) return;
  const { port } = window.location;
  link.href = port === '8788' ? '/' : 'http://127.0.0.1:8788/#promo';
}

function applyTheme(theme) {
  const dark = theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const btn = $('themeToggleBtn');
  if (btn) {
    btn.textContent = dark ? '浅色模式' : '深色模式';
    btn.setAttribute('aria-pressed', String(dark));
  }
  if (state.activeGame === 'pve_blizzard') {
    drawBlizzardCanvas();
  }
}

/* ───────────────────────── Live Magpie Engine UI ───────────────────────── */
function renderMagpieEnginePanel() {
  const pill = $('magpieStatusPill');
  const liveBtn = $('engineLiveBtn');
  const sandboxBtn = $('engineSandboxBtn');
  const caption = $('engineModeCaption');
  const h = state.health;

  if (h.available) {
    const count = h.models_count || 151;
    pill.className = 'status-tag tag-live';
    pill.textContent = `⚡ Magpie 真实大模型在线 (${count} 模型)`;
  } else if (h.checked) {
    pill.className = 'status-tag tag-neutral';
    pill.textContent = '🧪 本地演示引擎就绪 (Magpie 离线)';
  } else {
    pill.className = 'status-tag tag-live';
    pill.textContent = '⚡ 探测 Magpie 网关中…';
  }

  const isLive = state.officialEngineMode === 'live';
  liveBtn.setAttribute('aria-pressed', String(isLive));
  sandboxBtn.setAttribute('aria-pressed', String(!isLive));

  if (isLive) {
    caption.textContent = h.available
      ? '当前模式：⚡ 真实大模型推理 (Live) · 官方对局直连 Magpie 网关并实时记账。'
      : '当前已选 Live 模式，但本机 Magpie 暂未连通；开局时若失败将自动退款，或可切至 Sandbox 演示。';
  } else {
    caption.textContent = '当前模式：🧪 极速本地演示 (Sandbox) · 毫秒级确定性战术引擎，适合快速体验全部 6 款游戏。';
  }

  renderActiveOpponentSummary();
}

async function refreshHealth() {
  const res = await apiFetch('/api/health');
  state.health.checked = true;
  if (res.ok && res.data) {
    const up = res.data.official_upstream || res.data.magpie || {};
    state.health.available = Boolean(up.available);
    state.health.models_count = Number(up.models_count || up.model_count || (up.available ? 151 : 0));
    state.health.url = up.url || 'http://127.0.0.1:3425/v1';
    state.health.mode = up.mode || (up.available ? 'live' : 'sandbox');
    // Default to live when Magpie is reachable so users see real LLM capability immediately
    state.officialEngineMode = state.health.available ? 'live' : 'sandbox';
  } else {
    state.health.available = false;
    state.officialEngineMode = 'sandbox';
  }
  renderMagpieEnginePanel();
}

/* ───────────────────────── Top Strip & Account ───────────────────────── */
function renderAccountStrip() {
  const guest = $('guestStrip');
  const authed = $('authedStrip');
  const lockNotice = $('officialLockNotice');

  if (state.authenticated && state.user) {
    guest.hidden = true;
    authed.hidden = false;
    lockNotice.hidden = true;
    $('navUsername').textContent = state.user.display_name || state.user.username;
    $('navBalance').textContent = String(getWalletBalance(state.wallet));
    const eloVal = getEloNumber(state.elo);
    $('navElo').textContent = String(eloVal);
    $('myEloValue').textContent = String(eloVal);
    $('myEloValue').classList.remove('is-text');
    const rec = getEloRecord(state.elo);
    $('myWldValue').textContent = `${rec.wins} / ${rec.losses} / ${rec.draws}`;
    $('myWldValue').classList.remove('is-text');
    $('ledgerModeCaption').textContent = '官方双分录 + BYOK';
  } else {
    guest.hidden = false;
    authed.hidden = true;
    lockNotice.hidden = false;
    $('myEloValue').textContent = '游客预览';
    $('myEloValue').classList.add('is-text');
    $('myWldValue').textContent = '登录后计入';
    $('myWldValue').classList.add('is-text');
    $('ledgerModeCaption').textContent = '游客零费记录';
  }
}

/* ───────────────────────── Config Rail Rendering ───────────────────────── */
function renderTrackTabs() {
  const isOfficial = state.providerMode === 'official';
  $('tabOfficial').setAttribute('aria-selected', String(isOfficial));
  $('tabByok').setAttribute('aria-selected', String(!isOfficial));
  $('panelOfficial').hidden = !isOfficial;
  $('panelByok').hidden = isOfficial;
  renderActiveOpponentSummary();
}

function renderRightTabs() {
  const isTel = state.rightTab === 'telemetry';
  $('rightTabTelemetry').setAttribute('aria-selected', String(isTel));
  $('rightTabCommunity').setAttribute('aria-selected', String(!isTel));
  $('rightPanelTelemetry').hidden = !isTel;
  $('rightPanelCommunity').hidden = isTel;
}

function renderOfficialModels() {
  const list = $('officialModelList');
  list.replaceChildren();
  for (const m of state.models) {
    const cost = Number(m.credit_cost_per_turn ?? m.cost_per_turn ?? 0);
    const requiresAuth = Boolean(m.requires_auth ?? (cost > 0));
    const locked = requiresAuth && !state.authenticated;
    const selected = state.selectedOfficialModelId === m.model_id;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'model-row';
    btn.dataset.modelId = m.model_id;
    btn.setAttribute('aria-pressed', String(selected));

    const left = document.createElement('span');
    left.className = 'model-row-main';
    const nameEl = document.createElement('span');
    nameEl.className = 'model-name';
    nameEl.textContent = m.display_name || m.model_id;
    const tierEl = document.createElement('span');
    tierEl.className = 'model-tier num';
    const tierLabel = TIER_ZH[m.tier] || m.tier || '官方托管';
    tierEl.textContent = `${tierLabel} · 基准 Elo ${m.base_elo || 1400}`;
    left.append(nameEl, tierEl);

    const right = document.createElement('span');
    right.className = 'model-row-meta';
    const costEl = document.createElement('span');
    costEl.className = 'cost-chip num' + (cost === 0 ? ' is-free' : '');
    costEl.textContent = cost === 0 ? '0 点/回合' : `${cost} 点/回合`;
    right.appendChild(costEl);

    if (locked) {
      const lockEl = document.createElement('span');
      lockEl.className = 'lock-badge';
      lockEl.textContent = '🔒 需登录';
      right.appendChild(lockEl);
    }

    btn.append(left, right);
    btn.addEventListener('click', () => {
      state.providerMode = 'official';
      state.selectedOfficialModelId = m.model_id;
      renderTrackTabs();
      renderOfficialModels();
      if (locked) {
        setReceipt(
          'official',
          `已选择 ${m.display_name || m.model_id}（${cost} 点/回合）— 需登录后使用官方额度。`,
          [
            { label: '登录领 100 点', primary: true, onClick: () => openAuthModal('register') },
            { label: '改用 BYOK 免登玩', primary: false, onClick: switchToByokOffline },
          ],
        );
      } else {
        const modeTag = state.officialEngineMode === 'live' && cost > 0 ? '⚡ Live Magpie' : '🧪 Sandbox';
        setReceipt(
          cost > 0 ? 'official' : 'byok',
          cost > 0
            ? `已就绪：${m.display_name || m.model_id} · ${modeTag} · 每回合原子扣除 ${cost} 点（异常自动退款）。`
            : `已就绪：${m.display_name || m.model_id} · 免费试玩通道（0 点/回合）。`,
        );
      }
    });
    list.appendChild(btn);
  }
  renderActiveOpponentSummary();
}

function renderCustomFighters() {
  const list = $('customFighterList');
  const all = [...state.fighters, ...state.guestFighters];
  $('fighterCountLabel').textContent = `${all.length} 位`;
  list.replaceChildren();

  if (!all.length) {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = '尚未保存自定义 AI 选手。填好上方名称与战术 Prompt 后点击保存，随时一键出战或公开挂擂。';
    list.appendChild(p);
    return;
  }

  for (const f of all) {
    const row = document.createElement('div');
    row.className = 'fighter-item' + (state.selectedFighterId === f.id ? ' is-active' : '');

    const info = document.createElement('div');
    info.className = 'fighter-info';
    const nameEl = document.createElement('div');
    nameEl.className = 'fighter-name';
    nameEl.textContent = f.name + (f.is_public ? ' · 🏟️ 已挂擂' : '');
    const metaEl = document.createElement('div');
    metaEl.className = 'fighter-meta';
    metaEl.textContent = `${f.model_id || 'byok'} · ${f._localOnly ? '本地会话' : '云端已同步'}`;
    info.append(nameEl, metaEl);

    const btns = document.createElement('div');
    btns.className = 'fighter-btns';

    const useBtn = document.createElement('button');
    useBtn.type = 'button';
    useBtn.className = 'btn-soft';
    useBtn.textContent = state.selectedFighterId === f.id ? '已选用' : '选用';
    useBtn.addEventListener('click', () => {
      state.providerMode = 'byok';
      state.selectedFighterId = f.id;
      if (f.base_url) $('byokBaseUrl').value = f.base_url;
      if (f.model_id) $('byokModelId').value = f.model_id;
      $('fighterName').value = f.name || '';
      $('fighterPrompt').value = f.persona_prompt || '';
      $('fighterIsPublic').checked = Boolean(f.is_public);
      renderTrackTabs();
      renderCustomFighters();
      setReceipt('byok', `已加载自定义选手「${f.name}」· BYOK 通道 · 平台费 ¥0。`);
    });
    btns.appendChild(useBtn);

    const canDelete = f._localOnly || (state.authenticated && state.user && (!f.owner_user_id || f.owner_user_id === state.user.id));
    if (canDelete) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.textContent = '删除';
      delBtn.setAttribute('aria-label', `删除自定义选手 ${f.name}`);
      delBtn.addEventListener('click', () => handleDeleteFighter(f));
      btns.appendChild(delBtn);
    }

    row.append(info, btns);
    list.appendChild(row);
  }
}

function renderPublicFighters() {
  const list = $('communityFighterList');
  const countEl = $('communityCountLabel');
  list.replaceChildren();
  countEl.textContent = `${state.publicFighters.length} 位擂主`;

  if (!state.publicFighters.length) {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = '暂无公开挂擂的 AI 选手。你可以在左侧勾选「公开挂擂」发布第一位擂主！';
    list.appendChild(p);
    return;
  }

  for (const f of state.publicFighters) {
    const card = document.createElement('article');
    card.className = 'community-card';

    const head = document.createElement('div');
    head.className = 'community-head';
    const nameEl = document.createElement('span');
    nameEl.className = 'community-name';
    nameEl.textContent = f.name || '未命名擂主';
    const eloVal = Math.round(Number(f.fighter_elo ?? f.elo_rating ?? f.elo ?? 1200));
    const eloChip = document.createElement('span');
    eloChip.className = 'status-tag tag-violet num';
    eloChip.textContent = `Elo ${eloVal}`;
    head.append(nameEl, eloChip);

    const played = Number(f.matches_played ?? f.total_matches ?? 0);
    const wins = Number(f.wins ?? 0);
    const winRate = typeof f.win_rate === 'number'
      ? Math.round(f.win_rate <= 1 ? f.win_rate * 100 : f.win_rate)
      : (played > 0 ? Math.round((wins / played) * 100) : 50);

    const stats = document.createElement('div');
    stats.className = 'community-stats num';
    const wrTag = document.createElement('span');
    wrTag.className = 'status-tag tag-neutral';
    wrTag.textContent = `胜率 ${winRate}% (${wins}胜/${played}场)`;
    const modelTag = document.createElement('span');
    modelTag.className = 'status-tag tag-byok';
    modelTag.textContent = f.model_id || 'byok-offline';
    stats.append(wrTag, modelTag);

    const persona = document.createElement('p');
    persona.className = 'community-persona';
    persona.textContent = f.tagline || f.persona_prompt || '神秘风格 AI 擂主，等待你的踢馆试探。';

    const foot = document.createElement('div');
    foot.className = 'community-foot';
    const author = document.createElement('span');
    author.className = 'section-caption';
    const scopeText = (f.game_scope && GAME_META[f.game_scope]) ? ` · ${GAME_META[f.game_scope].short}` : '';
    const creatorLabel = f.creator_display_name || f.creator_username || f.owner_display_name || f.owner_username || (f.is_builtin ? '官方精选擂主' : '社区擂主');
    author.textContent = `${creatorLabel}${scopeText}`;

    const challengeBtn = document.createElement('button');
    challengeBtn.type = 'button';
    challengeBtn.className = 'btn-primary';
    challengeBtn.textContent = '⚔️ 踢馆挑战';
    challengeBtn.addEventListener('click', () => handleChallengePublicFighter(f));
    foot.append(author, challengeBtn);

    card.append(head, stats, persona, foot);
    list.appendChild(card);
  }
}

async function handleChallengePublicFighter(fighter) {
  const targetGame = (fighter.game_scope && GAME_META[fighter.game_scope]) ? fighter.game_scope : state.activeGame;
  if (targetGame !== state.activeGame) {
    state.activeGame = targetGame;
    renderGameTabs();
  }
  state.providerMode = 'byok';
  state.selectedFighterId = fighter.id || fighter.fighter_id;
  $('byokBaseUrl').value = fighter.base_url || 'demo://offline';
  $('byokModelId').value = fighter.model_id || 'byok-offline-tactician';
  $('fighterName').value = fighter.name || '社区擂主';
  $('fighterPrompt').value = fighter.persona_prompt || '';
  renderTrackTabs();
  renderActiveOpponentSummary();
  setReceipt('byok', `🏟️ 正在向公开擂主「${fighter.name}」发起踢馆挑战（${GAME_META[state.activeGame]?.short || state.activeGame} · 平台费 ¥0）…`);
  await startMatch(state.activeGame);
}

function renderActiveOpponentSummary() {
  const cfg = getActiveConfigPayload();
  const el = $('activeOpponentSummary');
  if (cfg.provider_mode === 'official') {
    const costLabel = cfg.cost_per_turn > 0 ? `${cfg.cost_per_turn} 点/回合` : '0 点试玩';
    const modeLabel = cfg.cost_per_turn > 0 ? (cfg.engine_mode === 'live' ? ' · ⚡ Live' : ' · 🧪 Sandbox') : '';
    el.textContent = `当前对手：${cfg.opponent_name}（官方 · ${costLabel}${modeLabel}）`;
  } else {
    el.textContent = `当前对手：${cfg.opponent_name}（BYOK · 平台费 ¥0）`;
  }
}

function switchToByokOffline() {
  state.providerMode = 'byok';
  applyByokPreset('offline');
  renderTrackTabs();
  setReceipt('byok', '🔑 已切换至 BYOK 免登直连（离线试玩 · 平台费 ¥0），点击舞台即可开战全部 6 款游戏。');
}

function applyByokPreset(key) {
  const preset = BYOK_PRESETS[key];
  if (!preset) return;
  state.selectedPreset = key;
  $('byokBaseUrl').value = preset.base_url;
  $('byokModelId').value = preset.model_id;
  $('fighterName').value = preset.fighter_name;
  $('fighterPrompt').value = preset.persona_prompt;
  for (const btn of $('byokPresetStrip').querySelectorAll('.preset-btn')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.preset === key));
  }
  renderActiveOpponentSummary();
}

/* ───────────────────────── Game Tabs & Match Status ───────────────────────── */
function renderGameTabs() {
  for (const btn of document.querySelectorAll('.game-tab')) {
    const active = btn.dataset.game === state.activeGame;
    btn.setAttribute('aria-selected', String(active));
  }
  $('stageGomoku').hidden = state.activeGame !== 'pve_gomoku';
  $('stageGameTheory').hidden = state.activeGame !== 'pve_gametheory';
  $('stageDebate').hidden = state.activeGame !== 'pve_debate';
  $('stageXmasGift').hidden = state.activeGame !== 'pve_xmas_gift';
  $('stageBlizzard').hidden = state.activeGame !== 'pve_blizzard';
  $('stageMagicTower').hidden = state.activeGame !== 'pve_magic_tower';
  renderCurrentGameStage();
  renderTurnLog();
  if (state.activeGame === 'pve_blizzard') {
    requestAnimationFrame(() => drawBlizzardCanvas());
  }
}

function getActiveMatchRecord() {
  return state.matches[state.activeGame];
}

function renderMatchActionButtons() {
  const rec = getActiveMatchRecord();
  const logs = state.turnLogs[state.activeGame] || [];
  const hasProgress = Boolean(rec && rec.match && (logs.length > 0 || isMatchFinished(rec)));
  $('openBattleCardBtn').disabled = !hasProgress;
  $('exportJsonlBtn').disabled = !hasProgress;
}

function renderMatchStatusBadge() {
  const rec = getActiveMatchRecord();
  const badge = $('matchStateBadge');
  renderMatchActionButtons();
  if (state.inFlight) {
    badge.className = 'status-tag tag-official';
    badge.textContent = 'AI 思考中…';
    return;
  }
  if (!rec || !rec.match) {
    badge.className = 'status-tag tag-neutral';
    badge.textContent = '待开局';
    return;
  }
  const m = rec.match;
  if (isMatchFinished(rec)) {
    if (m.winner === 'human') {
      badge.className = 'status-tag tag-byok';
      badge.textContent = '对局结束 · 你获胜';
    } else if (m.winner === 'ai') {
      badge.className = 'status-tag tag-danger';
      badge.textContent = '对局结束 · AI 获胜';
    } else {
      badge.className = 'status-tag tag-neutral';
      badge.textContent = '对局结束 · 平局';
    }
    return;
  }
  badge.className = 'status-tag tag-byok';
  badge.textContent = '对局进行中 · 轮到你';
}

/* ───────────────────────── Game 1: Gomoku 9x9 ───────────────────────── */
function renderGomokuBoard() {
  const grid = $('gomokuGrid');
  const rec = state.matches.pve_gomoku;
  const gState = rec && rec.state ? rec.state : null;
  const board = (gState && Array.isArray(gState.board))
    ? gState.board
    : Array.from({ length: 9 }, () => Array(9).fill(0));
  const lastMove = gState ? gState.last_move : null;
  const winSet = new Set(
    (gState && Array.isArray(gState.winning_line))
      ? gState.winning_line.map(([r, c]) => `${r},${c}`)
      : [],
  );

  let stones = 0;
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r] && board[r][c]) stones++;
    }
  }
  $('gomokuTurnNum').textContent = String(Math.ceil(stones / 2));
  $('gomokuLastMove').textContent = lastMove
    ? `${COL_LETTERS[lastMove.col] || ''}${(lastMove.row ?? 0) + 1}`
    : '—';

  if (grid.children.length !== 81) {
    grid.replaceChildren();
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const cell = document.createElement('div');
        cell.className = 'gomoku-cell';
        cell.setAttribute('role', 'gridcell');
        cell.dataset.row = String(r);
        cell.dataset.col = String(c);
        cell.tabIndex = (r === 4 && c === 4) ? 0 : -1;
        cell.addEventListener('click', () => handleGomokuMove(r, c));
        cell.addEventListener('keydown', (e) => handleGomokuKeydown(e, r, c));
        grid.appendChild(cell);
      }
    }
  }

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const idx = r * 9 + c;
      const cell = grid.children[idx];
      const val = (board[r] && board[r][c]) || 0;
      const isLast = lastMove && lastMove.row === r && lastMove.col === c;
      const isWin = winSet.has(`${r},${c}`);
      const coord = `${COL_LETTERS[c]}${r + 1}`;
      const stateText = val === 1 ? '黑棋（你）' : val === 2 ? '白棋（AI）' : '空位，点击落子';

      cell.className = 'gomoku-cell' + (val ? ' has-stone' : '') + (isWin ? ' is-win' : '');
      cell.setAttribute('aria-label', `${coord}（第${r + 1}行第${c + 1}列）：${stateText}`);
      cell.replaceChildren();

      if (val === 1 || val === 2) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('class', val === 1 ? 'stone-human-svg' : 'stone-ai-svg');
        const circle = document.createElementNS(ns, 'circle');
        circle.setAttribute('cx', '12');
        circle.setAttribute('cy', '12');
        circle.setAttribute('r', '10');
        circle.setAttribute('fill', val === 1 ? 'var(--stone-human)' : 'var(--stone-ai)');
        circle.setAttribute('stroke', val === 1 ? 'var(--stone-human-ring)' : 'var(--stone-ai-ring)');
        circle.setAttribute('stroke-width', val === 1 ? '1.6' : '1.4');
        svg.appendChild(circle);
        if (isLast) {
          const dot = document.createElementNS(ns, 'circle');
          dot.setAttribute('cx', '12');
          dot.setAttribute('cy', '12');
          dot.setAttribute('r', '3.2');
          dot.setAttribute('fill', 'var(--stone-last)');
          svg.appendChild(dot);
        }
        cell.appendChild(svg);
      }
    }
  }
}

function handleGomokuKeydown(e, r, c) {
  const dirs = {
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
  };
  if (dirs[e.key]) {
    e.preventDefault();
    const nr = Math.max(0, Math.min(8, r + dirs[e.key][0]));
    const nc = Math.max(0, Math.min(8, c + dirs[e.key][1]));
    const grid = $('gomokuGrid');
    const prev = grid.children[r * 9 + c];
    const next = grid.children[nr * 9 + nc];
    if (prev) prev.tabIndex = -1;
    if (next) {
      next.tabIndex = 0;
      next.focus();
    }
    return;
  }
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    handleGomokuMove(r, c);
  }
}

/* ───────────────────────── Game 2: Prisoner's Dilemma ───────────────────────── */
function renderGameTheoryStage() {
  const rec = state.matches.pve_gametheory;
  const gState = rec && rec.state ? rec.state : null;
  const history = (gState && Array.isArray(gState.history)) ? gState.history : [];
  const humanTotal = Number(gState?.human_total ?? 0);
  const aiTotal = Number(gState?.ai_total ?? 0);
  const finished = isMatchFinished(rec);

  $('gtRoundNum').textContent = String(history.length);
  $('gtHumanScore').textContent = String(humanTotal);
  $('gtAiScore').textContent = String(aiTotal);
  $('gtCooperateBtn').disabled = state.inFlight || finished;
  $('gtDefectBtn').disabled = state.inFlight || finished;

  const box = $('gtHistoryList');
  box.replaceChildren();
  if (!history.length) {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = '尚未出招，点击上方「合作」或「背叛」开启第 1 轮博弈。';
    box.appendChild(p);
    return;
  }
  for (const h of [...history].reverse()) {
    const row = document.createElement('div');
    row.className = 'gt-round-row';
    const hMove = h.human === 'cooperate' ? '🤝 合作' : '🗡️ 背叛';
    const aMove = h.ai === 'cooperate' ? '🤝 合作' : '🗡️ 背叛';
    const left = document.createElement('span');
    left.textContent = `第 ${h.round} 轮 · 你：${hMove} vs AI：${aMove}`;
    const right = document.createElement('strong');
    right.className = 'num';
    right.textContent = `你 +${h.human_delta} / AI +${h.ai_delta}`;
    row.append(left, right);
    box.appendChild(row);
  }
}

/* ───────────────────────── Game 3: Qipashuo Debate ───────────────────────── */
function renderDebateStage() {
  const rec = state.matches.pve_debate;
  const gState = rec && rec.state ? rec.state : null;
  const rounds = (gState && Array.isArray(gState.rounds)) ? gState.rounds : [];
  const votes = gState?.audience_votes || { human: 50, ai: 50 };
  const humanVotes = Math.max(0, Math.min(100, Number(votes.human ?? 50)));
  const aiVotes = Math.max(0, Math.min(100, Number(votes.ai ?? (100 - humanVotes))));
  const finished = isMatchFinished(rec);

  if (gState?.topic) {
    $('debateTopicText').textContent = `辩题：${gState.topic}`;
  }
  if (gState?.human_stance) {
    const cleanHuman = String(gState.human_stance).replace(/^正方[：:]\s*/, '');
    $('debateHumanStance').textContent = `正方（你）：${cleanHuman}`;
  }
  if (gState?.ai_stance) {
    const cleanAi = String(gState.ai_stance).replace(/^反方[：:]\s*/, '');
    $('debateAiStance').textContent = `反方（AI）：${cleanAi}`;
  }

  $('debateRoundNum').textContent = String(rounds.length);
  $('debateHumanVotes').textContent = String(humanVotes);
  $('debateAiVotes').textContent = String(aiVotes);
  $('debateHumanBar').style.width = `${humanVotes}%`;
  $('debateSubmitBtn').disabled = state.inFlight || finished;
  if (finished) {
    $('debateFormHint').textContent = '3 轮辩论已结束，点击上方「开始新对局」可再战一局。';
  }

  const feed = $('debateTranscript');
  feed.replaceChildren();
  if (!rounds.length) {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = '输入你的开篇立论，点击发送即可开启第 1 轮《奇葩说》互怼。';
    feed.appendChild(p);
    return;
  }

  for (const r of rounds) {
    const hBox = document.createElement('div');
    hBox.className = 'speech-item';
    const hHead = document.createElement('div');
    hHead.className = 'speech-head';
    hHead.textContent = `第 ${r.round} 轮 · 正方（你）`;
    const hText = document.createElement('div');
    hText.textContent = r.human_argument || r.human || '';
    hBox.append(hHead, hText);
    feed.appendChild(hBox);

    const aBox = document.createElement('div');
    aBox.className = 'speech-item is-ai';
    const aHead = document.createElement('div');
    aHead.className = 'speech-head';
    const delta = Number(r.audience_delta ?? 0);
    const swing = delta > 0 ? `观众向正方倾斜 +${delta} 票` : delta < 0 ? `观众向反方倾斜 +${Math.abs(delta)} 票` : '双方势均力敌';
    const tag = r.rhetoric_tag ? ` · [${r.rhetoric_tag}]` : '';
    aHead.textContent = `第 ${r.round} 轮 · 反方（AI）${tag} · ${swing}`;
    const aText = document.createElement('div');
    aText.textContent = r.ai_rebuttal || r.ai || '';
    aBox.append(aHead, aText);
    feed.appendChild(aBox);
  }
  feed.scrollTop = feed.scrollHeight;
}

/* ───────────────────────── Game 4: Christmas Gift Steal (pve_xmas_gift) ───────────────────────── */
function formatGiftTitle(giftObj, fallback) {
  if (!giftObj) return fallback;
  const emoji = giftObj.emoji ? `${giftObj.emoji} ` : '';
  const title = giftObj.title || giftObj.name || giftObj.label || fallback;
  return `${emoji}${title}`.trim();
}

function normalizeXmasState(gState) {
  const oppName = getActiveConfigPayload().opponent_name || 'AI 擂主';
  if (!gState) {
    return {
      round: 0,
      maxRounds: 6,
      phase: '待开局',
      seats: [
        { id: 'YOU', name: '你 (YOU)', isHuman: true, gift: null, value: 0 },
        { id: 'AI_BOSS', name: oppName, isHuman: false, gift: null, value: 0 },
        { id: 'AI_2', name: '卷王同事 AI', isHuman: false, gift: null, value: 0 },
        { id: 'AI_3', name: '摸鱼老六 AI', isHuman: false, gift: null, value: 0 },
      ],
      gifts: Array.from({ length: 6 }, (_, idx) => ({
        index: idx,
        opened: false,
        name: `神秘圣诞盲盒 #${idx + 1}`,
        tier: null,
        value: null,
        ownerSeat: null,
        stealCount: 0,
        maxSteals: 2,
        locked: false,
      })),
      legal: { can_open_boxes: [0, 1, 2, 3, 4, 5], can_steal_seats: [], can_keep: false },
      events: [],
    };
  }

  const rawGifts = gState.boxes || gState.gifts || [];
  const rawSeats = Array.isArray(gState.seats)
    ? gState.seats
    : (gState.seats && typeof gState.seats === 'object'
      ? Object.entries(gState.seats).map(([id, v]) => ({ id, ...(typeof v === 'object' ? v : {}) }))
      : []);

  const gifts = rawGifts.map((g, idx) => {
    const giftObj = (g.gift && typeof g.gift === 'object') ? g.gift : null;
    const opened = Boolean(g.opened ?? g.is_opened ?? Boolean(giftObj));
    const stealCount = Number(g.steal_count ?? g.steals ?? 0);
    const maxSteals = Number(g.max_steals ?? gState.max_steals ?? 2);
    const locked = Boolean(g.locked ?? g.is_locked ?? (stealCount >= maxSteals));
    const ownerSeat = g.owner_seat ?? g.owner ?? null;
    const val = giftObj ? Number(giftObj.value ?? 0) : Number(g.value ?? g.score ?? 0);
    return {
      index: g.box_index ?? g.index ?? idx,
      opened,
      name: opened ? formatGiftTitle(giftObj || g, `礼盒 #${idx + 1}`) : `神秘盲盒 #${idx + 1}`,
      tier: giftObj?.tier || null,
      value: opened ? val : null,
      ownerSeat,
      stealCount,
      maxSteals,
      locked,
    };
  });

  const seats = rawSeats.map((s, idx) => {
    const seatId = s.seat_id || s.id || (idx === 0 ? 'YOU' : `AI_${idx}`);
    const isHuman = Boolean(s.is_human ?? (seatId === 'YOU' || seatId === 'human' || idx === 0));
    const boxFromIdx = typeof s.gift_box_index === 'number' ? gifts.find((g) => g.index === s.gift_box_index) : null;
    const heldGift = boxFromIdx || gifts.find((g) => g.ownerSeat === seatId) || (
      s.gift && typeof s.gift === 'object'
        ? {
            name: formatGiftTitle(s.gift, '礼盒'),
            value: Number(s.gift.value ?? s.gift_value ?? 0),
            stealCount: Number(s.gift.steal_count ?? 0),
            maxSteals: Number(s.gift.max_steals ?? 2),
            locked: Boolean(s.gift.locked ?? false),
          }
        : null
    );
    return {
      id: seatId,
      name: s.name || s.label || (isHuman ? '你 (YOU)' : seatId),
      isHuman,
      gift: heldGift,
      value: Number(s.gift_value ?? s.score ?? s.value ?? heldGift?.value ?? 0),
    };
  });

  const phaseMap = {
    action: '拆盒与偷礼阶段',
    revenge_swap: '终局复仇交换',
    completed: '终局结算',
  };
  const legal = gState.legal_actions || {
    can_open_boxes: gifts.filter((g) => !g.opened).map((g) => g.index),
    can_steal_seats: seats.filter((s) => !s.isHuman && s.gift && !s.gift.locked).map((s) => s.id),
    can_keep: Boolean(seats.find((s) => s.isHuman)?.gift),
  };
  const events = gState.last_round_events || gState.events || gState.history || gState.round_log || [];
  return {
    round: Number(gState.round ?? gState.turn ?? 0),
    maxRounds: Number(gState.total_rounds ?? gState.max_rounds ?? 6),
    phase: phaseMap[gState.phase] || gState.phase_label || gState.phase || '拆盒与偷礼阶段',
    seats,
    gifts,
    legal,
    events,
  };
}

function renderXmasGiftStage() {
  const rec = state.matches.pve_xmas_gift;
  const finished = isMatchFinished(rec);
  const x = normalizeXmasState(rec?.state);
  const seatNameMap = new Map(x.seats.map((s) => [s.id, s.name]));
  const humanSeat = x.seats.find((s) => s.isHuman);
  const canOpenSet = new Set(x.legal?.can_open_boxes || []);
  const canStealSet = new Set(x.legal?.can_steal_seats || []);

  $('xmasRoundNum').textContent = String(x.round);
  $('xmasMaxRounds').textContent = String(x.maxRounds);
  $('xmasPhaseLabel').textContent = finished ? '终局结算' : x.phase;

  // 4-Seat Scoreboard
  const seatsGrid = $('xmasSeatsGrid');
  seatsGrid.replaceChildren();
  for (const s of x.seats) {
    const card = document.createElement('div');
    card.className = 'xmas-seat-card' + (s.isHuman ? ' is-human' : '');

    const head = document.createElement('div');
    head.className = 'xmas-seat-head';
    const nameEl = document.createElement('span');
    nameEl.textContent = s.name;
    const valEl = document.createElement('span');
    valEl.className = 'num';
    valEl.textContent = s.gift ? `${s.value} 分` : '0 分';
    head.append(nameEl, valEl);

    const giftEl = document.createElement('div');
    giftEl.className = 'xmas-seat-gift';
    giftEl.textContent = s.gift ? s.gift.name : '暂无礼盒';

    const foot = document.createElement('div');
    foot.className = 'xmas-seat-foot';
    if (s.gift) {
      const lockText = document.createElement('span');
      lockText.className = 'num';
      lockText.textContent = s.gift.locked ? `🔒 ${s.gift.stealCount}/${s.gift.maxSteals}` : `可抢 ${s.gift.stealCount}/${s.gift.maxSteals}`;
      foot.appendChild(lockText);
    } else {
      const empty = document.createElement('span');
      empty.textContent = '空手';
      foot.appendChild(empty);
    }

    if (!s.isHuman && s.gift && !s.gift.locked && !finished && (!rec?.state || canStealSet.has(s.id))) {
      const stealMini = document.createElement('button');
      stealMini.type = 'button';
      stealMini.className = 'btn-danger-soft';
      stealMini.style.padding = '3px 7px';
      stealMini.style.fontSize = '11px';
      stealMini.textContent = '抢走';
      stealMini.disabled = state.inFlight;
      stealMini.addEventListener('click', () => handleXmasAction({ action: 'steal', target_seat: s.id }, `抢走 ${s.name} 的「${s.gift.name}」`));
      foot.appendChild(stealMini);
    }

    card.append(head, giftEl, foot);
    seatsGrid.appendChild(card);
  }

  // 6-Gift Grid
  const giftsGrid = $('xmasGiftsGrid');
  giftsGrid.replaceChildren();
  for (const g of x.gifts) {
    const isMine = humanSeat && g.ownerSeat === humanSeat.id;
    const card = document.createElement('div');
    card.className = 'xmas-gift-card' + (!g.opened ? ' is-closed' : isMine ? ' is-mine' : g.locked ? ' is-locked' : '');

    const top = document.createElement('div');
    top.className = 'xmas-gift-top';
    const leftTag = document.createElement('span');
    leftTag.className = 'num';
    leftTag.textContent = g.opened ? `价值 ${g.value}${g.tier ? ` · ${g.tier}` : ''}` : `盲盒 #${g.index + 1}`;
    const rightTag = document.createElement('span');
    rightTag.className = 'num';
    rightTag.textContent = !g.opened ? '未拆封' : (g.locked ? `🔒 ${g.stealCount}/${g.maxSteals}` : `被抢 ${g.stealCount}/${g.maxSteals}`);
    top.append(leftTag, rightTag);

    const title = document.createElement('div');
    title.className = 'xmas-gift-title';
    title.textContent = g.opened ? g.name : `🎁 神秘盲盒 #${g.index + 1}`;

    const owner = document.createElement('div');
    owner.className = 'xmas-gift-owner';
    owner.textContent = !g.opened
      ? '含年假/显卡/现金/画饼/加班券'
      : `归属：${g.ownerSeat ? (seatNameMap.get(g.ownerSeat) || g.ownerSeat) : '桌面无人持有'}`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'xmas-gift-btn';
    if (!g.opened) {
      const canOpen = !rec?.state || canOpenSet.has(g.index);
      btn.classList.add('btn-primary');
      btn.textContent = '🎁 拆盲盒';
      btn.disabled = state.inFlight || finished || !canOpen;
      btn.addEventListener('click', () => handleXmasAction({ action: 'open', box_index: g.index }, `拆开 #${g.index + 1} 盲盒`));
    } else if (isMine) {
      btn.classList.add('btn-accent-soft');
      btn.textContent = '你的当前礼盒';
      btn.disabled = true;
    } else if (g.locked) {
      btn.classList.add('btn-soft');
      btn.textContent = '🔒 已锁定不可抢';
      btn.disabled = true;
    } else if (!g.ownerSeat) {
      btn.classList.add('btn-soft');
      btn.textContent = '桌面待认领';
      btn.disabled = true;
    } else {
      const canSteal = !rec?.state || canStealSet.has(g.ownerSeat);
      btn.classList.add('btn-danger-soft');
      btn.textContent = canSteal ? '🫳 抢走礼盒' : '本轮不可抢';
      btn.disabled = state.inFlight || finished || !canSteal;
      btn.addEventListener('click', () => handleXmasAction(
        { action: 'steal', target_seat: g.ownerSeat },
        `抢走 ${seatNameMap.get(g.ownerSeat) || g.ownerSeat} 的「${g.name}」`,
      ));
    }

    card.append(top, title, owner, btn);
    giftsGrid.appendChild(card);
  }

  // Keep button
  const keepBtn = $('xmasKeepBtn');
  keepBtn.disabled = state.inFlight || finished || !Boolean(x.legal?.can_keep);

  // Events feed
  const feed = $('xmasEventsList');
  feed.replaceChildren();
  if (!x.events.length) {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = '点击任意未拆盲盒立即开拆，3 位 AI 席位将实时盯紧你的高价值年假与显卡！';
    feed.appendChild(p);
  } else {
    for (const ev of [...x.events].reverse().slice(0, 12)) {
      const row = document.createElement('div');
      const text = typeof ev === 'string'
        ? ev
        : (ev.summary || ev.message || ev.text || `${ev.seat_name || ev.seat_id || '席位'} 执行了 ${ev.action || ''}`);
      row.className = 'mini-feed-row' + (/抢走|偷走|steal/i.test(text) ? ' is-alert' : '');
      const span = document.createElement('span');
      span.textContent = text;
      row.appendChild(span);
      if (typeof ev === 'object' && ev.inner_os) {
        const osSpan = document.createElement('span');
        osSpan.className = 'section-caption';
        const rawOs = String(ev.inner_os);
        osSpan.textContent = `“${rawOs.length > 56 ? rawOs.slice(0, 56) + '…' : rawOs}”`;
        row.appendChild(osSpan);
      }
      feed.appendChild(row);
    }
  }
}

async function handleXmasAction(payload, summary) {
  await ensureActiveMatchAndMove('pve_xmas_gift', payload, summary);
}

/* ───────────────────────── Game 5: Blizzard Campfire Survival (pve_blizzard) ───────────────────────── */
function normalizeBlizzardState(gState) {
  const oppName = getActiveConfigPayload().opponent_name || 'AI 擂主';
  if (!gState) {
    return {
      round: 0,
      maxRounds: 6,
      safeRadius: 55,
      ambientTemp: -8,
      survivors: [
        { id: 'YOU', name: '你 (YOU)', isHuman: true, temp: 75, alive: true, radius: 18, angle: Math.PI * 0.5, lastAction: '待命', lastTarget: null, allied: false, shoved: false },
        { id: 'AI_BOSS', name: oppName, isHuman: false, temp: 75, alive: true, radius: 22, angle: -Math.PI * 0.5, lastAction: '待命', lastTarget: null, allied: false, shoved: false },
        { id: 'AI_2', name: '暴雪老兵 AI', isHuman: false, temp: 75, alive: true, radius: 24, angle: -Math.PI * 0.12, lastAction: '待命', lastTarget: null, allied: false, shoved: false },
        { id: 'AI_3', name: '笑面虎 AI', isHuman: false, temp: 75, alive: true, radius: 26, angle: Math.PI * 1.12, lastAction: '待命', lastTarget: null, allied: false, shoved: false },
      ],
      events: [],
      shoves: [],
    };
  }

  const rawList = Array.isArray(gState.seats)
    ? gState.seats
    : (Array.isArray(gState.survivors) ? gState.survivors : (Array.isArray(gState.players) ? gState.players : []));

  const defaultAngles = [Math.PI * 0.5, -Math.PI * 0.5, -Math.PI * 0.12, Math.PI * 1.12];
  const shoveTargetsSet = new Set();
  const shoves = [];
  for (const s of rawList) {
    if ((s.last_action === 'shove' || s.action === 'shove') && s.last_target) {
      shoveTargetsSet.add(s.last_target);
      shoves.push({ from: s.seat_id || s.id, to: s.last_target });
    }
  }

  const survivors = rawList.map((s, idx) => {
    const id = s.seat_id || s.id || (idx === 0 ? 'YOU' : `AI_${idx}`);
    const isHuman = Boolean(s.is_human ?? (id === 'YOU' || id === 'human' || idx === 0));
    const temp = Math.max(0, Math.round(Number(s.temp ?? s.body_temp ?? s.temperature ?? 75)));
    const alive = Boolean(s.alive ?? (temp > 0));
    const lastAct = s.last_action || s.action || '待命';
    const rawAngle = typeof s.angle === 'number' ? s.angle : defaultAngles[idx % defaultAngles.length];
    const angleRad = Math.abs(rawAngle) > Math.PI * 2 ? (rawAngle * Math.PI) / 180 : rawAngle;
    return {
      id,
      name: s.name || s.label || (isHuman ? '你 (YOU)' : id),
      isHuman,
      temp,
      alive,
      radius: Number(s.radius ?? s.distance ?? (alive ? 24 : 58)),
      angle: angleRad,
      lastAction: lastAct,
      lastTarget: s.last_target || null,
      allied: Boolean(s.allied || s.truce || lastAct === 'truce'),
      shoved: Boolean(s.shoved || s.pushed_out || shoveTargetsSet.has(id)),
    };
  });

  const round = Number(gState.round ?? gState.turn ?? 0);
  const maxRounds = Number(gState.max_rounds ?? 6);
  const safeRadius = Number(gState.safe_radius ?? gState.ring_radius ?? gState.radius ?? Math.max(12, Math.round(55 - round * 7.2)));
  const ambientTemp = Number(gState.ambient_temp ?? gState.blizzard_temp ?? gState.cold_temp ?? Math.round(-8 - round * 7.8));
  const events = gState.last_alerts || gState.events || gState.alerts || gState.round_history || [];

  return { round, maxRounds, safeRadius, ambientTemp, survivors, events, shoves };
}

function drawBlizzardCanvas() {
  const wrap = $('blizzardCanvasWrap');
  const canvas = $('blizzardCanvas');
  if (!wrap || !canvas) return;
  const rect = wrap.getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(rect.width);
  const h = Math.round(rect.height);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const isDark = document.documentElement.dataset.theme === 'dark';
  const b = normalizeBlizzardState(state.matches.pve_blizzard?.state);

  // Canvas Palette (ZERO dark green or military green!)
  const bgCol = isDark ? '#141920' : '#F3F7FB';
  const ringMuted = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(100, 116, 139, 0.22)';
  const safeStroke = isDark ? '#38BDF8' : '#0284C7';
  const safeFill = isDark ? 'rgba(56, 189, 248, 0.11)' : 'rgba(14, 165, 233, 0.10)';
  const inkHead = isDark ? '#F2F4F7' : '#1E293B';
  const inkMuted = isDark ? '#98A2B3' : '#64748B';

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = bgCol;
  ctx.fillRect(0, 0, w, h);

  // Measure top telemetry badges first to reserve non-overlapping headroom
  const isNarrow = w < 440;
  const topLeftText = isNarrow
    ? `R=${b.safeRadius} · ${b.ambientTemp}℃`
    : `安全圈 R=${b.safeRadius} · 极寒 ${b.ambientTemp}℃`;
  const topRightText = isNarrow
    ? `第 ${b.round}/${b.maxRounds} 轮 · 点 AI 推人`
    : `第 ${b.round}/${b.maxRounds} 轮 · 点击 AI 节点可直接推人`;
  const topFontLeft = isNarrow
    ? '700 10.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
    : '700 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  const topFontRight = isNarrow
    ? '500 10px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
    : '500 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';

  ctx.font = topFontLeft;
  const leftTextW = ctx.measureText(topLeftText).width;
  ctx.font = topFontRight;
  const rightTextW = ctx.measureText(topRightText).width;
  const stackTopHud = leftTextW + rightTextW + 28 > w;

  // Reserve explicit top/bottom/side margins so pushed nodes & labels NEVER overlap circles or clip edges
  const topHudH = stackTopHud ? 40 : 24;
  const topMargin = topHudH + 26;
  const bottomMargin = 36;
  const sideMargin = isNarrow ? Math.max(58, Math.round(w * 0.24)) : 92;
  const maxVisualR = Math.max(40, Math.min((w - sideMargin * 2) / 2, (h - topMargin - bottomMargin) / 2));
  const cx = w / 2;
  const cy = topMargin + (h - topMargin - bottomMargin) / 2;

  // Helper to fit text strictly inside available pixel width
  const fitCanvasLabel = (text, maxPx) => {
    const raw = String(text || '');
    if (ctx.measureText(raw).width <= maxPx) return raw;
    let out = raw;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxPx) {
      out = out.slice(0, -1);
    }
    return out + '…';
  };

  // Outer blizzard chill bands
  for (const frac of [1.0, 0.78]) {
    ctx.beginPath();
    ctx.arc(cx, cy, maxVisualR * frac, 0, Math.PI * 2);
    ctx.strokeStyle = ringMuted;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Shrinking safe circle (R=55 -> 12 mapped linearly onto visual radius)
  const safeRatio = Math.max(0.22, Math.min(0.95, b.safeRadius / 58));
  const safePx = maxVisualR * safeRatio;

  ctx.beginPath();
  ctx.arc(cx, cy, safePx, 0, Math.PI * 2);
  ctx.fillStyle = safeFill;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = safeStroke;
  ctx.stroke();

  // Warm campfire glow at center (Amber/Orange only, zero green)
  const fireGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(26, safePx * 0.55));
  fireGrad.addColorStop(0, 'rgba(249, 115, 22, 0.88)');
  fireGrad.addColorStop(0.42, 'rgba(251, 146, 60, 0.36)');
  fireGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(26, safePx * 0.55), 0, Math.PI * 2);
  ctx.fillStyle = fireGrad;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#EA580C';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = '#FDE047';
  ctx.fill();

  // Compute survivor coordinates around campfire
  const nodeCoords = new Map();
  state.blizzardNodeHitboxes = [];

  b.survivors.forEach((s) => {
    const ang = typeof s.angle === 'number' ? s.angle : Math.PI * 0.5;
    let distPx;
    if (!s.alive) {
      distPx = maxVisualR * 0.94;
    } else if (s.shoved) {
      distPx = Math.min(maxVisualR * 0.92, safePx + 22);
    } else if (s.radius > 0) {
      distPx = Math.max(24, Math.min(maxVisualR * 0.9, (s.radius / 58) * maxVisualR));
    } else {
      distPx = Math.max(26, safePx * 0.65);
    }
    const nx = cx + Math.cos(ang) * distPx;
    const ny = cy + Math.sin(ang) * distPx;
    nodeCoords.set(s.id, { x: nx, y: ny, survivor: s });
  });

  // Draw truce alliance lines (cobalt) and shove arrows (crimson)
  const alliedNodes = [...nodeCoords.values()].filter((n) => n.survivor.alive && n.survivor.allied);
  if (alliedNodes.length >= 2) {
    ctx.strokeStyle = isDark ? 'rgba(130, 182, 255, 0.55)' : 'rgba(37, 99, 235, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    for (let i = 0; i < alliedNodes.length; i++) {
      for (let j = i + 1; j < alliedNodes.length; j++) {
        ctx.beginPath();
        ctx.moveTo(alliedNodes[i].x, alliedNodes[i].y);
        ctx.lineTo(alliedNodes[j].x, alliedNodes[j].y);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
  }

  for (const sh of b.shoves) {
    const from = nodeCoords.get(sh.from || sh.actor);
    const to = nodeCoords.get(sh.to || sh.target);
    if (from && to) {
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.strokeStyle = isDark ? '#F97066' : '#DC2626';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
  }

  // Draw 4 survivor nodes
  for (const { x, y, survivor: s } of nodeCoords.values()) {
    const nodeR = s.isHuman ? 17 : 15;
    state.blizzardNodeHitboxes.push({ id: s.id, name: s.name, isHuman: s.isHuman, alive: s.alive, x, y, r: nodeR + 8 });

    ctx.beginPath();
    ctx.arc(x, y, nodeR, 0, Math.PI * 2);
    if (!s.alive) {
      ctx.fillStyle = isDark ? '#2B3039' : '#CBD5E1';
    } else if (s.isHuman) {
      ctx.fillStyle = isDark ? '#3B82F6' : '#1D4ED8';
    } else if (s.shoved) {
      ctx.fillStyle = isDark ? '#DC2626' : '#B91C1C';
    } else {
      ctx.fillStyle = isDark ? '#334155' : '#1E293B';
    }
    ctx.fill();

    // Crisp rim
    ctx.lineWidth = s.isHuman ? 2.5 : 1.5;
    ctx.strokeStyle = s.isHuman ? '#FFFFFF' : (isDark ? '#64748B' : '#FFFFFF');
    ctx.stroke();

    // Inner temperature text
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 10.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.alive ? `${s.temp}°` : '✕', x, y);

    // Name tag placed radially outward from campfire center with strict pixel-width clamping (zero overlap/clip)
    ctx.fillStyle = inkHead;
    ctx.font = isNarrow
      ? '600 10px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
      : '600 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    const dx = x - cx;
    const dy = y - cy;
    const mag = Math.hypot(dx, dy) || 1;
    const ux = dx / mag;
    const uy = dy / mag;
    if (Math.abs(ux) > 0.55) {
      const gap = 6;
      if (ux > 0) {
        const lx = x + nodeR + gap;
        const avail = Math.max(24, w - 8 - lx);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(fitCanvasLabel(s.name, avail), lx, y);
      } else {
        const lx = x - nodeR - gap;
        const avail = Math.max(24, lx - 8);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(fitCanvasLabel(s.name, avail), lx, y);
      }
    } else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelY = uy >= 0 ? (y + nodeR + 12) : (y - nodeR - 11);
      const avail = Math.max(60, w - 24);
      ctx.fillText(fitCanvasLabel(s.name, avail), Math.max(40, Math.min(w - 40, x)), labelY);
    }
  }

  // Top-left & top-right canvas telemetry badges (guaranteed zero collision at 320px+)
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = safeStroke;
  ctx.font = topFontLeft;
  ctx.fillText(topLeftText, 10, 8);

  ctx.fillStyle = inkMuted;
  ctx.font = topFontRight;
  if (stackTopHud) {
    ctx.textAlign = 'left';
    ctx.fillText(topRightText, 10, 24);
  } else {
    ctx.textAlign = 'right';
    ctx.fillText(topRightText, w - 10, 8);
  }
}

function renderBlizzardStage() {
  const rec = state.matches.pve_blizzard;
  const finished = isMatchFinished(rec);
  const b = normalizeBlizzardState(rec?.state);

  $('blizRoundNum').textContent = String(b.round);
  $('blizMaxRounds').textContent = String(b.maxRounds);
  $('blizRadiusVal').textContent = `R=${b.safeRadius}`;
  $('blizTempVal').textContent = `${b.ambientTemp}℃`;

  const actionZh = {
    hug_fire: '🔥 烤火',
    truce: '🤝 结盟',
    shove: '💥 推人',
    frozen: '🥶 失温',
    待命: '待命',
  };

  // 4 survivor cards
  const grid = $('blizzardSurvivorsGrid');
  grid.replaceChildren();
  for (const s of b.survivors) {
    const card = document.createElement('div');
    card.className = 'survivor-card' + (s.isHuman ? ' is-human' : '') + (!s.alive ? ' is-dead' : '');

    const head = document.createElement('div');
    head.className = 'survivor-head';
    const nameEl = document.createElement('span');
    nameEl.textContent = s.name;
    const tempEl = document.createElement('span');
    tempEl.className = 'num';
    tempEl.textContent = s.alive ? `${s.temp}℃` : '0℃ · 失温出局';
    head.append(nameEl, tempEl);

    const track = document.createElement('div');
    track.className = 'temp-bar-track';
    const fill = document.createElement('div');
    const pct = Math.max(0, Math.min(100, s.temp));
    fill.className = 'temp-bar-fill' + (s.temp < 25 ? ' is-critical' : s.temp < 50 ? ' is-cool' : '');
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    const meta = document.createElement('div');
    meta.className = 'survivor-meta';
    const actSpan = document.createElement('span');
    actSpan.textContent = `上轮：${actionZh[s.lastAction] || s.lastAction}`;
    const stateSpan = document.createElement('span');
    stateSpan.textContent = !s.alive ? '已冻结' : (s.shoved ? '⚠️ 刚被推挤' : s.allied ? '🤝 释放结盟' : '安全圈内');
    meta.append(actSpan, stateSpan);

    card.append(head, track, meta);
    grid.appendChild(card);
  }

  // Action buttons
  const humanAlive = b.survivors.find((s) => s.isHuman)?.alive ?? true;
  const disableAct = state.inFlight || finished || !humanAlive;
  $('blizHugBtn').disabled = disableAct;
  $('blizTruceBtn').disabled = disableAct;
  $('blizShoveToggleBtn').disabled = disableAct;
  $('blizShoveToggleBtn').setAttribute('aria-expanded', String(state.blizzardShoveOpen));

  // Shove targets bar
  const shoveBar = $('blizzardShoveTargets');
  const shoveBtns = $('blizzardShoveButtons');
  shoveBtns.replaceChildren();
  const targets = b.survivors.filter((s) => !s.isHuman && s.alive);
  shoveBar.hidden = !state.blizzardShoveOpen || disableAct || !targets.length;

  for (const t of targets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-primary';
    btn.textContent = `💥 推 ${t.name} 出圈 (${t.temp}℃)`;
    btn.addEventListener('click', () => {
      state.blizzardShoveOpen = false;
      handleBlizzardAction({ action: 'shove', target_seat: t.id }, `推 ${t.name} 出安全圈`);
    });
    shoveBtns.appendChild(btn);
  }

  // Alerts feed
  const alerts = $('blizzardAlertsList');
  alerts.replaceChildren();
  if (!b.events.length) {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = '选择「稳健烤火」「和平结盟」或「推人出圈」开启第 1 轮极寒生存博弈。';
    alerts.appendChild(p);
  } else {
    for (const ev of [...b.events].reverse().slice(0, 12)) {
      const text = typeof ev === 'string'
        ? ev
        : (ev.summary || ev.message || ev.text || `第 ${ev.round || '?'} 轮战况`);
      const row = document.createElement('div');
      row.className = 'mini-feed-row' + (/背刺|推|出圈|冻结|出局|shove|clash/i.test(text) ? ' is-alert' : '');
      const span = document.createElement('span');
      span.textContent = text;
      row.appendChild(span);
      alerts.appendChild(row);
    }
  }

  if (state.activeGame === 'pve_blizzard') {
    drawBlizzardCanvas();
  }
}

async function handleBlizzardAction(payload, summary) {
  await ensureActiveMatchAndMove('pve_blizzard', payload, summary);
}

/* ───────────────────────── Game 6: Classic Magic Tower Speedrun (pve_magic_tower) ───────────────────────── */
function predictTowerDamage(player, monster) {
  const pAtk = Number(player?.atk ?? 16);
  const pDef = Number(player?.def ?? 10);
  const mHp = Number(monster?.hp ?? 50);
  const mAtk = Number(monster?.atk ?? 18);
  const mDef = Number(monster?.def ?? 4);
  const netAtk = pAtk - mDef;
  if (netAtk <= 0) return Infinity;
  const turns = Math.ceil(mHp / netAtk) - 1;
  return Math.max(0, turns) * Math.max(0, mAtk - pDef);
}

function normalizeTowerState(gState) {
  const oppName = getActiveConfigPayload().opponent_name || 'AI 对手';
  const defaultHero = { hp: 400, maxHp: 400, atk: 16, def: 10, yellow_keys: 1, cleared: [], alive: true, bossCleared: false, lastAction: '待进塔' };

  if (!gState) {
    return {
      turn: 0,
      human: { ...defaultHero },
      ai: { ...defaultHero, name: oppName },
      rooms: DEFAULT_TOWER_ROOMS.map((r) => ({ ...r, clearedByHuman: false, clearedByAi: false })),
      history: [],
    };
  }

  const hRaw = gState.human || gState.player || {};
  const aRaw = gState.ai || gState.opponent || {};

  const parseHero = (raw, fallbackName) => {
    const clearedList = Array.isArray(raw.cleared)
      ? raw.cleared
      : (Array.isArray(raw.completed) ? raw.completed : (Array.isArray(raw.cleared_rooms) ? raw.cleared_rooms : []));
    const hp = Number(raw.hp ?? 400);
    const hist = Array.isArray(raw.history) ? raw.history : [];
    const lastHist = hist.length ? hist[hist.length - 1] : null;
    return {
      name: raw.name || fallbackName,
      hp,
      maxHp: Math.max(400, Number(raw.max_hp ?? hp)),
      atk: Number(raw.atk ?? 16),
      def: Number(raw.def ?? 10),
      yellow_keys: Number(raw.yellow_keys ?? raw.ykeys ?? raw.keys ?? 1),
      cleared: clearedList,
      doorOpened: Boolean(raw.door_opened ?? clearedList.includes('open_yellow_door')),
      bossCleared: Boolean(raw.boss_cleared ?? raw.cleared_boss ?? (raw.status === 'cleared') ?? clearedList.includes('fight_boss_3f')),
      alive: Boolean(raw.alive ?? (raw.status !== 'dead' && hp > 0)),
      steps: Number(raw.steps ?? clearedList.length ?? 0),
      history: hist,
      lastAction: raw.last_action || lastHist?.name || lastHist?.action || '待命',
    };
  };

  const human = parseHero(hRaw, '你 · 勇者');
  const ai = parseHero(aRaw, oppName);

  const serverRooms = Array.isArray(gState.encounters)
    ? gState.encounters
    : (Array.isArray(gState.rooms) ? gState.rooms : null);

  const rooms = (serverRooms || DEFAULT_TOWER_ROOMS).map((r) => {
    const id = r.action || r.id || r.room_id;
    const defRoom = DEFAULT_TOWER_ROOMS.find((d) => d.id === id) || {};
    const kind = r.kind || r.type || defRoom.kind || (r.monster ? 'monster' : 'pickup');
    const mon = (r.monster && typeof r.monster === 'object') ? r.monster : null;
    return {
      id,
      floor: r.floor || defRoom.floor || '1F',
      icon: r.icon || defRoom.icon || '🏰',
      name: r.name || r.label || defRoom.name || id,
      kind,
      requires: Array.isArray(r.requires) ? r.requires : (defRoom.requires || []),
      requires_key: Number(r.requires_key ?? defRoom.requires_key ?? 0),
      hp: mon?.hp ?? r.hp ?? r.monster_hp ?? defRoom.hp,
      atk: mon?.atk ?? r.atk ?? r.monster_atk ?? defRoom.atk,
      def: mon?.def ?? r.def ?? r.monster_def ?? defRoom.def,
      effect: r.reward_label || r.effect || r.reward || defRoom.effect || '',
      desc: r.desc || defRoom.desc || r.reward_label || '',
      predictedDamage: typeof r.predicted_damage === 'number' ? r.predicted_damage : undefined,
      predictedLethal: Boolean(r.predicted_lethal),
      humanAvailable: typeof r.human_available === 'boolean' ? r.human_available : undefined,
      clearedByHuman: Boolean(r.human_cleared ?? r.cleared_by_human ?? human.cleared.includes(id)),
      clearedByAi: Boolean(r.ai_cleared ?? r.cleared_by_ai ?? ai.cleared.includes(id)),
    };
  });

  // Build combined turn-by-turn race history from human.history + ai.history
  const maxLen = Math.max(human.history.length, ai.history.length);
  const combinedHistory = [];
  for (let i = 0; i < maxLen; i++) {
    const hs = human.history[i];
    const as = ai.history[i];
    const hLabel = hs ? (hs.summary || hs.name || hs.action) : '—';
    const aLabel = as ? (as.summary || as.name || as.action) : '—';
    combinedHistory.push({
      turn: i + 1,
      summary: `第 ${i + 1} 步 · 你：${hLabel} ｜ AI：${aLabel}`,
      human_hp: hs?.hp_after ?? hs?.hp,
      ai_hp: as?.hp_after ?? as?.hp,
    });
  }

  return {
    turn: Number(gState.turn ?? gState.round ?? maxLen ?? 0),
    human,
    ai,
    rooms,
    history: gState.history || gState.race_log || combinedHistory,
  };
}

function renderMagicTowerStage() {
  const rec = state.matches.pve_magic_tower;
  const finished = isMatchFinished(rec);
  const t = normalizeTowerState(rec?.state);

  $('towerTurnNum').textContent = String(t.turn);
  $('towerStatusNote').textContent = finished
    ? (rec.match?.winner === 'human' ? '🏆 你以更高剩余 HP 斩杀魔王！' : rec.match?.winner === 'ai' ? 'AI 算血更胜一筹' : '双雄平手')
    : (t.human.doorOpened ? '3F 魔王门已开，可随时决战！' : '先取剑盾清怪降伤，开 3F 黄门斩魔王');

  // Dual-Track Side-by-Side HUD
  const hud = $('towerHudGrid');
  hud.replaceChildren();
  const tracks = [
    { label: '🛡️ 你（勇者）', data: t.human, isHuman: true },
    { label: `🤖 ${t.ai.name}`, data: t.ai, isHuman: false },
  ];
  for (const tr of tracks) {
    const card = document.createElement('div');
    card.className = 'tower-hud-card' + (tr.isHuman ? ' is-human' : '');

    const head = document.createElement('div');
    head.className = 'tower-hud-head';
    const nameEl = document.createElement('span');
    nameEl.textContent = tr.label;
    const progEl = document.createElement('span');
    progEl.className = 'status-tag ' + (tr.data.bossCleared ? 'tag-violet' : tr.data.alive ? 'tag-neutral' : 'tag-danger') + ' num';
    progEl.textContent = tr.data.bossCleared ? '👑 已斩魔王' : (!tr.data.alive ? '💀 阵亡' : `已清 ${tr.data.cleared.length}/9`);
    head.append(nameEl, progEl);

    const hpTrack = document.createElement('div');
    hpTrack.className = 'tower-hp-track';
    const hpFill = document.createElement('div');
    const hpPct = Math.max(0, Math.min(100, Math.round((tr.data.hp / Math.max(400, tr.data.maxHp)) * 100)));
    hpFill.className = 'tower-hp-fill' + (tr.data.hp < 100 ? ' is-low' : (!tr.isHuman ? ' is-ai' : ''));
    hpFill.style.width = `${hpPct}%`;
    hpTrack.appendChild(hpFill);

    const stats = document.createElement('div');
    stats.className = 'tower-stats-row num';
    stats.innerHTML = '';
    for (const sText of [`❤️ HP ${tr.data.hp}`, `⚔️ ATK ${tr.data.atk}`, `🛡️ DEF ${tr.data.def}`, `🔑 钥匙 ${tr.data.yellow_keys}`]) {
      const sp = document.createElement('span');
      sp.textContent = sText;
      stats.appendChild(sp);
    }

    card.append(head, hpTrack, stats);
    hud.appendChild(card);
  }

  // 9 Room Cards (3x3 grid -> 0 orphans)
  const roomsGrid = $('towerRoomsGrid');
  roomsGrid.replaceChildren();
  for (const r of t.rooms) {
    const isMonster = r.kind === 'monster' || r.kind === 'boss';
    const isBoss = r.id === 'fight_boss_3f' || r.kind === 'boss';
    const missingReq = (r.requires || []).some((req) => !t.human.cleared.includes(req));
    const needsDoor = (isBoss || r.id === 'take_shield') && (missingReq || !t.human.doorOpened);
    const needsKey = (r.requires_key > 0 || r.id === 'open_yellow_door') && t.human.yellow_keys < (r.requires_key || 1);
    const cleared = r.clearedByHuman;
    const lockedByServer = r.humanAvailable === false && !cleared;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tower-room-btn' + (cleared ? ' is-cleared' : '') + (isBoss && !cleared ? ' is-boss' : '');
    btn.disabled = state.inFlight || finished || cleared || needsDoor || needsKey || lockedByServer || !t.human.alive;

    const top = document.createElement('div');
    top.className = 'tower-room-top';
    const floorEl = document.createElement('span');
    floorEl.textContent = `${r.floor} · ${r.clearedByAi ? 'AI已清' : '待探索'}`;
    top.appendChild(floorEl);

    if (cleared) {
      const doneTag = document.createElement('span');
      doneTag.className = 'tower-dmg-tag is-safe';
      doneTag.textContent = '✓ 已完成';
      top.appendChild(doneTag);
    } else if (isMonster) {
      const dmg = typeof r.predictedDamage === 'number' ? r.predictedDamage : predictTowerDamage(t.human, r);
      const dmgTag = document.createElement('span');
      dmgTag.className = 'tower-dmg-tag num';
      if (!Number.isFinite(dmg)) {
        dmgTag.classList.add('is-lethal');
        dmgTag.textContent = '⛔ 无法破防';
      } else if (dmg === 0) {
        dmgTag.classList.add('is-safe');
        dmgTag.textContent = '预计掉血 0';
      } else if (dmg >= t.human.hp) {
        dmgTag.classList.add('is-lethal');
        dmgTag.textContent = `⚠️ 致命 -${dmg}`;
      } else {
        dmgTag.textContent = `预计掉血 -${dmg}`;
      }
      top.appendChild(dmgTag);
    } else {
      const effTag = document.createElement('span');
      effTag.className = 'tower-dmg-tag is-safe';
      const compactEffect = r.id === 'open_yellow_door' ? '🔑 -1 · HP +40' : (r.effect || '增益');
      effTag.textContent = needsKey ? '🔒 缺黄钥匙' : compactEffect;
      top.appendChild(effTag);
    }

    const nameEl = document.createElement('span');
    nameEl.className = 'tower-room-name';
    nameEl.textContent = `${r.icon} ${r.name}`;

    const descEl = document.createElement('span');
    descEl.className = 'tower-room-desc num';
    if (needsDoor) {
      descEl.textContent = r.id === 'take_shield'
        ? '🔒 需先开启 2F 黄门后方可领取铁盾'
        : '🔒 需先开启 2F 黄门后方可决战 3F 魔王';
    } else if (isMonster) {
      descEl.textContent = `HP ${r.hp} / ATK ${r.atk} / DEF ${r.def}${r.effect ? ` · 战利品 ${r.effect}` : ''}`;
    } else {
      descEl.textContent = r.desc || r.effect;
    }

    btn.append(top, nameEl, descEl);
    btn.addEventListener('click', () => handleTowerAction({ action: r.id }, `${r.floor} ${r.name}`));
    roomsGrid.appendChild(btn);
  }

  // Race progress log
  const logBox = $('towerRaceLog');
  logBox.replaceChildren();
  if (!t.history.length) {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = '先拿剑盾与钥匙降伤，再清小怪开黄门决战 3F 魔王！点击任意房间卡片即可与 AI 同步竞速。';
    logBox.appendChild(p);
  } else {
    for (const h of [...t.history].reverse().slice(0, 12)) {
      const row = document.createElement('div');
      row.className = 'mini-feed-row';
      const left = document.createElement('span');
      const text = typeof h === 'string'
        ? h
        : (h.summary || `第 ${h.turn || h.round || '?'} 步 · 你：${h.human_action || h.human || '—'} ｜ AI：${h.ai_action || h.ai || '—'}`);
      left.textContent = text;
      row.appendChild(left);
      if (typeof h === 'object' && h.human_hp !== undefined && h.ai_hp !== undefined) {
        const right = document.createElement('strong');
        right.className = 'num';
        right.textContent = `HP ${h.human_hp} vs ${h.ai_hp}`;
        row.appendChild(right);
      }
      logBox.appendChild(row);
    }
  }
}

async function handleTowerAction(payload, summary) {
  await ensureActiveMatchAndMove('pve_magic_tower', payload, summary);
}

function renderCurrentGameStage() {
  renderMatchStatusBadge();
  renderGomokuBoard();
  renderGameTheoryStage();
  renderDebateStage();
  renderXmasGiftStage();
  renderBlizzardStage();
  renderMagicTowerStage();
}

function renderTurnLog() {
  const logs = state.turnLogs[state.activeGame] || [];
  const box = $('turnLogList');
  box.replaceChildren();
  if (!logs.length) {
    $('aiOsModelTag').textContent = '待开局';
    $('aiOsLatency').textContent = '—';
    $('aiLatestOs').textContent = '等待你的第一步动作……AI 的每一步战术算计、心理独白与回合账单都将在此实时展开。';
    return;
  }
  const latest = logs[0];
  $('aiOsModelTag').textContent = `${latest.opponent} · ${latest.backend}`;
  $('aiOsLatency').textContent = `${latest.latency_ms} ms`;
  $('aiLatestOs').textContent = latest.inner_os;

  for (const item of logs.slice(0, 10)) {
    const row = document.createElement('div');
    row.className = 'turn-log-row';
    const left = document.createElement('span');
    left.textContent = `#${item.turn} ${item.summary}`;
    const right = document.createElement('span');
    right.className = 'num ' + (item.cost_credits > 0 ? 'delta-minus' : 'delta-plus');
    right.textContent = item.cost_credits > 0 ? `官方 -${item.cost_credits} 点` : 'BYOK ¥0';
    row.append(left, right);
    box.appendChild(row);
  }
}

/* ───────────────────────── Right Rail: Leaderboard & Ledger ───────────────────────── */
function renderLeaderboard() {
  const box = $('pveLeaderboardList');
  box.replaceChildren();
  if (!state.leaderboard.length) {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = '暂无排名记录。登录后完成人机对局即可登上 Elo 榜单。';
    box.appendChild(p);
    return;
  }
  state.leaderboard.slice(0, 8).forEach((entry, idx) => {
    const row = document.createElement('div');
    row.className = 'rank-row';
    const left = document.createElement('span');
    left.textContent = `#${idx + 1} ${entry.display_name || entry.username || '玩家'}`;
    const right = document.createElement('strong');
    right.className = 'num';
    const eloVal = Math.round(entry.elo_rating ?? entry.elo ?? entry.rating ?? 1200);
    right.textContent = `${eloVal} (${entry.wins || 0}胜)`;
    row.append(left, right);
    box.appendChild(row);
  });
}

function renderLedger() {
  const box = $('quotaLedgerList');
  box.replaceChildren();

  const items = [];
  if (state.authenticated) {
    for (const row of state.ledger) {
      const delta = Number(row.available_delta ?? row.delta ?? row.amount ?? 0);
      const after = row.available_after ?? row.balance_after;
      const typeMap = {
        starter_grant: '注册赠送体验额度',
        topup_demo: '沙盒体验点数充值',
        hold: '回合额度预扣',
        settle: '回合结算确认',
        debit: '官方模型回合扣费',
        refund: '异常自动退款',
      };
      const title = row.note || typeMap[row.entry_type] || row.entry_type || '额度流水';
      const heldDelta = Number(row.held_delta ?? 0);
      const deltaText = delta > 0
        ? `+${delta} 点`
        : delta < 0
          ? `${delta} 点`
          : (row.entry_type === 'settle' && heldDelta < 0 ? `结算 ${heldDelta} 点` : '已结算');
      items.push({
        title,
        sub: after !== undefined && after !== null ? `可用余额 ${after} 点` : (row.entry_type || '官方钱包'),
        deltaText,
        deltaClass: delta > 0 ? 'delta-plus' : delta < 0 ? 'delta-minus' : 'delta-zero',
      });
    }
  }
  for (const g of state.guestReceipts) {
    items.push({
      title: g.title,
      sub: g.sub,
      deltaText: '平台费 ¥0',
      deltaClass: 'delta-plus',
    });
  }

  if (!items.length) {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = 'BYOK 回合自动记录「平台费 ¥0」回执；登录后同步显示官方钱包双分录流水。';
    box.appendChild(p);
    return;
  }

  for (const item of items.slice(0, 12)) {
    const row = document.createElement('div');
    row.className = 'ledger-row';
    const meta = document.createElement('div');
    meta.className = 'ledger-meta';
    const t = document.createElement('span');
    t.className = 'ledger-title';
    t.textContent = item.title;
    const s = document.createElement('span');
    s.className = 'ledger-sub num';
    s.textContent = item.sub;
    meta.append(t, s);

    const d = document.createElement('span');
    d.className = `ledger-delta num ${item.deltaClass}`;
    d.textContent = item.deltaText;
    row.append(meta, d);
    box.appendChild(row);
  }
}

/* ───────────────────────── Backend Sync ───────────────────────── */
async function refreshMeAndWallet() {
  const me = await apiFetch('/api/auth/me');
  if (me.ok && me.data) {
    state.authenticated = Boolean(me.data.authenticated);
    state.user = me.data.user || null;
    state.wallet = me.data.wallet || null;
    state.elo = me.data.elo || null;
  }
  if (state.authenticated) {
    const w = await apiFetch('/api/wallet');
    if (w.ok && w.data) {
      state.wallet = w.data.wallet || state.wallet;
      state.ledger = w.data.ledger || w.data.quota_ledger || [];
    }
  } else {
    state.ledger = [];
  }
  renderAccountStrip();
  renderOfficialModels();
  renderLedger();
}

async function refreshModels() {
  const res = await apiFetch('/api/models');
  if (res.ok && res.data && Array.isArray(res.data.models) && res.data.models.length) {
    state.models = [...res.data.models].sort((a, b) => {
      const ca = Number(a.credit_cost_per_turn ?? 0);
      const cb = Number(b.credit_cost_per_turn ?? 0);
      if (cb !== ca) return cb - ca;
      return Number(b.base_elo ?? 0) - Number(a.base_elo ?? 0);
    });
    if (!state.models.some((m) => m.model_id === state.selectedOfficialModelId)) {
      state.selectedOfficialModelId = state.models[0].model_id;
    }
  }
  renderOfficialModels();
}

async function refreshFighters() {
  if (!state.authenticated) {
    state.fighters = [];
    renderCustomFighters();
    return;
  }
  const res = await apiFetch('/api/fighters?scope=mine');
  if (res.ok && res.data && Array.isArray(res.data.fighters)) {
    state.fighters = res.data.fighters;
  }
  renderCustomFighters();
}

async function refreshPublicFighters() {
  const res = await apiFetch('/api/fighters/public');
  if (res.ok && res.data) {
    state.publicFighters = res.data.fighters || res.data.public_fighters || [];
  }
  renderPublicFighters();
}

async function refreshLeaderboard() {
  const res = await apiFetch('/api/pve/leaderboard');
  if (res.ok && res.data) {
    state.leaderboard = res.data.human_rankings || res.data.leaderboard || res.data.rankings || [];
  }
  renderLeaderboard();
}

/* ───────────────────────── Match & Move Flows ───────────────────────── */
function buildByokHeaders(cfg) {
  const headers = {};
  if (cfg.provider_mode === 'byok' && ramOnlyByokApiKey.trim()) {
    headers['X-User-API-Key'] = ramOnlyByokApiKey.trim();
  }
  return headers;
}

async function startMatch(gameId = state.activeGame) {
  const cfg = getActiveConfigPayload();
  state.inFlight = true;
  state.blizzardShoveOpen = false;
  renderMatchStatusBadge();

  const body = {
    game_id: gameId,
    provider_mode: cfg.provider_mode,
    model_id: cfg.model_id,
    opponent_name: cfg.opponent_name,
    guest_session_id: state.guestSessionId,
  };
  if (cfg.provider_mode === 'official') {
    body.engine_mode = cfg.engine_mode;
  } else {
    body.base_url = cfg.base_url;
    body.persona_prompt = cfg.persona_prompt;
    if (cfg.fighter_id && !String(cfg.fighter_id).startsWith('local_')) {
      body.fighter_id = cfg.fighter_id;
    }
  }

  const res = await apiFetch('/api/pve/matches', {
    method: 'POST',
    headers: buildByokHeaders(cfg),
    body: JSON.stringify(body),
  });

  state.inFlight = false;

  if (!res.ok) {
    const err = extractError(res.data, '开局失败，请稍后重试。');
    if (res.status === 401 || err.code === 'AUTH_REQUIRED') {
      setReceipt(
        'error',
        `🔒 官方模型「${cfg.opponent_name}」需登录后使用官方额度（HTTP 401）。`,
        [
          { label: '立即登录 / 注册领 100 点', primary: true, onClick: () => openAuthModal('register') },
          { label: '切到 BYOK 免登直玩', primary: false, onClick: switchToByokOffline },
        ],
      );
      openAuthModal('register', `选择官方托管模型「${cfg.opponent_name}」需登录账号，新注册立领 100 点体验额度。`);
    } else if (res.status === 402 || err.code === 'INSUFFICIENT_QUOTA') {
      setReceipt(
        'error',
        `🪙 官方点数余额不足（HTTP 402）：${err.message}`,
        [
          { label: '充值体验点数 (+100)', primary: true, onClick: handleTopupDemo },
          { label: '切到 BYOK 零费通道', primary: false, onClick: switchToByokOffline },
        ],
      );
    } else {
      setReceipt('error', `开局受阻（${err.code}）：${err.message}`);
    }
    renderCurrentGameStage();
    return null;
  }

  state.matches[gameId] = {
    match: res.data.match,
    state: res.data.state,
    cost_per_turn: res.data.cost_per_turn ?? cfg.cost_per_turn,
    provider_mode: cfg.provider_mode,
    engine_mode: res.data.engine_mode || cfg.engine_mode,
    opponent_name: cfg.opponent_name,
    elo_update: null,
  };
  state.turnLogs[gameId] = [];

  if (cfg.provider_mode === 'byok') {
    setReceipt('byok', `🔑 新对局已开启 · BYOK 通道 · 平台费 ¥0 · 对手：${cfg.opponent_name}`);
  } else {
    const c = Number(res.data.cost_per_turn ?? cfg.cost_per_turn ?? 0);
    const liveTag = (res.data.engine_mode || cfg.engine_mode) === 'live' && c > 0 ? '⚡ Magpie 真实大模型' : '🧪 Sandbox';
    setReceipt(
      c > 0 ? (liveTag.startsWith('⚡') ? 'live' : 'official') : 'byok',
      c > 0
        ? `🪙 新对局已开启 · ${cfg.opponent_name}（${liveTag}）· 每回合扣除 ${c} 点`
        : `新对局已开启 · 官方免费试玩通道（0 点/回合）`,
    );
  }

  renderCurrentGameStage();
  renderTurnLog();
  return state.matches[gameId];
}

async function ensureActiveMatchAndMove(gameId, movePayload, humanSummary) {
  if (state.inFlight) return;
  let rec = state.matches[gameId];
  const cfg = getActiveConfigPayload();

  const finished = isMatchFinished(rec);
  const modeChanged = rec && (
    rec.provider_mode !== cfg.provider_mode ||
    rec.match.model_id !== cfg.model_id ||
    (cfg.provider_mode === 'official' && rec.engine_mode && rec.engine_mode !== cfg.engine_mode)
  );
  if (!rec || !rec.match || finished || modeChanged) {
    rec = await startMatch(gameId);
    if (!rec) return;
  }

  state.inFlight = true;
  renderCurrentGameStage();

  const res = await apiFetch(`/api/pve/matches/${encodeURIComponent(rec.match.id)}/move`, {
    method: 'POST',
    headers: buildByokHeaders(cfg),
    body: JSON.stringify(movePayload),
  });

  state.inFlight = false;

  if (!res.ok) {
    const err = extractError(res.data, '回合提交失败');
    if (res.status === 401 || err.code === 'AUTH_REQUIRED') {
      setReceipt('error', `🔒 需登录后使用官方额度：${err.message}`, [
        { label: '登录领 100 点', primary: true, onClick: () => openAuthModal('register') },
      ]);
      openAuthModal('register', err.message);
    } else if (res.status === 402 || err.code === 'INSUFFICIENT_QUOTA') {
      setReceipt('error', `🪙 官方额度不足（HTTP 402）：${err.message}`, [
        { label: '充值体验点数', primary: true, onClick: handleTopupDemo },
        { label: '改用 BYOK 零费', primary: false, onClick: switchToByokOffline },
      ]);
    } else {
      setReceipt('error', `回合执行失败（${err.code}）：${err.message}`);
    }
    renderCurrentGameStage();
    return;
  }

  const data = res.data;
  rec.match = data.match || rec.match;
  rec.state = data.state || rec.state;
  if (data.elo_update) rec.elo_update = data.elo_update;

  const aiTurn = data.ai_turn || {};
  const cost = Number(aiTurn.cost_credits ?? data.cost_credits ?? 0);
  const backend = aiTurn.ai_backend || data.ai_backend || (rec.provider_mode === 'byok' ? 'byok_offline_demo' : 'official_sandbox_sim');
  const innerOs = aiTurn.inner_os || data.inner_os || '（AI 已完成战术响应）';
  const latency = Number(aiTurn.latency_ms ?? data.latency_ms ?? 0);

  if (typeof data.remaining_balance === 'number' && state.wallet) {
    state.wallet.available_credits = data.remaining_balance;
  }

  const turnIdx = (state.turnLogs[gameId]?.length || 0) + 1;
  state.turnLogs[gameId].unshift({
    turn: turnIdx,
    opponent: rec.opponent_name || rec.match.model_id,
    summary: humanSummary,
    inner_os: innerOs,
    cost_credits: cost,
    backend,
    latency_ms: latency,
  });

  let eloSuffix = '';
  if (data.elo_update) {
    if (data.elo_update.ranked && data.elo_update.overall) {
      const d = data.elo_update.overall.delta;
      eloSuffix = ` · Elo ${data.elo_update.overall.after} (${d >= 0 ? '+' : ''}${d})`;
    } else if (data.elo_update.preview_only && typeof data.elo_update.preview_delta === 'number') {
      const d = data.elo_update.preview_delta;
      eloSuffix = ` · 游客 Elo 预估 ${d >= 0 ? '+' : ''}${d}（登录可入榜）`;
    }
  }

  if (rec.provider_mode === 'byok') {
    setReceipt('byok', `🔑 BYOK 通道 · 平台费 ¥0 · 本回合响应 ${latency} ms · 引擎 ${backend}${eloSuffix}`);
    state.guestReceipts.unshift({
      title: `${GAME_META[gameId]?.short || gameId} · ${rec.opponent_name}`,
      sub: `第 ${turnIdx} 回合 · ${backend}`,
    });
    state.guestReceipts = state.guestReceipts.slice(0, 12);
  } else if (cost > 0) {
    const balText = typeof data.remaining_balance === 'number' ? `剩余 ${data.remaining_balance} 点` : '';
    const isLiveBackend = /live|magpie/i.test(backend);
    setReceipt(isLiveBackend ? 'live' : 'official', `${isLiveBackend ? '⚡' : '🪙'} 官方余额 -${cost} 点 · ${balText} · 引擎 ${backend} (${latency} ms)${eloSuffix}`);
  } else {
    setReceipt('byok', `官方免费试玩 · 本回合扣费 0 点 · 引擎 ${backend}${eloSuffix}`);
  }

  renderCurrentGameStage();
  renderTurnLog();
  renderAccountStrip();

  if (state.authenticated) {
    await refreshMeAndWallet();
  } else {
    renderLedger();
  }
  if (isMatchFinished(rec)) {
    await Promise.all([refreshLeaderboard(), refreshPublicFighters()]);
  }
}

async function handleGomokuMove(row, col) {
  const rec = state.matches.pve_gomoku;
  if (rec && rec.state && rec.state.board && rec.state.board[row] && rec.state.board[row][col] !== 0) {
    return;
  }
  const coord = `${COL_LETTERS[col]}${row + 1}`;
  await ensureActiveMatchAndMove('pve_gomoku', { row, col }, `落子 ${coord}`);
}

async function handleGameTheoryChoice(choice) {
  const label = choice === 'cooperate' ? '合作 (Cooperate)' : '背叛 (Defect)';
  await ensureActiveMatchAndMove('pve_gametheory', { choice }, `出招 ${label}`);
}

async function handleDebateSubmit(e) {
  e.preventDefault();
  const input = $('debateInput');
  const hint = $('debateFormHint');
  const text = (input.value || '').trim();
  if (!text) {
    hint.textContent = '请先输入你的本轮辩词，或点击上方快速论点示例。';
    input.focus();
    return;
  }
  if (text.length > 600) {
    hint.textContent = '单轮辩词请控制在 600 字以内。';
    return;
  }
  hint.textContent = '观点已发出，等待 AI 反驳与观众投票…';
  input.value = '';
  await ensureActiveMatchAndMove('pve_debate', { argument: text }, `辩词：${text.slice(0, 20)}${text.length > 20 ? '…' : ''}`);
  hint.textContent = '支持 Ctrl/⌘ + Enter 快速发送。';
}

/* ───────────────────────── Custom Fighters ───────────────────────── */
async function handleSaveFighter(e) {
  e.preventDefault();
  const statusEl = $('fighterStatus');
  const name = ($('fighterName').value || '').trim();
  const personaPrompt = ($('fighterPrompt').value || '').trim();
  const modelId = ($('byokModelId').value || 'byok-offline-tactician').trim();
  const baseUrl = ($('byokBaseUrl').value || 'demo://offline').trim();
  const isPublic = Boolean($('fighterIsPublic').checked);

  if (!name) {
    statusEl.textContent = '请先填写「自定义 AI 选手名称」。';
    $('fighterName').focus();
    return;
  }
  if (!personaPrompt) {
    statusEl.textContent = '请先填写「性格 / 战术 System Prompt」。';
    $('fighterPrompt').focus();
    return;
  }

  // NEVER send ramOnlyByokApiKey in fighter persistence payload!
  const payload = {
    name,
    persona_prompt: personaPrompt,
    provider_mode: 'byok',
    model_id: modelId,
    base_url: baseUrl,
    game_scope: 'all',
    is_public: isPublic,
  };

  if (state.authenticated) {
    const res = await apiFetch('/api/fighters', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.ok && res.data && res.data.fighter) {
      state.selectedFighterId = res.data.fighter.id;
      statusEl.textContent = isPublic
        ? `已保存并公开挂擂「${name}」（API Key 未上传落盘），已同步至右侧「公开 AI 擂台」！`
        : `已云端保存自定义选手「${name}」（API Key 未上传落盘）。`;
      await Promise.all([refreshFighters(), refreshPublicFighters()]);
      return;
    }
    const err = extractError(res.data, '保存失败');
    statusEl.textContent = `保存失败：${err.message}`;
    return;
  }

  const localId = 'local_' + Date.now();
  state.guestFighters.unshift({
    id: localId,
    ...payload,
    _localOnly: true,
  });
  state.selectedFighterId = localId;
  statusEl.textContent = isPublic
    ? `已加入当前会话选手列表；登录后保存即可正式发布至「公开 AI 擂台」接受全网踢馆（API Key 永不落盘）。`
    : `已加入「我的自定义 AI 选手」（当前游客会话有效；登录后可跨设备同步，API Key 永不落盘）。`;
  renderCustomFighters();
}

async function handleDeleteFighter(fighter) {
  if (fighter._localOnly) {
    state.guestFighters = state.guestFighters.filter((x) => x.id !== fighter.id);
    if (state.selectedFighterId === fighter.id) state.selectedFighterId = null;
    renderCustomFighters();
    return;
  }
  const res = await apiFetch(`/api/fighters/${encodeURIComponent(fighter.id)}`, { method: 'DELETE' });
  if (res.ok) {
    if (state.selectedFighterId === fighter.id) state.selectedFighterId = null;
    await Promise.all([refreshFighters(), refreshPublicFighters()]);
  }
}

/* ───────────────────────── Export .jsonl Replay Trace ───────────────────────── */
async function handleExportJsonl() {
  const rec = getActiveMatchRecord();
  if (!rec || !rec.match || !rec.match.id) return;
  const matchId = rec.match.id;
  try {
    const resp = await fetch(apiUrl(`/api/pve/matches/${encodeURIComponent(matchId)}/export.jsonl`), {
      credentials: IS_CROSS_ORIGIN ? 'include' : 'same-origin',
    });
    if (!resp.ok) {
      setReceipt('error', `导出 .jsonl 轨迹失败（HTTP ${resp.status}），请确认对局已产生有效回合。`);
      return;
    }
    const text = await resp.text();
    const blob = new Blob([text], { type: 'application/x-ndjson;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `motionarena-${state.activeGame}-${String(matchId).slice(0, 8)}.jsonl`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    const lines = text.trim().split('\n').filter(Boolean).length;
    setReceipt('byok', `📥 已导出脱敏 .jsonl 轨迹（${lines} 条 NDJSON 记录 · schema: motionarena.pve_replay.v1 · 0 密钥）。`);
  } catch (err) {
    setReceipt('error', `导出 .jsonl 轨迹失败：${err?.message || '网络异常'}`);
  }
}

/* ───────────────────────── Battle Card Canvas2D (1080x1350 PNG) ───────────────────────── */
function wrapCjkText(ctx, text, maxWidth, maxLines = 4) {
  const chars = [...String(text || '').replace(/\s+/g, ' ').trim()];
  const lines = [];
  let current = '';
  for (const ch of chars) {
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) break;
    } else {
      current = next;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && chars.join('').length > lines.join('').length) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
  }
  return lines;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function getGameMetricSummary(gameId, rec) {
  const st = rec?.state;
  if (!st) return '实战进行中';
  if (gameId === 'pve_gomoku') {
    let stones = 0;
    for (const row of (st.board || [])) for (const c of row) if (c) stones++;
    return `棋盘总落子 ${stones} 子`;
  }
  if (gameId === 'pve_gametheory') {
    return `总分 ${st.human_total ?? 0} : ${st.ai_total ?? 0}`;
  }
  if (gameId === 'pve_debate') {
    const v = st.audience_votes || { human: 50, ai: 50 };
    return `观众跑票 ${v.human} : ${v.ai}`;
  }
  if (gameId === 'pve_xmas_gift') {
    const x = normalizeXmasState(st);
    const me = x.seats.find((s) => s.isHuman);
    return me?.gift ? `终局礼盒 ${me.value} 分` : `进行至第 ${x.round} 轮`;
  }
  if (gameId === 'pve_blizzard') {
    const b = normalizeBlizzardState(st);
    const me = b.survivors.find((s) => s.isHuman);
    return `篝火体温 ${me?.temp ?? 0}℃ (R=${b.safeRadius})`;
  }
  if (gameId === 'pve_magic_tower') {
    const t = normalizeTowerState(st);
    return `剩余 HP ${t.human.hp} vs ${t.ai.hp}`;
  }
  return '实机对抗';
}

function pickFunniestInnerOs(logs) {
  if (!logs || !logs.length) return '“这步棋路数有点东西……等我重新算一下你的底牌。”';
  const scored = logs.map((l) => {
    const txt = String(l.inner_os || '');
    const punch = /[！!？?😂🔥💀😏😈抢偷推背刺魔王血]/.test(txt) ? 18 : 0;
    return { txt, score: Math.min(txt.length, 90) + punch };
  }).sort((a, b) => b.score - a.score);
  return `“${scored[0].txt}”`;
}

function formatBackendLabelZh(backend, providerMode) {
  const b = String(backend || '').toLowerCase();
  if (b.includes('live_magpie') || b.includes('magpie')) return 'Magpie 真实大模型';
  if (b.includes('official_sandbox')) return '官方极速沙盒';
  if (b.includes('byok_live')) return 'BYOK 实时直连';
  if (b.includes('byok_offline')) return 'BYOK 离线演示';
  return providerMode === 'byok' ? 'BYOK 零费通道' : '官方托管引擎';
}

function renderBattleCardCanvas() {
  const canvas = $('battleCardCanvas');
  if (!canvas) return;
  const W = 1080;
  const H = 1350;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isDark = state.battleCardTheme === 'dark';
  const rec = getActiveMatchRecord();
  const logs = state.turnLogs[state.activeGame] || [];
  const latest = logs[0] || {};
  const opponent = rec?.opponent_name || getActiveConfigPayload().opponent_name || 'Qwen4-Max';
  const gameBadge = GAME_META[state.activeGame]?.badge || state.activeGame;
  const backend = latest.backend || (rec?.provider_mode === 'byok' ? 'byok_offline_demo' : 'official_sandbox_sim');
  const engineLabel = /live|magpie/i.test(backend)
    ? '⚡ Magpie 真实大模型 (Live)'
    : rec?.provider_mode === 'byok'
      ? '🔑 BYOK 零费通道 (¥0)'
      : '🧪 官方极速沙盒 (Sandbox)';

  const winner = rec?.match?.winner;
  let resultLabel = '🔥 激战实况 · LIVE MATCH';
  let resultBg = isDark ? '#162338' : '#EDF3FF';
  let resultInk = isDark ? '#82B6FF' : '#1E40AF';
  if (winner === 'human') {
    resultLabel = '🏆 人类胜出 · HUMAN VICTORY';
    resultBg = isDark ? '#10253A' : '#EBF5FF';
    resultInk = isDark ? '#5CC8FF' : '#0B5394';
  } else if (winner === 'ai') {
    resultLabel = '⚔️ AI 胜出 · LLM VICTORY';
    resultBg = isDark ? '#2F1719' : '#FEF2F2';
    resultInk = isDark ? '#F97066' : '#B42318';
  } else if (isMatchFinished(rec)) {
    resultLabel = '🤝 旗鼓相当 · DRAW';
    resultBg = isDark ? '#2B2214' : '#FEF6E7';
    resultInk = isDark ? '#F5B951' : '#8C4E0A';
  }

  // Strictly ZERO dark green or military green palette
  const p = isDark
    ? {
        bg: '#111315',
        card: '#181B1F',
        panel: '#20242B',
        head: '#F2F4F7',
        body: '#D0D5DD',
        muted: '#98A2B3',
        accent: '#3B82F6',
        amber: '#F5B951',
        divider: '#2A2F37',
      }
    : {
        bg: '#F3F3F3',
        card: '#FFFFFF',
        panel: '#F9F9F9',
        head: '#202123',
        body: '#4E5052',
        muted: '#646669',
        accent: '#2563EB',
        amber: '#8C4E0A',
        divider: '#E5E6E8',
      };

  // Outer backdrop
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, W, H);

  // Main editorial card
  drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 36);
  ctx.fillStyle = p.card;
  ctx.fill();

  // Top cobalt accent stripe (solid crisp bar, zero green)
  drawRoundedRect(ctx, 96, 96, 128, 10, 5);
  ctx.fillStyle = p.accent;
  ctx.fill();

  // Brand header
  ctx.fillStyle = p.muted;
  ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('MOTIONARENA · HUMAN VS LLM ARENA v2.0', 96, 126);

  const dateStr = new Date().toISOString().slice(0, 10);
  ctx.textAlign = 'right';
  ctx.fillText(dateStr, W - 96, 126);

  // Main Headline: "人机对战战报 · 我 vs <Opponent>"
  ctx.textAlign = 'left';
  ctx.fillStyle = p.head;
  const headlineText = `人机对战战报 · 我 vs ${opponent}`;
  const headlinePx = headlineText.length > 16 ? 42 : 50;
  ctx.font = `800 ${headlinePx}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
  const titleLines = wrapCjkText(ctx, headlineText, W - 192, 2);
  let y = 186;
  for (const line of titleLines) {
    ctx.fillText(line, 96, y);
    y += headlinePx + 14;
  }

  // Result badge pill
  y += 14;
  drawRoundedRect(ctx, 96, y, W - 192, 74, 18);
  ctx.fillStyle = resultBg;
  ctx.fill();
  ctx.fillStyle = resultInk;
  ctx.font = '800 32px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(resultLabel, 128, y + 38);

  // Game + Engine badges
  y += 102;
  ctx.textBaseline = 'top';
  drawRoundedRect(ctx, 96, y, 428, 66, 16);
  ctx.fillStyle = p.panel;
  ctx.fill();
  ctx.fillStyle = p.head;
  ctx.font = '700 26px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText(gameBadge, 122, y + 18);

  drawRoundedRect(ctx, 544, y, 440, 66, 16);
  ctx.fillStyle = p.panel;
  ctx.fill();
  ctx.fillStyle = p.accent;
  ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText(engineLabel, 570, y + 19);

  // 4 Key Telemetry Tiles (2x2)
  y += 96;
  const eloVal = state.authenticated ? String(getEloNumber(state.elo)) : '游客预览';
  let eloSub = state.authenticated ? '已计入官方人机 Elo 榜' : '登录可同步官方 Elo';
  if (rec?.elo_update?.ranked && rec.elo_update.overall) {
    const d = rec.elo_update.overall.delta;
    eloSub = `本局变动 ${d >= 0 ? '+' : ''}${d} Elo`;
  } else if (rec?.elo_update?.preview_only && typeof rec.elo_update.preview_delta === 'number') {
    const d = rec.elo_update.preview_delta;
    eloSub = `游客预估 ${d >= 0 ? '+' : ''}${d} Elo`;
  }

  const avgLat = logs.length
    ? Math.round(logs.reduce((acc, item) => acc + Number(item.latency_ms || 0), 0) / logs.length)
    : 0;

  const tiles = [
    { k: '人类战力 Elo', v: eloVal, sub: eloSub },
    { k: '核心战况指标', v: getGameMetricSummary(state.activeGame, rec), sub: `共交锋 ${logs.length} 回合` },
    { k: '对手模型 / 擂主', v: opponent.slice(0, 16), sub: rec?.provider_mode === 'official' ? '官方托管计费通道' : 'BYOK 零平台费通道' },
    { k: 'AI 平均响应', v: `${avgLat} ms`, sub: `引擎 · ${formatBackendLabelZh(backend, rec?.provider_mode)}` },
  ];

  const tileW = (W - 192 - 24) / 2;
  const tileH = 152;
  tiles.forEach((tile, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const tx = 96 + col * (tileW + 24);
    const ty = y + row * (tileH + 22);
    drawRoundedRect(ctx, tx, ty, tileW, tileH, 20);
    ctx.fillStyle = p.panel;
    ctx.fill();

    ctx.fillStyle = p.muted;
    ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(tile.k, tx + 26, ty + 24);

    ctx.fillStyle = p.head;
    ctx.font = '800 32px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    const vText = wrapCjkText(ctx, tile.v, tileW - 52, 1)[0] || tile.v;
    ctx.fillText(vText, tx + 26, ty + 62);

    ctx.fillStyle = p.muted;
    ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    const subText = wrapCjkText(ctx, tile.sub, tileW - 52, 1)[0] || tile.sub;
    ctx.fillText(subText, tx + 26, ty + 108);
  });

  // Funniest / Highlight AI Inner OS Quote Box
  y += tileH * 2 + 54;
  const quoteH = 290;
  drawRoundedRect(ctx, 96, y, W - 192, quoteH, 24);
  ctx.fillStyle = p.panel;
  ctx.fill();

  // Left vertical quote bar
  drawRoundedRect(ctx, 122, y + 32, 8, quoteH - 64, 4);
  ctx.fillStyle = p.accent;
  ctx.fill();

  ctx.fillStyle = p.amber;
  ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText('🧠 本局高能 AI 内心 OS 实录', 154, y + 30);

  const quote = pickFunniestInnerOs(logs);
  ctx.fillStyle = p.head;
  ctx.font = '600 31px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  const quoteLines = wrapCjkText(ctx, quote, W - 292, 4);
  let qy = y + 84;
  for (const ql of quoteLines) {
    ctx.fillText(ql, 154, qy);
    qy += 48;
  }

  // Footer hairline & provenance stamp
  const fy = H - 142;
  ctx.fillStyle = p.divider;
  ctx.fillRect(96, fy - 24, W - 192, 2);

  ctx.fillStyle = p.muted;
  ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.textAlign = 'left';
  const shortId = rec?.match?.id ? String(rec.match.id).slice(0, 8) : 'preview';
  ctx.fillText(`Match #${shortId} · schema: motionarena.pve_replay.v1`, 96, fy);
  ctx.textAlign = 'right';
  ctx.fillText('MotionArena 人机对战台', W - 96, fy);
}

function openBattleCardModal() {
  state.lastFocusedBeforeModal = document.activeElement;
  $('battleCardStatus').textContent = '高清 1080×1350 战报图已就绪，点击下方即可保存 PNG。';
  $('battleCardModalBackdrop').hidden = false;
  renderBattleCardCanvas();
  $('downloadBattleCardBtn').focus();
}

function closeBattleCardModal() {
  $('battleCardModalBackdrop').hidden = true;
  if (state.lastFocusedBeforeModal && typeof state.lastFocusedBeforeModal.focus === 'function') {
    state.lastFocusedBeforeModal.focus();
  }
}

function downloadBattleCardPng() {
  renderBattleCardCanvas();
  const canvas = $('battleCardCanvas');
  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `motionarena-battle-card-${state.activeGame}-${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  $('battleCardStatus').textContent = '✅ 已触发 1080×1350 高清 PNG 战报图下载！';
}

/* ───────────────────────── Auth Modal & Wallet Actions ───────────────────────── */
function setAuthModalMode(mode) {
  state.authModalMode = mode;
  const isReg = mode === 'register';
  $('authTabRegister').setAttribute('aria-selected', String(isReg));
  $('authTabLogin').setAttribute('aria-selected', String(!isReg));
  $('authDisplayNameGroup').hidden = !isReg;
  $('authPassword').setAttribute('autocomplete', isReg ? 'new-password' : 'current-password');
  $('authSubmitBtn').textContent = isReg ? '注册并领取 100 点官方额度' : '立即登录';
  $('authErrorBox').hidden = true;
}

function openAuthModal(mode = 'register', customNote = '') {
  state.lastFocusedBeforeModal = document.activeElement;
  setAuthModalMode(mode);
  $('authSubmitHint').textContent = customNote || '账号密码经 scrypt 加盐哈希保存，会话采用 HttpOnly Cookie。';
  $('authModalBackdrop').hidden = false;
  $('authUsername').focus();
}

function closeAuthModal() {
  $('authModalBackdrop').hidden = true;
  if (state.lastFocusedBeforeModal && typeof state.lastFocusedBeforeModal.focus === 'function') {
    state.lastFocusedBeforeModal.focus();
  }
}

function trapFocusInDialog(e, dialogEl) {
  const focusables = [...dialogEl.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]')]
    .filter((el) => !el.closest('[hidden]'));
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

function handleGlobalKeydown(e) {
  if (!$('battleCardModalBackdrop').hidden) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeBattleCardModal();
      return;
    }
    if (e.key === 'Tab') {
      trapFocusInDialog(e, $('battleCardModalDialog'));
    }
    return;
  }
  if (!$('authModalBackdrop').hidden) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeAuthModal();
      return;
    }
    if (e.key === 'Tab') {
      trapFocusInDialog(e, $('authModalDialog'));
    }
  }
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const errBox = $('authErrorBox');
  errBox.hidden = true;

  const username = ($('authUsername').value || '').trim();
  const password = $('authPassword').value || '';
  const displayName = ($('authDisplayName').value || '').trim();

  if (username.length < 3) {
    errBox.textContent = '用户名至少需要 3 个字符。';
    errBox.hidden = false;
    $('authUsername').focus();
    return;
  }
  if (password.length < 6) {
    errBox.textContent = '密码至少需要 6 个字符。';
    errBox.hidden = false;
    $('authPassword').focus();
    return;
  }

  const endpoint = state.authModalMode === 'register' ? '/api/auth/register' : '/api/auth/login';
  const payload = state.authModalMode === 'register'
    ? { username, password, display_name: displayName || username }
    : { username, password };

  const submitBtn = $('authSubmitBtn');
  submitBtn.disabled = true;
  $('authSubmitHint').textContent = '正在验证身份…';

  const res = await apiFetch(endpoint, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  submitBtn.disabled = false;

  if (!res.ok) {
    const err = extractError(res.data, '认证失败，请检查用户名与密码。');
    errBox.textContent = err.message;
    errBox.hidden = false;
    $('authSubmitHint').textContent = '请修正后重试，已输入的用户名已保留。';
    return;
  }

  $('authPassword').value = '';
  closeAuthModal();
  await Promise.all([refreshMeAndWallet(), refreshFighters(), refreshLeaderboard(), refreshPublicFighters()]);
  const bal = getWalletBalance(state.wallet);
  setReceipt('official', `🪙 登录成功！欢迎 ${state.user?.display_name || username}，当前官方余额 ${bal} 点，可畅玩全系托管模型（含 Live Magpie）。`);
}

async function handleLogout() {
  await apiFetch('/api/auth/logout', { method: 'POST' });
  state.authenticated = false;
  state.user = null;
  state.wallet = null;
  state.elo = null;
  state.ledger = [];
  state.fighters = [];
  renderAccountStrip();
  renderOfficialModels();
  renderCustomFighters();
  renderLedger();
  setReceipt('byok', '已退出登录，当前为游客模式（BYOK 通道与公开擂台踢馆仍可免登零费开战）。');
}

async function handleTopupDemo() {
  if (!state.authenticated) {
    openAuthModal('register');
    return;
  }
  const res = await apiFetch('/api/wallet/topup-demo', {
    method: 'POST',
    body: JSON.stringify({ amount: 100 }),
  });
  if (!res.ok) {
    const err = extractError(res.data, '体验充值失败');
    setReceipt('error', `体验充值失败：${err.message}`);
    return;
  }
  await refreshMeAndWallet();
  const added = res.data?.added_credits ?? 100;
  const bal = getWalletBalance(state.wallet);
  setReceipt('official', `🪙 沙盒体验充值成功（sandbox_demo）+${added} 点 · 当前官方余额 ${bal} 点。`);
}

/* ───────────────────────── Canvas ResizeObservers (Sync Redraw) ───────────────────────── */
function setupCanvasObservers() {
  if (typeof ResizeObserver === 'undefined') return;
  const blizWrap = $('blizzardCanvasWrap');
  if (blizWrap) {
    const ro = new ResizeObserver(() => {
      if (state.activeGame === 'pve_blizzard') {
        drawBlizzardCanvas();
      }
    });
    ro.observe(blizWrap);
  }
  const cardCanvas = $('battleCardCanvas');
  if (cardCanvas) {
    const roCard = new ResizeObserver(() => {
      if (!$('battleCardModalBackdrop').hidden) {
        renderBattleCardCanvas();
      }
    });
    roCard.observe(cardCanvas);
  }
}

/* ───────────────────────── Bootstrap & Events ───────────────────────── */
function bindEvents() {
  $('themeToggleBtn').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });

  // Auth modal
  $('openAuthModalBtn').addEventListener('click', () => openAuthModal('register'));
  $('noticeLoginBtn').addEventListener('click', () => openAuthModal('register'));
  $('noticeSwitchByokBtn').addEventListener('click', switchToByokOffline);
  $('closeAuthModalBtn').addEventListener('click', closeAuthModal);
  $('authModalBackdrop').addEventListener('click', (e) => {
    if (e.target === $('authModalBackdrop')) closeAuthModal();
  });
  $('authTabRegister').addEventListener('click', () => setAuthModalMode('register'));
  $('authTabLogin').addEventListener('click', () => setAuthModalMode('login'));
  $('authForm').addEventListener('submit', handleAuthSubmit);

  // Battle card modal
  $('openBattleCardBtn').addEventListener('click', openBattleCardModal);
  $('exportJsonlBtn').addEventListener('click', handleExportJsonl);
  $('closeBattleCardModalBtn').addEventListener('click', closeBattleCardModal);
  $('cancelBattleCardBtn').addEventListener('click', closeBattleCardModal);
  $('downloadBattleCardBtn').addEventListener('click', downloadBattleCardPng);
  $('battleCardModalBackdrop').addEventListener('click', (e) => {
    if (e.target === $('battleCardModalBackdrop')) closeBattleCardModal();
  });
  for (const btn of [$('cardThemeDarkBtn'), $('cardThemeLightBtn')]) {
    btn.addEventListener('click', () => {
      state.battleCardTheme = btn.dataset.cardTheme;
      $('cardThemeDarkBtn').setAttribute('aria-selected', String(state.battleCardTheme === 'dark'));
      $('cardThemeLightBtn').setAttribute('aria-selected', String(state.battleCardTheme === 'light'));
      renderBattleCardCanvas();
    });
  }

  document.addEventListener('keydown', handleGlobalKeydown);

  $('logoutBtn').addEventListener('click', handleLogout);
  $('topupDemoBtn').addEventListener('click', handleTopupDemo);

  // Official Magpie Live / Sandbox toggle
  for (const btn of [$('engineLiveBtn'), $('engineSandboxBtn')]) {
    btn.addEventListener('click', () => {
      state.officialEngineMode = btn.dataset.engineMode;
      renderMagpieEnginePanel();
      const label = state.officialEngineMode === 'live' ? '⚡ 真实大模型推理 (Live Magpie)' : '🧪 极速本地演示 (Sandbox)';
      setReceipt(state.officialEngineMode === 'live' ? 'live' : 'official', `官方托管引擎已切换为：${label}。`);
    });
  }

  // Track tabs
  $('tabOfficial').addEventListener('click', () => {
    state.providerMode = 'official';
    renderTrackTabs();
    renderOfficialModels();
  });
  $('tabByok').addEventListener('click', () => {
    state.providerMode = 'byok';
    renderTrackTabs();
    setReceipt('byok', '🔑 BYOK 自定义通道已激活 · 免登直连 · 平台费 ¥0 · API Key 仅存当前浏览器内存。');
  });

  // Right rail tabs (Telemetry vs Community AI Arena)
  $('rightTabTelemetry').addEventListener('click', () => {
    state.rightTab = 'telemetry';
    renderRightTabs();
  });
  $('rightTabCommunity').addEventListener('click', () => {
    state.rightTab = 'community';
    renderRightTabs();
    refreshPublicFighters();
  });

  for (const btn of $('byokPresetStrip').querySelectorAll('.preset-btn')) {
    btn.addEventListener('click', () => applyByokPreset(btn.dataset.preset));
  }

  $('byokApiKey').addEventListener('input', (e) => {
    ramOnlyByokApiKey = e.target.value;
  });
  $('byokBaseUrl').addEventListener('input', renderActiveOpponentSummary);
  $('byokModelId').addEventListener('input', renderActiveOpponentSummary);
  $('fighterName').addEventListener('input', renderActiveOpponentSummary);
  $('byokForm').addEventListener('submit', handleSaveFighter);

  // 6 Game tabs
  for (const btn of document.querySelectorAll('.game-tab')) {
    btn.addEventListener('click', () => {
      state.activeGame = btn.dataset.game;
      state.blizzardShoveOpen = false;
      renderGameTabs();
    });
  }

  $('startMatchBtn').addEventListener('click', () => startMatch(state.activeGame));
  $('gtCooperateBtn').addEventListener('click', () => handleGameTheoryChoice('cooperate'));
  $('gtDefectBtn').addEventListener('click', () => handleGameTheoryChoice('defect'));

  $('debateForm').addEventListener('submit', handleDebateSubmit);
  $('debateInput').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      $('debateForm').requestSubmit();
    }
  });
  for (const chip of document.querySelectorAll('[data-debate-chip]')) {
    chip.addEventListener('click', () => {
      $('debateInput').value = chip.dataset.debateChip || '';
      $('debateInput').focus();
    });
  }

  // Xmas Gift Keep button
  $('xmasKeepBtn').addEventListener('click', () => {
    handleXmasAction({ action: 'keep' }, '保留当前礼盒');
  });

  // Blizzard actions + interactive canvas click-to-shove
  $('blizHugBtn').addEventListener('click', () => {
    state.blizzardShoveOpen = false;
    handleBlizzardAction({ action: 'hug_fire' }, '稳健烤火');
  });
  $('blizTruceBtn').addEventListener('click', () => {
    state.blizzardShoveOpen = false;
    handleBlizzardAction({ action: 'truce' }, '发起和平结盟');
  });
  $('blizShoveToggleBtn').addEventListener('click', () => {
    state.blizzardShoveOpen = !state.blizzardShoveOpen;
    renderBlizzardStage();
  });
  $('blizzardCanvas').addEventListener('click', (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = state.blizzardNodeHitboxes.find((n) => !n.isHuman && n.alive && Math.hypot(n.x - x, n.y - y) <= n.r);
    if (hit && !state.inFlight && !isMatchFinished(state.matches.pve_blizzard)) {
      state.blizzardShoveOpen = false;
      handleBlizzardAction({ action: 'shove', target_seat: hit.id }, `推 ${hit.name} 出安全圈`);
    }
  });
}

async function init() {
  configureBridgeLinks();
  const initialGame = new URLSearchParams(window.location.search).get('game');
  if (initialGame && GAME_META[initialGame]) {
    state.activeGame = initialGame;
  }
  applyTheme('light');
  bindEvents();
  setupCanvasObservers();
  renderAccountStrip();
  renderMagpieEnginePanel();
  renderTrackTabs();
  renderRightTabs();
  renderOfficialModels();
  renderCustomFighters();
  renderPublicFighters();
  renderGameTabs();
  renderLedger();

  // Parallel hydration from pve-platform/server.mjs (same-origin or 8788->3860 bridge)
  await Promise.all([
    refreshHealth(),
    refreshModels(),
    refreshMeAndWallet().then(() => refreshFighters()),
    refreshPublicFighters(),
    refreshLeaderboard(),
  ]);
}

init();
