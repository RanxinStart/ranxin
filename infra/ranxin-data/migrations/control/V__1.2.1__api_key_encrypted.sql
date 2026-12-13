-- ============================================================
-- ranxin-control V1.2.1 — API Key 可回显（可逆加密存储）
-- ============================================================
-- 背景：明文 Key 仅在创建时展示一次，管理端登录后仍不可查，
--       丢失只能吊销重建。改为 AES-256-GCM 可逆加密存储明文
--       （密钥 CONTROL_AES_KEY，离线持有，不入库不入 git），
--       super_admin 可在管理端回显完整 Key。
-- 兼容：存量 Key 的 key_encrypted 为 NULL（bcrypt 哈希无法还原），
--       回显接口对其返回错误提示；verify 双路径兼容（见 service）。
-- ============================================================

ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS key_encrypted TEXT;
