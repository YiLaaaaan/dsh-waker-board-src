# DELIVERY — Waker 看板 P0 残边修复（看板根容器改 flex 撑满，p0-flex-20261215）

日期：2026-12-15 ｜ 目标分支：`feat/v3-layout`（基线 commit `d52f091`，不改 `main`）｜ 执行：前端 Waker ｜ 代推送：B 机 DSH
交付目录：`waker-board-p0-flex-20261215/`（相对描述，不含本机个人绝对路径）

## 一、结论与改动范围

- 运行时只改 1 个文件：`frontend/lib/client.js`（完整替换，交付目录 `client.js`）。
- 本次只修 P0 残边：去掉根容器写死的 `calc(100vh - 72px)`，改为交给宿主 `mainPanel` 纵向 flex 撑满；P1 四项与既有回归行为不变。
- 未改：`frontend/lib/index.js`、`store.js`、`github-source.js`、`gitee-source.js`、`local-source.js`、`cordis.patch.yml`、`package.json`、`README.md`；后端、接口契约零改动；未新增依赖；未构建、未部署、未发布、未提交（git 由 B 机 DSH 代执行）。
- 仍为手写 React `h()` 单文件 bundle，loader 外壳 `window.__ModuleLoader__.load({id:"dsh-waker-board",factory:function(require){ ... }});` 与 `exports.apply` / `exports.inject` 注册不变。

## 二、根因与改法（行号 = 交付目录 `client.js` 行号）

### 根因

v0.4.0 + fix-20261215（d52f091）把看板根容器高度写死为 `BOARD_VIEW_HEIGHT = 'calc(100vh - 72px)'`（同时设置 `height / minHeight / maxHeight`），假设宿主顶栏恒为 72px。实际：

- Electron 宿主 Windows 标题栏 40px（`preload-app.cjs` 设 `--dsh-windows-titlebar-height:40px`；`AppFrame.module.css` 的 `.frame` 用 `padding-top: var(--dsh-windows-titlebar-height)`）→ `100vh - 72px` 比真实可用高度少 32px，底部空 32px；
- 网页直连没有 72px 顶栏 → 底部空 72px。

### 改法（2 处）

| # | 位置（行号/符号） | 改法 |
|---|---|---|
| 1 | 常量区（基线 L59-60，已删除） | 删除 `// 看板根容器固定撑满视口可用高度...` 与 `var BOARD_VIEW_HEIGHT = 'calc(100vh - 72px)';`。全文 `BOARD_VIEW_HEIGHT` / `100vh - 72px` / `72px` 零残留。 |
| 2 | L1775-1783 `root` | 新增注释 L1775（说明父级 `display:contents`，root 直接作为宿主 `mainPanel` 纵向 flex 子项）；root style 改为：`width:'100%'`、`boxSizing:'border-box'`、`height:'auto'`、`minHeight:0`、`maxHeight:'none'`、`flex:'1 1 auto'`、`overflow:'hidden'`、`display:'flex'`、`flexDirection: narrow ? 'column' : 'row'`、`alignItems:'stretch'`、`minWidth:0`。 |

改前 / 改后（`client.js` L1775-1783）：

```js
// 改前（基线，含已删除的 BOARD_VIEW_HEIGHT）
  var root = h('div', {
    style: {
      width: '100%', boxSizing: 'border-box',
      height: BOARD_VIEW_HEIGHT, minHeight: BOARD_VIEW_HEIGHT, maxHeight: BOARD_VIEW_HEIGHT,
      overflow: 'hidden',
      display: 'flex', flexDirection: narrow ? 'column' : 'row', alignItems: 'stretch', minWidth: 0
    }
  }, leftCol, rightCol);

// 改后
  // 根容器不写死视口高度：父级为 display:contents，本节点直接作为宿主 mainPanel 纵向 flex 子项撑满剩余高度。
  var root = h('div', {
    style: {
      width: '100%', boxSizing: 'border-box',
      height: 'auto', minHeight: 0, maxHeight: 'none', flex: '1 1 auto',
      overflow: 'hidden',
      display: 'flex', flexDirection: narrow ? 'column' : 'row', alignItems: 'stretch', minWidth: 0
    }
  }, leftCol, rightCol);
```

