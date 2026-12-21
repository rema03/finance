from __future__ import annotations

from pathlib import Path
from typing import Callable

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture
def make_client(tmp_path: Path) -> Callable[..., TestClient]:
    def _factory(
        *,
        app_password: str | None = None,
        auth_secret: str | None = "test-secret-key-for-jimin-finance-123456",
        with_web_dist: bool = False,
    ) -> TestClient:
        web_dist = tmp_path / "web_dist"
        if with_web_dist:
            web_dist.mkdir(parents=True, exist_ok=True)
            (web_dist / "index.html").write_text("<!doctype html><title>지민 가계부</title>", encoding="utf-8")
            (web_dist / "manifest.webmanifest").write_text('{"name":"지민 가계부"}', encoding="utf-8")

        settings = Settings(
            db_path=tmp_path / "finance.db",
            backup_dir=tmp_path / "backups",
            web_dist_dir=web_dist,
            app_password=app_password,
            auth_secret=auth_secret,
            cors_origins=["http://localhost:5173"],
        )
        app = create_app(settings)
        return TestClient(app)

    return _factory


@pytest.fixture
def authed_client(make_client: Callable[..., TestClient]) -> tuple[TestClient, str]:
    client = make_client()
    res = client.post("/api/v1/auth/setup", json={"password": "test-pass-2026"})
    assert res.status_code == 200
    token = res.json()["token"]
    return client, token
