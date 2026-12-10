# DELIVERY — dsh-waker-board v2（自动化派单执行记录）

日期：2026-12-10（第二轮整改同日完成）｜目标分支（由 B 机 DSH push）：`feat/v2-frontend`

## 一、二轮整改记录（本轮）

| 编号 | 落点 | 整改内容 | 自验方式 |
|---|---|---|---|
| P2-2 | 仓根 `README.md` | 重写为 v2 总览：仓库结构、v2 要点、唯一安装入口指向 `frontend/README.md`；删除 v1 旧安装指引与个人机器绝对路径 | 人工通读：无 v1 安装步骤、无用户目录绝对路径 |
| P3-1 | `frontend/lib/store.js` | `clip` 改为 `slice(0, max-1) + '…'`，结果总长 ≤ max，与后端 max-1+省略号语义一致（旧实现产出 max+1 字符） | 静态推演，见四-2 |
| P3-6 | `frontend/lib/index.js` | `POST /api/waker-board/config` 要求请求头 `X-Waker-Board-Token`；token 由宿主生成（48 位十六进制）并落盘 config.json 的 `token` 字段；写盘保留 token；缺失或不匹配返回 401 | 代码通读 + 四-3 |
| P3-6 联动 | `frontend/lib/client.js` | 向导第 ③ 步展示口令；提交 config 时请求头携带 `X-Waker-Board-Token` | 人工通读（未在宿主渲染，见六） |
| P3-6 文档 | `frontend/README.md` | 新增「写接口口令」节：生成时机、放置位置、请求头用法、401 语义、威胁模型 | 人工通读 |
| 敏感清理 | `frontend/DELIVERY.md` | 删除自动化触发器 id 字面量（仅保留字段名 `automation_id` 说明）；本机产出目录绝对路径改为相对描述 | 全目录敏感字串自查，见四-4 |
| R-8 | `frontend/DELIVERY.md` | 新增「数据形状契约」节（见五）：decorate 后 wakers 平铺单行字段清单与 v2 新字段确切键名，供 A 机核对 | A 机按五节逐键核对 |

## 二、文件清单与摘要（v2 全量；● 为本轮改动）

| 文件 | 状态 | 摘要 |
|---|---|---|
| `README.md`（仓根） | ● 重写 | v2 总览 + 仓库结构 + 唯一安装入口指向 `frontend/README.md`；无 v1 安装指引、无机器绝对路径 |
| `frontend/package.json` | 上轮改 | 版本 0.2.0；exports/files/dsh 元数据不变；依赖零新增（仅 peer：@deepseek-ai/dsh、react） |
| `frontend/cordis.patch.yml` | 上轮改（注释） | insert 行不变；注释为通用安装步骤，无旧机器绝对路径 |
| `frontend/lib/index.js` | ● 改 | 宿主：5s tick + `pollMs` 判定单飞轮询；`GET/POST /api/waker-board/config`、`POST /verify`；snapshot 含 v2 字段。本轮：写接口口令（首读/生成/落盘/401） |
| `frontend/lib/store.js` | ● 改 | 契约 v2 解析器：六态冻结、v1 缺失才报错、宽松读新字段、history/account/trace 装饰。本轮：`clip` 对齐后端（max-1+省略号，总长 ≤ max） |
| `frontend/lib/client.js` | ● 改 | 手写 bundle：面板 v2 渲染 + 5 步向导 + 重配入口。本轮：向导第 ③ 步口令展示、提交 config 带 `X-Waker-Board-Token` 头；`pick()` 注释明确平铺为契约形状 |
| `frontend/lib/github-source.js` | 上轮改（泛化） | GitHub Contents 取数保留为 `fetchGitHubStatus`；适配器接口 `CHANNELS` / `isConfigComplete` / `pickSource` |
| `frontend/lib/gitee-source.js` | 上轮新增 | Gitee v5 contents 适配器，错误脱敏，标 TODO-冒烟 + 3 条冒烟清单 |
| `frontend/lib/local-source.js` | 上轮新增 | local-file 通道：直读本地 status.json |
| `frontend/README.md` | ● 改 | 安装/配置/回滚；本轮新增「写接口口令（X-Waker-Board-Token）」节与截断语义说明 |
| `frontend/DELIVERY.md` | ● 改 | 本文件；本轮：整改记录、敏感清理、数据形状契约、验收自查更新 |

