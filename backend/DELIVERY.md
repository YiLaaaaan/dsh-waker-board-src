# DELIVERY：导出器 v2（B 机 status.json）

> 产出者：后端工程师（数字员工）｜2026-12-10
> 目标机：B 机 `E:\dsh_space\waker-status\`（v1 单文件 Node 导出器升级）
> 本目录 `exporter-v2\` 为完整交付包；**本包只写代码与脚本，未注册任何计划任务、未执行任何脚本**。

## 1. 文件清单与执行者

| 文件 | 作用 | 谁执行 |
|---|---|---|
| `exporter.js` | 单轮导出：采集 → 组装契约 v2 → 原子写 status.json → 按通道推送 | B 机 DSH（`node exporter.js --once` 验收） |
| `exporter-daemon.js` | 常驻外壳：单实例文件锁 + 失败指数退避 60s→240s 封顶；每轮日志以 `started pid=` 开头 | B 机 DSH（部署后由计划任务拉起） |
| `watchdog.js` | 看门狗：检活（锁 pid + 心跳），死/挂死则重启 | B 机 DSH（由 5 分钟计划任务经 watchdog.cmd 调用） |
| `validate.js` | 契约 v2 自验（v1 字段齐全、六态、长度、大小、无凭据字面量） | B 机 DSH（`node validate.js`） |
| `lib/config.js` | 配置加载：config.json > channel.json（v1 兼容）> 默认值 | 无独立执行（被引用） |
| `lib/cli.js` | qoderwake-cn CLI 封装与 JSON 解析 | 无独立执行（被引用） |
| `lib/sanitize.js` | 脱敏截断：凭据打码、绝对路径转文件名、100 字硬截断 | 无独立执行（被引用） |
| `lib/state.js` | 状态持久化（dispatch_no/waiting/history/trace 缓存）+ 单实例文件锁 | 无独立执行（被引用） |
| `lib/collect.js` | 采集：runs/sessions/待审批（v1 源）+ artifacts + trace 四段耗时 + 失败原因 | 无独立执行（被引用） |
| `lib/contract.js` | 契约 v2 组装、v1 字段常量、尺寸控制（<64KB） | 无独立执行（被引用） |
| `lib/channels.js` | 通道抽象：github / gitee / none；令牌由配置注入 | 无独立执行（被引用） |
| `config.example.json` | 配置模板（**无凭据**，令牌只写环境变量名） | B 机 DSH（复制为 config.json 后填仓库名） |
| `run-daemon.cmd` | 计划任务入口（常驻） | 被计划任务调用 |
| `watchdog.cmd` | 计划任务入口（看门狗） | 被计划任务调用 |
| `smoke-gitee.ps1` | Gitee 15 分钟冒烟：建仓 → PUT → GET 回读校验 | **B 机 DSH**（手动执行） |
| `register-task.ps1` | 注册双计划任务（登录触发 + 每 5 分钟一次性触发） | ⚠️ **用户当面确认后本人执行**（提权），B 机 DSH 不得代执行 |
| `SMOKE.md` | 实测记录（node --check / 单轮导出+校验 / 杀进程拉起 / Gitee 冒烟） | B 机 DSH 填写 |

## 2. 部署步骤（B 机 DSH）

1. 备份现网 v1 文件：`exporter.js`、`exporter-daemon.js`、`channel.json`、`status.json`、`exporter.log`（回滚只需要还原备份）。
2. 把本目录内容复制进 `E:\dsh_space\waker-status\`（保持 `lib\` 子目录结构；目录自定位，无需改路径）。
3. 语法检查：对 6 个 js 文件逐一 `node --check`（exporter.js、exporter-daemon.js、watchdog.js、validate.js、lib\*.js）。
4. 单轮验收：`node exporter.js --once --no-push` → `node validate.js`（必须输出 ✅）。
5. 通道确认：
   - 已存在旧 `channel.json`（github）时无需改动，v2 自动兼容读取，令牌沿用“由配置注入”的既有方式；
   - 切 Gitee：新建 `config.json`，`channel.type=gitee`、`branch=master`、`tokenEnv=GITEE_TOKEN`（示例如下），令牌放用户环境变量。
6. 重启常驻：结束旧 daemon 进程（其在计划任务 `DSH-WakerExporter` 下会被旧任务自动重拉——请先禁用旧任务）→ 由用户确认后执行 `register-task.ps1` 重建任务 → 观察 `exporter.log` 出现 `started pid=` 轮次。
7. Gitee 冒烟（仅切 Gitee 时需要）：`powershell -ExecutionPolicy Bypass -File smoke-gitee.ps1`。
8. 杀进程验证：结束导出器 node 进程，≤5 分钟看门狗应拉起；结果填 SMOKE.md。

Gitee 通道配置示例（config.json，**不含令牌**）：

```json
{
  "registry": "E:\\dsh_space\\qoderwake\\wakers.json",
  "channel": {
    "type": "gitee",
    "owner": "<gitee 用户名或组织>",
    "repo": "waker-status",
    "branch": "master",
    "path": "status.json",
    "tokenEnv": "GITEE_TOKEN"
  }
}
```

令牌注入方式（三选一，均不落仓库文件）：
1. 环境变量 `tokenEnv` 指定的变量名（推荐，如 `GITHUB_TOKEN` / `GITEE_TOKEN`）；
2. 环境变量 `tokenFileEnv` 指定的变量名，其值为令牌文件路径（路径只在运行时注入）；
3. 兼容 v1：旧配置的 `token_file` 字段（值在运行时读取，不写入任何产出文件）。

## 3. 契约 v2 映射与 v1 字段保留证据

### 3.1 v1 字段（原样保留，代码位置）

| v1 字段 | 代码位置 |
|---|---|
| `generated_at` | `lib/contract.js#buildPayload`（顶层） |
| `exporter.host / version / cli / duration_ms / source` | `lib/contract.js#buildPayload`（exporter 块前五行，注释“v1 原有字段”） |
| `wakers[].role / waker_id / automation_id` | `lib/contract.js#buildPayload` 循环体 |
| `latest.run_id / session_id / session_title / state / run_status_raw / session_status_raw / session_runtime_state / started_at / finished_at / duration_ms / summary / summary_note / credits / artifacts` | `lib/contract.js#latestFor`（注释“v1 原有字段（不删不改名）”）；常量 `V1_LATEST` 全量声明 |
| 待审批判定、run 状态映射、artifacts 表格解析 | `lib/collect.js` 中 `parseApprovals / mapRunState / getArtifacts`（沿用 v1 规则） |

