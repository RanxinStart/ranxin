"""
MCP Server for ranxin-agent-memory.
MCP 规范版本: 2025-11-25 (Streamable HTTP)

支持传输方式:
  - Streamable HTTP — 单一端点 POST /mcp (JSON-RPC) + GET /mcp (SSE)
  - Legacy HTTP+SSE    — GET /mcp/sse + POST /mcp/messages/ (MCP 2024-11-05)

路由表:
  POST /mcp            — Streamable HTTP JSON-RPC
  GET  /mcp            — SSE 流连接
  GET  /mcp/sse        — [Legacy] SSE 连接
  POST /mcp/messages/  — [Legacy] POST 消息

认证与标识 — 通过 HTTP 请求头传递:
  - X-API-Key:     API 密钥，用于认证（必需）
  - X-Client-Name: 客户端标识（推荐，如 "trae"、"cursor"）
  - X-User-ID:     用户唯一标识（推荐）

project_name 不再通过 URL 或 Header 传递 — 由 agent 在每次工具调用时主动传入。
这确保 agent 对每条记忆属于哪个项目做出明确的决策。

project_name 命名标准:
  - 使用项目根目录名称（如 "ranxin-agent-memory"）
  - 或使用项目正式名称 / 仓库名
  - 推荐小写+连字符格式，避免空格
  - 同一项目的所有调用必须保持一致

对话场景判断规则:
  - 日常闲聊 / 个人偏好 / 生活话题       → 不传 project_name
  - 正在某个项目中编写/修改代码            → 必须传入 project_name
  - 阅读/参考项目文档                     → 传入 project_name
  - 通用问题 / 笑话 / 无关话题            → 不传 project_name
  - 用户询问偏好/习惯                     → 不传 project_name

MCP 工具 — 语义分层工具集群:
  PersonalMemory 层:
    - remember_user_fact       添加用户/聊天记忆
    - search_user_memory       搜索个人用户记忆

  Knowledge 层:
    - store_project_knowledge  存储项目文档
    - search_project_knowledge 搜索项目知识

  Philosophy 层:
    - remember_design_philosophy  存储设计哲学/核心原则
    - load_design_philosophy      加载设计哲学

  Decision 层:
    - record_architecture_decision  记录架构决策
    - search_architecture_decision  搜索架构决策

  Episodic 层:
    - remember_episodic  存储短期工作上下文

  通用工具:
    - delete_memories    删除记忆
    - feedback_memory    信任度反馈
    - list_memories      列出记忆

  已弃用别名（仍可调用，建议迁移）:
    - add_memory           → 使用 remember_user_fact
    - add_project_document → 使用 store_project_knowledge
    - search_memories      → 使用专用搜索工具
"""
import contextvars
import json
import logging
import os
from typing import Optional
from urllib.parse import urlencode

import httpx
import uuid
import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.routing import APIRouter
from mcp.server.fastmcp import FastMCP
from mcp.server.sse import SseServerTransport
from mcp.server.streamable_http import StreamableHTTPServerTransport
from starlette.responses import Response

load_dotenv()

from mcp.server.streamable_http import TransportSecuritySettings
mcp = FastMCP(
    "ranxin-agent-memory-mcp",
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=False,
    ),
)

SERVER_BASE_URL = os.environ.get("MCP_SERVER_URL", "http://server:8000")

ALLOWED_ORIGINS = set(
    o.strip()
    for o in os.environ.get("MCP_ALLOWED_ORIGINS", "https://ranxin.cc:23598").split(",")
    if o.strip()
)

# 上下文变量 — 仅存储认证和身份信息，不包含 project_name
user_id_var: contextvars.ContextVar[str] = contextvars.ContextVar("user_id")
client_name_var: contextvars.ContextVar[str] = contextvars.ContextVar("client_name")
api_key_var: contextvars.ContextVar[str] = contextvars.ContextVar("api_key")

mcp_router = APIRouter(prefix="/mcp")


@mcp_router.get("/version")
def get_version():
    build_time = os.environ.get("BUILD_TIME", "-")
    return {"version": "1.1.0", "build_time": build_time}


sse = SseServerTransport("/mcp/messages/")