## 三、v2 改动要求 ①-④ ↔ 实现 ↔ 验收项（上轮结论保持）

| 任务要求 | 落点 | 对应验收项 |
|---|---|---|
| ① 通道抽象：source 适配器接口 + `config.channel`（github\|gitee\|local-file）+ gitee 适配器（标 TODO-冒烟） | `frontend/lib/github-source.js`（接口+注册表）、`frontend/lib/gitee-source.js`、`frontend/lib/local-source.js`、`frontend/lib/index.js`（normalizeConfig 缺省回 github） | node --check；本地装载；v1 旧 config 按 github 兼容 |
| ② 契约 v2 字段渲染：heartbeat>90s 置灰离线 / waiting_human 等待时长+复制催办 / trace 三段条 / history 10 条折叠 / account | `frontend/lib/store.js`（判定与文案）、`frontend/lib/index.js`（snapshot 组装）、`frontend/lib/client.js`（渲染） | v2 status.json 解析不报错；面板渲染项逐条可见 |
| ③ 首绑向导 5 步，config 写 `~/.dsh/waker-board/config.json`，凭据只存路径 | `frontend/lib/client.js`（Wizard）、`frontend/lib/index.js`（config GET/POST + verify 路由） | 向导能走完（1→5 步、「完成并校验」有结果反馈；校验失败可「仍进入看板」） |
| ④ 向后兼容：v1 字段缺失才报错、未知字段忽略 | `frontend/lib/store.js` validate/decorate（v2 新字段全部宽容读取），decorate 输出保留 v1 全部字段 | v1 status.json 双解析不报错；v1 面板字段不缺失 |

## 四、验收自查（A 机执行）

1. **语法**：`node --check` 未本地执行（本员工禁 shell），由 A 机验证。本轮 JS 改动为增量修改，已人工通读括注配对。
2. **clip 静态推演**（无 shell，按代码路径推演）：
   - `max=100`、输入 200 字符 → `t.length > max` 成立 → `t.slice(0, 99)` 得 99 字符 + `'…'` → 总长 **100**（≤100，含省略号）。
   - 输入恰好 100 字符 → 不进入截断分支，原样返回（总长 100）。
   - 输入 99 字符 → 原样返回。
   - `session_title`（max=40）同理：超长 → 39+1=40；`exporter.last_error`（max=200）→ 199+1=200。
3. **口令校验路径**（代码级）：
   - `POST /api/waker-board/config`：先 `ensureWriteToken()` 取期望值（config.json 已有合法 token 则直接读；无则生成 48 hex 并合并落盘）→ 比对 `req.headers['x-waker-board-token']` → 缺失或不严格相等 → `401 {"ok":false,"error":"unauthorized: ..."}`；相等才进入读 body / 白名单 / 写盘。
   - 写盘对象显式带 `token: expected`，不会被表单内容覆盖或清空。
   - `GET /api/waker-board/config` 回显 token（顶层 `token` + `config.token`），供向导第 ③ 步展示。
   - `GET /api/waker-board/state`、`POST /api/waker-board/refresh`、`POST /api/waker-board/verify` 未改动，维持匿名；state 响应形状未变。
