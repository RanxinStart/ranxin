-- ============================================================
-- ranxin-control 1.0.3：为 lifecycle_events 添加 updated_at 列
-- ============================================================
-- 用途：记录事件完成时间，用于计算操作用时
-- ============================================================

\c db_ranxin_control;

ALTER TABLE lifecycle_events
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- 回填已有数据：updated_at 默认等于 created_at
UPDATE lifecycle_events SET updated_at = created_at WHERE updated_at IS NULL;