def _set_context_from_request(request: Request) -> None:
    """从 HTTP 请求头设置认证/身份上下文。project_name 不从 URL 或 Header 获取。"""
    client_name_var.set(request.headers.get("X-Client-Name", ""))
    user_id_var.set(request.headers.get("X-User-ID", ""))
    api_key = request.headers.get("X-API-Key", "")
    if api_key:
        api_key_var.set(api_key)


def _validate_origin(request: Request) -> bool:
    """校验 Origin Header 防止 DNS rebinding 攻击。
    规范要求 (MCP 2025-11-25, RFC 2119 MUST):
      - 无 Origin → 放行（本地代理、stdio 等）
      - Origin 在白名单 → 放行
      - Origin 不在白名单 → 拒绝"""
    origin = request.headers.get("Origin", "")
    if not origin:
        return True
    return origin in ALLOWED_ORIGINS


async def _call_server(method: str, path: str, json_data: Optional[dict] = None,
                       query_params: Optional[dict] = None) -> dict:
    url = f"{SERVER_BASE_URL}{path}"
    headers = {}
    key = api_key_var.get("") or os.environ.get("MCP_API_KEY", "")
    if key:
        headers["X-API-Key"] = key

    if query_params:
        qs = urlencode({k: v for k, v in query_params.items() if v is not None})
        url = f"{url}?{qs}"

    async with httpx.AsyncClient(timeout=30.0) as client:
        if method == "GET":
            response = await client.get(url, headers=headers)
        elif method == "POST":
            response = await client.post(url, headers=headers, json=json_data)
        elif method == "DELETE":
            response = await client.delete(url, headers=headers)
        else:
            return {"error": f"未知请求方法: {method}"}

        if response.status_code >= 400:
            detail = ""
            try:
                body = response.json()
                detail = body.get("detail", "")
            except Exception:
                pass
            return {"error": f"服务端错误: {response.status_code} {detail}".strip()}

        return response.json()


def _format_search_results(results: list, not_found_msg: str = "未找到相关记忆。") -> str:
    """Format search results into a readable string for MCP tool responses."""
    if not results:
        return not_found_msg

    lines = []
    for i, r in enumerate(results):
        mem_id = r.get("id", "")
        kind = r.get("memory_kind", "")[:12]
        cred = r.get("credibility", 1.0)
        sim = r.get("score", r.get("similarity", 0))
        content = r.get("content", "")
        lines.append(
            f"[{i+1}] id={mem_id} kind={kind} 可信度={cred:.2f} 相似度={sim:.2f}\n"
            f"    内容: {content}"
        )

    lines.append("")
    lines.append("提示: 可使用上述 id 值调用 delete_memories 删除或 feedback_memory 反馈信任度。")
    return "\n".join(lines)


# ==================== MCP 工具 ====================


@mcp.tool(description="""
  向系统添加一条新的用户/聊天记忆。

  【何时调用】
  - 每当用户分享关于自己的个人信息、偏好、习惯、观点、经历或生活相关的事实时调用。
  - 当用户明确要求你记住某件事时调用。
  - 即使是看似琐碎的事实（如 "我爱喝咖啡"、"我住在北京"）也是有价值的记忆，应该存储。

  【何时不调用】
  - 不要为纯粹的功能性/技术性项目讨论调用此工具，除非用户明确要求记住。
  - 不要为项目代码、文档或技术规范调用 — 这些应使用 store_project_knowledge。
  - 不要为设计理念或架构原则调用 — 这些应使用 remember_design_philosophy。
  - 不要为架构决策调用 — 这些应使用 record_architecture_decision。
  - 不要为短期工作上下文调用 — 这些应使用 remember_episodic。

  【参数说明】
  - text（必需）：要记住的文本或陈述。
  - infer（可选，默认 True）：True 时系统通过 LLM 提取关键事实；False 时原始文本原样存储。
  - project_name（可选，默认空）：此记忆关联的项目名称。
""")
async def remember_user_fact(text: str, infer: bool = True, project_name: str = "") -> str:
    pname = project_name or "default"
    client_name = client_name_var.get("")
    result = await _call_server("POST", "/api/memories", {
        "content": text,
        "project_name": pname,
        "client_name": client_name,
    })
    if "error" in result:
        return f"错误: {result['error']}"
    facts = result.get("facts", [])
    if facts:
        return f"已添加 {len(facts)} 条记忆/事实"
    return f"已添加记忆: {result.get('stored_content', text)[:80]}..."


