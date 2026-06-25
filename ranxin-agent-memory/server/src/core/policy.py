"""Memory Policy Registry — assigns cognitive attributes to each memory_kind."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class DecayConfig:
    half_life_days: int
    enabled: bool


@dataclass(frozen=True)
class MemoryPolicy:
    memory_kind: str
    retrieval_priority: int  # 1-100
    decay: Optional[DecayConfig]
    system_inject: bool
    rerank_boost: float  # 0.0-2.0
    semantic_searchable: bool
    description: str


POLICY_REGISTRY: dict[str, MemoryPolicy] = {
    "user_fact": MemoryPolicy(
        memory_kind="user_fact",
        retrieval_priority=60,
        decay=None,
        system_inject=False,
        rerank_boost=1.0,
        semantic_searchable=True,
        description="长期用户事实（技术栈、习惯、身份）",
    ),
    "user_raw": MemoryPolicy(
        memory_kind="user_raw",
        retrieval_priority=20,
        decay=None,
        system_inject=False,
        rerank_boost=0.5,
        semantic_searchable=True,
        description="未提炼原始片段，低优先级",
    ),
    "project_chunk": MemoryPolicy(
        memory_kind="project_chunk",
        retrieval_priority=50,
        decay=None,
        system_inject=False,
        rerank_boost=1.0,
        semantic_searchable=True,
        description="项目文档块",
    ),
    "design_philosophy": MemoryPolicy(
        memory_kind="design_philosophy",
        retrieval_priority=100,
        decay=None,
        system_inject=True,
        rerank_boost=2.0,
        semantic_searchable=True,
        description="整体设计理念（宪法级）",
    ),
    "architecture_decision": MemoryPolicy(
        memory_kind="architecture_decision",
        retrieval_priority=80,
        decay=None,
        system_inject=False,
        rerank_boost=1.5,
        semantic_searchable=True,
        description="架构决策记录（类似 ADR）",
    ),
    "episodic_memory": MemoryPolicy(
        memory_kind="episodic_memory",
        retrieval_priority=15,
        decay=DecayConfig(half_life_days=7, enabled=True),
        system_inject=False,
        rerank_boost=0.3,
        semantic_searchable=True,
        description="短期工作上下文，自动衰减",
    ),
}

# Kind groupings
USER_KINDS = ["user_fact", "user_raw"]
PROJECT_KINDS = ["project_chunk"]
PHILOSOPHY_KINDS = ["design_philosophy"]
DECISION_KINDS = ["architecture_decision"]
EPISODIC_KINDS = ["episodic_memory"]

ALL_KINDS = USER_KINDS + PROJECT_KINDS + PHILOSOPHY_KINDS + DECISION_KINDS + EPISODIC_KINDS


def get_policy(kind: str) -> MemoryPolicy:
    """Return the policy for *kind*; raise ValueError if unregistered."""
    if kind not in POLICY_REGISTRY:
        raise ValueError(f"Unknown memory_kind: {kind!r}")
    return POLICY_REGISTRY[kind]


def validate_kind(kind: str) -> bool:
    """Return True if *kind* is registered in the policy registry."""
    return kind in POLICY_REGISTRY


def get_searchable_kinds() -> list[str]:
    """Return all kinds where semantic_searchable is True."""
    return [k for k, p in POLICY_REGISTRY.items() if p.semantic_searchable]


def get_injectable_kinds() -> list[str]:
    """Return all kinds where system_inject is True."""
    return [k for k, p in POLICY_REGISTRY.items() if p.system_inject]


def get_decay_factor(kind: str, age_days: float) -> float:
    """Return the decay factor for *kind* given its age in days.

    If decay is not enabled for the kind, returns 1.0.
    Otherwise returns 2^(-age_days / half_life_days).
    """
    policy = get_policy(kind)
    if policy.decay is None or not policy.decay.enabled:
        return 1.0
    return 2 ** (-age_days / policy.decay.half_life_days)
