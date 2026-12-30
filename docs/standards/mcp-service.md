# Ranxin MCP 服务开发规范

自 2026-12-18 起，本规范仅用于已有本机 stdio 或用户明确要求的旧 MCP 维护；新增 Agent 能力走 HTTP API。未经明确授权不得新增、恢复、改造或发布远程 MCP。先区分远程 Streamable HTTP 与本机 stdio，再读相应章节；依赖版本以当前 `Cargo.lock` 为准。历史客户端问题按版本复核。

## 1. 定位与边界

对于已启用的远程 HTTP MCP，路由形态是客户端 → Host Nginx → Gateway → Project Entry 的 `/mcp/` → MCP 容器；这是接入要求，不是已上线清单。内部 HTTP 监听 80，不直接暴露公网端口。本机 stdio（如 [ranxin-skill](../../apps/ranxin-skill/AGENTS.md)）沿用本地进程、所属 API、权限和缓存检查，不为了符合 HTTP 示例加容器入口或公网代理。

**本仓当前配置：** view、memory、skill 的 Entry 都对 `/mcp`、`/mcp/` 及其 OAuth 保护资源元数据返回 404。[view 进程入口](../../apps/ranxin-view/mcp-doc/src/main.rs)与 [memory 进程入口](../../apps/ranxin-agent-memory/mcp-rust/src/main.rs)只装配 HTTP Agent Router；现行签名能力见 [HTTP Agent 规范](http-agent.md)，skill 的本机 stdio 入口不受此影响。这里核对的是仓内路由和启动代码，不是生产运行状态。

- 仅处理远程 HTTP 路由、跨系统边界时，读 [架构规范](architecture.md)：Host/Gateway 只做域名分发；项目内部路径由 Entry 管理。
- 数据读写通过所属后端 API，MCP 不直连数据库、不维护独立用户表。
- 身份统一由 control 管理，API Key 与入站请求的校验要求见 §4；Host/Origin 检查不能替代鉴权。

## 2. 技术栈与目录

现有远程 HTTP 服务以 rmcp + Axum 独立 crate 和容器为例。修改现有工具沿用其模块与锁文件；stdio 以对应子系统规则为准，不照搬 HTTP Router。

| 文件 | 职责 |
| --- | --- |
| `Cargo.toml` / `Cargo.lock` | 声明及锁定依赖 |
| `src/main.rs` | Router、Streamable HTTP、入口校验与服务组装 |
| `src/config.rs` | 环境配置和启动校验 |
| `src/tools.rs` | 工具定义及输入模型 |
| `src/client.rs` | 后端 API 客户端与显式身份上下文 |

不再采用 `context.rs` 的隐式 task-local 凭证方案。请求身份可以由显式对象携带，不能因旧方案失败就把所有请求都转换为同一个调用者。

## 3. 远程 HTTP 的 Docker 与配置

- 按 [Docker 规范](docker架构标准.md)独立构建，HTTP 监听 80，接入 `ranxin-network`。
- 按 [凭证规范](secrets-management.md)从子系统根目录 `.env` 注入配置；后端地址用唯一容器名或显式唯一别名，禁止裸 `server`。
- 同 Compose 后端依赖绑定 `service_healthy`；跨项目依赖采用有界重试与就绪检查。
- 仅对已授权启用的远程 MCP，由 Entry 配置 `/mcp/` 反代；SSE 场景使用 `proxy_buffering off` 和 `proxy_read_timeout 300s`；不将此路径写到 Gateway。
- 配置字段按现有服务维护：`MCP_SERVER_URL`、`MCP_PORT`、`MCP_ALLOWED_HOSTS`、`MCP_ALLOWED_ORIGINS`、`MCP_API_KEY` 及必要的 `CONTROL_URL`。不使用默认端口变量时删除其行；Origin 空列表不属于端口留空禁令。
- 公网入口的 `MCP_ALLOWED_HOSTS` 必须明确包含实际访问域名，不能因默认只接受本机地址而遗漏，也不能随意关闭 Host 校验。

