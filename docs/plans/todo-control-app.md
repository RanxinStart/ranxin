# Control App（规划中）

> 本文档描述的 Control App 尚未实现，属于未来规划。
> 文档目标：将 Control App 从概念推进到可直接进入开发阶段的工程蓝图，明确系统边界、模块拆分、目录结构、文件职责、数据模型、控制流与实施阶段。

---

## 1. 项目定位与目标

### 1.1 解决的问题

当前 Ranxin 生态的子系统增长后，以下操作依赖人工维护，容易出错：

* 新增子系统时，需要手动更新 `AGENTS.md`、创建 Docker 环境、编写 Nginx Gateway 的 `.conf` 文件。
* Gateway 配置分散、版本不可追溯，人工修改容易破坏路由规则。
* Entry 容器的启停缺乏统一入口，项目上下线状态不透明。
* 缺少一个地方可以总览所有子系统的健康状态、域名、内部服务地址。

### 1.2 Control App 的核心目标

* 成为 Ranxin 子系统的**唯一注册中心**。
* 成为 Nginx Gateway 配置文件的**唯一生成者**。
* 提供统一的 Web 界面，管理项目的上线、下线、启停与状态查看。
* 所有变更操作必须**可审计、可回滚**。

### 1.3 边界声明

* Control App **不处理业务路由逻辑**，只生成基于域名的 Gateway 分发配置。
* Control App **不替代 docker-compose 或容器运行时**，只通过调用 Docker API / docker-compose CLI 间接控制 Entry 容器的生命周期。
* Control App **不存储业务数据**，只存储项目元数据、配置版本与操作审计日志。
* Control App **不修改 Gateway 容器内的静态文件以外的任何东西**。

---

## 2. 生命周期管理模型

### 2.1 Control App 职责

| 职责 | 说明 |
|------|------|
| 项目注册（register） | 收集新项目的基本信息：项目名、域名、内部 Entry 服务名、依赖服务、健康检查路径等。 |
| 项目注销（unregister） | 从注册表中移除项目，下线其 Gateway 路由，并安全停止其 Entry 容器。 |
| Gateway 配置生成 | 根据注册表数据，为每个项目生成独立的 `.conf` 文件。 |
| Entry 启停控制 | 通过 Docker / docker-compose 启动或停止指定项目的 Entry 容器。 |
| 项目状态管理 | 维护项目的生命周期状态：draft / registered / online / offline / deprecated。 |
| 配置版本与审计 | 记录每一次配置变更、谁触发、变更前后差异、是否成功生效。 |

### 2.2 控制流

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│                              Control App Web UI / API                        │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                            Project Registry（项目注册表）                      │
│  存储：项目元数据、域名、Entry 服务名、依赖、健康检查路径、生命周期状态         │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           Config Generator（配置生成器）                       │
│  读取注册表，为每个 online 项目生成 Nginx `.conf`；按版本保存历史配置           │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           Gateway Reloader（网关重载器）                       │
│  校验生成配置语法 → 原子替换 Gateway 挂载目录 → 安全 reload Nginx              │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                              Gateway（只读加载生成目录）                       │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2.3 状态流转

```text
                    register
        ┌──────────────────────────────┐
        │                              │
        ▼                              │
    ┌────────┐     deploy            ┌────────┐
    │ draft  │ ────────────────────> │ online │
    └────────┘                       └────────┘
        │                              │   │
        │ update                       │   │ stop
        │                              │   ▼
        ▼                              │ ┌─────────┐
    ┌────────┬─────────────────────────┘ │ offline │
    │registered│                          └─────────┘
    └────────┘                              │
        │                                   │ start
        │ unregister                        ▼
        ▼                               ┌────────┐
      [deleted] <────────────────────── │ online │
                                        └────────┘
```

