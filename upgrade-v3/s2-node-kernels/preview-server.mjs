#!/usr/bin/env node
/**
 * MotionArena v3 · S2 Node Kernels Preview Server
 * Zero external dependencies (Node ESM stdlib only).
 * Serves preview.html, /js/v3-node-arena.js, and /api/v3/node-arena/*.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createV3Routes } from './routes.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const PREVIEW_HTML = path.join(__dirname, 'preview.html');
const NODE_ARENA_JS = path.join(REPO_ROOT, 'js', 'v3-node-arena.js');

function parsePort(argv) {
  const idx = argv.indexOf('--port');
  if (idx !== -1 && argv[idx + 1] !== undefined) {
    const p = Number(argv[idx + 1]);
    if (Number.isInteger(p) && p >= 0 && p <= 65535) return p;
  }
  const envPort = process.env.PORT;
  if (envPort !== undefined && envPort !== '') {
    const p = Number(envPort);
    if (Number.isInteger(p) && p >= 0 && p <= 65535) return p;
  }
  return 3892;
}

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

function sendFile(res, filePath, expectedRoot) {
  const resolved = path.resolve(filePath);
  const rootPrefix = path.resolve(expectedRoot);
  if (resolved !== rootPrefix && !resolved.startsWith(rootPrefix + path.sep)) {
    sendText(res, 403, 'Forbidden');
    return;
  }
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch {
    sendText(res, 404, 'Not Found');
    return;
  }
  if (!stat.isFile()) {
    sendText(res, 404, 'Not Found');
    return;
  }
  const ext = path.extname(resolved).toLowerCase();
  const mime = MIME_MAP[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(resolved).pipe(res);
}

function hasUnsafeTraversal(rawPath) {
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return true;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return true;
  const parts = decoded.split('/');
  return parts.includes('..');
}

const port = parsePort(process.argv.slice(2));
const v3Handler = createV3Routes();

const server = http.createServer(async (req, res) => {
  const rawUrl = req.url || '/';
  const qIndex = rawUrl.indexOf('?');
  const rawPathname = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);

  if (hasUnsafeTraversal(rawPathname)) {
    sendText(res, 400, 'Invalid path');
    return;
  }

  let url;
  try {
    url = new URL(rawUrl, `http://${req.headers.host || '127.0.0.1'}`);
  } catch {
    sendText(res, 400, 'Malformed URL');
    return;
  }

  try {
    if (url.pathname.startsWith('/api/v3/node-arena')) {
      const handled = await v3Handler(req, res, url);
      if (handled) return;
      sendText(res, 404, JSON.stringify({ error: 'NOT_FOUND' }), 'application/json; charset=utf-8');
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendText(res, 405, 'Method Not Allowed');
      return;
    }

    if (url.pathname === '/' || url.pathname === '/preview.html') {
      sendFile(res, PREVIEW_HTML, __dirname);
      return;
    }

    if (url.pathname === '/js/v3-node-arena.js') {
      sendFile(res, NODE_ARENA_JS, path.join(REPO_ROOT, 'js'));
      return;
    }

    if (url.pathname === '/favicon.ico') {
      res.writeHead(204, { 'X-Content-Type-Options': 'nosniff' });
      res.end();
      return;
    }

    sendText(res, 404, 'Not Found');
  } catch (err) {
    process.stderr.write(`[preview-server] ${err && err.message ? err.message : 'Internal error'}\n`);
    if (!res.headersSent) {
      sendText(res, 500, JSON.stringify({ error: 'INTERNAL_ERROR' }), 'application/json; charset=utf-8');
    } else {
      res.end();
    }
  }
});

server.on('error', (err) => {
  process.stderr.write(`[preview-server] Failed to bind: ${err && err.message ? err.message : err}\n`);
  process.exit(1);
});

server.listen(port, '127.0.0.1', () => {
  const addr = server.address();
  const actualPort = addr && typeof addr === 'object' ? addr.port : port;
  process.stdout.write(`READY http://127.0.0.1:${actualPort}/preview.html\n`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
