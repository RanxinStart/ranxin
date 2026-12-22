# Ranxin 架构设计规范（Architecture Contract）

## 1. 架构目标

Ranxin 架构的核心目标不是优化请求链路或减少代理层数，而是：

> **在多项目、多服务的持续扩展下，维持系统边界清晰与复杂度不回流**

具体目标包括：

* 隔离基础设施职责与业务职责
* 限制系统复杂度扩散路径
* 保持项目可独立部署与迁移
* 避免 Host Nginx 承载业务语义
* 将服务复杂度收敛到项目内部 Entry 层

---

## 2. 总体架构分层

```text
[ Internet ]
     ↓
[ Host Nginx ]
     ↓（仅域名级转发）
[ Ranxin Gateway ]
     ↓（项目级路由）
[ Project Entry Layer ]
     ↓（服务编排）
[ Internal Services ]
```

---

## 3. 分层职责定义

### 3.1 Host Nginx（基础设施层）

职责：

* SSL 终止
* 域名解析入口
* 转发到 Ranxin Gateway

约束：

* 不允许出现任何路径级路由
* 不允许绑定具体业务服务
* 不允许感知项目内部结构

规则：

> Host Nginx 只知道"域名 → Gateway"，不知道任何应用细节。

---

### 3.2 Ranxin Gateway（应用边界层）

职责：

* 管理 Ranxin 内部所有项目的入口映射
* 提供项目级路由分发
* 控制项目上线与下线

映射粒度：

```text
domain → project-entry
```

约束：

* 不允许配置 `/api`、`/ws` 等路径级规则
* 不允许感知项目内部服务结构
* 不允许直接代理到具体服务容器

规则：

> Gateway 只知道"项目"，不知道"项目内部结构"。

---

### 3.3 Project Entry（项目聚合层）

职责：

* 聚合项目内部所有服务
* 统一对外暴露项目入口
* 管理内部路由与服务编排

典型路由示例：

```text
/       → frontend service
/api    → backend service
/ws     → websocket service
/mcp    → agent service
```

约束：

* 不允许被 Gateway 拆解为细粒度路径规则
* 允许管理内部所有服务拓扑
* 不对外暴露内部服务端口

规则：

> Entry 是唯一了解"服务结构"的层。

---

### 3.4 Internal Services（业务层）

职责：

* 执行业务逻辑
* 提供 API / Web / MCP / DB 等能力

约束：

* 不直接暴露公网
* 只通过 Entry 层访问

以上约束针对对外流量。经授权的内部服务间 API 调用及业务服务访问所属数据库走内部网络，不要求数据库协议经过 HTTP Entry。

---

## 4. 核心设计原则（Invariants）

以下规则是系统稳定性的基础，不可违反：

### Rule 1：Host Nginx 不得承载业务语义

* 禁止路径级配置
* 禁止项目级配置扩散

---

### Rule 2：Gateway 不得感知服务细节

* 只能处理 project → entry 映射
* 不得配置 /api /ws 等路径规则

---

### Rule 3：Entry 是唯一服务感知层

* 负责内部路由与服务编排
* 可以管理多个服务
* 不对外暴露服务拓扑

---

## 5. 架构退化防护机制

以下行为视为架构退化：

* Gateway 出现路径级规则
* Host Nginx 出现业务配置
* Entry 被绕过直接访问内部服务
* 服务端口暴露给 Gateway 或 Host

一旦发生，说明：

> 系统复杂度正在从下层向上层回流

---

## 6. 架构本质说明

Ranxin 架构的本质不是代理链路设计，而是：

> **通过严格分层，将系统复杂度限制在项目内部，避免全局配置膨胀**

核心思想：

* 复杂性允许存在，但必须局部化
* 上层不理解下层
* 下层不污染上层
* 每一层只负责自己的"认知边界"

---

## 7. 总结

Ranxin 架构的核心不是"多层 nginx"，而是：

> **用分层边界约束系统认知扩散路径，使复杂度可持续增长而不崩溃**

---

## 8. 数据层规范（Data Layer Contract）

> 本节为多项目架构「通用数据基础设施与自治管理白皮书」的工程落地点。
> 数据层由独立子系统 `ranxin-data` 承载，遵循数据自治、架构解耦、单一事实来源、最小特权四大理念。

### 8.1 数据基础设施子系统定位

`ranxin-data` 是与业务子系统并列的**基础设施项目**，职责：

* 承载 PostgreSQL 多库实例（逻辑隔离为主，物理隔离为辅）
* 集中管理所有业务库的 Schema 迁移脚本（migrations/）
* 提供自研 DB-Admin 管理中心（资产浏览/SQL 终端/异步导入导出/审计日志）
* 预留 Data-API 网关出口（阶段二）

**目录结构遵循白皮书规范：**

```
infra/ranxin-data/
├── api/                      # Data-API 接口定义（阶段二）
├── cmd/data-api/             # Data-API 网关源码（阶段二）
├── config/databases.yaml     # 数据库拓扑与访问边界声明
├── deployments/              # 部署清单与初始化脚本
├── management/               # DB-Admin 自定义配置（预留）
├── migrations/               # 版本化 SQL 变更脚本（SSOT）
│   ├── common/               # 公共配置共享库
│   ├── view/                 # ranxin-view 专属业务库（PG）
│   ├── tools/                # ranxin-tools 专属库（PG）
│   ├── memory/               # ranxin-agent-memory 专属库（PG+pgvector）
│   ├── control/              # ranxin-control 专属库（PG）
│   └── admin/                # DB-Admin 自身元数据库
└── docker-compose.yaml       # 子系统入口（PG + DB-Admin Server/Web + Entry）
```

