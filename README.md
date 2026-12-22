# Ranxin Universe (关于我的一切)

![燃芯工作台桌面](workbench/docs/desktop-screenshot.png)

这里统一管理业务子系统、开发包、桌面客户端与本地工作台。使用同一份 Git 历史，各项目保留自己的锁文件和构建边界。

## 开发工作区

工作台的日常双击入口、热更新和网页开发方式统一见 [工作台使用说明](workbench/README.md#启动工作台)。历史单仓迁移验收见 [V4 报告](docs/archive/v4/V4.md)。

| 目标 | 在根目录执行 |
|---|---|
| 创建普通项目和登记已有源码 | `bun run project:new experiments/sandbox "实验项目"`、`bun run project:register projects/my-tool "我的工具"` |
| 新建独立 Tauri 客户端并登记 | `bun run client:new notes-desk "桌面笔记"` |
| 识别项目及检查命令 | `bun run project:scan`、`bun run ai:context tools` |
| 本地启动前端、构建或测试 | `bun run dev tools`、`bun run build control`、`bun run test rcli` |
| 检查本地改动 | `bun run check:changed`，追加 `--related` 时反向遍历依赖 |
| [登记每项 AI 任务](docs/guides/ai-workflows.md#本机-ai-任务登记) | 开始前 `ai:task add`、`claim`，完成后 `done --summary` |
| [比较 AI 基线](http://127.0.0.1:23600/baselines) | `bun run ai:report task1 task2`，不写第二个名称时比较当前文件 |
| 从路径或变更定位项目 | `bun run ai:context workbench/web/src/AppRoot.vue`、`bun run ai:context --changed` |
| 查看和移除本地基线 | `bun run ai:snapshots`、`bun run ai:remove task1` |
| 逻辑归档和恢复 | `bun run project:state rcli archived`、`bun run project:state rcli active` |
| 输出关系和诊断 | `bun run project:graph`、`bun run project:health` |

所有项目命令在本机运行。使用前先在对应项目安装依赖，Rust 命令需要 Cargo。归档只改变登记状态，不移动或删除文件。

## AI 任务与检查范围

所有任务开始前都要登记并领取。问答或只读检查用 `--read-only` 替代路径，无需基线比较。写入任务使用领取时返回的基线。

```powershell
bun run ai:task add view-mcp-01 "文档服务" apps/ranxin-view/mcp-doc --display "维护文档服务" --summary "更新文档服务并检查影响范围"
$task = bun run ai:task claim view-mcp-01 reviewer | ConvertFrom-Json
bun run ai:context apps/ranxin-view/mcp-doc/src/main.rs
# 完成改动后，核对变更、预览检查计划，再执行
bun run ai:report $task.entry.baseline
bun run check:changed --since $task.entry.baseline --plan --json
bun run check:changed --since $task.entry.baseline --strict
# 核对实际结果后再完成
bun run ai:task done view-mcp-01 reviewer --summary "已更新文档服务并核对影响范围"
```

- **规则范围**　`ai:context --changed` 按工作区实际变更路径合并祖先规则和领域标准，同目录优先采用 `AGENTS.override.md`。结合命中理由和任务意图补查跨系统设计、新增依赖等要求。局部规则仅适用于对应子树。
- **并行任务**　`ai:begin` 省略名称会生成唯一 ID，显式名称不可重复。并行时请保存并传入各自的 ID。基线记录工作树文件指纹，无法区分作者、隔离同期改动或识别仅暂存状态的变化。敏感文件、部分隐藏路径和链接会跳过，超过 2 MB 的文件只比较大小与修改时间。创建基线需要本地文件系统支持硬链接。
- **提交范围**　用 `bun run check:changed --base HEAD~1 --head HEAD --plan --json` 查看最近一次提交的检查计划。登记与命令取自当前检出。执行时去掉 `--plan`，确保工作区干净且目标提交为当前 HEAD。
- **结果判断**　`--plan` 只预览。看到 `no-changes` 时没有执行检查。检查失败返回非零，`--strict` 还会在存在未覆盖项或平台、工具不可用时返回非零。工程工具回归测试可运行 `bun run workspace:test`。

## 多代理任务队列

[工作台 AI 任务](http://127.0.0.1:23600/baselines) 只读展示任务、冲突和基线比较。各代理通过同一检出的 CLI 协调写入范围。建议按任务拆分目录或文件，路径可写多个，单独的 `.` 表示整个仓库。

```powershell
bun run ai:task add view-01 "核对文档服务" apps/ranxin-view/mcp-doc --display "核对文档服务" --summary "核对并修正文档服务入口"
bun run ai:task assign view-01 reviewer
$claim = bun run ai:task claim view-01 reviewer | ConvertFrom-Json
bun run ai:task list
# 用领取结果中的 entry.baseline 核对同期改动和检查结果
bun run ai:report $claim.entry.baseline
bun run check:changed --since $claim.entry.baseline --strict
bun run ai:task coverage
# 确认改动已验收后，再手动标记完成
bun run ai:task done view-01 reviewer --summary "已核对并修正文档服务入口"
bun run ai:task history view-01
```

- `assign` 可选，允许在排队时改派。用 `next reviewer` 代替指定任务的 `claim`，按入队顺序领取未分配或已分给自己的首个无冲突任务。写入任务领取时自动建立独立的 `queue-` 基线，重领时重新建立。路径使用相对仓库根的名称，忽略大小写，目录与后代互斥，拒绝穿越、链接和通配符。只读和排队任务不占用路径。
- 进行中的任务默认租约两小时，`renew view-01 reviewer` 延长，`release view-01 reviewer` 退回队列并解除分配。到期后依旧占用路径，确认原代理停工后由协调者运行 `recover view-01 coordinator` 回收，历史记录保留旧代理、基线和回收人。`cancel view-01 reviewer` 取消任务，`done` 与 `cancel` 均为终态。所有子命令均以 `bun run ai:task` 开头。
- `ai:report` 会列出同期工作树变化，可能包含其他任务。队列根据领取时登记的路径及其后代判断归属。两个任务同时领取后，如果只改了 B 的文件，A 的基线即使看到了变化，也不会因此计为已检查。
- `bun run ai:task coverage` 和工作台按全部任务统计，`covered` 表示本次领取基线的最新本地记录中，有归属该任务的文件变更，且至少一项对应检查实际执行并返回退出码。失败也算已执行。其他任务的检查、无归属证据的旧记录及导入结果均不计入。重新领取会使用新基线，后续改动需重跑。任务状态由人员或代理声明，完成标记不会自动执行检查、提交或部署。
- 本机代理名是协作标签，同一账户可以指定任意标签。命令检查分配关系，无法阻止绕过工具直接写文件，也不会启动代理或跨检出调度。请勿输入凭证或敏感描述。队列记录位于 `workbench/.local/task-queue/`，依靠本地硬链接原子追加，勿手工修改日志。异常退出可留下未关联的快照，核对历史后再用 `ai:remove` 移除。

## 持续集成与检查记录

运行 `bun run ci:changed --base HEAD~1 --head HEAD` 严格检查干净检出的提交范围，或用 `bun run ci:changed --since <基线ID>` 核对本地工作树。可选 `--related` 包含反向依赖。默认复用本机依赖，`--install` 按锁文件安装目标依赖，会替换目标 node_modules，仅用于隔离环境。

根 `.cnb.yml` 面向可信的 v4 push，比较 `CNB_BEFORE_SHA` 与 `CNB_COMMIT`，新分支全零基准检查完整树。无基准、目标与 HEAD 不符或检出不干净时拒绝执行。无变更返回 `no-changes`。本地执行 `ci:changed` 和 `check:changed` 的结果保存在 `workbench/.local/check-results/`，预览不记。CI 输出精简 JSON，不向外发布产物。若要查看 CNB 历史，请将日志中的独立 JSON 行保存至 `workbench/.local/check-inbox/<结果ID>.json`，执行 `bun run ci:changed --import <结果ID>`。只允许导入 CNB 提交范围记录，结果 ID 为 UUID，导入记录带 imported 标记，不关联本地任务。

## 项目管理

[项目管理](http://127.0.0.1:23600/registry) 用于在仓内创建项目、登记已有目录、编辑说明、域名、优先级、待办与归档状态。已有外部项目需先核对来源与凭证，将干净源码放到 projects/ 或 experiments/，再登记。部署标记仅作说明，不触发发布。

在仓库根目录运行 `bun run project:list` 查看项目，运行 `bun run project:changed` 只看本地有变更的目录。追加 `--json` 可供脚本读取。统计包含暂存、未暂存和未跟踪文件，跨目录移动按删除和新增分别计数。此处不推断线上部署状态或依赖影响。

[项目登记表](projects.json) 按目录记录优先级、用途、分类和可选状态。P0 优先核对共享配置、网关、数据和认证，P1 管理业务应用、工作台和工程工具，P2 整理参考资料。目录优先级用于日常排序，紧急问题单独判断。

新增项目直接使用主仓库。独立开发包和桌面项目分别放在 packages 与 clients 下，运行 `bun run project:register packages/my-tool "个人工具"` 登记已有目录。运行 `bun run project:check` 检查登记、目录缺失、重复包名和项目内的独立 Git，跳过隐藏目录与常见构建产物。工作台创作任务继续使用原清单。

## 个人工作台

日常图片、独立 HTML 和附件按任务保存，支持草稿、选用、归档、废稿及待落盘登记。

启动与备份见[工作台使用说明](workbench/README.md)。AI 创作前读取[工作台规则](workbench/AGENTS.md)。原始素材默认不进 Git，需要单独备份。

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
