#!/usr/bin/env node
'use strict';
/**
 * status.json 契约 v2 自验脚本（B 机 DSH 验收用）。
 * 校验：v1 字段全部存在（latest 允许 null：无运行记录，v1 语义）、v2 字段齐全、
 *       六态枚举、长度上限、history ≤20、单文件 <64KB、全文件无凭据字面量。
 * 三轮同步（2026-12-10）：新增 waiting_human 语义护栏——
 *   state=waiting_human 时 session_runtime_state 只能是 requires_action 或 null（G2 定稿）。
 * 用法：node validate.js [--file <status.json 路径>]
 * 退出码：0=通过；1=失败（逐条打印失败项）。
 */
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./lib/config');
const {
  SIX_STATES, V1_TOP, V1_EXPORTER, V1_WAKER, V1_LATEST, V2_EXPORTER, V2_LATEST,
} = require('./lib/contract');

const MAX_FILE_BYTES = 65536;

function parseArgs() {
  const args = process.argv.slice(2);
  const i = args.indexOf('--file');
  if (i >= 0 && args[i + 1]) return path.resolve(args[i + 1]);
  return path.join(ROOT, 'status.json');
}

function isoOk(v) { return typeof v === 'string' && Number.isFinite(Date.parse(v)); }
function isNullishOrString(v, max) { return v === null || (typeof v === 'string' && v.length <= max); }

// 凭据字面量扫描（前缀拼接构造，避免本文件自身命中）
const FORBIDDEN = [
  new RegExp('github' + '_pat_'),
  new RegExp('gh' + '[pousr]_'),
  new RegExp('a' + 'tk_'),
  new RegExp('Bear' + 'er\\s+'),
];

const fails = [];
function chk(name, cond, detail) {
  if (!cond) fails.push(name + (detail ? '：' + detail : ''));
}

