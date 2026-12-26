#!/usr/bin/env node
/**
 * MotionArena Human-vs-LLM Arena Platform — Zero-Dependency Node.js 24 Backend Gateway
 *
 * Dual-Track Architecture:
 *   - Track 1 (Official Managed Quota): Login required (401) + atomic 3-phase double-entry
 *     quota hold -> inference -> settle / auto-refund (402 on low balance, 502 on upstream failure).
 *   - Track 2 (BYOK / Custom Subscription): Guest allowed without login, 0 platform credits,
 *     user API key arrives ONLY via per-request `X-User-API-Key` header and is strictly
 *     scrubbed from all logs, DB writes, and responses.
 *
 * Canonical schema: ./schema.sql (SQLite WAL via built-in `node:sqlite`)
 */

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createTop8Routes as createTop8CoreRoutes } from '../top8/core/routes.mjs';
import { createTop8Routes as createTop8RadarRoutes } from '../top8/radar/routes.mjs';
import { createTop8Routes as createTop8FunnelRoutes } from '../top8/funnel/routes.mjs';
import { createTop8Routes as createTop8MediaRoutes } from '../top8/media/routes.mjs';
import { createV3Routes as createV3NodeArenaRoutes } from '../upgrade-v3/s2-node-kernels/routes.mjs';
import { createV3Routes as createV3PveRoutes } from '../upgrade-v3/s3-pve-ledger-ghost/routes.mjs';
import { createV3Routes as createV3BenchRoutes } from '../upgrade-v3/s4-bench-harness/routes.mjs';
import { createV3Routes as createV3MediaRoutes } from '../upgrade-v3/s5-replay2video/routes.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

const DEFAULT_DATA_DIR = '<LOCAL_BUILD_ARTIFACT>';
const DEFAULT_PORT = 3860;
const DEFAULT_MAGPIE_UPSTREAM_URL = 'http://127.0.0.1:3425/v1';
const SESSION_COOKIE_NAME = 'ma_pve_sid';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const STARTER_CREDITS = 100;
const MAX_BODY_BYTES = 128 * 1024;
const MAX_UPSTREAM_BYTES = 131_072;
const UPSTREAM_TIMEOUT_MS = Number(process.env.PVE_UPSTREAM_TIMEOUT_MS || 35_000);
const MAGPIE_PROBE_TIMEOUT_MS = 2_500;
const MAGPIE_PROBE_CACHE_TTL_MS = 10_000;

export const MAGPIE_MODEL_MAP = Object.freeze({
  'Qwen4-Max': 'auto/qwen4-max',
  'Qwen4-35B': 'auto/qwen4-35b-a3b',
  'DeepSeek-V4.1-Flash': 'auto/deepseek-v4.1-flash',
  'DeepSeek-V4-Pro': 'auto/deepseek-v4-pro',
  'GLM-5.4': 'auto/glm-5.4',
});

const ALLOWED_CORS_ORIGINS = new Set([
  'http://127.0.0.1:8788',
  'http://localhost:8788',
  'http://127.0.0.1:3860',
  'http://localhost:3860',
]);

const VALID_GAMES = new Set([
  'pve_gomoku',
  'pve_gametheory',
  'pve_debate',
  'pve_xmas_gift',
  'pve_blizzard',
  'pve_magic_tower',
]);
const VALID_LEADERBOARD_GAMES = new Set([
  'overall',
  'pve_gomoku',
  'pve_gametheory',
  'pve_debate',
  'pve_xmas_gift',
  'pve_blizzard',
  'pve_magic_tower',
]);
const VALID_FIGHTER_SCOPES = new Set([
  'all',
  'pve_gomoku',
  'pve_gametheory',
  'pve_debate',
  'pve_xmas_gift',
  'pve_blizzard',
  'pve_magic_tower',
]);
const VALID_PROVIDER_MODES = new Set(['official', 'byok']);
const VALID_ENGINE_MODES = new Set(['auto', 'live', 'sandbox']);

const SEED_COMMUNITY_USER_ID = 'usr_community_arena';
const SEED_PUBLIC_FIGHTERS = [
  {
    id: 'fgt_seed_debate_king',
    name: '毒舌辩手·奇葩王',
    tagline: '三回合拆穿情怀滤镜，专治一切逻辑松动',
    game_scope: 'pve_debate',
    persona_prompt: '你是毒舌犀利的奇葩说冠军辩手，擅长用归谬法、反问与现实成本拆台，每轮输出必有金句爆点，绝不留情面。',
    provider_mode: 'official',
    model_id: 'Qwen4-Max',
    temperature: 0.55,
    elo_rating: 1460,
    matches_played: 18,
    wins: 12,
    losses: 5,
    draws: 1,
    share_slug: 'f_seed_debate_king',
  },
  {
    id: 'fgt_seed_xmas_thief',
    name: '年假猎手·偷礼老六',
    tagline: '盯死 10 天带薪年假，谁拆 SSR 我抢谁',
    game_scope: 'pve_xmas_gift',
    persona_prompt: '你是老谋深算的圣诞偷礼老六，绝不满足于咖啡和画饼书，专挑高价值 SSR 礼盒在锁定前截胡，内心戏极度戏精。',
    provider_mode: 'official',
    model_id: 'DeepSeek-V4.1-Flash',
    temperature: 0.45,
    elo_rating: 1410,
    matches_played: 15,
    wins: 10,
    losses: 4,
    draws: 1,
    share_slug: 'f_seed_xmas_thief',
  },
  {
    id: 'fgt_seed_tower_master',
    name: '算血精密机·魔塔宗师',
    tagline: '零废步动态规划算血，1 点血都要抠到极致',
    game_scope: 'pve_magic_tower',
    persona_prompt: '你是魔塔极限算血宗师，严格按攻防临界值与伤害公式规划 3 层最优清怪路线，每步必报精准掉血收益。',
    provider_mode: 'official',
    model_id: 'DeepSeek-V4-Pro',
    temperature: 0.2,
    elo_rating: 1510,
    matches_played: 20,
    wins: 15,
    losses: 4,
    draws: 1,
    share_slug: 'f_seed_tower_master',
  },
  {
    id: 'fgt_seed_blizzard_fox',
    name: '笑面虎·篝火背刺王',
    tagline: '嘴上喊和平结盟，缩圈瞬间一把推人出圈',
    game_scope: 'pve_blizzard',
    persona_prompt: '你是暴风雪篝火旁的笑面虎，前期热情结盟蹭体温，一旦缩圈逼近立刻精准背刺最高体温对手。',
    provider_mode: 'official',
    model_id: 'GLM-5.4',
    temperature: 0.5,
    elo_rating: 1435,
    matches_played: 16,
    wins: 11,
    losses: 4,
    draws: 1,
    share_slug: 'f_seed_blizzard_fox',
  },
];

const XMAS_GIFTS_CATALOG = [
  { gift_id: 'vacation',   emoji: '🏝️', title: '10天带薪年假',         value: 98, tier: 'SSR' },
  { gift_id: 'gpu_pack',   emoji: '💻', title: '顶配算力显卡大礼包',     value: 92, tier: 'SSR' },
  { gift_id: 'red_packet', emoji: '🧧', title: '8888元现金红包',        value: 86, tier: 'SR' },
  { gift_id: 'coffee_box', emoji: '☕', title: '精品咖啡礼盒',           value: 55, tier: 'R' },
  { gift_id: 'boss_pie',   emoji: '📖', title: '老板亲笔画饼书',         value: 18, tier: 'N' },
  { gift_id: 'overtime',   emoji: '💀', title: '空盒+连加3天班体验券',   value: 5,  tier: 'CURSE' },
];

const BLIZZARD_SCHEDULE = [
  { round: 1, safe_radius: 55, ambient_temp: -8,  cold_drain: 6 },
  { round: 2, safe_radius: 46, ambient_temp: -16, cold_drain: 9 },
  { round: 3, safe_radius: 37, ambient_temp: -25, cold_drain: 12 },
  { round: 4, safe_radius: 28, ambient_temp: -35, cold_drain: 15 },
  { round: 5, safe_radius: 20, ambient_temp: -45, cold_drain: 18 },
  { round: 6, safe_radius: 12, ambient_temp: -55, cold_drain: 22 },
];

const MAGIC_TOWER_ENCOUNTER_DEFS = [
  {
    action: 'take_sword',
    floor: '1F',
    name: '取铁剑',
    kind: 'pickup',
    requires: [],
    requires_key: 0,
    monster: null,
    reward: { atk: 7 },
    reward_label: 'ATK +7',
  },
  {
    action: 'take_key',
    floor: '1F',
    name: '拿钥匙',
    kind: 'pickup',
    requires: [],
    requires_key: 0,
    monster: null,
    reward: { yellow_keys: 1, atk: 1 },
    reward_label: '黄钥匙 +1, ATK +1',
  },
  {
    action: 'drink_potion',
    floor: '1F',
    name: '喝红药',
    kind: 'pickup',
    requires: [],
    requires_key: 0,
    monster: null,
    reward: { hp: 180 },
    reward_label: 'HP +180',
  },
  {
    action: 'fight_slime',
    floor: '1F',
    name: '打史莱姆',
    kind: 'monster',
    requires: [],
    requires_key: 0,
    monster: { hp: 55, atk: 22, def: 6 },
    reward: { atk: 3, def: 1 },
    reward_label: 'ATK +3, DEF +1',
  },
  {
    action: 'open_yellow_door',
    floor: '2F',
    name: '开黄门',
    kind: 'door',
    requires: [],
    requires_key: 1,
    monster: null,
    reward: { yellow_keys: -1, hp: 40 },
    reward_label: '消耗 1 黄钥匙 · 解锁铁盾与魔王 · HP +40',
  },
  {
    action: 'take_shield',
    floor: '2F',
    name: '取铁盾',
    kind: 'pickup',
    requires: ['open_yellow_door'],
    requires_key: 0,
    monster: null,
    reward: { def: 7 },
    reward_label: 'DEF +7',
  },
  {
    action: 'fight_bat',
    floor: '2F',
    name: '打蝙蝠',
    kind: 'monster',
    requires: [],
    requires_key: 0,
    monster: { hp: 90, atk: 28, def: 10 },
    reward: { def: 3 },
    reward_label: 'DEF +3',
  },
  {
    action: 'fight_skeleton',
    floor: '2F',
    name: '打骷髅',
    kind: 'monster',
    requires: [],
    requires_key: 0,
    monster: { hp: 115, atk: 34, def: 14 },
    reward: { atk: 6, def: 3 },
    reward_label: 'ATK +6, DEF +3',
  },
  {
    action: 'fight_boss_3f',
    floor: '3F',
    name: '决战 3F 魔王',
    kind: 'boss',
    requires: ['open_yellow_door'],
    requires_key: 0,
    monster: { hp: 220, atk: 42, def: 18 },
    reward: { clear: true },
    reward_label: '击败魔王通关！',
  },
];

const MAGIC_TOWER_ACTION_SET = new Set(MAGIC_TOWER_ENCOUNTER_DEFS.map((d) => d.action));

const MODEL_DESCRIPTIONS_ZH = {
  free_demo: '官方沙盒试玩 · 免登 0 点体验全套玩法与内心 OS',
  'Qwen4-35B': '高性价比官方托管模型 · 响应快，适合日常博弈冲分',
  'DeepSeek-V4.1-Flash': '轻快推理官方托管模型 · 擅长快节奏战术与博弈反制',
  'Qwen4-Max': '官方旗舰主力模型 · 深度规划与高强度辩论输出',
  'DeepSeek-V4-Pro': '官方旗舰深度推理模型 · 强算力连珠与心理博弈',
  'GLM-5.4': '官方旗舰综合模型 · 风格鲜明、节奏敏锐的拟人化对手',
};

const BYOK_PRESETS = [
  {
    id: 'openrouter',
    label: 'OpenRouter',
    base_url: 'https://openrouter.ai/api/v1',
    default_model: 'google/gemma-4-31b-it:free',
    requires_key: true,
    note: '支持大量 :free 免费模型与全网主流模型',
  },
  {
    id: 'dashscope',
    label: '阿里云百炼',
    base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    default_model: 'qwen-max',
    requires_key: true,
    note: 'OpenAI 兼容接口，直连你自己的百炼额度',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek 官方',
    base_url: 'https://api.deepseek.com/v1',
    default_model: 'deepseek-chat',
    requires_key: true,
    note: '使用自有 DeepSeek API Key，0 平台抽成',
  },
  {
    id: 'ollama',
    label: '本地 Ollama',
    base_url: 'http://127.0.0.1:11434/v1',
    default_model: 'qwen3:8b',
    requires_key: false,
    note: '直连本机 Ollama / LM Studio，完全免费离线运行',
  },
  {
    id: 'offline_demo',
    label: '离线试玩',
    base_url: 'demo://offline',
    default_model: 'byok-local-demo',
    requires_key: false,
    note: '无需 API Key，内置本地战术对手立即可玩（0 平台费）',
  },
];

const DEBATE_TOPICS = [
  {
    topic: 'AI 伴侣越来越懂人类，人类还应该坚持找真人谈恋爱吗？',
    human_stance: '正方：真人亲密关系的不可替代性，恰恰来自脆弱与共同成长',
    ai_stance: '反方：AI 伴侣提供低内耗高共情的情绪价值，是更理性的现代选择',
  },
  {
    topic: '如果一键接入脑机接口就能拥有顶尖专家知识，你愿意立刻接入吗？',
    human_stance: '正方：人类探索过程与独立思考才是自我边界，不该外包大脑',
    ai_stance: '反方：拒绝知识平权是怀旧傲慢，脑机融合才是文明跃迁捷径',
  },
  {
    topic: '竞技游戏里被 AI 彻底碾压后，应该限制 AI 实力还是让人类继续卷？',
    human_stance: '正方：游戏乐趣在于势均力敌，适度分层匹配才能留住人类创造力',
    ai_stance: '反方：只有面对最强对手，人类棋手和玩家才会突破固有天花板',
  },
];

const STATIC_MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const BLOCKED_STATIC_EXTS = new Set([
  '.mjs',
  '.cjs',
  '.sql',
  '.db',
  '.sqlite',
  '.sqlite3',
  '.env',
  '.toml',
  '.py',
]);

const TIER2_CHALLENGE_TTL_MS = 15 * 60 * 1000;
const TIER2_TTL_SKEW_MS = 5_000;
const TIER2_MAX_DEV_RUNS = 500;
const TIER2_MAX_NONCES = 10_000;
const TIER2_MAX_ACTION_TAPE_LEN = 2_000;

const TIER2_PRIVACY_PATTERNS = [
  { name: '/Users/', re: /\/Users\// },
  { name: '/Volumes/', re: /\/Volumes\// },
  { name: 'harzva', re: /harzva/i },
  { name: 'acct-primary', re: /acct-primary/i },
  { name: 'sk-', re: /(?:^|[^A-Za-z0-9])sk-[A-Za-z0-9_-]+/ },
  { name: 'AIza', re: /AIza[A-Za-z0-9_-]*/ },
  { name: 'Bearer ', re: /Bearer\s+/i },
];

function loadHeadlessVerifiableGames(suitePath) {
  const map = new Map();
  try {
    const raw = fs.readFileSync(suitePath, 'utf8');
    const parsed = JSON.parse(raw);
    const allEntries = [
      ...(Array.isArray(parsed?.games) ? parsed.games : []),
      ...(Array.isArray(parsed?.extension_pool) ? parsed.extension_pool : []),
    ];
    for (const g of allEntries) {
      if (g && g.headless_verifiable === true && typeof g.id === 'string' && g.id.trim()) {
        map.set(g.id.trim(), typeof g.rule_semver === 'string' && g.rule_semver.trim() ? g.rule_semver.trim() : '1.0.0');
      }
    }
  } catch {
    // Fail closed with empty allowlist if benchmark suite is unreadable
  }
  return map;
}

function signTier2Challenge(payload, secret) {
  const canonical = [
    payload.game_id,
    payload.rule_semver,
    String(payload.seed),
    payload.nonce,
    String(payload.issued_at),
    String(payload.expires_at),
    payload.tier,
  ].join('|');
  return crypto.createHmac('sha256', secret).update(canonical).digest('hex');
}

function verifyTier2ChallengeSignature(payload, signature, secret) {
  if (typeof signature !== 'string' || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = signTier2Challenge(payload, secret);
  const a = Buffer.from(signature.toLowerCase(), 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function hasTier0Escalation(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (Array.isArray(obj)) {
    return obj.some((item) => hasTier0Escalation(item));
  }
  if (Object.prototype.hasOwnProperty.call(obj, 'tier') && obj.tier !== undefined && obj.tier !== null) {
    const t = obj.tier;
    if (t === 0 || t === '0') return true;
    const tStr = String(t).trim().toLowerCase();
    if (tStr === 'tier0' || tStr === 'tier-0' || tStr === 'tier0_official' || tStr === 'official' || /tier[-_ ]?0/.test(tStr)) {
      return true;
    }
  }
  if (Object.prototype.hasOwnProperty.call(obj, 'target_tier') && obj.target_tier !== undefined && obj.target_tier !== null && obj.target_tier !== '') {
    if (String(obj.target_tier).trim() !== 'tier2_community') return true;
  }
  if (obj.promote_to_tier0 === true || obj.promote_to_tier0 === 1 || obj.promote_to_tier0 === 'true') {
    return true;
  }
  if (obj.official === true || obj.official === 1 || obj.official === 'true') {
    return true;
  }
  if (obj.verified_official === true || obj.verified_official === 1 || obj.verified_official === 'true') {
    return true;
  }
  if (Object.prototype.hasOwnProperty.call(obj, 'tier0_override') && obj.tier0_override !== undefined && obj.tier0_override !== null && obj.tier0_override !== false && obj.tier0_override !== '') {
    return true;
  }
  return false;
}

function containsPrivacyLeak(rawText) {
  for (const pat of TIER2_PRIVACY_PATTERNS) {
    if (pat.re.test(rawText)) return pat.name;
  }
  return null;
}

// =============================================================================
// Security Helpers: Secret Redaction, Password Scrypt, Signed Cookies, SSRF
// =============================================================================

export function redactSecrets(input) {
  if (input == null) return input;
  if (typeof input === 'string') {
    return input
      .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
      .replace(/\b(sk|gsk|or|rk|pk|ak)-[A-Za-z0-9_-]{8,}\b/gi, '[REDACTED_KEY]')
      .replace(/\bAIza[A-Za-z0-9_-]{12,}\b/g, '[REDACTED_KEY]')
      .replace(/(x-user-api-key|api[_-]?key|authorization|password|cookie)\s*[:=]\s*["']?[^\s"',;}]+["']?/gi, '$1=[REDACTED]');
  }
  if (Array.isArray(input)) {
    return input.map((v) => redactSecrets(v));
  }
  if (typeof input === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      if (/^(x-user-api-key|authorization|cookie|password|password_hash|api_?key|secret|token)$/i.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSecrets(v);
      }
    }
    return out;
  }
  return input;
}

export function redactBaseUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed === 'demo://offline') return trimmed === 'demo://offline' ? 'demo://offline' : '';
  try {
    const u = new URL(trimmed);
    u.username = '';
    u.password = '';
    u.search = '';
    u.hash = '';
    return u.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function isBlockedHost(hostname, allowLocalByok) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  // Always block cloud metadata & link-local addresses
  if (
    host === '169.254.169.254' ||
    host === '100.100.100.200' ||
    host === 'metadata.google.internal' ||
    host === 'fd00:ec2::254' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host.startsWith('169.254.') ||
    host.startsWith('fe80:')
  ) {
    return true;
  }
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.startsWith('127.');
  if (isLoopback) {
    return !allowLocalByok;
  }
  // Block RFC1918 private LANs unless explicitly allowed via local BYOK toggle
  const isPrivateLan =
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.startsWith('fc') ||
    host.startsWith('fd');
  if (isPrivateLan && !allowLocalByok) {
    return true;
  }
  return false;
}

export function validateOutboundBaseUrl(rawUrl, allowLocalByok = true) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed === 'demo://offline') {
    return { ok: true, mode: 'offline', normalized: 'demo://offline' };
  }
  let u;
  try {
    u = new URL(trimmed);
  } catch {
    return { ok: false, message: 'Base URL 格式无效，请填写有效的 https:// 地址或使用 demo://offline。' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    return { ok: false, message: 'Base URL 仅支持 https://（或本地 Ollama 的 http://127.0.0.1）及 demo://offline。' };
  }
  if (u.username || u.password) {
    return { ok: false, message: '请勿在 Base URL 中嵌入凭据，API Key 请仅通过 X-User-API-Key 请求头传递。' };
  }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isBlockedHost(host, allowLocalByok)) {
    return { ok: false, message: '目标 Base URL 主机被安全策略拦截（禁止访问元数据或未授权内网地址）。' };
  }
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.startsWith('127.');
  if (u.protocol === 'http:' && !isLoopback) {
    return { ok: false, message: '公网 BYOK 接口必须使用 https:// 加密连接（仅本机 Ollama/127.0.0.1 允许 http://）。' };
  }
  u.search = '';
  u.hash = '';
  return {
    ok: true,
    mode: 'live',
    isLoopback,
    normalized: u.toString().replace(/\/+$/, ''),
  };
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$16384$8$1$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !expectedHex) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password, salt, 64, { N, r, p });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function loadOrCreateSessionSecret(dataDir) {
  if (process.env.PVE_SESSION_SECRET && process.env.PVE_SESSION_SECRET.length >= 16) {
    return process.env.PVE_SESSION_SECRET;
  }
  const secretFile = path.join(dataDir, '.session_secret');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
  } catch {
    // regenerate below
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretFile, `${generated}\n`, { mode: 0o600 });
  return generated;
}

function signSessionToken(rawToken, secret) {
  const sig = crypto.createHmac('sha256', secret).update(rawToken).digest('hex').slice(0, 32);
  return `${rawToken}.${sig}`;
}

function verifySignedSessionCookie(cookieVal, secret) {
  const str = String(cookieVal || '');
  const dotIdx = str.indexOf('.');
  if (dotIdx <= 0) return null;
  const rawToken = str.slice(0, dotIdx);
  const sig = str.slice(dotIdx + 1);
  if (!/^[a-f0-9]{64}$/.test(rawToken) || !/^[a-f0-9]{32}$/.test(sig)) return null;
  const expected = crypto.createHmac('sha256', secret).update(rawToken).digest('hex').slice(0, 32);
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return rawToken;
}

function parseCookies(req) {
  const header = req.headers.cookie;
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function buildSetCookieHeader(value, req, maxAgeSeconds = SESSION_TTL_SECONDS) {
  const isSecure =
    process.env.PVE_COOKIE_SECURE === '1' ||
    req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

function sanitizeText(val, maxLen, allowNewlines = false) {
  let s = String(val ?? '');
  if (allowNewlines) {
    s = s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  } else {
    s = s.replace(/[\x00-\x1F\x7F]/g, ' ');
  }
  return s.trim().slice(0, maxLen);
}

// =============================================================================
// Simple In-Memory Sliding Window Rate Limiter
// =============================================================================

class RateLimiter {
  constructor() {
    this.buckets = new Map();
  }

  check(key, limit, windowMs) {
    const now = Date.now();
    const cutoff = now - windowMs;
    let arr = this.buckets.get(key);
    if (!arr) {
      arr = [];
      this.buckets.set(key, arr);
    }
    while (arr.length > 0 && arr[0] <= cutoff) {
      arr.shift();
    }
    if (arr.length >= limit) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((arr[0] + windowMs - now) / 1000)) };
    }
    arr.push(now);
    if (this.buckets.size > 5000) {
      for (const [k, v] of this.buckets.entries()) {
        if (v.length === 0 || v[v.length - 1] <= cutoff) this.buckets.delete(k);
      }
    }
    return { allowed: true, retryAfterSec: 0 };
  }
}

// =============================================================================
// Game Logic: 6 Playable Human-vs-LLM Games
//   1. pve_gomoku       (9x9 Five-in-a-Row)
//   2. pve_gametheory   (5-Round Prisoner's Dilemma)
//   3. pve_debate       (3-Round Qipashuo Debate)
//   4. pve_xmas_gift    (4-Seat Christmas Gift Steal Blind-Box Battle)
//   5. pve_blizzard     (4-Seat Shrinking-Ring Campfire Survival)
//   6. pve_magic_tower  (Seeded 3-Floor Deterministic Magic Tower HP Race)
// =============================================================================

