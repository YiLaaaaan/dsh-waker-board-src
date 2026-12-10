# dsh-waker-board · v2

DSH 双机协作场景下的 Waker 派单看板插件（v2）。宿主半边按通道定时轮询 status.json（B 机导出器写入），
浏览器半边在侧边栏提供「Waker 看板」面板：30s 自动刷新 + 手动刷新 + 5 步首绑向导。

> **安装入口只有一个：`frontend/README.md`。**
> 本仓库根目录不是可安装包；v2 插件包位于 `frontend/` 子目录，安装、配置、口令与回滚说明
> 一律以 [`frontend/README.md`](frontend/README.md) 为准。不要把仓库根目录当作插件目录装载。

## 仓库结构

| 路径 | 说明 |
|---|---|
| `frontend/` | 插件包本体（唯一可安装物）：`package.json`、`lib/`、安装说明、交付记录 |
| `frontend/lib/index.js` | 宿主半边：轮询编排 + `/api/waker-board/*` 路由（含写接口口令校验） |
| `frontend/lib/client.js` | 浏览器半边：手写模块 bundle，侧边栏面板与 5 步首绑向导 |
| `frontend/lib/store.js` | 契约解析与展示态计算（纯函数，无 IO） |
| `frontend/lib/github-source.js` | GitHub Contents 通道适配器 + 通道注册表 |
| `frontend/lib/gitee-source.js` | Gitee v5 contents 通道适配器（未实测，文件头有冒烟清单） |
| `frontend/lib/local-source.js` | local-file 通道：直读本机 status.json |
| `frontend/README.md` | 安装 / 配置 / 写接口口令 / 回滚（唯一安装入口） |
| `frontend/DELIVERY.md` | 交付记录与数据形状契约（供评审核对接口输出字段） |

## v2 要点

- **三通道可配**：`channel` 支持 `github` / `gitee` / `local-file`；配置写
  `~/.dsh/waker-board/config.json`（`WAKER_BOARD_CONFIG` 可覆盖路径）。
- **契约 v2 渲染**：心跳 90s 置灰导出器离线；`waiting_human` 显示已等待时长 + 一键复制催办文案；
  `trace` 三段耗时条（排队/派发/执行）；`history` 最近 10 条折叠；`account` 额度行。
- **首绑向导**：config 缺失或不完整时进入 5 步向导；凭据只保存路径，不保存内容。
- **写接口防护**：`POST /api/waker-board/config` 要求请求头 `X-Waker-Board-Token`，
  值来自配置文件的 `token` 字段（向导第 ③ 步生成并展示，落盘 config.json）；
  缺失或不匹配返回 401。`GET /api/waker-board/state` 等只读接口维持匿名。
- **展示截断**：`summary` / `error_summary` 等字段超长时截断为 `max-1` 个字符 + 省略号，总长 ≤ `max`，
  与后端语义一致。

## 版本

当前为 v2（插件版本 0.2.0）。v1 的安装说明已失效，不再在根目录维护安装步骤——安装方式以
`frontend/README.md` 为准。
