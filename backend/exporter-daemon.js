#!/usr/bin/env node
'use strict';
/**
 * 常驻外壳 v2：单实例文件锁 + 循环调用 exporter.js + 失败指数退避（60s→240s 封顶）。
 * 每轮日志开头固定写 `started pid=<pid>`，便于看门狗与人工排查对齐轮次。
 * 未捕获异常：记录日志后立即退出（P3-5），交计划任务重启策略/watchdog 拉起，不带伤驻留。
 *
 * 执行者：B 机 DSH（部署后由计划任务 DSH-WakerExporter 经 run-daemon.cmd 启动）。
 * 启动：node exporter-daemon.js
 * 停止：结束该 node 进程（锁文件随之回收）或禁用计划任务。
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./lib/config');
const { acquireLock } = require('./lib/state');

const LOG = path.join(ROOT, 'exporter.log');
// 周期预算：v2 单轮实测 24–46 秒，等待 60 秒会把周期推到 84–106 秒，
// 超过看板与 A 机插件的 90 秒心跳阈值（20261213 切主后实测过期 1 次）。
// 等待改为 30 秒：周期 ≈54–76 秒，留 14 秒以上余量；本机只读查询不产生 credits。
const BASE_MS = 30 * 1000;
const CAP_MS = 240 * 1000;

function log(msg) {
  try { fs.appendFileSync(LOG, '[' + new Date().toISOString() + '] [daemon] ' + msg + '\n', 'utf8'); } catch { /* ignore */ }
}

const lock = acquireLock();
if (!lock.ok) {
  log('已有实例运行，本进程退出 pid=' + process.pid + ' 原因=' + lock.reason);
  console.log('已有实例运行：' + lock.reason);
  // 退出码约定：0=正常退出、3=已有实例（循环入口见 3 直接退出不重试）、1=异常
  process.exit(3);
}
process.on('exit', () => lock.release());
process.on('SIGINT', () => { log('收到停止信号 pid=' + process.pid); process.exit(0); });
process.on('uncaughtException', (e) => {
  // P3-5：记录后立即退出（exit 钩子释放锁），由计划任务重启策略/watchdog 拉起，不带着坏状态继续跑
  log('未捕获异常，进程退出 pid=' + process.pid + ' ' + (e && e.stack ? String(e.stack).slice(0, 800) : String(e)));
  process.exit(1);
});

let failures = 0;
let rounds = 0;

function nextWaitMs() {
  if (failures === 0) return BASE_MS;
  return Math.min(BASE_MS * Math.pow(2, failures - 1), CAP_MS);
}

log('启动 pid=' + process.pid + ' 间隔=' + BASE_MS / 1000 + 's 失败退避上限=' + CAP_MS / 1000 + 's');

function tick() {
  rounds++;
  // 每轮日志开头固定 started pid（契约 §⑧）
  log('started pid=' + process.pid + ' round=' + rounds + ' at=' + new Date().toISOString());
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(__dirname, 'exporter.js'), '--once'], {
    encoding: 'utf8',
    timeout: 150 * 1000,
    env: Object.assign({}, process.env, { WAKER_DAEMON_PID: String(process.pid) }),
  });
  const ms = Date.now() - t0;
  if (r.status === 0) {
    failures = 0;
    log('round=' + rounds + ' ok ' + ms + 'ms');
  } else {
    failures++;
    log('round=' + rounds + ' fail(' + failures + ') exit=' + r.status + ' ' + String(r.stderr || '').slice(0, 300));
  }
  const wait = nextWaitMs();
  log('next in ' + Math.round(wait / 1000) + 's');
  setTimeout(tick, wait);
}

tick();
