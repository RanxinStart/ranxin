-- ============================================================
-- ranxin-tools 公共图片上传注册表
-- ============================================================
-- 职责：建立全局 uploaded_images 注册表，作为图片上传去重层。
--       所有模块的图片上传统一走 /api/uploads/image 接口，
--       由本表判定 content_hash 是否已存在，实现跨模块去重。
--
-- 设计：
--   1. content_hash 为唯一键——同一内容只存一份 COS 对象
--   2. cos_key 格式 {app}/{tool}/{hash}.webp，确定性命名
--   3. 记录在上传成功后由 /api/uploads/confirm 写入
--   4. 模块自有的图片表（如 prompt_item_images）仍保留
--      content_hash 字段用于自身查询，但去重决策由本层负责
-- ============================================================

CREATE TABLE IF NOT EXISTS uploaded_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    content_hash VARCHAR(64) UNIQUE NOT NULL,
    cos_key VARCHAR(512) NOT NULL,
    cos_url VARCHAR(1024) NOT NULL,
    content_type VARCHAR(100),
    size_bytes BIGINT,
    app VARCHAR(100) NOT NULL,
    tool VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_uploaded_images_hash ON uploaded_images(content_hash);
