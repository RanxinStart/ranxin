FROM rust:1.88-bookworm AS builder
RUN sed -i 's/deb.debian.org/mirrors.tuna.tsinghua.edu.cn/g' /etc/apt/sources.list.d/debian.sources
WORKDIR /app
COPY . .
RUN CARGO_BUILD_JOBS=1 cargo build --release --locked
FROM debian:bookworm-slim
RUN sed -i 's/deb.debian.org/mirrors.tuna.tsinghua.edu.cn/g' /etc/apt/sources.list.d/debian.sources && apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/* && useradd -u 10001 -M runtime
COPY --from=builder /app/target/release/ranxin-mcp-runtime /usr/local/bin/ranxin-mcp-runtime
USER 10001:10001
EXPOSE 80
ENTRYPOINT ["ranxin-mcp-runtime"]
