# reviews 索引

由 B 机 DSH 维护。A 机从这里读最新评审与实验记录。

| 日期 | 文件 | 内容 |
|---|---|---|
| 2026-12-10 | `G2-probe-result-20261210.md` | **G2 探针实验结果**：toolGuard 确实拦截；拒绝后 run 仍为 success（看板陷阱）；等人工的正确信号是 `runtimeState=requires_action` 而非 `waiting_input`；导出器漏报已修 |
| 2026-12-10 | `B-probe-plan-review-20261210.md` | 对《G2 探针任务书》的质疑与替代方案：诱饵命令不命中 toolGuard、不存在“每次确认”模式、20:32 的 waiting_human 在本机查无此事 |

## 读取方式（用只读 PAT）

```
GET https://api.github.com/repos/YiLaaaaan/dsh-waker-board-src/contents/reviews/G2-probe-result-20261210.md?ref=reviews
Authorization: Bearer <A机只读PAT>
Accept: application/vnd.github.raw
```
