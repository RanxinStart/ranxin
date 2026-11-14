# syntax=docker/dockerfile:1.7
FROM rust:1.92.0-slim-trixie AS builder
ARG TARGETARCH
ENV CARGO_BUILD_JOBS=1 \
    CARGO_PROFILE_RELEASE_STRIP=symbols \
    CARGO_TARGET_DIR=/app/target
WORKDIR /app
RUN --mount=type=cache,id=ranxin-apt-trixie-lists-${TARGETARCH},target=/var/lib/apt/lists,sharing=locked \
    --mount=type=cache,id=ranxin-apt-trixie-archives-${TARGETARCH},target=/var/cache/apt,sharing=locked \
    rm -f /etc/apt/apt.conf.d/docker-clean && \
    printf 'APT::Keep-Downloaded-Packages "true";\n' > /etc/apt/apt.conf.d/keep-cache && \
    sed -i 's|http://deb.debian.org|https://mirrors.ustc.edu.cn|g; s|https://deb.debian.org|https://mirrors.ustc.edu.cn|g' /etc/apt/sources.list.d/debian.sources && \
    apt-get update && apt-get install -y --no-install-recommends pkg-config libssl-dev gcc g++ libc6-dev
ENV ORT_CACHE_DIR=/app/target/ort-cache-rc15
COPY .cargo/ .cargo/
COPY Cargo.toml Cargo.lock rust-toolchain.toml ./
RUN --mount=type=cache,id=ranxin-cargo-registry-${TARGETARCH},target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,id=ranxin-cargo-git-${TARGETARCH},target=/usr/local/cargo/git,sharing=locked \
    mkdir src && printf 'fn main() {}\n' > src/main.rs && printf '' > src/lib.rs && \
    cargo fetch --locked && rm -rf src
COPY src/ src/
ARG BUILD_TIME=unknown
ENV BUILD_TIME=${BUILD_TIME}
RUN --mount=type=cache,id=ranxin-cargo-registry-${TARGETARCH},target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,id=ranxin-cargo-git-${TARGETARCH},target=/usr/local/cargo/git,sharing=locked \
    --mount=type=cache,id=ranxin-target-memory-server-trixie-rust1.92-release-${TARGETARCH},target=/app/target,sharing=locked \
    cargo build --release --locked --bin ranxin-memory-server && \
    mkdir -p /out && cp /app/target/release/ranxin-memory-server /out/ranxin-memory-server

FROM debian:trixie-slim
ARG TARGETARCH
COPY --from=builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
RUN --mount=type=cache,id=ranxin-apt-trixie-lists-${TARGETARCH},target=/var/lib/apt/lists,sharing=locked \
    --mount=type=cache,id=ranxin-apt-trixie-archives-${TARGETARCH},target=/var/cache/apt,sharing=locked \
    rm -f /etc/apt/apt.conf.d/docker-clean && \
    printf 'APT::Keep-Downloaded-Packages "true";\n' > /etc/apt/apt.conf.d/keep-cache && \
    sed -i 's|http://deb.debian.org|https://mirrors.ustc.edu.cn|g; s|https://deb.debian.org|https://mirrors.ustc.edu.cn|g' /etc/apt/sources.list.d/debian.sources && \
    apt-get -o Acquire::https::CaInfo=/etc/ssl/certs/ca-certificates.crt update && \
    apt-get -o Acquire::https::CaInfo=/etc/ssl/certs/ca-certificates.crt install -y --no-install-recommends ca-certificates curl libssl3t64
RUN --mount=type=cache,id=ranxin-apt-trixie-lists-${TARGETARCH},target=/var/lib/apt/lists,sharing=locked \
    --mount=type=cache,id=ranxin-apt-trixie-archives-${TARGETARCH},target=/var/cache/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends libstdc++6 libgomp1
WORKDIR /app
COPY --from=builder /out/ranxin-memory-server /usr/local/bin/ranxin-memory-server
EXPOSE 80
ENTRYPOINT ["ranxin-memory-server"]
