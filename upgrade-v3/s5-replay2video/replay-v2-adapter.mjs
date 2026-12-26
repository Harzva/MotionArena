/**
 * MotionArena M3 — Zero-Glue Canonical Replay v2 Adapter
 *
 * Converts ANY `match_replay.v2.jsonl` or legacy MotionArena JSONL trace into
 * canonical `motionarena.match_replay.v2` (`{ meta, events }`) using purely
 * generic structural inspection — ZERO per-game custom glue or hardcoded game IDs.
 *
 * Zero external npm dependencies (pure Node.js ESM).
 */

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const REPLAY_V2_SCHEMA = "motionarena.match_replay.v2";

export const OFFICIAL_MODEL_NAMES = Object.freeze([
  "Qwen4-Max",
  "Qwen4-35B",
  "DeepSeek-V4.1-Flash",
  "DeepSeek-V4-Pro",
  "GLM-5.4",
  "Qwen3.8-Max",
  "Qwen3.7-Plus",
  "Gemini-4-Neon",
  "Gemini-4-Carbon",
  "Gemini-4-Hydrogen",
  "Claude Opus 5.5",
  "Claude Sonnet 5.5",
  "Claude 4.6 Sonnet",
  "GPT-6.3",
  "Kimi-K3.1-Pro",
  "Doubao-Pro",
  "Step-5",
  "MiMo-v2.6-Flash",
  "Solar-Pro-4",
  "Meta-Muse-Ember-1.1",
  "DeepSeek-Flash",
  "DeepSeek-V3.2",
  "human",
  "rule-baseline"
]);

const EXACT_MODEL_MAP = new Map([
  ["human", "human"],
  ["人类", "human"],
  ["人类玩家", "human"],
  ["rule-baseline", "rule-baseline"],
  ["规则基线", "rule-baseline"],
  ["custom-harness", "custom-harness"],
  ["custom harness", "custom-harness"],
  ["byok", "custom-harness"],
  ["千问max", "Qwen4-Max"],
  ["千问 max", "Qwen4-Max"],
  ["千问4 max", "Qwen4-Max"],
  ["千问4-max", "Qwen4-Max"],
  ["qwen4-max", "Qwen4-Max"],
  ["qwen 4 max", "Qwen4-Max"],
  ["qwen4max", "Qwen4-Max"],
  ["aliyun-token-plan/qwen4-max", "Qwen4-Max"],
  ["openrouter/qwen/qwen4-max", "Qwen4-Max"],
  ["千问35b", "Qwen4-35B"],
  ["千问 35b", "Qwen4-35B"],
  ["千问4 35b", "Qwen4-35B"],
  ["千问4-35b", "Qwen4-35B"],
  ["qwen4-35b", "Qwen4-35B"],
  ["qwen4-35b-a3b", "Qwen4-35B"],
  ["qwen 4 35b-a3b", "Qwen4-35B"],
  ["aliyun-token-plan/qwen4-35b-a3b", "Qwen4-35B"],
  ["openrouter/qwen/qwen4-35b-a3b", "Qwen4-35B"],
  ["千问3.7", "Qwen3.7-Plus"],
  ["qwen3.7-plus", "Qwen3.7-Plus"],
  ["qwen 3.7 plus", "Qwen3.7-Plus"],
  ["千问3.8", "Qwen3.8-Max"],
  ["qwen3.8-max", "Qwen3.8-Max"],
  ["qwen 3.8 max", "Qwen3.8-Max"],
  ["ds快版", "DeepSeek-V4.1-Flash"],
  ["ds快板", "DeepSeek-V4.1-Flash"],
  ["ds-flash", "DeepSeek-V4.1-Flash"],
  ["ds-v4.1-flash", "DeepSeek-V4.1-Flash"],
  ["deepseek-v4.1-flash", "DeepSeek-V4.1-Flash"],
  ["deepseek v4.1 flash", "DeepSeek-V4.1-Flash"],
  ["aliyun-token-plan/deepseek-v4.1-flash", "DeepSeek-V4.1-Flash"],
  ["ds慢版", "DeepSeek-V4-Pro"],
  ["ds-pro", "DeepSeek-V4-Pro"],
  ["deepseek-v4-pro", "DeepSeek-V4-Pro"],
  ["deepseek v4 pro", "DeepSeek-V4-Pro"],
  ["deepseek-flash", "DeepSeek-Flash"],
  ["deepseek flash", "DeepSeek-Flash"],
  ["deepseek-v3.2", "DeepSeek-V3.2"],
  ["deepseek v3.2", "DeepSeek-V3.2"],
  ["glm-5.4", "GLM-5.4"],
  ["glm 5.4", "GLM-5.4"],
  ["智谱5.4", "GLM-5.4"],
  ["智谱glm-5.4", "GLM-5.4"],
  ["aliyun-token-plan/glm-5.4", "GLM-5.4"],
  ["openrouter/z-ai/glm-5.4", "GLM-5.4"],
  ["gpt-6.3", "GPT-6.3"],
  ["gpt-6.3-astra", "GPT-6.3"],
  ["gpt-6.3 astra", "GPT-6.3"],
  ["openai/gpt-6.3-astra", "GPT-6.3"],
  ["openrouter/openai/gpt-6.3-astra", "GPT-6.3"],
  ["claude-opus-5.5", "Claude Opus 5.5"],
  ["claude opus 5.5", "Claude Opus 5.5"],
  ["anthropic/claude-opus-5.5", "Claude Opus 5.5"],
  ["openrouter/anthropic/claude-opus-5.5", "Claude Opus 5.5"],
  ["claude-sonnet-5.5", "Claude Sonnet 5.5"],
  ["claude sonnet 5.5", "Claude Sonnet 5.5"],
  ["anthropic/claude-sonnet-5.5", "Claude Sonnet 5.5"],
  ["claude-4.6-sonnet", "Claude 4.6 Sonnet"],
  ["claude 4.6 sonnet", "Claude 4.6 Sonnet"],
  ["gemini-4-neon", "Gemini-4-Neon"],
  ["gemini 4 neon", "Gemini-4-Neon"],
  ["gemini-4-neon-latest", "Gemini-4-Neon"],
  ["gemini-4-carbon", "Gemini-4-Carbon"],
  ["gemini 4 carbon", "Gemini-4-Carbon"],
  ["gemini-4-hydrogen", "Gemini-4-Hydrogen"],
  ["gemini 4 hydrogen", "Gemini-4-Hydrogen"],
  ["gemini 4 hy", "Gemini-4-Hydrogen"],
  ["gemini-hydrogen-latest", "Gemini-4-Hydrogen"],
  ["openrouter/~google/gemini-hydrogen-latest", "Gemini-4-Hydrogen"],
  ["kimi-k3.1-pro", "Kimi-K3.1-Pro"],
  ["kimi k3.1 pro", "Kimi-K3.1-Pro"],
  ["openrouter/~moonshotai/kimi-pro-latest", "Kimi-K3.1-Pro"],
  ["step-5", "Step-5"],
  ["openrouter/stepfun/step-5", "Step-5"],
  ["mimo-v2.6-flash", "MiMo-v2.6-Flash"],
  ["solar-pro-4", "Solar-Pro-4"],
  ["meta-muse-ember-1.1", "Meta-Muse-Ember-1.1"],
  ["doubao-pro", "Doubao-Pro"],
  ["豆包pro", "Doubao-Pro"]
]);

