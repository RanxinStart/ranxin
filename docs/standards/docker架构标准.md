# Ranxin Dimension 微服务 Docker 架构标准规范

为了确保整个 Ranxin Dimension 体系的容器编排具备极高的**稳定性**、**可维护性**以及**无脑化的一键部署体验**，所有接入次元体系的微服务子项目（如 ranxin-view、ranxin-agent-memory 等）在编写 Docker 架构相关配置（Dockerfile、docker-compose.yaml）时，必须严格遵守以下标准规范。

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
* **作用**：确保主网关可以通过容器名（或指定的主机名）直接打通局域网请求，避免暴露多余的物理机端口，提升安全性。

---

## 3. 构建参数与环境变量管理

* **禁用硬编码的构建参数依赖**：不要在 `docker-compose.yaml` 中利用 `args` 向 `Dockerfile` 传递外部镜像名，除非该外部镜像是公网拉取的官方基础镜像（如 `node:22`、`python:3.12`）。
* **私密信息分离**：凡是涉及 API Keys、数据库密码的操作，必须通过 `.env` 注入，`docker-compose.yaml` 中严禁硬编码敏感信息。如果项目开源，必须提供 `.env.example` 模板文件。
* **默认端口陷阱**：对于端口等有代码默认值（如 80）的变量，如果希望使用默认值，请直接**删除** `.env` 中的该行。**绝对禁止写成 `PORT=`（留空）**，因为这会被不同语言的底层环境变量读取库解析为空字符串 `""`，从而导致类型转换（如转为 `int`）时引发应用崩溃（Panic）。

---

## 4. 健壮性与健康检查 (Health Check)

在相互依赖的服务（如 Server 依赖 Postgres）中，务必正确使用 `depends_on` 并且绑定健康检查状态，而不是单纯依赖“容器已启动（started）”状态。

```yaml
services:
  server:
    depends_on:
      postgres:
        condition: service_healthy
```
这能避免后端服务在数据库引擎还没有彻底初始化完毕时就去疯狂请求导致的反复崩溃。

## 5. 内部服务暴露端口统一标准

为了降低架构理解成本并防止宿主机端口冲突，所有项目内部的网关/服务必须**标准出 80 端口**。如果需要对外暴露到宿主机的其他端口，只能在最终的 `docker-compose.yaml` 的 `ports` 映射中进行配置。

### 规范要求
* **容器内部 (Dockerfile/Nginx Config)**：必须监听 `80` 端口。绝对不要在微服务内部配置 HTTPS（如 `listen 443 ssl`），因为 HTTPS 的 SSL 证书统一由最外层的总网关负责终结（SSL Termination）。
* **宿主机映射 (docker-compose)**：如果服务需要临时对外或者由于特定原因暴露给物理机，必须采用 `<特殊端口>:80` 的格式。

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
* **不能想当然地以为第一阶段换了源，第二阶段就继承了**。每个 `FROM` 指令都会启动一个全新的纯净镜像层，必须重新配置。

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

> 遵循以上标准，Ranxin Dimension 下的任何子模块都能够通过简单的 `docker compose up -d --build` 在任意新机器上实现 **100% 可靠** 的一键构建与部署，无需任何人工介入或特殊先后启动顺序。
