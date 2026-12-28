# RCLI

RCLI 是一个 Node.js 命令行工具，支持运行项目脚本、汇总 Git 日志、按提交差异备份本地文件，以及管理剪贴板文本。

## 安装与使用

使用 Node.js 22.12 及以上版本和 npm。开发与测试使用 Node.js 24。Git 命令需要本机安装 Git。

```sh
npm install -g @stardev/rcli
rcli --help
rcli -v
rcli run
rcli dev --port 3000
rcli git log add .
rcli git log
rcli git log --skip
rcli git diff-get HEAD -o backup
rcli seek pkg
rcli memory set note
rcli memory get note
```

| 命令 | 用途 |
| --- | --- |
| [run 和项目脚本](docs/feature/dynamic.md) | 选择或直接运行最近一层 package.json 中的脚本。脚本退出码会传回调用方。 |
| [git log](docs/feature/git.md) | 管理仓库列表，按本地时间、作者和提交前缀查询。 |
| [git diff-get](docs/feature/git.md) | 从提交差异确定文件名，复制当前工作区内容。 |
| [memory](docs/feature/memory.md) | 保存、读取、移除和清空本地文本。 |
| [seek](docs/feature/seek.md) | 查找项目并复制带引号的切换目录命令。 |

命令以空格分隔，兼容旧写法 `git:log`、`memory:get` 等。成功时退出码为 0，执行或参数错误写入标准错误并返回非零值。

## 本地数据

默认配置在 `~/.rcli/rcli.config.json`。可用 `RCLI_CONFIG_PATH` 指定独立文件。配置以明文保存，`memory get` 还会在终端显示结果，请勿存放凭证。遇到损坏配置时程序保留原件并生成备份，修复后重试。写入时以临时文件替换原件，并发写入不会合并各进程的修改。

Windows 使用 PowerShell 剪贴板命令，macOS 使用 pbcopy 和 pbpaste，Linux 需要 wl-clipboard、xclip 或 xsel。

## 本地开发

本目录从 stardev v2 的 `dd9ef4870ee357fb37c6566ffc3a7dc0508a1abf` 导入。保留独立的 npm 锁文件，便于导出。上游指南和[重构草稿](docs/spec/REFACTOR.md)记录项目背景。

```sh
npm ci
npm test
npm pack --dry-run
```

`npm run check` 和 `npm test` 均检查依赖、检查源码和测试类型、构建命令并运行 Vitest。测试使用临时配置、Git 仓库和模拟剪贴板。仓内的 `npm run deps:check` 同时核对直接依赖与根 Catalog 的共享版本。独立导出后只检查本项目清单和锁文件。修改依赖时同步更新 package.json 和 package-lock.json。
