"""
Memory service module.
Orchestrates embedder and LLM for adding, searching, listing, and deleting memories.
All operations are scoped by project_name or project_id.
"""
import hashlib
import re
import uuid
from typing import Optional

from src.core.database import (
    add_memory as db_add_memory,
    count_memories as db_count_memories,
    count_project_documents as db_count_project_documents,
    count_projects as db_count_projects,
    create_project as db_create_project,
    delete_all_memories as db_delete_all,
    delete_memory as db_delete_memory,
    delete_project_memory as db_delete_project_memory,
    delete_project_document as db_delete_project_document,
    delete_project as db_delete_project,
    get_project as db_get_project,
    get_project_by_name as db_get_project_by_name,
    get_project_document_chunks as db_get_project_document_chunks,
    list_memories as db_list_memories,
    list_project_documents as db_list_project_documents,
    list_projects as db_list_projects,
    search_memories as db_search_memories,
    upsert_project_memory as db_upsert_project_memory,
    feedback_memory as db_feedback_memory,
)
from src.core.embedder import embed, embed_batch
from src.core.llm import extract_facts
from src.core.policy import (
    USER_KINDS, PROJECT_KINDS, PHILOSOPHY_KINDS, DECISION_KINDS, EPISODIC_KINDS,
    ALL_KINDS, get_policy, get_injectable_kinds, get_searchable_kinds,
)

# Markdown heading pattern
_MD_HEADING_RE = re.compile(r'^(#{1,6})\s+(.+)$', re.MULTILINE)

# Default max chunk size in characters
_DEFAULT_CHUNK_SIZE = 2000


def add(project_name: str, content: str, metadata: Optional[dict] = None,
        client_name: str = "", api_key_label: str = "") -> dict:
    """
    Add a user memory for a specific project.

    1. Extract facts using LLM
    2. Generate embeddings for each fact
    3. Store in database with memory_kind='user_fact' or 'user_raw'

    Returns: {"id": str, "facts": [str]}
    """
    if metadata is None:
        metadata = {}

    facts = extract_facts(content)

    if not facts:
        vector = embed(content)
        raw_metadata = {**metadata, "type": "raw"}
        memory_id = db_add_memory(
            project_name, content, vector, raw_metadata,
            client_name=client_name, api_key_label=api_key_label,
            memory_kind="user_raw", source="chat",
        )
        return {"id": memory_id, "facts": [], "stored_content": content}

    stored_facts = []
    vectors = embed_batch(facts)

    for fact, vector in zip(facts, vectors):
        fact_metadata = {**metadata, "type": "fact"}
        memory_id = db_add_memory(
            project_name, fact, vector, fact_metadata,
            client_name=client_name, api_key_label=api_key_label,
            memory_kind="user_fact", source="chat",
        )
        stored_facts.append({"id": memory_id, "fact": fact})

    return {"id": stored_facts[0]["id"] if stored_facts else None, "facts": stored_facts}


def add_user_memory(project_name: str, text: str, metadata: Optional[dict] = None,
                    client_name: str = "", api_key_label: str = "",
                    infer: bool = True) -> dict:
    """
    Add a user memory. If infer=True, extracts facts via LLM; otherwise stores raw.

    Returns: {"id": str, "facts": [{"id": str, "fact": str}]}
    """
    if not infer:
        vector = embed(text)
        meta = metadata or {}
        meta["type"] = "raw"
        memory_id = db_add_memory(
            project_name, text, vector, meta,
            client_name=client_name, api_key_label=api_key_label,
            memory_kind="user_raw", source="chat",
        )
        return {"id": memory_id, "facts": [], "stored_content": text}
    return add(project_name, text, metadata, client_name, api_key_label)


