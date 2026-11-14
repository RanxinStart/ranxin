# NeonGrid

> Personal Document Archive · 赛博朋克风格文档展示系统

**访问地址**：https://ranxin.cc:23501

---

## 是什么

一个基于 `docs/` 目录结构的 Markdown 文档展示系统，以赛博朋克「终端档案系统」的形式呈现。

**核心机制**：
- `docs/` 下的文件夹结构映射到 `/archive/` 路由
- `docs/<category>/<doc>/index.md` → `/archive/<category>/<doc>` 页面
- 构建时自动扫描，生成路由清单

添加新文档只需在 `docs/` 下创建文件夹 + 写 Markdown，无需修改任何代码。

---

## 技术栈

React 18 · TypeScript · Vite · CSS Modules

---

## 项目规范

开发规范文档：`DEVELOPMENT.md`

主要包含：

- 目录结构规范
- 文档（docs/）frontmatter 规范
- 构建与部署流程
- URL 规范（包含 `/raw/` AI 静态资源路径）
- 文档分类说明
- 开发流程指南
- 核心文件职责
- 样式与设计规范
- plans/ 计划文件命名规范

---

## 常用命令

在 `web/` 目录执行：

```bash
bun install --frozen-lockfile
bun run dev      # 开发
bun run build    # 构建
bun run preview  # 预览构建结果
```

**部署**：按[仓库构建与发布规则](../docs/guides/build-release.md)使用 Compose 独立构建、经 Project Entry 验证，不再使用旧的宿主静态目录同步命令。

---

## 项目结构

```
docs/              文档内容源（Markdown）
public/            静态资源（图片、图标）
src/               React 源码
  ├── generated/   docs-manifest.ts（自动生成）
  ├── pages/       Entry / Archive / Cyberpunk / Outro
  ├── components/  UI 组件
  └── plugins/     docs-scanner.ts（目录扫描）
plans/             开发计划
dist/              构建产物（部署目录）
```
