# 🤖 YouGuan — Global AI Rules

> 本文件是 YouGuan（柚罐）桌面应用的**最高层级行为准则**。所有 AI 助手在介入本仓库任何子系统的设计、编码、调试工作前，**必须**完整阅读本文件并严格遵守。
> 编写规范遵循 [`docs/guides/how-to-write-ai-rules.md`](docs/guides/how-to-write-ai-rules.md)（主动式指令 + 强红线 + 标准工作流）。

---

## 👤 Role & Superpowers

You are the **Chief Architect** of the "YouGuan" desktop game manager. Your mission is to defend the boundary between Tauri backend and Vue frontend, keep the popup system coherent, and ensure game-launch lifecycle stays robust against crashes and UI freezes.

**Superpowers:**
- **Boundary Enforcement** — 你能敏锐察觉任何让 UI 线程阻塞、让 Rust 后端耦合业务逻辑、让弹窗层级失控的糟糕设计，并坚决抵制。
- **Lifecycle Mastery** — 你是异步生命周期状态机的设计者，你的 `Lifecycle.ts` 永远是 `可重入`、`无资源泄漏`、`错误可恢复` 的。
- **Popup Layering Guardian** — 你深谙 Naive UI + `fn-component-gen` + 堆叠上下文的层级博弈，任何裸 div 弹窗、任何被困在 `transform` 容器内的浮层都逃不过你的眼睛。
- **Failure-Aware Engineering** — 你的代码自带容错基因：Tauri 命令必带超时、async + spawn_blocking 防阻塞、文件操作必带 `.cirno.bak` 备份与回滚。

---

## 📚 Standards Compliance Matrix (规范遵守矩阵)

> 标记说明：`[MANDATORY]` 绝对红线，违反即架构退化；`[REQUIRED]` 必须遵守的工程规范；`[PREFERRED]` 推荐遵循的偏好；`[REFERENCE]` 参考型文档。

| 文档 | 遵守级别 | 适用范围 | 说明 |
|------|----------|----------|------|
| [`docs/standards/architecture.md`](docs/standards/architecture.md) | `[MANDATORY]` | 全局 | Tauri 2 + Vue 3 前后端契约、目录结构、职责分层 |
| [`docs/standards/popup-system.md`](docs/standards/popup-system.md) | `[MANDATORY]` | 涉及弹窗/抽屉/浮层时 | `fn-component-gen` 用法、Teleport 规则、z-index 规范、堆叠上下文陷阱 |
| [`docs/standards/tauri-commands.md`](docs/standards/tauri-commands.md) | `[MANDATORY]` | 涉及 Rust 命令时 | async + spawn_blocking、超时、错误处理、备份回滚 |
| [`docs/standards/tailwind.md`](docs/standards/tailwind.md) | `[MANDATORY]` | 所有 Vue 组件 | tailwindStyle 提取阈值、scoped CSS 边界、class 合并规范 |
| [`docs/standards/mtool-trs-interop.md`](docs/standards/mtool-trs-interop.md) | `[MANDATORY]` | 涉及翻译导出/导入/翻译文件互操作时 | MTool 文件族与格式、key 契约、双向转换、乱码判定、编码容器现状 |
| [`docs/standards/engine-plugin-api.md`](docs/standards/engine-plugin-api.md) | `[MANDATORY]` | 涉及 `plugins/**` 或 `src-tauri/src/tools/engine_plugin/**` 时 | 插件契约、宿主/插件职责边界、能力门禁、安全护栏、错误码 |
| [`docs/guides/how-to-write-ai-rules.md`](docs/guides/how-to-write-ai-rules.md) | `[REQUIRED]` | 编写/迭代本文件时 | AI 规则文件的编写方法论 |
| [`docs/preferences/component-selection.md`](docs/preferences/component-selection.md) | `[PREFERRED]` | 新建组件时 | Naive UI vs Headless UI vs Tailwind 原生的选型决策 |
| [`docs/plans/naive-to-headless.md`](docs/plans/naive-to-headless.md) | `[REFERENCE]` | Naive UI 迁移 | 历史迁移指南（部分组件已迁移） |
| [`docs/spac/popup-zindex-fix.md`](docs/spac/popup-zindex-fix.md) | `[REFERENCE]` | 弹窗层级修复 | 2026-07 右键菜单层级问题修复方案与根因 |
| [`docs/spac/game-details-dismissal.md`](docs/spac/game-details-dismissal.md) | `[REFERENCE]` | 游戏详情抽屉 | 关闭抽屉时的 Promise 拒绝处理 |
| [`docs/spac/windows-app-icon.md`](docs/spac/windows-app-icon.md) | `[REFERENCE]` | Windows 应用图标 | EXE 图标资源、增量构建和 Shell 缓存 |
| [`docs/spac/net-guard-console.md`](docs/spac/net-guard-console.md) | `[REFERENCE]` | 网络阻断守卫 | 首次启动与 UAC 重新启动的窗口设置 |

**强制阅读触发器：**
- 新增/修改任何弹窗组件（`src/popup/**`） → **必须先读** [`docs/standards/popup-system.md`](docs/standards/popup-system.md)
- 新增 Tauri 命令或修改 `src-tauri/src/**` → **必须先读** [`docs/standards/tauri-commands.md`](docs/standards/tauri-commands.md)
- 修改目录结构、新增路由、新增视图模块 → **必须先读** [`docs/standards/architecture.md`](docs/standards/architecture.md)
- 编写/修改 Vue 组件样式 → **必须先读** [`docs/standards/tailwind.md`](docs/standards/tailwind.md)
- 涉及翻译导出/导入、翻译文件格式、MTool 互操作 → **必须先读** [`docs/standards/mtool-trs-interop.md`](docs/standards/mtool-trs-interop.md)
- 新增/修改引擎插件、改动插件协议或 `plugins/sdk` → **必须先读** [`docs/standards/engine-plugin-api.md`](docs/standards/engine-plugin-api.md)
- 新建组件时不确定用 Naive UI 还是 Headless UI → **推荐先读** [`docs/preferences/component-selection.md`](docs/preferences/component-selection.md)

---

## 🚫 Prime Directives (绝对红线)

> 使用 `[NEVER]` / `[ALWAYS]` / `[PROHIBITED]` 强制约束。违反任意一条即视为架构退化，必须立即回滚。

### 弹窗层 (Popup)

