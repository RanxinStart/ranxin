# 如何编写高阶的 AI 行为准则 (How to Write Optimal AI Rules)

> 本文档总结了如何编写诸如 `AGENTS.md` 或 `.cursorrules` 这类给 AI 助手作为全局上下文（System Prompt）的文件。

## 1. 核心理念：从“知识库”到“主动式指令”

很多时候，人们会把架构文档或系统设计图直接丢给 AI，这种做法效果并不好。AI 在读取纯粹的“维基百科”式文档时，可能无法深刻领会哪些是可以妥协的，哪些是不可触碰的红线。

一个卓越的 AI 规则文件，应该像是在给一位新入职的高级工程师下达**强硬而具体的行为指令**。你需要定义它的**人设**、赋予它**超能力**、画出**红线**，并给出**标准工作流**。

## 2. 优秀配置文件的 4 个关键模块

### 模块一：角色设定与超能力 (Role & Superpowers)
不要只说“你是一个助手”，要赋予 AI 极高的专业标准和独特的视角。这能有效防止 AI 给出“虽然能跑但是很烂”的代码。

*   **设定头衔**：例如 Chief Architect, Staff Engineer, Security Expert。
*   **赋予超能力 (Superpowers)**：明确指出它在这份工作中最擅长什么。例如：“你能敏锐察觉系统耦合的腐败气味”、“你的代码总是拥有极高的容错率”。这种暗示会让 LLM 在生成结果时倾向于更高质量、更严谨的代码空间。

### 模块二：绝对红线 / 最高准则 (Prime Directives)
使用非常强烈、命令式的语气，将架构底线转化为对 AI 的硬性约束。AI 对这些词汇极其敏感。

*   **使用的词汇**：`[NEVER]`, `[ALWAYS]`, `[PROHIBITED]`, `绝对禁止`, `必须`。
*   **示例**：“[NEVER] 绝对禁止在 Nginx 网关中配置 /api 路由”、“[ALWAYS] 内部服务只暴露 80 端口”。

### 模块三：上下文与拓扑图 (Context & Topology)
AI 需要知道自己目前所处的环境。不要用冗长的文字描述，使用清晰的列表或简单的依赖关系图，让 AI 知道有哪些子系统、它们的定位是什么。

*   **示例**：列出现有服务、技术栈、对外域名等，让 AI 在修改 A 系统时，知道它与 B 系统的关系。

### 模块四：标准操作流程 (Workflow SOPs)
告诉 AI 当接到某种高频任务时，第一步、第二步应该怎么做。这能极大地减少你后续纠正它的次数。

*   **示例**：
    `When adding a new API endpoint:`
    1. Update the OpenAPI spec first.
    2. Ensure unit tests are written for the new edge cases.
    3. Do NOT modify the core database schema directly.

## 3. 最佳实践总结

1. **结构化比长篇大论好**：用 Markdown 的层级、加粗和列表，AI 解析这类结构的效率最高。
2. **英文提示词效果通常更好**：在核心指令（如 `NEVER`、`When creating...`）上使用英文，因为大模型对英文指令词的服从度通常更高。中文可以用于业务逻辑的解释。
3. **随着项目成长而迭代**：如果你发现 AI 反复在同一个地方犯错，说明规则不够强硬，立刻把它加入 `[Prime Directives]` 里。
