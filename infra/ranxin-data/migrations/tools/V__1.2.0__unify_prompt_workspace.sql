-- ============================================================
-- ranxin-tools 统一 Prompt 工作区
-- ============================================================
-- 职责：将 prompt_versions / generation_runs 两套模块统一为
--       prompt_items 自引用模型 + prompt_item_images 统一图片表。
-- 旧 scenes / scene_results / scene_images 表保持不动。
--
-- 注意：遵循数据库迁移规范，不直接 DROP 旧表。
--       旧表保留为孤儿表，由 DBA 确认无引用后手动下架。
--       业务代码已不再访问旧表，不会有数据写入。
-- ============================================================

-- 给 prompt_items 增加自引用和备注
ALTER TABLE prompt_items ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES prompt_items(id) ON DELETE CASCADE;
ALTER TABLE prompt_items ADD COLUMN IF NOT EXISTS notes TEXT;

-- 创建统一图片表
CREATE TABLE IF NOT EXISTS prompt_item_images (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prompt_item_id  UUID NOT NULL REFERENCES prompt_items(id) ON DELETE CASCADE,
    cos_key         VARCHAR(500) NOT NULL,
    cos_url         VARCHAR(1000) NOT NULL,
    filename        VARCHAR(255),
    image_type      VARCHAR(20) NOT NULL DEFAULT 'output' CHECK (image_type IN ('input', 'output')),
    sort_order      INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prompt_items_parent ON prompt_items(parent_id);
CREATE INDEX IF NOT EXISTS idx_prompt_item_images_item ON prompt_item_images(prompt_item_id);
