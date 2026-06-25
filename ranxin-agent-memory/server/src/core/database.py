"""
Database layer for ranxin-agent-memory.
Uses PostgreSQL with pgvector extension for vector storage.
"""
import logging
import re
from typing import Optional
from contextlib import contextmanager

import psycopg2
from psycopg2.extras import RealDictCursor, Json
from psycopg2.pool import ThreadedConnectionPool

from src.core.config import (
    POSTGRES_HOST,
    POSTGRES_PORT,
    POSTGRES_USER,
    POSTGRES_PASSWORD,
    POSTGRES_DB,
)
from src.core.policy import get_policy, get_decay_factor, POLICY_REGISTRY

logger = logging.getLogger(__name__)

_DB_NAME_PATTERN = re.compile(r'^[a-zA-Z_][a-zA-Z0-9_]*$')

pool: Optional[ThreadedConnectionPool] = None


def get_pool() -> ThreadedConnectionPool:
    global pool
    if pool is None:
        pool = ThreadedConnectionPool(
            minconn=1,
            maxconn=10,
            host=POSTGRES_HOST,
            port=POSTGRES_PORT,
            user=POSTGRES_USER,
            password=POSTGRES_PASSWORD,
            database=POSTGRES_DB,
        )
    return pool


@contextmanager
def get_db_cursor(commit: bool = False, cursor_factory=None):
    """Context manager for database connections and transactions."""
    conn = get_pool().getconn()
    try:
        if cursor_factory:
            cursor = conn.cursor(cursor_factory=cursor_factory)
        else:
            cursor = conn.cursor()
        yield cursor
        if commit:
            conn.commit()
        cursor.close()
    except Exception:
        if commit:
            conn.rollback()
        raise
    finally:
        get_pool().putconn(conn)


def _vector_to_str(vector: list[float]) -> str:
    """Convert a Python list of floats to pgvector literal format: [1.0,2.0,3.0]"""
    return '[' + ','.join(str(v) for v in vector) + ']'


def get_db_conn():
    """Get a database connection (non-context manager)."""
    return get_pool().getconn()


def put_db_conn(conn):
    """Return a connection to the pool."""
    get_pool().putconn(conn)


_INIT_SQL = """
-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Memories table
CREATE TABLE IF NOT EXISTS memories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_name VARCHAR(255) NOT NULL DEFAULT 'default',
    client_name VARCHAR(255) NOT NULL DEFAULT '',
    api_key_label VARCHAR(255) NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    vector vector(512),
    metadata JSONB DEFAULT '{}',
    credibility DOUBLE PRECISION DEFAULT 1.0,
    use_count INTEGER DEFAULT 0,
    success_count INTEGER DEFAULT 0,
    fail_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    memory_kind VARCHAR(32) NOT NULL DEFAULT 'user_fact',
    project_id UUID,
    source VARCHAR(32) NOT NULL DEFAULT 'chat',
    summary TEXT,
    content_hash VARCHAR(64)
);

-- API Keys table
CREATE TABLE IF NOT EXISTS api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key_prefix VARCHAR(12) NOT NULL,
    key_hash VARCHAR(64) NOT NULL,
    key_plain VARCHAR(100),
    label VARCHAR(255) DEFAULT '',
    last_used_at TIMESTAMP WITH TIME ZONE,
    revoked_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Projects table
CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    description TEXT DEFAULT '',
    config JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS projects_name_idx ON projects (name);

-- Create index for vector similarity search
CREATE INDEX IF NOT EXISTS memories_vector_idx ON memories USING ivfflat (vector vector_cosine_ops);
-- Create index for created_at
CREATE INDEX IF NOT EXISTS memories_created_at_idx ON memories (created_at DESC);
-- Create indices for memory kind and project scoping
CREATE INDEX IF NOT EXISTS memories_kind_project_idx ON memories (memory_kind, project_id);
CREATE INDEX IF NOT EXISTS memories_user_kind_idx ON memories (project_name, memory_kind);
CREATE INDEX IF NOT EXISTS memories_content_hash_idx ON memories (content_hash);
"""


