# ===== 构建阶段 =====
FROM oven/bun:1.4.4-slim AS builder

WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile

# 复制源码并构建
COPY . .
RUN bun --bun run build

# ===== 运行阶段 =====
FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
