-- ============================================================
-- ranxin-tools Gilbert 图片混淆器
-- ============================================================
-- 职责：记录「Gilbert 曲线图片混淆」工具保存到 COS 的混淆结果图，
--       供前端展示已保存列表与点击查看。
--
-- 设计：
--   1. 文件名由服务端强校验：YYYY-MM-DD_HHMMSS-XXXX.png
--      （本地时间精确到秒 + 4 位随机字符，客户端生成、服务端校验）
--   2. 不走 uploaded_images 内容寻址去重层——混淆输出为高熵噪声，
--      每次保存都是新对象，hash 去重无意义；cos_key 全局唯一 +
--      ON CONFLICT upsert 保证网络重试幂等
--   3. size_bytes 以服务端 HEAD COS 的实际值为准（权威），非客户端申报
--   4. 删除记录时不删 COS 对象（与其他模块策略一致）
-- ============================================================

CREATE TABLE IF NOT EXISTS gilbert_images (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cos_key     VARCHAR(512) NOT NULL,
    cos_url     VARCHAR(1024) NOT NULL,
    filename    VARCHAR(255) NOT NULL,
    width       INT NOT NULL,
    height      INT NOT NULL,
    size_bytes  BIGINT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_gilbert_images_cos_key ON gilbert_images(cos_key);
CREATE INDEX IF NOT EXISTS idx_gilbert_images_created_at ON gilbert_images(created_at DESC);
