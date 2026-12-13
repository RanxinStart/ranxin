-- ============================================================
-- ranxin-view 文档版本快照 + 操作日志 + 软删除
-- ============================================================

-- 软删除列（docs 表新增，替代物理删除）
ALTER TABLE docs ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

-- 文档内容快照表（每次更新/删除/回滚前保存完整快照）
CREATE TABLE IF NOT EXISTS doc_versions (
    id          BIGSERIAL PRIMARY KEY,
    doc_slug    TEXT NOT NULL,
    version     INTEGER NOT NULL,
    title       TEXT NOT NULL,
    category    TEXT NOT NULL,
    summary     TEXT NOT NULL DEFAULT '',
    tags        JSONB NOT NULL DEFAULT '[]'::jsonb,
    status      TEXT NOT NULL DEFAULT 'draft',
    content     TEXT NOT NULL DEFAULT '',
    actor       TEXT NOT NULL DEFAULT 'system',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (doc_slug, version)
);
CREATE INDEX IF NOT EXISTS idx_doc_versions_doc_slug ON doc_versions (doc_slug, version DESC);

-- 操作日志表（留痕）
CREATE TABLE IF NOT EXISTS doc_audit_logs (
    id          BIGSERIAL PRIMARY KEY,
    doc_slug    TEXT NOT NULL,
    doc_title   TEXT NOT NULL DEFAULT '',
    action      TEXT NOT NULL,
    actor       TEXT NOT NULL DEFAULT 'system',
    version     INTEGER,
    description TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_doc_audit_logs_slug ON doc_audit_logs (doc_slug, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_doc_audit_logs_created ON doc_audit_logs (created_at DESC);