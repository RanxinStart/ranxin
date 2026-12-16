# Ranxin Dimension 微服务 Docker 架构标准规范

适用于本仓库的 Dockerfile、Compose、容器网络与健康检查。目标是独立构建、可重复部署和明确依赖；执行真实构建部署仍遵循 [根规则](../../AGENTS.md)的任务授权范围。

## 1. 核心准则：完全解耦与无状态编排

所有服务的构建过程必须是**完全独立**的，决不能在编排层出现跨服务、跨镜像的隐性依赖。

### ❌ 反模式 (禁止使用)
**跨容器镜像的静态文件拷贝**：
禁止在一个服务（如 Nginx 路由器）的 `Dockerfile` 中，试图从另一个由 `docker-compose` 同步构建的服务镜像中提取文件。
```dockerfile
# 错误示范：在 Nginx 容器的 Dockerfile 中强行依赖 Web 容器的构建产物
COPY --from=my-web-app:latest /usr/share/nginx/html /usr/share/nginx/html
```
* **致病原因**：Docker Compose 默认并发构建所有服务。如果采用这种写法，会导致极其不稳定的竞态条件——当网关在构建时，如果本地缓存库中没有碰巧提前存在 `my-web-app:latest` 镜像，构建会直接报错崩溃（`not found`）。这彻底破坏了 `docker compose up -d --build` 一键拉起的初衷。

### ✅ 最佳实践 (必须遵循)
**纯粹的代理与独立的服务端**：
* **前端/静态服务容器**：应当自己在其 `Dockerfile` 中将产物打包进轻量级 Web 服务器（如 `nginx:alpine`）并独立运行，暴露 80 端口。
* **代理边界**：Host 只按域名到 Gateway，Gateway 只按域名到 Project Entry。只有 Project Entry 按业务路径代理前端等项目服务；任何代理不拷贝其他服务的前端构建产物。

同一 Dockerfile 内从已声明阶段执行 `COPY --from=builder` 正常允许；禁止的是依赖另一个由 Compose 并发构建的服务镜像产物。

---

## 2. 网络规范：统一挂载全局子网

为了实现中央 Nginx 网关对全次元子模块的流量分发，所有子模块必须统一挂载到全局网桥。

### 外部网络接入标准
每个子项目的 `docker-compose.yaml` 的末尾必须显式声明接入全局网络，并将需要对外提供路由的服务（如其自身的内部 Nginx 代理）加入该网络。

```yaml
networks:
  default:
    name: ranxin-network
    external: true
```
或者在特定服务中挂载：
```yaml
services:
  nginx:
    networks:
      - ranxin-network

networks:
  ranxin-network:
    external: true
```
* **作用**：确保主网关能访问 Project Entry，避免暴露多余的宿主机端口。全局网络由基础设施预先创建，各子系统引用 `external: true`。
* **共享网络寻址**：容器间互调使用唯一 `container_name` 或显式唯一网络别名；禁止用多个项目重名的裸 `server` 等服务别名，以免请求轮询到错误后端。无需互访的服务不必为了统一网络而增加公网映射。

---

## 3. 构建参数与环境变量管理

* **禁用硬编码的构建参数依赖**：不要在 `docker-compose.yaml` 中利用 `args` 向 `Dockerfile` 传递外部镜像名，除非该外部镜像是公网拉取的官方基础镜像（如前端构建的 `oven/bun:1.4.4-slim`、Rust 构建的 `rust:1.92.0-slim-bookworm`）。
* **私密信息分离**：凭证通过子系统根目录的 `.env` 与 `env_file` 注入，禁止在 Compose 或 Dockerfile 硬编码；本仓库禁止创建 `.env.example`，仅将 `.env.enc` 作为入库凭证参照，详见 [凭证规范](secrets-management.md)。
* **默认端口陷阱**：对于端口等有代码默认值（如 80）的变量，如果希望使用默认值，请直接**删除** `.env` 中的该行。**绝对禁止写成 `PORT=`（留空）**，因为这会被不同语言的底层环境变量读取库解析为空字符串 `""`，从而导致类型转换（如转为 `int`）时引发应用崩溃（Panic）。

---

## 4. 健壮性与健康检查 (Health Check)

