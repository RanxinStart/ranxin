# Ranxin Universe (关于我的一切)

这里统一管理业务子系统、开发包、桌面客户端与本地工作台。使用同一份 Git 历史，各项目保留自己的锁文件和构建边界。

## V4 工作区

运行 `bun run workbench:dev` 打开[开发工作台](http://127.0.0.1:4311/)。已构建的本地版本可用 `bun run workbench:start` 在 [4320](http://127.0.0.1:4320/) 预览。按 [V4 原始清单](docs/archive/v4/V4-CHECKLIST.md) 逐项验收。功能入口、Archify 扫描与限制见 [V4 报告](docs/archive/v4/V4.md)。

| 目标 | 在根目录执行 |
|---|---|
| 创建普通项目和登记已有源码 | `bun run project:new experiments/sandbox "实验项目"`、`bun run project:register projects/my-tool "我的工具"` |
| 新建独立 Tauri 客户端并登记 | `bun run client:new notes-desk "桌面笔记"` |
| 识别项目及检查命令 | `bun run project:scan`、`bun run ai:context tools` |
| 本地启动前端、构建或测试 | `bun run dev tools`、`bun run build control`、`bun run test rcli` |
| 检查本地改动 | `bun run check:changed`，追加 `--related` 时反向遍历依赖 |
| 记录任务边界 | `bun run ai:begin task1`，完成后运行 `bun run ai:report task1` |
| [比较 AI 基线](http://127.0.0.1:4320/baselines) | `bun run ai:report task1 task2`，不写第二个名称时比较当前文件 |
| 从路径或变更定位项目 | `bun run ai:context workbench/web/src/AppRoot.vue`、`bun run ai:context --changed` |
| 查看和移除本地基线 | `bun run ai:snapshots`、`bun run ai:remove task1` |
| 逻辑归档和恢复 | `bun run project:state rcli archived`、`bun run project:state rcli active` |
| 输出关系和诊断 | `bun run project:graph`、`bun run project:health` |

所有项目命令在本机运行。使用前先在对应项目安装依赖，Rust 命令需要 Cargo。归档只改变登记状态，不移动或删除文件。

## AI 任务与检查范围

先记录基线，再按目标路径查阅规则。以下示例用同一个任务名串起改动前后的检查。

```powershell
bun run ai:begin view-mcp-01
bun run ai:context apps/ranxin-view/mcp-doc/src/main.rs
# 完成改动后，核对变更、预览检查计划，再执行
bun run ai:report view-mcp-01
bun run check:changed --since view-mcp-01 --plan --json
bun run check:changed --since view-mcp-01 --strict
```

- **规则范围**　`ai:context --changed` 按工作区实际变更路径合并祖先规则和领域标准，同目录优先采用 `AGENTS.override.md`。结合命中理由和任务意图补查跨系统设计、新增依赖等要求。局部规则仅适用于对应子树。
- **并行任务**　`ai:begin` 省略名称会生成唯一 ID，显式名称不可重复。并行时请保存并传入各自的 ID。基线记录工作树文件指纹，无法区分作者、隔离同期改动或识别仅暂存状态的变化。敏感文件、部分隐藏路径和链接会跳过，超过 2 MB 的文件只比较大小与修改时间。创建基线需要本地文件系统支持硬链接。
- **提交范围**　用 `bun run check:changed --base HEAD~1 --head HEAD --plan --json` 查看最近一次提交的检查计划。登记与命令取自当前检出。执行时去掉 `--plan`，确保工作区干净且目标提交为当前 HEAD。
- **结果判断**　`--plan` 只预览。看到 `no-changes` 时没有执行检查。检查失败返回非零，`--strict` 还会在存在未覆盖项或平台、工具不可用时返回非零。工程工具回归测试可运行 `bun run workspace:test`。

## 项目管理

[项目管理](http://127.0.0.1:4320/registry) 用于在仓内创建项目、登记已有目录、编辑说明、域名、优先级、待办与归档状态。已有外部项目需先核对来源与凭证，将干净源码放到 projects/ 或 experiments/，再登记。部署标记仅作说明，不触发发布。

在仓库根目录运行 `bun run project:list` 查看项目，运行 `bun run project:changed` 只看本地有变更的目录。追加 `--json` 可供脚本读取。统计包含暂存、未暂存和未跟踪文件，跨目录移动按删除和新增分别计数。此处不推断线上部署状态或依赖影响。

[项目登记表](projects.json) 按目录记录优先级、用途、分类和可选状态。P0 优先核对共享配置、网关、数据和认证，P1 管理业务应用、工作台和工程工具，P2 整理参考资料。目录优先级用于日常排序，紧急问题单独判断。

新增项目直接使用主仓库。独立开发包和桌面项目分别放在 packages 与 clients 下，运行 `bun run project:register packages/my-tool "个人工具"` 登记已有目录。运行 `bun run project:check` 检查登记、目录缺失、重复包名和项目内的独立 Git，跳过隐藏目录与常见构建产物。工作台创作任务继续使用原清单。

## 个人工作台

日常图片、独立 HTML 和附件按任务保存，支持草稿、选用、归档、废稿及待落盘登记。

```powershell
bun run workbench -- new personal-home --title "个人主页探索"
bun run workbench:dev
```

运行后在本机浏览工作台应用，或阅读 [使用与备份说明](workbench/README.md)。AI 创作前读取 [工作台规则](workbench/AGENTS.md)。应用实时读取清单，无需生成静态浏览页；原始素材默认不进 Git，需要单独备份。

## 架构说明
线上流量遵循 Host Nginx → Gateway → Project Entry → 内部服务。Host 和 Gateway 仅按域名转发，业务路径由各项目 Entry 管理。完整约定见 [架构规范](docs/standards/architecture.md)。

## 目录结构

[工作台说明](workbench/README.md) · [归档索引](docs/archive/README.md) · [运维脚本](scripts/ops/)

```text
.
├── workbench/               # 本地创作任务、素材与浏览入口
├── clients/                 # 柚罐与 Tauri 桌面模板
├── packages/                # fn-component-gen 和 rcli
├── apps/                    # view、tools、agent-memory、skill、control，保留 ranxin- 前缀
├── infra/                   # nginx-gateway、ranxin-data
├── projects/                # 独立个人项目
├── experiments/             # 实验性项目
├── docs/                    # 工程规则、参考与历史归档
└── scripts/                 # 工作台与工程工具
```

## 如何接入新的线上子系统？

按 [任务流程](docs/guides/ai-workflows.md)执行：创建独立 Entry、接入 external ranxin-network，由 control 管理域名到 Entry 的映射。构建和发布分别遵循已有授权，不直接编辑生成的 Gateway 配置。
