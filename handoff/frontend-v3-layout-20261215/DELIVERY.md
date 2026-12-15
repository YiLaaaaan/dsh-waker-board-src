# DELIVERY — dsh-waker-board v0.4.0 前端布局重设计（A 方案）

日期：2026-12-15 ｜ 目标分支：`feat/v3-layout`（不改 `main`）｜ 执行：前端 Waker ｜ 代推送：B 机 DSH
交付目录：本目录（`waker-board-v3-layout/`，相对描述，不含本机个人绝对路径）

## 一、改动文件清单

| 产出文件 | 对应仓库相对路径 | 说明 |
|---|---|---|
| `frontend/lib/client.js` | `frontend/lib/client.js` | 完整替换文件；保持 `__ModuleLoader__` loader 外壳；手写 React `h()`，无 JSX/无构建/无新依赖（仅 `require('react')`） |
| `frontend/package.json` | `frontend/package.json` | 仅 `version` 0.3.2 → 0.4.0；其余字段与基线一致 |
| `frontend/README.md` | `frontend/README.md` | 基线 README 原文保留，前置追加「v0.4.0 · A 方案布局重设计」变更节 |
| `DELIVERY.md` | `handoff/frontend-v3-layout-20261215/DELIVERY.md` | 本文件 |
| `CHANGES.md` | `handoff/frontend-v3-layout-20261215/CHANGES.md` | 逐条变更清单 |

未改动：`frontend/lib/index.js`、`frontend/lib/store.js`、`frontend/lib/github-source.js`、`frontend/lib/gitee-source.js`、`frontend/lib/local-source.js`、`frontend/cordis.patch.yml`；接口契约与后端文件零改动；未新增依赖；未部署/未发布/未提交（git 操作由 B 机 DSH 代执行）。

## 二、用户 4 项已确认决定 ↔ 落点

| 决定 | 实现落点（`frontend/lib/client.js`） | 说明 |
|---|---|---|
| ① A 方案：IM 后台式左右主从，整页铺满 | `WakerBoardPanel` 根部（`width:'100%'`, `boxSizing:'border-box'`, 保留 `maxHeight:'calc(100vh - 72px)'`/`overflowY:'auto'`/`overscrollBehavior:'contain'`）；`WakerSidebar`(240px) + 右栏 `flex:1;minWidth:0`；双卡 `minmax(0,1.4fr) minmax(0,0.8fr)` | 去掉 `maxWidth:720` 与居中；窄屏（≤720，`useIsNarrow` 基于 `window.matchMedia('(max-width: 720px)')`）切 `WakerStrip` 顶部横滑条 + 单列 |
| ② 历史默认 7 天（今天/7天/30天保留） | `HistorySection` `useState('7d')` + `HISTORY_RANGES` | 请求显式带 `range=7d`（首次/默认） |
| ③ 切换左栏 Waker 保留关键字与时间档，只按新 role 重取历史 | `WakerBoardPanel` 仅更新 `selectedRole`；`HistorySection` 不按 role 重挂载（状态保留），`useEffect` 依赖 `[role, range, query, retryTick, reloadSeq]` 重新取数 | 旧列表保留 + 细加载条（`loading && data`），结果回来替换；`items` 按 role 由后端过滤；条件/角色变化重置已显示 20 条与展开态 |
| ④ 补「完成（无产物）」（主卡 + 历史行） | `wakerDisplayInfo`（`noOutput` → `DONE_NO_OUTPUT_META` 灰点「完成（无产物）」）+ `historyStatus`（done 且无 artifacts 且无 error_summary → 灰「完成（无产物）」） | 主卡、左栏条目、头部徽标、历史行、展开明细状态一致；不改后端 `state` |

## 三、任务书 §3 / §4 逐条对照

### §3 布局要求

