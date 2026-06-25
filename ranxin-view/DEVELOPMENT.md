# NeonGrid 项目开发规范

> 规范版本：2.0
> 更新时间：2026-05-28

---

## 一、项目基本信息

| 字段 | 值 |
|------|-----|
| 项目名称 | NeonGrid |
| 标题 | Personal Document Archive |
| 版本 | 2.77 |
| 描述 | 赛博朋克风格的个人文档展示系统。核心机制：files/docs/ 目录结构即路由，Markdown 文件即内容。 |

---

## 二、目录结构规范

```
ranxin-view/
├── web/                           # 前端工程（React + Vite）
│   ├── src/                       # React 源码
│   │   ├── generated/
│   │   │   └── docs-manifest.ts   # 自动生成，勿手动编辑
│   │   ├── pages/
│   │   ├── components/
│   │   └── ...
│   ├── public/                    # 公共静态资源（图片、图标）
│   ├── plugins/
│   │   └── docs-scanner.ts       # 扫描 files/docs/，生成 manifest
│   ├── dist/                      # 构建产物
│   │   └── raw/                   # AI 可读的纯文本（构建时从 files/docs/**/assets/ 复制）
│   ├── index.html
│   ├── vite.config.ts
│   ├── package.json
│   └── tsconfig.json
│
├── server/                        # 后端工程（Rust + Actix-web）
│   ├── src/
│   ├── Cargo.toml
│   └── Dockerfile
│
├── files/                         # 内容源文件
│   └── docs/                      # 文档内容（Markdown 文件集合）
│       ├── _index.md              # 分类描述页（不独立路由）
│       ├── <category>/
│       │   ├── _index.md
│       │   └── <doc>/
│       │       ├── index.md       # 可访问页面
│       │       └── assets/       # 文档附件（构建时复制到 dist/raw/）
│       └── ...
│
├── plans/                         # 开发计划
├── DEVELOPMENT.md                 # 本文件
└── README.md
```

### 关键规则

- **每个可访问页面** = 一个包含 `index.md` 的文件夹
- **文件夹路径** → URL 路径（`files/docs/ai-docs/skill-optimizer` → `/archive/ai-docs/skill-optimizer`）
- **`_index.md`** = 分类描述页，不生成独立路由，渲染在目录树节点
- **文件夹名称**使用 `kebab-case`（小写 + 连字符）
- 不建议超过 3 层嵌套

---

## 三、文档（files/docs/）规范

### index.md frontmatter

**必填字段：**

```yaml
---
title: 文档标题
date: 2026-04-24
category: ai-docs        # 分类 slug
status: published       # published | draft | archived
---
```

**可选字段：**

```yaml
tags: [AI, Skill, 优化]    # 标签数组
cover: /assets/images/cover.png  # 封面图（相对 public/）
summary: 简介描述
order: 1                  # 排序权重，越小越靠前
attachments:              # 文档附件列表（供 AI 直接读取的源文件）
  - name: SKILL.md 原文
    file: SKILL.md       # 相对于 assets/ 目录
    desc: 描述
    url: /raw/<category>/<doc>/assets/SKILL.md  # AI 访问路径
```

### _index.md frontmatter（分类描述页）

```yaml
---
title: 分类标题
icon: 🤖                   # emoji 图标
description: 分类描述
order: 1                   # 分类排序
---
```

---

## 四、构建与部署

### 构建命令

```bash
cd web
pnpm dev      # 开发
pnpm build    # 构建（包含 files/docs/**/assets/ → dist/raw/ 的复制逻辑）
pnpm preview  # 预览构建结果
```

### 部署命令

```bash
cd /home/code-project/ranxin-view/web && pnpm build && rsync -av --delete dist/ /var/www/ranxin-view/
```

### nginx 配置

- 配置文件：`/etc/nginx/sites-available/ranxinblog-v2`
- HTTP 端口：43501（跳转）
- HTTPS 端口：33501（内部）
- SSL 证书：`/etc/letsencrypt/live/ranxin.cc/fullchain.pem`

**`/raw/` 路径 MIME 类型（需配置）：**

```nginx
location /raw/ {
    default_type text/plain;
    add_header Content-Type "text/plain; charset=utf-8";
}
```

### 重启命令

```bash
nginx -t && nginx -s reload
```

---

## 五、URL 规范

| 路径 | 用途 | 内容 |
|------|------|------|
| `/` | 入口页 | 终端启动动画，按任意键进入 archive |
| `/archive` | 文档存档入口 | 分类索引页 |
| `/archive/:category` | 分类浏览 | 该分类下所有文档卡片列表 |
| `/archive/:category/:slug` | 文档详情 | 渲染 index.md 为赛博风格页面 |
| `/cyberpunk` | 赛博朋克画廊 | 照片画廊展示 |
| `/outro` | STATUS | 系统状态页 |
| `/admin` | 管理面板 | 文档管理（需登录） |
| `/raw/<category>/<doc>/assets/<file>` | AI 可读的纯文本 | 文档 `assets/` 目录下的源文件 |

---

## 六、文档分类（当前已有）

| 分类 | 路径 | 图标 | 描述 |
|------|------|------|------|
| ai-docs | `files/docs/ai-docs/` | 🤖 | AI 专栏 |
| article | `files/docs/article/` | 📝 | 技术文章 |
| debug | `files/docs/debug/` | 🔧 | 调试记录 |
| language | `files/docs/language/` | 🌍 | 编程语言 |
| system | `files/docs/system/` | ⚙️ | 系统与工具 |
| tools | `files/docs/tools/` | 🛠️ | 开发工具 |
| web | `files/docs/web/` | 🌐 | Web 技术 |

---

## 七、开发流程

### 添加新文档

1. 在 `files/docs/<category>/<doc>/` 下创建 `index.md`
2. 写入 frontmatter + 正文
3. 重启 dev server（HMR 会自动触发 docs-scanner 重新扫描）

### 新功能开发

1. 创建 `plans/<序号>.<slug>-<date>.md`
2. 按计划步骤实施
3. 完成后更新计划状态

---

## 八、核心文件职责

| 文件 | 职责 |
|------|------|
| `web/vite.config.ts` | Vite 构建配置，注册 docs-scanner 插件 |
| `web/plugins/docs-scanner.ts` | 扫描 `files/docs/` 目录，构建时生成 manifest |
| `web/src/generated/docs-manifest.ts` | 自动生成，包含 categories/docs/docLoaders |
| `web/src/components/modules/DocReader.tsx` | Markdown 渲染器 |
| `server/src/` | Rust 后端 API |
