# CHANGES — waker-board v0.4.0 前端布局重设计（A 方案）

日期：2026-12-15 ｜ 目标分支：`feat/v3-layout`（不改 `main`）｜ 本文件进分支 `handoff/frontend-v3-layout-20261215/CHANGES.md`
基线：`feat/v3-layout` 分支 `frontend/`（A 机现网 v0.3.2 源码，含 `/history` 路由与旧折叠历史面板）。

## 一、逐条变更（文件 / 位置 / 改了什么 / 对应验收项）

### 1. `frontend/lib/client.js`（完整替换，保持 loader 外壳；行号为交付文件行号）

| # | 位置（行号/符号） | 改了什么 | 对应验收项 |
|---|---|---|---|
| 1 | L1-10 loader 外壳与 react 取值 | 保持 `__ModuleLoader__.load({id:"dsh-waker-board",…})` 外壳；取 `useState/useEffect/useRef` 与 `h = react.createElement`；仅 `require('react')`；移除不再使用的 `useCallback` 声明 | §5/§6.1 loader 外壳、无新依赖 |
| 2 | L12-67 常量区 | 新增 `DONE_NO_OUTPUT_META`（灰「完成（无产物）」展示标签）；`MODAL_*` 弹窗深色面板变量；`HISTORY_RANGES`(today/7d/30d)、`HISTORY_PAGE_SIZE=20`、`HISTORY_LIMIT=500`；`FORM_OPTIONS`(single/dual/custom)、`CHANNEL_OPTIONS`(github/gitee/local-file)、`FIELD_ORDER`；`STATE_META` 六态/离线配色沿用未改 | §4.3/§4.4/§4.5 |
| 3 | L69-227 工具函数 | 新增 `channelLabel`/`roleLabelOf`/`roleAvatarOf`/`pad2`/`fmtTime`/`fmtDateShort`/`fmtSideWhen`/`fmtFullDateTime`/`fmtDuration`/`elapsedMin`/`pick`/`safePick`/`normArtifacts`；`wakerDisplayInfo(w, forceOffline)`：离线优先（force 或 `display==='exporter_offline'`），其次 `done` 且无产物且无 summary → `DONE_NO_OUTPUT_META`，短文案离线为「陈旧·离线」；`historyStatus(e)`：done 且 artifacts 空且 error_summary 空 →「完成（无产物）」，done→绿「完成」，failed→红「失败」；`useIsNarrow()`：`window.matchMedia('(max-width: 720px)')` + change 监听（`addEventListener` 兼容 `addListener`） | §3 窄屏响应式、§4.1、§4.5 |
| 4 | L229-330 `StatusTag` / `CopyButton` / `TraceBar` | `StatusTag` 点+文案胶囊；`CopyButton` 保留基线复制逻辑（`navigator.clipboard.writeText` + `execCommand('copy')` 回退）；`TraceBar` trace 三段（排队灰/派发蓝/执行绿）+ 无 trace/无 segs 时用 `durationMs` 或 `trace.total_ms` 画总耗时条（修复基线无耗时回退） | §4.1 复制催办、§4.2 耗时条、§4.6 |
| 5 | L332-447 `MetaLine` / `LatestCard` | 最新派单卡重构：kicker+`StatusTag`（六态/离线/完成（无产物））；`never` → 标题+「该 Waker 暂无运行记录」整卡半透明；标题 `session_title`；时间（开始→结束 / 进行中 (N 分钟) / 完成于）；离线红字「数据陈旧…」；`waiting_human` 或 flags 含 `need_you` → 黄框「已等待 N 分钟」+ `CopyButton`（`urge_text` 或默认文案）+ 黄描边；`error_summary` 红框；`TraceBar(trace,duration_ms)`；`MetaLine` 派单号 `run_id`、派单（`dispatch` 或 v1 回退）、产物（归一 chips / 无产物）、摘要（`summary` / 离线 `-` / 非离线「B机不可提供」）；`w` 为空按 `snapExists` 显示「status.json 无 wakers 行」/「等待首轮拉取…」 | §4.1、§4.2、§4.5、§4.6 |
| 6 | L449-478 `ConnCard` | 连接状态卡：头部「连接状态」+「⚙ 设置」按钮（`aria-label="打开看板设置"`，替代原顶栏「重配」入口）；行：导出器在线/离线、最近检查、最近成功、心跳（`age_s` 前/未心跳/无心跳记录）、最后错误（`last_error` 红字）、主机、版本/CLI、数据通道（由 config `channel`+`form` 生成） | §3 重配入口、§4.1 离线、§4.6 |
| 7 | L480-572 `WakerItem` / `WakerSidebar` / `WakerStrip` | 左栏（240px）：标题「Waker 派单看板」+ 按 `snapshot.wakers` 数组渲染的条目（圆标、角色中文名、状态点+短文案+最近时间 `finished_at||started_at`）；选中浅蓝底 `rgba(59,130,246,0.10)` + 左 3px 蓝条；离线/never 置灰 `opacity:0.6`；点击仅 `setSelected(role)`；底部「最近检查 + 契约 vN」；空数组显示「status.json 无 wakers 行」；`WakerStrip` 供窄屏顶部横向滚动（`overflowX:'auto'`、条目 `flex:0 0 auto`） | §3 左栏/窄屏条、§4.1、§4.6 |
| 8 | L574-582 `BoardFoot` / `SidebarLoading` | 页脚：本视图取回于（`view.t`）、宿主轮询于（`body.fetched_at`）、契约版本、额度+来源（`snapshot.account.credits/source`）；`SidebarLoading` 首屏左栏加载占位 | §3 页脚/额度、§4.1 首屏 |
| 9 | L584-658 `histRowKey` / `HistDetailRow` / `HistoryRow` | 历史行：整行按钮展开（`aria-expanded`）+ 状态点/标签（`historyStatus`）+ 标题（`session_title`→`run_id`→「（无标题）」）+ 完成时间 + 耗时 +（done 显示产物数/无产物，failed 显示 error_summary）；窄屏 meta 换行；展开明细：run_id、完整标题、开始时间（有则显示）、完成时间、耗时（+秒）、状态（与行一致）、全部产物列表、错误 `<pre>` 全文；全部 `overflowWrap:'anywhere'` 防撑破 | §4.4 行与展开、§4.5 历史行 |
| 10 | L660-891 `HistorySection` | 取消角色下拉，标题「历史记录 · <角色中文名>」；时间档默认 `'7d'`，三档按钮（今天/7天/30天）；关键字 `q` 输入 300ms 防抖（`q.trim()`）+ 清除按钮；请求 `history?range&role&q&limit=500`（`encodeURIComponent`）；`reqRef` 竞态保护；切换 Waker 不卸载组件（保留 range/q/query/旧列表 data），加载中旧列表保留 + 2px 细加载条；条件/角色变化重置 `visibleCount=20` 与 `expandedKey=null`；初始 20 条 +「显示更多（剩余 N 条）」每次 +20；顶部「共 N 条 · 完成 x / 失败 y」（响应 `summary` 优先，缺失遍历 `items` 兜底）；首次 3 条骨架；失败分支「历史加载失败：<err>」+「重试」；空态「该时间范围内暂无记录」/「没有匹配「<q>」的记录」+「清空筛选」；`slices.missing` →「分片缺失：…」、`slices.loaded` →「已加载分片: …」灰字 | §4.4 全部、§6.4 |
| 11 | L895-920 `settingsInitial` / `settingsSnapshot` | 表单初值从 `cfg.config || {}` 兜底读取（`form` 缺省 `dual`、`channel` 缺省 `github`、`pollMs` 固定 30000）；`settingsSnapshot` 用于未保存修改（dirty）比较（trim 后） | §4.3 单页字段、未保存确认 |
| 12 | L922-1431 `SettingsModal` | 独立弹窗（固定深色面板 + 蒙层）：首次 `first` 标题「Waker 看板 · 首次配置」、无取消/无 ×、`requestClose` 直接忽略（遮罩/Esc 不关）；普通模式 ×/取消/遮罩/Esc 关闭，`confirmDiscard` 显示「放弃未保存的修改？」（继续编辑/放弃并关闭）；`busy||done` 不可关；Esc 监听 effect 清理；`settingsSnapshot` 判 dirty。字段：部署形态单选卡（single→local-file、dual→github、custom 保留当前 channel）、数据通道单选卡（GitHub/Gitee/本地文件，gitee 提示未实测）、GitHub/Gitee 五必填 owner/repo/path/ref/tokenFile + 旁注「只存凭据文件路径，不存凭据内容」、local-file 的 filePath 必填、outputDir 可空；折叠 `<details>` 写配置口令（`token` + `CopyButton` + 缺失/`token_error` 黄条明示会 401）；只读「每 30 秒自动检查（pollMs 30000）」。校验：失焦与保存均 trim 判必填，字段下红字「此项必填」，保存失败时聚焦首错并 `scrollIntoView`，不发请求。保存：`POST config`（`content-type: application/json`，头 `x-waker-board-token`，10 字段 body）→ 成功后才 `POST verify`（无 body）；保存失败写 `topError` 红条（401/unauthorized/token 追加口令提示），不关弹窗、不改 `verifyErrors`；verify 通过 → `done` 绿条「保存并校验通过，正在进入看板…」+ 800ms `onEnterBoard`；verify 未通过 → `verifyFailBox` 列 errors +「留在此处修改」（清错误、滚回顶部、保留表单）+「仍进入看板」（`onEnterBoard`）；保存成功同步 `config.token`（`syncToken` → `onTokenSync` 更新父级）并刷新 dirty 基线 | §4.3 全部、§6.3/§6.4 |
| 13 | L1435-1757 `WakerBoardPanel` | 状态：`cfgState{loading,data,error}`、`view{t,body,snapshot}`、`loadErr`、`isBusy`（仅手动刷新）、`modal`、`selected`、`histSeq`；`fetchConfig(silent)`（GET config，校验响应形状，失败保留旧 data 并显示黄条「配置刷新失败…」+ 重试；首次失败显示红块「配置读取失败」+ 重试）；`load(manual)`：首屏/30s 轮询 `GET state` 静默；手动刷新 `POST refresh` 成功 bump `histSeq` 重取历史；失败写 `loadErr` 且保留旧 `view`（旧快照续显）；新响应 `snapshot` 为空时保留旧快照；`setLoadErr` 红条「取数问题：<error>」+ 重试；挂载时 `fetchConfig(false)`；`cfgComplete` 首次变 true 触发首次 `load(false)`；`cfgState` 就绪且 `complete!==true` 且未弹过 → 自动弹 `{first:true}`（`autoOpenedRef`）；轮询 effect：`cfgComplete && !modal` 时 `setInterval(load(false),30000)`；`enterBoard`：关弹窗 + `fetchConfig(true)` + `load(true)`；`handleTokenSync` 更新父级 `cfg.token/token_error/config.token`。布局：根 `width:'100%', boxSizing:'border-box', maxHeight:'calc(100vh - 72px)', overflowY:'auto', overflowX:'hidden', overscrollBehavior:'contain'`，宽屏 row（`WakerSidebar`+右栏）/窄屏 column（`WakerStrip`+右栏）；右栏：`header`（角色名+状态徽标+导出器在线/离线·Xs未心跳+立即刷新）、`cfgHint`、`errBar`、首屏加载块（不闪空态）、双卡 grid（`minmax(0,1.4fr) minmax(0,0.8fr)` / 窄屏 `minmax(0,1fr)`）、`HistorySection`（`role=activeRole`、`reloadSeq=histSeq`、`narrow`）、`BoardFoot`；`cfgComplete=false` 时背景渲染引导卡「先完成设置」+「打开设置」并保留左栏「尚未配置」占位；`selectedRole` 不在当前 wakers 时回退首行，`activeRole` 变化只切 prop（`HistorySection` 状态保留） | §3 布局、§4.1、§4.4、§4.6 |
| 14 | L1759-1798 `WakerBoardIcon` / `inject` / `apply` / 导出 | 图标与 `slots.inject('sidebar.panellist'…id:'waker-board',order:30,label:'Waker 看板'…WakerBoardIcon)`、`slots.inject('main'…key:'waker-board'…WakerBoardPanel)` 注册与清理逻辑与基线一致；末尾 `exports.apply = apply; exports.inject = inject; return module.exports; }});` | §5 loader 外壳、§6.1、§6.6 回归 |

