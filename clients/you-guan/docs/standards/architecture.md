# 架构契约 (Architecture Standards)

> 本文档定义 YouGuan 项目的整体架构契约、目录结构与职责分层。所有子系统的设计与编码**必须**遵守本契约。

---

## 1. 技术栈基线

| 层 | 技术 | 版本 | 说明 |
|----|------|------|------|
| 桌面框架 | Tauri | 2.x | Rust 后端 + WebView 前端 |
| 前端框架 | Vue 3 | 3.5+ | Composition API + `<script setup>` |
| 类型系统 | TypeScript | 5.6+ | 严格模式 |
| 构建工具 | Vite | 6.x | 含 `@vitejs/plugin-vue-jsx` |
| 样式 | Tailwind CSS | 4.x | 配合 `sass-embedded` |
| UI 库 | naive-ui | 2.44+ | 弹窗、消息提示 |
| 交互组件 | @headlessui/vue | 1.7+ | Switch、Listbox 等 |
| 函数式弹窗 | @stardev/fn-component-gen | 0.2.4 | Promise 化弹窗 |
| 状态管理 | — | — | 不用 Pinia，状态存 `GameItem` 实例 |
| 路由 | vue-router | 4.x | history 模式 |
| 国际化 | vue-i18n | 11.x | zh-CN / en-US |

---

## 2. 目录结构与职责分层

```text
you-guan/
├── src/                          # 前端源码
│   ├── main.ts → App.vue         # 应用入口
│   ├── plugins/                  # 插件系统（router/i18n/dayjs/permission/preload）
│   ├── layouts/                  # 布局（IndexLayout 带 sidebar / EmptyLayout）
│   ├── routes/                   # 路由配置
│   ├── views/                    # 页面视图
│   │   ├── games/                # 游戏库管理（核心业务）
│   │   │   ├── class/            # GameItem / GameItemOperation / GameItemInfo / GameList
│   │   │   ├── utils/            # addGames / getGameList
│   │   │   └── index.vue
│   │   ├── tools/cirno-mod/      # RPG Maker 实时修改器
│   │   ├── settings/             # 设置页
│   │   └── test/                 # 开发测试
│   ├── popup/                    # 弹窗系统
│   │   ├── Popup/                # 普通弹窗（n-modal 实现）
│   │   └── Drawer/               # 抽屉（n-drawer 实现）
│   ├── components/               # 通用组件（unplugin-vue-components 自动导入）
│   ├── hooks/                    # 自定义 hooks
│   ├── model/                    # 数据模型（GameOrigin / GameEnum / Tags）
│   ├── rust/                     # Tauri 命令封装层（前端唯一入口）
│   ├── utils/                    # 工具类
│   │   ├── class/SystemConfig/   # 单例配置管理
│   │   └── design/Lifecycle.ts   # 生命周期状态机
│   └── assets/style/             # 全局样式与 CSS 变量
├── src-tauri/                    # Rust 后端源码
│   ├── src/lib.rs                # Tauri 命令注册入口
│   ├── src/utils/fs_utils.rs     # 文件系统、程序启动
│   └── src/tools/cirno_mod/      # Cirno 编辑器相关命令（CDP）
├── docs/                         # 项目文档
│   ├── standards/                # [MANDATORY] 工程标准
│   ├── guides/                   # [REQUIRED] 工作指南
│   ├── preferences/              # [PREFERRED] 偏好
│   ├── plans/                    # [REFERENCE] 计划文档
│   └── spac/                     # [REFERENCE] 历史问题修复方案
└── AGENTS.md                     # 最高层级行为准则
```

### 2.1 调用方向约束

```text
[ views ] → [ rust/*.ts 封装 ] → [ Tauri invoke ] → [ src-tauri Rust ]
                                                              ↓
                                                        [ OS / 游戏进程 ]
```

