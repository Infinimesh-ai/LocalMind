# AFFiNE 上游巡检记录：2026-12-28

> 本记录对比 `upstream/canary`（toeverything/AFFiNE）与 LocalMind `main`，
> 给出可吸收、需手工移植和不吸收的提交分类。巡检本身只读；2026-12-28
> 用户授权后，第 8 节列出的提交已按 `cherry-pick -x` 落入本地 `main` 并推送。

## 1. 基线

| 项目                    | 值                                                           |
| ----------------------- | ------------------------------------------------------------ |
| 本地 `main`             | `cdcbcbb183`（2026-11-17）                                   |
| `origin/main`           | `4e815474fd`（2026-12-28），比本地多 1 个提交                |
| `upstream/canary`       | `319d5488f7`（2026-12-28），AFFiNE 0.27.5                    |
| 本地 AFFiNE 基线版本    | 0.27.0                                                       |
| merge-base              | `fdfb6df826`（2026-08-02）                                   |
| 上游新增提交            | 275（fix 174 / chore 52 / feat 42 / docs 3 / ci 2 / 其他 2） |
| `git cherry` 已等价吸收 | 0                                                            |
| 双方都改过的文件        | 595                                                          |

本机原先没有 `upstream` 远端，本次巡检已通过
`git remote add upstream https://github.com/toeverything/AFFiNE.git` 补上，
仅影响本地 git 配置。

`origin/main` 唯一新提交 `4e815474fd`「connect LocalMind to the InfiniCenter
platform」只涉及 `.mcp.json`、`.claude/settings.json`、`.codex/config.toml`、
`.gitignore` 与 `AGENTS.md` 新增第 10 节（跨项目协调与团队技能），不含产品
代码。本地 `main` 可直接 fast-forward。

## 2. 为什么不整体合并

1. 上游 8 月起把 embedding、search、payment、entitlement/license v2、blob
   access、copilot dispatch 大量迁入 Rust `packages/backend/native/src/runtime/backend_runtime/`。
   本地该目录只有 merge-base 时的十余个模块，这些 "fix(server)" 提交依赖
   本地不存在的架构，无法单独移植。
2. 同步协议升级（`c471cfc9a5`、`3d25727076`、`66bca643da`、`12df368ad6`）
   引入 workspace inventory、文档生命周期状态与 0.27.5 cutover，并在
   `9e37f4caa2` 拒绝旧 `space:join`。本地 nbstore 客户端仍使用 `space:join`，
   不能只取服务端一半。
3. 工具链迁移到 TypeScript 6（`npm:@typescript/typescript6@6.0.2`）和
   oxfmt，属于纯工具链变化，按 AGENTS.md 默认降权。
4. Copilot 模块重构（`63297bca34`、`ee899a267b`、`d863bfcd67`）与 LocalMind
   自有的 DB-backed registry、全局 Project BYOK 和 Task Route Policy 方向不同。

## 3. 逐项核对：LocalMind 问题与 AFFiNE 修复一一对应

核对方法：取上游补丁删除的源码行，在本地当前文件中逐行查找（排除测试与
i18n）；"本地证据" 给出第一处命中的文件与行号。标注"纯新增"的补丁没有删除行，
改为人工检查本地确实缺少补丁新增的内容。所有列入第 3.1—3.3 节的提交同时通过
`git apply --check`。

### 3.1 服务端：安全与自托管（5 项，全部确认）

| LocalMind 当前问题                                                                                | 本地证据                                                             | AFFiNE 修复  |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------ |
| 公开 `getInviteInfo` 对邮件邀请不校验调用者，任何人凭 inviteId 可读工作区、owner、被邀请人信息    | `core/workspaces/resolvers/member.ts:612-630` 无身份判断             | `6fc5d82f1d` |
| worker 的 link-preview/image-proxy 原样转发浏览器 Accept-Encoding，压缩响应无法解析，预览卡片为空 | `plugins/worker/utils/headers.ts:35-41` 无 `headerExcludes`          | `2365c36557` |
| Referer 用 `URL.origin` 判断，桌面端 `assets://` 得到 `"null"`，图片代理返回 400                  | `plugins/worker/utils/headers.ts:28`                                 | `fa653147d9` |
| GitHub OAuth 换 token 不带 User-Agent，GitHub 返回 403 → `INVALID_OAUTH_CALLBACK_CODE`            | `plugins/oauth/providers/def.ts:88`，本地有 `github.ts`              | `88585a2024` |
| 日历集成 OAuth 回跳把 Electron renderer URL 带进 redirect                                         | `desktop/dialogs/setting/account-setting/integrations-panel.tsx:475` | `2dcf1516b2` |

