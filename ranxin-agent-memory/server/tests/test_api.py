"""
Example tests for ranxin-agent-memory server.
To run: pytest tests/
"""
import pytest
from fastapi.testclient import TestClient
from datetime import datetime, timedelta, timezone
import jwt

from src.main import app
from src.core.config import JWT_SECRET, JWT_ALGORITHM

client = TestClient(app)


def test_health_endpoint():
    """Test the health check endpoint."""
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert "status" in data
    assert data["status"] == "ok"


def test_test_endpoint():
    """Test the public test endpoint."""
    response = client.get("/api/test")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["server"] == "ranxin-agent-memory"


def test_login_invalid_credentials():
    """Test login with invalid credentials."""
    response = client.post(
        "/api/auth/login",
        json={"username": "wrong", "password": "wrong"}
    )
    assert response.status_code == 401


def test_login_valid_credentials():
    """Test login with valid credentials."""
    response = client.post(
        "/api/auth/login",
        json={"username": "ranxin", "password": "ranxin"}
    )
    assert response.status_code == 200
    data = response.json()
    assert "token" in data
    assert len(data["token"]) > 0


def test_memories_endpoint_require_auth():
    """Test that memory endpoints require authentication."""
    response = client.get("/api/memories")
    assert response.status_code == 401


def test_verify_token_valid():
    """Test verifying a valid token."""
    # First get a token
    login_response = client.post(
        "/api/auth/login",
        json={"username": "ranxin", "password": "ranxin"}
    )
    token = login_response.json()["token"]

    # Verify the token
    response = client.post(
        "/api/auth/verify",
        headers={"Authorization": f"Bearer {token}"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["message"] == "Token is valid"


def test_verify_token_invalid_format():
    """Test verifying a token with invalid format."""
    response = client.post(
        "/api/auth/verify",
        headers={"Authorization": "Bearer invalid-token"}
    )
    assert response.status_code == 401
    assert "Invalid token" in response.json()["detail"]


def test_verify_token_expired():
    """Test verifying an expired token."""
    # Create an expired token
    expired_payload = {
        "sub": "admin",
        "exp": datetime.now(timezone.utc) - timedelta(hours=1)
    }
    expired_token = jwt.encode(expired_payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

    response = client.post(
        "/api/auth/verify",
        headers={"Authorization": f"Bearer {expired_token}"}
    )
    assert response.status_code == 401
    assert "expired" in response.json()["detail"].lower()


def test_verify_token_missing():
    """Test verifying without a token."""
    response = client.post("/api/auth/verify")
    assert response.status_code == 401
    assert "Missing" in response.json()["detail"]


def test_get_version():
    """Test getting version information."""
    response = client.get("/api/version")
    assert response.status_code == 200
    data = response.json()
    assert "version" in data
    assert "build_time" in data
    assert "server" in data
    assert data["server"] == "ranxin-agent-memory"

