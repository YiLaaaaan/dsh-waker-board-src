// Gitee 通道适配器（api.gitee.com v5 contents 接口）。
//
// 接口：GET https://gitee.com/api/v5/repos/{owner}/{repo}/contents/{path}?ref={ref}&access_token={token}
// 响应：文件对象 { type:'file', encoding:'base64', content, sha, ... }；目录返回数组。
//
// TODO-冒烟：本适配器未经真实凭据联调（与 A 机验收约定：本次只做语法/装载/双解析）。
// 首次使用前按下面最小冒烟清单验证：
//   1) 只读仓 status.json 返回 type=file 且 content 可 base64 解码为合法 JSON；
//   2) token 失效返回 401/403，且错误信息不泄漏 token；
//   3) 子目录 path 的 URL 编码正确（%2F 还原为 /）。
//
// 凭据只从 tokenFile 路径读取（由配置注入）；本文件不含任何凭据。
import { readFileSync } from 'node:fs';

function redact(s) {
  return String(s).replace(/access_token=[^&\s]+/g, 'access_token=***');
}

export async function fetchGiteeStatus({ owner, repo, path = 'status.json', tokenFile, ref = 'main', timeoutMs = 15000 }) {
  const token = readFileSync(tokenFile, 'utf8').trim();
  const encodedPath = encodeURIComponent(String(path)).replace(/%2F/g, '/');
  const url = 'https://gitee.com/api/v5/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo)
    + '/contents/' + encodedPath
    + '?ref=' + encodeURIComponent(ref) + '&access_token=' + encodeURIComponent(token);

  let res;
  try {
    res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'dsh-waker-board' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new Error('Gitee 网络错误: ' + redact((err && err.message) || err));
  }
  if (!res.ok) {
    // 报错只带状态码与路径，绝不拼接含 token 的完整 URL。
    const e = new Error('Gitee HTTP ' + res.status + ' (repos/' + owner + '/' + repo + '/contents/' + path + ')');
    e.status = res.status;
    throw e;
  }
  const meta = await res.json();
  if (Array.isArray(meta)) throw new Error('Gitee 返回目录列表而非文件（检查 path）');
  if (!meta || typeof meta.content !== 'string') throw new Error('Gitee 响应缺 content 字段');
  const cleaned = meta.content.replace(/\s+/g, '');
  const text = Buffer.from(cleaned, 'base64').toString('utf8');
  return { sha: meta.sha || null, status: JSON.parse(text) };
}
