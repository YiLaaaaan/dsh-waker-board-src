// 本地状态接收端（组合方案 C · A 机 1a）：
// 仅监听配置的 Tailscale IP；只接受 POST <path>（默认 /status），Bearer Token 鉴权；
// 校验 JSON + schemaVersion=2 + store.validate；原子写 cachePath 供插件主轮询读取。
// 不打印 token / 请求体；只记录计数与最近成功时间。
import http from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { validate } from './store.js';

const MAX_BYTES = 256 * 1024;

function reply(res, code, obj, extraHeaders) {
  const body = JSON.stringify(obj);
  res.writeHead(code, Object.assign({ 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store' }, extraHeaders || {}));
  res.end(body);
}

function bearerOf(req) {
  const h = String(req.headers['authorization'] || '');
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : '';
}

function sameToken(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

function normalizePath(p) {
  let s = String(p || '/status').trim();
  if (!s.startsWith('/')) s = '/' + s;
  if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
  return s;
}

export function readLocalReceiveCache(cachePath, staleMs) {
  try {
    const st = statSync(cachePath);
    if (!st.isFile()) return null;
    if (staleMs > 0 && (Date.now() - st.mtimeMs) > staleMs) return null;
    const raw = readFileSync(cachePath, 'utf8');
    const status = JSON.parse(raw);
    if (validate(status).length) return null;
    return { sha: 'local-' + Math.round(st.mtimeMs), status: status, received_at: new Date(st.mtimeMs).toISOString(), age_ms: Math.max(0, Date.now() - st.mtimeMs) };
  } catch (e) { return null; }
}

export function startLocalReceiver(opts) {
  const o = opts || {};
  const host = String(o.host || '').trim();
  const port = Number(o.port);
  const routePath = normalizePath(o.path);
  const tokenFile = String(o.tokenFile || '').trim();
  const cachePath = String(o.cachePath || '').trim();
  if (!host) return Promise.reject(new Error('localReceive.host 必填'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) return Promise.reject(new Error('localReceive.port 非法'));
  if (!tokenFile) return Promise.reject(new Error('localReceive.tokenFile 必填'));
  if (!cachePath) return Promise.reject(new Error('localReceive.cachePath 必填'));
  let token = '';
  try { token = readFileSync(tokenFile, 'utf8').trim(); } catch (e) { return Promise.reject(new Error('读取 token 文件失败: ' + ((e && e.code) || 'error'))); }
  if (token.length < 16) return Promise.reject(new Error('token 文件为空或过短'));
  const stats = { started_at: new Date().toISOString(), requests: 0, ok: 0, auth_fail: 0, bad: 0, too_big: 0, write_fail: 0, last_ok_at: null };
  const server = http.createServer((req, res) => {
    stats.requests += 1;
    let pathname = '';
    try { pathname = new URL(req.url || '/', 'http://localhost').pathname; } catch (e) { pathname = ''; }
    if (pathname !== routePath) return reply(res, 404, { ok: false, error: 'not-found' });
    if (req.method !== 'POST') return reply(res, 405, { ok: false, error: 'method-not-allowed' }, { allow: 'POST' });
    if (!sameToken(bearerOf(req), token)) { stats.auth_fail += 1; return reply(res, 401, { ok: false, error: 'unauthorized' }); }
    let chunks = []; let size = 0; let tooBig = false;
    req.on('data', (chunk) => {
      if (tooBig) return;
      size += chunk.length;
      if (size > MAX_BYTES) { tooBig = true; chunks = []; return; }
      chunks.push(chunk);
    });
    req.on('error', () => { try { reply(res, 400, { ok: false, error: 'bad-request' }); } catch (e) {} });
    req.on('end', () => {
      if (tooBig) { stats.too_big += 1; return reply(res, 413, { ok: false, error: 'too-large' }); }
      const text = Buffer.concat(chunks).toString('utf8');
      let obj = null;
      try { obj = JSON.parse(text); } catch (e) { stats.bad += 1; return reply(res, 400, { ok: false, error: 'invalid-json' }); }
      if (!obj || typeof obj !== 'object' || Array.isArray(obj) || obj.schemaVersion !== 2) { stats.bad += 1; return reply(res, 400, { ok: false, error: 'invalid-status' }); }
      const errs = validate(obj);
      if (errs.length) { stats.bad += 1; return reply(res, 400, { ok: false, error: 'invalid-status' }); }
      try {
        mkdirSync(dirname(cachePath), { recursive: true });
        const tmp = cachePath + '.tmp.' + process.pid + '.' + Date.now();
        writeFileSync(tmp, text, 'utf8');
        renameSync(tmp, cachePath);
      } catch (e) { stats.write_fail += 1; return reply(res, 500, { ok: false, error: 'cache-write-failed' }); }
      stats.ok += 1; stats.last_ok_at = new Date().toISOString();
      return reply(res, 202, { ok: true });
    });
  });
  return new Promise((resolve, reject) => {
    const onErr = (e) => reject(new Error('监听 ' + host + ':' + port + ' 失败: ' + ((e && e.code) || (e && e.message) || e)));
    server.once('error', onErr);
    server.listen(port, host, () => {
      server.removeListener('error', onErr);
      server.on('error', () => {});
      const addr = server.address();
      resolve({
        host: addr.address, port: addr.port, path: routePath,
        stats: () => Object.assign({ listening: true, host: addr.address, port: addr.port }, stats),
        close: () => new Promise((r) => { try { if (server.closeAllConnections) server.closeAllConnections(); } catch (e) {} server.close(() => r()); }),
      });
    });
  });
}
