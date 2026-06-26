# Build stage
FROM rust:1-slim as builder

WORKDIR /app
RUN sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list.d/debian.sources || true && \
    sed -i 's/deb.debian.org/mirrors.ustc.edu.cn/g' /etc/apt/sources.list || true && \
    apt-get update && apt-get install -y pkg-config libssl-dev gcc libc6-dev && \
    rm -rf /var/lib/apt/lists/*
COPY .cargo/ .cargo/
COPY Cargo.toml Cargo.lock* ./
RUN mkdir -p .cargo && echo '[source.crates-io]\nreplace-with = "rsproxy-sparse"\n[source.rsproxy]\nregistry = "https://rsproxy.cn/crates.io-index"\n[source.rsproxy-sparse]\nregistry = "sparse+https://rsproxy.cn/index/"\n[net]\ngit-fetch-with-cli = true' > .cargo/config.toml
# Create dummy files for deps caching
RUN mkdir src && echo "fn main() {}" > src/main.rs && echo "" > src/lib.rs && CARGO_BUILD_JOBS=1 cargo build --release && rm -rf src

COPY src/ src/
# Touch to force rebuild of actual code
RUN touch src/main.rs src/lib.rs && CARGO_BUILD_JOBS=1 cargo build --release

# Runtime stage
FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/target/release/ranxinview-server .

# Create data directory
RUN mkdir -p /app/data

EXPOSE 80

ENV RUST_LOG=info
CMD ["./ranxinview-server"]