| 条款 | 落点 | 自检 |
|---|---|---|
| 根容器去 `maxWidth:720`，`width:100%`+`boxSizing`，保留限高/滚动/overscroll | `WakerBoardPanel` 根部 `root` | 人工通读 ✓ |
| 宽屏左右两栏：左 240px，右 `flex:1`+`minWidth:0`；双卡 1.4fr/0.8fr（<720 单列） | `WakerSidebar`、右栏 `role:'main'`、双卡 `gridTemplateColumns` | ✓ |
| 左栏：标题「Waker 派单看板」+ Waker 条目（圆标/中文名/状态点+短文案/最近时间）；选中浅蓝底+左 3px 蓝条；底部最近检查时间+契约版本；点击仅改前端状态 | `WakerSidebar`/`WakerItem`（`aria-pressed`、选中 `borderLeft:3px solid #3b82f6` + `rgba(59,130,246,0.10)` 底）；`BoardFoot`/`WakerSidebar` 底部 | ✓；按 `snapshot.wakers` 数组渲染、不写死顺序/数量 |
| 右栏：①头部（角色名+六态徽标+导出器在线徽标+立即刷新）②取数异常红条（仅异常）③双卡（最新派单卡｜连接状态卡含「⚙ 设置」）④历史区（当前 Waker 专属）⑤页脚（取回时间、`account.credits/source`） | `header`、`errBar`（`loadErr` 时）、`LatestCard`+`ConnCard`（`onOpenSettings`）、`HistorySection`、`BoardFoot` | ✓；额度展示移到页脚，未丢 |
| 窄屏（≤720）：顶部横向可滑 Waker 条 + 单列（头部→最新→连接→历史），无横向滚动 | `useIsNarrow`、`WakerStrip`（`overflowX:'auto'` 自身横滑）、根 `overflowX:'hidden'`、单列 grid | ✓（真实浏览器渲染未验证） |
| 「重配」移出顶栏，改为连接状态卡「⚙ 设置」；「立即刷新」仍在头部 | `ConnCard` 头部按钮；`header` 右侧按钮（手动刷新走 `POST refresh`，成功 bump `histSeq` 重取历史） | ✓ |
| 保留深/浅色可读性 | 沿用 rgba 边框/文字与 `STATE_META`；设置弹窗固定深色面板（`MODAL_BG` 等） | ✓（未在宿主浅色主题实测） |

### §4.1 六态与离线

| 条款 | 落点 | 自检 |
|---|---|---|
| 沿用 `STATE_META` 六态（排队灰/运行蓝/等你确认黄/完成绿/失败红/无记录深灰+整卡半透明）；`waiting_human` 已等 N 分钟 + `urge_text` 复制催办（保留 `CopyButton` 复制逻辑） | `STATE_META`、`LatestCard`（`waitBox`：`waiting_min` + `CopyButton`）、`never` 分支 `opacity:0.6`、`WakerItem` | ✓；`wakerDisplayInfo` 在 `waiting_human` 时也接受 `flags` 含 `need_you` |
| `exporter.online=false`：头部「导出器离线 · Xs 未心跳」；左栏置灰标「陈旧·离线」；最新卡半透明；连接卡 `last_error`；历史仍可看；`display='exporter_offline'` 按离线处理 | `exporterOnline/exporterOffline`（读 `snapshot.exporter.online/age_s`）；`wakerDisplayInfo(w, forceOffline)`；`WakerItem opacity 0.6`；`LatestCard opacity 0.55` + 陈旧提示；`ConnCard` last_error 红字；`HistorySection` 不依赖离线 | ✓ |
| 首屏加载左右显示加载中、不闪空态；30s 轮询静默不闪骨架；失败红条「取数问题：<error>」+重试且保留旧快照；wakers 缺失/空显示「status.json 无 wakers 行」 | `SidebarLoading`/`firstLoadingNode`；`setInterval(load(false), 30000)`（仅 `cfgComplete && !modal`）；`load` 合并旧 snapshot 保留；`errBar`；`LatestCard`/`WakerSidebar`/`WakerStrip` 空态文案 | ✓ |
| 字段缺失显示「-」；产物归一 | `safePick`、`normArtifacts`（数组/单串/对象/缺失统一为字符串数组） | ✓ |

