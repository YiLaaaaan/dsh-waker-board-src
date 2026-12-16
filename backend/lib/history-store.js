'use strict';
/**
 * 契约 v2.1 历史分片存储：按月写 history/YYYY-MM.json 到 GitHub（与 status.json 同仓同 ref）。
 * 规则：
 *  - 分片 schemaVersion=2.1、month、generated_at、runs（按 finished_at 倒序，同 run_id 唯一）；
 *  - 剔除 finished_at 早于 now-30d 的条目；早于 cutoff 月份的分片文件从仓库删除；
 *  - 单月 ≤2000 条（超出丢弃更旧）；内容未变化不写；
 *  - 任何失败只返回 warnings，不抛出、不阻塞 status.json 主链路。
 * 凭据：用导出器的写令牌（channel.token_file / 环境变量），与镜像只读令牌分开。
 */
const { resolveToken } = require('./channels');

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const MONTH_RE = /^\d{4}-\d{2}\.json$/;
const MAX_PER_MONTH = 2000;
const API_BASE = 'https://api.github.com/repos/';

function monthKey(iso) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year');
    const m = parts.find((p) => p.type === 'month');
    return y.value + '-' + m.value;
  } catch {
    return d.toISOString().slice(0, 7);
  }
}

function isoOk(v) { return typeof v === 'string' && Number.isFinite(Date.parse(v)); }

function sanitizeEntry(e) {
  const out = {
    run_id: String(e.run_id),
    role: String(e.role || ''),
    state: e.state === 'failed' ? 'failed' : 'done',
    session_title: typeof e.session_title === 'string' ? e.session_title.slice(0, 120) : null,
    finished_at: e.finished_at,
    total_ms: Number.isFinite(e.total_ms) ? Math.round(e.total_ms) : null,
    error_summary: typeof e.error_summary === 'string' ? e.error_summary.slice(0, 100) : null,
    artifacts: Array.isArray(e.artifacts) ? e.artifacts.filter((x) => typeof x === 'string').slice(0, 12) : [],
  };
  return out;
}

function sortRuns(runs) {
  runs.sort((a, b) => (Date.parse(b.finished_at) || 0) - (Date.parse(a.finished_at) || 0));
  return runs;
}

async function gh(apiUrl, opts, token) {
  const headers = Object.assign({
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'dsh-waker-exporter',
  }, opts.headers || {});
  if (opts.body) headers['Content-Type'] = 'application/json';
  const r = await fetch(apiUrl, Object.assign({ headers, signal: AbortSignal.timeout(20000) }, opts.method ? { method: opts.method } : {}, opts.body ? { body: JSON.stringify(opts.body) } : {}));
  return r;
}

async function readRemoteFile(apiBase, branch, filePath, token) {
  const r = await gh(apiBase + 'contents/' + filePath.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(branch), {}, token);
  if (r.status === 404) return { found: false, sha: null, json: null };
  if (r.status !== 200) throw new Error('GET ' + filePath + ' HTTP ' + r.status);
  const j = await r.json();
  let json = null;
  try { json = JSON.parse(Buffer.from(j.content || '', 'base64').toString('utf8')); } catch { json = null; }
  return { found: true, sha: j.sha || null, json };
}

async function writeRemoteFile(apiBase, branch, filePath, token, text, sha, message) {
  const body = { message, content: Buffer.from(text, 'utf8').toString('base64'), branch };
  if (sha) body.sha = sha;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await gh(apiBase + 'contents/' + filePath.split('/').map(encodeURIComponent).join('/'), { method: 'PUT', body }, token);
      if (r.status === 200 || r.status === 201) return true;
      if (r.status === 401 || r.status === 403) return false;
    } catch { /* retry */ }
  }
  return false;
}

/**
 * 同步分片。args: { conf, entries (state.history 全量池), nowIso }
 * 返回 { warnings: string[] }。
 */
