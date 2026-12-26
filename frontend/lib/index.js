import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join as joinPath } from 'node:path';
import { randomBytes } from 'node:crypto';
import { CHANNELS, isConfigComplete, isLocalReceiveReady, pickSource, fetchMonthSlices } from './github-source.js';
import { startLocalReceiver, readLocalReceiveCache } from './local-receive.js';
import { validate, decorate, decorateHistory, decorateAccount, joinDispatch, mergeHistory, summarizeHistory, monthKeysForRange, rangeDays } from './store.js';

/**
 * dsh-waker-board 宿主半边 v2：
 *  - 按通道（github | gitee | local-file）定时轮询 status.json（B 机导出器写入）；
 *  - 经 /api/waker-board/{state,refresh} 供浏览器半边取用；
 *  - 经 /api/waker-board/{config,verify} 支撑首绑向导（配置写 ~/.dsh/waker-board/config.json，
 *    凭据只存路径不存内容，运行期由配置注入读取）。
 *  - 写接口防护（二轮整改 P3-6）：POST /api/waker-board/config 要求请求头 X-Waker-Board-Token，
 *    值取自 config.json 的 token 字段（首次 GET /api/waker-board/config 时生成并落盘，
 *    向导第 ③ 步展示）；缺失或不匹配返回 401。GET /state 只读接口维持匿名。
 */

const CONFIG_PATH = process.env.WAKER_BOARD_CONFIG || joinPath(homedir(), '.dsh', 'waker-board', 'config.json');

// 写接口口令头（Node 侧 header 键统一小写）。48 位 hex，由 randomBytes(24) 生成。
const TOKEN_HEADER = 'x-waker-board-token';
const TOKEN_MIN_LEN = 32;

export const name = 'waker-board';
export const inject = ['webServer'];

function strOr(v, fallback) {
  return typeof v === 'string' && v.length > 0 ? v : fallback;
}

function normalizeLocalReceive(L) {
  const x = (L && typeof L === 'object' && !Array.isArray(L)) ? L : {};
  const portNum = Number(x.port);
  const stale = Number(x.staleMs);
  return {
    enabled: x.enabled === true,
    host: typeof x.host === 'string' ? x.host.trim() : '',
    port: Number.isFinite(portNum) && portNum > 0 && portNum <= 65535 ? Math.floor(portNum) : 19920,
    path: typeof x.path === 'string' && x.path.trim() ? (x.path.trim().startsWith('/') ? x.path.trim() : '/' + x.path.trim()) : '/status',
    tokenFile: typeof x.tokenFile === 'string' ? x.tokenFile.trim() : '',
    cachePath: typeof x.cachePath === 'string' ? x.cachePath.trim() : '',
    staleMs: Number.isFinite(stale) && stale > 0 ? Math.max(10000, Math.floor(stale)) : 120000,
  };
}

function normalizeConfig(c) {
  return {
    channel: CHANNELS.includes(c.channel) ? c.channel : 'github', // v1 旧 config 无 channel → github
    owner: strOr(c.owner, null),
    repo: strOr(c.repo, null),
    path: strOr(c.path, 'status.json'),
    ref: strOr(c.ref, 'main'),
    tokenFile: strOr(c.tokenFile, null),
    filePath: strOr(c.filePath, null),
    outputDir: strOr(c.outputDir, null),
    form: strOr(c.form, null),
    log: strOr(c.log, null),
    token: strOr(c.token, null), // 写接口口令（非凭据；只用于本机 API 防伪）
    pollMs: Math.max(10000, Number(c.pollMs) || 30000),
    localReceive: normalizeLocalReceive(c.localReceive),
  };
}

function loadConfig() {
  const c = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  return normalizeConfig(c);
}

// 宽松读取 config.json 原文对象；不存在/损坏按空对象处理（写盘时整体重建）。
function readConfigRaw() {
  try {
    const c = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
    return c && typeof c === 'object' && !Array.isArray(c) ? c : {};
  } catch (e) {
    return {};
  }
}

