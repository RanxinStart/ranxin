# Control MCP OAuth 接入

control 提供统一授权中心；博客、照片和记忆 MCP 校验入站凭证及工具 scope。界面采用 `docs/preferences/high-visualization-style.md`，提供浅深主题、窄屏导航、授权确认及个人授权撤销。

## 接入流程

客户端使用 MCP 的受保护资源元数据发现 control，经动态客户端注册（DCR）登记回调，再执行授权码 + S256 PKCE 流程。用户在 control 登录并确认权限，客户端通过 `/oauth/token` 兑换令牌。

| 路径 | 用途 |
| --- | --- |
| `/.well-known/oauth-authorization-server` | 授权中心发现 |
| `/oauth/register` | 注册 public client；`token_endpoint_auth_method=none` |
| `/oauth/authorize` | 验证资源、客户端和精确登记的回调，进入登录与授权确认 |
| `/oauth/consent` | 读取或处理当前用户的授权请求，绑定 CSRF 校验 |
| `/oauth/token` | 一次性授权码兑换、刷新令牌轮换 |
| `/oauth/revoke` | 客户端撤销自己的令牌所属授权 |
| `/oauth/introspect` | MCP 凭服务 API Key 校验令牌及目标资源 |
| `/api/oauth/grants` | 登录用户查看自己的授权 |
| `/api/oauth/grants/{id}/revoke` | 登录用户撤销自己的授权 |

MCP 自身暴露 `/.well-known/oauth-protected-resource` 和其 `/mcp` 变体。缺失或失效凭证返回 401，权限不足返回 403，认证中心不可用时拒绝访问。API Key 客户端继续使用 `X-API-Key`，需要通过 control 实时验证；不再仅异步留痕后放行。

## 权限与令牌

- 博客：`blog:read` / `blog:write`；照片：`photo:read` / `photo:write`；记忆：`memory:read` / `memory:write`。
- viewer 只能授予 read；scope 不能跨资源申请。刷新可以缩小权限，不能扩大。
- 使用不透明随机访问令牌和刷新令牌，数据库仅保存令牌及授权码的 SHA-256 哈希。访问令牌有效 1 小时，授权最长 30 天；刷新令牌一次一用，重复使用撤销整份授权。
- 每次令牌检查都核对授权撤销、账号启用状态、当前角色和资源。管理面登录 Cookie 不作为 MCP 访问令牌。
- MCP 在分发工具前校验 scope；内部后端调用仍使用服务凭证。control 记录 OAuth 调用者、目标资源和工具请求的审计，后端已有业务审计保留。
- 当前实现支持 DCR public client；不声明 CIMD、客户端密钥认证或 OIDC ID Token 支持。注册接口限制单个来源 15 分钟内 5 次注册。

## 配置与发布

默认资源列表在 `server/src/modules/oauth/resources.json`。`OAUTH_ISSUER` 和 `OAUTH_RESOURCES_JSON` 可覆盖授权中心公网地址与资源；各 MCP 的 `MCP_RESOURCE_URL` 必须与登记资源完全一致。默认使用现有生产域名；自定义部署时统一调整。`CONTROL_URL` 使用内部唯一容器名，`MCP_API_KEY` 继续作为 MCP 的后端/令牌检查服务凭证。

本次不新增签名或加密密钥，不变更既有凭证。环境配置维护、加密和发布遵循仓库既有规范。

先通过 ranxin-data 已注册的 `V__1.4.0__mcp_oauth.sql` 应用非破坏性结构迁移，再协调更新 control、博客 MCP、记忆 MCP 及各自 Entry。不能先升级 MCP 再使授权中心可用，否则入口将拒绝访问。现有 API Key 的前端客户端配置可继续使用。

本地完成实现和验证不代表生产已上线。部署后需从 ChatGPT 新建或重新连接 OAuth，并执行真实回调和撤销联调；旧的无认证连接届时会被拒绝。

## 本地验证

- `web/`：`npm run build`。随后运行 `node scripts/preview-fixtures.mjs`，在 `http://127.0.0.1:4179` 查看标注“示例数据”的视觉预览；普通业务写操作不执行，示例授权撤销只改变内存数据。
- `server/`：`cargo test --locked` 运行纯逻辑与路由拒绝测试。
- PostgreSQL 集成：仅在已应用 control 迁移的、数据库名为 `ranxin_oauth_test` 的隔离本机 PG 上设置 `OAUTH_TEST_DATABASE_URL`，运行 `cargo test --locked oauth_postgres_end_to_end -- --ignored`。测试拒绝远程主机或其他数据库名，使用 DML-only 账号。
- `ranxin-view/mcp-doc/`、`ranxin-agent-memory/mcp-rust/`：分别运行 `cargo test --locked`，覆盖入口拒绝、scope，以及真实 rmcp initialize / tools/list / 只读 tools/call（control 与业务后端使用本机替身）。

不要使用生产连接串执行集成测试，也不要为视觉预览读取或解密 `.env`。
