# 后端与前端结构标准

> 遵守级别：`[MANDATORY]` 适用于所有新建后端/前端项目；`[REQUIRED]` 适用于现有子系统重构。
>
> 本文档定义 Ranxin Dimension 微服务生态中后端模块结构与前端目录结构的强制规范，确保跨子系统一致性、可维护性与 AI 助手可理解性。

---

## §1 后端结构标准

### §1.1 Rust (Axum) 后端 — 四件套模块结构

**[MANDATORY]** 所有新建 Rust/Axum 后端**必须**遵循 `model-service-handler` 三层 + `mod` 聚合的模块结构。

```
server/src/
├── main.rs                 # 入口：Config 加载、Pool 初始化、Router 组装、Server 启动
├── config.rs               # 运行时配置（from_env / from_file）
├── state.rs                # AppState（pool + config + 共享状态）
├── error.rs                # 统一错误类型（AppError + IntoResponse）
├── router.rs               # 顶层路由注册（/api/health + nest /api/auth + nest /api）
├── db/
│   ├── mod.rs              # 数据库模块入口
│   ├── pool.rs             # 连接池初始化（带重试）
│   └── migrate.rs          # 启动时迁移扩展点
└── modules/
    ├── mod.rs              # 聚合 api_routes()，施加鉴权 middleware
    ├── auth/               # 鉴权模块（每个后端必备）
    │   ├── mod.rs          # 模块入口 + routes() 注册
    │   ├── handler.rs      # HTTP handler（请求解析、响应封装）
    │   ├── service.rs      # 业务逻辑（密码验证、token 签发/校验）
    │   ├── model.rs        # 数据模型（Request/Response/Claims 结构体）
    │   ├── middleware.rs   # axum middleware（auth_middleware）
    │   └── rate_limiter.rs # 登录限流器
    ├── <domain>/           # 业务域模块（如 project、config、lifecycle）
    │   ├── mod.rs          # 模块入口 + routes() 注册
    │   ├── handler.rs      # HTTP handler
    │   ├── service.rs      # 业务逻辑（DB 查询、业务规则）
    │   └── model.rs        # 数据模型（Entity/DTO）
    └── ...
```

**关键约束：**

1. **[MANDATORY]** 每个业务域**必须**是一个独立目录 `modules/<domain>/`，内含 `mod.rs` + `handler.rs` + `service.rs` + `model.rs`（至少四件套）。
2. **[MANDATORY]** 路由注册在 `mod.rs` 的 `routes()` 函数中，用 `axum::Router` 显式声明。
3. **[MANDATORY]** 鉴权 middleware 使用内部路径（如 `/health` 而非 `/api/health`），通过 `nest("/api", ...)` 挂载到 `/api` 前缀下（详见 AGENTS.md SOP 6 第 3 条 + Lesson #9）。
4. **[MANDATORY]** `handler.rs` 只做请求解析与响应封装，业务逻辑在 `service.rs` 中。
5. **[MANDATORY]** 数据库查询用 `sqlx`，禁止 ORM（保持 SSOT 与编译时 SQL 校验）。

### §1.2 Python 后端 — 对应结构

**[REQUIRED]** Python 后端（如 ranxin-agent-memory）应遵循等效的三层结构：

```
server/src/
├── main.py                 # 入口：FastAPI app 初始化、路由挂载、中间件注册
├── core/
│   ├── config.py           # 配置加载
│   └── database.py         # 连接池
├── api/                    # 对应 handler 层
│   ├── __init__.py
│   ├── auth.py             # 鉴权路由
│   └── <domain>.py         # 业务域路由
├── services/               # 对应 service 层
│   ├── __init__.py
│   └── <domain>_service.py
└── models/                 # 对应 model 层
    ├── __init__.py
    └── <domain>_model.py   # Pydantic 模型 / dataclass
```

### §1.3 当前不符合标准的子系统

| 子系统 | 问题 | 标准要求 | 优先级 |
|--------|------|---------|--------|
| **ranxin-view/server** | 用 `routes/` + `services/` + `models/` 扁平结构，无 `modules/` 域聚合；`main.rs` 直接 `.route("/api/health")` + `scope("/api/...")` 顶层注册，未用 `nest()` | 迁移为 `modules/<domain>/{mod,handler,service,model}.rs` 四件套；路由用 `nest("/api", ...)` 挂载 | P2 — 功能正常但结构不一致，重构应在下次大版本迭代时进行 |
| **ranxin-agent-memory/server** | `api/` + `services/` 无 `models/` 层，`api/auth.py` 同时承担 handler + service 职责 | 补 `models/` 目录，`api/` 只做请求解析，业务逻辑移至 `services/` | P2 — 同上 |

