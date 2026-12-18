# MCP 中心：实现、验收与发布顺序

> **方向调整（2026-12-18）**：用户明确后续不再投入 MCP 相关建设，项目方向转向 HTTP API。本文及既有 MCP 计划/源码仅作历史与已发布能力的记录，不再新增功能、改造或发布；不删除现有实现，也不影响已在运行的服务。新能力统一走 HTTP API。

2026-11-02。用户确认原型、完成开发后，明确授权推进至部署。本次已完成生产发布与只读验收；本文记录实现边界、验证证据和回退依据。

交互说明：[实现范围与调用链](http://127.0.0.1:4311/rules/mcp-center-plan#scope)。原型与验收图保存在工作台 `ranxin-mcp-center-prototype`，正式源码位于 control、view、memory 和 data。

## 1. 已实现的范围

| 能力 | 实际行为 |
| --- | --- |
| 服务注册 | 项目归属、HTTPS 入口、canonical resource、target、启停、唯一标识；变更路由后旧快照待复核 |
| 工具同步 | 独立 Runtime 手动 / 周期采集，分页、JSON / SSE、旧版初始化及会话清理；租约重试、原子快照、失败保留旧目录 |
| 工具策略 | 明确的 scope 映射和启停；已知内置工具使用明确白名单，未知工具须人工配置；Schema 改变后停用待复核 |
| 虚拟工具组 | 成员编辑、命名空间、独立接入地址、标准 tools/list / tools/call、分页与 tools/search 扩展 |
| 客户端 Key | MCP 中心创建限定 resource / target / scopes / 到期日的 Key；原权限轮换、撤销、使用记录、接入配置 |
| OAuth | 复用现有 PKCE、令牌和用户体系；已配置资源、明确映射的服务资源与工具组资源由统一 API 返回 |
| 身份与审计 | 原用户、客户端、代理执行者、授权与执行结果分开保存；不保存工具参数、结果正文或凭证明文 |

日常 API Key 能力全部收拢到 MCP 中心的“访问凭证”。Root Key 在这里仅显示引用，高级维护位于超级管理员的 `/system-credentials`；Root 轮换与审计同一事务提交。`/api-keys` 旧链接跳转 MCP 中心，原 OAuth 用户页面保留兼容入口。

## 2. 管理和执行边界

流量仍为 Host → Gateway → Project Entry。Host 和 Gateway 不增加业务路径规则。control Entry 将 `/mcp/profiles/{slug}` 与对应的 protected-resource 元数据转发到独立 Runtime，其余管理 API 仍由 control 后端处理。

Runtime 是 control 下的独立 Rust crate / 容器，按 model、service、handler、router、state、config 分层。使用 UID 10001、只读文件系统、移除 Linux capabilities；不继承 control 的 `.env`、数据库凭证、JWT 签名密钥、Docker socket、SSH 或项目写挂载。control 每次启动生成新的临时内部 capability 文件，以 UID 10001 / 0400 原子发布；Runtime 只读挂载，每次内部请求重新读取。这个随机值仅授权内部 MCP 作业、计划和完成接口，不能作为管理登录凭证，不需要新增入库秘密。

下游地址从所属项目的唯一内部 Entry 名称和端口生成，并携带注册的公开 Host；拒绝任意 IP、URL 重定向和任意外部采集地址。服务登记不部署容器，不改变原业务地址。

## 3. 权限与身份链

1. 客户端提交自己的限定 Key 或 OAuth token，绑定聚合资源；工具组只组织候选工具。
2. control 取用户当前角色、客户端授权、工具组当前成员、工具启停 / 最新 scope / 快照状态的交集。
3. control 签发 60 秒、限资源 / target / 工具 / scope / 用途的随机委托，数据库只保存哈希。Runtime 不获取 Root Key 明文。
4. 项目 MCP gate 校验委托后，为该请求构建独立 BackendClient；不使用 task-local 或全局可变凭证。
5. 后端优先校验 `X-MCP-Delegation`，重新检查来源 Key 版本、到期 / 撤销 / 用户状态、OAuth 授权和当前成员策略。无效委托不能回退成服务 Root 身份。
6. 后端委托还绑定既有配置明确认可的后端资源身份，并限制工具允许访问的 API 方法和路径；其他资源上同名的 scope 不能转成该后端的权限。保留原用户名和用户 ID。授权成功、下游失败、参数拒绝、取消与运行中断分别记录。

旧 Key 明确保留为 legacy，不推断权限；新 Key 必须显式授权。旧的无目标 `/api/api-keys/verify` 只接受 legacy，新限定 Key 无法绕过目标校验。用户角色下降、Key 轮换 / 撤销、到期或工具组移除成员都会影响后续委托验证。工具组不能扩大 scope，跨资源 OAuth token 不直接透传给下游。

博客保留 `target: photo`，增加 `/mcp/doc` 和 `/mcp/photo` 别名；路径和 Header 冲突或未知 target 默认拒绝。别名仍使用服务已有的 canonical OAuth resource，不创建第二套用户和授权。记忆保留原 `/mcp` 与 `/mcp/`。

## 4. 协议和资源边界

聚合入口支持 Streamable HTTP 的 tools 能力，接入版本为 2025-03-26、2025-06-18、2025-11-25；入站无状态。**不宣告完整 2026-07-28、resources、prompts、sampling 或交互式反向请求能力。** 对不支持的方法和版本明确拒绝，不以新版规范存在代替实际实现。

下游先尝试 `server/discover`，兼容显式 initialize / initialized、Mcp-Session-Id、JSON 与 SSE 最终结果；每次调用独立会话，完成后清理。入口核对可选 Mcp-Method / Mcp-Name 与正文，命名空间在下游转回原工具名称。写调用不自动重试。

目录按调用者实时过滤、稳定排序，每页 100 项；游标绑定目录内容，目录变更要求重新分页。`tools/search` 是可选检索扩展，标准 tools/list 始终可用。命名冲突拒绝调用，避免路由到同名工具。

采集限制 50 页、2000 工具、合计 6 MiB、单工具 1 MiB；HTTP 和整体作业有超时。全部页面验证后才替换快照，并保留未改变工具的 ID 与人工权限映射。Schema 改变会停用工具；无效 / 中断 / 部分分页不覆盖旧快照。执行使用 JSON Schema 校验输入，支持显式取消，运行中断由控制面标记 abandoned。

## 5. 数据与管理接口

`V__1.5.0__mcp_registry.sql` 与 `V__1.6.0__mcp_governance.sql` 位于 ranxin-data，均注册进 BUSINESS_MIGRATIONS。新增服务、工具、工具组、采集作业、哈希委托、调用记录，以及 Key 的 grants / expires_at / revision；业务服务不执行 DDL。

同一 canonical resource + target 对应一份登记；路径别名不重复登记。发布前检查旧登记是否存在重复身份。启停是目录和聚合状态，不能替代停止容器或撤销直接访问凭证。注销清除快照和关联成员，保留审计与调用历史。

| 管理 API | 权限和作用 |
| --- | --- |
| `/api/mcp/services`、`/{id}` | 已登录读取；超级管理员创建 / 编辑 / 注销 |
| `/api/mcp/tools`、`/{id}/policy` | 已登录读取；超级管理员维护权限策略 |
| `/api/mcp/services/{id}/sync-config`、`/sync` | 超级管理员引用服务凭证、配置周期、排队 |
| `/api/mcp/profiles`、`/{id}` | 已登录读取；超级管理员维护成员和入口 |
| `/api/mcp/jobs`、`/calls` | 作业状态、调用分页；普通用户只能查看自己的调用 |
| `/api/mcp/connection-targets` | 统一返回登记服务、已有资源候选及工具组接入配置 |
| `/api/api-keys/{id}/rotate` | 超级管理员事务轮换客户端 Key，继承授权和剩余有效期 |

内部 `/internal/mcp/*` 不经 Entry 暴露，需临时 capability；`/api/mcp/authorize` 与 `/backend/verify` 只校验提交者自己的凭证或短时委托，不提供管理权限。管理关键操作均使用自定义对话框并写审计，秘密响应 no-store。

## 6. 验收证据

已在本机独立 PostgreSQL 18 测试库运行真实注册、完整同步、权限、调用和 OAuth 集成测试，未读取生产 `.env` 或连接生产数据库。测试库分别为 ranxin_mcp_test 与 ranxin_oauth_test；OAuth 使用 DML 账号验证，不执行 DB-Admin 启动逻辑。

- 注册：201、重复 409、编辑与注销、匿名拒绝、普通角色写拒绝、迁移重放和审计回滚。
- 授权：跨资源 / target / 写权限拒绝、无目标接口无法接受限定 Key、轮换 / 撤销传播、成员移除、后端 API 方法与路径限制。
- Runtime：真实 PG 作业、两页采集、SSE CRLF / 空事件 / 最终结果、会话 Header、Schema 参数拒绝、工具组目录过滤、调用成功 / 拒绝 / 失败、取消和审计。
- 身份：博客 16 个并行调用者和记忆 Python 32 个并发请求相互隔离；失效委托不回退成 Root。
- 界面：Vue 类型和生产构建；真实隔离 PG API 下新建工具组、成员保存与调用记录筛选，测试身份明确为本地验收。
- 博客后端新增的委托优先与身份测试单独通过。原有完整集成测试包含 11 处已移除 scanner API 的引用，完整测试入口存在历史编译失败；未借本任务改动无关扫描器逻辑。
- 容器：Runtime 镜像构建、UID 10001 / 只读 / 无 capabilities 下监听 80 的 smoke；Nginx 实际语法检查；Compose 不展开秘密的配置校验。

最终执行结果和未验证范围以本次交付说明为准；未执行的检查不能算通过。生产已使用临时限定 Key 验证目录、只读调用、写入拒绝、撤销和审计；没有运行桌面客户端的生产 OAuth 授权交互或真实业务数据写入。

## 7. 发布和回退

本次已获得部署授权并完成提交、推送、集中迁移和目标容器更新；没有轮换生产 Root 凭证。实际顺序：

1. 检查集中迁移和旧登记唯一性，先由 data 应用并核验两份新 migration，保留最小业务 DML 授权。
2. 更新 control 后端，使新授权、目录、短期委托与内部 capability 可用。
3. 更新 view / memory 业务后端的委托校验，再更新各自 MCP gate / 显式请求上下文；原 API Key / OAuth 入口继续兼容。
4. 更新 control Web、Runtime 和 Entry。Runtime 与 control 共享的只有临时 capability 卷；不向 Runtime 注入 control `.env`。
5. 引用既有 Root 凭证，先同步服务、复核未知工具 scope / Schema，再启用工具组和新限定 Key。
6. 使用目标客户端验证发现、授权、列表与调用，再开放实际使用。需要回退时回退应用版本，保留新表和审计，不删卷、不重置数据库。

本次未新增持久秘密或修改现有 `.env`，没有伪造加密口令或待加密的新凭证。


### 生产交付记录

- 发布编号：mcp-center-20261102T084739Z；验收完成 2026/11/2 17:45:21（北京时间）。最终业务源码 bf70cc1e59bd9dd55dff4d627d054a4ee47f3a00；其他八个镜像源自 23011903f98df4aac2ac0d9c215f680097110548，构建输入与最终版本一致。服务级镜像 ID、创建时间、构建完成时间与回退引用保存在工作台部署台账及服务器发布目录。
- 九个服务完成切换；7 张 MCP 表、5 个关键 Key 字段、6 个有效索引及 control_app DML 权限核验通过。检查了重放错误；PostgreSQL 容器、Gateway 与数据卷未重建。
- 迁移重放出现未改动的历史告警：db_admin_app 对已有管理员表没有 DDL 所有权，旧 control migration 含两条 psql 连接指令。逐项核对管理员库 44 个字段、8 个有效索引、DML 权限，以及 projects / build 枚举后确认不影响本次发布；保留最小权限并记录复核，不把告警视为迁移成功。
- 已登记博客文档、照片日记、记忆中枢 3 个实际 MCP，目录共 26 个工具；创建全部工具组 https://control.ranxin.cc/mcp/profiles/all。只读验收 Key 可见 10 个工具，权限仍取当前授权交集。
- 14 项生产行为及 7 项公网检查通过，包括 HTTPS 授权列表与只读调用、写拒绝、无目标 verify 拒绝限定 Key、撤销后 401、授权和执行审计、元数据及内部接口隔离。临时 Key 已撤销。
- 发布前六个数据库已备份并做归档读取校验；没有做恢复演练。旧镜像与配置留在 /home/ranxin/deployments/mcp-center-20261102T084739Z。失败回退应用，保留新表、审计与卷。
- 首次目录同步仅允许已验证的 Root 元数据委托为新登记资源引导采集；该特例不能调用工具或扩大客户端权限，相关真实 PG 用例已通过。

工作台的 html/v3/index.html 提供静态交付说明，attachments/deployment-validation-20261102.md 为脱敏台账。原 v1/v2 保留设计与本地开发阶段快照，不作为当前生产状态。
