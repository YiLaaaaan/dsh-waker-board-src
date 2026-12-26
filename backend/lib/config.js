'use strict';
/**
 * 配置加载：WAKER_EXPORTER_CONFIG 指定文件（可选）> 部署目录 config.json > channel.json（v1 兼容）> 内置默认值。
 * 默认 registry 为部署目录下 wakers.json，不再硬编码任何机器绝对路径（P3-3）；
 * 实际部署请在配置文件中显式填写 registry，或用 WAKER_EXPORTER_CONFIG 指定整份配置。
 * 凭据一律不落文件：令牌通过环境变量注入（见 lib/channels.js）。
 * 执行者：被 exporter.js / exporter-daemon.js / watchdog.js 引用，无独立执行。
 */
const fs = require('fs');
const path = require('path');

// 部署目录：优先环境变量，其次取本文件上级目录（lib/ 的父目录）。
// 若部署到 <部署目录>\ 且保持 lib 子目录结构，ROOT 即该目录。
const ROOT = process.env.WAKER_STATUS_DIR
  ? path.resolve(process.env.WAKER_STATUS_DIR)
  : path.resolve(__dirname, '..');

// 配置文件：WAKER_EXPORTER_CONFIG 优先（建议传绝对路径），否则部署目录 config.json
const CONFIG_FILE = process.env.WAKER_EXPORTER_CONFIG
  ? path.resolve(process.env.WAKER_EXPORTER_CONFIG)
  : path.join(ROOT, 'config.json');

const DEFAULTS = {
  // 相对部署目录的默认值；生产部署应在 config.json 中显式配置
  registry: path.join(ROOT, 'wakers.json'),
  channel: { type: 'none' },
  localPush: {
    enabled: false,
    url: '',
    tokenFile: '',
    timeoutMs: 8000,
    retries: 1,
  },
  options: {
    summary_enabled: false,
    include_file_changes: true,
    history_limit: 50,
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
    localPush: Object.assign({}, DEFAULTS.localPush),
    options: Object.assign({}, DEFAULTS.options),
  };
  const c = readJson(CONFIG_FILE);
  if (!c && process.env.WAKER_EXPORTER_CONFIG) {
    // 显式指定的配置文件必须可用：缺失或非法 JSON 时直接报错，不静默回落默认值
    if (!fs.existsSync(CONFIG_FILE)) throw new Error('配置文件不存在: ' + CONFIG_FILE);
    throw new Error('配置文件 JSON 无法解析: ' + CONFIG_FILE);
  }
  if (c) {
    if (typeof c.registry === 'string' && c.registry) cfg.registry = c.registry;
    if (isObj(c.channel)) cfg.channel = Object.assign(cfg.channel, c.channel);
    if (isObj(c.localPush)) cfg.localPush = Object.assign(cfg.localPush, c.localPush);
    if (isObj(c.options)) cfg.options = Object.assign(cfg.options, c.options);
  } else {
    // v1 兼容：沿用旧 channel.json；其中令牌相关字段在运行时由配置注入解析
    const legacy = readJson(path.join(ROOT, 'channel.json'));
    if (legacy && legacy.type) cfg.channel = Object.assign(cfg.channel, legacy);
  }
  if (process.env.WAKER_CHANNEL_TYPE) cfg.channel.type = process.env.WAKER_CHANNEL_TYPE;
  // 强制关闭本地状态通道（测试/回滚用）；其余值不改变配置
  if (String(process.env.WAKER_LOCAL_PUSH || '').trim().toLowerCase() === 'off') cfg.localPush.enabled = false;
  return cfg;
}

module.exports = { ROOT, CONFIG_FILE, load, readJson };