### §4.2 最新派单卡

| 条款 | 落点 | 自检 |
|---|---|---|
| 保留六态标签、run_id、会话标题、时间（开始→结束/进行中）、耗时条（trace 三段；无 trace 用 duration_ms 总耗时）、产物、摘要、错误、催办 | `LatestCard`：`StatusTag`、`MetaLine`（派单号/派单/产物/摘要/时间）、`TraceBar`（无 trace 或 segs 为空用 `duration_ms`/`trace.total_ms` 画总耗时条）、错误框、催办框 | ✓；补齐基线主卡实际未渲染的 `summary` 文本与 `run_id` 展示、`duration_ms` 回退 |
| 保留「完成（无产物）」降级 | `wakerDisplayInfo` + `DONE_NO_OUTPUT_META` | ✓ |

### §4.3 设置弹窗

| 条款 | 落点 | 自检 |
|---|---|---|
| 入口连接状态卡「⚙ 设置」；蒙层浮层；遮罩/×/Esc 关闭；保存中不可关；未保存修改确认「放弃未保存的修改？」；无修改直接关 | `SettingsModal`：`requestClose`（`busy||done` 不关；`confirmDiscard` 条：继续编辑/放弃并关闭；`settingsSnapshot` 对比判断 dirty）；遮罩 `onMouseDown` 仅点自身；`window keydown` Esc 监听（effect 内清理，`closeRef` 取最新闭包） | ✓（交互未真机实测） |
| 字段单页：部署形态（单机/双机/自定义，单选，切换带出默认通道，custom 保留当前 channel）；数据通道（GitHub/Gitee/本地文件）；GitHub/Gitee 五必填 owner/repo/path/ref/tokenFile + 旁注「只存路径，不存凭据内容」；local-file 的 filePath 必填；outputDir 可空；折叠区展示 token（写接口用，非凭据）；只读「每 30 秒自动检查（pollMs 30000）」 | `settingsInitial`/`pickForm`/`pickChannel`/`renderOptions`/`renderField`/`fieldsGrid`/`<details>` 口令区/`pollMs` 只读行 | ✓；`config || {}` 兜底 |
| 失焦/保存检查必填（trim 非空），字段下红字，聚焦首错（`focus()` + `scrollIntoView`），不发请求；纯空格算空 | `validateField`/`validateAll`/`focusFirstError`/`inputProps` | ✓ |
| 保存：「保存并校验」→ `POST config`（头 `x-waker-board-token`，body 10 字段含 `pollMs:30000`）→ 成功后 `POST verify`（无 body） | `doSave`：请求头小写 `x-waker-board-token`；payload 精确 10 字段 | ✓ |
| 保存失败（网络/非 ok/401）：红条错误，不关弹窗，可重试，不当成校验失败 | `topError` 独立状态（仅 POST config 失败写入）；401 文案追加口令提示；`verifyErrors` 只在 verify 阶段写 | ✓ |
| verify 通过：绿条提示并自动关闭，刷新 config + state + 历史 | `done` 绿条 + 800ms `onEnterBoard` → 父级 `fetchConfig(true)` + `load(true)`（`POST refresh` + bump `histSeq`） | ✓（自动关闭 800ms 未真机实测） |
| verify 未通过：列 errors + 「仍进入看板」「留在此处修改」；不丢已填内容；配置已写入 | `verifyFailBox`（两个按钮）；弹窗组件不卸载、表单 state 保留 | ✓ |
| 首次未配置（`complete=false`）自动弹「首次配置」，无取消/无 ×，遮罩/Esc 不关；背景渲染引导卡「先完成设置」+「打开设置」；通过后才进看板 | 父级自动弹 effect（`autoOpenedRef`）；`SettingsModal` `first` 分支（无 ×、无取消、`requestClose` 直接 return）；背景 `guide` 卡 + `打开设置` | ✓ |
| `GET config` 失败显示原因 + 重试；`token` 缺失或 `token_error` 非空明确提示会 401；保存后更新 token（顶层 token 来源） | `cfgErrBlock` + 重试；`tokenWarn`；`syncToken`（POST 返回 `config.token` 时同步本地 + `onTokenSync` 更新父级 `cfg.token`/`config.token`） | ✓ |

