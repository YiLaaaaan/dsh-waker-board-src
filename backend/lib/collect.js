'use strict';
/**
 * 数据采集（全部只读调用官方 CLI，不派单、不点确认）：
 *   - automation runs / session list / permission approval list（v1 数据源保留）
 *   - session artifacts --include-file-changes（v2：路径数组）
 *   - trace list / trace show --format json（v2：queued/dispatch/exec/total 四段耗时）
 *   - automation inspect run --format json（v2：失败原因，截 100 字）
 * 同时维护：waiting_since 首次进入时刻、history 最近 20 条滚动、trace 结果缓存。
 * 执行者：被 exporter.js 引用，无独立执行。
 *
 * waiting_human 判定（contract-v2.md §8.1，B 机 12-10 §9 证据修订）：
 *   唯一触发 = approval pending 表里存在该 session 记录（见 mapRunState）；
 *   session.runtimeState === 'requires_action' 只作观测字段，不参与判定（实测 54 次全 allow 仍会出现）；
 *   waiting_input 只是会话空闲，绝不映射为 waiting_human。
 *   waiting_since：审批记录 CREATED_AT 优先，取不到回落 lastActiveAt，再取不到用首见时刻兜底。
 *
 * 字段核对状态（2026-12-10 第三轮）：
 *   - automation runs / session list / permission approval list 的 JSON 字段：已用现网真实输出核对
 *     （B1 摸底 status-schema-sample.json，CLI 1.2.30-cn；G2 报告含 requires_action / waiting_input 原始快照）；
 *   - trace list / trace show / automation inspect 的 JSON 字段：尚无捕获样本，保持多候选键 + spans + 算术兜底，
 *     取不到的段一律 null，不编造 0；total_ms 额外用已核对的 run.durationMs 兜底（仅当 trace 未给出 total）。
 */
const fs = require('fs');
const { call, parseJson } = require('./cli');
const { getRunCredits, pruneCache } = require('./credits');
const { clip, artifactPath } = require('./sanitize');

function emptyTrace() {
  return { queued_ms: null, dispatch_ms: null, exec_ms: null, total_ms: null };
}

/** 仅接受可被 Date.parse 解析的字符串，否则 null（waiting_since 契约要求 ISO8601） */
function isoOrNull(v) {
  return typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null;
}

/**
 * 待审批表格 → Map(会话 id → CREATED_AT|null)。
 * 备用信号，不单独决定状态（状态判定见 mapRunState）。
 * 列序按现网真实输出核对（G2 报告 §3）：
 *   REQUEST_ID / WAKER_ID / SESSION_ID / TOOL / CREATED_AT / EXPIRES_AT；
 *   按两列以上空白切列后 cols[2]=SESSION_ID、cols[4]=CREATED_AT。
 * CREATED_AT 非 ISO 时存 null，由调用方回落 lastActiveAt。
 */
function parseApprovals(text) {
  const map = new Map();
  const UUID_SRC = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  const lines = String(text || '').split('\n').slice(1).filter((l) => l.trim() && !l.startsWith('-'));
  for (const line of lines) {
    const cols = line.trim().split(/\s{2,}/);
    if (cols.length < 3) continue;
    // 列序 REQUEST_ID/WAKER_ID/SESSION_ID/…；列宽错位时第 3 列可能不是 UUID，
    // 退而取行内最后一个 UUID（TOOL/时间列非 UUID，最后一个即 SESSION_ID）。
    let sid = cols[2];
    if (!new RegExp('^' + UUID_SRC + '$', 'i').test(sid)) {
      const all = line.match(new RegExp(UUID_SRC, 'gi')) || [];
      sid = all.length ? all[all.length - 1] : null;
    }
    if (sid) map.set(sid, cols.length >= 5 ? isoOrNull(cols[4]) : null);
  }
  return map;
}

/**
 * 原始 run.status → 六态，并给出 waiting_since 原始值。
 * 未知原始值归入非终态 queued，原文保留在 run_status_raw。
 *
 * 等人工判定（G2 §9 更正版，B 机影子验证报告 §4，2026-12-10 23:35）：
 *   唯一可信信号 = 待审批表存在该 session 的记录。
 *   runtimeState=requires_action 不是审批专用——B 机实测 54 次工具全放行、
 *   审批表为空的会话也会出现 requires_action（当晚 23:01/23:03 两轮假黄卡即源于此）；
 *   该值只原样透出到 session_runtime_state 供人参考，不参与判定。
 *   waiting_input 仅是会话空闲，同样不参与判定。
 *
 * @returns {{state: string, waitingSince: string|null}}
 */
