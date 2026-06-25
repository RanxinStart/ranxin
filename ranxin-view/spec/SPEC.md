# ranxin-view 前后端对接重构规范

> 版本：1.1
> 日期：2026-05-28
> 状态：**待审批**
> 作者：小燃芯（架构分析）+ 燃芯（决策）

---

## 一、问题陈述

### 1.1 现状

ranxin-view 项目存在**前后端断层**：后端 API 完整实现但无人调用，前端依赖构建时生成的静态 manifest 文件。

```
当前数据流：
构建时: files/docs/ → Vite 插件(docs-scanner) → docs-manifest.ts → 前端 bundle
运行时: 浏览器 → nginx → 前端静态页面（读 manifest 内联数据）
                       → /api/* → server:8000（⚠️ 无人调用）
```

### 1.2 具体问题清单

| # | 问题 | 严重度 | 位置 |
|---|------|--------|------|
| P1 | 前端零 API 调用，所有数据来自 `docs-manifest.ts` 静态导入 | 🔴 高 | `web/src/hooks/useDocs.ts`, `Gallery.tsx`, `Admin.tsx`, `DocReader.tsx` |
| P2 | `docs-manifest.ts` 内联了全部文档的完整 markdown 内容（`docLoaders`），bundle 体积膨胀 | 🔴 高 | `web/src/generated/docs-manifest.ts` |
| P3 | Admin 页面是纯 UI 壳，增删改按钮触发 `alert('[STATIC]...')` | 🟡 中 | `web/src/pages/Admin.tsx` |
| P4 | slug 格式不一致：manifest 用 `../files/docs/ai-docs/xxx`，API 返回 `ai-docs/xxx` | 🟡 中 | manifest vs server scanner |
| P5 | web 容器 Dockerfile 缺少 nginx 配置（SPA fallback、API 代理） | 🟡 中 | `web/Dockerfile` |
| P6 | 前端 `docs-scanner` Vite 插件与后端 `scanner.rs` 各自独立扫描文件系统，逻辑重复 | 🟢 低 | `web/plugins/docs-scanner` vs `server/src/services/scanner.rs` |
| P7 | `/raw/` 路径绕过 API 直接由 nginx 提供静态文件，与 API-First 架构矛盾；构建时复制资源，更新需重新构建前端镜像 | 🟡 中 | `nginx/conf.d/default.conf`, `vite.config.ts`(`copyDocAssetsToRaw`) |

### 1.3 为什么现在要修

- Docker Compose 已部署成功，基础设施就绪
- 后端 API 已通过 21 个单元测试，功能完整
- 继续用静态 manifest 意味着：每次文档变更都需要重新构建前端镜像
- Admin 页面无法真正管理文档

---

## 二、目标架构

### 2.1 目标数据流

```
运行时:
浏览器 → nginx:80
       ├─ /                → web 容器（纯 SPA 静态文件）
       └─ /api/*           → server 容器
            ├─ /api/categories                 → 分类列表（JSON）
            ├─ /api/docs                       → 文档列表（JSON）
            ├─ /api/docs/{slug}                → 单文档 markdown 内容
            ├─ /api/files/{cat}/{doc}/assets/* → 文档附件/图片（静态文件）
            ├─ /api/auth/login                 → 认证（JWT）
            └─ /api/health                     → 健康检查

构建时:
files/docs/ → server 启动时 sync_to_db() → SQLite（数据源）
           → Vite 仅处理前端代码，不再扫描 docs/，不再复制静态资源
```

### 2.2 核心原则

1. **API-First**：前端所有数据（包括文档内容、图片、附件）都来自 API 调用，不依赖构建时产物
2. **Single Source of Truth**：SQLite（由 server 启动时从 files/docs/ 同步）是文档元数据的唯一数据源；markdown 原文和静态文件由 server 直接从 files/docs/ 读取
3. **Unified File Access**：所有文件访问统一走 `/api/files/` 路径，由 server 统一做权限控制，不存在绕过 API 的静态路径
4. **Incremental Migration**：分阶段替换，每阶段可独立验证和回滚

