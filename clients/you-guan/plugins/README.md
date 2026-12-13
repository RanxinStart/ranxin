# plugins —— 引擎插件

每个子目录是一个独立插件，通过 `plugin.json` 声明能力，由主程序
（`src-tauri/src/tools/engine_plugin/`）以子进程方式调用。

契约与规范见 [`docs/standards/engine-plugin-api.md`](../docs/standards/engine-plugin-api.md)。

## 构建

插件是独立的 cargo 包（不属于 `src-tauri` 的工作区），需要单独编译：

```bash
npm run plugins:build            # 一次构建全部插件（release）
npm run plugins:build -- --debug # 只出 debug，开发期够用

# 或只编一个
cd plugins/vxace
cargo build            # 开发：宿主会自动回落到 target/debug
cargo build --release  # 发布
```

**插件没构建 = 引擎认不出来**。`engine_resolve` 在没有任何插件时会明确提示
先跑 `npm run plugins:build`，应用架构页的「插件清单」也会把缺 exe 的插件列进「被拒绝」。

## 为什么主程序不需要知道引擎细节

- 插件只做「认识这个引擎」：探测、解包、取词、回写的数据变换
- 宿主只做「有权动这个游戏」：进程、工作目录、备份、回滚、超时、崩溃隔离

新增引擎 = 在 `plugins/` 下加一个目录，**不需要改 `src-tauri` 任何代码**。

## 现有插件

| 目录 | 引擎 | RPC 能力 | 对外能力（provides） | 通道 | 生命周期 |
|---|---|---|---|---|
| `cirnojs` | RPG Maker MV/MZ | `probe`、`prepare`（读写走 `/game/*`、`/translate/*`） | 实时翻译 + 编辑器全套（11 项） | `live` | `managed` |
| `vxace` | RPG Maker VX Ace / VX / XP（RGSS） | `probe`、`unpack`、`collect`、`apply`、`bridge` | `engine.probe`、`archive.unpack`、`translate.file` + `editor.dashboard/actors/items/variables/switches` | `process` | `manual` |
| `krkr` | KiriKiri 2 / Z | 同上 | 同上 | `process` | `manual` |
| `rm2k` | RPG Maker 2000 / 2003 | 同上 | 同上 | `process` | `manual` |
| `wolf` | Wolf RPG Editor | 同上 | 同上 | `process` | `manual` |
| `srpg` | SRPG Studio | 同上 | 同上 | `process` | `manual` |
| `bakin` | RPG Developer Bakin | 同上 | 同上 | `process` | `manual` |
| `renpy` | Ren'Py | 同上 | 同上 | `process` | `manual` |
| `unity` | Unity | `probe` | `engine.probe` | `process` | `manual` |

`capabilities` 是 RPC 方法（怎么实现），`provides` 是用户能力（能做什么），
`channel` 说明能力由谁执行：`process` = 插件进程，`live` = 游戏内运行时通道，
`lifecycle` 说明补丁归谁管：`managed` = 宿主启动前装、退出后还原，`manual` = 用户手动装。

`cirnojs` 是 `managed` 的样本：`prepare` 只负责「把 index.html 改成带一行 script 的样子」
和「脚本放 www 还是根目录」，备份、清单、还原全部由宿主做。启动时自动装、退出自动还原，
用户不需要任何操作。

`cirno-js` 是**能力最全的基准插件**，但和其它插件完全同权：同一套发现、探测、
能力表，没有 id 保留，宿主里也没有 `builtin` 分支。它只声明 `translate.live` 而不声明
`translate.file` —— 同一个引擎的翻译要么走运行时，要么走文件回写，不会两条路并存。

`unity` 是**反向样本**：只声明 `engine.probe`，不提供解包 / 取词 / 回写。
引擎能被认出来，但翻译与编辑器页签会全部置灰并写明原因——能力门禁的真实效果。

`vxace` 是 `manual` 的样本：注入要替换整个归档（几十 MB），不能由启动流程悄悄做，
必须用户点「启用编辑器」。它是唯一带**运行时文件桥**的进程插件：`bridge` 把一段 Ruby 注入
`Data/Scripts.rvdata2`（归档 v3 原地替换），游戏启动后通过 `.youguan/req.txt`
交换数据；宿主再开一个本地 HTTP 代理，让前端 `cirno_*` 命令零改动。
地图网格、控制台、快捷键没有实现，所以不声明对应的 `editor.*`。

UI 只认 `provides`：引擎没有的能力，对应页签直接置灰并说明原因。

**验证等级**（各插件源码顶部也标注了）：

- 实测：`cirno-js`（MZ 部署版样本命中 `rpgmaker-mz`）、`vxace`（15 个归档；文件桥在真实 RGSS3 游戏上跑通 `/ping`、`/system`、`/actors`）、`krkr`（3 个真实 xp3，解包 2880 条目）、`unity`（64 位 IL2CPP 与 32 位 Mono 两个真实包命中，同机 MZ 包不误判）
- 仅合成夹具：`rm2k`、`wolf`、`srpg`、`bakin`、`renpy` —— 本机没有对应游戏，
  `apply` 的「同相对路径覆盖后引擎能读到」是各插件 plan.assumption 里写明的硬假设，
  首次使用请在游戏副本上验证

界面入口：侧边栏「应用架构」（`/architecture`）看扫描目录 → 识别 → 提供者 → 能力 → 插件五层；
翻译流程在「编辑器 → 翻译」页：有运行时通道的引擎走实时翻译，没有的自动内嵌文件翻译流程。

## 单独调试某个插件

插件就是普通命令行程序，一行一个 JSON：

```bash
cd plugins/vxace
echo '{"id":1,"method":"probe","params":{"gameDir":"D:/Games/Demo"}}' | ./target/debug/youguan-plugin-vxace.exe
```
