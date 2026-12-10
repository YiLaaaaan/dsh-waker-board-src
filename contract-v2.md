# status.json 数据契约 v2（定稿）

- 版本：v2 定稿（二轮整改后）｜冻结日期：2026-12-10｜状态：**冻结（只增不改不删）**
- 基准来源：`backend/lib/contract.js` 内 `V1_*` / `V2_*` 常量与 `SIX_STATES`、`backend/validate.js` 断言、`frontend/README.md`「数据契约（v2 摘要）」。
- **优先级声明**：本文件为契约 v2 的唯一文字基准。与旧文档、旧摘要或实现注释冲突时，以本文件与二轮整改后的代码为准；若代码与本文件出现出入，以代码为准，并在复审时修订本文件（修订需同步更新本文件的对照表）。
- 兼容总原则：**v1 字段一名不改**；v2 只增不改不删；六态枚举冻结；缺字段一律 `null`，不省略外层键。

---

## 1. 顶层结构

| 字段 | 类型 | 归属 | 约束与说明 |
|---|---|---|---|
| `schemaVersion` | number | v2 新增 | 恒为 `2`（`validate.js` 断言 `===2`） |
| `generated_at` | string | v1 保留 | ISO8601；本轮开始时刻 |
| `dispatch_no` | integer | v2 新增 | ≥1；本地持久化的成功轮次序号 +1；仅“生成+推送”成功轮推进，失败轮不推进（失败轮可能重复上一号，下游按号去重需知悉） |
| `exporter` | object | v1 保留 | 见 §2 |
| `wakers` | array | v1 保留 | 每角色一项，见 §3 |
| `account` | object | v2 新增 | 见 §4 |
| `history` | array | v2 新增 | 最近 ≤20 条终态记录，见 §5 |

## 2. `exporter` 区块

| 字段 | 类型 | 归属 | 约束与说明 |
|---|---|---|---|
| `host` | string | v1 保留 | 实现固定值 `B机` |
| `version` | string | v1 保留 | 导出器版本，当前 `2.0.0` |
| `cli` | string | v1 保留 | `qoderwake-cn ` + 实际安装版本（取不到为 `unknown`） |
| `duration_ms` | number | v1 保留 | 本轮组装耗时（毫秒） |
| `source` | string | v1 保留 | 实现固定值 `本机 CLI 只读查询` |
| `heartbeat_at` | string | v2 新增 | ISO8601；每轮写（采集失败但有上轮数据时仍写盘）；A 侧 >90s 判离线 |
| `pid` | integer | v2 新增 | 优先 `WAKER_DAEMON_PID`（daemon 进程号），否则本轮 node 进程号 |
| `last_ok_at` | string \| null | v2 新增 | ISO8601 或 null；最近一次“生成+推送”成功时刻（写入下一轮载荷） |
| `last_error` | string \| null | v2 新增 | ≤200 字（脱敏截断） |

## 3. `wakers[]` 与 `latest`

### 3.1 waker 对象

| 字段 | 类型 | 归属 | 约束与说明 |
|---|---|---|---|
| `role` | string | v1 保留 | 角色名（注册表键） |
| `waker_id` | string | v1 保留 | 员工/数字员工 id |
| `automation_id` | string | v1 保留 | 自动化触发器 id（仅字段名，值按注册表） |
| `latest` | object \| null | v1 保留 | **有运行记录=对象；无运行记录=null（v1 语义，§8）** |

### 3.2 `latest` 对象：v1 保留字段（14 项，一名不改）

| 字段 | 类型 | 约束与说明 |
|---|---|---|
| `run_id` | string \| null | CLI `runId` |
| `session_id` | string \| null | CLI `sessionId` |
| `session_title` | string \| null | ≤40 字（脱敏截断） |
| `state` | enum | 见 §6；`latest.state` 允许值为 `queued / running / waiting_human / done / failed`（`never` 不写入，见 §8） |
| `run_status_raw` | string \| null | CLI 原始 run 状态原文（未知状态归 `queued` 时保留原文） |
| `session_status_raw` | string \| null | CLI 原始 session 状态原文 |
| `session_runtime_state` | string \| null | CLI 原始 session 运行时状态原文 |
| `started_at` | string \| null | ISO8601（原样透传 CLI） |
| `finished_at` | string \| null | ISO8601（原样透传 CLI） |
| `duration_ms` | number \| null | run 耗时（毫秒） |
| `summary` | string \| null | ≤100 字；受开关 `options.summary_enabled` 控制（默认关闭 → null） |
| `summary_note` | string | 固定提示文案（CLI 不提供最终回复文本的说明） |
| `credits` | null | v1 字段名保留；当前实现恒为 null |
| `artifacts` | string[] | 产物路径数组；绝对路径已归一为文件名；采集端最多 200 条，超限时收缩到 10 条（§9） |

### 3.3 `latest` 对象：v2 新增字段（3 项）

