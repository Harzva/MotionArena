/**
 * Copy, Model Naming, Voice Policy & Speech Sanitization Linter
 * MotionArena M3 (s5-replay2video)
 *
 * Zero external dependencies — Node ESM stdlib only.
 */

export const CANONICAL_MODELS = Object.freeze([
  'Qwen4-Max',
  'Qwen4-35B',
  'DeepSeek-V4.1-Flash',
  'DeepSeek-V4-Pro',
  'GLM-5.4',
  'Qwen3.8-Max',
  'Gemini-4-Neon',
  'Gemini-4-Carbon',
  'Gemini-4-Hydrogen',
  'Claude Opus 5.5',
  'Claude Sonnet 5.5',
  'GPT-6.3',
]);

export const ALLOWED_DOUBAO_VOICES = Object.freeze({
  '02-vivi': Object.freeze({
    id: '02-vivi',
    number: '02',
    name: 'Vivi',
    provider: 'doubao',
    voiceId: 'zh_female_vv_jupiter_bigtts',
    gender: 'female',
  }),
  '01-xiaohe': Object.freeze({
    id: '01-xiaohe',
    number: '01',
    name: '小荷',
    provider: 'doubao',
    voiceId: 'zh_female_xiaohe_jupiter_bigtts',
    gender: 'female',
  }),
  '04-xiaotian': Object.freeze({
    id: '04-xiaotian',
    number: '04',
    name: '小天',
    provider: 'doubao',
    voiceId: 'zh_male_xiaotian_jupiter_bigtts',
    gender: 'male',
  }),
});

export const BANNED_VOICES = Object.freeze([
  '03-yunzhou',
  'zh_male_yunzhou_jupiter_bigtts',
  '云舟',
  'Kore',
  '17-kore',
]);

export const BANNED_ENGINES = Object.freeze([
  'gemini-3.8-flash-tts',
  '/usr/bin/say',
  'say',
  'macos-say',
]);

// Hard-banned aliases: missing generation/version or colloquial nicknames.
const BANNED_MODEL_ALIAS_RULES = [
  { pattern: /DS\s*快版/gi, canonical: 'DeepSeek-V4.1-Flash', label: 'DS快版' },
  { pattern: /DS\s*快板/gi, canonical: 'DeepSeek-V4.1-Flash', label: 'DS快板' },
  { pattern: /DeepSeek\s*快[版板]/gi, canonical: 'DeepSeek-V4.1-Flash', label: 'DeepSeek快版' },
  { pattern: /\bDS[-\s]*Flash\b/gi, canonical: 'DeepSeek-V4.1-Flash', label: 'DS-Flash' },
  { pattern: /\bDeepSeek\s+Flash\b/gi, canonical: 'DeepSeek-V4.1-Flash', label: 'DeepSeek Flash' },
  { pattern: /\bDS[-\s]*(?:Pro|专业版)\b/gi, canonical: 'DeepSeek-V4-Pro', label: 'DS-Pro' },
  { pattern: /千问\s*Max(?![\d.])/gi, canonical: 'Qwen4-Max', label: '千问Max' },
  { pattern: /千问\s*35B\b/gi, canonical: 'Qwen4-35B', label: '千问35B' },
  { pattern: /(?<!Qwen4[\s-])(?<!Qwen3\.8[\s-])\bQwen[-\s]*Max\b/gi, canonical: 'Qwen4-Max', label: 'Qwen Max' },
  { pattern: /(?<!Qwen4[\s-])\bQwen[-\s]*35B\b/gi, canonical: 'Qwen4-35B', label: 'Qwen 35B' },
  { pattern: /智谱\s*GLM(?![-\s]*5\.4)/gi, canonical: 'GLM-5.4', label: '智谱GLM' },
  { pattern: /\bDeepSeek[-\s]*V4(?![\d.A-Za-z-]*Flash)(?![\d.A-Za-z-]*Pro)(?!\.1)/gi, canonical: 'DeepSeek-V4-Pro', label: 'DeepSeek-V4' },
];