| 状态 | 含义 |
|------|------|
| draft | 已填写注册信息，但未完成校验，未生成配置。 |
| registered | 已注册并通过校验，但尚未上线。 |
| online | 已上线，Gateway 已加载其 `.conf`，Entry 容器正在运行。 |
| offline | 已注册，但当前未运行，Gateway 不加载其 `.conf`。 |
| deprecated | 已标记废弃，待后续清理删除。 |

---

## 3. 与现有子系统的关系

### 3.1 与 AGENTS.md 的关系

* `AGENTS.md` 是**全局规则与拓扑的书面来源**，Control App 不能替代它。
* 新子系统注册成功后，Control App 应提示维护者：**仍需手动更新 `AGENTS.md`**，保持文档与系统一致。
* 未来可考虑：Control App 提供导出功能，生成一段可粘贴到 `AGENTS.md` 的拓扑描述。

### 3.2 与 Nginx Gateway 的关系

* Gateway 容器只负责加载 `/etc/nginx/conf.d/generated/` 目录下的 `.conf` 文件。
* Control App 的 Config Generator 将生成的 `.conf` 文件写入该目录（通过 volume 挂载共享）。
* Gateway 不直接暴露任何管理接口，避免 Gateway 本身成为攻击面。

### 3.3 与 ranxin-data 的关系

* Control App 自身的数据库建议使用 ranxin-data 提供的 PostgreSQL 实例中的一个独立数据库，例如 `ranxin_control`。
* 项目注册表、配置版本、审计日志均存储于此。
* Control App 的 DDL 必须集中放在 `infra/ranxin-data/migrations/` 下，由 DB-Admin 统一发布，禁止在 Control App 内部硬编码初始化 SQL。

### 3.4 与各项目 Entry 容器的关系

* Control App 需要能够访问 Docker Daemon 或调用 docker-compose，才能控制 Entry 容器的启停。
* 在开发/测试环境，可以通过挂载 Docker socket 实现。
* 在生产环境，建议通过独立的 Lifecycle Agent 或 SSH 到宿主机执行，避免 Control App 直接持有过高权限。

---

## 4. 目录结构与文件职责

以下目录结构假设 Control App 作为独立子系统存放在 `ranxin/control/` 下。

### 4.1 顶层目录

```text
ranxin/control/
├── backend/                # 后端服务（Rust + Axum）
├── frontend/               # 前端界面（Vue 3 或 React，风格与 ranxin-view 一致）
├── nginx/                  # Control App 自身的 Gateway 配置
├── migrations/             # 仅保留引用说明，真实 DDL 在 infra/ranxin-data/migrations/ 下
├── docker-compose.yaml     # Control App 自身的一键拉起编排
├── Dockerfile.backend      # 后端容器镜像构建文件
├── Dockerfile.frontend     # 前端容器镜像构建文件
├── README.md               # 子系统说明与本地开发指南
└── .env.example            # 环境变量示例，不含真实密钥
```

### 4.2 backend/ 目录

