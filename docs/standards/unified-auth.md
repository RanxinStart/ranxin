# 统一鉴权标准 (Unified Authentication)

> **遵守级别：** `[MANDATORY]` — 所有涉及登录/账号/JWT 的子系统必须遵守。
> **认证中心：** ranxin-control（`control.ranxin.cc`）
> **密钥体系：** AES-256-GCM（凭证加密）+ JWT HS256（令牌签名，共享 `JWT_SECRET`）

---

## 1. 架构概览

```
┌─────────────────────────────────────────────────────────┐
│                   ranxin-control                         │
│            (认证中心 / 用户管理 / JWT 签发)               │
│                                                          │
│  POST /api/auth/login    → 验证 users 表 + 签发 JWT      │
│  POST /api/auth/logout   → jti 加入 token_blacklist      │
│  GET  /api/auth/me       → 校验 cookie 返回当前用户       │
│  GET  /api/auth/verify   → 供子系统远程校验 token (可选)  │
│  CRUD /api/users/        → 用户管理 (super_admin only)   │
└────────────────┬────────────────────────────────────────┘
                 │ 共享 JWT_SECRET
                 │ (ranxin-network 容器间通信)
    ┌────────────┼────────────┬─────────────┐
    ▼            ▼            ▼             ▼
┌────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐
│  view  │ │  memory  │ │   data   │ │  tools   │
│(代理登录)│ │(代理登录)  │ │(代理登录)  │ │(代理登录)  │
└────────┘ └──────────┘ └──────────┘ └──────────┘
```

**核心原则：**
1. **ranxin-control 是唯一认证中心** — 用户注册、密码修改、角色管理只在 control 完成
2. **子系统不维护独立用户表** — login 请求代理转发给 control，不查本地 DB
3. **共享 JWT_SECRET** — 所有子系统 `.env` 中 `JWT_SECRET` 必须与 control 一致
4. **本地校验签名** — 子系统用共享密钥本地校验 JWT，无需每次回调 control
5. **control 不可达时默认拒绝新登录** — 新建或重构流程返回明确的认证服务不可用响应，不新增本地账号回退。既有有效 JWT 按既定本地验证策略处理。

**历史兼容例外（待迁移）**：agent-memory 的 `server/src/api/auth.py` 当前保留网络异常时的本地账号回退；这是现存实现差距，不是可选接入模板。其范围仅限该既有流程，control 返回拒绝或限流时不得回退。移除回退需在专项任务中同步迁移部署配置与测试，本次文档整理不改变运行时行为。

---

## 2. 子系统接入清单

| 子系统 | 接入状态 | 接入方式 | Token 模式 | 降级方案 |
|--------|----------|----------|------------|----------|
| **ranxin-control** | ✅ 认证中心本身 | — | Cookie `auth_token` | — |
| **ranxin-view** | ✅ 已接入 | 代理 login + 返回 token JSON | Bearer | 无降级 |
| **ranxin-agent-memory** | ✅ 已接入 | 代理 login + 返回 token JSON | Bearer | 历史本地账号回退待迁移，禁止扩散 |
| **ranxin-data** | ✅ 已接入 | 代理 login + 设置本地 Cookie | Cookie `auth_token` | 无降级 |
| **ranxin-tools** | ✅ 已接入 | 代理 login + 返回 token JSON | Bearer + Cookie | 公开访问由 auth-policy 配置，不是密码登录回退 |
| **ranxin-vault** | 🗓️ Planning | — | — | — |

---

## 3. 接入规范

### 3.1 必须配置的环境变量

每个子系统 `.env` 必须包含以下变量（加密到 `.env.enc` 入库）：

```bash
# JWT 签名密钥（必须与 ranxin-control 完全一致）
JWT_SECRET=<从部署配置注入与 control 一致的密钥，非可执行示例>

# ranxin-control 统一鉴权中心 URL（容器间通信，走 ranxin-network）
CONTROL_URL=http://ranxin-control-server:80
```