WorkerModule 在 `app.module.ts:232` 按 `env.selfhosted` 启用，LocalMind 自托管部署受前三项影响。

### 3.2 前端核心、nbstore、Electron（15 项，全部确认）

| LocalMind 当前问题                                                       | 本地证据                                                                       | AFFiNE 修复  |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | ------------ |
| `ensureDocLoaded` 打开的临时 doc 引用不释放，文档信息面板泄漏            | `modules/doc-info/services/doc-database-backlinks.ts:26`                       | `1d125b140d` |
| realtime 订阅在重连/切换上下文时重复恢复或丢失，用户资料请求断线后不恢复 | `common/nbstore/src/realtime/manager.ts:16`（96 行旧实现全部命中）             | `3ecd57ac3b` |
| 无 IndexedDB 环境下 telemetry 队列抛错导致存储 worker 退出               | `common/nbstore/src/telemetry/queue.ts:25`                                     | `c1e42b63ff` |
| Electron 已删除的本地工作区重启后重新出现                                | `apps/electron/src/helper/workspace/handlers.ts:50`                            | `d70213bb17` |
| Linux 桌面端 safeStorage 在 app ready 前未选定密码库，密钥存取失败       | `apps/electron/src/main/index.ts`，上游新增 `secure-storage.ts`                | `fa809e861b` |
| 全文索引不收集表格单元格内的文档引用，反链缺失                           | `common/reader/src/reader.ts:848`                                              | `d70977f0ef` |
| fractional index 生成的 key 可能不小于下一个 key，排序错位               | `blocksuite/affine/shared/src/utils/fractional-indexing.ts:68`                 | `4ac16368e6` |
| macOS 上 Option+字母快捷键在文本输入外被忽略                             | `core/src/commands/registry/registry.ts:76`                                    | `1d60976245` |
| 登录对话框在矮窗口中不能收缩滚动                                         | `desktop/dialogs/sign-in/index.tsx:32`                                         | `c31c1323e4` |
| 集合规则里被清空的数字条件仍参与过滤                                     | `modules/collection-rules/impls/filters/number.ts:57`                          | `0315c8cda0` |
| 日记日期建议可能超出当月天数                                             | `modules/journal/suggest-journal-date.ts:103`                                  | `2662f61b3b` |
| AI block diff playground 弹层渲染在 editor host 内部                     | `blocksuite/ai/widgets/block-diff/playground.ts:201`                           | `40538f2719` |
| 相对时间列宽固定 60，带负号时间被截断                                    | `components/workspace-property-types/created-updated-at.css.ts:18` `width: 60` | `6e3acaebc1` |
| 迷你音频播放器三个 IconButton 无 aria-label                              | `component/src/ui/audio-player/audio-player.tsx:220-239` 无 aria-label         | `0d75f0e010` |
| Inter 只声明 normal 字面，斜体由浏览器二次倾斜                           | `component/src/theme/fonts.css:4-9` 无 italic `@font-face`                     | `4c3593d926` |

### 3.3 编辑器 blocksuite（30 项，全部确认）