- **[NEVER]** 前端组件**禁止**直接 `invoke`，必须通过 `src/rust/*.ts` 封装层调用
- **[NEVER]** Rust 后端**禁止**感知 Vue 状态，只暴露纯函数命令
- **[ALWAYS]** 弹窗通过 `useFunctionComponent` 渲染到 `<FunctionGenView />`，**禁止**在组件内手动 `v-if` 控制弹窗

### 2.2 路径别名

| 别名 | 指向 |
|------|------|
| `@` | `/src` |
| `@p` | `/src/popup` |
| `@r` / `@rust` | `/src/rust` |
| `@c` | `/src/components` |

---

## 3. 视图模块约束

### 3.1 游戏库管理 (`src/views/games/`)

- `class/GameItem.ts`：游戏数据核心类，静态工厂 `GameItem.create()`，职责分离为 `origin` / `operation` / `info`
- `class/GameItemOperation.ts`：游戏操作（启动、图片管理、置顶）
- `class/GameItemInfo.ts`：游戏信息查询
- `class/GameList.ts`：游戏列表管理（搜索、排序、过滤）

### 3.2 Cirno 编辑器 (`src/views/tools/cirno-mod/`)

- 通过 CDP（Chrome DevTools Protocol）与 RPG Maker MV/MZ 游戏通信
- 注入脚本 `cirno-mod.js` 通过外部文件链接到 `www/index.html`
- 启动时**自动注入**（检测到 MV/MZ 结构），游戏退出即还原，不依赖启动项开关（见 §6）
- 自动刷新间隔 4 秒，仅限轻量数据；重量数据按需手动刷新

### 3.3 设置页 (`src/views/settings/`)

- 路径配置（游戏文件夹、CE 程序）
- 语言切换（zh-CN / en-US）
- 关于页

---

## 4. 生命周期状态机 (`src/utils/design/Lifecycle.ts`)

### 4.1 状态定义

```text
IDLE → STARTING → RUNNING → STOPPING → STOPPED
                    ↓                      ↓
                  ERROR ←──────────────────┘
                    ↓
                  (end() 清理 → STOPPED)
```

| 状态 | start() | inject() | end() |
|------|---------|----------|-------|
| IDLE | ✅ 执行 | ❌ 抛错 | ⏭ 直接返回 |
| STARTING | ❌ 抛错 | ❌ 抛错 | ⏸ 标记 pendingEnd |
| RUNNING | ❌ 抛错 | ✅ 执行 | ✅ 执行清理 |
| STOPPING | ❌ 抛错 | ❌ 抛错 | ❌ 抛错 |
| STOPPED | ✅ 可重启 | ❌ 抛错 | ⏭ 直接返回 |
| ERROR | ✅ 可重启 | ❌ 抛错 | ✅ 执行清理（容忍未初始化） |

### 4.2 关键不变量

1. **[ALWAYS]** `end()` 必须能从 `ERROR` 状态执行清理，避免资源泄漏
2. **[ALWAYS]** `start()` 过程中收到 `end()` 时，必须延迟到状态切换为 `RUNNING` **之后**执行
3. **[NEVER]** 监听器回调中**禁止**直接修改状态机状态（重入风险）
4. **[ALWAYS]** `notifyStateChange` 内必须拷贝 `listeners` 再遍历，回调 `try/catch` 隔离

### 4.3 钩子设计

- `onStart` / `onInject` / `onEnd`：抽象方法，子类**必须**实现
- `onBeforeStart` / `onAfterStart` / `onBeforeInject` / `onAfterInject` / `onBeforeEnd` / `onAfterEnd` / `onCleanup`：可选钩子，默认空实现
- **[ALWAYS]** 可选钩子**必须**是 `protected async`，禁止强制子类实现

---

## 5. 数据模型 (`src/model/GameOrigin.ts`)

### 5.1 GameOrigin 结构

