# dsh-waker-board

DSH 双面包插件：B 机 Waker 派单看板。宿主半边每 30s 轮询 GitHub 私有仓 YiLaaaaan/waker-status 的 status.json
（复用 ../waker-board/lib 同一套数据层：store.js / github-source.js 的拷贝），
经 /api/waker-board/{state,refresh} 供浏览器半边（侧边栏「Waker 看板」入口，30s 自动刷新 + 手动刷新按钮）。

- 配置：沿用 D:/闲聊区/waker-board/config.json（owner/repo/tokenFile/log，可用环境变量 WAKER_BOARD_CONFIG 覆盖）
- 安装（profile 由 Electron 独占管理，CLI 会拒绝）：把 link:D:/闲聊区/dsh-waker-board 写进
  C:/Users/14773/.dsh/profiles/desktop/package.json 的 dependencies 与 dsh.profile.bundles，再在该目录跑 pnpm install，重启应用生效。
  （2026-12-10 已完成这三步中的前两步，待应用重启）
- 回滚：恢复 package.json.before-add-waker-board-20261210.bak 与 pnpm-lock 同名 .bak，pnpm install，重启
- client.js 是手写 __ModuleLoader__ bundle（无构建步骤）；改 UI 直接编辑该文件
- 数据语义与降级规则见 ../waker-board/README.md 和给B机的回执.md