```text
backend/
├── Cargo.toml              # Rust 项目依赖与元数据
├── src/
│   ├── main.rs             # 服务入口：加载配置、初始化数据库连接、启动 HTTP 服务
│   ├── config.rs           # 读取环境变量与配置文件，组装成应用配置对象
│   ├── error.rs            # 定义全局错误类型与错误响应格式
│   ├── router.rs           # 注册所有 API 路由，挂载到 /api 前缀
│   ├── state.rs            # 定义 AppState，包含数据库连接池、Docker 客户端、配置生成器
│   ├── modules/            # 业务模块，按 model-service-handler 结构组织
│   │   ├── mod.rs          # 模块注册入口，聚合各模块路由
│   │   ├── project/        # 项目管理模块
│   │   │   ├── mod.rs      # 注册 project 相关路由
│   │   │   ├── model.rs    # Project 数据模型与数据库表映射
│   │   │   ├── service.rs  # 项目注册、更新、注销、状态流转业务逻辑
│   │   │   └── handler.rs  # HTTP 请求处理函数，参数校验与响应封装
│   │   ├── config/         # Gateway 配置生成模块
│   │   │   ├── mod.rs      # 注册 config 相关路由
│   │   │   ├── model.rs    # ConfigVersion 数据模型
│   │   │   ├── service.rs  # 生成 `.conf`、保存版本、diff 对比、回滚逻辑
│   │   │   └── handler.rs  # 配置生成、预览、应用、回滚的 HTTP 接口
│   │   ├── lifecycle/      # 生命周期控制模块
│   │   │   ├── mod.rs      # 注册 lifecycle 相关路由
│   │   │   ├── model.rs    # LifecycleEvent 数据模型
│   │   │   ├── service.rs  # 启动、停止、重启 Entry 容器的逻辑
│   │   │   └── handler.rs  # 启停操作的 HTTP 接口
│   │   ├── audit/          # 审计日志模块
│   │   │   ├── mod.rs      # 注册 audit 相关路由
│   │   │   ├── model.rs    # AuditLog 数据模型
│   │   │   ├── service.rs  # 记录操作日志、查询日志列表
│   │   │   └── handler.rs  # 审计日志查询 HTTP 接口
│   │   └── dashboard/      # 仪表盘模块
│   │       ├── mod.rs      # 注册 dashboard 相关路由
│   │       ├── model.rs    # Dashboard 聚合数据模型
│   │       ├── service.rs  # 统计项目数量、在线数、健康状态、最近变更
│   │       └── handler.rs  # 仪表盘数据 HTTP 接口
│   ├── clients/            # 外部客户端封装
│   │   ├── docker.rs       # Docker API 客户端封装，负责容器启停与健康检查
│   │   └── nginx.rs        # Nginx reload 与配置校验封装
│   ├── templates/          # Nginx `.conf` 模板文件
│   │   └── project.conf.j2 # 单个项目的 Gateway 配置模板
│   └── db/                 # 数据库相关
│       ├── pool.rs         # 创建数据库连接池
│       └── migrate.rs      # 在启动时执行嵌入的迁移脚本（引用 ranxin-data 的版本化 SQL）
└── .dockerignore           # 构建后端镜像时忽略的文件
```

#### 关键文件说明

| 文件 | 作用 |
|------|------|
| `main.rs` | 程序入口，负责配置加载、连接池初始化、迁移执行、HTTP 服务启动。 |
| `config.rs` | 解析环境变量（数据库地址、Docker socket 路径、Gateway 配置输出目录、Nginx 容器名等）。 |
| `router.rs` | 统一挂载所有模块路由，统一 API 前缀 `/api`。 |
| `state.rs` | 定义 Axum 共享状态，供 handler 访问数据库、Docker 客户端、模板引擎等。 |
| `modules/project/model.rs` | 定义 Project 实体，包含 id、name、domain、entry_service、status、health_path、dependencies、created_at、updated_at 等字段。 |
| `modules/project/service.rs` | 实现项目注册、编辑、注销、状态流转，校验域名唯一性、entry_service 命名规范。 |
| `modules/config/service.rs` | 读取所有 online 项目，渲染 Nginx 模板，写入生成目录，保存 ConfigVersion 历史。 |
| `modules/lifecycle/service.rs` | 调用 Docker 客户端启动/停止/重启容器，并异步轮询健康状态。 |
| `modules/audit/service.rs` | 在每个关键操作前后写入审计记录，包括操作人、IP、操作类型、前后状态、是否成功。 |
| `clients/docker.rs` | 封装 Docker API 调用，隔离底层 SDK 细节，提供 start、stop、restart、inspect、health 方法。 |
| `clients/nginx.rs` | 执行 `nginx -t` 校验配置，执行 `nginx -s reload` 重载，捕获错误并阻止非法配置生效。 |
| `templates/project.conf.j2` | Nginx server 块模板，每个项目生成一个 `.conf`，只包含基于域名的 upstream 与 location。 |