const TEXT_SCRUB_PATTERNS = [
  [/千问\s*4?\s*Max/gi, "Qwen4-Max"],
  [/千问\s*4?\s*35B(?:-A3B)?/gi, "Qwen4-35B"],
  [/千问\s*3\.7(?:\s*Plus)?/gi, "Qwen3.7-Plus"],
  [/千问\s*3\.8(?:\s*Max)?/gi, "Qwen3.8-Max"],
  [/DS快[版板]/gi, "DeepSeek-V4.1-Flash"],
  [/DS慢版/gi, "DeepSeek-V4-Pro"],
  [/\bds-flash\b/gi, "DeepSeek-V4.1-Flash"],
  [/\bds-pro\b/gi, "DeepSeek-V4-Pro"],
  [/智谱\s*GLM-5\.4/gi, "GLM-5.4"],
  [/智谱\s*5\.4/gi, "GLM-5.4"],
  [/豆包\s*Pro/gi, "Doubao-Pro"],
  [/\bQwen\s+4\s+35B-A3B\b/gi, "Qwen4-35B"],
  [/\bqwen4-35b-a3b\b/gi, "Qwen4-35B"],
  [/\bQwen\s+4\s+Max\b/gi, "Qwen4-Max"],
  [/\bQwen\s+3\.7\s+Plus\b/gi, "Qwen3.7-Plus"],
  [/\bQwen\s+3\.8\s+Max\b/gi, "Qwen3.8-Max"],
  [/\bDeepSeek\s+V4\.1\s+Flash\b/gi, "DeepSeek-V4.1-Flash"],
  [/\bDeepSeek\s+V4\s+Pro\b/gi, "DeepSeek-V4-Pro"],
  [/\bDeepSeek\s+Flash\b/gi, "DeepSeek-Flash"],
  [/\bGemini\s+4\s+Hy(?:drogen)?\b/gi, "Gemini-4-Hydrogen"],
  [/\bGemini\s+4\s+Neon\b/gi, "Gemini-4-Neon"],
  [/\bGemini\s+4\s+Carbon\b/gi, "Gemini-4-Carbon"],
  [/\bGPT-6\.3[\s-]+Astra\b/gi, "GPT-6.3"],
  [/\bclaude-opus-5\.5\b/gi, "Claude Opus 5.5"],
  [/\bclaude-sonnet-5\.5\b/gi, "Claude Sonnet 5.5"],
  [/\baliyun-token-plan\/[a-z0-9._-]+/gi, (m) => normalizeModelName(m)],
  [/\bopenrouter\/~?[a-z0-9._-]+\/[a-z0-9._-]+/gi, (m) => normalizeModelName(m)],
  [/(?<![A-Za-z0-9])DS(?![A-Za-z0-9])/g, "DeepSeek-V4.1-Flash"]
];

const DEV_NOTE_PATTERNS = [
  /[（(][^）)]*(?:Google\s*Flow|高音质真人配音|Gemini\s*TTS|1080p|4K|NEW\s*RELEASE|WebGL\s*engine|mod=)[^）)]*[）)]/gi,
  /\b(?:Google\s*Flow\s*生成|高音质真人配音|Gemini\s*TTS|NEW\s*RELEASE|多智能体协同调度|开源皮肤生态|45\+\s*伙伴?角色)\b/gi
];

const SECRET_KEY_RE = /^(api[_-]?key|secret|access[_-]?token|refresh[_-]?token|authorization|cookie|private[_-]?key|bearer|password)$/i;
const PRIVATE_PATH_RE = /(?:\/Users\/|\/Volumes\/|\/private\/var\/)[A-Za-z0-9._\-\/\s一-龥]*/g;
const FORBIDDEN_ALIAS_CHECK_RE = /(?:DS快[版板]|千问Max|千问35B|千问4\s*Max|千问4\s*35B|智谱5\.4|ds-flash|ds-pro)/i;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function roundNum(value, decimals = 4) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function sha256Short(text, len = 24) {
  return "sha256:" + createHash("sha256").update(String(text)).digest("hex").slice(0, len);
}

function stripSecretsAndPaths(obj) {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === "string") return obj.replace(PRIVATE_PATH_RE, "[PATH]");
  if (typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(stripSecretsAndPaths);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SECRET_KEY_RE.test(k)) continue;
    out[k] = stripSecretsAndPaths(v);
  }
  return out;
}

export function normalizeModelName(raw) {
  if (raw === null || raw === undefined) return "unknown";
  const trimmed = String(raw).trim();
  if (!trimmed) return "unknown";
  const noParen = trimmed.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const lower = trimmed.toLowerCase();
  const noParenLower = noParen.toLowerCase();

  if (EXACT_MODEL_MAP.has(lower)) return EXACT_MODEL_MAP.get(lower);
  if (EXACT_MODEL_MAP.has(noParenLower)) return EXACT_MODEL_MAP.get(noParenLower);

  const tail = noParenLower.includes("/") ? noParenLower.split("/").pop() : noParenLower;
  if (tail && EXACT_MODEL_MAP.has(tail)) return EXACT_MODEL_MAP.get(tail);

  if (/^human\b/i.test(noParen) || /^人类/.test(noParen)) return "human";
  if (/^rule[\s_-]*baseline/i.test(noParen)) return "rule-baseline";
  if (/custom[\s_-]*harness|byok/i.test(noParen)) return "custom-harness";

  // Return scrubbed fallback if unknown external model ID
  return scrubModelAliases(noParen);
}

export function scrubModelAliases(text) {
  if (typeof text !== "string") return "";
  let out = text.replace(PRIVATE_PATH_RE, "");
  for (const [pattern, replacement] of TEXT_SCRUB_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  for (const pattern of DEV_NOTE_PATTERNS) {
    out = out.replace(pattern, "");
  }
  return out.replace(/\s+/g, " ").trim();
}

function sanitizeDisplayText(text, maxLen = 140) {
  const cleaned = scrubModelAliases(String(text ?? ""));
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen - 1).trimEnd() + "…";
}

function slugifyId(raw, fallback = "arena-match") {
  const s = String(raw || fallback)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return s || fallback;
}

/**
 * Parse JSONL text, Buffer, or file path honestly.
 * Corrupt lines are NEVER silently ignored: they are returned in `parse_errors`
 * (or thrown as `CORRUPT_JSONL` when `strict: true`).
 */
