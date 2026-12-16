'use strict';
/**
 * Credits 采集（只读，无凭据）：
 *   1) 每 run 消耗：CLI 没有按 run/session 查 credits 的命令
 *      （account usage 只有账号总量；automation runs/inspect、trace、session 均无 credits 字段；
 *        本地库 trigger_runs.credits_used 恒 null）。
 *      因此读 qodercli 明文 transcript：~/.qoderwake-cn/qodercli/projects/<project>/<sessionId>.jsonl，
 *      汇总每条 assistant 消息 message.usage.credits + compactUsage.credits。
 *   2) 账号额度：qoderwake-cn account usage --json → qoderUsage.userQuota（used/remaining/total/unit）。
 * 红线：只读；不碰加密文件；读不到一律 null，不编造；不输出凭据。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { call, parseJson } = require('./cli');

function qoderHome() {
  return process.env.QODERWAKE_HOME || path.join(os.homedir(), '.qoderwake-cn');
}

function transcriptRoot() {
  return path.join(qoderHome(), 'qodercli', 'projects');
}

/** 按 sessionId 在 projects/* 下找 transcript 文件；返回 { file, mtimeMs, size } 或 null */
function findTranscript(sessionId) {
  if (!sessionId) return null;
  let dirs = [];
  try {
    dirs = fs.readdirSync(transcriptRoot(), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  } catch { return null; }
  for (const d of dirs) {
    const p = path.join(transcriptRoot(), d, sessionId + '.jsonl');
    try {
      const st = fs.statSync(p);
      if (st.isFile()) return { file: p, mtimeMs: st.mtimeMs, size: st.size };
    } catch { /* next */ }
  }
  return null;
}

function round4(n) { return Math.round(n * 1e4) / 1e4; }

/** 汇总一个 transcript 文件的 credits（message.usage.credits + compactUsage.credits） */
function sumCreditsInFile(file) {
  const text = fs.readFileSync(file, 'utf8');
  let msg = 0, compact = 0, requests = 0, compacts = 0;
  for (const line of text.split('\n')) {
    if (!line) continue;
    let j;
    try { j = JSON.parse(line); } catch { continue; }
    const u = j && j.message && j.message.usage;
    if (u && typeof u.credits === 'number' && Number.isFinite(u.credits)) { msg += u.credits; requests++; }
    if (j && j.compactUsage && typeof j.compactUsage.credits === 'number' && Number.isFinite(j.compactUsage.credits)) { compact += j.compactUsage.credits; compacts++; }
  }
  return { credits: round4(msg + compact), requests, compacts };
}

/**
 * 取某 run 的 credits（带 state.credits_cache：transcript 文件 mtime/size 不变就直接用缓存）。
 * 返回 number | null。
 */
function getRunCredits(state, sessionId, runId, nowIso) {
  if (!state.credits_cache) state.credits_cache = {};
  const prev = state.credits_cache[runId] || null;
  const t = findTranscript(sessionId);
  if (!t) {
    return prev && prev.session_id === sessionId && Number.isFinite(prev.credits) ? prev.credits : null;
  }
  if (prev && prev.session_id === sessionId && prev.session_mtime === t.mtimeMs && prev.session_bytes === t.size && Number.isFinite(prev.credits)) {
    return prev.credits;
  }
  try {
    const r = sumCreditsInFile(t.file);
    state.credits_cache[runId] = {
      session_id: sessionId,
      credits: r.credits,
      requests: r.requests,
      compacts: r.compacts,
      session_mtime: t.mtimeMs,
      session_bytes: t.size,
      source: 'qodercli-transcript',
      updated_at: nowIso,
    };
    return r.credits;
  } catch {
    return prev && prev.session_id === sessionId && Number.isFinite(prev.credits) ? prev.credits : null;
  }
}

/** 裁剪 credits_cache（保留最近 500 条） */
function pruneCache(state) {
  const c = state.credits_cache;
  if (!c || typeof c !== 'object') return;
  const keys = Object.keys(c);
  if (keys.length <= 500) return;
  keys.sort((a, b) => (Date.parse((c[a] && c[a].updated_at) || '') || 0) - (Date.parse((c[b] && c[b].updated_at) || '') || 0));
  for (const k of keys.slice(0, keys.length - 500)) delete c[k];
}

/**
 * 账号额度：CLI account usage --json 只有账号总量（userQuota），没有按 run/session 明细。
 * 成功 → account { credits: remaining, source: 'official', ... }；失败 → { credits: null, source: 'none' }。
 */
async function getAccountUsage(nowIso) {
  const res = await call(['account', 'usage', '--json']);
  const data = res && res.ok ? parseJson(res.out) : null;
  const q = data && data.qoderUsage && data.qoderUsage.userQuota;
  if (!q || typeof q !== 'object') return { credits: null, source: 'none' };
  const remaining = typeof q.remaining === 'number' ? q.remaining : null;
  return {
    credits: remaining,
    source: 'official',
    source_detail: 'qoderwake-cn account usage --json → qoderUsage.userQuota.remaining',
    total: typeof q.total === 'number' ? q.total : null,
    used: typeof q.used === 'number' ? q.used : null,
    remaining: remaining,
    unit: typeof q.unit === 'string' ? q.unit : null,
    percentage: typeof q.percentage === 'number' ? q.percentage : null,
    updated_at: nowIso,
  };
}

module.exports = { getRunCredits, getAccountUsage, pruneCache, sumCreditsInFile, findTranscript };
