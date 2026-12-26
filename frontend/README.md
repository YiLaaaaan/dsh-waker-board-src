# dsh-waker-board（v2）

DSH 双面包插件：B 机 Waker 派单看板。宿主半边按通道定时轮询 status.json（B 机导出器写入），
经 `/api/waker-board/{state,refresh,config,verify}` 供浏览器半边（侧边栏「Waker 看板」入口，30s 自动刷新 + 手动刷新）使用。

零新增 npm 依赖：运行时只用 Node 内置模块 + 宿主注入的 react；client.js 为手写 `__ModuleLoader__` bundle，无构建步骤。

## v2 变更

- **通道可配**：config 增 `channel` 字段（`github | gitee | local-file`）。`lib/github-source.js` 泛化为适配器接口
  （`CHANNELS` / `isConfigComplete` / `pickSource`），新增 `lib/gitee-source.js`（api.gitee.com v5 contents，
  未实测、标 TODO-冒烟）与 `lib/local-source.js`（单机直读本地文件）。
- **契约 v2 渲染**：`heartbeat_at` 心跳 >90s 置灰导出器离线；`waiting_human` 显示已等待时长 + 一键复制催办文案；
  `trace{}` 三段耗时条（排队/派发/执行）；`history[]` 最近 10 条折叠列表；`account` 额度行。
- **首绑向导**：config 缺失或不完整时，面板显示 5 步向导（形态三档 → 通道 → 凭据文件路径 → 产出目录 → 完成校验）。
  配置写 `~/.dsh/waker-board/config.json`；凭据只存路径、不存内容。
- **写接口防护**：`POST /api/waker-board/config` 要求请求头 `X-Waker-Board-Token`（值来自 config.json 的
  `token` 字段，向导第 ③ 步展示），缺失或不匹配返回 401；只读接口维持匿名。
- **展示截断与后端对齐**：`summary` / `error_summary` 等超长截断为 `max-1` 个字符 + 省略号，结果总长 ≤ `max`。
- **向后兼容**：v1 字段名全部保留，v1 字段缺失才报错，未知字段忽略；六态枚举冻结
  `queued / running / waiting_human / done / failed / never`。

## 配置

默认路径 `~/.dsh/waker-board/config.json`，可用环境变量 `WAKER_BOARD_CONFIG` 覆盖。
首次进入面板按向导生成即可；也可手写：

```json
{
  "channel": "github",
  "owner": "<仓库 owner>",
  "repo": "<仓库名>",
  "path": "status.json",
  "ref": "main",
  "tokenFile": "<凭据文件路径，由配置注入；文件内容不写进本插件任何文件>",
  "filePath": "<local-file 通道时 status.json 的绝对路径>",
  "outputDir": "<产出目录，可选，仅记录>",
  "token": "<写接口口令，48 位十六进制；首次打开面板时自动生成，也可手填 ≥32 字符随机串>",
  "pollMs": 30000
}
```

- `channel=github|gitee`：必填 `owner/repo/path/tokenFile`；凭据只从 `tokenFile` 指向的文件读取（运行期注入）。
  GitHub 走 `Authorization` 头；Gitee 走 `access_token` 查询参数（错误信息已脱敏，不泄漏 token）。
- `channel=local-file`：必填 `filePath`，无需凭据。
- v1 旧 config（无 `channel`、含 `owner/repo/tokenFile/log`）会被按 github 通道兼容读取；
  迁移时把旧 config.json 拷到新默认路径，或设 `WAKER_BOARD_CONFIG` 指过去。

## 写接口口令（X-Waker-Board-Token）

`POST /api/waker-board/config` 是写接口（会把配置落盘），必须携带请求头 `X-Waker-Board-Token`：

- **生成**：宿主首次处理 `GET /api/waker-board/config` 时（即面板 / 向导第一次打开），若 config.json 尚无
  `token` 字段，会自动生成 48 位十六进制随机串并写入 config.json 的 `token` 字段；首绑向导第 ③ 步展示该口令。
- **放置**：`~/.dsh/waker-board/config.json` 的 `token` 字段（路径可用 `WAKER_BOARD_CONFIG` 覆盖）。
  手工迁移配置时连同 `token` 一起迁移；手工新建 config.json 时，也可自行填一个 ≥32 字符的随机串作为 `token`，
  请求头与之保持一致即可。
- **使用**：请求头 `X-Waker-Board-Token: <token 值>`；缺失或不匹配返回
  `401 {"ok":false,"error":"unauthorized: ..."}`。
- **只读接口不变**：`GET /api/waker-board/state`、`POST /api/waker-board/refresh`、`POST /api/waker-board/verify`
  维持匿名（无持久化副作用）。
- **威胁模型**：该口令用于阻止跨站伪造写请求与本机匿名进程随手改配置，属本机面板自防，不是多用户鉴权体系；
  同机可读 config.json 的进程即可见 token，请按本机可信环境使用。

