"""
Configuration module for ranxin-agent-memory.
Centralizes all environment variables and settings.
"""
import os
from typing import Optional


# Database Configuration
POSTGRES_HOST = os.environ.get("POSTGRES_HOST", "postgres")
POSTGRES_PORT = os.environ.get("POSTGRES_PORT", "5432")
POSTGRES_USER = os.environ.get("POSTGRES_USER", "postgres")
POSTGRES_PASSWORD = os.environ.get("POSTGRES_PASSWORD", "postgres")
POSTGRES_DB = os.environ.get("POSTGRES_DB", "ranxin_memory")


# Admin Credentials
# ADMIN_PASS 支持两种形式：
# 1. bcrypt 哈希（以 $2 开头，推荐）— 通过 bcrypt.checkpw 恒定时间验证
# 2. 明文（兼容旧配置）— 通过 hmac.compare_digest 恒定时间比较，启动时 warn
ADMIN_USER = os.environ.get("ADMIN_USER", "ranxin")
ADMIN_PASS = os.environ.get("ADMIN_PASS", "ranxin")


# JWT Configuration
JWT_SECRET = os.environ.get("JWT_SECRET", "change-me-in-production")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_HOURS = 24


# LLM Configuration (using Anthropic SDK for MiniMax compatibility)
ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "")
ANTHROPIC_BASE_URL = os.environ.get("ANTHROPIC_BASE_URL", "https://api.minimaxi.com/anthropic")
MODEL_NAME = "MiniMax-M2.7"


# Embedder Configuration
EMBEDDER_MODEL_NAME = "BAAI/bge-small-zh-v1.5"
EMBEDDER_MODEL_DIR = "/models"


# Server Configuration
PORT = int(os.environ.get("PORT", "80"))

