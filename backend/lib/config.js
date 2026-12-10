'use strict';
/**
 * 配置加载：config.json（推荐）> channel.json（v1 兼容）> 内置默认值。
 * 凭据一律不落文件：令牌通过环境变量注入（见 lib/channels.js）。
 * 执行者：被 exporter.js / exporter-daemon.js / watchdog.js 引用，无独立执行。
 */
const fs = require('fs');
const path = require('path');

// 部署目录：优先环境变量，其次取本文件上级目录（lib/ 的父目录）。
// 若部署到 E:\dsh_space\waker-status\ 且保持 lib 子目录结构，ROOT 即该目录。
const ROOT = process.env.WAKER_STATUS_DIR
  ? path.resolve(process.env.WAKER_STATUS_DIR)
  : path.resolve(__dirname, '..');

const DEFAULTS = {
  registry: path.join('E:\\dsh_space\\qoderwake', 'wakers.json'),
  channel: { type: 'none' },
  options: {
    summary_enabled: false,
    include_file_changes: true,
    history_limit: 20,
    trace_cache_limit: 50,
    max_file_bytes: 65536,
    session_title_max: 40,
    summary_max: 100,
    error_max: 100,
    last_error_max: 200,
    trace_limit: 10,
  },
};

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }

function load() {
  const cfg = {
    registry: DEFAULTS.registry,
    channel: Object.assign({}, DEFAULTS.channel),
    options: Object.assign({}, DEFAULTS.options),
  };
  const c = readJson(path.join(ROOT, 'config.json'));
  if (c) {
    if (typeof c.registry === 'string' && c.registry) cfg.registry = c.registry;
    if (isObj(c.channel)) cfg.channel = Object.assign(cfg.channel, c.channel);
    if (isObj(c.options)) cfg.options = Object.assign(cfg.options, c.options);
  } else {
    // v1 兼容：沿用旧 channel.json；其中令牌相关字段在运行时由配置注入解析
    const legacy = readJson(path.join(ROOT, 'channel.json'));
    if (legacy && legacy.type) cfg.channel = Object.assign(cfg.channel, legacy);
  }
  if (process.env.WAKER_CHANNEL_TYPE) cfg.channel.type = process.env.WAKER_CHANNEL_TYPE;
  return cfg;
}

module.exports = { ROOT, load, readJson };
