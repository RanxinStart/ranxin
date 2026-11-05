-- ============================================================
-- ranxin-tools ConfigHub v0.2
-- ============================================================
-- 职责：以“完整配置文件 + 不可变版本 + 结构字段输出 + token 访问”模型
--       取代 v0.1 的 Snippet / Profile / Layout 模型。
--
-- 设计：
--   1. 旧 v0.1 表已获授权直接删除；本脚本按依赖顺序先删子表再删父表。
--   2. 新表使用 CREATE IF NOT EXISTS，并在每次 DB-Admin 启动重放时保持数据。
--   3. head/active 通过复合外键确保只能指向同一 config 的 revision。
--   4. token 同时保存 SHA-256 哈希（查找索引）与 AES-GCM 密文（管理端复制）。
-- ============================================================

DROP TABLE IF EXISTS cfg_token;
DROP TABLE IF EXISTS cfg_snippet_version;
DROP TABLE IF EXISTS cfg_snippet;
DROP TABLE IF EXISTS cfg_profile_version;
DROP TABLE IF EXISTS cfg_profile;

CREATE TABLE IF NOT EXISTS cfg_config (
    id                 BIGSERIAL PRIMARY KEY,
    name               TEXT NOT NULL,
    extension          TEXT NOT NULL CHECK (extension IN ('yaml', 'yml', 'json')),
    head_revision_id   BIGINT,
    active_revision_id BIGINT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (name, extension)
);

CREATE TABLE IF NOT EXISTS cfg_config_revision (
    id          BIGSERIAL PRIMARY KEY,
    config_id   BIGINT NOT NULL REFERENCES cfg_config(id) ON DELETE CASCADE,
    revision_no INTEGER NOT NULL,
    content     TEXT NOT NULL,
    is_valid    BOOLEAN NOT NULL,
    issues      JSONB NOT NULL DEFAULT '[]',
    note        TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (config_id, revision_no),
    UNIQUE (config_id, id)
);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_cfg_head_revision') THEN
        ALTER TABLE cfg_config
            ADD CONSTRAINT fk_cfg_head_revision
            FOREIGN KEY (id, head_revision_id)
            REFERENCES cfg_config_revision(config_id, id)
            DEFERRABLE INITIALLY DEFERRED;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_cfg_active_revision') THEN
        ALTER TABLE cfg_config
            ADD CONSTRAINT fk_cfg_active_revision
            FOREIGN KEY (id, active_revision_id)
            REFERENCES cfg_config_revision(config_id, id)
            DEFERRABLE INITIALLY DEFERRED;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS cfg_output (
    id          BIGSERIAL PRIMARY KEY,
    config_id   BIGINT NOT NULL REFERENCES cfg_config(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    pointer     TEXT,
    include_key BOOLEAN NOT NULL DEFAULT FALSE,
    enabled     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (config_id, name)
);

CREATE TABLE IF NOT EXISTS cfg_output_token (
    id               BIGSERIAL PRIMARY KEY,
    output_id        BIGINT NOT NULL REFERENCES cfg_output(id) ON DELETE CASCADE,
    token_hash       BYTEA NOT NULL UNIQUE,
    token_ciphertext BYTEA NOT NULL,
    label            TEXT NOT NULL DEFAULT '',
    expires_at       TIMESTAMPTZ,
    revoked_at       TIMESTAMPTZ,
    last_used_at     TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cfg_revision_history
    ON cfg_config_revision(config_id, revision_no DESC);
CREATE INDEX IF NOT EXISTS idx_cfg_output_config
    ON cfg_output(config_id);
CREATE INDEX IF NOT EXISTS idx_cfg_token_output
    ON cfg_output_token(output_id);
