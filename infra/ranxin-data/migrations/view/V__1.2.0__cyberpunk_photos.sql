-- ============================================================
-- ranxin-view V1.2.0 — Cyberpunk 画廊照片表
-- ============================================================
-- 背景：/gallery/cyberpunk 从静态照片（web/public/assets/photos/ 硬编码）
--       改造为动态接口 + 腾讯云 COS 对象存储。
-- 设计要点：
--   * cos_key 为 SSOT（唯一约束），cos_url 由服务端推导冗余存储（展示用）；
--   * source / uploaded_by 为后续 MCP 自动处理预留（manual | mcp）；
--   * status 支持软删（deleted），COS 对象保留不删除；
--   * 排序 sort_order 由管理端手工维护，画廊按 (status, sort_order, id) 读取。
-- ============================================================

CREATE TABLE IF NOT EXISTS cyberpunk_photos (
    id          BIGSERIAL PRIMARY KEY,
    cos_key     TEXT NOT NULL UNIQUE,
    cos_url     TEXT NOT NULL,
    filename    TEXT NOT NULL,
    title       TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    width       INTEGER NOT NULL DEFAULT 0,
    height      INTEGER NOT NULL DEFAULT 0,
    size_bytes  BIGINT NOT NULL DEFAULT 0,
    mime_type   TEXT NOT NULL DEFAULT 'image/jpeg',
    sort_order  INTEGER NOT NULL DEFAULT 0,
    status      TEXT NOT NULL DEFAULT 'active',
    source      TEXT NOT NULL DEFAULT 'manual',
    uploaded_by TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 画廊列表读取路径：按状态过滤 + 手工排序
CREATE INDEX IF NOT EXISTS idx_cyberpunk_photos_listing
    ON cyberpunk_photos (status, sort_order, id);

-- updated_at 自动更新触发器（PG 不会自动维护）
CREATE OR REPLACE FUNCTION trg_cyberpunk_photos_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS cyberpunk_photos_set_updated_at ON cyberpunk_photos;
CREATE TRIGGER cyberpunk_photos_set_updated_at
    BEFORE UPDATE ON cyberpunk_photos
    FOR EACH ROW
    EXECUTE FUNCTION trg_cyberpunk_photos_set_updated_at();