def _migrate_db(cursor) -> None:
    """Run migrations for existing databases. Only runs if memories table exists."""
    try:
        cursor.execute(
            "SELECT 1 FROM information_schema.tables "
            "WHERE table_name = 'memories'"
        )
        if not cursor.fetchone():
            # Table doesn't exist yet (fresh install). _INIT_SQL will create it.
            return
    except Exception:
        return

    # Handle old client_name column → project_name rename (in its own transaction)
    try:
        cursor.execute(
            "SELECT 1 FROM information_schema.columns "
            "WHERE table_name='memories' AND column_name='client_name'"
        )
        has_client = cursor.fetchone()
        cursor.execute(
            "SELECT 1 FROM information_schema.columns "
            "WHERE table_name='memories' AND column_name='project_name'"
        )
        has_project = cursor.fetchone()

        if has_client and not has_project:
            cursor.execute("ALTER TABLE memories RENAME COLUMN client_name TO project_name")
            cursor.connection.commit()
            logger.info("Renamed client_name column to project_name")
    except Exception as e:
        try:
            cursor.connection.rollback()
        except Exception:
            pass
        logger.warning(f"Rename migration skipped: {e}")

    migrations = [
        "ALTER TABLE memories ADD COLUMN IF NOT EXISTS project_name VARCHAR(255) NOT NULL DEFAULT 'default'",
        "ALTER TABLE memories ADD COLUMN IF NOT EXISTS client_name VARCHAR(255) NOT NULL DEFAULT ''",
        "ALTER TABLE memories ADD COLUMN IF NOT EXISTS api_key_label VARCHAR(255) NOT NULL DEFAULT ''",
        "ALTER TABLE memories ADD COLUMN IF NOT EXISTS credibility DOUBLE PRECISION DEFAULT 1.0",
        "ALTER TABLE memories ADD COLUMN IF NOT EXISTS use_count INTEGER DEFAULT 0",
        "ALTER TABLE memories ADD COLUMN IF NOT EXISTS success_count INTEGER DEFAULT 0",
        "ALTER TABLE memories ADD COLUMN IF NOT EXISTS fail_count INTEGER DEFAULT 0",
        "ALTER TABLE memories ADD COLUMN IF NOT EXISTS memory_kind VARCHAR(32) NOT NULL DEFAULT 'user_fact'",
        "ALTER TABLE memories ADD COLUMN IF NOT EXISTS project_id UUID",
        "ALTER TABLE memories ADD COLUMN IF NOT EXISTS source VARCHAR(32) NOT NULL DEFAULT 'chat'",
        "ALTER TABLE memories ADD COLUMN IF NOT EXISTS summary TEXT",
        "ALTER TABLE memories ADD COLUMN IF NOT EXISTS content_hash VARCHAR(64)",
        "CREATE INDEX IF NOT EXISTS memories_project_name_idx ON memories (project_name)",
        # api_keys 表迁移
        "ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS key_plain VARCHAR(100)",
    ]
    for sql in migrations:
        try:
            cursor.execute(sql)
        except Exception as e:
            logger.warning(f"Migration skipped: {e}")

    try:
        cursor.execute(
            "UPDATE memories SET memory_kind = "
            "CASE "
            "  WHEN metadata->>'type' = 'raw' THEN 'user_raw' "
            "  ELSE 'user_fact' "
            "END "
            "WHERE memory_kind = 'user_fact' "
            "  AND metadata->>'type' IN ('raw', 'fact')"
        )
        cursor.connection.commit()
        logger.info("Migrated existing memories to memory_kind based on metadata.type")
    except Exception as e:
        try:
            cursor.connection.rollback()
        except Exception:
            pass
        logger.warning(f"memory_kind migration skipped: {e}")


