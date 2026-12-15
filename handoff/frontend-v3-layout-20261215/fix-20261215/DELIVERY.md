# DELIVERY — Waker 看板 v0.4.0 前端修复（fix-20261215）

日期：2026-12-15 ｜ 目标分支：`feat/v3-layout`（基线 commit `6698cf8`，不改 `main`）｜ 执行：前端 Waker ｜ 代推送：B 机 DSH
交付目录：本目录（`waker-board-v3-layout/fix-20261215/`，相对描述，不含本机个人绝对路径）

## 一、结论与改动范围

- 运行时只改 1 个文件：`frontend/lib/client.js`（完整替换，交付目录 `client.js`）。
- 未改：`frontend/lib/index.js`、`frontend/lib/store.js`、`frontend/lib/github-source.js`、`frontend/lib/gitee-source.js`、`frontend/lib/local-source.js`、`frontend/cordis.patch.yml`、`frontend/package.json`、`frontend/README.md`；接口契约与后端零改动；未新增依赖；未部署/未发布/未提交（git 操作由 B 机 DSH 代执行）。
- 仍为手写 React `h()` 单文件 bundle，无 JSX / 无构建 / 无新依赖（全文仅 `require('react')`）；`window.__ModuleLoader__.load({id:"dsh-waker-board",factory:function(require){ ... }});` loader 外壳与 `exports.apply / exports.inject` 注册逻辑不变。

## 二、根因与逐项改法（行号 = 交付目录 `client.js` 行号）

### P0 大窗纵向铺满（底部大片空白）

**根因**：根容器只有 `maxHeight:'calc(100vh - 72px)'`、没有 `minHeight/height`，高度由内容决定（1920×1032 时内容到约 650px 就结束）；右栏不是纵向 flex，历史区卡片不会伸展，页脚紧跟内容结束；左栏 `borderRight` 也只画到内容高度。

| # | 位置（行号/符号） | 改法 |
|---|---|---|
| 1 | L59-60 `BOARD_VIEW_HEIGHT`；L1777-1784 `root` | 新增 `BOARD_VIEW_HEIGHT = 'calc(100vh - 72px)'`；根容器 `height / minHeight / maxHeight` 同按 `calc(100vh - 72px)` 固定撑满，`width:'100%'`、`boxSizing:'border-box'`、`overflow:'hidden'`、`display:'flex'`、`flexDirection: narrow ? 'column' : 'row'`、`alignItems:'stretch'`、`minWidth:0`。高度不再由内容决定。 |
| 2 | L1721-1745 `mainChildren`；L1747-1757 `rightCol`；L891 `HistorySection` section | 右栏 `rightCol` 改为纵向弹性容器：`display:'flex'`、`flexDirection:'column'`、`flex:'1 1 auto'`、`minWidth:0`、`minHeight:0`、`overflowY:'auto'`、`overflowX:'hidden'`、`overscrollBehavior:'contain'`（滚动从 root 下沉到右栏）。`top` / `cards` / `foot` 设 `flex:'0 0 auto'`；历史区包层 `hist` 设 `flex:'1 0 auto'` + 纵向 flex；`HistorySection` 的 `<section>` 卡片设 `flex:'1 1 auto'` + `display:'flex'` + `flexDirection:'column'`。宽屏右栏：历史区卡片 flex 撑满剩余高度，页脚自然贴底。左栏 `WakerSidebar` / `SidebarLoading` / 占位 `aside`（L541、L593、L1771）随 root `alignItems:'stretch'` 撑满 root 高度，`borderRight` 分隔线贯到底。 |
| 3 | L537-555 `WakerSidebar`；L589-597 `SidebarLoading`；L1747-1757 `rightCol` | 矮窗/长列表：`rightCol` 内部 `overflowY:'auto'` 滚动；`hist` 包层 `flexShrink:0`（不压缩长列表，不裁切），页脚在滚动末端仍可见；左栏列表区 `flex:'1 1 auto'; minHeight:0; overflowY:'auto'; overflowX:'hidden'; overscrollBehavior:'contain'` 独立滚动，底部「最近检查 / 契约」`flex:'0 0 auto'; marginTop:'auto'` 常驻；root/rightCol 均 `overflowX:'hidden'`，无页面横向滚动。加载/取数失败/空态/无 wakers 时 root 固定高度 + 左右栏 stretch，加载占位/错误卡/历史空态（section flex 撑满）均不会塌成一小条。 |
| 4 | L557-559 `WakerStrip`；L1747-1757 `rightCol`；L1769 窄屏占位；L1777-1784 `root` | 窄屏（≤720，`useIsNarrow`）root 纵向铺满；`WakerStrip` 顶部横滑条 `flex:'0 0 auto'` 不收缩；`rightCol` `flex:'1 1 auto'; minHeight:0; overflowY:'auto'` 占满剩余高度并内部滚动；历史卡撑满、页脚贴底；仅 `WakerStrip` 自身 `overflowX:'auto'`，页面无横向滚动。 |

