# ranxin-agent-memory

个人 AI 记忆服务。参考 mem0，大幅简化。

## 特性

- **本地嵌入**：fastembed (BAAI/bge-small-zh-v1.5)，无需外部 API

- **LLM 事实提取**：MiniMax M2.7，从对话中自动提取关键事实

- **向量搜索**：pgvector 语义搜索

- **MCP 支持**：SSE 端点，可接入 OpenClaw / Claude Code

- **Dashboard**：Vue 3 前端，管理记忆与项目知识库

- **统一密钥管理**：API Key 由 ranxin-control 统一签发/吊销，本服务通过 control `/api/api-keys/verify` 校验

## 架构

```
┌──────────┐     ┌──────────┐     ┌──────────┐
│  nginx   │────→│  server  │────→│ postgres │
│ :23506   │     │   :80    │     │  :5432   │
│          │     └──────────┘     └──────────┘
│          │     ┌──────────┐
│          │────→│   mcp    │
│          │     │   :80    │
│          │     └──────────┘
│          │     ┌──────────┐
│          │────→│   web    │
└──────────┘     │   :80    │
                 └──────────┘
```

## 快速开始

```bash
docker compose up -d
```

访问 <https://ranxin.cc:23506>

## 环境变量

环境变量通过 `docker-compose.yaml` 配置，主要包括：

- `POSTGRES_USER/PASSWORD/DB`: PostgreSQL 数据库配置

- `ADMIN_USER/PASS`: 管理员登录凭证

- `JWT_SECRET`: JWT 密钥

- `ANTHROPIC_API_KEY/BASE_URL`: MiniMax LLM 配置

- `MCP_ALLOWED_ORIGINS`: MCP 允许的 Origin 列表（默认 `https://memory.ranxin.cc`，多个用逗号分隔）