## 4. 身份与凭证传递

先明确两种不同身份：

1. **调用者身份**：按目标入口核实已支持的 Bearer 或 `X-API-Key` 模式，并验证缺失、无效、撤销凭证及作用域不足时拒绝；服务密钥不代表入站用户。
2. **服务身份**：部署配置中的 `MCP_API_KEY`。现有 `BackendClient` 启动时持有该值，对后端发送 `X-API-Key`。这属于服务调用凭证，不是客户端头的透传，也不能证明客户端已鉴权。

新建或修改工具时，不得把“后端接受了服务密钥”写成“入站用户已通过认证”。若需要逐调用者鉴权与审计，应显式携带经过校验的请求/会话身份，并验证并发隔离；禁止把请求凭证写入全局可变字段。

view / memory 保留的远程 MCP gate 代码曾用 control 的 `/api/mcp/authorize` 校验 resource、target、工具与 scope，但当前进程入口不挂载这些 gate。若授权重新启用该链路，请逐请求传递短期后端委托；后端优先验证 `X-MCP-Delegation`，复核来源凭证和工具策略，失败不回退为 Root。旧的无目标 Key verify 不能用来接受限定 Key；目录采集只读元数据，OAuth token 不跨受众透传。

control 的 `mcp-runtime/` 保留独立构建的工具组与采集实现，不是当前 control Compose 服务；如另行部署，不继承管理进程的数据库、JWT、Docker 或项目目录权限。其聚合服务端实现只宣告 tools，接受 2025-03-26、2025-06-18、2025-11-25 三个协议版本；这不证明运行实例在位。旧实现及发布记录见 [MCP 中心说明](../plans/mcp-center.md)。

**历史检查记录（2026-10-26，仅静态核查）**：当时 view 与 memory 的 `touch_key_middleware` 异步留痕后继续请求，不能作为入口访问控制的证据。后续代码已引入 [view AuthGate](../../apps/ranxin-view/mcp-doc/src/auth.rs) 与 [memory AuthGate](../../apps/ranxin-agent-memory/mcp-rust/src/auth.rs) 的入站拒绝逻辑；这些源码和测试仍在，但不证明当前对外开启了相应入口。修改时先核对实际路由装配，再验证工具权限及调用链；不能把异步留痕视为访问控制。

## 5. 开发流程

1. 阅读本规范、子系统规则及涉及的领域标准，明确工具权限、后端边界与支持的客户端。
2. 既有工具维护沿用现有 crate 与模块；不自动创建远程服务。仅在用户明确恢复旧远程链路并授权新增运行单元时，才按设计创建独立 crate。显式处理请求身份，工具类型使用当前 rmcp 版本。
3. 工具调用后端 API，遵循 §6 的返回格式、Host/Origin、上下文与传输限制。
4. 仅远程 HTTP 接入才由 Entry 配置业务路径；需要进入统一发现时在 [control MCP 中心](../../apps/ranxin-control/web/src/views/McpCenter.vue)登记项目归属、endpoint、客户端标识、resource 和必要的 `target`。接入候选来自 `/api/mcp/connection-targets`；登记不代表部署、同步成功或 OAuth 自动授权，不扩大既有 scope。
5. 新增子系统时更新根导航；新增工具时更新所属服务的接入说明，无需复制全部规则到根文件。
6. 在 crate 目录执行 `cargo check`、相关 `cargo test`，用隔离环境完成 §9 协议和权限验证。
7. 按凭证规范更新需要的 `.env.enc`；缺少离线口令时报告待办。本地提交按根规则的任务完成提交执行；推送、服务器 pull 和重建仅在当前任务已经授权发布时执行。

## 6. SDK 与客户端兼容

### 6.1 Origin

Origin 白名单独立于 Host 和身份校验。历史 CLI 客户端曾发送白名单外的 Origin，配置前应检查实际请求，不能假定所有非浏览器客户端均不带此头。

现有 CLI 场景允许配置空 Origin 列表；这只关闭这一层白名单，不提供鉴权保障。浏览器接入需设置合适的 Origin/CORS 策略；CORS 也不能代替服务端身份验证。