同一 Compose 项目内，后端依赖 Postgres 等状态服务时，使用 `depends_on` 并绑定 `service_healthy`，被依赖服务必须定义实际反映就绪状态的健康检查。

```yaml
services:
  server:
    depends_on:
      postgres:
        condition: service_healthy
```
跨 Compose 项目的共享 PG 不能写成外部服务的 `depends_on`。消费方必须采用有界连接重试、退避与就绪检查，并确认所需 Schema 已可用；超时输出脱敏错误并保持未就绪。健康检查不能代替运行期断线恢复逻辑。

## 5. 内部服务暴露端口统一标准

项目内部的 HTTP 网关、前端和 API/MCP 服务统一监听 **80**。PostgreSQL 等非 HTTP 状态服务使用原生协议端口（如 5432），不适用 HTTP 端口统一规则。

### 规范要求
* **HTTP 容器内部 (Dockerfile/Nginx Config)**：监听 `80`，不配置 HTTPS（如 `listen 443 ssl`），TLS 由最外层 Host Nginx 终结。
* **宿主机映射 (docker-compose)**：Gateway 的 HTTP 映射采用 `<宿主机端口>:80`；内部业务容器不发布公网端口。临时调试映射须属于任务范围并限制到所需本机/内网接口。

**正确配置示例**：
`nginx/Dockerfile`:
```dockerfile
EXPOSE 80
```
`nginx/sites-available/xxx.conf`:
```nginx
listen 80;
```
`docker-compose.yaml`（Gateway 层）:
```yaml
services:
  gateway:
    ports:
      - "23600:80"  # 仅 Gateway 暴露端口，Entry 容器不暴露
```

## 6. Dockerfile 构建与加速规范

构建加速复用下载与编译结果，不改变服务边界，也不以缺失运行库换取体积。当前业务构建使用 BuildKit Dockerfile 1.7，普通 Rust 服务固定 `rust:1.92.0-slim-bookworm`、memory 原生推理服务使用 `rust:1.92.0-slim-trixie`，前端使用 `oven/bun:1.4.4-slim`；保持各自独立的 Dockerfile。相同官方基础层及相同系统包安装前缀由 Docker 自然复用，不为共享缓存引入并发业务镜像依赖或立即维护自定义公共基础镜像。

### 6.1 国内源按下载渠道分别配置

- Debian/Ubuntu 的每个 apt 阶段都显式配置中科大源；不同阶段不自动继承配置。使用 HTTPS 时先确认该阶段具备 CA 信任；可从同一 Dockerfile 的 builder 复制 CA bundle；Trixie 精简运行阶段首次 HTTPS apt 的 update/install 显式设置 `Acquire::https::CaInfo=/etc/ssl/certs/ca-certificates.crt`，不假定 OpenSSL 默认路径别名已经存在，不关闭证书校验。Alpine、scratch 及不执行 apt 的阶段不适用。
- Cargo 以 crate 内 `.cargo/config.toml` 的 rsproxy sparse 配置为事实来源，Dockerfile 不再另写一份覆盖；Bun 安装源由 `bunfig.toml` 的 npmmirror 配置管理。冻结安装和 Cargo `--locked` 仍然必须保留。
- Cargo 镜像只覆盖包索引和源包下载，不自动覆盖 Docker Hub、构建脚本下载的原生二进制或模型。`ort-sys 2.0.0-rc.15` 使用其原始分发元数据与 SHA-256 校验，并以 `ORT_CACHE_DIR=/app/target/ort-cache-rc15` 复用 CPU ONNX 产物。缺少已验证国内原生镜像时保留源站与校验，不伪造镜像地址、不修改第三方校验或信任同名文件。
- libwebp 等随 Cargo 包编译的 C 源码由 Cargo 源包缓存与对应 target 缓存覆盖；业务 `/models` 卷不是构建缓存，不装入构建上下文，也不因优化而删除。

原生预编译库必须匹配构建与运行系统 ABI：memory 的 ONNX rc.15 分发引用 `__isoc23_strtol` 等新 glibc 和 C++ 符号，Bookworm 链接失败，因此其 builder/runtime 成对使用 Trixie，并使用 `libssl3t64`。发行版变化同时隔离 apt 与 target 缓存；不能跨系统混用旧链接产物或复制单个新版 libc 掩盖 ABI 差异。普通服务不因此一起升级运行系统。