`validate.js` 会逐项断言上述 v1 字段存在（`V1_TOP / V1_EXPORTER / V1_WAKER / V1_LATEST` 常量来自 `lib/contract.js`），v1 字段缺失即校验失败。

### 3.2 v2 新增映射

| 契约 v2 要求 | 实现 |
|---|---|
| `schemaVersion=2`、`dispatch_no`、`account{credits,source}`、`history[]` | `lib/contract.js#buildPayload`；`dispatch_no` 为本地持久化的成功轮次序号（见 §5 假设） |
| `exporter.heartbeat_at / pid / last_ok_at / last_error` | 每轮写入；`pid` 优先取 daemon pid（环境注入 `WAKER_DAEMON_PID`）；`last_error ≤200 字` |
| `latest.waiting_since`（waiting_human 必填） | `lib/collect.js` 按角色持久化首次进入时刻，离开即清空；`waiting_human` 判定沿用 v1 待审批规则 |
| `latest.error_summary`（≤100 字） | `automation inspect run --run-id --format json` 提取（多候选键），`clip()` 脱敏截断；仅 failed 写入 |
| `latest.trace{queued_ms,dispatch_ms,exec_ms,total_ms}` | `trace list --session-id --limit` → `trace show --trace-id --format json`；多候选键 + spans 计算 + 算术补齐；取不到为 null |
| `latest.artifacts[]` 路径数组 | `session artifacts --session-id --include-file-changes`（旧 CLI 不认参数时自动降级）；绝对路径仅保留文件名 |
| 六态枚举 | `queued/running/waiting_human/done/failed/never` 冻结；无运行记录=`never`；未知原始状态归入 `queued`，原文保留 `run_status_raw` |
| 单文件 <64KB | `enforceSize()`：history 从旧丢弃 → artifacts 截 10 条 → 压缩 JSON；仍超限则本轮放弃写盘 |
| history 仅最近 20 条 | `lib/collect.js` 终态去重追加 + 按 `finished_at` 倒序滚动 |

采样示例（单角色，字段顺序即实际输出顺序）：