@mcp.tool(description="""
  向项目知识库添加项目文档（Markdown 格式）。
  文档会被分块存储，支持后续语义搜索检索。

  【何时调用】
  - 用于存储项目规范、编码标准、架构文档、Runbook、README、API 文档等任何项目级知识。
  - 当用户明确分享或要求存储项目文档时调用。
  - 当用户描述了应该能在后续检索到的技术决策、模式或约定时调用。

  【何时不调用】
  - 个人用户记忆、偏好或事实 → 应使用 remember_user_fact。
  - 设计理念 → 应使用 remember_design_philosophy。
  - 架构决策（为什么选某个方案）→ 应使用 record_architecture_decision。
  - 单行代码 → 这些不是"文档"。

  【参数说明】
  - content（必需）：文档的完整 Markdown 文本。
  - title（可选）：文档的描述性标题。
  - project_name（必需）：此文档所属的项目名称。
""")
async def store_project_knowledge(content: str, title: str = "", project_name: str = "") -> str:
    if not project_name:
        return "错误: 项目文档必须指定 project_name。请使用项目根目录名或正式项目名。"
    result = await _call_server("POST", f"/api/projects/{project_name}/documents", {
        "content": content,
        "title": title,
    })
    if "error" in result:
        return f"错误: {result['error']}"
    chunks = result.get("chunks", [])
    return f"文档 '{title or '未命名'}' 已添加到项目 '{project_name}'，共 {len(chunks)} 个分块"


@mcp.tool(description="""
  搜索个人用户记忆和聊天事实。
  用于回答关于用户偏好、习惯、背景等问题。

  【参数说明】
  - query（必需）：自然语言搜索查询。
  - limit（可选，默认 5）：返回的最大结果数。
  - project_name（可选，默认空）：要搜索的项目名称。
""")
async def search_user_memory(query: str, limit: int = 5, project_name: str = "") -> str:
    pname = project_name or "default"
    result = await _call_server("GET", "/api/memories/search", query_params={
        "q": query,
        "limit": limit,
        "project_name": pname,
    })
    if "error" in result:
        return f"错误: {result['error']}"
    results = result.get("results", [])
    return _format_search_results(results)


@mcp.tool(description="""
  搜索项目文档和技术知识。
  用于回答关于项目架构、编码模式、文档等任何项目相关问题。

  【参数说明】
  - query（必需）：自然语言搜索查询。
  - limit（可选，默认 5）：返回的最大结果数。
  - project_name（必需）：要搜索的项目名称。
""")
async def search_project_knowledge(query: str, limit: int = 5, project_name: str = "") -> str:
    if not project_name:
        return "错误: 项目知识搜索必须指定 project_name。"
    result = await _call_server("POST", f"/api/projects/{project_name}/search", {
        "q": query,
        "limit": limit,
    })
    if "error" in result:
        return f"错误: {result['error']}"
    results = result.get("results", [])
    return _format_search_results(results)


@mcp.tool(description="""
  加载项目的设计哲学和核心原则。
  架构设计、技术选型、Agent 规划时必须调用。

  【参数说明】
  - project_name（可选，默认空）：要搜索的项目名称。
  - limit（可选，默认 10）：返回的最大结果数。
""")
async def load_design_philosophy(project_name: str = "", limit: int = 10) -> str:
    pname = project_name or "default"
    result = await _call_server("GET", "/api/memories", query_params={
        "limit": limit,
        "project_name": pname,
        "kinds": "design_philosophy",
    })
    if "error" in result:
        return f"错误: {result['error']}"
    memories = result.get("list", [])
    return _format_search_results(memories, not_found_msg="未找到相关设计哲学。")


@mcp.tool(description="""
  搜索架构决策记录，回答"为什么这样设计"时使用。

  【参数说明】
  - query（必需）：自然语言搜索查询。
  - limit（可选，默认 5）：返回的最大结果数。
  - project_name（可选，默认空）：要搜索的项目名称。
""")
async def search_architecture_decision(query: str, limit: int = 5, project_name: str = "") -> str:
    pname = project_name or "default"
    result = await _call_server("GET", "/api/memories/search", query_params={
        "q": query,
        "limit": limit,
        "project_name": pname,
        "kinds": "architecture_decision",
    })
    if "error" in result:
        return f"错误: {result['error']}"
    results = result.get("results", [])
    return _format_search_results(results, not_found_msg="未找到相关架构决策。")


