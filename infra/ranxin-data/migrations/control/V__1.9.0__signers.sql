-- 签名者目录更名：capability_signers → signers。
-- DB-Admin 每次启动都会重放全部迁移，所有语句必须幂等。

DO $$
BEGIN
    IF to_regclass('public.capability_signers') IS NOT NULL
       AND to_regclass('public.signers') IS NULL THEN
        ALTER TABLE public.capability_signers RENAME TO signers;
    END IF;
END
$$;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'signers' AND c.conname = 'uq_capability_signers_principal'
    ) THEN
        ALTER TABLE public.signers
            RENAME CONSTRAINT uq_capability_signers_principal TO uq_signers_principal;
    END IF;
    IF EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'signers' AND c.conname = 'chk_capability_signers_principal'
    ) THEN
        ALTER TABLE public.signers
            RENAME CONSTRAINT chk_capability_signers_principal TO chk_signers_principal;
    END IF;
    IF EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'signers' AND c.conname = 'capability_signers_pkey'
    ) THEN
        ALTER TABLE public.signers
            RENAME CONSTRAINT capability_signers_pkey TO signers_pkey;
    END IF;
    IF EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'signers' AND c.conname = 'capability_signers_user_id_fkey'
    ) THEN
        ALTER TABLE public.signers
            RENAME CONSTRAINT capability_signers_user_id_fkey TO signers_user_id_fkey;
    END IF;
END
$$;

DO $$
BEGIN
    IF to_regclass('public.idx_capability_signers_active') IS NOT NULL
       AND to_regclass('public.idx_signers_active') IS NULL THEN
        ALTER INDEX public.idx_capability_signers_active RENAME TO idx_signers_active;
    END IF;
END
$$;

DO $$
BEGIN
    IF to_regclass('public.signers') IS NOT NULL THEN
        COMMENT ON TABLE public.signers IS 'Agent 接口签名者公钥目录，由 ranxin-skill 与 ranxin-view 拉取用于验签';
    END IF;
END
$$;