### 4.3 frontend/ 目录

```text
frontend/
├── package.json            # 前端依赖与脚本
├── vite.config.ts          # Vite 构建配置
├── tsconfig.json           # TypeScript 配置
├── index.html              # 单页应用入口 HTML
├── src/
│   ├── main.ts             # 前端入口，初始化 Vue 应用
│   ├── App.vue             # 根组件
│   ├── router.ts           # Vue Router 配置
│   ├── api.ts              # 统一封装后端 API 请求
│   ├── style.css           # 全局样式，风格与 ranxin-view 保持一致
│   ├── components/         # 可复用组件
│   │   ├── AppHeader.vue   # 顶部导航栏
│   │   ├── AppSidebar.vue  # 左侧菜单
│   │   ├── ProjectCard.vue # 项目状态卡片
│   │   ├── ConfigDiff.vue  # 配置变更对比组件
│   │   └── AuditTimeline.vue # 审计时间线组件
│   ├── views/              # 页面级视图
│   │   ├── Dashboard.vue   # 总览仪表盘
│   │   ├── ProjectList.vue # 项目列表与管理
│   │   ├── ProjectForm.vue # 项目注册/编辑表单
│   │   ├── ConfigCenter.vue # 配置生成、预览、应用、回滚
│   │   ├── Lifecycle.vue   # 项目启停控制面板
│   │   └── AuditLogs.vue   # 审计日志查询
│   └── stores/             # Pinia 状态管理
│       └── project.ts      # 项目列表与状态的全局缓存
└── .dockerignore           # 构建前端镜像时忽略的文件
```

#### 关键文件说明

| 文件 | 作用 |
|------|------|
| `api.ts` | 封装所有后端接口调用，统一处理错误提示、loading 状态、baseURL。 |
| `router.ts` | 定义前端路由，如 `/dashboard`、`/projects`、`/config`、`/lifecycle`、`/audit`。 |
| `style.css` | 延续 ranxin-view 的视觉风格（cyberpunk / terminal HUD），保持生态一致性。 |
| `views/Dashboard.vue` | 展示项目总数、在线数、离线数、待发布配置数、最近审计事件。 |
| `views/ProjectList.vue` | 表格/卡片展示所有项目，支持筛选状态、搜索域名、进入编辑/启停/注销。 |
| `views/ProjectForm.vue` | 项目注册与编辑表单，包含字段校验、依赖选择、健康检查路径输入。 |
| `views/ConfigCenter.vue` | 显示当前生成配置预览、与上一次版本的 diff、一键应用、选择历史版本回滚。 |
| `views/Lifecycle.vue` | 为每个项目提供 start / stop / restart 按钮，显示健康状态与容器日志入口。 |
| `views/AuditLogs.vue` | 按时间倒序展示操作日志，支持按操作类型、项目、时间范围筛选。 |

### 4.4 nginx/ 目录

```text
nginx/
└── control.ranxin.cc.conf  # Control App 自身的 Gateway 路由配置
```

| 文件 | 作用 |
|------|------|
| `control.ranxin.cc.conf` | 在 Nginx Gateway 中定义 `control.ranxin.cc` 域名的 upstream 与转发规则，指向 Control App 的 Entry 容器（内部端口 80）。 |

### 4.5 docker-compose.yaml 与 Dockerfile

| 文件 | 作用 |
|------|------|
| `Dockerfile.backend` | 多阶段构建 Rust 后端可执行文件，最终放入轻量级容器镜像，暴露 80 端口。 |
| `Dockerfile.frontend` | 多阶段构建前端静态资源，最终用轻量级 Web Server（如 nginx:alpine）托管，暴露 80 端口。 |
| `docker-compose.yaml` | 定义 Control App 的 backend、frontend 服务，挂载 `ranxin-network`，配置健康检查、依赖数据库状态服务、挂载 Gateway 配置输出目录与 Docker socket（如需要）。 |
| `.env.example` | 列出所有需要的环境变量，如数据库地址、Docker 路径、Gateway 配置目录、Nginx 容器名等。 |

