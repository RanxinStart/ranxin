"""
Authentication module for ranxin-agent-memory.
Simple admin login + API Key management.
"""
import hashlib
import hmac
import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
import jwt
import requests
from fastapi import HTTPException, Request
from psycopg2.extras import RealDictCursor

from src.core.config import (
    ADMIN_USER, ADMIN_PASS, JWT_SECRET, JWT_ALGORITHM, JWT_EXPIRE_HOURS, JWT_ISSUER,
    CONTROL_URL,
)
from src.core.database import get_db_conn, put_db_conn

logger = logging.getLogger(__name__)

# 启动时检查密码配置安全性
if ADMIN_PASS.startswith("$2"):
    logger.info("ADMIN_PASS is bcrypt hash, using bcrypt.checkpw for verification")
else:
    logger.warning(
        "ADMIN_PASS is plaintext, using hmac.compare_digest (constant-time). "
        "Consider switching to bcrypt hash (starts with $2) for better security. "
        "(Unified auth via control takes precedence; this is only a fallback.)"
    )


def _hash_key(key: str) -> str:
    """Hash API key for storage."""
    return hashlib.sha256(key.encode()).hexdigest()


def _generate_key() -> tuple[str, str]:
    """Generate a random API key. Returns (key, prefix)."""
    key = secrets.token_urlsafe(32)
    prefix = key[:12]
    return key, prefix


def _login_via_control(username: str, password: str) -> Optional[str]:
    """代理调用 ranxin-control 统一鉴权中心登录。

    成功返回 control 签发的 JWT（从 Set-Cookie 提取 auth_token），
    失败返回 None。control 不可达时抛异常由调用方处理。

    这样可以保证：
    - control 的 super_admin 账号可登录本服务
    - 在 control 创建的任何账号都可登录本服务
    - 用户管理统一在 control 完成
    """
    control_login_url = f"{CONTROL_URL.rstrip('/')}/api/auth/login"
    resp = requests.post(
        control_login_url,
        json={"username": username, "password": password},
        timeout=5,
    )

    # control 登录失败（401 凭证错误 / 429 限流等）
    if not resp.ok:
        logger.warning(
            f"Control unified auth rejected login for user '{username}': "
            f"status={resp.status_code} body={resp.text[:200]}"
        )
        return None

    # 从 Set-Cookie 提取 auth_token
    for cookie in resp.headers.get("Set-Cookie", "").split(","):
        for part in cookie.split(";"):
            part = part.strip()
            if part.startswith("auth_token="):
                token = part[len("auth_token="):]
                logger.info(
                    f"User '{username}' logged in via control unified auth"
                )
                return token

    logger.error(
        f"Control login success but no auth_token cookie found. "
        f"Headers: {dict(resp.headers)}"
    )
    return None


def _login_local_fallback(username: str, password: str) -> Optional[str]:
    """本地账号回退登录（仅当 control 不可达时使用）。

    使用恒定时间比较防止时序攻击：
    - username: hmac.compare_digest
    - password: bcrypt.checkpw（若 ADMIN_PASS 为 bcrypt hash）或 hmac.compare_digest（明文兼容）
    """
    user_ok = hmac.compare_digest(username.encode(), ADMIN_USER.encode())

    if ADMIN_PASS.startswith("$2"):
        pass_ok = bcrypt.checkpw(password.encode(), ADMIN_PASS.encode())
    else:
        pass_ok = hmac.compare_digest(password.encode(), ADMIN_PASS.encode())

    if user_ok and pass_ok:
        expire = datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRE_HOURS)
        token = jwt.encode(
            {
                "sub": username,
                "user_id": 1,
                "role": "super_admin",
                "jti": str(uuid.uuid4()),
                "iss": JWT_ISSUER,
                "exp": expire,
            },
            JWT_SECRET,
            algorithm=JWT_ALGORITHM,
        )
        logger.info(f"Admin login successful via local fallback for user: {username}")
        return token
    return None


def admin_login(username: str, password: str) -> Optional[str]:
    """Admin login. Returns JWT token if valid.

    优先调用 ranxin-control 统一鉴权中心登录（支持 control 管理的所有账号）；
    若 control 不可达（网络错误），回退到本地账号校验（仅 ADMIN_USER/ADMIN_PASS）。
    """
    # 优先：control 统一鉴权
    try:
        token = _login_via_control(username, password)
        if token:
            return token
        # control 返回 401/429，不再回退本地（避免本地账号绕过 control 限流）
        return None
    except requests.RequestException as e:
        # control 不可达，回退本地（降级方案）
        logger.warning(
            f"Control unified auth unavailable ({e}), falling back to local auth"
        )
        return _login_local_fallback(username, password)


def verify_admin_token(token: str) -> tuple[bool, str]:
    """Verify admin JWT token. Returns (is_valid, error_message).

    兼容两种 JWT 来源（JWT_SECRET 与 ranxin-control 共享即可互验）：
    1. agent-memory 本地签发：sub=username, role=super_admin, iss=ranxin-control
    2. ranxin-control 统一认证中心签发：sub=username, role=super_admin, iss=ranxin-control

    PyJWT 自动解析所有 claims 字段并校验 exp；缺失 user_id/role/jti 等字段不会崩溃。
    """
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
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

    # sub 为必填（control 与本地签发均包含），缺失才拒绝
    sub = payload.get("sub")
    if not sub:
        return False, "Missing token subject"

    # 可选校验 iss：仅当配置了 JWT_ISSUER 且 token 携带 iss 时才比对
    # （不强制要求 iss，避免兼容旧 token / 第三方签发场景崩溃）
    if JWT_ISSUER:
        iss = payload.get("iss")
        if iss and not hmac.compare_digest(str(iss).encode(), JWT_ISSUER.encode()):
            logger.warning(f"Admin token issuer mismatch: expected={JWT_ISSUER}, got={iss}")
            return False, "Invalid issuer"

    return True, ""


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