"""
Authentication module for ranxin-agent-memory.
Simple admin login + API Key management.
"""
import hashlib
import hmac
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
import jwt
from fastapi import HTTPException, Request
from psycopg2.extras import RealDictCursor

from src.core.config import ADMIN_USER, ADMIN_PASS, JWT_SECRET, JWT_ALGORITHM, JWT_EXPIRE_HOURS
from src.core.database import get_db_conn, put_db_conn

logger = logging.getLogger(__name__)

# 启动时检查密码配置安全性
if ADMIN_PASS.startswith("$2"):
    logger.info("ADMIN_PASS is bcrypt hash, using bcrypt.checkpw for verification")
else:
    logger.warning(
        "ADMIN_PASS is plaintext, using hmac.compare_digest (constant-time). "
        "Consider switching to bcrypt hash (starts with $2) for better security."
    )


def _hash_key(key: str) -> str:
    """Hash API key for storage."""
    return hashlib.sha256(key.encode()).hexdigest()


def _generate_key() -> tuple[str, str]:
    """Generate a random API key. Returns (key, prefix)."""
    key = secrets.token_urlsafe(32)
    prefix = key[:12]
    return key, prefix


def admin_login(username: str, password: str) -> Optional[str]:
    """Admin login. Returns JWT token if valid.

    使用恒定时间比较防止时序攻击：
    - username: hmac.compare_digest
    - password: bcrypt.checkpw（若 ADMIN_PASS 为 bcrypt hash）或 hmac.compare_digest（明文兼容）
    """
    # 恒定时间比较 username
    user_ok = hmac.compare_digest(username.encode(), ADMIN_USER.encode())

    # 密码验证：bcrypt hash 或明文恒定时间比较
    if ADMIN_PASS.startswith("$2"):
        pass_ok = bcrypt.checkpw(password.encode(), ADMIN_PASS.encode())
    else:
        pass_ok = hmac.compare_digest(password.encode(), ADMIN_PASS.encode())

    if user_ok and pass_ok:
        expire = datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRE_HOURS)
        token = jwt.encode(
            {"sub": "admin", "exp": expire},
            JWT_SECRET,
            algorithm=JWT_ALGORITHM,
        )
        logger.info(f"Admin login successful for user: {username}")
        return token
    logger.warning(f"Failed admin login attempt for user: {username}")
    return None


def verify_admin_token(token: str) -> tuple[bool, str]:
    """Verify admin JWT token. Returns (is_valid, error_message)."""
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("sub") != "admin":
            return False, "Invalid token subject"
        return True, ""
    except jwt.ExpiredSignatureError:
        logger.warning("Admin token expired")
        return False, "Token expired"
    except jwt.InvalidSignatureError:
        logger.warning("Admin token invalid signature")
        return False, "Invalid token"
    except jwt.DecodeError:
        logger.warning("Admin token decode error")
        return False, "Invalid token format"
    except jwt.InvalidTokenError as e:
        logger.warning(f"Admin token invalid: {e}")
        return False, "Invalid token"


def create_api_key(label: str = "") -> dict:
    """
    Create a new API key.
    Returns {"id": str, "key": str, "prefix": str}
    The full key is only shown once - store it securely.
    """
    key, prefix = _generate_key()
    key_hash = _hash_key(key)

    conn = get_db_conn()
    try:
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute(
            """
            INSERT INTO api_keys (key_prefix, key_hash, key_plain, label)
            VALUES (%s, %s, %s, %s)
            RETURNING id
            """,
            (prefix, key_hash, key, label),
        )
        result = cursor.fetchone()
        conn.commit()
        cursor.close()
        logger.info(f"Created new API key with prefix: {prefix}")
        return {
            "id": str(result["id"]),
            "key": key,
            "prefix": prefix,
            "label": label,
        }
    finally:
        put_db_conn(conn)


def list_api_keys() -> list[dict]:
    """List all API keys (with plaintext key)."""
    conn = get_db_conn()
    try:
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute(
            """
            SELECT id, key_prefix, key_plain, label, last_used_at, revoked_at, created_at
            FROM api_keys
            WHERE revoked_at IS NULL
            ORDER BY created_at DESC
            """
        )
        results = cursor.fetchall()
        cursor.close()
        return [dict(r) for r in results]
    finally:
        put_db_conn(conn)