> **注意：** `CONTROL_URL` 使用容器名 `ranxin-control-server`，跨 compose 项目通过 `ranxin-network` (external: true) DNS 解析。

### 3.2 login handler 实现规范

子系统 `/api/auth/login` 必须**代理调用** control 的 `/api/auth/login`，不得查本地用户表：

```
客户端 → 子系统 /api/auth/login
           → 转发凭证到 control /api/auth/login
           ← control 返回 Set-Cookie: auth_token=<JWT>
           → 子系统从 Set-Cookie 提取 auth_token
           → 用本地 JWT_SECRET 校验 JWT 签名
           → 返回 token 给前端（JSON 或 Cookie）
```

**关键代码模式（Rust）：**

```rust
async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> Result<impl IntoResponse, AppError> {
    // 1. 本地限流（IP + 用户名）
    // 2. 调用 control /api/auth/login
    let resp = reqwest::Client::new()
        .post(&format!("{}/api/auth/login", state.config.control_url.trim_end_matches('/')))
        .json(&json!({ "username": req.username, "password": req.password }))
        .send().await?;
    // 3. 从 Set-Cookie 提取 auth_token
    let token = extract_token_from_cookie(&resp.headers())?;
    // 4. 用本地 JWT_SECRET 校验签名
    let claims = jwt::validate_token(&token, &state.config.jwt_secret)?;
    // 5. 返回 token（JSON 或设置本地 Cookie）
    Ok(Json(LoginResponse { token, expires_at: claims.exp }))
}
```

**关键代码模式（Python）：**

以下是新建/重构 FastAPI 登录流程的错误处理示例；历史 agent-memory 回退不作为模板。

```python
from fastapi import HTTPException

def admin_login(username: str, password: str) -> Optional[str]:
    try:
        token = _login_via_control(username, password)  # 优先 control
        if token:
            return token
        return None  # control 拒绝，不回退
    except requests.RequestException as exc:
        raise HTTPException(status_code=503, detail="统一认证服务暂不可用") from exc
```

### 3.3 JWT Claims 格式

control 签发的 JWT claims 统一格式：

```json
{
  "sub": "ranxin",
  "user_id": 1,
  "role": "super_admin",
  "jti": "uuid-v4",
  "exp": 1234567890,
  "iss": "ranxin-control"
}
```

子系统验证 token 时，业务字段使用 `#[serde(default)]` 容错（兼容旧 token）：

```rust
#[derive(Debug, Serialize, Deserialize)]
pub struct AuthClaims {
    pub sub: String,
    #[serde(default)] pub user_id: i32,
    #[serde(default)] pub role: String,
    #[serde(default)] pub jti: String,
    pub exp: usize,
    #[serde(default)] pub iss: String,
}
```

### 3.4 中间件豁免规则

鉴权中间件必须豁免以下路径：
- `/api/health` — 健康检查
- `/api/auth/*` — 登录/登出/验证端点（否则循环鉴权）

豁免仅跳过通用中间件，不表示端点匿名授予身份。`/api/auth/me`、登出、token 验证等处理器仍自行校验必要身份；不得把其他敏感业务挂到豁免前缀下。新增服务可按实际端点缩小豁免范围，必须保证健康检查和登录可达。
路径以中间件实际看到的 URI 为准；在 Axum `nest("/api", ...)` 内部可能是 `/health`，挂在外层则可能是 `/api/health`，应核对挂载位置并用测试确认，不直接套用其他框架的路径写法。

```rust
if path == "/api/health" || path.starts_with("/api/auth/") {
    return Ok(next.run(req).await);
}
```

### 3.5 Token 提取优先级

中间件校验 token 时，按以下优先级提取：
1. `Authorization: Bearer <token>` — 前端 SPA 常用
2. `Cookie: auth_token=<token>` — 同域 Cookie 模式