### P1-a 历史空态提示按时间档

**根因**：空态提示写成 `range !== '30d' ? '可切换到「7 天」或「30 天」...' : null`，今天/7 天共用同一句、30 天不显示。

**改法**：新增 `HISTORY_EMPTY_HINTS`（L53-58）；`HistorySection` 空态（L848-860）按当前 `range` 取提示：

| range | 无关键字且无记录时显示 | 有关键字时 |
|---|---|---|
| `today` | 可切换到「7 天」或「30 天」查看更早的记录 | 仍只显示「没有匹配「kw」的记录」+「清空筛选」，不显示时间档提示 |
| `7d` | 可切换到「30 天」查看更早的记录 | 同上 |
| `30d` | 不渲染提示行（`HISTORY_EMPTY_HINTS['30d'] = ''`） | 同上 |

### P1-b 导出器离线时保留原运行状态

**根因**：`wakerDisplayInfo` 在离线时把 `displayKey` 和 `shortLabel` 全替换成 `exporter_offline` /「陈旧·离线」，`noOutput` 又在离线时被禁用，导致 done / waiting_human 等主状态全部丢失。

**改法**：
- `wakerDisplayInfo`（L175-201）：`stateKey` 优先取 `w.state`（`STATE_META` 中存在时），否则取非 `exporter_offline` 的 `display`；`meta` 始终按真实状态取；`shownMeta` 在 `done` 且无产物且无 `summary` 时仍降级为 `DONE_NO_OUTPUT_META`（**离线时同样生效**）；`shortLabel = shownMeta.label`；新增 `offlineLabel:'陈旧·离线'`，`offline` 单独返回。
- 最新派单卡 `LatestCard`（L392-398）：顶部主标签用 `shownMeta`（原运行状态 / 完成（无产物）），离线时在其右侧追加独立小徽标 `StatusTag small`「陈旧·离线」；卡片 `opacity: info.offline ? 0.55 : 1` 与「数据陈旧：导出器离线，以下为最后一次采集结果」提示（L449）保留。
- 左栏/窄屏条 `WakerItem`（L505-510、L531）：主文案为真实状态，离线时追加小字「· 陈旧·离线」；`opacity: dim ? 0.6 : 1` 置灰规则保留。
- 头部 `activeInfo.shownMeta`（L1636）显示真实状态；导出器离线徽标仍由 L1637-1641 独立显示。

| 离线时后端 `state` | 主标签（主卡/头部/左栏） | 离线标记 |
|---|---|---|
| `done` 且有产物或有 summary | 已完成 | 主卡独立小徽标「陈旧·离线」/ 左栏小字「· 陈旧·离线」 |
| `done` 且无产物且无 summary | 完成（无产物） | 同上 |
| `waiting_human` | 等你确认 | 同上（主卡半透明 + 数据陈旧红字提示；离线时不展示催办黄框） |
| `running` / `queued` / `failed` / `never` | 运行中 / 排队中 / 失败 / 无记录 | 同上 |

### P1-c 无 wakers 时历史标题不出现「?」

**根因**：父级固定传 `roleLabel={roleLabelOf(activeRole)}`，`activeRole` 为空时 `roleLabelOf('')` 返回 `'?'`，标题拼成「历史记录 · ?」。

**改法**：`HistorySection`（L680）计算 `histTitle = role ? ('历史记录 · ' + (roleLabel 有效且不为 '?' 时用 roleLabel，否则 roleLabelOf(role))) : '历史记录'`，L894 渲染 `histTitle`；父级 L1739 在 `activeRole` 为空时不传标签（传空串）。无 wakers 时标题为「历史记录」，正文保持「当前无 Waker 可选」。

