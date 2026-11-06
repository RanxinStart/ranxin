-- ============================================================
-- ranxin-tools 场景参数分类
-- ============================================================
-- 职责：为顶层 prompt_items 增加生成类型分类，用于主界面按
--       「文生图 / 图生图 / 视频 / GIF」强分类 Tabs 平铺结果。
-- 说明：结果（parent_id 非空的子项）不单独维护分类，始终归属父级
--       场景的分类；存量数据统一落入 text2image（文生图）。
-- ============================================================

ALTER TABLE prompt_items ADD COLUMN IF NOT EXISTS category VARCHAR(20) NOT NULL DEFAULT 'text2image';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'prompt_items_category_check'
    ) THEN
        ALTER TABLE prompt_items
            ADD CONSTRAINT prompt_items_category_check
            CHECK (category IN ('text2image', 'image2image', 'video', 'gif'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_prompt_items_category
    ON prompt_items(category)
    WHERE parent_id IS NULL;
