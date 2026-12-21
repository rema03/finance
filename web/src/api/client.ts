import type {
  LedgerStore,
  Transaction,
  TransactionInput,
  TransactionType,
} from "@/domain/types";

export interface AuthState {
  authenticated: boolean;
  mode: "env" | "file" | "setup_required";
}

export interface AuthTokenResponse {
  authenticated: boolean;
  token: string;
  expiresAt: string;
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
    credentials: "include",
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

export async function fetchAuthStatus(): Promise<AuthState> {
  return requestJson<AuthState>("/api/v1/auth/status");
}

export async function setupPassword(password: string): Promise<AuthTokenResponse> {
  return requestJson("/api/v1/auth/setup", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}

export async function loginWithPassword(password: string): Promise<AuthTokenResponse> {
  return requestJson("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}

export async function logoutSession(): Promise<void> {
  await requestJson("/api/v1/auth/logout", {
    method: "POST",
  });
}

export async function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  await requestJson("/api/v1/auth/password", {
    method: "PATCH",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function fetchLedgerStore(): Promise<LedgerStore> {
  const res = await requestJson<{ store: LedgerStore }>("/api/v1/ledger");
  return res.store;
}

export async function createTransaction(
  input: TransactionInput,
): Promise<{ transaction: Transaction; store: LedgerStore }> {
  return requestJson("/api/v1/transactions", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateTransaction(
  id: string,
  input: TransactionInput,
): Promise<{ transaction: Transaction; store: LedgerStore }> {
  return requestJson(`/api/v1/transactions/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function deleteTransaction(
  id: string,
): Promise<{ deleted: Transaction; store: LedgerStore }> {
  return requestJson(`/api/v1/transactions/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export interface MutationStoreResponse {
  store: LedgerStore;
  affectedTransactions: number;
}

export async function addMajorCategory(
  type: TransactionType,
  major: string,
  initialMinor?: string,
): Promise<MutationStoreResponse> {
  return requestJson("/api/v1/categories/major", {
    method: "POST",
    body: JSON.stringify({ type, major, initialMinor }),
  });
}

export async function addMinorCategory(
  type: TransactionType,
  major: string,
  minor: string,
): Promise<MutationStoreResponse> {
  return requestJson("/api/v1/categories/minor", {
    method: "POST",
    body: JSON.stringify({ type, major, minor }),
  });
}

export async function renameMajorCategory(
  type: TransactionType,
  oldMajor: string,
  newMajor: string,
): Promise<MutationStoreResponse> {
  return requestJson("/api/v1/categories/major", {
    method: "PATCH",
    body: JSON.stringify({ type, oldMajor, newMajor }),
  });
}

export async function renameMinorCategory(
  type: TransactionType,
  major: string,
  oldMinor: string,
  newMinor: string,
): Promise<MutationStoreResponse> {
  return requestJson("/api/v1/categories/minor", {
    method: "PATCH",
    body: JSON.stringify({ type, major, oldMinor, newMinor }),
  });
}

export async function deleteMajorCategory(
  type: TransactionType,
  major: string,
  migrateTo?: { majorCategory: string; minorCategory: string },
): Promise<MutationStoreResponse> {
  return requestJson("/api/v1/categories/major", {
    method: "DELETE",
    body: JSON.stringify({ type, major, migrateTo }),
  });
}

export async function deleteMinorCategory(
  type: TransactionType,
  major: string,
  minor: string,
  migrateTo?: { majorCategory: string; minorCategory: string },
): Promise<MutationStoreResponse> {
  return requestJson("/api/v1/categories/minor", {
    method: "DELETE",
    body: JSON.stringify({ type, major, minor, migrateTo }),
  });
}

export async function addPaymentMethod(name: string): Promise<MutationStoreResponse> {
  return requestJson("/api/v1/payment-methods", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export async function renamePaymentMethod(
  oldName: string,
  newName: string,
): Promise<MutationStoreResponse> {
  return requestJson("/api/v1/payment-methods", {
    method: "PATCH",
    body: JSON.stringify({ oldName, newName }),
  });
}

export async function deletePaymentMethod(
  name: string,
  migrateTo?: string,
): Promise<MutationStoreResponse> {
  return requestJson("/api/v1/payment-methods", {
    method: "DELETE",
    body: JSON.stringify({ name, migrateTo }),
  });
}

export function getBackupDownloadUrl(): string {
  return "/api/v1/backup/export";
}

export async function importBackupJson(
  data: unknown,
): Promise<{ store: LedgerStore; backupCreated: boolean }> {
  return requestJson("/api/v1/backup/import", {
    method: "POST",
    body: JSON.stringify({ data }),
  });
}