```rust
let token = req.headers().get("authorization")
    .and_then(|v| v.to_str().ok())
    .and_then(|s| s.strip_prefix("Bearer "))
    .map(|s| s.to_string())
    .or_else(|| /* 从 Cookie auth_token 提取 */)
    .ok_or(StatusCode::UNAUTHORIZED)?;
```

### 3.6 鉴权策略：应用白名单 + 单独接口（⭐默认 401，白名单放行）

> 参考实现：`ranxin-tools/server/src/modules/auth/middleware.rs`、`ranxin-tools/auth-policy.toml`。

为使子系统可按需公开、同时默认收紧，鉴权判定按**优先级从高到低**执行：

| 优先级 | 规则 | 行为 |
|--------|------|------|
| 1 | **豁免路径**：命中 `exempt_paths` | 放行，不注入身份 |
| 2 | **单独接口鉴权**：路径命中 `secured_paths` | 强制 JWT，无有效 token → 401（高于应用白名单） |
| 3 | **应用鉴权白名单**：`app_name` ∈ `public_apps` | 放行，身份降级为 Public 或带 User（较低） |
| 4 | 默认 | 强制 JWT，无有效 token → 401 |

**核心原则**：
- **默认全部 401**：任何未命中豁免/白名单的接口都要求有效 JWT。
- **豁免路径不硬编码**：通过 `auth-policy.toml` 配置，代码默认值 `/api/health,/api/auth/`
  （现有默认值保证健康检查和登录可达；豁免处理器的身份验证要求见 §3.4）。
- 单独接口鉴权 **优先级大于** 应用鉴权：即便应用在白名单内，命中的接口仍强制鉴权。
- 应用白名单 **优先级较小**：只放行应用层面的访问，接口级规则仍可单独收紧。

#### 配置文件：auth-policy.toml（明文，与加密凭证分离）

鉴权策略**不含任何密钥/密码**，与加密凭证 `.env` 分离，使用独立明文 TOML 文件：

```toml
# auth-policy.toml（子系统根目录，明文入库，不含密钥）

# 当前应用名称（与应用白名单匹配）
app_name = "tools"

# 鉴权豁免路径。默认豁免健康检查与登录端点（必须豁免，否则登录循环鉴权）
exempt_paths = ["/api/health", "/api/auth/"]

# 应用鉴权白名单：在列的应用整体放行（优先级低于单独接口鉴权）
# tools 在列 ⇒ 工具子系统默认公开，数据归公共用户
public_apps = ["tools"]

# 单独接口鉴权路径（高于应用白名单；不要与豁免路径重叠）
# 留空数组表示暂无需单独鉴权的接口
# secured_paths = ["/api/players/", "/api/uploads/"]
secured_paths = []
```

**配置分离原则**：
- `.env`（加密，`.env.enc` 入库）：只放凭证 `JWT_SECRET`、`CONTROL_URL`、`DATABASE_URL` 等
- `auth-policy.toml`（明文，直接入库）：只放路由策略 `app_name`/`exempt_paths`/`public_apps`/`secured_paths`
- `env-vault.js` 只扫描 `.env*` 文件，`auth-policy.toml` 天然不被加密/删除
- docker-compose 用 `volumes: - ./auth-policy.toml:/app/auth-policy.toml:ro` 挂载，改策略后 `restart` 即生效，无需 rebuild

> **路径匹配语义**（统一由 `path_matches` 实现，避免 `starts_with` 误伤边界如
> `/api/players` 误匹配 `/api/playersxxx`）：
> - 规则以 `/` 结尾 → 前缀匹配（`/api/auth/` 匹配其下所有子路径）
> - 规则以 `*` 结尾 → 前缀匹配（`/api/auth/*` 同上）
> - 其他 → 精确匹配（`/api/health` 仅匹配该路径）

#### 判定逻辑示例

