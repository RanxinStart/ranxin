# stage 0 原型运行手册

对应 [`network-activity.md`](./network-activity.md) 的阶段 0。原型在 `src-tauri/net_guard/`，一个二进制、七个子命令：

| 子命令 | 权限 | 用途 |
| --- | --- | --- |
| `engine` | 普通 | 打开 WFP 动态会话，看权限边界 |
| `appid <path>` | 普通 | 路径 → appId blob |
| `variants <path>` | 普通 | 七种路径写法归一性对比 |
| `snapshot [--pid N]` | 普通 | TCP 连接 + 归属进程 |
| `probe` | 普通 | 受控连接自检（回环 / 公网 / 直连 IP） |
| `dns` | 普通（会失败） | ETW 实时会话的权限探测 |
| `guard [--no-block] -- <exe>` | 管理员（`--no-block` 可普通） | 建规则、订阅事件、以子进程启动 |
| `selftest` | 管理员（4 项断言） | 全量自检，输出 PASS/FAIL 表 |

## 已免提权验证（2026-12-02，Windows 11 22621）

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 打开 WFP 动态会话 | `net_guard engine` | **成功**。未提权即可 `FwpmEngineOpen0` |
| 建阻断规则 | `net_guard guard -- <exe>` | **0x5 拒绝访问**。提权点是「建规则」，不是「开引擎」 |
| 路径归一 | `net_guard variants <path>` | 大小写、正斜杠、`.\`、`..\`、8.3 短名 **全部归一** 为同一 blob |
| junction | `appid <junction>\x.exe` | 与真实路径 **同一 blob**，链接被解析到 device 路径 |
| 扩展前缀 | `appid "\\?\C:\..."` | **取不到 appId**（0x2 找不到文件）。长路径必须先规范化 |
| 非 exe 文件 | `appid <任意文件>` | 可用。blob 就是该文件的 NT 路径 |
| appId blob 结构 | — | 首字节起即 UTF-16 路径（`5C 00` = `\`），未见头部；比对按字节或字符串即可 |
| TCP 快照 | `net_guard snapshot` | 1485 条可读（未提权）；部分进程路径为 `<无权限读取>` |
| 回环基线 | `net_guard probe` | `127.0.0.1:9223` 返回 **10061**（放行但无人监听，可作为回环放行的判据） |
| ETW 实时会话 | `net_guard dns` | `StartTraceW` 返回 **`0x5` 拒绝访问**。观测不能靠免提权绕开 |

结论：**规则按 appId 匹配在这个维度是可靠的**，不需要自己做路径拼接的等价判断；只要保证喂进去的路径能被 `FwpmGetAppIdFromFileName0` 解析成功。

## 提权验证（2026-12-02 已通过）

下面这条命令已在管理员 PowerShell 里跑通，原始结果记录在 [`network-activity.md`](./network-activity.md) 的「提权实测」。复现方式：

```powershell
$env:CARGO_TARGET_DIR = "$env:TEMP\netguard-target"   # 别落在 src-tauri 里，否则 tauri dev 会无限重建
cd D:\MY-Project\you-guan\src-tauri\net_guard
cargo build --release
$exe = "$env:CARGO_TARGET_DIR\release\net_guard.exe"

# 先用它自己当受控目标：建规则 → 起子进程 → 子进程做三个连接
& $exe guard -- $exe probe
```

### 期望输出与判读

```
[guard] 动态会话已建立
[guard] 目标 appId 已解析（N 字节）
[guard] 规范化路径: \device\harddiskvolumeX\...
[guard] IPv4 规则已建立，filterId = <非零>
[guard] IPv6 规则已建立，filterId = <非零>
[guard] 启动子进程: ...net_guard.exe probe
[guard] 事件订阅已建立
[probe] ...
    127.0.0.1:9223 失败 [10061] ...      ← 回环放行（无人监听，不是被拦）
    <IP>:443 失败 [10013] ...            ← 被规则拒绝，预期
    1.1.1.1:443 失败 [10013] ...         ← 直连 IP 也被拒，预期