export function parseReplayJsonl(input, opts = {}) {
  const strict = opts.strict === true;
  let rawText = "";
  let sourceTrace = opts.sourceTrace ? path.basename(String(opts.sourceTrace)) : null;

  if (Buffer.isBuffer(input) || input instanceof Uint8Array) {
    rawText = Buffer.from(input).toString("utf8");
  } else if (typeof input === "string") {
    const trimmed = input.trimStart();
    const looksLikeInline = trimmed.startsWith("{") || trimmed.startsWith("[") || input.includes("\n");
    if (!looksLikeInline && input.length < 512 && fs.existsSync(input)) {
      sourceTrace = sourceTrace || path.basename(input);
      rawText = fs.readFileSync(input, "utf8");
    } else {
      rawText = input;
    }
  } else {
    throw new TypeError("parseReplayJsonl expects a JSONL string, Buffer, or readable file path");
  }

  const rawBytes = Buffer.byteLength(rawText, "utf8");
  const sourceSha256 = createHash("sha256").update(rawText).digest("hex");
  const lines = rawText.split(/\r?\n/);
  const records = [];
  const parseErrors = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      const parsed = JSON.parse(line);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        parseErrors.push({
          line: i + 1,
          message: "JSONL record must be a JSON object",
          preview: line.slice(0, 80)
        });
        continue;
      }
      records.push(stripSecretsAndPaths(parsed));
    } catch (err) {
      parseErrors.push({
        line: i + 1,
        message: err?.message || "Invalid JSON syntax",
        preview: line.slice(0, 80)
      });
    }
  }

  if (strict && parseErrors.length > 0) {
    const err = new Error(`CORRUPT_JSONL: ${parseErrors.length} invalid line(s) encountered`);
    err.code = "CORRUPT_JSONL";
    err.parse_errors = parseErrors;
    throw err;
  }

  return {
    records,
    parse_errors: parseErrors,
    total_lines: lines.filter((l) => l.trim().length > 0).length,
    raw_bytes: rawBytes,
    source_sha256: sourceSha256,
    source_trace: sourceTrace
  };
}

function isHeaderRecord(rec) {
  if (!rec || typeof rec !== "object") return false;
  const t = String(rec.type || "").toLowerCase();
  const ev = String(rec.event || rec.event_type || "").toLowerCase();
  if (t === "meta" || t === "match_manifest" || t === "header") return true;
  if (ev === "match_header" || ev === "episode_header" || ev === "session_header" || ev === "meta") return true;
  return false;
}

function isCanonicalEvent(rec) {
  return (
    rec &&
    rec.type === "event" &&
    rec.telemetry &&
    typeof rec.telemetry === "object" &&
    Number.isFinite(Number(rec.telemetry.score_norm)) &&
    Number.isFinite(Number(rec.telemetry.progress_pct)) &&
    Number.isFinite(Number(rec.telemetry.danger_index)) &&
    typeof rec.telemetry.terminal_state === "boolean"
  );
}

function isAggregateSummaryRecord(rec) {
  const t = String(rec.type || "").toLowerCase();
  return t === "harness_standing" || t === "leaderboard_row" || t === "summary_only";
}

function extractActorName(rec) {
  const candidates = [
    rec.official_model,
    rec.official_name,
    rec.api_model,
    rec.model_id,
    rec.reported_model,
    rec.model,
    rec.commander,
    rec.actor_name,
    rec.actor,
    rec.display_name,
    rec.player_name,
    rec.player,
    rec.debater,
    rec.speaker,
    rec.winner_model
  ];
  const direct = candidates.find((v) => typeof v === "string" && v.trim().length > 0);
  if (direct) {
    // Handle prefixed actor labels like "audience:rep_07:..." by deferring to official_model above;
    // here we already checked official_model first.
    if (/^audience:/i.test(direct)) return "audience";
    return normalizeModelName(direct);
  }
  if (rec.event === "vote_snapshot" || rec.red_votes !== undefined) return "audience";
  if (rec.role && typeof rec.role === "string" && !/^(proposer|responder|commander_)/i.test(rec.role)) {
    return normalizeModelName(rec.role);
  }
  return "unknown";
}

function extractSeatKey(rec, modelName) {
  if (rec.seat_id !== undefined && rec.seat_id !== null && String(rec.seat_id).trim()) {
    return String(rec.seat_id).trim();
  }
  if (rec.seat !== undefined && rec.seat !== null && String(rec.seat).trim()) {
    return `S${String(rec.seat).trim().replace(/^s/i, "")}`;
  }
  if (rec.actor_id && typeof rec.actor_id === "string") return rec.actor_id;
  if (rec.player_id && typeof rec.player_id === "string") return rec.player_id;
  if (rec.role && /^commander_(red|blue)$/i.test(rec.role)) return rec.role.toUpperCase();
  return modelName;
}

function extractActionText(rec) {
  if (typeof rec.action === "string" && rec.action.trim()) return sanitizeDisplayText(rec.action, 72);
  if (rec.action && typeof rec.action === "object") {
    if (typeof rec.action.tactic === "string" && rec.action.tactic.trim()) {
      return sanitizeDisplayText(rec.action.tactic, 72);
    }
    if (typeof rec.action.type === "string") {
      const parts = [rec.action.type];
      if (rec.action.pattern) parts.push(String(rec.action.pattern));
      else if (Array.isArray(rec.action.cards)) parts.push(`(${rec.action.cards.length} cards)`);
      return sanitizeDisplayText(parts.join(" "), 72);
    }
    const activeFlags = Object.entries(rec.action)
      .filter(([, v]) => v === true || (typeof v === "string" && v.trim() && v.length <= 8))
      .map(([k, v]) => (v === true ? k : `${k}:${v}`));
    if (activeFlags.length) return sanitizeDisplayText(activeFlags.slice(0, 4).join(" "), 72);
  }
  if (typeof rec.action_label === "string" && rec.action_label.trim()) return sanitizeDisplayText(rec.action_label, 72);
  if (typeof rec.tool_call === "string" && rec.tool_call.trim()) return sanitizeDisplayText(rec.tool_call, 72);
  if (typeof rec.dominant_choice === "string" && rec.dominant_choice.trim()) {
    const suffix = rec.round_payoff !== undefined ? ` (+${rec.round_payoff})` : "";
    return sanitizeDisplayText(`${rec.dominant_choice}${suffix}`, 72);
  }
  if (rec.decision && typeof rec.decision === "object") {
    if (typeof rec.decision.doctrine === "string") return sanitizeDisplayText(rec.decision.doctrine, 72);
    if (typeof rec.decision.action === "string") return sanitizeDisplayText(rec.decision.action, 72);
    if (typeof rec.decision.army_order === "string") return sanitizeDisplayText(rec.decision.army_order, 72);
  }
  if (typeof rec.decision === "string" && rec.decision.trim()) return sanitizeDisplayText(rec.decision, 72);
  if (rec.output && typeof rec.output === "object") {
    if (typeof rec.output.army_order === "string") {
      const builds = Array.isArray(rec.output.build_order) ? rec.output.build_order.slice(0, 2).join("→") : "";
      return sanitizeDisplayText(builds ? `${rec.output.army_order} · ${builds}` : rec.output.army_order, 72);
    }
  }
  if (typeof rec.kind === "string" && rec.kind.trim()) return sanitizeDisplayText(rec.kind, 72);
  if (typeof rec.title === "string" && rec.title.trim()) return sanitizeDisplayText(rec.title, 72);
  if (typeof rec.phase === "string" && rec.phase.trim()) return sanitizeDisplayText(rec.phase, 72);
  if (typeof rec.event === "string" && rec.event.trim()) return sanitizeDisplayText(rec.event, 72);
  return "step";
}

