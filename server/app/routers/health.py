from __future__ import annotations

from fastapi import APIRouter

from app.seed import utc_now_iso

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check() -> dict[str, object]:
    return {
        "ok": True,
        "service": "jimin-finance-api",
        "timestamp": utc_now_iso(),
    }
