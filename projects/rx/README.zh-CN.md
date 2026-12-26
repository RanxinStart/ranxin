# rx

[English](README.md) · 简体中文 · [下载](https://github.com/RanxinStart/rx/releases/latest)

**命令只跑一次，日志按需回查。** 构建跑了十分钟，最后只有一个错误时，用同一个 ID 就能找到报错上下文，无需重跑。

`rx` 是一个只使用 Rust 标准库的独立命令行程序。无需常驻服务、数据库、模型或网络。使用场景包括构建、测试、Git 查询和普通非交互脚本。

## 快速试用

在 Windows x64 上，从 [Releases](https://github.com/RanxinStart/rx/releases) 下载压缩包，核对 SHA-256 后解压。在解压目录打开 PowerShell 7 运行以下示例。无需修改 PATH。

```powershell
.\rx.exe --small 0 shell '1..100'
# 把 ID 替换成上一条状态行里的 id 值
.\rx.exe show ID --lines 38:42
```

## 本地构建

使用 Rust 1.88 或更新版本，在本目录运行以下命令。

```powershell
cargo test --locked --offline
cargo build --release --locked --offline
$rx = (Resolve-Path .\target\release\rx.exe).Path
& $rx git status --short
& $rx prompt
```

不需要安装到系统。Unix 上的程序路径为 `./target/release/rx`。下面的示例假定可以直接调用 `rx`，本地试用时可换成 PowerShell 的 `& $rx`。固定提示词见 [PROMPT.md](PROMPT.md)，也可以用 `rx prompt` 输出。程序不会改写 AI 指令或 Shell 配置。

## 使用

```powershell
rx git status --short
rx --full git log -5 --oneline
rx bun run build
rx --small 4096 --tail 8 -- bun test
rx --small 0 --tail 5 shell '1..100'
```

上例最后一条命令的输出示意如下。

```text
[rx:8a29bfb902ce 0 100L …]
96
97
98
99
100
```

状态行依次给出 ID、退出码和原始行数。`…` 表示还有未显示的内容，`!` 表示保存时有缺失，ID 为 `-` 表示没有缓存。并行任务的结果互不覆盖。

```powershell
rx show 8a29bfb902ce --grep "45" -C 2
rx show 8a29bfb902ce --info
rx show 8a29bfb902ce --lines 10:25
rx show 8a29bfb902ce --head 30
rx show 8a29bfb902ce --tail 50 --max-bytes 4096
rx show 8a29bfb902ce --all
```

- 默认完整返回 2048 字节以内的正文，超过时展示末 5 行。预览行数与字节数都有限制，按 UTF-8 边界裁剪。状态行单独计算。
- 成功且结果完整时只输出正文，不写缓存。空结果保持为空。失败、截断或存储有缺失时才显示精简状态行。需要始终保留旧版状态行和 ID 时使用 `rx --verbose 命令`。
- 已限定输出范围且需要一次看完时用 `rx --full 命令`。不能与 `--small`、`--tail` 或 `--max-bytes` 同用。仍执行脱敏和存储上限。已执行的命令用 `rx show ID --all` 回查。
- `rx show ID --info` 只显示退出码、耗时、行数等信息。旧版缓存仍可回查，详情仅显示 ID 和字节数。
- `--small N` 调整直返阈值，`--small 0` 强制按末行预览。预览上限默认为 2048 字节与直返阈值中的较大值，可以用 `--max-bytes N` 覆盖。
- 执行选项写在程序名前。需要执行同名子命令时用 `rx -- show ...`。普通命令直接按参数数组启动。管道、重定向或 Shell 内置命令放进 `rx shell '...'`，仅传入可信脚本。Windows 的 shell 模式需要 PowerShell 7 的 `pwsh.exe`，Unix 使用 `/bin/sh`。
- `rx show ID` 重现默认预览。行号从 1 开始，范围含两端。搜索按区分大小写的字面量匹配，带行号，`-C` 指定上下文行数。先选行范围，再搜索，最后取开头或末尾。无匹配时正文为空。查询默认最多 8192 字节，可用 `--max-bytes` 指定或用 `--all` 取消默认上限。
- 直接执行时传递子进程退出码。shell 模式返回 Shell 退出码，多步脚本应显式处理失败。参数或回查错误返回 2，无法启动返回 126，找不到程序返回 127。缓存写入失败时保留命令退出码。

## 数据边界

- 只处理非交互的 UTF-8 文本。标准输入关闭，stdout 和 stderr 合并，换行归一化。状态行也在 stdout 中，要求机器可读原始输出的管道不要直接接在 rx 后面。
- **不要用 rx 运行涉及凭证的命令。** 默认缓存本地明文日志。程序会遮盖常见口令字段、认证头和私钥块，无法识别所有敏感信息。`--no-cache` 只关闭落盘，仍会显示预览。程序不额外记录命令参数，子进程自己打印的内容可能含参数。
- 默认在用户目录的 `.cache/rx/v1/` 下按 ID 存储，可用 `RX_CACHE_DIR` 指向专用缓存根目录。请限制为当前用户可访问。日志 24 小时后拒绝回查，后续写入时清理到总计约 256 MiB。ID 仅用于定位，不提供访问控制。
- 单次最多保存 32 MiB，超限时保留开头与滚动末尾并标明缺口。超过 1 MiB 的单行及含空字节的行会用占位符替代。出现 `partial=yes` 时，`--all` 也只返回保存下来的内容。此时行号以缓存文件为准。
- 本工具不提供沙箱或额外授权。不要用预览或截断结果代替需要完整输出的审查。

## 参与项目

请先阅读[贡献指南](CONTRIBUTING.md)。安全问题请按[安全报告流程](SECURITY.md)私下提交。项目使用 [MIT 许可证](LICENSE)。
