# CHANGES — Waker 看板 v0.4.0 前端修复（fix-20261215）

日期：2026-12-15 ｜ 目标分支：`feat/v3-layout`（基线 commit `6698cf8`）｜ 本文件进分支 `handoff/frontend-v3-layout-20261215/fix-20261215/CHANGES.md`
基线：`waker-board-v3-layout/frontend/lib/client.js`（v0.4.0 A 方案布局重设计，`feat/v3-layout` 已部署）。

## 一、逐条变更（仅 `frontend/lib/client.js`，行号为修复后 `fix-20261215/client.js` 行号）

| # | 位置（行号/符号） | 改了什么 | 对应验收项 |
|---|---|---|---|
| 1 | L53-60 常量区 | 新增 `HISTORY_EMPTY_HINTS`（today / 7d / 30d 空态提示映射）；新增 `BOARD_VIEW_HEIGHT = 'calc(100vh - 72px)'` | P0-1、P1-a |
| 2 | L175-201 `wakerDisplayInfo` | 不再用 `exporter_offline` 覆盖展示态：`stateKey` 优先 `w.state`（其次非 `exporter_offline` 的 `display`）；`meta`/`shownMeta`/`shortLabel` 始终为真实运行状态；`noOutput` 降级不再排除离线（离线 done 无产物仍显示「完成（无产物）」）；新增 `offlineLabel:'陈旧·离线'` 与 `stateKey` 返回；`displayKey` 保留为离线时 `exporter_offline` 的原语义 | P1-b |
| 3 | L392-398 `LatestCard` 顶部标签 | 主标签用 `shownMeta`（原运行状态 / 完成（无产物））；离线时右侧追加独立小徽标 `StatusTag small`「陈旧·离线」；卡片 `opacity: info.offline ? 0.55 : 1` 与数据陈旧提示行（L449）保持不变 | P1-b |
| 4 | L505-510、L531 `WakerItem` | 左栏/窄屏条主文案为真实状态 `shortLabel`，离线时追加小字「· 陈旧·离线」；`title` 同步；置灰 `opacity:0.6`（离线/never）不变 | P1-b |
| 5 | L537-555 `WakerSidebar` | `aside` 增 `minHeight:0`、`overflow:'hidden'`（随 root stretch 撑满高度，`borderRight` 贯到底）；标题 `flex:'0 0 auto'`；列表区改 `flex:'1 1 auto'; minHeight:0; overflowY:'auto'; overflowX:'hidden'; overscrollBehavior:'contain'; WebkitOverflowScrolling:'touch'` 独立滚动；底部元信息 `flex:'0 0 auto'` 保留 `marginTop:'auto'` | P0-2、P0-3 |
| 6 | L557-559 `WakerStrip` | 增 `flex:'0 0 auto'`，窄屏列布局中不收缩 | P0-4 |
| 7 | L589-597 `SidebarLoading` | 窄屏加载条增 `flex:'0 0 auto'`；宽屏加载 `aside` 增 `minHeight:0`、`overflow:'hidden'` 撑满高度 | P0-3 |
| 8 | L680、L894 `HistorySection` 标题 | 新增 `histTitle`：有 `role` 时为「历史记录 · 角色名」（`roleLabel` 为空或 `'?'` 时回退 `roleLabelOf(role)`）；无 `role` 时仅为「历史记录」，不再出现「历史记录 · ?」 | P1-c |
| 9 | L848-860 `HistorySection` 空态 | 按 `range` 从 `HISTORY_EMPTY_HINTS` 取提示（today→切 7 天或 30 天；7d→切 30 天；30d→空不渲染）；有关键字时仍仅显示「没有匹配…」+「清空筛选」 | P1-a |
| 10 | L891 `HistorySection` 外框 | `<section>` 增 `display:'flex'; flexDirection:'column'; flex:'1 1 auto'; minWidth:0`，作为历史卡撑满右栏剩余高度 | P0-2 |
| 11 | L1643-1653 `header` | 新增条件设置入口：`!view` 时渲染「⚙ 设置」按钮（`onClick: openSettings`，`aria-label:'打开看板设置'`，`modal` 打开/关闭时禁用态）；有 `view` 时仍仅由连接状态卡 `ConnCard` 提供设置入口，不重复 | P1-d |
| 12 | L1721-1745 `mainChildren` | `top`/`noview` 包层增 `flex:'0 0 auto'`；`cards` 增 `flex:'0 0 auto'`；`hist` 包层改 `flex:'1 0 auto'; display:'flex'; flexDirection:'column'`（撑满剩余高度、长内容不压缩）；`foot` 包层 `flex:'0 0 auto'`；`HistorySection` 传 `roleLabel: activeRole ? roleLabelOf(activeRole) : ''`；错误卡文案提示可用右上角「⚙ 设置」 | P0-2、P0-3、P1-c、P1-d |
| 13 | L1747-1757 `rightCol` | 改纵向弹性 + 滚动容器：`display:'flex'; flexDirection:'column'; minHeight:0; flex:'1 1 auto'; minWidth:0; padding 不变；overflowY:'auto'; overflowX:'hidden'; overscrollBehavior:'contain'; WebkitOverflowScrolling:'touch'` | P0-1～P0-4 |
| 14 | L1769、L1771 左栏占位 | 窄屏占位 div 增 `flex:'0 0 auto'`；宽屏占位 aside 增 `minHeight:0`、`overflow:'hidden'` 撑满高度 | P0-3 |
| 15 | L1777-1784 `root` | 由「仅 `maxHeight` + root 自身 `overflowY:auto`」改为固定高度撑满：`height/minHeight/maxHeight: BOARD_VIEW_HEIGHT`（`calc(100vh - 72px)`）、`overflow:'hidden'`、`display:'flex'`、`flexDirection: narrow ? 'column' : 'row'`、`alignItems:'stretch'`、`width:'100%'`、`boxSizing:'border-box'`、`minWidth:0`；滚动下沉到 `rightCol` 与左栏列表 | P0-1～P0-4 |