---

## §2 前端结构标准

### §2.1 Vue 3 前端 — 目录结构

**[MANDATORY]** 所有新建 Vue 3 前端**必须**遵循以下目录结构：

```
web/src/
├── main.ts                 # 入口：createApp + 插件注册
├── App.vue                 # 根组件
├── router.ts               # 路由配置（vue-router 4）
├── api.ts                  # axios 实例 + API 函数封装
├── auth.ts                 # 鉴权状态管理（isAuthenticated / currentUser）
├── style.css               # 全局样式（Tailwind 入口）
├── env.d.ts                # 类型声明
├── components/             # 通用组件（跨页面复用）
│   ├── AppHeader.vue
│   └── AppSidebar.vue
├── views/                  # 页面级组件（与路由一一对应）
│   ├── Dashboard.vue
│   └── ...
├── composables/            # 组合式函数（业务逻辑封装，优先复用 VueUse）
│   └── useXxx.ts
└── stores/                 # Pinia stores（如需全局状态管理）
    └── xxx.ts
```

**关键约束：**

1. **[MANDATORY]** 始终使用 `<script setup lang="ts">`，**禁止** Options API。
2. **[MANDATORY]** API 调用统一封装在 `api.ts` 中，组件**禁止**直接 `axios.get(...)`。
3. **[MANDATORY]** 所有数据通过 API 获取，**禁止**使用 localStorage 存储业务数据（详见 AGENTS.md SOP 6 第 4 条）。
4. **[PREFERRED]** 业务逻辑封装为 `composables/useXxx.ts`，优先复用 `@vueuse/core` 已有 composable。
5. **[PREFERRED]** 优先使用 Tailwind 工具类，复杂重复样式可用 `@apply`。

### §2.2 React 前端（ranxin-view/web 特例）

ranxin-view 前端使用 React + Vite，目录结构参照：

```
web/src/
├── main.tsx
├── App.tsx
├── router.tsx              # react-router
├── api/                    # API 封装
├── components/             # 通用组件
├── pages/                  # 页面级组件
├── hooks/                  # 自定义 hooks
└── styles/
```

---

## §3 偏好架构

### §3.1 技术栈偏好

| 层 | 首选 | 次选 | 说明 |
|----|------|------|------|
| 后端框架 | **Axum 0.8** (Rust) | FastAPI (Python) | 新建后端优先 Rust/Axum；Python 仅用于 AI/MCP 场景 |
| 前端框架 | **Vue 3** + Vite + TS | React + Vite + TS | 新建前端优先 Vue 3；ranxin-view 历史沿用 React |
| 样式 | **Tailwind CSS** | — | 全局统一 |
| 组合式函数 | **VueUse** | — | Vue 3 项目必备 |
| 数据库驱动 | **sqlx** (Rust) | psycopg2 (Python) | 编译时 SQL 校验 |
| 鉴权 | **JWT + Cookie** | — | 统一由 ranxin-control 签发 |
| 容器 | **nginx:alpine** (前端 Entry) | — | 每个子系统自带轻量 Web Server |

### §3.2 架构偏好

1. **[PREFERRED]** 后端模块按**业务域**聚合（domain-driven），而非按技术层聚合（避免 `all_handlers/` + `all_services/` 扁平结构）。
2. **[PREFERRED]** 前端组件按**页面级**（views/）与**通用级**（components/）分层，页面组件不跨路由复用。
3. **[PREFERRED]** 配置通过 `.env` 注入，代码中用 `Config::from_env()` 集中加载，禁止散落 `env::var()` 调用。
4. **[PREFERRED]** 错误处理统一用 `AppError` 枚举 + `thiserror` 派生，`IntoResponse` 统一映射 HTTP 状态码。

---

## §4 与 AGENTS.md 的关系

- 本文档是 AGENTS.md SOP 5（新建 Vue 3 前端项目）与 SOP 6（新增 API 端点）的结构细化。
- AGENTS.md Standards Compliance Matrix 将本文档标记为 `[MANDATORY]`。
- 新建子系统时，**必须先读**本文档确认模块结构。
- 现有子系统重构时，**必须对齐**本文档的模块结构标准。
