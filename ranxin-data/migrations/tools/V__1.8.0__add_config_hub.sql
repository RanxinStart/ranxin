-- ============================================================
-- ranxin-tools ConfigHub 配置管理器
-- ============================================================
-- 职责：集中管理可复用配置片段（Snippet）与配置（Profile），
--       保存片段/配置版本，并通过 token 公开输出渲染结果。
--
-- 设计：
--   1. 全部表以 cfg_ 前缀命名，避免与工具库现有表冲突。
--   2. 片段按 kind 分类（ruleset | dns | groups | raw），名称唯一用于引用。
--   3. 配置 layout 为 JSONB，保存组装结构与顺序；variables 为 JSONB。
--   4. token 只存 SHA-256 哈希；明文由服务端密钥确定性派生，渲染时可重算，
--      不落库（避免明文凭证入库）。
--   5. 所有语句幂等，DB-Admin 每次启动重放不破坏已有数据。
-- ============================================================

CREATE TABLE IF NOT EXISTS cfg_snippet (
    id          BIGSERIAL PRIMARY KEY,
    kind        VARCHAR(32) NOT NULL,
    name        VARCHAR(128) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    content     TEXT NOT NULL,
    tags        TEXT[] NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT cfg_snippet_kind_check CHECK (kind IN ('ruleset', 'dns', 'groups', 'raw'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cfg_snippet_name ON cfg_snippet(name);
CREATE INDEX IF NOT EXISTS idx_cfg_snippet_kind ON cfg_snippet(kind);

CREATE TABLE IF NOT EXISTS cfg_snippet_version (
    id          BIGSERIAL PRIMARY KEY,
    snippet_id  BIGINT NOT NULL REFERENCES cfg_snippet(id) ON DELETE CASCADE,
    content     TEXT NOT NULL,
    note        TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cfg_snippet_ver_snippet
    ON cfg_snippet_version(snippet_id, created_at DESC);

CREATE TABLE IF NOT EXISTS cfg_profile (
    id          BIGSERIAL PRIMARY KEY,
    name        VARCHAR(128) NOT NULL,
    format      VARCHAR(32) NOT NULL,
    layout      JSONB NOT NULL,
    variables   JSONB NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT cfg_profile_format_check CHECK (format IN ('clash'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cfg_profile_name ON cfg_profile(name);

CREATE TABLE IF NOT EXISTS cfg_profile_version (
    id          BIGSERIAL PRIMARY KEY,
    profile_id  BIGINT NOT NULL REFERENCES cfg_profile(id) ON DELETE CASCADE,
    layout      JSONB NOT NULL,
    rendered    TEXT NOT NULL,
    note        TEXT NOT NULL DEFAULT '',
    published   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cfg_profile_ver_profile
    ON cfg_profile_version(profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cfg_profile_ver_published
    ON cfg_profile_version(profile_id, published, created_at DESC);

CREATE TABLE IF NOT EXISTS cfg_token (
    id           BIGSERIAL PRIMARY KEY,
    token_hash   BYTEA NOT NULL UNIQUE,
    scope_type   VARCHAR(32) NOT NULL,
    scope_id     BIGINT NOT NULL,
    nonce        BIGINT NOT NULL DEFAULT 0,
    label        TEXT NOT NULL DEFAULT '',
    expires_at   TIMESTAMPTZ,
    revoked      BOOLEAN NOT NULL DEFAULT FALSE,
    last_used_at TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT cfg_token_scope_check CHECK (scope_type IN ('profile', 'snippet'))
);

CREATE INDEX IF NOT EXISTS idx_cfg_token_scope ON cfg_token(scope_type, scope_id);
