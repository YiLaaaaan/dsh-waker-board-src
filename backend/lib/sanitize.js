'use strict';
/**
 * 文本脱敏与截断：summary / error_summary 禁含凭据与内部绝对路径；长度硬截断。
 * 凭据前缀通过字符串拼接构造，保证本文件静态扫描无凭据字面量。
 * 执行者：被 exporter.js / collect.js 引用，无独立执行。
 */

const CRED_PATTERNS = [
  new RegExp('github' + '_pat_' + '[A-Za-z0-9_]{6,}', 'g'),
  new RegExp('gh' + '[pousr]_' + '[A-Za-z0-9]{6,}', 'g'),
  new RegExp('a' + 'tk_' + '[A-Za-z0-9]{6,}', 'g'),
  new RegExp('Bear' + 'er\\s+' + '[A-Za-z0-9._\\-]{6,}', 'gi'),
  new RegExp('(access_' + 'token|token|passw' + 'ord|secret)\\s*[=:]\\s*[^\\s,;]+', 'gi'),
];

function basename(p) {
  const parts = String(p).replace(/\\/g, '/').split('/').filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

/** 去换行 + 打码凭据 + 绝对路径转文件名 */
function scrub(text) {
  if (text === null || text === undefined) return null;
  let s = String(text).replace(/\s+/g, ' ').trim();
  if (!s) return null;
  for (const re of CRED_PATTERNS) s = s.replace(re, '[redacted]');
  s = s.replace(/[A-Za-z]:\\[^\s"']*/g, (m) => basename(m));
  s = s.replace(/\/(?:home|Users|root|tmp)\/[^\s"']*/g, (m) => basename(m));
  return s.trim() || null;
}

/** 截断到 max 个字符（含省略号） */
function clip(text, max) {
  const s = scrub(text);
  if (!s) return null;
  if (!Number.isFinite(max) || max <= 0) return s;
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

/** artifacts 路径归一：绝对路径仅保留文件名（不把内部路径带进输出） */
function artifactPath(p) {
  if (typeof p !== 'string') return null;
  let s = p.trim();
  if (!s) return null;
  if (/^[A-Za-z]:[\\/]/.test(s) || s.startsWith('/') || s.startsWith('\\\\')) s = basename(s);
  s = s.replace(/^\.\//, '');
  return s ? s.slice(0, 200) : null;
}

module.exports = { scrub, clip, basename, artifactPath, CRED_PATTERNS };