---

## 三、API 契约

### 3.1 现有 API 端点（已实现，无需修改）

```yaml
GET /api/health:
  响应: { "status": "ok", "version": "..." }

GET /api/categories:
  响应: [
    {
      "slug": "ai-docs",
      "title": "AI 专栏",
      "icon": "🤖",
      "description": "...",
      "dir_path": "ai-docs"
    }
  ]

GET /api/docs?category={cat}&status={st}&q={query}:
  响应: [
    {
      "slug": "ai-docs/commit-standards",    # ← 注意：无 ../files/docs/ 前缀
      "title": "Commit Standards",
      "date": "2026-04-25",
      "tags": ["skill", "git"],
      "category": "ai-docs",
      "cover": null,
      "summary": "...",
      "status": "published",
      "file_path": "ai-docs/commit-standards/index.md"
    }
  ]

GET /api/docs/{slug}:
  路径参数: slug = "ai-docs/commit-standards"（category/doc-slug 格式）
  响应: {
    "slug": "ai-docs/commit-standards",
    "content": "---\ntitle: ...\n---\n\n# 完整 markdown 内容..."
  }

POST /api/auth/login:
  请求: { "username": "admin", "password": "..." }
  响应: { "token": "jwt..." }
```

### 3.2 需要新增的 API 端点

```yaml
# Admin 页面需要的 CRUD 操作（后端已实现，前端未调用）

POST /api/docs:
  认证: Bearer token
  请求: {
    "title": "新文档",
    "category": "ai-docs",
    "tags": ["tag1"],
    "status": "draft",
    "content": "# 文档内容..."
  }
  响应: { "slug": "ai-docs/new-doc", "message": "..." }

PUT /api/docs/{slug}:
  认证: Bearer token
  请求: { "title": "...", "content": "...", "status": "published" }
  响应: { "message": "..." }

DELETE /api/docs/{slug}:
  认证: Bearer token
  响应: { "message": "..." }

POST /api/categories:
  认证: Bearer token
  请求: { "slug": "new-cat", "title": "新分类", "icon": "📦", "description": "..." }
  响应: { "message": "..." }
```

### 3.3 需要新增的文件服务端点（后端需实现）

```yaml
# 统一文件访问，替代 /raw/ 路径
# scope: /api/files 统一做文件权限范围

GET /api/files/{category}/{doc}/assets/{filename}:
  路径参数:
    category: "ai-docs"
    doc: "commit-standards"
    filename: "photo1.jpg"
  实际读取: /app/docs/ai-docs/commit-standards/assets/photo1.jpg
  响应: 文件内容（MIME 类型自动推导）
  用途:
    - markdown 中的图片引用: ![photo](assets/photo1.jpg)
    - 前端解析为: /api/files/ai-docs/commit-standards/assets/photo1.jpg
    - 附件下载、PDF 预览等

GET /api/files/{category}/{doc}/{filename}:
  路径参数:
    category: "ai-docs"
    doc: "commit-standards"
    filename: "index.md"
  实际读取: /app/docs/ai-docs/commit-standards/index.md
  响应: 文件内容
  用途: 纯文本直接获取（AI 可读等场景）
```

### 3.4 前端 markdown 内图片路径转换

前端渲染 markdown 时，需要将相对路径的图片引用转换为 API 路径：

```typescript
// DocReader.tsx 中的 markdown 渲染
// 原始 markdown: ![photo](assets/photo1.jpg)
// 转换后: <img src="/api/files/ai-docs/commit-standards/assets/photo1.jpg" />

function resolveAssetPath(slug: string, src: string): string {
  if (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('/')) {
    return src; // 绝对路径不处理
  }
  return `/api/files/${slug}/${src}`;
}
```

### 3.3 slug 格式规范