```rust
// 1. 豁免路径（auth-policy.toml exempt_paths 驱动）
if path_matches(path, &config.exempt_paths) {
    return Ok(next.run(req).await);
}

let current_user = resolve_current_user(&state, &req); // Option<CurrentUser>

// 2. 单独接口鉴权（优先于应用白名单）
if path_matches(path, &config.secured_paths) && current_user.is_none() {
    return Err(StatusCode::UNAUTHORIZED);
}

// 3. 应用鉴权白名单（优先级较低）
if public_apps.iter().any(|a| a == &config.app_name) {
    req.extensions_mut().insert(current_user.unwrap_or(CurrentUser::Public));
    return Ok(next.run(req).await);
}

// 4. 默认：强制鉴权
req.extensions_mut().insert(current_user.ok_or(StatusCode::UNAUTHORIZED)?);
```

#### tools 默认公开

`tools` 已默认加入 `public_apps`，使工具子系统无需登录即可使用、数据归公共用户；如个别接口需登录，将其路径加入 `secured_paths` 即可。

---

## 4. control 认证中心 API

### 4.1 登录

```
POST /api/auth/login
Content-Type: application/json

{ "username": "ranxin", "password": "明文密码" }
```

**成功响应（200）：**
```json
{
  "success": true,
  "data": { "user_id": 1, "username": "ranxin", "role": "super_admin" }
}
```
+ `Set-Cookie: auth_token=<JWT>; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`

**失败响应：**
- 401 `{"error": "账号或密码错误"}`
- 429 `{"error": "登录尝试过多，请 15 分钟后再试"}`

### 4.2 Token 远程校验（可选）

```
GET /api/auth/verify
Authorization: Bearer <JWT>
# 或
GET /api/auth/verify?token=<JWT>
```

**响应（始终 200）：**
```json
{
  "success": true,
  "data": { "valid": true, "user_id": 1, "username": "ranxin", "role": "super_admin" }
}
```

> **注意：** 此端点带 jti 黑名单检查。子系统默认本地校验签名（不查黑名单）；若需精确同步登出状态，可调用此端点。

### 4.3 用户管理

| 方法 | 路径 | 权限 | 说明 |
|------|------|------|------|
| GET | `/api/users/` | super_admin | 列出所有用户 |
| POST | `/api/users/` | super_admin | 创建用户 |
| GET | `/api/users/{id}` | super_admin | 查询用户 |
| PUT | `/api/users/{id}` | super_admin | 更新角色/激活状态 |
| DELETE | `/api/users/{id}` | super_admin (不可删自己) | 删除用户 |
| PUT | `/api/users/{id}/password` | super_admin 或本人 | 修改密码 |

**创建用户请求体：**
```json
{
  "username": "newuser",
  "password": "明文密码",
  "role": "admin",
  "is_active": true
}
```

**角色枚举：** `super_admin` / `admin` / `viewer`

---

## 5. 数据库 Schema

统一鉴权相关的表定义在 `ranxin-data/migrations/control/V__1.1.0__unified_auth.sql`：

| 表名 | 用途 |
|------|------|
| `users` | 统一用户表（username/password_hash/role/is_active/last_login_at） |
| `token_blacklist` | JWT 黑名单（jti/user_id/expires_at） |
| `login_logs` | 登录日志（username/success/ip/user_agent/timestamp） |

> **DDL 集中管理红线：** 严禁在业务子系统中硬编码这些表的 DDL，所有变更必须通过 `ranxin-data/migrations/control/` 下的版本化脚本。

---

## 6. 安全机制

| 机制 | 实现位置 | 规范 |
|------|----------|------|
| 密码哈希 | control `service.rs` | bcrypt（cost=10） |
| 密码比较 | control `service.rs` | `bcrypt::verify`（恒定时间） |
| 登录限流 | control `rate_limiter.rs` | IP + 用户名，5 次失败 / 15 分钟 → 429 |
| JWT 黑名单 | control `token_blacklist` 表 | logout 时 jti 入黑名单 |
| Cookie 安全 | control `handler.rs` | HttpOnly + SameSite=Lax |
| 角色权限 | control `auth_middleware` | 用户管理仅 super_admin |
| 审计日志 | control `login_logs` 表 | 每次登录尝试（成功/失败） |
| Token 校验 | 各子系统中间件 | 本地共享密钥校验签名 + exp |