### 为什么这样改能贴底且矮窗可滚动

- 宿主把插件面板挂在 `display:contents` 的包装层里，该包装层不产生盒，root 直接成为 `mainPanel`（纵向 flex）的 flex item；
- `flex:'1 1 auto'`：剩余空间存在时（短内容）`flex-grow:1` 撑满 mainPanel 剩余高度 → root 贴到 mainPanel（即视口可用区）底部。Electron 40px 标题栏下 root `top=40`、`bottom=1032`，宽屏 `rightCol` 保持 `padding:'14px 18px 12px'`（L1749）→ 页脚（`foot` 包层 L1739，右栏纵向 flex 最后一个 `flex:'0 0 auto'` 子项）距底 12px；网页直连无 40px 顶栏，root 同样从 0 撑到 1032；
- 内容超长时（窄屏 640/480×900）`flex-shrink:1` + `min-height:0` 让 root 收缩到 mainPanel 高度，`overflow:'hidden'` 裁掉外溢；内部 `rightCol`（`flex:'1 1 auto'; minHeight:0; overflowY:'auto'; overflowX:'hidden'`，L1745-1755）负责滚动，窄屏 `padding:'10px 10px 14px'`，滚到底可见页脚；`WakerStrip` 仍 `flex:'0 0 auto'`（L557）；grid 仍 `minmax(0,1fr)`（L1732）+ `overflowX:'hidden'` → 无页面横向滚动；
- 左栏（`WakerSidebar` / 加载占位 aside）随 root `alignItems:'stretch'` 撑满高度、自身列表区独立滚动、`borderRight` 贯到底——均为基线已有逻辑，本次未改。

## 三、验收对照（静态核对；真机项需 A/B 机确认）

本机无 shell/浏览器工具：以下为代码级静态核对结论，真实渲染/交互待 A/B 机按第五节执行。

| 验收标准 | 静态核对结果 | 依据 |
|---|---|---|
| 1) 去掉根容器 height/minHeight/maxHeight 的 `calc(100vh - 72px)`，改 `height:auto; minHeight:0; maxHeight:none; flex:"1 1 auto"`，保留 `width:100%`、`boxSizing:border-box`、`overflow:hidden`、`display:flex` 等 | 通过（静态） | L1779 `height: 'auto', minHeight: 0, maxHeight: 'none', flex: '1 1 auto'`；L1778/1780-1781 保留 `width:'100%'`、`boxSizing:'border-box'`、`overflow:'hidden'`、`display:'flex'`、`flexDirection: narrow ? 'column' : 'row'`、`alignItems:'stretch'`、`minWidth:0`；`BOARD_VIEW_HEIGHT` 常量已删，全文 `100vh - 72px` / `72px` 0 命中 |
| 2) 1920×1032：网页根容器贴到视口底；Electron 40px 标题栏下根 top=40、bottom=1032、页脚距底 12px，无底部空白 | 预期通过（静态；未真机验证） | root `flex:'1 1 auto'` 在 mainPanel 纵向 flex 中撑满剩余高度；宽屏 rightCol `padding: '14px 18px 12px'`（L1749）保持 → 页脚距底 12px；不再有 72px 扣减，无 32/72px 底空 |
| 3) 640×900 / 480×900：右栏内部滚动到底可见页脚、无横向滚动 | 通过（静态，沿用基线逻辑） | `useIsNarrow` 命中 `(max-width:720px)` → root column；`WakerStrip` `flex:'0 0 auto'`（L557）；rightCol `flex:'1 1 auto'; minHeight:0; overflowY:'auto'; overflowX:'hidden'`（L1745-1755），窄屏 paddingBottom 14px；`hist` `flex:'1 0 auto'`（L1736）不被压缩，页脚 `foot`（L1739）在滚动末端；grid `minmax(0,1fr)`（L1732）；root `overflowX` 由 `overflow:'hidden'` 约束 |
| 4) P1 与回归不退化：空态提示 / 离线主状态+陈旧·离线 / 无 wakers 标题 / 取数失败设置可达 / 默认 7 天 / 切 Waker 保留关键字与档位 / 展开行 / 完成（无产物） | 通过（静态，相关代码未动） | `HISTORY_EMPTY_HINTS` L53-58 与空态 L846-858；`wakerDisplayInfo` L173-199、LatestCard 离线徽标 L390-396、WakerItem L503-508/L529；`histTitle` L678/L892/父级 L1737；header「⚙ 设置」L1641-1651、错误卡文案 L1725；`useState('7d')` L680；组件树结构与 key 未变（仅根节点 style 变化，不会触发 HistorySection 卸载，切 Waker 保留关键字与档位）；HistoryRow 展开 / 完成（无产物）未改 |
| 5) 无控制台报错 | 未真机验证；静态无新增风险 | 仅改 style 对象字面量值与删除未使用常量；无新增 API/依赖/语法特性；loader 外壳与 `exports` 注册一致；`require(` 仅 1 处 `require('react')` |

