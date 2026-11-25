import { NextResponse } from "next/server";
import {
  deleteTransactionInStore,
  updateTransactionInStore,
} from "@/domain/ledger-logic";
import type { TransactionInput } from "@/domain/types";
import { jsonError, parseJsonBody, requireAuthResponse } from "@/lib/api-helpers";
import { defaultLedgerRepository } from "@/persistence/atomic-json-store";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const authErr = await requireAuthResponse();
  if (authErr) return authErr;

  const { id } = await context.params;
  const body = await parseJsonBody<TransactionInput>(request);
  if (!body) {
    return jsonError("요청 본문이 올바른 JSON 형식이 아닙니다.", 400);
  }

  const outcome = await defaultLedgerRepository.mutateDomain((current) =>
    updateTransactionInStore(current, id, body),
  );

  if (!outcome.ok) {
    return jsonError(
      outcome.error,
      outcome.code === "NOT_FOUND" ? 404 : 400,
      outcome.code,
    );
  }

  return NextResponse.json({
    transaction: outcome.data.transaction,
    store: outcome.data.store,
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const authErr = await requireAuthResponse();
  if (authErr) return authErr;

  const { id } = await context.params;
  const outcome = await defaultLedgerRepository.mutateDomain((current) =>
    deleteTransactionInStore(current, id),
  );

  if (!outcome.ok) {
    return jsonError(
      outcome.error,
      outcome.code === "NOT_FOUND" ? 404 : 400,
      outcome.code,
    );
  }

  return NextResponse.json({
    deleted: outcome.data.deleted,
    store: outcome.data.store,
  });
}