## 安装（profile 由 Electron 独占管理，CLI 会拒绝）

本目录（`frontend/`）是插件包本体，也是本仓唯一安装入口。以下操作都在本目录进行：

1. 在 profile 目录 `package.json` 的 `dependencies` 增加 `"dsh-waker-board": "link:<本包所在目录>"`；
2. 在 `dsh.profile.bundles` 中增加 `"dsh-waker-board"`；
3. 在该目录跑 `pnpm install`，重启应用生效。

## 回滚

恢复安装前的 `package.json` 与 `pnpm-lock` 备份，`pnpm install`，重启应用。

## 数据契约（v2 摘要）

- `schemaVersion: 2`；`exporter.heartbeat_at` 每轮写入，A 侧阈值 >90s 判离线；
- `wakers[].latest` 新字段：`waiting_since` / `error_summary` / `trace{queued_ms,dispatch_ms,exec_ms,total_ms}`；
- 顶层新字段：`account{credits,source}`、`history[]`（仅最近 20 条、面板渲染最近 10 条）；
- 约束：单文件 <64KB；summary/error_summary 开启时 ≤100 字且禁含凭据与内部路径；缺字段一律 null 不省略外层键。
- 截断语义：超长时截 `max-1` 个字符 + 省略号，总长 ≤ `max`（前端展示与后端写入口径一致）。
- 注意（导出器侧）：六态含 `never`，但 A 机 v1 解析器不认 `latest.state="never"`——
  "无运行记录"请写 `latest: null`（v1 语义），不要写 `latest.state="never"`。

## 开发

- `lib/client.js` 是手写 `__ModuleLoader__` bundle，改 UI 直接编辑该文件。
- `lib/store.js` 为纯函数（无 IO），契约校验与展示态计算都在这里。

## v0.4.0 · A 方案布局重设计（2026-12-15）

只改 `lib/client.js`（+ 版本号与本节说明），不改接口/契约/后端文件；仍为手写 React `h()` 单文件 bundle，零新增依赖。

- **A 方案整页铺满**：根容器去掉 `maxWidth:720` 与居中，改 `width:100%` + `boxSizing:'border-box'`，
  保留 `maxHeight:'calc(100vh - 72px)'` / `overflowY:'auto'` / `overscrollBehavior:'contain'`。
  宽屏（>720px）左栏 240px 固定 + 右栏 `flex:1; minWidth:0`；最新派单卡与连接状态卡双卡并排
  `minmax(0,1.4fr) minmax(0,0.8fr)`；窄屏（≤720px，`window.matchMedia('(max-width: 720px)')`）顶部横向可滑 Waker 条 + 单列，无横向滚动。
- **左栏**：标题「Waker 派单看板」+ Waker 条目（圆标、角色中文名、状态点/短文案、最近时间；选中浅蓝底 + 左 3px 蓝条），
  底部显示最近检查时间与契约版本；按 `snapshot.wakers` 数组渲染，不写死顺序/数量。
- **右栏**：头部（角色名 + 六态徽标 + 导出器在线/离线徽标 + 立即刷新）→ 取数异常红条（仅异常时）→ 双卡
  （最新派单卡 ｜ 连接状态卡，含「⚙ 设置」入口）→ 按选中 Waker 的历史区 → 页脚（取回时间、额度 `account.credits/source`）。
- **独立设置弹窗**（替代原 5 步向导）：蒙层浮层，点遮罩 / × / Esc 关闭，保存中不可关；有未保存修改时确认「放弃未保存的修改？」。
  单页字段：部署形态（单机/双机/自定义，切换带出默认通道，custom 保留当前通道）、数据通道（GitHub/Gitee/本地文件）、
  owner/repo/path/ref/tokenFile（GitHub/Gitee 必填，只存路径不存凭据内容）、filePath（local-file 必填）、outputDir（可空）、
  折叠区展示写配置口令（缺失/异常时提示会 401）、只读「每 30 秒自动检查（pollMs 30000）」。
  保存流程：必填校验（trim）→ `POST config`（带头 `x-waker-board-token`）→ 成功后 `POST verify`；
  保存失败红条不关弹窗可重试；verify 通过绿条并自动关闭、刷新 config/state/历史；verify 未通过列出 errors，提供「仍进入看板」「留在此处修改」。
  首次未配置（`complete=false`）自动弹「首次配置」（无取消/无 ×，遮罩与 Esc 不关），背景渲染「先完成设置」引导卡 + 「打开设置」。
- **按 Waker 的历史**：标题「历史记录 · <角色中文名>」，取消角色下拉；时间档今天/7 天/30 天（**默认 7 天**）+ 关键字搜索
  （300ms 防抖、可一键清除）；请求参数 `history?range=<range>&role=<role>&q=<关键字>&limit=500`；
  切换 Waker 时保留时间档与关键字，旧列表先保留并显示细加载条；条件变化重置已显示条数为 20；
  「显示更多（剩余 N 条）」每次 +20；顶部「共 N 条 · 完成 x / 失败 y」（summary 优先、缺失用本地 items 统计兜底）；
  行可展开明细（run_id、完整标题、开始/完成时间、耗时、状态、全部产物、错误全文）；空态/失败/骨架/分片缺失提示齐备。