### 8.2 数据访问分层

```text
[ 业务子系统 (view/tools/memory) ]
            ↓
[ Data Access Layer (阶段二：Data-API / SDK) ]
            ↓
[ ranxin-data: PG 多库实例 ]
```

**阶段一现状：** 业务子系统仍直连所属业务库（最小特权账号），Schema 由 migrations 集中管理。
**阶段二目标：** 引入 Data-API 网关，业务服务不直连 DB，通过 API 边界交互，底层数据库迁移对业务透明。

### 8.3 核心不变量（Invariants）

| 编号 | 规则 | 违反即架构退化 |
|------|------|----------------|
| D1 | 所有 DDL 必须经 `migrations/` 集中管理，由 DB-Admin 审计 | 业务代码内硬编码 `CREATE TABLE` |
| D2 | 业务账号仅授予所属库 DML 权限 | 业务账号持有 DDL 或跨库权限 |
| D3 | 跨库 JOIN 禁止 | 代码中出现跨 `db_ranxin_*` 的 JOIN |
| D4 | 凭证由 .env 注入，不入库 | .env 或密码出现在 Git |
| D5 | 管理面板默认只读 | DB-Admin 账号持有越权写权限 |
| D6 | 数据导入/导出走异步 Job Queue | 大文件直接同步处理撑爆内存 |

### 8.4 数据库隔离策略

* **业务隔离**：每个业务子系统一个独立 database（`db_ranxin_<subsystem>`）
* **公共共享**：`db_ranxin_common` 存放跨项目字典与审计元数据，业务服务不直接读写
* **管理面板元数据**：`db_admin`（DB-Admin 自身元数据库）独立于业务库
* **历史 SQLite 说明**：view 的早期 SQLite 方案仅作历史背景；当前数据库接入以子系统配置结构和集中迁移注册为准，不据此新增第二套数据库。

### 8.5 迁移脚本规范

* 命名规则：`V__<版本号>__<蛇形描述>.sql`（如 `V__1.0.1__add_user_status.sql`）
* 脚本必须幂等（使用 `CREATE TABLE IF NOT EXISTS` / `ON CONFLICT DO NOTHING`）
* 严禁在生产手动执行 DDL，一律经 DB-Admin 审计后发布
* 当前机制：按 [迁移规范](database-migrations.md)由 DB-Admin 启动时重放已注册脚本；尚无“CI/CD 仅应用未执行版本”的保证。部署必须在任务已授权时执行。

### 8.6 管理面板边界

* `data.ranxin.cc` → DB-Admin Web（自研数据库管理中心）
  * `/` → Vue 3 前端（资产中心 / SQL 终端 / 导入导出 / 审计日志）
  * `/api/` → Rust/Axum 后端（资产 CRUD / SQL 拦截 / 异步任务 / 审计记录）
* 经网关层转发至 `data-entry`，由 Entry 基于路径分发到 db-admin-web 与 db-admin-server
* 安全红线：
  * 管理面板仅内网/堡垒机访问，不对公网暴露
  * SQL 终端经 `SqlGuard` AST 解析拦截器，DROP/TRUNCATE/ALTER/DELETE/INSERT/UPDATE 一律拦截
  * 导入场景放宽至允许 CREATE/INSERT/UPDATE/DELETE，但 DROP/TRUNCATE/ALTER 仍拦截
  * 导入 SQL 全程事务保护，失败全量回滚
  * 导出文件流式写入（Anti-OOM），容器内存占用稳定 ≤200MB
  * 凭证（admin_db_assets.db_password）AES-256-GCM 加密存储，密钥由 .env 注入

## 9. Gateway 配置与生命周期操作

- 路由由 ranxin-control 生成到 `nginx-generated/00-generated.conf`；修改生成逻辑与数据源，不将生成文件作为人工维护的规则来源。
- apply/rollback 将数据库更新置于事务中，候选配置先写临时文件并用 `nginx -t` 验证，再原子替换和应用；覆盖每个失败阶段的补偿。DB、文件与 Nginx 并非同一个原子事务，不能省略文件恢复或 reload 失败处理。
- 项目上线状态只在 Gateway apply 成功后更新；失败按现有契约回退 offline，并记录审计和事件结果。
- control 启动后延迟 10 秒执行 `reconcile_pending_events`，协调中断后遗留的 pending 生命周期事件；保留幂等恢复能力。
- 本地验证使用隔离配置与替身服务覆盖候选校验失败、文件替换失败、应用失败和重启恢复；真实 apply、reload、重启遵循当前任务授权范围。

## 10. 相关视觉设计

可复用的视觉语言见[高可视化极简设计风格](../preferences/high-visualization-style.md)，配套[设计样张](http://127.0.0.1:23600/rules/visual-workbench#design-preview)展示色彩、排版、空间与关系表达。它只约定呈现方式，业务内容、关系和功能由实际需求确定。

视觉理念与本文件的系统架构契约分别维护。其他项目先核对既有风格选择；多套理念均适用且尚未选定时，按[设计选用规则](../guides/rule-visualization.md)比较后确定。
