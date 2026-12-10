import { readFileSync } from 'node:fs';
import { fetchStatus } from './github-source.js';
import { validate, decorate, joinDispatch } from './store.js';

/**
 * dsh-waker-board 宿主半边：轮询 GitHub 私有仓的 status.json（B 机导出器写入），
 * 经 /api/waker-board/* 供浏览器半边取用。配置默认读 A1 数据层的 config.json。
 */

const CONFIG_PATH = process.env.WAKER_BOARD_CONFIG || 'D:/闲聊区/waker-board/config.json';

function loadConfig() {
  const c = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  return {
    owner: c.owner,
    repo: c.repo,
    path: c.path || 'status.json',
    tokenFile: c.tokenFile,
    log: c.log || 'D:/闲聊区/给另一台机器/dispatch-log.jsonl',
    pollMs: Math.max(10000, c.pollMs || 30000),
  };
}

export const name = 'waker-board';
export const inject = ['webServer'];

function snapshotOf(state) {
  return {
    ok: state.ok,
    error: state.error,
    fetched_at: state.fetched_at,
    snapshot: state.snapshot,
  };
}

export function apply(ctx) {
  ctx.effect(() => {
    let cfg = null;
    try {
      cfg = loadConfig();
    } catch (e) {
      console.error('[waker-board] 配置读取失败:', e && e.message);
    }
    const state = { ok: false, error: cfg ? null : 'config load failed: ' + CONFIG_PATH, fetched_at: null, snapshot: null };

    async function poll() {
      if (!cfg) return;
      try {
        const got = await fetchStatus(cfg);
        const errors = validate(got.status);
        const dec = decorate(got.status);
        let logText = '';
        try { logText = readFileSync(cfg.log, 'utf8'); } catch {}
        const wakers = joinDispatch(logText, dec);
        state.ok = errors.length === 0;
        state.error = errors.length ? 'contract errors: ' + errors.join('; ') : null;
        state.fetched_at = new Date().toISOString();
        state.sha = got.sha;
        state.snapshot = {
          generated_at: got.status.generated_at,
          exporter: {
            online: dec.exporter_online,
            age_s: dec.exporter_age_s,
            host: (got.status.exporter && got.status.exporter.host) || null,
          },
          wakers,
        };
      } catch (e) {
        state.ok = false;
        state.error = String((e && e.message) || e);
        state.fetched_at = new Date().toISOString();
      }
    }

    const timer = setInterval(() => { poll().catch(() => {}); }, cfg ? cfg.pollMs : 30000);
    poll().catch(() => {});

    function writeJson(res, code, obj) {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(obj));
    }

    let pending = null;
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
          if (!pending) pending = poll().then(() => { pending = null; }).catch(() => { pending = null; });
          pending.then(() => writeJson(res, 200, snapshotOf(state)));
        },
      },
    ];
    const disposers = routes.map((route) => ctx.webServer.register(route));

    return () => {
      clearInterval(timer);
      for (const dispose of disposers) {
        try { dispose(); } catch {}
      }
    };
  }, 'waker-board: poller and api routes');
}
