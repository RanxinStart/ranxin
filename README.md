# Ranxin Universe (关于我的一切)

这是整个“关于我的一切”微服务架构的**全局总网关 (Grand Gateway)** 项目。

## 架构说明
本仓库不包含具体的业务代码，只负责以下核心功能：
1. **统一入口代理**：作为所有子系统对外暴露的唯一出入口，通过 Nginx 将不同的二级域名分发到对应的内部子项目中。
2. **全局网络管家**：定义了 Docker 外部网络 `ranxin-network`，让各子项目在物理分离开发的前提下，能够顺畅地进行内网通信。

## 目录结构
```text
.
├── docker-compose.yml       # 全局管家，定义了网络结构和网关容器
└── nginx-gateway            # Nginx 配置目录
    ├── Dockerfile
    └── conf.d               # 所有二级域名的反向代理规则
        ├── blog.ranxin.cc.conf
        ├── memory.ranxin.cc.conf
        └── ... (新加的子项目域名配置放这里)
```

## 如何接入新的子项目？

假设你要开发一个新的子项目（例如后台管理 `admin`）：

1. **配置网关路由**：
   在本项目 `nginx-gateway/conf.d/` 下新建一个 `admin.ranxin.cc.conf`，将流量 `proxy_pass` 指向新项目的容器名（如 `http://admin-nginx-1:80`）。
2. **子项目接入全局网络**：
   在新项目的 `docker-compose.yml` 底部加上以下配置，让其加入宇宙全局网络：
   ```yaml
   networks:
     default:
       name: ranxin-network
       external: true
   ```
3. **启动应用**：
   在当前网关项目执行 `docker compose up -d --build` 启动总网关，然后再去新项目的目录启动它即可。
