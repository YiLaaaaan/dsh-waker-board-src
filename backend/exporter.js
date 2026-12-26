#!/usr/bin/env node
'use strict';
/**
 * 导出器 v2（单轮）：采集 → 组装契约 v2 → 原子写 status.json → 按通道推送。
 *
 * 契约原则：v1 字段名全部原样保留；v2 只增不改不删；六态枚举冻结。
 * 红线：输出永不含凭据；summary / error_summary 经脱敏与 100 字截断；
 *       令牌只通过环境变量注入，本文件不含任何凭据。
 *
 * 执行者：B 机 DSH（验收手动跑 `node exporter.js --once`；生产由 exporter-daemon.js 每轮调用）。
 * 用法：node exporter.js [--once] [--no-push]
 *   --once     兼容验收命令（单轮导出，默认行为即单轮）
 *   --no-push  只写本地 status.json，不推送通道
 */
const fs = require('fs');
const path = require('path');
const { ROOT, load, readJson } = require('./lib/config');
const { cliVersion } = require('./lib/cli');
const { loadState, saveState } = require('./lib/state');
const { collectLatest } = require('./lib/collect');
const channels = require('./lib/channels');
const { syncShards } = require('./lib/history-store');
const { buildPayload, enforceSize } = require('./lib/contract');
const { clip } = require('./lib/sanitize');
const { getAccountUsage } = require('./lib/credits');

const OUT = path.join(ROOT, 'status.json');
const LOG = path.join(ROOT, 'exporter.log');

function logLine(msg) {
  try { fs.appendFileSync(LOG, '[' + new Date().toISOString() + '] ' + msg + '\n', 'utf8'); } catch { /* ignore */ }
}

function writeAtomic(file, text) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

async function main() {
  const args = process.argv.slice(2);
  const noPush = args.includes('--no-push');
  const t0 = Date.now();
  const conf = load();
  const state = loadState();
  const nowIso = new Date().toISOString();
  const ver = cliVersion();

  let rows = null;
  let roundError = null;
  try {
    rows = await collectLatest(conf, state, nowIso);
  } catch (e) {
    roundError = clip(e && e.message ? e.message : String(e), conf.options.last_error_max);
    logLine('采集失败 pid=' + process.pid + ' ' + roundError);
  }

  const prev = readJson(OUT);
  const prevHasData = prev && Array.isArray(prev.wakers) && prev.wakers.length > 0;
  if (!rows && !prevHasData) {
    // 首次运行且 CLI 完全不可用：没有可写的可信数据，不覆盖、不投毒
    logLine('首轮采集失败且无上轮数据，跳过写盘 pid=' + process.pid);
    process.exit(1);
  }

  // v2.1 历史分片：把 30 天历史按月写入仓库 history/YYYY-MM.json（失败只记 warnings）
  let historyWarnings = [];
  if (!noPush && rows && !roundError) {
    try {
      const res = await syncShards(conf, state.history || [], nowIso);
      historyWarnings = Array.isArray(res && res.warnings) ? res.warnings : [];
      if (historyWarnings.length) logLine('history warnings pid=' + process.pid + ' ' + historyWarnings.join(' | ').slice(0, 160));
    } catch (e) {
      historyWarnings = ['history: 同步异常 ' + String(e && e.message ? e.message : e).slice(0, 80)];
    }
  }

  // 账号额度（account usage --json 只有总量）；取不到不影响主流程
  let account = { credits: null, source: 'none' };
  try { account = await getAccountUsage(nowIso); } catch { /* ignore */ }

  let payload;
  let text;
  try {
    payload = buildPayload({
      conf: conf,
      state: state,
      nowIso: nowIso,
      rows: rows,
      prev: prev,
      roundError: roundError,
      cliVersion: ver,
      durationMs: Date.now() - t0,
      warnings: historyWarnings,
      account: account,
    });
    payload.exporter.duration_ms = Date.now() - t0;
    text = enforceSize(payload, conf.options.max_file_bytes || 65536);
    writeAtomic(OUT, text);
  } catch (e) {
    logLine('组装/写入失败 pid=' + process.pid + ' ' + clip(e && e.message, 200));
    process.exit(1);
  }

  let push = 'skip(--no-push)';
  let pushDetail = null;
  if (!noPush) {
    push = await channels.push(text, conf);
    pushDetail = typeof channels.getLastDetail === 'function' ? channels.getLastDetail() : null;
    logLine('推送结果 pid=' + process.pid + ' ' + push + (pushDetail ? ' [' + pushDetail + ']' : ''));
  }

  const pushOk = push === 'ok' || push.indexOf('skip') === 0;
  const ok = !roundError && pushOk;
  if (ok) {
    state.last_ok_at = nowIso;
    state.last_error = null;
    state.dispatch_no = payload.dispatch_no; // 仅成功轮推进序号，保证远端序列无空洞
  } else {
    const reason = roundError || (push.indexOf('fail') === 0 ? push : null);
    if (reason) state.last_error = clip(reason, conf.options.last_error_max);
  }
  try {
    saveState(state);
  } catch (e) {
    logLine('状态落盘失败 pid=' + process.pid + ' ' + clip(e && e.message, 120));
  }

  const dur = Date.now() - t0;
  logLine('导出完成 ' + nowIso + ' 用时 ' + dur + 'ms pid=' + process.pid
    + ' push=' + push
    + (roundError ? ' 采集错误=' + roundError.slice(0, 80) : ''));
  console.log('已写 ' + OUT + '（' + dur + 'ms）| 推送：' + push + (pushDetail ? ' [' + pushDetail + ']' : ''));
  for (const w of payload.wakers) {
    if (!w || !w.latest) continue;
    console.log('  ' + String(w.role).padEnd(9) + w.latest.state + '  ' + (w.latest.session_title || ''));
  }
  process.exitCode = ok ? 0 : 2;
}

main().catch((e) => {
  logLine('外层异常: ' + (e && e.message ? e.message : e));
  console.error(e);
  process.exit(1);
});