4. **敏感字串自查**：对产出目录逐文件通读 + 编辑器检索六类字串——自动化触发器 id 前缀、包/令牌前缀、密钥前缀、代码托管令牌前缀、两种写法的用户目录绝对路径——**零命中**。文档内出现的本机路径仅为 `~/.dsh/waker-board/config.json` 约定路径或 `<...>` 占位符。
5. **双解析**（上轮结论保持）：v1 status.json（有 generated_at/wakers/latest.state，无新字段）→ `validate` 返回 `[]`，心跳回落 generated_at；v2 status.json → `validate` 返回 `[]`；A 机 v1 解析器读 v2 不受影响（导出器继续写 v1 字段；`latest.state` 不写 `never`，无记录写 `latest:null`）。
6. **向导**：无 config 首进 → 第 ③ 步可见口令 → 「完成并校验」带头发起 POST → 通过进看板；口令缺失（config.json 不可写）时第 ③ 步红字提示，POST 返回 401/500 并在第 ⑤ 步展示错误文案。

## 五、数据形状契约（R-8，供 A 机核对）

> 总则：`GET /api/waker-board/state` 的 `snapshot.wakers[]` 是 `store.decorate` + `joinDispatch` 之后的**平铺对象**，
> **没有 `latest` 包裹**。v1 client 读 `w.latest.xxx` 属 v1 旧形状；v2 client 直接读平铺键
> （`pick()` 中的 latest 回退仅兜底宿主旧快照，不是契约形状）。

**响应顶层**：`{ ok, error, config_error, fetched_at, snapshot }`，`snapshot` 首轮未成功取数时为 `null`。

**snapshot 顶层键**：`schemaVersion` / `generated_at` / `exporter` / `account` / `history` / `wakers`。

**exporter**：`online`(bool) / `age_s`(number\|null) / `host` / `version` / `cli` / `heartbeat_at` / `pid`(number\|null) / `last_ok_at` / `last_error`（字符串或 null）。

**account**：`credits`(number\|null) / `source`(`'official'`\|`'none'`)。

**history[] 单行**（已按 finished_at 倒序取前 10，仅 done|failed）：
`run_id` / `role` / `state`(`'done'`\|`'failed'`) / `finished_at` / `total_ms`(number\|null) / `error_summary`。

**wakers[] 单行字段清单**（平铺，24 键）：

| 键 | 类型 | 来源 | 说明 |
|---|---|---|---|
| `role` | string | v1 | 角色键（product/frontend/backend/qa） |
| `state` | string | v1 `latest.state` | 六态冻结；`latest` 缺失 → `'never'`；读入容忍 `'unknown'` |
| `display` | string | v2 计算 | 导出器离线 → `'exporter_offline'`，否则等于 `state` |
| `flags` | string[] | v2 计算 | 元素 `'need_you'`（state=waiting_human）/ `'running_long'`（running 超 30 分钟）；无则 `[]` |
| `run_status_raw` | string\|null | v1 | 原样透传 |
| `session_runtime_state` | string\|null | v1 | 原样透传 |
| `session_id` | string\|null | v1 | 原样透传 |
| `summary_note` | string\|null | v1 | 原样透传 |
| `duration_ms` | number\|null | v1 | 原样透传 |
| `started_at` | string\|null | v1 | ISO 时间 |
| `finished_at` | string\|null | v1 | ISO 时间 |
| `summary` | string\|null | v1 | clip ≤100（含省略号总长） |
| `credits` | number\|null | v1 | 原样透传 |
| `artifacts` | array\|string\|null | v1 | 原样透传 |
| `session_title` | string\|null | v2 | clip ≤40 |
| `run_id` | string\|null | v1 | 原样透传 |
| `waiting_since` | string\|null | v2 | ISO 时间（来自 `latest.waiting_since`） |
| `waiting_min` | number\|null | v2 计算 | 由 waiting_since 至当前时间的分钟取整；无 waiting_since 为 null |
| `urge_text` | string\|null | v2 计算 | 仅 `state='waiting_human'` 时非空 |
| `error_summary` | string\|null | v2 | clip ≤100 |
| `trace` | object\|null | v2 | 内部键固定 `queued_ms` / `dispatch_ms` / `exec_ms` / `total_ms`；四值全缺为 null |
| `waker_id` | string\|null | v1 | 原样透传 |
| `automation_id` | string\|null | v1 | 仅字段名；具体值不在本文档出现 |
| `dispatch` | object\|null | v1 joinDispatch | `{ at, invocation_id, session_key }`；无派单日志为 null |

