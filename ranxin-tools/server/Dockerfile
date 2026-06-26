# ===== 构建阶段 =====
FROM rust:1-slim as builder

WORKDIR /app

RUN sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list.d/debian.sources || true && \
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list || true && \
    apt-get update && apt-get install -y pkg-config libssl-dev gcc libc6-dev && \
    rm -rf /var/lib/apt/lists/*

# 复制 cargo 配置（含 rsproxy 镜像源）
COPY .cargo/ .cargo/
COPY Cargo.toml Cargo.lock* ./

# 确保 rsproxy 配置存在（中国加速）
RUN mkdir -p .cargo && echo '[source.crates-io]\nreplace-with = "rsproxy-sparse"\n[source.rsproxy]\nregistry = "https://rsproxy.cn/crates.io-index"\n[source.rsproxy-sparse]\nregistry = "sparse+https://rsproxy.cn/index/"\n[net]\ngit-fetch-with-cli = true' > .cargo/config.toml

# 依赖预编译（Docker 缓存优化）
RUN mkdir src && echo "fn main() {}" > src/main.rs && echo "" > src/lib.rs && \
    CARGO_BUILD_JOBS=1 cargo build --release && rm -rf src

# 复制真正的源代码
COPY src/ src/
RUN touch src/main.rs src/lib.rs && CARGO_BUILD_JOBS=1 cargo build --release

# ===== 运行阶段 =====
FROM debian:bookworm-slim

RUN sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list.d/debian.sources || true && \
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list || true && \
    apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/target/release/tools-server .

EXPOSE 80

ENV RUST_LOG=info
CMD ["./tools-server"]
