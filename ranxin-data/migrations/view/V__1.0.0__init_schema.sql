-- ============================================================
-- ranxin-view 专属库 (PostgreSQL: db_ranxin_view)
-- ============================================================
-- 引擎：PostgreSQL (由 ranxin-data postgres-data 实例托管)
-- 职责：博客文档（含正文 SSOT）、分类、看板娘后台账号
-- 历史：早期为 SQLite（db_ranxin_view.db），已迁移至 PG 由 ranxin-data 统一托管
-- 规范：落实 AGENTS.md [DATA] 红线 D1 —— DDL 集中管理、幂等迁移
-- ============================================================

-- 后台账号表
CREATE TABLE IF NOT EXISTS users (
    id            BIGSERIAL PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'admin',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 文档表（content 列持有 markdown 正文，DB 为 SSOT）
CREATE TABLE IF NOT EXISTS docs (
    id           BIGSERIAL PRIMARY KEY,
    slug         TEXT NOT NULL UNIQUE,
    title        TEXT NOT NULL,
    date         TEXT,
    tags         JSONB NOT NULL DEFAULT '[]'::jsonb,
    category     TEXT NOT NULL,
    cover        TEXT,
    summary      TEXT NOT NULL DEFAULT '',
    status       TEXT NOT NULL DEFAULT 'draft',
    file_path    TEXT NOT NULL,
    content      TEXT NOT NULL DEFAULT '',
    version      INTEGER NOT NULL DEFAULT 1,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 分类表
CREATE TABLE IF NOT EXISTS categories (
    id          BIGSERIAL PRIMARY KEY,
    slug        TEXT NOT NULL UNIQUE,
    title       TEXT NOT NULL,
    icon        TEXT DEFAULT '📁',
    description TEXT NOT NULL DEFAULT '',
    dir_path    TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 索引：加速列表查询与过滤
CREATE INDEX IF NOT EXISTS idx_docs_category ON docs (category);
CREATE INDEX IF NOT EXISTS idx_docs_status   ON docs (status);
CREATE INDEX IF NOT EXISTS idx_docs_date     ON docs (date DESC);

-- updated_at 自动更新触发器（PG 不会自动维护）
CREATE OR REPLACE FUNCTION trg_docs_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS docs_set_updated_at ON docs;
CREATE TRIGGER docs_set_updated_at
    BEFORE UPDATE ON docs
    FOR EACH ROW
    EXECUTE FUNCTION trg_docs_set_updated_at();
