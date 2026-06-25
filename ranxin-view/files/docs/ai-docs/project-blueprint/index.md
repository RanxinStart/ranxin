---
title: 项目模板（Project Blueprint）— 提示词
date: 2026-04-24
category: ai-docs
tags: [project, template, blueprint, 项目管理, 开发流程, 方法论, 提示词]
summary: 标准化项目规划提示词模板，涵盖从立项到交付的完整阶段定义、组件规划、状态追踪和验收标准。
status: published
order: 996
attachments:
  - name: prompt.md 原文
    file: prompt.md
    desc: 原始提示词文件
    url: /raw/ai-docs/project-blueprint/assets/prompt.md
  - name: mcpPrompt.md
    file: mcpPrompt.md
    desc: MCP 工具调用提示词
    url: /raw/ai-docs/project-blueprint/assets/mcpPrompt.md
  - name: serverPrompt.md
    file: serverPrompt.md
    desc: 服务端提示词
    url: /raw/ai-docs/project-blueprint/assets/serverPrompt.md
---

# 项目模板（Project Blueprint）

标准化项目规划模板，适用于个人展示、实验项目、作品集、叙事交互等各类 Web 项目。

## 核心结构

每个项目至少包含三个阶段：

| 阶段 | 说明 |
|------|------|
| **入口（Entry）** | 建立第一印象 |
| **展示（Gallery / Content）** | 主体内容 |
| **收束（Outro）** | 总结 / 关于 / 联系方式 |

可扩展：过渡引导（Intro）、扩展层（Optional）

---

## 页面定义模板

每页按以下结构描述：

```
页面名称：
作用：（这一页存在的意义）
内容：（放什么内容）
组件：（需要哪些 UI / 组件）
交互：（用户可以做什么）
备注：（特殊逻辑 / 动效 / 数据）
```

---

## 目录结构（通用模板）

```bash
project-name/
├── public/
│ └── assets/ # 图片 / 音频 / 视频

├── src/
│ ├── main.tsx
│ ├── App.tsx
│ ├── routes/ # 页面（Entry / Intro / Gallery / Outro）
│ ├── components/
│ │ ├── UI/ # 基础组件（Button / Card / Modal）
│ │ ├── Layout/ # 页面结构
│ │ └── Modules/ # 业务组件
│ ├── content/ # 内容数据
│ ├── store/ # 状态管理（可选）
│ ├── hooks/ # 自定义 hooks（可选）
│ ├── styles/ # theme.css / global.css
│ └── utils/ # helpers.ts

├── package.json
└── README.md
```

---

## 内容结构（Content Schema）

```
模块名称：
封面：（图片 / 标题）
列表项：
  - 标题 / 图片
  - 简短描述
  - 扩展内容（可选）
附加：标签 / 分类 / 时间
```

表达型内容可加：表层内容 / 补充说明 / 隐藏扩展

---

## 组件规划

| 类型 | 示例 |
|------|------|
| 基础组件 | Button, Modal, Card |
| 展示组件 | GalleryGrid, List, Section |
| 功能组件 | Tracker, Player, Viewer |
| 系统组件 | ThemeProvider, Layout, Router |

---

## 状态设计

```
全局状态：
  - 当前页面 / 路由
  - 用户偏好（可选）

局部状态：
  - 展开/收起
  - 当前选中项

数据来源：
  - 本地 content 文件
  - API（如果有）
```

---

## 设计规范（Design Spec）

```
整体风格：（极简 / 科技 / 插画 / 杂志）
主色：
辅助色：
字体：（标题 / 正文）
布局：（居中 / 分栏 / 瀑布流）
动效：（有 / 无 / 轻量）
```

---

## 验收标准

```
功能完整：所有页面可访问
内容完整：无占位文本
体验一致：风格统一
可展示：可以作为作品集项目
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
# 📋 [项目名称] — 开发计划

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
- [ ] 1.3 定义路由结构

## 阶段二：内容准备（⬜⬜）

- [ ] 2.1 编写 content 数据文件
- [ ] 2.2 确认内容结构与 schema 匹配

## 阶段三：基础 UI（⬜⬜⬜）

- [ ] 3.1 实现 Layout / ThemeProvider
- [ ] 3.2 实现基础组件（Button / Card / Modal）
- [ ] 3.3 实现各页面骨架

## 阶段四：功能接入（⬜⬜⬜）

- [ ] 4.1 接入内容到页面
- [ ] 4.2 实现交互逻辑
- [ ] 4.3 接入状态管理（如需要）

## 阶段五：样式与动效（⬜⬜⬜）

- [ ] 5.1 应用设计规范（配色 / 字体 / 间距）
- [ ] 5.2 添加动效与过渡
- [ ] 5.3 响应式适配

## 阶段六：收尾（⬜⬜⬜）

- [ ] 6.1 性能优化（懒加载 / 压缩）
- [ ] 6.2 细节打磨（文案 / 边界情况）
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
