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
* **网关/反向代理容器**：只负责将流量按照路由规则分发。在配置文件中直接使用 `proxy_pass http://<前端容器名>;` 即可。网关内部**绝对不要**塞入静态页面文件。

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

由于国内网络环境原因，构建过程极易遇到拉取外网依赖超时失败（如拉取 `deb.debian.org` 超时）的情况，且由于 Docker 构建的静默失败或阶段忽略，最终可能打包出一个由于缺失基础库（如 `curl`）导致健康检查失败的残缺镜像。

### 规范要求 (多阶段构建防坑指南)
如果使用 **多阶段构建 (Multi-stage build)** 且基础镜像是 `debian` / `ubuntu` 等：
* **必须在所有需要执行 `apt-get` 的阶段（包括 builder 和 runtime 阶段），都显式进行镜像源的替换！** 
* 不同基础镜像阶段不会自动继承前一阶段的源配置；复用已命名阶段时也须核对实际继承关系。Alpine 使用 apk，scratch 及不执行 apt 的阶段不适用此规则。

**必须加入的规范代码：**
```dockerfile
RUN \
    # 1. 替换 Debian 源为中科大源加速
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list.d/debian.sources || true && \
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list || true && \
    # 2. 更新并安装依赖
    apt-get update && \
    apt-get install -y --no-install-recommends \
        ca-certificates \
        curl && \
    # 3. 清理缓存减小镜像体积
    rm -rf /var/lib/apt/lists/*
```

---

## 7. 验证与部署前提

- 在对应子系统目录运行 `docker compose -f docker-compose.yaml config --quiet`；它校验配置，不启动服务。引用的环境文件缺失时报告条件，不输出展开后的敏感值。
- 实际构建/部署前确认 Docker/Buildx、全局网络、已有数据卷、离线凭证解密和共享数据库就绪。Buildx 属于构建环境依赖，不要求每个业务运行镜像安装它。
- 部署仅在任务已授权时执行；成功标准包含独立构建、健康检查、依赖延迟启动及必要的断线恢复验证，不承诺任意机器上无前提成功。