未改动：`settingsInitial` / `SettingsModal`（L912 起）、`ConnCard`、`BoardFoot`、`TraceBar`、`CopyButton`、`historyStatus`、历史请求/防抖/20 条分批/展开/统计、`fetchConfig` / `load` / 30s 轮询 / `apply` 注册；`package.json`、`README.md`、后端与接口文件均未改。

## 二、与 v0.4.0 基线（6698cf8）的行为差异

| 差异 | 原因/依据 |
|---|---|
| 根容器固定 `height/minHeight/maxHeight = calc(100vh - 72px)`，滚动容器从 root 改为 `rightCol`（窄屏时 strip 固定、右栏滚动）；左栏列表可独立滚动 | P0 大窗底部大片空白、矮窗滚动、左栏分隔线贯到底 |
| 右栏改为纵向 flex：历史区包层 `flex:1 0 auto` + 卡片 `flex:1 1 auto` 撑满，页脚贴底；长内容时 `hist` 不收缩、右栏滚动 | P0 历史卡 flex 撑满 + 页脚贴底 + 可滚动不裁切 |
| 离线时主标签保留真实状态（含完成（无产物）），离线改独立徽标/小字；主卡仍 `opacity:0.55` + 数据陈旧提示，左栏仍 `opacity:0.6` | P1-b；不再让 `exporter_offline` 覆盖 `done/waiting_human` 等状态 |
| 离线时 `noOutput` 降级同样生效（v0.4.0 离线时被 `!offline` 条件屏蔽） | P1-b「保留原状态（含「完成（无产物）」）」 |
| 历史空态提示按时间档区分：today 提示 7 天或 30 天、7d 提示 30 天、30d 不提示 | P1-a |
| 无 wakers 时历史标题只显示「历史记录」（v0.4.0 为「历史记录 · ?」） | P1-c |
| 无旧快照（`!view`，含取数失败/首载）时头部出现「⚙ 设置」按钮；有 view 时仍仅连接状态卡有设置入口（无重复入口） | P1-d |
| 取数失败无旧快照时的错误卡文案补充「配置有误可点右上角「⚙ 设置」调整」 | P1-d 引导 |

## 三、静态自检摘要（详表见 DELIVERY.md 第三/四节）

- **loader 外壳**：首行 `window.__ModuleLoader__.load({id:"dsh-waker-board",factory:function(require){`；末段 `exports.apply = apply;` / `exports.inject = inject;` / `return module.exports;` / `}});` 与基线一致。
- **无 JSX / 无反引号 / 无箭头函数 / 无中文弯引号**：全文检索 `` ` ``、`=>`、`</` 零命中；`require(` 仅命中 L5 的 `require('react')`；`document.body` 仅命中 L272/L275 的 `CopyButton` 既有回退；新增代码全部为 `h('tag', {...})` + `function` + 单引号。
- **依赖**：全文仅 `require('react')`（L5）；未新增依赖、未改 `package.json`。
- **旧缺陷代码已清除**：`'历史记录 · ' + roleLabel`、`range !== '30d'`、`!offline && runState === 'done'`、`shortLabel = offline ? '陈旧·离线'` 均已不存在（Grep 零命中）。
- **改动范围**：仅 `fix-20261215/client.js`（由 `frontend/lib/client.js` 复制后按上表编辑）；另新增本目录 `DELIVERY.md`、`CHANGES.md`；未触碰后端/接口/`package.json`/`README.md`。
- **未执行（本机无 shell/浏览器工具）**：`node --check`、宿主加载、真机 1920/1634/640/480 渲染与交互、接口联调——需 A 机按 `DELIVERY.md` 第三节步骤执行。
