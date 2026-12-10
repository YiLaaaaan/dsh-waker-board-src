'use strict';
/**
 * qoderwake-cn CLI 调用封装：只读查询，统一 JSON 解析与版本读取。
 * CLI 定位优先级（P3-3）：环境变量 QODERWAKE_CLI > 候选列表（用户目录安装位 > PATH 兜底）。
 * 本文件不含任何个人机器绝对路径：用户目录由 LOCALAPPDATA 运行时展开，换机可用 QODERWAKE_CLI 覆盖。
 * 执行者：被 exporter.js 引用，无独立执行。
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

// 候选列表（按顺序探测；最后回退 PATH 短名，由 Windows PATH/PATHEXT 解析）
const CLI_CANDIDATES = [];
if (process.env.LOCALAPPDATA) {
  CLI_CANDIDATES.push(path.join(process.env.LOCALAPPDATA, '.qoderwake-cn', 'bin', 'qoderwake-cn.exe'));
}
CLI_CANDIDATES.push('qoderwake-cn');

function findCli() {
  for (const p of CLI_CANDIDATES) {
    try {
      if (p === 'qoderwake-cn' || fs.existsSync(p)) return p;
    } catch { /* ignore */ }
  }
  return 'qoderwake-cn';
}

// 环境变量优先：设置即生效（不再探测候选），便于换机/自定义安装位
const CLI = process.env.QODERWAKE_CLI && String(process.env.QODERWAKE_CLI).trim()
  ? String(process.env.QODERWAKE_CLI).trim()
  : findCli();

function call(args, timeoutMs = 60000) {
  return new Promise((resolve) => {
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
  // CLI 为 PATH 短名（不含路径分隔符）时无法定位安装目录，版本回退 unknown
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
