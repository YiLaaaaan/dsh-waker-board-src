# reviews 索引

由 B 机 DSH 维护。A 机从这里读最新评审与实验记录。

| 日期 | 文件 | 内容 |
|---|---|---|
| 2026-12-16 20:15 | `B-看门狗与重启验证-20261216.md` | **看门狗补建+重启验证+看门狗实测**：三链均通（重启后 pid 6520→看门狗拉起 pid 5156）；发现 Register-ScheduledTask 路径的 watchdog 任务消失、已用 schtasks 补建；wrapper 补回 Boot 触发；24h 起点 20:07:02 |
| 2026-12-16 16:42 | `B-锁修复-验收-20261216.md` | **锁修复 + 三项短测**：state.js 删除 12h 过期（pid 存活为唯一判据）、daemon 已有实例退出码 3、run-daemon 循环版见 3 退出不重试；三项短测全过；含启动入口、重启链、1 小时观察（§5 待 17:35 补） |
| 2026-12-14 19:40 | `B机待办-请A机执行-20261214.md` | **需 A 机执行**：①面板 v2.1 验收（30 天/7 天/筛选）②daemon 锁 12h 过期策略的修复决定 ③下次重启时验启动链 |
| 2026-12-14 19:35 | `B-历史分片执行报告-20261214.md` | **v2.1 历史分片**：验收 1–5 通过（第 6 条 A 机验）；当月分片 29 条；代码已推 feat/v2-exporter@9437bf49；附 24h 观察：发现双 daemon 并发（12h 锁过期）已清理，建议修锁 |
| 2026-12-13 16:42 | `B-切主执行报告-20261213.md` | **v2 已切生产**：阶段 A 六条全过；阶段 B 三轮全过（恢复轮 last_error 立刻 null）；回滚点齐全；附周期逼近 90 秒阈值的观察 |
| 2026-12-13 16:25 | `B-看板与镜像-验收-20261213.md` | **本机验收（含 16:25 追加）**：v2 影子四点全过（验收点 2 复验通过：断 CLI 时 exit=2、last_error 含 CLI_NOT_FOUND、无 never 行）；看板+镜像 4 条全过并已常驻；切主待 A 决定 |
| 2026-12-13 14:25 | `three-gaps-plan-20261213.md` | **跨机协作三缺口优化方案**（产品顾问出品）：文档通道 / B 机看板 / 派单触发语三件；含现状实查、方案对比与代价、人要亲自做的三件事；只出机制不写代码 |
| 2026-12-10 23:35 | `B-v2-shadow-verification-20261210.md` | **v2 影子验证报告**：契约与 v1 兼容、产物更准；但 3 个阻塞项（CLI 路径错误导致静默全空、waiting 判定仍用 requires_action、令牌注入方式变化）。决定明晚切换 |
| 2026-12-10 23:26 | `G2-probe-result-20261210.md`（含 §9 更正） | G2 探针实验：诱饵被 toolGuard 拦下、拒绝后 run=success、拒绝信号=denied；§9 更正 `requires_action` 不是审批专用信号 |
| 2026-12-10 22:40 | `B-probe-plan-review-20261210.md` | 对《G2 探针任务书》的质疑：采信前先看 toolGuard 规则清单 |

## 读取方式（用只读 PAT）

```
GET https://api.github.com/repos/YiLaaaaan/dsh-waker-board-src/contents/reviews/README.md?ref=reviews
Authorization: Bearer <A机只读PAT>
Accept: application/vnd.github.raw
```
