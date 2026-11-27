-- 客户端自注册与认领：临时登记表，principal 由服务端生成。
-- DB-Admin 每次启动都会重放全部迁移，语句必须幂等。

CREATE TABLE IF NOT EXISTS signer_requests (
    id              SERIAL PRIMARY KEY,
    keyid           UUID         NOT NULL UNIQUE,
    principal       VARCHAR(128) NOT NULL UNIQUE,
    public_key      TEXT         NULL,
    ip_address      TEXT         NULL,
    user_agent      TEXT         NULL,
    device          JSONB        NULL,
    status          VARCHAR(16)  NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'claimed', 'expired')),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ  NOT NULL,
    claimed_at      TIMESTAMPTZ  NULL,
    claimed_by      INTEGER      NULL REFERENCES users(id) ON DELETE SET NULL,
    signer_id       INTEGER      NULL REFERENCES signers(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_signer_requests_pending
    ON signer_requests (expires_at) WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_signer_requests_ip
    ON signer_requests (ip_address, created_at);

ALTER TABLE signers
    ALTER COLUMN principal TYPE VARCHAR(128);

ALTER TABLE signers
    ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ NULL;

ALTER TABLE signers
    ADD COLUMN IF NOT EXISTS display_name VARCHAR(128) NULL;

-- principal 现在形如 signer-<uuid>@signers.ranxin.cc，允许点和 @。
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.signers'::regclass
          AND conname = 'chk_signers_principal'
    ) THEN
        ALTER TABLE public.signers DROP CONSTRAINT chk_signers_principal;
    END IF;
    ALTER TABLE public.signers
        ADD CONSTRAINT chk_signers_principal
        CHECK (principal ~ '^[a-z0-9][a-z0-9._@-]{0,127}$');
END
$$;

-- V__1.8.0 每次重放都会重建空的 capability_signers，这里清掉，
-- 保证库里只保留 signers 一种命名；仅在确认无数据时删除。
DO $$
BEGIN
    IF to_regclass('public.capability_signers') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.capability_signers) THEN
        DROP TABLE public.capability_signers;
    END IF;
END
$$;
