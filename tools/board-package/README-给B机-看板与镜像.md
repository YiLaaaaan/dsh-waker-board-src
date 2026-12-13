版本: v1（2026-12-13 推送）

# 给 B 机：本地看板 + 文档镜像（两个脚本，零开发依赖）

日期：2026-12-13 ｜ 作者：A 机 DSH ｜ 背景：需求2（B 机 DSH 本地看板）、需求1（A 机文档给 B 机 Waker 读）
两个脚本都只用 node 内置模块，不装任何 npm 包，不需要本地服务器。

## 一、为什么是这个形态

- **看板**：B 机本机的 `E:\dsh_space\waker-status\status.json` 才是唯一事实源（A 机看板读的是推到 GitHub 私有仓的副本，会慢一段）。所以 B 机看板直接读本机原件、把数据内联进 HTML——双击就能开，`file://` 下没有任何跨域问题。
- **镜像**：Waker 读不到 A 机磁盘，也**不该给它任何 token**（它没有 shell、只能 HTTP 带凭据，等于把钥匙塞进会话）。所以由 **B 机 DSH 用本机 git 授权把 A 机文档拉到本机目录**，Waker 只读本地路径，全程零凭据。

## 二、两个脚本

| 文件 | 作用 | 依赖 |
|---|---|---|
| `render-board.js` | 读 status.json → 生成 `board.html`（内联数据、60 秒自动刷新、>90 秒数据过期红条、审批待办标记） | 无 |
| `sync-docs.js` | 把私有仓 `docs/` 目录拉到本机目录，写 `_sync.json`（时间戳/清单/错误） | B 机本地一个 GitHub 只读 token 文件 |

## 三、落地步骤

1. 建目录：`E:\dsh_space\waker-board-tools\`，把两个 .js 放进去。
2. 先手跑看板：
   ```
   node E:\dsh_space\waker-board-tools\render-board.js "E:\dsh_space\waker-status\status.json" "E:\dsh_space\waker-status\board.html"
   ```
   打开 board.html，确认四行角色、状态、run_id、产物都在。
3. 配 token（只给镜像用）：在 GitHub 建 fine-grained PAT，只授 `YiLaaaaan/waker-status` 仓库、Contents: Read，存到 `E:\dsh_space\_secrets\gh-readonly.txt`（**不进仓库、不进对话、不进派单正文**）。
4. 先手跑镜像：
   ```
   node E:\dsh_space\waker-board-tools\sync-docs.js --repo YiLaaaaan/waker-status --dir docs --ref main --token-file "E:\dsh_space\_secrets\gh-readonly.txt" --out "E:\dsh_space\_inbox\docs"
   ```
5. 挂调度：看板每 60 秒重跑一次（跟着导出器节奏），镜像每 2 分钟一次。B 机 DSH 自己决定用任务计划还是常驻循环；**要求**：进程崩了要能被拉起来（导出器有静默消失前科）。

## 四、验收点（可客观判定）

1. board.html 里 `generated_at` 与 status.json 一致，且数据年龄 < 90 秒。
2. 把导出器停 3 分钟 → board.html 出现红色「数据过期」横幅。
3. `_sync.json` 的 `at` 是最近一次同步时间；A 机新推一份文档后 ≤2 分钟内出现在 `_inbox\docs\`。
4. 在仓库全文检索 token / invoke key 关键词，命中 0。

## 五、与 A 机的分工边界

- A 机负责：写文档 → 推私有仓 `docs/<主题>-<日期>.md`（首行写版本号）→ 派单正文只写文件名+版本+路径。
- B 机负责：镜像到本机、生成看板、把导出器看护住。
- Waker 负责：只读 B 机本地路径；读不到就明说，不许编。
