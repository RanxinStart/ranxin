FROM rust:1-slim-bookworm AS builder
WORKDIR /usr/src/app
RUN \
    # 1. 替换 Debian 源为中科大源加速
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list.d/debian.sources || true && \
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list || true && \
    # 2. 安装编译依赖
    apt-get update && \
    apt-get install -y pkg-config libssl-dev gcc libc6-dev && \
    # 3. 清理缓存减小体积
    rm -rf /var/lib/apt/lists/*
# Copy manifests
COPY Cargo.toml Cargo.lock ./
RUN mkdir -p .cargo && echo '[source.crates-io]\nreplace-with = "rsproxy-sparse"\n[source.rsproxy]\nregistry = "https://rsproxy.cn/crates.io-index"\n[source.rsproxy-sparse]\nregistry = "sparse+https://rsproxy.cn/index/"\n[net]\ngit-fetch-with-cli = true' > .cargo/config.toml
# Create a dummy src/main.rs to build dependencies
RUN mkdir src && echo "fn main() {}" > src/main.rs && CARGO_BUILD_JOBS=1 cargo build --release --locked
# Now copy actual source
COPY src ./src
# Touch main.rs to ensure it's rebuilt
RUN touch src/main.rs && CARGO_BUILD_JOBS=1 cargo build --release --locked

FROM debian:bookworm-slim
RUN \
    # 1. 替换 Debian 源为中科大源加速
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list.d/debian.sources || true && \
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list || true && \
    # 2. 安装运行时依赖
    apt-get update && \
    apt-get install -y ca-certificates curl libssl3 && \
    # 3. 清理缓存减小体积
    rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder /usr/src/app/target/release/mcp-rust /usr/local/bin/mcp-rust

EXPOSE 80
CMD ["mcp-rust"]
