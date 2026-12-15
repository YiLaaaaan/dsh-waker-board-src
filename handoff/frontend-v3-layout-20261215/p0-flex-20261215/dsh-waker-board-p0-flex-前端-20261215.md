# Waker 看板 P0 残边修复（p0-flex-20261215）— 前端交付留档

日期：2026-12-15 ｜ 目标分支：`feat/v3-layout`（基线 `d52f091`）｜ 交付目录：`waker-board-p0-flex-20261215/`

## 结论

已去掉看板根容器写死的 `calc(100vh - 72px)`，改为 `height:'auto'; minHeight:0; maxHeight:'none'; flex:'1 1 auto'`，由宿主 mainPanel 纵向 flex 撑满（挂载父级 `display:contents`）；P1 与回归行为不变。运行时代码仅改 `frontend/lib/client.js`（交付目录 `client.js`），未碰 `index.js`/`store.js`/接口/`package.json`/`README.md`；交付 `client.js`、`DELIVERY.md`（含根因/改法/验收对照/未验证项/回滚点/B 机推送指令块）、`CHANGES.md`。

## 修复落点（交付 client.js 行号）

- 删除 `BOARD_VIEW_HEIGHT = 'calc(100vh - 72px)'` 常量及注释（基线 L59-60）；全文 `100vh - 72px` / `BOARD_VIEW_HEIGHT` / `72px` 零命中。
- root（L1775-1783）：`height:'auto', minHeight:0, maxHeight:'none', flex:'1 1 auto'`（L1779）；保留 `width:'100%'`、`boxSizing:'border-box'`、`overflow:'hidden'`、`display:'flex'`、`flexDirection`（宽屏 row / 窄屏 column）、`alignItems:'stretch'`、`minWidth:0`。
- 未改：`rightCol`（L1745-1755，保留 `padding:'14px 18px 12px'` 宽屏 / `'10px 10px 14px'` 窄屏、`overflowY:'auto'`）、`hist`/`foot` 包层（L1736/L1739）、`HistorySection`、P1 四项（L53-58、L173-199、L390-396、L678、L1641-1651 等）、设置弹窗（`calc(100vh - 32px)` 保留 L1373）、取数/轮询/注册逻辑。

## 验收状态

- 代码级静态核对：验收 1～4 通过；验收 5（无控制台报错）未真机验证。详见 `DELIVERY.md` 第三节与第四节。
- 未真机验证（本机无 shell/浏览器工具）：`node --check`、1920×1032 网页/Electron 根容器位置（top=40/bottom=1032/页脚距底 12px）与 640×900/480×900 滚动/横向溢出——已在 DELIVERY 第五节给出 A/B 机 5 分钟验收步骤。

## 下一步（B 机 DSH）

按 `waker-board-p0-flex-20261215/DELIVERY.md` 末尾指令块，基于 `d52f091` 的 `feat/v3-layout` 覆盖推送：`frontend/lib/client.js`（必须）+ `handoff/frontend-v3-layout-20261215/p0-flex-20261215/{DELIVERY,CHANGES}.md`（留档），回报完整 commit sha；回滚点 `d52f091`。