@mcp.tool(description="""
  存储一条设计哲学/核心原则。只存全局性的、不应轻易改变的设计理念。

  【何时调用】
  - 用户明确表达了项目或系统的核心设计理念（如 "local-first"、"tool-first"）。
  - 用户说明了不应轻易改变的架构原则。

  【何时不调用】
  - 普通用户偏好 → 使用 remember_user_fact。
  - 具体技术决策 → 使用 record_architecture_decision。
  - 项目文档 → 使用 store_project_knowledge。

  【参数说明】
  - text（必需）：设计哲学的描述。
  - project_name（可选，默认空）：关联的项目名称。
""")
async def remember_design_philosophy(text: str, project_name: str = "") -> str:
    pname = project_name or "default"
    result = await _call_server("POST", "/api/memories/philosophy", {
        "content": text,
        "project_name": pname,
    })
    if "error" in result:
        return f"错误: {result['error']}"
    return f"已添加设计哲学: {text[:80]}..."


@mcp.tool(description="""
  记录一条架构决策（类似 ADR）。记录为什么选/不选某个技术方案。

  【何时调用】
  - 做出了重要的技术选型决策。
  - 用户说明了为什么选择或拒绝某个方案。

  【何时不调用】
  - 设计理念 → 使用 remember_design_philosophy。
  - 项目文档 → 使用 store_project_knowledge。

  【参数说明】
  - decision（必需）：决策内容（如 "使用 pgvector 而非 Pinecone"）。
  - rationale（可选）：决策原因。
  - alternatives（可选）：考虑过的替代方案。
  - project_name（可选，默认空）：关联的项目名称。
""")
async def record_architecture_decision(decision: str, rationale: str = "",
                                        alternatives: str = "", project_name: str = "") -> str:
    pname = project_name or "default"
    result = await _call_server("POST", "/api/memories/decision", {
        "decision": decision,
        "rationale": rationale,
        "alternatives": alternatives,
        "project_name": pname,
    })
    if "error" in result:
        return f"错误: {result['error']}"
    return f"已记录架构决策: {decision[:80]}..."


@mcp.tool(description="""
  存储短期工作上下文（会话记忆）。这类记忆会自动衰减，7天后权重降低。

  【何时调用】
  - 用户正在调试某个问题，需要记住当前工作上下文。
  - 用户描述了短期的工作状态或任务。

  【何时不调用】
  - 长期稳定的用户偏好 → 使用 remember_user_fact。
  - 项目文档 → 使用 store_project_knowledge。

  【参数说明】
  - text（必需）：短期上下文的描述。
  - project_name（可选，默认空）：关联的项目名称。
""")
async def remember_episodic(text: str, project_name: str = "") -> str:
    pname = project_name or "default"
    result = await _call_server("POST", "/api/memories/episodic", {
        "content": text,
        "project_name": pname,
    })
    if "error" in result:
        return f"错误: {result['error']}"
    return f"已添加短期工作上下文: {text[:80]}..."