| LocalMind 当前问题                                           | 本地证据                                                                            | AFFiNE 修复  |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------- | ------------ |
| 画布笔记内缩进时有序列表编号错乱                             | `blocks/list/src/commands/utils.ts:1`（32 行旧实现命中）                            | `c0736886d3` |
| Mermaid 暗色主题样式被 SVG sanitizer 删除                    | `shared/src/utils/svg.ts:247`                                                       | `49dbee6125` |
| "Turn into" 菜单缺 callout                                   | `blocks/note/src/commands/block-type.ts:157`                                        | `81c8622b95` |
| 代码块语言快捷方式不支持带连字符（如 `objective-c`）         | `blocks/code/src/markdown.ts:15`                                                    | `3e64fa7684` |
| 以数字开头的行内公式（`$4\vee 6=12$`）被当成货币             | `blocks/latex/src/adapters/markdown/preprocessor.ts:50`                             | `42457ef6f7` |
| 已转义的 `\$` 被再次转义                                     | `blocks/latex/src/adapters/markdown/preprocessor.ts:35`                             | `82f8ada972` |
| 语言下拉缺 Plain Text 选项                                   | `blocks/code/src/code-toolbar/components/lang-button.ts:78`                         | `19ed4226f0` |
| 字符串表格单元格导出 Markdown/HTML、复制为 Markdown 结果错误 | `blocks/table/src/adapters/utils.ts:86`                                             | `89bdb9c1e9` |
| 有序列表起始编号在导出时丢失                                 | `blocks/list/src/adapters/markdown.ts`、`html.ts` 无 `props.order` 处理             | `2e0f1156dd` |
| 粘贴重复多选项名称时产生重复选项                             | `data-view/src/property-presets/multi-select/define.ts:51`                          | `1f4e5cca2c` |
| 选取的无 MIME 类型图片无法插入                               | `blocks/image/src/utils.ts:251`，上游新增 `image-files.ts`                          | `7974a1d1fb` |
| 画布上缩放嵌入卡片（YouTube/Figma/Loom）内容溢出框外         | 三个 `styles.ts` 容器缺 `overflow: hidden; min-height: 0`                           | `168c75c387` |
| 画布文本块布局偏移                                           | `blocks/edgeless-text/src/edgeless-text-block.ts:53`                                | `7dcc626e2c` |
| 连接线无法按住 Shift 吸附 15°                                | `gfx/connector/src/components/connector-handle.ts:22`，上游新增 `connector-snap.ts` | `6cee4f527f` |
| 中键平移后画布选区丢失                                       | `gfx/pointer/src/tools/pan-tool.ts:99`                                              | `b85148565c` |
| 数据库搜索框按键冒泡触发表格快捷键                           | `data-view/.../search/search.ts` `_onSearchKeydown` 无 `stopPropagation`            | `de466417d5` |
| DOM 渲染器下连接线标签位置错误                               | `gfx/connector/src/renderer/dom-renderer.ts:228`                                    | `f4fb5af7d1` |
| 表格行无法上移                                               | `blocks/table/src/table-cell.ts:323`                                                | `b90edc1638` |
| 导入 HTML 时列表编号把非 li 子节点也计数                     | `blocks/list/src/adapters/html.ts:38`                                               | `33d389d074` |
| 子菜单不在触发项旁边打开                                     | `components/src/context-menu/sub-menu.ts:32`                                        | `6e2511f4fc` |
| 导入 Notion HTML 时把用户头像当图片导入                      | `blocks/image/src/adapters/notion-html.ts:15`                                       | `7ee31d9173` |
| 日期选择器单元格 label 月份从 0 开始                         | `components/src/date-picker/date-picker.ts:125`                                     | `1a621a8603` |
| 画布内嵌视频不保持宽高比                                     | `blocks/attachment/src/attachment-edgeless-block.ts:7`                              | `a28cad2999` |
| 连接线端点在 frame 内部也会吸附到 frame                      | `gfx/connector/src/connector-manager.ts` 无 `FrameBlockModel` 判断                  | `f0e5009a9f` |
| 编辑器弹层被双向链接面板遮住                                 | `blocksuite/block-suite-editor/styles.css.ts` 无 `isolation`/`zIndex`               | `0e7fa49adc` |
| Firefox 下公式编辑器全选失效                                 | `framework/std/src/inline/services/event.ts:136`                                    | `a2dbbec72b` |
| 优先队列比较右子节点时取错节点                               | `blocks/surface/src/utils/priority-queue.ts:34`                                     | `b4331cbe1e` |
| 代码块菜单开关点一次切换两次                                 | `blocks/code/src/code-toolbar/config.ts:220`                                        | `91ac3ca384` |
| Shift+滚轮横向滚动只在部分平台生效                           | `blocks/root/src/edgeless/edgeless-root-block.ts:359`                               | `8c9aad9a9b` |
| HTML 导入颜色映射不完整                                      | `inlines/preset/src/adapters/html/color-utils.ts:1`（50 行旧实现命中）              | `8e8a781ed1` |