### 6.2 Host

现有 rmcp Streamable HTTP 的默认 Host 白名单可能只含本机地址；经 Nginx 透传公网 `Host` 时须通过 `with_allowed_hosts(config.allowed_hosts.clone())` 放行明确域名。升级依赖后重新核对默认值与无效 Host 的拒绝行为。

### 6.3 返回类型与 text content

本仓库现有工具返回普通 `String` / `Result<String, String>`，不直接返回 `Json<String>`：

- 历史 rmcp 对 outputSchema 要求 object 根，`Json<String>` 会生成 string 根并导致初始化失败。
- `Json<TextResult>` 在历史客户端组合中只产生 structuredContent，Trae 未渲染结果；普通 String 产生可见 text content。
- 保持现有文本工具格式。若未来引入结构化结果，须验证锁定 SDK、目标客户端、合法 schema 与可渲染 text content，不能仅以初始化成功为依据。

### 6.4 task-local 与显式上下文

`tokio::spawn` 不自动继承调用任务的 task-local。禁止依赖 middleware 设置的 task-local 向 rmcp 异步工具隐式传递请求凭证。

进程固定的**服务密钥**可作为不可变 `BackendClient` 字段克隆；请求或会话级的**调用者身份**须显式传递并保持隔离，不从进程环境重建成另一个调用者。没有请求身份时按权限要求拒绝，不能静默升为服务身份。

### 6.5 无状态 JSON 与会话

历史 TRAE 0.1.51 存在旧 session ID 不重新 initialize、以及 SSE 首帧解析兼容问题。留存的简单 MCP 请求响应实现示例使用 `with_stateful_mode(false).with_json_response(true)`，适用于不需要服务器推送或断线恢复的服务。

需要 SSE、推送或有状态会话时，另行验证会话生命周期、重连与客户端兼容；不把特定客户端的兼容模式推广成所有 MCP 服务的协议限制。

### 6.6 大文件上传

不经 LLM 上下文传大文件/base64。上传工具采用创建预签名 PUT URL → 客户端/本地文件直传 → 注册对象 key 的流程；不要把大文件 base64 工具继续暴露后只靠描述引导绕开。图片展示 URL 从对象 key 与配置推导，禁止把固定域名作为持久化事实来源。

## 7. 变更与问题归属

可重复的行为约束维护在本规范；精确版本、错误日志和排障过程记录到 [经验归档](../troubleshooting/lessons-learned.md)。正常的未授权拒绝不作为新故障登记；SDK 升级时复核本文中的历史限制，不能照搬未经验证的客户端结论。

## 8. 客户端接入

常驻 `mcpServers` 或按需调用按客户端能力选择。以下仅为已启用远程 MCP 的占位示例，不是 view、memory 或 skill 的当前接入地址；使用已核实的目标及客户端支持的配置：

~~~json
{
  "mcpServers": {
    "example-mcp": {
      "url": "https://mcp.example.org/mcp/",
      "type": "http",
      "headers": { "X-API-Key": "<该入口支持的调用者凭证>" }
    }
  }
}
~~~

如使用 `target: photo` 等分流头，同时在 control 接入示例和服务文档说明；它只选择工具集，不构成授权。

## 9. 验证与交付

- 编译和相关测试通过；协议验证必须实际覆盖 `initialize`、`tools/list` 和至少一个相关 `tools/call`，检查 text content 能渲染。
- 在隔离环境验证无 key、无效/已撤销 key、权限不足和合法调用；不能把后台异步“校验留痕”视为拒绝访问。
- 验证合法/非法 Host、配置要求下的 Origin、应用重启和客户端重连；需要 SSE 时验证未被代理缓冲。
- 检查日志无 schema panic、意外 Host 拒绝或身份丢失；不输出秘密与预签名 URL。
- 凭证变动核对加密产物；清楚报告环境、客户端版本、未运行项和运行时差距。实际部署和发布遵循已有任务授权。

