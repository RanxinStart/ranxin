-- ============================================================
-- ranxin-tools 备忘录
-- ============================================================
-- 职责：长期存储桌面「备忘录」应用的条目，刷新/重开后仍可读取。
--
-- 设计：
--   1. title 可为空，界面按「无标题」展示
--   2. content 必填，由后端校验非空
--   3. 按 created_at 倒序，最新条目在前
--   4. 不绑定 user_id（ranxin-tools 为公开应用，无按用户隔离）
-- ============================================================

CREATE TABLE IF NOT EXISTS memos (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title       TEXT NOT NULL DEFAULT '',
    content     TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_memos_created_at ON memos(created_at DESC);
