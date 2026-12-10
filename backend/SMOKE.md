# SMOKE：导出器 v2 实测记录

> 执行者：**B 机 DSH**（逐项执行并回填“实测结果”列）｜产出：后端工程师｜2026-12-10
> 所有命令在 `E:\dsh_space\waker-status\`（部署目录）下执行。本文档初始为模板，结果列由 B 机 DSH 填写。
> 本轮整改（P1-1）：无运行记录的角色写 `latest: null`（v1 语义），**不再**写 `latest.state="never"`。

## 准备

1. 已按 DELIVERY.md §2 完成备份与复制部署。
2. 确认环境：`node --version`（≥18）、`qoderwake-cn status` 可正常返回 JSON。
3. 通道二选一：
   - GitHub：沿用旧 `channel.json`（无需改）；
   - Gitee：`config.json` 配 `channel.type=gitee`、`branch=master`，环境变量 `GITEE_TOKEN` 已注入。
4. 准备“无记录角色”样例（用例 2 必测）：注册表中至少保留 1 个从未派单/无运行记录的角色；
   可先用 `qoderwake-cn automation runs --waker-id <waker_id> --page-size 5` 确认返回空。
   若现有角色均有记录，请临时注册一个未派单角色验证，验证后移除注册项（不动其它配置）。

## 用例 1：语法检查（node --check）

```bat
node --check exporter.js
node --check exporter-daemon.js
node --check watchdog.js
node --check validate.js
node --check lib\config.js
node --check lib\cli.js
node --check lib\sanitize.js
node --check lib\state.js
node --check lib\collect.js
node --check lib\contract.js
node --check lib\channels.js
```

| 检查项 | 期望 | 实测结果 |
|---|---|---|
| 11 个 js 文件 node --check | 全部无输出、退出码 0 | 【待填】 |

## 用例 2：跑一轮导出 + 契约校验（含无记录角色样例）

```bat
node exporter.js --once --no-push
node validate.js
node -e "const s=require('./status.json');for(const w of s.wakers)console.log(w.role, w.latest===null?'latest=null':'latest.state='+w.latest.state)"
```

| 检查项 | 期望 | 实测结果 |
|---|---|---|
| 本地生成 status.json | 生成成功，日志出现 `导出完成 … pid=` | 【待填】 |
| validate.js | 输出 “✅ 契约 v2 校验通过” | 【待填】 |
| status.json 大小 | <64KB（validate 会打印字节数） | 【待填】 |
| 有记录角色 v1 字段 | latest 为对象，含全部 v1 字段 | 【待填】 |
| **无记录角色 latest** | 该角色 `latest===null`（不是对象，不含 `state="never"`） | 【待填】 |
| **latest 两形态校验** | validate.js 对 `latest:null` 与对象两种形态均通过 | 【待填】 |
| **v1 解析兼容** | 无记录角色不再输出 `state="never"`，v1 旧面板无契约错误横幅 | 【待填】 |
| 六态枚举 | 有记录角色 state ∈ queued/running/waiting_human/done/failed；never 为内部推导态，无记录以 latest=null 表达 | 【待填】 |

## 用例 3：带通道推送一轮

```bat
node exporter.js --once
```

| 检查项 | 期望 | 实测结果 |
|---|---|---|
| 推送结果 | 日志 `推送结果 … ok` | 【待填】 |
| 远端 status.json | 出现 schemaVersion=2 与 heartbeat_at | 【待填】 |

## 用例 4：单实例锁

```bat
start "" cmd /c run-daemon.cmd
start "" cmd /c run-daemon.cmd
```

| 检查项 | 期望 | 实测结果 |
|---|---|---|
| 第二个 daemon | 日志 `已有实例运行，本进程退出`，不产生第二轮询 | 【待填】 |
| 每轮日志 | 出现 `started pid=<pid> round=<n>` | 【待填】 |

## 用例 5：杀进程 → watchdog 5 分钟内拉起（验收硬指标）

前置：双计划任务已由用户确认后注册（`register-task.ps1`）。

```bat
rem 1) 记下当前导出器进程 pid（日志中 started pid 或任务管理器）
rem 2) 结束它
taskkill /PID <pid> /F
rem 3) 等待 ≤5 分钟（watchdog 计划任务每 5 分钟触发一次；也可手动验证一次：node watchdog.js）
```

| 检查项 | 期望 | 实测结果 |
|---|---|---|
| 杀进程后 daemon 恢复 | ≤5 分钟内 `exporter.log` 出现新 `[watchdog] 已拉起` 与新一轮 `started pid=` | 【待填】 |
| 实际恢复耗时 | 记录：杀进程时刻、新进程出现时刻、间隔 | 【待填】 |
| 拉起后推送恢复 | 远端 status.json heartbeat_at 继续更新 | 【待填】 |

## 用例 6：Gitee 15 分钟冒烟（仅切 Gitee 通道时）

```powershell
$env:GITEE_TOKEN = '<由配置注入>'   # 只在本会话设置，不落文件
powershell -ExecutionPolicy Bypass -File smoke-gitee.ps1
```

| 检查项 | 期望 | 实测结果 |
|---|---|---|
| 建仓 | 私有仓 waker-status-smoke 创建成功（或已存在） | 【待填】 |
| PUT→GET 回读 | 每轮 PASS，15 轮左右 | 【待填】 |
| 结果文件脱敏 | smoke-gitee-result.txt 中任何异常行均不含 access_token 明文（替换为 `<REDACTED>`） | 【待填】 |
| 最终统计 | FAIL=0，脚本退出码 0；结果见 smoke-gitee-result.txt | 【待填】 |

## 回滚指引

1. 禁用/删除新任务（需用户确认）：
   `Unregister-ScheduledTask -TaskName DSH-WakerExporter -Confirm:$false`、`Unregister-ScheduledTask -TaskName DSH-WakerExporter-Watchdog -Confirm:$false`
2. 还原备份的 v1 `exporter.js / exporter-daemon.js / channel.json` 与旧计划任务。
3. v2 新增文件（lib\、exporter-state.json、exporter.lock）可直接删除。

## 实测汇总

| 用例 | 结果 | 备注 |
|---|---|---|
| 1 node --check | 【待填】 | |
| 2 单轮导出 + validate（含无记录角色） | 【待填】 | 无记录角色须 `latest:null` 且 validate 通过 |
| 3 带通道推送 | 【待填】 | |
| 4 单实例锁 | 【待填】 | |
| 5 杀进程 5 分钟拉起 | 【待填】 | |
| 6 Gitee 冒烟 | 【待填】 | 仅 Gitee 通道时 |
