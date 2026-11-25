import type { LedgerStore, Transaction, TransactionInput, TransactionType } from "@/domain/types";

export interface AuthState {
  authenticated: boolean;
  mode: "env" | "file" | "setup_required";
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  } & T;

  if (!response.ok) {
    throw new ApiClientError(
      payload.error || "요청을 처리하는 중 오류가 발생했습니다.",
      response.status,
      payload.code,
    );
  }

  return payload;
}

export async function fetchAuthState(): Promise<AuthState> {
  return requestJson<AuthState>("/api/auth");
}

export async function setupPassword(password: string): Promise<{ authenticated: boolean }> {
  return requestJson("/api/auth", {
    method: "POST",
    body: JSON.stringify({ action: "setup", password }),
  });
}

export async function loginWithPassword(password: string): Promise<{ authenticated: boolean }> {
  return requestJson("/api/auth", {
    method: "POST",
    body: JSON.stringify({ action: "login", password }),
  });
}

export async function logoutSession(): Promise<void> {
  await requestJson("/api/auth", {
    method: "POST",
    body: JSON.stringify({ action: "logout" }),
  });
}

export async function updatePassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  await requestJson("/api/auth", {
    method: "POST",
    body: JSON.stringify({ action: "change_password", currentPassword, newPassword }),
  });
}

export async function fetchLedgerStore(): Promise<LedgerStore> {
  const res = await requestJson<{ store: LedgerStore }>("/api/ledger");
  return res.store;
}

export async function createTransaction(
  input: TransactionInput,
): Promise<{ transaction: Transaction; store: LedgerStore }> {
  return requestJson("/api/transactions", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateTransaction(
  id: string,
  input: TransactionInput,
): Promise<{ transaction: Transaction; store: LedgerStore }> {
  return requestJson(`/api/transactions/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function deleteTransaction(
  id: string,
): Promise<{ deleted: Transaction; store: LedgerStore }> {
  return requestJson(`/api/transactions/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export type CategoryMutationPayload =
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

export async function mutateCategory(
  payload: CategoryMutationPayload,
): Promise<{ store: LedgerStore; affectedTransactions: number }> {
  return requestJson("/api/categories", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export type PaymentMethodMutationPayload =
  | { action: "add"; name: string }
  | { action: "rename"; oldName: string; newName: string }
  | { action: "delete"; name: string; migrateTo?: string };

export async function mutatePaymentMethod(
  payload: PaymentMethodMutationPayload,
): Promise<{ store: LedgerStore; affectedTransactions: number }> {
  return requestJson("/api/payment-methods", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function restoreStoreFromJson(
  data: unknown,
): Promise<{ store: LedgerStore; backupCreated: boolean }> {
  return requestJson("/api/ledger", {
    method: "POST",
    body: JSON.stringify({ data }),
  });
}
