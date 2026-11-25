import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { getDataDir, runWithFileLock, writeJsonAtomic } from "@/persistence/atomic-json-store";

export const SESSION_COOKIE_NAME = "jimin_finance_session";
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const MAX_FAILED_ATTEMPTS = 10;
const LOCKOUT_MS = 60 * 1000;

interface AuthRecord {
  passwordHash: string;
  updatedAt: string;
}

interface AttemptState {
  count: number;
  lockedUntil: number;
}

const loginAttempts = new Map<string, AttemptState>();
let cachedSecret: string | null = null;

function getAuthFilePath(): string {
  return path.join(getDataDir(), "auth.json");
}

function getSecretFilePath(): string {
  return path.join(getDataDir(), ".session-secret");
}

async function getSessionSecret(): Promise<string> {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim().length >= 16) {
    return process.env.AUTH_SECRET.trim();
  }
  if (cachedSecret) {
    return cachedSecret;
  }

  const secretPath = getSecretFilePath();
  return runWithFileLock(secretPath, async () => {
    if (cachedSecret) return cachedSecret;
    try {
      const existing = (await fs.readFile(secretPath, "utf8")).trim();
      if (existing.length >= 32) {
        cachedSecret = existing;
        return existing;
      }
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code !== "ENOENT") throw err;
    }

    const generated = crypto.randomBytes(32).toString("hex");
    await fs.mkdir(path.dirname(secretPath), { recursive: true });
    const handle = await fs.open(secretPath, "w", 0o600);
    try {
      await handle.writeFile(`${generated}\n`, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    cachedSecret = generated;
    return generated;
  });
}

export function hashPassword(password: string, salt = crypto.randomBytes(16).toString("hex")): string {
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export async function getAuthMode(): Promise<
  | { mode: "env"; password: string }
  | { mode: "file"; passwordHash: string }
  | { mode: "setup_required" }
> {
  const envPass = process.env.APP_PASSWORD;
  if (envPass && envPass.length > 0) {
    return { mode: "env", password: envPass };
  }

  try {
    const raw = await fs.readFile(getAuthFilePath(), "utf8");
    const parsed = JSON.parse(raw) as AuthRecord;
    if (parsed && typeof parsed.passwordHash === "string" && parsed.passwordHash.startsWith("scrypt:")) {
      return { mode: "file", passwordHash: parsed.passwordHash };
    }
  } catch (err) {
    const nodeErr = err as NodeJS.ErrnoException;
    if (nodeErr.code !== "ENOENT") {
      throw err;
    }
  }

  return { mode: "setup_required" };
}

export async function setupInitialPassword(password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (password.length < 4 || password.length > 100) {
    return { ok: false, error: "비밀번호는 4자 이상 100자 이하로 입력해 주세요." };
  }

  const current = await getAuthMode();
  if (current.mode !== "setup_required") {
    return { ok: false, error: "이미 잠금 비밀번호가 설정되어 있습니다." };
  }

  const record: AuthRecord = {
    passwordHash: hashPassword(password),
    updatedAt: new Date().toISOString(),
  };

  await writeJsonAtomic(getAuthFilePath(), record);
  return { ok: true };
}

export async function changeStoredPassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const mode = await getAuthMode();
  if (mode.mode === "env") {
    return {
      ok: false,
      error: "서버 환경변수(APP_PASSWORD)로 비밀번호가 고정되어 있어 환경변수를 수정해야 변경할 수 있습니다.",
    };
  }
  if (mode.mode === "setup_required") {
    return { ok: false, error: "먼저 초기 비밀번호를 설정해 주세요." };
  }
  if (!verifyPasswordHash(currentPassword, mode.passwordHash)) {
    return { ok: false, error: "현재 비밀번호가 일치하지 않습니다." };
  }
  if (newPassword.length < 4 || newPassword.length > 100) {
    return { ok: false, error: "새 비밀번호는 4자 이상 100자 이하로 입력해 주세요." };
  }

  const record: AuthRecord = {
    passwordHash: hashPassword(newPassword),
    updatedAt: new Date().toISOString(),
  };
  await writeJsonAtomic(getAuthFilePath(), record);
  return { ok: true };
}

export async function verifyLoginPassword(
  password: string,
  clientKey = "default",
): Promise<{ ok: true } | { ok: false; error: string; locked?: boolean }> {
  const state = loginAttempts.get(clientKey);
  const now = Date.now();
  if (state && state.lockedUntil > now) {
    const remainingSec = Math.ceil((state.lockedUntil - now) / 1000);
    return {
      ok: false,
      locked: true,
      error: `비밀번호 입력 오류 횟수를 초과했습니다. ${remainingSec}초 뒤에 다시 시도해 주세요.`,
    };
  }

  const mode = await getAuthMode();
  if (mode.mode === "setup_required") {
    return { ok: false, error: "초기 비밀번호가 설정되지 않았습니다." };
  }

  let matched = false;
  if (mode.mode === "env") {
    const a = crypto.createHash("sha256").update(password).digest();
    const b = crypto.createHash("sha256").update(mode.password).digest();
    matched = crypto.timingSafeEqual(a, b);
  } else {
    matched = verifyPasswordHash(password, mode.passwordHash);
  }

  if (!matched) {
    const prevCount = state && state.lockedUntil <= now ? state.count : 0;
    const nextCount = prevCount + 1;
    loginAttempts.set(clientKey, {
      count: nextCount,
      lockedUntil: nextCount >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_MS : 0,
    });
    return { ok: false, error: "비밀번호가 올바르지 않습니다." };
  }

  loginAttempts.delete(clientKey);
  return { ok: true };
}

export async function createSessionToken(): Promise<string> {
  const secret = await getSessionSecret();
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
    v: 1,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
  return `${payloadB64}.${sig}`;
}

export async function verifySessionToken(token: string | undefined | null): Promise<boolean> {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;

  try {
    const secret = await getSessionSecret();
    const expectedSig = crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
    const a = Buffer.from(sigB64);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return false;
    }

    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      exp?: number;
    };
    if (!parsed || typeof parsed.exp !== "number") return false;
    return parsed.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function shouldUseSecureCookie(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }
  return request.url.startsWith("https://");
}

export function getSessionCookieConfig(request: Request, token: string) {
  return {
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: shouldUseSecureCookie(request),
  };
}