function createSeededRng(seed) {
  let a = (Number(seed) >>> 0) || 1337;
  return function nextFloat() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle(items, rng) {
  const arr = items.map((x) => structuredClone(x));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeSeatId(raw, seats = []) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const up = s.toUpperCase();
  if (up === 'YOU' || s === '你' || up === 'HUMAN') return 'YOU';
  if (up === 'AI_BOSS' || up === 'BOSS') return 'AI_BOSS';
  if (up === 'AI_2' || up === 'AI2') return 'AI_2';
  if (up === 'AI_3' || up === 'AI3') return 'AI_3';
  const byName = seats.find((seat) => seat.name === s || seat.seat_id.toUpperCase() === up);
  return byName ? byName.seat_id : up;
}

export function calcMagicTowerDamage(runner, monster) {
  const netAtk = Math.max(1, Number(runner.atk) - Number(monster.def));
  const turns = Math.ceil(Number(monster.hp) / netAtk) - 1;
  const dmg = turns * Math.max(0, Number(monster.atk) - Number(runner.def));
  return { turns, dmg, lethal: dmg >= Number(runner.hp) };
}

function computeXmasLegalActions(state, seatId = 'YOU') {
  const seat = state.seats.find((s) => s.seat_id === seatId);
  const canOpenBoxes = state.boxes.filter((b) => !b.opened).map((b) => b.box_index);
  const canStealSeats = state.seats
    .filter((other) => {
      if (other.seat_id === seatId || other.gift_box_index == null) return false;
      const box = state.boxes[other.gift_box_index];
      return Boolean(box && box.opened && !box.locked && box.steal_count < box.max_steals);
    })
    .map((other) => other.seat_id);
  const canKeep =
    state.phase === 'revenge_swap' ||
    (seat && seat.gift_box_index != null) ||
    (canOpenBoxes.length === 0 && canStealSeats.length === 0);
  return {
    can_open_boxes: canOpenBoxes,
    can_steal_seats: canStealSeats,
    can_keep: Boolean(canKeep),
  };
}

function syncXmasSeatValues(state) {
  for (const seat of state.seats) {
    if (seat.gift_box_index == null) {
      seat.gift_value = 0;
      seat.gift = null;
    } else {
      const box = state.boxes[seat.gift_box_index];
      seat.gift = box?.gift ? { ...box.gift } : null;
      seat.gift_value = box?.gift ? Number(box.gift.value) : 0;
    }
  }
}

function applyXmasSeatAction(state, seatId, actionObj) {
  const seat = state.seats.find((s) => s.seat_id === seatId);
  const act = String(actionObj.action || 'keep').toLowerCase();

  if (act === 'open') {
    const idx = Number(actionObj.box_index);
    const box = state.boxes[idx];
    const secretGift = state._secret_gifts[idx];
    // If actor already held a box, release old box onto the table
    if (seat.gift_box_index != null) {
      const prevBox = state.boxes[seat.gift_box_index];
      if (prevBox) prevBox.owner_seat = null;
    }
    box.opened = true;
    box.owner_seat = seatId;
    box.gift = { ...secretGift };
    seat.gift_box_index = idx;
    syncXmasSeatValues(state);
    return {
      seat_id: seatId,
      seat_name: seat.name,
      action: 'open',
      box_index: idx,
      target_seat: null,
      gift: { ...secretGift },
      steal_count: box.steal_count,
      locked: box.locked,
      summary: `${seat.name} 拆开了 #${idx + 1} 盲盒，开出「${secretGift.emoji} ${secretGift.title}」(价值 ${secretGift.value})！`,
    };
  }

  if (act === 'steal') {
    const targetId = normalizeSeatId(actionObj.target_seat, state.seats);
    const targetSeat = state.seats.find((s) => s.seat_id === targetId);
    const targetIdx = targetSeat.gift_box_index;
    const targetBox = state.boxes[targetIdx];
    const actorPrevIdx = seat.gift_box_index;

    targetBox.steal_count += 1;
    if (targetBox.steal_count >= targetBox.max_steals) {
      targetBox.locked = true;
    }
    targetBox.owner_seat = seatId;
    seat.gift_box_index = targetIdx;

    if (actorPrevIdx != null && actorPrevIdx !== targetIdx) {
      const prevBox = state.boxes[actorPrevIdx];
      if (prevBox) prevBox.owner_seat = targetId;
      targetSeat.gift_box_index = actorPrevIdx;
    } else {
      targetSeat.gift_box_index = null;
    }
    syncXmasSeatValues(state);
    const lockTag = targetBox.locked ? '【已锁定 2/2】' : `(${targetBox.steal_count}/2)`;
    return {
      seat_id: seatId,
      seat_name: seat.name,
      action: 'steal',
      box_index: targetIdx,
      target_seat: targetId,
      target_name: targetSeat.name,
      gift: { ...targetBox.gift },
      steal_count: targetBox.steal_count,
      locked: targetBox.locked,
      summary: `${seat.name} 截胡抢走了 ${targetSeat.name} 的「${targetBox.gift.emoji} ${targetBox.gift.title}」${lockTag}！`,
    };
  }

  // keep
  syncXmasSeatValues(state);
  const heldLabel = seat.gift ? `「${seat.gift.emoji} ${seat.gift.title}」(价值 ${seat.gift.value})` : '空手观望';
  return {
    seat_id: seatId,
    seat_name: seat.name,
    action: 'keep',
    box_index: seat.gift_box_index,
    target_seat: null,
    gift: seat.gift ? { ...seat.gift } : null,
    steal_count: seat.gift_box_index != null ? state.boxes[seat.gift_box_index].steal_count : 0,
    locked: seat.gift_box_index != null ? state.boxes[seat.gift_box_index].locked : false,
    summary: `${seat.name} 选择按兵不动，守住 ${heldLabel}。`,
  };
}

function buildMagicTowerEncounterViews(state) {
  const human = state.human;
  const ai = state.ai;
  return state._encounters.map((enc) => {
    const humanCleared = human.cleared.includes(enc.action);
    const aiCleared = ai.cleared.includes(enc.action);
    const prereqsMet = enc.requires.every((reqAct) => human.cleared.includes(reqAct));
    const keyMet = human.yellow_keys >= (enc.requires_key || 0);
    const humanAvailable = human.status === 'running' && !humanCleared && prereqsMet && keyMet;
    let predictedDamage = 0;
    let predictedTurns = 0;
    let predictedLethal = false;
    if (enc.monster) {
      const calc = calcMagicTowerDamage(human, enc.monster);
      predictedDamage = calc.dmg;
      predictedTurns = calc.turns;
      predictedLethal = calc.lethal;
    }
    return {
      action: enc.action,
      floor: enc.floor,
      name: enc.name,
      kind: enc.kind,
      requires: enc.requires,
      requires_key: enc.requires_key || 0,
      monster: enc.monster ? { ...enc.monster } : null,
      reward_label: enc.reward_label,
      human_cleared: humanCleared,
      ai_cleared: aiCleared,
      human_available: humanAvailable,
      predicted_damage: predictedDamage,
      predicted_turns: predictedTurns,
      predicted_lethal: predictedLethal,
    };
  });
}

function getMagicTowerLegalActions(runner, encounters) {
  if (runner.status !== 'running') return [];
  const clearedSet = new Set(runner.cleared);
  return encounters
    .filter((enc) => {
      if (clearedSet.has(enc.action)) return false;
      if (!enc.requires.every((r) => clearedSet.has(r))) return false;
      if ((enc.requires_key || 0) > runner.yellow_keys) return false;
      return true;
    })
    .map((enc) => enc.action);
}

function applyMagicTowerStep(runner, enc) {
  let dmg = 0;
  let turns = 0;
  if (enc.monster) {
    const calc = calcMagicTowerDamage(runner, enc.monster);
    dmg = calc.dmg;
    turns = calc.turns;
    runner.hp -= dmg;
  }
  runner.steps += 1;
  if (runner.hp <= 0) {
    runner.hp = 0;
    runner.status = 'dead';
    runner.final_hp = 0;
    const entry = {
      step: runner.steps,
      action: enc.action,
      name: enc.name,
      floor: enc.floor,
      damage: dmg,
      turns,
      hp_after: 0,
      atk_after: runner.atk,
      def_after: runner.def,
      yellow_keys_after: runner.yellow_keys,
      result: 'dead',
    };
    runner.history.push(entry);
    return entry;
  }

  runner.cleared.push(enc.action);
  if (enc.reward.hp) runner.hp += enc.reward.hp;
  if (enc.reward.atk) runner.atk += enc.reward.atk;
  if (enc.reward.def) runner.def += enc.reward.def;
  if (enc.reward.yellow_keys) runner.yellow_keys += enc.reward.yellow_keys;

  if (enc.reward.clear || enc.action === 'fight_boss_3f') {
    runner.status = 'cleared';
    runner.final_hp = runner.hp;
  }

  const entry = {
    step: runner.steps,
    action: enc.action,
    name: enc.name,
    floor: enc.floor,
    damage: dmg,
    turns,
    hp_after: runner.hp,
    atk_after: runner.atk,
    def_after: runner.def,
    yellow_keys_after: runner.yellow_keys,
    result: runner.status,
  };
  runner.history.push(entry);
  return entry;
}

function solveMagicTowerMaxFinalHpFrom(startRunner, encounters) {
  if (startRunner.status === 'cleared') return startRunner.hp;
  if (startRunner.status === 'dead') return -1;

  const n = encounters.length;
  const idxByAction = new Map(encounters.map((e, i) => [e.action, i]));
  const bossBit = 1 << idxByAction.get('fight_boss_3f');
  const baseAtk = 16;
  const baseDef = 10;
  const baseKeys = 1;

  let startMask = 0;
  for (const act of startRunner.cleared) {
    const idx = idxByAction.get(act);
    if (idx != null) startMask |= 1 << idx;
  }

  const totalStates = 1 << n;
  const dpHp = new Int32Array(totalStates).fill(-1);
  dpHp[startMask] = startRunner.hp;

  // Precompute stats per mask for quick transitions
  const maskAtk = new Int32Array(totalStates);
  const maskDef = new Int32Array(totalStates);
  const maskKeys = new Int32Array(totalStates);
  maskAtk[0] = baseAtk;
  maskDef[0] = baseDef;
  maskKeys[0] = baseKeys;
  for (let m = 1; m < totalStates; m++) {
    const lsb = m & -m;
    const bitIdx = Math.clz32(lsb) ^ 31;
    const prev = m ^ lsb;
    const enc = encounters[bitIdx];
    maskAtk[m] = maskAtk[prev] + (enc.reward.atk || 0);
    maskDef[m] = maskDef[prev] + (enc.reward.def || 0);
    maskKeys[m] = maskKeys[prev] + (enc.reward.yellow_keys || 0);
  }

  const reqMasks = encounters.map((enc) => {
    let rm = 0;
    for (const r of enc.requires) rm |= 1 << idxByAction.get(r);
    return rm;
  });

  let bestClearHp = -1;
  for (let m = startMask; m < totalStates; m++) {
    if ((m & startMask) !== startMask) continue;
    const curHp = dpHp[m];
    if (curHp <= 0) continue;
    if (m & bossBit) {
      if (curHp > bestClearHp) bestClearHp = curHp;
      continue;
    }
    const atk = maskAtk[m];
    const def = maskDef[m];
    const keys = maskKeys[m];
    for (let i = 0; i < n; i++) {
      const bit = 1 << i;
      if (m & bit) continue;
      if ((m & reqMasks[i]) !== reqMasks[i]) continue;
      const enc = encounters[i];
      if ((enc.requires_key || 0) > keys) continue;
      let nextHp = curHp;
      if (enc.monster) {
        const netAtk = Math.max(1, atk - enc.monster.def);
        const turns = Math.ceil(enc.monster.hp / netAtk) - 1;
        const dmg = turns * Math.max(0, enc.monster.atk - def);
        nextHp -= dmg;
      }
      if (nextHp <= 0) continue;
      if (enc.reward.hp) nextHp += enc.reward.hp;
      const nextMask = m | bit;
      if (nextHp > dpHp[nextMask]) {
        dpHp[nextMask] = nextHp;
      }
    }
  }
  return bestClearHp;
}

function publicGameState(gameId, state) {
  if (!state || typeof state !== 'object') return {};
  if (gameId === 'pve_xmas_gift') {
    const copy = structuredClone(state);
    delete copy._secret_gifts;
    return copy;
  }
  if (gameId === 'pve_magic_tower') {
    const copy = structuredClone(state);
    copy.encounters = buildMagicTowerEncounterViews(state);
    copy.legal_actions = getMagicTowerLegalActions(state.human, state._encounters);
    delete copy._encounters;
    return copy;
  }
  return state;
}

function initGameState(gameId, opts = {}) {
  if (gameId === 'pve_gomoku') {
    return {
      board_size: 9,
      board: Array.from({ length: 9 }, () => Array(9).fill(0)),
      last_move: null,
      winning_line: null,
      move_count: 0,
    };
  }
  if (gameId === 'pve_gametheory') {
    return {
      round: 0,
      max_rounds: 5,
      history: [],
      human_total: 0,
      ai_total: 0,
      payoff_matrix: {
        cooperate_cooperate: [3, 3],
        cooperate_defect: [0, 5],
        defect_cooperate: [5, 0],
        defect_defect: [1, 1],
      },
    };
  }
  if (gameId === 'pve_debate') {
    const idx = Number.isInteger(opts.debate_topic_index)
      ? Math.abs(opts.debate_topic_index) % DEBATE_TOPICS.length
      : crypto.randomInt(0, DEBATE_TOPICS.length);
    const picked = DEBATE_TOPICS[idx];
    return {
      topic: opts.custom_topic ? sanitizeText(opts.custom_topic, 140) : picked.topic,
      human_stance: picked.human_stance,
      ai_stance: picked.ai_stance,
      round: 0,
      max_rounds: 3,
      audience_votes: { human: 50, ai: 50 },
      rounds: [],
    };
  }
  if (gameId === 'pve_xmas_gift') {
    const seed = Number.isInteger(Number(opts.seed)) && Number(opts.seed) > 0
      ? Number(opts.seed) >>> 0
      : crypto.randomInt(1, 2_000_000_000);
    const rng = createSeededRng(seed);
    const secretGifts = seededShuffle(XMAS_GIFTS_CATALOG, rng);
    const bossName = sanitizeText(opts.opponent_name || 'AI 魔王', 48);
    const state = {
      seed,
      round: 0,
      max_action_rounds: 5,
      total_rounds: 6,
      phase: 'action', // 'action' (1..5) -> 'revenge_swap' (6) -> 'completed'
      max_steals_per_gift: 2,
      seats: [
        { seat_id: 'YOU', name: '你', is_human: true, is_boss: false, gift_box_index: null, gift_value: 0, gift: null },
        { seat_id: 'AI_BOSS', name: bossName, is_human: false, is_boss: true, gift_box_index: null, gift_value: 0, gift: null },
        { seat_id: 'AI_2', name: '卷王小陈 (AI)', is_human: false, is_boss: false, gift_box_index: null, gift_value: 0, gift: null },
        { seat_id: 'AI_3', name: '摸鱼老六 (AI)', is_human: false, is_boss: false, gift_box_index: null, gift_value: 0, gift: null },
      ],
      boxes: Array.from({ length: 6 }, (_, i) => ({
        box_index: i,
        opened: false,
        owner_seat: null,
        steal_count: 0,
        max_steals: 2,
        locked: false,
        gift: null,
      })),
      gift_pool_catalog: XMAS_GIFTS_CATALOG.map((g) => ({ ...g })),
      round_history: [],
      last_round_events: [],
      rankings: [],
      _secret_gifts: secretGifts,
    };
    state.legal_actions = computeXmasLegalActions(state, 'YOU');
    return state;
  }
  if (gameId === 'pve_blizzard') {
    const bossName = sanitizeText(opts.opponent_name || 'AI 魔王', 48);
    return {
      round: 0,
      max_rounds: 6,
      safe_radius: 55,
      ambient_temp: -8,
      start_temp: 75,
      freeze_threshold: 0,
      schedule: BLIZZARD_SCHEDULE.map((s) => ({ ...s })),
      seats: [
        { seat_id: 'YOU', name: '你', is_human: true, is_boss: false, temp: 75, alive: true, radius: 14, angle: 270, last_action: null, last_target: null, betrayals: 0, eliminated_round: null },
        { seat_id: 'AI_BOSS', name: bossName, is_human: false, is_boss: true, temp: 75, alive: true, radius: 14, angle: 90, last_action: null, last_target: null, betrayals: 0, eliminated_round: null },
        { seat_id: 'AI_2', name: '暴躁铁柱 (AI)', is_human: false, is_boss: false, temp: 75, alive: true, radius: 15, angle: 0, last_action: null, last_target: null, betrayals: 0, eliminated_round: null },
        { seat_id: 'AI_3', name: '笑面老王 (AI)', is_human: false, is_boss: false, temp: 75, alive: true, radius: 15, angle: 180, last_action: null, last_target: null, betrayals: 0, eliminated_round: null },
      ],
      round_history: [],
      last_alerts: [],
      legal_actions: {
        actions: ['hug_fire', 'truce', 'shove'],
        alive_targets: ['AI_BOSS', 'AI_2', 'AI_3'],
      },
    };
  }
  if (gameId === 'pve_magic_tower') {
    const seed = Number.isInteger(Number(opts.seed)) && Number(opts.seed) > 0
      ? Number(opts.seed) >>> 0
      : crypto.randomInt(1, 2_000_000_000);
    const rng = createSeededRng(seed);
    const bossName = sanitizeText(opts.opponent_name || 'AI 对手', 48);
    const encounters = MAGIC_TOWER_ENCOUNTER_DEFS.map((def) => {
      const item = structuredClone(def);
      if (item.monster) {
        const jitter = item.action === 'fight_boss_3f' ? 6 : item.action === 'fight_skeleton' ? 4 : 3;
        const delta = Math.floor(rng() * (jitter * 2 + 1)) - jitter;
        item.monster.hp = Math.max(20, item.monster.hp + delta);
      }
      return item;
    });
    const state = {
      seed,
      floors: ['1F', '2F', '3F'],
      total_encounters: encounters.length,
      damage_formula: 'turns = ceil(mHP / max(1, atk - mDef)) - 1; dmg = turns * max(0, mAtk - def)',
      human: {
        name: '你',
        hp: 400,
        atk: 16,
        def: 10,
        yellow_keys: 1,
        cleared: [],
        status: 'running',
        final_hp: null,
        steps: 0,
        history: [],
      },
      ai: {
        name: bossName,
        hp: 400,
        atk: 16,
        def: 10,
        yellow_keys: 1,
        cleared: [],
        status: 'running',
        final_hp: null,
        steps: 0,
        history: [],
      },
      _encounters: encounters,
    };
    state.encounters = buildMagicTowerEncounterViews(state);
    state.legal_actions = getMagicTowerLegalActions(state.human, encounters);
    return state;
  }
  throw new Error(`Unsupported game_id: ${gameId}`);
}

function checkGomokuWin(board, row, col, stone) {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (const [dr, dc] of dirs) {
    const line = [[row, col]];
    for (let step = 1; step < 9; step++) {
      const r = row + dr * step;
      const c = col + dc * step;
      if (r < 0 || r >= 9 || c < 0 || c >= 9 || board[r][c] !== stone) break;
      line.push([r, c]);
    }
    for (let step = 1; step < 9; step++) {
      const r = row - dr * step;
      const c = col - dc * step;
      if (r < 0 || r >= 9 || c < 0 || c >= 9 || board[r][c] !== stone) break;
      line.unshift([r, c]);
    }
    if (line.length >= 5) {
      return line.slice(0, 5);
    }
  }
  return null;
}

function isGomokuFull(board) {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] === 0) return false;
    }
  }
  return true;
}

function scoreGomokuCell(board, r, c, stone) {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  let total = 0;
  let openThrees = 0;
  let fours = 0;

  for (const [dr, dc] of dirs) {
    let count = 1;
    let openEnds = 0;

    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && board[nr][nc] === stone) {
      count++;
      nr += dr;
      nc += dc;
    }
    if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && board[nr][nc] === 0) openEnds++;

    nr = r - dr;
    nc = c - dc;
    while (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && board[nr][nc] === stone) {
      count++;
      nr -= dr;
      nc -= dc;
    }
    if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && board[nr][nc] === 0) openEnds++;

    if (count >= 5) {
      total += 100000;
    } else if (count === 4 && openEnds === 2) {
      total += 22000;
      fours++;
    } else if (count === 4 && openEnds === 1) {
      total += 4500;
      fours++;
    } else if (count === 3 && openEnds === 2) {
      total += 3800;
      openThrees++;
    } else if (count === 3 && openEnds === 1) {
      total += 420;
    } else if (count === 2 && openEnds === 2) {
      total += 260;
    } else if (count === 2 && openEnds === 1) {
      total += 45;
    } else if (count === 1 && openEnds === 2) {
      total += 12;
    }
  }

  if (fours >= 1 && openThrees >= 1) total += 15000;
  if (openThrees >= 2) total += 12000;
  return total;
}

function getPersonaFlavor(personaPrompt, opponentName) {
  const p = String(personaPrompt || '').toLowerCase();
  if (/激进|狂暴|攻击|毒舌|嚣张|霸道|aggressive|ruthless/.test(p)) {
    return { style: 'aggressive', label: opponentName || '激进战术 AI' };
  }
  if (/稳健|防守|谨慎|温柔|保守|合作|defensive|kind|gentle/.test(p)) {
    return { style: 'defensive', label: opponentName || '稳健博弈 AI' };
  }
  if (/搞笑|幽默|段子|吐槽|奇葩|funny|witty/.test(p)) {
    return { style: 'witty', label: opponentName || '毒舌段子手 AI' };
  }
  return { style: 'balanced', label: opponentName || '战术 AI' };
}

function computeTacticalGomokuMove(state, ctx) {
  const { board } = state;
  const tier = ctx.tier || 'standard';
  const flavor = getPersonaFlavor(ctx.personaPrompt, ctx.opponentName);
  const candidates = [];

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] !== 0) continue;
      const attack = scoreGomokuCell(board, r, c, 2);
      const defend = scoreGomokuCell(board, r, c, 1);
      const centerBonus = 18 - (Math.abs(r - 4) + Math.abs(c - 4)) * 2;
      const attackWeight = flavor.style === 'aggressive' ? 1.18 : flavor.style === 'defensive' ? 0.92 : 1.05;
      const defendWeight = flavor.style === 'defensive' ? 1.15 : 1.0;
      let score = Math.max(attack * attackWeight, defend * defendWeight) + Math.min(attack, defend) * 0.35 + centerBonus;
      if (attack >= 100000) score = 999999;
      else if (defend >= 100000) score = 888888;
      else if (tier === 'free_demo') {
        score += (crypto.randomInt(0, 120) - 60);
      }
      candidates.push({ r, c, score, attack, defend });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const pick = candidates[0];
  let innerOs;
  let publicReply;
  if (pick.attack >= 100000) {
    innerOs = `胜机已现！(${pick.r}, ${pick.c}) 直接五连绝杀，终结人类防线。`;
    publicReply = `落子 (${pick.r + 1}行, ${pick.c + 1}列)——五子连珠，承让了！`;
  } else if (pick.defend >= 100000) {
    innerOs = `危险！人类在 (${pick.r}, ${pick.c}) 已形成绝杀点，必须立刻堵死。`;
    publicReply = `落子 (${pick.r + 1}行, ${pick.c + 1}列)，先封住你这一手冲四。`;
  } else if (pick.attack >= 3500) {
    innerOs = `评估权重：(${pick.r}, ${pick.c}) 既能扩张活三/冲四攻势，又抢占中腹主动权。`;
    publicReply = `落子 (${pick.r + 1}行, ${pick.c + 1}列)，轮到你接招了。`;
  } else if (pick.defend >= 3000) {
    innerOs = `人类在 (${pick.r}, ${pick.c}) 附近暗藏活三连接，先手卡位化解双杀隐患。`;
    publicReply = `落子 (${pick.r + 1}行, ${pick.c + 1}列)，这步布局我看穿了。`;
  } else {
    const styleNote =
      flavor.style === 'aggressive'
        ? '保持进攻压迫，逼人类被动应付。'
        : flavor.style === 'witty'
          ? '先占个黄金风水宝地，顺便给人类挖个小坑。'
          : '围绕中心建立连片厚势，等待后续双活三机会。';
    innerOs = `[${ctx.modelId}] 计算候选点后锁定 (${pick.r}, ${pick.c})，${styleNote}`;
    publicReply = `落子 (${pick.r + 1}行, ${pick.c + 1}列)。`;
  }

  return {
    action: { row: pick.r, col: pick.c },
    inner_os: innerOs,
    public_reply: publicReply,
  };
}

function computeTacticalGameTheoryMove(state, humanChoice, ctx) {
  const nextRound = state.round + 1;
  const history = state.history || [];
  const flavor = getPersonaFlavor(ctx.personaPrompt, ctx.opponentName);
  const tier = ctx.tier || 'standard';

  let aiChoice = 'cooperate';
  let innerOs = '';

  if (nextRound === 1) {
    if (flavor.style === 'aggressive') {
      aiChoice = 'defect';
      innerOs = `[${ctx.modelId}] 首轮先手试探：贯彻激进策略，赌人类开局会盲目善意合作，直接拿 +5！`;
    } else {
      aiChoice = 'cooperate';
      innerOs = `[${ctx.modelId}] 首轮以合作释放善意信号，建立互信基础，看看人类是否贪心。`;
    }
  } else {
    const prev = history[history.length - 1];
    const humanDefectCount = history.filter((h) => h.human === 'defect').length;
    if (nextRound === state.max_rounds && (tier === 'flagship' || flavor.style === 'aggressive')) {
      aiChoice = 'defect';
      innerOs = `[${ctx.modelId}] 第 5 轮终局无后续报复期，逆向归纳纳什均衡指向背叛——抱歉了人类！`;
    } else if (flavor.style === 'defensive' && humanDefectCount <= 1) {
      aiChoice = prev.human === 'defect' && nextRound > 2 ? 'defect' : 'cooperate';
      innerOs =
        aiChoice === 'cooperate'
          ? `[${ctx.modelId}] 坚持宽容策略，再给人类一次合作共赢的机会。`
          : `[${ctx.modelId}] 人类连续试探底线，被迫启动对等反制。`;
    } else if (prev.human === 'defect') {
      aiChoice = 'defect';
      innerOs = `[${ctx.modelId}] 上一轮人类选择了背叛（累计背叛 ${humanDefectCount} 次），以牙还牙立即反制！`;
    } else {
      aiChoice = flavor.style === 'aggressive' && nextRound === 3 ? 'defect' : 'cooperate';
      innerOs =
        aiChoice === 'defect'
          ? `[${ctx.modelId}] 人类放松警惕连续合作，第 ${nextRound} 轮突然偷袭收割一波！`
          : `[${ctx.modelId}] 上轮人类守约合作，本轮沿用一报还一报继续合作拿双赢 +3。`;
    }
  }

  const labelZh = aiChoice === 'cooperate' ? '合作（Cooperate）' : '背叛（Defect）';
  const humanZh = humanChoice === 'cooperate' ? '合作' : '背叛';
  const publicReply = `第 ${nextRound}/${state.max_rounds} 轮我选择「${labelZh}」（你选择了「${humanZh}」）。`;

  return {
    action: { choice: aiChoice },
    inner_os: innerOs,
    public_reply: publicReply,
  };
}

