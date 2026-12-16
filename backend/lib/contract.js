'use strict';
/**
 * 契约 v2 组装与尺寸控制。
 * 原则：v1 字段名全部原样保留（snake_case），v2 只增不改不删；
 * 六态枚举冻结：queued / running / waiting_human / done / failed / never；
 * 无运行记录的角色按 v1 语义写 latest:null（never 仅为内部推导态，不写入 latest.state）；
 * 缺字段一律 null，不省略外层键。
 * 执行者：被 exporter.js / validate.js 引用，无独立执行。
 */
const { clip } = require('./sanitize');

const SIX_STATES = ['queued', 'running', 'waiting_human', 'done', 'failed', 'never'];

// v1 字段清单（A 机现网 v1 解析器按此校验，缺一即报错）
const V1_TOP = ['generated_at', 'exporter', 'wakers'];
const V1_EXPORTER = ['host', 'version', 'cli', 'duration_ms', 'source'];
const V1_WAKER = ['role', 'waker_id', 'automation_id', 'latest'];
const V1_LATEST = [
  'run_id', 'session_id', 'session_title', 'state',
  'run_status_raw', 'session_status_raw', 'session_runtime_state',
  'started_at', 'finished_at', 'duration_ms',
  'summary', 'summary_note', 'credits', 'artifacts',
];
// v2 新增区块
const V2_TOP = ['schemaVersion', 'dispatch_no', 'account', 'history'];
const V2_EXPORTER = ['heartbeat_at', 'pid', 'last_ok_at', 'last_error', 'warnings'];
const V2_LATEST = ['waiting_since', 'error_summary', 'trace'];

const SUMMARY_NOTE = 'CLI 不提供最终回复文本（transcript 加密存本地），看板只能展示状态与产物路径';

function emptyTrace() {
  return { queued_ms: null, dispatch_ms: null, exec_ms: null, total_ms: null };
}

function extractSummary(run) {
  const cands = [run.summary, run.outputSummary, run.finalMessage];
  for (const c of cands) {
    if (typeof c === 'string' && c.trim()) return clip(c, 100);
  }
  return null;
}

/**
 * 单角色 latest 组装：
 *   有运行记录 → 对象（v1 字段全部保留，v2 新字段并排追加）；
 *   无运行记录 → null（v1 语义；v1 解析器不识别 state='never'，P1-1）。
 */
function latestFor(conf, row, waitingSince) {
  if (!row || !row.run) {
    return null;
  }
  const run = row.run;
  const session = row.session || null;
  return {
    // ---- v1 原有字段（不删不改名） ----
    run_id: run.runId || null,
    session_id: run.sessionId || null,
    session_title: clip(session && session.title ? session.title : null, conf.options.session_title_max),
    state: row.state,
    run_status_raw: run.status || null,
    session_status_raw: session ? (session.status || null) : null,
    session_runtime_state: session ? (session.runtimeState || null) : null,
    started_at: run.startedAt || null,
    finished_at: run.finishedAt || null,
    duration_ms: Number.isFinite(run.durationMs) ? run.durationMs : null,
    summary: conf.options.summary_enabled ? extractSummary(run) : null,
    summary_note: SUMMARY_NOTE,
    credits: Number.isFinite(row.credits) ? row.credits : null,
    artifacts: Array.isArray(row.artifacts) ? row.artifacts : [],
    // ---- v2 新增字段 ----
    waiting_since: waitingSince || null,
    error_summary: row.state === 'failed' ? clip(row.error_summary, conf.options.error_max) : null,
    trace: Object.assign(emptyTrace(), row.trace || {}),
  };
}

/** 组装整份 status.json 载荷 */
function buildPayload(args) {
  const conf = args.conf;
  const state = args.state;
  const rows = args.rows;
  const prev = args.prev;
  const roundError = args.roundError;

  const wakers = [];
  if (rows) {
    for (const row of rows) {
      wakers.push({
        role: row.role,
        waker_id: row.v.waker_id,
        automation_id: row.v.automation_id,
        latest: latestFor(conf, row, row.waiting_since),
      });
    }
  } else if (prev && Array.isArray(prev.wakers)) {
    // 采集失败：沿用上一轮 wakers，心跳与 last_error 照写，避免看板数据被清空
    for (const w of prev.wakers) wakers.push(w);
  }

  return {
    schemaVersion: 2,
    generated_at: args.nowIso,
    dispatch_no: (state.dispatch_no || 0) + 1,
    exporter: {
      // ---- v1 原有字段 ----
      host: 'B机',
      version: '2.0.0',
      cli: 'qoderwake-cn ' + (args.cliVersion || 'unknown'),
      duration_ms: args.durationMs || 0,
      source: '本机 CLI 只读查询',
      // ---- v2 新增字段 ----
      heartbeat_at: args.nowIso,
      pid: Number(process.env.WAKER_DAEMON_PID) || process.pid,
      last_ok_at: state.last_ok_at,
      // 只回显"本轮"错误：成功轮一律 null，不再沿用 state.last_error。
      // 旧写法会滞后一轮（B 机 20261213 验收点 2 复验记录）：断 CLI 后恢复轮
      // 已把 state.last_error 清空并前进 last_ok_at，但 status.json 仍挂上一轮
      // 的 CLI_NOT_FOUND，看板多红一分钟。推送失败等非采集错误仍落 state.last_error
      // 与 exporter.log 可供排查；看板对"推送断了"的可见性由 heartbeat_at 变旧兜底。
      last_error: roundError ? clip(roundError, conf.options.last_error_max) : null,
      warnings: Array.isArray(args.warnings) ? args.warnings : [],
    },
    wakers,
    account: args.account || { credits: null, source: 'none' },
    history: Array.isArray(state.history) ? state.history.slice(0, conf.options.history_limit || 50) : [],
  };
}

/**
 * 尺寸控制：单文件必须 <64KB（与 validate.js 的 <65536 严格判定一致）。
 * 边界统一（P3-2）：字节数 >= limit 即收缩，收缩到 < limit 才放行；
 * 收缩顺序：history 从旧到新丢弃 → 每个 artifacts 截到 10 条 → 压缩为无缩进 JSON。
 * 仍超限则抛错（由调用方降级/放弃本轮，绝不写出超限文件）。
 */
function enforceSize(payload, limitBytes) {
  const limit = Number.isFinite(limitBytes) ? limitBytes : 65536;
  let text = JSON.stringify(payload, null, 2);
  while (Buffer.byteLength(text, 'utf8') >= limit) {
    if (payload.history.length) {
      payload.history.pop();
      text = JSON.stringify(payload, null, 2);
      continue;
    }
    let trimmed = false;
    for (const w of payload.wakers) {
      if (w && w.latest && Array.isArray(w.latest.artifacts) && w.latest.artifacts.length > 10) {
        w.latest.artifacts = w.latest.artifacts.slice(0, 10);
        trimmed = true;
      }
    }
    if (trimmed) {
      text = JSON.stringify(payload, null, 2);
      continue;
    }
    text = JSON.stringify(payload);
    break;
  }
  if (Buffer.byteLength(text, 'utf8') >= limit) {
    throw new Error('status.json 达到或超过 ' + limit + ' 字节上限');
  }
  return text;
}

module.exports = {
  SIX_STATES,
  V1_TOP, V1_EXPORTER, V1_WAKER, V1_LATEST,
  V2_TOP, V2_EXPORTER, V2_LATEST,
  SUMMARY_NOTE,
  emptyTrace,
  latestFor,
  buildPayload,
  enforceSize,
};
