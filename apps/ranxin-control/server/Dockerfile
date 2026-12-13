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
COPY server/.cargo/ .cargo/
COPY server/Cargo.toml server/Cargo.lock ./
COPY mcp-runtime/Cargo.toml mcp-runtime/Cargo.lock /mcp-runtime/
RUN --mount=type=cache,id=ranxin-cargo-registry-${TARGETARCH},target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,id=ranxin-cargo-git-${TARGETARCH},target=/usr/local/cargo/git,sharing=locked \
    mkdir src /mcp-runtime/src && \
    printf 'fn main() {}\n' > src/main.rs && printf '' > src/lib.rs && \
    printf 'fn main() {}\n' > /mcp-runtime/src/main.rs && printf '' > /mcp-runtime/src/lib.rs && \
    cargo fetch --locked && rm -rf src /mcp-runtime/src
COPY server/src/ src/
COPY mcp-runtime/src/ /mcp-runtime/src/
RUN --mount=type=cache,id=ranxin-cargo-registry-${TARGETARCH},target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,id=ranxin-cargo-git-${TARGETARCH},target=/usr/local/cargo/git,sharing=locked \
    --mount=type=cache,id=ranxin-target-control-server-rust1.92-release-${TARGETARCH},target=/app/target,sharing=locked \
    cargo build --release --locked --bin ranxin-control-server && \
    mkdir -p /out && cp /app/target/release/ranxin-control-server /out/ranxin-control-server

FROM debian:bookworm-slim
ARG TARGETARCH
COPY --from=builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
RUN --mount=type=cache,id=ranxin-apt-bookworm-lists-${TARGETARCH},target=/var/lib/apt/lists,sharing=locked \
    --mount=type=cache,id=ranxin-apt-bookworm-archives-${TARGETARCH},target=/var/cache/apt,sharing=locked \
    rm -f /etc/apt/apt.conf.d/docker-clean && \
    printf 'APT::Keep-Downloaded-Packages "true";\n' > /etc/apt/apt.conf.d/keep-cache && \
    sed -i 's|http://deb.debian.org|https://mirrors.ustc.edu.cn|g; s|https://deb.debian.org|https://mirrors.ustc.edu.cn|g' /etc/apt/sources.list.d/debian.sources && \
    apt-get update && apt-get install -y --no-install-recommends ca-certificates curl libssl3
RUN --mount=type=cache,id=ranxin-apt-control-bookworm-lists-${TARGETARCH},target=/var/lib/apt/lists,sharing=locked \
    --mount=type=cache,id=ranxin-apt-bookworm-archives-${TARGETARCH},target=/var/cache/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends git gnupg openssh-client && \
    install -m 0755 -d /etc/apt/keyrings && \
    curl --fail --silent --show-error --location --connect-timeout 20 --max-time 120 https://mirrors.ustc.edu.cn/docker-ce/linux/debian/gpg -o /tmp/docker.gpg && \
    gpg --batch --yes --dearmor -o /etc/apt/keyrings/docker.gpg /tmp/docker.gpg && \
    rm /tmp/docker.gpg && chmod a+r /etc/apt/keyrings/docker.gpg && \
    printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.gpg] https://mirrors.ustc.edu.cn/docker-ce/linux/debian bookworm stable\n' "$(dpkg --print-architecture)" > /etc/apt/sources.list.d/docker.list && \
    apt-get update && apt-get install -y --no-install-recommends docker-ce-cli docker-compose-plugin docker-buildx-plugin
RUN git config --global --add safe.directory /projects
WORKDIR /app
COPY --from=builder /out/ranxin-control-server /app/ranxin-control-server
EXPOSE 80
ENV RUST_LOG=info
CMD ["./ranxin-control-server"]
