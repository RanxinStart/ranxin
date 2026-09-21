# Ranxin MCP 服务开发规范（MCP Service Standard）

> 适用范围：为子系统新增 MCP（Model Context Protocol）服务，供 AI 客户端（TRAE / Claude Code / Cursor 等）通过工具调用方式读写子系统能力。
> 本文档沉淀了本仓库 MCP 服务的**标准开发流程**与**踩坑清单**（含 403 Host 校验、400 outputSchema、鉴权等实战问题）。

***

## 1. 定位与架构

MCP 服务是子系统的 **Internal Service**，不直接暴露公网，通过该子系统的 Entry 层（Nginx）以 `/mcp/` 路径对外提供服务。

```text
[ AI 客户端 ]
    ↓  https://<domain>/mcp/   (携带 X-API-Key)
[ Host Nginx ] → [ Gateway ] → [ 子系统 Entry Nginx ] → [ mcp-<name> 容器 :80 ]
```

架构约束（遵循 [`architecture.md`](architecture.md)）：

* MCP 服务**不直接监听公网端口**，只暴露内部 `80`，由 Entry Nginx 反代到 `/mcp/`。

* 鉴权使用**统一 API Key**（由 ranxin-control 发放/校验），不维护独立用户表（遵循 [`unified-auth.md`](unified-auth.md)）。

* 需要操作数据库时，通过**所属子系统的后端 server** 转调，MCP 服务自身不直连数据库（保持业务边界）。

***

## 2. 技术栈与目录结构

* 技术栈：`rmcp`（MCP 官方 Rust SDK）+ `axum`。

* 目录：`<subsystem>/mcp-<name>/`，独立 crate、独立 Docker 容器。

* 核心文件：

  * `Cargo.toml` — 依赖声明

  * `src/main.rs` — axum Router + rmcp `StreamableHttpService` 挂载 + 无状态中间件

  * `src/config.rs` — 环境变量配置（SSOT，含 `MCP_API_KEY`）

  * `src/tools.rs` — `#[tool]` 工具实现 + 输入结构体

  * `src/client.rs` — 调用后端 server 的 HTTP 客户端，**持有** **`api_key`** **字段**（从 `MCP_API_KEY` 读取，所有请求自动附带 `X-API-Key` 头）

  * **不再需要** **`src/context.rs`**（task\_local 方案已废弃，详见 §4）

依赖声明参考：

```toml
rmcp = { version = "1.7.0", features = ["server", "macros", "transport-streamable-http-server"] }
axum = "0.8"
schemars = "1.2"
```

> ⚠️ **版本注意**：`Cargo.toml` 写 `1.7.0`（caret）实际可能解析为 `1.8.0`。排错时**以** **`Cargo.lock`** **实际解析版本为准**，不要只看 Cargo.toml。

***

## 3. Docker 部署要点

遵循 [`docker架构标准.md`](docker架构标准.md)：

* 独立服务 `mcp-<name>`，容器监听 `80`，`restart: unless-stopped`。

* `env_file: - .env` 加载配置；`MCP_SERVER_URL` 指向同 compose 后端，**必须用 container\_name**（如 `http://ranxinview-server:80`）。共享 `ranxin-network` 上多个子系统的服务别名都叫 `server`，裸服务名会被 Docker DNS 轮询到错误后端（详见 Lessons Learned #26）。

* 依赖后端时 `depends_on` + `condition: service_healthy`。

* 挂载全局网桥 `ranxin-network`（`external: true`）。

* Entry Nginx 增加 `/mcp/` location 反代到 mcp 容器（`proxy_buffering off`，`proxy_read_timeout 300s`，SSE 场景禁缓冲）。

```yaml
mcp-doc:
  container_name: ranxinview-mcp-doc
  build:
    context: ./mcp-doc
    dockerfile: Dockerfile
  restart: unless-stopped
  depends_on:
    server:
      condition: service_healthy
  env_file:
    - .env
  environment:
    - MCP_SERVER_URL=http://ranxinview-server:80
```

