from __future__ import annotations

from typing import Callable

from fastapi.testclient import TestClient


def test_setup_cookie_and_bearer_auth(make_client: Callable[..., TestClient]) -> None:
    client = make_client()

    status_res = client.get("/api/v1/auth/status")
    assert status_res.status_code == 200
    assert status_res.json() == {"authenticated": False, "mode": "setup_required"}

    # Unauthenticated protected API
    assert client.get("/api/v1/ledger").status_code == 401

    # Short password rejected
    assert client.post("/api/v1/auth/setup", json={"password": "123"}).status_code == 400

    # Valid setup issues both cookie and bearer token
    setup_res = client.post("/api/v1/auth/setup", json={"password": "my-password-1234"})
    assert setup_res.status_code == 200
    body = setup_res.json()
    assert body["authenticated"] is True
    token = body["token"]
    assert "." in token

    # Cookie auth works automatically on TestClient
    assert client.get("/api/v1/auth/status").json() == {"authenticated": True, "mode": "file"}
    assert client.get("/api/v1/ledger").status_code == 200

    # Logout clears cookie
    assert client.post("/api/v1/auth/logout").status_code == 200
    assert client.get("/api/v1/ledger").status_code == 401

    # Bearer token works without cookie (macOS native app flow)
    bearer_res = client.get("/api/v1/ledger", headers={"Authorization": f"Bearer {token}"})
    assert bearer_res.status_code == 200

    # Password change works with bearer auth
    change_fail = client.patch(
        "/api/v1/auth/password",
        headers={"Authorization": f"Bearer {token}"},
        json={"currentPassword": "wrong", "newPassword": "new-password-5678"},
    )
    assert change_fail.status_code == 400

    change_ok = client.patch(
        "/api/v1/auth/password",
        headers={"Authorization": f"Bearer {token}"},
        json={"currentPassword": "my-password-1234", "newPassword": "new-password-5678"},
    )
    assert change_ok.status_code == 200

    # Login with new password succeeds
    login_res = client.post("/api/v1/auth/login", json={"password": "new-password-5678"})
    assert login_res.status_code == 200


def test_env_password_mode_and_rate_limit(make_client: Callable[..., TestClient]) -> None:
    client = make_client(app_password="env-secret-password")

    assert client.get("/api/v1/auth/status").json() == {"authenticated": False, "mode": "env"}

    # 9 failures return 401, 10th triggers 429 lockout
    for _ in range(9):
        r = client.post("/api/v1/auth/login", json={"password": "wrong"})
        assert r.status_code == 401

    locked = client.post("/api/v1/auth/login", json={"password": "wrong"})
    assert locked.status_code == 429
    assert locked.json()["code"] == "RATE_LIMITED"

    # Even right password blocked while locked
    still_locked = client.post("/api/v1/auth/login", json={"password": "env-secret-password"})
    assert still_locked.status_code == 429
