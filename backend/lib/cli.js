'use strict';
/**
 * qoderwake-cn CLI 调用封装：只读查询，统一 JSON 解析与版本读取。
 * 执行者：被 exporter.js 引用，无独立执行。
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const CLI_CANDIDATES = [
  'C:\\Users\\14773\\.qoderwake-cn\\bin\\qoderwake-cn.exe',
  'D:\\QoderWake CN\\installer\\payload\\qoderwake-cn.exe',
];

function findCli() {
  for (const p of CLI_CANDIDATES) {
    try { if (fs.existsSync(p)) return p; } catch { /* ignore */ }
  }
  return CLI_CANDIDATES[0];
}

const CLI = findCli();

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
  try {
    const vf = path.join(path.dirname(CLI), '.installed-version');
    const v = fs.readFileSync(vf, 'utf8').replace(/^\uFEFF/, '').trim();
    return v || 'unknown';
  } catch {
    return 'unknown';
  }
}

module.exports = { CLI, call, parseJson, cliVersion };
