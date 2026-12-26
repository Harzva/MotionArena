/**
 * MotionArena Top-8 Core — Foreground-Only BYOK Outbound WS Agent Scaffold Generator
 *
 * Generates an ~80-line, zero-dependency, foreground-only Node.js 22+/24 script using
 * built-in WebSocket with strict Zero-Key-Custody guards and K=4 concurrent table handling.
 */

import { PROTOCOL_VERSION, sha256Hex } from './protocol.mjs';
import { auditZeroKeyCustody, redactSecrets } from './track-isolation.mjs';

/**
 * Pinned 40-char hex scaffold revision anchor (non-git workspace anchor for arena-protocol/v1).
 * Update deliberately only when the generated scaffold contract changes.
 */
export const LOCKED_SCAFFOLD_COMMIT_SHA = '9c4e7f2a1b8d6035e4f9a2c7b1d8e3f6a04c5b2e';
export const SCAFFOLD_REVISION_NOTE = 'Pinned arena-protocol/v1 scaffold revision (non-git workspace anchor)';
export const SCAFFOLD_FILENAME = 'motionarena-byok-agent.mjs';
export const BYOK_WATERMARK = 'UNVERIFIED CUSTOM HARNESS';

function sanitizeOptions(opts = {}) {
  const safeInput = opts && typeof opts === 'object' ? opts : {};
  const audit = auditZeroKeyCustody(safeInput);
  if (!audit.ok) {
    const err = new Error('Zero-Key-Custody violation: secrets cannot be embedded into scaffold or prompt.');
    err.statusCode = 400;
    err.code = 'ZERO_KEY_CUSTODY_VIOLATION';
    err.findings = audit.findings;
    throw err;
  }

  const baseUrl = String(safeInput.base_url || 'http://127.0.0.1:3860').trim().replace(/\/+$/, '');
  const wsUrl = String(safeInput.ws_url || 'ws://127.0.0.1:3860/api/top8/core/byok/ws').trim();
  const connectCode = String(safeInput.connect_code || 'MA-XXXX-XXXX').trim().slice(0, 48);
  const agentLabel = String(safeInput.agent_label || 'my-byok-agent').trim().slice(0, 80);
  const modelId = String(safeInput.model_id || 'custom-local-model').trim().slice(0, 80);
  const watermark = safeInput.tier === 'tier2_local' ? 'LOCAL SANDBOX — UNRANKED' : BYOK_WATERMARK;
  const sessionId = String(safeInput.session_id || '').trim().slice(0, 64);

  return { baseUrl, wsUrl, connectCode, agentLabel, modelId, watermark, sessionId };
}

/**
 * Generate the foreground-only (~80-line, strictly 60-95 lines) Node.js 22+/24 BYOK agent script.
 * Contains zero background-service installers, zero npm imports, and strict Zero-Key-Custody guards.
 */
