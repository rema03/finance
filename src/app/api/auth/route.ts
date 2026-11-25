import { NextResponse } from "next/server";
import {
  getClientIp,
  isRequestAuthenticated,
  jsonError,
  parseJsonBody,
} from "@/lib/api-helpers";
import {
  SESSION_COOKIE_NAME,
  changeStoredPassword,
  createSessionToken,
  getAuthMode,
  getSessionCookieConfig,
  setupInitialPassword,
  shouldUseSecureCookie,
  verifyLoginPassword,
} from "@/lib/auth";

export async function GET() {
  const [authenticated, authMode] = await Promise.all([
    isRequestAuthenticated(),
    getAuthMode(),
  ]);

  return NextResponse.json({
    authenticated,
    mode: authMode.mode,
  });
}

type AuthActionBody =
  | { action: "setup"; password: string }
  | { action: "login"; password: string }
  | { action: "logout" }
  | { action: "change_password"; currentPassword: string; newPassword: string };

export async function POST(request: Request) {
  const body = await parseJsonBody<AuthActionBody>(request);
  if (!body || typeof body.action !== "string") {
    return jsonError("올바른 요청 형식이 아닙니다.", 400);
  }

  if (body.action === "logout") {
    const res = NextResponse.json({ ok: true });
    res.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: "",
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      secure: shouldUseSecureCookie(request),
    });
    return res;
  }

  if (body.action === "setup") {
    const result = await setupInitialPassword(String(body.password ?? ""));
    if (!result.ok) {
      return jsonError(result.error, 400);
    }
    const token = await createSessionToken();
    const res = NextResponse.json({ ok: true, authenticated: true });
    res.cookies.set(getSessionCookieConfig(request, token));
    return res;
  }

  if (body.action === "login") {
    const clientIp = getClientIp(request);
    const result = await verifyLoginPassword(String(body.password ?? ""), clientIp);
    if (!result.ok) {
      return jsonError(result.error, result.locked ? 429 : 401);
    }
    const token = await createSessionToken();
    const res = NextResponse.json({ ok: true, authenticated: true });
    res.cookies.set(getSessionCookieConfig(request, token));
    return res;
  }

  if (body.action === "change_password") {
    const authed = await isRequestAuthenticated();
    if (!authed) {
      return jsonError("로그인이 필요합니다.", 401, "UNAUTHORIZED");
    }
    const result = await changeStoredPassword(
      String(body.currentPassword ?? ""),
      String(body.newPassword ?? ""),
    );
    if (!result.ok) {
      return jsonError(result.error, 400);
    }
    return NextResponse.json({ ok: true });
  }

  return jsonError("지원하지 않는 인증 작업입니다.", 400);
}