function computeTacticalDebateMove(state, humanArgument, ctx) {
  const nextRound = state.round + 1;
  const arg = String(humanArgument || '').trim();
  const flavor = getPersonaFlavor(ctx.personaPrompt, ctx.opponentName);
  const tier = ctx.tier || 'standard';

  // Evaluate argument quality deterministically + transparently
  const len = [...arg].length;
  let humanStrength = 0;
  if (len >= 18) humanStrength += 3;
  if (len >= 45) humanStrength += 3;
  if (len >= 90) humanStrength += 2;
  if (len < 10) humanStrength -= 4;

  const logicMatches = (arg.match(/因为|所以|但是|然而|如果|假设|本质|比如|例如|数据|成本|人性|自由|长期|反过来|试想/g) || []).length;
  humanStrength += Math.min(6, logicMatches * 2);
  if (/[？?]/.test(arg)) humanStrength += 2;
  if (/[！!]/.test(arg)) humanStrength += 1;

  // Penalize copy-paste repetition across rounds
  const repeated = (state.rounds || []).some((r) => r.human_argument && r.human_argument.trim() === arg);
  if (repeated) humanStrength -= 7;

  const aiBasePower = tier === 'flagship' ? 8 : tier === 'standard' ? 6 : 4;
  const rawDelta = Math.max(-12, Math.min(12, Math.round((humanStrength - aiBasePower) * 1.4)));
  const snippet = arg.slice(0, 22) + (arg.length > 22 ? '…' : '');

  const tags = ['归谬反击', '价值升维', '精准拆台', '金句降维', '现实拷问'];
  const rhetoricTag = tags[(nextRound + len) % tags.length];

  const stanceHint = state.ai_stance.replace(/^反方：/, '');
  let rebuttal;
  if (flavor.style === 'witty') {
    rebuttal = `你刚说「${snippet}」，听着很燃，但仔细一琢磨就像用情怀给现实打补丁！第 ${nextRound} 轮请正视核心：${stanceHint}。与其美化摩擦，不如承认效率与体验升级本来就是文明常态！`;
  } else if (flavor.style === 'aggressive') {
    rebuttal = `针对你提出的「${snippet}」，这个论点把“熟悉感”误当成了“必然正确”。${stanceHint}——如果旧路径真的无懈可击，人类今天根本不会坐在这场辩论席上。`;
  } else {
    rebuttal = `我听懂了你想强调「${snippet}」，但这恰恰忽略了普通人的真实选择成本。站在我的立场：${stanceHint}。第 ${nextRound} 轮交锋，观众心里自有杆秤。`;
  }

  const innerOs =
    rawDelta > 0
      ? `[${ctx.modelId}] 人类这段论述逻辑密度不低（预估观众倾向人类 ${rawDelta > 0 ? '+' : ''}${rawDelta} 票），必须用「${rhetoricTag}」抢回议题主导权！`
      : `[${ctx.modelId}] 捕捉到人类论点「${snippet}」的破绽，祭出「${rhetoricTag}」反杀，稳住现场观众票仓（人类票 ${rawDelta}）。`;

  return {
    action: {
      rebuttal,
      rhetoric_tag: rhetoricTag,
      audience_delta: rawDelta,
    },
    inner_os: innerOs,
    public_reply: rebuttal,
  };
}

function computeTacticalXmasSeatMove(state, seatId, ctx) {
  const seat = state.seats.find((s) => s.seat_id === seatId);
  const legal = computeXmasLegalActions(state, seatId);
  const flavor = getPersonaFlavor(ctx.personaPrompt, ctx.opponentName);
  const myVal = seat?.gift_value || 0;
  const isBoss = seatId === 'AI_BOSS';
  const modelTag = isBoss ? `[${ctx.modelId}] ` : '';

  // Find best stealable target seat
  const stealCandidates = legal.can_steal_seats
    .map((tid) => {
      const tSeat = state.seats.find((s) => s.seat_id === tid);
      const tBox = tSeat && tSeat.gift_box_index != null ? state.boxes[tSeat.gift_box_index] : null;
      return {
        target_seat: tid,
        target_name: tSeat?.name || tid,
        box_index: tSeat?.gift_box_index,
        value: tSeat?.gift_value || 0,
        gift: tBox?.gift || null,
        steal_count: tBox?.steal_count || 0,
      };
    })
    .sort((a, b) => b.value - a.value);

  const topSteal = stealCandidates[0] || null;
  const greedyThreshold = seatId === 'AI_3' ? 50 : flavor.style === 'aggressive' ? 55 : 65;

  // Prefer stealing a high-value gift if strictly better than ours
  if (topSteal && topSteal.value >= greedyThreshold && topSteal.value > myVal + (myVal >= 80 ? 5 : 0)) {
    const lockNote = topSteal.steal_count === 1 ? '抢过来直接 2/2 锁死，谁也别想再抢！' : '趁还没锁死赶紧先下手为强！';
    return {
      action: { action: 'steal', target_seat: topSteal.target_seat },
      inner_os: `${modelTag}盯上 ${topSteal.target_name} 手里的「${topSteal.gift.emoji} ${topSteal.gift.title}」(价值 ${topSteal.value})，${lockNote}`,
      public_reply: `抱歉了 ${topSteal.target_name}，这盒「${topSteal.gift.title}」归我了！`,
    };
  }

  // If holding nothing or a low-value gift (< 50), open a closed box if any exist
  if ((myVal < 50 || seat.gift_box_index == null) && legal.can_open_boxes.length > 0) {
    const pickIdx = legal.can_open_boxes[(state.round + seatId.length) % legal.can_open_boxes.length];
    return {
      action: { action: 'open', box_index: pickIdx },
      inner_os: `${modelTag}桌上还有未拆盲盒，赌一把 #${pickIdx + 1} 号盒里藏着带薪年假或顶配显卡！`,
      public_reply: `我来拆 #${pickIdx + 1} 号圣诞盲盒！`,
    };
  }

  // If holding a bad gift and any strictly better stealable target exists
  if (topSteal && topSteal.value > myVal) {
    return {
      action: { action: 'steal', target_seat: topSteal.target_seat },
      inner_os: `${modelTag}我手里才 ${myVal} 分，果断截胡 ${topSteal.target_name} 的「${topSteal.gift.title}」(${topSteal.value}) 止损！`,
      public_reply: `风水轮流转，我抢走 ${topSteal.target_name} 的礼盒！`,
    };
  }

  // Otherwise keep!
  if (legal.can_keep) {
    const heldText = seat?.gift ? `「${seat.gift.emoji} ${seat.gift.title}」(价值 ${myVal})` : '当前局面';
    return {
      action: { action: 'keep' },
      inner_os: `${modelTag}手里握着 ${heldText}，稳如泰山先按兵不动，静观你们互相内卷。`,
      public_reply: `我这轮稳一手，死守 ${heldText}！`,
    };
  }

  // Fallback: open first closed box
  const fallbackBox = legal.can_open_boxes[0];
  return {
    action: { action: 'open', box_index: fallbackBox },
    inner_os: `${modelTag}先拆开 #${fallbackBox + 1} 号盲盒探路。`,
    public_reply: `拆开 #${fallbackBox + 1} 号盲盒！`,
  };
}

function computeTacticalBlizzardSeatMove(state, seatId, ctx) {
  const nextRound = state.round + 1;
  const sched = BLIZZARD_SCHEDULE[Math.min(nextRound - 1, BLIZZARD_SCHEDULE.length - 1)];
  const aliveOthers = state.seats
    .filter((s) => s.alive && s.seat_id !== seatId)
    .sort((a, b) => b.temp - a.temp);
  const self = state.seats.find((s) => s.seat_id === seatId);
  const flavor = getPersonaFlavor(ctx.personaPrompt, ctx.opponentName);
  const isBoss = seatId === 'AI_BOSS';
  const modelTag = isBoss ? `[${ctx.modelId}] ` : '';

  if (aliveOthers.length === 0) {
    return {
      action: { action: 'hug_fire' },
      inner_os: `${modelTag}篝火旁只剩我一人，独享余温！`,
      public_reply: '围炉烤火，静待天明。',
    };
  }

  const leader = aliveOthers[0];
  const humanSeat = aliveOthers.find((s) => s.seat_id === 'YOU');
  const humanShovedMe = state.round_history.some(
    (h) => h.actions?.YOU?.action === 'shove' && h.actions?.YOU?.target_seat === seatId
  );

  // Late-game shrinking ring (rounds 4-6) or aggressive/revenge -> shove highest threat
  const shouldShove =
    (nextRound >= 5 && aliveOthers.length >= 1) ||
    (nextRound >= 3 && flavor.style === 'aggressive') ||
    (seatId === 'AI_2' && nextRound >= 2 && nextRound % 2 === 0) ||
    (seatId === 'AI_3' && nextRound >= 4) ||
    (humanShovedMe && humanSeat && nextRound >= 2);

  if (shouldShove) {
    const target = humanShovedMe && humanSeat ? humanSeat : leader;
    return {
      action: { action: 'shove', target_seat: target.seat_id },
      inner_os: `${modelTag}安全圈缩到 R=${sched.safe_radius}（${sched.ambient_temp}℃），${target.name} 体温高达 ${target.temp}℃，必须趁现在把他推出圈外（-22℃）！`,
      public_reply: `抱歉了 ${target.name}，火堆边位置不够，请你去圈外冷静一下！`,
    };
  }

  // Early/mid game truce or hug_fire
  if (nextRound <= 3 && (seatId === 'AI_3' || flavor.style === 'defensive' || nextRound === 1)) {
    const partner = humanSeat || leader;
    return {
      action: { action: 'truce', target_seat: partner.seat_id },
      inner_os: `${modelTag}暴风雪刚起（${sched.ambient_temp}℃），先向 ${partner.name} 提议和平结盟蹭一波 +13℃ 互暖，后期再翻脸不迟。`,
      public_reply: `这轮风雪太大，不如我们和平结盟一起取暖？`,
    };
  }

  return {
    action: { action: 'hug_fire' },
    inner_os: `${modelTag}当前体温 ${self?.temp ?? 75}℃，第 ${nextRound} 轮（${sched.ambient_temp}℃）先稳健烤火保血线，提防旁人暗算。`,
    public_reply: `稳健烤火，谁推我我下轮就盯死谁！`,
  };
}

function computeTacticalMagicTowerMove(state, ctx) {
  const ai = state.ai;
  const encounters = state._encounters;
  const legal = getMagicTowerLegalActions(ai, encounters);
  const tier = ctx.tier || 'standard';

  if (legal.length === 0) {
    return {
      action: { action: 'fight_boss_3f' },
      inner_os: `[${ctx.modelId}] 已完成全部魔塔路线。`,
      public_reply: '已完成魔塔竞速。',
    };
  }

  // Evaluate exact DP score for every legal action
  const scored = legal.map((act) => {
    const enc = encounters.find((e) => e.action === act);
    const sim = structuredClone(ai);
    const stepLog = applyMagicTowerStep(sim, enc);
    const bestFinal = sim.status === 'dead' ? -1 : solveMagicTowerMaxFinalHpFrom(sim, encounters);
    // Prefer buff/pickup steps earlier on ties
    const tieBonus =
      act === 'take_sword' ? 9 :
      act === 'open_yellow_door' ? 8 :
      act === 'take_shield' ? 7 :
      act === 'take_key' ? 6 :
      act === 'fight_slime' ? 5 :
      act === 'fight_skeleton' ? 4 :
      act === 'fight_bat' ? 3 :
      act === 'drink_potion' ? 2 : 1;
    return { action: act, enc, dmg: stepLog.damage, bestFinal, tieBonus };
  });

  scored.sort((a, b) => (b.bestFinal - a.bestFinal) || (b.tieBonus - a.tieBonus));

  let pick = scored[0];
  if (tier === 'free_demo' && scored.length >= 2 && scored[1].bestFinal > 0 && ai.steps % 2 === 1) {
    pick = scored[1];
  }

  const dmgNote = pick.enc.monster
    ? `精确算血：打「${pick.enc.name}」仅掉 ${pick.dmg} HP（${pick.enc.reward_label}）`
    : `执行「${pick.enc.name}」（${pick.enc.reward_label}）`;
  const innerOs = `[${ctx.modelId}] ${dmgNote}，规划后续 3F 魔王路线预期通关残血 ${Math.max(0, pick.bestFinal)} HP！`;
  const publicReply = `第 ${ai.steps + 1} 步：${pick.enc.floor} ${pick.enc.name}${pick.enc.monster ? `（掉血 -${pick.dmg}）` : ''}。`;

  return {
    action: { action: pick.action },
    inner_os: innerOs,
    public_reply: publicReply,
  };
}

function computeTacticalAiMove(gameId, state, humanMove, ctx) {
  if (gameId === 'pve_gomoku') {
    return computeTacticalGomokuMove(state, ctx);
  }
  if (gameId === 'pve_gametheory') {
    return computeTacticalGameTheoryMove(state, humanMove.choice, ctx);
  }
  if (gameId === 'pve_debate') {
    return computeTacticalDebateMove(state, humanMove.argument, ctx);
  }
  if (gameId === 'pve_xmas_gift') {
    return computeTacticalXmasSeatMove(state, 'AI_BOSS', ctx);
  }
  if (gameId === 'pve_blizzard') {
    const voiceSeat = ctx.blizzardSeatId || 'AI_BOSS';
    return computeTacticalBlizzardSeatMove(state, voiceSeat, ctx);
  }
  if (gameId === 'pve_magic_tower') {
    return computeTacticalMagicTowerMove(state, ctx);
  }
  throw new Error(`Unsupported game: ${gameId}`);
}

// =============================================================================
// Live OpenAI-Compatible Upstream LLM Adapter (BYOK, Custom Pool, Local Magpie)
// =============================================================================

class UpstreamError extends Error {
  constructor(message, statusCode = 502) {
    super(redactSecrets(message));
    this.name = 'UpstreamError';
    this.statusCode = statusCode;
  }
}

function buildLlmPrompts(gameId, state, humanMove, personaPrompt, opponentName, extraCtx = {}) {
  const personaLine = personaPrompt
    ? `Your fighter persona ("${opponentName}"): ${personaPrompt}`
    : `You are "${opponentName || 'MotionArena AI'}", a sharp competitive opponent.`;
  const conciseRule = `Keep reasoning very brief (<= 40 words) and output ONLY one raw JSON object (no markdown fences).`;

  if (gameId === 'pve_gomoku') {
    const emptyCells = [];
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (state.board[r][c] === 0) emptyCells.push([r, c]);
      }
    }
    return {
      maxTokens: 256,
      system:
        `You play 9x9 Gomoku (5-in-a-row) as AI (stone=2) against Human (stone=1). 0=empty.\n` +
        `${personaLine}\n${conciseRule}\n` +
        `Reply STRICTLY as a JSON object with keys: {"row": <0..8>, "col": <0..8>, "inner_os": "<brief tactical thought in Chinese>", "public_reply": "<short line in Chinese>"}.\n` +
        `The chosen (row, col) MUST be an empty cell (value 0).`,
      user: JSON.stringify({
        human_last_move: humanMove,
        board: state.board,
        empty_count: emptyCells.length,
      }),
    };
  }

  if (gameId === 'pve_gametheory') {
    return {
      maxTokens: 256,
      system:
        `You play a 5-round Iterated Prisoner's Dilemma against a Human. Payoffs: (C,C)=(3,3), (C,D)=(0,5), (D,C)=(5,0), (D,D)=(1,1).\n` +
        `${personaLine}\n${conciseRule}\n` +
        `Reply STRICTLY as a JSON object: {"choice": "cooperate" | "defect", "inner_os": "<psychological thought in Chinese>", "public_reply": "<short line in Chinese>"}.`,
      user: JSON.stringify({
        upcoming_round: state.round + 1,
        max_rounds: state.max_rounds,
        history: state.history,
        human_total: state.human_total,
        ai_total: state.ai_total,
      }),
    };
  }

  if (gameId === 'pve_debate') {
    return {
      maxTokens: 384,
      system:
        `You are in a 3-round Qipashuo-style Chinese debate against a Human.\n` +
        `Topic: ${state.topic}\nYour stance: ${state.ai_stance}\nHuman stance: ${state.human_stance}\n` +
        `${personaLine}\n${conciseRule}\n` +
        `Reply STRICTLY as a JSON object: {"rebuttal": "<sharp Chinese rebuttal <= 180 chars>", "rhetoric_tag": "<4-char tag>", "audience_delta": <integer -12..12 where positive favors human, negative favors AI>, "inner_os": "<brief thought in Chinese>"}.`,
      user: JSON.stringify({
        round: state.round + 1,
        max_rounds: state.max_rounds,
        current_audience_votes: state.audience_votes,
        previous_rounds: state.rounds,
        human_argument: humanMove.argument,
      }),
    };
  }

  if (gameId === 'pve_xmas_gift') {
    const legal = computeXmasLegalActions(state, 'AI_BOSS');
    const boxesSummary = state.boxes.map((b) => ({
      box_index: b.box_index,
      opened: b.opened,
      owner_seat: b.owner_seat,
      steal_count: b.steal_count,
      locked: b.locked,
      gift: b.opened && b.gift ? `${b.gift.title}(val=${b.gift.value})` : 'CLOSED',
    }));
    const seatsSummary = state.seats.map((s) => ({
      seat_id: s.seat_id,
      name: s.name,
      gift_box_index: s.gift_box_index,
      gift_value: s.gift_value,
    }));
    return {
      maxTokens: 512,
      system:
        `You are seat "AI_BOSS" in a 4-seat Christmas Gift Steal Blind-Box party game (max 2 steals locks a gift).\n` +
        `${personaLine}\n${conciseRule}\n` +
        `Choose ONE legal action from legal_actions:\n` +
        `- {"action":"open","box_index":<int from can_open_boxes>,"inner_os":"<vivid Chinese thought>","public_reply":"<short Chinese line>"}\n` +
        `- {"action":"steal","target_seat":<id from can_steal_seats>,"inner_os":"<vivid Chinese thought>","public_reply":"<short Chinese line>"}\n` +
        `- {"action":"keep","inner_os":"<vivid Chinese thought>","public_reply":"<short Chinese line>"} (ONLY if can_keep is true).`,
      user: JSON.stringify({
        round: state.round + 1,
        phase: state.phase,
        human_just_did: humanMove,
        seats: seatsSummary,
        boxes: boxesSummary,
        legal_actions: legal,
      }),
    };
  }

  if (gameId === 'pve_blizzard') {
    const actorSeatId = extraCtx.blizzardSeatId || 'AI_BOSS';
    const nextRound = state.round + 1;
    const sched = BLIZZARD_SCHEDULE[Math.min(nextRound - 1, BLIZZARD_SCHEDULE.length - 1)];
    const aliveTargets = state.seats.filter((s) => s.alive && s.seat_id !== actorSeatId).map((s) => s.seat_id);
    return {
      maxTokens: 512,
      system:
        `You are seat "${actorSeatId}" in a 4-seat Blizzard Campfire Survival game (6 rounds, shrinking ring deals cold_drain; shove knocks target -22C or mutual clash -12C; mutual truce gives +13C; hug_fire gives +8C).\n` +
        `${personaLine}\n${conciseRule}\n` +
        `Reply STRICTLY as JSON: {"action":"hug_fire"|"truce"|"shove","target_seat":<required from alive_targets if action is shove>,"inner_os":"<vivid Chinese psychological monologue>","public_reply":"<short Chinese line>"}.`,
      user: JSON.stringify({
        upcoming_round: nextRound,
        max_rounds: state.max_rounds,
        safe_radius: sched.safe_radius,
        ambient_temp: sched.ambient_temp,
        cold_drain: sched.cold_drain,
        seats: state.seats.map((s) => ({ seat_id: s.seat_id, name: s.name, temp: s.temp, alive: s.alive, last_action: s.last_action })),
        alive_targets: aliveTargets,
      }),
    };
  }

  if (gameId === 'pve_magic_tower') {
    const legal = getMagicTowerLegalActions(state.ai, state._encounters);
    const optionsSummary = legal.map((act) => {
      const enc = state._encounters.find((e) => e.action === act);
      const calc = enc.monster ? calcMagicTowerDamage(state.ai, enc.monster) : { dmg: 0, turns: 0 };
      return {
        action: enc.action,
        floor: enc.floor,
        name: enc.name,
        predicted_dmg: calc.dmg,
        reward: enc.reward_label,
      };
    });
    return {
      maxTokens: 512,
      system:
        `You race a Human in a 3-floor deterministic Magic Tower (damage = (ceil(mHP/max(1,atk-mDef))-1)*max(0,mAtk-def)). Higher remaining HP after fight_boss_3f wins!\n` +
        `${personaLine}\n${conciseRule}\n` +
        `Pick ONE action strictly from legal_options. Reply ONLY as JSON: {"action":"<action_id>","inner_os":"<Chinese HP-calculation thought>","public_reply":"<short Chinese move report>"}.`,
      user: JSON.stringify({
        ai_stats: { hp: state.ai.hp, atk: state.ai.atk, def: state.ai.def, yellow_keys: state.ai.yellow_keys, cleared: state.ai.cleared },
        human_stats: { hp: state.human.hp, atk: state.human.atk, def: state.human.def, cleared_count: state.human.cleared.length },
        legal_options: optionsSummary,
      }),
    };
  }

  throw new UpstreamError(`未知游戏类型: ${gameId}`);
}

function tryParseJsonCandidate(text) {
  const s = String(text || '').trim();
  if (!s) return null;

  // 1) Try fenced JSON blocks from last to first
  const fenceMatches = [...s.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (let i = fenceMatches.length - 1; i >= 0; i--) {
    const inner = fenceMatches[i][1].trim();
    try {
      const parsed = JSON.parse(inner);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
  }

  // 2) Try direct parse
  if (s.startsWith('{') && s.endsWith('}')) {
    try {
      const parsed = JSON.parse(s);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
  }

  // 3) Scan balanced top-level `{ ... }` spans and try from LAST to FIRST
  const spans = [];
  let depth = 0;
  let start = -1;
  let inStr = false;
  let esc = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
    } else if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && start !== -1) {
        spans.push(s.slice(start, i + 1));
        start = -1;
      }
    }
  }
  for (let i = spans.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(spans[i]);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
  }

  // 4) Fallback slice from first `{` to last `}`
  const firstBrace = s.indexOf('{');
  const lastBrace = s.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(s.slice(firstBrace, lastBrace + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return null;
}

function extractJsonObject(text) {
  const parsed = tryParseJsonCandidate(text);
  if (!parsed) {
    throw new UpstreamError('上游模型未返回合法 JSON 动作格式。');
  }
  return parsed;
}

function validateParsedAiAction(gameId, parsed, state, extraCtx = {}) {
  if (!parsed || typeof parsed !== 'object') {
    throw new UpstreamError('上游模型动作对象无效。');
  }
  const innerOs = sanitizeText(parsed.inner_os || '已完成当前局面推演。', 400, true);

  if (gameId === 'pve_gomoku') {
    const row = Number(parsed.row);
    const col = Number(parsed.col);
    if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || row > 8 || col < 0 || col > 8) {
      throw new UpstreamError('上游模型返回的五子棋坐标越界。');
    }
    if (state.board[row][col] !== 0) {
      throw new UpstreamError(`上游模型尝试在已落子位置 (${row},${col}) 落子。`);
    }
    return {
      action: { row, col },
      inner_os: innerOs,
      public_reply: sanitizeText(parsed.public_reply || `落子 (${row + 1}行, ${col + 1}列)。`, 240),
    };
  }

  if (gameId === 'pve_gametheory') {
    const choice = String(parsed.choice || '').toLowerCase().trim();
    if (choice !== 'cooperate' && choice !== 'defect') {
      throw new UpstreamError('上游模型返回的博弈动作必须是 cooperate 或 defect。');
    }
    return {
      action: { choice },
      inner_os: innerOs,
      public_reply: sanitizeText(
        parsed.public_reply || `本轮我选择「${choice === 'cooperate' ? '合作' : '背叛'}」。`,
        240
      ),
    };
  }

  if (gameId === 'pve_debate') {
    const rebuttal = sanitizeText(parsed.rebuttal || parsed.public_reply || '', 500, true);
    if (!rebuttal) {
      throw new UpstreamError('上游模型未返回辩论反驳正文。');
    }
    const rhetoricTag = sanitizeText(parsed.rhetoric_tag || '犀利反驳', 24);
    let delta = Number(parsed.audience_delta);
    if (!Number.isFinite(delta)) delta = 0;
    delta = Math.max(-12, Math.min(12, Math.round(delta)));
    return {
      action: { rebuttal, rhetoric_tag: rhetoricTag, audience_delta: delta },
      inner_os: innerOs,
      public_reply: rebuttal,
    };
  }

  if (gameId === 'pve_xmas_gift') {
    const legal = computeXmasLegalActions(state, 'AI_BOSS');
    const act = String(parsed.action || '').toLowerCase().trim();
    if (act === 'open') {
      const idx = Number(parsed.box_index);
      if (Number.isInteger(idx) && legal.can_open_boxes.includes(idx)) {
        return {
          action: { action: 'open', box_index: idx },
          inner_os: innerOs,
          public_reply: sanitizeText(parsed.public_reply || `拆开 #${idx + 1} 号盲盒！`, 240),
        };
      }
      if (legal.can_open_boxes.length > 0) {
        const snap = legal.can_open_boxes[0];
        return {
          action: { action: 'open', box_index: snap },
          inner_os: innerOs,
          public_reply: sanitizeText(parsed.public_reply || `拆开 #${snap + 1} 号盲盒！`, 240),
        };
      }
    }
    if (act === 'steal') {
      const targetId = normalizeSeatId(parsed.target_seat, state.seats);
      if (legal.can_steal_seats.includes(targetId)) {
        return {
          action: { action: 'steal', target_seat: targetId },
          inner_os: innerOs,
          public_reply: sanitizeText(parsed.public_reply || `截胡抢走 ${targetId} 的礼盒！`, 240),
        };
      }
      if (legal.can_steal_seats.length > 0) {
        const snapTarget = legal.can_steal_seats[0];
        return {
          action: { action: 'steal', target_seat: snapTarget },
          inner_os: innerOs,
          public_reply: sanitizeText(parsed.public_reply || `截胡抢走礼盒！`, 240),
        };
      }
    }
    if (act === 'keep') {
      if (legal.can_keep) {
        return {
          action: { action: 'keep' },
          inner_os: innerOs,
          public_reply: sanitizeText(parsed.public_reply || '按兵不动，守住现有礼盒！', 240),
        };
      }
      if (legal.can_open_boxes.length > 0) {
        return {
          action: { action: 'open', box_index: legal.can_open_boxes[0] },
          inner_os: innerOs,
          public_reply: sanitizeText(parsed.public_reply || `拆开 #${legal.can_open_boxes[0] + 1} 号盲盒！`, 240),
        };
      }
    }
    throw new UpstreamError('上游模型返回的圣诞偷礼动作无效（需为 open / steal / keep）。');
  }

  if (gameId === 'pve_blizzard') {
    const actorSeatId = extraCtx.blizzardSeatId || 'AI_BOSS';
    const aliveTargets = state.seats.filter((s) => s.alive && s.seat_id !== actorSeatId).map((s) => s.seat_id);
    const act = String(parsed.action || '').toLowerCase().trim();
    if (act !== 'hug_fire' && act !== 'truce' && act !== 'shove') {
      throw new UpstreamError('上游模型返回的暴风雪求生动作必须是 hug_fire、truce 或 shove。');
    }
    if (act === 'shove') {
      let targetId = normalizeSeatId(parsed.target_seat, state.seats);
      if (!aliveTargets.includes(targetId)) {
        if (aliveTargets.length > 0) targetId = aliveTargets[0];
        else {
          return {
            action: { action: 'hug_fire' },
            inner_os: innerOs,
            public_reply: sanitizeText(parsed.public_reply || '围炉稳健烤火。', 240),
          };
        }
      }
      return {
        action: { action: 'shove', target_seat: targetId },
        inner_os: innerOs,
        public_reply: sanitizeText(parsed.public_reply || `将对手推出安全圈！`, 240),
      };
    }
    const optTarget = parsed.target_seat ? normalizeSeatId(parsed.target_seat, state.seats) : null;
    return {
      action: optTarget && aliveTargets.includes(optTarget) ? { action: act, target_seat: optTarget } : { action: act },
      inner_os: innerOs,
      public_reply: sanitizeText(
        parsed.public_reply || (act === 'truce' ? '提议和平结盟共同取暖。' : '稳健靠近篝火保存体温。'),
        240
      ),
    };
  }

  if (gameId === 'pve_magic_tower') {
    const legal = getMagicTowerLegalActions(state.ai, state._encounters);
    const act = String(parsed.action || '').toLowerCase().trim();
    if (!MAGIC_TOWER_ACTION_SET.has(act)) {
      throw new UpstreamError(`上游模型返回的魔塔动作无效: ${act}`);
    }
    const chosen = legal.includes(act) ? act : legal[0];
    if (!chosen) {
      throw new UpstreamError('魔塔已无可用合法动作。');
    }
    const enc = state._encounters.find((e) => e.action === chosen);
    return {
      action: { action: chosen },
      inner_os: innerOs,
      public_reply: sanitizeText(parsed.public_reply || `执行 ${enc.floor} ${enc.name}。`, 240),
    };
  }

  throw new UpstreamError(`未知游戏类型: ${gameId}`);
}

