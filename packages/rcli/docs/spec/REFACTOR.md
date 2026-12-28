# RCLI 工程整理记录

## 工作区实施情况（2026-12-28）

| 事项 | 实施结果 |
| --- | --- |
| 命令入口 | 保留 oclif 和类型化注册表，主入口单独处理脚本代理。文档使用空格，兼容冒号写法。 |
| 构建与依赖 | 沿用独立 npm 锁文件。直接依赖使用精确版本，与根 Catalog 重叠的包由 `deps:check` 核对。仓库现有检查入口调用 `npm run check`，串联依赖、类型、构建和测试。 |
| Git | 作者选择、前缀和时间范围由测试覆盖，单仓库失败不会打断其他仓库。备份保留当前工作区语义。 |
| 目录与配置 | 跳过不可读目录和链接，复制带引号的路径。旧配置补全缺省值，损坏时保留原件和备份，写入使用同目录临时文件和原子替换。 |
| 测试 | Vitest 强制每个用例执行断言。子进程使用临时配置、Git 仓库和剪贴板替身。 |

原始草稿保留供追溯，以下方框记录当时的建议。当前命令和验证入口见[项目说明](../../README.md)。可选的冷启动专项、跨平台实机测试和远程发布尚未执行。

## 原始审查草稿

> 基于 2026-11-25 的代码审查。目标不是重写，而是把“能跑”整理成“可验证、可维护”。
>
> 建议顺序：决策 → 安全网 → 正确性 → 清理 → 发布 → 可选重构。
> 每个阶段结束都应能通过 `npm run typecheck && npm test`。

## 0. 先做决策（不然后面会返工）

- [ ] **D1｜CLI 框架：oclif 还是薄 router？**
  现状是“一半 oclif、一半自己解析 argv”：`commands.ts` 在 import 时读 `process.argv` 改注册表，`Dynamic` 又在 run 里改 `params`。
  - 保留 oclif：用 topic/commands 正常注册，Dynamic 用 catch-all，禁止 import 时改 `COMMANDS`。
  - 换 router：一个 `Map<name, Command>` + `run(argv): Promise<number>`，help/error 只在一处。
  - 建议：如果 `rcli <script>` 是核心体验，选 router；如果更看重 help/flag/插件生态，选 oclif。不要继续一半一半。
- [ ] **D2｜`git diff-get` 的语义：当前工作区还是 commit 快照？**
  现在的实现复制的是当前工作区文件，不是 commit B 的内容。
  - 如果叫“备份”，建议用 `git show <commitB>:<path>` / `git archive` 导出快照。
  - 如果就是要“把当前改动文件拷出来”，改描述和文档，并明确删除文件怎么处理。
- [ ] **D3｜命令 ID：`git diff-get` 还是 `git:diff-get`？**
  现在 `COMMANDS` 用冒号，README 两种写法都有。选一种，统一注册、帮助、测试、文档。
  - 建议：`git diff-get`（和 `topicSeparator: " "` 一致）。

## 1. 安全网（先做，收益最大）

- [ ] **1.1 装依赖并跑通基线**
  选定包管理器（pnpm 或 npm），只保留一个 lockfile；跑一次 `npm run build`，手动执行几条命令记录当前行为。
- [ ] **1.2 加类型门禁**
  `package.json` 增加 `"typecheck": "tsc --noEmit"`；让 `test/**/*.ts` 进入类型检查（单独 `tsconfig.test.json` 或调整 include）；修掉报错。
  现在 build 走 esbuild，只擦类型不检查；`tsconfig` 只 include `src`，测试文件完全不在检查范围。
- [ ] **1.3 让 `npm test` 真正跑门禁**
  `"test": "npm run typecheck && npm run build && vitest run"`；必要时拆 `test:unit` / `test:e2e`。
- [ ] **1.4 修掉假通过的 E2E**
  `test/cli.test.ts` 里的 `try { await execa } catch { expect }` 改成：断言放在 try 外，或统一 `runCli()` 返回 `{ exitCode, stdout, stderr }` 再断言；命令意外成功时测试必须失败。
- [ ] **1.5 测试隔离**
  在 `localConfig` 支持 `RCLI_CONFIG_PATH`（或 `RCLI_HOME`）覆盖；测试用 `mkdtemp`，绝不写真实 `~/.rcli`。
  否则 memory 的 E2E 会污染用户配置，也没法在 CI 跑。
- [ ] **1.6 补第一批单测**
  先覆盖已有的纯逻辑：`generateGitLogCommand` 的时间边界、`parseGitLogOutput`、`deepWatch` 的 set/数组/delete、配置默认值合并。
  这批测试是后面重构的安全网，不要等到重构完再补。
