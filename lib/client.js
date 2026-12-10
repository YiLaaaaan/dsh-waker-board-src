window.__ModuleLoader__.load({id:"dsh-waker-board",factory:function(require){
var module = { exports: {} };
var exports = module.exports;
Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
var react = require('react');
var useState = react.useState;
var useEffect = react.useEffect;
var useCallback = react.useCallback;
var h = react.createElement;

var ROLE_LABELS = { product: '产品顾问', frontend: '前端', backend: '后端', qa: '测试' };
var STATE_META = {
  done: { color: '#22c55e', label: '已完成' },
  running: { color: '#3b82f6', label: '运行中' },
  queued: { color: '#9ca3af', label: '排队中' },
  failed: { color: '#ef4444', label: '失败' },
  waiting_human: { color: '#eab308', label: '等你确认' },
  unknown: { color: '#9ca3af', label: '未知' },
  never: { color: '#4b5563', label: '无记录' },
  exporter_offline: { color: '#4b5563', label: '陈旧' }
};
var CARD = { border: '1px solid rgba(128,128,128,0.28)', borderRadius: 8, padding: '8px 10px' };
var MUTED = { color: 'rgba(128,128,128,0.85)', fontSize: 12 };

function fmtTime(iso) {
  if (!iso) return '-';
  var d = new Date(iso);
  return isNaN(d.getTime()) ? String(iso) : d.toLocaleTimeString();
}
function fmtDuration(ms) {
  if (!ms || ms < 0 || !isFinite(ms)) return '';
  if (ms < 60000) return Math.round(ms / 1000) + 's';
  return Math.floor(ms / 60000) + 'm' + Math.round((ms % 60000) / 1000) + 's';
}
function elapsedMin(iso) {
  if (!iso) return null;
  var t = new Date(iso).getTime();
  if (isNaN(t)) return null;
  return Math.max(0, Math.round((Date.now() - t) / 60000));
}

function WakerRow(w) {
  var meta = STATE_META[w.state] || STATE_META.unknown;
  var needYou = w.flags && w.flags.indexOf('need_you') >= 0;
  var longRunning = w.flags && w.flags.indexOf('running_long') >= 0;
  var border = needYou || longRunning ? '1px solid rgba(234,179,8,0.65)' : CARD.border;
  var l = w.latest || {};
  var dur = l.duration_ms || (l.started_at && l.finished_at ? new Date(l.finished_at) - new Date(l.started_at) : null);
  var arts = l.artifacts;
  var artText = null;
  if (Array.isArray(arts) && arts.length) artText = arts.map(function (a) { return a && a.path ? a.path : String(a); }).join('  ');
  else if (typeof arts === 'string' && arts) artText = arts;
  return h('div', { key: w.role, style: Object.assign({}, CARD, { border: border, opacity: w.state === 'never' ? 0.6 : 1 }) },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
      h('span', { style: { width: 10, height: 10, borderRadius: 5, background: meta.color, display: 'inline-block', flex: '0 0 auto' } }),
      h('b', null, ROLE_LABELS[w.role] || w.role),
      h('span', { style: { color: meta.color, fontSize: 13 } }, meta.label),
      dur ? h('span', { style: MUTED }, '历时 ' + fmtDuration(dur)) : null,
      w.dispatch && w.dispatch.session_key ? h('span', { style: Object.assign({}, MUTED, { marginLeft: 'auto', fontFamily: 'monospace' }) }, w.dispatch.session_key) : null
    ),
    l.session_title ? h('div', { style: Object.assign({}, MUTED, { marginTop: 3 }) }, l.session_title) : null,
    l.started_at ? h('div', { style: Object.assign({}, MUTED, { marginTop: 2 }) },
      fmtTime(l.started_at) + ' → ' + (l.finished_at ? fmtTime(l.finished_at) : '进行中' + (w.state === 'running' && elapsedMin(l.started_at) !== null ? ' (' + elapsedMin(l.started_at) + '分钟)' : ''))
    ) : null,
    w.dispatch && w.dispatch.invocation_id ? h('div', { style: Object.assign({}, MUTED, { fontFamily: 'monospace', marginTop: 2 }) },
      'inv ' + String(w.dispatch.invocation_id).slice(0, 8) + (w.dispatch.at ? '  派单 ' + fmtTime(w.dispatch.at) : '')
    ) : null,
    artText ? h('div', { style: Object.assign({}, MUTED, { marginTop: 2, wordBreak: 'break-all' }) }, '产物: ' + artText) : null,
    w.latest && !w.latest.summary && w.state !== 'never' ? h('div', { style: Object.assign({}, MUTED, { marginTop: 2 }) }, '摘要: B机不可提供') : null
  );
}

function WakerBoardPanel() {
  var data = useState(null); var view = data[0]; var setView = data[1];
  var busy = useState(false); var isBusy = busy[0]; var setBusy = busy[1];
  var load = useCallback(function (refresh) {
    setBusy(true);
    var path = refresh ? 'api/waker-board/refresh' : 'api/waker-board/state';
    fetch(path, refresh ? { method: 'POST' } : undefined)
      .then(function (r) { return r.json(); })
      .then(function (j) { setView({ t: Date.now(), body: j }); })
      .catch(function (e) { setView({ t: Date.now(), body: { ok: false, error: String((e && e.message) || e) } }); })
      .finally(function () { setBusy(false); });
  }, []);
  useEffect(function () {
    load(false);
    var timer = setInterval(function () { load(false); }, 30000);
    return function () { clearInterval(timer); };
  }, [load]);
  var body = view && view.body;
  var snap = body && body.snapshot;
  var exporter = snap && snap.exporter;
  var pill = !body ? { color: '#9ca3af', text: '加载中…' }
    : exporter && exporter.online ? { color: '#22c55e', text: 'B 机在线 · ' + exporter.age_s + 's 前刷新' }
    : snap ? { color: '#eab308', text: 'B 机导出器离线' + (snap.generated_at ? ' · 最后 ' + new Date(snap.generated_at).toLocaleString() : '') }
    : { color: '#ef4444', text: '无数据' };
  return h('div', { style: { padding: 16, display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 720 } },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
      h('h2', { style: { margin: 0, fontSize: 16 } }, 'Waker 派单看板'),
      h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: pill.color } },
        h('span', { style: { width: 8, height: 8, borderRadius: 4, background: pill.color, display: 'inline-block' } }), pill.text),
      h('button', {
        style: { marginLeft: 'auto', padding: '3px 12px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', cursor: isBusy ? 'default' : 'pointer' },
        disabled: isBusy, onClick: function () { load(true); }
      }, isBusy ? '刷新中…' : '立即刷新')
    ),
    body && body.error ? h('div', { style: { background: 'rgba(239,68,68,0.12)', color: '#f87171', borderRadius: 6, padding: '6px 10px', fontSize: 13 } }, '取数问题: ' + body.error) : null,
    snap && snap.wakers ? snap.wakers.map(WakerRow) : h('div', { style: MUTED }, snap ? 'status.json 无 wakers 行' : '等待首轮拉取…'),
    view ? h('div', { style: Object.assign({}, MUTED, { marginTop: 4 }) }, '本视图取回于 ' + new Date(view.t).toLocaleTimeString() + (body && body.fetched_at ? ' · 宿主轮询于 ' + fmtTime(body.fetched_at) : '')) : null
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
  }, 'waker-board: panel registration');
}

exports.apply = apply;
exports.inject = inject;
return module.exports;
}});