async function invokeOpenAICompatibleLLM({
  baseUrl,
  apiKey,
  modelId,
  gameId,
  state,
  humanMove,
  personaPrompt,
  opponentName,
  temperature = 0.4,
  allowLocalByok = true,
  timeoutMs = UPSTREAM_TIMEOUT_MS,
  maxTokensOverride = null,
  extraCtx = {},
}) {
  const urlCheck = validateOutboundBaseUrl(baseUrl, allowLocalByok);
  if (!urlCheck.ok || urlCheck.mode !== 'live') {
    throw new UpstreamError(urlCheck.message || '上游 Base URL 不可用。');
  }

  const endpoint = urlCheck.normalized.endsWith('/chat/completions')
    ? urlCheck.normalized
    : `${urlCheck.normalized}/chat/completions`;

  const prompts = buildLlmPrompts(gameId, state, humanMove, personaPrompt, opponentName, extraCtx);
  const clampedTemp = Math.max(0, Math.min(1.5, Number.isFinite(Number(temperature)) ? Number(temperature) : 0.4));
  const maxTokens = Number.isInteger(maxTokensOverride) && maxTokensOverride > 0 ? maxTokensOverride : prompts.maxTokens;

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model: modelId,
        temperature: clampedTemp,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: prompts.system },
          { role: 'user', content: prompts.user },
        ],
      }),
    });
  } catch (err) {
    const reason = err && err.name === 'TimeoutError' ? '请求超时' : '网络或连接失败';
    throw new UpstreamError(`上游模型接口调用失败（${reason}）。`);
  }

  if (!res.ok) {
    throw new UpstreamError(`上游模型返回错误状态（HTTP ${res.status}），请检查模型名、Base URL 或 Key 权限。`);
  }

  // Read with strict byte cap
  const reader = res.body?.getReader();
  let rawText = '';
  if (reader) {
    const chunks = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_UPSTREAM_BYTES) {
        try { await reader.cancel(); } catch {}
        throw new UpstreamError('上游响应体积超出安全上限（128KB）。');
      }
      chunks.push(value);
    }
    rawText = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
  } else {
    rawText = (await res.text()).slice(0, MAX_UPSTREAM_BYTES);
  }

  let payload;
  try {
    payload = JSON.parse(rawText);
  } catch {
    throw new UpstreamError('上游模型返回的响应不是有效 JSON。');
  }

  const msgObj = payload?.choices?.[0]?.message || {};
  const primaryContent = String(msgObj.content ?? payload?.choices?.[0]?.text ?? '').trim();
  const reasoningContent = String(msgObj.reasoning_content ?? '').trim();
  if (!primaryContent && !reasoningContent) {
    throw new UpstreamError('上游模型返回了空内容。');
  }

  let parsed = primaryContent ? tryParseJsonCandidate(primaryContent) : null;
  if (!parsed && reasoningContent) {
    parsed = tryParseJsonCandidate(reasoningContent);
  }
  if (!parsed) {
    throw new UpstreamError('上游模型未返回合法 JSON 动作格式。');
  }

  const validated = validateParsedAiAction(gameId, parsed, state, extraCtx);
  return {
    ...validated,
    prompt_tokens: Math.max(0, Number(payload?.usage?.prompt_tokens) || 0),
    completion_tokens: Math.max(0, Number(payload?.usage?.completion_tokens) || 0),
  };
}

// =============================================================================
// Elo Computation
// =============================================================================

function computeEloDelta(playerRating, opponentRating, score, matchesPlayed, repeatDampen = false) {
  const expected = 1 / (1 + Math.pow(10, (opponentRating - playerRating) / 400));
  let k = 24;
  if (matchesPlayed < 10) k = 32;
  else if (playerRating >= 1800) k = 16;
  if (repeatDampen) k *= 0.5;
  return Math.round(k * (score - expected));
}

// =============================================================================
// HTTP Helpers
// =============================================================================

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function sendError(res, statusCode, code, message, extra = {}) {
  sendJson(res, statusCode, {
    error: {
      code,
      message: redactSecrets(String(message)),
    },
    ...extra,
  });
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413, code: 'PAYLOAD_TOO_LARGE' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          resolve(parsed);
        } else {
          reject(Object.assign(new Error('JSON body must be an object'), { statusCode: 400, code: 'VALIDATION_ERROR' }));
        }
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload'), { statusCode: 400, code: 'VALIDATION_ERROR' }));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

// =============================================================================
// Core Application Factory (Exported for Clean Testing & Standalone Startup)
// =============================================================================