```typescript
interface GameOrigin {
  name: string;
  type: GameTypeKey;
  voice: VoiceKey;
  toChinese: { status: 0 | 1 | 2; progress?: number };
  evaluate: { recommend: number; guroLevel: number; guroProportion: number; gameTime: number };
  // cirno 已废弃：注入默认开启，字段只为旧库数据能解析
  systemData: { cirno: boolean; vnr: boolean; ce: boolean; jpLocale: boolean };
  systemInfo: { createTime: number };
  runInfo: { runTime: number; runCount: number; lastRunTime: number };
  pinnedImages: string[]; // 置顶图片路径列表
  // ... 其他字段
}
```

### 5.2 数据合并规则

- **[ALWAYS]** 旧存档兼容通过 `GameItem.fixData()` 中的 `defaultsDeep({}, origin, getDefaultOrigin())` 自动补全
- **[ALWAYS]** 数组字段合并**必须**用 `mergeWith` + 自定义合并器（数组直接替换，禁止按索引合并）
- **[NEVER]** **禁止**用 `lodash.merge` 处理含数组的对象（会按索引合并导致数据错乱）

```typescript
// ✅ 正确
mergeWith(this.gameItem.origin, origin, (_objValue, srcValue) => {
  if (Array.isArray(srcValue)) return srcValue;
});

// ❌ 错误：数组按索引合并
merge(this.gameItem.origin, origin);
```

### 5.3 状态持久化

- **[ALWAYS]** 跨组件持久的状态（如 `running`）**必须**存 `GameItem` 实例字段，**禁止**存组件局部 `ref`
- **[ALWAYS]** `GameItem.running` **必须**用 `reactive({ value: boolean })`，**禁止**用 `ref(boolean)`（ref 数组解包问题，详见 Lessons Learned #6）

---

## 6. 启动与注入

**注入是启动生命周期的一个阶段，由插件声明、宿主执行。** 前端不再认识任何引擎细节
（`www` 目录、注入标记、备份后缀、端口），`GameItemStart` 只按顺序调宿主：

| 阶段 | 入口 | 谁做 |
|---|---|---|
| prepare | `game_session_prepare` | 插件 `prepare` 产出计划 → 宿主 `install_plan` 落盘/备份/写清单 → 清理旧残留 |
| launch | `startProgram` / `startProgramWithLocale` | 前端（含 CE / JP 时区这类启动修饰） |
| attach | `game_channel_connect` | 宿主按清单里的 `pluginId` 查 `channel`：`live` 直连游戏内 HTTP，`process` 起文件桥代理 |
| detach | `game_session_detach` | 宿主按清单还原（只还原 `lifecycle: managed` 的补丁） |

- 没有 `prepare` 能力的插件（unity）→ 跳过，游戏照常启动
- `lifecycle: manual` 的插件（vxace）→ 启动流程不碰，用户点「启用编辑器」才装
- prepare 失败 → 仍按原版启动，弹一次提示说明编辑器连不上
- 游戏进程退出（`onEnd`）→ **立即**调 detach，不把清理留给下次启动

因此详情页不再有「编辑器」启动项；`systemData.cirno` 仅作为旧数据字段保留，UI 不再读写。

启动修饰项互相独立，不构成互斥组：

- `ce`：并行拉起 Cheat Engine
- `jpLocale`：通过 `jp_launcher.exe`（LocaleEmulator）以日语区域启动
- `vnr`：未实现占位，禁用

**[NEVER]** 注入不得依赖用户开关
**[NEVER]** 「启动」按钮不得等待游戏结束后才做跳转（旧实现里 `await running` 会导致游戏退出后才进编辑器）
**[ALWAYS]** 游戏退出必须还原，不能把清理留给"下次启动"

---

## 7. 构建与运行

```bash
# 开发（同时启动 Vite + Tauri）
bun run tauri dev

# 生产构建
bun run tauri build

# 仅前端构建检查
bun run build
```

- 开发端口：`http://localhost:1420`
- 前端构建产物：`dist/you-guan-web`
- Tauri 配置：`src-tauri/tauri.conf.json`
- 窗口：`1280x720`，`decorations: false`（自定义标题栏）