---

## 5. 数据模型设计

### 5.1 核心实体

#### Project（项目注册表）

| 字段 | 说明 |
|------|------|
| id | 主键，UUID 或自增整数。 |
| name | 项目英文标识，如 `ranxin-view`、`ranxin-data`，全局唯一。 |
| display_name | 人类可读的中文名，如「视觉展示舱」。 |
| domain | 主域名，如 `ranxin.cc`、`data.ranxin.cc`，全局唯一。 |
| extra_domains | 额外域名列表（JSON），如 `blog.ranxin.cc`。 |
| entry_service | Entry 容器服务名，如 `ranxin-view-web`，用于 Gateway upstream。 |
| entry_port | Entry 容器内部端口，固定为 80。 |
| health_path | 健康检查路径，如 `/api/health`，用于生命周期轮询。 |
| dependencies | 依赖服务列表（JSON），用于启动顺序与依赖可视化。 |
| status | 生命周期状态：draft / registered / online / offline / deprecated。 |
| compose_file_path | 该项目 docker-compose.yaml 的相对路径，如 `ranxin/view/docker-compose.yaml`。 |
| description | 项目描述。 |
| created_at / updated_at | 创建与更新时间。 |

#### ConfigVersion（配置版本）

| 字段 | 说明 |
|------|------|
| id | 主键。 |
| project_id | 关联项目，可为空表示全量生成。 |
| version_hash | 配置内容哈希，用于快速比对。 |
| content | 本次生成的完整 Nginx 配置内容。 |
| applied_at | 实际应用到 Gateway 的时间。 |
| applied_by | 操作人标识。 |
| is_active | 是否当前生效。 |
| created_at | 生成时间。 |

#### LifecycleEvent（生命周期事件）

| 字段 | 说明 |
|------|------|
| id | 主键。 |
| project_id | 关联项目。 |
| action | 动作类型：start / stop / restart / health_check。 |
| status | 执行状态：pending / success / failed。 |
| output | 操作输出或错误信息。 |
| triggered_by | 触发人。 |
| created_at | 事件时间。 |

#### AuditLog（审计日志）

| 字段 | 说明 |
|------|------|
| id | 主键。 |
| action | 操作类型：project_create / project_update / project_unregister / config_generate / config_apply / config_rollback / lifecycle_start / lifecycle_stop / lifecycle_restart。 |
| target_type | 目标类型：project / config / lifecycle。 |
| target_id | 目标 ID。 |
| before_state | 变更前状态（JSON）。 |
| after_state | 变更后状态（JSON）。 |
| operator | 操作人。 |
| ip_address | 操作来源 IP。 |
| success | 是否成功。 |
| error_message | 失败原因。 |
| created_at | 操作时间。 |

---

## 6. API 设计概要

所有 API 前缀为 `/api`。

### 6.1 Project 管理

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/projects` | 查询项目列表，支持按状态筛选。 |
| GET | `/api/projects/:id` | 查询单个项目详情。 |
| POST | `/api/projects` | 注册新项目。 |
| PUT | `/api/projects/:id` | 更新项目信息。 |
| DELETE | `/api/projects/:id` | 注销项目（软删除或标记 deprecated）。 |

### 6.2 配置管理

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/config/generate` | 根据当前注册表生成配置，返回生成结果与 diff。 |
| GET | `/api/config/preview` | 预览当前将要生成的配置内容。 |
| POST | `/api/config/apply` | 校验并应用生成的配置到 Gateway。 |
| GET | `/api/config/versions` | 查询配置历史版本。 |
| POST | `/api/config/rollback/:version_id` | 回滚到指定历史版本。 |

