#!/usr/bin/env node
'use strict';
/**
 * 看门狗：由计划任务 DSH-WakerExporter-Watchdog 每 5 分钟一次性触发。
 *
 * 判定逻辑：
 *   1) 锁文件 pid 存活且心跳新鲜（status.json.exporter.heartbeat_at）→ 健康，退出；
 *   2) 锁不存在 / pid 已死 → 清理残留锁，拉起 run-daemon.cmd；
 *   3) pid 存活但心跳超过 6 分钟未更新（疑似挂死）且锁已存在超 6 分钟 → 结束旧进程后拉起。
 * 目标：杀死导出器进程后，5 分钟内由计划任务完成拉起（实测记录见 SMOKE.md）。
 *
 * 执行者：B 机 DSH（由计划任务经 watchdog.cmd 调用；也可手动 node watchdog.js 验证）。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { ROOT, readJson } = require('./lib/config');
const { readLockInfo, isAlive } = require('./lib/state');

const LOG = path.join(ROOT, 'exporter.log');
const STATUS = path.join(ROOT, 'status.json');
const HEARTBEAT_STALE_MS = 6 * 60 * 1000;
const LOCK_GRACE_MS = 3 * 60 * 1000;

function log(msg) {
  try { fs.appendFileSync(LOG, '[' + new Date().toISOString() + '] [watchdog] ' + msg + '\n', 'utf8'); } catch { /* ignore */ }
}

function heartbeatAge() {
  const st = readJson(STATUS);
  const hb = st && st.exporter && st.exporter.heartbeat_at;
  if (!hb) return Infinity;
  const t = Date.parse(hb);
  return Number.isFinite(t) ? (Date.now() - t) : Infinity;
}

function cleanupLock() {
  try { fs.unlinkSync(path.join(ROOT, 'exporter.lock')); } catch { /* ignore */ }
}

function sleep(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

async function main() {
  const lock = readLockInfo();
  const alive = lock && isAlive(lock.pid);
  const hbAge = heartbeatAge();

  if (!alive) {
    log('未发现存活实例（锁=' + (lock ? 'pid ' + lock.pid + ' 已死' : '无') + '），准备拉起');
    cleanupLock();
    start();
    return;
  }

  const lockAge = lock.age_ms;
  if (hbAge <= HEARTBEAT_STALE_MS || lockAge <= LOCK_GRACE_MS) {
    log('实例健康 pid=' + lock.pid + ' 心跳=' + (Number.isFinite(hbAge) ? Math.round(hbAge / 1000) + 's 前' : '尚无') + ' 锁龄=' + Math.round(lockAge / 1000) + 's');
    return;
  }

  // 存活但长时间无心跳：视为挂死，结束并重启
  log('实例疑似挂死 pid=' + lock.pid + ' 心跳=' + Math.round(hbAge / 1000) + 's 未更新，强制重启');
  try { process.kill(lock.pid); } catch { /* ignore */ }
  await sleep(2000);
  cleanupLock();
  start();
}

function start() {
  // 2026-12-16 修正：原实现 spawn('cmd.exe', ['/c', run-daemon.cmd], {detached,windowsHide})
  // 在 Windows 上 detached 会让子进程新建可见控制台（用户看到黑色 node 窗口）。
  // 改为经 start-hidden.vbs（wscript 窗口参数 0）拉起，与计划任务启动路径一致、无窗口。
  const launcher = path.join(ROOT, 'start-hidden.vbs');
  if (fs.existsSync(launcher)) {
    const child = spawn('wscript.exe', [launcher], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      cwd: ROOT,
    });
    child.unref();
    log('已拉起导出器 daemon（wscript start-hidden.vbs）');
    return;
  }
  const child = spawn('cmd.exe', ['/c', path.join(ROOT, 'run-daemon.cmd')], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    cwd: ROOT,
  });
  child.unref();
  log('已拉起导出器 daemon（cmd run-daemon.cmd）');
}

main().catch((e) => {
  log('看门狗异常: ' + (e && e.message ? e.message : e));
  process.exit(1);
});
