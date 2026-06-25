---
name: ranxin-doc-writer
description: 将内容快速归档到 ranxin-view 文档系统，自动生成 frontmatter 并支持 commit；用户提到"覆盖原文"时执行更新覆盖。适用场景：用户想快速保存一篇笔记/文章、用户说"记录到我的文档"、用户发了一段文字要求归档到文档库、用户说"覆盖原文"要求更新已有文档时。排除场景：仅阅读或查询文档、需要生成完整网页的场合。
---

# ranxin-doc-writer

## When to Activate

当用户要求将内容归档到 ranxin-view 文档系统时激活。典型触发表达包括"记录到我的文档"、"归档到文档库"、"保存这篇笔记"，以及"覆盖原文"（表示更新已有文档）。

---

## Step 1: 解析输入

从用户输入中提取以下信息：

| 字段 | 说明 | 必需 |
|------|------|------|
| **标题** | 文档标题，若用户未提供则从正文首行或内容主题推断 | 是 |
| **正文内容** | 用户提供的完整素材（文章、笔记、Skill 原文、对话记录等） | 是 |
| **操作类型** | 新增（默认）或更新（用户明确提到"覆盖原文"时） | 是 |

**异常处理**：若输入内容过短或无法判断主题，向用户确认标题和归档意图，每次只问一个问题。

---

## Step 2: 判断操作类型

根据用户表达判断是**新增**还是**更新**：

| 用户表达 | 操作类型 | 行为 |
|----------|----------|------|
| 默认（无覆盖关键词） | **新增** | 创建新文档，若路径已存在则提醒用户 |
| "覆盖原文"、"更新一下"、"重新生成" | **更新** | 覆盖已有的 `index.md`，重新生成 frontmatter 和正文 |

- **更新模式下**：`assets/` 中的原始文件同样重新写入覆盖，commit message 使用 `docs: update <title> [skip ci]`
- **新增模式下**：若检测到目标路径已存在文件，提示用户确认是覆盖还是更换 slug

---

## Step 3: 自动分类与 tags 生成

根据内容主题自动判断分类，优先级从高到低：

| 分类 | 关键词/场景 | 常用 tags |
|------|------------|---------|
| **ai-docs** | LLM、GPT、Claude、机器学习、RAG、Prompt、Agent、Skill、MCP、CoT、AI 工作流 | ai, llm, gpt, claude, rag, prompt, agent, skill, mcp |
| **article** | 架构、设计模式、前后端、技术思考、方案选型、深度原理 | 前端, 后端, 架构, 设计模式, 技术思考 |
| **web** | React、Vue、HTML、CSS、JavaScript、TypeScript、浏览器、DOM、组件 | 前端, react, vue, css, javascript, typescript |
| **language** | Python、Go、Rust、Java、语法糖、语言特性 | python, go, rust, java, 语言学习 |
| **system** | Node.js、Express、数据库、API、Server、Linux、Docker、Nginx | node.js, 后端, 数据库, docker, linux |
| **tools** | Git、npm、pnpm、VSCode、Webpack、Vite、CLI、构建工具 | git, npm, vscode, webpack, vite, 工具 |
| **debug** | Bug、Error、Exception、排查、解决、修复 | debug, bug, 排查, 解决, 调试记录 |

**判断技巧**：
- 涉及 AI/LLM/Skill/MCP/Agent 开发 → `ai-docs`
- 程序员的开发工具（Git、npm、Docker）→ `tools`
- 通用技术深度思考/架构 → `article`

**约束**：只能使用已有分类，不自行新建。

---

## Step 4: 处理原始素材文件（assets）

**判断是否需要保存原始素材**：