[event] type=... proto=6 localPort=... remotePort=443 app=net_guard.exe
[guard] 会话关闭 OK，规则随之撤销
```

判读表：

| 现象 | 含义 |
| --- | --- |
| 两个公网目标都 `10013` | 规则生效，本阶段通过 |
| 公网目标 `0`（已建立） | 规则没命中：appId 与实际连接进程不一致，或层选错 |
| 回环也是 `10013` | 回环例外失效，编辑器会一起废掉 —— 这是必须修的阻塞项 |
| 建规则返回 `0x80320023` | `displayData.name` 为空，原型已修，若复现说明结构被改坏 |
| 建规则返回 `0x5` | 没提权运行 |
| `[event]` 一行都没有 | 事件订阅没生效或 `FwpmNetEventSubscribe0` 也要更高权限。`FWPM_NET_EVENT_HEADER1` 自带 `appId`，事件到了就能直接归属，不依赖 PID 反查 |

## 一条命令收尾

```text
$env:CARGO_TARGET_DIR = "$env:TEMP\netguard-target"
cd D:\MY-Project\you-guan\src-tauri\net_guard
cargo build --release
& "$env:TEMP\netguard-target\release\net_guard.exe" selftest
```

未提权跑是「通过 6 · 失败 0 · 跳过 4」，提权跑应当 10 项全通过。自检是黑盒的，调用的就是上面这些子命令，不另写一套逻辑。

自检的 10 项：规则建立、首包被拒、回环放行、丢弃事件、撤销恢复、JSONL 三段、IPC 授权、IPC 白名单、IPC 令牌、Job 连带终止。

## 自检覆盖不到的，仍是必测项

1. **强杀辅助进程**：

```text
Start-Process $exe -ArgumentList 'guard','--','cmd','/c','timeout','60'
Stop-Process -Name net_guard -Force
& $exe probe
```

两个公网目标应恢复可达。

2. **真实游戏 + 编辑器**：确认日文区域启动（`LeCreateProcess`）起的游戏仍在规则覆盖内，且 Cirno 编辑器 9223 连得上。这一步同时回答「游戏是否继承 Job Object」。
3. **同路径双开**：两个实例各起一局，用 `snapshot --pid` 对账，确认记录归属不串。

## 已知坑

- `CARGO_TARGET_DIR` 必须指到 `src-tauri` 之外，否则 `net_guard/target/` 会触发 tauri dev 的重建循环（`build.rs` 顶部注释里有同样的教训）。
- **提权重启必须把子命令补回去。** `run_attach` 收到的是 `args[2..]`，里面已经没有 `attach`。原样 `join` 转发给 `ShellExecuteEx`，提权进程的第一个参数就变成 `--exe`，走「未知子命令」`exit(2)`——规则一条都建不起来，而宿主只看到"授权了但超时"。这个坑的表现和"UAC 太慢"一模一样，靠日志里的 argv 才分得清。
- **`ShellExecuteEx` 要显式给 `lpDirectory`。** 不提权时 `CreateProcess` 用调用者 cwd，UAC 经 AppInfo 服务执行时空工作目录可能解析失败。
- **提权进程没有控制台，也没有日志。** 启动痕迹（原始 argv + 是否 admin）必须在 `main` 分派之前写进 `--log`，否则进程秒退时什么都留不下。
- `FwpmFilterAdd0` 要求 `displayData.name` 非空，否则 `FWP_E_NULL_DISPLAY_NAME`。
- 回环放行用的是 `FWPM_CONDITION_FLAGS` + `FWP_MATCH_FLAGS_NONE_SET`（标志取反），不是加 PERMIT 覆盖 BLOCK。
- 子进程必须由 guard 启动：规则匹配的是 appId，guard 自己的连接不受规则约束，不能拿它当验证对象。