// 写接口口令：已有合法 token 直接返回；缺失则生成并合并落盘（幂等）。
// 生成时机 = 首次 GET /api/waker-board/config（向导第 ③ 步打开时展示给用户）。
function ensureWriteToken() {
  const current = readConfigRaw();
  if (typeof current.token === 'string' && current.token.length >= TOKEN_MIN_LEN) return current.token;
  const token = randomBytes(24).toString('hex');
  const next = Object.assign({}, current, { token: token });
  mkdirSync(dirname(CONFIG_PATH), { recursive: true });
  writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return token;
}

// 回给同机面板的配置视图。tokenFile / filePath 是用户自己填写的路径（只存路径，不含凭据内容）。
// token 是写接口口令（48 位 hex，非凭据），回显给向导第 ③ 步展示。
function publicConfig(cfg) {
  if (!cfg) return null;
  return {
    channel: cfg.channel,
    owner: cfg.owner,
    repo: cfg.repo,
    path: cfg.path,
    ref: cfg.ref,
    tokenFile: cfg.tokenFile,
    filePath: cfg.filePath,
    outputDir: cfg.outputDir,
    form: cfg.form,
    log: cfg.log,
    token: cfg.token,
    pollMs: cfg.pollMs,
    localReceive: cfg.localReceive,
  };
}

function snapshotOf(state) {
  return {
    ok: state.ok,
    error: state.error,
    config_error: state.config_error,
    fetched_at: state.fetched_at,
    snapshot: state.snapshot,
    source: state.source || null,
    receiver_error: state.receiver_error || null,
  };
}

