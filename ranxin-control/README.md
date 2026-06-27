# ranxin-control

> Ranxin Dimension 统一控制面（Control Plane）
> 域名：`control.ranxin.cc`

## 职责

- 子系统注册中心（Project Registry）
- Nginx Gateway 配置唯一生成者（Config Generator）
- 项目 Entry 容器生命周期管理（Lifecycle Controller）
- 配置版本、回滚与操作审计

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Vue 3 + Vite + Tailwind CSS + VueUse + TypeScript |
| 后端 | Rust + Axum + SQLx |
| 数据库 | PostgreSQL 16（共享 ranxin-data 实例） |
| 入口 | Nginx（内部 80 端口） |

## 目录结构

```text
ranxin-control/
├── docker-compose.yaml     # 子系统一键拉起编排
├── .env.example            # 环境变量示例
├── nginx/                  # Entry Nginx 配置
├── server/                 # Rust/Axum 后端
└── web/                    # Vue 3 前端
```

## 本地开发

1. 确保 ranxin-data 的 PostgreSQL 实例已运行。
2. 在 `ranxin-data/migrations/control/` 下执行迁移脚本创建 `db_ranxin_control` 库。
3. 复制 `.env.example` 为 `server/.env` 并配置数据库账号。
4. 后端：`cd server && cargo run`
5. 前端：`cd web && npm install && npm run dev`

## 部署

```bash
cd ranxin-control
docker compose up -d --build
```

部署后需在 Nginx Gateway 层添加 `nginx-gateway/conf.d/control.ranxin.cc.conf`。

## 合规说明

- 仅通过域名 `control.ranxin.cc` 接入 Gateway，不配置业务级路径路由。
- 所有内部服务统一暴露 80 端口，不配置 HTTPS。
- 数据库 DDL 集中在 `ranxin-data/migrations/control/` 下管理。
- 业务数据库账号遵循最小特权原则。