```json
{
  "role": "backend",
  "waker_id": "3cf0a8284846",
  "automation_id": "tr_663f5d3fa89671e465977678",
  "latest": {
    "run_id": "rn_64aaecf0a75c4fd9",
    "session_id": "752c4dbb-623d-5ab6-ae1e-e01ea7dc5a55",
    "session_title": "后端工程师-派单 #1 probe-backend-001",
    "state": "done",
    "run_status_raw": "success",
    "session_status_raw": "stopped",
    "session_runtime_state": "waiting_input",
    "started_at": "2026-12-10T20:24:29.592+08:00",
    "finished_at": "2026-12-10T20:25:23.865+08:00",
    "duration_ms": 54273,
    "summary": null,
    "summary_note": "CLI 不提供最终回复文本（transcript 加密存本地），看板只能展示状态与产物路径",
    "credits": null,
    "artifacts": [],
    "waiting_since": null,
    "error_summary": null,
    "trace": { "queued_ms": null, "dispatch_ms": null, "exec_ms": null, "total_ms": 54273 }
  }
}
```

## 4. 红线自检

- **无凭据**：全部文件不含任何令牌值；凭据前缀在 `lib/sanitize.js` 与 `validate.js` 中以字符串拼接构造，静态扫描无字面量；凭据只写“由配置注入”。
- **输出脱敏**：`summary / error_summary / last_error / session_title` 统一经 `scrub()+clip()`——凭据打码、Windows/Unix 绝对路径转文件名、长度硬截断。
- **六态枚举冻结**：`lib/contract.js#SIX_STATES` 唯一定义，其它代码不新增任何状态值。
- **只读原则**：所有 CLI 调用均为查询类（runs/list/artifacts/trace/inspect），不派单、不点确认、不改远端数据（唯一写操作是对目标仓 status.json 的 Contents PUT）。
- **本包未执行**：未注册计划任务、未运行 smoke、未做任何 git 操作（按派单要求由 B 机 DSH/用户执行）。

## 5. 假设与未验证（不写成结论的部分）

1. **trace JSON 字段名未验证**：`trace list/trace show` 的 JSON 结构尚未在现网逐字段核对，解析器用多候选键（queuedMs / dispatch_ms / spans 起止时间等）加算术补齐兜底；取不到的段一律 `null`，绝不编造 0。首个真实 failed/running run 出现后应按实际输出收紧解析。
2. **dispatch_no 语义假设**：按“本地成功轮次序号”实现（仅推送成功或本地模式轮次递增，远端序列无空洞）。若 A 侧定义为别的含义，需要对齐后小改 `lib/contract.js#buildPayload` 一处。
3. **Gitee v5 行为未实测**：PUT 需要 sha 的存在性、默认分支名（脚本默认 `master`）、创建仓私有仓参数均按官方文档编写，由 `smoke-gitee.ps1` 冒烟验证（15 分钟循环 ~15 轮 PUT→GET）。
4. **waiting_human 判定沿用 v1**：仅以 `permission approval list` 是否存在待批记录为准，未引入新字段。
5. **失败原因字段来源**：优先 `automation inspect run --format json`；若该命令在现网版本不可用，`error_summary` 保持 null（不中断导出）。
6. **单轮耗时**：trace/artifacts 增加每角色 CLI 查询，预计单轮 +5~10 秒（60 秒周期内可容纳，**未实测**；终态 run 的 trace 已有本地缓存，重复轮次不再查）。

## 6. 风险点

| 类别 | 说明与对策 |
|---|---|
| 并发 | 单实例文件锁（`exporter.lock`，pid 存活 + 12h 过期回收）；watchdog 与 daemon 共用同一锁，不会双实例双推送 |
| 数据一致性 | status.json 原子写（tmp+rename）；`dispatch_no` 只在成功轮推进；采集失败时沿用上一轮 wakers，不让看板数据被清空 |
| 心跳语义 | `heartbeat_at` 每轮写（含采集失败轮，只要本地可写）；`last_ok_at` 为最近一次“生成+推送”成功时刻，写入下一轮载荷；远端文件未更新即代表进程死或通道断（A 侧 90s 阈值可同时覆盖两种故障） |
| 回滚 | v2 不修改 A 机 v1 解析器；B 机保留旧文件备份即可整体回退；v2 只增字段，v1 看板不受影响 |
| 老数据兼容 | 旧 `channel.json` 原样可读；新 `config.json` 优先；history 从空开始自然累积 |
| 计划任务 | `register-task.ps1` 属高危系统修改，必须用户当面确认后执行；重复注册为覆盖式（-Force），不会叠加任务 |

## 7. 给 B 机 DSH 的 push 建议

分支 `feat/v2-exporter`，建议提交内容为本目录全部文件（`exporter-v2/`）。本交付不含任何凭据与密钥，可公开推送。
