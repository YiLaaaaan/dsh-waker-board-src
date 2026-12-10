// 契约解析 + 展示态计算 + 派单日志对齐。纯函数，无 IO。
export const STATES = ['queued','running','waiting_human','done','failed','unknown'];

export function validate(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object') return ['顶层不是对象'];
  if (typeof raw.generated_at !== 'string') errors.push('缺 generated_at');
  if (!Array.isArray(raw.wakers)) errors.push('缺 wakers[]');
  else raw.wakers.forEach((w, i) => {
    if (!w.role) errors.push('wakers[' + i + '] 缺 role');
    if (w.latest && !STATES.includes(w.latest.state)) errors.push('wakers[' + i + '].latest.state 非法: ' + w.latest.state);
  });
  return errors;
}

// now/heartbeatMs: ISO 时间字符串 + 阈值 → 展示态
export function decorate(raw, { now = Date.now(), heartbeatMs = 3 * 60 * 1000, runningStaleMs = 30 * 60 * 1000 } = {}) {
  const genT = Date.parse(raw.generated_at);
  const exporterOnline = Number.isFinite(genT) && (now - genT) <= heartbeatMs;
  return {
    exporter_online: exporterOnline,
    exporter_age_s: Number.isFinite(genT) ? Math.round((now - genT) / 1000) : null,
    wakers: (raw.wakers || []).map(w => {
      const l = w.latest || {};
      let display = !w.latest ? 'never' : exporterOnline ? (l.state || 'unknown') : 'exporter_offline';
      const flags = [];
      if (l.state === 'waiting_human') flags.push('need_you');           // A4 高亮
      if (l.state === 'running' && Number.isFinite(Date.parse(l.started_at)) && now - Date.parse(l.started_at) > runningStaleMs) flags.push('running_long');
      return { role: w.role, waker_id: w.waker_id, automation_id: w.automation_id,
               state: w.latest ? (l.state || 'unknown') : 'never', display, flags,
               run_status_raw: l.run_status_raw || null, session_runtime_state: l.session_runtime_state || null,
               session_id: l.session_id || null, summary_note: l.summary_note || null, duration_ms: l.duration_ms ?? null,
               started_at: l.started_at || null, finished_at: l.finished_at || null,
               summary: l.summary || null, credits: l.credits ?? null, artifacts: l.artifacts || null,
               session_title: l.session_title || null, run_id: l.run_id || null };
    }),
  };
}

// dispatch-log.jsonl 文本 + 看板状态 → 对齐视图（A2）：按 role 取最近一次派单
export function joinDispatch(logText, decorated) {
  const latestByRole = {};
  for (const line of (logText || '').split('\n')) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line);
      if (e.role) latestByRole[e.role] = e; // jsonl 追加序，后者为新
    } catch {}
  }
  return decorated.wakers.map(w => {
    const d = latestByRole[w.role] || null;
    let inv = null;
    if (d) { try { inv = JSON.parse(d.res || '{}').invocation_id || null; } catch {} }
    return { ...w,
      dispatch: d ? { at: d.at || d.timestamp || null, invocation_id: d.invocation_id || inv, session_key: d.key || d.wakeSessionUniqueId || null } : null };
  });
}
