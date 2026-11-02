# ===== 构建阶段 =====
FROM rust:1-slim-bookworm AS builder

WORKDIR /app

RUN \
    # 1. 替换 Debian 源为中科大源加速
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list.d/debian.sources || true && \
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list || true && \
    # 2. 安装编译依赖
    apt-get update && \
    apt-get install -y pkg-config libssl-dev gcc libc6-dev && \
    # 3. 清理缓存减小体积
    rm -rf /var/lib/apt/lists/*

# 复制 cargo 配置（含 rsproxy 镜像源）
COPY server/.cargo/ .cargo/
COPY server/Cargo.toml server/Cargo.lock ./
# Local protocol harness is a development dependency; its source is resolved during lockfile loading.
COPY mcp-runtime/ /mcp-runtime/

# 依赖预编译（Docker 缓存优化）
RUN mkdir src && echo "fn main() {}" > src/main.rs && \
    CARGO_BUILD_JOBS=1 cargo build --release --locked && rm -rf src

# 复制真正的源代码与 migration 文件（include_str! 编译期依赖）
COPY server/src/ src/
# 模板文件与迁移脚本需要在运行时可用，也复制到构建上下文
COPY server/src/templates/ src/templates/
RUN touch src/main.rs && CARGO_BUILD_JOBS=1 cargo build --release --locked

# ===== 运行阶段 =====
FROM debian:bookworm-slim

RUN \
    # 1. 替换 Debian 源为中科大源加速
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list.d/debian.sources || true && \
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list || true && \
    # 2. 安装运行时依赖与 Docker CLI/Compose plugin
    apt-get update && \
    apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        git \
        gnupg \
        libssl3 \
        lsb-release \
        openssh-client && \
    # 3. 添加 Docker 官方仓库（中科大镜像）并安装 CLI
    install -m 0755 -d /etc/apt/keyrings && \
    curl -fsSL https://mirrors.ustc.edu.cn/docker-ce/linux/debian/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg && \
    chmod a+r /etc/apt/keyrings/docker.gpg && \
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://mirrors.ustc.edu.cn/docker-ce/linux/debian $(lsb_release -cs) stable" > /etc/apt/sources.list.d/docker.list && \
    apt-get update && \
    apt-get install -y --no-install-recommends docker-ce-cli docker-compose-plugin docker-buildx-plugin && \
    # 4. 清理缓存减小体积
    rm -rf /var/lib/apt/lists/*

# 信任挂载进来的 monorepo 目录，避免 git dubious ownership 错误
RUN git config --global --add safe.directory /projects

WORKDIR /app
COPY --from=builder /app/target/release/ranxin-control-server .

EXPOSE 80

ENV RUST_LOG=info
CMD ["./ranxin-control-server"]