### 6.2 缓存的共享范围与生命周期

| 缓存 / 产物 | 复用范围 | 必须保留的边界 |
| --- | --- | --- |
| apt archives / lists | 同发行版和架构的构建阶段 | `sharing=locked`；禁用镜像内自动删除 deb 包的 docker-clean 设置；缓存挂载不进入最终层 |
| Cargo registry / git | 兼容目标的源包下载 | 原来源与校验不变；下载缓存与编译缓存分开 |
| Cargo target | 服务 + Rust 版本 + 架构 + release | 独立命名且锁定；保留 `CARGO_BUILD_JOBS=1`，不把其他服务二进制当输入 |
| Bun install cache | Bun 1.4.4 + 架构 | `BUN_INSTALL_CACHE_DIR=/var/cache/bun`，冻结安装仍需完整校验依赖 |
| ORT 原生产物 | 锁定的 ort-sys 分发版本 + 架构 | 版本化子目录位于同一 memory target 缓存内，共享回收生命周期；避免保留编译指纹却丢失绝对链接路径下的原生库，原目标和摘要不变 |
| 最终可执行文件 | 本次服务真实编译结果 | 在同一编译 RUN 中复制至普通 `/out`，runtime 只复制 `/out`，不跨阶段读取临时 target 挂载 |

清单优先阶段可创建最小入口供 `cargo fetch --locked` 解析后删除，但不预编译 dummy 程序；真实源码、模板及 `include_str!` migration 输入就绪后才编译应用。control 的本地 mcp-runtime path dependency 和 data 的迁移目录必须保留。

缓存只是优化：缓存被回收后必须仍能从锁文件重建。cache mount 与普通镜像层是不同存储，远程导入/导出层缓存不保证同时保存可变 cache mount 内容。使用挂载的 apt 列表和 archives 时，不在该 RUN 中清空挂载来伪装减小最终层；不用挂载时才按普通单层安装方式删除列表。

### 6.3 构建上下文与镜像体积

- `.dockerignore` 放在 Compose 实际 `build.context` 根目录；子目录内的忽略文件不能代替根 context 规则。排除 `target`、`node_modules`、`dist`、coverage、类型缓存、日志、`.git`、`.env` 与 `.env.*`，加密凭证参照也不进入构建上下文；不为检查读取其内容。
- 前端依赖层先复制 `package.json`、`bun.lock`、`bunfig.toml` 并冻结安装，再复制源码；运行阶段保留独立轻量 Nginx，不带 Bun 下载缓存或开发依赖。
- Rust 使用 `CARGO_PROFILE_RELEASE_STRIP=symbols` 裁剪符号；不未经测量叠加 LTO 或更换 allocator。apt 使用 `--no-install-recommends`，运行镜像不带编译器和构建缓存。
- 运行依赖按实际链接与功能保留：control 仍需要 Git、SSH、Docker CLI、Compose 和 Buildx；memory 保留所需 C++ / OpenMP 库；curl 健康检查与低权限 Runtime 不因瘦身被删除。

### 6.4 构建与测量不等于部署

仓库入口与证据格式见 [构建发布规则的缓存与体积测量](../guides/build-release.md#61-独立镜像构建缓存与体积测量)。独立构建、重复构建、最终镜像大小与缓存占用分别记录；未执行项不能宣称通过，不自动执行 prune、容器重启或数据卷清理。

---

## 7. 验证与部署前提

- 在对应子系统目录运行 `docker compose -f docker-compose.yaml config --quiet`；它校验配置，不启动服务。引用的环境文件缺失时报告条件，不输出展开后的敏感值。
- 实际构建/部署前确认 Docker/Buildx、全局网络、已有数据卷、离线凭证解密和共享数据库就绪。Buildx 属于构建环境依赖，不要求每个业务运行镜像安装它。
- 部署仅在任务已授权时执行；成功标准包含独立构建、健康检查、依赖延迟启动及必要的断线恢复验证，不承诺任意机器上无前提成功。