## 四、静态自检明细

| 检查项 | 基线 `fix-20261215/client.js` | 交付 `client.js` | 结论 |
|---|---|---|---|
| `100vh - 72px` 命中行 | 1（L60） | 0 | 已清除 |
| `BOARD_VIEW_HEIGHT` 命中行 | 2（L60、L1780） | 0 | 已清除 |
| `72px` 命中行 | 2（L59 注释、L60） | 0 | 已清除 |
| `calc(100vh - 32px)` 命中行 | 1（弹窗 `maxHeight`，L1375） | 1（L1373） | 保留 |
| `height: 'auto', minHeight: 0, maxHeight: 'none', flex: '1 1 auto'` | 0 | 1（L1779） | 新样式到位 |
| `flex: '1 1 auto'` 匹配行 | 9 | 10 | +1 = 新 root 行 |
| `h('` 匹配行 | 226 | 226 | 一致 |
| `function ` 匹配行 | 162 | 162 | 一致 |
| `aria-label` 匹配行 | 15 | 15 | 一致 |
| `0 0 auto` 匹配行 | 27 | 27 | 一致 |
| `useState` 匹配行 | 28 | 28 | 一致 |
| `fetch(` 匹配行 | 5 | 5 | 一致 |
| `require(` 匹配行 | 1 | 1 | 仅 `require('react')` |
| 内容行数 | 1839 | 1838 | 删 2 + 增 1 = 净 -1；正文行号偏移吻合（root 前 -2、root 后 -1） |
| 尾部 | `exports.apply` / `exports.inject` / `return module.exports;` / `}});`（L1836-1839） | 同（L1835-1838） | 一致 |

说明：交付文件末尾空行相对基线做了归一（基线尾部 4 个空行、交付 1 个空行），正文零差异、无功能影响。

**未执行（本机无 shell/浏览器工具）**：`node --check frontend/lib/client.js`、宿主加载、真机 1920×1032 / 1920×1080 / 640×900 / 480×900 渲染与交互、控制台检查——需 A/B 机按第五节执行。

## 五、A/B 机验收步骤（约 5 分钟）

1. B 机 DSH 按第七节推送后，A 机拉取 `feat/v3-layout`，先跑 `node --check frontend/lib/client.js`。
2. **大窗 1920×1032（Electron）**：DevTools 选中看板根容器（`WakerBoardPanel` 返回的根 `div`，其子节点为左栏 aside + `[role=main]`）确认 computed：`top: 40px`、`bottom: 1032px`、`height: 992px`、`flex: 1 1 auto`、`max-height: none`，且无 `calc(100vh - 72px)`；页脚距视口底约 12px，无底部空白。
3. **大窗 1920×1032（网页直连）**：根容器 `top: 0`、`bottom: 1032px`、`height: 1032px`；页脚距底约 12px，无底部空白。
4. **窄屏 640×900、480×900**：顶部 Waker 横滑条 + 单列卡片；在右栏（`[role=main]`）滚到底可见页脚（距底约 14px）；`document.documentElement.scrollWidth <= window.innerWidth`（无页面横向滚动）。
5. **P1 与回归**：
   - 历史切「今天 / 7 天 / 30 天」且无记录：分别见「切 7 天或 30 天」/「切 30 天」/ 无提示；关键字无匹配仅「清空筛选」；
   - 导出器离线：主标签保留真实状态（含「完成（无产物）」），旁有「陈旧·离线」小徽标；卡片半透明 + 数据陈旧提示；左栏「原状态 · 陈旧·离线」；
   - `wakers: []`：历史标题仅「历史记录」，无「· ?」；
   - 取数失败且无旧快照：头部「⚙ 设置」可打开弹窗；
   - 默认时间档为「7 天」；切换 Waker 后已输入关键字与所选时间档保留；历史行可展开；完成无产物显示「完成（无产物）」；
   - 设置弹窗可打开/保存校验/关闭（弹窗 `maxHeight: calc(100vh - 32px)` 不受影响）。
