CREATE TABLE IF NOT EXISTS skills (
    name VARCHAR(64) PRIMARY KEY,
    active_version VARCHAR(64)
);
CREATE TABLE IF NOT EXISTS skill_revisions (
    id UUID PRIMARY KEY,
    name VARCHAR(64) NOT NULL REFERENCES skills(name),
    version VARCHAR(64) NOT NULL,
    description TEXT NOT NULL,
    file_id UUID NOT NULL,
    sha256 VARCHAR(64) NOT NULL,
    author_id INTEGER NOT NULL,
    review TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (name, version, sha256)
);
CREATE TABLE IF NOT EXISTS skill_releases (
    name VARCHAR(64) NOT NULL REFERENCES skills(name),
    version VARCHAR(64) NOT NULL,
    revision_id UUID NOT NULL UNIQUE REFERENCES skill_revisions(id),
    published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (name, version)
);
CREATE TABLE IF NOT EXISTS skill_audit (
    id UUID PRIMARY KEY,
    actor_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    subject TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
