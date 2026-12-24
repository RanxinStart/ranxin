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

# 复制源码并构建
COPY infra/ranxin-data/web/ infra/ranxin-data/web/
WORKDIR /repo/infra/ranxin-data/web
RUN bun --bun run build

# ===== 运行阶段 =====
FROM nginx:alpine

COPY infra/ranxin-data/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /repo/infra/ranxin-data/web/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