### §4.4 按 Waker 历史

| 条款 | 落点 | 自检 |
|---|---|---|
| 标题「历史记录 · <角色中文名>」；取消角色下拉；切 Waker 以新 role 重取；保留时间档与关键字；旧列表保留 + 细加载条 | `HistorySection`（无角色下拉；`role` prop 变化保留 `range`/`q`/`query`；`loading && data` 渲染 2px 细条） | ✓ |
| 今天/7天/30天 + 关键字输入（约 300ms 防抖、可清除）；条件变化重置已显示 20 条 | `setTimeout(300)` → `setQuery(q.trim())`；清除按钮 `×` 与空态「清空筛选」；effect `[role, range, query]` 重置 `visibleCount=20` 与 `expandedKey=null` | ✓ |
| 请求 `history?range=&role=&q=&limit=500` | `HISTORY_LIMIT=500`；`encodeURIComponent` 全部参数 | ✓（`q` 不是 `keyword`） |
| 20 条分批 +「显示更多（剩余 N 条）」每次 +20 | `HISTORY_PAGE_SIZE=20`；`items.slice(0, visibleCount)`；按钮文案 `显示更多（剩余 ' + remaining + ' 条）` | ✓ |
| 顶部「共 N 条 · 完成 x / 失败 y」（summary 优先，缺失本地统计兜底） | `sm.total`/`sm.by_state.done`/`failed`；缺失时遍历 `items` 本地统计 | ✓ |
| 行：状态点+状态标签+标题（`session_title`→`run_id`→「（无标题）」）+完成时间+耗时+产物数（或错误摘要）；点整行展开：run_id、完整标题、开始/完成时间（历史只有 finished_at 时只显示完成时间）、耗时、状态、全部产物、失败错误全文；长文换行 | `HistoryRow` + `HistDetailRow`（`aria-expanded`；`overflowWrap:'anywhere'`；error `<pre>` `whiteSpace:'pre-wrap'`） | ✓ |
| 空态：「该时间范围内暂无记录」；有关键字「没有匹配「<q>」的记录」+「清空筛选」 | `HistorySection` 空态分支 | ✓ |
| 失败：错误原因 + 重试，不影响上方；首载 3 条骨架；切 Waker 旧列表保留+细条 | 错误分支（「历史加载失败：…」+「重试」）；`[0,1,2]` 骨架块；细条 | ✓ |
| 分片：`slices.missing` 灰字「分片缺失：...」；`slices.loaded` 可选显示 | `hintNodes`：`分片缺失：…` 与 `已加载分片: …` 灰字 | ✓ |
| 历史数据无 `summary` 字段 | 行与统计不依赖条目 `summary`；统计用响应顶层 `summary` 或本地 `items` | ✓ |

### §4.5 「完成（无产物）」与状态标签

| 条款 | 落点 | 自检 |
|---|---|---|
| 最新卡保留降级（done 且无产物且无 summary → 灰点「完成（无产物）」，不改后端 state） | `wakerDisplayInfo` `noOutput`；`LatestCard`/头部/左栏均用 `shownMeta` | ✓ |
| 历史行：done 且 artifacts 空（或缺失）且 error_summary 空 → 灰「完成（无产物）」；否则 done 绿「完成」、failed 红「失败」；展开状态一致 | `historyStatus`；行与 `HistDetailRow` 状态共用 | ✓；failed 不误标 |
| 不改六态枚举与其他文案/配色 | `STATE_META` 未改（仅曾加 `DONE_NO_OUTPUT_META` 展示标签，无后端枚举变化） | ✓ |

### §4.6 现有功能不丢清单

