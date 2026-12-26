// 数据通道适配器接口（v2 自 v1 github-source.js 泛化）。
// 适配器形状：async fetchStatus(cfg) -> { sha: string|null, status: object }，失败抛错。
// 通道枚举（config.channel）：github | gitee | local-file；v1 旧 config 无 channel 时按 github 处理。
// 凭据只从 cfg.tokenFile 指向的文件读取（由配置注入）；本文件不含任何凭据。
import { readFileSync, existsSync } from 'node:fs';
import { fetchGiteeStatus } from './gitee-source.js';
import { fetchLocalStatus } from './local-source.js';

export const CHANNELS = ['github', 'gitee', 'local-file'];

// 本地接收配置是否可用（未启用视为可用；启用则四项必填且端口合法）。
export function isLocalReceiveReady(cfg) {
  const lr = cfg && cfg.localReceive;
  if (!lr || lr.enabled !== true) return true;
  return Boolean(lr.host && Number.isInteger(lr.port) && lr.port > 0 && lr.port <= 65535 && lr.tokenFile && lr.cachePath);
}

// 首绑向导与宿主判定配置是否可用于取数。
export function isConfigComplete(cfg) {
  if (!cfg || !CHANNELS.includes(cfg.channel)) return false;
  const base = cfg.channel === 'local-file'
    ? (typeof cfg.filePath === 'string' && cfg.filePath.length > 0)
    : Boolean(cfg.owner && cfg.repo && cfg.path && cfg.tokenFile);
  return base && isLocalReceiveReady(cfg);
}

// GitHub 适配器：Contents API + json（可得 sha 判断更新）。不用 raw.githubusercontent（实测易 ECONNRESET）。
export async function fetchGitHubStatus({ owner, repo, path = 'status.json', tokenFile, ref = 'main', timeoutMs = 15000 }) {
  const token = readFileSync(tokenFile, 'utf8').trim();
  const url = 'https://api.github.com/repos/' + owner + '/' + repo + '/contents/' + encodeURIComponent(path) + '?ref=' + ref;
  const res = await fetch(url, {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'dsh-waker-board', 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) { const e = new Error('GitHub HTTP ' + res.status + ' ' + url); e.status = res.status; throw e; }
  const meta = await res.json();
  return { sha: meta.sha, status: JSON.parse(Buffer.from(meta.content, 'base64').toString('utf8')) };
}

// v1 导出名兼容：单适配器直取 github。
export const fetchStatus = fetchGitHubStatus;

// 按 config.channel 选适配器；无 channel（v1 旧配置）回落 github。
export function pickSource(cfg) {
  switch (cfg && cfg.channel) {
    case 'gitee': return { name: 'gitee', fetchStatus: fetchGiteeStatus };
    case 'local-file': return { name: 'local-file', fetchStatus: fetchLocalStatus };
    case 'github':
    default: return { name: 'github', fetchStatus: fetchGitHubStatus };
  }
}

// ---------- v2.1：按月分片读取（history/YYYY-MM.json） ----------
// 分片由导出器写出，形态：{ schemaVersion, month, generated_at, runs:[...] }。
// 缺失/未生成按"没有这个月"处理（返回 null，不抛错）；其余错误照常抛出。
export async function fetchGitHubJson({ owner, repo, path, ref = 'main', tokenFile, timeoutMs = 15000, allow404 = false }) {
  const token = readFileSync(tokenFile, 'utf8').trim();
  const url = 'https://api.github.com/repos/' + owner + '/' + repo + '/contents/' + path.split('/').map(encodeURIComponent).join('/') + '?ref=' + ref;
  const res = await fetch(url, {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'dsh-waker-board', 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 404 && allow404) return null;
  if (!res.ok) { const e = new Error('GitHub HTTP ' + res.status + ' ' + url); e.status = res.status; throw e; }
  const meta = await res.json();
  return JSON.parse(Buffer.from(meta.content, 'base64').toString('utf8'));
}

// 拉取窗口内各月分片。返回 { runs:[], loaded:[月份], missing:[说明] }。
// 只 github 与 local-file 支持分片；gitee 适配器未实测，按 missing 返回（历史仍可用 status.json 内 history）。
export async function fetchMonthSlices(cfg, months) {
  const loaded = [];
  const missing = [];
  const runs = [];
  const want = Array.isArray(months) ? months : [];
  if (cfg.channel === 'github') {
    for (const m of want) {
      const path = 'history/' + m + '.json';
      let data = null;
      try {
        data = await fetchGitHubJson({ owner: cfg.owner, repo: cfg.repo, path: path, ref: cfg.ref, tokenFile: cfg.tokenFile, allow404: true });
      } catch (e) {
        missing.push(m + ': ' + ((e && e.message) || e));
        continue;
      }
      if (!data) { missing.push(m + ': 未生成'); continue; }
      loaded.push(m);
      for (const r of Array.isArray(data.runs) ? data.runs : []) runs.push(r);
    }
    return { runs: runs, loaded: loaded, missing: missing };
  }
  if (cfg.channel === 'local-file') {
    const { dirname, join } = await import('node:path');
    for (const m of want) {
      const file = join(dirname(cfg.filePath), 'history', m + '.json');
      try {
        if (!existsSync(file)) { missing.push(m + ': 未生成'); continue; }
        const data = JSON.parse(readFileSync(file, 'utf8'));
        loaded.push(m);
        for (const r of Array.isArray(data.runs) ? data.runs : []) runs.push(r);
      } catch (e) {
        missing.push(m + ': ' + ((e && e.message) || e));
      }
    }
    return { runs: runs, loaded: loaded, missing: missing };
  }
  return { runs: [], loaded: [], missing: ['通道 ' + cfg.channel + ' 暂不支持按月分片（历史仅取 status.json 内记录）'] };
}