### 6.3 生命周期控制

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/lifecycle/:project_id/start` | 启动项目 Entry 容器。 |
| POST | `/api/lifecycle/:project_id/stop` | 停止项目 Entry 容器。 |
| POST | `/api/lifecycle/:project_id/restart` | 重启项目 Entry 容器。 |
| GET | `/api/lifecycle/:project_id/health` | 查询项目健康状态。 |
| GET | `/api/lifecycle/:project_id/logs` | 获取容器日志（流式或分页）。 |

### 6.4 审计与仪表盘

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/audit` | 查询审计日志列表。 |
| GET | `/api/dashboard` | 获取仪表盘聚合数据。 |

---

## 7. 控制流详细说明

### 7.1 项目注册流程

1. 用户在前端填写项目表单，提交到 `POST /api/projects`。
2. `project/service.rs` 校验：
   * name 是否符合命名规范（小写、字母数字横线）。
   * domain 是否全局唯一。
   * entry_service 是否可达或可解析。
   * compose_file_path 对应的文件是否存在。
3. 校验通过后写入 Project 表，状态为 `registered`。
4. `audit/service.rs` 记录 `project_create` 审计日志。
5. 返回成功响应，提示用户仍需手动更新 `AGENTS.md`。

### 7.2 项目上线流程

1. 用户在 `Lifecycle.vue` 点击「启动」项目。
2. 后端调用 `lifecycle/service.rs`，状态变为 `pending`。
3. `clients/docker.rs` 调用 Docker API 启动 Entry 容器（通过 compose_file_path 执行 docker-compose up -d）。
4. 启动后轮询 health_path，直到健康或超时。
5. 健康检查通过后，Project 状态变为 `online`。
6. 触发 `config/service.rs` 重新生成 Gateway 配置，包含该项目的 `.conf`。
7. `clients/nginx.rs` 执行 `nginx -t` 校验。
8. 校验通过后执行 `nginx -s reload`，并标记 ConfigVersion 为 active。
9. 任何一步失败都记录审计日志并回滚状态。

### 7.3 项目下线流程

1. 用户点击「停止」项目。
2. Project 状态变为 `offline`。
3. `config/service.rs` 重新生成配置，不再包含该项目。
4. 校验并 reload Gateway。
5. `clients/docker.rs` 停止 Entry 容器。
6. 记录审计日志。

### 7.4 配置回滚流程

1. 用户在 `ConfigCenter.vue` 选择历史版本。
2. 后端读取对应 ConfigVersion 的 content。
3. 将 content 写入生成目录作为临时文件。
4. 执行 `nginx -t` 校验。
5. 校验通过后替换正式文件并 reload。
6. 更新 is_active 标记，记录 `config_rollback` 审计日志。

---

## 8. 安全与权限边界

### 8.1 Gateway 配置不可人工修改

* Gateway 容器挂载的生成目录权限设置为只读（对 Gateway 容器而言）。
* 只有 Control App 的后端服务有写权限。
* 每次生成后必须执行 `nginx -t` 校验，失败时禁止 reload。

### 8.2 生命周期操作的安全约束

* 停止/重启操作必须二次确认。
* 禁止同时对一个项目并发执行多个生命周期操作。
* 停止 Entry 容器前必须先将其从 Gateway 配置中移除，避免流量黑洞。

### 8.3 审计与最小权限

* 所有写操作必须记录审计日志。
* Control App 数据库账号仅授予 `ranxin_control` 库的 `SELECT/INSERT/UPDATE/DELETE`，禁止 DDL。
* 如需访问 Docker socket，建议通过独立 Lifecycle Agent 代理，避免 Control App 容器直接挂载高权限 socket。

### 8.4 与 AGENTS.md 红线的对齐

* 路由只基于域名，不写入任何业务级路径如 `/api`。
* Gateway 配置由 Control App 生成，而非人工维护。
* Control App 自身也遵循：暴露 80 端口、挂载 ranxin-network、通过 `.conf` 文件接入 Gateway。