- [ ] **1.7 加 CI**
  `.github/workflows/ci.yml`：先 `windows-latest`，Node 20/22，跑 typecheck + build + test；剪贴板相关用例在 CI 上跳过或 mock。

## 2. 正确性修复（P0）

- [ ] **2.1 修 `git log` 的作者选择**
  - 把“展示选项”和“实际 author”拆开：`authorMode`（当前用户/所有用户/其他用户）+ `authorCustom`。
  - `当前用户` 在执行时按 repo 解析，不要提前写成具体用户名。
  - `strategy()` 返回 Promise 并在 `runConfig` 里 `await`；或者直接换成 `switch`，别用只服务三个分支的 strategy 抽象。
  - 校验 select 的 `initial` 一定在 `choices` 里。
  - 测试：三种模式、多仓库不同 `user.name`、`--skip`。
- [ ] **2.2 修时间范围**
  - `上周` 用本地时间：上周一 00:00 → 本周一 00:00（或上周日 23:59:59）。
  - 不要用 `toISOString()` 传 `--since/--until`，用 `dayjs.format("YYYY-MM-DD HH:mm:ss")`。
  - 把 `now` 作为参数传入纯函数，测试周一/周日/跨时区。
- [ ] **2.3 所有 git 调用去 shell**
  - 新增 `runGit(args, { cwd })`，用 `execFileSync` / `spawnSync`，禁止字符串拼接。
  - 替换 `DiffGet`、`git/utils.ts` 里的 `execSync`；错误返回 stderr 和非零退出码。
  - 测试临时 git 仓库（含空格路径、带引号的作者名）。
- [ ] **2.4 修 Dynamic 的 argv 归属**
  - 按 D1 落地；删除模块级 `params`、`params[0] = ...`、`splice`。
  - 在 `run()` 里从 `this.argv` 取参数；不要 import 时写 `COMMANDS`。
  - 保留行为：`rcli dev --port 3000` → `npm run dev -- --port 3000`；`start/dev/serve` fallback；退出码透传。
  - 测试：无参数、未知命令、带 flag、fallback。
- [ ] **2.5 明确 `diff-get` 行为**
  - 按 D2 实现；如果导出快照，用 `git show <commit>:<path>` 或 `git archive`。
  - 明确删除文件：`--diff-filter=ACMR` 是否要包含 D；备份目录是否需要先清空/覆盖提示。
  - 测试：单 commit、A..B、删除/重命名、带空格路径。
- [ ] **2.6 修 `seek` 的健壮性**
  - `readdirSync(..., { withFileTypes: true })`；捕获 `EACCES`/`ENOENT`。
  - 跳过 symlink 或用 realpath 去重，避免循环；加最大深度或排除目录（`node_modules`, `.git`, `dist`, `build`, `target`, `.next`, `coverage`）。
  - 复制 `cd "<path>"`，路径带空格也能用。
  - 测试：带空格路径、坏 symlink、无权限目录。
- [ ] **2.7 配置层加固**
  - 读取时和默认值深合并；配置损坏时备份并给出可操作错误。
  - 写入用临时文件 + rename；POSIX 下 `chmod 0600`。
  - 用 `os.homedir()`，不要 `HOME || USERPROFILE` 拼。
  - 支持 `RCLI_CONFIG_PATH`。
  - 测试：旧配置缺字段、损坏 JSON、并发写至少不产生半截文件。
- [ ] **2.8 `git log` 错误处理**
  - 不要 `catch { return "" }`；返回 `{ ok, stdout, stderr }` 或抛错。
  - 单个 repo 失败时继续其他 repo，最后汇总失败列表；不要一个坏仓库就 `this.error` 退出全部。
  - 执行前校验 repo 仍是 git 仓库。
- [ ] **2.9 统一命令错误出口**
  - `BaseCommand.run` 改成 abstract，忘实现时编译期报错。
  - `fail/error` 走 stderr；`catch` 不要重复打印“✖ 发生错误”。
  - 非零退出码透传。

## 3. 清理与结构（P1）

- [ ] **3.1 抽纯核心**
  - `core/git-log.ts`：`buildGitLogArgs(opts): string[]`、`parseGitLogOutput`。
  - `core/scripts.ts`：`resolveScript(scripts, name)`、`shouldFallbackToStartDevServe`。
  - `core/config.ts`：`mergeConfig`、`loadConfig`、`saveConfig`。
  - 命令层只保留 prompt、日志、I/O；上面这些全部可单测。
- [ ] **3.2 统一基类**
  - `DirCommand extends BaseCommand`。
  - DiffGet/Log 不再直接 `console.log` / emoji / `this.error`，统一走 BaseCommand。
  - 要么把 AGENTS.md 的规则落成 lint 规则，要么删掉做不到的条款。