### 2. `frontend/package.json`
| 位置 | 改了什么 | 对应验收项 |
|---|---|---|
| `version` 字段 | `0.3.2` → `0.4.0`；其余（name/type/main/exports/files/dsh/peerDependencies）与基线逐字一致，未新增依赖 | §1 允许文件、§6.1 无新依赖 |

### 3. `frontend/README.md`
| 位置 | 改了什么 | 对应验收项 |
|---|---|---|
| 新增节「v0.4.0 · A 方案布局重设计（2026-12-15）」（置于 v0.3.2 节前） | 记录 A 方案整页铺满、左栏/右栏结构、独立设置弹窗（字段/校验/保存→校验/首次配置/口令）、按 Waker 历史（默认 7d、保留关键字时间档、`q`/`limit=500`、20 条分批、完成（无产物）历史行）、六态/离线规则；基线原有配置/口令/安装/回滚/契约/开发/v0.3.x 节保留 | §5 交付、§6.4 |

### 4. `DELIVERY.md` / `CHANGES.md`
| 位置 | 内容 | 对应验收项 |
|---|---|---|
| 交付目录根 | DELIVERY：改动清单、用户 4 项决定↔落点、§3/§4 逐条对照、静态自检结果、未验证/风险、末尾「给 B 机 DSH 的推送指令块」（5 个仓库相对路径、目标分支 `feat/v3-layout`、目标目录 `frontend/` 与 `handoff/frontend-v3-layout-20261215/`、回报完整 commit sha 与 `git show --stat`）；本文件：逐条变更 | §5 交付要求 |

