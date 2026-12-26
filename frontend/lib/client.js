window.__ModuleLoader__.load({id:"dsh-waker-board",factory:function(require){
var module = { exports: {} };
var exports = module.exports;
Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
var react = require('react');
var useState = react.useState;
var useEffect = react.useEffect;
var useRef = react.useRef;
var h = react.createElement;

var API_BASE = 'api/waker-board/';

var ROLE_LABELS = { product: '产品顾问', frontend: '前端', backend: '后端', qa: '测试' };
var ROLE_AVATAR = { product: '产', frontend: '前', backend: '后', qa: '测' };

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

// 最新派单卡「完成（无产物）」降级标签：不改后端 state，仅前端展示。
var DONE_NO_OUTPUT_META = { color: '#9ca3af', label: '完成（无产物）' };

var CARD = { border: '1px solid rgba(128,128,128,0.28)', borderRadius: 10, padding: '12px 14px', minWidth: 0, boxSizing: 'border-box' };
var MUTED = { color: 'rgba(128,128,128,0.85)', fontSize: 12 };
var INPUT = { width: '100%', boxSizing: 'border-box', padding: '6px 8px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', fontSize: 13, fontFamily: 'inherit' };
var BTN_PRIMARY = { padding: '5px 16px', borderRadius: 6, border: 'none', background: '#3b82f6', color: '#fff', cursor: 'pointer', fontSize: 13 };
var BTN_SECONDARY = { padding: '5px 16px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 13 };
var BTN_SMALL = { padding: '3px 12px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 13 };

// 设置弹窗用固定深色面板，保证在宿主深/浅主题下文字与控件对比度都足够。
var MODAL_BG = '#151b2b';
var MODAL_TEXT = '#e5e7eb';
var MODAL_MUTED = '#9ca3af';
var MODAL_INPUT_BG = '#0f1524';
var MODAL_BORDER = 'rgba(148,163,184,0.32)';

var HISTORY_RANGES = [
  { id: 'today', label: '今天' },
  { id: '7d', label: '7 天' },
  { id: '30d', label: '30 天' }
];
var HISTORY_PAGE_SIZE = 20;
var HISTORY_LIMIT = 500;
// 历史空态提示按当前时间档给出下一档；30 天无记录不再提示。
var HISTORY_EMPTY_HINTS = {
  today: '可切换到「7 天」或「30 天」查看更早的记录',
  '7d': '可切换到「30 天」查看更早的记录',
  '30d': ''
};

// 形态三档：只决定默认通道，之后仍可改；custom 不改当前通道。
var FORM_OPTIONS = [
  { id: 'single', label: '单机', desc: '本机同时跑导出器与看板：local-file 通道读本地 status.json' },
  { id: 'dual', label: '双机', desc: 'B 机导出器写远端仓，本机经 github / gitee 通道读取' },
  { id: 'custom', label: '自定义', desc: '手动组合通道与参数' }
];

var CHANNEL_OPTIONS = [
  { id: 'github', label: 'GitHub', desc: 'Contents API：owner / repo / path + 凭据文件路径' },
  { id: 'gitee', label: 'Gitee', desc: 'api.gitee.com v5 contents（适配器已写，未实测）' },
  { id: 'local-file', label: '本地文件', desc: '直接读本机 status.json 绝对路径，无需凭据' }
];

var FIELD_ORDER = ['owner', 'repo', 'path', 'ref', 'tokenFile', 'filePath', 'receiveHost', 'receivePort', 'receiveTokenFile', 'receiveCachePath'];

function channelLabel(id) {
  for (var i = 0; i < CHANNEL_OPTIONS.length; i++) {
    if (CHANNEL_OPTIONS[i].id === id) return CHANNEL_OPTIONS[i].label;
  }
  return id || '?';
}

function roleLabelOf(role) {
  return ROLE_LABELS[role] || role || '?';
}

function roleAvatarOf(role) {
  if (ROLE_AVATAR[role]) return ROLE_AVATAR[role];
  var lab = ROLE_LABELS[role] || role || '?';
  return String(lab).slice(0, 1);
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function fmtTime(iso) {
  if (!iso) return '-';
  var d = new Date(iso);
  return isNaN(d.getTime()) ? String(iso) : d.toLocaleTimeString();
}

function fmtDateShort(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function fmtSideWhen(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  var now = new Date();
  var sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  return sameDay
    ? pad2(d.getHours()) + ':' + pad2(d.getMinutes())
    : pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function fmtFullDateTime(iso) {
  if (!iso) return '-';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' '
    + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
}

function fmtDuration(ms) {
  if (ms == null || ms < 0 || !isFinite(ms)) return '';
  if (ms < 60000) return Math.round(ms / 1000) + 's';
  return Math.floor(ms / 60000) + 'm' + Math.round((ms % 60000) / 1000) + 's';
}

function fmtCredits(v) {
  if (v == null || v === '') return '';
  var n = Number(v);
  if (!isFinite(n)) return '';
  return n.toFixed(2);
}

function fmtQuotaText(account) {
  if (!account) return '-';
  var rem = account.remaining != null ? account.remaining : (account.credits != null ? account.credits : null);
  var total = account.total != null ? account.total : null;
  var used = account.used != null ? account.used : null;
  if (rem == null && total == null && used == null) return '未知';
  if (total == null && used == null) return rem != null ? String(rem) : '未知';
  var s = '剩余 ' + (rem != null ? String(rem) : '?');
  if (total != null) s += ' / ' + total;
  var extras = [];
  if (used != null) extras.push('已用 ' + used);
  if (used != null && total != null && total > 0) extras.push(Math.round((used / total) * 100) + '%');
  if (extras.length) s += '（' + extras.join('，') + '）';
  return s;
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

function safePick(w, key) {
  if (!w || typeof w !== 'object') return null;
  return pick(w, key);
}

// 产物既可能是字符串数组，也可能缺失或为单个字符串/对象，渲染前统一归一为字符串数组。
function normArtifacts(a) {
  if (a == null) return [];
  var out = [];
  if (Array.isArray(a)) {
    for (var i = 0; i < a.length; i++) {
      var x = a[i];
      if (x == null) continue;
      var s = (typeof x === 'object' && x.path) ? String(x.path) : String(x);
      if (s) out.push(s);
    }
    return out;
  }
  if (typeof a === 'string') return a ? [a] : [];
  if (typeof a === 'object' && a.path) return [String(a.path)];
  var str = String(a);
  return str ? [str] : [];
}

// 新主卡与左栏共用的展示态计算：运行状态始终保留为主标签（含「完成（无产物）」降级），
// 导出器离线只作为独立标记，不再覆盖真实运行状态。
function wakerDisplayInfo(w, forceOffline) {
  var runState = w && w.state ? w.state : null;
  var rawDisplay = w && (w.display || w.state) ? (w.display || w.state) : 'unknown';
  var offline = forceOffline === true || rawDisplay === 'exporter_offline';
  var stateKey = (runState && STATE_META[runState]) ? runState
    : (rawDisplay !== 'exporter_offline' && STATE_META[rawDisplay] ? rawDisplay : 'unknown');
  var meta = STATE_META[stateKey] || STATE_META.unknown;
  var arts = normArtifacts(safePick(w, 'artifacts'));
  var summary = safePick(w, 'summary');
  var noOutput = runState === 'done' && arts.length === 0 && !summary;
  var shownMeta = noOutput ? DONE_NO_OUTPUT_META : meta;
  return {
    runState: runState,
    offline: offline,
    displayKey: offline ? 'exporter_offline' : rawDisplay,
    stateKey: stateKey,
    meta: meta,
    shownMeta: shownMeta,
    shortLabel: shownMeta.label,
    offlineLabel: '陈旧·离线',
    noOutput: noOutput,
    arts: arts,
    summary: summary
  };
}

// 历史行状态标签：failed 只显示红色「失败」；done 且无产物且无错误时灰色「完成（无产物）」。
function historyStatus(e) {
  if (e && e.state === 'done') {
    var arts = normArtifacts(e.artifacts);
    var err = e.error_summary ? String(e.error_summary).trim() : '';
    if (arts.length === 0 && !err) return DONE_NO_OUTPUT_META;
    return { color: '#22c55e', label: '完成' };
  }
  if (e && e.state === 'failed') return { color: '#ef4444', label: '失败' };
  var m = STATE_META[e && e.state] || STATE_META.unknown;
  return { color: m.color, label: m.label };
}

function useIsNarrow() {
  var st = useState(function () {
    try {
      return typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-width: 720px)').matches : false;
    } catch (e) { return false; }
  });
  var narrow = st[0];
  var setNarrow = st[1];
  useEffect(function () {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    var mq;
    try { mq = window.matchMedia('(max-width: 720px)'); } catch (e) { return undefined; }
    var onChange = function () { setNarrow(Boolean(mq.matches)); };
    onChange();
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
    return function () {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else if (mq.removeListener) mq.removeListener(onChange);
    };
  }, []);
  return narrow;
}

function StatusTag(props) {
  var color = props.color || '#9ca3af';
  return h('span', {
    style: {
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: props.small ? '1px 8px' : '2px 9px', borderRadius: 999,
      fontSize: props.small ? 11.5 : 12, fontWeight: 600, lineHeight: 1.45,
      color: color, background: 'rgba(128,128,128,0.12)', border: '1px solid ' + color + '66',
      whiteSpace: 'nowrap', flex: '0 0 auto'
    }
  },
    props.dot === false ? null : h('span', { style: { width: 6, height: 6, borderRadius: 3, background: color, display: 'inline-block', flex: '0 0 auto' } }),
    props.label
  );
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
    type: 'button',
    onClick: doCopy,
    style: { padding: '3px 10px', borderRadius: 6, border: '1px solid rgba(234,179,8,0.65)', background: 'rgba(234,179,8,0.12)', color: '#eab308', cursor: 'pointer', fontSize: 12, flex: '0 0 auto' }
  }, label);
}

// trace 三段耗时条：排队（灰）/ 派发（蓝）/ 执行（绿），按毫秒比例堆叠；
// 无 trace 时用 duration_ms 画一条总耗时条。
function TraceBar(props) {
  var t = props.trace;
  var fallback = props.durationMs;
  var q = 0;
  var d = 0;
  var e = 0;
  var total = null;
  var segs = [];
  if (t && typeof t === 'object') {
    q = Math.max(0, t.queued_ms || 0);
    d = Math.max(0, t.dispatch_ms || 0);
    e = Math.max(0, t.exec_ms || 0);
    var sum = q + d + e;
    total = t.total_ms != null ? t.total_ms : sum;
    if (q > 0) segs.push(h('div', { key: 'q', title: '排队 ' + fmtDuration(q), style: { flex: String(q), background: '#6b7280', minWidth: 3 } }));
    if (d > 0) segs.push(h('div', { key: 'd', title: '派发 ' + fmtDuration(d), style: { flex: String(d), background: '#3b82f6', minWidth: 3 } }));
    if (e > 0) segs.push(h('div', { key: 'e', title: '执行 ' + fmtDuration(e), style: { flex: String(e), background: '#22c55e', minWidth: 3 } }));
  }
  if (!segs.length) {
    var fb = fallback != null ? fallback : total;
    if (fb == null || !isFinite(fb) || fb < 0) return null;
    var ft = fmtDuration(fb);
    return h('div', { style: { marginTop: 6 } },
      h('div', { style: { display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', background: 'rgba(128,128,128,0.15)' } },
        fb > 0 ? h('div', { key: 'total', title: '总耗时 ' + ft, style: { flex: '1 1 auto', background: '#3b82f6', minWidth: 3 } }) : null
      ),
      h('div', { style: Object.assign({}, MUTED, { display: 'flex', gap: 10, marginTop: 2, flexWrap: 'wrap' }) },
        h('span', { style: { marginLeft: 'auto' } }, '总耗时 ' + ft)
      )
    );
  }
  var totalTxt = total != null ? fmtDuration(total) : fmtDuration(q + d + e);
  return h('div', { style: { marginTop: 6 } },
    h('div', { style: { display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', background: 'rgba(128,128,128,0.15)' } }, segs),
    h('div', { style: Object.assign({}, MUTED, { display: 'flex', gap: 10, marginTop: 2, flexWrap: 'wrap' }) },
      h('span', null, '排队 ' + fmtDuration(q)),
      h('span', null, '派发 ' + fmtDuration(d)),
      h('span', null, '执行 ' + fmtDuration(e)),
      h('span', { style: { marginLeft: 'auto' } }, '总耗时 ' + (totalTxt || '-'))
    )
  );
}

var CHIP = { fontFamily: 'monospace', fontSize: 11.5, padding: '1px 6px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.28)', background: 'rgba(128,128,128,0.10)' };

function MetaLine(props) {
  return h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap', marginTop: 6, fontSize: 12.5, color: MUTED.color, lineHeight: 1.55, minWidth: 0 } },
    h('span', { style: { flex: '0 0 auto', color: MUTED.color } }, props.label),
    h('span', { style: Object.assign({ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap', flex: '1 1 120px', minWidth: 0, wordBreak: 'break-word', overflowWrap: 'anywhere' }, props.valueStyle || null) }, props.children)
  );
}

// 最新派单卡：六态/降级标签、标题、时间、催办+复制、错误、耗时条、派单号、产物、摘要。
function LatestCard(props) {
  var w = props.w;
  var snapExists = Boolean(props.snapExists);
  var forceOffline = Boolean(props.forceOffline);
  var kickerStyle = { fontSize: 12, fontWeight: 600, color: MUTED.color, letterSpacing: '0.03em' };
  if (!w) {
    return h('div', { style: CARD },
      h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
        h('span', { style: kickerStyle }, '最新派单')
      ),
      h('div', { style: Object.assign({}, MUTED, { marginTop: 10, fontSize: 13 }) }, snapExists ? 'status.json 无 wakers 行' : '等待首轮拉取…')
    );
  }
  var info = wakerDisplayInfo(w, forceOffline);
  var runState = info.runState;
  var meta = info.shownMeta;
  var flags = Array.isArray(w.flags) ? w.flags : [];
  var waiting = runState === 'waiting_human';
  var needYou = waiting || flags.indexOf('need_you') >= 0;
  var longRunning = flags.indexOf('running_long') >= 0;
  var accent = (needYou || longRunning) && !info.offline;
  var border = accent ? '1px solid rgba(234,179,8,0.65)' : CARD.border;
  var startedAt = safePick(w, 'started_at');
  var finishedAt = safePick(w, 'finished_at');
  var dur = safePick(w, 'duration_ms');
  if (dur == null && startedAt && finishedAt) {
    var t1 = new Date(startedAt).getTime();
    var t2 = new Date(finishedAt).getTime();
    if (!isNaN(t1) && !isNaN(t2) && t2 >= t1) dur = t2 - t1;
  }
  var trace = safePick(w, 'trace');
  var arts = info.arts;
  var sessionTitle = safePick(w, 'session_title');
  var summary = info.summary;
  var errorSummary = safePick(w, 'error_summary');
  var urgeText = w.urge_text || safePick(w, 'urge_text');
  var dispatch = w.dispatch && typeof w.dispatch === 'object' ? w.dispatch : null;
  var runId = w.run_id || safePick(w, 'run_id');
  var creditsVal = safePick(w, 'credits');
  var roleLabel = roleLabelOf(w.role);
  var elapsed = runState === 'running' ? elapsedMin(startedAt) : null;

  var top = h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
    h('span', { style: kickerStyle }, '最新派单'),
    h('div', { style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' } },
      h(StatusTag, { color: meta.color, label: meta.label }),
      info.offline ? h(StatusTag, { color: '#9ca3af', label: info.offlineLabel, small: true }) : null
    )
  );
  if (runState === 'never') {
    return h('div', { style: Object.assign({}, CARD, { border: border, opacity: 0.6 }) },
      top,
      h('div', { style: Object.assign({}, MUTED, { marginTop: 10, fontSize: 13.5 }) }, '该 Waker 暂无运行记录')
    );
  }

  var timeText;
  if (startedAt) {
    timeText = fmtTime(startedAt) + ' → ' + (finishedAt ? fmtTime(finishedAt) : ('进行中' + (elapsed !== null ? ' (' + elapsed + ' 分钟)' : '')));
  } else if (finishedAt) {
    timeText = '完成于 ' + fmtTime(finishedAt);
  } else {
    timeText = '-';
  }

  var waitBox = (needYou && !info.offline)
    ? h('div', { style: { marginTop: 8, background: 'rgba(234,179,8,0.10)', border: '1px solid rgba(234,179,8,0.45)', borderRadius: 8, padding: '7px 9px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
        h('span', { style: { color: '#eab308', fontSize: 13 } }, w.waiting_min != null ? '已等待 ' + w.waiting_min + ' 分钟' : '等待人工确认中'),
        h(CopyButton, { text: urgeText || ('请尽快确认 ' + roleLabel + ' 的待办。'), label: '复制催办文案' })
      )
    : null;

  var errorBox = errorSummary
    ? h('div', { style: { marginTop: 8, background: 'rgba(239,68,68,0.10)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 8, padding: '7px 9px', color: '#f87171', fontSize: 12.5, wordBreak: 'break-word', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' } }, '错误：' + String(errorSummary))
    : null;

  var dispNodes = [];
  if (dispatch) {
    if (dispatch.invocation_id) dispNodes.push(h('code', { key: 'inv', style: CHIP }, 'inv ' + String(dispatch.invocation_id).slice(0, 8)));
    if (dispatch.at) dispNodes.push(h('span', { key: 'at' }, '派单于 ' + fmtTime(dispatch.at)));
    if (dispatch.session_key) dispNodes.push(h('code', { key: 'sk', style: Object.assign({}, CHIP, { whiteSpace: 'normal', wordBreak: 'break-all' }) }, String(dispatch.session_key)));
    if (!dispNodes.length) dispNodes.push(h('span', { key: 'none' }, '-'));
  } else {
    dispNodes.push(h('span', { key: 'none' }, '-'));
  }

  var artNodes = arts.length
    ? arts.map(function (a, i) {
        return h('code', { key: 'a' + i, style: Object.assign({}, CHIP, { whiteSpace: 'normal', wordBreak: 'break-all', textAlign: 'left' }) }, a);
      })
    : [h('span', { key: 'none', style: { color: MUTED.color } }, '无产物')];

  return h('div', { style: Object.assign({}, CARD, { border: border, opacity: info.offline ? 0.55 : 1 }) },
    top,
    h('div', { style: { marginTop: 8, fontSize: 15, fontWeight: 600, lineHeight: 1.5, wordBreak: 'break-word', overflowWrap: 'anywhere' } }, sessionTitle || '（无标题）'),
    h(MetaLine, { label: '时间' },
      timeText + (dur != null ? ' · 耗时 ' + fmtDuration(dur) : '')
    ),
    info.offline
      ? h('div', { style: { marginTop: 6, fontSize: 12, color: '#f87171' } }, '数据陈旧：导出器离线，以下为最后一次采集结果')
      : null,
    waitBox,
    errorBox,
    h(TraceBar, { trace: trace, durationMs: dur, state: runState }),
    h(MetaLine, { label: '派单号' }, h('code', { style: CHIP }, runId ? String(runId) : '-')),
    h(MetaLine, { label: '派单' }, dispNodes),
    h(MetaLine, { label: 'Credits' }, creditsVal != null ? (fmtCredits(creditsVal) + ' Credits') : '-'),
    h(MetaLine, { label: '产物' }, artNodes),
    h(MetaLine, { label: '摘要' },
      summary ? String(summary) : (info.offline ? '-' : 'B机不可提供')
    )
  );
}

function ConnCard(props) {
  var ex = props.exporter || {};
  var online = Boolean(ex.online);
  var rows = [];
  rows.push({ k: '导出器', v: online ? h('span', { style: { color: '#22c55e', fontWeight: 600 } }, '在线') : h('span', { style: { color: '#9ca3af', fontWeight: 600 } }, '离线') });
  rows.push({ k: '最近检查', v: props.fetchedAt ? fmtTime(props.fetchedAt) : '-' });
  rows.push({ k: '最近成功', v: fmtTime(ex.last_ok_at) });
  rows.push({ k: '心跳', v: online ? (ex.age_s != null ? ex.age_s + 's 前' : '-') : (ex.age_s != null ? ex.age_s + 's 未心跳' : '无心跳记录') });
  if (ex.last_error) rows.push({ k: '最后错误', v: h('span', { style: { color: '#f87171' } }, String(ex.last_error)) });
  rows.push({ k: '主机', v: ex.host || '-' });
  rows.push({ k: '版本 / CLI', v: (ex.version ? 'v' + ex.version : '-') + ' · ' + (ex.cli || '-') });
  rows.push({ k: '数据通道', v: props.channelText || '-' });
  rows.push({ k: '账户额度', v: props.account ? fmtQuotaText(props.account) : '-' });
  return h('div', { style: CARD },
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 } },
      h('span', { style: { fontSize: 12, fontWeight: 600, color: MUTED.color, letterSpacing: '0.03em' } }, '连接状态'),
      h('button', {
        type: 'button',
        onClick: props.onOpenSettings,
        'aria-label': '打开看板设置',
        style: { display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 12.5, fontFamily: 'inherit' }
      }, '⚙ 设置')
    ),
    rows.map(function (r, i) {
      return h('div', { key: r.k, style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, padding: '5px 0', borderBottom: i < rows.length - 1 ? '1px dashed rgba(128,128,128,0.22)' : 'none', fontSize: 12.5, lineHeight: 1.5, minWidth: 0 } },
        h('span', { style: { color: MUTED.color, flex: '0 0 auto', whiteSpace: 'nowrap' } }, r.k),
        h('span', { style: { textAlign: 'right', minWidth: 0, wordBreak: 'break-word', overflowWrap: 'anywhere' } }, r.v)
      );
    })
  );
}

function WakerItem(props) {
  var w = props.w || {};
  var info = wakerDisplayInfo(w, props.forceOffline);
  var role = w.role || '';
  var label = roleLabelOf(role);
  var last = safePick(w, 'finished_at') || safePick(w, 'started_at') || null;
  var when = fmtSideWhen(last);
  var sel = Boolean(props.selected);
  var dim = info.offline || info.runState === 'never';
  var strip = Boolean(props.strip);
  var avatarSize = strip ? 24 : 28;
  var stateText = info.shortLabel + (info.offline ? ' · ' + info.offlineLabel : '');
  return h('button', {
    type: 'button',
    onClick: function () { if (props.onSelect) props.onSelect(role); },
    'aria-pressed': sel ? 'true' : 'false',
    title: label + ' · ' + stateText + (when ? ' · ' + when : ''),
    style: {
      display: 'flex', alignItems: 'center', gap: strip ? 7 : 9,
      padding: strip ? '6px 9px' : '8px 9px',
      borderRadius: 8,
      border: 'none',
      borderLeft: '3px solid ' + (sel ? '#3b82f6' : 'transparent'),
      background: sel ? 'rgba(59,130,246,0.10)' : 'transparent',
      color: 'inherit', cursor: 'pointer', textAlign: 'left',
      flex: strip ? '0 0 auto' : '1 1 auto',
      width: strip ? 'auto' : '100%',
      boxSizing: 'border-box',
      opacity: dim ? 0.6 : 1,
      fontFamily: 'inherit'
    }
  },
    h('span', { style: { flex: '0 0 auto', width: avatarSize, height: avatarSize, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: strip ? 11 : 12, fontWeight: 700, color: '#3b82f6', background: 'rgba(59,130,246,0.12)', border: '1px solid rgba(59,130,246,0.3)' } }, roleAvatarOf(role)),
    h('span', { style: { flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 } },
      h('span', { style: { fontSize: strip ? 13 : 13.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' } }, label),
      h('span', { style: { display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: MUTED.color, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 } },
        h('span', { style: { width: 7, height: 7, borderRadius: 4, background: info.shownMeta.color, display: 'inline-block', flex: '0 0 auto' } }),
        h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis' } }, stateText + (when ? ' · ' + when : ''))
      )
    )
  );
}

function WakerSidebar(props) {
  var wakers = props.wakers || [];
  var snap = props.snap;
  var schemaText = snap && snap.schemaVersion != null ? 'v' + snap.schemaVersion : '-';
  return h('aside', { 'aria-label': 'Waker 列表', style: { flex: '0 0 240px', width: 240, minWidth: 0, minHeight: 0, boxSizing: 'border-box', borderRight: '1px solid rgba(128,128,128,0.22)', display: 'flex', flexDirection: 'column', overflow: 'hidden' } },
    h('div', { style: { padding: '14px 14px 6px', fontSize: 12.5, fontWeight: 700, letterSpacing: '0.04em', color: MUTED.color, flex: '0 0 auto' } }, 'Waker 派单看板'),
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4, padding: '4px 8px 10px', flex: '1 1 auto', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' } },
      wakers.length
        ? wakers.map(function (w, i) {
            return h(WakerItem, { key: (w && w.role) || ('w' + i), w: w, strip: false, selected: props.selectedRole === (w && w.role), forceOffline: props.forceOffline, onSelect: props.onSelect });
          })
        : h('div', { style: Object.assign({}, MUTED, { padding: '6px 6px' }) }, 'status.json 无 wakers 行')
    ),
    h('div', { style: { flex: '0 0 auto', marginTop: 'auto', padding: '10px 14px', borderTop: '1px solid rgba(128,128,128,0.18)', display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11.5, color: MUTED.color } },
      h('span', null, '最近检查 ' + (props.fetchedAt ? fmtTime(props.fetchedAt) : '-')),
      h('span', null, '契约 ' + schemaText)
    )
  );
}

function WakerStrip(props) {
  var wakers = props.wakers || [];
  return h('div', { 'aria-label': 'Waker 列表', style: { flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 6, overflowX: 'auto', overflowY: 'hidden', padding: '8px 10px', borderBottom: '1px solid rgba(128,128,128,0.22)', boxSizing: 'border-box', width: '100%', WebkitOverflowScrolling: 'touch' } },
    wakers.length
      ? wakers.map(function (w, i) {
          return h(WakerItem, { key: (w && w.role) || ('w' + i), w: w, strip: true, selected: props.selectedRole === (w && w.role), forceOffline: props.forceOffline, onSelect: props.onSelect });
        })
      : h('span', { style: Object.assign({}, MUTED, { whiteSpace: 'nowrap', padding: '2px 4px' }) }, 'status.json 无 wakers 行')
  );
}

function BoardFoot(props) {
  var snap = props.snap;
  var account = snap && snap.account ? snap.account : null;
  var accountText = fmtQuotaText(account);
  var source = account ? (account.source === 'official' ? '官方接口' : '不可用（个人版接口未落地）') : '-';
  var schema = snap && snap.schemaVersion != null ? 'v' + snap.schemaVersion : '-';
  var viewTime = '-';
  if (props.viewT) {
    try { viewTime = new Date(props.viewT).toLocaleTimeString(); } catch (e) { viewTime = '-'; }
  }
  var texts = [
    '本视图取回于 ' + viewTime,
    '宿主轮询于 ' + (props.fetchedAt ? fmtTime(props.fetchedAt) : '-'),
    '契约 ' + schema,
    '额度: ' + accountText + ' · 来源: ' + source
  ];
  return h('div', { style: { display: 'flex', alignItems: 'center', gap: '4px 14px', flexWrap: 'wrap', fontSize: 12, color: MUTED.color, padding: '2px 2px 0' } },
    texts.map(function (txt, i) { return h('span', { key: String(i) }, txt); })
  );
}

function SidebarLoading(props) {
  if (props.narrow) {
    return h('div', { style: { flex: '0 0 auto', padding: '10px 12px', borderBottom: '1px solid rgba(128,128,128,0.22)' } }, h('span', { style: MUTED }, '加载中…'));
  }
  return h('aside', { 'aria-label': 'Waker 列表（加载中）', style: { flex: '0 0 240px', width: 240, minHeight: 0, boxSizing: 'border-box', borderRight: '1px solid rgba(128,128,128,0.22)', padding: '14px 14px', overflow: 'hidden' } },
    h('div', { style: { fontSize: 12.5, fontWeight: 700, letterSpacing: '0.04em', color: MUTED.color } }, 'Waker 派单看板'),
    h('div', { style: Object.assign({}, MUTED, { marginTop: 10 }) }, '加载中…')
  );
}

function histRowKey(e, i) {
  if (e && e.run_id) return String(e.run_id);
  return ((e && e.role) || 'h') + '@' + ((e && e.finished_at) || String(i));
}

function HistDetailRow(props) {
  return h('div', { style: { display: 'flex', gap: 10, lineHeight: 1.55, minWidth: 0, alignItems: 'baseline' } },
    h('span', { style: { flex: '0 0 56px', color: MUTED.color } }, props.k),
    h('span', { style: { flex: '1 1 auto', minWidth: 0, wordBreak: 'break-word', overflowWrap: 'anywhere' } }, props.children)
  );
}

function HistoryRow(props) {
  var e = props.e || {};
  var open = Boolean(props.open);
  var narrow = Boolean(props.narrow);
  var status = historyStatus(e);
  var arts = normArtifacts(e.artifacts);
  var title = e.session_title || e.run_id || '（无标题）';
  var timeLabel = e.finished_at ? fmtDateShort(e.finished_at) : '完成时间 -';
  var durLabel = e.total_ms != null ? (fmtDuration(e.total_ms) || '-') : '-';
  var creditsText = fmtCredits(e.credits);
  var metaParts = [timeLabel, durLabel];
  if (creditsText) metaParts.push(creditsText + ' Credits');
  if (e.state === 'done') {
    metaParts.push(arts.length ? '产物 ' + arts.length : '无产物');
  } else if (e.error_summary) {
    metaParts.push(String(e.error_summary));
  }
  var metaText = metaParts.join(' · ');
  var metaStyle = narrow
    ? { flex: '1 1 100%', minWidth: 0, paddingLeft: 20, fontSize: 12, color: MUTED.color, whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere', lineHeight: 1.5 }
    : { flex: '0 1 auto', maxWidth: '50%', minWidth: 0, fontSize: 12, color: MUTED.color, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };

  var detail = null;
  if (open) {
    var artList = arts.length
      ? h('ul', { style: { margin: 0, paddingLeft: 16 } },
          arts.map(function (a, i) {
            return h('li', { key: 'a' + i, style: { marginBottom: 2, wordBreak: 'break-all', overflowWrap: 'anywhere' } }, a);
          })
        )
      : '无产物';
    var errNode = null;
    if (e.error_summary) {
      errNode = h('pre', { style: { margin: 0, padding: '6px 8px', borderRadius: 6, background: 'rgba(239,68,68,0.10)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', fontFamily: 'monospace', fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word', overflowWrap: 'anywhere', maxWidth: '100%' } }, String(e.error_summary));
    } else if (e.state === 'failed') {
      errNode = '无错误信息';
    }
    detail = h('div', { style: { borderTop: '1px dashed rgba(128,128,128,0.25)', padding: narrow ? '9px 10px 10px 12px' : '9px 12px 10px 28px', display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 } },
      h(HistDetailRow, { k: 'run_id' }, h('span', { style: { fontFamily: 'monospace', wordBreak: 'break-all' } }, e.run_id || '-')),
      h(HistDetailRow, { k: '完整标题' }, title),
      e.started_at ? h(HistDetailRow, { k: '开始时间' }, fmtFullDateTime(e.started_at)) : null,
      h(HistDetailRow, { k: '完成时间' }, fmtFullDateTime(e.finished_at)),
      h(HistDetailRow, { k: '耗时' }, e.total_ms != null ? (fmtDuration(e.total_ms) + '（' + Math.round(e.total_ms / 1000) + ' 秒）') : '-'),
      h(HistDetailRow, { k: 'Credits' }, creditsText ? (creditsText + ' Credits') : '-'),
      h(HistDetailRow, { k: '状态' }, h('span', { style: { color: status.color, fontWeight: 600 } }, status.label)),
      h(HistDetailRow, { k: '产物' }, artList),
      errNode !== null ? h(HistDetailRow, { k: '错误' }, errNode) : null
    );
  }

  return h('div', { style: { border: '1px solid ' + (open ? 'rgba(59,130,246,0.45)' : 'rgba(128,128,128,0.22)'), borderRadius: 10, overflow: 'hidden', background: 'rgba(128,128,128,0.04)', minWidth: 0 } },
    h('button', {
      type: 'button',
      onClick: props.onToggle,
      'aria-expanded': open ? 'true' : 'false',
      style: { width: '100%', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', rowGap: 4, padding: '8px 10px', border: 'none', background: 'transparent', color: 'inherit', textAlign: 'left', cursor: 'pointer', fontSize: 13, lineHeight: 1.5, boxSizing: 'border-box', fontFamily: 'inherit', minWidth: 0 }
    },
      h('span', { style: { flex: '0 0 auto', color: MUTED.color, fontSize: 11 } }, open ? '▾' : '▸'),
      h(StatusTag, { color: status.color, label: status.label, small: true }),
      h('span', { style: { flex: '1 1 180px', minWidth: 0, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, title),
      h('span', { style: metaStyle }, metaText)
    ),
    detail
  );
}

// 按 Waker 的历史区：时间档默认 7 天、关键字 300ms 防抖、20 条分批、无角色下拉。
function HistorySection(props) {
  var role = props.role || '';
  var roleLabel = props.roleLabel || '-';
  var reloadSeq = props.reloadSeq || 0;
  var narrow = Boolean(props.narrow);
  var histTitle = role ? ('历史记录 · ' + (roleLabel && roleLabel !== '?' ? roleLabel : roleLabelOf(role))) : '历史记录';

  var stRange = useState('7d');
  var range = stRange[0];
  var setRange = stRange[1];
  var stQ = useState('');
  var q = stQ[0];
  var setQ = stQ[1];
  var stQuery = useState('');
  var query = stQuery[0];
  var setQuery = stQuery[1];
  var stData = useState(null);
  var data = stData[0];
  var setData = stData[1];
  var stErr = useState(null);
  var error = stErr[0];
  var setError = stErr[1];
  var stLoading = useState(false);
  var loading = stLoading[0];
  var setLoading = stLoading[1];
  var stVisible = useState(HISTORY_PAGE_SIZE);
  var visibleCount = stVisible[0];
  var setVisibleCount = stVisible[1];
  var stExpanded = useState(null);
  var expandedKey = stExpanded[0];
  var setExpandedKey = stExpanded[1];
  var stTick = useState(0);
  var retryTick = stTick[0];
  var setRetryTick = stTick[1];
  var reqRef = useRef(0);
  var inputRef = useRef(null);

  useEffect(function () {
    var timer = setTimeout(function () { setQuery(q.trim()); }, 300);
    return function () { clearTimeout(timer); };
  }, [q]);

  useEffect(function () {
    if (!role) {
      reqRef.current += 1;
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }
    var id = reqRef.current + 1;
    reqRef.current = id;
    setLoading(true);
    setError(null);
    var url = API_BASE + 'history?range=' + encodeURIComponent(range) + '&role=' + encodeURIComponent(role) + '&q=' + encodeURIComponent(query) + '&limit=' + HISTORY_LIMIT;
    fetch(url, { cache: 'no-store' })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: 'HTTP ' + r.status }; });
      })
      .then(function (j) {
        if (id !== reqRef.current) return;
        if (!j || j.ok === false) {
          setData(null);
          setError(j && j.error ? String(j.error) : '取数失败');
          setLoading(false);
          return;
        }
        setData(j);
        setLoading(false);
      })
      .catch(function (e) {
        if (id !== reqRef.current) return;
        setData(null);
        setError(String((e && e.message) || e));
        setLoading(false);
      });
  }, [role, range, query, retryTick, reloadSeq]);

  useEffect(function () {
    setVisibleCount(HISTORY_PAGE_SIZE);
    setExpandedKey(null);
  }, [role, range, query]);

  function clearKeyword(focus) {
    setQ('');
    setQuery('');
    if (focus && inputRef.current) {
      try { inputRef.current.focus(); } catch (e) {}
    }
  }

  var items = data && Array.isArray(data.items) ? data.items : [];
  var sm = data && data.summary ? data.summary : null;
  var totalN = 0;
  var doneN = 0;
  var failN = 0;
  if (sm && typeof sm.total === 'number') {
    totalN = sm.total;
    doneN = sm.by_state && typeof sm.by_state.done === 'number' ? sm.by_state.done : 0;
    failN = sm.by_state && typeof sm.by_state.failed === 'number' ? sm.by_state.failed : 0;
  } else if (data) {
    totalN = items.length;
    for (var i = 0; i < items.length; i++) {
      if (items[i] && items[i].state === 'done') doneN += 1;
      else if (items[i] && items[i].state === 'failed') failN += 1;
    }
  }
  var slices = data && data.slices ? data.slices : null;
  var missing = slices && Array.isArray(slices.missing) ? slices.missing : [];
  var loadedSlices = slices && Array.isArray(slices.loaded) ? slices.loaded : [];

  var countText;
  if (!role) countText = '';
  else if (error) countText = '加载失败';
  else if (!data) countText = '加载中…';
  else countText = '共 ' + totalN + ' 条 · 完成 ' + doneN + ' / 失败 ' + failN;

  var rangeButtons = h('div', { role: 'group', 'aria-label': '时间范围', style: { display: 'inline-flex', alignItems: 'center', gap: 2, padding: 2, borderRadius: 8, border: '1px solid rgba(128,128,128,0.4)' } },
    HISTORY_RANGES.map(function (r) {
      var active = r.id === range;
      return h('button', {
        key: r.id,
        type: 'button',
        'aria-pressed': active ? 'true' : 'false',
        onClick: function () { setRange(r.id); },
        style: {
          padding: '3px 10px', borderRadius: 6, border: 'none',
          background: active ? '#3b82f6' : 'transparent',
          color: active ? '#fff' : 'inherit',
          cursor: 'pointer', fontSize: 12.5, fontWeight: active ? 600 : 400,
          whiteSpace: 'nowrap', fontFamily: 'inherit'
        }
      }, r.label);
    })
  );

  var searchBox = h('div', { style: { position: 'relative', display: 'flex', alignItems: 'center', flex: narrow ? '1 1 100%' : '1 1 200px', minWidth: 0 } },
    h('input', {
      ref: inputRef,
      type: 'search',
      value: q,
      placeholder: '搜索标题 / run_id / 产物',
      'aria-label': '搜索历史记录',
      onChange: function (ev) { setQ(ev.target.value); },
      style: Object.assign({}, INPUT, { fontSize: 12.5, padding: '5px 28px 5px 8px', borderRadius: 8 })
    }),
    q ? h('button', {
      type: 'button',
      onClick: function () { clearKeyword(true); },
      'aria-label': '清空搜索',
      title: '清空搜索',
      style: { position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', width: 22, height: 22, borderRadius: 6, border: 'none', background: 'transparent', color: MUTED.color, cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: 0 }
    }, '×') : null
  );

  var body;
  if (!role) {
    body = h('div', { style: Object.assign({}, MUTED, { padding: '14px 2px' }) }, '当前无 Waker 可选');
  } else if (error) {
    body = h('div', { style: { marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', background: 'rgba(239,68,68,0.10)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 10, padding: '9px 11px', color: '#f87171', fontSize: 13, minWidth: 0 } },
      h('span', { style: { minWidth: 0, wordBreak: 'break-word', overflowWrap: 'anywhere' } }, '历史加载失败：' + error),
      h('button', {
        type: 'button',
        onClick: function () { setRetryTick(function (n) { return n + 1; }); },
        style: { padding: '3px 12px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 12.5, flex: '0 0 auto', fontFamily: 'inherit' }
      }, '重试')
    );
  } else if (!data) {
    body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 } },
      [0, 1, 2].map(function (n) {
        return h('div', { key: 'sk' + n, style: { height: 40, borderRadius: 10, background: 'rgba(128,128,128,0.16)' } });
      })
    );
  } else if (!items.length) {
    var kw = query;
    var emptyHint = (!kw && HISTORY_EMPTY_HINTS[range]) ? HISTORY_EMPTY_HINTS[range] : '';
    body = h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '24px 12px', textAlign: 'center', color: MUTED.color, fontSize: 13 } },
      h('div', null, kw ? ('没有匹配「' + kw + '」的记录') : '该时间范围内暂无记录'),
      kw
        ? h('button', {
            type: 'button',
            onClick: function () { clearKeyword(true); },
            style: { padding: '3px 12px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 12.5, fontFamily: 'inherit' }
          }, '清空筛选')
        : (emptyHint ? h('div', { style: { fontSize: 12 } }, emptyHint) : null)
    );
  } else {
    var shown = items.slice(0, visibleCount);
    var remaining = items.length - shown.length;
    body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10, minWidth: 0 } },
      shown.map(function (e, idx) {
        var k = histRowKey(e, idx);
        return h(HistoryRow, {
          key: k,
          e: e,
          narrow: narrow,
          open: expandedKey === k,
          onToggle: function () { setExpandedKey(expandedKey === k ? null : k); }
        });
      }),
      remaining > 0 ? h('button', {
        type: 'button',
        onClick: function () { setVisibleCount(function (n) { return n + HISTORY_PAGE_SIZE; }); },
        style: { alignSelf: 'center', marginTop: 2, padding: '4px 14px', borderRadius: 7, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 12.5, fontFamily: 'inherit' }
      }, '显示更多（剩余 ' + remaining + ' 条）') : null
    );
  }

  var hintNodes = [];
  if (data && loadedSlices.length) {
    hintNodes.push(h('div', { key: 'loaded', style: { fontSize: 11.5, color: MUTED.color, marginTop: 6, wordBreak: 'break-word' } }, '已加载分片: ' + loadedSlices.join('、')));
  }
  if (data && missing.length) {
    hintNodes.push(h('div', { key: 'missing', style: { fontSize: 11.5, color: MUTED.color, marginTop: 4, wordBreak: 'break-word' } }, '分片缺失：' + missing.join('；')));
  }

  return h('section', { 'aria-label': '历史记录', style: Object.assign({}, CARD, { padding: narrow ? '12px' : '14px 16px', display: 'flex', flexDirection: 'column', flex: '1 1 auto', minWidth: 0 }) },
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px 12px', flexWrap: 'wrap' } },
      h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', minWidth: 0 } },
        h('h2', { style: { margin: 0, fontSize: 15, fontWeight: 650 } }, histTitle),
        h('span', { style: { fontSize: 12, color: MUTED.color, whiteSpace: 'nowrap' } }, countText)
      ),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: narrow ? '1 1 100%' : '0 1 auto', minWidth: 0 } },
        rangeButtons,
        searchBox
      )
    ),
    hintNodes.length ? h('div', null, hintNodes) : null,
    (loading && data && !error)
      ? h('div', { role: 'progressbar', 'aria-label': '历史加载中', style: { height: 2, borderRadius: 1, background: 'rgba(59,130,246,0.65)', marginTop: 8, width: '100%' } })
      : null,
    body
  );
}

// ---------- 独立设置弹窗（单页字段；保存 → 校验；首次配置不可取消） ----------

function settingsInitial(cfg) {
  var src = (cfg && cfg.config) || {};
  var fm = (src.form === 'single' || src.form === 'dual' || src.form === 'custom') ? src.form : 'dual';
  var ch = (src.channel === 'github' || src.channel === 'gitee' || src.channel === 'local-file') ? src.channel : 'github';
  return {
    form: fm,
    channel: ch,
    owner: src.owner || '',
    repo: src.repo || '',
    path: src.path || '',
    ref: src.ref || '',
    tokenFile: src.tokenFile || '',
    filePath: src.filePath || '',
    outputDir: src.outputDir || '',
    receiveEnabled: Boolean(src.localReceive && src.localReceive.enabled === true),
    receiveHost: (src.localReceive && src.localReceive.host) || '',
    receivePort: (src.localReceive && src.localReceive.port != null) ? String(src.localReceive.port) : '19920',
    receivePath: (src.localReceive && src.localReceive.path) || '/status',
    receiveTokenFile: (src.localReceive && src.localReceive.tokenFile) || '',
    receiveCachePath: (src.localReceive && src.localReceive.cachePath) || '',
    receiveStaleMs: (src.localReceive && src.localReceive.staleMs != null) ? String(src.localReceive.staleMs) : '120000',
    pollMs: 30000
  };
}

function settingsSnapshot(f) {
  return JSON.stringify([
    f.form, f.channel,
    String(f.owner || '').trim(), String(f.repo || '').trim(), String(f.path || '').trim(),
    String(f.ref || '').trim(), String(f.tokenFile || '').trim(), String(f.filePath || '').trim(),
    String(f.outputDir || '').trim(),
    Boolean(f.receiveEnabled), String(f.receiveHost || '').trim(), String(f.receivePort || '').trim(),
    String(f.receivePath || '').trim(), String(f.receiveTokenFile || '').trim(), String(f.receiveCachePath || '').trim(),
    String(f.receiveStaleMs || '').trim()
  ]);
}

function SettingsModal(props) {
  var first = Boolean(props.first);
  var cfg = props.cfg || {};
  var initRef = useRef(settingsInitial(cfg));
  var initialSnapRef = useRef(settingsSnapshot(initRef.current));

  var stForm = useState(initRef.current);
  var form = stForm[0];
  var setForm = stForm[1];
  var stToken = useState(cfg.token || '');
  var token = stToken[0];
  var setToken = stToken[1];
  var stErrors = useState({});
  var errors = stErrors[0];
  var setErrors = stErrors[1];
  var stTopErr = useState(null);
  var topError = stTopErr[0];
  var setTopError = stTopErr[1];
  var stVerifyErrs = useState(null);
  var verifyErrors = stVerifyErrs[0];
  var setVerifyErrors = stVerifyErrs[1];
  var stBusy = useState(false);
  var busy = stBusy[0];
  var setBusy = stBusy[1];
  var stPhase = useState('');
  var busyPhase = stPhase[0];
  var setBusyPhase = stPhase[1];
  var stDone = useState(false);
  var done = stDone[0];
  var setDone = stDone[1];
  var stConfirm = useState(false);
  var confirmDiscard = stConfirm[0];
  var setConfirmDiscard = stConfirm[1];

  var fieldRefs = useRef({});
  var dialogRef = useRef(null);
  var aliveRef = useRef(true);
  var closeTimerRef = useRef(null);
  var closeRef = useRef(null);

  useEffect(function () {
    aliveRef.current = true;
    if (dialogRef.current) {
      try { dialogRef.current.focus({ preventScroll: true }); } catch (e) {}
    }
    return function () {
      aliveRef.current = false;
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  var isLocal = form.channel === 'local-file';

  function isDirty() {
    return settingsSnapshot(form) !== initialSnapRef.current;
  }

  function setField(key, val) {
    setForm(function (f) {
      var n = Object.assign({}, f);
      n[key] = val;
      return n;
    });
    if (errors[key]) {
      setErrors(function (prev) {
        if (!prev[key]) return prev;
        var n = Object.assign({}, prev);
        delete n[key];
        return n;
      });
    }
  }

  function requiredFor(key) {
    if (String(key).indexOf('receive') === 0) {
      if (key === 'receivePort') return false;
      return Boolean(form.receiveEnabled);
    }
    if (form.channel === 'local-file') return key === 'filePath';
    return key === 'owner' || key === 'repo' || key === 'path' || key === 'ref' || key === 'tokenFile';
  }

  function validateField(key) {
    if (!requiredFor(key)) return;
    var val = String(form[key] || '').trim();
    if (!val) {
      setErrors(function (prev) {
        var n = Object.assign({}, prev);
        if (n[key] === '必填') return prev;
        n[key] = '必填';
        return n;
      });
    } else if (errors[key]) {
      setErrors(function (prev) {
        if (!prev[key]) return prev;
        var n = Object.assign({}, prev);
        delete n[key];
        return n;
      });
    }
  }

  function validateAll(f) {
    var errs = {};
    if (f.channel === 'local-file') {
      if (!String(f.filePath || '').trim()) errs.filePath = '必填';
    } else {
      ['owner', 'repo', 'path', 'ref', 'tokenFile'].forEach(function (k) {
        if (!String(f[k] || '').trim()) errs[k] = '必填';
      });
    }
    if (f.receiveEnabled) {
      ['receiveHost', 'receiveTokenFile', 'receiveCachePath'].forEach(function (k) {
        if (!String(f[k] || '').trim()) errs[k] = '必填';
      });
      var pn = Number(String(f.receivePort || '').trim());
      if (!(Number.isInteger(pn) && pn >= 1 && pn <= 65535)) errs.receivePort = '端口需为 1–65535 的整数';
      var sn = Number(String(f.receiveStaleMs || '').trim());
      if (!(Number.isFinite(sn) && sn >= 10000)) errs.receiveStaleMs = '缓存过期需 ≥10000 毫秒';
    }
    return errs;
  }

  function focusFirstError(errs) {
    for (var i = 0; i < FIELD_ORDER.length; i++) {
      var k = FIELD_ORDER[i];
      if (errs[k]) {
        var el = fieldRefs.current[k];
        if (el) {
          try { el.focus(); } catch (e) {}
          try { el.scrollIntoView({ block: 'center' }); } catch (e2) {}
        }
        return;
      }
    }
  }

  function syncToken(t) {
    if (t && t !== token) {
      setToken(t);
      if (props.onTokenSync) props.onTokenSync(t);
    }
  }

  function pickForm(id) {
    if (busy || done) return;
    setForm(function (f) {
      var ch = f.channel;
      if (id === 'single') ch = 'local-file';
      else if (id === 'dual') ch = 'github';
      return Object.assign({}, f, { form: id, channel: ch });
    });
    setErrors({});
    setTopError(null);
    setVerifyErrors(null);
  }

  function pickChannel(id) {
    if (busy || done) return;
    setForm(function (f) {
      var n = Object.assign({}, f);
      n.channel = id;
      return n;
    });
    setErrors({});
    setTopError(null);
    setVerifyErrors(null);
  }

  function requestClose() {
    if (busy || done) return;
    if (confirmDiscard) {
      setConfirmDiscard(false);
      return;
    }
    if (first) return;
    if (isDirty()) {
      setConfirmDiscard(true);
      return;
    }
    if (props.onClose) props.onClose();
  }
  closeRef.current = requestClose;

  useEffect(function () {
    function onKey(ev) {
      if (ev.key === 'Escape' || ev.key === 'Esc') {
        if (closeRef.current) closeRef.current();
      }
    }
    window.addEventListener('keydown', onKey);
    return function () { window.removeEventListener('keydown', onKey); };
  }, []);

  function doSave() {
    if (busy || done) return;
    var errs = validateAll(form);
    setErrors(errs);
    setTopError(null);
    if (Object.keys(errs).length) {
      focusFirstError(errs);
      return;
    }
    setDone(false);
    setBusy(true);
    setBusyPhase('save');
    var payload = {
      channel: form.channel,
      form: form.form,
      owner: String(form.owner || '').trim(),
      repo: String(form.repo || '').trim(),
      path: String(form.path || '').trim(),
      ref: String(form.ref || '').trim(),
      tokenFile: String(form.tokenFile || '').trim(),
      filePath: String(form.filePath || '').trim(),
      outputDir: String(form.outputDir || '').trim(),
      pollMs: 30000,
      localReceive: {
        enabled: Boolean(form.receiveEnabled),
        host: String(form.receiveHost || '').trim(),
        port: Number(String(form.receivePort || '').trim()) || 19920,
        path: String(form.receivePath || '/status').trim() || '/status',
        tokenFile: String(form.receiveTokenFile || '').trim(),
        cachePath: String(form.receiveCachePath || '').trim(),
        staleMs: Number(String(form.receiveStaleMs || '').trim()) || 120000
      }
    };
    var headers = { 'content-type': 'application/json' };
    if (token) headers['x-waker-board-token'] = token;
    fetch(API_BASE + 'config', { method: 'POST', headers: headers, body: JSON.stringify(payload) })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: 'HTTP ' + r.status }; });
      })
      .then(function (j) {
        if (!aliveRef.current) return;
        if (!j || j.ok !== true) {
          if (j && j.config && j.config.token) syncToken(j.config.token);
          var msg = (j && j.error) ? String(j.error) : '保存失败（无错误信息）';
          if (isAuthError(msg)) msg = msg + '（写配置口令缺失或不匹配；可展开下方「写配置口令」核对后重试）';
          setTopError('保存失败：' + msg);
          setBusy(false);
          setBusyPhase('');
          return;
        }
        if (j.config && j.config.token) syncToken(j.config.token);
        initialSnapRef.current = settingsSnapshot(form);
        setVerifyErrors(null);
        setBusyPhase('verify');
        return fetch(API_BASE + 'verify', { method: 'POST' })
          .then(function (r2) {
            return r2.json().catch(function () {
              return { ok: false, errors: ['校验接口返回非 JSON（HTTP ' + r2.status + '）'] };
            });
          })
          .then(function (v) {
            if (!aliveRef.current) return;
            setBusy(false);
            setBusyPhase('');
            if (v && v.ok === true) {
              setDone(true);
              setVerifyErrors(null);
              closeTimerRef.current = setTimeout(function () {
                if (!aliveRef.current) return;
                if (props.onEnterBoard) props.onEnterBoard();
              }, 800);
            } else {
              var list = (v && Array.isArray(v.errors) && v.errors.length)
                ? v.errors.map(function (x) { return String(x); })
                : ['校验未通过（宿主未返回具体错误）'];
              setVerifyErrors(list);
            }
          })
          .catch(function (e2) {
            if (!aliveRef.current) return;
            setBusy(false);
            setBusyPhase('');
            setVerifyErrors(['校验请求失败：' + String((e2 && e2.message) || e2)]);
          });
      })
      .catch(function (e) {
        if (!aliveRef.current) return;
        setTopError('保存失败：' + String((e && e.message) || e));
        setBusy(false);
        setBusyPhase('');
      });
  }

  function isAuthError(msg) {
    var s = String(msg || '').toLowerCase();
    return s.indexOf('401') >= 0 || s.indexOf('unauthorized') >= 0 || s.indexOf('token') >= 0;
  }

  function bindRef(key) {
    return function (el) {
      if (el) fieldRefs.current[key] = el;
      else delete fieldRefs.current[key];
    };
  }

  function inputProps(key) {
    var hasErr = Boolean(errors[key]);
    return {
      ref: bindRef(key),
      value: form[key] || '',
      onChange: function (ev) { setField(key, ev.target.value); },
      onBlur: function () { validateField(key); },
      'aria-invalid': hasErr ? 'true' : 'false',
      style: Object.assign({}, INPUT, {
        background: MODAL_INPUT_BG,
        color: MODAL_TEXT,
        borderColor: hasErr ? '#ef4444' : MODAL_BORDER,
        fontSize: 13,
        padding: '7px 9px',
        borderRadius: 8
      })
    };
  }

  function renderField(key, labelText, required, placeholder, hint) {
    var hasErr = Boolean(errors[key]);
    return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 } },
      h('label', { htmlFor: 'wb-set-' + key, style: { fontSize: 12.5, color: MODAL_MUTED } },
        labelText,
        required ? h('span', { style: { color: '#f87171', marginLeft: 3 } }, '*') : null
      ),
      h('input', Object.assign({
        id: 'wb-set-' + key,
        type: 'text',
        placeholder: placeholder || '',
        'aria-required': required ? 'true' : 'false',
        autoComplete: 'off',
        spellCheck: false
      }, inputProps(key))),
      hasErr
        ? h('div', { role: 'alert', style: { fontSize: 12, color: '#f87171' } }, errors[key] === '必填' ? '此项必填' : String(errors[key]))
        : (hint ? h('div', { style: { fontSize: 11.5, color: MODAL_MUTED, lineHeight: 1.45 } }, hint) : null)
    );
  }

  function renderOptions(list, current, onPick) {
    return h('div', { role: 'radiogroup', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 } },
      list.map(function (opt) {
        var active = opt.id === current;
        return h('button', {
          key: opt.id,
          type: 'button',
          role: 'radio',
          'aria-checked': active ? 'true' : 'false',
          disabled: busy || done,
          onClick: function () { onPick(opt.id); },
          style: {
            textAlign: 'left', padding: '8px 10px', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit',
            color: MODAL_TEXT, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2,
            background: active ? 'rgba(59,130,246,0.16)' : MODAL_INPUT_BG,
            border: '1px solid ' + (active ? '#3b82f6' : MODAL_BORDER)
          }
        },
          h('span', { style: { fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 } },
            h('span', {
              'aria-hidden': 'true',
              style: {
                width: 12, height: 12, borderRadius: '50%', display: 'inline-block', boxSizing: 'border-box', flex: '0 0 auto',
                border: '2px solid ' + (active ? '#3b82f6' : '#6b7280'),
                background: active ? '#3b82f6' : 'transparent',
                boxShadow: active ? ('inset 0 0 0 2px ' + MODAL_INPUT_BG) : 'none'
              }
            }),
            opt.label
          ),
          h('span', { style: { fontSize: 11.5, color: MODAL_MUTED, lineHeight: 1.45 } }, opt.desc)
        );
      })
    );
  }

  var tokenWarn = null;
  if (!token) {
    tokenWarn = '未取到写配置口令' + (cfg.token_error ? '（' + String(cfg.token_error) + '）' : '') + '：提交保存会因缺少口令被宿主拒绝（401）。';
  } else if (cfg.token_error) {
    tokenWarn = '宿主口令异常：' + String(cfg.token_error) + '（保存可能返回 401）。';
  }

  var title = first ? 'Waker 看板 · 首次配置' : '看板设置';

  var fieldsGrid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 } },
    isLocal
      ? renderField('filePath', 'status.json 路径（filePath）', true, '<本机目录>/status.json', '本机绝对路径，如 <本机目录>/status.json')
      : [
          h('div', { key: 'f-owner' }, renderField('owner', '仓库所有者（owner）', true, '例如 org-or-user')),
          h('div', { key: 'f-repo' }, renderField('repo', '仓库名（repo）', true, '例如 dsh-status')),
          h('div', { key: 'f-path' }, renderField('path', 'status.json 仓库路径（path）', true, '例如 status/status.json')),
          h('div', { key: 'f-ref' }, renderField('ref', '分支（ref）', true, '例如 main')),
          h('div', { key: 'f-tokenFile' }, renderField('tokenFile', '凭据文件路径（tokenFile）', true, '<本机目录>/token.txt', '只存路径，不存凭据内容；由宿主读取该文件')),
          h('div', { key: 'f-outputDir' }, renderField('outputDir', '输出目录（outputDir）', false, '<本机目录>/output', '可空；导出器产物输出目录，仅存路径'))
        ],
    isLocal
      ? h('div', { key: 'f-outputDir' }, renderField('outputDir', '输出目录（outputDir）', false, '<本机目录>/output', '可空；导出器产物输出目录，仅存路径'))
      : null
  );

  var receiveFields = form.receiveEnabled
    ? h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 } },
        h('div', { key: 'f-rhost' }, renderField('receiveHost', '监听地址（Tailscale IP）', true, '100.x.y.z', '只绑定这个 IP；当前 A 机 100.70.230.115')),
        h('div', { key: 'f-rport' }, renderField('receivePort', '端口（port）', false, '19920', '固定建议 19920；防火墙只放 B 的 Tailscale IP')),
        h('div', { key: 'f-rtok' }, renderField('receiveTokenFile', 'Token 文件路径', true, '<本机目录>/local-push-token.txt', '只读路径；64 位 hex；不进日志/仓库')),
        h('div', { key: 'f-rcache' }, renderField('receiveCachePath', '缓存文件（cachePath）', true, '<本机目录>/received-status.json', 'B 推送后原子写入；A 主轮询读取')),
        h('div', { key: 'f-rstale' }, renderField('receiveStaleMs', '缓存过期（staleMs）', false, '120000', '超过则回退 GitHub；默认 120000'))
      )
    : null;
  var receiveSection = h('div', { style: { border: '1px solid ' + MODAL_BORDER, borderRadius: 9, padding: '8px 10px', background: 'rgba(15,21,36,0.5)', display: 'flex', flexDirection: 'column', gap: 8 } },
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
      h('div', { style: { minWidth: 0 } },
        h('div', { style: { fontSize: 13, fontWeight: 600, color: MODAL_TEXT } }, '本地接收（Tailscale，实验）'),
        h('div', { style: { fontSize: 11.5, color: MODAL_MUTED, lineHeight: 1.5, marginTop: 2 } }, '启用后 A 机只监听上面的 Tailscale IP 与应用 /status，接收 B 机推送；本地缓存为主，过期/失败自动回退 GitHub。端口/路径固定 19920、/status。')
      ),
      h('button', {
        type: 'button',
        disabled: busy || done,
        'aria-pressed': form.receiveEnabled ? 'true' : 'false',
        onClick: function () { setField('receiveEnabled', !form.receiveEnabled); },
        style: Object.assign({}, BTN_SECONDARY, { flex: '0 0 auto', color: form.receiveEnabled ? '#86efac' : MODAL_TEXT, borderColor: form.receiveEnabled ? 'rgba(34,197,94,0.6)' : MODAL_BORDER, fontSize: 12.5, padding: '4px 10px', fontFamily: 'inherit' })
      }, form.receiveEnabled ? '已启用 · 点击关闭' : '未启用 · 点击启用')
    ),
    receiveFields
  );
  var verifyFailBox = verifyErrors ? h('div', { role: 'alert', style: { background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.45)', borderRadius: 9, padding: '9px 11px', display: 'flex', flexDirection: 'column', gap: 6 } },
    h('div', { style: { fontSize: 13, fontWeight: 600, color: '#fca5a5' } }, '配置已保存，但校验未通过：'),
    h('ul', { style: { margin: 0, paddingLeft: 18, fontSize: 12.5, color: '#fecaca', lineHeight: 1.6, wordBreak: 'break-word', overflowWrap: 'anywhere' } },
      verifyErrors.map(function (m, i) { return h('li', { key: 've' + i }, m); })
    ),
    h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
      h('button', {
        type: 'button',
        onClick: function () {
          setVerifyErrors(null);
          if (dialogRef.current) { try { dialogRef.current.scrollTop = 0; } catch (e) {} }
        },
        style: Object.assign({}, BTN_SECONDARY, { color: MODAL_TEXT, borderColor: MODAL_BORDER, fontSize: 12.5, padding: '4px 12px' })
      }, '留在此处修改'),
      h('button', {
        type: 'button',
        onClick: function () { if (props.onEnterBoard) props.onEnterBoard(); },
        style: Object.assign({}, BTN_SECONDARY, { color: MODAL_TEXT, borderColor: MODAL_BORDER, fontSize: 12.5, padding: '4px 12px' })
      }, '仍进入看板')
    )
  ) : null;

  var primaryLabel = busy
    ? (busyPhase === 'verify' ? '校验中…' : '保存中…')
    : (done ? '校验通过' : (verifyErrors ? '重新保存并校验' : '保存并校验'));

  var footer = h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', paddingTop: 2 } },
    h('span', { style: { fontSize: 12, color: done ? '#86efac' : MODAL_MUTED, flex: '1 1 180px', minWidth: 0, lineHeight: 1.5 } },
      first
        ? (done ? '校验通过，正在进入看板…' : '首次配置需保存并校验后进入看板')
        : (done ? '校验通过，正在进入看板…' : '保存后将立即调用校验（POST verify）')
    ),
    h('div', { style: { display: 'flex', gap: 8, flex: '0 0 auto' } },
      (!first && !done)
        ? h('button', {
            type: 'button',
            disabled: busy,
            onClick: requestClose,
            style: Object.assign({}, BTN_SECONDARY, { color: MODAL_TEXT, borderColor: MODAL_BORDER, opacity: busy ? 0.5 : 1, fontFamily: 'inherit' })
          }, '取消')
        : null,
      h('button', {
        type: 'button',
        disabled: busy || done,
        onClick: doSave,
        style: Object.assign({}, BTN_PRIMARY, { opacity: (busy || done) ? 0.65 : 1, cursor: (busy || done) ? 'default' : 'pointer', fontFamily: 'inherit' })
      }, primaryLabel)
    )
  );

  var panel = h('div', {
    ref: dialogRef,
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': title,
    tabIndex: -1,
    onMouseDown: function (ev) { ev.stopPropagation(); },
    style: {
      width: 'min(680px, 100%)', maxHeight: 'calc(100vh - 32px)', overflowY: 'auto', overscrollBehavior: 'contain',
      background: MODAL_BG, color: MODAL_TEXT, border: '1px solid ' + MODAL_BORDER, borderRadius: 14,
      boxShadow: '0 24px 64px rgba(0,0,0,0.55)', padding: '18px 20px 16px', boxSizing: 'border-box',
      position: 'relative', display: 'flex', flexDirection: 'column', gap: 12, outline: 'none'
    }
  },
    h('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 } },
      h('div', { style: { minWidth: 0 } },
        h('h2', { style: { margin: 0, fontSize: 17, fontWeight: 700 } }, title),
        first
          ? h('div', { style: { fontSize: 12, color: MODAL_MUTED, marginTop: 3, lineHeight: 1.5 } }, '尚未完成看板配置：请选择部署形态与数据通道，填写后「保存并校验」。')
          : null
      ),
      first
        ? null
        : h('button', {
            type: 'button',
            onClick: requestClose,
            disabled: busy || done,
            'aria-label': '关闭设置',
            style: { flex: '0 0 auto', width: 28, height: 28, borderRadius: 8, border: '1px solid ' + MODAL_BORDER, background: 'transparent', color: MODAL_MUTED, cursor: (busy || done) ? 'default' : 'pointer', fontSize: 16, lineHeight: 1, padding: 0, opacity: busy ? 0.5 : 1 }
          }, '×')
    ),
    topError ? h('div', { role: 'alert', style: { background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.45)', borderRadius: 9, padding: '8px 11px', color: '#fca5a5', fontSize: 13, lineHeight: 1.5, wordBreak: 'break-word', overflowWrap: 'anywhere' } }, topError) : null,
    done ? h('div', { role: 'status', style: { background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.45)', borderRadius: 9, padding: '8px 11px', color: '#86efac', fontSize: 13, lineHeight: 1.5 } }, '保存并校验通过，正在进入看板…') : null,
    verifyFailBox,
    confirmDiscard ? h('div', { role: 'alertdialog', 'aria-label': '放弃未保存的修改？', style: { background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.45)', borderRadius: 9, padding: '8px 11px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', fontSize: 13, color: '#fcd34d' } },
      h('span', null, '放弃未保存的修改？'),
      h('div', { style: { display: 'flex', gap: 6, flex: '0 0 auto' } },
        h('button', { type: 'button', onClick: function () { setConfirmDiscard(false); }, style: Object.assign({}, BTN_SECONDARY, { color: MODAL_TEXT, borderColor: MODAL_BORDER, fontSize: 12.5, padding: '4px 10px', fontFamily: 'inherit' }) }, '继续编辑'),
        h('button', { type: 'button', onClick: function () { if (props.onClose) props.onClose(); }, style: Object.assign({}, BTN_SECONDARY, { color: '#fca5a5', borderColor: 'rgba(239,68,68,0.5)', fontSize: 12.5, padding: '4px 10px', fontFamily: 'inherit' }) }, '放弃并关闭')
      )
    ) : null,
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
      h('div', { style: { fontSize: 13, fontWeight: 600 } }, '部署形态'),
      renderOptions(FORM_OPTIONS, form.form, pickForm)
    ),
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
      h('div', { style: { fontSize: 13, fontWeight: 600 } }, '数据通道'),
      renderOptions(CHANNEL_OPTIONS, form.channel, pickChannel),
      form.channel === 'gitee'
        ? h('div', { style: { fontSize: 12, color: '#fcd34d', lineHeight: 1.5 } }, 'Gitee 适配器已实现但未实测（TODO-冒烟）；校验失败时请先改用 GitHub 或本地文件通道。')
        : null
    ),
    fieldsGrid,
    receiveSection,
    h('details', { style: { border: '1px solid ' + MODAL_BORDER, borderRadius: 9, padding: '8px 10px', background: 'rgba(15,21,36,0.5)' } },
      h('summary', { style: { cursor: 'pointer', fontSize: 13, fontWeight: 600, color: MODAL_TEXT } }, '写配置口令（X-Waker-Board-Token）'),
      h('div', { style: { marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 } },
        tokenWarn ? h('div', { role: 'alert', style: { fontSize: 12.5, color: '#fbbf24', background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.4)', borderRadius: 7, padding: '6px 8px', lineHeight: 1.5, wordBreak: 'break-word' } }, tokenWarn) : null,
        h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', minWidth: 0 } },
          h('code', { style: { flex: '1 1 auto', minWidth: 0, fontSize: 12, fontFamily: 'monospace', wordBreak: 'break-all', background: MODAL_INPUT_BG, border: '1px solid ' + MODAL_BORDER, borderRadius: 6, padding: '5px 7px', color: token ? '#93c5fd' : MODAL_MUTED } }, token || '（无口令）'),
          token ? h(CopyButton, { text: token }) : null
        ),
        h('div', { style: { fontSize: 11.5, color: MODAL_MUTED, lineHeight: 1.5 } }, '口令由宿主生成并随 config.json 保存，仅用于本机写配置校验（请求头 x-waker-board-token），不是账号凭据。')
      )
    ),
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '6px 10px', borderRadius: 8, background: 'rgba(15,21,36,0.5)', border: '1px solid ' + MODAL_BORDER, fontSize: 12.5, color: MODAL_MUTED, flexWrap: 'wrap' } },
      h('span', null, '每 30 秒自动检查（pollMs 30000）'),
      h('span', { style: { fontSize: 11.5 } }, '只存凭据文件路径，不存凭据内容')
    ),
    footer
  );

  return h('div', {
    onMouseDown: function (ev) {
      if (ev.target === ev.currentTarget) requestClose();
    },
    style: {
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000,
      background: 'rgba(6,10,20,0.62)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 16, boxSizing: 'border-box'
    }
  }, panel);
}

