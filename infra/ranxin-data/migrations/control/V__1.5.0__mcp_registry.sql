-- MCP control-plane metadata only. No environment-specific seed data or credentials.
-- Replay-safe: existing registrations and snapshots are never overwritten on restart.
CREATE TABLE IF NOT EXISTS mcp_services (
    id BIGSERIAL PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
    name VARCHAR(128) NOT NULL,
    server_name VARCHAR(64) NOT NULL UNIQUE,
    endpoint VARCHAR(2048) NOT NULL,
    target VARCHAR(64) NOT NULL DEFAULT '',
    resource VARCHAR(2048) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    description VARCHAR(2000),
    protocol_status VARCHAR(16) NOT NULL DEFAULT 'unknown'
        CHECK (protocol_status IN ('unknown', 'ok', 'error')),
    authorization_status VARCHAR(16) NOT NULL DEFAULT 'unknown'
        CHECK (authorization_status IN ('unknown', 'ok', 'error')),
    sync_status VARCHAR(16) NOT NULL DEFAULT 'never'
        CHECK (sync_status IN ('never', 'ok', 'error', 'stale')),
    last_synced_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mcp_services_route
    ON mcp_services (rtrim(endpoint, '/'), target);
CREATE INDEX IF NOT EXISTS idx_mcp_services_project ON mcp_services(project_id);

CREATE TABLE IF NOT EXISTS mcp_tools (
    id BIGSERIAL PRIMARY KEY,
    service_id BIGINT NOT NULL REFERENCES mcp_services(id) ON DELETE CASCADE,
    name VARCHAR(128) NOT NULL,
    title TEXT,
    description TEXT,
    input_schema JSONB NOT NULL CHECK (jsonb_typeof(input_schema) = 'object'),
    output_schema JSONB,
    annotations JSONB NOT NULL DEFAULT '{}'::jsonb,
    required_scopes TEXT[] NOT NULL DEFAULT '{}',
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (service_id, name)
);

-- No tools/call, credential store, key grant, or deployment state is added here.