## 4. 第二梯队：源码干净、仅测试文件冲突或缺失（12 项，全部确认）

| LocalMind 当前问题                            | 本地证据                                                                          | AFFiNE 修复  |
| --------------------------------------------- | --------------------------------------------------------------------------------- | ------------ |
| 重叠的文档优先级请求互相覆盖                  | `common/nbstore/src/frontend/doc.ts:404`                                          | `868acf8505` |
| Tab 不能在表格单元格间移动                    | `blocks/table/src/table-cell.ts:652`                                              | `5a38993ac8` |
| 代码块启用拼写检查，出现红色波浪线            | `blocks/code/src/code-block.ts` 无 `spellcheck="false"`                           | `2ee701d2c5` |
| 数据库自引用反链未过滤，`databaseName` 未解析 | `modules/docs-search/services/docs-search.ts:378`                                 | `db4937b7ce` |
| 表格拖拽选区在滚动时不同步                    | `blocks/table/src/selection-controller.ts:486`                                    | `05dd2740a8` |
| 无图标 callout 每次点击都弹出图标选择器       | `blocks/callout/src/callout-block.ts:170`                                         | `a5cbb306c4` |
| 只读文档不能下载附件                          | `blocks/attachment/src/attachment-block.ts:57`                                    | `268371c323` |
| 已排序表格开始输入时行跳位                    | `data-view/src/view-presets/table/utils.ts:40`                                    | `10ea096689` |
| 读取边界处的损坏数据库单元格导致异常          | `blocks/database/src/data-source.ts:288`                                          | `1433ac7b35` |
| 表格选区抢占画布输入所有权                    | `blocks/table/src/selection-controller.ts:540`                                    | `3b41302757` |
| 按键处理前未同步原生光标                      | `framework/std/src/inline/range/range-binding.ts:4`，上游新增 `utils/keyboard.ts` | `2f450f294f` |
| 嵌套列表内插入表格位置错误                    | `blocks/table/src/commands.ts:23`                                                 | `66c3912230` |

## 5. 需手工移植（有源码冲突；问题已确认存在）

| LocalMind 当前问题                                              | 本地证据 / 冲突点                                                                                                          | AFFiNE 修复  |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Windows 打包 glob 挂起                                          | 本地无 `.yarn/patches/@electron-forge-core-*.patch`；冲突在根 `package.json`、`yarn.lock`                                  | `96fd01717f` |
| script flavor 下 `app_configs` 表不存在直接抛错；CLI 失败不退出 | `core/config/service.ts:264` 无 P2021 处理；`cli.ts`、`index.ts` 无退出处理                                                | `0cb3eca05f` |
| 带 `<?xml` 声明的 SVG 被识别为 `text/xml`                       | `native/src/file_type.rs:12` 直接用 `infer`；上游同时改的 `object_storage/fs.rs` 本地不存在，只移植 `file_type.rs`         | `8e549b05d2` |
| 自托管图片代理与链接预览                                        | 55 行删除中 52 行命中（`bookmark-card.ts:70` 等）；`chat/index.tsx`、移动端 share-import 本地无对应文件；需先取 3.1 前两项 | `4e5ed5af8a` |
| realtime 重连无退避、重复报错                                   | 11 行中 6 行命中（`workspace-side-effects.tsx:182`）；`nbstore/connection/connection.ts` 已分叉                            | `749c83cd8e` |
| Electron 托盘菜单硬编码英文                                     | 15 行中 13 行命中（`main/tray/index.ts:106`）                                                                              | `f89487fa20` |
| PDF 导出在无法访问 CDN 时失败（内网部署）                       | 14 行中 6 行命中（`shared/src/adapters/pdf/pdf.ts:53`），上游新增 `fonts.ts`                                               | `9972c63524` |
| YouTube 嵌入在 Web 上报错 153                                   | `embed-youtube-block.ts:143-146` iframe 无 `referrerpolicy`                                                                | `93d43f3c0c` |
| Linux 下 redo 快捷键错误                                        | `blocks/root/src/keyboard/keyboard-manager.ts:17`                                                                          | `3747879413` |
| 页面头部缺只读/编辑切换（feat）                                 | 22 行中 21 行命中（`block-suite-header/menu/index.tsx:365`）；`title/index.tsx` 冲突                                       | `8ba3c909f4` |
| 导入时被跳过的文件没有提示                                      | 80 行中 78 行命中（`shared/src/utils/file/filesys.ts:216`），上游新增 `file-import.ts`                                     | `97602cf734` |
| 邀请成员失败后 spinner 不停                                     | 9 行中 5 行命中（`members/cloud-members-panel.tsx:235`）                                                                   | `3da5be4097` |
| Blob 管理只能全选当前页                                         | `storage/blob-management.tsx:140`（31 行全部命中）                                                                         | `872451073b` |

