"""
Embedder module using fastembed (BAAI/bge-small-zh-v1.5).
Local embeddings, 512 dimensions, no external API needed.
"""
import logging
import os
from typing import Optional

# 强行把 Hugging Face 的下载地址重定向到国内极速镜像
os.environ["HF_ENDPOINT"] = "https://hf-mirror.com"

from fastembed import TextEmbedding

from src.core.config import EMBEDDER_MODEL_NAME, EMBEDDER_MODEL_DIR

logger = logging.getLogger(__name__)

# Global embedder instance
_embedder: Optional[TextEmbedding] = None


def get_embedder() -> TextEmbedding:
    global _embedder
    if _embedder is None:
        os.makedirs(EMBEDDER_MODEL_DIR, exist_ok=True)

        _embedder = TextEmbedding(
            model_name=EMBEDDER_MODEL_NAME,
            cache_dir=EMBEDDER_MODEL_DIR,
        )
        logger.info(f"Embedder initialized: {EMBEDDER_MODEL_NAME}")
    return _embedder


def embed(text: str) -> list[float]:
    """Generate embedding for a single text (512 dimensions)."""
    embedder = get_embedder()
    results = list(embedder.embed([text]))
    arr = results[0] if results else [0.0] * 512
    return arr.tolist() if hasattr(arr, 'tolist') else list(arr)


def embed_batch(texts: list[str]) -> list[list[float]]:
    """Generate embeddings for multiple texts."""
    if not texts:
        return []
    embedder = get_embedder()
    return [arr.tolist() if hasattr(arr, 'tolist') else list(arr) for arr in embedder.embed(texts)]