6. **控制台**：上述路径操作后 DevTools Console 无报错。

## 六、未验证项与已知风险

- **未运行 `node --check`、未真机渲染/点击/看控制台**：本机无 shell 与浏览器工具；语法与改动区已逐段复核。
- **高度依赖宿主 `mainPanel` 为纵向 flex 且挂载包装层为 `display:contents`**：此前提来自派单材料（宿主 `AppFrame.module.css` 布局：`.frame` 用 `--dsh-windows-titlebar-height` 做 `padding-top`，挂载点 `display:contents` 直接参与 `mainPanel` 纵向 flex）。若宿主后续改动该结构或 mainPanel 自身不定高，`flex:1 1 auto` 无法撑满（表现退化为内容高度，不会出现写死高度错位）。本机未验证宿主 DOM，需 A/B 机按第五节第 2-3 步确认。
- **长内容时页脚位置**：沿用基线设计——内容短时页脚贴底；内容超长时页脚位于右栏滚动内容末尾（需滚到底查看）。
- **`WakerStrip` 横向滑动**：窄屏顶部条自身 `overflowX:auto` 为既有设计，页面级无横向滚动。
- **兼容性**：`height:auto`、`max-height:none`、`min-height:0`、flex `1 1 auto` 均为现代 Chromium/Electron 支持特性；老 WebView 未验证。
- **弹窗高度**：`SettingsModal` 的 `maxHeight:'calc(100vh - 32px)'` 未改（按验收范围只改看板根容器）。

## 七、回滚点

- **基线**：`feat/v3-layout` commit `d52f091`（v0.4.0 布局 + fix-20261215）。
- **回滚方式 A（推荐，单文件覆盖）**：`git checkout d52f091 -- frontend/lib/client.js`，提交并推送。
- **回滚方式 B**：`git revert <本次修复 commit sha>`。
- **影响面**：仅前端展示文件 `frontend/lib/client.js`（+ handoff 留档文档）；无接口、配置、数据或后端变更，无需迁移。

## 八、给 B 机 DSH 的推送指令块

```
目标分支：feat/v3-layout（基于 d52f091 或其后继；不要改 main，不要 force push）
来源：本次交付目录 waker-board-p0-flex-20261215/（仅取以下 3 个文件）

覆盖清单（仓库相对路径 ← 交付目录相对路径）：
1. frontend/lib/client.js ← client.js（必须，运行时唯一改动）
2. handoff/frontend-v3-layout-20261215/p0-flex-20261215/DELIVERY.md ← DELIVERY.md（留档；目录不存在则创建）
3. handoff/frontend-v3-layout-20261215/p0-flex-20261215/CHANGES.md ← CHANGES.md（留档；目录不存在则创建）

要求：
- 先 git fetch 并切到 feat/v3-layout 最新提交，确认工作区干净后再覆盖；
- 只提交以上 3 个路径，不要修改 frontend/lib/index.js、store.js、github-source.js、gitee-source.js、local-source.js、cordis.patch.yml、package.json、README.md 及其他文件；
- 不提交任何凭据、token 值或本机个人绝对路径；
- commit message 建议：fix(waker-board): 根容器改 flex 撑满父级，去掉写死 calc(100vh - 72px)
- 推送后回报 commit sha（完整 40 位）与 git show --stat --oneline 输出；A 机拉取后先跑 node --check frontend/lib/client.js，再按本文件第五节步骤验收。
```
