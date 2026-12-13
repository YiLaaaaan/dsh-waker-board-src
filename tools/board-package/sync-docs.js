#!/usr/bin/env node
/**
 * handoff 文档镜像器（B 机用）：把私有仓的 docs/ 目录拉到 B 机本地，供 Waker 读本地路径（Waker 不碰任何凭据）
 *
 * 用法：
 *   node sync-docs.js --repo YiLaaaaan/waker-status --dir docs --ref main \
 *        --token-file "E:\dsh_space\_secrets\gh.txt" --out "E:\dsh_space\_inbox\docs"
 * 只读、幂等：只下载内容变化的文件；每次写 _sync.json（时间戳 + 文件清单 + 错误），供看板/派单前判读。
 */
const fs = require('fs');
const path = require('path');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const REPO = arg('repo');
const SUB = arg('dir', 'docs');
const REF = arg('ref', 'main');
const TOKEN_FILE = arg('token-file');
const OUT = arg('out', 'E:\\dsh_space\\_inbox\\docs');

if (!REPO || !TOKEN_FILE) {
  console.error('用法：node sync-docs.js --repo owner/repo --dir docs --ref main --token-file <path> --out <dir>');
  process.exit(2);
}
if (!fs.existsSync(TOKEN_FILE)) {
  console.error('[ERROR] 找不到 token 文件：' + TOKEN_FILE + '（凭据只放本机，不进仓库、不进对话）');
  process.exit(2);
}
const TOKEN = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
const H = { Authorization: 'Bearer ' + TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'waker-docs-sync' };
const API = 'https://api.github.com/repos/' + REPO;

async function jget(url) {
  const r = await fetch(url, { headers: H });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
  return r.json();
}

(async () => {
  const startedAt = new Date().toISOString();
  const report = { at: startedAt, repo: REPO, dir: SUB, ref: REF, out: OUT, files: [], changed: [], errors: [] };
  try {
    fs.mkdirSync(OUT, { recursive: true });
    const list = await jget(API + '/contents/' + encodeURIComponent(SUB) + '?ref=' + REF);
    const items = (Array.isArray(list) ? list : [list]).filter((x) => x.type === 'file' && /\.md$/i.test(x.name));
    for (const it of items) {
      const target = path.join(OUT, it.name);
      let same = false;
      try { same = fs.statSync(target).size === it.size; } catch {}
      report.files.push({ name: it.name, size: it.size });
      if (same) continue;
      const blob = await jget(it.url);
      const buf = Buffer.from(blob.content, 'base64');
      fs.writeFileSync(target, buf);
      fs.utimesSync(target, new Date(), new Date());
      report.changed.push(it.name);
    }
    fs.writeFileSync(path.join(OUT, '_sync.json'), JSON.stringify(report, null, 2), 'utf8');
    console.log('[OK] ' + report.files.length + ' 个文档，更新 ' + report.changed.length +
      (report.changed.length ? '：' + report.changed.join(', ') : '（均无变化）'));
  } catch (e) {
    report.errors.push(String(e.message).slice(0, 300));
    try { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, '_sync.json'), JSON.stringify(report, null, 2), 'utf8'); } catch {}
    console.error('[FAIL] ' + e.message);
    process.exit(1);
  }
})();
