# CHANGES — Waker 看板 P0 残边修复（p0-flex-20261215）

日期：2026-12-15 ｜ 目标分支：`feat/v3-layout`（基线 commit `d52f091`，已含 v0.4.0 布局 + fix-20261215）｜ 本文件进分支 `handoff/frontend-v3-layout-20261215/p0-flex-20261215/CHANGES.md`
基线：`waker-board-v3-layout/fix-20261215/client.js`（即 `feat/v3-layout` d52f091 的 `frontend/lib/client.js`）。

## 一、逐条变更（仅 `frontend/lib/client.js`，行号为修复后 `waker-board-p0-flex-20261215/client.js` 行号）

| # | 位置（行号/符号） | 改了什么 | 对应验收项 |
|---|---|---|---|
| 1 | 常量区（删除基线 L59-60；新文件 L58 `};` 后空一行直接 L60 `// 形态三档…`） | 删除 `BOARD_VIEW_HEIGHT = 'calc(100vh - 72px)'` 常量及其注释；全文不再出现 `100vh - 72px` / `BOARD_VIEW_HEIGHT` / `72px` | 验收 1、2 |
| 2 | L1775 注释（新增） | 新增一行注释：根容器不写死视口高度；父级为 `display:contents`，本节点直接作为宿主 `mainPanel` 纵向 flex 子项撑满剩余高度 | 验收 1、2 |
| 3 | L1776-1783 `root` | 样式由 `height / minHeight / maxHeight: BOARD_VIEW_HEIGHT` 三处写死改为 `height:'auto'`、`minHeight:0`、`maxHeight:'none'`、`flex:'1 1 auto'`（L1779）；保留 `width:'100%'`、`boxSizing:'border-box'`、`overflow:'hidden'`、`display:'flex'`、`flexDirection: narrow ? 'column' : 'row'`、`alignItems:'stretch'`、`minWidth:0`（L1778、L1780-1781） | 验收 1～3 |

未改动：`SettingsModal`（含 L1373 `maxHeight:'calc(100vh - 32px)'` 弹窗自身高度限制）、`ConnCard`、`BoardFoot`、`TraceBar`、`CopyButton`、`wakerDisplayInfo`（新 L173-199）、`historyStatus`、`HistorySection` 及其空态/搜索/分批/展开/统计（`HISTORY_EMPTY_HINTS` L53-58、空态 L846-858、`histTitle` L678）、`WakerSidebar`/`SidebarLoading`/`WakerStrip`/`WakerItem`（新 L535-565 区间）、`rightCol`（新 L1745-1755）、`mainChildren`（新 L1704-1743，含 `hist` 包层 L1736、`foot` 包层 L1739）、`leftCol` 占位（新 L1757-1773）、`fetchConfig` / `load` / 30s 轮询 / `apply` 注册、loader 外壳；`frontend/lib/index.js`、`store.js`、`github-source.js`、`gitee-source.js`、`local-source.js`、`cordis.patch.yml`、`package.json`、`README.md`、后端与接口零改动。

## 二、与基线（d52f091）的行为差异

| 差异 | 原因/依据 |
|---|---|
| 根容器高度不再来自 `calc(100vh - 72px)`，改由宿主 `mainPanel` 纵向 flex 分配（挂载包装层为 `display:contents`，root 直接成为 mainPanel 的 flex item） | 宿主 Windows 标题栏实际 40px（`preload-app.cjs` 设 `--dsh-windows-titlebar-height:40px`；`AppFrame.module.css` 的 `.frame` 用 `padding-top` 该值），写死 72px 假设导致 Electron 底空 32px；网页直连无 72px 顶栏，底空 72px |
| 短内容时 `flex-grow:1` 撑满 mainPanel 剩余高度；长内容时 `flex-shrink:1` + `min-height:0` 收缩到 mainPanel 高度，内部仍由 `rightCol`（`overflowY:auto; minHeight:0`）与左栏列表分别滚动 | 验收 2、3：大窗页脚贴底；640/480×900 右栏内部滚动到底可见页脚、无横向滚动 |
| 其余展示/交互逻辑、P1 四项修复与既有回归项不变 | 仅改 root 样式值 + 删除未使用常量 |

## 三、静态自检摘要（详表见 DELIVERY.md 第四节）

- 交付 `client.js` 1838 内容行（基线 1839 内容行：删 2 行 + 增 1 行注释，净 -1）；正文行号偏移严格吻合（root 之前 -2，root 之后 -1）。
- `100vh - 72px` / `BOARD_VIEW_HEIGHT` / `72px` 零命中；`calc(100vh - 32px)` 仅 L1373 1 处（设置弹窗保留）；`height: 'auto', minHeight: 0, maxHeight: 'none', flex: '1 1 auto'` 仅 L1779 1 处。
- 全文计数与基线对齐：`h('` 226、`function ` 162、`aria-label` 15、`0 0 auto` 27、`useState` 28、`fetch(` 5、`require(` 1（仅 `require('react')`）；`1 1 auto` 匹配行 9→10（仅新增的 root 行）。
- 交付文件末尾空行相对基线做归一（基线尾部 4 个空行、交付 1 个空行），正文零差异、无功能影响。
- 未执行：`node --check`、宿主加载、真机 1920×1032 / 640×900 / 480×900 渲染与交互、控制台检查——本机无 shell/浏览器工具，需 A/B 机按 `DELIVERY.md` 第五节执行。
