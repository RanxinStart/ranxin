-- ============================================================
-- ranxin-control 1.0.2：为生命周期动作枚举添加 build 值
-- ============================================================
-- 用途：支持项目级别的 docker compose build 独立操作
-- ============================================================

\c db_ranxin_control;

-- 为已存在的 lifecycleaction 枚举追加 build 值
-- PostgreSQL ALTER TYPE ADD VALUE 无法在事务中回滚，但在当前控制台下可正常执行
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_enum
        WHERE enumtypid = 'lifecycleaction'::regtype
          AND enumlabel = 'build'
    ) THEN
        ALTER TYPE lifecycleaction ADD VALUE 'build';
    END IF;
END $$;