// Soft alias variants: recognizable versioned Chinese/spacing variants -> warning recommending canonical ASCII name.
const VARIANT_MODEL_ALIAS_RULES = [
  { pattern: /千问\s*4[-\s]*Max\b/gi, canonical: 'Qwen4-Max', label: '千问4 Max' },
  { pattern: /千问\s*4[-\s]*35B\b/gi, canonical: 'Qwen4-35B', label: '千问4 35B' },
  { pattern: /千问\s*3\.8[-\s]*Max\b/gi, canonical: 'Qwen3.8-Max', label: '千问3.8 Max' },
  { pattern: /\bQwen\s*4\s+Max\b/gi, canonical: 'Qwen4-Max', label: 'Qwen 4 Max' },
  { pattern: /\bQwen\s*4\s+35B\b/gi, canonical: 'Qwen4-35B', label: 'Qwen 4 35B' },
  { pattern: /\bQwen\s*3\.8\s+Max\b/gi, canonical: 'Qwen3.8-Max', label: 'Qwen 3.8 Max' },
  { pattern: /\bDeepSeek[\s_]+V4\.1[\s_]+Flash\b/gi, canonical: 'DeepSeek-V4.1-Flash', label: 'DeepSeek V4.1 Flash' },
  { pattern: /\bDeepSeek[\s_]+V4[\s_]+Pro\b/gi, canonical: 'DeepSeek-V4-Pro', label: 'DeepSeek V4 Pro' },
  { pattern: /\bGLM[\s_]*5\.4\b/g, canonical: 'GLM-5.4', label: 'GLM 5.4' },
  { pattern: /\bGemini[\s_]+4[\s_]+(Neon|Carbon|Hydrogen)\b/gi, canonical: 'Gemini-4-$1', label: 'Gemini 4 variant' },
  { pattern: /\bClaude-Opus-5\.5\b/gi, canonical: 'Claude Opus 5.5', label: 'Claude-Opus-5.5' },
  { pattern: /\bClaude-Sonnet-5\.5\b/gi, canonical: 'Claude Sonnet 5.5', label: 'Claude-Sonnet-5.5' },
  { pattern: /\bGPT[\s_]*6\.3\b/gi, canonical: 'GPT-6.3', label: 'GPT 6.3' },
  { pattern: /\bDeepSeek-Flash\b/gi, canonical: 'DeepSeek-Flash', label: 'deepseek-flash (legacy reported API ID)' },
];

// Dev/AI-note copy strictly banned in user-facing titles, captions, descriptions, covers & narration.
const BANNED_DEV_NOTE_RULES = [
  { code: 'DEV_NOTE_GOOGLE_FLOW', pattern: /Google\s*Flow\s*生成/gi, label: 'Google Flow 生成' },
  { code: 'DEV_NOTE_GOOGLE_FLOW_TAG', pattern: /[（(]\s*Google\s*Flow[^）)]*[）)]/gi, label: '(Google Flow ...)' },
  { code: 'DEV_NOTE_REAL_VOICE', pattern: /高音质真人配音/gi, label: '高音质真人配音' },
  { code: 'DEV_NOTE_GEMINI_TTS', pattern: /Gemini\s*TTS/gi, label: 'Gemini TTS' },
  { code: 'DEV_NOTE_1080P', pattern: /\b1080p\b/gi, label: '1080p' },
  { code: 'DEV_NOTE_NEW_RELEASE', pattern: /\bNEW\s+RELEASE\b/gi, label: 'NEW RELEASE' },
  { code: 'DEV_NOTE_MULTI_AGENT', pattern: /多智能体协同调度/gi, label: '多智能体协同调度' },
  { code: 'DEV_NOTE_45_ROLES', pattern: /45\+\s*(?:伙伴)?角色/gi, label: '45+ 角色/伙伴角色' },
  { code: 'DEV_NOTE_OPEN_SKIN', pattern: /开源皮肤生态/gi, label: '开源皮肤生态' },
];