密码校验调用密码哈希库的验证接口，不使用普通 `==`，也不强行替换为直接比较密码字节。只有需要直接比较秘密字节（如固定密钥摘要）时才使用对应语言的恒定时间 API，例如 Rust `subtle::ConstantTimeEq`、Python `hmac.compare_digest`。

---

## 7. 新子系统接入 SOP

1. **添加依赖：** Cargo.toml 或 requirements.txt 添加 `reqwest`（Rust）或 `requests`（Python）
2. **配置环境变量：** `.env` 添加 `JWT_SECRET`（与 control 一致）+ `CONTROL_URL=http://ranxin-control-server:80`
3. **实现 login handler：** 代理调用 control `/api/auth/login`，从 Set-Cookie 提取 token，本地校验签名后返回
4. **实现鉴权中间件：** 豁免 `/api/health` 和 `/api/auth/*`，从 Bearer 或 Cookie 提取 token，本地校验 JWT
5. **Claims 兼容：** AuthClaims 结构体业务字段用 `#[serde(default)]` 容错
6. **加密 .env：** 按 [凭证规范](secrets-management.md)使用部署人持有的离线口令加密为 `.env.enc`；不在文档提供真实或通用默认口令
7. **接入 ranxin-network：** `docker-compose.yaml` 声明 `ranxin-network` (external: true)
8. **测试验证：** 在隔离环境验证合法登录、错误密码、限流、control 不可达、无效/过期 token 和权限不足；不要仅验证 super_admin 成功路径

---

## 8. 已知限制

1. **黑名单不同步：** 子系统本地校验不查 `token_blacklist`，用户 logout 后 token 仍可用直到 exp。如需精确同步，调用 control `/api/auth/verify`。
2. **密钥轮换手动：** `JWT_SECRET` 变更需同步所有子系统 `.env` + `.env.enc`，无自动化机制。
3. **ranxin-tools 前端未做登录注入：** 后端 login 端点已就绪，但前端无登录页和 token 注入逻辑。已通过「鉴权策略」（§3.6）将 `tools` 加入 `PUBLIC_APPS` 应用白名单，使工具默认公开、数据归公共用户；若某接口需登录，将前缀加入 `SECURED_PATHS`。
4. **Cookie 与 Bearer：** control 当前的 host-only Cookie 不会自动发给兄弟子域；子系统可设置本地 Cookie，部分 SPA 当前采用 Bearer。不能从“不同子域”推导所有场景必须使用 localStorage；新增或调整存储方式时明确 HttpOnly Cookie/Bearer 的选择、XSS 防护与过期清理。
5. **历史登录回退：** agent-memory 仍有本地账号兼容路径，范围与迁移要求见 §1，不能作为统一鉴权已完全收敛的证明。

---

## 9. 变更记录

| 日期 | 变更 | 提交 |
|------|------|------|
| 2026-08-11 | ranxin-view 接入统一鉴权 | `e139731` |
| 2026-08-11 | ranxin-agent-memory 接入统一鉴权 | `798337e` |
| 2026-08-11 | ranxin-data 接入统一鉴权 | 本文档同批提交 |
| 2026-08-11 | ranxin-tools 接入统一鉴权 | 本文档同批提交 |
| 2026-08-11 | 编写统一鉴权标准文档 | 本文档 |
| 2026-08-14 | 新增鉴权策略（§3.6）：默认 401，应用白名单 + 单独接口；tools 加入 `PUBLIC_APPS` | `e5b98e4` |
| 2026-08-14 | 豁免路径配置化（§3.6）：新增 `EXEMPT_PATHS`，禁止硬编码；统一路径匹配语义 | `e5b98e4` |
| 2026-08-14 | 策略配置分离（§3.6）：策略变量从 `.env` 迁移到独立明文 `auth-policy.toml`（TOML 格式），与加密凭证分离 | 本次待提交 |
