import { NextResponse } from "next/server";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    ok: true,
    service: "jimin-finance",
    timestamp: new Date().toISOString(),
  });
}
