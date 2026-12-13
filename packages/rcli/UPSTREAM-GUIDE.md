# Agents Guidelines (RCLI)

> 本文档旨在为 Cursor、Claude、Gemini 等 AI 助手提供本项目的上下文与开发规范，以便在处理新需求时保持架构和交互体验的一致性。

## 🎯 项目概览

本项目是一个基于 `@oclif/core` 构建的高性能 Node.js CLI 工具。它支持原生的显式子命令注册（如 `git:diff-get`, `memory:set`）以及兜底的 `npm run <script>` 动态代理执行功能。

## 🛠️ 技术栈

- **CLI 核心框架**: `@oclif/core`
- **控制台交互**: `enquirer`（用于 prompt，如 `select`, `multiselect`, `input`）
- **日志与颜色**: `picocolors`
- **构建与打包**: `Rollup` + `esbuild`（支持使用 `@` 别名映射到 `src/`）
- **测试框架**: `Vitest` + `execa`（端到端 E2E 测试）
- **本地存储**: 封装了基于 deepWatch Proxy 的本地 JSON 存储方案

## 🏗️ 架构与组件约定

### 1. 基础命令类 (BaseCommand)
所有业务命令 **必须** 继承自 `src/base/BaseCommand.ts`，而非直接继承 `Command`。`BaseCommand` 内部封装了统一的美学 UI 和全局异常处理：
- `this.success(msg)`: 输出带有绿色 `✓` 的成功信息。
- `this.info(msg)`: 输出带有蓝色 `ℹ` 的常规信息。
- `this.warn(msg)`: 输出带有黄色 `⚠` 的警告信息。
- `this.fail(msg)`: 输出带有红色 `✖` 的错误信息并以 exit 1 退出。
- 无论何时，**禁止**直接抛出原生 Error，依靠 `this.fail()` 或 `BaseCommand` 内部的 `catch` 进行优雅降级和打印。

### 2. 动态脚本代理 (Dynamic)
兜底的脚本执行位于 `src/commands/index.ts`。
- 它优先解析目录树上的 `package.json` 以获取可用命令（极大提高冷启动速度）。
- 使用 `child_process.spawnSync` 并配置 `stdio: "inherit"` 唤起底层任务，以保证 npm script 的颜色输出和 TTY 交互能力不丢失。

### 3. 本地存储模块
通过 `useLocalConfig(moduleName)` 可以拿到代理对象，对对象属性的任意修改会触发自动保存到 `~/.rcli/rcli.config.json` 中。
- 新增持久化模块时，需要在 `rcli.config.ts` 中声明默认状态。

## 📋 开发规则

- **强制编写测试**：每次完成新功能开发或代码修改后，必须添加或更新对应的测试用例。
- **保证测试通过**：在结束修改前，必须运行测试用例，并确保所有测试完美通过（运行 `npm run test` 没有任何报错或异常）。

## 🧪 测试规范

- 使用 `Vitest` 进行集成测试，测试脚本统一放在 `test/` 目录下。
- 测试 CLI 命令行为时，使用 `execa` 孵化子进程 `node dist/rcli.js <command>`。
- **注意**：测试 `Dynamic` 代理功能时，切勿测试 `rcli build` 等会删除或覆写 `dist/` 目录本身的命令，应在 `package.json` 准备如 `dummy-test` 的空命令用于断言。
- 运行测试前必须保证已经构建出最新产物，标准开发链路是 `npm run test`（自带 `build` + `vitest run`）。

## 📝 添加新命令的工作流

1. **新建文件**: 在 `src/commands/<namespace>/<action>.ts` 创建类，继承 `BaseCommand`。
2. **定义元信息**: 书写标准的 `static description`，并使用 `@oclif/core` 的 `Args` 与 `Flags` 定义参数。
3. **注册命令**: 在 `src/commands.ts` 中通过 `addCommands()` 显式将类注册到对应路由（例如 `"memory:set": MemorySet`）。
4. **统一反馈**: 命令中所有的用户交互调用 `enquirer`，日志反馈调用 `this.success` 等方法。
5. **添加测试**: 在 `test/cli.test.ts` 中补全相应的调用断言。