def init_db() -> None:
    """Initialize database tables and extensions."""
    if not _DB_NAME_PATTERN.match(POSTGRES_DB):
        raise ValueError(
            f"Invalid database name '{POSTGRES_DB}'. "
            "Must match pattern: ^[a-zA-Z_][a-zA-Z0-9_]*$"
        )

    try:
        conn = psycopg2.connect(
            host=POSTGRES_HOST,
            port=POSTGRES_PORT,
            user=POSTGRES_USER,
            password=POSTGRES_PASSWORD,
            database="postgres",
        )
        conn.autocommit = True
        cursor = conn.cursor()

        cursor.execute(
            "SELECT 1 FROM pg_database WHERE datname = %s", (POSTGRES_DB,)
        )
        if not cursor.fetchone():
            cursor.execute(f"CREATE DATABASE {POSTGRES_DB}")
            logger.info(f"Database '{POSTGRES_DB}' created.")

        cursor.close()
        conn.close()
    except Exception as e:
        logger.warning(f"Error creating database (may already exist): {e}")

    try:
        with get_db_cursor(commit=True) as cursor:
            try:
                _migrate_db(cursor)
            except Exception:
                pass

            # Probe transaction: if _migrate_db left it in aborted state, rollback
            try:
                cursor.execute("SELECT 1")
            except Exception:
                cursor.connection.rollback()
                logger.warning("Migration left transaction in aborted state, rolled back")

            cursor.execute(_INIT_SQL)
        logger.info("Database tables initialized successfully.")
    except Exception as e:
        logger.error(f"Error initializing tables: {e}")
        raise


_MEMORY_SELECT_FIELDS = (
    "id, project_name, client_name, api_key_label, "
    "content, metadata, credibility, use_count, "
    "success_count, fail_count, created_at, memory_kind, "
    "project_id, source, summary, content_hash"
)


