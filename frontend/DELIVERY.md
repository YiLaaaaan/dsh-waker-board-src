# DELIVERY — dsh-waker-board v2（派单 tr_a839262081f98cb5fb5764e0）

日期：2026-12-10 ｜ 产出目录：`E:\dsh_space\前端产出\waker-board-v2\`
目标分支（由 B 机 DSH push）：`feat/v2-frontend`

## 一、文件清单与摘要

| 文件 | 状态 | 摘要 |
|---|---|---|
| `package.json` | 改 | 版本 0.1.0 → 0.2.0；exports/files/dsh 元数据不变；依赖零新增（仅 peer：@deepseek-ai/dsh、react） |
| `cordis.patch.yml` | 改（注释） | insert 行不变；注释改为通用安装步骤，去掉旧机器绝对路径 |
| `lib/index.js` | 改 | 宿主：轮询基线改为 5s tick + `pollMs` 判定（单飞，避免并发取数）；配置默认 `~/.dsh/waker-board/config.json`（`WAKER_BOARD_CONFIG` 可覆盖）；新增 `GET/POST /api/waker-board/config` 与 `POST /api/waker-board/verify`；snapshot 增 `schemaVersion/account/history/exporter v2 字段` |
| `lib/store.js` | 改 | 契约 v2 解析器：`CONTRACT_STATES` 六态冻结；`validate` 只校验 v1 必需字段（generated_at/wakers/role/latest.state），未知字段忽略；`decorate` 心跳优先 `heartbeat_at`、阈值 90s，新增 `waiting_since/waiting_min/urge_text/error_summary/trace` 与 `exporter{}` 透出；新增 `decorateHistory`（done\|failed 倒序取 10）与 `decorateAccount`；`joinDispatch` 原样保留（log 可空） |
| `lib/github-source.js` | 改（泛化） | v1 的 GitHub Contents 取数逻辑保留为 `fetchGitHubStatus`；新增适配器接口 `CHANNELS=['github','gitee','local-file']`、`isConfigComplete(cfg)`、`pickSource(cfg)`；`fetchStatus` 保留为 v1 导出名别名 |
| `lib/gitee-source.js` | 新增 | Gitee v5 contents 适配器（`/api/v5/repos/{owner}/{repo}/contents/{path}?ref=`），base64 解码；错误信息脱敏（不拼接含 access_token 的 URL、网络错误正则替换 token）；文件头标 **TODO-冒烟** 与 3 条冒烟清单 |
| `lib/local-source.js` | 新增 | local-file 通道：`statSync` 取 mtime 派生 sha + 同步读文件解析 JSON |
| `lib/client.js` | 改 | 手写 `__ModuleLoader__` bundle 保持无构建：①首绑向导（5 步：形态三档/通道/凭据路径/产出目录/完成校验，任意时刻可「重配」）；②心跳 >90s 导出器 pill 置灰 + 卡片 opacity 0.5；③`waiting_human` 黄条显示「已等待 N 分钟」+「复制催办文案」（clipboard API，execCommand 兜底）；④`trace` 三段耗时条（排队灰/派发蓝/执行绿 + 总耗时文本）；⑤`history` 最近 10 条折叠列表；⑥ `account` 额度行；sidebar/main 注册与 v1 一致 |
| `README.md` | 改 | v2 变更、三通道配置、首绑向导、安装/回滚步骤（泛化路径）、契约摘要与导出器注意事项 |
| `DELIVERY.md` | 新增 | 本文件 |

## 二、v2 改动要求 ①-④ ↔ 实现 ↔ 验收项

| 任务要求 | 落点 | 对应验收项 |
|---|---|---|
| ① 通道抽象：source 适配器接口 + `config.channel`（github\|gitee\|local-file）+ gitee 适配器（标 TODO-冒烟） | `lib/github-source.js`（接口+注册表）、`lib/gitee-source.js`、`lib/local-source.js`、`lib/index.js`（normalizeConfig 缺省回 github） | node --check；本地装载；v1 旧 config 按 github 兼容 |
| ② 契约 v2 字段渲染：heartbeat>90s 置灰离线 / waiting_human 等待时长+复制催办 / trace 三段条 / history 10 条折叠 / account | `lib/store.js`（判定与文案）、`lib/index.js`（snapshot 组装）、`lib/client.js`（渲染） | v2 status.json 解析不报错；面板渲染项逐条可见 |
| ③ 首绑向导 5 步，config 写 `~/.dsh/waker-board/config.json`，凭据只存路径 | `lib/client.js`（Wizard）、`lib/index.js`（config GET/POST + verify 路由） | 向导能走完（1→5 步、「完成并校验」有结果反馈；校验失败可「仍进入看板」） |
| ④ 向后兼容：v1 字段缺失才报错、未知字段忽略 | `lib/store.js` validate/decorate（v2 新字段全部宽容读取），decorate 输出保留 v1 全部字段 | v1 status.json 双解析不报错；v1 面板字段不缺失 |

## 三、验收自查（A 机执行）

1. `node --check`：9 个新增/修改文件均通过 ESM 语法静态检查 —— **未本地执行（本员工禁 shell），A 机验证**。
2. 本地装载：宿主 `apply()` 在无 config 时不崩（`reloadConfig` 捕获 ENOENT → `config_error`，接口返回 `complete:false`，面板进入向导）。
3. 双解析：
   - v1 status.json（有 generated_at/wakers/latest.state，无新字段）→ `validate` 返回 []，decorate 心跳回落 generated_at；
   - v2 status.json（schemaVersion=2 + 全部新字段）→ `validate` 返回 []；A 机 v1 解析器读它不受影响
     （v2 导出器继续写 v1 字段；注意 `latest.state` 不要写 `never`，无记录请写 `latest:null`）。
4. 向导：面板首进（无 config）→ 5 步 →「完成并校验」→ 配置落盘 + verify 返回 ok/errors；失败路径有「仍进入看板」。

## 四、未验证项（明确标注）

- **gitee 适配器未实测**：按 api.gitee.com v5 contents 文档编写，文件头有 `TODO-冒烟` 与 3 条冒烟清单（文件对象/401/子路径编码）。
- **向导 UI 未在真实宿主渲染**：React 手写 bundle，逻辑与 v1 同构（slots 注册未动）；待 A 机装载后人工走一遍。
- **形态三档语义**：任务书未给三档定义，本包按「单机（local-file）/ 双机（github|gitee）/ 自定义」实现，只影响向导默认通道选择，若产品定义不同仅改 `FORM_OPTIONS` 文案与默认映射（`lib/client.js` 内一处 switch）。
- **浏览器兼容**：clipboard API 不可用时回退 `document.execCommand('copy')`；DSH 客户端为 Electron/web，未实测禁用剪贴板的极端环境。

## 五、红线自查

- 全文件无令牌值 / 个人访问令牌 / 密钥前缀字面量 / 真实凭据文件路径；凭据只以"由配置注入"描述，代码只读 `tokenFile` 指向的文件内容（运行期）。
- 六态枚举未改：`CONTRACT_STATES = ['queued','running','waiting_human','done','failed','never']`（冻结注释在 `lib/store.js` 头部）。
- 零新增 npm 依赖；未部署、未发布、未提交（git 操作由 B 机 DSH 代执行）。

## 六、交接注意

- 分支：`feat/v2-frontend`；A 机从仓拉取后按 README「安装」步骤装载评审。
- 导出器（B 机另一分支 `feat/v2-exporter`）写盘提醒：
  - 继续写 v1 字段（generated_at/wakers/latest 旧字段），`schemaVersion:2` 与 v2 字段只增不改；
  - `heartbeat_at` 每轮落盘（A 侧 90s 阈值依赖它）；
  - `latest=null` 表示无记录，不要写 `latest.state="never"`（A 机 v1 解析器会报非法）。