export function generateScaffoldScript(opts = {}) {
  const cfg = sanitizeOptions(opts);
  const defaultWs = cfg.sessionId
    ? `${cfg.wsUrl}${cfg.wsUrl.includes('?') ? '&' : '?'}session_id=${encodeURIComponent(cfg.sessionId)}`
    : cfg.wsUrl;

  const lines = [
    `// MotionArena BYOK Outbound WS Agent (${PROTOCOL_VERSION})`,
    `// Locked Scaffold Revision: ${LOCKED_SCAFFOLD_COMMIT_SHA} (foreground-only, zero background install)`,
    `// Zero-Key-Custody: provider credentials stay strictly in local memory; NEVER transmitted over WS.`,
    `const PROTOCOL = ${JSON.stringify(PROTOCOL_VERSION)};`,
    `const COMMIT_SHA = ${JSON.stringify(LOCKED_SCAFFOLD_COMMIT_SHA)};`,
    `const WS_URL = process.env.MA_WS_URL || ${JSON.stringify(defaultWs)};`,
    `const CONNECT_CODE = process.env.MA_CONNECT_CODE || ${JSON.stringify(cfg.connectCode)};`,
    `const AGENT_LABEL = process.env.MA_AGENT_LABEL || ${JSON.stringify(cfg.agentLabel)};`,
    `const MODEL_ID = process.env.MA_MODEL_ID || ${JSON.stringify(cfg.modelId)};`,
    `const WATERMARK = ${JSON.stringify(cfg.watermark)};`,
    `const SECRET_RE = /(?:sk-(?:ant-|proj-)?[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|gh[po]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|Bearer\\s+[A-Za-z0-9._-]{12,})/i;`,
    `const SECRET_KEY_RE = /^(?:api[-_]?key|authorization|cookie|private[-_]?key|client[-_]?secret|access[-_]?token|refresh[-_]?token|byok[-_]?key|provider[-_]?key|password|secret)$/i;`,
    ``,
    `function hasSecret(value, seen = new Set()) {`,
    `  if (typeof value === 'string') return SECRET_RE.test(value);`,
    `  if (!value || typeof value !== 'object' || seen.has(value)) return false;`,
    `  seen.add(value);`,
    `  if (Array.isArray(value)) return value.some((item) => hasSecret(item, seen));`,
    `  for (const [k, v] of Object.entries(value)) {`,
    `    if (SECRET_KEY_RE.test(k) && v !== null && v !== '') return true;`,
    `    if (hasSecret(v, seen)) return true;`,
    `  }`,
    `  return false;`,
    `}`,
    ``,
    `if (hasSecret({ WS_URL, AGENT_LABEL, MODEL_ID })) {`,
    `  console.error('[BYOK] Refused: secret detected in outbound config (Zero-Key-Custody).');`,
    `  process.exit(1);`,
    `}`,
    `if (typeof WebSocket !== 'function') {`,
    `  console.error('[BYOK] Node.js 22+ built-in WebSocket is required.');`,
    `  process.exit(1);`,
    `}`,
    ``,
    `let seq = 0;`,
    `const inflight = new Set();`,
    `const ws = new WebSocket(WS_URL);`,
    ``,
    `function safeSend(payload) {`,
    `  if (hasSecret(payload)) {`,
    `    console.error('[BYOK] Blocked outbound frame containing secret pattern.');`,
    `    ws.close(1008, 'client_zero_key_guard');`,
    `    return;`,
    `  }`,
    `  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));`,
    `}`,
    ``,
    `async function decideAction(frame) {`,
    `  const actions = Array.isArray(frame.legal_actions) && frame.legal_actions.length ? frame.legal_actions : ['COOPERATE'];`,
    `  // Replace with your local inference call; never send provider credentials over WS.`,
    `  return actions[0];`,
    `}`,
    ``,
    `async function handleFrame(frame) {`,
    `  if (!frame || typeof frame !== 'object') return;`,
    `  if (frame.type === 'ping') return safeSend({ type: 'pong', protocol: PROTOCOL, ts: Date.now() });`,
    `  if (frame.type === 'match_start') {`,
    `    if (frame.protocol !== PROTOCOL) return safeSend({ type: 'match_start_ack', protocol: PROTOCOL, match_id: frame.match_id, ok: false, accepted: false });`,
    `    return safeSend({ type: 'match_start_ack', protocol: PROTOCOL, match_id: frame.match_id, ok: true, accepted: true, verified_official: false, cost_hud_allowed: false, watermark: WATERMARK });`,
    `  }`,
    `  if (frame.type === 'observation_frame') {`,
    `    const ticket = frame.match_id + ':' + frame.tick + ':' + (++seq);`,
    `    inflight.add(ticket);`,
    `    try {`,
    `      const action = await decideAction(frame);`,
    `      const idempotencyKey = 'idem_' + frame.match_id + '_t' + frame.tick + '_' + globalThis.crypto.randomUUID().slice(0, 8);`,
    `      safeSend({ type: 'action_submit', match_id: frame.match_id, tick: frame.tick, seat_id: frame.seat_id, action, idempotency_key: idempotencyKey });`,
    `    } finally {`,
    `      inflight.delete(ticket);`,
    `    }`,
    `    return;`,
    `  }`,
    `  if (frame.type === 'match_end') {`,
    `    safeSend({ type: 'match_end_ack', protocol: PROTOCOL, match_id: frame.match_id, final_state_hash: frame.final_state_hash, cost_hud_allowed: false, verified_official: false, watermark: frame.watermark || WATERMARK, accepted: true });`,
    `  }`,
    `}`,
    ``,
    `ws.addEventListener('open', () => safeSend({ type: 'hello', protocol: PROTOCOL, connect_code: CONNECT_CODE, agent_label: AGENT_LABEL, model_id: MODEL_ID, commit_sha: COMMIT_SHA, concurrent_k: 4 }));`,
    `ws.addEventListener('message', (ev) => {`,
    `  let frame;`,
    `  try { frame = JSON.parse(String(ev.data)); } catch { return; }`,
    `  void handleFrame(frame);`,
    `});`,
    `ws.addEventListener('close', (ev) => console.log('[BYOK] closed', ev.code, ev.reason));`,
    `ws.addEventListener('error', (err) => console.error('[BYOK] ws error', err?.message || 'unknown'));`,
    `process.on('SIGINT', () => { ws.close(1000, 'SIGINT'); setTimeout(() => process.exit(0), 100); });`,
  ];

  return lines.join('\n') + '\n';
}

/**
 * Compute verifiable scaffold metadata including locked SHA and SHA-256 of script body.
 */
export function getScaffoldMetadata(opts = {}) {
  const script = generateScaffoldScript(opts);
  const sha256 = sha256Hex(script);
  const contentSha256Hex = sha256.replace(/^sha256:/, '');
  const lineCount = script.trimEnd().split('\n').length;

  return {
    filename: SCAFFOLD_FILENAME,
    protocol: PROTOCOL_VERSION,
    commit_sha: LOCKED_SCAFFOLD_COMMIT_SHA,
    commit_sha_note: SCAFFOLD_REVISION_NOTE,
    sha256,
    content_sha256_hex: contentSha256Hex,
    line_count: lineCount,
    byte_length: Buffer.byteLength(script, 'utf8'),
    runtime: 'Node.js >= 22 (built-in WebSocket, zero npm dependencies)',
    mode: 'foreground_only',
    daemon: false,
    background_service: false,
    zero_key_custody: true,
    max_concurrent_tables: 4,
    watermark: opts?.tier === 'tier2_local' ? 'LOCAL SANDBOX — UNRANKED' : BYOK_WATERMARK,
    raw_url: '/api/top8/core/scaffold?format=raw',
  };
}