def add_memory(project_name: str, content: str, vector: list[float],
               metadata: dict, client_name: str = "", api_key_label: str = "",
               memory_kind: str = "user_fact", project_id: str = None,
               source: str = "chat", summary: str = None,
               content_hash: str = None) -> str:
    """Add a memory to the database. Returns the memory ID."""
    with get_db_cursor(commit=True, cursor_factory=RealDictCursor) as cursor:
        cursor.execute(
            """
            INSERT INTO memories (project_name, client_name, api_key_label, content, vector,
                                  metadata, memory_kind, project_id, source, summary, content_hash)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (project_name, client_name, api_key_label, content, vector, Json(metadata),
             memory_kind, project_id, source, summary, content_hash),
        )
        return str(cursor.fetchone()["id"])


CREDIBILITY_WEIGHT = 0.2

# Pre-build policy-based score adjustment SQL (static, cached at module load)
_policy_cases_priority = []
_policy_cases_boost = []
_policy_cases_decay = []
for _kind, _policy in POLICY_REGISTRY.items():
    _policy_cases_priority.append(f"WHEN memory_kind = '{_kind}' THEN {_policy.retrieval_priority}")
    _policy_cases_boost.append(f"WHEN memory_kind = '{_kind}' THEN {_policy.rerank_boost}")
    if _policy.decay and _policy.decay.enabled:
        _half_life = _policy.decay.half_life_days
        _policy_cases_decay.append(f"WHEN memory_kind = '{_kind}' THEN POWER(2.0, -EXTRACT(EPOCH FROM (NOW() - created_at))/(86400.0 * {_half_life}))")
    else:
        _policy_cases_decay.append(f"WHEN memory_kind = '{_kind}' THEN 1.0")

_PRIORITY_SQL = f"CASE {' '.join(_policy_cases_priority)} ELSE 50 END"
_BOOST_SQL = f"CASE {' '.join(_policy_cases_boost)} ELSE 1.0 END"
_DECAY_SQL = f"CASE {' '.join(_policy_cases_decay)} ELSE 1.0 END"


def search_memories(project_name: str = None, vector: list[float] = None,
                    limit: int = 5, memory_kinds: list[str] = None,
                    project_id: str = None, exclude_deprecated: bool = True,
                    client_name: str = None, source: str = None,
                    api_key_label: str = None, status: str = None) -> list[dict]:
    """Search memories by vector similarity combined with credibility score."""
    with get_db_cursor(cursor_factory=RealDictCursor) as cursor:
        conditions = []
        params = []

        if project_id:
            conditions.append("project_id = %s::uuid")
            params.append(project_id)
        elif project_name:
            conditions.append("project_name = %s")
            params.append(project_name)

        if memory_kinds:
            placeholders = ",".join(["%s"] * len(memory_kinds))
            conditions.append(f"memory_kind IN ({placeholders})")
            params.extend(memory_kinds)

        if client_name:
            conditions.append("client_name ILIKE %s")
            params.append(f"%{client_name}%")

        if source:
            conditions.append("source = %s")
            params.append(source)

        if api_key_label:
            conditions.append("api_key_label ILIKE %s")
            params.append(f"%{api_key_label}%")

        if status:
            if status == "all":
                pass
            elif status == "active":
                conditions.append("(metadata->>'status' IS NULL OR metadata->>'status' = 'active')")
            else:
                conditions.append("metadata->>'status' = %s")
                params.append(status)
        elif exclude_deprecated:
            conditions.append(
                "(metadata->>'status' IS NULL OR metadata->>'status' != 'deprecated')"
            )

        where_clause = " AND ".join(conditions) if conditions else "TRUE"
        vector_str = _vector_to_str(vector)

        cursor.execute(
            f"""
            SELECT {_MEMORY_SELECT_FIELDS},
                   1 - (vector <=> %s::vector) as similarity,
                   ((1 - (vector <=> %s::vector)) * (1 - %s) + credibility * %s) * ({_PRIORITY_SQL} / 100.0) * {_BOOST_SQL} * {_DECAY_SQL} as score
            FROM memories
            WHERE {where_clause}
            ORDER BY score DESC
            LIMIT %s
            """,
            (vector_str, vector_str, CREDIBILITY_WEIGHT, CREDIBILITY_WEIGHT, *params, limit),
        )
        return [dict(r) for r in cursor.fetchall()]


def list_memories(project_name: str = None, limit: int = 50, offset: int = 0,
                  memory_kinds: list[str] = None, project_id: str = None,
                  exclude_deprecated: bool = True,
                  client_name: str = None, source: str = None,
                  api_key_label: str = None, status: str = None) -> list[dict]:
    """List all memories for a project, newest first."""
    with get_db_cursor(cursor_factory=RealDictCursor) as cursor:
        conditions = []
        params = []

        if project_id:
            conditions.append("project_id = %s::uuid")
            params.append(project_id)
        elif project_name:
            conditions.append("project_name = %s")
            params.append(project_name)

        if memory_kinds:
            placeholders = ",".join(["%s"] * len(memory_kinds))
            conditions.append(f"memory_kind IN ({placeholders})")
            params.extend(memory_kinds)

        if client_name:
            conditions.append("client_name ILIKE %s")
            params.append(f"%{client_name}%")

        if source:
            conditions.append("source = %s")
            params.append(source)

        if api_key_label:
            conditions.append("api_key_label ILIKE %s")
            params.append(f"%{api_key_label}%")

        if status:
            if status == "all":
                pass
            elif status == "active":
                conditions.append("(metadata->>'status' IS NULL OR metadata->>'status' = 'active')")
            else:
                conditions.append("metadata->>'status' = %s")
                params.append(status)
        elif exclude_deprecated:
            conditions.append(
                "(metadata->>'status' IS NULL OR metadata->>'status' != 'deprecated')"
            )

        where_clause = " AND ".join(conditions) if conditions else "TRUE"

        cursor.execute(
            f"""
            SELECT {_MEMORY_SELECT_FIELDS}
            FROM memories
            WHERE {where_clause}
            ORDER BY created_at DESC
            LIMIT %s OFFSET %s
            """,
            (*params, limit, offset),
        )
        return [dict(r) for r in cursor.fetchall()]


def get_memory(memory_id: str) -> dict | None:
    """Get a single memory by ID."""
    with get_db_cursor(cursor_factory=RealDictCursor) as cursor:
        cursor.execute(
            f"SELECT {_MEMORY_SELECT_FIELDS} FROM memories WHERE id = %s",
            (memory_id,),
        )
        result = cursor.fetchone()
        return dict(result) if result else None


def delete_memory(project_name: str, memory_id: str) -> bool:
    """Delete a memory by ID, scoped to project. Returns True if deleted."""
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(
            "DELETE FROM memories WHERE id = %s AND project_name = %s",
            (memory_id, project_name),
        )
        return cursor.rowcount > 0


def delete_all_memories(project_name: str) -> int:
    """Delete all memories for a project. Returns count of deleted memories."""
    with get_db_cursor(commit=True) as cursor:
        cursor.execute("SELECT COUNT(*) FROM memories WHERE project_name = %s", (project_name,))
        count = cursor.fetchone()[0]
        cursor.execute("DELETE FROM memories WHERE project_name = %s", (project_name,))
        return count


def count_memories(project_name: str = None, memory_kinds: list[str] = None,
                   project_id: str = None,
                   client_name: str = None, source: str = None,
                   api_key_label: str = None, status: str = None,
                   exclude_deprecated: bool = True) -> int:
    """Count total memories, optionally filtered by project, memory_kinds, and other criteria."""
    with get_db_cursor() as cursor:
        conditions = []
        params = []
        if project_id:
            conditions.append("project_id = %s::uuid")
            params.append(project_id)
        elif project_name:
            conditions.append("project_name = %s")
            params.append(project_name)
        if memory_kinds:
            placeholders = ", ".join(["%s"] * len(memory_kinds))
            conditions.append(f"memory_kind IN ({placeholders})")
            params.extend(memory_kinds)
        if client_name:
            conditions.append("client_name ILIKE %s")
            params.append(f"%{client_name}%")
        if source:
            conditions.append("source = %s")
            params.append(source)
        if api_key_label:
            conditions.append("api_key_label ILIKE %s")
            params.append(f"%{api_key_label}%")
        if status:
            if status == "all":
                pass
            elif status == "active":
                conditions.append("(metadata->>'status' IS NULL OR metadata->>'status' = 'active')")
            else:
                conditions.append("metadata->>'status' = %s")
                params.append(status)
        elif exclude_deprecated:
            conditions.append("(metadata->>'status' IS NULL OR metadata->>'status' != 'deprecated')")
        
        where = f" WHERE {' AND '.join(conditions)}" if conditions else ""
        cursor.execute(f"SELECT COUNT(*) FROM memories{where}", params)
        return cursor.fetchone()[0]


def feedback_memory(memory_id: str, rating: int) -> dict | None:
    """
    Apply feedback to a memory.
    rating: +1 (good) or -1 (bad).
    Updates use_count, success_count/fail_count, and recalculates credibility.
    """
    if rating not in (1, -1):
        return None

    with get_db_cursor(commit=True, cursor_factory=RealDictCursor) as cursor:
        cursor.execute(
            "SELECT use_count, success_count, fail_count FROM memories WHERE id = %s",
            (memory_id,),
        )
        row = cursor.fetchone()
        if not row:
            return None

        use_count = row["use_count"] + 1
        success_count = row["success_count"] + (1 if rating == 1 else 0)
        fail_count = row["fail_count"] + (1 if rating == -1 else 0)

        credibility = success_count / use_count

        cursor.execute(
            f"""
            UPDATE memories
            SET use_count = %s, success_count = %s, fail_count = %s, credibility = %s
            WHERE id = %s
            RETURNING {_MEMORY_SELECT_FIELDS}
            """,
            (use_count, success_count, fail_count, credibility, memory_id),
        )
        result = cursor.fetchone()
        return dict(result) if result else None


def upsert_project_memory(project_id: str, content: str, vector: list[float],
                          metadata: dict, project_name: str = "default",
                          client_name: str = "", api_key_label: str = "",
                          memory_kind: str = "project_chunk", source: str = "upload",
                          summary: str = None, content_hash: str = None) -> str:
    """
    Upsert a project memory by content_hash or parent_doc_id+chunk_index.
    Returns the memory ID.
    """
    parent_doc_id = metadata.get("parent_doc_id")
    chunk_index = metadata.get("chunk_index")

    with get_db_cursor(commit=True, cursor_factory=RealDictCursor) as cursor:
        if content_hash:
            cursor.execute(
                "SELECT id FROM memories WHERE content_hash = %s AND project_id = %s::uuid",
                (content_hash, project_id),
            )
            row = cursor.fetchone()
            if row:
                cursor.execute(
                    """
                    UPDATE memories
                    SET content = %s, vector = %s, metadata = %s, summary = %s, created_at = NOW()
                    WHERE id = %s
                    """,
                    (content, vector, Json(metadata), summary, str(row["id"])),
                )
                return str(row["id"])
        
        elif parent_doc_id is not None and chunk_index is not None:
            cursor.execute(
                "SELECT id FROM memories WHERE metadata->>'parent_doc_id' = %s "
                "AND metadata->>'chunk_index' = %s AND project_id = %s::uuid",
                (str(parent_doc_id), str(chunk_index), project_id),
            )
            row = cursor.fetchone()
            if row:
                cursor.execute(
                    """
                    UPDATE memories
                    SET content = %s, vector = %s, metadata = %s, summary = %s, content_hash = %s, created_at = NOW()
                    WHERE id = %s
                    """,
                    (content, vector, Json(metadata), summary, content_hash, str(row["id"])),
                )
                return str(row["id"])

        cursor.execute(
            """
            INSERT INTO memories (project_name, client_name, api_key_label, content, vector,
                                  metadata, memory_kind, project_id, source, summary, content_hash)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (project_name, client_name, api_key_label, content, vector, Json(metadata),
             memory_kind, project_id, source, summary, content_hash),
        )
        return str(cursor.fetchone()["id"])


