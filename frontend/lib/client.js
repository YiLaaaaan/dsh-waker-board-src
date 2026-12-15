window.__ModuleLoader__.load({id:"dsh-waker-board",factory:function(require){
var module = { exports: {} };
var exports = module.exports;
Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
var react = require('react');
var useState = react.useState;
var useEffect = react.useEffect;
var useCallback = react.useCallback;
var h = react.createElement;

var API_BASE = 'api/waker-board/';

var ROLE_LABELS = { product: '产品顾问', frontend: '前端', backend: '后端', qa: '测试' };

// 契约 v2 六态冻结（queued/running/waiting_human/done/failed/never）；
// unknown 为 v1 遗留读入容忍，exporter_offline 为心跳 >90s 的展示态。
var STATE_META = {
  queued: { color: '#9ca3af', label: '排队中' },
  running: { color: '#3b82f6', label: '运行中' },
  waiting_human: { color: '#eab308', label: '等你确认' },
  done: { color: '#22c55e', label: '已完成' },
  failed: { color: '#ef4444', label: '失败' },
  never: { color: '#4b5563', label: '无记录' },
  unknown: { color: '#9ca3af', label: '未知' },
  exporter_offline: { color: '#4b5563', label: '陈旧 · 导出器离线' }
};

var CARD = { border: '1px solid rgba(128,128,128,0.28)', borderRadius: 8, padding: '8px 10px' };
var MUTED = { color: 'rgba(128,128,128,0.85)', fontSize: 12 };
var INPUT = { width: '100%', boxSizing: 'border-box', padding: '6px 8px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', fontSize: 13, fontFamily: 'inherit' };
var INPUT_MONO = Object.assign({}, INPUT, { fontFamily: 'monospace' });
var BTN_PRIMARY = { padding: '5px 16px', borderRadius: 6, border: 'none', background: '#3b82f6', color: '#fff', cursor: 'pointer', fontSize: 13 };
var BTN_SECONDARY = { padding: '5px 16px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 13 };
var BTN_SMALL = { padding: '3px 12px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 13 };

// 历史列表：面板底部常被视口裁掉，改为列表区自身滚动，避免'看不到下面'
var HISTORY_SCROLL = { maxHeight: 380, overflowY: 'auto', overscrollBehavior: 'contain', display: 'flex', flexDirection: 'column', gap: 2, paddingRight: 6, paddingTop: 6, borderTop: '1px solid rgba(128,128,128,0.18)' };

var STEP_LABELS = ['形态', '通道', '凭据 / 路径', '产出目录', '完成校验'];

// 形态三档：只决定默认通道，之后仍可改。
var FORM_OPTIONS = [
  { id: 'single', label: '单机', desc: '本机同时跑导出器与看板：local-file 通道读本地 status.json' },
  { id: 'dual', label: '双机', desc: 'B 机导出器写远端仓，本机经 github / gitee 通道读取' },
  { id: 'custom', label: '自定义', desc: '手动组合通道与参数' }
];

var CHANNEL_OPTIONS = [
  { id: 'github', label: 'GitHub', desc: 'Contents API：owner / repo / path + 凭据文件路径' },
  { id: 'gitee', label: 'Gitee', desc: 'api.gitee.com v5 contents（适配器已写，未实测 · TODO-冒烟）' },
  { id: 'local-file', label: '本地文件', desc: '直接读本机 status.json 绝对路径，无需凭据' }
];

function channelLabel(id) {
  for (var i = 0; i < CHANNEL_OPTIONS.length; i++) {
    if (CHANNEL_OPTIONS[i].id === id) return CHANNEL_OPTIONS[i].label;
  }
  return id || '?';
}

function fmtTime(iso) {
  if (!iso) return '-';
  var d = new Date(iso);
  return isNaN(d.getTime()) ? String(iso) : d.toLocaleTimeString();
}

function fmtDuration(ms) {
  if (ms == null || ms < 0 || !isFinite(ms)) return '';
  if (ms < 60000) return Math.round(ms / 1000) + 's';
  return Math.floor(ms / 60000) + 'm' + Math.round((ms % 60000) / 1000) + 's';
}

function elapsedMin(iso) {
  if (!iso) return null;
  var t = new Date(iso).getTime();
  if (isNaN(t)) return null;
  return Math.max(0, Math.round((Date.now() - t) / 60000));
}

// 读取 waker 行字段：v2 契约输出为平铺对象，直接取平铺键；
// latest 回退仅为兼容宿主旧快照（v1 嵌套形状），不作为契约形状使用。
function pick(w, key) {
  if (w[key] != null) return w[key];
  if (w.latest && w.latest[key] != null) return w.latest[key];
  return null;
}

function CopyButton(props) {
  var st = useState('');
  var status = st[0];
  var setStatus = st[1];
  function doCopy() {
    var text = props.text || '';
    var p;
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      p = navigator.clipboard.writeText(text);
    } else {
      p = new Promise(function (resolve, reject) {
        try {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          var ok = document.execCommand('copy');
          document.body.removeChild(ta);
          if (ok) resolve(); else reject(new Error('execCommand copy failed'));
        } catch (e) { reject(e); }
      });
    }
    p.then(function () {
      setStatus('ok');
      setTimeout(function () { setStatus(''); }, 1500);
    }).catch(function () {
      setStatus('err');
      setTimeout(function () { setStatus(''); }, 2000);
    });
  }
  var label = status === 'ok' ? '✓ 已复制' : status === 'err' ? '复制失败' : (props.label || '复制');
  return h('button', {
    onClick: doCopy,
    style: { padding: '3px 10px', borderRadius: 6, border: '1px solid rgba(234,179,8,0.65)', background: 'rgba(234,179,8,0.12)', color: '#eab308', cursor: 'pointer', fontSize: 12, flex: '0 0 auto' }
  }, label);
}

// trace 三段耗时条：排队（灰）/ 派发（蓝）/ 执行（绿），按毫秒比例堆叠。
function TraceBar(props) {
  var t = props.trace;
  if (!t) return null;
  var q = Math.max(0, t.queued_ms || 0);
  var d = Math.max(0, t.dispatch_ms || 0);
  var e = Math.max(0, t.exec_ms || 0);
  var sum = q + d + e;
  var total = t.total_ms != null ? t.total_ms : sum;
  if (sum <= 0 && !total) return null;
  var segs = [];
  if (q > 0) segs.push(h('div', { key: 'q', title: '排队 ' + fmtDuration(q), style: { flex: String(q), background: '#6b7280', minWidth: 3 } }));
  if (d > 0) segs.push(h('div', { key: 'd', title: '派发 ' + fmtDuration(d), style: { flex: String(d), background: '#3b82f6', minWidth: 3 } }));
  if (e > 0) segs.push(h('div', { key: 'e', title: '执行 ' + fmtDuration(e), style: { flex: String(e), background: '#22c55e', minWidth: 3 } }));
  return h('div', { style: { marginTop: 4 } },
    h('div', { style: { display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', background: 'rgba(128,128,128,0.15)' } }, segs),
    h('div', { style: Object.assign({}, MUTED, { display: 'flex', gap: 10, marginTop: 2, flexWrap: 'wrap' }) },
      h('span', null, '排队 ' + fmtDuration(q)),
      h('span', null, '派发 ' + fmtDuration(d)),
      h('span', null, '执行 ' + fmtDuration(e)),
      h('span', { style: { marginLeft: 'auto' } }, '总耗时 ' + fmtDuration(total))
    )
  );
}

// history 最近 10 条折叠列表（宿主已截取 done|failed 并按 finished_at 倒序）。
function HistoryList(props) {
  var st = useState(false);
  var open = st[0];
  var setOpen = st[1];
  var items = props.items || [];
  if (!items.length) return null;
  var rows = items.map(function (e, i) {
    var meta = STATE_META[e.state] || STATE_META.unknown;
    return h('div', { key: (e.run_id || 'h') + '-' + i, style: { display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 12, flexWrap: 'wrap' } },
      h('span', { style: { width: 8, height: 8, borderRadius: 4, background: meta.color, flex: '0 0 auto' } }),
      h('span', { style: { flex: '0 0 auto' } }, ROLE_LABELS[e.role] || e.role || '?'),
      h('span', { style: { color: meta.color, flex: '0 0 auto' } }, e.state === 'done' ? '完成' : '失败'),
      h('span', { style: MUTED }, fmtTime(e.finished_at)),
      e.total_ms != null ? h('span', { style: MUTED }, '历时 ' + fmtDuration(e.total_ms)) : null,
      e.error_summary ? h('span', { style: { color: '#f87171', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 260 } }, e.error_summary) : null
    );
  });
  return h('div', { style: CARD },
    h('button', {
      onClick: function () { setOpen(!open); },
      style: { background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, fontSize: 13, width: '100%', textAlign: 'left' }
    }, (open ? '▾' : '▸') + ' 最近记录（' + items.length + ' 条，含失败）'),
    open ? h('div', { style: { marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 } }, rows) : null
  );
}

// ---------- v2.1 历史面板：30 天窗口 / 角色 / 关键字 / 明细展开 ----------
// 数据源：GET api/waker-board/history?range=&role=&q=（宿主合并 status.json 内 history 与按月分片）。
var HISTORY_RANGES = [
  { id: 'today', label: '今天' },
  { id: '7d', label: '7 天' },
  { id: '30d', label: '30 天' }
];

function HistoryRow(props) {
  var e = props.e;
  var open = props.open;
  var onToggle = props.onToggle;
  var meta = STATE_META[e.state] || STATE_META.unknown;
  var title = e.session_title || e.run_id || '(无标题)';
  var arts = e.artifacts && e.artifacts.length ? e.artifacts : [];
  return h('div', { style: { borderBottom: '1px solid rgba(128,128,128,0.18)', padding: '4px 0' } },
    h('div', {
      style: { display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 12, flexWrap: 'wrap', cursor: 'pointer' },
      onClick: onToggle
    },
      h('span', { style: { width: 8, height: 8, borderRadius: 4, background: meta.color, flex: '0 0 auto' } }),
      h('span', { style: { flex: '0 0 auto', color: MUTED.color } }, fmtTime(e.finished_at)),
      h('span', { style: { flex: '0 0 auto' } }, ROLE_LABELS[e.role] || e.role || '?'),
      h('span', { style: { color: meta.color, flex: '0 0 auto' } }, e.state === 'done' ? '完成' : '失败'),
      h('span', { style: { flex: '1 1 160px', minWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, title),
      e.total_ms != null ? h('span', { style: MUTED }, fmtDuration(e.total_ms)) : null,
      arts.length ? h('span', { style: MUTED }, '产物 ' + arts.length) : null,
      h('span', { style: MUTED }, open ? '▾' : '▸')
    ),
    open ? h('div', { style: { marginTop: 4, paddingLeft: 16, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 3 } },
      h('div', { style: MUTED }, 'run_id: ' + (e.run_id || '-')),
      arts.length ? h('div', { style: MUTED }, '产物: ' + arts.join('、')) : null,
      e.error_summary ? h('div', { style: { color: '#f87171', whiteSpace: 'pre-wrap', wordBreak: 'break-all' } }, e.error_summary) : null
    ) : null
  );
}

function HistoryPanel(props) {
  var stOpen = useState(false); var open = stOpen[0]; var setOpen = stOpen[1];
  var stRange = useState(props && props.range ? props.range : '30d'); var range = stRange[0]; var setRange = stRange[1];
  var stRole = useState(''); var role = stRole[0]; var setRole = stRole[1];
  var stQ = useState(''); var q = stQ[0]; var setQ = stQ[1];
  var stData = useState(null); var data = stData[0]; var setData = stData[1];
  var stLoad = useState(false); var loading = stLoad[0]; var setLoading = stLoad[1];
  var stErr = useState(null); var error = stErr[0]; var setErr = stErr[1];
  var stExp = useState(null); var exp = stExp[0]; var setExp = stExp[1];

  var load = useCallback(function (r, ro, kw) {
    setLoading(true);
    setErr(null);
    fetch(API_BASE + 'history?range=' + encodeURIComponent(r) + '&role=' + encodeURIComponent(ro) + '&q=' + encodeURIComponent(kw), { cache: 'no-store' })
      .then(function (res) { return res.json(); })
      .then(function (v) { setData(v); setLoading(false); })
      .catch(function (e) { setErr(String((e && e.message) || e)); setLoading(false); });
  }, []);

  useEffect(function () {
    if (!open) return;
    var h = setTimeout(function () { load(range, role, q); }, 250);
    return function () { clearTimeout(h); };
  }, [open, range, role, q, load]);

  var items = (data && data.items) || [];
  var summary = (data && data.summary) || { total: 0, by_state: {} };
  var slices = (data && data.slices) || { loaded: [], missing: [] };
  var doneN = summary.by_state.done || 0;
  var failN = summary.by_state.failed || 0;

  var rangeButtons = HISTORY_RANGES.map(function (r) {
    var active = r.id === range;
    return h('button', {
      key: r.id,
      style: Object.assign({}, BTN_SMALL, active ? { background: '#3b82f6', color: '#fff', border: 'none' } : null),
      onClick: function () { setRange(r.id); }
    }, r.label);
  });

  var roleSel = h('select', {
    value: role,
    style: { padding: '4px 6px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', fontSize: 12 },
    onChange: function (ev) { setRole(ev.target.value); }
  },
    h('option', { value: '' }, '全部角色'),
    h('option', { value: 'product' }, '产品顾问'),
    h('option', { value: 'frontend' }, '前端'),
    h('option', { value: 'backend' }, '后端'),
    h('option', { value: 'qa' }, '测试')
  );

  var rows = items.map(function (e) {
    var key = e.run_id || (e.role + '@' + e.finished_at);
    return h(HistoryRow, { key: key, e: e, open: exp === key, onToggle: function () { setExp(exp === key ? null : key); } });
  });

  return h('div', { style: CARD },
    h('button', {
      onClick: function () { setOpen(!open); },
      style: { background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, fontSize: 13, width: '100%', textAlign: 'left' }
    }, (open ? '▾' : '▸') + ' 历史记录' + (data ? '（' + summary.total + ' 条 · 完成 ' + doneN + ' / 失败 ' + failN + '）' : '')),
    open ? h('div', { style: { marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 } },
      h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } },
        rangeButtons,
        roleSel,
        h('input', {
          value: q,
          placeholder: '搜标题 / 产物 / run_id',
          style: Object.assign({}, INPUT, { flex: '1 1 160px', width: 'auto', fontSize: 12 }),
          onChange: function (ev) { setQ(ev.target.value); }
        }),
        h('button', { style: BTN_SMALL, onClick: function () { load(range, role, q); } }, loading ? '加载中…' : '刷新'),
        data ? h('span', { style: Object.assign({}, MUTED, { fontSize: 11 }) }, items.length + ' 条') : null
      ),
      error ? h('div', { style: { color: '#f87171', fontSize: 12 } }, '加载失败: ' + error) : null,
      data && data.ok === false ? h('div', { style: { color: '#f87171', fontSize: 12 } }, '取数失败: ' + (data.error || '-')) : null,
      data && slices.missing && slices.missing.length ? h('div', { style: Object.assign({}, MUTED, { fontSize: 11 }) }, '分片缺失: ' + slices.missing.join('；')) : null,
      data && slices.loaded && slices.loaded.length ? h('div', { style: Object.assign({}, MUTED, { fontSize: 11 }) }, '已加载分片: ' + slices.loaded.join('、')) : null,
      !loading && !items.length ? h('div', { style: MUTED }, data ? '这个范围内没有记录' : '展开后自动加载') : null,
      rows.length ? h('div', { style: HISTORY_SCROLL }, rows) : null
    ) : null
  );
}

function WakerCard(w) {
  var stateKey = w.display || w.state || 'unknown';
  var meta = STATE_META[stateKey] || STATE_META.unknown;
  var offline = stateKey === 'exporter_offline';
  var needYou = w.flags && w.flags.indexOf('need_you') >= 0;
  var longRunning = w.flags && w.flags.indexOf('running_long') >= 0;
  var border = needYou || longRunning ? '1px solid rgba(234,179,8,0.65)' : CARD.border;
  var startedAt = pick(w, 'started_at');
  var finishedAt = pick(w, 'finished_at');
  var dur = pick(w, 'duration_ms') || (startedAt && finishedAt ? new Date(finishedAt) - new Date(startedAt) : null);
  var arts = pick(w, 'artifacts');
  var artText = null;
  if (Array.isArray(arts) && arts.length) artText = arts.map(function (a) { return a && a.path ? a.path : String(a); }).join('  ');
  else if (typeof arts === 'string' && arts) artText = arts;
  var sessionTitle = pick(w, 'session_title');
  var summary = pick(w, 'summary');
  var runState = w.state;
  // G2 探针实验结论（B 机 2026-12-10）：被拒绝的 run 终态同样是 success，
  // 且无产物、无摘要——纯绿"已完成"会误导，降级为灰色"完成（无产物）"。
  var noOutput = runState === 'done' && !artText && !summary;
  var shownMeta = noOutput ? { color: '#9ca3af', label: '完成（无产物）' } : meta;
  var elapsed = runState === 'running' ? elapsedMin(startedAt) : null;
  return h('div', { key: w.role || 'waker', style: Object.assign({}, CARD, { border: border, opacity: offline || runState === 'never' ? 0.5 : 1 }) },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
      h('span', { style: { width: 10, height: 10, borderRadius: 5, background: shownMeta.color, display: 'inline-block', flex: '0 0 auto' } }),
      h('b', null, ROLE_LABELS[w.role] || w.role),
      h('span', { style: { color: shownMeta.color, fontSize: 13 } }, shownMeta.label),
      dur ? h('span', { style: MUTED }, '历时 ' + fmtDuration(dur)) : null,
      w.dispatch && w.dispatch.session_key ? h('span', { style: Object.assign({}, MUTED, { marginLeft: 'auto', fontFamily: 'monospace' }) }, w.dispatch.session_key) : null
    ),
    sessionTitle ? h('div', { style: Object.assign({}, MUTED, { marginTop: 3 }) }, sessionTitle) : null,
    needYou ? h('div', { style: { marginTop: 6, background: 'rgba(234,179,8,0.10)', border: '1px solid rgba(234,179,8,0.45)', borderRadius: 6, padding: '6px 8px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
      h('span', { style: { color: '#eab308', fontSize: 13 } }, w.waiting_min != null ? '已等待 ' + w.waiting_min + ' 分钟' : '等待人工确认中'),
      h(CopyButton, { text: w.urge_text || ('请尽快确认 ' + (ROLE_LABELS[w.role] || w.role) + ' 的待办。'), label: '复制催办文案' })
    ) : null,
    w.error_summary ? h('div', { style: { marginTop: 4, color: '#f87171', fontSize: 12, wordBreak: 'break-word' } }, '错误：' + w.error_summary) : null,
    h(TraceBar, { trace: w.trace }),
    startedAt ? h('div', { style: Object.assign({}, MUTED, { marginTop: 2 }) },
      fmtTime(startedAt) + ' → ' + (finishedAt ? fmtTime(finishedAt) : '进行中' + (elapsed !== null ? ' (' + elapsed + ' 分钟)' : ''))
    ) : null,
    w.dispatch && w.dispatch.invocation_id ? h('div', { style: Object.assign({}, MUTED, { fontFamily: 'monospace', marginTop: 2 }) },
      'inv ' + String(w.dispatch.invocation_id).slice(0, 8) + (w.dispatch.at ? '  派单 ' + fmtTime(w.dispatch.at) : '')
    ) : null,
    artText ? h('div', { style: Object.assign({}, MUTED, { marginTop: 2, wordBreak: 'break-all' }) }, '产物: ' + artText) : null,
    runState !== 'never' && !summary && !offline ? h('div', { style: Object.assign({}, MUTED, { marginTop: 2 }) }, '摘要: B机不可提供') : null
  );
}

// 首绑向导：config 缺失或 incomplete 时展示；第 ⑤ 步「完成并校验」存配置 + 跑一次取数校验。
// 第 ③ 步展示宿主生成的写配置口令（X-Waker-Board-Token），提交 config 时随请求头携带。
function Wizard(props) {
  var init = props.initial || {};
  var s1 = useState(1);
  var step = s1[0];
  var setStep = s1[1];
  var s2 = useState({
    form: init.form || 'dual',
    channel: init.channel || 'github',
    owner: init.owner || '',
    repo: init.repo || '',
    path: init.path || 'status.json',
    ref: init.ref || 'main',
    tokenFile: init.tokenFile || '',
    filePath: init.filePath || '',
    outputDir: init.outputDir || ''
  });
  var form = s2[0];
  var setForm = s2[1];
  var s3 = useState(null);
  var result = s3[0];
  var setResult = s3[1];
  var s4 = useState(false);
  var busy = s4[0];
  var setBusy = s4[1];

  function set(key, value) {
    var next = Object.assign({}, form);
    next[key] = value;
    setForm(next);
  }

  function stepValid(s) {
    if (s === 2) {
      if (form.channel === 'local-file') return true;
      return form.owner.trim().length > 0 && form.repo.trim().length > 0 && (form.path || '').trim().length > 0;
    }
    if (s === 3) {
      if (form.channel === 'local-file') return form.filePath.trim().length > 0;
      return form.tokenFile.trim().length > 0;
    }
    return true;
  }

  function saveAndVerify() {
    setBusy(true);
    setResult(null);
    var payload = {
      channel: form.channel,
      owner: form.owner.trim(),
      repo: form.repo.trim(),
      path: (form.path || 'status.json').trim(),
      ref: (form.ref || 'main').trim(),
      tokenFile: form.tokenFile.trim(),
      filePath: form.filePath.trim(),
      outputDir: form.outputDir.trim(),
      form: form.form,
      pollMs: 30000
    };
    fetch(API_BASE + 'config', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-waker-board-token': init.token || '' },
      body: JSON.stringify(payload)
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error || '保存配置失败');
        return fetch(API_BASE + 'verify', { method: 'POST' }).then(function (r) { return r.json(); });
      })
      .then(function (v) {
        setResult(v);
        if (v.ok && props.onDone) props.onDone();
      })
      .catch(function (e) {
        setResult({ ok: false, errors: [String((e && e.message) || e)] });
      })
      .finally(function () { setBusy(false); });
  }

  function textInput(value, onChange, placeholder, mono) {
    return h('input', {
      value: value || '',
      placeholder: placeholder || '',
      onChange: function (e) { onChange(e.target.value); },
      style: mono ? INPUT_MONO : INPUT
    });
  }

  function field(labelText, inputEl, hint) {
    return h('label', { style: { display: 'block', marginTop: 8 } },
      h('div', { style: { fontSize: 13, marginBottom: 3 } }, labelText),
      inputEl,
      hint ? h('div', { style: MUTED }, hint) : null
    );
  }

  function optionCard(opt, selected, onClick) {
    return h('div', {
      key: opt.id,
      onClick: onClick,
      style: { cursor: 'pointer', border: selected ? '2px solid #3b82f6' : '1px solid rgba(128,128,128,0.3)', borderRadius: 8, padding: '8px 10px', marginTop: 6, background: selected ? 'rgba(59,130,246,0.08)' : 'transparent' }
    },
      h('div', { style: { fontWeight: 600, fontSize: 13 } }, opt.label),
      h('div', { style: MUTED }, opt.desc)
    );
  }

  var dots = h('div', { style: { display: 'flex', gap: 10, margin: '12px 0', flexWrap: 'wrap' } },
    STEP_LABELS.map(function (lab, i) {
      var n = i + 1;
      var active = n === step;
      var done = n < step;
      return h('div', { key: lab, style: { display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, opacity: active || done ? 1 : 0.55 } },
        h('span', { style: { width: 18, height: 18, borderRadius: 9, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, background: done ? '#22c55e' : active ? '#3b82f6' : 'rgba(128,128,128,0.25)', color: done || active ? '#fff' : 'inherit' } }, done ? '✓' : String(n)),
        h('span', null, lab)
      );
    })
  );

  var body = null;
  if (step === 1) {
    body = h('div', null,
      h('div', { style: { fontSize: 14, fontWeight: 600 } }, '① 选择部署形态'),
      h('div', { style: Object.assign({}, MUTED, { marginTop: 2 }) }, '形态只决定默认通道，之后仍可修改。'),
      FORM_OPTIONS.map(function (opt) {
        return optionCard(opt, form.form === opt.id, function () {
          var next = Object.assign({}, form);
          next.form = opt.id;
          if (opt.id === 'single') next.channel = 'local-file';
          if (opt.id === 'dual') next.channel = 'github';
          setForm(next);
        });
      })
    );
  } else if (step === 2) {
    body = h('div', null,
      h('div', { style: { fontSize: 14, fontWeight: 600 } }, '② 选择数据通道'),
      CHANNEL_OPTIONS.map(function (opt) {
        return optionCard(opt, form.channel === opt.id, function () { set('channel', opt.id); });
      }),
      form.channel !== 'local-file' ? h('div', { style: { marginTop: 8 } },
        field('owner', textInput(form.owner, function (v) { set('owner', v); }, '仓库 owner，例如 your-name')),
        field('repo', textInput(form.repo, function (v) { set('repo', v); }, '仓库名，例如 waker-status')),
        field('path', textInput(form.path, function (v) { set('path', v); }, 'status.json', true)),
        field('ref', textInput(form.ref, function (v) { set('ref', v); }, 'main', true))
      ) : null
    );
  } else if (step === 3) {
    var tokenBlock = h('div', { style: Object.assign({}, CARD, { marginTop: 10 }) },
      h('div', { style: { fontSize: 13, fontWeight: 600 } }, '本机写配置口令（X-Waker-Board-Token）'),
      init.token
        ? h('code', { style: { display: 'block', marginTop: 4, fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all' } }, init.token)
        : h('div', { style: { marginTop: 4, color: '#f87171', fontSize: 12 } }, '口令未生成：config.json 不可写或加载失败，请检查目录权限后重新打开面板。'),
      h('div', { style: Object.assign({}, MUTED, { marginTop: 4 }) },
        '由宿主生成并落盘到 config.json 的 token 字段。向 /api/waker-board/config 提交配置时需在请求头携带 X-Waker-Board-Token，缺失或不匹配返回 401；该口令仅用于本机接口防伪，不是代码托管凭据。'
      )
    );
    if (form.channel === 'local-file') {
      body = h('div', null,
        h('div', { style: { fontSize: 14, fontWeight: 600 } }, '③ status.json 本地路径'),
        field('status.json 绝对路径', textInput(form.filePath, function (v) { set('filePath', v); }, '/path/to/status.json', true),
          'local-file 通道直接读本机文件，无需凭据。'),
        tokenBlock
      );
    } else {
      body = h('div', null,
        h('div', { style: { fontSize: 14, fontWeight: 600 } }, '③ 凭据文件路径'),
        field('凭据文件路径', textInput(form.tokenFile, function (v) { set('tokenFile', v); }, '/path/to/credential-file', true),
          '只保存路径、不保存凭据内容；运行期读取由配置注入。'),
        h('div', { style: { marginTop: 6, color: '#eab308', fontSize: 12 } }, '注意：凭据不要写进任何产出文件、聊天记录或仓库。'),
        tokenBlock
      );
    }
  } else if (step === 4) {
    body = h('div', null,
      h('div', { style: { fontSize: 14, fontWeight: 600 } }, '④ 产出目录'),
      field('产出目录（可留空）', textInput(form.outputDir, function (v) { set('outputDir', v); }, '/path/to/output-dir', true),
        '仅记录到配置，供产物归档与后续分工引用，不影响取数。')
    );
  } else {
    body = h('div', null,
      h('div', { style: { fontSize: 14, fontWeight: 600 } }, '⑤ 完成校验'),
      h('div', { style: Object.assign({}, CARD, { marginTop: 6 }) },
        h('div', { style: { fontSize: 13 } }, '通道：' + channelLabel(form.channel)),
        form.channel === 'local-file'
          ? h('div', { style: Object.assign({}, MUTED, { fontFamily: 'monospace' }) }, '文件：' + (form.filePath || '（未填）'))
          : h('div', { style: Object.assign({}, MUTED, { fontFamily: 'monospace' }) },
              (form.owner || '?') + '/' + (form.repo || '?') + ' · ' + (form.path || 'status.json') + ' @ ' + (form.ref || 'main')),
        h('div', { style: MUTED }, '凭据：' + (form.channel === 'local-file' ? '不需要' : '由配置注入（只保存路径）')),
        form.outputDir ? h('div', { style: MUTED }, '产出目录：' + form.outputDir) : null
      ),
      h('button', {
        onClick: saveAndVerify,
        disabled: busy,
        style: Object.assign({}, BTN_PRIMARY, { marginTop: 10, opacity: busy ? 0.6 : 1, cursor: busy ? 'default' : 'pointer' })
      }, busy ? '校验中…' : '完成并校验'),
      result ? h('div', {
        style: { marginTop: 8, borderRadius: 6, padding: '6px 10px', fontSize: 13, background: result.ok ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)', color: result.ok ? '#4ade80' : '#f87171' }
      },
        result.ok ? '配置已保存，校验通过，正在进入看板…' : h('div', null,
          h('div', null, '配置已保存，但校验未通过：'),
          (result.errors || []).map(function (e, i) {
            return h('div', { key: i, style: { fontFamily: 'monospace', fontSize: 12, marginTop: 2 } }, '· ' + e);
          }),
          h('button', {
            onClick: function () { if (props.onDone) props.onDone(); },
            style: { marginTop: 6, background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', textDecoration: 'underline', padding: 0, fontSize: 12 }
          }, '仍进入看板（可稍后再刷新）')
        )
      ) : null
    );
  }

  var footer = h('div', { style: { display: 'flex', gap: 8, marginTop: 12 } },
    step > 1 ? h('button', { onClick: function () { setStep(step - 1); }, style: BTN_SECONDARY }, '上一步') : null,
    step < 5 ? h('button', {
      onClick: function () { if (stepValid(step)) setStep(step + 1); },
      disabled: !stepValid(step),
      style: Object.assign({}, BTN_PRIMARY, { opacity: stepValid(step) ? 1 : 0.5, cursor: stepValid(step) ? 'pointer' : 'default' })
    }, '下一步') : null
  );

  return h('div', { style: { padding: 16, display: 'flex', flexDirection: 'column', maxWidth: 680 } },
    h('h2', { style: { margin: 0, fontSize: 16 } }, 'Waker 看板 · 首次配置'),
    h('div', { style: Object.assign({}, MUTED, { marginTop: 4 }) }, '共 5 步；配置写入本机 ~/.dsh/waker-board/config.json，凭据只保存路径不保存内容。'),
    dots,
    body,
    footer
  );
}

function WakerBoardPanel() {
  var c1 = useState(null);
  var cfg = c1[0];
  var setCfg = c1[1];
  var c2 = useState(false);
  var wizard = c2[0];
  var setWizard = c2[1];
  var d1 = useState(null);
  var view = d1[0];
  var setView = d1[1];
  var b1 = useState(false);
  var isBusy = b1[0];
  var setBusy = b1[1];

  var loadConfig = useCallback(function () {
    fetch(API_BASE + 'config')
      .then(function (r) { return r.json(); })
      .then(function (j) { setCfg(j); })
      .catch(function (e) { setCfg({ complete: false, error: String((e && e.message) || e), config: null }); });
  }, []);

  var load = useCallback(function (refresh) {
    setBusy(true);
    var p = refresh ? API_BASE + 'refresh' : API_BASE + 'state';
    fetch(p, refresh ? { method: 'POST' } : undefined)
      .then(function (r) { return r.json(); })
      .then(function (j) { setView({ t: Date.now(), body: j }); })
      .catch(function (e) { setView({ t: Date.now(), body: { ok: false, error: String((e && e.message) || e) } }); })
      .finally(function () { setBusy(false); });
  }, []);

  var complete = Boolean(cfg && cfg.complete);

  useEffect(function () { loadConfig(); }, [loadConfig]);
  useEffect(function () {
    if (!complete) return undefined;
    load(false);
    var timer = setInterval(function () { load(false); }, 30000);
    return function () { clearInterval(timer); };
  }, [complete, load]);

  if (!cfg) {
    return h('div', { style: { padding: 16 } }, h('div', { style: MUTED }, '配置加载中…'));
  }
  if (!complete || wizard) {
    return h(Wizard, {
      initial: cfg.config || {},
      onDone: function () {
        setWizard(false);
        loadConfig();
        load(false);
      }
    });
  }

  var body = view && view.body;
  var snap = body && body.snapshot;
  var exporter = snap && snap.exporter;
  var online = Boolean(exporter && exporter.online);
  var pill;
  if (!body) pill = { color: '#9ca3af', text: '加载中…' };
  else if (!snap) pill = { color: '#ef4444', text: '无数据' + (body.error ? ' · ' + body.error : '') };
  else if (online) pill = { color: '#22c55e', text: '导出器在线 · ' + exporter.age_s + 's 前心跳' };
  else pill = { color: '#6b7280', text: '导出器离线 · ' + (exporter && exporter.age_s != null ? exporter.age_s + 's 未心跳' : '无心跳记录') };
  return h('div', { style: { padding: 16, display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 720, boxSizing: 'border-box', maxHeight: 'calc(100vh - 72px)', overflowY: 'auto', overscrollBehavior: 'contain' } },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
      h('h2', { style: { margin: 0, fontSize: 16 } }, 'Waker 派单看板'),
      h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: pill.color } },
        h('span', { style: { width: 8, height: 8, borderRadius: 4, background: pill.color, display: 'inline-block' } }),
        pill.text
      ),
      h('button', {
        style: Object.assign({}, BTN_SMALL, { marginLeft: 'auto' }),
        onClick: function () { setWizard(true); }
      }, '重配'),
      h('button', {
        style: Object.assign({}, BTN_SMALL, { cursor: isBusy ? 'default' : 'pointer' }),
        disabled: isBusy,
        onClick: function () { load(true); }
      }, isBusy ? '刷新中…' : '立即刷新')
    ),
    snap && exporter && exporter.host ? h('div', { style: MUTED },
      '导出器 ' + (exporter.host || '?') +
      (exporter.version ? ' · v' + exporter.version : '') +
      (exporter.cli ? ' · ' + exporter.cli : '') +
      (exporter.last_ok_at ? ' · 最近成功 ' + fmtTime(exporter.last_ok_at) : '') +
      (!online && exporter.last_error ? ' · 最后错误 ' + exporter.last_error : '')
    ) : null,
    body && body.error ? h('div', { style: { background: 'rgba(239,68,68,0.12)', color: '#f87171', borderRadius: 6, padding: '6px 10px', fontSize: 13 } }, '取数问题: ' + body.error) : null,
    snap && snap.wakers ? snap.wakers.map(WakerCard) : h('div', { style: MUTED }, snap ? 'status.json 无 wakers 行' : '等待首轮拉取…'),
    snap ? h(HistoryPanel, null) : null,
    snap && snap.account ? h('div', { style: MUTED },
      '额度: ' + (snap.account.credits != null ? snap.account.credits : '未知') +
      ' · 来源: ' + (snap.account.source === 'official' ? '官方接口' : '不可用（个人版接口未落地）')
    ) : null,
    view ? h('div', { style: Object.assign({}, MUTED, { marginTop: 4 }) },
      '本视图取回于 ' + new Date(view.t).toLocaleTimeString() +
      (body && body.fetched_at ? ' · 宿主轮询于 ' + fmtTime(body.fetched_at) : '') +
      (snap && snap.schemaVersion ? ' · 契约 v' + snap.schemaVersion : '')
    ) : null
  );
}

function WakerBoardIcon(props) {
  var p = props || {};
  return h('svg', { width: p.size || 16, height: p.size || 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 },
    h('rect', { x: 1.5, y: 2.5, width: 13, height: 11, rx: 2 }),
    h('circle', { cx: 5, cy: 7, r: 1.2, fill: 'currentColor', stroke: 'none' }),
    h('circle', { cx: 11, cy: 7, r: 1.2, fill: 'currentColor', stroke: 'none' }),
    h('path', { d: 'M4.5 10.5h7' })
  );
}

var inject = ['slots'];

function apply(ctx) {
  ctx.effect(function () {
    var slots = ctx.slots;
    var disposers = [];
    disposers.push(slots.inject('sidebar.panellist', function () {
      return slots.register({
        name: 'sidebar.panellist',
        id: 'waker-board',
        order: 30,
        label: function () { return 'Waker 看板'; }
      }, WakerBoardIcon);
    }));
    disposers.push(slots.inject('main', function () {
      return slots.register({
        name: 'main',
        key: 'waker-board',
        children: {},
        inject: function () { return {}; }
      }, WakerBoardPanel);
    }));
    return function () {
      for (var i = 0; i < disposers.length; i++) { try { disposers[i](); } catch (e) {} }
    };
  }, 'waker-board: panel registration, bind wizard');
}

exports.apply = apply;
exports.inject = inject;
return module.exports;
}});