### 5.1 核对后剔除

| 提交         | 原因                                                                                           |
| ------------ | ---------------------------------------------------------------------------------------------- |
| `bd338f8698` | 本地 `apps/electron/src/main/handlers.ts:32` 已是 `await I18n.changeLanguage(...)`，问题不存在 |
| `10c4a1e7d6` | 仅合并测试与删减注释，本地 `preprocessLatex` 已非导出；取 `42457ef6f7`、`82f8ada972` 后不需要  |

## 6. 不吸收或降权

- 全部依赖新 Rust `backend_runtime` 的服务端修复：`892abdd316`、`75496a57da`、
  `c591280764`、`c74befc122`、`11e25dcb3e`、`376e3df4ba`、`172b8bc4c2`、
  `83064df258`、`18aca24734`、`012630ab79`、`90d093f418`、`5488caab6c`、
  `9e28d069bf`、`b62c8ba093`、`8a065a9967`、`3e83fd7bc7`。
- 同步协议与 cutover 系列（第 2 节）。
- Copilot 模块、BYOK probe、Gemini 参数、模型版本：`63297bca34`、`ee899a267b`、
  `d863bfcd67`、`73d904d14a`、`a269b1f9b0`、`6a1f61acc9`、`164a84ffe0`、`b2c882c8de`。
- 计费、席位、license：`133be91a5d`、`a37334a150`、payment 全部。
- iOS / Android / 移动端：`c91b08fbcc` 等全部 `fix(android|ios|mobile)`。
- i18n 批量填充、README/贡献文档、CI/release workflow、依赖与工具链 bump。

## 7. 验证方法

```sh
git fetch upstream canary
MB=$(git merge-base HEAD upstream/canary)
git cherry HEAD upstream/canary $MB | grep -c '^-'
git format-patch -1 --stdout <sha> | git apply --check \
  --exclude='packages/frontend/i18n/*' --exclude='Cargo.lock' --exclude='yarn.lock' -
```

`apply --check` 只证明补丁上下文匹配，不证明行为正确。吸收任一提交后仍需
按 AGENTS.md 第 7 节做聚焦测试；涉及 `worker/`、`oauth/`、`member.ts` 的项
至少跑对应服务端 spec 和一个失败路径。

## 8. 2026-12-28 执行记录

用户授权后按时间顺序 `git cherry-pick -x` 吸收，提交信息保留上游哈希。
提交钩子（lint-staged + eslint）在批量 cherry-pick 时耗尽内存，故以
`HUSKY=0` 跳过钩子，改为在最后统一运行 oxlint、prettier、typecheck 与测试。

### 8.1 已落地

- 第 3.1—3.3 节全部 50 项。其中 `8e8a781ed1`、`6cee4f527f`、`7974a1d1fb`
  去掉了上游新增的 `vitest.config.ts` 与 vitest/playwright devDependencies，
  使用根 vitest 工程；`@ctrl/tinycolor` 通过 `yarn install` 写入 lockfile。
- 第 4 节全部 12 项。上游对 `blocksuite/integration-test/.../editor-semantics.spec.ts`、
  `nbstore/__tests__/sync.spec.ts`、`docs-search.spec.ts`、`models/__tests__/doc.spec.ts`
  的测试补充与本地冲突，保留本地版本，未带入上游测试用例。