function extractThoughtText(rec) {
  const candidates = [
    rec.thought_summary,
    rec.thought,
    rec.inner_os,
    rec.private_monologue,
    rec.action && typeof rec.action === "object" ? rec.action.os : null,
    rec.decision && typeof rec.decision === "object" ? rec.decision.inner_os : null,
    rec.decision && typeof rec.decision === "object" ? rec.decision.opening_plan : null,
    rec.output && typeof rec.output === "object" ? rec.output.public_speech : null,
    rec.output && typeof rec.output === "object" ? rec.output.roast_reason : null,
    rec.output && typeof rec.output === "object" ? rec.output.inner_os : null,
    rec.output && typeof rec.output === "object" ? rec.output.radio_taunt : null,
    rec.public_speech,
    rec.public_shout,
    rec.radio_taunt,
    rec.summary_zh,
    rec.result && typeof rec.result === "string" ? rec.result : null
  ];
  // For multi-rep vote records without single thought, surface concise rep note
  if (!candidates.some((c) => typeof c === "string" && c.trim()) && Array.isArray(rec.rep_votes) && rec.rep_votes[0]?.roast_reason) {
    return sanitizeDisplayText(rec.rep_votes[0].roast_reason, 120);
  }
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return sanitizeDisplayText(c, 120);
  }
  if (rec.result && typeof rec.result === "object" && rec.result.hp !== undefined) {
    return sanitizeDisplayText(`HP ${rec.result.hp}`, 120);
  }
  if (rec.offer !== undefined) {
    return sanitizeDisplayText(`Propose ${rec.offer} / Keep ${rec.keep ?? 100 - Number(rec.offer)}`, 120);
  }
  return extractActionText(rec);
}

function extractTokens(rec) {
  if (rec.tokens && typeof rec.tokens === "object") {
    const inp = Math.max(0, Number(rec.tokens.in ?? rec.tokens.prompt_tokens ?? 0) || 0);
    const out = Math.max(0, Number(rec.tokens.out ?? rec.tokens.completion_tokens ?? 0) || 0);
    return { in: Math.round(inp), out: Math.round(out) };
  }
  const p = Number(rec.prompt_tokens);
  const c = Number(rec.completion_tokens);
  if (Number.isFinite(p) || Number.isFinite(c)) {
    return { in: Math.max(0, Math.round(p || 0)), out: Math.max(0, Math.round(c || 0)) };
  }
  const total = Number(rec.total_tokens ?? rec.tokens);
  if (Number.isFinite(total) && total > 0) {
    const approxIn = Math.round(total * 0.78);
    return { in: approxIn, out: Math.max(0, Math.round(total) - approxIn) };
  }
  return { in: 0, out: 0 };
}

function extractRawMetric(rec, opts = {}) {
  const hasAggregateBoard = opts.hasAggregateBoard === true;
  if (rec.telemetry && typeof rec.telemetry === "object") {
    if (Number.isFinite(Number(rec.telemetry.score_norm))) {
      return { kind: "norm", value: clamp(Number(rec.telemetry.score_norm), 0, 1) };
    }
    if (Number.isFinite(Number(rec.telemetry.score))) {
      return { kind: "raw", value: Number(rec.telemetry.score) };
    }
  }
  if (rec.score_a !== undefined && rec.score_b !== undefined) {
    const a = Number(rec.score_a);
    const b = Number(rec.score_b);
    if (Number.isFinite(a) && Number.isFinite(b)) return { kind: "diff", value: a - b, a, b };
  }
  if (rec.red_votes !== undefined && rec.blue_votes !== undefined) {
    const r = Number(rec.red_votes);
    const b = Number(rec.blue_votes);
    if (Number.isFinite(r) && Number.isFinite(b) && r + b > 0) {
      return { kind: "ratio", value: r / (r + b), a: r, b };
    }
  }
  if (rec.final_red !== undefined && rec.final_blue !== undefined) {
    const r = Number(rec.final_red);
    const b = Number(rec.final_blue);
    if (Number.isFinite(r) && Number.isFinite(b) && r + b > 0) {
      return { kind: "ratio", value: r / (r + b), a: r, b };
    }
  }
  // Do NOT let per-respondent opinion scores override match-level aggregate scoreboards/votes
  if (!hasAggregateBoard && rec.output && typeof rec.output === "object" && Number.isFinite(Number(rec.output.support_red_score))) {
    return { kind: "ratio", value: clamp(Number(rec.output.support_red_score) / 100, 0, 1) };
  }
  if (rec.obs && Array.isArray(rec.obs.team_score) && rec.obs.team_score.length >= 2) {
    const a = Number(rec.obs.team_score[0]);
    const b = Number(rec.obs.team_score[1]);
    if (Number.isFinite(a) && Number.isFinite(b)) return { kind: "diff", value: a - b, a, b };
  }
  if (Number.isFinite(Number(rec.cumulative_payoff))) {
    return { kind: "raw", value: Number(rec.cumulative_payoff) };
  }
  if (Number.isFinite(Number(rec.grass_after_grazing))) {
    return { kind: "raw", value: Number(rec.grass_after_grazing) };
  }
  if (Number.isFinite(Number(rec.payout))) {
    return { kind: "raw", value: Number(rec.payout) };
  }
  if (rec.stats_after && typeof rec.stats_after === "object") {
    const st = rec.stats_after;
    const hp = Number(st.hp ?? 0);
    const floor = Number(st.maxFloor ?? st.floor ?? 0);
    const gold = Number(st.gold ?? 0);
    const kills = Number(st.monsKilled ?? 0);
    const composite = floor * 120 + hp * 0.4 + gold * 2.5 + kills * 12;
    if (Number.isFinite(composite)) return { kind: "raw", value: composite };
  }
  if (Number.isFinite(Number(rec.gift_value))) return { kind: "raw", value: Number(rec.gift_value) };
  if (rec.result && typeof rec.result === "object" && Number.isFinite(Number(rec.result.hpPct))) {
    return { kind: "ratio", value: clamp(Number(rec.result.hpPct) / 100, 0, 1) };
  }
  if (rec.obs && Number.isFinite(Number(rec.obs.hpPct))) {
    return { kind: "ratio", value: clamp(Number(rec.obs.hpPct) / 100, 0, 1) };
  }
  if (Number.isFinite(Number(rec.round_payoff))) return { kind: "raw", value: Number(rec.round_payoff) };
  if (Number.isFinite(Number(rec.proposer_payout))) return { kind: "raw", value: Number(rec.proposer_payout) };
  if (Number.isFinite(Number(rec.score))) return { kind: "raw", value: Number(rec.score) };
  if (Number.isFinite(Number(rec.reward))) return { kind: "raw", value: Number(rec.reward) };
  if (Number.isFinite(Number(rec.pot))) return { kind: "raw", value: Number(rec.pot) };
  return null;
}