- **状态与降级**：六态配色与离线规则沿用（导出器离线：头部徽标、左栏「陈旧·离线」置灰、最新卡半透明、连接卡 last_error、历史仍可看）；
  主卡与历史行均覆盖「完成（无产物）」灰色降级标签（`state==='done'` 且无产物且无摘要/无错误摘要时，不改后端 state）；
  首屏加载不闪空态，30s 轮询静默，取数失败红条「取数问题：<error>」+ 重试且保留旧快照。

## v0.3.2 · 面板整体限高滚动
- 看板根容器改为可滚动：maxHeight = calc(100vh - 72px)、overflowY auto、overscroll contain，保证历史区与额度行在窗口内可达。
- 与 v0.3.1 的历史列表 380px 限高叠加：内层滚动（列表）+ 外层滚动（整块面板）。

## v0.3.1 · 历史列表滚动
- 历史列表容器固定最大高度 380px、内部纵向滚动（overscroll 不穿透），控制条固定在上方不随列表滚走。
- 控制条右侧显示当前结果条数，便于判断是否被截断。
- 列表顶部加了细分隔线，与筛选区视觉分开。

## v0.3.0 · 历史视图（2026-12-14）

问题：面板只显示"最近一单"，同一角色连派两单时前一单看不到。

改动：
- 新增只读接口 `GET /api/waker-board/history?range=today|7d|30d|all&role=&q=&limit=`：
  合并 status.json 内 history 与按月分片 `history/YYYY-MM.json`，去重后按窗口/角色/关键字过滤，60 秒缓存。
- 面板新增「历史记录」折叠区：时间范围（今天/7天/30天）、角色筛选、关键字搜索、点行展开（run_id、产物文件名、错误全文）。
- 契约 v2.1（容错读取）：history 条目新增 `session_title`、`artifacts`；分片文件缺失按"未生成"降级，不影响展示。
- 导出器侧改造见仓库 dsh-waker-board-src 的 `handoff/B机待办-历史分片-20261214.md`（未改前历史仍只有 status.json 里的 ≤50 条，且无标题）。

回滚：`lib-before-history-20261214/` 为改造前完整副本。

## v0.4.1 · B2 Credits 与额度明细（2026-12-18）

- 最新派单卡：新增「Credits」行，显示本单消耗（取自 status.json 的 latest.credits，两位小数；无记录显示 -）。
- 历史记录：行摘要追加「NN.NN Credits」，展开明细新增「Credits」行（取自 history[].credits；缺省显示 -）。
- 连接状态卡：新增「账户额度」行，显示「剩余 X / 总量 Y（已用 Z，P%）」；页脚额度行同步为「额度: 剩余 X / 总量 Y（已用 Z，P%） · 来源: …」，旧数据只有 credits 时回退为「额度: 795」。
- 后端：lib/store.js 的 decorateAccount 保留 total/used/remaining/unit/percentage/updated_at；normalizeHistoryItem/mergeHistory/decorateHistory 透传 credits。
- 已知边界：B 的 status.json 内 history（≤50 条）含 credits，当前 30 天全部可显示；超过 50 条后更早的月分片若未写 credits，会显示 -，需 B 侧 history-store 补字段。
- 回滚：lib-before-b2-20261218/ 保存改前 store.js、client.js、package.json、README.md；后端字段改动需重启 DSH 生效。

## v0.4.2 · 本地接收（Tailscale，组合方案 C；2026-12-26）

- A 端新增「本地接收（Tailscale，实验）」：插件内 HTTP 接收器（Node http，1a），只绑定配置的 Tailscale IP（当前 100.70.230.115:19920），仅 POST /status，Bearer Token 鉴权，body ≤256KB，校验 JSON/schemaVersion=2 + store.validate，原子写 received-status.json。
- 轮询顺序：localReceive.enabled 且缓存未过期（staleMs=120000）→ 用本地缓存（sha=local-mtime）；否则回退 GitHub 通道。channel 仍为 github（历史分片仍从 GitHub 取）。
- 配置项（~/.dsh/waker-board/config.json）：localReceive { enabled, host, port, path, tokenFile, cachePath, staleMs }；设置弹窗新增对应区域与启用开关；verify 检查接收器已启动 + GitHub 可读。
- 新增 lib/local-receive.js；改动 lib/index.js / lib/github-source.js / lib/client.js；回滚：lib-before-channel-20261226/ + 关闭 localReceive。
- Token 文件：~/.dsh/waker-board/local-push-token.txt（64 位 hex，只存路径，不进日志/仓库）；B 端配置同值文件。
