CREATE TABLE IF NOT EXISTS file_objects (
    id UUID PRIMARY KEY,
    project VARCHAR(64) NOT NULL,
    sha256 CHAR(64) NOT NULL,
    byte_size BIGINT NOT NULL CHECK (byte_size > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (project, sha256)
);
CREATE INDEX IF NOT EXISTS idx_file_objects_created_at ON file_objects (created_at DESC, id);
