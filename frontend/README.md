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
