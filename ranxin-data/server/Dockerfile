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
COPY server/Cargo.toml server/Cargo.lock* ./

# 依赖预编译（Docker 缓存优化）
RUN mkdir src && echo "fn main() {}" > src/main.rs && \
    CARGO_BUILD_JOBS=1 cargo build --release --locked && rm -rf src

# 复制真正的源代码与所有 migration 文件（include_str! 编译期依赖）
COPY server/src/ src/
COPY migrations/ /migrations/
RUN touch src/main.rs && CARGO_BUILD_JOBS=1 cargo build --release --locked

# ===== 运行阶段 =====
FROM debian:bookworm-slim

RUN \
    # 1. 替换 Debian 源为中科大源加速
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list.d/debian.sources || true && \
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list || true && \
    # 2. 安装运行时依赖
    apt-get update && \
    apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        libssl3 && \
    # 3. 清理缓存减小体积
    rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/target/release/db-admin-server .

EXPOSE 80

ENV RUST_LOG=info
CMD ["./db-admin-server"]
