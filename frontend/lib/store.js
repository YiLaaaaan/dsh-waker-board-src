// 契约解析 + 展示态计算 + 派单日志对齐。纯函数，无 IO。
//
// 依据：status.json 契约 v2（A 机 2026-12-10 定稿）。
//   - v1 字段名全部原样保留（snake_case），v2 只增不改不删；未知字段忽略。
//   - v1 字段缺失才报错（validate）；v2 新字段缺失一律宽容读取为 null。
//   - 六态枚举冻结，不许改：queued / running / waiting_human / done / failed / never。

// 六态（契约写出方只允许这六个值；冻结）。
export const CONTRACT_STATES = ['queued', 'running', 'waiting_human', 'done', 'failed', 'never'];

// v1 解析器历史枚举里的 'unknown'：仅在读入方向容忍（写出方禁用，v2 契约不含它）。
const LEGACY_STATES = ['unknown'];

// 导出器心跳阈值：heartbeat_at 超过 90s 未更新 → 视为离线（同时覆盖进程死与通道断）。
export const HEARTBEAT_STALE_MS = 90 * 1000;

const SUMMARY_MAX = 100;
const ROLE_CN = { product: '产品顾问', frontend: '前端', backend: '后端', qa: '测试' };

function isObj(v) { return Boolean(v) && typeof v === 'object' && !Array.isArray(v); }
function num(v) { return typeof v === 'number' && Number.isFinite(v) ? v : null; }
function str(v) { return typeof v === 'string' && v.length > 0 ? v : null; }

// 截断语义与后端对齐：超长时截 max-1 个字符 + '…'，结果总长 ≤ max。
// （旧实现 slice(0, max) + '…' 会产出 max+1 个字符，超后端上限 1 位。）
function clip(s, max) {
  const t = str(s);
  if (!t) return null;
  return t.length > max ? t.slice(0, Math.max(0, max - 1)) + '…' : t;
}

// 只校验 v1 必需字段；schemaVersion/heartbeat_at/trace/history/account 等 v2 字段
// 一律不校验、不报错（未知字段忽略）。
export function validate(raw) {
  const errors = [];
  if (!isObj(raw)) return ['顶层不是对象'];
  if (typeof raw.generated_at !== 'string') errors.push('缺 generated_at');
  if (!Array.isArray(raw.wakers)) errors.push('缺 wakers[]');
  else raw.wakers.forEach((w, i) => {
    if (!isObj(w)) { errors.push('wakers[' + i + '] 不是对象'); return; }
    if (!w.role) errors.push('wakers[' + i + '] 缺 role');
    if (w.latest != null) {
      if (!isObj(w.latest)) { errors.push('wakers[' + i + '].latest 不是对象'); return; }
      const st = w.latest.state;
      if (!CONTRACT_STATES.includes(st) && !LEGACY_STATES.includes(st)) {
        errors.push('wakers[' + i + '].latest.state 非法: ' + String(st));
      }
    }
  });
  return errors;
}

function buildUrgeText(role, waitingMin, title) {
  const who = ROLE_CN[role] || role || '该环节';
  const wait = waitingMin != null ? '已等待 ' + waitingMin + ' 分钟' : '正在等待人工确认';
  const t = title ? '「' + title + '」' : '';
  return t + who + ' ' + wait + '，请尽快确认以继续流水线。';
}

function normalizeTrace(t) {
  if (!isObj(t)) return null;
  const queued = num(t.queued_ms);
  const dispatch = num(t.dispatch_ms);
  const exec = num(t.exec_ms);
  let total = num(t.total_ms);
  if (queued == null && dispatch == null && exec == null && total == null) return null;
  if (total == null) total = (queued || 0) + (dispatch || 0) + (exec || 0);
  return { queued_ms: queued, dispatch_ms: dispatch, exec_ms: exec, total_ms: total };
}

