

# RCLI

## 工作区版本

从 stardev 的 `v2` 提交 `dd9ef4870ee357fb37c6566ffc3a7dc0508a1abf` 导入，保留本地 [重构草稿](docs/spec/REFACTOR.md)。[上游指南](UPSTREAM-GUIDE.md) 仅供参考。使用本目录的 `package-lock.json`，运行 `npm ci` 后用 `npm run test` 构建并执行 Vitest 集成测试。发布流程仍依赖上游开发工具，工作区不自动发布。

一个简洁高效的命令行工具，帮助开发者快速执行日常开发任务。

## 功能特性

- **git 相关命令**
  - `git diff-get`: 获取两次提交之间的差异
  - `git log`: 查看 git 提交日志

- **memory 命令**: 长期剪切板功能
  - `memory set`: 存储内容
  - `memory get`: 读取内容
  - `memory remove`: 删除指定内容
  - `memory clear`: 清空所有内容

- **seek 命令**: 多级目录查找项目目录工具
- **record 命令**: 记录相关功能
- **test 命令**: 测试辅助功能
- **version 命令**: 版本管理
- **default 命令**: 快速运行 npm 脚本

## 技术栈

- TypeScript
- Node.js
- Rollup (构建工具)

## 安装

```bash
npm install -g rcli
```

或使用 yarn:

```bash
yarn global add rcli
```

## 使用方法

```bash
# 查看帮助
rcli --help

# 运行特定命令
rcli