@mcp.tool(description="""
  列出所有已存储的记忆。返回完整的记忆 ID，可用于后续的删除或信任度反馈操作。

  【两种列表模式】
  1. 用户记忆列表（list_project=False，默认）：
     列出个人用户记忆和聊天事实。

  2. 项目文档列表（list_project=True）：
     列出项目知识库中存储的文档。

  【参数说明】
  - limit（可选，默认 50）：返回的最大结果数。
  - list_project（可选，默认 False）：设为 True 时列出项目文档（而非用户记忆）。
  - project_name（可选，默认空）：限定到特定项目的记忆。

  【project_name 规则】
  - 项目文档列表（list_project=True）：必需 — 必须提供 project_name。
  - 用户记忆列表（list_project=False）：可选 — 传入可只看特定项目的记忆。
  - 必须保持 project_name 一致性。

  【后续操作】
  - 每条结果都包含完整的 ID，可直接用于：
    - delete_memories(memory_ids=["此id"]) — 删除该记忆
    - feedback_memory(memory_id="此id", rating=1) — 标记为有用
    - feedback_memory(memory_id="此id", rating=-1) — 标记为错误

  【示例】
  - "显示我所有的记忆" → list_memories(limit=50)
  - "my-app 项目有哪些文档？" → list_memories(list_project=True, project_name="my-app")
""")
async def list_memories(limit: int = 50, list_project: bool = False,
                        project_name: str = "") -> str:
    if list_project:
        pname = project_name or "default"
        result = await _call_server("GET", f"/api/projects/{pname}/documents", query_params={
            "limit": limit,
        })
        docs = result.get("list", [])
        if not docs:
            return "该项目暂无文档。"
        lines = []
        for i, d in enumerate(docs):
            lines.append(
                f"[{i+1}] doc_id={d.get('doc_id', '')} "
                f"分块数={d.get('chunk_count', 0)} "
                f"状态={d.get('status', 'active')} "
                f"标题={d.get('title', '未命名')}"
            )
        return "\n".join(lines)
    else:
        pname = project_name or "default"
        result = await _call_server("GET", "/api/memories", query_params={
            "limit": limit,
            "project_name": pname,
        })
    if "error" in result:
        return f"错误: {result['error']}"
    memories = result.get("list", [])
    if not memories:
        return "暂无存储的记忆。"

    lines = []
    for i, m in enumerate(memories[:20]):
        mem_id = m.get("id", "")
        kind = m.get("memory_kind", "")[:12]
        cred = m.get("credibility", 1.0)
        content = m.get("content", "")
        lines.append(
            f"[{i+1}] id={mem_id} kind={kind} 可信度={cred:.2f}\n"
            f"    内容: {content}"
        )

    lines.append("")
    lines.append("提示: 可使用上述 id 值调用 delete_memories 删除或 feedback_memory 反馈信任度。")
    return "\n".join(lines)


@mcp.tool(description="""
  根据记忆 ID 批量删除记忆。

  【参数说明】
  - memory_ids（必需）：要删除的记忆 ID 列表。ID 可从 list_memories 或 search_memories 的返回结果中获取。
  - project_name（可选，默认空）：删除操作的项目范围。不传则从默认范围删除。

  【project_name 规则】
  - 如果从特定项目的 list_memories 中获取的 ID，此处传入相同的 project_name。
  - 如果是通用的个人用户记忆，可省略 project_name。

  【示例】
  - 列出记忆后发现一条不需要的记忆，复制其 id：
    → delete_memories(memory_ids=["abc123def456..."])
  - 批量删除多条：
    → delete_memories(memory_ids=["id1...", "id2...", "id3..."])
""")
async def delete_memories(memory_ids: list[str], project_name: str = "") -> str:
    pname = project_name or "default"
    deleted = 0
    for mid in memory_ids:
        result = await _call_server("DELETE", f"/api/memories/{mid}", query_params={
            "project_name": pname,
        })
        if "error" not in result:
            deleted += 1
        else:
            result2 = await _call_server("DELETE", f"/api/projects/{pname}/documents/{mid}")
            if "error" not in result2:
                deleted += 1
    return f"已删除 {deleted} 条记忆"


@mcp.tool(description="""
  对记忆进行信任度反馈。当用户明确表示某条记忆有帮助或错误时调用此工具。
  此操作会调整记忆的可信度评分，影响未来的搜索排序。

  【何时调用】
  - 某条记忆帮助回答了用户的问题 → rating=1（有用/正确）
  - 用户明确说某条记忆是错误的或过时的 → rating=-1（错误/无用）
  - 不要对每次搜索结果都调用；仅在有明确的正面/负面信号时调用。

  【参数说明】
  - memory_id（必需）：记忆 ID，从 search_memories 或 list_memories 的返回结果中获取。
  - rating（必需）：1 表示有用/正确，-1 表示错误/无用。

  【示例】
  - search_memories 返回了一条有帮助的事实，复制其 id：
    → feedback_memory(memory_id="abc123...", rating=1)
  - 用户说 "之前你说的那个信息是错的"：
    → feedback_memory(memory_id="def456...", rating=-1)
""")
async def feedback_memory(memory_id: str, rating: int) -> str:
    result = await _call_server("POST", f"/api/memories/{memory_id}/feedback", {
        "rating": rating,
    })
    if "error" in result:
        return f"错误: {result['error']}"
    return (
        f"反馈已生效。记忆可信度: {result['credibility']:.2f} "
        f"(累计使用 {result['use_count']} 次，"
        f"{result['success_count']} 次好评 / {result['fail_count']} 次差评)"
    )


