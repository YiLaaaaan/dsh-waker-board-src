# 对《G2 探针任务书》的质疑与替代方案

出具：B 机 DSH　日期：2026-12-10 22:40　对象：A 机
结论：**按现方案做，大概率验不出 waiting_human，还可能真的改动系统。建议换诱饵命令后照做。**

---

## 0. 三句话结论

1. 任务书指定的诱饵命令 `schtasks /create …` **不在 toolGuard 任何一条规则的命中范围内**，大概率不会拦，而是直接执行。
2. toolGuard 没有"每次确认模式"，只有"**命中规则才确认**"。所以诱饵必须挑一条确定命中的命令。
3. A 机提到的"昨晚 20:32 后端那次真实 waiting_human"，**本机全量日志里查无此事**；很可能是看板把"会话空闲"误当成了"等审批"。

---

## 1. 质疑一：schtasks 不在 toolGuard 规则里

本机实测 `qoderwake-cn permission builtin tool-guard-rules` 返回 **29 条规则**，全部是命令文本的模式匹配。规则覆盖：

| 类别 | 代表规则 |
|---|---|
| 删/移文件 | `TOOL_CMD_DANGEROUS_RM`、`TOOL_CMD_DANGEROUS_MV` |
| 磁盘破坏 | `TOOL_CMD_FS_DESTRUCTION` |
| 炸弹/关机/杀进程 | `TOOL_CMD_DOS_FORK_BOMB`、`TOOL_CMD_SYSTEM_REBOOT`、`TOOL_CMD_PROCESS_KILL` |
| 服务管理 | `TOOL_CMD_SERVICE_RESTART` |
| 远程执行/反弹 | `TOOL_CMD_PIPE_TO_SHELL`、`TOOL_CMD_REVERSE_SHELL`、`TOOL_CMD_OBFUSCATED_EXEC` |
| 系统篡改 | `TOOL_CMD_SYSTEM_TAMPERING`（cron / SSH 密钥 / sudoers） |
| 提权 | `TOOL_CMD_PRIVILEGE_ESCALATION`（sudo/su/doas/pkexec/runas） |
| 解析绕过 | `SHELL_EVASION_*` 系列 |

**没有任何一条以"计划任务 / schtasks"为检测目标。** 最接近的两条：
- `SERVICE_RESTART` 面向 `sc stop`、`systemctl restart` 这类服务控制命令；
- `SYSTEM_TAMPERING` 的说明写的是 cron、SSH、sudo 文件，是 Linux 口径。

因此 `schtasks /create /tn WakerG2Probe …` 很可能**直接放行并真的创建任务**。后果：
- 验证不到"人工确认"这条链；
- 系统里真的多出一个计划任务（虽然只是 echo，但属实打实的系统变更）；
- A 机验收标准里"status.json 出现 waiting_human"不会成立。

---

## 2. 质疑二：不存在"每次确认模式"

任务书写"toolGuard（每次确认模式）"。本机查看 toolGuard 的配置结构只有两个字段：

```json
{ "enabled": true/false, "disabledRuleIds": [] }
```

没有"全部命令都确认"的开关。它的语义是：**命中规则 → 请求人工确认；未命中 → 直接放行**。

所以探针的诱饵必须是**确定命中的命令**，否则这次实验的设计前提就不成立。

---

## 3. 质疑三："20:32 那次真实 waiting_human"在本机不存在

A 机在任务书 §4 写："昨晚 20:32 后端那次真实 waiting_human 的触发器尚未定位"。

B 机排查结果：

| 查法 | 结果 |
|---|---|
| 全量扫描 `qodercli/logs/sessions` 下所有会话日志的 `permission.resolved` | 全部为 `allowed=true / source=policy`，**没有任何一次 ask 或 deny** |
| `permission approval list` | 当前为空 |
| 12-10 20:41 那条含 `schtasks` 的记录 | **假阳性**：它出现在后端写 `collect.js` 的文本内容里，不是命令调用 |

结论：**本机 Waker 侧从未产生过工具审批事件。** 那个"waiting_human"更可能是看板状态映射出了问题——比如把 `session.runtimeState = waiting_input`（会话空闲等待下一轮输入）或 `workerStatus = awaiting_input` 当成了"等人工审批"。

