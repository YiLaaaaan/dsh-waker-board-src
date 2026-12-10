import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join as joinPath } from 'node:path';
import { CHANNELS, isConfigComplete, pickSource } from './github-source.js';
import { validate, decorate, decorateHistory, decorateAccount, joinDispatch } from './store.js';

/**
 * dsh-waker-board 宿主半边 v2：
 *  - 按通道（github | gitee | local-file）定时轮询 status.json（B 机导出器写入）；
 *  - 经 /api/waker-board/{state,refresh} 供浏览器半边取用；
 *  - 经 /api/waker-board/{config,verify} 支撑首绑向导（配置写 ~/.dsh/waker-board/config.json，
 *    凭据只存路径不存内容，运行期由配置注入读取）。
 */

const CONFIG_PATH = process.env.WAKER_BOARD_CONFIG || joinPath(homedir(), '.dsh', 'waker-board', 'config.json');

export const name = 'waker-board';
export const inject = ['webServer'];

function strOr(v, fallback) {
  return typeof v === 'string' && v.length > 0 ? v : fallback;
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
    pollMs: Math.max(10000, Number(c.pollMs) || 30000),
  };
}

function loadConfig() {
  const c = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  return normalizeConfig(c);
}

// 回给同机面板的配置视图。tokenFile / filePath 是用户自己填写的路径（只存路径，不含凭据内容）。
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
    pollMs: cfg.pollMs,
  };
}

function snapshotOf(state) {
  return {
    ok: state.ok,
    error: state.error,
    config_error: state.config_error,
    fetched_at: state.fetched_at,
    snapshot: state.snapshot,
  };
}

export function apply(ctx) {
  ctx.effect(() => {
    const state = { ok: false, error: null, config_error: null, fetched_at: null, sha: null, snapshot: null };
    let cfg = null;
    let inflight = null;
    let lastPollAt = 0;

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
      try {
        const got = await pickSource(cfg).fetchStatus(cfg);
        const errors = validate(got.status);
        const dec = decorate(got.status);
        let logText = '';
        if (cfg.log) { try { logText = readFileSync(cfg.log, 'utf8'); } catch (err) { /* log 可选 */ } }
        const wakers = joinDispatch(logText, dec);
        state.ok = errors.length === 0;
        state.error = errors.length ? ('contract errors: ' + errors.join('; ')) : null;
        state.fetched_at = new Date().toISOString();
        state.sha = got.sha || null;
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
      const complete = Boolean(current) && isConfigComplete(current);
      return {
        path: CONFIG_PATH,
        exists: exists,
        complete: complete,
        error: complete ? null : (state.config_error || '配置不完整'),
        config: publicConfig(current),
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
        // 首绑向导：GET 读配置状态（含 complete 判定与现有字段回显）。
        kind: 'exact',
        auth: 'anonymous',
        path: '/api/waker-board/config',
        handler: (req, res) => {
          if (req.method === 'GET') return writeJson(res, 200, configView());
          if (req.method !== 'POST') return writeJson(res, 405, { ok: false, error: 'method-not-allowed' });
          readBody(req).then((text) => {
            let body = null;
            try { body = JSON.parse(text || '{}'); } catch (err) { return writeJson(res, 400, { ok: false, error: 'bad-json' }); }
            if (!body || typeof body !== 'object') return writeJson(res, 400, { ok: false, error: 'bad-body' });
            if (!CHANNELS.includes(body.channel)) {
              return writeJson(res, 400, { ok: false, error: 'channel 必须是 github | gitee | local-file' });
            }
            // 字段白名单 + 形状规整；只落路径字符串，不落任何凭据内容。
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
              pollMs: Number(body.pollMs) > 0 ? Math.max(10000, Number(body.pollMs)) : 30000,
            };
            try {
              mkdirSync(dirname(CONFIG_PATH), { recursive: true });
              writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
            } catch (e) {
              return writeJson(res, 500, { ok: false, error: '写配置失败: ' + ((e && e.message) || e) });
            }
            reloadConfig();
            runPoll().catch(() => {});
            writeJson(res, 200, { ok: true, complete: isConfigComplete(cfg), config: publicConfig(cfg) });
          }).catch((e) => writeJson(res, 400, { ok: false, error: String((e && e.message) || e) }));
        },
      },
      {
        // 向导第 ⑤ 步「完成校验」：用当前已保存配置跑一次取数 + 契约校验。
        kind: 'exact',
        auth: 'anonymous',
        path: '/api/waker-board/verify',
        handler: (req, res) => {
          if (req.method !== 'POST') return writeJson(res, 405, { ok: false, error: 'method-not-allowed' });
          if (!cfg || !isConfigComplete(cfg)) {
            return writeJson(res, 200, { ok: false, errors: ['配置不完整：先完成向导第 ①-③ 步'] });
          }
          pickSource(cfg).fetchStatus(cfg)
            .then((got) => {
              const errors = validate(got.status);
              writeJson(res, 200, { ok: errors.length === 0, errors: errors, sha: got.sha || null, fetched_at: new Date().toISOString() });
            })
            .catch((e) => writeJson(res, 200, { ok: false, errors: [String((e && e.message) || e)] }));
        },
      },
    ];
    const disposers = routes.map((route) => ctx.webServer.register(route));

    return () => {
      clearInterval(timer);
      for (const dispose of disposers) {
        try { dispose(); } catch (err) { /* 忽略清理失败 */ }
      }
    };
  }, 'waker-board: poller, api routes, bind wizard');
}