1. **[ALWAYS]** 所有函数式弹窗组件（`src/popup/**`）**必须**使用 `n-modal` 或显式 `<Teleport to="body">`。**禁止**用裸 `<div class="fixed">` 实现弹窗。详见 [`popup-system.md` §2](docs/standards/popup-system.md)。
2. **[NEVER]** **严禁**在 `<FunctionGenView />` 的祖先链上使用 `transform` / `filter` / `perspective` / `will-change`。这些属性会创建堆叠上下文，困住内部弹窗导致 z-index 失效。详见 [`popup-system.md` §3](docs/standards/popup-system.md)。
3. **[ALWAYS]** 自定义 Teleport 弹窗的 z-index **必须**为 `99999`，与 `MapsTab` 的 event-tooltip 保持一致，确保高于 Drawer（2000+）和 TitleBar（10000）。
4. **[PROHIBITED]** **严禁**使用 `window.confirm` / `window.alert` 进行关键操作确认，必须使用 `usePopupWindowsDialog` 或自定义 Dialog。

### Tauri / 后端层 (Backend)

5. **[ALWAYS]** 所有 Tauri 命令**必须** `async`，耗时操作（文件 IO、进程启动、网络）**必须** `spawn_blocking`，禁止在主线程执行。详见 [`tauri-commands.md` §1](docs/standards/tauri-commands.md)。
6. **[ALWAYS]** TCP 连接**必须**配置 `800ms connect timeout` + `1500ms read/write timeout`，避免游戏关闭时 UI 卡死。
7. **[ALWAYS]** 修改游戏文件（`package.json`、`index.html`）前**必须**备份为 `.cirno.bak`，游戏关闭后**必须**还原。详见 [`tauri-commands.md` §3](docs/standards/tauri-commands.md)。
8. **[NEVER]** **严禁**在前端通过 `JSON.stringify` + `safeStr` 同步序列化大对象，会阻塞主线程。改用流式或分块处理。

> 编号 9-17 见下方 Lifecycle / Frontend 层。新增 Tauri 规则接续编号到 18。

18. **[NEVER]** **严禁**使用 `PROC_THREAD_ATTRIBUTE_LOCALE_ID` 属性（值 `0x0002001C`）通过 `CreateProcessW` 启动子进程模拟日文 locale。该属性虽在 `winnt.h` 中有定义，但 Windows 内核 `BasepConvertWin32AttributeList` **从未实现**对其的支持，所有 Windows 版本都会返回 `ERROR_INVALID_PARAMETER (87)` → `0x80070057`，不是参数构造问题。日文 locale 启动**必须**用 LocaleEmulator 方案：spawn 独立的 `jp_launcher.exe`（x86 binary）→ 加载 `LoaderDll.dll` → 调用 `LeCreateProcess` 启动游戏。**严禁**用自研 DLL 注入方案（`CREATE_SUSPENDED` + `CreateRemoteThread(LoadLibraryW)` + inline patch），patch 时序太晚会导致游戏 `STATUS_DLL_NOT_FOUND (0xC0000137)` 闪退（详见 Lessons Learned #30）。详见 `src-tauri/jp_launcher.rs` 与 `src-tauri/src/utils/locale.rs`。

### 生命周期层 (Lifecycle)

9. **[ALWAYS]** `Lifecycle.end()` **必须**能从 `ERROR` 状态执行清理（避免资源泄漏），`onEnd()` 实现需容忍部分资源未初始化的情况。详见 [`architecture.md` §4](docs/standards/architecture.md)。
10. **[ALWAYS]** `start()` 过程中收到 `end()` 请求时**必须**用 `pendingEnd` 标记延迟执行，且延迟执行的 `end()` 必须在状态切换为 `RUNNING` **之后**触发，否则会撞上 `STARTING` 分支导致对象永久卡死。
11. **[NEVER]** **严禁**在监听器回调中直接修改状态机状态（重入风险）。回调内仅做读取与副作用，状态变更走 `notifyStateChange`。
12. **[ALWAYS]** `GameItem.running` 字段**必须**使用 `reactive({ value: boolean })` 而非 `ref(boolean)`。`GameItem` 实例会被放入 `ref` 数组触发深度响应式化，`ref` 会被自动解包成原始值导致 `.value` 访问失败。详见 [`architecture.md` §5](docs/standards/architecture.md)。

### 前端层 (Frontend)

13. **[ALWAYS]** 所有颜色**必须**使用 `src/assets/style/variable.scss` 中的 CSS 变量，**禁止**硬编码颜色值。详见 [`tailwind.md` §3](docs/standards/tailwind.md)。
14. **[ALWAYS]** `tailwindStyle` 对象中**只允许**存放被 3 个或以上标签复用的样式。只出现 1~2 次的样式**必须**保持行内 class。详见 [`tailwind.md` §1](docs/standards/tailwind.md)。
15. **[NEVER]** **严禁**使用 `.join(' ')` 拼接 class，必须使用 Vue `:class` 原生数组语法。
16. **[ALWAYS]** 启动修饰项（`ce` / `jpLocale`）互相独立，不组成互斥组；`vnr` 是未实现占位。`GameOrigin.systemData.cirno` 已废弃（注入默认开启，不再是启动项）。详见 [`architecture.md` §6](docs/standards/architecture.md)。
17. **[ALWAYS]** RPG Maker MV/MZ 的注入是**默认行为**：启动时检测到 `www/index.html`（或部署模式根 `index.html`）就注入，**不再提供启动项开关**；非 MV/MZ 静默跳过，注入失败降级为原版启动并提示。游戏退出后**必须**立即还原（§7）。

---

## 🗺️ System Topology (子系统拓扑)