// now/heartbeatMs: 展示态计算基准。心跳优先 heartbeat_at（v2 每轮写入），v1 数据回落 generated_at。
export function decorate(raw, opts = {}) {
  const now = typeof opts.now === 'number' ? opts.now : Date.now();
  const heartbeatMs = typeof opts.heartbeatMs === 'number' ? opts.heartbeatMs : HEARTBEAT_STALE_MS;
  const runningStaleMs = typeof opts.runningStaleMs === 'number' ? opts.runningStaleMs : 30 * 60 * 1000;
  const exporterRaw = isObj(raw.exporter) ? raw.exporter : {};

  const beatIso = str(exporterRaw.heartbeat_at) || str(raw.generated_at);
  const beatT = beatIso ? Date.parse(beatIso) : NaN;
  const exporterOnline = Number.isFinite(beatT) && (now - beatT) <= heartbeatMs;
  const exporterAgeS = Number.isFinite(beatT) ? Math.round((now - beatT) / 1000) : null;

  const wakers = (raw.wakers || []).map((w) => {
    const role = w.role || 'unknown';
    const ids = { waker_id: w.waker_id || null, automation_id: w.automation_id || null };

    if (w.latest == null) {
      // v1 语义：无运行记录 = never（latest 缺失时不校验 state）。
      return Object.assign({
        role: role,
        state: 'never', display: 'never', flags: [],
        run_status_raw: null, session_runtime_state: null, session_id: null, summary_note: null,
        duration_ms: null, started_at: null, finished_at: null, summary: null, credits: null,
        artifacts: null, session_title: null, run_id: null,
        waiting_since: null, waiting_min: null, urge_text: null, error_summary: null, trace: null,
      }, ids);
    }

    const l = isObj(w.latest) ? w.latest : {};
    const state = str(l.state) || 'unknown';
    const display = exporterOnline ? state : 'exporter_offline';
    const flags = [];
    if (state === 'waiting_human') flags.push('need_you'); // A4 高亮
    const startedT = Date.parse(l.started_at);
    if (state === 'running' && Number.isFinite(startedT) && now - startedT > runningStaleMs) flags.push('running_long');

    const waitingSince = str(l.waiting_since);
    const wsT = waitingSince ? Date.parse(waitingSince) : NaN;
    const waitingMin = Number.isFinite(wsT) ? Math.max(0, Math.round((now - wsT) / 60000)) : null;
    const sessionTitle = clip(l.session_title, 40);

    return Object.assign({
      role: role,
      state: state, display: display, flags: flags,
      run_status_raw: l.run_status_raw || null,
      session_runtime_state: l.session_runtime_state || null,
      session_id: l.session_id || null,
      summary_note: l.summary_note || null,
      duration_ms: num(l.duration_ms),
      started_at: str(l.started_at),
      finished_at: str(l.finished_at),
      summary: clip(l.summary, SUMMARY_MAX),
      credits: num(l.credits),
      artifacts: l.artifacts || null,
      session_title: sessionTitle,
      run_id: str(l.run_id),
      waiting_since: waitingSince,
      waiting_min: waitingMin,
      urge_text: state === 'waiting_human' ? buildUrgeText(role, waitingMin, sessionTitle) : null,
      error_summary: clip(l.error_summary, SUMMARY_MAX),
      trace: normalizeTrace(l.trace),
    }, ids);
  });

  return {
    exporter_online: exporterOnline,
    exporter_age_s: exporterAgeS,
    exporter: {
      host: str(exporterRaw.host),
      version: str(exporterRaw.version),
      cli: str(exporterRaw.cli),
      heartbeat_at: str(exporterRaw.heartbeat_at),
      pid: num(exporterRaw.pid),
      last_ok_at: str(exporterRaw.last_ok_at),
      last_error: clip(exporterRaw.last_error, 200),
    },
    wakers: wakers,
  };
}

// history：仅渲染 done|failed，按 finished_at 倒序取前 limit 条（面板要求最近 10 条折叠）。
export function decorateHistory(raw, limit = 10) {
  const list = Array.isArray(raw && raw.history) ? raw.history : [];
  return list
    .filter((e) => isObj(e) && (e.state === 'done' || e.state === 'failed'))
    .map((e) => ({
      run_id: str(e.run_id),
      role: str(e.role),
      state: e.state,
      finished_at: str(e.finished_at),
      total_ms: num(e.total_ms),
      credits: num(e.credits),
      error_summary: clip(e.error_summary, SUMMARY_MAX),
      _t: Date.parse(e.finished_at) || 0,
    }))
    .sort((a, b) => b._t - a._t)
    .slice(0, Math.max(0, limit))
    .map((e) => ({ run_id: e.run_id, role: e.role, state: e.state, finished_at: e.finished_at, total_ms: e.total_ms, credits: e.credits, error_summary: e.error_summary }));
}

// ---------- 历史（契约 v2.1）：时间窗口 / 分片合并 / 筛选 ----------
// 展示口径与旧 decorateHistory 一致：只认终态 done|failed，按 finished_at 倒序。
// v2.1 新增：session_title（任务标题）、artifacts（产物名）、时间窗口、角色与关键字筛选。
export const HISTORY_STATES = ['done', 'failed'];

export function rangeDays(range) {
  if (range === 'today') return 1;
  if (range === '7d') return 7;
  if (range === 'all') return 3650;
  const n = Number(range);
  if (Number.isFinite(n) && n > 0) return Math.min(3650, Math.floor(n));
  return 30;
}

// 窗口起点：today 取本地当日 00:00，其余按天数回溯。
export function cutoffMs(range, now = Date.now()) {
  if (range === 'today') {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  return now - rangeDays(range) * 86400000;
}

function pad2(n) { return String(n).padStart(2, '0'); }

// 覆盖窗口需要的月份分片键（'YYYY-MM'），从旧到新。导出器按月写 history/YYYY-MM.json。
export function monthKeysForRange(range, now = Date.now()) {
  const s = new Date(cutoffMs(range, now));
  const e = new Date(now);
  let y = s.getFullYear();
  let m = s.getMonth();
  const ey = e.getFullYear();
  const em = e.getMonth();
  const out = [];
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard++ < 400) {
    out.push(y + '-' + pad2(m + 1));
    m += 1;
    if (m > 11) { m = 0; y += 1; }
  }
  return out;
}

