# syntax=docker/dockerfile:1.7
FROM rust:1.92.0-slim-bookworm AS builder
ARG TARGETARCH
ENV CARGO_BUILD_JOBS=1 \
    CARGO_PROFILE_RELEASE_STRIP=symbols \
    CARGO_TARGET_DIR=/app/target
WORKDIR /app
RUN --mount=type=cache,id=ranxin-apt-bookworm-lists-${TARGETARCH},target=/var/lib/apt/lists,sharing=locked \
    --mount=type=cache,id=ranxin-apt-bookworm-archives-${TARGETARCH},target=/var/cache/apt,sharing=locked \
    rm -f /etc/apt/apt.conf.d/docker-clean && \
    printf 'APT::Keep-Downloaded-Packages "true";\n' > /etc/apt/apt.conf.d/keep-cache && \
    sed -i 's|http://deb.debian.org|https://mirrors.ustc.edu.cn|g; s|https://deb.debian.org|https://mirrors.ustc.edu.cn|g' /etc/apt/sources.list.d/debian.sources && \
    apt-get update && apt-get install -y --no-install-recommends pkg-config libssl-dev gcc g++ libc6-dev
COPY .cargo/ .cargo/
COPY Cargo.toml Cargo.lock ./
RUN --mount=type=cache,id=ranxin-cargo-registry-${TARGETARCH},target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,id=ranxin-cargo-git-${TARGETARCH},target=/usr/local/cargo/git,sharing=locked \
    mkdir src && printf 'fn main() {}\n' > src/main.rs && printf '' > src/lib.rs && \
    cargo fetch --locked && rm -rf src
COPY src/ src/
RUN --mount=type=cache,id=ranxin-cargo-registry-${TARGETARCH},target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,id=ranxin-cargo-git-${TARGETARCH},target=/usr/local/cargo/git,sharing=locked \
    --mount=type=cache,id=ranxin-target-control-mcp-runtime-rust1.92-release-${TARGETARCH},target=/app/target,sharing=locked \
    cargo build --release --locked --bin ranxin-mcp-runtime && \
    mkdir -p /out && cp /app/target/release/ranxin-mcp-runtime /out/ranxin-mcp-runtime

FROM debian:bookworm-slim
ARG TARGETARCH
COPY --from=builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
RUN --mount=type=cache,id=ranxin-apt-bookworm-lists-${TARGETARCH},target=/var/lib/apt/lists,sharing=locked \
    --mount=type=cache,id=ranxin-apt-bookworm-archives-${TARGETARCH},target=/var/cache/apt,sharing=locked \
    rm -f /etc/apt/apt.conf.d/docker-clean && \
    printf 'APT::Keep-Downloaded-Packages "true";\n' > /etc/apt/apt.conf.d/keep-cache && \
    sed -i 's|http://deb.debian.org|https://mirrors.ustc.edu.cn|g; s|https://deb.debian.org|https://mirrors.ustc.edu.cn|g' /etc/apt/sources.list.d/debian.sources && \
    apt-get update && apt-get install -y --no-install-recommends ca-certificates curl libssl3
RUN useradd -u 10001 -M runtime
COPY --from=builder /out/ranxin-mcp-runtime /usr/local/bin/ranxin-mcp-runtime
USER 10001:10001
EXPOSE 80
ENTRYPOINT ["ranxin-mcp-runtime"]
