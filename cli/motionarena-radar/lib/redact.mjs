export const REDACTION_FAILURE_CODE = 'REDACTION_FAILURE';

export class RedactionError extends Error {
  constructor(message = 'Fail-closed redaction check failed.') {
    super(message);
    this.name = 'RedactionError';
    this.code = REDACTION_FAILURE_CODE;
  }
}

const STRIPPED_KEYS = new Set([
  'system_prompt', 'private_prompt', 'raw_prompt', 'prompt', 'messages',
  'api_key', 'apikey', 'authorization', 'cookie', 'secret', 'password',
  'credentials', 'env', 'home_dir', 'homedir', 'token', 'access_token',
  'refresh_token', 'client_secret',
]);
const MODEL_FIELDS = new Set(['model', 'model_name', 'model_id', 'canonical_model']);
const FORBIDDEN_NICKS = [
  'DS快版', 'DS快板', 'DS慢版', 'ds快版', 'ds慢版',
  '千问Max', '千问35B', '千问3.7', '千问3.8', '智谱5.4', '豆包Pro',
];
const Q_SECRET = '(?:api_?key|access_?token|refresh_?token|client_?secret|token|secret|password|auth|authorization|key)';
const KV_SECRET = '(?:api_?key|access_?token|refresh_?token|client_?secret|authorization|cookie|password|secret|token)';

