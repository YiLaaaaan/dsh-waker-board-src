'use strict';
/**
 * qoderwake-cn CLI 调用封装：只读查询，统一 JSON 解析与版本读取。
 * CLI 定位优先级（P3-3）：环境变量 QODERWAKE_CLI > 候选列表（用户目录安装位 > PATH 兜底）。
 * 本文件不含任何个人机器绝对路径：用户目录由 USERPROFILE/LOCALAPPDATA 运行时展开，换机用 QODERWAKE_CLI 覆盖。
 * 执行者：被 exporter.js 引用，无独立执行。
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

// 候选列表（按顺序探测；全部落空返回 null，由 call() 显式报 CLI_NOT_FOUND）。
// 不做 PATH 短名静默兜底——B 机影子验证证实兜底会把"装错位置"变成
// "17ms 全 null 无报错"的静默失败。默认安装位在 USERPROFILE（非 LOCALAPPDATA），
// 换机/自定义安装用 QODERWAKE_CLI 环境变量覆盖。
const CLI_CANDIDATES = [];
for (const base of [process.env.USERPROFILE, process.env.LOCALAPPDATA]) {
  if (base) CLI_CANDIDATES.push(path.join(base, '.qoderwake-cn', 'bin', 'qoderwake-cn.exe'));
}

function findCli() {
  for (const p of CLI_CANDIDATES) {
    try {
      if (fs.existsSync(p)) return p;
    } catch { /* ignore */ }
  }
  return null;
}

// 环境变量优先：设置即生效（不再探测候选），便于换机/自定义安装位
const CLI = process.env.QODERWAKE_CLI && String(process.env.QODERWAKE_CLI).trim()
  ? String(process.env.QODERWAKE_CLI).trim()
  : findCli();

function call(args, timeoutMs = 60000) {
  return new Promise((resolve) => {
    if (!CLI) {
      resolve({ ok: false, out: '', err: 'CLI_NOT_FOUND: 候选路径均未命中，请设置 QODERWAKE_CLI 环境变量指向 qoderwake-cn.exe（' + CLI_CANDIDATES.join(' ; ') + '）' });
      return;
    }
    execFile(CLI, args, {
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
    }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        out: stdout || '',
        err: err ? String(err.message) : String(stderr || ''),
      });
    });
  });
}

/** 从可能混有提示文本的输出里截取 JSON */
function parseJson(text) {
  if (!text) return null;
  const idx = ['{', '[']
    .map((c) => text.indexOf(c))
    .filter((i) => i >= 0);
  if (!idx.length) return null;
  const i = Math.min.apply(null, idx);
  try { return JSON.parse(text.slice(i)); } catch { return null; }
}

/** 读 CLI 实际安装版本（升级后自动跟随，避免写死） */
function cliVersion() {
  // CLI 未定位或为短名时无法确定安装目录，版本回退 unknown
  if (!CLI || (CLI.indexOf('\\') < 0 && CLI.indexOf('/') < 0)) return 'unknown';
  try {
    const vf = path.join(path.dirname(CLI), '.installed-version');
    const v = fs.readFileSync(vf, 'utf8').replace(/^\uFEFF/, '').trim();
    return v || 'unknown';
  } catch {
    return 'unknown';
  }
}

module.exports = { CLI, call, parseJson, cliVersion };
