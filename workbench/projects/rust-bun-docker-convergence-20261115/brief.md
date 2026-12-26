# Rust + Bun 双栈收敛与 Docker 构建验证

## 需求

将个人项目的业务工具链收敛为 Rust + Bun，保留服务边界及数据；优化 Docker 共享下载、独立编译缓存、国内依赖源与运行镜像体积，并在 WSL 中验证。

## 当前方向

- Node/npm 工程入口迁至 Bun；唯一 Python 记忆后端迁至 Rust。迁移提交为 `7ccbabc`。
- Docker 优化使用官方基础层，不新增业务镜像间构建依赖。普通 Rust 服务使用 Bookworm，memory 因 ONNX ABI 使用配对 Trixie；首个 HTTPS apt 事务显式指定 CA bundle。
- 实测记录收于 [WSL构建测量汇总.json](attachments/WSL构建验证/WSL构建测量汇总.json)与 [WSL构建原始证据.json.gz](attachments/WSL构建验证/WSL构建原始证据.json.gz)；正式长期约束维护在仓库 Docker 标准和构建发布规则，排障根因维护在 lessons-learned。

## 验证与边界

- 5 个前端及 control-runtime、memory-server 已在 WSL 构建并重复测量；运行镜像的静态入口/动态库与构建工具隔离检查通过。
- 关闭测试进程代理变量、清空代理 build args，daemon 代理 unset；检测到 Fake-IP 网段，因此不能宣称整个网络路径没有透明路由。
- 真实模型推理、历史向量一致性、数据库行为、其他六个 Rust 镜像及跨架构构建未验证。
- Docker 优化尚未提交/推送/部署；不改动业务数据、模型卷或现有运行容器，不清理可复用构建缓存。

## 存储与备份

brief 与 manifest 可进 Git；attachments 默认被忽略，当前仅本机收录，未配置异地备份。附件登记校验通过不等于已验证恢复。

## 快速入口

在概览打开「WSL 构建测量汇总」可直接预览 JSON。需要复核历史结果时再取 gzip 原始证据，或阅读 [SKILL.md](attachments/复核说明/docker-native-cache-validation/SKILL.md)；技能入口名保留，不把它加载到运行时，也不复跑容器构建。
