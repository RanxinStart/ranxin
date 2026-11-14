FROM rust:1.92.0-slim-bookworm AS builder
WORKDIR /app
RUN sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list.d/debian.sources && apt-get update && apt-get install -y --no-install-recommends pkg-config libssl-dev build-essential && rm -rf /var/lib/apt/lists/*
COPY .cargo/ .cargo/
COPY Cargo.toml Cargo.lock rust-toolchain.toml ./
RUN mkdir src && printf 'fn main() {}\n' > src/main.rs && printf '' > src/lib.rs && CARGO_BUILD_JOBS=1 cargo build --release --locked && rm -rf src
COPY src/ src/
ARG BUILD_TIME=unknown
ENV BUILD_TIME=${BUILD_TIME}
RUN touch src/main.rs src/lib.rs && CARGO_BUILD_JOBS=1 cargo build --release --locked

FROM debian:bookworm-slim
RUN sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list.d/debian.sources && apt-get update && apt-get install -y --no-install-recommends ca-certificates curl libstdc++6 libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder /app/target/release/ranxin-memory-server /usr/local/bin/ranxin-memory-server
EXPOSE 80
ENTRYPOINT ["ranxin-memory-server"]
