from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from app.config import Settings, get_settings
from app.db import init_db
from app.errors import AppError
from app.repositories.ledger_repo import LedgerRepository
from app.routers import auth, backup, categories, health, ledger, payment_methods, transactions
from app.security import AuthService


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or get_settings()
    init_db(cfg.db_path)

    app = FastAPI(
        title="지민 가계부 통합 API 서버",
        version="1.0.0",
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
    )

    app.state.settings = cfg
    app.state.auth_service = AuthService(cfg)
    app.state.ledger_repo = LedgerRepository(cfg.db_path, cfg.backup_dir)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(AppError)
    async def handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
        content: dict[str, object] = {"error": exc.message}
        if exc.code:
            content["code"] = exc.code
        return JSONResponse(status_code=exc.status_code, content=content)

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
        first = exc.errors()[0] if exc.errors() else None
        detail = first.get("msg") if isinstance(first, dict) else "요청 형식이 올바르지 않습니다."
        return JSONResponse(
            status_code=400,
            content={"error": f"입력 값이 올바르지 않습니다: {detail}", "code": "VALIDATION_ERROR"},
        )

    api_v1 = APIRouter(prefix="/api/v1")
    api_v1.include_router(health.router)
    api_v1.include_router(auth.router)
    api_v1.include_router(ledger.router)
    api_v1.include_router(transactions.router)
    api_v1.include_router(categories.router)
    api_v1.include_router(payment_methods.router)
    api_v1.include_router(backup.router)
    app.include_router(api_v1)

    web_dist = cfg.web_dist_dir.resolve()

    @app.api_route(
        "/api/{rest:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        include_in_schema=False,
    )
    async def api_not_found(rest: str) -> JSONResponse:
        return JSONResponse(
            status_code=404,
            content={"error": f"요청한 API 경로(/api/{rest})를 찾을 수 없습니다.", "code": "NOT_FOUND"},
        )

    @app.get("/", include_in_schema=False)
    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_web_spa(full_path: str = "") -> object:
        index_file = web_dist / "index.html"
        if not index_file.is_file():
            return JSONResponse(
                status_code=200,
                content={
                    "service": "jimin-finance-api",
                    "message": "웹 클라이언트가 아직 빌드되지 않았습니다. web/에서 'npm run build'를 실행하세요.",
                    "docs": "/api/docs",
                },
            )

        if full_path:
            candidate = (web_dist / full_path).resolve()
            if candidate.is_relative_to(web_dist) and candidate.is_file():
                return FileResponse(candidate)

        return FileResponse(index_file)

    return app

