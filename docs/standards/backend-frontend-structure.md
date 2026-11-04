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
│   └── pool.rs             # 连接池初始化（带重试）；Schema 由 ranxin-data 维护
└── modules/
    ├── mod.rs              # 聚合 api_routes()，施加鉴权 middleware
    ├── auth/               # 鉴权模块（每个后端必备）
    │   ├── mod.rs          # 模块入口 + routes() 注册
    │   ├── handler.rs      # HTTP handler（请求解析、响应封装）
    │   ├── service.rs      # control 才做密码验证/签发；子系统代理登录并校验 token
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
3. **[MANDATORY]** 鉴权 middleware 的路径匹配必须与实际挂载层一致；嵌套内部可见 `/health`，外部可能可见 `/api/health`，用路由测试验证健康检查和登录不会循环鉴权，详见 [统一鉴权 §3.4](unified-auth.md)。
4. **[MANDATORY]** `handler.rs` 只做请求解析与响应封装，业务逻辑在 `service.rs` 中。
5. **[MANDATORY]** 数据库查询用 `sqlx`，禁止 ORM（保持 SSOT 与编译时 SQL 校验）。

本节的 Axum API 写法只适用于 Axum。现有 ranxin-view/server 使用 Actix Web，沿用 Actix 注册方式并保持等效分层；不要在局部功能任务中迁移框架。业务服务不存放或执行业务初始化 DDL。

业务 API 统一使用 `/api/` 前缀；健康检查沿用各项目明确的端点。关键写操作、SQL 查询和导出记录审计日志；新增路由验证实际路径、处理器和预期响应。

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

| 子系统 | 问题 | 标准要求 | 状态 |
|--------|------|---------|------|
| ~~**ranxin-view/server**~~ | ~~用 `routes/` + `services/` + `models/` 扁平结构~~ | ~~迁移为 `modules/<domain>/` 四件套~~ | ✅ 已完成（commit `8309891`，重构为 modules/auth + category + doc + file 四域，21 个新文件） |
| **ranxin-agent-memory/server** | `api/` + `services/` 无 `models/` 层，`api/auth.py` 同时承担 handler + service 职责 | 补 `models/` 目录，`api/` 只做请求解析，业务逻辑移至 `services/` | P2 — 待重构 |

---

## §2 前端结构标准

新建及明确迁移的前端按 [前端技术规范](../preferences/frontend.md) 固定技术栈与自检命令；本节规定代码组织方式。

### §2.1 Vue 3 前端 — 目录结构

**[MANDATORY]** 所有新建 Vue 3 前端**必须**遵循以下目录结构：

```
web/src/
├── main.ts                 # 入口：createApp + 插件注册
├── AppRoot.vue             # 根组件
├── router.ts               # 路由配置（vue-router 4）
├── api.ts                  # axios 实例 + API 函数封装
├── auth.ts                 # 鉴权状态管理（isAuthenticated / currentUser）
├── style.css               # 全局样式（Tailwind 入口）
├── env.d.ts                # 类型声明
├── components/             # 通用组件，按类型或业务域归类
│   ├── base/BaseButton.vue
│   └── layout/AppHeader.vue
├── popup/                  # 函数式调用的弹窗，按类型或业务域归类
│   └── project/DeleteProjectPopup.vue
├── types/                  # 跨文件共享的业务类型，按业务域归类
│   └── project.ts          # 如 ProjectDto、ProjectListVO
├── views/                  # 页面级组件（与路由一一对应）
│   ├── Dashboard.vue
│   └── ...
├── composables/            # 组合式函数（业务逻辑封装，优先复用 VueUse）
│   └── useXxx.ts
└── stores/                 # Pinia stores（如需全局状态管理）
    └── xxx.ts
```

**关键约束：**

1. **[MANDATORY]** 组件与 TypeScript 写法、别名规则按 [Vue 与 TypeScript 编码规范](vue-typescript.md)。
2. **[MANDATORY]** API 调用统一封装在 `api.ts` 中，组件**禁止**直接 `axios.get(...)`。
3. **[MANDATORY]** 业务数据通过 API 获取，不用 localStorage 作为业务数据事实来源；纯界面偏好可本地保存，token 存储与身份策略遵循 [统一鉴权](unified-auth.md)，不能由此推导必须把 token 放进 localStorage。
4. 业务组合式逻辑封装为 `composables/useXxx.ts`，通用能力遵守 [VueUse 使用规范](vueuse.md) 的复用要求。
5. 样式及 UI 原语按 [样式规范](frontend-styles.md)。
6. **[MANDATORY]** 业务路由前缀不得与 Vite 静态输出目录 `/assets/` 冲突；修改路由时同时验证静态资源与直接访问页面。
7. **[MANDATORY]** 通用组件放 `components/{type}/`，基础封装放 `components/base/`。业务弹窗放 `popup/{type}/`，通过 [函数式弹窗](fn-component-gen.md) 调用。`type` 用职责或业务域命名，例如 `layout`、`project`。
8. **[MANDATORY]** 跨文件共享的接口请求与响应契约放 `types/<domain>.ts`，以 `XxxRequestDto`、`XxxResponseDto` 或语义明确的 `XxxDto` 命名。经前端转换的视图模型用 `XxxVO`，在 API 或业务模块的明确边界完成映射。仅供一个文件使用的类型就地声明。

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
| 前端技术栈 | [前端技术规范](../preferences/frontend.md) | — | 新建及明确迁移遵守固定选型；ranxin-view 的历史实现见 §2.2 |
| 样式与 UI | [样式规范](frontend-styles.md) | — | Tailwind v4 与 Reka UI |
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

- 本文档是前后端结构的唯一详细正文，由 [根规则](../../AGENTS.md)按任务触发读取，执行步骤见 [任务流程](../guides/ai-workflows.md)。
- 新建项目遵守适用框架的强制结构；现有项目重构在任务范围内对齐，框架差异见子系统局部规则。
- 新建子系统时，**必须先读**本文档确认模块结构。
- 现有子系统重构时，**必须对齐**本文档的模块结构标准。