**v2 新字段确切键名（R-8 点名核对项）**：

- `waiting_min`：顶层平铺键（number\|null）。
- `trace`：顶层平铺键（object\|null），内部键 `queued_ms` / `dispatch_ms` / `exec_ms` / `total_ms`。
- `need_you`：**不是独立键**，是 `flags` 数组的元素值（字符串 `'need_you'`），仅在 `state='waiting_human'` 时出现；
  前端判定为 `flags.indexOf('need_you') >= 0`。同数组另一元素值为 `'running_long'`。

**其余接口形状**：

- `GET /api/waker-board/config` → `{ path, exists, complete, error, token, token_error, config{ ...config 字段, token } }`；
- `POST /api/waker-board/config` → 成功 `{ ok:true, complete, config }`；401 `{ ok:false, error }`；400/405/500 同构 `{ ok:false, error }`；
- `POST /api/waker-board/verify` → `{ ok, errors[], sha, fetched_at }`；
- `POST /api/waker-board/refresh` → 与 state 同构（`snapshotOf`）。

## 六、未验证项（明确标注）

- **gitee 适配器未实测**（上轮遗留）：按 api.gitee.com v5 contents 文档编写，文件头有 `TODO-冒烟` 与 3 条冒烟清单（文件对象/401/子路径编码）。
- **向导 UI 未在真实宿主渲染**（上轮遗留）：React 手写 bundle，逻辑与 v1 同构（slots 注册未动）；待 A 机装载后人工走一遍。
- **口令流程未端到端实测**（本轮新增）：生成/展示/带头提交/401 均为代码级推演（见四-2/四-3），未在宿主实际渲染点击验证。
- **GET /config 匿名回显 token**（本轮新增设计取舍）：目的是同机面板向导展示；威胁模型为本机自防（防跨站伪造写与本机匿名随手写），非多用户鉴权。若评审要求 token 不随 GET 回显，需改为一次性下发机制且接口形状会变，待 A 机意见。
- **形态三档语义**（上轮遗留）：任务书未给三档定义，本包按「单机（local-file）/ 双机（github|gitee）/ 自定义」实现，只影响向导默认通道选择。
- **浏览器兼容**（上轮遗留）：clipboard API 不可用时回退 `document.execCommand('copy')`；DSH 客户端为 Electron/web，未实测禁用剪贴板的极端环境。

## 七、红线自查

- 无代码托管令牌、密钥前缀、真实凭据内容或真实凭据文件路径；config 的 `token` 为本机写接口口令（随机生成、非凭据），文档不记录任何实际值。
- 六态枚举未改：`CONTRACT_STATES = ['queued','running','waiting_human','done','failed','never']`（冻结注释在 `frontend/lib/store.js` 头部）。
- v1 字段未删；`GET /api/waker-board/state` 响应形状未改。
- 零新增 npm 依赖；未部署、未发布、未提交（git 操作由 B 机 DSH 代执行）。

## 八、交接注意

- 分支：`feat/v2-frontend`；不改 `main`。A 机从仓拉取后按 `frontend/README.md`「安装」步骤装载评审。
- 本轮分支内改动共 6 个文件：仓根 `README.md`、`frontend/lib/store.js`、`frontend/lib/index.js`、`frontend/lib/client.js`、`frontend/README.md`、`frontend/DELIVERY.md`。
- 导出器（B 机另一分支 `feat/v2-exporter`）写盘提醒：
  - 继续写 v1 字段（generated_at/wakers/latest 旧字段），`schemaVersion:2` 与 v2 字段只增不改；
  - `heartbeat_at` 每轮落盘（A 侧 90s 阈值依赖它）；
  - `latest=null` 表示无记录，不要写 `latest.state="never"`（A 机 v1 解析器会报非法）。
