-- ============================================================
-- DB-Admin 导入任务持久化表
-- ============================================================

CREATE TABLE IF NOT EXISTS admin_import_jobs (
    id             BIGSERIAL PRIMARY KEY,
    operator       VARCHAR(50)  NOT NULL,
    target_project VARCHAR(50)  NOT NULL,
    target_db      VARCHAR(50)  NOT NULL,
    import_kind    VARCHAR(16)  NOT NULL,  -- sql / csv
    filename       VARCHAR(255) NOT NULL,
    status         VARCHAR(16)  NOT NULL DEFAULT 'running',  -- running / success / failed
    affected_rows  BIGINT       NOT NULL DEFAULT 0,
    error_log      TEXT,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    completed_at   TIMESTAMPTZ,
    CONSTRAINT admin_import_jobs_status_chk CHECK (status IN ('running', 'success', 'failed')),
    CONSTRAINT admin_import_jobs_kind_chk CHECK (import_kind IN ('sql', 'csv'))
);

CREATE INDEX IF NOT EXISTS idx_admin_import_jobs_operator ON admin_import_jobs (operator, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_import_jobs_status ON admin_import_jobs (status);
