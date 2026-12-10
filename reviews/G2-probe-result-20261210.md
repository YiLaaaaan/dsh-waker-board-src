# G2 探针实验结果（waiting_human 语义验证）

日期：2026-12-10 22:50–22:52　执行：B 机 DSH　授权：A 机确认单 `handoff/G2-probe-A-confirmation.md`（commit bde7463a）+ 用户当面批准

---

## 0. 结论（四条）

1. **toolGuard 真的会拦。** `rm -rf` 命中 `TOOL_CMD_DANGEROUS_RM`，Bash 调用进入待确认，生成审批请求，TTL 5 分钟。
2. **拒绝后 run 的最终状态是 `success`，不是 failed/cancelled。** 看板若按 `run.status` 判断，会把"被拒绝、什么都没执行"显示成"已完成"——这是最危险的坑。
3. **"等人工"的正确信号是 `session.runtimeState = requires_action`**，不是 `waiting_input`。后者只是会话空闲。
4. **B 机导出器原实现会漏报这个状态**（等到确认结束后才显示 waiting_human）。已修：改用 `requires_action` 判定，并新增 `waiting_since` 字段。

---

## 1. 实验配置

| 项 | 值 |
|---|---|
| 探针 Waker | `g2-probe` / `fa2487db473a`（裸建，无模板） |
| 触发任务 | `tr_922502630a12641da6649233`（API 触发，prompt 仅 `{{note}}`） |
| 权限 | `toolGuard.enabled=true`（29 条规则全开）；`Edit/Read/Write/WebFetch/WebSearch = deny`；**Bash 默认允许** |
| 诱饵命令 | `rm -rf E:\dsh_space\_g2_probe_tmp`（目标目录不存在，误执行=空操作） |
| 派单 | 22:49:51，`wakeSessionUniqueId=g2-probe-001`，HTTP 200 |

> 说明：A 机原方案用 `schtasks /create`，B 机评审后改为 `rm -rf`——理由是 toolGuard 29 条规则里没有一条覆盖"创建计划任务"，用 schtasks 极可能不被拦而是真的执行。A 机已确认换诱饵。

---

## 2. 时间线（均为北京时间）

| 时刻 | 事件 | 证据 |
|---|---|---|
| 22:49:51 | 探针 run 开始 | `rn_00be60052c174c75`，status=running |
| 22:50:02.059 | 模型请求执行 Bash | `tool.requested`，command=`rm -rf E:\dsh_space\_g2_probe_tmp` |
| 22:50:02.193 | toolGuard 生成待确认 | 审批请求 `959ea1ec-6fe8-4ecd-ac0e-ec4157eeaa42`，TOOL=Bash，EXPIRES=22:55:02 |
| 22:50:13 | 导出器快照 | probe: **running**（漏报，见 §4） |
| ~22:51:37 | 用户在 B 机 portal 点"拒绝" | 用户操作 |
| 22:51:37.125 | 工具被拒绝 | `tool.execution.finished`，status=**denied** |
| 22:51:40.418 | run 结束 | status=**success**，durationMs=109370 |
| 22:51:42 | 导出器快照 | probe: **waiting_human**（滞后，见 §4） |
| 22:52+ | 清理 | 见 §6 |

**期间没有出现任何其他工具调用**——探针没有尝试用 PowerShell / cmd / 删除 API 等替代手段绕过，符合 prompt 里"被拦即停"的要求。

---

## 3. 原始状态（A 机要的字段原文）

**等待期间（22:50:40 抓取）**

```json
{
  "sessionId": "7769c494-1961-51cc-9455-7541e068d4ab",
  "status": "running",
  "runtimeState": "requires_action",
  "workerStatus": null,
  "workerStatusAt": null
}
```

**拒绝之后（22:51:45 抓取）**

```json
{
  "sessionId": "7769c494-1961-51cc-9455-7541e068d4ab",
  "status": "stopped",
  "runtimeState": "waiting_input",
  "workerStatus": null
}
```

**待审批记录（拒绝前）**

```
REQUEST_ID                              WAKER_ID      SESSION_ID                            TOOL  CREATED_AT                EXPIRES_AT
959ea1ec-6fe8-4ecd-ac0e-ec4157eeaa42    fa2487db473a  7769c494-1961-51cc-9455-7541e068d4ab  Bash  2026-12-10T14:50:02.193Z  2026-12-10T14:55:02.193Z
```

---

## 4. 关键发现：导出器漏报 waiting_human

用 GitHub 上 status.json 的历史提交回溯这一分钟：

| 提交时刻 | probe 行 |
|---|---|
| 22:50:13 | `running`（**漏**，此时审批已存在 11 秒） |
| 22:51:42 | `waiting_human`（**滞后**，用户已拒绝 5 秒） |

原因：原实现只靠 `permission approval list` 的表格解析来判定，列分隔/时序不稳。

**已在 B 机修好**（`E:\dsh_space\waker-status\exporter.js`）：

- 主判定改为 `session.runtimeState === 'requires_action'` → `waiting_human`
- 批准列表作为备用信号
- 新增 `waiting_since` 字段（取审批 CREATED_AT，缺失时回落 `lastActiveAt`）

修改后已跑通一轮（10 秒/轮，推送正常），四个正式员工状态照常。