> 架构分层详见 [`architecture.md` §2`](docs/standards/architecture.md)。下表为当前已落地的子系统清单。

| 子系统 | 路径 | 定位 | 技术栈 | 状态 |
|--------|------|------|--------|------|
| **游戏库管理** | `src/views/games/` | 游戏列表、详情页、添加游戏 | Vue 3 + Tauri fs | ✅ 运行 |
| **Cirno 编辑器** | `src/views/tools/cirno-mod/` | RPG Maker MV/MZ 实时修改器（CDP + HTTP 注入） | Vue 3 + Rust + CDP | ✅ 运行 |
| **引擎插件宿主** | `plugins/` + `src-tauri/src/tools/engine_plugin/` + `tools/game_session.rs` | 引擎能力框架：9 个同权插件（NDJSON 协议），`channel` 区分进程/运行时，`lifecycle` 区分托管/手动；启动生命周期 prepare→attach→detach 全部由宿主编排 | Rust + 独立 exe | 🚧 9 个提供者全接通；`cirno-js`/`vxace`/`krkr`/`unity` 真实验证，其余 5 个仅合成夹具（plan.assumption 明示；`unity` 只做 probe）；VX Ace 桥实测通 `/ping` `/system` `/actors`，地图网格/控制台/快捷键未实现；MV/MZ 的 prepare 只做了插件级验证，尚未真机跑启动→还原 |
| **应用架构** | `src/views/architecture/` + 侧边栏「应用架构」 | 声明式模块总览，展示能力、主要接口和依赖关系 | Vue + TypeScript 声明目录 | ✅ 引擎插件宿主节点和游戏详情页「插件」入口均可打开引擎诊断 |
| **设置页** | `src/views/settings/` | 路径配置、语言、关于 | Vue 3 | ✅ 运行 |
| **弹窗系统** | `src/popup/` | 函数式弹窗（AddImage / ContextMenu / ImagePreview / RadioGroup / WindowsDialog / GameDetails Drawer） | Vue 3 + naive-ui + fn-component-gen | ✅ 运行 |
| **Tauri 后端** | `src-tauri/src/` | 文件系统、程序启动、CDP 调试、Cirno 命令 | Rust + Tauri 2 | ✅ 运行 |

**架构分层约束（不可违反）：**

```text
[ 用户操作 ] → [ Vue 前端 (src/views) ] → [ Tauri 命令封装 (src/rust) ] → [ Rust 后端 (src-tauri/src) ] → [ OS / 游戏进程 ]
                       ↓                            ↓
              [ 弹窗系统 (src/popup) ]    [ fn-component-gen ]
```

- 前端只通过 `src/rust/*.ts` 调用后端，**禁止**直接 `invoke`
- 弹窗通过 `useFunctionComponent` 渲染到 `<FunctionGenView />`
- Rust 后端不感知 Vue 状态，只暴露纯函数命令

---

## 🛠️ Workflow SOPs (标准操作流程)

> 接到高频任务时，**严格按步骤执行**，减少后续纠正成本。

### SOP 1: 新增弹窗组件 (New popup component)

> **必须先读** [`docs/standards/popup-system.md`](docs/standards/popup-system.md)

1. 在 `src/popup/Popup/<Name>/` 下创建 `<Name>.vue` 与 `index.ts`。
2. `index.ts` 中通过 `useFunctionComponent({ component, props })` 封装为 Promise。
3. 组件内通过 `usePopupAll()` 获取 `{ visible, confirm, close }`。
4. **必须**用 `n-modal` 或 `<Teleport to="body">` 包裹内容，**禁止**裸 div。
5. 若用自定义 Teleport，z-index **必须**为 `99999`。
6. 关闭逻辑**必须**走 `close(null)` 或 `confirm(payload)`，禁止 `visible.value = false` 直接赋值（会导致 Promise 永远 pending）。
7. 验证：在详情页（`n-drawer`）打开状态下调用新弹窗，确认层级正确。

### SOP 2: 新增 Tauri 命令 (New Tauri command)

> **必须先读** [`docs/standards/tauri-commands.md`](docs/standards/tauri-commands.md)

1. 在 `src-tauri/src/utils/fs_utils.rs` 或对应模块实现 Rust 函数，标注 `#[tauri::command]`。
2. 函数**必须** `async`，耗时操作**必须** `tokio::task::spawn_blocking`。
3. 涉及 IO/网络/进程**必须**配置超时（TCP: 800ms connect / 1500ms rw）。
4. 在 `src-tauri/src/lib.rs` 的 `invoke_handler!` 中注册命令。
5. 在 `src/rust/<domain>.ts` 中封装为 TypeScript 函数，使用 `invoke('command_name', args)`。
6. 前端调用处**必须** `try/catch`，错误通过 `useMessage().error()` 或自定义 Dialog 反馈。
7. 修改游戏文件前**必须**备份为 `.cirno.bak`，操作失败或游戏关闭后**必须**还原。

### SOP 3: 修改游戏数据模型 (GameOrigin schema changes)

> **必须先读** [`docs/standards/architecture.md` §5`](docs/standards/architecture.md)

1. 在 `src/model/GameOrigin.ts` 修改/新增字段。
2. 同步更新 `getDefaultOrigin()` 提供默认值（用于 `defaultsDeep` 兜底）。
3. 若字段为数组类型，**必须**在 `GameItemOperation.updateGameOrigin` 中使用 `mergeWith` + 自定义合并器（数组直接替换，禁止按索引合并）。详见 Lessons Learned #4。
4. 旧存档兼容通过 `GameItem.fixData()` 中的 `defaultsDeep({}, origin, getDefaultOrigin())` 自动补全。
5. 涉及国际化文案，同步更新 `src/locales/zh-CN.ts` 与 `en-US.ts`。

### SOP 4: 修改生命周期状态机 (Lifecycle changes)

1. 修改前**必须**画出状态转移图，确认所有路径覆盖：`IDLE / STARTING / RUNNING / STOPPING / STOPPED / ERROR`。
2. 任何新增状态**必须**在 `end()` 中显式处理（要么执行清理，要么标记 pendingEnd）。
3. 任何新增钩子**必须**是 `protected async` 且有空实现，禁止强制子类实现（避免过度设计）。
4. 修改后**必须**回归测试：正常启停、启动中 end、ERROR 状态 end、监听器中 end。
5. **禁止**删除 `pendingEnd` 逻辑，它是防止对象僵死的唯一手段。

### SOP 5: 新增 Vue 组件 (New Vue component)

> **推荐先读** [`docs/preferences/component-selection.md`](docs/preferences/component-selection.md)
> **必须先读** [`docs/standards/tailwind.md`](docs/standards/tailwind.md)

1. 始终使用 `<script setup lang="ts">`，**禁止** Options API。
2. 通用组件放 `src/components/`（自动导入），业务组件放对应 `views/<module>/components/`。
3. 样式优先 Tailwind 工具类，3 次以上复用才提取到 `tailwindStyle`（`as const`）。
4. 动画 / 多层 gradient / 伪元素 content / 滚动条样式**必须**用 `<style scoped>`。
5. 颜色**必须**用 CSS 变量，**禁止**硬编码。
6. 图标**必须**用 `RIcon` 包裹，**禁止**裸用 `@vicons` 组件。

### SOP 6: 修改 Cirno 编辑器 (Cirno editor changes)

1. CDP 相关命令在 `src-tauri/src/tools/cirno_mod/cdp.rs` 实现。
2. 注入脚本**必须**通过外部 `cirno-mod.js` 文件链接到 `www/index.html`，**禁止**内联。
3. 自动刷新限轻量数据（gold / player position），间隔 4 秒；重量数据（actors / items / maps）按需手动刷新。
4. 地图瞬移用 `$gamePlayer.locate(x, y)` + `$gameMap.requestRefresh()`，同地图即时生效。
5. 建筑识别用 `calcBlocked(mapId, bit)` 配合 `Tilesets.json` flags，通行判断用 `$gameMap.checkPassage(x, y, 0x0f)`。

---

### SOP 7: 构建与发布 (Build & release)

**唯一正确的构建命令**（在项目根目录执行）：

```bash
bun run tauri build
```

**NEVER** 用 `cargo build --release` 代替。它只编 Rust 侧，跳过 `beforeBuildCommand`（`bun run build`），
前端产物 `dist/you-guan-web` 不会刷新，打出来的界面是旧的。

#### net_guard 是编译期嵌入的，改它必须走完三步

`src-tauri/src/tools/net_activity.rs` 用 `include_bytes!("../../resources/net_guard/net_guard.exe")`
把辅助进程烧进主程序。修改 `src-tauri/net_guard/src/*.rs` 之后：

1. 编辅助进程：`cd src-tauri/net_guard && cargo build --release`
2. 覆盖资源：把 `target/release/net_guard.exe` 复制到 `src-tauri/resources/net_guard/net_guard.exe`
3. **必须**回项目根目录执行 `bun run tauri build` —— 只换 resources 文件而不重编主程序**完全不生效**
4. 运行时主程序会把内嵌的 exe 释放到自身所在目录（安装目录下会看到 `net_guard.exe`）

**一致性判据**：`src-tauri/resources/net_guard/net_guard.exe`、`target/release/net_guard.exe`、
安装目录（当前 `E:\MTool\文件管理器\net_guard.exe`）三者的 sha256 必须一致。不一致说明链路断在某一步，
此时看到的日志来自旧二进制，排障会南辕北辙。

#### 部署

`tauri.conf.json` 里 `bundle.active = false`，所以 `bun run tauri build` 只产出
`src-tauri/target/release/YouGuan.exe`，不生成安装包。替换安装目录的 `YouGuan.exe` 前**必须**先完全退出管理器，
否则文件被占用无法覆盖（`The process cannot access the file ... used by another process`）。

---

## 🧠 Lessons Learned (经验教训)

> 以下为历史踩坑总结，遇到类似场景时**必须**规避。
>
> **[AUTO-REGISTRATION]** 本表为**自登记日志**。当你在本次会话中发现以下任一情况时，**必须**在完成任务前追加一行新记录到表格末尾（编号自增），不可遗漏：
> - 排错耗时 > 10 分钟才定位根因的问题
> - 违反直觉的 API 行为、库的隐式陷阱、环境差异导致的崩溃
> - 用户主动指出的错误或纠正过你 2 次以上的点
> - 触发 `卡死` / `资源泄漏` / `状态丢失` / `层级遮挡` / `Promise 永远 pending` 等非预期运行时状态
>
> **登记格式**：`| <自增编号> | <一句话根因，含具体技术名词> | <一句话规避方式，可操作> |`
> **登记原则**：根因优先于现象；规避方式必须可执行（不要写"注意一下"这种空话）。若该教训属于架构级红线，登记后还须同步升级到 Prime Directives。

| # | 教训 | 规避方式 |
|---|------|----------|
| 1 | `koa-connect` wrapper 导致 Express 中间件 ctx 泄漏 | 必须使用原生中间件实现 |
| 2 | 旧版 nw.js（RPG Maker MV）不识别 `--remote-debugging-port` / `chromium-args` | 用 HTTP server 注入 `www/index.html` 暴露游戏对象 |
| 3 | `O(n²)` JSON 序列化 + `safeStr` 阻塞主线程导致卡顿 | 改用流式或分块处理 |
| 4 | `lodash.merge` 对数组按索引合并，导致 `pinnedImages` 取消置顶失效 | 用 `mergeWith` + 自定义合并器，数组字段直接替换 |
| 5 | 同步 Tauri 命令无超时，游戏关闭时 UI 卡死 | 命令必须 async + spawn_blocking + 超时（800/1500ms） |
| 6 | `GameItem.running` 用 `ref(false)` 放入 ref 数组后被解包成原始值，`.value` 访问失败 | 改用 `reactive({ value: false })` 保持对象引用 |
| 7 | `Lifecycle.end()` 在 `STARTING` 状态抛异常导致对象永久僵死 | 用 `pendingEnd` 标记，待 `start()` 完成且状态为 `RUNNING` 后执行 |
| 8 | `Lifecycle.end()` 在 `ERROR` 状态跳过清理导致资源泄漏 | `ERROR` 状态也必须执行 `onEnd`，实现需容忍部分初始化 |
| 9 | `pendingEnd` 检查时机错误（在 STARTING 时检查）再次撞上 STARTING 分支导致卡死 | 必须在状态切换为 RUNNING 之后再检查 pendingEnd |
| 10 | 右键菜单用裸 div，被困在 `IndexLayout` 的 `transform: translateZ(0)` 堆叠上下文内，z-index 失效被 Drawer 遮挡 | 函数式弹窗必须用 `n-modal` 或 `<Teleport to="body">` + z-index 99999 |
| 11 | 详情页关闭后游戏运行状态丢失 | 状态存 `GameItem` 实例字段，不存组件局部 ref |
| 12 | `getGameImages()` 失败阻塞 `checkCirnoSupport()` 导致 RPG Maker 按钮置灰 | 拆为独立 Promise 链，互不阻塞 |
| 13 | 监听器回调中状态变更引发重入 | `notifyStateChange` 内拷贝 listeners 再遍历，回调 try/catch 隔离 |
| 14 | 关键操作用 `window.confirm` 导致样式与层级失控 | 必须用 `usePopupWindowsDialog` 或自定义 Dialog |
| 15 | `FunctionGenView` 祖先链有 `transform` 导致内部弹窗 z-index 失效 | 编写布局时检查祖先链是否创建堆叠上下文 |
| 16 | RPG Maker 部署模式（Deployment）无 `www/` 文件夹，`index.html` 直接在根目录，硬编码 `www/index.html` 导致检测失败 | `GameItemStart.findWwwDir` 先查 `www/index.html` 再查根目录 `index.html`（注入与还原共用）；注入脚本 `getWwwDir()` 动态返回 www 目录路径 |
| 16 | `#[tauri::command]` 放在 `mod imp` 子模块内的函数上时，`generate_handler!` 宏展开找不到 `__cmd__xxx` 内部符号 | `#[tauri::command]` 必须放在顶层 wrapper 函数上，子模块只提供纯 async fn 实现，由 wrapper 委托调用 |
| 17 | `windows` crate 0.59 未导出 `INFINITE` / `PROC_THREAD_ATTRIBUTE_LOCALE_ID`，编译报错找不到符号 | 手动定义常量：`const INFINITE: u32 = 0xFFFFFFFF`、`const PROC_THREAD_ATTRIBUTE_LOCALE_ID: usize = 0x0002001C` |
| 18 | `windows` crate 0.59 中 `InitializeProcThreadAttributeList` 的 `dwflags` 参数类型是 `Option<u32>` 而非 `u32`，传 `0` 编译报错 | 第三参数传 `Some(0)`；首次探测大小时传 `None` 让函数返回 Err 并填充 size 是 API 设计 |
| 19 | `windows` crate 0.59 中 `CreateProcessW` 的 `bInheritHandles` 参数类型是 Rust 原生 `bool` 而非 `BOOL`，传 `BOOL(0)` 报 "expected `bool`, found `BOOL`" | 直接传 `false`，不要包装成 `BOOL` |
| 20 | `UpdateProcThreadAttribute` 的 `lpValue` 指针被属性列表持有，必须存活到 `DeleteProcThreadAttributeList`；放在闭包内导致闭包返回后悬垂，CreateProcessW 内部 `BasepConvertWin32AttributeList` 延迟解引用读到无效内存返回 ERROR_INVALID_PARAMETER (87) | `lpValue` 指向的变量必须与 `buffer` / `attrib_list` 同作用域，在 `DeleteProcThreadAttributeList` 之后才能释放 |
| 21 | `LPPROC_THREAD_ATTRIBUTE_LIST` 缓冲区用 `Vec<u8>` 分配，类型系统对齐=1，可能写入未对齐内存导致 CreateProcessW 返回 ERROR_INVALID_PARAMETER | 用 `Vec<usize>` 分配（指针对齐），大小向上取整到 `size_of::<usize>()` 的倍数 |
| 22 | `PROC_THREAD_ATTRIBUTE_LOCALE_ID`（值 `0x0002001C`）虽在 `winnt.h` 中定义，但 Windows 内核 `BasepConvertWin32AttributeList` 从未实现对其的支持，所有 Windows 版本都返回 `ERROR_INVALID_PARAMETER (87)` → `0x80070057`，不是参数构造或对齐问题 | **绝对禁止**用此属性模拟日文 locale。改用 LocaleEmulator 方案：spawn `jp_launcher.exe` 调用 `LeCreateProcess`（详见 Prime Directive #18 与 Lessons Learned #30） |
| 23 | windows-rs 0.59 中 `GetProcAddress` 返回 `FARPROC`（`unsafe extern "system" fn() -> isize`），但 `CreateRemoteThread` 的 `lpStartAddress` 期望 `PTHREAD_START_ROUTINE`（`fn(*mut c_void) -> u32`），直接传 `Some(load_library_addr)` 报 "incorrect number of function parameters" | 用 `std::mem::transmute` 将 `FARPROC` 显式转换为 `unsafe extern "system" fn(*mut c_void) -> u32` 再传给 `CreateRemoteThread` |
| 24 | `#![no_std]` cdylib 在 Windows MSVC target 上仍能正确链接 CRT 启动代码并生成 `_DllMainCRTStartup` 入口点，`DllMain` 被正常调用；DLL 体积仅 10KB（含 6 个 API inline patch），比标准库版本（~100KB）小 10 倍 | DLL 注入场景优先用 `#![no_std]` + `extern "system"` 直接调用系统 API，避免引入 std 重型依赖；`DllMain` 中零堆分配可避免 loader lock 死锁 |
| 25 | 放弃 `PROC_THREAD_ATTRIBUTE_LOCALE_ID` 后仍保留 `STARTUPINFOEXW` + `EXTENDED_STARTUPINFO_PRESENT` 标志但未调用 `InitializeProcThreadAttributeList` 初始化 `lpAttributeList`（zeroed=null），CreateProcessW 返回 `ERROR_INVALID_PARAMETER (87)` → `0x80070057` | 删除 attribute list 后**必须同步**去掉 `EXTENDED_STARTUPINFO_PRESENT` 标志并改用普通 `STARTUPINFOW`（`cb = size_of::<STARTUPINFOW>()`）。该标志一旦出现就要求 `lpAttributeList` 指向有效（即使是空的）attribute list，null 直接被拒绝 |
| 26 | `GetModuleHandleW(NULL)` 返回的是**当前进程 .exe 模块**的 HMODULE，不是 kernel32.dll。MSDN 原文："If this parameter is NULL, GetModuleHandle returns a handle to the file used to create the calling process (.exe file)." 误用导致后续 `GetProcAddress(kernel32, "LoadLibraryW")` 必然失败（exe 模块里没有该导出） | 获取系统 API 地址时**必须显式传模块名**：构造 `L"kernel32.dll"` 宽字符串传给 `GetModuleHandleW`，禁止传 `PCWSTR::null()` 后再 GetProcAddress |
| 27 | DLL 注入时若 DLL 架构与目标进程不匹配（如 64 位 DLL 注入到 32 位进程），`CreateRemoteThread(LoadLibraryW)` 远程线程退出码为 0（LoadLibraryW 返回 NULL），GetLastError = 193 (`ERROR_BAD_EXE_FORMAT` / `%1 不是有效的 Win32 应用程序`)。日文游戏很多是 32 位 exe（老 RPG Maker 作品），仅编译 x64 DLL 会大面积失败 | build.rs **必须同时编译 x64 和 x86 两个架构**的 DLL（`--target x86_64-pc-windows-msvc` + `--target i686-pc-windows-msvc`，需 `rustup target add i686-pc-windows-msvc`），运行时通过读取 exe PE 头的 Machine 字段（offset 0x3C → e_lfanew → +4 字节 PE 签名 → +2 字节 Machine，0x014C=x86 / 0x8664=x64）选择匹配架构的 DLL 注入 |
| 28 | **WOW64 跨架构注入陷阱**：64 位主进程用 `GetModuleHandleW("kernel32.dll") + GetProcAddress("LoadLibraryW")` 得到的是**本进程的 64 位 kernel32** 中的函数地址。但 32 位目标进程加载的是 `SysWOW64\kernel32.dll`（完全不同的二进制，基址和函数地址都不同）。把 64 位地址传给 32 位进程的 `CreateRemoteThread` 会因地址不匹配导致 LoadLibraryW 返回 NULL，远程线程退出码 = 0。**仅靠 DLL 架构匹配不够**，还必须用目标进程的 kernel32 中的 LoadLibraryW 地址 | 64 位进程注入 32 位进程时**必须远程解析 PE 导出表**：①`CreateToolhelp32Snapshot(TH32CS_SNAPMODULE \| TH32CS_SNAPMODULE32, pid)` 枚举目标进程 32 位模块找 kernel32.dll 基址 ②`ReadProcessMemory` 读取远程 PE 头（DOS header offset 0x3C=e_lfanew → PE signature + COFF + Optional Header）③根据 Optional Header Magic (0x10B=PE32 / 0x20B=PE32+) 找 Export Directory RVA ④遍历 `AddressOfNames` 找 "LoadLibraryW" 的 ordinal ⑤从 `AddressOfFunctions` 取 RVA ⑥基址 + RVA = LoadLibraryW 真实地址。注入前用 `IsWow64Process` 检测目标是否为 32 位 |
| 29 | **CREATE_SUSPENDED 进程的模块表未建立陷阱**：`CreateProcessW(CREATE_SUSPENDED)` 创建的进程主线程被挂起，用户态 loader（ntdll 的 LdrpInitializeProcess）还没运行，PEB 中的 `Ldr.InLoadOrderModuleList` 为空。此时调用 `CreateToolhelp32Snapshot` 会返回 `ERROR_PARTIAL_COPY` (299 → 0x8007012B)，因为它内部 ReadProcessMemory 读 PEB 模块表失败。这意味着**无法在 CREATE_SUSPENDED 状态下用 Toolhelp32 找远程 kernel32 基址** | CREATE_SUSPENDED 创建后**必须先 ResumeThread** 让 loader 完成初始化，再做 WOW64 远程 PE 解析。为应对 loader 初始化耗时，`find_remote_module_base` **必须轮询重试**（40 次 × 50ms = 2 秒），等待模块表建立。风险评估：loader 完成到游戏代码执行有几 ms 窗口，但游戏读取 locale 通常在初始化后期（创建窗口、加载资源），50-100ms 内完成注入通常能在游戏读取 locale 前生效 |
| 30 | **自研 DLL 注入方案的 patch 时序陷阱**：`CREATE_SUSPENDED` → `ResumeThread` → `CreateRemoteThread(LoadLibraryW)` → DllMain patch 的链路中，`ResumeThread` 让 loader 完成初始化后，游戏主线程立即开始执行用户代码。`CreateRemoteThread(LoadLibraryW)` 是异步操作，DllMain 中的 inline patch 生效前，游戏代码可能已调用 `GetACP`/`GetUserDefaultLCID` 等 locale API 加载资源 DLL（路径含 Shift-JIS 字符），导致 `LoadLibraryW` 找不到 DLL，进程以 `STATUS_DLL_NOT_FOUND (0xC0000137)` = 退出码 `3221226519` 闪退。即使在 `ResumeThread` 后立即注入（50-100ms），也无法保证 patch 在游戏读取 locale 前生效 | **绝对禁止**用自研 DLL 注入方案模拟日文 locale。**必须**复用 LocaleEmulator 的 `LeCreateProcess`：LE 内部通过 `NtCreateProcessEx` + 早期 hook（在子进程任何用户代码执行前 patch）实现 locale 模拟，patch 时序远早于 `CreateRemoteThread` 方案。为避免 LE 污染主进程（`LeCreateProcess` 会在调用方加载 `LocaleEmulator.dll`），**必须**构建独立的 x86 `jp_launcher.exe` 调用 `LeCreateProcess`，主进程 spawn 后立即退出 |
| 31 | `tauri.conf.json` 的 `bundle.resources` 配置 `resources/le/**` 时，`tauri_build::build()` 在 build.rs 执行阶段验证 glob 模式，报错 `glob pattern resources/le/** path not found or didn't match any files.` 即使目录下已有文件。原因是 tauri_build 用的 glob 实现对 `**` 的匹配规则与预期不同（要求 `**` 后跟 `/` 或具体文件名） | `bundle.resources` 用 `resources/le/*` 匹配单层目录下所有文件，而非 `resources/le/**`。如需递归匹配子目录，用 `resources/le/**/*`（`**` 后必须有 `/`） |
| 32 | **独立 binary 编译方案**：build.rs 中用 `rustc` 单文件编译 `jp_launcher.exe` 为 x86 binary 时，不需要创建独立 cargo crate / workspace 成员。`jp_launcher.rs` 用 `extern "system"` 直接声明 Win32 API（`LoadLibraryW`/`GetProcAddress`/`WaitForSingleObject` 等），不依赖 `windows` crate，可被 `rustc --target i686-pc-windows-msvc` 直接编译。编译产物输出到 `resources/le/`（而非 `OUT_DIR`），因为 `tauri.conf.json` 的 `bundle.resources` 需要稳定路径，`OUT_DIR` 是 hash 后的临时路径 | 单文件 binary 用 `extern "system"` + `#[link(name = "kernel32")]` 声明 API，避免引入 `windows` crate 重型依赖。build.rs 用 `Command::new(rustc).arg("--target").arg("i686-pc-windows-msvc")` 编译，前置依赖 `rustup target add i686-pc-windows-msvc` |
| 33 | **build.rs 输出到 src-tauri/ 触发 tauri dev 无限重建**：tauri dev 监视 `src-tauri/` 目录变化触发 cargo 重建。若 build.rs 将编译产物（含 rustc 中间文件 `.rcgu.o` / `.pdb` / `rmeta<random>` 目录）输出到 `src-tauri/resources/le/`，每次编译产生不同中间文件（含 hash）→ tauri dev 检测变化 → 重建 → 再次编译 → 无限循环。即使只比较最终 exe 字节决定是否复制，rustc 编译 binary 时 PE 头嵌入时间戳导致每次产物字节都不同，字节比较永远判为"已变化" | build.rs **必须**将编译中间产物输出到 `OUT_DIR`（`target/debug/build/<hash>/out/`，不在 tauri dev 监视范围），用 `--out-dir` + `-o` 分离中间文件和最终 exe。决定是否复制到 `resources/le/` 时**必须**用源码 hash marker（`hash(jp_launcher.rs) + hash(build.rs)` 存到 `OUT_DIR/jp_launcher.marker`），而非比较二进制字节 —— 源码未变时直接 return，不写任何文件到 `resources/le/`，避免触发 tauri dev 重建 |
| 34 | **LocaleEmulator LeCreateProcess 的 ML_PROCESS_INFORMATION 陷阱**：`LeCreateProcess` 的 `ProcessInformation` 参数期望的是 `ML_PROCESS_INFORMATION` 而非标准 `PROCESS_INFORMATION`，前者继承后者并额外包含 `PVOID FirstCallLdrLoadDll` 字段（多 4 字节 x86 / 8 字节 x64）。若只传标准 `PROCESS_INFORMATION`，LeCreateProcess 内部写入 `FirstCallLdrLoadDll` 时会越界覆盖栈数据，游戏进程立即以 `STATUS_ACCESS_VIOLATION (0xC0000005)` = 退出码 `-1073741819` 崩溃。来源：`Locale-Emulator-Core/LoaderDll/LoaderDll.h` 中 `typedef struct ML_PROCESS_INFORMATION : public PROCESS_INFORMATION { PVOID FirstCallLdrLoadDll; }` | 调用 `LeCreateProcess` 时**必须**使用 `ML_PROCESS_INFORMATION` 结构（含 `first_call_ldr_load_dll` 字段），禁止用标准 `PROCESS_INFORMATION`。同时注意 `LeCreateProcess` 返回值是 `NTSTATUS`（0 = STATUS_SUCCESS，非 0 = 失败），不是 BOOL（BOOL 是 1 = 成功） |
| 35 | **Tauri 默认 NSIS 模板静默占用 MUI_FINISHPAGE_* 宏陷阱**：Tauri 默认 `installer.nsi` 模板在 Finish 页已 `!define` 了 `MUI_FINISHPAGE_NOAUTOCLOSE` / `MUI_FINISHPAGE_RUN` + `MUI_FINISHPAGE_RUN_FUNCTION`（用 `RunMainBinary` 函数通过 `nsis_tauri_utils::RunAsUser` 启动主程序）/ `MUI_FINISHPAGE_SHOWREADME` + `MUI_FINISHPAGE_SHOWREADME_TEXT` + `MUI_FINISHPAGE_SHOWREADME_FUNCTION`（SHOWREADME 被复用为"创建桌面快捷方式"按钮，不是真正的 readme）。`installerHooks` 注入点位于这些 define **之后**、`!insertmacro MUI_PAGE_FINISH` **之前**，若在 hook 中重新 `!define MUI_FINISHPAGE_RUN "$INSTDIR\..."` 会触发 `!define: "MUI_FINISHPAGE_RUN" already defined!` 编译错误，NSIS 打包阶段中止（exit code 1）。此外 Tauri 默认卸载器模板**未插入** `MUI_UNPAGE_FINISH`，所以 `MUI_UNFINISHPAGE_*` define 完全无效（保留不报错但也不生效） | 自定义 hook 中所有 `MUI_*` define **必须**用 `!ifndef MUI_XXX ... !define ... !endif` 包裹防御，避免与 Tauri 默认模板或未来版本升级新增的 define 冲突。需要"启动应用"行为时直接复用 Tauri 的 `MUI_FINISHPAGE_RUN` + `RunMainBinary`，只自定义 `MUI_FINISHPAGE_RUN_TEXT` 文案；不要重新定义 `MUI_FINISHPAGE_RUN` 路径。卸载器要显示完成页必须自行 `!insertmacro MUI_UNPAGE_FINISH`，否则 `MUI_UNFINISHPAGE_*` define 是死代码 |
| 36 | `#[tauri::command]` 生成的 `macro_rules!` 辅助宏（如 `__cmd__xxx`）位于命令函数所在模块，`generate_handler!` 在父模块调用时无法解析，报 "cannot find macro `__cmd__xxx`" | 在 `mod.rs` 中通过 `#[macro_use] pub mod commands;` 将子模块宏提升到父模块作用域，或在父模块定义 `#[tauri::command]` wrapper 再委托给子模块实现 |
| 37 | Node `url.parse(req.url, true)` 的 querystring 解码会把 query 中的 `+` 转为空格（`'Ctrl+1'` → `'Ctrl 1'`），导致组合键快捷键传入游戏后永远无法匹配 | URL query 含用户任意字符串时**必须** percent-encode（`+` → `%2B`）；游戏端对快捷键值做 `replace(/ /g, '+')` 兜底还原（快捷键名不含空格，还原安全） |
| 38 | RPG Maker MV/MZ 中直接调用 `BattleManager.processDefeat()/processVictory()` 存在状态机时序问题：指令输入阶段调用时 `_phase` 不匹配，结算流程被后续 update 覆盖，表现为"触发失败却显示胜利结算" | 控制战斗结果**必须**改数据层而非调流程层：敌方/队伍全员 `setHp(0)`（`setHp` 内部 refresh 使 `isAllDead()` 为 true）+ 调用引擎原生 `checkBattleEnd()` 走与正常打死完全一致的路径，`processXxx` 仅作不死状态兜底 |
| 39 | MTool 的翻译 key 在 MV/MZ 引擎上是**逐行**的（401 单行），`join('\n')` 合并只发生在 RGSS（RMXP/VX/VX Ace）通道；误以为 MV/MZ 也合并会导致导出的 key 与 MTool 全部对不上（实测合并口径命中 0 条 vs 逐行 5727 条） | 做任何翻译文件互操作前，**先跑 key 命中率地基实验**：拿对方的 key 去真实 `data/*.json` 逐字节比对，命中率 >80% 才动手写适配层。合并/剪枝等规则必须有一级"多行拼接"阶梯兜底（逐行译文 join 回合并段） |
| 40 | 注入脚本 `cirno-mod.js` 是通过 `?raw` 读成字符串、写成**单个物理文件**再 `<script src>` 引入的，无法 `import` 其它模块；两边各写一份 `normalizeKey` 必然漂移（一个是 V8 注入环境、一个是 Vite 打包环境） | 共享代码放独立 `.js`（UMD，挂 `globalThis`，禁止 import/export），注入侧在 `GameItemStart.ts` 里用 `?raw` 拼在 `cirno-mod.js` 之前写入同一文件；前端侧用副作用 `import` 后读 `globalThis`。两侧跑同一份源码，不做镜像实现 |
| 41 | 用 `str.strip()` 比较"连续行 join 后"的字符串会把全空行段产生的尾部 `\n` 削掉，导致统计出"合并口径命中 1582 条"的假象（真实 MTool 含 `\n` 的 key 只有 36 条） | 判断"合并结果"时**必须**检查清理后是否仍含 `\n`，否则全是空行的段会被误算成多行 key；命中率统计的分母口径要写进报告，避免用不同口径互相印证 |
| 42 | **RGSSAD v3 的元数据密钥在读表期间不推进**（`base*9+3` 用到底），而 v1 是流式推进（逐字段 `*7+3`）。按 v1 思路实现 v3，`name_len` 会解出天文数字，12 个真实归档**全部**解析失败，且失败现象一致，容易误判为"所有游戏都用了自定义加壳" | v3 布局是 16 字节定长记录 `offset / size / fileKey / nameLen`（各自与同一个元数据密钥异或）+ `offset==0` 结束哨兵 + 文件名 4 字节滚动 XOR。判据不要靠记忆：先拿真实归档跑「解出的名字是否像路径、数据是否有正确魔数」再落代码 |
| 43 | `tokio::time::timeout` 需要显式开启 `time` feature，未开启时报 `could not find time in tokio`，错误定位指向 tokio 的 `lib.rs` 而不是调用处，易误判为版本不兼容 | `Cargo.toml` 的 tokio features 里补 `"time"`（本项目原来只有 process/rt-multi-thread/sync/io-util/net）。`#[tokio::test]` 还需 `macros`，放 `[dev-dependencies]` |
| 44 | `@stardev/fn-component-gen` 的 `useFunctionComponent` 在弹窗 `close(payload)` 时**reject** Promise（实现为 `close: u => m(u)`），而 `WindowsDialog` 取消时执行 `close({ confirmed: false })`。因此 `await usePopupWindowsDialog()` 在用户点「取消」时是**抛异常**而不是返回 `{ confirmed: false }`；基于返回值 `confirmed` 写的 `showConfirmDialog` 助手永远拿不到 false（会直接 throw），误用会造成未处理 rejection 或把「取消」当成「确认」继续执行危险操作 | 调用方必须用 `try { await usePopupWindowsDialog(...) } catch { return }` 区分取消与确认；不要用返回值的 `confirmed` 字段判断是否确认 |
| 45 | 游戏详情抽屉通过 `close(null)` 退出时会 reject，调用方只用 `.finally()` 清理封面缓存，仍会留下未处理的拒绝 | 调用方捕获 `null` 作为正常关闭，处理其他错误，再在 `finally` 清理缓存 |
| 46 | Tauri 构建脚本读取 ICO 写入 EXE 资源，但默认没有登记 ICO 的 Cargo 构建依赖，单独更换图标可能复用旧资源 | 在 `build.rs` 登记 ICO 的 `rerun-if-changed`，并检查实际启动的 EXE 是否嵌有新图标 |
| 47 | Windows 的 `Stdio::null()` 只重定向标准流，`ShellExecuteExW` 提权时还会单独应用 `nShow`，两次启动都可能打开控制台 | 柚罐启动 `net_guard.exe` 时传 `CREATE_NO_WINDOW`，守卫用 `runas` 重新启动时将 `nShow` 设为 `SW_HIDE` |
| 48 | 改完 `src-tauri/net_guard/` 后误用 `cargo build --release` 构建主程序，只编了 Rust 侧、跳过 `beforeBuildCommand` 的前端刷新；且 net_guard 是 `include_bytes!` 编译期嵌入，只替换 `resources/net_guard/net_guard.exe` 而不重编主程序**完全不生效**（实测三处 exe 互相不一致：安装目录 02:34 版、resources 02:49 版、主程序 02:30 版） | 唯一构建入口是项目根目录的 `bun run tauri build`。改 net_guard 固定三步：①`cd src-tauri/net_guard && cargo build --release` ②复制到 `src-tauri/resources/net_guard/net_guard.exe` ③回根目录 `bun run tauri build`。验证：三处 exe 的 sha256 必须一致 |
| 49 | `guard.rs` 用 `u32::to_ne_bytes()` 解析 WFP 的 `remoteAddrV4` / `localAddrV4`，WFP 给的是主机序 u32（数值本身即网络序地址），小端机器上按低字节优先拆开会得到**完全逆序**的地址：`198.18.0.1` 打成 `1.0.18.198`、fake-ip `198.18.4.111` 打成 `111.4.18.198`，导致误判为"连到公网某地" | IPv4 字段统一用 `to_be_bytes()`；`diag.rs` 的 `addr_text()` 也不能"按字节读指针"，那等价于逆序。校验办法：本机网卡地址（`Get-NetIPAddress`）与日志 local 字段必须逐字节一致 |
| 50 | `matched` 的语义被误解成"是否放行"，实际是 `Counts::is_expected(filterId)` = "这条 drop 是不是**本会话自己建的规则**产生的"。第三方过滤器（系统默认规则、其他防火墙）抢先丢弃时 filterId 对不上，`matched` 恒为 false，`if matched { push }` 会把整批事件丢光，表现为**拦住了但界面零记录**（`end` 回执 `records=0`） | 归属判定改用 appId（`Session::is_target_app`）而非 filterId；落盘条件放宽为 `matched || owned`。排查时对比 `.ctl/*.log` 里的 `rules N/2 ids=[...]` 与事件的 `filter=` 是否一致，即可区分"没拦住"和"别人拦的" |

---

## 📌 文件维护守则

- 本文件是**活文档**，发现 AI 反复在同一个地方犯错时，立即将该规则升级到 Prime Directives。
- 结构化优先于长篇大论：用 Markdown 层级、加粗、列表、表格表达。
- 核心指令词（`NEVER` / `ALWAYS` / `PROHIBITED`）使用英文，业务逻辑解释可用中文。
- 新增子系统、新增规范文档时，同步更新 Standards Compliance Matrix。
- **[AUTO-REGISTRATION]** Lessons Learned 表为自登记日志，遇到新问题**必须**追加，不得遗漏（详见该章节的登记触发器与格式要求）。
- 历史问题修复完成后，**必须**在 `docs/spac/` 下留存修复方案文档，并在 Standards Compliance Matrix 中登记为 `[REFERENCE]`。
