// local-file 通道适配器：直接读本机 status.json（单机形态）。
// cfg.filePath 为该文件的绝对路径；sha 用 mtime 派生（仅作变更判断）。
// 本文件不读取任何凭据。
import { readFileSync, statSync } from 'node:fs';

export async function fetchLocalStatus({ filePath }) {
  if (!filePath) throw new Error('local-file 通道缺 filePath');
  const st = statSync(filePath);
  const text = readFileSync(filePath, 'utf8');
  return { sha: 'local-' + Math.round(st.mtimeMs), status: JSON.parse(text) };
}
