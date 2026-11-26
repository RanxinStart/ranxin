# syntax=docker/dockerfile:1.7
FROM rust:1.92.0-slim-bookworm AS builder
ARG TARGETARCH
ENV CARGO_TARGET_DIR=/app/target CARGO_PROFILE_RELEASE_STRIP=symbols
WORKDIR /app/server
RUN sed -i 's|http://deb.debian.org|https://mirrors.ustc.edu.cn|g' /etc/apt/sources.list.d/debian.sources \
    && apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev
COPY server/.cargo/ .cargo/
COPY server/Cargo.toml server/Cargo.lock ./
RUN --mount=type=cache,id=ranxin-cargo-registry-${TARGETARCH},target=/usr/local/cargo/registry,sharing=locked \
    mkdir src && touch src/lib.rs && printf 'fn main() {}\n' > src/main.rs && cargo fetch --locked
COPY auth-policy.toml /app/
COPY server/src/ src/
RUN --mount=type=cache,id=ranxin-cargo-registry-${TARGETARCH},target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,id=ranxin-target-skill-server-rust1.92-release-${TARGETARCH},target=/app/target,sharing=locked \
    cargo build --locked --release --bin ranxin-skill && cp /app/target/release/ranxin-skill /app/ranxin-skill

FROM debian:bookworm-slim
COPY --from=builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
RUN sed -i 's|http://deb.debian.org|https://mirrors.ustc.edu.cn|g' /etc/apt/sources.list.d/debian.sources \
    && apt-get update && apt-get install -y --no-install-recommends ca-certificates curl openssh-client \
    && useradd -u 10001 -M -d /nonexistent -s /usr/sbin/nologin ranxin \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder /app/ranxin-skill .
USER 10001
EXPOSE 80
CMD ["./ranxin-skill"]
