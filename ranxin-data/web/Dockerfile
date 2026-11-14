# syntax=docker/dockerfile:1.7
# ===== 构建阶段 =====
FROM oven/bun:1.4.4-slim AS builder
ARG TARGETARCH
ENV BUN_INSTALL_CACHE_DIR=/var/cache/bun

WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
RUN --mount=type=cache,id=ranxin-bun-1.4.4-${TARGETARCH},target=/var/cache/bun,sharing=locked bun install --frozen-lockfile

# 复制源码并构建
COPY . .
RUN bun --bun run build

# ===== 运行阶段 =====
FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