function artNames(a) {
  if (!Array.isArray(a)) return [];
  const out = [];
  for (const x of a) {
    if (typeof x === 'string' && x) out.push(x);
    else if (isObj(x)) {
      const n = str(x.name) || str(x.path) || str(x.title);
      if (n) out.push(n);
    }
  }
  return out.slice(0, 12);
}

// 单条历史规范化；非终态/坏条目返回 null（分片里可能混入 running 快照）。
export function normalizeHistoryItem(e) {
  if (!isObj(e)) return null;
  if (!HISTORY_STATES.includes(e.state)) return null;
  const finished = str(e.finished_at);
  return {
    run_id: str(e.run_id),
    role: str(e.role),
    state: e.state,
    session_title: clip(e.session_title, 120),
    finished_at: finished,
    total_ms: num(e.total_ms),
    credits: num(e.credits),
    error_summary: clip(e.error_summary, SUMMARY_MAX),
    artifacts: artNames(e.artifacts),
    _t: Date.parse(finished || '') || 0,
  };
}

// 多源合并（status.json 内 history + 各月分片）→ 去重 → 按窗口/角色/关键字筛选 → 倒序截断。
// limit 默认 500（30 天正常量级远小于此；上限 2000 防止分片异常膨胀）。
export function mergeHistory(list, opts = {}) {
  const range = opts.range || '30d';
  const role = str(opts.role) || '';
  const kw = String(opts.q || '').trim().toLowerCase();
  const limit = Number.isFinite(opts.limit) ? opts.limit : 500;
  const cut = cutoffMs(range, opts.now != null ? opts.now : Date.now());
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const it = normalizeHistoryItem(raw);
    if (!it) continue;
    const key = it.run_id || ((it.role || '') + '@' + (it.finished_at || ''));
    if (seen.has(key)) continue;
    if (!it._t || it._t < cut) continue;
    if (role && it.role !== role) continue;
    if (kw) {
      const hay = [it.session_title, it.role, it.error_summary, it.run_id, it.artifacts.join(' ')]
        .filter(Boolean).join(' ').toLowerCase();
      if (hay.indexOf(kw) < 0) continue;
    }
    seen.add(key);
    out.push(it);
  }
  out.sort((a, b) => b._t - a._t);
  return out.slice(0, Math.max(1, Math.min(2000, limit))).map((it) => ({
    run_id: it.run_id,
    role: it.role,
    state: it.state,
    session_title: it.session_title,
    finished_at: it.finished_at,
    total_ms: it.total_ms,
    credits: it.credits,
    error_summary: it.error_summary,
    artifacts: it.artifacts,
  }));
}

// 面板表头统计：总数 + 按角色 + 按状态。
export function summarizeHistory(items) {
  const list = Array.isArray(items) ? items : [];
  const by_role = {};
  const by_state = {};
  for (const it of list) {
    const r = it.role || 'unknown';
    by_role[r] = (by_role[r] || 0) + 1;
    const s = it.state || 'unknown';
    by_state[s] = (by_state[s] || 0) + 1;
  }
  return { total: list.length, by_role: by_role, by_state: by_state };
}

// account：契约 source=official|none；credits 允许 null。
export function decorateAccount(raw) {
  const a = isObj(raw && raw.account) ? raw.account : {};
  return {
    credits: num(a.credits),
    source: a.source === 'official' ? 'official' : 'none',
    total: num(a.total),
    used: num(a.used),
    remaining: num(a.remaining),
    unit: str(a.unit) || 'credits',
    percentage: num(a.percentage),
    updated_at: str(a.updated_at) || null,
  };
}

// dispatch-log.jsonl 文本 + 看板状态 → 对齐视图：按 role 取最近一次派单（v1 逻辑原样保留，log 可空）。
export function joinDispatch(logText, decorated) {
  const latestByRole = {};
  for (const line of (logText || '').split('\n')) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line);
      if (e.role) latestByRole[e.role] = e; // jsonl 追加序，后者为新
    } catch (err) { /* 跳过坏行 */ }
  }
  return decorated.wakers.map((w) => {
    const d = latestByRole[w.role] || null;
    let inv = null;
    if (d) { try { inv = JSON.parse(d.res || '{}').invocation_id || null; } catch (err) { /* 忽略 */ } }
    return Object.assign({}, w, {
      dispatch: d ? { at: d.at || d.timestamp || null, invocation_id: d.invocation_id || inv, session_key: d.key || d.wakeSessionUniqueId || null } : null,
    });
  });
}