- 输入为 AI Skill / Prompt / Agent / Rule 原文等"指令型"内容 → **必须保存原文到 assets/**
- 输入为用户自己写的文章/笔记（人类可读） → **询问用户是否需要保存原始版本**

**原始文件存档规则（强制）**：

> 放入 `assets/` 的原始文件必须是**完整原文，一字不漏**。不得修改、删减、提炼、重排任何内容。提炼加工只发生在 `index.md` 正文，`assets/` 是原始存档。

**文件命名规则**（按类型强制）：

| 内容类型 | 文件名 |
|----------|--------|
| Skill 定义 | `SKILL.md` |
| Prompt / 提示词模板 | `prompt.md` |
| Agent 原文 | `agent.md` |
| Rule / 规则定义 | `rule.md` |
| 无法判断类型 | `raw.md` |

**写入路径**：`docs/<category>/<slug>/assets/<文件名>`

**frontmatter 声明**：在 `attachments` 字段中声明资源，AI 访问路径为 `/raw/<category>/<slug>/assets/<文件名>`

---

## Step 5: 加工正文（index.md）

根据输入内容类型选择加工方式：

### 5a. 指令型内容（Skill / Prompt / Agent / Rule 原文）

需经过内容提炼，只保留人类可读的知识部分：

**保留**：

| 类型 | 说明 |
|------|------|
| 定义与目的 | 这个东西是做什么的 |
| 核心概念 | 有独立知识价值的设计原则、方法论 |
| 参考数据 | 结构化的对照信息（色值表、分类表等） |
| 适用/排除场景 | 什么时候该用、不该用 |
| 注意事项 | 对人类使用者有意义的提醒 |

**丢弃**：

| 类型 | 识别特征 |
|------|------|
| 角色扮演指令 | "你是一个 XXX 专家" |
| 执行步骤 | "Step 1: 先做什么" |
| 自我审查规则 | R1-R8 规则表 |
| 输出格式约束 | "使用 Markdown 表格输出" |
| prompt 技巧 | 重复强调、兜底策略 |
| 冗余展开 | 核心信息已在表格/列表中的散文段落 |

**提炼原则**：

1. **语气转换**：指令语气（"你应该..."）→ 客观陈述（"该体系包含..."）
2. **结构保留**：表格、列表等结构化内容直接保留，去掉指令性列
3. **知识优先**：去掉 AI 指令后是否仍有独立知识价值——有则留，无则丢
4. **不增不减**：不添加原文没有的知识，也不丢弃有价值的知识点

### 5b. 非指令型内容（文章 / 笔记 / 技术文档）

直接写入正文，不做提炼处理。仅做必要的格式整理（修复 Markdown 格式、统一标题层级等）。

---

## Step 6: 生成 frontmatter 并写入文件

### 6a. 生成 frontmatter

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

- 无附件时省略 `attachments` 字段
- `summary` 从正文前 100 字自动提取

### 6b. 正文标题规则

> **frontmatter 中已有 `title` 字段时，正文不再添加 `# 一级标题`**，直接从正文内容开始。避免标题重复。

### 6c. 写入文件

将 frontmatter + 正文写入 `docs/<category>/<slug>/index.md`

---

## Step 7: 构建与部署

执行构建和同步：

```bash
cd /home/code-project/ranxin-view && pnpm build && rsync -av --delete dist/ /var/www/ranxin-view/
```

构建时 `docs/<category>/<slug>/assets/` 下的所有文件自动复制到 `dist/raw/<category>/<slug>/assets/`。

**异常处理**：构建失败时展示错误信息，不执行后续 commit 步骤。

---

## Step 8: Commit 与 Push

1. **生成 commit message**：
 - 新增：`docs: add <title> [skip ci]`
 - 更新：`docs: update <title> [skip ci]`
 - `[skip ci]` 避免 CI 触发

2. **展示结果摘要**：向用户展示写入路径、分类、tags、commit message

3. **询问用户是否 commit + push**，等待确认后执行

---

## Output Format

每次完成归档后，输出以下摘要：

```
✅ 文档已归档
- 路径：docs/<category>/<slug>/index.md
- 分类：<category>
- 标签：<tags>
- 原始文件：assets/<文件名>（如有）
- 操作类型：新增 / 更新
- 建议 commit：docs: add/update <title> [skip ci]
```
