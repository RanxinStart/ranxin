# Ranxin Universe (关于我的一切)

这里同时承载 Ranxin 各业务子系统和本地个人创作工作台。

## 项目管理

在仓库根目录运行 `bun run project:list` 查看项目，运行 `bun run project:changed` 只看本地有变更的目录。追加 `--json` 可供脚本读取。统计包含暂存、未暂存和未跟踪文件，跨目录移动按删除和新增分别计数。此处不推断线上部署状态或依赖影响。

[项目登记表](projects.json) 按顶层目录记录优先级和用途。P0 优先核对共享配置、网关、数据和认证，P1 管理业务应用、工作台和工程工具，P2 整理参考资料。目录优先级用于日常排序，紧急问题单独判断。

新增项目直接使用主仓库。创建顶层目录后在登记表中加入一项，例如 `"my-tool": [1, "个人工具"]`。运行 `bun run project:check` 检查登记、目录缺失和顶层项目内的独立 Git。工作台创作任务继续使用原清单。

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
```text
.
├── workbench/               # 本地创作任务、素材与浏览入口
├── ranxin-view/             # 博客与文档
├── ranxin-tools/            # 工具应用
├── ranxin-agent-memory/     # 记忆服务
├── ranxin-skill/            # 技能管理
├── ranxin-control/          # 统一认证与项目管理
├── ranxin-data/             # 数据设施与集中迁移
├── nginx-gateway/           # 域名级项目分发
├── docs/                    # 正式规则、参考及派生展示
└── scripts/                 # 工作台与工程工具
```

## 如何接入新的子项目？

按 [任务流程](docs/guides/ai-workflows.md)执行：创建独立 Entry、接入 external ranxin-network，由 control 管理域名到 Entry 的映射。构建和发布分别遵循已有授权，不直接编辑生成的 Gateway 配置。
