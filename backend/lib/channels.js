'use strict';
/**
 * 通道抽象：github | gitee | none；可叠加 localPush（http-push 本地状态通道，双写）。
 * 凭据由配置注入：
 *   1) 环境变量 channel.tokenEnv（默认 GITHUB_TOKEN / GITEE_TOKEN）
 *   2) 环境变量 channel.tokenFileEnv 指向的令牌文件（路径只在运行时由环境注入）
 *   3) v1 兼容：旧配置的 token_file 字段（运行时读取，不写入仓库文件）
 * 日志只记录状态码与响应体前 160 字，不记录请求 URL 与令牌。
 * 执行者：被 exporter.js 引用，无独立执行。
 */
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./config');

const LOG = path.join(ROOT, 'exporter.log');

function logLine(msg) {
  try {
    fs.appendFileSync(LOG, '[' + new Date().toISOString() + '] [channel] ' + msg + '\n', 'utf8');
  } catch { /* ignore */ }
}

function resolveToken(ch) {
  const envName = ch.tokenEnv
    || (String(ch.type || '').toLowerCase() === 'gitee' ? 'GITEE_TOKEN' : 'GITHUB_TOKEN');
  if (envName && process.env[envName]) {
    const t = process.env[envName].trim();
    if (t) return t;
  }
  const fileEnv = ch.tokenFileEnv;
  if (fileEnv && process.env[fileEnv]) {
    try { return fs.readFileSync(String(process.env[fileEnv]).trim(), 'utf8').trim() || null; } catch { return null; }
  }
  if (ch.token_file || ch.tokenFile) {
    try { return fs.readFileSync(String(ch.token_file || ch.tokenFile), 'utf8').trim() || null; } catch { return null; }
  }
  return null;
}

function sleep(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

/* ---------------- GitHub（Contents API） ---------------- */

async function pushGithub(text, ch, token) {
  const api = 'https://api.github.com/repos/' + ch.owner + '/' + ch.repo + '/contents/' + ch.path;
  const headers = {
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'dsh-waker-exporter',
    'Content-Type': 'application/json',
  };
  const content = Buffer.from(text, 'utf8').toString('base64');
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      let sha = null;
      const g = await fetch(api + '?ref=' + encodeURIComponent(ch.branch || 'main'), {
        headers: headers,
        signal: AbortSignal.timeout(20000),
      });
      if (g.status === 200) {
        try { sha = (await g.json()).sha || null; } catch { /* ignore */ }
      }
      const body = { message: 'status v2 ' + new Date().toISOString(), content: content, branch: ch.branch || 'main' };
      if (sha) body.sha = sha;
      const r = await fetch(api, {
        method: 'PUT',
        headers: headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      if (r.status === 200 || r.status === 201) return 'ok';
      const t = await r.text();
      logLine('github 推送失败 HTTP ' + r.status + ' 第' + attempt + '次 ' + String(t).slice(0, 160));
      if (r.status === 401 || r.status === 403 || r.status === 404) return 'fail(HTTP ' + r.status + ')';
    } catch (e) {
      logLine('github 推送异常 第' + attempt + '次 ' + String(e && e.message ? e.message : e).slice(0, 120));
    }
    await sleep(2000 * attempt);
  }
  return 'fail(重试耗尽)';
}

/* ---------------- Gitee（v5 Contents API） ---------------- */

async function pushGitee(text, ch, token) {
  const segs = String(ch.path || 'status.json').split('/').map(encodeURIComponent).join('/');
  const api = 'https://gitee.com/api/v5/repos/' + ch.owner + '/' + ch.repo + '/contents/' + segs;
  const branch = ch.branch || 'master';
  const content = Buffer.from(text, 'utf8').toString('base64');
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      let sha = null;
      const g = await fetch(api + '?access_token=' + encodeURIComponent(token) + '&ref=' + encodeURIComponent(branch), {
        signal: AbortSignal.timeout(20000),
      });
      if (g.status === 200) {
        try {
          const j = await g.json();
          sha = Array.isArray(j) ? ((j[0] || {}).sha || null) : (j.sha || null);
        } catch { /* ignore */ }
      }
      const body = { access_token: token, content: content, message: 'status v2 ' + new Date().toISOString(), branch: branch };
      if (sha) body.sha = sha;
      const r = await fetch(api, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      if (r.status === 200 || r.status === 201) return 'ok';
      const t = await r.text();
      logLine('gitee 推送失败 HTTP ' + r.status + ' 第' + attempt + '次 ' + String(t).slice(0, 160));
      if (r.status === 401 || r.status === 403 || r.status === 404) return 'fail(HTTP ' + r.status + ')';
    } catch (e) {
      logLine('gitee 推送异常 第' + attempt + '次 ' + String(e && e.message ? e.message : e).slice(0, 120));
    }
    await sleep(2000 * attempt);
  }
  return 'fail(重试耗尽)';
}