***

## 4. 鉴权

* 客户端在 HTTP Header 携带 `X-API-Key`（由 ranxin-control 发放）。

* MCP 服务把 `X-API-Key` 透传给后端 server，由后端向 control 校验；或将校验逻辑收敛到后端 server。

* **API Key 必须存入** **`BackendClient`** **字段**（启动时从环境变量 `MCP_API_KEY` 一次性读取），所有请求自动附带 `X-API-Key` 头。**禁止用** **`task_local`** **透传**（详见 §6.4）。

```rust
// config.rs
pub struct Config {
    pub api_key: String,
    // ...
}
impl Config {
    pub fn from_env() -> Self {
        Self {
            api_key: env::var("MCP_API_KEY").unwrap_or_default(),
            // ...
        }
    }
}

// client.rs：BackendClient 持有 api_key 字段
#[derive(Clone)]
pub struct BackendClient {
    client: Client,
    pub base_url: String,
    api_key: String,
}

impl BackendClient {
    pub fn new(base_url: String, api_key: String) -> Self { /* ... */ }

    async fn request(&self, /* ... */) -> Result<Value, String> {
        let mut builder = /* ... */;
        if !self.api_key.is_empty() {
            builder = builder.header("X-API-Key", &self.api_key);
        }
        // ...
    }
}

// main.rs：构造 client 时传入 api_key
let client = BackendClient::new(config.server_url.clone(), config.api_key.clone());
let mcp_service = StreamableHttpService::new(
    move || Ok(DocServer::new(client.clone())),
    /* ... */
);
```

> ⚠️ **axum middleware 不再注入** **`task_local`**。rmcp `StreamableHttpService` 执行工具时会 spawn 新 task，task\_local 在新 task 中 `try_with` 返回 `Err`，导致写操作取不到 key → 401（详见 §6.4）。axum middleware 只保留**无状态校验**（如 Origin 白名单）。

***

## 5. 开发 SOP

1. 创建 `<subsystem>/mcp-<name>/` crate，声明依赖（见 §2）。
2. 定义 `config.rs`，从环境变量读取配置（`MCP_SERVER_URL`、`MCP_ALLOWED_ORIGINS`、`MCP_ALLOWED_HOSTS`、`MCP_PORT`、`MCP_API_KEY`）。
3. 在 `tools.rs` 用 `#[tool]` 定义各工具，输入结构体派生 `Deserialize + JsonSchema`。工具内调用 `self.client.post/get/put/delete(...)` 时**无需传 api\_key**（已存入 BackendClient）。
4. 在 `main.rs` 组装 axum Router，`nest_service("/mcp", mcp_service)`，仅挂载**无状态中间件**（如 Origin 白名单）。**禁止**挂载 task\_local 注入中间件。
5. **按 §6 配置三层校验 + §6.4 task\_local 坑**（Origin / Host / outputSchema / 鉴权上下文）。
6. 在 Gde guide 页/文档补充客户端接入说明（常驻 `mcpServers` 或按需 SKILL）。
7. **同步 ranxin-control 接入示例**：在 [`ranxin-control/web/src/views/ApiKeys.vue`](../../ranxin-control/web/src/views/ApiKeys.vue) 的 `MCP_TARGETS` 数组中追加本 MCP 条目（`value` / `label` / `desc` / `endpoint`（完整公网端点）/ `serverName` / `headers`（含 `X-API-Key` 及 `target` 等额外头））。漏掉此项会导致管理端「API Key 管理 → MCP 接入示例」无法生成该服务的接入配置。
8. 更新 `AGENTS.md` 的 System Topology 表与 Standards Compliance Matrix。
9. 本地 `cargo check` 通过后，用 `npm run env:lock` 更新 `.env.enc`，提交推送，服务器 pull + `docker compose up -d --build mcp-<name>`。

***

## 6. 四大校验坑（必读，本次实战「一波三折」的根因）

MCP 服务在公网暴露时会经过 **四层独立校验**，任一层不满足都会拒请求。这四层**彼此独立**，只修一层不够。

