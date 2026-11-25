import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_CATEGORIES,
  DEFAULT_PAYMENT_METHODS,
  cloneCategoryTree,
  createInitialStore,
} from "@/domain/defaults";
import { sortTransactions } from "@/domain/ledger-logic";
import type {
  CategoryGroup,
  CategoryTree,
  DomainResult,
  ExpenseKind,
  LedgerStore,
  Transaction,
  TransactionType,
} from "@/domain/types";
import {
  DEFAULT_EMPTY_MEMO,
  normalizeMemo,
  normalizeName,
  validateDate,
} from "@/domain/validation";

const writeQueues = new Map<string, Promise<unknown>>();

export function getDefaultDataPath(): string {
  return process.env.LEDGER_DATA_PATH || path.join(process.cwd(), "data", "ledger.json");
}

export function getDataDir(dataPath = getDefaultDataPath()): string {
  return path.dirname(dataPath);
}

/**
 * Write JSON atomically: write to a temp file in the same directory,
 * flush buffers and fsync to disk, then atomically replace target via rename.
 */
export async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });

  const tempPath = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${crypto.randomUUID()}.tmp`,
  );
  const serialized = `${JSON.stringify(data, null, 2)}\n`;

  const handle = await fs.open(tempPath, "w", 0o600);
  try {
    await handle.writeFile(serialized, "utf8");
    await handle.sync();
  } catch (err) {
    await handle.close().catch(() => undefined);
    await fs.unlink(tempPath).catch(() => undefined);
    throw err;
  }
  await handle.close();

  try {
    await fs.rename(tempPath, filePath);
  } catch (err) {
    await fs.unlink(tempPath).catch(() => undefined);
    throw err;
  }
}

export async function runWithFileLock<T>(
  filePath: string,
  task: () => Promise<T>,
): Promise<T> {
  const resolved = path.resolve(filePath);
  const prev = writeQueues.get(resolved) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  writeQueues.set(resolved, chained);

  await prev.catch(() => undefined);
  try {
    return await task();
  } finally {
    release();
    if (writeQueues.get(resolved) === chained) {
      writeQueues.delete(resolved);
    }
  }
}

function normalizeCategoryGroupList(rawList: unknown, fallback: CategoryGroup[]): CategoryGroup[] {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return fallback.map((g) => ({ major: g.major, minors: [...g.minors] }));
  }
  const seenMajors = new Set<string>();
  const result: CategoryGroup[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const major = typeof rec.major === "string" ? normalizeName(rec.major) : "";
    if (!major || seenMajors.has(major)) continue;
    seenMajors.add(major);

    const minorsRaw = Array.isArray(rec.minors) ? rec.minors : [];
    const seenMinors = new Set<string>();
    const minors: string[] = [];
    for (const m of minorsRaw) {
      if (typeof m !== "string") continue;
      const minor = normalizeName(m);
      if (minor && !seenMinors.has(minor)) {
        seenMinors.add(minor);
        minors.push(minor);
      }
    }
    if (minors.length === 0) {
      minors.push("기타");
    }
    result.push({ major, minors });
  }
  return result.length > 0
    ? result
    : fallback.map((g) => ({ major: g.major, minors: [...g.minors] }));
}

function ensureCategoryExists(
  categories: CategoryTree,
  type: TransactionType,
  major: string,
  minor: string,
): void {
  const existing = categories[type].find((g) => g.major === major);
  if (existing) {
    if (!existing.minors.includes(minor)) {
      existing.minors.push(minor);
    }
  } else {
    categories[type].push({ major, minors: [minor] });
  }
}

function mapRawType(rawType: unknown): TransactionType | null {
  if (rawType === "income" || rawType === "수입") return "income";
  if (rawType === "expense" || rawType === "지출") return "expense";
  return null;
}

function mapRawExpenseKind(rawKind: unknown): ExpenseKind {
  if (rawKind === "fixed" || rawKind === "고정지출" || rawKind === "고정") return "fixed";
  return "variable";
}

/**
 * Safely migrate/normalize persisted JSON (including legacy y/m/d or Korean field variants).
 */
export function migrateLedgerStore(
  raw: unknown,
  now = new Date(),
  generateId: () => string = () => crypto.randomUUID(),
): LedgerStore {
  if (!raw || typeof raw !== "object") {
    throw new Error("올바른 가계부 JSON 객체가 아닙니다.");
  }
  const obj = raw as Record<string, unknown>;
  const nowIso = now.toISOString();

  const rawCategories =
    obj.categories && typeof obj.categories === "object"
      ? (obj.categories as Record<string, unknown>)
      : {};

  const categories: CategoryTree = {
    income: normalizeCategoryGroupList(rawCategories.income, DEFAULT_CATEGORIES.income),
    expense: normalizeCategoryGroupList(rawCategories.expense, DEFAULT_CATEGORIES.expense),
  };

  const paymentMethodsSet = new Set<string>();
  if (Array.isArray(obj.paymentMethods)) {
    for (const pm of obj.paymentMethods) {
      if (typeof pm === "string") {
        const clean = normalizeName(pm);
        if (clean) paymentMethodsSet.add(clean);
      }
    }
  }
  if (paymentMethodsSet.size === 0) {
    for (const pm of DEFAULT_PAYMENT_METHODS) paymentMethodsSet.add(pm);
  }
  const paymentMethods = Array.from(paymentMethodsSet);

  const rawTransactions = Array.isArray(obj.transactions) ? obj.transactions : [];
  const transactions: Transaction[] = [];
  const seenIds = new Set<string>();

  for (const item of rawTransactions) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;

    const type = mapRawType(rec.type ?? rec.kind);
    if (!type) continue;

    const year = Number(rec.year ?? rec.y);
    const month = Number(rec.month ?? rec.m);
    const day = Number(rec.day ?? rec.d);
    if (!validateDate(year, month, day).ok) continue;

    const rawAmount = Number(
      typeof rec.amount === "string" ? rec.amount.replaceAll(",", "") : rec.amount,
    );
    if (!Number.isSafeInteger(rawAmount) || rawAmount < 0) continue;

    const majorCategory = normalizeName(
      String(rec.majorCategory ?? rec.major ?? (type === "income" ? "금융/기타수입" : "기타지출")),
    );
    const minorCategory = normalizeName(
      String(rec.minorCategory ?? rec.minor ?? (type === "income" ? "기타수입" : "기타")),
    );
    if (!majorCategory || !minorCategory) continue;

    ensureCategoryExists(categories, type, majorCategory, minorCategory);

    let id = typeof rec.id === "string" && rec.id.trim() ? rec.id.trim() : generateId();
    while (seenIds.has(id)) {
      id = generateId();
    }
    seenIds.add(id);

    const memo = normalizeMemo(
      typeof rec.memo === "string"
        ? rec.memo
        : typeof rec.content === "string"
          ? rec.content
          : DEFAULT_EMPTY_MEMO,
    );

    const createdAt =
      typeof rec.createdAt === "string" && rec.createdAt ? rec.createdAt : nowIso;
    const updatedAt =
      typeof rec.updatedAt === "string" && rec.updatedAt ? rec.updatedAt : createdAt;

    if (type === "income") {
      transactions.push({
        id,
        type: "income",
        year,
        month,
        day,
        majorCategory,
        minorCategory,
        memo,
        amount: rawAmount,
        createdAt,
        updatedAt,
      });
    } else {
      const pmRaw = normalizeName(
        String(rec.paymentMethod ?? rec.method ?? paymentMethods[0] ?? "현금"),
      );
      const paymentMethod = pmRaw || paymentMethods[0] || "현금";
      if (!paymentMethods.includes(paymentMethod)) {
        paymentMethods.push(paymentMethod);
      }
      const expenseKind = mapRawExpenseKind(
        rec.expenseKind ?? rec.fixedOrVariable ?? rec.fixedVariable,
      );

      transactions.push({
        id,
        type: "expense",
        year,
        month,
        day,
        majorCategory,
        minorCategory,
        memo,
        amount: rawAmount,
        paymentMethod,
        expenseKind,
        createdAt,
        updatedAt,
      });
    }
  }

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: typeof obj.updatedAt === "string" && obj.updatedAt ? obj.updatedAt : nowIso,
    categories: cloneCategoryTree(categories),
    paymentMethods,
    transactions: sortTransactions(transactions),
  };
}

export class AtomicJsonLedgerRepository {
  private readonly filePath: string;

  constructor(filePath = getDefaultDataPath()) {
    this.filePath = filePath;
  }

  getFilePath(): string {
    return this.filePath;
  }

  async readStore(): Promise<LedgerStore> {
    try {
      const content = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(content) as unknown;
      return migrateLedgerStore(parsed);
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code === "ENOENT") {
        return await this.ensureInitialized();
      }
      throw err;
    }
  }

  async ensureInitialized(): Promise<LedgerStore> {
    return runWithFileLock(this.filePath, async () => {
      try {
        const content = await fs.readFile(this.filePath, "utf8");
        return migrateLedgerStore(JSON.parse(content));
      } catch (err) {
        const nodeErr = err as NodeJS.ErrnoException;
        if (nodeErr.code !== "ENOENT") {
          throw err;
        }
        const initial = createInitialStore();
        await writeJsonAtomic(this.filePath, initial);
        return initial;
      }
    });
  }

  private async readCurrentOrInit(): Promise<LedgerStore> {
    try {
      const content = await fs.readFile(this.filePath, "utf8");
      return migrateLedgerStore(JSON.parse(content));
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code === "ENOENT") {
        return createInitialStore();
      }
      throw err;
    }
  }

  async mutateStore<T>(
    mutator: (current: LedgerStore) => Promise<{ store: LedgerStore; result: T }> | { store: LedgerStore; result: T },
  ): Promise<T> {
    return runWithFileLock(this.filePath, async () => {
      const current = await this.readCurrentOrInit();
      const { store: nextStore, result } = await mutator(current);
      await writeJsonAtomic(this.filePath, nextStore);
      return result;
    });
  }

  async mutateDomain<T extends { store: LedgerStore }>(
    mutator: (current: LedgerStore) => Promise<DomainResult<T>> | DomainResult<T>,
  ): Promise<DomainResult<T>> {
    return runWithFileLock(this.filePath, async () => {
      const current = await this.readCurrentOrInit();
      const outcome = await mutator(current);
      if (!outcome.ok) {
        return outcome;
      }
      await writeJsonAtomic(this.filePath, outcome.data.store);
      return outcome;
    });
  }

  async createBackup(reason = "manual"): Promise<string | null> {
    try {
      const content = await fs.readFile(this.filePath, "utf8");
      const backupDir = path.join(path.dirname(this.filePath), "backups");
      const safeStamp = new Date().toISOString().replaceAll(":", "-");
      const backupPath = path.join(backupDir, `ledger-${safeStamp}-${reason}.json`);
      await writeJsonAtomic(backupPath, JSON.parse(content));
      return backupPath;
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async replaceStoreFromBackup(rawImport: unknown): Promise<{
    store: LedgerStore;
    backupPath: string | null;
  }> {
    const migrated = migrateLedgerStore(rawImport);
    return runWithFileLock(this.filePath, async () => {
      const backupPath = await this.createBackup("pre-import");
      await writeJsonAtomic(this.filePath, migrated);
      return { store: migrated, backupPath };
    });
  }
}

export const defaultLedgerRepository = new AtomicJsonLedgerRepository();
