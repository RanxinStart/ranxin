# syntax=docker/dockerfile:1.7
# ===== 构建阶段 =====
FROM oven/bun:1.4.4-slim AS builder
ARG TARGETARCH
ENV BUN_INSTALL_CACHE_DIR=/var/cache/bun

WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
RUN --mount=type=cache,id=ranxin-bun-1.4.4-${TARGETARCH},target=/var/cache/bun,sharing=locked bun install --frozen-lockfile

COPY . .
RUN bun --bun run check && bun --bun run build

# ===== 运行阶段 =====
FROM nginx:alpine

COPY --from=builder /app/dist /usr/share/nginx/html
# 构建机 umask 可能使静态资源为 600，nginx worker 非 root 无法读取，显式放开读权限
RUN chmod -R a+rX /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