| 功能 | 落点 |
|---|---|
| 导出器在线/心跳 | `header` 离线徽标（`age_s`）、`ConnCard`（在线/心跳/最近成功/最后错误/主机/版本 CLI） |
| 4 角色最新状态、六态 | 左栏条目 + `LatestCard`（按 `wakers` 数组渲染，不写死 4/顺序） |
| 耗时条、派单号、产物/摘要/错误 | `TraceBar`、`MetaLine`（派单号/派单/产物/摘要）、`errorBox` |
| 等你确认的已等时长与复制催办 | `waitBox` + `CopyButton`（保留 `navigator.clipboard` 回退 `execCommand`） |
| 立即刷新 | 头部按钮 → `POST refresh`（无人头动画/静默 busy），成功 bump `histSeq` 重取历史 |
| 设置保存/校验 | `SettingsModal`（POST config → POST verify） |
| 历史时间/关键字/展开 | `HistorySection`/`HistoryRow` |
| 额度展示、取回时间、契约版本 | `BoardFoot`（本视图取回于/宿主轮询于/契约/额度+来源）、`WakerSidebar` 底部最近检查+契约、`ConnCard` 数据通道 |

## 四、静态自检结果（禁 shell，人工执行）

1. **loader 外壳**：文件首行为 `window.__ModuleLoader__.load({id:"dsh-waker-board",factory:function(require){`；末尾 4 行为 `exports.apply = apply;` / `exports.inject = inject;` / `return module.exports;` / `}});` ✓；`inject = ['slots']` 与 `slots.inject('sidebar.panellist'…id:'waker-board',order:30,label:'Waker 看板'…WakerBoardIcon)`、`slots.inject('main'…key:'waker-board'…WakerBoardPanel)` 注册结构与基线一致。
2. **括号/引号配平**：分 5 块写入后逐段通读（常量/工具、主卡/连接卡/左栏、历史区、设置弹窗、主面板+注册）；未发现未闭合括号/字符串；未运行 `node --check`（本员工禁 shell），**由 A 机执行**。
3. **无 JSX / 无构建 / 无新依赖**：全文 `h('tag', …)` 写法；检索无反引号模板、无箭头函数、无 `</` 标签字样；仅 `require('react')`，无其他 require/import；`useState/useEffect/useRef` 取自 `react`；`package.json` 依赖字段未增（仅 peer 不变）。
4. **无中文全角引号混入代码**：检索中文弯引号（U+201C/U+201D/U+2018/U+2019）零命中（中文文案一律用「」）。
5. **全局副作用**：除 `CopyButton` 既有 `document.body.appendChild/removeChild` 回退（按任务书「保留现有复制逻辑」保留）外，无 `document.body`、无全局样式注入；Esc 监听在 `useEffect` 内 add/remove 清理。
6. **接口参数核对**：
   - `GET api/waker-board/state`（首屏/30s 轮询，`cache:'no-store'`）；手动刷新 `POST api/waker-board/refresh`（同 state 形，成功后 bump `histSeq` 重取历史）。
   - `GET api/waker-board/history?range=&role=&q=&limit=500`；读 `items` / `slices.loaded,missing` / `summary.total,by_state`。
   - `GET api/waker-board/config`（读顶层 `token`、`token_error`、`complete`、`config||{}`）；`POST config` 头 `x-waker-board-token`（顶层 token）+ body `{channel,form,owner,repo,path,ref,tokenFile,filePath,outputDir,pollMs:30000}`；`POST verify` 无 body，读 `ok/errors`。
   - 在线判断只读 `snapshot.exporter.online` / `snapshot.exporter.age_s`（未读不存在的 `exporter_online`）。
7. **敏感字串自查**：产出目录逐文件检查——无任何 token/PAT/密钥/凭据内容字面量、无凭据文件真实路径、无本机个人绝对路径；示例路径统一 `<本机目录>/…` 占位；配置样本中 `token` 字段仅为说明文字。
8. **红线**：六态枚举未改；未动后端与接口文件；未改 `cordis.patch.yml`；未安装依赖、未改系统配置、未部署、未发布、未提交。