/* ---------------- 本地状态通道（http-push，Tailscale 反向推送） ---------------- */

function resolveLocalToken(lp) {
  // 仅认专用环境变量覆盖或 tokenFile；不得回落到 GITHUB_TOKEN / GITEE_TOKEN
  const envTok = process.env.WAKER_LOCAL_PUSH_TOKEN;
  if (envTok && String(envTok).trim()) return String(envTok).trim();
  const file = lp && (lp.tokenFile || lp.token_file);
  if (file) {
    try { return fs.readFileSync(String(file), 'utf8').trim() || null; } catch { return null; }
  }
  return null;
}

let lastDetail = null;

function getLastDetail() { return lastDetail; }

function errSummary(e, timedOut) {
  if (timedOut) return '超时';
  const code = e && (e.code || (e.cause && e.cause.code));
  const name = e && e.name ? String(e.name) : 'Error';
  return '异常(' + String(code || name).slice(0, 40) + ')';
}

async function pushHttp(text, lp) {
  if (!lp || !lp.url) return 'fail(缺 url)';
  let target;
  try { target = new URL(String(lp.url)); } catch { return 'fail(url 非法)'; }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return 'fail(url 非法)';
  const token = resolveLocalToken(lp);
  if (!token) return 'fail(no-token)';
  const nTimeout = Number(lp.timeoutMs);
  const timeoutMs = Number.isFinite(nTimeout) && nTimeout > 0 ? Math.min(nTimeout, 60000) : 8000;
  const nRetries = Number(lp.retries);
  const retries = Number.isFinite(nRetries) && nRetries >= 0 ? Math.min(Math.floor(nRetries), 1) : 1;
  let lastErr = '异常';
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const r = await fetch(target.toString(), {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + token,
          'Content-Type': 'application/json',
          'User-Agent': 'dsh-waker-exporter',
        },
        body: text,
        signal: AbortSignal.timeout(timeoutMs),
      });
      // 丢弃响应体：日志只记状态码，不记 body / URL / token
      try { await r.arrayBuffer(); } catch { /* ignore */ }
      if (r.status >= 200 && r.status < 300) return 'ok';
      logLine('local 推送失败 HTTP ' + r.status + ' 第' + (attempt + 1) + '次');
      if (r.status >= 400 && r.status < 500) return 'fail(HTTP ' + r.status + ')';
      lastErr = 'HTTP ' + r.status;
    } catch (e) {
      const timedOut = !!(e && (e.name === 'TimeoutError' || e.name === 'AbortError'));
      lastErr = errSummary(e, timedOut);
      logLine('local 推送异常 第' + (attempt + 1) + '次 ' + lastErr);
    }
    if (attempt < retries) await sleep(300);
  }
  return 'fail(' + lastErr + ')';
}

/* ---------------- 分发 ---------------- */

async function pushChannel(text, conf) {
  const ch = conf.channel || {};
  const type = String(ch.type || 'none').toLowerCase();
  if (type === 'none') return 'skip(未配置通道)';
  if (!ch.owner || !ch.repo) return 'fail(通道配置缺 owner/repo)';
  if (!ch.path) return 'fail(通道配置缺 path)';
  const token = resolveToken(ch);
  if (!token) return 'fail(无令牌：由配置注入)';
  if (type === 'github') return pushGithub(text, ch, token);
  if (type === 'gitee') return pushGitee(text, ch, token);
  return 'fail(未知通道类型 ' + type + ')';
}

async function push(text, conf) {
  const lp = conf && conf.localPush ? conf.localPush : null;
  if (!lp || !lp.enabled) {
    // 未启用 localPush：保持旧行为与旧返回值（skip/fail 语义不变）
    lastDetail = null;
    return pushChannel(text, conf);
  }
  const chType = String((conf.channel && conf.channel.type) || 'none').toLowerCase();
  const label = (chType === 'github' || chType === 'gitee') ? chType : 'channel';
  const [primary, local] = await Promise.all([
    pushChannel(text, conf).catch(() => 'fail(异常)'),
    pushHttp(text, lp).catch(() => 'fail(异常)'),
  ]);
  lastDetail = label + '=' + primary + ',local=' + local;
  logLine('双写结果 ' + lastDetail);
  // 任一路成功即整体成功；单路失败只记日志，不阻断轮次
  if (primary === 'ok' || local === 'ok') return 'ok';
  return 'fail(' + lastDetail + ')';
}

module.exports = { push, resolveToken, resolveLocalToken, pushHttp, getLastDetail };