### 6.1 Origin 校验（自己写的中间件）

* 作用：防 DNS rebinding，校验浏览器 `Origin` 头。

* 坑：**CLI 客户端（Claude Code / Cursor / TRAE）连接时会携带** **`Origin`**，若配置了白名单而客户端 Origin 不在其中，返回 `403 "Origin not allowed"`。

* 规避：非浏览器直连场景**默认留空关闭**（`allowed.is_empty()` 跳过校验），依赖 API Key 鉴权 + CORS 保护。

```rust
// config.rs
allowed_origins: env::var("MCP_ALLOWED_ORIGINS").unwrap_or_default()
    .split(',').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect(),
```

### 6.2 Host 白名单校验（rmcp 内置，⭐本次 403 根因）

* 作用：rmcp `StreamableHttpServerConfig::default()` 的 `allowed_hosts` **默认仅** **`["localhost","127.0.0.1","::1"]`**。

* 坑：Nginx 以 `Host $host` 透传原始 Host（如 `ranxin.cc`），不在白名单 → tower 中间件返回 `403 Forbidden: Host header is not allowed`（日志：`rejected request with disallowed Host header (possible DNS rebinding attempt)`）。

* 规避：用 `with_allowed_hosts()` **显式放行公网域名**（经 `MCP_ALLOWED_HOSTS` 注入）；留空会关闭该校验，**不推荐公网部署留空**。

```rust
let mcp_config = StreamableHttpServerConfig::default()
    .with_allowed_hosts(config.allowed_hosts.clone());
```

```env
# .env
# 必须包含访问 MCP 时的实际 Host（nginx 以 Host $host 透传公网域名）
MCP_ALLOWED_HOSTS=ranxin.cc,blog.ranxin.cc
# Origin 白名单，非浏览器直连默认留空关闭
MCP_ALLOWED_ORIGINS=
```

### 6.3 工具返回类型：统一用普通 `String`（⭐本次 400/空 `[]` 根因）

* 作用：MCP 工具结果需能被客户端渲染。

* 坑一：工具返回 `Result<Json<String>, String>` 会生成 `{"type":"string"}` 的非法 outputSchema，rmcp 初始化时**直接 panic**，客户端收到 400。

* 坑二：工具返回 `Result<Json<TextResult>, String>`（object 根类型，outputSchema 合法）时，rmcp 把结果放进 `structuredContent` 而 `content` 为空；Trae 等客户端只渲染 text `content`，导致工具调用成功但**显示空** **`[]`**。