### P1-d 取数失败且无旧快照时「⚙ 设置」仍可达

**根因**：「⚙ 设置」入口只在连接状态卡 `ConnCard` 中，而 `ConnCard` 仅在 `view` 存在时渲染；取数失败且无旧快照（`!view && loadErr`）时页面没有设置入口。

**改法**：头部 `header`（L1643-1653）在 `!view` 时渲染「⚙ 设置」按钮（`onClick: openSettings` → `setModal({first:false})`，此时 `cfgComplete` 为真、`cfgData` 已存在，`SettingsModal` 可正常打开）；有 `view` 时仍只保留 `ConnCard` 的设置入口，不产生重复的可访问名。`noview` 错误卡文案（L1725-1729）同步提示「配置有误可点右上角「⚙ 设置」调整」。

## 三、验收结果

**执行说明**：本机工具链没有 shell 与浏览器能力（无法运行 `node --check`、无法启动宿主或截图），以下 a–e 为**代码级静态核对结论**；真实渲染/点击由 A 机按下方步骤确认（已如实标注未真机验证项）。

| 验收项 | 静态核对结果 | 依据 |
|---|---|---|
| a) 1920×1080 与 1634 宽窗口：插件延伸到底、无大片空白、页脚贴底 | 通过（静态） | root 固定高 `100vh - 72px`（1080→1008px，1032→960px）；宽屏左栏 240px + 右栏 `flex:1` 均 stretch 满高，左栏 `borderRight` 到 root 底部；右栏纵向 flex，历史区包层 `flex:1 0 auto` + 卡片 `flex:1 1 auto` 吸收剩余高度，页脚位于右栏最后一个 `flex:0 0 auto` 子项，始终在容器底部（padding-bottom 12px 内）。内容短时不再在 ~650px 处结束。 |
| b) 矮窗滚动正常、底部可见、不裁切、无横向滚动 | 通过（静态） | 内容总高超过右栏高度时，`rightCol` 自身 `overflowY:auto` 滚动，`hist` `flexShrink:0` 不被压缩，页脚在滚动末端可达；左栏列表 `overflowY:auto` 独立滚动、底部元信息常驻；root/rightCol `overflowX:hidden` + 既有 `overflowWrap:anywhere`/`wordBreak` 样式防止横向溢出。 |
| c) 640/480 窄屏单列、纵向铺满、页脚贴底、无横向滚动 | 通过（静态） | `useIsNarrow` 命中 `(max-width: 720px)` → root 改为 `flexDirection:'column'` 固定高；顶部 `WakerStrip` `flex:'0 0 auto'`；右栏 `flex:'1 1 auto'; minHeight:0; overflowY:auto` 占满剩余高度并内部滚动；双卡 grid 为 `minmax(0,1fr)` 单列；历史卡撑满、页脚贴底；仅 WakerStrip 自身横向滑动。 |
| d) P1 四项行为 | 通过（静态） | 见第二节 P1-a～P1-d 各表：空态提示按 today/7d/30d 分别为「切 7 天或 30 天」/「切 30 天」/ 不提示；离线时主标签保留 done/waiting 等真实状态（含「完成（无产物）」）+ 独立「陈旧·离线」徽标/小字，主卡 opacity 0.55 + 数据陈旧提示；无 wakers 标题为「历史记录」无「· ?」；`!view` 时头部有「⚙ 设置」可打开设置弹窗。 |
| e) 现有功能不回归 | 通过（静态） | 仅动 `client.js` 的上述位置；`SettingsModal`、历史请求/防抖/分批/展开/统计、`POST refresh`、30s 轮询、`CopyButton`、`TraceBar`、额度页脚、loader 外壳与 `apply/inject` 注册均未改；`package.json` / `README.md` / 后端文件零改动。 |

### A 机真机验收步骤（约 5 分钟）

