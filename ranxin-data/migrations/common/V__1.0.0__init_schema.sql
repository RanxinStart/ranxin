-- ============================================================
-- Ranxin 公共配置共享库 (db_ranxin_common)
-- ============================================================
-- 职责：存放跨项目共享的字典、配置、审计元数据
-- 命名规范：V__<版本号>__<描述>.sql  (由 golang-migrate 解析)
-- 注意：严禁在此库存放任何业务数据
-- ============================================================

-- 子系统注册表：记录生态内所有子系统的元信息
CREATE TABLE IF NOT EXISTS subsystems (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(64)  NOT NULL UNIQUE,
    domain      VARCHAR(255),
    description TEXT,
    status      VARCHAR(16)  NOT NULL DEFAULT 'active',
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 数据库实例注册表：记录各业务库的拓扑与连接信息（仅元数据，不含凭证）
CREATE TABLE IF NOT EXISTS database_instances (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subsystem_name  VARCHAR(64)  NOT NULL,
    db_name         VARCHAR(128) NOT NULL,
    db_kind         VARCHAR(16)  NOT NULL DEFAULT 'postgres',
    host            VARCHAR(255),
    port            INT,
    schema_version  VARCHAR(32)  NOT NULL DEFAULT '1.0.0',
    status          VARCHAR(16)  NOT NULL DEFAULT 'active',
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (subsystem_name, db_name)
);

-- 行为审计日志：记录所有数据变更操作（由 Data-API / Bytebase 触发）
CREATE TABLE IF NOT EXISTS audit_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor           VARCHAR(128) NOT NULL,
    subsystem_name  VARCHAR(64),
    db_name         VARCHAR(128),
    action          VARCHAR(32)  NOT NULL,
    object          TEXT,
    detail          JSONB,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_subsystem ON audit_logs (subsystem_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs (actor, created_at DESC);
