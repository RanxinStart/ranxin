# ranxin-tools 实施规划

> 效率工具百宝箱 — `tools.ranxin.cc`
> 状态：✅ 已通过架构合规审查，待实施

## 1. 定位

`ranxin-tools` 是 Ranxin Dimension 的**统一工具平台**，承载两类工具：

| 类型 | 特征 | 示例 |
|---|---|---|
| 小工具 | 纯前端，无后端依赖 | 单位换算、正则测试器 |
| 中等工具 | 前后端 + 数据持久化 | 场景参数管理器 |

博客 (ranxin-view) 通过**超链接**或 **iframe 嵌入** (`/embed/:toolId`) 引用工具，不在博客内承载工具逻辑。

---

## 2. 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Vue 3 + Vite (最新版) + Tailwind CSS + VueUse |
| 后端 | Rust (Axum) + SQLx |
| 数据库 | PostgreSQL 16 |
| 图片存储 | 腾讯云 COS（前端直传，后端生成预签名 URL） |
| 认证 | 无 |

---

## 3. 系统拓扑

```
[ Nginx Gateway ]
    ↓ tools.ranxin.cc → tools-entry:80
[ Entry Nginx (tools-entry) ]
    ├── location /     → tools-web:80     (Vue 3 SPA)
    └── location /api/ → tools-server:80  (Rust Axum)
                              ↓
                    [ PostgreSQL + 腾讯云 COS ]
```

---

## 4. 目录结构

```
ranxin-tools/
├── docker-compose.yaml
├── .env.example
├── nginx/                    # Entry 入口反代
│   ├── Dockerfile
│   ├── nginx.conf
│   └── conf.d/default.conf
├── web/                      # Vue 3 前端
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── .npmrc
│   └── src/
│       ├── layouts/          # ToolShell / EmbedShell
│       ├── registry/tools.ts # 工具注册表（懒加载）
│       ├── tools/            # 各工具模块
│       └── composables/      # 全局 composable
└── server/                   # Rust 后端
    ├── Dockerfile
    ├── .cargo/config.toml
    ├── Cargo.toml
    ├── .env
    └── src/
        ├── main.rs
        ├── cos.rs            # COS 预签名
        └── modules/scene/    # 场景管理器模块
```

---

## 5. 场景管理器数据模型

```sql
-- 场景（Agent prompt 模板 + 元数据）
scenes: id, name, description, prompt_template(TEXT), created_at, updated_at

-- 图片（场景图 or 结果图，存 COS）
scene_images: id, scene_id, result_id(nullable), cos_key, cos_url, filename, caption, sort_order

-- 推演结果
scene_results: id, scene_id, name, notes, result_meta(JSONB), created_at
```

图片上传流程：后端生成 COS 预签名 URL → 前端直传 COS → 前端回调注册元数据。

---

## 6. Docker Compose 配置

4 个容器：`web` + `server` + `nginx(entry)` + `postgres`

关键模式（与现有子系统对齐）：
- `restart: unless-stopped`
- `build: context: + dockerfile:` 完整格式
- `env_file: - ./server/.env`
- Server healthcheck: `bash -c "cat < /dev/tcp/localhost/80"`
- DB healthcheck: `pg_isready -U tools`
- Entry depends_on: server(healthy) + web(started)
- 网络: `default: name: ranxin-network, external: true`

---

## 7. 需变更的现有文件

| 文件 | 操作 |
|---|---|
| `run.sh` | PROJECTS 数组添加 `ranxin-tools` |
| `git.sh` | PROJECTS 数组添加 `ranxin-tools` |
| `AGENTS.md` | ranxin-tools 从 Planning → 正式 |
| `.gitmodules` | 添加 ranxin-tools submodule |
| `nginx-gateway/conf.d/tools.ranxin.cc.conf.disabled` | 修复 resolver 模式 → 重命名去掉 .disabled |

---

## 8. 合规审查结论

已通过以下规范审查：
- ✅ `architecture.md` — 4 层分层规则全部满足
- ✅ `docker架构标准.md` — 5 条标准全部满足
- ✅ `AGENTS.md` — 4 条红线全部满足
- ✅ 现有实现模式 — 与 ranxin-view / memory 完全对齐
