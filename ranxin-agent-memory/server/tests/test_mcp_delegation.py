"""Delegation checks are isolated from application startup, databases and model services."""
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
from starlette.requests import Request
from src.api import auth

class Response:
    ok = True
    def __init__(self, payload): self.payload = payload
    def json(self): return self.payload

def request(token):
    return Request({"type": "http", "method": "POST", "scheme": "http", "path": "/api/memories", "query_string": b"",
                    "server": ("test", 80), "headers": [(b"x-mcp-delegation", token.encode()), (b"x-api-key", b"service-key")]})

def test_delegation_identity_is_request_local_and_never_uses_service_fallback():
    def verify(url, json, timeout):
        return Response({"active": True, "sub": json["token"], "user_id": 42, "client_id": "test-client"})
    with patch.object(auth.requests, "post", side_effect=verify), patch.object(auth, "verify_api_key", side_effect=AssertionError("Root fallback forbidden")):
        def check(i):
            key = auth.get_auth_context(request(f"subject-{i}"))
            assert isinstance(key, auth.VerifiedMcpKey)
            assert auth.get_api_key_info(key)["label"] == f"subject-{i}"
        with ThreadPoolExecutor(max_workers=8) as executor:
            list(executor.map(check, range(32)))
    with patch.object(auth.requests, "post", return_value=Response({"active": False})), patch.object(auth, "verify_api_key", side_effect=AssertionError("fallback forbidden")):
        assert auth.get_auth_context(request("revoked")) is None

def test_control_failure_rejects_delegation():
    with patch.object(auth.requests, "post", side_effect=auth.requests.ConnectionError("isolated failure")):
        assert auth.get_auth_context(request("test")) is None
