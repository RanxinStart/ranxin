-- ============================================================
-- ranxin-agent-memory 专属库 (Postgres+pgvector: db_ranxin_memory)
-- ============================================================
-- 引擎：PostgreSQL 15 + pgvector 扩展
-- 职责：记忆存储、向量检索、API Key 管理、项目知识库
-- 抽离自：ranxin-agent-memory/server/src/core/database.py
-- 注意：vector(512) 维度由 embedder 模型决定，变更需同步重灌
-- ============================================================

-- 启用 pgvector 扩展
CREATE EXTENSION IF NOT EXISTS vector;

-- 记忆表
CREATE TABLE IF NOT EXISTS memories (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_name  VARCHAR(255) NOT NULL DEFAULT 'default',
    client_name   VARCHAR(255) NOT NULL DEFAULT '',
    api_key_label VARCHAR(255) NOT NULL DEFAULT '',
    content       TEXT NOT NULL,
    vector        vector(512),
    metadata      JSONB DEFAULT '{}',
    credibility   DOUBLE PRECISION DEFAULT 1.0,
    use_count     INTEGER DEFAULT 0,
    success_count INTEGER DEFAULT 0,
    fail_count    INTEGER DEFAULT 0,
    created_at    TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    memory_kind   VARCHAR(32) NOT NULL DEFAULT 'user_fact',
    project_id    UUID,
    source        VARCHAR(32) NOT NULL DEFAULT 'chat',
    summary       TEXT,
    content_hash  VARCHAR(64)
);

-- API Keys 表
CREATE TABLE IF NOT EXISTS api_keys (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key_prefix   VARCHAR(12) NOT NULL,
    key_hash     VARCHAR(64) NOT NULL,
    key_plain    VARCHAR(100),
    label        VARCHAR(255) DEFAULT '',
    last_used_at TIMESTAMP WITH TIME ZONE,
    revoked_at   TIMESTAMP WITH TIME ZONE,
    created_at   TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 项目表
CREATE TABLE IF NOT EXISTS projects (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(255) NOT NULL,
    description TEXT DEFAULT '',
    config      JSONB DEFAULT '{}',
    created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 索引
CREATE INDEX IF NOT EXISTS projects_name_idx ON projects (name);
CREATE INDEX IF NOT EXISTS memories_vector_idx ON memories USING ivfflat (vector vector_cosine_ops);
CREATE INDEX IF NOT EXISTS memories_created_at_idx ON memories (created_at DESC);
CREATE INDEX IF NOT EXISTS memories_kind_project_idx ON memories (memory_kind, project_id);
CREATE INDEX IF NOT EXISTS memories_user_kind_idx ON memories (project_name, memory_kind);
CREATE INDEX IF NOT EXISTS memories_content_hash_idx ON memories (content_hash);
CREATE INDEX IF NOT EXISTS memories_project_name_idx ON memories (project_name);
