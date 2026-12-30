# Ranxin Dimension — AI 工作规则

仓内业务服务遵循四层架构、集中迁移及统一鉴权；全仓遵循凭证和操作授权边界。

## 1. 规则范围与读取顺序

- **[ALWAYS]** 每项任务开始前按[本机 AI 任务登记](docs/guides/ai-workflows.md#本机-ai-任务登记)执行 `ai:task add → claim`，包括纯问答、只读检查、单步修改和创作。已有任务沿用原 ID。登记时写工作台短标题与简述，完成时用 `done --summary` 写实际处理结果。
- 到目标路径按层查非空 `AGENTS.override.md` 或 `AGENTS.md`；从根启动不保证自动读到目标子树。`ai:context` 输出的是候选，不是全量阅读清单。
- 系统、开发者和用户当前明确要求优先。子树规则可细化默认约定，不能放宽适用的架构或安全边界。业务服务规范不外推到仅本机使用的工作台、离线创作或未接入业务运行时的独立工程；接入部署、数据或网络边界时读对应标准。
- 领域标准维护详细正文：根据本次任务先选下表入口，再只追读会改变当前判断或动作的相关章节；已继承的根规则不反向重读，页面普通引用不自动触发读取。计划、归档、验收记录和经验按问题查阅；旧的授权、发布或通过结论不代表本次授权、当前状态或待办。
- 发现规则矛盾或代码偏离标准，先核实适用范围，完成不依赖该决策的工作；影响后续实现且无法消解时，说明具体冲突后再询问用户。不要自行选择较宽松规定，也不要借机重构无关模块。

## 2. 按任务读取

本仓库也作为本地个人工作台。用户说“保存到工作台”（或同义表达）时，读取 [工作台规则](workbench/AGENTS.md)，根据当前内容自动判断任务、文件类型与保存位置，完成保存和登记后简短回报路径，不要求用户提供目录或运行命令。生成图片、制作独立 HTML 或管理创作产物前也读取该规则。正式业务代码与规则展示继续留在原有目录。接手登记工程或创作任务时按[工作台项目规则](workbench/PROJECT-RULES.md)定位，再读目标局部规则。

| 触发条件 | 阅读入口（只取相关章节） |
| --- | --- |
| 跨系统设计、Host/Gateway/Entry 路由、生命周期 | [架构规范](docs/standards/architecture.md) |
| Schema、迁移、数据库角色与权限 | [迁移规范](docs/standards/database-migrations.md) |
| Dockerfile、Compose、网络、健康检查 | [Docker 规范](docs/standards/docker架构标准.md) |
| 显式要求构建、发布或回退；普通局部检查不触发部署流程 | [构建与发布规则](docs/guides/build-release.md) |
| 凭证、环境变量、`.env`、`.env.enc`、`env_file` | [凭证规范](docs/standards/secrets-management.md) |
| 登录、账号、JWT、鉴权策略、用户管理 | [统一鉴权](docs/standards/unified-auth.md) |
| 新建或重构前后端、API 模块 | [结构规范](docs/standards/backend-frontend-structure.md) |
| 改动前端行为、布局或工具链 | [前端规范及分项入口](docs/preferences/frontend.md) |
| 新增直接依赖 | [依赖白名单](docs/standards/dependency-allowlist.md) |
| 根 Catalog 版本更新、跨项目依赖维护 | [统一依赖管理](docs/dependency-management.md) |
| 新增 Agent 能力、修改 HTTP Agent 接口或签名鉴权 | [HTTP Agent 规范](docs/standards/http-agent.md) |
| 已有本机 stdio MCP 维护，或用户明确重新启用旧远程链路 | [MCP 维护规范](docs/standards/mcp-service.md)；默认不新增、恢复或发布远程 MCP |
| 新增子系统或需要完整工程流程 | [任务流程](docs/guides/ai-workflows.md)，以及涉及的领域标准 |
| 新建界面或改变整体视觉方向 | [设计选择入口](docs/guides/rule-visualization.md#启用与本次选用)；局部修复沿用已有选择 |
| 修改 AI 规则、登记经验或更新文档展示 | [规则编写指南](docs/guides/how-to-write-ai-rules.md)与 [版本及可视化约定](docs/guides/rule-visualization.md) |

新建界面使用上表选型入口；已有选择沿用。同组多套适用参考尚未选定时说明取舍并请用户决定。参考稿中的「必须」「永远」、比例和场景数不能自动变成工程约束或新需求。

## 3. 全局边界

### 架构与容器

- **[NEVER]** Host Nginx 和 Gateway 承载 `/api`、`/ws`、`/mcp` 等业务路径路由，或直接代理具体业务容器。Host 只做域名 → Gateway；Gateway 只做域名 → Project Entry。
- **[ALWAYS]** Project Entry 负责项目内部路由；内部 HTTP 服务仅通过 Entry 对外提供能力，不直接暴露公网。经授权的服务间 API 调用和所属数据库访问走内部网络。
- **[ALWAYS]** 子系统 Compose 声明接入 `ranxin-network`（`external: true`）；共享网络互调使用唯一容器名或显式唯一别名，禁止使用跨项目重名的裸 `server` 等别名。
- **[ALWAYS]** 内部 HTTP 服务监听 `80`，TLS 在 Host 终结；PostgreSQL 等非 HTTP 状态服务保留其原生协议端口。
- **[NEVER]** Dockerfile 从另一个由 Compose 并发构建的服务镜像提取产物；同一 Dockerfile 的 `COPY --from=builder` 正常允许。前端自带轻量 Web Server。
- **[ALWAYS]** 同一 Compose 项目内依赖状态服务时使用 `depends_on: condition: service_healthy`；跨项目依赖使用有界重试、退避和就绪检查，不伪造跨项目 `depends_on`。

### 前端技术与自检

- **[ALWAYS]** 新建或迁移前端遵循固定技术栈及分层自检，通用组合式逻辑优先复用 VueUse。存量维护按前端规范执行。新增直接依赖前核对白名单，缺项须经用户确认。
- **[ALWAYS]** 同构卡片与条目列表的 item 使用 `min-width` / `max-width`（如 `min(20rem, 100%)` 与 `27rem`）配合 `flex-wrap: wrap` 或 `auto-fill` 自动布局，每行显示几个由容器实际宽度自动决定；禁止用 `w-1/3` 等百分比宽度、`grid-cols-*` 或断点媒体查询写死每行数量（单列纵向流、表格、导航与固定仪表盘拼版除外）。具体实现和验收从上表的前端分项入口进入样式规范。

### 数据与凭证

- **[NEVER]** 在业务代码或 Dockerfile 中硬编码初始化 DDL；业务 Schema 集中于 `infra/ranxin-data/migrations/`。新增业务 migration 必须注册 `BUSINESS_MIGRATIONS`。
- **[ALWAYS]** 迁移幂等且非破坏性；当前启动逻辑会重放已注册脚本，不得假定版本号意味着只执行一次。结构迁移与一次性数据修复按迁移规范区分。
- **[NEVER]** 业务服务跨库 JOIN；跨项目数据交互走所属服务 API 或 MQ。业务数据库账号仅持有所属库所需的 DML 权限。
- **[NEVER]** 明文凭证、`.env` 或明文加密口令进入 Git、文档、命令输出或日志。本仓库禁止 `.env.example`；只有加密的 `.env.enc` 可作为入库凭证参照。
- **[ALWAYS]** `.env` 位于子系统根目录，通过 `env_file: - .env` 加载；共享 PG 凭证以 `infra/ranxin-data/.env` 为定义源，同步消费方连接串。缺少加密口令时报告未完成的加密步骤，不编造密钥。
- 根明文、解密口令及默认值按 [凭证规范](docs/standards/secrets-management.md) 管理；仅发布或明确授权的凭证维护时读取必要项，不编造或回显凭证。

### 鉴权与关键操作

- **[ALWAYS]** ranxin-control 是统一认证中心；子系统登录代理 control，禁止新增独立用户表或本地密码登录，control 不可达时拒绝新登录，不设置本地账号回退。
- **[ALWAYS]** 密码使用现有密码哈希库的验证接口（control 为 `bcrypt::verify`）；需要直接比较密钥字节时，使用对应语言的恒定时间接口，如 Rust `subtle::ConstantTimeEq`。禁止用普通 `==` 校验秘密。
- **[ALWAYS]** 登录按 IP + 用户名限流，超限返回 429。业务管理界面要求身份与权限校验，默认只读，限制内网/堡垒机访问。
- 鉴权默认受保护；`secured_paths` 优先，公共入口不免除处理器自身的必要身份校验。详见 [统一鉴权](docs/standards/unified-auth.md)。
- Gateway apply/rollback 须覆盖事务、候选配置校验、原子替换和失败补偿；不得提前宣告上线。详见 [架构规范](docs/standards/architecture.md)。
- **[NEVER]** 关键操作用 `window.confirm`，必须使用自定义或 UI 库 Dialog。关键写操作、SQL 查询和导出必须记录审计日志。

## 4. 工作范围与操作边界

- 开始修改前检查 `git status`，保留用户已有改动；仅修正本次任务引入的问题。发现历史违规时报告影响，不自动撤销用户代码或执行全仓重构。
- 阅读、编辑、可逆的本地验证可直接进行。**[ALWAYS]** 写入任务完成并验证后，按[任务完成提交](docs/guides/ai-workflows.md#任务完成提交)只提交本次任务自己产生且允许入库的改动，无需再次询问；用户明确要求不提交时除外。推送、远程部署/重启、真实数据库变更仍须有对应授权，默认不执行。
- 删除数据卷、重置数据库、破坏性 SQL、覆盖远程历史只在用户明确授权该破坏性操作及目标后执行；修改密码不允许顺带清空数据卷。
- 远程发布仅按 [构建与发布规则](docs/guides/build-release.md) 在授权目标执行；远程源码只拉取，不直接编辑。
- 不读取、修改或解密与任务无关的凭证；需要凭证时只确认必需变量及缺失项，不回显内容。

## 5. 子系统导航

[projects.json](projects.json) 是项目清单。只读任务用 `--read-only`，不占写入路径。写入任务领取时自动建基线，结束前执行 `bun run ai:report <entry.baseline>`，不重复 begin。

局部入口：[view](apps/ranxin-view/AGENTS.md)、[memory](apps/ranxin-agent-memory/AGENTS.md)、[tools](apps/ranxin-tools/AGENTS.md)、[data](infra/ranxin-data/AGENTS.md)、[control](apps/ranxin-control/AGENTS.md)、[skill](apps/ranxin-skill/AGENTS.md)、[工作台](workbench/AGENTS.md)。

## 6. 验证与交付

- 先明确受影响模块，在局部规则规定的目录运行相关构建/检查；API 路由和鉴权变更增加或运行针对成功、拒绝和边界情形的测试，不能仅以编译通过证明行为正确。
- 修改规则库文档时，同步正文、语义数据、目录关联和版本索引；现有组件不能表达变化时才改 Vue。详见 [版本与可视化](docs/guides/rule-visualization.md)。
- 纯文档或数据变更跑 `rules:sync`、`rules:check` 和 `git diff --check`；相关页面可用时核验改动区。只有读写链路、渲染代码或配置发生变化时才加工作台检查与构建。不启动业务服务或访问生产。
- 缺少依赖、数据库或运行环境时，准确说明未运行的检查及原因，不把未执行或失败检查报告为通过。
- 交付说明改了什么、验证结果、未验证项及必要后续操作；未获授权的发布动作列为后续步骤。
- 经验只在根因有证据且有复用价值时登记到 [排障归档](docs/troubleshooting/lessons-learned.md)，先去重并标注范围、版本与证据；单次正常拒绝或预期失败无需登记。全局规则升级与文档长度约束见规则编写指南。
