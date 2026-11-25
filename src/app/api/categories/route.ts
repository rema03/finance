import { NextResponse } from "next/server";
import {
  addMajorCategoryInStore,
  addMinorCategoryInStore,
  deleteMajorCategoryInStore,
  deleteMinorCategoryInStore,
  renameMajorCategoryInStore,
  renameMinorCategoryInStore,
} from "@/domain/ledger-logic";
import type { DomainResult, LedgerStore, TransactionType } from "@/domain/types";
import { jsonError, parseJsonBody, requireAuthResponse } from "@/lib/api-helpers";
import { defaultLedgerRepository } from "@/persistence/atomic-json-store";

type CategoryActionBody =
  | { action: "add_major"; type: TransactionType; major: string; initialMinor?: string }
  | { action: "add_minor"; type: TransactionType; major: string; minor: string }
  | { action: "rename_major"; type: TransactionType; oldMajor: string; newMajor: string }
  | { action: "rename_minor"; type: TransactionType; major: string; oldMinor: string; newMinor: string }
  | {
      action: "delete_major";
      type: TransactionType;
      major: string;
      migrateTo?: { majorCategory: string; minorCategory: string };
    }
  | {
      action: "delete_minor";
      type: TransactionType;
      major: string;
      minor: string;
      migrateTo?: { majorCategory: string; minorCategory: string };
    };

type CategoryMutationData = { store: LedgerStore; affectedTransactions: number };

function wrapStoreResult(res: DomainResult<LedgerStore>): DomainResult<CategoryMutationData> {
  return res.ok ? { ok: true, data: { store: res.data, affectedTransactions: 0 } } : res;
}

function wrapMigrationResult(
  res: DomainResult<{ store: LedgerStore; migratedCount: number }>,
): DomainResult<CategoryMutationData> {
  return res.ok
    ? { ok: true, data: { store: res.data.store, affectedTransactions: res.data.migratedCount } }
    : res;
}

export async function POST(request: Request) {
  const authErr = await requireAuthResponse();
  if (authErr) return authErr;

  const body = await parseJsonBody<CategoryActionBody>(request);
  if (!body || typeof body.action !== "string") {
    return jsonError("올바른 범주 요청 형식이 아닙니다.", 400);
  }

  if (body.type !== "income" && body.type !== "expense") {
    return jsonError("유효한 거래 유형(수입/지출)을 지정해 주세요.", 400);
  }

  const outcome = await defaultLedgerRepository.mutateDomain<CategoryMutationData>((current) => {
    switch (body.action) {
      case "add_major":
        return wrapStoreResult(
          addMajorCategoryInStore(current, body.type, body.major, body.initialMinor),
        );
      case "add_minor":
        return wrapStoreResult(
          addMinorCategoryInStore(current, body.type, body.major, body.minor),
        );
      case "rename_major":
        return renameMajorCategoryInStore(current, body.type, body.oldMajor, body.newMajor);
      case "rename_minor":
        return renameMinorCategoryInStore(
          current,
          body.type,
          body.major,
          body.oldMinor,
          body.newMinor,
        );
      case "delete_major":
        return wrapMigrationResult(
          deleteMajorCategoryInStore(current, body.type, body.major, body.migrateTo),
        );
      case "delete_minor":
        return wrapMigrationResult(
          deleteMinorCategoryInStore(current, body.type, body.major, body.minor, body.migrateTo),
        );
      default:
        return { ok: false, error: "지원하지 않는 범주 작업입니다." };
    }
  });

  if (!outcome.ok) {
    const status = outcome.code === "CATEGORY_IN_USE" ? 409 : 400;
    return jsonError(outcome.error, status, outcome.code);
  }

  return NextResponse.json({
    store: outcome.data.store,
    affectedTransactions: outcome.data.affectedTransactions,
  });
}