// ---------- 主面板：整页铺满（宽屏左栏 + 右栏，窄屏顶部横滑条 + 单列） ----------

function WakerBoardPanel() {
  var narrow = useIsNarrow();

  var stCfg = useState({ loading: true, data: null, error: null });
  var cfgState = stCfg[0];
  var setCfgState = stCfg[1];
  var stView = useState(null);
  var view = stView[0];
  var setView = stView[1];
  var stLoadErr = useState(null);
  var loadErr = stLoadErr[0];
  var setLoadErr = stLoadErr[1];
  var stBusy = useState(false);
  var isBusy = stBusy[0];
  var setIsBusy = stBusy[1];
  var stModal = useState(null);
  var modal = stModal[0];
  var setModal = stModal[1];
  var stSelected = useState('');
  var selected = stSelected[0];
  var setSelected = stSelected[1];
  var stHistSeq = useState(0);
  var histSeq = stHistSeq[0];
  var setHistSeq = stHistSeq[1];

  var aliveRef = useRef(true);
  var busyRef = useRef(false);
  var autoOpenedRef = useRef(false);
  var initialLoadedRef = useRef(false);

  function fetchConfig(silent) {
    if (!silent) {
      setCfgState(function (p) { return { loading: true, data: p.data, error: null }; });
    }
    fetch(API_BASE + 'config', { cache: 'no-store' })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: 'HTTP ' + r.status }; });
      })
      .then(function (j) {
        if (!aliveRef.current) return;
        var okPayload = j && typeof j === 'object' && (
          typeof j.complete === 'boolean' || typeof j.exists === 'boolean' ||
          typeof j.path === 'string' || (j.config && typeof j.config === 'object')
        );
        if (!okPayload) {
          var msg = (j && j.error) ? String(j.error) : '配置接口返回格式异常';
          setCfgState(function (p) { return { loading: false, data: p.data, error: msg }; });
          return;
        }
        setCfgState({ loading: false, data: j, error: null });
      })
      .catch(function (e) {
        if (!aliveRef.current) return;
        setCfgState(function (p) { return { loading: false, data: p.data, error: String((e && e.message) || e) }; });
      });
  }

  function load(manual) {
    if (manual) {
      if (busyRef.current) return;
      busyRef.current = true;
      setIsBusy(true);
    }
    var stateUrl = manual ? (API_BASE + 'refresh') : (API_BASE + 'state');
    var stateOpts = manual ? { method: 'POST', cache: 'no-store' } : { cache: 'no-store' };
    fetch(stateUrl, stateOpts)
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: 'HTTP ' + r.status }; });
      })
      .then(function (j) {
        if (!aliveRef.current) return;
        if (!j || j.ok === false) {
          setLoadErr((j && j.error) ? String(j.error) : '取数失败');
          if (manual) { busyRef.current = false; setIsBusy(false); }
          return;
        }
        setLoadErr(null);
        setView(function (prev) {
          var prevSnap = (prev && prev.snapshot) ? prev.snapshot : null;
          var newSnap = (j.snapshot && typeof j.snapshot === 'object') ? j.snapshot : null;
          return { t: new Date().toISOString(), body: j, snapshot: newSnap || prevSnap };
        });
        if (manual) {
          busyRef.current = false;
          setIsBusy(false);
          setHistSeq(function (n) { return n + 1; });
        }
      })
      .catch(function (e) {
        if (!aliveRef.current) return;
        setLoadErr(String((e && e.message) || e));
        if (manual) { busyRef.current = false; setIsBusy(false); }
      });
  }

  useEffect(function () {
    aliveRef.current = true;
    fetchConfig(false);
    return function () { aliveRef.current = false; };
  }, []);

  var cfgData = cfgState.data;
  var cfgComplete = Boolean(cfgData && cfgData.complete === true);
  var cfgLoading = cfgState.loading && !cfgData;

  useEffect(function () {
    if (cfgComplete && !initialLoadedRef.current) {
      initialLoadedRef.current = true;
      load(false);
    }
  }, [cfgComplete]);

  useEffect(function () {
    if (cfgState.loading || cfgState.error) return;
    var d = cfgState.data;
    if (!d || d.complete === true) return;
    if (autoOpenedRef.current) return;
    autoOpenedRef.current = true;
    setModal({ first: true });
  }, [cfgState]);

  useEffect(function () {
    if (!cfgComplete || modal) return undefined;
    var timer = setInterval(function () { load(false); }, 30000);
    return function () { clearInterval(timer); };
  }, [cfgComplete, modal]);

  function openSettings() { setModal({ first: false }); }
  function closeSettings() { setModal(null); }
  function enterBoard() {
    initialLoadedRef.current = true;
    setModal(null);
    fetchConfig(true);
    load(true);
  }
  function handleTokenSync(t) {
    setCfgState(function (p) {
      if (!p.data) return p;
      var d = Object.assign({}, p.data);
      d.token = t;
      d.token_error = null;
      if (d.config && typeof d.config === 'object') d.config = Object.assign({}, d.config, { token: t });
      return Object.assign({}, p, { data: d });
    });
  }
  function selectRole(role) {
    setSelected(role);
  }

  // 选中角色：会话内保留；若该角色不在当前 wakers 里则回退到首行（不写死顺序/数量）。
  var snap = (view && view.snapshot) ? view.snapshot : null;
  var wakers = (snap && Array.isArray(snap.wakers)) ? snap.wakers : [];
  var activeRole = '';
  var i;
  for (i = 0; i < wakers.length; i++) {
    if (wakers[i] && wakers[i].role === selected) { activeRole = selected; break; }
  }
  if (!activeRole && wakers.length) activeRole = (wakers[0] && wakers[0].role) || '';
  var activeWaker = null;
  for (i = 0; i < wakers.length; i++) {
    if (wakers[i] && wakers[i].role === activeRole) { activeWaker = wakers[i]; break; }
  }
  var exporter = (snap && snap.exporter) ? snap.exporter : null;
  var exporterOnline = Boolean(exporter && exporter.online === true);
  var exporterOffline = Boolean(exporter && exporter.online === false);
  var activeInfo = activeWaker ? wakerDisplayInfo(activeWaker, exporterOffline) : null;

  var cfgInner = (cfgData && cfgData.config && typeof cfgData.config === 'object') ? cfgData.config : {};
  var FORM_LABELS = { single: '单机', dual: '双机', custom: '自定义' };
  var channelText = cfgComplete
    ? (channelLabel(cfgInner.channel || 'github') + (cfgInner.form ? ' · ' + (FORM_LABELS[cfgInner.form] || cfgInner.form) : ''))
    : '-';

  var cfgHint = (cfgState.error && cfgData) ? h('div', { role: 'status', style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 10, fontSize: 12.5, color: '#fbbf24', background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.35)', borderRadius: 9, padding: '6px 10px', lineHeight: 1.5 } },
    h('span', { style: { minWidth: 0, wordBreak: 'break-word', overflowWrap: 'anywhere' } }, '配置刷新失败：' + cfgState.error),
    h('button', {
      type: 'button',
      onClick: function () { fetchConfig(true); },
      style: Object.assign({}, BTN_SECONDARY, { color: '#fcd34d', borderColor: 'rgba(245,158,11,0.4)', fontSize: 12, padding: '2px 10px', fontFamily: 'inherit', flex: '0 0 auto' })
    }, '重试')
  ) : null;

  var header = h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10, minWidth: 0 } },
    h('h1', { style: { margin: 0, fontSize: 18, fontWeight: 700, lineHeight: 1.35, minWidth: 0 } }, activeRole ? roleLabelOf(activeRole) : 'Waker 派单看板'),
    activeInfo ? h(StatusTag, { color: activeInfo.shownMeta.color, label: activeInfo.shownMeta.label }) : null,
    exporter
      ? (exporterOnline
          ? h(StatusTag, { color: '#22c55e', label: '导出器在线' })
          : h(StatusTag, { color: '#9ca3af', label: '导出器离线' + (exporter.age_s != null ? ' · ' + exporter.age_s + 's 未心跳' : '') }))
      : null,
    h('span', { style: { flex: '1 1 auto' } }),
    !view ? h('button', {
      type: 'button',
      onClick: openSettings,
      disabled: Boolean(modal),
      'aria-label': '打开看板设置',
      style: Object.assign({}, BTN_SECONDARY, {
        fontSize: 12.5, padding: '5px 12px', fontFamily: 'inherit', flex: '0 0 auto',
        opacity: modal ? 0.6 : 1,
        cursor: modal ? 'default' : 'pointer'
      })
    }, '⚙ 设置') : null,
    h('button', {
      type: 'button',
      onClick: function () { load(true); },
      disabled: isBusy || !cfgComplete || Boolean(modal),
      'aria-label': '立即刷新',
      style: Object.assign({}, BTN_SECONDARY, {
        fontSize: 12.5, padding: '5px 12px', fontFamily: 'inherit', flex: '0 0 auto',
        opacity: (isBusy || !cfgComplete || Boolean(modal)) ? 0.6 : 1,
        cursor: (isBusy || !cfgComplete || Boolean(modal)) ? 'default' : 'pointer'
      })
    }, isBusy ? '刷新中…' : '立即刷新')
  );

  var errBar = loadErr ? h('div', { role: 'alert', style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 10, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.45)', borderRadius: 10, padding: '8px 11px', color: '#f87171', fontSize: 13, lineHeight: 1.5, minWidth: 0 } },
    h('span', { style: { minWidth: 0, wordBreak: 'break-word', overflowWrap: 'anywhere' } }, '取数问题：' + loadErr),
    h('button', {
      type: 'button',
      onClick: function () { load(true); },
      disabled: isBusy,
      style: Object.assign({}, BTN_SECONDARY, { color: '#fca5a5', borderColor: 'rgba(239,68,68,0.5)', fontSize: 12.5, padding: '3px 12px', fontFamily: 'inherit', flex: '0 0 auto' })
    }, isBusy ? '重试中…' : '重试')
  ) : null;

  var firstLoadingNode = h('div', { style: Object.assign({}, CARD, { padding: '18px 16px', display: 'flex', flexDirection: 'column', gap: 8 }) },
    h('div', { style: MUTED }, '加载中…'),
    h('div', { style: { height: 14, width: '38%', borderRadius: 6, background: 'rgba(128,128,128,0.16)' } }),
    h('div', { style: { height: 40, width: '100%', borderRadius: 8, background: 'rgba(128,128,128,0.12)' } }),
    h('div', { style: { height: 40, width: '100%', borderRadius: 8, background: 'rgba(128,128,128,0.12)' } })
  );

  var guide = h('div', { style: Object.assign({}, CARD, { padding: '28px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, textAlign: 'center' }) },
    h('div', { style: { fontSize: 16, fontWeight: 700 } }, '先完成设置'),
    h('div', { style: Object.assign({}, MUTED, { maxWidth: 420, lineHeight: 1.6, fontSize: 13 }) }, '当前尚未完成看板配置。打开设置，选择部署形态与数据通道并保存校验后，这里会显示各 Waker 的最新派单与历史记录。'),
    h('button', {
      type: 'button',
      onClick: openSettings,
      style: Object.assign({}, BTN_PRIMARY, { fontFamily: 'inherit' })
    }, '打开设置')
  );

  var cfgErrBlock = h('div', { style: Object.assign({}, CARD, { borderColor: 'rgba(239,68,68,0.45)', background: 'rgba(239,68,68,0.10)', display: 'flex', flexDirection: 'column', gap: 8 }) },
    h('div', { style: { color: '#f87171', fontSize: 13.5, fontWeight: 600 } }, '配置读取失败'),
    h('div', { style: { color: '#fca5a5', fontSize: 12.5, lineHeight: 1.5, wordBreak: 'break-word', overflowWrap: 'anywhere' } }, cfgState.error || '未知错误'),
    h('div', { style: { display: 'flex', gap: 8 } },
      h('button', {
        type: 'button',
        onClick: function () { fetchConfig(false); },
        style: Object.assign({}, BTN_SECONDARY, { color: '#fca5a5', borderColor: 'rgba(239,68,68,0.5)', fontFamily: 'inherit' })
      }, '重试')
    )
  );

  var mainChildren;
  if (cfgLoading) {
    mainChildren = [h('div', { key: 'loading', style: Object.assign({}, CARD, { padding: '18px 16px' }) }, h('span', { style: MUTED }, '加载中…'))];
  } else if (cfgState.error && !cfgData) {
    mainChildren = [h('div', { key: 'cfgerr', style: { marginBottom: 10 } }, h('h1', { style: { margin: '0 0 10px', fontSize: 18, fontWeight: 700 } }, 'Waker 派单看板')), h('div', { key: 'cfgerrbox' }, cfgErrBlock)];
  } else if (!cfgComplete) {
    mainChildren = [
      h('div', { key: 'h', style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 } },
        h('h1', { style: { margin: 0, fontSize: 18, fontWeight: 700 } }, 'Waker 派单看板'),
        h(StatusTag, { color: '#9ca3af', label: '尚未配置' })
      ),
      cfgHint ? h('div', { key: 'cfghint' }, cfgHint) : null,
      h('div', { key: 'guide' }, guide)
    ];
  } else {
    mainChildren = [h('div', { key: 'top', style: { minWidth: 0, flex: '0 0 auto' } }, header, cfgHint, errBar)];
    if (!view) {
      mainChildren.push(h('div', { key: 'noview', style: { minWidth: 0, flex: '0 0 auto' } },
        loadErr
          ? h('div', { style: Object.assign({}, CARD, { padding: '20px 16px', display: 'flex', flexDirection: 'column', gap: 6 }) },
              h('div', { style: { fontSize: 13.5, fontWeight: 600 } }, '尚未取到数据'),
              h('div', { style: Object.assign({}, MUTED, { lineHeight: 1.5 }) }, '请点击「重试」或右上角「立即刷新」重新取数；配置有误可点右上角「⚙ 设置」调整。')
            )
          : firstLoadingNode
      ));
    } else {
      var viewT = view.t;
      var bodyFetchedAt = (view.body && view.body.fetched_at) ? view.body.fetched_at : null;
      mainChildren.push(h('div', { key: 'cards', style: { display: 'grid', gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : 'minmax(0, 1.4fr) minmax(0, 0.8fr)', gap: 12, alignItems: 'start', marginBottom: 12, minWidth: 0, flex: '0 0 auto' } },
        h(LatestCard, { w: activeWaker, snapExists: Boolean(snap), forceOffline: exporterOffline }),
        h(ConnCard, { exporter: exporter, fetchedAt: bodyFetchedAt || viewT, channelText: channelText, account: snap && snap.account ? snap.account : null, onOpenSettings: openSettings })
      ));
      mainChildren.push(h('div', { key: 'hist', style: { flex: '1 0 auto', display: 'flex', flexDirection: 'column', marginBottom: 12, minWidth: 0 } },
        h(HistorySection, { role: activeRole, roleLabel: activeRole ? roleLabelOf(activeRole) : '', reloadSeq: histSeq, narrow: narrow })
      ));
      mainChildren.push(h('div', { key: 'foot', style: { flex: '0 0 auto', minWidth: 0 } },
        h(BoardFoot, { snap: snap, viewT: viewT, fetchedAt: bodyFetchedAt })
      ));
    }
  }

  var rightCol = h('div', {
    role: 'main',
    style: {
      flex: '1 1 auto', minWidth: 0, minHeight: 0,
      padding: narrow ? '10px 10px 14px' : '14px 18px 12px',
      boxSizing: 'border-box',
      display: 'flex', flexDirection: 'column',
      overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain',
      WebkitOverflowScrolling: 'touch'
    }
  }, mainChildren);

  var leftCol;
  if (cfgLoading || (cfgComplete && !view && !loadErr)) {
    leftCol = h(SidebarLoading, { narrow: narrow });
  } else if (cfgComplete && view) {
    if (narrow) {
      leftCol = h(WakerStrip, { wakers: wakers, selectedRole: activeRole, forceOffline: exporterOffline, onSelect: selectRole });
    } else {
      leftCol = h(WakerSidebar, { wakers: wakers, snap: snap, fetchedAt: view && view.body ? view.body.fetched_at : null, selectedRole: activeRole, forceOffline: exporterOffline, onSelect: selectRole });
    }
  } else if (narrow) {
    leftCol = h('div', { style: { flex: '0 0 auto', padding: '10px 12px', borderBottom: '1px solid rgba(128,128,128,0.22)' } }, h('span', { style: MUTED }, cfgComplete ? '暂无数据' : '尚未配置'));
  } else {
    leftCol = h('aside', { 'aria-label': 'Waker 列表', style: { flex: '0 0 240px', width: 240, minHeight: 0, boxSizing: 'border-box', borderRight: '1px solid rgba(128,128,128,0.22)', padding: '14px 14px', overflow: 'hidden' } },
      h('div', { style: { fontSize: 12.5, fontWeight: 700, letterSpacing: '0.04em', color: MUTED.color } }, 'Waker 派单看板'),
      h('div', { style: Object.assign({}, MUTED, { marginTop: 10 }) }, cfgComplete ? '暂无数据' : '尚未配置')
    );
  }

  // 根容器不写死视口高度：父级为 display:contents，本节点直接作为宿主 mainPanel 纵向 flex 子项撑满剩余高度。
  var root = h('div', {
    style: {
      width: '100%', boxSizing: 'border-box',
      height: 'auto', minHeight: 0, maxHeight: 'none', flex: '1 1 auto',
      overflow: 'hidden',
      display: 'flex', flexDirection: narrow ? 'column' : 'row', alignItems: 'stretch', minWidth: 0
    }
  }, leftCol, rightCol);

  var modalEl = (modal && cfgData) ? h(SettingsModal, {
    key: modal.first ? 'first' : 'normal',
    first: Boolean(modal.first),
    cfg: cfgData,
    onClose: closeSettings,
    onEnterBoard: enterBoard,
    onTokenSync: handleTokenSync
  }) : null;

  return h(react.Fragment, null, root, modalEl);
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