* 规避：**统一返回普通** **`String`** **/** **`Result<String, String>`**（不带 `Json` 包装）。此时 rmcp 不生成 outputSchema（无 panic），且走 `IntoContents` 生成 text `content`，客户端正常渲染。outputSchema 留空即可（MCP 规范不强制要求）。

```rust
// 工具签名（统一返回普通 String，不带 Json 包装）
fn text_result(content: impl Into<String>) -> String {
    content.into()
}

async fn create_document(&self, Parameters(input): Parameters<CreateDocumentInput>)
    -> Result<String, String>
{
    Ok(text_result(format!("文档创建成功。\n- slug: {}", slug)))
}
```

### 6.4 鉴权上下文：禁止 task\_local，存入 BackendClient 字段（⭐本次写操作 401 根因）

* 作用：让 rmcp 工具内的请求自动携带 `X-API-Key` 头。

* 坑：早期方案在 axum middleware 用 `tokio::task_local!`（`API_KEY`）注入请求级上下文，工具内 `API_KEY.try_with(|k| k.clone()).unwrap_or_default()` 取出。**读操作偶发正常**，但**写操作（POST/PUT/DELETE）间歇性 401**。

  * 根因：rmcp `StreamableHttpService` 执行工具时会 `tokio::spawn` 新 task。task\_local 只在设置它的 task 及其**子 task** 中可见；rmcp spawn 的 task **不是** middleware task 的子 task，`try_with` 返回 `Err` → `unwrap_or_default()` 得到空串 → 请求未带 `X-API-Key` 头 → 后端 401。

  * 读操作偶发正常是因为 rmcp 某些路径在原 task 内同步执行；写操作走异步 spawn，必然丢失上下文。

* 规避：**API Key 存入** **`BackendClient`** **字段**，启动时从环境变量 `MCP_API_KEY` 一次性读取，所有请求自动附带 `X-API-Key` 头。axum middleware **不再注入 task\_local**，只保留无状态校验（如 Origin 白名单）。

```rust
// .env
MCP_API_KEY=<ranxin-control 签发的统一 API Key>

// client.rs：BackendClient 持有 api_key 字段
pub struct BackendClient {
    client: Client,
    pub base_url: String,
    api_key: String,  // 从 MCP_API_KEY 启动时一次性读取
}

async fn request(&self, /* ... */) -> Result<Value, String> {
    let mut builder = /* ... */;
    if !self.api_key.is_empty() {
        builder = builder.header("X-API-Key", &self.api_key);
    }
    // ...
}
```

> ✅ 这样无论 rmcp 在哪个 task 执行工具，都能通过 `self.client` 访问到 API Key，所有请求都带 `X-API-Key` 头。

***

## 7. 其他避坑清单

| #  | 坑                                         | 规避                                                                                                          |
| -- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 1  | 以为禁了 Origin 校验就够，漏掉 rmcp 的 Host 校验        | Origin 与 Host 是两层独立校验，都要处理（见 §6.1/6.2）                                                                      |
| 2  | 工具返回 `Json<String>` 触发 outputSchema panic | 统一返回普通 `String`（不带 `Json` 包装，见 §6.3）                                                                        |
| 2b | 工具返回 `Json<TextResult>`，客户端显示空 `[]`       | 统一返回普通 `String`（走 `IntoContents` 生成 text content，见 §6.3）                                                    |
| 3  | 看 Cargo.toml 版本号排错，实际解析版本不同               | 以 `Cargo.lock` 为准                                                                                           |
| 4  | SSE 被 Nginx 缓冲导致连接挂起                      | `/mcp/` location 必须 `proxy_buffering off` + `proxy_read_timeout 300s`                                       |
| 5  | MCP 服务直连数据库，打破业务边界                        | MCP 通过子系统后端 server 转调数据                                                                                     |
| 6  | 用 localStorage / 前端直连 MCP                 | 一律走 `/api/` + API Key，禁止前端直连                                                                                |
| 7  | 新增环境变量不入库                                 | 在 `.env` 维护后 `npm run env:lock` 生成 `.env.enc`（遵循 [`secrets-management.md`](secrets-management.md)）          |
| 8  | 工具内部无鉴权，任意 API Key 可调用                    | API Key 存入 `BackendClient` 字段（从 `MCP_API_KEY` 读取），所有请求自动附带 `X-API-Key` 头，后端统一校验。**禁止用 task\_local**（见 §6.4） |

***

## 8. 客户端接入方式

两种方式，按需选用：

* **常驻** **`mcpServers`**：在客户端配置固定 MCP Server，适合持续使用。

  ```json
  {
    "mcpServers": {
      "ranxin-blog-doc": {
        "url": "https://ranxin.cc/mcp/",
        "type": "http",
        "headers": { "X-API-Key": "<key>" },
        "transport": "streamable"
      }
    }
  }
  ```

* **按需 SKILL**：把 MCP 调用封装成可复用的 SKILL，仅在需要时激活，避免每次请求都命中 MCP。适合低频、按需触发的能力。

***

## 9. 验证清单

* `cargo check` 通过。

* 本地/服务器部署后，用客户端（或 `curl` 携带 `X-API-Key`）POST `/mcp/` 触发 `initialize` 与 `tools/list`，确认无 400/403。

* 检查 mcp 容器日志，确认无 `rejected request with disallowed Host`、无 `outputSchema` panic。

* 确认 `.env.enc` 已更新并入库。