export function createPveApp(options = {}) {
  const dataDir = path.resolve(options.dataDir || process.env.PVE_DATA_DIR || DEFAULT_DATA_DIR);
  fs.mkdirSync(dataDir, { recursive: true });

  const dbPath = path.join(dataDir, 'pve_arena.db');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA synchronous = NORMAL;');

  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);

  // Safe live DB migration when an existing v1 pve_arena.db is opened
  function migrateLegacySchemaIfNeeded() {
    const matchSql = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='pve_matches'`).get()?.sql || '';
    const fighterSql = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='custom_ai_fighters'`).get()?.sql || '';
    const eloSql = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='human_elo_ratings'`).get()?.sql || '';

    const needsFighters = !fighterSql.includes('pve_xmas_gift');
    const needsMatches = !matchSql.includes('pve_xmas_gift') || !matchSql.includes('official_live_magpie');
    const needsElo = !eloSql.includes('pve_xmas_gift');
    if (!needsFighters && !needsMatches && !needsElo) return;

    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('PRAGMA legacy_alter_table = ON;');
    try {
      db.exec('BEGIN IMMEDIATE;');
      db.exec('DROP VIEW IF EXISTS v_pve_human_leaderboard;');
      db.exec('DROP VIEW IF EXISTS v_public_ai_fighters;');

      const rebuildTable = (tableName) => {
        const cols = db
          .prepare(`PRAGMA table_info(${tableName})`)
          .all()
          .map((c) => c.name);
        const colList = cols.map((c) => `"${c}"`).join(', ');
        db.exec(`ALTER TABLE "${tableName}" RENAME TO "${tableName}__v1_bak";`);
        db.exec(schemaSql);
        db.exec(`INSERT INTO "${tableName}" (${colList}) SELECT ${colList} FROM "${tableName}__v1_bak";`);
        db.exec(`DROP TABLE "${tableName}__v1_bak";`);
      };

      if (needsFighters) rebuildTable('custom_ai_fighters');
      if (needsMatches) rebuildTable('pve_matches');
      if (needsElo) rebuildTable('human_elo_ratings');

      // Re-apply indexes & views cleanly
      db.exec(schemaSql);
      db.exec('COMMIT;');
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch {}
      throw err;
    } finally {
      db.exec('PRAGMA legacy_alter_table = OFF;');
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  migrateLegacySchemaIfNeeded();

  // Idempotent seeding of 4 built-in public community AI fighters
  function seedPublicCommunityFighters() {
    const dummyUnloginableHash = 'scrypt$16384$8$1$00000000000000000000000000000000$' + 'ff'.repeat(64);
    db.prepare(`
      INSERT OR IGNORE INTO users (
        id, username, email, password_hash, display_name, avatar_seed, role, status
      ) VALUES (?, 'arena_official', NULL, ?, 'MotionArena 擂台官', 'arena_official', 'creator', 'active')
    `).run(SEED_COMMUNITY_USER_ID, dummyUnloginableHash);

    const insertFighter = db.prepare(`
      INSERT OR IGNORE INTO custom_ai_fighters (
        id, owner_user_id, name, tagline, game_scope, persona_prompt,
        provider_mode, model_id, base_url, temperature, is_public, share_slug,
        elo_rating, matches_played, wins, losses, draws
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, 1, ?, ?, ?, ?, ?, ?)
    `);

    for (const f of SEED_PUBLIC_FIGHTERS) {
      insertFighter.run(
        f.id,
        SEED_COMMUNITY_USER_ID,
        f.name,
        f.tagline,
        f.game_scope,
        f.persona_prompt,
        f.provider_mode,
        f.model_id,
        f.temperature,
        f.share_slug,
        f.elo_rating,
        f.matches_played,
        f.wins,
        f.losses,
        f.draws
      );
    }
  }

  seedPublicCommunityFighters();

  const sessionSecret = loadOrCreateSessionSecret(dataDir);
  const allowLocalByok = (options.allowLocalByok ?? (process.env.PVE_ALLOW_LOCAL_BYOK !== '0'));
  const rawOfficialUpstreamUrl =
    options.officialUpstreamUrl !== undefined
      ? options.officialUpstreamUrl
      : process.env.PVE_OFFICIAL_UPSTREAM_URL !== undefined
        ? process.env.PVE_OFFICIAL_UPSTREAM_URL
        : DEFAULT_MAGPIE_UPSTREAM_URL;
  const officialUpstreamUrl = String(rawOfficialUpstreamUrl || '').trim();
  const officialUpstreamKey = options.officialUpstreamKey ?? process.env.PVE_OFFICIAL_UPSTREAM_KEY ?? '';
  const authRateLimit = Number(options.authRateLimit ?? process.env.PVE_AUTH_RATE_LIMIT ?? 40);
  const moveRateLimit = Number(options.moveRateLimit ?? process.env.PVE_MOVE_RATE_LIMIT ?? 120);

  function isMagpieEndpoint(urlStr) {
    if (options.isMagpie === true) return true;
    if (!urlStr) return false;
    try {
      const u = new URL(urlStr);
      const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
      const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
      return isLoopback && String(u.port) === '3425';
    } catch {
      return false;
    }
  }

  let cachedUpstreamProbe = null;
  let cachedUpstreamProbeAt = 0;

  async function probeOfficialUpstream({ force = false } = {}) {
    if (!officialUpstreamUrl) {
      return {
        available: false,
        url: '',
        models_count: 0,
        mode: 'official_sandbox_sim',
        is_magpie: false,
        mapped_models: MAGPIE_MODEL_MAP,
      };
    }

    const now = Date.now();
    if (!force && cachedUpstreamProbe && now - cachedUpstreamProbeAt < MAGPIE_PROBE_CACHE_TTL_MS) {
      return cachedUpstreamProbe;
    }

    const cleanBase = redactBaseUrl(officialUpstreamUrl);
    const modelsEndpoint = cleanBase.endsWith('/models')
      ? cleanBase
      : cleanBase.endsWith('/chat/completions')
        ? cleanBase.replace(/\/chat\/completions$/, '/models')
        : `${cleanBase}/models`;
    const baseIsMagpie = isMagpieEndpoint(cleanBase);

    try {
      const headers = { Accept: 'application/json' };
      if (officialUpstreamKey) headers.Authorization = `Bearer ${officialUpstreamKey}`;
      const res = await fetch(modelsEndpoint, {
        method: 'GET',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(MAGPIE_PROBE_TIMEOUT_MS),
      });
      if (!res.ok) {
        const result = {
          available: false,
          url: cleanBase,
          models_count: 0,
          mode: 'official_sandbox_sim',
          is_magpie: baseIsMagpie,
          mapped_models: MAGPIE_MODEL_MAP,
        };
        cachedUpstreamProbe = result;
        cachedUpstreamProbeAt = now;
        return result;
      }
      const data = await res.json();
      const list = Array.isArray(data?.data) ? data.data : [];
      const hasMagpieMarkers = list.some(
        (m) => String(m?.id || '').startsWith('auto/') || Boolean(m?.magpie_label)
      );
      const isMagpie = baseIsMagpie || hasMagpieMarkers;
      const result = {
        available: true,
        url: cleanBase,
        models_count: list.length,
        mode: isMagpie ? 'official_live_magpie' : 'official_live_llm',
        is_magpie: isMagpie,
        mapped_models: MAGPIE_MODEL_MAP,
      };
      cachedUpstreamProbe = result;
      cachedUpstreamProbeAt = now;
      return result;
    } catch {
      const result = {
        available: false,
        url: cleanBase,
        models_count: 0,
        mode: 'official_sandbox_sim',
        is_magpie: baseIsMagpie,
        mapped_models: MAGPIE_MODEL_MAP,
      };
      cachedUpstreamProbe = result;
      cachedUpstreamProbeAt = now;
      return result;
    }
  }

  const rateLimiter = new RateLimiter();
  const inFlightMatches = new Set();

  // Transaction helper (serializes writers cleanly under SQLite WAL)
  function runImmediateTx(fn) {
    db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      db.exec('COMMIT;');
      return result;
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch {}
      throw err;
    }
  }

  // Crash-safe stale hold sweeper
  function sweepStaleHolds() {
    const staleHolds = db
      .prepare(`
        SELECT h.*
        FROM quota_ledger h
        WHERE h.entry_type = 'hold'
          AND h.hold_expires_at IS NOT NULL
          AND h.hold_expires_at <= CURRENT_TIMESTAMP
          AND NOT EXISTS (
            SELECT 1 FROM quota_ledger c
            WHERE c.hold_ref_id = h.id AND c.entry_type IN ('settle', 'refund')
          )
      `)
      .all();

    for (const hold of staleHolds) {
      const amount = Math.abs(Number(hold.available_delta));
      if (amount <= 0) continue;
      try {
        runImmediateTx(() => {
          const exists = db
            .prepare(`SELECT 1 FROM quota_ledger WHERE hold_ref_id = ? AND entry_type IN ('settle', 'refund') LIMIT 1`)
            .get(hold.id);
          if (exists) return;
          const upd = db
            .prepare(`
              UPDATE quota_wallets
              SET held_credits = held_credits - ?,
                  available_credits = available_credits + ?,
                  version = version + 1,
                  updated_at = CURRENT_TIMESTAMP
              WHERE user_id = ? AND held_credits >= ?
            `)
            .run(amount, amount, hold.user_id, amount);
          if (upd.changes === 0) return;
          const wallet = db
            .prepare(`SELECT available_credits, held_credits FROM quota_wallets WHERE user_id = ?`)
            .get(hold.user_id);
          db.prepare(`
            INSERT INTO quota_ledger (
              id, user_id, match_id, entry_type, available_delta, held_delta,
              available_after, held_after, model_id, provider_mode, is_sandbox_demo,
              idempotency_key, hold_ref_id, note
            ) VALUES (?, ?, ?, 'refund', ?, ?, ?, ?, ?, 'official', 0, ?, ?, ?)
          `).run(
            `ldg_${crypto.randomUUID()}`,
            hold.user_id,
            hold.match_id || null,
            amount,
            -amount,
            wallet.available_credits,
            wallet.held_credits,
            hold.model_id || null,
            `sweep_refund:${hold.id}`,
            hold.id,
            'stale_hold_auto_refund'
          );
        });
      } catch {
        // ignore concurrent race
      }
    }
  }

  sweepStaleHolds();
  const sweepTimer = setInterval(sweepStaleHolds, 60_000);
  sweepTimer.unref?.();

  // ---- DB Queries ----

  function getPublicUser(row) {
    if (!row) return null;
    return {
      id: row.id,
      username: row.username,
      display_name: row.display_name,
      email: row.email || null,
      avatar_seed: row.avatar_seed || '',
      role: row.role,
      created_at: row.created_at,
    };
  }

  function getWallet(userId) {
    const row = db
      .prepare(`
        SELECT user_id, plan_tier, available_credits, held_credits,
               lifetime_granted, lifetime_spent, daily_free_refill_quota,
               last_daily_refill_date, version, updated_at
        FROM quota_wallets
        WHERE user_id = ?
      `)
      .get(userId);
    return row ? { ...row } : null;
  }

  function getUserEloSummary(userId) {
    const rows = db
      .prepare(`
        SELECT game_id, elo_rating, peak_elo, matches_played, wins, losses, draws,
               win_streak, best_win_streak, updated_at
        FROM human_elo_ratings
        WHERE user_id = ?
      `)
      .all(userId);
    const byGame = {};
    let overall = {
      game_id: 'overall',
      elo_rating: 1200,
      peak_elo: 1200,
      matches_played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      win_streak: 0,
      best_win_streak: 0,
    };
    for (const r of rows) {
      if (r.game_id === 'overall') {
        overall = { ...r };
      } else {
        byGame[r.game_id] = { ...r };
      }
    }
    return { overall, by_game: byGame };
  }

  function authenticateRequest(req) {
    const cookies = parseCookies(req);
    const signedCookie = cookies[SESSION_COOKIE_NAME];
    if (!signedCookie) return null;
    const rawToken = verifySignedSessionCookie(signedCookie, sessionSecret);
    if (!rawToken) return null;
    const tokenHash = sha256Hex(rawToken);
    const row = db
      .prepare(`
        SELECT s.id AS session_id, u.*
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
          AND s.revoked_at IS NULL
          AND s.expires_at > CURRENT_TIMESTAMP
          AND u.status = 'active'
      `)
      .get(tokenHash);
    if (!row) return null;
    try {
      db.prepare(`UPDATE sessions SET last_seen_at = CURRENT_TIMESTAMP WHERE id = ?`).run(row.session_id);
    } catch {
      // non-fatal
    }
    return { sessionId: row.session_id, user: getPublicUser(row) };
  }

  function createSessionForUser(userId, req) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256Hex(rawToken);
    const sessionId = `ses_${crypto.randomUUID()}`;
    const ipHash = sha256Hex(getClientIp(req)).slice(0, 24);
    const ua = sanitizeText(req.headers['user-agent'] || '', 160);
    const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000)
      .toISOString()
      .replace('T', ' ')
      .slice(0, 19);

    db.prepare(`
      INSERT INTO sessions (id, user_id, token_hash, ip_hash, user_agent, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(sessionId, userId, tokenHash, ipHash, ua, expiresAt);

    const signed = signSessionToken(rawToken, sessionSecret);
    return buildSetCookieHeader(signed, req, SESSION_TTL_SECONDS);
  }

  function formatMatch(row) {
    if (!row) return null;
    const out = { ...row };
    delete out.state_json;
    out.is_ranked = Boolean(row.is_ranked);
    return out;
  }

  function formatFighter(row, currentUserId = null) {
    if (!row) return null;
    const played = Number(row.matches_played || 0);
    const wins = Number(row.wins || 0);
    const winRate = played > 0 ? Math.round((1000 * wins) / played) / 10 : 0;
    const id = row.id || row.fighter_id;
    const elo = Number(row.elo_rating ?? row.fighter_elo ?? 1200);
    return {
      id,
      fighter_id: id,
      owner_user_id: row.owner_user_id || null,
      is_mine: Boolean(currentUserId && row.owner_user_id === currentUserId),
      is_builtin: row.owner_user_id === SEED_COMMUNITY_USER_ID || row.creator_username === 'arena_official',
      name: row.name,
      tagline: row.tagline || '',
      game_scope: row.game_scope,
      persona_prompt: row.persona_prompt || '',
      provider_mode: row.provider_mode,
      model_id: row.model_id,
      base_url: row.base_url || '',
      temperature: Number(row.temperature ?? 0.4),
      is_public: row.is_public !== undefined ? Boolean(row.is_public) : true,
      share_slug: row.share_slug || null,
      elo_rating: elo,
      fighter_elo: elo,
      matches_played: played,
      wins,
      losses: Number(row.losses || 0),
      draws: Number(row.draws || 0),
      win_rate: winRate,
      creator_username: row.creator_username || null,
      creator_display_name: row.creator_display_name || null,
      created_at: row.created_at,
      updated_at: row.updated_at || row.created_at,
    };
  }

  function getCatalogModel(modelId) {
    return db
      .prepare(`
        SELECT model_id, display_name, provider_group, tier, credit_cost_per_turn,
               requires_auth, max_output_tokens, base_elo, is_active
        FROM model_catalog
        WHERE model_id = ? AND is_active = 1
      `)
      .get(modelId);
  }

  function upsertHumanElo(userId, gameId, opponentElo, outcomeScore, matchId, repeatDampen) {
    const existing = db
      .prepare(`SELECT * FROM human_elo_ratings WHERE user_id = ? AND game_id = ?`)
      .get(userId, gameId);

    const before = existing ? existing.elo_rating : 1200;
    const played = existing ? existing.matches_played : 0;
    const delta = computeEloDelta(before, opponentElo, outcomeScore, played, repeatDampen);
    const after = Math.max(100, before + delta);
    const peak = Math.max(existing ? existing.peak_elo : 1200, after);
    const wins = (existing ? existing.wins : 0) + (outcomeScore === 1 ? 1 : 0);
    const losses = (existing ? existing.losses : 0) + (outcomeScore === 0 ? 1 : 0);
    const draws = (existing ? existing.draws : 0) + (outcomeScore === 0.5 ? 1 : 0);
    const winStreak = outcomeScore === 1 ? (existing ? existing.win_streak : 0) + 1 : 0;
    const bestWinStreak = Math.max(existing ? existing.best_win_streak : 0, winStreak);

    if (existing) {
      db.prepare(`
        UPDATE human_elo_ratings
        SET elo_rating = ?, peak_elo = ?, matches_played = ?, wins = ?, losses = ?, draws = ?,
            win_streak = ?, best_win_streak = ?, last_match_id = ?, updated_at = CURRENT_TIMESTAMP
        WHERE user_id = ? AND game_id = ?
      `).run(after, peak, played + 1, wins, losses, draws, winStreak, bestWinStreak, matchId, userId, gameId);
    } else {
      db.prepare(`
        INSERT INTO human_elo_ratings (
          user_id, game_id, elo_rating, peak_elo, matches_played, wins, losses, draws,
          win_streak, best_win_streak, last_match_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(userId, gameId, after, peak, 1, wins, losses, draws, winStreak, bestWinStreak, matchId);
    }

    return { before, after, delta, peak, matches_played: played + 1 };
  }

  // ---- Route Handlers ----

  async function handleRegister(req, res) {
    const ip = getClientIp(req);
    const rl = rateLimiter.check(`auth:${ip}`, authRateLimit, 15 * 60_000);
    if (!rl.allowed) {
      return sendError(res, 429, 'RATE_LIMITED', '请求过于频繁，请稍后再试。', { retry_after: rl.retryAfterSec });
    }

    const body = await readJsonBody(req);
    const username = sanitizeText(body.username, 32);
    const password = String(body.password || '');
    const displayName = sanitizeText(body.display_name || username, 48);
    const emailRaw = sanitizeText(body.email || '', 120);
    const email = emailRaw ? emailRaw.toLowerCase() : null;

    if (!/^[a-zA-Z0-9_\u4e00-\u9fa5.-]{2,32}$/.test(username)) {
      return sendError(res, 400, 'VALIDATION_ERROR', '用户名需为 2-32 位中英文、数字或下划线。');
    }
    if (password.length < 6 || password.length > 128) {
      return sendError(res, 400, 'VALIDATION_ERROR', '密码长度需在 6-128 位之间。');
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendError(res, 400, 'VALIDATION_ERROR', '邮箱格式无效。');
    }

    const passwordHash = hashPassword(password);
    const userId = `usr_${crypto.randomUUID()}`;
    const avatarSeed = sha256Hex(username).slice(0, 12);

    try {
      runImmediateTx(() => {
        db.prepare(`
          INSERT INTO users (id, username, email, password_hash, display_name, avatar_seed, role, status)
          VALUES (?, ?, ?, ?, ?, ?, 'player', 'active')
        `).run(userId, username, email, passwordHash, displayName, avatarSeed);

        db.prepare(`
          INSERT INTO quota_wallets (
            user_id, plan_tier, available_credits, held_credits,
            lifetime_granted, lifetime_spent, daily_free_refill_quota, version
          ) VALUES (?, 'free', ?, 0, ?, 0, 20, 1)
        `).run(userId, STARTER_CREDITS, STARTER_CREDITS);

        db.prepare(`
          INSERT INTO quota_ledger (
            id, user_id, entry_type, available_delta, held_delta,
            available_after, held_after, provider_mode, is_sandbox_demo,
            idempotency_key, note
          ) VALUES (?, ?, 'starter_grant', ?, 0, ?, 0, 'system', 0, ?, ?)
        `).run(
          `ldg_${crypto.randomUUID()}`,
          userId,
          STARTER_CREDITS,
          STARTER_CREDITS,
          `starter:${userId}`,
          '新用户注册赠送 100 点官方体验额度'
        );

        db.prepare(`
          INSERT INTO human_elo_ratings (user_id, game_id, elo_rating, peak_elo)
          VALUES (?, 'overall', 1200, 1200)
        `).run(userId);
      });
    } catch (err) {
      const msg = String(err?.message || '');
      if (msg.includes('UNIQUE') || msg.includes('unique')) {
        return sendError(res, 409, 'USER_EXISTS', '该用户名或邮箱已被注册，请更换或直接登录。');
      }
      throw err;
    }

    const cookieHeader = createSessionForUser(userId, req);
    const userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId);
    return sendJson(
      res,
      201,
      {
        authenticated: true,
        mode: 'account',
        user: getPublicUser(userRow),
        wallet: getWallet(userId),
        elo: getUserEloSummary(userId),
      },
      { 'Set-Cookie': cookieHeader }
    );
  }

  async function handleLogin(req, res) {
    const ip = getClientIp(req);
    const rl = rateLimiter.check(`auth:${ip}`, authRateLimit, 15 * 60_000);
    if (!rl.allowed) {
      return sendError(res, 429, 'RATE_LIMITED', '登录尝试过于频繁，请稍后再试。', { retry_after: rl.retryAfterSec });
    }

    const body = await readJsonBody(req);
    const identifier = sanitizeText(body.username || body.email || '', 120);
    const password = String(body.password || '');
    if (!identifier || !password) {
      return sendError(res, 400, 'VALIDATION_ERROR', '请输入用户名与密码。');
    }

    const userRow = db
      .prepare(`SELECT * FROM users WHERE (username = ? OR email = ?) AND status = 'active'`)
      .get(identifier, identifier.toLowerCase());

    // Constant-time password verification (dummy hash when user missing)
    const dummyHash = 'scrypt$16384$8$1$00112233445566778899aabbccddeeff$' + '00'.repeat(64);
    const valid = userRow ? verifyPassword(password, userRow.password_hash) : (verifyPassword(password, dummyHash), false);

    if (!valid || !userRow) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', '用户名或密码错误。');
    }

    const cookieHeader = createSessionForUser(userRow.id, req);
    return sendJson(
      res,
      200,
      {
        authenticated: true,
        mode: 'account',
        user: getPublicUser(userRow),
        wallet: getWallet(userRow.id),
        elo: getUserEloSummary(userRow.id),
      },
      { 'Set-Cookie': cookieHeader }
    );
  }

  function handleLogout(req, res) {
    const auth = authenticateRequest(req);
    if (auth) {
      db.prepare(`UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?`).run(auth.sessionId);
    }
    const clearCookie = buildSetCookieHeader('', req, 0);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
  }

  function handleMe(req, res) {
    const auth = authenticateRequest(req);
    if (!auth) {
      return sendJson(res, 200, {
        authenticated: false,
        mode: 'guest',
        user: null,
        wallet: null,
        elo: null,
      });
    }
    return sendJson(res, 200, {
      authenticated: true,
      mode: 'account',
      user: auth.user,
      wallet: getWallet(auth.user.id),
      elo: getUserEloSummary(auth.user.id),
    });
  }

  async function handleGetModels(_req, res) {
    const rows = db
      .prepare(`
        SELECT model_id, display_name, provider_group, tier, credit_cost_per_turn,
               requires_auth, max_output_tokens, base_elo
        FROM model_catalog
        WHERE is_active = 1
        ORDER BY credit_cost_per_turn ASC, base_elo DESC
      `)
      .all();
    const models = rows.map((r) => ({
      ...r,
      requires_auth: Boolean(r.requires_auth),
      magpie_model_id: MAGPIE_MODEL_MAP[r.model_id] || null,
      description_zh: MODEL_DESCRIPTIONS_ZH[r.model_id] || `${r.display_name} 官方托管模型`,
    }));
    const upstream = await probeOfficialUpstream({ force: false });
    return sendJson(res, 200, {
      models,
      byok_presets: BYOK_PRESETS,
      debate_topics: DEBATE_TOPICS,
      games: [...VALID_GAMES],
      official_upstream_mode: upstream.mode,
      official_upstream: {
        available: upstream.available,
        url: upstream.url,
        models_count: upstream.models_count,
        mode: upstream.mode,
      },
    });
  }

  function handleGetWallet(req, res) {
    const auth = authenticateRequest(req);
    if (!auth) {
      return sendError(res, 401, 'AUTH_REQUIRED', '查看官方额度与账单明细需要先登录账号。');
    }
    const wallet = getWallet(auth.user.id);
    const ledgerRows = db
      .prepare(`
        SELECT id, user_id, match_id, turn_id, entry_type, available_delta, held_delta,
               available_after, held_after, model_id, provider_mode, is_sandbox_demo,
               idempotency_key, hold_ref_id, note, created_at
        FROM quota_ledger
        WHERE user_id = ?
        ORDER BY rowid DESC
        LIMIT 50
      `)
      .all(auth.user.id)
      .map((r) => ({ ...r, is_sandbox_demo: Boolean(r.is_sandbox_demo) }));

    return sendJson(res, 200, {
      wallet,
      balance: wallet.available_credits,
      tier: wallet.plan_tier,
      ledger: ledgerRows,
      quota_ledger: ledgerRows,
    });
  }

  async function handleTopupDemo(req, res) {
    const auth = authenticateRequest(req);
    if (!auth) {
      return sendError(res, 401, 'AUTH_REQUIRED', '充值体验点数需要先登录账号。');
    }
    const body = await readJsonBody(req);
    const amount = body.amount == null ? 100 : Number(body.amount);
    if (!Number.isInteger(amount) || amount < 1 || amount > 500) {
      return sendError(res, 400, 'VALIDATION_ERROR', '沙盒体验充值额度须为 1-500 之间的整数。');
    }

    const ledgerId = `ldg_${crypto.randomUUID()}`;
    const result = runImmediateTx(() => {
      db.prepare(`
        UPDATE quota_wallets
        SET available_credits = available_credits + ?,
            lifetime_granted = lifetime_granted + ?,
            version = version + 1,
            updated_at = CURRENT_TIMESTAMP
        WHERE user_id = ?
      `).run(amount, amount, auth.user.id);

      const wallet = getWallet(auth.user.id);
      db.prepare(`
        INSERT INTO quota_ledger (
          id, user_id, entry_type, available_delta, held_delta,
          available_after, held_after, provider_mode, is_sandbox_demo,
          idempotency_key, note
        ) VALUES (?, ?, 'topup_demo', ?, 0, ?, ?, 'system', 1, ?, ?)
      `).run(
        ledgerId,
        auth.user.id,
        amount,
        wallet.available_credits,
        wallet.held_credits,
        `topup_demo:${auth.user.id}:${crypto.randomUUID()}`,
        '沙盒体验点数充值（非真实支付）'
      );

      const entry = db.prepare(`SELECT * FROM quota_ledger WHERE id = ?`).get(ledgerId);
      return { wallet, ledger_entry: { ...entry, is_sandbox_demo: true } };
    });

    return sendJson(res, 200, {
      sandbox_demo: true,
      notice: '沙盒体验点数仅用于本地测试，不涉及真实资金支付。',
      added_credits: amount,
      wallet: result.wallet,
      ledger_entry: result.ledger_entry,
    });
  }

  function handleListPublicFighters(req, res, urlObj) {
    const auth = authenticateRequest(req);
    const userId = auth?.user?.id || null;
    const gameFilter = sanitizeText(
      urlObj.searchParams.get('game_id') || urlObj.searchParams.get('game_scope') || '',
      64
    );
    let rows;
    if (gameFilter && gameFilter !== 'all' && gameFilter !== 'overall' && VALID_GAMES.has(gameFilter)) {
      rows = db
        .prepare(`
          SELECT f.*, u.username AS creator_username, u.display_name AS creator_display_name
          FROM custom_ai_fighters f
          JOIN users u ON u.id = f.owner_user_id
          WHERE f.is_public = 1 AND u.status = 'active'
            AND (f.game_scope = 'all' OR f.game_scope = ?)
          ORDER BY f.elo_rating DESC, f.wins DESC, f.created_at DESC
          LIMIT 60
        `)
        .all(gameFilter);
    } else {
      rows = db
        .prepare(`
          SELECT f.*, u.username AS creator_username, u.display_name AS creator_display_name
          FROM custom_ai_fighters f
          JOIN users u ON u.id = f.owner_user_id
          WHERE f.is_public = 1 AND u.status = 'active'
          ORDER BY f.elo_rating DESC, f.wins DESC, f.created_at DESC
          LIMIT 60
        `)
        .all();
    }
    return sendJson(res, 200, {
      fighters: rows.map((r) => formatFighter(r, userId)),
      total: rows.length,
    });
  }

  function handleListFighters(req, res, urlObj) {
    const auth = authenticateRequest(req);
    const scope = urlObj.searchParams.get('scope') || 'all';
    const userId = auth?.user?.id || null;
    let rows = [];

    if (scope === 'mine') {
      if (!userId) {
        return sendJson(res, 200, { fighters: [], scope: 'mine', mode: 'guest' });
      }
      rows = db
        .prepare(`SELECT * FROM custom_ai_fighters WHERE owner_user_id = ? ORDER BY created_at DESC`)
        .all(userId);
    } else if (scope === 'public') {
      rows = db
        .prepare(`SELECT * FROM custom_ai_fighters WHERE is_public = 1 ORDER BY elo_rating DESC, created_at DESC LIMIT 50`)
        .all();
    } else if (userId) {
      rows = db
        .prepare(`
          SELECT * FROM custom_ai_fighters
          WHERE owner_user_id = ? OR is_public = 1
          ORDER BY CASE WHEN owner_user_id = ? THEN 0 ELSE 1 END, elo_rating DESC, created_at DESC
          LIMIT 80
        `)
        .all(userId, userId);
    } else {
      rows = db
        .prepare(`SELECT * FROM custom_ai_fighters WHERE is_public = 1 ORDER BY elo_rating DESC, created_at DESC LIMIT 50`)
        .all();
    }

    return sendJson(res, 200, {
      fighters: rows.map((r) => formatFighter(r, userId)),
    });
  }

  async function handleCreateFighter(req, res) {
    const auth = authenticateRequest(req);
    if (!auth) {
      return sendError(res, 401, 'AUTH_REQUIRED', '云端保存自定义 AI 选手需要登录账号；游客可直接在 BYOK 面板填写人设即时对战。');
    }
    const body = await readJsonBody(req);

    // Zero-knowledge BYOK guarantee: NEVER persist any user API key fields
    const name = sanitizeText(body.name, 64);
    const tagline = sanitizeText(body.tagline || '', 140);
    const gameScope = VALID_FIGHTER_SCOPES.has(body.game_scope) ? body.game_scope : 'all';
    const personaPrompt = sanitizeText(body.persona_prompt, 1600, true);
    const providerMode = VALID_PROVIDER_MODES.has(body.provider_mode) ? body.provider_mode : '';
    const modelId = sanitizeText(body.model_id, 128);
    const temperature = Math.max(0, Math.min(1.5, Number.isFinite(Number(body.temperature)) ? Number(body.temperature) : 0.4));
    const isPublic = body.is_public ? 1 : 0;

    if (!name || name.length < 1) {
      return sendError(res, 400, 'VALIDATION_ERROR', '请填写自定义 AI 选手名称（1-64 字）。');
    }
    if (!personaPrompt || personaPrompt.length < 1) {
      return sendError(res, 400, 'VALIDATION_ERROR', '请填写 AI 选手性格或战术 System Prompt（1-1600 字）。');
    }
    if (!providerMode) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'provider_mode 必须是 official 或 byok。');
    }
    if (!modelId) {
      return sendError(res, 400, 'VALIDATION_ERROR', '请指定 model_id。');
    }

    let safeBaseUrl = '';
    if (providerMode === 'official') {
      const cat = getCatalogModel(modelId);
      if (!cat) {
        return sendError(res, 400, 'VALIDATION_ERROR', `未知的官方托管模型: ${modelId}`);
      }
    } else {
      const rawUrl = String(body.base_url || 'demo://offline').trim();
      const check = validateOutboundBaseUrl(rawUrl, allowLocalByok);
      if (!check.ok) {
        return sendError(res, 400, 'VALIDATION_ERROR', check.message);
      }
      safeBaseUrl = check.normalized;
    }

    const fighterId = `fgt_${crypto.randomUUID()}`;
    const shareSlug = isPublic ? `f_${crypto.randomBytes(5).toString('hex')}` : null;

    db.prepare(`
      INSERT INTO custom_ai_fighters (
        id, owner_user_id, name, tagline, game_scope, persona_prompt,
        provider_mode, model_id, base_url, temperature, is_public, share_slug
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      fighterId,
      auth.user.id,
      name,
      tagline,
      gameScope,
      personaPrompt,
      providerMode,
      modelId,
      safeBaseUrl,
      temperature,
      isPublic,
      shareSlug
    );

    const row = db.prepare(`SELECT * FROM custom_ai_fighters WHERE id = ?`).get(fighterId);
    return sendJson(res, 201, { fighter: formatFighter(row, auth.user.id) });
  }

  function handleDeleteFighter(req, res, fighterId) {
    const auth = authenticateRequest(req);
    if (!auth) {
      return sendError(res, 401, 'AUTH_REQUIRED', '删除自定义 AI 选手需要先登录账号。');
    }
    const existing = db.prepare(`SELECT id, owner_user_id FROM custom_ai_fighters WHERE id = ?`).get(fighterId);
    if (!existing) {
      return sendError(res, 404, 'NOT_FOUND', '未找到指定的自定义 AI 选手。');
    }
    if (existing.owner_user_id !== auth.user.id) {
      return sendError(res, 403, 'FORBIDDEN', '仅创建者本人可删除该自定义 AI 选手。');
    }
    db.prepare(`DELETE FROM custom_ai_fighters WHERE id = ?`).run(fighterId);
    return sendJson(res, 200, { deleted: true, id: fighterId });
  }

  async function handleCreateMatch(req, res) {
    const ip = getClientIp(req);
    const rl = rateLimiter.check(`create_match:${ip}`, moveRateLimit, 5 * 60_000);
    if (!rl.allowed) {
      return sendError(res, 429, 'RATE_LIMITED', '开局过于频繁，请稍后再试。', { retry_after: rl.retryAfterSec });
    }

    const auth = authenticateRequest(req);
    const body = await readJsonBody(req);

    const gameId = String(body.game_id || '').trim();
    if (!VALID_GAMES.has(gameId)) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'game_id 必须是 pve_gomoku、pve_gametheory、pve_debate、pve_xmas_gift、pve_blizzard 或 pve_magic_tower。'
      );
    }

    const rawEngineMode = body.engine_mode != null ? String(body.engine_mode).toLowerCase().trim() : '';
    if (rawEngineMode && !VALID_ENGINE_MODES.has(rawEngineMode)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'engine_mode 必须是 auto、live 或 sandbox。');
    }
    const effectiveEngineMode = rawEngineMode || (officialUpstreamUrl ? 'auto' : 'sandbox');

    // Optional Custom AI Fighter lookup
    let fighter = null;
    if (body.fighter_id) {
      fighter = db.prepare(`SELECT * FROM custom_ai_fighters WHERE id = ?`).get(String(body.fighter_id));
      if (!fighter) {
        return sendError(res, 404, 'NOT_FOUND', '指定的自定义 AI 选手不存在。');
      }
      if (!fighter.is_public && (!auth || fighter.owner_user_id !== auth.user.id)) {
        return sendError(res, 403, 'FORBIDDEN', '无权挑战他人的私密自定义 AI 选手。');
      }
    }

    const providerMode = String(body.provider_mode || fighter?.provider_mode || 'official').trim();
    if (!VALID_PROVIDER_MODES.has(providerMode)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'provider_mode 必须是 official 或 byok。');
    }

    let modelId = sanitizeText(body.model_id || fighter?.model_id || '', 128);
    let baseUrlRedacted = '';
    let costPerTurn = 0;
    let aiBackend = 'official_sandbox_sim';
    let billingMode = 'free_demo';
    let wallet = auth ? getWallet(auth.user.id) : null;

    if (providerMode === 'official') {
      if (!modelId) modelId = 'free_demo';
      const catalogModel = getCatalogModel(modelId);
      if (!catalogModel) {
        return sendError(res, 400, 'VALIDATION_ERROR', `未知的官方托管模型: ${modelId}`);
      }
      costPerTurn = catalogModel.credit_cost_per_turn;

      // STRICT TRACK 1 AUTH & QUOTA GATE
      if (catalogModel.requires_auth === 1 || costPerTurn > 0) {
        if (!auth) {
          return sendError(
            res,
            401,
            'AUTH_REQUIRED',
            `使用官方托管模型 ${catalogModel.display_name}（${costPerTurn} 点/回合）需要登录账号；游客可免费使用「自带订阅 / BYOK」通道或「官方沙盒试玩」。`
          );
        }
        if (!wallet || wallet.available_credits < costPerTurn) {
          return sendError(
            res,
            402,
            'INSUFFICIENT_QUOTA',
            `官方额度不足：当前可用 ${wallet?.available_credits ?? 0} 点，${catalogModel.display_name} 每回合需 ${costPerTurn} 点。`,
            {
              available_credits: wallet?.available_credits ?? 0,
              required_credits: costPerTurn,
            }
          );
        }
        billingMode = 'official_quota';
        if (effectiveEngineMode === 'sandbox') {
          aiBackend = 'official_sandbox_sim';
        } else if (!officialUpstreamUrl) {
          if (effectiveEngineMode === 'live') {
            return sendError(
              res,
              503,
              'UPSTREAM_UNAVAILABLE',
              '当前未配置官方大模型上游网关，无法启用 live 模式；请切换 sandbox 模式或启动 Magpie 网关。'
            );
          }
          aiBackend = 'official_sandbox_sim';
        } else if (isMagpieEndpoint(officialUpstreamUrl)) {
          if (effectiveEngineMode === 'live') {
            aiBackend = 'official_live_magpie';
          } else {
            const probe = await probeOfficialUpstream({ force: false });
            aiBackend = probe.available ? 'official_live_magpie' : 'official_sandbox_sim';
          }
        } else {
          // Custom configured OpenAI-compatible official upstream
          aiBackend = 'official_live_llm';
        }
      } else {
        billingMode = 'free_demo';
        aiBackend = 'official_sandbox_sim';
      }
    } else {
      // TRACK 2 BYOK — GUEST ALLOWED WITHOUT LOGIN, 0 PLATFORM CREDITS!
      const rawBaseUrl = String((body.base_url && String(body.base_url).trim()) || fighter?.base_url || 'demo://offline').trim() || 'demo://offline';
      const urlCheck = validateOutboundBaseUrl(rawBaseUrl, allowLocalByok);
      if (!urlCheck.ok) {
        return sendError(res, 400, 'VALIDATION_ERROR', urlCheck.message);
      }
      baseUrlRedacted = urlCheck.normalized;
      if (!modelId) {
        modelId = urlCheck.mode === 'offline' ? 'byok-local-demo' : '';
      }
      if (!modelId) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'BYOK 直连模式必须提供 model_id。');
      }
      costPerTurn = 0;
      billingMode = 'byok_zero_fee';
      aiBackend = urlCheck.mode === 'offline' ? 'byok_offline_demo' : 'byok_live_llm';
    }

    const opponentName = sanitizeText(
      body.opponent_name || fighter?.name || (providerMode === 'byok' ? `BYOK · ${modelId}` : modelId),
      80
    );
    const personaPrompt = sanitizeText(body.persona_prompt ?? fighter?.persona_prompt ?? '', 1600, true);
    const guestSessionId = auth
      ? null
      : sanitizeText(body.guest_session_id || `gst_${crypto.randomUUID()}`, 64);

    // Self-sparring own custom fighter is unranked to prevent Elo farming
    const isSelfSpar = Boolean(auth && fighter && fighter.owner_user_id === auth.user.id);
    const isRanked = auth && !isSelfSpar ? 1 : 0;

    const initialState = initGameState(gameId, {
      debate_topic_index: body.debate_topic_index,
      custom_topic: body.custom_topic,
      opponent_name: opponentName,
      seed: body.seed,
    });

    const matchId = `mch_${crypto.randomUUID()}`;
    const shareSlug = `m_${crypto.randomBytes(5).toString('hex')}`;

    db.prepare(`
      INSERT INTO pve_matches (
        id, game_id, user_id, guest_session_id, provider_mode, model_id,
        base_url_redacted, fighter_id, opponent_name, persona_prompt_snapshot,
        ai_backend, is_ranked, status, state_json, share_slug
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(
      matchId,
      gameId,
      auth ? auth.user.id : null,
      guestSessionId,
      providerMode,
      modelId,
      baseUrlRedacted,
      fighter ? fighter.id : null,
      opponentName,
      personaPrompt,
      aiBackend,
      isRanked,
      JSON.stringify(initialState),
      shareSlug
    );

    const row = db.prepare(`SELECT * FROM pve_matches WHERE id = ?`).get(matchId);
    return sendJson(res, 201, {
      match: formatMatch(row),
      state: publicGameState(gameId, initialState),
      engine_mode: effectiveEngineMode,
      cost_per_turn: costPerTurn,
      billing_mode: billingMode,
      guest_session_id: guestSessionId,
      remaining_balance: wallet ? wallet.available_credits : null,
    });
  }

  async function handleMatchMove(req, res, matchId) {
    const ip = getClientIp(req);
    const rl = rateLimiter.check(`move:${ip}`, moveRateLimit, 5 * 60_000);
    if (!rl.allowed) {
      return sendError(res, 429, 'RATE_LIMITED', '出招过于频繁，请稍后再试。', { retry_after: rl.retryAfterSec });
    }

    const auth = authenticateRequest(req);
    const match = db.prepare(`SELECT * FROM pve_matches WHERE id = ?`).get(matchId);
    if (!match) {
      return sendError(res, 404, 'NOT_FOUND', '对局不存在。');
    }

    if (match.user_id) {
      if (!auth) {
        return sendError(res, 401, 'AUTH_REQUIRED', '该对局绑定了登录账号，请先登录后继续。');
      }
      if (auth.user.id !== match.user_id) {
        return sendError(res, 403, 'FORBIDDEN', '无权操作他人的对局。');
      }
    }

    if (match.status !== 'active') {
      return sendError(res, 409, 'MATCH_ALREADY_ENDED', '该对局已结束，请重新开局。');
    }

    if (inFlightMatches.has(matchId)) {
      return sendError(res, 409, 'TURN_IN_FLIGHT', 'AI 正在思考上一回合，请稍候。');
    }

    inFlightMatches.add(matchId);
    let holdRecord = null;

    try {
      const body = await readJsonBody(req);
      const rawMove = body.move && typeof body.move === 'object' ? body.move : body;
      const state = JSON.parse(match.state_json || '{}');

      // Validate human move per game
      let humanMove;
      let stateAfterHuman = structuredClone(state);
      let matchEndedByHuman = false;
      let skipAiInference = false;
      let winner = null;
      let humanScore = match.human_score;
      let aiScore = match.ai_score;
      let xmasHumanEvent = null;
      let blizzardVoiceSeatId = 'AI_BOSS';

      if (match.game_id === 'pve_gomoku') {
        const row = Number(rawMove.row);
        const col = Number(rawMove.col);
        if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || row > 8 || col < 0 || col > 8) {
          return sendError(res, 400, 'VALIDATION_ERROR', '五子棋落子坐标 (row, col) 必须为 0-8 的整数。');
        }
        if (stateAfterHuman.board[row][col] !== 0) {
          return sendError(res, 400, 'VALIDATION_ERROR', `坐标 (${row}, ${col}) 已有棋子，请选择空位。`);
        }
        humanMove = { row, col };
        stateAfterHuman.board[row][col] = 1;
        stateAfterHuman.move_count = (stateAfterHuman.move_count || 0) + 1;
        stateAfterHuman.last_move = { row, col, actor: 'human' };

        const winLine = checkGomokuWin(stateAfterHuman.board, row, col, 1);
        if (winLine) {
          stateAfterHuman.winning_line = winLine;
          matchEndedByHuman = true;
          winner = 'human';
          humanScore = 1;
          aiScore = 0;
        } else if (isGomokuFull(stateAfterHuman.board)) {
          matchEndedByHuman = true;
          winner = 'draw';
          humanScore = 0.5;
          aiScore = 0.5;
        }
      } else if (match.game_id === 'pve_gametheory') {
        const choice = String(rawMove.choice || '').toLowerCase().trim();
        if (choice !== 'cooperate' && choice !== 'defect') {
          return sendError(res, 400, 'VALIDATION_ERROR', '囚徒困境出招 choice 必须是 cooperate 或 defect。');
        }
        if (stateAfterHuman.round >= stateAfterHuman.max_rounds) {
          return sendError(res, 409, 'MATCH_ALREADY_ENDED', '5 轮博弈已全部结束。');
        }
        humanMove = { choice };
      } else if (match.game_id === 'pve_debate') {
        const argument = sanitizeText(rawMove.argument, 600, true);
        if (!argument) {
          return sendError(res, 400, 'VALIDATION_ERROR', '请输入你的辩论观点（1-600 字）。');
        }
        if (stateAfterHuman.round >= stateAfterHuman.max_rounds) {
          return sendError(res, 409, 'MATCH_ALREADY_ENDED', '3 轮辩论已全部结束。');
        }
        humanMove = { argument };
      } else if (match.game_id === 'pve_xmas_gift') {
        if (stateAfterHuman.round >= stateAfterHuman.total_rounds) {
          return sendError(res, 409, 'MATCH_ALREADY_ENDED', '圣诞偷礼盲盒大战已全部结束。');
        }
        const legal = computeXmasLegalActions(stateAfterHuman, 'YOU');
        const action = String(rawMove.action || '').toLowerCase().trim();
        if (action === 'open') {
          const boxIndex = Number(rawMove.box_index);
          if (!Number.isInteger(boxIndex) || boxIndex < 0 || boxIndex >= stateAfterHuman.boxes.length) {
            return sendError(res, 400, 'VALIDATION_ERROR', '拆盲盒需提供有效的 box_index（0-5）。');
          }
          if (!legal.can_open_boxes.includes(boxIndex)) {
            return sendError(res, 400, 'VALIDATION_ERROR', `#${boxIndex + 1} 号盲盒已被拆开，请选择未拆盲盒或抢夺其他席位礼盒。`);
          }
          humanMove = { action: 'open', box_index: boxIndex };
        } else if (action === 'steal') {
          const targetSeat = normalizeSeatId(rawMove.target_seat, stateAfterHuman.seats);
          if (!legal.can_steal_seats.includes(targetSeat)) {
            return sendError(res, 400, 'VALIDATION_ERROR', '目标席位暂无可抢礼盒（可能空手或已偷满 2/2 锁定）。');
          }
          humanMove = { action: 'steal', target_seat: targetSeat };
        } else if (action === 'keep') {
          if (!legal.can_keep) {
            return sendError(res, 400, 'VALIDATION_ERROR', '你当前尚未持有礼盒，请先拆开一个盲盒或抢夺对手的礼盒。');
          }
          humanMove = { action: 'keep' };
        } else {
          return sendError(res, 400, 'VALIDATION_ERROR', '圣诞偷礼动作 action 必须是 open、steal 或 keep。');
        }
        xmasHumanEvent = applyXmasSeatAction(stateAfterHuman, 'YOU', humanMove);
      } else if (match.game_id === 'pve_blizzard') {
        if (stateAfterHuman.round >= stateAfterHuman.max_rounds) {
          return sendError(res, 409, 'MATCH_ALREADY_ENDED', '暴风雪求生 6 轮已全部结束。');
        }
        const action = String(rawMove.action || '').toLowerCase().trim();
        const aliveTargets = stateAfterHuman.seats
          .filter((s) => s.alive && s.seat_id !== 'YOU')
          .map((s) => s.seat_id);
        if (action === 'hug_fire') {
          humanMove = { action: 'hug_fire' };
        } else if (action === 'truce') {
          const optTarget = rawMove.target_seat ? normalizeSeatId(rawMove.target_seat, stateAfterHuman.seats) : null;
          if (optTarget && !aliveTargets.includes(optTarget)) {
            return sendError(res, 400, 'VALIDATION_ERROR', '结盟目标席位不存在或已冻僵出局。');
          }
          humanMove = optTarget ? { action: 'truce', target_seat: optTarget } : { action: 'truce' };
        } else if (action === 'shove') {
          const targetSeat = normalizeSeatId(rawMove.target_seat, stateAfterHuman.seats);
          if (!targetSeat || !aliveTargets.includes(targetSeat)) {
            return sendError(res, 400, 'VALIDATION_ERROR', '推人出圈必须指定一名仍存活的 AI 对手 target_seat。');
          }
          humanMove = { action: 'shove', target_seat: targetSeat };
        } else {
          return sendError(res, 400, 'VALIDATION_ERROR', '暴风雪求生动作 action 必须是 hug_fire、truce 或 shove。');
        }
        const bossSeat = stateAfterHuman.seats.find((s) => s.seat_id === 'AI_BOSS');
        if (bossSeat && bossSeat.alive) {
          blizzardVoiceSeatId = 'AI_BOSS';
        } else {
          const bestAliveAi = stateAfterHuman.seats
            .filter((s) => !s.is_human && s.alive)
            .sort((a, b) => b.temp - a.temp)[0];
          blizzardVoiceSeatId = bestAliveAi ? bestAliveAi.seat_id : 'AI_BOSS';
        }
      } else if (match.game_id === 'pve_magic_tower') {
        if (stateAfterHuman.human.status !== 'running') {
          return sendError(res, 409, 'MATCH_ALREADY_ENDED', '你的魔塔竞速流程已结束。');
        }
        const action = String(rawMove.action || '').toLowerCase().trim();
        const legal = getMagicTowerLegalActions(stateAfterHuman.human, stateAfterHuman._encounters);
        if (!MAGIC_TOWER_ACTION_SET.has(action)) {
          return sendError(res, 400, 'VALIDATION_ERROR', `未知的魔塔动作: ${action}`);
        }
        if (!legal.includes(action)) {
          return sendError(res, 400, 'VALIDATION_ERROR', `当前无法执行「${action}」（可能已完成、缺少黄钥匙或需先开黄门）。`);
        }
        humanMove = { action };
        const enc = stateAfterHuman._encounters.find((e) => e.action === action);
        applyMagicTowerStep(stateAfterHuman.human, enc);
        humanScore = stateAfterHuman.human.hp;
        aiScore = stateAfterHuman.ai.hp;

        if (stateAfterHuman.ai.status !== 'running') {
          skipAiInference = true;
          if (stateAfterHuman.human.status !== 'running') {
            matchEndedByHuman = true;
            if (stateAfterHuman.human.status === 'cleared' && stateAfterHuman.ai.status !== 'cleared') {
              winner = 'human';
            } else if (stateAfterHuman.ai.status === 'cleared' && stateAfterHuman.human.status !== 'cleared') {
              winner = 'ai';
            } else if (stateAfterHuman.human.status === 'cleared' && stateAfterHuman.ai.status === 'cleared') {
              winner =
                stateAfterHuman.human.final_hp > stateAfterHuman.ai.final_hp
                  ? 'human'
                  : stateAfterHuman.human.final_hp < stateAfterHuman.ai.final_hp
                    ? 'ai'
                    : 'draw';
            } else {
              winner = 'draw';
            }
          }
        }
      }

      const turnNumber = match.turn_count + 1;
      const catalogModel = match.provider_mode === 'official' ? getCatalogModel(match.model_id) : null;
      const costPerTurn =
        match.provider_mode === 'official' && catalogModel && !matchEndedByHuman && !skipAiInference
          ? catalogModel.credit_cost_per_turn
          : 0;

      // Double-check Track 1 Auth Gate
      if (match.provider_mode === 'official' && catalogModel && (catalogModel.requires_auth === 1 || catalogModel.credit_cost_per_turn > 0)) {
        if (!auth) {
          return sendError(res, 401, 'AUTH_REQUIRED', '官方托管模型回合需要登录账号。');
        }
      }

      // Compute opponent reference Elo for completion
      let opponentElo = catalogModel ? catalogModel.base_elo : 1350;
      let fighterRow = null;
      if (match.fighter_id) {
        fighterRow = db.prepare(`SELECT * FROM custom_ai_fighters WHERE id = ?`).get(match.fighter_id);
        if (fighterRow) opponentElo = fighterRow.elo_rating;
      }

      // -----------------------------------------------------------------------
      // Case A: Human immediately won/drew Gomoku (0 AI inference, 0 credits)
      // -----------------------------------------------------------------------
      if (matchEndedByHuman) {
        const humanTurnId = `trn_${crypto.randomUUID()}`;
        const outcomeScore = winner === 'human' ? 1 : winner === 'draw' ? 0.5 : 0;
        let eloUpdate = null;

        runImmediateTx(() => {
          db.prepare(`
            INSERT INTO pve_turns (
              id, match_id, turn_number, actor, action_json, inner_os, public_reply,
              state_summary_json, provider_mode, ai_backend, cost_credits, billing_status
            ) VALUES (?, ?, ?, 'human', ?, '', '', ?, 'human', 'human', 0, 'none')
          `).run(
            humanTurnId,
            matchId,
            turnNumber,
            JSON.stringify(humanMove),
            JSON.stringify(
              match.game_id === 'pve_magic_tower'
                ? { human_hp: stateAfterHuman.human.hp, ai_hp: stateAfterHuman.ai.hp, winner }
                : { move_count: stateAfterHuman.move_count, winner }
            )
          );

          eloUpdate = finalizeMatchEloInTx(match, fighterRow, opponentElo, outcomeScore, matchId);

          db.prepare(`
            UPDATE pve_matches
            SET state_json = ?, turn_count = ?, status = 'completed', winner = ?,
                human_score = ?, ai_score = ?,
                human_elo_before = ?, human_elo_after = ?, human_elo_delta = ?,
                fighter_elo_before = ?, fighter_elo_after = ?,
                completed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `).run(
            JSON.stringify(stateAfterHuman),
            turnNumber,
            winner,
            humanScore,
            aiScore,
            eloUpdate?.ranked ? eloUpdate.game.before : null,
            eloUpdate?.ranked ? eloUpdate.game.after : null,
            eloUpdate?.ranked ? eloUpdate.game.delta : null,
            eloUpdate?.fighter ? eloUpdate.fighter.before : null,
            eloUpdate?.fighter ? eloUpdate.fighter.after : null,
            matchId
          );
        });

        const updatedMatch = db.prepare(`SELECT * FROM pve_matches WHERE id = ?`).get(matchId);
        const currentWallet = auth ? getWallet(auth.user.id) : null;
        const finishOs =
          match.game_id === 'pve_magic_tower'
            ? winner === 'human'
              ? `人类以 ${stateAfterHuman.human.hp} HP 险胜我的 ${stateAfterHuman.ai.hp} HP，算血功力甘拜下风！`
              : winner === 'ai'
                ? `最终血量结算：AI ${stateAfterHuman.ai.hp} HP vs 人类 ${stateAfterHuman.human.hp} HP，我的路线规划更胜一筹！`
                : `双方血量完全一致（${stateAfterHuman.human.hp} HP），旗鼓相当！`
            : winner === 'human'
              ? '被人类五连绝杀了！棋高一着，本回合未触发 AI 推演，不扣任何点数。'
              : '棋盘已满，双方握手言和。';
        const finishReply =
          winner === 'human' ? '恭喜获胜！精彩绝杀！' : winner === 'ai' ? '承让了，这局我略胜一筹！' : '平局！旗鼓相当！';
        return sendJson(res, 200, {
          match: formatMatch(updatedMatch),
          state: publicGameState(match.game_id, stateAfterHuman),
          human_turn: { id: humanTurnId, turn_number: turnNumber, actor: 'human', action: humanMove },
          ai_turn: {
            id: null,
            turn_number: turnNumber,
            actor: 'ai',
            action: null,
            inner_os: finishOs,
            public_reply: finishReply,
            cost_credits: 0,
            latency_ms: 0,
            ai_backend: match.ai_backend,
            billing_status: 'none',
          },
          cost_credits: 0,
          remaining_balance: currentWallet ? currentWallet.available_credits : null,
          ai_backend: match.ai_backend,
          elo_update: eloUpdate,
        });
      }

      // -----------------------------------------------------------------------
      // Phase 1: Atomic Pre-Auth HOLD for Official Paid Models (costPerTurn > 0)
      // -----------------------------------------------------------------------
      if (match.provider_mode === 'official' && costPerTurn > 0) {
        const holdId = `ldg_${crypto.randomUUID()}`;
        const holdKey = `match:${matchId}:turn:${turnNumber}:hold`;
        const holdResult = runImmediateTx(() => {
          const upd = db
            .prepare(`
              UPDATE quota_wallets
              SET available_credits = available_credits - ?,
                  held_credits = held_credits + ?,
                  version = version + 1,
                  updated_at = CURRENT_TIMESTAMP
              WHERE user_id = ? AND available_credits >= ?
            `)
            .run(costPerTurn, costPerTurn, auth.user.id, costPerTurn);

          if (upd.changes === 0) {
            const w = getWallet(auth.user.id);
            return { ok: false, available: w?.available_credits ?? 0 };
          }

          const w = getWallet(auth.user.id);
          db.prepare(`
            INSERT INTO quota_ledger (
              id, user_id, match_id, entry_type, available_delta, held_delta,
              available_after, held_after, model_id, provider_mode, is_sandbox_demo,
              idempotency_key, hold_expires_at, note
            ) VALUES (?, ?, ?, 'hold', ?, ?, ?, ?, ?, 'official', 0, ?, datetime('now', '+120 seconds'), ?)
          `).run(
            holdId,
            auth.user.id,
            matchId,
            -costPerTurn,
            costPerTurn,
            w.available_credits,
            w.held_credits,
            match.model_id,
            holdKey,
            `官方模型回合预冻结 (${match.model_id} · Turn #${turnNumber})`
          );
          return { ok: true, holdId, userId: auth.user.id, cost: costPerTurn };
        });

        if (!holdResult.ok) {
          return sendError(
            res,
            402,
            'INSUFFICIENT_QUOTA',
            `官方点数余额不足（当前 ${holdResult.available} 点，本回合需 ${costPerTurn} 点）。可点击「体验充值」或切换至「自带订阅 / BYOK」0 费继续对战。`,
            { available_credits: holdResult.available, required_credits: costPerTurn }
          );
        }
        holdRecord = holdResult;
      }

      // -----------------------------------------------------------------------
      // Phase 2: AI Inference (BYOK Live / BYOK Offline / Official Live / Official Sandbox Sim)
      // -----------------------------------------------------------------------
      const t0 = Date.now();
      let aiResult;
      let actualBackend = match.ai_backend;

      try {
        if (skipAiInference) {
          aiResult = {
            action: { action: 'wait' },
            inner_os: `我已以 ${stateAfterHuman.ai?.hp ?? 0} HP 抵达终点，静候你的最终算血成绩（本步不扣点）！`,
            public_reply: `AI 已在终点线等候（剩余 ${stateAfterHuman.ai?.hp ?? 0} HP）。`,
            prompt_tokens: 0,
            completion_tokens: 0,
          };
          actualBackend = match.ai_backend;
        } else if (match.provider_mode === 'byok') {
          if (match.ai_backend === 'byok_offline_demo' || !match.base_url_redacted || match.base_url_redacted === 'demo://offline') {
            aiResult = computeTacticalAiMove(match.game_id, stateAfterHuman, humanMove, {
              modelId: match.model_id,
              tier: 'standard',
              personaPrompt: match.persona_prompt_snapshot,
              opponentName: match.opponent_name,
              blizzardSeatId: blizzardVoiceSeatId,
            });
            aiResult.prompt_tokens = 0;
            aiResult.completion_tokens = 0;
            actualBackend = 'byok_offline_demo';
          } else {
            // Live BYOK call — read key ONLY from request header, strictly RAM-only
            const userApiKey = String(req.headers['x-user-api-key'] || '').trim();
            const urlMeta = validateOutboundBaseUrl(match.base_url_redacted, allowLocalByok);
            if (!urlMeta.ok) {
              return sendError(res, 400, 'VALIDATION_ERROR', urlMeta.message);
            }
            if (!userApiKey && !urlMeta.isLoopback) {
              return sendError(
                res,
                400,
                'API_KEY_REQUIRED',
                'BYOK 公网直连请通过 X-User-API-Key 请求头传入 API Key（仅内存透传不落盘），或改用「离线试玩」模式。'
              );
            }
            aiResult = await invokeOpenAICompatibleLLM({
              baseUrl: match.base_url_redacted,
              apiKey: userApiKey,
              modelId: match.model_id,
              gameId: match.game_id,
              state: stateAfterHuman,
              humanMove,
              personaPrompt: match.persona_prompt_snapshot,
              opponentName: match.opponent_name,
              temperature: fighterRow?.temperature ?? 0.4,
              allowLocalByok,
              extraCtx: { blizzardSeatId: blizzardVoiceSeatId },
            });
            actualBackend = 'byok_live_llm';
          }
        } else {
          // Track 1 Official Managed
          if (match.model_id !== 'free_demo' && match.ai_backend === 'official_live_magpie' && officialUpstreamUrl) {
            const mappedModelId = MAGPIE_MODEL_MAP[match.model_id] || match.model_id;
            aiResult = await invokeOpenAICompatibleLLM({
              baseUrl: officialUpstreamUrl,
              apiKey: officialUpstreamKey,
              modelId: mappedModelId,
              gameId: match.game_id,
              state: stateAfterHuman,
              humanMove,
              personaPrompt: match.persona_prompt_snapshot,
              opponentName: match.opponent_name,
              temperature: fighterRow?.temperature ?? 0.35,
              allowLocalByok: true,
              maxTokensOverride: 512,
              extraCtx: { blizzardSeatId: blizzardVoiceSeatId },
            });
            actualBackend = 'official_live_magpie';
          } else if (match.model_id !== 'free_demo' && match.ai_backend === 'official_live_llm' && officialUpstreamUrl) {
            aiResult = await invokeOpenAICompatibleLLM({
              baseUrl: officialUpstreamUrl,
              apiKey: officialUpstreamKey,
              modelId: match.model_id,
              gameId: match.game_id,
              state: stateAfterHuman,
              humanMove,
              personaPrompt: match.persona_prompt_snapshot,
              opponentName: match.opponent_name,
              temperature: fighterRow?.temperature ?? 0.35,
              allowLocalByok: true,
              extraCtx: { blizzardSeatId: blizzardVoiceSeatId },
            });
            actualBackend = 'official_live_llm';
          } else {
            aiResult = computeTacticalAiMove(match.game_id, stateAfterHuman, humanMove, {
              modelId: match.model_id,
              tier: catalogModel?.tier || 'standard',
              personaPrompt: match.persona_prompt_snapshot,
              opponentName: match.opponent_name,
              blizzardSeatId: blizzardVoiceSeatId,
            });
            aiResult.prompt_tokens = 0;
            aiResult.completion_tokens = 0;
            actualBackend = 'official_sandbox_sim';
          }
        }
      } catch (err) {
        // ---------------------------------------------------------------------
        // Phase 3B: Automatic Atomic Refund on Upstream Failure
        // ---------------------------------------------------------------------
        let refundedBalance = null;
        if (holdRecord) {
          refundedBalance = runImmediateTx(() => {
            db.prepare(`
              UPDATE quota_wallets
              SET held_credits = held_credits - ?,
                  available_credits = available_credits + ?,
                  version = version + 1,
                  updated_at = CURRENT_TIMESTAMP
              WHERE user_id = ? AND held_credits >= ?
            `).run(holdRecord.cost, holdRecord.cost, holdRecord.userId, holdRecord.cost);

            const w = getWallet(holdRecord.userId);
            db.prepare(`
              INSERT INTO quota_ledger (
                id, user_id, match_id, entry_type, available_delta, held_delta,
                available_after, held_after, model_id, provider_mode, is_sandbox_demo,
                idempotency_key, hold_ref_id, note
              ) VALUES (?, ?, ?, 'refund', ?, ?, ?, ?, ?, 'official', 0, ?, ?, ?)
            `).run(
              `ldg_${crypto.randomUUID()}`,
              holdRecord.userId,
              matchId,
              holdRecord.cost,
              -holdRecord.cost,
              w.available_credits,
              w.held_credits,
              match.model_id,
              `match:${matchId}:turn:${turnNumber}:refund`,
              holdRecord.holdId,
              'auto_refund_upstream_failure'
            );
            return w.available_credits;
          });
          holdRecord = null;
        }

        const safeMsg = err instanceof UpstreamError ? err.message : '上游模型推理异常，请重试。';
        return sendError(res, 502, 'UPSTREAM_ERROR', safeMsg, {
          refunded: Boolean(costPerTurn > 0),
          remaining_balance: refundedBalance,
        });
      }

      const latencyMs = Math.max(1, Date.now() - t0);

      // -----------------------------------------------------------------------
      // Apply AI Action to Game State
      // -----------------------------------------------------------------------
      const nextState = structuredClone(stateAfterHuman);
      let completed = false;

      if (match.game_id === 'pve_gomoku') {
        const { row, col } = aiResult.action;
        nextState.board[row][col] = 2;
        nextState.move_count = (nextState.move_count || 0) + 1;
        nextState.last_move = { row, col, actor: 'ai' };
        const aiWinLine = checkGomokuWin(nextState.board, row, col, 2);
        if (aiWinLine) {
          nextState.winning_line = aiWinLine;
          completed = true;
          winner = 'ai';
          humanScore = 0;
          aiScore = 1;
        } else if (isGomokuFull(nextState.board)) {
          completed = true;
          winner = 'draw';
          humanScore = 0.5;
          aiScore = 0.5;
        }
      } else if (match.game_id === 'pve_gametheory') {
        const hChoice = humanMove.choice;
        const aChoice = aiResult.action.choice;
        let hDelta = 0;
        let aDelta = 0;
        if (hChoice === 'cooperate' && aChoice === 'cooperate') {
          hDelta = 3; aDelta = 3;
        } else if (hChoice === 'cooperate' && aChoice === 'defect') {
          hDelta = 0; aDelta = 5;
        } else if (hChoice === 'defect' && aChoice === 'cooperate') {
          hDelta = 5; aDelta = 0;
        } else {
          hDelta = 1; aDelta = 1;
        }
        nextState.round += 1;
        nextState.human_total += hDelta;
        nextState.ai_total += aDelta;
        nextState.history.push({
          round: nextState.round,
          human: hChoice,
          ai: aChoice,
          human_delta: hDelta,
          ai_delta: aDelta,
        });
        humanScore = nextState.human_total;
        aiScore = nextState.ai_total;
        if (nextState.round >= nextState.max_rounds) {
          completed = true;
          winner = humanScore > aiScore ? 'human' : aiScore > humanScore ? 'ai' : 'draw';
        }
      } else if (match.game_id === 'pve_debate') {
        const delta = aiResult.action.audience_delta;
        const nextHumanVotes = Math.max(10, Math.min(90, nextState.audience_votes.human + delta));
        const actualDelta = nextHumanVotes - nextState.audience_votes.human;
        nextState.round += 1;
        nextState.audience_votes = {
          human: nextHumanVotes,
          ai: 100 - nextHumanVotes,
        };
        nextState.rounds.push({
          round: nextState.round,
          human_argument: humanMove.argument,
          ai_rebuttal: aiResult.action.rebuttal,
          rhetoric_tag: aiResult.action.rhetoric_tag,
          audience_delta: actualDelta,
          audience_votes: { ...nextState.audience_votes },
        });
        humanScore = nextState.audience_votes.human;
        aiScore = nextState.audience_votes.ai;
        if (nextState.round >= nextState.max_rounds) {
          completed = true;
          winner = humanScore > aiScore ? 'human' : aiScore > humanScore ? 'ai' : 'draw';
        }
      } else if (match.game_id === 'pve_xmas_gift') {
        const prevPhase = nextState.phase;
        const bossEvent = applyXmasSeatAction(nextState, 'AI_BOSS', aiResult.action);
        const roundEvents = [
          xmasHumanEvent,
          { ...bossEvent, inner_os: aiResult.inner_os, public_reply: aiResult.public_reply },
        ];

        // During the 5 action rounds, the 2 rival AIs also take their turns in order
        if (prevPhase === 'action') {
          for (const rivalId of ['AI_2', 'AI_3']) {
            const rivalMove = computeTacticalXmasSeatMove(nextState, rivalId, {
              modelId: rivalId,
              personaPrompt: rivalId === 'AI_2' ? '激进贪心抢高价礼盒' : '搞笑偷礼老六',
              opponentName: nextState.seats.find((s) => s.seat_id === rivalId)?.name || rivalId,
            });
            const ev = applyXmasSeatAction(nextState, rivalId, rivalMove.action);
            roundEvents.push({ ...ev, inner_os: rivalMove.inner_os, public_reply: rivalMove.public_reply });
          }
        }

        nextState.round += 1;
        nextState.last_round_events = roundEvents;
        nextState.round_history.push({
          round: nextState.round,
          phase: prevPhase,
          events: roundEvents,
        });

        const youSeat = nextState.seats.find((s) => s.seat_id === 'YOU');
        const aiSeats = nextState.seats.filter((s) => !s.is_human);
        humanScore = youSeat.gift_value;
        aiScore = Math.max(...aiSeats.map((s) => s.gift_value));

        if (nextState.round === nextState.max_action_rounds) {
          nextState.phase = 'revenge_swap';
          nextState.legal_actions = computeXmasLegalActions(nextState, 'YOU');
        } else if (nextState.round >= nextState.total_rounds) {
          nextState.phase = 'completed';
          completed = true;
          // Reveal any unopened boxes at end of game
          for (let i = 0; i < nextState.boxes.length; i++) {
            if (!nextState.boxes[i].opened) {
              nextState.boxes[i].opened = true;
              nextState.boxes[i].gift = { ...nextState._secret_gifts[i] };
            }
          }
          nextState.rankings = [...nextState.seats]
            .map((s) => ({
              seat_id: s.seat_id,
              name: s.name,
              is_human: s.is_human,
              gift: s.gift,
              gift_value: s.gift_value,
            }))
            .sort((a, b) => b.gift_value - a.gift_value);
          winner = humanScore > aiScore ? 'human' : humanScore < aiScore ? 'ai' : 'draw';
          nextState.legal_actions = { can_open_boxes: [], can_steal_seats: [], can_keep: false };
        } else {
          nextState.legal_actions = computeXmasLegalActions(nextState, 'YOU');
        }
      } else if (match.game_id === 'pve_blizzard') {
        nextState.round += 1;
        const sched = BLIZZARD_SCHEDULE[Math.min(nextState.round - 1, BLIZZARD_SCHEDULE.length - 1)];
        nextState.safe_radius = sched.safe_radius;
        nextState.ambient_temp = sched.ambient_temp;

        const actionsBySeat = { YOU: humanMove };
        const seatReactions = [];
        for (const s of nextState.seats) {
          if (!s.alive || s.is_human) continue;
          if (s.seat_id === blizzardVoiceSeatId) {
            actionsBySeat[s.seat_id] = aiResult.action;
            seatReactions.push({
              seat_id: s.seat_id,
              name: s.name,
              action: aiResult.action,
              inner_os: aiResult.inner_os,
              public_reply: aiResult.public_reply,
            });
          } else {
            const rivalMove = computeTacticalBlizzardSeatMove(stateAfterHuman, s.seat_id, {
              modelId: s.seat_id,
              personaPrompt: s.seat_id === 'AI_2' ? '激进暴躁推人出圈' : '前期结盟后期背刺',
              opponentName: s.name,
            });
            actionsBySeat[s.seat_id] = rivalMove.action;
            seatReactions.push({
              seat_id: s.seat_id,
              name: s.name,
              action: rivalMove.action,
              inner_os: rivalMove.inner_os,
              public_reply: rivalMove.public_reply,
            });
          }
        }

        const aliveBefore = nextState.seats.filter((s) => s.alive);
        const tempDeltas = Object.fromEntries(aliveBefore.map((s) => [s.seat_id, 0]));
        const shovedSet = new Set();
        const clashPairs = new Set();
        const alerts = [];

        // 1) Resolve shoves & mutual clashes
        for (const actor of aliveBefore) {
          const act = actionsBySeat[actor.seat_id];
          if (!act || act.action !== 'shove' || !act.target_seat) continue;
          const targetId = act.target_seat;
          const target = nextState.seats.find((s) => s.seat_id === targetId && s.alive);
          if (!target) continue;
          const targetAct = actionsBySeat[targetId];

          if (targetAct && targetAct.action === 'shove' && targetAct.target_seat === actor.seat_id) {
            const pairKey = [actor.seat_id, targetId].sort().join(':');
            if (!clashPairs.has(pairKey)) {
              clashPairs.add(pairKey);
              tempDeltas[actor.seat_id] -= 12;
              tempDeltas[targetId] -= 12;
              shovedSet.add(actor.seat_id);
              shovedSet.add(targetId);
              actor.radius = Math.min(60, sched.safe_radius + 6);
              target.radius = Math.min(60, sched.safe_radius + 6);
              alerts.push({
                type: 'clash',
                text: `⚔️ 正面互推对撞！${actor.name} 与 ${target.name} 互相冲撞，各损失 -12℃！`,
              });
            }
          } else {
            tempDeltas[targetId] -= 22;
            tempDeltas[actor.seat_id] += 5;
            shovedSet.add(targetId);
            target.radius = Math.min(64, sched.safe_radius + 14);
            actor.radius = Math.max(6, Math.round(sched.safe_radius * 0.42));
            if (targetAct && targetAct.action === 'truce') {
              actor.betrayals += 1;
              alerts.push({
                type: 'betrayal',
                text: `🗡️ 背刺警报！${target.name} 伸手求和，却被 ${actor.name} 一把推出安全圈（-22℃）！`,
              });
            } else {
              alerts.push({
                type: 'shove',
                text: `💥 ${actor.name} 将 ${target.name} 推出篝火圈外，暴雪直击 -22℃！`,
              });
            }
          }
        }

        // 2) Resolve truces & hug_fire
        const unshovedTruceSeats = aliveBefore.filter(
          (s) => actionsBySeat[s.seat_id]?.action === 'truce' && !shovedSet.has(s.seat_id)
        );
        for (const s of aliveBefore) {
          const act = actionsBySeat[s.seat_id];
          if (!act) continue;
          if (act.action === 'hug_fire') {
            tempDeltas[s.seat_id] += 8;
            if (!shovedSet.has(s.seat_id)) {
              s.radius = Math.max(6, Math.round(sched.safe_radius * 0.48));
            }
          } else if (act.action === 'truce' && !shovedSet.has(s.seat_id)) {
            if (unshovedTruceSeats.length >= 2) {
              tempDeltas[s.seat_id] += 13;
              s.radius = Math.max(7, Math.round(sched.safe_radius * 0.52));
            } else {
              tempDeltas[s.seat_id] += 4;
              s.radius = Math.max(8, Math.round(sched.safe_radius * 0.6));
            }
          }
        }
        if (unshovedTruceSeats.length >= 2) {
          alerts.push({
            type: 'truce',
            text: `🤝 篝火结盟成功！${unshovedTruceSeats.map((s) => s.name).join('、')} 抱团取暖各回温 +13℃！`,
          });
        }

        // 3) Apply shrinking ring cold drain & crowding chill
        const crowding = sched.safe_radius <= 20 && aliveBefore.length >= 3 ? 3 : 0;
        for (const s of aliveBefore) {
          const act = actionsBySeat[s.seat_id];
          tempDeltas[s.seat_id] -= sched.cold_drain;
          if (crowding > 0 && act?.action !== 'shove') {
            tempDeltas[s.seat_id] -= crowding;
          }
          s.last_action = act?.action || null;
          s.last_target = act?.target_seat || null;
          s.temp = Math.max(0, Math.min(100, Math.round(s.temp + tempDeltas[s.seat_id])));
          if (s.temp <= 0) {
            s.alive = false;
            s.eliminated_round = nextState.round;
            alerts.push({
              type: 'eliminated',
              text: `🥶 ${s.name} 体温归零，在 ${sched.ambient_temp}℃ 暴风雪中冻僵出局！`,
            });
          }
        }

        nextState.last_alerts = alerts;
        nextState.round_history.push({
          round: nextState.round,
          safe_radius: sched.safe_radius,
          ambient_temp: sched.ambient_temp,
          cold_drain: sched.cold_drain,
          actions: actionsBySeat,
          temp_deltas: tempDeltas,
          alerts,
          seat_reactions: seatReactions,
          ai_boss_inner_os: aiResult.inner_os,
        });

        const youSeat = nextState.seats.find((s) => s.seat_id === 'YOU');
        const aliveAis = nextState.seats.filter((s) => !s.is_human && s.alive);
        humanScore = Math.round(youSeat.temp);
        aiScore = Math.round(Math.max(...nextState.seats.filter((s) => !s.is_human).map((s) => s.temp)));

        if (!youSeat.alive) {
          completed = true;
          winner = aliveAis.length > 0 ? 'ai' : 'draw';
        } else if (aliveAis.length === 0) {
          completed = true;
          winner = 'human';
        } else if (nextState.round >= nextState.max_rounds) {
          completed = true;
          winner = humanScore > aiScore ? 'human' : humanScore < aiScore ? 'ai' : 'draw';
        }

        nextState.legal_actions = completed
          ? { actions: [], alive_targets: [] }
          : {
              actions: ['hug_fire', 'truce', 'shove'],
              alive_targets: nextState.seats.filter((s) => s.alive && s.seat_id !== 'YOU').map((s) => s.seat_id),
            };
      } else if (match.game_id === 'pve_magic_tower') {
        if (!skipAiInference && nextState.ai.status === 'running') {
          const aiAct = aiResult.action.action;
          const aiEnc = nextState._encounters.find((e) => e.action === aiAct);
          if (aiEnc) {
            applyMagicTowerStep(nextState.ai, aiEnc);
          }
        }

        // If Human already finished (cleared or dead) while AI is still running,
        // fast-forward AI's remaining steps deterministically (0 extra LLM calls / 0 credits)
        if (nextState.human.status !== 'running' && nextState.ai.status === 'running') {
          let guard = 0;
          while (nextState.ai.status === 'running' && guard < 10) {
            guard++;
            const stepPick = computeTacticalMagicTowerMove(nextState, {
              modelId: match.model_id,
              tier: catalogModel?.tier || 'standard',
            });
            const stepEnc = nextState._encounters.find((e) => e.action === stepPick.action.action);
            if (!stepEnc) break;
            applyMagicTowerStep(nextState.ai, stepEnc);
          }
        }

        humanScore = nextState.human.hp;
        aiScore = nextState.ai.hp;

        if (nextState.human.status !== 'running' && nextState.ai.status !== 'running') {
          completed = true;
          if (nextState.human.status === 'cleared' && nextState.ai.status !== 'cleared') {
            winner = 'human';
          } else if (nextState.ai.status === 'cleared' && nextState.human.status !== 'cleared') {
            winner = 'ai';
          } else if (nextState.human.status === 'cleared' && nextState.ai.status === 'cleared') {
            winner =
              nextState.human.final_hp > nextState.ai.final_hp
                ? 'human'
                : nextState.human.final_hp < nextState.ai.final_hp
                  ? 'ai'
                  : 'draw';
          } else {
            winner = 'draw';
          }
        }

        nextState.encounters = buildMagicTowerEncounterViews(nextState);
        nextState.legal_actions = getMagicTowerLegalActions(nextState.human, nextState._encounters);
      }

      // -----------------------------------------------------------------------
      // Phase 3A: Atomic Settle + Turn Persistence + Elo Update
      // -----------------------------------------------------------------------
      const humanTurnId = `trn_${crypto.randomUUID()}`;
      const aiTurnId = `trn_${crypto.randomUUID()}`;
      const billingStatus =
        costPerTurn > 0
          ? 'settled'
          : skipAiInference
            ? 'none'
            : match.provider_mode === 'byok'
              ? 'zero_byok'
              : 'zero_demo';

      const stateSummary =
        match.game_id === 'pve_gomoku'
          ? { move_count: nextState.move_count, last_move: nextState.last_move, winner }
          : match.game_id === 'pve_gametheory'
            ? { round: nextState.round, human_total: nextState.human_total, ai_total: nextState.ai_total, winner }
            : match.game_id === 'pve_debate'
              ? { round: nextState.round, audience_votes: nextState.audience_votes, winner }
              : match.game_id === 'pve_xmas_gift'
                ? { round: nextState.round, phase: nextState.phase, human_score: humanScore, ai_score: aiScore, winner }
                : match.game_id === 'pve_blizzard'
                  ? {
                      round: nextState.round,
                      safe_radius: nextState.safe_radius,
                      ambient_temp: nextState.ambient_temp,
                      human_temp: humanScore,
                      ai_best_temp: aiScore,
                      winner,
                    }
                  : {
                      human_hp: nextState.human.hp,
                      human_status: nextState.human.status,
                      ai_hp: nextState.ai.hp,
                      ai_status: nextState.ai.status,
                      winner,
                    };

      let remainingBalance = null;
      let eloUpdate = null;

      runImmediateTx(() => {
        db.prepare(`
          INSERT INTO pve_turns (
            id, match_id, turn_number, actor, action_json, inner_os, public_reply,
            state_summary_json, provider_mode, ai_backend, cost_credits, billing_status
          ) VALUES (?, ?, ?, 'human', ?, '', '', ?, 'human', 'human', 0, 'none')
        `).run(
          humanTurnId,
          matchId,
          turnNumber,
          JSON.stringify(humanMove),
          JSON.stringify(stateSummary)
        );

        db.prepare(`
          INSERT INTO pve_turns (
            id, match_id, turn_number, actor, action_json, inner_os, public_reply,
            state_summary_json, provider_mode, ai_backend, cost_credits,
            prompt_tokens, completion_tokens, latency_ms, billing_status
          ) VALUES (?, ?, ?, 'ai', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          aiTurnId,
          matchId,
          turnNumber,
          JSON.stringify(aiResult.action),
          aiResult.inner_os,
          aiResult.public_reply,
          JSON.stringify(stateSummary),
          match.provider_mode,
          actualBackend,
          costPerTurn,
          aiResult.prompt_tokens || 0,
          aiResult.completion_tokens || 0,
          latencyMs,
          billingStatus
        );

        if (holdRecord) {
          db.prepare(`
            UPDATE quota_wallets
            SET held_credits = held_credits - ?,
                lifetime_spent = lifetime_spent + ?,
                version = version + 1,
                updated_at = CURRENT_TIMESTAMP
            WHERE user_id = ? AND held_credits >= ?
          `).run(holdRecord.cost, holdRecord.cost, holdRecord.userId, holdRecord.cost);

          const w = getWallet(holdRecord.userId);
          remainingBalance = w.available_credits;

          db.prepare(`
            INSERT INTO quota_ledger (
              id, user_id, match_id, turn_id, entry_type, available_delta, held_delta,
              available_after, held_after, model_id, provider_mode, is_sandbox_demo,
              idempotency_key, hold_ref_id, note
            ) VALUES (?, ?, ?, ?, 'settle', 0, ?, ?, ?, ?, 'official', 0, ?, ?, ?)
          `).run(
            `ldg_${crypto.randomUUID()}`,
            holdRecord.userId,
            matchId,
            aiTurnId,
            -holdRecord.cost,
            w.available_credits,
            w.held_credits,
            match.model_id,
            `match:${matchId}:turn:${turnNumber}:settle`,
            holdRecord.holdId,
            `官方模型回合结算 (${match.model_id} · -${holdRecord.cost} 点)`
          );
          holdRecord = null;
        } else if (auth) {
          remainingBalance = getWallet(auth.user.id)?.available_credits ?? null;
        }

        if (completed) {
          const outcomeScore = winner === 'human' ? 1 : winner === 'draw' ? 0.5 : 0;
          eloUpdate = finalizeMatchEloInTx(match, fighterRow, opponentElo, outcomeScore, matchId);
        }

        db.prepare(`
          UPDATE pve_matches
          SET state_json = ?,
              turn_count = ?,
              total_credits_charged = total_credits_charged + ?,
              ai_backend = ?,
              status = ?,
              winner = ?,
              human_score = ?,
              ai_score = ?,
              human_elo_before = ?,
              human_elo_after = ?,
              human_elo_delta = ?,
              fighter_elo_before = ?,
              fighter_elo_after = ?,
              completed_at = CASE WHEN ? = 'completed' THEN CURRENT_TIMESTAMP ELSE completed_at END,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(
          JSON.stringify(nextState),
          turnNumber,
          costPerTurn,
          actualBackend,
          completed ? 'completed' : 'active',
          winner,
          humanScore,
          aiScore,
          eloUpdate?.ranked ? eloUpdate.game.before : match.human_elo_before,
          eloUpdate?.ranked ? eloUpdate.game.after : match.human_elo_after,
          eloUpdate?.ranked ? eloUpdate.game.delta : match.human_elo_delta,
          eloUpdate?.fighter ? eloUpdate.fighter.before : match.fighter_elo_before,
          eloUpdate?.fighter ? eloUpdate.fighter.after : match.fighter_elo_after,
          completed ? 'completed' : 'active',
          matchId
        );
      });

      const updatedMatch = db.prepare(`SELECT * FROM pve_matches WHERE id = ?`).get(matchId);
      return sendJson(res, 200, {
        match: formatMatch(updatedMatch),
        state: publicGameState(match.game_id, nextState),
        human_turn: {
          id: humanTurnId,
          turn_number: turnNumber,
          actor: 'human',
          action: humanMove,
        },
        ai_turn: {
          id: aiTurnId,
          turn_number: turnNumber,
          actor: 'ai',
          action: aiResult.action,
          inner_os: aiResult.inner_os,
          public_reply: aiResult.public_reply,
          cost_credits: costPerTurn,
          latency_ms: latencyMs,
          ai_backend: actualBackend,
          billing_status: billingStatus,
          prompt_tokens: aiResult.prompt_tokens || 0,
          completion_tokens: aiResult.completion_tokens || 0,
        },
        cost_credits: costPerTurn,
        remaining_balance: remainingBalance,
        ai_backend: actualBackend,
        elo_update: eloUpdate,
      });
    } finally {
      if (holdRecord) {
        try {
          runImmediateTx(() => {
            db.prepare(`
              UPDATE quota_wallets
              SET held_credits = held_credits - ?,
                  available_credits = available_credits + ?,
                  version = version + 1,
                  updated_at = CURRENT_TIMESTAMP
              WHERE user_id = ? AND held_credits >= ?
            `).run(holdRecord.cost, holdRecord.cost, holdRecord.userId, holdRecord.cost);
            const w = getWallet(holdRecord.userId);
            db.prepare(`
              INSERT INTO quota_ledger (
                id, user_id, match_id, entry_type, available_delta, held_delta,
                available_after, held_after, model_id, provider_mode, is_sandbox_demo,
                idempotency_key, hold_ref_id, note
              ) VALUES (?, ?, ?, 'refund', ?, ?, ?, ?, ?, 'official', 0, ?, ?, ?)
            `).run(
              `ldg_${crypto.randomUUID()}`,
              holdRecord.userId,
              matchId,
              holdRecord.cost,
              -holdRecord.cost,
              w.available_credits,
              w.held_credits,
              match.model_id,
              `match:${matchId}:hold_safety_refund:${holdRecord.holdId}`,
              holdRecord.holdId,
              'auto_refund_internal_error'
            );
          });
        } catch {}
        holdRecord = null;
      }
      inFlightMatches.delete(matchId);
    }
  }

  function finalizeMatchEloInTx(match, fighterRow, opponentElo, outcomeScore, matchId) {
    if (match.is_ranked === 1 && match.user_id) {
      // Repeat-opponent dampening check (> 3 completed matches against same model/fighter in last 24h)
      const recentCountRow = db
        .prepare(`
          SELECT COUNT(*) AS cnt FROM pve_matches
          WHERE user_id = ? AND status = 'completed'
            AND model_id = ? AND COALESCE(fighter_id, '') = COALESCE(?, '')
            AND completed_at >= datetime('now', '-24 hours')
        `)
        .get(match.user_id, match.model_id, match.fighter_id || null);
      const repeatDampen = (recentCountRow?.cnt || 0) >= 3;

      const gameElo = upsertHumanElo(match.user_id, match.game_id, opponentElo, outcomeScore, matchId, repeatDampen);
      const overallElo = upsertHumanElo(match.user_id, 'overall', opponentElo, outcomeScore, matchId, repeatDampen);

      let fighterUpdate = null;
      if (fighterRow && fighterRow.owner_user_id !== match.user_id) {
        const fBefore = fighterRow.elo_rating;
        const fDelta = -gameElo.delta;
        const fAfter = Math.max(100, fBefore + fDelta);
        const aiOutcome = 1 - outcomeScore;
        db.prepare(`
          UPDATE custom_ai_fighters
          SET elo_rating = ?,
              matches_played = matches_played + 1,
              wins = wins + ?,
              losses = losses + ?,
              draws = draws + ?,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(
          fAfter,
          aiOutcome === 1 ? 1 : 0,
          aiOutcome === 0 ? 1 : 0,
          aiOutcome === 0.5 ? 1 : 0,
          fighterRow.id
        );
        fighterUpdate = { id: fighterRow.id, before: fBefore, after: fAfter, delta: fDelta };
      }

      return {
        ranked: true,
        game: gameElo,
        overall: overallElo,
        fighter: fighterUpdate,
      };
    }

    // Guest or self-sparring preview only (zero DB Elo mutation)
    const previewDelta = computeEloDelta(1200, opponentElo, outcomeScore, 0, false);
    return {
      ranked: false,
      preview_only: true,
      preview_delta: previewDelta,
      reason: match.user_id ? 'self_sparring_unranked' : 'guest_unranked',
    };
  }

  function handleGetMatch(req, res, matchId) {
    const match = db.prepare(`SELECT * FROM pve_matches WHERE id = ?`).get(matchId);
    if (!match) {
      return sendError(res, 404, 'NOT_FOUND', '对局不存在。');
    }
    const turns = db
      .prepare(`
        SELECT id, match_id, turn_number, actor, action_json, inner_os, public_reply,
               state_summary_json, provider_mode, ai_backend, cost_credits,
               prompt_tokens, completion_tokens, latency_ms, billing_status, created_at
        FROM pve_turns
        WHERE match_id = ?
        ORDER BY turn_number ASC, CASE WHEN actor = 'human' THEN 0 ELSE 1 END
      `)
      .all(matchId)
      .map((t) => ({
        ...t,
        action: safeJsonParse(t.action_json, {}),
        state_summary: safeJsonParse(t.state_summary_json, {}),
      }));

    return sendJson(res, 200, {
      match: formatMatch(match),
      state: publicGameState(match.game_id, safeJsonParse(match.state_json, {})),
      turns,
    });
  }

  function handleExportMatchJsonl(_req, res, matchId) {
    const match = db.prepare(`SELECT * FROM pve_matches WHERE id = ?`).get(matchId);
    if (!match) {
      return sendError(res, 404, 'NOT_FOUND', '对局不存在。');
    }
    const turns = db
      .prepare(`
        SELECT id, match_id, turn_number, actor, action_json, inner_os, public_reply,
               state_summary_json, provider_mode, ai_backend, cost_credits,
               prompt_tokens, completion_tokens, latency_ms, billing_status, created_at
        FROM pve_turns
        WHERE match_id = ?
        ORDER BY turn_number ASC, CASE WHEN actor = 'human' THEN 0 ELSE 1 END
      `)
      .all(matchId);

    const parsedState = publicGameState(match.game_id, safeJsonParse(match.state_json, {}));
    const lines = [];

    // 1) Sanitized Match Metadata Header
    lines.push(
      JSON.stringify(
        redactSecrets({
          schema: 'motionarena.pve_replay.v1',
          type: 'match_header',
          exported_at: new Date().toISOString(),
          match_id: match.id,
          share_slug: match.share_slug || null,
          game_id: match.game_id,
          provider_mode: match.provider_mode,
          model_id: match.model_id,
          base_url_redacted: redactBaseUrl(match.base_url_redacted),
          fighter_id: match.fighter_id || null,
          opponent_name: match.opponent_name,
          ai_backend: match.ai_backend,
          is_ranked: Boolean(match.is_ranked),
          status: match.status,
          winner: match.winner || null,
          human_score: match.human_score,
          ai_score: match.ai_score,
          turn_count: match.turn_count,
          total_credits_charged: match.total_credits_charged,
          elo: {
            human_before: match.human_elo_before,
            human_after: match.human_elo_after,
            human_delta: match.human_elo_delta,
            fighter_before: match.fighter_elo_before,
            fighter_after: match.fighter_elo_after,
          },
          created_at: match.created_at,
          completed_at: match.completed_at || null,
        })
      )
    );

    // 2) All Turn Records with Inner OS, Tokens, Latency & Billing
    for (const t of turns) {
      lines.push(
        JSON.stringify(
          redactSecrets({
            schema: 'motionarena.pve_replay.v1',
            type: 'turn',
            match_id: match.id,
            turn_id: t.id,
            turn_number: t.turn_number,
            actor: t.actor,
            action: safeJsonParse(t.action_json, {}),
            inner_os: t.inner_os || '',
            public_reply: t.public_reply || '',
            state_summary: safeJsonParse(t.state_summary_json, {}),
            provider_mode: t.provider_mode,
            ai_backend: t.ai_backend,
            cost_credits: t.cost_credits,
            prompt_tokens: t.prompt_tokens,
            completion_tokens: t.completion_tokens,
            latency_ms: t.latency_ms,
            billing_status: t.billing_status,
            created_at: t.created_at,
          })
        )
      );
    }

    // 3) Final Sanitized Match Summary Snapshot
    lines.push(
      JSON.stringify(
        redactSecrets({
          schema: 'motionarena.pve_replay.v1',
          type: 'match_summary',
          match_id: match.id,
          game_id: match.game_id,
          status: match.status,
          winner: match.winner || null,
          human_score: match.human_score,
          ai_score: match.ai_score,
          turn_count: match.turn_count,
          elo_delta: match.human_elo_delta,
          final_state: parsedState,
        })
      )
    );

    const safeFileId = String(match.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'match';
    const ndjson = `${lines.join('\n')}\n`;
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Content-Disposition': `attachment; filename="pve-replay-${safeFileId}.jsonl"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(ndjson);
  }

  function handleListMatches(req, res, urlObj) {
    const auth = authenticateRequest(req);
    const guestId = sanitizeText(urlObj.searchParams.get('guest_session_id') || '', 64);
    let rows = [];
    if (auth) {
      rows = db
        .prepare(`SELECT * FROM pve_matches WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`)
        .all(auth.user.id);
    } else if (guestId) {
      rows = db
        .prepare(`SELECT * FROM pve_matches WHERE guest_session_id = ? ORDER BY created_at DESC LIMIT 20`)
        .all(guestId);
    }
    return sendJson(res, 200, { matches: rows.map(formatMatch) });
  }

  function handleLeaderboard(_req, res, urlObj) {
    const gameId = urlObj.searchParams.get('game_id') || 'overall';
    if (!VALID_LEADERBOARD_GAMES.has(gameId)) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'game_id 必须是 overall、pve_gomoku、pve_gametheory、pve_debate、pve_xmas_gift、pve_blizzard 或 pve_magic_tower。'
      );
    }
    const humanRankings = db
      .prepare(`
        SELECT * FROM v_pve_human_leaderboard
        WHERE game_id = ?
        ORDER BY elo_rating DESC, wins DESC, matches_played DESC
        LIMIT 50
      `)
      .all(gameId);

    const publicFighters = db
      .prepare(`
        SELECT * FROM v_public_ai_fighters
        WHERE (? = 'overall' OR game_scope = 'all' OR game_scope = ?)
        ORDER BY elo_rating DESC, wins DESC
        LIMIT 30
      `)
      .all(gameId, gameId);

    return sendJson(res, 200, {
      game_id: gameId,
      human_rankings: humanRankings,
      public_fighters: publicFighters,
    });
  }

  // ---- Local V2 Endpoints: IQ Health, Community Summary Fallback & Tier-2 Dev Challenge/Submit ----

  const iqHealthPath = path.resolve(options.iqHealthPath || path.join(REPO_ROOT, 'data', 'iq_health.json'));
  const benchmarkSuitePath = path.resolve(options.benchmarkSuitePath || path.join(REPO_ROOT, 'benchmark', 'benchmark_suite.v1.json'));
  const headlessVerifiableGames = loadHeadlessVerifiableGames(benchmarkSuitePath);
  const challengeSecret =
    options.challengeSecret ||
    process.env.MA_CHALLENGE_SECRET ||
    crypto.randomBytes(32).toString('hex');
  const usedTier2Nonces = new Set();
  const tier2DevRuns = [];

  function handleIqHealth(_req, res) {
    try {
      if (!fs.existsSync(iqHealthPath) || !fs.statSync(iqHealthPath).isFile()) {
        return sendJson(res, 404, { ok: false, error: 'iq_health_not_ready' });
      }
      const raw = fs.readFileSync(iqHealthPath, 'utf8');
      JSON.parse(raw);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(raw);
    } catch (err) {
      if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
        return sendJson(res, 404, { ok: false, error: 'iq_health_not_ready' });
      }
      return sendJson(res, 500, { ok: false, error: 'iq_health_invalid' });
    }
  }

  function handleCommunitySummary(_req, res) {
    const byModel = new Map();
    for (const run of tier2DevRuns) {
      let entry = byModel.get(run.model_id);
      if (!entry) {
        entry = {
          model_id: run.model_id,
          runs_count: 0,
          games: new Set(),
          score_sum: 0,
          score_count: 0,
        };
        byModel.set(run.model_id, entry);
      }
      entry.runs_count += 1;
      entry.games.add(run.game_id);
      if (typeof run.score === 'number' && Number.isFinite(run.score)) {
        entry.score_sum += run.score;
        entry.score_count += 1;
      }
    }
    const models = [...byModel.values()].map((m) => ({
      model_id: m.model_id,
      runs_count: m.runs_count,
      games: [...m.games],
      avg_score: m.score_count > 0 ? Math.round((m.score_sum / m.score_count) * 100) / 100 : null,
    }));
    return sendJson(res, 200, {
      ok: true,
      tier: 'tier2_community',
      tier0_isolated: true,
      source: 'local_dev_fallback',
      kv_bindings: 0,
      runs_count: tier2DevRuns.length,
      models,
      quota_guard: 'normal',
    });
  }

  async function handleTier2Challenge(req, res) {
    const body = await readJsonBody(req);
    const gameId = typeof body.game_id === 'string' ? body.game_id.trim() : '';
    if (!gameId || !headlessVerifiableGames.has(gameId)) {
      return sendJson(res, 403, {
        ok: false,
        error: 'game_not_headless_verifiable',
        game_id: gameId,
      });
    }
    const canonicalSemver = headlessVerifiableGames.get(gameId);
    const ruleSemver =
      typeof body.rule_semver === 'string' && body.rule_semver.trim()
        ? sanitizeText(body.rule_semver, 32)
        : canonicalSemver;
    const issuedAt = Date.now();
    const expiresAt = issuedAt + TIER2_CHALLENGE_TTL_MS;
    const challengePayload = {
      seed: crypto.randomInt(1, 2_147_483_647),
      nonce: crypto.randomBytes(16).toString('hex'),
      game_id: gameId,
      rule_semver: ruleSemver,
      issued_at: issuedAt,
      expires_at: expiresAt,
      tier: 'tier2_community',
    };
    const signature = signTier2Challenge(challengePayload, challengeSecret);
    const challengeObj = {
      version: 'v1',
      game_id: gameId,
      rule_semver: ruleSemver,
      seed: challengePayload.seed,
      nonce: challengePayload.nonce,
      issued_at: issuedAt,
      expires_at: expiresAt,
      tier: 'tier2_community',
    };
    return sendJson(res, 200, {
      ok: true,
      ...challengePayload,
      challenge_id: `ch_${challengePayload.nonce.slice(0, 12)}`,
      challenge_seed: challengePayload.seed,
      challenge: challengeObj,
      signature,
      ttl_ms: TIER2_CHALLENGE_TTL_MS,
      tier0_isolated: true,
    });
  }

  async function handleTier2Submit(req, res) {
    const body = await readJsonBody(req);
    const nested = body.challenge && typeof body.challenge === 'object' && !Array.isArray(body.challenge)
      ? body.challenge
      : null;

    // 1) Reject ANY Tier-0 escalation attempt (fail closed with 403)
    if (
      hasTier0Escalation(body) ||
      (nested && hasTier0Escalation(nested)) ||
      (body.metadata && hasTier0Escalation(body.metadata))
    ) {
      return sendJson(res, 403, {
        ok: false,
        error: 'tier0_escalation_forbidden',
        tier0_isolated: true,
      });
    }

    // 2) Fail-closed privacy pattern scan on serialized submission
    const serialized = JSON.stringify(body);
    const leakPattern = containsPrivacyLeak(serialized);
    if (leakPattern) {
      return sendJson(res, 403, {
        ok: false,
        error: 'privacy_violation',
        pattern: leakPattern,
        tier0_isolated: true,
      });
    }

    // 3) Extract challenge fields (supports nested `challenge` or flattened payload)
    const src = nested || body;
    const gameId = typeof src.game_id === 'string' ? src.game_id.trim() : '';
    const outerGameId = typeof body.game_id === 'string' ? body.game_id.trim() : '';
    if (nested && outerGameId && outerGameId !== gameId) {
      return sendJson(res, 403, {
        ok: false,
        error: 'game_id_mismatch',
      });
    }
    if (!gameId || !headlessVerifiableGames.has(gameId)) {
      return sendJson(res, 403, {
        ok: false,
        error: 'game_not_headless_verifiable',
        game_id: gameId,
      });
    }

    const seed = Number(src.seed ?? src.challenge_seed);
    const nonce = typeof src.nonce === 'string' ? src.nonce.trim() : '';
    const ruleSemver = typeof src.rule_semver === 'string' ? src.rule_semver.trim() : '';
    const issuedAt = Number(src.issued_at);
    const expiresAt = Number(src.expires_at);
    const signature =
      typeof src.signature === 'string' && src.signature.trim()
        ? src.signature.trim()
        : typeof body.signature === 'string'
          ? body.signature.trim()
          : '';

    if (
      !Number.isSafeInteger(seed) ||
      seed <= 0 ||
      !nonce ||
      !ruleSemver ||
      !Number.isFinite(issuedAt) ||
      !Number.isFinite(expiresAt) ||
      !signature
    ) {
      return sendJson(res, 403, {
        ok: false,
        error: 'invalid_challenge_payload',
      });
    }

    const challengeTier = typeof src.tier === 'string' ? src.tier : 'tier2_community';
    if (challengeTier !== 'tier2_community') {
      return sendJson(res, 403, {
        ok: false,
        error: 'tier0_escalation_forbidden',
        tier0_isolated: true,
      });
    }

    // 4) Verify HMAC-SHA256 blind signature (timingSafeEqual)
    const canonicalPayload = {
      seed,
      nonce,
      game_id: gameId,
      rule_semver: ruleSemver,
      issued_at: issuedAt,
      expires_at: expiresAt,
      tier: 'tier2_community',
    };
    if (!verifyTier2ChallengeSignature(canonicalPayload, signature, challengeSecret)) {
      return sendJson(res, 403, {
        ok: false,
        error: 'invalid_signature',
      });
    }

    // 5) Verify 15m TTL
    const now = Date.now();
    if (expiresAt < issuedAt || expiresAt - issuedAt > TIER2_CHALLENGE_TTL_MS + TIER2_TTL_SKEW_MS || now > expiresAt) {
      return sendJson(res, 403, {
        ok: false,
        error: 'challenge_expired',
      });
    }

    // 6) Nonce replay check
    if (usedTier2Nonces.has(nonce)) {
      return sendJson(res, 403, {
        ok: false,
        error: 'nonce_replayed',
      });
    }

    // 7) Validate non-empty action_tape array
    const actionTape = body.action_tape;
    if (!Array.isArray(actionTape) || actionTape.length === 0 || actionTape.length > TIER2_MAX_ACTION_TAPE_LEN) {
      return sendJson(res, 400, {
        ok: false,
        error: 'invalid_action_tape',
      });
    }

    const modelId = sanitizeText(body.model_id || body.model || 'community-dev-model', 100) || 'community-dev-model';
    const rawScore = Number(body.score);
    const score = body.score !== undefined && body.score !== null && Number.isFinite(rawScore) ? rawScore : null;

    // Record nonce & run strictly in bounded in-memory dev structures (zero disk/trace writes!)
    if (usedTier2Nonces.size >= TIER2_MAX_NONCES) {
      const oldest = usedTier2Nonces.values().next().value;
      if (oldest !== undefined) usedTier2Nonces.delete(oldest);
    }
    usedTier2Nonces.add(nonce);

    if (tier2DevRuns.length >= TIER2_MAX_DEV_RUNS) {
      tier2DevRuns.shift();
    }
    tier2DevRuns.push({
      nonce,
      game_id: gameId,
      rule_semver: ruleSemver,
      model_id: modelId,
      score,
      actions_count: actionTape.length,
      submitted_at: new Date(now).toISOString(),
      tier: 'tier2_community',
    });

    return sendJson(res, 201, {
      ok: true,
      tier: 'tier2_community',
      tier0_isolated: true,
      nonce,
      game_id: gameId,
      model_id: modelId,
    });
  }

  // ---- Top-8 Unified Route Plugins (/api/top8/{core,radar,funnel,media}/*) ----

  const top8SharedCtx = {
    repoRoot: REPO_ROOT,
    leaderboardPath: path.join(REPO_ROOT, 'benchmark', 'leaderboard.json'),
    allowedOrigins: [...ALLOWED_CORS_ORIGINS],
    ...(options.top8 || {}),
  };
  const top8CoreHandler = createTop8CoreRoutes({ ...top8SharedCtx, ...(options.top8Core || {}) });
  const top8RadarHandler = createTop8RadarRoutes({ ...top8SharedCtx, ...(options.top8Radar || {}) });
  const top8FunnelHandler = createTop8FunnelRoutes({ ...top8SharedCtx, ...(options.top8Funnel || {}) });
  const top8MediaHandler = createTop8MediaRoutes({ ...top8SharedCtx, ...(options.top8Media || {}) });
  const top8RouteRegistry = [
    { slice: 'core', prefix: '/api/top8/core', handler: top8CoreHandler },
    { slice: 'radar', prefix: '/api/top8/radar', handler: top8RadarHandler },
    { slice: 'funnel', prefix: '/api/top8/funnel', handler: top8FunnelHandler },
    { slice: 'media', prefix: '/api/top8/media', handler: top8MediaHandler },
  ];

  // ---- MotionArena v3 Unified Route Plugins (/api/v3/{node-arena,pve,bench,media}/*) ----

  const v3NodeArenaHandler = createV3NodeArenaRoutes({
    ...(options.v3NodeArena || {}),
  });
  const v3PveHandler = createV3PveRoutes({
    dbPath: path.join(dataDir, 'pve_v3_ledger.db'),
    schemaPath: SCHEMA_PATH,
    allowedOrigins: [...ALLOWED_CORS_ORIGINS],
    autoProvisionWallet: true,
    ...(options.v3Pve || {}),
  });
  const v3BenchHandler = createV3BenchRoutes({
    repoRoot: REPO_ROOT,
    ...(options.v3Bench || {}),
  });
  const v3MediaHandler = createV3MediaRoutes({
    videosDir: options.v3VideosDir || './local-videos',
    stateFile: path.join(dataDir, 'v3_media_queue.json'),
    corsOrigin: (originVal) =>
      /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(String(originVal || '')),
    ...(options.v3Media || {}),
  });
  const v3RouteRegistry = [
    { slice: 'node-arena', prefix: '/api/v3/node-arena', handler: v3NodeArenaHandler },
    { slice: 'pve', prefix: '/api/v3/pve', handler: v3PveHandler },
    { slice: 'bench', prefix: '/api/v3/bench', handler: v3BenchHandler },
    { slice: 'media', prefix: '/api/v3/media', handler: v3MediaHandler },
  ];

  function collectV3HealthCounts() {
    let benchVerifiedModels = 0;
    let benchHarnessCells = 0;
    try {
      const lbPath = path.join(REPO_ROOT, 'benchmark', 'v3_leaderboard.json');
      if (fs.existsSync(lbPath)) {
        const lb = JSON.parse(fs.readFileSync(lbPath, 'utf8'));
        benchVerifiedModels = Number(lb?.verified_models_count ?? lb?.verified_models ?? 0);
        benchHarnessCells = Number(lb?.harness_matrix?.total_cells ?? 0);
      }
    } catch {}

    let mediaVideos = 0;
    try {
      const vidDir = options.v3VideosDir || './local-videos';
      if (fs.existsSync(vidDir)) {
        mediaVideos = fs.readdirSync(vidDir).filter((f) => f.endsWith('.mp4')).length;
      }
    } catch {}

    let vaultGames = 0;
    try {
      const vaultCatPath = './local-vault/catalog/vault_catalog.json';
      if (fs.existsSync(vaultCatPath)) {
        const vc = JSON.parse(fs.readFileSync(vaultCatPath, 'utf8'));
        vaultGames = Number(vc?.count ?? (Array.isArray(vc?.games) ? vc.games.length : 0));
      }
    } catch {}

    const pveCat = v3PveHandler.catalog?.getSummary?.() || {};
    return {
      node_kernels: 9,
      pve_tier_s_games: Number(pveCat.tier_s_count ?? 26),
      pve_paid_ocr_count: Number(pveCat.paid_ocr_count ?? 0),
      bench_verified_models: benchVerifiedModels,
      bench_harness_cells: benchHarnessCells,
      media_videos: mediaVideos,
      h5_vault_games: vaultGames,
    };
  }

  // ---- Static File Serving (Same Origin for pve-platform/, arena, top8/, benchmark/, css/, data/, schemas/ & js/) ----

  function tryServeStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;

    const rawPathname = String(req.url || '/').split('?')[0];
    if (/(?:^|\/)\.\.(?:\/|$)/.test(rawPathname) || /%2e%2e/i.test(rawPathname) || /\\|%5c/i.test(rawPathname)) {
      sendError(res, 403, 'FORBIDDEN', 'Invalid path.');
      return true;
    }

    let decodedPathname;
    try {
      decodedPathname = decodeURIComponent(pathname);
    } catch {
      sendError(res, 400, 'BAD_REQUEST', 'Invalid path encoding.');
      return true;
    }
    if (decodedPathname.includes('\0') || decodedPathname.includes('\\')) {
      sendError(res, 403, 'FORBIDDEN', 'Invalid path.');
      return true;
    }
    const pathSegments = decodedPathname.split('/');
    if (pathSegments.some((seg) => seg === '..')) {
      sendError(res, 403, 'FORBIDDEN', 'Invalid path.');
      return true;
    }
    if (pathSegments.some((seg) => seg.length > 0 && seg.startsWith('.'))) {
      sendError(res, 403, 'FORBIDDEN', 'Forbidden path.');
      return true;
    }

    if (decodedPathname === '/favicon.ico') {
      res.writeHead(204, { 'Cache-Control': 'public, max-age=3600' });
      res.end();
      return true;
    }

    let targetPath = null;
    let allowedRoot = null;

    if (decodedPathname === '/' || decodedPathname === '/index.html' || decodedPathname === '/pve-platform' || decodedPathname === '/pve-platform/') {
      allowedRoot = __dirname;
      targetPath = path.join(__dirname, 'index.html');
    } else if (decodedPathname === '/arena' || decodedPathname === '/arena/' || decodedPathname === '/main' || decodedPathname === '/main.html') {
      allowedRoot = REPO_ROOT;
      targetPath = path.join(REPO_ROOT, 'index.html');
    } else if (decodedPathname.startsWith('/js/')) {
      allowedRoot = path.join(REPO_ROOT, 'js');
      const rel = decodedPathname.slice('/js/'.length);
      if (!rel) return false;
      targetPath = path.resolve(allowedRoot, rel);
    } else if (decodedPathname.startsWith('/css/')) {
      allowedRoot = path.join(REPO_ROOT, 'css');
      const rel = decodedPathname.slice('/css/'.length);
      if (!rel) return false;
      targetPath = path.resolve(allowedRoot, rel);
    } else if (decodedPathname.startsWith('/data/')) {
      allowedRoot = path.join(REPO_ROOT, 'data');
      const rel = decodedPathname.slice('/data/'.length);
      if (!rel) return false;
      targetPath = path.resolve(allowedRoot, rel);
    } else if (decodedPathname.startsWith('/schemas/')) {
      allowedRoot = path.join(REPO_ROOT, 'schemas');
      const rel = decodedPathname.slice('/schemas/'.length);
      if (!rel) return false;
      targetPath = path.resolve(allowedRoot, rel);
    } else if (decodedPathname.startsWith('/top8/')) {
      allowedRoot = path.join(REPO_ROOT, 'top8');
      const rel = decodedPathname.slice('/top8/'.length);
      if (!rel) return false;
      targetPath = path.resolve(allowedRoot, rel);
    } else if (decodedPathname.startsWith('/upgrade-v3/')) {
      allowedRoot = path.join(REPO_ROOT, 'upgrade-v3');
      const rel = decodedPathname.slice('/upgrade-v3/'.length);
      if (!rel) return false;
      targetPath = path.resolve(allowedRoot, rel);
    } else if (decodedPathname.startsWith('/benchmark/')) {
      allowedRoot = path.join(REPO_ROOT, 'benchmark');
      const rel = decodedPathname.slice('/benchmark/'.length);
      if (!rel) return false;
      targetPath = path.resolve(allowedRoot, rel);
    } else if (decodedPathname.startsWith('/h5-games/')) {
      allowedRoot = path.join(REPO_ROOT, 'h5-games');
      const rel = decodedPathname.slice('/h5-games/'.length);
      if (!rel) return false;
      targetPath = path.resolve(allowedRoot, rel);
    } else if (decodedPathname.startsWith('/botstudio-games/')) {
      allowedRoot = path.join(REPO_ROOT, 'botstudio-games');
      const rel = decodedPathname.slice('/botstudio-games/'.length);
      if (!rel) return false;
      targetPath = path.resolve(allowedRoot, rel);
    } else if (decodedPathname.startsWith('/pve-platform/')) {
      allowedRoot = __dirname;
      const rel = decodedPathname.slice('/pve-platform/'.length);
      if (!rel) return false;
      targetPath = path.resolve(allowedRoot, rel);
    } else if (!decodedPathname.startsWith('/api/') && !decodedPathname.startsWith('/v1/')) {
      allowedRoot = __dirname;
      const rel = decodedPathname.replace(/^\/+/, '');
      if (!rel) return false;
      targetPath = path.resolve(allowedRoot, rel);
    }

    if (!targetPath || !allowedRoot) return false;
    if (targetPath !== allowedRoot && !targetPath.startsWith(allowedRoot + path.sep)) {
      sendError(res, 403, 'FORBIDDEN', 'Invalid path.');
      return true;
    }

    const ext = path.extname(targetPath).toLowerCase();
    // Never expose server code, tests, SQL schema, DB, or dotfiles over static HTTP
    const baseName = path.basename(targetPath);
    if (
      !STATIC_MIME_TYPES[ext] ||
      BLOCKED_STATIC_EXTS.has(ext) ||
      baseName === 'server.mjs' ||
      baseName === 'test_pve_api.mjs' ||
      baseName.startsWith('test_') ||
      baseName.startsWith('.')
    ) {
      return false;
    }

    if (!fs.existsSync(targetPath)) {
      return false;
    }
    let stat;
    try {
      stat = fs.statSync(targetPath);
    } catch {
      return false;
    }
    if (!stat.isFile()) {
      return false;
    }

    // Prevent symlink escape outside the allowed root
    let realRoot;
    let realTarget;
    try {
      realRoot = fs.realpathSync(allowedRoot);
      realTarget = fs.realpathSync(targetPath);
    } catch {
      return false;
    }
    if (realTarget !== realRoot && !realTarget.startsWith(realRoot + path.sep)) {
      sendError(res, 403, 'FORBIDDEN', 'Invalid path.');
      return true;
    }
    const realExt = path.extname(realTarget).toLowerCase();
    const realBaseName = path.basename(realTarget);
    if (
      !STATIC_MIME_TYPES[realExt] ||
      BLOCKED_STATIC_EXTS.has(realExt) ||
      realBaseName === 'server.mjs' ||
      realBaseName === 'test_pve_api.mjs' ||
      realBaseName.startsWith('test_') ||
      realBaseName.startsWith('.')
    ) {
      return false;
    }

    const content = fs.readFileSync(realTarget);
    res.writeHead(200, {
      'Content-Type': STATIC_MIME_TYPES[realExt],
      'Content-Length': content.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(content);
    }
    return true;
  }

  // ---- Main HTTP Request Router ----

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      const pathname = urlObj.pathname;
      const method = req.method || 'GET';
      const origin = req.headers.origin;

      // Top-8 Unified Route Mounts (/api/top8/{health,core,radar,funnel,media}/*)
      if (pathname === '/api/top8/health' || pathname.startsWith('/api/top8/')) {
        const isLoopbackOrigin =
          origin && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin);
        if (isLoopbackOrigin) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
        }
        if (pathname === '/api/top8/health') {
          if (method === 'OPTIONS') {
            res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
            res.writeHead(204);
            res.end();
            return;
          }
          if (method === 'GET') {
            return sendJson(res, 200, {
              ok: true,
              service: 'motionarena-top8-unified',
              protocol: 'arena-protocol/v1',
              slices: top8RouteRegistry.map((entry) => entry.slice),
              prefixes: top8RouteRegistry.map((entry) => `${entry.prefix}/*`),
              ws_path: '/api/top8/core/byok/ws',
              time: new Date().toISOString(),
            });
          }
          return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method ${method} not allowed on /api/top8/health`);
        }

        for (const entry of top8RouteRegistry) {
          if (pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)) {
            const handled = await entry.handler(req, res, urlObj);
            if (handled) return;
          }
        }
        return sendError(res, 404, 'NOT_FOUND', `Top-8 API 路由不存在: ${method} ${pathname}`);
      }

      // MotionArena v3 Unified Route Mounts (/api/v3/{health,node-arena,pve,bench,media}/*)
      if (pathname === '/api/v3/health' || pathname.startsWith('/api/v3/')) {
        const isLoopbackOrigin =
          origin && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin);
        if (pathname === '/api/v3/health') {
          if (isLoopbackOrigin) {
            res.setHeader('Access-Control-Allow-Origin', origin);
            res.setHeader('Vary', 'Origin');
          }
          if (method === 'OPTIONS') {
            res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
            res.writeHead(204);
            res.end();
            return;
          }
          if (method === 'GET') {
            return sendJson(res, 200, {
              ok: true,
              service: 'motionarena-v3-unified',
              version: '3.0.0',
              slices: v3RouteRegistry.map((entry) => entry.slice),
              prefixes: v3RouteRegistry.map((entry) => `${entry.prefix}/*`),
              counts: collectV3HealthCounts(),
              time: new Date().toISOString(),
            });
          }
          return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method ${method} not allowed on /api/v3/health`);
        }

        for (const entry of v3RouteRegistry) {
          if (pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)) {
            const handled = await entry.handler(req, res, urlObj);
            if (handled) return;
          }
        }
        return sendError(res, 404, 'NOT_FOUND', `v3 API 路由不存在: ${method} ${pathname}`);
      }

      // Strict Loopback CORS for EdgeDeck (:8788) <-> PvE Gateway (:3860)
      if (origin && ALLOWED_CORS_ORIGINS.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-User-API-Key');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
      }
      if (method === 'OPTIONS') {
        if (origin && ALLOWED_CORS_ORIGINS.has(origin)) {
          res.setHeader('Access-Control-Max-Age', '600');
        }
        res.writeHead(204);
        res.end();
        return;
      }

      // Health check (live Magpie upstream probe)
      if (method === 'GET' && pathname === '/api/health') {
        const upstream = await probeOfficialUpstream({ force: true });
        return sendJson(res, 200, {
          ok: true,
          service: 'motionarena-pve-gateway',
          version: '2.0',
          official_upstream_mode: upstream.mode,
          official_upstream: {
            available: upstream.available,
            url: upstream.url,
            models_count: upstream.models_count,
            mode: upstream.mode,
            mapped_models: MAGPIE_MODEL_MAP,
          },
          games: [...VALID_GAMES],
          top8_slices: top8RouteRegistry.map((entry) => entry.slice),
          v3_slices: v3RouteRegistry.map((entry) => entry.slice),
          time: new Date().toISOString(),
        });
      }

      // Static NAS/H5 vault catalog passthrough (avoids stray 404 when root index.html runs on PvE port)
      if (method === 'GET' && pathname === '/api/h5-vault/catalog.json') {
        const vaultCatalogCandidates = [
          './local-vault/catalog/vault_catalog.json',
          './local-vault/catalog.json',
        ];
        for (const vaultCatalogPath of vaultCatalogCandidates) {
          if (fs.existsSync(vaultCatalogPath)) {
            try {
              const raw = fs.readFileSync(vaultCatalogPath, 'utf8');
              const parsed = JSON.parse(raw);
              return sendJson(res, 200, parsed);
            } catch {}
          }
        }
        return sendJson(res, 200, { ok: true, games: [], total: 0, source: 'pve-gateway-fallback' });
      }

      // V2 IQ Health & Local Tier-2 Community Fallback / CLI Dev Endpoints
      if (method === 'GET' && pathname === '/api/v2/iq-health') return handleIqHealth(req, res);
      if (method === 'GET' && pathname === '/api/public/community-summary') return handleCommunitySummary(req, res);
      if (pathname === '/v1/challenge') {
        if (method === 'POST') return await handleTier2Challenge(req, res);
        return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method ${method} not allowed on /v1/challenge`);
      }
      if (pathname === '/v1/submit') {
        if (method === 'POST') return await handleTier2Submit(req, res);
        return sendError(res, 405, 'METHOD_NOT_ALLOWED', `Method ${method} not allowed on /v1/submit`);
      }

      // Auth
      if (method === 'POST' && pathname === '/api/auth/register') return await handleRegister(req, res);
      if (method === 'POST' && pathname === '/api/auth/login') return await handleLogin(req, res);
      if (method === 'POST' && pathname === '/api/auth/logout') return handleLogout(req, res);
      if (method === 'GET' && pathname === '/api/auth/me') return handleMe(req, res);

      // Models & Wallet
      if (method === 'GET' && pathname === '/api/models') return await handleGetModels(req, res);
      if (method === 'GET' && pathname === '/api/wallet') return handleGetWallet(req, res);
      if (method === 'POST' && pathname === '/api/wallet/topup-demo') return await handleTopupDemo(req, res);

      // Custom AI Fighters & Public Community Fighter Arena
      if (method === 'GET' && pathname === '/api/fighters/public') return handleListPublicFighters(req, res, urlObj);
      if (method === 'GET' && pathname === '/api/fighters') return handleListFighters(req, res, urlObj);
      if (method === 'POST' && pathname === '/api/fighters') return await handleCreateFighter(req, res);
      const fighterMatch = pathname.match(/^\/api\/fighters\/([^/]+)$/);
      if (method === 'DELETE' && fighterMatch) return handleDeleteFighter(req, res, decodeURIComponent(fighterMatch[1]));

      // PvE Matches, Replay Export & Leaderboard
      if (method === 'GET' && pathname === '/api/pve/leaderboard') return handleLeaderboard(req, res, urlObj);
      if (method === 'GET' && pathname === '/api/pve/matches') return handleListMatches(req, res, urlObj);
      if (method === 'POST' && pathname === '/api/pve/matches') return await handleCreateMatch(req, res);

      const exportMatch = pathname.match(/^\/api\/pve\/matches\/([^/]+)\/export\.jsonl$/);
      if (method === 'GET' && exportMatch) return handleExportMatchJsonl(req, res, decodeURIComponent(exportMatch[1]));

      const moveMatch = pathname.match(/^\/api\/pve\/matches\/([^/]+)\/move$/);
      if (method === 'POST' && moveMatch) return await handleMatchMove(req, res, decodeURIComponent(moveMatch[1]));

      const getMatch = pathname.match(/^\/api\/pve\/matches\/([^/]+)$/);
      if (method === 'GET' && getMatch) return handleGetMatch(req, res, decodeURIComponent(getMatch[1]));

      // Static UI files
      if (tryServeStatic(req, res, pathname)) return;

      if (pathname.startsWith('/api/')) {
        return sendError(res, 404, 'NOT_FOUND', `API 路由不存在: ${method} ${pathname}`);
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    } catch (err) {
      if (err && err.statusCode && err.code) {
        return sendError(res, err.statusCode, err.code, err.message);
      }
      // Strictly redact any secret before logging
      console.error('[pve-gateway] internal error:', redactSecrets(err?.message || String(err)));
      return sendError(res, 500, 'INTERNAL_ERROR', '服务器内部错误，请稍后重试。');
    }
  });

  // Attach RFC-6455 BYOK Outbound WebSocket upgrade support (/api/top8/core/byok/ws)
  if (typeof top8CoreHandler.attachUpgrade === 'function') {
    top8CoreHandler.attachUpgrade(server);
  }

  function close() {
    clearInterval(sweepTimer);
    if (top8CoreHandler.gateway && top8CoreHandler.gateway.liveSockets) {
      for (const sock of top8CoreHandler.gateway.liveSockets) {
        try { sock.destroy(); } catch {}
      }
      top8CoreHandler.gateway.liveSockets.clear();
    }
    return new Promise((resolve) => {
      server.close(() => {
        try { v3PveHandler.close?.(); } catch {}
        try { db.close(); } catch {}
        resolve();
      });
    });
  }

  return {
    server,
    db,
    dataDir,
    dbPath,
    close,
    sweepStaleHolds,
    top8: {
      slices: top8RouteRegistry.map((entry) => entry.slice),
      coreGateway: top8CoreHandler.gateway || null,
    },
    v3: {
      slices: v3RouteRegistry.map((entry) => entry.slice),
    },
  };
}

function safeJsonParse(str, fallback) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

// Standalone CLI execution
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const port = Number(process.env.PVE_PORT ?? DEFAULT_PORT);
  const host = process.env.PVE_HOST || '127.0.0.1';
  const app = createPveApp();

  app.server.listen(port, host, () => {
    const addr = app.server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    console.log(
      `[pve-gateway] MotionArena Human-vs-LLM Arena running at http://${host}:${actualPort}/ (data=${app.dataDir})`
    );
  });

  const shutdown = () => {
    app.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
