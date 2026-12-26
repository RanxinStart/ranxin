# syntax=docker/dockerfile:1.7
# ===== 构建阶段 =====
FROM oven/bun:1.4.4-slim AS builder
ARG TARGETARCH
ENV BUN_INSTALL_CACHE_DIR=/var/cache/bun

WORKDIR /repo

COPY package.json bun.lock bunfig.toml ./
COPY apps/ranxin-view/web/package.json apps/ranxin-view/web/package.json
COPY apps/ranxin-control/web/package.json apps/ranxin-control/web/package.json
COPY apps/ranxin-agent-memory/web/package.json apps/ranxin-agent-memory/web/package.json
COPY apps/ranxin-skill/web/package.json apps/ranxin-skill/web/package.json
COPY apps/ranxin-tools/web/package.json apps/ranxin-tools/web/package.json
COPY infra/ranxin-data/web/package.json infra/ranxin-data/web/package.json
COPY workbench/package.json workbench/package.json
RUN --mount=type=cache,id=ranxin-bun-1.4.4-${TARGETARCH},target=/var/cache/bun,sharing=locked bun install --frozen-lockfile

COPY apps/ranxin-tools/web/ apps/ranxin-tools/web/
WORKDIR /repo/apps/ranxin-tools/web
RUN bun --bun run check && bun --bun run build

# ===== 运行阶段 =====
FROM nginx:alpine

COPY --from=builder /repo/apps/ranxin-tools/web/dist /usr/share/nginx/html
# 构建机 umask 可能使静态资源为 600，nginx worker 非 root 无法读取，显式放开读权限
RUN chmod -R a+rX /usr/share/nginx/html
COPY apps/ranxin-tools/web/nginx.conf /etc/nginx/conf.d/default.conf