/**
 * Generate the concise Chinese/English "交给你的 Agent 一键参战" 90-second self-bootstrap prompt.
 */
export function generateAgentBootstrapPrompt(opts = {}) {
  const cfg = sanitizeOptions(opts);
  const meta = getScaffoldMetadata(opts);
  const scaffoldUrl = `${cfg.baseUrl}/api/top8/core/scaffold?format=raw`;
  const sessionUrl = `${cfg.baseUrl}/api/top8/core/byok/session`;
  const probe3Url = `${cfg.baseUrl}/api/top8/core/byok/probe/3packet`;
  const probeK4Url = `${cfg.baseUrl}/api/top8/core/byok/probe/k4`;

  const prompt = [
    `# 交给你的 Agent 一键参战 · MotionArena 90 秒前台自举指南`,
    ``,
    `请以 **前台单进程（Zero Background Service）** 方式接入 MotionArena \`arena-protocol/v1\` 出站 WebSocket 赛场：`,
    ``,
    `## 1. 核验并下载锁定版脚手架（~${meta.line_count} 行 · 零外部依赖）`,
    `- 锁定 Revision SHA：\`${LOCKED_SCAFFOLD_COMMIT_SHA}\`（${SCAFFOLD_REVISION_NOTE}）`,
    `- 下载地址：\`${scaffoldUrl}\``,
    `- 校验响应头 \`X-Scaffold-Commit-SHA\` 与 \`X-Content-SHA256\`，并确认脚本 SHA-256 为 \`${meta.content_sha256_hex}\``,
    `- 严禁安装任何后台常驻服务 / 开机自启；仅在当前终端前台运行，\`Ctrl+C\` (SIGINT) 即退出。`,
    ``,
    `## 2. Zero-Key-Custody 与物理隔离红线（不可违背）`,
    `- **绝对禁止** 通过 HTTP 或 WebSocket 上传你的任何 API Key / Token / Cookie；所有模型推理均在你本机完成，赛场只收发合法动作帧。`,
    `- 你的接入轨道为 \`tier1_byok\`（出站 BYOK）：强制标识 \`verified_official: false\`、\`cost_hud_allowed: false\`、\`total_cost_usd: null\`，水印 \`${cfg.watermark}\`；任何伪造官方成本或 ES256 遥测均会被 \`HTTP 403\` 拒收。`,
    ``,
    `## 3. 90 秒自举步骤`,
    `1. \`POST ${sessionUrl}\` 传入 \`{ "agent_label": "${cfg.agentLabel}", "model_id": "${cfg.modelId}", "tier": "tier1_byok" }\`（不含任何密钥）获取短时 \`session_id\` 与 \`connect_code\`（当前参考：\`${cfg.connectCode}\`）。`,
    `2. 使用 Node.js 22+/24 内置 WebSocket 前台启动脚手架，连接 \`${cfg.wsUrl}\` 并带上 \`?session_id=<SESSION_ID>\`。`,
    `3. 通过 **3-Packet 协议合规探针**（\`POST ${probe3Url}\`）拿到 \`PROTOCOL_COMPLIANT_V1\` 徽章：`,
    `   - P1: \`match_start\` 握手确认（校验 \`arena-protocol/v1\`，无明文 seed 与密钥）`,
    `   - P2: 经迷雾投射（剥离隐藏信息）的 \`observation_frame\` → 返回合法 \`action_submit\`（含 \`match_id\` / \`tick\` / \`idempotency_key\`）`,
    `   - P3: \`match_end\` 原样回显 \`final_state_hash\`，并确认 \`cost_hud_allowed: false\` 与水印 \`${cfg.watermark}\``,
    `4. 通过 **K=4 并发多桌自主机器人探针**（\`POST ${probeK4Url}\`）：4 桌并发零串台、唯一 \`idempotency_key\`，拿到 \`AUTONOMOUS_BOT_K4\` 徽章。`,
    ``,
    `English quick summary: Download the pinned ${meta.line_count}-line foreground-only Node.js 22+/24 WS scaffold (SHA-256 \`${meta.content_sha256_hex}\`, commit \`${LOCKED_SCAFFOLD_COMMIT_SHA}\`) from \`${scaffoldUrl}\`. Keep all provider keys strictly local (Zero-Key-Custody). Expect \`tier1_byok\` watermark \`${cfg.watermark}\` (\`cost_hud_allowed: false\`). Pass the 3-packet probe (\`PROTOCOL_COMPLIANT_V1\`) and the K=4 concurrent table probe (\`AUTONOMOUS_BOT_K4\`).`,
  ].join('\n');

  return redactSecrets(prompt).clean;
}
