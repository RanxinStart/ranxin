---
title: Skill Optimizer
date: 2026-04-27
category: ai-docs
tags: [openclaw, claude, skill, optimization, guide]
status: published
summary: 审查和优化 OpenClaw / Claude Skill 的 name 和 description 定义的完整指南，涵盖渐进式披露原则、审查规则表和优化框架。
---

# Skill Optimizer

审查和优化 OpenClaw / Claude Skill 的 name 和 description 定义的完整指南。

## 核心设计理念

### 渐进式披露原则（Progressive Disclosure）

Claude Skills 的核心设计哲学是**信息分层加载**：

| Level | 内容 | 加载时机 | Token 成本 |
|-------|------|---------|-----------|
| **Level 1** | `name` + `description` | 始终加载，用于触发判断 | 约 100 tokens |
| **Level 2** | `SKILL.md` 主体内容 | 仅在 Skill 被触发后加载 | 按需 |
| **Level 3** | 资源与代码 | 仅在指令中引用时读取 | 按需 |

**核心启示**：`description` 属于 Level 1，必须极其精炼、准确。实现细节、示例代码、格式说明等 Level 2/3 内容不应出现在 `description` 中。

---

## Description 写法参考

四种常见开头方式，不做硬性要求：

| 开头方式 | 示例 | 适用情况 |
|---------|------|---------|
| 动词开头（说明做什么） | `扫描你的 Claude Code 配置，检测安全漏洞……` | 操作型/工具型 skill |
| 名词开头（说明是什么） | `Rust 测试模式，涵盖单元测试、集成测试……` | 知识型/参考型 skill |
| Use when 开头（说明何时用） | `当你在生产环境中工作时，使用此 skill 防止破坏性操作。` | 触发条件明确的 skill |
| 混合式（做什么 + 何时用） | `审计、规划并实施 SEO 优化……当用户需要……时激活。` | 信息最完整，推荐但不强制 |

**核心标准**：让 AI 能准确判断何时激活这个 skill。

---

## SKILL.md 正文结构参考

根据 Skill 性质选择对应正文结构：

| Skill 性质 | 推荐章节组合 | 适用场景 |
|-----------|------------|---------|
| **操作型**（执行具体任务） | When to Activate → Workflow + Step → Output Format → Anti-Patterns | 代码生成、项目搭建、部署脚本 |
| **知识型**（查阅参考） | When to Activate → Core Concepts → Patterns & Anti-Patterns → References | 编码模式、API 参考、框架指南 |
| **规则型**（约束规范） | When to Activate → Scope Boundaries → Non-Negotiable Rules → DO/DON'T | 代码规范、安全策略、品牌指南 |
| **决策型**（评估选型） | When to Activate → Decision Frameworks → Scoring Model → Key Edge Cases | 技术选型、方案对比、审计评估 |
| **编排型**（多 agent 协作） | When to Activate → Agents → Protocol + Commands → Failure Modes + Recovery | 多角色协商、流水线编排 |

---

## 反模式写法参考

| 大类 | 核心特征 | 推荐写法 | 适用场景 |
|------|---------|---------|---------|
| **对比型** | 好坏对照，直观纠错 | FAIL/PASS 对比、DO/DON'T 清单 | 代码规范、行为约束 |
| **流程型** | 编号步骤，可执行 | 分支 Workflow、Phase+Step | 操作类、搭建类 |
| **参考型** | 知识密集，查阅用 | 长篇幅参考、检查表驱动 | 框架指南、领域知识 |

---

## Name 审查规则

| 规则 | 名称 | 通过条件 |
|------|------|---------|
| N1 | 命名格式 | 全小写，单词间用连字符 `-` 连接（kebab-case） |
| N2 | 具体性 | 不使用 `coding`、`tools`、`helper`、`utils`、`assistant` 等过度泛化的词 |
| N3 | 长度 | 由 2 到 4 个单词组成 |
| N4 | 词性 | 优先使用名词或名词短语；避免模糊动词（`do`、`make`、`run`、`handle`） |
| N5 | 唯一性 | 批量审查时，检查是否与其他 Skill 重名 |

---

## Description 审查规则

| 规则 | 名称 | 通过条件 |
|------|------|---------|
| D1 | 功能概述 | 清晰说明 Skill **能做什么**或**何时使用**，不是 name 的简单翻译 |
| D2 | 适用场景 | 用自然语言描述 2~5 种触发场景，避免"触发词：xxx"的关键词列表 |
| D3 | 排除场景 | 明确列出容易与本 Skill 混淆的场景，划定工作边界 |
| D4 | 冗余检查 | 不包含示例代码、格式说明、权限声明、实现细节、Prompt 指令 |
| D5 | 长度 | 建议 100~250 字符 |
| D6 | 重复检查 | 不与 name 简单重复，补充 name 未覆盖的具体信息 |
| D7 | 语言一致性 | 与目标系统语言一致（中文 Skill 用中文描述） |
| D8 | 触发有效性 | 适用场景描述能被用户自然语言有效触发 |
| D9 | 可区分性 | 包含足够独特信息，拉大与相似 skill 的语义距离 |

---

## Skill 级别审查规则（仅批量审查时执行）

| 规则 | 名称 | 通过条件 |
|------|------|---------|
| S1 | 职责单一 | 一个 Skill 只聚焦于解决一类相关问题 |
| S2 | 功能重叠 | 多个 Skill 之间功能边界清晰，无明显重复 |
| S3 | 语义距离 | 多个 Skill 的 description 在语义上有明显距离 |

---

## 综合评分标准

**关键规则**（必须通过）：N1、N2、D1、D3、D4

**次要规则**（建议通过）：N3、N4、D5、D6、D7、D8、D9

| 评级 | 通过率 | 说明 |
|------|--------|------|
| ⭐⭐⭐ 优秀 | 全部通过或仅 1 项不通过 | 符合最佳实践 |
| ⭐⭐ 良好 | 2~3 项不通过 | 有改进空间 |
| ⭐ 需改进 | 4 项及以上不通过 | 需要全面优化 |

---

## Description 优化结构模板

```
[功能概述，说明能做什么或是什么]。
适用场景：[自然语言描述的触发场景1]、[触发场景2]、[触发场景3]。
排除场景：[容易混淆的边界1]、[边界2]。
```

---

## 参考链接

- OpenClaw Skills 文档：https://docs.openclaw.ai/tools/skills
- Claude Skills 文档：https://docs.anthropic.com/en/docs/agents-and-tools/claude-for-skills
