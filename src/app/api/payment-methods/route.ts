import { NextResponse } from "next/server";
import {
  addPaymentMethodInStore,
  deletePaymentMethodInStore,
  renamePaymentMethodInStore,
} from "@/domain/ledger-logic";
import type { DomainResult, LedgerStore } from "@/domain/types";
import { jsonError, parseJsonBody, requireAuthResponse } from "@/lib/api-helpers";
import { defaultLedgerRepository } from "@/persistence/atomic-json-store";

type PaymentMethodActionBody =
  | { action: "add"; name: string }
  | { action: "rename"; oldName: string; newName: string }
  | { action: "delete"; name: string; migrateTo?: string };

type MethodMutationData = { store: LedgerStore; affectedTransactions: number };

export async function POST(request: Request) {
  const authErr = await requireAuthResponse();
  if (authErr) return authErr;

  const body = await parseJsonBody<PaymentMethodActionBody>(request);
  if (!body || typeof body.action !== "string") {
    return jsonError("올바른 결제수단 요청 형식이 아닙니다.", 400);
  }

  const outcome = await defaultLedgerRepository.mutateDomain<MethodMutationData>((current) => {
    switch (body.action) {
      case "add": {
        const res = addPaymentMethodInStore(current, body.name);
        return res.ok
          ? { ok: true, data: { store: res.data, affectedTransactions: 0 } }
          : res;
      }
      case "rename":
        return renamePaymentMethodInStore(current, body.oldName, body.newName);
      case "delete": {
        const res: DomainResult<{ store: LedgerStore; migratedCount: number }> =
          deletePaymentMethodInStore(current, body.name, body.migrateTo);
        return res.ok
          ? {
              ok: true,
              data: { store: res.data.store, affectedTransactions: res.data.migratedCount },
            }
          : res;
      }
      default:
        return { ok: false, error: "지원하지 않는 결제수단 작업입니다." };
    }
  });

  if (!outcome.ok) {
    const status = outcome.code === "PAYMENT_METHOD_IN_USE" ? 409 : 400;
    return jsonError(outcome.error, status, outcome.code);
  }

  return NextResponse.json({
    store: outcome.data.store,
    affectedTransactions: outcome.data.affectedTransactions,
  });
}
