// 数据通道适配器接口（v2 自 v1 github-source.js 泛化）。
// 适配器形状：async fetchStatus(cfg) -> { sha: string|null, status: object }，失败抛错。
// 通道枚举（config.channel）：github | gitee | local-file；v1 旧 config 无 channel 时按 github 处理。
// 凭据只从 cfg.tokenFile 指向的文件读取（由配置注入）；本文件不含任何凭据。
import { readFileSync } from 'node:fs';
import { fetchGiteeStatus } from './gitee-source.js';
import { fetchLocalStatus } from './local-source.js';

export const CHANNELS = ['github', 'gitee', 'local-file'];

// 首绑向导与宿主判定配置是否可用于取数。
export function isConfigComplete(cfg) {
  if (!cfg || !CHANNELS.includes(cfg.channel)) return false;
  if (cfg.channel === 'local-file') return typeof cfg.filePath === 'string' && cfg.filePath.length > 0;
  return Boolean(cfg.owner && cfg.repo && cfg.path && cfg.tokenFile);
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
