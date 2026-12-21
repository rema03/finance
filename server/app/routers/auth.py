from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response

from app.schemas import AuthStatusOut, AuthTokenOut, PasswordChangeIn, PasswordIn
from app.security import (
    SESSION_COOKIE_NAME,
    SESSION_TTL_SECONDS,
    AuthService,
    get_client_ip,
    require_auth,
    should_use_secure_cookie,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_session_cookie(response: Response, request: Request, token: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        path="/",
        max_age=SESSION_TTL_SECONDS,
        secure=should_use_secure_cookie(request),
    )


@router.get("/status", response_model=AuthStatusOut)
def auth_status(request: Request) -> AuthStatusOut:
    auth_service: AuthService = request.app.state.auth_service
    mode = auth_service.get_mode()
    authenticated = auth_service.is_authenticated(request)
    return AuthStatusOut(authenticated=authenticated, mode=mode)  # type: ignore[arg-type]


@router.post("/setup", response_model=AuthTokenOut)
def auth_setup(body: PasswordIn, request: Request, response: Response) -> AuthTokenOut:
    auth_service: AuthService = request.app.state.auth_service
    token, expires_at = auth_service.setup_password(body.password)
    _set_session_cookie(response, request, token)
    return AuthTokenOut(authenticated=True, token=token, expires_at=expires_at)


@router.post("/login", response_model=AuthTokenOut)
def auth_login(body: PasswordIn, request: Request, response: Response) -> AuthTokenOut:
    auth_service: AuthService = request.app.state.auth_service
    token, expires_at = auth_service.login(body.password, get_client_ip(request))
    _set_session_cookie(response, request, token)
    return AuthTokenOut(authenticated=True, token=token, expires_at=expires_at)


@router.post("/logout")
def auth_logout(request: Request, response: Response) -> dict[str, bool]:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value="",
        httponly=True,
        samesite="lax",
        path="/",
        max_age=0,
        secure=should_use_secure_cookie(request),
    )
    return {"ok": True}


@router.patch("/password", dependencies=[Depends(require_auth)])
def auth_change_password(body: PasswordChangeIn, request: Request) -> dict[str, bool]:
    auth_service: AuthService = request.app.state.auth_service
    auth_service.change_password(body.current_password, body.new_password)
    return {"ok": True}