def search(project_name: str = None, query: str = "",
           limit: int = 5, memory_kinds: list[str] = None,
           project_id: str = None,
           client_name: str = None, source: str = None,
           api_key_label: str = None, status: str = None) -> list[dict]:
    """
    Search memories by semantic similarity.

    Args:
        project_name: scope for user memories
        project_id: scope for project memories
        query: search text
        limit: max results
        memory_kinds: filter by kind, defaults to all searchable kinds when project_name is set,
                      defaults to PROJECT_KINDS when project_id is set
        client_name: filter by client name (ILIKE)
        source: filter by source (exact)
        api_key_label: filter by API key label (ILIKE)
        status: filter by status ("all", "active", "draft", "deprecated")
    """
    if memory_kinds is None:
        if project_id:
            memory_kinds = PROJECT_KINDS
        else:
            memory_kinds = get_searchable_kinds()

    if not project_name and not project_id:
        project_name = "default"

    query_vector = embed(query)
    results = db_search_memories(
        project_name=project_name,
        vector=query_vector,
        limit=limit,
        memory_kinds=memory_kinds,
        project_id=project_id,
        client_name=client_name,
        source=source,
        api_key_label=api_key_label,
        status=status,
    )

    formatted = _format_results(results)

    # Merge system-injectable memories at the top (deduplicated)
    injectable_kinds = get_injectable_kinds()
    if injectable_kinds and not project_id:
        inject_memories = get_system_inject_memories(project_name)
        existing_ids = {r["id"] for r in formatted}
        injected = [m for m in inject_memories if m["id"] not in existing_ids]
        formatted = injected + formatted

    return formatted


