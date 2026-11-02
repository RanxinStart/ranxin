-- Replay-safe additions. Existing client keys remain explicitly legacy; no grants are inferred.
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS policy_mode VARCHAR(16) NOT NULL DEFAULT 'legacy';
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS grants JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS subject_user_id INTEGER REFERENCES users(id);
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 1;
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS rotated_from BIGINT REFERENCES api_keys(id);

ALTER TABLE mcp_services ADD COLUMN IF NOT EXISTS sync_key_id BIGINT REFERENCES api_keys(id);
ALTER TABLE mcp_services ADD COLUMN IF NOT EXISTS protocol_version VARCHAR(32);
ALTER TABLE mcp_services ADD COLUMN IF NOT EXISTS sync_error VARCHAR(64);
ALTER TABLE mcp_services ADD COLUMN IF NOT EXISTS last_sync_attempt_at TIMESTAMPTZ;
ALTER TABLE mcp_services ADD COLUMN IF NOT EXISTS sync_interval_seconds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mcp_tools ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE mcp_tools ADD COLUMN IF NOT EXISTS schema_hash VARCHAR(64) NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS mcp_profiles (
    id BIGSERIAL PRIMARY KEY,
    slug VARCHAR(48) NOT NULL UNIQUE,
    name VARCHAR(128) NOT NULL,
    description VARCHAR(2000) NOT NULL DEFAULT '',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS mcp_profile_tools (
    profile_id BIGINT NOT NULL REFERENCES mcp_profiles(id) ON DELETE CASCADE,
    tool_id BIGINT NOT NULL REFERENCES mcp_tools(id) ON DELETE CASCADE,
    PRIMARY KEY(profile_id, tool_id)
);
CREATE TABLE IF NOT EXISTS mcp_sync_jobs (
    id UUID PRIMARY KEY,
    service_id BIGINT NOT NULL REFERENCES mcp_services(id) ON DELETE CASCADE,
    requested_revision TIMESTAMPTZ NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    lease_hash VARCHAR(64),
    lease_expires_at TIMESTAMPTZ,
    error_code VARCHAR(64),
    requested_by INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mcp_active_sync ON mcp_sync_jobs(service_id)
    WHERE status IN ('pending','running');
CREATE TABLE IF NOT EXISTS mcp_delegations (
    token_hash VARCHAR(64) PRIMARY KEY,
    purpose VARCHAR(16) NOT NULL,
    service_id BIGINT REFERENCES mcp_services(id) ON DELETE CASCADE,
    profile_id BIGINT REFERENCES mcp_profiles(id) ON DELETE CASCADE,
    source_key_id BIGINT REFERENCES api_keys(id),
    source_key_revision BIGINT,
    source_oauth_hash VARCHAR(64),
    resource TEXT NOT NULL,
    target VARCHAR(64) NOT NULL DEFAULT '',
    subject_user_id INTEGER REFERENCES users(id),
    subject_name TEXT NOT NULL,
    client_id TEXT NOT NULL,
    tool_name VARCHAR(128) NOT NULL DEFAULT '',
    scopes TEXT[] NOT NULL DEFAULT '{}',
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mcp_delegations_expiry ON mcp_delegations(expires_at);
CREATE TABLE IF NOT EXISTS mcp_calls (
    id UUID PRIMARY KEY,
    profile_id BIGINT REFERENCES mcp_profiles(id) ON DELETE SET NULL,
    service_id BIGINT REFERENCES mcp_services(id) ON DELETE SET NULL,
    tool_name VARCHAR(200) NOT NULL,
    subject_name TEXT NOT NULL,
    client_id TEXT NOT NULL,
    actor VARCHAR(64) NOT NULL DEFAULT 'ranxin-mcp-runtime',
    authorization_status VARCHAR(16) NOT NULL,
    execution_status VARCHAR(16) NOT NULL,
    duration_ms BIGINT NOT NULL DEFAULT 0,
    error_code VARCHAR(64),
    completion_hash VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_mcp_calls_created ON mcp_calls(created_at DESC);

-- One authorization identity maps to one registered service; path aliases share that registration.
CREATE UNIQUE INDEX IF NOT EXISTS uq_mcp_service_resource_target ON mcp_services(resource,target);