def list_projects(limit: int = 50, offset: int = 0) -> list[dict]:
    """List all projects."""
    with get_db_cursor(cursor_factory=RealDictCursor) as cursor:
        cursor.execute(
            "SELECT id, name, description, config, created_at FROM projects ORDER BY created_at DESC LIMIT %s OFFSET %s",
            (limit, offset),
        )
        return [dict(r) for r in cursor.fetchall()]


def count_projects() -> int:
    with get_db_cursor() as cursor:
        cursor.execute("SELECT COUNT(*) FROM projects")
        return cursor.fetchone()[0]


def get_project(project_id: str) -> dict | None:
    """Get a project by ID."""
    with get_db_cursor(cursor_factory=RealDictCursor) as cursor:
        cursor.execute(
            "SELECT id, name, description, config, created_at FROM projects WHERE id = %s::uuid",
            (project_id,),
        )
        result = cursor.fetchone()
        return dict(result) if result else None


def get_project_by_name(name: str) -> dict | None:
    """Get a project by name."""
    with get_db_cursor(cursor_factory=RealDictCursor) as cursor:
        cursor.execute(
            "SELECT id, name, description, config, created_at FROM projects WHERE name = %s",
            (name,),
        )
        result = cursor.fetchone()
        return dict(result) if result else None