---

## 9. 部署与运行方式

### 9.1 本地开发

1. 在 `ranxin-data` 中执行对应迁移脚本，创建 `ranxin_control` 数据库。
2. 复制 `.env.example` 为 `.env`，填写本地数据库地址、Docker socket 路径、Gateway 生成目录。
3. 后端：`cargo run` 启动。
4. 前端：`npm run dev` 启动。
5. 本地 Nginx Gateway 挂载生成目录并 reload。

### 9.2 容器化部署

1. 构建 backend 与 frontend 镜像。
2. 在目标服务器执行 `docker-compose up -d`。
3. docker-compose 中声明：
   * 服务依赖 ranxin-data 数据库的健康检查。
   * backend 挂载 Gateway 配置输出目录。
   * backend 挂载 Docker socket（或配置远程 Docker API）。
   * frontend 通过 Nginx 提供静态资源。
   * 所有服务加入 `ranxin-network`。

### 9.3 与现有生态的集成

* 上线 Control App 后，将其自身作为一个项目注册到注册表中（自注册或手动录入）。
* 逐步将现有子系统（ranxin-view、ranxin-data、ranxin-agent-memory、ranxin-tools）录入注册表。
* 最终目标是：所有子系统的 Gateway 配置均由 Control App 生成。

---

## 10. 实施阶段规划

### 阶段一：最小可用版本（MVP）

目标：能够注册项目并生成 Gateway 配置。

* 完成后端 `project` 模块与数据库表。
* 完成 `config` 模块的生成与预览功能。
* 完成前端 `ProjectForm.vue`、`ProjectList.vue`、`ConfigCenter.vue`。
* 手动 reload Gateway 验证配置生效。
* 暂不支持自动启停容器。

### 阶段二：生命周期控制

目标：通过界面启动/停止项目 Entry 容器。

* 实现 `lifecycle` 模块与 Docker 客户端封装。
* 实现健康检查轮询。
* 完成前端 `Lifecycle.vue`。
* 上线/下线流程自动化。

### 阶段三：审计与回滚

目标：所有操作可追溯，配置可回滚。

* 实现 `audit` 模块，记录所有关键操作。
* 实现 `ConfigVersion` 历史版本与回滚。
* 完成前端 `AuditLogs.vue`、配置 diff 组件。

### 阶段四：仪表盘与生态迁移

目标：统一总览，全面接管 Gateway 配置。

* 实现 `dashboard` 模块与前端仪表盘。
* 将现有所有子系统录入注册表。
* 移除手工维护的 Gateway `.conf`，完全由 Control App 接管。
* 将 AGENTS.md 中的拓扑信息同步更新。

---

## 11. 风险与注意事项

| 风险 | 应对措施 |
|------|---------|
| Gateway 配置生成错误导致全站不可用 | 每次应用前执行 `nginx -t`；保留上一个 active 版本可快速回滚。 |
| Control App 本身下线后无法恢复 | 保留一个应急的静态 `.conf` 文件，在 Control App 故障时手动切换。 |
| Docker socket 权限过高 | 通过 Lifecycle Agent 代理或限制 API 调用范围。 |
| 状态不一致 | 启动时全量扫描 Docker 容器与 Gateway 配置，修正注册表状态。 |
| 并发操作冲突 | 对同一项目的生命周期操作加分布式锁或内存锁。 |

---

## 12. 待决策事项

1. 生命周期控制是否直接挂载 Docker socket，还是通过独立 Lifecycle Agent？
2. 前端技术栈选择 Vue 3（与 ranxin-data 一致）还是 React（与 ranxin-view 一致）？
3. 是否需要在第一阶段就接入 ranxin-data 的数据库审计，还是使用 Control App 自带的审计表？
4. 配置回滚是否支持单项目回滚，还是只能全量回滚？
5. 是否支持多环境（dev / staging / prod）的配置隔离？
