-- ============================================================
-- ranxin-control 初始 Schema
-- ============================================================
-- 职责：Control App 项目注册表、配置版本、生命周期事件、审计日志
-- 规范：脚本必须幂等，可被 DB-Admin 多次安全执行
-- ============================================================

-- 创建 control 业务库（幂等）
SELECT 'CREATE DATABASE db_ranxin_control'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'db_ranxin_control')\gexec

\c db_ranxin_control;

-- ------------------------------------------------------------
-- 项目注册表（Project Registry）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projects (
    id              SERIAL PRIMARY KEY,
    name            VARCHAR(64)  NOT NULL,
    display_name    VARCHAR(128) NOT NULL,
    domain          VARCHAR(255) NOT NULL,
    extra_domains   JSONB        NOT NULL DEFAULT '[]'::jsonb,
    entry_service   VARCHAR(128) NOT NULL,
    entry_port      INT          NOT NULL DEFAULT 80,
    health_path     VARCHAR(255) NOT NULL DEFAULT '/api/health',
    dependencies    JSONB        NOT NULL DEFAULT '[]'::jsonb,
    status          VARCHAR(32)  NOT NULL DEFAULT 'registered',
    compose_file_path VARCHAR(512) NOT NULL,
    description     TEXT,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_projects_name UNIQUE (name),
    CONSTRAINT uq_projects_domain UNIQUE (domain),
    CONSTRAINT chk_projects_status CHECK (status IN ('draft', 'registered', 'online', 'offline', 'deprecated'))
);

CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_name ON projects(name);

-- ------------------------------------------------------------
-- Gateway 配置版本（Config Version）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS config_versions (
    id              SERIAL PRIMARY KEY,
    project_id      INT          NULL REFERENCES projects(id) ON DELETE SET NULL,
    version_hash    VARCHAR(64)  NOT NULL,
    content         TEXT         NOT NULL,
    applied_at      TIMESTAMPTZ  NULL,
    applied_by      VARCHAR(128) NULL,
    is_active       BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_config_versions_project_id ON config_versions(project_id);
CREATE INDEX IF NOT EXISTS idx_config_versions_is_active ON config_versions(is_active);

-- ------------------------------------------------------------
-- 生命周期事件（Lifecycle Event）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lifecycle_events (
    id              SERIAL PRIMARY KEY,
    project_id      INT          NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    action          VARCHAR(32)  NOT NULL,
    status          VARCHAR(32)  NOT NULL DEFAULT 'pending',
    output          TEXT,
    triggered_by    VARCHAR(128) NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_lifecycle_action CHECK (action IN ('start', 'stop', 'restart', 'health_check', 'build')),
    CONSTRAINT chk_lifecycle_status CHECK (status IN ('pending', 'success', 'failed'))
);

CREATE INDEX IF NOT EXISTS idx_lifecycle_events_project_id ON lifecycle_events(project_id);
CREATE INDEX IF NOT EXISTS idx_lifecycle_events_created_at ON lifecycle_events(created_at);

-- ------------------------------------------------------------
-- 审计日志（Audit Log）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
    id              BIGSERIAL PRIMARY KEY,
    action          VARCHAR(64)  NOT NULL,
    target_type     VARCHAR(32)  NOT NULL,
    target_id       VARCHAR(64)  NOT NULL,
    before_state    JSONB        NULL,
    after_state     JSONB        NULL,
    operator        VARCHAR(128) NULL,
    ip_address      VARCHAR(64)  NULL,
    success         BOOLEAN      NOT NULL,
    error_message   TEXT,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_target ON audit_logs(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at);

-- ------------------------------------------------------------
-- 触发器：自动更新 updated_at
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_projects_updated_at ON projects;
CREATE TRIGGER trg_projects_updated_at
    BEFORE UPDATE ON projects
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();
