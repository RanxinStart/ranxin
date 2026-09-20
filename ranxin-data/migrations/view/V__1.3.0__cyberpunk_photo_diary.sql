-- ============================================================
-- ranxin-view V1.3.0 — Cyberpunk 照片日记化
-- ============================================================
-- 背景：/gallery/cyberpunk 升级为「照片日记」——每条记录除画面外
--       携带日记文案（复用 description 作为正文），点击打开时展示
--       画面 + 日期 + 文案。
-- 设计要点：
--   * diary_date 与 created_at 解耦：日记可指定「写作/拍摄日期」，
--     MCP 自动写日记时可回填任意日期；NULL 时前端回退 created_at；
--   * 日记正文沿用 description（TEXT，无需新列）。
-- ============================================================

ALTER TABLE cyberpunk_photos ADD COLUMN IF NOT EXISTS diary_date DATE;