## 二、与基线的行为差异（均有任务书依据，非遗漏）

| 差异 | 任务书依据 |
|---|---|
| 顶栏「重配」按钮移除，入口改为连接状态卡「⚙ 设置」 | §3「重配不再放顶栏，改为连接状态卡「⚙ 设置」」 |
| 5 步向导替换为单页弹窗（字段/校验/保存→校验两阶段/首次配置强制） | §4.3 |
| 历史区取消角色下拉，归属左栏选中 Waker；默认 7d；参数 `q` + `limit=500`；20 条分批 | §4.4、§2 |
| 历史列表不再固定 380px 内层滚动（改整页滚动 + 20 条分批展开） | §3 整页铺满 + §4.4 分批 |
| 主卡补齐 `summary` 实际文本与 `run_id` 展示；`TraceBar` 无 trace 时按 `duration_ms` 画总耗时条 | §4.2「保留现有内容：…派单号 run_id…摘要…耗时条（…无 trace 时用 duration_ms 做总耗时）」 |
| 手动刷新请求改为/保持 `POST refresh`（基线一致），成功后 `histSeq+1` 使历史区重取 | §2「POST refresh：返回与 state 同形；成功后重取 history」 |
| `wakers` 徽标/左栏/主卡均按 `wakerDisplayInfo` 统一判定离线与「完成（无产物）」 | §4.1、§4.5 |

## 三、自检摘要（详表见 DELIVERY §四）

- 已人工核对：loader 外壳完整、括号/引号配平、无 JSX、仅 `require('react')`、无反引号/箭头函数/中文弯引号、无新增 `document.body` 等全局副作用（仅 CopyButton 既有回退保留）、无凭据/token 字面量/本机个人绝对路径（示例用 `<本机目录>/…`）。
- 未执行（受禁 shell 约束）：`node --check`、宿主加载、真机渲染与接口联调——由 A 机按 §6 验收清单执行。
