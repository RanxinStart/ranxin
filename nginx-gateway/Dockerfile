FROM nginx:alpine

# 移除默认配置
RUN rm /etc/nginx/conf.d/default.conf

# 创建 Control App 生成配置的挂载目录
RUN mkdir -p /etc/nginx/conf.d/generated

# 复制我们自定义的所有子域名代理规则
COPY conf.d/ /etc/nginx/conf.d/