async function syncShards(conf, entries, nowIso) {
  const warnings = [];
  try {
    const ch = conf.channel || {};
    const type = String(ch.type || 'none').toLowerCase();
    if (type !== 'github') return { warnings }; // 只实现 GitHub 通道；其他通道静默跳过
    if (!ch.owner || !ch.repo) { warnings.push('history: 通道缺 owner/repo'); return { warnings }; }
    const token = resolveToken(ch);
    if (!token) { warnings.push('history: 无写令牌，跳过分片'); return { warnings }; }
    const branch = ch.branch || 'main';
    const apiBase = API_BASE + ch.owner + '/' + ch.repo + '/';
    const statusDir = String(ch.path || 'status.json').split('/').slice(0, -1).join('/');
    const histDir = (statusDir ? statusDir + '/' : '') + 'history';

    const nowMs = Date.parse(nowIso);
    const cutoffMs = nowMs - RETENTION_MS;
    const cutoffMonth = monthKey(new Date(cutoffMs).toISOString());
    const nowMonth = monthKey(nowIso);

    // 本地池按月份分组（只保留 30 天内）
    const byMonth = new Map();
    for (const raw of (entries || [])) {
      if (!raw || !raw.run_id || !isoOk(raw.finished_at)) continue;
      if (Date.parse(raw.finished_at) < cutoffMs) continue;
      const mk = monthKey(raw.finished_at);
      if (!mk) continue;
      if (!byMonth.has(mk)) byMonth.set(mk, new Map());
      byMonth.get(mk).set(raw.run_id, sanitizeEntry(raw));
    }

    // 每月：远端合并 → 裁剪 → 写入（内容没变不写）
    const months = Array.from(byMonth.keys()).sort();
    for (const mk of months) {
      const filePath = histDir + '/' + mk + '.json';
      let remote = null;
      try { remote = await readRemoteFile(apiBase, branch, filePath, token); }
      catch (e) { warnings.push('history: 读 ' + mk + ' 失败 ' + String(e.message).slice(0, 80)); continue; }

      const merged = new Map();
      if (remote && remote.json && Array.isArray(remote.json.runs)) {
        for (const r of remote.json.runs) {
          if (!r || !r.run_id || !isoOk(r.finished_at)) continue;
          if (Date.parse(r.finished_at) < cutoffMs) continue;
          merged.set(r.run_id, sanitizeEntry(r));
        }
      }
      for (const [id, e] of byMonth.get(mk)) merged.set(id, e); // 本地覆盖（同 id 新数据覆盖）

      let runs = sortRuns(Array.from(merged.values()));
      if (runs.length > MAX_PER_MONTH) runs = runs.slice(0, MAX_PER_MONTH);

      const oldRuns = remote && remote.json && Array.isArray(remote.json.runs) ? remote.json.runs : [];
      const same = JSON.stringify(runs) === JSON.stringify(oldRuns);
      if (same) continue;

      const doc = { schemaVersion: 2.1, month: mk, generated_at: nowIso, runs };
      const ok = await writeRemoteFile(apiBase, branch, filePath, token, JSON.stringify(doc, null, 2), remote ? remote.sha : null,
        'history ' + mk + ' +' + Math.max(0, runs.length - oldRuns.length) + ' runs');
      if (!ok) warnings.push('history: 写 ' + mk + ' 失败');
    }

    // 清理：删除早于 cutoffMonth 的分片文件
    try {
      const r = await gh(apiBase + 'contents/' + histDir + '?ref=' + encodeURIComponent(branch), {}, token);
      if (r.status === 200) {
        const list = await r.json();
        if (Array.isArray(list)) {
          for (const item of list) {
            if (!item || item.type !== 'file' || !MONTH_RE.test(item.name)) continue;
            const mk = item.name.slice(0, 7);
            if (mk < cutoffMonth) {
              // 删除前重新取一次最新 sha（目录列表里的 sha 可能已过期 → 409）
              let delSha = item.sha;
              try {
                const meta = await gh(apiBase + 'contents/' + histDir + '/' + item.name + '?ref=' + encodeURIComponent(branch), {}, token);
                if (meta.status === 200) delSha = (await meta.json()).sha || delSha;
              } catch { /* 用列表里的 sha 兜底 */ }
              let del = await gh(apiBase + 'contents/' + histDir + '/' + item.name, {
                method: 'DELETE',
                body: { message: 'history: prune month ' + mk, sha: delSha, branch },
              }, token);
              if (del.status === 409) {
                try {
                  const meta2 = await gh(apiBase + 'contents/' + histDir + '/' + item.name + '?ref=' + encodeURIComponent(branch), {}, token);
                  if (meta2.status === 200) {
                    const s2 = (await meta2.json()).sha;
                    del = await gh(apiBase + 'contents/' + histDir + '/' + item.name, { method: 'DELETE', body: { message: 'history: prune month ' + mk, sha: s2, branch } }, token);
                  }
                } catch { /* ignore */ }
              }
              if (del.status !== 200 && del.status !== 404) warnings.push('history: 删除 ' + mk + ' 失败 HTTP ' + del.status);
            }
          }
        }
      }
    } catch (e) {
      warnings.push('history: 清理旧分片失败 ' + String(e && e.message ? e.message : e).slice(0, 80));
    }

    // 当前月没有新条目但远端不存在时无需创建；历史为空也无需创建
    void nowMonth;
  } catch (e) {
    warnings.push('history: 同步异常 ' + String(e && e.message ? e.message : e).slice(0, 80));
  }
  // warnings 去重 + 截断
  return { warnings: Array.from(new Set(warnings)).slice(0, 5) };
}

module.exports = { syncShards, monthKey, sanitizeEntry };
