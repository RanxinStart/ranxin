-- ============================================================
-- ranxin-control 1.0.1：为 Rust sqlx::Type 枚举创建 PostgreSQL 类型
-- ============================================================
-- 注意：Rust 端使用 #[derive(sqlx::Type)] 派生枚举，默认映射为 lowercase
--       的 PostgreSQL 自定义类型名与变体名，因此需要在数据库侧创建对应
--       的 ENUM 类型。
-- ============================================================

\c db_ranxin_control;

-- ------------------------------------------------------------
-- 创建业务枚举类型（幂等）
-- ------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'projectstatus') THEN
        CREATE TYPE projectstatus AS ENUM ('draft', 'registered', 'online', 'offline', 'deprecated');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'lifecycleaction') THEN
        CREATE TYPE lifecycleaction AS ENUM ('start', 'stop', 'restart', 'healthcheck', 'build');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'lifecyclestatus') THEN
        CREATE TYPE lifecyclestatus AS ENUM ('pending', 'success', 'failed');
    END IF;
END $$;

-- ------------------------------------------------------------
-- 将 VARCHAR 状态列升级为 ENUM 类型
-- 同时移除原 CHECK 约束，由 ENUM 本身保证取值范围
-- 注意：列上存在字符串默认值，ALTER TYPE 前需先 DROP DEFAULT，
--       转换完成后再以枚举字面量重新设置默认值。
-- ------------------------------------------------------------
ALTER TABLE projects DROP CONSTRAINT IF EXISTS chk_projects_status;
ALTER TABLE projects ALTER COLUMN status DROP DEFAULT;
ALTER TABLE projects ALTER COLUMN status TYPE projectstatus USING status::projectstatus;
ALTER TABLE projects ALTER COLUMN status SET DEFAULT 'registered'::projectstatus;

ALTER TABLE lifecycle_events DROP CONSTRAINT IF EXISTS chk_lifecycle_action;
ALTER TABLE lifecycle_events ALTER COLUMN action TYPE lifecycleaction USING action::lifecycleaction;
ALTER TABLE lifecycle_events DROP CONSTRAINT IF EXISTS chk_lifecycle_status;
ALTER TABLE lifecycle_events ALTER COLUMN status DROP DEFAULT;
ALTER TABLE lifecycle_events ALTER COLUMN status TYPE lifecyclestatus USING status::lifecyclestatus;
ALTER TABLE lifecycle_events ALTER COLUMN status SET DEFAULT 'pending'::lifecyclestatus;
