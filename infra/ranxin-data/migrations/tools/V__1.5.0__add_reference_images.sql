-- ============================================================
-- ranxin-tools 参考图库
-- ============================================================
-- 职责：长期存储用户常用参考图片（角色设定、画风参考等），
--       跨 Prompt 复用。独立于 prompt_item_images，不绑定任何
--       业务实体，是用户级别的图片收藏库。
--
-- 设计：
--   1. content_hash 关联 uploaded_images 全局去重层，COS 对象
--      由该层统一管理，本表只记录业务引用关系
--   2. label 为可选标签，方便用户在大量参考图中识别
--   3. 删除本表记录时不删 COS 对象（由 uploaded_images 统一管理）
-- ============================================================

CREATE TABLE IF NOT EXISTS reference_images (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cos_key         VARCHAR(512) NOT NULL,
    cos_url         VARCHAR(1024) NOT NULL,
    filename        VARCHAR(255),
    content_hash    VARCHAR(64),
    label           VARCHAR(100),
    sort_order      INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reference_images_hash ON reference_images(content_hash);
CREATE INDEX IF NOT EXISTS idx_reference_images_sort ON reference_images(sort_order, created_at);