def list_memories(project_name: str = None, limit: int = 50, offset: int = 0,
                  memory_kinds: list[str] = None,
                  project_id: str = None,
                  client_name: str = None, source: str = None,
                  api_key_label: str = None, status: str = None) -> dict:
    if memory_kinds is None:
        if project_id:
            memory_kinds = PROJECT_KINDS
        else:
            memory_kinds = get_searchable_kinds()

    results = db_list_memories(
        project_name=project_name,
        limit=limit,
        offset=offset,
        memory_kinds=memory_kinds,
        project_id=project_id,
        client_name=client_name,
        source=source,
        api_key_label=api_key_label,
        status=status,
    )
    total = db_count_memories(project_name, memory_kinds=memory_kinds,
                              project_id=project_id,
                              client_name=client_name, source=source,
                              api_key_label=api_key_label, status=status)

    return {
        "list": _format_list_results(results),
        "total": total,
        "pageSize": limit,
        "pageNum": (offset // limit) + 1 if limit > 0 else 1,
    }


def delete(project_name: str, memory_id: str) -> bool:
    """Delete a memory by ID, scoped to project_name."""
    return db_delete_memory(project_name, memory_id)


def delete_all(project_name: str) -> int:
    """Delete all memories for a project_name. Returns count of deleted."""
    return db_delete_all(project_name)


def delete_project_memory(project_id: str, memory_id: str) -> bool:
    """Delete a project memory by ID, scoped to project_id."""
    return db_delete_project_memory(project_id, memory_id)


def feedback(memory_id: str, rating: int) -> Optional[dict]:
    """
    Apply feedback to a memory.
    rating: +1 (good, increases credibility) or -1 (bad, decreases credibility).
    Returns updated memory info or None if not found.
    """
    return db_feedback_memory(memory_id, rating)


def add_design_philosophy(project_name: str, content: str, metadata: Optional[dict] = None,
                          client_name: str = "", api_key_label: str = "") -> dict:
    """Add a design philosophy memory (constitutional level)."""
    if metadata is None:
        metadata = {}
    meta = {**metadata, "type": "philosophy"}
    vector = embed(content)
    memory_id = db_add_memory(
        project_name, content, vector, meta,
        client_name=client_name, api_key_label=api_key_label,
        memory_kind="design_philosophy", source="philosophy",
    )
    return {"id": memory_id, "kind": "design_philosophy", "content": content}


def add_architecture_decision(project_name: str, decision: str, rationale: str = "",
                              alternatives: str = "", metadata: Optional[dict] = None,
                              client_name: str = "", api_key_label: str = "") -> dict:
    """Add an architecture decision record (ADR-like)."""
    if metadata is None:
        metadata = {}
    meta = {**metadata, "type": "decision", "rationale": rationale, "alternatives": alternatives}
    vector = embed(decision)
    memory_id = db_add_memory(
        project_name, decision, vector, meta,
        client_name=client_name, api_key_label=api_key_label,
        memory_kind="architecture_decision", source="decision",
    )
    return {"id": memory_id, "kind": "architecture_decision", "decision": decision,
            "rationale": rationale, "alternatives": alternatives}


def add_episodic_memory(project_name: str, content: str, metadata: Optional[dict] = None,
                        client_name: str = "", api_key_label: str = "") -> dict:
    """Add a short-term episodic memory with auto-decay."""
    if metadata is None:
        metadata = {}
    meta = {**metadata, "type": "episodic"}
    vector = embed(content)
    memory_id = db_add_memory(
        project_name, content, vector, meta,
        client_name=client_name, api_key_label=api_key_label,
        memory_kind="episodic_memory", source="session",
    )
    return {"id": memory_id, "kind": "episodic_memory", "content": content}


def get_system_inject_memories(project_name: str = None) -> list[dict]:
    """Get all memories that should be injected into system context."""
    injectable_kinds = get_injectable_kinds()
    if not injectable_kinds:
        return []
    results = db_list_memories(
        project_name=project_name,
        limit=100,
        memory_kinds=injectable_kinds,
    )
    return _format_results(results)


# ==================== Project Knowledge ====================


def _chunk_markdown(text: str, max_chunk_size: int = _DEFAULT_CHUNK_SIZE) -> list[dict]:
    """
    Split markdown text into chunks, respecting heading boundaries.
    Each chunk keeps its heading context.

    Returns list of {"content": str, "heading": str}.
    """
    if not text.strip():
        return []

    lines = text.split("\n")
    chunks = []
    current_chunk_lines = []
    current_heading = ""
    current_size = 0

    heading_stack = []

    def _push_chunk():
        nonlocal current_chunk_lines, current_size
        if current_chunk_lines:
            content = "\n".join(current_chunk_lines).strip()
            if content:
                chunks.append({"content": content, "heading": current_heading})
            current_chunk_lines = []
            current_size = 0

    for line in lines:
        heading_match = _MD_HEADING_RE.match(line)
        if heading_match:
            level = len(heading_match.group(1))
            heading_text = heading_match.group(2)

            while heading_stack and heading_stack[-1][0] >= level:
                heading_stack.pop()
            heading_stack.append((level, heading_text))

            current_heading = " > ".join(h[1] for h in heading_stack)

            _push_chunk()
            current_chunk_lines.append(line)
            current_size += len(line)
            continue

        if current_size + len(line) > max_chunk_size and current_chunk_lines:
            _push_chunk()

        current_chunk_lines.append(line)
        current_size += len(line)

    _push_chunk()
    return chunks


def ensure_project(name: str, description: str = "") -> dict:
    """Get or create a project by name. Returns project dict with id."""
    project = db_get_project_by_name(name)
    if not project:
        project = db_create_project(name, description)
    return project


def list_projects(limit: int = 50, offset: int = 0) -> dict:
    results = db_list_projects(limit, offset)
    total = db_count_projects()
    return {
        "list": results,
        "total": total,
        "pageSize": limit,
        "pageNum": (offset // limit) + 1 if limit > 0 else 1,
    }


def upsert_project_document(project_id: str, content: str,
                            title: str = "", format: str = "markdown",
                            client_name: str = "", api_key_label: str = "",
                            metadata: dict = None, project_name: str = "default") -> dict:
    """
    Ingest a project document: chunk and store as project_chunk memories.

    Args:
        project_id: UUID of the project
        content: markdown text
        title: document title
        format: currently only 'markdown' supported
        metadata: extra metadata to merge
        project_name: 真实项目名，落库到 memories.project_name（避免误写 default 导致跨项目泄漏）

    Returns: {"doc_id": str, "chunks": [{"id": str, "index": int}]}
    """
    doc_id = str(uuid.uuid4())
    extra_meta = metadata or {}

    chunks = _chunk_markdown(content)

    if not chunks:
        chunk_text = content.strip()
        content_hash = hashlib.sha256(chunk_text.encode()).hexdigest()
        vector = embed(chunk_text)
        chunk_meta = {
            **extra_meta,
            "parent_doc_id": doc_id,
            "chunk_index": 0,
            "title": title or "Untitled",
            "status": "active",
        }
        memory_id = db_upsert_project_memory(
            project_id=project_id,
            content=chunk_text,
            vector=vector,
            metadata=chunk_meta,
            client_name=client_name,
            api_key_label=api_key_label,
            memory_kind="project_chunk",
            source="upload",
            content_hash=content_hash,
            project_name=project_name,
        )
        return {"doc_id": doc_id, "chunks": [{"id": memory_id, "index": 0}]}

    vectors = embed_batch([c["content"] for c in chunks])
    stored_chunks = []

    for i, (chunk, vector) in enumerate(zip(chunks, vectors)):
        chunk_text = chunk["content"]
        content_hash = hashlib.sha256(chunk_text.encode()).hexdigest()
        chunk_meta = {
            **extra_meta,
            "parent_doc_id": doc_id,
            "chunk_index": i,
            "title": title or "Untitled",
            "heading": chunk["heading"],
            "status": "active",
        }
        memory_id = db_upsert_project_memory(
            project_id=project_id,
            content=chunk_text,
            vector=vector,
            metadata=chunk_meta,
            client_name=client_name,
            api_key_label=api_key_label,
            memory_kind="project_chunk",
            source="upload",
            content_hash=content_hash,
            project_name=project_name,
        )
        stored_chunks.append({"id": memory_id, "index": i})

    return {"doc_id": doc_id, "chunks": stored_chunks}


def list_project_documents(project_id: str, limit: int = 50, offset: int = 0,
                           status: str = None) -> dict:
    results = db_list_project_documents(project_id, limit, offset, status=status)
    total = db_count_project_documents(project_id, status=status)
    return {
        "list": results,
        "total": total,
        "pageSize": limit,
        "pageNum": (offset // limit) + 1 if limit > 0 else 1,
    }


def get_project_document_detail(project_id: str, doc_id: str) -> dict:
    chunks = db_get_project_document_chunks(project_id, doc_id)
    if not chunks:
        return None
    formatted = _format_results(chunks)
    first = chunks[0]
    return {
        "doc_id": doc_id,
        "title": first.get("metadata", {}).get("title", ""),
        "status": first.get("metadata", {}).get("status", "active"),
        "chunk_count": len(chunks),
        "created_at": first["created_at"].isoformat() if first.get("created_at") else None,
        "updated_at": max(c["created_at"] for c in chunks).isoformat() if chunks else None,
        "chunks": formatted,
    }


def delete_project_document(project_id: str, doc_id: str) -> int:
    return db_delete_project_document(project_id, doc_id)


def delete_project(project_id: str) -> bool:
    return db_delete_project(project_id)


# ==================== Helpers ====================


def _format_results(results: list[dict]) -> list[dict]:
    return [
        {
            "id": str(r["id"]),
            "project_name": r.get("project_name", ""),
            "client_name": r.get("client_name", ""),
            "api_key_label": r.get("api_key_label", ""),
            "content": r["content"],
            "metadata": r["metadata"],
            "memory_kind": r.get("memory_kind", ""),
            "project_id": str(r.get("project_id")) if r.get("project_id") else None,
            "source": r.get("source", ""),
            "summary": r.get("summary", ""),
            "credibility": float(r.get("credibility", 1.0)),
            "use_count": int(r.get("use_count", 0)),
            "success_count": int(r.get("success_count", 0)),
            "fail_count": int(r.get("fail_count", 0)),
            "score": float(r["score"]) if r.get("score") else 0.0,
            "similarity": float(r["similarity"]) if r.get("similarity") else 0.0,
            "created_at": r["created_at"].isoformat() if r.get("created_at") else None,
        }
        for r in results
    ]


def _format_list_results(results: list[dict]) -> list[dict]:
    return [
        {
            "id": str(r["id"]),
            "project_name": r.get("project_name", ""),
            "client_name": r.get("client_name", ""),
            "api_key_label": r.get("api_key_label", ""),
            "content": r["content"],
            "metadata": r["metadata"],
            "memory_kind": r.get("memory_kind", ""),
            "project_id": str(r.get("project_id")) if r.get("project_id") else None,
            "source": r.get("source", ""),
            "summary": r.get("summary", ""),
            "credibility": float(r.get("credibility", 1.0)),
            "use_count": int(r.get("use_count", 0)),
            "success_count": int(r.get("success_count", 0)),
            "fail_count": int(r.get("fail_count", 0)),
            "created_at": r["created_at"].isoformat() if r.get("created_at") else None,
        }
        for r in results
    ]