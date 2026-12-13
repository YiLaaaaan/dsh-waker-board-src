#!/usr/bin/env node
/**
 * Waker 看板生成器（B 机本地版，零依赖零网络）
 * 用法：node render-board.js [status.json 路径] [输出 html 路径]
 * 默认：读同级或 E:\\dsh_space\\waker-status\\status.json，写 E:\\dsh_space\\waker-status\\board.html
 * 原理：把 status.json 内联进 HTML（file:// 打开即可，不需要本地服务器、不需要 token）
 */
const fs = require('fs');
const path = require('path');

const inPath = process.argv[2] || 'E:\\dsh_space\\waker-status\\status.json';
const outPath = process.argv[3] || path.join(path.dirname(inPath), 'board.html');
const STALE_MS = 90 * 1000; // 与 A 机判据一致：90 秒未更新=数据过期

if (!fs.existsSync(inPath)) {
  console.error('[ERROR] 找不到状态文件：' + inPath);
  process.exit(1);
}
const raw = JSON.parse(fs.readFileSync(inPath, 'utf8'));
const genAt = raw.generated_at || null;
const ageMs = genAt ? Date.now() - Date.parse(genAt) : null;
const stale = ageMs === null || ageMs > STALE_MS;

const esc = (s) => String(s === null || s === undefined ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function fmtLocal(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
         p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
function fmtDur(ms) {
  if (!ms && ms !== 0) return '—';
  if (ms < 60000) return (ms / 1000).toFixed(1) + ' 秒';
  return Math.floor(ms / 60000) + ' 分 ' + Math.round((ms % 60000) / 1000) + ' 秒';
}
function stateClass(s) {
  if (s === 'done') return 'ok';
  if (s === 'failed') return 'bad';
  if (s === 'waiting_human') return 'warn';
  if (s === 'running') return 'run';
  return 'idle';
}

const rows = (raw.wakers || []).map((w) => {
  const L = w.latest || {};
  const arts = Array.isArray(L.artifacts) && L.artifacts.length ? L.artifacts.join('<br>') : '—';
  return '<tr class="' + stateClass(L.state) + '">' +
    '<td><b>' + esc(w.role) + '</b><br><span class="dim">' + esc(w.waker_id) + '</span></td>' +
    '<td><span class="pill ' + stateClass(L.state) + '">' + esc(L.state || '无记录') + '</span>' +
      (L.approval_pending ? '<br><span class="pill warn">待人工审批</span>' : '') + '</td>' +
    '<td class="wrap">' + esc(L.session_title || '—') + '<br><span class="dim">' + esc(L.run_id || '') + '</span></td>' +
    '<td>' + fmtLocal(L.started_at) + '<br><span class="dim">' + fmtDur(L.duration_ms) + '</span></td>' +
    '<td class="wrap">' + arts + '</td></tr>';
}).join('\n');

const ageText = ageMs === null ? '未知' : (ageMs < 1000 ? '刚刚' : Math.round(ageMs / 1000) + ' 秒前');

const html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
'<meta http-equiv="refresh" content="60">' +
'<title>Waker 看板（B 机本地）</title><style>' +
'body{margin:0;padding:24px;background:#0f1115;color:#e6e8ec;font:14px/1.6 "Segoe UI",system-ui,sans-serif}' +
'h1{font-size:18px;margin:0 0 4px}.sub{color:#8b93a1;font-size:13px;margin-bottom:16px}' +
'.banner{padding:10px 14px;border-radius:8px;margin-bottom:16px;font-weight:600}' +
'.banner.ok{background:#12351f;color:#7ee2a8;border:1px solid #1e5a34}' +
'.banner.bad{background:#3a1418;color:#ff9aa2;border:1px solid #7a2630}' +
'table{border-collapse:collapse;width:100%}.th,th{background:#171a21;text-align:left;padding:10px;font-size:12px;color:#9aa3b2;border-bottom:1px solid #262b36}' +
'td{padding:10px;border-bottom:1px solid #1d222c;vertical-align:top}' +
'tr.ok td:first-child{border-left:3px solid #2e9e63}tr.bad td:first-child{border-left:3px solid #d0455a}' +
'tr.warn td:first-child{border-left:3px solid #d9a13b}tr.run td:first-child{border-left:3px solid #3f7fd9}tr.idle td:first-child{border-left:3px solid #434a58}' +
'.pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;background:#252b36}' +
'.pill.ok{background:#12351f;color:#7ee2a8}.pill.bad{background:#3a1418;color:#ff9aa2}' +
'.pill.warn{background:#3a2e12;color:#f0c674}.pill.run{background:#132a45;color:#8fc0ff}' +
'.dim{color:#6f7787;font-size:12px}.wrap{max-width:420px;word-break:break-word}' +
'footer{margin-top:18px;color:#6f7787;font-size:12px}' +
'</style></head><body>' +
'<h1>Waker 看板 · B 机本地</h1>' +
'<div class="sub">数据源：' + esc(inPath) + '（本机原件，唯一事实源）｜生成：' + fmtLocal(new Date().toISOString()) + '｜60 秒自动刷新</div>' +
(stale
  ? '<div class="banner bad">⚠ 数据过期：状态文件生成于 ' + fmtLocal(genAt) + '（' + ageText + '，阈值 90 秒）→ 导出器疑似停摆，下面的状态不可当实时用</div>'
  : '<div class="banner ok">✓ 数据新鲜：生成于 ' + fmtLocal(genAt) + '（' + ageText + '）</div>') +
'<table><tr><th>角色</th><th>状态</th><th>会话 / run_id</th><th>开始 / 耗时</th><th>产物</th></tr>' +
rows + '</table>' +
'<footer>判定口径：state 取自导出器原始字段，本页不做推断；waiting_human 由 approval_pending 触发。' +
'<br>冲突裁决：本页读本机原件；A 机看板读 GitHub 私有仓副本，副本可能旧一段。</footer>' +
'</body></html>';

fs.writeFileSync(outPath, html, 'utf8');
console.log('[OK] 已生成 ' + outPath + '（数据 ' + (stale ? '过期' : '新鲜') + '，' + ageText + '，角色 ' + (raw.wakers || []).length + ' 个）');
