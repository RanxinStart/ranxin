"""
ranxin-agent-memory server.
FastAPI REST API for memory operations.
"""
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from src.api.auth import (
    admin_login,
    create_api_key,
    get_api_key_info,
    list_api_keys,
    require_admin_token,
    require_api_key,
    revoke_api_key,
    rotate_api_key,
)
from src.core.database import (
    add_memory as db_add_memory,
    count_memories,
    get_pool,
    init_db,
)
from src.core.embedder import embed, get_embedder
from src.services.memory_service import (
    add as memory_add,
    add_user_memory,
    add_design_philosophy as memory_add_philosophy,
    add_architecture_decision as memory_add_decision,
    add_episodic_memory as memory_add_episodic,
    get_system_inject_memories,
    delete as memory_delete,
    delete_all as memory_delete_all,
    delete_project_memory as memory_delete_project,
    delete_project_document as memory_delete_project_document,
    delete_project as memory_delete_project,
    ensure_project,
    feedback as memory_feedback,
    get_project_document_detail as memory_get_project_document_detail,
    list_memories as memory_list,
    list_project_documents,
    list_projects as memory_list_projects,
    search as memory_search,
    upsert_project_document,
)
from src.core.policy import POLICY_REGISTRY
from src.core.database import (
    get_project_by_name as db_get_project_by_name,
    create_project as db_create_project,
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Configure rate limiter
limiter = Limiter(key_func=get_remote_address, storage_uri="memory://")

# 优先从子系统根目录加载 .env（本地开发从 server/ 启动时），
# 若已在根目录启动则加载当前目录 .env
load_dotenv("../.env")
load_dotenv()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    # Preload embedder to avoid cold start delay
    get_embedder()
    yield
    try:
        pool = get_pool()
        if pool:
            pool.close()
    except Exception:
        pass


app = FastAPI(title="ranxin-agent-memory", lifespan=lifespan)

# Add rate limiter
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
@limiter.limit("100/minute")
def health(request: Request, project_name: Optional[str] = Query(None)):
    total = count_memories()
    response = {"status": "ok", "memories_count": total}
    if project_name:
        client_count = count_memories(project_name)
        response["project_memories_count"] = client_count
    return response


@app.get("/api/policies")
@limiter.limit("60/minute")
def get_policies(request: Request, _key: str = Depends(require_api_key)):
    """Return the current memory policy registry."""
    return {
        kind: {
            "memory_kind": p.memory_kind,
            "retrieval_priority": p.retrieval_priority,
            "decay": {"half_life_days": p.decay.half_life_days, "enabled": p.decay.enabled} if p.decay else None,
            "system_inject": p.system_inject,
            "rerank_boost": p.rerank_boost,
            "semantic_searchable": p.semantic_searchable,
            "description": p.description,
        }
        for kind, p in POLICY_REGISTRY.items()
    }


@app.get("/api/version")
@limiter.limit("100/minute")
def get_version(request: Request):
    """Get server version and build information."""
    build_time = os.environ.get("BUILD_TIME")
    if not build_time:
        build_time = datetime.now().strftime("%Y-%m-%d %H:%M")

    return {
        "version": "2.1.0",
        "build_time": build_time,
        "server": "ranxin-agent-memory"
    }


@app.get("/api/test")
@limiter.limit("100/minute")
def test_endpoint(request: Request):
    """Test endpoint - no auth required. Returns server status and connection info."""
    return {
        "status": "ok",
        "server": "ranxin-agent-memory",
        "version": "2.0.0",
        "message": "Server is running. Use a valid API key with X-API-Key header to access protected endpoints.",
        "endpoints": {
            "public": ["/health", "/api/test"],
            "protected": ["/api/memories", "/api/auth/keys", "/api/projects"],
        },
    }


# ==================== Auth ====================


@app.post("/api/auth/login")
@limiter.limit("10/minute")
def login(request: Request, data: dict = Body(...)):
    token = admin_login(data.get("username"), data.get("password"))
    if not token:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    return {"token": token}


@app.post("/api/auth/verify")
@limiter.limit("60/minute")
def verify_token(request: Request, _admin: str = Depends(require_admin_token)):
    """Verify that the admin token is valid."""
    return {"status": "ok", "message": "Token is valid"}


@app.post("/api/auth/keys")
@limiter.limit("30/minute")
def create_key(request: Request, data: dict = Body(...), _admin: str = Depends(require_admin_token)):
    return create_api_key(data.get("label", ""))


@app.get("/api/auth/keys")
@limiter.limit("60/minute")
def get_keys(request: Request, _admin: str = Depends(require_admin_token)):
    return list_api_keys()


@app.post("/api/auth/keys/{key_id}/rotate")
@limiter.limit("30/minute")
def rotate_key(request: Request, key_id: str, _admin: str = Depends(require_admin_token)):
    result = rotate_api_key(key_id)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@app.delete("/api/auth/keys/{key_id}")
@limiter.limit("30/minute")
def delete_key(request: Request, key_id: str, _admin: str = Depends(require_admin_token)):
    result = revoke_api_key(key_id)
    if not result:
        raise HTTPException(status_code=404, detail="API key not found")
    return {"message": "API key revoked"}


# ==================== User Memories ====================


@app.post("/api/memories")
@limiter.limit("120/minute")
def add_memory(request: Request, data: dict = Body(...), key: str = Depends(require_api_key)):
    content = data.get("content", "")
    if not content:
        raise HTTPException(status_code=400, detail="content is required")
    project_name = data.get("project_name", "default")
    client_name = data.get("client_name", "")
    metadata = data.get("metadata", {})

    api_key_label = ""
    key_info = get_api_key_info(key)
    if key_info:
        api_key_label = key_info["label"]

    return memory_add(project_name, content, metadata,
                      client_name=client_name, api_key_label=api_key_label)


@app.post("/api/memories/test")
@limiter.limit("120/minute")
def add_memory_test(request: Request, data: dict = Body(...), key: str = Depends(require_api_key)):
    content = data.get("content", "")
    if not content:
        raise HTTPException(status_code=400, detail="content is required")
    project_name = data.get("project_name", "default")
    client_name = data.get("client_name", "")
    metadata = data.get("metadata", {})

    api_key_label = ""
    key_info = get_api_key_info(key)
    if key_info:
        api_key_label = key_info["label"]

    vector = embed(content)
    return db_add_memory(project_name, content, vector, metadata,
                         client_name=client_name, api_key_label=api_key_label)


@app.get("/api/memories")
@limiter.limit("120/minute")
def list_memories(
    request: Request,
    limit: int = 50,
    offset: int = 0,
    project_name: Optional[str] = Query(None, description="Project name filter, omit for all projects"),
    kinds: Optional[str] = Query(None, description="Comma-separated memory kinds"),
    client_name: Optional[str] = Query(None, description="Filter by client name (ILIKE)"),
    source: Optional[str] = Query(None, description="Filter by source (chat, upload, etc.)"),
    api_key_label: Optional[str] = Query(None, description="Filter by API key label (ILIKE)"),
    status: Optional[str] = Query(None, description="Filter by status: all, active, draft, deprecated"),
    _key: str = Depends(require_api_key),
):
    memory_kinds = None
    if kinds:
        memory_kinds = [k.strip() for k in kinds.split(",") if k.strip()]
    return memory_list(project_name, limit, offset,
                       memory_kinds=memory_kinds,
                       client_name=client_name, source=source,
                       api_key_label=api_key_label, status=status)


@app.get("/api/memories/search")
@limiter.limit("120/minute")
def search_memories(
    request: Request,
    q: str,
    limit: int = 5,
    project_name: str = Query("default"),
    kinds: Optional[str] = Query(None, description="Comma-separated memory kinds"),
    client_name: Optional[str] = Query(None, description="Filter by client name (ILIKE)"),
    source: Optional[str] = Query(None, description="Filter by source (chat, upload, etc.)"),
    api_key_label: Optional[str] = Query(None, description="Filter by API key label (ILIKE)"),
    status: Optional[str] = Query(None, description="Filter by status: all, active, draft, deprecated"),
    _key: str = Depends(require_api_key),
):
    memory_kinds = None
    if kinds:
        memory_kinds = [k.strip() for k in kinds.split(",") if k.strip()]

    results = memory_search(project_name=project_name, query=q, limit=limit,
                            memory_kinds=memory_kinds,
                            client_name=client_name, source=source,
                            api_key_label=api_key_label, status=status)
    return {
        "results": results
    }


@app.post("/api/memories/{memory_id}/feedback")
@limiter.limit("60/minute")
def feedback_memory(
    request: Request,
    memory_id: str,
    data: dict = Body(...),
    _key: str = Depends(require_api_key),
):
    rating = data.get("rating", 0)

    if rating not in (1, -1):
        raise HTTPException(status_code=400, detail="rating must be 1 (good) or -1 (bad)")

    result = memory_feedback(memory_id, rating)
    if result is None:
        raise HTTPException(status_code=404, detail="Memory not found")

    return {
        "id": str(result["id"]),
        "content": result["content"],
        "credibility": float(result["credibility"]),
        "use_count": int(result["use_count"]),
        "success_count": int(result["success_count"]),
        "fail_count": int(result["fail_count"]),
        "message": "Feedback applied",
    }


@app.delete("/api/memories/{memory_id}")
@limiter.limit("60/minute")
def delete_memory(
    request: Request,
    memory_id: str,
    project_name: str = Query("default"),
    _key: str = Depends(require_api_key),
):
    result = memory_delete(project_name, memory_id)
    if not result:
        raise HTTPException(status_code=404, detail="Memory not found")
    return {"message": "Memory deleted"}


@app.delete("/api/memories")
@limiter.limit("30/minute")
def delete_all_memories(
    request: Request,
    project_name: str = Query("default"),
    _key: str = Depends(require_api_key),
):
    count = memory_delete_all(project_name)
    return {"message": f"Deleted {count} memories", "count": count}


@app.post("/api/memories/philosophy")
@limiter.limit("60/minute")
def add_philosophy(request: Request, data: dict = Body(...), key: str = Depends(require_api_key)):
    content = data.get("content", "")
    if not content:
        raise HTTPException(status_code=400, detail="content is required")
    project_name = data.get("project_name", "default")
    client_name = data.get("client_name", "")
    metadata = data.get("metadata", {})
    api_key_label = ""
    key_info = get_api_key_info(key)
    if key_info:
        api_key_label = key_info["label"]
    return memory_add_philosophy(project_name, content, metadata,
                                 client_name=client_name, api_key_label=api_key_label)


@app.post("/api/memories/decision")
@limiter.limit("60/minute")
def add_decision(request: Request, data: dict = Body(...), key: str = Depends(require_api_key)):
    decision = data.get("decision", "")
    if not decision:
        raise HTTPException(status_code=400, detail="decision is required")
    project_name = data.get("project_name", "default")
    rationale = data.get("rationale", "")
    alternatives = data.get("alternatives", "")
    client_name = data.get("client_name", "")
    metadata = data.get("metadata", {})
    api_key_label = ""
    key_info = get_api_key_info(key)
    if key_info:
        api_key_label = key_info["label"]
    return memory_add_decision(project_name, decision, rationale, alternatives, metadata,
                               client_name=client_name, api_key_label=api_key_label)


@app.post("/api/memories/episodic")
@limiter.limit("60/minute")
def add_episodic(request: Request, data: dict = Body(...), key: str = Depends(require_api_key)):
    content = data.get("content", "")
    if not content:
        raise HTTPException(status_code=400, detail="content is required")
    project_name = data.get("project_name", "default")
    client_name = data.get("client_name", "")
    metadata = data.get("metadata", {})
    api_key_label = ""
    key_info = get_api_key_info(key)
    if key_info:
        api_key_label = key_info["label"]
    return memory_add_episodic(project_name, content, metadata,
                               client_name=client_name, api_key_label=api_key_label)


# ==================== Project Knowledge ====================


@app.get("/api/projects")
@limiter.limit("60/minute")
def list_projects(
    request: Request,
    limit: int = 50,
    offset: int = 0,
    _key: str = Depends(require_api_key),
):
    """List all projects."""
    return memory_list_projects(limit, offset)


@app.post("/api/projects/{project_name}/documents")
@limiter.limit("60/minute")
def upload_project_document(
    request: Request,
    project_name: str,
    data: dict = Body(...),
    key: str = Depends(require_api_key),
):
    """
    Upload a project document (Markdown).
    Body: {"content": "...", "title": "...", "metadata": {}}
    """
    content = data.get("content", "")
    if not content:
        raise HTTPException(status_code=400, detail="content is required")

    title = data.get("title", "")
    extra_meta = data.get("metadata", {})

    api_key_label = ""
    key_info = get_api_key_info(key)
    if key_info:
        api_key_label = key_info["label"]

    project = ensure_project(project_name)
    result = upsert_project_document(
        project_id=str(project["id"]),
        content=content,
        title=title,
        client_name="",
        api_key_label=api_key_label,
        metadata=extra_meta,
    )
    return result


@app.get("/api/projects/{project_name}/documents")
@limiter.limit("60/minute")
def get_project_documents(
    request: Request,
    project_name: str,
    limit: int = 50,
    offset: int = 0,
    status: Optional[str] = Query(None, description="Filter by status: all, active, draft, deprecated"),
    _key: str = Depends(require_api_key),
):
    """List documents in a project."""
    project = ensure_project(project_name)
    result = list_project_documents(str(project["id"]), limit, offset, status=status)
    result["project"] = project
    return result


@app.post("/api/projects/{project_name}/search")
@limiter.limit("120/minute")
def search_project_memories(
    request: Request,
    project_name: str,
    data: dict = Body(...),
    _key: str = Depends(require_api_key),
):
    """Search project knowledge memories."""
    q = data.get("q", "")
    if not q:
        raise HTTPException(status_code=400, detail="q is required")
    limit = data.get("limit", 5)
    kinds = data.get("kinds", None)
    client_name = data.get("client_name", None)
    source = data.get("source", None)
    api_key_label = data.get("api_key_label", None)
    status = data.get("status", None)

    project = ensure_project(project_name)

    memory_kinds = None
    if kinds:
        if isinstance(kinds, str):
            memory_kinds = [k.strip() for k in kinds.split(",") if k.strip()]
        elif isinstance(kinds, list):
            memory_kinds = kinds

    results = memory_search(
        project_id=str(project["id"]),
        query=q,
        limit=limit,
        memory_kinds=memory_kinds,
        client_name=client_name,
        source=source,
        api_key_label=api_key_label,
        status=status,
    )
    return {"results": results}


@app.delete("/api/projects/{project_name}/documents/{memory_id}")
@limiter.limit("60/minute")
def delete_project_document(
    request: Request,
    project_name: str,
    memory_id: str,
    _key: str = Depends(require_api_key),
):
    """Delete a project document chunk by ID, or all chunks if query param whole_doc=true."""
    project = ensure_project(project_name)
    whole_doc = request.query_params.get("whole_doc", "false").lower() == "true"
    if whole_doc:
        deleted = memory_delete_project_document(str(project["id"]), memory_id)
        if deleted == 0:
            raise HTTPException(status_code=404, detail="Document not found")
        return {"message": f"Deleted {deleted} chunks", "deleted_count": deleted}
    else:
        result = memory_delete_project(str(project["id"]), memory_id)
        if not result:
            raise HTTPException(status_code=404, detail="Memory not found")
        return {"message": "Memory deleted"}


@app.get("/api/projects/{project_name}/documents/{doc_id}")
@limiter.limit("60/minute")
def get_project_document_detail(
    request: Request,
    project_name: str,
    doc_id: str,
    _key: str = Depends(require_api_key),
):
    """Get document detail with all chunks."""
    project = ensure_project(project_name)
    result = memory_get_project_document_detail(str(project["id"]), doc_id)
    if not result:
        raise HTTPException(status_code=404, detail="Document not found")
    return result


@app.post("/api/projects")
@limiter.limit("30/minute")
def create_project(
    request: Request,
    data: dict = Body(...),
    _key: str = Depends(require_api_key),
):
    """Create a new project."""
    name = data.get("name", "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="name is required")
    description = data.get("description", "")
    existing = db_get_project_by_name(name)
    if existing:
        raise HTTPException(status_code=409, detail=f"Project '{name}' already exists")
    project = db_create_project(name, description)
    return {
        "id": str(project["id"]),
        "name": project["name"],
        "description": project.get("description", ""),
        "created_at": project["created_at"].isoformat() if project.get("created_at") else None,
    }


@app.delete("/api/projects/{project_name}")
@limiter.limit("30/minute")
def delete_project(
    request: Request,
    project_name: str,
    _key: str = Depends(require_api_key),
):
    """Delete a project and all its associated memories."""
    project = db_get_project_by_name(project_name)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if project_name == "default":
        raise HTTPException(status_code=403, detail="Cannot delete the default project")
    result = memory_delete_project(str(project["id"]))
    if not result:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"message": f"Project '{project_name}' deleted"}


# ==================== Error Handlers ====================


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    logger.warning(f"HTTP {exc.status_code}: {exc.detail} - {request.method} {request.url}")
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail}
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled exception: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"}
    )


if __name__ == "__main__":
    import uvicorn
    logger.info("Starting server...")
    uvicorn.run(app, host="0.0.0.0", port=80)