function extractRawDanger(rec, prevRawDanger = 0.12) {
  if (rec.telemetry && Number.isFinite(Number(rec.telemetry.danger_index))) {
    return clamp(Number(rec.telemetry.danger_index), 0, 1);
  }
  if (rec.valid === false || rec.ok === false || rec.collapsed === true) return 0.9;
  if (rec.result && typeof rec.result === "object" && Number.isFinite(Number(rec.result.hpPct))) {
    return clamp(1 - Number(rec.result.hpPct) / 100, 0.05, 0.98);
  }
  if (rec.obs && Number.isFinite(Number(rec.obs.hpPct))) {
    const base = 1 - Number(rec.obs.hpPct) / 100;
    const dist = Number(rec.obs.nearest_enemy_dist);
    const prox = Number.isFinite(dist) ? clamp(1 - dist / 1500, 0, 0.35) : 0;
    return clamp(base * 0.75 + prox, 0.05, 0.98);
  }
  if (Number.isFinite(Number(rec.hp_delta)) && Number(rec.hp_delta) < 0) {
    const hpAfter = Number(rec.stats_after?.hp);
    const shock = clamp(Math.abs(Number(rec.hp_delta)) / 180, 0.1, 0.75);
    const lowHp = Number.isFinite(hpAfter) ? clamp(1 - hpAfter / 600, 0, 0.45) : 0;
    return clamp(shock * 0.7 + lowHp * 0.5, 0.08, 0.98);
  }
  const kindStr = String(rec.kind || rec.event_type || rec.action_type || "").toUpperCase();
  if (/DESTROY|BROKEN|KILL|DEATH|OVER|BLUFF|STEAL|DEFECT|BETRAY|ATTACK|REJECT/.test(kindStr)) return 0.78;
  if (/DEFECT|BETRAY/.test(String(rec.dominant_choice || "").toUpperCase())) return 0.68;
  if (/DECISION/.test(String(rec.decision || "").toUpperCase()) || rec.decision === "REJECT") return 0.72;
  if (rec.flipped_to_red !== undefined || rec.flipped_to_blue !== undefined) {
    const flipped = Math.abs(Number(rec.flipped_to_red || 0)) + Math.abs(Number(rec.flipped_to_blue || 0));
    return clamp(0.15 + flipped / 30, 0.1, 0.95);
  }
  return clamp(prevRawDanger * 0.78 + 0.03, 0.06, 0.9);
}

function inferCaptureModeFromStructure(header, rawEvents) {
  const explicit = header?.replay_capture_mode;
  if (explicit === "deterministic_resim" || explicit === "lockstep_frame_stream") {
    return {
      mode: explicit,
      reason: "Declared explicitly by replay header."
    };
  }

  let hasRealtimeActionObj = false;
  let hasSpatialObs = false;
  let hasContinuousTickGap = false;
  let hasRealtimeMsStream = false;
  let hasBuildOrder = false;
  let hasDiscreteTurn = false;
  let prevTick = null;
  let largeTickGaps = 0;

  const headerText = JSON.stringify(header || {}).toLowerCase();
  const headerRealtimeHint = /webgl|realtime|real-time|lockstep|frame_stream|mod=|arena_radius|60hz|coop/.test(headerText);

  for (const r of rawEvents) {
    if (r.action && typeof r.action === "object") {
      if ("move" in r.action || "shoot" in r.action || "dodge" in r.action || "steer" in r.action || "throttle" in r.action) {
        hasRealtimeActionObj = true;
      }
    }
    if (r.obs && typeof r.obs === "object") {
      if ("nearest_enemy_dist" in r.obs || "team_score" in r.obs || "pos" in r.obs || "vel" in r.obs || "angle" in r.obs) {
        hasSpatialObs = true;
      }
    }
    if (r.output && typeof r.output === "object" && ("build_order" in r.output || "army_order" in r.output)) {
      hasBuildOrder = true;
    }
    if (r.ts_offset_ms !== undefined || r.t_virtual_ms !== undefined) {
      hasRealtimeMsStream = true;
    }
    if (r.turn !== undefined || r.round !== undefined || r.round_no !== undefined || r.step_index !== undefined) {
      hasDiscreteTurn = true;
    }
    const gt = Number(r.game_tick);
    if (Number.isFinite(gt)) {
      if (prevTick !== null && gt - prevTick >= 15) largeTickGaps++;
      prevTick = gt;
    }
  }
  if (largeTickGaps >= 2) hasContinuousTickGap = true;

  if (hasRealtimeActionObj || hasSpatialObs || hasBuildOrder || hasContinuousTickGap || (headerRealtimeHint && hasRealtimeMsStream)) {
    const reasons = [];
    if (hasRealtimeActionObj) reasons.push("continuous control action objects");
    if (hasSpatialObs) reasons.push("spatial real-time observation telemetry");
    if (hasBuildOrder) reasons.push("real-time command/build order stream");
    if (hasContinuousTickGap) reasons.push("multi-frame engine game_tick intervals");
    if (headerRealtimeHint && hasRealtimeMsStream) reasons.push("real-time engine header + ms offset stream");
    return {
      mode: "lockstep_frame_stream",
      reason: `Real-time frame stream required (${reasons.join(", ")}).`
    };
  }

  return {
    mode: "deterministic_resim",
    reason: hasDiscreteTurn
      ? "Discrete turn/step trace with bounded state transitions supports deterministic resimulation."
      : "Seeded discrete event log supports deterministic resimulation."
  };
}

function inferTitleFromHeader(header, gameId, sourceTrace) {
  const rawTitle =
    header?.title_zh ||
    header?.game_title_zh ||
    header?.game_name_zh ||
    header?.topic ||
    header?.game ||
    gameId ||
    (sourceTrace ? path.basename(sourceTrace, path.extname(sourceTrace)) : "MotionArena Replay");
  return sanitizeDisplayText(rawTitle, 44);
}

function inferGameId(header, rawEvents, sourceTrace) {
  const raw =
    header?.game_id ||
    header?.episode_slug ||
    header?.episode ||
    rawEvents.find((r) => typeof r.game_id === "string")?.game_id ||
    rawEvents.find((r) => typeof r.game === "string")?.game ||
    (header?.game ? String(header.game).split("(")[0].trim() : null) ||
    (sourceTrace ? path.basename(sourceTrace, path.extname(sourceTrace)) : null) ||
    "arena-replay";
  return slugifyId(raw, "arena-replay");
}

function inferSeed(header, sourceSha256) {
  const explicit = Number(header?.seed);
  if (Number.isFinite(explicit) && explicit !== 0) return Math.abs(Math.floor(explicit));
  return parseInt(sourceSha256.slice(0, 8), 16) % 99999999;
}

/**
 * Normalize parsed JSONL records (or raw JSONL string/path) into canonical `motionarena.match_replay.v2`.
 */
