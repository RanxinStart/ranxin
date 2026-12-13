-- ============================================================
-- ranxin-tools 图片内容去重
-- ============================================================
-- 职责：为 prompt_item_images 增加 content_hash 字段，
--       用于基于文件内容（SHA-256）的去重，避免同一张图片
--       被重复上传到 COS。
--
-- 设计：
--   1. content_hash 由前端计算 WebP blob 的 SHA-256 得出
--   2. 上传前后端先查 hash 是否已存在，存在则复用 cos_url
--   3. COS 路径改为 {app}/{tool}/{hash}.webp，不再用 id 层级
--   4. 不加 UNIQUE 约束——不同 prompt_item 可引用同一张图，
--      各自保有独立的 image 记录，只共享 COS 对象
-- ============================================================

ALTER TABLE prompt_item_images ADD COLUMN IF NOT EXISTS content_hash VARCHAR(64);

-- 普通索引用于快速查重（非唯一，因为多条记录可指向同一 COS 对象）
CREATE INDEX IF NOT EXISTS idx_prompt_item_images_hash ON prompt_item_images(content_hash);
