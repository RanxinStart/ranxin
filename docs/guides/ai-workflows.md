# AI 工程任务流程

本文把常见任务串联到 [根规则](../../AGENTS.md)和各领域标准。按任务读取相关章节；所有操作遵循已有授权范围，开发验证完成不意味着已授权提交、推送或部署。

## 1. 通用流程

1. 检查工作区现状，读取目标子系统的局部规则与触发的标准，确认任务范围。
2. 按现有技术栈完成最小必要改动；保留用户已有工作。
3. 在对应目录执行相关构建与行为验证，记录命令、结果及未能执行的原因。
4. 检查 diff 和文档一致性，交付可审阅结果；发布只在已授权时执行。

## 2. 新增子系统

1. 读取 [架构](../standards/architecture.md)、[Docker](../standards/docker架构标准.md)、[项目结构](../standards/backend-frontend-structure.md)；涉及数据库、鉴权或凭证时再读对应标准。
2. 创建独立前后端与 Project Entry；HTTP 服务内部使用 80，Entry 接入外部 `ranxin-network`。
3. 由 control 管理域名到 Entry 的映射，不向 Host/Gateway 添加业务路径。
4. 需要 Schema 时按 [迁移规范](../standards/database-migrations.md)增加并注册脚本；同项目依赖使用健康检查，跨项目依赖验证重试与就绪逻辑。
5. 按 [统一鉴权](../standards/unified-auth.md)接入 control，按 [凭证规范](../standards/secrets-management.md)维护加密配置参照。
6. 添加该子系统 `AGENTS.md`（实际工作目录、构建/测试命令、局部约定），更新根导航表；不写未经核验的“正在运行”状态。
7. 完成本地验证与规则检查；部署后的验证仅在部署已授权时执行。

## 3. Schema 变更

以 [数据库迁移规范](../standards/database-migrations.md)为唯一详细流程。开发阶段新增幂等脚本并注册，核查当前执行器的重放特性；部署阶段才由 DB-Admin 启动逻辑应用。不得用清空数据卷验证迁移，也不得把启动日志中的“completed”直接当作所有语句成功的证据。

## 4. Dockerfile / Compose

按 [Docker 规范](../standards/docker架构标准.md)检查独立构建、网络、HTTP 端口、状态服务健康检查、共享网络唯一寻址和各阶段包管理器。涉及 `env_file` 时读凭证规范。

在子系统目录可用 `docker compose -f docker-compose.yaml config --quiet` 做配置校验；它不启动容器，但需要被引用的本地环境文件存在。缺少文件时报告缺失条件，不为校验读取生产凭证或创建占位密码。不要输出展开后的敏感配置。

## 5. Gateway 与生命周期

1. 读取 [架构规范](../standards/architecture.md)，修改 control 的配置生成/应用逻辑，不直接维护生成文件作为事实来源。
2. 校验域名分发、候选配置验证、文件替换、DB 状态与失败补偿。
3. 使用隔离测试覆盖 apply 失败、rollback、pending 恢复，确认状态不会提前变更。
4. 实际 apply/reload 或容器重启仅在授权环境执行，报告已验证环境与后续动作。

## 6. 新建前端或 API

- 新建 Vue 项目按 [前端偏好](../preferences/frontend.md)，在目标新目录初始化；现有项目沿用已有框架与依赖。
- 模块结构、业务数据经 API 获取、审计和路由前缀遵循 [结构规范](../standards/backend-frontend-structure.md)。框架特有路由及中间件路径按实际挂载层核实，不套用其他框架写法。
- 保持健康检查和登录可达；`me`、登出和 token 验证等处理器各自校验必要身份。
- API 路由/鉴权变更验证成功、未授权、权限不足及相关边界；路由仅断言“非 404”不够，还要确认实际处理器和预期响应。
- 构建与测试在子系统规定目录运行；缺少测试运行器时记录，不借机升级整套工具链。

## 7. 凭证变更

详细流程见 [凭证规范](../standards/secrets-management.md)。仅在发布或明确授权的凭证维护时使用根目录工具；本地口令从根 `.env` 读取，不放进命令参数：

| 命令 | 行为 |
| --- | --- |
| `npm run env:lock -- --dir <子系统>` | 加密目标目录的明文；不指定目录时包含根配置与所有子目录 |
| `npm run env:lock -- --root-only` | 仅把根 `.env` 加密为可入库的根 `.env.enc` |
| `npm run env:unlock -- --root-only --password-stdin` | 首次克隆时由部署人经标准输入提供口令，恢复根配置 |
| `npm run env:unlock -- --dir <子系统>` | 解密目标目录；先核查已有明文，避免覆盖本地修改 |
| `node scripts/env-vault.js unlock --dir <子系统> --password-stdin` | 发布时从安全管道接收口令，不把值拼进远程命令 |
| `npm run env:rm` | 删除明文环境文件，执行前核对目标与已验证的加密备份 |

只改必需的配置；定向处理子系统时不改根配置，rm 保留根明文。根 `.env.enc` 可入库，根 `.env` 明文仍须被 Git 忽略；新环境首次解密需要外部提供已知口令。运行全仓工具前确认扫描影响，运行后核对变更文件。缺少口令时先完成代码/文档变更并报告加密待办，不索要或输出与任务无关的凭证。密码轮换保留数据库数据。

## 8. MCP 服务

按 [MCP 规范](../standards/mcp-service.md)创建 crate、配置 Entry、校验 Host/Origin、返回格式、身份传递与文件直传；在 control MCP 中心登记入口，客户端接入候选由管理 API 返回。登记元数据不自动部署服务或扩大授权。采集、工具组和限定 Key 变更需要联合验证 control、Runtime、项目 gate 与业务后端；先迁移和授权中心，再后端委托校验、MCP gate，最后开放管理界面和聚合入口。先完成本地检查与隔离的协议/权限测试；提交推送和服务器拉取重建是授权后的发布阶段。

## 9. 纯文档与规则

按 [规则编写指南](how-to-write-ai-rules.md)与 [版本及可视化约定](rule-visualization.md)维护完整正文、语义图示和引用。修改后生成独立 HTML 并自动归档版本，执行 `npm run rules:render`、`npm run rules:check` 与 `git diff --check`；交付最新展示链接并打开定位改动区。无需为此执行业务服务构建、真实迁移或部署。

## 10. 构建与发布

用户要求构建或发布时，先读 [构建与发布规则](build-release.md)。仅构建时运行局部检查，不读取部署口令或访问服务器；要求发布但未指定应用时，先核对服务器各服务实际镜像的创建时间、运行镜像 ID 与可核实的已部署提交，再结合代码、配置和迁移差异推导发布范围，证据足够时直接按已有授权执行。按变更分类判断数据库与依赖动作：无 Schema 变化不默认重启数据库，迁移变化则先重建 DB-Admin 迁移后端并核验 Schema，再切换相关应用。发布完成记录服务级版本与验证证据。
