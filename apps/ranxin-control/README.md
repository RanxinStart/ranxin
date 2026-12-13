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
├── nginx/                  # Entry Nginx 配置
├── server/                 # Rust/Axum 后端
└── web/                    # Vue 3 前端
```

## 本地开发

1. 确保 ranxin-data 的 PostgreSQL 实例已运行。
2. 在 `infra/ranxin-data/migrations/control/` 下执行迁移脚本创建 `db_ranxin_control` 库。
3. 配置根目录 `.env` 中的数据库账号（由 `infra/ranxin-data/.env` 统一初始化）。
4. 后端：`cd server && cargo run`
5. 前端：`cd web && bun install --frozen-lockfile && bun run dev`

## 部署

```bash
cd ranxin-control
docker compose up -d --build
```

部署后需在 Nginx Gateway 层添加 `nginx-gateway/conf.d/control.ranxin.cc.conf`。

## 签名者

`/api/signers` 维护 Agent 接口的 SSH 签名者，仅超级管理员可写。每条记录包含 principal、单行 `ssh-ed25519` 公钥、映射用户和可选到期时间；停用、到期或删除后，技能库最迟 60 秒内拒绝该 principal。

`/api/signers/allowed` 是公开的只读目录，返回启用且未过期的 principal、公钥、映射用户与到期时间，供 ranxin-skill 与 ranxin-view 启动时拉取并每 60 秒刷新；`/api/signers/allowed/touch` 记录最近一次成功调用。目录不含私钥或会话凭证。

表结构由 `infra/ranxin-data/migrations/control/` 集中维护：`V__1.8.0__capability_signers.sql` 建表，`V__1.9.0__signers.sql` 将表更名为 `signers`，随 `BUSINESS_MIGRATIONS` 重放。

## 密钥登记与认领

客户端首次调用前在本地生成 ed25519 密钥，只把公钥提交到 `POST /api/signers/register`（公开、按 IP 每分钟 10 次）。Control 生成 `keyid`（5 分钟有效）与永久 principal（`signer-<uuid>@signers.ranxin.cc`），返回一条 `/signers/claim?name=<keyid>` 认领链接。

用户打开链接后：未登录先登录；页面自动把 keyid 绑定到当前账号（第一步），点「确认启用」把签名的 `enabled` 置为 true（第二步）。也可以在 Control 的 `HTTP API → 签名者` 页签粘贴编号或完整认领链接，完成同样的绑定与启用。第一步完成后即使链接过期，绑定关系仍保留。5 分钟未认领会清空公钥，只保留 IP、User-Agent、设备与时间留痕。

认领接口：`GET /api/signers/claims/{keyid}`、`POST /api/signers/claims/{keyid}/claim`、`POST /api/signers/{id}/activate`，均需登录；任何启用用户可认领，`can_write` 按角色计算；设备显示名称可改，principal 不可改。

## 合规说明

- 仅通过域名 `control.ranxin.cc` 接入 Gateway，不配置业务级路径路由。
- 所有内部服务统一暴露 80 端口，不配置 HTTPS。
- 数据库 DDL 集中在 `infra/ranxin-data/migrations/control/` 下管理。
- 业务数据库账号遵循最小特权原则。