const BANNED_TTS_TEXT_RULES = [
  { code: 'BANNED_VOICE_YUNZHOU', pattern: /\b03-yunzhou\b/gi, label: '03-yunzhou' },
  { code: 'BANNED_VOICE_YUNZHOU_ID', pattern: /\bzh_male_yunzhou_jupiter_bigtts\b/gi, label: 'zh_male_yunzhou_jupiter_bigtts' },
  { code: 'BANNED_ENGINE_GEMINI_TTS', pattern: /gemini-3\.8-flash-tts/gi, label: 'gemini-3.8-flash-tts' },
  { code: 'BANNED_VOICE_KORE', pattern: /\bKore\b/g, label: 'Kore' },
  { code: 'BANNED_ENGINE_SAY', pattern: /\/usr\/bin\/say\b/gi, label: '/usr/bin/say' },
];

const PRIVATE_OR_SECRET_RULES = [
  { code: 'PRIVATE_PATH_USERS', pattern: /\/Users\/[^\s"'`]+/g, label: 'private /Users/ path' },
  { code: 'PRIVATE_PATH_VOLUMES', pattern: /\/Volumes\/[^\s"'`]+/g, label: 'private /Volumes/ path' },
  { code: 'SECRET_TOKEN_PREFIX', pattern: /\b(?:sk-[A-Za-z0-9_-]{16,}|xi_[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,})\b/g, label: 'possible API key' },
];

const CANONICAL_BY_LOWER = new Map(CANONICAL_MODELS.map((m) => [m.toLowerCase(), m]));
const CANONICAL_VOICE_BY_ID = new Map(
  Object.values(ALLOWED_DOUBAO_VOICES).map((v) => [v.voiceId, v])
);
const ALLOWED_VOICE_BY_NUMBER = new Map(
  Object.values(ALLOWED_DOUBAO_VOICES).map((v) => [v.number, v])
);

const EXACT_ALIAS_MAP = new Map([
  ['ds快版', 'DeepSeek-V4.1-Flash'],
  ['ds快板', 'DeepSeek-V4.1-Flash'],
  ['deepseek快版', 'DeepSeek-V4.1-Flash'],
  ['deepseek快板', 'DeepSeek-V4.1-Flash'],
  ['ds-flash', 'DeepSeek-V4.1-Flash'],
  ['ds flash', 'DeepSeek-V4.1-Flash'],
  ['deepseek flash', 'DeepSeek-V4.1-Flash'],
  ['deepseek-v4.1-flash', 'DeepSeek-V4.1-Flash'],
  ['deepseek v4.1 flash', 'DeepSeek-V4.1-Flash'],
  ['deepseek_v4.1_flash', 'DeepSeek-V4.1-Flash'],
  ['deepseek-v4-pro', 'DeepSeek-V4-Pro'],
  ['deepseek v4 pro', 'DeepSeek-V4-Pro'],
  ['deepseek_v4_pro', 'DeepSeek-V4-Pro'],
  ['ds-pro', 'DeepSeek-V4-Pro'],
  ['ds pro', 'DeepSeek-V4-Pro'],
  ['ds专业版', 'DeepSeek-V4-Pro'],
  ['千问max', 'Qwen4-Max'],
  ['千问 max', 'Qwen4-Max'],
  ['千问4 max', 'Qwen4-Max'],
  ['千问4-max', 'Qwen4-Max'],
  ['千问 4 max', 'Qwen4-Max'],
  ['qwen-max', 'Qwen4-Max'],
  ['qwen max', 'Qwen4-Max'],
  ['qwen4 max', 'Qwen4-Max'],
  ['qwen 4 max', 'Qwen4-Max'],
  ['qwen4_max', 'Qwen4-Max'],
  ['千问35b', 'Qwen4-35B'],
  ['千问 35b', 'Qwen4-35B'],
  ['千问4 35b', 'Qwen4-35B'],
  ['千问4-35b', 'Qwen4-35B'],
  ['千问 4 35b', 'Qwen4-35B'],
  ['qwen-35b', 'Qwen4-35B'],
  ['qwen 35b', 'Qwen4-35B'],
  ['qwen4 35b', 'Qwen4-35B'],
  ['qwen 4 35b', 'Qwen4-35B'],
  ['qwen4_35b', 'Qwen4-35B'],
  ['千问3.8 max', 'Qwen3.8-Max'],
  ['千问3.8-max', 'Qwen3.8-Max'],
  ['qwen 3.8 max', 'Qwen3.8-Max'],
  ['qwen3.8 max', 'Qwen3.8-Max'],
  ['qwen3.8_max', 'Qwen3.8-Max'],
  ['glm5.4', 'GLM-5.4'],
  ['glm 5.4', 'GLM-5.4'],
  ['glm_5.4', 'GLM-5.4'],
  ['智谱glm', 'GLM-5.4'],
  ['gemini 4 neon', 'Gemini-4-Neon'],
  ['gemini4-neon', 'Gemini-4-Neon'],
  ['gemini-4 neon', 'Gemini-4-Neon'],
  ['gemini 4 carbon', 'Gemini-4-Carbon'],
  ['gemini4-carbon', 'Gemini-4-Carbon'],
  ['gemini-4 carbon', 'Gemini-4-Carbon'],
  ['gemini 4 hydrogen', 'Gemini-4-Hydrogen'],
  ['gemini4-hydrogen', 'Gemini-4-Hydrogen'],
  ['gemini-4 hydrogen', 'Gemini-4-Hydrogen'],
  ['claude-opus-5.5', 'Claude Opus 5.5'],
  ['claude_opus_5.5', 'Claude Opus 5.5'],
  ['opus 5.5', 'Claude Opus 5.5'],
  ['claude-sonnet-5.5', 'Claude Sonnet 5.5'],
  ['claude_sonnet_5.5', 'Claude Sonnet 5.5'],
  ['sonnet 5.5', 'Claude Sonnet 5.5'],
  ['gpt6.3', 'GPT-6.3'],
  ['gpt 6.3', 'GPT-6.3'],
  ['gpt_6.3', 'GPT-6.3'],
]);

const BANNED_EXACT_ALIAS_KEYS = new Set([
  'ds快版',
  'ds快板',
  'deepseek快版',
  'deepseek快板',
  'ds-flash',
  'ds flash',
  'deepseek flash',
  'ds-pro',
  'ds pro',
  'ds专业版',
  '千问max',
  '千问 max',
  'qwen-max',
  'qwen max',
  '千问35b',
  '千问 35b',
  'qwen-35b',
  'qwen 35b',
  '智谱glm',
]);

/**
 * Resolve and validate an allowed Doubao 3.0 voice.
 * Accepts short catalog id ("02-vivi"), number ("02"), or full ByteDance voiceId.
 * Permanently rejects 03-yunzhou / zh_male_yunzhou_jupiter_bigtts / Kore / gemini-3.8-flash-tts / say.
 */
export function resolveAllowedVoice(voiceInput = '02-vivi') {
  const raw = String(voiceInput ?? '').trim();
  const lower = raw.toLowerCase();

  if (!raw) {
    throw new Error('VOICE_REQUIRED: Please specify one of 02-vivi, 01-xiaohe, 04-xiaotian.');
  }
  if (
    lower === '03-yunzhou' ||
    lower === '03' ||
    lower === 'zh_male_yunzhou_jupiter_bigtts' ||
    lower.includes('yunzhou') ||
    raw.includes('云舟')
  ) {
    throw new Error(`BANNED_VOICE: "${raw}" (03-yunzhou / zh_male_yunzhou_jupiter_bigtts) is permanently banned.`);
  }
  if (
    lower === 'kore' ||
    lower === '17-kore' ||
    lower.includes('gemini-3.8-flash-tts') ||
    lower === '/usr/bin/say' ||
    lower === 'say'
  ) {
    throw new Error(`BANNED_VOICE_OR_ENGINE: "${raw}" is forbidden. Use Doubao 3.0 (02-vivi, 01-xiaohe, 04-xiaotian).`);
  }

  const byShort = ALLOWED_DOUBAO_VOICES[lower];
  if (byShort) return { ...byShort };

  const byNum = ALLOWED_VOICE_BY_NUMBER.get(raw);
  if (byNum) return { ...byNum };

  const byId = CANONICAL_VOICE_BY_ID.get(raw);
  if (byId) return { ...byId };

  throw new Error(
    `UNSUPPORTED_VOICE: "${raw}". Allowed Doubao 3.0 voices: ${Object.keys(ALLOWED_DOUBAO_VOICES).join(', ')}.`
  );
}

/**
 * Inspect a model string and classify canonical / banned alias / variant / unknown.
 */
export function inspectModelName(raw) {
  const original = String(raw ?? '').trim();
  if (!original) {
    return { canonical: '', original: '', changed: false, status: 'empty' };
  }
  const exact = CANONICAL_MODELS.find((m) => m === original);
  if (exact) {
    return { canonical: exact, original, changed: false, status: 'canonical' };
  }
  const lower = original.toLowerCase().replace(/\s+/g, ' ');
  const byLower = CANONICAL_BY_LOWER.get(lower);
  if (byLower) {
    return { canonical: byLower, original, changed: true, status: 'alias_variant' };
  }
  const mapped = EXACT_ALIAS_MAP.get(lower);
  if (mapped) {
    return {
      canonical: mapped,
      original,
      changed: true,
      status: BANNED_EXACT_ALIAS_KEYS.has(lower) ? 'alias_banned' : 'alias_variant',
    };
  }
  return { canonical: original, original, changed: false, status: 'unknown' };
}

/**
 * Normalize a model identifier or known alias to its official canonical name.
 * Never fabricates a model name for unrecognized strings.
 */
export function normalizeModelName(raw) {
  return inspectModelName(raw).canonical;
}

/**
 * Sanitize text for TTS speech synthesis so Doubao 3.0 never reads literal
 * "斜杠" / "点" / "横杠" / "下划线" / query parameters.
 */
export function sanitizeForSpeech(text) {
  let s = String(text ?? '');
  // Strip full URLs and deep-link query params before touching individual symbols.
  s = s.replace(/https?:\/\/[^\s，。！？)]+/gi, ' ');
  s = s.replace(/\?(?:game|seed|ghost|match|replay|ref|id)=[^\s，。！？)]*/gi, ' ');
  s = s.replace(/&(?:game|seed|ghost|match|replay|ref|id)=[^\s，。！？)]*/gi, ' ');
  // Strip private filesystem paths if accidentally present.
  s = s.replace(/\/(?:Users|Volumes|tmp|var|etc)\/[^\s，。！？)]*/g, ' ');
  // Remove markdown links while preserving visible label text.
  s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  // Remove explicit spoken-punctuation trap words if injected.
  s = s.replace(/反斜杠|斜杠|下划线|横杠|破折号/g, ' ');
  // Remove markdown formatting markers and code fences.
  s = s.replace(/[`*_#~^<>|]+/g, ' ');
  // Replace bracketed parentheticals and technical symbols with natural pauses.
  s = s.replace(/[()（）[\]{}【】]/g, ' ');
  // Turn slashes, backslashes, equals, ampersands, pluses, colons, semicolons into subtle pause/space.
  s = s.replace(/[\/\\]+/g, '，');
  s = s.replace(/[=&+@$:;]+/g, ' ');
  // Strip literal ASCII percent if numeric -> natural Chinese spoken phrase.
  s = s.replace(/(\d+)\s*\.\s*(\d+)\s*%/g, '百分之$1点$2');
  s = s.replace(/(\d+)\s*%/g, '百分之$1');
  // Strip ASCII dots and hyphens/dashes so TTS never reads "点" or "横杠".
  // Note: preserves Chinese prosody punctuation (， 。 ！ ？ 、).
  s = s.replace(/[-–—‐‑‒−]+/g, ' ');
  s = s.replace(/\.+/g, ' ');
  s = s.replace(/\?+/g, ' ');
  // Clean up duplicate pauses and whitespace.
  s = s.replace(/\s*([，。！？、])\s*/g, '$1');
  s = s.replace(/([，、]){2,}/g, '，');
  s = s.replace(/^[\s，、。！？]+|[\s，、]+$/g, '');
  s = s.replace(/\s{2,}/g, ' ').trim();
  return s;
}

/**
 * Count CJK-equivalent spoken syllables/characters for Doubao 3.0 1.0x pacing budget.
 * - Pure Hanzi: 1 char = 1.0
 * - ASCII alphanumeric tokens (e.g. "Qwen4-Max", "DeepSeek-V4.1-Flash"):
 *   ceil(alnumLength * 0.5) so long English model tags are budgeted honestly.
 * - Whitespace & punctuation are excluded.
 */
export function countCjkEquivalentChars(text) {
  const s = String(text ?? '');
  const hanMatches = s.match(/\p{Script=Han}/gu) || [];
  let total = hanMatches.length;

  const asciiClean = s.replace(/\p{Script=Han}/gu, ' ');
  const tokens = asciiClean.match(/[A-Za-z0-9]+/g) || [];
  for (const tok of tokens) {
    total += Math.ceil(tok.length * 0.5);
  }
  return total;
}

/**
 * Proportional CJK-equivalent char ceiling ensuring 1.0x native Doubao speed (ZERO atempo > 1.05).
 * Anchors: 16s -> <= 42 chars, 20s -> <= 48 chars.
 */
export function maxNarrationChars(durationSec = 16) {
  const d = Number(durationSec);
  if (!Number.isFinite(d) || d <= 0) return 0;
  if (d === 16) return 42;
  if (d === 20) return 48;
  if (d < 16) return Math.max(1, Math.floor(d * (42 / 16)));
  if (d < 20) return Math.round(42 + ((d - 16) / 4) * 6);
  return Math.floor(d * (48 / 20));
}

/**
 * Validate narration length against durationSec so audio fits comfortably at 1.0x speed.
 */
export function validateNarrationLength(text, durationSec = 16) {
  const d = Number(durationSec);
  const charCount = countCjkEquivalentChars(text);
  const maxChars = maxNarrationChars(d);
  const ok = Number.isFinite(d) && d > 0 && charCount <= maxChars;
  return {
    ok,
    charCount,
    maxChars,
    durationSec: d,
    overflow: Math.max(0, charCount - maxChars),
    estimatedSecAt1x: Number((charCount / 3.2).toFixed(2)),
    reason: ok ? null : `NARRATION_TOO_LONG: ${charCount} CJK-equiv chars exceeds ${maxChars} max for ${d}s (1.0x speed limit).`,
  };
}

function maskCanonicalModels(text) {
  let out = String(text ?? '');
  const sorted = [...CANONICAL_MODELS].sort((a, b) => b.length - a.length);
  for (const model of sorted) {
    out = out.split(model).join(' ⟦CANONMODEL⟧ ');
  }
  return out;
}

function collectTextFields(payload) {
  if (typeof payload === 'string') {
    return [{ field: 'text', value: payload, isNarration: false }];
  }
  if (!payload || typeof payload !== 'object') {
    return [];
  }
  const fields = [];
  const pushStr = (field, val, isNarration = false) => {
    if (typeof val === 'string' && val.trim().length > 0) {
      fields.push({ field, value: val, isNarration });
    }
  };
  pushStr('text', payload.text, Boolean(payload.isNarration));
  pushStr('title', payload.title, false);
  pushStr('description', payload.description, false);
  pushStr('caption', payload.caption, false);
  pushStr('coverText', payload.coverText, false);
  pushStr('narration', payload.narration, true);
  pushStr('narrationText', payload.narrationText, true);
  pushStr('speechText', payload.speechText, true);
  pushStr('innerOsText', payload.innerOsText, true);
  if (Array.isArray(payload.tags)) {
    for (let i = 0; i < payload.tags.length; i++) {
      pushStr(`tags[${i}]`, payload.tags[i], false);
    }
  }
  return fields;
}

/**
 * Comprehensive copy linter for video titles, descriptions, covers, captions,
 * narration scripts, model IDs, and TTS voice/engine settings.
 *
 * @returns {{ ok: boolean, violations: Array, warnings: Array, sanitized_text: string }}
 */
export function lintVideoCopy(payload) {
  const violations = [];
  const warnings = [];

  const isString = typeof payload === 'string';
  const fields = collectTextFields(payload);
  const obj = isString || !payload || typeof payload !== 'object' ? {} : payload;

  // 1. Validate explicit voice / engine metadata.
  if (obj.voice !== undefined && obj.voice !== null && obj.voice !== '') {
    try {
      resolveAllowedVoice(obj.voice);
    } catch (err) {
      violations.push({
        code: 'BANNED_OR_INVALID_VOICE',
        field: 'voice',
        match: String(obj.voice),
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
  if (obj.ttsVoice !== undefined && obj.ttsVoice !== null && obj.ttsVoice !== '') {
    try {
      resolveAllowedVoice(obj.ttsVoice);
    } catch (err) {
      violations.push({
        code: 'BANNED_OR_INVALID_VOICE',
        field: 'ttsVoice',
        match: String(obj.ttsVoice),
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
  if (obj.engine !== undefined && obj.engine !== null && obj.engine !== '') {
    const engLower = String(obj.engine).trim().toLowerCase();
    if (BANNED_ENGINES.some((b) => engLower === b.toLowerCase() || engLower.includes('gemini-3.8-flash-tts') || engLower.includes('/usr/bin/say'))) {
      violations.push({
        code: 'BANNED_TTS_ENGINE',
        field: 'engine',
        match: String(obj.engine),
        message: `Engine "${obj.engine}" is forbidden. Use Doubao 3.0 (doubao-seeduplex-3.0).`,
      });
    }
  }

  // 2. Validate explicit atempo invariant if provided.
  if (obj.atempo !== undefined && obj.atempo !== null) {
    const at = Number(obj.atempo);
    if (Number.isFinite(at) && at > 1.05) {
      violations.push({
        code: 'ATEMPO_EXCEEDED',
        field: 'atempo',
        match: String(obj.atempo),
        message: `atempo=${at} exceeds maximum 1.05. Shorten narration text for 1.0x natural speed.`,
      });
    }
  }

  // 3. Validate explicit modelIds array if provided.
  if (Array.isArray(obj.modelIds)) {
    for (let i = 0; i < obj.modelIds.length; i++) {
      const info = inspectModelName(obj.modelIds[i]);
      if (info.status === 'alias_banned') {
        violations.push({
          code: 'BANNED_MODEL_ALIAS',
          field: `modelIds[${i}]`,
          match: info.original,
          suggestion: info.canonical,
          message: `Banned model alias "${info.original}". Use official canonical name "${info.canonical}".`,
        });
      } else if (info.status === 'alias_variant') {
        warnings.push({
          code: 'NON_CANONICAL_MODEL_VARIANT',
          field: `modelIds[${i}]`,
          match: info.original,
          suggestion: info.canonical,
          message: `Prefer official canonical name "${info.canonical}" over "${info.original}".`,
        });
      }
    }
  }

  // 4. Scan all text fields.
  for (const { field, value, isNarration } of fields) {
    // 4a. Private paths & secrets
    for (const rule of PRIVATE_OR_SECRET_RULES) {
      rule.pattern.lastIndex = 0;
      const m = rule.pattern.exec(value);
      if (m) {
        violations.push({
          code: rule.code,
          field,
          match: rule.code === 'SECRET_TOKEN_PREFIX' ? '[REDACTED]' : m[0].slice(0, 60),
          message: `Detected ${rule.label} in "${field}". Remove before publishing.`,
        });
      }
    }

    // 4b. Banned TTS voices/engines mentioned in copy
    for (const rule of BANNED_TTS_TEXT_RULES) {
      rule.pattern.lastIndex = 0;
      const m = rule.pattern.exec(value);
      if (m) {
        violations.push({
          code: rule.code,
          field,
          match: m[0],
          message: `Banned TTS voice/engine "${m[0]}" referenced in "${field}".`,
        });
      }
    }

    // 4c. Dev / AI-note copy
    for (const rule of BANNED_DEV_NOTE_RULES) {
      rule.pattern.lastIndex = 0;
      const m = rule.pattern.exec(value);
      if (m) {
        violations.push({
          code: rule.code,
          field,
          match: m[0],
          message: `Dev/AI-note copy "${m[0]}" is banned in audience-facing "${field}".`,
        });
      }
    }

    // 4d. Banned model aliases (mask exact canonical forms first to avoid false matches)
    const masked = maskCanonicalModels(value);
    for (const rule of BANNED_MODEL_ALIAS_RULES) {
      rule.pattern.lastIndex = 0;
      const m = rule.pattern.exec(masked);
      if (m) {
        violations.push({
          code: 'BANNED_MODEL_ALIAS',
          field,
          match: m[0],
          suggestion: rule.canonical,
          message: `Banned model alias "${m[0]}" in "${field}". Use canonical "${rule.canonical}".`,
        });
      }
    }

    // 4e. Variant model names (warnings unless exact canonical)
    for (const rule of VARIANT_MODEL_ALIAS_RULES) {
      rule.pattern.lastIndex = 0;
      const m = rule.pattern.exec(masked);
      if (m) {
        const isLegacyExactId = /^deepseek-flash$/i.test(m[0]);
        warnings.push({
          code: isLegacyExactId ? 'LEGACY_REPORTED_MODEL_ID' : 'NON_CANONICAL_MODEL_VARIANT',
          field,
          match: m[0],
          suggestion: isLegacyExactId ? m[0] : m[0].replace(rule.pattern, rule.canonical),
          message: isLegacyExactId
            ? `Legacy reported API ID "${m[0]}" preserved verbatim for provenance; do not mislabel as DeepSeek-V4.1-Flash unless confirmed by api_model.`
            : `Use canonical model name "${rule.canonical}" instead of "${m[0]}" in "${field}".`,
        });
      }
    }

    // 4f. Narration-specific literal punctuation / URL-readout checks
    if (isNarration) {
      const noCanon = maskCanonicalModels(value);
      if (/[\/\\_]|\?(?:game|seed|ghost)=|&seed=/i.test(noCanon)) {
        violations.push({
          code: 'SPEECH_LITERAL_PUNCTUATION',
          field,
          match: (noCanon.match(/[\/\\_]|\?(?:game|seed|ghost)=|&seed=/i) || [''])[0],
          message: `Narration "${field}" contains literal slash/underscore/query tokens that TTS reads aloud.`,
        });
      }
      if (/斜杠|反斜杠|下划线|横杠/.test(noCanon)) {
        violations.push({
          code: 'SPEECH_PUNCTUATION_WORD',
          field,
          match: (noCanon.match(/斜杠|反斜杠|下划线|横杠/) || [''])[0],
          message: `Narration "${field}" contains literal punctuation readout words.`,
        });
      }
      if (/(?:[A-Za-z0-9]\.[A-Za-z0-9]|\.\.)/.test(noCanon)) {
        warnings.push({
          code: 'SPEECH_DOT_TOKEN',
          field,
          match: (noCanon.match(/(?:[A-Za-z0-9]\.[A-Za-z0-9]|\.\.)/) || [''])[0],
          message: `Narration "${field}" contains dot token; sanitizeForSpeech() will strip it before TTS.`,
        });
      }
    }
  }

  // 5. Narration duration budget check
  const primaryNarration = obj.narrationText ?? obj.narration ?? (isString && obj.durationSec ? payload : '');
  const durationSec = Number(obj.durationSec ?? 0);
  if (typeof primaryNarration === 'string' && primaryNarration.trim() && durationSec > 0) {
    const lenCheck = validateNarrationLength(primaryNarration, durationSec);
    if (!lenCheck.ok) {
      violations.push({
        code: 'NARRATION_TOO_LONG',
        field: obj.narrationText !== undefined ? 'narrationText' : obj.narration !== undefined ? 'narration' : 'text',
        match: `${lenCheck.charCount}/${lenCheck.maxChars}`,
        message: lenCheck.reason,
      });
    }
  }

  // 6. Build sanitized speech preview string
  const baseForSpeech =
    typeof obj.narrationText === 'string' && obj.narrationText.trim()
      ? obj.narrationText
      : typeof obj.narration === 'string' && obj.narration.trim()
        ? obj.narration
        : typeof obj.text === 'string'
          ? obj.text
          : isString
            ? payload
            : fields.map((f) => f.value).join('，');

  // Apply canonical replacement on known aliases in sanitized_text preview
  let preSanitized = String(baseForSpeech ?? '');
  for (const rule of BANNED_MODEL_ALIAS_RULES) {
    preSanitized = preSanitized.replace(rule.pattern, rule.canonical);
  }
  const sanitized_text = sanitizeForSpeech(preSanitized);

  return {
    ok: violations.length === 0,
    violations,
    warnings,
    sanitized_text,
  };
}