## 五、已知风险 / 未验证项

- **未运行 `node --check` / 未做任何真机渲染**（本员工禁 shell）：语法由人工逐段通读与括号配对检查保证；实际编译/加载由 A 机验收执行。
- **设置弹窗交互未真机实测**：遮罩点击、Esc、保存中锁定、未保存确认、自动关闭 800ms、焦点首错滚动属代码级实现（未点测）。
- **布局未在 1920/1634/640/480 真机宽度实测**：宽/窄切换依赖 `useIsNarrow`（`matchMedia` 的 `addEventListener` 带 `addListener` 旧接口回退）；窄屏防横滑已做根 `overflowX:'hidden'` + 断词样式，仍需实机确认。
- **接口未联调**：以任务书 §2 实测字段为准编码；若宿主 `verify` 非 `ok:true` 或返回结构差异，按 `ok !== true` 走失败分支展示 errors 兜底。
- **`POST config` 返回不含 token 时**：令牌保持 GET config 顶层原值（宿主写盘保留 token，不覆盖）；若宿主未来改为一并下发新 token，`syncToken` 会同步本地与父级 `cfg.token`。
- **getConfig 首次 GET 会落盘生成 token**（沿用 v0.3.x 宿主行为）：面板挂载即调用 `GET config`，无配置时自动弹首次配置。
- **分片提示**：`已加载分片` 与 `分片缺失` 均以灰字显示；若某宿主 `loaded` 数组过长可能占用版面（已允许换行）。
- **历史展开仅单行同时展开**（`expandedKey` 单个）；条件变化/切角色重置展开态与已显示条数。
- **Gitee 通道**：弹窗内标注「已实现但未实测（TODO-冒烟）」；未更改其后端适配器。
- **表单字段与通道**：切换部署形态/通道会清空已显示校验错误但保留输入值；非必填项（outputDir）不做失焦校验。
- **`useIsNarrow` 监听依赖 `window`**：仅在浏览器/Electron 渲染端运行；无 SSR 分支。
- **弹窗 `position:fixed` 叠加层 `zIndex:1000`**：若宿主存在更高层级浮层可能排在弹窗之上（未验证）。
- **设计取舍（说明）**：基线「重配」顶栏按钮移除，入口改为连接卡「⚙ 设置」；基线 5 步向导改为单页弹窗；基线历史角色下拉移除，改为随左栏选中 Waker 归属；均按任务书 §3/§4.3/§4.4 执行。

## 六、给 B 机 DSH 的推送指令块

```
目标分支：feat/v3-layout（基于该分支现有基线；不要改 main，不要 force push）
来源：本次交付目录 waker-board-v3-layout/（仅取以下文件）

覆盖清单（仓库相对路径 ← 交付目录相对路径）：
1. frontend/lib/client.js                              ← frontend/lib/client.js
2. frontend/package.json                               ← frontend/package.json
3. frontend/README.md                                  ← frontend/README.md
4. handoff/frontend-v3-layout-20261215/DELIVERY.md     ← DELIVERY.md
5. handoff/frontend-v3-layout-20261215/CHANGES.md      ← CHANGES.md

目标目录：
- frontend/（覆盖 frontend/lib/client.js、frontend/package.json、frontend/README.md）
- handoff/frontend-v3-layout-20261215/（新增 DELIVERY.md 与 CHANGES.md；目录不存在则创建）

要求：
- 先 git fetch 并切到 feat/v3-layout 最新提交，再按上述清单覆盖；
- 只提交以上 5 个路径，不修改 frontend/lib/index.js、store.js、*-source.js、cordis.patch.yml 及其他文件；
- 不提交任何凭据、token 值或本机个人绝对路径；
- commit message 建议：chore(waker-board): v0.4.0 前端 A 方案布局重设计（整页铺满+设置弹窗+按 Waker 历史）
- 推送后回报 commit sha（完整 40 位）与 `git show --stat --oneline` 输出（或变更文件清单）。
```
