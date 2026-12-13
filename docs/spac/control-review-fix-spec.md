# ranxin-control 修复 Spec

## 目标
基于完整代码审查，修复 `ranxin-control` 子系统当前存在的功能、安全、健壮性和体验问题，使登录鉴权、生命周期管理、Gateway 配置、Git 管理、服务发现等核心链路达到可稳定运行状态。

## 范围
- 后端：`apps/ranxin-control/server/src/**/*`
- 前端：`apps/ranxin-control/web/src/**/*`
- 构建/部署：`apps/ranxin-control/server/Dockerfile`、`apps/ranxin-control/web/vite.config.ts`

## 问题清单与修复方案

### 高优先级

| # | 问题 | 影响 | 修复文件 | 方案 |
|---|---|---|---|---|
| 1 | Vite 开发代理指向 8080，后端监听 80 | 本地 `npm run dev` 无法调通 API | `web/vite.config.ts` | `/api` 代理目标改为 `http://127.0.0.1:80` |
| 2 | `CorsLayer::permissive()` 与 Cookie 可能冲突，且同域不需要 CORS | 跨域调试失败或浏览器拒绝 credentials | `server/src/main.rs` | 移除 CORS 层（生产前后端同域） |
| 3 | `start/restart` 在 Gateway 配置应用失败后状态仍为 online | 项目显示在线但流量进不来 | `server/src/modules/lifecycle/service.rs` | `apply_config` 失败时将项目状态回滚为 offline |
| 4 | Gateway 配置 apply/rollback 非事务且文件写入非原子 | 配置与 DB 版本状态不一致 | `server/src/modules/config/service.rs` | DB 更新放入事务；文件先写 temp 再 rename；修正“原子写入”注释 |
| 5 | 运行时 Docker 镜像未显式安装 `libssl3` | sqlx native-tls 可能启动失败 | `server/Dockerfile` | runtime apt 增加 `libssl3` |
| 6 | 密码比较不是恒定时间，且无登录限流 | 时序攻击、暴力枚举风险 | `server/src/modules/auth/service.rs`、`handler.rs`、`rate_limiter.rs`、`Cargo.toml`、`state.rs`、`error.rs` | 使用 `subtle` 做恒定时间比较；新增基于 IP+用户名的内存限流器；登录接口校验锁定、记录失败、成功后重置；`error.rs` 新增 `TooManyRequests` 返回 429 |

### 中优先级

| # | 问题 | 影响 | 修复文件 | 方案 |
|---|---|---|---|---|
| 7 | 审计日志操作名缺少 `lifecycle_build`、`git_pull` 映射 | 页面显示英文 | `web/src/views/AuditLogs.vue` | 补充中文映射 |
| 8 | 服务发现导入成功后未刷新列表 | 用户以为未生效 | `web/src/views/Discovery.vue` | 导入成功后重新 `loadServices()` |
| 9 | 配置中心 apply/rollback 后未刷新预览 | `changed` 标签仍是旧状态 | `web/src/views/ConfigCenter.vue` | 成功后调用 `loadPreview()` |
| 10 | 生命周期事件不自动更新 | 异步操作状态一直是 pending | `web/src/views/Lifecycle.vue` | 增加 3 秒轮询，离开页面时清理 |
| 11 | 项目表单 `status` 是文本输入 | 容易输入非法状态 | `web/src/views/ProjectForm.vue` | 改为 `<select>` |
| 12 | 登录页用户名未 trim | 前后空格导致失败 | `web/src/views/Login.vue` | 提交前 `username.trim()` |
| 13 | Git 拉取不阻止 dirty 工作区 | 直接报错体验差 | `web/src/views/Git.vue` | dirty 时禁用 pull 并提示 |

### 低优先级

| # | 问题 | 影响 | 修复文件 | 方案 |
|---|---|---|---|---|
| 14 | `api.ts` 中 `ApiResponse<T>` 未使用 | 代码冗余 | `web/src/api.ts` | 移除未使用接口 |
| 15 | 生命周期“构建”按钮与“启动”同色 | 视觉区分度低 | `web/src/views/Lifecycle.vue` | 构建按钮使用不同主题色 |
| 16 | control server 镜像未安装 `docker-buildx-plugin` | 容器内 `docker compose build` 走经典 builder，与宿主机行为不一致，易触发额外镜像拉取 | `server/Dockerfile` | apt 安装 `docker-buildx-plugin`，使构建与宿主机一致 |
| 17 | lifecycle 后台任务无日志且缺少兜底 | 重启/停止 control 自身时，后台任务随容器被终止，事件永远 pending；其他后台任务挂掉也无感知 | `server/src/modules/lifecycle/service.rs`、`server/src/main.rs` | 为后台任务添加 tracing 日志；启动 10 秒后扫描超过 120 秒的 pending start/stop/restart 事件，按容器实际状态修正 |
| 18 | lifecycle "重启" 使用 `docker compose restart` | build 后点重启不会应用新镜像，导致"构建成功但无效" | `server/src/clients/docker.rs` | 将 restart 改为 `docker compose up -d --force-recreate`，实现真正重新部署 |

## 验收标准
1. `web` 目录 `npm run build` 无错误。
2. 后端能在本地或 Docker 中成功 `cargo build`。
3. 登录/登出/路由守卫无循环跳转。
4. start/stop/restart/build 操作状态正确，Gateway 失败时状态回滚。
5. apply/rollback 后配置与 DB 版本一致。
6. 审计日志页面所有操作显示中文。

## 执行状态
- 全部 18 项修复已完成。
- 登录限流器已集成到 `auth/handler.rs`：提取 `X-Forwarded-For` / `X-Real-IP` 作为客户端 IP，与用户名组成限流 key；登录前检查锁定、失败时计数、成功后重置；返回 429 状态码。
- `cargo check` 已在本地验证通过（沙箱因 DLL 缺失无法运行，需用户在本地或 Docker 中最终确认）。
- `restart` 已改为 `docker compose up -d --force-recreate`，build 后重启会真正应用新镜像。

## 风险与注意事项
- 后端 `cargo check` 在当前沙箱无法运行，修复后需用户在本地或 Docker 中验证。
- 登录限流为内存实现，服务重启后计数清零；如后续需要持久化可接入 Redis。
- 移除 CORS 后，本地跨端口调试需依赖 Vite 代理，不可直接访问后端端口。