| 场景 | 格式 | 示例 |
|------|------|------|
| API slug | `{category}/{doc-slug}` | `ai-docs/commit-standards` |
| 文件路径 | `{docs_dir}/{slug}/index.md` | `/app/docs/ai-docs/commit-standards/index.md` |
| 前端路由 | `/archive/{category}/{slug}` | `/archive/ai-docs/commit-standards` |

**禁止**：`../files/docs/` 前缀出现在任何 API 响应或前端路由中。

---

## 四、前端改造方案

### 4.1 Phase 1：数据层替换（核心）

#### 4.1.1 新增 API 客户端

创建 `web/src/api/client.ts`：

```typescript
const API_BASE = '/api';

async function fetchJSON<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${path}`);
  return res.json();
}

export const api = {
  // Categories
  getCategories: () => fetchJSON<CategoryEntry[]>('/categories'),

  // Docs
  listDocs: (params?: { category?: string; status?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.status) qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    const query = qs.toString();
    return fetchJSON<DocEntry[]>(`/docs${query ? '?' + query : ''}`);
  },

  getDoc: (slug: string) => fetchJSON<{ slug: string; content: string }>(`/docs/${slug}`),

  // Auth
  login: (username: string, password: string) =>
    fetchJSON<{ token: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  // Admin CRUD
  createDoc: (data: CreateDocRequest, token: string) =>
    fetchJSON<{ slug: string }>('/docs', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    }),

  updateDoc: (slug: string, data: UpdateDocRequest, token: string) =>
    fetchJSON(`/docs/${slug}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    }),

  deleteDoc: (slug: string, token: string) =>
    fetchJSON(`/docs/${slug}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }),
};
```

#### 4.1.2 替换 `useDocs.ts`

```typescript
// 旧：import { categories, docs, docsByCategory } from '../generated/docs-manifest';
// 新：
import { useState, useEffect } from 'react';
import { api } from '../api/client';

export function useCategories() {
  const [categories, setCategories] = useState<CategoryEntry[]>([]);
  useEffect(() => { api.getCategories().then(setCategories); }, []);
  return categories;
}

export function useDocs(category?: string) {
  const [docs, setDocs] = useState<DocEntry[]>([]);
  useEffect(() => { api.listDocs({ category }).then(setDocs); }, [category]);
  return docs;
}

export function useDocContent(slug: string) {
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true);
    api.getDoc(slug).then(({ content }) => {
      setContent(content);
      setLoading(false);
    });
  }, [slug]);
  return { content, loading };
}
```

#### 4.1.3 受影响组件清单

| 组件 | 改动 | 说明 |
|------|------|------|
| `Gallery.tsx` | 替换 manifest 导入为 `useCategories()` + `useDocs(category)` | 分类列表 + 文档列表从 API 获取 |
| `DocReader.tsx` | 替换 `docLoaders` 为 `useDocContent(slug)` | 文档内容从 `GET /api/docs/{slug}` 获取 |
| `Admin.tsx` | 替换 manifest 导入 + 实现 CRUD 调用 | 登录态管理 + API 调用 |
| `Sidebar.tsx` | 替换 manifest 导入为 `useCategories()` | 侧边栏分类列表 |
| `DocCard.tsx` | 无需改动 | 接收 props，不直接读 manifest |

### 4.2 Phase 2：Admin 页面功能实现

#### 4.2.1 认证流程

```
Entry 页面 login admin → 输入密码 → POST /api/auth/login → 获取 JWT
→ 存储到 localStorage → Admin 页面读取 token 用于 CRUD 请求
```

#### 4.2.2 Admin CRUD 实现

| 操作 | 当前行为 | 目标行为 |
|------|---------|---------|
| 新增文章 | `alert('[STATIC]...')` | `POST /api/docs` + 表单提交 |
| 删除文章 | `alert('[STATIC]...')` | `DELETE /api/docs/{slug}` + 确认对话框 |
| 编辑文章 | 无 | `PUT /api/docs/{slug}` + 编辑表单 |
| 登录 | 硬编码密码 `admin` | `POST /api/auth/login` + JWT |

### 4.3 Phase 3：清理

| 动作 | 说明 |
|------|------|
| 删除 `web/src/generated/docs-manifest.ts` | 不再需要，所有数据来自 API |
| 删除 `web/plugins/docs-scanner.ts` | 不再需要 |
| 移除 `vite.config.ts` 中的 `docsScanner()`、`watchDocsForHMR()`、`copyDocAssetsToRaw()` 插件 | 不再需要，静态资源通过 `/api/files/` 访问 |
| 清理 `web/src/hooks/useDocs.ts` | 替换为 API hooks |

---

## 五、后端改动

### 5.1 需要修改

| 文件 | 改动 | 原因 |
|------|------|------|
| `server/src/services/scanner.rs` | slug 生成逻辑：确保输出 `{category}/{doc-slug}` 格式，无 `../files/` 前缀 | 与前端路由一致 |
| `server/src/services/scanner.rs` | `read_doc_content()` 函数：确认能正确读取 slug 对应的 markdown 文件 | DocReader 需要 |
| `server/src/routes/mod.rs` | 新增 `pub mod files;` | 文件服务路由模块 |
| `server/src/routes/files.rs` | **新增**：文件服务路由，`GET /api/files/{category}/{doc}/assets/{filename}` | 替代 `/raw/` 路径，统一文件访问 |
| `server/src/main.rs` | 注册 `/api/files` 路由 | 挂载文件服务端点 |
| `server/Cargo.toml` | 添加 `actix-files` 依赖 | 静态文件服务 |

### 5.2 文件服务路由设计（新增）

```rust
// server/src/routes/files.rs