export function apply(ctx) {
  ctx.effect(() => {
    const state = { ok: false, error: null, config_error: null, fetched_at: null, sha: null, snapshot: null, source: null, receiver_error: null };
    let cfg = null;
    let inflight = null;
    let lastPollAt = 0;
    let receiver = null;
    let receiverKey = '';
    let receiverStarting = false;

    async function closeReceiver() {
      if (!receiver) return;
      const r = receiver;
      receiver = null;
      receiverKey = '';
      try { await r.close(); } catch (e) { /* ignore */ }
    }

    function localReceiveKey(lr) {
      return lr && lr.enabled ? [lr.host, lr.port, lr.path, lr.tokenFile, lr.cachePath].join('|') : '';
    }

    async function ensureReceiver() {
      const lr = cfg && cfg.localReceive ? cfg.localReceive : null;
      if (!lr || !lr.enabled) { await closeReceiver(); state.receiver_error = null; return; }
      if (!isLocalReceiveReady(cfg)) { await closeReceiver(); state.receiver_error = 'localReceive 配置不完整'; return; }
      const key = localReceiveKey(lr);
      if (receiver && receiverKey === key) return;
      if (receiverStarting) return;
      receiverStarting = true;
      try {
        await closeReceiver();
        receiver = await startLocalReceiver({ host: lr.host, port: lr.port, path: lr.path, tokenFile: lr.tokenFile, cachePath: lr.cachePath });
        receiverKey = key;
        state.receiver_error = null;
      } catch (e) {
        receiver = null; receiverKey = '';
        state.receiver_error = String((e && e.message) || e);
      } finally { receiverStarting = false; }
    }

    function reloadConfig() {
      try {
        cfg = loadConfig();
        state.config_error = isConfigComplete(cfg) ? null : ('config incomplete: ' + CONFIG_PATH);
      } catch (e) {
        cfg = null;
        state.config_error = (e && e.code === 'ENOENT')
          ? ('config missing: ' + CONFIG_PATH)
          : ('config load failed: ' + ((e && e.message) || e));
      }
    }

    async function poll() {
      if (!cfg || !isConfigComplete(cfg)) {
        state.ok = false;
        state.error = state.config_error || ('config incomplete: ' + CONFIG_PATH);
        state.fetched_at = new Date().toISOString();
        return;
      }
      await ensureReceiver();
      try {
        let got = null;
        if (cfg.localReceive && cfg.localReceive.enabled) {
          const cached = readLocalReceiveCache(cfg.localReceive.cachePath, cfg.localReceive.staleMs);
          if (cached) { got = cached; state.source = 'local'; }
        }
        if (!got) { got = await pickSource(cfg).fetchStatus(cfg); state.source = 'github'; }
        const errors = validate(got.status);
        const dec = decorate(got.status);
        let logText = '';
        if (cfg.log) { try { logText = readFileSync(cfg.log, 'utf8'); } catch (err) { /* log 可选 */ } }
        const wakers = joinDispatch(logText, dec);
        state.ok = errors.length === 0;
        state.error = errors.length ? ('contract errors: ' + errors.join('; ')) : null;
        state.fetched_at = new Date().toISOString();
        state.sha = got.sha || null;
        // v2.1：面板历史视图需要 status.json 内的全量 history（展示层再截断），
        // 与按月分片合并；rawHistory 只存内存，不进 API 的 state 快照。
        state.rawHistory = Array.isArray(got.status.history) ? got.status.history : [];
        state.snapshot = {
          schemaVersion: got.status.schemaVersion != null ? got.status.schemaVersion : 1,
          generated_at: got.status.generated_at || null,
          exporter: Object.assign({ online: dec.exporter_online, age_s: dec.exporter_age_s }, dec.exporter),
          account: decorateAccount(got.status),
          history: decorateHistory(got.status, 10),
          wakers: wakers,
        };
      } catch (e) {
        state.ok = false;
        state.error = String((e && e.message) || e);
        state.fetched_at = new Date().toISOString();
      }
    }

    // 单飞：同一时刻至多一轮取数；刷新/定时/向导共用。
    function runPoll() {
      if (!inflight) {
        inflight = poll().finally(() => { inflight = null; lastPollAt = Date.now(); });
      }
      return inflight;
    }

    reloadConfig();

    const timer = setInterval(() => {
      const interval = cfg ? cfg.pollMs : 30000;
      if (Date.now() - lastPollAt >= interval) runPoll().catch(() => {});
    }, 5000);
    runPoll().catch(() => {});

    // ---------- v2.1 历史视图：status.json 内 history + 按月分片 ----------
    // 分片（history/YYYY-MM.json）由导出器按月写出，缺失按"未生成"处理；
    // 结果按 range（today|7d|30d|all）+ role + q 过滤，60 秒内同参数复用。
    let historyCache = { key: null, at: 0, value: null };

    async function historyView(query) {
      const range = query.range || '30d';
      const role = query.role || '';
      const q = query.q || '';
      const limitRaw = Number(query.limit);
      const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(2000, Math.floor(limitRaw)) : 500;
      const key = [range, role, q, limit].join('|');
      if (historyCache.key === key && historyCache.value && Date.now() - historyCache.at < 60000) {
        return historyCache.value;
      }
      if (!cfg || !isConfigComplete(cfg)) {
        return {
          ok: false,
          range: range,
          days: rangeDays(range),
          error: state.config_error || ('config incomplete: ' + CONFIG_PATH),
          summary: { total: 0, by_role: {}, by_state: {} },
          items: [],
        };
      }
      const months = monthKeysForRange(range);
      let slices = { runs: [], loaded: [], missing: [] };
      try {
        slices = await fetchMonthSlices(cfg, months);
      } catch (e) {
        slices.missing = slices.missing.concat([String((e && e.message) || e)]);
      }
      const pool = (state.rawHistory || []).concat(slices.runs || []);
      const items = mergeHistory(pool, { range: range, role: role, q: q, limit: limit });
      const value = {
        ok: true,
        range: range,
        days: rangeDays(range),
        months: months,
        slices: { loaded: slices.loaded || [], missing: slices.missing || [] },
        fetched_at: new Date().toISOString(),
        summary: summarizeHistory(items),
        items: items,
      };
      historyCache = { key: key, at: Date.now(), value: value };
      return value;
    }

    function writeJson(res, code, obj) {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(obj));
    }

    function readBody(req) {
      return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on('data', (d) => {
          size += d.length;
          if (size > 64 * 1024) { reject(new Error('body too large')); req.destroy(); return; }
          chunks.push(d);
        });
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
      });
    }

    function configView() {
      let current = null;
      let exists = false;
      try { current = loadConfig(); exists = true; } catch (e) { exists = !(e && e.code === 'ENOENT'); }
      let token = null;
      let tokenError = null;
      try { token = ensureWriteToken(); } catch (e) { tokenError = String((e && e.message) || e); }
      const complete = Boolean(current) && isConfigComplete(current);
      const view = current ? publicConfig(current) : {};
      view.token = token;
      return {
        path: CONFIG_PATH,
        exists: exists,
        complete: complete,
        error: complete ? null : (state.config_error || '配置不完整'),
        token: token,
        token_error: tokenError,
        config: view,
      };
    }

    const routes = [
      {
        kind: 'exact',
        auth: 'anonymous',
        path: '/api/waker-board/state',
        handler: (req, res) => {
          if (req.method !== 'GET') return writeJson(res, 405, { ok: false, error: 'method-not-allowed' });
          writeJson(res, 200, snapshotOf(state));
        },
      },
      {
        kind: 'exact',
        auth: 'anonymous',
        path: '/api/waker-board/refresh',
        handler: (req, res) => {
          if (req.method !== 'POST') return writeJson(res, 405, { ok: false, error: 'method-not-allowed' });
          runPoll()
            .then(() => writeJson(res, 200, snapshotOf(state)))
            .catch(() => writeJson(res, 200, snapshotOf(state)));
        },
      },
      {
        // v2.1 历史视图（只读）：?range=today|7d|30d|all&role=&q=&limit=
        kind: 'exact',
        auth: 'anonymous',
        path: '/api/waker-board/history',
        handler: (req, res) => {
          if (req.method !== 'GET') return writeJson(res, 405, { ok: false, error: 'method-not-allowed' });
          let params = {};
          try {
            const u = new URL(req.url, 'http://127.0.0.1');
            params = {
              range: u.searchParams.get('range') || '30d',
              role: u.searchParams.get('role') || '',
              q: u.searchParams.get('q') || '',
              limit: u.searchParams.get('limit') || '',
            };
          } catch (e) { /* 解析失败按默认参数 */ }
          historyView(params)
            .then((v) => writeJson(res, 200, v))
            .catch((e) => writeJson(res, 200, { ok: false, error: String((e && e.message) || e), items: [] }));
        },
      },
      {
        // 首绑向导：GET 读配置状态（含 complete 判定、现有字段回显与写接口口令），
        // POST 为写接口 —— 必须携带 X-Waker-Board-Token（值 = config.json 的 token 字段），
        // 缺失或不匹配返回 401。
        kind: 'exact',
        auth: 'anonymous',
        path: '/api/waker-board/config',
        handler: (req, res) => {
          if (req.method === 'GET') return writeJson(res, 200, configView());
          if (req.method !== 'POST') return writeJson(res, 405, { ok: false, error: 'method-not-allowed' });
          let expected = null;
          try { expected = ensureWriteToken(); } catch (e) {
            return writeJson(res, 500, { ok: false, error: 'token 生成失败: ' + ((e && e.message) || e) });
          }
          const gotToken = req.headers[TOKEN_HEADER];
          if (!gotToken || gotToken !== expected) {
            return writeJson(res, 401, {
              ok: false,
              error: 'unauthorized: 缺少或错误的 X-Waker-Board-Token 请求头（token 在配置文件的 token 字段；向导第 ③ 步可查看）',
            });
          }
          readBody(req).then((text) => {
            let body = null;
            try { body = JSON.parse(text || '{}'); } catch (err) { return writeJson(res, 400, { ok: false, error: 'bad-json' }); }
            if (!body || typeof body !== 'object') return writeJson(res, 400, { ok: false, error: 'bad-body' });
            if (!CHANNELS.includes(body.channel)) {
              return writeJson(res, 400, { ok: false, error: 'channel 必须是 github | gitee | local-file' });
            }
            // 字段白名单 + 形状规整；只落路径字符串，不落任何凭据内容。
            // token 原样保留（写接口口令，不随表单覆盖）。
            const lrRaw = body.localReceive && typeof body.localReceive === 'object' && !Array.isArray(body.localReceive) ? body.localReceive : {};
            const lr = normalizeLocalReceive(lrRaw);
            if (lr.enabled) {
              if (!lr.host || !lr.tokenFile || !lr.cachePath) {
                return writeJson(res, 400, { ok: false, error: 'localReceive 启用时 host/tokenFile/cachePath 必填' });
              }
              if (!(Number.isInteger(lr.port) && lr.port >= 1 && lr.port <= 65535)) {
                return writeJson(res, 400, { ok: false, error: 'localReceive.port 非法' });
              }
            }
            const next = {
              channel: body.channel,
              owner: typeof body.owner === 'string' ? body.owner.trim() : '',
              repo: typeof body.repo === 'string' ? body.repo.trim() : '',
              path: typeof body.path === 'string' && body.path.trim() ? body.path.trim() : 'status.json',
              ref: typeof body.ref === 'string' && body.ref.trim() ? body.ref.trim() : 'main',
              tokenFile: typeof body.tokenFile === 'string' ? body.tokenFile.trim() : '',
              filePath: typeof body.filePath === 'string' ? body.filePath.trim() : '',
              outputDir: typeof body.outputDir === 'string' ? body.outputDir.trim() : '',
              form: typeof body.form === 'string' ? body.form : null,
              log: typeof body.log === 'string' && body.log.trim() ? body.log.trim() : null,
              token: expected,
              pollMs: Number(body.pollMs) > 0 ? Math.max(10000, Number(body.pollMs)) : 30000,
              localReceive: lr,
            };
            try {
              mkdirSync(dirname(CONFIG_PATH), { recursive: true });
              writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
            } catch (e) {
              return writeJson(res, 500, { ok: false, error: '写配置失败: ' + ((e && e.message) || e) });
            }
            reloadConfig();
            historyCache = { key: null, at: 0, value: null };
            runPoll().catch(() => {});
            writeJson(res, 200, { ok: true, complete: isConfigComplete(cfg), config: publicConfig(cfg) });
          }).catch((e) => writeJson(res, 400, { ok: false, error: String((e && e.message) || e) }));
        },
      },
      {
        // 向导第 ⑤ 步「完成校验」：用当前已保存配置跑一次取数 + 契约校验（只读，无持久副作用）。
        kind: 'exact',
        auth: 'anonymous',
        path: '/api/waker-board/verify',
        handler: (req, res) => {
          if (req.method !== 'POST') return writeJson(res, 405, { ok: false, error: 'method-not-allowed' });
          if (!cfg || !isConfigComplete(cfg)) {
            return writeJson(res, 200, { ok: false, errors: ['配置不完整：先完成向导第 ①-③ 步'] });
          }
          (async () => {
            const errors = [];
            if (cfg.localReceive && cfg.localReceive.enabled) {
              await ensureReceiver();
              if (!receiver) errors.push('本地接收器未启动: ' + (state.receiver_error || '未知'));
            }
            let got = null;
            try { got = await pickSource(cfg).fetchStatus(cfg); }
            catch (e) { errors.push(String((e && e.message) || e)); }
            if (got) { for (const x of validate(got.status)) errors.push(x); }
            writeJson(res, 200, { ok: errors.length === 0, errors: errors, sha: got ? (got.sha || null) : null, fetched_at: new Date().toISOString(), local_receiver: receiver ? receiver.stats() : null });
          })().catch((e) => writeJson(res, 500, { ok: false, errors: [String((e && e.message) || e)] }));
        },
      },
    ];
    const disposers = routes.map((route) => ctx.webServer.register(route));

    return () => {
      clearInterval(timer);
      try { closeReceiver(); } catch (e) { /* ignore */ }
      for (const dispose of disposers) {
        try { dispose(); } catch (err) { /* 忽略清理失败 */ }
      }
    };
  }, 'waker-board: poller, api routes, bind wizard');
}
