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


def _create_pool_with_retry(max_retries: int = 60) -> ThreadedConnectionPool:
    """带重试地创建连接池（跨 compose 项目启动顺序兼容）。

    ranxin-agent-memory 与 ranxin-data 是不同的 compose 项目，无法跨项目
    depends_on，启动顺序不保证。这里最多重试 60 次（每次 1 秒），等待 PG 可达。
    """
    import time
    for attempt in range(1, max_retries + 1):
        try:
            return ThreadedConnectionPool(
                minconn=1,
                maxconn=10,
                host=POSTGRES_HOST,
                port=POSTGRES_PORT,
                user=POSTGRES_USER,
                password=POSTGRES_PASSWORD,
                database=POSTGRES_DB,
            )
        except Exception as e:
            logger.warning(
                "Database connect attempt %d/%d failed: %s. Waiting 1s for PG to be ready...",
                attempt, max_retries, e,
            )
            time.sleep(1)
    raise RuntimeError(
        f"Failed to create database pool after {max_retries} attempts. "
        "Is ranxin-data (postgres-data) running on ranxin-network?"
    )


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


def init_db() -> None:
    """Initialize database connection pool and verify connectivity.

    Schema 初始化由 ranxin-data/migrations/ 集中管理，由 init-databases.sh
    用 superuser 在容器首次启动时执行 (SSOT)。业务服务仅持有最小特权
    账号（DML only），不执行任何 DDL。
    """
    global pool
    if not _DB_NAME_PATTERN.match(POSTGRES_DB):
        raise ValueError(
            f"Invalid database name '{POSTGRES_DB}'. "
            "Must match pattern: ^[a-zA-Z_][a-zA-Z0-9_]*$"
        )

    try:
        # 带重试地创建连接池，等待 PG 可达（跨 compose 项目启动顺序兼容）
        pool = _create_pool_with_retry()
        conn = pool.getconn()
        cursor = conn.cursor()
        cursor.execute("SELECT 1")
        cursor.close()
        pool.putconn(conn)
        logger.info("Database connection verified successfully.")
    except Exception as e:
        logger.error(f"Failed to verify database connection: {e}")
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