# ==================== 已弃用别名 ====================
# 以下工具保留向后兼容，调用会自动代理到新工具并附带迁移提示。
# 建议客户端迁移到对应新工具，未来版本可能移除。


@mcp.tool(description="""
  [已弃用] 请使用 remember_user_fact 代替。
  向系统添加一条新的用户/聊天记忆。

  【参数说明】
  - text（必需）：要记住的文本或陈述。
  - infer（可选，默认 True）：True 时系统通过 LLM 提取关键事实；False 时原始文本原样存储。
  - project_name（可选，默认空）：此记忆关联的项目名称。
""")
async def add_memory(text: str, infer: bool = True, project_name: str = "") -> str:
    logging.warning("add_memory 已弃用，请使用 remember_user_fact")
    result = await remember_user_fact(text=text, infer=infer, project_name=project_name)
    return f"[已弃用] add_memory 已更名为 remember_user_fact，请更新配置。\n{result}"


@mcp.tool(description="""
  [已弃用] 请使用 store_project_knowledge 代替。
  向项目知识库添加项目文档（Markdown 格式）。

  【参数说明】
  - content（必需）：文档的完整 Markdown 文本。
  - title（可选）：文档的描述性标题。
  - project_name（必需）：此文档所属的项目名称。
""")
async def add_project_document(content: str, title: str = "", project_name: str = "") -> str:
    logging.warning("add_project_document 已弃用，请使用 store_project_knowledge")
    result = await store_project_knowledge(content=content, title=title, project_name=project_name)
    return f"[已弃用] add_project_document 已更名为 store_project_knowledge，请更新配置。\n{result}"


@mcp.tool(description="""
  [已弃用] 请使用 search_user_memory / search_project_knowledge / load_design_philosophy / search_architecture_decision 代替。
  通过语义相似度搜索已存储的记忆。

  【参数说明】
  - query（必需）：自然语言搜索查询。
  - limit（可选，默认 5）：返回的最大结果数。
  - search_project（可选，默认 False）：设为 True 时搜索项目文档（而非用户记忆）。
  - project_name（可选，默认空）：要搜索的项目名称。
""")
async def search_memories(query: str, limit: int = 5,
                          search_project: bool = False,
                          project_name: str = "") -> str:
    logging.warning("search_memories 已弃用，请使用专用搜索工具")
    if search_project:
        pname = project_name or "default"
        result = await _call_server("POST", f"/api/projects/{pname}/search", {
            "q": query,
            "limit": limit,
        })
    else:
        pname = project_name or "default"
        result = await _call_server("GET", "/api/memories/search", query_params={
            "q": query,
            "limit": limit,
            "project_name": pname,
        })

    if "error" in result:
        return f"错误: {result['error']}"
    results = result.get("results", [])
    original_result = _format_search_results(results)
    return f"[已弃用] search_memories 已拆分为 search_user_memory / search_project_knowledge / load_design_philosophy / search_architecture_decision，请使用对应的专用搜索工具。\n{original_result}"


# ==================== 路由表 ====================
#  POST /mcp            — Streamable HTTP (MCP 2025-11-25)
#  GET  /mcp            — SSE 流连接 (MCP 2025-11-25)
#  GET  /mcp/sse        — [Legacy] SSE 连接 (MCP 2024-11-05)
#  POST /mcp/messages/  — [Legacy] POST 消息 (MCP 2024-11-05)


# ==================== Streamable HTTP (MCP 2025-11-25) ====================
# 路由由 setup_mcp_server() 中的 mcp.streamable_http_app() 动态注册
#   POST /mcp  → JSON-RPC 请求处理
#   GET  /mcp  → SSE 流推送
# 无需在此处添加显式路由函数。


# ==================== [Legacy] SSE 路由 (MCP 2024-11-05) ====================


