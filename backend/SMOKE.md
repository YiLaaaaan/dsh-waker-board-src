# SMOKE：导出器 v2 实测记录

> 执行者：**B 机 DSH**（逐项执行并回填“实测结果”列）｜产出：后端工程师｜2026-12-10（第三轮同步版）
> 所有命令在 `E:\dsh_space\waker-status\`（部署目录）下执行。本文档初始为模板，结果列由 B 机 DSH 填写。
> 历史轮次：二轮整改（P1-1）：无运行记录角色写 `latest: null`（v1 语义），**不再**写 `latest.state="never"`。
> **第三轮（本轮）**：`waiting_human` 判定改为 **`session.runtimeState === 'requires_action'` 主信号**（G2 实验定稿）；
> approval 列表降为备用信号；`waiting_input` 只是会话空闲，**绝不**映射为 waiting_human。新增用例 7 专测此判定。

## 准备

1. 已按 DELIVERY.md §2 完成备份与复制部署（本轮只需覆盖 `lib\collect.js`、`validate.js`、`SMOKE.md` 三个文件）。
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
| **waiting_human 语义护栏** | 若出现 waiting_human 行，validate 不报 “session_runtime_state ∈ requires_action|null” 失败 | 【待填】 |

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

## 用例 7：waiting_human 判定（requires_action 主信号，G2 定稿）【本轮新增】

### 7.1 判定函数单元自测（不依赖现网审批，30 秒）

```bat
node -e "const {mapRunState,parseApprovals}=require('./lib/collect');const m=parseApprovals('REQUEST_ID  WAKER_ID  SESSION_ID  TOOL  CREATED_AT  EXPIRES_AT\nrid  wid  sid-a  Bash  2026-12-10T14:50:02.193Z  2026-12-10T14:55:02.193Z');const r1=mapRunState({status:'running',sessionId:'sid-a'},{runtimeState:'requires_action',lastActiveAt:'2026-12-10T14:49:00.000Z'},m);const r2=mapRunState({status:'success',sessionId:'sid-a'},{runtimeState:'waiting_input',lastActiveAt:'2026-12-10T14:51:40.000Z'},m);const r3=mapRunState({status:'running',sessionId:'sid-b'},null,new Map([['sid-b','2026-12-10T14:50:02.193Z']]));const r4=mapRunState({status:'success',sessionId:'sid-c'},{runtimeState:'waiting_input'},new Map());const r5=mapRunState({status:'running',sessionId:'sid-e'},{runtimeState:'requires_action',lastActiveAt:'2026-12-10T14:49:00.000Z'},new Map());console.log('A',JSON.stringify(r1));console.log('B',JSON.stringify(r2));console.log('C',JSON.stringify(r3));console.log('D',JSON.stringify(r4));console.log('E',JSON.stringify(r5));"
```

| 用例 | 输入要点 | 期望输出 | 实测结果 |
|---|---|---|---|
| A | requires_action + 审批记录存在 | `{"state":"waiting_human","waitingSince":"2026-12-10T14:50:02.193Z"}`（CREATED_AT 优先） | 【待填】 |
| B | **waiting_input + 审批记录残留** | `{"state":"done","waitingSince":null}` —— **不得**为 waiting_human（本轮核心回归） | 【待填】 |
| C | 会话未取到（session=null）+ 审批存在 | `{"state":"waiting_human","waitingSince":"2026-12-10T14:50:02.193Z"}`（备用信号） | 【待填】 |
| D | waiting_input + 无审批 | `{"state":"done","waitingSince":null}` | 【待填】 |
| E | requires_action + 无审批记录 | `{"state":"waiting_human","waitingSince":"2026-12-10T14:49:00.000Z"}`（lastActiveAt 回落） | 【待填】 |

### 7.2 真实审批事件观察（可选，需人工在场，按 G2 复现步骤）

前置：按 G2 报告 §7 起探针 Waker（toolGuard 开、Bash 允许、Edit/Read/Write/WebFetch/WebSearch 拒绝），派一单命中 `rm -rf <不存在目录>` 诱饵，审批出现在 `permission approval list`。

| 检查项 | 期望 | 实测结果 |
|---|---|---|
| 拦下后 ≤10 秒 | 本地 status.json 该角色 `state=waiting_human`，`waiting_since` ≈ 审批 CREATED_AT（允许 ≤2 秒差） | 【待填】 |
| 拦下后轮次间隔 | 不再出现“审批已存在但看板仍显示 running”的漏报（对照 G2 报告 §4 的 11 秒漏报） | 【待填】 |
| 拒绝后下一轮 | `state` 变 done/failed；不得由 waiting_input 直接“跳回” waiting_human | 【待填】 |
| 审批过期不处理（可选） | run/会话终态与 waiting_since 清空行为记录（G2 未验证项，记录即可） | 【待填】 |

### 7.3 静态检查（防回归）

```bat
findstr /n "waiting_input" lib\collect.js
```

| 检查项 | 期望 | 实测结果 |
|---|---|---|
| waiting_input 出现位置 | 仅出现在注释与 `requires_action` 主信号说明中；**不存在** waiting_input→waiting_human 的映射分支 | 【待填】 |

## 用例 8：localPush 本地状态通道双写（2026-12-26 新增；A 接收端就绪 + 令牌拷入后联调）

前提：`config.json` 已有 `localPush`（enabled=true、url=`http://100.70.230.115:19920/status`、tokenFile=`E:/dsh_space/waker-status/local-push-token.txt`、timeoutMs=8000、retries=1），`channel` 仍为 github；A 端 bind + 防火墙 + 令牌已就绪。