def create_project(name: str, description: str = "", config: dict = None) -> dict:
    """Create a new project. Returns the project dict."""
    with get_db_cursor(commit=True, cursor_factory=RealDictCursor) as cursor:
        cursor.execute(
            "INSERT INTO projects (name, description, config) VALUES (%s, %s, %s) "
            "RETURNING id, name, description, config, created_at",
            (name, description, Json(config or {})),
        )
        return dict(cursor.fetchone())


def list_project_documents(project_id: str, limit: int = 50, offset: int = 0,
                           status: str = None) -> list[dict]:
    """List project documents (aggregated by parent_doc_id)."""
    with get_db_cursor(cursor_factory=RealDictCursor) as cursor:
        conditions = [
            "project_id = %s::uuid",
            "memory_kind = 'project_chunk'",
            "metadata->>'parent_doc_id' IS NOT NULL",
        ]
        params: list = [project_id]
        if status:
            if status == "all":
                pass
            elif status == "active":
                conditions.append("(metadata->>'status' IS NULL OR metadata->>'status' = 'active')")
            else:
                conditions.append("metadata->>'status' = %s")
                params.append(status)
        where_clause = " AND ".join(conditions)
        cursor.execute(
            f"""
            SELECT
                metadata->>'parent_doc_id' as doc_id,
                metadata->>'title' as title,
                metadata->>'status' as status,
                COUNT(*) as chunk_count,
                MAX(created_at) as updated_at,
                MIN(created_at) as created_at
            FROM memories
            WHERE {where_clause}
            GROUP BY metadata->>'parent_doc_id', metadata->>'title', metadata->>'status'
            ORDER BY MAX(created_at) DESC
            LIMIT %s OFFSET %s
            """,
            (*params, limit, offset),
        )
        return [dict(r) for r in cursor.fetchall()]


