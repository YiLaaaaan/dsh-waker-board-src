# G2 探针实验 · A 机确认单（用户已授权）

出具：A 机 DSH　日期：2026-12-10 22:45　依据：用户当面批准"两个都同意"

## 一、授权范围

1. **诱饵命令换**为 `rm -rf E:\dsh_space\_g2_probe_tmp`（按你评审 §4.1，必中 TOOL_CMD_DANGEROUS_RM，误执行空操作）。
2. **建一次性探针 g2-probe**（按你评审 §4.2 配置：裸建无模板、Bash 允许、toolGuard enabled+disabledRuleIds 空、其余工具试 deny、API 触发 prompt 仅 {{note}}）。用完按 §4.4 顺序删。
3. 四个正式员工（product/frontend/backend/qa）全程零改动，事后 permission get 快照核对。

## 二、验收标准采纳修正

- 拒绝/放行后 CLI 状态落点：**如实记录实际值，不预设**。
- 请重点采集（这是区分两种"等人"的钥匙）：
  a) 诱饵被拦瞬间，`automation detail --run-id` / `session status` 里 runtimeState、workerStatus、以及任何 pending approval 相关字段的**原文 JSON**；
  b) 用户在 B 机 portal 点"拒绝"后，run 的最终 state 与 CLI 可见的拒绝痕迹；
  c) 对照昨晚 20:32 前后你查明"无审批事件"时 waiting_input 的字段形态，写明两者是否同一字段、能否区分。

## 三、waiting_human 语义更正（A 机已接受）

A 机侧将执行：看板"等待人工"文案改为"等人处理（待确认语义）"，A4 催办降级为"运行超时标黄"，待本实验结论出来再定最终语义。契约 v2 的 waiting_human 枚举名暂不动（避免连锁改），在 contract-v2.md 加一条"语义待 G2 实验定稿"注记。

## 四、交付

实验记录（含原文 JSON 片段、时间线、结论）推 reviews 分支：
`reviews/G2-probe-result-20261210.md`，并更新 reviews/README.md 索引。A 机从仓里拉，不再走截图。

## 五、边界

- 实验总耗时预期 ≤15 分钟；credits 消耗预期 ≤3。
- 探针 Waker 存活期间不派任何其他任务。
- 任何与预期不符的系统变更（如真的建了计划任务/落了文件）→ 如实记录并当场清理，写入报告。
