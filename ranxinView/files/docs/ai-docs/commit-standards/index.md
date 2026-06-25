---
title: Commit Standards
date: 2026-04-25
category: ai-docs
tags: [skill, git, commit, conventional-commits, 审查, 规范]
summary: 自动审查 Git 提交信息格式规范是否符合 Conventional Commits 标准，输出诊断报告和改进建议。
status: published
order: 998
attachments:
  - name: SKILL.md 原文
    file: SKILL.md
    desc: 原始 SKILL 定义文件
    url: /raw/ai-docs/commit-standards/assets/SKILL.md
---

# Commit Standards

自动审查 Git 提交信息格式规范是否符合 Conventional Commits 标准。

## 核心价值

Git 提交信息是代码变更的"档案"：

- **快速浏览**：通过 type 快速过滤变更类型
- **语义追踪**：通过 scope 定位影响范围
- **自动生成**：通过规范格式自动生成 CHANGELOG

## Conventional Commits 类型

| Type | 说明 | 使用场景 |
|------|------|---------|
| **feat** | 新功能 | 添加新特性、模块、功能 |
| **fix** | 缺陷修复 | 修复 bug、错误、异常 |
| **docs** | 文档变更 | 文档更新、注释修改 |
| **style** | 格式调整 | 代码格式、样式调整（不影响功能） |
| **refactor** | 重构 | 重构代码（不影响功能） |
| **test** | 测试相关 | 添加/修改测试代码 |
| **chore** | 杂项 | 构建、工具、配置更新 |
| **perf** | 性能优化 | 性能提升相关 |
| **ci** | CI 配置 | CI/CD 配置变更 |
| **build** | 构建相关 | 构建系统、依赖变更 |

## 格式审查规则

| 规则 | 通过条件 |
|------|----------|
| F1 Type 存在 | 以 type 开头（feat/fix/docs/...） |
| F2 Type 规范 | type 为小写，使用标准类型之一 |
| F3 分隔符 | type 后有冒号加空格 `feat: ` |
| F4 Subject 非空 | type 后有描述性内容 |
| F5 Subject 大写 | 第一个字母小写（保持小写） |
| F6 Subject 长度 | 不超过 72 字符 |
| F7 无句末标点 | 尾部无句号、感叹号等标点 |
| F8 Body 换行 | subject 与 body 之间空一行 |

## 内容审查规则

| 规则 | 通过条件 |
|------|----------|
| C1 描述清晰 | subject 能清晰表达本次变更做什么 |
| C2 动词准确 | subject 以动词开头且动词选择准确 |
| C3 无敏感信息 | 不包含密码、密钥、token 等敏感信息 |
| C4 关联任务 | 任务编号写在 footer 中，如 `Refs: #123` |

## Subject 优化原则

- 以动词开头（add/fix/update/remove/refactor/improve 等）
- 不超过 72 字符
- 不以大写开头
- 尾部无标点
- 简洁明了

## 综合评分

| 评分 | 含义 |
|------|------|
| ⭐⭐⭐ (优秀) | 全部通过 |
| ⭐⭐ (良好) | 1~2 项不通过 |
| ⭐ (需改进) | 3 项及以上不通过 |
