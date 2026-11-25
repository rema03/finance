import { NextResponse } from "next/server";
import { jsonError, parseJsonBody, requireAuthResponse } from "@/lib/api-helpers";
import { defaultLedgerRepository } from "@/persistence/atomic-json-store";

export async function GET(request: Request) {
  const authErr = await requireAuthResponse();
  if (authErr) return authErr;

  const store = await defaultLedgerRepository.readStore();
  const url = new URL(request.url);
  if (url.searchParams.get("download") === "1") {
    const today = new Date().toISOString().slice(0, 10);
    return new NextResponse(`${JSON.stringify(store, null, 2)}\n`, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="jimin-finance-backup-${today}.json"`,
      },
    });
  }

  return NextResponse.json({ store });
}

export async function POST(request: Request) {
  const authErr = await requireAuthResponse();
  if (authErr) return authErr;

  const body = await parseJsonBody<{ data?: unknown }>(request);
  if (!body || !body.data || typeof body.data !== "object") {
    return jsonError("가져올 JSON 데이터가 올바르지 않습니다.", 400);
  }

  try {
    const { store, backupPath } = await defaultLedgerRepository.replaceStoreFromBackup(body.data);
    return NextResponse.json({
      store,
      backupCreated: Boolean(backupPath),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "JSON 데이터를 복원할 수 없습니다.";
    return jsonError(msg, 400);
  }
}