function main() {
  const file = parseArgs();
  if (!fs.existsSync(file)) {
    console.error('找不到文件: ' + file);
    process.exit(1);
  }
  const raw = fs.readFileSync(file, 'utf8');
  const bytes = Buffer.byteLength(raw, 'utf8');
  chk('文件大小 <64KB', bytes < MAX_FILE_BYTES, bytes + ' bytes');

  let doc;
  try { doc = JSON.parse(raw); } catch (e) { console.error('JSON 解析失败: ' + e.message); process.exit(1); }

  // 顶层
  chk('schemaVersion===2', doc.schemaVersion === 2, String(doc.schemaVersion));
  for (const k of V1_TOP) chk('v1 顶层字段存在: ' + k, doc[k] !== undefined);
  chk('generated_at 为 ISO8601', isoOk(doc.generated_at));
  chk('dispatch_no 为整数≥1', Number.isInteger(doc.dispatch_no) && doc.dispatch_no >= 1);
  chk('wakers 为数组', Array.isArray(doc.wakers));
  chk('account 为对象', doc.account && typeof doc.account === 'object');
  chk('account.source ∈ official|none', doc.account && ['official', 'none'].includes(doc.account.source));
  chk('account.credits 为 null 或数字', doc.account && (doc.account.credits === null || typeof doc.account.credits === 'number'));
  chk('history 为数组', Array.isArray(doc.history));
  chk('history ≤20 条', Array.isArray(doc.history) && doc.history.length <= 20);

  // exporter
  const ex = doc.exporter || {};
  for (const k of V1_EXPORTER) chk('v1 exporter 字段存在: ' + k, ex[k] !== undefined);
  for (const k of V2_EXPORTER) chk('v2 exporter 字段存在: ' + k, ex[k] !== undefined);
  chk('exporter.heartbeat_at 为 ISO8601', isoOk(ex.heartbeat_at));
  chk('exporter.pid 为整数', Number.isInteger(ex.pid));
  chk('exporter.last_ok_at 为 ISO8601 或 null', ex.last_ok_at === null || isoOk(ex.last_ok_at));
  chk('exporter.last_error ≤200 或 null', isNullishOrString(ex.last_error, 200), String(ex.last_error).slice(0, 60));

  // wakers
  if (Array.isArray(doc.wakers)) {
    for (const w of doc.wakers) {
      const role = (w && w.role) || '(未知角色)';
      for (const k of V1_WAKER) chk('v1 waker 字段存在: ' + role + '.' + k, w && w[k] !== undefined);
      // P1-1：latest 允许 null（无运行记录，v1 语义）或对象
      const lt = w ? w.latest : null;
      chk('latest 为 null 或对象: ' + role,
        lt === null || (typeof lt === 'object' && !Array.isArray(lt)), String(lt));
      if (lt === null || typeof lt !== 'object' || Array.isArray(lt)) continue; // 无记录角色：不再断言 state 等字段
      for (const k of V1_LATEST) chk('v1 latest 字段存在: ' + role + '.' + k, lt[k] !== undefined);
      for (const k of V2_LATEST) chk('v2 latest 字段存在: ' + role + '.' + k, lt[k] !== undefined);
      chk('state 属于六态: ' + role, SIX_STATES.includes(lt.state), String(lt.state));
      // 无记录必须写 latest:null；latest.state='never' 会让 v1 旧解析器报契约错误（P1-1 回归护栏）
      chk('latest.state 不得为 never（无记录写 latest:null）: ' + role, lt.state !== 'never', String(lt.state));
      chk('session_title ≤40 或 null: ' + role, isNullishOrString(lt.session_title, 40));
      chk('summary ≤100 或 null: ' + role, isNullishOrString(lt.summary, 100));
      chk('error_summary ≤100 或 null: ' + role, isNullishOrString(lt.error_summary, 100));
      chk('state=waiting_human 时 waiting_since 必填: ' + role,
        lt.state !== 'waiting_human' || isoOk(lt.waiting_since));
      chk('waiting_since 为 ISO8601 或 null: ' + role, lt.waiting_since === null || isoOk(lt.waiting_since));
      // G2 定稿语义护栏：waiting_human 只能来自 runtimeState=requires_action（主信号），
      // 或备用信号路径（会话未取到/字段缺失 → 此处为 null）。waiting_input 空闲态不得出现在 waiting_human 行。
      chk('state=waiting_human 时 session_runtime_state ∈ requires_action|null: ' + role,
        lt.state !== 'waiting_human' || lt.session_runtime_state === null || lt.session_runtime_state === 'requires_action');
      chk('artifacts 为数组: ' + role, Array.isArray(lt.artifacts));
      const tr = lt.trace || {};
      for (const k of ['queued_ms', 'dispatch_ms', 'exec_ms', 'total_ms']) {
        chk('trace.' + k + ' 为数字或 null: ' + role,
          tr[k] === null || (typeof tr[k] === 'number' && Number.isFinite(tr[k]) && tr[k] >= 0));
      }
    }
  }

  // history 条目
  if (Array.isArray(doc.history)) {
    for (let i = 0; i < doc.history.length; i++) {
      const h = doc.history[i] || {};
      chk('history[' + i + '] 字段齐全', ['run_id', 'role', 'state', 'finished_at', 'total_ms', 'error_summary'].every((k) => h[k] !== undefined));
      chk('history[' + i + '].state ∈ done|failed', h.state === 'done' || h.state === 'failed', String(h.state));
      chk('history[' + i + '].finished_at ISO', isoOk(h.finished_at));
      chk('history[' + i + '].total_ms 数字或 null', h.total_ms === null || typeof h.total_ms === 'number');
      chk('history[' + i + '].error_summary ≤100 或 null', isNullishOrString(h.error_summary, 100));
    }
  }

  // 凭据字面量扫描
  for (const re of FORBIDDEN) {
    chk('文件不含凭据字面量（' + String(re).slice(0, 30) + '…）', !re.test(raw));
  }

  console.log('校验文件: ' + file + '（' + bytes + ' bytes）');
  if (fails.length) {
    console.log('❌ 失败 ' + fails.length + ' 项：');
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
  }
  console.log('✅ 契约 v2 校验通过（v1 字段齐全 + v2 字段齐全 + 六态枚举合规；latest 允许 null；waiting_human 语义护栏通过）');
  process.exit(0);
}

main();
