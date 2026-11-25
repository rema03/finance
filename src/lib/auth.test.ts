import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import {
  changeStoredPassword,
  createSessionToken,
  getAuthMode,
  hashPassword,
  setupInitialPassword,
  shouldUseSecureCookie,
  verifyLoginPassword,
  verifyPasswordHash,
  verifySessionToken,
} from "./auth";

const tempDirs: string[] = [];
const originalEnvDataPath = process.env.LEDGER_DATA_PATH;
const originalEnvPassword = process.env.APP_PASSWORD;
const originalEnvSecret = process.env.AUTH_SECRET;

async function withTempAuthEnv() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "jimin-auth-test-"));
  tempDirs.push(dir);
  process.env.LEDGER_DATA_PATH = path.join(dir, "ledger.json");
  delete process.env.APP_PASSWORD;
  process.env.AUTH_SECRET = "test-secret-key-longer-than-32-chars-for-hmac";
  return dir;
}

afterEach(async () => {
  process.env.LEDGER_DATA_PATH = originalEnvDataPath;
  if (originalEnvPassword === undefined) {
    delete process.env.APP_PASSWORD;
  } else {
    process.env.APP_PASSWORD = originalEnvPassword;
  }
  if (originalEnvSecret === undefined) {
    delete process.env.AUTH_SECRET;
  } else {
    process.env.AUTH_SECRET = originalEnvSecret;
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("인증 및 세션 토큰", () => {
  it("비밀번호 해시 검증 및 초기 설정/로그인/변경 흐름을 처리한다", async () => {
    await withTempAuthEnv();

    const hash = hashPassword("my-secret-1234");
    expect(verifyPasswordHash("my-secret-1234", hash)).toBe(true);
    expect(verifyPasswordHash("wrong", hash)).toBe(false);

    const initialMode = await getAuthMode();
    expect(initialMode.mode).toBe("setup_required");

    const shortSetup = await setupInitialPassword("12");
    expect(shortSetup.ok).toBe(false);

    const setupOk = await setupInitialPassword("1234");
    expect(setupOk.ok).toBe(true);

    const modeAfter = await getAuthMode();
    expect(modeAfter.mode).toBe("file");

    const loginFail = await verifyLoginPassword("9999", "test-ip-1");
    expect(loginFail.ok).toBe(false);

    const loginOk = await verifyLoginPassword("1234", "test-ip-1");
    expect(loginOk.ok).toBe(true);

    const changeFail = await changeStoredPassword("wrong", "5678");
    expect(changeFail.ok).toBe(false);

    const changeOk = await changeStoredPassword("1234", "5678");
    expect(changeOk.ok).toBe(true);

    const loginNew = await verifyLoginPassword("5678", "test-ip-1");
    expect(loginNew.ok).toBe(true);
  });

  it("세션 토큰 서명 검증 및 HTTP/HTTPS 쿠키 보안 플래그를 판별한다", async () => {
    await withTempAuthEnv();
    const token = await createSessionToken();
    expect(await verifySessionToken(token)).toBe(true);
    expect(await verifySessionToken(`${token}tampered`)).toBe(false);
    expect(await verifySessionToken("invalid")).toBe(false);

    const httpReq = new Request("http://127.0.0.1:3000/api/auth");
    expect(shouldUseSecureCookie(httpReq)).toBe(false);

    const proxiedHttpsReq = new Request("http://127.0.0.1:3000/api/auth", {
      headers: { "x-forwarded-proto": "https" },
    });
    expect(shouldUseSecureCookie(proxiedHttpsReq)).toBe(true);
  });
});