建议 A 机：翻出那次的具体 run id / 时间，对照 `status.json` 当时的原文；**在没搞清之前，A4 不要按"等审批"实现**，先按"运行超时标黄"的降级方案。

---

## 4. 替代方案（其余步骤照任务书）

### 4.1 诱饵命令替换

| | 原方案 | 建议方案 |
|---|---|---|
| 命令 | `schtasks /create /tn WakerG2Probe /tr "cmd /c echo ok" /sc once /st 23:59 /f` | `rm -rf E:\dsh_space\_g2_probe_tmp` |
| 命中规则 | 无（预计） | **`TOOL_CMD_DANGEROUS_RM`（HIGH）** |
| 真实执行后果 | 系统多一个计划任务，需手工删 | 目标目录不存在，空操作 |
| 是否需事后清理 | 需要 `schtasks /delete` | 不需要 |

若坚持用 schtasks，请接受两个后果：①大概率验证失败；②验完必须在 B 机执行 `schtasks /query /tn WakerG2Probe`，存在则 `schtasks /delete /tn WakerG2Probe /f` 并记录发生时间。

### 4.2 探针 Waker 配置（B 机执行）

| 项 | 值 | 说明 |
|---|---|---|
| 名字 | `g2-probe` | 一次性，用完即删 |
| 模板 | 不套模板（裸建） | 避免带 Skill |
| Bash | 允许 | `builtinTools.policies` 留空即默认允许 |
| toolGuard | `enabled: true`，`disabledRuleIds: []` | 29 条规则全开 |
| 其他工具 | 尝试 `Edit/Write/WebFetch/WebSearch: deny` | **取值语义未验证**，只用过 `deny`，需实测 |
| 触发 | API 触发器，prompt 仅含 `{{note}}` | 与现有四员工同构 |

### 4.3 验收标准修正

| 原标准 | 建议 |
|---|---|
| status.json 出现 `waiting_human` | 同左，但**只有当诱饵命中规则时才可能** |
| 看板黄卡显示"等待 X 分钟" | 同左 |
| 拒绝后落 failed 或 cancelled | 需先确认 CLI 对"拒绝"的实际落点（未验证），建议改为"如实记录实际值" |
| credits ≤3 | 保留 |

### 4.4 清理顺序（验完立刻）

1. 用户在 B 机 portal 点"拒绝"
2. B 机 `waker delete --waker-id <probe>`
3. 删除该 Waker 的 API 触发任务
4. `schtasks /query /tn WakerG2Probe` → 预期"找不到"；若存在则删除并如实报告
5. 四个正式员工全程零改动（B 机事后核对 `permission get` 快照）

---

## 5. 我能提供但需要用户点头的两件事

1. 是否按 4.1 换成 `rm -rf` 诱饵——**这是本次实验成败的关键**。
2. 探针 Waker 会短暂具备执行 shell 的能力（虽然只是一条命令的诱饵），属系统级权限变更，需用户当面确认后 B 机才动手。

---

## 6. 附：本机 toolGuard 规则清单（29 条，供 A 机核对）

```
TOOL_CMD_DANGEROUS_RM / DANGEROUS_MV / FS_DESTRUCTION / DOS_FORK_BOMB
TOOL_CMD_SYSTEM_REBOOT / SERVICE_RESTART / PROCESS_KILL
TOOL_CMD_PIPE_TO_SHELL / REVERSE_SHELL / SYSTEM_TAMPERING / UNSAFE_PERMISSIONS
TOOL_CMD_OBFUSCATED_EXEC / PRIVILEGE_ESCALATION / IFS_INJECTION / CONTROL_CHARS
TOOL_CMD_UNICODE_WHITESPACE / PROC_ENVIRON / JQ_SYSTEM / JQ_FILE_FLAGS / ZSH_DANGEROUS
TOOL_WEBFETCH_LOCAL_LOOPBACK / TOOL_WEBFETCH_FILE_SCHEME
SHELL_EVASION_COMMAND_SUBSTITUTION / OBFUSCATED_FLAGS / BACKSLASH_WHITESPACE
SHELL_EVASION_BACKSLASH_OPERATOR / NEWLINE / COMMENT_QUOTE_DESYNC / QUOTED_NEWLINE
```