use actix_web::{web, HttpRequest, HttpResponse};
use actix_files::NamedFile;
use std::path::PathBuf;

/// GET /api/files/{tail:.*}
/// 读取 docs_dir 下的任意文件
/// 路径示例: /api/files/ai-docs/commit-standards/assets/photo1.jpg
pub async fn serve_file(
    path: web::Path<String>,
    config: web::Data<Config>,
) -> Result<NamedFile, AppError> {
    let tail = path.into_inner();
    // 安全检查：防止路径穿越
    if tail.contains("..") {
        return Err(AppError::BadRequest("Invalid path".to_string()));
    }
    let file_path = PathBuf::from(&config.docs_dir).join(&tail);
    NamedFile::open(file_path).map_err(|_| AppError::NotFound(format!("File not found: {}", tail)))
}
```

路由注册（main.rs）：
```rust
.service(
    web::scope("/api/files")
        .route("/{tail:.*}", web::get().to(routes::files::serve_file)),
)
```

### 5.3 不需要修改

| 文件 | 原因 |
|------|------|
| `server/src/routes/docs.rs` | 文档 CRUD 端点已完整 |
| `server/src/routes/categories.rs` | 分类端点已完整 |
| `server/src/routes/auth.rs` | 认证端点已完整 |
| `server/src/auth/*` | JWT 认证已实现 |
| `server/src/db.rs` | 数据库初始化正常 |

### 5.3 slug 生成逻辑验证

当前 scanner 的 slug 生成：
```rust
let slug = rel_path
    .strip_suffix("/index.md")
    .unwrap_or(&rel_path)
    .to_string();
// rel_path = "ai-docs/commit-standards/index.md"
// slug = "ai-docs/commit-standards"  ✓ 正确
```

需确认：`rel_path` 是基于 `docs_dir` 的相对路径，不包含 `../files/docs/` 前缀。

---

## 六、Docker 配置改动

### 6.1 web/Dockerfile

当前问题：运行时 nginx 容器没有自定义配置。

```dockerfile
# 当前
FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
# ❌ 缺少 nginx 配置

# 目标
FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
# ✅ 包含 SPA fallback（但不含 /api/ 代理，由外层 nginx 处理）
```

### 6.2 web 容器 nginx 配置

web 容器内部只需要 SPA fallback，不需要 `/api/` 代理（由外层 nginx 统一处理）：

```nginx
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

### 6.3 外层 nginx

外层 `nginx/conf.d/default.conf`：
- `/ → web` — 前端 SPA
- `/api/ → server:8000` — 所有 API（含文件服务）
- **删除 `/raw/` location** — 文件访问统一走 `/api/files/`

```nginx
server {
    listen 80;
    server_name _;

    location / {
        root /usr/share/nginx/html;
        index index.html;
        try_files $uri $uri/ /index.html;
    }

    # 所有 API 请求（含文件服务）统一走 server
    location /api/ {
        proxy_pass http://server:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # ❌ 删除: location /raw/ { ... }
}
```

### 6.4 docker-compose.yaml（不变）

当前配置已正确：volume 挂载 `files/docs`、healthcheck、端口映射。无需修改。

---

## 七、构建流程变更

### 7.1 当前构建流程

```
1. docs-scanner 插件扫描 files/docs/ → 生成 docs-manifest.ts（含内联全文）
2. Vite 编译前端代码（含 manifest）
3. copyDocAssetsToRaw 复制静态资源到 dist/raw/
4. 产物：dist/（含内联全文的 manifest + 静态资源副本）
```

### 7.2 目标构建流程

```
1. Vite 编译前端代码（纯 UI，无 manifest，无静态资源复制）
2. 产物：dist/（纯前端代码，体积显著减小）

运行时：
3. server 启动 → sync_to_db() 扫描 files/docs/ → 写入 SQLite
4. 前端通过 /api/docs 从 SQLite 读取元数据
5. 前端通过 /api/docs/{slug} 从文件系统读取 markdown 内容
6. 前端通过 /api/files/{slug}/assets/* 从文件系统读取图片/附件
```

### 7.3 构建时间影响

| 指标 | 当前 | 目标 |
|------|------|------|
| 前端构建 | 需扫描 docs/ + 内联全文 | 纯前端代码，更快 |
| 镜像大小 | 较大（含所有 md 内容） | 更小 |
| 文档更新 | 需重新构建前端镜像 | 只需重启 server 容器（或热同步） |

---

## 八、类型定义

### 8.1 共享类型（前端）

```typescript
// web/src/api/types.ts

interface CategoryEntry {
  slug: string;
  title: string;
  icon: string;
  description: string;
  dir_path: string;
}

interface DocEntry {
  slug: string;
  title: string;
  date: string;
  tags: string[];
  category: string;
  cover: string | null;
  summary: string;
  status: string;
  file_path: string;
}

interface CreateDocRequest {
  title: string;
  category: string;
  tags?: string[];
  status?: string;
  content: string;
}

interface UpdateDocRequest {
  title?: string;
  tags?: string[];
  status?: string;
  content?: string;
}
```

### 8.2 后端类型（Rust，已存在）

```rust
// server/src/models/doc.rs
pub struct DocEntry {
    pub slug: String,
    pub title: String,
    pub date: String,
    pub tags: Vec<String>,
    pub category: String,
    pub cover: Option<String>,
    pub summary: String,
    pub status: String,
    pub file_path: String,
}
```

---

## 九、迁移策略

### 9.1 分阶段执行

```
Phase 1: 后端文件服务 + 前端数据层替换（核心）
  ├─ 1.1 后端：新增 /api/files/ 路由（actix-files 静态文件服务）
  ├─ 1.2 后端：验证 slug 格式一致性
  ├─ 1.3 前端：创建 api/client.ts
  ├─ 1.4 前端：替换 Gallery.tsx 数据源
  ├─ 1.5 前端：替换 DocReader.tsx 数据源（含图片路径转换）
  ├─ 1.6 前端：替换 Sidebar.tsx 数据源
  └─ 1.7 验证：页面正常显示，文档可读取，图片正常加载

Phase 2: Admin 功能实现
  ├─ 2.1 实现登录流程（JWT 存储）
  ├─ 2.2 实现新增文章
  ├─ 2.3 实现删除文章
  ├─ 2.4 实现编辑文章
  └─ 2.5 验证：CRUD 操作正常

Phase 3: 清理 + Docker 修复
  ├─ 3.1 删除 docs-manifest.ts、docs-scanner 插件、copyDocAssetsToRaw 插件
  ├─ 3.2 清理 vite.config.ts
  ├─ 3.3 修复 web/Dockerfile（添加 nginx 配置）
  ├─ 3.4 删除 nginx/conf.d/default.conf 中的 /raw/ location
  ├─ 3.5 验证：docker compose build + 完整功能测试
  └─ 3.6 部署到生产环境
```

### 9.2 回滚方案

每个 Phase 独立可回滚：

- **Phase 1 回滚**：恢复 `useDocs.ts` 的 manifest 导入
- **Phase 2 回滚**：恢复 Admin.tsx 的 alert 占位
- **Phase 3 回滚**：恢复 docs-scanner 插件和 manifest

### 9.3 风险点

| 风险 | 影响 | 缓解措施 |
|------|------|---------|
| API 响应慢导致页面白屏 | 用户体验 | 添加 loading 状态 + 错误边界 |
| JWT 过期后 Admin 操作失败 | Admin 功能 | 自动跳转登录页 |
| 文件名含中文/特殊字符的 slug 编码问题 | 路由匹配 | URL encode/decode 统一处理 |
| server 重启时 sync_to_db 耗时 | 启动速度 | 文档量不大（39篇），可接受 |
| `/api/files/` 路径穿越攻击 | 安全 | 路由中校验 `..` 并拒绝；`actix-files` 内置防护 |
| 删除 `/raw/` 后外部工具/爬虫链接失效 | 兼容性 | 评估外部引用情况，可选做 301 重定向过渡 |

---

## 十、测试计划

### 10.1 前端测试

| 测试项 | 验证方式 |
|--------|---------|
| 分类列表正确加载 | 访问 `/archive`，检查分类数量和内容 |
| 文档列表正确加载 | 访问 `/archive/ai-docs`，检查文档数量 |
| 文档内容正确渲染 | 点击文档，检查 markdown 渲染 |
| 文档内图片正常加载 | 检查含图片的文档，图片从 `/api/files/` 路径加载 |
| 搜索功能正常 | 输入关键词，检查过滤结果 |
| 标签过滤正常 | 点击标签，检查过滤结果 |
| 响应式布局 | 移动端/桌面端切换 |

### 10.2 Admin 测试

| 测试项 | 验证方式 |
|--------|---------|
| 登录成功/失败 | 正确/错误密码 |
| 新增文章 | 填写表单 → 提交 → 列表出现新文章 |
| 删除文章 | 选中 → 删除 → 列表移除 |
| 编辑文章 | 修改标题/内容 → 保存 → 刷新确认 |

### 10.3 后端测试

| 测试项 | 验证方式 |
|--------|---------|
| 现有 21 个单元测试 | `cargo test` 全部通过 |
| API 响应格式 | `curl` 手动验证 |
| 文件服务端点 | `curl /api/files/ai-docs/xxx/assets/photo.jpg` 返回图片 |
| 路径穿越防护 | `curl /api/files/../../etc/passwd` 返回 400 |

### 10.4 Docker 测试

| 测试项 | 验证方式 |
|--------|---------|
| `docker compose build` 成功 | 构建无错误 |
| `docker compose up -d` 启动 | 三个容器 healthy |
| 端到端访问 | `http://localhost:8808` 页面正常 |

---

## 十一、文档变更记录

| 日期 | 版本 | 变更 |
|------|------|------|
| 2026-05-28 | 1.0 | 初始版本 |
| 2026-05-28 | 1.1 | 燃芯决策：①文件访问统一走 `/api/files/` 做权限范围 ②删除 `/raw/` 路径，所有静态资源通过 API 获取 ③新增文件服务端点设计 ④更新构建流程（移除 copyDocAssetsToRaw）⑤新增路径穿越防护风险项 |

---

**审批状态**：⏳ 待燃芯确认后开始执行。
