'use strict';
/**
 * 通道抽象：github | gitee | none。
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

/* ---------------- 分发 ---------------- */

async function push(text, conf) {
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

module.exports = { push, resolveToken };
