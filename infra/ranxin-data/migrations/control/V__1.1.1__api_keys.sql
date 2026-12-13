-- ============================================================
-- ranxin-control 统一 API Key 管理
-- ============================================================

CREATE TABLE IF NOT EXISTS api_keys (
    id          BIGSERIAL PRIMARY KEY,
    key_hash    TEXT NOT NULL,
    key_prefix  TEXT NOT NULL,
    client_name TEXT NOT NULL,
    is_revoked  BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by  BIGINT REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_api_keys_client_name ON api_keys (client_name);