```bat
node exporter.js --once
findstr /n "双写结果 推送结果" exporter.log
```

| 检查项 | 期望 | 实测结果 |
|---|---|---|
| 双路成功 | 日志 `双写结果 github=ok,local=ok`；`推送结果 … ok [github=ok,local=ok]` | 【待填】 |
| 错令牌（临时用 WAKER_LOCAL_PUSH_TOKEN=wrong） | `local=fail(HTTP 401)`、`github=ok`；整体 ok，dispatch_no 正常推进 | 【待填】 |
| A 停/不可达 | `local=fail(超时/异常)`、`github=ok`；整体 ok，下一轮不阻塞，轮次耗时记录 | 【待填】 |
| 两路都失败（可选：临时错 GitHub 令牌 + 停 A） | 整体 `fail(…,local=…)`；`state.last_error` 非空；dispatch_no 不推进；恢复后下一轮 ok | 【待填】 |
| 日志脱敏 | exporter.log 无 token（grep 64 位 hex 或已知前缀） | 【待填】 |
| 无 localPush 旧行为 | 去掉 localPush 配置后推送结果与旧版一致（skip/fail 语义不变） | 【待填】 |

## 回滚指引

1. 禁用/删除新任务（需用户确认）：
   `Unregister-ScheduledTask -TaskName DSH-WakerExporter -Confirm:$false`、`Unregister-ScheduledTask -TaskName DSH-WakerExporter-Watchdog -Confirm:$false`
2. 还原备份的 v1 `exporter.js / exporter-daemon.js / channel.json` 与旧计划任务。
3. 本轮回滚：用上一提交覆盖 `backend/lib/collect.js`、`backend/validate.js`、`backend/SMOKE.md` 三个文件即可；
   本地状态文件 `exporter-state.json` 无结构变更（`waiting` 子结构沿用）。
4. v2 新增文件（lib\、exporter-state.json、exporter.lock）可直接删除。

## 实测汇总

| 用例 | 结果 | 备注 |
|---|---|---|
| 1 node --check | 【待填】 | |
| 2 单轮导出 + validate（含无记录角色） | 【待填】 | 无记录角色须 `latest:null` 且 validate 通过 |
| 3 带通道推送 | 【待填】 | |
| 4 单实例锁 | 【待填】 | |
| 5 杀进程 5 分钟拉起 | 【待填】 | |
| 6 Gitee 冒烟 | 【待填】 | 仅 Gitee 通道时 |
| 7 requires_action 判定 | 【待填】 | 7.1 五项输出一致；B 用例必须不是 waiting_human；7.3 无映射残留 |
| 8 localPush 双写 | 【待填】 | 2026-12-26 新增；成功/错令牌/停 A/两路失败/脱敏 |
