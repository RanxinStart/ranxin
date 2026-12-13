# Git 工具

## 简介
`rcli git:*` 包含一系列用于增强常规 git 工作流的辅助命令。目前主要提供日志的多仓库聚合以及变更文件的提取备份功能。

## 1. git:diff-get

**描述**：提取指定 commit 之间（或单次 commit）的变更文件，并将它们打包备份到指定目录中。

**参数**：
- `commitA` (必填): 开始的 Commit Hash 值，或者单一提取该 Commit。
- `commitB` (可选): 结束的 Commit Hash 值。如果不传，则提取 commitA 单次提交的变更；如果传 HEAD，则对比到最新。

**旗标 (Flags)**：
- `-o, --output`: 输出备份的目录（默认：`backup`）。

**用法示例**：
```bash
# 提取单次提交的变更文件并备份到 backup 目录
rcli git:diff-get 1a2b3c4d

# 提取两次提交之间的变更文件并备份到指定目录
rcli git:diff-get 1a2b3c4d 5e6f7g8h -o my_backup_dir
```

## 2. git:log

**描述**：提取多个 git 仓库中指定条件的 log，并合并输出。提供交互式提示选择提取时间范围、作者等。

**子命令**：
- `log` (默认): 执行日志提取
- `add`: 将指定路径添加到仓库列表
- `remove`: 将指定路径从仓库列表中移除
- `list`: 列出当前所有已添加的仓库
- `clear`: 清空仓库列表

**用法示例**：
```bash
# 交互式提取已添加仓库的日志
rcli git:log

# 跳过确认步骤，直接使用上次的记忆选项提取日志
rcli git:log --skip
rcli git:log -s

# 添加当前目录为目标仓库
rcli git:log add

# 添加指定目录为目标仓库
rcli git:log add /path/to/repo

# 移除指定仓库
rcli git:log remove /path/to/repo

# 列出所有已添加的仓库
rcli git:log list

# 清空仓库列表
rcli git:log clear
```
