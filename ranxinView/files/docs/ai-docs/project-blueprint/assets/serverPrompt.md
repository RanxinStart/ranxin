# 轻量服务模板（Lightweight Server Blueprint）

标准化轻量级服务规划模板，适用于 Agent BFF、内容分发、任务调度、状态管理等 API 服务。

## 核心结构

每个服务至少包含三个层：

| 层 | 说明 |
|------|------|
| **入口（Entry）** | 健康检查 / 根路由 / 服务信息 |
| **业务（Handlers）** | 主体 API 逻辑 |
| **收束（Outro）** | 错误兜底 / 关闭钩子 |

可扩展：中间件层（Middleware）、定时任务（Cron）

---

## 路由定义模板

每条路由按以下结构描述：

```
路径：
方法：
作用：（这个接口存在的意义）
入参：（请求参数 / body）
出参：（响应结构）
备注：（特殊逻辑 / 限流 / 缓存）
```

---

## 目录结构（通用模板）

```bash
server-name/
├── src/
│ ├── index.ts # 入口 & 启动
│ ├── app.ts # Express / Hono 实例 & 中间件注册
│ ├── routes/ # 路由定义
│ │ ├── entry.ts # 入口路由（/ /health）
│ │ ├── content.ts # 内容服务
│ │ ├── tasks.ts # 任务管理
│ │ └── state.ts # 状态快照
│ ├── handlers/ # 路由处理函数
│ ├── middleware/ # 中间件（logger / auth / cors）
│ ├── store/ # 数据层（内存 / 文件 / DB）
│ │ ├── content.ts
│ │ └── tasks.ts
│ ├── types/ # 类型定义
│ │ ├── content.ts
│ │ └── task.ts
│ └── utils/ # helpers.ts / errors.ts

├── data/ # 持久化数据（JSON / SQLite）
├── tests/ # 测试
├── package.json
├── tsconfig.json
└── README.md
```

---

## 数据结构（Data Schema）

### 内容（Content）

```
slug：唯一标识
title：标题
summary：摘要
body：正文（markdown / html）
tags：标签[]
date：日期（ISO）
status：draft | published
```

表达型内容可加：表层内容 / 补充说明 / 隐藏扩展

### 任务（Task）

```
id：唯一标识
title：任务名称
phase：所属阶段
desc：描述
status：pending | running | done | blocked | skipped
createdAt：创建时间（ISO）
updatedAt：更新时间（ISO）
```

---

## 中间件规划

| 类型 | 示例 |
|------|------|
| 基础中间件 | cors, json-parser, urlencoded |
| 日志中间件 | request-logger, error-logger |
| 安全中间件 | rate-limiter, auth, helmet |
| 业务中间件 | validator, cache, transformer |

---

## 状态设计

```
全局状态：
  - taskStore → 所有任务及进度
  - contentStore → 内容数据

局部状态：
  - 每个请求的 query / params / body

数据来源：
  - 内存（默认，开发阶段）
  - JSON 文件（轻量持久化）
  - SQLite / Redis（按需升级）
```

---

## 设计规范（Design Spec）

```
响应格式：JSON
编码：UTF-8
错误结构：{ error: string, detail?: string }
分页结构：{ data: [], page: number, limit: number, total: number }
时间格式：ISO 8601
状态码：200 成功 / 201 创建 / 400 参数错误 / 404 未找到 / 500 服务端错误
```

---

## 验收标准

```
功能完整：所有路由可访问，返回正确结构
错误兜底：404 / 500 不泄露堆栈
数据一致：CRUD 操作后状态正确
可对接：Agent 可通过 fetch 直接调用全部接口
可恢复：GET /api/state 可返回全量快照，供 Agent 上下文恢复
```

---

## 进度追踪系统

### 状态标记

| 标记 | 含义 |
|------|------|
| `[ ]` | 未开始 |
| `[~]` | 进行中（暂停也用此标记） |
| `[x]` | 已完成，验证通过 |
| `[!]` | 阻塞，需要解决后继续 |
| `[>]` | 已跳过，后续视情况补回 |

### plan.md 格式

```markdown
# 📋 [服务名称] — 开发计划

> 生成时间：YYYY-MM-DD HH:mm
> 最后更新：YYYY-MM-DD HH:mm
> 整体进度：█░░░░░░░░░ 10%（1/10）

---

## 当前状态

当前阶段：阶段一 — 项目初始化
当前任务：1.3 定义路由结构
卡点/备注：（阻塞或特殊说明，没有则留空）

---

## 阶段一：项目初始化（⬜⬜⬜）

- [x] 1.1 搭建项目结构
- [~] 1.2 安装依赖 & 配置开发环境
- [ ] 1.3 定义路由结构与类型

## 阶段二：数据层（⬜⬜）

- [ ] 2.1 定义数据结构（Content / Task）
- [ ] 2.2 实现内存 Store（CRUD）

## 阶段三：基础服务（⬜⬜⬜）

- [ ] 3.1 注册基础中间件（cors / json / logger）
- [ ] 3.2 实现入口路由（/ /health）
- [ ] 3.3 实现错误兜底（404 / 500）

## 阶段四：业务路由（⬜⬜⬜）

- [ ] 4.1 实现内容服务路由（GET/POST/PATCH）
- [ ] 4.2 实现任务管理路由（GET/POST/PATCH）
- [ ] 4.3 实现状态快照路由（GET /api/state）

## 阶段五：增强（⬜⬜⬜）

- [ ] 5.1 添加参数校验
- [ ] 5.2 添加请求限流
- [ ] 5.3 数据持久化（JSON 文件 / DB）

## 阶段六：收尾（⬜⬜⬜）

- [ ] 6.1 编写测试（核心路由覆盖）
- [ ] 6.2 编写 README（接口文档）
- [ ] 6.3 最终验收（对照验收标准）

---

## 变更日志

| 时间 | 操作 | 说明 |
| ---------------- | -------- | ------------ |
| YYYY-MM-DD HH:mm | 创建计划 | 初始生成 |
```

### 暂停与继续

**暂停时**：当前任务标 `[~]`，更新「当前状态」和「最后更新」时间

**继续时**：读「当前状态」，找第一个 `[~]` 或 `[ ]`，确认无 `[!]` 后继续，完成后标 `[x]`

**遇到阻塞**：标 `[!]` 并写原因，跳到下一个 `[ ]`，解决后回来继续