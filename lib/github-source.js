import { readFileSync } from 'node:fs';

// B 机回执 §2 读法一：Contents API + json（可得 sha 判断更新）。不用 raw.githubusercontent（A 机实测 ECONNRESET）。
export async function fetchStatus({ owner, repo, path = 'status.json', tokenFile, ref = 'main', timeoutMs = 15000 }) {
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