def rotate_api_key(key_id: str) -> dict:
    """
    Rotate (regenerate) an API key.
    Revokes the old key and creates a new one.
    Returns the new key details (full key shown only once!).
    """
    conn = get_db_conn()
    try:
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute(
            "SELECT id, label FROM api_keys WHERE id = %s AND revoked_at IS NULL",
            (key_id,),
        )
        existing = cursor.fetchone()
        if not existing:
            cursor.close()
            logger.warning(f"API key not found for rotation: {key_id}")
            return {"error": "API key not found or already revoked"}

        cursor.execute(
            "UPDATE api_keys SET revoked_at = NOW() WHERE id = %s",
            (key_id,),
        )
        conn.commit()

        new_key, new_prefix = _generate_key()
        new_key_hash = _hash_key(new_key)
        cursor.execute(
            """
            INSERT INTO api_keys (key_prefix, key_hash, key_plain, label)
            VALUES (%s, %s, %s, %s)
            RETURNING id
            """,
            (new_prefix, new_key_hash, new_key, existing["label"]),
        )
        result = cursor.fetchone()
        conn.commit()
        cursor.close()
        logger.info(f"Rotated API key {key_id} to new prefix: {new_prefix}")
        return {
            "id": str(result["id"]),
            "key": new_key,  # Only returned once!
            "prefix": new_prefix,
            "label": existing["label"],
        }
    finally:
        put_db_conn(conn)


def revoke_api_key(key_id: str) -> bool:
    """Revoke an API key."""
    conn = get_db_conn()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE api_keys SET revoked_at = NOW()
            WHERE id = %s AND revoked_at IS NULL
            """,
            (key_id,),
        )
        updated = cursor.rowcount > 0
        conn.commit()
        cursor.close()
        if updated:
            logger.info(f"Revoked API key: {key_id}")
        return updated
    finally:
        put_db_conn(conn)


def verify_api_key(key: str) -> bool:
    """
    Verify an API key.
    Returns True if valid and not revoked.
    Also updates last_used_at.
    """
    key_hash = _hash_key(key)

    conn = get_db_conn()
    try:
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute(
            """
            SELECT id FROM api_keys
            WHERE key_hash = %s AND revoked_at IS NULL
            """,
            (key_hash,),
        )
        result = cursor.fetchone()

        if result:
            cursor.execute(
                "UPDATE api_keys SET last_used_at = NOW() WHERE id = %s",
                (result["id"],),
            )
            conn.commit()

        cursor.close()
        return result is not None
    finally:
        put_db_conn(conn)


def get_api_key_info(key: str) -> Optional[dict]:
    """
    Get API key info (label, prefix, id) from the raw key.
    Returns None if key is invalid/revoked.
    """
    key_hash = _hash_key(key)

    conn = get_db_conn()
    try:
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute(
            """
            SELECT id, key_prefix, label
            FROM api_keys
            WHERE key_hash = %s AND revoked_at IS NULL
            """,
            (key_hash,),
        )
        result = cursor.fetchone()
        cursor.close()
        if result:
            return {
                "id": str(result["id"]),
                "prefix": result["key_prefix"],
                "label": result["label"] or result["key_prefix"],
            }
        return None
    finally:
        put_db_conn(conn)


def get_auth_context(request: Request) -> Optional[str]:
    """
    Extract auth from request.
    Supports:
    1. X-API-Key header (API key)
    2. Authorization: Bearer <key> (API key)
    3. Authorization: Bearer <jwt> (Admin JWT)
    Returns the key or token if valid.
    """
    # Check X-API-Key header first
    api_key = request.headers.get("X-API-Key")
    if api_key:
        if verify_api_key(api_key):
            return api_key

    # Check Authorization header
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        token = auth[7:]
        
        # Try as API Key first
        if verify_api_key(token):
            return token
        
        # Try as Admin JWT
        is_valid, _ = verify_admin_token(token)
        if is_valid:
            return token

    return None


def require_api_key(request: Request) -> str:
    """Dependency that requires a valid API key OR admin JWT."""
    key = get_auth_context(request)
    if not key:
        logger.warning(f"Invalid or missing auth from {request.client.host if request.client else 'unknown'}")
        raise HTTPException(status_code=401, detail="Invalid or missing API key or admin token")
    return key


def require_admin_token(request: Request) -> str:
    """Dependency that requires a valid admin JWT token."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        logger.warning(f"Missing auth header from {request.client.host if request.client else 'unknown'}")
        raise HTTPException(status_code=401, detail="Missing admin token")

    token = auth[7:]
    is_valid, error_msg = verify_admin_token(token)
    if not is_valid:
        logger.warning(f"Failed admin token verification from {request.client.host if request.client else 'unknown'}: {error_msg}")
        raise HTTPException(status_code=401, detail=error_msg or "Invalid or expired admin token")

    return token