| 字段 | 类型 | 约束与说明 |
|---|---|---|
| `waiting_since` | string \| null | ISO8601；`state=waiting_human` 时必填，离开 waiting 即清空；按角色持久化首次进入时刻 |
| `error_summary` | string \| null | ≤100 字（脱敏截断）；仅 `state=failed` 写入 |
| `trace` | object | 四段耗时：`queued_ms / dispatch_ms / exec_ms / total_ms`，每项为 number（≥0）或 null；取不到不编造 0 |

`trace` 子字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `queued_ms` | number \| null | 排队段 |
| `dispatch_ms` | number \| null | 派发段 |
| `exec_ms` | number \| null | 执行段 |
| `total_ms` | number \| null | 总耗时（可由前三段算术补齐） |

### 3.4 `latest` 两形态示例

有运行记录（对象）：

```json
{
  "role": "backend",
  "waker_id": "<waker_id>",
  "automation_id": "<automation_id>",
  "latest": {
    "run_id": "<run_id>",
    "session_id": "<session_id>",
    "session_title": "<标题，≤40 字>",
    "state": "done",
    "run_status_raw": "success",
    "session_status_raw": "stopped",
    "session_runtime_state": "waiting_input",
    "started_at": "2026-12-10T20:24:29.592+08:00",
    "finished_at": "2026-12-10T20:25:23.865+08:00",
    "duration_ms": 54273,
    "summary": null,
    "summary_note": "<固定提示文案>",
    "credits": null,
    "artifacts": [],
    "waiting_since": null,
    "error_summary": null,
    "trace": { "queued_ms": null, "dispatch_ms": null, "exec_ms": null, "total_ms": 54273 }
  }
}
```

无运行记录（null）：

```json
{
  "role": "product",
  "waker_id": "<waker_id>",
  "automation_id": "<automation_id>",
  "latest": null
}
```

## 4. `account`

| 字段 | 类型 | 约束与说明 |
|---|---|---|
| `credits` | number \| null | 额度；当前实现恒为 null |
| `source` | enum | `official` \| `none`；当前实现为 `none` |

## 5. `history[]` 条目

| 字段 | 类型 | 约束与说明 |
|---|---|---|
| `run_id` | string | 终态 run id（去重键） |
| `role` | string | 角色名 |
| `state` | enum | 仅 `done` \| `failed` |
| `finished_at` | string | ISO8601 |
| `total_ms` | number \| null | 优先 trace.total_ms，其次 run.durationMs，取不到为 null |
| `error_summary` | string \| null | ≤100 字 |

- 条数：**≤20**（写端采集滚动 + `buildPayload` 双重 slice）。
- 排序：按 `finished_at` 倒序（最新在前）。
- 仅终态（done/failed）入列；同一 run_id 只保留一条。

## 6. 六态枚举（冻结）

枚举全集：`queued / running / waiting_human / done / failed / never`（`backend/lib/contract.js#SIX_STATES` 唯一定义，其它代码不得新增状态值）。

`latest.state` 的映射规则（`backend/lib/collect.js#mapRunState`）：

| 契约状态 | 原始状态（run.status，忽略大小写） | 说明 |
|---|---|---|
| `queued` | `queued` / `pending` / `dispatched` / `scheduled`，以及**未知原始值** | 未知状态归入非终态 `queued`，原文保留在 `run_status_raw` |
| `running` | `running` / `in_progress` / `started` | |
| `done` | `success` / `done` / `completed` | 终态 |
| `failed` | `failed` / `error` / `timeout` / `cancelled` / `canceled` | 终态 |
| `waiting_human` | 覆盖规则：存在该 session 的待审批记录 | 沿用 v1 待审批判定（`permission approval list`） |
| `never` | 无运行记录（内部推导态） | **不写入 `latest.state`**；线上形态为 `latest:null`（§8） |

## 7. 红线（硬约束）

1. `summary` ≤100 字；`error_summary` ≤100 字；`last_error` ≤200 字（均为脱敏 + 硬截断，含省略号总计不超限）。
2. `history` ≤20 条。
3. 单文件严格 **<65536 字节**（64KB）。
4. **无运行记录的角色写 `latest:null`**，禁止写 `latest.state="never"`（v1 旧解析器不识别 never，P1-1）。
5. 输出不含任何凭据字面量；`artifacts` 仅文件名形态，不带内部绝对路径。
6. 缺字段一律 `null`，不省略外层键（仅限有记录角色的 `latest` 对象与其子对象 `trace`；顶层与 `exporter` 键恒在）。

## 8. 无记录角色语义（P1-1，v1 兼容）

- 触发条件：注册角色 `automation runs` 返回空（从未派单 / 记录过期）。
- 写出形态：`wakers[i].latest === null`；该角色不参与 `latest` 字段断言，`state` 不出现。
- 内部推导：`collect.js` 仍以内部状态 `never` 标记无记录行，但 `contract.js#latestFor` 不再把它物化为 `latest.state`。
- 校验行为（`backend/validate.js`）：`latest` 允许 **null 或对象** 两种形态；对象形态下断言全部 v1/v2 字段与六态；同时禁止 `latest.state="never"` 作为回归护栏。
- 兼容结论：v1 看板解析器对 `latest:null` 原样接受（v1 语义），不再出现契约错误横幅；v2 前端对两种形态均可渲染。