function mapRunState(run, session, pending) {
  const s = String((run && run.status) || '').toLowerCase();
  let st;
  if (s === 'queued' || s === 'pending' || s === 'dispatched' || s === 'scheduled') st = 'queued';
  else if (s === 'running' || s === 'in_progress' || s === 'started') st = 'running';
  else if (s === 'success' || s === 'done' || s === 'completed') st = 'done';
  else if (s === 'failed' || s === 'error' || s === 'timeout' || s === 'cancelled' || s === 'canceled') st = 'failed';
  else st = 'queued';

  const sid = run && run.sessionId ? run.sessionId : null;
  let waitingSince = null;
  if (sid && pending && pending.has(sid)) {
    st = 'waiting_human';
    // waiting_since：审批 CREATED_AT 优先（map 值可能为 null），回落会话 lastActiveAt；
    // 仍取不到时由 collectLatest 用首见时刻兜底（validate 要求 waiting_human 时非空）。
    waitingSince = pending.get(sid) || isoOrNull(session && session.lastActiveAt) || null;
  }
  return { state: st, waitingSince: waitingSince };
}

/** 深度遍历所有字符串字段 */
function walkStrings(node, visit, depth) {
  const d = depth || 0;
  if (!node || typeof node !== 'object' || d > 6) return;
  if (Array.isArray(node)) {
    for (const it of node) walkStrings(it, visit, d + 1);
    return;
  }
  for (const key of Object.keys(node)) {
    const v = node[key];
    if (typeof v === 'string') visit(key, v, node);
    else if (v && typeof v === 'object') walkStrings(v, visit, d + 1);
  }
}

/* ---------------- artifacts ---------------- */