@mcp_router.get("/sse")
async def handle_sse(request: Request):
    """[Legacy] GET /mcp/sse — 旧版 SSE 连接端点（Trae/Cursor）。
    project_name 不在 URL 中 — 由 agent 按工具调用传入。"""
    if not _validate_origin(request):
        return Response(
            content='{"jsonrpc":"2.0","error":{"code":-32001,"message":"Origin not allowed"},"id":null}',
            status_code=403,
            media_type="application/json",
        )
    _set_context_from_request(request)
    return await _run_sse(request)


async def _run_sse(request: Request):
    try:
        async with sse.connect_sse(
            request.scope,
            request.receive,
            request._send,
        ) as (read_stream, write_stream):
            await mcp._mcp_server.run(
                read_stream,
                write_stream,
                mcp._mcp_server.create_initialization_options(),
            )
    except Exception as e:
        import logging
        logging.getLogger(__name__).error(f"SSE 连接错误: {e}", exc_info=True)

    return Response()


@mcp_router.post("/messages/")
async def handle_messages(request: Request):
    """[Legacy] POST /mcp/messages/ — 处理旧版 HTTP+SSE POST 消息。"""
    if not _validate_origin(request):
        return Response(
            content='{"jsonrpc":"2.0","error":{"code":-32001,"message":"Origin not allowed"},"id":null}',
            status_code=403,
            media_type="application/json",
        )
    return await _handle_post_message(request)


async def _handle_post_message(request: Request):
    try:
        api_key = request.headers.get("X-API-Key", "")
        if api_key and not api_key_var.get(""):
            api_key_var.set(api_key)
        client_name = request.headers.get("X-Client-Name", "")
        if client_name and not client_name_var.get(""):
            client_name_var.set(client_name)
        user_id = request.headers.get("X-User-ID", "")
        if user_id and not user_id_var.get(""):
            user_id_var.set(user_id)

        body = await request.body()

        async def receive():
            return {"type": "http.request", "body": body, "more_body": False}

        async def send(message):
            return {}

        await sse.handle_post_message(request.scope, receive, send)
        return Response(content='{"status":"ok"}', media_type="application/json")
    except Exception as e:
        import logging
        logging.getLogger(__name__).error(f"POST 消息错误: {e}", exc_info=True)
        return Response(
            content='{"status":"error","message":"内部错误"}',
            status_code=500,
            media_type="application/json",
        )


# ==================== 应用初始化 ====================


def setup_mcp_server(app: FastAPI):
    mcp._mcp_server.name = "ranxin-agent-memory-mcp"
    # 将 session manager lifespan 合并到 FastAPI lifespan 中
    # 这样 FastAPI 启动时 session manager 的 task_group 会被初始化
    from contextlib import asynccontextmanager
    from functools import partial

    orig_lifespan = app.router.lifespan_context

    @asynccontextmanager
    async def combined_lifespan(app_obj):
        async with orig_lifespan(app_obj):
            async with mcp._session_manager.run():
                yield

    app.router.lifespan_context = combined_lifespan

    # MCP Streamable HTTP 路由（JSON-RPC + SSE）直接作为 Route 添加
    # 添加中间件，在每个请求到达前设置 api_key_var
    @app.middleware("http")
    async def set_api_key_middleware(request, call_next):
        from starlette.requests import Request
        req = Request(request.scope, request.receive)
        api_key = req.headers.get("X-API-Key", "")
        if api_key:
            api_key_var.set(api_key)
        client_name = req.headers.get("X-Client-Name", "")
        if client_name:
            client_name_var.set(client_name)
        user_id = req.headers.get("X-User-ID", "")
        if user_id:
            user_id_var.set(user_id)
        response = await call_next(request)
        return response

    mcp_asgi = mcp.streamable_http_app()
    for route in mcp_asgi.routes:
        app.add_route(route.path, route.endpoint, methods=route.methods, name=route.name)
    # REST 路由
    app.include_router(mcp_router)


app = FastAPI(title="ranxin-agent-memory MCP")
setup_mcp_server(app)


if __name__ == "__main__":
    port = int(os.environ.get("MCP_PORT", 8001))
    uvicorn.run(app, host="0.0.0.0", port=port)