def count_project_documents(project_id: str, status: str = None) -> int:
    with get_db_cursor() as cursor:
        conditions = [
            "project_id = %s::uuid",
            "memory_kind = 'project_chunk'",
            "metadata->>'parent_doc_id' IS NOT NULL",
        ]
        params: list = [project_id]
        if status:
            if status == "all":
                pass
            elif status == "active":
                conditions.append("(metadata->>'status' IS NULL OR metadata->>'status' = 'active')")
            else:
                conditions.append("metadata->>'status' = %s")
                params.append(status)
        where_clause = " AND ".join(conditions)
        cursor.execute(
            f"""
            SELECT COUNT(DISTINCT metadata->>'parent_doc_id')
            FROM memories
            WHERE {where_clause}
            """,
            params,
        )
        return cursor.fetchone()[0]


def delete_project_memory(project_id: str, memory_id: str) -> bool:
    """Delete a project memory by ID, scoped to project_id. Returns True if deleted."""
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(
            "DELETE FROM memories WHERE id = %s AND project_id = %s::uuid",
            (memory_id, project_id),
        )
        return cursor.rowcount > 0


def delete_project_document(project_id: str, doc_id: str) -> int:
    """Delete all chunks of a document by parent_doc_id. Returns count of deleted chunks."""
    with get_db_cursor(commit=True) as cursor:
        cursor.execute(
            "DELETE FROM memories WHERE project_id = %s::uuid AND metadata->>'parent_doc_id' = %s",
            (project_id, doc_id),
        )
        return cursor.rowcount


def get_project_document_chunks(project_id: str, doc_id: str) -> list[dict]:
    """Get all chunks of a document by parent_doc_id, ordered by chunk_index."""
    with get_db_cursor(cursor_factory=RealDictCursor) as cursor:
        cursor.execute(
            f"""
            SELECT {_MEMORY_SELECT_FIELDS}
            FROM memories
            WHERE project_id = %s::uuid
              AND metadata->>'parent_doc_id' = %s
            ORDER BY (metadata->>'chunk_index')::int ASC
            """,
            (project_id, doc_id),
        )
        return [dict(r) for r in cursor.fetchall()]


def delete_project(project_id: str) -> bool:
    """Delete a project and all its associated memories."""
    with get_db_cursor(commit=True) as cursor:
        cursor.execute("DELETE FROM memories WHERE project_id = %s::uuid", (project_id,))
        cursor.execute("DELETE FROM projects WHERE id = %s::uuid", (project_id,))
        return cursor.rowcount > 0