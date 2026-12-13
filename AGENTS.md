# Ranxin Dimension — AI 工作规则

全仓遵循四层架构、集中迁移及凭证单一来源。

## 1. 规则范围与读取顺序

- 开始任务先读本文件；修改子系统前，主动读取该目录及目标文件祖先目录中的 `AGENTS.md` / `AGENTS.override.md`，不要假定从根目录启动就会自动加载子目录规则。
- 系统、开发者指令和用户当前明确要求优先。同一目录存在 `AGENTS.override.md` 时使用它；子目录约定只适用于其子树，可细化本文件的默认约定，不能隐式放宽全局架构或安全边界。
- 下表中的领域标准是详细规则的唯一正文；本文件保留全局摘要。历史计划、经验归档和代码现状不自动授权架构例外。
- 发现规则矛盾或代码偏离标准，先核实适用范围，完成不依赖该决策的工作；影响后续实现且无法消解时，说明具体冲突后再询问用户。不要自行选择较宽松规定，也不要借机重构无关模块。

## 2. 按任务读取

本仓库也作为本地个人工作台。用户说“保存到工作台”（或同义表达）时，读取 [工作台规则](workbench/AGENTS.md)，根据当前内容自动判断任务、文件类型与保存位置，完成保存和登记后简短回报路径，不要求用户提供目录或运行命令。生成图片、制作独立 HTML 或管理创作产物前也读取该规则。正式业务代码与规则展示继续留在原有目录。

| 任务 | 必须先读 |
| --- | --- |
| 跨系统设计、Host/Gateway/Entry 路由、生命周期 | [架构规范](docs/standards/architecture.md) |
| Schema、迁移、数据库角色与权限 | [迁移规范](docs/standards/database-migrations.md) |
| Dockerfile、Compose、网络、健康检查 | [Docker 规范](docs/standards/docker架构标准.md) |
| 构建、发布、SSH 部署与回退 | [构建与发布规则](docs/guides/build-release.md) |
| 凭证、环境变量、`.env`、`.env.enc`、`env_file` | [凭证规范](docs/standards/secrets-management.md) |
| 登录、账号、JWT、鉴权策略、用户管理 | [统一鉴权](docs/standards/unified-auth.md) |
| 新建或重构前后端、API 模块 | [结构规范](docs/standards/backend-frontend-structure.md) |
| 前端项目 | [前端规范及分项入口](docs/preferences/frontend.md) |
| 新增直接依赖 | [依赖白名单](docs/standards/dependency-allowlist.md) |
| 新增或修改 MCP 服务或 Agent 能力接口 | [MCP 规范](docs/standards/mcp-service.md)、[HTTP Agent 规范](docs/standards/http-agent.md) |
| 新增子系统或执行常见工程流程 | [任务流程](docs/guides/ai-workflows.md)，以及涉及的领域标准 |
| 修改 AI 规则、登记经验或更新文档展示 | [规则编写指南](docs/guides/how-to-write-ai-rules.md)与 [版本及可视化约定](docs/guides/rule-visualization.md) |

Galgame 风格读 [设计偏好](docs/preferences/galgame-style.md)。[历史风格](docs/preferences/galgame-style-v1.md)、[tools 计划](docs/plans/ranxin-tools.md)、[control 计划](docs/plans/todo-control-app.md)、[历史修复清单](docs/spac/control-review-fix-spec.md)仅供背景参考。

新建界面或调整整体视觉时，写样式前确认选型。未选则查[设计目录](docs/rules/catalog.json)和适用说明；同组多套启用且适用时，在工作台 Vue 阅读器比较样张并请用户选定。已选则沿用；局部维护沿用当前视觉。备用稿仅供展示。

设计理念和样张是按需选用的参考。选定理念后，按实际内容选择构图、组件与动效。涉及视觉判断时，读取对应设计 Markdown 的适用说明及 Vue 阅读器入口，只预览本任务相关场景；业务需求与工程约束决定功能边界。

