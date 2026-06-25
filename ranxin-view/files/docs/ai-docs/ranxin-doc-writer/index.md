---
title: ranxin-doc-writer
date: 2026-04-27
category: ai-docs
tags: [skill, 文档, ranxin-view, 归档, 前端, 知识管理]
status: archived
summary: 将内容快速归档到 ranxin-view 文档系统的 Skill，支持自动分类、内容提炼、frontmatter 生成和 commit。
---

---
title: ranxin-doc-writer
date: 2026-04-27
category: ai-docs
tags: [skill, 文档, ranxin-view, 归档, 前端, 知识管理]
summary: 将内容快速归档到 ranxin-view 文档系统的 Skill，支持自动分类、内容提炼、frontmatter 生成和 commit。
status: published
order: 997
attachments:
  - name: SKILL.md 原文
    file: SKILL.md
    desc: 原始 SKILL 定义文件
    url: /raw/ai-docs/ranxin-doc-writer/assets/SKILL.md
---

将内容快速归档到 ranxin-view 文档系统的 Skill。

## 核心概念

- **原始内容（raw）**：用户提供的素材，如 agent 原文、SKILL.md、笔记、对话记录等
- **加工内容**：将原始内容整理后写入 `docs/<category>/<slug>/index.md` 的正文
- **附件资源（assets）**：原始内容文件放入 `docs/<category>/<slug>/assets/`，AI 可通过 `/raw/<category>/<slug>/assets/<file>` 直接读取

**区别**：写入 `index.md` 的是给人类阅读的加工版本；`assets/` 里的是原始素材，供 AI 或其他服务直接引用。

## 内容提炼规则

当输入为 AI Skill / Prompt / Agent 原文等"指令型"内容时，`index.md` 正文需经过提炼，只保留**人类可读的知识部分**，去掉给 AI 执行的指令性内容。

### 保留写入 index.md 的内容

| 类型 | 说明 | 示例 |
|------|------|------|
| **定义与目的** | 这个东西是做什么的，一句话说清楚 | "视觉小说风格的 UI 设计语言" |
| **核心概念** | 有独立知识价值的设计原则、方法论、架构思路 | 三大设计支柱、色彩体系、组件分类 |
| **参考数据** | 结构化的对照信息 | 色值表、粒子类型对照表、分类关键词表 |
| **适用/排除场景** | 什么时候该用、什么时候不该用 | ✅ 适合 ❌ 不适合 |
| **注意事项** | 对人类使用者也有意义的提醒 | 性能影响、可访问性、移动端适配 |

### 丢弃不写入的内容

| 类型 | 说明 | 识别特征 |
|------|------|----------|
| **角色扮演指令** | 设定 AI 身份的语句 | "你是一个 XXX 专家" |
| **执行步骤** | 指导 AI 工作流的分步指令 | "Step 1: 先做什么"、"流程第 N 步" |
| **自我审查规则** | AI 用来检查自身输出的规则表 | R1-R8 规则表 |
| **输出格式约束** | 要求 AI 以特定格式回复的指令 | "使用 Markdown 表格输出" |
| **prompt 技巧** | 面向 AI 的语气/强调/兜底策略 | 重复强调、"如果不确定则..." |
| **冗余展开** | 为说服 AI 理解而写的长段解释 | 散文段落，核心信息已在表格中 |

### 提炼原则

1. **语气转换**：指令语气（"你应该..."）改为客观陈述（"该体系包含..."）
2. **结构保留**：原文的表格、列表等结构化内容直接保留，只去掉指令性列
3. **知识优先**：有独立知识价值则保留，否则丢弃
4. **不增不减知识**：不添加或丢弃原文的有价值知识点
5. **原始完整保留**：被丢弃的内容保留在 `assets/` 原始文件中

## 自动分类规则

| 分类 | 关键词/场景 | 常用 tags |
|------|------------|---------|
| **ai-docs**（AI 专栏） | LLM、GPT、Claude、机器学习、RAG、Prompt、Agent、Embedding、Skill、MCP、CoT、Agent 开发、AI 工作流 | ai, llm, gpt, claude, rag, prompt, agent, skill, mcp, 人工智能 |
| **article**（技术文章） | 架构、设计模式、前后端、技术思考、方案选型、深度原理 | 前端, 后端, 架构, 设计模式, 技术思考, 深度 |
| **web**（前端开发） | React、Vue、HTML、CSS、JavaScript、TypeScript、浏览器、DOM、动画、组件 | 前端, react, vue, css, javascript, typescript, 浏览器 |
| **language**（编程语言） | Python、Go、Rust、Java、语法糖、语言特性、SDK 学习 | python, go, rust, java, 语言学习 |
| **system**（系统后端） | Node.js、Express、Koa、数据库、API、Server、Linux、Docker、Nginx | node.js, 后端, 数据库, docker, linux, nginx |
| **tools**（开发工具） | Git、npm、pnpm、VSCode、Webpack、Vite、CLI、构建工具、调试工具 | git, npm, vscode, webpack, vite, 工具 |
| **debug**（调试记录） | Bug、Error、Exception、排查、解决、修复、Crash | debug, bug, 排查, 解决, 调试记录 |

## frontmatter 模板

```yaml
---
title: <title>
date: <YYYY-MM-DD>
category: <category>
tags: [<tags>]
summary: <前100字自动提取>
status: draft
order: 999
attachments:
  - name: <资源名称>
    file: <文件名>
    desc: <资源描述>
    url: /raw/<category>/<slug>/assets/<文件名>
---
```

### attachments 文件名强制规则

| 内容类型 | 文件名 |
|------|------|
| Skill 类 | `SKILL.md` |
| Prompt / 提示词模板 | `prompt.md` |
| Agent / Agent 原文 | `agent.md` |
| Rule / 规则定义 | `rule.md` |
| 无法判断类型 | `raw.md` |

## commit message 规范

- 新增：`docs: add <title> [skip ci]`
- 更新：`docs: update <title> [skip ci]`
- 加 `[skip ci]` 避免 CI 触发

## 注意

- 分类只能是已有分类（不自行新建分类）
- 若输入内容本身就是人类可读的文章/笔记（非指令型），则直接写入，无需套用提炼规则
- 构建使用 pnpm，确保 `/home/code-project/ranxin-view` 可访问