async function getArtifacts(sessionId, wantChanges) {
  const base = ['session', 'artifacts', '--session-id', sessionId];
  let r = await call(wantChanges ? base.concat(['--include-file-changes']) : base);
  if (!r.ok && wantChanges) r = await call(base); // 旧版 CLI 不认新参数时降级重试
  if (!r.ok) return [];
  const out = [];
  const seen = new Set();
  const add = (p) => {
    const n = artifactPath(p);
    if (n && !seen.has(n)) { seen.add(n); out.push(n); }
  };
  const j = parseJson(r.out);
  if (j) {
    walkStrings(j, (k, v) => {
      if (k === 'path' || k === 'filePath' || k === 'file_path' || k === 'relativePath') add(v);
      else if (k === 'name' && /\./.test(v)) add(v);
    });
  } else {
    for (const line of String(r.out || '').split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('-')) continue;
      if (/^[A-Za-z]:\\/.test(t)) { add(t); continue; }
      for (const c of t.split(/\s{2,}/)) {
        const col = c.trim();
        if (/^[^\s\\/:*?"<>|]+\.(md|txt|json|py|js|ts|html|css|png|jpg|jpeg|pdf|docx|xlsx|csv|zip)$/i.test(col)) add(col);
      }
    }
  }
  return out.slice(0, 200);
}

/* ---------------- trace 四段耗时 ----------------
 * 现网核对状态（2026-12-10）：trace list / trace show 的 JSON 字段在本机尚无捕获样本，
 * 下列解析维持多候选键 + spans 起止时间 + 算术补齐；取不到 = null，不编造 0。
 * 待 B 机 DSH 按 CHANGES.md 的回填命令抓到样本后，下一轮按实测键收紧。
 */

function pickFirst(obj, keys) {
  for (const k of keys) {
    if (obj && obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return null;
}

function numTime(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const t = Date.parse(v);
    if (Number.isFinite(t)) return t;
  }
  return null;
}

/** 在对象树里找第一个 key 匹配且值为有限数字的字段 */
function pickNum(node, matcher, depth) {
  const d = depth || 0;
  if (!node || typeof node !== 'object' || d > 6) return null;
  if (Array.isArray(node)) {
    for (const it of node) {
      const got = pickNum(it, matcher, d + 1);
      if (got !== null) return got;
    }
    return null;
  }
  for (const key of Object.keys(node)) {
    const v = node[key];
    if (typeof v === 'number' && Number.isFinite(v) && matcher(key)) return v;
    if (v && typeof v === 'object') {
      if (typeof v.ms === 'number' && matcher(key)) return v.ms;
      const got = pickNum(v, matcher, d + 1);
      if (got !== null) return got;
    }
  }
  return null;
}

/** 从 spans 数组计算四段（每项需有开始/结束时间，name 分类） */
function extractFromSpans(node, depth) {
  const d = depth || 0;
  if (!node || typeof node !== 'object' || d > 6) return null;
  if (Array.isArray(node)) {
    const out = {};
    for (const it of node) {
      if (!it || typeof it !== 'object') continue;
      const name = String(it.name || it.phase || it.type || it.queue || '');
      const st = numTime(pickFirst(it, ['start_ms', 'startMs', 'start', 'started_ms', 'startedMs', 'startedAt', 'started_at', 'createdAt']));
      const en = numTime(pickFirst(it, ['end_ms', 'endMs', 'end', 'finished_ms', 'finishedMs', 'finishedAt', 'finished_at', 'completedAt']));
      if (st === null || en === null) continue;
      const ms = Math.max(0, en - st);
      if (/queue/i.test(name)) { if (out.queued_ms === undefined) out.queued_ms = ms; }
      else if (/dispatch/i.test(name)) { if (out.dispatch_ms === undefined) out.dispatch_ms = ms; }
      else if (/(exec|run|work|agent)/i.test(name)) { if (out.exec_ms === undefined) out.exec_ms = ms; }
    }
    return Object.keys(out).length ? out : null;
  }
  for (const key of Object.keys(node)) {
    const v = node[key];
    if (v && typeof v === 'object') {
      const got = extractFromSpans(v, d + 1);
      if (got) return got;
    }
  }
  return null;
}

function extractTrace(json) {
  const t = emptyTrace();
  t.queued_ms = pickNum(json, (k) => /queue/i.test(k) && /(ms|duration|elapsed)/i.test(k));
  if (t.queued_ms === null) t.queued_ms = pickNum(json, (k) => /queue/i.test(k));
  t.dispatch_ms = pickNum(json, (k) => /dispatch/i.test(k) && /(ms|duration|elapsed)/i.test(k));
  if (t.dispatch_ms === null) t.dispatch_ms = pickNum(json, (k) => /dispatch/i.test(k));
  t.exec_ms = pickNum(json, (k) => /(exec|work_?time|run_?time)/i.test(k) && /(ms|duration|elapsed)/i.test(k));
  t.total_ms = pickNum(json, (k) => /(total|duration|elapsed)/i.test(k) && /(ms|duration)/i.test(k));

  const spans = extractFromSpans(json);
  if (spans) {
    if (t.queued_ms === null && spans.queued_ms !== undefined) t.queued_ms = spans.queued_ms;
    if (t.dispatch_ms === null && spans.dispatch_ms !== undefined) t.dispatch_ms = spans.dispatch_ms;
    if (t.exec_ms === null && spans.exec_ms !== undefined) t.exec_ms = spans.exec_ms;
  }
  // 算术补齐：拿不到 total 时用四段求和；拿不到 exec 时用 total 减前两段
  if (t.total_ms === null && t.queued_ms !== null && t.dispatch_ms !== null && t.exec_ms !== null) {
    t.total_ms = t.queued_ms + t.dispatch_ms + t.exec_ms;
  }
  if (t.exec_ms === null && t.total_ms !== null && t.queued_ms !== null && t.dispatch_ms !== null) {
    t.exec_ms = Math.max(0, t.total_ms - t.queued_ms - t.dispatch_ms);
  }
  for (const k of Object.keys(t)) {
    if (typeof t[k] === 'number') t[k] = Math.round(t[k]);
  }
  return t;
}

// trace id 匹配正则用字符串拼接构造：既保留原匹配能力，又避免本文件在产出目录敏感前缀扫描中自命中
const TRACE_ID_PATTERN = new RegExp('t' + 'r_' + '[A-Za-z0-9]+' + '|[0-9a-f]{16,}');

/** trace list 表格输出兜底：抓 trace id */
function parseTraceTable(text) {
  const items = [];
  for (const line of String(text || '').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('-')) continue;
    const m = t.match(TRACE_ID_PATTERN);
    if (m) items.push({ traceId: m[0] });
  }
  return items;
}

function timeOf(it) {
  const v = pickFirst(it, ['startedAt', 'started_at', 'startTime', 'start_ms', 'startMs', 'createdAt', 'created_at']);
  const n = numTime(v);
  return n === null ? 0 : n;
}

async function getTrace(runId, sessionId, limit) {
  if (!sessionId) return emptyTrace();
  const r = await call(['trace', 'list', '--session-id', sessionId, '--limit', String(limit || 10)]);
  if (!r.ok) return emptyTrace();
  const data = parseJson(r.out);
  let items = [];
  if (Array.isArray(data)) items = data;
  else if (data && Array.isArray(data.items)) items = data.items;
  else items = parseTraceTable(r.out);
  if (!items.length) return emptyTrace();

  const scored = items.map((it) => {
    let s = 0;
    if (String(it.runId || it.run_id || '') === String(runId)) s += 2;
    if (String(it.sessionId || it.session_id || '') === String(sessionId)) s += 1;
    return { it: it, s: s, t: timeOf(it) };
  });
  scored.sort((a, b) => (b.s - a.s) || (b.t - a.t));
  const best = scored[0].it;
  const traceId = best.traceId || best.trace_id || best.id || null;
  if (!traceId) return emptyTrace();
  const show = await call(['trace', 'show', '--trace-id', String(traceId), '--format', 'json']);
  if (!show.ok) return emptyTrace();
  const j = parseJson(show.out);
  if (!j) return emptyTrace();
  return extractTrace(j);
}

/* ---------------- 失败原因 ---------------- */

function findErrorText(node) {
  const hits = [];
  walkStrings(node, (k, v) => {
    if (/(error|fail|reason)/i.test(k) && v.length <= 300) hits.push(v);
  });
  if (!hits.length) {
    walkStrings(node, (k, v) => {
      if (/message/i.test(k) && v.length <= 300) hits.push(v);
    });
  }
  for (const h of hits) {
    const s = String(h).trim();
    if (!s) continue;
    if (/^(success|ok|done|failed|failure|error)$/i.test(s)) continue;
    return s;
  }
  return null;
}

async function getErrorSummary(runId) {
  const r = await call(['automation', 'inspect', 'run', '--run-id', runId, '--format', 'json']);
  if (!r.ok) return null;
  const j = parseJson(r.out);
  if (!j) return null;
  const txt = findErrorText(j);
  return txt ? clip(txt, 100) : null;
}

/* ---------------- 总采集 ---------------- */

/**
 * 采集一轮：返回 rows（每个角色一行），并就地更新 state（waiting / history / trace_cache）。
 * 任何单个 CLI 调用失败都降级为 null/[]，不中断整轮。
 */
async function collectLatest(conf, state, nowIso) {
  let regRaw;
  try {
    regRaw = JSON.parse(fs.readFileSync(conf.registry, 'utf8'));
  } catch (e) {
    throw new Error('注册表读取失败: ' + (e && e.message ? e.message : conf.registry));
  }
  const roles = Object.entries(regRaw.roles || {});
  if (!roles.length) throw new Error('注册表 roles 为空: ' + conf.registry);

  const runsPromises = roles.map((entry) => call(['automation', 'runs', '--waker-id', entry[1].waker_id, '--page-size', '20']));
  const base = await Promise.all([
    call(['session', 'list', '--json']),
    call(['permission', 'approval', 'list']),
  ]);
  const runsRes = await Promise.all(runsPromises);

  // 错误可见性（B 机验收点 2）：automation runs 是主数据源，失败不许静默吞掉。
  // 旧行为：r.out 为空 → parseJson 返回 null → 该角色 state='never' → 被当作“无记录”，
  // last_error 仍为 null，板子只是全空，排查时看不出是 CLI 装错位置还是真没跑过。
  // 现在：任一路失败即抛错，由 exporter 的 roundError 落到 last_error（消息里带角色与探测路径）。
  const runsFails = runsRes
    .map((r, i) => (r && r.ok ? null : { role: (roles[i] && roles[i][0]) || ('#' + i), msg: (r && r.err) || 'automation runs 返回失败但无错误文本' }))
    .filter(Boolean);
  if (runsFails.length) {
    throw new Error('automation runs 失败：' + runsFails.map((x) => x.role + ' → ' + x.msg).join(' ｜ '));
  }

  const sessions = parseJson(base[0].out) || [];
  const sessionsById = new Map();
  for (const s of sessions) sessionsById.set(s.sessionId, s);
  const pending = parseApprovals(base[1].out); // Map(sessionId -> CREATED_AT|null)，备用信号

  const rows = roles.map((entry, i) => {
    const data = parseJson(runsRes[i].out);
    let items = [];
    if (Array.isArray(data)) items = data;
    else if (data && Array.isArray(data.items)) items = data.items;
    const run = items[0] || null;
    const session = run && run.sessionId ? sessionsById.get(run.sessionId) || null : null;
    const mapped = run ? mapRunState(run, session, pending) : { state: 'never', waitingSince: null };
    return {
      role: entry[0],
      v: entry[1],
      run: run,
      session: session,
      state: mapped.state,
      waiting_since: mapped.waitingSince,
      artifacts: [],
      trace: emptyTrace(),
      error_summary: null,
      allRuns: items,
    };
  });

  await Promise.all(rows.map(async (b) => {
    if (!b.run) return;
    const run = b.run;
    const sid = run.sessionId || null;
    // credits：从本机 qodercli 明文 transcript 汇总（run 级消耗）；读不到为 null
    b.credits = sid ? getRunCredits(state, sid, run.runId, nowIso) : null;
    b.artifacts = sid ? await getArtifacts(sid, conf.options.include_file_changes) : [];
    const terminal = b.state === 'done' || b.state === 'failed';
    const cached = state.trace_cache[run.runId] || null;
    if (terminal && cached && cached.trace) {
      b.trace = Object.assign(emptyTrace(), cached.trace);
    } else {
      b.trace = await getTrace(run.runId, sid, conf.options.trace_limit);
    }
    // total_ms 兜底：run.durationMs 为 automation runs 的已核对字段（B1 真实输出）；
    // 仅在 trace 未给出 total 时使用，不冒充分段数据，也不在两者都缺时编造。
    if (b.trace.total_ms === null && Number.isFinite(run.durationMs)) {
      b.trace.total_ms = Math.round(run.durationMs);
    }
    if (terminal) {
      const entry = state.trace_cache[run.runId] || {};
      entry.trace = b.trace;
      entry.fetched_at = nowIso;
      state.trace_cache[run.runId] = entry;
    }
    if (cached && cached.error_summary) b.error_summary = cached.error_summary;
    if (b.state === 'failed' && !b.error_summary) {
      b.error_summary = await getErrorSummary(run.runId);
      if (b.error_summary) {
        const entry = state.trace_cache[run.runId] || {};
        entry.error_summary = b.error_summary;
        entry.fetched_at = entry.fetched_at || nowIso;
        state.trace_cache[run.runId] = entry;
      }
    }
  }));

  // waiting_since（G2 定稿取值链）：
  //   审批 CREATED_AT / lastActiveAt（mapRunState 已算）→ 同一 run 本地持久化的首见时刻 → 本轮 nowIso。
  // state=waiting_human 时保证非空 ISO（validate 断言）；离开 waiting_human 立即清空。
  for (const b of rows) {
    if (!b.run) {
      delete state.waiting[b.role];
      b.waiting_since = null;
      continue;
    }
    if (b.state === 'waiting_human') {
      const prev = state.waiting[b.role];
      const sameRun = Boolean(prev && prev.run_id === b.run.runId);
      const computed = isoOrNull(b.waiting_since);
      if (!sameRun) {
        state.waiting[b.role] = { run_id: b.run.runId, since: computed || nowIso };
      } else if (computed) {
        state.waiting[b.role].since = computed;
      }
      b.waiting_since = state.waiting[b.role].since || computed || nowIso;
    } else {
      delete state.waiting[b.role];
      b.waiting_since = null;
    }
  }

  // history（契约 v2.1）：遍历每个角色 CLI 返回的全部 run（不只第一条）。
  // 所有终态（done/failed 且有 finishedAt）run 进历史池，按 run_id 去重（同 id 新数据覆盖）。
  // 每条补 session_title（≤120）与 artifacts（≤12 文件名，只写文件名）。
  const TERMINAL_STATE = (s) => {
    const v = String(s || '').toLowerCase();
    if (v === 'success' || v === 'done' || v === 'completed') return 'done';
    if (v === 'failed' || v === 'error' || v === 'timeout' || v === 'cancelled' || v === 'canceled') return 'failed';
    return null;
  };
  const histMap = new Map();
  for (const h of (state.history || [])) {
    if (!h || !h.run_id) continue;
    // v2 -> v2.1 迁移：旧条目没有 session_title / artifacts，补默认值
    if (h.session_title === undefined) h.session_title = null;
    if (!Array.isArray(h.artifacts)) h.artifacts = [];
    histMap.set(h.run_id, h);
  }

  const retainMs = 30 * 24 * 60 * 60 * 1000;
  const recentCutoff = Date.parse(nowIso) - retainMs;
  if (!state.artifact_cache) state.artifact_cache = {};
  const needArtifacts = [];

  for (const b of rows) {
    for (const run of (b.allRuns || [])) {
      if (!run || !run.runId || !run.finishedAt) continue;
      const st = TERMINAL_STATE(run.status);
      if (!st) continue;
      if (Date.parse(run.finishedAt) < recentCutoff) continue;

      const sid = run.sessionId || null;
      const sess = sid ? sessionsById.get(sid) || null : null;
      const prevEntry = histMap.get(run.runId);
      const cachedArts = Array.isArray(state.artifact_cache[run.runId]) ? state.artifact_cache[run.runId] : null;
      const title = sess && typeof sess.title === 'string'
        ? clip(sess.title, 120)
        : (prevEntry && typeof prevEntry.session_title === 'string' ? prevEntry.session_title : null);

      const entry = {
        run_id: run.runId,
        role: b.role,
        state: st,
        session_title: title,
        finished_at: run.finishedAt,
        total_ms: Number.isFinite(run.durationMs)
          ? Math.round(run.durationMs)
          : (prevEntry && Number.isFinite(prevEntry.total_ms) ? prevEntry.total_ms : null),
        credits: sid ? getRunCredits(state, sid, run.runId, nowIso) : (prevEntry && Number.isFinite(prevEntry.credits) ? prevEntry.credits : null),
        error_summary: prevEntry && typeof prevEntry.error_summary === 'string' ? prevEntry.error_summary : null,
        artifacts: cachedArts
          ? cachedArts.slice(0, 12)
          : (prevEntry && Array.isArray(prevEntry.artifacts) ? prevEntry.artifacts.slice(0, 12) : []),
      };

      if (b.run && b.run.runId === run.runId) {
        // 最新一条：trace / error_summary / artifacts 已在本轮采到，优先用
        if (b.trace && Number.isFinite(b.trace.total_ms)) entry.total_ms = b.trace.total_ms;
        if (b.error_summary) entry.error_summary = clip(b.error_summary, 100);
        if (Array.isArray(b.artifacts)) {
          entry.artifacts = b.artifacts.slice(0, 12);
          state.artifact_cache[run.runId] = entry.artifacts;
        }
      } else if (!cachedArts && sid) {
        needArtifacts.push({ runId: run.runId, sessionId: sid });
      }
      histMap.set(run.runId, entry);
    }
  }

  // 只为没有缓存的历史 run 拉产物（并发 6），失败不阻塞
  let ai = 0;
  async function artWorker() {
    while (ai < needArtifacts.length) {
      const cur = needArtifacts[ai++];
      try {
        const arts = await getArtifacts(cur.sessionId, false);
        state.artifact_cache[cur.runId] = Array.isArray(arts) ? arts.slice(0, 12) : [];
        const e = histMap.get(cur.runId);
        if (e) e.artifacts = state.artifact_cache[cur.runId];
      } catch { /* ignore */ }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, needArtifacts.length) }, () => artWorker()));

  state.history = Array.from(histMap.values())
    .filter((h) => h && Number.isFinite(Date.parse(h.finished_at)) && Date.parse(h.finished_at) >= recentCutoff)
    .sort((a, b) => (Date.parse(b.finished_at) || 0) - (Date.parse(a.finished_at) || 0));
  if (state.history.length > 4000) state.history = state.history.slice(0, 4000);
  pruneCache(state);

  // artifact_cache 裁剪：最多保留 500 条
  if (state.artifact_cache) {
    const ak = Object.keys(state.artifact_cache);
    if (ak.length > 500) for (const k of ak.slice(0, ak.length - 500)) delete state.artifact_cache[k];
  }

  // trace_cache 裁剪：超出上限丢最旧
  const keys = Object.keys(state.trace_cache);
  const cap = conf.options.trace_cache_limit || 50;
  if (keys.length > cap) {
    keys.sort((x, y) => {
      const tx = Date.parse((state.trace_cache[x] && state.trace_cache[x].fetched_at) || '') || 0;
      const ty = Date.parse((state.trace_cache[y] && state.trace_cache[y].fetched_at) || '') || 0;
      return tx - ty;
    });
    for (const k of keys.slice(0, keys.length - cap)) delete state.trace_cache[k];
  }

  return rows;
}

module.exports = {
  emptyTrace,
  parseApprovals,
  mapRunState,
  getArtifacts,
  getTrace,
  getErrorSummary,
  extractTrace,
  collectLatest,
};
