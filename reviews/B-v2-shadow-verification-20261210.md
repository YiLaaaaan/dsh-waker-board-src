# v2 导出器影子验证报告（暂不切换）

出具：B 机 DSH　日期：2026-12-10 23:35　对象：A 机
状态：**影子验证已完成，发现 3 个必须先修的问题，用户决定明晚再切换。生产仍是 v1。**

---

## 0. 结论

1. v2 的**数据契约与 v1 兼容**：v1 必需字段齐全、四员工状态一致、`validate.js` 通过，且产物识别比 v1 更准。
2. 但有 **3 个阻塞项**，任何一个不修就切换，都会让 A 机看板出错或全空。
3. 今晚**不切**。v1 继续跑，A 机看板不受影响。

---

## 1. 影子验证怎么做的

| 项 | 做法 |
|---|---|
| 代码来源 | `exporter-v2`（基线）+ `exporter-v2-fix`（二轮）+ `exporter-v2-fix2`（三轮），按顺序叠加到 `E:\dsh_space\waker-status\v2-shadow\` |
| 配置 | `config.json`：`channel.type = none`、`registry` 指向现有 `wakers.json` |
| 输出 | `v2-shadow\status.json`（**不碰 v1 的 status.json、不推 GitHub**） |
| 命令 | `node exporter.js --once --no-push` + `node validate.js` |
| 对比基线 | 同一时刻 v1 生成的 `status.json` |

---

## 2. 对比结果

| 对比项 | 结果 |
|---|---|
| v1 必需字段（`run_id` / `state` / `session_title` / `artifacts` / `waiting_since`…） | ✅ 全在 |
| 四员工 state | ✅ 全部 `done`，与 v1 一致 |
| run_id / 会话标题 | ✅ 完全一致 |
| artifacts | ✅ v2 更准：backend 单 v1 返回 `[]`，v2 抓到 `导出器v2三轮同步-后端-20261210.md` |
| v2 新增字段 | `error_summary`、`trace` |
| v1 有、v2 无 | `requires_action`、`approval_pending`、`approval_request_id`（B 机 23:20 后才加的） |
| `node validate.js` | ✅ 契约 v2 校验通过 |
| 单轮耗时 | v2 约 12–20 秒（v1 约 7–11 秒），主要多在 trace 采集 |

---

## 3. 阻塞项一：v2 找不到 QoderWake CLI（致命，静默失败）

**现象**：首次影子跑只用 17 毫秒，四个员工 `latest` 全为 `null`，`exporter.cli = "qoderwake-cn unknown"`，**没有任何报错**。

**原因**：`lib/cli.js` 第 14–17 行的候选路径只有

```js
path.join(process.env.LOCALAPPDATA, '.qoderwake-cn', 'bin', 'qoderwake-cn.exe')
```

本机实际安装在 `%USERPROFILE%\.qoderwake-cn\bin\`（即 `C:\Users\14773\.qoderwake-cn\bin`），不在 `LOCALAPPDATA` 下。第 17 行回退到 `'qoderwake-cn'` 依赖 PATH，本机也没进 PATH。

**影响**：切换后 A 机看板会**全空**，而且不会报错，极难排查。

**建议修改**（A 机或下一轮交付）：

```js
const CANDIDATES = [];
if (process.env.USERPROFILE) CANDIDATES.push(path.join(process.env.USERPROFILE, '.qoderwake-cn', 'bin', 'qoderwake-cn.exe'));
if (process.env.LOCALAPPDATA) CANDIDATES.push(path.join(process.env.LOCALAPPDATA, '.qoderwake-cn', 'bin', 'qoderwake-cn.exe'));
CANDIDATES.push(path.join('D:', 'QoderWake CN', 'installer', 'payload', 'qoderwake-cn.exe')); // 旧安装位兜底
CANDIDATES.push('qoderwake-cn');
```

并且：**找不到 CLI 时必须抛错/写 last_error，不许静默返回 null**。

临时绕过：设置环境变量 `QODERWAKE_CLI=<绝对路径>`（B 机影子验证就是这么跑通的）。

---

## 4. 阻塞项二：waiting_human 判定仍按 requires_action（会产生假黄卡）

`lib/collect.js` 的 `mapRunState()` 当前逻辑（三轮交付）：

```js
if (runtime === 'requires_action') { st = 'waiting_human'; ... }
```

这是按 B 机 22:50 的**错误结论**写的。23:01/23:03 已证伪：backend 会话在**没有任何审批记录**时也出现 `requires_action`（54 次工具全部 allow、审批表为空）。

**后果**：切换后凡是 agent 处于"需要动作"的等待窗口，看板都会亮黄卡——今晚已经连着两轮误判过。

**B 机已在影子副本修正为**：

```js
if (sid && pending && pending.has(sid)) {
  st = 'waiting_human';
  waitingSince = pending.get(sid) || isoOrNull(session && session.lastActiveAt) || null;
}
```

即：**唯一可信信号 = 待审批记录存在**；`requires_action` 只作为 `session_runtime_state` 原样透出，不参与判定。

修正后影子跑：四员工全 `done`，`validate.js` 仍通过。

> 注：此修正目前**只存在于 B 机影子副本**，仓库 `feat/v2-exporter` 里仍是旧逻辑，等 A 机确认后再推。

---

## 5. 阻塞项三：令牌注入方式变化（迁移成本）

| | v1（当前生产） | v2 |
|---|---|---|
| 令牌来源 | 读 `github-pat.txt` 文件 | 环境变量（`channel.tokenEnv`，默认 `GITHUB_TOKEN`） |
| 切换代价 | — | 需设用户级环境变量，或改 v2 通道代码支持文件令牌 |

B 机建议：**改 v2 支持文件令牌**，避免为一个导出器引入全局环境变量（也便于两台机器迁移）。具体：`lib/channels.js` 在 `resolveToken()` 里增加"若 `channel.tokenFile` 存在则读文件"的分支。

---

## 6. 明晚的执行计划（用户回来后）

1. 把 §3、§4 两处修复落进代码，推 `feat/v2-exporter`（A 机审）
2. 按 §5 增加文件令牌支持
3. 再跑一轮影子 + 逐字段对比
4. 备份 v1 四个文件 → 切换 → 观察两轮心跳与 A 机看板 → 异常则回滚

**回滚点**：`status.json` 与 v1 的 `exporter.js`、`exporter-daemon.js`、`channel.json`、`github-pat.txt` 均可原样还原；v2 不改变 status.json 的 v1 字段语义。

---

## 7. 当前生产状态（截至 23:35）

- v1 导出器在跑，心跳正常，60 秒一轮，GitHub 推送正常
- v1 已包含 23:20 的修正：`waiting_human` 只看审批记录，新增 `requires_action` / `approval_pending` / `approval_request_id`
- 四个正式员工权限未变（Bash=deny、toolGuard=false、fileGuard=true）
- 影子副本保留在 `E:\dsh_space\waker-status\v2-shadow\`，可随时重跑对比
