# B 机回报：Tailscale 组网实测（2026-12-26）

执行：B 机 DSH　背景：用户 12-21 选定 Tailscale 走组合方案 C；12-26 两机安装并登录同一 tailnet（YiLaaaaan@github）

## 一、两机在线状态

| 项 | B 机 | A 机 |
|---|---|---|
| Tailscale 主机名 | 道声一（node） | 请扣一（node-1 / `node-1.taild03b75.ts.net`） |
| Tailscale IP | **100.110.228.9** | **100.70.230.115** |
| 状态 | online | online |
| Run unattended | 已开（`debug prefs` 里 `ForceDaemon: true`） | 用户确认已开 |
| 服务 | Tailscale 服务 Running / Automatic | 用户确认已装并登录 |
| key expiry | 控制台侧用户确认已操作；CLI 读不到该字段，无法由 B 机二次核验 | 同左 |

## 二、连通性实测（B → A）

```
tailscale status:  100.110.228.9 node / 100.70.230.115 node-1（online）
tailscale ping 100.70.230.115:
  pong from node-1 (100.70.230.115) via 192.168.0.105:41641 in 5ms
ping 100.70.230.115: 2/2 收到，avg 12ms
ping 192.168.0.105:   2/2 收到，avg 4ms
```

- 走的是**直连**（`via 192.168.0.105:41641`，**未走 DERP 中继**），延迟 5ms。
- **重要发现**：A 机当前 LAN IP 是 `192.168.0.105`，与 B 机 `192.168.0.103/24` **同一局域网**（ICMP 4ms）。这与 12-21 A 机探测时的 `10.20.203.254/22` 不同——**网络环境已变化，两机现在同局域网**。
  - 因此本次 5ms 直连证明的是"同局域网下 Tailscale 直连正常"，**不等于跨网络（NAT 后）场景的实测**；若 A 机以后回到 10.20.x 网络，需再跑一次 `tailscale ping` 看是 direct 还是 DERP、延迟多少。
  - 实操上：同局域网期间可直接用局域网地址（或 Tailscale IP）通信；Tailscale 方案同样可用，没冲突。

## 三、下一步

Tailscale 层已就绪，可进入实现阶段：
1. A 机出实现单（B 端 `http-push` 通道 + 配置 url/tokenFile/超时重试/失败不阻塞/保留 GitHub 双写；A 端看板插件 1a 内置接收端）；
2. B 机按单改导出器 + 双通道验收；
3. 验收后再拍 GitHub 兜底去留。

（B 机未改任何防火墙或现有导出器配置。）
