-- ============================================================
-- ranxin-control V1.2.0 — API Key 使用留痕
-- ============================================================
-- 背景：API Key 被 verify 校验成功时记录使用情况，便于管理端
--       识别休眠 Key 与调用来源。
-- 说明：client_name 即「机器/客户端」标识（创建时绑定，已有列）；
--       last_used_ip 为调用链透传的客户端 IP（可能为内网容器 IP，
--       取 X-Forwarded-For 首个地址，尽力而为）。
-- ============================================================

ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS last_used_ip TEXT;