1. 覆盖部署后先执行 `node --check frontend/lib/client.js`（本机未执行，需 A 机确认语法通过）。
2. **大窗**：1920×1080、1634 宽、1920×1032 各看一次：页脚是否贴近窗口底部、左栏竖向分隔线是否到底、历史卡边框是否延伸到页脚上方；DevTools 选中根容器确认 computed height = `100vh - 72px`。
3. **矮窗**：窗口高度压到约 600px：右栏可滚动，滚到底页脚可见；左栏底部「最近检查 / 契约」始终可见；无整页横向滚动条。
4. **窄屏**：640 与 480 宽：顶部横滑 Waker 条 + 单列卡片；历史卡撑满剩余高度、页脚贴底；无页面横向滚动。
5. **P1 四项**：
   - 历史切「今天 / 7 天 / 30 天」且无记录：分别看到「切 7 天或 30 天」/「切 30 天」/ 无提示；输入关键字无匹配仍只显示「清空筛选」。
   - 令导出器离线（`exporter.online=false` 或等心跳超时）：最新卡主标签仍显示 已完成/等你确认/失败/完成（无产物）等原状态，旁有「陈旧·离线」小徽标；卡片半透明并显示数据陈旧提示；左栏条目显示「原状态 · 陈旧·离线」。
   - `wakers: []`：左栏/主卡显示「status.json 无 wakers 行」，历史标题为「历史记录」不含「· ?」。
   - 让 `state` 首取失败且无旧快照（如断网/接口报错刷新）：头部出现「⚙ 设置」，点击可打开设置弹窗并正常关闭/保存校验。
6. **回归**：设置弹窗保存→校验、立即刷新、催办复制、历史搜索/显示更多/展开明细、30s 轮询与取数失败红条保留旧快照。

## 四、未验证项与已知风险

- **未运行 `node --check`、未真机渲染/点击**：本机无 shell 与浏览器工具；语法经逐段通读与改动区复核，真实验证见上节步骤。
- **高度假设**：沿用 v0.3.2/v0.4.0 基线的可用高度 `calc(100vh - 72px)`（宿主顶栏 72px）；若宿主 `main` 外层还有额外上下 padding，需 A 机在步骤 2 目测是否出现外层滚动（如有，改为 `100%` 需宿主提供定高父容器，当前信息未知）。
- **长内容时页脚位置**：页脚贴底指内容短时固定在右栏底部；内容超长时页脚位于右栏滚动内容末尾（非 sticky 常驻），需滚动到底查看。
- **`WakerStrip` 横向滚动**：窄屏顶部 Waker 条自身 `overflowX:auto` 为既有设计（多个 Waker 时可横滑），页面级无横向滚动。
- **离线标记范围**：未改后端 `state/display` 字段，仅前端展示层把离线从主标签降为独立标记；`STATE_META.exporter_offline` 常量保留未删。
- **兼容性**：`calc()`、flex、`overscrollBehavior`、`minHeight:0` 均为现代 Chromium/Electron 支持特性；宿主若为老 WebView 属未验证。

## 五、回滚点

- **基线**：`feat/v3-layout` commit `6698cf8`（上一单交付、A 机现网已部署版本）。
- **回滚方式 A（推荐，单文件覆盖）**：`git checkout 6698cf8 -- frontend/lib/client.js`，提交并推送。
- **回滚方式 B**：`git revert <本次修复 commit sha>`。
- **影响面**：仅前端展示文件 `frontend/lib/client.js`（+ handoff 留档文档）；无接口、配置、数据或后端变更，无需迁移。

## 六、给 B 机 DSH 的推送指令块

```
目标分支：feat/v3-layout（基于 6698cf8 或其后继；不要改 main，不要 force push）
来源：本次交付目录 waker-board-v3-layout/fix-20261215/（仅取以下 3 个文件）

覆盖清单（仓库相对路径 ← 交付目录相对路径）：
1. frontend/lib/client.js ← client.js（必须，运行时唯一改动）
2. handoff/frontend-v3-layout-20261215/fix-20261215/DELIVERY.md ← DELIVERY.md（留档；目录不存在则创建）
3. handoff/frontend-v3-layout-20261215/fix-20261215/CHANGES.md ← CHANGES.md（留档；目录不存在则创建）

要求：
- 先 git fetch 并切到 feat/v3-layout 最新提交，确认工作区干净后再覆盖；
- 只提交以上 3 个路径，不要修改 frontend/lib/index.js、store.js、*-source.js、cordis.patch.yml、package.json、README.md 及其他文件；
- 不提交任何凭据、token 值或本机个人绝对路径；
- commit message 建议：fix(waker-board): v0.4.0 大窗纵向铺满与 4 项验收缺陷修复
- 推送后回报 commit sha（完整 40 位）与 git show --stat --oneline 输出；A 机拉取后先跑 node --check frontend/lib/client.js，再按本文件第三节步骤验收。
```
