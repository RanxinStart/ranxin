# MCP Server 模板（MCP Server Blueprint）

标准化 MCP Server 规划模板，适用于 Agent 工具接入、外部数据源暴露、能力扩展等 MCP 协议服务。

## 核心结构

每个 MCP Server 至少包含三个层：

| 层 | 说明 |
|------|------|
| **入口（Entry）** | Server 初始化 / 协议握手 / 能力声明 |
| **能力（Capabilities）** | Tools / Resources / Prompts — 主体暴露逻辑 |
| **收束（Outro）** | 错误兜底 / 断开清理 / 生命周期钩子 |

可扩展：中间件层（鉴权 / 日志）、传输层切换（stdio / SSE / HTTP）

---

## 能力定义模板

### Tool 定义模板

每条 Tool 按以下结构描述：

```
名称：（函数名，snake_case）
作用：（这个工具做什么）
输入参数：
  - 参数名：类型 — 说明（required / optional）
输出：（返回值结构）
备注：（副作用 / 权限 / 限频 / 幂等性）
```

### Resource 定义模板

每条 Resource 按以下结构描述：

```
URI：（资源标识，如 file:///path 或 db://table/id）
作用：（这个资源提供什么数据）
MIME Type：（text/plain | application/json | ...）
内容：（返回什么）
备注：（更新频率 / 权限 / 大小限制）
```

### Prompt 定义模板

每条 Prompt 按以下结构描述：

```
名称：（prompt 名称）
作用：（这个提示词模板的使用场景）
参数：
  - 参数名：类型 — 说明（required / optional）
模板：（提示词内容结构）
备注：（适用模型 / token 预估）
```

---

## 目录结构（通用模板）

```bash
mcp-server-name/
├── src/
│ ├── index.ts # 入口 & Server 实例化
│ ├── server.ts # MCP Server 配置 & 能力注册
│ ├── tools/ # Tool 实现
│ │ ├── index.ts # 统一注册
│ │ ├── tool-name.ts # 单个 Tool
│ │ └── ...
│ ├── resources/ # Resource 实现
│ │ ├── index.ts # 统一注册
│ │ ├── resource-name.ts # 单个 Resource
│ │ └── ...
│ ├── prompts/ # Prompt 模板
│ │ ├── index.ts # 统一注册
│ │ ├── prompt-name.ts # 单个 Prompt
│ │ └── ...
│ ├── transport/ # 传输层（stdio / sse / http）
│ │ ├── stdio.ts
│ │ └── sse.ts
│ ├── types/ # 类型定义
│ │ ├── tool.ts
│ │ ├── resource.ts
│ │ └── prompt.ts
│ ├── utils/ # helpers / errors / logger
│ └── config.ts # 环境变量 & 启动配置

├── data/ # 本地数据（如需）
├── tests/ # 测试
├── package.json
├── tsconfig.json
└── README.md
```

---

## 数据结构（Data Schema）

### Tool Input Schema（JSON Schema）

```
{
  "type": "object",
  "properties": {
    "参数名": {
      "type": "string | number | boolean | array | object",
      "description": "参数说明"
    }
  },
  "required": ["必填参数"]
}
```

### Tool Output

```
content: [
  { type: "text", text: "返回文本" },
  { type: "image", data: "base64...", mimeType: "image/png" }
]
isError: boolean（可选，标记执行失败）
```

### Resource Content

```
contents: [
  { uri: "资源URI", mimeType: "类型", text: "文本内容" | blob: "二进制" }
]
```

---

## 能力规划

| 类型 | 示例 |
|------|------|
| 工具（Tools） | search-docs, create-file, query-db, call-api |
| 资源（Resources） | file:///config.json, db://users, https://api.example.com/data |
| 提示词（Prompts） | code-review, summarize, translate |

---

## 状态设计

```
Server 状态：
  - initialized: boolean — 是否完成协议握手
  - capabilities: { tools, resources, prompts } — 已注册能力
  - transport: "stdio" | "sse" | "http"

运行时状态：
  - 当前活跃 Tool 调用
  - 缓存的 Resource 内容
  - 会话上下文（如有）

数据来源：
  - 本地文件系统
  - 外部 API / 数据库
  - 进程环境变量
```

---

## 设计规范（Design Spec）

```
协议版本：MCP 2024-11-05（或最新）
传输方式：stdio（默认）/ SSE / Streamable HTTP
编码：UTF-8
错误结构：MCP 标准 error（code + message + data）
Tool 命名：snake_case
Resource URI：遵循 URI 规范
JSON Schema：Draft 2020-12
```

---

## 验收标准

```
协议合规：能通过 MCP Inspector 连接 & 握手成功
能力完整：所有 Tool / Resource / Prompt 可被客户端发现 & 调用
参数校验：缺少必填参数时返回标准错误，不崩溃
错误兜底：Tool 执行异常时返回 isError + 错误信息，不泄露堆栈
传输稳定：stdio 模式下 stdin 断开能优雅退出
可对接：Claude / Cursor / 其他 MCP 客户端可直接连接使用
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
# 📋 [Server 名称] — 开发计划

> 生成时间：YYYY-MM-DD HH:mm
> 最后更新：YYYY-MM-DD HH:mm
> 整体进度：█░░░░░░░░░ 10%（1/10）

---

## 当前状态

当前阶段：阶段一 — 项目初始化
当前任务：1.3 选择传输方式
卡点/备注：（阻塞或特殊说明，没有则留空）

---

## 阶段一：项目初始化（⬜⬜⬜）

- [x] 1.1 搭建项目结构
- [~] 1.2 安装依赖（@modelcontextprotocol/sdk 等）
- [ ] 1.3 选择传输方式（stdio / SSE / HTTP）

## 阶段二：Server 骨架（⬜⬜）

- [ ] 2.1 创建 MCP Server 实例 & 能力声明
- [ ] 2.2 实现传输层接入 & 生命周期钩子

## 阶段三：工具开发（Tools）（⬜⬜⬜）

- [ ] 3.1 定义 Tool Input Schema（JSON Schema）
- [ ] 3.2 实现核心 Tool（tool-name）
- [ ] 3.3 实现其余 Tool & 统一注册

## 阶段四：资源暴露（Resources）（⬜⬜⬜）

- [ ] 4.1 定义 Resource URI 映射
- [ ] 4.2 实现 Resource 读取逻辑
- [ ] 4.3 实现 Resource 模板（动态 URI）

## 阶段五：提示词模板（Prompts）（⬜⬜⬜）

- [ ] 5.1 设计 Prompt 模板内容
- [ ] 5.2 实现 Prompt 注册 & 参数化

## 阶段六：收尾（⬜⬜⬜）

- [ ] 6.1 MCP Inspector 全量验证
- [ ] 6.2 实际客户端对接测试（Claude / Cursor）
- [ ] 6.3 编写 README（能力清单 & 配置说明）
- [ ] 6.4 最终验收（对照验收标准）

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