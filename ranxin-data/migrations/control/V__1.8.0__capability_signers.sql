-- 能力接口的签名者目录。
-- principal 对应 allowed_signers 的第一列，public_key 用于验证 OpenSSH 签名。
-- user_id 决定该签名者调用能力时的身份与审计归属。

CREATE TABLE IF NOT EXISTS capability_signers (
    id              SERIAL PRIMARY KEY,
    principal       VARCHAR(64)  NOT NULL,
    public_key      TEXT         NOT NULL,
    user_id         INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    enabled         BOOLEAN      NOT NULL DEFAULT TRUE,
    expires_at      TIMESTAMPTZ  NULL,
    last_used_at    TIMESTAMPTZ  NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_capability_signers_principal UNIQUE (principal),
    CONSTRAINT chk_capability_signers_principal CHECK (principal ~ '^[a-z0-9][a-z0-9_-]{0,63}$')
);

CREATE INDEX IF NOT EXISTS idx_capability_signers_active
    ON capability_signers (principal) WHERE enabled;

COMMENT ON TABLE capability_signers IS '能力接口签名者公钥目录，由 ranxin-skill 拉取用于验签';