设计创作优先追求鲜明表达与探索空间，MD 和 HTML 都不套固定配方；大胆延展主题、重构场景与构图，按[创作自由约定](docs/guides/rule-visualization.md#设计创作自由与反同质化)执行。可靠性约束用于操作与数据，不用于把视觉磨成同一种安全模板。

## 3. 全局边界

### 架构与容器

- **[NEVER]** Host Nginx 和 Gateway 承载 `/api`、`/ws`、`/mcp` 等业务路径路由，或直接代理具体业务容器。Host 只做域名 → Gateway；Gateway 只做域名 → Project Entry。
- **[ALWAYS]** Project Entry 负责项目内部路由；内部 HTTP 服务仅通过 Entry 对外提供能力，不直接暴露公网。经授权的服务间 API 调用和所属数据库访问走内部网络。
- **[ALWAYS]** 子系统 Compose 声明接入 `ranxin-network`（`external: true`）；共享网络互调使用唯一容器名或显式唯一别名，禁止使用跨项目重名的裸 `server` 等别名。
- **[ALWAYS]** 内部 HTTP 服务监听 `80`，TLS 在 Host 终结；PostgreSQL 等非 HTTP 状态服务保留其原生协议端口。
- **[NEVER]** Dockerfile 从另一个由 Compose 并发构建的服务镜像提取产物；同一 Dockerfile 的 `COPY --from=builder` 正常允许。前端自带轻量 Web Server。
- **[ALWAYS]** 同一 Compose 项目内依赖状态服务时使用 `depends_on: condition: service_healthy`；跨项目依赖使用有界重试、退避和就绪检查，不伪造跨项目 `depends_on`。
- 使用 apt 的 Debian/Ubuntu 构建阶段分别配置镜像源；Alpine、scratch 及不执行 apt 的阶段不适用。

### 前端技术与自检

- **[ALWAYS]** 新建或迁移前端遵循固定技术栈及分层自检，通用组合式逻辑优先复用 VueUse。存量维护按前端规范执行。新增直接依赖前核对白名单，缺项须经用户确认。

### 数据与凭证

- **[NEVER]** 在业务代码或 Dockerfile 中硬编码初始化 DDL；业务 Schema 集中于 `infra/ranxin-data/migrations/`。新增业务 migration 必须注册 `BUSINESS_MIGRATIONS`。
- **[ALWAYS]** 迁移幂等且非破坏性；当前启动逻辑会重放已注册脚本，不得假定版本号意味着只执行一次。结构迁移与一次性数据修复按迁移规范区分。
- **[NEVER]** 业务服务跨库 JOIN；跨项目数据交互走所属服务 API 或 MQ。业务数据库账号仅持有所属库所需的 DML 权限。
- **[ALWAYS]** DB-Admin SQL 终端与导入按各自 SqlGuard 策略拦截危险语句；导入事务化、失败全量回滚，导出流式处理，导入导出走异步 Job Queue。
- **[NEVER]** 明文凭证、`.env` 或明文加密口令进入 Git、文档、命令输出或日志。本仓库禁止 `.env.example`；只有加密的 `.env.enc` 可作为入库凭证参照。
- **[ALWAYS]** `.env` 位于子系统根目录，通过 `env_file: - .env` 加载；共享 PG 凭证以 `infra/ranxin-data/.env` 为定义源，同步消费方连接串。缺少加密口令时报告未完成的加密步骤，不编造密钥。
- `.env.enc` 口令按凭证规范保存在根 `.env`，仅发布或明确授权的凭证维护时读取；根 `.env` 可加密为根 `.env.enc` 入库，明文不进 Git 或构建上下文。`DB_ADMIN_AES_KEY` 是独立运行时凭证。使用默认端口时删除变量行，禁止写 `PORT=`。

### 鉴权与关键操作

- **[ALWAYS]** ranxin-control 是统一认证中心；子系统登录代理 control，禁止新增独立用户表或本地密码登录，control 不可达时拒绝新登录，不设置本地账号回退。
- 采用当前共享 JWT 签名方案的子系统须配置一致的 `JWT_SECRET` 和 `CONTROL_URL=http://ranxin-control-server:80`；不复制凭证到规则文件。
- **[ALWAYS]** 密码使用现有密码哈希库的验证接口（control 为 `bcrypt::verify`）；需要直接比较密钥字节时，使用对应语言的恒定时间接口，如 Rust `subtle::ConstantTimeEq`。禁止用普通 `==` 校验秘密。
- **[ALWAYS]** 登录按 IP + 用户名限流，超限返回 429。管理界面要求身份与权限校验，默认只读，限制内网/堡垒机访问。
- 鉴权策略由明文 `auth-policy.toml` 管理；默认受保护，`secured_paths` 优先于应用公开白名单。健康检查和登录路径可豁免通用中间件，`/auth/me` 等处理器仍须自行验证 token；匹配规则和路径层级见统一鉴权标准。
- **[ALWAYS]** Gateway apply/rollback 使用 DB 事务、候选配置检查、文件原子替换及失败补偿；上线状态只在 apply 成功后更新，失败按现有契约回退 offline，重启后协调 pending 事件。
- **[NEVER]** 关键操作用 `window.confirm`，必须使用自定义或 UI 库 Dialog。关键写操作、SQL 查询和导出必须记录审计日志。

## 4. 工作范围与操作边界

- 开始修改前检查 `git status`，保留用户已有改动；仅修正本次任务引入的问题。发现历史违规时报告影响，不自动撤销用户代码或执行全仓重构。
- 阅读、编辑、可逆的本地验证可直接进行。提交、推送、远程部署/重启、执行真实数据库变更，须在当前任务已授权的范围内；已有明确授权时无需重复确认。SOP 是执行方法，不是额外授权。
- 删除数据卷、重置数据库、破坏性 SQL、覆盖远程历史只在用户明确授权该破坏性操作及目标后执行；修改密码不允许顺带清空数据卷。
- 远程发布使用本机 SSH 别名 `ranxin`（常规）与 `ranxinroot`（必要的系统管理），仓库统一为 `/home/ranxin/project/ranxin`；别名缺失时询问用户配置。按构建发布规则先加密再同步，远程仅拉取和执行，禁止直接编辑远程源码。
- 不读取、修改或解密与任务无关的凭证；需要凭证时只确认必需变量及缺失项，不回显内容。

## 5. 子系统导航

项目见 `projects.json`。应用放 apps，基础设施放 infra，独立项目放 projects，实验放 experiments。工程任务先用 `bun run ai:begin` 记录基线，完成后用 `bun run ai:report` 核对变更。

版本见清单和锁文件。

| 子系统 | 域名 | 实现与局部规则 |
| --- | --- | --- |
| ranxin-view | `ranxin.cc` / `blog.ranxin.cc` | [Actix + React + Rust MCP](apps/ranxin-view/AGENTS.md) |
| ranxin-agent-memory | `memory.ranxin.cc` | [Axum + Vue + Rust MCP](apps/ranxin-agent-memory/AGENTS.md) |
| ranxin-tools | `tools.ranxin.cc` | [Axum + Vue](apps/ranxin-tools/AGENTS.md) |
| ranxin-data | `data.ranxin.cc` | [PostgreSQL + Axum + Vue](infra/ranxin-data/AGENTS.md) |
| ranxin-control | `control.ranxin.cc` | [Axum + Vue](apps/ranxin-control/AGENTS.md) |
| ranxin-skill | `skill.ranxin.cc`（拟用） | [Axum + Vue + 本机 stdio MCP](apps/ranxin-skill/AGENTS.md) |
| ranxin-vault | `vault.ranxin.cc` | 规划中 |

## 6. 验证与交付

- 先明确受影响模块，在局部规则规定的目录运行相关构建/检查；API 路由和鉴权变更增加或运行针对成功、拒绝和边界情形的测试，不能仅以编译通过证明行为正确。
- **[ALWAYS]** 修改 `docs/` Markdown 或任一 `AGENTS.md` 时，同步 `visuals.json`、Vue 组件和目录关联；不适用时说明原因。按[版本约定](docs/guides/rule-visualization.md)同步版本索引。规则可视化在[工作台规则库](http://127.0.0.1:4320/rules)。
- 本地运行一次 `bun run rules:hook` 安装提交检查。整合已有自定义 hook。提交时检查暂存区快照，避免工作区通过而实际提交遗漏同步文件。
- 纯文档/规则变更运行 `bun run rules:sync`、`bun run rules:check`、`bun run workbench:app:check`、`bun run workbench:build` 和 `git diff --check`；在工作台 Vue 规则库预览并定位改动。不要启动业务服务或访问生产系统。
- 缺少依赖、数据库或运行环境时，准确说明未运行的检查及原因，不把未执行或失败检查报告为通过。
- 交付说明改了什么、验证结果、未验证项及必要后续操作；未获授权的发布动作列为后续步骤。
- 经验只在根因有证据且有复用价值时登记到 [排障归档](docs/troubleshooting/lessons-learned.md)，先去重并标注范围、版本与证据；单次正常拒绝或预期失败无需登记。全局规则升级与文档长度约束见规则编写指南。