// [label, redactRegex, replacement, detectRegex]
const RULES = [
  ['private_prompt', /<(?:system|private_prompt|raw_prompt|developer_prompt)>[\s\S]*?<\/(?:system|private_prompt|raw_prompt|developer_prompt)>/gi, '[REDACTED_PROMPT]', /<(?:system|private_prompt|raw_prompt|developer_prompt)>/i],
  ['private_prompt', /\b(?:BEGIN|START)\s+(?:SYSTEM|PRIVATE)\s+PROMPT\b[\s\S]*?(?:\bEND\s+(?:SYSTEM|PRIVATE)\s+PROMPT\b|$)/gi, '[REDACTED_PROMPT]', /\b(?:BEGIN|START)\s+(?:SYSTEM|PRIVATE)\s+PROMPT\b/i],
  ['private_prompt', /\b(?:system_prompt|private_prompt|raw_prompt)\s*[:=][\s\S]*/gi, '[REDACTED_PROMPT]', /\b(?:system_prompt|private_prompt|raw_prompt)\s*[:=]/i],
  ['bearer', /\bBearer\s+[A-Za-z0-9._~+/=-]*/gi, '[REDACTED_BEARER]', /\bBearer\s+/i],
  ['sk_ant', /(?<![A-Za-z0-9])sk-ant-[A-Za-z0-9_-]*/g, '[REDACTED_KEY]', /(?<![A-Za-z0-9])sk-ant-[A-Za-z0-9_-]*/],
  ['sk_key', /(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]*/g, '[REDACTED_KEY]', /(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]*/],
  ['google_key', /(?<![A-Za-z0-9])AIza[A-Za-z0-9_-]*/g, '[REDACTED_KEY]', /(?<![A-Za-z0-9])AIza[A-Za-z0-9_-]*/],
  ['gh_token', /(?<![A-Za-z0-9])gh[pousr]_[A-Za-z0-9_]*/g, '[REDACTED_KEY]', /(?<![A-Za-z0-9])gh[pousr]_[A-Za-z0-9_]*/],
  ['github_pat', /(?<![A-Za-z0-9])github_pat_[A-Za-z0-9_]*/g, '[REDACTED_KEY]', /(?<![A-Za-z0-9])github_pat_[A-Za-z0-9_]*/],
  ['slack_token', /(?<![A-Za-z0-9])xox[baprs]-[A-Za-z0-9-]*/g, '[REDACTED_KEY]', /(?<![A-Za-z0-9])xox[baprs]-[A-Za-z0-9-]*/],
  ['aws_key', /(?<![A-Za-z0-9])AKIA[0-9A-Z]{4,}/g, '[REDACTED_KEY]', /(?<![A-Za-z0-9])AKIA[0-9A-Z]{4,}/],
  ['url_secret', new RegExp(`([?&])${Q_SECRET}=[^&#\\s"'\\\\)]*`, 'gi'), '$1[REDACTED_QUERY]', new RegExp(`[?&]${Q_SECRET}=`, 'i')],
  ['kv_secret', new RegExp(`\\b${KV_SECRET}\\s*[:=]\\s*(?:"[^"]*"|'[^']*'|[^\\s,;&}"']+)`, 'gi'), '[REDACTED_KV]', new RegExp(`\\b${KV_SECRET}\\s*[:=]\\s*(?!\\[REDACTED)\\S+`, 'i')],
  ['path_users', /\/Users\/[^\s"'`),;:\]]*/gi, '[REDACTED_PATH]', /\/Users\//i],
  ['path_volumes', /\/Volumes\/[^\s"'`),;:\]]*/gi, '[REDACTED_PATH]', /\/Volumes\//i],
  ['path_home', /\/home\/[^\s"'`),;:\]]*/gi, '[REDACTED_PATH]', /\/home\//i],
  ['path_tilde', /(^|[\s"'(=:,])~\/[^\s"'`),;:\]]*/g, '$1[REDACTED_PATH]', /(?:^|[\s"'(=:,])~\//],
  ['path_win_users', /[A-Za-z]:\\{1,4}Users\\{1,4}[^\s"'`),;:\]]*/gi, '[REDACTED_PATH]', /[A-Za-z]:\\{1,4}Users\\{1,4}/i],
  ['account', /harzva|acct-primary/gi, '[REDACTED_ACCOUNT]', /harzva|acct-primary/i],
];

function findRule(text) {
  if (typeof text !== 'string') return null;
  for (const [label, , , detect] of RULES) if (detect.test(text)) return label;
  return null;
}

export const containsForbiddenPattern = (text) => findRule(text) !== null;

export function hasForbiddenModelNickname(value) {
  if (typeof value !== 'string') return false;
  const lower = value.toLowerCase();
  return FORBIDDEN_NICKS.some((n) => lower.includes(n.toLowerCase()));
}

export function assertOfficialModelName(model) {
  if (typeof model !== 'string' || !model.trim()) throw new RedactionError('Model name must be a non-empty official string.');
  if (hasForbiddenModelNickname(model)) throw new RedactionError('Forbidden model nickname rejected; use official model name.');
  const hit = findRule(model);
  if (hit) throw new RedactionError(`Forbidden pattern (${hit}) rejected in model field.`);
  return model.trim();
}

export function redactText(text) {
  if (typeof text !== 'string') return text;
  return RULES.reduce((acc, [, re, rep]) => acc.replace(re, rep), text);
}

function walk(value, opts, seen) {
  if (value === null || value === undefined) return value;
  const type = typeof value;
  if (type === 'string') {
    if (opts.throwOnMatch) {
      const hit = findRule(value);
      if (hit) throw new RedactionError(`Forbidden pattern (${hit}) detected in payload.`);
    }
    return redactText(value);
  }
  if (type === 'number' || type === 'boolean') return value;
  if (type !== 'object') return undefined;
  if (value instanceof Date) return value.toISOString();
  if (seen.has(value)) throw new RedactionError('Circular structure rejected.');
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((item) => walk(item, opts, seen) ?? null);
    const out = {};
    for (const [key, raw] of Object.entries(value)) {
      const lower = key.toLowerCase();
      if (STRIPPED_KEYS.has(lower)) continue;
      if (MODEL_FIELDS.has(lower) && hasForbiddenModelNickname(raw)) {
        throw new RedactionError('Forbidden model nickname rejected in model field.');
      }
      const clean = walk(raw, opts, seen);
      if (clean !== undefined) out[key] = clean;
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

export function assertCleanPayload(payload) {
  let serialized;
  try { serialized = JSON.stringify(payload); } catch { throw new RedactionError('Payload failed JSON serialization check.'); }
  if (typeof serialized !== 'string') throw new RedactionError('Payload serialization produced empty output.');
  const hit = findRule(serialized);
  if (hit) throw new RedactionError(`Fail-closed redaction blocked surviving pattern (${hit}).`);
  return true;
}

export function sanitizePayload(payload, opts = {}) {
  const clean = walk(payload, opts, new WeakSet());
  assertCleanPayload(clean);
  return clean;
}
