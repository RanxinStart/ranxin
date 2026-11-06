-- ============================================================
-- ranxin-tools 结果图片标签
-- ============================================================
-- 职责：标签独立维护（prompt_tags），通过 prompt_item_image_tags
--       把标签贴到具体图片（当前仅输出图使用）。
-- 说明：幂等且非破坏性；删除标签或图片时关联自动级联清理。
-- ============================================================

CREATE TABLE IF NOT EXISTS prompt_tags (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(50) NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS prompt_item_image_tags (
    image_id    UUID NOT NULL REFERENCES prompt_item_images(id) ON DELETE CASCADE,
    tag_id      UUID NOT NULL REFERENCES prompt_tags(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (image_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_prompt_item_image_tags_tag
    ON prompt_item_image_tags(tag_id);