## 9. 尺寸控制（P3-2 边界统一）

- 判定：`Buffer.byteLength(text,'utf8') >= 65536` 即视为超限（与 `validate.js` 的 `<65536` 严格判定一致）。
- 收缩顺序：① `history` 从旧到新丢弃 → ② 每个 `latest.artifacts` 截到 10 条 → ③ 压缩为无缩进 JSON。
- 兜底：三步后仍 ≥65536 则**抛错**，本轮放弃写盘，绝不写出超限文件（不会以旧文件覆盖新结果）。

## 10. 文档 ↔ 代码对照表（自证）

| 本文件条目 | 代码常量 / 断言 | 一致性 |
|---|---|---|
| §1 `schemaVersion / generated_at / dispatch_no / exporter / wakers / account / history` | `backend/lib/contract.js#buildPayload`；`V1_TOP`=[generated_at, exporter, wakers]；`V2_TOP`=[schemaVersion, dispatch_no, account, history]；`validate.js` 顶层断言 | 一致 |
| §2 exporter 五字段 | `V1_EXPORTER`=[host, version, cli, duration_ms, source]；`validate.js` 逐项断言 | 一致 |
| §2 exporter v2 四字段 | `V2_EXPORTER`=[heartbeat_at, pid, last_ok_at, last_error]；`validate.js` 逐项断言 + ISO/整数/≤200 约束 | 一致 |
| §3.1 waker 四字段 | `V1_WAKER`=[role, waker_id, automation_id, latest]；`validate.js` 逐项断言 | 一致 |
| §3.2 latest v1 十四字段 | `V1_LATEST` 常量 14 项；`validate.js` 逐项断言（对象形态） | 一致 |
| §3.3 latest v2 三字段 | `V2_LATEST`=[waiting_since, error_summary, trace]；`validate.js` 逐项断言 | 一致 |
| §3.3 trace 四段 | `backend/lib/contract.js#emptyTrace`；`validate.js` 对 4 个键做 number/null 断言 | 一致 |
| §4 account 两字段 | `buildPayload` 固定 `{credits:null, source:'none'}`；`validate.js` 枚举断言 | 一致 |
| §5 history 六字段 / ≤20 / 终态 | `backend/lib/collect.js` 写入与排序；`buildPayload` slice 20；`validate.js` 条目断言 | 一致 |
| §6 六态冻结 | `SIX_STATES`；`collect.js#mapRunState`；`validate.js` 六态断言 + never 禁写护栏 | 一致 |
| §7 红线数值 | `sanitize.js#clip`（≤max）；`options.history_limit=20`；`MAX_FILE_BYTES=65536` | 一致 |
| §8 无记录 latest:null | `contract.js#latestFor` 无记录分支 `return null`；`validate.js` “latest 为 null 或对象” | 一致 |
| §9 尺寸边界 | `contract.js#enforceSize` 的 `>= limit` 收缩与最终 `>= limit` 抛错 | 一致 |

## 11. 修订记录

| 日期 | 变更 |
|---|---|
| 2026-12-10 | 首次物化定稿：六态枚举、v1 全字段保留清单、v2 新增字段、红线数值、无记录语义（P1-1：latest:null）、尺寸边界统一（P3-2）。以二轮整改后代码为准。 |

## 8.1 waiting_human 语义定稿（G2 探针实验 + §9 更正，B 机，2026-12-10 23:35）

- 唯一可信判定信号 = `permission approval list` 里**存在该会话的待审批记录**（waiting_human 仅由它触发）。
- `runtimeState=requires_action` **不是**审批专用信号：B 机实测 54 次工具全放行、审批表为空的会话也会出现 requires_action（2026-12-10 晚两轮假黄卡即源于此）。现仅原样透出在 `session_runtime_state` 字段供人参考，**不参与判定**。
- `waiting_input` 只是会话空闲（正常结束的终态），绝不可映射 waiting_human；validate 保留负护栏（waiting_human 行 session_runtime_state ≠ waiting_input）。
- 审批表格解析按 UUID 定位会话列（列宽错位会漏报，B 机 v1 实测教训）。
- **消费方注意**：被拒绝的 run 终态 `run.status=success` 且无产物无摘要——CLI 无"被拒绝"独立状态（拒绝记录见 approval 历史 decision=denied）。看板对 done+artifacts 空+summary 空 显示"完成（无产物）"（灰色），不显示绿色"已完成"。
- 审批请求 TTL 5 分钟，超时行为未验证。
- 修订记录：本节早期版本以 requires_action 为主信号，被 B 机 G2 报告 §9 推翻；repo collect.js/validate.js 已同步（本轮 commit）。