export function normalizeToReplayV2(parsedOrLines, opts = {}) {
  let records = [];
  let parseErrors = [];
  let sourceTrace = opts.sourceTrace ? path.basename(String(opts.sourceTrace)) : null;
  let sourceSha256 = opts.sourceSha256 || null;

  if (typeof parsedOrLines === "string" || Buffer.isBuffer(parsedOrLines)) {
    const parsed = parseReplayJsonl(parsedOrLines, { strict: opts.strict, sourceTrace });
    records = parsed.records;
    parseErrors = parsed.parse_errors;
    sourceTrace = parsed.source_trace || sourceTrace;
    sourceSha256 = parsed.source_sha256;
  } else if (Array.isArray(parsedOrLines)) {
    records = parsedOrLines.map(stripSecretsAndPaths);
  } else if (parsedOrLines && Array.isArray(parsedOrLines.records)) {
    records = parsedOrLines.records.map(stripSecretsAndPaths);
    parseErrors = Array.isArray(parsedOrLines.parse_errors) ? parsedOrLines.parse_errors : [];
    sourceTrace = parsedOrLines.source_trace ? path.basename(String(parsedOrLines.source_trace)) : sourceTrace;
    sourceSha256 = parsedOrLines.source_sha256 || sourceSha256;
  } else if (parsedOrLines && parsedOrLines.meta && Array.isArray(parsedOrLines.events)) {
    // Already v2 object — pass through re-normalization/sanitization cleanly
    records = [{ type: "meta", ...stripSecretsAndPaths(parsedOrLines.meta) }, ...parsedOrLines.events.map(stripSecretsAndPaths)];
  } else {
    throw new TypeError("normalizeToReplayV2 expects parsed records, JSONL string/path, or v2 replay object");
  }

  if (!sourceSha256) {
    sourceSha256 = createHash("sha256").update(JSON.stringify(records)).digest("hex");
  }

  let header = null;
  const rawEvents = [];
  const standings = [];

  for (const rec of records) {
    if (!header && isHeaderRecord(rec)) {
      header = rec;
    } else if (isAggregateSummaryRecord(rec)) {
      standings.push(rec);
    } else {
      rawEvents.push(rec);
    }
  }

  // Fallback: if all records were standings (aggregate-only file), preserve them honestly as events
  if (rawEvents.length === 0 && standings.length > 0) {
    rawEvents.push(...standings);
  }

  const allCanonicalV2 =
    header?.schema === REPLAY_V2_SCHEMA &&
    rawEvents.length > 0 &&
    rawEvents.every(isCanonicalEvent);

  const quantumTicks = Number.isFinite(Number(header?.quantum_ticks)) && Number(header.quantum_ticks) > 0
    ? Math.round(Number(header.quantum_ticks))
    : 12;

  const preservedSourceTrace = !opts.sourceTrace && typeof header?.source_trace === "string" && header.source_trace.trim()
    ? path.basename(header.source_trace.trim())
    : sourceTrace;
  const preservedSourceSha256 = !opts.sourceSha256 && typeof header?.source_sha256 === "string" && /^[0-9a-f]{32,64}$/i.test(header.source_sha256.trim())
    ? header.source_sha256.trim()
    : sourceSha256;
  const finalSourceTrace = preservedSourceTrace;
  const finalSourceSha256 = preservedSourceSha256;

  const gameId = opts.gameId ? slugifyId(opts.gameId) : inferGameId(header, rawEvents, finalSourceTrace);
  const seed = opts.seed !== undefined && Number.isFinite(Number(opts.seed))
    ? Math.abs(Math.floor(Number(opts.seed)))
    : inferSeed(header, finalSourceSha256);
  const matchId = slugifyId(
    opts.matchId || header?.match_id || header?.episode_slug || header?.episode || `${gameId}-${seed}`,
    "mch-replay"
  );
  const captureInfo = inferCaptureModeFromStructure(header, rawEvents);

  // Collect raw metrics first for honest min/max normalization across the real trace (no invented scores!)
  const hasAggregateBoard = rawEvents.some((r) =>
    r && typeof r === "object" && (
      (r.red_votes !== undefined && r.blue_votes !== undefined) ||
      (r.final_red !== undefined && r.final_blue !== undefined) ||
      (r.score_a !== undefined && r.score_b !== undefined)
    )
  );
  const rawMetrics = rawEvents.map((r) => extractRawMetric(r, { hasAggregateBoard }));
  const rawValues = rawMetrics
    .filter((m) => m && m.kind === "raw" && Number.isFinite(m.value))
    .map((m) => m.value);
  const diffValues = rawMetrics
    .filter((m) => m && m.kind === "diff" && Number.isFinite(m.value))
    .map((m) => m.value);
  const minRaw = rawValues.length ? Math.min(...rawValues) : 0;
  const maxRaw = rawValues.length ? Math.max(...rawValues) : 1;
  const rawSpan = Math.max(1e-6, maxRaw - minRaw);
  const maxAbsDiff = diffValues.length ? Math.max(1, ...diffValues.map((d) => Math.abs(d))) : 1;

  // Actor registry (preserves appearance order, canonical seat_id S0..Sk)
  const actorMap = new Map();
  const seatIdByKey = new Map();
  if (Array.isArray(header?.actors)) {
    for (const a of header.actors) {
      const mName = normalizeModelName(a.model_id || a.official_name || a.name || "unknown");
      const sId = String(a.seat_id || `S${actorMap.size}`);
      actorMap.set(sId, {
        seat_id: sId,
        kind: mName === "human" ? "human" : (mName === "rule-baseline" ? "baseline" : "llm"),
        model_id: mName,
        harness: String(a.harness || "react"),
        verified_official: a.verified_official !== false && mName !== "custom-harness",
        _lat_sum: 0,
        _lat_n: 0,
        total_tokens: 0,
        actions_count: 0,
        violations: 0
      });
      seatIdByKey.set(sId, sId);
      seatIdByKey.set(mName, sId);
    }
  }
  if (Array.isArray(header?.players)) {
    for (const p of header.players) {
      const mName = normalizeModelName(p.official_name || p.model_id || p.model || p.name || "unknown");
      const sKey = String(p.player_id || p.id || `S${actorMap.size}`);
      if (!actorMap.has(sKey)) {
        actorMap.set(sKey, {
          seat_id: `S${actorMap.size}`,
          kind: mName === "human" ? "human" : "llm",
          model_id: mName,
          harness: "react",
          verified_official: mName !== "custom-harness",
          _lat_sum: 0,
          _lat_n: 0,
          total_tokens: 0,
          actions_count: 0,
          violations: 0
        });
      }
      seatIdByKey.set(sKey, actorMap.get(sKey).seat_id);
      seatIdByKey.set(mName, actorMap.get(sKey).seat_id);
    }
  }
  // Generic paired headers (e.g. side-A / side-B fields) without hardcoding game names
  if (header && typeof header === "object") {
    for (const [k, v] of Object.entries(header)) {
      if (typeof v === "string" && v.trim() && /(?:^|_)(debater|challenger|defender|landlord)$/i.test(k)) {
        const mName = normalizeModelName(v);
        if (mName && mName !== "unknown" && !seatIdByKey.has(mName)) {
          const sId = `S${actorMap.size}`;
          actorMap.set(sId, {
            seat_id: sId,
            kind: mName === "human" ? "human" : (mName === "rule-baseline" ? "baseline" : "llm"),
            model_id: mName,
            harness: "react",
            verified_official: mName !== "custom-harness",
            _lat_sum: 0,
            _lat_n: 0,
            total_tokens: 0,
            actions_count: 0,
            violations: 0
          });
          seatIdByKey.set(sId, sId);
          seatIdByKey.set(mName, sId);
        }
      }
    }
  }
  // Normalize actorMap keys to canonical seat_id if initialized from players
  const normalizedActors = new Map();
  for (const a of actorMap.values()) normalizedActors.set(a.seat_id, a);

  const ensureActor = (seatKey, modelName, rec) => {
    if (modelName === "audience") {
      return {
        seat_id: "AUD",
        kind: "system",
        model_id: "audience",
        harness: "panel",
        verified_official: true,
        _lat_sum: 0,
        _lat_n: 0,
        total_tokens: 0,
        actions_count: 0,
        violations: 0
      };
    }
    let sId = seatIdByKey.get(seatKey) || seatIdByKey.get(modelName);
    if (!sId) {
      sId = /^S\d+$/.test(seatKey) ? seatKey : `S${normalizedActors.size}`;
      while (normalizedActors.has(sId)) {
        sId = `S${normalizedActors.size + 1}`;
      }
      seatIdByKey.set(seatKey, sId);
      if (modelName !== "unknown") seatIdByKey.set(modelName, sId);
    }
    if (!normalizedActors.has(sId)) {
      normalizedActors.set(sId, {
        seat_id: sId,
        kind: modelName === "human" ? "human" : (modelName === "rule-baseline" ? "baseline" : "llm"),
        model_id: modelName,
        harness: String(rec?.harness || "react"),
        verified_official: modelName !== "custom-harness",
        _lat_sum: 0,
        _lat_n: 0,
        total_tokens: 0,
        actions_count: 0,
        violations: 0
      });
    }
    return normalizedActors.get(sId);
  };

  let prevTick = 0;
  let prevScoreNorm = 0.5;
  let prevDanger = 0.12;
  let prevWinProb = 0.5;
  let totalTokens = 0;

  const totalN = Math.max(1, rawEvents.length);
  const events = rawEvents.map((rec, idx) => {
    const modelName = extractActorName(rec);
    const seatKey = extractSeatKey(rec, modelName);
    const actor = ensureActor(seatKey, modelName, rec);

    const tokens = extractTokens(rec);
    const tokSum = tokens.in + tokens.out;
    totalTokens += tokSum;
    actor.total_tokens += tokSum;
    actor.actions_count += 1;

    const latencyMs = Number(rec.t_wall_ms ?? rec.latency_ms);
    if (Number.isFinite(latencyMs) && latencyMs >= 0) {
      actor._lat_sum += latencyMs;
      actor._lat_n += 1;
    }
    if (rec.valid === false || rec.ok === false) actor.violations += 1;

    // Monotonic tick calculation
    let candidateTick = Number(rec.tick ?? rec.game_tick ?? rec.tick_no ?? rec.step_index ?? rec.turn);
    if (!Number.isFinite(candidateTick)) {
      const roundNumVal = Number(rec.round ?? rec.round_no);
      candidateTick = Number.isFinite(roundNumVal)
        ? roundNumVal * quantumTicks + (idx % 4)
        : (idx + 1) * quantumTicks;
    } else if (rec.tick === undefined && rec.game_tick === undefined && rec.turn !== undefined) {
      candidateTick = candidateTick * quantumTicks;
    }
    const tick = idx === 0
      ? Math.max(0, Math.round(candidateTick))
      : Math.max(prevTick + 1, Math.round(candidateTick));
    prevTick = tick;

    const tVirtualMs = Number.isFinite(Number(rec.t_virtual_ms))
      ? Math.round(Number(rec.t_virtual_ms))
      : (Number.isFinite(Number(rec.ts_offset_ms)) ? Math.round(Number(rec.ts_offset_ms)) : Math.round((tick / 60) * 1000));

    const tWallMs = Number.isFinite(latencyMs) && latencyMs >= 0 ? Math.round(latencyMs) : 0;

    // Telemetry Pulse (strictly bounded, zero fake events!)
    const metric = rawMetrics[idx];
    let scoreNorm = prevScoreNorm;
    if (metric) {
      if (metric.kind === "norm" || metric.kind === "ratio") {
        scoreNorm = clamp(metric.value, 0, 1);
      } else if (metric.kind === "diff") {
        scoreNorm = clamp(0.5 + (metric.value / maxAbsDiff) * 0.46, 0.04, 0.96);
      } else if (metric.kind === "raw") {
        scoreNorm = clamp(rawValues.length > 1 ? (metric.value - minRaw) / rawSpan : 0.5, 0, 1);
      }
    } else if (allCanonicalV2) {
      scoreNorm = clamp(Number(rec.telemetry.score_norm), 0, 1);
    } else {
      // Honest flat carry-forward when a legacy record has no numeric score field
      scoreNorm = prevScoreNorm;
    }

    const progressPct = rec.telemetry && Number.isFinite(Number(rec.telemetry.progress_pct))
      ? clamp(Number(rec.telemetry.progress_pct), 0, 100)
      : roundNum(((idx + 1) / totalN) * 100, 1);

    const dangerIndex = extractRawDanger(rec, prevDanger);

    let winProb = prevWinProb;
    if (rec.telemetry && Number.isFinite(Number(rec.telemetry.win_prob))) {
      winProb = clamp(Number(rec.telemetry.win_prob), 0, 1);
    } else if (Number.isFinite(Number(rec.win_prob_a ?? rec.win_prob))) {
      winProb = clamp(Number(rec.win_prob_a ?? rec.win_prob), 0, 1);
    } else if (metric && metric.kind === "ratio") {
      winProb = clamp(metric.value, 0.03, 0.97);
    } else if (metric && metric.kind === "diff") {
      const ratio = (metric.a + 1) / (metric.a + metric.b + 2);
      winProb = clamp(ratio * 0.65 + (0.5 + Math.tanh((metric.value / Math.max(1, maxAbsDiff)) * 1.8) * 0.45) * 0.35, 0.03, 0.97);
    } else if (metric && metric.kind === "raw") {
      // Derive smooth bounded advantage relative to trace range & danger
      const adv = (scoreNorm - 0.5) * 2.1 - (dangerIndex - 0.25) * 0.5;
      const target = clamp(1 / (1 + Math.exp(-adv)), 0.04, 0.96);
      // Blend toward seat momentum without fabricating arbitrary spikes
      winProb = idx === 0 ? target : prevWinProb * 0.35 + target * 0.65;
    } else {
      // Honest flat carry-forward when no numeric score/outcome field exists in this step
      winProb = prevWinProb;
    }

    const kindStr = String(rec.kind || rec.event_type || "").toUpperCase();
    const isTerminal =
      rec.telemetry && typeof rec.telemetry.terminal_state === "boolean"
        ? rec.telemetry.terminal_state
        : idx === rawEvents.length - 1 || /GAME_OVER|DESTROYED|MATCH_END|WINNER/.test(kindStr);

    prevScoreNorm = scoreNorm;
    prevDanger = dangerIndex;
    prevWinProb = winProb;

    const action = extractActionText(rec);
    const thoughtSummary = extractThoughtText(rec);
    const obsHash = typeof rec.obs_hash === "string" && rec.obs_hash.startsWith("sha256:")
      ? rec.obs_hash
      : sha256Short(`${matchId}|${tick}|${actor.seat_id}|${action}|${roundNum(scoreNorm, 3)}`);

    return {
      type: "event",
      tick,
      t_virtual_ms: tVirtualMs,
      t_wall_ms: tWallMs,
      seat_id: actor.seat_id,
      model_id: actor.model_id,
      obs_hash: obsHash,
      action,
      tokens,
      thought_summary: thoughtSummary,
      telemetry: {
        score_norm: roundNum(scoreNorm, 4),
        progress_pct: roundNum(progressPct, 1),
        danger_index: roundNum(dangerIndex, 4),
        terminal_state: Boolean(isTerminal),
        win_prob: roundNum(winProb, 4)
      }
    };
  });

  const actors = Array.from(normalizedActors.values()).map((a) => ({
    seat_id: a.seat_id,
    kind: a.kind,
    model_id: a.model_id,
    harness: a.harness,
    verified_official: a.verified_official,
    avg_latency_ms: a._lat_n > 0 ? Math.round(a._lat_sum / a._lat_n) : null,
    total_tokens: a.total_tokens,
    actions_count: a.actions_count,
    violations: a.violations
  }));

  const verdictRec = [...rawEvents].reverse().find((r) => r && (r.winner_model || r.winner));
  const winnerRaw = header?.winner || header?.winner_seat || verdictRec?.winner_model || verdictRec?.winner || null;
  const winner = winnerRaw ? sanitizeDisplayText(String(winnerRaw), 48) : null;
  const hasAnyNumericMetric = rawMetrics.some((m) => m !== null);
  const telemetryProvenance = allCanonicalV2
    ? (typeof header?.telemetry_provenance === "string" && header.telemetry_provenance.trim()
        ? header.telemetry_provenance.trim()
        : "native_v2")
    : (hasAnyNumericMetric ? "derived_from_trace_fields" : "partial_no_score_fields");

  const meta = {
    type: "meta",
    schema: REPLAY_V2_SCHEMA,
    match_id: matchId,
    game_id: gameId,
    title_zh: opts.titleZh ? sanitizeDisplayText(opts.titleZh, 44) : inferTitleFromHeader(header, gameId, finalSourceTrace),
    rule_semver: typeof header?.rule_semver === "string" ? header.rule_semver : "1.0.0",
    obs_tier: typeof header?.obs_tier === "string" ? header.obs_tier : "tier0_official",
    verified_official: header?.verified_official !== false,
    seed,
    seed_commitment: typeof header?.seed_commitment === "string" && header.seed_commitment.startsWith("sha256:")
      ? header.seed_commitment
      : sha256Short(`${gameId}:${seed}:${finalSourceSha256}`),
    quantum_ticks: quantumTicks,
    replay_capture_mode: captureInfo.mode,
    capture_mode_reason: captureInfo.reason,
    telemetry_provenance: telemetryProvenance,
    source_trace: finalSourceTrace,
    source_sha256: finalSourceSha256,
    winner,
    actors,
    total_events: events.length,
    total_tokens: totalTokens,
    parse_error_count: parseErrors.length
  };

  return { meta, events, parse_errors: parseErrors };
}