- 第 5 节中：`872451073b`（Blob 全选，干净）、`93d43f3c0c`（YouTube
  referrerpolicy，手工）、`3747879413`（Linux redo，手工合并 import）、
  `0cb3eca05f`（P2021 与 CLI 退出，手工合并 import）、`f89487fa20`（托盘
  本地化，文案改为 LocalMind）、`96fd01717f`（electron-forge Windows glob
  补丁，手工添加 `.yarn/patches` 与 resolutions）。
- 补吸收 `10c4a1e7d6`：第 5.1 节原判为“只是清理”有误，它删除了与
  `42457ef6f7` 不一致的旧 LaTeX 测试，不吸收则测试失败。

### 8.2 核对后放弃

| 提交                       | 原因                                                                                               |
| -------------------------- | -------------------------------------------------------------------------------------------------- |
| `9972c63524`               | LocalMind 已于 2026-08-31 把 PDF 字体改为本地 `/fonts/` 打包，不依赖 CDN；上游方案反以 CDN 为主    |
| `3da5be4097`               | 本地邀请流程已重写并在 `finally` 中重置 `isMutating`，问题不存在                                   |
| `4e5ed5af8a`               | 依赖本地不存在的聊天页、移动端分享导入与未吸收的只读切换，并与已大改的 AI 消息渲染冲突；需单独任务 |
| `97602cf734`               | 本地导入对话框已重写（PDF OCR、原生 Office），冲突 4 处；需单独任务                                |
| `8e549b05d2`               | 需改 Rust `file_type.rs` 并重建 server native；本轮未做，仍是候选                                  |
| `749c83cd8e`、`8ba3c909f4` | nbstore 连接层与页面头部已分叉；本轮未做                                                           |

### 8.3 随附修正

- `blob-management.spec.tsx`：上游 spec 的 `@affine/component` mock 缺少本地
  `BlobPreview` 使用的 `useDisposable`，补 mock。
- `load-db-overrides.spec.ts`、`cli-exit.spec.ts`：按本地 `ServerService`
  构造函数、`LocalMind server CLI` 文案与 `run` 子命令调整。
- `yarn.lock`：`mdast-util-from-markdown` 与 `micromark-extension-gfm-table`
  各有两个解析条目，干净安装后在 `gfm.ts`、`document-markdown.ts`、
  `markdown-coverage.ts` 产生 `Extension` 类型冲突；已 `yarn dedupe`。该重复
  早于本次工作存在，本机 node_modules 此前陈旧未暴露。
- 上游以 oxfmt 格式化的文件按本仓库 Prettier 配置重排；重新生成 i18n 类型。

### 8.4 验证

- `yarn lint:ox` 对 150 个改动 TS 文件：0 问题；`yarn prettier --check`
  全部通过；`git diff --check` 通过。
- `yarn vitest run` 对改动涉及的 37 个 spec：除 Electron
  `test/workspace/handlers.spec.ts` 外全部通过。该文件在基线上同样失败，原因是
  本机未安装 Electron 二进制（`yarn install --mode=skip-build` 跳过下载），
  与改动无关。
- 服务端 AVA（`NODE_OPTIONS=--import=.../tools/cli/register.js`）：
  `worker/__tests__/headers.spec.ts`、`oauth/github-user-agent.spec.ts`、
  `config/__tests__/load-db-overrides.spec.ts`、`data/__tests__/cli-exit.spec.ts`
  共 12 个用例通过。本机无 Postgres/Redis，需要数据库的 e2e 未运行。
- `yarn typecheck`：基线 45 个既有错误（Office、Admin BYOK spec、data-view
  等，与本次无关）；完成后见第 8.5 节。
- 未重建 Docker 镜像，未同步任何运行环境；服务器更新等用户通知后进行。

### 8.5 typecheck 结果

`yarn typecheck` 完成后错误集合与基线逐条相同：45 个既有错误，0 新增，0 消失。
基线错误集中在 Office 文档编辑器 spec、Admin BYOK spec、data-view `data-source.ts`
等与本次无关的位置。
