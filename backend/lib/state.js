'use strict';
/**
 * 本地状态持久化 + 单实例文件锁。
 * 状态文件内容：dispatch_no / last_ok_at / last_error / waiting / history / trace_cache。
 * 执行者：被 exporter.js / exporter-daemon.js / watchdog.js 引用，无独立执行。
 */
const fs = require('fs');
const path = require('path');
const { ROOT, readJson } = require('./config');

const STATE_FILE = path.join(ROOT, 'exporter-state.json');
const LOCK_FILE = path.join(ROOT, 'exporter.lock');
const STALE_LOCK_MS = 12 * 60 * 60 * 1000; // 超过 12 小时的锁视为残留

function loadState() {
  const raw = readJson(STATE_FILE) || {};
  return {
    dispatch_no: Number.isInteger(raw.dispatch_no) ? raw.dispatch_no : 0,
    last_ok_at: typeof raw.last_ok_at === 'string' ? raw.last_ok_at : null,
    last_error: typeof raw.last_error === 'string' ? raw.last_error : null,
    waiting: raw.waiting && typeof raw.waiting === 'object' && !Array.isArray(raw.waiting) ? raw.waiting : {},
    history: Array.isArray(raw.history) ? raw.history : [],
    trace_cache: raw.trace_cache && typeof raw.trace_cache === 'object' && !Array.isArray(raw.trace_cache) ? raw.trace_cache : {},
    artifact_cache: raw.artifact_cache && typeof raw.artifact_cache === 'object' && !Array.isArray(raw.artifact_cache) ? raw.artifact_cache : {},
  };
}

function saveState(st) {
  const tmp = STATE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(st, null, 2), 'utf8');
  fs.renameSync(tmp, STATE_FILE);
}

function isAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    process.kill(n, 0);
    return true;
  } catch (e) {
    return !!(e && e.code === 'EPERM');
  }
}

function readLockInfo() {
  const info = readJson(LOCK_FILE);
  if (!info || !info.pid) return null;
  let ageMs = Infinity;
  try { ageMs = Date.now() - fs.statSync(LOCK_FILE).mtimeMs; } catch { /* ignore */ }
  return { pid: Number(info.pid), started_at: info.started_at || null, age_ms: ageMs };
}

/**
 * 单实例锁：wx 独占创建。锁存在且 pid 存活（且未过期）→ 拒绝；否则回收残留锁后重试。
 */
function acquireLock() {
  for (let i = 0; i < 3; i++) {
    try {
      const fd = fs.openSync(LOCK_FILE, 'wx');
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, started_at: new Date().toISOString() }));
      fs.closeSync(fd);
      return {
        ok: true,
        release() { try { fs.unlinkSync(LOCK_FILE); } catch { /* ignore */ } },
      };
    } catch (e) {
      if (e.code !== 'EEXIST') return { ok: false, reason: '创建锁失败: ' + e.message };
      const cur = readLockInfo();
      const alive = cur && cur.pid !== process.pid && isAlive(cur.pid) && cur.age_ms < STALE_LOCK_MS;
      if (alive) return { ok: false, reason: '已有实例 pid=' + cur.pid };
      try { fs.unlinkSync(LOCK_FILE); } catch { /* ignore */ }
    }
  }
  return { ok: false, reason: '锁文件竞争失败' };
}

module.exports = { STATE_FILE, LOCK_FILE, loadState, saveState, isAlive, readLockInfo, acquireLock };
