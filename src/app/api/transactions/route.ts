import crypto from "crypto";
import { NextResponse } from "next/server";
import { createTransactionInStore } from "@/domain/ledger-logic";
import type { TransactionInput } from "@/domain/types";
import { jsonError, parseJsonBody, requireAuthResponse } from "@/lib/api-helpers";
import { defaultLedgerRepository } from "@/persistence/atomic-json-store";

export async function POST(request: Request) {
  const authErr = await requireAuthResponse();
  if (authErr) return authErr;

  const body = await parseJsonBody<TransactionInput>(request);
  if (!body) {
    return jsonError("요청 본문이 올바른 JSON 형식이 아닙니다.", 400);
  }

  const outcome = await defaultLedgerRepository.mutateDomain((current) =>
    createTransactionInStore(current, body, crypto.randomUUID()),
  );

  if (!outcome.ok) {
    return jsonError(outcome.error, 400, outcome.code);
  }

  return NextResponse.json(
    {
      transaction: outcome.data.transaction,
      store: outcome.data.store,
    },
    { status: 201 },
  );
}