- [ ] **3.3 删死代码/死配置**
  - `src/start.ts`（打印 HOME 的调试文件）。
  - `src/commands/test/index.ts`、`src/commands/record/index.ts`（没注册；要保留就实现并注册）。
  - `scripts/mergeBuild.js`（依赖不存在的 `package.dist.json`）。
  - rollup 里注释掉的 dts、`external: ["clipboardy"]`、未使用的 `pkg` 字段。
  - `rcli.config.ts` 里的 `test` 模块、未使用的 `authorCustom`（如果 2.1 没用到）。
- [ ] **3.4 注册表类型化**
  - `Record<string, any>` 改成 `Record<string, CommandClass>` 或 router 的 `Command` 接口；`COMMANDS` 不允许 `any`。
- [ ] **3.5 处理 `strategy`**
  - 2.1 之后如果只剩 if/else，就删掉 `strategy`；如果保留，返回 Promise、强制 await、加穷尽检查。
- [ ] **3.6 `deepWatch` 收口**
  - 加 `deleteProperty` trap；只代理普通对象/数组，别代理 Date/Map/RegExp；或者改成显式 `save()`。

## 4. 发布与文档（P1）

- [ ] **4.1 统一包管理**
  - 根目录 pnpm workspace + `pnpm-lock` 与 rcli 的 `package-lock.json` 二选一；根 `workspaces` 里重复的 `packages/fn-component-gen`、`packages/rcli` 去重；加 `packageManager`。
- [ ] **4.2 修 `package.json`**
  - `main` / `types` 指向不存在的 `dist/index.js` / `.d.ts`：要么产出 d.ts，要么删掉（CLI 不需要库入口）。
  - 加 `engines`（build 用了 `import.meta.dirname`，至少 Node 20.11）。
  - 检查 `files`、`bin`、`oclif.commands.target`、shebang。
- [ ] **4.3 验证构建**
  - 干净 build 一次；确认 `manualChunks` + `format: "cjs"` 是否真的产出预期 chunk。
  - 决定 sourcemap / minify：现在 minify 且无 sourcemap，线上报错很难看。
  - `npm pack --dry-run` 看 tarball 内容；装到临时 prefix 跑一遍。
- [ ] **4.4 README 对齐**
  - `npm i -g rcli` → `npm i -g @stardev/rcli`。
  - 补完被截断的 Usage 代码块；功能列表和实际注册命令一致（record/test/version）。
  - 写清配置路径、`RCLI_CONFIG_PATH`、退出码、Windows 剪贴板依赖。
- [ ] **4.5 文档对齐**
  - `docs/feature/*` 与实际行为同步（尤其 git log 的 messagePrefix、作者模式）。
  - 功能型想法继续放 `TODO.md`，整理计划放本文件，别混在一起。
- [ ] **4.6 CI/发布**
  - CI 至少 typecheck + build + test。
  - `publish:npm` 与 `publish:it` 只留一条；确认 release-it 和包管理器匹配。

## 5. 可选重构（最后做）

- [ ] **5.1 按 D1 落地框架**
  - router 方案：`run(argv)` 返回 exit code；命令注册表用类型约束；help/error 集中。
  - oclif 方案：topic 正常注册；Dynamic 用 catch-all；不再碰 `COMMANDS`。
- [ ] **5.2 E2E 矩阵**
  - 无参数、`-v`、`--version`、`--help`、未知命令。
  - Dynamic：`dummy-test`、`dev --port`、`start/dev/serve` fallback。
  - Memory：set/get/remove/clear（临时配置）。
  - Git：diff-get、log add/list/remove/clear/log --skip（临时仓库）。
  - Seek：临时目录树。
- [ ] **5.3 冷启动**
  - 需要的话再考虑延迟加载命令 / 去掉重依赖；先测量再优化，不要凭感觉。

## 6. 验收清单

- [ ] `npm ci`（或 `pnpm install --frozen-lockfile`）干净安装。
- [ ] `npm run typecheck` 零错误。
- [ ] `npm test` 全绿，且测试能在临时配置/临时仓库下重复跑。
- [ ] `npm pack --dry-run` 内容正确；tarball 安装后 `rcli --help`、`rcli -v`、`rcli dummy-test` 正常。
- [ ] 手动 smoke：`memory set/get/remove/clear`、`git diff-get`、`git log add/list/remove/clear/log --skip`、`seek`。
- [ ] README/docs 与实际行为一致。

## 7. 暂缓 / 不做

- `models` 命令、`record` 命令：等功能明确再做，不要为了“看起来完整”留空壳。
- 大改架构/换语言：除非 D1 决定换 router，否则不要重写。
- 引入 zod/clipboardy 等重依赖：先证明需要，再引入。
- 跨平台剪贴板库：现在 PowerShell/pbcopy/xclip 的分支够用，先补错误提示和测试。
