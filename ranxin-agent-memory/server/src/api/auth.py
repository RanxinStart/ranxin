"""
Authentication module for ranxin-agent-memory.
Simple admin login + unified API Key verification (via ranxin-control).
"""
import hmac
import logging
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
import jwt
import requests
from fastapi import HTTPException, Request

from src.core.config import (
    ADMIN_USER, ADMIN_PASS, JWT_SECRET, JWT_ALGORITHM, JWT_EXPIRE_HOURS, JWT_ISSUER,
    CONTROL_URL,
)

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

# API Key 校验结果短时缓存（key -> (info, 过期时间戳)）。
# control 侧 verify 会对所有未吊销 key 逐个 bcrypt 比对，成本较高；
# 同一请求内 require_api_key + get_api_key_info 会校验两次，缓存可去重。
_API_KEY_CACHE_TTL_SECONDS = 60.0
_api_key_cache: dict[str, tuple[dict, float]] = {}


def _verify_api_key_via_control(key: str) -> Optional[dict]:
    """调用 ranxin-control 统一鉴权中心校验明文 API Key。

    与 blog（ranxin-view）保持一致：POST {CONTROL_URL}/api/api-keys/verify，
    期望响应 {"success":true,"data":{"valid":true,"client_name":"<客户端名>"}}。

    返回 {"client_name": ...} 表示有效；无效或 control 不可达返回 None。
    有效结果缓存 60 秒，吊销最迟 60 秒内生效。
    """
    now = time.monotonic()
    cached = _api_key_cache.get(key)
    if cached is not None and cached[1] > now:
        return cached[0]

    verify_url = f"{CONTROL_URL.rstrip('/')}/api/api-keys/verify"
    try:
        resp = requests.post(verify_url, json={"api_key": key}, timeout=5)
    except requests.RequestException as e:
        logger.warning(f"Control api-key verify unavailable ({e})")
        return None

    if not resp.ok:
        logger.warning(
            f"Control api-key verify rejected: status={resp.status_code} body={resp.text[:200]}"
        )
        return None

    data = resp.json().get("data", {})
    if not data.get("valid"):
        return None

    info = {"client_name": data.get("client_name", "")}
    _api_key_cache[key] = (info, now + _API_KEY_CACHE_TTL_SECONDS)
    return info


def verify_api_key(key: str) -> bool:
    """Verify an API key via ranxin-control unified auth center."""
    return _verify_api_key_via_control(key) is not None


class VerifiedMcpKey(str):
    """Immutable per-request identity; never stored in the process credential cache."""
    def __new__(cls, value: str, identity: dict):
        instance = super().__new__(cls, value)
        instance.identity = dict(identity)
        return instance


def get_api_key_info(key: str) -> Optional[dict]:
    """
    Get API key info (label, prefix, client_name) via control verify.
    Returns None if key is invalid/revoked.
    """
    if isinstance(key, VerifiedMcpKey):
        identity = key.identity
        return {"id": identity.get("user_id"), "prefix": "mcp", "label": identity.get("sub", ""),
                "client_name": identity.get("sub", ""), "user_id": identity.get("user_id"),
                "client_id": identity.get("client_id"), "actor": "mcp-service"}
    info = _verify_api_key_via_control(key)
    if not info:
        return None
    return {
        "id": "",
        "prefix": key[:8],
        "label": info["client_name"] or key[:8],
        "client_name": info["client_name"],
    }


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


def get_auth_context(request: Request) -> Optional[str]:
    """
    Extract auth from request (与 blog/ranxin-view 保持一致的双路径)：
    1. X-API-Key header → 调用 ranxin-control 统一鉴权中心校验（供 MCP 服务调用）
    2. Authorization: Bearer <jwt> → 本地共享密钥校验 admin JWT
    Returns the key or token if valid.
    """
    delegation = request.headers.get("X-MCP-Delegation")
    if delegation is not None:
        try:
            response = requests.post(f"{CONTROL_URL.rstrip('/')}/api/mcp/backend/verify",
                json={"token": delegation, "backend": "memory", "method": request.method, "path": request.url.path}, timeout=5)
            identity = response.json() if response.ok else {}
            if identity.get("active") is True:
                return VerifiedMcpKey("mcp-delegation", identity)
        except (requests.RequestException, ValueError):
            pass
        return None

    # Check X-API-Key header first
    api_key = request.headers.get("X-API-Key")
    if api_key:
        if verify_api_key(api_key):
            return api_key
        return None

    # Check Authorization header (admin JWT only)
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        token = auth[7:]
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