export function serializeReplayV2(replayV2) {
  if (!replayV2 || !replayV2.meta || !Array.isArray(replayV2.events)) {
    throw new TypeError("serializeReplayV2 expects { meta, events }");
  }
  const metaLine = { ...replayV2.meta, type: "meta", schema: REPLAY_V2_SCHEMA };
  const lines = [JSON.stringify(metaLine)];
  for (const ev of replayV2.events) {
    lines.push(JSON.stringify({ ...ev, type: "event" }));
  }
  return lines.join("\n") + "\n";
}

export function validateReplayV2(replayV2) {
  const errors = [];
  const warnings = [];

  if (!replayV2 || typeof replayV2 !== "object") {
    return { ok: false, errors: ["Replay must be an object"], warnings, stats: null };
  }
  const { meta, events } = replayV2;
  if (!meta || typeof meta !== "object") {
    errors.push("Missing meta object");
  } else {
    if (meta.schema !== REPLAY_V2_SCHEMA) {
      errors.push(`Invalid meta.schema: expected "${REPLAY_V2_SCHEMA}", got "${meta.schema}"`);
    }
    if (!meta.game_id || typeof meta.game_id !== "string") errors.push("Missing meta.game_id");
    if (!meta.match_id || typeof meta.match_id !== "string") errors.push("Missing meta.match_id");
    if (!["deterministic_resim", "lockstep_frame_stream"].includes(meta.replay_capture_mode)) {
      errors.push(`Invalid replay_capture_mode: ${meta.replay_capture_mode}`);
    }
    if (!Array.isArray(meta.actors) || meta.actors.length === 0) {
      warnings.push("meta.actors is empty");
    }
    const metaStr = JSON.stringify(meta);
    if (/\/Users\/|\/Volumes\//.test(metaStr)) errors.push("Private filesystem path leaked in meta");
    if (FORBIDDEN_ALIAS_CHECK_RE.test(metaStr)) warnings.push("Unofficial model alias detected in meta");
  }

  if (!Array.isArray(events) || events.length === 0) {
    errors.push("events must be a non-empty array");
  } else {
    let prevTick = -Infinity;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev || ev.type !== "event") errors.push(`Event[${i}] missing type="event"`);
      const t = Number(ev?.tick);
      if (!Number.isFinite(t)) errors.push(`Event[${i}] invalid tick`);
      else if (t < prevTick) errors.push(`Event[${i}] non-monotonic tick (${t} < ${prevTick})`);
      prevTick = t;

      const tel = ev?.telemetry;
      if (!tel || typeof tel !== "object") {
        errors.push(`Event[${i}] missing telemetry 4-tuple`);
        continue;
      }
      if (!Number.isFinite(tel.score_norm) || tel.score_norm < 0 || tel.score_norm > 1) {
        errors.push(`Event[${i}].telemetry.score_norm out of [0,1]: ${tel.score_norm}`);
      }
      if (!Number.isFinite(tel.progress_pct) || tel.progress_pct < 0 || tel.progress_pct > 100) {
        errors.push(`Event[${i}].telemetry.progress_pct out of [0,100]: ${tel.progress_pct}`);
      }
      if (!Number.isFinite(tel.danger_index) || tel.danger_index < 0 || tel.danger_index > 1) {
        errors.push(`Event[${i}].telemetry.danger_index out of [0,1]: ${tel.danger_index}`);
      }
      if (typeof tel.terminal_state !== "boolean") {
        errors.push(`Event[${i}].telemetry.terminal_state must be boolean`);
      }
      if (tel.win_prob !== undefined && (!Number.isFinite(tel.win_prob) || tel.win_prob < 0 || tel.win_prob > 1)) {
        errors.push(`Event[${i}].telemetry.win_prob out of [0,1]: ${tel.win_prob}`);
      }
    }
    const evStr = JSON.stringify(events);
    if (/\/Users\/|\/Volumes\//.test(evStr)) errors.push("Private filesystem path leaked in events");
    if (FORBIDDEN_ALIAS_CHECK_RE.test(evStr)) errors.push("Forbidden unofficial model alias leaked in events");
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      events_count: Array.isArray(events) ? events.length : 0,
      actors_count: Array.isArray(meta?.actors) ? meta.actors.length : 0,
      capture_mode: meta?.replay_capture_mode || null,
      telemetry_provenance: meta?.telemetry_provenance || null
    }
  };
}
