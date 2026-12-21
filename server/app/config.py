from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Settings:
    db_path: Path
    backup_dir: Path
    web_dist_dir: Path
    app_password: str | None = None
    auth_secret: str | None = None
    port: int = 8000
    cors_origins: list[str] = field(default_factory=list)


def get_settings() -> Settings:
    raw_db = os.getenv("FINANCE_DB_PATH", "").strip()
    db_path = Path(raw_db).expanduser().resolve() if raw_db else (PROJECT_ROOT / "data" / "finance.db")

    raw_backup = os.getenv("FINANCE_BACKUP_DIR", "").strip()
    backup_dir = (
        Path(raw_backup).expanduser().resolve()
        if raw_backup
        else (db_path.parent / "backups")
    )

    raw_web = os.getenv("FINANCE_WEB_DIST", "").strip()
    web_dist_dir = (
        Path(raw_web).expanduser().resolve()
        if raw_web
        else (PROJECT_ROOT / "web" / "dist")
    )

    app_password = os.getenv("APP_PASSWORD")
    if app_password is not None:
        app_password = app_password.strip() or None

    auth_secret = os.getenv("AUTH_SECRET")
    if auth_secret is not None:
        auth_secret = auth_secret.strip() or None

    port = int(os.getenv("PORT", "8000"))

    raw_cors = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000",
    )
    cors_origins = [origin.strip() for origin in raw_cors.split(",") if origin.strip()]

    return Settings(
        db_path=db_path,
        backup_dir=backup_dir,
        web_dist_dir=web_dist_dir,
        app_password=app_password,
        auth_secret=auth_secret,
        port=port,
        cors_origins=cors_origins,
    )