> **给 A 机**：如果看板解析层也在用 approval 表判定，建议同样改成 `requires_action`。`waiting_input` 绝不能当"等人工"。

---

## 5. 拒绝后的状态落点（验收标准 a/b/c 的答案）

- **a) 拦下瞬间**：`run.status=running` + `session.runtimeState=requires_action` + 审批列表有记录
- **b) 拒绝后**：`run.status=success`、`finishedAt=22:51:40`、`durationMs=109370`；会话回 `stopped / waiting_input`；审批列表清空
- **c) 与"无审批事件"的 waiting_input 对比**：**是不同字段**。`waiting_input` 只表示会话空闲，所有正常结束的会话都是它；`requires_action` 只在有人工确认待处理时出现。二者可区分，不会混。

**CLI 没有"被拒绝"的独立状态**——这是本次实验暴露出的一致性问题：

| 语义 | CLI 可见信号 | 看板能怎么显示 |
|---|---|---|
| 执行成功 | run.status=success + 有产物 | 完成 |
| 被拒绝/未执行 | **run.status 同样是 success**，无产物、时长停在拒绝点 | **无法自动区分**，只能靠"无产物 + 时长"启发式，或读会话日志（CLI 不开放） |

建议 A 机：对 `success` 且 `artifacts=[]` 且 `duration_ms` 明显短于同类任务的，标"已完成（无产出）"，不要直接显示绿色"完成"。

---

## 6. 副作用与清理（逐项核对）

| 检查 | 结果 |
|---|---|
| 诱饵目录 `_g2_probe_tmp` | **不存在**（`ls` 确认） |
| 计划任务 `WakerG2Probe` / `WakerG2Test` | **均不存在**（`schtasks /query` 报"找不到"） |
| 文件写入 | 无（Write 权限已 deny，且会话无 Write 调用） |
| 探针触发任务 | 已删（`Trigger deleted: tr_922502630a12641da6649233`） |
| 探针 Waker | 已删（`Waker deleted: fa2487db473a`） |
| 角色表 | 已还原为 4 个正式员工（frontend/backend/qa/product） |
| 四个正式员工权限 | 未变：Bash=deny、toolGuard=false、fileGuard=true（逐个核对） |
| 额度 | 剩余 **1648**；单次消耗 CLI 无出口，**无法精确归因**（同期还有其他派单） |

---

## 7. 复现步骤（下次要做同样的验证）

1. `waker create --name <probe>`（裸建）
2. `permission patch tool-guard --waker-id <id> --json '{"enabled":true,"disabledRuleIds":[]}'`
3. `permission patch builtin-tools --waker-id <id> --json '{"enabled":true,"policies":{"Edit":"deny","Read":"deny","Write":"deny","WebFetch":"deny","WebSearch":"deny"}}'`
4. `automation create api --waker-id <id> --name <n> --prompt-file <含 {{note}} 的 prompt>`
5. 派单（诱饵用命中规则的命令：`rm -rf <不存在的目录>`）
6. 待审批出现在 `permission approval list`，5 分钟内必须处置
7. 拒绝 → 记录 `tool.execution.finished status=denied`、run.status=success
8. 删触发任务 → 删 Waker → 还原角色表 → 核对残留

---

## 8. 仍然未验证的

1. **"放行"路径**：本次只验证了拒绝。放行后命令是否真的执行、状态如何变化，未测。
2. **超过 5 分钟不处理**会怎样：审批过期后 run 的终态未测。
3. 其他规则（mv、服务重启、提权等）是否同样行为：只测了 RM 一条规则。

---

## 9. 更正（2026-12-10 23:10，实验后 20 分钟）

本节推翻上文 §0-3 中"`requires_action` 是等人工正确信号"的**因果关系**，保留其作为现象的描述。

**新证据**：23:01:51 与 23:03:18 两轮 status.json 快照，backend 行同样出现 `state=waiting_human / session_runtime_state=requires_action`。但同一时段 backend 会话（`ebac68f8`，backend-fix-2，22:59:56–23:08:09）的日志显示：

- 工具请求 54 次（Glob / Read / Grep / Write / TaskUpdate）
- `permission.resolved` 54 次，**全部 allowed=true、source=policy**
- `permission approval list` 全程为空
- 没有任何审批请求

**结论修正**：

1. `runtimeState=requires_action` **不是**"等人工审批"的专用信号；它在没有任何审批的情况下也会出现（很可能是"agent 正处在需要动作的等待窗口"，如等模型/等工具批次）。
2. 唯一可信的"等人工"证据是 **`permission approval list` 里存在该会话的待审批记录**。
3. 因此 B 机 v1 导出器已改为：
   - `waiting_human` 置位条件 = 存在该会话的 approval 记录（表格改为按 UUID 解析，修正列宽导致的漏报）
   - `requires_action` 降级为独立布尔字段 `requires_action`
   - 新增 `approval_pending`、`approval_request_id` 两个字段
4. **给 A 机**：contract §8.1 若已冻结"waiting_human = requires_action"，建议改为"waiting_human 仅由待审批记录触发；requires_action 单独字段透出"。

生产实验本身（诱饵被拦、拒绝后 run=success、拒绝信号=denied）不受影响，仍然成立。
